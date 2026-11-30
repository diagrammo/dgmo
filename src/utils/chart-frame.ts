// ============================================================
// Chart frame — the publication furniture around a chart (#1827).
//
// A published chart stacks: title, subtitle (deck), the plot, then one
// footnote block of markdown (#2093). The title is drawn by each renderer as before;
// everything else in the frame is parsed by `parseChartFrameLine` and drawn by
// `applyChartFrame`, once, for every chart type that adopts it — so the frame
// is placed identically everywhere.
//
// Two ways a renderer adopts it:
//   - The data charts reserve the bands with `reserveChartFrame`, draw the
//     plot into `height - reserve.top - reserve.bottom`, then call
//     `applyChartFrame`. It moves everything but the title row down by
//     `reserve.top`, draws the subtitle under the title and the footer at the
//     bottom, so the canvas keeps the size it was given.
//   - Every other chart type draws as it always has, then calls
//     `growChartFrame` on the finished SVG. It reads where the title and the
//     drawing ended up, opens the subtitle band under the title, puts the
//     footer under the drawing, and grows the viewBox by what did not fit.
//
// The footer note is spelled `footnote` in every chart type, because `note`
// is the note-card element in eleven of them (owner, 2026-11-11).
// ============================================================

import type * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import type { PaletteColors } from '../palettes';
import {
  IDENTITY,
  measureSvgContent,
  multiply,
  parseTransform,
  type Matrix,
} from './export-fit';
import { fitWrapped, measureText } from './text-measure';
import { MONO_FAMILY } from '../fonts';
import {
  parseInlineMarkdown,
  truncateBareUrl,
  type InlineSpan,
} from './inline-markdown';
import { reflowDescriptionLines } from './wrapped-desc';
import { initD3Chart, renderChartTitle } from './d3-helpers';
import type { D3ExportDimensions } from './d3-types';
import { safeHref } from './safe-href';
import {
  FRAME_INSET,
  TITLE_FONT_SIZE,
  TITLE_LINE_HEIGHT,
  TITLE_SIDE_PAD,
  TITLE_Y,
} from './title-constants';
import {
  frameAlign,
  type FramePart,
  hasChartFrame,
  type ChartFrame,
  type FrameAlign,
} from './chart-frame-parse';

export {
  frameAlign,
  hasChartFrame,
  parseChartFrameLine,
  takeFootnoteBlock,
  type ChartFrame,
  type ChartFrameFootnote,
} from './chart-frame-parse';

// Type scale: title (20, bold) > subtitle > body (13) > footer.
export const SUBTITLE_FONT_SIZE = 15;
export const SUBTITLE_LINE_HEIGHT = 20;
/** Lines a subtitle may wrap to before it ends in `…`. */
export const SUBTITLE_MAX_LINES = 2;
export const FOOTER_FONT_SIZE = 11;
export const FOOTER_LINE_HEIGHT = 15;
/** Extra space above a footnote paragraph that follows a blank line. */
export const FOOTER_PARAGRAPH_GAP = 6;
/** Hanging indent of a footnote bullet's text, past the `•`. */
export const FOOTER_BULLET_INDENT = 10;
/** Space between the bottom of the plot band and the first footer line. */
export const FOOTER_TOP_GAP = 10;
/** Space between the last footer baseline and the canvas edge. */
export const FOOTER_BOTTOM_PAD = 12;
/** Space between the last subtitle line and the plot. */
export const SUBTITLE_BOTTOM_GAP = 6;
/** First subtitle baseline when the chart draws no title. */
const SUBTITLE_Y_NO_TITLE = 24;

interface FrameLine {
  /** What the line reads, markdown markers removed. */
  text: string;
  className: string;
  lineNumber?: number | undefined;
  /** Inline-markdown runs; absent = `text` drawn plain. */
  spans?: InlineSpan[];
  /** Offset of this baseline below the band's first baseline. */
  dy?: number;
  /** Left-aligned x offset: a bullet's text and its continuation lines. */
  indent?: number;
  /** Draw a `•` before the line. */
  bullet?: boolean;
}

/** The space a frame takes, and its lines already fitted to the width. */
export interface ChartFrameReserve {
  /** Height the subtitle band adds between the title row and the plot. */
  top: number;
  /** Height the footer band takes at the bottom of the canvas. */
  bottom: number;
  subtitleLines: FrameLine[];
  footerLines: FrameLine[];
}

function fitLines(text: string, maxWidth: number, size: number, cap: number) {
  return fitWrapped(text, maxWidth, size, size, cap, { bold: false }).lines;
}

/**
 * Fit the frame to `width` and say how much of the canvas it takes. Returns
 * undefined when the chart has no frame directives, so a chart without them
 * lays out exactly as before.
 */
