// ============================================================
// Mindmap Layout — two-sided horizontal tree, or radial
// ============================================================
//
// Classic mindmap layout: root centered, children branch left and right.
// Each side is a recursive vertical stacking — no D3 tree layout needed.
// Nodes at the same depth share the same X column. Hierarchy reads
// left→right (right branches) or right→left (left branches).
//
// The bare `radial` flag swaps in `layoutRadial` (below): the root at the
// centre, one ring per depth.

import { HEADER_HEIGHT } from '../utils/visual-conventions';
import type { MindmapNode } from './types';
import type {
  MindmapLayoutNode,
  MindmapLayoutEdge,
  MindmapLayoutResult,
} from './types';
import type { ParsedMindmap } from './types';
import type { PaletteColors } from '../palettes';
import type { TagGroup } from '../utils/tag-groups';
import { resolveTagColor, injectDefaultTagMetadata } from '../utils/tag-groups';
import { computeNodeText, naturalNodeWidth } from './text-wrap';
import { isTitleRoot } from './title-root';
import { ScaleContext } from '../utils/scaling';
import { resolveColor } from '../colors';

// ============================================================
// Constants
// ============================================================

const ROOT_WIDTH = 180;
const DEPTH1_WIDTH = 150;
const LEAF_WIDTH = 120;

const LABEL_LINE_HEIGHT = 18; // per line when multi-line
const DESC_LINE_HEIGHT = 14; // per description line
const NODE_V_PAD = 10;
/** A bare leaf's dot and edge sit this many ems below its top (#2100). */
export const BARE_LEAF_MID_EM = 0.65;

const H_GAP = 60; // horizontal gap between parent edge and child edge — room for the S-curve
const V_GAP = 12; // vertical gap between sibling nodes
/**
 * How far a folded node's fan of hidden-child dots reaches past its outer
 * end, in layout px. The app draws the fan (diagrammo-app `FoldMarks.tsx`:
 * an arc of leaf dots around the point the branches leave); reserving it
 * here keeps the drawing centred with the fan counted (#2646).
 */
export const FOLD_FAN_REACH = 36;
/** Dot drawn at a leaf's parent-facing edge, two-sided layout (#2100). */
export const LEAF_DOT_RADIUS = 3.5;
/**
 * The fold fan's geometry, mirrored by diagrammo-app `FoldMarks.tsx`
 * (`FAN_RADIUS`, `FAN_STEP`, `MAX_STUBS`): the arc's radius in leaf-dot
 * radii, the degrees between neighbouring dots, and the most dots drawn.
 * Change both sides together.
 */
export const FOLD_FAN_RADIUS = 8.5;
export const FOLD_FAN_STEP = 24;
export const FOLD_FAN_MAX_DOTS = 7;
/**
 * How tall a fold fan of `children` dots draws, dots included. Layout gives
 * a folded node at least this much height, so neighbouring fans never
 * overlap (diagrammo/diagrammo#2663).
 */
export function foldFanHeight(children: number): number {
  const n = Math.min(children, FOLD_FAN_MAX_DOTS);
  if (n <= 0) return 0;
  const half = Math.min(90, ((n - 1) / 2) * FOLD_FAN_STEP);
  const r = FOLD_FAN_RADIUS * LEAF_DOT_RADIUS;
  return 2 * r * Math.sin((half * Math.PI) / 180) + 2 * LEAF_DOT_RADIUS;
}
/**
 * Bare leaves bow outward on a shallow arc (#2646): the leaf furthest from
 * its parent's centre line draws in toward the parent by this share of the
 * gap, the middle ones not at all, quadratically between.
 */
const LEAF_ARC_PULL = 0.3;
export const MARGIN = 40;
const MULTI_ROOT_GAP = 60; // horizontal gap between independent root trees
/** A branch above or below the root sits this share of H_GAP away (#2565). */
const SLOT_GAP_RATIO = 0.6;
/** A branch may sit above or below the root with at most this many leaves. */
const SLOT_MAX_LEAVES = 2;
/** Fewer first-level branches than this all stay on the two sides. */
const SLOT_MIN_BRANCHES = 4;
/** Room a leaf above or below its parent keeps for its dot (#2565). */
export const VERTICAL_LEAF_DOT_PAD = 10;
/** A first-level branch grows at most this much wider than its base width. */
const DEPTH1_MAX_GROWTH = 1.6;

interface ScaledConstants {
  rootWidth: number;
  depth1Width: number;
  leafWidth: number;
  /** Caps a node may grow to when its text needs the room (#2565). */
  depth1MaxWidth: number;
  leafMaxWidth: number;
  /** Small branches may sit above and below the root (#2565). */
  vertical: boolean;
  hGap: number;
  vGap: number;
  margin: number;
  multiRootGap: number;
  /**
   * Two-sided leaves (#2100): drawn as bare text beside a dot, so their box
   * is the text's own height, not a card's.
   */
  bareLeaves: ReadonlySet<string>;
  /**
   * Each node's trailing colour word in the palette's hue, by node id
   * (#2579): the word wins over the active tag group's colour.
   */
  wordColors: ReadonlyMap<string, string>;
}

// ============================================================
// Direction — which side a subtree grows toward
// ============================================================

type Direction = 'right' | 'left' | 'up' | 'down';

// ============================================================
// Internal positioned node (intermediate before final output)
// ============================================================

interface PositionedNode {
  node: MindmapNode;
  x: number; // top-left x
  y: number; // top-left y
  width: number;
  height: number;
  depth: number;
  direction: Direction;
  subtreeHeight: number; // total height of this node's subtree
}

// ============================================================
// Main entry point
// ============================================================

