// ============================================================
// PESTLE SVG Renderer — `view: ranked`: every factor in one table, by score
// ============================================================
//
// A table for reports: one row per factor across all sections, sorted by
// score (impact × likely), highest first. Columns: rank, score, the section's
// letter, the factor (with its notes), its direction, when it bites and its
// trend. Tied scores share a rank; an unscored factor comes last, with no rank.
// A key under the table names the letters drawn.

import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import { growChartFrame } from '../utils/chart-frame';
import type { PaletteColors } from '../palettes';
import { mix } from '../palettes/color-utils';
import { measureText, wrapTextToWidth } from '../utils/text-measure';
import { FRAME_BODY_TOP } from '../utils/title-constants';
import { naturalCanvasWidth } from '../utils/fit-canvas';
import {
  DIAGRAM_PADDING,
  drawLetterTag,
  drawPestleTitle,
  MARK_SIZE,
  markPath,
  pestleTitle,
  TAG_WIDTH,
  type PestleSvg,
} from './chrome';
import { rankedFactors, type RankedFactor } from './rank';
import type {
  ParsedPestle,
  PestleDirection,
  PestleSection,
  PestleTrend,
  PestleWhen,
} from './types';

export interface PestleRankedRenderOptions {
  exportMode?: boolean;
}

type ColumnKey =
  'rank' | 'score' | 'letter' | 'factor' | 'direction' | 'when' | 'trend';

const COLUMNS: readonly {
  readonly key: ColumnKey;
  readonly label: string;
  readonly width: number;
  readonly align: 'start' | 'middle';
}[] = [
  { key: 'rank', label: 'Rank', width: 52, align: 'middle' },
  { key: 'score', label: 'Score', width: 56, align: 'middle' },
  { key: 'letter', label: '', width: 40, align: 'middle' },
  { key: 'factor', label: 'Factor', width: 300, align: 'start' },
  { key: 'direction', label: 'Direction', width: 118, align: 'start' },
  { key: 'when', label: 'When', width: 92, align: 'start' },
  { key: 'trend', label: 'Trend', width: 76, align: 'start' },
];

const DIRECTION_TEXT: Readonly<Record<PestleDirection, string>> = {
  opportunity: 'Opportunity',
  threat: 'Threat',
  neutral: 'Neutral',
};
const WHEN_TEXT: Readonly<Record<PestleWhen, string>> = {
  now: 'Now',
  '1-3y': '1–3 years',
  '3-5y': '3–5 years',
};
const TREND_TEXT: Readonly<Record<PestleTrend, string>> = {
  new: 'New',
  up: 'Rising',
  down: 'Easing',
  stable: 'Steady',
};
/** A cell with nothing to say: no score, no rank, no `when:` or `trend:`. */
const NONE = '—';
const EMPTY_TEXT = 'None listed';

const CELL_PADDING = 10;
const TABLE_RADIUS = 8;
const HEADER_HEIGHT = 32;
const HEADER_FONT_SIZE = 12;
const ROW_PADDING = 9;
const FACTOR_FONT_SIZE = 13;
const FACTOR_LINE_HEIGHT = 18;
const NOTE_FONT_SIZE = 11;
const NOTE_LINE_HEIGHT = 15;
const MARK_GAP = 6;
const KEY_FONT_SIZE = 11;
const KEY_HEIGHT = 18;
const KEY_GAP = 14;
const KEY_ENTRY_GAP = 16;
const HEADER_TINT_PCT = 14;
const STRIPE_PCT = 45;

const TABLE_WIDTH = COLUMNS.reduce((sum, c) => sum + c.width, 0);
const FACTOR_TEXT_WIDTH =
  COLUMNS.find((c) => c.key === 'factor')!.width - 2 * CELL_PADDING;

interface RowLayout {
  readonly row: RankedFactor;
  readonly section: PestleSection;
  readonly textLines: readonly string[];
  readonly noteLines: readonly string[];
  readonly height: number;
}

function layoutRow(row: RankedFactor, section: PestleSection): RowLayout {
  const wrapOpts = { hardBreak: true };
  const textLines = wrapTextToWidth(
    row.factor.text,
    FACTOR_FONT_SIZE,
    FACTOR_TEXT_WIDTH,
    wrapOpts
  );
  const noteLines = row.factor.notes.flatMap((note) =>
    wrapTextToWidth(note, NOTE_FONT_SIZE, FACTOR_TEXT_WIDTH, wrapOpts)
  );
  return {
    row,
    section,
    textLines,
    noteLines,
    height:
      2 * ROW_PADDING +
      textLines.length * FACTOR_LINE_HEIGHT +
      noteLines.length * NOTE_LINE_HEIGHT,
  };
}

/** Left edge of each column, from the table's left edge. */
function columnLefts(left: number): Readonly<Record<ColumnKey, number>> {
  const lefts = {} as Record<ColumnKey, number>;
  let x = left;
  for (const c of COLUMNS) {
    lefts[c.key] = x;
    x += c.width;
  }
  return lefts;
}

