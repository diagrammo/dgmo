// ============================================================
// Pyramid Diagram — D3 SVG Renderer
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
import { labelLineCount } from '../utils/label-lines';
import {
  CHAR_WIDTH_RATIO,
  measureText,
  labelOneLine,
  splitLabelBreaks,
  truncateText,
  wrapTextToWidth,
} from '../utils/text-measure';
import {
  wrapDescriptionLines,
  type WrappedDescLine,
} from '../utils/wrapped-desc';
import type { PaletteColors } from '../palettes';
import type { D3ExportDimensions } from '../utils/d3-types';
import type { ParsedPyramid, PyramidLayer } from './types';
import { ScaleContext } from '../utils/scaling';

// ── Constants ────────────────────────────────────────────────
/** Side margin as fraction of viewport. */
const H_MARGIN_FRAC = 0.03;
/** Vertical breathing room above/below the pyramid body. */
const V_MARGIN = 16;
/** Max base-width fraction when no descriptions. */
const BASE_WIDTH_FRAC_NO_DESC = 0.78;
/** Pyramid width share when descriptions are on one side. */
const PYRAMID_SHARE_WITH_DESC = 0.58;
/** Pyramid width share when descriptions alternate sides. */
const PYRAMID_SHARE_ALTERNATE = 0.42;
/** Height-to-base-width ratio for the pyramid. Taller = more dramatic. */
const PITCH_RATIO = 0.85;
/** Gap between pyramid edge and description accent bar. */
const DESC_GAP = 28;
/** Width of the colored accent bar on the left of each description. */
const DESC_ACCENT_WIDTH = 3;
/** Gap between accent bar and description text. */
const DESC_ACCENT_GAP = 12;
/** Pixel offset between bullet glyph column and body-text column. */
const BULLET_BODY_INDENT = 10;

/** Horizontal padding a label needs inside its band. */
const LABEL_FIT_PAD = 12;
/** Length of the leader line from a band edge to an outside label. */
const LEADER_LEN = 14;
/** Gap between a leader line's end and the outside name. */
const LEADER_TEXT_GAP = 6;
/** Chart-width share reserved for tier names that still do not fit outside. */
const NAME_COL_FRAC = 0.18;
const LABEL_FONT_MIN = 12;
const LABEL_FONT_MAX = 22;
/** Most lines an outside tier name wraps onto. */
const LABEL_MAX_LINES = 3;
const LABEL_LINE_HEIGHT = 1.1;
/** Pyramid width multipliers tried when an outside tier name will not fit. */
const SHRINK_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5];
const DESC_FONT_MIN = 11;
const DESC_FONT_MAX = 15;

type Side = 'left' | 'right';

interface WrappedDescription {
  /** All wrapped lines, full content. */
  allLines: WrappedDescLine[];
  /** Whether the wrapped content exceeds the layer's band cap. */
  overflows: boolean;
  /** Visible line count for the short (truncated) variant. */
  shortLineCount: number;
}

/**
 * Render a pyramid diagram into the given container.
 */
