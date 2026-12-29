// ============================================================
// Shared helpers for the hand-built (D3) data-chart renderers — SPIKE.
//
// These renderers replace the ECharts path for the Tier-1 data-chart types
// (bar / line / pie families). They draw directly into a d3-selection SVG using
// d3-scale + d3-shape — both already first-class dependencies — and reuse the
// same export-container lifecycle, legend, and tint helpers as the rest of the
// repo so the output matches the ECharts path's house style.
// ============================================================

import {
  makeNumberFormatter,
  type NumberFormatSpec,
} from '../utils/number-format';
import type * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import {
  measureText,
  splitLabelBreaks,
  truncateText,
} from '../utils/text-measure';
import { fitLabel } from '../utils/fit-label';
import { FULL_TEXT_ATTR, isCutShort } from '../utils/full-text';
import { measureTabular, setTabularText } from '../utils/tabular-figures';
import type { ParsedChart } from '../chart';
import type { PaletteColors } from '../palettes';
import { getSimpleChartLegendGroups } from '../data-chart-parser';
import { EMPHASIS_DIM_OPACITY, storyLegend } from '../utils/emphasis';
import { renderLegendSvgInMode } from '../utils/legend-svg';
import type { LegendGroupData } from '../utils/legend-types';
import { drawnTitleExtraHeight, renderChartTitle } from '../utils/d3-helpers';
import { layoutInlineHeader } from '../utils/inline-header';
import { frameAlign, type ChartFrame } from '../utils/chart-frame-parse';
import {
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
  TITLE_OFFSET,
  FRAME_BODY_TOP,
  LEGEND_BODY_GAP,
} from '../utils/title-constants';

export type Svg = d3Selection.Selection<
  SVGSVGElement,
  unknown,
  null,
  undefined
>;

/** Cartesian plot margins. Top is set by reserveHeader (title + legend). */
export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const AXIS_LABEL_FONT = 13;
export const TICK_FONT = 12;
export const VALUE_FONT = 12;

/**
 * Ink a y-axis tick label puts above its tick: the label's baseline sits 4
 * under the tick and the text stands one em tall.
 */
export const TICK_INK_ABOVE = TICK_FONT - 4;

/**
 * The plot top that keeps outlying ink on the body band (#2111). `band` is
 * where the drawing must start; `bottom` is the plot's bottom edge. Each item
 * is ink standing `above` px over a value drawn at fraction `f` (0 = plot top)
 * of the plot's height: a top tick label, a value label over a bar. Solves
 * `T + f·(bottom − T) − above ≥ band` for the plot top `T`.
 */
export function bandSafeTop(
  band: number,
  bottom: number,
  items: ReadonlyArray<readonly [f: number, above: number]>
): number {
  let top = band;
  for (const [f, above] of items)
    if (f < 1 && above > 0)
      top = Math.max(top, (band + above - f * bottom) / (1 - f));
  return top;
}

/** Fraction from the plot top of the highest tick on a [0,1]-ranged axis. */
export function topTickFraction(
  axis: (v: number) => number,
  ticks: readonly number[]
): number {
  let f = 1;
  for (const t of ticks) f = Math.min(f, 1 - axis(t));
  return Math.max(0, f);
}

/**
 * The number formatter for one chart (#1831): the author's `format`, `unit`
 * and `locale`, or `fmtNum` when none is set. `basis` is the axis's ticks (or
 * the chart's values when it has no axis): under `format compact` every
 * number then shares one unit and one decimal count (#2036).
 */
export function chartFormatter(
  chart: {
    numberFormat?: NumberFormatSpec | undefined;
  },
  basis?: readonly number[]
): (n: number) => string {
  return makeNumberFormatter(chart.numberFormat, fmtNum, basis);
}

/** Format a numeric tick/value: trim trailing zeros, keep it compact. */
export function fmtNum(n: number): string {
  if (!isFinite(n)) return '';
  if (Math.abs(n) >= 1000) return n.toLocaleString('en-US');
  return String(Math.round(n * 100) / 100);
}

/**
 * The title text a caller wants the legend renderer to own so it can attempt a
 * one-line header (title left, legend right) per §1.9 `legend-inline`. When this
 * is passed, the DISPATCHER must NOT also render a centered title — the legend
 * path renders the title itself (left-aligned inline, or centered on fallback).
 */
/**
 * Chart roots drawn for the app's live preview. Every other data-chart render
 * is static — the CLI, an export, an embed — and its legend is the plain key
 * (#1826), never the preview's capsule. Keyed on the root node, so no render
 * can leak its mode into another.
 */
