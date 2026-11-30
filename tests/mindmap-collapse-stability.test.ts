import { describe, it, expect } from 'vitest';
import { render } from '../src/render';

// Folding a branch must not recolour it or move any branch to the other side
// (#2544). Before the fix, hues followed layout order and the two-sided split
// weighed a folded branch as one leaf, so collapsing Celestial Fix moved
// Charts to the left and swapped the two branches' colours.

const source = (collapse: boolean): string =>
  [
    'mindmap Reckoning',
    '  Dead Reckoning',
    '    Speed',
    '    Time',
    '    Drift',
    `  Celestial Fix${collapse ? ' collapsed: true' : ''}`,
    '    Sun altitude',
    '    Star sights',
    '    Error',
    '  Charts',
    '    Scale',
    '    Grid',
    '    Sea area',
  ].join('\n');

/** Source line → [stroke, side of root] for every branch pill. */
async function branches(
  collapse: boolean
): Promise<Map<number, [string, 'left' | 'right']>> {
  const { svg } = await render(source(collapse));
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const rectAt = (line: number): Element => {
    const g = doc.querySelector(`g.mindmap-node[data-line-number="${line}"]`);
    if (!g) throw new Error(`no node at line ${line}`);
    return g.querySelector('rect')!;
  };
  const centre = (r: Element): number =>
    Number(r.getAttribute('x')) + Number(r.getAttribute('width')) / 2;
  const rootX = centre(rectAt(1));
  const out = new Map<number, [string, 'left' | 'right']>();
  for (const line of [2, 6, 10]) {
    const r = rectAt(line);
    out.set(line, [
      r.getAttribute('stroke') ?? '',
      centre(r) < rootX ? 'left' : 'right',
    ]);
  }
  return out;
}

describe('mindmap collapse keeps branch colour and side (#2544)', () => {
  it('folding a branch changes no branch colour', async () => {
    const open = await branches(false);
    const folded = await branches(true);
    for (const line of [2, 6, 10]) {
      expect(folded.get(line)![0]).toBe(open.get(line)![0]);
    }
    // Three distinct hues, or the comparison above proves nothing.
    expect(new Set([...open.values()].map(([s]) => s)).size).toBe(3);
  });

  it('folding a branch moves no branch to the other side', async () => {
    const open = await branches(false);
    const folded = await branches(true);
    for (const line of [2, 6, 10]) {
      expect(folded.get(line)![1]).toBe(open.get(line)![1]);
    }
    expect(open.get(6)![1]).toBe('left'); // the split is two-sided at all
  });
});
