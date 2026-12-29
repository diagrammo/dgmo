// ============================================================
// Hand-built heatmap renderer — SPIKE (Tier 2).
// Matrix of cells, 4-color gradient fill (primary→cyan→yellow→orange), or
// with `scale diverging <mid>` two hues meeting at a neutral mid (#1837).
// Per-cell label tint matching the cell color (ECharts parity). The ramp is
// keyed by a colour bar in the chart's legend (`heatmapLegendGroups`).
// ============================================================

import type { ParsedHeatmap } from '../data-chart-parser';
import type { PaletteColors } from '../palettes';
import { FONT_FAMILY } from '../fonts';
import {
  shapeFill,
  mix,
  hexToHSL,
  hslToHex,
  themeBaseBg,
} from '../palettes/color-utils';
import type { LegendGroupData } from '../utils/legend-types';
import {
  LABEL_BREAK_ESCAPE,
  labelOneLine,
  measureText,
  splitLabelBreaks,
  truncateText,
} from '../utils/text-measure';
import { setLabelText } from '../utils/label-lines';

/** Truncate each `\n`-broken piece of a label; an unchanged label stays as typed. */
function truncatePieces(label: string, font: number, maxW: number): string {
  const pieces = splitLabelBreaks(label);
  const cut = pieces.map((p) => truncateText(p, font, maxW));
  return cut.every((p, i) => p === pieces[i])
    ? label
    : cut.join(LABEL_BREAK_ESCAPE);
}
import type { Svg } from './shared';
import { chartFormatter, spreadIndices, tagDatum } from './shared';
import { measureTabular, tabularText } from '../utils/tabular-figures';
import { TEXT_WIDTH_SAFETY } from '../utils/export-fit';

/** The colour bar's name in the legend. */
const LEGEND_NAME = 'Value';

interface HeatRamp {
  /** The value at each end of the ramp — the data's range, widened to take
   *  in a diverging scale's midpoint. */
  min: number;
  max: number;
  /** Colours along min → max (offset 0–1); the legend draws these. */
  stops: { offset: number; color: string }[];
  colorAt: (v: number) => string;
}

/**
 * The heatmap's colour ramp, shared by the cells and the legend so the two
 * cannot disagree. Default: four hues, primary → cyan → yellow → orange,
 * spread evenly over the data's range. `scale diverging <mid>`: blue below
 * `mid`, red above, through a neutral at `mid`; each side spans its own
 * distance from `mid` (the treemap heat ramp's rule, §16.3). Under
 * `fill-outline` the stops are full intent, so low values stay visible as a
 * border.
 */
function buildHeatRamp(
  chart: ParsedHeatmap,
  palette: PaletteColors,
  isDark: boolean
): HeatRamp | null {
  const rows = chart.heatmapRows ?? [];
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rows)
    for (const v of r.values) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  if (lo > hi) return null;

  const fillMode =
    chart.fillMode === 'outline' || chart.fillMode === 'solid'
      ? ('solid' as const)
      : undefined;
  const fill = (c: string): string =>
    shapeFill(palette, c, isDark, { mode: fillMode });

  let stops: { offset: number; color: string }[];
  const scale = chart.heatmapScale;
  if (scale) {
    lo = Math.min(lo, scale.mid);
    hi = Math.max(hi, scale.mid);
    const at = hi === lo ? 0.5 : (scale.mid - lo) / (hi - lo);
    stops = [
      { offset: 0, color: fill(palette.colors.blue) },
      { offset: at, color: palette.surface },
      { offset: 1, color: fill(palette.colors.red) },
    ];
  } else {
    const hues = [
      palette.primary,
      palette.colors.cyan,
      palette.colors.yellow,
      palette.colors.orange,
    ];
    stops = hues.map((c, i) => ({
      offset: i / (hues.length - 1),
      color: fill(c),
    }));
  }

  const colorAt = (v: number): string => {
    const t = hi === lo ? 0.5 : Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    let i = 0;
    while (i < stops.length - 2 && t >= stops[i + 1]!.offset) i++;
    const a = stops[i]!;
    const b = stops[i + 1]!;
    const span = b.offset - a.offset;
    return mix(b.color, a.color, (span > 0 ? (t - a.offset) / span : 0) * 100);
  };
  return { min: lo, max: hi, stops, colorAt };
}

/**
 * The legend a heatmap draws above its grid: one colour bar keying the ramp,
 * `min ▭ramp▭ max`. Empty for a heatmap with no data; the caller skips it
 * under `no-legend`.
 */
export function heatmapLegendGroups(
  chart: ParsedHeatmap,
  palette: PaletteColors,
  isDark: boolean
): LegendGroupData[] {
  const ramp = buildHeatRamp(chart, palette, isDark);
  if (!ramp) return [];
  return [
    {
      name: LEGEND_NAME,
      entries: [],
      gradient: {
        min: ramp.min,
        max: ramp.max,
        low: ramp.stops[0]!.color,
        high: ramp.stops[ramp.stops.length - 1]!.color,
        stops: ramp.stops,
      },
    },
  ];
}

