// `side: left|right` places a branch of the root (#2628).
import { describe, expect, it } from 'vitest';

import {
  insertMindmapChild,
  moveMindmapNode,
  moveMindmapNodes,
  placeMindmapBranch,
  placeMindmapBranchGroup,
  setMindmapNodeSide,
} from '../src/mindmap/edit';
import { layoutMindmap } from '../src/mindmap/layout';
import { parseMindmap } from '../src/mindmap/parser';
import type { MindmapLayoutResult } from '../src/mindmap/types';
import { getPalette } from '../src/palettes';

const palette = getPalette('bold').light;

// The owner's map: four branches, and a lone new pill.
const HARBOUR = (newIdea: string) => `mindmap Booty
Ships
  Galleons
  Sloops
  Frigates
${newIdea}
Armaments
  Cannons
    Powder
    Shot
  Cutlasses
  Muskets
Dry Goods
  Spices
    Nutmeg
    Pepper
    Cloves
  Silk
  Salt Cod
  Tobacco`;

const where = (layout: MindmapLayoutResult, label: string): string => {
  const at = (l: string) => {
    const n = layout.nodes.find((x) => x.label === l)!;
    return { x: n.x + n.width / 2, y: n.y + n.height / 2, n };
  };
  const root = at('Booty');
  const me = at(label);
  if (Math.abs(me.x - root.x) < 1) return me.y < root.y ? 'above' : 'below';
  return me.x > root.x ? 'right' : 'left';
};