export function reserveChartFrame(
  frame: ChartFrame | undefined,
  width: number,
  room?: { subtitle?: number; footer?: number }
): ChartFrameReserve | undefined {
  if (!frame || !hasChartFrame(frame)) return undefined;
  const fullWidth = Math.max(0, width - 2 * TITLE_SIDE_PAD);
  // `room` is the width a part has from the edge it is anchored on to the far
  // side of the canvas (#2092); it can only narrow the lines.
  const maxWidth = Math.min(fullWidth, room?.footer ?? fullWidth);
  const subtitleWidth = Math.min(fullWidth, room?.subtitle ?? fullWidth);
  const subtitleLines: FrameLine[] = frame.subtitle
    ? fitLines(
        frame.subtitle,
        subtitleWidth,
        SUBTITLE_FONT_SIZE,
        SUBTITLE_MAX_LINES
      ).map((text) => ({
        text,
        className: 'chart-subtitle',
        lineNumber: frame.subtitleLineNumber,
      }))
    : [];
  const footerLines: FrameLine[] = frame.footnote
    ? layoutFootnote(frame.footnote.lines, maxWidth, frame.footnote.lineNumber)
    : [];
  const top = subtitleLines.length
    ? subtitleLines.length * SUBTITLE_LINE_HEIGHT + SUBTITLE_BOTTOM_GAP
    : 0;
  const bottom = footerLines.length
    ? FOOTER_TOP_GAP +
      footerSpan(footerLines) +
      FOOTER_FONT_SIZE +
      FOOTER_BOTTOM_PAD
    : 0;
  return { top, bottom, subtitleLines, footerLines };
}

type Svg = d3Selection.Selection<SVGSVGElement, unknown, null, undefined>;

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Draw a reserved frame onto a chart whose plot was laid out into
 * `height - reserve.top - reserve.bottom`.
 *
 * Everything already on the SVG except the title row — `text.chart-title` and
 * any `[data-chart-header]` element drawn beside it — moves down by
 * `reserve.top`. The subtitle goes under the title, the footer at the bottom.
 * Both follow the title's alignment: centred under a centred title, flush
 * left under a left-aligned one (`legend-inline`).
 */
export function applyChartFrame(
  svg: Svg,
  reserve: ChartFrameReserve,
  width: number,
  height: number,
  palette: PaletteColors,
  frame?: ChartFrame
): void {
  const node = svg.node();
  if (!node) return;
  const doc = node.ownerDocument;
  const title = node.querySelector<SVGTextElement>('text.chart-title');
  const edges = canvasEdges(0, width);
  const sub = edge(frameAlign(frame, 'subtitle'), edges);
  const foot = edge(frameAlign(frame, 'footer'), edges);

  if (reserve.top > 0) {
    const body = doc.createElementNS(SVG_NS, 'g');
    body.setAttribute('class', 'chart-frame-body');
    body.setAttribute('transform', `translate(0,${reserve.top})`);
    for (const child of Array.from(node.childNodes)) {
      if (child === title) continue;
      if ((child as Element).hasAttribute?.('data-chart-header')) continue;
      body.appendChild(child);
    }
    node.appendChild(body);
  }

  const titleLines = title
    ? Math.max(1, title.querySelectorAll('tspan').length)
    : 0;
  let y = title
    ? TITLE_Y + (titleLines - 1) * TITLE_LINE_HEIGHT + SUBTITLE_LINE_HEIGHT + 2
    : SUBTITLE_Y_NO_TITLE;
  for (const line of reserve.subtitleLines) {
    drawLine(
      node,
      line,
      sub.x,
      y,
      sub.anchor,
      SUBTITLE_FONT_SIZE,
      palette.text
    );
    y += SUBTITLE_LINE_HEIGHT;
  }

  const span = footerSpan(reserve.footerLines);
  for (const line of reserve.footerLines) {
    const baseline = height - FOOTER_BOTTOM_PAD - (span - (line.dy ?? 0));
    drawLine(
      node,
      line,
      foot.x,
      baseline,
      foot.anchor,
      FOOTER_FONT_SIZE,
      palette.textMuted,
      palette.primary
    );
  }
}

type SvgAnchor = 'start' | 'middle' | 'end';

const ANCHOR_OF: Record<FrameAlign, SvgAnchor> = {
  left: 'start',
  center: 'middle',
  right: 'end',
};

/** The left and right edges the frame lines up on, in root units. */
export interface FrameEdges {
  left: number;
  right: number;
}

/** Where an edge puts a frame part between `edges`. */
function edge(
  align: FrameAlign,
  edges: FrameEdges
): { x: number; anchor: SvgAnchor } {
  const x =
    align === 'center'
      ? (edges.left + edges.right) / 2
      : align === 'right'
        ? edges.right
        : edges.left;
  return { x, anchor: ANCHOR_OF[align] };
}

/** The canvas less `FRAME_INSET` a side. */
function canvasEdges(x0: number, width: number): FrameEdges {
  return { left: x0 + FRAME_INSET, right: x0 + width - FRAME_INSET };
}

