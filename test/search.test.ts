import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'search.ts');

function search(...args: string[]) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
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
});
