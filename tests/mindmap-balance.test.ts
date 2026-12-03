import { describe, it, expect } from 'vitest';
import { parseMindmap } from '../src/mindmap/parser';
import { layoutMindmap } from '../src/mindmap/layout';
import { collapseMindmapTree } from '../src/mindmap/collapse';
import { renderMindmap } from '../src/mindmap/renderer';
import { getPalette } from '../src/palettes';
import type { MindmapLayoutResult } from '../src/mindmap/types';

const palette = getPalette('bold').light;

// Four first-level branches weighing 2, 3, 1 and 11 leaves, the heavy one
// last: the shape of the map in #2565.
const LOPSIDED = `mindmap Voyage of the Revenge
  Charts
    Coastal soundings
    Star tables
  Hazards
    Reefs off the windward shore
    Storms out of the east
    Rival crews
  Mutiny
    Articles of agreement
  Crew Condition
    Deckhands
      Paid by the share
      No say in the course
      Sleeps on the open deck, whatever the weather brings
      Answers to the bosun
    Officers
      Chosen by a vote
      Must hold the trust of every watch
      Keeps the log
        Entries are read aloud each week
        Errors are not struck out
        Nothing is written after dark
    Stores
      Salt pork
      Fresh water for forty days at sea`;

const byLabel = (layout: MindmapLayoutResult, label: string) => {
  const n = layout.nodes.find((x) => x.label === label);
  if (!n) throw new Error(`no node ${label}`);
  return n;
};
const cx = (n: { x: number; width: number }) => n.x + n.width / 2;

describe('mindmap side balance (#2565)', () => {
  it('looks ahead: the heavy last branch gets a side to itself', () => {
    const layout = layoutMindmap(parseMindmap(LOPSIDED), palette, {
      vertical: false,
    });
    const rootX = cx(byLabel(layout, 'Voyage of the Revenge'));
    const side = (label: string) =>
      cx(byLabel(layout, label)) > rootX ? 'right' : 'left';
    // The first branch stays on the right; the walk put three of four there.
    expect(side('Charts')).toBe('right');
    expect(side('Hazards')).toBe('right');
    expect(side('Mutiny')).toBe('right');
    expect(side('Crew Condition')).toBe('left');
  });

  it('keeps the walk where the walk is already the most even split', () => {
    const layout = layoutMindmap(
      parseMindmap('mindmap R\n  A\n  B\n  C'),
      palette
    );
    const rootX = cx(byLabel(layout, 'R'));
    expect(cx(byLabel(layout, 'A'))).toBeGreaterThan(rootX);
    expect(cx(byLabel(layout, 'B'))).toBeLessThan(rootX);
    expect(cx(byLabel(layout, 'C'))).toBeGreaterThan(rootX);
  });
});

describe('every branch of the root sits on a side (#2660)', () => {
  const layout = layoutMindmap(parseMindmap(LOPSIDED), palette);
  const root = byLabel(layout, 'Voyage of the Revenge');

  it('puts no branch above or below the root, however small', () => {
    for (const label of ['Charts', 'Mutiny', 'Hazards', 'Crew Condition']) {
      const n = byLabel(layout, label);
      const beside = n.x >= root.x + root.width || n.x + n.width <= root.x;
      expect(beside, label).toBe(true);
    }
  });

  it('leaves the other branches on the two sides', () => {
    expect(cx(byLabel(layout, 'Hazards'))).not.toBeCloseTo(cx(root));
    expect(
      Math.sign(cx(byLabel(layout, 'Hazards')) - cx(root)) *
        Math.sign(cx(byLabel(layout, 'Crew Condition')) - cx(root))
    ).toBe(-1);
  });

  it('overlaps no two nodes', () => {
    const ns = layout.nodes;
    for (let i = 0; i < ns.length; i++) {
      for (let j = i + 1; j < ns.length; j++) {
        const a = ns[i]!;
        const b = ns[j]!;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, `${a.label} overlaps ${b.label}`).toBe(true);
      }
    }
  });

  it('keeps every branch where it is when one is folded', () => {
    const parsed = parseMindmap(LOPSIDED);
    const place = (l: MindmapLayoutResult, label: string) => {
      const r = byLabel(l, 'Voyage of the Revenge');
      const n = byLabel(l, label);
      return cx(n) > cx(r) ? 'right' : 'left';
    };
    const branches = ['Charts', 'Hazards', 'Mutiny', 'Crew Condition'];
    const open = branches.map((b) => place(layout, b));
    for (const folded of branches) {
      const id = parsed.roots[0]!.children.find((c) => c.label === folded)!.id;
      const pruned = collapseMindmapTree(parsed.roots, new Set([id]));
      const l = layoutMindmap({ ...parsed, roots: pruned.roots }, palette, {
        hiddenCounts: pruned.hiddenCounts,
      });
      expect(
        branches.map((b) => place(l, b)),
        `folding ${folded}`
      ).toEqual(open);
    }
  });
});

