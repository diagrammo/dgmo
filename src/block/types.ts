import type { DgmoError } from '../diagnostics';
import type { TagGroup } from '../utils/tag-groups';
import type { ChartFrame } from '../utils/chart-frame-parse';

// ============================================================
// Block diagram — Parsed Types
// ============================================================
//
// A block diagram is an author-controlled GRID of rectangular blocks. One
// source line = one row; `[Label]` is a block; `_` is an empty cell. A block
// becomes a CONTAINER by indenting a sub-grid under it (siblings stack
// vertically; the horizontal grid is for the leaf blocks inside a container).
// Metadata (tags, `span:`, `rows:`, `collapsed`) goes OUTSIDE the bracket —
// the boxes-and-lines group idiom — and a group's tag cascades to its
// children. A `rows: N` block is TALL: it covers N rows, and the rows below
// flow their cells around it, CSS-grid style (#2841). `- note` lines indented
// under a block alone on its line, or `[Label] - note` lines under a row of
// several, are drawn as text inside the box.
// See the block § of docs/dgmo-language-spec.md for the canonical grammar.

/** A single block. Becomes a container when `grid` is present. */
export interface BlockNode {
  readonly id: string;
  readonly label: string;
  /** Column span (≥ 1). Resolved/clamped during the layout-inference pass. */
  span: number;
  /** Row span (≥ 1), `rows: N`. Clamped to the rows left in its grid. */
  rows: number;
  /** First column the block occupies (0-based), set by the placement pass. */
  col: number;
  /** `- note` lines from the block's indented body, or `[Label] - note` lines
   *  under its row that name it, drawn inside the box. */
  notes?: string[];
  /** Authored `collapsed` flag — container starts folded (collapse-bar). */
  collapsed: boolean;
  readonly metadata: Record<string, string>;
  /** The colour word after `]`, resolved (§1.8, #3470); a tag value wins. */
  readonly color?: string;
  readonly lineNumber: number;
  /** Present iff this block is a container (has an indented sub-grid). */
  grid?: BlockGrid;
}

/** A deliberate empty cell (`_`), reserving grid space with no block. */
export interface EmptyCell {
  readonly empty: true;
  span: number;
  /** First column the cell occupies (0-based), set by the placement pass. */
  col: number;
}

export type BlockCell = BlockNode | EmptyCell;

export interface BlockGrid {
  /** Explicit `columns N`, or null until the inference pass resolves it from
   *  the widest row. After parse this is always a positive integer. */
  cols: number | null;
  readonly rows: BlockCell[][];
}

export interface BlockOptions {
  /** `no-legend` — hide the tag legend. */
  noLegend: boolean;
  /** §1.9 `no-title` — hide the banner title (`parsed.title` is kept). */
  noTitle?: boolean;
  /** §1.3 `active-tag <Group>|none`; absent ⇒ the first declared group. */
  activeTag?: string;
  /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
  legendInline?: boolean;
  /** §1.9 fill family: 'solid' | 'outline'; absent ⇒ canonical 25% tint. */
  fillMode?: 'solid' | 'outline';
}

export interface ParsedBlock {
  readonly type: 'block';
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  /** The top-level grid (rows of cells; containers nest their own grids). */
  readonly top: BlockGrid;
  readonly tagGroups: TagGroup[];
  readonly options: BlockOptions;
  readonly diagnostics: DgmoError[];
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly error: string | null;
}

/** Type guard — narrow a cell to a real block. */
export function isBlockNode(cell: BlockCell): cell is BlockNode {
  return (cell as EmptyCell).empty !== true;
}
