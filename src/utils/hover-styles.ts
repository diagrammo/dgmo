// ============================================================
// Baked-CSS hover interactivity for exported SVGs (no JavaScript).
//
// Diagrammo charts serialize to static SVG strings — every live D3
// `.on('mouseenter')` listener is dropped on `outerHTML`, so an embedded chart
// (Obsidian, remark/astro/docusaurus/fumadocs doc sites, a browser-opened
// `.svg`) is completely flat. This module restores hover feedback with ZERO JS
// by baking a `<style>` block into the SVG, keyed off the `data-*` attributes
// the renderers already emit.
//
// Two effects, pure CSS:
//   1. self-emphasis  — hover a mark → it pops (`${mark}:hover { … }`). Universal.
//   2. cross-highlight — hover a mark → its group lifts / the rest dims, via
//      `svg:has(…[attr="v"]:hover) …` (CSS `:has()`).
//
// ARCHITECTURE (tech-spec-chart-hover-interactivity, ADR-2): a central
// `HOVER_SPECS` registry (one row per chart) + one `injectHoverStyles` string
// splice. `buildHoverCss` is a PURE formatter (unit-tested in isolation); the
// injector self-derives the enumerated values/ids by scanning the rendered DOM,
// so a CROSS-FREE chart opts in with a single registry row and no renderer edit.
//
// GATE (ADR-1): wired into the public `render()` entry (the embed/CLI path),
// defaulting ON. The desktop app renders its live preview through its own direct
// renderer calls (never `render()`), so the app keeps its richer JS emphasis and
// there is no opacity double-up. `render({ bakeHover: false })` opts out.
// ============================================================

import { tagAttrKey } from './tag-groups';

/** How a chart's cross-highlight rules are shaped. `self` = self-emphasis only
 *  (no cross-highlight — single-series / non-relational charts). */
export type HoverStrategy =
  'enumerated' | 'structural' | 'connection' | 'lineage' | 'self';

/** Lift the matched group, or dim everything else. Default `lift` (ADR-5). */
export type HoverEmphasis = 'lift' | 'dim';

/** One registry row: everything `buildHoverCss` needs to format a chart. */
export interface HoverSpec {
  /** The hoverable mark selector, e.g. `.dgmo-datum`. */
  markSelector: string;
  strategy: HoverStrategy;
  /** `structural`: the co-group wrapper `<g>`, e.g. `g.dgmo-series`. */
  groupSelector?: string;
  /** `enumerated`: the per-mark group key attr, e.g. `data-emph-key`. */
  groupAttr?: string;
  /** `enumerated`: resolve `groupAttr` at scan time from the active tag group
   *  (`data-legend-active` → `data-tag-<slug>`) instead of a fixed name. */
  groupAttrMode?: 'tag-active';
  /** `lift` (default) or `dim`. */
  emphasis?: HoverEmphasis;
  /** Dim opacity for non-matched marks (dim mode only). Default 0.4. */
  dimOpacity?: number;
  /** Emit legend↔mark pairing rules (`data-legend-entry`), both directions. */
  legend?: boolean;
  /** The mark attr the legend pairs against when the legend is not a tag
   *  group: line's legend names SERIES, so its entries pair with
   *  `data-series-name` on `g.dgmo-series`; er's role legend pairs with
   *  `data-er-role-label`. The active tag group's `data-tag-<slug>`
   *  (`resolveTagAttr`) wins whenever the marks carry one, so a chart that
   *  draws a tag legend OR a fixed one (er, treemap) pairs with whichever it
   *  drew. A `tag-active` row uses it as its group attr when no tag is
   *  active and a legend is drawn. */
  legendAttr?: string;
  /** The marks the legend pairs against when they are not `markSelector`:
   *  kanban's tags sit on `.kanban-card`, inside the `.kanban-column` its
   *  structural rule keys on; map's sit on regions, POIs and route legs. When
   *  set, the legend is always paired through `legendAttr` resolution on these
   *  marks, never by the enumerated branch's own per-value legend rules. */
  legendMarkSelector?: string;
  /** The marks whose hover lights their legend entry, when they are more than
   *  the marks a legend hover dims: sequence's tag also colours messages,
   *  activation bars, lifelines and group frames (#3109). */
  legendTriggerSelector?: string;
  /** Emit the `${mark}:hover` self rule. Default true. */
  selfEmphasis?: boolean;
  /** Chart-specific cross rules the strategies cannot express, appended
   *  inside the `@media (hover:hover)` block. Given the dim opacity. */
  extraCross?: (
    dimOpacity: number,
    extraValues: Readonly<Record<string, readonly string[]>>
  ) => readonly string[];
  /** The attrs whose distinct values `extraCross` receives, keyed by attr,
   *  read off the rendered SVG — for cross rules keyed on values only the
   *  render knows (comparison's columns, #2863, and scale values, #2905).
   *  An attr with more than `MAX_HOVER_GROUPS` values receives none. */
  extraCrossAttrs?: readonly string[];
  /** Chart already animates opacity (infra pulse) — skip the transition. */
  animatesOpacity?: boolean;
  // ── connection strategy (graph-family node→edge highlight) ──
  /** The hoverable node selector, e.g. `.participant[data-participant-id]`. */
  hoverSelector?: string;
  /** The node id attr, e.g. `data-participant-id`. */
  hoverAttr?: string;
  /** The edge selector, e.g. `.message-arrow`. */
  edgeSelector?: string;
  /** Edge source-endpoint attr, e.g. `data-from`. */
  fromAttr?: string;
  /** Edge target-endpoint attr, e.g. `data-to`. */
  toAttr?: string;
  /** Node attr holding the space-separated ids a hover on that node lights
   *  (sitemap's `data-neighbors`, #2312). When set, a hover also dims every
   *  `hoverSelector` node whose list lacks the hovered id. */
  neighborAttr?: string;
  // ── lineage strategy (bracket path highlight, #2425) ──
  /** Attr on every mark a hover may dim: the space-separated ids whose hover
   *  keeps that mark lit. A hover on `hoverSelector[hoverAttr="id"]` dims
   *  every `[lineageAttr]` whose list lacks `id`. */
  lineageAttr?: string;
}

