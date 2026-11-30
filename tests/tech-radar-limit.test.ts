import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseTechRadar } from '../src/tech-radar/parser';
import { computeRadarLayout } from '../src/tech-radar/layout';
import { renderTechRadarForExport } from '../src/tech-radar/renderer';
import {
  MAX_RADAR_BLIPS,
  MAX_RADAR_BLIPS_PER_RING,
} from '../src/tech-radar/limits';
import { getPalette } from '../src/palettes';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  for (const [k, v] of Object.entries({
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  }))
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
});

const palette = getPalette('nord').light;
const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const RINGS = ['Adopt', 'Trial', 'Assess', 'Hold'];

/** `perQuadrant` blips in each quadrant, cycling through `ringsUsed` rings. */
function radar(perQuadrant: number, ringsUsed = 4): string {
  const out = ['tech-radar Test', '', 'rings', ...RINGS.map((r) => `  ${r}`)];
  POSITIONS.forEach((pos, q) => {
    out.push('', `Q${q} quadrant: ${pos}`);
    for (let i = 0; i < perQuadrant; i++)
      out.push(`  B${q}_${i} ring: ${RINGS[i % ringsUsed]}`);
  });
  return out.join('\n');
}

const total = (src: string) =>
  parseTechRadar(src).quadrants.reduce((s, q) => s + q.blips.length, 0);
const errs = (src: string, code: string) =>
  parseTechRadar(src).diagnostics.filter((d) => d.code === code);

describe('tech-radar blip limits (#2504)', () => {
  it('400 blips: draws MAX_RADAR_BLIPS, one error on the first left out', () => {
    const src = radar(100);
    expect(total(src)).toBe(MAX_RADAR_BLIPS);
    const e = errs(src, 'E_RADAR_TOO_MANY_BLIPS');
    expect(e).toHaveLength(1);
    expect(e[0]!.message).toContain('400');
    expect(e[0]!.severity).toBe('error');
  });

  it('60 blips in one ring (15 a quadrant) raises the per-ring error', () => {
    const src = radar(15, 1);
    expect(MAX_RADAR_BLIPS_PER_RING).toBeLessThan(15);
    expect(total(src)).toBe(4 * MAX_RADAR_BLIPS_PER_RING);
    const e = errs(src, 'E_RADAR_TOO_MANY_PER_RING');
    expect(e).toHaveLength(1);
    // Line of the first blip left out: quadrant 0's blip number MAX+1.
    const lines = src.split('\n');
    expect(lines[e[0]!.line - 1]).toContain(`B0_${MAX_RADAR_BLIPS_PER_RING} `);
  });

  it('exactly at the limits there is no error', () => {
    const src = radar(MAX_RADAR_BLIPS / 4);
    expect(total(src)).toBe(MAX_RADAR_BLIPS);
    expect(errs(src, 'E_RADAR_TOO_MANY_BLIPS')).toEqual([]);
    expect(errs(src, 'E_RADAR_TOO_MANY_PER_RING')).toEqual([]);
    expect(MAX_RADAR_BLIPS / 4 / RINGS.length).toBe(MAX_RADAR_BLIPS_PER_RING);
  });

  it('at the limit, no two blips overlap and the legend fits the export', () => {
    const src = radar(MAX_RADAR_BLIPS / 4);
    const parsed = parseTechRadar(src);
    const container = document.createElement(
      'div'
    ) as unknown as HTMLDivElement;
    renderTechRadarForExport(container, parsed, palette, false, {
      width: 1300,
      height: 1500,
    });
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 1300 1500');

    // The blip circles are drawn at their layout position plus the radar
    // group's offset; compare the layout's own points to two blip radii.
    const circles = [...svg.querySelectorAll('[data-line-number] circle')];
    expect(circles.length).toBeGreaterThanOrEqual(MAX_RADAR_BLIPS);
    const blipR = Math.max(...circles.map((c) => Number(c.getAttribute('r'))));
    const pts = computeRadarLayout(parsed, 1300, radarAreaHeight(parsed));
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++)
        expect(
          Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y)
        ).toBeGreaterThanOrEqual(2 * blipR);

    // Every text row, the legend's included, sits inside the export height.
    for (const t of svg.querySelectorAll('text')) {
      const y = Number(t.getAttribute('y'));
      if (Number.isFinite(y)) expect(y).toBeLessThanOrEqual(1500);
    }
  });
});

/**
 * The radar area height the export gives the radar: the 1500 px canvas minus
 * the legend listing (24 px a row, one row more for the header, 24 px margin
 * above and below) and the title and legend band above the radar. Mirrors
 * `renderTechRadar`; the band was measured 2026-11-30 at 60 px.
 */
function radarAreaHeight(parsed: ReturnType<typeof parseTechRadar>): number {
  const maxBlips = Math.max(...parsed.quadrants.map((q) => q.blips.length));
  const listing = 24 * (maxBlips + 1) + 24 + 24;
  return 1500 - listing - 24 - RADAR_TOP;
}
const RADAR_TOP = 60;
