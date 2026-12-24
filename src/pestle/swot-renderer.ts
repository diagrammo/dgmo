// ============================================================
// PESTLE SVG Renderer — `view: swot`: the outside factors as the O and T of
// a SWOT
// ============================================================
//
// Four panels, 2×2, in SWOT's order: Strengths and Weaknesses on top,
// Opportunities and Threats below. A PESTLE looks only outside the
// organisation, so Strengths and Weaknesses draw empty, saying so. The
// Opportunities panel takes every `+` factor scoring PESTLE_SWOT_CUTOFF or
// more across all sections, the Threats panel every `-` factor that does,
// each sorted by score. Each factor is tagged by its section's letter, in the
// section's colour; a key under the panels names the letters.

import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import { growChartFrame } from '../utils/chart-frame';
import type { PaletteColors } from '../palettes';
import { contrastText, mix } from '../palettes/color-utils';
import { measureText, wrapTextToWidth } from '../utils/text-measure';
import { FRAME_BODY_TOP } from '../utils/title-constants';
import { naturalCanvasWidth } from '../utils/fit-canvas';
import {
  DIAGRAM_PADDING,
  drawPestleTitle,
  factorMeta,
  pestleTitle,
  type PestleSvg,
} from './chrome';
import { PESTLE_SWOT_CUTOFF, swotFactors } from './rank';
import type {
  ParsedPestle,
  PestleFactor,
  PestleSection,
  PestleSectionKey,
} from './types';

export interface PestleSwotRenderOptions {
  exportMode?: boolean;
}

type SwotQuadrant = 'strengths' | 'weaknesses' | 'opportunities' | 'threats';

// SWOT's own panel labels and colours (swot/parser.ts), in its S W / O T order.
const QUADRANTS: readonly {
  readonly key: SwotQuadrant;
  readonly label: string;
  readonly color: 'green' | 'yellow' | 'blue' | 'red';
}[] = [
  { key: 'strengths', label: 'Strengths', color: 'green' },
  { key: 'weaknesses', label: 'Weaknesses', color: 'yellow' },
  { key: 'opportunities', label: 'Opportunities', color: 'blue' },
  { key: 'threats', label: 'Threats', color: 'red' },
];

/** The letter each section stands for in the acronym. */
const SECTION_LETTER: Readonly<Record<PestleSectionKey, string>> = {
  political: 'P',
  economic: 'E',
  social: 'S',
  technological: 'T',
  legal: 'L',
  environmental: 'E',
  ethical: 'E',
  demographic: 'D',
};

const INTERNAL_TEXT = 'Internal: not in a PESTLE';
const EMPTY_TEXT = `None scoring ${PESTLE_SWOT_CUTOFF} or more`;

const PANEL_WIDTH = 300;
const PANEL_GAP = 12;
const PANEL_RADIUS = 8;
const PANEL_PADDING = 12;
const HEADER_HEIGHT = 34;
const HEADER_FONT_SIZE = 13;
// The header tint of a filled panel, and the fainter one of an empty S or W.
const HEADER_COLOR_PCT = 38;
const INTERNAL_COLOR_PCT = 16;
const INTERNAL_DASH = '4 3';
const FACTOR_FONT_SIZE = 13;
const FACTOR_LINE_HEIGHT = 18;
const FACTOR_GAP = 10;
const META_FONT_SIZE = 11;
const META_LINE_HEIGHT = 15;
// The section letter, a small rounded tag left of the factor text.
const TAG_WIDTH = 18;
const TAG_HEIGHT = 16;
const TAG_RADIUS = 4;
const TAG_FONT_SIZE = 10;
const TAG_GAP = 8;
const TEXT_WIDTH = PANEL_WIDTH - 2 * PANEL_PADDING - TAG_WIDTH - TAG_GAP;
const KEY_FONT_SIZE = 11;
const KEY_HEIGHT = 18;
const KEY_GAP = 14;
const KEY_ENTRY_GAP = 16;

interface FactorLayout {
  readonly factor: PestleFactor;
  readonly section: PestleSection;
  readonly textLines: readonly string[];
  readonly meta: string | null;
  readonly height: number;
}

interface PanelLayout {
  readonly key: SwotQuadrant;
  readonly label: string;
  readonly color: string;
  /** Null for Strengths and Weaknesses, which a PESTLE cannot fill. */
  readonly factors: readonly FactorLayout[] | null;
  readonly height: number;
}

