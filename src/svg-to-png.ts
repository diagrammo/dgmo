/**
 * The CLI's one rasterising call site: SVG in, PNG bytes out.
 *
 * Its own module so a test can rasterise through the exact options the CLI
 * uses — `cli.ts` runs `main()` on import. Bundled into the CLI only; the
 * library entry never imports it, so `@resvg/resvg-js` stays out of it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg, type RenderedImage } from '@resvg/resvg-js';
import { DEFAULT_FONT_NAME } from './fonts';
import {
  textFromSvg,
  uncoveredCharacters,
  fontPortabilityWarning,
  emojiOmittedWarning,
  stripEmojiFromSvg,
  stripCharactersFromSvg,
  symbolOmittedWarning,
  type FontCoverage,
} from './font-coverage';

const BUNDLED_FONTS = [
  join(__dirname, '..', 'fonts', 'Inter-Regular.ttf'),
  join(__dirname, '..', 'fonts', 'Inter-Bold.ttf'),
  // Without the italic faces resvg draws `font-style: italic` upright
  // (diagrammo/diagrammo#2679).
  join(__dirname, '..', 'fonts', 'Inter-Italic.ttf'),
  join(__dirname, '..', 'fonts', 'Inter-BoldItalic.ttf'),
];

const BUNDLED_COVERAGE = join(__dirname, '..', 'fonts', 'coverage.json');

/** PNG pixels per SVG unit when the CLI is given no `--scale`. */
export const DEFAULT_PNG_SCALE = 2;

/**
 * The most pixels the CLI will rasterise: 16384 x 16384, 1 GiB as RGBA.
 * Past a cap like this resvg does not fail
 * cleanly: at `--scale 1e6` it aborts the whole process in Rust ("memory
 * allocation of 240000000000000000 bytes failed") with no message (#1833
 * slice (a) review). An area, not a side: a very wide diagram such as a large
 * org chart passes 16384 px across at the default scale and is still small.
 */
export const MAX_RASTER_PIXELS = 16384 * 16384;

export function svgToPng(
  svg: string,
  background?: string,
  scale: number = DEFAULT_PNG_SCALE
): Buffer {
  return rasterize(svg, background, scale).asPng();
}

/**
 * The SVG as resvg's RGBA image, `scale` pixels per SVG unit. PNG and PDF
 * output both start here, so they rasterise identically. Throws, naming the
 * largest scale that fits, when the image would pass `MAX_RASTER_PIXELS`.
 */
export function rasterize(
  svg: string,
  background: string | undefined,
  scale: number
): RenderedImage {
  const raster = textForResvg(svg);
  const resvg = new Resvg(raster, {
    fitTo: { mode: 'zoom', value: scale },
    ...(background ? { background } : {}),
    font: resvgFontOptions(),
  });
  const pixels = resvg.width * scale * (resvg.height * scale);
  if (pixels > MAX_RASTER_PIXELS) {
    const fits =
      Math.floor(
        Math.sqrt(MAX_RASTER_PIXELS / (resvg.width * resvg.height)) * 100
      ) / 100;
    throw new Error(
      `--scale ${scale} would make a ${Math.round(resvg.width * scale)}x${Math.round(resvg.height * scale)} image, ` +
        `more than the ${MAX_RASTER_PIXELS} pixels dgmo rasterises. ` +
        `This ${Math.round(resvg.width)}x${Math.round(resvg.height)} diagram fits up to --scale ${fits}.`
    );
  }
  return resvg.render();
}

/**
 * The fonts resvg draws with — shared by rasterising and by `--outline-text`,
 * so an outlined SVG has the same glyphs, at the same widths, as the PNG.
 */
function resvgFontOptions() {
  const fontFiles = BUNDLED_FONTS.filter((f) => existsSync(f));
  return {
    // 🔴 Always on, even though the bundled Inter was found. It used to be
    // `fontFiles.length === 0` — system fonts off precisely BECAUSE we had
    // our own — which made the `system-ui, …, sans-serif` tail of
    // FONT_FAMILY inert and left every script Inter lacks drawing NOTHING:
    // no box, no warning, exit 0. Measured 2026-08-07, a bar labelled 日本語
    // rasterised identically to one labelled with an unassigned Private Use
    // codepoint. Turning it on costs nothing for Latin — Inter is still
    // loaded explicitly and named as both default and sans-serif family, and
    // the Latin output is byte-identical across the change.
    loadSystemFonts: true,
    ...(fontFiles.length > 0 ? { fontFiles } : {}),
    defaultFontFamily: DEFAULT_FONT_NAME,
    sansSerifFamily: DEFAULT_FONT_NAME,
  };
}

