import * as d3Selection from 'd3-selection';
import { growChartFrame } from '../utils/chart-frame';
import { FONT_FAMILY } from '../fonts';
import {
  FRAME_BODY_TOP,
  LEGEND_BODY_GAP,
  TITLE_FONT_SIZE,
  TITLE_Y,
} from '../utils/title-constants';
import { contrastText, shapeFill } from '../palettes/color-utils';
import type { PaletteColors } from '../palettes';
import type { D3ExportDimensions } from '../utils/d3-types';
import type { CompactViewState } from '../sharing';
import { parseInlineMarkdown } from '../utils/inline-markdown';
import { safeHref } from '../utils/safe-href';
import {
  measureText,
  labelOneLine,
  splitLabelBreaks,
  truncateText,
  wrapTextToWidth,
} from '../utils/text-measure';
import { appendTextLines } from '../utils/label-lines';
import type {
  ParsedTechRadar,
  QuadrantPosition,
  TechRadarBlip,
  TechRadarRenderOptions,
} from './types';
import {
  computeRadarLayout,
  getRadarGeometry,
  getQuadrantArc,
  POSITION_ORDER,
} from './layout';
import {
  resolveQuadrantColor,
  ringBandFill,
  ringLabelColor,
  renderTrendIndicator,
  DIM_OPACITY,
  TREND_ITEMS,
} from './shared';
import { ScaleContext } from '../utils/scaling';
import { renderQuadrantFocus } from './interactive';
import { renderIntegratedLegend } from '../utils/legend-integration';
import { getMaxLegendReservedHeight } from '../utils/legend-layout';
import { legendSuppressed } from '../utils/parsing';
import type {
  LegendConfig,
  LegendCallbacks,
  LegendPalette,
} from '../utils/legend-types';

// ============================================================
// Constants
// ============================================================

const BLIP_RADIUS = 12;
const BLIP_FONT_SIZE = 9;
const RING_LABEL_FONT_SIZE = 13;
const QUADRANT_LABEL_FONT_SIZE = 18;

const LISTING_FONT_SIZE = 12;
const LISTING_HEADER_FONT_SIZE = 13;
const LISTING_TOP_MARGIN = 24;
const LISTING_COL_GAP = 16;
const LISTING_LINE_HEIGHT = 24;
/** Most lines one blip-legend entry takes before its name ends in `…`. */
const LISTING_MAX_ENTRY_LINES = 3;

// ============================================================
// SVG Init (local, matches d3.ts pattern)
// ============================================================

function initRadarSvg(
  container: HTMLDivElement,
  palette: PaletteColors,
  exportDims?: D3ExportDimensions
): {
  svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>;
  width: number;
  height: number;
  textColor: string;
  mutedColor: string;
  bgColor: string;
} | null {
  d3Selection.select(container).selectAll(':not([data-d3-tooltip])').remove();
  const width = exportDims?.width ?? container.clientWidth;
  const height = exportDims?.height ?? container.clientHeight;
  if (width <= 0 || height <= 0) return null;
  const textColor = palette.text;
  const mutedColor = palette.border;
  const bgColor = palette.bg;
  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMid meet')
    .style('background', bgColor);
  return { svg, width, height, textColor, mutedColor, bgColor };
}

// ============================================================
// Main Renderer
// ============================================================

