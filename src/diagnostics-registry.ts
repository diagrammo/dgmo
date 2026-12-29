// ============================================================
// Diagnostic Registry — the single enumerable catalog
// ============================================================
//
// Every coded diagnostic dgmo can emit is declared as a `DiagnosticSpec`
// (see `diagnostics.ts`). This module aggregates the per-chart spec
// arrays plus the universal (chart-agnostic) codes into one flat list.
//
// `listDiagnosticCodes()` is the public entry point every consumer uses
// to enumerate the catalog: the CLI `diagnostics` subcommand, the
// console error-review surface, MCP `validate_diagram`, and the spec
// docs. Keeping one source of truth is what keeps parser output and the
// language spec's error catalog from drifting.
//
// A completeness test (`tests/diagnostics-registry.test.ts`) asserts
// that every `E_`/`W_`/`I_` code literal in `src/**` appears here with a
// severity matching its prefix — so a new code can't be added without
// being cataloged.

import type { DiagnosticSpec, DgmoError } from './diagnostics';
import {
  nameMergedMessage,
  emptyMetadataValueMessage,
  unkeyedMetadataMessage,
  metadataKeyInValueMessage,
  TAG_DECLARED_AFTER_CONTENT_MESSAGE,
  MISTYPED_CHART_TYPE_DX,
  UNKNOWN_DIRECTIVE_DX,
  DIRECTIVE_AFTER_CONTENT_DX,
  EMPTY_DIAGRAM_DX,
  TITLE_DIRECTIVE_DX,
  NEGATIVE_VALUE_DX,
  IS_A_UNSUPPORTED_DX,
  HEATMAP_SCALE_DX,
  DUPLICATE_CATEGORY_DX,
  DUPLICATE_BAR_CATEGORY_DX,
} from './diagnostics';
import { SWIMLANE_DIAGNOSTICS } from './swimlane/diagnostics';
import { undrawnTreatmentMessage } from './utils/tag-groups';
import { AXIS_DIAGNOSTICS } from './utils/axis-spec';
import { NUMBER_FORMAT_DX } from './utils/number-format';
import { TIME_AXIS_MIXED_DX } from './charts-d3/date-axis';
import {
  NOW_MARKER_BAD_VALUE_DX,
  NOW_MARKER_NO_VALUE_DX,
} from './utils/now-marker';
import { AXIS_FORMAT_DX } from './utils/axis-format';
import { DATE_RANGE_WORD_DX } from './utils/date';
import { DURATION_WORDS_DX } from './utils/duration';
import { RACI_DIAGNOSTICS } from './raci/diagnostics';
import { SWOT_DIAGNOSTICS } from './swot/diagnostics';
import { PESTLE_DIAGNOSTICS } from './pestle/diagnostics';
import { COMPARISON_DIAGNOSTICS } from './comparison/diagnostics';
import { QR_DIAGNOSTICS } from './qr/diagnostics';
import { OWNERSHIP_DIAGNOSTICS } from './ownership/diagnostics';
import { CALENDAR_DIAGNOSTICS } from './calendar/diagnostics';
import { WATERFALL_DIAGNOSTICS } from './waterfall/diagnostics';
import { DOT_DIAGNOSTICS } from './dot/diagnostics';
import { BAR_DIAGNOSTICS } from './charts-d3/bar-limits';
import { POLAR_AREA_DIAGNOSTICS } from './charts-d3/polar-limits';
import { PIE_DIAGNOSTICS } from './charts-d3/pie-limits';
import { GOAL_DIAGNOSTICS } from './goal/limits';
import { FUNCTION_DIAGNOSTICS } from './charts-d3/function-limits';
import { FUNNEL_DIAGNOSTICS } from './charts-d3/funnel-limits';
import { RADAR_AXIS_DIAGNOSTICS } from './charts-d3/radar-limits';
import { SANKEY_DIAGNOSTICS } from './charts-d3/sankey-limits';
import { SLOPE_DIAGNOSTICS } from './slope/limits';
import { NOTE_TICK_DIAGNOSTICS } from './annotations/note-ticks';
import { HEATMAP_DIAGNOSTICS } from './charts-d3/heatmap-limits';
import { CYCLE_DIAGNOSTICS } from './cycle/limits';
import { GANTT_DIAGNOSTICS } from './gantt/limits';
import { WIREFRAME_DIAGNOSTICS } from './wireframe/limits';
import { INFRA_DIAGNOSTICS } from './infra/limits';
import { JOURNEY_DIAGNOSTICS } from './journey-map/limits';
import { MINDMAP_DIAGNOSTICS } from './mindmap/limits';
import { ORG_DIAGNOSTICS } from './org/limits';
import { RADAR_DIAGNOSTICS } from './tech-radar/limits';
import { VENN_DIAGNOSTICS } from './venn/diagnostics';
import { TREEMAP_DIAGNOSTICS } from './treemap/diagnostics';
import { EVENT_LINE_DIAGNOSTICS } from './event-line/diagnostics';
import { BODY_DIAGNOSTICS } from './body/diagnostics';
import { VERSION_CONTROL_DIAGNOSTICS } from './version-control/diagnostics';
import { ARROW_DIAGNOSTICS } from './utils/arrows-diagnostics';
import { MAP_DIAGNOSTICS } from './map/diagnostics';
import { PERT_DIAGNOSTICS } from './pert/diagnostics';
import { GRAPH_DIAGNOSTICS } from './graph/diagnostics';
import { BOXES_AND_LINES_DIAGNOSTICS } from './boxes-and-lines/diagnostics';
import { LANGUAGE_RULE_DIAGNOSTICS } from './language-rule-diagnostics';
import { SEQUENCE_DIAGNOSTICS } from './sequence/diagnostics';
import { WHITEBOARD_DIAGNOSTICS } from './whiteboard/diagnostics';
import { FAMILY_DIAGNOSTICS } from './family/diagnostics';
import { ALIAS_DIAGNOSTICS } from './alias-diagnostics';
import { OVERLAY_DIAGNOSTICS } from './overlays/parse';
import { BOXPLOT_DIAGNOSTICS } from './charts-d3/boxplot-parse';
import { HISTOGRAM_DIAGNOSTICS } from './charts-d3/histogram-parse';
import { ALLUVIAL_DIAGNOSTICS } from './charts-d3/alluvial-parse';

