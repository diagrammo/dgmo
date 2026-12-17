// ============================================================
// Faceted line notes: numbered ticks under each panel's axis, and one notes
// list under the whole grid (#2491)
// ============================================================
//
// No note mark touches a facet panel's plot. Each note is a small numbered
// square below its panel's x axis, joined to its date by a hairline and
// nudged sideways when two would meet. Numbers run across the whole chart,
// coloured by series. The note's text goes to one list under the grid: the
// `note` line is the headline, its indented lines a markdown body laid out
// by the chart `footnote` rules (§1.14). Nothing is cut.
//
// Hover is CSS baked into the SVG, so an embed gets it with no script: a
// tick shows a dashed rule through the plot, a ring on the point and a
// tooltip; a list row lights its tick, rule and ring. The tooltips are one
// layer drawn last, over every panel (#2555). Every hover-only mark
// also carries `opacity="0"`, so an image export that ignores the stylesheet
// draws the same layout without them.

import type { Selection } from 'd3-selection';
import type { DiagnosticSpec } from '../diagnostics';
import type { Svg } from '../charts-d3/shared';
import { FONT_FAMILY } from '../fonts';
import type { PaletteColors } from '../palettes';
import {
  drawBodyLine,
  FOOTER_FONT_SIZE,
  FOOTER_LINE_HEIGHT,
  layoutBody,
  type BodyLine,
} from '../utils/chart-frame';
import { renderInlineText } from '../utils/inline-markdown';
import { measureText, wrapTextToWidth } from '../utils/text-measure';

export const NOTE_TICK_DX = {
  NOTES_TALLER_THAN_CHART: {
    code: 'W_NOTES_TALLER_THAN_CHART',
    severity: 'warning',
    chartType: 'line',
    title: 'Notes taller than the chart',
    message: (p: { notes?: number; chart?: number }) =>
      `The notes under this chart are ${p.notes ?? 'more'}px tall, taller than the ${p.chart ?? ''}px chart above them. Shorten the notes, or move the long ones into the chart footnote.`,
    hint: 'A faceted line chart lists every note in full under its grid, so long note bodies outgrow the chart. Keep each note to a headline and a line or two, or move the detail into the chart `footnote`.',
    example:
      'line Hauls\nfacet\nseries\n  North\n  South\n\nQ1 4 3\nQ2 5 6\n  note North Frankfurt opens\n    First mainland office.\nQ3 3 4',
  },
} satisfies Record<string, DiagnosticSpec>;

export const NOTE_TICK_DIAGNOSTICS: DiagnosticSpec[] =
  Object.values(NOTE_TICK_DX);

/** A tick's numbered square. */
export const NOTE_TICK_SIZE = 14;
const NOTE_TICK_NUM_FONT = 9;
/** Least space between two ticks' squares. */
const NOTE_TICK_GAP = 2;
/** Room the tick row takes below the axis's own labels. */
export const NOTE_TICK_BAND = NOTE_TICK_SIZE + 6;
/** Space above the notes list, below the grid. */
const LIST_GAP = 16;
/** Space between a row's square and its text. */
const LIST_TEXT_GAP = 6;
/** Space between two rows. */
const LIST_ROW_GAP = 6;
/** Space between the list's columns. */
const LIST_COL_GAP = 24;
/** Widest a tooltip's text runs. */
const TIP_W = 220;
const TIP_PAD = 6;

/** One note, numbered across the chart. */
export interface NoteTickItem {
  readonly num: number;
  /** The panel's series colour. */
  readonly color: string;
  readonly lineNumber: number;
  /** The `note` line's text. */
  readonly head: string;
  /** Its indented lines, raw; empty when there are none. */
  readonly body: readonly string[];
}

/** The id hover rules match on: one per note, chart-wide. */
export const noteTickKey = (num: number): string => `n${num}`;