export function renderTechRadar(
  container: HTMLDivElement,
  parsed: ParsedTechRadar,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: D3ExportDimensions,
  viewState?: CompactViewState,
  options?: TechRadarRenderOptions
): void {
  if (parsed.quadrants.length === 0 || parsed.rings.length === 0) return;

  // If a quadrant is focused, delegate to the interactive module
  // (but NOT for export — always export the full radar with blip legend)
  if (viewState?.rq && !exportDims) {
    renderQuadrantFocus(
      container,
      parsed,
      viewState.rq as QuadrantPosition,
      palette,
      isDark,
      onClickItem,
      exportDims,
      options
    );
    return;
  }

  // Determine if listing is visible — default ON on every surface (decision
  // #48): the runtime option wins on live render; otherwise `no-blip-legend`
  // in source suppresses it everywhere.
  const directiveOff = parsed.options['no-blip-legend'] === 'on';
  const showListing = exportDims
    ? !directiveOff
    : (options?.showListing ?? !directiveOff);

  const init = initRadarSvg(container, palette, exportDims);
  if (!init) return;
  const { svg, width, height, textColor, mutedColor } = init;

  const colCount = parsed.quadrants.length;
  const listingIdealWidth = colCount * 200 + LISTING_COL_GAP * (colCount + 1);
  const radarIdealWidth = 500;
  const idealWidth = Math.max(listingIdealWidth, radarIdealWidth);
  const ctx = exportDims
    ? ScaleContext.identity()
    : ScaleContext.from(width, idealWidth);

  const sBlipRadius = ctx.structural(BLIP_RADIUS);
  const sBlipFontSize = ctx.text(BLIP_FONT_SIZE);
  const sRingLabelFontSize = ctx.text(RING_LABEL_FONT_SIZE);
  const sQuadrantLabelFontSize = ctx.text(QUADRANT_LABEL_FONT_SIZE);
  const sTitleFontSize = ctx.text(TITLE_FONT_SIZE);
  const sListingFontSize = ctx.text(LISTING_FONT_SIZE);
  const sListingHeaderFontSize = ctx.text(LISTING_HEADER_FONT_SIZE);
  const sListingTopMargin = ctx.aesthetic(LISTING_TOP_MARGIN);
  const sListingColGap = ctx.aesthetic(LISTING_COL_GAP);
  const sListingLineHeight = ctx.structural(LISTING_LINE_HEIGHT);
  const sListingBlipR = ctx.structural(LISTING_BLIP_R);

  const listingHeight = showListing
    ? estimateListingHeight(parsed, sListingLineHeight, sListingTopMargin, {
        totalWidth: width,
        colGap: sListingColGap,
        blipR: sListingBlipR,
        fontSize: sListingFontSize,
      })
    : 0;

  const radarHeight = Math.max(
    200,
    height - listingHeight - (showListing ? sListingTopMargin : 0)
  );
  const radarWidth = width;

  // ── Title ──
  const titleY = TITLE_Y;
  const showTitle = !!parsed.title && parsed.options['no-title'] !== 'on';
  let titleEl: SVGTextElement | null = null;
  if (showTitle) {
    titleEl = svg
      .append('text')
      .attr('class', 'chart-title')
      .attr('x', radarWidth / 2)
      .attr('y', titleY)
      .attr('text-anchor', 'middle')
      .attr('fill', textColor)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', sTitleFontSize)
      .attr('font-weight', 'bold')
      .text(parsed.title)
      .node();
  }

  // ── Legend controls (centered, standard legend system) ──
  let legendReservedHeight = 0;
  if (
    !exportDims &&
    options?.onToggleListing &&
    !legendSuppressed(parsed.options)
  ) {
    const legendY = showTitle ? titleY + 8 : 4;
    const legendG = svg
      .append('g')
      .attr('transform', `translate(0, ${legendY})`);

    const legendConfig: LegendConfig = {
      groups: [
        {
          name: 'Trends',
          entries: TREND_ITEMS.map((item) => ({
            value: item.label,
            color: palette.textMuted,
          })),
        },
      ],
      position: { placement: 'top-center', titleRelation: 'below-title' },
      mode: options?.exportMode ? 'export' : 'preview',
      controlsGroup: {
        toggles: [
          {
            id: 'blip-legend',
            type: 'toggle',
            label: 'Blip Legend',
            active: showListing,
            onToggle: (active: boolean) => options.onToggleListing!(active),
          },
        ],
      },
      ...(options.controlsHost !== undefined && {
        controlsHost: options.controlsHost,
      }),
    };
    const legendPalette: LegendPalette = {
      text: palette.text,
      textMuted: palette.textMuted,
      bg: palette.bg,
      surface: palette.surface,
      primary: palette.primary,
    };
    const legendCallbacks: LegendCallbacks = {
      ...(options.onLegendGroupToggle !== undefined && {
        onGroupToggle: options.onLegendGroupToggle,
      }),
      ...(options.onToggleControlsExpand !== undefined && {
        onControlsExpand: options.onToggleControlsExpand,
      }),
      onControlsToggle: (id, active) => {
        if (id === 'blip-legend' && options.onToggleListing) {
          options.onToggleListing(active);
        }
      },
      onEntryHover: (_groupName, entryValue) => {
        if (!entryValue) {
          // Hover out — restore all
          svg
            .selectAll<SVGElement, unknown>('[data-trend]')
            .style('opacity', '1');
          return;
        }
        // Map entry label back to trend value
        const item = TREND_ITEMS.find((t) => t.label === entryValue);
        if (!item) return;
        const trendVal = item.trend ?? 'stable';
        svg
          .selectAll<SVGElement, unknown>('[data-trend]')
          .style('opacity', function () {
            return this.getAttribute('data-trend') === trendVal
              ? '1'
              : String(DIM_OPACITY);
          });
      },
    };

    renderIntegratedLegend(legendG, {
      frame: parsed.frame,
      ...legendConfig,
      palette: legendPalette,
      isDark,
      width,
      activeGroup: options?.activeLegendGroup ?? null,
      ...(options.controlsExpanded !== undefined && {
        controlsExpanded: options.controlsExpanded,
      }),
      callbacks: legendCallbacks,
    });
    legendReservedHeight = getMaxLegendReservedHeight(legendConfig, width) + 8;
  }

  const radarTop =
    legendReservedHeight > 0
      ? (showTitle ? titleY + 8 : 4) +
        (legendReservedHeight - 8) +
        LEGEND_BODY_GAP
      : showTitle
        ? FRAME_BODY_TOP
        : 8;
  const radarAreaHeight = radarHeight - radarTop;
  const radarAreaWidth = radarWidth;

  const { cx, cy, maxRadius, ringBandWidth } = getRadarGeometry(
    radarAreaWidth,
    radarAreaHeight,
    parsed.rings.length
  );
  // Top-aligned: the ring sits centred in its box, so lift it by the slack
  // above it and the top of the ring lands on the band.
  // A top-corner quadrant label's cap rises above the ring when it is
  // taller than its baseline offset (16); reserve that too.
  const labelPoke = Math.max(0, sQuadrantLabelFontSize - 16);
  const offsetY = showTitle
    ? radarTop - (cy - maxRadius) + labelPoke
    : radarTop;

  const radarGroup = svg
    .append('g')
    .attr('transform', `translate(0, ${offsetY})`);

  if (ctx.isBelowFloor) {
    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', '100%');
  }

  // ── Ring segments (per quadrant arc slices for hover highlighting) ──
  for (let ri = parsed.rings.length - 1; ri >= 0; ri--) {
    const innerR = ri * ringBandWidth;
    const outerR = (ri + 1) * ringBandWidth;
    const fillColor = ringBandFill(palette, ri);
    // In-bounds by loop guard (ri in [0, parsed.rings.length)).
    const ringName = parsed.rings[ri]!.name;

    for (const quadrant of parsed.quadrants) {
      const { startAngle, endAngle } = getQuadrantArc(quadrant.position);
      const path = buildArcSlicePath(
        cx,
        cy,
        innerR,
        outerR,
        startAngle,
        endAngle
      );

      radarGroup
        .append('path')
        .attr('d', path)
        .attr('fill', fillColor)
        .attr('stroke', mutedColor)
        .attr('stroke-width', 0.5)
        .attr('data-ring-segment', '')
        .attr('data-quadrant', quadrant.position)
        .attr('data-ring', ringName);
    }
  }

  // ── Quadrant divider lines ──
  radarGroup
    .append('line')
    .attr('x1', cx - maxRadius)
    .attr('y1', cy)
    .attr('x2', cx + maxRadius)
    .attr('y2', cy)
    .attr('stroke', mutedColor)
    .attr('stroke-width', 1);
  radarGroup
    .append('line')
    .attr('x1', cx)
    .attr('y1', cy - maxRadius)
    .attr('x2', cx)
    .attr('y2', cy + maxRadius)
    .attr('stroke', mutedColor)
    .attr('stroke-width', 1);

  // ── Ring labels (along vertical axis, centered — avoids horizontal collision) ──
  for (let ri = 0; ri < parsed.rings.length; ri++) {
    const rCenter = (ri + 0.5) * ringBandWidth;

    if (ri === 0) {
      // Innermost ring: dead center
      radarGroup
        .append('text')
        .attr('x', cx)
        .attr('y', cy)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('fill', ringLabelColor(palette))
        .attr('font-family', FONT_FAMILY)
        .attr('font-size', sRingLabelFontSize)
        .attr('font-weight', 'bold')
        // In-bounds by loop guard (ri < parsed.rings.length).
        .text(parsed.rings[ri]!.name);
    } else {
      // Above center
      radarGroup
        .append('text')
        .attr('x', cx)
        .attr('y', cy - rCenter)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('fill', ringLabelColor(palette))
        .attr('font-family', FONT_FAMILY)
        .attr('font-size', sRingLabelFontSize)
        .attr('font-weight', 'bold')
        // In-bounds by loop guard (ri < parsed.rings.length).
        .text(parsed.rings[ri]!.name);

      // Below center (mirrored)
      radarGroup
        .append('text')
        .attr('x', cx)
        .attr('y', cy + rCenter)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('fill', ringLabelColor(palette))
        .attr('font-family', FONT_FAMILY)
        .attr('font-size', sRingLabelFontSize)
        .attr('font-weight', 'bold')
        // In-bounds by loop guard (ri < parsed.rings.length).
        .text(parsed.rings[ri]!.name);
    }
  }

  // ── Quadrant labels in corners ──
  for (const quadrant of parsed.quadrants) {
    const qColor = resolveQuadrantColor(
      quadrant.position,
      quadrant.color,
      palette
    );
    const {
      x: labelX,
      y: labelY,
      anchor,
    } = getQuadrantLabelPosition(quadrant.position, cx, cy, maxRadius);
    const labelGroup = radarGroup
      .append('g')
      .attr('data-line-number', quadrant.lineNumber)
      .style('cursor', 'pointer');

    renderQuadrantLabel(
      labelGroup,
      quadrant.name,
      labelX,
      labelY,
      anchor,
      qColor,
      maxRadius * 0.9,
      sQuadrantLabelFontSize
    );
  }

  // ── Interactive ring×quadrant hover hit areas (rendered before blips so blips sit on top) ──
  if (!exportDims) {
    renderRingHoverAreas(
      radarGroup,
      svg,
      parsed,
      palette,
      cx,
      cy,
      ringBandWidth,
      maxRadius
    );
  }

  // ── Compute layout and render blips ──
  const layoutPoints = computeRadarLayout(
    parsed,
    radarAreaWidth,
    radarAreaHeight,
    ctx
  );

  // Rich popover for blip details
  const popover = createBlipPopover(container, palette, isDark);
  let pinnedLineNum: string | null = null;

  function showBlipHighlight(
    lineNum: string,
    bx: number,
    by: number,
    blipGroup: d3Selection.Selection<SVGGElement, unknown, null, undefined>
  ) {
    blipGroup.attr(
      'transform',
      `translate(${bx},${by}) scale(1.5) translate(${-bx},${-by})`
    );
    svg
      .selectAll<SVGElement, unknown>('[data-line-number]')
      .style('opacity', function () {
        return this.getAttribute('data-line-number') === lineNum
          ? '1'
          : String(DIM_OPACITY);
      });
  }

  function clearBlipHighlight() {
    svg
      .selectAll<SVGElement, unknown>('[data-line-number]')
      .style('opacity', '1')
      .attr('transform', null);
  }

  for (const point of layoutPoints) {
    const quadrant = parsed.quadrants.find((q) =>
      q.blips.includes(point.blip)
    )!;
    const qColor = resolveQuadrantColor(
      quadrant.position,
      quadrant.color,
      palette
    );

    const blipGroup = radarGroup
      .append('g')
      .attr('data-line-number', point.blip.lineNumber)
      .attr('data-quadrant', quadrant.position)
      .attr('data-ring', point.blip.ring)
      .attr('data-trend', point.blip.trend ?? 'stable')
      .style('cursor', 'pointer');

    // Angle from blip toward radar center in SVG coords (Y-down)
    const angleToCenter = Math.atan2(cy - point.y, cx - point.x);

    // Trend indicator + circle
    renderTrendIndicator(
      blipGroup,
      point.blip.trend,
      qColor,
      point.x,
      point.y,
      sBlipRadius,
      angleToCenter
    );

    // Blip number
    blipGroup
      .append('text')
      .attr('x', point.x)
      .attr('y', point.y + 3)
      .attr('text-anchor', 'middle')
      .attr(
        'fill',
        contrastText(qColor, palette.textOnFillLight, palette.textOnFillDark)
      )
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', sBlipFontSize)
      .attr('font-weight', 'bold')
      .text(point.blip.globalNumber);

    // Hover: show rich popover + highlight
    const lineNum = String(point.blip.lineNumber);
    const bx = point.x;
    const by = point.y;
    blipGroup
      .on('mouseenter', (event: MouseEvent) => {
        if (pinnedLineNum) return; // don't interfere with pinned popover
        showBlipPopover(
          popover,
          point.blip,
          qColor,
          palette,
          isDark,
          event,
          // Tech-radar opts out of solid-fill: blip popover stays in tinted
          // form so it reads consistently against the radar bg regardless of
          // the diagram's option setting.
          undefined
        );
        showBlipHighlight(lineNum, bx, by, blipGroup);
      })
      .on('mousemove', (event: MouseEvent) => {
        if (pinnedLineNum) return;
        positionPopover(popover, event);
      })
      .on('mouseleave', () => {
        if (pinnedLineNum) return;
        hideBlipPopover(popover);
        clearBlipHighlight();
      });

    // Click: pin/unpin the popover (don't stopPropagation so the
    // interactivity hook's document listener can fire for editor navigation)
    blipGroup.on('click', (event: MouseEvent) => {
      (event as MouseEvent & { _blipClick?: boolean })._blipClick = true;
      if (pinnedLineNum === lineNum) {
        // Unpin
        pinnedLineNum = null;
        hideBlipPopover(popover);
        clearBlipHighlight();
      } else {
        // Pin this blip — enable pointer events so links are clickable
        pinnedLineNum = lineNum;
        showBlipPopover(
          popover,
          point.blip,
          qColor,
          palette,
          isDark,
          event,
          // Tech-radar opts out of solid-fill: blip popover stays in tinted
          // form so it reads consistently against the radar bg regardless of
          // the diagram's option setting.
          undefined
        );
        popover.style.pointerEvents = 'auto';
        showBlipHighlight(lineNum, bx, by, blipGroup);
      }
    });
  }

  // Click on empty space clears pinned popover (ignore blip clicks)
  svg.on('click', (event: MouseEvent) => {
    if ((event as MouseEvent & { _blipClick?: boolean })._blipClick) return;
    if (pinnedLineNum) {
      pinnedLineNum = null;
      hideBlipPopover(popover);
      clearBlipHighlight();
    }
  });

  // ── Active line from editor cursor → show popover for that blip ──
  if (options?.activeLine && !pinnedLineNum) {
    const activeLn = options.activeLine;
    // Find the blip that matches this line (or whose description contains this line)
    for (const point of layoutPoints) {
      const blip = point.blip;
      const isOnBlip = blip.lineNumber === activeLn;
      const isOnDesc =
        blip.description.length > 0 &&
        activeLn > blip.lineNumber &&
        activeLn <= blip.lineNumber + blip.description.length;

      if (isOnBlip || isOnDesc) {
        const quadrant = parsed.quadrants.find((q) => q.blips.includes(blip))!;
        const qColor = resolveQuadrantColor(
          quadrant.position,
          quadrant.color,
          palette
        );
        // Show popover at the blip's position
        const svgRect = (svg.node() as SVGSVGElement)?.getBoundingClientRect();
        if (svgRect) {
          const fakeEvent = {
            clientX: svgRect.left + point.x,
            clientY: svgRect.top + offsetY + point.y,
          } as MouseEvent;
          showBlipPopover(
            popover,
            blip,
            qColor,
            palette,
            isDark,
            fakeEvent,
            // Tech-radar opts out of solid-fill: blip popover stays in tinted
            // form so it reads consistently against the radar bg regardless of
            // the diagram's option setting.
            undefined
          );
        }
        // Scale up and dim
        const lineNum = String(blip.lineNumber);
        const blipEl = svg.select(`[data-line-number="${lineNum}"]`);
        if (!blipEl.empty()) {
          blipEl.attr(
            'transform',
            `translate(${point.x},${point.y}) scale(1.5) translate(${-point.x},${-point.y})`
          );
        }
        svg
          .selectAll<SVGElement, unknown>('[data-line-number]')
          .style('opacity', function () {
            return this.getAttribute('data-line-number') === lineNum
              ? '1'
              : String(DIM_OPACITY);
          });
        break;
      }
    }
  }

  // ── Four-column blip listing below radar ──
  if (showListing) {
    renderBlipListing(
      svg,
      parsed,
      palette,
      textColor,
      radarHeight + sListingTopMargin,
      width,
      onClickItem,
      sListingFontSize,
      sListingHeaderFontSize,
      sListingColGap,
      sListingLineHeight,
      sListingBlipR
    );
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, {
    title: titleEl,
    size: exportDims ? 'grow' : 'fit',
  });
}

