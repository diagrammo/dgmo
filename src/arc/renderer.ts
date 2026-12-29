// ============================================================
// Arc renderer — Story 109.2 (arch-review). Extracted from d3.ts.
// ============================================================

import {
  GRID_DASH,
  NODE_STROKE_WIDTH,
  scaleDash,
} from '../utils/visual-conventions';
import * as d3Scale from 'd3-scale';
import * as d3Selection from 'd3-selection';
import * as d3Array from 'd3-array';
import type { D3ExportDimensions } from '../utils/d3-types';
import { ScaleContext } from '../utils/scaling';
import { initD3Chart, renderChartTitle } from '../utils/d3-helpers';
import { growChartFrame } from '../utils/chart-frame';
import type {
  ParsedArc,
  ArcLink,
  ArcOrder,
  ArcNodeGroup,
} from '../visualizations/types';
import type { PaletteColors } from '../palettes';
import { themeBaseBg } from '../palettes/color-utils';
import { FRAME_BODY_TOP } from '../utils/title-constants';
import { renderArcChord } from './chord';
import { fitLabel, fittedWidth, type FittedLabel } from '../utils/fit-label';
import { splitLabelBreaks } from '../utils/text-measure';
import { FULL_TEXT_ATTR, fullNodeText } from '../utils/full-text';
import { LABEL_COLUMN_MAX_SHARE } from '../utils/label-column';

export function orderArcNodes(
  links: ArcLink[],
  order: ArcOrder,
  groups: ArcNodeGroup[]
): string[] {
  // Collect all unique nodes in first-appearance order
  const nodeSet = new Set<string>();
  for (const link of links) {
    nodeSet.add(link.source);
    nodeSet.add(link.target);
  }
  const allNodes = Array.from(nodeSet);

  if (order === 'name') {
    return allNodes.slice().sort((a, b) => a.localeCompare(b));
  }

  if (order === 'degree') {
    const degree = new Map<string, number>();
    for (const node of allNodes) degree.set(node, 0);
    for (const link of links) {
      degree.set(link.source, degree.get(link.source)! + link.value);
      degree.set(link.target, degree.get(link.target)! + link.value);
    }
    return allNodes.slice().sort((a, b) => {
      const diff = degree.get(b)! - degree.get(a)!;
      return diff !== 0 ? diff : a.localeCompare(b);
    });
  }

  if (order === 'group') {
    if (groups.length > 0) {
      // Explicit groups: order by ## header order, appearance within each group
      const ordered: string[] = [];
      const placed = new Set<string>();
      for (const group of groups) {
        for (const node of group.nodes) {
          if (!placed.has(node)) {
            ordered.push(node);
            placed.add(node);
          }
        }
      }
      // Orphans at end in first-appearance order
      for (const node of allNodes) {
        if (!placed.has(node)) {
          ordered.push(node);
          placed.add(node);
        }
      }
      return ordered;
    }
    // No explicit groups: connectivity clustering via BFS
    const adj = new Map<string, Set<string>>();
    for (const node of allNodes) adj.set(node, new Set());
    for (const link of links) {
      adj.get(link.source)!.add(link.target);
      adj.get(link.target)!.add(link.source);
    }

    const degree = new Map<string, number>();
    for (const node of allNodes) degree.set(node, 0);
    for (const link of links) {
      degree.set(link.source, degree.get(link.source)! + link.value);
      degree.set(link.target, degree.get(link.target)! + link.value);
    }

    const visited = new Set<string>();
    const components: string[][] = [];

    const remaining = new Set(allNodes);
    while (remaining.size > 0) {
      // Pick highest-degree unvisited node as BFS root
      let root = '';
      let maxDeg = -1;
      for (const node of remaining) {
        if (degree.get(node)! > maxDeg) {
          maxDeg = degree.get(node)!;
          root = node;
        }
      }
      // BFS
      const component: string[] = [];
      const queue = [root];
      visited.add(root);
      remaining.delete(root);
      while (queue.length > 0) {
        const curr = queue.shift()!;
        component.push(curr);
        for (const neighbor of adj.get(curr)!) {
          if (!visited.has(neighbor)) {
            visited.add(neighbor);
            remaining.delete(neighbor);
            queue.push(neighbor);
          }
        }
      }
      components.push(component);
    }
    // Sort components by size descending
    components.sort((a, b) => b.length - a.length);
    return components.flat();
  }

  // 'appearance' — first-appearance order (default)
  return allNodes;
}

// ============================================================
// Arc Diagram Renderer
// ============================================================

const ARC_MARGIN_TOP = 60;
const ARC_MARGIN_RIGHT = 40;
const ARC_MARGIN_BOTTOM = 60;
const ARC_MARGIN_LEFT = 40;
const ARC_MARGIN_LEFT_VERTICAL = 120;
const ARC_NODE_RADIUS = 5;
const ARC_NODE_STROKE_WIDTH = NODE_STROKE_WIDTH;
const ARC_NODE_LABEL_FONT = 11;
const ARC_GROUP_LABEL_FONT = 12;
const ARC_BAND_HALF_W = 60;
const ARC_BAND_HALF_H = 40;
const ARC_BAND_RADIUS = 4;
const ARC_BAND_LABEL_BOTTOM_OFFSET = 4;
const ARC_NODE_LABEL_X_OFFSET = 14;
const ARC_NODE_LABEL_Y_OFFSET = 20;
/**
 * Above this many nodes the node labels are not drawn: at that density they
 * pile into an unreadable smear under the spine (#2416). Hovering a node then
 * shows its label and its neighbours' labels as an overlay. A static export
 * has no hover, so it shows none.
 */
const ARC_LABEL_NODE_LIMIT = 50;
const ARC_HOVER_LABEL_HALO_WIDTH = 3;
/**
 * A long node label wraps onto at most this many lines, and the last one is
 * cut with `…` only when wrapping is not enough (#2417). Fewer when the
 * node's slot cannot hold that many lines side by side.
 */
