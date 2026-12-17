import { describe, expect, it } from 'vitest';

import { collapseMindmapTree } from '../src/mindmap/collapse';
import { FOLD_FAN_REACH, layoutMindmap } from '../src/mindmap/layout';
import { parseMindmap } from '../src/mindmap/parser';
import { getPalette } from '../src/palettes';

// #2646: what a mindmap's centring counts, and the leaves' shallow arc.

const palette = getPalette('slate').light;
const lay = (src: string, collapsed?: string[]) => {
  const parsed = parseMindmap(src, palette);
  const hidden = new Map<string, number>();
  for (const id of collapsed ?? []) hidden.set(id, 1);
  return layoutMindmap(parsed, palette, { hiddenCounts: hidden });
};
const byLabel = (l: ReturnType<typeof lay>, label: string) =>
  l.nodes.find((n) => n.label === label)!;

const MAP = [
  'mindmap Hub',
  '',
  'Left side: left',
  '  a',
  '  bb',
  '  ccc',
  '  dddd',
  '  eeeee',
  'Right side: right',
  '  x',
  '',
].join('\n');

describe('mindmap centring (#2646)', () => {
  it('sizes a bare leaf to its label, so a short one is narrow', () => {
    const l = lay(MAP);
    expect(byLabel(l, 'a').width).toBeLessThan(byLabel(l, 'eeeee').width);
  });

  it("reserves a folded branch's fan on its outer side", () => {
    const parsed = parseMindmap(MAP, palette);
    const right = parsed.roots[0]!.children.find((c) => c.label === 'Right')!;
    const folded = lay(MAP.replace('  x\n', ''), [right.id]);
    const r = byLabel(folded, 'Right');
    expect(folded.width - (r.x + r.width)).toBeGreaterThanOrEqual(
      FOLD_FAN_REACH
    );
  });
});

describe('the leaves’ arc (#2646)', () => {
  it('draws the outer leaves in toward the parent, the middle one not', () => {
    const l = lay(MAP);
    const parent = byLabel(l, 'Left');
    const gap = (label: string) => {
      const n = byLabel(l, label);
      return parent.x - (n.x + n.width);
    };
    expect(gap('ccc')).toBeGreaterThan(gap('a'));
    expect(gap('a')).toBeCloseTo(gap('eeeee'));
    expect(gap('ccc') - gap('a')).toBeGreaterThan(10);
  });
});

// A leaf drawn in beside a labelled branch further out ended short of the
// branch's line and crossed it (diagrammo/diagrammo#3090).

type Layout = ReturnType<typeof lay>;
type Curve = [number, number, number, number, number, number, number, number];

/** Two-sided layout of `src`, with the nodes `fold` picks folded. */
const layFolded = (src: string, fold: (id: string) => boolean): Layout => {
  const parsed = parseMindmap(src, palette);
  const ids = new Set<string>();
  const walk = (nodes: typeof parsed.roots): void => {
    for (const n of nodes) {
      if (n.parentId && n.children.length > 0 && fold(n.id)) ids.add(n.id);
      walk(n.children);
    }
  };
  walk(parsed.roots);
  const { roots, hiddenCounts } = collapseMindmapTree(parsed.roots, ids);
  return layoutMindmap({ ...parsed, roots }, palette, { hiddenCounts });
};

const curveOf = (path: string): Curve => {
  const nums = path.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g)!.map(Number);
  expect(nums).toHaveLength(8);
  return nums as Curve;
};

/** The curve's y at `x`; every edge runs one way in x, so bisect on t. */
const yAt = (c: Curve, x: number): number => {
  const at = (a: number, b: number, d: number, e: number, t: number) => {
    const u = 1 - t;
    return (
      u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * e
    );
  };
  const sign = c[6] > c[0] ? 1 : -1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (sign * at(c[0], c[2], c[4], c[6], mid) < sign * x) lo = mid;
    else hi = mid;
  }
  return at(c[1], c[3], c[5], c[7], (lo + hi) / 2);
};

