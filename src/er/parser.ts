import { resolveColorWithDiagnostic } from '../colors';
import {
  chainedArrows,
  flatArrow,
  readEdgeMetadata,
  unrecognizedLine,
} from '../language-rule-diagnostics';
import { withPaletteLifted } from '../palettes/directive';
import type { PaletteColors } from '../palettes';
import { AliasRegistry } from '../utils/alias-registry';
import {
  formatDgmoError,
  makeDgmoError,
  NAME_DIAGNOSTIC_CODES,
  nameMergedMessage,
  suggest,
} from '../diagnostics';
import { ER_REGISTRY, withTagAliases } from '../utils/reserved-key-registry';
import { validateLabelCharacters } from '../utils/arrows';
import { normalizeName, displayName } from '../utils/name-normalize';
import {
  measureIndent,
  extractColor,
  splitNameAndMeta,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  tryParseSharedOption,
  stripQuotes,
  tokenizeQuoteAware,
  warnUnknownMetaKeys,
  peelAsAlias,
  BARE_NAME_START,
} from '../utils/parsing';
import {
  matchTagBlockHeading,
  validateTagValues,
  validateTagGroupNames,
  stripDefaultModifier,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  tagAttrKey,
  activeTagNoMatchMessage,
} from '../utils/tag-groups';
import { peelTagTreatments } from '../utils/tag-groups';
import type { TagGroup } from '../utils/tag-groups';
import { treatmentRules } from '../utils/tag-treatments';
import { tryCollectNote, resolveNotes, type DiagramNote } from '../utils/notes';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import type {
  ParsedERDiagram,
  ERTable,
  ERConstraint,
  ERCardinality,
} from './types';

// ============================================================
// Helpers
// ============================================================

function tableId(name: string): string {
  return normalizeName(name);
}

// ============================================================
// Regex patterns
// ============================================================

// Table declaration: `name`, `name color` (trailing-token §1.5), or
// `name | key: value`. Multi-word names allowed; quote `"name with reserved
// chars"` if the name contains pipe / paren / colon. Captures:
//   1: quoted-name content (without surrounding quotes), or undefined
//   2: bare-name (trimmed at call site), or undefined
//   3: trailing-token color (recognized palette word), or undefined
//   4: pipe metadata (without leading `|`), or undefined
const TABLE_DECL_RE = new RegExp(
  String.raw`^(?:"([^"]+)"|(${BARE_NAME_START}[^|":(]*?))(?<!\s)(?:\s+(red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white))?(?:\s*\|(.+))?$`,
  'u'
);

// Column: name [type] [constraints...]  — space-separated, no colon, no brackets
// First token is always the name. Second token is the type if it's not a constraint keyword.
// Remaining tokens are constraint keywords (pk, fk, unique, nullable).
// Handled programmatically, not with a single regex.

// Indented relationship: 1-* target, 1--* target, or 1-label-* target / 1--label--* target
// Target name accepts multi-word + quoted form per Universal Name Handling.
const INDENT_REL_RE = new RegExp(
  String.raw`^([1*?])-{1,2}(?:(.+?)-{1,2})?([1*?])\s+(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s*$`,
  'u'
);

/** A cardinality standing alone in a target: a chain's second leg. */
const ER_CARD_IN_TEXT_RE = /^[1*?]-.*?\s[1*?]-{1,2}(?:\S*?-{1,2})?[1*?]\s/;

// A relationship written flat, after its source table name: `ships 1--* crew`,
// `ships 1-aboard-* Dr. Smith`. Captures: [1]=qSrc [2]=bareSrc. Only ever
// refused (§1.7).
const FLAT_REL_RE = new RegExp(
  String.raw`^(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s+[1*?]-{1,2}(?:.+?-{1,2})?[1*?]\s+\S`,
  'u'
);

// Constraint keywords
const CONSTRAINT_MAP: Record<string, ERConstraint> = {
  pk: 'pk',
  fk: 'fk',
  unique: 'unique',
  nullable: 'nullable',
};

