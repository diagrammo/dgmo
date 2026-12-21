// ============================================================
// QR code — the card (spec §45)
// ============================================================
//
// Laid out in card units at the sizes the design was drawn at, then scaled
// once: DRAW_SCALE px a unit, or whatever fills a canvas the caller asked for.

import * as d3Selection from 'd3-selection';
import { FONT_FAMILY, MONO_FAMILY } from '../fonts';
import { contrastText, mix } from '../palettes/color-utils';
import type { PaletteColors } from '../palettes/types';
import { drawBodyLine, layoutBody, type BodyLine } from '../utils/chart-frame';
import type { FrameAlign } from '../utils/chart-frame-parse';
import type { D3ExportDimensions } from '../utils/d3-types';
import {
  measureText,
  truncateText,
  wrapTextToWidth,
} from '../utils/text-measure';
import { qrSquares, type QrSquares } from './contrast';
import { qrDetails, type QrDetail } from './details';
import type { QrMatrix } from './matrix';
import type { ParsedQr } from './types';

/** Canvas px a card unit. */
const DRAW_SCALE = 2;
/** Light squares on every side of the code; scanners need four. */
const QUIET = 4;
/** A square is never drawn under 2 units (4 px at the natural size). */
const MIN_MODULE = 2;

/** The code's side to aim for; a long text goes past it, and the card grows. */
const STACKED_CODE = 166;
const SIDE_CODE = 138;

const PAD = 10;
const TITLE_SIZE = 14;
const TITLE_STEP = 17.5;
const SMALL_SIZE = 11;
const SMALL_STEP = 15;
const PLATE_PAD = 7;
/** One corner radius for the band, the code's plate and the outline frame. */
const RADIUS = 6;
/** Between the band's edge and its text. */
const BAND_INSET = 8;
/** Between the band and the code below it. */
const BAND_GAP = 6;
const FRAME_WIDTH = 2;
/** Between the code's column and the text beside it. */
const COLUMN_GAP = 12;
const TEXT_COLUMN_MIN = 150;
/** A card widens to keep a detail on one line, up to this much text. */
const DETAIL_WIDTH_MAX = 240;
/** A detail's label: a small uppercase caption over its value. */
const CAPTION_SIZE = 9.5;
const CAPTION_STEP = 12;
const CAPTION_TRACKING = 0.08;
/** Between one detail and the next. */
const ROW_GAP = 9;
/** Between the last detail and the hairline over the footnote. */
const FOOT_RULE_GAP = 8;
/** A monospaced character's advance, as a share of the font size. */
const MONO_ADVANCE = 0.6;

type G = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

interface Header {
  readonly title: readonly string[];
  readonly subtitle: readonly string[];
  /** The band runs behind the header; without a title there is none. */
  readonly band: boolean;
  readonly height: number;
}

interface DetailRow {
  readonly label: string;
  readonly value: readonly string[];
  readonly lineNumber: number;
  readonly mono: boolean;
}

interface Footnote {
  readonly lines: readonly BodyLine[];
  readonly height: number;
}

interface CardLayout {
  readonly width: number;
  /** The least height that holds everything. */
  readonly height: number;
  readonly header: Header;
  readonly rows: readonly DetailRow[];
  readonly footnote: Footnote | null;
  /** The width the details and footnote have, and their height together. */
  readonly textWidth: number;
  readonly textHeight: number;
}

/** The code's own size in card units. */
interface CodeBox {
  readonly module: number;
  /** The squares with their quiet zone. */
  readonly side: number;
  /** `side`, with the plate's margin when there is a plate. */
  readonly outer: number;
}

