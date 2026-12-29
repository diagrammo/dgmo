// ============================================================
// PESTLE — the numbered dots and the key under them, shared by
// `view: matrix` and `view: radar`
// ============================================================
//
// A dot is a factor drawn as a disc in its section's colour, carrying its
// number; a threat adds a dashed ring. Numbers follow the score sort every
// view shares, so 1 is the highest score. The key is a legend of the section
// colours and the threat ring, then one numbered entry per dot (two columns
// past three entries, numbers reading down the first), then — when a view
// could not place some factors — a list of them under a heading.

import type * as d3Selection from 'd3-selection';
import type { PaletteColors } from '../palettes';
import { contrastText } from '../palettes/color-utils';
import { measureText, wrapTextToWidth } from '../utils/text-measure';
import type { PestleSvg } from './chrome';
import { compareByScore } from './rank';
import type { PestleFactor, PestleSection } from './types';

const RING_GAP = 3.5;
const RING_DASH = '3 2';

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
const UNPLACED_FONT_SIZE = 11;

export interface Dot {
  readonly factor: PestleFactor;
  readonly section: PestleSection;
  readonly number: number;
}

interface KeyEntry {
  readonly dot: Dot;
  readonly lines: readonly string[];
  readonly height: number;
}

type Parent = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

/** The factors `include` keeps, in score order, numbered from 1. */
export function numberDots(
  sections: readonly PestleSection[],
  include: (factor: PestleFactor) => boolean
): Dot[] {
  const bySection = new Map<string, PestleSection>();
  for (const section of sections) {
    for (const factor of section.factors) bySection.set(factor.id, section);
  }
  return sections
    .flatMap((s) => s.factors)
    .filter(include)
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

interface PestleKey {
  /** The key's bottom edge when its legend line starts at `top`. */
  bottom(top: number): number;
  draw(svg: PestleSvg, left: number, top: number): void;
}

/**
 * Lays out the key `width` wide: the legend, the numbered entries, and — when
 * `unplaced` is not empty — those factors listed under `unplacedHeading`.
 */
export function layoutPestleKey(
  sections: readonly PestleSection[],
  dots: readonly Dot[],
  unplaced: readonly PestleFactor[],
  unplacedHeading: string,
  width: number,
  palette: PaletteColors,
  /** False under `no-legend` (§1.9): the numbered entries stay, the legend goes. */
  showLegend = true
): PestleKey {
  const ringColor = palette.text;

  // The entries, column-major so 1, 2, 3 read down the first column.
  const columns = keyColumns(dots.length);
  const columnWidth =
    (width - (columns - 1) * KEY_COLUMN_GAP) / Math.max(columns, 1);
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
    wrapTextToWidth(f.text, UNPLACED_FONT_SIZE, width - 12, {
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
    ...sections.map((s) => ({ kind: 'section' as const, section: s })),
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
  const legendRows: (typeof legendItems)[] = showLegend ? [[]] : [];
  let rowWidth = 0;
  for (const item of showLegend ? legendItems : []) {
    const w = legendItemWidth(item);
    const row = legendRows[legendRows.length - 1]!;
    if (row.length > 0 && rowWidth + LEGEND_ITEM_GAP + w > width) {
      legendRows.push([item]);
      rowWidth = w;
    } else {
      rowWidth += (row.length > 0 ? LEGEND_ITEM_GAP : 0) + w;
      row.push(item);
    }
  }

  const entriesTopOf = (legendTop: number): number =>
    legendTop + (showLegend ? legendRows.length * LEGEND_HEIGHT + 8 : 0);
  const unplacedTopOf = (legendTop: number): number =>
    entriesTopOf(legendTop) + entriesHeight;

  return {
    bottom: (top) => unplacedTopOf(top) + unplacedHeight,
    draw(svg, left, legendTop) {
      const entriesTop = entriesTopOf(legendTop);
      const unplacedTop = unplacedTopOf(legendTop);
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
          const firstY =
            y + Math.max(KEY_LINE_HEIGHT, 2 * KEY_DOT_RADIUS + 2) / 2;
          drawDot(
            eg,
            entry.dot,
            x + KEY_DOT_RADIUS + RING_GAP,
            firstY,
            KEY_DOT_RADIUS,
            KEY_DOT_FONT_SIZE,
            palette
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
          .text(unplacedHeading);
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
    },
  };
}

/** A numbered dot in its section colour; a threat adds a dashed ring. */
export function drawDot(
  parent: Parent,
  dot: Dot,
  x: number,
  y: number,
  radius: number,
  fontSize: number,
  palette: PaletteColors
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
      .attr('stroke', palette.text)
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
