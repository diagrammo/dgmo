// ============================================================
// Sitemap Diagram Layout Engine — page tree (#1861)
// ============================================================

import {
  HEADER_HEIGHT,
  LABEL_FONT_SIZE,
  META_FONT_SIZE,
  META_LINE_HEIGHT,
  SEPARATOR_GAP,
} from '../utils/visual-conventions';
import { tagAttrKey } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import type { ParsedSitemap, SitemapNode } from './types';
import type { TagGroup } from '../utils/tag-groups';
import {
  resolveTagColor,
  injectDefaultTagMetadata,
  UNTAGGED_TAG_COLOR,
} from '../utils/tag-groups';
import {
  LEGEND_PILL_FONT_SIZE,
  LEGEND_ENTRY_FONT_SIZE,
  LEGEND_HEIGHT,
  LEGEND_PILL_PAD,
  LEGEND_CAPSULE_PAD,
  LEGEND_DOT_R,
  LEGEND_ENTRY_DOT_GAP,
  LEGEND_ENTRY_TRAIL,
  LEGEND_GROUP_GAP,
  measureLegendText,
} from '../utils/legend-constants';
import { measureText } from '../utils/text-measure';

import { chipGap, chipHeight, chipRows, chipWidth } from '../utils/chips';
import { ownValue } from '../utils/own-key';

// ============================================================
// Types
// ============================================================

export interface SitemapLayoutNode {
  readonly id: string;
  readonly label: string;
  readonly metadata: Readonly<Record<string, string>>;
  /** Original (unfiltered) metadata for tag-based coloring and hover dimming */
  readonly tagMetadata: Readonly<Record<string, string>>;
  readonly description?: readonly string[];
  readonly isContainer: boolean;
  readonly lineNumber: number;
  readonly color?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Count of hidden descendants when collapsed */
  readonly hiddenCount?: number;
  /** True if node has children (expanded or collapsed) — drives toggle UI */
  readonly hasChildren?: boolean;
  /**
   * Set on a group drawn as a box around its pages (#2554): the height of its
   * title band. `height` is then the whole box.
   */
  readonly headerHeight?: number;
  /** 1-based position inside a `steps` group (#1861) */
  readonly step?: number;
  /**
   * Ids a hover on this card lights (#2312): itself, both ends of every drawn
   * edge touching it, and its drawn children (a section or root lights the
   * pages under it).
   */
  readonly neighbors: readonly string[];
}

export interface SitemapLayoutEdge {
  readonly sourceId: string;
  readonly targetId: string;
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly label?: string;
  readonly lineNumber: number;
  /**
   * What drew the line (#1861): `tree` is indentation (grey elbow, no head),
   * `step` joins consecutive pages of a `steps` group (bold, arrow), `link`
   * is a written `-label->` arrow (thin dashed curve over the tree).
   */
  readonly kind: 'tree' | 'step' | 'link';
}

export interface SitemapLegendEntry {
  readonly value: string;
  readonly color: string;
}

