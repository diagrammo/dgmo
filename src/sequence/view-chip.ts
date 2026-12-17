// ============================================================
// The view chip (#2966)
// ============================================================
//
// One row of chips above the diagram, top left, for everything the reader
// cannot see: first the view (this file), then fit to width (`fit-chip.ts`),
// and later the hidden tag values. Each part is a pill drawn after the one
// before it, so a later part appends and never moves an earlier one.
//
// - "Overview · Show all" on a view; Show all draws the diagram as written.
// - "Overview, changed · Reset" once the reader's state differs; Reset goes
//   back to the view, not to the full diagram.
// - `"Overview" not found · all shown` when no `view` block carries the name.
//   Nothing to press: the diagram is fine, and draws everything.
//
// The chip is a button, first in the SVG, so it comes before the diagram in
// the tab order. It carries `data-export-ignore`, so a Picture draws the view
// and not the chip.

import type { PaletteColors } from '../palettes';
import { FONT_FAMILY } from '../fonts';
import type { D3Sel } from '../utils/legend-types';
import { measureLegendText } from '../utils/legend-constants';
import { asButton } from './legend-hide';

/** The row the chips take above the drawing, and the pill inside it. */
export const CHIP_ROW = 30;
export const PILL_H = 22;
export const PILL_PAD_X = 10;
const PILL_INSET_X = 8;
const PILL_GAP = 8;
export const CHIP_FONT_SIZE = 12;
export const CHIP_SEPARATOR = ' · ';

/** Where the next pill goes, in viewBox units. */
export interface ChipRow {
  /** Left edge of the next pill. */
  x: number;
  /** Vertical centre of the row. */
  cy: number;
}

/**
 * The chip row above the drawing: grows the viewBox's top by one row the
 * first time, and tells every later part where to start. `null` when the SVG
 * has no usable viewBox.
 */
export function chipRow(svg: D3Sel): ChipRow | null {
  const node = svg.node() as SVGSVGElement | null;
  if (!node) return null;
  const next = node.getAttribute('data-chip-next-x');
  const cyAttr = node.getAttribute('data-chip-cy');
  if (next !== null && cyAttr !== null)
    return { x: Number(next), cy: Number(cyAttr) };
  const vb = (node.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) return null;
  const [x, y, w, h] = vb as [number, number, number, number];
  const top = y - CHIP_ROW;
  node.setAttribute('viewBox', `${x} ${top} ${w} ${h + CHIP_ROW}`);
  const height = Number(node.getAttribute('height'));
  if (Number.isFinite(height) && height > 0)
    node.setAttribute('height', String(height + CHIP_ROW));
  const row = { x: x + PILL_INSET_X, cy: top + CHIP_ROW / 2 };
  node.setAttribute('data-chip-next-x', String(row.x));
  node.setAttribute('data-chip-cy', String(row.cy));
  return row;
}

/** Reserve `width` for the pill just drawn, plus the gap before the next. */
export function chipAdvance(svg: D3Sel, width: number): void {
  const node = svg.node() as SVGSVGElement | null;
  const next = node?.getAttribute('data-chip-next-x');
  if (!node || next === null) return;
  node.setAttribute(
    'data-chip-next-x',
    String(Number(next) + width + PILL_GAP)
  );
}

export interface ChipPill {
  /** What the reader cannot see, or the view's name. */
  state: string;
  /** The one coloured word that acts; absent when there is nothing to press. */
  action?: string;
  /** Muted words in place of an action ("all shown"). */
  note?: string;
}

/**
 * Draw one pill at the row's next slot. Returns the group, so the caller can
 * make it a button, and the width it took.
 */
export function drawPill(
  svg: D3Sel,
  row: ChipRow,
  pill: ChipPill,
  cls: string,
  palette: PaletteColors
): { g: D3Sel; width: number } {
  const tail = pill.action ?? pill.note;
  const stateW = measureLegendText(pill.state, CHIP_FONT_SIZE);
  const sepW = tail ? measureLegendText(CHIP_SEPARATOR, CHIP_FONT_SIZE) : 0;
  const tailW = tail ? measureLegendText(tail, CHIP_FONT_SIZE) : 0;
  const width = stateW + sepW + tailW + PILL_PAD_X * 2;
  const g = svg
    .append('g')
    .attr('class', cls)
    .attr('data-export-ignore', 'true');
  g.append('rect')
    .attr('x', row.x)
    .attr('y', row.cy - PILL_H / 2)
    .attr('width', width)
    .attr('height', PILL_H)
    .attr('rx', PILL_H / 2)
    .attr('fill', palette.bg)
    .attr('stroke', palette.border)
    .attr('stroke-width', 1);
  const t = g
    .append('text')
    .attr('x', row.x + PILL_PAD_X)
    .attr('y', row.cy)
    .attr('dominant-baseline', 'central')
    .attr('font-size', CHIP_FONT_SIZE)
    .attr('font-family', FONT_FAMILY)
    .attr('pointer-events', 'none');
  t.append('tspan').attr('fill', palette.text).text(pill.state);
  if (tail) {
    t.append('tspan').attr('fill', palette.textMuted).text(CHIP_SEPARATOR);
    t.append('tspan')
      .attr(
        'class',
        pill.action ? 'sequence-chip-action' : 'sequence-chip-note'
      )
      .attr('fill', pill.action ? palette.primary : palette.textMuted)
      .text(tail);
  }
  return { g, width };
}

export type ViewChipState = 'view' | 'changed' | 'missing';

interface ViewChipOptions {
  svg: D3Sel;
  name: string;
  state: ViewChipState;
  palette: PaletteColors;
  /** `show-all` on the view, `reset` once changed. Never called when missing. */
  onAction: (action: 'show-all' | 'reset') => void;
}

/** The chip's words for each state. */
export function viewChipText(name: string, state: ViewChipState): ChipPill {
  if (state === 'missing')
    return { state: `“${name}” not found`, note: 'all shown' };
  if (state === 'changed')
    return { state: `${name}, changed`, action: 'Reset' };
  return { state: name, action: 'Show all' };
}

/**
 * Draw the chip as the first part of the row. Insert it first in the SVG, so
 * it is first in the tab order, ahead of the diagram's own controls.
 */
export function decorateView(opts: ViewChipOptions): void {
  const { svg, name, state, palette, onAction } = opts;
  const row = chipRow(svg);
  if (!row) return;
  const text = viewChipText(name, state);
  const { g, width } = drawPill(svg, row, text, 'sequence-view-chip', palette);
  g.attr('data-view-chip', state);
  const node = g.node() as SVGGElement | null;
  const first = (svg.node() as SVGSVGElement | null)?.firstChild;
  if (node && first && first !== node) first.before(node);
  chipAdvance(svg, width);
  if (state === 'missing') {
    g.attr('role', 'status').attr(
      'aria-label',
      `The view ${name} was not found. Everything is shown.`
    );
    return;
  }
  const action = state === 'changed' ? 'reset' : 'show-all';
  asButton(g, `${text.state}. ${text.action ?? ''}`, 'view-chip', () =>
    onAction(action)
  );
}