// ── Universal codes (chartType: null) ───────────────────────
// Name handling, alias syntax, and metadata grammar apply to every
// chart type, so they carry no owning chart. Canonical wording comes
// from the message builders in `diagnostics.ts` where they exist.

export const UNIVERSAL_DIAGNOSTICS: DiagnosticSpec[] = [
  // ── Universal name handling ──
  {
    code: 'I_NAME_MERGED',
    severity: 'warning',
    chartType: null,
    title: 'Names merged (case/whitespace)',
    message: (p) =>
      nameMergedMessage({
        incomingDisplay: String(p.incomingDisplay ?? 'Backend'),
        incomingLine: Number(p.incomingLine ?? 2),
        existingDisplay: String(p.existingDisplay ?? 'backend'),
        existingLine: Number(p.existingLine ?? 1),
      }),
    hint: 'Use one consistent spelling of the name.',
    example: 'infra\ninternet\n  -> gw\ngw\n  -> svc\nGW\n  -> svc\n',
  },

  // ── Unified metadata grammar (0.18.0) ──
  {
    code: 'E_TAG_DECLARED_AFTER_CONTENT',
    severity: 'error',
    chartType: null,
    title: 'Tag declared after content',
    message: TAG_DECLARED_AFTER_CONTENT_MESSAGE,
    hint: 'Move `tag` declarations to the top of the diagram.',
    example: 'block\n[A]\ntag warn red',
  },
  {
    code: 'W_ACTIVE_TAG_NO_MATCH',
    severity: 'warning',
    chartType: null,
    title: 'Active tag group not found',
    message:
      '`active-tag` names a group the diagram does not declare, so nothing is coloured.',
    hint: 'Check the spelling against the declared `tag` groups, or use `active-tag none` to colour nothing on purpose.',
    // The group name in this example is misspelled on purpose — showing a name
    // that matches no declared group is the example's whole job. Ignored for
    // this file rather than added to cspell.json, which would excuse the same
    // typo anywhere in the library. cspell:ignore Rnak
    example:
      'org Crew\nactive-tag Rnak\n\ntag Rank as r\n  Captain red\n\nBlackbeard r: Captain\n',
  },
  {
    code: 'W_HIGHLIGHT_UNSUPPORTED',
    severity: 'warning',
    chartType: null,
    title: 'highlight not supported',
    message: (p) =>
      `highlight is not supported on ${String(p.chartType ?? 'this chart type')} yet`,
    hint: 'Remove the highlight line; write Highlight with a capital H for content.',
    example: 'flowchart\nhighlight Build\n(Start) -> [Build]',
  },
  {
    code: 'W_DIM_UNSUPPORTED',
    severity: 'warning',
    chartType: null,
    title: 'dim not supported',
    message: (p) =>
      `dim is not supported on ${String(p.chartType ?? 'this chart type')} yet`,
    hint: 'Remove the dim line, or name what stays lit with highlight where the chart type reads it; write Dim with a capital D for content.',
    example: 'org Crew\ndim Anne\nBlackbeard\n  Anne\n',
  },
  {
    code: 'W_EMPTY_METADATA_VALUE',
    severity: 'warning',
    chartType: null,
    title: 'Empty metadata value',
    message: (p) => emptyMetadataValueMessage(String(p.key ?? 'color')),
    hint: 'Provide a value or remove the key.',
    example: 'mindmap\nRoot color:\n  Child',
  },
  {
    code: 'W_UNKEYED_METADATA_SEGMENT',
    severity: 'warning',
    chartType: null,
    title: 'Metadata segment has no key',
    message: (p) =>
      unkeyedMetadataMessage(
        String(p.dropped ?? 'France'),
        p.key === undefined ? 'label' : String(p.key),
        p.value === undefined ? 'Paris' : String(p.value)
      ),
    hint: 'Commas separate metadata pairs — quote a value that holds a comma.',
    example: 'map Europe\n\npoi Paris label: Paris, France, size: 5\n',
  },
  {
    code: 'W_METADATA_KEY_IN_VALUE',
    severity: 'warning',
    chartType: null,
    title: 'Metadata key inside a value',
    message: (p) =>
      metadataKeyInValueMessage(
        p.key === undefined ? 'label' : String(p.key),
        p.innerKey === undefined ? 's' : String(p.innerKey),
        p.before === undefined ? 'Port Canaveral' : String(p.before),
        p.after === undefined ? 'Home Port' : String(p.after)
      ),
    hint: 'Commas separate metadata pairs — insert a comma before the second key, or quote the value.',
    example:
      'map Florida\n\ntag Stop as s\n  Home Port\n\npoi 28.41 -80.62 as canaveral label: Port Canaveral s: Home Port\n',
  },
  {
    code: 'W_LEGEND_INLINE_UNSUPPORTED',
    severity: 'warning',
    chartType: null,
    title: 'legend-inline not supported',
    message: () =>
      "'legend-inline' isn't supported for this chart type — the title and legend render stacked.",
    hint: 'Remove legend-inline, or use a chart type with a top-center capsule legend (e.g. bar, line, state, treemap, sequence, gantt).',
    example: 'pie Share\nApples 30\nPears 70',
  },
  {
    code: 'W_MATH_UNSUPPORTED',
    severity: 'warning',
    chartType: null,
    title: 'Math drawn as typed',
    message: (p) =>
      `"${String(p.span ?? '$\\frac{1}{2}$')}" is drawn as typed — it has no plain-text form.`,
    hint: 'Math in $…$ is plain text: superscripts (x^2), subscripts (x_2) and symbols (\\times, \\alpha, \\le). Rewrite the span with those, or type the Unicode characters directly.',
    example: 'mindmap Ideas\n\nHalf\n  $\\frac{1}{2}$',
  },
  {
    code: 'W_PALETTE_UNKNOWN',
    severity: 'warning',
    chartType: null,
    title: 'Palette not drawn',
    message: (p) =>
      `"${String(p.name ?? 'dracula')}" is not a built-in palette — this diagram uses the default palette.`,
    hint: 'Name a built-in palette — the message lists them — or remove the palette line.',
    example: 'pie Share\nApples 30\nPears 70\n\npalette dracula',
  },
  {
    code: 'W_PALETTE_INVALID',
    severity: 'warning',
    chartType: null,
    title: 'Embedded palette not drawn',
    message: (p) =>
      `Palette "${String(p.name ?? 'Dracula')}" is not drawn — ${String(p.reason ?? 'dark.bg: invalid hex "#28"')}.`,
    hint: 'Fix the line the warning names: every key present, hex colours only, text readable on its fill, and a name that is not a built-in palette.',
    example:
      'pie Share\nApples 30\nPears 70\n\npalette Dracula\n  dark\n    bg #28',
  },
  {
    code: 'W_PALETTE_MODE_UNKNOWN',
    severity: 'warning',
    chartType: null,
    title: 'Palette mode word not recognised',
    message: (p) =>
      `"palette ${String(p.name ?? 'nord')}" takes one optional mode word, light or dark — the rest of the line is ignored.`,
    hint: 'Write light, dark, or nothing after the palette name.',
    example: 'pie Share\nApples 30\nPears 70\n\npalette nord dim',
  },
  {
    code: 'W_CANVAS_WIDTH_IGNORED',
    severity: 'warning',
    chartType: null,
    title: 'Requested width not applied',
    message: () =>
      'This chart type sizes itself from its content, so the canvas came out wider than the width that was requested.',
    hint: 'The width is a maximum for chart types that fit their content to it; one that lays out from its own nodes (org, sitemap, class, er, infra, and the rest of the structured family) is as wide as its content needs. Remove the width, or give the diagram less to draw.',
    example: 'org Team\nJane\n  Sam',
  },
  {
    code: 'E_CANVAS_SIZE_INVALID',
    severity: 'error',
    chartType: null,
    title: 'Canvas size not read',
    message: () =>
      '"size" takes a width and a height in px, like "size 1200x675".',
    hint: 'Write "size <width>x<height>" in px (size 1200x675) or "aspect <width>:<height>" (aspect 16:9), on one line. Keep one of the two; a --width or --height from the caller beats it.',
    example: 'pie Share\nApples 30\nPears 70\n\nsize 1200 by 675',
  },
  {
    code: 'W_TYPE_BELOW_MINIMUM',
    severity: 'warning',
    chartType: null,
    title: 'Type too small at the requested width',
    message: () =>
      'This sequence or flowchart is so wide that, at the requested width, its type is drawn under 11px.',
    hint: 'dgmo does not shrink type; the reader does, by fitting the wide canvas into the width. Split the diagram into two or more smaller ones, or give it fewer participants or nodes per row.',
    example: 'sequence Wide\nA -go-> B',
  },
  {
    code: 'W_CANVAS_HEIGHT_IGNORED',
    severity: 'warning',
    chartType: null,
    title: 'Requested height not applied',
    message: () =>
      'This chart type sizes itself from its content, so the canvas did not come out at the height that was requested.',
    hint: 'A width with a height is an exact canvas only for chart types that lay out onto it (the data charts, pie, radar, venn, treemap and the rest of §1.15 in the language reference). One that lays out from its own nodes stays tight to its content and is never padded to reach the box. Remove the height, or export a chart type that takes an exact size.',
    example: 'flowchart Deploy\n(Start) -> [Build] -> (Done)',
  },

  // ── Data-chart `title` directive (decision #48) ──
  MISTYPED_CHART_TYPE_DX,
  UNKNOWN_DIRECTIVE_DX,
  DIRECTIVE_AFTER_CONTENT_DX,
  EMPTY_DIAGRAM_DX,
  TITLE_DIRECTIVE_DX,

  // ── Axis directives (#1830) ──
  ...AXIS_DIAGNOSTICS,

  // ── Number format (#1831) ──
  NUMBER_FORMAT_DX,
  AXIS_FORMAT_DX,

  // ── Time x-axis (#2208) ──
  TIME_AXIS_MIXED_DX,

  // ── `now-marker` on gantt, timeline, event-line, calendar (#2816) ──
  NOW_MARKER_NO_VALUE_DX,
  NOW_MARKER_BAD_VALUE_DX,

  // ── `to` / `..` where a date range's `->` goes (#3491) ──
  DATE_RANGE_WORD_DX,
  DURATION_WORDS_DX,

  // ── Heatmap colour scale (#1837) ──
  HEATMAP_SCALE_DX,
  DUPLICATE_CATEGORY_DX,
  DUPLICATE_BAR_CATEGORY_DX,

  // ── Negative value on a magnitude channel (pie/polar-area/radar/funnel/
  //    sankey/arc/wordcloud/treemap size/map size:/width:) ──
  NEGATIVE_VALUE_DX,

  // ── `is a <type>` on a chart type that declares no kind (§3.1) ──
  IS_A_UNSUPPORTED_DX,

  // ── A note goes indented under what it marks (§1.15, #3506) ──
  {
    code: 'E_NOTE_NOT_INDENTED',
    severity: 'error',
    chartType: null,
    title: 'Note not indented under its element',
    message: () =>
      'A note goes indented under the node it marks and does not name it, so this one is not drawn. Write:\nCache\n  note Warm on boot',
    hint: 'Indent `note <text>` under the node, class, table, box or row it marks, and drop the name after `note`.',
    example: 'flowchart\n[Cache]\nnote Cache Warm on boot',
  },

  // ── A treatment word the chart does not draw (§1.5.1, #3507) ──
  {
    code: 'W_TAG_TREATMENT_NOT_DRAWN',
    severity: 'warning',
    chartType: null,
    title: 'Treatment not drawn on this chart',
    message: (p) =>
      undrawnTreatmentMessage(
        String(p.treatment ?? 'struck'),
        String(p.chart ?? 'mindmap')
      ),
    hint: 'Remove the word, or use a treatment the chart draws (spec §1.5.1 lists them). Capitalize it (`Struck`) to keep it in the value name.',
    example:
      'mindmap\ntag Status as s\n  Old struck red\n\nRoot\n  Leaf | s: Old',
  },

  // ── Statistics overlays on bar, line and scatter (#1954) ──
  ...OVERLAY_DIAGNOSTICS,
  ...BOXPLOT_DIAGNOSTICS,
  ...HISTOGRAM_DIAGNOSTICS,
  ...ALLUVIAL_DIAGNOSTICS,
];

