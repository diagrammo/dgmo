// ============================================================
// PESTLE SVG Renderer — `view: radar`: horizon rings from `when:`
// ============================================================
//
// A disc cut into one sector per section, clockwise from twelve o'clock in
// drawing order, and into rings by `when:` — now at the centre, then 1–3
// years, then 3–5 years. A factor with no `when:` sits in an outer
// "Unscheduled" band, drawn only when some factor needs it. Every factor is a
// numbered dot in its sector and ring, sized by impact; a threat gets a dashed
// ring. Numbers follow the score sort every view shares, and the numbered key
// under the radar is the matrix view's.

import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import { growChartFrame } from '../utils/chart-frame';
import type { PaletteColors } from '../palettes';
import { mix } from '../palettes/color-utils';
import { measureText } from '../utils/text-measure';
import { FRAME_BODY_TOP } from '../utils/title-constants';
import { naturalCanvasWidth } from '../utils/fit-canvas';
import { DIAGRAM_PADDING, drawPestleTitle, pestleTitle } from './chrome';
import { type Dot, drawDot, layoutPestleKey, numberDots } from './key';
import type { ParsedPestle, PestleSection, PestleWhen } from './types';

/** A ring of the radar: a `when:` horizon, or the unscheduled band. */
type RadarBand = PestleWhen | 'unscheduled';

const HORIZONS: readonly PestleWhen[] = ['now', '1-3y', '3-5y'];
const BAND_LABELS: Readonly<Record<RadarBand, string>> = {
  now: 'Now',
  '1-3y': '1–3 years',
  '3-5y': '3–5 years',
  unscheduled: 'Unscheduled',
};

/** The band a factor's `when:` puts it in; no `when:` is unscheduled. */
function radarBand(when: PestleWhen | null): RadarBand {
  return when ?? 'unscheduled';
}

// Dot radius by impact (1–3); a factor with no impact draws at the low size.
const DOT_RADIUS_BY_IMPACT = [7, 9.5, 12] as const;
const DOT_FONT_SIZE = 9;
const DOT_STEP = 32;

// The rings: each holds rows of dots, then a strip at its outer edge where its
// label sits on the twelve o'clock line.
const BAND_PAD = 6;
const BAND_LABEL_STRIP = 16;
const BAND_MIN = 52;
const BAND_LABEL_SIZE = 10;
const WEDGE_TINT_PCT = [26, 18, 11] as const;
const WEDGE_GAP = 2;
const UNSCHEDULED_DASH = '4 3';

// Section names outside the disc.
const SECTOR_LABEL_GAP = 12;
const SECTOR_LABEL_SIZE = 12;
const SECTOR_LABEL_HEIGHT = 18;

const KEY_GAP = 24;
const KEY_MIN_WIDTH = 520;
// Every factor has a place on the radar, so the key lists none as not placed.
const NO_UNPLACED = '';

interface Band {
  readonly band: RadarBand;
  readonly inner: number;
  readonly outer: number;
  /** Radius of each dot row, innermost first. */
  readonly rows: readonly number[];
}

function dotRadius(impact: number | null): number {
  return DOT_RADIUS_BY_IMPACT[(impact ?? 1) - 1]!;
}

/** How many dots fit on one row of a sector at radius `r`. */
function rowCapacity(span: number, r: number): number {
  return Math.floor((span * r) / DOT_STEP);
}

/**
 * Lays the bands out from the centre: each is as deep as the rows its fullest
 * sector needs, and never thinner than `BAND_MIN`.
 */
function layoutBands(
  bands: readonly RadarBand[],
  fullest: ReadonlyMap<RadarBand, number>,
  span: number
): Band[] {
  const out: Band[] = [];
  let inner = 0;
  for (const band of bands) {
    const need = fullest.get(band) ?? 0;
    const rows: number[] = [];
    let held = 0;
    for (let j = 0; held < need; j++) {
      const r = inner + BAND_PAD + (j + 0.5) * DOT_STEP;
      rows.push(r);
      held += rowCapacity(span, r);
    }
    const depth = Math.max(
      BAND_MIN,
      BAND_PAD + rows.length * DOT_STEP + BAND_LABEL_STRIP
    );
    out.push({ band, inner, outer: inner + depth, rows });
    inner += depth;
  }
  return out;
}