export function renderPyramid(
  container: HTMLDivElement,
  parsed: ParsedPyramid,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: D3ExportDimensions
): void {
  if (parsed.layers.length === 0) return;

  // Clear previous render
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

  const hasAnyDescription = parsed.layers.some((l) => l.description.length > 0);

  const showTitle = !!parsed.title && parsed.options['no-title'] !== 'on';
  const titleH = showTitle ? FRAME_BODY_TOP - sVMargin : 0;
  const bodyTop = titleH + sVMargin;
  const bodyBottom = height - sVMargin;
  const bodyHeight = Math.max(60, bodyBottom - bodyTop);
  const sideMargin = width * H_MARGIN_FRAC;
  const usableWidth = width - sideMargin * 2;

  const N = parsed.layers.length;

  // Probe layout: single-column first. If any description would overflow its
  // band at single-column width, flip to alternating to buy wider columns.
  const singleProbe = computeLayout({
    width,
    usableWidth,
    sideMargin,
    bodyTop,
    bodyHeight,
    layers: parsed.layers,
    hasDescription: hasAnyDescription,
    alternate: false,
    shareScale: 1,
    nameColumn: 0,
  });

  const anyOverflow = singleProbe.wraps.some((w) => w.overflows);
  const useAlternate = anyOverflow && hasAnyDescription && N >= 2;

  const layoutFor = (
    alternate: boolean,
    shareScale: number,
    nameColumn = 0
  ): PyramidLayout =>
    computeLayout({
      width,
      usableWidth,
      sideMargin,
      bodyTop,
      bodyHeight,
      layers: parsed.layers,
      hasDescription: alternate ? true : hasAnyDescription,
      alternate,
      shareScale,
      nameColumn,
    });
  // An outside label that cannot fit its room even at the minimum font
  // shrinks the pyramid a step so the label column grows.
  const allNamesFit = (candidate: PyramidLayout): boolean =>
    parsed.layers.every(
      (_, i) =>
        !placeLabel(candidate, parsed, i, useAlternate, width, sideMargin)
          .truncated
    );
  let layout = layoutFor(useAlternate, 1);
  for (const scale of SHRINK_STEPS) {
    if (allNamesFit(layout)) break;
    layout = layoutFor(useAlternate, scale);
  }
  // Off centre, the pyramid's base sits at the left margin, so shrinking it
  // never widens the room beside the lowest tiers. Reserve a name column and
  // place the pyramid after it. An alternating pyramid is centred already.
  if (!useAlternate && !allNamesFit(layout)) {
    layout = layoutFor(false, 1, width * NAME_COL_FRAC);
  }

  // ── SVG root ────────────────────────────────────────────────
  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .style('font-family', FONT_FAMILY);

  if (sctx.isBelowFloor) {
    svg.attr('width', '100%');
  }

  svg
    .append('style')
    .text(
      '.pyramid-desc-full{display:none}.dgmo-pyramid-layer-highlight.pyramid-desc-short{display:none}.dgmo-pyramid-layer-highlight.pyramid-desc-full{display:inline}.dgmo-pyramid-hidden{display:none}'
    );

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

  // ── Layer colors ────────────────────────────────────────────
  const seriesColors = getSeriesColors(palette);
  const resolveSolid = (layer: PyramidLayer, i: number): string => {
    if (layer.color) {
      const named = resolveColor(layer.color, palette);
      if (named) return named;
    }
    // seriesColors is always non-empty (8 series colors).
    return seriesColors[i % seriesColors.length]!;
  };

  // ── Render layers ───────────────────────────────────────────
  const diagramG = svg.append('g').attr('class', 'pyramid-body');

  for (let i = 0; i < N; i++) {
    // In-bounds by loop guard (N = parsed.layers.length).
    const layer = parsed.layers[i]!;
    const topEdgeY = layout.pyramidTop + i * layout.layerH;
    const botEdgeY = topEdgeY + layout.layerH;
    const topHalf = halfWidthAt(i, N, layout.baseWidth, parsed.inverted);
    const botHalf = halfWidthAt(i + 1, N, layout.baseWidth, parsed.inverted);

    const polyPoints = [
      [layout.pyramidCx - topHalf, topEdgeY],
      [layout.pyramidCx + topHalf, topEdgeY],
      [layout.pyramidCx + botHalf, botEdgeY],
      [layout.pyramidCx - botHalf, botEdgeY],
    ]
      .map((p) => `${p[0]},${p[1]}`)
      .join(' ');

    const solidColor = resolveSolid(layer, i);
    const fillColor = shapeFill(palette, solidColor, isDark, {
      mode: fillModeFromOptions(parsed.options),
    });

    const layerG = diagramG
      .append('g')
      .attr('class', 'pyramid-layer')
      .attr('data-line-number', layer.lineNumber);

    if (onClickItem) {
      const ln = layer.lineNumber;
      layerG.style('cursor', 'pointer').on('click', () => onClickItem(ln));
    }

    layerG
      .append('polygon')
      .attr('points', polyPoints)
      .attr('fill', fillColor)
      .attr('stroke', solidColor)
      .attr('stroke-width', 2);

    const midY = (topEdgeY + botEdgeY) / 2;
    // Always contrast text color against the fill — that's where the label
    // sits in the common case.
    const textColor = contrastText(
      fillColor,
      palette.textOnFillLight,
      palette.textOnFillDark
    );
    // At narrow apexes the label can horizontally overflow the triangle and
    // spill onto the chart bg, where a single text color can't be readable
    // against both backgrounds. Add a paint-order halo in the opposite
    // contrast (dark halo around light text or vice versa) so the spilled
    // portion stays readable. Only when needed — wide segments don't need
    // the visual noise of a stroke.
    const halfAtY = (y: number): number => {
      const f = clamp((y - layout.pyramidTop) / layout.pyramidH, 0, 1);
      return ((parsed.inverted ? 1 - f : f) * layout.baseWidth) / 2;
    };
    const pl = placeLabel(layout, parsed, i, useAlternate, width, sideMargin);
    const { labelFitsInside, sign, edgeX } = pl;
    if (!labelFitsInside) {
      layerG
        .append('line')
        .attr('x1', edgeX)
        .attr('x2', edgeX + sign * LEADER_LEN)
        .attr('y1', midY)
        .attr('y2', midY)
        .attr('stroke', solidColor)
        .attr('stroke-width', 2);
    }

    const labelText = layerG
      .append('text')
      .attr(
        'x',
        labelFitsInside
          ? layout.pyramidCx
          : edgeX + sign * (LEADER_LEN + LEADER_TEXT_GAP)
      )
      .attr('y', midY)
      .attr('dy', '0.35em')
      .attr(
        'text-anchor',
        labelFitsInside ? 'middle' : sign === 1 ? 'start' : 'end'
      )
      .attr('fill', labelFitsInside ? textColor : palette.text)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', pl.font)
      .attr('font-weight', 'bold');
    if (pl.lines) {
      const lx = labelFitsInside
        ? layout.pyramidCx
        : edgeX + sign * (LEADER_LEN + LEADER_TEXT_GAP);
      labelText.attr('dy', null);
      labelText.append('title').text(labelOneLine(layer.label));
      pl.lines.forEach((ln, k) => {
        labelText
          .append('tspan')
          .attr('x', lx)
          .attr(
            'dy',
            k === 0
              ? `${0.35 - ((pl.lines!.length - 1) * LABEL_LINE_HEIGHT) / 2}em`
              : `${LABEL_LINE_HEIGHT}em`
          )
          .text(ln);
      });
    } else {
      renderInlineText(labelText, layer.label, palette);
    }

    // Description: render both short (truncated) and full variants.
    // CSS toggles visibility during highlight.
    if (layer.description.length > 0) {
      const side: Side = useAlternate
        ? i % 2 === 0
          ? 'right'
          : 'left'
        : 'right';
      const wrap = layout.wraps[i]!;
      // Connector tying the description to its band across the gap.
      const descEdgeX =
        layout.pyramidCx + (side === 'right' ? 1 : -1) * halfAtY(midY);
      const descBarX =
        side === 'right'
          ? layout.rightAccentX - 6
          : layout.leftAccentX + DESC_ACCENT_WIDTH + 6;
      layerG
        .append('line')
        .attr('x1', descEdgeX)
        .attr('x2', descBarX)
        .attr('y1', midY)
        .attr('y2', midY)
        .attr('stroke', solidColor)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '2 3')
        .attr('stroke-opacity', 0.7);
      renderLayerDescriptions(
        diagramG,
        layer,
        side,
        wrap,
        layout,
        midY,
        solidColor,
        palette,
        titleH + V_MARGIN,
        height - V_MARGIN,
        onClickItem
      );
    }
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, {
    size: exportDims ? 'grow' : 'fit',
  });
}