export function renderQr(
  container: HTMLElement,
  parsed: ParsedQr,
  matrix: QrMatrix,
  palette: PaletteColors,
  dims: D3ExportDimensions = {}
): void {
  d3Selection.select(container).selectAll('svg').remove();

  const squares = qrSquares(palette);
  const details = qrDetails(parsed);
  // With nothing to print beside the code, lr would only leave a blank column.
  const side = parsed.options.direction === 'lr' && details.length > 0;
  const code = codeBox(matrix.length, squares, side);
  const textWidth = detailsWidth(details);
  // The card hugs its content.
  const natural = layoutCard(
    parsed,
    code,
    side,
    side
      ? PAD * 2 + code.outer + COLUMN_GAP + Math.max(TEXT_COLUMN_MIN, textWidth)
      : PAD * 2 + Math.max(code.outer, textWidth)
  );
  const { card, cardHeight, width, height } = fitCanvas(natural, dims, (w) =>
    layoutCard(parsed, code, side, w)
  );

  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('font-family', FONT_FAMILY)
    .style('background', palette.bg);
  const g = svg.append('g').attr('transform', `scale(${width / card.width})`);

  const bodyTop = card.header.height;
  // Height past what the card needs goes evenly above and below the body.
  const spare = (cardHeight - card.height) / 2;
  drawHeader(g, card, parsed, palette);

  if (side) {
    const bodyHeight = cardHeight - bodyTop;
    drawCode(
      g,
      matrix,
      code,
      squares,
      parsed,
      PAD,
      bodyTop + (bodyHeight - code.outer) / 2
    );
    drawText(
      g,
      card,
      parsed,
      palette,
      PAD + code.outer + COLUMN_GAP,
      bodyTop + (bodyHeight - card.textHeight) / 2
    );
  } else {
    const codeTop = bodyTop + spare + PAD;
    drawCode(g, matrix, code, squares, parsed, PAD, codeTop);
    drawText(g, card, parsed, palette, PAD, codeTop + code.outer);
  }

  if (parsed.options.fillMode === 'outline')
    g.append('rect')
      .attr('class', 'qr-frame')
      .attr('x', FRAME_WIDTH / 2)
      .attr('y', FRAME_WIDTH / 2)
      .attr('width', card.width - FRAME_WIDTH)
      .attr('height', cardHeight - FRAME_WIDTH)
      .attr('rx', RADIUS)
      .attr('fill', 'none')
      .attr('stroke', palette.primary)
      .attr('stroke-width', FRAME_WIDTH);
}

/**
 * The canvas, and the card that fills it. With no size asked for, the card's
 * own; a width alone is a maximum. With both, the card is made wide enough to
 * fit that shape and the drawing is scaled to exactly that canvas.
 */
function fitCanvas(
  natural: CardLayout,
  dims: D3ExportDimensions,
  layoutAt: (width: number) => CardLayout
): { card: CardLayout; cardHeight: number; width: number; height: number } {
  const askedW = dims.width && dims.width > 0 ? dims.width : undefined;
  const askedH = dims.height && dims.height > 0 ? dims.height : undefined;
  if (askedW && askedH) {
    const ratio = askedW / askedH;
    // Widening a card never makes it taller, so one step always fits.
    const needed = natural.height * ratio;
    const card = needed > natural.width ? layoutAt(needed) : natural;
    return {
      card,
      cardHeight: card.width / ratio,
      width: askedW,
      height: askedH,
    };
  }
  const full = natural.width * DRAW_SCALE;
  const width = askedW ? Math.min(askedW, full) : full;
  const height = Math.round((natural.height * width) / natural.width);
  return {
    card: natural,
    cardHeight: (height * natural.width) / width,
    width,
    height,
  };
}

function codeBox(modules: number, squares: QrSquares, side: boolean): CodeBox {
  const across = modules + QUIET * 2;
  // Whole canvas px a square at the natural size, so every edge is crisp.
  const target = side ? SIDE_CODE : STACKED_CODE;
  const module = Math.max(
    MIN_MODULE,
    Math.floor((target * DRAW_SCALE) / across) / DRAW_SCALE
  );
  const size = across * module;
  return {
    module,
    side: size,
    outer: size + (squares.plate ? PLATE_PAD * 2 : 0),
  };
}

// ── Layout ───────────────────────────────────────────────────