// Known options (space-separated, no colon)
const KNOWN_OPTIONS = new Set(['notation', 'active-tag']);

// ============================================================
// Cardinality parsing
// ============================================================

/**
 * Parse a cardinality side token (symbolic only: "1", "*", "?").
 */
function parseCardSide(token: string): ERCardinality | null {
  if (token === '1' || token === '*' || token === '?') return token;
  return null;
}

/**
 * Try to parse a relationship line with symbolic cardinality.
 *
 * Supported form (no colon before label):
 *   tableName 1--* tableName label
 *   tableName 1-* tableName label
 *   tableName ?--1 tableName
 */
// Top-level relationship (symbolic): SourceName 1--* TargetName [label]
// Both names accept quoted or multi-word bare form.
const REL_SYMBOLIC_RE = new RegExp(
  String.raw`^(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s+([1*?])\s*-{1,2}\s*([1*?])\s+(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?:(?<!\s)\s+(.+))?$`,
  'u'
);

/** Detects keyword cardinality forms to emit helpful error */
const REL_KEYWORD_RE = new RegExp(
  String.raw`^(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s+(one|many|zero)[- ]to[- ](one|many|zero)\s+(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?:(?<!\s)\s+(.+))?$`,
  'iu'
);

const KEYWORD_TO_SYMBOL: Record<string, string> = {
  one: '1',
  many: '*',
  zero: '?',
};

/** Keyword cardinality (`ships one-to-many crew`): an error naming the
 * symbolic form. True when the line was one. */
function keywordCardinality(
  trimmed: string,
  lineNumber: number,
  pushError: (line: number, message: string) => void
): boolean {
  // Keyword / natural: produce helpful error with symbolic suggestion.
  // Captures: [1]=qSrc [2]=bareSrc [3]=fromKw [4]=toKw [5]=qTarget [6]=bareTarget [7]=label
  const kw = trimmed.match(REL_KEYWORD_RE);
  if (kw) {
    const sourceName = (kw[1] ?? kw[2] ?? '').trim();
    const targetName = (kw[5] ?? kw[6] ?? '').trim();
    // Groups 3 and 4 are non-optional in REL_KEYWORD_RE — always defined on match.
    const fromKw = kw[3]!;
    const toKw = kw[4]!;
    const fromSym = ownValue(KEYWORD_TO_SYMBOL, fromKw.toLowerCase()) ?? fromKw;
    const toSym = ownValue(KEYWORD_TO_SYMBOL, toKw.toLowerCase()) ?? toKw;
    pushError(
      lineNumber,
      `Use symbolic cardinality (1--*, ?--1, *--*) instead of "${fromKw}-to-${toKw}". Example: ${sourceName} ${fromSym}--${toSym} ${targetName}`
    );
    return true;
  }

  return false;
}

// ============================================================
// Column parser (space-separated: name [type] [constraints...])
// ============================================================

/**
 * Outcome of reading one indented line as a column.
 *
 * A failure carries WHY, because the caller has to say so. This used to return
 * a bare `null` and the caller dropped it silently, which meant a single
 * mistyped constraint deleted the whole column from the picture with no parse
 * error, no warning, and a zero exit code — `fk, nullable` (comma) cost five
 * columns on a real diagram, including both foreign keys on one table, and the
 * shipped ER example carried the same line and lost a column in its own output.
 * A diagram that renders looks finished, so silence here is the worst available
 * behaviour.
 */
type ColumnParse =
  | { ok: true; name: string; type?: string; constraints: ERConstraint[] }
  | { ok: false; reason: 'not-a-column' }
  | { ok: false; reason: 'unknown-token'; name: string; token: string };