function layoutFactor(
  factor: PestleFactor,
  section: PestleSection
): FactorLayout {
  const textLines = wrapTextToWidth(factor.text, FACTOR_FONT_SIZE, TEXT_WIDTH, {
    hardBreak: true,
  });
  const meta = factorMeta(factor);
  return {
    factor,
    section,
    textLines,
    meta,
    height:
      Math.max(textLines.length * FACTOR_LINE_HEIGHT, TAG_HEIGHT) +
      (meta ? META_LINE_HEIGHT : 0),
  };
}

function layoutPanels(
  parsed: ParsedPestle,
  palette: PaletteColors
): PanelLayout[] {
  const sectionOf = new Map(parsed.sections.map((s) => [s.key, s] as const));
  return QUADRANTS.map((q) => {
    const color = palette.colors[q.color];
    if (q.key === 'strengths' || q.key === 'weaknesses') {
      return {
        key: q.key,
        label: q.label,
        color,
        factors: null,
        height: HEADER_HEIGHT + 2 * PANEL_PADDING + FACTOR_LINE_HEIGHT,
      };
    }
    const direction = q.key === 'opportunities' ? 'opportunity' : 'threat';
    const factors = swotFactors(parsed.sections, direction).map((f) =>
      layoutFactor(f, sectionOf.get(f.sectionKey)!)
    );
    const body =
      factors.length === 0
        ? FACTOR_LINE_HEIGHT
        : factors.reduce((sum, f) => sum + f.height, 0) +
          (factors.length - 1) * FACTOR_GAP;
    return {
      key: q.key,
      label: q.label,
      color,
      factors,
      height: HEADER_HEIGHT + 2 * PANEL_PADDING + body,
    };
  });
}

export function renderPestleSwot(
  container: HTMLElement,
  parsed: ParsedPestle,
  palette: PaletteColors,
  isDark: boolean,
  options?: PestleSwotRenderOptions
): void {
  const title = pestleTitle(parsed);
  const panels = layoutPanels(parsed, palette);
  const shown = panels.flatMap((p) => p.factors ?? []);
  const directed = parsed.sections
    .flatMap((s) => s.factors)
    .filter((f) => f.direction !== 'neutral').length;
  const keySections = parsed.sections.filter((s) =>
    shown.some((f) => f.section.key === s.key)
  );

  const gridWidth = 2 * PANEL_WIDTH + PANEL_GAP;
  const naturalWidth = Math.ceil(
    2 * DIAGRAM_PADDING + Math.max(gridWidth, title.width)
  );
  // A wider pane takes the pane's width so the panels centre in it (#2569).
  const width = naturalCanvasWidth(
    container,
    naturalWidth,
    options?.exportMode ?? false
  );
  const bodyShift = Math.floor((width - naturalWidth) / 2);
  const gridTop = title.text ? FRAME_BODY_TOP : DIAGRAM_PADDING;
  const gridLeft = DIAGRAM_PADDING + bodyShift;
  const rowHeights = [
    Math.max(panels[0]!.height, panels[1]!.height),
    Math.max(panels[2]!.height, panels[3]!.height),
  ];
  const gridBottom = gridTop + rowHeights[0]! + PANEL_GAP + rowHeights[1]!;
  const keyY = gridBottom + KEY_GAP;
  const keyLines = keySections.length > 0 ? 2 : 1;
  const height = Math.ceil(keyY + keyLines * KEY_HEIGHT + DIAGRAM_PADDING);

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

  // Keeps its 2×2 on a phone: the same layout, scaled whole by its viewBox.
  const containerWidth = container.getBoundingClientRect().width;
  if (containerWidth > 0 && containerWidth < naturalWidth) {
    svg.attr('width', '100%').attr('height', null);
  }

  drawPestleTitle(svg, parsed, title, palette);

  const panelFill = isDark
    ? mix(palette.surface, palette.bg, 50)
    : mix(palette.surface, palette.bg, 30);
  const swot = svg.append('g').attr('class', 'pestle-swot');

  panels.forEach((panel, index) => {
    const x = gridLeft + (index % 2) * (PANEL_WIDTH + PANEL_GAP);
    const y = index < 2 ? gridTop : gridTop + rowHeights[0]! + PANEL_GAP;
    const h = rowHeights[index < 2 ? 0 : 1]!;
    const internal = panel.factors === null;
    const g = swot
      .append('g')
      .attr('class', 'pestle-swot-panel')
      .attr('data-quadrant', panel.key);

    const body = g
      .append('rect')
      .attr('x', x)
      .attr('y', y)
      .attr('width', PANEL_WIDTH)
      .attr('height', h)
      .attr('rx', PANEL_RADIUS)
      .attr('fill', internal ? 'none' : panelFill);
    if (internal) {
      body
        .attr('stroke', mix(palette.textMuted, palette.bg, 45))
        .attr('stroke-dasharray', INTERNAL_DASH);
    }

    // Rounded on top only, so the band meets the panel body in a straight edge.
    const bandFill = mix(
      panel.color,
      internal ? palette.bg : panelFill,
      internal ? INTERNAL_COLOR_PCT : HEADER_COLOR_PCT
    );
    const r = PANEL_RADIUS;
    const right = x + PANEL_WIDTH;
    const bandBottom = y + HEADER_HEIGHT;
    g.append('path')
      .attr('class', 'pestle-header')
      .attr(
        'd',
        `M${x},${bandBottom}V${y + r}Q${x},${y} ${x + r},${y}H${right - r}Q${right},${y} ${right},${y + r}V${bandBottom}Z`
      )
      .attr('fill', bandFill);
    g.append('text')
      .attr('x', x + PANEL_PADDING)
      .attr('y', y + HEADER_HEIGHT / 2)
      .attr('dominant-baseline', 'central')
      .attr('font-size', HEADER_FONT_SIZE)
      .attr('font-weight', 'bold')
      .attr(
        'fill',
        internal
          ? palette.textMuted
          : contrastText(
              bandFill,
              palette.textOnFillLight,
              palette.textOnFillDark
            )
      )
      .text(panel.label);

    let cursorY = bandBottom + PANEL_PADDING;
    const innerLeft = x + PANEL_PADDING;

    if (panel.factors === null || panel.factors.length === 0) {
      g.append('text')
        .attr('class', internal ? 'pestle-swot-internal' : 'pestle-empty')
        .attr('x', innerLeft)
        .attr('y', cursorY + FACTOR_LINE_HEIGHT / 2)
        .attr('dominant-baseline', 'central')
        .attr('font-size', FACTOR_FONT_SIZE)
        .attr('font-style', 'italic')
        .attr('fill', palette.textMuted)
        .text(internal ? INTERNAL_TEXT : EMPTY_TEXT);
      return;
    }

    const textX = innerLeft + TAG_WIDTH + TAG_GAP;
    for (const layout of panel.factors) {
      const { factor, section } = layout;
      const fg = g
        .append('g')
        .attr('class', 'pestle-factor')
        .attr('data-line-number', factor.lineNumber)
        .attr('data-direction', factor.direction)
        .attr('data-section', section.key)
        .attr('data-score', factor.score);
      drawLetterTag(
        fg,
        innerLeft,
        cursorY + FACTOR_LINE_HEIGHT / 2,
        section,
        palette
      );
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
      cursorY += FACTOR_GAP;
    }
  });

  drawKey(svg, gridLeft, keyY, keySections, directed - shown.length, palette);

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}

