// ============================================================
// Drawing a label the author broke with `\n` (spec §1.18, decision #129,
// #3504). The escape is read by `splitLabelBreaks`; this draws the lines as
// tspans under one <text>, so a renderer that drew `.text(label)` swaps in
// `setLabelText(sel, label)` and keeps its own x, y and anchor.
// ============================================================

import type { D3Sel } from './legend-types';
import { splitLabelBreaks } from './text-measure';

/** The default advance from one line to the next, in em. */
export const LABEL_LINE_ADVANCE_EM = 1.2;

export interface LabelLinesOptions {
  /** Line advance in em (default `LABEL_LINE_ADVANCE_EM`). */
  advanceEm?: number;
  /**
   * Where the block sits against the <text>'s own y: `middle` centres the
   * lines on it (the default), `top` puts the first line there, `bottom` the
   * last.
   */
  align?: 'middle' | 'top' | 'bottom';
}

/**
 * Draw `lines` into `text`: one line as plain text, more as tspans that each
 * restart at the <text>'s x.
 */
export function appendTextLines(
  text: D3Sel,
  lines: readonly string[],
  opts: LabelLinesOptions = {}
): D3Sel {
  if (lines.length <= 1) return text.text(lines[0] ?? '');
  const advance = opts.advanceEm ?? LABEL_LINE_ADVANCE_EM;
  const align = opts.align ?? 'middle';
  const first =
    align === 'top'
      ? 0
      : align === 'bottom'
        ? -(lines.length - 1) * advance
        : (-(lines.length - 1) / 2) * advance;
  const x = text.attr('x') ?? 0;
  text.text(null);
  lines.forEach((line, i) => {
    text
      .append('tspan')
      .attr('x', x)
      .attr('dy', `${i === 0 ? first : advance}em`)
      .text(line);
  });
  return text;
}

/** `.text(label)`, with each `\n` the author typed drawn as a line break. */
export function setLabelText(
  text: D3Sel,
  label: string,
  opts: LabelLinesOptions = {}
): D3Sel {
  return appendTextLines(text, splitLabelBreaks(label), opts);
}

/** How many lines a label draws on before any wrapping. */
export function labelLineCount(label: string): number {
  return splitLabelBreaks(label).length;
}