// ============================================================
// Four-Column Listing
// ============================================================

const LISTING_BLIP_R = 11;

/** Width of one legend column: the canvas less a gap before, between and after. */
function listingColumnWidth(
  totalWidth: number,
  colCount: number,
  colGap: number
): number {
  return (totalWidth - colGap * (colCount + 1)) / colCount;
}

/** Width left for an entry's text once the blip circle and its gap are taken. */
function listingTextWidth(colWidth: number, blipR: number): number {
  return colWidth - blipR * 2 - 8;
}

/**
 * The lines of one legend entry: its name wrapped to `maxWidth`, then ` (ring)`
 * on the last line (the ring is the part the entry exists to give, so it is
 * never the part dropped). An author's `\n` still breaks. An entry that needs
 * more than `LISTING_MAX_ENTRY_LINES` ends its third line with `…`, and only
 * then; one that fits a line is drawn exactly as before.
 */
function listingEntryLines(
  blip: TechRadarBlip,
  fontSize: number,
  maxWidth: number
): string[] {
  const ring = ` (${blip.ring})`;
  const pieces = splitLabelBreaks(blip.name);
  pieces[pieces.length - 1] += ring;
  const lines = pieces
    .flatMap((piece) => wrapTextToWidth(piece, fontSize, maxWidth))
    .map((line) => truncateText(line, fontSize, maxWidth));
  if (lines.length <= LISTING_MAX_ENTRY_LINES) return lines;

  const kept = lines.slice(0, LISTING_MAX_ENTRY_LINES - 1);
  const rest = lines.slice(LISTING_MAX_ENTRY_LINES - 1).join(' ');
  const name = rest.endsWith(ring) ? rest.slice(0, -ring.length) : rest;
  return [
    ...kept,
    truncateText(name, fontSize, maxWidth - measureText(ring, fontSize)) + ring,
  ];
}

