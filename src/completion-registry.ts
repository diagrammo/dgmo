/**
 * Static completion registries — the LIGHT completion surface
 * (`@diagrammo/dgmo/completion`).
 *
 * Pure data: chart-type directive registries, structural keywords, entity-type
 * vocabularies, the reference-grammar descriptor, closed value enums, pipe /
 * same-line metadata keys, and the derived metadata key set.
 *
 * Split out of `./completion` (which additionally owns the symbol *extractors*)
 * so editor front-ends can import the registries without dragging the chart
 * parsers — notably `body/parser`, whose figure-asset catalog is ~290 KB — onto
 * their startup path. Same rationale and rule as `./chart-meta`: only symbols
 * whose transitive imports are parser-constant-only live here.
 *
 * Closed enum sets (`ALL_MARKERS`, wireframe `STATE_KEYWORDS` /
 * `GROUP_ONLY_METADATA`) are imported from their owning parsers — never
 * hand-copied — so completion can't drift from the grammar (one-oracle rule).
 */

import { ALL_CHART_TYPES } from './utils/parsing';
import { ALL_MARKERS } from './raci/variants';
import {
  STATE_KEYWORDS as WIREFRAME_STATE_KEYWORDS,
  GROUP_ONLY_METADATA as WIREFRAME_GROUP_ONLY_METADATA,
} from './wireframe/keywords';
// Read chart-type descriptions directly from the source-of-truth data
// module instead of via dgmo-router.ts — chart-types.ts is a leaf module
// with zero imports, so this entry stays cycle-free and renderer-free.
import { chartTypes } from './chart-types';
import { withoutInternalChartTypes } from './utils/offered-types';
import { BUILT_IN_PALETTE_IDS } from './palettes/built-in-ids';
import { GLYPH_SETS, type GlyphSet } from './glyphs/registry';
import {
  COMPARISON_MARK_SET_NAMES,
  COMPARISON_PRESETS,
  COMPARISON_PRESET_IDS,
} from './comparison/scales';

// ============================================================
// Whiteboard shape sets (#1845)
// ============================================================

export type { GlyphSet };
export type { SourceEdit } from './whiteboard/shape-set-edit';
/**
 * The edits that turn a glyph set's `shapes` line on or off. Every editor
 * path that writes the line uses it: accepting a glyph from completion, the
 * `shape-set` quick fix (`DgmoFix`), and the Shape sets picker.
 */
export { shapeSetEdits } from './whiteboard/shape-set-edit';

/**
 * Every bundled glyph set, in picker order: its `shapes` id, display name
 * and glyph keywords. Completion offers every set's glyphs on a whiteboard
 * line, labelled `<label> shapes` (`router — Network shapes`), whether the
 * set is on or not; accepting one from a set that is off also applies
 * `shapeSetEdits(doc, set.id, true)`.
 */
export const SHAPE_SETS: readonly GlyphSet[] = GLYPH_SETS;

// ============================================================
// Completion registry
// ============================================================

/** Specification for a single directive: description + optional enumerated values. */
export interface DirectiveValueSpec {
  description: string;
  values?: string[];
  /**
   * Offer this directive only once the word typed so far starts with this
   * prefix — for a directive almost nobody needs, which must not crowd every
   * empty line's list. Absent: offered on any line, as before.
   */
  minPrefix?: string;
}

/** Specification for a chart type's directives. */
export interface DirectiveSpec {
  directives: Record<string, DirectiveValueSpec>;
}

// Global directives applied to every chart type
// `palette` is every chart type's: it is lifted out before any parser reads it
// (`palettes/directive.ts`, #1035). A diagram carrying one is the exceptional
// case, so it is offered only after `pal` is typed. `theme` is retired.
const GLOBAL_DIRECTIVES: Record<string, DirectiveValueSpec> = {
  palette: {
    description:
      'Draw this diagram in a built-in palette, optionally pinned to light or dark',
    values: [...BUILT_IN_PALETTE_IDS].sort(),
    minPrefix: 'pal',
  },
  'no-title': {
    description: 'Hide the diagram title',
  },
  'legend-inline': {
    description: 'Title left, legend right on one row (§1.9)',
  },
};

const FRAME_ALIGN_VALUES = ['left', 'center', 'right'];

// Chart frame (#1827): the furniture around a published chart, drawn by
// every chart type, so `withGlobals` gives it to each.
const FRAME_DIRECTIVES: Record<string, DirectiveValueSpec> = {
  subtitle: { description: 'A deck line under the title' },
  footnote: {
    description:
      'Notes under the chart: text on the line, or a markdown body indented below',
  },
  align: {
    description:
      'Put the title, subtitle, legend and footer left, center or right',
    values: FRAME_ALIGN_VALUES,
  },
  'title-align': {
    description: 'Put the title left, center or right',
    values: FRAME_ALIGN_VALUES,
  },
  'subtitle-align': {
    description: 'Put the subtitle left, center or right',
    values: FRAME_ALIGN_VALUES,
  },
  'legend-align': {
    description: 'Put the legend left, center or right',
    values: FRAME_ALIGN_VALUES,
  },
  'footer-align': {
    description: 'Put the footnote left, center or right',
    values: FRAME_ALIGN_VALUES,
  },
  'legend-box': { description: 'Draw a thin box round the exported legend' },
  'legend-pill': {
    description: 'Draw a faint pill behind the exported legend',
  },
};

function withGlobals(
  directives: Record<string, DirectiveValueSpec> = {},
  { frame = true }: { frame?: boolean } = {}
): DirectiveSpec {
  return {
    directives: {
      ...GLOBAL_DIRECTIVES,
      ...(frame ? FRAME_DIRECTIVES : {}),
      ...directives,
    },
  };
}

// Universal date directives (§ BL-121) — offered by every date-bearing chart
// type (gantt, pert, countdown, timeline, event-line). Spread into each below.
const DATE_DIRECTIVES: Record<string, DirectiveValueSpec> = {
  year: {
    description:
      'Base year for bare month-day dates (e.g. `year 2026`); makes the diagram reproducible',
  },
  'date-order': {
    description:
      'How numeric slash/dash dates read: mdy (US, default) or dmy (day-first)',
    values: ['mdy', 'dmy'],
  },
  'no-current-year': {
    description:
      'Treat a fully-bare date (no year anywhere) as an error instead of assuming the current year',
  },
};

// Chart directives that several chart types share with the same wording.
// Declared once here so a wording change is one edit; each chart type
// below names the ones it takes (#2515).
const SHARED_DIRECTIVES = {
  activeTag: { description: 'Active tag group name' },
  band: { description: 'Shaded value range (band 40..60 Normal range)' },
  directionLr: { description: 'Switch to left-to-right layout' },
  directionLrDefault: { description: 'Left-to-right layout (the default)' },
  directionTb: { description: 'Switch to top-to-bottom layout' },
  directionTbDefault: { description: 'Top-to-bottom layout (the default)' },
  facetFreeY: {
    description: 'With facet: give each panel its own value range',
  },
  format: {
    description:
      'Number format: currency USD, percent 1, compact, or a quoted pattern',
  },
  hide: { description: 'Hide tag:value pairs' },
  locale: { description: 'Separators and currency style (locale de-DE)' },
  marker: {
    description:
      'Dashed line at a value (marker 50 Target); indented under a row, at its category',
  },
  mean: {
    description: 'Dashed line at the mean of each series, labelled',
  },
  median: {
    description: 'Dotted line at the median of each series, labelled',
  },
  noLegend: { description: 'Hide the legend' },
  noName: { description: 'Hide name from segment labels' },
  noNotes: { description: 'Hide every note' },
  noPercent: { description: 'Hide percent from segment labels' },
  noTagLegend: { description: 'Hide the tag legend' },
  noValue: { description: 'Hide value from segment labels' },
  note: {
    description:
      'Indented under a row: write beside that datum (note Frankfurt opens; several series: note APAC …)',
  },
  sprintLength: { description: 'Sprint duration (e.g. 2w)' },
  sprintNumber: { description: 'Starting sprint number' },
  sprintStart: { description: 'Sprint start date (YYYY-MM-DD)' },
  trend: {
    description:
      'Least-squares trend line per series, labelled with its slope per step',
  },
  unit: { description: 'What the numbers count (unit ms)' },
  unitMoney: { description: 'What the numbers count (unit $k)' },
  unitSuffix: { description: 'Text after every value (unit ms)' },
  xAxis: { description: 'X-axis title (x-axis Region)' },
  xAxisLine: {
    description: 'X-axis line: title, range, log (x-axis Crew 1..1000 log)',
  },
  yAxis: {
    description: 'Y-axis line: title, range, log (y-axis Revenue 0..)',
  },
} satisfies Record<string, DirectiveValueSpec>;

