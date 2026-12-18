// funnel-text-contrast.test.ts — a stage's name and value are text on the page,
// so they read at 4.5 : 1 against it even when the stage colour is pale (#3180).
import { describe, it, expect } from 'vitest';
import { renderDataChartD3 } from '../src/charts-d3/index';
import { getPalette } from '../src/palettes';
import { contrastRatio } from '../src/palettes/color-utils';
import { flattenTabular } from './helpers/tabular-text';

// The stress fixture stress/funnel/long-labels--hiring-pipeline.dgmo: seven
// stages, the default series colours, several of them pale.
const SRC = [
  'funnel Senior Engineer Hiring, From First Application to Signed Offer',
  '',
  'Applications received through the careers page and the three job boards 1840',
  'Candidates who passed the written screen on system design and past projects 412',
  'Candidates who completed the recorded technical interview with two engineers 160',
  'Candidates invited to the full-day on-site loop with the hiring committee 58',
  'Candidates whose references and prior employment checks came back clean 31',
  'Offers extended after the compensation review with the finance partner 14',
  'Offers accepted and start dates confirmed in writing by both sides 9',
].join('\n');

const MIN = 4.5;

async function draw(theme: 'light' | 'dark') {
  const palette = getPalette('nord')[theme];
  const svg = flattenTabular(
    await renderDataChartD3(SRC, theme, palette, { width: 900, height: 640 })
  );
  return { palette, svg };
}

const labelFills = (svg: string) =>
  [...svg.matchAll(/<text[^>]*class="dgmo-ptlabel"[^>]*>/g)].map(
    (m) => m[0].match(/fill="([^"]+)"/)![1]!
  );

describe('funnel stage text contrast', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`every stage name and value reads at ${MIN}:1 on a ${theme} page`, async () => {
      const { palette, svg } = await draw(theme);
      const fills = labelFills(svg);
      expect(fills.length).toBeGreaterThanOrEqual(7);
      for (const f of fills)
        expect(contrastRatio(f, palette.bg)).toBeGreaterThanOrEqual(MIN);
    });
  }

  it('leader lines and bar strokes keep the exact stage colour', async () => {
    const { palette, svg } = await draw('light');
    const strokes = new Set(
      [...svg.matchAll(/<(?:polygon|path)[^>]*stroke="(#[0-9a-f]{6})"/g)].map(
        (m) => m[1]
      )
    );
    // The pale yellow stage colour is still the bar's stroke.
    expect(strokes.has(palette.colors.yellow)).toBe(true);
    expect(contrastRatio(palette.colors.yellow, palette.bg)).toBeLessThan(MIN);
    // …but no label is drawn in it.
    expect(labelFills(svg)).not.toContain(palette.colors.yellow);
  });

  it('a stage colour that already reaches 4.5:1 is not changed', async () => {
    // On nord's dark page the pale stage colours already read: they stay verbatim.
    const { palette, svg } = await draw('dark');
    const reading = Object.values(palette.colors).filter(
      (c) => contrastRatio(c, palette.bg) >= MIN
    );
    const fills = labelFills(svg);
    expect(fills.some((f) => reading.includes(f))).toBe(true);
  });
});