/**
 * Render for CLI/export (no click handlers).
 */
export function renderPyramidForExport(
  container: HTMLDivElement,
  parsed: ParsedPyramid,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions
): void {
  renderPyramid(container, parsed, palette, isDark, undefined, exportDims);
}

// ============================================================
// Layout
// ============================================================

interface LayoutInput {
  width: number;
  usableWidth: number;
  sideMargin: number;
  bodyTop: number;
  bodyHeight: number;
  layers: readonly PyramidLayer[];
  hasDescription: boolean;
  alternate: boolean;
  shareScale: number;
  /** Width kept clear on the left for outside tier names; 0 for none. */
  nameColumn: number;
}

interface PyramidLayout {
  alternate: boolean;
  /** True when a name column is reserved on the left. */
  hasNameColumn: boolean;
  baseWidth: number;
  pyramidCx: number;
  pyramidTop: number;
  pyramidH: number;
  layerH: number;
  labelFont: number;
  descFont: number;
  descLineHeight: number;
  /** Column widths: text-wrap budget, per side. */
  rightTextX: number;
  rightTextWidth: number;
  leftTextX: number;
  leftTextWidth: number;
  rightAccentX: number;
  leftAccentX: number;
  wraps: WrappedDescription[];
}

function computeLayout(input: LayoutInput): PyramidLayout {
  const {
    width,
    usableWidth,
    sideMargin,
    bodyTop,
    bodyHeight,
    layers,
    hasDescription,
    alternate,
    shareScale,
    nameColumn,
  } = input;
  const N = layers.length;

  const pyramidShareFrac = hasDescription
    ? alternate
      ? PYRAMID_SHARE_ALTERNATE
      : PYRAMID_SHARE_WITH_DESC
    : BASE_WIDTH_FRAC_NO_DESC;
  // The column plus the leader that reaches into it.
  const nameReserve =
    nameColumn > 0 ? nameColumn + LEADER_LEN + LEADER_TEXT_GAP : 0;
  // With descriptions the pyramid gives up the reserve, so their column stays.
  const pyramidBandWidth = hasDescription
    ? usableWidth * pyramidShareFrac * shareScale - nameReserve
    : Math.min(
        usableWidth * pyramidShareFrac * shareScale,
        usableWidth - nameReserve
      );

  const maxBaseByHeight = bodyHeight / PITCH_RATIO;
  const baseWidth = Math.min(pyramidBandWidth, maxBaseByHeight);
  const pyramidH = baseWidth * PITCH_RATIO;

  let pyramidCx: number;
  if (!hasDescription) {
    pyramidCx = width / 2 + nameReserve / 2;
  } else if (alternate) {
    pyramidCx = width / 2;
  } else {
    pyramidCx = sideMargin + nameReserve + pyramidBandWidth / 2;
  }

  // Top-aligned: centring a height-slack pyramid leaves a dead band under the title.
  const pyramidTop = bodyTop;
  const layerH = pyramidH / N;

  // Font sizes scale with layer height.
  const labelFont = clamp(
    Math.round(layerH * 0.38),
    LABEL_FONT_MIN,
    LABEL_FONT_MAX
  );
  const descFont = clamp(
    Math.round(layerH * 0.22),
    DESC_FONT_MIN,
    DESC_FONT_MAX
  );
  const descLineHeight = Math.round(descFont * 1.35);

  // Description columns.
  // Right column: from right edge of pyramid (+ DESC_GAP) to (width - sideMargin).
  // Left column (alternate only): from sideMargin to left edge of pyramid (- DESC_GAP).
  const pyramidRightEdge = pyramidCx + baseWidth / 2;
  const pyramidLeftEdge = pyramidCx - baseWidth / 2;

  const rightAccentX = pyramidRightEdge + DESC_GAP;
  const rightTextX = rightAccentX + DESC_ACCENT_WIDTH + DESC_ACCENT_GAP;
  const rightTextWidth = Math.max(80, width - sideMargin - rightTextX);

  const leftAccentX = pyramidLeftEdge - DESC_GAP - DESC_ACCENT_WIDTH;
  const leftTextWidth = Math.max(
    80,
    leftAccentX - DESC_ACCENT_GAP - sideMargin
  );
  const leftTextX = sideMargin;

  // Per-layer wrapping (measurement pass).
  const wraps: WrappedDescription[] = layers.map((layer, i) => {
    if (layer.description.length === 0) {
      return { allLines: [], overflows: false, shortLineCount: 0 };
    }
    const side: Side = alternate ? (i % 2 === 0 ? 'right' : 'left') : 'right';
    const colWidth = side === 'right' ? rightTextWidth : leftTextWidth;
    const wrapped = wrapDescription(layer.description, colWidth, descFont);
    // Visible cap: lines that fit the layer band with a little breathing room.
    const bandCap = Math.max(1, Math.floor(layerH / descLineHeight) - 0);
    const overflows = wrapped.length > bandCap;
    const shortLineCount = overflows ? bandCap : wrapped.length;
    return { allLines: wrapped, overflows, shortLineCount };
  });

  return {
    alternate,
    hasNameColumn: nameColumn > 0,
    baseWidth,
    pyramidCx,
    pyramidTop,
    pyramidH,
    layerH,
    labelFont,
    descFont,
    descLineHeight,
    rightTextX,
    rightTextWidth,
    leftTextX,
    leftTextWidth,
    rightAccentX,
    leftAccentX,
    wraps,
  };
}