function layoutCard(
  parsed: ParsedQr,
  code: CodeBox,
  side: boolean,
  width: number
): CardLayout {
  const header = layoutHeader(parsed, width - PAD * 2);
  const textWidth = side
    ? width - PAD * 2 - code.outer - COLUMN_GAP
    : width - PAD * 2;

  const rows = qrDetails(parsed).map((d): DetailRow => ({
    label: d.label.toUpperCase(),
    value: d.oneLine
      ? [truncateText(d.value, SMALL_SIZE, textWidth, { bold: true })]
      : wrapValue(d.value, textWidth, !!d.secret),
    lineNumber: d.lineNumber,
    mono: !!d.secret,
  }));
  const footnote = layoutFooter(parsed, textWidth, rows.length > 0);

  const textHeight =
    (rows.length ? PAD + rowsHeight(rows) : 0) + (footnote?.height ?? 0);
  const height = side
    ? header.height + PAD * 2 + Math.max(code.outer, textHeight)
    : header.height + PAD + code.outer + textHeight + PAD;
  return { width, height, header, rows, footnote, textWidth, textHeight };
}

function layoutHeader(parsed: ParsedQr, contentWidth: number): Header {
  // A title sits in a band as wide as the content; its text is inset.
  const band = !parsed.options.noTitle && !!parsed.title;
  const maxWidth = band ? contentWidth - BAND_INSET * 2 : contentWidth;
  const wrap = (
    text: string | null | undefined,
    size: number,
    bold: boolean
  ) =>
    text
      ? wrapTextToWidth(text, size, maxWidth, { bold, hardBreak: true })
      : [];
  const title = wrap(
    parsed.options.noTitle ? null : parsed.title,
    TITLE_SIZE,
    true
  );
  const subtitle = wrap(parsed.frame?.subtitle, SMALL_SIZE, false);
  const text = title.length * TITLE_STEP + subtitle.length * SMALL_STEP;
  return {
    title,
    subtitle,
    band,
    // The body adds PAD above the code, so a banded header gives some back to
    // leave BAND_GAP between band and code. A lone subtitle leans on the PAD.
    height:
      text === 0
        ? 0
        : band
          ? PAD + bandHeight(text) + BAND_GAP - PAD
          : PAD + text,
  };
}

const bandHeight = (text: number): number => BAND_INSET * 2 + text;

/** The width that keeps every detail on one line, within reason. */
function detailsWidth(details: readonly QrDetail[]): number {
  const widths = details.map((d) =>
    Math.max(
      captionWidth(d.label.toUpperCase()),
      // A unit over, so rounding never wraps a value that just fits.
      valueWidth(d.value, !!d.secret) + 1
    )
  );
  return Math.min(DETAIL_WIDTH_MAX, Math.max(0, ...widths));
}

const captionWidth = (label: string): number =>
  measureText(label, CAPTION_SIZE, { bold: true }) +
  label.length * CAPTION_SIZE * CAPTION_TRACKING;

const valueWidth = (value: string, mono: boolean): number =>
  mono
    ? value.length * SMALL_SIZE * MONO_ADVANCE
    : measureText(value, SMALL_SIZE, { bold: true });

/** Each detail is its caption, then its value under it, one gap apart. */
const rowsHeight = (rows: readonly DetailRow[]): number =>
  rows.reduce(
    (h, r, i) =>
      h + (i ? ROW_GAP : 0) + CAPTION_STEP + r.value.length * SMALL_STEP,
    0
  );

/** A value is copied by hand, so it wraps rather than being cut short. */
function wrapValue(value: string, maxWidth: number, mono: boolean): string[] {
  if (mono && valueWidth(value, true) > maxWidth) {
    // Every character is one width, so a secret breaks at a fixed count.
    const per = Math.max(1, Math.floor(maxWidth / (SMALL_SIZE * MONO_ADVANCE)));
    const lines: string[] = [];
    for (let i = 0; i < value.length; i += per)
      lines.push(keepSpaces(value.slice(i, i + per)));
    return lines;
  }
  if (!mono && valueWidth(value, false) > maxWidth)
    return wrapTextToWidth(value, SMALL_SIZE, maxWidth, {
      bold: true,
      hardBreak: true,
    });
  return [keepSpaces(value)];
}