const ARC_LABEL_MAX_LINES = 3;
const ARC_LABEL_LINE_HEIGHT = 1.2;
/** Room kept between a label's far end and the canvas edge. */
const ARC_LABEL_EDGE_PAD = 4;
/** sin 45°: a -45° label's horizontal (and vertical) reach per px of length. */
const SIN45 = 0.71;

type TextSel = d3Selection.Selection<SVGTextElement, unknown, null, undefined>;

/** Where a hovered node's full name is drawn (flat, wrapped). */
interface FullNamePlacement {
  x: number;
  y: number;
  anchor: 'end' | 'middle';
  lines: readonly string[];
  /** Lines centred on `y` (vertical layout) or hanging from it. */
  centred: boolean;
}

/**
 * Write `lines` into a node label. One line is set as the text itself, so a
 * label that fits draws exactly as it always has. Several lines become
 * tspans `lineHeight` apart, the block centred on the anchor when `centred`
 * (the vertical layout) and hanging from it otherwise.
 */
function writeLabelLines(
  text: TextSel,
  lines: readonly string[],
  x: number,
  lineHeight: number,
  centred: boolean
): void {
  text.selectAll('tspan').remove();
  if (lines.length <= 1) {
    text.attr('dy', centred ? '0.35em' : null).text(lines[0] ?? '');
    return;
  }
  const fontSize = Number(text.attr('font-size')) || ARC_NODE_LABEL_FONT;
  text.attr('dy', null).text(null);
  const firstDy = centred
    ? 0.35 * fontSize - ((lines.length - 1) / 2) * lineHeight
    : 0;
  lines.forEach((line, i) => {
    text
      .append('tspan')
      .attr('x', x)
      .attr('dy', i === 0 ? firstDy : lineHeight)
      .text(line);
  });
}
const ARC_STROKE_MIN = 1.5;
const ARC_STROKE_MAX = 6;
const ARC_BASELINE_STROKE_WIDTH = 1;

/**
 * Renders an arc diagram into the given container using D3.
 */
