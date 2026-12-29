// Map chart-type diagnostic catalog.
//
// The map resolver (`./resolver.ts`) emits every coded diagnostic through the
// shared `emit(spec, line, params)` helper against the keyed specs below — the
// wording lives here ONLY, never re-typed at the call site. Consumers (CLI
// `diagnostics`, console error-review, MCP `validate_diagram`, spec docs)
// enumerate map diagnostics via `MAP_DIAGNOSTICS` alongside every other chart
// type's `DiagnosticSpec`.
//
// Every `message` builder tolerates being called with `{}` (renders a
// representative message with empty placeholders) per the DiagnosticSpec
// contract.

import type { DiagnosticSpec } from '../diagnostics';

/** Keyed specs — referenced by the resolver's `emit()` call sites. */
export const MAP_DX = {
  // Runtime severity: 'error' (matches E_ prefix). ONE code, THREE distinct
  // emit sites in resolver.ts. The builder switches on params:
  //   • `iso` present → `No subdivision "<name>" in scope <scope> (it is <iso>).`
  //     (region names a state but the explicit US-XX scope points elsewhere)
  //   • `place: true` → `No "<name>" found in scope <scope>.`
  //     (a scoped POI/place lookup misses)
  //   • otherwise (and for the `{}` catalog render) → the REPRESENTATIVE
  //     region-scope-miss wording `No region "<name>" found in scope <scope>.`
  SCOPE_MISS: {
    code: 'E_MAP_SCOPE_MISS',
    severity: 'error',
    chartType: 'map',
    title: 'No match in the given scope',
    message: (p) =>
      p.iso !== undefined
        ? `No subdivision "${p.name ?? ''}" in scope ${p.scope ?? ''} (it is ${p.iso}).`
        : p.place
          ? `No "${p.name ?? ''}" found in scope ${p.scope ?? ''}.`
          : `No region "${p.name ?? ''}" found in scope ${p.scope ?? ''}.`,
    hint: 'Drop or correct the scope qualifier, or use an ISO code / coordinates.',
    example: 'map\nGeorgia US-CA heat: 2',
  },
  UNKNOWN_AIRPORT_CODE: {
    // Runtime severity: 'error' (matches E_ prefix).
    code: 'E_MAP_UNKNOWN_AIRPORT_CODE',
    severity: 'error',
    chartType: 'map',
    title: 'Unknown airport code',
    message: (p) =>
      `Unknown airport code "${p.code ?? ''}" — not in the bundled airport set (large hubs + US commercial). Use coordinates with \`as ${p.code ?? ''}\` if you need it.`,
    hint: 'A 3-letter token that is not a bundled IATA code — supply coordinates with `poi <lat> <lon> as <CODE>`.',
    example: 'map\npoi ZZZ',
  },
  UNKNOWN_PLACE: {
    // Runtime severity: 'error' (matches E_ prefix). `hint` (a "did you mean?"
    // suggestion) is interpolated only when a near match exists.
    code: 'E_MAP_UNKNOWN_PLACE',
    severity: 'error',
    chartType: 'map',
    title: 'Unknown place',
    message: (p) =>
      `Unknown place "${p.name ?? ''}" — not in the gazetteer.${p.hint ? ' ' + p.hint : ''} Search the exact token with \`dgmo map-search "${p.name ?? ''}"\` (or the lookup_map_location tool), or use coordinates \`poi <lat> <lon>\`.`,
    hint: 'The POI name is not in the gazetteer — check spelling or use coordinates.',
    example: 'map\npoi Nowheresville',
  },
  POI_IS_REGION: {
    // Runtime severity: 'error' (matches E_ prefix). A `poi` named a country or
    // US state: the name is known, but as an area to shade, not a point (#2530).
    // `kind` is "a US state" / "a country"; `city` (the region's most populous
    // gazetteer city) is interpolated only when one exists.
    code: 'E_MAP_POI_IS_REGION',
    severity: 'error',
    chartType: 'map',
    title: 'A region is not a point',
    message: (p) =>
      `"${p.name ?? ''}" is ${p.kind ?? 'a region'}, not a point — \`poi\` takes a city, an airport code or coordinates. To shade it, write \`${p.name ?? ''}\` on its own line, without \`poi\`.${p.city ? ` To pin a place in it, name a city: \`poi ${p.city}\`.` : ''}`,
    hint: 'A country or US state is an area, not a point — write it on its own line to shade it, or pin a city in it.',
    example: 'map\npoi Maryland',
  },
  UNKNOWN_SUBDIVISION: {
    // Runtime severity: 'error' (matches E_ prefix). `hint` (a "did you mean?"
    // suggestion) is interpolated only when a near match exists.
    code: 'E_MAP_UNKNOWN_SUBDIVISION',
    severity: 'error',
    chartType: 'map',
    title: 'Unknown region',
    message: (p) =>
      `Unknown region "${p.name ?? ''}" — not a known country or US state.${p.hint ? ' ' + p.hint : ''} Search the exact token with \`dgmo map-search "${p.name ?? ''}"\` (or the lookup_map_location tool), use an ISO code (e.g. FR, US-CA), or coordinates.`,
    hint: 'The region is neither a known country nor a US state — check spelling or use an ISO code.',
    example: 'map\nBavaria heat: 1',
  },
  AIRPORT_SHADOWED_BY_CITY: {
    // Runtime severity: 'warning' (matches W_ prefix). Non-blocking, emitted at
    // most once per shadowed IATA code.
    code: 'W_MAP_AIRPORT_SHADOWED_BY_CITY',
    severity: 'warning',
    chartType: 'map',
    title: 'Airport code shadowed by a city',
    message: (p) =>
      `"${p.name ?? ''}" resolved to the city; "${p.code ?? ''}" is also an airport code. Use coordinates with \`as ${p.code ?? ''}\` for the airport.`,
    hint: 'A city won a token that is also a bundled airport code — use coordinates with `as <CODE>` for the airport.',
    example: 'map\npoi Ufa',
  },
  AMBIGUOUS_NAME: {
    // Runtime severity: 'warning' (matches W_ prefix).
    code: 'W_MAP_AMBIGUOUS_NAME',
    severity: 'warning',
    chartType: 'map',
    title: 'Ambiguous place name',
    message: (p) =>
      `"${p.name ?? ''}" is ambiguous — resolved to the most-populous match. Set a default with \`locale <ISO>\` (e.g. \`locale US\` / \`locale US-GA\`) to steer it.`,
    hint: 'Multiple places share this name — add a scope or `locale <ISO>` to steer it.',
    example: 'map\npoi Portland',
  },
  AMBIGUOUS_LABEL: {
    // Runtime severity: 'error' (matches E_ prefix). A route/edge referenced a
    // POI by its `label:`, but two or more declared POIs share that label, so the
    // reference can't bind to one. Disambiguate with a unique `as <alias>`.
    code: 'E_MAP_AMBIGUOUS_LABEL',
    severity: 'error',
    chartType: 'map',
    title: 'Ambiguous POI label',
    message: (p) =>
      `Reference "${p.name ?? ''}" matches the label of two or more POIs — give each a distinct \`as <alias>\` and reference the alias instead.`,
    hint: 'Multiple POIs share this label — reference a unique `as <alias>` rather than the label.',
    example: 'map\npoi 1 2 label: Depot\npoi 3 4 label: Depot',
  },
  DUPLICATE_POI: {
    // Runtime severity: 'warning' (matches W_ prefix). Only a declared-over-
    // declared collision warns; an implicit endpoint never triggers it.
    code: 'W_MAP_DUPLICATE_POI',
    severity: 'warning',
    chartType: 'map',
    title: 'Duplicate POI',
    message: (p) => `Duplicate POI "${p.id ?? ''}" — last definition wins.`,
    hint: 'Two POIs resolved to the same id — remove one or give it a distinct alias.',
    example: 'map\npoi Tokyo\npoi Tokyo',
  },
  DUPLICATE_REGION: {
    // Runtime severity: 'warning' (matches W_ prefix).
    code: 'W_MAP_DUPLICATE_REGION',
    severity: 'warning',
    chartType: 'map',
    title: 'Duplicate region',
    message: (p) =>
      `Duplicate region "${p.name ?? ''}" — last definition wins.`,
    hint: 'The same region is defined twice — remove the earlier definition.',
    example: 'map\nCalifornia heat: 1\nCalifornia heat: 9',
  },
  REGION_AMBIGUOUS: {
    // Runtime severity: 'warning' (matches W_ prefix). Suppressed under a US
    // scope (`locale US`, an explicit ISO scope, or another US-state reference).
    code: 'W_MAP_REGION_AMBIGUOUS',
    severity: 'warning',
    chartType: 'map',
    title: 'Region is both a country and a US state',
    message: (p) =>
      `"${p.name ?? ''}" is both a country and a US state — resolved as ${p.layer ?? ''} (${p.chosenId ?? ''}). Pin it with an ISO code (${p.stateId ?? ''} / ${p.countryId ?? ''}) or name + scope ("${p.name ?? ''} US" / "${p.name ?? ''} ${p.countryId ?? ''}").`,
    hint: 'The name collides between a country and a US state — pin it with an ISO code or a `US` / `US-XX` scope.',
    example: 'map\nGeorgia heat: 2',
  },
  CLOCK_TZ_INVALID: {
    // Runtime severity: 'warning' (matches W_ prefix). A POI's valued
    // `clock: <zone>` is neither a known IANA zone nor a fixed offset — the pin
    // renders normally but gets no time card (BL-122).
    code: 'W_MAP_CLOCK_TZ_INVALID',
    severity: 'warning',
    chartType: 'map',
    title: 'Unrecognized time zone',
    message: (p) =>
      `\`clock: ${p.name ?? ''}\` is not a known IANA zone or offset — this pin renders without a time card. Use an IANA id (\`clock: Asia/Tokyo\`) or a fixed offset (\`clock: UTC+9\`).`,
    hint: 'Use an IANA zone id (`clock: Asia/Tokyo`) or a fixed offset (`clock: UTC+9`).',
    example: 'map\npoi Tokyo clock',
  },
  CLOCK_TZ_NEEDED: {
    // Runtime severity: 'warning' (matches W_ prefix). A bare `clock` pin
    // resolved to no IANA zone — a bare-coord pin (no gazetteer entry) or a rare
    // city GeoNames didn't zone. Named cities auto-derive their zone; coords name
    // it with a valued `clock: <zone>` (BL-122).
    code: 'W_MAP_CLOCK_TZ_NEEDED',
    severity: 'warning',
    chartType: 'map',
    title: 'Clock pin needs a time zone',
    message: () =>
      `This \`clock\` pin has no known time zone — a named city derives its zone automatically, but a bare-coordinate pin needs a valued \`clock: <zone>\` (e.g. \`clock: America/Denver\` or \`clock: UTC-7\`). Rendered without a time card.`,
    hint: 'Name the zone with `clock: <IANA/zone>` — coordinate pins can’t derive one on their own.',
    example: 'map\npoi 39.74 -104.98 as Field clock: America/Denver',
  },
  CLOCK_TZ_OVERRIDE: {
    // Runtime severity: 'warning' (matches W_ prefix). A named city's valued
    // `clock: <zone>` contradicts the gazetteer's real zone for that city —
    // usually a mistake. Honored, but flagged (BL-122).
    code: 'W_MAP_CLOCK_TZ_OVERRIDE',
    severity: 'warning',
    chartType: 'map',
    title: 'Time zone overrides the city',
    message: (p) =>
      `\`clock: ${p.name ?? ''}\` overrides this city's actual zone (${p.tz ?? ''}) — using your value. Use a bare \`clock\` to take the city's real zone.`,
    hint: 'A named city derives its own zone — use a bare `clock` unless you mean to override it.',
    example: 'map\npoi Denver clock',
  },
  DATA_NOT_SUPPLIED: {
    // Runtime severity: 'error' (matches E_ prefix). Emitted by `exportMap()`
    // in d3.ts, not the resolver — the resolve never happens, because there is
    // no basemap to resolve against. `render()` performs no filesystem or
    // network access of its own, so a host must supply the assets: bundled
    // `MapData` (Obsidian, the web app) or the Node `loadMapData` loader from
    // the `/advanced` subpath (CLI, SSR).
    //
    // 🔴 Two different failures land here and they need different sentences.
    // No `reason` means the host passed nothing — a wiring mistake in the
    // embedding code, and the diagram is fine. A `reason` means the host DID
    // pass a loader and the loader threw: the wiring is right and the install
    // is broken, which is what happened when `@diagrammo/dgmo-cli` 0.62.0
    // shipped without its map data (#121). Telling someone to "pass `mapData`"
    // when they already did sends them to the wrong file.
    code: 'E_MAP_DATA_NOT_SUPPLIED',
    severity: 'error',
    chartType: 'map',
    title: 'No map data supplied',
    message: (p) =>
      p.reason
        ? `This map's basemap data could not be loaded, so nothing was drawn. The loader reported: ${p.reason}`
        : 'This map has no basemap data. `render()` reads nothing from disk or the network on its own — pass `mapData`, either the bundled assets or a loader that returns them.',
    hint: 'In Node: `render(src, { mapData: loadMapData })` with `loadMapData` from `@diagrammo/dgmo/advanced`. In a browser or Worker: pass your bundled `MapData`. If you already do, the assets are missing from the installed package rather than from your code.',
    example: 'map\nDenver heat: 2',
  },
  SCALE_INVALID: {
    // Runtime severity: 'warning' (matches W_ prefix). Emitted by the parser on
    // a `scale` line it cannot read (#1837); the line is consumed, so it never
    // becomes a region named "scale".
    code: 'W_MAP_SCALE_INVALID',
    severity: 'warning',
    chartType: 'map',
    title: 'Map scale not applied',
    message: (p) =>
      `scale ${p.value ?? ''}: expected \`scale diverging [<midpoint>]\`, \`scale binned <2–9 classes>\` or \`scale binned\` with two to eight rising thresholds — the line is ignored and the one-way ramp is used.`,
    hint: 'Write `scale diverging 0` for two hues split at 0, `scale binned 5` for five classes, or `scale binned 10 50 100` for classes cut at those values.',
    example: 'map\nscale binned\nCalifornia heat: 3',
  },
  BINNED_CLASSES_MERGED: {
    // Runtime severity: 'warning'. Emitted by the layout when tied values (or
    // more classes than distinct values) leave quantile classes empty; the
    // empty ones merge so the legend promises no class without a region (#1988).
    code: 'W_MAP_BINNED_CLASSES_MERGED',
    severity: 'warning',
    chartType: 'map',
    title: 'Fewer map classes than requested',
    message: (p) =>
      `only ${String(p.got ?? '?')} distinct classes from ${String(p.asked ?? '?')} requested — tied values left the others empty, so they merged.`,
    hint: 'Ask for fewer classes, or name the breaks yourself: `scale binned 1 5 10`.',
    example: 'map\nscale binned 5\nTexas heat: 0\nOhio heat: 0\nUtah heat: 3',
  },
  NOTE_NO_ANCHOR: {
    // A `note` under a line that takes none (#2215). Column 1 is
    // E_NOTE_NOT_INDENTED (#3506).
    code: 'W_MAP_NOTE_NO_ANCHOR',
    severity: 'warning',
    chartType: 'map',
    title: 'Note with nothing to explain',
    message: () =>
      'A note goes indented under the poi, region or edge it explains, e.g.\n  poi Lagos\n    note Busiest port\n(§24B.15)',
    hint: 'Indent the note under its poi, region line or edge.',
    example: 'map\nscale binned 3\n  note Busiest port\npoi Lagos',
  },
  NOTE_DUPLICATE: {
    // A second `note` under one element: the first wins (#2215).
    code: 'W_MAP_NOTE_DUPLICATE',
    severity: 'warning',
    chartType: 'map',
    title: 'Second note on one element',
    message: () =>
      'One note per element — this second note is ignored. Put both texts in one note body. (§24B.15)',
    hint: 'Merge the two notes into one note body.',
    example: 'map\npoi Lagos\n  note One\n  note Two',
  },
} satisfies Record<string, DiagnosticSpec>;

export const MAP_DIAGNOSTICS: DiagnosticSpec[] = Object.values(MAP_DX);
