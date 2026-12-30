// The blip legend wraps an entry to its column instead of cutting it (#3618):
// the ring (`(Adopt)`) is the part an entry exists to give and was the first
// thing lost to the `…`.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { parseTechRadar } from '../src/tech-radar/parser';
import { renderTechRadarForExport } from '../src/tech-radar/renderer';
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

/** One string per legend entry: its lines joined, in drawing order. */
function legendEntries(src: string): string[] {
  const parsed = parseTechRadar(src);
  const container = document.createElement('div') as unknown as HTMLDivElement;
  renderTechRadarForExport(container, parsed, palette, false, {
    width: 1300,
    height: 1500,
  });
  const groups = [
    ...container.querySelectorAll('svg > g[data-line-number][data-ring]'),
  ].filter((g) => g.querySelector('text:not([text-anchor])'));
  return groups.map((g) =>
    [
      ...g.querySelectorAll(
        'text:not([text-anchor]) tspan, text:not([text-anchor])'
      ),
    ]
      .map((t) => (t.querySelector('tspan') ? '' : (t.textContent ?? '')))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const RINGS = 'rings\n  Adopt\n  Hold\n';
const longName =
  'Managed Postgres with point-in-time recovery and cross-region read replicas';

describe('tech-radar blip legend wrapping (#3618)', () => {
  it('draws the stress fixture with no cut entry and every ring on its entry', () => {
    const src = readFileSync(
      join(
        __dirname,
        '..',
        'stress/tech-radar/long-labels--vendor-assessment.dgmo'
      ),
      'utf-8'
    );
    const entries = legendEntries(src);
    expect(entries.length).toBe(16);
    for (const e of entries) {
      expect(e, e).not.toContain('…');
      expect(e, e).toMatch(/\((Adopt|Trial|Assess|Hold)\)$/);
    }
  });

  it('keeps the whole name when it needs a second line', () => {
    const src = `tech-radar T\n${RINGS}\ntop-left A\n  ${longName} ring: Adopt\n`;
    const [entry] = legendEntries(src);
    expect(entry).toBe(`${longName} (Adopt)`);
  });

  it('ends in … and keeps the ring when an entry passes three lines', () => {
    const words = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
    const src = `tech-radar T\n${RINGS}\ntop-left A\n  ${words} ring: Hold\n`;
    const [entry] = legendEntries(src);
    expect(entry).toContain('…');
    expect(entry).toMatch(/…\s*\(Hold\)$/);
  });

  it('draws a name that fits one line exactly as before', () => {
    const src = `tech-radar T\n${RINGS}\ntop-left A\n  Rust ring: Adopt\n`;
    expect(legendEntries(src)).toEqual(['Rust (Adopt)']);
  });
});
