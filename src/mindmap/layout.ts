// ============================================================
// Mindmap Layout — two-sided horizontal tree
// ============================================================
//
// Classic mindmap layout: root centered, children branch left and right.
// Each side is a recursive vertical stacking — no D3 tree layout needed.
// Nodes at the same depth share the same X column. Hierarchy reads
// left→right (right branches) or right→left (left branches).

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
  _palette: PaletteColors,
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

  const widthFactor = options?.widthFactor ?? 1;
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
    vertical: options?.vertical ?? true,
    hGap: ctx.aesthetic(H_GAP),
    vGap: ctx.aesthetic(V_GAP),
    margin: ctx.aesthetic(MARGIN),
    multiRootGap: ctx.aesthetic(MULTI_ROOT_GAP),
    bareLeaves: new Set<string>(),
  };

  populateDepthCache(roots);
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

  const allNodes: MindmapNode[] = [];
  const collectAll = (nodes: readonly MindmapNode[]) => {
    for (const n of nodes) {
      allNodes.push(n);
      collectAll(n.children);
    }
  };
  collectAll(roots);
  injectDefaultTagMetadata(allNodes, parsed.tagGroups);

  const tagGroups = parsed.tagGroups;

  const result =
    roots.length === 1
      ? layoutSingleRoot(
          roots[0]!,
          hiddenCounts,
          hideDescriptions,
          tagGroups,
          activeTagGroup,
          sc
        )
      : layoutMultiRoot(
          roots,
          layoutSingleRoot,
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
// were open, so folding one never moves it (#2544).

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
  if (!sc.vertical || children.length < SLOT_MIN_BRANCHES) return none;
  const picked = children
    .map((node, index) => ({ node, index, leaves: openLeafCount(node) }))
    .filter((c) => fitsSlot(c.node))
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

  for (const child of children) {
    const w = nodeWidthS(child, hideDescriptions, sc);
    const h = nodeHeightS(child, hideDescriptions, sc);
    const subtreeH = computeSubtreeHeightS(child, depth, hideDescriptions, sc);

    const nodeY = currentY + subtreeH / 2 - h / 2;
    const nodeX = direction === 'right' ? startX : startX - w;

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
  if (node.children.length === 0) return h;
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
  tagGroups: readonly TagGroup[],
  activeGroupName: string | null
): string | undefined {
  // Explicit inline (color) always wins
  if (node.color) return node.color;
  return resolveTagColor(node.metadata, [...tagGroups], activeGroupName);
}

function toLayoutNode(
  node: MindmapNode,
  box: { x: number; y: number; width: number; height: number },
  depth: number,
  polar: { angle: number; radius: number },
  hiddenCounts: Map<string, number>,
  tagGroups: readonly TagGroup[],
  activeTagGroup: string | null
): MindmapLayoutNode {
  const resolvedColor = resolveNodeColor(node, tagGroups, activeTagGroup);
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
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + p.width);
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
        activeTagGroup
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
 * Split children into right and left groups, balancing by leaf count.
 * Preserves source order on each side.
 *
 * Leaves are counted as if every branch were open: a folded branch keeps its
 * weight, so folding never moves branches between sides (#2544).
 */
function balancedSplitS(children: readonly MindmapNode[]): {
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

/** A node's base width for its depth. */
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