function renderBlipListing(
  svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>,
  parsed: ParsedTechRadar,
  palette: PaletteColors,
  textColor: string,
  startY: number,
  totalWidth: number,
  onClickItem?: (lineNumber: number) => void,
  sListingFontSize = LISTING_FONT_SIZE,
  sListingHeaderFontSize = LISTING_HEADER_FONT_SIZE,
  sListingColGap = LISTING_COL_GAP,
  sListingLineHeight = LISTING_LINE_HEIGHT,
  sListingBlipR = LISTING_BLIP_R
): void {
  const colCount = parsed.quadrants.length;
  if (colCount === 0) return;

  const colWidth = listingColumnWidth(totalWidth, colCount, sListingColGap);

  // Sort quadrants in POSITION_ORDER
  const sortedQuadrants = [...parsed.quadrants].sort(
    (a, b) =>
      POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position)
  );

  for (let ci = 0; ci < sortedQuadrants.length; ci++) {
    // In-bounds by loop guard (ci < sortedQuadrants.length).
    const quadrant = sortedQuadrants[ci]!;
    const qColor = resolveQuadrantColor(
      quadrant.position,
      quadrant.color,
      palette
    );
    const colX = sListingColGap + ci * (colWidth + sListingColGap);
    let y = startY;

    // Column header — hover highlights entire quadrant on radar
    const headerText = svg
      .append('text')
      .attr('x', colX)
      .attr('y', y)
      .attr('fill', qColor)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', sListingHeaderFontSize)
      .attr('font-weight', 'bold')
      .style('cursor', 'pointer')
      .text(quadrant.name);

    const qPos = quadrant.position;
    headerText
      .on('mouseenter', () => {
        // Dim everything except this quadrant's blips + ring segments
        svg
          .selectAll<SVGElement, unknown>('[data-quadrant][data-ring]')
          .style('opacity', function () {
            return this.getAttribute('data-quadrant') === qPos
              ? '1'
              : String(DIM_OPACITY);
          });
      })
      .on('mouseleave', () => {
        svg
          .selectAll<SVGElement, unknown>('[data-quadrant][data-ring]')
          .style('opacity', '1');
      });

    y += sListingLineHeight + 6;

    // Sort blips by globalNumber
    const sortedBlips = [...quadrant.blips].sort(
      (a, b) => a.globalNumber - b.globalNumber
    );

    for (const blip of sortedBlips) {
      const itemGroup = svg
        .append('g')
        .attr('data-line-number', blip.lineNumber)
        .attr('data-quadrant', quadrant.position)
        .attr('data-ring', blip.ring)
        .attr('data-trend', blip.trend ?? 'stable')
        .style('cursor', onClickItem ? 'pointer' : 'default');

      const blipCx = colX + sListingBlipR;
      const blipCy = y - sListingBlipR + 2;

      const trendAngle = -Math.PI / 2;
      renderTrendIndicator(
        itemGroup,
        blip.trend,
        qColor,
        blipCx,
        blipCy,
        sListingBlipR,
        trendAngle
      );

      // Number inside the circle
      itemGroup
        .append('text')
        .attr('x', blipCx)
        .attr('y', blipCy + 3)
        .attr('text-anchor', 'middle')
        .attr(
          'fill',
          contrastText(qColor, palette.textOnFillLight, palette.textOnFillDark)
        )
        .attr('font-family', FONT_FAMILY)
        .attr('font-size', 9)
        .attr('font-weight', 'bold')
        .text(blip.globalNumber);

      // Blip name + ring — wrapped to the column width, ring kept on the last line
      const textX = colX + sListingBlipR * 2 + 6;
      const labelLines = listingEntryLines(
        blip,
        sListingFontSize,
        listingTextWidth(colWidth, sListingBlipR)
      );

      appendTextLines(
        itemGroup
          .append('text')
          .attr('x', textX)
          .attr('y', y)
          .attr('fill', textColor)
          .attr('font-family', FONT_FAMILY)
          .attr('font-size', sListingFontSize),
        labelLines,
        { align: 'top' }
      );

      // Cross-highlight: hover listing blip → highlight + scale up radar blip
      const ln = String(blip.lineNumber);
      itemGroup
        .on('mouseenter', () => {
          svg
            .selectAll<SVGElement, unknown>('[data-line-number]')
            .style('opacity', function () {
              const isMatch = this.getAttribute('data-line-number') === ln;
              // Scale up the matching radar blip (not listing items)
              if (
                isMatch &&
                this.getAttribute('data-quadrant') &&
                this.closest('g[transform]')
              ) {
                const bbox = (this as SVGGraphicsElement).getBBox?.();
                if (bbox) {
                  const bx = bbox.x + bbox.width / 2;
                  const by = bbox.y + bbox.height / 2;
                  this.setAttribute(
                    'transform',
                    `translate(${bx},${by}) scale(1.5) translate(${-bx},${-by})`
                  );
                }
              }
              return isMatch ? '1' : String(DIM_OPACITY);
            });
        })
        .on('mouseleave', () => {
          svg
            .selectAll<SVGElement, unknown>('[data-line-number]')
            .style('opacity', '1')
            .attr('transform', null);
        });

      if (onClickItem) {
        itemGroup.on('click', () => onClickItem(blip.lineNumber));
      }

      y += sListingLineHeight * labelLines.length;
    }
  }
}

