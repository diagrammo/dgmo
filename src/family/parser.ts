// ============================================================
// Family Diagram (genealogy) — Parser
// ============================================================
//
// Grammar (source of truth: `docs/dgmo-language-spec.md` §32):
//   family [Title]
//   tag <Group> as <a> …            // optional tag groups (§1.3)
//   <Person> [metadata]             // standalone person (metadata carrier)
//   <PersonA> + <PersonB> [m: year] // union line (a couple)
//     <Child> [adopted] [metadata]  //   children indented underneath
//   <Person>                        // single parent = lone person + indented kids
//     <Child>
//
// There is NO `looksLikeFamily` content sniffer — the explicit `family` first
// line is required (recent-type convention). Detection is via `parseFirstLine`
// (ALL_CHART_TYPES) in the router.
//
// Union split (load-bearing): union-level metadata (`m`) is cut off the END
// FIRST via `cutUnionMetadata` (FAMILY_UNION_REGISTRY = only `m`), THEN ` + ` is
// split within the remaining NAME region only — so a ` + ` inside a quoted name
// (`"Anne + Jack"`) or inside a metadata value never mis-splits. Each side is a
// bare name (quote / `as`-alias / trailing color); per-side key:value metadata
// is NOT supported (declare persons standalone).

import { withPaletteLifted } from '../palettes/directive';
import type { ChartFrame } from '../utils/chart-frame-parse';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { emit, makeDgmoError, type DgmoError } from '../diagnostics';
import { FAMILY_DX } from './diagnostics';
import {
  measureIndent,
  parseFirstLine,
  splitNameAndMeta,
  cutUnionMetadata,
  peelTrailingColorName,
  tokenizeQuoteAware,
  stripQuotes,
  tryParseSharedOption,
  unknownLineWarning,
} from '../utils/parsing';
import { unknownMetadataKey } from '../language-rule-diagnostics';
import {
  FAMILY_PERSON_REGISTRY,
  FAMILY_UNION_REGISTRY,
  withTagAliases,
  isReservedKey,
} from '../utils/reserved-key-registry';
import { normalizeName, displayName } from '../utils/name-normalize';
import { AliasRegistry } from '../utils/alias-registry';
import { resolveColor, nord } from '../colors';
import {
  matchTagBlockHeading,
  addInlineTagValues,
  addTagEntryLine,
  finalizeAutoTagColors,
  tagAttrKey,
  activeTagNoMatchMessage,
  type TagGroup,
} from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import type { PaletteColors } from '../palettes';
import { buildCoupleQuotient } from './couple-rank';
import type {
  ParsedFamily,
  FamilyPerson,
  FamilyUnion,
  FamilyChild,
  FamilySex,
} from './types';
import { normalizeLineSeparators } from '../utils/line-separators';
import { ownValue } from '../utils/own-key';

/** Mutable person accumulator (frozen into FamilyPerson at the end). */
interface MutablePerson {
  id: string;
  label: string;
  sex: FamilySex;
  metadata: Record<string, string>;
  color?: string;
  tagMetadata: Record<string, string>;
  placeholder?: boolean;
  lineNumber: number;
}

function normKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Quote-aware split of a union name region on standalone ` + ` tokens. */
function splitUnionSides(nameRegion: string): string[] {
  const tokens = tokenizeQuoteAware(nameRegion);
  const sides: string[] = [];
  let cur: string[] = [];
  for (const tok of tokens) {
    if (tok === '+') {
      sides.push(cur.join(' '));
      cur = [];
    } else {
      cur.push(tok);
    }
  }
  sides.push(cur.join(' '));
  return sides;
}

// cspell:ignore generatons -- the typo the warning below exists to catch
/** Family's own keywords, for the did-you-mean on a misspelled one (#2503). */
const FAMILY_DIRECTIVES: readonly string[] = [
  'generations',
  'highlight',
  'active-tag',
  'no-daggers',
];