/** Elements that belong to the frame, not the drawing. */
const FRAME_PART_SELECTOR = [
  'text.chart-title',
  '.chart-subtitle',
  '.chart-footnote',
  '.dgmo-legend',
  '.chart-legend',
  '[data-chart-header]',
  '[data-frame-legend]',
  // Anything else a chart draws in its title row, outside the drawing.
  '[data-frame-part]',
].join(',');

/**
 * The edges of the drawing itself (#1838): what was drawn, less the title,
 * legend and frame text, kept `FRAME_INSET` inside the canvas. A diagram drawn
 * small in the middle of a wide canvas gets its title over its own left edge,
 * so the export, trimmed to the drawing, keeps the title flush with it. When
 * the drawing cannot be measured, the canvas edges stand in.
 */
export function drawingEdges(node: SVGSVGElement, vb: Box): FrameEdges {
  const canvas = canvasEdges(vb.x, vb.width);
  const doc = node.ownerDocument;
  const removed: { el: Element; ph: Comment }[] = [];
  const hide = (el: Element) => {
    if (!el.parentNode || !node.contains(el)) return;
    const ph = doc.createComment('frame');
    el.parentNode.replaceChild(ph, el);
    removed.push({ el, ph });
  };
  for (const c of Array.from(node.children)) if (isCanvasRect(c, vb)) hide(c);
  // A hidden ancestor hides its descendants; `hide` skips those.
  for (const el of Array.from(node.querySelectorAll(FRAME_PART_SELECTOR)))
    hide(el);
  const measured = measureSvgContent(node.outerHTML);
  for (const { el, ph } of removed.reverse())
    ph.parentNode?.replaceChild(el, ph);
  const box = measured.complete ? measured.box : null;
  if (!box || !(box.x1 > box.x0)) return canvas;
  return {
    left: Math.max(canvas.left, Math.min(box.x0, canvas.right)),
    right: Math.min(canvas.right, Math.max(box.x1, canvas.left)),
  };
}

/**
 * Keep a part `width` wide at `x` (anchored `anchor`) inside the canvas less
 * the inset: a long title over a narrow drawing slides inward rather than
 * running off the edge.
 */
function clampX(
  x: number,
  anchor: SvgAnchor,
  width: number,
  canvas: FrameEdges
): number {
  const before =
    anchor === 'start' ? 0 : anchor === 'middle' ? width / 2 : width;
  const lo = canvas.left + before;
  const hi = canvas.right - (width - before);
  if (hi < lo) return lo;
  return Math.min(hi, Math.max(lo, x));
}

/**
 * Put the title and the legend on their edges (#1838): left by default, or
 * where `align` / `<part>-align` say. Every chart type reaches this through
 * `growChartFrame` or the data-chart path, frame lines or not, so the frame
 * sits the same way on every chart. Only x moves — each renderer keeps the
 * heights it laid out. A title beside an inline legend (`legend-inline`) is
 * already placed and stays. Returns the edges, for the subtitle and footer.
 */
export function placeFrameTitle(
  node: SVGSVGElement | null | undefined,
  frame: ChartFrame | undefined,
  opts: { title?: Element | null; edges?: FrameEdges; keepTitle?: boolean } = {}
): FrameEdges | null {
  if (!node) return null;
  const vb = readRootBox(node);
  if (!vb) return null;
  const canvas = canvasEdges(vb.x, vb.width);
  const title =
    opts.title !== undefined
      ? opts.title
      : node.querySelector<SVGTextElement>('text.chart-title');
  const inline = !!node.querySelector('[data-chart-header]');
  // Measuring the drawing scans the whole SVG; skip it when nothing would
  // be placed by it.
  const placesSomething =
    !!title || !!frame || !!node.querySelector('g.dgmo-legend, g.chart-legend');
  if (!placesSomething && !opts.edges) return canvas;
  let edges = opts.edges ?? drawingEdges(node, vb);
  // Beside an inline legend the title keeps its place, and the subtitle and
  // footer line up under it.
  if (title && inline) {
    const m = ctmOf(title, node);
    const tx = Number(title.getAttribute('x') ?? 0);
    if (m) edges = { left: m[0] * tx + m[4], right: edges.right };
  }
  if (title && !inline && !opts.keepTitle) {
    const m = ctmOf(title, node);
    if (m?.[1] === 0 && m[2] === 0 && m[0] > 0) {
      const { x, anchor } = edge(frameAlign(frame, 'title'), edges);
      const size = Number(title.getAttribute('font-size')) || TITLE_FONT_SIZE;
      const spans = Array.from(title.querySelectorAll('tspan'));
      const texts = spans.length
        ? spans.map((t) => t.textContent ?? '')
        : [title.textContent ?? ''];
      const w =
        Math.max(...texts.map((t) => measureText(t, size, { bold: true }))) *
        m[0];
      const local = String((clampX(x, anchor, w, canvas) - m[4]) / m[0]);
      title.setAttribute('x', local);
      title.setAttribute('text-anchor', anchor);
      for (const span of spans)
        if (span.hasAttribute('x')) span.setAttribute('x', local);
    }
  }
  if (!inline) placeFrameLegend(node, frame, edges, vb, canvas);
  placeFrameText(node, frame, edges);
  return edges;
}

