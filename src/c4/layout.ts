// ============================================================
// C4 Context Diagram Layout Engine (dagre)
// ============================================================

import { unitizeMeta } from '../utils/meta-units';
import { CLOUD_BUMP, QUEUE_CAP } from '../shape-caps';
import { Bounds, translateInPlace } from '../utils/bounds';
import { META_FONT_SIZE, META_LINE_HEIGHT } from '../utils/visual-conventions';
import {
  tagAttrKey,
  keepUsedTagValues,
  UNTAGGED_TAG_COLOR,
} from '../utils/tag-groups';
import dagre from '@dagrejs/dagre';
import type {
  ParsedC4,
  C4Element,
  C4Relationship,
  C4ArrowType,
  C4Shape,
  C4DeploymentNode,
} from './types';
import type { TagGroup } from '../utils/tag-groups';
import { legendSuppressed } from '../utils/parsing';
import type { Writable } from '../utils/brand';

/** Mutable edge variant for in-place position shifts during layout. */
type MutableC4LayoutEdge = Writable<C4LayoutEdge> & {
  points: { x: number; y: number }[];
};
import {
  LEGEND_PILL_FONT_SIZE,
  LEGEND_ENTRY_FONT_SIZE,
  LEGEND_HEIGHT,
  LEGEND_PILL_PAD,
  LEGEND_DOT_R,
  LEGEND_ENTRY_DOT_GAP,
  LEGEND_ENTRY_TRAIL,
  LEGEND_CAPSULE_PAD,
  measureLegendText,
} from '../utils/legend-constants';
import { measureText, wrapTextToWidth } from '../utils/text-measure';
import { fitC4Name, c4NameExtraHeight } from './label-fit';

/** dagre node label shape after layout(). */
interface DagreNodeLabel {
  x: number;
  y: number;
  width: number;
  height: number;
  [key: string]: unknown;
}

/** dagre edge label shape after layout(). */
interface DagreEdgeLabel {
  points: { x: number; y: number }[];
  [key: string]: unknown;
}

type DagreGraph = InstanceType<typeof dagre.graphlib.Graph>;

const gNode = (g: DagreGraph, name: string): DagreNodeLabel =>
  g.node(name) as DagreNodeLabel;
const gEdge = (
  g: DagreGraph,
  v: string,
  w: string
): DagreEdgeLabel | undefined => g.edge(v, w) as DagreEdgeLabel | undefined;

// ============================================================
// Types
// ============================================================