// ── Aggregate ───────────────────────────────────────────────

const REGISTRY: DiagnosticSpec[] = [
  ...UNIVERSAL_DIAGNOSTICS,
  ...SWIMLANE_DIAGNOSTICS,
  ...RACI_DIAGNOSTICS,
  ...SWOT_DIAGNOSTICS,
  ...PESTLE_DIAGNOSTICS,
  ...COMPARISON_DIAGNOSTICS,
  ...QR_DIAGNOSTICS,
  ...OWNERSHIP_DIAGNOSTICS,
  ...CALENDAR_DIAGNOSTICS,
  ...WATERFALL_DIAGNOSTICS,
  ...DOT_DIAGNOSTICS,
  ...BAR_DIAGNOSTICS,
  ...POLAR_AREA_DIAGNOSTICS,
  ...PIE_DIAGNOSTICS,
  ...GOAL_DIAGNOSTICS,
  ...FUNCTION_DIAGNOSTICS,
  ...FUNNEL_DIAGNOSTICS,
  ...RADAR_AXIS_DIAGNOSTICS,
  ...SANKEY_DIAGNOSTICS,
  ...SLOPE_DIAGNOSTICS,
  ...NOTE_TICK_DIAGNOSTICS,
  ...HEATMAP_DIAGNOSTICS,
  ...CYCLE_DIAGNOSTICS,
  ...GANTT_DIAGNOSTICS,
  ...WIREFRAME_DIAGNOSTICS,
  ...INFRA_DIAGNOSTICS,
  ...JOURNEY_DIAGNOSTICS,
  ...MINDMAP_DIAGNOSTICS,
  ...ORG_DIAGNOSTICS,
  ...RADAR_DIAGNOSTICS,
  ...VENN_DIAGNOSTICS,
  ...TREEMAP_DIAGNOSTICS,
  ...EVENT_LINE_DIAGNOSTICS,
  ...BODY_DIAGNOSTICS,
  ...VERSION_CONTROL_DIAGNOSTICS,
  ...ARROW_DIAGNOSTICS,
  ...MAP_DIAGNOSTICS,
  ...PERT_DIAGNOSTICS,
  ...GRAPH_DIAGNOSTICS,
  ...BOXES_AND_LINES_DIAGNOSTICS,
  ...LANGUAGE_RULE_DIAGNOSTICS,
  ...SEQUENCE_DIAGNOSTICS,
  ...WHITEBOARD_DIAGNOSTICS,
  ...FAMILY_DIAGNOSTICS,
  ...ALIAS_DIAGNOSTICS,
];

