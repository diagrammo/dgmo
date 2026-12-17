// ============================================================
// Comparison renderer — the options × criteria table (#2819)
// ============================================================
//
// Options run across the top and criteria down the side (`direction-tb`
// swaps them). A cell centres its mark, number (tabular, semibold) or text
// (italic), with its note under it, smaller and muted, three lines at most.
// Gridlines are horizontal only. The highlighted option takes a filled
// column with no label. A ranked number row (`lower-better` /
// `higher-better`) tints each number from bad red to good green; in the
// highlighted column the tint is a chip behind the number, so the column
// fill stays whole. A criteria group is a band in its colour across the
// whole table, with a rail of the same colour down its rows, so the rows
// read as inside it (diagrammo/diagrammo#2875); under `direction-tb` the
// band tops the group's columns and the rail runs along its foot. A verdict preset's marks ramp red to green, end for
// end in a `lower-better` row. The legend sits under the table: a line per
// scale in use, then the active cell-colour group.

import * as d3Selection from 'd3-selection';
import { resolveColor } from '../colors';
import { FONT_FAMILY } from '../fonts';
import type { PaletteColors } from '../palettes';
import { mix, themeBaseBg } from '../palettes/color-utils';
import { growChartFrame } from '../utils/chart-frame';
import { frameAlign } from '../utils/chart-frame-parse';
import { fitLabel, type FittedLabel } from '../utils/fit-label';
import { FULL_TEXT_ATTR } from '../utils/full-text';
import {
  integratedLegendHeight,
  renderIntegratedLegend,
} from '../utils/legend-integration';
import type { LegendGroupData } from '../utils/legend-types';
import { legendSuppressed } from '../utils/parsing';
import { keepUsedTagValues, tagAttrKey } from '../utils/tag-groups';
import { measureText } from '../utils/text-measure';
import {
  FRAME_BODY_TOP,
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import { reflowDescriptionLines } from '../utils/wrapped-desc';
import { renderCollapseBar } from '../utils/card';
import { ScaleContext } from '../utils/scaling';
import { collapsedComparisonGroupsFromSource } from './collapse';
import { drawsVerdictGlyphs } from './scales';
import type {
  ComparisonCell,
  ComparisonCriterion,
  ComparisonMarkSet,
  ComparisonOption,
  ComparisonScale,
  ComparisonScaleValue,
  ParsedComparison,
} from './types';

export interface ComparisonRenderOptions {
  activeTagGroup?: string | null;
  exportMode?: boolean;
  /**
   * Names of the criteria groups drawn folded to their band (#2875). Absent,
   * the source's `collapsed` markers decide; given, it is the whole set — the
   * app seeds it from {@link collapsedComparisonGroupsFromSource} and a click
   * on a band's `data-group-toggle` adds or removes the name.
   */
  collapsedGroups?: ReadonlySet<string>;
}

/**
 * The criteria the table draws once folded groups are taken out: a folded
 * group's run becomes ONE placeholder entry (no name, no cells) that holds its
 * band, and every cell's criterion index is remapped to the shorter list.
 * `hidden` maps each placeholder's index to the number of criteria it hides.
 */
function foldCriteria(
  parsed: ParsedComparison,
  folded: ReadonlySet<string>
): {
  criteria: readonly ComparisonCriterion[];
  options: readonly ComparisonOption[];
  hidden: Map<number, number>;
} {
  const hidden = new Map<number, number>();
  const isFolded = (g: number | undefined) =>
    g !== undefined && folded.has(parsed.groups[g]!.name);
  if (!parsed.criteria.some((c) => isFolded(c.group)))
    return { criteria: parsed.criteria, options: parsed.options, hidden };
  const criteria: ComparisonCriterion[] = [];
  const remap = new Map<number, number>();
  parsed.criteria.forEach((c, k) => {
    if (!isFolded(c.group)) {
      remap.set(k, criteria.length);
      criteria.push(c);
      return;
    }
    const last = criteria.length - 1;
    if (hidden.has(last) && criteria[last]!.group === c.group) {
      hidden.set(last, hidden.get(last)! + 1);
      return;
    }
    hidden.set(criteria.length, 1);
    criteria.push({
      name: '',
      scale: c.scale,
      group: c.group!,
      lineNumber: parsed.groups[c.group!]!.lineNumber,
    });
  });
  const options = parsed.options.map((o) => ({
    ...o,
    cells: o.cells
      .filter((x) => remap.has(x.criterion))
      .map((x) => ({ ...x, criterion: remap.get(x.criterion)! })),
  }));
  return { criteria, options, hidden };
}

type G = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

const PAD = 20;
const FONT = 13;
const LINE_H = Math.round(FONT * 1.3);
const HEADER_FONT = 13;
const HEADER_LINE_H = Math.round(HEADER_FONT * 1.3);
const HEADER_MAX_LINES = 3;
const LABEL_MAX_LINES = 2;
const TEXT_MAX_LINES = 3;
const NOTE_FONT = 11.5;
const NOTE_FONT_SMALL = 11;
const NOTE_MAX_LINES = 3;
const NOTE_GAP = 4;
const CELL_PAD_X = 12;
const CELL_PAD_Y = 10;
const MARK = 18;
const STAR = 12;
const COL_MIN = 92;
const COL_MAX = 200;
const LABEL_MAX = 240;
const GROUP_ROW_H = 28;
/** A group band's name: the RACI phase band's weight, a size under a row's. */
const BAND_FONT = 12;
/** A group band sits this far inside its header row, top and bottom. */
const BAND_INSET = 3;
/** The colour rail down a group's rows, at the table's left edge. */
const RAIL_W = 4;
const LEGEND_GAP = 20;
const LEGEND_FONT = 12;
const LEGEND_LINE_H = 24;
const LEGEND_MARK = 14;
const LEGEND_ITEM_GAP = 14;
const TINT_PCT = 25;
const HIGHLIGHT_PCT = 30;
const CHIP_PAD_X = 6;
/** The dot that carries a cell-colour tag beside content it cannot colour. */
const TAG_DOT_R = 4;
const TAG_DOT_GAP = 6;

/** The width a mark of `set` takes at `size`. */
function markWidth(set: ComparisonMarkSet, size: number): number {
  return set === 'stars' ? 5 * size * (STAR / MARK) + 4 * 2 : size;
}

function starPath(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 === 0 ? r : r * 0.45;
    pts.push(
      `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`
    );
  }
  return `M${pts.join('L')}Z`;
}

