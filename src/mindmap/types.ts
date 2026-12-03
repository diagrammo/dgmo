import type { DgmoError } from '../diagnostics.js';
import type { TagGroup } from '../utils/tag-groups.js';
import type { ChartFrame } from '../utils/chart-frame.js';
import type { EmphasisDirective } from '../utils/emphasis.js';

export interface MindmapNode {
  readonly id: string;
  readonly label: string;
  readonly description?: readonly string[];
  readonly metadata: Readonly<Record<string, string>>;
  readonly children: readonly MindmapNode[];
  readonly parentId: string | null;
  readonly lineNumber: number;
  readonly color?: string;
  readonly collapsed?: boolean;
  /**
   * `side: left|right` on a branch of the root (#2628): the side it is drawn
   * on. The layout balances only the branches without one, and never moves
   * one with a side above or below the root.
   */
  readonly side?: 'left' | 'right';
  /**
   * Set only on a collapsed node of a pruned tree: the leaves its hidden
   * subtree holds. The two-sided split weighs branches by leaf count, and
   * reads this so folding a branch never moves branches between sides (#2544).
   */
  readonly hiddenLeaves?: number;
  /**
   * Set beside `hiddenLeaves`: how many levels the hidden subtree holds
   * (1 = only leaves). Layout reads it to decide, as if the branch were open,
   * whether it may sit above or below the root, so folding never moves it
   * there or back (#2565).
   */
  readonly hiddenLevels?: number;
  /**
   * Set beside `hiddenLeaves`: how many children the node had before it was
   * folded. The app draws one dot per child in the fold fan, and layout
   * reserves the fan's height from it (diagrammo/diagrammo#2663).
   */
  readonly hiddenChildren?: number;
}

export interface ParsedMindmap {
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  readonly roots: readonly MindmapNode[];
  readonly tagGroups: readonly TagGroup[];
  readonly options: Readonly<Record<string, string>>;
  readonly diagnostics: readonly DgmoError[];
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  /** Story-view `highlight` line (#2041). */
  readonly emphasis?: EmphasisDirective;
  readonly error: string | null;
}

// Layout types — wave 4 of Story 105.18b.
export interface MindmapLayoutNode {
  readonly id: string;
  readonly label: string;
  readonly description?: readonly string[];
  readonly metadata: Readonly<Record<string, string>>;
  readonly lineNumber: number;
  readonly color?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly angle: number;
  readonly radius: number;
  readonly hiddenCount?: number;
  readonly hasChildren?: boolean;
}

export interface MindmapLayoutEdge {
  readonly sourceId: string;
  readonly targetId: string;
  readonly path: string; // SVG path d attribute
}

export interface MindmapLayoutResult {
  readonly nodes: readonly MindmapLayoutNode[];
  readonly edges: readonly MindmapLayoutEdge[];
  readonly width: number;
  readonly height: number;
}
