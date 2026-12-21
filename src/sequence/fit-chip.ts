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
import type { D3Sel } from '../utils/legend-types';
import { chipAdvance, chipRow, drawPill } from './view-chip';
import { asButton } from './legend-hide';

/** The reader's fit state, as `onFitChange` reports it. */
interface FitState {
  keepOpen: Set<number>;
  showAll: boolean;
}

interface FitChipOptions {
  svg: D3Sel;
  /** Groups fit folded, in the order it folded them. */
  folded: readonly number[];
  /** Laid out under the reader's Show all. */
  showAll: boolean;
  /** Groups the reader opened. */
  keepOpen: ReadonlySet<number>;
  palette: PaletteColors;
  /** Absent: draw the chip as markup, with no listeners (an embed). */
  onFitChange?: (fit: FitState) => void;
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
    const group = svg
      .selectAll<SVGGElement, unknown>(
        `.participant[data-group-line="${line}"]`
      )
      .attr('data-fit-folded-group', '');
    if (onFitChange)
      group.on('click.fit', (event: Event) => {
        event.stopPropagation();
        onFitChange({ keepOpen: keep().add(line), showAll: false });
      });
  }

  const text = fitChipText(folded.length, showAll);
  if (!text) return;
  const row = chipRow(svg);
  if (!row) return;
  const { g: chip, width } = drawPill(
    svg,
    row,
    { state: text.state, action: text.action },
    'sequence-fit-chip',
    palette
  );
  chip.attr('data-fit-chip', showAll ? 'full-width' : 'folded');
  chipAdvance(svg, width);
  chip
    .select('.sequence-chip-action')
    .attr('class', 'sequence-fit-chip-action');
  if (!onFitChange) {
    // Markup for a host that wires the tap: it survives export, and says
    // what a tap does the way a fold toggle's data attributes do.
    chip
      .attr('data-export-ignore', null)
      .attr('data-fit-action', showAll ? 'fit-again' : 'show-all')
      .attr('role', 'button')
      .attr('tabindex', '0')
      .attr('aria-label', `${text.state}. ${text.action}`);
    return;
  }
  asButton(chip, `${text.state}. ${text.action}`, 'fit-chip', () =>
    onFitChange({ keepOpen: keep(), showAll: !showAll })
  );
}
