/**
 * Search the ontology by name, symbol, family, or description.
 *
 * This module holds the query logic. `scripts/search.ts` is a thin command-line
 * wrapper around it, so the same behaviour is available to programmatic
 * consumers (`software-periodic-table/search`) and can be tested without
 * spawning a process.
 */

import { FAMILY_IDS, type FamilyId, isFamilyId, type Ontology, type OntologyElement } from './ontology.js';

export interface SearchOptions {
  /** Every term must appear somewhere in the element. Empty means "everything". */
  terms: string[];
  /** Restrict to one family. */
  family?: FamilyId;
  /** Exact symbol lookup, case-insensitive. Takes precedence over terms. */
  symbol?: string;
  /** List every element, ignoring terms and filters. */
  list: boolean;
}

export interface ParsedSearchArgs extends SearchOptions {
  help: boolean;
}

/** A problem with the arguments, rather than with the query result. */
export class UsageError extends Error {
  /** Optional second line, e.g. the values a flag accepts. */
  readonly hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = 'UsageError';
    this.hint = hint;
  }
}

/**
 * Parse `process.argv.slice(2)`.
 *
 * Unknown flags are errors rather than search terms: a typo such as `--famly`
 * used to be treated as a term, which answered "No matching elements" and hid
 * the mistake. A flag that expects a value fails instead of silently falling
 * through to "list everything".
 */
export function parseSearchArgs(argv: string[]): ParsedSearchArgs {
  const terms: string[] = [];
  let family: FamilyId | undefined;
  let symbol: string | undefined;
  let list = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) continue;

    if (arg === '--family' || arg === '-f') {
      family = readFamily(argv[i + 1], arg);
      i += 1;
    } else if (arg.startsWith('--family=')) {
      family = readFamily(arg.slice('--family='.length), '--family');
    } else if (arg === '--symbol' || arg === '-s') {
      symbol = readValue(argv[i + 1], arg);
      i += 1;
    } else if (arg.startsWith('--symbol=')) {
      symbol = readValue(arg.slice('--symbol='.length), '--symbol');
    } else if (arg === '--list' || arg === '-l') {
      list = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg.startsWith('-')) {
      throw new UsageError(`Unknown option "${arg}"`, 'Run with --help to see the available options.');
    } else {
      terms.push(arg.toLowerCase());
    }
  }

  return { terms, family, symbol, list, help };
}

function readValue(value: string | undefined, flag: string): string {
  if (value === undefined || value === '' || value.startsWith('-')) {
    throw new UsageError(
      `Missing value for ${flag}`,
      `Example: ${flag} ${flag === '--symbol' || flag === '-s' ? 'Tk' : 'objects'}`,
    );
  }
  return value;
}

function readFamily(value: string | undefined, flag: string): FamilyId {
  return normalizeFamily(readValue(value, flag));
}

function normalizeFamily(value: string): FamilyId {
  // Family names are matched case-insensitively: `--family Actions` used to be
  // rejected even though `actions` is the only right answer.
  const family = value.toLowerCase();
  if (!isFamilyId(family)) {
    throw new UsageError(`Unknown family "${family}"`, `Choose one of: ${FAMILY_IDS.join(', ')}.`);
  }
  return family;
}

/** True when every term appears in the element's searchable text. */
export function matchesTerms(element: OntologyElement, terms: string[]): boolean {
  if (terms.length === 0) return true;
  const haystack = `${element.name} ${element.symbol} ${element.description} ${element.family}`.toLowerCase();
  // Every term must appear somewhere: "invoice rule" narrows, it does not widen.
  return terms.every((term) => haystack.includes(term.toLowerCase()));
}

/**
 * Select elements matching the options.
 *
 * `list` wins over `symbol`, and `symbol` wins over terms and family, because an
 * exact symbol lookup has one right answer.
 */
export function searchElements(ontology: Ontology, options: SearchOptions): OntologyElement[] {
  const family = options.family === undefined ? undefined : normalizeFamily(options.family);

  if (options.list) return ontology.elements;

  if (options.symbol !== undefined) {
    const symbol = options.symbol.toLowerCase();
    return ontology.elements.filter((element) => element.symbol.toLowerCase() === symbol);
  }

  return ontology.elements.filter(
    (element) => (!family || element.family === family) && matchesTerms(element, options.terms),
  );
}

/** Render results as an aligned table with the family column fixed at 12. */
export function formatSearchTable(rows: OntologyElement[]): string {
  const idWidth = Math.max(3, ...rows.map((e) => String(e.id).length));
  const symbolWidth = Math.max(6, ...rows.map((e) => e.symbol.length));
  const nameWidth = Math.max(4, ...rows.map((e) => e.name.length));

  return rows
    .map((element) => {
      const id = String(element.id).padStart(idWidth);
      const symbol = element.symbol.padEnd(symbolWidth);
      const name = element.name.padEnd(nameWidth);
      const family = element.family.padEnd(12);
      return `${id}  ${symbol}  ${name}  ${family}  ${element.description}`;
    })
    .join('\n');
}

/** Render results as a table plus the matched-of-total count. */
export function formatSearchResults(rows: OntologyElement[], total: number): string {
  if (rows.length === 0) return 'No matching elements.\n';
  return `${formatSearchTable(rows)}\n\n${rows.length} of ${total} elements\n`;
}
