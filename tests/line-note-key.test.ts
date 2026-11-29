// A line chart whose notes cannot all sit clear draws them as numbered discs
// with a key (#2390). The fixture is the reporter's source; without its
// facet lines it is one crowded chart. A facet grid's notes are ticks and
// one list instead (#2491).

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDataChartD3 } from '../src/charts-d3';
import { noteBudget } from '../src/charts-d3/line';
import { getPalette } from '../src/palettes';

const palette = getPalette('nord').light;
const src = readFileSync(
  join(__dirname, 'fixtures', 'line-notes-2390.dgmo'),
  'utf8'
);

const parse = (svg: string) =>
  new DOMParser().parseFromString(svg, 'image/svg+xml');

describe('line notes that go to a key (#2390)', () => {
  // A faceted line chart draws its notes as ticks and one list (#2491,
  // tests/line-facet-notes.test.ts); a single chart still goes to a key.
  it('numbers a crowded single chart and keys every note', async () => {
    const lib = src
      .replace(/^facet.*\n/m, '')
      .replace(/^facet-free-y.*\n/m, '');
    const doc = parse(
      await renderDataChartD3(lib, 'light', palette, {
        width: 420,
        height: 300,
      })
    );
    const rows = doc.querySelectorAll('.dgmo-note-key-row').length;
    expect(rows).toBeGreaterThan(0);
    // One chart never mixes the two forms.
    expect(doc.querySelectorAll('.dgmo-chart-note-leader')).toHaveLength(0);
  });

  it('gives a bigger plot a bigger note budget', () => {
    expect(noteBudget(250, 130)).toBe(2);
    expect(noteBudget(40, 40)).toBe(1);
    expect(noteBudget(1100, 650)).toBeGreaterThan(20);
  });
});