/** DOM-scanned data the injector supplies to the pure formatter. */
export interface HoverDerived {
  /** Distinct group values (enumerated / legend). */
  values?: string[];
  /** Distinct endpoint node ids (connection). */
  ids?: string[];
  /** The group attr resolved at scan time (tag-active charts). */
  groupAttr?: string;
  /** The tag attr the LEGEND pairs against, when it is not the same attr the
   *  strategy enumerates. Set only for charts whose legend is a tag-group
   *  legend while their cross rules key off something else — the graph family
   *  (org, c4, sitemap, sequence, boxes-and-lines: cross rules are
   *  node→edge) and gantt (cross rules key off `data-group`). Left undefined
   *  for the tag-active enumerated charts, whose `groupAttr` already IS the
   *  tag attr and whose legend rules the enumerated branch emits. */
  legendAttr?: string;
  /** Distinct values of `legendAttr` on `legendTriggerSelector` marks. */
  legendTriggerValues?: string[];
  /** Distinct values of `legendAttr`, read off the marks (never off the
   *  legend — a legend entry with no matching mark would dim everything). */
  legendValues?: string[];
  /** Distinct values of each of `spec.extraCrossAttrs`, keyed by attr. */
  extraValues?: Record<string, string[]>;
}

/**
 * Cap on enumerated rule count (values + legend pairings + connection ids). Over
 * it, we bail to self-emphasis only — `:has()` style-recalc on a huge chart
 * (200-region map, 100-slice pie) can stutter on hover (F10 / PM2).
 */
export const MAX_HOVER_GROUPS = 40;

/**
 * How far a mark the hover does not name recedes.
 *
 * 🔴 Exported (as `HOVER_DIM_OPACITY` from `advanced`) so the app's live sketch
 * canvas can pair its own legend with its own marks at the same strength every
 * rendered chart uses (diagrammo/diagrammo#599). That canvas draws the board
 * itself rather than taking a render plus this file's injected CSS, so without
 * the constant it would restate the number — and a legend that dims to a
 * different depth while you are editing than after you export is the same class
 * of drift the colour resolver is exported to prevent.
 */
export const DEFAULT_DIM_OPACITY = 0.4;

/** Positive emphasis for the MATCHED marks in `lift` mode (never opacity>1). */
export const LIFT_DECL = 'filter:saturate(1.4) brightness(1.06)';

const TRANSITION_DECL = 'transition:filter .12s ease, opacity .12s ease';

/**
 * Escape a value to a CSS `<string>` literal body (the text INSIDE the quotes of
 * an attribute selector). Matches `CSS.escape`/CSS `<string>` semantics — jsdom
 * has no `CSS.escape`, so we write it to spec (F16). Quote and backslash are
 * backslash-escaped; controls (incl. newline → `\A `) are hex-escaped with a
 * trailing space terminator.
 *
 * `<` is ALSO hex-escaped (`\3c `), even though it is a valid CSS string char.
 * The rules land in a `<style>` element, whose content is HTML *raw text*: the
 * tokenizer ends it at the first `</style` regardless of CSS quoting. A chart
 * label like `a</style><script>…` would otherwise break out of the style block.
 * Neutralizing `<` makes a `</style` token impossible (F16 / security).
 *
 * `&` is hex-escaped (`\26 `) for the same class of reason: an XML SVG parser
 * (resvg, used for PNG export) treats `<style>` content as markup, not raw text,
 * so a raw `&` in a label-derived selector (e.g. `Cooks & Surgeons`) is a
 * malformed entity reference and aborts the parse. `\26 ` keeps the CSS matching
 * the raw attribute value while emitting no `&` into the SVG.
 */
export function escCssString(value: string): string {
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0)!;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '<') out += '\\3c ';
    else if (ch === '&') out += '\\26 ';
    else if (code < 0x20 || code === 0x7f)
      out += '\\' + code.toString(16) + ' ';
    else out += ch;
  }
  return out;
}

/** The `:hover` self-emphasis floor — works with no `:has()` support. */
function selfRule(markSelector: string): string {
  return `${markSelector}:hover{${LIFT_DECL}}`;
}

/** One enumerated cross rule for value `v`. */
function enumeratedRule(
  mark: string,
  attr: string,
  v: string,
  emphasis: HoverEmphasis,
  dimOpacity: number
): string {
  const lit = escCssString(v);
  const trigger = `svg:has(${mark}[${attr}="${lit}"]:hover)`;
  return emphasis === 'lift'
    ? `${trigger} ${mark}[${attr}="${lit}"]{${LIFT_DECL}}`
    : `${trigger} ${mark}:not([${attr}="${lit}"]){opacity:${dimOpacity}}`;
}

/** One legend↔mark pairing rule for value `v` (F2: independent casing). */
function legendRule(
  mark: string,
  attr: string,
  v: string,
  emphasis: HoverEmphasis,
  dimOpacity: number
): string {
  // `data-legend-entry` is lowercased at the source (legend-svg.ts); the group
  // attr keeps the mark's raw baked casing. The two must NOT share one literal.
  const entryLit = escCssString(v.toLowerCase());
  const attrLit = escCssString(v);
  const trigger = `svg:has([data-legend-entry="${entryLit}"]:hover)`;
  return emphasis === 'lift'
    ? `${trigger} ${mark}[${attr}="${attrLit}"]{${LIFT_DECL}}`
    : `${trigger} ${mark}:not([${attr}="${attrLit}"]){opacity:${dimOpacity}}`;
}

/** The mirror of `legendRule` for value `v`: hover a MARK, emphasize its legend
 *  entry (diagrammo/diagrammo#852). Same two literals, trigger and subject
 *  swapped — the mark keeps its raw baked casing, `data-legend-entry` is
 *  lowercased at the source. */
function legendReverseRule(
  mark: string,
  attr: string,
  v: string,
  emphasis: HoverEmphasis,
  dimOpacity: number
): string {
  const entryLit = escCssString(v.toLowerCase());
  const attrLit = escCssString(v);
  const trigger = `svg:has(${mark}[${attr}="${attrLit}"]:hover)`;
  if (emphasis === 'lift')
    return `${trigger} [data-legend-entry="${entryLit}"]{${LIFT_DECL}}`;
  // `:has([data-legend-entry="v"])` is the mirror of the injector's rule that
  // values are read off the MARKS, never off the legend: a mark whose group
  // value the legend never drew would otherwise dim every entry and emphasize
  // none. `lift` needs no such guard — it has nothing to lift.
  return `${trigger}:has([data-legend-entry="${entryLit}"]) [data-legend-entry]:not([data-legend-entry="${entryLit}"]){opacity:${dimOpacity}}`;
}