export function layoutMindmap(
  parsed: ParsedMindmap,
  palette: PaletteColors,
  options?: {
    interactive?: boolean;
    hiddenCounts?: Map<string, number>;
    activeTagGroup?: string | null;
    hideDescriptions?: boolean;
    ctx?: ScaleContext;
    /**
     * Above 1: how much wider than its base width a node may grow to keep
     * its text on fewer lines. Below 1: the base widths narrow by this much,
     * trading width for height. Two-sided only; default 1 = fixed widths.
     * The renderer picks it for the canvas (#2565).
     */
    widthFactor?: number;
    /**
     * Whether small branches may sit above and below the root (two-sided
     * only; default true). The renderer turns it off where it costs scale.
     */
    vertical?: boolean;
  }
): MindmapLayoutResult {
  const roots = parsed.roots;
  if (roots.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }

  const hiddenCounts = options?.hiddenCounts ?? new Map<string, number>();
  const activeTagGroup = options?.activeTagGroup ?? null;
  const hideDescriptions = options?.hideDescriptions ?? false;
  const ctx = options?.ctx ?? ScaleContext.identity();

  const radial = parsed.options['radial'] === 'on';
  const widthFactor = radial ? 1 : (options?.widthFactor ?? 1);
  // Below 1 the base widths themselves narrow; above 1 only the caps rise.
  const narrow = Math.min(1, widthFactor);
  const sc: ScaledConstants = {
    rootWidth: ctx.structural(ROOT_WIDTH),
    depth1Width: ctx.structural(DEPTH1_WIDTH * narrow),
    leafWidth: ctx.structural(LEAF_WIDTH * narrow),
    depth1MaxWidth: ctx.structural(
      DEPTH1_WIDTH * Math.min(widthFactor, DEPTH1_MAX_GROWTH)
    ),
    leafMaxWidth: ctx.structural(LEAF_WIDTH * widthFactor),
    vertical: !radial && (options?.vertical ?? true),
    hGap: ctx.aesthetic(H_GAP),
    vGap: ctx.aesthetic(V_GAP),
    margin: ctx.aesthetic(MARGIN),
    multiRootGap: ctx.aesthetic(MULTI_ROOT_GAP),
    bareLeaves: new Set<string>(),
    wordColors: new Map<string, string>(),
  };

  populateDepthCache(roots);
  if (parsed.options['radial'] !== 'on') {
    const bare = sc.bareLeaves as Set<string>;
    const walk = (n: MindmapNode): void => {
      if (
        n.children.length === 0 &&
        !hiddenCounts.has(n.id) &&
        getNodeDepth(n) >= 2
      )
        bare.add(n.id);
      n.children.forEach(walk);
    };
    roots.forEach(walk);
  }

  const allNodes: MindmapNode[] = [];
  const collectAll = (nodes: readonly MindmapNode[]) => {
    for (const n of nodes) {
      allNodes.push(n);
      collectAll(n.children);
    }
  };
  collectAll(roots);
  injectDefaultTagMetadata(allNodes, parsed.tagGroups);
  const wordColors = sc.wordColors as Map<string, string>;
  for (const n of allNodes) {
    const word = n.metadata['color'];
    const hex = word === undefined ? null : resolveColor(word, palette);
    if (hex) wordColors.set(n.id, hex);
  }

  const tagGroups = parsed.tagGroups;
  const layoutRoot =
    parsed.options['radial'] === 'on' ? layoutRadial : layoutSingleRoot;

  const result =
    roots.length === 1
      ? layoutRoot(
          roots[0]!,
          hiddenCounts,
          hideDescriptions,
          tagGroups,
          activeTagGroup,
          sc
        )
      : layoutMultiRoot(
          roots,
          layoutRoot,
          hiddenCounts,
          hideDescriptions,
          tagGroups,
          activeTagGroup,
          sc
        );

  // The title-derived root draws no collapse toggle (#1571). Its source line
  // is the `mindmap <title>` declaration, which carries no `collapsed` marker,
  // so a collapse saved there became title text and expanding found nothing
  // to remove. A root inferred from a real node line keeps its toggle.
  const titleRootId = roots.find(isTitleRoot)?.id;
  if (titleRootId === undefined) return result;
  return {
    ...result,
    nodes: result.nodes.map((n) =>
      n.id === titleRootId ? { ...n, hasChildren: false } : n
    ),
  };
}

// ============================================================
// Single root — two-sided horizontal tree
// ============================================================

function layoutSingleRoot(
  root: MindmapNode,
  hiddenCounts: Map<string, number>,
  hideDescriptions: boolean,
  tagGroups: readonly TagGroup[] = [],
  activeTagGroup: string | null = null,
  sc: ScaledConstants
): MindmapLayoutResult {
  const rootW = nodeWidthS(root, hideDescriptions, sc);
  const rootH = nodeHeightS(root, hideDescriptions, sc);

  const slots = pickSlots(root.children, sc);
  const { right: rightChildren, left: leftChildren } = balancedSplitS(
    slots.sides
  );

  const rightHeight = computeGroupHeightS(
    rightChildren,
    1,
    hideDescriptions,
    sc
  );
  const leftHeight = computeGroupHeightS(leftChildren, 1, hideDescriptions, sc);
  const maxSideHeight = Math.max(rightHeight, leftHeight, rootH);

  const rootX = 0;
  const rootY = maxSideHeight / 2 - rootH / 2;
  const rootCx = rootX + rootW / 2;
  const rootCenterY = rootY + rootH / 2;

  const rootNode: PositionedNode = {
    node: root,
    x: rootX,
    y: rootY,
    width: rootW,
    height: rootH,
    depth: 0,
    direction: 'right',
    subtreeHeight: maxSideHeight,
  };

  // Branches above and below the root, in the column between the two sides.
  const slotNodes: PositionedNode[] = [];
  if (slots.above)
    layoutSlotS(slots.above, 'up', rootNode, hideDescriptions, slotNodes, sc);
  if (slots.below)
    layoutSlotS(slots.below, 'down', rootNode, hideDescriptions, slotNodes, sc);
  let slotReach = 0;
  for (const p of slotNodes) {
    slotReach = Math.max(slotReach, rootCx - p.x, p.x + p.width - rootCx);
  }

  // The sides start clear of that column. An edge from the root to a high or
  // low side branch can still sweep through it, so widen until none does.
  const baseReach = Math.max(rootW / 2 + sc.hGap, slotReach + sc.hGap / 2);
  const SLOT_WIDEN_TRIES = 6;
  for (let attempt = 0; ; attempt++) {
    const reach = baseReach + (attempt * sc.hGap) / 2;
    const sideNodes: PositionedNode[] = [];
    layoutSideS(
      rightChildren,
      rootCx + reach,
      rootCenterY,
      1,
      'right',
      hideDescriptions,
      sideNodes,
      sc
    );
    layoutSideS(
      leftChildren,
      rootCx - reach,
      rootCenterY,
      1,
      'left',
      hideDescriptions,
      sideNodes,
      sc
    );

    const clear =
      slotNodes.length === 0 ||
      sideNodes.every(
        (p) => p.depth !== 1 || !sideEdgeHitsSlot(rootNode, p, slotNodes)
      );
    if (!clear && attempt >= SLOT_WIDEN_TRIES) {
      // No width clears it: draw this map on two sides only.
      return layoutSingleRoot(
        root,
        hiddenCounts,
        hideDescriptions,
        tagGroups,
        activeTagGroup,
        { ...sc, vertical: false }
      );
    }
    if (!clear) continue;

    return finalizeS(
      [rootNode, ...sideNodes, ...slotNodes],
      hiddenCounts,
      hideDescriptions,
      root,
      tagGroups,
      activeTagGroup,
      sc
    );
  }
}