/** SVG folds a run of spaces into one, and a password may hold one. */
const keepSpaces = (value: string): string =>
  value.replace(/ {2,}/g, (run) => '\u00a0'.repeat(run.length));

function layoutFooter(
  parsed: ParsedQr,
  maxWidth: number,
  ruled: boolean
): Footnote | null {
  const footnote = parsed.frame?.footnote;
  if (!footnote) return null;
  const lines = layoutBody(
    footnote.lines,
    maxWidth,
    footnote.lineNumber,
    'chart-footnote'
  );
  const last = lines[lines.length - 1];
  if (!last) return null;
  const rule = ruled ? FOOT_RULE_GAP : 0;
  return { lines, height: rule + 6 + SMALL_STEP + (last.dy ?? 0) };
}

// ── Drawing ──────────────────────────────────────────────────

const ANCHOR = { left: 'start', center: 'middle', right: 'end' } as const;

/** Where an edge's text sits in a box `width` wide starting at `x`. */
const anchorX = (edge: FrameAlign, x: number, width: number): number =>
  edge === 'left' ? x : edge === 'right' ? x + width : x + width / 2;

function drawHeader(
  g: G,
  card: CardLayout,
  parsed: ParsedQr,
  palette: PaletteColors
): void {
  const { header, width } = card;
  const textHeight =
    header.title.length * TITLE_STEP + header.subtitle.length * SMALL_STEP;
  const fill = parsed.options.fillMode;
  let titleFill = palette.text;
  let subtitleFill = palette.textMuted;
  if (header.band && fill !== 'outline') {
    let bandFill = mix(palette.primary, palette.bg, 25);
    if (fill === 'solid') {
      bandFill = palette.primary;
      titleFill = contrastText(
        bandFill,
        palette.textOnFillLight,
        palette.textOnFillDark
      );
      subtitleFill = mix(titleFill, bandFill, 88);
    }
    g.append('rect')
      .attr('class', 'qr-band')
      .attr('x', PAD)
      .attr('y', PAD)
      .attr('width', width - PAD * 2)
      .attr('height', bandHeight(textHeight))
      .attr('rx', RADIUS)
      .attr('fill', bandFill);
  }
  const inset = header.band ? BAND_INSET : 0;
  const textTop = PAD + inset;

  const draw = (
    lines: readonly string[],
    cls: string,
    top: number,
    step: number,
    size: number,
    edge: FrameAlign,
    color: string,
    lineNumber: number | null | undefined
  ): void => {
    lines.forEach((line, i) => {
      const text = g
        .append('text')
        .attr('class', cls)
        .attr('x', anchorX(edge, PAD + inset, width - (PAD + inset) * 2))
        .attr('y', top + i * step + baseline(step, size))
        .attr('text-anchor', ANCHOR[edge])
        .attr('font-size', size)
        .attr('fill', color)
        .text(line);
      if (cls === 'chart-title') text.attr('font-weight', 700);
      if (lineNumber) text.attr('data-line-number', lineNumber);
    });
  };
  // One left edge for the title, the code, the details and the footnote.
  const edge: FrameAlign = 'left';
  draw(
    header.title,
    'chart-title',
    textTop,
    TITLE_STEP,
    TITLE_SIZE,
    edge,
    titleFill,
    parsed.titleLineNumber
  );
  draw(
    header.subtitle,
    'chart-subtitle',
    textTop + header.title.length * TITLE_STEP,
    SMALL_STEP,
    SMALL_SIZE,
    parsed.frame?.align?.subtitle ?? edge,
    subtitleFill,
    parsed.frame?.subtitleLineNumber
  );
}

/** A line's baseline below its top: the cap height centred in the line. */
const baseline = (step: number, size: number): number => step / 2 + size * 0.36;