export function renderPestleRanked(
  container: HTMLElement,
  parsed: ParsedPestle,
  palette: PaletteColors,
  isDark: boolean,
  options?: PestleRankedRenderOptions
): void {
  const title = pestleTitle(parsed);
  const sectionOf = new Map(parsed.sections.map((s) => [s.key, s] as const));
  const rows = rankedFactors(parsed.sections).map((r) =>
    layoutRow(r, sectionOf.get(r.factor.sectionKey)!)
  );
  const keySections = parsed.sections.filter((s) => s.factors.length > 0);

  const naturalWidth = Math.ceil(
    2 * DIAGRAM_PADDING + Math.max(TABLE_WIDTH, title.width)
  );
  // A wider pane takes the pane's width so the table centres in it (#2569).
  const width = naturalCanvasWidth(
    container,
    naturalWidth,
    options?.exportMode ?? false
  );
  const bodyShift = Math.floor((width - naturalWidth) / 2);
  const tableTop = title.text ? FRAME_BODY_TOP : DIAGRAM_PADDING;
  const tableLeft = DIAGRAM_PADDING + bodyShift;
  const bodyHeight =
    rows.length === 0
      ? 2 * ROW_PADDING + FACTOR_LINE_HEIGHT
      : rows.reduce((sum, r) => sum + r.height, 0);
  const tableBottom = tableTop + HEADER_HEIGHT + bodyHeight;
  const keyY = tableBottom + KEY_GAP;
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

  // Keeps its columns on a phone: the same layout, scaled whole by its viewBox.
  const containerWidth = container.getBoundingClientRect().width;
  if (containerWidth > 0 && containerWidth < naturalWidth) {
    svg.attr('width', '100%').attr('height', null);
  }

  drawPestleTitle(svg, parsed, title, palette);

  const lefts = columnLefts(tableLeft);
  const rule = mix(palette.textMuted, palette.bg, 30);
  const stripe = isDark
    ? mix(palette.surface, palette.bg, STRIPE_PCT + 5)
    : mix(palette.surface, palette.bg, STRIPE_PCT);
  const table = svg.append('g').attr('class', 'pestle-ranked');

  // The table's outline, rounded, with the header band inside it.
  table
    .append('rect')
    .attr('class', 'pestle-ranked-frame')
    .attr('x', tableLeft)
    .attr('y', tableTop)
    .attr('width', TABLE_WIDTH)
    .attr('height', tableBottom - tableTop)
    .attr('rx', TABLE_RADIUS)
    .attr('fill', palette.bg)
    .attr('stroke', rule);
  const r = TABLE_RADIUS;
  const right = tableLeft + TABLE_WIDTH;
  const headerBottom = tableTop + HEADER_HEIGHT;
  table
    .append('path')
    .attr('class', 'pestle-header')
    .attr(
      'd',
      `M${tableLeft},${headerBottom}V${tableTop + r}Q${tableLeft},${tableTop} ${tableLeft + r},${tableTop}H${right - r}Q${right},${tableTop} ${right},${tableTop + r}V${headerBottom}Z`
    )
    .attr('fill', mix(palette.textMuted, palette.bg, HEADER_TINT_PCT));

  const header = table.append('g').attr('class', 'pestle-ranked-head');
  for (const c of COLUMNS) {
    if (!c.label) continue;
    header
      .append('text')
      .attr('data-column', c.key)
      .attr(
        'x',
        c.align === 'middle'
          ? lefts[c.key] + c.width / 2
          : lefts[c.key] + CELL_PADDING
      )
      .attr('y', tableTop + HEADER_HEIGHT / 2)
      .attr('text-anchor', c.align)
      .attr('dominant-baseline', 'central')
      .attr('font-size', HEADER_FONT_SIZE)
      .attr('font-weight', 'bold')
      .attr('fill', palette.text)
      .text(c.label);
  }

  if (rows.length === 0) {
    table
      .append('text')
      .attr('class', 'pestle-empty')
      .attr('x', lefts.factor + CELL_PADDING)
      .attr('y', headerBottom + ROW_PADDING + FACTOR_LINE_HEIGHT / 2)
      .attr('dominant-baseline', 'central')
      .attr('font-size', FACTOR_FONT_SIZE)
      .attr('font-style', 'italic')
      .attr('fill', palette.textMuted)
      .text(EMPTY_TEXT);
  }

  let rowTop = headerBottom;
  rows.forEach((layout, index) => {
    const { row, section } = layout;
    const { factor } = row;
    const g = table
      .append('g')
      .attr('class', 'pestle-factor')
      .attr('data-line-number', factor.lineNumber)
      .attr('data-direction', factor.direction)
      .attr('data-section', section.key);
    if (factor.score !== null) g.attr('data-score', factor.score);
    if (row.rank !== null) g.attr('data-rank', row.rank);

    const last = index === rows.length - 1;
    if (index % 2 === 1) {
      // Inset by the outline; on the last row its bottom corners follow the
      // table's rounded ones.
      const sl = tableLeft + 1;
      const sr = right - 1;
      const sb = rowTop + layout.height - 1;
      const cr = r - 1;
      g.append('path')
        .attr('class', 'pestle-ranked-stripe')
        .attr(
          'd',
          last
            ? `M${sl},${rowTop}H${sr}V${sb - cr}Q${sr},${sb} ${sr - cr},${sb}H${sl + cr}Q${sl},${sb} ${sl},${sb - cr}Z`
            : `M${sl},${rowTop}H${sr}V${rowTop + layout.height}H${sl}Z`
        )
        .attr('fill', stripe);
    }
    if (index > 0) {
      g.append('line')
        .attr('x1', tableLeft)
        .attr('x2', right)
        .attr('y1', rowTop)
        .attr('y2', rowTop)
        .attr('stroke', rule);
    }

    const firstY = rowTop + ROW_PADDING + FACTOR_LINE_HEIGHT / 2;
    const cell = (key: ColumnKey, text: string, cls: string, muted = false) => {
      const c = COLUMNS.find((col) => col.key === key)!;
      g.append('text')
        .attr('class', cls)
        .attr(
          'x',
          c.align === 'middle'
            ? lefts[key] + c.width / 2
            : lefts[key] + CELL_PADDING
        )
        .attr('y', firstY)
        .attr('text-anchor', c.align)
        .attr('dominant-baseline', 'central')
        .attr('font-size', FACTOR_FONT_SIZE)
        .attr('font-weight', key === 'rank' && !muted ? 'bold' : null)
        .attr('fill', muted ? palette.textMuted : palette.text)
        .text(text);
    };

    cell(
      'rank',
      row.rank === null ? NONE : String(row.rank),
      'pestle-ranked-rank',
      row.rank === null
    );
    cell(
      'score',
      factor.score === null ? NONE : String(factor.score),
      'pestle-ranked-score',
      factor.score === null
    );
    drawLetterTag(
      g,
      lefts.letter + (COLUMNS[2]!.width - TAG_WIDTH) / 2,
      firstY,
      section,
      palette
    );

    let cursorY = rowTop + ROW_PADDING;
    for (const line of layout.textLines) {
      g.append('text')
        .attr('class', 'pestle-ranked-text')
        .attr('x', lefts.factor + CELL_PADDING)
        .attr('y', cursorY + FACTOR_LINE_HEIGHT / 2)
        .attr('dominant-baseline', 'central')
        .attr('font-size', FACTOR_FONT_SIZE)
        .attr('fill', palette.text)
        .text(line);
      cursorY += FACTOR_LINE_HEIGHT;
    }
    for (const line of layout.noteLines) {
      g.append('text')
        .attr('class', 'pestle-note')
        .attr('x', lefts.factor + CELL_PADDING)
        .attr('y', cursorY + NOTE_LINE_HEIGHT / 2)
        .attr('dominant-baseline', 'central')
        .attr('font-size', NOTE_FONT_SIZE)
        .attr('fill', palette.textMuted)
        .text(line);
      cursorY += NOTE_LINE_HEIGHT;
    }

    // Direction: the grid's ▲ / ▼ in its for and against colours, then a word.
    let dirX = lefts.direction + CELL_PADDING;
    if (factor.direction !== 'neutral') {
      const up = factor.direction === 'opportunity';
      g.append('path')
        .attr('class', 'pestle-mark')
        .attr('d', markPath(up ? 'up' : 'down', dirX + MARK_SIZE / 2, firstY))
        .attr('fill', up ? palette.colors.green : palette.colors.red);
      dirX += MARK_SIZE + MARK_GAP;
    }
    g.append('text')
      .attr('class', 'pestle-ranked-direction')
      .attr('x', dirX)
      .attr('y', firstY)
      .attr('dominant-baseline', 'central')
      .attr('font-size', FACTOR_FONT_SIZE)
      .attr(
        'fill',
        factor.direction === 'neutral' ? palette.textMuted : palette.text
      )
      .text(DIRECTION_TEXT[factor.direction]);

    cell(
      'when',
      factor.when === null ? NONE : WHEN_TEXT[factor.when],
      'pestle-ranked-when',
      factor.when === null
    );
    cell(
      'trend',
      factor.trend === null ? NONE : TREND_TEXT[factor.trend],
      'pestle-ranked-trend',
      factor.trend === null
    );

    rowTop += layout.height;
  });

  drawKey(svg, tableLeft, keyY, keySections, palette);

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}

/**
 * Under the table: the letters drawn, each with its section's name, then a
 * line saying how the rows are ordered.
 */
function drawKey(
  svg: PestleSvg,
  left: number,
  top: number,
  sections: readonly PestleSection[],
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
  key
    .append('text')
    .attr('class', 'pestle-ranked-order')
    .attr('x', left)
    .attr('y', cy)
    .attr('dominant-baseline', 'central')
    .attr('font-size', KEY_FONT_SIZE)
    .attr('fill', palette.textMuted)
    .text(
      'Sorted by score (impact × likely), highest first; tied scores share a rank, unscored factors come last'
    );
}
