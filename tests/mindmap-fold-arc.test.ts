import { describe, expect, it } from 'vitest';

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