/** Chart-type → directive specifications. Every chart type has at least no-title + legend-inline. */
export const COMPLETION_REGISTRY = new Map<string, DirectiveSpec>([
  // ── Data charts ──────────────────────────────────────────
  [
    'bar',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-legend': SHARED_DIRECTIVES.noLegend,
      stack: {
        description:
          'Multi-series block header → stacked bars; `stack 100%` draws shares; `stack diverging` centres them on 0',
        values: ['100%', 'diverging'],
      },
      group: {
        description:
          'Multi-series block header → clustered (side-by-side) bars',
      },
      mirror: {
        description:
          'Two-series block header → butterfly bars back to back: the first series left, the second right',
      },
      'x-axis': SHARED_DIRECTIVES.xAxis,
      'y-axis': SHARED_DIRECTIVES.yAxis,
      'orientation-horizontal': { description: 'Switch to horizontal bars' },
      'orientation-vertical': {
        description: 'Keep vertical bars; many names thin instead of flipping',
      },
      sort: {
        description:
          'Order bars by value: sort (largest first), sort asc, or sort <series>',
      },
      lollipop: {
        description: 'Draw each bar as a thin stem with a dot at its value',
      },
      facet: {
        description:
          'Small multiples: one panel per series on a shared value axis; facet 3 sets panels per row',
      },
      'facet-free-y': SHARED_DIRECTIVES.facetFreeY,
      widths: {
        description:
          "Marimekko: each row's first number is its column width (42% or a size); needs a stack block",
      },
      'no-value': { description: 'Hide value labels atop each bar' },
      marker: SHARED_DIRECTIVES.marker,
      band: SHARED_DIRECTIVES.band,
      note: SHARED_DIRECTIVES.note,
      mean: SHARED_DIRECTIVES.mean,
      median: SHARED_DIRECTIVES.median,
      target: {
        description:
          'Line at a goal; bars that reach it stay lit (target 100, target 5 below, target 100 green)',
      },
      pareto: {
        description:
          'Sort largest first and add a cumulative-percent line on a right 0–100% axis',
      },
      trend: SHARED_DIRECTIVES.trend,
      'no-notes': SHARED_DIRECTIVES.noNotes,
      color: { description: 'Bar color override' },
      highlight: {
        description:
          'Indented under a bar row or a stack/group series name: keep it and recede the rest',
      },
    }),
  ],
  [
    'line',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-legend': SHARED_DIRECTIVES.noLegend,
      series: { description: 'Series name(s)' },
      stack: {
        description:
          'Multi-series block header → stacked areas; `stack 100%` draws shares of each total',
        values: ['100%'],
      },
      fill: { description: 'Fill under the line (area chart)' },
      facet: {
        description:
          'Small multiples: one panel per series, the others in grey behind it',
      },
      'facet-free-y': SHARED_DIRECTIVES.facetFreeY,
      'no-context': {
        description: 'With facet: draw no grey lines for the other series',
      },
      'fill-between': {
        description:
          'Shade between two series, two colours by which leads (fill-between Actual Plan green red)',
      },
      step: { description: 'Hold each value until the next point' },
      'step-before': {
        description: 'Steps that reach each value at its own point',
      },
      'join-gaps': {
        description:
          'On a time axis, keep the line joined across long gaps (no break)',
      },
      'x-axis': SHARED_DIRECTIVES.xAxis,
      'y-axis': SHARED_DIRECTIVES.yAxis,
      'y-right-axis': {
        description: 'Right y-axis line (dual-axis; group series beneath it)',
      },
      'no-value': { description: 'Hide value labels at each point' },
      marker: SHARED_DIRECTIVES.marker,
      note: SHARED_DIRECTIVES.note,
      projected: {
        description:
          'Indented under a row: every series is dotted after it (projected Estimate)',
      },
      mean: SHARED_DIRECTIVES.mean,
      median: SHARED_DIRECTIVES.median,
      target: {
        description:
          'Line at a goal; points that reach it are filled (target 100, target 5 below, target 100 green)',
      },
      'moving-average': {
        description:
          'Trailing N-point average per series, drawn over a thinner raw line (moving-average 3)',
      },
      values: {
        description:
          "Print every point's value, not only each series' high, low and latest",
      },
      'no-extremes': {
        description: 'Hide the high and low marked on each series by default',
      },
      'no-auto-y': {
        description: 'Anchor the y-axis at 0 instead of fitting it to the data',
      },
      trend: SHARED_DIRECTIVES.trend,
      'no-notes': SHARED_DIRECTIVES.noNotes,
      band: {
        description:
          'Shaded value range (band 40..60 Normal range), or between two series (band Forecast Low High)',
      },
      highlight: {
        description:
          'Indented under a series name in the series block: keep it and recede the rest',
      },
    }),
  ],
  [
    'pie',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      hole: {
        description:
          'Doughnut ring (optional ratio 0–0.9); shows the total in center',
      },
      waffle: {
        description: 'Draw the rows as a 10×10 grid, one cell per percent',
      },
      'no-center-total': {
        description: 'Hide the center total on a doughnut/hole pie',
      },
      sort: {
        description: 'Order slices by value: sort (largest first) or sort asc',
      },
      'other-below': {
        description: 'Merge slices under N% into one "Other" (other-below 5%)',
      },
      'no-name': SHARED_DIRECTIVES.noName,
      'no-value': SHARED_DIRECTIVES.noValue,
      'no-percent': SHARED_DIRECTIVES.noPercent,
      highlight: {
        description: 'Indented under a slice row: keep it and recede the rest',
      },
    }),
  ],
  [
    'polar-area',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-name': SHARED_DIRECTIVES.noName,
      'no-value': SHARED_DIRECTIVES.noValue,
      'no-percent': SHARED_DIRECTIVES.noPercent,
    }),
  ],
  [
    'radar',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'no-value': { description: 'Hide value labels at each vertex' },
    }),
  ],

  // ── Extended charts ──────────────────────────────────────
  [
    'scatter',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'no-name': { description: 'Hide point labels' },
      'x-axis': SHARED_DIRECTIVES.xAxisLine,
      'y-axis': SHARED_DIRECTIVES.yAxis,
      'size-label': { description: 'Size axis label' },
      connect: {
        description: 'Join the points in row order, with an arrow at the end',
      },
      highlight: {
        description:
          'Indented under a point or a [Group] header: keep it and recede the rest',
      },
      marker: {
        description:
          'Dashed line at a y value, or an x value with marker x (marker 50 Target)',
      },
      trend: {
        description:
          'Least-squares trend line per category, labelled with its R²',
      },
      band: {
        description:
          'Shaded y range, or x range with band x (band 40..60 Normal range)',
      },
      note: {
        description:
          'Indented under a point: ring it and write beside it (note Port opens)',
      },
      'no-notes': SHARED_DIRECTIVES.noNotes,
    }),
  ],
  [
    'histogram',
    withGlobals({
      format: {
        description:
          'Number format for the values on the x axis: currency USD, percent 1, compact',
      },
      unit: SHARED_DIRECTIVES.unitSuffix,
      locale: SHARED_DIRECTIVES.locale,
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'x-axis': {
        description:
          'X-axis line: title and range; values outside the range are not counted (x-axis Minutes 0..60)',
      },
      'y-axis': {
        description: 'Y-axis line: title, range, log (y-axis Orders)',
      },
      'bin-width': {
        description:
          'Exact bin width; edges fall on its multiples (bin-width 5)',
      },
      bins: {
        description: 'About N bins with round edges (bins 10)',
      },
      'bin-start': {
        description: 'Where the first bin starts (bin-start 0)',
      },
      percent: {
        description: "Y is each group's share of its values, not the count",
      },
      mean: {
        description: 'Vertical dashed line at the mean, one per group',
      },
      median: {
        description: 'Vertical dotted line at the median, one per group',
      },
    }),
  ],
  [
    'heatmap',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      columns: { description: 'Column labels (required)' },
      'no-value': { description: 'Hide cell value text' },
      scale: {
        description:
          'Two hues meeting at a neutral midpoint (scale diverging 0)',
        values: ['diverging'],
      },
    }),
  ],
  [
    'sankey',
    // Spec §1.11 (decision #49): the emphasis family. `highlight` lights the
    // named node's whole upstream+downstream flow closure and recedes the rest;
    // `dim` recedes exactly the named nodes. Mutually exclusive, last-one-wins.
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-value': { description: 'Hide the value beside each node name' },
      period: {
        description:
          'Alluvial mode: name the columns, then one path row each (period Q1 Q2 Q3)',
      },
      highlight: {
        description:
          'Light the named flow and recede everything else (highlight Barrel Aging)',
      },
      dim: {
        description:
          'Recede the named nodes and their flows, leaving the rest untouched (dim Spoilage)',
      },
    }),
  ],
  [
    'boxplot',
    withGlobals({
      format: {
        description:
          'Number format for the values: currency USD, percent 1, compact',
      },
      unit: SHARED_DIRECTIVES.unitSuffix,
      locale: SHARED_DIRECTIVES.locale,
      'x-axis': { description: 'Title for the groups (x-axis Team)' },
      'y-axis': {
        description: 'Value axis: title, range, log (y-axis Days 0..30)',
      },
      points: {
        description: 'Every value as a dot beside its box',
      },
      mean: { description: 'A hollow diamond at each group’s mean' },
      'orientation-horizontal': {
        description: 'Groups down the left, values across',
      },
    }),
  ],
  [
    'funnel',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-name': { description: 'Hide left-side stage names' },
      'no-value': { description: 'Hide in-band values' },
      'no-percent': { description: 'Hide right-side conversion percentages' },
    }),
  ],
  [
    'function',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'x-axis': SHARED_DIRECTIVES.xAxisLine,
      'y-axis': SHARED_DIRECTIVES.yAxis,
      fill: {
        description: 'Shade the area below each curve (translucent tint)',
      },
    }),
  ],

  // ── Visualizations ───────────────────────────────────────
  [
    'slope',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      'y-axis': { description: 'Vertical range and scale (y-axis 0..100 log)' },
      highlight: {
        description: 'Indented under a series row: keep it and recede the rest',
      },
      marker: {
        description: 'Dashed line at a value (marker 50 Target)',
      },
      band: SHARED_DIRECTIVES.band,
      note: {
        description:
          'Indented under a series row: ring it at a period (note 2025 Overtakes Go)',
      },
      'no-notes': SHARED_DIRECTIVES.noNotes,
      rank: {
        description:
          'Values are positions (1 = first): a bump chart with one row per position',
      },
    }),
  ],
  [
    'wordcloud',
    withGlobals({
      rotate: {
        description: 'Word rotation',
        values: ['none', 'mixed', 'angled'],
      },
      max: { description: 'Maximum word count' },
      'word-size': {
        description: 'Smallest and largest word, in px (word-size 14 80)',
      },
      'color-by': {
        description:
          'Word colours: word (default, next palette colour) | none (one hue)',
        values: ['word', 'none'],
      },
      heat: {
        description:
          'Colour words along a ramp by weight (`heat <Label> [low] [high]`)',
      },
    }),
  ],
  [
    'arc',
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      order: {
        description: 'Node ordering',
        values: ['appearance', 'name', 'group', 'degree'],
      },
      layout: {
        description: 'Arcs on a line, or chord ribbons on a ring',
        values: ['arc', 'chord'],
      },
    }),
  ],
  [
    'timeline',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      ...DATE_DIRECTIVES,
      'now-marker': {
        description:
          'Mark a moment: now-marker now | <date> | <time> [caption] [color] (red by default)',
      },
      'lane-by': {
        description: 'One lane per value of a tag group: lane-by <TagGroup>',
      },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'event-line',
    withGlobals({
      ...DATE_DIRECTIVES,
      'no-scale': { description: 'Space events evenly instead of by date' },
      'direction-lr': {
        description: 'Horizontal spine (the only mode; accepted no-op)',
      },
      side: {
        description: 'Card placement: side above | below (default alternate)',
      },
      'no-box': {
        description: 'Card-less label/rule/description style (slides)',
      },
      'no-legend': SHARED_DIRECTIVES.noTagLegend,
      'now-marker': {
        description:
          'Mark a moment: now-marker now | <date> | <time> [caption] [color] (red by default)',
      },
      TBD: {
        description:
          'Date prefix for a not-yet-scheduled future event (e.g. "TBD Console Port")',
      },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'venn',
    withGlobals({
      proportional: {
        description:
          'Circle and overlap areas follow each line’s size: value (size: 40)',
      },
    }),
  ],
  [
    'body',
    withGlobals({
      muscle: { description: 'Muscle form (default)' },
      skin: { description: 'Skin silhouette form' },
      male: { description: 'Male figure (default)' },
      female: { description: 'Female figure' },
      front: { description: 'Front view (default)' },
      back: { description: 'Back view (naming front and back draws both)' },
      'no-legend': SHARED_DIRECTIVES.noTagLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'quadrant',
    withGlobals({
      'x-labels': { description: 'X-axis end labels (x-labels Low, High)' },
      'y-labels': { description: 'Y-axis end labels (y-labels Low, High)' },
    }),
  ],

  // ── Diagrams ─────────────────────────────────────────────
  [
    'sequence',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      activations: {
        description: 'Show activation bars',
        values: ['on', 'off'],
      },
      autonumber: { description: 'Number messages in source order' },
      'active-tag': SHARED_DIRECTIVES.activeTag,
      'no-notes': SHARED_DIRECTIVES.noNotes,
      'no-note-tint': {
        description: 'Draw notes neutral instead of yellow',
      },
      'collapse-notes': { description: 'Start every note collapsed' },
    }),
  ],
  [
    'flowchart',
    // Spec §5 §5.6: direction-lr, fill family, no-notes. The phantom
    // `orientation-vertical` (never implemented) was deleted in decision #48.
    withGlobals({
      'direction-lr': SHARED_DIRECTIVES.directionLr,
      'direction-tb': SHARED_DIRECTIVES.directionTbDefault,
      'no-notes': { description: 'Suppress all node note boxes' },
    }),
  ],
  [
    'class',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
    }),
  ],
  [
    'er',
    // Spec §9 §9.5: notation (labels only; crow's-foot is the default), active-tag.
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      notation: {
        description:
          "Cardinalities as text labels instead of crow's-foot markers",
        values: ['labels'],
      },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'org',
    // Spec §7 §7.5: direction-tb, sub-node-label, show-sub-node-count,
    // hide, active-tag, focus. fill family via FILL_FAMILY_CAPABLE.
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'direction-tb': SHARED_DIRECTIVES.directionTbDefault,
      'direction-lr': SHARED_DIRECTIVES.directionLr,
      'sub-node-label': { description: 'Label for sub-nodes' },
      'show-sub-node-count': { description: 'Show sub-node counts' },
      hide: SHARED_DIRECTIVES.hide,
      'active-tag': SHARED_DIRECTIVES.activeTag,
      focus: {
        description: 'Re-root to a person or team subtree (focus Name)',
      },
    }),
  ],
  [
    'family',
    // Spec §32: sex-as-color + tag legend; active-tag. Fill family via
    // FILL_FAMILY_CAPABLE.
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
      highlight: {
        description:
          'Dim everyone outside a person’s bloodline (highlight Name)',
      },
      generations: {
        description: 'Show Roman-numeral generation labels in a left gutter',
      },
      'no-daggers': {
        description: 'Hide the deceased dagger (†) marker',
      },
    }),
  ],
  [
    'kanban',
    // Spec §11 §11.4: hide, active-tag, lane-by.
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      hide: SHARED_DIRECTIVES.hide,
      'lane-by': {
        description: 'One lane per value of a tag group: lane-by <TagGroup>',
      },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'comparison',
    withGlobals({
      scale: {
        description:
          'The default scale for every row: a built-in scale or a `tag … marks` group',
        values: [...COMPARISON_PRESET_IDS],
      },
      'direction-lr': SHARED_DIRECTIVES.directionLrDefault,
      'direction-tb': {
        description: 'Options down the side, criteria across the top',
      },
      'active-tag': SHARED_DIRECTIVES.activeTag,
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'no-auto-color': {
        description:
          'Draw marks in the text colour: no preset or `colored` ramp (colours written on values still draw)',
      },
    }),
  ],
  [
    'swot',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
      'x-labels': {
        description: 'Column labels (default: Helpful, Harmful)',
      },
      'y-labels': {
        description: 'Row labels (default: Internal, External)',
      },
      'no-axes': {
        description: 'Hide the axis labels; wins over x-labels and y-labels',
      },
      'no-tint-items': {
        description: "Don't tint a tagged item's row in its tag colour",
      },
    }),
  ],
  [
    'pestle',
    withGlobals({
      view: {
        description: 'Which picture to draw',
        values: ['grid', 'matrix', 'radar', 'swot', 'ranked'],
      },
    }),
  ],
  [
    'ownership',
    // #1873: tag groups (jurisdiction first) + the fill family via
    // FILL_FAMILY_CAPABLE.
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'calendar',
    // §41.7 (#1877). The fill family via FILL_FAMILY_CAPABLE.
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      locale: SHARED_DIRECTIVES.locale,
      'no-legend': { description: 'Hide the legend above the grid' },
      'now-marker': {
        description:
          'Mark a moment: now-marker now | <date> | <time> [caption] [color] (red by default)',
      },
      'active-tag': {
        description: 'The legend pill open first: a group name, or none',
      },
      year: {
        description:
          'Draw this whole year; also the year of bare MM-DD dates (e.g. `year 2026`)',
      },
      unit: {
        description: 'What a bare number counts, singular (e.g. `unit commit`)',
      },
      from: {
        description:
          'The span: `from <date>` for one year, or `from <date> -> <date>`',
      },
      'date-order': DATE_DIRECTIVES['date-order']!,
      'week-start': {
        description: 'The first weekday (default sunday)',
        values: ['sunday', 'monday'],
      },
      layout: {
        description:
          'How the days are arranged (default month with events, else weeks)',
        values: ['weeks', 'months', 'month'],
      },
      'orientation-horizontal': {
        description: 'Months as rows in `layout months`',
      },
      'months-per-row': {
        description: 'Months per row in `layout month` (1–6)',
      },
      empty: {
        description:
          'The legend label for a blank tag day (default Not logged)',
      },
      heat: {
        description:
          'A number group: `heat Name [as a] [low] [high]`, with indented `unit` and `max`',
      },
      max: {
        description:
          'Pin the top shade of the bare numbers at this value instead of the quartiles',
      },
      'no-summary': {
        description: 'Hide the summary line under the title',
      },
      'no-notes': { description: 'Hide the note marks on events' },
    }),
  ],
  [
    'waterfall',
    withGlobals({
      direction: {
        description:
          'A cost bridge: `direction down` makes a rise red and a fall green',
        values: ['down'],
      },
      'no-connectors': {
        description: 'Drop the dashed running-total connectors',
      },
      'no-value': { description: 'Hide the value labels on the bars' },
      'orientation-horizontal': {
        description: 'Steps down the left, values across',
      },
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unitMoney,
      locale: SHARED_DIRECTIVES.locale,
    }),
  ],
  [
    'dot',
    withGlobals({
      series: {
        description:
          'Name the value columns (series 2020, 2025); two draw a dumbbell',
      },
      sort: {
        description: 'Order the rows: gap, a series name, or name (A–Z)',
        values: ['gap', 'name'],
      },
      gap: {
        description: 'Print last − first at each row end (two or more series)',
      },
      connector: {
        description:
          'Colour connectors by rise and fall: connector change [lower-better]',
        values: ['change', 'change lower-better'],
      },
      'x-axis': { description: 'Value range and scale (x-axis 40..100 log)' },
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unitMoney,
      locale: SHARED_DIRECTIVES.locale,
    }),
  ],
  // RACI / RASCI / DACI — one chart type (`raci`); the variant (RACI, RASCI,
  // or DACI) is inferred from the markers used (D → DACI, S → RASCI).
  [
    'raci',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      roles: {
        description:
          'Declare role column order (inline `roles A, B, C` or indented block with per-role pipe metadata)',
      },
      // No `active-tag`: raci has no tag groups at all (#251).
    }),
  ],
  [
    'c4',
    // Spec §8 §8.7: direction booleans, active-tag, level (#2328).
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'direction-tb': SHARED_DIRECTIVES.directionTbDefault,
      'direction-lr': SHARED_DIRECTIVES.directionLr,
      'active-tag': SHARED_DIRECTIVES.activeTag,
      level: {
        description:
          'Level a static render draws: context, containers of <System>, components of <Container>, deployment',
      },
    }),
  ],
  [
    'state',
    // Spec §6 §6.6: direction booleans, fill family, no-notes, active-tag
    // (decision #48 — state gained the standard tag system).
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'direction-tb': SHARED_DIRECTIVES.directionTb,
      'direction-lr': SHARED_DIRECTIVES.directionLrDefault,
      'no-notes': { description: 'Suppress all state note boxes' },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'sitemap',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'direction-tb': { description: 'Top-down page tree (the default)' },
      'direction-lr': { description: 'Lay the page tree on its side' },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'infra',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'direction-tb': SHARED_DIRECTIVES.directionTb,
      'direction-lr': SHARED_DIRECTIVES.directionLrDefault,
      animate: { description: 'Enable traffic animation' },
      'default-latency-ms': { description: 'Default latency for all nodes' },
      'default-uptime': { description: 'Default uptime for all nodes' },
      'default-rps': { description: 'Default RPS capacity for all nodes' },
      'slo-availability': { description: 'SLO availability target (0-1)' },
      'slo-p90-latency-ms': { description: 'SLO p90 latency target in ms' },
      'slo-warning-margin': { description: 'SLO warning margin percentage' },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'pert',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      ...DATE_DIRECTIVES,
      'time-unit': {
        description: 'Time unit for activity durations',
        values: ['min', 'h', 'd', 'bd', 'w', 'm', 'q', 'y', 'sprint'],
      },
      confidence: {
        description: 'Confidence factor for M-only durations',
        values: ['high', 'medium', 'low'],
      },
      // Direction booleans (§1.9).
      'direction-tb': SHARED_DIRECTIVES.directionTb,
      'direction-lr': SHARED_DIRECTIVES.directionLrDefault,
      'node-detail': {
        description: 'Node visual density',
        values: ['compact', 'full'],
      },
      trials: {
        description:
          'Monte Carlo trial count (auto-derived from activity count)',
      },
      seed: { description: 'Monte Carlo PRNG seed (auto-derived from title)' },
      'scrubber-trials': {
        description: 'Fast-MC trials for the duration scrubber (default 300)',
      },
      'start-date': { description: 'Project start date (YYYY-MM-DD or now)' },
      'end-date': { description: 'Project end date (YYYY-MM-DD)' },
      'sprint-length': SHARED_DIRECTIVES.sprintLength,
      'sprint-number': SHARED_DIRECTIVES.sprintNumber,
      'sprint-start': SHARED_DIRECTIVES.sprintStart,
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'gantt',
    // Spec §13 §12.2 Options.
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      ...DATE_DIRECTIVES,
      // Decision #48. The bare `start` spelling was removed (#3430): the gantt
      // parser warns and names `start-date`.
      'start-date': { description: 'Project start date (ISO, 7/4, or Jul 4)' },
      'now-marker': {
        description:
          'Mark a moment: now-marker now | <date> | <time> [caption] [color] (red by default)',
      },
      'lane-by': {
        description: 'One lane per value of a tag group: lane-by <TagGroup>',
      },
      'critical-path': { description: 'Show critical path' },
      'no-dependencies': { description: 'Hide dependency arrows' },
      'sprint-length': SHARED_DIRECTIVES.sprintLength,
      'sprint-number': SHARED_DIRECTIVES.sprintNumber,
      'sprint-start': SHARED_DIRECTIVES.sprintStart,
      'active-tag': SHARED_DIRECTIVES.activeTag,
      // Dependency arrows are on by default; only `no-dependencies` is offered.
      // The bare `dependencies` stays a parser no-op (it names the boolean that
      // `no-dependencies` negates), so it is not completed.
    }),
  ],
  [
    'boxes-and-lines',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      // Direction booleans (§1.9).
      // Indented inside a `[Group]` it sets that group's axis only (#2001).
      'direction-tb': {
        description: 'Top-to-bottom layout (inside a group: that group only)',
      },
      'direction-lr': {
        description:
          'Left-to-right layout, the default (inside a group: that group only)',
      },
      'same-rank': { description: 'Put boxes on one rank: same-rank A, B' },
      order: { description: 'Order boxes that share a rank: order A, B' },
      'active-tag': SHARED_DIRECTIVES.activeTag,
      hide: SHARED_DIRECTIVES.hide,
      heat: {
        description:
          'Label for the value→colour ramp, with an optional trailing [low] [high] color pair (pairs with the `heat:` key)',
      },
      // Values render by default (decision #48).
      'no-value': { description: 'Hide the per-box numeric value labels' },
    }),
  ],
  [
    'swimlane',
    withGlobals({
      // Direction booleans (§1.9).
      'direction-tb': { description: 'Switch to vertical column lanes' },
      'direction-lr': { description: 'Horizontal band lanes (the default)' },
      lane: { description: 'Declare a lane (row) with an optional color' },
      pool: {
        description:
          'Declare a pool (BPMN participant); indent its lanes under it — no lanes = an outside party',
      },
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'version-control',
    withGlobals({
      // Direction booleans (§1.9).
      'direction-tb': {
        description: 'Column lanes, newest down (the git-log view)',
      },
      'direction-lr': {
        description: 'Horizontal lanes, newest right (the default)',
      },
      merge: { description: 'Merge a branch into the active branch' },
      'cherry-pick': { description: 'Copy a commit onto the active branch' },
      rebase: { description: 'Replay a branch onto another (rebase X onto Y)' },
      reset: { description: 'Move a branch pointer back (reset X to commit)' },
      revert: { description: 'Add an inverse commit undoing a commit' },
      ref: {
        description:
          'Pointer at a commit (ref origin/main at commit) — remotes / HEAD',
      },
      note: { description: 'Numbered step annotation on the current commit' },
      'no-labels': { description: 'Hide commit messages' },
      'no-lanes': { description: 'Hide branch lanes' },
      'no-head': { description: 'Hide the HEAD marker' },
    }),
  ],
  [
    'mindmap',
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
      radial: {
        description:
          'Radial layout: the root at the centre, branches around it',
      },
    }),
  ],
  [
    'wireframe',
    // No `active-tag`: a wireframe has no tag groups, and the parser now
    // refuses both it and `tag` blocks (#251).
    withGlobals({
      mobile: { description: 'Use mobile (narrow vertical) layout' },
    }),
  ],
  [
    'tech-radar',
    // Spec §20 documents one directive: `no-blip-legend` (the listing is
    // default-on everywhere per decision #48). `rings` is a structural block keyword;
    // ring/trend are blip metadata that live in PIPE_METADATA; the quadrant
    // positions lead a header line, as on a quadrant chart (#3474).
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'no-blip-legend': {
        description: 'Hide the four-column blip listing beside the radar',
      },
    }),
  ],
  [
    'cycle',
    withGlobals({
      counterclockwise: {
        description: 'Run the cycle counterclockwise (default: clockwise)',
      },
      'circle-nodes': {
        description: 'Render nodes as circles instead of rectangles',
      },
      center: { description: 'Text in the middle of the ring (center PDCA)' },
      autonumber: { description: 'Number the steps in source order' },
      'no-legend': SHARED_DIRECTIVES.noTagLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'journey-map',
    // Spec §22 directives: `active-tag`. `persona` is a
    // structural keyword (like `tag` / `roles`), not a directive.
    // the fill family is added via FILL_FAMILY_CAPABLE below.
    withGlobals({
      'no-legend': SHARED_DIRECTIVES.noLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'pyramid',
    // Spec §23.5 documents `inverted`; the fill family is added via
    // FILL_FAMILY_CAPABLE below (working but not yet in spec §23.5).
    // `color`/`description` are layer pipe-metadata, not directives.
    withGlobals({
      inverted: { description: 'Flip apex to the bottom (funnel orientation)' },
    }),
  ],
  [
    'ring',
    // Per spec §24.5 the only chart-specific directive family is `fill-*`,
    // applied via FILL_FAMILY_CAPABLE below. `color`/`description` are
    // layer pipe-metadata, not directives — they live in PIPE_METADATA.
    withGlobals({}),
  ],
  [
    'treemap',
    // Hierarchy sized by a bare trailing number; color modes + opt-outs.
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      heat: {
        description:
          'Name the color-by-value ramp (`heat <Label> [low] [high]`); pairs with the per-node `heat:` key',
      },
      depth: {
        description:
          'Render N levels; deeper subtrees collapse to a drillable block',
      },
      // Decision #48: source-level pre-selection of the resting color
      // dimension (tag group name, heat label, or `none` = branch mode).
      'active-tag': {
        description:
          'Resting color dimension: a tag group name, the heat label, or none (branch)',
      },
      // Canonical since decision #48; plural `no-values` parses as a legacy
      // alias but is no longer offered.
      'no-value': { description: 'Hide value labels' },
      'no-percent': { description: 'Hide percentage labels' },
      'no-headers': { description: 'Hide parent header bars' },
      highlight: {
        description:
          'Keep the named nodes and what they contain; recede the rest (highlight Rum)',
      },
      'no-legend': SHARED_DIRECTIVES.noLegend,
      sunburst: {
        description:
          'Render as a sunburst / hierarchical pie (concentric rings)',
      },
      icicle: {
        description:
          'Render as an icicle: root on the left, one column per depth level',
      },
    }),
  ],
  [
    'block',
    // Author-controlled grid; columns are inferred from placement, so the
    // directives are an explicit `columns` override, `no-legend` and
    // `active-tag`.
    withGlobals({
      columns: {
        description:
          'Grid width (columns); inferred from the widest row if omitted',
      },
      'no-legend': SHARED_DIRECTIVES.noTagLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
    }),
  ],
  [
    'qr',
    // §45.5. The kinds are STRUCTURAL_KEYWORDS; `no-title`, `aspect` and the
    // frame come via globals, the fill family via FILL_FAMILY_CAPABLE.
    withGlobals({
      'direction-tb': SHARED_DIRECTIVES.directionTbDefault,
      'direction-lr': {
        description: 'Code on the left, details on the right',
      },
      'no-details': { description: 'Leave the printed details off the card' },
      'maps-google': { description: 'A place opens in Google Maps' },
      'maps-apple': { description: 'A place opens in Apple Maps' },
      'contact-mecard': {
        description: 'A contact uses MeCard, a smaller code than vCard',
      },
    }),
  ],
  [
    'goal',
    // actual/target value, optional `bands` block (#1973), optional
    // `[Measure]` rows — the bullet chart (#1851). Mode is a bare flag
    // (thermometer/gauge; the progress bar is the default). Fill
    // family/`no-title` come via globals.
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      locale: SHARED_DIRECTIVES.locale,
      thermometer: { description: 'Render as a vertical thermometer' },
      gauge: { description: 'Render as a semicircular gauge dial' },
      actual: { description: 'Current value (key value; no colon)' },
      target: { description: 'Goal value (must be > 0)' },
      bands: {
        description:
          'Zones block: indented "N [Label] [colour]" lines, N or N% of target; a band starts at its edge',
      },
      'no-ribbon': { description: 'Hide the band ribbon and its labels' },
      'no-ribbon-labels': {
        description: 'Keep the band ribbon, hide the names on it',
      },
      'shared-scale': {
        description: 'Bullet chart: put every [Measure] row on one scale',
      },
      note: {
        description: 'Free-text caption block (indented body, simple markdown)',
      },
      'no-percent': { description: 'Hide the % label' },
      'no-value': { description: 'Hide the raw actual value label' },
      // Canonical since decision #48; singular `no-note` parses as a legacy
      // alias but is no longer offered.
      'no-notes': { description: 'Suppress the note block even if present' },
      'no-auto-color': {
        description:
          'Fill with the palette colour, not the band colour (the ribbon still draws)',
      },
    }),
  ],
  [
    'countdown',
    // Live "N until X". One-shot `target` OR a recurring `since <date>` (+ an
    // optional `every <cadence>`), never both. Every calendar field comes from
    // the anchor, so `on`/`at`/`from` are gone (decision #56).
    // `units`/`round`/`fields` shape the display; `since-label` opts into the
    // ordinal eyebrow. All space-separated key value (no colon).
    withGlobals({
      ...DATE_DIRECTIVES,
      target: {
        description:
          'One-shot instant: a date/datetime (ISO, 7/4, or Jul 4) or `now` (key value)',
      },
      every: {
        description:
          'Cadence only — year | month | month by weekday | month by last weekday | week | day | N days|weeks|months. Omit it and yearly is assumed',
        values: [
          'year',
          'month',
          'month by weekday',
          'month by last weekday',
          'week',
          'day',
        ],
      },
      units: {
        description: 'human (default) | days | full | clock | weeks | words',
      },
      round: { description: 'up (default) | down | nearest' },
      fields: { description: 'full-mode segments: subset of d,h,m,s' },
      'no-visual': {
        description: 'Suppress the default-on calendar band (header only)',
      },
      compact: {
        description:
          'One-row shape for notes and embeds: title, count and a mini calendar',
      },
      tz: {
        description:
          'Pin authored times to an IANA zone (e.g. America/New_York) so the count never drifts with the viewer; default viewer-local',
      },
      lang: { description: 'Locale for words/month names (en)' },
      'on-day': { description: 'Text shown on the occurrence day (recurring)' },
      since: {
        description:
          'Recurring anchor — the whole origin instant (2015-06-14, or 2026-01-05T18:00 for a timed one). Every calendar field derives from it',
      },
      'since-label': {
        description:
          'Opt into the ordinal eyebrow: Nth → ordinal word, N → number (e.g. "Nth Anniversary")',
      },
      expired: { description: 'Text shown once a one-shot target passes' },
    }),
  ],
  [
    'clock',
    // Live world-clock board. Each row's anchor is a city (gazetteer), an IANA
    // zone, or a `UTC±HH:MM` offset (+ optional `as` alias).
    // Directives shape the board; all space-separated key value (no colon).
    withGlobals({
      analog: { description: 'Analog dials (default face is digital)' },
      hours: {
        description:
          'Working window: 9-17 | 9am-5pm | 8:30-17:15 (enables status)',
      },
      // Canonical since decision #48; `days` parses as a legacy alias but is
      // no longer offered.
      workweek: {
        description: 'Working days: mon-fri | mon,wed,fri (default mon-fri)',
      },
      'no-sun': {
        description: 'Hide the sundown/sunrise line (on by default)',
      },
      'time-24': {
        description: '24-hour readout (12-hour am/pm is the default)',
      },
      // Canonical direction booleans (§1.9); key+value `direction lr|tb`
      // (and its `columns` value alias) parses as legacy but is no longer
      // offered.
      'direction-lr': {
        description: 'Columns — panels in a horizontal strip (time on top)',
      },
      'direction-tb': {
        description: 'Rows — the default vertical stack',
      },
      'color-by': {
        description:
          'What drives each place color: place (default) | work | daylight | time | none',
        values: ['place', 'work', 'daylight', 'time', 'none'],
      },
    }),
  ],
  [
    'bracket',
    // Tournament bracket. `rounds`/`seed` shape the field; `single-elim` is the
    // default format. `beats`/`vs` are infix match keywords (not directives).
    withGlobals({
      rounds: {
        description:
          'Name the columns (comma-separated, or an indented block with per-round colors)',
      },
      seed: {
        description:
          'Declare a seeded entrant (`seed N Name`) → day-0 skeleton',
      },
      // `accent <color>` is a legacy alias (decision #48) — the title-line
      // trailing color token is the canonical winner-accent slot, so the
      // directive is no longer offered in completion.
      'no-legend': SHARED_DIRECTIVES.noTagLegend,
      'active-tag': SHARED_DIRECTIVES.activeTag,
      'no-round': { description: 'Suppress the round/column labels' },
      'single-elim': { description: 'Single-elimination format (default)' },
      'double-elim': {
        description: 'Double-elimination (reserved — not yet supported)',
      },
      seeded: { description: 'Force seeded mode (full skeleton from day 0)' },
    }),
  ],
  [
    'whiteboard',
    // Canvas-authored free placement: every line is an element; the only
    // directives are the universal set plus `no-notes`, the two that act.
    withGlobals({
      'no-notes': { description: 'Hide every sticky note' },
    }),
  ],
  [
    'map',
    // Geographic map directives (§24B.2/.7). Cosmetics are ON by default — the
    // only switches are bare `no-*` opt-outs, surfaced proactively so a
    // zero-config map still hints at what can be turned off. `poi`/`route` are
    // content keywords, not directives; metadata keys (heat/size/width/label/style)
    // live in the reserved-key registry.
    withGlobals({
      format: SHARED_DIRECTIVES.format,
      unit: SHARED_DIRECTIVES.unit,
      'region-heat': {
        description:
          'Label for the region value→colour ramp, with an optional trailing [low] [high] color pair (pairs with the `heat:` key)',
      },
      scale: {
        description:
          'Region colours split at a midpoint (scale diverging 0), or flat classes: a count (scale binned 5) or thresholds (scale binned 10 50 100)',
        values: ['diverging', 'binned'],
      },
      'poi-size': {
        description:
          'Label for the POI value→marker-size channel (pairs with the `size:` key)',
      },
      'flow-width': {
        description:
          'Label for the edge/leg value→line-thickness channel (pairs with the `width:` key)',
      },
      locale: {
        description:
          'Default country/state for bare place names, e.g. locale US-GA',
      },
      'active-tag': {
        description: 'Which tag group leads when several are present',
      },
      'no-title': { description: 'Suppress the title banner' },
      'no-legend': { description: 'Suppress the legend' },
      'no-coastline': {
        description: 'Turn off coastal water-lines (on by default)',
      },
      'no-relief': {
        description: 'Turn off mountain-range relief shading (on by default)',
      },
      'no-context-labels': {
        description: 'Turn off orientation labels for water + nearby countries',
      },
      'no-region-labels': {
        description: 'Turn off subdivision name labels (on by default)',
      },
      'no-region-heat-value': {
        description:
          'Turn off the heat value shown under each region (on by default)',
      },
      'no-poi-labels': { description: 'Turn off POI labels (on by default)' },
      'no-notes': {
        description: 'Hide every note on POIs, regions and edges',
      },
      'no-colorize': {
        description:
          'Force plain green-land reference dress (regions are auto-coloured by default)',
      },
      'no-cities': {
        description:
          'Turn off the subtle city dots scattered across the basemap (on by default)',
      },
      'no-cluster-pois': {
        description:
          'Always fan out coincident POI markers instead of collapsing them into a count badge',
      },
    }),
  ],

  // ── Live link (internal type) ────────────────────────────
  // The type never appears in the chart-type popup, but a pointer file that is
  // already open still autocompletes its one directive.
  [
    'live-link',
    // A pointer to a published diagram, not a chart: no frame of its own.
    withGlobals(
      {
        url: {
          description:
            'The published diagram this file points at — a Diagrammo link or a bare diagram id',
        },
      },
      { frame: false }
    ),
  ],
]);