function parseColumn(trimmed: string): ColumnParse {
  // Quote-aware tokenizer keeps `"first name"` together as a single token
  // so multi-word column names work via Universal Name Handling quoting.
  const rawTokens = tokenizeQuoteAware(trimmed);
  if (rawTokens.length === 0) return { ok: false, reason: 'not-a-column' };

  // In-bounds by length-0 guard above.
  const firstRaw = rawTokens[0]!;
  const wasQuoted = firstRaw.startsWith('"') || firstRaw.startsWith("'");
  const name = stripQuotes(firstRaw);

  // Bare names must look like a single word (preserves rejection of lines
  // that aren't column declarations, e.g. relationships). Quoted names are
  // accepted as-is.
  if (!wasQuoted && !/^[\p{L}\p{N}\p{M}_]+$/u.test(name)) {
    return { ok: false, reason: 'not-a-column' };
  }

  const constraints: ERConstraint[] = [];
  let type: string | undefined;

  for (let i = 1; i < rawTokens.length; i++) {
    // In-bounds by loop guard.
    const tok = stripQuotes(rawTokens[i]!);
    const lower = tok.toLowerCase();
    const constraint = ownValue(CONSTRAINT_MAP, lower);
    if (constraint) {
      constraints.push(constraint);
    } else if (type === undefined) {
      // First non-constraint token after name is the type
      type = tok;
    } else {
      // Unknown token after the type. Reported rather than swallowed — the
      // caller turns this into a parse error naming the token.
      return { ok: false, reason: 'unknown-token', name, token: tok };
    }
  }

  return { ok: true, name, ...(type !== undefined && { type }), constraints };
}

// ============================================================
// Main parser
// ============================================================

/** Tag treatments ER draws on a table (#2965): all four. Tags sit on tables,
 *  never on columns, so a treatment styles the whole table. Relationship lines
 *  keep their own styles; a treatment never touches a line. */
const ER_TREATMENTS = treatmentRules(
  'er',
  ['bold', 'faded', 'struck', 'dashed'],
  {}
);

export function parseERDiagram(
  content: string,
  palette?: PaletteColors
): ParsedERDiagram {
  return withPaletteLifted(content, (lifted) =>
    parseERDiagramRaw(lifted, palette)
  );
}