function halfWidthAt(
  edgeIdx: number,
  n: number,
  baseWidth: number,
  inverted: boolean
): number {
  const topNarrow = !inverted;
  const frac = topNarrow ? edgeIdx / n : (n - edgeIdx) / n;
  return (frac * baseWidth) / 2;
}

// ============================================================
// Descriptions
// ============================================================

function renderLayerDescriptions(
  parentG: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  layer: PyramidLayer,
  side: Side,
  wrap: WrappedDescription,
  layout: PyramidLayout,
  midY: number,
  accentColor: string,
  palette: PaletteColors,
  topBound: number,
  bottomBound: number,
  onClickItem?: (lineNumber: number) => void
): void {
  const { descFont, descLineHeight } = layout;
  const accentX = side === 'right' ? layout.rightAccentX : layout.leftAccentX;
  const textX = side === 'right' ? layout.rightTextX : layout.leftTextX;
  const textAnchor: 'start' | 'end' = side === 'right' ? 'start' : 'end';
  // For right-anchored (left-column) text, x is the right edge of the column.
  const textLineX =
    side === 'right' ? textX : layout.leftAccentX - DESC_ACCENT_GAP;
  // For right-side bullets, anchor the glyph at the column's left edge and
  // let body text flow rightward. For left-side bullets, the column sits to
  // the LEFT of the bar and plain text right-aligns to the bar — to keep
  // the visual block tight against the bar (rather than floating at the
  // canvas margin), measure the widest bullet line per variant and
  // right-anchor the bullet block as a whole. Hanging indent is preserved
  // because all bullet rows still share the same body-column x.
  const bulletColRightEdge = layout.leftAccentX - DESC_ACCENT_GAP;
  const computeBulletColLeftX = (lines: WrappedDescLine[]): number => {
    if (side === 'right') return layout.rightTextX;
    let maxBodyW = 0;
    for (const l of lines) {
      if (l.kind === 'bullet-first' || l.kind === 'bullet-cont') {
        maxBodyW = Math.max(maxBodyW, measureText(l.text, descFont));
      }
    }
    return bulletColRightEdge - maxBodyW - BULLET_BODY_INDENT;
  };

  // Full-reveal budget: how many wrapped lines can fit between title and
  // bottom margin. Truncate beyond that.
  const availableH = bottomBound - topBound;
  const fullMaxLines = Math.max(1, Math.floor(availableH / descLineHeight));
  const fullLines = truncateWithEllipsis(wrap.allLines, fullMaxLines);

  // If the whole (full-budget) content fits the layer band, render once.
  if (!wrap.overflows) {
    renderDescriptionVariant({
      parentG,
      layer,
      lines: wrap.allLines,
      className: 'pyramid-desc',
      accentX,
      accentColor,
      textX: textLineX,
      textAnchor,
      side,
      bulletColLeftX: computeBulletColLeftX(wrap.allLines),
      midY,
      descFont,
      descLineHeight,
      palette,
      topBound,
      bottomBound,
      ...(onClickItem !== undefined && { onClickItem }),
      variant: 'short',
    });
    return;
  }

  // Overflow case: render short (visible by default) + full (revealed on highlight).
  const shortLines = buildShortLines(wrap);
  renderDescriptionVariant({
    parentG,
    layer,
    lines: shortLines,
    className: 'pyramid-desc pyramid-desc-short',
    accentX,
    accentColor,
    textX: textLineX,
    textAnchor,
    side,
    bulletColLeftX: computeBulletColLeftX(shortLines),
    midY,
    descFont,
    descLineHeight,
    palette,
    topBound,
    bottomBound,
    ...(onClickItem !== undefined && { onClickItem }),
    variant: 'short',
  });

  renderDescriptionVariant({
    parentG,
    layer,
    lines: fullLines,
    className: 'pyramid-desc pyramid-desc-full',
    accentX,
    accentColor,
    textX: textLineX,
    textAnchor,
    side,
    bulletColLeftX: computeBulletColLeftX(fullLines),
    midY,
    descFont,
    descLineHeight,
    palette,
    topBound,
    bottomBound,
    ...(onClickItem !== undefined && { onClickItem }),
    variant: 'full',
  });
}

