import { describe, expect, it } from 'vitest';

import { collapseMindmapTree } from '../src/mindmap/collapse';
import {
  foldFanHeight,
  LEAF_DOT_RADIUS,
  layoutMindmap,
} from '../src/mindmap/layout';
import { parseMindmap } from '../src/mindmap/parser';
import { getPalette } from '../src/palettes';

// diagrammo/diagrammo#2663: neighbouring folded nodes' fans of dots overlapped,
// because layout reserved the fan's reach but not its height.

const palette = getPalette('slate').light;
const kids = (n: number, p: string) =>
  Array.from({ length: n }, (_, i) => `    ${p}${i}`).join('\n');
const SRC = [
  'mindmap Hub',
  '',
  'Branch',
  '  Seven',
  kids(7, 's'),
  '  Five',
  kids(5, 'f'),
  '  Four',
  kids(4, 'g'),
  '',
].join('\n');

function layFolded(labels: string[]) {
  const parsed = parseMindmap(SRC, palette);
  const ids = new Set<string>();
  const walk = (n: (typeof parsed.roots)[number]) => {
    if (labels.includes(n.label)) ids.add(n.id);
    n.children.forEach(walk);
  };
  parsed.roots.forEach(walk);
  const { roots, hiddenCounts } = collapseMindmapTree(parsed.roots, ids);
  return layoutMindmap({ ...parsed, roots }, palette, { hiddenCounts });
}

describe('fold fan height (#2663)', () => {
  it('grows with the hidden child count and stops at the dot cap', () => {
    expect(foldFanHeight(1)).toBeCloseTo(2 * LEAF_DOT_RADIUS);
    expect(foldFanHeight(4)).toBeGreaterThan(foldFanHeight(3));
    expect(foldFanHeight(20)).toBe(foldFanHeight(7));
  });

  it('spaces folded siblings so their fans never overlap', () => {
    const l = layFolded(['Seven', 'Five', 'Four']);
    const at = (label: string) => {
      const n = l.nodes.find((x) => x.label === label)!;
      return n.y + n.height / 2;
    };
    const fans: [string, number][] = [
      ['Seven', 7],
      ['Five', 5],
      ['Four', 4],
    ];
    for (let i = 1; i < fans.length; i++) {
      const [a, na] = fans[i - 1]!;
      const [b, nb] = fans[i]!;
      const pitch = Math.abs(at(b) - at(a));
      expect(pitch).toBeGreaterThanOrEqual(
        (foldFanHeight(na) + foldFanHeight(nb)) / 2
      );
    }
  });

  it('leaves unfolded siblings at their usual spacing', () => {
    const open = layFolded([]);
    const n = open.nodes.find((x) => x.label === 'Seven')!;
    expect(n.height).toBeLessThan(foldFanHeight(7));
  });
});
