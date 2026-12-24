// ============================================================
// PESTLE SVG Renderer — `view: matrix`: impact against likelihood
// ============================================================
//
// A 3×3 grid, likelihood across (low → high) and impact up (low → high). The
// high-high cell is "Act now". Every scored factor is a numbered dot in its
// section's colour, in the cell its impact and likely put it in; a threat gets
// a dashed ring. Numbers follow the score sort every view shares, so 1 is the
// highest score. A numbered key under the grid names each dot; a factor with
// no impact or no likely has no cell and is listed below the key.

import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import { growChartFrame } from '../utils/chart-frame';
import type { PaletteColors } from '../palettes';
import { contrastText, mix } from '../palettes/color-utils';
import { measureText, wrapTextToWidth } from '../utils/text-measure';
import { FRAME_BODY_TOP } from '../utils/title-constants';
import { naturalCanvasWidth } from '../utils/fit-canvas';
import { DIAGRAM_PADDING, drawPestleTitle, pestleTitle } from './chrome';
import { compareByScore } from './rank';
import type { ParsedPestle, PestleFactor, PestleSection } from './types';

const LEVEL_WORDS = ['Low', 'Medium', 'High'] as const;
const ACT_NOW_TEXT = 'Act now';

// The grid: an axis gutter on the left, three columns of cells, axis labels below.
const AXIS_GUTTER = 84;
const AXIS_TITLE_SIZE = 12;
const AXIS_LABEL_SIZE = 11;
const CELL_WIDTH = 176;
const CELL_GAP = 4;
const CELL_RADIUS = 6;
const CELL_PADDING = 12;
const CELL_LABEL_HEIGHT = 18;
const CELL_MIN_HEIGHT = 96;
const ACT_NOW_SIZE = 11;
const ACT_NOW_PCT = 26;
const BOTTOM_AXIS = 44;
const GRID_WIDTH = AXIS_GUTTER + 3 * CELL_WIDTH + 2 * CELL_GAP;

// The numbered dots.
const DOT_RADIUS = 11;
const DOT_STEP = 30;
const DOT_FONT_SIZE = 10;
const RING_GAP = 3.5;
const RING_DASH = '3 2';
const DOTS_PER_ROW = Math.max(
  1,
  Math.floor((CELL_WIDTH - 2 * CELL_PADDING) / DOT_STEP)
);

// The key: a legend line, then the numbered entries in columns.
const KEY_GAP = 16;
const LEGEND_FONT_SIZE = 11;
const LEGEND_HEIGHT = 20;
const LEGEND_SWATCH = 5;
const LEGEND_ITEM_GAP = 16;
const KEY_COLUMN_GAP = 20;
const KEY_DOT_RADIUS = 8;
const KEY_DOT_FONT_SIZE = 8;
const KEY_TEXT_INSET = 2 * KEY_DOT_RADIUS + 12;
const KEY_FONT_SIZE = 12;
const KEY_LINE_HEIGHT = 16;
const KEY_ENTRY_GAP = 6;
const UNPLACED_HEADING = 'Not placed: no impact or no likely';
const UNPLACED_FONT_SIZE = 11;

interface Dot {
  readonly factor: PestleFactor;
  readonly section: PestleSection;
  readonly number: number;
}

interface KeyEntry {
  readonly dot: Dot;
  readonly lines: readonly string[];
  readonly height: number;
}

/** The scored factors in score order, numbered from 1. */
function matrixDots(sections: readonly PestleSection[]): Dot[] {
  const bySection = new Map<string, PestleSection>();
  for (const section of sections) {
    for (const factor of section.factors) bySection.set(factor.id, section);
  }
  return sections
    .flatMap((s) => s.factors)
    .filter((f) => f.impact !== null && f.likely !== null)
    .sort(compareByScore)
    .map((factor, i) => ({
      factor,
      section: bySection.get(factor.id)!,
      number: i + 1,
    }));
}

/** Two key columns once there are more than three entries. */
function keyColumns(count: number): number {
  return count > 3 ? 2 : 1;
}