const PREVIEW_LEGEND_ROOTS = new WeakSet<Element>();

/** Mark `svg` as a live preview, so its series legend draws the capsule. */
export function markPreviewLegend(svg: Svg): void {
  const node = svg.node();
  if (node) PREVIEW_LEGEND_ROOTS.add(node);
}

function legendModeOf(svg: Svg): 'preview' | 'export' {
  const node = svg.node();
  return node && PREVIEW_LEGEND_ROOTS.has(node) ? 'preview' : 'export';
}

export interface InlineTitleInfo {
  title: string;
  titleLineNumber?: number;
  textColor: string;
}

/**
 * Attempt a one-line header: left-aligned title, series legend flushed right,
 * vertically centered on the title. Returns the plot top-inset on success, or
 * `null` when the legend cannot fit on a single row beside the title (the caller
 * then renders the normal stacked header). The fit decision + geometry come from
 * the shared `layoutInlineHeader`; this only renders. §1.9 `legend-inline`, #50.
 */
function renderInlineHeader(
  svg: Svg,
  groups: LegendGroupData[],
  palette: PaletteColors,
  isDark: boolean,
  width: number,
  info: InlineTitleInfo
): number | null {
  // Probe the legend left-origin at full width to read its natural extent (it
  // won't wrap at full width, so height stays one row unless genuinely huge).
  const {
    svg: legendSvg,
    height: legendH,
    width: legendW,
  } = renderLegendSvgInMode(
    groups,
    {
      palette,
      isDark,
      containerWidth: width,
      activeGroup: groups[0]!.name,
      className: 'chart-legend',
      align: 'left',
    },
    legendModeOf(svg)
  );
  if (!legendSvg) return null;

  const geom = layoutInlineHeader({
    requested: true,
    title: info.title,
    hasLegend: true,
    legendWidth: legendW,
    legendHeight: legendH,
    containerWidth: width,
    titleBandHeight: TITLE_OFFSET,
    legendReserve: 0,
    titleBaselineY: TITLE_Y,
    titleFontSize: TITLE_FONT_SIZE,
  });
  if (!geom.inline) return null;

  const titleEl = svg
    .append('text')
    .attr('class', 'chart-title')
    .attr('x', geom.titleX)
    .attr('y', TITLE_Y)
    .attr('fill', info.textColor)
    .attr('font-size', TITLE_FONT_SIZE)
    .attr('font-weight', TITLE_FONT_WEIGHT)
    .text(info.title);
  if (info.titleLineNumber) {
    titleEl.attr('data-line-number', info.titleLineNumber);
  }

  const node = svg.node();
  if (node) {
    node.insertAdjacentHTML(
      'beforeend',
      // `data-chart-header`: this row stays put when a chart frame moves the
      // plot down under a subtitle (#1827, `applyChartFrame`).
      `<g data-chart-header="" transform="translate(${geom.legendX},${geom.legendY})">${legendSvg}</g>`
    );
  }
  // Single header row: plot begins just below the title band.
  return TITLE_OFFSET + 12;
}

/**
 * Render the standard top-center legend (capsule + pills) for a multi-series
 * chart, mirroring the ECharts path exactly: same `getSimpleChartLegendGroups`
 * input and same `<g transform="translate(0,legendY)">` injection. Returns the
 * y-coordinate where plot content may begin (below title + legend).
 *
 * When `inlineTitle` is supplied the header first tries the one-line layout
 * (§1.9 `legend-inline`); the caller must not have rendered a centered title.
 */
export function reserveHeader(
  svg: Svg,
  chart: ParsedChart,
  colors: string[],
  palette: PaletteColors,
  isDark: boolean,
  hasTitle: boolean,
  width: number,
  inlineTitle?: InlineTitleInfo
): number {
  return injectLegendGroups(
    svg,
    // `no-legend` (#48) → pass no groups; injectLegendGroups then returns the
    // title-only top inset, so the legend band collapses rather than blanking.
    chart.noLegend
      ? []
      : storyLegend(
          getSimpleChartLegendGroups(chart, colors),
          chart.emphasis,
          palette,
          isDark
        ),
    palette,
    isDark,
    hasTitle,
    width,
    inlineTitle,
    chart.frame
  );
}

/**
 * Inject a top-center capsule legend from pre-built groups (mirrors the
 * ECharts path's `<g transform="translate(0,legendY)">` placement) and return
 * the y where plot content may begin. Empty groups → just clear the title.
 *
 * `inlineTitle` (§1.9 `legend-inline`) makes this function OWN the title: it
 * tries the one-line header first, and on fallback (or empty groups) renders the
 * centered title itself. Omit it for the historic stacked behavior, where the
 * caller renders the title separately.
 */