// ── Cross-chart-type bare-keyword options: the fill family ──────
// Adds the §1.9 fill-family directives (`fill-tint`/`fill-solid`/
// `fill-outline`) to every chart type whose renderer actually responds to
// them. Chart types where the family is a no-op (map/gantt/infra/tech-radar
// deliberately opt out — their tint encodes data; wordcloud/slope/
// version-control have no tinted shape fill) intentionally don't list them —
// keeps the completion popup honest. `line` honors them only for area
// (`fill`) charts; line/function area fills and sankey ribbons honor
// `fill-solid` but ignore `fill-outline` (the fill is the data surface):
// those list `fill-tint`/`fill-solid` only (FILL_SOLID_ONLY), so the router
// warns on `fill-outline` there (#3452). The types in neither set are §1.9's
// exemption list; the router warns on the whole family there.
const FILL_FAMILY_CAPABLE = new Set([
  'pestle',
  'swot',
  'waterfall',
  'calendar',
  'flowchart',
  'ownership',
  'state',
  'sequence',
  'c4',
  'org',
  'family',
  'kanban',
  'journey-map',
  'mindmap',
  'cycle',
  'pyramid',
  'ring',
  'funnel',
  'boxplot',
  'class',
  'er',
  'sitemap',
  'boxes-and-lines',
  'wireframe',
  'bar',
  'pie',
  'polar-area',
  'radar',
  'scatter',
  'histogram',
  'pert',
  'block',
  'swimlane',
  'treemap',
  'heatmap',
  'venn',
  'timeline',
  'line',
  'event-line',
  'goal',
  'qr',
  'quadrant',
  'arc',
  'bracket',
  'body',
  'clock',
  'countdown',
  'raci',
]);
const FILL_SOLID_ONLY = new Set(['function', 'sankey']);
for (const [type, spec] of COMPLETION_REGISTRY) {
  if (FILL_SOLID_ONLY.has(type)) {
    spec.directives['fill-solid'] = {
      description:
        'Render the area at full intent color instead of the default 25% tint',
    };
    spec.directives['fill-tint'] = {
      description:
        'The default 25% tint fill, spelled explicitly (overrides an earlier fill-solid)',
    };
  }
  if (FILL_FAMILY_CAPABLE.has(type)) {
    spec.directives['fill-solid'] = {
      description:
        'Render shapes with full intent color instead of the default 25% tint',
    };
    spec.directives['fill-outline'] = {
      description:
        'No fill — theme-background shapes with the color carried by the outline',
    };
    spec.directives['fill-tint'] = {
      description:
        'The default 25% tint fill, spelled explicitly (overrides an earlier fill-solid/fill-outline)',
    };
  }
}