/**
 * The full diagnostic catalog, sorted by code. Every coded diagnostic
 * dgmo can emit — its severity, owning chart type, canonical message,
 * fix hint, and a triggering example. This is the enumerable source of
 * truth for the CLI `diagnostics` subcommand, the console error-review
 * surface, MCP, and the language-spec catalog.
 */
export function listDiagnosticCodes(): DiagnosticSpec[] {
  return [...REGISTRY].sort((a, b) => a.code.localeCompare(b.code));
}

/** Look up a single spec by its code, or `undefined` if not cataloged. */
/**
 * Fill in each diagnostic's `hint` from the registry, by code.
 *
 * 🔴 Why this is not done in `emit()` alone: seven specs are constructed
 * without it — `makeDgmoError`, a hand-built object literal, a `fail()` — and
 * their hints were therefore dropped even after `emit()` learned to copy one
 * (measured 2026-09-01: E_ARROW_SUBSTRING_IN_LABEL, E_CONTROL_CHAR_IN_LABEL,
 * E_INVALID_COLOR (since replaced by W_INVALID_COLOR), E_TAG_DECLARED_AFTER_CONTENT, I_NAME_MERGED,
 * W_ACTIVE_TAG_NO_MATCH, W_EMPTY_METADATA_VALUE). Backfilling by code at the
 * parse boundary means a hint travels no matter how its diagnostic was built,
 * so a new parser cannot silently opt out of it.
 *
 * An existing `hint` is never overwritten: a diagnostic that computed a
 * situation-specific hint outranks the registry's static one.
 */
export function attachHints(diagnostics: DgmoError[]): DgmoError[] {
  return diagnostics.map((d) => {
    if (d.hint !== undefined || d.code === undefined) return d;
    const hint = getDiagnosticSpec(d.code)?.hint;
    return hint === undefined ? d : { ...d, hint };
  });
}

export function getDiagnosticSpec(code: string): DiagnosticSpec | undefined {
  return REGISTRY.find((s) => s.code === code);
}
