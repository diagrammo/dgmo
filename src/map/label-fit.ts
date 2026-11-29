// Fitting a map's author text to the canvas (#2453): the title, and the
// collision-managed POI and route labels. Each is wrapped at word breaks first
// and ends in `…` only when the lines it is allowed still do not hold it.
import { fitWrapped, measureText } from '../utils/text-measure';
import { TITLE_FONT_SIZE, TITLE_SIDE_PAD } from '../utils/title-constants';
import { SUBTITLE_FONT_SIZE } from '../utils/chart-frame';

/** Lines a map title, or its subtitle, may wrap to before it is cut. */
export const MAP_TITLE_MAX_LINES = 2;

/**
 * Widest a POI or route label may run, as a fraction of the canvas width and
 * between two floors. A POI or route label is laid out as ONE line by every
 * placement path (inline, leader column, spiderfy stack, edge ride-on), so
 * past this width it is cut, never wrapped.
 */
const LABEL_MAX_FRAC = 0.4;
const LABEL_MAX_MIN = 120;
const LABEL_MAX_MAX = 320;

export function mapLabelMaxWidth(canvasWidth: number): number {
  return Math.max(
    LABEL_MAX_MIN,
    Math.min(LABEL_MAX_MAX, canvasWidth * LABEL_MAX_FRAC)
  );
}

/** A label that fits is returned as it is; a wider one is cut at a word break
 *  (a hard break only inside one over-long word) and ends in `…`. */
export function fitMapLabel(
  text: string,
  fontSize: number,
  maxWidth: number
): string {
  if (measureText(text, fontSize) <= maxWidth) return text;
  return (
    fitWrapped(text, maxWidth, fontSize, fontSize, 1, { bold: false })
      .lines[0] ?? text
  );
}

/** The title's drawn lines: one when it fits the canvas less the side pads,
 *  else wrapped to {@link MAP_TITLE_MAX_LINES}, the last ending in `…` if even
 *  those do not hold it. */
export function fitMapTitle(title: string, canvasWidth: number): string[] {
  const maxWidth = Math.max(0, canvasWidth - 2 * TITLE_SIDE_PAD);
  if (measureText(title, TITLE_FONT_SIZE, { bold: true }) <= maxWidth)
    return [title];
  return fitWrapped(
    title,
    maxWidth,
    TITLE_FONT_SIZE,
    TITLE_FONT_SIZE,
    MAP_TITLE_MAX_LINES,
    { bold: true }
  ).lines;
}

/** The subtitle's drawn lines, by the title's rule at the subtitle's size and
 *  regular weight. */
export function fitMapSubtitle(
  subtitle: string,
  canvasWidth: number
): string[] {
  const maxWidth = Math.max(0, canvasWidth - 2 * TITLE_SIDE_PAD);
  if (measureText(subtitle, SUBTITLE_FONT_SIZE) <= maxWidth) return [subtitle];
  return fitWrapped(
    subtitle,
    maxWidth,
    SUBTITLE_FONT_SIZE,
    SUBTITLE_FONT_SIZE,
    MAP_TITLE_MAX_LINES,
    { bold: false }
  ).lines;
}
