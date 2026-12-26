// Block diagrams: `rows: N` tall boxes and `- note` lines in a box (#2841).
// The Business Model Canvas is the case the row was filed for: three boxes two
// rows tall, the boxes between them stacked, and a bottom row split in half.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseBlock } from '../src/block/parser';
import { layoutBlock, type BlockLayoutItem } from '../src/block/layout';
import { renderBlock } from '../src/block/renderer';
import { getPalette } from '../src/palettes';
import {
  isBlockNode,
  type BlockGrid,
  type BlockNode,
} from '../src/block/types';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  for (const [k, value] of Object.entries({
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  })) {
    Object.defineProperty(globalThis, k, { value, configurable: true });
  }
});

const CANVAS = [
  'block Business Model Canvas',
  '[Key Partners] rows: 2, span: 2 [Key Activities] span: 2 [Value Propositions] rows: 2, span: 2 [Customer Relationships] span: 2 [Customer Segments] rows: 2, span: 2',
  '[Key Resources] span: 2 [Channels] span: 2',
  '[Cost Structure] span: 5 [Revenue Streams] span: 5',
].join('\n');

function nodes(grid: BlockGrid): BlockNode[] {
  return grid.rows.flat().filter(isBlockNode);
}

function node(grid: BlockGrid, label: string): BlockNode {
  const n = nodes(grid).find((c) => c.label === label);
  if (!n) throw new Error(`no block ${label}`);
  return n;
}

function item(items: BlockLayoutItem[], label: string): BlockLayoutItem {
  const it = items.find((i) => i.label === label);
  if (!it) throw new Error(`no item ${label}`);
  return it;
}

function overlap(a: BlockLayoutItem, b: BlockLayoutItem): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

describe('block — rows: N (tall boxes)', () => {
  it('reads rows: as a row span, not as metadata', () => {
    const r = parseBlock(CANVAS);
    expect(r.error).toBeNull();
    expect(r.diagnostics).toEqual([]);
    const kp = node(r.top, 'Key Partners');
    expect(kp.rows).toBe(2);
    expect(kp.span).toBe(2);
    expect(kp.metadata).toEqual({});
    expect(node(r.top, 'Key Activities').rows).toBe(1);
  });

  it('flows the next row around the tall boxes, and infers the width', () => {
    const r = parseBlock(CANVAS);
    expect(r.top.cols).toBe(10);
    const col = (l: string) => node(r.top, l).col;
    expect(
      [
        'Key Partners',
        'Key Activities',
        'Value Propositions',
        'Customer Relationships',
        'Customer Segments',
      ].map(col)
    ).toEqual([0, 2, 4, 6, 8]);
    expect(col('Key Resources')).toBe(2);
    expect(col('Channels')).toBe(6);
    expect([col('Cost Structure'), col('Revenue Streams')]).toEqual([0, 5]);
  });

  it('draws a tall box over both rows, with the stacked pair inside its height', () => {
    const r = parseBlock(CANVAS);
    const { items } = layoutBlock(r.top);
    const kp = item(items, 'Key Partners');
    const ka = item(items, 'Key Activities');
    const kr = item(items, 'Key Resources');
    const vp = item(items, 'Value Propositions');
    const cost = item(items, 'Cost Structure');
    expect(ka.y).toBe(kp.y);
    expect(kr.y).toBeGreaterThan(ka.y + ka.h);
    expect(kp.y + kp.h).toBe(kr.y + kr.h);
    expect(vp.h).toBe(kp.h);
    expect(kr.x).toBe(ka.x);
    expect(item(items, 'Channels').x).toBe(
      item(items, 'Customer Relationships').x
    );
    expect(cost.y).toBeGreaterThan(kp.y + kp.h);
    expect(cost.x).toBe(kp.x);
    expect(
      item(items, 'Revenue Streams').x + item(items, 'Revenue Streams').w
    ).toBe(
      item(items, 'Customer Segments').x + item(items, 'Customer Segments').w
    );
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++)
        expect(
          overlap(items[i]!, items[j]!),
          `${items[i]!.label} / ${items[j]!.label}`
        ).toBe(false);
  });

  it('clamps rows: to the rows left in the grid', () => {
    const r = parseBlock('block\n[A] rows: 5 [B]\n[C]');
    expect(node(r.top, 'A').rows).toBe(2);
    expect(node(r.top, 'C').col).toBe(1);
  });

  it('ignores a rows: value that is not a whole number of at least 1', () => {
    const r = parseBlock('block\n[A] rows: 0 [B]\n[C] rows: x [D]');
    expect(node(r.top, 'A').rows).toBe(1);
    expect(node(r.top, 'C').rows).toBe(1);
    expect(node(r.top, 'C').col).toBe(0);
  });

  it('keeps spans in rows a tall box touches, and still even-fills the others', () => {
    const r = parseBlock('block\n[A] rows: 2 [B]\n[C]\n[D] [E]');
    expect(r.top.cols).toBe(2);
    expect(node(r.top, 'A').span).toBe(1);
    expect(node(r.top, 'C').span).toBe(1);
    expect(node(r.top, 'C').col).toBe(1);
    expect([node(r.top, 'D').span, node(r.top, 'E').span]).toEqual([1, 1]);
    const lone = parseBlock('block\n[A] [B]\n[Wide]');
    expect(node(lone.top, 'Wide').span).toBe(2);
  });

  it('grows the last covered row when a tall box needs more height', () => {
    const notes = Array.from({ length: 8 }, (_, i) => `  - note ${i + 1}`);
    const src = ['block', 'columns 2', '[Tall] rows: 2', ...notes, '[B]'].join(
      '\n'
    );
    const r = parseBlock(src);
    // A lone `[Tall]` line carries the notes; [B] flows into column 1 beside it.
    expect(node(r.top, 'B').col).toBe(1);
    const { items } = layoutBlock(r.top);
    const tall = item(items, 'Tall');
    const b = item(items, 'B');
    expect(tall.h).toBeGreaterThan(46 * 2 + 12);
    expect(b.y + b.h).toBeLessThanOrEqual(tall.y + tall.h);
  });
});