// ============================================================
// Chart types array (for chart type completion popup)
// ============================================================

/** All chart types with descriptions, for chart type autocomplete. */
const CHART_TYPE_DESCRIPTIONS: Record<string, string> = Object.fromEntries(
  chartTypes.map((c) => [c.id, c.description])
);

// The popup is keyed off `ALL_CHART_TYPES` — a plain Set of ids with no
// metadata — so the `internal` flag is invisible here without the shared
// cross-lookup.
export const CHART_TYPES: ReadonlyArray<{ name: string; description: string }> =
  withoutInternalChartTypes([...ALL_CHART_TYPES]).map((name) => ({
    name,
    description: CHART_TYPE_DESCRIPTIONS[name] ?? name,
  }));

// ============================================================
// Entity types for `is a` declarations
// ============================================================

/**
 * Entity types for `Name is a <type>` declarations, keyed by chart type.
 * Values are sourced from parser constants (VALID_PARTICIPANT_TYPES,
 * C4_IS_A_RE).
 */
export const ENTITY_TYPES = new Map<string, string[]>([
  ['sequence', ['actor', 'database', 'queue', 'cache']],
  [
    'c4',
    ['person', 'system', 'container', 'component', 'external', 'database'],
  ],
]);

// ============================================================
// Structural keywords for line-leading completion
// ============================================================

