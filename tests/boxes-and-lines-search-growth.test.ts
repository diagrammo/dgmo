import { describe, expect, it } from 'vitest';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { layoutBoxesAndLines } from '../src/boxes-and-lines/layout';
import { geometryCallCounts } from '../src/boxes-and-lines/layout-search';

// The search's cost by operation count, not wall time (#3526): the overlap scan
// tested every point of an edge against every segment of every other edge, and
// the pierce scan every point against every node box, so a 10→20-node ring of
// chords grew with exponent 2.84 (measured 2026-12-30 on dgmo 752af7c0) and an
// 80-node one spent 689M calls. Counts are deterministic, so the bound is tight.
function ring(n: number, next: (i: number) => number): string {
  const lines = ['boxes-and-lines'];
  for (let i = 0; i < n; i++) {
    lines.push(`N${i} -> N${(i + 1) % n}`);
    lines.push(`N${i} -> N${next(i) % n}`);
  }
  return lines.join('\n');
}

async function calls(src: string): Promise<number> {
  geometryCallCounts.pointSegDist = 0;
  geometryCallCounts.pierceInside = 0;
  await layoutBoxesAndLines(parseBoxesAndLines(src));
  return geometryCallCounts.pointSegDist + geometryCallCounts.pierceInside;
}

describe('boxes-and-lines search geometry calls grow under n^2.5 (#3526)', () => {
  for (const [name, next] of [
    ['a ring, each node to the next two', (i: number) => i + 2],
    ['a ring with chords, node i to 7i + 3', (i: number) => 7 * i + 3],
  ] as const) {
    it(
      name,
      async () => {
        const small = await calls(ring(10, next));
        const large = await calls(ring(20, next));
        expect(small).toBeGreaterThan(0);
        const exponent = Math.log(large / small) / Math.log(2);
        expect(exponent).toBeLessThan(2.5);
      },
      120_000
    );
  }
});