/**
 * Put subtitle and footer lines already drawn on the same edges as the title.
 * The data-chart path draws them before the drawing is measured; the other
 * path draws them after, at these edges, and this finds none yet.
 */
function placeFrameText(
  node: SVGSVGElement,
  frame: ChartFrame | undefined,
  edges: FrameEdges
): void {
  const parts: [string, FramePart][] = [
    ['text.chart-subtitle', 'subtitle'],
    ['text.chart-footnote', 'footer'],
  ];
  for (const [sel, part] of parts) {
    for (const el of Array.from(node.querySelectorAll(sel))) {
      const m = ctmOf(el, node);
      if (m?.[1] !== 0 || m[2] !== 0 || !(m[0] > 0)) continue;
      const { x, anchor } = edge(frameAlign(frame, part), edges);
      // A bullet's text keeps its hanging indent on a left edge.
      const indent =
        anchor === 'start' ? Number(el.getAttribute('data-indent') ?? 0) : 0;
      const local = String((x - m[4]) / m[0] + indent);
      el.setAttribute('x', local);
      el.setAttribute('text-anchor', anchor);
      for (const span of Array.from(el.querySelectorAll('tspan')))
        if (span.hasAttribute('x')) span.setAttribute('x', local);
    }
  }
}

/**
 * Shift the top legend onto its edge. The legend lays its rows out against
 * its own container (`data-legend-left` / `-right` record the extent it
 * drew), so one translate on a wrapper puts it on the frame's edge, and keeps
 * it there when the legend redraws itself on a click.
 */
function placeFrameLegend(
  node: SVGSVGElement,
  frame: ChartFrame | undefined,
  edges: FrameEdges,
  vb: { x: number; width: number },
  inset: FrameEdges
): void {
  const legend = node.querySelector<SVGGElement>(
    'g.dgmo-legend, g.chart-legend'
  );
  if (!legend) return;
  if (legend.getAttribute('data-legend-title-relation') === 'inline-with-title')
    return;
  const lo = Number(legend.getAttribute('data-legend-left'));
  const hi = Number(legend.getAttribute('data-legend-right'));
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo)) return;
  const m = ctmOf(legend, node);
  if (m?.[1] !== 0 || m[2] !== 0 || !(m[0] > 0)) return;
  const align = frameAlign(frame, 'legend');
  const at = align === 'center' ? (lo + hi) / 2 : align === 'right' ? hi : lo;
  const { x } = edge(align, edges);
  // The shift, in root units. A legend it would push past the canvas's inset
  // edge rests on that edge instead: one moved to a drawing that starts inset
  // would otherwise run into or off the right edge (#2421, #2438). The left
  // edge wins when the legend is wider than the canvas.
  let shift = x - (m[0] * at + m[4]);
  const right = m[0] * hi + m[4] + shift;
  if (right > inset.right + 0.01) shift -= right - inset.right;
  const left = m[0] * lo + m[4] + shift;
  if (left < vb.x) shift += inset.left - left;
  const dx = shift / m[0];
  if (Math.abs(dx) < 0.01) return;
  const parent = legend.parentElement;
  let wrap: Element;
  if (parent?.hasAttribute('data-frame-legend')) wrap = parent;
  else {
    wrap = node.ownerDocument.createElementNS(SVG_NS, 'g');
    wrap.setAttribute('data-frame-legend', '');
    legend.parentNode!.replaceChild(wrap, legend);
    wrap.appendChild(legend);
  }
  const total = Number(wrap.getAttribute('data-dx') ?? 0) + dx;
  wrap.setAttribute('data-dx', String(total));
  wrap.setAttribute('transform', `translate(${total},0)`);
}