export function injectLegendGroups(
  svg: Svg,
  groups: LegendGroupData[],
  palette: PaletteColors,
  isDark: boolean,
  hasTitle: boolean,
  width: number,
  inlineTitle?: InlineTitleInfo,
  frame?: ChartFrame
): number {
  if (inlineTitle && groups.length > 0) {
    const inset = renderInlineHeader(
      svg,
      groups,
      palette,
      isDark,
      width,
      inlineTitle
    );
    if (inset !== null) return inset;
    // Doesn't fit inline → fall through to the stacked header. The dispatcher
    // skipped the centered title on our behalf, so render it here.
  }
  if (inlineTitle) {
    renderChartTitle(
      svg,
      inlineTitle.title,
      inlineTitle.titleLineNumber,
      width,
      inlineTitle.textColor,
      undefined,
      2
    );
  }

  // The title is drawn by now, by the dispatcher or just above; reserve what it
  // took, so a wrapped title pushes the legend down (#1718).
  const titleH = hasTitle ? 40 + drawnTitleExtraHeight(svg) : 0;
  if (groups.length === 0)
    return hasTitle ? titleH + FRAME_BODY_TOP - TITLE_OFFSET - 8 : 24;

  const legendY = 8 + titleH;
  const { svg: legendSvg, height: legendH } = renderLegendSvgInMode(
    groups,
    {
      palette,
      isDark,
      containerWidth: width,
      activeGroup: groups[0]!.name,
      className: 'chart-legend',
      rowAlign: frameAlign(frame, 'legend'),
      keyStyle: frame?.legendStyle,
    },
    legendModeOf(svg)
  );
  const node = svg.node();
  if (node && legendSvg) {
    node.insertAdjacentHTML(
      'beforeend',
      `<g transform="translate(0,${legendY})">${legendSvg}</g>`
    );
  }
  // Every caller adds its own 8 on top of this.
  return legendY + legendH + LEGEND_BODY_GAP - 8;
}

/**
 * Compute a left margin that fits both the rotated y-axis title (when present)
 * and the widest left-edge label (value ticks for vertical charts, category
 * names for horizontal bars). Fixes axis-title / tick-label collisions.
 * Pass `tabular` when the labels are number ticks drawn by `setTabularText`.
 */
export function computeLeftMargin(
  yLabel: string | undefined,
  leftLabels: string[],
  opts: { tabular?: boolean } = {}
): number {
  const pad = 16;
  const titleBand = yLabel ? 22 : 0;
  const measure = opts.tabular ? measureTabular : measureText;
  const labelW = leftLabels.length
    ? Math.max(...leftLabels.map((t) => measure(t, TICK_FONT)))
    : 0;
  return Math.max(56, pad + titleBand + labelW + 14);
}

/** Gap from the bottom margin's foot up to the x-axis title's baseline. */
const X_TITLE_FOOT = 18;

/**
 * Baseline of the x-axis title: near the foot of the bottom margin, which the
 * chart sized to hold the tick labels AND the title. A fixed 46px under the
 * plot put the title on rotated labels, which drop further (#2320).
 */
export function xAxisTitleY(plotBottom: number, marginBottom: number): number {
  return plotBottom + marginBottom - X_TITLE_FOOT;
}

/** Most lines an x-axis title takes before it ends in `…` (#2464). */
const X_TITLE_MAX_LINES = 2;
/** Line pitch of an x-axis title that breaks onto two lines. */
export const X_TITLE_LINE = 15;

/**
 * The lines an x-axis title draws in `maxWidth` px: one when it fits, else
 * wrapped to X_TITLE_MAX_LINES, the last cut with `…`. A chart calls this
 * first to grow its bottom margin by X_TITLE_LINE per extra line.
 */
export function xAxisTitleLines(
  label: string | undefined,
  maxWidth: number
): { lines: string[]; truncated: boolean } {
  if (!label) return { lines: [], truncated: false };
  return fitLabel(label, AXIS_LABEL_FONT, maxWidth, X_TITLE_MAX_LINES, {
    bold: true,
  });
}

/** Draw a centered axis title below the x-axis. With `maxWidth` (the plot's
 *  width) a long title wraps under the first line, then ends in `…`, and
 *  keeps its full text in FULL_TEXT_ATTR (#2464). */