/** Draw `mark` of `set`, centred on (cx, cy), `size` px across. */
export function drawComparisonMark(
  parent: G,
  set: ComparisonMarkSet,
  mark: string,
  cx: number,
  cy: number,
  size: number,
  color: string,
  bg: string
): void {
  const g = parent
    .append('g')
    .attr('class', 'comparison-mark')
    .attr('data-mark', `${set}:${mark}`);
  const r = size / 2;
  const sw = Math.max(1.4, size / 9);
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    g
      .append('line')
      .attr('x1', x1)
      .attr('y1', y1)
      .attr('x2', x2)
      .attr('y2', y2)
      .attr('stroke', color)
      .attr('stroke-width', sw * 1.3)
      .attr('stroke-linecap', 'round');
  switch (set) {
    case 'circles': {
      const rr = r - sw / 2;
      const frac =
        { empty: 0, quarter: 0.25, half: 0.5, 'three-quarter': 0.75 }[
          mark as 'empty'
        ] ?? 1;
      g.append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', rr)
        .attr('fill', frac >= 1 ? color : bg)
        .attr('stroke', color)
        .attr('stroke-width', sw);
      if (frac > 0 && frac < 1) {
        const a = -Math.PI / 2 + frac * 2 * Math.PI;
        const x = cx + rr * Math.cos(a);
        const y = cy + rr * Math.sin(a);
        g.append('path')
          .attr(
            'd',
            `M${cx},${cy}L${cx},${cy - rr}A${rr},${rr} 0 ${frac > 0.5 ? 1 : 0} 1 ${x.toFixed(2)},${y.toFixed(2)}Z`
          )
          .attr('fill', color);
      }
      return;
    }
    case 'checks': {
      const k = r * 0.7;
      if (mark === 'cross') {
        line(cx - k, cy - k, cx + k, cy + k);
        line(cx - k, cy + k, cx + k, cy - k);
      } else if (mark === 'tilde') {
        g.append('path')
          .attr(
            'd',
            `M${cx - k},${cy + k * 0.15}C${cx - k * 0.5},${cy - k * 0.7} ${cx},${cy - k * 0.1} ${cx},${cy}S${cx + k * 0.5},${cy + k * 0.7} ${cx + k},${cy - k * 0.15}`
          )
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-width', sw * 1.3)
          .attr('stroke-linecap', 'round');
      } else {
        g.append('path')
          .attr(
            'd',
            `M${cx - k},${cy}L${cx - k * 0.3},${cy + k * 0.7}L${cx + k},${cy - k * 0.75}`
          )
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-width', sw * 1.3)
          .attr('stroke-linecap', 'round')
          .attr('stroke-linejoin', 'round');
      }
      return;
    }
    case 'stars': {
      const n = Number(mark) || 0;
      const sr = (size * (STAR / MARK)) / 2;
      const w = markWidth(set, size);
      for (let k = 0; k < 5; k++) {
        const x = cx - w / 2 + sr + k * (2 * sr + 2);
        g.append('path')
          .attr('d', starPath(x, cy, sr))
          .attr('fill', k < n ? color : 'none')
          .attr('stroke', color)
          .attr('stroke-width', 1)
          .attr('stroke-linejoin', 'round');
      }
      return;
    }
    case 'dots':
      g.append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', r * 0.7)
        .attr('fill', color);
      return;
    case 'numbers':
      g.append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', r - sw / 2)
        .attr('fill', 'none')
        .attr('stroke', color)
        .attr('stroke-width', sw * 0.8);
      g.append('text')
        .attr('x', cx)
        .attr('y', cy)
        .attr('dy', '0.35em')
        .attr('text-anchor', 'middle')
        .attr('font-size', size * 0.62)
        .attr('font-weight', 700)
        .attr('fill', color)
        .text(mark);
      return;
    case 'arrows': {
      const k = r * 0.75;
      const [dx, dy] =
        mark === 'up' ? [0, -1] : mark === 'down' ? [0, 1] : [1, 0];
      const x1 = cx - dx * k;
      const y1 = cy - dy * k;
      const x2 = cx + dx * k;
      const y2 = cy + dy * k;
      line(x1, y1, x2, y2);
      const h = k * 0.6;
      // The head: two strokes back from the tip, at right angles.
      line(x2, y2, x2 - dx * h - dy * h, y2 - dy * h + dx * h);
      line(x2, y2, x2 - dx * h + dy * h, y2 - dy * h - dx * h);
      return;
    }
    case 'signs': {
      const k = r * 0.7;
      if (mark === 'same') {
        line(cx - k, cy - k * 0.35, cx + k, cy - k * 0.35);
        line(cx - k, cy + k * 0.35, cx + k, cy + k * 0.35);
      } else {
        line(cx - k, cy, cx + k, cy);
        if (mark === 'plus') line(cx, cy - k, cx, cy + k);
      }
      return;
    }
  }
}

/** Red (0) through yellow to green (1), from the palette. */
export function comparisonRampColor(t: number, palette: PaletteColors): string {
  const c = palette.colors;
  const u = Math.max(0, Math.min(1, t));
  return u <= 0.5
    ? mix(c.yellow, c.red, u * 200)
    : mix(c.green, c.yellow, (u - 0.5) * 200);
}