function parseERDiagramRaw(
  content: string,
  palette?: PaletteColors
): ParsedERDiagram {
  const lines = content.split('\n');
  const options: Record<string, string> = {};
  const result: Writable<ParsedERDiagram> = {
    type: 'er',
    options,
    tables: [],
    relationships: [],
    tagGroups: [],
    diagnostics: [],
    error: null,
  };

  const pushError = (line: number, message: string): void => {
    const diag = makeDgmoError(line, message);
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  const tableMap = new Map<string, Writable<ERTable>>();
  // Sidecar: track each table's metadata as a mutable Record so we can
  // assign into it (table.metadata is `Readonly<Record<...>>` per the spec).
  const tableMetadataMap = new Map<string, Record<string, string>>();
  let currentTable: Writable<ERTable> | null = null;
  const notes: DiagramNote[] = [];
  let contentStarted = false;
  let activeTagOptionLine = 0;
  let activeTagRaw: string | undefined;
  let currentTagGroup: Writable<TagGroup> | null = null;
  // metaAliasMap: tag-group metadata-key aliases (per A1 convention).
  const metaAliasMap = new Map<string, string>();
  // nameAliasMap: TD-18 entity-name aliases (`u` → `users`). Per C8.
  const nameAliasMap = new AliasRegistry();
  function resolveAliasName(token: string): string {
    return nameAliasMap.resolve(token.trim()) ?? token;
  }
  let firstLineParsed = false;

  function getOrCreateTable(
    name: string,
    lineNumber: number
  ): Writable<ERTable> {
    const key = tableId(name);
    const existing = tableMap.get(key);
    if (existing) {
      const incomingDisplay = displayName(name);
      const existingDisplay = displayName(existing.name);
      if (incomingDisplay !== existingDisplay) {
        result.diagnostics.push(
          makeDgmoError(
            lineNumber,
            nameMergedMessage({
              incomingDisplay,
              incomingLine: lineNumber,
              existingDisplay,
              existingLine: existing.lineNumber,
            }),
            'warning',
            NAME_DIAGNOSTIC_CODES.NAME_MERGED
          )
        );
      }
      return existing;
    }

    const metadata: Record<string, string> = {};
    const table: Writable<ERTable> = {
      id: key,
      name,
      columns: [],
      metadata,
      lineNumber,
    };
    tableMap.set(key, table);
    tableMetadataMap.set(key, metadata);
    result.tables.push(table);
    return table;
  }

  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const raw = lines[i]!;
    const trimmed = raw.trim();
    const lineNumber = i + 1;
    nameAliasMap.at(lineNumber);
    const indent = measureIndent(raw);

    // Skip empty lines
    if (!trimmed) {
      if (indent === 0) currentTable = null;
      continue;
    }

    // Skip comments
    if (trimmed.startsWith('//')) continue;

    // First line: chart type + optional title
    if (!firstLineParsed && indent === 0) {
      const firstLineResult = parseFirstLine(trimmed);
      if (firstLineResult?.chartType === 'er') {
        firstLineParsed = true;
        if (firstLineResult.title) {
          result.title = firstLineResult.title;
          result.titleLineNumber = lineNumber;
        }
        continue;
      }
      // Not an explicit `er` first line — that's OK, treat as implicit
      firstLineParsed = true;
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (parseChartFrameLine(result, raw, lineNumber, result.diagnostics)) {
      currentTable = null;
      currentTagGroup = null;
      continue;
    }

    // Tag group heading — `tag Name`
    if (!contentStarted && indent === 0) {
      const tagBlockMatch = matchTagBlockHeading(trimmed);
      if (tagBlockMatch) {
        currentTagGroup = {
          name: tagBlockMatch.name,
          ...(tagBlockMatch.alias !== undefined && {
            alias: tagBlockMatch.alias,
          }),
          entries: [],
          lineNumber,
        };
        if (tagBlockMatch.alias) {
          metaAliasMap.set(
            normalizeName(tagBlockMatch.alias),
            tagAttrKey(tagBlockMatch.name)
          );
        }
        metaAliasMap.set(
          normalizeName(tagBlockMatch.name),
          tagAttrKey(tagBlockMatch.name)
        );
        result.tagGroups.push(currentTagGroup);
        continue;
      }
    }

    // Tag group entries (indented under tag heading)
    if (currentTagGroup && !contentStarted && indent > 0) {
      const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
      const { label: colorless, color } = extractColor(
        cleanEntry,
        palette,
        result.diagnostics,
        lineNumber
      );
      const { label, treatments } = peelTagTreatments(
        colorless,
        ER_TREATMENTS.accepted,
        ER_TREATMENTS.refusal,
        result.diagnostics,
        lineNumber
      );
      // Bare value (no explicit color) → keep it; finalized below.
      if (isDefault) {
        currentTagGroup.defaultValue = label;
      } else if (currentTagGroup.entries.length === 0) {
        currentTagGroup.defaultValue = label;
      }
      currentTagGroup.entries.push({
        value: label,
        color: color ?? AUTO_TAG_COLOR_SENTINEL,
        ...(treatments.length > 0 && { treatments }),
        lineNumber,
      });
      continue;
    }

    // End tag group on non-indented line
    if (currentTagGroup && indent === 0) {
      currentTagGroup = null;
    }

    // Options (space-separated, no colon) — before content
    if (!contentStarted && indent === 0) {
      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch) {
        // Groups 1 and 2 are non-optional in OPTION_NOCOLON_RE — always defined on match.
        const key = optMatch[1]!.toLowerCase();
        const value = optMatch[2]!.trim();
        if (KNOWN_OPTIONS.has(key)) {
          options[key] = value.toLowerCase();
          // `labels` is the only notation; crow's-foot is the default with
          // no line at all. `chen` and `crow` were offered once and did
          // nothing (#3210), so any other value is reported.
          if (key === 'notation' && options[key] !== 'labels') {
            result.diagnostics.push(
              makeDgmoError(
                lineNumber,
                `Unknown notation '${value}'. The only notation is 'labels' (cardinalities as text); without a notation line, relationships draw crow's-foot markers.`,
                'warning'
              )
            );
          }
          if (key === 'active-tag') {
            // `options` holds the LOWERCASED value; keep the author's own
            // spelling so the message quotes what they actually wrote.
            activeTagRaw = value;
            activeTagOptionLine = lineNumber;
          }
          continue;
        }
      }
      // ER-local bare flag: suppress the semantic PK/FK role colors (on by
      // default). View-state opt-out, mirrors `no-analysis` (§1 view-state).
      if (trimmed === 'no-semantic-colors') {
        options['no-semantic-colors'] = 'on';
        continue;
      }
      if (tryParseSharedOption(trimmed, options)) {
        continue;
      }
    }

    // Note annotation (§1.15): `note [text] [color]` indented under the
    // table it marks, + an optional indented body. A column named `note` is
    // quoted (`"note" text`).
    if (indent > 0 && currentTable) {
      const noteResult = tryCollectNote(
        lines,
        i,
        indent,
        currentTable.name,
        palette,
        result.diagnostics,
        'table'
      );
      if (noteResult) {
        if (noteResult.note) notes.push(noteResult.note);
        i = noteResult.lastIndex;
        continue;
      }
    }

    // Indented lines = columns or relationships of current table
    if (indent > 0 && currentTable) {
      // Try indented relationship first: 1-* target  or  1-label-* target
      // ER chart-specific constraint: labels cannot contain `-` because
      // INDENT_REL_RE uses `-{1,2}` as hard delimiters on both sides of the
      // label. So `1-has-*` works but `1-has dashes-*` does not.
      // INDENT_REL_RE captures: [1]=fromCard [2]=label [3]=toCard
      // [4]=qTarget [5]=bareTarget
      let indentRel = trimmed.match(INDENT_REL_RE);
      if (!indentRel && /^[1*?]-/.test(trimmed)) {
        // §1.10.2 (#3444): a relationship reads no metadata. Warn and cut a
        // `key: value` tail so the relationship still draws.
        const read = readEdgeMetadata(
          lineNumber,
          'er',
          trimmed,
          {},
          () => false
        );
        if (read.diagnostics.length > 0) {
          const cut = read.name.match(INDENT_REL_RE);
          if (cut) {
            result.diagnostics.push(...read.diagnostics);
            indentRel = cut;
          }
        }
      }
      if (indentRel) {
        // Groups 1 and 3 are non-optional in INDENT_REL_RE — always defined on match.
        const fromCard = parseCardSide(indentRel[1]!);
        const toCard = parseCardSide(indentRel[3]!);
        if (fromCard && toCard) {
          const rawTarget = (indentRel[4] ?? indentRel[5] ?? '').trim();
          // One relationship per line (§1.7): `1--* a 1--* b` would be a
          // table named "a 1--* b".
          if (ER_CARD_IN_TEXT_RE.test(trimmed.replace(/"[^"]*"/g, '""'))) {
            result.diagnostics.push(chainedArrows(lineNumber, trimmed, 'er'));
            continue;
          }
          // TD-18: resolve alias literal → canonical table name.
          const targetName = resolveAliasName(rawTarget);
          getOrCreateTable(targetName, lineNumber);
          const rawLabel = indentRel[2]?.trim();
          if (rawLabel) {
            result.diagnostics.push(
              ...validateLabelCharacters(rawLabel, lineNumber)
            );
          }
          result.relationships.push({
            source: currentTable.id,
            target: tableId(targetName),
            cardinality: { from: fromCard, to: toCard },
            ...(rawLabel && { label: rawLabel }),
            lineNumber,
          });
        }
        continue;
      }

      const colResult = parseColumn(trimmed);
      if (colResult.ok) {
        currentTable.columns.push({
          name: colResult.name,
          ...(colResult.type && { type: colResult.type }),
          constraints: colResult.constraints,
          lineNumber,
        });
      } else if (colResult.reason === 'unknown-token') {
        // A comma is the one worth naming outright: every other chart type in
        // the language takes comma-separated metadata, so `fk, nullable` is the
        // natural thing to type here, and ER's space-separated columns are the
        // documented carve-out (§9.3).
        pushError(
          lineNumber,
          colResult.token.includes(',')
            ? `Column constraints are space-separated, not comma-separated. Write "${colResult.name} ${colResult.token.replace(/,+$/, '')} …" without the comma.`
            : `Unexpected "${colResult.token}" in column "${colResult.name}". A column is: name [type] [pk|fk|unique|nullable]`
        );
      } else {
        pushError(
          lineNumber,
          `"${trimmed}" is neither a column nor a relationship. A column is: name [type] [pk|fk|unique|nullable]. A relationship is: 1-label-* target`
        );
      }
      continue;
    }

    // At indent 0 — this ends any previous table context
    currentTable = null;
    contentStarted = true;

    // A `note` in column 1 is the removed `note <Table>` form (§1.15).
    // `note -> X` is excluded so it can still parse as content.
    const noteResult = tryCollectNote(
      lines,
      i,
      indent,
      null,
      palette,
      result.diagnostics,
      'table'
    );
    if (noteResult) {
      i = noteResult.lastIndex;
      continue;
    }

    // A relationship at indent 0 (§1.7): ER relationships are indented under
    // their source table. `ships 1-aboard-* crew` would otherwise be a table
    // of that name; `1--* crew` has no source at all.
    const flatRel = FLAT_REL_RE.exec(trimmed) ?? REL_SYMBOLIC_RE.exec(trimmed);
    if (flatRel || INDENT_REL_RE.test(trimmed)) {
      const source = (flatRel?.[1] ?? flatRel?.[2] ?? '').trim();
      result.diagnostics.push(
        flatArrow(lineNumber, trimmed, 'table', 'er', {
          source,
          rest: flatRel
            ? trimmed
                .slice(
                  flatRel[1] !== undefined
                    ? flatRel[1].length + 2
                    : flatRel[2]!.length
                )
                .trim()
            : trimmed,
        })!
      );
      continue;
    }

    // Keyword cardinality (`ships one-to-many crew`) errors and falls
    // through, as before.
    keywordCardinality(trimmed, lineNumber, pushError);

    // Try table declaration.
    //
    // First, run §1.4 unified metadata cut on the full line — peels off
    // same-line metadata (e.g. `Users red Domain: Billing` → name region
    // `Users red`, color `red`, meta { domain: 'Billing' }). The remaining
    // name region runs through the legacy quoted/bare-name regex.
    const registry = withTagAliases(ER_REGISTRY, new Set(metaAliasMap.keys()));
    const split = splitNameAndMeta(
      trimmed,
      registry,
      metaAliasMap,
      undefined,
      result.diagnostics,
      lineNumber
    );
    warnUnknownMetaKeys(
      split.meta,
      registry,
      (msg, code) =>
        result.diagnostics.push(
          makeDgmoError(lineNumber, msg, 'warning', code)
        ),
      split.name
    );

    // Re-run the legacy name regex on the cleaned name region (color is
    // already peeled by splitNameAndMeta, so the regex's color slot
    // shouldn't match; we accept either form for back-compat).
    const tableDecl = split.name.match(TABLE_DECL_RE);
    if (tableDecl) {
      const rawName = (tableDecl[1] ?? tableDecl[2] ?? '').trim();
      const peeled = peelAsAlias(rawName.trim());
      const name = peeled.head;
      // The alias can arrive from either peel: `splitNameAndMeta` takes it
      // when the line has no pipe metadata, and the local one when the legacy
      // pipe form left it in the name region. Registering only the local one
      // meant a plain `users as u` bound nothing at all, so `u` in a later
      // relationship resolved to itself and spawned a phantom table.
      const declaredAlias = peeled.alias ?? split.alias;
      if (declaredAlias) nameAliasMap.declare(declaredAlias, name, lineNumber);
      nameAliasMap.noteCanonical(name, lineNumber);
      // Color may have been captured either by the §1.5 trailing-token
      // peel in splitNameAndMeta OR (if splitNameAndMeta didn't run a
      // cut) by the legacy regex's color group.
      const colorName = split.color ?? tableDecl[3]?.trim();
      const color = colorName
        ? resolveColorWithDiagnostic(
            colorName,
            lineNumber,
            result.diagnostics,
            palette
          )
        : undefined;

      const table = getOrCreateTable(name, lineNumber);
      if (color) table.color = color;
      table.lineNumber = lineNumber;

      if (Object.keys(split.meta).length > 0) {
        const mutableMeta = tableMetadataMap.get(table.id);
        if (mutableMeta) Object.assign(mutableMeta, split.meta);
      }

      currentTable = table;
      continue;
    }

    // Catch-all: nothing matched this line
    {
      const diag = unrecognizedLine(lineNumber, trimmed, {
        expected: `A table is a bare name at indent 0 ('users'); columns are indented and SPACE-separated, no colon ('id int pk'); relationships are indented ('1--* orders'). (§9)`,
      });
      result.diagnostics.push(diag);
      result.error ??= formatDgmoError(diag);
    }
  }

  // Validation
  if (result.tables.length === 0 && !result.error) {
    const diag = makeDgmoError(
      1,
      'No tables found. Add table declarations like "users" or "orders blue".'
    );
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
  }

  // Assign palette colors to bare (colorless) tag values.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  // Validate tag values on tables
  if (result.tagGroups.length > 0) {
    const tagEntities = result.tables.map((t) => ({
      metadata: t.metadata,
      lineNumber: t.lineNumber,
    }));
    validateTagValues(
      tagEntities,
      result.tagGroups,
      (line, msg) =>
        result.diagnostics.push(makeDgmoError(line, msg, 'warning')),
      suggest
    );
    validateTagGroupNames(result.tagGroups, (line, msg) =>
      result.diagnostics.push(makeDgmoError(line, msg, 'warning'))
    );

    // Inject defaults for tables without explicit tags
    for (const group of result.tagGroups) {
      if (!group.defaultValue) continue;
      const key = tagAttrKey(group.name);
      for (const table of result.tables) {
        if (!ownValue(table.metadata, key)) {
          const mutableMeta = tableMetadataMap.get(table.id);
          if (mutableMeta) mutableMeta[key] = group.defaultValue;
        }
      }
    }
  }

  // Resolve note refs against table names (forward refs OK). The id→note
  // binding is recomputed in layout; this pass surfaces diagnostics.
  if (notes.length > 0) {
    result.notes = notes;
    resolveNotes(
      notes,
      result.tables.map((t) => ({ id: t.id, label: t.name })),
      result.diagnostics
    );
  }

  // Warn about isolated tables (not in any relationship)
  if (
    result.tables.length >= 2 &&
    result.relationships.length >= 1 &&
    !result.error
  ) {
    const connectedIds = new Set<string>();
    for (const rel of result.relationships) {
      // rel.source and rel.target are already-normalized table ids
      // eslint-disable-next-line name-normalize/required-at-insertion
      connectedIds.add(rel.source);
      // eslint-disable-next-line name-normalize/required-at-insertion
      connectedIds.add(rel.target);
    }
    for (const table of result.tables) {
      if (!connectedIds.has(table.id)) {
        result.diagnostics.push(
          makeDgmoError(
            table.lineNumber,
            `Table "${table.name}" is not connected to any other table`,
            'warning'
          )
        );
      }
    }
  }

  // `active-tag <group>` must name a declared tag group — warn (never error)
  // when it doesn't, or the diagram silently renders in flat neutral colours
  // and reads as "tags aren't working" rather than "you spelled it wrong".
  // Deliberately OUTSIDE any `tagGroups.length` guard: naming a group when
  // none are declared is exactly the case worth reporting.
  const activeTagWarning = activeTagNoMatchMessage(
    activeTagRaw,
    result.tagGroups
  );
  if (activeTagWarning) {
    result.diagnostics.push(
      makeDgmoError(
        activeTagOptionLine || 1,
        activeTagWarning,
        'warning',
        'W_ACTIVE_TAG_NO_MATCH'
      )
    );
  }

  // Alias namespace rules (§2A.2) — decidable only once the whole
  // source has been read.
  result.diagnostics.push(...nameAliasMap.finish());

  return result;
}

// ============================================================
// Detection helper
// ============================================================

// Column detection for looksLikeERDiagram: space-separated with constraint keywords
const CONSTRAINT_KEYWORD_RE = /\b(pk|fk)\b/i;

/**
 * Detect if content looks like an ER diagram without explicit `er` first line.
 * Looks for indented lines with pk or fk constraint keywords.
 */
export function looksLikeERDiagram(content: string): boolean {
  const lines = content.split('\n');

  let hasConstraint = false;
  let hasTableDecl = false;
  let hasRelationship = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    // Skip metadata (both old colon and new space-separated)
    if (/^(er|notation)\s/i.test(trimmed) || /^er$/i.test(trimmed)) continue;

    const indent = measureIndent(line);

    if (indent > 0) {
      // Indented line with pk or fk is strong ER signal
      if (CONSTRAINT_KEYWORD_RE.test(trimmed)) {
        hasConstraint = true;
      }
      // Indented relationship is a strong ER signal
      if (INDENT_REL_RE.test(trimmed)) {
        hasRelationship = true;
      }
    } else {
      // Check for table-like declaration
      if (TABLE_DECL_RE.test(trimmed)) {
        hasTableDecl = true;
      }
      // Check for relationship patterns
      if (REL_SYMBOLIC_RE.test(trimmed)) {
        hasRelationship = true;
      }
    }
  }

  // pk/fk constraint is a strong enough signal
  if (hasConstraint && hasTableDecl) return true;

  // Relationship with table declarations is sufficient
  if (hasRelationship && hasTableDecl) return true;

  return false;
}

