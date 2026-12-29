// ============================================================
// Kanban Board SVG Renderer
// ============================================================

import { labelLineCount } from '../utils/label-lines';
import { serializeSvg } from '../utils/svg-serialize';
import { keepUsedTagValues, tagAttrKey } from '../utils/tag-groups';
import { fillModeFromOptions } from '../utils/parsing';
import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import type { PaletteColors } from '../palettes';
import {
  contrastText,
  mix,
  shapeFill,
  themeBaseBg,
} from '../palettes/color-utils';
import {
  parseInlineMarkdown,
  renderInlineText,
} from '../utils/inline-markdown';
import {
  treatmentsFor,
  boldStrokeWidth,
  fadeChildren,
  styleLabel,
  DASHED_TREATMENT_DASH,
} from '../utils/tag-treatments';
import type {
  ParsedKanban,
  KanbanColumn,
  KanbanCard,
  KanbanTagGroup,
} from './types';
import { parseKanban } from './parser';
import { isArchiveColumn } from './mutations';
import {
  LEGEND_HEIGHT,
  legendInkBottom,
  measureLegendText,
} from '../utils/legend-constants';
import { getMaxLegendReservedHeight } from '../utils/legend-layout';
import { legendSuppressed } from '../utils/parsing';
import {
  renderIntegratedLegend,
  keepSwimlaneToggleFocus,
  wireSwimlaneToggle,
} from '../utils/legend-integration';
import type {
  LegendConfig,
  LegendCallbacks,
  D3Sel,
} from '../utils/legend-types';
import { ScaleContext } from '../utils/scaling';
import { renderCollapseBar } from '../utils/card';
import {
  LABEL_BREAK_ESCAPE,
  measureText,
  splitLabelBreaks,
  truncateText,
  wrapTextToWidth,
} from '../utils/text-measure';
import { chipWidth, drawCardChips, metaContentHeight } from '../utils/chips';

// ============================================================
// Public options object
// ============================================================

interface KanbanInteractiveOptions {
  onNavigateToLine?: (line: number) => void;
  exportDims?: { width: number; height: number };
  activeTagGroup?: string | null;
  currentSwimlaneGroup?: string | null;
  onSwimlaneChange?: (group: string | null) => void;
  collapsedLanes?: Set<string>;
  collapsedColumns?: Set<string>;
  exportMode?: boolean;
}

// ============================================================
// Constants
// ============================================================

const DIAGRAM_PADDING = 20;
const COLUMN_GAP = 16;
const COLUMN_HEADER_HEIGHT = 36;
const COLUMN_PADDING = 12;
const COLUMN_MIN_WIDTH = 200;
// A column is sized FROM its cards, so its longest title sets the board's width
// unless something stops it. A title may take this much before it truncates with
// an ellipsis: twice the narrowest column, past every title the gallery draws.
const CARD_TITLE_MAX_WIDTH = COLUMN_MIN_WIDTH * 2;
const CARD_HEADER_HEIGHT = 24;
const CARD_META_LINE_HEIGHT = 14;
const CARD_SEPARATOR_GAP = 4;
const CARD_GAP = 8;
import { CARD_RADIUS, NODE_STROKE_WIDTH } from '../utils/visual-conventions'; // shared (Story 111.1)
const CARD_PADDING_X = 10;
const CARD_PADDING_Y = 6;
const CARD_STROKE_WIDTH = NODE_STROKE_WIDTH;
import { growChartFrame } from '../utils/chart-frame';
import {
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
  FRAME_BODY_TOP,
  LEGEND_BODY_GAP,
} from '../utils/title-constants';
import { ownValue } from '../utils/own-key';
// Title band, plus the 8 every header adds under it, lands the first column
// on the shared band (#1838).
const TITLE_HEIGHT = FRAME_BODY_TOP - DIAGRAM_PADDING - 8;
const COLUMN_HEADER_FONT_SIZE = 13;
const CARD_TITLE_FONT_SIZE = 12;
const CARD_TITLE_LINE_EM = 1.2;

/** The extra header height a title the author broke with `\n` needs. */
function cardTitleExtra(title: string, sCardHeaderHeight: number): number {
  return (
    ((labelLineCount(title) - 1) *
      CARD_TITLE_FONT_SIZE *
      CARD_TITLE_LINE_EM *
      sCardHeaderHeight) /
    CARD_HEADER_HEIGHT
  );
}
const CARD_META_FONT_SIZE = 10;
const WIP_FONT_SIZE = 10;
const COLUMN_RADIUS = 8;
const COLUMN_HEADER_RADIUS = 8;
const COLLAPSED_COLUMN_WIDTH = 40;
const COLLAPSED_LANE_HEIGHT = 26;
// Collapsed-column tag chips — the per-value counts drawn under the rotated name.
const COLLAPSED_CHIP_HEIGHT = 16;
const COLLAPSED_CHIP_GAP = 4;
const COLLAPSED_CHIP_INSET = 6;
const COLLAPSED_CHIP_RADIUS = 5;
// Gap between the end of the rotated name and the first chip.
const COLLAPSED_NAME_GAP = 10;
// A collapsed column is meant to be CHEAP, so it may raise the board's shared
// height by at most this many chips; past it the stack ends in a +N mark. Four
// covers every tag group the palette can distinguish at chip size anyway.
const COLLAPSED_CHIP_MAX_SLOTS = 4;
// A collapsed LANE is the same idea turned ninety degrees: its chips run
// left-to-right along a 26px band, so a slot is a WIDTH rather than a height and
// the ribbon rides in the lane header beside the name. Uniform width, measured
// from the widest count actually drawn, so slot N sits at the same x in every
// lane and two lanes can be compared by eye.
const COLLAPSED_CHIP_MIN_WIDTH = 22;
const COLLAPSED_CHIP_LABEL_PADDING = 10;

// ============================================================
// Tag color resolution
// ============================================================

function resolveCardTagMeta(
  card: KanbanCard,
  tagGroups: readonly KanbanTagGroup[],
  hiddenMetaGroups?: string[]
): { label: string; value: string; color?: string }[] {
  const meta: { label: string; value: string; color?: string }[] = [];
  for (const group of tagGroups) {
    if (hiddenMetaGroups?.includes(group.name.toLowerCase())) continue;
    const tagValue = ownValue(card.tags, tagAttrKey(group.name));
    const value = tagValue ?? group.defaultValue;
    if (!value) continue;
    const entry = group.entries.find(
      (e) => e.value.toLowerCase() === value.toLowerCase()
    );
    meta.push({
      label: group.name,
      value,
      ...(entry?.color !== undefined && { color: entry.color }),
    });
  }
  return meta;
}

function resolveCardTagColor(
  card: KanbanCard,
  tagGroups: readonly KanbanTagGroup[],
  activeTagGroup: string | null
): string | undefined {
  if (!activeTagGroup) return card.color;
  const group = tagGroups.find(
    (g) => g.name.toLowerCase() === activeTagGroup.toLowerCase()
  );
  if (!group) return card.color;
  const tagValue = ownValue(card.tags, tagAttrKey(group.name));
  const value = tagValue ?? group.defaultValue;
  if (!value) return undefined;
  const entry = group.entries.find(
    (e) => e.value.toLowerCase() === value.toLowerCase()
  );
  return entry?.color;
}

/**
 * The color a COLUMN HEADER takes from the active tag group, or `undefined`.
 *
 * The sibling of `resolveCardTagColor` with one deliberate difference: it does
 * NOT fall back to `group.defaultValue`. A column is a container (§2), so it
 * colors only on a value its author wrote — with the default applied, every
 * untagged column in the board would wear the first entry's color.
 *
 * Until 2026-08-30 a column header could only be colored by the trailing
 * palette word (`[Doing] green`); a tag value on the column line parsed,
 * cascaded to the cards, and left the header grey (#585).
 */
function resolveColumnTagColor(
  column: KanbanColumn,
  tagGroups: readonly KanbanTagGroup[],
  activeTagGroup: string | null
): string | undefined {
  if (!activeTagGroup) return undefined;
  const group = tagGroups.find(
    (g) => g.name.toLowerCase() === activeTagGroup.toLowerCase()
  );
  if (!group) return undefined;
  const value = ownValue(column.metadata, tagAttrKey(group.name));
  if (!value) return undefined;
  return group.entries.find(
    (e) => e.value.toLowerCase() === value.toLowerCase()
  )?.color;
}

interface CollapsedChip {
  readonly value: string;
  readonly count: number;
  readonly color?: string;
}

/**
 * Per-value counts for one collapsed column.
 *
 * Ordered by count DESCENDING, then by the value's position in the legend, then
 * by value. The legend tie-break is what makes two columns comparable: an even
 * split would otherwise order itself arbitrarily, and a reader scanning across
 * collapsed columns is comparing stack against stack, not reading each alone.
 *
 * A card with no value for the group — and no group `defaultValue` to inherit —
 * is counted in no chip, so the chips can legitimately sum to less than the
 * column total in the header. That is the honest rendering: the alternative is
 * an "untagged" bucket the legend never mentions.
 */
function collapsedChips(
  cards: readonly KanbanCard[],
  group: KanbanTagGroup | undefined
): CollapsedChip[] {
  if (!group) return [];
  const legendOrder = new Map(
    group.entries.map((entry, index) => [entry.value.toLowerCase(), index])
  );
  const tagKey = tagAttrKey(group.name);
  const byValue = new Map<
    string,
    { value: string; count: number; color?: string }
  >();
  for (const card of cards) {
    const raw = ownValue(card.tags, tagKey) ?? group.defaultValue;
    if (!raw) continue;
    const key = raw.toLowerCase();
    const seen = byValue.get(key);
    if (seen) {
      seen.count++;
      continue;
    }
    const entry = group.entries.find((e) => e.value.toLowerCase() === key);
    byValue.set(key, {
      value: entry?.value ?? raw,
      count: 1,
      ...(entry?.color !== undefined && { color: entry.color }),
    });
  }
  const rank = (key: string): number =>
    legendOrder.get(key) ?? Number.MAX_SAFE_INTEGER;
  return [...byValue.entries()]
    .sort(
      ([aKey, a], [bKey, b]) =>
        b.count - a.count || rank(aKey) - rank(bKey) || aKey.localeCompare(bKey)
    )
    .map(([, entry]) => entry);
}