/**
 * Family-specific top-level directives (not generic shared options):
 *   `highlight <name>` — dim everyone outside the named person's bloodline
 *   `generations`      — draw the Roman-numeral generation gutter
 * Returns the captured key/value, or null when the line is not a family option.
 */
function matchFamilyOption(
  line: string
): { key: string; value: string } | null {
  const h = line.match(/^highlight\s+(.+)$/i);
  if (h) return { key: 'highlight', value: h[1]!.trim() };
  if (/^generations$/i.test(line)) return { key: 'generations', value: 'true' };
  // Pick which tag group colours the cards. Written by the app when a legend
  // pill is clicked, so export and share links draw the same group.
  const at = line.match(/^active-tag\s+(.+)$/i);
  if (at) return { key: 'active-tag', value: at[1]!.trim() };
  // Turn off the deceased dagger (†) marker.
  if (/^no-daggers$/i.test(line)) return { key: 'no-daggers', value: 'true' };
  return null;
}

export function parseFamily(
  content: string,
  palette?: PaletteColors
): ParsedFamily {
  // The app's previews call this on raw source, so the palette block must be
  // lifted here, or its `accent #0d7680` rows read as names with a bad
  // colour (#2110, #3422).
  return withPaletteLifted(content, (lifted) =>
    parseFamilyRaw(lifted, palette)
  );
}