function drawLine(
  node: Element,
  line: FrameLine,
  x: number,
  y: number,
  anchor: SvgAnchor,
  fontSize: number,
  fill: string,
  linkFill: string = fill,
  scale = 1
): void {
  const doc = node.ownerDocument;
  const text = (cls: string, at: number, indent: number) => {
    const el = doc.createElementNS(SVG_NS, 'text');
    el.setAttribute('class', cls);
    el.setAttribute('x', String(at));
    el.setAttribute('y', String(y));
    el.setAttribute('text-anchor', anchor);
    el.setAttribute('fill', fill);
    el.setAttribute('font-size', String(fontSize));
    el.setAttribute('font-family', FONT_FAMILY);
    if (indent) el.setAttribute('data-indent', String(indent));
    if (line.lineNumber)
      el.setAttribute('data-line-number', String(line.lineNumber));
    node.appendChild(el);
    return el;
  };
  // A hanging indent only reads on a left edge; centred or right-aligned,
  // the bullet goes inline and continuation lines sit on the edge.
  const left = anchor === 'start';
  const indent = left ? (line.indent ?? 0) * scale : 0;
  if (line.bullet && left) text(line.className, x, 0).textContent = '•';
  const el = text(line.className, x + indent, indent);
  if (!line.spans) {
    el.textContent = line.text;
    return;
  }
  if (line.bullet && !left) appendSpan(el, { text: '• ' }, linkFill);
  for (const s of line.spans) appendSpan(el, s, linkFill, fontSize);
}

/** One inline-markdown run as a `tspan` (a link wraps it in `<a>`). */
function appendSpan(
  el: Element,
  span: InlineSpan,
  linkFill: string,
  fontSize?: number
): void {
  const doc = el.ownerDocument;
  const t = doc.createElementNS(SVG_NS, 'tspan');
  t.textContent = span.text;
  if (span.bold) t.setAttribute('font-weight', 'bold');
  if (span.italic) t.setAttribute('font-style', 'italic');
  if (span.code) {
    t.setAttribute('font-family', MONO_FAMILY);
    if (fontSize) t.setAttribute('font-size', String(fontSize - 1));
  }
  if (span.href) {
    t.setAttribute('fill', linkFill);
    t.setAttribute('text-decoration', 'underline');
    const href = safeHref(span.href);
    if (href !== null) {
      const a = doc.createElementNS(SVG_NS, 'a');
      a.setAttribute('href', href);
      a.appendChild(t);
      el.appendChild(a);
      return;
    }
  }
  el.appendChild(t);
}

/** Baseline offset of the last footer line below the first. */
function footerSpan(lines: readonly FrameLine[]): number {
  return lines.length ? (lines[lines.length - 1]!.dy ?? 0) : 0;
}

/** A word piece: the run it came from, with its text narrowed to the piece. */
type Piece = InlineSpan;

function pieceWidth(p: Piece, size: number): number {
  return measureText(p.text, size, { bold: !!p.bold });
}

/** Inline-markdown runs as words, each a list of styled pieces. */
function toWords(text: string): Piece[][] {
  const words: Piece[][] = [];
  let word: Piece[] = [];
  for (const span of parseInlineMarkdown(text)) {
    const isBare =
      !!span.href &&
      (span.text === span.href || `https://${span.text}` === span.href);
    const shown = isBare ? truncateBareUrl(span.text) : span.text;
    const parts = shown.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (word.length) words.push(word);
        word = [];
        continue;
      }
      word.push({ ...span, text: part });
    }
  }
  if (word.length) words.push(word);
  return words;
}

/** Greedy wrap of styled words to `maxWidth`; a word wider stays whole. */
function wrapWords(words: Piece[][], maxWidth: number, size: number) {
  const space = measureText(' ', size);
  const lines: Piece[][] = [];
  let line: Piece[] = [];
  let w = 0;
  for (const word of words) {
    const ww = word.reduce((n, p) => n + pieceWidth(p, size), 0);
    if (line.length && w + space + ww > maxWidth) {
      lines.push(line);
      line = [];
      w = 0;
    }
    if (line.length) {
      // The space joins a run only when the words either side share it.
      const prev = line[line.length - 1]!;
      line.push(
        sameStyle(prev, word[0]!) ? { ...prev, text: ' ' } : { text: ' ' }
      );
      w += space;
    }
    line.push(...word);
    w += ww;
  }
  if (line.length) lines.push(line);
  return lines;
}

function sameStyle(a: Piece, b: Piece): boolean {
  return (
    !!a.bold === !!b.bold &&
    !!a.italic === !!b.italic &&
    !!a.code === !!b.code &&
    a.href === b.href
  );
}

/** Adjacent pieces with the same style, joined back into one run. */
function mergePieces(pieces: Piece[]): InlineSpan[] {
  const out: InlineSpan[] = [];
  for (const p of pieces) {
    const prev = out[out.length - 1];
    if (prev && sameStyle(prev, p)) prev.text += p.text;
    else out.push({ ...p });
  }
  return out;
}

/**
 * Lay out the footnote body (#2093): the description-body rules (spec §1.12)
 * — reflowed paragraphs, `•` bullets with a hanging indent, blank-line
 * paragraph gaps, `\\` hard breaks — with inline markdown, wrapped to
 * `maxWidth`. Nothing is cut: a long footer makes the chart taller.
 */