/** Splits a note's text into its headline and body lines. */
export function splitNoteText(text: string): {
  head: string;
  body: string[];
} {
  const [head = '', ...body] = text.split('\n');
  return { head: head.trim(), body: body.map((l) => l.trim()) };
}

/**
 * Draws a panel's ticks. `x` is the note's date, `y` its point (NaN for none);
 * `axisY` is the x axis, `labelsBottom` where its tick labels end.
 */
export function drawNoteTicks(
  svg: Svg,
  ticks: readonly (NoteTickItem & { readonly x: number; readonly y: number })[],
  geom: {
    readonly plotTop: number;
    readonly axisY: number;
    readonly labelsBottom: number;
    readonly left: number;
    readonly right: number;
  },
  colors: {
    readonly text: string;
    readonly muted: string;
    readonly bg: string;
  }
): void {
  if (ticks.length === 0) return;
  const half = NOTE_TICK_SIZE / 2;
  // Left to right, each square at its date unless the one before it is in
  // the way; a run pushed past the right edge slides back as a block.
  const order = [...ticks].sort((a, b) => a.x - b.x || a.num - b.num);
  const step = NOTE_TICK_SIZE + NOTE_TICK_GAP;
  const cx: number[] = [];
  order.forEach((t, i) => {
    const want = Math.max(geom.left, t.x);
    cx.push(i === 0 ? want : Math.max(want, cx[i - 1]! + step));
  });
  for (let i = order.length - 1; i >= 0; i--) {
    const cap = i === order.length - 1 ? geom.right : cx[i + 1]! - step;
    cx[i] = Math.min(cx[i]!, cap);
  }
  const top = geom.labelsBottom + 8;
  const g = svg.append('g').attr('class', 'dgmo-note-ticks');
  order.forEach((t, i) => {
    const x = cx[i]!;
    const tick = g
      .append('g')
      .attr('class', 'dgmo-note-tick')
      .attr('data-note-key', noteTickKey(t.num))
      .attr('data-line-number', t.lineNumber);
    // Hover only: the dashed rule through the plot and the ring on the point.
    tick
      .append('line')
      .attr('class', 'dgmo-note-hover dgmo-note-rule')
      .attr('x1', t.x)
      .attr('x2', t.x)
      .attr('y1', geom.plotTop)
      .attr('y2', geom.axisY)
      .attr('stroke', colors.muted)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2 3')
      .attr('opacity', 0);
    if (Number.isFinite(t.y))
      tick
        .append('circle')
        .attr('class', 'dgmo-note-hover dgmo-note-ring')
        .attr('cx', t.x)
        .attr('cy', t.y)
        .attr('r', 5)
        .attr('fill', 'none')
        .attr('stroke', colors.text)
        .attr('stroke-width', 1.5)
        .attr('opacity', 0);
    // The hairline from the date down to the square.
    tick
      .append('path')
      .attr('class', 'dgmo-note-tick-line')
      .attr('d', `M${t.x},${geom.axisY + 2} L${t.x},${top - 6} L${x},${top}`)
      .attr('fill', 'none')
      .attr('stroke', t.color)
      .attr('stroke-width', 0.8);
    tick
      .append('rect')
      .attr('class', 'dgmo-note-tick-box')
      .attr('x', x - half)
      .attr('y', top)
      .attr('width', NOTE_TICK_SIZE)
      .attr('height', NOTE_TICK_SIZE)
      .attr('rx', 3)
      .attr('fill', colors.bg)
      .attr('stroke', t.color)
      .style('color', t.color);
    tick
      .append('text')
      .attr('class', 'dgmo-note-tick-num')
      .attr('x', x)
      .attr('y', top + half + NOTE_TICK_NUM_FONT * 0.36)
      .attr('text-anchor', 'middle')
      .attr('fill', t.color)
      .attr('font-size', NOTE_TICK_NUM_FONT)
      .attr('font-weight', 700)
      .attr('font-family', FONT_FAMILY)
      .attr('pointer-events', 'none')
      .text(String(t.num));
  });
}