function parseFamilyRaw(
  content: string,
  palette?: PaletteColors
): ParsedFamily {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const diagnostics: DgmoError[] = [];
  const persons = new Map<string, MutablePerson>();
  const unions: FamilyUnion[] = [];
  const tagGroups: Writable<TagGroup>[] = [];
  const options: Record<string, string> = {};
  let activeTagLine = 0;

  const rawLines = content.split('\n');

  // ── First line: chart type + title ──────────────────────────
  let title: string | undefined;
  let titleLineNumber: number | undefined;
  let startIdx = 0;
  for (let i = 0; i < rawLines.length; i++) {
    const t = rawLines[i]!.trim();
    if (!t || t.startsWith('//')) continue;
    const fl = parseFirstLine(rawLines[i]!);
    if (fl?.chartType === 'family') {
      title = fl.title;
      titleLineNumber = i + 1;
    }
    startIdx = i + 1;
    break;
  }

  // ── Pass 1: tag groups + bare options (top-level, before content) ──
  const metaAliasMap = new Map<string, string>();
  const aliasKeys = new Set<string>();
  let currentTagGroup: Writable<TagGroup> | null = null;
  let sawContent = false;
  const frameHolder: { frame?: ChartFrame } = {};
  const frameLines = new Set<number>();
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(frameHolder, rawLines, diagnostics);
  for (let i = startIdx; i < rawLines.length; i++) {
    const raw = rawLines[i]!;
    const lineNum = i + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    const indent = measureIndent(raw);

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    // Read here, anywhere in the file; pass 2 skips these lines.
    if (parseChartFrameLine(frameHolder, raw, lineNum, diagnostics)) {
      frameLines.add(lineNum);
      currentTagGroup = null;
      continue;
    }

    const tagMatch = matchTagBlockHeading(trimmed);
    if (tagMatch && indent === 0 && !sawContent) {
      const newGroup: Writable<TagGroup> = {
        name: tagMatch.name,
        ...(tagMatch.alias !== undefined && { alias: tagMatch.alias }),
        entries: [],
        lineNumber: lineNum,
      };
      currentTagGroup = newGroup;
      const attr = tagAttrKey(tagMatch.name);
      metaAliasMap.set(normKey(tagMatch.name), attr);
      aliasKeys.add(normKey(tagMatch.name));
      if (tagMatch.alias) {
        metaAliasMap.set(normKey(tagMatch.alias), attr);
        aliasKeys.add(normKey(tagMatch.alias));
      }
      if (tagMatch.inlineValues) {
        addInlineTagValues(
          newGroup,
          tagMatch.inlineValues,
          palette,
          diagnostics,
          lineNum
        );
      }
      tagGroups.push(newGroup);
      continue;
    }
    if (currentTagGroup && indent > 0 && !sawContent) {
      addTagEntryLine(currentTagGroup, trimmed, palette, diagnostics, lineNum);
      continue;
    }
    if (indent === 0) currentTagGroup = null;

    // Family directives (`highlight <name>`, `generations`).
    if (indent === 0) {
      const fam = matchFamilyOption(trimmed);
      if (fam) {
        options[fam.key] = fam.value;
        if (fam.key === 'active-tag') activeTagLine = lineNum;
        continue;
      }
    }

    // Bare shared options (solid-fill, no-title, …).
    if (indent === 0 && tryParseSharedOption(trimmed, options)) continue;

    // A misspelled directive (`generatons`) is read as a person — say so
    // (#2503).
    if (indent === 0 && !tagMatch) {
      const typo = unknownLineWarning(trimmed, lineNum, FAMILY_DIRECTIVES, {
        directiveRegion: !sawContent,
        readAs: 'a person',
      });
      if (typo) diagnostics.push(typo);
    }

    // First real content line ends tag/option collection.
    if (indent === 0 && !tagMatch) sawContent = true;
  }

  const personRegistry = withTagAliases(FAMILY_PERSON_REGISTRY, aliasKeys);
  const tagAttrKeys = new Set(tagGroups.map((g) => tagAttrKey(g.name)));

  // ── Person get-or-create + metadata merge ───────────────────
  // Person aliases (§2A): case-sensitive alias → the person's label, policed.
  const personAliases = new AliasRegistry();
  const getPerson = (rawName: string, lineNum: number): MutablePerson => {
    const aliasHit = personAliases.resolve(rawName, lineNum);
    if (aliasHit === undefined) personAliases.noteCanonical(rawName, lineNum);
    const id = normalizeName(aliasHit ?? rawName);
    let p = persons.get(id);
    if (!p) {
      p = {
        id,
        label: displayName(rawName),
        sex: 'unknown',
        metadata: {},
        tagMetadata: {},
        lineNumber: lineNum,
      };
      persons.set(id, p);
    }
    return p;
  };

  /** Apply parsed metadata/color to a person, splitting fixed vs tag vs unknown. */
  const applyMeta = (
    p: MutablePerson,
    meta: Record<string, string>,
    color: string | undefined,
    lineNum: number
  ): void => {
    if (color !== undefined && p.color === undefined) p.color = color;
    for (const [k, v] of Object.entries(meta)) {
      if (k === 'sex') {
        const s = v.trim().toLowerCase();
        const sex: FamilySex = s === 'm' ? 'm' : s === 'f' ? 'f' : 'unknown';
        if (sex !== 'unknown' && p.sex === 'unknown') p.sex = sex;
        continue;
      }
      if (tagAttrKeys.has(k)) {
        p.tagMetadata[k] = v;
        continue;
      }
      if (isReservedKey(FAMILY_PERSON_REGISTRY, k)) {
        const prev = ownValue(p.metadata, k);
        if (prev !== undefined && prev !== v) {
          diagnostics.push(
            emit(FAMILY_DX.DUPLICATE_METADATA, lineNum, {
              key: k,
              old: prev,
              new: v,
            })
          );
          continue; // keep first
        }
        p.metadata[k] = v;
        continue;
      }
      diagnostics.push(
        unknownMetadataKey(lineNum, k, {
          candidates: [...FAMILY_PERSON_REGISTRY.keys, ...tagAttrKeys],
        })
      );
    }
  };

  /**
   * Parse a person reference (one union side, a child, or a standalone person).
   * Returns the person + whether the line carried a trailing `adopted` token.
   * `allowAdopted` gates the adoption strip to child lines only.
   */
  const parsePersonRef = (
    segment: string,
    lineNum: number,
    allowAdopted: boolean
  ): { person: MutablePerson; adopted: boolean } => {
    let adopted = false;
    let seg = segment;
    // A child line may END in a bare `adopted` token AFTER its metadata
    // (`Ned b: 1705, sex: m adopted`, spec §32.5). Peel it off the whole segment
    // BEFORE splitNameAndMeta — otherwise it is swallowed into the last metadata
    // value (occupation/sex) and never registers. The name-region peel below
    // still handles the leading form (`Anna adopted, sex: f`).
    if (allowAdopted) {
      const toks = tokenizeQuoteAware(seg);
      if (toks.length >= 2 && toks[toks.length - 1] === 'adopted') {
        adopted = true;
        seg = toks.slice(0, -1).join(' ');
      }
    }
    const {
      name,
      meta,
      color: rawColor,
      alias,
    } = splitNameAndMeta(
      seg,
      personRegistry,
      metaAliasMap,
      palette,
      diagnostics,
      lineNum
    );
    let cleanName = name.replace(/,\s*$/, '').trim();
    let color = rawColor;
    if (allowAdopted) {
      const toks = tokenizeQuoteAware(cleanName);
      if (
        toks.length >= 2 &&
        toks[toks.length - 1] === 'adopted' // unquoted bare token
      ) {
        adopted = true;
        cleanName = toks.slice(0, -1).join(' ');
        // Re-peel a color that sat before `adopted` (`Carol red adopted`). Use
        // the RAW-name peel so `color` stays a raw name (the FamilyPerson.color
        // contract), matching the `Carol adopted red` path — not a resolved hex.
        const re = peelTrailingColorName(cleanName);
        if (re.colorName !== undefined) {
          cleanName = re.label;
          color ??= re.colorName;
        }
      }
    }
    // An unknown `key:` that splitNameAndMeta did NOT cut (not a reserved key)
    // lingers in the name region — warn and trim it off (skip quoted names).
    // Only when the key sits AFTER a name (index > 0); a leading `word:` at
    // index 0 would erase the whole name, so leave it intact as a literal name.
    if (!/^["']/.test(cleanName)) {
      const um = cleanName.match(/\b([A-Za-z][\w-]*)\s*:/);
      if (
        um?.index !== undefined &&
        um.index > 0 &&
        !isReservedKey(personRegistry, um[1]!.toLowerCase())
      ) {
        diagnostics.push(
          unknownMetadataKey(lineNum, um[1]!.toLowerCase(), {
            candidates: [...FAMILY_PERSON_REGISTRY.keys, ...tagAttrKeys],
          })
        );
        cleanName = cleanName.slice(0, um.index).trim();
      }
    }
    cleanName = stripQuotes(cleanName.trim());
    // Anonymous `?` placeholder: each `?` is a DISTINCT person (never merged by
    // name), so a unique synthetic id — an unknown grandparent and an unknown
    // spouse must not collapse into one card.
    if (cleanName === '?') {
      const ph: MutablePerson = {
        id: `?#${++placeholderSeq}`,
        label: '?',
        sex: 'unknown',
        metadata: {},
        tagMetadata: {},
        placeholder: true,
        lineNumber: lineNum,
      };
      persons.set(ph.id, ph);
      return { person: ph, adopted };
    }
    const person = getPerson(cleanName, lineNum);
    if (alias !== undefined)
      personAliases.declare(alias, person.label, lineNum);
    applyMeta(person, meta, color, lineNum);
    return { person, adopted };
  };

  // ── Pass 2: content (persons, unions, children) ─────────────
  // Scope stack: each entry is a union/person whose indented lines are its
  // children. A person-scope creates its single-parent union lazily on first
  // child (so a childless standalone person never spawns an empty union).
  interface Scope {
    indent: number;
    personId?: string; // person-scope (potential single parent)
    unionId?: string; // union-scope (children attach here)
    singleParentUnionId?: string; // lazily created for a person-scope
  }
  const stack: Scope[] = [];
  let unionSeq = 0;
  let placeholderSeq = 0;
  const unionById = new Map<string, Writable<FamilyUnion>>();

  const makeUnion = (
    parents: string[],
    metadata: Record<string, string>,
    lineNum: number,
    divorced = false
  ): Writable<FamilyUnion> => {
    const u: Writable<FamilyUnion> = {
      id: `u${unionSeq++}`,
      parents,
      metadata,
      children: [] as FamilyChild[],
      ...(divorced && { divorced: true }),
      lineNumber: lineNum,
    };
    unions.push(u);
    unionById.set(u.id, u);
    return u;
  };

  const attachChild = (
    parentScope: Scope,
    childId: string,
    adopted: boolean,
    lineNum: number
  ): void => {
    let unionId = parentScope.unionId;
    if (!unionId) {
      // person-scope → lazily create its single-parent union.
      if (!parentScope.singleParentUnionId) {
        const u = makeUnion([parentScope.personId!], {}, lineNum);
        parentScope.singleParentUnionId = u.id;
      }
      unionId = parentScope.singleParentUnionId;
    }
    const u = unionById.get(unionId)!;
    u.children.push({ personId: childId, adopted });
  };

  let inTagBlock = false;
  for (let i = startIdx; i < rawLines.length; i++) {
    const raw = rawLines[i]!;
    const lineNum = i + 1;
    let trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    const cIdx = trimmed.indexOf(' //');
    if (cIdx > 0) trimmed = trimmed.slice(0, cIdx).trim();
    if (!trimmed) continue;
    const indent = measureIndent(raw);

    if (frameLines.has(lineNum)) continue;

    // Skip pass-1 declarations (tags + bare options).
    if (indent === 0 && matchTagBlockHeading(trimmed)) {
      inTagBlock = true;
      continue;
    }
    if (indent === 0) inTagBlock = false;
    if (inTagBlock && indent > 0) continue;
    if (indent === 0 && matchFamilyOption(trimmed)) continue;
    if (indent === 0 && tryParseSharedOption(trimmed, {})) continue;

    // Pop scopes shallower-or-equal to this line's indent.
    while (stack.length && stack[stack.length - 1]!.indent >= indent) {
      stack.pop();
    }
    const parentScope = stack.length ? stack[stack.length - 1]! : null;

    // A child line indented with no scope above → error (but still register the
    // person so downstream refs resolve).
    // Divorce: a union line may end in a bare `divorced` token (`A + B m: 1980
    // divorced` or `A + B divorced`). Peel it off the whole line BEFORE the
    // metadata cut / ` + ` split — it is union-level, sits after any `m:`, and
    // only applies to a line that actually joins two people (has a spaced `+`).
    let divorced = false;
    if (/\s\+\s/.test(trimmed) && /(?<!\s)\s+divorced$/i.test(trimmed)) {
      divorced = true;
      trimmed = trimmed.replace(/(?<!\s)\s+divorced$/i, '').trimEnd();
    }
    // Detect union vs person: cut union-level metadata FIRST, then split ` + `.
    const cut = cutUnionMetadata(trimmed, FAMILY_UNION_REGISTRY);
    const nameRegion = cut < 0 ? trimmed : trimmed.slice(0, cut).trimEnd();
    const metaRegion = cut < 0 ? '' : trimmed.slice(cut);
    const rawSides = splitUnionSides(nameRegion);
    const hadPlus = rawSides.length >= 2;
    // Empty operands (`Anne +`, `+ Bob`, `A + + B`) never become phantom
    // persons — drop the blanks, then decide on the REAL operand count.
    const sides = rawSides.map((s) => s.trim()).filter((s) => s !== '');

    if (hadPlus && sides.length >= 2) {
      // ── Union line ──
      let parentSides = sides;
      if (sides.length > 2) {
        diagnostics.push(
          emit(FAMILY_DX.TOO_MANY_PARENTS, lineNum, {
            count: sides.length,
            line: nameRegion,
          })
        );
        parentSides = sides.slice(0, 2);
      }
      const unionMeta: Record<string, string> = {};
      if (metaRegion) {
        const { meta } = splitNameAndMeta(
          metaRegion,
          withTagAliases(FAMILY_UNION_REGISTRY, new Set()),
          new Map(),
          palette,
          diagnostics,
          lineNum
        );
        for (const [k, v] of Object.entries(meta)) {
          if (k === 'm') unionMeta['m'] = v;
          else
            diagnostics.push(
              unknownMetadataKey(lineNum, k, {
                candidates: [...FAMILY_UNION_REGISTRY.keys],
              })
            );
        }
      }
      const parentPersons = parentSides.map(
        (s) => parsePersonRef(s, lineNum, false).person
      );
      if (
        parentPersons.length === 2 &&
        parentPersons[0]!.id === parentPersons[1]!.id
      ) {
        diagnostics.push(
          emit(FAMILY_DX.SELF_UNION, lineNum, {
            name: parentPersons[0]!.label,
          })
        );
      }
      // If this union is nested under a scope, the LEFT parent descends from it
      // (bloodline-left convention). Flat remarriage needs no nesting.
      if (parentScope) {
        attachChild(parentScope, parentPersons[0]!.id, false, lineNum);
      }
      const u = makeUnion(
        parentPersons.map((p) => p.id),
        unionMeta,
        lineNum,
        divorced
      );
      stack.push({ indent, unionId: u.id });
    } else if (hadPlus) {
      // ── Malformed union: a `+` with a blank side (`Anne +`, `+ Bob`) ──
      diagnostics.push(
        emit(FAMILY_DX.MISSING_OPERAND, lineNum, { line: nameRegion })
      );
      // Best effort: if a single real operand remains, keep it as a person so
      // any indented children still attach; otherwise skip the line entirely.
      if (sides.length === 1) {
        const isChild = parentScope !== null;
        const { person, adopted } = parsePersonRef(sides[0]!, lineNum, isChild);
        if (parentScope) attachChild(parentScope, person.id, adopted, lineNum);
        stack.push({ indent, personId: person.id });
      }
    } else {
      // ── Person line (standalone, child, or single parent) ──
      const isChild = parentScope !== null;
      const { person, adopted } = parsePersonRef(trimmed, lineNum, isChild);
      if (parentScope) {
        attachChild(parentScope, person.id, adopted, lineNum);
      } else if (indent > 0) {
        // Indented but no scope above → orphaned child.
        diagnostics.push(emit(FAMILY_DX.CHILD_OUTSIDE_UNION, lineNum, {}));
      }
      // Push as a scope so its own indented children (single-parent) attach.
      stack.push({ indent, personId: person.id });
    }
  }

  finalizeAutoTagColors(tagGroups, palette);

  // Synthesize a first-class "Sex" tag group when any `sex:` is defined, so sex
  // colouring flows through the STANDARD tag-group legend framework (pills,
  // active capsule, hover-dim) exactly like a user tag group — instead of a
  // bespoke sex legend. It's inserted FIRST so it is the default-active group.
  const SEX_META: Record<
    FamilySex,
    [label: string, colorName: string, hex: string]
  > = {
    m: ['Male', 'blue', nord.nord10],
    f: ['Female', 'purple', nord.nord15],
    unknown: ['Unknown', 'gray', nord.nord3],
  };
  const anySex = [...persons.values()].some((p) => p.sex !== 'unknown');
  if (anySex) {
    const present = new Set([...persons.values()].map((p) => p.sex));
    const order: FamilySex[] = ['m', 'f', 'unknown'];
    const entries = order
      .filter((s) => present.has(s))
      .map((s) => {
        const [label, colorName, fallback] = SEX_META[s];
        return {
          value: label,
          color: resolveColor(colorName, palette) ?? fallback,
          lineNumber: 0,
        };
      });
    // Tag every person with its sex label so hover-dim + active colouring work
    // (unknowns match the Unknown entry, not the default).
    for (const p of persons.values()) p.tagMetadata['sex'] = SEX_META[p.sex][0];
    const sexGroup: Writable<TagGroup> = {
      name: 'Sex',
      entries,
      defaultValue: entries[0]!.value,
      lineNumber: 0,
    };
    tagGroups.unshift(sexGroup);
  }

  // Freeze persons.
  const frozenPersons = new Map<string, FamilyPerson>();
  for (const [id, p] of persons) {
    frozenPersons.set(id, {
      id: p.id,
      label: p.label,
      sex: p.sex,
      metadata: p.metadata,
      ...(p.color !== undefined && { color: p.color }),
      tagMetadata: p.tagMetadata,
      ...(p.placeholder && { placeholder: true }),
      lineNumber: p.lineNumber,
    });
  }

  // ── Resolve the `highlight` target to a canonical id (or warn) ──
  // A `highlight <name>` that matches no person emits a warning and is dropped
  // so layout dims nothing; a match is rewritten to the canonical id for layout.
  if (options['highlight']) {
    const norm = normalizeName(options['highlight']);
    const aliased = personAliases.lookup(options['highlight']);
    const hit =
      aliased !== undefined
        ? normalizeName(aliased)
        : frozenPersons.has(norm)
          ? norm
          : undefined;
    if (hit) {
      options['highlight'] = hit;
    } else {
      diagnostics.push(
        emit(FAMILY_DX.HIGHLIGHT_UNKNOWN, 0, { name: options['highlight'] })
      );
      delete options['highlight'];
    }
  }

  // ── `active-tag` must name a declared group (warn, never error) ──
  const activeTagWarning = activeTagNoMatchMessage(
    options['active-tag'],
    tagGroups
  );
  if (activeTagWarning) {
    diagnostics.push(
      makeDgmoError(
        activeTagLine || 1,
        activeTagWarning,
        'warning',
        'W_ACTIVE_TAG_NO_MATCH'
      )
    );
  }

  // ── Birth / death years: plausible-but-odd data is a warning, the person still
  // draws (a 3000 year may be a fantasy tree). #2509 ──
  const maxYear = new Date().getFullYear() + 1;
  const yearOf = (v: string | undefined): number | 'bad' | undefined => {
    if (v === undefined) return undefined;
    const m = v.match(/-?\d+/);
    return m ? parseInt(m[0], 10) : 'bad';
  };
  for (const person of frozenPersons.values()) {
    const b = yearOf(person.metadata['b']);
    const d = yearOf(person.metadata['d']);
    const odd = (key: string, y: number | 'bad'): string | undefined =>
      y === 'bad'
        ? `'${person.label}' has ${key}: ${person.metadata[key]}, which is not a year.`
        : y < 1 || y > maxYear
          ? `'${person.label}' has ${key}: ${y}, outside the years 1 to ${maxYear}.`
          : undefined;
    const reasons: string[] = [];
    if (b !== undefined && odd('b', b)) reasons.push(odd('b', b)!);
    if (d !== undefined && odd('d', d)) reasons.push(odd('d', d)!);
    if (typeof b === 'number' && typeof d === 'number' && d < b) {
      reasons.push(`'${person.label}' died (${d}) before being born (${b}).`);
    }
    for (const reason of reasons) {
      diagnostics.push(
        emit(FAMILY_DX.IMPLAUSIBLE_YEAR, person.lineNumber, { reason })
      );
    }
  }

  // ── Ancestry cycle = quotient cycle (fatal; renderer bails on error) ──
  let error: string | null = null;
  const quotient = buildCoupleQuotient(frozenPersons, unions);
  if (quotient.cycle) {
    const diag = emit(FAMILY_DX.ANCESTRY_CYCLE, 0, {});
    diagnostics.push(diag);
    error = diag.message;
  }

  diagnostics.push(...personAliases.finish());
  return {
    ...(title !== undefined && { title }),
    ...(titleLineNumber !== undefined && { titleLineNumber }),
    persons: frozenPersons,
    unions,
    tagGroups,
    options,
    diagnostics,
    ...(frameHolder.frame && { frame: frameHolder.frame }),
    error,
  };
}