type Group = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

/** The section's letter in a small tag of its colour, left edge at `x`. */
function drawLetterTag(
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

/**
 * Under the panels: the letters drawn, each with its section's name, then a
 * line saying what made the cut and how many factors fell below it.
 */
function drawKey(
  svg: PestleSvg,
  left: number,
  top: number,
  sections: readonly PestleSection[],
  below: number,
  palette: PaletteColors
): void {
  const key = svg.append('g').attr('class', 'pestle-key');
  let cy = top + KEY_HEIGHT / 2;
  if (sections.length > 0) {
    let x = left;
    for (const section of sections) {
      drawLetterTag(key, x, cy, section, palette);
      x += TAG_WIDTH + 5;
      key
        .append('text')
        .attr('x', x)
        .attr('y', cy)
        .attr('dominant-baseline', 'central')
        .attr('font-size', KEY_FONT_SIZE)
        .attr('fill', palette.textMuted)
        .text(section.label);
      x += measureText(section.label, KEY_FONT_SIZE) + KEY_ENTRY_GAP;
    }
    cy += KEY_HEIGHT;
  }
  const cut = `Opportunities and threats scoring ${PESTLE_SWOT_CUTOFF} or more (impact × likely)`;
  const leftOut =
    below > 0 ? `; ${below} below ${PESTLE_SWOT_CUTOFF} left out` : '';
  key
    .append('text')
    .attr('class', 'pestle-swot-cutoff')
    .attr('x', left)
    .attr('y', cy)
    .attr('dominant-baseline', 'central')
    .attr('font-size', KEY_FONT_SIZE)
    .attr('fill', palette.textMuted)
    .text(cut + leftOut);
}