/** One connection rule for node id `id` — dim edges not incident to it. */
function connectionRule(
  spec: HoverSpec,
  id: string,
  dimOpacity: number
): string {
  const lit = escCssString(id);
  const { hoverSelector, hoverAttr, edgeSelector, fromAttr, toAttr } = spec;
  const trigger = `svg:has(${hoverSelector}[${hoverAttr}="${lit}"]:hover)`;
  const edges = `${trigger} ${edgeSelector}:not([${fromAttr}="${lit}"]):not([${toAttr}="${lit}"]){opacity:${dimOpacity}}`;
  if (!spec.neighborAttr) return edges;
  return `${edges}${trigger} ${hoverSelector}:not([${spec.neighborAttr}~="${lit}"]){opacity:${dimOpacity}}`;
}

/** One lineage rule for id `id` — dim every mark whose lineage lacks it. */
function lineageRule(spec: HoverSpec, id: string, dimOpacity: number): string {
  const lit = escCssString(id);
  const { hoverSelector, hoverAttr, lineageAttr } = spec;
  return `svg:has(${hoverSelector}[${hoverAttr}="${lit}"]:hover) [${lineageAttr}]:not([${lineageAttr}~="${lit}"]){opacity:${dimOpacity}}`;
}

/**
 * A lineage chart's own cap. One rule per match, and a 128-entrant bracket has
 * 127 matches, so `MAX_HOVER_GROUPS` would retire it on exactly the brackets
 * the hover exists for (#2425). 255 = a 256-entrant field.
 */
export const MAX_LINEAGE_GROUPS = 255;

/**
 * Pure formatter: given a registry spec + DOM-derived values/ids, return the
 * CSS text for one chart's baked hover `<style>` (no `<style>` wrapper). Returns
 * `''` when there is nothing to emit.
 */
export function buildHoverCss(
  spec: HoverSpec,
  derived: HoverDerived = {},
  emphasisOverride?: HoverEmphasis
): string {
  const emphasis = emphasisOverride ?? spec.emphasis ?? 'lift';
  const dimOpacity = spec.dimOpacity ?? DEFAULT_DIM_OPACITY;
  const selfOn = spec.selfEmphasis !== false;
  const values = derived.values ?? [];
  const ids = derived.ids ?? [];

  const base: string[] = [];
  if (selfOn) {
    base.push(selfRule(spec.markSelector));
    // Guarded transition so the emphasis eases in/out (RED-3: skip when the
    // chart already animates opacity, to avoid fighting its own animation).
    if (!spec.animatesOpacity) {
      base.push(`${spec.markSelector}{${TRANSITION_DECL}}`);
    }
  }

  const cross: string[] = [];

  if (spec.strategy === 'structural' && spec.groupSelector) {
    // Single rule, no enumeration, no cap.
    const g = spec.groupSelector;
    cross.push(
      emphasis === 'lift'
        ? `svg:has(${g}:hover) ${g}:hover{${LIFT_DECL}}`
        : `svg:has(${g}:hover) ${g}:not(:hover){opacity:${dimOpacity}}`
    );
  } else if (spec.strategy === 'enumerated' && spec.groupAttr) {
    // 🔴 A legend PAIRING counts once, not once per direction. Since #852 it
    // emits two rules per value (legend→mark and the mirror, mark→legend);
    // counting the mirror separately would push every legend chart between 14
    // and 20 values over the cap and retire cross-highlighting it has today,
    // which is the silent fallback #852 forbids. The cap's unit is the pairing.
    const legendInline = spec.legend && !spec.legendMarkSelector;
    const legendCount = legendInline ? values.length : 0;
    if (values.length + legendCount > MAX_HOVER_GROUPS) {
      // Over cap: self-emphasis only, record the skip.
      base.push(
        `/* hover: ${values.length} groups exceeds cap ${MAX_HOVER_GROUPS}; self-emphasis only */`
      );
    } else {
      for (const v of values) {
        cross.push(
          enumeratedRule(
            spec.markSelector,
            spec.groupAttr,
            v,
            emphasis,
            dimOpacity
          )
        );
      }
      if (legendInline) {
        for (const v of values) {
          cross.push(
            legendRule(
              spec.markSelector,
              spec.groupAttr,
              v,
              emphasis,
              dimOpacity
            ),
            legendReverseRule(
              spec.markSelector,
              spec.groupAttr,
              v,
              emphasis,
              dimOpacity
            )
          );
        }
      }
    }
  } else if (spec.strategy === 'connection') {
    if (ids.length > MAX_HOVER_GROUPS) {
      base.push(
        `/* hover: ${ids.length} nodes exceeds cap ${MAX_HOVER_GROUPS}; self-emphasis only */`
      );
    } else {
      for (const id of ids) cross.push(connectionRule(spec, id, dimOpacity));
    }
  } else if (spec.strategy === 'lineage' && spec.lineageAttr) {
    if (ids.length > MAX_LINEAGE_GROUPS) {
      base.push(
        `/* hover: ${ids.length} matches exceeds cap ${MAX_LINEAGE_GROUPS}; self-emphasis only */`
      );
    } else {
      for (const id of ids) cross.push(lineageRule(spec, id, dimOpacity));
    }
  }

  // Legend pairing for a chart whose legend is a TAG-group legend while its
  // cross rules key off something else — the graph family (node→edge) and
  // gantt (`data-group`). Emitted alongside those rules rather than instead of
  // them: hovering a NODE dims non-incident edges AND (since #852) the legend
  // entries its tag does not name, hovering a LEGEND ENTRY dims non-matching
  // marks, and the legend and node triggers cannot fire at once. The marks
  // already carry `data-tag-<slug>` lowercased and the legend already emits
  // `data-legend-entry` lowercased, so this needs no renderer change.
  const legendValues = derived.legendValues ?? [];
  const legendMark = spec.legendMarkSelector ?? spec.markSelector;
  const triggerMark = spec.legendTriggerSelector ?? legendMark;
  const triggerValues = derived.legendTriggerValues ?? legendValues;
  const pairings = Math.max(legendValues.length, triggerValues.length);
  if (spec.legend && derived.legendAttr && pairings) {
    if (pairings > MAX_HOVER_GROUPS) {
      base.push(
        `/* hover: ${pairings} legend groups exceeds cap ${MAX_HOVER_GROUPS}; no legend pairing */`
      );
    } else {
      // One pass over both lists, so a chart with no trigger selector keeps
      // its rules in the order it always had.
      for (const v of new Set([...legendValues, ...triggerValues])) {
        if (legendValues.includes(v))
          cross.push(
            legendRule(legendMark, derived.legendAttr, v, emphasis, dimOpacity)
          );
        if (triggerValues.includes(v))
          cross.push(
            legendReverseRule(
              triggerMark,
              derived.legendAttr,
              v,
              emphasis,
              dimOpacity
            )
          );
      }
    }
  }

  // Cross/connection rules are pointer-only (RED-4): a touch device has no
  // hover, so `@media (hover:hover)` prevents stuck/absent dimming there. Self
  // emphasis is intentionally global (a tap counts as :hover on touch).
  const parts = [...base];
  if (spec.extraCross) {
    const extra: Record<string, string[]> = {};
    for (const [a, vs] of Object.entries(derived.extraValues ?? {}))
      extra[a] = vs.length <= MAX_HOVER_GROUPS ? vs : [];
    cross.push(...spec.extraCross(dimOpacity, extra));
  }
  if (cross.length) parts.push(`@media (hover:hover){${cross.join('')}}`);
  return parts.join('');
}

