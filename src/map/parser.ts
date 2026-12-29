// Parser for the `map` chart type (spec §24B): source lines → raw AST.
// PURE — no name resolution, no rendering, no data-asset access. Implements the
// single-pass deterministic line classification of §24B.10. See the tech-spec
// at _bmad-output/implementation-artifacts/tech-spec-map-parser.md.
import { withPaletteLifted } from '../palettes/directive';
import {
  MAP_BINNED_MAX_CLASSES,
  MAP_BINNED_MIN_CLASSES,
  type BinnedScale,
} from './binning';
import {
  makeDgmoError,
  formatDgmoError,
  emit,
  NEGATIVE_VALUE_DX,
} from '../diagnostics';
import {
  readEdgeMetadata,
  unrecognizedLine,
} from '../language-rule-diagnostics';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { MAP_DX } from './diagnostics';
import { noteNotIndentedError } from '../utils/notes/parse';
import { parseNumberFormatLine } from '../utils/number-format';
import { MAP_DIRECTIVE_KEY_SET } from '../directives-registry';
import type { Writable } from '../utils/brand';
import type { PaletteColors } from '../palettes/types';
import {
  measureIndent,
  splitNameAndMeta,
  extractColor,
  peelRampColors,
  removedSpellingWarning,
  numberSymbolHint,
  parseNumberToken,
} from '../utils/parsing';
import {
  MAP_REGISTRY,
  withTagAliases,
  type ReservedKeyRegistry,
} from '../utils/reserved-key-registry';
import {
  matchTagBlockHeading,
  stripDefaultModifier,
  validateTagGroupNames,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  tagAttrKey,
  activeTagNoMatchMessage,
  peelUndrawnTreatments,
} from '../utils/tag-groups';
import { parseInArrowLabel } from '../utils/arrows';
import type {
  ParsedMap,
  MapRegion,
  MapPoi,
  MapRoute,
  MapRouteLeg,
  MapNote,
  PoiPos,
} from './types';
import type { TagGroup } from '../utils/tag-groups';
import { normalizeLineSeparators } from '../utils/line-separators';

/**
 * A map `as` is a routing token, not a §2A alias (§24B.14): it keeps the
 * any-case shape (`poi 54.56 55.87 as UFA`), unlike every other type (#3434).
 */
const MAP_PEEL = { aliasAnyCase: true } as const;

const COORD_RE = /^[+-]?\d+(?:\.\d+)?\s+[+-]?\d+(?:\.\d+)?$/;
const NUMERIC_LEAD_RE = /^[+-]?\d/; // a name region that starts like a number
const SCOPE_RE = /^[A-Z]{2}(?:-[A-Z0-9]{1,3})?$/;
// Arrow tokens (longest-match first); only recognized with surrounding
// whitespace, so hyphens inside names (`office-east`) and `foo-bar` are safe.
// Drop the trailing `>` to drop the arrowhead: `--`/`-label-` are undirected
// straight, `~~`/`~label~` undirected arc. `[^>]` excludes `>` so an undirected
// branch can never swallow a directed token; directed branches are listed first.
const ARROW_TOKENS = '-[^>]*?->|->|~[^>]*?~>|~>|-[^>]*?-|~[^>]*?~';
const ARROW_SPLIT = new RegExp(`(?<!\\s)\\s+(${ARROW_TOKENS})\\s+`);
const HUB_RE = new RegExp(`^(${ARROW_TOKENS})\\s+(.+)$`);
// A route leg line: an optional leading arrow (with in-arrow label) + a destination.
const LEG_ARROW_RE = new RegExp(`^(${ARROW_TOKENS})\\s+(.+)$`);
// A `note` line (lowercase, so a place named `Note…` stays a place).
const NOTE_RE = /^note(?:\s+(.*))?$/;
const AT_RE = /(^|[\s,])at\s*:/i; // the removed `at:` coord form (§24B.9)

// Per-element numeric channel keys (decision #20): region `heat:`, point `size:`,
// edge `width:`. For a given element's own channel, the other two are foreign and
// get rejected (§24B.10). Module-scope (referenced by a hoisted handler).
const CHANNEL_FOREIGN = {
  heat: ['size', 'width'],
  size: ['heat', 'width'],
  width: ['heat', 'size'],
} as const;
const CHANNEL_HINT = {
  heat: 'regions take `heat:`',
  size: 'points take `size:`',
  width: 'edges take `width:`',
} as const;

// The 14 map-specific directives (§24B.2): 6 irreducible-intent + 8 `no-*`
// cosmetic opt-outs (every cosmetic on by default; its `no-*` flag is the only
// switch). Plus `no-title` — the universal banner-suppression flag (§1), wired
// in here so the map parser recognizes it rather than mis-parsing it as a region.
// Derived from the single-source directives registry; the anti-drift guard
// (tests/highlight-coverage.test.ts) cross-checks this vocab against the
// editor keyword sets.
export const MAP_DIRECTIVE_SET: ReadonlySet<string> = MAP_DIRECTIVE_KEY_SET;
const DIRECTIVE_SET = MAP_DIRECTIVE_SET;

