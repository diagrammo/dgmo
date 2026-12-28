// ============================================================
// Directives Registry — single source of truth for the scattered
// per-parser vocabulary that was previously hand-duplicated between
// each parser's local literal Sets and the editor's `keywords.ts`.
// ============================================================
//
// Background (the drift this file cures): accepted vocabulary historically
// lived as un-exported literal arrays inside each parser (gantt
// `KNOWN_OPTIONS`/`KNOWN_BOOLEANS`, infra `TOP_LEVEL_OPTIONS` +
// `INFRA_BEHAVIOR_KEYS`/`EDGE_ONLY_KEYS`, map `DIRECTIVE_SET`), AND was
// re-typed by hand into `editor/keywords.ts` for highlighting. Two hand-lists
// for the same vocabulary drift apart silently.
//
// This registry is the ONE place those tokens are declared. Both sides consume
// it:
//   - the parsers derive their membership Sets from it (their local literals
//     are deleted — see gantt/map/infra parsers);
//   - `editor/keywords.ts` and `editor/highlight-api.ts` spread its highlight
//     contributions into the specializer / ATTRIBUTE_KEYS sets.
// The anti-drift guard (tests/highlight-coverage.test.ts) additionally asserts
// every registry token routes to the correct highlight set, so the three
// representations cannot diverge.
//
// SCOPE: every chart type's bare flags, headers and colon keys. Outside it:
//   - `editor/keywords.ts` METADATA_KEYS (the `key: value` header list the app
//     reads), and `completion-registry.ts`, which carries values and
//     descriptions. tests/highlight-coverage.test.ts asserts every completion
//     key is either a registry token, an ATTRIBUTE_KEYS entry or a reviewed
//     exclusion, so the lists cannot diverge silently.
//   - statement words and value words (`merge`, `muscle`, `TBD`) that are
//     not directives.

import type { ChartTypeId } from './chart-types';
import { GLYPH_NAMES } from './glyphs/registry';

/** Highlight role family for a bare (non-colon) token. */
export type HighlightCategory = 'directive' | 'control' | 'modifier' | 'status';

/** Which infra parser Set(s) a token belongs to. Sets overlap (slo-* are both). */
export type InfraScope = 'top-level' | 'behavior' | 'edge';

/** Which gantt parser Set(s) a token belongs to. Sets overlap (critical-path is both). */
export type GanttScope = 'option' | 'boolean';

export interface RegistryEntry {
  readonly token: string;
  /**
   * Highlight family for the bare form. Omitted when the token highlights
   * ONLY as a colon key (`colonKey`) or is intentionally not highlighted
   * (`noHighlight`).
   */
  readonly category?: HighlightCategory;
  /** Colon `key: value` property → highlights as `propertyName` (ATTRIBUTE_KEYS). */
  readonly colonKey?: boolean;
  /**
   * Parser-accepted but intentionally NOT highlighted (e.g. a default-on
   * boolean whose bare word collides with common prose). Present here so the
   * parser Set can be derived, excluded from every highlight set.
   */
  readonly noHighlight?: boolean;
  /** Infra parser Set membership (may be several). */
  readonly infra?: readonly InfraScope[];
  /** Gantt parser Set membership (may be several). */
  readonly gantt?: readonly GanttScope[];
  /** Map `DIRECTIVE_SET` membership. */
  readonly map?: boolean;
  /**
   * The chart types in which the bare form highlights as a keyword (#1734).
   * `'all'` means every chart type. The editor's context tracker
   * (`editor/tokens.ts`) reads the chart type off the document's first line
   * and leaves a token as plain text in a chart type this list does not
   * name. A document whose first line names no chart type highlights every
   * token, as before. Derived 2026-11-06 from `COMPLETION_REGISTRY`,
   * `STRUCTURAL_KEYWORDS`, `ENTITY_TYPES`, `PIPE_METADATA`, the infra / gantt
   * / map fields above, and the section comments; `'all'` where none of
   * those named a type. Highlighting only — no parser reads it.
   */
  readonly chartTypes: readonly ChartTypeId[] | 'all';
  /**
   * The directive changes only the exported picture (PNG, SVG, embeds), not
   * the app's live preview (#2015). The value is the hover note the editor
   * shows on the line. Set it only after checking the preview path ignores
   * the directive: `legend-align` moves the preview legend too, so it is not
   * one.
   */
  readonly exportOnly?: string;
}

// ============================================================
// The registry
// ============================================================

