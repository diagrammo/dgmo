// ============================================================
// Mindmap SVG Renderer
// ============================================================

import { tagAttrKey } from '../utils/tag-groups';
import {
  fillModeFromOptions,
  legendSuppressed,
  legendInlineRequested,
} from '../utils/parsing';
import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import {
  runInExportContainer,
  extractExportSvg,
} from '../utils/export-container';
import type { PaletteColors } from '../palettes';
import {
  contrastText,
  getSeriesColors,
  mix,
  shapeFill,
  themeBaseBg,
} from '../palettes/color-utils';
import type { MindmapNode, ParsedMindmap } from './types';
import type { MindmapLayoutResult } from './types';
import { parseMindmap, resolveMindmapHighlight } from './parser';
import { storyGround } from '../utils/emphasis';
import {
  BARE_LEAF_MID_EM,
  CHILD_LABEL_ZONE_HEIGHT,
  VERTICAL_LEAF_DOT_PAD,
  layoutMindmap,
  MARGIN as LAYOUT_MARGIN,
} from './layout';
import { computeNodeText, labelPlainText } from './text-wrap';
import { renderInlineSpans, renderInlineText } from '../utils/inline-markdown';
import { preprocessDescriptionLine } from '../utils/description-helpers';
import { renderIntegratedLegend } from '../utils/legend-integration';
import type {
  ControlsGroupToggle,
  LegendCallbacks,
  LegendConfig,
  LegendGroupData,
} from '../utils/legend-types';
import { CATEGORICAL_COLOR_ORDER, resolveColor } from '../colors';
import { LEGEND_GROUP_GAP } from '../utils/legend-constants';
import {
  getMaxLegendReservedHeight,
  getLegendExtent,
} from '../utils/legend-layout';
import { layoutInlineHeader } from '../utils/inline-header';
import { growChartFrame } from '../utils/chart-frame';
import {
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
  FRAME_BODY_TOP,
} from '../utils/title-constants';
import { ScaleContext } from '../utils/scaling';
import { renderCollapseBar } from '../utils/card';
import { FULL_TEXT_ATTR, fullNodeText, isCutShort } from '../utils/full-text';

// ============================================================
// Constants
// ============================================================

const DIAGRAM_PADDING = 20;
const TITLE_HEIGHT = 30;
/**
 * The band an exported title adds above the diagram (#1838). The layout's own
 * top MARGIN already carries the first node to the shared band, so a title
 * adds nothing. The fixed preview strip keeps TITLE_HEIGHT.
 */
export const EMBEDDED_TITLE_BAND =
  FRAME_BODY_TOP - DIAGRAM_PADDING - LAYOUT_MARGIN;
const LABEL_LINE_HEIGHT = 18;
const DESC_LINE_HEIGHT = 14;
const ROOT_STROKE_WIDTH = 2.5;
import {
  NODE_STROKE_WIDTH,
  EDGE_STROKE_WIDTH,
  HEADER_HEIGHT,
} from '../utils/visual-conventions'; // shared (Story 111.1)

/** Corner radius of a pill; a tall card keeps this, not a half-height arc. */
const PILL_MAX_RADIUS = 16;
/** Dot drawn at a leaf's parent-facing edge, two-sided layout (#2100). */
const LEAF_DOT_RADIUS = 3.5;
const LEAF_TEXT_INSET = 9;
/** Edge widths: root to branch, and every deeper edge. */
const BRANCH_EDGE_WIDTH = 2.5;
const EDGE_OPACITY = 0.7;

function pillRadius(height: number): number {
  return Math.min(height / 2, PILL_MAX_RADIUS);
}

/**
 * One hue per top-level branch, inherited by its whole subtree (#2100):
 * the palette's series rotation in source order, restarting nowhere, so
 * neighbouring trees of a forest differ too.
 */
function branchHues(
  layout: MindmapLayoutResult,
  palette: PaletteColors
): { parent: Map<string, string>; hue: Map<string, string> } {
  const parent = new Map<string, string>();
  for (const e of layout.edges) {
    if (e.sourceId !== e.targetId) parent.set(e.targetId, e.sourceId);
  }
  const series = getSeriesColors(palette);
  const hue = new Map<string, string>();
  // Source order, not layout order: the two-sided split puts right-side
  // branches first, and a collapse can move a branch between sides, so
  // walking layout.nodes changed branch colours on a fold (#2544).
  const branches = layout.nodes
    .filter((n) => n.depth === 1)
    .sort((a, b) => a.lineNumber - b.lineNumber);
  branches.forEach((n, i) => hue.set(n.id, series[i % series.length]!));
  for (const n of layout.nodes) {
    if (n.depth < 2) continue;
    let up = parent.get(n.id);
    while (up !== undefined && !hue.has(up)) up = parent.get(up);
    if (up !== undefined) hue.set(n.id, hue.get(up)!);
  }
  return { parent, hue };
}

