import type { TagGroup } from '../utils/tag-groups';
import type { DgmoError } from '../diagnostics';
import type { DiagramNote } from '../utils/notes';
import type { ChartFrame } from '../utils/chart-frame-parse';
import type { EmphasisDirective } from '../utils/emphasis';

export interface BLNode {
  readonly label: string;
  readonly lineNumber: number;
  readonly metadata: Readonly<Record<string, string>>;
  readonly description?: readonly string[];
  /** Numeric measure lifted from `heat: X` metadata (mirror of map's
   *  `region.value`). Drives the heat ramp / choropleth tinting. */
  readonly value?: number;
}

export interface BLEdge {
  readonly source: string;
  readonly target: string;
  readonly label?: string;
  readonly bidirectional: boolean;
  readonly lineNumber: number;
  readonly metadata: Readonly<Record<string, string>>;
}

export interface BLGroup {
  readonly label: string;
  readonly children: readonly string[];
  readonly lineNumber: number;
  readonly metadata: Readonly<Record<string, string>>;
  /** The trailing colour word, resolved (§1.8, #3470); a tag value wins. */
  readonly color?: string;
  /** Source `collapsed` fold marker on the `[Group]` header line (#1741). */
  readonly collapsed?: boolean;
  readonly parentGroup?: string;
  /** `direction-tb` / `direction-lr` inside the group (#2001): its members
   *  are laid out on this axis, as a sub-layout placed inside the outer one.
   *  Absent when the group has no such line. */
  readonly direction?: 'LR' | 'TB';
}

export interface ParsedBoxesAndLines {
  readonly type: 'boxes-and-lines';
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  readonly nodes: readonly BLNode[];
  readonly edges: readonly BLEdge[];
  readonly groups: readonly BLGroup[];
  readonly tagGroups: readonly TagGroup[];
  readonly options: Readonly<Record<string, string>>;
  /** Generic node notes (`note <Box> …`); resolved in layout. */
  readonly notes?: readonly DiagramNote[];
  readonly initialHiddenTagValues: ReadonlyMap<string, ReadonlySet<string>>;
  readonly direction: 'LR' | 'TB';
  /** `same-rank A, B, …` lines (#1840): each set of box labels is laid out
   *  on one rank. Absent when the source has none. */
  readonly sameRank?: readonly (readonly string[])[];
  /** `order A, B, …` lines (#1840): boxes of one set that share a rank (and a
   *  group) keep this order across it. Absent when the source has none. */
  readonly rankOrder?: readonly (readonly string[])[];
  /** `A ~~ B` lines (#2002): B is ranked after A as if a line ran between
   *  them, but nothing routes, scores or draws one. Absent when the source
   *  has none. */
  readonly invisibleEdges?: readonly {
    readonly source: string;
    readonly target: string;
  }[];
  /** `heat <label> [low] [high]` — names the value-ramp dimension and
   *  optionally sets its endpoint colours. One color = high hue over a neutral
   *  low; two = explicit `low high`. Mirror of map's `region-heat`. */
  readonly boxMetric?: string;
  /** Recognized color NAME for the ramp HIGH endpoint. */
  readonly boxMetricColor?: string;
  /** Recognized color NAME for the ramp LOW endpoint (two-colour form). */
  readonly boxMetricLowColor?: string;
  /**
   * Box numeric value labels. Default ON (decision #48) — `no-value` sets
   * `false`. `undefined` = on.
   */
  readonly showValues?: boolean;
  /** `highlight <Box>` / `highlight A -> B` line (#2041); resolved in the
   *  renderer. Absent when the source has none. */
  readonly emphasis?: EmphasisDirective;
  readonly diagnostics: readonly DgmoError[];
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly error: string | null;
}

/** The blank margin the layout leaves around its content, top and bottom. */
export const LAYOUT_MARGIN = 40;
