// ============================================================
// Wordcloud renderer — Story 109.2 (arch-review). Extracted from d3.ts.
// ============================================================

import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import { measureText } from '../utils/text-measure';
import type { D3ExportDimensions } from '../utils/d3-types';
import { ScaleContext } from '../utils/scaling';
import { initD3Chart, renderChartTitle } from '../utils/d3-helpers';
import { growChartFrame } from '../utils/chart-frame';
import { FRAME_BODY_TOP } from '../utils/title-constants';
import type {
  ParsedWordcloud,
  WordCloudWord,
  WordCloudRotate,
} from '../visualizations/types';
import type { PaletteColors } from '../palettes';
import { getSeriesColors, mix, valueRampColor } from '../palettes/color-utils';
import { resolveColor } from '../colors';

// A one-colour `heat` ramp starts at this % of the hue over the background:
// higher than a box fill's floor (15), because the low end here is TEXT and
// must still read against the background.
const WORD_RAMP_FLOOR = 35;

/**
 * Each word's fill (#2768). In order of precedence: the word's own trailing
 * colour; the `heat` ramp by weight (the shared ramp line, low end at the
 * lightest word); `color-by none` → the palette's primary; otherwise
 * (`color-by word`, the default) the next colour in the default order, by
 * line order — as mindmap branches and clock places take theirs.
 */
function wordFills(
  parsed: ParsedWordcloud,
  palette: PaletteColors,
  isDark: boolean
): (word: WordCloudWord, index: number) => string {
  const { heat, colorBy } = parsed.cloudOptions;
  const series = getSeriesColors(palette);
  const weights = parsed.words.map((w) => w.weight);
  const lo = Math.min(...weights);
  const hi = Math.max(...weights);
  const hue = resolveColor(heat?.high ?? '', palette) ?? palette.primary;
  const base = isDark ? mix(palette.surface, palette.text, 28) : palette.bg;
  const low =
    (heat?.low ? resolveColor(heat.low, palette) : undefined) ??
    mix(hue, base, WORD_RAMP_FLOOR);
  return (word, index) => {
    const own = word.color ? resolveColor(word.color, palette) : undefined;
    if (own) return own;
    if (heat) {
      const t = hi > lo ? (word.weight - lo) / (hi - lo) : 1;
      return valueRampColor(low, hue, t, { isDark });
    }
    if (colorBy === 'none') return palette.primary;
    return series[index % series.length]!;
  };
}

function getRotateFn(mode: WordCloudRotate): () => number {
  if (mode === 'mixed') return () => (Math.random() > 0.5 ? 0 : 90);
  if (mode === 'angled') return () => Math.round(Math.random() * 30 - 15);
  return () => 0;
}

function estimateWordWidth(text: string, size: number): number {
  // Every word in the cloud is drawn at 600.
  return measureText(text, size, { bold: true });
}

type PlacedCloudWord = WordCloudWord & {
  size: number;
  x: number;
  y: number;
  rotate: number;
};

// A word is drawn with its BASELINE at its y, so its glyphs run from
// y - ascent to y + descent, not y ± size/2 (#1429: a large word's top reached
// into the small word above it). Inter's ink extent, in em.
const WORD_ASCENT = 0.78;
const WORD_DESCENT = 0.22;
// When a word cannot be placed, the whole cloud shrinks by this factor and is
// packed again, so every word stays rather than one being dropped.
const CLOUD_SHRINK = 0.9;
const CLOUD_SHRINK_TRIES = 6;
// A cloud with room to spare grows by this factor while every word still fits,
// so a sparse cloud fills its frame instead of sitting small in the middle
// (diagrammo/diagrammo#2767). Capped so a five-word cloud stays type, not a poster.
const CLOUD_GROW = 1.1;
const CLOUD_GROW_MAX = 2;

