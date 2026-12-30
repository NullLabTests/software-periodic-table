import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { type FamilyId, loadOntology } from '../src/ontology.js';
import {
  formatSearchResults,
  formatSearchTable,
  matchesTerms,
  parseSearchArgs,
  searchElements,
  UsageError,
} from '../src/search.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'search.ts');

function search(...args: string[]) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const ontology = loadOntology();

function symbolsOf(argv: string[]): string[] {
  return searchElements(ontology, parseSearchArgs(argv)).map((e) => e.symbol);
}

/**
 * `npm run search` is the duplicate check the ontology proposal template points
 * to, so a mistyped flag must fail loudly rather than report "no match" (which
 * reads as "this concept is missing") or silently list the whole table.
 */
describe('scripts/search.ts', () => {
  it('finds an element within a family', () => {
    const { status, stdout } = search('message', '--family', 'actions');
    assert.equal(status, 0);
    assert.match(stdout, /\bMg\s+Message\s+actions\b/);
    assert.doesNotMatch(stdout, /\bMs\s+Message\b/);
  });

  it('matches the family name case-insensitively', () => {
    const { status, stdout } = search('message', '--family=Actions');
    assert.equal(status, 0);
    assert.match(stdout, /\bMg\s+Message\b/);
  });

  it('rejects an unknown family and names the valid ones', () => {
    const { status, stdout, stderr } = search('message', '--family', 'action');
    assert.equal(status, 1);
    assert.equal(stdout, '');
    assert.match(stderr, /Unknown family "action"/);
    assert.match(stderr, /objects, properties, actions, interfaces, intelligence, rules/);
  });

  for (const args of [['--family'], ['--family', '--list'], ['--symbol'], ['--symbol=']]) {
    it(`rejects a flag with no value: ${args.join(' ')}`, () => {
      const { status, stdout, stderr } = search(...args);
      assert.equal(status, 1);
      assert.equal(stdout, '');
      assert.match(stderr, /Missing value for --(family|symbol)/);
    });
  }

  it('looks up a symbol case-insensitively', () => {
    const { status, stdout } = search('--symbol', 'tk');
    assert.equal(status, 0);
    assert.match(stdout, /\bTk\s+Task\s+objects\b/);
  });

  it('prints only the table for an exact symbol', () => {
    const { status, stdout } = search('--symbol', 'Sr');
    assert.equal(status, 0);
    assert.equal(stdout, '101  Sr      Search  intelligence  Semantic or keyword retrieval.\n');
  });

  it('lists every element in ontology order with a plain count', () => {
    const { status, stdout } = search('--list');
    assert.equal(status, 0);
    const lines = stdout.split('\n');
    assert.equal(lines.length, ontology.elements.length + 3);
    assert.deepEqual(lines.slice(0, ontology.elements.length), formatSearchTable(ontology.elements).split('\n'));
    assert.equal(lines[ontology.elements.length], '');
    assert.equal(lines[ontology.elements.length + 1], `${ontology.elements.length} elements`);
  });

  it('reports matching rows against the total for a term query', () => {
    const { status, stdout } = search('message', '--family', 'actions');
    assert.equal(status, 0);
    assert.equal(stdout.split('\n').at(-2), `1 of ${ontology.elements.length} elements`);
  });
});

describe('parseSearchArgs', () => {
  it('collects bare terms, lowercased', () => {
    assert.deepEqual(parseSearchArgs(['Invoice', 'Rule']).terms, ['invoice', 'rule']);
  });

  it('accepts both spellings of each flag', () => {
    const short = parseSearchArgs(['-f', 'objects', '-s', 'Tk', '-l']);
    const long = parseSearchArgs(['--family', 'objects', '--symbol', 'Tk', '--list']);
    assert.deepEqual(short, long);
    assert.equal(short.family, 'objects');
    assert.equal(short.symbol, 'Tk');
    assert.equal(short.list, true);
  });

  it('accepts --flag=value', () => {
    const options = parseSearchArgs(['--family=rules', '--symbol=Ti']);
    assert.equal(options.family, 'rules');
    assert.equal(options.symbol, 'Ti');
  });

  it('rejects an unknown option instead of searching for it', () => {
    // A typo used to become a search term and answer "No matching elements".
    assert.throws(
      () => parseSearchArgs(['--famly', 'objects']),
      (error: unknown) => error instanceof UsageError && /Unknown option "--famly"/.test(error.message),
    );
  });

  it('rejects a flag with no value instead of silently listing everything', () => {
    assert.throws(() => parseSearchArgs(['--symbol']), UsageError);
    assert.throws(() => parseSearchArgs(['--family']), UsageError);
    assert.throws(() => parseSearchArgs(['--symbol=']), UsageError);
    assert.throws(() => parseSearchArgs(['--family', '--list']), UsageError);
  });

  it('rejects an unknown family and names the valid ones', () => {
    assert.throws(
      () => parseSearchArgs(['--family', 'object']),
      (error: unknown) =>
        error instanceof UsageError &&
        /Unknown family "object"/.test(error.message) &&
        /objects, properties, actions, interfaces, intelligence, rules/.test(error.hint ?? ''),
    );
  });

  it('flags --help without treating it as a term', () => {
    const options = parseSearchArgs(['--help']);
    assert.equal(options.help, true);
    assert.deepEqual(options.terms, []);
  });
});

