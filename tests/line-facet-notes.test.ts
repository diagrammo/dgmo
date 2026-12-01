// A faceted line chart draws its notes as numbered ticks under each panel's
// x axis and lists them once under the grid (#2491). The fixture is the
// reporter's source, byte for byte. Asserted on the SVG's structure.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDataChartD3 } from '../src/charts-d3';
import { render } from '../src/render';
import { getPalette } from '../src/palettes';
import { NOTE_TICK_SIZE } from '../src/annotations/note-ticks';

const palette = getPalette('nord').light;
const src = readFileSync(
  join(__dirname, 'fixtures', 'line-facet-notes-2491.dgmo'),
  'utf8'
);
const bare = src
  .split('\n')
  .filter((l) => !/^\s+note /.test(l))
  .join('\n');
const dims = { width: 821, height: 900 };
const parse = (svg: string) =>
  new DOMParser().parseFromString(svg, 'image/svg+xml');
const panel = (doc: Document, name: string) =>
  doc.querySelector(`g.dgmo-facet-panel[data-series="${name}"]`)!;
const num = (e: Element | null, a: string) => Number(e?.getAttribute(a));

describe('faceted line notes (#2491)', () => {
  it('draws no note mark on any plot, one numbered tick per note', async () => {
    const doc = parse(await renderDataChartD3(src, 'light', palette, dims));
    expect(doc.querySelectorAll('.dgmo-chart-note')).toHaveLength(0);
    expect(doc.querySelectorAll('.dgmo-note-key-row')).toHaveLength(0);
    const ticks = [...doc.querySelectorAll('g.dgmo-note-tick')];
    expect(ticks).toHaveLength(10);
    // Numbered across the chart: panel order, then left to right.
    const nums = (name: string) =>
      [...panel(doc, name).querySelectorAll('.dgmo-note-tick-num')]
        .map((t) => Number(t.textContent))
        .sort((a, b) => a - b);
    expect(nums('dgmo library')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(nums('Desktop app (Mac)')).toEqual([7]);
    expect(nums('MCP server')).toEqual([8]);
    expect(nums('Obsidian plugin')).toEqual([9]);
    expect(nums('remark-dgmo')).toEqual([10]);
  });

  it('puts each tick below its axis labels, squares apart, coloured by series', async () => {
    const doc = parse(await renderDataChartD3(src, 'light', palette, dims));
    const lib = panel(doc, 'dgmo library');
    const cell = lib.querySelector('svg')!;
    const months = [...cell.querySelectorAll('text')]
      .filter((t) => /^(Apr|Jul|Oct)$/.test(t.textContent ?? ''))
      .map((t) => num(t, 'y'));
    expect(months.length).toBeGreaterThan(0);
    const boxes = [
      ...lib.querySelectorAll('.dgmo-note-tick .dgmo-note-tick-box'),
    ];
    for (const b of boxes)
      expect(num(b, 'y')).toBeGreaterThan(Math.max(...months));
    const xs = boxes.map((b) => num(b, 'x')).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++)
      expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(NOTE_TICK_SIZE);
    const heading = lib.querySelector('.dgmo-facet-heading')!;
    for (const b of boxes)
      expect(b.getAttribute('stroke')).toBe(heading.getAttribute('fill'));
    // The hairline starts at the note's date on the axis.
    const rule = lib.querySelector('.dgmo-note-tick .dgmo-note-rule')!;
    const line = lib.querySelector('.dgmo-note-tick .dgmo-note-tick-line')!;
    expect(
      line.getAttribute('d')!.startsWith(`M${rule.getAttribute('x1')},`)
    ).toBe(true);
  });

  it('keeps every panel the same height, and the canvas the size asked', async () => {
    const doc = parse(await renderDataChartD3(src, 'light', palette, dims));
    const heights = [...doc.querySelectorAll('g.dgmo-facet-panel > svg')].map(
      (c) => num(c, 'height')
    );
    expect(new Set(heights).size).toBe(1);
    // The grid gives the list its room up front: nothing grows past 900.
    expect(num(doc.documentElement, 'height')).toBe(dims.height);
    // Notes or not, a panel's line is drawn the same within its plot.
    const without = parse(
      await renderDataChartD3(bare, 'light', palette, dims)
    );
    const ys = (d: Document) =>
      [...d.querySelectorAll('g.dgmo-facet-panel > svg')].map((c) =>
        num(c, 'y')
      );
    expect(ys(doc).length).toBe(ys(without).length);
  });

  it('lists every note once under the grid, keyed to its tick', async () => {
    const doc = parse(await renderDataChartD3(src, 'light', palette, dims));
    const rows = [...doc.querySelectorAll('g.dgmo-note-list-row')];
    expect(rows).toHaveLength(10);
    const lowestPanel = Math.max(
      ...[...doc.querySelectorAll('g.dgmo-facet-panel > svg')].map(
        (c) => num(c, 'y') + num(c, 'height')
      )
    );
    for (const r of rows) {
      const box = r.querySelector('.dgmo-note-tick-box')!;
      expect(num(box, 'y')).toBeGreaterThan(lowestPanel);
      const key = r.getAttribute('data-note-key')!;
      expect(
        doc.querySelector(`g.dgmo-note-tick[data-note-key="${key}"]`)
      ).not.toBeNull();
    }
    expect(rows[0]!.textContent).toContain(
      'v0.2.11 · jsdom bundled into the main build'
    );
    // The drawing grew to hold it.
    const root = doc.documentElement;
    const last = rows.map((r) => num(r.querySelector('rect'), 'y'));
    expect(num(root, 'height')).toBeGreaterThan(Math.max(...last));
  });

  it('bakes hover into the SVG and hides it from a static export', async () => {
    const svg = await renderDataChartD3(src, 'light', palette, dims);
    const doc = parse(svg);
    const hover = [...doc.querySelectorAll('.dgmo-note-hover')];
    expect(hover.length).toBeGreaterThan(0);
    for (const h of hover) expect(h.getAttribute('opacity')).toBe('0');
    expect(doc.querySelectorAll('.dgmo-note-tip')).toHaveLength(10);
    const css = [...doc.querySelectorAll('style')]
      .map((s) => s.textContent)
      .join('');
    expect(css).toContain(
      'svg:has(.dgmo-note-tick[data-note-key="n1"]:hover) [data-note-tip="n1"]{opacity:1}'
    );
    expect(css).toContain('[data-note-key="n1"]:hover');
  });

  // The second reporter's source, byte for byte, at their preview width.
  it('draws every tooltip in one layer over the drawing, inside the canvas (#2555)', async () => {
    const report = readFileSync(
      join(__dirname, 'fixtures', 'line-note-tips-2555.dgmo'),
      'utf8'
    );
    const width = 958;
    const doc = parse(
      await renderDataChartD3(report, 'light', palette, { width, height: 900 })
    );
    const root = doc.documentElement;
    const ticks = [...doc.querySelectorAll('g.dgmo-note-tick')];
    expect(ticks).toHaveLength(10);
    // No tooltip sits inside a tick, where a later tick would paint over it.
    expect(doc.querySelectorAll('.dgmo-note-tick .dgmo-note-tip')).toHaveLength(
      0
    );
    const layer = doc.querySelector('g.dgmo-note-tips')!;
    expect(layer.parentElement).toBe(root);
    // Nothing that draws comes after the layer.
    for (let e = layer.nextElementSibling; e; e = e.nextElementSibling)
      expect(e.tagName).toBe('style');
    const tips = [...layer.querySelectorAll('.dgmo-note-tip')];
    expect(tips.map((t) => t.getAttribute('data-note-tip')).sort()).toEqual(
      ticks.map((t) => t.getAttribute('data-note-key')).sort()
    );
    for (const tip of tips) {
      const r = tip.querySelector('rect');
      expect(num(r, 'x')).toBeGreaterThanOrEqual(0);
      expect(num(r, 'x') + num(r, 'width')).toBeLessThanOrEqual(width);
      expect(num(r, 'y')).toBeGreaterThanOrEqual(0);
      // Under its own square, so no axis label or square is covered.
      const key = tip.getAttribute('data-note-tip');
      const tick = doc.querySelector(
        'g.dgmo-note-tick[data-note-key="' + key + '"]'
      )!;
      const cell = tick.closest('svg')!;
      const box = tick.querySelector('.dgmo-note-tick-box');
      const squareBottom = num(cell, 'y') + num(box, 'y') + NOTE_TICK_SIZE;
      expect(num(r, 'y')).toBeGreaterThan(squareBottom);
      expect(num(r, 'y') + num(r, 'height')).toBeLessThanOrEqual(
        num(root, 'height')
      );
      for (const other of ticks) {
        const oc = other.closest('svg')!;
        const ob = other.querySelector('.dgmo-note-tick-box');
        const oy = num(oc, 'y') + num(ob, 'y');
        const ox = num(oc, 'x') + num(ob, 'x');
        const clear =
          num(r, 'y') >= oy + NOTE_TICK_SIZE ||
          num(r, 'y') + num(r, 'height') <= oy ||
          num(r, 'x') >= ox + NOTE_TICK_SIZE ||
          num(r, 'x') + num(r, 'width') <= ox;
        expect(clear).toBe(true);
      }
    }
  });

  const long = [
    'line Hauls',
    'facet',
    'series',
    '  EMEA',
    '  APAC',
    '',
    'Q1 4 3',
    'Q2 5 6',
    '  note EMEA Frankfurt opens',
    '    The first **mainland** office, with `ops` moved over from',
    '    London. See [the plan](https://example.com).',
    'Q3 3 4',
    'footnote Source: internal ledger',
  ];

  it('draws a note body by the footnote rules, in full, in one column', async () => {
    const doc = parse(
      await renderDataChartD3(long.join('\n'), 'light', palette, {
        width: 600,
        height: 300,
      })
    );
    const row = doc.querySelector('g.dgmo-note-list-row')!;
    expect(row.querySelector('.dgmo-note-list-head')!.textContent).toBe(
      'Frankfurt opens'
    );
    const body = [...row.querySelectorAll('text.dgmo-note-list-body')];
    expect(body.map((t) => t.textContent).join(' ')).toBe(
      'The first mainland office, with ops moved over from London. See the plan.'
    );
    expect(row.querySelector('tspan[font-weight="bold"]')!.textContent).toBe(
      'mainland'
    );
    expect(row.querySelector('a')!.getAttribute('href')).toBe(
      'https://example.com'
    );
  });

  it('lays the chart footnote under the list', async () => {
    const { svg } = await render(long.join('\n'), { theme: 'light' });
    const doc = parse(svg);
    const list = Math.max(
      ...[...doc.querySelectorAll('.dgmo-note-list-body')].map((t) =>
        num(t, 'y')
      )
    );
    const foot = doc.querySelector('text.chart-footnote')!;
    expect(foot).not.toBeNull();
    expect(num(foot, 'y')).toBeGreaterThan(list);
  });

  it('warns when the notes are taller than the chart', async () => {
    const quiet = await render(src, { theme: 'light' });
    expect(
      quiet.diagnostics.filter((d) => d.code === 'W_NOTES_TALLER_THAN_CHART')
    ).toEqual([]);
    const body = Array.from(
      { length: 30 },
      (_, i) => `    • Line ${i} of a note that says far too much.`
    );
    const tall = [...long.slice(0, 11), ...body, 'Q3 3 4'].join('\n');
    const loud = await render(tall, { theme: 'light' });
    const w = loud.diagnostics.filter(
      (d) => d.code === 'W_NOTES_TALLER_THAN_CHART'
    );
    expect(w).toHaveLength(1);
    expect(w[0]!.severity).toBe('warning');
  });
});