export function drawXAxisTitle(
  svg: Svg,
  label: string | undefined,
  cx: number,
  y: number,
  textColor: string,
  maxWidth?: number
): void {
  if (!label) return;
  const t = svg
    .append('text')
    .attr('x', cx)
    .attr('y', y)
    .attr('text-anchor', 'middle')
    .attr('fill', textColor)
    .attr('font-size', AXIS_LABEL_FONT)
    .attr('font-family', FONT_FAMILY)
    .attr('font-weight', 'bold');
  if (maxWidth === undefined) {
    t.text(label);
    return;
  }
  const { lines, truncated } = xAxisTitleLines(label, maxWidth);
  if (lines.length === 1) t.text(lines[0]!);
  else
    lines.forEach((l, i) =>
      t
        .append('tspan')
        .attr('x', cx)
        .attr('dy', i === 0 ? 0 : X_TITLE_LINE)
        .text(l)
    );
  if (truncated) t.attr(FULL_TEXT_ATTR, label);
}

/** Line pitch of a y-axis title that breaks onto two lines. */
const Y_TITLE_LINE = 15;

/** Split a title at the word break that best balances two lines. */
function twoLineTitle(label: string): string[] {
  const words = label.split(/\s+/).filter(Boolean);
  if (words.length < 2) return [label];
  let best: string[] = [label];
  let bestW = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const w = Math.max(
      measureText(a, AXIS_LABEL_FONT, { bold: true }),
      measureText(b, AXIS_LABEL_FONT, { bold: true })
    );
    if (w < bestW) {
      bestW = w;
      best = [a, b];
    }
  }
  return best;
}

/** Draw a rotated axis title to the left of the y-axis. */
export function drawYAxisTitle(
  svg: Svg,
  label: string | undefined,
  top: number,
  height: number,
  x: number,
  textColor: string,
  /** The highest its ink may reach: the plot's top unless the chart says. */
  inkTop = top
): SVGTextElement | null {
  if (!label) return null;
  // Centred on the plot, and no taller than the room from the band to the
  // plot's foot mirrored about that centre (#2117): a longer title ran into
  // the legend gap. One that does not fit breaks onto a second line before it
  // ends in `…` (#2320); either way it keeps its full text as a hover title,
  // as long category names do (#1543).
  const room = height + 2 * Math.max(0, top - inkTop);
  const oneLine = truncateText(label, AXIS_LABEL_FONT, room, { bold: true });
  const lines =
    oneLine === label
      ? [label]
      : twoLineTitle(label).map((l) =>
          truncateText(l, AXIS_LABEL_FONT, room, { bold: true })
        );
  const shown = lines.join(' ');
  const t = svg
    .append('text')
    .attr('transform', `translate(${x},${top + height / 2}) rotate(-90)`)
    .attr('text-anchor', 'middle')
    .attr('fill', textColor)
    .attr('font-size', AXIS_LABEL_FONT)
    .attr('font-family', FONT_FAMILY)
    .attr('font-weight', 'bold');
  if (lines.length === 1) t.text(lines[0]!);
  else
    lines.forEach((l, i) =>
      t
        .append('tspan')
        .attr('x', 0)
        .attr('dy', i === 0 ? -Y_TITLE_LINE / 2 : Y_TITLE_LINE)
        .text(l)
    );
  if (shown !== label) t.append('title').text(label);
  return t.node();
}

/**
 * Tag a rendered datum element with the shared interaction convention so the
 * framework-agnostic adapter (interactions.ts) and the app's generic
 * data-line-number path can drive it: click-to-source, hover-emphasis/dim,
 * and tooltip content — all from these attributes, no per-type wiring.
 */
export function tagDatum<E extends Element>(
  sel: d3Selection.Selection<E, unknown, null, undefined>,
  o: {
    line?: number;
    key?: string;
    name?: string;
    value?: string | number;
    color?: string;
    seriesName?: string | undefined;
  }
): d3Selection.Selection<E, unknown, null, undefined> {
  const cls = (sel.attr('class') ?? '').split(/\s+/).filter(Boolean);
  if (!cls.includes('dgmo-datum')) cls.push('dgmo-datum');
  sel.attr('class', cls.join(' '));
  if (o.line != null) sel.attr('data-line-number', o.line);
  if (o.key != null) sel.attr('data-emph-key', o.key);
  if (o.name != null) sel.attr('data-name', o.name);
  if (o.value != null) sel.attr('data-value', String(o.value));
  if (o.color != null) sel.attr('data-color', o.color);
  // Legend-hover emphasis (interactions.ts) dims non-matching datums by
  // data-series-name; multi-series bars set it so the series legend can drive it.
  if (o.seriesName != null) sel.attr('data-series-name', o.seriesName);
  return sel;
}