// Long labels must not size the chart (#1543). The row-label column is capped
// at a share of the canvas width, and a rotated column label at a share of the
// canvas height (and at about 22 characters); longer labels end in `…` and keep
// their full text as a hover title.
const ROW_LABEL_SHARE = 0.35;
const COL_LABEL_MAX_W = 140;
const COL_BAND_SHARE = 0.3;
const COL_ANGLE = (40 * Math.PI) / 180;
const ROW_FONT = 13;
const COL_FONT = 12;
const EDGE_GAP = 4;
// Cell corner radius: the waffle's share of the cell side, capped so the
// large cells of a small grid stay subtly rounded rather than pill-shaped.
const CELL_RADIUS_SHARE = 0.12;
const CELL_RADIUS_MAX = 4;
/** One label line, as a multiple of its font size: the least pitch at which
 *  neighbouring row (or rotated column) names do not touch. */
const LABEL_LINE = 1.25;

/**
 * Which of `n` names to draw when each owns `pitch` px across its axis and a
 * name needs `need` px: all of them when they fit, else every k-th, spread
 * evenly with the first and last kept (spreadIndices). The rest are drawn
 * hidden and shown by a hovered cell (#2445).
 */
function thinNames(n: number, pitch: number, need: number): Set<number> {
  if (pitch >= need || pitch <= 0) return spreadIndices(n, n);
  const stride = Math.ceil(need / pitch);
  return spreadIndices(n, Math.floor((n - 1) / stride) + 1);
}