interface LabelPlacement {
  labelFitsInside: boolean;
  sign: 1 | -1;
  edgeX: number;
  font: number;
  /** Set only when an outside name had to wrap or truncate. */
  lines: string[] | null;
  /** True when the name needed `…` even at the minimum font. */
  truncated: boolean;
}

function placeLabel(
  layout: PyramidLayout,
  parsed: ParsedPyramid,
  i: number,
  useAlternate: boolean,
  width: number,
  sideMargin: number
): LabelPlacement {
  const layer = parsed.layers[i]!;
  const midY = layout.pyramidTop + (i + 0.5) * layout.layerH;
  const halfAtY = (y: number): number => {
    const f = clamp((y - layout.pyramidTop) / layout.pyramidH, 0, 1);
    return ((parsed.inverted ? 1 - f : f) * layout.baseWidth) / 2;
  };
  const labelW = measureText(layer.label, layout.labelFont, { bold: true });
  // Fit test at the NARROW end of the text's vertical extent, so a label
  // that fits at mid-band but clips at its cap line still counts as spilling.
  const narrowY = parsed.inverted
    ? midY + layout.labelFont * 0.5
    : midY - layout.labelFont * 0.5;
  const labelFitsInside = halfAtY(narrowY) * 2 > labelW + LABEL_FIT_PAD;
  // A label that cannot fit moves outside the triangle on the side opposite
  // its description, tied to its band by a short leader line.
  const descSide: Side = useAlternate
    ? i % 2 === 0
      ? 'right'
      : 'left'
    : 'right';
  const labelSide: Side =
    layer.description.length > 0 && descSide === 'left' ? 'right' : 'left';
  const sign = labelSide === 'right' ? 1 : -1;
  const edgeX = layout.pyramidCx + sign * halfAtY(midY);
  const base: LabelPlacement = {
    labelFitsInside,
    sign,
    edgeX,
    font: layout.labelFont,
    lines:
      labelLineCount(layer.label) > 1 ? splitLabelBreaks(layer.label) : null,
    truncated: false,
  };
  if (labelFitsInside) return base;
  const textX = edgeX + sign * (LEADER_LEN + LEADER_TEXT_GAP);
  const room = sign === 1 ? width - sideMargin - textX : textX - sideMargin;
  if (labelW <= room) return base;
  const opts = { bold: true };
  for (let f = layout.labelFont; f >= LABEL_FONT_MIN; f--) {
    const lines = wrapTextToWidth(layer.label, f, room, opts);
    // The name column leaves a smaller pyramid. There a smaller font beats a
    // name taller than its band, which runs into the next name or up under the
    // title. The smallest font is taken as it is.
    const inBand =
      !layout.hasNameColumn ||
      f === LABEL_FONT_MIN ||
      lines.length * LABEL_LINE_HEIGHT * f <= layout.layerH;
    if (
      inBand &&
      lines.length <= LABEL_MAX_LINES &&
      lines.every((l) => measureText(l, f, opts) <= room)
    ) {
      return { ...base, font: f, lines };
    }
  }
  const f = LABEL_FONT_MIN;
  const lines = wrapTextToWidth(layer.label, f, room, opts);
  const kept = lines.slice(0, LABEL_MAX_LINES);
  const last = kept.length - 1;
  kept[last] = lines.slice(last).join(' ');
  return {
    ...base,
    font: f,
    lines: kept.map((l) => truncateText(l, f, room, opts)),
    truncated: true,
  };
}