function layoutFootnote(
  source: readonly string[],
  maxWidth: number,
  lineNumber: number,
  className = 'chart-footnote'
): FrameLine[] {
  const out: FrameLine[] = [];
  let dy = 0;
  for (const block of reflowDescriptionLines(source)) {
    if (out.length) dy += FOOTER_LINE_HEIGHT;
    if (block.gapBefore && out.length) dy += FOOTER_PARAGRAPH_GAP;
    const bullet = block.kind === 'bullet';
    const indent = bullet ? FOOTER_BULLET_INDENT : 0;
    let first = true;
    for (const segment of block.segments) {
      const wrapped = wrapWords(
        toWords(segment),
        Math.max(1, maxWidth - indent),
        FOOTER_FONT_SIZE
      );
      for (const pieces of wrapped) {
        if (!first) dy += FOOTER_LINE_HEIGHT;
        const spans = mergePieces(pieces);
        out.push({
          text: spans.map((s) => s.text).join(''),
          spans,
          className,
          lineNumber,
          dy,
          ...(indent && { indent }),
          ...(bullet && first && { bullet: true }),
        });
        first = false;
      }
    }
  }
  return out;
}

/** A body laid out by the footnote rules (§1.14): reflowed paragraphs,
 *  bullets, inline markdown, wrapped to `maxWidth` at FOOTER_FONT_SIZE, each
 *  line's baseline `dy` below the first. A facet chart's notes list uses it
 *  for note bodies (#2491). */
export type BodyLine = FrameLine;

export function layoutBody(
  source: readonly string[],
  maxWidth: number,
  lineNumber: number,
  className: string
): BodyLine[] {
  return layoutFootnote(source, maxWidth, lineNumber, className);
}

/** Draws one `layoutBody` line, left-aligned, its first baseline at `y`. */
export function drawBodyLine(
  node: Element,
  line: BodyLine,
  x: number,
  y: number,
  fill: string,
  linkFill: string
): void {
  drawLine(
    node,
    line,
    x,
    y + (line.dy ?? 0),
    'start',
    FOOTER_FONT_SIZE,
    fill,
    linkFill
  );
}

/** The frame without its subtitle, for a chart that draws the subtitle itself. */
export function footerOnly(frame: ChartFrame): ChartFrame {
  const footer: ChartFrame = { ...frame };
  delete footer.subtitle;
  delete footer.subtitleLineNumber;
  return footer;
}

// ============================================================
// growChartFrame — the frame for every chart that is not a data chart
// ============================================================