/** Do two lines out of one parent swap order anywhere both are drawn? */
const cross = (a: Curve, b: Curve): boolean => {
  const span = Math.min(Math.abs(a[6] - a[0]), Math.abs(b[6] - b[0]));
  const dir = Math.sign(a[6] - a[0]);
  let above = false;
  let below = false;
  for (let i = 1; i <= 30; i++) {
    const x = a[0] + (dir * span * i) / 30;
    const d = yAt(a, x) - yAt(b, x);
    if (d > 0.01) above = true;
    if (d < -0.01) below = true;
  }
  return above && below;
};

const siblingCrossings = (l: Layout): string[] => {
  const label = new Map(l.nodes.map((n) => [n.id, n.label]));
  const found: string[] = [];
  l.edges.forEach((a, i) => {
    const ca = curveOf(a.path);
    for (const b of l.edges.slice(i + 1)) {
      if (b.sourceId !== a.sourceId) continue;
      const cb = curveOf(b.path);
      // The root's lines leave from two sides; only one side's can cross.
      if (Math.sign(ca[6] - ca[0]) !== Math.sign(cb[6] - cb[0])) continue;
      if (cross(ca, cb))
        found.push(`${label.get(a.targetId)} × ${label.get(b.targetId)}`);
    }
  });
  return found;
};

/** How far a node's facing edge sits from its parent's, in layout px. */
const gapTo = (l: Layout, parent: string, child: string): number => {
  const p = byLabel(l, parent);
  const c = byLabel(l, child);
  return c.x > p.x ? c.x - (p.x + p.width) : p.x - (c.x + c.width);
};

const byId = (src: string, label: string): string =>
  parseMindmap(src, palette).roots[0]!.children.find((c) => c.label === label)!
    .id;

const MIXED = [
  'mindmap Hub',
  '',
  'Trunk side: right',
  '  Upper branch',
  '    one',
  '    two',
  '  Leaf under it',
  '  Middle branch',
  '    three',
  '  Lower branch',
  '    four',
  '    five',
  '  Outermost leaf',
  'Other side: left',
  '  y',
  '',
].join('\n');

describe('lines from one parent never cross (#3090)', () => {
  it('keeps a leaf in the column when a branch sits further out', () => {
    const l = layFolded(MIXED, (id) => id !== byId(MIXED, 'Trunk'));
    expect(siblingCrossings(l)).toEqual([]);
    const column = gapTo(l, 'Trunk', 'Upper branch');
    expect(gapTo(l, 'Trunk', 'Leaf under it')).toBeCloseTo(column);
    // Nothing lies outside this one, so it keeps the arc.
    expect(gapTo(l, 'Trunk', 'Outermost leaf')).toBeLessThan(column - 10);
  });

  it('holds over generated maps, open and folded', () => {
    let seed = 3090;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const grow = (depth: number, out: string[]): void => {
      const kids = 1 + Math.floor(rand() * 6);
      for (let i = 0; i < kids; i++) {
        const name = 'word '.repeat(1 + Math.floor(rand() * 7)).trim();
        out.push(`${'  '.repeat(depth)}${name} ${out.length}`);
        if (depth < 3 && rand() < (depth === 0 ? 0.9 : 0.35))
          grow(depth + 1, out);
      }
    };
    const bad: string[] = [];
    let compared = 0;
    for (let i = 0; i < 60; i++) {
      const lines = ['mindmap Hub', ''];
      grow(0, lines);
      const src = lines.join('\n');
      for (const [state, fold] of [
        ['open', () => false],
        ['folded', () => rand() < 0.4],
      ] as const) {
        const l = layFolded(src, fold);
        compared += l.edges.length;
        for (const c of siblingCrossings(l)) bad.push(`${i} ${state}: ${c}`);
      }
    }
    expect(compared).toBeGreaterThan(1000);
    expect(bad).toEqual([]);
  });
});
