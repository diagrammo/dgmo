import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderDataChartD3 } from '../src/charts-d3/index';

// #2086: text over a mark must not catch the pointer, or the mark's hover ends.
const FIXTURES = [
  'bar-stack',
  'funnel',
  'sankey',
  'line-highlight',
  'overlay-pareto',
  'overlay-trend-line',
  'radar',
];

describe('data-chart text is pointer-transparent (#2086)', () => {
  for (const name of FIXTURES) {
    it(`${name}: every plot text has pointer-events none`, async () => {
      const src = readFileSync(
        resolve(__dirname, '../gallery/fixtures', `${name}.dgmo`),
        'utf8'
      );
      const svg = await renderDataChartD3(src, 'dark');
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const live = [...doc.querySelectorAll('text')].filter(
        (t) =>
          !t.closest(
            '.dgmo-axis-label, .chart-title, [data-legend-entry], .dgmo-ptlabel'
          )
      );
      expect(live.length).toBeGreaterThan(0);
      const bad = live.filter(
        (t) => t.getAttribute('pointer-events') !== 'none'
      );
      expect(bad.map((t) => t.textContent)).toEqual([]);
    });
  }
});

// #3129: a name beside its mark is the hover target for that mark, so the
// attribute must be absent from it. jsdom has no hit-testing; `pointer-events`
// is what the browser's hit-test reads, so assert it on the drawn element.
describe('names beside a mark catch the pointer (#3129)', () => {
  const SCATTER = `scatter Revenue vs. Payroll
x-axis Revenue
y-axis Payroll

MIA 113 83
ATH 131 99
KC 155 150
WSH 159 90
`;
  const parse = async (src: string) =>
    new DOMParser().parseFromString(
      await renderDataChartD3(src, 'dark'),
      'image/svg+xml'
    );

  it('scatter: every point name is hit-testable', async () => {
    const doc = await parse(SCATTER);
    const names = [...doc.querySelectorAll('text.dgmo-ptlabel')];
    expect(names.length).toBe(4);
    expect(
      names
        .filter((t) => t.getAttribute('pointer-events') === 'none')
        .map((t) => t.textContent)
    ).toEqual([]);
  });

  it('funnel: stage names beside the bands are hit-testable, values inside stay passive', async () => {
    const src = readFileSync(
      resolve(__dirname, '../gallery/fixtures/funnel.dgmo'),
      'utf8'
    );
    const doc = await parse(src);
    const named = [...doc.querySelectorAll('text.dgmo-ptlabel')];
    expect(named.length).toBeGreaterThan(0);
    expect(
      named.filter((t) => t.getAttribute('pointer-events') === 'none')
    ).toEqual([]);
    const inside = [...doc.querySelectorAll('text:not(.dgmo-ptlabel)')].filter(
      (t) => !t.closest('.dgmo-axis-label, .chart-title, [data-legend-entry]')
    );
    expect(
      inside.filter((t) => t.getAttribute('pointer-events') !== 'none')
    ).toEqual([]);
  });
});