describe('mindmap side (#2628)', () => {
  it('without a side, a lone new branch goes on a side (#2660)', () => {
    const layout = layoutMindmap(parseMindmap(HARBOUR('New idea')), palette);
    expect(['left', 'right']).toContain(where(layout, 'New idea'));
  });

  it('side: right keeps it on the right', () => {
    const layout = layoutMindmap(
      parseMindmap(HARBOUR('New idea side: right')),
      palette
    );
    expect(where(layout, 'New idea')).toBe('right');
  });

  it('side: left wins over balance, and the rest balance around it', () => {
    const layout = layoutMindmap(
      parseMindmap('mindmap Booty\nA side: left\n  a1\n  a2\nB\nC\nD'),
      palette
    );
    expect(where(layout, 'A')).toBe('left');
    const sides = ['B', 'C', 'D'].map((l) => where(layout, l));
    expect(sides).toContain('right');
  });

  it('reads side as a field, not a metadata row', () => {
    const p = parseMindmap('mindmap R\nA side: Left, color: red');
    const a = p.roots[0]!.children[0]!;
    expect(a.side).toBe('left');
    expect(a.metadata['side']).toBeUndefined();
    expect(p.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('warns on a bad value and on a node that is not a branch of the root', () => {
    const bad = parseMindmap('mindmap R\nA side: up');
    expect(bad.roots[0]!.children[0]!.side).toBeUndefined();
    expect(bad.diagnostics.map((d) => d.message).join()).toMatch(
      /left or right/
    );
    const deep = parseMindmap('mindmap R\nA\n  B side: left');
    expect(deep.diagnostics.map((d) => d.message).join()).toMatch(
      /only places a branch of the root/
    );
  });
});

describe('setMindmapNodeSide', () => {
  it('writes, replaces and removes the side', () => {
    const text = 'mindmap R\nA description: x\nB';
    const one = setMindmapNodeSide(text, 2, 'right');
    expect(one.ok && one.text).toBe(
      'mindmap R\nA description: x, side: right\nB'
    );
    const two = setMindmapNodeSide(one.ok ? one.text : '', 2, 'left');
    expect(two.ok && two.text).toBe(
      'mindmap R\nA description: x, side: left\nB'
    );
    const bare = setMindmapNodeSide(text, 3, 'left');
    expect(bare.ok && bare.text).toBe(
      'mindmap R\nA description: x\nB side: left'
    );
    const off = setMindmapNodeSide(two.ok ? two.text : '', 2, null);
    expect(off.ok && off.text).toBe(text);
  });

  it('keeps a bare collapsed flag last', () => {
    const r = setMindmapNodeSide('mindmap R\nA collapsed\n  a', 2, 'left');
    expect(r.ok && r.text).toBe('mindmap R\nA side: left, collapsed\n  a');
  });
});

describe('placeMindmapBranch', () => {
  const before = HARBOUR('').replace('\n\n', '\n');
  const sides = (text: string) => {
    const layout = layoutMindmap(parseMindmap(text), palette);
    return Object.fromEntries(
      ['Ships', 'Armaments', 'Dry Goods', 'New idea'].map((l) => [
        l,
        layout.nodes.some((n) => n.label === l) ? where(layout, l) : null,
      ])
    );
  };

  it('a drop between two right branches lands there and moves nothing else', () => {
    const was = sides(before);
    // Add as the root's child, then move it to sit after Ships.
    const added = insertMindmapChild(before, 1, 'New idea');
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const ships = parseMindmap(added.text).roots[0]!.children[0]!;
    const moved = moveMindmapNode(added.text, added.line!, {
      parentLine: 1,
      index: 1,
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const r = placeMindmapBranch(before, moved.text, moved.line!, 'right');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const now = sides(r.text);
    expect(now['New idea']).toBe('right');
    for (const l of ['Ships', 'Armaments', 'Dry Goods'])
      expect(now[l]).toBe(was[l]);
    const y = (l: string) =>
      layoutMindmap(parseMindmap(r.text), palette).nodes.find(
        (n) => n.label === l
      )!.y;
    expect(y(ships.label)).toBeLessThan(y('New idea'));
    expect(y('New idea')).toBeLessThan(y('Armaments'));
  });

  it('a new placed branch moves no other one, so nothing else is written', () => {
    const r = placeMindmapBranch(
      'mindmap R\nA\nB',
      'mindmap R\nA\nB\nC',
      4,
      'right'
    );
    expect(r.ok && r.text).toBe('mindmap R\nA\nB\nC side: right');
  });

  it('a moved branch pins the ones its leaving would move', () => {
    // A right, B left, C right. Placing A takes it out of the balance, so B
    // would go right; B keeps its old side in writing, and C, then alone in
    // the balance, stays right unwritten.
    const text = 'mindmap R\nA\nB\nC';
    const r = placeMindmapBranch(text, text, 2, 'left', 2);
    expect(r.ok && r.text).toBe('mindmap R\nA side: left\nB side: left\nC');
  });

  it('writes nothing else when the drop moves nothing', () => {
    const r = placeMindmapBranch(
      'mindmap R\nA\nB',
      'mindmap R\nA\nB\nC',
      4,
      'left'
    );
    expect(r.ok && r.text).toBe('mindmap R\nA\nB\nC side: left');
  });
});

describe('placeMindmapBranchGroup (#2635)', () => {
  it('puts every branch of a group on the side and keeps the others', () => {
    const before = HARBOUR('').replace('\n\n', '\n');
    const was = Object.fromEntries(
      ['Ships', 'Armaments', 'Dry Goods'].map((l) => [
        l,
        where(layoutMindmap(parseMindmap(before), palette), l),
      ])
    );
    // Galleons (3) and Cannons (7) become branches of the root on the left.
    const moved = moveMindmapNodes(before, [3, 7], {
      parentLine: 1,
      index: 0,
    });
    if (!moved.ok) throw new Error(moved.reason);
    const r = placeMindmapBranchGroup(before, moved.text, moved.lines, 'left');
    if (!r.ok) throw new Error(r.reason);
    const layout = layoutMindmap(parseMindmap(r.text), palette);
    expect(where(layout, 'Galleons')).toBe('left');
    expect(where(layout, 'Cannons')).toBe('left');
    for (const l of ['Ships', 'Armaments', 'Dry Goods'])
      expect(where(layout, l)).toBe(was[l]);
    expect(r.lines).toEqual(moved.lines);
  });

  it('with one line writes what placeMindmapBranch writes', () => {
    const text = 'mindmap R\nA\nB\nC';
    const one = placeMindmapBranch(text, text, 2, 'left', 2);
    const group = placeMindmapBranchGroup(text, text, [2], 'left', [2]);
    expect(group.ok && group.text).toBe(one.ok && one.text);
  });
});
