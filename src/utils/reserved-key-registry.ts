/**
 * Reserved-Key Registry — per-chart-type sets of attribute keys that
 * trigger metadata dispatch in the unified §1.4 metadata grammar.
 *
 * See `docs/dgmo-language-spec.md` §1.4.3 for the canonical table.
 *
 * Two roles:
 * - **Same-line dispatch (§1.4.1):** the parser flips into metadata
 *   mode the first time it encounters a `<key>:` token where `key`
 *   is in the registry. Everything left is the name region.
 * - **Indented dispatch (§1.4.2):** an indented `key: value` line
 *   attaches as attribute metadata to the parent ONLY when `key`
 *   is in the registry. Other indented lines fall through to the
 *   chart's structural-child grammar.
 *
 * Tag aliases declared via `tag <Group> as <x>` are added to the
 * effective registry for the duration of the parse — they are not
 * baked into these static sets.
 */

export interface ReservedKeyRegistry {
  /** Reserved attribute keys for this chart type (static). */
  readonly keys: ReadonlySet<string>;
  /** Tag aliases declared during this parse (dynamic). */
  readonly tagAliases: ReadonlySet<string>;
}

/**
 * Helper to build a registry with empty tag aliases. Parsers should
 * call `withTagAliases()` once they've collected declared aliases.
 */
function staticRegistry(keys: readonly string[]): ReservedKeyRegistry {
  return { keys: new Set(keys), tagAliases: new Set() };
}

/**
 * Return a new registry with the given tag-alias set merged in.
 * Static `keys` are unchanged; aliases overlay the registry for
 * the current parse.
 *
 * Each alias is admitted in both spellings a metadata key can arrive as:
 * the literal the author typed (`tz`, `trust zone`) and the DOM-safe slug
 * it resolves to (`trust-zone`). They are the same string for a
 * single-word group, which is why the gap only showed on the spec's own
 * `tag "Trust Zone" as tz` — the tag applied correctly and the parser
 * warned `Unknown metadata key "trust-zone"` about the key it had just
 * produced itself.
 */
export function withTagAliases(
  base: ReservedKeyRegistry,
  aliases: ReadonlySet<string>
): ReservedKeyRegistry {
  const withSlugs = new Set(aliases);
  for (const alias of aliases) withSlugs.add(tagSlug(alias));
  return { keys: base.keys, tagAliases: withSlugs };
}

/**
 * Local copy of `tagAttrKey` from `utils/tag-groups.ts`. Duplicated rather
 * than imported because that module imports this one — and the rule is four
 * characters of regex, not a behavior worth a cycle.
 */
function tagSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Test whether `key` is recognized by this registry (either static
 * reserved key or active tag alias).
 */
export function isReservedKey(
  registry: ReservedKeyRegistry,
  key: string
): boolean {
  return registry.keys.has(key) || registry.tagAliases.has(key);
}

// ── Per-chart-type registries (matches spec §1.4.3) ──────────

// `description` is not reserved here: the chart draws no description, so the
// key warns as unknown instead of being kept and dropped (§1.4.3, #3483).
export const SEQUENCE_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'role',
  'collapsed',
  // Participant layout-order override (§3.2). Colon-keyed `position: N`.
  'position',
]);

// No `icon`: infra draws no icon, so `icon:` warns as unknown (#3509).
export const INFRA_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'collapsed',
]);

// NOTE: `color` is deliberately OMITTED (unlike sibling registries) — per
// §24B.9 the map chart type carries color as a trailing token (peeled by
// `peelTrailingColorName`) / via the tag system, not a `color:` metadata key.
// The numeric data channel is PER-ELEMENT (decision #20): `heat:` (region
// choropleth shade), `size:` (POI marker radius), `width:` (edge/leg thickness)
// — each mirrors its directive (`region-heat`/`poi-size`/`flow-width`). All three
// are reserved so a wrong-channel key (e.g. `size:` on a region) lands in meta and
// the parser can reject it (§24B.10) instead of silently becoming a tag. `style`
// is the route/edge shape key. `description`/`date` had no v1 surface (they raise
// an unknown-key error rather than silently no-op).
export const MAP_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'heat',
  'size',
  'width',
  'label',
  'style',
  // `clock` (BL-122): the time-card control. Bare (`poi Denver clock`) → a card
  // with the zone auto-derived from the place; valued (`clock: Europe/Oslo`) →
  // that IANA id or fixed offset (`clock: UTC+9`) as the zone, for bare-coord
  // pins or to override a city. Reserved so the valued form peels off the POI
  // name cleanly; the BARE flag is peeled separately in handlePoi (no colon).
  'clock',
  // `surface:` was removed in the 2026-06-02 defaults-on review — it is no longer
  // a recognized metadata key (the route/edge surface feature was cut; §24B.7).
  // A stray `surface: water` is no longer captured as a reserved key.
]);

export const ORG_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'role',
  'location',
  'email',
  'phone',
  // The fold is the bare trailing `collapsed` flag (§1.8, #3431); the key
  // stays reserved so the removed `collapsed: true` warns (#3430).
  'collapsed',
]);

export const C4_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'tech',
  'type',
]);

// `description` is not reserved here: the chart draws no description, so the
// key warns as unknown instead of being kept and dropped (§1.4.3, #3483).
export const ER_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'domain',
]);

// event-line carries the date as a §15-style line-prefix (not a key) and the
// description as a pyramid/ring-style bare indented body (not a key), so the
// only static reserved key is `color`; tag aliases are added per-parse via
// withTagAliases. See spec §28 / decision #16.
export const EVENT_LINE_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
]);

export const KANBAN_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'wip',
  'assignee',
  'due',
  'collapsed', // `[Column] collapsed` view-state flag; the key stays reserved so the removed colon form warns (#3430)
]);