// ============================================================
// Registry — one row per chart (ADR-2)
// ============================================================

/**
 * `HOVER_SPECS[chartType]` → the chart's hover rule shape. The injector scans
 * the rendered DOM for the enumerated values/ids, so CROSS-FREE charts need only
 * a row here (no renderer edit). A chart with no row is a no-op.
 *
 * MVP tier (CROSS-FREE statistical charts): all share the `tagDatum` convention
 * — `.dgmo-datum` marks carrying `data-emph-key` (the per-category/per-series
 * key) + a `data-legend-entry` legend. `data-emph-key` is:
 *   pie/funnel/polar/heatmap → the item/row LABEL  (hover isolates one mark/row)
 *   bar → series when multi-series, else the bar LABEL.
 * `lift` (default) filter-emphasizes the matched marks — it never dims, so inline
 * `.style('opacity')` on a mark cannot silently defeat it (sidesteps RED-2/AC12
 * for this tier).
 */
export const HOVER_SPECS: Record<string, HoverSpec> = {
  // Data-chart family (`.dgmo-datum`): `dim` at 0.18 to MIRROR the app's live
  // hover (charts-d3/interactions.ts `.dgmo-dim{opacity:.18}` — hover a mark →
  // every other emph-key drops out). `lift` (saturate/brightness) read as
  // "nothing happened" on muted fills. Safe to dim: these export renderers set
  // NO inline `style="opacity"` on datums (only presentation `*-opacity` attrs,
  // which a `<style>` rule outranks), so no RED-2 inline-defeat.
  pie: {
    markSelector: '.dgmo-datum',
    strategy: 'enumerated',
    groupAttr: 'data-emph-key',
    emphasis: 'dim',
    dimOpacity: 0.18,
    legend: true,
  },
  bar: {
    markSelector: '.dgmo-datum',
    strategy: 'enumerated',
    groupAttr: 'data-emph-key',
    emphasis: 'dim',
    dimOpacity: 0.18,
    legend: true,
  },
  funnel: {
    markSelector: '.dgmo-datum',
    strategy: 'enumerated',
    groupAttr: 'data-emph-key',
    emphasis: 'dim',
    dimOpacity: 0.18,
    legend: true,
  },
  heatmap: {
    markSelector: '.dgmo-datum',
    strategy: 'enumerated',
    groupAttr: 'data-emph-key',
    emphasis: 'dim',
    dimOpacity: 0.18,
    legend: true,
  },
  'polar-area': {
    markSelector: '.dgmo-datum',
    strategy: 'enumerated',
    groupAttr: 'data-emph-key',
    emphasis: 'dim',
    dimOpacity: 0.18,
    legend: true,
  },

  // ── CROSS-FREE diagram charts — FIXED-attr keys, DOM-verified (Task 3) ──
  // Purely additive: the baked CSS lights up embeds; the app keeps its own live
  // JS emphasis (it renders via direct calls, never render()), so no double-up
  // and no renderer edits. Tag-group charts (treemap/event-line/block/map —
  // keyed on a per-diagram `data-tag-<slug>`) are deferred: they need
  // active-tag-slug discovery in the injector.
  // gantt's legend is a TAG-group legend while its cross rules enumerate
  // `data-group` (the section), so the two key off different attrs — the
  // injector resolves the legend's own attr (`legendAttr`). Measured
  // 2026-08-16: 10/10 `.gantt-task` marks carry `data-tag-crew`.
  gantt: {
    markSelector: '.gantt-task',
    strategy: 'enumerated',
    groupAttr: 'data-group',
    legend: true,
  },
  // timeline: the same split as gantt — cross rules enumerate `data-group`,
  // the legend is a TAG-group legend, so the injector resolves `legendAttr`
  // from the marks' `data-tag-<slug>` (diagrammo/diagrammo#1215).
  timeline: {
    markSelector: '.tl-event',
    strategy: 'enumerated',
    groupAttr: 'data-group',
    legend: true,
  },
  // raci cells AND column headers both carry `data-role-id`; keying on the bare
  // attr makes hovering either lift the whole role (cross-column highlight).
  raci: {
    markSelector: '[data-role-id]',
    strategy: 'enumerated',
    groupAttr: 'data-role-id',
  },

  // ── CROSS-FREE connection charts (node hover → dim non-incident edges) ──
  //
  // `legend: true` here is ADDITIVE, not an alternative strategy: these charts
  // draw a tag-group legend as well as a graph, so they get BOTH node→edge
  // rules and legend→mark rules. Their marks already carry `data-tag-<slug>`
  // (lowercased) for the active group, so the injector resolves the pairing
  // attr itself and no renderer changes. `emphasis` is otherwise inert on a
  // connection spec — `connectionRule` always dims and `selfRule` always lifts
  // — so it reads here purely as the legend's emphasis, and `dim` is what the
  // app's own legend hover does (FamilyPreview `emphasizeCards`).
  //
  // A chart that draws a legend but bakes no legend rule yet is named, with
  // its reason, in `LEGEND_HOVER_PENDING` (tests/hover-legend-coverage.test.ts),
  // which renders every gallery fixture and fails on any other one that draws a
  // `data-legend-entry` with no legend rule (diagrammo/diagrammo#1215).
  //   map     — carries two tag kinds on different marks (see its row).
  sequence: {
    markSelector: '.participant',
    strategy: 'connection',
    hoverSelector: '.participant',
    hoverAttr: 'data-participant-id',
    edgeSelector: '.message-arrow',
    fromAttr: 'data-from',
    toAttr: 'data-to',
    legend: true,
    // Everything the active tag colours carries its `data-tag-<slug>`.
    legendTriggerSelector: '*',
    emphasis: 'dim',
  },
  arc: {
    markSelector: '.arc-node',
    strategy: 'connection',
    hoverSelector: '.arc-node',
    hoverAttr: 'data-node',
    edgeSelector: '.arc-link',
    fromAttr: 'data-source',
    toAttr: 'data-target',
  },
  pert: {
    markSelector: '.pert-node',
    strategy: 'connection',
    hoverSelector: '.pert-node',
    hoverAttr: 'data-activity-id',
    edgeSelector: '.pert-edge',
    fromAttr: 'data-source',
    toAttr: 'data-target',
    legend: true,
    emphasis: 'dim',
  },

  // ── CROSS-FREE tag-group charts — active group discovered at scan time ──
  // The mark carries `data-tag-<slug>` for the ONE active tag group; the
  // injector reads the slug from `data-legend-active` (F9). `data-tag-*` values
  // and `data-legend-entry` are both lowercased, so legend pairing casing lines
  // up. (map is excluded — it carries two tag kinds on different marks.)
  // treemap: with no tag active it may draw a BRANCH legend (one entry per
  // top-level node), which pairs on the `data-branch` every cell carries.
  treemap: {
    markSelector: '.dgmo-treemap-cell',
    strategy: 'enumerated',
    groupAttrMode: 'tag-active',
    legend: true,
    legendAttr: 'data-branch',
  },
  block: {
    markSelector: '.dgmo-block-cell',
    strategy: 'enumerated',
    groupAttrMode: 'tag-active',
    legend: true,
  },
  'event-line': {
    markSelector: '.dgmo-event-dot',
    strategy: 'enumerated',
    groupAttrMode: 'tag-active',
    legend: true,
  },
  // calendar: each day tile carries `data-tag-<slug>` for every tag group it
  // has a value in, so the open tag pill pairs with its days.
  calendar: {
    markSelector: '.calendar-day',
    strategy: 'enumerated',
    groupAttrMode: 'tag-active',
    legend: true,
    emphasis: 'dim',
  },
  body: {
    markSelector: '.dgmo-body-part',
    strategy: 'enumerated',
    groupAttrMode: 'tag-active',
    legend: true,
  },

  // ── Connection graph-family — edge endpoint attrs baked in the renderers ──
  // Hover a node → dim edges not incident to it. Node id ↔ edge from/to.
  flowchart: {
    markSelector: '.fc-node',
    strategy: 'connection',
    hoverSelector: '.fc-node',
    hoverAttr: 'data-node-id',
    edgeSelector: '.fc-edge-group',
    fromAttr: 'data-source',
    toAttr: 'data-target',
  },
  state: {
    markSelector: '.st-node',
    strategy: 'connection',
    hoverSelector: '.st-node',
    hoverAttr: 'data-node-id',
    edgeSelector: '.st-edge-group',
    fromAttr: 'data-source',
    toAttr: 'data-target',
    legend: true,
    emphasis: 'dim',
  },
  'boxes-and-lines': {
    markSelector: '.bl-node',
    strategy: 'connection',
    hoverSelector: '.bl-node',
    hoverAttr: 'data-node-id',
    edgeSelector: '.bl-edge-group',
    fromAttr: 'data-from',
    toAttr: 'data-to',
    legend: true,
    emphasis: 'dim',
  },
  // A whiteboard's legend names its colours (#1344); each coloured element
  // carries its colour's entry.
  whiteboard: {
    markSelector: '[data-wb-meaning]',
    strategy: 'enumerated',
    groupAttr: 'data-wb-meaning',
    emphasis: 'dim',
    legend: true,
  },
  infra: {
    markSelector: '.infra-node',
    strategy: 'connection',
    hoverSelector: '.infra-node',
    hoverAttr: 'data-infra-node',
    edgeSelector: '.infra-edge',
    fromAttr: 'data-from',
    toAttr: 'data-to',
    legend: true,
    emphasis: 'dim',
  },
  c4: {
    markSelector: '.c4-card',
    strategy: 'connection',
    hoverSelector: '.c4-card',
    hoverAttr: 'data-node-id',
    edgeSelector: '.c4-edge-group',
    fromAttr: 'data-source',
    toAttr: 'data-target',
    legend: true,
    emphasis: 'dim',
  },
  // class's legend names class KINDS (Class, Abstract, Interface, Enum), the
  // same keys `data-cd-type` carries.
  class: {
    markSelector: '.cd-class',
    strategy: 'connection',
    hoverSelector: '.cd-class',
    hoverAttr: 'data-node-id',
    edgeSelector: '.cd-edge-group',
    fromAttr: 'data-source',
    toAttr: 'data-target',
    legend: true,
    legendAttr: 'data-cd-type',
  },
  er: {
    markSelector: '.er-table',
    strategy: 'connection',
    hoverSelector: '.er-table',
    hoverAttr: 'data-node-id',
    edgeSelector: '.er-edge-group',
    fromAttr: 'data-source',
    toAttr: 'data-target',
    legend: true,
    // An untagged er draws the semantic ROLE legend instead of a tag legend.
    legendAttr: 'data-er-role-label',
    emphasis: 'dim',
  },
  org: {
    markSelector: '.org-node',
    strategy: 'connection',
    hoverSelector: '.org-node',
    hoverAttr: 'data-node-id',
    edgeSelector: '.org-edge',
    fromAttr: 'data-from',
    toAttr: 'data-to',
    legend: true,
    emphasis: 'dim',
  },
  // ownership (#1873): hover an entity and its own lines stay lit. The whole
  // chain of owners up to the top is the renderer's on-screen listeners; CSS
  // reaches one hop.
  ownership: {
    markSelector: '.ownership-entity',
    strategy: 'connection',
    hoverSelector: '.ownership-entity',
    hoverAttr: 'data-node-id',
    edgeSelector: '.ownership-edge',
    fromAttr: 'data-from',
    toAttr: 'data-to',
    legend: true,
    emphasis: 'dim',
  },
  sitemap: {
    markSelector: '.sitemap-node',
    strategy: 'connection',
    hoverSelector: '.sitemap-node',
    hoverAttr: 'data-node-id',
    edgeSelector: '.sitemap-edge-group',
    fromAttr: 'data-from',
    toAttr: 'data-to',
    neighborAttr: 'data-neighbors',
    legend: true,
    emphasis: 'dim',
  },
  cycle: {
    markSelector: '.cycle-node',
    strategy: 'connection',
    hoverSelector: '.cycle-node',
    hoverAttr: 'data-node-index',
    edgeSelector: '.cycle-edge',
    fromAttr: 'data-from',
    toAttr: 'data-to',
    legend: true,
    emphasis: 'dim',
  },

  // ── CROSS-ADD — one attr baked in the renderer, then keyed here ──
  scatter: {
    markSelector: '.dgmo-datum',
    strategy: 'enumerated',
    groupAttr: 'data-category',
    emphasis: 'dim',
    dimOpacity: 0.18,
    legend: true,
  },
  histogram: {
    markSelector: '.dgmo-datum',
    strategy: 'enumerated',
    groupAttr: 'data-category',
    emphasis: 'dim',
    dimOpacity: 0.18,
    legend: true,
  },
  quadrant: {
    markSelector: '.point-group',
    strategy: 'enumerated',
    groupAttr: 'data-quadrant',
  },
  'version-control': {
    markSelector: '[data-branch]',
    strategy: 'enumerated',
    groupAttr: 'data-branch',
  },
  // kanban: cards nest under a `.kanban-column` wrapper, so a structural rule
  // gives column-focus with NO renderer edit — hovering any card puts its
  // column into `:hover` and the others dim. `dim` (not lift) reads as
  // "focus this column"; the marks' opacity is a presentation attr, which a
  // `<style>` rule outranks (no RED-2 conflict).
  // Its tag legend pairs on the cards, which carry the active group's
  // `data-tag-<slug>` (diagrammo/diagrammo#1215).
  kanban: {
    markSelector: '.kanban-column',
    strategy: 'structural',
    groupSelector: '.kanban-column',
    emphasis: 'dim',
    selfEmphasis: false,
    legend: true,
    legendMarkSelector: '.kanban-card',
  },
  // comparison (#2863): hovering a row's label dims the other rows; hovering a
  // column header dims the other columns and their headers; hovering a cell
  // is a cross-hair — its row and its column stay, everything else dims. The
  // dim is per cell, never on the row group, because a dimmed group cannot
  // un-dim the cell of the hovered column inside it. The cell-colour legend
  // pairs on the cells, which carry the active group's `data-tag-<slug>` (#2819).
  // The scale legend pairs on `data-scale-value` (#2905): hovering an entry
  // dims every cell not showing that value and the other entries; hovering a
  // cell dims the entries for other values, on top of its cross-hair; hovering
  // a row dims the entries for values the row never shows (#2913).
  comparison: {
    markSelector: '.comparison-row',
    strategy: 'structural',
    emphasis: 'dim',
    selfEmphasis: false,
    legend: true,
    legendMarkSelector: '.comparison-cell',
    extraCrossAttrs: ['data-col', 'data-scale-value'],
    extraCross: (dim, extra) => [
      `svg:has(.comparison-row:hover):not(:has(.comparison-cell:hover)) .comparison-row:not(:hover){opacity:${dim}}`,
      ...(extra['data-scale-value'] ?? []).flatMap((v) => {
        const sv = `[data-scale-value="${escCssString(v)}"]`;
        return [
          `svg:has(.comparison-legend-item${sv}:hover) :is(.comparison-cell:not(${sv}),.comparison-legend-item:not(${sv})){opacity:${dim}}`,
          `svg:has(.comparison-cell${sv}:hover):has(.comparison-legend-item${sv}) .comparison-legend-item:not(${sv}){opacity:${dim}}`,
          // A hovered row with glyphs dims the entries it never uses (#2913).
          `svg:has(.comparison-row:hover .comparison-cell[data-scale-value]):not(:has(.comparison-row:hover .comparison-cell${sv})) .comparison-legend-item${sv}{opacity:${dim}}`,
        ];
      }),
      ...(extra['data-col'] ?? []).flatMap((c) => {
        const col = `[data-col="${escCssString(c)}"]`;
        return [
          `svg:has(.comparison-col${col}:hover) :is(.comparison-cell:not(${col}),.comparison-col:not(${col})){opacity:${dim}}`,
          `svg:has(.comparison-cell${col}:hover) :is(.comparison-row:not(:hover) .comparison-cell:not(${col}),.comparison-row:not(:hover) .comparison-row-name,.comparison-col:not(${col})){opacity:${dim}}`,
        ];
      }),
    ],
  },

  // swot: as kanban — hovering anywhere in a panel dims the other three, and the
  // tag legend pairs on the items, which carry `data-tag-<slug>`.
  swot: {
    markSelector: '.swot-panel',
    strategy: 'structural',
    groupSelector: '.swot-panel',
    emphasis: 'dim',
    selfEmphasis: false,
    legend: true,
    legendMarkSelector: '.swot-item',
    // An axis header keeps the two panels it heads (#1742): HELPFUL → S and
    // O, INTERNAL → S and W. The other two panels and headers dim.
    extraCross: (dim) =>
      (['col', 'row'] as const).flatMap((axis) =>
        [0, 1].map(
          (i) =>
            `svg:has(.swot-axis[data-swot-axis="${axis}-${i}"]:hover) ` +
            `:is(.swot-panel:not([data-swot-${axis}="${i}"]),` +
            `.swot-axis:not([data-swot-axis="${axis}-${i}"])){opacity:${dim}}`
        )
      ),
  },
  // slope: each series is a `g.slope-series` wrapping its line, dots and both
  // name labels, so hovering any of them dims the other series (#2211) — the
  // same focus the live renderer gives.
  slope: {
    markSelector: 'g.slope-series',
    strategy: 'structural',
    groupSelector: 'g.slope-series',
    emphasis: 'dim',
    selfEmphasis: false,
  },
  // line: each series is a `g.dgmo-series` wrapping its line + data dots + an
  // invisible fat hit corridor (`.dgmo-series-hit`, renderer-baked) — without
  // the corridor only the 2.5px stroke and 4px dots were hittable, so the
  // baked hover read as dead in embeds. Hovering anywhere along a line puts
  // its group into `:hover` and the other series dim. A multi-series line
  // draws a SERIES legend (entries carry the lowercased series name), so the
  // legend pairs on the fixed `data-series-name` every series group carries
  // (diagrammo/diagrammo#1215); a single-series line draws no legend.
  line: {
    markSelector: 'g.dgmo-series',
    strategy: 'structural',
    groupSelector: 'g.dgmo-series',
    emphasis: 'dim',
    selfEmphasis: false,
    legend: true,
    legendAttr: 'data-series-name',
  },
  swimlane: {
    markSelector: '[data-lane]',
    strategy: 'enumerated',
    groupAttr: 'data-lane',
  },

  // tech-radar: blips are `<g>` carrying data-quadrant/data-ring/data-trend;
  // only blips have data-trend (the sector wedges don't), so `[data-trend]`
  // isolates them. Hover a blip → lift same-quadrant blips.
  'tech-radar': {
    markSelector: '[data-trend]',
    strategy: 'enumerated',
    groupAttr: 'data-quadrant',
  },
  // journey-map: faces carry data-score (the emotion). Hover a face → lift all
  // same-score touchpoints across the journey.
  // A tag legend pairs on the steps and faces, which both carry the active
  // group's `data-tag-<slug>` — the same marks the app's own legend hover
  // emphasizes (diagrammo/diagrammo#1215).
  'journey-map': {
    markSelector: '.journey-face',
    strategy: 'enumerated',
    groupAttr: 'data-score',
    legend: true,
    legendMarkSelector: ':is(.journey-step,.journey-face)',
  },
  // mindmap: nodes carry a single data-tag-<group> when tagged (no
  // legend-active marker → the single-tag fallback in deriveFromSvg resolves
  // it). Untagged → self-emphasis only.
  mindmap: {
    markSelector: '.mindmap-node',
    strategy: 'enumerated',
    groupAttrMode: 'tag-active',
  },

  // ── SELF-emphasis only (single-series / non-relational solid marks) ──
  pyramid: { markSelector: '.pyramid-layer', strategy: 'self' },
  ring: { markSelector: '.ring-layer', strategy: 'self' },
  // function: each curve is a `.dgmo-datum` path — self-emphasis floor (thin
  // line, no group), plus its legend of curves pairing on `data-series-name`.
  function: {
    markSelector: '.dgmo-datum',
    strategy: 'self',
    legend: true,
    legendAttr: 'data-series-name',
  },
  // map: POIs carry data-tag-<group> for the active legend group (resolved from
  // data-legend-active). Hover a POI → lift same-group POIs. `lift` (never dim)
  // sidesteps the decorative-layer / inactive-pill inline-opacity trap (F6).
  // Region-tag (choropleth) maps have no POIs → self-emphasis only. Its tag
  // legend pairs on every mark wearing the tag — tagged regions, POIs and
  // route legs (diagrammo/diagrammo#1215).
  map: {
    markSelector: '[data-poi]',
    strategy: 'enumerated',
    groupAttrMode: 'tag-active',
    legend: true,
    legendMarkSelector: ':is(.dgmo-map-region,[data-poi],[data-from-id])',
  },
  // family and bracket: a tag legend only, pairing on the card / box that
  // carries the active group's `data-tag-<slug>`. family's card hover is its
  // own focus icon, so no self rule; `dim` is what FamilyPreview's legend
  // hover does (diagrammo/diagrammo#1215).
  family: {
    markSelector: '.family-card',
    strategy: 'self',
    selfEmphasis: false,
    legend: true,
    emphasis: 'dim',
  },
  // Hover a match → its feeders back to round 1 and its path to the final stay
  // lit, every other box, wire and note recedes (#2425). The renderer stamps
  // `data-match` on boxes and `data-lineage` on every match-owned mark.
  // Hover a sankey node → its flow closure (what feeds it, what it feeds)
  // stays lit and every other node and ribbon recedes, as live (#2463).
  // Nodes carry `data-flow-node`; nodes and ribbons carry `data-lineage`.
  sankey: {
    markSelector: '.dgmo-datum',
    strategy: 'lineage',
    hoverSelector: 'rect[data-flow-node]',
    hoverAttr: 'data-flow-node',
    lineageAttr: 'data-lineage',
    emphasis: 'dim',
    dimOpacity: 0.18,
  },
  bracket: {
    markSelector: '.dgmo-bracket-box',
    strategy: 'lineage',
    hoverSelector: '.dgmo-bracket-box',
    hoverAttr: 'data-match',
    lineageAttr: 'data-lineage',
    legend: true,
  },
};