/** What a collapsed lane's header reads. Shared by the drawing and by the
 *  measurement that reserves room for the chip ribbon beside it. */
function collapsedLaneLabel(laneName: string, total: number): string {
  return `${laneName} (${total})`;
}

// ============================================================
// Layout computation
// ============================================================

interface ColumnLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  column: KanbanColumn;
  cardLayouts: CardLayout[];
}

interface CardLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  card: KanbanCard;
}

/** A title whose first letter reads right to left, Hebrew or Arabic. */
const RTL_START = /^[\P{L}]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u;

/**
 * Draw a card title, truncating with an ellipsis when it outruns the card.
 *
 * A title that fits keeps its inline formatting. A truncated one is drawn plain:
 * cutting the raw source could land inside `**` or a link and print the markup,
 * so it is measured and cut with the markup stripped, and the full text stays on
 * the title element as its tooltip.
 *
 * 🔴 A right-to-left title takes its ellipsis as a separate element, on its left,
 * where that script's reading ends. In the same element resvg draws the ellipsis
 * and silently drops every Arabic letter (verified 2026-11-03, #1687), and bidi
 * would put it on the right, where the title starts.
 */
/** The scaled card metrics `drawCardFace` reads. */
interface CardFaceMetrics {
  readonly radius: number;
  readonly strokeWidth: number;
  readonly paddingX: number;
  readonly paddingY: number;
  readonly titleFontSize: number;
  readonly headerHeight: number;
}

/**
 * Draw a card's rect and title, and return where its header ends (the
 * separator line's y), counting the lines an author's `\n` adds.
 */
function drawCardFace(
  cg: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  box: { x: number; y: number; width: number; height: number },
  title: string,
  colors: { fill: string; stroke: string; text: string },
  palette: PaletteColors,
  m: CardFaceMetrics
): number {
  cg.append('rect')
    .attr('x', box.x)
    .attr('y', box.y)
    .attr('width', box.width)
    .attr('height', box.height)
    .attr('rx', m.radius)
    .attr('fill', colors.fill)
    .attr('stroke', colors.stroke)
    .attr('stroke-width', m.strokeWidth);

  const titleEl = cg
    .append('text')
    .attr('x', box.x + m.paddingX)
    .attr('y', box.y + m.paddingY + m.titleFontSize)
    .attr('font-size', m.titleFontSize)
    .attr('font-weight', 'normal')
    .attr('fill', colors.text);
  renderCardTitle(
    titleEl,
    title,
    palette,
    m.titleFontSize,
    box.width - m.paddingX * 2
  );
  return box.y + m.headerHeight + cardTitleExtra(title, m.headerHeight);
}

function renderCardTitle(
  titleEl: d3Selection.Selection<SVGTextElement, unknown, null, undefined>,
  title: string,
  palette: PaletteColors,
  fontSize: number,
  maxWidth: number
): void {
  // An author's `\n` (#3504): each line is drawn as its own title.
  if (title.includes(LABEL_BREAK_ESCAPE)) {
    const x = titleEl.attr('x');
    splitLabelBreaks(title).forEach((line, i) => {
      const tspan = titleEl
        .append('tspan')
        .attr('x', x)
        .attr('dy', i === 0 ? 0 : `${CARD_TITLE_LINE_EM}em`);
      renderInlineText(tspan, line, palette, fontSize);
    });
    return;
  }
  if (measureText(title, fontSize) > maxWidth) {
    const plain = parseInlineMarkdown(title)
      .map((span) => span.text)
      .join('');
    const shown = truncateText(plain, fontSize, maxWidth);
    if (shown !== plain) {
      if (RTL_START.test(plain)) {
        const x = Number(titleEl.attr('x'));
        const ellipsisEl = titleEl.clone(false).text('…');
        ellipsisEl.attr('x', x);
        titleEl
          .attr('x', x + measureText('…', fontSize))
          .text(shown.slice(0, -1));
      } else {
        titleEl.text(shown);
      }
      titleEl.append('title').text(plain);
      return;
    }
  }
  renderInlineText(titleEl, title, palette, fontSize);
}

function computeLayout(
  parsed: ParsedKanban,
  _palette: PaletteColors,
  collapsedColumns?: Set<string>,
  hiddenMetaGroups?: string[],
  sDiagramPadding = DIAGRAM_PADDING,
  sTitleHeight = TITLE_HEIGHT,
  sCardTitleFontSize = CARD_TITLE_FONT_SIZE,
  sColumnHeaderFontSize = COLUMN_HEADER_FONT_SIZE,
  sColumnHeaderHeight = COLUMN_HEADER_HEIGHT,
  sColumnPadding = COLUMN_PADDING,
  sCardPaddingX = CARD_PADDING_X,
  sCardPaddingY = CARD_PADDING_Y,
  sCardSeparatorGap = CARD_SEPARATOR_GAP,
  sCardMetaLineHeight = CARD_META_LINE_HEIGHT,
  sCardHeaderHeight = CARD_HEADER_HEIGHT,
  sCardMetaFontSize = CARD_META_FONT_SIZE,
  sCardGap = CARD_GAP,
  sColumnMinWidth = COLUMN_MIN_WIDTH,
  sColumnGap = COLUMN_GAP,
  sCollapsedColumnWidth = COLLAPSED_COLUMN_WIDTH,
  activeTagGroup: string | null = null,
  sCollapsedChipHeight = COLLAPSED_CHIP_HEIGHT,
  sCollapsedChipGap = COLLAPSED_CHIP_GAP,
  sCollapsedNameGap = COLLAPSED_NAME_GAP,
  sCardTitleMaxWidth = CARD_TITLE_MAX_WIDTH
): { columns: ColumnLayout[]; totalWidth: number; totalHeight: number } {
  const showTitle = !!parsed.title && parsed.options['no-title'] !== 'on';
  const headerHeight = showTitle ? sTitleHeight + 8 : 0;
  const startY = sDiagramPadding + headerHeight;

  const columnLayouts: ColumnLayout[] = [];

  let maxColumnHeight = 0;

  const visibleColumns = parsed.columns.filter((c) => !isArchiveColumn(c.name));

  for (const col of visibleColumns) {
    const isCollapsed = collapsedColumns?.has(col.id) ?? false;

    if (isCollapsed) {
      columnLayouts.push({
        x: 0,
        y: startY,
        width: sCollapsedColumnWidth,
        height: 0,
        column: col,
        cardLayouts: [],
      });
      continue;
    }

    // The column header is drawn bold; the card titles measured below are not.
    let maxCardTextWidth = measureText(col.name, sColumnHeaderFontSize, {
      bold: true,
    });

    const cardLayouts: CardLayout[] = [];
    let cardY = sColumnHeaderHeight + sColumnPadding;

    for (const card of col.cards) {
      const titleWidth = Math.min(
        measureText(card.title, sCardTitleFontSize),
        sCardTitleMaxWidth
      );
      maxCardTextWidth = Math.max(
        maxCardTextWidth,
        titleWidth + sCardPaddingX * 2
      );

      const tagMeta = resolveCardTagMeta(
        card,
        parsed.tagGroups,
        hiddenMetaGroups
      );
      // The widest single chip sets the floor; the rest wrap (#1862).
      for (const m of tagMeta) {
        const metaW = chipWidth(m, sCardMetaFontSize) + sCardPaddingX * 2;
        maxCardTextWidth = Math.max(maxCardTextWidth, metaW);
      }

      cardLayouts.push({
        x: sColumnPadding,
        y: 0,
        width: 0,
        height: 0,
        card,
      });
    }

    const colWidth = Math.max(
      sColumnMinWidth,
      maxCardTextWidth + sColumnPadding * 2
    );

    // Chips wrap to the card width, so heights follow the column width.
    for (const cl of cardLayouts) {
      cl.width = colWidth - sColumnPadding * 2;
      cl.height = computeCardHeight(
        cl.card,
        parsed.tagGroups,
        hiddenMetaGroups,
        sCardSeparatorGap,
        sCardPaddingY,
        sCardMetaLineHeight,
        sCardHeaderHeight,
        sCardMetaFontSize,
        cl.width - sCardPaddingX * 2
      );
      cl.y = cardY;
      cardY += cl.height + sCardGap;
    }

    const colHeight = cardY + sColumnPadding;
    maxColumnHeight = Math.max(maxColumnHeight, colHeight);

    columnLayouts.push({
      x: 0,
      y: startY,
      width: colWidth,
      height: colHeight,
      column: col,
      cardLayouts,
    });
  }

  // A collapsed column draws its rotated name and then a stack of tag chips —
  // and every column is given ONE shared height below, so unless that height
  // clears the tallest collapsed stack the chips fall outside the well and are
  // silently dropped. This is not hypothetical: a board whose expanded columns
  // hold one card each is shorter than a rotated "Needs triage" plus a single
  // chip, which is exactly the small board where the feature is easiest to see.
  const layoutActiveGroup = activeTagGroup
    ? parsed.tagGroups.find(
        (g) => g.name.toLowerCase() === activeTagGroup.toLowerCase()
      )
    : undefined;
  if (layoutActiveGroup) {
    let nameExtent = 0;
    let mostChips = 0;
    for (const col of visibleColumns) {
      if (!(collapsedColumns?.has(col.id) ?? false)) continue;
      nameExtent = Math.max(
        nameExtent,
        measureText(col.name, sCardTitleFontSize, { bold: true })
      );
      mostChips = Math.max(
        mostChips,
        collapsedChips(col.cards, layoutActiveGroup).length
      );
    }
    const slots = Math.min(mostChips, COLLAPSED_CHIP_MAX_SLOTS);
    if (slots > 0) {
      maxColumnHeight = Math.max(
        maxColumnHeight,
        sColumnHeaderHeight +
          sColumnPadding +
          nameExtent +
          sCollapsedNameGap +
          slots * sCollapsedChipHeight +
          (slots - 1) * sCollapsedChipGap +
          sColumnPadding
      );
    }
  }

  let currentX = sDiagramPadding;
  for (const cl of columnLayouts) {
    cl.x = currentX;
    cl.height = maxColumnHeight;
    currentX += cl.width + sColumnGap;
  }

  const totalWidth = currentX - sColumnGap + sDiagramPadding;
  const totalHeight = startY + maxColumnHeight + sDiagramPadding;

  return { columns: columnLayouts, totalWidth, totalHeight };
}