describe('block — - note lines', () => {
  const SRC = [
    'block Stack',
    '[Frontend]',
    '  - React and Vite',
    '  - Served from the edge',
    '[Backend]',
    '  [API] [Worker]',
  ].join('\n');

  it('reads a lone block’s - lines as notes, not a container', () => {
    const r = parseBlock(SRC);
    expect(r.error).toBeNull();
    expect(r.diagnostics).toEqual([]);
    const fe = node(r.top, 'Frontend');
    expect(fe.notes).toEqual(['React and Vite', 'Served from the edge']);
    expect(fe.grid).toBeUndefined();
    expect(node(r.top, 'Backend').grid).toBeDefined();
  });

  it('warns on notes under a row of several blocks, naming the line', () => {
    const r = parseBlock('block\n[A] [B]\n  - lost');
    expect(r.error).toBeNull();
    const w = r.diagnostics.filter((d) => d.severity === 'warning');
    expect(w).toHaveLength(1);
    expect(w[0]!.line).toBe(3);
    expect(w[0]!.message).toContain('a block alone on its line');
    expect(nodes(r.top).every((n) => n.notes === undefined)).toBe(true);
  });

  it('makes the box tall enough for its notes, and wraps a long one', () => {
    const r = parseBlock(SRC);
    const { items } = layoutBlock(r.top);
    const fe = item(items, 'Frontend');
    expect(fe.noteLines).toEqual([
      ['React and Vite'],
      ['Served from the edge'],
    ]);
    expect(fe.h).toBeGreaterThan(46);
    const long = parseBlock(
      `block\ncolumns 3\n[Narrow]\n  - ${'word '.repeat(30).trim()}`
    );
    const n = layoutBlock(long.top).items[0]!;
    // A lone block fills the 3-column width; the note still needs more than one line.
    expect(n.noteLines![0]!.length).toBeGreaterThan(1);
  });

  it('draws the label and each note as text inside the box', () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 900 });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
    renderBlock(container, parseBlock(SRC), getPalette('nord').light, false);
    const notes = container.querySelector('.block-notes');
    expect(notes).not.toBeNull();
    const texts = [...notes!.querySelectorAll('text')].map(
      (t) => t.textContent
    );
    expect(texts).toEqual(['•', 'React and Vite', '•', 'Served from the edge']);
    const cell = notes!.parentElement!;
    const rect = cell.querySelector('rect')!;
    const top = Number(rect.getAttribute('y'));
    const bottom = top + Number(rect.getAttribute('height'));
    for (const t of notes!.querySelectorAll('text')) {
      const y = Number(t.getAttribute('y'));
      expect(y).toBeGreaterThan(top);
      expect(y).toBeLessThan(bottom);
    }
  });
});
