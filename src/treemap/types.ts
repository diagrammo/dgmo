import type { DgmoError } from '../diagnostics';
import type { ChartFrame } from '../utils/chart-frame-parse';
import type { EmphasisDirective } from '../utils/emphasis';
import type { TagGroup } from '../utils/tag-groups';
import type { NumberFormatSpec } from '../utils/number-format';

// ============================================================
// Treemap — Parsed Types
// ============================================================
//
// A treemap is a hierarchy (indentation) where each leaf carries a size
// (the bare trailing number) and parents auto-sum their descendants. See the
// treemap § of docs/dgmo-language-spec.md for the canonical grammar.

/** Runtime color mode for a treemap. Default resolved from source; the app's
 *  legend/settings switcher overrides it live without editing source. */
export type TreemapColorMode = 'tag' | 'heat' | 'branch';

export interface TreemapNode {
  readonly id: string;
  readonly label: string;
  /**
   * Leaf size = the bare trailing number. `undefined` for branches (the layout
   * auto-sums descendants) and for value-less leaves (treated as 0 + a warning).
   */
  value?: number;
  /** Optional per-node heat metric (`heat:`), drives the color-by-value ramp. */
  heat?: number;
  readonly metadata: Record<string, string>;
  readonly children: TreemapNode[];
  readonly lineNumber: number;
}

export interface TreemapOptions {
  /** Label for the heat ramp (`heat <Label> …`). */
  heatLabel?: string;
  /** Explicit ramp colors peeled from the `heat` directive (0–2, named only). */
  readonly heatColors: string[];
  /** `depth N` — render budget (interactive only); undefined = unlimited. */
  maxDepth?: number;
  noValues: boolean;
  noPercent: boolean;
  noHeaders: boolean;
  noLegend: boolean;
  /** §1.9 `no-title` — hide the banner title (`parsed.title` is kept). */
  noTitle: boolean;
  /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
  legendInline?: boolean;
  /** §1.9 fill family; undefined ⇒ canonical 25% tint. */
  fillMode: 'solid' | 'outline' | undefined;
  /** `sunburst` — render as concentric rings instead of rectangles. */
  sunburst: boolean;
  /** `icicle` — render as bands: root on the left, one column per depth level,
   *  each node's height its share of the whole. */
  icicle: boolean;
}

export interface ParsedTreemap {
  readonly type: 'treemap';
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  readonly roots: TreemapNode[];
  readonly tagGroups: TagGroup[];
  /** §1.11 emphasis: `highlight <Name>[, <Name>…]` names nodes (#1829). */
  readonly emphasis?: EmphasisDirective;
  /** `format` / `unit` / `locale` for the cell values (§16.1.4, #3495). */
  readonly numberFormat?: NumberFormatSpec;
  /** True when any `heat:` value or a `heat` directive was declared. */
  readonly hasHeat: boolean;
  /** Raw `active-tag` directive value (§24C.6) — source-level pre-selection of
   *  the resting color dimension. `undefined` = directive absent. */
  activeTag?: string;
  /** Line of the `active-tag` directive (diagnostics anchor). */
  activeTagLineNumber?: number;
  /** Source-declared default color mode. Resolution (decision #48): the
   *  `active-tag` directive when it names a known dimension, else the
   *  universal heat > tag > branch precedence (map §24B.4 / b&l §14.9). */
  readonly defaultColorMode: TreemapColorMode;
  readonly options: TreemapOptions;
  readonly diagnostics: DgmoError[];
  readonly error: string | null;
}
