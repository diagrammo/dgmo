// ============================================================
// PESTLE SVG Renderer — the grid view: one headed panel per section
// ============================================================
//
// 4 sections draw 2×2, 5–6 draw 3 across, 7–8 draw 4 across. Each panel sorts
// its factors by score (impact × likely), marks ▲ opportunity / ▼ threat and
// the factor's impact as three dots, and carries a for-against pressure bar
// under its header. The top three factors overall get a numbered badge.

import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import { growChartFrame } from '../utils/chart-frame';
import type { PaletteColors } from '../palettes';
import { contrastText, mix } from '../palettes/color-utils';
import { measureText, wrapTextToWidth } from '../utils/text-measure';
import {
  FRAME_BODY_TOP,
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import { naturalCanvasWidth } from '../utils/fit-canvas';
import { sectionPressure, sortByScore, topFactors } from './rank';
import type {
  ParsedPestle,
  PestleFactor,
  PestleSection,
  PestleTrend,
  PestleWhen,
} from './types';

export interface PestleRenderOptions {
  exportMode?: boolean;
}

const DIAGRAM_PADDING = 20;
const PANEL_WIDTH = 280;
const PANEL_GAP = 12;
const PANEL_RADIUS = 8;
const PANEL_PADDING = 12;
const HEADER_HEIGHT = 34;
const HEADER_FONT_SIZE = 13;
const HEADER_LINE_HEIGHT = 16;
const HEADER_COLOR_PCT = 38;
const ACRONYM_FONT_SIZE = 12;
const ACRONYM_GAP = 12;
const ACRONYM_LETTER_SPACING = 1.5;
// The for-against bar under each header.
const PRESSURE_HEIGHT = 6;
const PRESSURE_CAPTION_SIZE = 10;
const PRESSURE_CAPTION_HEIGHT = 14;
const PRESSURE_BLOCK = PRESSURE_CAPTION_HEIGHT + PRESSURE_HEIGHT + 10;
const FACTOR_FONT_SIZE = 13;
const FACTOR_LINE_HEIGHT = 18;
const FACTOR_GAP = 10;
const META_FONT_SIZE = 11;
const META_LINE_HEIGHT = 15;
const NOTE_FONT_SIZE = 11;
const NOTE_LINE_HEIGHT = 15;
// Left gutter: the ▲/▼ mark; right gutter: impact dots then the rank badge.
const MARK_SIZE = 9;
const MARK_GUTTER = 16;
const DOT_RADIUS = 2.6;
const DOT_STEP = 7;
const DOTS_WIDTH = 2 * DOT_STEP + 2 * DOT_RADIUS;
const BADGE_RADIUS = 7;
const BADGE_FONT_SIZE = 9;
const BADGE_GAP = 6;
const RIGHT_GUTTER = DOTS_WIDTH + BADGE_GAP + 2 * BADGE_RADIUS + 6;
const TEXT_WIDTH = PANEL_WIDTH - 2 * PANEL_PADDING - MARK_GUTTER - RIGHT_GUTTER;
const KEY_FONT_SIZE = 11;
const KEY_HEIGHT = 18;
const KEY_GAP = 14;
const EMPTY_TEXT = 'None listed';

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

interface FactorLayout {
  readonly factor: PestleFactor;
  readonly textLines: readonly string[];
  readonly meta: string | null;
  readonly noteLines: readonly string[];
  readonly height: number;
}

interface PanelLayout {
  readonly section: PestleSection;
  readonly headerLines: readonly string[];
  readonly headerHeight: number;
  readonly pressure: { forWeight: number; againstWeight: number } | null;
  readonly factors: readonly FactorLayout[];
  readonly height: number;
}

/** Columns for a section count: 2×2 for four, three across to six, then four. */
export function pestleColumns(count: number): number {
  if (count <= 3) return Math.max(count, 1);
  if (count === 4) return 2;
  if (count <= 6) return 3;
  return 4;
}

function metaText(factor: PestleFactor): string | null {
  const parts: string[] = [];
  if (factor.score !== null) parts.push(`score ${factor.score}`);
  if (factor.when !== null) parts.push(WHEN_TEXT[factor.when]);
  if (factor.trend !== null) parts.push(TREND_TEXT[factor.trend]);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function layoutFactor(factor: PestleFactor): FactorLayout {
  const wrapOpts = { hardBreak: true };
  const textLines = wrapTextToWidth(
    factor.text,
    FACTOR_FONT_SIZE,
    TEXT_WIDTH,
    wrapOpts
  );
  const meta = metaText(factor);
  const noteLines = factor.notes.flatMap((note) =>
    wrapTextToWidth(note, NOTE_FONT_SIZE, TEXT_WIDTH, wrapOpts)
  );
  return {
    factor,
    textLines,
    meta,
    noteLines,
    height:
      textLines.length * FACTOR_LINE_HEIGHT +
      (meta ? META_LINE_HEIGHT : 0) +
      noteLines.length * NOTE_LINE_HEIGHT,
  };
}

function layoutPanel(section: PestleSection): PanelLayout {
  const headerLines = wrapTextToWidth(
    section.label,
    HEADER_FONT_SIZE,
    PANEL_WIDTH - 2 * PANEL_PADDING,
    { bold: true, hardBreak: true }
  );
  const headerHeight =
    HEADER_HEIGHT + (headerLines.length - 1) * HEADER_LINE_HEIGHT;
  const weights = sectionPressure(section);
  const pressure =
    weights.forWeight + weights.againstWeight > 0 ? weights : null;
  const factors = sortByScore(section.factors).map(layoutFactor);
  const body =
    factors.length === 0
      ? FACTOR_LINE_HEIGHT
      : factors.reduce((sum, f) => sum + f.height, 0) +
        (factors.length - 1) * FACTOR_GAP;
  return {
    section,
    headerLines,
    headerHeight,
    pressure,
    factors,
    height:
      headerHeight + (pressure ? PRESSURE_BLOCK : 0) + 2 * PANEL_PADDING + body,
  };
}

/** ▲ pointing up for an opportunity, ▼ for a threat, centred on (cx, cy). */
function markPath(direction: 'up' | 'down', cx: number, cy: number): string {
  const h = MARK_SIZE * 0.87;
  const half = MARK_SIZE / 2;
  return direction === 'up'
    ? `M${cx},${cy - h / 2}L${cx + half},${cy + h / 2}L${cx - half},${cy + h / 2}Z`
    : `M${cx},${cy + h / 2}L${cx + half},${cy - h / 2}L${cx - half},${cy - h / 2}Z`;
}

export function renderPestle(
  container: HTMLElement,
  parsed: ParsedPestle,
  palette: PaletteColors,
  isDark: boolean,
  options?: PestleRenderOptions
): void {
  const hideTitle = parsed.options['no-title'] === 'on';
  // With no title written, the acronym is the title.
  const titleText = hideTitle ? null : (parsed.title ?? parsed.acronym);
  const acronymText =
    !hideTitle && parsed.title !== undefined ? parsed.acronym : null;

  const columns = pestleColumns(parsed.sections.length);
  const gridWidth = columns * PANEL_WIDTH + (columns - 1) * PANEL_GAP;
  const titleWidth = titleText
    ? measureText(titleText, TITLE_FONT_SIZE, { bold: true }) +
      (acronymText
        ? ACRONYM_GAP +
          measureText(acronymText, ACRONYM_FONT_SIZE, { bold: true }) +
          acronymText.length * ACRONYM_LETTER_SPACING
        : 0)
    : 0;
  const naturalWidth = Math.ceil(
    2 * DIAGRAM_PADDING + Math.max(gridWidth, titleWidth)
  );
  // A wider pane takes the pane's width so the grid centres in it (#2569).
  const width = naturalCanvasWidth(
    container,
    naturalWidth,
    options?.exportMode ?? false
  );
  const bodyShift = Math.floor((width - naturalWidth) / 2);
  const gridTop = titleText ? FRAME_BODY_TOP : DIAGRAM_PADDING;
  const gridLeft = DIAGRAM_PADDING + bodyShift;

  const panels = parsed.sections.map(layoutPanel);
  const rows = Math.ceil(panels.length / columns);
  const rowHeights: number[] = [];
  for (let r = 0; r < rows; r++) {
    rowHeights.push(
      Math.max(
        ...panels.slice(r * columns, (r + 1) * columns).map((p) => p.height)
      )
    );
  }
  const rowY: number[] = [];
  let y = gridTop;
  for (const h of rowHeights) {
    rowY.push(y);
    y += h + PANEL_GAP;
  }
  const gridBottom = y - PANEL_GAP;
  const keyY = gridBottom + KEY_GAP;
  const height = Math.ceil(keyY + KEY_HEIGHT + DIAGRAM_PADDING);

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

  // Keeps its columns on a phone: the same layout, scaled whole by its viewBox.
  const containerWidth = container.getBoundingClientRect().width;
  if (containerWidth > 0 && containerWidth < naturalWidth) {
    svg.attr('width', '100%').attr('height', null);
  }

  if (titleText) {
    const title = svg
      .append('text')
      .attr('class', 'chart-title')
      .attr('data-line-number', parsed.titleLineNumber ?? 0)
      .attr('x', DIAGRAM_PADDING)
      .attr('y', TITLE_Y)
      .attr('font-size', TITLE_FONT_SIZE)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .attr('fill', palette.text)
      .text(titleText);
    if (acronymText) {
      title
        .append('tspan')
        .attr('class', 'pestle-acronym')
        .attr('dx', ACRONYM_GAP)
        .attr('font-size', ACRONYM_FONT_SIZE)
        .attr('font-weight', 'bold')
        .attr('letter-spacing', ACRONYM_LETTER_SPACING)
        .attr('fill', palette.textMuted)
        .text(acronymText);
    }
  }

  const panelFill = isDark
    ? mix(palette.surface, palette.bg, 50)
    : mix(palette.surface, palette.bg, 30);
  const forColor = palette.colors.green;
  const againstColor = palette.colors.red;
  const dotOff = mix(palette.textMuted, panelFill, 25);
  const top = topFactors(parsed.sections);

  panels.forEach((panel, index) => {
    const section = panel.section;
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = gridLeft + column * (PANEL_WIDTH + PANEL_GAP);
    const py = rowY[row]!;
    const ph = rowHeights[row]!;

    const g = svg
      .append('g')
      .attr('class', 'pestle-panel')
      .attr('data-section', section.key)
      .attr('data-line-number', section.lineNumber);

    g.append('rect')
      .attr('x', x)
      .attr('y', py)
      .attr('width', PANEL_WIDTH)
      .attr('height', ph)
      .attr('rx', PANEL_RADIUS)
      .attr('fill', panelFill);

    // Rounded on top only, so the band meets the panel body in a straight edge.
    const bandFill = mix(section.color, panelFill, HEADER_COLOR_PCT);
    const r = PANEL_RADIUS;
    const right = x + PANEL_WIDTH;
    const bandBottom = py + panel.headerHeight;
    g.append('path')
      .attr('class', 'pestle-header')
      .attr(
        'd',
        `M${x},${bandBottom}V${py + r}Q${x},${py} ${x + r},${py}H${right - r}Q${right},${py} ${right},${py + r}V${bandBottom}Z`
      )
      .attr('fill', bandFill);
    const labelColor = contrastText(
      bandFill,
      palette.textOnFillLight,
      palette.textOnFillDark
    );
    panel.headerLines.forEach((line, lineIndex) => {
      g.append('text')
        .attr('x', x + PANEL_PADDING)
        .attr('y', py + HEADER_HEIGHT / 2 + lineIndex * HEADER_LINE_HEIGHT)
        .attr('dominant-baseline', 'central')
        .attr('font-size', HEADER_FONT_SIZE)
        .attr('font-weight', 'bold')
        .attr('fill', labelColor)
        .text(line);
    });

    let cursorY = bandBottom + PANEL_PADDING;
    const innerLeft = x + PANEL_PADDING;
    const innerWidth = PANEL_WIDTH - 2 * PANEL_PADDING;

    if (panel.pressure) {
      const { forWeight, againstWeight } = panel.pressure;
      const total = forWeight + againstWeight;
      const pg = g.append('g').attr('class', 'pestle-pressure');
      const captionY = cursorY + PRESSURE_CAPTION_HEIGHT / 2;
      pg.append('text')
        .attr('x', innerLeft)
        .attr('y', captionY)
        .attr('dominant-baseline', 'central')
        .attr('font-size', PRESSURE_CAPTION_SIZE)
        .attr('fill', palette.textMuted)
        .text(`For ${forWeight}`);
      pg.append('text')
        .attr('x', innerLeft + innerWidth)
        .attr('y', captionY)
        .attr('text-anchor', 'end')
        .attr('dominant-baseline', 'central')
        .attr('font-size', PRESSURE_CAPTION_SIZE)
        .attr('fill', palette.textMuted)
        .text(`Against ${againstWeight}`);
      const barY = cursorY + PRESSURE_CAPTION_HEIGHT;
      const forWidth = (innerWidth * forWeight) / total;
      pg.append('rect')
        .attr('class', 'pestle-pressure-track')
        .attr('x', innerLeft)
        .attr('y', barY)
        .attr('width', innerWidth)
        .attr('height', PRESSURE_HEIGHT)
        .attr('rx', PRESSURE_HEIGHT / 2)
        .attr('fill', againstColor);
      if (forWeight > 0) {
        pg.append('rect')
          .attr('class', 'pestle-pressure-for')
          .attr('x', innerLeft)
          .attr('y', barY)
          .attr('width', forWidth)
          .attr('height', PRESSURE_HEIGHT)
          .attr('rx', PRESSURE_HEIGHT / 2)
          .attr('fill', forColor);
      }
      cursorY += PRESSURE_BLOCK;
    }

    if (panel.factors.length === 0) {
      g.append('text')
        .attr('class', 'pestle-empty')
        .attr('x', innerLeft)
        .attr('y', cursorY + FACTOR_LINE_HEIGHT / 2)
        .attr('dominant-baseline', 'central')
        .attr('font-size', FACTOR_FONT_SIZE)
        .attr('font-style', 'italic')
        .attr('fill', palette.textMuted)
        .text(EMPTY_TEXT);
      return;
    }

    const markX = innerLeft + MARK_SIZE / 2;
    const textX = innerLeft + MARK_GUTTER;
    const badgeX = x + PANEL_WIDTH - PANEL_PADDING - BADGE_RADIUS;
    const dotsRight = badgeX - BADGE_RADIUS - BADGE_GAP;

    for (const layout of panel.factors) {
      const factor = layout.factor;
      const fg = g
        .append('g')
        .attr('class', 'pestle-factor')
        .attr('data-line-number', factor.lineNumber)
        .attr('data-direction', factor.direction);
      if (factor.score !== null) fg.attr('data-score', factor.score);
      const firstY = cursorY + FACTOR_LINE_HEIGHT / 2;

      if (factor.direction !== 'neutral') {
        const up = factor.direction === 'opportunity';
        fg.append('path')
          .attr('class', 'pestle-mark')
          .attr('d', markPath(up ? 'up' : 'down', markX, firstY))
          .attr('fill', up ? forColor : againstColor);
      }

      if (factor.impact !== null) {
        const dots = fg.append('g').attr('class', 'pestle-impact');
        for (let d = 0; d < 3; d++) {
          dots
            .append('circle')
            .attr('cx', dotsRight - DOT_RADIUS - (2 - d) * DOT_STEP)
            .attr('cy', firstY)
            .attr('r', DOT_RADIUS)
            .attr('fill', d < factor.impact ? section.color : dotOff);
        }
      }

      const rank = top.get(factor.id);
      if (rank !== undefined) {
        const badge = fg.append('g').attr('class', 'pestle-top');
        badge
          .append('circle')
          .attr('cx', badgeX)
          .attr('cy', firstY)
          .attr('r', BADGE_RADIUS)
          .attr('fill', palette.text);
        badge
          .append('text')
          .attr('x', badgeX)
          .attr('y', firstY)
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'central')
          .attr('font-size', BADGE_FONT_SIZE)
          .attr('font-weight', 'bold')
          .attr('fill', palette.bg)
          .text(String(rank));
      }

      for (const line of layout.textLines) {
        fg.append('text')
          .attr('x', textX)
          .attr('y', cursorY + FACTOR_LINE_HEIGHT / 2)
          .attr('dominant-baseline', 'central')
          .attr('font-size', FACTOR_FONT_SIZE)
          .attr('fill', palette.text)
          .text(line);
        cursorY += FACTOR_LINE_HEIGHT;
      }
      if (layout.meta) {
        fg.append('text')
          .attr('class', 'pestle-meta')
          .attr('x', textX)
          .attr('y', cursorY + META_LINE_HEIGHT / 2)
          .attr('dominant-baseline', 'central')
          .attr('font-size', META_FONT_SIZE)
          .attr('fill', palette.textMuted)
          .text(layout.meta);
        cursorY += META_LINE_HEIGHT;
      }
      for (const line of layout.noteLines) {
        fg.append('text')
          .attr('class', 'pestle-note')
          .attr('x', textX)
          .attr('y', cursorY + NOTE_LINE_HEIGHT / 2)
          .attr('dominant-baseline', 'central')
          .attr('font-size', NOTE_FONT_SIZE)
          .attr('font-style', 'italic')
          .attr('fill', palette.textMuted)
          .text(line);
        cursorY += NOTE_LINE_HEIGHT;
      }
      cursorY += FACTOR_GAP;
    }
  });

  drawKey(
    svg,
    gridLeft,
    keyY + KEY_HEIGHT / 2,
    palette,
    forColor,
    againstColor
  );

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}

/** One line under the grid saying what the marks mean. */
function drawKey(
  svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>,
  left: number,
  cy: number,
  palette: PaletteColors,
  forColor: string,
  againstColor: string
): void {
  const key = svg.append('g').attr('class', 'pestle-key');
  let x = left;
  const label = (text: string): void => {
    key
      .append('text')
      .attr('x', x)
      .attr('y', cy)
      .attr('dominant-baseline', 'central')
      .attr('font-size', KEY_FONT_SIZE)
      .attr('fill', palette.textMuted)
      .text(text);
    x += measureText(text, KEY_FONT_SIZE) + 16;
  };
  key
    .append('path')
    .attr('d', markPath('up', x + MARK_SIZE / 2, cy))
    .attr('fill', forColor);
  x += MARK_SIZE + 5;
  label('Opportunity');
  key
    .append('path')
    .attr('d', markPath('down', x + MARK_SIZE / 2, cy))
    .attr('fill', againstColor);
  x += MARK_SIZE + 5;
  label('Threat');
  for (let d = 0; d < 3; d++) {
    key
      .append('circle')
      .attr('cx', x + DOT_RADIUS + d * DOT_STEP)
      .attr('cy', cy)
      .attr('r', DOT_RADIUS)
      .attr('fill', palette.textMuted);
  }
  x += DOTS_WIDTH + 5;
  label('Impact');
  key
    .append('circle')
    .attr('cx', x + BADGE_RADIUS)
    .attr('cy', cy)
    .attr('r', BADGE_RADIUS)
    .attr('fill', palette.text);
  key
    .append('text')
    .attr('x', x + BADGE_RADIUS)
    .attr('y', cy)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', BADGE_FONT_SIZE)
    .attr('font-weight', 'bold')
    .attr('fill', palette.bg)
    .text('1');
  x += 2 * BADGE_RADIUS + 5;
  label('Top three by score (impact × likely)');
}