/**
 * Word-cloud layout, the only one: browser, CLI, MCP and SSG all draw the same
 * cloud (diagrammo/diagrammo#2762 dropped d3-cloud). Places the largest words first at the centre
 * and walks an Archimedean spiral outward, using axis-aligned bounding-box
 * overlap tests (text width estimated from font metrics). Returns words in
 * placement order with `x`/`y` relative to the cloud centre.
 * If every word fits, the cloud grows in steps while they still do, up to
 * CLOUD_GROW_MAX. If a word does not fit, every word is scaled down and the
 * cloud is packed again; only after the last try are words that still don't
 * fit dropped.
 */
function layoutWords(
  words: Array<WordCloudWord & { size: number }>,
  width: number,
  height: number,
  padding: number,
  rotateFn: () => number
): PlacedCloudWord[] {
  const pack = (scale: number): PlacedCloudWord[] =>
    packWords(
      words.map((w) => ({ ...w, size: w.size * scale })),
      width,
      height,
      padding,
      rotateFn
    );
  let placed = pack(1);
  if (placed.length === words.length) {
    for (let scale = CLOUD_GROW; scale <= CLOUD_GROW_MAX; scale *= CLOUD_GROW) {
      const grown = pack(scale);
      if (grown.length < words.length) break;
      placed = grown;
    }
    return placed;
  }
  for (
    let attempt = 1, scale = CLOUD_SHRINK;
    attempt <= CLOUD_SHRINK_TRIES;
    attempt++
  ) {
    placed = pack(scale);
    if (placed.length === words.length) break;
    scale *= CLOUD_SHRINK;
  }
  return placed;
}