/** Draw a value label (data point / bar) in the given color. Returns the
 *  label so a caller can recede it (§1.11 emphasis). */
export function drawValueLabel(
  svg: Svg,
  text: string,
  x: number,
  y: number,
  color: string,
  anchor: 'middle' | 'start' | 'end' = 'middle'
): d3Selection.Selection<SVGTextElement, unknown, null, undefined> {
  return svg
    .append('text')
    .attr('x', x)
    .attr('y', y)
    .attr('text-anchor', anchor)
    .attr('fill', color)
    .attr('font-size', VALUE_FONT)
    .attr('font-family', FONT_FAMILY)
    .call((t) => setTabularText(t, text, VALUE_FONT));
}

// ============================================================
// Category-axis label fitting
//
// The cartesian category axis used to draw one label per datum unconditionally,
// so thirty daily dates landed on top of each other in a grey smear. Every other
// crowded-label site in the library measures first and then resolves the
// crowding — heatmap columns rotate (charts-d3/heatmap.ts), the countdown month
// grid divides available width by a target per item, and computeTimeTicks walks
// a decimation ladder. This is that treatment for bar and line, in one place so
// the two cannot drift.
//
// The ladder, in order:
//   1. Everything fits flat        → draw them all, flat.
//   2. A stride of 2 clears it     → drop every other one, stay flat. Cheaper to
//                                    read than rotation, and half the labels is
//                                    still a legible axis.
//   3. Otherwise                   → rotate. Rotation buys far more room than
//                                    thinning (a label needs its line height
//                                    rather than its width per slot), so it is
//                                    preferred over dropping two labels in three.
//   4. Rotated and still crowded   → thin the rotated labels too.
//
// Whatever the rung, the surviving labels are spread evenly across the axis with
// the first and last always among them — see spreadIndices, and the collision
// that rule exists to prevent.
//
// No directive controls any of this. There is no label-thinning option anywhere
// in the language, and adding one here would be the first of its kind.
// ============================================================

/** Rotation applied when labels cannot fit flat — matches heatmap's column labels. */
export const LABEL_ROTATE_DEG = 40;
/**
 * The most categories an axis may have and never drop a label. A short axis
 * names things a reader has to tell apart — six services thinned to every other
 * name left three bars unnamed (#1473) — so where its labels do not fit flat it
 * rotates them, all of them. Longer axes (dates, many points) still thin by 2
 * before rotating, and thin the rotated labels when rotation is not enough.
 */
export const NEVER_THIN_MAX = 12;
/** Clear space between two adjacent flat labels before they read as touching. */
const LABEL_GAP = 8;
/** A rotated label occupies its line height along the axis, not its width. */
const LABEL_LINE_HEIGHT = 1.25;
/** Room below the axis a rotated label region adds to the labels' drop. */
export const ROTATED_LABEL_PAD = 12;
/** Joins the lines of a wrapped category label in `planLabelsFitLeft`'s `shown`. */
export const LABEL_BREAK = '\n';

/** A category name with the author's `\n` breaks (#3504) joined by LABEL_BREAK. */
export function categoryLabelLines(label: string): string {
  return splitLabelBreaks(label).join(LABEL_BREAK);
}
/**
 * Long category names must not size the chart (#1422, #2450). Rotated names
 * below a vertical axis take at most this share of the drawing's height…
 */
export const LABEL_REGION_SHARE = 0.35;
/** …and give way while the plot would be under this share of it. */
export const PLOT_MIN_SHARE = 0.6;
/**
 * The most height rotated category names may take below a vertical axis:
 * `top` is the plot's top edge, `xTitleBand` the room under the names.
 */
export function rotatedLabelCap(
  height: number,
  top: number,
  xTitleBand: number
): number {
  return Math.floor(
    Math.min(
      height * LABEL_REGION_SHARE,
      height * (1 - PLOT_MIN_SHARE) - top - xTitleBand
    )
  );
}
/**
 * Fewest px between two kept labels on a rotated ORDERED axis (dates, times,
 * numbers). Rotation only needs a line height per label, which keeps thirty
 * labels on a 900px axis; that is a fan, not a scale, and a reader needs about
 * a dozen. Ordered labels thin to this spacing because a dropped one can be
 * read off its neighbours. Plain names keep the collision-only rule (#2212).
 */
export const ORDERED_LABEL_MIN_SPACING = 60;
const MONTH_DAY_WORDS =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b\.?/gi;
/**
 * True when every label is a date, a time or a number: it has a digit and
 * nothing but month or weekday words, digits, separators and am/pm/Q around it.
 */
