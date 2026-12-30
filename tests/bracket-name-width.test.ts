// #3594 — the longest entrant name sizes the bracket's box, up to a cap.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { parseBracket } from '../src/bracket/parser';
import { renderBracket } from '../src/bracket/renderer';
import { BOX_W, BOX_W_MAX } from '../src/bracket/layout';
import { getPalette } from '../src/palettes';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  for (const [key, value] of Object.entries({
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
});

function draw(src: string): SVGSVGElement {
  const c = document.createElement('div');
  Object.defineProperty(c, 'clientWidth', { value: 1600 });
  Object.defineProperty(c, 'clientHeight', { value: 1000 });
  renderBracket(
    c as HTMLDivElement,
    parseBracket(src),
    getPalette('nord').light,
    false
  );
  return c.querySelector('svg') as SVGSVGElement;
}

const boxes = (svg: SVGSVGElement): Element[] =>
  Array.from(svg.querySelectorAll('g.dgmo-bracket-box'));
const boxWidths = (svg: SVGSVGElement): Set<string> =>
  new Set(
    boxes(svg).map((b) => b.querySelector('rect')!.getAttribute('width')!)
  );
// The participant name is the box's 12.5 px text (seed 10 px, score 12 px).
const names = (svg: SVGSVGElement): string[] =>
  boxes(svg).map(
    (b) => b.querySelector('text[font-size="12.5"]')?.textContent ?? ''
  );

const YOUTH = readFileSync(
  resolve(__dirname, '../stress/bracket/many-items--youth-league.dgmo'),
  'utf8'
);

describe('bracket box width (#3594)', () => {
  it('draws 16–20 character team names whole, every box one width', () => {
    const svg = draw(YOUTH);
    const drawn = names(svg);
    for (const team of [
      'Riverside Rovers',
      'Oak Park Athletic',
      'Westgate Wanderers',
      'Dock Street Dynamos',
      'Harbour Town Juniors',
      'Kings Heath Kestrels',
    ]) {
      expect(drawn).toContain(team);
    }
    expect(drawn.filter((t) => t.includes('…'))).toEqual([]);
    const widths = boxWidths(svg);
    expect(widths.size).toBe(1);
    const w = Number([...widths][0]);
    expect(w).toBeGreaterThan(BOX_W);
    expect(w).toBeLessThanOrEqual(BOX_W_MAX);
    expect(svg.querySelectorAll('[data-full-text]').length).toBe(0);
  });

  it('stops at the cap: a 60-character name is cut and its box keeps the full name', () => {
    const long =
      'The Extraordinarily Long Named Community Football Club Of Ely';
    expect(long.length).toBeGreaterThanOrEqual(60);
    const svg = draw(
      [
        'bracket Cap',
        '',
        `${long} beats Short FC 2-1`,
        'Short FC beats Tiny 1-0',
      ].join('\n')
    );
    expect(boxWidths(svg)).toEqual(new Set([String(BOX_W_MAX)]));
    const cut = Array.from(svg.querySelectorAll('[data-full-text]'));
    expect(cut.map((e) => e.getAttribute('data-full-text'))).toContain(long);
    expect(
      names(svg).some((t) => t.endsWith('…') && long.startsWith(t.slice(0, -1)))
    ).toBe(true);
  });

  it('keeps the old box when every name already fits', () => {
    const svg = draw(
      [
        'bracket Short',
        '',
        'Ann beats Bob 2-1',
        'Cy beats Di 1-0',
        'Ann beats Cy 3-0',
      ].join('\n')
    );
    expect(boxWidths(svg)).toEqual(new Set([String(BOX_W)]));
  });
});