function truncateWithEllipsis(
  lines: WrappedDescLine[],
  maxLines: number
): WrappedDescLine[] {
  if (lines.length <= maxLines) return lines.slice();
  const visible = lines.slice(0, maxLines);
  if (visible.length === 0) return visible;
  // Length checked above.
  const last = visible[visible.length - 1]!;
  visible[visible.length - 1] = {
    ...last,
    text: last.text.endsWith('…') ? last.text : `${last.text} …`,
  };
  return visible;
}

function buildShortLines(wrap: WrappedDescription): WrappedDescLine[] {
  if (!wrap.overflows) return wrap.allLines.slice();
  const visible = wrap.allLines.slice(0, wrap.shortLineCount);
  if (visible.length === 0) return [];
  // Length checked above.
  const last = visible[visible.length - 1]!;
  visible[visible.length - 1] = {
    ...last,
    text: last.text.endsWith('…') ? last.text : `${last.text} …`,
  };
  return visible;
}

interface RenderVariantArgs {
  parentG: d3Selection.Selection<SVGGElement, unknown, null, undefined>;
  layer: PyramidLayer;
  lines: WrappedDescLine[];
  className: string;
  accentX: number;
  accentColor: string;
  textX: number;
  textAnchor: 'start' | 'end';
  /**
   * Side of the pyramid the description sits on. Bullet lines are always
   * laid out left-to-right with the glyph at the column's left edge so
   * continuation lines align under the body — regardless of which side
   * the column is on.
   */
  side: Side;
  bulletColLeftX: number;
  midY: number;
  descFont: number;
  descLineHeight: number;
  palette: PaletteColors;
  topBound: number;
  bottomBound: number;
  onClickItem?: (lineNumber: number) => void;
  variant: 'short' | 'full';
}