export interface C4LayoutNode {
  readonly id: string;
  readonly name: string;
  readonly type: 'person' | 'system' | 'container' | 'component';
  readonly description?: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly lineNumber: number;
  readonly color?: string;
  readonly shape?: C4Shape;
  readonly technology?: string;
  readonly drillable?: boolean;
  readonly importPath?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface C4LayoutEdge {
  readonly source: string;
  readonly target: string;
  readonly arrowType: C4ArrowType;
  readonly label?: string;
  readonly technology?: string;
  readonly lineNumber: number;
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
}

export interface C4LegendEntry {
  readonly value: string;
  readonly color: string;
}

export interface C4LegendGroup {
  readonly name: string;
  readonly entries: readonly C4LegendEntry[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface C4LayoutBoundary {
  readonly label: string;
  readonly typeLabel: string;
  readonly lineNumber: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** A `[Group]` boundary's own tag metadata, so the renderer can tint the
   *  frame (#585). Absent on element and deployment boundaries. */
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface C4LayoutResult {
  readonly nodes: readonly C4LayoutNode[];
  readonly edges: readonly C4LayoutEdge[];
  readonly legend: readonly C4LegendGroup[];
  readonly boundary?: C4LayoutBoundary;
  readonly groupBoundaries: readonly C4LayoutBoundary[];
  readonly width: number;
  readonly height: number;
}

// ============================================================
// Constants
// ============================================================

const MIN_NODE_WIDTH = 160;
const MAX_NODE_WIDTH = 260;
const TYPE_LABEL_HEIGHT = 18;
const DIVIDER_GAP = 6;
const NAME_HEIGHT = 20;
const NAME_FONT_SIZE = 14;
const DESC_LINE_HEIGHT = 16;
const DESC_FONT_SIZE = 11;
const CARD_V_PAD = 14;
const CARD_H_PAD = 20;
const MARGIN = 40;
const BOUNDARY_PAD = 40;
const GROUP_BOUNDARY_PAD = 24;

// Legend constants (match org)

// ============================================================
// Post-Layout Crossing Reduction
// ============================================================

interface NodeGeometry {
  y: number;
  width: number;
  height: number;
}

// Large penalty per edge-node collision — dominates the distance term so the
// sifter strongly prefers orderings where edges don't pass through other nodes.
const EDGE_NODE_COLLISION_WEIGHT = 5000;

/**
 * Swap the x/y and width/height of every node in a dagre graph, in place.
 *
 * `reduceCrossings` (and the penalty function it drives) are written in
 * top-down terms: rank is the y coordinate and within-rank order is x. Under
 * `rankdir: 'LR'` those roles are exchanged, so running the sifter directly on
 * an LR graph would bucket ranks by the ordering axis and then permute along
 * the rank axis — actively scrambling the layout rather than improving it.
 *
 * Transposing into TB space, sifting, and transposing back lets the one
 * crossing-reduction implementation serve both directions with no duplicated
 * geometry logic. The sifter only ever writes `.x`, which becomes `.y` again
 * on the way out — exactly the within-rank axis for LR.
 */
function transposeGraph(g: InstanceType<typeof dagre.graphlib.Graph>): void {
  for (const name of g.nodes()) {
    const pos = gNode(g, name);
    if (!pos) continue;
    [pos.x, pos.y] = [pos.y, pos.x];
    [pos.width, pos.height] = [pos.height, pos.width];
  }
  // Edge waypoints live in the same space. Without swapping them too, an
  // LR edge the sifter re-routes comes back in TB coordinates (#2328).
  for (const e of g.edges()) {
    const data = g.edge(e) as { points?: { x: number; y: number }[] };
    for (const p of data?.points ?? []) [p.x, p.y] = [p.y, p.x];
  }
}

/**
 * Copy an edge's dagre waypoints. Two relationships between the same pair
 * share one dagre edge, so handing out the same array lets the final shift
 * move it twice and detach the second edge from its cards (#2328).
 */
function copyEdgePoints(data: unknown): { x: number; y: number }[] {
  const pts = (data as { points?: { x: number; y: number }[] } | undefined)
    ?.points;
  return (pts ?? []).map((p) => ({ x: p.x, y: p.y }));
}

/**
 * Run the crossing-reduction sifter in whichever orientation the graph was
 * laid out in, transposing around it for `LR` (see {@link transposeGraph}).
 */
function reduceCrossingsForDirection(
  g: InstanceType<typeof dagre.graphlib.Graph>,
  direction: 'LR' | 'TB',
  edgeList: { source: string; target: string }[],
  nodeGroupMap?: Map<string, string>
): void {
  if (direction === 'LR') {
    transposeGraph(g);
    reduceCrossings(g, edgeList, nodeGroupMap);
    transposeGraph(g);
    return;
  }
  reduceCrossings(g, edgeList, nodeGroupMap);
}

/**
 * Compute penalty for an edge ordering. Uses degree-weighted edge distance:
 * long edges to high-degree nodes are penalized more than to low-degree nodes.
 * This places shared/important nodes closer to their neighbors, reducing
 * visual edge congestion.
 *
 * When nodeGeometry is provided, also adds a heavy penalty for each case where
 * a straight-line edge bounding box overlaps another node — driving the sifter
 * to prefer orderings that avoid edge-node collisions.
 */
function computeEdgePenalty(
  edgeList: { source: string; target: string }[],
  nodePositions: Map<string, number>,
  degrees: Map<string, number>,
  nodeGeometry?: Map<string, NodeGeometry>
): number {
  let penalty = 0;

  // Degree-weighted edge distance: longer edges to higher-degree nodes
  // are penalized more, pulling "important" (shared) nodes closer to
  // their neighbors.
  for (const edge of edgeList) {
    const sx = nodePositions.get(edge.source);
    const tx = nodePositions.get(edge.target);
    if (sx == null || tx == null) continue;
    const dist = Math.abs(sx - tx);
    const weight = Math.min(
      degrees.get(edge.source) ?? 1,
      degrees.get(edge.target) ?? 1
    );
    penalty += dist * weight;
  }

  // Edge-node collision penalty: for each edge A→B, check if any other node C
  // has its bounding box inside the straight-line bounding box of the edge.
  // Uses x from nodePositions (updated per permutation) and y/size from nodeGeometry.
  if (nodeGeometry) {
    for (const edge of edgeList) {
      const geomA = nodeGeometry.get(edge.source);
      const geomB = nodeGeometry.get(edge.target);
      if (!geomA || !geomB) continue;

      const ax = nodePositions.get(edge.source) ?? 0;
      const bx = nodePositions.get(edge.target) ?? 0;
      const ay = geomA.y;
      const by = geomB.y;

      // Skip edges within the same rank — they have no vertical span to check
      if (ay === by) continue;

      const edgeMinX = Math.min(ax, bx);
      const edgeMaxX = Math.max(ax, bx);
      const edgeMinY = Math.min(ay, by);
      const edgeMaxY = Math.max(ay, by);

      for (const [name, geomC] of nodeGeometry) {
        if (name === edge.source || name === edge.target) continue;
        const cx = nodePositions.get(name) ?? 0;
        const cy = geomC.y;
        const hw = geomC.width / 2;
        const hh = geomC.height / 2;

        // AABB overlap: node C's box intersects the edge's straight-line bounding box
        if (
          cx + hw > edgeMinX &&
          cx - hw < edgeMaxX &&
          cy + hh > edgeMinY &&
          cy - hh < edgeMaxY
        ) {
          penalty += EDGE_NODE_COLLISION_WEIGHT;
        }
      }
    }
  }

  return penalty;
}

/**
 * Post-dagre crossing reduction via permutation search.
 *
 * For each rank, tries all permutations (up to rank size 8) to find the
 * node ordering that minimizes degree-weighted edge distance. Nodes with
 * more connections (like a database shared by multiple services) get placed
 * closer to their neighbors, producing cleaner visual layouts.
 */
function reduceCrossings(
  g: InstanceType<typeof dagre.graphlib.Graph>,
  edgeList: { source: string; target: string }[],
  nodeGroupMap?: Map<string, string>
): void {
  if (edgeList.length < 2) return;

  // Compute degree (number of edges) for each node
  const degrees = new Map<string, number>();
  for (const edge of edgeList) {
    degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1);
    degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1);
  }

  // Build geometry map for edge-node collision scoring
  const nodeGeometry = new Map<string, NodeGeometry>();
  for (const name of g.nodes()) {
    const pos = gNode(g, name);
    if (pos)
      nodeGeometry.set(name, {
        y: pos.y,
        width: pos.width,
        height: pos.height,
      });
  }

  // Group nodes by rank
  const rankMap = new Map<number, string[]>();
  for (const name of g.nodes()) {
    const pos = gNode(g, name);
    if (!pos) continue;
    const rankY = Math.round(pos.y);
    if (!rankMap.has(rankY)) rankMap.set(rankY, []);
    rankMap.get(rankY)!.push(name);
  }

  // Sort each rank by current x position
  for (const [, rankNodes] of rankMap) {
    rankNodes.sort((a, b) => gNode(g, a).x - gNode(g, b).x);
  }

  let anyMoved = false;

  for (const [, rankNodes] of rankMap) {
    if (rankNodes.length < 2) continue;

    // When groups exist, partition rank nodes by group and only permute within groups
    const partitions: string[][] = [];
    if (nodeGroupMap && nodeGroupMap.size > 0) {
      const groupBuckets = new Map<string, string[]>();
      const ungrouped: string[] = [];
      for (const name of rankNodes) {
        const grp = nodeGroupMap.get(name);
        if (grp) {
          if (!groupBuckets.has(grp)) groupBuckets.set(grp, []);
          groupBuckets.get(grp)!.push(name);
        } else {
          ungrouped.push(name);
        }
      }
      for (const bucket of groupBuckets.values()) {
        if (bucket.length >= 2) partitions.push(bucket);
      }
      if (ungrouped.length >= 2) partitions.push(ungrouped);
    } else {
      partitions.push(rankNodes);
    }

    for (const partition of partitions) {
      if (partition.length < 2) continue;

      // Collect the x-slots for this partition (sorted)
      const xSlots = partition
        .map((name) => gNode(g, name).x)
        .sort((a, b) => a - b);

      // Build position map snapshot
      const basePositions = new Map<string, number>();
      for (const name of g.nodes()) {
        const pos = gNode(g, name);
        if (pos) basePositions.set(name, pos.x);
      }

      // Current penalty
      const currentPenalty = computeEdgePenalty(
        edgeList,
        basePositions,
        degrees,
        nodeGeometry
      );

      // Try permutations (feasible for partition sizes ≤ 8)
      let bestPerm = [...partition];
      let bestPenalty = currentPenalty;

      if (partition.length <= 8) {
        const perms = permutations(partition);
        for (const perm of perms) {
          const testPositions = new Map(basePositions);
          for (let i = 0; i < perm.length; i++) {
            testPositions.set(perm[i]!, xSlots[i]!);
          }
          const penalty = computeEdgePenalty(
            edgeList,
            testPositions,
            degrees,
            nodeGeometry
          );
          if (penalty < bestPenalty) {
            bestPenalty = penalty;
            bestPerm = [...perm];
          }
        }
      } else {
        // For large partitions, use adjacent swap
        const workingOrder = [...partition];
        let improved = true;
        let passes = 0;
        while (improved && passes < 10) {
          improved = false;
          passes++;
          for (let i = 0; i < workingOrder.length - 1; i++) {
            const testPositions = new Map(basePositions);
            for (let k = 0; k < workingOrder.length; k++) {
              testPositions.set(workingOrder[k]!, xSlots[k]!);
            }
            const before = computeEdgePenalty(
              edgeList,
              testPositions,
              degrees,
              nodeGeometry
            );

            [workingOrder[i], workingOrder[i + 1]] = [
              workingOrder[i + 1]!,
              workingOrder[i]!,
            ];
            const testPositions2 = new Map(basePositions);
            for (let k = 0; k < workingOrder.length; k++) {
              testPositions2.set(workingOrder[k]!, xSlots[k]!);
            }
            const after = computeEdgePenalty(
              edgeList,
              testPositions2,
              degrees,
              nodeGeometry
            );

            if (after < before) {
              improved = true;
              if (after < bestPenalty) {
                bestPenalty = after;
                bestPerm = [...workingOrder];
              }
            } else {
              [workingOrder[i], workingOrder[i + 1]] = [
                workingOrder[i + 1]!,
                workingOrder[i]!,
              ];
            }
          }
        }
      }

      // Apply best permutation if it differs from current
      if (bestPerm.some((name, i) => name !== partition[i])) {
        for (let i = 0; i < bestPerm.length; i++) {
          gNode(g, bestPerm[i]!).x = xSlots[i]!;
          // Update in the original rankNodes too
          const rankIdx = rankNodes.indexOf(partition[i]!);
          if (rankIdx >= 0) rankNodes[rankIdx] = bestPerm[i]!;
        }
        anyMoved = true;
      }
    }
  }

  // Recompute edge waypoints if any positions changed
  if (anyMoved) {
    for (const edge of edgeList) {
      const edgeData = gEdge(g, edge.source, edge.target);
      if (!edgeData) continue;
      const srcPos = gNode(g, edge.source);
      const tgtPos = gNode(g, edge.target);
      if (!srcPos || !tgtPos) continue;

      const srcBottom = { x: srcPos.x, y: srcPos.y + srcPos.height / 2 };
      const tgtTop = { x: tgtPos.x, y: tgtPos.y - tgtPos.height / 2 };
      const midY = (srcBottom.y + tgtTop.y) / 2;

      edgeData.points = [
        srcBottom,
        { x: srcBottom.x, y: midY },
        { x: tgtTop.x, y: midY },
        tgtTop,
      ];
    }
  }
}

/** Generate all permutations of an array (Heap's algorithm). */
function permutations<T>(arr: T[]): T[][] {
  const result: T[][] = [];
  const a = [...arr];
  const n = a.length;
  const c = new Array(n).fill(0) as number[];

  result.push([...a]);

  let i = 0;
  while (i < n) {
    if (c[i]! < i) {
      if (i % 2 === 0) {
        [a[0], a[i]] = [a[i]!, a[0]!];
      } else {
        [a[c[i]!], a[i]] = [a[i]!, a[c[i]!]!];
      }
      result.push([...a]);
      c[i]!++;
      i = 0;
    } else {
      c[i] = 0;
      i++;
    }
  }

  return result;
}

// ============================================================
// Roll-Up Logic
// ============================================================

export interface ContextRelationship {
  sourceName: string;
  targetName: string;
  label?: string;
  technology?: string;
  arrowType: C4ArrowType;
  lineNumber: number;
}

/**
 * Build a map from element name → top-level ancestor name.
 * Top-level elements map to themselves.
 */
function buildOwnershipMap(
  elements: readonly C4Element[]
): Map<string, string> {
  const map = new Map<string, string>();

  function walk(el: C4Element, ancestor: string): void {
    map.set(el.name, ancestor);
    for (const child of el.children) {
      walk(child, ancestor);
    }
    for (const group of el.groups) {
      for (const child of group.children) {
        walk(child, ancestor);
      }
    }
  }

  for (const el of elements) {
    walk(el, el.name);
  }

  return map;
}

/**
 * Collect all relationships from the entire element tree.
 */
function collectAllRelationships(
  elements: readonly C4Element[],
  _ownerMap: Map<string, string>
): { sourceName: string; rel: C4Relationship }[] {
  const result: { sourceName: string; rel: C4Relationship }[] = [];

  function walk(el: C4Element): void {
    for (const rel of el.relationships) {
      result.push({ sourceName: el.name, rel });
    }
    for (const child of el.children) {
      walk(child);
    }
    for (const group of el.groups) {
      for (const child of group.children) {
        walk(child);
      }
    }
  }

  for (const el of elements) {
    walk(el);
  }

  return result;
}

/**
 * Roll up container/component-level relationships to system-to-system edges.
 * - Skips internal relationships (same top-level ancestor).
 * - Deduplicates: same source→target pair keeps only one (first seen).
 * - Explicit system-level relationships override rolled-up ones.
 */
export function rollUpContextRelationships(
  parsed: ParsedC4
): ContextRelationship[] {
  const ownerMap = buildOwnershipMap(parsed.elements);
  const allRels = collectAllRelationships(parsed.elements, ownerMap);

  // Also include orphan relationships
  // Separate system-level (explicit) from nested (rolled-up)
  const topLevelNames = new Set(parsed.elements.map((e) => e.name));
  const explicitKeys = new Set<string>();
  const explicit: ContextRelationship[] = [];
  const nested: ContextRelationship[] = [];

  for (const { sourceName, rel } of allRels) {
    const sourceAncestor = ownerMap.get(sourceName) ?? sourceName;
    const targetAncestor = ownerMap.get(rel.target) ?? rel.target;

    // Skip internal relationships (both in same system)
    if (sourceAncestor === targetAncestor) continue;

    const entry: ContextRelationship = {
      sourceName: sourceAncestor,
      targetName: targetAncestor,
      ...(rel.label !== undefined && { label: rel.label }),
      ...(rel.technology !== undefined && { technology: rel.technology }),
      arrowType: rel.arrowType,
      lineNumber: rel.lineNumber,
    };

    // Check if source is a top-level element (explicit system-level rel)
    if (topLevelNames.has(sourceName) && sourceName === sourceAncestor) {
      const key = `${sourceAncestor}→${targetAncestor}`;
      explicitKeys.add(key);
      explicit.push(entry);
    } else {
      nested.push(entry);
    }
  }

  // Deduplicate: explicit overrides rolled-up
  const result = [...explicit];
  const seenKeys = new Set(explicitKeys);

  for (const rel of nested) {
    const key = `${rel.sourceName}→${rel.targetName}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      result.push(rel);
    }
  }

  return result;
}

// ============================================================
// Tag Group Color Resolution
// ============================================================

function resolveNodeColor(
  el: C4Element,
  tagGroups: readonly TagGroup[],
  activeGroupName: string | null,
  ancestors?: readonly C4Element[]
): string | undefined {
  // Check metadata for explicit color
  const colorMeta = el.metadata['color'];
  if (colorMeta) return colorMeta;
  if (!activeGroupName) return undefined;

  const group = tagGroups.find(
    (g) => g.name.toLowerCase() === activeGroupName.toLowerCase()
  );
  if (!group) return undefined;
  const key = tagAttrKey(group.name);
  // Walk inheritance chain: element → ancestors (container → system)
  let metaValue: string | undefined = el.metadata[key];
  if (!metaValue && ancestors) {
    for (const ancestor of ancestors) {
      metaValue = ancestor.metadata[key];
      if (metaValue) break;
    }
  }
  const resolvedValue = metaValue ?? group.defaultValue;
  if (!resolvedValue) return UNTAGGED_TAG_COLOR;
  return (
    group.entries.find(
      (e) => e.value.toLowerCase() === resolvedValue.toLowerCase()
    )?.color ?? UNTAGGED_TAG_COLOR
  );
}

// ============================================================
// Node Sizing
// ============================================================

/** Keys to exclude from the below-divider metadata display. */
const META_EXCLUDE_KEYS = new Set([
  'description',
  'tech',
  'technology',
  'is a',
]);

/** Collect displayable metadata entries for a container card. */
export function collectCardMetadata(
  metadata: Record<string, string>
): { key: string; value: string }[] {
  const entries: { key: string; value: string }[] = [];
  // Technology first
  const tech = metadata['tech'] ?? metadata['technology'];
  if (tech) entries.push({ key: 'Technology', value: tech });
  // Then other metadata (tag groups, etc.)
  for (const [k, v] of Object.entries(metadata)) {
    if (META_EXCLUDE_KEYS.has(k.toLowerCase())) continue;
    // Capitalize key for display
    const displayKey = k.charAt(0).toUpperCase() + k.slice(1);
    entries.push(unitizeMeta(displayKey, v));
  }
  return entries;
}

/**
 * Room the two lobed shapes need beyond their text (#654). `CLOUD_BUMP` and
 * `QUEUE_CAP` come from `shape-caps`, the same values the drawers use: the
 * renderer draws inside the box this function hands dagre, so a bump the box
 * does not know about is a bump taken out of the card's own padding.
 * `database`/`cache` do exactly that and are deliberately left alone —
 * reserving height for them now would move every existing C4 layout.
 */

export function computeC4NodeDimensions(
  el: C4Element,
  options?: { showTechnology?: boolean }
): { width: number; height: number } {
  // Width: based on name length, clamped
  const nameWidth = measureText(el.name, NAME_FONT_SIZE) + CARD_H_PAD * 2;
  let width = Math.max(MIN_NODE_WIDTH, Math.min(MAX_NODE_WIDTH, nameWidth));

  if (options?.showTechnology) {
    // Container card layout: name + description | divider | metadata rows
    // (no type label — containers are the default in container view)
    let height = CARD_V_PAD + NAME_HEIGHT;

    // Metadata rows below divider. Sized first: they can widen the card, and
    // the description wraps to the final width, as the renderer wraps it.
    const metaEntries = collectCardMetadata(el.metadata);
    if (metaEntries.length > 0) {
      height += DIVIDER_GAP; // divider
      height += metaEntries.length * META_LINE_HEIGHT;
      // Widen card if metadata rows need more space
      // Values share one column after the longest key, so the widest row is
      // that key plus the widest value, which may come from different rows.
      const maxKeyWidth = Math.max(
        ...metaEntries.map((e) => measureText(`${e.key}: `, META_FONT_SIZE))
      );
      const maxValueWidth = Math.max(
        ...metaEntries.map((e) => measureText(e.value, META_FONT_SIZE))
      );
      const maxMetaWidth = maxKeyWidth + maxValueWidth + CARD_H_PAD * 2;
      if (maxMetaWidth > width) width = Math.min(MAX_NODE_WIDTH, maxMetaWidth);
    }

    const desc = el.description?.join('\n');
    if (desc) {
      const contentWidth = width - CARD_H_PAD * 2;
      const lines = wrapTextToWidth(desc, DESC_FONT_SIZE, contentWidth);
      height += lines.length * DESC_LINE_HEIGHT;
    }

    height += CARD_V_PAD;
    return withNameRoom(el, padForShape(el, width, height));
  }

  // Context card layout: type + name | divider | description
  let height = CARD_V_PAD + TYPE_LABEL_HEIGHT + DIVIDER_GAP + NAME_HEIGHT;

  const desc = el.description?.join('\n');
  if (desc) {
    const contentWidth = width - CARD_H_PAD * 2;
    const lines = wrapTextToWidth(desc, DESC_FONT_SIZE, contentWidth);
    height += lines.length * DESC_LINE_HEIGHT;
  }

  height += CARD_V_PAD;

  return withNameRoom(el, padForShape(el, width, height));
}

/**
 * Grow a card for a name that wraps (#2426). The name is fitted to the final
 * width, exactly as the renderers fit it (c4/label-fit.ts); a one-line name
 * adds nothing, so short names keep today's box.
 */
function withNameRoom(
  el: C4Element,
  dims: { width: number; height: number }
): { width: number; height: number } {
  const name = fitC4Name(el.name, dims.width, el.shape, el.type === 'person');
  return { width: dims.width, height: dims.height + c4NameExtraHeight(name) };
}

/**
 * Give a cloud its lobes and a queue its end caps, so neither eats the card's
 * own padding (#654). Every other shape is returned untouched.
 */
function padForShape(
  el: C4Element,
  width: number,
  height: number
): { width: number; height: number } {
  if (el.shape === 'cloud') return { width, height: height + CLOUD_BUMP * 2 };
  // Three caps, not two: the near cap bulges one more into the body (#2360).
  if (el.shape === 'queue') return { width: width + QUEUE_CAP * 3, height };
  return { width, height };
}

// ============================================================
// Legend Helpers
// ============================================================

function computeLegendGroups(
  allTagGroups: readonly TagGroup[],
  parsed: ParsedC4
): Writable<C4LegendGroup>[] {
  const result: Writable<C4LegendGroup>[] = [];

  // The legend lists only tag values something in the diagram uses (whole
  // diagram, not just the visible level): elements, boundaries, deployment nodes.
  const usedRecords: Readonly<Record<string, string>>[] = [];
  const boundaryRecords: Readonly<Record<string, string>>[] = [];
  const walkEl = (els: readonly C4Element[]): void => {
    for (const el of els) {
      usedRecords.push(el.metadata);
      for (const g of el.groups) {
        if (g.metadata) boundaryRecords.push(g.metadata);
        walkEl(g.children);
      }
      walkEl(el.children);
    }
  };
  walkEl(parsed.elements);
  const walkDep = (nodes: readonly C4DeploymentNode[]): void => {
    for (const n of nodes) {
      usedRecords.push(n.metadata);
      walkDep(n.children);
    }
  };
  walkDep(parsed.deployment);
  const tagGroups = keepUsedTagValues(
    allTagGroups,
    parsed.tagGroups,
    usedRecords,
    boundaryRecords
  );

  for (const group of tagGroups) {
    const entries: C4LegendEntry[] = [];
    for (const entry of group.entries) {
      entries.push({ value: entry.value, color: entry.color });
    }
    if (entries.length === 0) continue;

    // Compute pill width: group name + entries
    const nameW =
      measureLegendText(group.name, LEGEND_PILL_FONT_SIZE) +
      LEGEND_PILL_PAD * 2;
    let capsuleW = LEGEND_CAPSULE_PAD;
    for (const e of entries) {
      capsuleW +=
        LEGEND_DOT_R * 2 +
        LEGEND_ENTRY_DOT_GAP +
        measureLegendText(e.value, LEGEND_ENTRY_FONT_SIZE) +
        LEGEND_ENTRY_TRAIL;
    }
    capsuleW += LEGEND_CAPSULE_PAD;

    result.push({
      name: group.name,
      entries,
      x: 0,
      y: 0,
      width: nameW + capsuleW,
      height: LEGEND_HEIGHT,
    });
  }

  return result;
}

// ============================================================
// Adaptive Spacing
// ============================================================

/**
 * Compute dagre graph spacing based on edge density.
 * Nodes with high fan-out (many labeled edges) need more inter-rank
 * space so labels don't overlap. Returns ranksep and edgesep.
 */
function computeAdaptiveSpacing(
  edges: { sourceName: string; label?: string; technology?: string }[]
): { nodesep: number; ranksep: number; edgesep: number } {
  // Count max labeled out-degree for any single source node
  const outDegree = new Map<string, number>();
  for (const edge of edges) {
    if (edge.label || edge.technology) {
      outDegree.set(edge.sourceName, (outDegree.get(edge.sourceName) ?? 0) + 1);
    }
  }
  const maxFanOut = Math.max(0, ...outDegree.values());

  // Scale spacing: each additional fan-out edge needs more room for its label.
  // nodesep: wider horizontal gaps give fan-out edges distinct angles,
  // making it clear which label belongs to which line.
  const nodesep = Math.max(80, 60 + maxFanOut * 20);
  const ranksep = Math.max(140, 100 + maxFanOut * 35);
  const edgesep = Math.max(30, 20 + maxFanOut * 8);

  return { nodesep, ranksep, edgesep };
}

// ============================================================
// Main Layout
// ============================================================

export function layoutC4Context(
  parsed: ParsedC4,
  activeTagGroup?: string | null
): C4LayoutResult {
  // Filter to person + system elements only
  const contextElements = parsed.elements.filter(
    (el) => el.type === 'person' || el.type === 'system'
  );

  if (contextElements.length === 0) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  // Roll up relationships
  const contextRels = rollUpContextRelationships(parsed);

  // Compute adaptive spacing based on edge density
  const spacing = computeAdaptiveSpacing(contextRels);
  const direction = parsed.direction;

  // Create dagre graph
  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: direction,
    nodesep: spacing.nodesep,
    ranksep: spacing.ranksep,
    edgesep: spacing.edgesep,
  });
  g.setDefaultEdgeLabel(() => ({}));

  // Add nodes
  const nameToElement = new Map<string, C4Element>();
  for (const el of contextElements) {
    nameToElement.set(el.name, el);
    const dims = computeC4NodeDimensions(el);
    g.setNode(el.name, { width: dims.width, height: dims.height });
  }

  // Add edges — only between known nodes
  const validRels: ContextRelationship[] = [];
  for (const rel of contextRels) {
    if (
      nameToElement.has(rel.sourceName) &&
      nameToElement.has(rel.targetName)
    ) {
      validRels.push(rel);
      g.setEdge(rel.sourceName, rel.targetName, { label: rel.label ?? '' });
    }
  }

  // Run layout
  dagre.layout(g);

  // Post-dagre crossing reduction
  reduceCrossingsForDirection(
    g,
    direction,
    validRels.map((r) => ({ source: r.sourceName, target: r.targetName }))
  );

  // Extract positioned nodes
  const nodes: Writable<C4LayoutNode>[] = contextElements.map(
    (el): Writable<C4LayoutNode> => {
      const pos = g.node(el.name);
      const color = resolveNodeColor(
        el,
        parsed.tagGroups,
        activeTagGroup ?? null
      );
      const hasContainers =
        el.children.some((c) => c.type === 'container') ||
        el.groups.some((g) => g.children.some((c) => c.type === 'container'));
      const description = el.description?.join('\n');
      const drillable = hasContainers || el.importPath ? true : undefined;
      return {
        id: el.name,
        name: el.name,
        type: el.type,
        ...(description !== undefined && { description }),
        metadata: el.metadata,
        lineNumber: el.lineNumber,
        ...(color !== undefined && { color }),
        ...(drillable !== undefined && { drillable }),
        ...(el.importPath !== undefined && { importPath: el.importPath }),
        x: pos.x,
        y: pos.y,
        width: pos.width,
        height: pos.height,
      };
    }
  );

  // Extract edges with waypoints
  const edges: MutableC4LayoutEdge[] = validRels.map(
    (rel): MutableC4LayoutEdge => {
      const edgeData = g.edge(rel.sourceName, rel.targetName);
      return {
        source: rel.sourceName,
        target: rel.targetName,
        arrowType: rel.arrowType,
        ...(rel.label !== undefined && { label: rel.label }),
        ...(rel.technology !== undefined && { technology: rel.technology }),
        lineNumber: rel.lineNumber,
        points: copyEdgePoints(edgeData),
      };
    }
  );

  // Compute bounding box of all content (nodes + edge points)
  const bb = new Bounds();
  for (const node of nodes) {
    bb.addCentred(node);
  }
  for (const edge of edges) {
    bb.addPoints(edge.points);
  }

  // Shift everything so content starts at (MARGIN, MARGIN)
  if (nodes.length > 0) {
    const shiftX = MARGIN - bb.minX;
    const shiftY = MARGIN - bb.minY;
    translateInPlace(nodes, shiftX, shiftY);
    for (const edge of edges) {
      translateInPlace(edge.points, shiftX, shiftY);
    }
  }

  let totalWidth = nodes.length > 0 ? bb.maxX - bb.minX + MARGIN * 2 : 0;
  let totalHeight = nodes.length > 0 ? bb.maxY - bb.minY + MARGIN * 2 : 0;

  // Legend: show all defined tag groups and entries so users see the full
  // tag vocabulary regardless of which elements are visible at this view level.
  const legendGroups = computeLegendGroups(
    legendSuppressed(parsed.options) ? [] : parsed.tagGroups,
    parsed
  );

  // Position legend below diagram
  if (legendGroups.length > 0) {
    const legendY = totalHeight + MARGIN;
    let legendX = MARGIN;
    for (const lg of legendGroups) {
      lg.x = legendX;
      lg.y = legendY;
      legendX += lg.width + 12;
    }
    const legendRight = legendX;
    const legendBottom = legendY + LEGEND_HEIGHT;
    if (legendRight > totalWidth) totalWidth = legendRight;
    if (legendBottom > totalHeight) totalHeight = legendBottom;
  }

  return {
    nodes,
    edges,
    legend: legendGroups,
    groupBoundaries: [],
    width: totalWidth,
    height: totalHeight,
  };
}

// ============================================================
// Container-Level Layout
// ============================================================

/**
 * Layout containers within a specific system, plus external elements
 * that have relationships with those containers.
 */
export function layoutC4Containers(
  parsed: ParsedC4,
  systemName: string,
  activeTagGroup?: string | null
): C4LayoutResult {
  // Find the system element by name
  const system = parsed.elements.find(
    (el) => el.name.toLowerCase() === systemName.toLowerCase()
  );
  if (!system) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  // Collect all containers: direct children + group children
  const containers: C4Element[] = [];
  for (const child of system.children) {
    if (child.type === 'container') containers.push(child);
  }
  for (const group of system.groups) {
    for (const child of group.children) {
      if (child.type === 'container') containers.push(child);
    }
  }

  if (containers.length === 0) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  const containerNames = new Set(containers.map((c) => c.name.toLowerCase()));

  // Build name → element map for all top-level elements
  const topElementsByName = new Map<string, C4Element>();
  for (const el of parsed.elements) {
    topElementsByName.set(el.name.toLowerCase(), el);
  }

  // Identify external elements: targets of container relationships that aren't
  // in this system, OR top-level elements that target containers in this system
  const externalNames = new Set<string>();

  // Forward: container → target outside this system
  for (const container of containers) {
    for (const rel of container.relationships) {
      const targetLower = rel.target.toLowerCase();
      if (!containerNames.has(targetLower)) {
        externalNames.add(targetLower);
      }
    }
  }

  // Reverse: top-level elements (and their children) that target containers in this system
  const ownerMap = buildOwnershipMap(parsed.elements);
  const allRels = collectAllRelationships(parsed.elements, ownerMap);
  for (const { sourceName, rel } of allRels) {
    const sourceAncestor = ownerMap.get(sourceName) ?? sourceName;
    // Skip relationships from within this system
    if (sourceAncestor.toLowerCase() === system.name.toLowerCase()) continue;
    // Check if target is a container in this system
    if (containerNames.has(rel.target.toLowerCase())) {
      externalNames.add(sourceAncestor.toLowerCase());
    }
  }

  // Resolve external elements
  const externals: C4Element[] = [];
  for (const name of externalNames) {
    const el = topElementsByName.get(name);
    if (el) externals.push(el);
  }

  // Build element-to-group mapping for compound graph
  const elementToGroup = new Map<
    string,
    {
      name: string;
      lineNumber: number;
      metadata?: Readonly<Record<string, string>>;
    }
  >();
  for (const group of system.groups) {
    for (const child of group.children) {
      if (child.type === 'container') {
        elementToGroup.set(child.name, {
          name: group.name,
          lineNumber: group.lineNumber,
          ...(group.metadata && { metadata: group.metadata }),
        });
      }
    }
  }
  const hasGroups = elementToGroup.size > 0;
  const direction = parsed.direction;

  // Create dagre graph — use compound when groups exist
  const g = hasGroups
    ? new dagre.graphlib.Graph({ compound: true })
    : new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));

  // Add virtual group parent nodes
  if (hasGroups) {
    const seenGroups = new Set<string>();
    for (const { name } of elementToGroup.values()) {
      if (!seenGroups.has(name)) {
        seenGroups.add(name);
        g.setNode('__group_' + name, {});
      }
    }
  }

  // Add container nodes
  const nameToElement = new Map<string, C4Element>();
  for (const el of containers) {
    nameToElement.set(el.name, el);
    const dims = computeC4NodeDimensions(el, { showTechnology: true });
    g.setNode(el.name, { width: dims.width, height: dims.height });
    // Set group parent
    const grp = elementToGroup.get(el.name);
    if (grp) {
      g.setParent(el.name, '__group_' + grp.name);
    }
  }

  // Add external nodes
  for (const el of externals) {
    nameToElement.set(el.name, el);
    // Sized as it is drawn: a container or component keeps its metadata rows.
    const dims = computeC4NodeDimensions(el, {
      showTechnology: el.type === 'container' || el.type === 'component',
    });
    g.setNode(el.name, { width: dims.width, height: dims.height });
  }

  // Collect container-level relationships (not rolled up)
  interface ContainerRel {
    sourceName: string;
    targetName: string;
    label?: string;
    technology?: string;
    arrowType: C4ArrowType;
    lineNumber: number;
  }

  const containerRels: ContainerRel[] = [];
  const seenEdgeKeys = new Set<string>();

  // Forward: container → target
  for (const container of containers) {
    for (const rel of container.relationships) {
      const targetEl = nameToElement.get(rel.target);
      if (!targetEl) continue;
      const key = `${container.name}→${rel.target}`;
      if (!seenEdgeKeys.has(key)) {
        seenEdgeKeys.add(key);
        containerRels.push({
          sourceName: container.name,
          targetName: rel.target,
          ...(rel.label !== undefined && { label: rel.label }),
          ...(rel.technology !== undefined && { technology: rel.technology }),
          arrowType: rel.arrowType,
          lineNumber: rel.lineNumber,
        });
      }
    }
  }

  // Reverse: external → container (find specific container-level relationships)
  for (const { sourceName, rel } of allRels) {
    const sourceAncestor = ownerMap.get(sourceName) ?? sourceName;
    if (sourceAncestor.toLowerCase() === system.name.toLowerCase()) continue;
    if (containerNames.has(rel.target.toLowerCase())) {
      const externalEl = nameToElement.get(sourceAncestor);
      if (!externalEl) continue;
      const key = `${sourceAncestor}→${rel.target}`;
      if (!seenEdgeKeys.has(key)) {
        seenEdgeKeys.add(key);
        containerRels.push({
          sourceName: sourceAncestor,
          targetName: rel.target,
          ...(rel.label !== undefined && { label: rel.label }),
          ...(rel.technology !== undefined && { technology: rel.technology }),
          arrowType: rel.arrowType,
          lineNumber: rel.lineNumber,
        });
      }
    }
  }

  // Compute adaptive spacing based on edge fan-out
  const spacing = computeAdaptiveSpacing(containerRels);
  g.setGraph({
    rankdir: direction,
    nodesep: spacing.nodesep,
    ranksep: spacing.ranksep,
    edgesep: spacing.edgesep,
  });

  // Add edges to dagre
  for (const rel of containerRels) {
    if (
      nameToElement.has(rel.sourceName) &&
      nameToElement.has(rel.targetName)
    ) {
      g.setEdge(rel.sourceName, rel.targetName, { label: rel.label ?? '' });
    }
  }

  // Run layout
  dagre.layout(g);

  // Post-dagre crossing reduction (with group-aware partitioning)
  const nodeGroupMap = hasGroups
    ? new Map([...elementToGroup.entries()].map(([k, v]) => [k, v.name]))
    : undefined;
  reduceCrossingsForDirection(
    g,
    direction,
    containerRels
      .filter(
        (r) =>
          nameToElement.has(r.sourceName) && nameToElement.has(r.targetName)
      )
      .map((r) => ({ source: r.sourceName, target: r.targetName })),
    nodeGroupMap
  );

  // Extract positioned nodes
  const nodes: Writable<C4LayoutNode>[] = [];
  for (const el of containers) {
    const pos = g.node(el.name);
    const color = resolveNodeColor(
      el,
      parsed.tagGroups,
      activeTagGroup ?? null
    );
    const tech = el.metadata['tech'] ?? el.metadata['technology'];
    const hasComponents =
      el.children.some((c) => c.type === 'component') ||
      el.groups.some((grp) => grp.children.some((c) => c.type === 'component'));
    const description = el.description?.join('\n');
    const drillable = hasComponents || el.importPath ? true : undefined;
    nodes.push({
      id: el.name,
      name: el.name,
      type: 'container',
      ...(description !== undefined && { description }),
      metadata: el.metadata,
      lineNumber: el.lineNumber,
      ...(color !== undefined && { color }),
      shape: el.shape,
      ...(tech !== undefined && { technology: tech }),
      ...(drillable !== undefined && { drillable }),
      ...(el.importPath !== undefined && { importPath: el.importPath }),
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
    });
  }

  for (const el of externals) {
    const pos = g.node(el.name);
    const color = resolveNodeColor(
      el,
      parsed.tagGroups,
      activeTagGroup ?? null
    );
    const description = el.description?.join('\n');
    nodes.push({
      id: el.name,
      name: el.name,
      type: el.type,
      ...(description !== undefined && { description }),
      metadata: el.metadata,
      lineNumber: el.lineNumber,
      ...(color !== undefined && { color }),
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
    });
  }

  // Extract edges
  const edges: MutableC4LayoutEdge[] = containerRels
    .filter(
      (rel) =>
        nameToElement.has(rel.sourceName) && nameToElement.has(rel.targetName)
    )
    .map((rel): MutableC4LayoutEdge => {
      const edgeData = g.edge(rel.sourceName, rel.targetName);
      return {
        source: rel.sourceName,
        target: rel.targetName,
        arrowType: rel.arrowType,
        ...(rel.label !== undefined && { label: rel.label }),
        ...(rel.technology !== undefined && { technology: rel.technology }),
        lineNumber: rel.lineNumber,
        points: copyEdgePoints(edgeData),
      };
    });

  // Compute boundary box from container nodes only
  const containerNodes = nodes.filter((n) => n.type === 'container');
  const bBounds = new Bounds();
  for (const n of containerNodes) {
    bBounds.addCentred(n);
  }

  const boundary: Writable<C4LayoutBoundary> = {
    label: system.name,
    typeLabel: 'system',
    lineNumber: system.lineNumber,
    ...bBounds.padded(BOUNDARY_PAD),
  };

  // Compute group boundaries from member node positions
  const groupBoundaries: Writable<C4LayoutBoundary>[] = [];
  if (hasGroups) {
    const nodeMap = new Map(containerNodes.map((n) => [n.name, n]));
    const seenGroups = new Map<
      string,
      {
        lineNumber: number;
        members: Writable<C4LayoutNode>[];
        metadata?: Readonly<Record<string, string>>;
      }
    >();
    for (const [elName, grp] of elementToGroup) {
      const node = nodeMap.get(elName);
      if (!node) continue;
      if (!seenGroups.has(grp.name)) {
        seenGroups.set(grp.name, {
          lineNumber: grp.lineNumber,
          members: [],
          ...(grp.metadata && { metadata: grp.metadata }),
        });
      }
      seenGroups.get(grp.name)!.members.push(node);
    }
    for (const [groupName, { lineNumber, members, metadata }] of seenGroups) {
      if (members.length === 0) continue;
      const gBounds = new Bounds();
      for (const m of members) {
        gBounds.addCentred(m);
      }
      groupBoundaries.push({
        label: groupName,
        typeLabel: 'group',
        lineNumber,
        ...gBounds.padded(GROUP_BOUNDARY_PAD),
        ...(metadata && { metadata }),
      });
    }
  }

  // Compute bounding box of all content (nodes + boundary + group boundaries + edge points)
  const bb = new Bounds();
  for (const node of nodes) {
    bb.addCentred(node);
  }
  bb.addRect(boundary);
  for (const gb of groupBoundaries) {
    bb.addRect(gb);
  }
  for (const edge of edges) {
    bb.addPoints(edge.points);
  }

  // Shift everything so content starts at (MARGIN, MARGIN)
  const shiftX = MARGIN - bb.minX;
  const shiftY = MARGIN - bb.minY;
  translateInPlace(nodes, shiftX, shiftY);
  translateInPlace([boundary], shiftX, shiftY);
  translateInPlace(groupBoundaries, shiftX, shiftY);
  for (const edge of edges) {
    translateInPlace(edge.points, shiftX, shiftY);
  }

  let totalWidth = bb.maxX - bb.minX + MARGIN * 2;
  let totalHeight = bb.maxY - bb.minY + MARGIN * 2;

  const legendGroups = computeLegendGroups(
    legendSuppressed(parsed.options) ? [] : parsed.tagGroups,
    parsed
  );

  // Position legend below diagram
  if (legendGroups.length > 0) {
    const legendY = totalHeight + MARGIN;
    let legendX = MARGIN;
    for (const lg of legendGroups) {
      lg.x = legendX;
      lg.y = legendY;
      legendX += lg.width + 12;
    }
    const legendRight = legendX;
    const legendBottom = legendY + LEGEND_HEIGHT;
    if (legendRight > totalWidth) totalWidth = legendRight;
    if (legendBottom > totalHeight) totalHeight = legendBottom;
  }

  return {
    nodes,
    edges,
    legend: legendGroups,
    boundary,
    groupBoundaries,
    width: totalWidth,
    height: totalHeight,
  };
}

// ============================================================
// Component-Level Layout
// ============================================================

/**
 * Layout components within a specific container, plus external elements
 * that have relationships with those components.
 */
export function layoutC4Components(
  parsed: ParsedC4,
  systemName: string,
  containerName: string,
  activeTagGroup?: string | null
): C4LayoutResult {
  // Find the system element by name
  const system = parsed.elements.find(
    (el) => el.name.toLowerCase() === systemName.toLowerCase()
  );
  if (!system) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  // Find the container within the system (direct children + group children)
  let targetContainer: C4Element | undefined;
  for (const child of system.children) {
    if (
      child.type === 'container' &&
      child.name.toLowerCase() === containerName.toLowerCase()
    ) {
      targetContainer = child;
      break;
    }
  }
  if (!targetContainer) {
    for (const group of system.groups) {
      for (const child of group.children) {
        if (
          child.type === 'container' &&
          child.name.toLowerCase() === containerName.toLowerCase()
        ) {
          targetContainer = child;
          break;
        }
      }
      if (targetContainer) break;
    }
  }
  if (!targetContainer) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  // Collect all components: direct children + group children
  const components: C4Element[] = [];
  for (const child of targetContainer.children) {
    if (child.type === 'component') components.push(child);
  }
  for (const group of targetContainer.groups) {
    for (const child of group.children) {
      if (child.type === 'component') components.push(child);
    }
  }

  if (components.length === 0) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  const componentNames = new Set(components.map((c) => c.name.toLowerCase()));

  // Build name → element map for all top-level elements and containers in this system
  const topElementsByName = new Map<string, C4Element>();
  for (const el of parsed.elements) {
    topElementsByName.set(el.name.toLowerCase(), el);
    // Also index containers in every system for external container resolution
    for (const child of el.children) {
      if (child.type === 'container') {
        topElementsByName.set(child.name.toLowerCase(), child);
      }
    }
    for (const group of el.groups) {
      for (const child of group.children) {
        if (child.type === 'container') {
          topElementsByName.set(child.name.toLowerCase(), child);
        }
      }
    }
  }

  // Identify external elements: targets of component relationships not in this container,
  // or elements whose relationships target components in this container
  const externalNames = new Set<string>();

  // Forward: component → target outside this container
  for (const component of components) {
    for (const rel of component.relationships) {
      const targetLower = rel.target.toLowerCase();
      if (!componentNames.has(targetLower)) {
        externalNames.add(targetLower);
      }
    }
  }

  // Reverse: any element that targets a component in this container
  const ownerMap = buildOwnershipMap(parsed.elements);
  const allRels = collectAllRelationships(parsed.elements, ownerMap);
  for (const { sourceName, rel } of allRels) {
    // Skip relationships from within this container
    if (componentNames.has(sourceName.toLowerCase())) continue;
    // Check if target is a component in this container
    if (componentNames.has(rel.target.toLowerCase())) {
      // Resolve to the most specific known element: if source is a container, use it;
      // otherwise roll up to system ancestor
      const sourceAncestor = ownerMap.get(sourceName) ?? sourceName;
      // If source is inside the same container, skip
      if (sourceAncestor.toLowerCase() === targetContainer.name.toLowerCase())
        continue;
      if (sourceAncestor.toLowerCase() === system.name.toLowerCase()) {
        // Source is in same system — try to resolve to container level
        const sourceLower = sourceName.toLowerCase();
        if (topElementsByName.has(sourceLower)) {
          externalNames.add(sourceLower);
        } else {
          externalNames.add(sourceAncestor.toLowerCase());
        }
      } else {
        externalNames.add(sourceAncestor.toLowerCase());
      }
    }
  }

  // Resolve external elements
  const externals: C4Element[] = [];
  for (const name of externalNames) {
    const el = topElementsByName.get(name);
    if (el) externals.push(el);
  }

  // Build element-to-group mapping for compound graph
  const elementToGroup = new Map<
    string,
    {
      name: string;
      lineNumber: number;
      metadata?: Readonly<Record<string, string>>;
    }
  >();
  for (const group of targetContainer.groups) {
    for (const child of group.children) {
      if (child.type === 'component') {
        elementToGroup.set(child.name, {
          name: group.name,
          lineNumber: group.lineNumber,
          ...(group.metadata && { metadata: group.metadata }),
        });
      }
    }
  }
  const hasGroups = elementToGroup.size > 0;
  const direction = parsed.direction;

  // Create dagre graph — use compound when groups exist
  const g = hasGroups
    ? new dagre.graphlib.Graph({ compound: true })
    : new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));

  // Add virtual group parent nodes
  if (hasGroups) {
    const seenGroups = new Set<string>();
    for (const { name } of elementToGroup.values()) {
      if (!seenGroups.has(name)) {
        seenGroups.add(name);
        g.setNode('__group_' + name, {});
      }
    }
  }

  // Add component nodes
  const nameToElement = new Map<string, C4Element>();
  for (const el of components) {
    nameToElement.set(el.name, el);
    const dims = computeC4NodeDimensions(el, { showTechnology: true });
    g.setNode(el.name, { width: dims.width, height: dims.height });
    // Set group parent
    const grp = elementToGroup.get(el.name);
    if (grp) {
      g.setParent(el.name, '__group_' + grp.name);
    }
  }

  // Add external nodes
  for (const el of externals) {
    nameToElement.set(el.name, el);
    // Sized as it is drawn: a container or component keeps its metadata rows.
    const dims = computeC4NodeDimensions(el, {
      showTechnology: el.type === 'container' || el.type === 'component',
    });
    g.setNode(el.name, { width: dims.width, height: dims.height });
  }

  // Collect component-level relationships
  interface ComponentRel {
    sourceName: string;
    targetName: string;
    label?: string;
    technology?: string;
    arrowType: C4ArrowType;
    lineNumber: number;
  }

  const componentRels: ComponentRel[] = [];
  const seenEdgeKeys = new Set<string>();

  // Forward: component → target
  for (const component of components) {
    for (const rel of component.relationships) {
      const targetEl = nameToElement.get(rel.target);
      if (!targetEl) continue;
      const key = `${component.name}→${rel.target}`;
      if (!seenEdgeKeys.has(key)) {
        seenEdgeKeys.add(key);
        componentRels.push({
          sourceName: component.name,
          targetName: rel.target,
          ...(rel.label !== undefined && { label: rel.label }),
          ...(rel.technology !== undefined && { technology: rel.technology }),
          arrowType: rel.arrowType,
          lineNumber: rel.lineNumber,
        });
      }
    }
  }

  // Reverse: external → component
  for (const { sourceName, rel } of allRels) {
    if (componentNames.has(sourceName.toLowerCase())) continue;
    if (!componentNames.has(rel.target.toLowerCase())) continue;

    const sourceAncestor = ownerMap.get(sourceName) ?? sourceName;
    if (sourceAncestor.toLowerCase() === targetContainer.name.toLowerCase())
      continue;

    // Resolve source to the external element we added
    let resolvedSource: string | undefined;
    if (nameToElement.has(sourceName)) {
      resolvedSource = sourceName;
    } else if (nameToElement.has(sourceAncestor)) {
      resolvedSource = sourceAncestor;
    }
    if (!resolvedSource) continue;

    const key = `${resolvedSource}→${rel.target}`;
    if (!seenEdgeKeys.has(key)) {
      seenEdgeKeys.add(key);
      componentRels.push({
        sourceName: resolvedSource,
        targetName: rel.target,
        ...(rel.label !== undefined && { label: rel.label }),
        ...(rel.technology !== undefined && { technology: rel.technology }),
        arrowType: rel.arrowType,
        lineNumber: rel.lineNumber,
      });
    }
  }

  // Compute adaptive spacing based on edge fan-out
  const spacing = computeAdaptiveSpacing(componentRels);
  g.setGraph({
    rankdir: direction,
    nodesep: spacing.nodesep,
    ranksep: spacing.ranksep,
    edgesep: spacing.edgesep,
  });

  // Add edges to dagre
  for (const rel of componentRels) {
    if (
      nameToElement.has(rel.sourceName) &&
      nameToElement.has(rel.targetName)
    ) {
      g.setEdge(rel.sourceName, rel.targetName, { label: rel.label ?? '' });
    }
  }

  // Run layout
  dagre.layout(g);

  // Post-dagre crossing reduction (with group-aware partitioning)
  const nodeGroupMap = hasGroups
    ? new Map([...elementToGroup.entries()].map(([k, v]) => [k, v.name]))
    : undefined;
  reduceCrossingsForDirection(
    g,
    direction,
    componentRels
      .filter(
        (r) =>
          nameToElement.has(r.sourceName) && nameToElement.has(r.targetName)
      )
      .map((r) => ({ source: r.sourceName, target: r.targetName })),
    nodeGroupMap
  );

  // Tag inheritance ancestors: container → system
  const ancestors = [targetContainer, system];

  // Extract positioned nodes
  const nodes: Writable<C4LayoutNode>[] = [];
  for (const el of components) {
    const pos = g.node(el.name);
    const color = resolveNodeColor(
      el,
      parsed.tagGroups,
      activeTagGroup ?? null,
      ancestors
    );
    const tech = el.metadata['tech'] ?? el.metadata['technology'];
    const hasComponents =
      el.children.some((c) => c.type === 'component') ||
      el.groups.some((grp) => grp.children.some((c) => c.type === 'component'));
    const description = el.description?.join('\n');
    const drillable = hasComponents || el.importPath ? true : undefined;
    nodes.push({
      id: el.name,
      name: el.name,
      type: 'component',
      ...(description !== undefined && { description }),
      metadata: el.metadata,
      lineNumber: el.lineNumber,
      ...(color !== undefined && { color }),
      shape: el.shape,
      ...(tech !== undefined && { technology: tech }),
      ...(drillable !== undefined && { drillable }),
      ...(el.importPath !== undefined && { importPath: el.importPath }),
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
    });
  }

  for (const el of externals) {
    const pos = g.node(el.name);
    const color = resolveNodeColor(
      el,
      parsed.tagGroups,
      activeTagGroup ?? null
    );
    const description = el.description?.join('\n');
    nodes.push({
      id: el.name,
      name: el.name,
      type: el.type,
      ...(description !== undefined && { description }),
      metadata: el.metadata,
      lineNumber: el.lineNumber,
      ...(color !== undefined && { color }),
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
    });
  }

  // Extract edges
  const edges: MutableC4LayoutEdge[] = componentRels
    .filter(
      (rel) =>
        nameToElement.has(rel.sourceName) && nameToElement.has(rel.targetName)
    )
    .map((rel): MutableC4LayoutEdge => {
      const edgeData = g.edge(rel.sourceName, rel.targetName);
      return {
        source: rel.sourceName,
        target: rel.targetName,
        arrowType: rel.arrowType,
        ...(rel.label !== undefined && { label: rel.label }),
        ...(rel.technology !== undefined && { technology: rel.technology }),
        lineNumber: rel.lineNumber,
        points: copyEdgePoints(edgeData),
      };
    });

  // Compute boundary box from component nodes only
  const componentNodes = nodes.filter((n) => n.type === 'component');
  const bBounds = new Bounds();
  for (const n of componentNodes) {
    bBounds.addCentred(n);
  }

  const boundary: Writable<C4LayoutBoundary> = {
    label: targetContainer.name,
    typeLabel: 'container',
    lineNumber: targetContainer.lineNumber,
    ...bBounds.padded(BOUNDARY_PAD),
  };

  // Compute group boundaries from member node positions
  const groupBoundaries: Writable<C4LayoutBoundary>[] = [];
  if (hasGroups) {
    const nodeMap = new Map(componentNodes.map((n) => [n.name, n]));
    const seenGroups = new Map<
      string,
      {
        lineNumber: number;
        members: Writable<C4LayoutNode>[];
        metadata?: Readonly<Record<string, string>>;
      }
    >();
    for (const [elName, grp] of elementToGroup) {
      const node = nodeMap.get(elName);
      if (!node) continue;
      if (!seenGroups.has(grp.name)) {
        seenGroups.set(grp.name, {
          lineNumber: grp.lineNumber,
          members: [],
          ...(grp.metadata && { metadata: grp.metadata }),
        });
      }
      seenGroups.get(grp.name)!.members.push(node);
    }
    for (const [groupName, { lineNumber, members, metadata }] of seenGroups) {
      if (members.length === 0) continue;
      const gBounds = new Bounds();
      for (const m of members) {
        gBounds.addCentred(m);
      }
      groupBoundaries.push({
        label: groupName,
        typeLabel: 'group',
        lineNumber,
        ...gBounds.padded(GROUP_BOUNDARY_PAD),
        ...(metadata && { metadata }),
      });
    }
  }

  // Compute bounding box of all content (nodes + boundary + group boundaries + edge points)
  const bb = new Bounds();
  for (const node of nodes) {
    bb.addCentred(node);
  }
  bb.addRect(boundary);
  for (const gb of groupBoundaries) {
    bb.addRect(gb);
  }
  for (const edge of edges) {
    bb.addPoints(edge.points);
  }

  // Shift everything so content starts at (MARGIN, MARGIN)
  const shiftX = MARGIN - bb.minX;
  const shiftY = MARGIN - bb.minY;
  translateInPlace(nodes, shiftX, shiftY);
  translateInPlace([boundary], shiftX, shiftY);
  translateInPlace(groupBoundaries, shiftX, shiftY);
  for (const edge of edges) {
    translateInPlace(edge.points, shiftX, shiftY);
  }

  let totalWidth = bb.maxX - bb.minX + MARGIN * 2;
  let totalHeight = bb.maxY - bb.minY + MARGIN * 2;

  const legendGroups = computeLegendGroups(
    legendSuppressed(parsed.options) ? [] : parsed.tagGroups,
    parsed
  );

  // Position legend below diagram
  if (legendGroups.length > 0) {
    const legendY = totalHeight + MARGIN;
    let legendX = MARGIN;
    for (const lg of legendGroups) {
      lg.x = legendX;
      lg.y = legendY;
      legendX += lg.width + 12;
    }
    const legendRight = legendX;
    const legendBottom = legendY + LEGEND_HEIGHT;
    if (legendRight > totalWidth) totalWidth = legendRight;
    if (legendBottom > totalHeight) totalHeight = legendBottom;
  }

  return {
    nodes,
    edges,
    legend: legendGroups,
    boundary,
    groupBoundaries,
    width: totalWidth,
    height: totalHeight,
  };
}

// ============================================================
// Deployment Diagram Layout
// ============================================================

/**
 * Resolve a container reference name to its C4Element by walking the parsed
 * element tree. Matches container names case-insensitively.
 */
function resolveContainerRef(
  parsed: ParsedC4,
  refName: string
): C4Element | undefined {
  const lower = refName.toLowerCase();
  for (const el of parsed.elements) {
    for (const child of el.children) {
      if (child.type === 'container' && child.name.toLowerCase() === lower)
        return child;
    }
    for (const group of el.groups) {
      for (const child of group.children) {
        if (child.type === 'container' && child.name.toLowerCase() === lower)
          return child;
      }
    }
  }
  return undefined;
}

/**
 * Collect all container ref nodes from the deployment tree, flattened with
 * their parent infra node ID for compound graph assignment.
 */
interface DeploymentRefEntry {
  refName: string;
  element: C4Element;
  infraId: string;
  /** Line number of the infra node containing this ref. */
  deployLineNumber: number;
}

function collectDeploymentRefs(
  nodes: readonly C4DeploymentNode[],
  parsed: ParsedC4,
  parentId: string | null,
  refs: DeploymentRefEntry[],
  infraIds: Map<string, C4DeploymentNode>,
  infraParents: Map<string, string | null>
): void {
  for (const node of nodes) {
    const infraId = `__infra_${node.name}`;
    infraIds.set(infraId, node);
    infraParents.set(infraId, parentId);

    for (const ref of node.containerRefs) {
      const el = resolveContainerRef(parsed, ref);
      if (el) {
        refs.push({
          refName: ref,
          element: el,
          infraId,
          deployLineNumber: node.lineNumber,
        });
      }
    }

    collectDeploymentRefs(
      node.children,
      parsed,
      infraId,
      refs,
      infraIds,
      infraParents
    );
  }
}

/** Width / height a wrapped deployment aims for: a landscape card. */
const DEPLOY_WRAP_ASPECT = 1.6;
/** Gap between sibling cards or infra boxes in an edgeless deployment. */
const DEPLOY_GRID_GAP = 32;

/** A packed block in (cross, along) axes: cross = TB width / LR height. */
interface GridBlock {
  cross: number;
  along: number;
  /** Place the block with its top-left (in cross/along axes) at (c, a). */
  place: (c: number, a: number) => void;
}

/**
 * Place an edgeless deployment as nested grids (#2328). With no
 * relationships every card shares one dagre rank, so the whole deployment
 * drew as one wide row. Here each infra node packs its direct children —
 * container cards first, then nested infra nodes — greedily into rows
 * (columns in LR) under one cross-size limit, chosen so the whole drawing
 * lands closest to DEPLOY_WRAP_ASPECT. Writes centre x/y onto the dagre
 * node labels; the infra boundaries are then derived from the cards exactly
 * as after a dagre run, with BOUNDARY_PAD around each box's content.
 */
function placeDeploymentGrid(
  g: DagreGraph,
  roots: readonly C4DeploymentNode[],
  refEntries: readonly DeploymentRefEntry[],
  direction: 'TB' | 'LR'
): void {
  const tb = direction === 'TB';

  const build = (limit: number): GridBlock => {
    const pack = (items: GridBlock[], pad: number): GridBlock => {
      const inner = limit === Infinity ? Infinity : limit - pad * 2;
      const rows: GridBlock[][] = [[]];
      let used = 0;
      for (const it of items) {
        const row = rows[rows.length - 1]!;
        const next =
          row.length === 0 ? it.cross : used + DEPLOY_GRID_GAP + it.cross;
        if (row.length > 0 && next > inner) {
          rows.push([it]);
          used = it.cross;
        } else {
          row.push(it);
          used = next;
        }
      }
      const rowCross = rows.map(
        (row) =>
          row.reduce((sum, it) => sum + it.cross, 0) +
          DEPLOY_GRID_GAP * (row.length - 1)
      );
      const rowAlong = rows.map((row) =>
        Math.max(...row.map((it) => it.along))
      );
      const contentCross = Math.max(...rowCross);
      const contentAlong =
        rowAlong.reduce((a, b) => a + b, 0) +
        DEPLOY_GRID_GAP * (rows.length - 1);
      return {
        cross: contentCross + pad * 2,
        along: contentAlong + pad * 2,
        place: (c0, a0) => {
          let a = a0 + pad;
          rows.forEach((row, i) => {
            // Centre each row across the block.
            let c = c0 + pad + (contentCross - rowCross[i]!) / 2;
            for (const it of row) {
              it.place(c, a);
              c += it.cross + DEPLOY_GRID_GAP;
            }
            a += rowAlong[i]! + DEPLOY_GRID_GAP;
          });
        },
      };
    };

    const card = (id: string): GridBlock => {
      const n = g.node(id) as {
        width: number;
        height: number;
        x?: number;
        y?: number;
      };
      const cross = tb ? n.width : n.height;
      const along = tb ? n.height : n.width;
      return {
        cross,
        along,
        place: (c, a) => {
          n.x = tb ? c + cross / 2 : a + along / 2;
          n.y = tb ? a + along / 2 : c + cross / 2;
        },
      };
    };

    const visit = (node: C4DeploymentNode): GridBlock | null => {
      const infraId = `__infra_${node.name}`;
      const items: GridBlock[] = [
        ...refEntries
          .filter((r) => r.infraId === infraId)
          .map((r) => card(r.element.name)),
        ...node.children.map(visit).filter((b): b is GridBlock => b !== null),
      ];
      return items.length > 0 ? pack(items, BOUNDARY_PAD) : null;
    };

    return pack(
      roots.map(visit).filter((b): b is GridBlock => b !== null),
      0
    );
  };

  // Try every limit from the one-row width down to the widest single card,
  // and keep the one whose drawing is closest to the target aspect.
  const widthOf = (b: GridBlock) => (tb ? b.cross : b.along);
  const heightOf = (b: GridBlock) => (tb ? b.along : b.cross);
  const score = (b: GridBlock) =>
    Math.abs(Math.log(widthOf(b) / heightOf(b) / DEPLOY_WRAP_ASPECT));
  let best = build(Infinity);
  const top = best.cross;
  for (let limit = top - 20; limit > 0; limit -= 20) {
    const b = build(limit);
    if (score(b) < score(best)) best = b;
    if (b.cross > limit) break; // a single item no longer fits; stop
  }
  best.place(0, 0);
}

/**
 * Layout a C4 deployment diagram.
 *
 * Infrastructure nodes become boundary boxes (nested).
 * Container refs inside them become cards.
 * Edges are drawn between referenced containers that have relationships.
 */
export function layoutC4Deployment(
  parsed: ParsedC4,
  activeTagGroup?: string | null
): C4LayoutResult {
  if (parsed.deployment.length === 0) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  // Collect all refs and infra node info
  const refs: DeploymentRefEntry[] = [];
  const infraIds = new Map<string, C4DeploymentNode>();
  const infraParents = new Map<string, string | null>();
  collectDeploymentRefs(
    parsed.deployment,
    parsed,
    null,
    refs,
    infraIds,
    infraParents
  );

  if (refs.length === 0) {
    return {
      nodes: [],
      edges: [],
      legend: [],
      groupBoundaries: [],
      width: 0,
      height: 0,
    };
  }

  // Deduplicate refs by element name (a container can appear in multiple infra
  // nodes — keep first occurrence). Track which container names are in scope.
  const seenRefs = new Map<string, DeploymentRefEntry>();
  for (const ref of refs) {
    const key = ref.element.name.toLowerCase();
    if (!seenRefs.has(key)) seenRefs.set(key, ref);
  }
  const refEntries = [...seenRefs.values()];
  const refNames = new Set(refEntries.map((r) => r.element.name.toLowerCase()));

  // Build a name→element map for resolved containers
  const nameToElement = new Map<string, C4Element>();
  for (const r of refEntries) {
    nameToElement.set(r.element.name, r.element);
  }

  const direction = parsed.direction;

  // Build compound dagre graph: infra nodes as parents, container refs as leaf nodes
  const g = new dagre.graphlib.Graph({ compound: true });
  g.setDefaultEdgeLabel(() => ({}));

  // Add virtual parent nodes for each infra node
  for (const [infraId] of infraIds) {
    g.setNode(infraId, {});
    const parentId = infraParents.get(infraId);
    if (parentId) g.setParent(infraId, parentId);
  }

  // Add container ref nodes
  for (const r of refEntries) {
    const dims = computeC4NodeDimensions(r.element, { showTechnology: true });
    g.setNode(r.element.name, { width: dims.width, height: dims.height });
    g.setParent(r.element.name, r.infraId);
  }

  // Collect relationships between referenced containers
  interface DeployRel {
    sourceName: string;
    targetName: string;
    label?: string;
    technology?: string;
    arrowType: C4ArrowType;
    lineNumber: number;
  }
  const deployRels: DeployRel[] = [];
  const seenEdgeKeys = new Set<string>();

  for (const r of refEntries) {
    for (const rel of r.element.relationships) {
      if (refNames.has(rel.target.toLowerCase())) {
        const key = `${r.element.name}\u2192${rel.target}`;
        if (!seenEdgeKeys.has(key)) {
          seenEdgeKeys.add(key);
          deployRels.push({
            sourceName: r.element.name,
            targetName: rel.target,
            ...(rel.label !== undefined && { label: rel.label }),
            ...(rel.technology !== undefined && { technology: rel.technology }),
            arrowType: rel.arrowType,
            lineNumber: rel.lineNumber,
          });
        }
      }
    }
  }

  // Adaptive spacing and graph config
  const spacing = computeAdaptiveSpacing(deployRels);
  g.setGraph({
    rankdir: direction,
    nodesep: spacing.nodesep,
    ranksep: spacing.ranksep,
    edgesep: spacing.edgesep,
  });

  // Add edges to dagre
  for (const rel of deployRels) {
    if (
      nameToElement.has(rel.sourceName) &&
      nameToElement.has(rel.targetName)
    ) {
      g.setEdge(rel.sourceName, rel.targetName, { label: rel.label ?? '' });
    }
  }

  if (g.edgeCount() === 0) {
    // No relationships: one dagre rank would draw a single wide row (#2328).
    placeDeploymentGrid(g, parsed.deployment, refEntries, direction);
  } else {
    dagre.layout(g);

    // Post-dagre crossing reduction
    const nodeInfraMap = new Map<string, string>();
    for (const r of refEntries) nodeInfraMap.set(r.element.name, r.infraId);
    reduceCrossingsForDirection(
      g,
      direction,
      deployRels
        .filter(
          (r) =>
            nameToElement.has(r.sourceName) && nameToElement.has(r.targetName)
        )
        .map((r) => ({ source: r.sourceName, target: r.targetName })),
      nodeInfraMap
    );
  }

  // Extract positioned nodes
  const nodes: Writable<C4LayoutNode>[] = [];
  for (const r of refEntries) {
    const pos = g.node(r.element.name);
    const color = resolveNodeColor(
      r.element,
      parsed.tagGroups,
      activeTagGroup ?? null
    );
    const tech = r.element.metadata['tech'] ?? r.element.metadata['technology'];
    const description = r.element.description?.join('\n');
    nodes.push({
      id: r.element.name,
      name: r.element.name,
      type: 'container',
      ...(description !== undefined && { description }),
      metadata: r.element.metadata,
      lineNumber: r.element.lineNumber,
      ...(color !== undefined && { color }),
      shape: r.element.shape,
      ...(tech !== undefined && { technology: tech }),
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
    });
  }

  // Extract edges
  const edges: MutableC4LayoutEdge[] = deployRels
    .filter(
      (rel) =>
        nameToElement.has(rel.sourceName) && nameToElement.has(rel.targetName)
    )
    .map((rel): MutableC4LayoutEdge => {
      const edgeData = g.edge(rel.sourceName, rel.targetName);
      return {
        source: rel.sourceName,
        target: rel.targetName,
        arrowType: rel.arrowType,
        ...(rel.label !== undefined && { label: rel.label }),
        ...(rel.technology !== undefined && { technology: rel.technology }),
        lineNumber: rel.lineNumber,
        points: copyEdgePoints(edgeData),
      };
    });

  // Compute infrastructure boundary boxes from member node positions
  const groupBoundaries: Writable<C4LayoutBoundary>[] = [];
  const nodeMap = new Map(nodes.map((n) => [n.name, n]));

  // Collect members for each infra node (containers directly inside it)
  const infraMembers = new Map<string, Writable<C4LayoutNode>[]>();
  for (const r of refEntries) {
    const members = infraMembers.get(r.infraId) ?? [];
    const node = nodeMap.get(r.element.name);
    if (node) members.push(node);
    infraMembers.set(r.infraId, members);
  }

  // Compute boundaries bottom-up: leaf infra nodes first, then parents.
  const infraBounds = new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >();

  function computeInfraBounds(
    infraId: string
  ): { x: number; y: number; width: number; height: number } | null {
    if (infraBounds.has(infraId)) return infraBounds.get(infraId)!;

    const bBounds = new Bounds();
    let hasContent = false;

    // Direct container ref members
    const members = infraMembers.get(infraId) ?? [];
    for (const m of members) {
      hasContent = true;
      bBounds.addCentred(m);
    }

    // Child infra node boundaries
    for (const [childId, parentId] of infraParents) {
      if (parentId === infraId) {
        const childBounds = computeInfraBounds(childId);
        if (childBounds) {
          hasContent = true;
          bBounds.addRect(childBounds);
        }
      }
    }

    if (!hasContent) return null;

    const bounds = {
      ...bBounds.padded(BOUNDARY_PAD),
    };
    infraBounds.set(infraId, bounds);
    return bounds;
  }

  // Process all infra nodes (recursion handles ordering)
  for (const [infraId, node] of infraIds) {
    const bounds = computeInfraBounds(infraId);
    if (bounds) {
      const shapeLabel = node.shape !== 'default' ? node.shape : 'node';
      groupBoundaries.push({
        label: node.name,
        typeLabel: shapeLabel,
        lineNumber: node.lineNumber,
        ...bounds,
      });
    }
  }

  // Sort boundaries so outermost (largest area) are first — rendered bottom to top
  groupBoundaries.sort((a, b) => b.width * b.height - a.width * a.height);

  // Compute total bounding box
  const bb = new Bounds();
  for (const node of nodes) {
    bb.addCentred(node);
  }
  for (const gb of groupBoundaries) {
    bb.addRect(gb);
  }
  for (const edge of edges) {
    bb.addPoints(edge.points);
  }

  // Shift everything so content starts at (MARGIN, MARGIN)
  const shiftX = MARGIN - bb.minX;
  const shiftY = MARGIN - bb.minY;
  translateInPlace(nodes, shiftX, shiftY);
  translateInPlace(groupBoundaries, shiftX, shiftY);
  for (const edge of edges) {
    translateInPlace(edge.points, shiftX, shiftY);
  }

  let totalWidth = bb.maxX - bb.minX + MARGIN * 2;
  let totalHeight = bb.maxY - bb.minY + MARGIN * 2;

  const legendGroups = computeLegendGroups(
    legendSuppressed(parsed.options) ? [] : parsed.tagGroups,
    parsed
  );

  if (legendGroups.length > 0) {
    const legendY = totalHeight + MARGIN;
    let legendX = MARGIN;
    for (const lg of legendGroups) {
      lg.x = legendX;
      lg.y = legendY;
      legendX += lg.width + 12;
    }
    const legendRight = legendX;
    const legendBottom = legendY + LEGEND_HEIGHT;
    if (legendRight > totalWidth) totalWidth = legendRight;
    if (legendBottom > totalHeight) totalHeight = legendBottom;
  }

  return {
    nodes,
    edges,
    legend: legendGroups,
    groupBoundaries,
    width: totalWidth,
    height: totalHeight,
  };
}
