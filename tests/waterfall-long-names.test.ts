// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseWaterfall } from '../src/waterfall/parser';
import { renderWaterfall } from '../src/waterfall/renderer';
import { getPalette } from '../src/palettes';
import { FULL_TEXT_ATTR } from '../src/utils/full-text';

// #3601: a bridge of many steps (the stress fixture has 27) cut every name to ~5 characters with '…', so
// different steps read the same ('Cloud / hosti…' twice).

const palette = getPalette('nord').light;

function draw(src: string, width: number, height: number): HTMLDivElement {
  const parsed = parseWaterfall(src);
  expect(parsed.error).toBeNull();
  const container = document.createElement('div');
  renderWaterfall(container, parsed, palette, false, undefined, {
    width,
    height,
  });
  return container;
}

/** Each step's drawn name, its lines joined by a space, in row order. */
const drawnNames = (c: Element) =>
  [...c.querySelectorAll('.waterfall-label')].map((t) =>
    [...t.querySelectorAll('tspan')].map((s) => s.textContent).join(' ')
  );

describe('waterfall step names (#3601)', () => {
  const FIXTURE = readFileSync(
    'stress/waterfall/many-items--quarterly-expense-walk.dgmo',
    'utf8'
  );

  it('draws every name of the 27-step bridge whole', () => {
    const c = draw(FIXTURE, 1200, 800);
    const names = drawnNames(c);
    expect(names).toHaveLength(parseWaterfall(FIXTURE).rows.length);
    expect(names.filter((n) => n.includes('…'))).toEqual([]);
    expect(names).toContain('Cloud hosting, compute');
    expect(names).toContain('Cloud hosting, storage and egress');
    expect(names).toContain('Budgeted operating income');
    expect(names).toContain('Actual operating income');
    expect(c.querySelectorAll(`[${FULL_TEXT_ATTR}]`)).toHaveLength(0);
  });

  it('flips the bridge horizontal: names down the left, bars across', () => {
    const c = draw(FIXTURE, 1200, 800);
    const labels = [...c.querySelectorAll('.waterfall-label')];
    expect(new Set(labels.map((l) => l.getAttribute('text-anchor')))).toEqual(
      new Set(['end'])
    );
    const ys = labels.map((l) => Number(l.getAttribute('y')));
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  });

  it('wraps names over more lines before it flips', () => {
    const src = `waterfall Six steps
Opening balance for the year 500 total
New customer contracts signed +120
Renewals of existing contracts +80
Customers lost to competitors -60
Price changes across the catalogue +40
Closing balance for the year total
`;
    const c = draw(src, 600, 600);
    const labels = [...c.querySelectorAll('.waterfall-label')];
    // Still vertical: names centred under their bars.
    expect(labels[0]!.getAttribute('text-anchor')).toBe('middle');
    expect(drawnNames(c).filter((n) => n.includes('…'))).toEqual([]);
    const most = Math.max(
      ...labels.map((l) => l.querySelectorAll('tspan').length)
    );
    expect(most).toBeGreaterThan(2);
  });

  it('cuts a name past the column cap and keeps it whole in data-full-text', () => {
    const long =
      'A step name written out at very great length to describe one adjustment in far more words than any column could ever hold';
    expect(long.length).toBeGreaterThanOrEqual(120);
    const steps = Array.from(
      { length: 8 },
      (_, k) => `Step ${k + 1} +${k + 5}`
    );
    const src = [
      'waterfall Cap',
      'Start 100 total',
      `${long} +20`,
      ...steps,
      'End total',
      '',
    ].join('\n');
    const c = draw(src, 640, 480);
    const row = c.querySelector(`[${FULL_TEXT_ATTR}]`)!;
    expect(row).not.toBeNull();
    expect(row.getAttribute(FULL_TEXT_ATTR)).toBe(long);
    const label = row.querySelector('.waterfall-label')!;
    const lines = [...label.querySelectorAll('tspan')].map(
      (s) => s.textContent ?? ''
    );
    expect(lines.length).toBeLessThanOrEqual(2);
    expect(lines.at(-1)!.endsWith('…')).toBe(true);
    // Only the cut name carries the attribute.
    expect(c.querySelectorAll(`[${FULL_TEXT_ATTR}]`)).toHaveLength(1);
  });

  it('leaves a short bridge vertical with two-line names, as before', () => {
    const src = `waterfall Short
FY24 1200 total
New logos +340
Churn -180
FY25 total
`;
    const c = draw(src, 960, 480);
    const labels = [...c.querySelectorAll('.waterfall-label')];
    expect(
      labels.every((l) => l.getAttribute('text-anchor') === 'middle')
    ).toBe(true);
    expect(c.querySelectorAll(`[${FULL_TEXT_ATTR}]`)).toHaveLength(0);
  });
  it('stays vertical when flipping would stack the names, and marks the cut ones', () => {
    const steps = Array.from(
      { length: 40 },
      (_, k) => `Adjustment for the regional office number ${k + 1} +${k + 1}`
    );
    const src = [
      'waterfall Crowded',
      'Start 100 total',
      ...steps,
      'End total',
      '',
    ].join('\n');
    const c = draw(src, 960, 480);
    const labels = [...c.querySelectorAll('.waterfall-label')];
    expect(
      labels.every((l) => l.getAttribute('text-anchor') === 'middle')
    ).toBe(true);
    // Every cut name keeps its whole text.
    const rows = [...c.querySelectorAll('.waterfall-row')];
    const cutRows = rows.filter((r) =>
      (r.querySelector('.waterfall-label')?.textContent ?? '').includes('…')
    );
    expect(cutRows.length).toBeGreaterThan(0);
    const names = new Set([
      'Start',
      'End',
      ...steps.map((l) => l.replace(/ \+\d+$/, '')),
    ]);
    for (const r of cutRows)
      expect(names.has(r.getAttribute(FULL_TEXT_ATTR) ?? '')).toBe(true);
    // The name band stops at its cap: 18% of 480 px is 6 lines of 14 px.
    const most = Math.max(
      ...labels.map((l) => l.querySelectorAll('tspan').length)
    );
    expect(most).toBeLessThanOrEqual(6);
  });
});
