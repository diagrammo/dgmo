// ============================================================
// Org Chart SVG Renderer
// ============================================================

import { unitizeMeta } from '../utils/meta-units';
import { tagAttrKey } from '../utils/tag-groups';
import { fillModeFromOptions } from '../utils/parsing';
import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import {
  runInExportContainer,
  extractExportSvg,
} from '../utils/export-container';
import { ScaleContext } from '../utils/scaling';
import type { PaletteColors } from '../palettes';
import {
  contrastText,
  shapeFill,
  groupFill,
  groupStroke,
} from '../palettes/color-utils';
import { resolveTagColor } from '../utils/tag-groups';
import {
  treatmentsFor,
  boldStrokeWidth,
  fadeChildren,
  styleLabel,
} from '../utils/tag-treatments';
import type { DrawnTreatments } from '../utils/tag-treatments';
import type { ParsedOrg } from './parser';
import type { OrgLayoutResult } from './layout';
import type { AncestorInfo } from './collapse';
import { parseOrg, resolveOrgHighlight } from './parser';
import { storyGround } from '../utils/emphasis';
import { layoutOrg, MARGIN as LAYOUT_MARGIN } from './layout';
import {
  LEGEND_HEIGHT,
  LEGEND_EYE_SIZE,
  LEGEND_EYE_GAP,
  EYE_OPEN_PATH,
  EYE_CLOSED_PATH,
} from '../utils/legend-constants';
import { renderIntegratedLegend } from '../utils/legend-integration';
import {
  renderNodeCard,
  cardHeaderHeight,
  renderContainerCard,
  renderCollapseBar,
} from '../utils/card';
import { getMaxLegendReservedHeight } from '../utils/legend-layout';
import type { LegendConfig } from '../utils/legend-types';

// ============================================================
// Constants
// ============================================================

const DIAGRAM_PADDING = 20;
const MAX_SCALE = 3;
import {
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
  FRAME_BODY_TOP,
} from '../utils/title-constants';
import { growChartFrame } from '../utils/chart-frame';
const TITLE_HEIGHT = 30;
/**
 * The band an exported title adds above the diagram (#1838). The layout's own
 * top MARGIN already carries the first card to the shared band, so a title
 * alone adds nothing; over a legend row it adds the title's baseline depth.
 */
export const embeddedTitleBand = (legendDrawn: boolean): number =>
  legendDrawn ? TITLE_Y : FRAME_BODY_TOP - DIAGRAM_PADDING - LAYOUT_MARGIN;
// Shared card / group / collapse constants (Story 111.1). org matches every
// convention default, so it imports the full set.
import {
  LABEL_FONT_SIZE,
  META_FONT_SIZE,
  META_LINE_HEIGHT,
  HEADER_HEIGHT,
  SEPARATOR_GAP,
  EDGE_STROKE_WIDTH,
  NODE_STROKE_WIDTH,
  CARD_RADIUS,
  CONTAINER_RADIUS,
  CONTAINER_LABEL_FONT_SIZE,
  CONTAINER_META_FONT_SIZE,
  CONTAINER_META_LINE_HEIGHT,
  CONTAINER_HEADER_HEIGHT,
} from '../utils/visual-conventions';
import { ownValue } from '../utils/own-key';

// Ancestor breadcrumb trail (focus mode)
const ANCESTOR_DOT_R = 4;
const ANCESTOR_LABEL_FONT_SIZE = 11;
const ANCESTOR_ROW_HEIGHT = 22;
const ANCESTOR_TRAIL_BOTTOM_GAP = 16;

// Ink above the topmost dot's centre: the dot itself, and the label's cap
// height, which reaches about as far up as the radius does (baseline sits at
// ANCESTOR_LABEL_FONT_SIZE * 0.35 below the centre).
const ANCESTOR_TRAIL_TOP_INK = ANCESTOR_DOT_R + 2;

/**
 * Vertical space a focused chart needs ABOVE whatever the layout already
 * leaves over the root, at identity scale, for its ancestor breadcrumb trail.
 *
 * The trail is drawn UPWARD from the root's top edge — the bottom dot
 * ANCESTOR_TRAIL_BOTTOM_GAP above it, each further ancestor one row higher —
 * so its ink reaches `bottom gap + (count - 1) rows` above the root and no
 * further. `headroom` is the empty space already there (the layout's top
 * margin, and the in-diagram legend band when a renderer is not using it);
 * only the shortfall has to be added. Reserving the whole trail height on top
 * of that headroom left a focused chart ~100px of nothing above its own trail
 * (#325).
 */
