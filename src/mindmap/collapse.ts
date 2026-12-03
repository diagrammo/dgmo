// ============================================================
// Mindmap Collapse/Expand — prune subtrees of collapsed nodes
// ============================================================

import type { MindmapNode } from './types';
import type { Writable } from '../utils/brand';
import { isTitleRoot, markTitleRoot } from './title-root';
import {
  collapseTree,
  type TreeCollapseShape,
} from '../utils/collapse-engine/tree';

// ============================================================
// Types
// ============================================================

export interface CollapsedMindmapResult {
  /** Roots with collapsed subtrees pruned (deep-cloned, never mutates original) */
  roots: MindmapNode[];
  /** nodeId → count of hidden descendants */
  hiddenCounts: Map<string, number>;
}

// ============================================================
// Helpers
// ============================================================

function cloneNode(node: MindmapNode): Writable<MindmapNode> {
  const clone: Writable<MindmapNode> = {
    id: node.id,
    label: node.label,
    ...(node.description !== undefined && {
      description: [...node.description],
    }),
    metadata: { ...node.metadata },
    children: node.children.map(cloneNode),
    parentId: node.parentId,
    lineNumber: node.lineNumber,
    ...(node.color !== undefined && { color: node.color }),
    ...(node.collapsed !== undefined && { collapsed: node.collapsed }),
    ...(node.side !== undefined && { side: node.side }),
  };
  return isTitleRoot(node) ? markTitleRoot(clone) : clone;
}

/** Mindmap shape: every node counts toward the hidden tally (no containers). */
const MINDMAP_SHAPE: TreeCollapseShape<MindmapNode> = {
  getId: (node) => node.id,
  getChildren: (node) => node.children,
  clone: cloneNode,
  setChildren: (node, children) => {
    (node as Writable<MindmapNode>).children = children as MindmapNode[];
  },
  countsAsHidden: () => true,
};

// ============================================================
// Main
// ============================================================

export function collapseMindmapTree(
  roots: readonly MindmapNode[],
  collapsedIds: Set<string>
): CollapsedMindmapResult {
  if (collapsedIds.size === 0) {
    return { roots: [...roots], hiddenCounts: new Map() };
  }

  const result = collapseTree(roots, collapsedIds, MINDMAP_SHAPE);

  // Leaf counts from the ORIGINAL tree, so the two-sided split weighs a
  // folded branch as if it were open (#2544).
  const hiddenLeaves = new Map<string, number>();
  const hiddenLevels = new Map<string, number>();
  const hiddenChildren = new Map<string, number>();
  const tally = (node: MindmapNode): { leaves: number; levels: number } => {
    let leaves = 0;
    let levels = 0;
    for (const c of node.children) {
      const t = tally(c);
      leaves += t.leaves;
      levels = Math.max(levels, t.levels + 1);
    }
    if (node.children.length === 0) leaves = 1;
    if (collapsedIds.has(node.id) && node.children.length > 0) {
      hiddenLeaves.set(node.id, leaves);
      hiddenLevels.set(node.id, levels);
      hiddenChildren.set(node.id, node.children.length);
    }
    return { leaves, levels };
  };
  roots.forEach(tally);
  const stamp = (node: Writable<MindmapNode>): void => {
    const leaves = hiddenLeaves.get(node.id);
    if (leaves !== undefined && node.children.length === 0) {
      node.hiddenLeaves = leaves;
      node.hiddenLevels = hiddenLevels.get(node.id)!;
      node.hiddenChildren = hiddenChildren.get(node.id)!;
    }
    node.children.forEach((c) => stamp(c as Writable<MindmapNode>));
  };
  result.roots.forEach((r) => stamp(r as Writable<MindmapNode>));
  return result;
}
