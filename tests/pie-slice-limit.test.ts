// pie-slice-limit.test.ts — a pie draws at most MAX_PIE_SLICES slices; past
// it the smallest fold into one trailing "Other" with a warning (#2456).
import { describe, it, expect } from 'vitest';
import { parseChart } from '../src/chart';
import { MAX_PIE_SLICES } from '../src/charts-d3/pie-limits';
import { renderDataChartD3 } from '../src/charts-d3/index';

const pie = (n: number, extra: string[] = []) =>
  [
    'pie Many slices',
    ...extra,
    '',
    // S1 is the largest; values fall with the index.
    ...Array.from({ length: n }, (_, i) => `S${i + 1} ${n - i}`),
  ].join('\n');

const CODE = 'W_PIE_TOO_MANY_SLICES';

describe('pie slice limit', () => {
  it(`${MAX_PIE_SLICES} slices fold nothing`, () => {
    const p = parseChart(pie(MAX_PIE_SLICES));
    expect(p.diagnostics.filter((d) => d.code === CODE)).toHaveLength(0);
    expect(p.data).toHaveLength(MAX_PIE_SLICES);
    expect(p.data.some((d) => d.label === 'Other')).toBe(false);
  });

  it('200 slices keep the largest and fold the rest into Other, with a warning', () => {
    const p = parseChart(pie(200));
    const hits = p.diagnostics.filter((d) => d.code === CODE);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.severity).toBe('warning');
    // On the first folded row: S12 sits on line 3 + 11.
    expect(hits[0]!.line).toBe(3 + MAX_PIE_SLICES - 1);
    expect(hits[0]!.message).toContain('200 slices');
    expect(hits[0]!.message).toContain(`${MAX_PIE_SLICES} are drawn`);
    expect(p.data).toHaveLength(MAX_PIE_SLICES);
    expect(p.data.map((d) => d.label)).toEqual([
      ...Array.from({ length: MAX_PIE_SLICES - 1 }, (_, i) => `S${i + 1}`),
      'Other',
    ]);
    const total = (200 * 201) / 2;
    expect(p.data.reduce((a, d) => a + d.value, 0)).toBe(total);
  });

  it('keeps the largest slices wherever they sit, in source order', () => {
    const rows = Array.from({ length: 20 }, (_, i) => `R${i + 1} 1`);
    rows[19] = 'R20 50';
    const p = parseChart(['pie Mixed', '', ...rows].join('\n'));
    expect(p.data[0]!.label).toBe('R1');
    expect(p.data.at(-2)!.label).toBe('R20');
    expect(p.data.at(-1)!.label).toBe('Other');
    expect(p.data).toHaveLength(MAX_PIE_SLICES);
  });

  it('merges with an other-below Other instead of drawing two', () => {
    const p = parseChart(pie(200, ['other-below 0.1%']));
    expect(p.data.filter((d) => d.label === 'Other')).toHaveLength(1);
    expect(p.data).toHaveLength(MAX_PIE_SLICES);
    expect(p.data.reduce((a, d) => a + d.value, 0)).toBe((200 * 201) / 2);
  });

  it('the waffle variant folds the same way', () => {
    const p = parseChart(pie(200, ['waffle']));
    expect(p.diagnostics.some((d) => d.code === CODE)).toBe(true);
    expect(p.data).toHaveLength(MAX_PIE_SLICES);
  });

  it('the 200-slice file draws MAX_PIE_SLICES wedges', async () => {
    const svg = await renderDataChartD3(pie(200), 'light');
    expect(svg.match(/<path[^>]*data-line-number/g)).toHaveLength(
      MAX_PIE_SLICES
    );
  });
});