/** Least space between a tooltip and the canvas edge. */
const TIP_EDGE = 2;
/** Space between a tick's square and its tooltip. */
const TIP_GAP = 4;

/**
 * Draws every tick's tooltip in one layer over the whole drawing, so no later
 * panel or tick paints across one (#2555). Call it last. A tick sits in its
 * panel's nested `<svg>`; its square is read back and moved to canvas
 * coordinates. `canvas` is the drawing's final size.
 */
export function drawNoteTips(
  svg: Svg,
  items: readonly NoteTickItem[],
  canvas: { readonly w: number; readonly h: number },
  colors: {
    readonly text: string;
    readonly muted: string;
    readonly bg: string;
  },
  palette: PaletteColors
): void {
  const root = svg.node();
  if (!root || items.length === 0) return;
  const layer = svg
    .append('g')
    .attr('class', 'dgmo-note-tips')
    .attr('pointer-events', 'none');
  const n = (e: Element | null, a: string) => Number(e?.getAttribute(a) ?? 0);
  for (const item of items) {
    const tick = root.querySelector(
      `.dgmo-note-tick[data-note-key="${noteTickKey(item.num)}"]`
    );
    const box = tick?.querySelector('.dgmo-note-tick-box') ?? null;
    if (!tick || !box) continue;
    const near = tick.closest('svg');
    const cell = near && near !== root ? near : null;
    const ox = n(cell, 'x');
    const oy = n(cell, 'y');
    const x = ox + n(box, 'x') + NOTE_TICK_SIZE / 2;
    drawTip(layer, item, x, oy + n(box, 'y'), canvas, colors, palette);
  }
}

/** One tooltip: its headline and body, under the tick's square and inside
 *  the canvas. Hidden until hovered. */
function drawTip(
  layer: Selection<SVGGElement, unknown, null, undefined>,
  t: NoteTickItem,
  x: number,
  top: number,
  canvas: { readonly w: number; readonly h: number },
  colors: {
    readonly text: string;
    readonly muted: string;
    readonly bg: string;
  },
  palette: PaletteColors
): void {
  const heads = wrapTextToWidth(t.head, FOOTER_FONT_SIZE, TIP_W, {
    bold: true,
  });
  const body = t.body.length
    ? layoutBody(t.body, TIP_W, t.lineNumber, 'dgmo-note-tip-body')
    : [];
  const w =
    Math.max(
      ...heads.map((l) => measureText(l, FOOTER_FONT_SIZE, { bold: true })),
      ...body.map((l) => measureText(l.text, FOOTER_FONT_SIZE))
    ) +
    2 * TIP_PAD;
  const bodyH = body.length
    ? (body[body.length - 1]!.dy ?? 0) + FOOTER_LINE_HEIGHT
    : 0;
  const h = heads.length * FOOTER_LINE_HEIGHT + bodyH + 2 * TIP_PAD - 3;
  // Under the square, so it covers no axis label and no other square. Its
  // left edge starts at the square's; one that would leave the canvas ends
  // at the square's right edge, and is held inside when neither fits.
  const half = NOTE_TICK_SIZE / 2;
  const fits = (at: number) => at >= TIP_EDGE && at + w <= canvas.w - TIP_EDGE;
  const tx = fits(x - half)
    ? x - half
    : fits(x + half - w)
      ? x + half - w
      : Math.max(TIP_EDGE, Math.min(x - half, canvas.w - TIP_EDGE - w));
  // With no room under it, it goes as low as the canvas allows.
  const ty = Math.max(
    TIP_EDGE,
    Math.min(top + NOTE_TICK_SIZE + TIP_GAP, canvas.h - TIP_EDGE - h)
  );
  const tip = layer
    .append('g')
    .attr('class', 'dgmo-note-hover dgmo-note-tip')
    .attr('data-note-tip', noteTickKey(t.num))
    .attr('opacity', 0);
  tip
    .append('rect')
    .attr('x', tx)
    .attr('y', ty)
    .attr('width', w)
    .attr('height', h)
    .attr('rx', 4)
    .attr('fill', colors.bg)
    .attr('stroke', colors.muted)
    .attr('stroke-width', 0.75);
  let y = ty + TIP_PAD + FOOTER_FONT_SIZE * 0.95;
  for (const line of heads) {
    const el = tip
      .append('text')
      .attr('x', tx + TIP_PAD)
      .attr('y', y)
      .attr('fill', colors.text)
      .attr('font-size', FOOTER_FONT_SIZE)
      .attr('font-weight', 'bold')
      .attr('font-family', FONT_FAMILY);
    renderInlineText(el, line, palette, FOOTER_FONT_SIZE);
    y += FOOTER_LINE_HEIGHT;
  }
  const node = tip.node();
  if (node)
    for (const line of body)
      drawBodyLine(node, line, tx + TIP_PAD, y, colors.muted, palette.primary);
}