// ============================================================
// Ring×Quadrant Hover Interactivity
// ============================================================

/**
 * Render transparent arc hit areas for each ring×quadrant slice.
 * On hover, dims all blips (radar + listing) except those in the hovered slice.
 */
function renderRingHoverAreas(
  radarGroup: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>,
  parsed: ParsedTechRadar,
  palette: PaletteColors,
  cx: number,
  cy: number,
  ringBandWidth: number,
  _maxRadius: number
): void {
  for (const quadrant of parsed.quadrants) {
    const { startAngle, endAngle } = getQuadrantArc(quadrant.position);
    const qColor = resolveQuadrantColor(
      quadrant.position,
      quadrant.color,
      palette
    );

    for (let ri = 0; ri < parsed.rings.length; ri++) {
      const innerR = ri * ringBandWidth;
      const outerR = (ri + 1) * ringBandWidth;
      // In-bounds by loop guard (ri < parsed.rings.length).
      const ringName = parsed.rings[ri]!.name;

      const path = buildArcSlicePath(
        cx,
        cy,
        innerR,
        outerR,
        startAngle,
        endAngle
      );

      const hitArea = radarGroup
        .append('path')
        .attr('d', path)
        .attr('fill', 'transparent')
        .style('cursor', 'pointer');

      hitArea
        .on('mouseenter', () => {
          // Tint the hovered slice via the overlay
          hitArea.attr('fill', qColor).attr('opacity', 0.15);
          // Dim all blips/listing except matching ring+quadrant
          svg
            .selectAll<SVGElement, unknown>('[data-quadrant][data-ring]')
            .style('opacity', function () {
              const q = this.getAttribute('data-quadrant');
              const r = this.getAttribute('data-ring');
              return q === quadrant.position && r === ringName
                ? '1'
                : String(DIM_OPACITY);
            });
        })
        .on('mouseleave', () => {
          // Remove overlay tint
          hitArea.attr('fill', 'transparent').attr('opacity', 1);
          // Restore all opacities
          svg
            .selectAll<SVGElement, unknown>('[data-quadrant][data-ring]')
            .style('opacity', '1');
        });
    }
  }
}

