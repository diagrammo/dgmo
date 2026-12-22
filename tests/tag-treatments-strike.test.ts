// The `struck` strike is its own line, outside the fade (#3228): WebKit draws a
// `text-decoration` strike about 1px thick, and under `faded` it all but vanished.
import { describe, it, expect } from 'vitest';
import { parseKanban } from '../src/kanban/parser';
import { renderKanban } from '../src/kanban/renderer';
import { getPalette } from '../src/palettes';
import {
  FADED_TREATMENT_OPACITY,
  STRUCK_LINE_ATTR,
  STRUCK_LINE_MIN_WIDTH,
  fadeChildren,
  styleLabel,
} from '../src/utils/tag-treatments';
import { measureText } from '../src/utils/text-measure';

const NS = 'http://www.w3.org/2000/svg';

function textIn(attrs: Record<string, string>, label: string) {
  const g = document.createElementNS(NS, 'g');
  const t = document.createElementNS(NS, 'text');
  for (const [k, v] of Object.entries(attrs)) t.setAttribute(k, v);
  t.textContent = label;
  g.appendChild(t);
  return { g, t };
}
const strike = (t: Element) => t.nextElementSibling as SVGLineElement;
const n = (el: Element, a: string) => Number(el.getAttribute(a));

describe('styleLabel strike line', () => {
  it('draws a line over the measured label, in its fill, thicker than 1px', () => {
    const { t } = textIn(
      { x: '42', y: '269', 'font-size': '12', fill: '#bf616a' },
      'Gone card'
    );
    styleLabel({ node: () => t }, { bold: false, struck: true });
    const line = strike(t);
    expect(line.tagName).toBe('line');
    expect(line.hasAttribute(STRUCK_LINE_ATTR)).toBe(true);
    expect(n(line, 'x1')).toBe(42);
    expect(n(line, 'x2')).toBeCloseTo(42 + measureText('Gone card', 12), 1);
    expect(n(line, 'y1')).toBe(n(line, 'y2'));
    expect(n(line, 'y1')).toBeLessThan(269);
    expect(n(line, 'y1')).toBeGreaterThan(269 - 12 * 0.5);
    expect(line.getAttribute('stroke')).toBe('#bf616a');
    expect(n(line, 'stroke-width')).toBeGreaterThanOrEqual(
      STRUCK_LINE_MIN_WIDTH
    );
    expect(t.getAttribute('text-decoration')).toBeNull();
  });

  it('centres on a middle anchor and sits near a central baseline', () => {
    const { t } = textIn(
      {
        x: '100',
        y: '50',
        'font-size': '13',
        'font-weight': 'bold',
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      },
      'Departing'
    );
    styleLabel({ node: () => t }, { bold: false, struck: true });
    const line = strike(t);
    const w = measureText('Departing', 13, { bold: true });
    expect(n(line, 'x1')).toBeCloseTo(100 - w / 2, 1);
    expect(n(line, 'x2')).toBeCloseTo(100 + w / 2, 1);
    expect(Math.abs(n(line, 'y1') - 50)).toBeLessThan(13 * 0.2);
  });

  it('moves with a dy, in ems or user units (#3346)', () => {
    const plain = textIn({ x: '0', y: '100', 'font-size': '10' }, 'Gone');
    const em = textIn(
      { x: '0', y: '100', 'font-size': '10', dy: '0.35em' },
      'Gone'
    );
    const px = textIn(
      { x: '0', y: '100', 'font-size': '10', dy: '-4' },
      'Gone'
    );
    for (const { t } of [plain, em, px])
      styleLabel({ node: () => t }, { bold: false, struck: true });
    const y = (t: Element) => n(strike(t), 'y1');
    expect(y(em.t)).toBeCloseTo(y(plain.t) + 3.5, 5);
    expect(y(px.t)).toBeCloseTo(y(plain.t) - 4, 5);
  });

  it('strikes each line of a label wrapped into tspans (#3346)', () => {
    const { g, t } = textIn(
      { x: '20', y: '60', 'font-size': '12', fill: '#333' },
      ''
    );
    const title = document.createElementNS(NS, 'title');
    title.textContent = 'the whole label, for the hover';
    t.appendChild(title);
    for (const [y, words] of [
      ['48', 'first line'],
      ['60', 'second'],
    ] as const) {
      const ts = document.createElementNS(NS, 'tspan');
      ts.setAttribute('x', '20');
      ts.setAttribute('y', y);
      ts.textContent = words;
      t.appendChild(ts);
    }
    styleLabel({ node: () => t }, { bold: false, struck: true });
    const lines = [...g.querySelectorAll(`[${STRUCK_LINE_ATTR}]`)];
    expect(lines).toHaveLength(2);
    expect(n(lines[0]!, 'x2') - n(lines[0]!, 'x1')).toBeCloseTo(
      measureText('first line', 12),
      1
    );
    expect(n(lines[1]!, 'x2') - n(lines[1]!, 'x1')).toBeCloseTo(
      measureText('second', 12),
      1
    );
    expect(n(lines[0]!, 'y1')).toBeLessThan(48);
    expect(n(lines[1]!, 'y1')).toBeLessThan(60);
    expect(n(lines[1]!, 'y1')).toBeGreaterThan(48);
    // Both after the text, in line order.
    expect(t.nextElementSibling).toBe(lines[0]);
    expect(lines[0]!.nextElementSibling).toBe(lines[1]);
  });

  it('measures the drawn words, not a hover title (#3346)', () => {
    const { t } = textIn({ x: '0', y: '10', 'font-size': '12' }, 'short');
    const title = document.createElementNS(NS, 'title');
    title.textContent = 'a much longer hover text than the label';
    t.appendChild(title);
    styleLabel({ node: () => t }, { bold: false, struck: true });
    expect(n(strike(t), 'x2')).toBeCloseTo(measureText('short', 12), 1);
  });

  it('keeps the decoration when the text cannot be measured', () => {
    const { t } = textIn({ 'font-size': '12' }, 'No position');
    styleLabel({ node: () => t }, { bold: false, struck: true });
    expect(t.getAttribute('text-decoration')).toBe('line-through');
    expect(t.nextElementSibling).toBeNull();
  });

  it('fadeChildren leaves the strike at full strength', () => {
    const { g, t } = textIn(
      { x: '0', y: '10', 'font-size': '12' },
      'Cancelled'
    );
    styleLabel({ node: () => t }, { bold: false, struck: true });
    fadeChildren({ node: () => g });
    expect(t.getAttribute('opacity')).toBe(String(FADED_TREATMENT_OPACITY));
    expect(strike(t).getAttribute('opacity')).toBeNull();
  });
});

describe('a struck faded kanban card (the #3228 report)', () => {
  it('fades the title but not its strike', () => {
    const P = getPalette('nord').dark;
    const src = [
      'kanban',
      'tag Status as st',
      '  Cancelled struck faded red',
      '',
      '[Done]',
      '  Gild the figurehead st: Cancelled',
    ].join('\n');
    const el = document.createElement('div');
    renderKanban(el, parseKanban(src, P), P, true, {
      exportDims: { width: 600, height: 400 },
      activeTagGroup: 'Status',
    } as never);
    const card = el.querySelector<SVGGElement>('.kanban-card')!;
    const title = card.querySelector(':scope > text')!;
    const line = strike(title);
    expect(title.getAttribute('opacity')).toBe(String(FADED_TREATMENT_OPACITY));
    expect(line.hasAttribute(STRUCK_LINE_ATTR)).toBe(true);
    expect(line.getAttribute('opacity')).toBeNull();
  });
});
