// ============================================================
// Ring Diagram — D3 SVG Renderer
// ============================================================

import * as d3Selection from 'd3-selection';
import { fillModeFromOptions } from '../utils/parsing';
import { FONT_FAMILY } from '../fonts';
import { growChartFrame } from '../utils/chart-frame';
import {
  FRAME_BODY_TOP,
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import {
  contrastText,
  getSeriesColors,
  shapeFill,
} from '../palettes/color-utils';
import { resolveColor } from '../colors';
import { renderInlineText } from '../utils/inline-markdown';
import {
  labelOneLine,
  measureText,
  splitLabelBreaks,
  truncateText,
} from '../utils/text-measure';
import { fitLabel } from '../utils/fit-label';
import { labelLineCount } from '../utils/label-lines';
import { HAIRLINE_DASH } from '../utils/visual-conventions';
import {
  wrapDescriptionLines,
  type WrappedDescLine,
} from '../utils/wrapped-desc';
import type { PaletteColors } from '../palettes';
import type { D3ExportDimensions } from '../utils/d3-types';
import type { ParsedRing, RingLayer } from './types';
import { ScaleContext } from '../utils/scaling';

// ── Constants ────────────────────────────────────────────────
/** Side margin as fraction of viewport. */
const H_MARGIN_FRAC = 0.03;
/** Vertical breathing room above/below the diagram body. */
const V_MARGIN = 16;
/** Diameter share of usable width when no descriptions are present. */
const RING_AREA_FRAC_NO_DESC = 0.78;
/** Diameter share of usable width when a side description list is present. */
const RING_AREA_FRAC_WITH_DESC = 0.58;
/** Gap between the ring outer edge and the side description list. */
const DESC_GAP = 28;
/** Width of the colored accent bar to the left of each description. */
const DESC_ACCENT_WIDTH = 3;
/** Gap between accent bar and description text. */
const DESC_ACCENT_GAP = 12;
/** Pixel offset between bullet glyph column and body-text column. */
const BULLET_BODY_INDENT = 10;
/** Outer-edge stroke width per ring (Decision 14 — adjacent-ring contrast). */
const RING_STROKE_WIDTH = 1;
/**
 * Stroke opacity. High enough to actually separate adjacent tints; low
 * enough not to read as a hard outline. Tuned against the bold and pastel
 * palettes — see Decision 14.
 */
const RING_STROKE_OPACITY = 0.4;
/** Cap on visible description lines per layer in the side list. */
const DESC_LINE_CAP = 4;

const LABEL_FONT_MIN = 12;
const LABEL_FONT_MAX = 22;
const DESC_FONT_MIN = 11;
const DESC_FONT_MAX = 15;
/** Lines a description block's bold title may wrap to before it is cut. */
const DESC_TITLE_MAX_LINES = 2;
/** Lines the centre label may wrap to once it moves outside the rings. */
const CENTRE_LABEL_MAX_LINES = 3;
/** Clearance between the outer ring and a moved centre label. */
const CENTRE_LABEL_GAP = 12;
/** Radius of the dot that anchors the centre label's leader in the disc. */
const CENTRE_LEADER_DOT_R = 2.5;
/** Angle below 9 / 3 o'clock at which a side leader leaves the rings — the
 *  lower half carries no arc labels, so the leader crosses none. */
const CENTRE_LEADER_SIDE_ANGLE = (20 * Math.PI) / 180;

/**
 * Render a ring diagram into the given container.
 */
export function renderRing(
  container: HTMLDivElement,
  parsed: ParsedRing,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: D3ExportDimensions
): void {
  if (parsed.layers.length === 0) return;

  d3Selection.select(container).selectAll(':not([data-d3-tooltip])').remove();
  const width = exportDims?.width ?? container.clientWidth;
  const height = exportDims?.height ?? container.clientHeight;
  if (width <= 0 || height <= 0) return;

  const idealWidth = width;
  const sctx = exportDims
    ? ScaleContext.identity()
    : ScaleContext.from(width, idealWidth);

  const sTitleFontSize = sctx.text(TITLE_FONT_SIZE);
  const sTitleY = sctx.structural(TITLE_Y);
  const sVMargin = sctx.aesthetic(V_MARGIN);

  const N = parsed.layers.length;
  const hasAnyDescription = parsed.layers.some((l) => l.description.length > 0);

  const showTitle = !!parsed.title && parsed.options['no-title'] !== 'on';
  const titleH = showTitle ? FRAME_BODY_TOP - sVMargin : 0;
  const bodyTop = titleH + sVMargin;
  const bodyBottom = height - sVMargin;
  const bodyHeight = Math.max(60, bodyBottom - bodyTop);
  const sideMargin = width * H_MARGIN_FRAC;
  const usableWidth = width - sideMargin * 2;

  const ringAreaFrac = hasAnyDescription
    ? RING_AREA_FRAC_WITH_DESC
    : RING_AREA_FRAC_NO_DESC;
  const ringDiameterByWidth = usableWidth * ringAreaFrac;
  const ringDiameterByHeight = bodyHeight;
  const ringDiameter = Math.min(ringDiameterByWidth, ringDiameterByHeight);
  const outerRadius = ringDiameter / 2;
  const thickness = outerRadius / N;

  const cy = bodyTop + bodyHeight / 2;
  const cx = hasAnyDescription
    ? sideMargin + (usableWidth * ringAreaFrac) / 2
    : width / 2;

  // Description column (right side).
  const descAccentX = cx + outerRadius + DESC_GAP;
  const descTextX = descAccentX + DESC_ACCENT_WIDTH + DESC_ACCENT_GAP;
  const descTextWidth = Math.max(80, width - sideMargin - descTextX);

  // Label font scales with band thickness. Per Decision 9, when the natural
  // font would fall below LABEL_FONT_MIN we skip in-band labels for *all*
  // rings (since each ring shares the same band thickness) and rely on the
  // side description list — clamping silently produces overlapping labels.
  const naturalLabelFont = Math.round(thickness * 0.45);
  const inBandLabelsVisible = naturalLabelFont >= LABEL_FONT_MIN;
  const labelFont = clamp(naturalLabelFont, LABEL_FONT_MIN, LABEL_FONT_MAX);
  // Description font scales with how much horizontal text budget the side
  // column has, capped to the readable range — bigger canvases get bigger
  // descriptions, narrow canvases shrink to the floor.
  const descFont = hasAnyDescription
    ? clamp(Math.round(descTextWidth / 30), DESC_FONT_MIN, DESC_FONT_MAX)
    : DESC_FONT_MIN;
  const descLineHeight = Math.round(descFont * 1.35);

  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMid meet')
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .style('font-family', FONT_FAMILY);

  if (sctx.isBelowFloor) {
    svg.attr('width', '100%');
  }

  svg
    .append('rect')
    .attr('width', width)
    .attr('height', height)
    .attr('fill', palette.bg);

  if (showTitle) {
    const titleText = svg
      .append('text')
      .attr('class', 'chart-title')
      .attr('x', width / 2)
      .attr('y', sTitleY)
      .attr('text-anchor', 'middle')
      .attr('fill', palette.text)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', sTitleFontSize)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .attr('data-line-number', parsed.titleLineNumber)
      .text(parsed.title)
      .style('cursor', onClickItem ? 'pointer' : 'default');
    if (onClickItem) {
      titleText.on('click', () => onClickItem(parsed.titleLineNumber));
    }
  }

  // ── Color resolution per layer ──────────────────────────────
  const seriesColors = getSeriesColors(palette);
  const resolveLayerColor = (layer: RingLayer, i: number): string => {
    if (layer.color) {
      const named = resolveColor(layer.color, palette);
      if (named) return named;
    }
    // seriesColors is always non-empty (8 series colors).
    return seriesColors[i % seriesColors.length]!;
  };
  const fillMode = fillModeFromOptions(parsed.options);
  const layerColors = parsed.layers.map((l, i) => resolveLayerColor(l, i));
  const layerFills = layerColors.map((c) =>
    shapeFill(palette, c, isDark, { mode: fillMode })
  );

  // ── Render rings ────────────────────────────────────────────
  // Each ring is its own annular shape — innermost is a <circle>, outer
  // rings are <path>s with two arcs and fill-rule="evenodd" carving a
  // donut hole. This keeps bands non-overlapping so opacity-based dimming
  // doesn't bleed the active ring's color through dimmed siblings.
  //
  // Source order = render order (innermost first). DOM order doesn't change
  // visuals because the bands don't overlap; click handlers land on the
  // visible band the cursor is over.
  const diagramG = svg.append('g').attr('class', 'ring-body');
  const strokeColor = palette.text;

  for (let i = 0; i < N; i++) {
    // In-bounds by loop guard (N = parsed.layers.length).
    const layer = parsed.layers[i]!;
    const rOuter = (i + 1) * thickness;
    const rInner = i * thickness;
    const fill = layerFills[i]!;

    const layerG = diagramG
      .append('g')
      .attr('class', 'ring-layer')
      .attr('data-line-number', layer.lineNumber);

    if (onClickItem) {
      const ln = layer.lineNumber;
      layerG.style('cursor', 'pointer').on('click', () => onClickItem(ln));
    }

    if (i === 0) {
      // Innermost: filled disc, no donut hole.
      layerG
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', rOuter)
        .attr('fill', fill)
        .attr('stroke', strokeColor)
        .attr('stroke-width', RING_STROKE_WIDTH)
        .attr('stroke-opacity', RING_STROKE_OPACITY);
    } else {
      // Annular band: outer arc + inner arc with evenodd fill rule.
      const d =
        `M ${cx - rOuter} ${cy}` +
        ` A ${rOuter} ${rOuter} 0 1 0 ${cx + rOuter} ${cy}` +
        ` A ${rOuter} ${rOuter} 0 1 0 ${cx - rOuter} ${cy}` +
        ` M ${cx - rInner} ${cy}` +
        ` A ${rInner} ${rInner} 0 1 0 ${cx + rInner} ${cy}` +
        ` A ${rInner} ${rInner} 0 1 0 ${cx - rInner} ${cy}` +
        ` Z`;
      layerG
        .append('path')
        .attr('d', d)
        .attr('fill-rule', 'evenodd')
        .attr('fill', fill)
        .attr('stroke', strokeColor)
        .attr('stroke-width', RING_STROKE_WIDTH)
        .attr('stroke-opacity', RING_STROKE_OPACITY);
    }
  }

  // ── Render labels (separate top-level group) ────────────────
  // Labels live in their own group AFTER all ring shapes so they paint on
  // top of every band — otherwise an outer ring's path covers earlier-drawn
  // labels that horizontally spill into its band. Each label is wrapped in
  // a <g class="ring-label-group" data-line-number=N> so the sync adapter
  // can still dim it alongside its layer.
  if (inBandLabelsVisible) {
    const labelsG = svg.append('g').attr('class', 'ring-labels');
    const labelDefs = labelsG.append('defs');
    let ringLabelSeq = 0;
    for (let i = 0; i < N; i++) {
      // In-bounds by loop guard.
      const layer = parsed.layers[i]!;
      const fill = layerFills[i]!;
      const isInnermost = i === 0;
      const textColor = contrastText(
        fill,
        palette.textOnFillLight,
        palette.textOnFillDark
      );
      const labelG = labelsG
        .append('g')
        .attr('class', 'ring-label-group')
        .attr('data-line-number', layer.lineNumber);

      if (isInnermost) {
        const fitsDisc =
          measureText(layer.label, labelFont, { bold: true }) <=
            discTextWidth(thickness, labelFont) &&
          (labelLineCount(layer.label) === 1 ||
            (labelLineCount(layer.label) * labelFont * 1.2) / 2 <=
              thickness * 0.8);
        if (fitsDisc) {
          // Center disc: no curvature — straight horizontal text like before.
          const pieces = splitLabelBreaks(layer.label);
          const lh = labelFont * 1.2;
          pieces.forEach((piece, k) => {
            labelG
              .append('text')
              .attr('class', 'ring-label')
              .attr('x', cx)
              .attr('y', cy + (k - (pieces.length - 1) / 2) * lh)
              .attr('dy', '0.35em')
              .attr('text-anchor', 'middle')
              .attr('fill', textColor)
              .attr('font-family', FONT_FAMILY)
              .attr('font-size', labelFont)
              .attr('font-weight', 'bold')
              .style('pointer-events', 'none')
              .text(piece);
          });
        } else {
          drawCentreLabelOnLeader({
            labelG,
            text: layer.label,
            cx,
            cy,
            outerRadius,
            discRadius: thickness,
            fs: labelFont,
            left: sideMargin,
            right: hasAnyDescription
              ? descAccentX - DESC_GAP / 2
              : width - sideMargin,
            sideRightFree: !hasAnyDescription,
            top: bodyTop,
            bottom: bodyBottom,
            color: layerColors[0]!,
            palette,
          });
        }
        continue;
      }

      // Outer bands: curve the label along the ring, centered at 12 o'clock,
      // mirroring the sunburst arc labels.
      // One curved line per piece, stacked outward-first so line 1 is on top.
      const pieces = splitLabelBreaks(layer.label);
      pieces.forEach((piece, k) => {
        drawRingCurvedLabel(
          labelG,
          labelDefs,
          `dgmo-ring-lbl-${ringLabelSeq++}`,
          piece,
          cx,
          cy,
          (i + 0.5) * thickness +
            ((pieces.length - 1) / 2 - k) * labelFont * 1.2,
          labelFont,
          textColor
        );
      });
    }
  }

  // ── Side description list ───────────────────────────────────
  // Always render when descriptions exist. Also render (label-only) when
  // in-band labels were skipped due to thin bands — otherwise the user has
  // no way to see ring names.
  if (hasAnyDescription || !inBandLabelsVisible) {
    renderSideDescriptions({
      parentG: svg.append('g').attr('class', 'ring-descriptions'),
      layers: parsed.layers,
      colors: layerColors,
      accentX: descAccentX,
      textX: descTextX,
      textWidth: descTextWidth,
      topY: bodyTop,
      bottomY: bodyBottom,
      descFont,
      descLineHeight,
      palette,
      ...(onClickItem !== undefined && { onClickItem }),
    });
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, {
    size: exportDims ? 'grow' : 'fit',
  });
}

/** Largest arc (radians) a curved label may occupy: the top half of its
 *  ring, so it reads upright and never wraps round to meet its own start.
 *  Text longer than this shrinks to LABEL_FONT_MIN, then is cut with `…`. */
const MAX_LABEL_ARC = Math.PI;

/**
 * Draw a ring-band label curved along the band, centered at 12 o'clock.
 * The text flows left→right across the top on a per-band <textPath>, so it
 * reads upright (unlike sunburst there's no bottom-half flip — the arc never
 * crosses below the horizontal center). Long labels shrink the font to stay
 * within MAX_LABEL_ARC rather than wrapping around and colliding with
 * themselves; past the font floor they are cut with `…` and keep their full
 * text in `data-full-text`.
 */
function drawRingCurvedLabel(
  labelG: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  defs: d3Selection.Selection<SVGDefsElement, unknown, null, undefined>,
  pathId: string,
  text: string,
  cx: number,
  cy: number,
  rMid: number,
  labelFont: number,
  textColor: string
): void {
  // Pad the arc past the measured width — a textPath clips anything longer
  // than its path, and an arc measured to the glyph makes a label sit right on
  // that edge. The pad must live *inside* the shrink budget so the reserve
  // survives when the arc clamps to MAX_LABEL_ARC.
  //
  // It was 1.18 while the width model measured these 600-weight labels in the
  // regular face; the measurements below are bold now, so the ~3.4% that was
  // covering that comes back out and the rest stays as clipping reserve.
  const PAD = 1.14;
  // Baseline sits on the path; glyphs grow outward, so pull the path in by a
  // fraction of the font size to keep the optical center on rMid. The angle
  // must be sized from this radius (not rMid) or the arc comes up short on the
  // inner rings where fs*0.32 is a real fraction of the radius.
  let fs = labelFont;
  let rPath = rMid - fs * 0.32;
  const maxLen = MAX_LABEL_ARC * rPath;
  const wPadded = measureText(text, labelFont, { bold: true }) * PAD;
  if (wPadded > maxLen) {
    fs = Math.max(LABEL_FONT_MIN, Math.floor((labelFont * maxLen) / wPadded));
    rPath = rMid - fs * 0.32;
  }
  // Still too long at the floor: cut it to the arc rather than letting the
  // textPath clip it mid-word.
  const shown = truncateText(text, fs, (MAX_LABEL_ARC * rPath) / PAD, {
    bold: true,
  });

  // Half-angle the text subtends at the path radius, clamped so the two ends
  // never meet at the bottom.
  const arcLen = measureText(shown, fs, { bold: true }) * PAD;
  const halfAngle = Math.min(arcLen / (2 * rPath), MAX_LABEL_ARC / 2);
  const largeArc = halfAngle * 2 > Math.PI ? 1 : 0;
  // Polar: 0 rad = 12 o'clock, +sin → clockwise (screen-right at the top).
  const p0x = cx - Math.sin(halfAngle) * rPath;
  const p0y = cy - Math.cos(halfAngle) * rPath;
  const p1x = cx + Math.sin(halfAngle) * rPath;
  const p1y = cy - Math.cos(halfAngle) * rPath;
  const d = `M ${p0x.toFixed(2)} ${p0y.toFixed(2)} A ${rPath.toFixed(2)} ${rPath.toFixed(2)} 0 ${largeArc} 1 ${p1x.toFixed(2)} ${p1y.toFixed(2)}`;

  defs.append('path').attr('id', pathId).attr('d', d);

  const label = labelG
    .append('text')
    .attr('class', 'ring-label')
    .attr('fill', textColor)
    .attr('font-family', FONT_FAMILY)
    .attr('font-size', fs)
    .attr('font-weight', 'bold')
    .style('pointer-events', 'none');
  if (shown !== text) label.attr('data-full-text', text);
  const textPath = label
    .append('textPath')
    .attr('href', `#${pathId}`)
    .attr('startOffset', '50%')
    .attr('text-anchor', 'middle');
  textPath.text(shown);
}

/** Width a single centred line may take inside the centre disc. */
function discTextWidth(discRadius: number, fs: number): number {
  const halfH = fs * 0.6;
  if (discRadius <= halfH) return 0;
  return 2 * Math.sqrt(discRadius * discRadius - halfH * halfH) - 4;
}

interface CentreLeaderArgs {
  labelG: d3Selection.Selection<SVGGElement, unknown, null, undefined>;
  text: string;
  cx: number;
  cy: number;
  outerRadius: number;
  discRadius: number;
  fs: number;
  /** Horizontal bounds of the free canvas (description column excluded). */
  left: number;
  right: number;
  /** True when nothing is drawn to the right of the rings. */
  sideRightFree: boolean;
  top: number;
  bottom: number;
  color: string;
  palette: PaletteColors;
}

interface CentreSpot {
  lines: string[];
  truncated: boolean;
  /** x of the text anchor and the first baseline. */
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  leader: [number, number][];
  area: number;
}

/**
 * The centre label does not fit its disc: draw it outside the rings at the
 * end of a leader from the disc (#2461), after the chord leaders. Three
 * places are tried — below the rings, left of them, and right of them when
 * no description column is there — each wholly outside the rings' bounding
 * square, so the label meets no ring label. The one that keeps the most text
 * wins; ties go to the larger room.
 */
function drawCentreLabelOnLeader(a: CentreLeaderArgs): void {
  const { cx, cy, outerRadius: R, fs } = a;
  const lineH = Math.round(fs * 1.2);
  const ascent = fs * 0.8;
  const spots: CentreSpot[] = [];
  const fitIn = (w: number, h: number) => {
    const maxLines = Math.min(CENTRE_LABEL_MAX_LINES, Math.floor(h / lineH));
    if (maxLines < 1 || w < fs * 2) return null;
    return fitLabel(a.text, fs, w, maxLines, { bold: true });
  };

  // Below: straight down from the disc.
  const belowTop = cy + R + CENTRE_LABEL_GAP;
  const belowW = 2 * Math.min(cx - a.left, a.right - cx);
  const below = fitIn(belowW, a.bottom - belowTop);
  if (below) {
    spots.push({
      ...below,
      x: cx,
      y: belowTop + ascent,
      anchor: 'middle',
      leader: [
        [cx, cy],
        [cx, belowTop - 2],
      ],
      area: belowW * (a.bottom - belowTop),
    });
  }

  // Sides: out along a line just below horizontal, then level to the label.
  const side = (dir: -1 | 1): void => {
    const edge = cx + dir * (R + CENTRE_LABEL_GAP);
    const w = dir < 0 ? edge - a.left : a.right - edge;
    const h = a.bottom - a.top;
    const fit = fitIn(w, h);
    if (!fit) return;
    const bendR = R + CENTRE_LABEL_GAP / 2;
    const bx = cx + dir * bendR * Math.cos(CENTRE_LEADER_SIDE_ANGLE);
    const by = cy + bendR * Math.sin(CENTRE_LEADER_SIDE_ANGLE);
    const boxH = fit.lines.length * lineH;
    const boxTop = Math.max(a.top, Math.min(a.bottom - boxH, by - boxH / 2));
    const midY = boxTop + boxH / 2;
    spots.push({
      ...fit,
      x: edge,
      y: boxTop + ascent,
      anchor: dir < 0 ? 'end' : 'start',
      leader: [
        [cx, cy],
        [bx, by],
        [edge - dir * 2, midY],
      ],
      area: w * h,
    });
  };
  side(-1);
  if (a.sideRightFree) side(1);

  const kept = (s: CentreSpot) =>
    s.lines.reduce((n, l) => n + l.replace(/…$/, '').length, 0);
  spots.sort(
    (p, q) =>
      Number(p.truncated) - Number(q.truncated) ||
      kept(q) - kept(p) ||
      q.area - p.area
  );
  const spot = spots[0];

  if (!spot) {
    // No room anywhere outside: cut it to the disc.
    const shown = truncateText(
      labelOneLine(a.text),
      fs,
      discTextWidth(a.discRadius, fs),
      {
        bold: true,
      }
    );
    const label = a.labelG
      .append('text')
      .attr('class', 'ring-label')
      .attr('x', cx)
      .attr('y', cy)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'middle')
      .attr('fill', a.palette.text)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', fs)
      .attr('font-weight', 'bold')
      .style('pointer-events', 'none')
      .text(shown);
    if (shown !== a.text) label.attr('data-full-text', labelOneLine(a.text));
    return;
  }

  a.labelG
    .append('polyline')
    .attr('class', 'ring-label-leader')
    .attr('points', spot.leader.map(([x, y]) => `${x},${y}`).join(' '))
    .attr('fill', 'none')
    .attr('stroke', a.color)
    .attr('stroke-width', 1)
    .attr('stroke-dasharray', HAIRLINE_DASH)
    .style('pointer-events', 'none');
  a.labelG
    .append('circle')
    .attr('class', 'ring-label-leader-dot')
    .attr('cx', cx)
    .attr('cy', cy)
    .attr('r', CENTRE_LEADER_DOT_R)
    .attr('fill', a.color)
    .style('pointer-events', 'none');
  const label = a.labelG
    .append('text')
    .attr('class', 'ring-label ring-centre-label')
    .attr('x', spot.x)
    .attr('y', spot.y)
    .attr('text-anchor', spot.anchor)
    .attr('fill', a.palette.text)
    .attr('font-family', FONT_FAMILY)
    .attr('font-size', fs)
    .attr('font-weight', 'bold')
    .style('pointer-events', 'none');
  if (spot.truncated) label.attr('data-full-text', a.text);
  spot.lines.forEach((line, li) => {
    label
      .append('tspan')
      .attr('x', spot.x)
      .attr('y', spot.y + li * lineH)
      .text(line);
  });
}