/** Depth color sequence — ROYGBIV-ish from the palette's named colors */
const DEPTH_COLOR_KEYS = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'teal',
  'cyan',
];

/**
 * A node's hue under `color-by-depth`. Exported for the app's canvas, which
 * draws a folded node's hidden children as dots in their own colours (#2646).
 */
export function depthColor(depth: number, palette: PaletteColors): string {
  const key = DEPTH_COLOR_KEYS[depth] as
    | keyof typeof palette.colors
    | undefined;
  if (key && key in palette.colors) {
    return palette.colors[key];
  }
  return palette.colors.gray;
}

/** A legend entry's opacity while its colour has no name, as the whiteboard's. */
const LEGEND_FAINT_OPACITY = 0.4;
/** The group a map with no `tag` block shows its colours under (the whiteboard's). */
const LEGEND_DEFAULT_GROUP = 'Meaning';

/**
 * The hues the map's colour words draw that no entry of the active `tag`
 * group names (#2579), each once: `CATEGORICAL_COLOR_ORDER` first, then in
 * order of first use. The legend shows them faint and unnamed, as the
 * whiteboard's does, so the canvas can name them. A map with `tag` groups but
 * none active, and depth colours, which draw no colour word, have none.
 */
function unnamedColors(
  parsed: ParsedMindmap,
  palette: PaletteColors,
  activeGroup: string | null
): string[] {
  const group =
    activeGroup === null
      ? undefined
      : parsed.tagGroups.find(
          (g) => tagAttrKey(g.name) === tagAttrKey(activeGroup)
        );
  if (parsed.tagGroups.length > 0 && !group) return [];
  const named = new Set(group?.entries.map((e) => e.color) ?? []);
  const words: string[] = [];
  const walk = (n: MindmapNode): void => {
    const word = n.metadata['color'];
    if (word) words.push(word.toLowerCase());
    n.children.forEach(walk);
  };
  parsed.roots.forEach(walk);
  const order: readonly string[] = CATEGORICAL_COLOR_ORDER;
  const rank = (w: string): number => {
    const i = order.indexOf(w);
    return i === -1 ? order.length : i;
  };
  const hues: string[] = [];
  for (const word of [...new Set(words)].sort((a, b) => rank(a) - rank(b))) {
    const hex = resolveColor(word, palette);
    if (hex && !named.has(hex) && !hues.includes(hex)) hues.push(hex);
  }
  return hues;
}

// ============================================================
// Main renderer
// ============================================================

/** A layout variant the renderer may pick for the canvas (#2565). */
interface MindmapShape {
  widthFactor: number;
  vertical: boolean;
}
/** Tried in this order: the fixed widths first, slots before no slots. */
const MINDMAP_SHAPES: readonly MindmapShape[] = [true, false].flatMap(
  (vertical) =>
    [1, 1.5, 2, 2.5, 3, 0.8, 0.6].map((widthFactor) => ({
      widthFactor,
      vertical,
    }))
);
/** Branches above and below the root stay while they keep this share of the best scale. */
const SLOT_FIT_TOLERANCE = 0.9;
/** Wider nodes must buy at least this much scale to be chosen. */
const WIDTH_FIT_TOLERANCE = 0.98;

/**
 * Where the drawn map starts across the canvas (#2652, owner's pick 1): its
 * one root on the canvas's middle, since a mindmap is read from the root.
 * A map wider on one side slides back only as far as it must to stay on the
 * canvas, so a map that fills the canvas is centred as a box. A map with
 * several roots is centred as a box.
 */
export function centreOnRoot(
  layout: MindmapLayoutResult,
  scale: number,
  canvasWidth: number
): number {
  const drawn = layout.width * scale;
  const room = Math.max(0, canvasWidth - drawn);
  const roots = layout.nodes.filter((n) => n.depth === 0);
  if (roots.length !== 1) return room / 2;
  const root = roots[0]!;
  const want = canvasWidth / 2 - (root.x + root.width / 2) * scale;
  return Math.min(room, Math.max(0, want));
}