export interface SitemapLegendGroup {
  readonly name: string;
  readonly alias?: string;
  readonly entries: readonly SitemapLegendEntry[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly minifiedWidth: number;
  readonly minifiedHeight: number;
}

export interface SitemapLayoutResult {
  readonly nodes: readonly SitemapLayoutNode[];
  readonly edges: readonly SitemapLayoutEdge[];
  readonly legend: readonly SitemapLegendGroup[];
  readonly width: number;
  readonly height: number;
}

function clipToRectBorder(
  cx: number,
  cy: number,
  w: number,
  h: number,
  tx: number,
  ty: number
): { x: number; y: number } {
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const hw = w / 2;
  const hh = h / 2;
  const sx = dx !== 0 ? hw / Math.abs(dx) : Infinity;
  const sy = dy !== 0 ? hh / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

// ============================================================
// Constants
// ============================================================

const CARD_H_PAD = 20;
const CARD_V_PAD = 10;
const MIN_CARD_WIDTH = 140;
export const MARGIN = 40;
// Page tree spacing (#1861).
/** Parent card bottom to child card top, in a spread or steps row. */
const TREE_V_GAP = 44;
/** Between sibling subtrees laid side by side. */
const TREE_H_GAP = 40;
/** Between the trees of a forest. */
const FOREST_GAP = 56;
/** A stacked column of leaf pages sits this far right of its parent's left edge. */
const STACK_INDENT = 28;
/** Vertical gap between cards in a stacked column. */
const STACK_GAP = 12;
/** Gap between consecutive pages of a `steps` group, long enough for its arrow. */
const STEP_GAP = 30;
// A group is a box that holds its pages (#2554).
/** Box edge to its pages, left, right and bottom. */
const BOX_PAD = 18;
/** Wider side padding when the box holds nested groups, for arrows that skip a step. */
const BOX_PAD_FORK = 34;
/** Box title band bottom to the first page. */
const BOX_HEAD_GAP = 6;
/** Last page of a box to its nested groups, long enough for a labelled arrow. */
const BOX_FORK_GAP = 56;
/** Between nested groups laid side by side (or stacked, direction-lr). */
const BOX_GAP = 24;
/** The box that holds every `global` page (#2564). Not a source node. */
export const GLOBAL_BOX_ID = '__sitemap-global';
const GLOBAL_BOX_LABEL = 'On every page';
/** A written arrow to a card this close below (or beside) is a short straight line. */
const NEAR_GAP = 150;
/** direction-lr: room over a box's row of pages for the arcs of links among them. */
const ROW_ARC_ROOM = 44;
/** direction-lr: parent card right edge to its children's left edge. */
const LR_H_GAP = 56;
/** direction-lr: between sibling subtrees stacked top to bottom. */
const LR_V_GAP = 16;
/** How far a cross-link bows off the straight line, at most. */
const LINK_BOW_MAX = 48;
/**
 * How far a link between two cards of one column bows past their right edge.
 * The label sits near the peak, so the bow clears the label; longer links bow
 * further, so arcs nest and their labels part, as in an arc diagram.
 */
function sideArcBow(label: string | undefined, dy: number): number {
  const labelW = label ? measureText(label, EDGE_LABEL_FONT_SIZE) + 10 : 0;
  return Math.max(36, labelW + 16) + Math.abs(dy) * SIDE_ARC_PER_PX;
}
/** Extra bow per px of vertical distance between the two cards. */
const SIDE_ARC_PER_PX = 0.22;
/** Where along a same-column link its arc peaks, from the source (0.5 = middle). */
const SIDE_ARC_LEAN = 0.3;
/** Edge label font size; the renderer draws labels at this size. */
export const EDGE_LABEL_FONT_SIZE = 11;

// Legend (kanban-style pills)

// ============================================================
// Helpers
// ============================================================

function filterMetadata(
  metadata: Record<string, string>,
  hiddenAttributes?: Set<string>
): Record<string, string> {
  if (!hiddenAttributes || hiddenAttributes.size === 0) return metadata;
  const filtered: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (!hiddenAttributes.has(key)) {
      filtered[key] = value;
    }
  }
  return filtered;
}

/** Chip values for a card, in metadata order (the renderer draws the same list). */
function chipValues(
  meta: Record<string, string>
): { label: string; value: string }[] {
  return Object.entries(meta).map(([label, value]) => ({ label, value }));
}

/**
 * Card width: the bold label, the description lines and the widest single
 * chip set the floor; chips wrap to the width (#1861, chips from #1862).
 */
function computeCardWidth(
  label: string,
  meta: Record<string, string>,
  descLines?: readonly string[]
): number {
  let maxContentWidth = measureText(label, LABEL_FONT_SIZE, { bold: true });
  for (const c of chipValues(meta)) {
    const w = chipWidth(c, META_FONT_SIZE);
    if (w > maxContentWidth) maxContentWidth = w;
  }
  if (descLines) {
    for (const dl of descLines) {
      const dlWidth = measureText(dl, META_FONT_SIZE);
      if (dlWidth > maxContentWidth) maxContentWidth = dlWidth;
    }
  }
  return Math.max(MIN_CARD_WIDTH, Math.ceil(maxContentWidth) + CARD_H_PAD * 2);
}

/** Height of the chip rows a card of `width` draws; 0 with no metadata. */
export function sitemapChipBlockHeight(
  meta: Record<string, string>,
  width: number
): number {
  const rows = chipRows(
    chipValues(meta),
    META_FONT_SIZE,
    META_LINE_HEIGHT,
    width - CARD_H_PAD
  ).length;
  if (rows === 0) return 0;
  return (
    rows * chipHeight(META_LINE_HEIGHT) + (rows - 1) * chipGap(META_LINE_HEIGHT)
  );
}

function computeCardHeight(
  meta: Record<string, string>,
  width: number,
  descLineCount = 0
): number {
  const chips = sitemapChipBlockHeight(meta, width);
  if (chips === 0 && descLineCount === 0) return HEADER_HEIGHT + CARD_V_PAD;
  const between = chips > 0 && descLineCount > 0 ? SEPARATOR_GAP : 0;
  return (
    HEADER_HEIGHT +
    SEPARATOR_GAP +
    chips +
    between +
    descLineCount * META_LINE_HEIGHT +
    CARD_V_PAD
  );
}

function resolveNodeColor(
  node: SitemapNode,
  tagGroups: readonly TagGroup[],
  activeGroupName: string | null
): string | undefined {
  // On a container the active tag group's value wins over the colour word
  // (§1.8); on a page the colour word wins.
  if (node.color && !node.isContainer) return node.color;
  const tagColor = resolveTagColor(
    node.metadata,
    [...tagGroups],
    activeGroupName,
    node.isContainer
  );
  if (tagColor && tagColor !== UNTAGGED_TAG_COLOR) return tagColor;
  return node.color ?? tagColor;
}

// ============================================================
// Legend
// ============================================================

function computeLegendGroups(
  tagGroups: readonly TagGroup[],
  usedValuesByGroup?: Map<string, Set<string>>
): Writable<SitemapLegendGroup>[] {
  const groups: Writable<SitemapLegendGroup>[] = [];

  for (const group of tagGroups) {
    if (group.entries.length === 0) continue;

    const usedValues = usedValuesByGroup?.get(tagAttrKey(group.name));
    const visibleEntries = usedValues
      ? group.entries.filter((e) => usedValues.has(e.value.toLowerCase()))
      : group.entries;
    if (visibleEntries.length === 0) continue;

    const pillWidth =
      measureLegendText(group.name, LEGEND_PILL_FONT_SIZE) + LEGEND_PILL_PAD;
    const minPillWidth = pillWidth;

    let entriesWidth = 0;
    for (const entry of visibleEntries) {
      entriesWidth +=
        LEGEND_DOT_R * 2 +
        LEGEND_ENTRY_DOT_GAP +
        measureLegendText(entry.value, LEGEND_ENTRY_FONT_SIZE) +
        LEGEND_ENTRY_TRAIL;
    }
    const capsuleWidth = LEGEND_CAPSULE_PAD * 2 + pillWidth + 4 + entriesWidth;

    groups.push({
      name: group.name,
      ...(group.alias !== undefined && { alias: group.alias }),
      entries: visibleEntries.map((e) => ({ value: e.value, color: e.color })),
      x: 0,
      y: 0,
      width: capsuleWidth,
      height: LEGEND_HEIGHT,
      minifiedWidth: minPillWidth,
      minifiedHeight: LEGEND_HEIGHT,
    });
  }

  return groups;
}

// ============================================================
// Flatten tree into page-node and container lists
// ============================================================

// ============================================================
// Layout — a page tree (#1861)
// ============================================================
//
// Indentation is the tree: a page's children, and a group's pages, hang
// under it joined by grey elbows. Top-level groups hang under the FIRST
// top-level page; each later top-level page starts its own tree beside it;
// with no top-level page the groups stand side by side. Written arrows never
// move a card — they are dashed `link` curves drawn over the finished tree.
//
// A page with only leaf children stacks them in an indented column (the org
// chart's compact leaf layout); one with deeper children spreads its subtrees
// side by side under a bus. direction-lr turns the tree on its side.
//
// A `[Group]` is a box that holds its pages (#2554). Down is order, across is
// choice: its pages stack down, and the groups nested in it sit side by side
// under them. `steps` changes the connector, never the direction: the pages
// are numbered and joined by bold `step` arrows. direction-lr swaps the two
// axes: pages run right, nested groups stack to their right.

interface TNode {
  src: SitemapNode;
  meta: Record<string, string>;
  fullMeta: Record<string, string>;
  w: number;
  h: number;
  kids: TNode[];
  subW: number;
  subH: number;
  x: number; // card left
  y: number; // card top
  step?: number;
  /** A group box's full height; `h` stays its title band. */
  boxH?: number;
}

type Pt = { x: number; y: number };

function buildTNode(
  node: SitemapNode,
  extraKids: readonly SitemapNode[],
  hiddenAttributes: Set<string> | undefined
): TNode {
  const meta = filterMetadata(node.metadata, hiddenAttributes);
  const w = computeCardWidth(node.label, meta, node.description);
  const kids = [...node.children, ...extraKids]
    .sort((a, b) => a.lineNumber - b.lineNumber)
    .map((k) => buildTNode(k, [], hiddenAttributes));
  return {
    src: node,
    meta,
    fullMeta: { ...node.metadata },
    w,
    h: computeCardHeight(meta, w, node.description?.length ?? 0),
    kids,
    subW: 0,
    subH: 0,
    x: 0,
    y: 0,
  };
}

const isStack = (n: TNode): boolean =>
  n.kids.length > 0 && n.kids.every((k) => k.kids.length === 0);

/** A group with something to hold; a folded or empty one stays a title card. */
const isBox = (n: TNode): boolean => n.src.isContainer && n.kids.length > 0;

/** Written links by source id, so a stacked column can reserve its arcs' room. */
type LinkIndex = ReadonlyMap<
  string,
  readonly { targetId: string; label?: string }[]
>;

/**
 * Room a stacked column needs right of its widest card for the side arcs of
 * links among its cards (see `linkPoints`), measured on the stacked offsets.
 */
function stackArcRoom(n: TNode, links: LinkIndex): number {
  const mid = new Map<string, number>();
  mid.set(n.src.id, n.h / 2);
  let y = n.h + STACK_GAP;
  for (const k of n.kids) {
    mid.set(k.src.id, y + k.h / 2);
    y += k.h + STACK_GAP;
  }
  let room = 0;
  for (const [id, ay] of mid)
    for (const l of links.get(id) ?? []) {
      const by = mid.get(l.targetId);
      if (by === undefined || l.targetId === id) continue;
      room = Math.max(room, sideArcBow(l.label, by - ay));
    }
  return room;
}

const sum = (xs: readonly number[], gap: number): number =>
  xs.reduce((a, x) => a + x, 0) + gap * Math.max(0, xs.length - 1);
const most = (xs: readonly number[]): number =>
  xs.length ? Math.max(...xs) : 0;
const fullH = (n: TNode): number => n.boxH ?? n.h;

interface BoxParts {
  pages: TNode[];
  subs: TNode[];
  gap: number;
  pad: number;
  fork: number;
  /** Room past the pages for the arcs of links among them. */
  arc: number;
}

function boxParts(n: TNode, links: LinkIndex, lr: boolean): BoxParts {
  // A page with child pages (only a `global` one can sit in a box, #2564) is
  // a small tree of its own, so it is placed like a nested group.
  const isSub = (k: TNode): boolean => k.src.isContainer || k.kids.length > 0;
  const pages = n.kids.filter((k) => !isSub(k));
  const subs = n.kids.filter(isSub);
  const gap = n.src.steps ? STEP_GAP : STACK_GAP;
  // Offsets of the pages along the box's order axis, for the arcs' reach.
  const mid = new Map<string, number>();
  let at = 0;
  for (const k of pages) {
    const len = lr ? k.w : k.h;
    mid.set(k.src.id, at + len / 2);
    at += len + gap;
  }
  let arc = 0;
  for (const [id, a] of mid)
    for (const l of links.get(id) ?? []) {
      const b = mid.get(l.targetId);
      if (b === undefined || l.targetId === id) continue;
      // A written arrow that repeats a step is not drawn (see layoutSitemap).
      if (
        n.src.steps &&
        l.label === undefined &&
        isNextPage(pages, id, l.targetId)
      )
        continue;
      arc = Math.max(arc, lr ? ROW_ARC_ROOM : sideArcBow(l.label, b - a));
    }
  return {
    pages,
    subs,
    gap,
    pad: subs.length > 0 ? BOX_PAD_FORK : BOX_PAD,
    fork: pages.length > 0 && subs.length > 0 ? BOX_FORK_GAP : 0,
    arc,
  };
}

const isNextPage = (pages: readonly TNode[], a: string, b: string): boolean => {
  const i = pages.findIndex((k) => k.src.id === a);
  return i >= 0 && pages[i + 1]?.src.id === b;
};

/** Size a group box and everything in it; to the tree it is then one card. */
function sizeBox(n: TNode, links: LinkIndex, lr: boolean): void {
  const p = boxParts(n, links, lr);
  for (const k of p.subs) {
    if (lr) sizeLR(k, links);
    else sizeTB(k, links);
  }
  for (const k of p.pages) {
    k.subW = k.w;
    k.subH = k.h;
  }
  let innerW: number;
  let innerH: number;
  if (lr) {
    const rowW = sum(
      p.pages.map((k) => k.w),
      p.gap
    );
    const rowH = most(p.pages.map((k) => k.h)) + p.arc;
    const colW = most(p.subs.map((k) => k.subW));
    const colH = sum(
      p.subs.map((k) => k.subH),
      BOX_GAP
    );
    innerW = rowW + p.fork + colW;
    innerH = Math.max(rowH, colH);
  } else {
    const colW = most(p.pages.map((k) => k.w)) + p.arc;
    const colH = sum(
      p.pages.map((k) => k.h),
      p.gap
    );
    const rowW = sum(
      p.subs.map((k) => k.subW),
      BOX_GAP
    );
    const rowH = most(p.subs.map((k) => k.subH));
    innerW = Math.max(colW, rowW);
    innerH = colH + p.fork + rowH;
  }
  n.w = Math.max(n.w, innerW + 2 * p.pad);
  n.boxH = n.h + BOX_HEAD_GAP + innerH + BOX_PAD;
  n.subW = n.w;
  n.subH = n.boxH;
}

function placeBox(
  n: TNode,
  left: number,
  top: number,
  links: LinkIndex,
  lr: boolean,
  edges: LEdge[]
): void {
  n.x = left;
  n.y = top;
  const p = boxParts(n, links, lr);
  const innerTop = top + n.h + BOX_HEAD_GAP;
  const innerH = fullH(n) - n.h - BOX_HEAD_GAP - BOX_PAD;
  const placeSub = (k: TNode, x: number, y: number): void => {
    if (lr) placeLR(k, x, y, links, edges);
    else placeTB(k, x, y, links, edges);
  };
  if (lr) {
    // Pages run right along the box's middle line; nested groups stack to
    // their right. Links among the pages arc above the row.
    const rowH = most(p.pages.map((k) => k.h));
    const midY = innerTop + p.arc + (innerH - p.arc) / 2;
    let x = left + p.pad;
    for (const k of p.pages) {
      k.x = x;
      k.y = Math.max(innerTop + p.arc, midY - rowH / 2) + (rowH - k.h) / 2;
      x += k.w + p.gap;
    }
    if (p.pages.length > 0) x += p.fork - p.gap;
    const colH = sum(
      p.subs.map((k) => k.subH),
      BOX_GAP
    );
    let y = innerTop + (innerH - colH) / 2;
    for (const k of p.subs) {
      placeSub(k, x, y);
      y += k.subH + BOX_GAP;
    }
  } else {
    // Pages stack down, centred in the room the arcs leave; nested groups
    // sit side by side under the last page.
    let y = innerTop;
    for (const k of p.pages) {
      k.x = left + (n.w - p.arc - k.w) / 2;
      k.y = y;
      y += k.h + p.gap;
    }
    if (p.pages.length > 0) y += p.fork - p.gap;
    const rowW = sum(
      p.subs.map((k) => k.subW),
      BOX_GAP
    );
    let x = left + (n.w - rowW) / 2;
    for (const k of p.subs) {
      placeSub(k, x, y);
      x += k.subW + BOX_GAP;
    }
  }
  if (n.src.steps) stepEdges(p.pages, edges, lr);
}

function sizeTB(n: TNode, links: LinkIndex): void {
  if (isBox(n)) return sizeBox(n, links, false);
  for (const k of n.kids) sizeTB(k, links);
  if (n.kids.length === 0) {
    n.subW = n.w;
    n.subH = n.h;
  } else if (isStack(n)) {
    n.subW = Math.max(
      n.w,
      STACK_INDENT +
        Math.max(...n.kids.map((k) => k.w)) +
        stackArcRoom(n, links)
    );
    n.subH = n.h + n.kids.reduce((s, k) => s + STACK_GAP + k.h, 0);
  } else {
    const rowW =
      n.kids.reduce((s, k) => s + k.subW, 0) + TREE_H_GAP * (n.kids.length - 1);
    n.subW = Math.max(n.w, rowW);
    n.subH = n.h + TREE_V_GAP + Math.max(...n.kids.map((k) => k.subH));
  }
}

function placeTB(
  n: TNode,
  left: number,
  top: number,
  links: LinkIndex,
  edges: LEdge[]
): void {
  if (isBox(n)) return placeBox(n, left, top, links, false, edges);
  n.y = top;
  if (n.kids.length === 0) {
    n.x = left;
    return;
  }
  if (isStack(n)) {
    n.x = left;
    const trunkX = left + STACK_INDENT / 2;
    let cy = top + n.h + STACK_GAP;
    for (const k of n.kids) {
      placeTB(k, left + STACK_INDENT, cy, links, edges);
      const my = k.y + k.h / 2;
      edges.push(
        treeEdge(n, k, [
          { x: trunkX, y: top + n.h },
          { x: trunkX, y: my },
          { x: k.x, y: my },
        ])
      );
      cy += k.h + STACK_GAP;
    }
    return;
  }
  const rowW =
    n.kids.reduce((s, k) => s + k.subW, 0) + TREE_H_GAP * (n.kids.length - 1);
  let cx = left + (n.subW - rowW) / 2;
  const rowTop = top + n.h + TREE_V_GAP;
  for (const k of n.kids) {
    placeTB(k, cx, rowTop, links, edges);
    cx += k.subW + TREE_H_GAP;
  }
  const first = n.kids[0]!;
  const last = n.kids[n.kids.length - 1]!;
  const centre = (first.x + first.w / 2 + last.x + last.w / 2) / 2;
  n.x = Math.min(Math.max(centre - n.w / 2, left), left + n.subW - n.w);
  const px = n.x + n.w / 2;
  const busY = top + n.h + TREE_V_GAP / 2;
  for (const k of n.kids) {
    const kx = k.x + k.w / 2;
    edges.push(
      treeEdge(
        n,
        k,
        Math.abs(kx - px) < 0.5
          ? [
              { x: px, y: top + n.h },
              { x: kx, y: k.y },
            ]
          : [
              { x: px, y: top + n.h },
              { x: px, y: busY },
              { x: kx, y: busY },
              { x: kx, y: k.y },
            ]
      )
    );
  }
}

function sizeLR(n: TNode, links: LinkIndex): void {
  if (isBox(n)) return sizeBox(n, links, true);
  for (const k of n.kids) sizeLR(k, links);
  if (n.kids.length === 0) {
    n.subW = n.w;
    n.subH = n.h;
  } else {
    const colH =
      n.kids.reduce((s, k) => s + k.subH, 0) + LR_V_GAP * (n.kids.length - 1);
    n.subW = n.w + LR_H_GAP + Math.max(...n.kids.map((k) => k.subW));
    n.subH = Math.max(n.h, colH);
  }
}

function placeLR(
  n: TNode,
  left: number,
  top: number,
  links: LinkIndex,
  edges: LEdge[]
): void {
  if (isBox(n)) return placeBox(n, left, top, links, true, edges);
  n.x = left;
  if (n.kids.length === 0) {
    n.y = top;
    return;
  }
  const kidLeft = left + n.w + LR_H_GAP;
  const colH =
    n.kids.reduce((s, k) => s + k.subH, 0) + LR_V_GAP * (n.kids.length - 1);
  let cy = top + (n.subH - colH) / 2;
  for (const k of n.kids) {
    placeLR(k, kidLeft, cy, links, edges);
    cy += k.subH + LR_V_GAP;
  }
  const first = n.kids[0]!;
  const last = n.kids[n.kids.length - 1]!;
  const centre = (first.y + fullH(first) / 2 + last.y + fullH(last) / 2) / 2;
  n.y = Math.min(Math.max(centre - n.h / 2, top), top + n.subH - n.h);
  const py = n.y + n.h / 2;
  const busX = left + n.w + LR_H_GAP / 2;
  for (const k of n.kids) {
    const ky = k.y + fullH(k) / 2;
    edges.push(
      treeEdge(
        n,
        k,
        Math.abs(ky - py) < 0.5
          ? [
              { x: left + n.w, y: py },
              { x: k.x, y: ky },
            ]
          : [
              { x: left + n.w, y: py },
              { x: busX, y: py },
              { x: busX, y: ky },
              { x: k.x, y: ky },
            ]
      )
    );
  }
}

interface LEdge {
  sourceId: string;
  targetId: string;
  points: Pt[];
  label?: string;
  lineNumber: number;
  kind: 'tree' | 'step' | 'link';
}

function treeEdge(n: TNode, k: TNode, points: Pt[]): LEdge {
  return {
    sourceId: n.src.id,
    targetId: k.src.id,
    points,
    lineNumber: k.src.lineNumber,
    kind: 'tree',
  };
}

/**
 * Number a `steps` group's pages and join each to the next with a bold arrow:
 * down the column, or along the row under direction-lr.
 */
function stepEdges(pages: readonly TNode[], edges: LEdge[], lr: boolean): void {
  pages.forEach((k, i) => {
    k.step = i + 1;
    const next = pages[i + 1];
    if (!next) return;
    const cx = k.x + k.w / 2;
    const cy = k.y + k.h / 2;
    edges.push({
      sourceId: k.src.id,
      targetId: next.src.id,
      points: lr
        ? [
            { x: k.x + k.w, y: cy },
            { x: next.x, y: cy },
          ]
        : [
            { x: cx, y: k.y + k.h },
            { x: cx, y: next.y },
          ],
      lineNumber: next.src.lineNumber,
      kind: 'step',
    });
  });
}

/** A card or a whole group box, as a written arrow sees it. */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  box: boolean;
}
const rectOf = (n: TNode): Rect => ({
  x: n.x,
  y: n.y,
  w: n.w,
  h: fullH(n),
  box: n.boxH !== undefined,
});
const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(Math.max(v, lo), hi);

