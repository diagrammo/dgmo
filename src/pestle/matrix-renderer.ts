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
import { FRAME_BODY_TOP } from '../utils/title-constants';
import { naturalCanvasWidth } from '../utils/fit-canvas';
import { DIAGRAM_PADDING, drawPestleTitle, pestleTitle } from './chrome';
import { type Dot, drawDot, layoutPestleKey, numberDots } from './key';
import type { ParsedPestle } from './types';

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
const DOTS_PER_ROW = Math.max(
  1,
  Math.floor((CELL_WIDTH - 2 * CELL_PADDING) / DOT_STEP)
);

const KEY_GAP = 16;
const UNPLACED_HEADING = 'Not placed: no impact or no likely';

export function renderPestleMatrix(
  container: HTMLElement,
  parsed: ParsedPestle,
  palette: PaletteColors,
  isDark: boolean,
  options?: { exportMode?: boolean }
): void {
  const title = pestleTitle(parsed);
  const dots = numberDots(
    parsed.sections,
    (f) => f.impact !== null && f.likely !== null
  );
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

  const key = layoutPestleKey(
    parsed.sections,
    dots,
    unplaced,
    UNPLACED_HEADING,
    GRID_WIDTH,
    palette,
    parsed.options['no-legend'] !== 'on'
  );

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
  const height = Math.ceil(key.bottom(legendTop) + DIAGRAM_PADDING);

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
        drawDot(cell, dot, x, y, DOT_RADIUS, DOT_FONT_SIZE, palette);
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

  key.draw(svg, left, legendTop);

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}