export function ancestorTrailReserve(count: number, headroom = 0): number {
  if (count < 1) return 0;
  const inkAboveRoot =
    ANCESTOR_TRAIL_BOTTOM_GAP +
    (count - 1) * ANCESTOR_ROW_HEIGHT +
    ANCESTOR_TRAIL_TOP_INK;
  return Math.max(0, inkAboveRoot - headroom);
}

const LEGEND_FIXED_GAP = 8; // gap between fixed legend and scaled diagram — local, not shared

// ============================================================
// Color helpers
// ============================================================

function nodeFill(
  palette: PaletteColors,
  isDark: boolean,
  nodeColor?: string,
  fillMode?: 'solid' | 'outline'
): string {
  const color = nodeColor ?? palette.primary;
  return shapeFill(palette, color, isDark, { mode: fillMode });
}

function nodeStroke(palette: PaletteColors, nodeColor?: string): string {
  return nodeColor ?? palette.primary;
}

// The §2 container recipe lives in `groupFill` / `groupStroke` — org was its
// only implementation until 2026-08-30, which is exactly how five other charts
// came to draw the uncolored branch and none of them the colored one (#585).
// These two stay as named local aliases because org's call sites read better
// with them, but the arithmetic is no longer here.
function containerFill(
  palette: PaletteColors,
  isDark: boolean,
  nodeColor?: string
): string {
  return groupFill(palette, isDark, nodeColor);
}

function containerStroke(palette: PaletteColors, nodeColor?: string): string {
  return groupStroke(palette, nodeColor);
}

// ============================================================
// Main Renderer
// ============================================================

