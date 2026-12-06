// Word-cloud colour (#2768, reversing #1931's one hue). Default: each word
// takes the next palette colour in the default order, by line order.
// `color-by none` is one hue (the primary); `heat <Label> [low] [high]` ramps
// by weight; a word's own trailing colour wins over both.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from '../src/render';
import { renderWordCloud } from '../src/wordcloud/renderer';
import { parseWordcloud } from '../src/wordcloud/parser';
import '../src/palettes/index';
import { getAvailablePalettes } from '../src/palettes/registry';
import { getSeriesColors } from '../src/palettes/color-utils';

const WORDS = `swordsmanship 95
navigation 88
plundering 80
cannons 72
rum 65
parley 50
knots 40
maps 30`;
const ORDER = WORDS.split('\n').map((l) => l.split(' ')[0]!);
const SOURCE = `wordcloud Pirate Skills\nrotate none\n\n${WORDS}`;

// word text → its fill, from the exported SVG.
const fillsByWord = (svg: string): Map<string, string> =>
  new Map(
    [
      ...svg.matchAll(/<text\b[^>]*?fill:\s*([^;"]+)[^>]*>([^<]+)<\/text>/g),
    ].map((m) => [m[2]!, m[1]!.trim().toLowerCase()])
  );

// jsdom serialises a style fill as rgb(); normalise an expected hex the same way.
const norm = (color: string): string => {
  const probe = document.createElement('span');
  probe.style.fill = color;
  return probe.style.fill.toLowerCase();
};

let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
});
afterEach(() => {
  host.remove();
});

describe('wordcloud colour', () => {
  for (const p of getAvailablePalettes()) {
    for (const mode of ['light', 'dark'] as const) {
      const c = p[mode];
      it(`${p.id} ${mode}: each word takes the next palette colour`, async () => {
        const { svg } = await render(SOURCE, { theme: mode, palette: p.id });
        const fills = fillsByWord(svg);
        const series = getSeriesColors(c);
        ORDER.forEach((w, i) =>
          expect(fills.get(w), w).toBe(norm(series[i % series.length]!))
        );
      });
    }
  }

  it('color-by none draws every word in the primary', async () => {
    const p = getAvailablePalettes()[0]!;
    const source = SOURCE.replace('rotate none', 'rotate none\ncolor-by none');
    const { svg } = await render(source, { theme: 'light', palette: p.id });
    const fills = [...fillsByWord(svg)].filter(([w]) => ORDER.includes(w));
    expect(fills).toHaveLength(8);
    expect(new Set(fills.map(([, f]) => f))).toEqual(
      new Set([norm(p.light.primary)])
    );
  });

  it('heat ramps from the low colour (lightest word) to the high', async () => {
    const p = getAvailablePalettes()[0]!;
    const source = SOURCE.replace(
      'rotate none',
      'rotate none\nheat Skill red blue'
    );
    const { svg, diagnostics } = await render(source, {
      theme: 'light',
      palette: p.id,
    });
    expect(diagnostics ?? []).toEqual([]);
    const fills = fillsByWord(svg);
    expect(fills.get('maps')).toBe(norm(p.light.colors.red));
    expect(fills.get('swordsmanship')).toBe(norm(p.light.colors.blue));
    expect(new Set(fills.values()).size).toBeGreaterThan(2);
  });

  it("a word's own colour wins over heat", async () => {
    const p = getAvailablePalettes()[0]!;
    const source = SOURCE.replace(
      'rotate none',
      'rotate none\nheat Skill red blue'
    ).replace('rum 65', 'rum purple 65');
    const { svg } = await render(source, { theme: 'light', palette: p.id });
    const fills = fillsByWord(svg);
    expect(fills.get('rum')).toBe(norm(p.light.colors.purple));
    expect(fills.has('rum purple')).toBe(false);
  });

  it('an unknown color-by warns and keeps the default', () => {
    const parsed = parseWordcloud(
      SOURCE.replace('rotate none', 'color-by wrod')
    );
    expect(parsed.cloudOptions.colorBy).toBe('word');
    expect(parsed.diagnostics.map((d) => d.message).join()).toMatch(
      /Unknown color-by 'wrod'/
    );
  });

  it('the interactive renderer colours words the same way', () => {
    const p = getAvailablePalettes()[0]!.light;
    const parsed = parseWordcloud(SOURCE, p);
    renderWordCloud(host, parsed, p, false, undefined, {
      width: 800,
      height: 500,
    });
    const series = getSeriesColors(p);
    const fills = new Map(
      [...host.querySelectorAll('text')].map((t) => [
        t.textContent ?? '',
        (t.style.fill || '').toLowerCase(),
      ])
    );
    ORDER.forEach((w, i) =>
      expect(fills.get(w), w).toBe(norm(series[i % series.length]!))
    );
  });
});