/**
 * Chart-type-specific structural keywords offered on an empty/start-of-line in
 * the data zone (block openers like `loop`, section headers like `containers`,
 * the `tag` block declaration, etc.). This is the single source of truth for
 * the editor's structural-keyword popup — every entry MUST be a token the
 * corresponding parser actually recognizes (validated by the
 * completion-conformance suite). Do NOT add removed/diagnostic-only tokens
 * (e.g. cycle's `no-descriptions`) or tokens the parser ignores.
 *
 * Chart types not listed here have no structural keywords (most data charts).
 */
export const STRUCTURAL_KEYWORDS = new Map<string, string[]>([
  ['sequence', ['if', 'else', 'loop', 'parallel', 'note', 'tag', 'view']],
  ['gantt', ['era', 'marker', 'holiday', 'workweek', 'parallel', 'tag']],
  ['c4', ['containers', 'components', 'deployment', 'tag']],
  ['timeline', ['era', 'marker', 'tag']],
  ['org', ['tag']],
  ['family', ['tag']],
  ['kanban', ['tag']],
  ['swot', ['tag', 'strengths', 'weaknesses', 'opportunities', 'threats']],
  [
    'pestle',
    [
      'political',
      'economic',
      'social',
      'technological',
      'legal',
      'environmental',
      'ethical',
      'demographic',
    ],
  ],
  ['comparison', ['tag', 'criteria']],
  ['qr', ['link', 'wifi', 'contact', 'event', 'place', 'payload']],
  ['ownership', ['tag']],
  ['calendar', ['tag']],
  ['sitemap', ['tag']],
  ['infra', ['tag']],
  ['pert', ['tag']],
  ['mindmap', ['tag']],
  ['treemap', ['tag']],
  ['block', ['tag']],
  ['event-line', ['tag']],
  ['body', ['tag']],
  ['bracket', ['tag']],
  [
    'whiteboard',
    [
      'rectangle',
      'ellipse',
      'database',
      'queue',
      'document',
      'note',
      'arrow',
      'line',
      'text',
      'image',
      'ink',
      // A `tag` block names colours (#1344).
      'tag',
      // Turns bundled glyph sets on (#1845); the glyphs are SHAPE_SETS'.
      'shapes',
    ],
  ],
  ['boxes-and-lines', ['tag']],
  ['state', ['note', 'tag']],
  ['swimlane', ['pool', 'lane', 'tag']],
  [
    'version-control',
    ['merge', 'cherry-pick', 'rebase', 'reset', 'revert', 'ref', 'note'],
  ],
  ['er', ['tag']],
  [
    'cycle',
    ['counterclockwise', 'circle-nodes', 'center', 'autonumber', 'tag'],
  ],
  ['journey-map', ['persona', 'tag']],
  // Map (§24B): `poi` and `tag` open root lines; `note` goes indented under a
  // poi, region line or edge (§24B.15). The app gates each by indent.
  ['map', ['poi', 'route', 'note', 'tag']],
  ['raci', ['roles']],
  // A quadrant header leads with its position (#3474): `top-left Tools`.
  [
    'tech-radar',
    ['rings', 'top-left', 'top-right', 'bottom-left', 'bottom-right'],
  ],
  [
    'wireframe',
    [
      'nav',
      'tabs',
      'table',
      'image',
      'modal',
      'skeleton',
      'alert',
      'progress',
      'chart',
      'mobile',
      // No `tag`: wireframe has no tag groups, and dropping it here also
      // drops wireframe from the derived TAG_SUPPORTING_TYPES below (#251).
    ],
  ],
  ['class', ['abstract', 'interface', 'enum', 'extends', 'implements']],
]);