export function renderOrg(
  container: HTMLDivElement,
  parsed: ParsedOrg,
  layout: OrgLayoutResult,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: { width?: number; height?: number },
  activeTagGroup?: string | null,
  hiddenAttributes?: Set<string>,
  ancestorPath?: AncestorInfo[],
  exportMode?: boolean
): void {
  // Clear existing content
  d3Selection.select(container).selectAll(':not([data-d3-tooltip])').remove();

  const width = exportDims?.width ?? container.clientWidth;
  const height = exportDims?.height ?? container.clientHeight;
  if (width <= 0 || height <= 0) return;

  const ctx = ScaleContext.identity();

  const sDiagramPadding = ctx.aesthetic(DIAGRAM_PADDING);
  const sTitleHeight = ctx.structural(TITLE_HEIGHT);
  const sLabelFontSize = ctx.text(LABEL_FONT_SIZE);
  const sMetaFontSize = ctx.text(META_FONT_SIZE);
  const sMetaLineHeight = ctx.structural(META_LINE_HEIGHT);
  const sHeaderHeight = ctx.structural(HEADER_HEIGHT);
  const sSeparatorGap = ctx.structural(SEPARATOR_GAP);
  const sEdgeStrokeWidth = ctx.structural(EDGE_STROKE_WIDTH);
  const sNodeStrokeWidth = ctx.structural(NODE_STROKE_WIDTH);
  const sCardRadius = ctx.structural(CARD_RADIUS);
  const sContainerRadius = ctx.structural(CONTAINER_RADIUS);
  const sContainerLabelFontSize = ctx.text(CONTAINER_LABEL_FONT_SIZE);
  const sContainerMetaFontSize = ctx.text(CONTAINER_META_FONT_SIZE);
  const sContainerMetaLineHeight = ctx.structural(CONTAINER_META_LINE_HEIGHT);
  const sContainerHeaderHeight = ctx.structural(CONTAINER_HEADER_HEIGHT);
  const sAncestorDotR = ctx.structural(ANCESTOR_DOT_R);
  const sAncestorLabelFontSize = ctx.text(ANCESTOR_LABEL_FONT_SIZE);
  const sAncestorRowHeight = ctx.structural(ANCESTOR_ROW_HEIGHT);
  const sAncestorTrailBottomGap = ctx.structural(ANCESTOR_TRAIL_BOTTOM_GAP);
  const sLegendFixedGap = ctx.aesthetic(LEGEND_FIXED_GAP);

  const showTitle = !!parsed.title && parsed.options['no-title'] !== 'on';
  const embeddedTitle = showTitle
    ? embeddedTitleBand(layout.legendShift > 0)
    : 0;
  const legendOnly = layout.nodes.length === 0;
  const hasLegend = layout.legend.length > 0;

  // How far `layoutOrg` pushed the content down for an in-diagram legend row.
  // Read from the layout, not assumed: with an active tag group that matches no
  // group, the legend exists but nothing was shifted.
  const layoutLegendShift = layout.legendShift;
  const fixedLegend = !exportDims && hasLegend && !legendOnly;
  const legendReserve = fixedLegend
    ? getMaxLegendReservedHeight(
        {
          groups: parsed.tagGroups,
          position: { placement: 'top-center', titleRelation: 'below-title' },
          mode: 'preview',
          capsulePillAddonWidth: LEGEND_EYE_SIZE + LEGEND_EYE_GAP,
        },
        width
      ) + sLegendFixedGap
    : 0;

  const fixedTitle = !exportDims && showTitle;
  const titleReserve = fixedTitle ? sTitleHeight : 0;

  // The trail draws in exports too — a `focus <name>` chart keeps its
  // ancestors as breadcrumbs everywhere, matching the app's focused view.
  const hasAncestorTrail = ancestorPath && ancestorPath.length > 0;
  const ancestorTrailHeight = hasAncestorTrail
    ? ancestorPath.length * sAncestorRowHeight + sAncestorTrailBottomGap
    : 0;

  // Root node IDs — focus icon is suppressed on these (already the tree root),
  // and the breadcrumb trail hangs off the root's top edge.
  const rootNodeIds = new Set(parsed.roots.map((r) => r.id));
  const rootLayoutNode = layout.nodes.find((n) => rootNodeIds.has(n.id));
  const rootLayoutContainer = rootLayoutNode
    ? null
    : layout.containers.find((c) => rootNodeIds.has(c.nodeId));
  // Nodes: x is center. Containers: x is left edge, so center = x + width/2
  const rootCenterX = rootLayoutNode
    ? rootLayoutNode.x
    : rootLayoutContainer
      ? rootLayoutContainer.x + rootLayoutContainer.width / 2
      : null;
  const rootTopY = rootLayoutNode
    ? rootLayoutNode.y
    : rootLayoutContainer
      ? rootLayoutContainer.y
      : null;

  // The fixed legend is drawn above the scaled diagram at native size, so the
  // band `layoutOrg` left for an in-diagram legend is dead space — take it back
  // instead of only discounting it from the height (#325).
  const legendUnshift = fixedLegend ? layoutLegendShift : 0;
  // Only the part of the trail that does not fit in the space already above the
  // root is added; the layout's top margin pays for the rest.
  const trailShift =
    hasAncestorTrail && rootTopY !== null
      ? ancestorTrailReserve(
          ancestorPath.length,
          Math.max(0, rootTopY - legendUnshift)
        )
      : ancestorTrailHeight;

  const diagramW = layout.width;
  const diagramH =
    layout.height +
    (fixedTitle ? 0 : embeddedTitle) -
    legendUnshift +
    trailShift;
  const availH = height - sDiagramPadding * 2 - legendReserve - titleReserve;
  const scaleX = (width - sDiagramPadding * 2) / diagramW;
  const scaleY = availH / diagramH;
  const scale = Math.min(MAX_SCALE, scaleX, scaleY);

  const scaledW = diagramW * scale;
  const offsetX = (width - scaledW) / 2;
  const offsetY = fixedLegend
    ? sDiagramPadding + legendReserve + titleReserve
    : sDiagramPadding + titleReserve;

  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .style('font-family', FONT_FAMILY);

  if (ctx.isBelowFloor) {
    svg.attr('width', '100%');
  }

  const mainG = svg
    .append('g')
    .attr('transform', `translate(${offsetX}, ${offsetY}) scale(${scale})`);

  // Title
  // In non-export mode (fixedTitle), render at native size directly on the SVG
  // so it stays legible regardless of chart scale. In export mode, render inside
  // mainG so it scales with the diagram to match the exported dimensions.
  if (showTitle) {
    const titleParent = fixedTitle ? svg : mainG;
    const titleX = fixedTitle ? width / 2 : diagramW / 2;
    const titleY = fixedTitle
      ? ctx.structural(TITLE_Y)
      : (TITLE_Y - offsetY) / scale; // mainG is translated and scaled
    const titleEl = titleParent
      .append('text')
      .attr('x', titleX)
      .attr('y', titleY)
      .attr('text-anchor', 'middle')
      .attr('fill', palette.text)
      .attr('font-size', TITLE_FONT_SIZE)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .attr('class', 'org-title chart-title')
      .style(
        'cursor',
        onClickItem && parsed.titleLineNumber ? 'pointer' : 'default'
      )
      .text(parsed.title);

    if (parsed.titleLineNumber) {
      titleEl.attr('data-line-number', parsed.titleLineNumber);
      if (onClickItem) {
        titleEl
          .on('click', () => onClickItem(parsed.titleLineNumber!))
          .on('mouseenter', function () {
            d3Selection.select(this).attr('opacity', 0.7);
          })
          .on('mouseleave', function () {
            d3Selection.select(this).attr('opacity', 1);
          });
      }
    }
  }

  // Content group: title band, less the in-diagram legend band the fixed legend
  // makes redundant, plus whatever the breadcrumb trail still needs above it.
  const contentYShift =
    (fixedTitle ? 0 : embeddedTitle) - legendUnshift + trailShift;
  const contentG = mainG
    .append('g')
    .attr('transform', `translate(0, ${contentYShift})`);

  // Build display name map from tag groups (lowercase key → original casing)
  const displayNames = new Map<string, string>();
  for (const group of parsed.tagGroups) {
    displayNames.set(tagAttrKey(group.name), group.name);
  }

  // Story view (#2041): a `highlight` recedes everything not lit to the ground.
  const story = resolveOrgHighlight(parsed);
  const ground = story.paths.active ? storyGround(palette, isDark) : null;

  // Render container backgrounds (bottom layer)
  const colorOff = parsed.options?.['color'] === 'off';
  for (const c of layout.containers) {
    const cG = contentG
      .append('g')
      .attr('transform', `translate(${c.x}, ${c.y})`)
      .attr('class', 'org-container')
      .attr('data-line-number', String(c.lineNumber));

    // Expose active tag group value for legend-entry hover dimming
    // Use tagMetadata (unfiltered) so hover-highlight works even when the
    // active tag group is hidden from the visible card body via the eye toggle.
    if (activeTagGroup) {
      const tagKey = tagAttrKey(activeTagGroup);
      const metaValue = ownValue(c.tagMetadata, tagKey);
      if (metaValue) {
        cG.attr(`data-tag-${tagAttrKey(tagKey)}`, metaValue.toLowerCase());
      }
    }

    // Toggle attribute for containers that have (or had) children
    if (c.hasChildren) {
      cG.attr('data-node-toggle', c.nodeId)
        .attr('role', 'button')
        .attr('aria-expanded', String(!c.hiddenCount))
        .attr('aria-label', c.label);
    }

    if (onClickItem) {
      cG.style('cursor', 'pointer').on('click', () => {
        onClickItem(c.lineNumber);
      });
    }

    const cReceded = ground !== null && !story.litIds.has(c.nodeId);
    const fill = cReceded
      ? ground.groundFill
      : containerFill(palette, isDark, colorOff ? undefined : c.color);
    const stroke = cReceded
      ? ground.groundStroke
      : containerStroke(palette, colorOff ? undefined : c.color);

    renderContainerCard(cG, {
      width: c.width,
      height: c.height,
      rx: sContainerRadius,
      fill,
      stroke,
      strokeWidth: sNodeStrokeWidth,
      label: c.label,
      labelColor: cReceded ? ground.groundText : palette.text,
      labelFontSize: sContainerLabelFontSize,
      headerHeight: sContainerHeaderHeight,
      rows: Object.entries(c.metadata).map(([k, v]) => {
        const row = unitizeMeta(displayNames.get(k) ?? k, v);
        return [
          row.key,
          row.value,
          cReceded ? ground.groundText : palette.text,
        ] as const;
      }),
      keyColor: cReceded ? ground.groundText : palette.textMuted,
      metaFontSize: sContainerMetaFontSize,
      metaLineHeight: sContainerMetaLineHeight,
    });

    applyCardTreatments(
      cG,
      treatmentsFor(
        c.tagMetadata,
        parsed.tagGroups,
        activeTagGroup ?? null,
        true
      ),
      sNodeStrokeWidth
    );

    // Folded: the bar. Expanded: its hover preview (#1741).
    if (c.hasChildren) {
      renderCollapseBar(cG, {
        expanded: !c.hiddenCount,
        width: c.width,
        height: c.height,
        rx: sContainerRadius,
        fill: stroke,
        clipId: `clip-${c.nodeId}`,
        prefix: 'org',
        scale: ctx,
      });
    }

    // Focus icon (hover-reveal, interactive only) — for non-root containers with children
    if (!exportDims && c.hasChildren && !rootNodeIds.has(c.nodeId)) {
      const iconSize = 14;
      const iconPad = 5;
      const iconX = c.width - iconSize - iconPad;
      const iconY = iconPad;

      const focusG = cG
        .append('g')
        .attr('class', 'org-focus-icon')
        .attr('data-focus-node', c.nodeId)
        .attr('data-export-ignore', 'true')
        .attr('transform', `translate(${iconX}, ${iconY})`);

      focusG
        .append('rect')
        .attr('x', -3)
        .attr('y', -3)
        .attr('width', iconSize + 6)
        .attr('height', iconSize + 6)
        .attr('fill', 'transparent');

      // Use the container's contrast text color so it stays legible on darker
      // fills, mirroring the node icon.
      const iconColor = contrastText(
        fill,
        palette.textOnFillLight,
        palette.textOnFillDark
      );
      const cx = iconSize / 2;
      const cy = iconSize / 2;
      focusG
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', iconSize / 2 - 1)
        .attr('fill', 'none')
        .attr('stroke', iconColor)
        .attr('stroke-width', 1.5);
      focusG
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', 2)
        .attr('fill', iconColor);
    }
  }

  // Render edges
  for (const edge of layout.edges) {
    if (edge.points.length < 2) continue;

    const pathParts: string[] = [];
    // In-bounds by length >= 2 guard above.
    pathParts.push(`M ${edge.points[0]!.x} ${edge.points[0]!.y}`);
    for (let i = 1; i < edge.points.length; i++) {
      // In-bounds by loop guard.
      pathParts.push(`L ${edge.points[i]!.x} ${edge.points[i]!.y}`);
    }

    contentG
      .append('path')
      .attr('d', pathParts.join(' '))
      .attr('fill', 'none')
      .attr(
        'stroke',
        ground !== null &&
          !story.litEdges.has(`${edge.sourceId}>${edge.targetId}`)
          ? ground.groundStroke
          : palette.textMuted
      )
      .attr('stroke-width', sEdgeStrokeWidth)
      .attr('class', 'org-edge')
      // Endpoint node ids for baked-CSS connection-highlight (hover-styles.ts).
      .attr('data-from', edge.sourceId)
      .attr('data-to', edge.targetId);
  }

  // Collect container node IDs so we can skip them in card rendering
  const containerNodeIds = new Set(layout.containers.map((c) => c.nodeId));

  // Render node cards (top layer) — skip containers (already drawn as background boxes)
  for (const node of layout.nodes) {
    if (containerNodeIds.has(node.id)) continue;

    const nodeG = contentG
      .append('g')
      .attr('transform', `translate(${node.x - node.width / 2}, ${node.y})`)
      .attr('class', 'org-node')
      .attr('data-line-number', String(node.lineNumber))
      .attr('data-node-id', node.id);

    // Expose active tag group value for legend-entry hover dimming
    // Use tagMetadata (unfiltered) so hover-highlight works even when the
    // active tag group is hidden from the visible card body via the eye toggle.
    if (activeTagGroup) {
      const tagKey = tagAttrKey(activeTagGroup);
      const metaValue = ownValue(node.tagMetadata, tagKey);
      if (metaValue) {
        nodeG.attr(`data-tag-${tagAttrKey(tagKey)}`, metaValue.toLowerCase());
      }
    }

    // Toggle attribute for nodes that have (or had) children
    if (node.hasChildren) {
      nodeG
        .attr('data-node-toggle', node.id)
        .attr('role', 'button')
        .attr('aria-expanded', String(!node.hiddenCount))
        .attr('aria-label', node.label);
    }

    if (onClickItem) {
      nodeG.style('cursor', 'pointer').on('click', () => {
        onClickItem(node.lineNumber);
      });
    }

    // Card background
    const fillMode = fillModeFromOptions(parsed.options);
    const receded = ground !== null && !story.litIds.has(node.id);
    const fill = receded
      ? ground.groundFill
      : nodeFill(palette, isDark, colorOff ? undefined : node.color, fillMode);
    const stroke = receded
      ? ground.groundStroke
      : nodeStroke(palette, colorOff ? undefined : node.color);

    const labelColor = receded
      ? ground.groundText
      : contrastText(fill, palette.textOnFillLight, palette.textOnFillDark);

    const metaEntries = Object.entries(node.metadata);
    renderNodeCard(nodeG, {
      width: node.width,
      height: node.height,
      rx: sCardRadius,
      fill,
      stroke,
      strokeWidth: sNodeStrokeWidth,
      ...(node.isContainer && { dashed: true }),
      label: node.label,
      labelColor,
      labelFontSize: sLabelFontSize,
      headerHeight: cardHeaderHeight(sHeaderHeight, node.label, sLabelFontSize),
      ...(metaEntries.length > 0 && {
        meta: {
          rows: metaEntries.map(([k, v]) => {
            const row = unitizeMeta(displayNames.get(k) ?? k, v);
            return [row.key, row.value] as const;
          }),
          fontSize: sMetaFontSize,
          lineHeight: sMetaLineHeight,
          separatorGap: sSeparatorGap,
          separatorColor: fillMode === 'solid' ? labelColor : stroke,
          textColor: labelColor,
        },
      }),
    });

    applyCardTreatments(
      nodeG,
      treatmentsFor(node.tagMetadata, parsed.tagGroups, activeTagGroup ?? null),
      sNodeStrokeWidth
    );

    // Folded: the bar. Expanded: its hover preview (#1741).
    if (node.hasChildren) {
      renderCollapseBar(nodeG, {
        expanded: !node.hiddenCount,
        width: node.width,
        height: node.height,
        rx: sCardRadius,
        fill: fillMode === 'solid' ? labelColor : stroke,
        clipId: `clip-${node.id}`,
        prefix: 'org',
        scale: ctx,
      });
    }

    // Focus icon (hover-reveal, interactive only) — for non-root nodes with children
    if (!exportDims && node.hasChildren && !rootNodeIds.has(node.id)) {
      const iconSize = 14;
      const iconPad = 5;
      const iconX = node.width - iconSize - iconPad;
      const iconY = iconPad;

      const focusG = nodeG
        .append('g')
        .attr('class', 'org-focus-icon')
        .attr('data-focus-node', node.id)
        .attr('data-export-ignore', 'true')
        .attr('transform', `translate(${iconX}, ${iconY})`);

      // Hit area
      focusG
        .append('rect')
        .attr('x', -3)
        .attr('y', -3)
        .attr('width', iconSize + 6)
        .attr('height', iconSize + 6)
        .attr('fill', 'transparent');

      // Scope/target icon: outer circle + inner dot. Use the card's contrast
      // text color so it stays legible on solid-fill dark cards, not just the
      // light default surface.
      const iconColor = labelColor;
      const cx = iconSize / 2;
      const cy = iconSize / 2;
      focusG
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', iconSize / 2 - 1)
        .attr('fill', 'none')
        .attr('stroke', iconColor)
        .attr('stroke-width', 1.5);
      focusG
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', 2)
        .attr('fill', iconColor);
    }
  }

  // Render ancestor breadcrumb trail (focus mode) — inside scaled group,
  // centered on and connected to the root node
  if (hasAncestorTrail) {
    // Root position was read above the scale math — the trail's height feeds it.
    if (rootCenterX !== null && rootTopY !== null) {
      // Trail connects directly to the top edge of the root node.
      // The last ancestor dot sits ANCESTOR_TRAIL_BOTTOM_GAP above the root.
      const trailBottomY = rootTopY - sAncestorTrailBottomGap;

      const trailG = contentG.append('g').attr('class', 'org-ancestor-trail');

      const count = ancestorPath.length;

      const dotPositions: number[] = [];
      for (let i = 0; i < count; i++) {
        const fromBottom = count - 1 - i;
        dotPositions.push(trailBottomY - fromBottom * sAncestorRowHeight);
      }

      // Single continuous line from topmost dot to root node top edge — in-bounds because hasAncestorTrail implies count >= 1.
      const lineTopY = dotPositions[0]!;
      trailG
        .append('line')
        .attr('x1', rootCenterX)
        .attr('y1', lineTopY)
        .attr('x2', rootCenterX)
        .attr('y2', rootTopY)
        .attr('stroke', palette.textMuted)
        .attr('stroke-width', 1.5)
        .attr('stroke-opacity', 0.4);

      // Dots and labels on top of the line
      for (let i = 0; i < count; i++) {
        // In-bounds: count === ancestorPath.length; dotPositions parallel by construction.
        const ancestor = ancestorPath[i]!;
        const dotY = dotPositions[i]!;

        // Resolve color from tag groups (same logic as node cards)
        const resolvedColor =
          ancestor.color ??
          resolveTagColor(
            ancestor.metadata,
            [...parsed.tagGroups],
            activeTagGroup ?? null,
            ancestor.isContainer
          );
        const dotColor = resolvedColor ?? palette.textMuted;

        const rowG = trailG
          .append('g')
          .attr('class', 'org-ancestor-node')
          .attr('data-focus-ancestor', ancestor.id)
          .style('cursor', 'pointer')
          .attr('transform', `translate(${rootCenterX}, ${dotY})`);

        rowG
          .append('rect')
          .attr('x', -sAncestorDotR - 2)
          .attr('y', -sAncestorDotR - 2)
          .attr('width', 120)
          .attr('height', sAncestorDotR * 2 + 4)
          .attr('fill', 'transparent');

        rowG
          .append('circle')
          .attr('cx', 0)
          .attr('cy', 0)
          .attr('r', sAncestorDotR)
          .attr('fill', dotColor);

        rowG
          .append('text')
          .attr('x', sAncestorDotR + 6)
          .attr('y', sAncestorLabelFontSize * 0.35)
          .attr('fill', palette.textMuted)
          .attr('font-size', sAncestorLabelFontSize)
          .text(ancestor.label);

        rowG
          .on('mouseenter', function () {
            d3Selection
              .select(this)
              .select('circle')
              .attr('r', sAncestorDotR + 1);
            d3Selection.select(this).select('text').attr('fill', palette.text);
          })
          .on('mouseleave', function () {
            d3Selection.select(this).select('circle').attr('r', sAncestorDotR);
            d3Selection
              .select(this)
              .select('text')
              .attr('fill', palette.textMuted);
          });
      }
    }
  }

  // Render legend — capsule pills.
  // In app mode (fixedLegend): render at native size outside the scaled group.
  // In export mode: skip legend (unless legend-only chart).
  // Legend-only (no nodes): all groups rendered as expanded capsules inside scaled group.
  if (fixedLegend || legendOnly || (exportDims && hasLegend)) {
    const groups = layout.legend.map((g) => ({
      name: g.name,
      entries: g.entries.map((e) => ({
        value: e.value,
        color: e.color,
        ...(e.treatments && { treatments: e.treatments }),
      })),
    }));

    const eyeAddonWidth = fixedLegend ? LEGEND_EYE_SIZE + LEGEND_EYE_GAP : 0;

    // Choose parent: unscaled group for fixedLegend, contentG for legend-only
    const legendParentBase = fixedLegend
      ? svg
          .append('g')
          .attr('class', 'org-legend-fixed')
          .attr('transform', `translate(0, ${sDiagramPadding + titleReserve})`)
      : contentG.append('g');

    let legendHandle;
    if (legendOnly) {
      // Legend-only mode: render each group expanded individually at layout positions
      for (const lg of layout.legend) {
        const singleConfig: LegendConfig = {
          groups: [
            {
              name: lg.name,
              entries: lg.entries.map((e) => ({
                value: e.value,
                color: e.color,
                ...(e.treatments && { treatments: e.treatments }),
              })),
            },
          ],
          position: { placement: 'top-center', titleRelation: 'below-title' },
          mode: exportMode ? 'export' : 'preview',
        };
        const groupG = legendParentBase
          .append('g')
          .attr('transform', `translate(${lg.x}, ${lg.y})`);
        renderIntegratedLegend(groupG, {
          pin: true,
          frame: parsed.frame,
          ...singleConfig,
          palette,
          isDark,
          width: lg.width,
          activeGroup: lg.name,
        });
        groupG
          .selectAll('[data-legend-group]')
          .classed('org-legend-group', true);
      }
      legendHandle = null;
    } else {
      const legendConfig: LegendConfig = {
        groups,
        position: { placement: 'top-center', titleRelation: 'below-title' },
        mode: exportMode ? 'export' : 'preview',
        capsulePillAddonWidth: eyeAddonWidth,
      };
      legendHandle = renderIntegratedLegend(legendParentBase, {
        pin: true,
        frame: parsed.frame,
        ...legendConfig,
        palette,
        isDark,
        width: fixedLegend ? width : layout.width,
        activeGroup: activeTagGroup ?? null,
      });
      legendParentBase
        .selectAll('[data-legend-group]')
        .classed('org-legend-group', true);
    }

    // Inject eye icons into active group capsules (app mode only)
    if (fixedLegend && legendHandle) {
      const computedLayout = legendHandle.getLayout();
      if (computedLayout.activeCapsule?.addonX != null) {
        const capsule = computedLayout.activeCapsule;
        const groupKey = tagAttrKey(capsule.groupName);
        const isHidden = hiddenAttributes?.has(groupKey) ?? false;

        // Find the rendered active group <g> and append eye icon
        const activeGroupEl = legendParentBase.select(
          `[data-legend-group="${groupKey}"]`
        );
        if (!activeGroupEl.empty()) {
          const eyeX = capsule.addonX!;
          const eyeY = (LEGEND_HEIGHT - LEGEND_EYE_SIZE) / 2;
          const hitPad = 6;

          const eyeG = activeGroupEl
            .append('g')
            .attr('class', 'org-legend-eye')
            .attr('data-legend-visibility', groupKey)
            .style('cursor', 'pointer')
            .attr('opacity', isHidden ? 0.4 : 0.7);

          eyeG
            .append('rect')
            .attr('x', eyeX - hitPad)
            .attr('y', eyeY - hitPad)
            .attr('width', LEGEND_EYE_SIZE + hitPad * 2)
            .attr('height', LEGEND_EYE_SIZE + hitPad * 2)
            .attr('fill', 'transparent')
            .attr('pointer-events', 'all');

          eyeG
            .append('path')
            .attr('d', isHidden ? EYE_CLOSED_PATH : EYE_OPEN_PATH)
            .attr('transform', `translate(${eyeX}, ${eyeY})`)
            .attr('fill', 'none')
            .attr('stroke', palette.textMuted)
            .attr('stroke-width', 1.2)
            .attr('stroke-linecap', 'round')
            .attr('stroke-linejoin', 'round');
        }
      }
    }
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'fit' });
}

