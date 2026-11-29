// A line chart's point note is a quiet callout (#2385): a small filled dot in
// the series colour, a grey hairline leader ending in a tick into the text,
// and a bold headline over a muted description. Bar captions keep their own
// form. Asserted on the SVG's structure.

import { describe, it, expect } from 'vitest';
import { renderDataChartD3 } from '../src/charts-d3';
import { getPalette } from '../src/palettes';
import { splitHeadline } from '../src/annotations/notes';

const palette = getPalette('nord').light;
const parse = (svg: string) =>
  new DOMParser().parseFromString(svg, 'image/svg+xml');

describe('splitHeadline', () => {
  it('splits at the first middle dot', () => {
    expect(splitHeadline('v0.8.26 · tech radar, wireframe')).toEqual({
      head: 'v0.8.26',
      desc: 'tech radar, wireframe',
    });
    expect(splitHeadline('a · b · c')).toEqual({ head: 'a', desc: 'b · c' });
  });
  it('else at the first colon followed by a space', () => {
    expect(splitHeadline('Launch: public beta opens')).toEqual({
      head: 'Launch',
      desc: 'public beta opens',
    });
  });
  it('a dot wins over an earlier colon', () => {
    expect(splitHeadline('Q3: late · supplier slipped')).toEqual({
      head: 'Q3: late',
      desc: 'supplier slipped',
    });
  });
  it('a colon inside a time or ratio does not split', () => {
    expect(splitHeadline('Opens at 10:30')).toEqual({
      head: 'Opens at 10:30',
      desc: null,
    });
  });
  it('text with neither is all headline, no description', () => {
    expect(splitHeadline('Frankfurt opens')).toEqual({
      head: 'Frankfurt opens',
      desc: null,
    });
  });
});

describe('line note callout (#2385)', () => {
  const src = [
    'line Revenue',
    'Q1 4',
    'Q2 5',
    '  note v1.0 · public launch',
    'Q3 3',
    'Q4 6',
    '  note Frankfurt opens',
  ].join('\n');

  it('draws a filled dot, a grey hairline leader and tick, a bold headline over a muted description', async () => {
    const doc = parse(await renderDataChartD3(src, 'light', palette));
    const notes = [...doc.querySelectorAll('g.dgmo-chart-note')];
    expect(notes).toHaveLength(2);
    const [launch] = notes.filter((g) =>
      g.textContent?.includes('public launch')
    );
    const dot = launch!.querySelector('circle.dgmo-chart-note-dot')!;
    expect(dot).not.toBeNull();
    expect(Number(dot.getAttribute('r'))).toBeLessThanOrEqual(4);
    expect(dot.getAttribute('fill')).not.toBe('none');
    expect(launch!.querySelector('.dgmo-chart-note-ring')).toBeNull();
    const leader = launch!.querySelector('line.dgmo-chart-note-leader')!;
    expect(Number(leader.getAttribute('stroke-width'))).toBeLessThan(1);
    expect(leader.getAttribute('stroke')).not.toBe(palette.text);
    const head = launch!.querySelector('text.dgmo-chart-note-head')!;
    const desc = launch!.querySelector('text.dgmo-chart-note-desc')!;
    expect(head.textContent).toBe('v1.0');
    expect(head.getAttribute('font-weight')).toBe('bold');
    expect(desc.textContent).toBe('public launch');
    expect(desc.getAttribute('fill')).toBe(palette.textMuted);
    expect(desc.getAttribute('font-weight')).toBeNull();
    // The text stands beside its point, so the leader ends in a tick: a
    // horizontal stroke from the leader's end toward the headline.
    const tick = launch!.querySelector('line.dgmo-chart-note-tick')!;
    expect(tick).not.toBeNull();
    expect(tick.getAttribute('y1')).toBe(tick.getAttribute('y2'));
    expect(tick.getAttribute('x1')).toBe(leader.getAttribute('x2'));
    expect(tick.getAttribute('y1')).toBe(leader.getAttribute('y2'));
  });

  it('a note with no separator is one bold headline and no description', async () => {
    const doc = parse(await renderDataChartD3(src, 'light', palette));
    const [opens] = [...doc.querySelectorAll('g.dgmo-chart-note')].filter((g) =>
      g.textContent?.includes('Frankfurt')
    );
    const heads = opens!.querySelectorAll('text.dgmo-chart-note-head');
    expect([...heads].map((t) => t.textContent).join(' ')).toBe(
      'Frankfurt opens'
    );
    expect(opens!.querySelector('text.dgmo-chart-note-desc')).toBeNull();
  });

  it('every callout with a side leader ends in a tick', async () => {
    const doc = parse(
      await renderDataChartD3(src, 'light', palette, {
        width: 700,
        height: 400,
      })
    );
    for (const g of doc.querySelectorAll('g.dgmo-chart-note')) {
      const leader = g.querySelector('line.dgmo-chart-note-leader');
      if (!leader) continue;
      const head = g.querySelector('text.dgmo-chart-note-head')!;
      const ey = Number(leader.getAttribute('y2'));
      const hy = Number(head.getAttribute('y'));
      // A leader meeting the headline's row from the side has a tick.
      if (Math.abs(ey - (hy - 4)) < 4)
        expect(g.querySelector('line.dgmo-chart-note-tick')).not.toBeNull();
    }
  });

  it("leaves a bar chart's captions and a scatter's notes in their own form", async () => {
    const bar = await renderDataChartD3(
      'bar S\nA 4\nB 6\n  note v1.0 · public launch\nC 3',
      'light',
      palette
    );
    expect(bar).not.toContain('dgmo-chart-note-dot');
    expect(bar).not.toContain('dgmo-chart-note-head');
    const scatter = await renderDataChartD3(
      'scatter S\nA 1 2\nB 4 8\n  note v1.0 · public launch\nC 6 3',
      'light',
      palette
    );
    expect(scatter).toContain('dgmo-chart-note-ring');
    expect(scatter).not.toContain('dgmo-chart-note-dot');
  });
});
