// ============================================================
// PESTLE — what every view draws the same way: the title with its acronym,
// and the ▲/▼ direction mark
// ============================================================

import type * as d3Selection from 'd3-selection';
import type { PaletteColors } from '../palettes';
import { measureText } from '../utils/text-measure';
import {
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import type { ParsedPestle } from './types';

export const DIAGRAM_PADDING = 20;
export const MARK_SIZE = 9;
const ACRONYM_FONT_SIZE = 12;
const ACRONYM_GAP = 12;
const ACRONYM_LETTER_SPACING = 1.5;

export type PestleSvg = d3Selection.Selection<
  SVGSVGElement,
  unknown,
  null,
  undefined
>;

export interface PestleTitle {
  /** Null under `no-title`. With no title written, the acronym is the title. */
  readonly text: string | null;
  /** Drawn beside a written title; null otherwise. */
  readonly acronym: string | null;
  /** Width the title line needs, 0 when there is none. */
  readonly width: number;
}

export function pestleTitle(parsed: ParsedPestle): PestleTitle {
  const hideTitle = parsed.options['no-title'] === 'on';
  const text = hideTitle ? null : (parsed.title ?? parsed.acronym);
  const acronym =
    !hideTitle && parsed.title !== undefined ? parsed.acronym : null;
  const width = text
    ? measureText(text, TITLE_FONT_SIZE, { bold: true }) +
      (acronym
        ? ACRONYM_GAP +
          measureText(acronym, ACRONYM_FONT_SIZE, { bold: true }) +
          acronym.length * ACRONYM_LETTER_SPACING
        : 0)
    : 0;
  return { text, acronym, width };
}

export function drawPestleTitle(
  svg: PestleSvg,
  parsed: ParsedPestle,
  title: PestleTitle,
  palette: PaletteColors
): void {
  if (!title.text) return;
  const text = svg
    .append('text')
    .attr('class', 'chart-title')
    .attr('data-line-number', parsed.titleLineNumber ?? 0)
    .attr('x', DIAGRAM_PADDING)
    .attr('y', TITLE_Y)
    .attr('font-size', TITLE_FONT_SIZE)
    .attr('font-weight', TITLE_FONT_WEIGHT)
    .attr('fill', palette.text)
    .text(title.text);
  if (title.acronym) {
    text
      .append('tspan')
      .attr('class', 'pestle-acronym')
      .attr('dx', ACRONYM_GAP)
      .attr('font-size', ACRONYM_FONT_SIZE)
      .attr('font-weight', 'bold')
      .attr('letter-spacing', ACRONYM_LETTER_SPACING)
      .attr('fill', palette.textMuted)
      .text(title.acronym);
  }
}

/** ▲ pointing up for an opportunity, ▼ for a threat, centred on (cx, cy). */
export function markPath(
  direction: 'up' | 'down',
  cx: number,
  cy: number
): string {
  const h = MARK_SIZE * 0.87;
  const half = MARK_SIZE / 2;
  return direction === 'up'
    ? `M${cx},${cy - h / 2}L${cx + half},${cy + h / 2}L${cx - half},${cy + h / 2}Z`
    : `M${cx},${cy + h / 2}L${cx + half},${cy - h / 2}L${cx - half},${cy - h / 2}Z`;
}