// ============================================================
// Above and below the root (#2565)
// ============================================================
//
// With four or more first-level branches, the two smallest that are no more
// than a pill and a couple of leaves leave the sides: the earlier one in the
// source sits above the root, the later one below. Their leaves stand in a
// row beyond the pill. Which branches qualify is read as if every branch
// were open, so folding one never moves it (#2544). A branch with a `side`
// stays on that side (#2628).

/** Leaves a branch holds, counted as if every folded node were open. */
function openLeafCount(n: MindmapNode): number {
  return n.children.length === 0
    ? (n.hiddenLeaves ?? 1)
    : n.children.reduce((t, c) => t + openLeafCount(c), 0);
}

function fitsSlot(branch: MindmapNode): boolean {
  if (branch.children.length === 0) {
    if (branch.hiddenLeaves === undefined) return true; // a lone pill
    return branch.hiddenLevels === 1 && branch.hiddenLeaves <= SLOT_MAX_LEAVES;
  }
  return (
    branch.children.length <= SLOT_MAX_LEAVES &&
    branch.children.every(
      (c) => c.children.length === 0 && c.hiddenLeaves === undefined
    )
  );
}

function pickSlots(
  children: readonly MindmapNode[],
  sc: ScaledConstants
): {
  above: MindmapNode | undefined;
  below: MindmapNode | undefined;
  sides: MindmapNode[];
} {
  const none = { above: undefined, below: undefined, sides: [...children] };
  // Branches with a `side` (#2628) neither take a slot nor count toward one.
  const free = children.filter((c) => c.side === undefined).length;
  if (!sc.vertical || free < SLOT_MIN_BRANCHES) return none;
  const picked = children
    .map((node, index) => ({ node, index, leaves: openLeafCount(node) }))
    .filter((c) => c.node.side === undefined && fitsSlot(c.node))
    .sort((a, b) => a.leaves - b.leaves || a.index - b.index)
    .slice(0, 2)
    .sort((a, b) => a.index - b.index);
  if (picked.length === 0) return none;
  const taken = new Set(picked.map((c) => c.node.id));
  return {
    above: picked[0]!.node,
    below: picked[1]?.node,
    sides: children.filter((c) => !taken.has(c.id)),
  };
}

/** Where a first-level branch is drawn around a single root. */
export type BranchPlacement = 'right' | 'left' | 'above' | 'below';

/**
 * Where each branch of a single root is drawn, by node id: the same rules
 * the layout applies (#2628). `vertical` mirrors the layout option.
 */
export function placeMindmapBranches(
  children: readonly MindmapNode[],
  vertical = true
): Map<string, BranchPlacement> {
  const slots = pickSlots(children, { vertical } as ScaledConstants);
  const { right, left } = balancedSplitS(slots.sides);
  const out = new Map<string, BranchPlacement>();
  if (slots.above) out.set(slots.above.id, 'above');
  if (slots.below) out.set(slots.below.id, 'below');
  for (const n of right) out.set(n.id, 'right');
  for (const n of left) out.set(n.id, 'left');
  return out;
}

function layoutSlotS(
  branch: MindmapNode,
  direction: 'up' | 'down',
  rootNode: PositionedNode,
  hideDescriptions: boolean,
  positioned: PositionedNode[],
  sc: ScaledConstants
): void {
  const up = direction === 'up';
  const gap = sc.hGap * SLOT_GAP_RATIO;
  const cx = rootNode.x + rootNode.width / 2;
  const w = nodeWidthS(branch, hideDescriptions, sc);
  const h = nodeHeightS(branch, hideDescriptions, sc);
  const y = up ? rootNode.y - gap - h : rootNode.y + rootNode.height + gap;
  positioned.push({
    node: branch,
    x: cx - w / 2,
    y,
    width: w,
    height: h,
    depth: 1,
    direction,
    subtreeHeight: h,
  });

  const leaves = branch.children.map((leaf) => ({
    leaf,
    w: nodeWidthS(leaf, hideDescriptions, sc),
    h: nodeHeightS(leaf, hideDescriptions, sc) + VERTICAL_LEAF_DOT_PAD,
  }));
  const rowW =
    leaves.reduce((t, l) => t + l.w, 0) +
    sc.vGap * Math.max(0, leaves.length - 1);
  let x = cx - rowW / 2;
  for (const l of leaves) {
    positioned.push({
      node: l.leaf,
      x,
      // The row's near edge is level, whatever each leaf's height.
      y: up ? y - gap - l.h : y + h + gap,
      width: l.w,
      height: l.h,
      depth: 2,
      direction,
      subtreeHeight: l.h,
    });
    x += l.w + sc.vGap;
  }
}

/** Points sampled along a root-to-side-branch edge for the slot check. */
const SLOT_EDGE_SAMPLES = 16;
/** Clearance an edge keeps from a box above or below the root. */
const SLOT_EDGE_CLEARANCE = 6;

