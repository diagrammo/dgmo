// Projected values on a line chart (#2672): `projected [label]` indented
// under the row where the forecast starts. Every series is solid up to that
// row and dotted after it, joined at the row; projected points are hollow; a
// light tint covers the projected stretch with the label at the cut.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { parseChart } from '../src/chart';
import { getSimpleChartLegendGroups } from '../src/data-chart-parser';
import { renderDataChartD3 } from '../src/charts-d3';
import { getPalette } from '../src/palettes';

const palette = getPalette('nord').light;

let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
});
afterEach(() => host.remove());

async function draw(src: string): Promise<HTMLDivElement> {
  host.innerHTML = await renderDataChartD3(src, 'light', palette);
  return host;
}

const FORECAST = `line Revenue forecast
series Revenue blue, Costs orange

2022 12 10
2023 15 12
2024 19 14
2025 24 17
2026 28 19
  projected Estimated
2027 33 21
2028 38 23
2029 44 25
2030 51 27`;

describe('projected — parse', () => {
  it('records the cut row and its label', () => {
    const c = parseChart(FORECAST, palette);
    expect(c.diagnostics).toEqual([]);
    expect(c.projected).toEqual({
      index: 4,
      label: 'Estimated',
      lineNumber: 9,
    });
    expect(c.data).toHaveLength(9);
  });

  it('defaults the label to Projected', () => {
    const c = parseChart(FORECAST.replace('projected Estimated', 'projected'));
    expect(c.projected?.label).toBe('Projected');
  });

  it('keeps the first cut and warns on a second', () => {
    const c = parseChart(
      FORECAST.replace('2028 38 23', '2028 38 23\n  projected Again')
    );
    expect(c.projected?.index).toBe(4);
    expect(c.diagnostics.map((d) => d.severity)).toEqual(['warning']);
  });

  it('warns and ignores it on a bar chart', () => {
    const c = parseChart(`bar Sales
Q1 10
  projected
Q2 12`);
    expect(c.projected).toBeUndefined();
    expect(c.diagnostics[0]?.message).toContain('only supported on line');
  });
});

describe('projected — render', () => {
  it('draws each series solid then dotted, joined at the cut row', async () => {
    const h = await draw(FORECAST);
    const series = [...h.querySelectorAll('g.dgmo-series')];
    expect(series).toHaveLength(2);
    for (const g of series) {
      const solid = g.querySelector(
        'path.dgmo-series-line:not(.dgmo-series-projected)'
      )!;
      const dotted = g.querySelector('path.dgmo-series-projected')!;
      expect(dotted.getAttribute('stroke-dasharray')).toBeTruthy();
      expect(solid.getAttribute('stroke-dasharray')).toBeNull();
      expect(dotted.getAttribute('stroke')).toBe(solid.getAttribute('stroke'));
      // The solid path ends where the dotted one starts: no gap.
      const solidEnd = solid
        .getAttribute('d')!
        .match(/[\d.]+,[\d.]+(?=[^\d]*$)/)![0];
      const dottedStart = dotted
        .getAttribute('d')!
        .match(/^M([\d.]+,[\d.]+)/)![1];
      expect(dottedStart).toBe(solidEnd);
    }
  });

  it('fills actual points and leaves projected ones hollow', async () => {
    const h = await draw(FORECAST);
    const g = h.querySelector('g.dgmo-series')!;
    const stroke = g
      .querySelector('path.dgmo-series-line')!
      .getAttribute('stroke');
    const fills = [...g.querySelectorAll('circle.dgmo-pt')].map(
      (c) => c.getAttribute('fill') === stroke
    );
    expect(fills).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('tints the projected stretch and prints the label once', async () => {
    const h = await draw(FORECAST);
    expect(h.querySelectorAll('rect.dgmo-projected-tint')).toHaveLength(1);
    const label = h.querySelector('text.dgmo-projected-label')!;
    expect(label.textContent).toBe('Estimated');
  });

  it('keeps the legend to one entry per series', () => {
    const groups = getSimpleChartLegendGroups(parseChart(FORECAST, palette), [
      palette.colors.blue,
    ]);
    expect(groups[0]!.entries.map((e) => e.value)).toEqual([
      'Revenue',
      'Costs',
    ]);
  });

  it('draws nothing projected when the cut is the last row', async () => {
    const h = await draw(`line T
series A
2022 1
2023 2
  projected`);
    expect(h.querySelector('path.dgmo-series-projected')).toBeNull();
    expect(h.querySelector('rect.dgmo-projected-tint')).toBeNull();
  });
});