// ============================================================
// Injector — one call site, self-derives from the DOM
// ============================================================

export interface InjectHoverOptions {
  /** Master gate. When false/absent, the SVG is returned unchanged. */
  bakeHover?: boolean;
  /** Override the registry default emphasis for all charts. */
  emphasis?: HoverEmphasis;
}

/**
 * Scan a rendered SVG string for the distinct group values / endpoint ids the
 * spec needs. Uses a throwaway DOM parse (read-only — the returned string is
 * never re-serialized, so no attribute reordering / entity churn). Requires a
 * `document`; returns an empty derived set when none is available.
 */
/**
 * Resolve the `data-tag-<slug>` attr for the ONE active tag group: from the
 * legend's `data-legend-active` marker, else from the marks when they carry
 * exactly one distinct `data-tag-*` (charts with no marker, e.g. mindmap).
 * Ambiguous or absent → undefined (F9: never the intersection of all groups).
 */
function resolveTagAttr(
  root: Element,
  markSelector: string
): string | undefined {
  const slug = root
    .querySelector('[data-legend-active]')
    ?.getAttribute('data-legend-active');
  if (slug) {
    // Defensive re-slug: legacy SVGs (pre-0.46) carried the raw lowercased
    // group name here, which is not a valid attribute name when the group
    // name contains spaces/parens — querySelectorAll would throw.
    const attr = `data-tag-${tagAttrKey(slug)}`;
    // The marker names the GROUP; a renderer that keys its mark attrs off
    // anything else — the tag alias, say — produces a marker that matches no
    // mark. Only return an attr something actually carries, so a mismatch
    // degrades to no legend rules rather than to rules that dim the whole
    // chart. (infra was that renderer until #249.)
    if (root.querySelector(`${markSelector}[${attr}]`)) return attr;
  }
  const names = new Set<string>();
  root.querySelectorAll(markSelector).forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      if (a.name.startsWith('data-tag-')) names.add(a.name);
    }
  });
  if (names.size !== 1) return undefined;
  const only = [...names][0]!;
  // With a marker and drawn entries, the fallback must pair with what the
  // legend DREW: a marker no mark matches can also name a legend that is not
  // a tag group at all — treemap's BRANCH legend under `active-tag none` —
  // whose entries none of the marks' tag values match. Undefined lets the
  // caller fall back to the row's fixed `legendAttr` (diagrammo/diagrammo#1215).
  // No entries (a heat legend alone) keeps the tag for the marks' own rules.
  const entries = new Set<string>();
  if (slug) {
    root
      .querySelectorAll('[data-legend-entry]')
      .forEach((el) => entries.add(el.getAttribute('data-legend-entry')!));
  }
  if (
    entries.size &&
    !distinctAttrValues(root, markSelector, only).some((v) =>
      entries.has(v.toLowerCase())
    )
  )
    return undefined;
  return only;
}