/**
 * Chart types that support `tag` block declarations (and thus the
 * `alias`/`default` sub-keywords inside a tag block). Derived from
 * STRUCTURAL_KEYWORDS so the two can never drift — a chart supports tag blocks
 * iff it offers the `tag` keyword.
 */
export const TAG_SUPPORTING_TYPES: ReadonlySet<string> = new Set(
  [...STRUCTURAL_KEYWORDS]
    .filter(([, kws]) => kws.includes('tag'))
    .map(([type]) => type)
);

// ============================================================
// Reference grammar descriptor (slot 5 — entity reference)
// ============================================================

/** Whether a chart type has a reference position (arrow/operator → a prior
 *  declaration) and which operators open it. The single oracle that drives
 *  the library extractor audit, the app's entity-trigger map, and the
 *  conformance drift-guard — so the three can never disagree. v1 models
 *  reference-after-operator only (NOT metadata-target references). */
export interface ReferenceGrammar {
  hasReferenceGrammar: boolean;
  /** Literal operator tokens that introduce a reference (e.g. `->`, `<->`,
   *  `~>`, `+`). The app derives its trigger regex from these (allowing the
   *  labeled `-label->` / `~label~>` variants where applicable). */
  referenceOperators: string[];
}

/**
 * Per-type reference grammar. Grounded in each parser's arrow/operator
 * grammar — NOT hand-typed blind. Types with no reference position (org,
 * kanban, mindmap, all data charts, the radial/visualization types) declare
 * `hasReferenceGrammar: false`. `map` references (`route A ~> B`) are owned by
 * the app's bespoke geo-completion path, so it stays `false` here to avoid
 * double-handling.
 */