/** One list row laid out: its headline and body lines. */
interface ListRow {
  readonly item: NoteTickItem;
  readonly heads: readonly string[];
  readonly body: readonly BodyLine[];
  readonly h: number;
  readonly w: number;
}

/** The notes list's layout: rows down each column, then across. */
export interface NotesListPlan {
  readonly h: number;
  readonly rows: readonly (ListRow & {
    readonly dx: number;
    readonly dy: number;
  })[];
}

/** Lays the list out in as many columns as keep every row unwrapped; one
 *  column as soon as any note wraps (#2491). */
export function planNotesList(
  items: readonly NoteTickItem[],
  avail: number
): NotesListPlan {
  const lay = (colW: number): ListRow[] => {
    const textW = Math.max(40, colW - NOTE_TICK_SIZE - LIST_TEXT_GAP);
    return items.map((item) => {
      const heads = wrapTextToWidth(item.head, FOOTER_FONT_SIZE, textW, {
        bold: true,
      });
      const body = item.body.length
        ? layoutBody(item.body, textW, item.lineNumber, 'dgmo-note-list-body')
        : [];
      const bodyH = body.length
        ? (body[body.length - 1]!.dy ?? 0) + FOOTER_LINE_HEIGHT
        : 0;
      const w =
        NOTE_TICK_SIZE +
        LIST_TEXT_GAP +
        Math.max(
          ...heads.map((l) => measureText(l, FOOTER_FONT_SIZE, { bold: true })),
          ...body.map((l) => measureText(l.text, FOOTER_FONT_SIZE))
        );
      return {
        item,
        heads,
        body,
        h: Math.max(NOTE_TICK_SIZE, heads.length * FOOTER_LINE_HEIGHT + bodyH),
        w,
      };
    });
  };
  const one = lay(avail);
  // A row that wraps at the full width, or a body at all, keeps one column.
  const unwrapped = (rows: readonly ListRow[]) =>
    rows.every((r) => r.heads.length === 1 && r.body.length <= 1);
  let rows = one;
  let cols = 1;
  if (unwrapped(one)) {
    const widest = Math.max(...one.map((r) => r.w));
    cols = Math.max(
      1,
      Math.min(
        items.length,
        Math.floor((avail + LIST_COL_GAP) / (widest + LIST_COL_GAP))
      )
    );
    if (cols > 1) rows = lay((avail - (cols - 1) * LIST_COL_GAP) / cols);
    if (!unwrapped(rows)) {
      rows = one;
      cols = 1;
    }
  }
  const perCol = Math.ceil(items.length / cols);
  const colW = (avail - (cols - 1) * LIST_COL_GAP) / cols;
  const tops: number[] = [];
  let y = LIST_GAP;
  for (let r = 0; r < perCol; r++) {
    tops.push(y);
    y +=
      Math.max(...rows.filter((_, i) => i % perCol === r).map((row) => row.h)) +
      LIST_ROW_GAP;
  }
  return {
    h: y,
    rows: rows.map((row, i) => ({
      ...row,
      dx: Math.floor(i / perCol) * (colW + LIST_COL_GAP),
      dy: tops[i % perCol]!,
    })),
  };
}

