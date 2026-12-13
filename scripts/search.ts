/**
 * Search the ontology by name, symbol, or description.
 *
 *   npm run search -- subscription
 *   npm run search -- "invoice" --family objects
 *   npm run search -- --symbol Tk
 *   npm run search -- --list
 *
 * Used by the ontology proposal issue template: a proposal for a concept that
 * already exists, or that `composesWith` already covers, is worth catching
 * before it is written.
 *
 * The query logic lives in `src/search.ts`; this file only handles argv, output
 * streams, and exit codes.
 */

import { FAMILY_IDS, loadOntology } from '../src/ontology.js';
import { formatSearchResults, formatSearchTable, parseSearchArgs, searchElements, UsageError } from '../src/search.js';

function printUsage(): void {
  process.stdout.write(
    [
      'Usage: npm run search -- [options] [terms...]',
      '',
      'Options:',
      `  -f, --family <name>   restrict to one family (${FAMILY_IDS.join(', ')})`,
      '  -s, --symbol <sym>    look up one exact symbol',
      '  -l, --list            list every element',
      '  -h, --help            show this message',
      '',
      'With no terms, lists the whole table.',
      '',
    ].join('\n'),
  );
}

function main(): void {
  let options: ReturnType<typeof parseSearchArgs>;
  try {
    options = parseSearchArgs(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${error.message}\n`);
    if (error.hint) process.stderr.write(`${error.hint}\n`);
    process.exit(1);
  }

  if (options.help) {
    printUsage();
    return;
  }

  const ontology = loadOntology();
  const rows = searchElements(ontology, options);

  if (options.list) {
    process.stdout.write(`${formatSearchTable(rows)}\n\n${rows.length} elements\n`);
    return;
  }

  if (options.symbol !== undefined) {
    if (rows.length === 0) {
      process.stderr.write(`No element with symbol "${options.symbol}"\n`);
      process.exit(1);
    }
    process.stdout.write(`${formatSearchTable(rows)}\n`);
    return;
  }

  process.stdout.write(formatSearchResults(rows, ontology.elements.length));
}

main();
