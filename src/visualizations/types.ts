// ============================================================
// Visualization parsed-shape types — Story 109.2 (arch-review).
//
// Extracted verbatim from d3.ts. Owns the parsed data model for the six D3
// visualizations (slope, arc, timeline, wordcloud, venn, quadrant). The
// ParsedVisualization interface is the shared shape consumers see; per-viz
// narrow shapes follow as the module split lands.
// ============================================================

import type { NowMarker } from '../utils/now-marker';
import type { DgmoError } from '../diagnostics';
import type { RelativeUnit } from '../gantt/relative-axis';
import type { ChartFrame } from '../utils/chart-frame-parse';
import type { EmphasisDirective } from '../utils/emphasis';
import type { AxisSpecs } from '../utils/axis-spec';
import type { NumberFormatSpec } from '../utils/number-format';
import type {
  TimelineSort,
  TimelineEvent,
  TimelineGroup,
  TimelineEra,
  TimelineMarker,
} from '../timeline/types';
import type { TagGroup } from '../utils/tag-groups';
import type { ChartAnnotation, ChartNote } from '../annotations/types';

export type VisualizationType =
  | 'slope'
  | 'wordcloud'
  | 'arc'
  | 'timeline'
  | 'venn'
  | 'quadrant'
  | 'sequence'
  | 'tech-radar'
  | 'cycle'
  | 'pyramid'
  | 'ring';

export interface D3DataItem {
  label: string;
  values: number[];
  color: string | null;
  lineNumber: number;
}

export interface WordCloudWord {
  text: string;
  weight: number;
  lineNumber: number;
  /** Trailing colour name before the weight (`Docker blue 65`); wins over
   * `heat` and `color-by`. */
  color?: string;
}

/** `color-by word` (default): each word takes the next palette colour.
 * `color-by none`: every word in the palette's primary (§17.2). */
export type WordCloudColorBy = 'word' | 'none';

export type WordCloudRotate = 'none' | 'mixed' | 'angled';

export interface WordCloudOptions {
  rotate: WordCloudRotate;
  max: number;
  minSize: number;
  maxSize: number;
  colorBy: WordCloudColorBy;
  /** `heat <Label> [low] [high]`: colour words along a ramp by weight, the
   * shared ramp line of boxes-and-lines, treemap and calendar. */
  heat?: { label: string; low?: string; high?: string };
}

export const DEFAULT_CLOUD_OPTIONS: WordCloudOptions = {
  rotate: 'none',
  max: 0,
  minSize: 14,
  maxSize: 80,
  colorBy: 'word',
};

export interface ArcLink {
  source: string;
  target: string;
  value: number;
  color: string | null;
  lineNumber: number;
}

export type ArcOrder = 'appearance' | 'name' | 'group' | 'degree';

export interface ArcNodeGroup {
  name: string;
  nodes: string[];
  color: string | null;
  lineNumber: number;
}

export interface VennSet {
  name: string;
  alias: string | null;
  color: string | null;
  /** `size:` — the set's count, drawn as circle area under `proportional` (#1992). */
  size?: number | null;
  lineNumber: number;
}

export interface VennOverlap {
  sets: string[];
  label: string | null;
  /** `size:` — the count shared by every listed set (#1992). */
  size?: number | null;
  lineNumber: number;
}

export interface QuadrantLabel {
  text: string;
  color: string | null;
  lineNumber: number;
}

export interface QuadrantPoint {
  label: string;
  x: number;
  y: number;
  lineNumber: number;
}

export interface QuadrantLabels {
  topRight: QuadrantLabel | null;
  topLeft: QuadrantLabel | null;
  bottomLeft: QuadrantLabel | null;
  bottomRight: QuadrantLabel | null;
}

// ============================================================
// Discriminated union — Story 109.2. Each visualization carries only the fields
// it actually uses; no renderer can see another's data. The parser builds a fat
// `ParsedVizFull` accumulator internally and returns it narrowed to this union.
// ============================================================

/** Fields every visualization shares. */
export interface ParsedVizBase {
  title: string | null;
  titleLineNumber: number | null;
  /** When true, the renderer suppresses the chart title. */
  noTitle?: boolean;
  /**
   * §1.9 fill family — `'solid'` renders filled marks at full intent
   * saturation, `'outline'` drops the fill to the theme background (color on
   * the stroke). Honored by renderers with a fillable surface (e.g. venn set
   * circles); a no-op for line/point types. Absent ⇒ canonical muted tint.
   */
  fillMode?: 'solid' | 'outline';
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  frame?: ChartFrame;
  diagnostics: DgmoError[];
  error: string | null;
}

export interface ParsedSlope extends ParsedVizBase {
  type: 'slope';
  periods: string[];
  data: D3DataItem[];
  /** §1.11 emphasis: `highlight <Name>[, <Name>…]` names series (#1829). */
  emphasis?: EmphasisDirective;
  /** Range and scale from the `y-axis` line (decision #60). */
  axes?: AxisSpecs;
  /** `format`, `unit`, `locale` (#1831). */
  numberFormat?: NumberFormatSpec;
  /** `marker` and `band` (#2039). */
  annotations?: ChartAnnotation[];
  /** `note <series> @ <period> …` (#2039). */
  notes?: ChartNote[];
  /** `no-notes` (#2039). */
  noNotes?: boolean;
  /** `rank` (#1854): values are positions as written (1 = first), drawn as a
   *  bump chart — one row per position, S-curves, numbered dots. */
  rank?: boolean;
  noName?: boolean;
  noValue?: boolean;
  noPercent?: boolean;
}