/** Distinct values of `attr` across the marks. */
function distinctAttrValues(
  root: Element,
  markSelector: string,
  attr: string
): string[] {
  const seen = new Set<string>();
  root.querySelectorAll(`${markSelector}[${attr}]`).forEach((el) => {
    const v = el.getAttribute(attr);
    if (v != null) seen.add(v);
  });
  return [...seen];
}

function deriveFromSvg(svg: string, spec: HoverSpec): HoverDerived {
  if (typeof document === 'undefined') return {};
  const holder = document.createElement('div');
  holder.innerHTML = svg;
  const root = holder.querySelector('svg');
  if (!root) return {};

  // A tag-group legend pairs against the active group's attr, which for these
  // charts is NOT what the strategy enumerates. Resolved once here; left
  // undefined when the strategy already keys off the same attr, so the
  // enumerated branch stays the single emitter for those charts.
  const legendExtra = (): HoverDerived => {
    if (!spec.legend) return {};
    if (spec.groupAttrMode === 'tag-active' && !spec.legendMarkSelector)
      return {};
    // No legend drawn (a single-series line, an untagged gantt) → no pairing
    // here, so no rules keyed on an entry that does not exist. This covers
    // the `legendAttr` / tag pairing only; an enumerated row's own legend
    // rules (`buildHoverCss`) are emitted per value regardless.
    if (!root.querySelector('[data-legend-entry]')) return {};
    const mark = spec.legendMarkSelector ?? spec.markSelector;
    const trigger = spec.legendTriggerSelector;
    const attr = resolveTagAttr(root, trigger ?? mark) ?? spec.legendAttr;
    if (!attr) return {};
    if (attr === spec.groupAttr && !spec.legendMarkSelector) return {};
    return {
      legendAttr: attr,
      legendValues: distinctAttrValues(root, mark, attr),
      ...(trigger && {
        legendTriggerValues: distinctAttrValues(root, trigger, attr),
      }),
    };
  };

  const extraCross = (): HoverDerived =>
    spec.extraCrossAttrs
      ? {
          extraValues: Object.fromEntries(
            spec.extraCrossAttrs.map((a) => [
              a,
              distinctAttrValues(root, '', a),
            ])
          ),
        }
      : {};

  if (spec.strategy === 'enumerated') {
    // Resolve the group attr. Fixed name (`groupAttr`), or — for tag-group
    // charts — the single ACTIVE tag group, discovered from the legend's
    // `data-legend-active="<slug>"` marker → `data-tag-<slug>` (F9: exactly one
    // group drives the rules, never the intersection of all tag groups). No
    // active tag → the row's fixed `legendAttr` when a legend is drawn
    // (treemap's branch legend), else self-emphasis only.
    const groupAttr =
      spec.groupAttrMode === 'tag-active'
        ? (resolveTagAttr(root, spec.markSelector) ??
          (root.querySelector('[data-legend-entry]')
            ? spec.legendAttr
            : undefined))
        : spec.groupAttr;
    if (!groupAttr) return { ...legendExtra(), ...extraCross() };
    return {
      values: distinctAttrValues(root, spec.markSelector, groupAttr),
      groupAttr,
      ...legendExtra(),
      ...extraCross(),
    };
  }
  if (
    (spec.strategy === 'connection' || spec.strategy === 'lineage') &&
    spec.hoverSelector &&
    spec.hoverAttr
  ) {
    const seen = new Set<string>();
    root
      .querySelectorAll(`${spec.hoverSelector}[${spec.hoverAttr}]`)
      .forEach((el) => {
        const v = el.getAttribute(spec.hoverAttr!);
        if (v != null) seen.add(v);
      });
    return { ids: [...seen], ...legendExtra(), ...extraCross() };
  }
  // structural needs no enumerated values
  return { ...legendExtra(), ...extraCross() };
}