export function isOrderedLabelSet(labels: string[]): boolean {
  if (labels.length === 0) return false;
  return labels.every((raw) => {
    const t = raw.trim();
    if (!/\d/.test(t)) return false;
    const rest = t
      .replace(MONTH_DAY_WORDS, '')
      .replace(/\b(am|pm|t|z|utc)\b|\bq(?=\d)/gi, '')
      .replace(/[kmb%$€£¥]/gi, '');
    return /^[\d\s:/.,\-–+]*$/.test(rest);
  });
}
/** A capped rotated label keeps at least this much text before its `…`. */
const MIN_CAPPED_LABEL_W = 40;

export interface CategoryLabelPlan {
  /** Draw the labels rotated by LABEL_ROTATE_DEG rather than flat. */
  rotate: boolean;
  /** Nominal spacing between kept labels — the minimum gap `keep` honours. */
  stride: number;
  /** Vertical room the labels need below the axis line, in px. */
  height: number;
  /** Indices of the labels that survive thinning. */
  keep: Set<number>;
}

/**
 * Choose `count` label positions spread evenly across `total` categories, always
 * including the first and the last.
 *
 * Striding from the left and then force-keeping the last is the obvious version
 * and it is wrong: whenever the last index does not happen to land on the
 * stride, the forced label sits one slot from its neighbour and the two
 * collide — which is exactly what a fourteen-point chart at stride 2 did, with
 * the final two dates printed on top of each other. Anchoring at both ends
 * instead keeps every gap at or above the stride.
 */
export function spreadIndices(total: number, count: number): Set<number> {
  if (total <= 0) return new Set();
  if (total === 1 || count <= 1) return new Set([0]);
  const n = Math.min(count, total);
  const keep = new Set<number>();
  for (let k = 0; k < n; k++) {
    keep.add(Math.round((k * (total - 1)) / (n - 1)));
  }
  return keep;
}

/**
 * Decide how a horizontal category axis should draw its labels so they do not
 * overlap. `slot` is the horizontal space one category owns (band width, or the
 * gap between adjacent points).
 */
export function planCategoryLabels(
  labels: string[],
  slot: number,
  font: number = TICK_FONT
): CategoryLabelPlan {
  const n = labels.length;
  if (n === 0) {
    return { rotate: false, stride: 1, height: 18, keep: new Set() };
  }

  // A label may be wrapped: its lines are joined with LABEL_BREAK.
  const split = labels.map((t) => categoryLabelLines(t).split(LABEL_BREAK));
  const lineCount = Math.max(...split.map((ls) => ls.length));
  const lineH = font * LABEL_LINE_HEIGHT;
  const widest = Math.max(...split.flat().map((t) => measureText(t, font)));
  const flatNeeds = widest + LABEL_GAP;
  const flatHeight = Math.round(lineH * lineCount) + 6;
  const all = (stride: number): Set<number> =>
    // How many labels fit at this spacing, both ends included.
    spreadIndices(n, Math.floor((n - 1) / stride) + 1);

  // 1. Everything fits flat.
  if (slot <= 0 || flatNeeds <= slot) {
    return {
      rotate: false,
      stride: 1,
      height: flatHeight,
      keep: spreadIndices(n, n),
    };
  }

  // 2. A stride of 2 is cheaper to read than rotating the whole axis — on a
  //    long axis only. A short one rotates rather than drop a name.
  const flatStride = Math.ceil(flatNeeds / slot);
  if (flatStride <= 2 && n > NEVER_THIN_MAX) {
    return { rotate: false, stride: 2, height: flatHeight, keep: all(2) };
  }

  // 3/4. Rotate, thinning further only if rotation alone is not enough — and
  //      never on a short axis.
  const rad = (LABEL_ROTATE_DEG * Math.PI) / 180;
  const rotNeeds = (lineH * lineCount) / Math.sin(rad);
  const minSpacing =
    isOrderedLabelSet(labels) && slot > 0
      ? Math.max(rotNeeds, ORDERED_LABEL_MIN_SPACING)
      : rotNeeds;
  const stride =
    n <= NEVER_THIN_MAX ? 1 : Math.max(1, Math.ceil(minSpacing / slot));
  return {
    rotate: true,
    stride,
    height: Math.round(rotatedDrop(split, font)) + ROTATED_LABEL_PAD,
    keep: all(stride),
  };
}

/**
 * How far below its anchor a rotated label reaches. Line k of a wrapped label
 * sits k line heights further along the rotated frame's y, which the rotation
 * turns into a step down and to the right.
 */
