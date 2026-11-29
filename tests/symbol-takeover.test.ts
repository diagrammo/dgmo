// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import {
  stripCharactersFromSvg,
  symbolOmittedWarning,
} from '../src/font-coverage';
import { rasterize, labelTakeovers } from '../src/svg-to-png';

/**
 * diagrammo/diagrammo#2489 — resvg 2.6.2 reshapes a whole label in a fallback
 * font when that font covers every character of it. On macOS the first font
 * holding ⏻ (U+23FB) is LastResort, so `⏻ Server startup` drew as a row of
 * boxes. The PNG path now drops such a symbol, with a warning.
 */

describe('stripCharactersFromSvg', () => {
  it('drops the characters from drawn text only, closing the gap', () => {
    const svg =
      '<svg><title>⏻ power</title><text x="1"><tspan>⏻ Server &#x23FB; up</tspan></text></svg>';
    expect(stripCharactersFromSvg(svg, ['⏻'])).toBe(
      '<svg><title>⏻ power</title><text x="1"><tspan> Server up</tspan></text></svg>'
    );
  });

  it('leaves the SVG alone when there is nothing to drop', () => {
    expect(stripCharactersFromSvg('<text>a+b</text>', [])).toBe(
      '<text>a+b</text>'
    );
  });
});

describe('symbolOmittedWarning', () => {
  it('names the symbols and points at SVG output', () => {
    expect(symbolOmittedWarning(['⏻'])).toMatch(/\(⏻\).*\.svg/);
    expect(symbolOmittedWarning([])).toBeUndefined();
  });
});

describe('PNG output keeps a label beside a symbol Inter lacks', () => {
  const svg = (text: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="40">` +
    `<text x="10" y="28" font-size="20" font-family="Inter, sans-serif">${text}</text></svg>`;
  /** RGBA rows of the image, cut to the columns `Server` alone inks. */
  const latinRegion = (text: string, columns: number) => {
    const image = rasterize(svg(text), '#ffffff', 1);
    const rows: Buffer[] = [];
    for (let y = 0; y < image.height; y++) {
      const start = y * image.width * 4;
      rows.push(Buffer.from(image.pixels.subarray(start, start + columns * 4)));
    }
    return Buffer.concat(rows);
  };

  let spy: ReturnType<typeof vi.spyOn>;
  beforeAll(() => {
    spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterAll(() => spy.mockRestore());

  it('draws `Server` in Inter whatever the machine falls back to for ⏻', () => {
    // `Server` at 20px inks up to x=71; the symbol starts after a space.
    expect(latinRegion('Server ⏻', 74).equals(latinRegion('Server', 74))).toBe(
      true
    );
  });

  it('never reports a character Inter draws', () => {
    expect(labelTakeovers(['A', '★'])).toEqual([]);
  });
});
