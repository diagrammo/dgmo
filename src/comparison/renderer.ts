// ============================================================
// Comparison renderer — the options × criteria table (#2819)
// ============================================================
//
// Options run across the top and criteria down the side (`direction-tb`
// swaps them). A cell centres its mark, number (tabular, semibold) or text
// (italic), with its note under it, smaller and muted, three lines at most.
// The highlighted option takes a filled
// column with no label. A ranked number row (`lower-better` /
// `higher-better`) tints each number from bad red to good green, as one
// rounded tile inset from its cell; in the highlighted column the column
// fill shows as a frame round the tile (diagrammo/diagrammo#3226). A criteria group is a header row with its name in its
// colour and no fill; a gap, not a rule, sets one group off from the next
// (diagrammo/diagrammo#3223). Under `direction-tb` the name tops the group's
// columns. A folded group keeps the collapse bar along its header's foot and
// one dot per hidden criterion after its name. The only rule is the one under
// the header. A verdict preset's marks ramp red to green, end for end in a
// `lower-better` row.

import * as d3Selection from 'd3-selection';
import { resolveColor } from '../colors';
import { FONT_FAMILY } from '../fonts';
import type { PaletteColors } from '../palettes';
import { mix, themeBaseBg } from '../palettes/color-utils';
import { growChartFrame } from '../utils/chart-frame';
import { fitLabel, type FittedLabel } from '../utils/fit-label';
import { FULL_TEXT_ATTR } from '../utils/full-text';
import { tagAttrKey } from '../utils/tag-groups';
import { measureText } from '../utils/text-measure';
import {
  FRAME_BODY_TOP,
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import { reflowDescriptionLines } from '../utils/wrapped-desc';
import { renderCollapseBar } from '../utils/card';
import {
  collapsedDotRowWidth,
  drawCollapsedDotRow,
  hiddenMemberDots,
} from '../utils/collapsed-dots';
import { ScaleContext } from '../utils/scaling';
import { collapsedComparisonGroupsFromSource } from './collapse';
import { drawsVerdictGlyphs } from './scales';
import type {
  ComparisonCell,
  ComparisonCriterion,
  ComparisonMarkSet,
  ComparisonOption,
  ComparisonScaleValue,
  ParsedComparison,
} from './types';
import { ownValue } from '../utils/own-key';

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
 * `hidden` maps each placeholder's index to the names of the criteria it
 * hides, in source order.
 */
function foldCriteria(
  parsed: ParsedComparison,
  folded: ReadonlySet<string>
): {
  criteria: readonly ComparisonCriterion[];
  options: readonly ComparisonOption[];
  hidden: Map<number, string[]>;
} {
  const hidden = new Map<number, string[]>();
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
      hidden.get(last)!.push(c.name);
      return;
    }
    hidden.set(criteria.length, [c.name]);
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
/** A row label may use height its row already has, up to this many lines (#3582). */
const LABEL_CEILING_LINES = 5;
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
/** The gap that sets a run of criteria off from the run before it (lr). */
const GROUP_GAP = 10;
/** The space between a folded group's name and its dots. */
const DOT_LEAD = 8;
const TINT_PCT = 25;
const HIGHLIGHT_PCT = 30;
const CHIP_PAD_X = 6;
/** A ranked number's tint tile sits this far inside its cell, and its corner radius. */
const TINT_GUTTER = 4;
const TINT_RADIUS = 6;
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
  /** A folded group's dots: one per criterion it hides (#3223). */
  const hiddenDots = (k: number) =>
    hiddenMemberDots(hidden.get(k)?.length ?? 0);
  /** A folded group's name and dots, for sizing its column. */
  const foldedBandW = (k: number) =>
    measureText(groups[criteria[k]!.group!]!.name, BAND_FONT, { bold: true }) +
    DOT_LEAD +
    collapsedDotRowWidth(hiddenDots(k));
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
    const v = activeKey ? ownValue(c.tags, activeKey) : undefined;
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
    // its name and dots.
    if (tb && hidden.has(j)) w = foldedBandW(j);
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
  // Padded below only: no rule tops the table (#3223), so the names start
  // the drawing on the frame's body line.
  const headerH =
    Math.max(...headers.map((h) => h.lines.length)) * HEADER_LINE_H +
    CELL_PAD_Y;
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
  // A label cut at LABEL_MAX_LINES is refitted to the height its row already
  // has: the band plus the notes hanging beneath it. The row never grows for
  // it; only a label that still does not fit is ellipsized (#3582).
  const labelAreaH = layouts.map(
    (row, i) => rowBand[i]! + Math.max(0, ...row.map((l) => (l ? noteH(l) : 0)))
  );
  const labelTall = labels.map(() => false);
  labels.forEach((lab, i) => {
    if (!lab.truncated) return;
    const room = Math.min(
      LABEL_CEILING_LINES,
      Math.floor(labelAreaH[i]! / LINE_H)
    );
    if (room <= LABEL_MAX_LINES) return;
    labels[i] = fitLabel(rowName(i), FONT, labelInner, room, { bold: true });
    labelTall[i] = labels[i].lines.length > LABEL_MAX_LINES;
  });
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
  /** In lr, each run of criteria in one group: its header row's top. */
  const groupRowTop: { group: number; k: number; y: number }[] = [];
  let y = bodyTop;
  for (let i = 0; i < rowCount; i++) {
    if (!tb) {
      const g = criteria[i]!.group;
      const prev = i > 0 ? criteria[i - 1]!.group : undefined;
      // A gap, not a rule, between one run of criteria and the next.
      if (i > 0 && g !== prev) y += GROUP_GAP;
      if (g !== undefined && g !== prev) {
        groupRowTop.push({ group: g, k: i, y });
        y += GROUP_ROW_H;
      }
    }
    rowTop.push(y);
    y += rowH[i]!;
  }
  const tableBottom = y;
  const right = left + tableW;
  const colX: number[] = [];
  let x = left + labelW;
  for (const w of colW) {
    colX.push(x);
    x += w;
  }

  const height = Math.ceil(tableBottom + PAD);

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

  // ── Rules: one, under the header (#3223) ──────────────────
  // Rows and groups are set apart by space alone: no rule between rows, at a
  // group's edge, or at the table's top and foot.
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
  rule(bodyTop, mix(palette.textMuted, bg, 60), 1);

  // ── Group headers ─────────────────────────────────────────
  // A group is a header row the width of the run it heads, its name in the
  // group's colour on no fill (#3223, which replaced #2875's tinted band and
  // rail). An open group draws nothing else (#3224); a folded one keeps the
  // collapse bar along its foot and one dot per hidden criterion after its
  // name. The header row is drawn over the highlight column: the group runs
  // across every option.
  const groupColor = (gi: number) => {
    const grp = groups[gi]!;
    return grp.color
      ? (resolveColor(grp.color, palette) ?? palette.textMuted)
      : palette.textMuted;
  };
  // Fold (#2875, RACI's contract #1741): the header row is the toggle, its
  // value the group's name — the name `collapsedGroups` holds. Its clear rect
  // is the click target across the whole row; an expanded group carries the
  // bar's hover preview.
  const band = (k: number, bx: number, by: number, bw: number, bh: number) => {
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
      // A folded group's dots only count what it hides, so its name spells
      // the hidden criteria out, as sequence's collapsed group does with its
      // members (`groupToggleName`). No <title>: dgmo CLAUDE.md, *Output rules*.
      .attr(
        'aria-label',
        folded ? [grp.name, ...hidden.get(k)!].join(', ') : grp.name
      );
    gg.append('rect')
      .attr('class', 'comparison-group-band')
      .attr('x', bx)
      .attr('y', by)
      .attr('width', bw)
      .attr('height', bh)
      .attr('rx', 4)
      .attr('fill', 'transparent');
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
    const textX = bx + CELL_PAD_X;
    const dots = folded ? hiddenDots(k) : [];
    const dotsW = folded ? DOT_LEAD + collapsedDotRowWidth(dots) : 0;
    const fit = fitLabel(
      grp.name,
      BAND_FONT,
      Math.max(0, bx + bw - textX - CELL_PAD_X / 2 - dotsW),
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
      .attr('fill', grp.color ? color : palette.text)
      .text(fit.lines[0] ?? '');
    if (fit.truncated) t.attr(FULL_TEXT_ATTR, grp.name);
    if (folded)
      drawCollapsedDotRow(gg, dots, {
        x:
          textX +
          measureText(fit.lines[0] ?? '', BAND_FONT, { bold: true }) +
          DOT_LEAD,
        cy: by + bh / 2,
        color,
        countColor: palette.textMuted,
        className: 'comparison-group-dot',
      });
  };
  if (!tb)
    for (const gr of groupRowTop)
      band(gr.k, left, gr.y + BAND_INSET, tableW, GROUP_ROW_H - 2 * BAND_INSET);
  else if (bandH) {
    // A header above each run of criteria in one group.
    let j = 0;
    while (j < colCount) {
      const g = criteria[j]!.group;
      let end = j;
      while (end + 1 < colCount && criteria[end + 1]!.group === g) end++;
      if (g !== undefined) {
        const bx = colX[j]! + 2;
        const bw = colX[end]! + colW[end]! - 2 - bx;
        band(j, bx, top + BAND_INSET, bw, GROUP_ROW_H - 2 * BAND_INSET);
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
    // A label taller than two lines is centred on the whole content area, the
    // band and the notes under it; any other on the band, as ever.
    const band = labelTall[i]! ? labelAreaH[i]! : rowBand[i]!;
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
          // One rounded tile per tinted cell, in the highlighted column too:
          // there the column fill shows as a frame round it (#3226).
          cg.append('rect')
            .attr('class', 'comparison-number-tint')
            .attr('x', cx + TINT_GUTTER)
            .attr('y', ry + TINT_GUTTER)
            .attr('width', Math.max(0, cw - 2 * TINT_GUTTER))
            .attr('height', Math.max(0, rh - 2 * TINT_GUTTER))
            .attr('rx', TINT_RADIUS)
            .attr('fill', tint);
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

  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}
