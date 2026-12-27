import { describe, expect, it } from 'vitest';
import { parseERDiagram } from '../src/er/parser';
import { sweepShard, throwsOn } from './prototype-key-sweep';

// diagrammo/diagrammo#3523 — Object.prototype keys (`constructor`,
// `__proto__`, …) as words. The sweep and its reasons are in
// prototype-key-sweep.ts; this file holds the filed inputs and shard 1 of 4.

// The six inputs the row was filed with.
const FILED: ReadonlyArray<readonly [string, string]> = [
  ['bar', 'bar T\nconstructor'],
  ['bar', 'bar T\n1718 constructor 18'],
  ['c4', 'c4 T\ntag constructor as st'],
  ['c4', 'c4 T\nactive-tag constructor'],
  ['body', 'body T\nconstructor'],
  ['map', 'map T\nroute constructor'],
];

describe('Object.prototype keys as words (#3523)', () => {
  for (const [id, src] of FILED) {
    it(`${id}: ${JSON.stringify(src)} neither throws`, async () => {
      expect(await throwsOn(src)).toBeNull();
    });
  }

  // A keyword table read by plain index answered `Object` for `constructor`
  // without throwing: the ER column type was taken for a constraint and
  // dropped silently. A word that is not a keyword stays the column's type.
  for (const key of [
    'constructor',
    '__proto__',
    'toString',
    'hasOwnProperty',
    'valueOf',
  ]) {
    it(`er: a column typed ${key} keeps its type`, () => {
      const parsed = parseERDiagram(`er T\n\nOrder\n  id ${key} pk\n`);
      expect(parsed.tables[0]?.columns[0]).toMatchObject({
        name: 'id',
        type: key,
        constraints: ['pk'],
      });
    });
  }

  sweepShard(0, 4);
});