/**
 * Bake pure-CSS hover into a rendered SVG string. No-op (returns the input
 * unchanged) when the gate is off, the chart has no registry row, or there is
 * nothing to emit. Otherwise splices a single `<style>` immediately after the
 * opening `<svg …>` tag — the rest of the markup is byte-for-byte untouched, so
 * a render snapshot diff is purely the added style block.
 */
/**
 * The hover CSS a rendered chart would get baked in, without the SVG around
 * it — for a host that draws into a live DOM node (the app's preview) and so
 * never goes through `render()`'s `injectHoverStyles`. Empty when the chart
 * type has no hover spec or nothing to pair.
 */
export function hoverCssFor(
  svg: string,
  chartType: string | null | undefined,
  emphasis?: HoverEmphasis
): string {
  if (!svg || !chartType) return '';
  // A bar chart with lines (#1852) is drawn by the line renderer, so it
  // pairs its legend the way a line chart does.
  const spec =
    chartType === 'bar' && svg.includes('class="dgmo-series"')
      ? HOVER_SPECS['line']
      : HOVER_SPECS[chartType];
  if (!spec) return '';
  const derived = deriveFromSvg(svg, spec);
  // A tag-active chart resolves its group attr at scan time; fold it into the
  // spec so the pure formatter keys off the real attr name.
  const eff = derived.groupAttr
    ? { ...spec, groupAttr: derived.groupAttr }
    : spec;
  return buildHoverCss(eff, derived, emphasis);
}

/**
 * `css` with every legend-entry hover rule also firing for the entry a click
 * pinned (#2963: `data-legend-pinned`, set by the legend), for a host that
 * draws live and can hear the click. A pin yields to a hover: while any entry
 * is hovered, only the hovered one's rule applies, so the two never dim the
 * whole chart between them. Rules keyed off a mark are left as they are.
 */
export function legendPinCss(css: string): string {
  return css.replace(
    /svg:has\(\[data-legend-entry="((?:[^"\\]|\\.)*)"\]:hover\)/g,
    (_m, v: string) =>
      `svg:is(:has([data-legend-entry="${v}"]:hover),:has([data-legend-entry="${v}"][data-legend-pinned]):not(:has([data-legend-entry]:hover)))`
  );
}

export function injectHoverStyles(
  svg: string,
  chartType: string | null | undefined,
  opts?: InjectHoverOptions
): string {
  if (!opts?.bakeHover) return svg;
  const css = hoverCssFor(svg, chartType, opts.emphasis);
  if (!css) return svg;

  const open = svg.match(/<svg\b[^>]*>/);
  if (open?.index == null) return svg;
  const at = open.index + open[0].length;
  return `${svg.slice(0, at)}<style>${css}</style>${svg.slice(at)}`;
}