/** How `growChartFrame` treats the root `<svg>`'s width and height. */
export interface GrowChartFrameOptions {
  /**
   * The chart's title element, when it is not the first `text.chart-title`.
   * Pass null for a chart that draws no title row the frame can hang from.
   */
  title?: Element | null;
  /**
   * `'grow'` (the default) for a chart that sizes itself: the root `width`
   * and `height` grow with the viewBox. `'fit'` for a canvas the caller sized
   * (a preview pane, a requested export size): they stay, and the drawing
   * scales down inside them to make room.
   */
  size?: 'grow' | 'fit';
  /**
   * A hero title (goal, countdown, body, clock: `HERO_TITLE_TYPES`) is part of
   * the chart's own design and stays where the renderer drew it (#1838).
   */
  keepTitle?: boolean;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function readRootBox(node: SVGSVGElement): Box | null {
  const raw = node.getAttribute('viewBox');
  if (raw) {
    const n = raw
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (
      n.length === 4 &&
      n.every((v) => Number.isFinite(v)) &&
      n[2]! > 0 &&
      n[3]! > 0
    )
      return { x: n[0]!, y: n[1]!, width: n[2]!, height: n[3]! };
    return null;
  }
  const w = Number(node.getAttribute('width'));
  const h = Number(node.getAttribute('height'));
  if (!(w > 0) || !(h > 0)) return null;
  return { x: 0, y: 0, width: w, height: h };
}

/** The element's transform from its own user space to the root's, or null. */
function ctmOf(el: Element, root: Element): Matrix | null {
  const chain: Element[] = [];
  for (let e: Element | null = el; e && e !== root; e = e.parentElement)
    chain.unshift(e);
  let m: Matrix = IDENTITY;
  for (const e of chain) {
    const t = e.getAttribute('transform');
    if (!t) continue;
    const local = parseTransform(t);
    if (!local) return null;
    m = multiply(m, local);
  }
  return m;
}

/** A root-level rect that paints the whole canvas (a background). */
function isCanvasRect(el: Element, vb: Box): boolean {
  if (el.tagName.toLowerCase() !== 'rect') return false;
  if ((el.getAttribute('class') ?? '').includes('dgmo-canvas-bg')) return true;
  const w = el.getAttribute('width');
  const h = el.getAttribute('height');
  const full = (v: string | null, n: number) =>
    v === '100%' || (v !== null && Math.abs(Number(v) - n) < 0.5);
  const x = Number(el.getAttribute('x') ?? 0);
  const y = Number(el.getAttribute('y') ?? 0);
  return (
    full(w, vb.width) &&
    full(h, vb.height) &&
    (w === '100%' || Math.abs(x - vb.x) < 0.5) &&
    (h === '100%' || Math.abs(y - vb.y) < 0.5)
  );
}

/**
 * Draw the frame onto a chart that has already drawn itself (#1827).
 *
 * - The subtitle goes under the title row. Everything except the title (and
 *   any `[data-chart-header]` element beside it) moves down to make room.
 * - The footer goes under the drawing, measured from what was drawn, so a
 *   drawing centred on a large canvas does not leave its footer stranded at
 *   the canvas edge. The viewBox grows only by what does not fit in the
 *   space already below the drawing.
 * - The frame follows the title: its alignment (centred, or flush left with
 *   a left-aligned title) and its scale, so a chart that scales its whole
 *   drawing, title included, keeps the type scale title > subtitle > footer.
 *
 * Does nothing when `frame` has nothing to draw, so a chart without the
 * directives renders byte for byte as before.
 */
export function growChartFrame(
  node: SVGSVGElement | null | undefined,
  frame: ChartFrame | undefined,
  palette: PaletteColors,
  opts: GrowChartFrameOptions = {}
): void {
  if (!node) return;
  const edges = placeFrameTitle(node, frame, {
    ...(opts.title !== undefined && { title: opts.title }),
    ...(opts.keepTitle && { keepTitle: true }),
  });
  if (!frame || !hasChartFrame(frame) || !edges) return;
  const vb = readRootBox(node);
  if (!vb) return;
  const doc = node.ownerDocument;

  const titleCandidate =
    opts.title !== undefined
      ? opts.title
      : node.querySelector<SVGTextElement>('text.chart-title');
  const titleCtm = titleCandidate ? ctmOf(titleCandidate, node) : null;
  // A title under a rotation or skew cannot anchor the frame; treat the chart
  // as untitled rather than guess.
  const title =
    titleCandidate && titleCtm?.[1] === 0 && titleCtm[2] === 0
      ? titleCandidate
      : null;
  const m: Matrix = title ? titleCtm! : IDENTITY;
  const scale = title && m[3] > 0 ? m[3] : 1;

  // Wrap each part against the room it has from its own edge to the canvas,
  // not the canvas width: a narrow drawing sits mid-canvas (#2092).
  const canvasBox = canvasEdges(vb.x, vb.width);
  const roomFor = (align: FrameAlign) => {
    const mid = (edges.left + edges.right) / 2;
    const w =
      align === 'center'
        ? 2 * Math.min(mid - canvasBox.left, canvasBox.right - mid)
        : align === 'right'
          ? edges.right - canvasBox.left
          : canvasBox.right - edges.left;
    return Math.max(0, w) / scale;
  };
  const reserve = reserveChartFrame(frame, vb.width / scale, {
    subtitle: roomFor(frameAlign(frame, 'subtitle')),
    footer: roomFor(frameAlign(frame, 'footer')),
  });
  if (!reserve) return;

  // Where the drawing ends, measured without the canvas background (which
  // spans the whole canvas and would hide any room left below the drawing).
  const backgrounds = Array.from(node.children).filter((c) =>
    isCanvasRect(c, vb)
  );
  const placeholders = backgrounds.map((bg) => {
    const ph = doc.createComment('bg');
    node.replaceChild(ph, bg);
    return ph;
  });
  const measured = measureSvgContent(node.outerHTML);
  placeholders.forEach((ph, i) => node.replaceChild(backgrounds[i]!, ph));
  const vbBottom = vb.y + vb.height;
  const drawnBottom =
    measured.complete && measured.box
      ? Math.min(measured.box.y1, vbBottom)
      : vbBottom;

  // The title row, in root units. The subtitle and footer sit on their own
  // edges (#1838), not wherever the title happens to be.
  const sub = edge(frameAlign(frame, 'subtitle'), edges);
  const foot = edge(frameAlign(frame, 'footer'), edges);
  let subtitleY = vb.y + SUBTITLE_Y_NO_TITLE * scale;
  if (title) {
    const ty = Number(title.getAttribute('y') ?? 0);
    const spans = Array.from(title.querySelectorAll('tspan'));
    const lines = Math.max(1, spans.length);
    // Lines stepped by `dy` sit where their steps say: a chart that draws its
    // title larger than TITLE_FONT_SIZE spaces its lines wider (body, #2421).
    const dys = spans.map((t) => Number(t.getAttribute('dy')));
    const stepped =
      spans.length > 1 &&
      spans.every((t) => t.hasAttribute('dy')) &&
      dys.every(Number.isFinite);
    const baseline =
      ty +
      (stepped
        ? dys.reduce((a, b) => a + b, 0)
        : (lines - 1) * TITLE_LINE_HEIGHT);
    subtitleY = m[3] * baseline + m[5] + (SUBTITLE_LINE_HEIGHT + 2) * scale;
  }

  // Open the subtitle band: everything but the title row and the canvas
  // background moves down.
  const top = reserve.top * scale;
  if (top > 0) {
    const body = doc.createElementNS(SVG_NS, 'g');
    body.setAttribute('class', 'chart-frame-body');
    body.setAttribute('transform', `translate(0,${top})`);
    const keep = new Set<Node>(backgrounds);
    for (const child of Array.from(node.childNodes)) {
      if (keep.has(child)) continue;
      if (child === title) continue;
      if ((child as Element).hasAttribute?.('data-chart-header')) continue;
      body.appendChild(child);
    }
    node.appendChild(body);
    // A title nested in a moved group is moved back up by the same amount.
    const pinned = title
      ? [title, ...Array.from(body.querySelectorAll('[data-chart-header]'))]
      : Array.from(body.querySelectorAll('[data-chart-header]'));
    for (const el of pinned) {
      if (!body.contains(el)) continue;
      // The shift is written in the parent's user space, so divide by its scale.
      const parent = el.parentElement ? ctmOf(el.parentElement, node) : null;
      const sy = parent && parent[3] > 0 ? parent[3] : 1;
      const prev = el.getAttribute('transform');
      el.setAttribute(
        'transform',
        `translate(0,${-top / sy})${prev ? ` ${prev}` : ''}`
      );
    }
  }

  const g = doc.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', 'chart-frame');
  node.appendChild(g);
  const lineH = SUBTITLE_LINE_HEIGHT * scale;
  reserve.subtitleLines.forEach((line, i) => {
    drawLine(
      g,
      line,
      sub.x,
      subtitleY + i * lineH,
      sub.anchor,
      SUBTITLE_FONT_SIZE * scale,
      palette.text
    );
  });

  // The footer under the drawing.
  let newBottom: number;
  const n = reserve.footerLines.length;
  if (n > 0) {
    const first =
      drawnBottom + top + (FOOTER_TOP_GAP + FOOTER_FONT_SIZE) * scale;
    for (const line of reserve.footerLines) {
      drawLine(
        g,
        line,
        foot.x,
        first + (line.dy ?? 0) * scale,
        foot.anchor,
        FOOTER_FONT_SIZE * scale,
        palette.textMuted,
        palette.primary,
        scale
      );
    }
    const footerEnd =
      first +
      footerSpan(reserve.footerLines) * scale +
      FOOTER_BOTTOM_PAD * scale;
    newBottom = Math.max(vbBottom, footerEnd);
  } else {
    // No footer: keep the margin the drawing had below it, up to a pad.
    const margin = Math.min(vbBottom - drawnBottom, FOOTER_BOTTOM_PAD * 2);
    newBottom = Math.max(vbBottom, drawnBottom + top + margin);
  }

  const newHeight = newBottom - vb.y;
  if (newHeight === vb.height) return;
  node.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${newHeight}`);
  for (const bg of backgrounds) {
    if (bg.getAttribute('height') !== '100%')
      bg.setAttribute('height', String(newHeight));
  }
  if ((opts.size ?? 'grow') === 'grow') {
    const h = Number(node.getAttribute('height'));
    if (h > 0)
      node.setAttribute(
        'height',
        String(Math.round((h * newHeight) / vb.height))
      );
  } else if (!node.getAttribute('preserveAspectRatio')) {
    node.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  }
}

/**
 * Shared setup for a single-canvas chart that carries a frame (dot,
 * waterfall): the root svg, the frame's bands reserved out of the canvas so
 * the chart comes back at exactly the size asked for (as `bar` does, §1.15),
 * the root attributes, and the title. `height` is the body height after the
 * reserve; `canvasHeight` is what `applyChartFrame` needs at the end.
 */
export function initFramedChart(
  container: HTMLDivElement,
  palette: PaletteColors,
  exportDims: D3ExportDimensions | undefined,
  frame: ChartFrame | undefined,
  title: string | null | undefined,
  titleLineNumber: number | undefined,
  onClickItem?: (lineNumber: number) => void
): {
  svg: Svg;
  width: number;
  height: number;
  canvasHeight: number;
  reserve: ChartFrameReserve | undefined;
  titleExtra: number;
} | null {
  const init = initD3Chart(container, palette, exportDims);
  if (!init) return null;
  const { svg, width, height: canvasHeight } = init;
  const reserve = reserveChartFrame(frame, width);
  const height = canvasHeight - (reserve ? reserve.top + reserve.bottom : 0);
  svg
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .attr('font-family', FONT_FAMILY)
    .attr('preserveAspectRatio', 'xMidYMin meet');
  const titleExtra = renderChartTitle(
    svg,
    title,
    titleLineNumber,
    width,
    palette.text,
    onClickItem,
    2
  );
  return { svg, width, height, canvasHeight, reserve, titleExtra };
}