/** Build an SVG arc-slice path between inner and outer radius for a quadrant arc. */
function buildArcSlicePath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): string {
  // Convert math angles to SVG coordinates (negate sin for Y-down)
  const ox1 = cx + outerR * Math.cos(startAngle);
  const oy1 = cy - outerR * Math.sin(startAngle);
  const ox2 = cx + outerR * Math.cos(endAngle);
  const oy2 = cy - outerR * Math.sin(endAngle);
  const ix1 = cx + innerR * Math.cos(endAngle);
  const iy1 = cy - innerR * Math.sin(endAngle);
  const ix2 = cx + innerR * Math.cos(startAngle);
  const iy2 = cy - innerR * Math.sin(startAngle);

  if (innerR === 0) {
    // Pie wedge from center
    return `M${cx},${cy} L${ox1},${oy1} A${outerR},${outerR} 0 0,0 ${ox2},${oy2} Z`;
  }

  return `M${ox1},${oy1} A${outerR},${outerR} 0 0,0 ${ox2},${oy2} L${ix1},${iy1} A${innerR},${innerR} 0 0,1 ${ix2},${iy2} Z`;
}

// ============================================================
// Trend Items (used by legend group entries)
// ============================================================

function estimateListingHeight(
  parsed: ParsedTechRadar,
  lineHeight: number,
  topMargin: number,
  column: {
    totalWidth: number;
    colGap: number;
    blipR: number;
    fontSize: number;
  }
): number {
  const textWidth = listingTextWidth(
    listingColumnWidth(
      column.totalWidth,
      parsed.quadrants.length,
      column.colGap
    ),
    column.blipR
  );
  const maxBlipsInQuadrant = Math.max(
    0,
    ...parsed.quadrants.map((q) =>
      q.blips.reduce(
        (n, b) => n + listingEntryLines(b, column.fontSize, textWidth).length,
        0
      )
    )
  );
  return lineHeight * (maxBlipsInQuadrant + 1) + lineHeight + topMargin;
}

