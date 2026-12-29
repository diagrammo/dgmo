// ============================================================
// Block diagram — D3 SVG Renderer
// ============================================================
//
// Draws the deterministic grid from layout.ts. The intrinsic block is scaled to
// fit (never upscaled) and centered in the canvas, under the title + tag legend.
// Containers nest a sub-grid; a collapsed container shows the shared collapse-bar
// signal (org/sitemap/mindmap). Collapse/expand + click are app-side; export
// renders the authored state. Colours come from the tag group (cascaded in the
// parser), resolved here via the shared tag-color helper.

import { EDGE_DASH, NODE_STROKE_WIDTH } from '../utils/visual-conventions';
import { renderCollapseBar } from '../utils/card';
import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import { mix, themeBaseBg } from '../palettes/color-utils';
import {
  resolveActiveTagGroup,
  resolveTagColor,
  tagAttrKey,
  UNTAGGED_TAG_COLOR,
} from '../utils/tag-groups';
import { layoutInlineHeader } from '../utils/inline-header';
import { renderIntegratedLegend } from '../utils/legend-integration';
import {
  getMaxLegendReservedHeight,
  getLegendExtent,
} from '../utils/legend-layout';
import { LEGEND_GROUP_GAP, legendInkBottom } from '../utils/legend-constants';
import type { LegendGroupData, LegendPosition } from '../utils/legend-types';
import {
  FRAME_BODY_TOP,
  LEGEND_BODY_GAP,
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import type { PaletteColors } from '../palettes';
import type { D3ExportDimensions } from '../utils/d3-types';
import type { ParsedBlock, BlockNode } from './types';
import { isBlockNode } from './types';
import { growChartFrame } from '../utils/chart-frame';
import {
  layoutBlock,
  type BlockLayoutItem,
  BLOCK_HEADER_H,
  BLOCK_NOTE_LEAD,
  BLOCK_NOTE_TOP,
  NOTE_BULLET_W,
  NOTE_INSET,
  blockLineH,
  blockHeaderFs,
} from './layout';
import { ownValue } from '../utils/own-key';

const PADDING = 12;
const TITLE_BAND = 36;
// Floor for export width so a narrow block still has room for its title/legend.
const MIN_EXPORT_WIDTH = 220;

const LEGEND_POSITION: LegendPosition = {
  placement: 'top-center',
  titleRelation: 'below-title',
};

export interface BlockRenderOptions {
  /** Block ids to render folded (app runtime collapse on top of authored). */
  collapsed?: ReadonlySet<string>;
  /** Click handler for a container header (app collapse/expand). */
  onToggle?: (id: string, lineNumber: number) => void;
  exportMode?: boolean;
}

export function renderBlockForExport(
  container: HTMLDivElement,
  parsed: ParsedBlock,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions,
  options?: BlockRenderOptions
): void {
  renderBlock(container, parsed, palette, isDark, exportDims, {
    exportMode: true,
    ...options,
  });
}

export function renderBlock(
  container: HTMLDivElement,
  parsed: ParsedBlock,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions,
  options: BlockRenderOptions = {}
): void {
  if (parsed.error || parsed.top.rows.length === 0) return;

  d3Selection.select(container).selectAll(':not([data-d3-tooltip])').remove();
  const opts = parsed.options;
  const showTitle = !!parsed.title && !opts.noTitle;
  const titleH = showTitle ? TITLE_BAND : 0;

  // The app owns the live collapsed set (seeded once from authored flags via
  // `authoredCollapsedIds`), so when it passes one it is AUTHORITATIVE — that's
  // what lets a user expand an authored-`collapsed` container. Headless export
  // (no set passed) derives the folds straight from the source.
  const collapsed: ReadonlySet<string> =
    options.collapsed ?? authoredCollapsedIds(parsed);
  const layout = layoutBlock(parsed.top, { collapsed });

  const legend = !opts.noLegend ? buildBlockLegend(parsed) : null;

  // Canvas size. Live preview fills the host container and scales the block to
  // fit. Export sizes the canvas to the block's intrinsic dimensions (+ title,
  // legend, padding) so the SVG carries no dead whitespace.
  let width: number;
  let height: number;
  if (options.exportMode) {
    width = Math.max(layout.width, MIN_EXPORT_WIDTH) + PADDING * 2;
  } else {
    width = exportDims?.width ?? container.clientWidth;
  }

  const legendReserve = legend
    ? getMaxLegendReservedHeight(
        {
          groups: legend.groups,
          position: LEGEND_POSITION,
          // The draw's own mode: a static key wraps past the row cap (#1826).
          mode: options.exportMode ? 'export' : 'preview',
        },
        width
      ) + LEGEND_GROUP_GAP
    : 0;

  // §1.9 `legend-inline` (decision #50): try a one-line header (title left,
  // legend flushed right). Falls back to the stacked band when it can't fit.
  const inlineRequested = opts.legendInline === true;
  const legendExtent =
    inlineRequested && legend
      ? getLegendExtent(
          {
            groups: legend.groups,
            position: {
              placement: 'top-center',
              titleRelation: 'inline-with-title',
            },
            mode: options.exportMode ? 'export' : 'preview',
          },
          { activeGroup: legend.activeGroup ?? null },
          width
        )
      : { width: 0, height: 0 };
  const header = layoutInlineHeader({
    requested: inlineRequested,
    title: showTitle ? (parsed.title ?? '') : '',
    hasLegend: !!legend,
    legendWidth: legendExtent.width,
    legendHeight: legendExtent.height,
    containerWidth: width,
    titleBandHeight: titleH,
    legendReserve,
    titleBaselineY: TITLE_Y,
    titleFontSize: TITLE_FONT_SIZE,
  });

  const areaY = header.inline
    ? titleH + PADDING
    : legend
      ? titleH +
        legendInkBottom(legendReserve - LEGEND_GROUP_GAP) +
        LEGEND_BODY_GAP -
        // the block's own top margin, as in the no-legend case below
        (FRAME_BODY_TOP - TITLE_BAND - PADDING)
      : titleH + PADDING;
  if (options.exportMode) {
    height = areaY + layout.height + PADDING;
  } else {
    height = exportDims?.height ?? container.clientHeight;
  }
  if (width <= 0 || height <= 0) return;

  const areaX = PADDING;
  const areaW = Math.max(1, width - PADDING * 2);
  const areaH = Math.max(1, height - areaY - PADDING);

  const scale = Math.min(1, areaW / layout.width, areaH / layout.height);
  const offsetX = areaX + (areaW - layout.width * scale) / 2;
  // Top-align under the title/legend (a block reads top-down); only center
  // horizontally. Centering vertically would float a short diagram mid-canvas.
  const offsetY = areaY;

  // ── SVG root ───────────────────────────────────────────────
  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .attr('class', 'dgmo-block')
    .style('font-family', FONT_FAMILY);

  // No opaque full-canvas background rect: the SVG's CSS `background` style
  // (and resvg's background option on PNG export) supplies the fill, so
  // transparent-theme / Obsidian embeds blend with the host instead of
  // showing a dark box — matching every other chart type.

  if (showTitle) {
    const title = svg
      .append('text')
      .attr('class', 'chart-title')
      .attr('x', header.titleX)
      .attr('y', TITLE_Y)
      .attr('text-anchor', header.titleAnchor)
      .attr('fill', palette.text)
      .attr('font-family', FONT_FAMILY)
      .attr('font-size', TITLE_FONT_SIZE)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .text(parsed.title);
    if (parsed.titleLineNumber !== null) {
      title.attr('data-line-number', parsed.titleLineNumber);
    }
  }

  const activeGroup = blockActiveGroup(parsed)?.name ?? null;
  const neutral = mix(palette.text, palette.bg, 22);

  const root = svg
    .append('g')
    .attr('class', 'dgmo-block-cells')
    .attr('transform', `translate(${offsetX},${offsetY}) scale(${scale})`);

  drawItems(root, layout.items, {
    palette,
    tagGroups: parsed.tagGroups,
    activeGroup,
    activeKey: activeGroup ? tagAttrKey(activeGroup) : null,
    neutral,
    fillMode: opts.fillMode,
    isDark,
    onToggle: options.onToggle,
  });

  if (legend) {
    const legendG = svg
      .append('g')
      .attr('class', 'dgmo-block-legend')
      .attr(
        'transform',
        header.inline
          ? `translate(${header.legendX}, ${header.legendY})`
          : `translate(0, ${titleH})`
      );
    renderIntegratedLegend(legendG, {
      pin: true,
      frame: parsed.frame,
      groups: legend.groups,
      palette: {
        bg: palette.bg,
        surface: palette.surface,
        text: palette.text,
        textMuted: palette.textMuted,
        primary: palette.primary,
      },
      isDark,
      width,
      mode: options.exportMode ? 'export' : 'preview',
      position: {
        placement: 'top-center',
        titleRelation: header.inline ? 'inline-with-title' : 'below-title',
      },
      activeGroup: legend.activeGroup,
    });
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, {
    size: options.exportMode ? 'grow' : 'fit',
  });
}

// ============================================================
// Drawing
// ============================================================

interface DrawCtx {
  palette: PaletteColors;
  tagGroups: ParsedBlock['tagGroups'];
  activeGroup: string | null;
  /** `tagAttrKey(activeGroup)` — the `data-tag-<key>` suffix for legend hover. */
  activeKey: string | null;
  neutral: string;
  /** §1.9 fill family: 'solid' | 'outline'; absent ⇒ canonical 25% tint. */
  fillMode: 'solid' | 'outline' | undefined;
  isDark: boolean;
  onToggle: ((id: string, lineNumber: number) => void) | undefined;
}

type GSel = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

function colorOf(node: BlockNode | undefined, ctx: DrawCtx): string | null {
  if (!node) return null;
  // The active tag group's value wins; the colour word applies when the
  // block carries none (§1.8).
  const tagColor = ctx.activeGroup
    ? resolveTagColor(node.metadata, ctx.tagGroups, ctx.activeGroup)
    : undefined;
  if (tagColor && tagColor !== UNTAGGED_TAG_COLOR) return tagColor;
  return node.color ?? tagColor ?? null;
}

/**
 * Write a label's lines into a <text>: one line as plain text, more as
 * tspans one line-height apart, the first on the text's own baseline.
 */
function setLabelLines(
  text: d3Selection.Selection<SVGTextElement, unknown, null, undefined>,
  lines: readonly string[],
  x: number,
  lineH: number
): void {
  if (lines.length <= 1) {
    text.text(lines[0] ?? '');
    return;
  }
  lines.forEach((line, i) => {
    text
      .append('tspan')
      .attr('x', x)
      .attr('dy', i === 0 ? 0 : lineH)
      .text(line);
  });
}

let clipCounter = 0;

function drawItems(
  g: GSel,
  items: BlockLayoutItem[],
  ctx: DrawCtx,
  path: string[] = []
): void {
  const { palette, fillMode } = ctx;
  for (const it of items) {
    if (it.type === 'empty') {
      g.append('rect')
        .attr('x', it.x)
        .attr('y', it.y)
        .attr('width', it.w)
        .attr('height', it.h)
        .attr('rx', 7)
        .attr('fill', 'none')
        .attr('stroke', ctx.neutral)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', EDGE_DASH)
        .attr('opacity', 0.7);
      continue;
    }

    const node = it.node!;
    const itemPath = [...path, node.id];
    const color = colorOf(node, ctx);
    const stroke = color ?? ctx.neutral;

    // Every block is its own `.dgmo-block-cell` group (a FLAT sibling — children
    // are not nested in their container's group, so opacity dimming for the
    // editor↔diagram sync and hover spotlight never compounds). `data-block-path`
    // = the ancestor-id chain (subtree highlight), `data-tag-<key>` = the tag
    // value (legend hover), `data-line-number` = the source line (cursor sync).
    const cell = g
      .append('g')
      .attr('class', 'dgmo-block-cell')
      .attr('data-block-id', node.id)
      .attr('data-block-path', itemPath.join(' / '));
    if (it.lineNumber !== undefined)
      cell.attr('data-line-number', it.lineNumber);
    if (ctx.activeKey) {
      const v = ownValue(node.metadata, ctx.activeKey);
      if (v) cell.attr(`data-tag-${tagAttrKey(ctx.activeKey)}`, v);
    }

    if (it.type === 'collapsed') {
      const fill = color
        ? fillMode === 'solid'
          ? color
          : fillMode === 'outline'
            ? themeBaseBg(palette, ctx.isDark)
            : mix(color, palette.bg, 12)
        : palette.surface;
      cell
        .append('rect')
        .attr('x', it.x)
        .attr('y', it.y)
        .attr('width', it.w)
        .attr('height', it.h)
        .attr('rx', 10)
        .attr('fill', fill)
        .attr('stroke', stroke)
        .attr('stroke-width', NODE_STROKE_WIDTH);
      const fs = it.labelFs ?? 12.5;
      const lines = it.labelLines ?? [it.label ?? ''];
      const lineH = blockLineH(fs);
      setLabelLines(
        cell
          .append('text')
          .attr('x', it.x + it.w / 2)
          .attr('y', it.y + it.h / 2 + 4 - ((lines.length - 1) * lineH) / 2)
          .attr('text-anchor', 'middle')
          .attr('font-size', fs)
          .attr('font-weight', 'bold')
          .attr('fill', palette.text),
        lines,
        it.x + it.w / 2,
        lineH
      );
      // The collapse bar (conventions §3). In fill-solid mode the stroke
      // equals the fill, so the bar takes the label colour to stay visible.
      renderCollapseBar(cell, {
        x: it.x,
        y: it.y,
        width: it.w,
        height: it.h,
        rx: 10,
        fill: fillMode === 'solid' && color ? palette.text : stroke,
        clipId: `dgmo-block-clip-${clipCounter++}`,
        prefix: 'block',
      });
      bindToggle(cell, it, ctx, it.h);
      continue;
    }

    if (it.type === 'container') {
      const fill = color
        ? fillMode === 'solid'
          ? color
          : fillMode === 'outline'
            ? themeBaseBg(palette, ctx.isDark)
            : mix(color, palette.bg, 7)
        : palette.surface;
      cell
        .append('rect')
        .attr('x', it.x)
        .attr('y', it.y)
        .attr('width', it.w)
        .attr('height', it.h)
        .attr('rx', 10)
        .attr('fill', fill)
        .attr('stroke', stroke)
        .attr('stroke-width', NODE_STROKE_WIDTH);
      // An expanded container's header scales (subtly) with the box size and
      // fades as it grows — a soft section watermark on big regions, crisp on
      // small ones (the treemap leaf-label treatment, applied to headers).
      const headerFs = it.labelFs ?? blockHeaderFs(it.w, it.h);
      const headerLines = it.labelLines ?? [it.label ?? ''];
      const headerLineH = blockLineH(headerFs);
      const grow = (headerFs - 13) / (20 - 13); // 0 (small) → 1 (large)
      const headerOpacity = 0.92 - grow * 0.3; // 0.92 → 0.62
      const headerY = it.y + Math.round(headerFs * 0.7) + 7;
      setLabelLines(
        cell
          .append('text')
          .attr('x', it.x + it.w / 2)
          .attr('y', headerY)
          .attr('text-anchor', 'middle')
          .attr('font-size', headerFs)
          .attr('font-weight', 'bold')
          .attr('fill', palette.text)
          .attr('opacity', headerOpacity),
        headerLines,
        it.x + it.w / 2,
        headerLineH
      );
      const headerH = BLOCK_HEADER_H + (headerLines.length - 1) * headerLineH;
      if (bindToggle(cell, it, ctx, headerH)) {
        // An expanded container folds: its hover preview of the bar (#1741).
        renderCollapseBar(cell, {
          expanded: true,
          x: it.x,
          y: it.y,
          width: it.w,
          height: it.h,
          rx: 10,
          fill: fillMode === 'solid' && color ? palette.text : stroke,
          clipId: `dgmo-block-clip-${clipCounter++}`,
          prefix: 'block',
        });
      }
      // Children are flat siblings in `g` (drawn after → painted on top of the
      // container background), each carrying this container's id in their path.
      if (it.inner) drawItems(g, it.inner, ctx, itemPath);
      continue;
    }

    // leaf
    // Children inherit their container's tag color, so a full-saturation leaf
    // fill matches the solid container exactly and vanishes. In fill-solid mode
    // lighten the leaf a step toward bg so it reads as an inset card, with the
    // full-color stroke giving a crisp edge against the container.
    const fill = color
      ? fillMode === 'solid'
        ? mix(color, palette.bg, 80)
        : fillMode === 'outline'
          ? themeBaseBg(palette, ctx.isDark)
          : mix(color, palette.bg, 14)
      : palette.bg;
    cell.attr('data-leaf', 'true');
    cell
      .append('rect')
      .attr('x', it.x)
      .attr('y', it.y)
      .attr('width', it.w)
      .attr('height', it.h)
      .attr('rx', 8)
      .attr('fill', fill)
      .attr('stroke', stroke)
      .attr('stroke-width', 1.25);
    const fs = it.labelFs ?? 13;
    const lines = it.labelLines ?? [it.label ?? ''];
    const lineH = blockLineH(fs);
    if (it.noteLines && it.noteLines.length > 0) {
      drawNotes(cell, it, lines, fs, ctx);
      continue;
    }
    setLabelLines(
      cell
        .append('text')
        .attr('x', it.x + it.w / 2)
        .attr('y', it.y + it.h / 2 + 5 - ((lines.length - 1) * lineH) / 2)
        .attr('text-anchor', 'middle')
        .attr('font-size', fs)
        .attr('font-weight', 'bold')
        .attr('fill', palette.text),
      lines,
      it.x + it.w / 2,
      lineH
    );
  }
}

/**
 * A block with `- note` lines (#2841): the label at the top left, then one
 * bulleted note per line under it, a wrapped note's lines aligned past its
 * bullet.
 */
function drawNotes(
  cell: GSel,
  it: BlockLayoutItem,
  lines: readonly string[],
  fs: number,
  ctx: DrawCtx
): void {
  const { palette } = ctx;
  const lineH = blockLineH(fs);
  const x = it.x + NOTE_INSET;
  setLabelLines(
    cell
      .append('text')
      .attr('x', x)
      .attr('y', it.y + BLOCK_NOTE_TOP)
      .attr('text-anchor', 'start')
      .attr('font-size', fs)
      .attr('font-weight', 'bold')
      .attr('fill', palette.text),
    lines,
    x,
    lineH
  );
  const noteFs = it.noteFs ?? 12;
  const noteH = blockLineH(noteFs);
  let y = it.y + BLOCK_NOTE_TOP + (lines.length - 1) * lineH + BLOCK_NOTE_LEAD;
  const notes = cell.append('g').attr('class', 'block-notes');
  for (const noteLines of it.noteLines ?? []) {
    y += noteH;
    notes
      .append('text')
      .attr('x', x)
      .attr('y', y)
      .attr('font-size', noteFs)
      .attr('fill', palette.textMuted)
      .text('•');
    const text = notes
      .append('text')
      .attr('x', x + NOTE_BULLET_W)
      .attr('y', y)
      .attr('font-size', noteFs)
      .attr('fill', palette.text);
    setLabelLines(text, noteLines, x + NOTE_BULLET_W, noteH);
    y += (noteLines.length - 1) * noteH;
  }
}

function bindToggle(
  cell: GSel,
  it: BlockLayoutItem,
  ctx: DrawCtx,
  hitH: number
): boolean {
  if (!it.node || it.lineNumber === undefined) return false;
  const id = it.node.id;
  const ln = it.lineNumber;
  // Toggle markup in every render mode — hosts (Obsidian, docs sites) bind by
  // these attributes. No tabindex: the preview selection reaches the cell by
  // its data-line-number (#1434).
  cell
    .attr('data-group-toggle', id)
    .attr('role', 'button')
    .attr('aria-expanded', String(it.type !== 'collapsed'))
    .attr('aria-label', it.label ?? id);
  if (!ctx.onToggle) return true;
  cell
    .append('rect')
    .attr('x', it.x)
    .attr('y', it.y)
    .attr('width', it.w)
    .attr('height', hitH)
    .attr('rx', 10)
    .attr('fill', 'transparent')
    .style('cursor', 'pointer')
    .on('click', () => ctx.onToggle!(id, ln));
  return true;
}

// ============================================================
// Collapsed set + legend
// ============================================================

/** The ids of containers authored with the `collapsed` flag — the app seeds its
 *  live collapsed set from this so authored folds are the initial state yet stay
 *  user-toggleable. */
export function authoredCollapsedIds(parsed: ParsedBlock): Set<string> {
  const into = new Set<string>();
  collectCollapsed(parsed, into);
  return into;
}

function collectCollapsed(parsed: ParsedBlock, into: Set<string>): void {
  const walk = (grid: ParsedBlock['top']): void => {
    for (const row of grid.rows)
      for (const c of row)
        if (isBlockNode(c)) {
          if (c.collapsed && c.grid) into.add(c.id);
          if (c.grid) walk(c.grid);
        }
  };
  walk(parsed.top);
}

interface BlockLegend {
  groups: LegendGroupData[];
  activeGroup: string | null;
}

/** The tag group that colours the cells: `active-tag` (§1.3), else the first
 *  declared group; `active-tag none` or an unmatched name ⇒ none. */
function blockActiveGroup(
  parsed: ParsedBlock
): ParsedBlock['tagGroups'][number] | null {
  const name = resolveActiveTagGroup(
    parsed.tagGroups,
    parsed.options.activeTag
  );
  if (!name) return null;
  const key = tagAttrKey(name);
  return parsed.tagGroups.find((g) => tagAttrKey(g.name) === key) ?? null;
}

/** One legend group from the active tag group, listing only the values
 *  actually used in the diagram — the shared tag-group framework. */
function buildBlockLegend(parsed: ParsedBlock): BlockLegend | null {
  const tg = blockActiveGroup(parsed);
  if (!tg) return null;
  const key = tagAttrKey(tg.name);
  const used = new Set<string>();
  const walk = (grid: ParsedBlock['top']): void => {
    for (const row of grid.rows)
      for (const c of row)
        if (isBlockNode(c)) {
          const v = ownValue(c.metadata, key);
          if (v) used.add(v.toLowerCase());
          if (c.grid) walk(c.grid);
        }
  };
  walk(parsed.top);
  const entries = tg.entries
    .filter((e) => used.has(e.value.toLowerCase()))
    .map((e) => ({ value: e.value, color: e.color }));
  if (entries.length === 0) return null;
  return { groups: [{ name: tg.name, entries }], activeGroup: tg.name };
}