/**
 * A written arrow between two cards' borders. The next thing down (or across)
 * gets a short straight line; an arrow that skips ahead leaves from the side of
 * its card and runs outside the column (#2554). Otherwise a gentle curve, bowed
 * to the right of its direction so A→B and B→A part. A self-link loops over
 * the card's top-right corner.
 */
function linkPoints(
  s: Rect,
  t: Rect,
  self: boolean,
  sameBox: boolean,
  label?: string
): Pt[] {
  if (self) {
    const r = s.x + s.w;
    const top = s.y;
    return [
      { x: r - 24, y: top },
      { x: r - 24, y: top - 20 },
      { x: r + 20, y: top - 20 },
      { x: r + 20, y: top + 14 },
      { x: r, y: top + 14 },
    ];
  }
  const xOverlap = Math.min(s.x + s.w, t.x + t.w) - Math.max(s.x, t.x);
  const yOverlap = Math.min(s.y + s.h, t.y + t.h) - Math.max(s.y, t.y);
  const scx = s.x + s.w / 2;
  const scy = s.y + s.h / 2;
  const tcx = t.x + t.w / 2;
  const tcy = t.y + t.h / 2;
  const weakX = xOverlap < 0.8 * Math.min(s.w, t.w);
  // Target below the source.
  if (t.y >= s.y + s.h) {
    const gap = t.y - (s.y + s.h);
    // Onto a group box under the card: straight down.
    if (t.box && xOverlap > 0) {
      const x = clamp(scx, t.x + 12, t.x + t.w - 12);
      return [
        { x, y: s.y + s.h },
        { x, y: t.y },
      ];
    }
    // Inside one top-level group: the fork under its pages.
    if (weakX && sameBox) {
      const side = tcx < scx ? -1 : 1;
      // The next row down: a short line from the near quarter of the card.
      if (gap < NEAR_GAP) {
        const a = { x: scx + side * s.w * 0.25, y: s.y + s.h };
        const b = { x: tcx, y: t.y };
        return [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b];
      }
      // Skipping ahead: out of the card's side, then down outside the column.
      const a = { x: side < 0 ? s.x : s.x + s.w, y: scy };
      const b = { x: tcx + side * t.w * 0.3, y: t.y };
      return [a, { x: b.x, y: a.y }, b];
    }
  }
  // Target beside the source, and one of them a group box or the next column.
  const sideGap = t.x >= s.x + s.w ? t.x - (s.x + s.w) : s.x - (t.x + t.w);
  if (sideGap >= 0 && sideGap < NEAR_GAP && yOverlap > 0 && (s.box || t.box)) {
    const y = clamp(
      s.box ? tcy : scy,
      Math.max(s.y, t.y) + 10,
      Math.min(s.y + s.h, t.y + t.h) - 10
    );
    return t.x > s.x
      ? [
          { x: s.x + s.w, y },
          { x: t.x, y },
        ]
      : [
          { x: s.x, y },
          { x: t.x + t.w, y },
        ];
  }
  // Cards in one column (a stacked list): arc out past their right edges,
  // so the link never squeezes through the gap between them.
  if (xOverlap > 0) {
    const ay = scy;
    const by = tcy;
    const r = Math.max(s.x + s.w, t.x + t.w);
    const bow = sideArcBow(label, by - ay);
    // The peak leans toward the source, so A→B and B→A between the same two
    // cards — otherwise one curve — part, and so do their labels.
    return [
      { x: s.x + s.w, y: ay },
      { x: r + bow, y: ay + (by - ay) * SIDE_ARC_LEAN },
      { x: t.x + t.w, y: by },
    ];
  }
  // Cards in one row (a row of pages, a row of groups): arc above for a
  // forward link and below for a back link.
  if (yOverlap > 0) {
    const forward = t.x > s.x;
    const edge = forward ? Math.min(s.y, t.y) : Math.max(s.y + s.h, t.y + t.h);
    const ay = forward ? s.y : s.y + s.h;
    const by = forward ? t.y : t.y + t.h;
    const bow = 26 + Math.abs(tcx - scx) * 0.06;
    return [
      { x: scx, y: ay },
      { x: (scx + tcx) / 2, y: edge + (forward ? -bow : bow) * 2 },
      { x: tcx, y: by },
    ];
  }
  const a = clipToRectBorder(scx, scy, s.w, s.h, tcx, tcy);
  const b = clipToRectBorder(tcx, tcy, t.w, t.h, scx, scy);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(LINK_BOW_MAX, len * 0.18);
  const mid = {
    x: (a.x + b.x) / 2 - (dy / len) * bow,
    y: (a.y + b.y) / 2 + (dx / len) * bow,
  };
  return [a, mid, b];
}

