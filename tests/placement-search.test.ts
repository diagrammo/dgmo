import { describe, it, expect } from 'vitest';
import {
  dagreScored,
  searchPlacement,
  sourceOrder,
  type ScoredPlacement,
  type Shuffle,
} from '../src/utils/placement-search';

// Four boxes, two edges. CROSSED draws the edges as an X; CLEAN draws them
// side by side. Both run top to bottom, so neither draws an edge backward.
const box = (id: string, x: number, y: number) => ({
  id,
  x,
  y,
  width: 20,
  height: 20,
});
const CROSSED: ScoredPlacement = {
  nodes: [
    box('a', 0, 0),
    box('b', 200, 200),
    box('c', 200, 0),
    box('d', 0, 200),
  ],
  edges: [
    {
      source: 'a',
      target: 'b',
      points: [
        { x: 0, y: 0 },
        { x: 90, y: 100 },
        { x: 200, y: 200 },
      ],
    },
    {
      source: 'c',
      target: 'd',
      points: [
        { x: 200, y: 0 },
        { x: 110, y: 100 },
        { x: 0, y: 200 },
      ],
    },
  ],
};
const CLEAN: ScoredPlacement = {
  nodes: [
    box('a', 0, 0),
    box('b', 0, 200),
    box('c', 200, 0),
    box('d', 200, 200),
  ],
  edges: [
    {
      source: 'a',
      target: 'b',
      points: [
        { x: 0, y: 0 },
        { x: 0, y: 100 },
        { x: 0, y: 200 },
      ],
    },
    {
      source: 'c',
      target: 'd',
      points: [
        { x: 200, y: 0 },
        { x: 200, y: 100 },
        { x: 200, y: 200 },
      ],
    },
  ],
};

/** A fake dagre: every call is logged; `pick` chooses each call's placement. */
function fakePlace(
  pick: (ranker: string, seedIndex?: number) => ScoredPlacement
) {
  const calls: string[] = [];
  let seeds = 0;
  const place = (ranker: string, shuffle?: Shuffle) => {
    const seedIndex = shuffle ? seeds++ : undefined;
    calls.push(seedIndex === undefined ? ranker : `seed${seedIndex}`);
    return pick(ranker, seedIndex);
  };
  return { place, calls };
}

describe('searchPlacement — when the seed-shuffles stop (#1281)', () => {
  it('a placement with nothing to fix runs dagre once', () => {
    const { place, calls } = fakePlace(() => CLEAN);
    searchPlacement('TB', place, (g) => g);
    expect(calls).toEqual(['network-simplex']);
  });

  it('stops after six seed-shuffles in a row that do not lower badness', () => {
    // A crossing no candidate removes: before #1281 all 6 seeds ran (9 layouts).
    // Two until dagre 3.1.4, whose class and ER gallery fixtures reach zero
    // crossings only at the fourth seed, after three that lose (#2871). Four
    // until dagre 3.1.5, whose full flowchart fixture reaches zero only at
    // the sixth seed, after five that lose (#3372).
    const { place, calls } = fakePlace(() => CROSSED);
    const { g } = searchPlacement('TB', place, (p) => p);
    expect(g).toBe(CROSSED);
    expect(calls).toEqual([
      'network-simplex',
      'tight-tree',
      'longest-path',
      'seed0',
      'seed1',
      'seed2',
      'seed3',
      'seed4',
      'seed5',
    ]);
  });

  it('still finds a winner straight after one losing seed', () => {
    const { place, calls } = fakePlace((_r, seed) =>
      seed === 1 ? CLEAN : CROSSED
    );
    const { g } = searchPlacement('TB', place, (p) => p);
    expect(g).toBe(CLEAN);
    expect(calls.at(-1)).toBe('seed1');
  });
});

describe('dagreScored', () => {
  const lay = {
    node: (id: string) => ({ x: id.length, y: 1, width: 2, height: 3 }),
    edge: (v: string, w: string, name?: string) =>
      name === undefined
        ? { points: [{ x: 0, y: 0 }] }
        : name === '7'
          ? { points: [{ x: 7, y: 7 }] }
          : undefined,
  };

  it('reads node boxes and edge routes in the orders given', () => {
    const s = dagreScored(lay, [{ id: 'ab' }], [{ source: 'ab', target: 'c' }]);
    expect(s.nodes).toEqual([{ id: 'ab', x: 2, y: 1, width: 2, height: 3 }]);
    expect(s.edges[0]!.points).toEqual([{ x: 0, y: 0 }]);
  });

  it('keys multigraph edges by name, and a missing edge has no route', () => {
    const edges = [
      { source: 'a', target: 'b', n: 7 },
      { source: 'a', target: 'b', n: 8 },
    ];
    const s = dagreScored(lay, [], edges, (e) => String(e.n));
    expect(s.edges.map((e) => e.points)).toEqual([[{ x: 7, y: 7 }], []]);
  });

  it('sourceOrder copies without reordering', () => {
    const a = [3, 1, 2];
    const out = sourceOrder(a);
    expect(out).toEqual(a);
    expect(out).not.toBe(a);
  });
});