export function renderHeatmap(
  svg: Svg,
  chart: ParsedHeatmap,
  width: number,
  height: number,
  palette: PaletteColors,
  isDark: boolean,
  textColor: string,
  bgColor: string,
  topInset: number
): void {
  const rows = chart.heatmapRows ?? [];
  if (rows.length === 0) return;
  // The author's `format` / `unit` / `locale` (#1831); under `format compact`
  // every cell prints in one unit (#2036).
  const fmt = chartFormatter(
    chart,
    rows.flatMap((r) => r.values)
  );
  const ncols = Math.max(
    chart.columns?.length ?? 0,
    ...rows.map((r) => r.values.length)
  );
  const nrows = rows.length;
  const cols = chart.columns ?? [];

  // §1.9 fill family: tint (default) / solid / outline. In outline mode cells
  // render hollow (theme base bg fill) and the value's ramp color moves to the
  // cell STROKE — the ramp stops are built at FULL intent ('solid') so low
  // values stay visible (the tint-stop ramp would wash the border out).
  const outline = chart.fillMode === 'outline';
  const baseBg = themeBaseBg(palette, isDark);
  const heatRamp = buildHeatRamp(chart, palette, isDark);
  if (!heatRamp) return;
  const labelTint = (cellColor: string): string => {
    const { h, s } = hexToHSL(cellColor);
    const targetS = Math.min(75, Math.max(s + 25, 50));
    const targetL = isDark ? 72 : 30;
    return hslToHex(h, targetS, targetL);
  };

  const rowLabelMax = width * ROW_LABEL_SHARE;
  const rowShown = rows.map((r) =>
    truncatePieces(r.label, ROW_FONT, rowLabelMax)
  );
  const rowLabelW =
    Math.max(0, ...rowShown.map((t) => measureText(t, ROW_FONT))) + 16;
  const left = 20 + rowLabelW;
  const bottom = 24;

  // Column labels rotate when one is wider than its cell at the default margin.
  const cw0 = (width - left - 24) / ncols;
  const rotate = cols.some((c) => measureText(c, COL_FONT) > cw0 * 0.85);
  const colShown = rotate
    ? cols.map((c) =>
        truncatePieces(
          c,
          COL_FONT,
          Math.min(
            COL_LABEL_MAX_W,
            (height * COL_BAND_SHARE) / Math.sin(COL_ANGLE)
          )
        )
      )
    : cols;
  const colW = colShown.map((c) => measureText(c, COL_FONT));
  const sin = Math.sin(COL_ANGLE);
  const cos = Math.cos(COL_ANGLE);
  // Rotated: the band above the plot holds the tallest label's rise (baseline
  // 8px above the plot, plus the glyphs' ascent turned through the angle), and
  // its top sits 8 under the inset, where an upright label's top does (#2117).
  // The rise is taken at the width the drawing font may reach, not Inter's.
  const band = rotate
    ? Math.max(
        28,
        16 + Math.max(0, ...colW) * TEXT_WIDTH_SAFETY * sin + COL_FONT * cos
      )
    : 28;
  const top = topInset + band;
  // Rotated: widen the right margin until no label's right end passes the
  // canvas. Label i is anchored at the middle of column i, so its anchor moves
  // with the margin: solve left + (i + 0.5) * (P - right) / n + reach <= width - gap.
  let right = 24;
  if (rotate) {
    const P = width - left;
    colW.forEach((w, i) => {
      const reach = w * cos + COL_FONT * 0.25 * sin;
      const need = P - (ncols * (P - EDGE_GAP - reach)) / (i + 0.5);
      right = Math.max(right, need);
    });
  }
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const cw = plotW / ncols;
  const ch = plotH / nrows;
  // Scale value labels to fill the cell: bounded by cell height and by the
  // widest value fitting the cell width (measured at a reference size).
  const REF = 100;
  const maxValueW = Math.max(
    1,
    // Cell values are drawn at 600; the row and column labels around them are
    // not, which is why only this measurement is bold.
    ...rows.flatMap((r) =>
      r.values.map((v) => measureTabular(fmt(v), REF, { bold: true }))
    )
  );
  const cellFont = Math.max(
    11,
    Math.min(ch * 0.55, (cw * 0.7 * REF) / maxValueW)
  );

  // Names never overprint (#2445): rows thinner than a line keep every k-th
  // name; rotated columns closer than a line (measured across the slant) do
  // the same. Flat column names already fit their cells.
  const rowKeep = thinNames(nrows, ch, ROW_FONT * LABEL_LINE);
  const colKeep = rotate
    ? thinNames(cols.length, cw * sin, COL_FONT * LABEL_LINE)
    : spreadIndices(cols.length, cols.length);

  // column labels (rotate if wide) — clickable: pins emphasis to the column
  cols.forEach((c, ci) => {
    const x = left + ci * cw + cw / 2;
    const t = svg
      .append('text')
      .attr('class', 'dgmo-axis-label')
      .attr('data-filter-attr', 'data-col-key')
      .attr('data-filter-value', c)
      .attr('fill', textColor)
      .attr('font-size', COL_FONT)
      .attr('font-family', FONT_FAMILY)
      .call(setLabelText, colShown[ci]!);
    if (colShown[ci] !== c) {
      t.attr('data-full-text', c);
      if (colKeep.has(ci)) t.append('title').text(labelOneLine(c));
    }
    if (!colKeep.has(ci))
      t.attr('visibility', 'hidden').attr('data-thinned', '');
    if (rotate) {
      t.attr('transform', `translate(${x},${top - 8}) rotate(-40)`).attr(
        'text-anchor',
        'start'
      );
    } else {
      t.attr('x', x)
        .attr('y', top - 8)
        .attr('text-anchor', 'middle');
    }
  });

  const cellRadius = Math.min(
    Math.min(cw, ch) * CELL_RADIUS_SHARE,
    CELL_RADIUS_MAX
  );
  rows.forEach((row, ri) => {
    // row label — hover/click emphasizes the row
    const rowLabel = svg
      .append('text')
      .attr('class', 'dgmo-axis-label')
      .attr('data-filter-attr', 'data-row-key')
      .attr('data-filter-value', row.label)
      .attr('x', left - 10)
      .attr('y', top + ri * ch + ch / 2 + 4)
      .attr('text-anchor', 'end')
      .attr('fill', textColor)
      .attr('font-size', ROW_FONT)
      .attr('font-family', FONT_FAMILY)
      .call(setLabelText, rowShown[ri]!);
    if (rowShown[ri] !== row.label) {
      rowLabel.attr('data-full-text', row.label);
      if (rowKeep.has(ri))
        rowLabel.append('title').text(labelOneLine(row.label));
    }
    if (!rowKeep.has(ri))
      rowLabel.attr('visibility', 'hidden').attr('data-thinned', '');

    row.values.forEach((v, ci) => {
      const ramp = heatRamp.colorAt(v);
      // Outline: hollow cell, ramp on the border. Otherwise the ramp IS the fill.
      const cell = outline ? baseBg : ramp;
      const colLabel = cols[ci] ?? `Col ${ci + 1}`;
      // Per-cell emph key: hovering a cell emphasizes ONLY that cell (rect +
      // its value label), and marks its row and column names (interactions.ts,
      // #2445). Row/column emphasis comes from the axis labels via
      // data-row-key / data-col-key.
      const cellKey = `${row.label} · ${colLabel}`;
      const r = svg
        .append('rect')
        .attr('x', left + ci * cw)
        .attr('y', top + ri * ch)
        .attr('width', cw)
        .attr('height', ch)
        .attr('rx', cellRadius)
        .attr('fill', cell)
        .attr('stroke', outline ? ramp : bgColor)
        .attr('stroke-width', outline ? 1.5 : 2)
        .attr('data-row-key', row.label)
        .attr('data-col-key', colLabel);
      tagDatum(r, {
        line: row.lineNumber,
        key: cellKey,
        name: cellKey,
        value: fmt(v),
        color: ramp,
      });
      if (!chart.noValue) {
        const label = svg
          .append('text')
          .attr('x', left + ci * cw + cw / 2)
          .attr('y', top + ri * ch + ch / 2 + cellFont / 3)
          .attr('text-anchor', 'middle')
          .attr('fill', labelTint(ramp))
          .attr('font-size', cellFont)
          .attr('font-weight', 'bold')
          .attr('font-family', FONT_FAMILY)
          .call(tabularText(fmt(v), cellFont, { bold: true }));
        tagDatum(label, {
          line: row.lineNumber,
          key: cellKey,
          name: cellKey,
          value: fmt(v),
          color: ramp,
        });
        label.attr('data-row-key', row.label).attr('data-col-key', colLabel);
      }
    });
  });
}