export const DIRECTIVES_REGISTRY: readonly RegistryEntry[] = [
  // ── Universal date handling (§ BL-121) ───────────────────
  // Accepted in every date-bearing chart (gantt, pert, countdown, timeline,
  // event-line). Handled inline by each parser's prescan — no parser-Set
  // membership here — so they only contribute highlighting (DIRECTIVE_KEYWORDS).
  {
    token: 'year',
    category: 'directive',
    chartTypes: [
      'calendar',
      'countdown',
      'event-line',
      'gantt',
      'pert',
      'timeline',
    ],
  },
  {
    token: 'date-order',
    category: 'directive',
    chartTypes: [
      'calendar',
      'countdown',
      'event-line',
      'gantt',
      'pert',
      'timeline',
    ],
  },
  {
    token: 'no-current-year',
    category: 'directive',
    chartTypes: ['countdown', 'event-line', 'gantt', 'pert', 'timeline'],
  },

  // ── Infra ────────────────────────────────────────────────
  // Top-level SLO options that are ALSO accepted as node colon-properties
  // (dual membership). Highlight bare (kept in DIRECTIVE_KEYWORDS) — their
  // rarer colon form stays keyword, an accepted minor false-positive.
  {
    token: 'slo-availability',
    category: 'directive',
    infra: ['top-level', 'behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'slo-p90-latency-ms',
    category: 'directive',
    infra: ['top-level', 'behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'slo-warning-margin',
    category: 'directive',
    infra: ['top-level', 'behavior'],
    chartTypes: ['infra'],
  },
  // Top-level-only options (space-separated, bare).
  {
    token: 'default-latency-ms',
    category: 'directive',
    infra: ['top-level'],
    chartTypes: ['infra'],
  },
  {
    token: 'default-uptime',
    category: 'directive',
    infra: ['top-level'],
    chartTypes: ['infra'],
  },
  {
    token: 'default-rps',
    category: 'directive',
    infra: ['top-level'],
    chartTypes: ['infra'],
  },
  // `active-tag` is shared with gantt + map (see below).
  // Node behavior colon-keys — highlight as propertyName.
  {
    token: 'latency-ms',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'uptime',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'instances',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'max-rps',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'cache-hit',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'firewall-block',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'ratelimit-rps',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'buffer',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'drain-rate',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'retention-hours',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'partitions',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'concurrency',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'duration-ms',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'cold-start-ms',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'cb-error-threshold',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'cb-latency-threshold-ms',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'timeout-ms',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  {
    token: 'retries',
    colonKey: true,
    infra: ['behavior'],
    chartTypes: ['infra'],
  },
  // Edge-only colon-key.
  { token: 'rps', colonKey: true, infra: ['edge'], chartTypes: ['infra'] },

  // ── Gantt ────────────────────────────────────────────────
  // `start` is the bare spelling removed by #3430; it stays a gantt option
  // only so the line reaches its did-you-mean (`start-date`).
  {
    token: 'start',
    category: 'directive',
    gantt: ['option'],
    chartTypes: ['gantt'],
  },
  {
    // The you-are-here mark (#2816), shared with timeline, event-line and
    // calendar. Always takes a value: `now-marker now`.
    token: 'now-marker',
    category: 'directive',
    gantt: ['option'],
    chartTypes: ['calendar', 'event-line', 'gantt', 'timeline'],
  },
  {
    token: 'critical-path',
    category: 'directive',
    gantt: ['option', 'boolean'],
    chartTypes: ['gantt'],
  },
  {
    token: 'sprint-length',
    category: 'directive',
    gantt: ['option'],
    chartTypes: ['gantt', 'pert'],
  },
  {
    token: 'sprint-number',
    category: 'directive',
    gantt: ['option'],
    chartTypes: ['gantt', 'pert'],
  },
  {
    token: 'sprint-start',
    category: 'directive',
    gantt: ['option'],
    chartTypes: ['gantt', 'pert'],
  },
  {
    token: 'fill-tint',
    category: 'directive',
    gantt: ['boolean'],
    chartTypes: [
      'arc',
      'bar',
      'block',
      'body',
      'boxes-and-lines',
      'boxplot',
      'bracket',
      'c4',
      'calendar',
      'class',
      'clock',
      'countdown',
      'cycle',
      'er',
      'event-line',
      'family',
      'flowchart',
      'function',
      'funnel',
      'gantt',
      'goal',
      'heatmap',
      'histogram',
      'journey-map',
      'kanban',
      'line',
      'mindmap',
      'org',
      'ownership',
      'pert',
      'pestle',
      'pie',
      'polar-area',
      'pyramid',
      'qr',
      'quadrant',
      'raci',
      'radar',
      'ring',
      'sankey',
      'scatter',
      'sequence',
      'sitemap',
      'state',
      'swimlane',
      'swot',
      'timeline',
      'treemap',
      'venn',
      'waterfall',
      'wireframe',
    ],
  },
  {
    token: 'fill-solid',
    category: 'directive',
    gantt: ['boolean'],
    chartTypes: [
      'arc',
      'bar',
      'block',
      'body',
      'boxes-and-lines',
      'boxplot',
      'bracket',
      'c4',
      'calendar',
      'class',
      'clock',
      'countdown',
      'cycle',
      'er',
      'event-line',
      'family',
      'flowchart',
      'function',
      'funnel',
      'gantt',
      'goal',
      'heatmap',
      'histogram',
      'journey-map',
      'kanban',
      'line',
      'mindmap',
      'org',
      'ownership',
      'pert',
      'pestle',
      'pie',
      'polar-area',
      'pyramid',
      'qr',
      'quadrant',
      'raci',
      'radar',
      'ring',
      'sankey',
      'scatter',
      'sequence',
      'sitemap',
      'state',
      'swimlane',
      'swot',
      'timeline',
      'treemap',
      'venn',
      'waterfall',
      'wireframe',
    ],
  },
  {
    token: 'fill-outline',
    category: 'directive',
    gantt: ['boolean'],
    chartTypes: [
      'arc',
      'bar',
      'block',
      'body',
      'boxes-and-lines',
      'boxplot',
      'bracket',
      'c4',
      'calendar',
      'class',
      'clock',
      'countdown',
      'cycle',
      'er',
      'event-line',
      'family',
      'flowchart',
      'funnel',
      'gantt',
      'goal',
      'heatmap',
      'histogram',
      'journey-map',
      'kanban',
      'line',
      'mindmap',
      'org',
      'ownership',
      'pert',
      'pestle',
      'pie',
      'polar-area',
      'pyramid',
      'qr',
      'quadrant',
      'raci',
      'radar',
      'ring',
      'scatter',
      'sequence',
      'sitemap',
      'state',
      'swimlane',
      'swot',
      'timeline',
      'treemap',
      'venn',
      'waterfall',
      'wireframe',
    ],
  },
  // `chart` is a wireframe element keyword (CONTROL); gantt also accepts it as
  // an option. Highlight family is control.
  {
    token: 'chart',
    category: 'control',
    gantt: ['option'],
    chartTypes: ['gantt', 'wireframe'],
  },
  // `dependencies` is ON by default → almost never written bare (authors write
  // `no-dependencies`, which DOES highlight). Bare word collides with prose and
  // it would colour in every gantt task name, so it stays plain. Present for
  // parser Set derivation only.
  {
    token: 'dependencies',
    noHighlight: true,
    gantt: ['option', 'boolean'],
    chartTypes: ['gantt'],
  },

  // ── Map ──────────────────────────────────────────────────
  // Per-element value→channel ramps (decision #20): the directive names the
  // visual channel — `region-heat` (colour), `poi-size` (marker area),
  // `flow-width` (stroke). The per-element key mirrors it (`heat:`/`size:`/`width:`).
  {
    token: 'region-heat',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  { token: 'poi-size', category: 'directive', map: true, chartTypes: ['map'] },
  {
    token: 'flow-width',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  {
    token: 'locale',
    category: 'directive',
    map: true,
    chartTypes: [
      'arc',
      'bar',
      'boxplot',
      'calendar',
      'dot',
      'function',
      'funnel',
      'goal',
      'heatmap',
      'histogram',
      'line',
      'map',
      'pie',
      'polar-area',
      'radar',
      'sankey',
      'scatter',
      'slope',
      'treemap',
      'waterfall',
    ],
  },
  // ── Chart frame (#1827): every chart type draws it ──
  { token: 'subtitle', category: 'directive', chartTypes: 'all' },
  { token: 'footnote', category: 'directive', chartTypes: 'all' },
  // Frame alignment and the static key's frame (#1838).
  { token: 'align', category: 'directive', chartTypes: 'all' },
  { token: 'title-align', category: 'directive', chartTypes: 'all' },
  { token: 'subtitle-align', category: 'directive', chartTypes: 'all' },
  { token: 'legend-align', category: 'directive', chartTypes: 'all' },
  { token: 'footer-align', category: 'directive', chartTypes: 'all' },
  // Export only (#2015): the preview draws its interactive legend instead.
  {
    token: 'legend-box',
    category: 'directive',
    chartTypes: 'all',
    exportOnly:
      'Export only — frames the key in PNG, SVG and embeds. The preview keeps its interactive legend.',
  },
  {
    token: 'legend-pill',
    category: 'directive',
    chartTypes: 'all',
    exportOnly:
      'Export only — frames the key in PNG, SVG and embeds. The preview keeps its interactive legend.',
  },
  {
    token: 'no-coastline',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  { token: 'no-relief', category: 'directive', map: true, chartTypes: ['map'] },
  {
    token: 'no-context-labels',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  {
    token: 'no-region-labels',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  {
    token: 'no-region-heat-value',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  {
    token: 'no-poi-labels',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  {
    token: 'no-colorize',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  { token: 'no-cities', category: 'directive', map: true, chartTypes: ['map'] },
  {
    token: 'no-cluster-pois',
    category: 'directive',
    map: true,
    chartTypes: ['map'],
  },
  // ── Clock channel (BL-122): live local-time cards on POIs flagged `clock` ──
  // Activation is the per-POI `clock` flag (peeled in the map parser, not a
  // directive). `hours 9-17` / `days mon-fri` are the global availability
  // window (reused verbatim from the clock chart type).
  {
    token: 'hours',
    category: 'directive',
    map: true,
    chartTypes: ['clock', 'map'],
  },
  // `days` was removed by #3430; it stays a map directive key only so the
  // line reaches its did-you-mean (`workweek`).
  { token: 'days', category: 'directive', map: true, chartTypes: ['map'] },

  // ── Shared across types ──────────────────────────────────
  // `active-tag`: infra top-level option + gantt option + map directive.
  // Treemap also accepts it (§24C.6, decision #48) — validated inline in its
  // parser, so no chart-scoped Set is derived for it; highlighting comes from
  // the global directive category here.
  {
    token: 'active-tag',
    category: 'directive',
    infra: ['top-level'],
    gantt: ['option'],
    map: true,
    chartTypes: [
      'block',
      'body',
      'boxes-and-lines',
      'bracket',
      'c4',
      'calendar',
      'comparison',
      'cycle',
      'er',
      'event-line',
      'family',
      'gantt',
      'infra',
      'journey-map',
      'kanban',
      'map',
      'mindmap',
      'org',
      'ownership',
      'pert',
      'sequence',
      'sitemap',
      'state',
      'swimlane',
      'timeline',
      'treemap',
      'wireframe',
    ],
  },
  // `sort`: timeline `sort time|group`; on gantt it stays an option only so
  // the removed `sort tag:X` (#3430) reaches its did-you-mean (`lane-by`).
  {
    token: 'sort',
    category: 'directive',
    gantt: ['option'],
    chartTypes: 'all',
  },
  // `lane-by <group>`: one lane per tag value (view-state). NB not `swimlane` — that's a
  // chart type. Kanban reads it via its own KNOWN_OPTIONS; gantt via the switch.
  {
    token: 'lane-by',
    category: 'directive',
    gantt: ['option'],
    chartTypes: 'all',
  },
  // `no-title`: gantt boolean + map directive (also general, hand-listed).
  {
    token: 'no-title',
    category: 'directive',
    gantt: ['boolean'],
    map: true,
    chartTypes: 'all',
  },
  // `no-legend`: universal (decision #48) — every chart that renders a legend
  // accepts it, and charts without one take it as a harmless no-op. Parsed for
  // most types via GLOBAL_BOOLEANS in utils/parsing; gantt derives its boolean
  // Set from here, and map from `map: true`.
  {
    token: 'no-legend',
    category: 'directive',
    gantt: ['boolean'],
    map: true,
    chartTypes: 'all',
  },
  // `legend-inline`: universal §1.9 boolean (decision #50) — the top-center-
  // legend data charts (bar/line/radar/scatter/function) render the title and
  // legend on one line; every other chart accepts it as a harmless no-op.
  {
    token: 'legend-inline',
    category: 'directive',
    gantt: ['boolean'],
    map: true,
    chartTypes: 'all',
  },

  // ══════════════════════════════════════════════════════════
  // Highlight-only vocab (no extractable parser Set).
  // ══════════════════════════════════════════════════════════
  // These chart types validate their directives with inline checks rather than
  // a literal Set, so there is no parser literal to delete — the registry is
  // simply their single declaration site for highlighting. Grouped by chart
  // type. Categories route to the specializer-read sets in keywords.ts.

  // ── Gantt (extras beyond the option/boolean Sets) ────────
  {
    token: 'era',
    category: 'directive',
    chartTypes: [
      'bar',
      'gantt',
      'line',
      'pie',
      'polar-area',
      'radar',
      'timeline',
    ],
  },
  // ── Statistics overlays (#1954) ───────────────────────────
  {
    token: 'mean',
    category: 'directive',
    chartTypes: ['bar', 'boxplot', 'histogram', 'line'],
  },
  // ── Box plot (#1848) ──────────────────────────────────────
  { token: 'points', category: 'directive', chartTypes: ['boxplot'] },
  {
    token: 'median',
    category: 'directive',
    chartTypes: ['bar', 'histogram', 'line'],
  },
  // ── Histogram bins (#1847) ────────────────────────────────
  { token: 'bin-width', category: 'directive', chartTypes: ['histogram'] },
  { token: 'bins', category: 'directive', chartTypes: ['histogram'] },
  { token: 'bin-start', category: 'directive', chartTypes: ['histogram'] },
  { token: 'percent', category: 'directive', chartTypes: ['histogram'] },
  { token: 'moving-average', category: 'directive', chartTypes: ['line'] },
  { token: 'no-extremes', category: 'directive', chartTypes: ['line'] },
  { token: 'pareto', category: 'directive', chartTypes: ['bar'] },
  // ── Small multiples (#1853) ──────────────────────────────
  { token: 'facet', category: 'directive', chartTypes: ['bar', 'line'] },
  { token: 'facet-free-y', category: 'directive', chartTypes: ['bar', 'line'] },
  { token: 'no-context', category: 'directive', chartTypes: ['line'] },
  // ── Chart annotations (#1832, #2039) ──────────────────────
  {
    token: 'band',
    category: 'directive',
    chartTypes: ['bar', 'line', 'scatter', 'slope'],
  },
  {
    token: 'marker',
    category: 'directive',
    chartTypes: ['bar', 'gantt', 'line', 'scatter', 'slope', 'timeline'],
  },
  // Indented under the row a forecast starts at (#2672).
  { token: 'projected', category: 'directive', chartTypes: ['line'] },
  { token: 'holiday', category: 'directive', chartTypes: ['gantt'] },
  // `workweek` is also the canonical weekday-window directive on clock and map
  // clock-cards (decision #48; `days` stays as the legacy alias).
  {
    token: 'workweek',
    category: 'directive',
    map: true,
    chartTypes: ['clock', 'gantt', 'map'],
  },
  { token: 'no-dependencies', category: 'directive', chartTypes: ['gantt'] },
  // ── Tech-radar ───────────────────────────────────────────
  { token: 'rings', category: 'directive', chartTypes: ['tech-radar'] },
  // Blip listing is default-on everywhere (decision #48): `no-blip-legend`
  // suppresses it.
  {
    token: 'no-blip-legend',
    category: 'directive',
    chartTypes: ['tech-radar'],
  },
  // `trend` is also a statistics overlay on bar, line and scatter (#1954).
  {
    token: 'trend',
    category: 'directive',
    chartTypes: ['bar', 'line', 'scatter', 'tech-radar'],
  },
  // ── Tags / shared directives ─────────────────────────────
  { token: 'tags', category: 'directive', chartTypes: 'all' },
  { token: 'import', category: 'directive', chartTypes: 'all' },
  {
    token: 'hide',
    category: 'directive',
    chartTypes: ['boxes-and-lines', 'kanban', 'org'],
  },
  // `focus <name>`: org subtree drill-down (view-state, source-backed) — the
  // export re-roots to that person/team with the ancestor breadcrumb trail.
  // Org reads it via its own KNOWN_OPTIONS; registered here for highlighting.
  { token: 'focus', category: 'directive', chartTypes: ['org'] },
  { token: 'direction', category: 'directive', chartTypes: 'all' },
  // ── Clock ────────────────────────────────────────────────
  // The board's flat directives — highlight-only (the parser validates them
  // inline, no extractable Set). `no-title` + `direction` are already listed
  // above (shared). Values (analog is a bare flag; color-by's
  // place|work|daylight|time|none) highlight as plain tokens.
  { token: 'analog', category: 'directive', chartTypes: ['clock'] },
  { token: 'hours', category: 'directive', chartTypes: ['clock'] },
  { token: 'no-sun', category: 'directive', chartTypes: ['clock'] },
  { token: 'time-24', category: 'directive', chartTypes: ['clock'] },
  {
    token: 'color-by',
    category: 'directive',
    chartTypes: ['clock', 'wordcloud'],
  },
  // ── Boxes-and-lines ──────────────────────────────────────
  // `heat <Label> [low] [high]` is the value→colour ramp directive, but `heat`
  // is NOT registered as a directive keyword: it is dual-use with the `heat:`
  // metadata key (decision #20), and a token in DIRECTIVE_KEYWORDS would block the
  // ATTRIBUTE_KEYS colon-gate from reclassifying `heat:` as a propertyName. So
  // `heat` lives only in the reserved-key registry + ATTRIBUTE_KEYS and highlights
  // as a property in both positions — exactly the treemap `heat` precedent.
  // Rank hints (#1840): `same-rank A, B` and `order A, B`.
  {
    token: 'same-rank',
    category: 'directive',
    chartTypes: ['boxes-and-lines'],
  },
  // ── Swimlane ─────────────────────────────────────────────
  { token: 'lane', category: 'directive', chartTypes: ['swimlane'] },
  { token: 'pool', category: 'directive', chartTypes: ['swimlane'] },
  // ── ER ───────────────────────────────────────────────────
  { token: 'notation', category: 'directive', chartTypes: ['er'] },
  // ── Class ────────────────────────────────────────────────
  { token: 'extends', category: 'directive', chartTypes: ['class'] },
  { token: 'implements', category: 'directive', chartTypes: ['class'] },
  { token: 'abstract', category: 'directive', chartTypes: ['class'] },
  { token: 'interface', category: 'directive', chartTypes: ['class'] },
  { token: 'enum', category: 'directive', chartTypes: ['class'] },
  // ── C4 ───────────────────────────────────────────────────
  { token: 'containers', category: 'directive', chartTypes: ['c4'] },
  { token: 'components', category: 'directive', chartTypes: ['c4'] },
  { token: 'deployment', category: 'directive', chartTypes: ['c4'] },
  { token: 'technology', category: 'directive', chartTypes: ['c4'] },
  // `level` pins the view a static render draws (#2328).
  { token: 'level', category: 'directive', chartTypes: ['c4'] },
  // ── Infra (directives beyond the option/behavior Sets) ───
  { token: 'sub-node-label', category: 'directive', chartTypes: ['org'] },
  { token: 'show-sub-node-count', category: 'directive', chartTypes: ['org'] },
  { token: 'animate', category: 'directive', chartTypes: ['infra'] },
  // ── Sequence ─────────────────────────────────────────────
  { token: 'activations', category: 'directive', chartTypes: ['sequence'] },
  { token: 'no-activations', category: 'directive', chartTypes: ['sequence'] },
  // Notes are yellow stickies by default; `no-note-tint` restores the neutral
  // card (#2978). `collapse-notes` starts every note as a chip (#2981).
  { token: 'no-note-tint', category: 'directive', chartTypes: ['sequence'] },
  { token: 'collapse-notes', category: 'directive', chartTypes: ['sequence'] },
  {
    token: 'autonumber',
    category: 'directive',
    chartTypes: ['sequence', 'cycle'],
  },
  // ── Map element leaders (not in DIRECTIVE_SET) ───────────
  { token: 'poi', category: 'directive', chartTypes: ['map'] },
  { token: 'route', category: 'directive', chartTypes: ['map'] },
  // ── Data charts ──────────────────────────────────────────
  { token: 'stacked', category: 'directive', chartTypes: 'all' },
  {
    token: 'no-name',
    category: 'directive',
    chartTypes: ['funnel', 'pie', 'polar-area', 'scatter'],
  },
  {
    token: 'no-value',
    category: 'directive',
    chartTypes: [
      'bar',
      'boxes-and-lines',
      'funnel',
      'goal',
      'heatmap',
      'line',
      'pie',
      'polar-area',
      'radar',
      'sankey',
      'treemap',
      'waterfall',
    ],
  },
  {
    token: 'no-percent',
    category: 'directive',
    chartTypes: ['funnel', 'goal', 'pie', 'polar-area', 'treemap'],
  },
  {
    token: 'series',
    category: 'directive',
    chartTypes: [
      'bar',
      'dot',
      'function',
      'funnel',
      'heatmap',
      'line',
      'pie',
      'polar-area',
      'radar',
      'sankey',
      'scatter',
    ],
  },
  { token: 'orientation', category: 'directive', chartTypes: 'all' },
  {
    token: 'x-axis',
    category: 'directive',
    chartTypes: [
      'bar',
      'boxplot',
      'dot',
      'function',
      'histogram',
      'line',
      'scatter',
    ],
  },
  {
    token: 'y-axis',
    category: 'directive',
    chartTypes: [
      'bar',
      'boxplot',
      'function',
      'histogram',
      'line',
      'scatter',
      'slope',
    ],
  },
  { token: 'y-right-axis', category: 'directive', chartTypes: ['line'] },
  // Quadrant + SWOT axes carry two end labels, not numbers (#3460).
  {
    token: 'x-labels',
    category: 'directive',
    chartTypes: ['quadrant', 'swot'],
  },
  {
    token: 'y-labels',
    category: 'directive',
    chartTypes: ['quadrant', 'swot'],
  },
  { token: 'size-label', category: 'directive', chartTypes: ['scatter'] },
  // Number format (#1831). `locale` is also a map directive, declared above.
  {
    token: 'format',
    category: 'directive',
    chartTypes: [
      'arc',
      'bar',
      'boxplot',
      'calendar',
      'dot',
      'function',
      'funnel',
      'goal',
      'heatmap',
      'histogram',
      'line',
      'map',
      'pie',
      'polar-area',
      'radar',
      'sankey',
      'scatter',
      'slope',
      'treemap',
      'waterfall',
    ],
  },
  {
    token: 'unit',
    category: 'directive',
    chartTypes: [
      'arc',
      'bar',
      'boxplot',
      'calendar',
      'dot',
      'function',
      'funnel',
      'goal',
      'heatmap',
      'histogram',
      'line',
      'map',
      'pie',
      'polar-area',
      'radar',
      'sankey',
      'scatter',
      'slope',
      'treemap',
      'waterfall',
    ],
  },
  {
    token: 'columns',
    category: 'directive',
    chartTypes: ['block', 'heatmap'],
  },
  { token: 'rows', category: 'directive', chartTypes: 'all' },
  { token: 'labels', category: 'directive', chartTypes: 'all' },
  { token: 'rotate', category: 'directive', chartTypes: ['wordcloud'] },
  { token: 'scale', category: 'directive', map: true, chartTypes: 'all' },
  {
    token: 'values',
    category: 'directive',
    chartTypes: ['line', 'pert', 'tech-radar'],
  },
  {
    token: 'orientation-horizontal',
    category: 'directive',
    chartTypes: ['bar', 'boxplot', 'calendar', 'waterfall'],
  },
  // ── Waterfall (#1850) ────────────────────────────────────
  { token: 'no-connectors', category: 'directive', chartTypes: ['waterfall'] },
  { token: 'horizontal', category: 'directive', chartTypes: ['waterfall'] },
  // ── Dot (#1849) ──────────────────────────────────────────
  { token: 'gap', category: 'directive', chartTypes: ['dot'] },
  { token: 'connector', category: 'directive', chartTypes: ['dot'] },
  // ── Venn ─────────────────────────────────────────────────
  { token: 'proportional', category: 'directive', chartTypes: ['venn'] },
  // ── Slope ────────────────────────────────────────────────
  { token: 'period', category: 'directive', chartTypes: 'all' },
  // ── Quadrant ─────────────────────────────────────────────
  {
    token: 'top-right',
    category: 'directive',
    chartTypes: ['quadrant', 'tech-radar'],
  },
  {
    token: 'top-left',
    category: 'directive',
    chartTypes: ['quadrant', 'tech-radar'],
  },
  {
    token: 'bottom-right',
    category: 'directive',
    chartTypes: ['quadrant', 'tech-radar'],
  },
  {
    token: 'bottom-left',
    category: 'directive',
    chartTypes: ['quadrant', 'tech-radar'],
  },
  // ── Layout (cross-chart) ─────────────────────────────────
  {
    token: 'direction-tb',
    category: 'directive',
    chartTypes: [
      'boxes-and-lines',
      'c4',
      'comparison',
      'clock',
      'flowchart',
      'infra',
      'org',
      'pert',
      'qr',
      'sitemap',
      'state',
      'swimlane',
      'version-control',
    ],
  },
  {
    token: 'direction-lr',
    category: 'directive',
    chartTypes: [
      'boxes-and-lines',
      'c4',
      'comparison',
      'clock',
      'flowchart',
      'infra',
      'org',
      'pert',
      'qr',
      'sitemap',
      'state',
      'swimlane',
      'version-control',
    ],
  },
  { token: 'orientation-vertical', category: 'directive', chartTypes: 'all' },
  // ── Pyramid ──────────────────────────────────────────────
  { token: 'inverted', category: 'directive', chartTypes: ['pyramid'] },
  // ── Slope (#1854) ────────────────────────────────────────
  { token: 'rank', category: 'directive', chartTypes: ['slope'] },
  // ── Color / notes (cross-chart) ──────────────────────────
  {
    token: 'color',
    category: 'directive',
    chartTypes: 'all',
  },
  {
    token: 'no-notes',
    category: 'directive',
    map: true,
    chartTypes: [
      'bar',
      'calendar',
      'flowchart',
      'goal',
      'line',
      'map',
      'scatter',
      'sequence',
      'slope',
      'state',
      'whiteboard',
    ],
  },
  // ── Emphasis family (§1.11, decision #49) ────────────────
  // `highlight <Name>…` / `dim <Name>…` — the figure/ground axis, orthogonal
  // to color (§1.5) and to the chart-wide `fill-*` family (§1.9). Both are
  // chart-level directives taking a name list, validated inline by each
  // adopting parser (no extractable Set), so the registry is their single
  // declaration site for highlighting.
  //
  // `highlight` shipped on `family` long before this entry existed and was
  // never registered — it had completions but highlighted as plain text. Both
  // tokens are registered together so the whole family lights up at once.
  //
  // Supported on `sankey` and `family`, and `highlight` alone on `bar`,
  // `line`, `pie`, `scatter`, `slope` and `treemap` (#1829); every further
  // chart type is a separate decision, made by adding it to `chartTypes`
  // below (#1734).
  {
    token: 'highlight',
    category: 'directive',
    chartTypes: [
      'family',
      'sankey',
      'bar',
      'line',
      'pie',
      'scatter',
      'slope',
      'treemap',
      'boxes-and-lines',
      'infra',
      'flowchart',
      'state',
      'sequence',
      'org',
      'mindmap',
    ],
  },
  { token: 'dim', category: 'directive', chartTypes: ['family', 'sankey'] },
  // ── RACI ─────────────────────────────────────────────────
  { token: 'roles', category: 'directive', chartTypes: ['raci'] },
  // ── Cycle ────────────────────────────────────────────────
  {
    token: 'counterclockwise',
    category: 'directive',
    chartTypes: ['cycle'],
  },
  { token: 'circle-nodes', category: 'directive', chartTypes: ['cycle'] },
  { token: 'center', category: 'directive', chartTypes: ['cycle'] },
  // ── Journey-map ──────────────────────────────────────────
  { token: 'persona', category: 'directive', chartTypes: ['journey-map'] },
  // ── Function ─────────────────────────────────────────────
  {
    token: 'fill',
    category: 'directive',
    chartTypes: ['function', 'line', 'whiteboard'],
  },
  // ── Wordcloud ────────────────────────────────────────────
  {
    token: 'max',
    category: 'directive',
    chartTypes: ['calendar', 'wordcloud'],
  },
  // `word-size <min> <max>` — the wordcloud's smallest and largest word (#3460).
  { token: 'word-size', category: 'directive', chartTypes: ['wordcloud'] },
  // `size WxH` / `aspect W:H` — the file's own canvas, every chart type
  // (#1966). On a whiteboard element `size:` is the element's box.
  { token: 'size', category: 'directive', chartTypes: 'all' },
  { token: 'aspect', category: 'directive', chartTypes: 'all' },
  // ── Arc ──────────────────────────────────────────────────
  {
    token: 'order',
    category: 'directive',
    chartTypes: ['arc', 'boxes-and-lines'],
  },
  // ── PERT ─────────────────────────────────────────────────
  { token: 'time-unit', category: 'directive', chartTypes: ['pert'] },
  { token: 'default-confidence', category: 'directive', chartTypes: ['pert'] },
  { token: 'node-detail', category: 'directive', chartTypes: ['pert'] },
  { token: 'trials', category: 'directive', chartTypes: ['pert'] },
  { token: 'seed', category: 'directive', chartTypes: ['bracket', 'pert'] },
  { token: 'scrubber-trials', category: 'directive', chartTypes: ['pert'] },
  // `start-date` is also gantt's canonical project-start option (decision #48;
  // bare `start` above stays as the legacy alias).
  {
    token: 'start-date',
    category: 'directive',
    gantt: ['option'],
    chartTypes: ['gantt', 'pert'],
  },
  { token: 'end-date', category: 'directive', chartTypes: ['pert'] },
  // ── Goal ─────────────────────────────────────────────────
  // Mode flags, value-key leaders, and opt-outs. `now`/`target` collide with
  // label prose ("start now", "on target"), but the arrow-label demotion pass
  // (see highlight-api LABEL_WORD_NODES) treats any keyword-bearing label as
  // text and demotes them, so they highlight only as line leaders.
  { token: 'thermometer', category: 'directive', chartTypes: ['goal'] },
  { token: 'gauge', category: 'directive', chartTypes: ['goal'] },
  { token: 'now', category: 'directive', chartTypes: ['pert'] },
  { token: 'actual', category: 'directive', chartTypes: ['goal'] },
  { token: 'bands', category: 'directive', chartTypes: ['goal'] },
  { token: 'no-ribbon', category: 'directive', chartTypes: ['goal'] },
  { token: 'no-ribbon-labels', category: 'directive', chartTypes: ['goal'] },
  { token: 'shared-scale', category: 'directive', chartTypes: ['goal'] },
  {
    token: 'target',
    category: 'directive',
    // `target N` is also a statistics overlay on bar and line (#1954).
    chartTypes: ['bar', 'countdown', 'goal', 'line'],
  },
  {
    token: 'no-auto-color',
    category: 'directive',
    chartTypes: ['comparison', 'goal'],
  },

  // ── Control-flow + wireframe element keywords (CONTROL) ──
  { token: 'if', category: 'control', chartTypes: ['sequence'] },
  { token: 'else', category: 'control', chartTypes: ['sequence'] },
  { token: 'loop', category: 'control', chartTypes: ['sequence'] },
  { token: 'parallel', category: 'control', chartTypes: ['gantt', 'sequence'] },
  {
    token: 'note',
    category: 'control',
    // The note-card element. The chart frame's footer line is `footnote`,
    // in every chart type (#1827).
    chartTypes: [
      'bar',
      'boxes-and-lines',
      'class',
      'countdown',
      'er',
      'flowchart',
      'goal',
      'line',
      'map',
      'scatter',
      'sequence',
      'slope',
      'state',
      'swimlane',
      'version-control',
      'whiteboard',
    ],
  },
  { token: 'nav', category: 'control', chartTypes: ['wireframe'] },
  { token: 'tabs', category: 'control', chartTypes: ['wireframe'] },
  { token: 'table', category: 'control', chartTypes: ['wireframe'] },
  {
    token: 'image',
    category: 'control',
    chartTypes: ['whiteboard', 'wireframe'],
  },
  { token: 'modal', category: 'control', chartTypes: ['wireframe'] },
  { token: 'skeleton', category: 'control', chartTypes: ['wireframe'] },
  { token: 'alert', category: 'control', chartTypes: ['wireframe'] },
  {
    token: 'progress',
    category: 'control',
    chartTypes: ['gantt', 'wireframe'],
  },
  { token: 'mobile', category: 'control', chartTypes: ['wireframe'] },
  // Whiteboard element leaders (§39). `image` is shared with wireframe above
  // and `text` stays an ER modifier; `database` / `queue` are left plain
  // because sequence uses them as values, not line leaders.
  { token: 'rectangle', category: 'control', chartTypes: ['whiteboard'] },
  { token: 'ellipse', category: 'control', chartTypes: ['whiteboard'] },
  { token: 'arrow', category: 'control', chartTypes: ['whiteboard'] },
  { token: 'ink', category: 'control', chartTypes: ['whiteboard'] },
  // `shapes network` turns a glyph set on, and each glyph keyword leads a line
  // like `rectangle` does (#1845). Derived from the glyph registry, so a new
  // glyph highlights with no edit here. `mobile` is wireframe's too; the
  // chart-type lists take the union.
  { token: 'shapes', category: 'directive', chartTypes: ['whiteboard'] },
  ...GLYPH_NAMES.map((token): RegistryEntry => ({
    token,
    category: 'control',
    chartTypes: ['whiteboard'],
  })),

  // ── Calendar header options (#1855, #1877) ──────────────
  { token: 'from', category: 'directive', chartTypes: ['calendar'] },
  {
    token: 'week-start',
    category: 'directive',
    chartTypes: ['calendar'],
  },
  {
    token: 'no-summary',
    category: 'directive',
    chartTypes: ['calendar'],
  },
  { token: 'layout', category: 'directive', chartTypes: ['calendar'] },
  {
    token: 'months-per-row',
    category: 'directive',
    chartTypes: ['calendar'],
  },
  { token: 'empty', category: 'directive', chartTypes: ['calendar'] },
  // The shared value-ramp line (§14.9): `heat <Label> [low] [high]`.
  {
    token: 'heat',
    category: 'directive',
    chartTypes: ['calendar', 'wordcloud'],
  },

  // ── SWOT section keywords (CONTROL) ──────────────────────
  { token: 'strengths', category: 'control', chartTypes: ['swot'] },
  { token: 'weaknesses', category: 'control', chartTypes: ['swot'] },
  { token: 'opportunities', category: 'control', chartTypes: ['swot'] },
  { token: 'threats', category: 'control', chartTypes: ['swot'] },
  { token: 'no-axes', category: 'directive', chartTypes: ['swot'] },
  { token: 'no-tint-items', category: 'directive', chartTypes: ['swot'] },

  // ── PESTLE section keywords (CONTROL) ────────────────────
  { token: 'political', category: 'control', chartTypes: ['pestle'] },
  { token: 'economic', category: 'control', chartTypes: ['pestle'] },
  { token: 'social', category: 'control', chartTypes: ['pestle'] },
  { token: 'technological', category: 'control', chartTypes: ['pestle'] },
  { token: 'legal', category: 'control', chartTypes: ['pestle'] },
  { token: 'environmental', category: 'control', chartTypes: ['pestle'] },
  { token: 'ethical', category: 'control', chartTypes: ['pestle'] },
  { token: 'demographic', category: 'control', chartTypes: ['pestle'] },
  { token: 'view', colonKey: true, chartTypes: ['pestle'] },
  { token: 'impact', colonKey: true, chartTypes: ['pestle'] },
  { token: 'likely', colonKey: true, chartTypes: ['pestle'] },

  // ── QR (#3056) ───────────────────────────────────────────
  { token: 'link', category: 'control', chartTypes: ['qr'] },
  { token: 'wifi', category: 'control', chartTypes: ['qr'] },
  { token: 'contact', category: 'control', chartTypes: ['qr'] },
  { token: 'event', category: 'control', chartTypes: ['qr'] },
  { token: 'place', category: 'control', chartTypes: ['qr'] },
  { token: 'payload', category: 'control', chartTypes: ['qr'] },
  { token: 'no-details', category: 'directive', chartTypes: ['qr'] },
  { token: 'maps-google', category: 'directive', chartTypes: ['qr'] },
  { token: 'maps-apple', category: 'directive', chartTypes: ['qr'] },
  { token: 'contact-mecard', category: 'directive', chartTypes: ['qr'] },
  // Field names. `role`, `phone`, `email`, `description` and `at` are shared
  // attribute keys already.
  { token: 'network', colonKey: true, chartTypes: ['qr'] },
  { token: 'password', colonKey: true, chartTypes: ['qr'] },
  { token: 'security', colonKey: true, chartTypes: ['qr'] },
  { token: 'hidden', colonKey: true, chartTypes: ['qr'] },
  { token: 'name', colonKey: true, chartTypes: ['qr'] },
  { token: 'org', colonKey: true, chartTypes: ['qr'] },
  { token: 'mobile', colonKey: true, chartTypes: ['qr'] },
  { token: 'website', colonKey: true, chartTypes: ['qr'] },
  { token: 'address', colonKey: true, chartTypes: ['qr'] },
  { token: 'when', colonKey: true, chartTypes: ['qr', 'pestle'] },
  { token: 'where', colonKey: true, chartTypes: ['qr'] },
  { token: 'every', colonKey: true, chartTypes: ['qr'] },
  { token: 'until', colonKey: true, chartTypes: ['qr'] },
  { token: 'count', colonKey: true, chartTypes: ['qr'] },

  // ── Comparison (#2819) ───────────────────────────────────
  { token: 'criteria', category: 'control', chartTypes: ['comparison'] },
  { token: 'marks', category: 'directive', chartTypes: ['comparison'] },
  { token: 'colored', category: 'directive', chartTypes: ['comparison'] },
  { token: 'lower-better', category: 'directive', chartTypes: ['comparison'] },
  { token: 'higher-better', category: 'directive', chartTypes: ['comparison'] },

  // ── Kanban status keywords (STATUS) ──────────────────────
  { token: 'na', category: 'status', chartTypes: ['kanban'] },
  { token: 'todo', category: 'status', chartTypes: ['kanban'] },
  { token: 'wip', category: 'status', chartTypes: ['kanban'] },
  { token: 'done', category: 'status', chartTypes: ['kanban'] },
  { token: 'blocked', category: 'status', chartTypes: ['kanban'] },
  { token: 'in-progress', category: 'status', chartTypes: ['kanban'] },
  { token: 'backlog', category: 'status', chartTypes: ['kanban'] },
  { token: 'ready', category: 'status', chartTypes: ['kanban'] },

  // ── Modifiers + ER column types/modifiers (MODIFIER) ─────
  // `collapsed` is the bare trailing group-line flag made canonical by
  // decision #48 (`[Fulfillment] collapsed`). It is deliberately a bare
  // MODIFIER rather than a colon key, so the bare form highlights; the removed
  // `collapsed: true` form (#3430, #3431) still highlights as `modifier`.
  { token: 'collapsed', category: 'modifier', chartTypes: 'all' },
  { token: 'as', category: 'modifier', chartTypes: 'all' },
  { token: 'alias', category: 'modifier', chartTypes: 'all' },
  { token: 'aka', category: 'modifier', chartTypes: 'all' },
  { token: 'position', category: 'modifier', chartTypes: 'all' },
  { token: 'default', category: 'modifier', chartTypes: 'all' },
  { token: 'pk', category: 'modifier', chartTypes: ['er'] },
  { token: 'fk', category: 'modifier', chartTypes: ['er'] },
  { token: 'nullable', category: 'modifier', chartTypes: ['er'] },
  { token: 'unique', category: 'modifier', chartTypes: ['er'] },
  { token: 'int', category: 'modifier', chartTypes: ['class', 'er'] },
  { token: 'varchar', category: 'modifier', chartTypes: ['class', 'er'] },
  {
    token: 'text',
    category: 'modifier',
    chartTypes: ['class', 'er', 'whiteboard'],
  },
  { token: 'boolean', category: 'modifier', chartTypes: ['class', 'er'] },
  { token: 'date', category: 'modifier', chartTypes: ['class', 'er'] },
  { token: 'timestamp', category: 'modifier', chartTypes: ['class', 'er'] },
  { token: 'float', category: 'modifier', chartTypes: ['class', 'er'] },
  { token: 'decimal', category: 'modifier', chartTypes: ['class', 'er'] },

  // ── Bracket ──────────────────────────────────────────────
  // `beats` / `vs` are the infix match keywords; the rest are line directives.
  // (`seed` and `no-legend` already appear above — shared, not re-listed.)
  { token: 'beats', category: 'control', chartTypes: ['bracket'] },
  { token: 'vs', category: 'control', chartTypes: ['bracket'] },
  { token: 'rounds', category: 'directive', chartTypes: ['bracket'] },
  { token: 'accent', category: 'directive', chartTypes: 'all' },
  { token: 'no-round', category: 'modifier', chartTypes: ['bracket'] },
  { token: 'no-rounds', category: 'modifier', chartTypes: ['bracket'] },
  { token: 'single-elim', category: 'modifier', chartTypes: ['bracket'] },
  { token: 'double-elim', category: 'modifier', chartTypes: ['bracket'] },
  { token: 'seeded', category: 'modifier', chartTypes: ['bracket'] },

  // ── Live link (§38) ──────────────────────────────────────
  // The pointer type's one directive. Registered so it highlights and
  // autocompletes like `palette` does — §38 justifies the shape by calling it
  // "the ordinary DGMO directive shape", and an unregistered `url` would make
  // that sentence false in the editor: `editor/tokens.ts` specializes only
  // against the keyword registries, so it would render as plain identifier text.
  { token: 'url', category: 'directive', chartTypes: ['live-link'] },

  // ── Per-chart flags the completion registry offers (#3501) ──
  // Parser-accepted bare flags and headers that no other section declared, so
  // the editor neither highlighted nor recognised them. Hyphenated or
  // chart-specific words highlight as directives in their own chart type.
  { token: 'color-by-depth', category: 'directive', chartTypes: ['mindmap'] },
  { token: 'radial', category: 'directive', chartTypes: ['mindmap'] },
  { token: 'no-semantic-colors', category: 'directive', chartTypes: ['er'] },
  { token: 'lollipop', category: 'directive', chartTypes: ['bar'] },
  { token: 'mirror', category: 'directive', chartTypes: ['bar'] },
  { token: 'widths', category: 'directive', chartTypes: ['bar'] },
  { token: 'fill-between', category: 'directive', chartTypes: ['line'] },
  { token: 'step-before', category: 'directive', chartTypes: ['line'] },
  { token: 'join-gaps', category: 'directive', chartTypes: ['line'] },
  { token: 'no-auto-y', category: 'directive', chartTypes: ['line'] },
  { token: 'hole', category: 'directive', chartTypes: ['pie'] },
  { token: 'waffle', category: 'directive', chartTypes: ['pie'] },
  { token: 'no-center-total', category: 'directive', chartTypes: ['pie'] },
  { token: 'other-below', category: 'directive', chartTypes: ['pie'] },
  { token: 'no-scale', category: 'directive', chartTypes: ['event-line'] },
  { token: 'no-box', category: 'directive', chartTypes: ['event-line'] },
  { token: 'no-daggers', category: 'directive', chartTypes: ['family'] },
  { token: 'generations', category: 'directive', chartTypes: ['family'] },
  {
    token: 'no-labels',
    category: 'directive',
    chartTypes: ['version-control'],
  },
  { token: 'no-lanes', category: 'directive', chartTypes: ['version-control'] },
  { token: 'no-head', category: 'directive', chartTypes: ['version-control'] },
  { token: 'no-headers', category: 'directive', chartTypes: ['treemap'] },
  { token: 'sunburst', category: 'directive', chartTypes: ['treemap'] },
  { token: 'icicle', category: 'directive', chartTypes: ['treemap'] },
  { token: 'no-visual', category: 'directive', chartTypes: ['countdown'] },
  { token: 'compact', category: 'directive', chartTypes: ['countdown'] },
  { token: 'tz', category: 'directive', chartTypes: ['countdown'] },
  // Everyday words that also appear as labels and series names in their chart
  // type: accepted and completed, deliberately not highlighted (the same
  // reason as `dependencies` above). `since`, `since-label` and `on-day`
  // highlight through the recurrence pass in highlight-api.ts, not here.
  { token: 'stack', noHighlight: true, chartTypes: ['bar', 'line'] },
  { token: 'group', noHighlight: true, chartTypes: ['bar'] },
  { token: 'step', noHighlight: true, chartTypes: ['line'] },
  { token: 'connect', noHighlight: true, chartTypes: ['scatter'] },
  { token: 'side', noHighlight: true, chartTypes: ['event-line'] },
  { token: 'depth', noHighlight: true, chartTypes: ['treemap'] },
  { token: 'units', noHighlight: true, chartTypes: ['countdown'] },
  { token: 'round', noHighlight: true, chartTypes: ['countdown'] },
  { token: 'fields', noHighlight: true, chartTypes: ['countdown'] },
  { token: 'lang', noHighlight: true, chartTypes: ['countdown'] },
  { token: 'expired', noHighlight: true, chartTypes: ['countdown'] },
  { token: 'since', noHighlight: true, chartTypes: ['countdown'] },
  { token: 'since-label', noHighlight: true, chartTypes: ['countdown'] },
  { token: 'on-day', noHighlight: true, chartTypes: ['countdown'] },
];

// ============================================================
// Derivations
// ============================================================

function tokensWhere(pred: (e: RegistryEntry) => boolean): Set<string> {
  const out = new Set<string>();
  for (const e of DIRECTIVES_REGISTRY) if (pred(e)) out.add(e.token);
  return out;
}

// A whiteboard-only `shapes` / glyph keyword (`server`, `cloud`, `user`, …).
// These are everyday words, so they must not suppress the bad-chart-type
// warning on a first line like `server Production` (#1845). A token another
// chart type also registers (`mobile`) still counts through that entry.
function isWhiteboardGlyphEntry(e: RegistryEntry): boolean {
  return (
    Array.isArray(e.chartTypes) &&
    e.chartTypes.length === 1 &&
    e.chartTypes[0] === 'whiteboard' &&
    (e.token === 'shapes' ||
      (GLYPH_NAMES as readonly string[]).includes(e.token))
  );
}

// ── Parser-facing Sets (replace the deleted local literals) ──

/**
 * Every token the registry knows, regardless of category or scope. Used as a
 * negative filter: a line leading with one of these is an option/directive
 * line, never a chart-type declaration.
 */
export const ALL_REGISTRY_TOKENS: ReadonlySet<string> = tokensWhere(
  (e) => !isWhiteboardGlyphEntry(e)
);

/**
 * Directives that change only the export, keyed to the editor's hover note
 * (#2015). The app dims a `shows on export` hint after such a line.
 */
export const EXPORT_ONLY_DIRECTIVES: ReadonlyMap<string, string> = new Map(
  DIRECTIVES_REGISTRY.flatMap((e) =>
    e.exportOnly ? [[e.token, e.exportOnly] as const] : []
  )
);

/**
 * The hover note when `line` is an export-only directive line, else null.
 * Matches the way `parseChartFrameLine` reads them: the bare word in
 * column 1, trailing space allowed, so an indented line or one with more
 * words is never one.
 */
export function exportOnlyDirectiveNote(line: string): string | null {
  return EXPORT_ONLY_DIRECTIVES.get(line.trimEnd()) ?? null;
}

/** Infra top-level option keys (space-separated). */
export const INFRA_TOP_LEVEL_OPTION_SET = tokensWhere(
  (e) => !!e.infra?.includes('top-level')
);
/** Infra node behavior property keys (colon `key: value`). */
export const INFRA_BEHAVIOR_KEY_SET = tokensWhere(
  (e) => !!e.infra?.includes('behavior')
);
/** Infra edge-only property keys (colon `key: value`). */
export const INFRA_EDGE_ONLY_KEY_SET = tokensWhere(
  (e) => !!e.infra?.includes('edge')
);
/** Gantt option keys (space-separated). */
export const GANTT_OPTION_SET = tokensWhere(
  (e) => !!e.gantt?.includes('option')
);
/** Gantt boolean keys (bare or `no-` prefixed). */
export const GANTT_BOOLEAN_SET = tokensWhere(
  (e) => !!e.gantt?.includes('boolean')
);
/** Map directive keys. */
export const MAP_DIRECTIVE_KEY_SET = tokensWhere((e) => e.map === true);

// ── Highlight-facing contributions ──────────────────────────

/** Bare tokens that highlight as a keyword/directive (→ DIRECTIVE_KEYWORDS). */
export const REGISTRY_DIRECTIVE_TOKENS = tokensWhere(
  (e) => e.category === 'directive' && !e.colonKey && !e.noHighlight
);
/** Bare tokens that highlight as a control keyword (→ CONTROL_KEYWORDS). */
export const REGISTRY_CONTROL_TOKENS = tokensWhere(
  (e) => e.category === 'control' && !e.colonKey && !e.noHighlight
);
/** Bare tokens that highlight as a status keyword (→ STATUS_KEYWORDS). */
export const REGISTRY_STATUS_TOKENS = tokensWhere(
  (e) => e.category === 'status' && !e.colonKey && !e.noHighlight
);
/** Bare tokens that highlight as a modifier keyword (→ MODIFIER_KEYWORDS). */
export const REGISTRY_MODIFIER_TOKENS = tokensWhere(
  (e) => e.category === 'modifier' && !e.colonKey && !e.noHighlight
);
/**
 * Token → the chart types it highlights in as a bare keyword, or `'all'`
 * (#1734). A token listed in several entries takes the union; one `'all'`
 * entry makes it global. Colon-key entries are not bare keywords, so they do
 * not widen it: `mobile` is a wireframe keyword and a `qr` field name. Read by
 * the editor's keyword specializer.
 */
export const REGISTRY_TOKEN_CHART_TYPES: ReadonlyMap<
  string,
  ReadonlySet<string> | 'all'
> = (() => {
  const out = new Map<string, Set<string> | 'all'>();
  for (const e of DIRECTIVES_REGISTRY) {
    if (e.colonKey) continue;
    const prev = out.get(e.token);
    if (prev === 'all') continue;
    if (e.chartTypes === 'all') {
      out.set(e.token, 'all');
      continue;
    }
    const set = prev ?? new Set<string>();
    for (const t of e.chartTypes) set.add(t);
    out.set(e.token, set);
  }
  return out;
})();

/** Colon `key: value` tokens that highlight as propertyName (→ ATTRIBUTE_KEYS). */
export const REGISTRY_COLON_KEY_TOKENS = tokensWhere((e) => !!e.colonKey);
/** Parser-accepted tokens deliberately excluded from every highlight set. */
export const REGISTRY_NON_HIGHLIGHT_TOKENS = tokensWhere(
  (e) => !!e.noHighlight
);