function renderDescriptionVariant(args: RenderVariantArgs): void {
  const {
    parentG,
    layer,
    lines,
    className,
    accentX,
    accentColor,
    textX,
    textAnchor,
    bulletColLeftX,
    midY,
    descFont,
    descLineHeight,
    palette,
    topBound,
    bottomBound,
    onClickItem,
    variant,
  } = args;
  if (lines.length === 0) return;

  // Center the block on midY, but clamp so it stays between topBound/bottomBound.
  const totalH = lines.length * descLineHeight;
  let startY = midY - totalH / 2 + descLineHeight / 2;
  const accentPad = Math.max(4, Math.round(descFont * 0.3));
  const blockTop = startY - descLineHeight / 2 - accentPad;
  const blockBottom =
    startY +
    (lines.length - 1) * descLineHeight +
    descLineHeight / 2 +
    accentPad;

  let shift = 0;
  if (blockTop < topBound) shift = topBound - blockTop;
  else if (blockBottom > bottomBound) shift = bottomBound - blockBottom;
  startY += shift;

  const accentTop = startY - descLineHeight / 2 - accentPad;
  const accentH = totalH + accentPad * 2;

  const descG = parentG
    .append('g')
    .attr('class', className)
    .attr('data-line-number', layer.lineNumber)
    .attr('data-variant', variant);

  if (onClickItem) {
    const ln = layer.lineNumber;
    descG.style('cursor', 'pointer').on('click', () => onClickItem(ln));
  }

  descG
    .append('rect')
    .attr('x', accentX)
    .attr('y', accentTop)
    .attr('width', DESC_ACCENT_WIDTH)
    .attr('height', accentH)
    .attr('rx', DESC_ACCENT_WIDTH / 2)
    .attr('fill', accentColor);

  for (let j = 0; j < lines.length; j++) {
    // In-bounds by loop guard.
    const line = lines[j]!;
    const y = startY + j * descLineHeight;
    const isBullet =
      line.kind === 'bullet-first' || line.kind === 'bullet-cont';
    if (line.kind === 'bullet-first') {
      descG
        .append('text')
        .attr('x', bulletColLeftX)
        .attr('y', y)
        .attr('dy', '0.35em')
        .attr('text-anchor', 'start')
        .attr('fill', palette.text)
        .attr('font-family', FONT_FAMILY)
        .attr('font-size', descFont)
        .attr('font-weight', 'normal')
        .text('•');
    }
    const t = descG
      .append('text')
      .attr('x', isBullet ? bulletColLeftX + BULLET_BODY_INDENT : textX)
      .attr('y', y)
      .attr('dy', '0.35em')
      .attr('text-anchor', isBullet ? 'start' : textAnchor)
      .attr('fill', palette.text)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', descFont)
      .attr('font-weight', 'normal');
    renderInlineText(t, line.text, palette);
  }
}

// ============================================================
// Text wrapping
// ============================================================

/**
 * Wrap a layer's description. Bullet lines (leading "- " or "• ") are split
 * by the shared helper into bullet-first / bullet-cont rows so the renderer
 * can place the glyph at the column edge and align continuation lines under
 * the body. Empty source lines render as a blank "plain" row to preserve
 * paragraph spacing.
 */
function wrapDescription(
  lines: readonly string[],
  maxWidth: number,
  fontSize: number
): WrappedDescLine[] {
  const avgCharW = fontSize * CHAR_WIDTH_RATIO;
  const maxChars = Math.max(8, Math.floor(maxWidth / avgCharW));
  const normalized = lines.map((l) =>
    l.startsWith('- ') ? '• ' + l.slice(2) : l
  );
  return wrapDescriptionLines(normalized, maxChars);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}