export function renderMindmap(
  container: HTMLDivElement,
  parsed: ParsedMindmap,
  layout: MindmapLayoutResult,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: { width?: number; height?: number },
  onToggleNode?: (nodeId: string) => void,
  hideDescriptions?: boolean,
  activeTagGroup?: string | null,
  options?: {
    colorByDepth?: boolean;
    onToggleColorByDepth?: (active: boolean) => void;
    onToggleDescriptions?: (active: boolean) => void;
    controlsExpanded?: boolean;
    onToggleControlsExpand?: () => void;
    exportMode?: boolean;
    /** When 'app', controls (Descriptions / Depth Colors) are hosted by the app
     *  overlay strip — inline gear suppressed, controls row + anchor reserved. */
    controlsHost?: 'app' | 'inline';
    /** What each legend entry shows in place of its value while the app's
     *  name fields are open, so the legend is laid out around the drafts
     *  (diagrammo#2629). `value` is `''` for an unnamed colour; `color` is
     *  the entry's drawn colour. `undefined` keeps the value. */
    legendLabel?: (entry: {
      readonly value: string;
      readonly color: string;
    }) => string | undefined;
    /** What the active group's pill shows in place of its name while its
     *  name field is open (diagrammo#2629). `undefined` keeps the name. */
    legendGroupLabel?: (name: string) => string | undefined;
  }
): void {
  const isExport = !!exportDims;
  const containerWidth =
    exportDims?.width ?? (container.getBoundingClientRect().width || 800);
  const containerHeight =
    exportDims?.height ?? (container.getBoundingClientRect().height || 600);

  // Clear existing content
  d3Selection.select(container).selectAll('*').remove();

  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', containerWidth)
    .attr('height', containerHeight)
    .attr('viewBox', `0 0 ${containerWidth} ${containerHeight}`)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .style('font-family', FONT_FAMILY);

  const appHosted = options?.controlsHost === 'app';
  // App-hosted: Descriptions / Depth Colors move to the app overlay, so a
  // controls-only legend (no tag groups) has nothing left to render.
  const hasControls =
    !!options?.onToggleColorByDepth || !!options?.onToggleDescriptions;
  // The legend's active group: the one the nodes are coloured by.
  const tagActive = options?.colorByDepth
    ? null
    : activeTagGroup !== undefined
      ? activeTagGroup
      : (parsed.options['active-tag'] ?? null);
  // Colour words no `tag` entry names join the legend faint (#2579). With no
  // `tag` block they stand under `Meaning`, two or more or nothing, as on the
  // whiteboard; with one, beside the active group's values.
  const unnamed = options?.colorByDepth
    ? []
    : unnamedColors(parsed, palette, tagActive);
  const unnamedOnly = parsed.tagGroups.length === 0 && unnamed.length >= 2;
  const unnamedEntries = unnamed.map((color) => ({ value: '', color }));
  const labelled = <E extends { value: string; color: string }>(
    e: E
  ): E & { label?: string } => {
    const label = options?.legendLabel?.(e);
    return label === undefined ? e : { ...e, label };
  };
  const rawLegendSource: LegendGroupData[] = unnamedOnly
    ? [{ name: LEGEND_DEFAULT_GROUP, entries: unnamedEntries }]
    : parsed.tagGroups.map((tg) => ({
        name: tg.name,
        ...(tg.alias !== undefined && { alias: tg.alias }),
        entries: [
          ...tg.entries.map((e) => ({ value: e.value, color: e.color })),
          ...(tagActive !== null &&
          tagAttrKey(tg.name) === tagAttrKey(tagActive)
            ? unnamedEntries
            : []),
        ],
      }));
  const legendSource: LegendGroupData[] =
    options?.legendLabel || options?.legendGroupLabel
      ? rawLegendSource.map((g) => {
          const label = options.legendGroupLabel?.(g.name);
          return {
            ...g,
            ...(label !== undefined && { label }),
            entries: options.legendLabel ? g.entries.map(labelled) : g.entries,
          };
        })
      : rawLegendSource;
  const legendActive = unnamedOnly ? LEGEND_DEFAULT_GROUP : tagActive;
  const hasLegend =
    (parsed.tagGroups.length > 0 ||
      unnamedOnly ||
      (hasControls && !appHosted)) &&
    !legendSuppressed(parsed.options);
  const fixedLegend = !isExport && hasLegend;
  const legendReserve = fixedLegend
    ? getMaxLegendReservedHeight(
        {
          groups: legendSource,
          position: { placement: 'top-center', titleRelation: 'below-title' },
          mode: 'preview',
        },
        containerWidth
      ) + LEGEND_GROUP_GAP
    : 0;
  const showTitle = !!parsed.title && parsed.options['no-title'] !== 'on';
  const fixedTitle = !isExport && showTitle;
  const titleReserve = fixedTitle ? TITLE_HEIGHT : 0;

  // §1.9 `legend-inline` (decision #50): try a one-line header (title left,
  // legend flushed right). Falls back to the stacked band when it can't fit.
  // The legend only renders in the fixed (preview) path, so the inline probe is
  // gated on `fixedLegend` — export stays stacked/centered and byte-identical.
  const inlineRequested = legendInlineRequested(parsed.options);
  const legendExtent =
    inlineRequested && fixedLegend
      ? getLegendExtent(
          {
            groups: legendSource,
            position: {
              placement: 'top-center',
              titleRelation: 'inline-with-title',
            },
            mode: isExport ? 'export' : 'preview',
          },
          {
            activeGroup: unnamedOnly ? legendActive : (activeTagGroup ?? null),
          },
          containerWidth
        )
      : { width: 0, height: 0 };
  const header = layoutInlineHeader({
    requested: inlineRequested,
    title: parsed.title ?? '',
    hasLegend: fixedLegend,
    legendWidth: legendExtent.width,
    legendHeight: legendExtent.height,
    containerWidth,
    titleBandHeight: titleReserve,
    legendReserve,
    titleBaselineY: TITLE_Y,
    titleFontSize: TITLE_FONT_SIZE,
  });

  const availWidth = containerWidth;
  const availHeight =
    containerHeight -
    DIAGRAM_PADDING * 2 -
    (header.inline ? 0 : legendReserve) -
    titleReserve;

  const hiddenCounts = new Map<string, number>();
  for (const n of layout.nodes) {
    if (n.hiddenCount != null && n.hiddenCount > 0) {
      hiddenCounts.set(n.id, n.hiddenCount);
    }
  }
  let shape: MindmapShape = { widthFactor: 1, vertical: true };
  const relayout = (c: ScaleContext): MindmapLayoutResult =>
    layoutMindmap(parsed, palette, {
      interactive: !isExport,
      ...(hiddenCounts.size > 0 && { hiddenCounts }),
      activeTagGroup: activeTagGroup ?? null,
      ...(hideDescriptions !== undefined && { hideDescriptions }),
      ctx: c,
      ...shape,
    });

  // A map that does not fit as laid out is reshaped for this canvas before
  // anything shrinks (#2565). Wider nodes wrap less and make the map shorter,
  // which a wide pane has room for; narrower nodes do the reverse for a tall
  // one. Export sizes its own canvas.
  const radialMap = parsed.options['radial'] === 'on';
  const overflows =
    !isExport && (layout.width > availWidth || layout.height > availHeight);
  let renderLayout = layout;
  let ctx = ScaleContext.identity();
  if (overflows && !radialMap) {
    // A canvas shorter than the title and legend leaves no room at all;
    // a floor keeps the comparison meaningful there.
    const roomW = Math.max(1, availWidth);
    const roomH = Math.max(1, availHeight);
    const fit = (l: MindmapLayoutResult): number =>
      Math.min(1, roomW / l.width, roomH / l.height);
    const tried = MINDMAP_SHAPES.map((candidate) => {
      shape = candidate;
      const l = relayout(ScaleContext.identity());
      return { candidate, layout: l, fit: fit(l) };
    });
    const bestFit = Math.max(...tried.map((t) => t.fit));
    // Branches above and below the root are kept unless they cost real
    // scale; among near-equals the first tried wins, the least change.
    const near = (pool: typeof tried, tolerance: number) =>
      pool.find((t) => t.fit >= bestFit * tolerance);
    const chosen =
      near(
        tried.filter((t) => t.candidate.vertical),
        SLOT_FIT_TOLERANCE
      ) ?? near(tried, WIDTH_FIT_TOLERANCE)!;
    shape = chosen.candidate;
    renderLayout = chosen.layout;
    // What still overflows is scaled as one piece below. The two-sided map
    // is never re-laid-out at a smaller scale: that narrows the boxes while
    // the text keeps its size, so every label wraps more and the map grows
    // taller with each pass — the narrow column this replaces.
  } else if (overflows) {
    // Radial: fit to BOTH axes so a tall map shrinks to a short canvas.
    ctx = ScaleContext.fromBox(
      availWidth,
      layout.width,
      availHeight,
      layout.height
    );
    renderLayout = relayout(ctx);
    // Scaling is non-linear, so one pass can still overflow. Re-measure the
    // laid-out result and tighten until it fits both axes or hits the floor.
    for (let i = 0; i < 3 && !ctx.isBelowFloor; i++) {
      const refit = Math.min(
        availWidth / renderLayout.width,
        availHeight / renderLayout.height
      );
      if (refit >= 0.999) break; // already fits
      ctx = ScaleContext.fromFactor(ctx.factor * refit);
      renderLayout = relayout(ctx);
    }
  }

  // A reshaped or re-laid-out map can still exceed the canvas. Apply a final
  // uniform scale as a hard guarantee
  // that the diagram always fits within the canvas (no overflow), regardless
  // of how small the canvas is. Export sizes its own canvas, so this is a no-op
  // there (fitScale === 1).
  const fitScale = isExport
    ? 1
    : Math.min(
        1,
        renderLayout.width > 0 ? availWidth / renderLayout.width : 1,
        renderLayout.height > 0 ? availHeight / renderLayout.height : 1
      );
  const scaledHeight = renderLayout.height * fitScale;

  // An export is trimmed to its drawing, so only the screen centres the root.
  const offsetX = isExport
    ? Math.max(0, (availWidth - renderLayout.width * fitScale) / 2)
    : centreOnRoot(renderLayout, fitScale, availWidth);
  const offsetY =
    DIAGRAM_PADDING +
    (header.inline ? 0 : legendReserve) +
    titleReserve +
    Math.max(0, (availHeight - scaledHeight) / 2);

  const mainG = svg
    .append('g')
    .attr(
      'transform',
      `translate(${offsetX}, ${offsetY})${fitScale < 1 ? ` scale(${fitScale})` : ''}`
    );

  // The two-sided map is never re-laid-out smaller, so its floor is read
  // off the uniform scale it ends up drawn at.
  if (ctx.isBelowFloor || ScaleContext.fromFactor(fitScale).isBelowFloor) {
    svg.attr('width', '100%');
  }

  // Title — fixed at top in app mode (above legend), inside scaled group in export
  if (showTitle) {
    const titleParent = fixedTitle ? svg : mainG;
    const titleX = fixedTitle ? header.titleX : renderLayout.width / 2;
    const titleY = fixedTitle ? TITLE_Y : (TITLE_Y - offsetY) / fitScale; // mainG is translated by offsetY
    const titleText = titleParent
      .append('text')
      .attr('x', titleX)
      .attr('y', titleY)
      .attr('text-anchor', fixedTitle ? header.titleAnchor : 'middle')
      .attr('font-size', TITLE_FONT_SIZE)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .attr('fill', palette.text)
      .attr('class', 'chart-title')
      .text(parsed.title);

    if (parsed.titleLineNumber) {
      titleText.attr('data-line-number', parsed.titleLineNumber);
    }
    if (onClickItem && parsed.titleLineNumber) {
      titleText
        .style('cursor', 'pointer')
        .on('click', () => onClickItem(parsed.titleLineNumber!));
    }
  }

  // Legend — fixed below title, outside scaled group, in interactive mode
  if (fixedLegend) {
    const legendG = svg
      .append('g')
      .attr('class', 'mindmap-legend-fixed')
      .attr(
        'transform',
        header.inline
          ? `translate(${header.legendX}, ${header.legendY})`
          : `translate(0, ${DIAGRAM_PADDING + titleReserve})`
      );

    // Collect used tag values from all nodes to filter legend entries
    const usedValues = new Map<string, Set<string>>(); // groupName → set of used values
    for (const node of renderLayout.nodes) {
      for (const tg of parsed.tagGroups) {
        const key = tagAttrKey(tg.name);
        const val = node.metadata[key];
        if (val) {
          if (!usedValues.has(key)) usedValues.set(key, new Set());
          usedValues.get(key)!.add(val.toLowerCase());
        }
      }
    }

    // Build controls toggles
    const toggles: ControlsGroupToggle[] = [];
    if (options?.onToggleDescriptions) {
      toggles.push({
        id: 'descriptions',
        type: 'toggle' as const,
        label: 'Descriptions',
        active: !hideDescriptions,
        onToggle: (active) => options.onToggleDescriptions!(active),
      });
    }
    if (options?.onToggleColorByDepth) {
      toggles.push({
        id: 'depth-colors',
        type: 'toggle' as const,
        label: 'Depth Colors',
        active: options.colorByDepth ?? false,
        onToggle: options.onToggleColorByDepth,
      });
    }
    const controlsToggles: LegendConfig['controlsGroup'] =
      toggles.length > 0 ? { toggles } : undefined;

    const legendConfig: LegendConfig = {
      groups: legendSource.map((g) => {
        const used = usedValues.get(tagAttrKey(g.name));
        return {
          ...g,
          // An unnamed colour ('') is drawn by a colour word, so it is in use.
          entries: g.entries.filter(
            (e) => e.value === '' || used?.has(e.value.toLowerCase())
          ),
        };
      }),
      position: {
        placement: 'top-center',
        titleRelation: header.inline ? 'inline-with-title' : 'below-title',
      },
      mode: options?.exportMode ? 'export' : 'preview',
      ...(controlsToggles !== undefined && { controlsGroup: controlsToggles }),
      ...(options?.controlsHost !== undefined && {
        controlsHost: options.controlsHost,
      }),
    };
    const legendPalette = {
      text: palette.text,
      textMuted: palette.textMuted,
      bg: palette.bg,
      surface: palette.surface,
      primary: palette.primary,
    };
    const legendCallbacks: LegendCallbacks = {
      ...(options?.onToggleControlsExpand !== undefined && {
        onControlsExpand: options.onToggleControlsExpand,
      }),
      onControlsToggle: (id, active) => {
        if (id === 'depth-colors' && options?.onToggleColorByDepth) {
          options.onToggleColorByDepth(active);
        }
        if (id === 'descriptions' && options?.onToggleDescriptions) {
          options.onToggleDescriptions(active);
        }
      },
    };
    renderIntegratedLegend(legendG, {
      frame: parsed.frame,
      ...legendConfig,
      palette: legendPalette,
      isDark,
      width: containerWidth,
      activeGroup: legendActive,
      hiddenAttributes: new Set(),
      ...(options?.controlsExpanded !== undefined && {
        controlsExpanded: options.controlsExpanded,
      }),
      callbacks: legendCallbacks,
    });
    // Faint until named, as the whiteboard's: the whole legend when no colour
    // has a name yet, else each unnamed entry.
    if (unnamedOnly) legendG.attr('opacity', LEGEND_FAINT_OPACITY);
    else {
      legendG
        .selectAll('[data-legend-entry=""]')
        .attr('opacity', LEGEND_FAINT_OPACITY);
    }
  }

  // Story view (#2041): a `highlight` recedes everything not lit to the ground.
  const story = resolveMindmapHighlight(parsed);
  const ground = story.paths.active ? storyGround(palette, isDark) : null;

  // Branch hues and node shapes (#2100). Two-sided: branches are tinted
  // pills, deeper inner nodes pale pills, leaves plain text with a dot.
  // Radial: branches are solid pills, every deeper node a pale pill.
  const radial = parsed.options['radial'] === 'on';
  const { parent: parentOf, hue: branchHue } = branchHues(
    renderLayout,
    palette
  );
  const nodeById = new Map(renderLayout.nodes.map((n) => [n.id, n]));
  const base = themeBaseBg(palette, isDark);
  const fillMode = fillModeFromOptions(parsed.options);
  const hueOf = (n: (typeof renderLayout.nodes)[number]): string =>
    options?.colorByDepth
      ? depthColor(n.depth, palette)
      : (n.color ?? branchHue.get(n.id) ?? palette.primary);

  // Render edges (background layer)
  for (const edge of renderLayout.edges) {
    const edgeReceded =
      ground !== null &&
      !story.litEdges.has(`${edge.sourceId}>${edge.targetId}`);
    const child = nodeById.get(edge.targetId);
    const parent = nodeById.get(edge.sourceId);
    const edgeHue =
      child && !options?.colorByDepth
        ? (branchHue.get(child.id) ?? palette.textMuted)
        : palette.textMuted;
    const edgeEl = mainG.append('path');
    // Endpoints as source line numbers — the key a node already carries
    // (`data-line-number`), so the app can match edges across a collapse
    // re-render and animate them (#2604).
    if (parent) edgeEl.attr('data-from', parent.lineNumber);
    if (child) edgeEl.attr('data-to', child.lineNumber);
    edgeEl
      .attr('class', 'mindmap-edge')
      .attr('d', edge.path)
      .attr('fill', 'none')
      .attr('stroke', edgeReceded ? ground.groundStroke : edgeHue)
      .attr(
        'stroke-width',
        child?.depth === 1 ? BRANCH_EDGE_WIDTH : EDGE_STROKE_WIDTH
      )
      .attr('stroke-linecap', 'round')
      .attr('stroke-opacity', EDGE_OPACITY);
  }

  // Render nodes (foreground layer)
  for (const node of renderLayout.nodes) {
    const isRoot = node.depth === 0;
    const isLeaf = !radial && node.depth >= 2 && !node.hasChildren;
    const hue = hueOf(node);
    const receded = ground !== null && !story.litIds.has(node.id);
    let fill: string;
    let stroke: string;
    let strokeW = NODE_STROKE_WIDTH;
    if (isRoot) {
      // A dark pill — the text colour, so it inverts with the theme.
      fill = node.color ?? palette.text;
      stroke = fill;
      strokeW = ROOT_STROKE_WIDTH;
    } else if (node.depth === 1) {
      fill = radial ? hue : shapeFill(palette, hue, isDark, { mode: fillMode });
      stroke = hue;
    } else {
      fill = mix(hue, base, 12);
      stroke = mix(hue, base, 60);
      strokeW = 1;
    }
    if (receded) {
      fill = ground.groundFill;
      stroke = ground.groundStroke;
    }
    const onFillText = receded
      ? ground.groundText
      : isLeaf
        ? palette.text
        : contrastText(fill, palette.textOnFillLight, palette.textOnFillDark);
    const rx = pillRadius(node.height);
    // A leaf reads away from its parent: dot on the near edge, text beyond.
    const parentNode = nodeById.get(parentOf.get(node.id) ?? '');
    const leafOnLeft =
      isLeaf &&
      parentNode !== undefined &&
      parentNode.x + parentNode.width / 2 > node.x + node.width / 2;
    // A leaf of a branch above or below the root stands over or under its
    // parent instead of beside it (#2565): dot on the facing edge, text
    // centred beyond it.
    const stacked =
      isLeaf &&
      parentNode !== undefined &&
      node.x < parentNode.x + parentNode.width &&
      parentNode.x < node.x + node.width;
    const leafAbove = stacked && node.y + node.height <= parentNode.y;
    const leafBelow = stacked && node.y >= parentNode.y + parentNode.height;
    const leafVertical = leafAbove || leafBelow;
    // Text of a leaf below starts under its dot.
    const leafTop = node.y + (leafBelow ? VERTICAL_LEAF_DOT_PAD : 0);

    const nodeG = mainG
      .append('g')
      .attr('class', 'mindmap-node')
      .attr('data-line-number', node.lineNumber);

    // Expose active tag group value for legend-entry hover dimming
    if (activeTagGroup) {
      const tagKey = tagAttrKey(activeTagGroup);
      const metaValue = node.metadata[tagKey];
      if (metaValue) {
        nodeG.attr(`data-tag-${tagAttrKey(tagKey)}`, metaValue.toLowerCase());
      }
    }

    // Add collapse toggle attributes for nodes with children
    if (node.hasChildren) {
      nodeG
        .attr('data-node-toggle', node.id)
        .attr('role', 'button')
        .attr(
          'aria-expanded',
          node.hiddenCount != null && node.hiddenCount > 0 ? 'false' : 'true'
        )
        .attr('aria-label', labelPlainText(node.label));
    }

    // Node pill — a leaf keeps an unpainted one as its hit area.
    nodeG
      .append('rect')
      .attr('x', node.x)
      .attr('y', node.y)
      .attr('width', node.width)
      .attr('height', node.height)
      .attr('rx', rx)
      .attr('ry', rx)
      .attr('fill', isLeaf ? 'transparent' : fill)
      .attr('stroke', isLeaf ? 'none' : stroke)
      .attr('stroke-width', isLeaf ? 0 : strokeW);

    // Determine if description is visible (needed for label centering)
    const collapsed = node.hiddenCount != null && node.hiddenCount > 0;
    const showDesc = !hideDescriptions && !!node.description && !collapsed;

    // Compute wrapped text layout (same logic as layout.ts for sizing agreement)
    const textLayout = computeNodeText(
      node.label,
      node.description,
      node.depth,
      node.width,
      !!hideDescriptions || collapsed
    );
    const {
      labelLines,
      labelText,
      labelRuns,
      labelFontSize: fontSize,
      descLines,
      descFontSize,
    } = textLayout;

    // Label zone height
    const labelLineCount = labelLines.length;
    const labelZoneH =
      labelLineCount <= 1 && !isLeaf
        ? !radial && node.depth >= 2
          ? CHILD_LABEL_ZONE_HEIGHT
          : HEADER_HEIGHT
        : LABEL_LINE_HEIGHT * labelLineCount;
    const labelZoneHeight = showDesc ? labelZoneH : node.height;

    if (isLeaf) {
      nodeG
        .append('circle')
        .attr('class', 'mindmap-leaf-dot')
        .attr(
          'cx',
          leafVertical
            ? node.x + node.width / 2
            : leafOnLeft
              ? node.x + node.width
              : node.x
        )
        .attr(
          'cy',
          leafAbove
            ? node.y + node.height - LEAF_DOT_RADIUS
            : leafBelow
              ? node.y + LEAF_DOT_RADIUS
              : node.y + fontSize * BARE_LEAF_MID_EM
        )
        .attr('r', LEAF_DOT_RADIUS)
        .attr('fill', receded ? ground.groundStroke : hue);
    }

    // Label text — vertically centered in the label zone
    const centerX =
      !isLeaf || leafVertical
        ? node.x + node.width / 2
        : leafOnLeft
          ? node.x + node.width - LEAF_TEXT_INSET
          : node.x + LEAF_TEXT_INSET;
    const textAnchor =
      !isLeaf || leafVertical ? 'middle' : leafOnLeft ? 'end' : 'start';
    const fontWeight = isRoot ? 'bold' : node.depth === 1 ? '600' : 'normal';
    if (labelLineCount <= 1) {
      // Single line — simple centering
      // A bare leaf's ink starts on its top edge; a card centres its label.
      const labelY = isLeaf
        ? leafTop + fontSize
        : node.y + labelZoneHeight / 2 + fontSize * 0.35;
      const textEl = nodeG
        .append('text')
        .attr('x', centerX)
        .attr('y', labelY)
        .attr('text-anchor', textAnchor)
        .attr('font-size', fontSize)
        .attr('font-weight', fontWeight)
        .attr('fill', onFillText);
      // labelLineCount <= 1 implies exactly one line (and one run list) here.
      if (labelRuns)
        renderInlineSpans(textEl, labelRuns[0]!, palette, fontSize);
      else textEl.text(labelLines[0]!);
    } else {
      // Multi-line — use tspan elements
      // Visual text block spans from first baseline to last baseline:
      //   blockH = (lineCount - 1) * lineHeight
      // Center that block in the zone, then offset each baseline by fontSize * 0.35
      const blockH = LABEL_LINE_HEIGHT * (labelLineCount - 1);
      const firstBaselineY = isLeaf
        ? leafTop + fontSize
        : node.y + labelZoneHeight / 2 - blockH / 2 + fontSize * 0.35;
      const textEl = nodeG
        .append('text')
        .attr('x', centerX)
        .attr('text-anchor', textAnchor)
        .attr('font-size', fontSize)
        .attr('font-weight', fontWeight)
        .attr('fill', onFillText);

      for (let i = 0; i < labelLines.length; i++) {
        const lineEl = textEl
          .append('tspan')
          .attr('x', centerX)
          .attr('y', firstBaselineY + i * LABEL_LINE_HEIGHT);
        // In-bounds by loop guard: labelRuns holds one run list a line.
        if (labelRuns)
          renderInlineSpans(lineEl, labelRuns[i]!, palette, fontSize);
        else lineEl.text(labelLines[i]!);
      }
    }

    // Hover tooltip for truncated/wrapped labels — on the <g>, not on <text>
    if (labelLines.length > 1 || labelLines[0] !== labelText) {
      nodeG.append('title').text(labelText);
    }

    // Full text on the node when the label or description is cut short —
    // wrapping alone is not a cut.
    const drawnDesc = showDesc ? (node.description ?? []) : [];
    if (
      isCutShort(labelLines, [labelText]) ||
      isCutShort(descLines, drawnDesc.map(preprocessDescriptionLine))
    ) {
      nodeG.attr(FULL_TEXT_ATTR, fullNodeText(labelText, drawnDesc));
    }

    // Description — separator line + muted text below label
    if (showDesc && descLines.length > 0) {
      const separatorY = (isLeaf ? leafTop : node.y) + labelZoneH;

      // Separator line — a leaf has no card to divide
      if (!isLeaf)
        nodeG
          .append('line')
          .attr('x1', node.x)
          .attr('y1', separatorY)
          .attr('x2', node.x + node.width)
          .attr('y2', separatorY)
          .attr('stroke', stroke)
          .attr('stroke-opacity', 0.3)
          .attr('stroke-width', 1);

      // Description text (with inline markdown + preprocessing)
      if (descLines.length <= 1) {
        const descY = separatorY + 4 + descFontSize;
        // descLines.length > 0 from outer guard and <= 1 here means exactly one.
        const processed = preprocessDescriptionLine(descLines[0]!);
        const textEl = nodeG
          .append('text')
          .attr('x', centerX)
          .attr('y', descY)
          .attr('text-anchor', textAnchor)
          .attr('font-size', descFontSize)
          .attr('fill', onFillText);
        renderInlineText(textEl, processed, palette, descFontSize);
      } else {
        const descStartY = separatorY + 4 + descFontSize;
        for (let i = 0; i < descLines.length; i++) {
          // In-bounds by loop guard (i < descLines.length).
          const processed = preprocessDescriptionLine(descLines[i]!);
          const textEl = nodeG
            .append('text')
            .attr('x', centerX)
            .attr('y', descStartY + i * DESC_LINE_HEIGHT)
            .attr('text-anchor', textAnchor)
            .attr('font-size', descFontSize)
            .attr('fill', onFillText);
          renderInlineText(textEl, processed, palette, descFontSize);
        }
      }
    }

    // Collapse bar — every render mode (conventions §3). An expanded node with
    // children carries its hover preview instead (#1741).
    if (node.hasChildren) {
      renderCollapseBar(nodeG, {
        expanded: !(node.hiddenCount != null && node.hiddenCount > 0),
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        rx,
        fill: stroke,
        clipId: `collapse-clip-${node.id}`,
        prefix: 'mindmap',
        scale: ctx,
      });
    }

    // Click handler
    if (onClickItem) {
      nodeG.style('cursor', 'pointer').on('click', (event: Event) => {
        // If this node has a toggle and the toggle callback exists,
        // use toggle behavior instead of navigation
        if (node.hasChildren && onToggleNode) {
          event.stopPropagation();
          onToggleNode(node.id);
        } else {
          onClickItem(node.lineNumber);
        }
      });
    }

    // Hover opacity
    if (!isExport) {
      nodeG
        .on('mouseenter', function () {
          d3Selection.select(this).attr('opacity', 0.7);
        })
        .on('mouseleave', function () {
          d3Selection.select(this).attr('opacity', 1);
        });
    }
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, {
    size: exportDims ? 'grow' : 'fit',
  });
}

// ============================================================
// Export convenience function
// ============================================================

export function renderMindmapForExport(
  content: string,
  theme: 'light' | 'dark' | 'transparent',
  palette: PaletteColors
): string {
  const parsed = parseMindmap(content, palette);
  if (parsed.error) return '';

  const isDark = theme === 'dark';
  const hideDescriptions = parsed.options['no-descriptions'] === 'true';

  const layout = layoutMindmap(parsed, palette, {
    interactive: false,
    hideDescriptions,
  });

  const titleOffset =
    parsed.title && parsed.options['no-title'] !== 'on'
      ? EMBEDDED_TITLE_BAND
      : 0;
  const exportWidth = layout.width + DIAGRAM_PADDING * 2;
  const exportHeight = layout.height + DIAGRAM_PADDING * 2 + titleOffset;

  return runInExportContainer(exportWidth, exportHeight, (container) => {
    renderMindmap(
      container,
      parsed,
      layout,
      palette,
      isDark,
      undefined,
      { width: exportWidth, height: exportHeight },
      undefined,
      hideDescriptions
    );
    return extractExportSvg(container, theme, palette);
  });
}