/** True when the first non-blank/non-comment line declares `map`. */
export function looksLikeMap(content: string): boolean {
  for (const raw of content.split('\n')) {
    const t = raw.trim();
    if (!t || t.startsWith('//')) continue;
    return /^map(\s|$)/.test(t);
  }
  return false;
}

export function parseMap(content: string, palette?: PaletteColors): ParsedMap {
  // The app's previews call this on raw source, so the palette block must be
  // lifted here, or its `accent #0d7680` rows read as names with a bad
  // colour (#2110, #3422).
  return withPaletteLifted(content, (lifted) => parseMapRaw(lifted, palette));
}

function parseMapRaw(content: string, palette?: PaletteColors): ParsedMap {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const result: Writable<ParsedMap> = {
    title: null,
    titleLineNumber: null,
    directives: {},
    tagGroups: [],
    regions: [],
    pois: [],
    routes: [],
    edges: [],
    options: {},
    diagnostics: [],
    error: null,
  };
  const diagnostics = result.diagnostics;

  const pushError = (line: number, message: string, code?: string): void => {
    diagnostics.push(makeDgmoError(line, message, 'error', code));
    result.error ??= formatDgmoError(diagnostics[diagnostics.length - 1]!);
  };
  // Bespoke (not the shared makeFail, Story 111.4): map delegates to pushError,
  // which is first-error-wins (`??=`) and carries an optional diagnostic code.
  const fail = (line: number, message: string): ParsedMap => {
    pushError(line, message);
    return result;
  };
  const pushWarning = (line: number, message: string, code?: string): void => {
    diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, diagnostics);

  // ── First line: declaration + title (hand-rolled; `map` isn't in
  //    ALL_CHART_TYPES, so parseFirstLine can't be used — R1). ──
  let firstIdx = 0;
  while (firstIdx < lines.length) {
    const t = lines[firstIdx]!.trim();
    if (t && !t.startsWith('//')) break;
    firstIdx++;
  }
  const firstLine = (lines[firstIdx] ?? '').trim();
  const firstTok = firstLine.split(/\s+/)[0] ?? '';
  if (firstTok !== 'map') {
    return fail(
      firstIdx + 1,
      `Expected chart type "map" on the first line, got "${firstTok || '(empty)'}"`
    );
  }
  const titleText = firstLine.slice(3).trim();
  if (titleText) {
    result.title = titleText;
    result.titleLineNumber = firstIdx + 1;
  }

  // ── Mutable parse state ──
  const tagGroups = result.tagGroups as Writable<TagGroup>[];
  const regions = result.regions;
  const pois = result.pois;
  const routes = result.routes;
  const edges = result.edges;
  const aliasMap = new Map<string, string>(); // tag alias → group name (lowercased)
  let activeTagOptionLine = 0;

  // Holder object (property access avoids TS narrowing closure-mutated `let`s
  // to `never`). `tag`/`route`/`poi` are the currently-open blocks.
  const open: {
    tag: Writable<TagGroup> | null;
    route: { route: Writable<MapRoute>; indent: number } | null;
    poi: { poi: Writable<MapPoi>; indent: number } | null;
    /** The region or edge line a `note` may be indented under (#2215). */
    target: { el: { note?: MapNote }; indent: number } | null;
  } = { tag: null, route: null, poi: null, target: null };

  /** Reads the `note` at line index `i` and its indented body (#2215).
   *  Returns the note and the index of its last line. */
  const readNote = (
    i: number,
    indent: number,
    text: string
  ): { note: MapNote; last: number } => {
    const body: string[] = [];
    let last = i;
    for (let j = i + 1; j < lines.length; j++) {
      const t = lines[j]!.trim();
      if (!t) break;
      if (t.startsWith('//')) {
        last = j;
        continue;
      }
      if (measureIndent(lines[j]!) <= indent) break;
      body.push(t);
      last = j;
    }
    const { label, color } = extractColor(text, palette, diagnostics, i + 1);
    const note: Writable<MapNote> = {
      heading: label.trim(),
      body: body.join('\n'),
      lineNumber: i + 1,
    };
    if (color) note.color = color;
    return { note, last };
  };
  /** Attaches `note` to `el`, warning on a second note under one element. */
  const attachNote = (el: { note?: MapNote }, note: MapNote): void => {
    if (el.note) {
      diagnostics.push(emit(MAP_DX.NOTE_DUPLICATE, note.lineNumber, {}));
      return;
    }
    el.note = note;
  };

  const registry = (): ReservedKeyRegistry =>
    withTagAliases(MAP_REGISTRY, new Set(aliasMap.keys()));
  // Declared tag-group names (lowercased) — the keys `partitionMeta` treats as
  // tag values (resolved from aliases). Recomputed as groups are declared.
  const tagGroupNames = (): ReadonlySet<string> =>
    new Set(tagGroups.map((g) => tagAttrKey(g.name)));

  const closeBlocks = (): void => {
    open.tag = null;
    open.route = null;
    open.poi = null;
    open.target = null;
  };

  for (let i = firstIdx + 1; i < lines.length; i++) {
    const raw = lines[i]!;
    const lineNumber = i + 1;
    const trimmed = raw.trim();
    const indent = measureIndent(raw);

    // A blank line does NOT close an open block — closing only happens on a
    // dedent to/below the block's indent (#10: a stray blank mid-route must not
    // silently truncate it). Full-line comments are likewise transparent.
    if (!trimmed || trimmed.startsWith('//')) continue;

    // (1) Indented child of an open tag block → an entry (must run BEFORE
    //     closeBlocks, else the entry falls through to a region-fill).
    if (open.tag && indent > 0) {
      addTagEntry(open.tag, trimmed, lineNumber);
      continue;
    }
    // (1a) Indented child of an open route → a leg (an edge from the prev stop).
    if (open.route && indent > open.route.indent) {
      const leg = parseLeg(trimmed, lineNumber);
      if (leg) open.route.route.legs.push(leg);
      continue;
    }
    // (1a') A `note` indented under a POI, region line or edge (#2215).
    const noteMatch = indent > 0 ? NOTE_RE.exec(trimmed) : null;
    const noteHost =
      open.poi && indent > open.poi.indent
        ? open.poi.poi
        : open.target && indent > open.target.indent
          ? open.target.el
          : null;
    if (noteMatch && noteHost) {
      const { note, last } = readNote(i, indent, noteMatch[1] ?? '');
      attachNote(noteHost, note);
      i = last;
      continue;
    }
    // (1b) Indented child of an open POI → hub edge or extra metadata.
    if (open.poi && indent > open.poi.indent) {
      const hub = trimmed.match(HUB_RE);
      if (hub) {
        const src = open.poi.poi.alias ?? poiName(open.poi.poi.pos);
        if (src) {
          const arr = classifyArrow(hub[1]!, lineNumber);
          const hubSplit = splitNameAndMeta(
            hub[2]!,
            registry(),
            aliasMap,
            undefined,
            undefined,
            undefined,
            MAP_PEEL
          );
          const { tags, meta } = partitionMeta(hubSplit.meta, tagGroupNames());
          edges.push({
            from: src,
            to: hubSplit.name.trim(),
            ...(arr.label !== undefined && { label: arr.label }),
            directed: arr.directed,
            style: arr.style,
            meta,
            tags,
            lineNumber,
          });
        }
        continue;
      }
      const split = splitNameAndMeta(
        trimmed,
        registry(),
        aliasMap,
        undefined,
        undefined,
        undefined,
        MAP_PEEL
      );
      if (Object.keys(split.meta).length && !split.name) {
        Object.assign(open.poi.poi.meta as Record<string, string>, split.meta);
        continue;
      }
      // A named child line with no arrow is a hub edge missing its glyph (the
      // POI-hub mirror of a malformed route leg). Error here rather than letting
      // it fall through and be silently reinterpreted as a top-level region.
      if (split.name) {
        const src =
          open.poi.poi.alias ?? poiName(open.poi.poi.pos) ?? 'the poi';
        pushError(
          lineNumber,
          `Malformed hub edge: "${trimmed}" — an indented line under a poi is an edge from "${src}" and needs an arrow glyph (\`-> dest\`, \`~> dest\`, or labeled \`-label-> dest\`). For a standalone place, declare it at the top level. (§24B.5)`
        );
        continue;
      }
      // not a recognized child → fall through after closing the POI
    }

    // Dedent / non-child line: close open blocks before classifying (gotcha).
    closeBlocks();

    const firstWord = trimmed.split(/\s+/)[0]!;

    // (2) Keyword lines. The chart frame first (#1827): `subtitle`, `source`,
    // `footnote`, `byline` — `source` and `footnote` replaced `caption`.
    if (parseChartFrameLine(result, raw, lineNumber, diagnostics)) continue;
    // Number format (§16.1.4, #3495): `format …` and `unit …` at column 1.
    // `locale` keeps its map meaning, the name scope (§24B.8).
    if (
      indent === 0 &&
      (firstWord === 'format' || firstWord === 'unit') &&
      parseNumberFormatLine(trimmed, lineNumber, result.directives, diagnostics)
    )
      continue;
    // A `note` with nothing to sit under (column 1, or under a line that takes
    // none) warns and is skipped with its body (#2215).
    const strayNote = NOTE_RE.exec(trimmed);
    if (strayNote) {
      const { last } = readNote(i, indent, strayNote[1] ?? '');
      // Column 1 is the one note error on every type (§1.15, #3506).
      diagnostics.push(
        indent === 0
          ? noteNotIndentedError(
              strayNote[1] ?? '',
              lineNumber,
              'poi, region or edge',
              false
            )
          : emit(MAP_DX.NOTE_NO_ANCHOR, lineNumber, {})
      );
      i = last;
      continue;
    }
    if (firstWord === 'tag') {
      handleTag(trimmed, lineNumber);
      continue;
    }
    if (
      DIRECTIVE_SET.has(firstWord) &&
      !trimmed.slice(firstWord.length).trimStart().startsWith(':')
    ) {
      handleDirective(
        firstWord,
        trimmed.slice(firstWord.length).trim(),
        lineNumber
      );
      continue;
    }
    if (firstWord === 'poi') {
      handlePoi(trimmed.slice(3).trim(), lineNumber, indent);
      continue;
    }
    if (firstWord === 'route') {
      handleRoute(trimmed.slice(5).trim(), lineNumber, indent);
      continue;
    }

    // (4) Edge line (contains a whitespace-delimited arrow / `--`).
    if (ARROW_SPLIT.test(' ' + trimmed + ' ') || ARROW_SPLIT.test(trimmed)) {
      const before = edges.length;
      handleEdges(trimmed, lineNumber);
      // A chain's note sits on its first edge.
      if (edges.length > before)
        open.target = { el: edges[before] as { note?: MapNote }, indent };
      continue;
    }

    // (5) Fallthrough → region-fill.
    const before = regions.length;
    handleRegion(trimmed, lineNumber);
    if (regions.length > before)
      open.target = { el: regions[before] as { note?: MapNote }, indent };
  }

  // Assign palette colors to bare (colorless) tag values (all groups known).
  finalizeAutoTagColors(tagGroups, palette);

  // ── Post-parse validation (all groups now known). ──
  validateTagGroupNames(tagGroups, pushWarning, (line, m) =>
    pushError(line, m)
  );
  // `active-tag <group>` must name a declared tag group — or, when any region
  // carries a value, the choropleth ramp, whose group name is the `region-heat`
  // label and otherwise `Value` (`map/layout.ts`, `VALUE_NAME`).
  //
  // This replaced a hand-rolled check that never admitted the ramp, so
  // `region-heat Sales` + `active-tag Sales` warned on a map that colours
  // correctly. It also compared ONLY against `tagAttrKey(g.name)` — the slug
  // the spec names for `active-tag` (§1.4) — while `map/layout.ts`
  // (`matchColorGroup`) matches the RAW name case-insensitively, so the check
  // and the renderer disagreed about a spaced group name. The shared helper
  // accepts both spellings, since both colour something somewhere.
  const activeTagWarning = activeTagNoMatchMessage(
    result.directives.activeTag,
    tagGroups,
    regions.some((r) => r.value !== undefined)
      ? // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty metric name also falls back to 'Value'
        [result.directives.regionMetric?.trim() || 'Value']
      : [],
    'the value ramp'
  );
  if (activeTagWarning) {
    pushWarning(
      activeTagOptionLine || 1,
      activeTagWarning,
      'W_ACTIVE_TAG_NO_MATCH'
    );
  }

  return result;

  // ──────────────────────────── handlers ────────────────────────────

  // Per-element numeric channel keys (decision #20). Each map element kind
  // accepts exactly ONE channel key — region `heat:`, point `size:`, edge `width:`.
  // The other two land in `meta` (all three are reserved) but are meaningless on
  // this element, so reject + drop them (§24B.10) rather than silently ignore.
  // CHANNEL_FOREIGN / CHANNEL_HINT live at module scope (this handler block sits
  // after `return result` and `const`s would be unreachable / in the TDZ here).
  function rejectForeignChannels(
    meta: Record<string, string>,
    own: 'heat' | 'size' | 'width',
    line: number
  ): void {
    for (const k of CHANNEL_FOREIGN[own]) {
      if (meta[k] !== undefined) {
        pushError(
          line,
          `\`${k}:\` is not a valid channel here — ${CHANNEL_HINT[own]} (§24B).`
        );
        delete meta[k];
      }
    }
    // The element's own channel: `size:` (marker radius) and `width:` (line
    // thickness) encode magnitude, so a negative value has no visual and is
    // rejected. `heat:` is a signed choropleth ramp (§24B.3) — negatives OK.
    if (own !== 'heat' && meta[own] !== undefined) {
      const n = Number(meta[own]);
      if (Number.isFinite(n) && n < 0) {
        diagnostics.push(
          emit(NEGATIVE_VALUE_DX, line, {
            value: n,
            label: `${own}: ${meta[own]}`,
            channel: own === 'size' ? 'marker sizes' : 'edge widths',
          })
        );
        delete meta[own];
      }
    }
  }

  function handleDirective(key: string, value: string, line: number): void {
    const d = result.directives;
    const dup = (have: unknown): void => {
      if (have !== undefined)
        pushWarning(line, `Duplicate directive "${key}" — last value wins.`);
    };
    switch (key) {
      case 'region-heat': {
        dup(d.regionMetric);
        // Up to two trailing colors name the choropleth ramp endpoints
        // (§24B.3): one ⇒ high hue over a neutral low; two ⇒ `low high`. The
        // label keeps the rest. `region-heat Sales ($M) green red` →
        // green→red ramp.
        const {
          label: rmLabel,
          low: rmLow,
          high: rmHigh,
        } = peelRampColors(value);
        d.regionMetric = rmLabel;
        if (rmHigh) d.regionMetricColor = rmHigh;
        if (rmLow) d.regionMetricLowColor = rmLow;
        break;
      }
      case 'scale': {
        // `scale diverging [<mid>]` (#1837): the region ramp splits at `mid`.
        // Any other form warns and keeps the one-way ramp.
        dup(d.regionScale);
        const m = value.match(/^diverging(?:\s+(-?\d+(?:\.\d+)?))?$/);
        const binned = parseBinnedScale(value, line);
        if (m) {
          d.regionScale = {
            kind: 'diverging',
            mid: m[1] !== undefined ? parseFloat(m[1]) : 0,
          };
        } else if (binned) {
          d.regionScale = binned;
        } else {
          diagnostics.push(emit(MAP_DX.SCALE_INVALID, line, { value }));
        }
        break;
      }
      case 'poi-size':
        dup(d.poiMetric);
        d.poiMetric = value;
        break;
      case 'flow-width':
        dup(d.flowMetric);
        d.flowMetric = value;
        break;
      case 'locale':
        dup(d.locale);
        d.locale = value;
        break;
      case 'active-tag':
        dup(d.activeTag);
        d.activeTag = value;
        activeTagOptionLine = line;
        break;
      // ── Cosmetic `no-*` opt-outs: bare flags, idempotent (mirror `no-legend`,
      //    no dup warning); each defaults the feature ON when absent. ──
      case 'no-title':
        d.noTitle = true;
        break;
      case 'no-legend':
        d.noLegend = true;
        break;
      // §1.9 universal — accepted so it doesn't parse as a region; map renders no
      // one-line header, so render.ts emits the "not supported" warning.
      case 'legend-inline':
        break;
      case 'no-coastline':
        d.noCoastline = true;
        break;
      case 'no-relief':
        d.noRelief = true;
        break;
      case 'no-context-labels':
        d.noContextLabels = true;
        break;
      case 'no-region-labels':
        d.noRegionLabels = true;
        break;
      case 'no-region-heat-value':
        d.noRegionValue = true;
        break;
      case 'no-notes':
        d.noNotes = true;
        break;
      case 'no-poi-labels':
        d.noPoiLabels = true;
        break;
      case 'no-colorize':
        d.noColorize = true;
        break;
      case 'no-cities':
        d.noCities = true;
        break;
      case 'no-cluster-pois':
        d.noClusterPois = true;
        break;
      // ── Clock channel (BL-122). Activation is the per-POI `clock` flag (see
      //    handlePoi); `hours`/`workweek` are the global availability window,
      //    stored raw and parsed at resolve. The removed `days` (#3430)
      //    names `workweek`. ──
      case 'hours':
        dup(d.clockHours);
        d.clockHours = value;
        break;
      case 'days':
        diagnostics.push(
          removedSpellingWarning(`days ${value}`.trim(), line, {
            suggestion: `workweek ${value}`.trim(),
          })
        );
        break;
      case 'workweek':
        dup(d.clockDays);
        d.clockDays = value;
        break;
    }
  }

  function handleTag(trimmed: string, line: number): void {
    const m = matchTagBlockHeading(trimmed);
    if (!m) {
      pushError(
        line,
        `Malformed tag declaration: "${trimmed}" — write 'tag <Group>' (optionally 'tag <Group> as <alias>'), e.g. 'tag Market as m', with indented 'Value color' entries below.`
      );
      return;
    }
    const group: Writable<TagGroup> = {
      name: m.name,
      ...(m.alias !== undefined && { alias: m.alias }),
      entries: [],
      lineNumber: line,
    };
    if (m.alias) aliasMap.set(m.alias.toLowerCase(), tagAttrKey(m.name));
    tagGroups.push(group);
    open.tag = group;
    // Inline form: `tag Market as m HQ indigo, Region teal` (R4).
    if (m.inlineValues?.length) {
      for (const seg of m.inlineValues) addTagEntry(group, seg.trim(), line);
      open.tag = null;
    }
  }

  function addTagEntry(
    group: Writable<TagGroup>,
    text: string,
    line: number
  ): void {
    const { text: clean, isDefault } = stripDefaultModifier(text);
    const { label: colorless, color } = extractColor(
      clean,
      palette,
      diagnostics,
      line
    );
    const label = peelUndrawnTreatments(colorless, 'map', diagnostics, line);
    // Bare value (no explicit color) → keep it; finalized at end of parse.
    const entries = group.entries;
    if (isDefault || entries.length === 0) group.defaultValue = label;
    entries.push({
      value: label,
      color: color ?? AUTO_TAG_COLOR_SENTINEL,
      lineNumber: line,
    });
  }

  function handleRegion(trimmed: string, line: number): void {
    if (AT_RE.test(trimmed))
      pushError(
        line,
        'Coordinates are positional, not `at:` — write region names bare and POIs as `poi <lat> <lon>`.'
      );
    const split = splitNameAndMeta(
      trimmed,
      registry(),
      aliasMap,
      undefined,
      diagnostics,
      line,
      MAP_PEEL
    );
    const { tags, meta } = partitionMeta(split.meta, tagGroupNames());
    rejectForeignChannels(meta, 'heat', line);
    let valueNum: number | undefined;
    const value = meta['heat'];
    if (value !== undefined) {
      delete meta['heat']; // lifted out of meta
      valueNum = parseNumberToken(value) ?? NaN;
      if (!Number.isFinite(valueNum)) {
        const hint = numberSymbolHint(value);
        pushError(
          line,
          `heat must be a number (got "${value}").${hint ? ` ${hint}` : ''}`
        );
        valueNum = undefined;
      }
    }
    // A region may carry BOTH a `heat:` and a tag value — they are two
    // selectable colouring dimensions (the legend flips between the heat ramp
    // and the tag group), so this is no longer warned (bivariate is handled).
    // Peel a trailing ISO scope token (§24B.8) — same qualifier POIs accept,
    // so `Georgia US-GA` / `Georgia US` can force the country-vs-state pick.
    let regionName = split.name;
    let regionScope: string | undefined;
    const rToks = regionName.split(/\s+/);
    const rLast = rToks[rToks.length - 1]!;
    if (rToks.length > 1 && SCOPE_RE.test(rLast)) {
      regionName = rToks.slice(0, -1).join(' ');
      regionScope = rLast;
    }
    const region: Writable<MapRegion> = {
      name: regionName,
      tags,
      meta,
      lineNumber: line,
    };
    if (regionScope !== undefined) region.scope = regionScope;
    if (valueNum !== undefined) region.value = valueNum;
    // §1.5 trailing color → flat categorical override fill (§24B.4).
    if (split.color) region.color = split.color;
    regions.push(region);
  }

  function handlePoi(rest: string, line: number, indent: number): void {
    if (AT_RE.test(rest))
      pushError(
        line,
        'Coordinates are positional, not `at:` — write `poi <lat> <lon>`.'
      );
    // BL-122 — peel a standalone `clock` flag before name/meta splitting so it
    // never corrupts a bare-coord `<lat> <lon>` parse or the alias. Lowercase,
    // whole word, position-independent, and tolerant of a stray comma the author
    // may put between it and other metadata (`poi LA clock, label: El Segundo`).
    // The valued `clock: <zone>` form is left for the meta parser — a `:` after
    // `clock` fails the trailing lookahead, so only the bare flag matches here.
    let clockFlag = false;
    rest = rest.replace(/(?<=^|[\s,])clock(?=[\s,]|$)/, () => {
      clockFlag = true;
      return '';
    });
    if (clockFlag) {
      // Commas before the first metadata colon were the flag's separators (a real
      // metadata comma follows a value) — collapse them to spaces; then tidy the
      // gap the removal left and any dangling leading/trailing delimiter.
      const colon = rest.indexOf(':');
      if (colon >= 0)
        rest = rest.slice(0, colon).replace(/,/g, ' ') + rest.slice(colon);
      rest = rest
        .replace(/^[\s,]+|[\s,]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    const split = splitNameAndMeta(
      rest,
      registry(),
      aliasMap,
      undefined,
      diagnostics,
      line,
      MAP_PEEL
    );
    const pos = parsePos(split.name, line);
    if (!pos) return; // error already pushed
    const { tags, meta } = partitionMeta(split.meta, tagGroupNames());
    rejectForeignChannels(meta, 'size', line);
    const label = meta['label']; // label lifted out of meta; `size:` (→ marker size) stays in meta
    if (label !== undefined) delete meta['label'];
    const poi: Writable<MapPoi> = { pos, tags, meta, lineNumber: line };
    // A card is requested by the bare `clock` flag OR the valued `clock: <zone>`
    // key — both mean "put a time card here" (the value, if any, is the zone).
    if (clockFlag || meta['clock'] !== undefined) poi.clock = true;
    if (split.alias) poi.alias = split.alias;
    if (label !== undefined) poi.label = label;
    // §1.5 trailing color → flat marker fill (§24B.5); wins over a tag color.
    if (split.color) poi.color = split.color;
    pois.push(poi);
    open.poi = { poi, indent };
  }

  function handleRoute(rest: string, line: number, indent: number): void {
    const split = rest
      ? splitNameAndMeta(
          rest,
          registry(),
          aliasMap,
          undefined,
          diagnostics,
          line,
          MAP_PEEL
        )
      : { name: '', meta: {} as Record<string, string>, alias: undefined };
    const pos = parsePos(split.name, line);
    if (!pos || (pos.kind === 'name' && !pos.name)) {
      pushError(
        line,
        'route needs an origin place — `route <origin>` then indented legs (`-> dest`); origin may be a city name, IATA code, or `<lat> <lon>`. (§24B)'
      );
      return;
    }
    const { tags, meta } = partitionMeta(split.meta, tagGroupNames());
    // The route header is a STOP (a point), so its marker uses the `size:` channel.
    rejectForeignChannels(meta, 'size', line);
    const originLabel = meta['label'];
    const originValue = meta['size'];
    // `style: arc` on the route header was removed (§24B.6): leg shape comes
    // solely from each leg's own arrow glyph (`-…->` straight, `~…~>` arc).
    if (meta['style'] !== undefined) {
      pushError(
        line,
        'route header no longer takes `style:` — set leg shape with the arrow glyph instead (`~…~>` for an arc leg, `-…->` for a straight one). (§24B.6)'
      );
    }
    const route: Writable<MapRoute> = {
      origin: pos,
      ...(split.alias !== undefined && { originAlias: split.alias }),
      ...(originLabel !== undefined && { originLabel }),
      ...(originValue !== undefined && { originValue }),
      originTags: tags,
      legs: [],
      lineNumber: line,
    };
    routes.push(route);
    open.route = { route, indent };
  }

  /** Parse one route body line into a leg: `<arrow> <destination> [keys]`. The
   *  arrow is REQUIRED and gives the leg label + shape (`-…->` straight, `~…~>`
   *  arc); `width:` is leg thickness; a tag colours the LINE (§24B.6);
   *  `label:`/`as` name the destination stop. A bare destination with no arrow,
   *  or an undirected (`--`/`~~`) glyph, is a parse error — a voyage always flows
   *  from the previous stop to the next (§24B.6). */
  function parseLeg(trimmed: string, line: number): MapRouteLeg | null {
    const m = trimmed.match(LEG_ARROW_RE);
    if (!m) {
      pushError(
        line,
        `Malformed route leg: "${trimmed}" — a leg needs an arrow glyph (\`-> dest\`, \`~> dest\`, or labeled \`-label-> dest\` / \`~label~> dest\`). (§24B.6)`
      );
      return null;
    }
    const arr = classifyArrow(m[1]!, line);
    // A route leg is always directional (prev stop → next), so the undirected
    // `--`/`~~` glyphs are meaningless here (they stay valid on free-form edges).
    if (!arr.directed) {
      pushError(
        line,
        `A route leg is directional — "${trimmed}" uses an undirected glyph; use \`-> \` (straight) or \`~> \` (arc). (§24B.6)`
      );
      return null;
    }
    const arrowStyle: 'straight' | 'arc' = arr.style;
    const label: string | undefined = arr.label;
    const rest = m[2]!;
    const split = splitNameAndMeta(
      rest,
      registry(),
      aliasMap,
      undefined,
      diagnostics,
      line,
      MAP_PEEL
    );
    const pos = parsePos(split.name, line) ?? {
      kind: 'name',
      name: split.name,
    };
    const { tags, meta } = partitionMeta(split.meta, tagGroupNames());
    // A leg is an edge → its thickness rides on the `width:` channel.
    rejectForeignChannels(meta, 'width', line);
    const value = meta['width'];
    const destLabel = meta['label'];
    // Leg shape comes solely from the leg's own arrow glyph (§24B.6) — the route
    // header `style:` was removed.
    return {
      ...(label !== undefined && { label }),
      style: arrowStyle,
      ...(value !== undefined && { value }),
      dest: pos,
      ...(split.alias !== undefined && { destAlias: split.alias }),
      ...(destLabel !== undefined && { destLabel }),
      tags, // colour the LINE (§24B.6); stop tags go on the poi line
      lineNumber: line,
    };
  }

  function handleEdges(trimmed: string, line: number): void {
    const parts = trimmed.split(ARROW_SPLIT);
    // parts = [ep0, tok0, ep1, tok1, ep2, ...]
    if (parts.length < 3) {
      // A bare tilde token at the end ("~~ junk ~~") is no arrow: it
      // has neither a dash nor a head, so the line is not an edge at all.
      const arrow = ARROW_SPLIT.exec(` ${trimmed} `)?.[1] ?? '';
      if (!/[->]/.test(arrow)) {
        const diag = unrecognizedLine(line, trimmed, {
          expected:
            "A map line is a region name, 'poi', 'route', an edge 'A -> B', a tag, or a known option.",
        });
        diagnostics.push(diag);
        result.error ??= formatDgmoError(diag);
        return;
      }
      pushError(
        line,
        `Malformed edge: "${trimmed}" — an edge is 'A -> B' (or 'A -label-> B', '~>' for arc, '--' undirected), both endpoints non-empty. (§24B)`
      );
      return;
    }
    const endpoints: string[] = [];
    const links: {
      label?: string;
      directed: boolean;
      style: 'straight' | 'arc';
    }[] = [];
    for (let k = 0; k < parts.length; k++) {
      if (k % 2 === 0) endpoints.push(parts[k]!.trim());
      else links.push(classifyArrow(parts[k]!, line));
    }
    // Trailing metadata rides on the final endpoint only (R5), and attaches to
    // the FINAL leg only — not broadcast to every leg of a chain (#7). A tag on
    // the line colours the LINE (§24B.6), so peel tags out of the meta here.
    const lastSplit = splitNameAndMeta(
      endpoints[endpoints.length - 1]!,
      registry(),
      aliasMap,
      undefined,
      undefined,
      undefined,
      MAP_PEEL
    );
    const { tags: lastTags, meta: splitMeta } = partitionMeta(
      lastSplit.meta,
      tagGroupNames()
    );
    // §1.10.2 (#3444): an edge reads `width:` and tag values. `heat:` and
    // `size:` pass on to the channel check below for its own message.
    const edgeRead = readEdgeMetadata(
      line,
      'map',
      lastSplit.name,
      splitMeta,
      (k) => k === 'width' || k === 'heat' || k === 'size',
      ['width']
    );
    diagnostics.push(...edgeRead.diagnostics);
    endpoints[endpoints.length - 1] = edgeRead.name;
    const lastMeta = edgeRead.metadata;
    // Edge thickness rides on the `width:` channel (§24B.6).
    rejectForeignChannels(lastMeta, 'width', line);
    for (let k = 0; k < links.length; k++) {
      const from = endpoints[k]!;
      const to = endpoints[k + 1]!;
      if (!from || !to) {
        pushError(
          line,
          `Edge has an empty endpoint: "${trimmed}" — both sides of the arrow need a place, e.g. 'Paris -> Berlin'. (§24B)`
        );
        continue;
      }
      const isLast = k === links.length - 1;
      const meta = isLast ? lastMeta : {};
      const tags = isLast ? lastTags : {};
      // Edge shape comes only from the arrow token (surface parsing removed).
      const style: 'straight' | 'arc' =
        links[k]!.style === 'arc' ? 'arc' : 'straight';
      edges.push({
        from,
        to,
        ...(links[k]!.label !== undefined && { label: links[k]!.label }),
        directed: links[k]!.directed,
        style,
        meta,
        tags,
        lineNumber: line,
      });
    }
  }

  function classifyArrow(
    tok: string,
    line: number
  ): { label?: string; directed: boolean; style: 'straight' | 'arc' } {
    if (tok === '--') return { directed: false, style: 'straight' };
    if (tok === '~~') return { directed: false, style: 'arc' };
    if (tok === '->') return { directed: true, style: 'straight' };
    if (tok === '~>') return { directed: true, style: 'arc' };
    // Labeled form: arrowhead iff it ends in `>`, arc iff it starts with `~`.
    // The label sits between the delimiters — drop 2 trailing chars for the
    // directed `…->`/`…~>`, 1 for the undirected `…-`/`…~`.
    const directed = tok.endsWith('>');
    const style: 'straight' | 'arc' = tok.startsWith('~') ? 'arc' : 'straight';
    const inner = directed ? tok.slice(1, -2) : tok.slice(1, -1);
    const lbl = parseInArrowLabel(inner, line);
    lbl.diagnostics.forEach((d) => diagnostics.push(d));
    return {
      ...(lbl.label !== undefined && { label: lbl.label }),
      directed,
      style,
    };
  }

  /** Resolve a name region into a PoiPos (coords | name+scope), or null on error. */
  function parsePos(nameRegion: string, line: number): PoiPos | null {
    const n = nameRegion.trim();
    if (COORD_RE.test(n)) {
      const [latS, lonS] = n.split(/\s+/);
      const lat = Number(latS);
      const lon = Number(lonS);
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        pushError(
          line,
          `Coordinates out of range: lat ${lat}, lon ${lon} (lat ∈ [-90,90], lon ∈ [-180,180]).`
        );
        return null;
      }
      return { kind: 'coords', lat, lon };
    }
    if (NUMERIC_LEAD_RE.test(n)) {
      pushError(
        line,
        `Malformed coordinates "${n}" — expected "<lat> <lon>" (two signed numbers).`
      );
      return null;
    }
    // peel a trailing ISO scope token (§24B.8)
    const toks = n.split(/\s+/);
    const last = toks[toks.length - 1]!;
    if (toks.length > 1 && SCOPE_RE.test(last)) {
      return { kind: 'name', name: toks.slice(0, -1).join(' '), scope: last };
    }
    return { kind: 'name', name: n };
  }
}

/** Split metadata into tag-values (declared tag-group keys) vs everything else
 *  (inert/reserved/score, kept verbatim — nothing dropped). A key is a tag iff
 *  it's a declared tag-GROUP name (so a tag alias colliding with a reserved word
 *  still resolves as a tag — #3), avoiding a hardcoded set that drifts from
 *  MAP_REGISTRY. */
function partitionMeta(
  meta: Record<string, string>,
  tagGroupNames: ReadonlySet<string>
): { tags: Record<string, string>; meta: Record<string, string> } {
  const tags: Record<string, string> = {};
  const inert: Record<string, string> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (tagGroupNames.has(k)) tags[k] = v;
    else inert[k] = v;
  }
  return { tags, meta: inert };
}

function poiName(pos: PoiPos): string | undefined {
  return pos.kind === 'name' ? pos.name : undefined;
}

/**
 * `binned <n>` (a class count, 2–9) or `binned <t1> <t2> …` (two or more
 * rising thresholds, at most 8 so classes stay ≤ 9) — #1988. Null otherwise.
 */
function parseBinnedScale(value: string, line: number): BinnedScale | null {
  const m = value.match(/^binned((?:\s+-?\d+(?:\.\d+)?)+)$/);
  if (!m) return null;
  const nums = m[1]!.trim().split(/\s+/).map(Number);
  if (nums.length === 1) {
    const n = nums[0]!;
    return Number.isInteger(n) &&
      n >= MAP_BINNED_MIN_CLASSES &&
      n <= MAP_BINNED_MAX_CLASSES
      ? { kind: 'binned', count: n, line }
      : null;
  }
  if (nums.length > MAP_BINNED_MAX_CLASSES - 1) return null;
  for (let i = 1; i < nums.length; i++)
    if (!(nums[i]! > nums[i - 1]!)) return null;
  return { kind: 'binned', thresholds: nums, line };
}