export interface ParsedArc extends ParsedVizBase {
  type: 'arc';
  orientation: 'horizontal' | 'vertical';
  links: ArcLink[];
  arcOrder: ArcOrder;
  arcNodeGroups: ArcNodeGroup[];
  noName?: boolean;
  noValue?: boolean;
  noPercent?: boolean;
  /** `format`, `unit`, `locale` for the chord totals and hover (§16.1.4, #3495). */
  numberFormat?: NumberFormatSpec;
  /** The bare `chord` flag (#3456; was `layout chord`, #26) re-renders the same
   *  edges as a circular chord; absent ⇒ the `arc` linear preset. */
  layout?: 'arc' | 'chord';
}

export interface ParsedTimeline extends ParsedVizBase {
  type: 'timeline';
  orientation: 'horizontal' | 'vertical';
  timelineEvents: TimelineEvent[];
  timelineGroups: TimelineGroup[];
  timelineEras: TimelineEra[];
  timelineMarkers: TimelineMarker[];
  /** `now-marker <value>` (§2B, #2816), or null when absent. */
  timelineNowMarker: NowMarker | null;
  /** `Week` / `Month` / `Quarter` when the chart is placed by arrows with no dated start (#3278), else null. */
  timelineRelativeUnit: RelativeUnit | null;
  timelineTagGroups: TagGroup[];
  timelineSort: TimelineSort | null;
  timelineDefaultSwimlaneTG?: string;
  timelineScale: boolean;
  /** Authored `active-tag <group|none|metric>` directive (§15.6); resolved at render. */
  timelineActiveTag?: string;
  /** §1.9 fill family (`'solid'` | `'outline'`); absent ⇒ 25% tint. */
  fillMode?: 'solid' | 'outline';
  /** When true, the renderer suppresses the tag legend and the vertical band
   *  it would occupy (#48). */
  noLegend?: boolean;
}

export interface ParsedWordcloud extends ParsedVizBase {
  type: 'wordcloud';
  words: WordCloudWord[];
  cloudOptions: WordCloudOptions;
}

export interface ParsedVenn extends ParsedVizBase {
  type: 'venn';
  vennSets: VennSet[];
  vennOverlaps: VennOverlap[];
  /** `proportional` — circle and overlap areas follow `size:` (#1992). */
  proportional?: boolean;
  noName?: boolean;
  noValue?: boolean;
  noPercent?: boolean;
}

export interface ParsedQuadrant extends ParsedVizBase {
  type: 'quadrant';
  quadrantLabels: QuadrantLabels;
  quadrantPoints: QuadrantPoint[];
  quadrantXAxis: [string, string] | null;
  quadrantXAxisLineNumber: number | null;
  quadrantYAxis: [string, string] | null;
  quadrantYAxisLineNumber: number | null;
  quadrantTitleLineNumber: number | null;
}

/**
 * `sequence` (rendered by its own parser) or an unsupported/empty parse result
 * (`type: null`). Carries only the base fields — callers branch on `error`.
 */
export interface ParsedVizEmpty extends ParsedVizBase {
  type: 'sequence' | null;
}

/** What `parseVisualization` returns: discriminated on `type`. */
export type ParsedVisualization =
  | ParsedSlope
  | ParsedArc
  | ParsedTimeline
  | ParsedWordcloud
  | ParsedVenn
  | ParsedQuadrant
  | ParsedVizEmpty;

/**
 * The parser's mutable accumulator — every field present, so the single
 * line-walking state machine can populate whichever the detected type needs.
 * `parseVisualization` returns this narrowed to {@link ParsedVisualization};
 * the object is structurally a superset of every variant, so the narrowing is
 * sound and changes nothing at runtime.
 */
export interface ParsedVizFull extends ParsedVizBase {
  type: VisualizationType | null;
  orientation: 'horizontal' | 'vertical';
  periods: string[];
  data: D3DataItem[];
  /** §1.11 emphasis — read by slope only (#1829). */
  emphasis?: EmphasisDirective;
  /** Axis directives — read by slope only (#1830). */
  axes?: AxisSpecs;
  /** Number format — read by slope only (#1831). */
  numberFormat?: NumberFormatSpec;
  /** Annotations and notes — read by slope only (#2039). */
  annotations?: ChartAnnotation[];
  notes?: ChartNote[];
  noNotes?: boolean;
  /** `rank` — read by slope only (#1854). */
  rank?: boolean;
  words: WordCloudWord[];
  cloudOptions: WordCloudOptions;
  links: ArcLink[];
  arcOrder: ArcOrder;
  arcNodeGroups: ArcNodeGroup[];
  layout?: 'arc' | 'chord';
  timelineEvents: TimelineEvent[];
  timelineGroups: TimelineGroup[];
  timelineEras: TimelineEra[];
  timelineMarkers: TimelineMarker[];
  /** `now-marker <value>` (§2B, #2816), or null when absent. */
  timelineNowMarker: NowMarker | null;
  /** `Week` / `Month` / `Quarter` when the chart is placed by arrows with no dated start (#3278), else null. */
  timelineRelativeUnit: RelativeUnit | null;
  timelineTagGroups: TagGroup[];
  timelineSort: TimelineSort | null;
  timelineDefaultSwimlaneTG?: string;
  timelineScale: boolean;
  timelineActiveTag?: string;
  vennSets: VennSet[];
  vennOverlaps: VennOverlap[];
  proportional?: boolean;
  quadrantLabels: QuadrantLabels;
  quadrantPoints: QuadrantPoint[];
  quadrantXAxis: [string, string] | null;
  quadrantXAxisLineNumber: number | null;
  quadrantYAxis: [string, string] | null;
  quadrantYAxisLineNumber: number | null;
  quadrantTitleLineNumber: number | null;
  noName?: boolean;
  noValue?: boolean;
  noPercent?: boolean;
  fillMode?: 'solid' | 'outline';
  noLegend?: boolean;
}
