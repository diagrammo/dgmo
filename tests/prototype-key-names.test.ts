import { describe, expect, it } from 'vitest';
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

  sweepShard(0, 4);
});