/**
 * Whether the S-curve from the root to a side branch passes through a node
 * above or below the root. Mirrors the curve `finalizeS` draws.
 */
function sideEdgeHitsSlot(
  rootNode: PositionedNode,
  child: PositionedNode,
  slotNodes: readonly PositionedNode[]
): boolean {
  const isLeft = child.direction === 'left';
  const srcX = isLeft ? rootNode.x : rootNode.x + rootNode.width;
  const srcY = rootNode.y + rootNode.height / 2;
  const tgtX = isLeft ? child.x + child.width : child.x;
  const tgtY = child.y + child.height / 2;
  const midX = (srcX + tgtX) / 2;
  for (let i = 1; i < SLOT_EDGE_SAMPLES; i++) {
    const t = i / SLOT_EDGE_SAMPLES;
    const u = 1 - t;
    const px =
      u * u * u * srcX +
      3 * u * u * t * midX +
      3 * u * t * t * midX +
      t ** 3 * tgtX;
    const py =
      u * u * u * srcY +
      3 * u * u * t * srcY +
      3 * u * t * t * tgtY +
      t ** 3 * tgtY;
    for (const b of slotNodes) {
      if (
        px > b.x - SLOT_EDGE_CLEARANCE &&
        px < b.x + b.width + SLOT_EDGE_CLEARANCE &&
        py > b.y - SLOT_EDGE_CLEARANCE &&
        py < b.y + b.height + SLOT_EDGE_CLEARANCE
      )
        return true;
    }
  }
  return false;
}

// ============================================================
// Multi-root — each root gets its own two-sided tree, arranged horizontally
// ============================================================

type RootLayout = typeof layoutSingleRoot;

function layoutMultiRoot(
  roots: readonly MindmapNode[],
  layoutRoot: RootLayout,
  hiddenCounts: Map<string, number>,
  hideDescriptions: boolean,
  tagGroups: readonly TagGroup[],
  activeTagGroup: string | null,
  sc: ScaledConstants
): MindmapLayoutResult {
  const subResults: MindmapLayoutResult[] = [];
  for (const r of roots) {
    subResults.push(
      layoutRoot(
        r,
        hiddenCounts,
        hideDescriptions,
        tagGroups,
        activeTagGroup,
        sc
      )
    );
  }

  const totalWidth =
    subResults.reduce((sum, r) => sum + r.width, 0) +
    sc.multiRootGap * (subResults.length - 1);
  const maxHeight = Math.max(...subResults.map((r) => r.height));

  const allNodes: MindmapLayoutNode[] = [];
  const allEdges: MindmapLayoutEdge[] = [];
  let xOffset = 0;

  for (const sub of subResults) {
    const yOffset = (maxHeight - sub.height) / 2;
    for (const n of sub.nodes) {
      allNodes.push({ ...n, x: n.x + xOffset, y: n.y + yOffset });
    }
    for (const e of sub.edges) {
      allEdges.push({
        sourceId: e.sourceId,
        targetId: e.targetId,
        path: offsetPath(e.path, xOffset, yOffset),
      });
    }
    xOffset += sub.width + sc.multiRootGap;
  }

  return {
    nodes: allNodes,
    edges: allEdges,
    width: totalWidth,
    height: maxHeight,
  };
}

// ============================================================
// Radial — the root at the centre, one ring per depth (#1843)
// ============================================================
//
// The bare `radial` flag. Every node owns an angular span in proportion to
// its leaf count, and sits at the middle of it; its children share that span
// out the same way. So a dominant trunk spreads its children around the root
// instead of stacking them in one tall column.
//
// Depth d sits on ring d. Between ring d-1 and ring d runs a band no node
// enters (the bus ring, `busRadius[d]`): each ring's radius is the smallest
// that keeps its nodes clear of that band and of one another. Every edge is
// a straight spoke from parent centre to child centre (#2100); the free band
// is what keeps a spoke off the nodes of the ring it crosses.

/** Smallest radius step when a ring grows to clear its nodes. */
const RADIAL_RING_STEP = 4;
/** Growth per step as a share of the radius, so big rings converge fast. */
const RADIAL_RING_GROWTH = 0.02;
/** Bound on ring-growth steps; a ring that fits sooner stops sooner. */
const RADIAL_MAX_STEPS = 2000;
/** Turns of the whole picture tried for the most compact one (15° apart). */
const RADIAL_TURNS = 24;

interface RadialNode {
  node: MindmapNode;
  depth: number;
  width: number;
  height: number;
  /** Middle of the node's angular span, radians, clockwise from +x. */
  angle: number;
  radius: number;
  cx: number;
  cy: number;
  children: RadialNode[];
}

type Point = readonly [number, number];