function rotatedDrop(split: string[][], font: number): number {
  const rad = (LABEL_ROTATE_DEG * Math.PI) / 180;
  const lineH = font * LABEL_LINE_HEIGHT;
  let drop = 0;
  for (const lines of split)
    lines.forEach((t, k) => {
      drop = Math.max(
        drop,
        measureText(t, font) * Math.sin(rad) + k * lineH * Math.cos(rad)
      );
    });
  return drop;
}

/**
 * How far the first rotated label reaches left of its anchor (the first
 * category's centre): the text runs down-left at LABEL_ROTATE_DEG, plus the
 * glyph height's share. Zero when the plan does not rotate.
 */
function rotatedLeftReach(
  first: string | undefined,
  plan: CategoryLabelPlan,
  font: number
): number {
  if (!plan.rotate || first === undefined) return 0;
  const rad = (LABEL_ROTATE_DEG * Math.PI) / 180;
  const lineH = font * LABEL_LINE_HEIGHT;
  // Later lines step right as they step down, so they reach less far left.
  const reach = Math.max(
    ...categoryLabelLines(first)
      .split(LABEL_BREAK)
      .map(
        (t, k) =>
          measureText(t, font) * Math.cos(rad) - k * lineH * Math.sin(rad)
      )
  );
  return reach + font * 0.8 * Math.sin(rad);
}

/**
 * Plan the category labels AND widen the left margin so a rotated first label
 * stays inside the SVG. Rotated labels hang down-left of their anchor, so the
 * first one can cross the left edge; the margin grows by exactly the shortfall
 * and not at all when the label fits. The plan depends on the plot width, which
 * depends on the margin, so this settles them together.
 *
 * `plotWFor(mLeft)` is the plot width at that margin; `firstOffset(plotW)` is
 * the distance from the plot's left edge to the first category's centre.
 *
 * `maxHeight` caps the rotated label region (#1422): when the longest name
 * would drop further than that, the labels wrap to two lines (flat if every
 * name fits whole, else rotated), and what still does not fit ends in `…`
 * (#2450). `shown` is the text to draw, index for index with `labels`; a
 * wrapped label's lines are joined with LABEL_BREAK.
 */
export function planLabelsFitLeft(
  labels: string[],
  mLeft0: number,
  plotWFor: (mLeft: number) => number,
  slotFor: (plotW: number) => number,
  firstOffset: (plotW: number) => number,
  font: number = TICK_FONT,
  maxHeight: number = Infinity
): {
  mLeft: number;
  plotW: number;
  plan: CategoryLabelPlan;
  shown: string[];
} {
  const EDGE = 4;
  labels = labels.map(categoryLabelLines);
  const settle = (shown: string[]) => {
    let mLeft = mLeft0;
    let plotW = plotWFor(mLeft);
    let plan = planCategoryLabels(shown, slotFor(plotW), font);
    for (let i = 0; i < 6; i++) {
      const reach = rotatedLeftReach(shown[0], plan, font);
      const need = Math.ceil(reach + EDGE - firstOffset(plotW));
      const next = Math.max(mLeft0, need);
      if (next === mLeft) break;
      mLeft = next;
      plotW = plotWFor(mLeft);
      plan = planCategoryLabels(shown, slotFor(plotW), font);
    }
    return { mLeft, plotW, plan, shown };
  };
  const fit = settle(labels);
  if (!fit.plan.rotate || fit.plan.height <= maxHeight) return fit;
  const rad = (LABEL_ROTATE_DEG * Math.PI) / 180;
  const lineH = font * LABEL_LINE_HEIGHT;
  // Over the cap (#2450): wrap to two lines before cutting, flat or rotated,
  // and take whichever keeps the most of the names in the capped band without
  // thinning more of them than one cut line would. Ties go to the earlier
  // candidate; one cut line is the last resort.
  const twoLines = (w: number) =>
    labels.map((t) => fitLabel(t, font, w, 2).lines.join(LABEL_BREAK));
  const maxW = Math.max(
    MIN_CAPPED_LABEL_W,
    Math.floor((maxHeight - ROTATED_LABEL_PAD) / Math.sin(rad))
  );
  const cut = settle(labels.map((t) => truncateText(t, font, maxW)));
  const candidates: (typeof cut)[] = [];
  const flatW = slotFor(plotWFor(mLeft0)) - LABEL_GAP;
  if (flatW >= MIN_CAPPED_LABEL_W) {
    const flat = settle(twoLines(flatW));
    if (!flat.plan.rotate) candidates.push(flat);
  }
  const maxW2 = Math.floor(
    (maxHeight - ROTATED_LABEL_PAD - lineH * Math.cos(rad)) / Math.sin(rad)
  );
  if (maxW2 >= MIN_CAPPED_LABEL_W) {
    const rotated = settle(twoLines(maxW2));
    if (rotated.plan.rotate) candidates.push(rotated);
  }
  candidates.push(cut);
  const kept = (f: typeof cut) =>
    f.shown.reduce(
      (n, t, i) =>
        f.plan.keep.has(i) ? n + t.replace(/[\s…]/g, '').length : n,
      0
    );
  let best = cut;
  let bestKept = -1;
  for (const f of candidates) {
    if (f.plan.height > maxHeight || f.plan.keep.size < cut.plan.keep.size)
      continue;
    const k = kept(f);
    if (k > bestKept) {
      best = f;
      bestKept = k;
    }
  }
  return best;
}

