// ============================================================
// PESTLE — what every view draws the same way: the title with its acronym,
// the ▲/▼ direction mark, a factor's meta line and its section-letter tag
// ============================================================

import type * as d3Selection from 'd3-selection';
import type { PaletteColors } from '../palettes';
import { contrastText } from '../palettes/color-utils';
import { measureText } from '../utils/text-measure';
import {
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import type {
  ParsedPestle,
  PestleFactor,
  PestleSection,
  PestleSectionKey,
  PestleTrend,
  PestleWhen,
} from './types';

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

const WHEN_TEXT: Readonly<Record<PestleWhen, string>> = {
  now: 'now',
  '1-3y': 'in 1–3 years',
  '3-5y': 'in 3–5 years',
};
const TREND_TEXT: Readonly<Record<PestleTrend, string>> = {
  new: 'new',
  up: 'rising',
  down: 'easing',
  stable: 'steady',
};

/** A factor's meta line: `score 4 · in 1–3 years · new`, or null. */
export function factorMeta(factor: PestleFactor): string | null {
  const parts: string[] = [];
  if (factor.score !== null) parts.push(`score ${factor.score}`);
  if (factor.when !== null) parts.push(WHEN_TEXT[factor.when]);
  if (factor.trend !== null) parts.push(TREND_TEXT[factor.trend]);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** The letter each section stands for in the acronym. */
export const SECTION_LETTER: Readonly<Record<PestleSectionKey, string>> = {
  political: 'P',
  economic: 'E',
  social: 'S',
  technological: 'T',
  legal: 'L',
  environmental: 'E',
  ethical: 'E',
  demographic: 'D',
};

// The section letter, a small rounded tag in the section's colour.
export const TAG_WIDTH = 18;
export const TAG_HEIGHT = 16;
const TAG_RADIUS = 4;
const TAG_FONT_SIZE = 10;

type Group = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

/** The section's letter in a small tag of its colour, left edge at `x`. */
export function drawLetterTag(
  g: Group,
  x: number,
  cy: number,
  section: PestleSection,
  palette: PaletteColors
): void {
  const tag = g
    .append('g')
    .attr('class', 'pestle-letter')
    .attr('data-section', section.key);
  tag
    .append('rect')
    .attr('x', x)
    .attr('y', cy - TAG_HEIGHT / 2)
    .attr('width', TAG_WIDTH)
    .attr('height', TAG_HEIGHT)
    .attr('rx', TAG_RADIUS)
    .attr('fill', section.color);
  tag
    .append('text')
    .attr('x', x + TAG_WIDTH / 2)
    .attr('y', cy)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', TAG_FONT_SIZE)
    .attr('font-weight', 'bold')
    .attr(
      'fill',
      contrastText(
        section.color,
        palette.textOnFillLight,
        palette.textOnFillDark
      )
    )
    .text(SECTION_LETTER[section.key]);
}
