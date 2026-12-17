import assert from 'node:assert/strict';
import test from 'node:test';

import { checkClones } from './check-clones.mjs';

const clone = (lines) => ({
  lines,
  firstFile: { name: 'a.ts', startLoc: { line: 1 }, endLoc: { line: lines } },
  secondFile: {
    name: 'b.ts',
    startLoc: { line: 9 },
    endLoc: { line: 9 + lines },
  },
});

test('accepts a count equal to the limit', () => {
  const result = checkClones({ duplicates: [clone(40), clone(31)] }, 2);
  assert.equal(result.count, 2);
  assert.equal(result.tooMany, false);
  assert.equal(result.tooFew, false);
});

test('rejects one clone above the limit and names where it is', () => {
  const result = checkClones({ duplicates: [clone(40), clone(31)] }, 1);
  assert.equal(result.tooMany, true);
  assert.deepEqual(result.found[0], '40 lines: a.ts:1-40 and b.ts:9-49');
});

test('rejects a count below the limit so the limit is lowered', () => {
  const result = checkClones({ duplicates: [clone(40)] }, 2);
  assert.equal(result.tooFew, true);
  assert.equal(result.tooMany, false);
});

test('refuses a report that is not jscpd output', () => {
  assert.throws(() => checkClones({}), TypeError);
});