describe('searchElements', () => {
  it('matches names case-insensitively', () => {
    assert.deepEqual(symbolsOf(['INVOICE']), ['In']);
  });

  it('requires every term to match, narrowing rather than widening', () => {
    assert.deepEqual(symbolsOf(['invoice', 'not-a-real-word']), []);
  });

  it('matches terms that appear only in a description', () => {
    assert.deepEqual(symbolsOf(['immutable', 'log']), ['Au']);
  });

  it('restricts results to one family', () => {
    const elements = searchElements(ontology, parseSearchArgs(['--family', 'intelligence']));
    assert.ok(elements.length > 0);
    assert.ok(elements.every((e) => e.family === 'intelligence'));
  });

  it('resolves an exact symbol case-insensitively', () => {
    assert.deepEqual(symbolsOf(['--symbol', 'tk']), ['Tk']);
  });

  it('prefers an exact symbol over terms and family', () => {
    assert.deepEqual(symbolsOf(['--symbol', 'Tk', '--family', 'rules', 'invoice']), ['Tk']);
  });

  it('lists every element with --list', () => {
    assert.equal(searchElements(ontology, parseSearchArgs(['--list'])).length, ontology.elements.length);
  });

  it('lets list win even when a family is also supplied', () => {
    const options = { ...parseSearchArgs(['--list']), family: 'not-a-family' } as never;
    assert.equal(searchElements(ontology, options).length, ontology.elements.length);
  });

  it('normalizes terms without relying on argv parsing', () => {
    assert.deepEqual(
      searchElements(ontology, { terms: ['INVOICE'], list: false }).map((e) => e.symbol),
      ['In'],
    );
  });

  it('normalizes a family supplied programmatically', () => {
    const rows = searchElements(ontology, { terms: [], family: 'Actions' as FamilyId, list: false });
    assert.ok(rows.length > 0);
    assert.ok(rows.every((e) => e.family === 'actions'));
  });

  it('rejects an unknown family supplied programmatically', () => {
    assert.throws(
      () => searchElements(ontology, { terms: [], family: 'action' as FamilyId, list: false }),
      (error: unknown) =>
        error instanceof UsageError &&
        /Unknown family "action"/.test(error.message) &&
        /objects, properties, actions, interfaces, intelligence, rules/.test(error.hint ?? ''),
    );
  });

  it('returns no rows for an unknown term', () => {
    assert.deepEqual(symbolsOf(['zzzz-not-an-atom']), []);
  });
});

describe('formatSearchResults', () => {
  it('renders the columns at fixed widths and reports the count', () => {
    const element = ontology.elements.find((e) => e.symbol === 'Sr');
    assert.ok(element);
    assert.equal(
      formatSearchResults([element], ontology.elements.length),
      `101  Sr      Search  intelligence  Semantic or keyword retrieval.\n\n1 of ${ontology.elements.length} elements\n`,
    );
  });

  it('pads a short family name to the fixed column width', () => {
    const permission = ontology.elements.find((e) => e.symbol === 'Pn');
    assert.ok(permission);
    assert.equal(
      formatSearchResults([permission], ontology.elements.length),
      `109  Pn      Permission  rules         Access control statement.\n\n1 of ${ontology.elements.length} elements\n`,
    );
  });

  it('widens the name column to fit the longest name without shifting the rest', () => {
    const rows = ontology.elements.filter((e) => e.family === 'intelligence');
    const lines = formatSearchResults(rows, ontology.elements.length).split('\n');
    assert.ok(lines.includes('101  Sr      Search     intelligence  Semantic or keyword retrieval.'));
  });

  it('says so when nothing matches', () => {
    assert.equal(formatSearchResults([], ontology.elements.length), 'No matching elements.\n');
  });
});

describe('matchesTerms', () => {
  const task = { id: 1, symbol: 'Tk', name: 'Task', family: 'objects', description: 'Unit of work.' };

  it('matches the name, symbol, family, and description', () => {
    for (const term of ['task', 'tk', 'objects', 'work']) {
      assert.equal(matchesTerms(task, [term]), true, term);
    }
  });

  it('treats no terms as a match', () => {
    assert.equal(matchesTerms(task, []), true);
  });
});