/**
 * Hover reach per drawn card (#2312): itself, the other end of every drawn edge
 * touching it (in or out, any kind), and its drawn children. Ids of cards not
 * drawn (inside a collapsed section) never appear.
 */
function sitemapNeighborSets(
  byId: ReadonlyMap<string, TNode>,
  edges: readonly { sourceId: string; targetId: string }[]
): Map<string, Set<string>> {
  const sets = new Map<string, Set<string>>();
  for (const [id, n] of byId) {
    const set = new Set<string>([id]);
    for (const k of n.kids) if (byId.has(k.src.id)) set.add(k.src.id);
    sets.set(id, set);
  }
  // A group box draws no line to what it holds, so the two reach each other by
  // rule, at any depth: a hovered page keeps every box around it lit, and a
  // hovered box lights everything inside it.
  const inside = (box: TNode, n: TNode): void => {
    for (const k of n.kids) {
      if (!byId.has(k.src.id)) continue;
      sets.get(k.src.id)!.add(box.src.id);
      sets.get(box.src.id)!.add(k.src.id);
      inside(box, k);
    }
  };
  for (const n of byId.values()) if (n.boxH !== undefined) inside(n, n);
  for (const e of edges) {
    if (!byId.has(e.sourceId) || !byId.has(e.targetId)) continue;
    sets.get(e.sourceId)!.add(e.targetId);
    sets.get(e.targetId)!.add(e.sourceId);
  }
  return sets;
}