/** An annular wedge between radii r0 and r1, angles a0 → a1 (clockwise). */
function wedgePath(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a0: number,
  a1: number
): string {
  const pt = (r: number, a: number) =>
    `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  if (a1 - a0 >= 2 * Math.PI - 1e-9) {
    // A whole ring: two half arcs each way.
    const mid = a0 + Math.PI;
    const outer = `M${pt(r1, a0)}A${r1},${r1} 0 1 1 ${pt(r1, mid)}A${r1},${r1} 0 1 1 ${pt(r1, a0)}Z`;
    if (r0 <= 0) return outer;
    return `${outer}M${pt(r0, a0)}A${r0},${r0} 0 1 0 ${pt(r0, mid)}A${r0},${r0} 0 1 0 ${pt(r0, a0)}Z`;
  }
  if (r0 <= 0) {
    return `M${cx},${cy}L${pt(r1, a0)}A${r1},${r1} 0 ${large} 1 ${pt(r1, a1)}Z`;
  }
  return `M${pt(r0, a0)}L${pt(r1, a0)}A${r1},${r1} 0 ${large} 1 ${pt(r1, a1)}L${pt(r0, a1)}A${r0},${r0} 0 ${large} 0 ${pt(r0, a0)}Z`;
}

export function renderPestleRadar(
  container: HTMLElement,
  parsed: ParsedPestle,
  palette: PaletteColors,
  isDark: boolean,
  options?: { exportMode?: boolean }
): void {
  const title = pestleTitle(parsed);
  const sections = parsed.sections;
  const dots = numberDots(sections, () => true);
  const span = (2 * Math.PI) / Math.max(sections.length, 1);

  // Dots per wedge, keyed section-band, in number order.
  const wedges = new Map<string, Dot[]>();
  const fullest = new Map<RadarBand, number>();
  for (const dot of dots) {
    const band = radarBand(dot.factor.when);
    const key = `${dot.section.key}-${band}`;
    const list = wedges.get(key) ?? [];
    list.push(dot);
    wedges.set(key, list);
    fullest.set(band, Math.max(fullest.get(band) ?? 0, list.length));
  }
  const bandNames: RadarBand[] = [...HORIZONS];
  if (fullest.has('unscheduled')) bandNames.push('unscheduled');
  const bands = layoutBands(bandNames, fullest, span);
  const radius = bands[bands.length - 1]!.outer;

  const labelWidth = Math.max(
    0,
    ...sections.map((s) =>
      measureText(s.label, SECTOR_LABEL_SIZE, { bold: true })
    )
  );
  const discWidth = 2 * (radius + SECTOR_LABEL_GAP + labelWidth);
  const discHeight = 2 * (radius + SECTOR_LABEL_GAP + SECTOR_LABEL_HEIGHT);
  const keyWidth = Math.max(discWidth, KEY_MIN_WIDTH);
  const key = layoutPestleKey(
    sections,
    dots,
    [],
    NO_UNPLACED,
    keyWidth,
    palette,
    parsed.options['no-legend'] !== 'on'
  );

  const naturalWidth = Math.ceil(
    2 * DIAGRAM_PADDING + Math.max(keyWidth, title.width)
  );
  const width = naturalCanvasWidth(
    container,
    naturalWidth,
    options?.exportMode ?? false
  );
  const bodyShift = Math.floor((width - naturalWidth) / 2);
  const left = DIAGRAM_PADDING + bodyShift;
  const discTop = title.text ? FRAME_BODY_TOP : DIAGRAM_PADDING;
  const cx = left + keyWidth / 2;
  const cy = discTop + discHeight / 2;
  const legendTop = discTop + discHeight + KEY_GAP;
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

  const radar = svg.append('g').attr('class', 'pestle-radar');
  const startOf = (i: number) => -Math.PI / 2 + i * span;

  sections.forEach((section, i) => {
    const a0 = startOf(i);
    const a1 = a0 + span;
    bands.forEach((band, b) => {
      const wedge = radar
        .append('g')
        .attr('class', 'pestle-wedge')
        .attr('data-section', section.key)
        .attr('data-band', band.band);
      const path = wedgePath(cx, cy, band.inner, band.outer, a0, a1);
      if (band.band === 'unscheduled') {
        wedge
          .append('path')
          .attr('d', path)
          .attr('fill', 'none')
          .attr('stroke', palette.textMuted)
          .attr('stroke-width', 1)
          .attr('stroke-dasharray', UNSCHEDULED_DASH);
      } else {
        wedge
          .append('path')
          .attr('d', path)
          .attr(
            'fill',
            mix(
              section.color,
              isDark ? palette.surface : palette.bg,
              WEDGE_TINT_PCT[b]!
            )
          )
          .attr('stroke', palette.bg)
          .attr('stroke-width', WEDGE_GAP);
      }
      placeDots(
        wedge,
        wedges.get(`${section.key}-${band.band}`) ?? [],
        band,
        span,
        a0 + span / 2,
        cx,
        cy,
        palette
      );
    });
  });

  // The ring names, on the twelve o'clock line, in each ring's outer strip.
  const rings = svg.append('g').attr('class', 'pestle-ring-labels');
  for (const band of bands) {
    rings
      .append('text')
      .attr('class', 'pestle-ring-label')
      .attr('data-band', band.band)
      .attr('x', cx)
      .attr('y', cy - band.outer + BAND_LABEL_STRIP / 2 + 1)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('font-size', BAND_LABEL_SIZE)
      .attr('fill', palette.textMuted)
      .attr('stroke', palette.bg)
      .attr('stroke-width', 3)
      .attr('stroke-linejoin', 'round')
      .attr('paint-order', 'stroke')
      .text(BAND_LABELS[band.band]);
  }

  // The section names, outside the disc at each sector's middle.
  const labels = svg.append('g').attr('class', 'pestle-sector-labels');
  sections.forEach((section, i) => {
    drawSectorLabel(
      labels,
      section,
      startOf(i) + span / 2,
      cx,
      cy,
      radius,
      palette
    );
  });

  key.draw(svg, left, legendTop);

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}

/** Lays a wedge's dots on its rows, innermost first, centred on the sector. */
function placeDots(
  parent: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  list: readonly Dot[],
  band: Band,
  span: number,
  mid: number,
  cx: number,
  cy: number,
  palette: PaletteColors
): void {
  let next = 0;
  for (const r of band.rows) {
    if (next >= list.length) break;
    const take = Math.min(rowCapacity(span, r), list.length - next);
    const step = DOT_STEP / r;
    for (let k = 0; k < take; k++) {
      const a = mid + (k - (take - 1) / 2) * step;
      const dot = list[next + k]!;
      drawDot(
        parent,
        dot,
        cx + r * Math.cos(a),
        cy + r * Math.sin(a),
        dotRadius(dot.factor.impact),
        DOT_FONT_SIZE,
        palette
      );
    }
    next += take;
  }
}

/**
 * A section's name just outside the disc at angle `a`, anchored away from the
 * centre so it never runs back over the radar.
 */
function drawSectorLabel(
  parent: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  section: PestleSection,
  a: number,
  cx: number,
  cy: number,
  radius: number,
  palette: PaletteColors
): void {
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const r = radius + SECTOR_LABEL_GAP;
  const anchor = cos > 0.2 ? 'start' : cos < -0.2 ? 'end' : 'middle';
  // Above or below the disc, the label sits clear of it by half its height.
  const dy =
    Math.abs(cos) <= 0.2 ? (sin < 0 ? -1 : 1) * (SECTOR_LABEL_HEIGHT / 2) : 0;
  const g = parent
    .append('g')
    .attr('class', 'pestle-sector-label')
    .attr('data-section', section.key)
    .attr('data-line-number', section.lineNumber);
  g.append('text')
    .attr('x', cx + r * cos)
    .attr('y', cy + r * sin + dy)
    .attr('text-anchor', anchor)
    .attr('dominant-baseline', 'central')
    .attr('font-size', SECTOR_LABEL_SIZE)
    .attr('font-weight', 'bold')
    .attr('fill', palette.text)
    .text(section.label);
}
