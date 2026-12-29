// How point-label placement grows, counted, never timed
// (diagrammo/diagrammo#3527, slice 2: scatter, quadrant, radar).
//
// V8's block coverage counts how many times every block of code ran (see
// tests/sequence-call-growth.test.ts for why the debugger is on and counting
// starts before the code loads). A pass that is linear in its labels runs its
// hottest block about twice as often when the labels double; one that tests
// every candidate against every label placed so far runs it four times as
// often. Before #3527, at 100 → 200 labels:
//   computeQuadrantPointLabels (scatter, quadrant) tested each candidate
//     against every placed label, every point and every obstacle, and its
//     least-overlap fallback summed over all three;
//   createLabelPlacement (radar's vertex values, through placeLabels) tested
//     each spot against every placed label and every marker.
// Both now read a grid of the boxes near the candidate.
//
// The direct tests hold the density constant: the plot's area grows with the
// label count. A fixed-size plot gets crowded as points are added, and a
// crowded label walks further before it finds room and, when it finds none,
// scores every spot against the labels piled there. That is placement work
// that grows with crowding, not a scan, so a fixed-size scatter chart is not
// measured here, and nor is a radar chart: its vertex values crowd the same
// way (24 → 48 axes reads 2.88×, too near the bound to hold), and they place
// through placeLabels, the second case below. A quadrant chart is measured.
//
// It imports `./perf-helpers`, which puts it in the `growth` project: run on
// its own and without the suite's coverage, which would share these counters.
import { describe, expect, it, vi } from 'vitest';
import { Session } from 'node:inspector/promises';
import { growthExponent } from './perf-helpers';

/** A fixed pseudo-random sequence in [0, 1), so every run sees one input. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Plot area per label, px²: room for a short label beside each point. */
const AREA_PER_LABEL = 120 * 90;

/** `n` points scattered over a square plot of `n` × AREA_PER_LABEL. */
function points(n: number, seed: number) {
  const side = Math.sqrt(n * AREA_PER_LABEL);
  const r = random(seed);
  const pts = Array.from({ length: n }, (_, i) => ({
    label: `Point ${String(i)}`,
    cx: r() * side,
    cy: r() * side,
  }));
  return { pts, bounds: { left: 0, top: 0, right: side, bottom: side } };
}

function quadrantLabels(n: number) {
  const { pts, bounds } = points(n, 7);
  return async () =>
    (await import('../src/label-layout')).computeQuadrantPointLabels(
      pts,
      bounds,
      // A few fixed obstacles, as the quadrant names are.
      [
        { x: 10, y: 10, w: 80, h: 16 },
        { x: bounds.right - 90, y: 10, w: 80, h: 16 },
      ],
      4,
      11,
      false,
      { maxWidth: 90, maxLines: 2, lineHeight: 13 }
    );
}

function placedValues(n: number) {
  const { pts, bounds } = points(n, 13);
  const candidates = pts.map((p, i) => ({
    text: String(i * 7),
    priority: i,
    spots: [
      { x: p.cx, y: p.cy - 8, anchor: 'middle' as const },
      { x: p.cx, y: p.cy + 16, anchor: 'middle' as const },
      { x: p.cx + 8, y: p.cy + 4, anchor: 'start' as const },
      { x: p.cx - 8, y: p.cy + 4, anchor: 'end' as const },
    ],
  }));
  const markers = pts.map((p) => ({ cx: p.cx, cy: p.cy, r: 4 }));
  return async () =>
    (await import('../src/utils/place-labels')).placeLabels(candidates, {
      fontSize: 11,
      markers,
      bounds,
    });
}

function chart(
  head: string[],
  n: number,
  line: (i: number, r: () => number) => string
) {
  const r = random(11);
  const src = [
    ...head,
    ...Array.from({ length: n }, (_, i) => line(i, r)),
  ].join('\n');
  return async () =>
    (await import('../src/render')).render(src, {
      theme: 'light',
      palette: 'nord',
    });
}

const quadrantChart = (n: number) =>
  chart(
    ['quadrant Growth', 'x-labels Low, High', 'y-labels Low, High'],
    n,
    (i, r) => `Q${String(i)} ${r().toFixed(3)} ${r().toFixed(3)}`
  );

/** The run count of the hottest block of `file` during each of `runs`. */
async function hottestBlock(
  file: string,
  runs: readonly (() => unknown)[]
): Promise<number[]> {
  const session = new Session();
  session.connect();
  try {
    await session.post('Debugger.enable');
    await session.post('Profiler.enable');
    await session.post('Profiler.startPreciseCoverage', {
      callCount: true,
      detailed: true,
    });
    await session.post('Profiler.takePreciseCoverage');
    // Code compiled before counting began does not count: load it afresh.
    vi.resetModules();
    const counts: number[] = [];
    for (const run of runs) {
      await run();
      const { result } = await session.post('Profiler.takePreciseCoverage');
      let max = 0;
      for (const script of result) {
        if (!script.url.includes(`/src/${file}`)) continue;
        for (const f of script.functions) {
          for (const r of f.ranges) max = Math.max(max, r.count);
        }
      }
      counts.push(max);
    }
    await session.post('Profiler.stopPreciseCoverage');
    await session.post('Debugger.disable');
    return counts;
  } finally {
    session.disconnect();
  }
}

const FILE = 'label-layout.ts';

describe('point-label placement grows linearly, by count (#3527)', () => {
  for (const [what, make, small, large] of [
    ['computeQuadrantPointLabels, constant density', quadrantLabels, 100, 200],
    [
      'placeLabels (createLabelPlacement), constant density',
      placedValues,
      100,
      200,
    ],
    ['a quadrant chart', quadrantChart, 100, 200],
  ] as const) {
    it(`${what}: the hottest block of ${FILE} runs under 3× as often at ${String(large)} labels as at ${String(small)}`, async () => {
      const runSmall = make(small);
      const runLarge = make(large);
      // Each size twice: the second reading of a size must equal the first,
      // or the counts are not counting the work.
      const [s1, l1, s2, l2] = await hottestBlock(FILE, [
        runSmall,
        runLarge,
        runSmall,
        runLarge,
      ]);
      expect(s1, `${FILE} ran no counted block`).toBeGreaterThan(0);
      expect([s2, l2], 'a second reading of each size').toEqual([s1, l1]);
      const exponent = growthExponent(
        { n: small, ms: s1! },
        { n: large, ms: l1! }
      );
      expect(
        l1! / s1!,
        `${what}: ${String(s1)} → ${String(l1)} runs of the hottest block of ${FILE} (exponent ${exponent.toFixed(2)})`
      ).toBeLessThan(3);
    });
  }
});