export function layoutSitemap(
  parsed: ParsedSitemap,
  hiddenCounts?: Map<string, number>,
  activeTagGroup?: string | null,
  hiddenAttributes?: Set<string>,
  expandAllLegend?: boolean
): SitemapLayoutResult {
  if (parsed.roots.length === 0) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      width: 0,
      height: 0,
    };
  }

  // Inject default tag metadata
  const allNodes: SitemapNode[] = [];
  const collect = (node: SitemapNode) => {
    allNodes.push(node);
    for (const child of node.children) collect(child);
  };
  for (const root of parsed.roots) collect(root);
  injectDefaultTagMetadata(
    allNodes,
    parsed.tagGroups,
    (e) => (e as SitemapNode).isContainer
  );

  // Pages every page links to (#2564) leave the tree, wherever they were
  // written, for one box of their own.
  const globals: SitemapNode[] = [];
  const withoutGlobals = (nodes: readonly SitemapNode[]): SitemapNode[] =>
    nodes.flatMap((n) => {
      if (n.global) {
        globals.push(n);
        return [];
      }
      return [{ ...n, children: withoutGlobals(n.children) }];
    });
  const roots = withoutGlobals(parsed.roots);

  // The forest: top-level groups join the first top-level page.
  const firstPage = roots.find((r) => !r.isContainer);
  const topGroups = roots.filter((r) => r.isContainer);
  // A card never repeats the value its colour already shows: the active
  // group's chip is dropped like an eye-hidden one (#2312).
  const chipHidden = activeTagGroup
    ? new Set([...(hiddenAttributes ?? []), tagAttrKey(activeTagGroup)])
    : hiddenAttributes;
  const trees: TNode[] = firstPage
    ? roots
        .filter((r) => !r.isContainer)
        .map((r) => buildTNode(r, r === firstPage ? topGroups : [], chipHidden))
    : topGroups.map((g) => buildTNode(g, [], chipHidden));
  if (globals.length > 0)
    trees.push(
      buildTNode(
        {
          id: GLOBAL_BOX_ID,
          label: GLOBAL_BOX_LABEL,
          metadata: {},
          children: globals,
          parentId: null,
          isContainer: true,
          lineNumber: globals[0]!.lineNumber,
        },
        [],
        chipHidden
      )
    );

  const linkIndex = new Map<string, { targetId: string; label?: string }[]>();
  for (const e of parsed.edges) {
    const list = linkIndex.get(e.sourceId) ?? [];
    list.push({
      targetId: e.targetId,
      ...(e.label !== undefined && { label: e.label }),
    });
    linkIndex.set(e.sourceId, list);
  }

  const lr = parsed.direction === 'LR';
  const treeEdges: LEdge[] = [];
  let cursor = MARGIN;
  for (const t of trees) {
    if (lr) {
      sizeLR(t, linkIndex);
      placeLR(t, MARGIN, cursor, linkIndex, treeEdges);
      cursor += t.subH + FOREST_GAP;
    } else {
      sizeTB(t, linkIndex);
      placeTB(t, cursor, MARGIN, linkIndex, treeEdges);
      cursor += t.subW + FOREST_GAP;
    }
  }

  const byId = new Map<string, TNode>();
  /** The outermost group box each card sits in (a box is in itself). */
  const topBox = new Map<string, string>();
  const walk = (n: TNode, box?: string) => {
    byId.set(n.src.id, n);
    const inBox = box ?? (n.boxH !== undefined ? n.src.id : undefined);
    if (inBox !== undefined) topBox.set(n.src.id, inBox);
    n.kids.forEach((k) => walk(k, inBox));
  };
  trees.forEach((t) => walk(t));

  const stepPairs = new Set(
    treeEdges
      .filter((e) => e.kind === 'step')
      .map((e) => `${e.sourceId}\u0000${e.targetId}`)
  );
  const linkEdges: LEdge[] = [];
  for (const e of parsed.edges) {
    const s = byId.get(e.sourceId);
    const t = byId.get(e.targetId);
    if (!s || !t) continue;
    // The step arrow already says it: an unlabelled arrow to the next step
    // would only draw a second line over the bold one.
    if (
      e.label === undefined &&
      stepPairs.has(`${e.sourceId}\u0000${e.targetId}`)
    )
      continue;
    linkEdges.push({
      sourceId: e.sourceId,
      targetId: e.targetId,
      points: linkPoints(
        rectOf(s),
        rectOf(t),
        s === t,
        topBox.get(s.src.id) !== undefined &&
          topBox.get(s.src.id) === topBox.get(t.src.id),
        e.label
      ),
      ...(e.label !== undefined && { label: e.label }),
      lineNumber: e.lineNumber,
      kind: 'link',
    });
  }

  const layoutNodes: Writable<SitemapLayoutNode>[] = [];
  for (const n of byId.values()) {
    const node = n.src;
    const hc = hiddenCounts?.get(node.id);
    const resolvedColor = resolveNodeColor(
      node,
      parsed.tagGroups,
      activeTagGroup ?? null
    );
    layoutNodes.push({
      id: node.id,
      label: node.label,
      metadata: n.meta,
      tagMetadata: n.fullMeta,
      ...(node.description !== undefined && {
        description: [...node.description],
      }),
      isContainer: node.isContainer,
      lineNumber: node.lineNumber,
      ...(resolvedColor !== undefined && { color: resolvedColor }),
      x: n.x + n.w / 2,
      y: n.y,
      width: n.w,
      height: fullH(n),
      ...(n.boxH !== undefined && { headerHeight: n.h }),
      ...(hc !== undefined && { hiddenCount: hc }),
      // The "On every page" box is not in the source, so it cannot fold.
      ...(node.id !== GLOBAL_BOX_ID &&
        (node.children.length > 0 || (hc != null && hc > 0)) && {
          hasChildren: true,
        }),
      ...(n.step !== undefined && { step: n.step }),
      neighbors: [],
    });
  }
  // Tree lines under, steps over them, written links on top.
  const layoutEdges: SitemapLayoutEdge[] = [...treeEdges, ...linkEdges];
  const neighborSets = sitemapNeighborSets(byId, layoutEdges);
  for (const node of layoutNodes) {
    node.neighbors = [...(neighborSets.get(node.id) ?? [node.id])];
  }

  // Compute bounding box
  let totalWidth = 0;
  let totalHeight = 0;
  for (const node of layoutNodes) {
    totalWidth = Math.max(totalWidth, node.x + node.width / 2);
    totalHeight = Math.max(totalHeight, node.y + node.height);
  }
  for (const edge of layoutEdges) {
    for (const p of edge.points) {
      totalWidth = Math.max(totalWidth, p.x);
      totalHeight = Math.max(totalHeight, p.y);
    }
  }
  totalWidth += MARGIN;
  totalHeight += MARGIN;

  // Collect used tag values
  const usedValuesByGroup = new Map<string, Set<string>>();
  for (const group of parsed.tagGroups) {
    const key = tagAttrKey(group.name);
    const used = new Set<string>();
    const walk = (node: SitemapNode) => {
      const v = node.isContainer ? undefined : ownValue(node.metadata, key);
      if (v) used.add(v.toLowerCase());
      for (const child of node.children) walk(child);
    };
    for (const root of parsed.roots) walk(root);
    usedValuesByGroup.set(key, used);
  }

  // Legend
  const legendGroups = computeLegendGroups(parsed.tagGroups, usedValuesByGroup);

  const visibleGroups =
    activeTagGroup != null
      ? legendGroups.filter(
          (g) => g.name.toLowerCase() === activeTagGroup.toLowerCase()
        )
      : legendGroups;
  const allExpanded = expandAllLegend && activeTagGroup == null;
  const effectiveW = (g: SitemapLegendGroup) =>
    activeTagGroup != null || allExpanded ? g.width : g.minifiedWidth;

  if (visibleGroups.length > 0) {
    // Bottom position: horizontal row below chart content
    const legendShift = LEGEND_HEIGHT + LEGEND_GROUP_GAP;

    const totalGroupsWidth =
      visibleGroups.reduce((s, g) => s + effectiveW(g), 0) +
      (visibleGroups.length - 1) * LEGEND_GROUP_GAP;

    // Center legend groups horizontally
    const neededWidth = totalGroupsWidth + MARGIN * 2;
    if (neededWidth > totalWidth) {
      // Re-centre the tree inside the wider box — renderers centre the BOX in
      // the canvas, so a tree left at its old x sits off-centre by half the
      // surplus. Same defect as `org/layout.ts`.
      const shift = (neededWidth - totalWidth) / 2;
      totalWidth = neededWidth;
      for (const n of layoutNodes) n.x += shift;
      for (const e of layoutEdges) {
        for (const p of e.points as Writable<{ x: number; y: number }>[])
          p.x += shift;
      }
    }
    let cx = (totalWidth - totalGroupsWidth) / 2;
    const legendY = totalHeight + LEGEND_GROUP_GAP;
    for (const g of visibleGroups) {
      g.x = cx;
      g.y = legendY;
      cx += effectiveW(g) + LEGEND_GROUP_GAP;
    }

    totalHeight += legendShift;
  }

  return {
    nodes: layoutNodes,
    edges: layoutEdges,
    legend: legendGroups,
    width: totalWidth,
    height: totalHeight,
  };
}