export function renderArcDiagram(
  container: HTMLDivElement,
  parsed: ParsedArc,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: D3ExportDimensions
): void {
  const { links, orientation, arcOrder, arcNodeGroups } = parsed;
  // §1.9 fill-outline: node dots go hollow — theme base background fill with
  // the node's color moved onto the stroke. Arcs are strokes already; the
  // default (tint/solid) dot treatment is untouched.
  const outlineDots = parsed.fillMode === 'outline';
  const hollowFill = themeBaseBg(palette, isDark);
  const title = parsed.noTitle ? null : parsed.title;
  if (links.length === 0) return;

  const init = initD3Chart(container, palette, exportDims);
  if (!init) return;
  const { svg, width, height, textColor, mutedColor, bgColor, colors } = init;

  const isVertical = orientation === 'vertical';

  const nodes = orderArcNodes(links, arcOrder, arcNodeGroups);
  // Crowding is the renderer's decision (dgmo/CLAUDE.md → Output rules).
  const hideNodeLabels = nodes.length > ARC_LABEL_NODE_LIMIT;

  const idealWidth = isVertical
    ? ARC_MARGIN_LEFT_VERTICAL + ARC_MARGIN_RIGHT + ARC_BAND_HALF_W * 2 + 100
    : nodes.length * 20 + ARC_MARGIN_LEFT + ARC_MARGIN_RIGHT;
  const ctx = exportDims
    ? ScaleContext.identity()
    : ScaleContext.from(width, idealWidth);

  const sMarginTop = ctx.aesthetic(ARC_MARGIN_TOP);
  const sMarginRight = ctx.aesthetic(ARC_MARGIN_RIGHT);
  const sMarginBottom = ctx.aesthetic(ARC_MARGIN_BOTTOM);
  const sMarginLeft = isVertical
    ? ctx.aesthetic(ARC_MARGIN_LEFT_VERTICAL)
    : ctx.aesthetic(ARC_MARGIN_LEFT);
  const sNodeRadius = ctx.structural(ARC_NODE_RADIUS);
  const sNodeStrokeWidth = ctx.structural(ARC_NODE_STROKE_WIDTH);
  const sNodeLabelFont = ctx.text(ARC_NODE_LABEL_FONT);
  const sGroupLabelFont = ctx.text(ARC_GROUP_LABEL_FONT);
  const sBandHalfW = ctx.aesthetic(ARC_BAND_HALF_W);
  const sBandHalfH = ctx.aesthetic(ARC_BAND_HALF_H);
  const sBandRadius = ctx.structural(ARC_BAND_RADIUS);
  const sBandLabelBottomOffset = ctx.structural(ARC_BAND_LABEL_BOTTOM_OFFSET);
  const sNodeLabelXOffset = ctx.structural(ARC_NODE_LABEL_X_OFFSET);
  const sNodeLabelYOffset = ctx.structural(ARC_NODE_LABEL_Y_OFFSET);
  const sStrokeMin = ctx.structural(ARC_STROKE_MIN);
  const sStrokeMax = ctx.structural(ARC_STROKE_MAX);
  const sBaselineDash = scaleDash(GRID_DASH, (n) => ctx.structural(n));
  const sBaselineStrokeWidth = ctx.structural(ARC_BASELINE_STROKE_WIDTH);

  svg.attr('preserveAspectRatio', 'xMidYMin meet');
  if (ctx.isBelowFloor) {
    svg.attr('width', '100%');
  }

  const g = svg.append('g');

  // Title — drawn before the layout so a wrapped title's extra line, drawn
  // at full size, pushes the plot down (#1718).
  const titleExtra = renderChartTitle(
    svg,
    title,
    parsed.titleLineNumber,
    width,
    textColor,
    onClickItem,
    2
  );

  const margin = {
    top: (title ? FRAME_BODY_TOP : sMarginTop) + titleExtra,
    right: sMarginRight,
    bottom: sMarginBottom,
    left: sMarginLeft,
  };

  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;

  const nodeColorMap = new Map<string, string>();
  for (const group of arcNodeGroups) {
    if (group.color) {
      for (const node of group.nodes) {
        if (!nodeColorMap.has(node)) {
          nodeColorMap.set(node, group.color);
        }
      }
    }
  }

  // `layout chord` (#1856): the same links as ribbons on a ring.
  if (parsed.layout === 'chord') {
    g.attr('transform', `translate(${margin.left},${margin.top})`);
    renderArcChord({
      g,
      parsed,
      nodes,
      nodeGroupColor: nodeColorMap,
      groups: arcNodeGroups,
      palette,
      isDark,
      colors,
      textColor,
      bgColor,
      innerWidth,
      innerHeight,
      onClickItem,
    });
    growChartFrame(svg.node(), parsed.frame, palette, {
      size: exportDims ? 'grow' : 'fit',
    });
    return;
  }

  const groupNodeSets = new Map<string, Set<string>>();
  for (const group of arcNodeGroups) {
    groupNodeSets.set(group.name, new Set(group.nodes));
  }

  const values = links.map((l) => l.value);
  const [minVal, maxVal] = d3Array.extent(values) as [number, number];
  const strokeScale = d3Scale
    .scaleLinear()
    .domain([minVal, maxVal])
    .range([sStrokeMin, sStrokeMax]);

  g.attr('transform', `translate(${margin.left},${margin.top})`);

  // Build adjacency map for hover interactions
  const neighbors = new Map<string, Set<string>>();
  for (const node of nodes) neighbors.set(node, new Set());
  for (const link of links) {
    neighbors.get(link.source)!.add(link.target);
    neighbors.get(link.target)!.add(link.source);
  }

  const FADE_OPACITY = 0.1;

  // Long node labels (#2417): wrap onto lines first, cut the last line with
  // `…` only when wrapping is not enough. The layout's own estimate of a
  // label's width (~0.6em/char) decides whether a label needs fitting at all,
  // so a label that already fits is drawn exactly as before.
  const labelLineHeight = sNodeLabelFont * ARC_LABEL_LINE_HEIGHT;
  const estLabelWidth = (n: string) => n.length * sNodeLabelFont * 0.6;
  const fitNodeLabel = (
    n: string,
    maxWidth: number,
    maxLines: number
  ): FittedLabel =>
    estLabelWidth(n) <= maxWidth
      ? { lines: splitLabelBreaks(n), truncated: false }
      : fitLabel(n, sNodeLabelFont, maxWidth, maxLines);
  // As many lines as a node's slot holds side by side, up to the maximum.
  const linesThatFit = (slotPx: number) =>
    Math.max(
      1,
      Math.min(ARC_LABEL_MAX_LINES, Math.floor(slotPx / labelLineHeight))
    );
  // The full name, wrapped to as many lines as it needs at `maxWidth` (never
  // cut short of a single word wider than the width).
  const fullNameLines = (n: string, maxWidth: number) =>
    fitLabel(n, sNodeLabelFont, maxWidth, Number.MAX_SAFE_INTEGER).lines;
  // Shift a block whose glyphs span [top, bottom] (plot coordinates) so it
  // lies inside [-margin.top, canvasHeight - margin.top], keeping a pad.
  const clampBlockShift = (top: number, bottom: number, canvasH: number) => {
    const minTop = -margin.top + ARC_LABEL_EDGE_PAD;
    const maxBottom = canvasH - margin.top - ARC_LABEL_EDGE_PAD;
    let shift = 0;
    if (bottom > maxBottom) shift = maxBottom - bottom;
    if (top + shift < minTop) shift = minTop - top;
    return shift;
  };
  // A cut label's node carries its full name for screen readers. While the
  // node is hovered its label shows the whole name, wrapped, flat, with
  // a halo and on top of its neighbours, at the place `place` gives — inside
  // the canvas (#2417).
  const revealOnHover = (
    nodeG: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
    label: TextSel,
    node: string,
    fit: FittedLabel,
    x: number,
    centred: boolean,
    place: () => FullNamePlacement
  ) => {
    if (!fit.truncated) return;
    const saved: Record<string, string | null> = {};
    const keys = ['x', 'y', 'text-anchor', 'transform'] as const;
    nodeG
      .attr(FULL_TEXT_ATTR, fullNodeText(node))
      .on('mouseenter.reveal', () => {
        for (const k of keys) saved[k] = label.attr(k);
        const p = place();
        label
          .attr('x', p.x)
          .attr('y', p.y)
          .attr('text-anchor', p.anchor)
          .attr('transform', null);
        haloLabel(label);
        writeLabelLines(label, p.lines, p.x, labelLineHeight, p.centred);
        nodeG.raise();
      })
      .on('mouseleave.reveal', () => {
        for (const k of keys) label.attr(k, saved[k] ?? null);
        label
          .attr('stroke', null)
          .attr('stroke-width', null)
          .attr('stroke-linejoin', null)
          .attr('paint-order', null);
        writeLabelLines(label, fit.lines, x, labelLineHeight, centred);
      });
  };

  // Above ARC_LABEL_NODE_LIMIT each node keeps a drawer for its label instead
  // of a drawn label; hover draws the hovered node's and its neighbours'
  // labels into an overlay layer (created after the nodes, so it sits on top)
  // and mouse-leave clears it. The overlay reserves no layout space.
  const hoverLabelDrawers = new Map<
    string,
    (
      layer: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
      full: boolean
    ) => void
  >();
  let hoverLabelLayer: d3Selection.Selection<
    SVGGElement,
    unknown,
    null,
    undefined
  > | null = null;
  const haloLabel = (t: TextSel) =>
    t
      .attr('stroke', bgColor)
      .attr('stroke-width', ARC_HOVER_LABEL_HALO_WIDTH)
      .attr('stroke-linejoin', 'round')
      .attr('paint-order', 'stroke');
  const haloHoverLabel = (
    t: d3Selection.Selection<SVGTextElement, unknown, null, undefined>
  ) =>
    t
      .attr('class', 'arc-node-label arc-hover-label')
      .attr('pointer-events', 'none')
      .attr('stroke', bgColor)
      .attr('stroke-width', ARC_HOVER_LABEL_HALO_WIDTH)
      .attr('stroke-linejoin', 'round')
      .attr('paint-order', 'stroke');

  function showHoverLabels(hovered: string) {
    if (!hoverLabelLayer) return;
    hoverLabelLayer.selectAll('*').remove();
    // Neighbours first, the hovered node last: each label's halo paints over
    // what is already drawn, so the label the user points at stays on top.
    const shown = [
      ...[...(neighbors.get(hovered) ?? [])].filter((n) => n !== hovered),
      hovered,
    ];
    // The hovered node's label is drawn in full, even where its drawn label
    // was wrapped or cut (#2417).
    for (const n of shown)
      hoverLabelDrawers.get(n)?.(hoverLabelLayer, n === hovered);
  }

  function handleMouseEnter(hovered: string) {
    const connected = neighbors.get(hovered)!;
    showHoverLabels(hovered);

    g.selectAll<SVGPathElement, unknown>('.arc-link').each(function () {
      const el = d3Selection.select(this);
      const src = el.attr('data-source');
      const tgt = el.attr('data-target');
      const isRelated = src === hovered || tgt === hovered;
      el.attr('stroke-opacity', isRelated ? 0.85 : FADE_OPACITY);
    });

    g.selectAll<SVGGElement, unknown>('.arc-node').each(function () {
      const el = d3Selection.select(this);
      const name = el.attr('data-node');
      const isRelated = name === hovered || connected.has(name);
      el.attr('opacity', isRelated ? 1 : FADE_OPACITY);
    });
  }

  function handleMouseLeave() {
    hoverLabelLayer?.selectAll('*').remove();
    g.selectAll<SVGPathElement, unknown>('.arc-link').attr(
      'stroke-opacity',
      0.7
    );
    g.selectAll<SVGGElement, unknown>('.arc-node').attr('opacity', 1);
    g.selectAll<SVGRectElement, unknown>('.arc-group-band').attr(
      'fill-opacity',
      0.06
    );
    g.selectAll<SVGTextElement, unknown>('.arc-group-label').attr(
      'fill-opacity',
      0.5
    );
  }

  function handleGroupEnter(groupName: string) {
    const members = groupNodeSets.get(groupName);
    if (!members) return;

    g.selectAll<SVGPathElement, unknown>('.arc-link').each(function () {
      const el = d3Selection.select(this);
      const isRelated =
        members.has(el.attr('data-source')) ||
        members.has(el.attr('data-target'));
      el.attr('stroke-opacity', isRelated ? 0.85 : FADE_OPACITY);
    });

    g.selectAll<SVGGElement, unknown>('.arc-node').each(function () {
      const el = d3Selection.select(this);
      el.attr('opacity', members.has(el.attr('data-node')) ? 1 : FADE_OPACITY);
    });

    g.selectAll<SVGRectElement, unknown>('.arc-group-band').each(function () {
      const el = d3Selection.select(this);
      el.attr(
        'fill-opacity',
        el.attr('data-group') === groupName ? 0.18 : 0.03
      );
    });

    g.selectAll<SVGTextElement, unknown>('.arc-group-label').each(function () {
      const el = d3Selection.select(this);
      el.attr('fill-opacity', el.attr('data-group') === groupName ? 1 : 0.2);
    });
  }

  // First group containing each node (a node sits in at most one band), and a
  // node → group-color lookup so arcs can inherit their group's color. Shared
  // by both orientations.
  const groupOfNode = new Map<string, string>();
  const groupColorByName = new Map<string, string>();
  for (const grp of arcNodeGroups) {
    if (grp.color) groupColorByName.set(grp.name, grp.color);
    for (const n of grp.nodes)
      if (nodes.includes(n) && !groupOfNode.has(n))
        groupOfNode.set(n, grp.name);
  }
  // A link takes its source node's group color (falls back to target's).
  const groupColorOfLink = (l: ArcLink): string | undefined => {
    const g = groupOfNode.get(l.source) ?? groupOfNode.get(l.target);
    return g ? groupColorByName.get(g) : undefined;
  };

  if (isVertical) {
    // Vertical layout: nodes along Y axis, arcs curve to the right
    const yScale = d3Scale
      .scalePoint<string>()
      .domain(nodes)
      .range([0, innerHeight])
      .padding(0.5);

    const baseX = innerWidth / 2;

    // Node labels read leftwards from the spine; each stops short of the
    // canvas's left edge (and of the rotated group-name column when there are
    // groups), wrapping within its node's row.
    const vNameColW = sGroupLabelFont * 3;
    const vLabelMaxW = Math.max(
      sNodeLabelFont,
      baseX +
        margin.left -
        sNodeLabelXOffset -
        ARC_LABEL_EDGE_PAD -
        (arcNodeGroups.length > 0 ? vNameColW + 4 : 0)
    );
    const vMaxLines = linesThatFit(yScale.step());
    const vFits = new Map(
      nodes.map((n) => [n, fitNodeLabel(n, vLabelMaxW, vMaxLines)])
    );

    // Group bands (shaded regions bounding grouped nodes). Node labels sit to
    // the left of the spine; the group name becomes a rotated lane-label in a
    // dedicated column at the far-left edge so it never crowds the top node.
    if (arcNodeGroups.length > 0) {
      const bandPad = (yScale.step?.() ?? 20) * 0.4;
      const vWidestLabelPx = hideNodeLabels
        ? 0
        : Math.min(
            vLabelMaxW,
            Math.max(...nodes.map((n) => n.length)) * sNodeLabelFont * 0.6
          );
      // Name column (vNameColW, above) = text height + a full font of padding
      // on each side, so the rotated lane-label breathes off both the band
      // edge and the node labels.
      // Band left encloses the node labels, then the rotated-name column.
      const innerLeft =
        baseX - Math.max(sBandHalfW, sNodeLabelXOffset + vWidestLabelPx + 4);
      const bandLeft = innerLeft - vNameColW;
      const bandRight = baseX + sBandHalfW;
      for (const group of arcNodeGroups) {
        const groupNodes = group.nodes.filter((n) => nodes.includes(n));
        if (groupNodes.length === 0) continue;
        const positions = groupNodes.map((n) => yScale(n)!);
        const minY = Math.min(...positions) - bandPad;
        const maxY = Math.max(...positions) + bandPad;
        const midYBand = (minY + maxY) / 2;

        g.append('rect')
          .attr('class', 'arc-group-band')
          .attr('data-group', group.name)
          .attr('data-line-number', String(group.lineNumber))
          .attr('x', bandLeft)
          .attr('y', minY)
          .attr('width', bandRight - bandLeft)
          .attr('height', maxY - minY)
          .attr('rx', sBandRadius)
          .attr('fill', outlineDots ? 'none' : (group.color ?? textColor))
          .attr('fill-opacity', group.color ? 0.15 : 0.06)
          .call((sel) => {
            if (outlineDots)
              sel
                .attr('stroke', group.color ?? textColor)
                .attr('stroke-width', 1.25);
          })
          .style('cursor', 'pointer')
          .on('mouseenter', () => handleGroupEnter(group.name))
          .on('mouseleave', handleMouseLeave)
          .on('click', () => {
            if (onClickItem) onClickItem(group.lineNumber);
          });

        const nameX = bandLeft + vNameColW / 2;
        g.append('text')
          .attr('class', 'arc-group-label')
          .attr('data-group', group.name)
          .attr('data-line-number', String(group.lineNumber))
          .attr('x', nameX)
          .attr('y', midYBand)
          .attr('text-anchor', 'middle')
          .attr('transform', `rotate(-90 ${nameX} ${midYBand})`)
          .attr('fill', textColor)
          .attr('font-size', sGroupLabelFont)
          .attr('font-weight', 'bold')
          .attr('fill-opacity', 0.6)
          .style('cursor', onClickItem ? 'pointer' : 'default')
          .text(group.name)
          .on('mouseenter', () => handleGroupEnter(group.name))
          .on('mouseleave', handleMouseLeave)
          .on('click', () => {
            if (onClickItem) onClickItem(group.lineNumber);
          });
      }
    }

    // Dashed vertical baseline
    g.append('line')
      .attr('x1', baseX)
      .attr('y1', 0)
      .attr('x2', baseX)
      .attr('y2', innerHeight)
      .attr('stroke', mutedColor)
      .attr('stroke-width', sBaselineStrokeWidth)
      .attr('stroke-dasharray', sBaselineDash);

    // Arcs
    links.forEach((link, idx) => {
      const y1 = yScale(link.source)!;
      const y2 = yScale(link.target)!;
      const midY = (y1 + y2) / 2;
      const distance = Math.abs(y2 - y1);
      const controlX = baseX + distance * 0.4;
      // Explicit link color wins; else the group's color; else palette cycle.
      // colors is non-empty; modulo guarantees in-bounds.
      const color =
        link.color ?? groupColorOfLink(link) ?? colors[idx % colors.length]!;

      g.append('path')
        .attr('class', 'arc-link')
        .attr('data-source', link.source)
        .attr('data-target', link.target)
        .attr('data-line-number', String(link.lineNumber))
        .attr('d', `M ${baseX},${y1} Q ${controlX},${midY} ${baseX},${y2}`)
        .attr('fill', 'none')
        .attr('stroke', color)
        .attr('stroke-width', strokeScale(link.value))
        .attr('stroke-opacity', 0.7)
        .style('cursor', onClickItem ? 'pointer' : 'default')
        .on('click', () => {
          if (onClickItem && link.lineNumber) onClickItem(link.lineNumber);
        });
    });

    // Node circles and labels
    for (const node of nodes) {
      const y = yScale(node)!;
      const nodeColor = nodeColorMap.get(node) ?? textColor;
      // Find the first link involving this node (for line number and click target)
      const nodeLink = links.find(
        (l) => l.source === node || l.target === node
      );

      const nodeG = g
        .append('g')
        .attr('class', 'arc-node')
        .attr('data-node', node)
        .attr(
          'data-line-number',
          nodeLink?.lineNumber ? String(nodeLink.lineNumber) : null
        )
        .style('cursor', 'pointer')
        .on('mouseenter', () => handleMouseEnter(node))
        .on('mouseleave', handleMouseLeave)
        .on('click', () => {
          if (onClickItem && nodeLink?.lineNumber)
            onClickItem(nodeLink.lineNumber);
        });

      nodeG
        .append('circle')
        .attr('cx', baseX)
        .attr('cy', y)
        .attr('r', sNodeRadius)
        .attr('fill', outlineDots ? hollowFill : nodeColor)
        .attr('stroke', outlineDots ? nodeColor : bgColor)
        .attr(
          'stroke-width',
          outlineDots ? ctx.structural(2) : sNodeStrokeWidth
        );

      const fit = vFits.get(node)!;
      const labelX = baseX - sNodeLabelXOffset;
      // The full name, hovered: the same column, as many lines as it needs,
      // centred on the node's row and shifted to stay inside the canvas.
      const placeFull = (): FullNamePlacement => {
        const lines = fullNameLines(node, vLabelMaxW);
        const first =
          0.35 * sNodeLabelFont - ((lines.length - 1) / 2) * labelLineHeight;
        const top = y + first - sNodeLabelFont * 0.8;
        const bottom =
          y +
          first +
          (lines.length - 1) * labelLineHeight +
          sNodeLabelFont * 0.2;
        return {
          x: labelX,
          y: y + clampBlockShift(top, bottom, height),
          anchor: 'end',
          lines,
          centred: true,
        };
      };
      const drawLabel = (
        parent: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
        lines: readonly string[],
        at?: FullNamePlacement
      ) => {
        const label = parent
          .append('text')
          .attr('x', at?.x ?? labelX)
          .attr('y', at?.y ?? y)
          .attr('dy', '0.35em')
          .attr('text-anchor', 'end')
          .attr('fill', textColor)
          .attr('font-size', sNodeLabelFont);
        writeLabelLines(
          label,
          at?.lines ?? lines,
          at?.x ?? labelX,
          labelLineHeight,
          true
        );
        return label;
      };
      if (hideNodeLabels)
        hoverLabelDrawers.set(node, (layer, full) =>
          haloHoverLabel(
            full
              ? drawLabel(layer, [], placeFull())
              : drawLabel(layer, fit.lines)
          )
        );
      else
        revealOnHover(
          nodeG,
          drawLabel(nodeG, fit.lines),
          node,
          fit,
          labelX,
          true,
          placeFull
        );
    }
    if (hideNodeLabels)
      hoverLabelLayer = g.append('g').attr('class', 'arc-hover-labels');
  } else {
    // Horizontal layout (default): nodes along X axis, arcs curve upward
    const xScale = d3Scale
      .scalePoint<string>()
      .domain(nodes)
      .range([0, innerWidth])
      .padding(0.5);

    // Rotate node labels 45° when horizontal names would collide. Approximate
    // each label's rendered width (~0.6em/char for Inter) and compare to the
    // per-node slot (scalePoint step). A rotated label reads down-left from its
    // dot; its vertical footprint is width*sin45 ≈ width*0.71.
    const arcStep = xScale.step();
    const widestLabelChars = Math.max(...nodes.map((n) => n.length));
    const labelWidthPx = widestLabelChars * sNodeLabelFont * 0.6;
    const labelsCollide = labelWidthPx > arcStep * 0.9;
    // Hidden labels (above ARC_LABEL_NODE_LIMIT) take no rotated drop: the
    // layout reserves only the dot, and the hover overlay may overlap.
    const rotateLabels = !hideNodeLabels && labelsCollide;
    const labelPivotGap = sNodeRadius + 4;

    const hasGroups = arcNodeGroups.length > 0;

    // A rotated label's length is capped so it stays inside the canvas (#2417):
    // its horizontal reach (length × sin45) is at most LABEL_COLUMN_MAX_SHARE
    // of the plot and, ungrouped, no more than the room left of its own dot
    // (grouped layouts inset the first dot by the reach instead). Longer
    // labels wrap into as many lines as the node's slot holds side by side.
    //
    // Grouped, the reach is paid once for the left inset and again at every
    // group boundary, and the nodes inside a group sit closer than arcStep.
    // So the label count per slot is taken from the in-group spacing, and
    // the length is capped so insets + gaps + in-group steps fit the plot.
    let groupBoundaries = 0;
    {
      let prev: string | null = null;
      for (const n of nodes) {
        const gn = groupOfNode.get(n) ?? `\0solo:${n}`;
        if (prev !== null && gn !== prev) groupBoundaries++;
        prev = gn;
      }
    }
    const groupWithinAdj = nodes.length - 1 - groupBoundaries;
    // Horizontal spacing that keeps `lines`-line -45° labels from overlapping.
    const stepForLines = (lines: number) =>
      Math.max(sNodeRadius * 2, (lines * labelLineHeight) / SIN45);
    const groupedLenCap = (lines: number) => {
      const room =
        innerWidth -
        sNodeRadius -
        groupBoundaries * (sNodeRadius * 2 + 12) -
        (sNodeRadius + 2) -
        groupWithinAdj * stepForLines(lines);
      return (
        room / ((groupBoundaries + 1) * SIN45) - (lines - 1) * labelLineHeight
      );
    };
    let rotatedMaxLines = linesThatFit(arcStep * SIN45);
    let groupedCap = Infinity;
    if (hasGroups) {
      while (
        rotatedMaxLines > 1 &&
        groupedLenCap(rotatedMaxLines) < sNodeLabelFont * 6
      )
        rotatedMaxLines--;
      groupedCap = groupedLenCap(rotatedMaxLines);
    }
    const rotatedLabelMax = (n: string) =>
      Math.max(
        sNodeLabelFont,
        Math.min(
          (innerWidth * LABEL_COLUMN_MAX_SHARE) / SIN45,
          hasGroups
            ? groupedCap
            : (xScale(n)! + margin.left - ARC_LABEL_EDGE_PAD) / SIN45
        )
      );
    const rotated = rotateLabels || (hideNodeLabels && labelsCollide);
    const hFits = new Map(
      nodes.map((n) => [
        n,
        rotated
          ? fitNodeLabel(n, rotatedLabelMax(n), rotatedMaxLines)
          : { lines: splitLabelBreaks(n), truncated: false },
      ])
    );
    const hLineCount = Math.max(
      ...nodes.map((n) => hFits.get(n)!.lines.length)
    );
    // A chart whose labels all draw whole on one line reserves each label's
    // own estimated width, as it always has, so it lays out unchanged. Once
    // any label is fitted (wrapped or cut), every reach is capped, so the
    // grouped budget above holds.
    const anyFitted = nodes.some((n) => {
      const fit = hFits.get(n)!;
      return fit.lines.length > 1 || fit.truncated;
    });
    const reservedLabelLen = (n: string) =>
      anyFitted
        ? Math.min(estLabelWidth(n), rotatedLabelMax(n))
        : estLabelWidth(n);
    const rotatedLabelLen = Math.max(...nodes.map(reservedLabelLen));
    // Its vertical footprint: the longest line's diagonal plus the extra lines
    // stacked beside it, both × sin45.
    const rotatedLabelDrop =
      (rotatedLabelLen + (hLineCount - 1) * labelLineHeight) * SIN45;

    // X positions. Ungrouped → even scalePoint. Grouped → manual layout that
    // fills the width and injects an inter-group gap wide enough that a rotated
    // (down-left) label of one group can never reach into the previous group.
    // The gap is sized in px from the label overhang, so groups spread apart
    // exactly as much as the diagonal labels demand.
    const xPos = new Map<string, number>();
    let bandStepPx = arcStep;
    if (hasGroups) {
      let boundaryCount = 0;
      let prevG: string | null = null;
      for (const n of nodes) {
        const gn = groupOfNode.get(n) ?? `\0solo:${n}`;
        if (prevG !== null && gn !== prevG) boundaryCount++;
        prevG = gn;
      }
      const withinAdj = nodes.length - 1 - boundaryCount;
      // Gap ≥ widest possible label overhang + both bands' side padding, so a
      // next-group label can never reach the previous band (no seam overlap).
      const groupGapPx = rotateLabels
        ? rotatedLabelDrop + sNodeRadius * 2 + 12
        : arcStep * 0.9;
      const leftInset = rotateLabels
        ? rotatedLabelDrop + sNodeRadius
        : arcStep * 0.5;
      const rightInset = rotateLabels ? sNodeRadius + 2 : arcStep * 0.5;
      const avail = innerWidth - leftInset - rightInset;
      let stepPx =
        withinAdj > 0
          ? (avail - boundaryCount * groupGapPx) / withinAdj
          : avail;
      if (!isFinite(stepPx) || stepPx < sNodeRadius * 2)
        stepPx = Math.max(sNodeRadius * 2, arcStep * 0.5);
      bandStepPx = stepPx;
      let cx = leftInset;
      prevG = null;
      for (const n of nodes) {
        const gn = groupOfNode.get(n) ?? `\0solo:${n}`;
        if (prevG !== null) cx += gn !== prevG ? groupGapPx : stepPx;
        xPos.set(n, cx);
        prevG = gn;
      }
    } else {
      for (const n of nodes) xPos.set(n, xScale(n)!);
    }
    const posX = (n: string) => xPos.get(n)!;

    // Depth below the baseline occupied by node labels, then the group name.
    // When labels rotate they drop past the flat band, so the band (and the
    // export canvas) must grow to keep both labels and group name inside.
    const nodeLabelDepth = hideNodeLabels
      ? labelPivotGap
      : rotateLabels
        ? labelPivotGap + rotatedLabelDrop
        : sNodeLabelYOffset + sNodeLabelFont;
    const groupNameGap = sGroupLabelFont + sBandLabelBottomOffset;
    // Grouped bands (either orientation of labels) seat the group name a full
    // font below the node labels, then the box extends further below it so the
    // name never crowds the band's bottom edge.
    const belowExtent = hasGroups
      ? nodeLabelDepth + groupNameGap + sGroupLabelFont * 0.25
      : Math.max(sBandHalfH, nodeLabelDepth);

    // The baseline sits as far below the top of the drawing as its tallest
    // part rises: an arc apex (a quadratic's apex is half its control height,
    // distance*0.2, plus half its stroke), a node, or a group band. Preview and
    // export share it, so the drawing starts on the shared band in both.
    let above = sNodeRadius;
    for (const l of links) {
      const x1 = posX(l.source);
      const x2 = posX(l.target);
      if (x1 != null && x2 != null)
        above = Math.max(
          above,
          Math.abs(x2 - x1) * 0.2 + strokeScale(l.value) / 2
        );
    }
    if (hasGroups) above = Math.max(above, sBandHalfH);
    const baseY = above;
    const tightHeight = margin.top + above + belowExtent + margin.bottom;
    if (exportDims) {
      svg
        .attr('height', tightHeight)
        .attr('viewBox', `0 0 ${width} ${tightHeight}`);
    } else if (tightHeight > height) {
      // The preview's height is the container's: when the labels reach past
      // it, the drawing is scaled down to fit rather than run off the bottom.
      svg.attr('viewBox', `0 0 ${width} ${tightHeight}`);
    }
    const canvasHeight = exportDims
      ? tightHeight
      : Math.max(height, tightHeight);
    const fullNameWidth = Math.max(sNodeLabelFont * 8, innerWidth / 2);

    // Group bands (shaded regions bounding grouped nodes). Filled with the
    // group's own color when defined; the box grows down to enclose the node
    // labels (rotated labels drop below the flat band) with the group name
    // seated just under them, still inside the box.
    if (hasGroups) {
      const bandTopY = baseY - sBandHalfH;
      const bandBottomY = baseY + belowExtent;
      for (const group of arcNodeGroups) {
        const groupNodes = group.nodes.filter((n) => nodes.includes(n));
        if (groupNodes.length === 0) continue;
        const positions = groupNodes.map((n) => posX(n));
        const minP = Math.min(...positions);
        const maxP = Math.max(...positions);
        const sidePad = rotateLabels ? sNodeRadius + 4 : bandStepPx * 0.4;
        // Left edge hugs this group's own leftmost label (its rotated overhang),
        // not the global widest — keeps each band snug against its labels.
        const leftNode = groupNodes.reduce((a, b) =>
          posX(a) < posX(b) ? a : b
        );
        const ownOverhang = reservedLabelLen(leftNode) * SIN45;
        const bandLeft = rotateLabels
          ? minP - ownOverhang - sidePad
          : minP - sidePad;
        const bandRight = maxP + sidePad;
        const bandFill = group.color ?? textColor;
        const bandFillOpacity = group.color ? 0.15 : 0.06;
        const nameY = baseY + nodeLabelDepth + sGroupLabelFont;

        g.append('rect')
          .attr('class', 'arc-group-band')
          .attr('data-group', group.name)
          .attr('data-line-number', String(group.lineNumber))
          .attr('x', bandLeft)
          .attr('y', bandTopY)
          .attr('width', bandRight - bandLeft)
          .attr('height', bandBottomY - bandTopY)
          .attr('rx', sBandRadius)
          .attr('fill', outlineDots ? 'none' : bandFill)
          .attr('fill-opacity', bandFillOpacity)
          .call((sel) => {
            if (outlineDots)
              sel.attr('stroke', bandFill).attr('stroke-width', 1.25);
          })
          .style('cursor', 'pointer')
          .on('mouseenter', () => handleGroupEnter(group.name))
          .on('mouseleave', handleMouseLeave)
          .on('click', () => {
            if (onClickItem) onClickItem(group.lineNumber);
          });

        g.append('text')
          .attr('class', 'arc-group-label')
          .attr('data-group', group.name)
          .attr('data-line-number', String(group.lineNumber))
          .attr('x', (minP + maxP) / 2)
          .attr('y', nameY)
          .attr('text-anchor', 'middle')
          .attr('fill', textColor)
          .attr('font-size', sGroupLabelFont)
          .attr('font-weight', 'bold')
          .attr('fill-opacity', 0.6)
          .style('cursor', onClickItem ? 'pointer' : 'default')
          .text(group.name)
          .on('mouseenter', () => handleGroupEnter(group.name))
          .on('mouseleave', handleMouseLeave)
          .on('click', () => {
            if (onClickItem) onClickItem(group.lineNumber);
          });
      }
    }

    // Dashed horizontal baseline
    g.append('line')
      .attr('x1', 0)
      .attr('y1', baseY)
      .attr('x2', innerWidth)
      .attr('y2', baseY)
      .attr('stroke', mutedColor)
      .attr('stroke-width', sBaselineStrokeWidth)
      .attr('stroke-dasharray', sBaselineDash);

    // Arcs
    links.forEach((link, idx) => {
      const x1 = posX(link.source);
      const x2 = posX(link.target);
      const midX = (x1 + x2) / 2;
      const distance = Math.abs(x2 - x1);
      const controlY = baseY - distance * 0.4;
      // Explicit link color wins; else the group's color; else palette cycle.
      // colors is non-empty; modulo guarantees in-bounds.
      const color =
        link.color ?? groupColorOfLink(link) ?? colors[idx % colors.length]!;

      g.append('path')
        .attr('class', 'arc-link')
        .attr('data-source', link.source)
        .attr('data-target', link.target)
        .attr('data-line-number', String(link.lineNumber))
        .attr('d', `M ${x1},${baseY} Q ${midX},${controlY} ${x2},${baseY}`)
        .attr('fill', 'none')
        .attr('stroke', color)
        .attr('stroke-width', strokeScale(link.value))
        .attr('stroke-opacity', 0.7)
        .style('cursor', onClickItem ? 'pointer' : 'default')
        .on('click', () => {
          if (onClickItem && link.lineNumber) onClickItem(link.lineNumber);
        });
    });

    // Node circles and labels
    for (const node of nodes) {
      const x = posX(node);
      const nodeColor = nodeColorMap.get(node) ?? textColor;
      // Find the first link involving this node (for line number and click target)
      const nodeLink = links.find(
        (l) => l.source === node || l.target === node
      );

      const nodeG = g
        .append('g')
        .attr('class', 'arc-node')
        .attr('data-node', node)
        .attr(
          'data-line-number',
          nodeLink?.lineNumber ? String(nodeLink.lineNumber) : null
        )
        .style('cursor', 'pointer')
        .on('mouseenter', () => handleMouseEnter(node))
        .on('mouseleave', handleMouseLeave)
        .on('click', () => {
          if (onClickItem && nodeLink?.lineNumber)
            onClickItem(nodeLink.lineNumber);
        });

      nodeG
        .append('circle')
        .attr('cx', x)
        .attr('cy', baseY)
        .attr('r', sNodeRadius)
        .attr('fill', outlineDots ? hollowFill : nodeColor)
        .attr('stroke', outlineDots ? nodeColor : bgColor)
        .attr(
          'stroke-width',
          outlineDots ? ctx.structural(2) : sNodeStrokeWidth
        );

      // The hover overlay rotates by the same collision test the drawn
      // labels use, so a hovered label reads the way it would have.
      const rotate = rotated;
      const labelY = rotate ? baseY + labelPivotGap : baseY + sNodeLabelYOffset;
      const fit = hFits.get(node)!;
      // The full name, hovered: flat under the line of nodes, wrapped at half
      // the plot, centred on the dot and shifted to stay inside the canvas.
      const placeFull = (): FullNamePlacement => {
        const lines = fullNameLines(node, fullNameWidth);
        const w = fittedWidth(
          { lines: [...lines], truncated: false },
          sNodeLabelFont
        );
        const minX = -margin.left + ARC_LABEL_EDGE_PAD + w / 2;
        const maxX = innerWidth + margin.right - ARC_LABEL_EDGE_PAD - w / 2;
        const cx = Math.max(minX, Math.min(maxX, x));
        const first = baseY + labelPivotGap + sNodeLabelFont * 0.8;
        const top = first - sNodeLabelFont * 0.8;
        const bottom =
          first + (lines.length - 1) * labelLineHeight + sNodeLabelFont * 0.2;
        return {
          x: cx,
          y: first + clampBlockShift(top, bottom, canvasHeight),
          anchor: 'middle',
          lines,
          centred: false,
        };
      };
      const drawLabel = (
        parent: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
        lines: readonly string[],
        at?: FullNamePlacement
      ) => {
        const nodeLabel = parent
          .append('text')
          .attr('x', at?.x ?? x)
          .attr('y', at?.y ?? labelY)
          .attr('text-anchor', at ? at.anchor : rotate ? 'end' : 'middle')
          .attr('fill', textColor)
          .attr('font-size', sNodeLabelFont);
        writeLabelLines(
          nodeLabel,
          at?.lines ?? lines,
          at?.x ?? x,
          labelLineHeight,
          false
        );
        if (rotate && !at) {
          // -45° pivots at the dot; anchor 'end' hangs text down-left, last char
          // under the dot (see rotatedLabelDrop above).
          nodeLabel.attr('transform', `rotate(-45 ${x} ${labelY})`);
        }
        return nodeLabel;
      };
      if (hideNodeLabels)
        hoverLabelDrawers.set(node, (layer, full) =>
          haloHoverLabel(
            full
              ? drawLabel(layer, [], placeFull())
              : drawLabel(layer, fit.lines)
          )
        );
      else
        revealOnHover(
          nodeG,
          drawLabel(nodeG, fit.lines),
          node,
          fit,
          x,
          false,
          placeFull
        );
    }
    if (hideNodeLabels)
      hoverLabelLayer = g.append('g').attr('class', 'arc-hover-labels');
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, {
    size: exportDims ? 'grow' : 'fit',
  });
}

// ============================================================
// Timeline Era Bands
// ============================================================