// ============================================================
// Render function
// ============================================================

export function renderKanban(
  container: HTMLElement,
  parsed: ParsedKanban,
  palette: PaletteColors,
  isDark: boolean,
  options?: KanbanInteractiveOptions
): void {
  keepSwimlaneToggleFocus(container, () =>
    drawKanban(container, parsed, palette, isDark, options)
  );
}

function drawKanban(
  container: HTMLElement,
  parsed: ParsedKanban,
  palette: PaletteColors,
  isDark: boolean,
  options?: KanbanInteractiveOptions
): void {
  const exportDims = options?.exportDims;
  const activeTagGroup = options?.activeTagGroup ?? null;
  const onSwimlaneChange = options?.onSwimlaneChange;
  const collapsedLanes = options?.collapsedLanes;
  // Fall back to the columns declared collapsed in source (`[Column] collapsed:
  // true`) when no interactive set is supplied — so a bare render honors the
  // marker. Interactive callers pass their own set, seeded from source.
  const collapsedColumns =
    options?.collapsedColumns ??
    new Set(parsed.columns.filter((c) => c.collapsed).map((c) => c.id));
  const fillMode = fillModeFromOptions(parsed.options);
  // §1.9 fill-outline: column wells drop their gray panel — bg + hairline.
  const baseBg = themeBaseBg(palette, isDark);
  const wellStroke = mix(palette.border, baseBg, 20);
  const requestedSwimlane = options?.currentSwimlaneGroup ?? null;
  const swimlaneGroup = requestedSwimlane
    ? (parsed.tagGroups.find(
        (g) => g.name.toLowerCase() === requestedSwimlane.toLowerCase()
      ) ?? null)
    : null;

  // A card never repeats a value its position or colour already shows: the
  // swimlane group's chip and the active colour group's chip are hidden (#2311).
  const hiddenMetaGroups: string[] = [];
  if (activeTagGroup) hiddenMetaGroups.push(activeTagGroup.toLowerCase());
  if (requestedSwimlane) hiddenMetaGroups.push(requestedSwimlane.toLowerCase());

  const visibleColumns = parsed.columns.filter((c) => !isArchiveColumn(c.name));
  const colCount = Math.max(1, visibleColumns.length);
  const idealWidth =
    colCount * COLUMN_MIN_WIDTH +
    (colCount - 1) * COLUMN_GAP +
    2 * DIAGRAM_PADDING;
  const containerWidth =
    exportDims?.width ?? container.getBoundingClientRect().width;
  const ctx =
    exportDims || containerWidth <= 0
      ? ScaleContext.identity()
      : ScaleContext.from(containerWidth, idealWidth);

  const sDiagramPadding = ctx.aesthetic(DIAGRAM_PADDING);
  const sColumnGap = ctx.aesthetic(COLUMN_GAP);
  const sColumnHeaderHeight = ctx.structural(COLUMN_HEADER_HEIGHT);
  const sColumnPadding = ctx.aesthetic(COLUMN_PADDING);
  const sColumnMinWidth = ctx.structural(COLUMN_MIN_WIDTH);
  const sCardHeaderHeight = ctx.structural(CARD_HEADER_HEIGHT);
  const sCardMetaLineHeight = ctx.structural(CARD_META_LINE_HEIGHT);
  const sCardSeparatorGap = ctx.structural(CARD_SEPARATOR_GAP);
  const sCardGap = ctx.aesthetic(CARD_GAP);
  const sCardRadius = ctx.structural(CARD_RADIUS);
  const sCardPaddingX = ctx.aesthetic(CARD_PADDING_X);
  const sCardPaddingY = ctx.aesthetic(CARD_PADDING_Y);
  const sCardStrokeWidth = ctx.structural(CARD_STROKE_WIDTH);
  const sTitleHeight = ctx.structural(TITLE_HEIGHT);
  const sColumnHeaderFontSize = ctx.text(COLUMN_HEADER_FONT_SIZE);
  const sCardTitleFontSize = ctx.text(CARD_TITLE_FONT_SIZE);
  const sCardMetaFontSize = ctx.text(CARD_META_FONT_SIZE);
  const sWipFontSize = ctx.text(WIP_FONT_SIZE);
  const sColumnRadius = ctx.structural(COLUMN_RADIUS);
  const sColumnHeaderRadius = ctx.structural(COLUMN_HEADER_RADIUS);
  const sCollapsedColumnWidth = ctx.structural(COLLAPSED_COLUMN_WIDTH);
  const sCollapsedLaneHeight = ctx.structural(COLLAPSED_LANE_HEIGHT);
  const sCollapsedChipHeight = ctx.structural(COLLAPSED_CHIP_HEIGHT);
  const sCollapsedChipGap = ctx.aesthetic(COLLAPSED_CHIP_GAP);
  const sCollapsedChipInset = ctx.aesthetic(COLLAPSED_CHIP_INSET);
  const sCollapsedChipRadius = ctx.structural(COLLAPSED_CHIP_RADIUS);
  const sCollapsedNameGap = ctx.aesthetic(COLLAPSED_NAME_GAP);
  const sTitleFontSize = ctx.text(TITLE_FONT_SIZE);
  const sLaneHeaderWidth = ctx.structural(LANE_HEADER_WIDTH);
  const sLaneGap = ctx.aesthetic(LANE_GAP);

  const layout = computeLayout(
    parsed,
    palette,
    collapsedColumns,
    hiddenMetaGroups,
    sDiagramPadding,
    sTitleHeight,
    sCardTitleFontSize,
    sColumnHeaderFontSize,
    sColumnHeaderHeight,
    sColumnPadding,
    sCardPaddingX,
    sCardPaddingY,
    sCardSeparatorGap,
    sCardMetaLineHeight,
    sCardHeaderHeight,
    sCardMetaFontSize,
    sCardGap,
    sColumnMinWidth,
    sColumnGap,
    sCollapsedColumnWidth,
    activeTagGroup,
    sCollapsedChipHeight,
    sCollapsedChipGap,
    sCollapsedNameGap,
    // Reserved at the size the title is DRAWN at, which a shrunken screen layout
    // does not shrink as far as its boxes, so the cap holds the same characters.
    CARD_TITLE_MAX_WIDTH * (sCardTitleFontSize / CARD_TITLE_FONT_SIZE)
  );

  const width = exportDims?.width ?? layout.totalWidth;
  const height = exportDims?.height ?? layout.totalHeight;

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

  if (ctx.isBelowFloor) {
    svg.attr('width', '100%');
  }

  const showTopTitle = !!parsed.title && parsed.options['no-title'] !== 'on';
  if (showTopTitle) {
    svg
      .append('text')
      .attr('class', 'chart-title')
      .attr('data-line-number', parsed.titleLineNumber ?? 0)
      .attr('x', sDiagramPadding)
      .attr('y', ctx.structural(TITLE_Y))
      .attr('font-size', sTitleFontSize)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .attr('fill', palette.text)
      .text(parsed.title);
  }

  if (parsed.tagGroups.length > 0 && !legendSuppressed(parsed.options)) {
    const titleTextWidth = showTopTitle
      ? measureLegendText(parsed.title, sTitleFontSize) + 16
      : 0;
    const legendX = sDiagramPadding + titleTextWidth;
    const legendConfig: LegendConfig = {
      groups: keepUsedTagValues(
        parsed.tagGroups,
        parsed.tagGroups,
        parsed.columns.flatMap((col) => col.cards.map((card) => card.tags)),
        parsed.columns.map((col) => col.metadata)
      ),
      position: { placement: 'top-center', titleRelation: 'inline-with-title' },
      mode: options?.exportMode ? 'export' : 'preview',
    };
    const legendH = getMaxLegendReservedHeight(
      legendConfig,
      width - legendX - sDiagramPadding
    );
    // Titled: the legend's ink ends one body gap above where the drawing
    // starts (#1838); otherwise it sits centred on the title line.
    const legendY = showTopTitle
      ? sDiagramPadding +
        sTitleHeight +
        8 -
        LEGEND_BODY_GAP -
        legendInkBottom(legendH)
      : ctx.structural(TITLE_Y) -
        sTitleFontSize +
        (sTitleFontSize - legendH) / 2;
    const legendG = svg
      .append('g')
      .attr('class', 'kanban-legend')
      .attr('transform', `translate(${legendX},${legendY})`);

    const showSwimlaneIcon = !!onSwimlaneChange && !exportDims;

    const legendCallbacks: LegendCallbacks | undefined = showSwimlaneIcon
      ? {
          onGroupRendered: (groupName, groupEl, isActive) => {
            const isCurrent =
              swimlaneGroup?.name.toLowerCase() === groupName.toLowerCase();
            const textW = measureLegendText(groupName, 11);
            const iconX = isActive ? 4 + 6 + textW + 6 : 8 + textW + 4;
            const iconY = (LEGEND_HEIGHT - 7) / 2;
            const iconEl = drawSwimlaneIcon(
              groupEl,
              iconX,
              iconY,
              isCurrent,
              palette
            );
            wireSwimlaneToggle(iconEl, groupName, isCurrent, true, () => {
              onSwimlaneChange?.(isCurrent ? null : groupName);
            });
          },
        }
      : undefined;

    renderIntegratedLegend(legendG, {
      frame: parsed.frame,
      ...legendConfig,
      palette,
      isDark,
      width: width - legendX - sDiagramPadding,
      activeGroup: activeTagGroup ?? null,
      ...(legendCallbacks !== undefined && { callbacks: legendCallbacks }),
    });
  }

  if (swimlaneGroup) {
    renderSwimlaneBoard(
      svg,
      parsed,
      layout,
      swimlaneGroup,
      palette,
      isDark,
      activeTagGroup,
      collapsedLanes,
      collapsedColumns,
      hiddenMetaGroups,
      sDiagramPadding,
      sTitleHeight,
      sLaneHeaderWidth,
      sColumnGap,
      sCollapsedColumnWidth,
      sColumnHeaderHeight,
      sColumnPadding,
      sCardHeaderHeight,
      sCardPaddingY,
      sCardGap,
      sCollapsedLaneHeight,
      sLaneGap,
      sCardSeparatorGap,
      sCardMetaLineHeight,
      sColumnHeaderFontSize,
      sColumnRadius,
      sColumnHeaderRadius,
      sWipFontSize,
      sCardRadius,
      sCardPaddingX,
      sCardStrokeWidth,
      sCardTitleFontSize,
      sCardMetaFontSize,
      {
        height: sCollapsedChipHeight,
        gap: sCollapsedChipGap,
        inset: sCollapsedChipInset,
        radius: sCollapsedChipRadius,
        nameGap: sCollapsedNameGap,
        fontSize: sCardMetaFontSize,
      }
    );
    // Chart frame (#1827): subtitle under the title, footer under the chart.
    growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
    return;
  }

  const defaultColBg = isDark
    ? mix(palette.surface, palette.bg, 50)
    : mix(palette.surface, palette.bg, 30);
  const defaultColHeaderBg = isDark
    ? mix(palette.surface, palette.bg, 70)
    : mix(palette.surface, palette.bg, 50);

  // ── Collapsed-column tag chips ──────────────────────────────
  // A collapsed column used to draw a total and a rotated name and nothing
  // else, so the active tag's colours — the thing every expanded card carries —
  // vanished exactly when the reader had least information, and the surviving
  // number was the one the group header already gave (#266).
  const activeGroup = activeTagGroup
    ? parsed.tagGroups.find(
        (g) => g.name.toLowerCase() === activeTagGroup.toLowerCase()
      )
    : undefined;
  // Every collapsed column starts its chips at ONE shared y, set by the LONGEST
  // collapsed column name. The names are rotated, so a long one reaches further
  // down the strip; letting each stack begin under its own name would stagger
  // the rows and make two columns impossible to compare by eye. Measured rather
  // than assumed a line height, because the name runs along the y axis and its
  // extent there is its horizontal advance width.
  const collapsedNameExtent = layout.columns.reduce(
    (max, cl) =>
      (collapsedColumns?.has(cl.column.id) ?? false)
        ? Math.max(
            max,
            measureText(cl.column.name, sCardTitleFontSize, { bold: true })
          )
        : max,
    0
  );
  const collapsedChipTop =
    sColumnHeaderHeight +
    sColumnPadding +
    collapsedNameExtent +
    sCollapsedNameGap;

  for (const colLayout of layout.columns) {
    const col = colLayout.column;
    const isColCollapsed = collapsedColumns?.has(col.id) ?? false;
    const g = svg
      .append('g')
      .attr('class', 'kanban-column')
      .attr('data-column-id', col.id)
      .attr('data-line-number', col.lineNumber);
    // Toggle markup in every render mode — hosts (Obsidian, docs sites) bind
    // by these attributes. No tabindex: the preview selection reaches the
    // column by its data-line-number (#1434).
    g.attr('data-group-toggle', col.id)
      .attr('role', 'button')
      .attr('aria-expanded', String(!isColCollapsed))
      .attr('aria-label', col.name);

    const thisColBg = defaultColBg;
    // A tag value on the column line wins over the §1.8 trailing color word
    // for the same reason it does on a card: when a tag group is the active
    // dimension, that dimension is what the board is colored by.
    const colColor =
      resolveColumnTagColor(col, parsed.tagGroups, activeTagGroup ?? null) ??
      col.color;
    const thisColHeaderBg = colColor
      ? shapeFill(palette, colColor, isDark, { mode: fillMode })
      : defaultColHeaderBg;
    const onHeaderText = colColor
      ? contrastText(
          thisColHeaderBg,
          palette.textOnFillLight,
          palette.textOnFillDark
        )
      : palette.text;

    if (isColCollapsed) {
      g.append('rect')
        .attr('x', colLayout.x)
        .attr('y', colLayout.y)
        .attr('width', sCollapsedColumnWidth)
        .attr('height', colLayout.height)
        .attr('rx', sColumnRadius)
        .attr('fill', fillMode === 'outline' ? baseBg : thisColBg)
        .call((sel) => {
          if (fillMode === 'outline')
            sel.attr('stroke', wellStroke).attr('stroke-width', 1);
        });

      g.append('rect')
        .attr('x', colLayout.x)
        .attr('y', colLayout.y)
        .attr('width', sCollapsedColumnWidth)
        .attr('height', sColumnHeaderHeight)
        .attr('rx', sColumnHeaderRadius)
        .attr('fill', thisColHeaderBg);

      g.append('text')
        .attr('x', colLayout.x + sCollapsedColumnWidth / 2)
        .attr('y', colLayout.y + sColumnHeaderHeight / 2)
        .attr('dominant-baseline', 'central')
        .attr('font-size', sWipFontSize)
        .attr('font-weight', 'bold')
        .attr('fill', col.color ? onHeaderText : palette.textMuted)
        .attr('text-anchor', 'middle')
        .text(String(col.cards.length));

      // The name reads bottom-to-top, its last letter just under the header.
      // Drawn as horizontal text turned by a transform, never `writing-mode`:
      // engines disagree on that attribute's direction and on which axis
      // `text-anchor` runs along, so the app preview, an exported PNG and
      // resvg each drew it differently (#2573). Every engine agrees on a
      // rotation. Anchor `end` at the top edge keeps the whole name below it.
      const nameX = colLayout.x + sCollapsedColumnWidth / 2;
      const nameY = colLayout.y + sColumnHeaderHeight + sColumnPadding;
      g.append('text')
        .attr('class', 'kanban-collapsed-name')
        .attr('x', nameX)
        .attr('y', nameY)
        .attr('transform', `rotate(-90, ${nameX}, ${nameY})`)
        .attr('font-size', sCardTitleFontSize)
        .attr('font-weight', 'bold')
        .attr('fill', palette.text)
        .attr('text-anchor', 'end')
        .attr('dominant-baseline', 'central')
        .text(col.name);

      // The collapse bar along the folded column's bottom edge (conventions
      // §3); the rotated name and the chips stay.
      renderCollapseBar(g, {
        x: colLayout.x,
        y: colLayout.y,
        width: sCollapsedColumnWidth,
        height: colLayout.height,
        rx: sColumnRadius,
        fill: colColor ?? wellStroke,
        clipId: `kanban-col-clip-${col.id.replace(/[^A-Za-z0-9_-]/g, '_')}`,
        prefix: 'kanban',
        scale: ctx,
      });

      const chips = collapsedChips(col.cards, activeGroup);
      if (chips.length > 0) {
        const chipX = colLayout.x + sCollapsedChipInset;
        const chipW = sCollapsedColumnWidth - sCollapsedChipInset * 2;
        const step = sCollapsedChipHeight + sCollapsedChipGap;
        const room = colLayout.height - collapsedChipTop - sColumnPadding;
        // How many whole chips fit below the shared start. The last slot goes to
        // a +N overflow mark when it cannot hold every value, so a truncated
        // stack never reads as a complete one.
        const slots = Math.max(
          0,
          Math.floor((room + sCollapsedChipGap) / step)
        );
        const shown =
          chips.length > slots ? Math.max(0, slots - 1) : chips.length;
        const hidden = chips.length - shown;

        const cg = g.append('g').attr('class', 'kanban-collapsed-chips');
        const drawChip = (
          index: number,
          fill: string,
          stroke: string,
          label: string,
          title: string
        ): void => {
          const y = colLayout.y + collapsedChipTop + index * step;
          const chip = cg
            .append('g')
            .attr('class', 'kanban-collapsed-chip')
            .attr('data-tag-value', title);
          chip
            .append('rect')
            .attr('x', chipX)
            .attr('y', y)
            .attr('width', chipW)
            .attr('height', sCollapsedChipHeight)
            .attr('rx', sCollapsedChipRadius)
            .attr('fill', fill)
            .attr('stroke', stroke)
            .attr('stroke-width', 1);
          chip
            .append('text')
            .attr('x', chipX + chipW / 2)
            .attr('y', y + sCollapsedChipHeight / 2)
            .attr('dominant-baseline', 'central')
            .attr('text-anchor', 'middle')
            .attr('font-size', sCardMetaFontSize)
            .attr('font-weight', 'bold')
            .attr(
              'fill',
              contrastText(
                fill,
                palette.textOnFillLight,
                palette.textOnFillDark
              )
            )
            .text(label);
        };

        for (let i = 0; i < shown; i++) {
          const chip = chips[i]!;
          const intent = chip.color ?? palette.textMuted;
          drawChip(
            i,
            shapeFill(palette, intent, isDark, { mode: fillMode }),
            intent,
            String(chip.count),
            chip.value
          );
        }
        if (hidden > 0 && shown < slots) {
          drawChip(
            shown,
            fillMode === 'outline' ? baseBg : defaultColHeaderBg,
            palette.textMuted,
            `+${hidden}`,
            `${hidden} more`
          );
        }
      }

      continue;
    }

    g.append('rect')
      .attr('x', colLayout.x)
      .attr('y', colLayout.y)
      .attr('width', colLayout.width)
      .attr('height', colLayout.height)
      .attr('rx', sColumnRadius)
      .attr('fill', fillMode === 'outline' ? baseBg : thisColBg)
      .call((sel) => {
        if (fillMode === 'outline')
          sel.attr('stroke', wellStroke).attr('stroke-width', 1);
      });

    g.append('rect')
      .attr('x', colLayout.x)
      .attr('y', colLayout.y)
      .attr('width', colLayout.width)
      .attr('height', sColumnHeaderHeight)
      .attr('rx', sColumnHeaderRadius)
      .attr('fill', thisColHeaderBg);

    g.append('text')
      .attr('x', colLayout.x + sColumnPadding)
      .attr('y', colLayout.y + sColumnHeaderHeight / 2)
      .attr('dominant-baseline', 'central')
      .attr('font-size', sColumnHeaderFontSize)
      .attr('font-weight', 'bold')
      .attr('fill', onHeaderText)
      .text(col.name);

    {
      const wipExceeded =
        col.wipLimit != null && col.cards.length > col.wipLimit;
      const badgeText =
        col.wipLimit != null
          ? `${col.cards.length}/${col.wipLimit}`
          : String(col.cards.length);
      g.append('text')
        .attr('x', colLayout.x + colLayout.width - sColumnPadding)
        .attr('y', colLayout.y + sColumnHeaderHeight / 2)
        .attr('dominant-baseline', 'central')
        .attr('text-anchor', 'end')
        .attr('font-size', sWipFontSize)
        .attr(
          'fill',
          wipExceeded
            ? palette.colors.red
            : col.color
              ? onHeaderText
              : palette.textMuted
        )
        .attr('font-weight', wipExceeded ? 'bold' : 'normal')
        .text(badgeText);
    }

    // An expanded column folds: its hover preview of the bar (#1741).
    renderCollapseBar(g, {
      expanded: true,
      x: colLayout.x,
      y: colLayout.y,
      width: colLayout.width,
      height: colLayout.height,
      rx: sColumnRadius,
      fill: colColor ?? wellStroke,
      clipId: `kanban-col-clip-${col.id.replace(/[^A-Za-z0-9_-]/g, '_')}`,
      prefix: 'kanban',
      scale: ctx,
    });

    for (const cardLayout of colLayout.cardLayouts) {
      const card = cardLayout.card;
      const resolvedColor = resolveCardTagColor(
        card,
        parsed.tagGroups,
        activeTagGroup ?? null
      );
      const tagMeta = resolveCardTagMeta(
        card,
        parsed.tagGroups,
        hiddenMetaGroups
      );
      const hasMeta = tagMeta.length > 0 || card.details.length > 0;

      const cardFill = shapeFill(
        palette,
        resolvedColor ?? palette.primary,
        isDark,
        { mode: fillMode }
      );
      const cardStroke = resolvedColor ?? palette.textMuted;
      const onCardText = contrastText(
        cardFill,
        palette.textOnFillLight,
        palette.textOnFillDark
      );

      const cg = g
        .append('g')
        .attr('class', 'kanban-card')
        .attr('data-card-id', card.id)
        .attr('data-line-number', card.lineNumber);

      if (activeTagGroup) {
        const tagKey = tagAttrKey(activeTagGroup);
        const tagValue = ownValue(card.tags, tagKey);
        const group = parsed.tagGroups.find(
          (tg) => tagAttrKey(tg.name) === tagKey
        );
        const value = tagValue ?? group?.defaultValue;
        if (value) {
          cg.attr(`data-tag-${tagAttrKey(tagKey)}`, value.toLowerCase());
        }
      }

      const cx = colLayout.x + cardLayout.x;
      const cy = colLayout.y + cardLayout.y;

      const separatorY = drawCardFace(
        cg,
        { x: cx, y: cy, width: cardLayout.width, height: cardLayout.height },
        card.title,
        { fill: cardFill, stroke: cardStroke, text: onCardText },
        palette,
        {
          radius: sCardRadius,
          strokeWidth: sCardStrokeWidth,
          paddingX: sCardPaddingX,
          paddingY: sCardPaddingY,
          titleFontSize: sCardTitleFontSize,
          headerHeight: sCardHeaderHeight,
        }
      );

      if (hasMeta) {
        cg.append('line')
          .attr('x1', cx)
          .attr('y1', separatorY)
          .attr('x2', cx + cardLayout.width)
          .attr('y2', separatorY)
          .attr('stroke', fillMode === 'solid' ? onCardText : cardStroke)
          .attr('stroke-opacity', 0.3)
          .attr('stroke-width', 1);

        let metaY =
          drawCardChips(
            cg,
            tagMeta,
            cx + sCardPaddingX,
            separatorY + sCardSeparatorGap + 2,
            cardLayout.width - sCardPaddingX * 2,
            sCardMetaFontSize,
            sCardMetaLineHeight,
            cardFill,
            palette
          ) + sCardMetaFontSize;

        for (const detail of wrapCardDetails(
          card.details,
          sCardMetaFontSize,
          cardLayout.width - sCardPaddingX * 2
        )) {
          const detailEl = cg
            .append('text')
            .attr('x', cx + sCardPaddingX)
            .attr('y', metaY)
            .attr('font-size', sCardMetaFontSize)
            .attr('fill', onCardText);
          renderInlineText(detailEl, detail, palette, sCardMetaFontSize);

          metaY += sCardMetaLineHeight;
        }
      }

      applyCardTreatments(
        cg,
        card,
        parsed.tagGroups,
        activeTagGroup ?? null,
        sCardStrokeWidth
      );
    }
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
}

// ============================================================
// Export convenience function
// ============================================================

export function renderKanbanForExport(
  content: string,
  theme: 'light' | 'dark' | 'transparent',
  palette: PaletteColors
): string {
  const parsed = parseKanban(content, palette);
  if (parsed.error || parsed.columns.length === 0) return '';

  const isDark = theme === 'dark';
  const layout = computeLayout(parsed, palette);

  const container = document.createElement('div');
  renderKanban(container, parsed, palette, isDark, {
    exportDims: { width: layout.totalWidth, height: layout.totalHeight },
    exportMode: true,
  });

  const svgEl = container.querySelector('svg');
  return svgEl ? serializeSvg(svgEl) : '';
}

// ============================================================
// Swimlane: icon, bucketing, layout, render
// ============================================================

const LANE_HEADER_WIDTH = 140;
const LANE_GAP = 14;
// The lane header rect stops short of the first column by this much.
const LANE_HEADER_TRIM = 8;
// Where a lane label starts inside its header, and what a lane's colour dot
// costs it. Shared by the drawing and by the measurement that reserves room for
// the collapsed-lane chip ribbon — if they drift, the ribbon starts in the
// wrong place.
const LANE_LABEL_X = 10;
const LANE_DOT_ADVANCE = 14;
const LANE_LABEL_BASELINE = 20;
const COLLAPSED_LANE_FONT_SIZE = 10;
const LANE_FONT_SIZE = 12;

function drawSwimlaneIcon(
  parent: D3Sel,
  x: number,
  y: number,
  isActive: boolean,
  palette: PaletteColors
): D3Sel {
  const iconG = parent
    .append('g')
    .attr('class', 'kanban-swimlane-icon')
    .attr('transform', `translate(${x}, ${y})`);

  // Transparent hit area so the whole icon (not just the 2px bars) is clickable
  iconG
    .append('rect')
    .attr('x', -5)
    .attr('y', -5)
    .attr('width', 22)
    .attr('height', 18)
    .attr('fill', 'transparent');

  const color = isActive ? palette.primary : palette.textMuted;
  const opacity = isActive ? 1 : 0.35;
  const barWidths = [8, 12, 6];
  const barH = 2;
  const gap = 3;

  for (let i = 0; i < barWidths.length; i++) {
    iconG
      .append('rect')
      .attr('x', 0)
      .attr('y', i * gap)
      .attr('width', barWidths[i]!)
      .attr('height', barH)
      .attr('rx', 1)
      .attr('fill', color)
      .attr('opacity', opacity);
  }

  return iconG;
}

interface SwimlaneBucket {
  laneName: string;
  laneColor?: string;
  isFallback: boolean;
  cellsByColumn: Record<string, KanbanCard[]>;
}

function bucketCardsBySwimlane(
  columns: KanbanColumn[],
  swimlaneGroup: KanbanTagGroup
): SwimlaneBucket[] {
  const tagKey = tagAttrKey(swimlaneGroup.name);
  const buckets = new Map<string, SwimlaneBucket>();

  // Seed lanes from declaration order
  for (const entry of swimlaneGroup.entries) {
    buckets.set(entry.value.toLowerCase(), {
      laneName: entry.value,
      laneColor: entry.color,
      isFallback: false,
      cellsByColumn: {},
    });
  }

  const fallbackKey = `__no_${tagKey}__`;

  for (const col of columns) {
    for (const card of col.cards) {
      const raw = ownValue(card.tags, tagKey) ?? swimlaneGroup.defaultValue;
      let bucketKey: string;
      if (raw && buckets.has(raw.toLowerCase())) {
        bucketKey = raw.toLowerCase();
      } else {
        if (!buckets.has(fallbackKey)) {
          buckets.set(fallbackKey, {
            laneName: `No ${swimlaneGroup.name}`,
            isFallback: true,
            cellsByColumn: {},
          });
        }
        bucketKey = fallbackKey;
      }
      const bucket = buckets.get(bucketKey)!;
      (bucket.cellsByColumn[col.id] ??= []).push(card);
    }
  }

  // Drop empty seeded lanes that have no cards (and aren't fallback).
  // Phase A choice: keep entries even if empty so users see the structure.
  return Array.from(buckets.values());
}

interface SwimlaneCellLayout {
  column: KanbanColumn;
  cards: KanbanCard[];
  cardLayouts: CardLayout[];
}

interface SwimlaneLaneLayout {
  bucket: SwimlaneBucket;
  y: number;
  height: number;
  cells: SwimlaneCellLayout[];
  /** Per-value counts for a COLLAPSED lane; empty for an expanded one and when
   *  no tag group is active. */
  chips: CollapsedChip[];
}

/** The scaled chip geometry the collapsed-lane ribbon needs, passed as one
 *  object rather than five more positional parameters. */
interface CollapsedChipStyle {
  height: number;
  gap: number;
  inset: number;
  radius: number;
  nameGap: number;
  fontSize: number;
}

interface SwimlaneBoardLayout {
  columnXs: { column: KanbanColumn; x: number; width: number }[];
  lanes: SwimlaneLaneLayout[];
  totalWidth: number;
  totalHeight: number;
  startY: number;
  /** The lane header's width AFTER any growth to clear the chip ribbon — the
   *  columns start at this, so the renderer must use it and not the constant. */
  laneHeaderWidth: number;
  /** The ribbon's shared start x (relative to the lane header's own origin),
   *  the uniform chip width, and how many slots the header was grown for. */
  laneChips: { startX: number; chipWidth: number; slots: number };
}

/**
 * Each detail source line wraps on its own to the card's inner width (the
 * preview keeps them separate). Shared by height and drawing so they agree
 * on the line count (#2488). Markup stays in the returned lines.
 */
function wrapCardDetails(
  details: readonly string[],
  fontSize: number,
  innerWidth: number
): string[] {
  if (!Number.isFinite(innerWidth)) return [...details];
  return details.flatMap((d) => wrapTextToWidth(d, fontSize, innerWidth));
}

function computeCardHeight(
  card: KanbanCard,
  tagGroups: readonly KanbanTagGroup[],
  hiddenMetaGroups?: string[],
  sCardSeparatorGap = CARD_SEPARATOR_GAP,
  sCardPaddingY = CARD_PADDING_Y,
  sCardMetaLineHeight = CARD_META_LINE_HEIGHT,
  sCardHeaderHeight = CARD_HEADER_HEIGHT,
  sCardMetaFontSize = CARD_META_FONT_SIZE,
  innerWidth = Infinity
) {
  const tagMeta = resolveCardTagMeta(card, tagGroups, hiddenMetaGroups);
  const detailLines = wrapCardDetails(
    card.details,
    sCardMetaFontSize,
    innerWidth
  ).length;
  const metaCount = tagMeta.length + detailLines;
  const metaHeight =
    metaCount > 0
      ? sCardSeparatorGap +
        1 +
        sCardPaddingY +
        metaContentHeight(
          tagMeta,
          detailLines,
          sCardMetaFontSize,
          sCardMetaLineHeight,
          innerWidth
        )
      : 0;
  return (
    sCardHeaderHeight +
    cardTitleExtra(card.title, sCardHeaderHeight) +
    sCardPaddingY +
    metaHeight
  );
}

function computeSwimlaneLayout(
  parsed: ParsedKanban,
  buckets: SwimlaneBucket[],
  baseLayout: { columns: ColumnLayout[] },
  collapsedLanes?: Set<string>,
  collapsedColumns?: Set<string>,
  hiddenMetaGroups?: string[],
  sDiagramPadding = DIAGRAM_PADDING,
  sTitleHeight = TITLE_HEIGHT,
  sLaneHeaderWidth = LANE_HEADER_WIDTH,
  sColumnGap = COLUMN_GAP,
  sCollapsedColumnWidth = COLLAPSED_COLUMN_WIDTH,
  sColumnHeaderHeight = COLUMN_HEADER_HEIGHT,
  sColumnPadding = COLUMN_PADDING,
  sCardHeaderHeight = CARD_HEADER_HEIGHT,
  sCardPaddingY = CARD_PADDING_Y,
  sCardGap = CARD_GAP,
  sCollapsedLaneHeight = COLLAPSED_LANE_HEIGHT,
  sLaneGap = LANE_GAP,
  sCardSeparatorGap = CARD_SEPARATOR_GAP,
  sCardMetaLineHeight = CARD_META_LINE_HEIGHT,
  activeGroup?: KanbanTagGroup,
  chipStyle?: CollapsedChipStyle,
  sCardMetaFontSize = CARD_META_FONT_SIZE,
  sCardPaddingX = CARD_PADDING_X
): SwimlaneBoardLayout {
  const headerHeight =
    parsed.title && parsed.options['no-title'] !== 'on' ? sTitleHeight + 8 : 0;
  const startY = sDiagramPadding + headerHeight;

  // A collapsed lane drew its name, its total and a per-column count, and
  // nothing about the KIND of work behind it — the gap a collapsed column had
  // until #266, turned ninety degrees (#278). The chips ride in the lane header
  // beside the name, so the header has to be wide enough to hold the widest
  // label plus the ribbon. That is the mirror image of the column case, where
  // the board's one shared HEIGHT had to be raised or the chips fell outside
  // the well and were dropped with no error at all.
  const laneChipsByLane = new Map<string, CollapsedChip[]>();
  let chipStartX = 0;
  let chipWidth = 0;
  let chipSlots = 0;
  if (activeGroup && chipStyle) {
    let widestLabel = 0;
    for (const bucket of buckets) {
      if (!(collapsedLanes?.has(bucket.laneName) ?? false)) continue;
      const cards = Object.values(bucket.cellsByColumn).flat();
      const chips = collapsedChips(cards, activeGroup);
      if (chips.length === 0) continue;
      laneChipsByLane.set(bucket.laneName, chips);
      chipSlots = Math.max(chipSlots, chips.length);
      widestLabel = Math.max(
        widestLabel,
        LANE_LABEL_X +
          (bucket.laneColor ? LANE_DOT_ADVANCE : 0) +
          measureText(
            collapsedLaneLabel(bucket.laneName, cards.length),
            COLLAPSED_LANE_FONT_SIZE
          )
      );
    }
    // Bounded the same way the column stack is: a collapse is meant to be
    // CHEAP, and past this the ribbon ends in a +N mark rather than reading as
    // a complete count of the values present.
    chipSlots = Math.min(chipSlots, COLLAPSED_CHIP_MAX_SLOTS);
    if (chipSlots > 0) {
      let widestChipLabel = 0;
      for (const chips of laneChipsByLane.values()) {
        const shown = chips.length > chipSlots ? chipSlots - 1 : chips.length;
        for (let i = 0; i < shown; i++) {
          widestChipLabel = Math.max(
            widestChipLabel,
            measureText(String(chips[i]!.count), chipStyle.fontSize, {
              bold: true,
            })
          );
        }
        if (chips.length > shown) {
          widestChipLabel = Math.max(
            widestChipLabel,
            measureText(`+${chips.length - shown}`, chipStyle.fontSize, {
              bold: true,
            })
          );
        }
      }
      chipWidth = Math.max(
        COLLAPSED_CHIP_MIN_WIDTH,
        widestChipLabel + COLLAPSED_CHIP_LABEL_PADDING
      );
      chipStartX = widestLabel + chipStyle.nameGap;
    }
  }
  const ribbonWidth =
    chipSlots > 0
      ? chipSlots * chipWidth + (chipSlots - 1) * (chipStyle?.gap ?? 0)
      : 0;
  // Grow rather than clip: a lane header too narrow for its ribbon would drop
  // chips off its right edge silently, which is the column bug wearing the
  // other axis.
  const laneHeaderWidth =
    ribbonWidth > 0
      ? Math.max(
          sLaneHeaderWidth,
          chipStartX + ribbonWidth + (chipStyle?.inset ?? 0) + LANE_HEADER_TRIM
        )
      : sLaneHeaderWidth;

  const columnXs: SwimlaneBoardLayout['columnXs'] = [];
  let currentX = sDiagramPadding + laneHeaderWidth;
  for (const col of baseLayout.columns) {
    const isColCollapsed = collapsedColumns?.has(col.column.id) ?? false;
    const w = isColCollapsed ? sCollapsedColumnWidth : col.width;
    columnXs.push({ column: col.column, x: currentX, width: w });
    currentX += w + sColumnGap;
  }
  const totalWidth = currentX - sColumnGap + sDiagramPadding;

  const lanes: SwimlaneLaneLayout[] = [];
  let laneY = startY + sColumnHeaderHeight + sColumnPadding;
  const minCellH = sCardHeaderHeight + sCardPaddingY + sCardGap;

  for (const bucket of buckets) {
    const isLaneCollapsed = collapsedLanes?.has(bucket.laneName) ?? false;

    if (isLaneCollapsed) {
      const cells: SwimlaneCellLayout[] = columnXs.map((colInfo) => ({
        column: colInfo.column,
        cards: bucket.cellsByColumn[colInfo.column.id] ?? [],
        cardLayouts: [],
      }));
      lanes.push({
        bucket,
        y: laneY,
        height: sCollapsedLaneHeight,
        cells,
        chips: laneChipsByLane.get(bucket.laneName) ?? [],
      });
      laneY += sCollapsedLaneHeight + sLaneGap;
      continue;
    }

    let maxCellH = minCellH;
    const cellsTmp: { column: KanbanColumn; cards: KanbanCard[]; h: number }[] =
      [];

    for (const colInfo of columnXs) {
      const isColCollapsed = collapsedColumns?.has(colInfo.column.id) ?? false;
      const cards = bucket.cellsByColumn[colInfo.column.id] ?? [];
      if (isColCollapsed) {
        cellsTmp.push({ column: colInfo.column, cards, h: 0 });
        continue;
      }
      let h = 0;
      for (const c of cards) {
        h +=
          computeCardHeight(
            c,
            parsed.tagGroups,
            hiddenMetaGroups,
            sCardSeparatorGap,
            sCardPaddingY,
            sCardMetaLineHeight,
            sCardHeaderHeight,
            sCardMetaFontSize,
            colInfo.width - sColumnPadding * 2 - sCardPaddingX * 2
          ) + sCardGap;
      }
      h = Math.max(h - (cards.length > 0 ? sCardGap : 0), 0);
      cellsTmp.push({ column: colInfo.column, cards, h });
      if (h > maxCellH) maxCellH = h;
    }

    const laneHeight = Math.max(maxCellH, minCellH);

    const cells: SwimlaneCellLayout[] = cellsTmp.map((tmp, i) => {
      const colInfo = columnXs[i]!;
      const isColCollapsed = collapsedColumns?.has(colInfo.column.id) ?? false;
      if (isColCollapsed) {
        return { column: tmp.column, cards: tmp.cards, cardLayouts: [] };
      }
      const cardLayouts: CardLayout[] = [];
      let cy = 0;
      for (const card of tmp.cards) {
        const ch = computeCardHeight(
          card,
          parsed.tagGroups,
          hiddenMetaGroups,
          sCardSeparatorGap,
          sCardPaddingY,
          sCardMetaLineHeight,
          sCardHeaderHeight,
          sCardMetaFontSize,
          colInfo.width - sColumnPadding * 2 - sCardPaddingX * 2
        );
        cardLayouts.push({
          x: colInfo.x + sColumnPadding,
          y: laneY + cy,
          width: colInfo.width - sColumnPadding * 2,
          height: ch,
          card,
        });
        cy += ch + sCardGap;
      }
      return { column: tmp.column, cards: tmp.cards, cardLayouts };
    });

    lanes.push({ bucket, y: laneY, height: laneHeight, cells, chips: [] });
    laneY += laneHeight + sLaneGap;
  }

  const totalHeight = laneY - sLaneGap + sColumnPadding + sDiagramPadding;

  return {
    columnXs,
    lanes,
    totalWidth,
    totalHeight,
    startY,
    laneHeaderWidth,
    laneChips: { startX: chipStartX, chipWidth, slots: chipSlots },
  };
}

function renderSwimlaneBoard(
  svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>,
  parsed: ParsedKanban,
  baseLayout: {
    columns: ColumnLayout[];
    totalWidth: number;
    totalHeight: number;
  },
  swimlaneGroup: KanbanTagGroup,
  palette: PaletteColors,
  isDark: boolean,
  activeTagGroup: string | null,
  collapsedLanes?: Set<string>,
  collapsedColumns?: Set<string>,
  hiddenMetaGroups?: string[],
  sDiagramPadding = DIAGRAM_PADDING,
  sTitleHeight = TITLE_HEIGHT,
  sLaneHeaderWidth = LANE_HEADER_WIDTH,
  sColumnGap = COLUMN_GAP,
  sCollapsedColumnWidth = COLLAPSED_COLUMN_WIDTH,
  sColumnHeaderHeight = COLUMN_HEADER_HEIGHT,
  sColumnPadding = COLUMN_PADDING,
  sCardHeaderHeight = CARD_HEADER_HEIGHT,
  sCardPaddingY = CARD_PADDING_Y,
  sCardGap = CARD_GAP,
  sCollapsedLaneHeight = COLLAPSED_LANE_HEIGHT,
  sLaneGap = LANE_GAP,
  sCardSeparatorGap = CARD_SEPARATOR_GAP,
  sCardMetaLineHeight = CARD_META_LINE_HEIGHT,
  sColumnHeaderFontSize = COLUMN_HEADER_FONT_SIZE,
  sColumnRadius = COLUMN_RADIUS,
  sColumnHeaderRadius = COLUMN_HEADER_RADIUS,
  sWipFontSize = WIP_FONT_SIZE,
  sCardRadius = CARD_RADIUS,
  sCardPaddingX = CARD_PADDING_X,
  sCardStrokeWidth = CARD_STROKE_WIDTH,
  sCardTitleFontSize = CARD_TITLE_FONT_SIZE,
  sCardMetaFontSize = CARD_META_FONT_SIZE,
  chipStyle: CollapsedChipStyle = {
    height: COLLAPSED_CHIP_HEIGHT,
    gap: COLLAPSED_CHIP_GAP,
    inset: COLLAPSED_CHIP_INSET,
    radius: COLLAPSED_CHIP_RADIUS,
    nameGap: COLLAPSED_NAME_GAP,
    fontSize: CARD_META_FONT_SIZE,
  }
): void {
  const visibleColumns = parsed.columns.filter((c) => !isArchiveColumn(c.name));
  const buckets = bucketCardsBySwimlane(visibleColumns, swimlaneGroup);
  const fillMode = fillModeFromOptions(parsed.options);
  const baseBg = themeBaseBg(palette, isDark);
  // No ribbon when the active group IS the lane group: every card in a lane
  // carries that lane's value, so the chips would be one chip repeating the
  // total already printed beside the name, in the colour the lane dot already
  // shows. Silence is the honest rendering, and it costs the header no width.
  const activeGroup =
    activeTagGroup &&
    activeTagGroup.toLowerCase() !== swimlaneGroup.name.toLowerCase()
      ? parsed.tagGroups.find(
          (g) => g.name.toLowerCase() === activeTagGroup.toLowerCase()
        )
      : undefined;
  const grid = computeSwimlaneLayout(
    parsed,
    buckets,
    baseLayout,
    collapsedLanes,
    collapsedColumns,
    hiddenMetaGroups,
    sDiagramPadding,
    sTitleHeight,
    sLaneHeaderWidth,
    sColumnGap,
    sCollapsedColumnWidth,
    sColumnHeaderHeight,
    sColumnPadding,
    sCardHeaderHeight,
    sCardPaddingY,
    sCardGap,
    sCollapsedLaneHeight,
    sLaneGap,
    sCardSeparatorGap,
    sCardMetaLineHeight,
    activeGroup,
    chipStyle,
    sCardMetaFontSize,
    sCardPaddingX
  );

  const currentW = parseFloat(svg.attr('width') || '0');
  const currentH = parseFloat(svg.attr('height') || '0');
  if (grid.totalWidth > currentW) {
    svg.attr('width', grid.totalWidth);
    svg.attr(
      'viewBox',
      `0 0 ${grid.totalWidth} ${Math.max(currentH, grid.totalHeight)}`
    );
  }
  if (grid.totalHeight > currentH) {
    svg.attr('height', grid.totalHeight);
    svg.attr(
      'viewBox',
      `0 0 ${Math.max(currentW, grid.totalWidth)} ${grid.totalHeight}`
    );
  }

  const defaultColBg = isDark
    ? mix(palette.surface, palette.bg, 50)
    : mix(palette.surface, palette.bg, 30);
  const defaultColHeaderBg = isDark
    ? mix(palette.surface, palette.bg, 70)
    : mix(palette.surface, palette.bg, 50);

  for (const colInfo of grid.columnXs) {
    const col = colInfo.column;
    const isColCollapsed = collapsedColumns?.has(col.id) ?? false;
    const headerG = svg
      .append('g')
      .attr('class', 'kanban-column kanban-column-header')
      .attr('data-column-id', col.id)
      .attr('data-line-number', col.lineNumber);

    const colHeaderBg = col.color
      ? shapeFill(palette, col.color, isDark, { mode: fillMode })
      : defaultColHeaderBg;

    headerG
      .append('rect')
      .attr('x', colInfo.x)
      .attr('y', grid.startY)
      .attr('width', colInfo.width)
      .attr('height', sColumnHeaderHeight)
      .attr('rx', sColumnHeaderRadius)
      .attr('fill', colHeaderBg);

    if (isColCollapsed) {
      headerG
        .append('text')
        .attr('x', colInfo.x + colInfo.width / 2)
        .attr('y', grid.startY + sColumnHeaderHeight / 2)
        .attr('dominant-baseline', 'central')
        .attr('font-size', sWipFontSize)
        .attr('font-weight', 'bold')
        .attr('fill', palette.textMuted)
        .attr('text-anchor', 'middle')
        .text(String(col.cards.length));
    } else {
      headerG
        .append('text')
        .attr('x', colInfo.x + sColumnPadding)
        .attr('y', grid.startY + sColumnHeaderHeight / 2)
        .attr('dominant-baseline', 'central')
        .attr('font-size', sColumnHeaderFontSize)
        .attr('font-weight', 'bold')
        .attr('fill', palette.text)
        .text(col.name);

      const wipExceeded =
        col.wipLimit != null && col.cards.length > col.wipLimit;
      const badgeText =
        col.wipLimit != null
          ? `${col.cards.length}/${col.wipLimit}`
          : String(col.cards.length);
      headerG
        .append('text')
        .attr('x', colInfo.x + colInfo.width - sColumnPadding)
        .attr('y', grid.startY + sColumnHeaderHeight / 2)
        .attr('dominant-baseline', 'central')
        .attr('text-anchor', 'end')
        .attr('font-size', sWipFontSize)
        .attr('fill', wipExceeded ? palette.colors.red : palette.textMuted)
        .attr('font-weight', wipExceeded ? 'bold' : 'normal')
        .text(badgeText);
    }
  }

  for (const lane of grid.lanes) {
    const isLaneCollapsed = collapsedLanes?.has(lane.bucket.laneName) ?? false;
    const laneG = svg
      .append('g')
      .attr('class', 'kanban-lane')
      .attr('data-lane-name', lane.bucket.laneName);

    const headerG = laneG
      .append('g')
      .attr('class', 'kanban-lane-header')
      .attr(
        'transform',
        `translate(${sDiagramPadding}, ${lane.y - sColumnPadding})`
      );

    headerG
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', grid.laneHeaderWidth - LANE_HEADER_TRIM)
      .attr('height', lane.height + sColumnPadding * 2)
      .attr('rx', sColumnRadius)
      .attr('fill', defaultColBg);

    let labelX = LANE_LABEL_X;
    const totalCards = lane.cells.reduce((s, c) => s + c.cards.length, 0);
    if (lane.bucket.laneColor) {
      headerG
        .append('circle')
        .attr('cx', labelX + 4)
        .attr('cy', 16)
        .attr('r', 4)
        .attr('fill', lane.bucket.laneColor);
      labelX += LANE_DOT_ADVANCE;
    }

    if (isLaneCollapsed) {
      headerG
        .append('text')
        .attr('x', labelX)
        .attr('y', LANE_LABEL_BASELINE)
        .attr('font-size', COLLAPSED_LANE_FONT_SIZE)
        .attr('fill', palette.textMuted)
        .text(collapsedLaneLabel(lane.bucket.laneName, totalCards));
    } else {
      headerG
        .append('text')
        .attr('x', labelX)
        .attr('y', LANE_LABEL_BASELINE)
        .attr('font-size', LANE_FONT_SIZE)
        .attr('font-weight', 'bold')
        .attr('fill', lane.bucket.isFallback ? palette.textMuted : palette.text)
        .text(lane.bucket.laneName);
    }

    // The chip ribbon: one per value of the active tag group present in this
    // lane, tinted like the cards it stands for and carrying that value's
    // count. Every lane starts its ribbon at ONE shared x, set by the WIDEST
    // collapsed lane label — starting each under its own name would stagger the
    // ribbons and defeat the comparison they exist for.
    if (isLaneCollapsed && lane.chips.length > 0 && grid.laneChips.slots > 0) {
      const { startX, chipWidth, slots } = grid.laneChips;
      const shown =
        lane.chips.length > slots ? Math.max(0, slots - 1) : lane.chips.length;
      const hidden = lane.chips.length - shown;
      const step = chipWidth + chipStyle.gap;
      const chipY = LANE_LABEL_BASELINE - chipStyle.height / 2 - 4;
      const cg = headerG.append('g').attr('class', 'kanban-collapsed-chips');
      const drawChip = (
        index: number,
        fill: string,
        stroke: string,
        label: string,
        title: string
      ): void => {
        const chip = cg
          .append('g')
          .attr('class', 'kanban-collapsed-chip')
          .attr('data-tag-value', title);
        chip
          .append('rect')
          .attr('x', startX + index * step)
          .attr('y', chipY)
          .attr('width', chipWidth)
          .attr('height', chipStyle.height)
          .attr('rx', chipStyle.radius)
          .attr('fill', fill)
          .attr('stroke', stroke)
          .attr('stroke-width', 1);
        chip
          .append('text')
          .attr('x', startX + index * step + chipWidth / 2)
          .attr('y', chipY + chipStyle.height / 2)
          .attr('dominant-baseline', 'central')
          .attr('text-anchor', 'middle')
          .attr('font-size', chipStyle.fontSize)
          .attr('font-weight', 'bold')
          .attr(
            'fill',
            contrastText(fill, palette.textOnFillLight, palette.textOnFillDark)
          )
          .text(label);
      };
      for (let i = 0; i < shown; i++) {
        const chip = lane.chips[i]!;
        const intent = chip.color ?? palette.textMuted;
        drawChip(
          i,
          shapeFill(palette, intent, isDark, { mode: fillMode }),
          intent,
          String(chip.count),
          chip.value
        );
      }
      if (hidden > 0 && shown < slots) {
        drawChip(
          shown,
          fillMode === 'outline' ? baseBg : defaultColHeaderBg,
          palette.textMuted,
          `+${hidden}`,
          `${hidden} more`
        );
      }
    }

    if (isLaneCollapsed) {
      for (const cell of lane.cells) {
        const isColCollapsed = collapsedColumns?.has(cell.column.id) ?? false;
        if (cell.cards.length > 0) {
          const colInfo = grid.columnXs.find(
            (c) => c.column.id === cell.column.id
          );
          if (!colInfo) continue;
          const placeholderBg = lane.bucket.laneColor
            ? mix(lane.bucket.laneColor, palette.bg, isDark ? 40 : 28)
            : mix(palette.textMuted, palette.bg, isDark ? 28 : 22);
          const pw = isColCollapsed
            ? sCollapsedColumnWidth - 8
            : colInfo.width - sColumnPadding * 2;
          laneG
            .append('rect')
            .attr('x', colInfo.x + (isColCollapsed ? 4 : sColumnPadding))
            .attr('y', lane.y)
            .attr('width', pw)
            .attr('height', 18)
            .attr('rx', 4)
            .attr('fill', placeholderBg);
          laneG
            .append('text')
            .attr(
              'x',
              colInfo.x + (isColCollapsed ? 4 : sColumnPadding) + pw / 2
            )
            .attr('y', lane.y + 13)
            .attr('font-size', sWipFontSize)
            .attr('font-weight', 'bold')
            .attr('fill', palette.textMuted)
            .attr('text-anchor', 'middle')
            .text(String(cell.cards.length));
        }
      }
    }

    laneG
      .append('line')
      .attr('x1', sDiagramPadding + grid.laneHeaderWidth)
      .attr('x2', grid.totalWidth - sDiagramPadding)
      .attr('y1', lane.y + lane.height + sColumnPadding)
      .attr('y2', lane.y + lane.height + sColumnPadding)
      .attr('stroke', palette.border ?? palette.textMuted)
      .attr('stroke-opacity', 0.4)
      .attr('stroke-width', 1);

    if (!isLaneCollapsed) {
      for (const cell of lane.cells) {
        const isColCollapsed = collapsedColumns?.has(cell.column.id) ?? false;
        if (isColCollapsed && cell.cards.length > 0) {
          const colInfo = grid.columnXs.find(
            (c) => c.column.id === cell.column.id
          );
          if (colInfo) {
            const placeholderBg = lane.bucket.laneColor
              ? mix(lane.bucket.laneColor, palette.bg, isDark ? 40 : 28)
              : mix(palette.textMuted, palette.bg, isDark ? 28 : 22);
            laneG
              .append('rect')
              .attr('x', colInfo.x + 4)
              .attr('y', lane.y)
              .attr('width', sCollapsedColumnWidth - 8)
              .attr('height', 22)
              .attr('rx', 4)
              .attr('fill', placeholderBg);
            laneG
              .append('text')
              .attr('x', colInfo.x + sCollapsedColumnWidth / 2)
              .attr('y', lane.y + 16)
              .attr('font-size', sWipFontSize)
              .attr('font-weight', 'bold')
              .attr('fill', palette.textMuted)
              .attr('text-anchor', 'middle')
              .text(String(cell.cards.length));
          }
          continue;
        }
        for (const cardLayout of cell.cardLayouts) {
          renderSwimlaneCard(
            laneG,
            cardLayout,
            parsed.tagGroups,
            activeTagGroup,
            palette,
            isDark,
            hiddenMetaGroups,
            fillMode,
            sCardRadius,
            sCardPaddingX,
            sCardPaddingY,
            sCardStrokeWidth,
            sCardTitleFontSize,
            sCardMetaFontSize,
            sCardHeaderHeight,
            sCardSeparatorGap,
            sCardMetaLineHeight
          );
        }
      }
    }
  }
}

function renderSwimlaneCard(
  parent: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  cardLayout: CardLayout,
  tagGroups: readonly KanbanTagGroup[],
  activeTagGroup: string | null,
  palette: PaletteColors,
  isDark: boolean,
  hiddenMetaGroups?: string[],
  fillMode?: 'solid' | 'outline',
  sCardRadius = CARD_RADIUS,
  sCardPaddingX = CARD_PADDING_X,
  sCardPaddingY = CARD_PADDING_Y,
  sCardStrokeWidth = CARD_STROKE_WIDTH,
  sCardTitleFontSize = CARD_TITLE_FONT_SIZE,
  sCardMetaFontSize = CARD_META_FONT_SIZE,
  sCardHeaderHeight = CARD_HEADER_HEIGHT,
  sCardSeparatorGap = CARD_SEPARATOR_GAP,
  sCardMetaLineHeight = CARD_META_LINE_HEIGHT
): void {
  const card = cardLayout.card;
  const resolvedColor = resolveCardTagColor(card, tagGroups, activeTagGroup);
  const tagMeta = resolveCardTagMeta(card, tagGroups, hiddenMetaGroups);
  const hasMeta = tagMeta.length > 0 || card.details.length > 0;

  const cardFill = shapeFill(
    palette,
    resolvedColor ?? palette.primary,
    isDark,
    { mode: fillMode }
  );
  const cardStroke = resolvedColor ?? palette.textMuted;
  const onCardText = contrastText(
    cardFill,
    palette.textOnFillLight,
    palette.textOnFillDark
  );

  const cg = parent
    .append('g')
    .attr('class', 'kanban-card')
    .attr('data-card-id', card.id)
    .attr('data-line-number', card.lineNumber);

  if (activeTagGroup) {
    const tagKey = tagAttrKey(activeTagGroup);
    const group = tagGroups.find((tg) => tagAttrKey(tg.name) === tagKey);
    const value = ownValue(card.tags, tagKey) ?? group?.defaultValue;
    if (value) {
      cg.attr(`data-tag-${tagAttrKey(tagKey)}`, value.toLowerCase());
    }
  }

  const cx = cardLayout.x;
  const cy = cardLayout.y;

  const separatorY = drawCardFace(
    cg,
    { x: cx, y: cy, width: cardLayout.width, height: cardLayout.height },
    card.title,
    { fill: cardFill, stroke: cardStroke, text: onCardText },
    palette,
    {
      radius: sCardRadius,
      strokeWidth: sCardStrokeWidth,
      paddingX: sCardPaddingX,
      paddingY: sCardPaddingY,
      titleFontSize: sCardTitleFontSize,
      headerHeight: sCardHeaderHeight,
    }
  );

  if (hasMeta) {
    cg.append('line')
      .attr('x1', cx)
      .attr('y1', separatorY)
      .attr('x2', cx + cardLayout.width)
      .attr('y2', separatorY)
      .attr('stroke', cardStroke)
      .attr('stroke-opacity', 0.3)
      .attr('stroke-width', 1);

    let metaY =
      drawCardChips(
        cg,
        tagMeta,
        cx + sCardPaddingX,
        separatorY + sCardSeparatorGap + 2,
        cardLayout.width - sCardPaddingX * 2,
        sCardMetaFontSize,
        sCardMetaLineHeight,
        cardFill,
        palette
      ) + sCardMetaFontSize;

    for (const detail of wrapCardDetails(
      card.details,
      sCardMetaFontSize,
      cardLayout.width - sCardPaddingX * 2
    )) {
      const detailEl = cg
        .append('text')
        .attr('x', cx + sCardPaddingX)
        .attr('y', metaY)
        .attr('font-size', sCardMetaFontSize)
        .attr('fill', palette.textMuted);
      renderInlineText(detailEl, detail, palette, sCardMetaFontSize);
      metaY += sCardMetaLineHeight;
    }
  }

  applyCardTreatments(cg, card, tagGroups, activeTagGroup, sCardStrokeWidth);
}

/**
 * Tag treatments (#2965): only the active group's value draws them. The title
 * is normal weight, so `bold` thickens the border and bolds the title; `struck`
 * strikes the title; `faded` fades the card's children (never the card, whose
 * opacity the legend hover owns).
 */
function applyCardTreatments(
  cg: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  card: KanbanCard,
  tagGroups: readonly KanbanTagGroup[],
  activeTagGroup: string | null,
  plainStrokeWidth: number
): void {
  const treat = treatmentsFor(card.tags, tagGroups, activeTagGroup);
  if (!treat.any) return;
  const box = cg.select<SVGRectElement>(':scope > rect');
  if (treat.bold) box.attr('stroke-width', boldStrokeWidth(plainStrokeWidth));
  if (treat.dashed) box.attr('stroke-dasharray', DASHED_TREATMENT_DASH);
  styleLabel(cg.select<SVGTextElement>(':scope > text'), treat);
  if (treat.faded) fadeChildren(cg);
}