function packWords(
  words: Array<WordCloudWord & { size: number }>,
  width: number,
  height: number,
  padding: number,
  rotateFn: () => number
): PlacedCloudWord[] {
  const sorted = [...words].sort((a, b) => b.size - a.size);
  // cx/cy: centre of the word's box, which sits above its anchor point.
  const placed: Array<
    PlacedCloudWord & { cx: number; cy: number; halfW: number; halfH: number }
  > = [];
  const maxR = Math.sqrt(width * width + height * height) / 2;
  // Bias the spiral to the box aspect so wide clouds spread horizontally.
  const aspect = width > 0 ? height / width : 1;

  for (const w of sorted) {
    const rotate = rotateFn();
    const rawW = estimateWordWidth(w.text, w.size) + padding * 2;
    const rawH = (WORD_ASCENT + WORD_DESCENT) * w.size + padding * 2;
    const rad = (rotate * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const halfW = (rawW * cos + rawH * sin) / 2;
    const halfH = (rawW * sin + rawH * cos) / 2;
    // The box centre in the word's own frame is (0, off); rotate it with the word.
    const off = ((WORD_DESCENT - WORD_ASCENT) / 2) * w.size;
    const offX = -off * Math.sin(rad);
    const offY = off * Math.cos(rad);

    let spot: { x: number; y: number } | null = null;
    for (let t = 0; t < 4000; t++) {
      const a = t * 0.25;
      const r = a * 1.4;
      if (r > maxR) break;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * aspect;
      const cx = x + offX;
      const cy = y + offY;
      if (
        cx - halfW < -width / 2 ||
        cx + halfW > width / 2 ||
        cy - halfH < -height / 2 ||
        cy + halfH > height / 2
      ) {
        continue;
      }
      let collides = false;
      for (const p of placed) {
        if (
          Math.abs(cx - p.cx) < halfW + p.halfW &&
          Math.abs(cy - p.cy) < halfH + p.halfH
        ) {
          collides = true;
          break;
        }
      }
      if (!collides) {
        spot = { x, y };
        break;
      }
    }
    if (!spot) continue;
    placed.push({
      ...w,
      rotate,
      x: spot.x,
      y: spot.y,
      cx: spot.x + offX,
      cy: spot.y + offY,
      halfW,
      halfH,
    });
  }
  return placed;
}

type CloudLayoutWord = {
  text?: string;
  size?: number;
  x?: number;
  y?: number;
  rotate?: number;
  fill?: string;
};

/**
 * The cloud group and the `draw` callback both renderers hand to the packer.
 * The group starts centred in the band below the title; once the words are
 * placed, a titled cloud is top-aligned on the band so a height-slack cloud
 * leaves no dead band under the title (#2111). `interactive` adds the
 * click target and line-number attributes the live preview needs.
 */
function cloudDrawer(
  svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>,
  opts: {
    width: number;
    bandTop: number;
    cloudHeight: number;
    /** The body band's top under a title; null when there is no title. */
    titleTop: number | null;
    wordColor: string;
    onClickItem?: ((lineNumber: number) => void) | undefined;
    interactive: boolean;
    finish: () => void;
  }
): (layoutWords: CloudLayoutWord[]) => void {
  const { width, bandTop, cloudHeight, titleTop, wordColor, onClickItem } =
    opts;
  const g = svg
    .append('g')
    .attr('transform', `translate(${width / 2},${bandTop + cloudHeight / 2})`);

  return (layoutWords) => {
    if (titleTop !== null) {
      let top = Infinity;
      for (const d of layoutWords) {
        const size = d.size ?? 0;
        const hw = estimateWordWidth(d.text ?? '', size) / 2;
        const rad = ((d.rotate ?? 0) * Math.PI) / 180;
        for (const [px, py] of [
          [-hw, -size],
          [hw, -size],
          [-hw, WORD_DESCENT * size],
          [hw, WORD_DESCENT * size],
        ] as const)
          top = Math.min(
            top,
            (d.y ?? 0) + px * Math.sin(rad) + py * Math.cos(rad)
          );
      }
      if (Number.isFinite(top))
        g.attr(
          'transform',
          `translate(${width / 2},${Math.min(bandTop + cloudHeight / 2, titleTop - top)})`
        );
    }
    const text = g
      .selectAll('text')
      .data(layoutWords)
      .join('text')
      .style('font-size', (d) => `${d.size}px`)
      .style('font-family', FONT_FAMILY)
      .style('font-weight', 'bold')
      .style('fill', (d) => d.fill ?? wordColor);
    if (opts.interactive)
      text.style('cursor', (d) =>
        onClickItem && (d as WordCloudWord).lineNumber ? 'pointer' : 'default'
      );
    text
      .attr('text-anchor', 'middle')
      .attr('transform', (d) => `translate(${d.x},${d.y}) rotate(${d.rotate})`);
    if (opts.interactive)
      text.attr('data-line-number', (d) => {
        const ln = (d as WordCloudWord).lineNumber;
        return ln ? String(ln) : null;
      });
    text.text((d) => d.text!);
    if (opts.interactive)
      text.on('click', (_event, d) => {
        const ln = (d as WordCloudWord).lineNumber;
        if (onClickItem && ln) onClickItem(ln);
      });
    opts.finish();
  };
}

// ============================================================
// Word Cloud Renderer
// ============================================================

/**
 * Renders a word cloud into the given container.
 */
export function renderWordCloud(
  container: HTMLDivElement,
  parsed: ParsedWordcloud,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: D3ExportDimensions
): void {
  const { words, cloudOptions } = parsed;
  const title = parsed.noTitle ? null : parsed.title;
  if (words.length === 0) return;

  const init = initD3Chart(container, palette, exportDims);
  if (!init) return;
  const { svg, width, height, textColor } = init;
  // Fallback only: each word carries its own fill (wordFills, #2768).
  const wordColor = palette.primary;

  const idealWidth = Math.max(400, words.length * 30);
  const ctx = exportDims
    ? ScaleContext.identity()
    : ScaleContext.from(width, idealWidth);

  const sPadding = ctx.structural(2);

  svg.attr('preserveAspectRatio', 'xMidYMid meet');
  if (ctx.isBelowFloor) {
    svg.attr('width', '100%');
  }

  const { minSize, maxSize } = cloudOptions;
  const sMinSize = ctx.text(minSize);
  const sMaxSize = ctx.text(maxSize);
  const weights = words.map((w) => w.weight);
  const minWeight = Math.min(...weights);
  const maxWeight = Math.max(...weights);
  const range = maxWeight - minWeight || 1;

  const fontSize = (weight: number): number => {
    const t = (weight - minWeight) / range;
    return sMinSize + Math.sqrt(t) * (sMaxSize - sMinSize);
  };

  const rotateFn = getRotateFn(cloudOptions.rotate);

  // A wrapped title's extra line, drawn at full size, pushes the cloud down
  // (#1718).
  const titleExtra = renderChartTitle(
    svg,
    title,
    parsed.titleLineNumber,
    width,
    textColor,
    onClickItem,
    2
  );
  // The cloud packs into the canvas below the body band, so a dense cloud
  // never fills up into the title gap (#2111).
  const sTitleHeight = title ? FRAME_BODY_TOP + titleExtra : 0;
  const cloudHeight = height - sTitleHeight;

  const fillFor = wordFills(parsed, palette, isDark);
  const sized = words.map((w, i) => ({
    ...w,
    size: fontSize(w.weight),
    fill: fillFor(w, i),
  }));

  const draw = cloudDrawer(svg, {
    width,
    bandTop: sTitleHeight,
    cloudHeight,
    titleTop: title ? FRAME_BODY_TOP + titleExtra : null,
    wordColor,
    onClickItem,
    interactive: true,
    finish: () =>
      // Chart frame (#1827): subtitle under the title, footer under the cloud.
      growChartFrame(svg.node(), parsed.frame, palette, {
        size: exportDims ? 'grow' : 'fit',
      }),
  });

  draw(layoutWords(sized, width, cloudHeight, sPadding, rotateFn));
}

// ============================================================
// Word Cloud Renderer (for export — returns Promise)
// ============================================================

export function renderWordCloudAsync(
  container: HTMLDivElement,
  parsed: ParsedWordcloud,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions
): Promise<void> {
  return new Promise((resolve) => {
    d3Selection.select(container).selectAll(':not([data-d3-tooltip])').remove();

    const { words, cloudOptions } = parsed;
    const title = parsed.noTitle ? null : parsed.title;
    if (words.length === 0) {
      resolve();
      return;
    }

    const width = exportDims?.width ?? container.clientWidth;
    const height = exportDims?.height ?? container.clientHeight;
    if (width <= 0 || height <= 0) {
      resolve();
      return;
    }

    const textColor = palette.text;
    const bgColor = palette.bg;
    const wordColor = palette.primary;

    const { minSize, maxSize } = cloudOptions;
    const weights = words.map((w) => w.weight);
    const minWeight = Math.min(...weights);
    const maxWeight = Math.max(...weights);
    const range = maxWeight - minWeight || 1;

    const fontSize = (weight: number): number => {
      const t = (weight - minWeight) / range;
      return minSize + Math.sqrt(t) * (maxSize - minSize);
    };

    const rotateFn = getRotateFn(cloudOptions.rotate);

    const svg = d3Selection
      .select(container)
      .append('svg')
      .attr('width', width)
      .attr('height', height)
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('preserveAspectRatio', 'xMidYMid meet')
      .style('background', bgColor);

    const titleExtra = renderChartTitle(
      svg,
      title,
      parsed.titleLineNumber,
      width,
      textColor,
      undefined,
      2
    );
    const titleHeight = title ? FRAME_BODY_TOP + titleExtra : 0;
    const cloudHeight = height - titleHeight;

    const fillFor = wordFills(parsed, palette, isDark);
    const sized = words.map((w, i) => ({
      ...w,
      size: fontSize(w.weight),
      fill: fillFor(w, i),
    }));

    const draw = cloudDrawer(svg, {
      width,
      bandTop: titleHeight,
      cloudHeight,
      titleTop: title ? FRAME_BODY_TOP + titleExtra : null,
      wordColor,
      interactive: false,
      finish: () => {
        // Chart frame (#1827): subtitle under the title, footer under the cloud.
        growChartFrame(svg.node(), parsed.frame, palette, {
          size: exportDims ? 'grow' : 'fit',
        });
        resolve();
      },
    });

    draw(layoutWords(sized, width, cloudHeight, 2, rotateFn));
  });
}

// ============================================================
// Venn Diagram Math Helpers
// ============================================================