function layoutRadial(
  root: MindmapNode,
  hiddenCounts: Map<string, number>,
  hideDescriptions: boolean,
  tagGroups: readonly TagGroup[] = [],
  activeTagGroup: string | null = null,
  sc: ScaledConstants
): MindmapLayoutResult {
  // 1. Spans: leaf count shares out each parent's span among its children.
  const leaves = new Map<string, number>();
  const countLeaves = (n: MindmapNode): number => {
    let c = 0;
    for (const child of n.children) c += countLeaves(child);
    const total = Math.max(c, 1);
    leaves.set(n.id, total);
    return total;
  };
  const rootLeaves = countLeaves(root);
  const firstShare =
    root.children.length > 0
      ? (2 * Math.PI * leaves.get(root.children[0]!.id)!) / rootLeaves
      : 0;
  // Before the turn in step 2, the first branch is centred straight above
  // the root; the rest follow clockwise in source order.
  const start = -Math.PI / 2 - firstShare / 2;

  const rings: RadialNode[][] = [];
  const all: RadialNode[] = [];
  const place = (
    n: MindmapNode,
    depth: number,
    from: number,
    to: number
  ): RadialNode => {
    const r: RadialNode = {
      node: n,
      depth,
      width: depthWidthS(depth, sc),
      height: nodeHeightS(n, hideDescriptions, sc),
      angle: (from + to) / 2,
      radius: 0,
      cx: 0,
      cy: 0,
      children: [],
    };
    all.push(r);
    (rings[depth] ??= []).push(r);
    const total = leaves.get(n.id)!;
    let s = from;
    for (const child of n.children) {
      const e = s + ((to - from) * leaves.get(child.id)!) / total;
      r.children.push(place(child, depth + 1, s, e));
      s = e;
    }
    return r;
  };
  place(root, 0, start, start + 2 * Math.PI);
  const baseAngles = all.map((p) => p.angle);

  // 2. Rings, at the most compact turn of the whole picture. A wide box
  // needs more of a ring at the top and bottom than at the sides, so where
  // the small branches land changes the size; the first turn wins a tie.
  let best = { area: Infinity, turn: 0 };
  for (let k = 0; k < RADIAL_TURNS; k++) {
    const turn = (2 * Math.PI * k) / RADIAL_TURNS;
    all.forEach((p, i) => (p.angle = baseAngles[i]! + turn));
    placeRings(rings, sc.vGap);
    const area = boxBounds(all).area;
    if (area < best.area - 1e-6) best = { area, turn };
  }
  all.forEach((p, i) => (p.angle = baseAngles[i]! + best.turn));
  const busRadius = placeRings(rings, sc.vGap);

  // 3. Edges, as point lists (offset once the bounds are known): a straight
  // spoke from each parent's centre to each child's (#2100). A child far
  // round its parent's span would put that spoke through another node, the
  // root most often; that edge bends instead — out from the parent, round in
  // the free band, then in to the child — as one smooth curve.
  const lines: { sourceId: string; targetId: string; points: Point[] }[] = [];
  for (const p of all) {
    for (const c of p.children) {
      const spoke: Point[] = [
        [p.cx, p.cy],
        [c.cx, c.cy],
      ];
      const clear = (pts: readonly Point[]): boolean =>
        all.every(
          (n) =>
            n === p ||
            n === c ||
            pts.every((a, i) => i === 0 || !segmentHitsNode(pts[i - 1]!, a, n))
        );
      lines.push({
        sourceId: p.node.id,
        targetId: c.node.id,
        points: clear(spoke)
          ? spoke
          : (RADIAL_BEND_ROUNDING.map((o) =>
              radialBend(p, c, busRadius[c.depth]!, o)
            ).find(clear) ?? radialBend(p, c, busRadius[c.depth]!, 0)),
      });
    }
  }

  // 4. Normalize to the margin.
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of all) {
    minX = Math.min(minX, p.cx - p.width / 2);
    minY = Math.min(minY, p.cy - p.height / 2);
    maxX = Math.max(maxX, p.cx + p.width / 2);
    maxY = Math.max(maxY, p.cy + p.height / 2);
  }
  for (const l of lines) {
    for (const [x, y] of l.points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const dx = -minX + sc.margin;
  const dy = -minY + sc.margin;

  const nodes = all.map((p) =>
    toLayoutNode(
      p.node,
      {
        x: p.cx - p.width / 2 + dx,
        y: p.cy - p.height / 2 + dy,
        width: p.width,
        height: p.height,
      },
      p.depth,
      { angle: p.angle, radius: p.radius },
      hiddenCounts,
      tagGroups,
      activeTagGroup,
      sc.wordColors.get(p.node.id)
    )
  );
  const edges: MindmapLayoutEdge[] = lines.map((l) => ({
    sourceId: l.sourceId,
    targetId: l.targetId,
    path: l.points
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x + dx} ${y + dy}`)
      .join(' '),
  }));

  return {
    nodes,
    edges,
    width: maxX - minX + sc.margin * 2,
    height: maxY - minY + sc.margin * 2,
  };
}

/**
 * Set each ring's radius, inside out, from the nodes' angles: the smallest
 * that keeps a ring's boxes clear of one another and of a free band of
 * `band` on each side of its bus ring. Returns the bus ring radii by depth.
 */
function placeRings(rings: readonly RadialNode[][], band: number): number[] {
  const root = rings[0]![0]!;
  setPolar(root, 0);
  const busRadius: number[] = [0];
  let outer = farthestFromCentre(root);
  for (let d = 1; d < rings.length; d++) {
    const ring = rings[d]!;
    const bus = outer + band;
    busRadius[d] = bus;
    let radius =
      bus +
      band +
      Math.min(...ring.map((p) => Math.min(p.width, p.height) / 2));
    for (let step = 0; step < RADIAL_MAX_STEPS; step++) {
      for (const p of ring) setPolar(p, radius);
      if (
        ring.every((p) => nearestToCentre(p) >= bus + band) &&
        !ringOverlaps(ring, band) &&
        spokesClear(ring, bus)
      ) {
        break;
      }
      radius += Math.max(RADIAL_RING_STEP, radius * RADIAL_RING_GROWTH);
    }
    outer = Math.max(...ring.map(farthestFromCentre));
  }
  return busRadius;
}

function boxBounds(all: readonly RadialNode[]): { area: number } {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of all) {
    minX = Math.min(minX, p.cx - p.width / 2);
    minY = Math.min(minY, p.cy - p.height / 2);
    maxX = Math.max(maxX, p.cx + p.width / 2);
    maxY = Math.max(maxY, p.cy + p.height / 2);
  }
  return { area: (maxX - minX) * (maxY - minY) };
}

/** Samples along a bent radial edge. */
const RADIAL_BEND_STEPS = 32;
/** Corner rounding values tried for a bent edge, roundest first; 0 is square. */
const RADIAL_BEND_ROUNDING = [0.15, 0.1, 0.05];

/**
 * A bent radial edge: outward from the parent into the free band before the
 * child's ring, round the band, then outward into the child. The three moves
 * ease, and overlap by `rounding` of the way, which rounds the corners; the
 * roundest that clears every node wins.
 */
function radialBend(
  p: RadialNode,
  c: RadialNode,
  band: number,
  rounding: number
): Point[] {
  const ease = (t: number, from: number, to: number): number => {
    const u = Math.min(1, Math.max(0, (t - from) / (to - from)));
    return u * u * (3 - 2 * u);
  };
  const pts: Point[] = [[p.cx, p.cy]];
  for (let i = 1; i < RADIAL_BEND_STEPS; i++) {
    const t = i / RADIAL_BEND_STEPS;
    const r =
      p.radius +
      (band - p.radius) * ease(t, 0, 0.3) +
      (c.radius - band) * ease(t, 0.7, 1);
    const a =
      p.angle + (c.angle - p.angle) * ease(t, 0.3 - rounding, 0.7 + rounding);
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  pts.push([c.cx, c.cy]);
  return pts;
}

/** Liang–Barsky: does segment a→b enter the node's box (shrunk by 1)? */
function segmentHitsNode(a: Point, b: Point, n: RadialNode): boolean {
  const xmin = n.cx - n.width / 2 + 1,
    xmax = n.cx + n.width / 2 - 1,
    ymin = n.cy - n.height / 2 + 1,
    ymax = n.cy + n.height / 2 - 1;
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  let t0 = 0,
    t1 = 1;
  const clip = (q: number, r: number): boolean => {
    if (q === 0) return r >= 0;
    const t = r / q;
    if (q < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return (
    clip(-dx, a[0] - xmin) &&
    clip(dx, xmax - a[0]) &&
    clip(-dy, a[1] - ymin) &&
    clip(dy, ymax - a[1]) &&
    t0 < t1
  );
}

/**
 * Does the ray into each node of the ring, from the bus ring to its centre,
 * miss every other node of the ring? Wide boxes near the top and bottom can
 * reach across a neighbour's ray before the ring grows enough (#2100).
 */
function spokesClear(ring: readonly RadialNode[], bus: number): boolean {
  return ring.every((p) => {
    const from: Point = [bus * Math.cos(p.angle), bus * Math.sin(p.angle)];
    return ring.every(
      (n) => n === p || !segmentHitsNode(from, [p.cx, p.cy], n)
    );
  });
}

function setPolar(p: RadialNode, radius: number): void {
  p.radius = radius;
  p.cx = radius * Math.cos(p.angle);
  p.cy = radius * Math.sin(p.angle);
}

/** Distance from the centre to the nearest point of the node's box. */
function nearestToCentre(p: RadialNode): number {
  const gx = Math.max(0, Math.abs(p.cx) - p.width / 2);
  const gy = Math.max(0, Math.abs(p.cy) - p.height / 2);
  return Math.hypot(gx, gy);
}

/** Distance from the centre to the farthest corner of the node's box. */
function farthestFromCentre(p: RadialNode): number {
  return Math.hypot(
    Math.abs(p.cx) + p.width / 2,
    Math.abs(p.cy) + p.height / 2
  );
}

/** True when two boxes on one ring come within `gap` of each other. */
function ringOverlaps(ring: readonly RadialNode[], gap: number): boolean {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    for (let j = i + 1; j < ring.length; j++) {
      const b = ring[j]!;
      if (
        Math.abs(a.cx - b.cx) < (a.width + b.width) / 2 + gap &&
        Math.abs(a.cy - b.cy) < (a.height + b.height) / 2 + gap
      ) {
        return true;
      }
    }
  }
  return false;
}

// ============================================================
// Recursive side layout
// ============================================================

function layoutSideS(
  children: readonly MindmapNode[],
  startX: number,
  parentCenterY: number,
  depth: number,
  direction: Direction,
  hideDescriptions: boolean,
  positioned: PositionedNode[],
  sc: ScaledConstants
): void {
  if (children.length === 0) return;

  const groupHeight = computeGroupHeightS(
    children,
    depth,
    hideDescriptions,
    sc
  );
  let currentY = parentCenterY - groupHeight / 2;
  // The furthest a child's centre sits from the parent's centre line, for
  // the leaves' arc (#2646).
  const reach = groupHeight / 2;

  for (const child of children) {
    const w = nodeWidthS(child, hideDescriptions, sc);
    const h = nodeHeightS(child, hideDescriptions, sc);
    const subtreeH = computeSubtreeHeightS(child, depth, hideDescriptions, sc);

    const nodeY = currentY + subtreeH / 2 - h / 2;
    const off = (nodeY + h / 2 - parentCenterY) / (reach || 1);
    const pull =
      depth >= 2 && sc.bareLeaves.has(child.id)
        ? sc.hGap * LEAF_ARC_PULL * off * off
        : 0;
    const nodeX = direction === 'right' ? startX - pull : startX - w + pull;

    positioned.push({
      node: child,
      x: nodeX,
      y: nodeY,
      width: w,
      height: h,
      depth,
      direction,
      subtreeHeight: subtreeH,
    });

    if (child.children.length > 0) {
      const childCenterY = nodeY + h / 2;
      const nextX =
        direction === 'right' ? nodeX + w + sc.hGap : nodeX - sc.hGap;
      layoutSideS(
        child.children,
        nextX,
        childCenterY,
        depth + 1,
        direction,
        hideDescriptions,
        positioned,
        sc
      );
    }

    currentY += subtreeH + sc.vGap;
  }
}

// ============================================================
// Height computation
// ============================================================

function computeGroupHeightS(
  children: readonly MindmapNode[],
  depth: number,
  hideDescriptions: boolean,
  sc: ScaledConstants
): number {
  if (children.length === 0) return 0;
  let total = 0;
  for (const child of children) {
    total += computeSubtreeHeightS(child, depth, hideDescriptions, sc);
  }
  total += sc.vGap * (children.length - 1);
  return total;
}

function computeSubtreeHeightS(
  node: MindmapNode,
  depth: number,
  hideDescriptions: boolean,
  sc: ScaledConstants
): number {
  const h = nodeHeightS(node, hideDescriptions, sc);
  if (node.children.length === 0) {
    // A folded node's fan of dots is taller than a small pill (#2663).
    return depth > 0 && node.hiddenChildren
      ? Math.max(h, foldFanHeight(node.hiddenChildren))
      : h;
  }
  const childrenHeight = computeGroupHeightS(
    node.children,
    depth + 1,
    hideDescriptions,
    sc
  );
  return Math.max(h, childrenHeight);
}

// ============================================================
// Finalization — normalize coordinates, generate output
// ============================================================

function resolveNodeColor(
  node: MindmapNode,
  wordColor: string | undefined,
  tagGroups: readonly TagGroup[],
  activeGroupName: string | null
): string | undefined {
  // Explicit inline (color) always wins, then the trailing colour word.
  if (node.color) return node.color;
  if (wordColor) return wordColor;
  return resolveTagColor(node.metadata, [...tagGroups], activeGroupName);
}

function toLayoutNode(
  node: MindmapNode,
  box: { x: number; y: number; width: number; height: number },
  depth: number,
  polar: { angle: number; radius: number },
  hiddenCounts: Map<string, number>,
  tagGroups: readonly TagGroup[],
  activeTagGroup: string | null,
  wordColor: string | undefined
): MindmapLayoutNode {
  const resolvedColor = resolveNodeColor(
    node,
    wordColor,
    tagGroups,
    activeTagGroup
  );
  const hiddenCount = hiddenCounts.get(node.id);
  return {
    id: node.id,
    label: node.label,
    ...(node.description !== undefined && {
      description: [...node.description],
    }),
    metadata: { ...node.metadata },
    lineNumber: node.lineNumber,
    ...(resolvedColor !== undefined && { color: resolvedColor }),
    ...box,
    depth,
    ...polar,
    ...(hiddenCount !== undefined && { hiddenCount }),
    hasChildren: hiddenCounts.has(node.id) || node.children.length > 0,
  };
}

function finalizeS(
  positioned: PositionedNode[],
  hiddenCounts: Map<string, number>,
  _hideDescriptions: boolean,
  _rootMindmapNode: MindmapNode,
  tagGroups: readonly TagGroup[] = [],
  activeTagGroup: string | null = null,
  sc: ScaledConstants
): MindmapLayoutResult {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of positioned) {
    // A folded branch's fan of dots reaches past its outer end.
    const fan = p.depth > 0 && hiddenCounts.has(p.node.id) ? FOLD_FAN_REACH : 0;
    minX = Math.min(minX, p.x - (p.direction === 'left' ? fan : 0));
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + p.width + (p.direction === 'right' ? fan : 0));
    maxY = Math.max(maxY, p.y + p.height);
  }

  const offsetX = -minX + sc.margin;
  const offsetY = -minY + sc.margin;
  const totalWidth = maxX - minX + sc.margin * 2;
  const totalHeight = maxY - minY + sc.margin * 2;

  // Build node index for edge generation
  const nodeMap = new Map<string, PositionedNode>();
  for (const p of positioned) {
    nodeMap.set(p.node.id, p);
  }

  const nodes: MindmapLayoutNode[] = [];
  const edges: MindmapLayoutEdge[] = [];

  for (const p of positioned) {
    nodes.push(
      toLayoutNode(
        p.node,
        {
          x: p.x + offsetX,
          y: p.y + offsetY,
          width: p.width,
          height: p.height,
        },
        p.depth,
        { angle: 0, radius: 0 },
        hiddenCounts,
        tagGroups,
        activeTagGroup,
        sc.wordColors.get(p.node.id)
      )
    );
  }

  // One horizontal S-curve per child (#2100): out of the parent's facing
  // edge, into the child's. Siblings stack in one column, so no two cross.
  for (const c of positioned) {
    if (!c.node.parentId) continue;
    const parent = nodeMap.get(c.node.parentId);
    if (!parent) continue;
    if (c.direction === 'up' || c.direction === 'down') {
      // A vertical S-curve: out of the parent's top or bottom, into the
      // child's facing edge, where a leaf's dot sits (#2565).
      const up = c.direction === 'up';
      const sx = parent.x + parent.width / 2 + offsetX;
      const sy = (up ? parent.y : parent.y + parent.height) + offsetY;
      const tx = c.x + c.width / 2 + offsetX;
      const ty = (up ? c.y + c.height : c.y) + offsetY;
      const midY = (sy + ty) / 2;
      edges.push({
        sourceId: parent.node.id,
        targetId: c.node.id,
        path: `M ${sx} ${sy} C ${sx} ${midY} ${tx} ${midY} ${tx} ${ty}`,
      });
      continue;
    }
    const isLeft = c.direction === 'left';
    const srcX = (isLeft ? parent.x : parent.x + parent.width) + offsetX;
    const srcY = parent.y + parent.height / 2 + offsetY;
    const tgtX = (isLeft ? c.x + c.width : c.x) + offsetX;
    // A bare leaf is met at its first label line, where its dot sits.
    const tgtY =
      c.y +
      (sc.bareLeaves.has(c.node.id)
        ? bareLeafAnchor(c.node, _hideDescriptions, sc)
        : c.height / 2) +
      offsetY;
    const midX = (srcX + tgtX) / 2;
    edges.push({
      sourceId: parent.node.id,
      targetId: c.node.id,
      path: `M ${srcX} ${srcY} C ${midX} ${srcY} ${midX} ${tgtY} ${tgtX} ${tgtY}`,
    });
  }

  return { nodes, edges, width: totalWidth, height: totalHeight };
}

/**
 * Split the root's branches into right and left (#2628). A branch with a
 * `side` goes there; the rest are balanced among themselves exactly as if
 * the placed ones were not there, so placing a branch never moves another.
 * Preserves source order on each side.
 */
function balancedSplitS(children: readonly MindmapNode[]): {
  right: MindmapNode[];
  left: MindmapNode[];
} {
  const free = balancedSplitFree(children.filter((c) => c.side === undefined));
  const right = new Set(free.right);
  return {
    right: children.filter((c) => c.side === 'right' || right.has(c)),
    left: children.filter(
      (c) => c.side === 'left' || (c.side === undefined && !right.has(c))
    ),
  };
}

/**
 * Split children into right and left groups, balancing by leaf count.
 * Preserves source order on each side. Branches with a `side` are not
 * passed in: see `balancedSplitS`.
 *
 * Leaves are counted as if every branch were open: a folded branch keeps its
 * weight, so folding never moves branches between sides (#2544).
 */
function balancedSplitFree(children: readonly MindmapNode[]): {
  right: MindmapNode[];
  left: MindmapNode[];
} {
  if (children.length <= 1) {
    return { right: [...children], left: [] };
  }
  if (children.length === 2) {
    return { right: [children[0]!], left: [children[1]!] };
  }

  const weights = children.map(openLeafCount);
  const total = weights.reduce((t, w) => t + w, 0);

  // First the walk (#2100): each branch to the lighter side so far. It reads
  // well when it works, because the branches alternate sides in source order.
  const walkRight = new Set<number>();
  let rightWeight = 0;
  let leftWeight = 0;
  weights.forEach((w, i) => {
    if (rightWeight <= leftWeight) {
      walkRight.add(i);
      rightWeight += w;
    } else {
      leftWeight += w;
    }
  });

  // The walk never looks ahead, so a heavy branch late in the source can
  // land on the heavier side (#2565). Find the most even split there is:
  // every weight one side can reach, and one set of branches reaching it.
  const reach = new Map<number, number[]>([[0, []]]);
  weights.forEach((w, i) => {
    for (const [sum, set] of [...reach]) {
      if (!reach.has(sum + w)) reach.set(sum + w, [...set, i]);
    }
  });
  let best = 0;
  for (const sum of reach.keys()) {
    if (Math.abs(total - 2 * sum) < Math.abs(total - 2 * best)) best = sum;
  }

  let rightSet = walkRight;
  if (Math.abs(total - 2 * best) < Math.abs(rightWeight - leftWeight)) {
    rightSet = new Set(reach.get(best));
    // The first branch stays on the right, as it is in every other map.
    if (!rightSet.has(0)) {
      rightSet = new Set(
        weights.map((_, i) => i).filter((i) => !rightSet.has(i))
      );
    }
  }

  return {
    right: children.filter((_, i) => rightSet.has(i)),
    left: children.filter((_, i) => !rightSet.has(i)),
  };
}

/** Offset all coordinates in an SVG path by (dx, dy) */
function offsetPath(path: string, dx: number, dy: number): string {
  if (dx === 0 && dy === 0) return path;
  // Every path here is absolute M/L/C, so its numbers come in x y pairs.
  return path.replace(
    /(-?[\d.]+(?:e[+-]?\d+)?)\s+(-?[\d.]+(?:e[+-]?\d+)?)/g,
    (_, x: string, y: string) => `${parseFloat(x) + dx} ${parseFloat(y) + dy}`
  );
}

// ============================================================
// Node sizing
// ============================================================

/** A radial node's width: fixed for its depth. */
function depthWidthS(depth: number, sc: ScaledConstants): number {
  if (depth === 0) return sc.rootWidth;
  if (depth === 1) return sc.depth1Width;
  return sc.leafWidth;
}

/**
 * A node's width. The base width for its depth, grown toward what its text
 * needs on one line when the cap allows (#2565). With the default caps the
 * cap IS the base width, so every node keeps the fixed width.
 */
function nodeWidthS(
  node: MindmapNode,
  hideDescriptions: boolean,
  sc: ScaledConstants
): number {
  const depth = getNodeDepth(node);
  const base = depthWidthS(depth, sc);
  const cap = depth === 1 ? sc.depth1MaxWidth : sc.leafMaxWidth;
  // A bare leaf is a dot and its text, with no pill to fill: its box is its
  // label, or empty space on its far side counts toward centring (#2646).
  if (sc.bareLeaves.has(node.id))
    return Math.min(
      Math.max(cap, base),
      naturalNodeWidth(node.label, node.description, depth, hideDescriptions)
    );
  if (depth === 0 || cap <= base) return base;
  const natural = naturalNodeWidth(
    node.label,
    node.description,
    depth,
    hideDescriptions
  );
  return Math.min(cap, Math.max(base, natural));
}

/**
 * Where an edge meets a bare leaf, below its top: the middle of the first
 * label line, whose baseline sits one font size down so the text's ink
 * starts on the box's top edge (the renderer draws it there).
 */
function bareLeafAnchor(
  node: MindmapNode,
  hideDescriptions: boolean,
  sc: ScaledConstants
): number {
  const depth = getNodeDepth(node);
  const text = computeNodeText(
    node.label,
    node.description ? [...node.description] : undefined,
    depth,
    nodeWidthS(node, hideDescriptions, sc),
    hideDescriptions
  );
  return text.labelFontSize * BARE_LEAF_MID_EM;
}

function nodeHeightS(
  node: MindmapNode,
  hideDescriptions: boolean,
  sc: ScaledConstants
): number {
  const depth = getNodeDepth(node);
  const w = nodeWidthS(node, hideDescriptions, sc);
  const text = computeNodeText(
    node.label,
    node.description ? [...node.description] : undefined,
    depth,
    w,
    hideDescriptions
  );
  const labelLineCount = text.labelLines.length;
  const bare = sc.bareLeaves.has(node.id);
  const labelH =
    labelLineCount <= 1 && !bare
      ? HEADER_HEIGHT
      : LABEL_LINE_HEIGHT * labelLineCount;
  let h = bare ? labelH : labelH + NODE_V_PAD;
  if (text.descLines.length > 0) {
    h += DESC_LINE_HEIGHT * text.descLines.length + 4;
  }
  return h;
}

/** Walk parentId chain to compute depth. Cached via roots traversal isn't needed — trees are small. */
function getNodeDepth(node: MindmapNode): number {
  // The node structure doesn't carry depth directly, but we can
  // infer from the layout context. For nodeHeight we need depth
  // for font sizing. Use a simple heuristic: walk up parentId.
  // Since MindmapNode doesn't have a parent reference (only parentId),
  // and we don't have the node map here, we use a depth cache.
  return nodeDepthCache.get(node.id) ?? 0;
}

const nodeDepthCache = new Map<string, number>();

/** Populate depth cache by walking the tree. Call before layout. */
function populateDepthCache(roots: readonly MindmapNode[]): void {
  nodeDepthCache.clear();
  const walk = (nodes: readonly MindmapNode[], depth: number) => {
    for (const n of nodes) {
      nodeDepthCache.set(n.id, depth);
      walk(n.children, depth + 1);
    }
  };
  walk(roots, 0);
}