export function renderPestleMatrix(
  container: HTMLElement,
  parsed: ParsedPestle,
  palette: PaletteColors,
  isDark: boolean,
  options?: { exportMode?: boolean }
): void {
  const title = pestleTitle(parsed);
  const dots = matrixDots(parsed.sections);
  const unplaced = parsed.sections
    .flatMap((s) => s.factors)
    .filter((f) => f.impact === null || f.likely === null)
    .sort((a, b) => a.order - b.order);

  // Dots per cell, keyed impact-likely.
  const cells = new Map<string, Dot[]>();
  for (const dot of dots) {
    const key = `${dot.factor.impact}-${dot.factor.likely}`;
    const list = cells.get(key) ?? [];
    list.push(dot);
    cells.set(key, list);
  }
  const fullest = Math.max(0, ...[...cells.values()].map((l) => l.length));
  const dotRows = Math.max(1, Math.ceil(fullest / DOTS_PER_ROW));
  const cellHeight = Math.max(
    CELL_MIN_HEIGHT,
    2 * CELL_PADDING + CELL_LABEL_HEIGHT + dotRows * DOT_STEP
  );

  // The key's entries, column-major so 1, 2, 3 read down the first column.
  const columns = keyColumns(dots.length);
  const columnWidth =
    (GRID_WIDTH - (columns - 1) * KEY_COLUMN_GAP) / Math.max(columns, 1);
  const entries: KeyEntry[] = dots.map((dot) => {
    const lines = wrapTextToWidth(
      dot.factor.text,
      KEY_FONT_SIZE,
      columnWidth - KEY_TEXT_INSET,
      { hardBreak: true }
    );
    const height = Math.max(
      lines.length * KEY_LINE_HEIGHT,
      2 * KEY_DOT_RADIUS + 2
    );
    return { dot, lines, height };
  });
  const perColumn = Math.ceil(entries.length / columns);
  const keyColumnsList: KeyEntry[][] = [];
  for (let c = 0; c < columns; c++) {
    keyColumnsList.push(entries.slice(c * perColumn, (c + 1) * perColumn));
  }
  const columnHeight = (list: readonly KeyEntry[]): number =>
    list.reduce((sum, e) => sum + e.height, 0) +
    Math.max(0, list.length - 1) * KEY_ENTRY_GAP;
  const entriesHeight = Math.max(0, ...keyColumnsList.map(columnHeight));

  const unplacedLines = unplaced.map((f) =>
    wrapTextToWidth(f.text, UNPLACED_FONT_SIZE, GRID_WIDTH - 12, {
      hardBreak: true,
    })
  );
  const unplacedHeight =
    unplaced.length === 0
      ? 0
      : KEY_GAP +
        KEY_LINE_HEIGHT +
        unplacedLines.reduce((sum, l) => sum + l.length * KEY_LINE_HEIGHT, 0);

  // The legend: one swatch per section, then the threat ring.
  const legendItems = [
    ...parsed.sections.map((s) => ({ kind: 'section' as const, section: s })),
    { kind: 'threat' as const },
  ];
  const legendItemWidth = (item: (typeof legendItems)[number]): number =>
    item.kind === 'section'
      ? 2 * LEGEND_SWATCH +
        6 +
        measureText(item.section.label, LEGEND_FONT_SIZE)
      : 2 * (LEGEND_SWATCH + RING_GAP) +
        6 +
        measureText('Threat', LEGEND_FONT_SIZE);
  const legendRows: (typeof legendItems)[] = [[]];
  let rowWidth = 0;
  for (const item of legendItems) {
    const w = legendItemWidth(item);
    const row = legendRows[legendRows.length - 1]!;
    if (row.length > 0 && rowWidth + LEGEND_ITEM_GAP + w > GRID_WIDTH) {
      legendRows.push([item]);
      rowWidth = w;
    } else {
      rowWidth += (row.length > 0 ? LEGEND_ITEM_GAP : 0) + w;
      row.push(item);
    }
  }

  const naturalWidth = Math.ceil(
    2 * DIAGRAM_PADDING + Math.max(GRID_WIDTH, title.width)
  );
  const width = naturalCanvasWidth(
    container,
    naturalWidth,
    options?.exportMode ?? false
  );
  const bodyShift = Math.floor((width - naturalWidth) / 2);
  const left = DIAGRAM_PADDING + bodyShift;
  const gridTop = title.text ? FRAME_BODY_TOP : DIAGRAM_PADDING;
  const cellsLeft = left + AXIS_GUTTER;
  const cellsHeight = 3 * cellHeight + 2 * CELL_GAP;
  const legendTop = gridTop + cellsHeight + BOTTOM_AXIS + KEY_GAP;
  const entriesTop = legendTop + legendRows.length * LEGEND_HEIGHT + 8;
  const unplacedTop = entriesTop + entriesHeight;
  const height = Math.ceil(unplacedTop + unplacedHeight + DIAGRAM_PADDING);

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

  // Keeps its shape on a phone: the same layout, scaled whole by its viewBox.
  const containerWidth = container.getBoundingClientRect().width;
  if (containerWidth > 0 && containerWidth < naturalWidth) {
    svg.attr('width', '100%').attr('height', null);
  }

  drawPestleTitle(svg, parsed, title, palette);

  const cellFill = isDark
    ? mix(palette.surface, palette.bg, 50)
    : mix(palette.surface, palette.bg, 30);
  const actNowFill = mix(palette.colors.red, cellFill, ACT_NOW_PCT);
  const ringColor = palette.text;

  const matrix = svg.append('g').attr('class', 'pestle-matrix');

  // Cells: row 0 is impact high, column 0 is likely low.
  for (let row = 0; row < 3; row++) {
    const impact = 3 - row;
    for (let col = 0; col < 3; col++) {
      const likely = col + 1;
      const actNow = impact === 3 && likely === 3;
      const cx = cellsLeft + col * (CELL_WIDTH + CELL_GAP);
      const cy = gridTop + row * (cellHeight + CELL_GAP);
      const fill = actNow ? actNowFill : cellFill;
      const cell = matrix
        .append('g')
        .attr('class', actNow ? 'pestle-cell pestle-act-now' : 'pestle-cell')
        .attr('data-impact', impact)
        .attr('data-likely', likely);
      cell
        .append('rect')
        .attr('x', cx)
        .attr('y', cy)
        .attr('width', CELL_WIDTH)
        .attr('height', cellHeight)
        .attr('rx', CELL_RADIUS)
        .attr('fill', fill);
      if (actNow) {
        cell
          .append('text')
          .attr('class', 'pestle-act-now-label')
          .attr('x', cx + CELL_PADDING)
          .attr('y', cy + CELL_PADDING + CELL_LABEL_HEIGHT / 2 - 4)
          .attr('dominant-baseline', 'central')
          .attr('font-size', ACT_NOW_SIZE)
          .attr('font-weight', 'bold')
          .attr(
            'fill',
            contrastText(fill, palette.textOnFillLight, palette.textOnFillDark)
          )
          .text(ACT_NOW_TEXT);
      }

      const list = cells.get(`${impact}-${likely}`) ?? [];
      list.forEach((dot, i) => {
        const dotRow = Math.floor(i / DOTS_PER_ROW);
        const inRow = Math.min(
          DOTS_PER_ROW,
          list.length - dotRow * DOTS_PER_ROW
        );
        const rowWidth = inRow * DOT_STEP;
        const x =
          cx +
          (CELL_WIDTH - rowWidth) / 2 +
          (i % DOTS_PER_ROW) * DOT_STEP +
          DOT_STEP / 2;
        const y =
          cy +
          CELL_PADDING +
          CELL_LABEL_HEIGHT +
          dotRow * DOT_STEP +
          DOT_STEP / 2;
        drawDot(cell, dot, x, y, DOT_RADIUS, DOT_FONT_SIZE, palette, ringColor);
      });
    }
  }

  // Axes: impact up the left, likelihood along the bottom.
  const axis = svg.append('g').attr('class', 'pestle-axes');
  for (let row = 0; row < 3; row++) {
    axis
      .append('text')
      .attr('x', cellsLeft - 10)
      .attr('y', gridTop + row * (cellHeight + CELL_GAP) + cellHeight / 2)
      .attr('text-anchor', 'end')
      .attr('dominant-baseline', 'central')
      .attr('font-size', AXIS_LABEL_SIZE)
      .attr('fill', palette.textMuted)
      .text(LEVEL_WORDS[2 - row]!);
  }
  const impactX = left + AXIS_TITLE_SIZE;
  const impactY = gridTop + cellsHeight / 2;
  axis
    .append('text')
    .attr('class', 'pestle-axis-title')
    .attr('x', impactX)
    .attr('y', impactY)
    .attr('transform', `rotate(-90 ${impactX} ${impactY})`)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', AXIS_TITLE_SIZE)
    .attr('font-weight', 'bold')
    .attr('fill', palette.text)
    .text('Impact');
  const labelsY = gridTop + cellsHeight + 14;
  for (let col = 0; col < 3; col++) {
    axis
      .append('text')
      .attr('x', cellsLeft + col * (CELL_WIDTH + CELL_GAP) + CELL_WIDTH / 2)
      .attr('y', labelsY)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('font-size', AXIS_LABEL_SIZE)
      .attr('fill', palette.textMuted)
      .text(LEVEL_WORDS[col]!);
  }
  axis
    .append('text')
    .attr('class', 'pestle-axis-title')
    .attr('x', cellsLeft + (3 * CELL_WIDTH + 2 * CELL_GAP) / 2)
    .attr('y', labelsY + 20)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', AXIS_TITLE_SIZE)
    .attr('font-weight', 'bold')
    .attr('fill', palette.text)
    .text('Likelihood');

  // The key.
  const key = svg.append('g').attr('class', 'pestle-key');
  legendRows.forEach((row, r) => {
    let x = left;
    const y = legendTop + r * LEGEND_HEIGHT + LEGEND_HEIGHT / 2;
    for (const item of row) {
      if (item.kind === 'section') {
        key
          .append('circle')
          .attr('class', 'pestle-legend-section')
          .attr('cx', x + LEGEND_SWATCH)
          .attr('cy', y)
          .attr('r', LEGEND_SWATCH)
          .attr('fill', item.section.color);
        key
          .append('text')
          .attr('x', x + 2 * LEGEND_SWATCH + 6)
          .attr('y', y)
          .attr('dominant-baseline', 'central')
          .attr('font-size', LEGEND_FONT_SIZE)
          .attr('fill', palette.textMuted)
          .text(item.section.label);
      } else {
        const r0 = LEGEND_SWATCH + RING_GAP;
        key
          .append('circle')
          .attr('cx', x + r0)
          .attr('cy', y)
          .attr('r', LEGEND_SWATCH)
          .attr('fill', palette.textMuted);
        key
          .append('circle')
          .attr('cx', x + r0)
          .attr('cy', y)
          .attr('r', r0)
          .attr('fill', 'none')
          .attr('stroke', ringColor)
          .attr('stroke-width', 1.2)
          .attr('stroke-dasharray', RING_DASH);
        key
          .append('text')
          .attr('x', x + 2 * r0 + 6)
          .attr('y', y)
          .attr('dominant-baseline', 'central')
          .attr('font-size', LEGEND_FONT_SIZE)
          .attr('fill', palette.textMuted)
          .text('Threat');
      }
      x += legendItemWidth(item) + LEGEND_ITEM_GAP;
    }
  });

  keyColumnsList.forEach((list, c) => {
    const x = left + c * (columnWidth + KEY_COLUMN_GAP);
    let y = entriesTop;
    for (const entry of list) {
      const eg = key
        .append('g')
        .attr('class', 'pestle-key-entry')
        .attr('data-number', entry.dot.number)
        .attr('data-line-number', entry.dot.factor.lineNumber);
      const firstY = y + Math.max(KEY_LINE_HEIGHT, 2 * KEY_DOT_RADIUS + 2) / 2;
      drawDot(
        eg,
        entry.dot,
        x + KEY_DOT_RADIUS + RING_GAP,
        firstY,
        KEY_DOT_RADIUS,
        KEY_DOT_FONT_SIZE,
        palette,
        ringColor
      );
      entry.lines.forEach((line, i) => {
        eg.append('text')
          .attr('x', x + KEY_TEXT_INSET)
          .attr('y', firstY + i * KEY_LINE_HEIGHT)
          .attr('dominant-baseline', 'central')
          .attr('font-size', KEY_FONT_SIZE)
          .attr('fill', palette.text)
          .text(line);
      });
      y += entry.height + KEY_ENTRY_GAP;
    }
  });

  if (unplaced.length > 0) {
    let y = unplacedTop + KEY_GAP + KEY_LINE_HEIGHT / 2;
    key
      .append('text')
      .attr('class', 'pestle-unplaced-heading')
      .attr('x', left)
      .attr('y', y)
      .attr('dominant-baseline', 'central')
      .attr('font-size', UNPLACED_FONT_SIZE)
      .attr('font-weight', 'bold')
      .attr('fill', palette.textMuted)
      .text(UNPLACED_HEADING);
    unplaced.forEach((factor, i) => {
      const ug = key
        .append('g')
        .attr('class', 'pestle-unplaced')
        .attr('data-line-number', factor.lineNumber);
      for (const line of unplacedLines[i]!) {
        y += KEY_LINE_HEIGHT;
        ug.append('text')
          .attr('x', left + 12)
          .attr('y', y)
          .attr('dominant-baseline', 'central')
          .attr('font-size', UNPLACED_FONT_SIZE)
          .attr('fill', palette.textMuted)
          .text(line);
      }
    });
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}

/** A numbered dot in its section colour; a threat adds a dashed ring. */
function drawDot(
  parent: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  dot: Dot,
  x: number,
  y: number,
  radius: number,
  fontSize: number,
  palette: PaletteColors,
  ringColor: string
): void {
  const g = parent
    .append('g')
    .attr('class', 'pestle-dot')
    .attr('data-number', dot.number)
    .attr('data-direction', dot.factor.direction)
    .attr('data-section', dot.section.key)
    .attr('data-line-number', dot.factor.lineNumber);
  g.append('circle')
    .attr('cx', x)
    .attr('cy', y)
    .attr('r', radius)
    .attr('fill', dot.section.color);
  if (dot.factor.direction === 'threat') {
    g.append('circle')
      .attr('class', 'pestle-threat-ring')
      .attr('cx', x)
      .attr('cy', y)
      .attr('r', radius + RING_GAP)
      .attr('fill', 'none')
      .attr('stroke', ringColor)
      .attr('stroke-width', 1.4)
      .attr('stroke-dasharray', RING_DASH);
  }
  g.append('text')
    .attr('x', x)
    .attr('y', y)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', fontSize)
    .attr('font-weight', 'bold')
    .attr(
      'fill',
      contrastText(
        dot.section.color,
        palette.textOnFillLight,
        palette.textOnFillDark
      )
    )
    .text(String(dot.number));
}