/** Draws the list at (x, y) and the stylesheet tying ticks and rows. */
export function drawNotesList(
  svg: Svg,
  plan: NotesListPlan,
  at: { readonly x: number; readonly y: number },
  colors: {
    readonly text: string;
    readonly muted: string;
    readonly bg: string;
  },
  palette: PaletteColors
): void {
  const list = svg.append('g').attr('class', 'dgmo-note-list');
  for (const { item, heads, body, dx, dy } of plan.rows) {
    const g = list
      .append('g')
      .attr('class', 'dgmo-note-list-row')
      .attr('data-note-key', noteTickKey(item.num))
      .attr('data-line-number', item.lineNumber);
    const x0 = at.x + dx;
    const y0 = at.y + dy;
    g.append('rect')
      .attr('class', 'dgmo-note-tick-box')
      .attr('x', x0)
      .attr('y', y0)
      .attr('width', NOTE_TICK_SIZE)
      .attr('height', NOTE_TICK_SIZE)
      .attr('rx', 3)
      .attr('fill', colors.bg)
      .attr('stroke', item.color)
      .style('color', item.color);
    g.append('text')
      .attr('class', 'dgmo-note-tick-num')
      .attr('x', x0 + NOTE_TICK_SIZE / 2)
      .attr('y', y0 + NOTE_TICK_SIZE / 2 + NOTE_TICK_NUM_FONT * 0.36)
      .attr('text-anchor', 'middle')
      .attr('fill', item.color)
      .attr('font-size', NOTE_TICK_NUM_FONT)
      .attr('font-weight', 700)
      .attr('font-family', FONT_FAMILY)
      .attr('pointer-events', 'none')
      .text(String(item.num));
    const tx = x0 + NOTE_TICK_SIZE + LIST_TEXT_GAP;
    // The headline's baseline sits level with the square's number.
    let y = y0 + NOTE_TICK_SIZE / 2 + FOOTER_FONT_SIZE * 0.36;
    for (const line of heads) {
      const el = g
        .append('text')
        .attr('class', 'dgmo-note-list-head')
        .attr('x', tx)
        .attr('y', y)
        .attr('fill', colors.text)
        .attr('font-size', FOOTER_FONT_SIZE)
        .attr('font-weight', 'bold')
        .attr('font-family', FONT_FAMILY);
      renderInlineText(el, line, palette, FOOTER_FONT_SIZE);
      y += FOOTER_LINE_HEIGHT;
    }
    const node = g.node();
    if (node)
      for (const line of body)
        drawBodyLine(node, line, tx, y, colors.muted, palette.primary);
  }
  // A hovered tick shows its tooltip; a hovered tick or row lights the other
  // and shows the rule and ring. `:has` reaches across the drawing without
  // script; a PNG export ignores the sheet and keeps the marks hidden.
  const rules = plan.rows
    .map(({ item: { num } }) => {
      const k = noteTickKey(num);
      const on = `svg:has([data-note-key="${k}"]:hover) [data-note-key="${k}"]`;
      return (
        `svg:has(.dgmo-note-tick[data-note-key="${k}"]:hover) [data-note-tip="${k}"]{opacity:1}` +
        `${on} .dgmo-note-rule,${on} .dgmo-note-ring{opacity:1}` +
        `${on} .dgmo-note-tick-box{fill:currentColor}` +
        `${on} .dgmo-note-tick-num{fill:${colors.bg}}`
      );
    })
    .join('');
  svg.append('style').text(`[data-note-key]{cursor:default}${rules}`);
}