function drawCode(
  g: G,
  matrix: QrMatrix,
  code: CodeBox,
  squares: QrSquares,
  parsed: ParsedQr,
  x: number,
  y: number
): void {
  const group = g.append('g').attr('class', 'qr-code');
  if (parsed.kindLineNumber)
    group.attr('data-line-number', parsed.kindLineNumber);
  if (squares.plate)
    group
      .append('rect')
      .attr('class', 'qr-plate')
      .attr('x', x)
      .attr('y', y)
      .attr('width', code.outer)
      .attr('height', code.outer)
      .attr('rx', RADIUS)
      .attr('fill', squares.light);

  const inset = (code.outer - code.side) / 2;
  const grid = group
    .append('g')
    .attr('transform', `translate(${x + inset},${y + inset})`)
    .attr('shape-rendering', 'crispEdges');
  // Always painted, quiet zone included: on a transparent canvas the page
  // behind the code could be any colour.
  grid
    .append('rect')
    .attr('class', 'qr-light')
    .attr('width', code.side)
    .attr('height', code.side)
    .attr('fill', squares.light);
  grid
    .append('path')
    .attr('class', 'qr-dark')
    .attr(
      'transform',
      `translate(${QUIET * code.module},${QUIET * code.module}) scale(${code.module})`
    )
    .attr('fill', squares.dark)
    .attr('d', darkPath(matrix));
}

/** One rectangle for each run of dark squares along a row. */
function darkPath(matrix: QrMatrix): string {
  let d = '';
  matrix.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const start = x;
      while (row[x + 1]) x++;
      const run = x + 1 - start;
      d += `M${start} ${y}h${run}v1h-${run}z`;
    }
  });
  return d;
}

/** The printed details, then the footnote, from `top` down, on one left edge. */
function drawText(
  g: G,
  card: CardLayout,
  parsed: ParsedQr,
  palette: PaletteColors,
  x: number,
  top: number
): void {
  let y = top;

  if (card.rows.length) {
    y += PAD;
    card.rows.forEach((row, r) => {
      if (r) y += ROW_GAP;
      g.append('text')
        .attr('class', 'qr-label')
        .attr('x', x)
        .attr('y', y + baseline(CAPTION_STEP, CAPTION_SIZE))
        .attr('font-size', CAPTION_SIZE)
        .attr('font-weight', 600)
        .attr('letter-spacing', `${CAPTION_TRACKING}em`)
        .attr('fill', palette.textMuted)
        .attr('data-line-number', row.lineNumber)
        .text(row.label);
      y += CAPTION_STEP;
      row.value.forEach((line, i) => {
        const text = g
          .append('text')
          .attr('class', 'qr-value')
          .attr('x', x)
          .attr('y', y + i * SMALL_STEP + baseline(SMALL_STEP, SMALL_SIZE))
          .attr('font-size', SMALL_SIZE)
          .attr('font-weight', row.mono ? 500 : 600)
          .attr('fill', palette.text)
          .attr('data-line-number', row.lineNumber)
          .text(line);
        if (row.mono) text.attr('font-family', MONO_FAMILY);
      });
      y += row.value.length * SMALL_STEP;
    });
  }

  if (!card.footnote) return;
  if (card.rows.length) {
    y += FOOT_RULE_GAP;
    g.append('line')
      .attr('class', 'qr-rule')
      .attr('x1', x)
      .attr('x2', x + card.textWidth)
      .attr('y1', y)
      .attr('y2', y)
      .attr('stroke', palette.border)
      .attr('stroke-width', 0.5);
  }
  const { lines } = card.footnote;
  // A bullet list reads on a left edge only.
  const footEdge: FrameAlign = lines.some((l) => l.bullet)
    ? 'left'
    : (parsed.frame?.align?.footer ?? 'left');
  const foot = g.append('g').attr('class', 'qr-footnote');
  const firstBaseline = y + 6 + baseline(SMALL_STEP, SMALL_SIZE);
  for (const line of lines)
    drawBodyLine(
      foot.node()!,
      line,
      anchorX(footEdge, x, card.textWidth),
      firstBaseline,
      palette.textMuted,
      palette.primary
    );
  foot.selectAll('text').attr('text-anchor', ANCHOR[footEdge]);
}