// ============================================================
// Rich Blip Popover (B&L-style node card)
// ============================================================

function createBlipPopover(
  container: HTMLElement,
  _palette: PaletteColors,
  isDark: boolean
): HTMLDivElement {
  container.style.position = 'relative';
  const existing = container.querySelector<HTMLDivElement>(
    '[data-blip-popover]'
  );
  if (existing) {
    existing.style.display = 'none';
    return existing;
  }
  const el = document.createElement('div');
  el.setAttribute('data-blip-popover', '');
  el.style.position = 'absolute';
  el.style.display = 'none';
  el.style.pointerEvents = 'none';
  el.style.zIndex = '20';
  el.style.maxWidth = '280px';
  el.style.fontFamily = FONT_FAMILY;
  el.style.fontSize = '12px';
  el.style.lineHeight = '1.5';
  el.style.borderRadius = '6px';
  el.style.overflow = 'hidden';
  el.style.boxShadow = isDark
    ? '0 4px 12px rgba(0,0,0,0.4)'
    : '0 4px 12px rgba(0,0,0,0.12)';
  container.appendChild(el);
  return el;
}

function showBlipPopover(
  popover: HTMLDivElement,
  blip: TechRadarBlip,
  qColor: string,
  palette: PaletteColors,
  isDark: boolean,
  event: MouseEvent,
  fillMode?: 'solid' | 'outline'
): void {
  const fillColor = shapeFill(palette, qColor, isDark, { mode: fillMode });
  const hasDesc = blip.description.length > 0;
  const onFillText = contrastText(
    fillColor,
    palette.textOnFillLight,
    palette.textOnFillDark
  );

  let html = `<div style="background:${fillColor}; border: 1.5px solid ${qColor}; border-radius: 6px; overflow: hidden;">`;
  html += `<div style="padding: 8px 12px; font-weight: bold; color: ${onFillText};">${escapeHtml(labelOneLine(blip.name))}</div>`;

  if (hasDesc) {
    html += `<div style="border-top: 1px solid ${qColor}; opacity: 0.3;"></div>`;
    html += `<div style="padding: 6px 12px 8px; color: ${palette.textMuted}; font-size: 11px; line-height: 1.6;">`;
    // Join consecutive prose lines into paragraphs; bullets stay separate
    const paragraphs = joinDescriptionParagraphs(blip.description);
    for (const para of paragraphs) {
      html += renderDescriptionLine(para, palette);
    }
    html += `</div>`;
  }

  html += `</div>`;

  popover.innerHTML = html;
  popover.style.display = 'block';
  positionPopover(popover, event);
}

function positionPopover(popover: HTMLDivElement, event: MouseEvent): void {
  const container = popover.parentElement!;
  const rect = container.getBoundingClientRect();
  const tipW = popover.offsetWidth;
  const tipH = popover.offsetHeight;
  const cursorX = event.clientX - rect.left;
  const cursorY = event.clientY - rect.top;
  const centerX = rect.width / 2;
  const centerY = rect.height / 2;

  // Position toward the center of the diagram relative to the blip
  let left = cursorX < centerX ? cursorX + 16 : cursorX - tipW - 16;
  let top = cursorY < centerY ? cursorY + 16 : cursorY - tipH - 16;

  // Clamp to container bounds
  if (left + tipW > rect.width - 4) left = rect.width - tipW - 4;
  if (left < 4) left = 4;
  if (top + tipH > rect.height - 4) top = rect.height - tipH - 4;
  if (top < 4) top = 4;

  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
}

