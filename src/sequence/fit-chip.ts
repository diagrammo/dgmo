// ============================================================
// Fit to width — the reader's chip and taps (#2969)
// ============================================================
//
// Fit to width folds participant groups so a sequence fits its column
// (`fit-width.ts`). This module draws what tells the reader, and what lets
// them undo it, when the caller can redraw (`onFitChange`, never an export):
//
// - the fit part of the one chip above the diagram: "N folded to fit · Show
//   all" while fit folds a group, "Full width · Fit again" after Show all;
// - a tap on a group fit folded opens it: its line joins `keepOpen`, so the
//   next fit never folds it again and the frame scrolls instead.
//
// The chip carries `data-export-ignore`. It sits in a row added above the
// drawing by moving the viewBox's top up, so nothing already drawn moves.

import type { PaletteColors } from '../palettes';
import { FONT_FAMILY } from '../fonts';
import type { D3Sel } from '../utils/legend-types';
import { measureLegendText } from '../utils/legend-constants';
import { asButton } from './legend-hide';

/** The reader's fit state, as `onFitChange` reports it. */
interface FitState {
  keepOpen: Set<number>;
  showAll: boolean;
}

/** The row the chip takes above the drawing, and the pill inside it. */
const FIT_CHIP_ROW = 30;
const PILL_H = 22;
const PILL_PAD_X = 10;
const PILL_INSET_X = 8;
const FONT_SIZE = 12;
const SEPARATOR = ' · ';

interface FitChipOptions {
  svg: D3Sel;
  /** Groups fit folded, in the order it folded them. */
  folded: readonly number[];
  /** Laid out under the reader's Show all. */
  showAll: boolean;
  /** Groups the reader opened. */
  keepOpen: ReadonlySet<number>;
  palette: PaletteColors;
  onFitChange: (fit: FitState) => void;
}

/**
 * The chip's words: what the reader cannot see, then what to do about it.
 * `null` when fit changed nothing, so there is no chip.
 */
function fitChipText(
  folded: number,
  showAll: boolean
): { state: string; action: string } | null {
  if (showAll) return { state: 'Full width', action: 'Fit again' };
  if (folded > 0)
    return { state: `${folded} folded to fit`, action: 'Show all' };
  return null;
}

/**
 * Draw the chip and wire the taps. Called once the drawing is finished, so
 * the viewBox it grows is the final one.
 */
export function decorateFit(opts: FitChipOptions): void {
  const { svg, folded, showAll, keepOpen, palette, onFitChange } = opts;
  const keep = (): Set<number> => new Set(keepOpen);

  // A tap on a group fit folded opens it, and keeps it open (#2969). The
  // host's own group toggle would only fold it again on the next fit.
  for (const line of folded) {
    svg
      .selectAll<SVGGElement, unknown>(
        `.participant[data-group-line="${line}"]`
      )
      .attr('data-fit-folded-group', '')
      .on('click.fit', (event: Event) => {
        event.stopPropagation();
        onFitChange({ keepOpen: keep().add(line), showAll: false });
      });
  }

  const text = fitChipText(folded.length, showAll);
  if (!text) return;
  const node = svg.node() as SVGSVGElement | null;
  if (!node) return;
  const vb = (node.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) return;
  const [x, y, w, h] = vb as [number, number, number, number];
  const top = y - FIT_CHIP_ROW;
  node.setAttribute('viewBox', `${x} ${top} ${w} ${h + FIT_CHIP_ROW}`);
  const height = Number(node.getAttribute('height'));
  if (Number.isFinite(height) && height > 0)
    node.setAttribute('height', String(height + FIT_CHIP_ROW));

  const stateW = measureLegendText(text.state, FONT_SIZE);
  const sepW = measureLegendText(SEPARATOR, FONT_SIZE);
  const actionW = measureLegendText(text.action, FONT_SIZE);
  const left = x + PILL_INSET_X;
  const cy = top + FIT_CHIP_ROW / 2;
  const chip = svg
    .append('g')
    .attr('class', 'sequence-fit-chip')
    .attr('data-export-ignore', 'true')
    .attr('data-fit-chip', showAll ? 'full-width' : 'folded');
  chip
    .append('rect')
    .attr('x', left)
    .attr('y', cy - PILL_H / 2)
    .attr('width', stateW + sepW + actionW + PILL_PAD_X * 2)
    .attr('height', PILL_H)
    .attr('rx', PILL_H / 2)
    .attr('fill', palette.bg)
    .attr('stroke', palette.border)
    .attr('stroke-width', 1);
  const t = chip
    .append('text')
    .attr('x', left + PILL_PAD_X)
    .attr('y', cy)
    .attr('dominant-baseline', 'central')
    .attr('font-size', FONT_SIZE)
    .attr('font-family', FONT_FAMILY)
    .attr('pointer-events', 'none');
  t.append('tspan').attr('fill', palette.text).text(text.state);
  t.append('tspan').attr('fill', palette.textMuted).text(SEPARATOR);
  t.append('tspan')
    .attr('class', 'sequence-fit-chip-action')
    .attr('fill', palette.primary)
    .text(text.action);
  asButton(chip, `${text.state}. ${text.action}`, 'fit-chip', () =>
    onFitChange({ keepOpen: keep(), showAll: !showAll })
  );
}
