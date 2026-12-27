import { describe, it, expect } from 'vitest';
import { render } from '../src/render';
import { getPalette } from '../src/palettes';
import { fillModeFromOptions } from '../src/utils/parsing';
import { parseSwot } from '../src/swot/parser';
import { parsePestle } from '../src/pestle/parser';
import { parseWaterfall } from '../src/waterfall/parser';

// Cross-cutting `fill-solid` directive (§1): every chart type with a tinted
// node/mark fill surface must honor it (full intent saturation instead of the
// canonical muted tint). These cases lock in the wiring for the types that
// gained support — a regression that silently drops the directive makes the
// fill-solid render identical to the default, which this suite catches.
//
// The fixtures all carry a colored fill, so honoring fill-solid necessarily
// changes the emitted `fill` attributes; the only source difference is the
// directive itself, so SVG inequality is a precise proof of end-to-end wiring.

const CASES: Record<string, string> = {
  pert: `pert
time-unit w

A 1 2 3
  -> B
B 2 3 4`,
  block: `block System

tag Layer as l
  Edge blue

[Clients] l: Edge
  [Web] [Mobile]`,
  swimlane: `swimlane Weekly

lane Writer gray
lane Editor blue

Writer
  Draft Post
Editor
  Review`,
  treemap: `treemap Budget

Engineering
  Platform 320
  Mobile 180`,
  heatmap: `heatmap
columns Mon, Tue
Row1 5 8`,
  venn: `venn
Swordsmanship as sw
Navigation as nav
sw + nav Overlap`,
  // Area line: fill-solid makes the area under the line opaque (not 25% tint).
  line: `line Treasure Hauled
fill
Jan 10
Feb 40
Mar 25`,
  // Event-line: fill-solid saturates the card fill (and the no-box shelf).
  'event-line': `event-line Voyage
tag Landfall as l

Set Sail l 1701-03
  Left port at dawn
Made Landfall l 1701-09
  Sighted the coast`,
  // #3452: the section header bands (swot, both pestle panel views) and the
  // waterfall bars honour the family.
  swot: `swot Fleet

strengths
  Loyal crew
weaknesses
  Old sails
opportunities
  New trade route
threats
  The navy`,
  pestle: `pestle Port Royal

political
  + Grant scheme extended  impact: high, likely: medium
economic
  - Rates rise  impact: medium, likely: high`,
  'pestle view: swot': `pestle Port Royal
view: swot

political
  + Grant scheme extended  impact: high, likely: medium
economic
  - Rates rise  impact: medium, likely: high`,
  waterfall: `waterfall Hold

Start 100 total
Up +40
Down -25
End total`,
  // Ribbons honour fill-solid (§1.9); the router used to drop the line (#3452).
  sankey: `sankey Rum

Sugar green
  Tortuga 3000
  Nassau 2500`,
};

/** §1.9 types that honour `fill-outline` as well as `fill-solid` (#3452). */
const OUTLINE_CASES = ['swot', 'pestle', 'pestle view: swot', 'waterfall'];

function withFill(src: string, token = 'fill-solid'): string {
  // Insert the directive on the line after the chart-type header so it lands
  // in the diagram-level option block for every type.
  const lines = src.split('\n');
  lines.splice(1, 0, token);
  return lines.join('\n');
}
const withSolidFill = (src: string): string => withFill(src);

describe('fill-solid directive — cross-type consistency', () => {
  for (const [type, src] of Object.entries(CASES)) {
    it(`${type} parses cleanly and honors fill-solid`, async () => {
      const base = await render(src);
      const solid = await render(withSolidFill(src));

      // Both render without error diagnostics (fixtures are valid DGMO).
      const errs = (d: typeof base.diagnostics) =>
        d.filter((x) => x.severity === 'error');
      expect(errs(base.diagnostics)).toEqual([]);
      expect(errs(solid.diagnostics)).toEqual([]);

      expect(base.svg).toContain('<svg');
      expect(solid.svg).toContain('<svg');

      // fill-solid must change the rendered fills — otherwise the directive
      // is being parsed-but-ignored (the inconsistency this suite guards).
      expect(solid.svg).not.toBe(base.svg);
    });
  }
});

describe('fill-outline and fill-tint — the types #3452 converted', () => {
  for (const type of OUTLINE_CASES) {
    const src = CASES[type]!;
    it(`${type} honors fill-outline and reads fill-tint as the default`, async () => {
      const base = await render(src);
      const outline = await render(withFill(src, 'fill-outline'));
      const tint = await render(withFill(src, 'fill-tint'));
      const solid = await render(withSolidFill(src));
      expect(outline.diagnostics).toEqual([]);
      expect(tint.diagnostics).toEqual([]);
      expect(outline.svg).not.toBe(base.svg);
      expect(outline.svg).not.toBe(solid.svg);
      // The inserted line shifts every line number by one.
      const noLines = (svg: string) =>
        svg.replace(/data-line-number="\d+"/g, '');
      expect(noLines(tint.svg)).toBe(noLines(base.svg));
    });
  }
});

describe('fill family in the parsers #3452 converted — last one wins', () => {
  const palette = getPalette('nord').light;
  const parsers: Record<
    string,
    (src: string) => {
      options: Record<string, string>;
      diagnostics: { severity: string }[];
    }
  > = {
    swot: (src) => parseSwot(src, palette),
    pestle: (src) => parsePestle(src, palette),
    waterfall: (src) => parseWaterfall(src),
  };
  for (const [type, parse] of Object.entries(parsers)) {
    it(`${type} reads every token and keeps the last`, () => {
      const src = CASES[type]!;
      const mode = (tokens: string[]) => {
        const l = src.split('\n');
        l.splice(1, 0, ...tokens);
        const p = parse(l.join('\n'));
        expect(p.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
        return fillModeFromOptions(p.options);
      };
      expect(mode(['fill-solid'])).toBe('solid');
      expect(mode(['fill-outline'])).toBe('outline');
      expect(mode(['fill-solid', 'fill-tint'])).toBeUndefined();
      expect(mode(['fill-outline', 'fill-solid'])).toBe('solid');
    });
  }
});