function hideBlipPopover(popover: HTMLDivElement): void {
  popover.style.display = 'none';
  popover.style.pointerEvents = 'none';
}

/**
 * Join consecutive prose lines into single paragraphs.
 * Bullets (lines starting with -, *, •) stay as separate entries.
 * Blank lines create paragraph breaks.
 */
function joinDescriptionParagraphs(lines: readonly string[]): string[] {
  const result: string[] = [];
  let currentPara = '';

  for (const line of lines) {
    const trimmed = line.trim();
    const isBullet = /^[-*•]\s+/.test(trimmed);

    if (isBullet) {
      // Flush any accumulated paragraph
      if (currentPara) {
        result.push(currentPara);
        currentPara = '';
      }
      result.push(trimmed);
    } else if (!trimmed) {
      // Blank line — paragraph break
      if (currentPara) {
        result.push(currentPara);
        currentPara = '';
      }
    } else {
      // Prose line — join with previous
      currentPara = currentPara ? `${currentPara} ${trimmed}` : trimmed;
    }
  }

  if (currentPara) result.push(currentPara);
  return result;
}

function renderDescriptionLine(line: string, palette: PaletteColors): string {
  const trimmed = line.trim();
  const isBullet = /^[-*•]\s+/.test(trimmed);
  const content = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : trimmed;

  const spans = parseInlineMarkdown(content);
  let spanHtml = '';
  for (const span of spans) {
    let text = escapeHtml(span.text);
    if (span.bold) text = `<strong>${text}</strong>`;
    if (span.italic) text = `<em>${text}</em>`;
    if (span.code)
      text = `<code style="background:${palette.surface}; padding: 1px 4px; border-radius: 3px; font-size: 10px;">${text}</code>`;
    if (span.href) {
      const safe = safeHref(span.href);
      if (safe !== null) {
        text = `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer" style="color: ${palette.primary ?? palette.text}; text-decoration: underline;">${text}</a>`;
      }
      // else: drop the anchor, render plain text.
    }
    spanHtml += text;
  }

  if (isBullet) {
    return `<div style="padding-left: 12px; text-indent: -10px; margin: 1px 0;">• ${spanHtml}</div>`;
  }
  return `<div style="margin: 2px 0;">${spanHtml}</div>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================
// Quadrant Label Positioning
// ============================================================

/**
 * Render a quadrant label, wrapping to multiple lines if needed and
 * scaling font down if the text is too wide for the available space.
 */
function renderQuadrantLabel(
  g: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  name: string,
  x: number,
  y: number,
  anchor: string,
  color: string,
  maxWidth: number,
  baseFontSize = QUADRANT_LABEL_FONT_SIZE
): void {
  // Greedy word-wrap to the available pixel width.
  // Every line here is drawn at 700 below.
  const lines = wrapTextToWidth(name, baseFontSize, maxWidth, { bold: true });

  // Scale font down if any line is still too wide
  const estimatedWidth = Math.max(
    ...lines.map((l) => measureText(l, baseFontSize, { bold: true }))
  );
  const fontSize =
    estimatedWidth > maxWidth
      ? Math.max(12, baseFontSize * (maxWidth / estimatedWidth))
      : baseFontSize;

  const lineHeight = fontSize * 1.2;

  for (let i = 0; i < lines.length; i++) {
    g.append('text')
      .attr('x', x)
      .attr('y', y + i * lineHeight)
      .attr('text-anchor', anchor)
      .attr('fill', color)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', fontSize)
      .attr('font-weight', 'bold')
      // In-bounds by loop guard (i < lines.length).
      .text(lines[i]!);
  }
}

function getQuadrantLabelPosition(
  position: QuadrantPosition,
  cx: number,
  cy: number,
  maxRadius: number
): { x: number; y: number; anchor: string } {
  const margin = 8;
  switch (position) {
    case 'top-left':
      return {
        x: cx - maxRadius + margin,
        y: cy - maxRadius + 16,
        anchor: 'start',
      };
    case 'top-right':
      return {
        x: cx + maxRadius - margin,
        y: cy - maxRadius + 16,
        anchor: 'end',
      };
    case 'bottom-left':
      return {
        x: cx - maxRadius + margin,
        y: cy + maxRadius - 8,
        anchor: 'start',
      };
    case 'bottom-right':
      return {
        x: cx + maxRadius - margin,
        y: cy + maxRadius - 8,
        anchor: 'end',
      };
  }
}

// ============================================================
// Export Renderer (for static SVG/PNG export)
// ============================================================

export function renderTechRadarForExport(
  container: HTMLDivElement,
  parsed: ParsedTechRadar,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions,
  viewState?: CompactViewState,
  exportMode?: boolean
): void {
  renderTechRadar(
    container,
    parsed,
    palette,
    isDark,
    undefined,
    exportDims,
    viewState,
    { ...(exportMode !== undefined && { exportMode }) }
  );
}