/** True when the label at `i` survives the plan's thinning. */
export function labelSurvives(plan: CategoryLabelPlan, i: number): boolean {
  return plan.keep.has(i);
}

/**
 * Draw a horizontal category axis' labels according to `plan`. `xFor` gives the
 * center of category `i`; `baseline` is the y of the axis line. A wrapped
 * label (lines joined with LABEL_BREAK) draws one tspan a line. A label drawn
 * shorter than its `full` text carries the full text in FULL_TEXT_ATTR.
 */
export function drawCategoryLabels(
  svg: Svg,
  labels: string[],
  plan: CategoryLabelPlan,
  xFor: (i: number) => number,
  baseline: number,
  textColor: string,
  font: number = TICK_FONT,
  full: string[] = labels
): void {
  labels.forEach((label, i) => {
    if (!labelSurvives(plan, i)) return;
    const t = svg
      .append('text')
      .attr('class', 'dgmo-tick')
      .attr('fill', textColor)
      .attr('font-size', font)
      .attr('font-family', FONT_FAMILY);
    const lines = categoryLabelLines(label).split(LABEL_BREAK);
    const whole = full[i];
    // The whole name for hover and screen readers, never an <svg><title>.
    if (whole !== undefined && isCutShort(lines, [whole]))
      t.attr(FULL_TEXT_ATTR, whole);
    const x = plan.rotate ? 0 : xFor(i);
    if (lines.length === 1) t.text(lines[0]!);
    else
      lines.forEach((line, k) =>
        t
          .append('tspan')
          .attr('x', x)
          .attr('dy', k === 0 ? 0 : font * LABEL_LINE_HEIGHT)
          .text(line)
      );
    if (plan.rotate) {
      t.attr(
        'transform',
        `translate(${xFor(i)},${baseline + font}) rotate(-${LABEL_ROTATE_DEG})`
      ).attr('text-anchor', 'end');
    } else {
      t.attr('x', xFor(i))
        .attr('y', baseline + font + 6)
        .attr('text-anchor', 'middle');
    }
  });
}

/** Gap between the plot edge and a cut bar's triangle (#2114). */
export const CUT_MARK_GAP = 3;
/** A cut bar's triangle, from base to tip. */
export const CUT_MARK_LEN = 7;

/**
 * A bar or point cut by a fixed axis end (#2114, #2119): a triangle pointing the way the value
 * went. Past the top or right edge it stands outside the plot; past the bottom
 * or left edge (where the category names are) it stands just inside.
 */
export function cutMark<E extends SVGElement>(
  svg: d3Selection.Selection<E, unknown, null, undefined>,
  mid: number,
  edge: number,
  dir: 1 | -1,
  horiz: boolean,
  color: string,
  line: number,
  dim: boolean
): void {
  const w = CUT_MARK_LEN - 1;
  // Toward higher values: up on a column, right on a horizontal bar. Past
  // the high edge the mark stands outside; past the low edge, inside.
  const up = horiz ? 1 : -1;
  const near = edge + up * CUT_MARK_GAP;
  const far = edge + up * (CUT_MARK_GAP + CUT_MARK_LEN);
  const [base, tip] = dir > 0 ? [near, far] : [far, near];
  const pts = horiz
    ? [
        [base, mid - w],
        [base, mid + w],
        [tip, mid],
      ]
    : [
        [mid - w, base],
        [mid + w, base],
        [mid, tip],
      ];
  const t = svg
    .append('path')
    .attr('class', 'dgmo-cut-mark')
    .attr('d', `M${pts.map((p) => p.join(',')).join('L')}Z`)
    .attr('fill', color)
    .attr('data-line-number', line);
  if (dim) t.attr('opacity', EMPHASIS_DIM_OPACITY);
}