// ============================================================
// Symbol extraction (for completion API)
// ============================================================

import type { DiagramSymbols } from '../completion-types';
import { ownValue } from '../utils/own-key';

/**
 * Extract table names (entities) and ER keywords from document text.
 * Used by the dgmo completion API for ghost hints and popup completions.
 */
export function extractSymbols(docText: string): DiagramSymbols {
  const entities: string[] = [];
  // Tag-group keys and aliases, so a tag value on a table line (`orders st:
  // Live`) is cut off the name exactly as `parseERDiagram` cuts it (#3227).
  const metaAliasMap = new Map<string, string>();
  let inMetadata = true;
  for (const rawLine of docText.split('\n')) {
    const line = rawLine.trim();
    if (inMetadata && /^er(\s|$)/i.test(line)) continue;
    // Under §1.5 trailing-token, `Users blue` matches OPTION_NOCOLON_RE
    // (key=Users, value=blue) but is actually a table with a color.
    // Detect tables FIRST so they aren't swallowed by the option fallback.
    if (/^\s/.test(rawLine)) continue; // indented = column definition, not table
    if (line.length === 0) continue;
    // `active-tag <group>` is an option, never a table.
    if (/^active-tag(\s|:|$)/i.test(line)) continue;
    // `tag Name [as alias]` heads a tag group (before any table, as in the parser).
    if (entities.length === 0) {
      const tagBlock = matchTagBlockHeading(line);
      if (tagBlock) {
        if (tagBlock.alias) {
          metaAliasMap.set(
            normalizeName(tagBlock.alias),
            tagAttrKey(tagBlock.name)
          );
        }
        metaAliasMap.set(
          normalizeName(tagBlock.name),
          tagAttrKey(tagBlock.name)
        );
        continue;
      }
    }
    const registry = withTagAliases(ER_REGISTRY, new Set(metaAliasMap.keys()));
    const split = splitNameAndMeta(line, registry, metaAliasMap);
    const m = TABLE_DECL_RE.exec(split.name);
    if (m) {
      const name = (m[1] ?? m[2] ?? '').trim();
      if (name) {
        inMetadata = false;
        entities.push(name);
        continue;
      }
    }
    if (inMetadata && OPTION_NOCOLON_RE.test(line)) continue; // option line
    inMetadata = false;
  }
  return {
    kind: 'er',
    entities,
  };
}