export const REFERENCE_GRAMMAR = new Map<string, ReferenceGrammar>([
  // Diagrams with a genuine reference position
  ['sequence', { hasReferenceGrammar: true, referenceOperators: ['->', '~>'] }],
  ['flowchart', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
  ['state', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
  ['sitemap', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
  [
    'c4',
    {
      hasReferenceGrammar: true,
      referenceOperators: ['->', '<->', '~>', '<~>'],
    },
  ],
  // ER/class/infra reference grammars are irregular (cardinality / typed
  // relationship operators / indented arrows); the app keeps a special-cased
  // trigger for those, but they're still reference-grammar types here so the
  // drift-guard covers their extractors.
  ['er', { hasReferenceGrammar: true, referenceOperators: ['--'] }],
  [
    'class',
    {
      hasReferenceGrammar: true,
      referenceOperators: ['-->', '--|>', '..|>', '*--', 'o--', '..>'],
    },
  ],
  ['infra', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
  // Swimlane edges are authored inline inside lane blocks (§27.6) and may
  // forward-reference or cross lanes (`Lane.Node`). `~>` is BPMN message
  // flow between pools (#1874); its target is a node or a pool.
  ['swimlane', { hasReferenceGrammar: true, referenceOperators: ['->', '~>'] }],
  ['gantt', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
  ['pert', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
  ['arc', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
  ['sankey', { hasReferenceGrammar: true, referenceOperators: ['->', '--'] }],
  [
    'boxes-and-lines',
    // `~~` is the invisible line (#2002): it names a prior box like `->`.
    { hasReferenceGrammar: true, referenceOperators: ['->', '<->', '~~'] },
  ],
  // Venn references prior sets via the `+` intersection operator (not an arrow).
  ['venn', { hasReferenceGrammar: true, referenceOperators: ['+'] }],
  // Family unions reference a prior/again-named person via the `+` couple operator.
  ['family', { hasReferenceGrammar: true, referenceOperators: ['+'] }],
  // `NN% -> Name` points a stake at an entity declared elsewhere (#1873).
  ['ownership', { hasReferenceGrammar: true, referenceOperators: ['->'] }],
]);

// Every other registered chart type has no reference position.
for (const type of ALL_CHART_TYPES) {
  if (!REFERENCE_GRAMMAR.has(type)) {
    REFERENCE_GRAMMAR.set(type, {
      hasReferenceGrammar: false,
      referenceOperators: [],
    });
  }
}

// ============================================================
// Closed value enums (slot 7) sourced from parser constants
// ============================================================

/**
 * RACI marker alphabet (slot-7 enum in the role-assignment value position).
 * Consumed by editor completion. The chart type is always `raci`; the variant
 * (RACI / RASCI / DACI) is inferred from the markers used, so completion offers
 * the full union (R / A / S / C / I / D) sourced from `raci/variants.ts`'s
 * `ALL_MARKERS` — the marker set can never drift from the parser.
 */
export const RACI_MARKER_ALPHABETS: ReadonlyMap<string, readonly string[]> =
  new Map([['raci', [...ALL_MARKERS]]]);

/**
 * Closed set of wireframe element state flags (slot-7 trailing enum, e.g.
 * `(Submit) primary destructive`). Sourced from the wireframe parser's
 * `STATE_KEYWORDS` — exported there and consumed here, never re-typed.
 */
export const WIREFRAME_FLAGS: readonly string[] = [...WIREFRAME_STATE_KEYWORDS];

/**
 * The subset of `WIREFRAME_FLAGS` that only make sense on group elements
 * (`[...]`). Editor completion drops these for non-group elements (buttons
 * `(...)`, dropdowns `{...}`). Sourced from the wireframe parser's
 * `GROUP_ONLY_METADATA` — exported there and consumed here, never re-typed.
 */
export const WIREFRAME_GROUP_ONLY_FLAGS: readonly string[] = [
  ...WIREFRAME_GROUP_ONLY_METADATA,
];

// ============================================================
// Comparison (#2819) — the words its lines end in
// ============================================================

/** The built-in scales, for `scale <id>` and a criterion's `scale: <id>`.
 *  Declared `tag … marks` groups are document symbols: the app's extractor
 *  adds them. */
export const COMPARISON_SCALE_PRESETS: readonly string[] = [
  ...COMPARISON_PRESET_IDS,
];

/** Each built-in scale's values, worst to best — what a cell on a row with
 *  that scale may hold. Sourced from the parser's presets, never re-typed.
 *  A declared `tag … marks` scale's values are document symbols: the app's
 *  extractor adds them. */
export const COMPARISON_SCALE_VALUES: ReadonlyMap<string, readonly string[]> =
  new Map(
    COMPARISON_PRESET_IDS.map((id) => [id, [...COMPARISON_PRESETS[id]!.values]])
  );

/** The mark sets a `tag <Name> marks <set>` line names. */
export const COMPARISON_MARK_SETS: readonly string[] = [
  ...COMPARISON_MARK_SET_NAMES,
];

/** Words that end a comparison line: a direction on a criterion, `colored`
 *  after `marks <set>`. (`highlight` is its own indented line.) */
export const COMPARISON_TRAILING_WORDS: ReadonlyMap<string, string> = new Map([
  [
    'lower-better',
    'After a criterion: lowest number green; its verdict marks turn end for end',
  ],
  ['higher-better', 'After a criterion: tint its numbers, highest green'],
  ['colored', 'After `marks <set>`: colour the values red to green'],
]);

// ============================================================
// Pipe metadata for inline `| key value` on data lines
// ============================================================

/** Specification for a single pipe metadata key. */
export interface PipeKeySpec {
  description: string;
  values?: string[];
}

/**
 * Pipe metadata keys for inline `| key value` on data lines.
 * Keyed by chart type → { context-name: keys }.
 *
 * Contexts are open-ended. The two universal ones are:
 *   - `node` — the default for any non-arrow line
 *   - `edge` — lines containing an arrow (`->`, `--`)
 *
 * Charts with richer line types declare additional contexts:
 *   - raci: `role`, `phase`, `assignment`
 *   - ring / pyramid: `layer`
 *   - tech-radar: `blip`
 *   - journey-map: `step`
 *
 * IMPORTANT: NEVER add 'sequence' here. The `|` character in sequence
 * diagrams separates display names from identifiers and tag metadata.
 * Adding sequence would trigger false pipe-metadata completions on every `|`.
 */
export type PipeContextMap = Record<string, Record<string, PipeKeySpec>>;

export const PIPE_METADATA = new Map<string, PipeContextMap>([
  [
    'version-control',
    {
      node: {
        id: { description: 'Short SHA shown on the commit' },
        tag: { description: 'Release/ref pill on the commit or merge' },
        type: {
          description: 'Commit marker: normal, highlight or reverse',
          values: ['normal', 'highlight', 'reverse'],
        },
        order: { description: 'Branch lane order (on a branch line)' },
      },
    },
  ],
  [
    'block',
    {
      node: {
        span: { description: 'Column span (integer, clamps to the columns)' },
        collapsed: {
          description:
            'Bare trailing `collapsed` flag — start this container folded',
        },
      },
    },
  ],
  [
    'treemap',
    {
      node: {
        heat: {
          description: 'Signed number that colors the node on the heat ramp',
        },
      },
    },
  ],
  [
    'map',
    {
      node: {
        heat: { description: 'Region choropleth shade (a number)' },
        size: { description: 'POI marker radius (a data channel)' },
        width: { description: 'Edge line thickness (a data channel)' },
        label: { description: 'POI label text' },
        style: { description: 'Edge style' },
        clock: {
          description:
            'Local-time card; bare `clock` derives the zone from the place',
        },
      },
    },
  ],
  [
    'bar',
    {
      node: {
        mark: {
          description:
            'Draw this series as a `line` or `step` over the bars instead of a bar (combo, on a `stack` or `group` line)',
          values: ['bar', 'line', 'step'],
        },
      },
    },
  ],
  [
    'line',
    {
      node: {
        mark: {
          description:
            'Draw this series as `bar` or `step` instead of a line (combo, on a `series` line)',
          values: ['bar', 'line', 'step'],
        },
      },
    },
  ],
  [
    'whiteboard',
    {
      node: {
        at: {
          description:
            'Top-left corner `at: X Y` in canvas px (integers, negative allowed)',
        },
        size: { description: 'Width and height `size: W H` in px' },
        color: {
          description:
            'ink (default; yellow on a note), red, green, blue, teal, purple, orange, yellow, cyan or gray',
        },
        from: { description: 'Arrow tail `from: X Y` in canvas px' },
        to: { description: 'Arrow head `to: X Y` in canvas px' },
        style: {
          description: 'Arrow or line stroke: `dashed` (solid is the default)',
        },
        heads: {
          description: 'Arrow heads: `both` adds one at `from:`',
        },
        bend: {
          description:
            'Arrow or line curve: whole px off the straight middle, + bends right',
        },
        fill: {
          description:
            'Shape fill: `solid` or `outline` (a pale tint is the default)',
        },
        label: {
          description:
            'Shape label position: `top` or `middle` (automatic: top on a rectangle holding shapes)',
        },
      },
    },
  ],
  [
    'infra',
    {
      node: {
        description: { description: 'Node description text' },
        instances: {
          description: 'Instance count or auto-scaling range (N-M)',
        },
        'latency-ms': { description: 'Per-request latency in milliseconds' },
        'max-rps': { description: 'Max requests per second per instance' },
        'cache-hit': { description: 'Cache hit percentage (0-100)' },
        'firewall-block': { description: 'Traffic blocked percentage' },
        'ratelimit-rps': { description: 'Max RPS allowed through' },
        'cb-error-threshold': {
          description: 'Circuit breaker error threshold %',
        },
        'cb-latency-threshold-ms': {
          description: 'Circuit breaker latency threshold',
        },
        'timeout-ms': {
          description: 'Give up on an upstream slower than this (ms)',
        },
        retries: { description: 'Re-send a timed-out request N times' },
        uptime: { description: 'Component availability (0-1)' },
        concurrency: { description: 'Concurrent request limit' },
        'duration-ms': { description: 'Processing duration' },
        'cold-start-ms': { description: 'Function cold-start time' },
        buffer: { description: 'Queue/buffer capacity' },
        'drain-rate': { description: 'Queue drain rate' },
        'retention-hours': { description: 'Data retention period' },
        partitions: { description: 'Queue/stream partition count' },
        'slo-availability': { description: 'Node availability target (0-1)' },
        'slo-p90-latency-ms': { description: 'Node p90 latency target' },
        'slo-warning-margin': { description: 'Node SLO warning margin' },
      },
      edge: {
        split: { description: 'Traffic split percentage (e.g., 60%)' },
        fanout: { description: 'Fanout multiplier (integer >= 1)' },
        'timeout-ms': {
          description: 'Timeout for this connection (overrides the node)',
        },
        retries: {
          description: 'Retries for this connection (overrides the node)',
        },
      },
    },
  ],
  [
    'c4',
    {
      node: {
        description: { description: 'Element description' },
        tech: { description: 'Technology stack' },
        technology: { description: 'Technology stack (alias for tech)' },
      },
      edge: {},
    },
  ],
  [
    'gantt',
    {
      node: {
        duration: { description: 'Task duration (e.g., 30bd, 5d, 1.5w)' },
        start: { description: 'Explicit start date (e.g., 2024-01-15)' },
        progress: { description: 'Task progress (0–100)' },
        offset: { description: 'Task start offset (e.g., 8bd, -3bd)' },
      },
      edge: {
        // Gantt "edge" = dependency arrow (TaskA -> TaskB | offset 2bd)
        offset: { description: 'Dependency offset (e.g., 2bd, -1w)' },
      },
    },
  ],
  [
    'boxes-and-lines',
    {
      node: {
        description: { description: 'Node description text' },
        heat: { description: 'Numeric value for the heat (colour) ramp' },
      },
      edge: {},
    },
  ],
  [
    'mindmap',
    {
      node: {
        description: { description: 'Node description text' },
      },
      edge: {},
    },
  ],
  [
    // Tech-radar same-line metadata (spec §20). One context: the indented
    // blip line (`  Vite ring: Adopt, trend: up`). A quadrant header
    // (`top-left Tools blue`) carries no metadata keys (#3474).
    'tech-radar',
    {
      blip: {
        ring: { description: 'Ring assignment (must match a declared ring)' },
        trend: {
          description: 'Blip trend indicator',
          values: ['new', 'up', 'down', 'stable'],
        },
      },
    },
  ],
  [
    // PESTLE factor metadata. One context: the factor line
    // (`  + Grant extended  impact: high, likely: medium, when: now`).
    'pestle',
    {
      node: {
        impact: {
          description:
            'How much the factor would matter (score = impact × likely)',
          values: ['low', 'medium', 'high', '1', '2', '3'],
        },
        likely: {
          description: 'How likely the factor is to happen',
          values: ['low', 'medium', 'high', '1', '2', '3'],
        },
        when: {
          description: 'How soon it bites',
          values: ['now', '1-3y', '3-5y'],
        },
        trend: {
          description: 'Which way it is moving',
          values: ['new', 'up', 'down', 'stable'],
        },
      },
      edge: {},
    },
  ],
  [
    'cycle',
    {
      node: {
        color: { description: 'Node fill color (palette name)' },
        span: { description: 'Relative arc distance to next node' },
        description: { description: 'Node description text' },
      },
      edge: {
        color: { description: 'Edge stroke color (palette name)' },
        width: { description: 'Edge stroke width in pixels' },
      },
    },
  ],
  [
    // RACI pipe metadata (spec §24A). Two contexts:
    //   - role: declarations inside the `roles` block (`Cap | color: red`)
    //   - phase: bracketed phase headers (`[Departure] | color: teal`)
    'raci',
    {
      role: {
        color: { description: 'Role column tint (palette name)' },
      },
      phase: {
        color: { description: 'Phase bar tint (palette name)' },
      },
    },
  ],
  [
    // Ring layer pipe metadata (spec §24.4). One context: `layer`.
    'ring',
    {
      layer: {
        color: { description: 'Ring color (palette name)' },
        description: { description: 'Layer description (one-liner shorthand)' },
      },
    },
  ],
  [
    // Pyramid layer pipe metadata (spec §23.4). Identical surface to ring.
    'pyramid',
    {
      layer: {
        color: { description: 'Layer color (palette name)' },
        description: { description: 'Layer description (one-liner shorthand)' },
      },
    },
  ],
  [
    // Journey-map step pipe metadata (spec §22).
    // Tag aliases (e.g. `ch: Web`) are user-defined via the `tag` block
    // and resolved dynamically — not part of the static map.
    'journey-map',
    {
      step: {
        score: { description: 'Step score (1–5 integer; high = good)' },
        emotion: { description: 'Emotional state at this step' },
        description: { description: 'Step description text' },
        pain: { description: 'Pain point at this step' },
        opportunity: { description: 'Opportunity at this step' },
        thought: { description: 'User thought at this step' },
      },
    },
  ],
  [
    'org',
    {
      node: {
        description: { description: 'Person/team description' },
        role: { description: 'Role or job title' },
        location: { description: 'Office location' },
        email: { description: 'Email address' },
        phone: { description: 'Phone number' },
      },
    },
  ],
  [
    // Family §32: person metadata + the union-level marriage year.
    'family',
    {
      node: {
        sex: { description: 'Sex: m or f (drives node color)' },
        b: { description: 'Birth year' },
        d: { description: 'Death year' },
        bp: { description: 'Birth place' },
        dp: { description: 'Death place' },
        occupation: { description: 'Occupation' },
        military: { description: 'Military service' },
        education: { description: 'Education' },
        religion: { description: 'Religion' },
        burial: { description: 'Burial place' },
        m: { description: 'Marriage year (on a union line)' },
      },
    },
  ],
  [
    'swimlane',
    {
      node: {
        type: {
          description: 'BPMN task marker, drawn in the top-left corner',
          values: ['user', 'service', 'manual', 'script', 'send', 'receive'],
        },
        store: { description: 'Attach a data store (cylinder) by name' },
        data: { description: 'Attach a data object (folded page) by name' },
        note: {
          description:
            'Attach a text annotation; runs to the end of the line, so put it last',
        },
      },
    },
  ],
  [
    'ownership',
    {
      node: {
        type: {
          description: 'Entity type; picks the shape (default corporation)',
          values: ['corporation', 'partnership', 'individual', 'trust'],
        },
      },
    },
  ],
  [
    'er',
    {
      node: {
        description: { description: 'Entity description' },
        domain: { description: 'Domain grouping' },
      },
    },
  ],
  [
    'class',
    {
      node: {
        description: { description: 'Class description' },
      },
    },
  ],
  [
    'kanban',
    {
      node: {
        description: { description: 'Card description' },
        assignee: { description: 'Assigned person' },
        due: { description: 'Due date (YYYY-MM-DD)' },
      },
    },
  ],
  [
    'sitemap',
    {
      node: {
        description: { description: 'Page description' },
        status: { description: 'Page status' },
      },
    },
  ],
  [
    'pert',
    {
      node: {
        description: { description: 'Activity description' },
        confidence: {
          description: 'Confidence factor',
          values: ['high', 'medium', 'low'],
        },
      },
    },
  ],
  [
    'timeline',
    {
      node: {
        description: { description: 'Event description' },
        duration: { description: 'Event duration (e.g., 30d, 1.5y)' },
      },
    },
  ],
]);

// ============================================================
// Derived metadata key set
// ============================================================

/** All known directive keys, derived from COMPLETION_REGISTRY. Includes implicit keys. */
export const METADATA_KEY_SET: ReadonlySet<string> = new Set([
  'chart',
  'title', // implicit directives recognized as metadata
  // `direction <x>`: waterfall's directive, and the removed `direction LR|TB`
  // (#3430) that warns elsewhere — extractors keep skipping it either way.
  'direction',
  // No longer offered (#1036) but still read by raci and wireframe, and still
  // in existing files, so extractors keep skipping them as directive lines.
  'palette',
  'theme',
  // A `tag` line is a declaration the extractors skip like a directive. It
  // was here only by way of bracket's old `tag` directive entry; removing that
  // entry dropped it and moved the app's data-zone start (#2290).
  'tag',
  ...[...COMPLETION_REGISTRY.values()].flatMap((spec) =>
    Object.keys(spec.directives)
  ),
]);