/** The colour a scale value's mark draws in. `reversed` (a `lower-better`
 *  row) turns the ramp end for end; a value's own colour never turns. */
export function comparisonValueColor(
  v: ComparisonScaleValue,
  palette: PaletteColors,
  reversed = false
): string {
  if (v.color) return resolveColor(v.color, palette) ?? palette.text;
  if (v.neutral) return palette.colors.gray;
  if (v.ramp !== undefined)
    return comparisonRampColor(reversed ? 1 - v.ramp : v.ramp, palette);
  return palette.text;
}

/** A preset's display name (`harvey` → `Harvey`); a declared name as is. */
function scaleLabel(s: ComparisonScale): string {
  return s.preset ? s.name[0]!.toUpperCase() + s.name.slice(1) : s.name;
}

function noteText(note: readonly string[]): string {
  return reflowDescriptionLines(note)
    .map((b) => b.segments.join(' '))
    .join(' ');
}

interface CellLayout {
  cell: ComparisonCell;
  option: number;
  criterion: number;
  contentH: number;
  text?: FittedLabel;
  note?: { fit: FittedLabel; size: number };
}

export function renderComparison(
  container: HTMLElement,
  parsed: ParsedComparison,
  palette: PaletteColors,
  isDark: boolean,
  options?: ComparisonRenderOptions
): void {
  if (parsed.criteria.length === 0 || parsed.options.length === 0) return;
  const { groups, scales } = parsed;
  const {
    criteria,
    options: opts,
    hidden,
  } = foldCriteria(
    parsed,
    options?.collapsedGroups ?? collapsedComparisonGroupsFromSource(parsed)
  );
  /** A folded band's count: what it hides, in the band's lighter type. */
  const hiddenCount = (k: number) => {
    const n = hidden.get(k) ?? 0;
    return `${n} ${n === 1 ? 'criterion' : 'criteria'}`;
  };
  /** A folded band's whole text, name then count, for sizing its column. */
  const foldedBandText = (k: number) =>
    `${groups[criteria[k]!.group!]!.name}   ${hiddenCount(k)}`;
  const tb = parsed.direction === 'tb';
  const bg = themeBaseBg(palette, isDark);
  const activeTag = options?.activeTagGroup ?? null;
  const activeGroup = activeTag
    ? parsed.tagGroups.find(
        (g) =>
          g.name.toLowerCase() === activeTag.toLowerCase() ||
          tagAttrKey(g.name) === activeTag.toLowerCase()
      )
    : undefined;
  const activeKey = activeGroup ? tagAttrKey(activeGroup.name) : null;
  const showTitle = !!parsed.title && parsed.settings['no-title'] !== 'on';

  // ── Number tints, per ranked row ─────────────────────────
  const tintOf = new Map<ComparisonCell, string>();
  criteria.forEach((c, k) => {
    if (!c.direction) return;
    const cells = opts.flatMap((o) =>
      o.cells.filter((x) => x.criterion === k && x.value.kind === 'number')
    );
    if (cells.length < 2) return;
    const units = new Set(
      cells.map((x) => (x.value.kind === 'number' ? x.value.unit : ''))
    );
    if (units.size > 1) return;
    const vals = cells.map((x) =>
      x.value.kind === 'number' ? x.value.value : 0
    );
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    if (hi === lo) return;
    cells.forEach((x, i) => {
      const p = (vals[i]! - lo) / (hi - lo);
      const good = c.direction === 'lower-better' ? 1 - p : p;
      tintOf.set(x, mix(comparisonRampColor(good, palette), bg, TINT_PCT));
    });
  });

  // ── Measure every cell's natural width ───────────────────
  const cellAt = (o: number, k: number) =>
    opts[o]!.cells.find((c) => c.criterion === k);
  /** The active cell-colour tag on a cell, when it has one. */
  const tagEntry = (c: ComparisonCell) => {
    const v = activeKey ? c.tags[activeKey] : undefined;
    return v ? activeGroup!.entries.find((e) => e.value === v) : undefined;
  };
  /** A mark with no colour of its own takes the tag's colour, and so does a
   *  verdict preset's glyph over its ramp (#2917); anything else (a mark with
   *  a written or status colour, a mark on an author's own ramp, where colour
   *  may be what tells its values apart, a number, text) carries a dot. */
  const scaleValueOf = (c: ComparisonCell) =>
    c.value.kind === 'mark'
      ? scales[criteria[c.criterion]!.scale]!.values.find(
          (s) => s.value === (c.value as { value: string }).value
        )
      : undefined;
  const tagDot = (c: ComparisonCell): boolean => {
    if (!tagEntry(c)) return false;
    if (c.value.kind !== 'mark') return true;
    const sv = scaleValueOf(c);
    if (!sv) return false;
    if (sv.color !== undefined) return true;
    return (
      sv.ramp !== undefined &&
      !drawsVerdictGlyphs(scales[criteria[c.criterion]!.scale]!)
    );
  };
  const naturalW = (c: ComparisonCell | undefined): number => {
    if (!c) return 0;
    return contentW(c) + (tagDot(c) ? 2 * (TAG_DOT_GAP + 2 * TAG_DOT_R) : 0);
  };
  const contentW = (c: ComparisonCell): number => {
    const v = c.value;
    if (v.kind === 'mark')
      return markWidth(scales[criteria[c.criterion]!.scale]!.set, MARK);
    if (v.kind === 'number')
      return measureText(v.raw, FONT, { bold: true }) + 2 * CHIP_PAD_X;
    return measureText(v.text, FONT);
  };
  const clampInner = (w: number) =>
    Math.max(COL_MIN - 2 * CELL_PAD_X, Math.min(COL_MAX - 2 * CELL_PAD_X, w));

  // Columns: options (lr) or criteria (tb).
  const colCount = tb ? criteria.length : opts.length;
  const rowCount = tb ? opts.length : criteria.length;
  const colName = (j: number) => (tb ? criteria[j]!.name : opts[j]!.name);
  const colLine = (j: number) =>
    tb ? criteria[j]!.lineNumber : opts[j]!.lineNumber;
  const rowName = (i: number) => (tb ? opts[i]!.name : criteria[i]!.name);
  const rowLine = (i: number) =>
    tb ? opts[i]!.lineNumber : criteria[i]!.lineNumber;
  const at = (i: number, j: number) => (tb ? cellAt(i, j) : cellAt(j, i));

  const colInner: number[] = [];
  for (let j = 0; j < colCount; j++) {
    let w = measureText(colName(j), HEADER_FONT, { bold: true });
    for (let i = 0; i < rowCount; i++) w = Math.max(w, naturalW(at(i, j)));
    // Under direction-tb a folded group keeps one empty column, as wide as
    // its band's name and hidden count.
    if (tb && hidden.has(j))
      w = measureText(foldedBandText(j), BAND_FONT, { bold: true });
    colInner.push(clampInner(w));
  }
  const colW = colInner.map((w) => w + 2 * CELL_PAD_X);
  // A group's name rides a band across the whole table, so it never
  // widens the label column.
  const labelInner = Math.min(
    LABEL_MAX - 2 * CELL_PAD_X,
    Math.max(
      ...Array.from({ length: rowCount }, (_, i) =>
        measureText(rowName(i), FONT, { bold: true })
      )
    )
  );
  const labelW = labelInner + 2 * CELL_PAD_X;
  const tableW = labelW + colW.reduce((a, b) => a + b, 0);

  const titleWidth = showTitle
    ? measureText(parsed.title, TITLE_FONT_SIZE, { bold: true })
    : 0;
  const naturalWidth = Math.ceil(2 * PAD + Math.max(tableW, titleWidth));
  // Drawn at its own size, never stretched to the pane: the host scales it
  // to fit and centres it, so it stays centred as the pane resizes
  // (diagrammo/diagrammo#2864, #2868).
  const width = naturalWidth;
  const left = PAD;

  // ── Fit headers, labels, cells and notes ─────────────────
  const headers = Array.from({ length: colCount }, (_, j) =>
    fitLabel(colName(j), HEADER_FONT, colInner[j]!, HEADER_MAX_LINES, {
      bold: true,
    })
  );
  const headerH =
    Math.max(...headers.map((h) => h.lines.length)) * HEADER_LINE_H +
    2 * CELL_PAD_Y;
  const labels = Array.from({ length: rowCount }, (_, i) =>
    fitLabel(rowName(i), FONT, labelInner, LABEL_MAX_LINES, { bold: true })
  );

  const layouts: (CellLayout | null)[][] = [];
  for (let i = 0; i < rowCount; i++) {
    const row: (CellLayout | null)[] = [];
    for (let j = 0; j < colCount; j++) {
      const cell = at(i, j);
      if (!cell) {
        row.push(null);
        continue;
      }
      const inner = colInner[j]!;
      const lay: CellLayout = {
        cell,
        option: tb ? i : j,
        criterion: tb ? j : i,
        contentH: MARK,
      };
      if (cell.value.kind === 'number') lay.contentH = LINE_H;
      if (cell.value.kind === 'text') {
        lay.text = fitLabel(cell.value.text, FONT, inner, TEXT_MAX_LINES);
        lay.contentH = lay.text.lines.length * LINE_H;
      }
      if (cell.note.length) {
        const text = noteText(cell.note);
        let fit = fitLabel(text, NOTE_FONT, inner, NOTE_MAX_LINES);
        let size = NOTE_FONT;
        if (fit.truncated) {
          fit = fitLabel(text, NOTE_FONT_SMALL, inner, NOTE_MAX_LINES);
          size = NOTE_FONT_SMALL;
        }
        lay.note = { fit, size };
      }
      row.push(lay);
    }
    layouts.push(row);
  }
  const noteH = (l: CellLayout) =>
    l.note
      ? NOTE_GAP + l.note.fit.lines.length * Math.round(l.note.size * 1.3)
      : 0;
  // Every cell in a row puts its content on one line, the row's band, level
  // with the row's label; notes hang beneath it. Centring each cell's
  // content and note as one block lifted a glyph above its neighbours
  // whenever it carried a note (diagrammo/diagrammo#2870).
  const rowBand = layouts.map((row, i) =>
    Math.max(
      labels[i]!.lines.length * LINE_H,
      MARK,
      ...row.map((l) => (l ? l.contentH : 0))
    )
  );
  // In lr a folded group's placeholder row has no height: only its band shows.
  const rowH = layouts.map((row, i) =>
    !tb && hidden.has(i)
      ? 0
      : rowBand[i]! +
        Math.max(0, ...row.map((l) => (l ? noteH(l) : 0))) +
        2 * CELL_PAD_Y
  );

  // ── Vertical plan ─────────────────────────────────────────
  const top = showTitle ? FRAME_BODY_TOP : PAD;
  const bandH = tb && groups.length > 0 ? GROUP_ROW_H : 0;
  const headerTop = top + bandH;
  const bodyTop = headerTop + headerH;
  /** Each row's top; in lr a group's header row comes before its first criterion. */
  const rowTop: number[] = [];
  /** In lr, each run of criteria in one group: its band's top and its last row's foot. */
  const groupRowTop: { group: number; k: number; y: number; end: number }[] =
    [];
  let y = bodyTop;
  for (let i = 0; i < rowCount; i++) {
    if (!tb) {
      const g = criteria[i]!.group;
      const prev = i > 0 ? criteria[i - 1]!.group : undefined;
      if (g !== undefined && g !== prev) {
        groupRowTop.push({ group: g, k: i, y, end: y });
        y += GROUP_ROW_H;
      }
    }
    rowTop.push(y);
    y += rowH[i]!;
    const run = groupRowTop[groupRowTop.length - 1];
    if (run && criteria[i]!.group === run.group) run.end = y;
  }
  const tableBottom = y;
  const right = left + tableW;
  const colX: number[] = [];
  let x = left + labelW;
  for (const w of colW) {
    colX.push(x);
    x += w;
  }

  // ── Legend plan ───────────────────────────────────────────
  const showLegend = !legendSuppressed(parsed.settings);
  const usedScales: ComparisonScale[] = [];
  for (const c of criteria) {
    const s = scales[c.scale]!;
    if (usedScales.includes(s)) continue;
    const k = criteria.indexOf(c);
    const used = criteria.some(
      (cc, kk) =>
        cc.scale === s.name &&
        opts.some((o) =>
          o.cells.some((x) => x.criterion === kk && x.value.kind === 'mark')
        )
    );
    // A plain preset's glyphs say what they mean (a star, an arrow, a
    // digit), so its legend line would only restate them; a declared
    // scale's words are the author's own and keep theirs
    // (diagrammo/diagrammo#2862, #2866). A verdict preset's ramp colours are
    // not in its words, so they earn a line (#2873); status words ARE colours.
    const explains = legendValues(s).length > 0;
    if (used && k >= 0 && explains) usedScales.push(s);
  }
  const legendLines = showLegend
    ? usedScales.map((s) => layoutScaleLegend(s, tableW))
    : [];
  const scaleLegendH = legendLines.reduce(
    (a, l) => a + l.rows * LEGEND_LINE_H,
    0
  );
  const legendGroups: LegendGroupData[] =
    showLegend && activeGroup
      ? keepUsedTagValues(
          [activeGroup],
          parsed.tagGroups,
          opts.flatMap((o) => o.cells.map((c) => c.tags))
        )
      : [];
  const legendMode = options?.exportMode ? 'export' : 'preview';
  const tagLegendH = legendGroups.length
    ? integratedLegendHeight({
        groups: legendGroups,
        width: tableW,
        mode: legendMode,
        frame: parsed.frame,
        activeGroup: activeGroup!.name,
      })
    : 0;
  const legendTop = tableBottom + LEGEND_GAP;
  const height = Math.ceil(
    legendTop +
      scaleLegendH +
      (tagLegendH ? tagLegendH + (scaleLegendH ? 6 : 0) : 0) +
      PAD -
      (scaleLegendH || tagLegendH ? 0 : LEGEND_GAP)
  );

  // ── SVG ───────────────────────────────────────────────────
  container.innerHTML = '';
  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .attr('font-family', FONT_FAMILY)
    .style('background', palette.bg);
  const containerWidth = container.getBoundingClientRect().width;
  if (containerWidth > 0 && containerWidth < naturalWidth)
    svg.attr('width', '100%').attr('height', null);

  if (showTitle)
    svg
      .append('text')
      .attr('class', 'chart-title')
      .attr('data-line-number', parsed.titleLineNumber ?? 0)
      .attr('x', PAD)
      .attr('y', TITLE_Y)
      .attr('font-size', TITLE_FONT_SIZE)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .attr('fill', palette.text)
      .text(parsed.title);

  const table = svg.append('g').attr('class', 'comparison-table');

  // The highlighted option: a filled column (lr) or row (tb), no label.
  const hl = parsed.highlight;
  if (hl !== undefined) {
    const base =
      (parsed.highlightColor
        ? resolveColor(parsed.highlightColor, palette)
        : null) ?? palette.colors.yellow;
    const fill = mix(base, bg, HIGHLIGHT_PCT);
    const r = table
      .append('rect')
      .attr('class', 'comparison-highlight')
      .attr('data-line-number', opts[hl]!.lineNumber)
      .attr('fill', fill);
    if (tb)
      r.attr('x', left)
        .attr('y', rowTop[hl]!)
        .attr('width', tableW)
        .attr('height', rowH[hl]!);
    else
      r.attr('x', colX[hl]!)
        .attr('y', top)
        .attr('width', colW[hl]!)
        .attr('height', tableBottom - top);
  }

  // ── Rules: top, under the header, between rows, bottom ────
  const rules = table.append('g').attr('class', 'comparison-rules');
  const rule = (ry: number, color: string, w: number) =>
    rules
      .append('line')
      .attr('x1', left)
      .attr('x2', right)
      .attr('y1', ry)
      .attr('y2', ry)
      .attr('stroke', color)
      .attr('stroke-width', w);
  const strong = mix(palette.textMuted, bg, 60);
  const faint = mix(palette.textMuted, bg, 22);
  rule(top, strong, 1);
  rule(bodyTop, strong, 1);
  for (let i = 1; i < rowCount; i++)
    if (tb || !hidden.has(i)) rule(rowTop[i]!, faint, 1);
  for (const gr of groupRowTop) if (gr.y > bodyTop) rule(gr.y, faint, 1);
  rule(tableBottom, strong, 1);

  // ── Group bands ───────────────────────────────────────────
  // A group is a band in its colour, its name on it, the width of the run it
  // heads; in lr a rail of the same colour runs from the band down the
  // group's rows, so containment reads at a glance (#2875, option 1 — the
  // RACI phase band). The band is drawn over the highlight column: the group
  // runs across every option.
  const groupColor = (gi: number) => {
    const grp = groups[gi]!;
    return grp.color
      ? (resolveColor(grp.color, palette) ?? palette.textMuted)
      : palette.textMuted;
  };
  // Fold (#2875, RACI's contract #1741): the band is the toggle, its value the
  // group's name — the name `collapsedGroups` holds. A folded band carries the
  // collapse bar along its foot and the hidden count; an expanded one the
  // bar's hover preview and its rail.
  const band = (
    k: number,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    rail: { x: number; y: number; width: number; height: number }
  ) => {
    const gi = criteria[k]!.group!;
    const folded = hidden.has(k);
    const grp = groups[gi]!;
    const color = groupColor(gi);
    const gg = table
      .append('g')
      .attr('class', 'comparison-group')
      .attr('data-line-number', grp.lineNumber)
      .attr('data-collapsed', folded ? '1' : '0')
      .attr('data-group-toggle', grp.name)
      .attr('aria-expanded', String(!folded))
      .attr('role', 'button')
      .attr('aria-label', grp.name);
    gg.append('rect')
      .attr('class', 'comparison-group-band')
      .attr('x', bx)
      .attr('y', by)
      .attr('width', bw)
      .attr('height', bh)
      .attr('rx', 4)
      .attr('fill', mix(color, bg, TINT_PCT));
    renderCollapseBar(gg, {
      expanded: !folded,
      x: bx,
      y: by,
      width: bw,
      height: bh,
      rx: 4,
      fill: color,
      clipId: `comparison-group-clip-${grp.lineNumber}`,
      prefix: 'comparison',
      scale: ScaleContext.identity(),
    });
    if (!folded)
      gg.append('rect')
        .attr('class', 'comparison-group-rail')
        .attr('x', rail.x)
        .attr('y', rail.y)
        .attr('width', rail.width)
        .attr('height', rail.height)
        .attr('rx', Math.min(rail.width, rail.height) / 2)
        .attr('fill', color);
    const textX = bx + CELL_PAD_X;
    const count = folded ? hiddenCount(k) : '';
    const countW = folded ? measureText(count, BAND_FONT - 1) + 10 : 0;
    const fit = fitLabel(
      grp.name,
      BAND_FONT,
      Math.max(0, bx + bw - textX - CELL_PAD_X / 2 - countW),
      1,
      { bold: true }
    );
    const t = gg
      .append('text')
      .attr('class', 'comparison-group-name')
      .attr('x', textX)
      .attr('y', by + bh / 2)
      .attr('dy', '0.35em')
      .attr('font-size', BAND_FONT)
      .attr('font-weight', 700)
      .attr('fill', palette.text)
      .text(fit.lines[0] ?? '');
    if (fit.truncated) t.attr(FULL_TEXT_ATTR, grp.name);
    if (folded)
      gg.append('text')
        .attr('class', 'comparison-group-count')
        .attr(
          'x',
          textX +
            measureText(fit.lines[0] ?? '', BAND_FONT, { bold: true }) +
            10
        )
        .attr('y', by + bh / 2)
        .attr('dy', '0.35em')
        .attr('font-size', BAND_FONT - 1)
        .attr('fill', palette.textMuted)
        .text(count);
  };
  if (!tb)
    for (const gr of groupRowTop) {
      const by = gr.y + BAND_INSET;
      band(gr.k, left, by, tableW, GROUP_ROW_H - 2 * BAND_INSET, {
        x: left,
        y: by,
        width: RAIL_W,
        height: gr.end - BAND_INSET - by,
      });
    }
  else if (bandH) {
    // A band above each run of criteria in one group; its rail is the
    // band's foot, the edge that meets the group's columns.
    let j = 0;
    while (j < colCount) {
      const g = criteria[j]!.group;
      let end = j;
      while (end + 1 < colCount && criteria[end + 1]!.group === g) end++;
      if (g !== undefined) {
        const bx = colX[j]! + 2;
        const bw = colX[end]! + colW[end]! - 2 - bx;
        const by = top + BAND_INSET;
        const bh = GROUP_ROW_H - 2 * BAND_INSET;
        band(j, bx, by, bw, bh, {
          x: bx,
          y: by + bh - RAIL_W / 2,
          width: bw,
          height: RAIL_W / 2,
        });
      }
      j = end + 1;
    }
  }

  // ── Header: one name per column, bottom-aligned ──────────
  const header = table.append('g').attr('class', 'comparison-header');
  headers.forEach((h, j) => {
    // A folded group's placeholder column has no header: its band names it.
    if (tb && hidden.has(j)) return;
    const cx = colX[j]! + colW[j]! / 2;
    const base = bodyTop - CELL_PAD_Y - 4;
    // A column's header is its hover target: hovering it dims the other
    // columns, as hovering a row dims the other rows (#2863). The clear rect
    // makes the whole header cell hoverable, not only the glyphs of its name.
    const col = header
      .append('g')
      .attr('class', 'comparison-col')
      .attr('data-col', j);
    col
      .append('rect')
      .attr('class', 'comparison-col-hit')
      .attr('x', colX[j]!)
      .attr('y', headerTop)
      .attr('width', colW[j]!)
      .attr('height', headerH)
      .attr('fill', 'transparent');
    const t = col
      .append('text')
      .attr('class', 'comparison-col-name')
      .attr('data-line-number', colLine(j))
      .attr('text-anchor', 'middle')
      .attr('font-size', HEADER_FONT)
      .attr('font-weight', 700)
      .attr('fill', palette.text);
    if (h.truncated) t.attr(FULL_TEXT_ATTR, colName(j));
    h.lines.forEach((l, k) =>
      t
        .append('tspan')
        .attr('x', cx)
        .attr('y', base - (h.lines.length - 1 - k) * HEADER_LINE_H)
        .text(l)
    );
  });

  // ── Body rows ─────────────────────────────────────────────
  const body = table.append('g').attr('class', 'comparison-body');
  for (let i = 0; i < rowCount; i++) {
    // A folded group's placeholder row: its band, drawn above, is all of it.
    if (!tb && hidden.has(i)) continue;
    const ry = rowTop[i]!;
    const rh = rowH[i]!;
    const row = body
      .append('g')
      .attr('class', 'comparison-row')
      .attr('data-line-number', rowLine(i));
    // Clear hit rects make the whole label cell, and each whole cell, a hover
    // target: the row hover and the cell cross-hair (#2863) must not need the
    // pointer on the glyph or the words themselves.
    row
      .append('rect')
      .attr('class', 'comparison-row-hit')
      .attr('x', left)
      .attr('y', ry)
      .attr('width', labelW)
      .attr('height', rh)
      .attr('fill', 'transparent');
    const lab = labels[i]!;
    const lt = row
      .append('text')
      .attr('class', 'comparison-row-name')
      .attr('font-size', FONT)
      .attr('font-weight', 700)
      .attr('fill', palette.text);
    if (lab.truncated) lt.attr(FULL_TEXT_ATTR, rowName(i));
    const band = rowBand[i]!;
    const bandTop = ry + CELL_PAD_Y;
    const lineY = bandTop + band / 2;
    const ly = lineY - ((lab.lines.length - 1) * LINE_H) / 2;
    lab.lines.forEach((l, k) =>
      lt
        .append('tspan')
        .attr('x', left + CELL_PAD_X)
        .attr('y', ly + k * LINE_H)
        .attr('dy', '0.35em')
        .text(l)
    );

    layouts[i]!.forEach((lay, j) => {
      if (!lay) return;
      const cell = lay.cell;
      const cx = colX[j]!;
      const cw = colW[j]!;
      const mid = cx + cw / 2;
      const cg = row
        .append('g')
        .attr('class', 'comparison-cell')
        .attr('data-line-number', cell.lineNumber)
        .attr('data-col', j);
      cg.append('rect')
        .attr('class', 'comparison-cell-hit')
        .attr('x', cx)
        .attr('y', ry)
        .attr('width', cw)
        .attr('height', rh)
        .attr('fill', 'transparent');
      const inHighlight = hl !== undefined && lay.option === hl;
      // The active cell-colour group colours the glyph, or puts a dot beside
      // what it cannot colour. A tint behind the whole cell read as a broken
      // table (diagrammo/diagrammo#2869).
      const entry = tagEntry(cell);
      if (entry) cg.attr(`data-tag-${activeKey}`, entry.value.toLowerCase());
      const ccy = lineY;
      const contentTop = ccy - lay.contentH / 2;
      const v = cell.value;
      if (v.kind === 'mark') {
        const scale = scales[criteria[lay.criterion]!.scale]!;
        const sv = scale.values.find((s) => s.value === v.value);
        // Pairs the cell with its scale legend entry on hover (#2905).
        if (sv) cg.attr('data-scale-value', scaleValueKey(scale, sv));
        if (sv)
          drawComparisonMark(
            cg,
            scale.set,
            sv.mark,
            mid,
            ccy,
            MARK,
            entry && !tagDot(cell)
              ? entry.color
              : comparisonValueColor(
                  sv,
                  palette,
                  criteria[lay.criterion]!.direction === 'lower-better'
                ),
            inHighlight ? mix(palette.colors.yellow, bg, HIGHLIGHT_PCT) : bg
          );
      } else if (v.kind === 'number') {
        const tint = tintOf.get(cell);
        if (tint) {
          if (inHighlight) {
            const tw =
              measureText(v.raw, FONT, { bold: true }) + 2 * CHIP_PAD_X;
            cg.append('rect')
              .attr('class', 'comparison-number-chip')
              .attr('x', mid - tw / 2)
              .attr('y', ccy - LINE_H / 2 - 2)
              .attr('width', tw)
              .attr('height', LINE_H + 4)
              .attr('rx', 4)
              .attr('fill', tint);
          } else {
            cg.append('rect')
              .attr('class', 'comparison-number-tint')
              .attr('x', cx + 1)
              .attr('y', ry + 1)
              .attr('width', cw - 2)
              .attr('height', rh - 2)
              .attr('fill', tint);
          }
        }
        cg.append('text')
          .attr('class', 'comparison-number')
          .attr('x', mid)
          .attr('y', ccy)
          .attr('dy', '0.35em')
          .attr('text-anchor', 'middle')
          .attr('font-size', FONT)
          .attr('font-weight', 600)
          .attr('font-variant-numeric', 'tabular-nums')
          .attr('fill', palette.text)
          .text(v.raw);
      } else if (lay.text) {
        const t = cg
          .append('text')
          .attr('class', 'comparison-text')
          .attr('text-anchor', 'middle')
          .attr('font-size', FONT)
          .attr('font-style', 'italic')
          .attr('fill', palette.text);
        if (lay.text.truncated) t.attr(FULL_TEXT_ATTR, v.text);
        lay.text.lines.forEach((l, k) =>
          t
            .append('tspan')
            .attr('x', mid)
            .attr('y', contentTop + k * LINE_H + LINE_H / 2)
            .attr('dy', '0.35em')
            .text(l)
        );
      }
      if (entry && tagDot(cell)) {
        const half =
          v.kind === 'text' && lay.text
            ? Math.max(...lay.text.lines.map((l) => measureText(l, FONT))) / 2
            : contentW(cell) / 2;
        cg.append('circle')
          .attr('class', 'comparison-tag-dot')
          .attr('cx', mid - half - TAG_DOT_GAP - TAG_DOT_R)
          .attr('cy', ccy)
          .attr('r', TAG_DOT_R)
          .attr('fill', entry.color);
      }
      if (lay.note) {
        const nl = Math.round(lay.note.size * 1.3);
        const ny = bandTop + band + NOTE_GAP;
        const t = cg
          .append('text')
          .attr('class', 'comparison-note')
          .attr('text-anchor', 'middle')
          .attr('font-size', lay.note.size)
          .attr('fill', palette.textMuted);
        if (lay.note.fit.truncated) t.attr(FULL_TEXT_ATTR, noteText(cell.note));
        lay.note.fit.lines.forEach((l, k) =>
          t
            .append('tspan')
            .attr('x', mid)
            .attr('y', ny + k * nl + nl / 2)
            .attr('dy', '0.35em')
            .text(l)
        );
      }
    });
  }

  // ── Legend: a line per scale in use, then the cell colours ──
  if (legendLines.length) {
    const align = frameAlign(parsed.frame, 'legend');
    const lg = svg
      .append('g')
      .attr('class', 'comparison-scale-legend')
      .attr('data-frame-part', '');
    let ly = legendTop;
    for (const line of legendLines) {
      for (const r of line.layout) {
        const shift =
          align === 'center'
            ? (tableW - r.width) / 2
            : align === 'right'
              ? tableW - r.width
              : 0;
        const rowY = ly + r.row * LEGEND_LINE_H + LEGEND_LINE_H / 2;
        for (const item of r.items) {
          const ix = left + shift + item.x;
          if (item.kind === 'name') {
            lg.append('text')
              .attr('class', 'comparison-legend-scale')
              .attr('x', ix)
              .attr('y', rowY)
              .attr('dy', '0.35em')
              .attr('font-size', LEGEND_FONT)
              .attr('font-weight', 700)
              .attr('fill', palette.text)
              .text(item.text);
          } else {
            const sv = item.value!;
            const mw = markWidth(line.scale.set, LEGEND_MARK);
            // Each entry is a hover target that lights the cells showing its
            // value (#2905); the clear rect spans the glyph and the words.
            const ig = lg
              .append('g')
              .attr('class', 'comparison-legend-item')
              .attr('data-scale-value', scaleValueKey(line.scale, sv));
            ig.append('rect')
              .attr('class', 'comparison-legend-hit')
              .attr('x', ix)
              .attr('y', rowY - LEGEND_LINE_H / 2)
              .attr('width', mw + 5 + measureText(item.text, LEGEND_FONT))
              .attr('height', LEGEND_LINE_H)
              .attr('fill', 'transparent');
            drawComparisonMark(
              ig,
              line.scale.set,
              sv.mark,
              ix + mw / 2,
              rowY,
              LEGEND_MARK,
              comparisonValueColor(sv, palette),
              bg
            );
            ig.append('text')
              .attr('class', 'comparison-legend-value')
              .attr('x', ix + mw + 5)
              .attr('y', rowY)
              .attr('dy', '0.35em')
              .attr('font-size', LEGEND_FONT)
              .attr('fill', palette.text)
              .text(item.text);
          }
        }
      }
      ly += line.rows * LEGEND_LINE_H;
    }
  }
  if (legendGroups.length) {
    const lg = svg
      .append('g')
      .attr('class', 'comparison-legend')
      .attr(
        'transform',
        `translate(${left},${legendTop + scaleLegendH + (scaleLegendH ? 6 : 0)})`
      );
    renderIntegratedLegend(lg, {
      pin: true,
      hintNoun: 'row',
      frame: parsed.frame,
      groups: legendGroups,
      palette,
      isDark,
      width: tableW,
      mode: legendMode,
      activeGroup: activeGroup!.name,
    });
  }

  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}