/**
 * The SVG with every text element replaced by filled paths (`--outline-text`,
 * #1834). For print shops and vector editors: nothing in the file depends on a
 * font any more, so it draws the same everywhere, at the cost of text that
 * can no longer be selected, searched or edited as text.
 *
 * resvg parses the SVG into its simplified tree, shapes the text with the same
 * fonts a PNG export uses, and writes the tree back out. The result is a
 * rewritten SVG: styles are resolved onto each element, and what resvg
 * does not keep (`<title>`, links) is gone. Emoji are dropped with a warning,
 * as in a PNG — resvg cannot draw colour glyphs as outlines.
 */
export function outlineText(svg: string): string {
  return new Resvg(textForResvg(svg), {
    font: resvgFontOptions(),
  }).toString();
}

/**
 * The SVG with every character resvg would draw wrongly removed, warning for
 * each kind. SVG output never comes through here, so it keeps them all.
 *
 * - Emoji: resvg cannot draw a colour emoji font (#1423).
 * - Symbols Inter lacks whose fallback would take over the whole label (#2489).
 *
 * Then the portability warning for what is left.
 */
function textForResvg(svg: string): string {
  const omitted = emojiOmittedWarning(textFromSvg(svg));
  if (omitted) console.error(`Warning: ${omitted}`);
  let raster = omitted ? stripEmojiFromSvg(svg) : svg;

  const coverage = bundledCoverage();
  if (!coverage) return raster; // no manifest (a partial install): nothing to compare against

  const symbols = uncoveredCharacters(textFromSvg(raster), coverage)
    .filter((run) => run.script === 'other')
    .flatMap((run) => [...run.characters]);
  const takeovers = labelTakeovers(symbols);
  const dropped = symbolOmittedWarning(takeovers);
  if (dropped) console.error(`Warning: ${dropped}`);
  raster = stripCharactersFromSvg(raster, takeovers);

  const warning = fontPortabilityWarning(
    uncoveredCharacters(textFromSvg(raster), coverage)
  );
  if (warning) console.error(`Warning: ${warning}`);
  return raster;
}

function bundledCoverage(): FontCoverage | undefined {
  try {
    return JSON.parse(readFileSync(BUNDLED_COVERAGE, 'utf-8')) as FontCoverage;
  } catch {
    return undefined;
  }
}

const PROBE_TEXT = 'HHHH ';
const PROBE_ROW = 32;
const PROBE_BASELINE = 22;
const PROBE_WIDTH = 160;

/**
 * Which of `characters` would make resvg redraw a whole label in another font.
 *
 * 🔴 resvg 2.6.2 falls back per character only while the fallback font lacks
 * some character of the text. When ONE fallback font covers every character —
 * the symbol and the Latin around it — resvg reshapes the whole text in that
 * font. On macOS the first font with ⏻ (U+23FB) is LastResort, which maps
 * every codepoint to a box, so `⏻ Server startup` drew as sixteen boxes
 * (#2489). Other such fonts draw the label in a serif, or drop its Latin.
 *
 * Which font resvg picks depends on the machine, so this asks resvg: it
 * rasterises `HHHH ` alone and `HHHH ` + each character, once, and reports a
 * character when its `HHHH` pixels differ from the plain ones. Only symbols
 * are asked about: a CJK fallback that takes a label over draws it in a real
 * CJK face, which is correct, and those runs can hold thousands of characters.
 */
export function labelTakeovers(characters: readonly string[]): string[] {
  const unique = [...new Set(characters)];
  if (unique.length === 0) return [];
  const rows = ['', ...unique];
  const text = rows
    .map(
      (char, i) =>
        `<text x="0" y="${i * PROBE_ROW + PROBE_BASELINE}" font-size="16" ` +
        `font-family="${DEFAULT_FONT_NAME}">${PROBE_TEXT}${escapeXml(char)}</text>`
    )
    .join('');
  const image = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PROBE_WIDTH}" ` +
      `height="${rows.length * PROBE_ROW}">${text}</svg>`,
    { font: resvgFontOptions() }
  ).render();
  const { pixels, width } = image;
  const rowBytes = width * 4;
  const band = (i: number) =>
    pixels.subarray(i * PROBE_ROW * rowBytes, (i + 1) * PROBE_ROW * rowBytes);

  // The plain text's ink ends before the space; compare only up to there, so
  // a symbol drawn per character after the space never counts.
  const plain = band(0);
  let inkEnd = 0;
  for (let i = 3; i < plain.length; i += 4) {
    if (plain[i] !== 0) inkEnd = Math.max(inkEnd, ((i - 3) / 4) % width);
  }
  const columns = (inkEnd + 1) * 4;

  return unique.filter((_, k) => {
    const probe = band(k + 1);
    for (let y = 0; y < PROBE_ROW; y++) {
      const start = y * rowBytes;
      if (
        !probe
          .subarray(start, start + columns)
          .equals(plain.subarray(start, start + columns))
      ) {
        return true;
      }
    }
    return false;
  });
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