/**
 * Render for CLI/export (no click handlers).
 */
export function renderRingForExport(
  container: HTMLDivElement,
  parsed: ParsedRing,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions
): void {
  renderRing(container, parsed, palette, isDark, undefined, exportDims);
}

// ============================================================
// Side description list
// ============================================================

interface SideDescArgs {
  parentG: d3Selection.Selection<SVGGElement, unknown, null, undefined>;
  layers: readonly RingLayer[];
  colors: string[];
  accentX: number;
  textX: number;
  textWidth: number;
  topY: number;
  bottomY: number;
  descFont: number;
  descLineHeight: number;
  palette: PaletteColors;
  onClickItem?: (lineNumber: number) => void;
}

function renderSideDescriptions(args: SideDescArgs): void {
  const {
    parentG,
    layers,
    colors,
    accentX,
    textX,
    textWidth,
    topY,
    bottomY,
    descFont,
    descLineHeight,
    palette,
    onClickItem,
  } = args;

  // Wrap each layer's description independently, then divide vertical space.
  // Wrap to the real pixel width: the shared wrapper takes a pixel limit and
  // a glyph-accurate measurer, so a sentence that fits the column stays on one
  // line however the average-width estimate would have split it (#3607).
  const wrapLimit = Math.max(40, textWidth);
  const measureDesc = (s: string): number => measureText(s, descFont);
  const labelRowH = Math.round(descFont * 1.3);
  const gutter = Math.max(8, Math.round(descFont * 0.6));
  const availableH = bottomY - topY;

  // Shrink per-block line cap until the whole stack fits, so the last
  // entries don't paint past `bottomY` when N is large.
  // Bold titles wrap, then cut with `…`, within the column (#2461).
  const titles = layers.map((l) =>
    fitLabel(l.label, descFont, textWidth, DESC_TITLE_MAX_LINES, {
      bold: true,
    })
  );
  const titleRowH = titles.map(
    (t) => labelRowH + (t.lines.length - 1) * descLineHeight
  );
  const computeStack = (
    cap: number
  ): {
    wraps: WrappedDescLine[][];
    cut: boolean[];
    blockHeights: number[];
    totalH: number;
  } => {
    const full = layers.map((l) =>
      wrapDescriptionLines(l.description.slice(), wrapLimit, measureDesc)
    );
    const wraps = full.map((lines) => truncateWithEllipsis(lines, cap));
    const cut = full.map((lines) => lines.length > cap);
    const blockHeights = wraps.map(
      (lines, i) => titleRowH[i]! + lines.length * descLineHeight
    );
    const totalH =
      blockHeights.reduce((s, h) => s + h, 0) +
      gutter * Math.max(0, layers.length - 1);
    return { wraps, cut, blockHeights, totalH };
  };

  let stack = computeStack(DESC_LINE_CAP);
  for (
    let cap = DESC_LINE_CAP - 1;
    cap >= 0 && stack.totalH > availableH;
    cap--
  ) {
    stack = computeStack(cap);
  }
  const { wraps, cut, blockHeights, totalH } = stack;
  let cursorY = topY + Math.max(0, (availableH - totalH) / 2);

  for (let i = 0; i < layers.length; i++) {
    // In-bounds by loop guard. layers/wraps/blockHeights are parallel arrays.
    const layer = layers[i]!;
    const lines = wraps[i]!;
    const blockH = blockHeights[i]!;

    const blockG = parentG
      .append('g')
      .attr('class', 'ring-desc')
      .attr('data-line-number', layer.lineNumber);

    if (onClickItem) {
      const ln = layer.lineNumber;
      blockG.style('cursor', 'pointer').on('click', () => onClickItem(ln));
    }

    blockG
      .append('rect')
      .attr('x', accentX)
      .attr('y', cursorY)
      .attr('width', DESC_ACCENT_WIDTH)
      .attr('height', blockH)
      .attr('rx', DESC_ACCENT_WIDTH / 2)
      .attr('fill', colors[i]!);

    // Layer name as the description block heading, one <text> per line.
    const title = titles[i]!;
    title.lines.forEach((titleLine, li) => {
      const labelEl = blockG
        .append('text')
        .attr('x', textX)
        .attr('y', cursorY + Math.round(labelRowH * 0.7) + li * descLineHeight)
        .attr('text-anchor', 'start')
        .attr('fill', palette.text)
        .attr('font-family', FONT_FAMILY)
        .attr('font-size', descFont)
        .attr('font-weight', 'bold');
      if (title.truncated) labelEl.attr('data-full-text', layer.label);
      labelEl.text(titleLine);
    });

    // Half a line between the title's descenders and the body's ascenders.
    let lineY = cursorY + titleRowH[i]! + Math.round(descLineHeight * 0.5);
    for (const line of lines) {
      const isBullet =
        line.kind === 'bullet-first' || line.kind === 'bullet-cont';
      if (line.kind === 'bullet-first') {
        blockG
          .append('text')
          .attr('x', textX)
          .attr('y', lineY)
          .attr('text-anchor', 'start')
          .attr('fill', palette.textMuted)
          .attr('font-family', FONT_FAMILY)
          .attr('font-size', descFont)
          .text('•');
      }
      const textEl = blockG
        .append('text')
        .attr('x', isBullet ? textX + BULLET_BODY_INDENT : textX)
        .attr('y', lineY)
        .attr('text-anchor', 'start')
        .attr('fill', palette.textMuted)
        .attr('font-family', FONT_FAMILY)
        .attr('font-size', descFont);
      renderInlineText(textEl, line.text, palette, descFont);
      // A cut description keeps its whole text on the last drawn line.
      if (cut[i] && line === lines[lines.length - 1]) {
        textEl.attr(
          'data-full-text',
          labelOneLine(layer.description.join(' '))
        );
      }
      lineY += descLineHeight;
    }

    cursorY += blockH + gutter;
  }
}

function truncateWithEllipsis(
  lines: WrappedDescLine[],
  cap: number
): WrappedDescLine[] {
  if (lines.length <= cap) return lines.slice();
  const visible = lines.slice(0, cap);
  if (visible.length === 0) return visible;
  // Length checked above.
  const last = visible[visible.length - 1]!;
  visible[visible.length - 1] = {
    ...last,
    text: last.text.endsWith('…') ? last.text : `${last.text} …`,
  };
  return visible;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}