describe('mindmap node widths follow the text when allowed (#2565)', () => {
  const parsed = parseMindmap(LOPSIDED);
  const fixed = layoutMindmap(parsed, palette);
  const wide = layoutMindmap(parsed, palette, { widthFactor: 3 });

  it('keeps the fixed width as the ceiling by default', () => {
    // A bare leaf's box is its label (#2646), so short ones are narrower;
    // none grows past the fixed width.
    const widths = fixed.nodes.filter((n) => n.depth >= 2).map((n) => n.width);
    const ceiling = Math.max(...widths);
    expect(widths.every((w) => w <= ceiling)).toBe(true);
    expect(
      byLabel(fixed, 'Sleeps on the open deck, whatever the weather brings')
        .width
    ).toBe(ceiling);
    expect(new Set(widths).size).toBeGreaterThan(1);
  });

  it('lets a long leaf grow, so it wraps less and the map gets shorter', () => {
    const label = 'Sleeps on the open deck, whatever the weather brings';
    expect(byLabel(wide, label).width).toBeGreaterThan(
      byLabel(fixed, label).width
    );
    expect(byLabel(wide, label).height).toBeLessThan(
      byLabel(fixed, label).height
    );
    expect(wide.height).toBeLessThan(fixed.height);
  });

  it('does not widen a node whose text already fits', () => {
    expect(byLabel(wide, 'Rival crews').width).toBe(
      byLabel(fixed, 'Rival crews').width
    );
  });
});

describe('mindmap fits its shape to the canvas (#2565)', () => {
  // jsdom reports no size, so each container is given one.
  const render = (width: number, height: number): HTMLDivElement => {
    const container = document.createElement('div');
    container.getBoundingClientRect = () =>
      ({
        width,
        height,
        top: 0,
        left: 0,
        right: width,
        bottom: height,
      }) as DOMRect;
    const parsed = parseMindmap(LOPSIDED);
    renderMindmap(
      container,
      parsed,
      layoutMindmap(parsed, palette),
      palette,
      false
    );
    return container;
  };
  const lineCount = (c: HTMLDivElement): number =>
    c.querySelectorAll('.mindmap-node tspan').length;

  it('wraps less on a wide short canvas than on a narrow one of that height', () => {
    expect(lineCount(render(1400, 420))).toBeLessThan(
      lineCount(render(520, 420))
    );
  });

  it('never breaks a word to fit a small canvas: the map scales as one piece', () => {
    // The old fit narrowed the boxes under full-size text, so "Deckhands"
    // drew as "Deckhand" / "s" in a narrow column.
    const words = new Set(LOPSIDED.split(/[\s-]+/));
    const c = render(520, 260);
    const drawn = [...c.querySelectorAll('.mindmap-node text')].flatMap((t) => {
      const spans = [...t.querySelectorAll('tspan')];
      return (spans.length > 0 ? spans : [t]).map((e) => e.textContent ?? '');
    });
    expect(drawn.length).toBeGreaterThan(0);
    for (const line of drawn) {
      for (const word of line.split(/[\s-]+/).filter(Boolean)) {
        expect(words.has(word), `"${word}" in "${line}"`).toBe(true);
      }
    }
  });

  it('still draws on a canvas too short to leave the map any room', () => {
    const nodes = LOPSIDED.split('\n').length;
    expect(render(150, 60).querySelectorAll('.mindmap-node').length).toBe(
      nodes
    );
  });
});