// ============================================================
// Export convenience function
// ============================================================

export function renderOrgForExport(
  content: string,
  theme: 'light' | 'dark' | 'transparent',
  palette: PaletteColors
): string {
  const parsed = parseOrg(content, palette);
  if (parsed.error) return '';

  // Extract hide option for export: cards sized without hidden attributes
  const hideOption = parsed.options?.['hide'];
  const exportHidden = hideOption
    ? new Set(hideOption.split(',').map((s) => s.trim().toLowerCase()))
    : undefined;

  const layout = layoutOrg(parsed, undefined, undefined, exportHidden);
  const isDark = theme === 'dark';

  const titleOffset =
    parsed.title && parsed.options['no-title'] !== 'on'
      ? embeddedTitleBand(layout.legendShift > 0)
      : 0;
  const exportWidth = layout.width + DIAGRAM_PADDING * 2;
  const exportHeight = layout.height + DIAGRAM_PADDING * 2 + titleOffset;

  // No hiddenAttributes passed to renderOrg — export never shows eye icons
  return runInExportContainer(exportWidth, exportHeight, (container) => {
    renderOrg(container, parsed, layout, palette, isDark, undefined, {
      width: exportWidth,
      height: exportHeight,
    });
    return extractExportSvg(container, theme, palette);
  });
}

/**
 * Tag treatments (#2965) on one card or container. Only the active group's
 * value draws them. Labels are already bold, so `bold` thickens the border.
 * `faded` fades the children: the card itself keeps its legend-hover opacity.
 */
function applyCardTreatments(
  g: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  treat: DrawnTreatments,
  plainStrokeWidth: number
): void {
  if (!treat.any) return;
  if (treat.bold)
    g.select(':scope > rect').attr(
      'stroke-width',
      boldStrokeWidth(plainStrokeWidth)
    );
  if (treat.struck)
    g.selectAll<SVGTextElement, unknown>(
      ':scope > text[font-weight="bold"]'
    ).each(function () {
      styleLabel(d3Selection.select(this), { bold: false, struck: true });
    });
  if (treat.faded) fadeChildren(g);
}