// Venn (#1992): `size:` is a set's count, or the count an overlap's sets
// share. It is drawn as area under `proportional`. Same-line only.
export const VENN_REGISTRY: ReservedKeyRegistry = staticRegistry(['size']);

/**
 * Empty on purpose: a SWOT item is prose, so `Cost: 20% below rivals` and
 * `Due: Friday` stay whole. Only a declared tag alias cuts metadata.
 */
export const SWOT_REGISTRY: ReservedKeyRegistry = staticRegistry([]);

export const PESTLE_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'impact',
  'likely',
  'when',
  'trend',
]);

export const SITEMAP_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'status',
  'collapsed', // page / `[Container]` view-state marker (#1741)
]);

// `description` is not reserved here: the chart draws no description, so the
// key warns as unknown instead of being kept and dropped (§1.4.3, #3483).
export const GANTT_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'duration',
  'offset',
  'progress',
  'start',
  'collapsed', // `[Group] collapsed` view-state flag; the key stays reserved so the removed colon form warns (#3430)
]);

// `description` is not reserved here: the chart draws no description, so the
// key warns as unknown instead of being kept and dropped (§1.4.3, #3483).
export const PERT_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'confidence',
  'collapsed',
]);

// `width`/`split`/`fanout` were copy-pasted from an infra-flavored template
// during the §1.4 metadata migration but boxes-and-lines never read them
// (split/fanout are infra-only edge-flow keys, consumed in src/infra/*). Removed
// 2026-06-03. The numeric ramp is `heat:` (decision #20 — value→colour ramp,
// same channel word as treemap + map `region-heat`; was `value:`).
export const BOXES_AND_LINES_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'heat',
  'collapsed', // `[Group] collapsed` view-state flag; the key stays reserved so the removed colon form warns (#3430) (#1741)
]);

/**
 * State diagrams (spec §6.7). Decision #48 granted state the standard tag
 * system; it has no OTHER metadata keys, so the static set is empty on
 * purpose — only `tag <Group> as <alias>` declarations (overlaid via
 * `withTagAliases`) can trigger the §1.4 metadata cut. That keeps every
 * pre-#48 state line (transitions, notes, group brackets) parsing byte
 * -identically when no tag group is declared.
 */
export const STATE_REGISTRY: ReservedKeyRegistry = staticRegistry([]);

// `description` is not reserved here: the chart draws no description, so the
// key warns as unknown instead of being kept and dropped (§1.4.3, #3483).
export const TIMELINE_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'duration',
  'collapsed', // `[Lane] collapsed` view-state flag; the key stays reserved so the removed colon form warns (#3430) (#1741)
]);

export const MINDMAP_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'collapsed',
  'side',
]);

export const TECH_RADAR_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'ring',
  'trend',
]);

export const CYCLE_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'width',
  'span',
]);

/**
 * Journey-map: `score` and `emotion` replace the legacy bare-prefix
 * positional shape. Annotation keys (`pain`, `opportunity`, `thought`)
 * are also reserved so indented annotations dispatch correctly.
 */
export const JOURNEY_MAP_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'score',
  'emotion',
  'pain',
  'opportunity',
  'thought',
  'collapsed', // `[Phase] collapsed` view-state flag; the key stays reserved so the removed colon form warns (#3430) (#1741)
]);

export const PYRAMID_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
]);

export const RING_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
]);

// Treemap: only `heat` (the color-by-value metric) is a reserved attribute key.
// Node SIZE is the bare trailing number (not a `value:` key — §1.5 idiom), and
// tag application uses declared tag aliases (added dynamically via withTagAliases).
export const TREEMAP_REGISTRY: ReservedKeyRegistry = staticRegistry(['heat']);

/**
 * RACI/RASCI/DACI: only `color` and `description` are reserved as
 * attribute keys. Role names declared via `roles` block are
 * registered via a SEPARATE role-dispatch path (not through this
 * registry), because `Cap: A R` is a role assignment, not generic
 * metadata.
 */
export const RACI_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'color',
  'description',
  'collapsed', // `[Phase] collapsed` view-state flag; the key stays reserved so the removed colon form warns (#3430) (#1741)
]);

// Family (genealogy): TWO registries. `FAMILY_PERSON_REGISTRY` holds every
// GEDCOM-flavored person key and is used per-side when splitting a name; the
// `sex` value additionally drives node color. `FAMILY_UNION_REGISTRY` holds
// ONLY `m` (marriage year) and is used to cut union-level metadata off a union
// line BEFORE splitting on ` + ` — a single combined registry would mis-cut a
// person key like `Anne + Bob b: 1900` as union metadata and lose Bob's birth
// year (see family/parser.ts). `color`/`description` are intentionally OMITTED:
// color rides the §1.5 trailing-token rule and there is no description surface.
export const FAMILY_PERSON_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'sex',
  'b',
  'd',
  'bp',
  'dp',
  'occupation',
  'military',
  'education',
  'religion',
  'burial',
]);

export const FAMILY_UNION_REGISTRY: ReservedKeyRegistry = staticRegistry(['m']);

// Ownership (#1873): `type:` picks the shape (corporation, partnership,
// individual, trust). Jurisdiction and the rest are tag groups, so they arrive
// as tag aliases; any other indented line is free description.
export const OWNERSHIP_REGISTRY: ReservedKeyRegistry = staticRegistry(['type']);

// Bar and line series (#1852): `mark:` draws one series in another mark —
// `Revenue blue mark: bar` in a line chart's `series` block. Same-line only.
export const CHART_SERIES_REGISTRY: ReservedKeyRegistry = staticRegistry([
  'mark',
]);