interface LegendItem {
  kind: 'name' | 'value';
  text: string;
  value?: ComparisonScaleValue;
  x: number;
}

/** The key a cell and its scale legend entry share, for hover pairing. */
function scaleValueKey(
  scale: ComparisonScale,
  sv: ComparisonScaleValue
): string {
  return `${scale.name}:${sv.value}`;
}

/** One scale's legend line, wrapped to `maxW`. */
/** The values a scale's legend line lists. A built-in value (line 0) whose
 *  colour is fixed says what it means already (`red` draws red), so it is
 *  left out; one on a ramp, or gray in the middle, is not; every value the
 *  author wrote is listed. A scale extending a built-in one lists its new
 *  and overridden values and the ramp, never the status words (#2917). */
function legendValues(scale: ComparisonScale): ComparisonScaleValue[] {
  return scale.values.filter(
    (v) => v.lineNumber > 0 || v.ramp !== undefined || v.neutral
  );
}

function layoutScaleLegend(
  scale: ComparisonScale,
  maxW: number
): {
  scale: ComparisonScale;
  rows: number;
  layout: { row: number; width: number; items: LegendItem[] }[];
} {
  const mw = markWidth(scale.set, LEGEND_MARK);
  const pieces: {
    kind: 'name' | 'value';
    text: string;
    value?: ComparisonScaleValue;
    w: number;
  }[] = [
    {
      kind: 'name',
      text: scaleLabel(scale),
      w: measureText(scaleLabel(scale), LEGEND_FONT, { bold: true }),
    },
    ...legendValues(scale).map((v) => ({
      kind: 'value' as const,
      text: v.value,
      value: v,
      w: mw + 5 + measureText(v.value, LEGEND_FONT),
    })),
  ];
  const layout: { row: number; width: number; items: LegendItem[] }[] = [
    { row: 0, width: 0, items: [] },
  ];
  for (const p of pieces) {
    let cur = layout[layout.length - 1]!;
    const gap = cur.items.length ? LEGEND_ITEM_GAP : 0;
    if (cur.items.length && cur.width + gap + p.w > maxW) {
      cur = { row: layout.length, width: 0, items: [] };
      layout.push(cur);
    }
    const x = cur.width + (cur.items.length ? LEGEND_ITEM_GAP : 0);
    cur.items.push({
      kind: p.kind,
      text: p.text,
      ...(p.value && { value: p.value }),
      x,
    });
    cur.width = x + p.w;
  }
  return { scale, rows: layout.length, layout };
}
