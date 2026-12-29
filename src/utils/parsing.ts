// cspell:ignore descripton assigne -- misspelt-key examples (#3421)
/**
 * Shared parser utilities — extracted from individual parsers to eliminate
 * duplication of measureIndent, extractColor, header regexes, and
 * pipe-metadata parsing.
 */

import {
  RECOGNIZED_COLOR_NAMES,
  resolveColor,
  resolveColorWithDiagnostic,
  invalidColorDiagnostic,
} from '../colors';
import {
  emptyMetadataValueMessage,
  unkeyedMetadataMessage,
  metadataKeyInValueMessage,
  makeDgmoError,
  METADATA_DIAGNOSTIC_CODES,
  suggest,
  closestCandidate,
  emit,
  UNKNOWN_DIRECTIVE_DX,
  IS_A_UNSUPPORTED_DX,
  type DgmoError,
} from '../diagnostics';
import type { PaletteColors } from '../palettes';
import { ALL_REGISTRY_TOKENS } from '../directives-registry';
import { CHART_TYPE_IDS } from '../chart-types';
import {
  CHART_SERIES_REGISTRY,
  isReservedKey,
  type ReservedKeyRegistry,
} from './reserved-key-registry';
import { checkAliasSyntax } from './alias-registry';
import {
  unknownMetadataKey,
  unknownKeyInName,
} from '../language-rule-diagnostics';
import { readAxisLine, rejectOldAxisLine, type AxisLine } from './axis-spec';

const RECOGNIZED_COLOR_SET: ReadonlySet<string> = new Set(
  RECOGNIZED_COLOR_NAMES
);

// ── All known chart types ────────────────────────────────────
/**
 * Complete set of recognized chart type identifiers.
 *
 * Derived from `chart-types.ts`, which is a leaf module — importing the
 * chart-type *registry* here would be circular, since the registry imports
 * every parser and 34 parsers import this file.
 */
export const ALL_CHART_TYPES: ReadonlySet<string> = new Set(CHART_TYPE_IDS);

/** Measure leading whitespace of a line, normalizing tabs to 4 spaces. */
export function measureIndent(line: string): number {
  let indent = 0;
  for (const ch of line) {
    if (ch === ' ') indent++;
    else if (ch === '\t') indent += 4;
    else break;
  }
  return indent;
}

/**
 * Trailing-token color rule (see docs/dgmo-language-spec.md §1.5).
 *
 * Caller contract: `label` must be a pre-split LABEL REGION — the parser is
 * responsible for stripping structural terminators (`as <alias>`, `| pipe
 * metadata`, numeric values, date ranges, brackets, arrow constructs) BEFORE
 * invoking this function. The color rule operates only on what remains.
 *
 * Algorithm: split the label on whitespace; if the final token is exactly one
 * of `RECOGNIZED_COLOR_NAMES` (case-sensitive, lowercase only), peel it off
 * as color and return the rest as the label. Otherwise the entire input
 * stays as the label, no color.
 *
 * Case-sensitivity is deliberate: it provides the escape hatch (`Red`,
 * `Yellow`, `Green` stay as labels — useful for traffic-light tag groups).
 *
 * Returns `{ label, color? }` where `color` is the palette-resolved hex string
 * (or undefined if no color word matched).
 */
export function extractColor(
  label: string,
  palette?: PaletteColors,
  diagnostics?: DgmoError[],
  line?: number
): { label: string; color?: string } {
  const lastSpaceIdx = Math.max(
    label.lastIndexOf(' '),
    label.lastIndexOf('\t')
  );
  const trailing = lastSpaceIdx < 0 ? '' : label.substring(lastSpaceIdx + 1);
  // Case-sensitive lowercase match against the closed 11-name palette.
  if (!RECOGNIZED_COLOR_SET.has(trailing)) {
    // Not a valid color. If it nonetheless LOOKS like an intended color (a hex
    // literal, a CSS color name like `pink`, or `Done(green)`), flag it:
    // otherwise the trailing-token rule would silently swallow it into the
    // label. A genuine label word (`Zinfandel`) is not color-like, so it
    // stays as-is. A one-word label is never a colour (the peel never
    // empties a name), so only the bracket form is checked there.
    if (diagnostics && line !== undefined) {
      const diag = invalidColorDiagnostic(trailing, line, label);
      if (diag) diagnostics.push(diag);
    }
    return { label };
  }
  let color: string | undefined;
  if (diagnostics && line !== undefined) {
    color = resolveColorWithDiagnostic(trailing, line, diagnostics, palette);
  } else {
    color = resolveColor(trailing, palette) ?? undefined;
  }
  return {
    label: label.substring(0, lastSpaceIdx).trimEnd(),
    ...(color !== undefined && { color }),
  };
}

/** Matches `option value` header lines (space-separated, no colon). */
export const OPTION_NOCOLON_RE = /^([a-z][a-z0-9-]*)\s+(.+)$/;

/**
 * Cross-chart-type bare-boolean directives recognized in every chart parser.
 * Add new universal flags here so each parser's `tryParseSharedOption()` call
 * picks them up uniformly without per-parser changes.
 */
export const GLOBAL_BOOLEANS: ReadonlySet<string> = new Set([
  'fill-tint',
  'fill-solid',
  'fill-outline',
  'no-title',
  'no-notes',
  'no-legend',
  'legend-inline',
]);

/**
 * Read the §1.9 universal `no-legend` directive out of a parser's shared-options
 * record (as populated by {@link tryParseSharedOption}). `true` ⇒ the chart must
 * suppress its legend and collapse any height reserved for it.
 *
 * Charts that render no legend at all accept the token as a harmless no-op —
 * the flag is universal on the parse side so authors never have to remember
 * which types honour it.
 */
export function legendSuppressed(
  options: Readonly<Record<string, string>>
): boolean {
  return options['no-legend'] === 'on';
}

/**
 * Read the §1.9 universal `legend-inline` directive (decision #50) out of a
 * parser's shared-options record. `true` ⇒ the renderer should try the one-line
 * header (title left, legend right) and fall back to the stacked header when the
 * legend can't fit. A no-op on charts that render no legend.
 */
export function legendInlineRequested(
  options: Readonly<Record<string, string>>
): boolean {
  return options['legend-inline'] === 'on';
}

/**
 * Cross-chart fill treatment (spec §1.9 fill family). Absent ⇒ the canonical
 * 25% tint (`fill-tint` is the explicit spelling of that default).
 */
export type FillMode = 'solid' | 'outline';

/** The three mutually exclusive §1.9 fill-family tokens. */
export const FILL_FAMILY_TOKENS: ReadonlySet<string> = new Set([
  'fill-tint',
  'fill-solid',
  'fill-outline',
]);

/**
 * Map a fill-family token to the `fillMode` it selects: `'tint'` for the
 * explicit default, a {@link FillMode} for the other two, or `null` when the
 * token is not part of the family. The family is last-one-wins, so callers
 * assign unconditionally (`'tint'` ⇒ set `fillMode` back to `undefined`).
 */
export function fillModeFromToken(token: string): FillMode | 'tint' | null {
  switch (token.trim()) {
    case 'fill-solid':
      return 'solid';
    case 'fill-outline':
      return 'outline';
    case 'fill-tint':
      return 'tint';
    default:
      return null;
  }
}

/**
 * Read the effective {@link FillMode} out of a parser's shared-options record
 * (as populated by {@link tryParseSharedOption}, which keeps the family
 * mutually exclusive). `undefined` ⇒ canonical tint.
 */
export function fillModeFromOptions(
  options: Record<string, string>
): FillMode | undefined {
  if (options['fill-solid'] === 'on') return 'solid';
  if (options['fill-outline'] === 'on') return 'outline';
  return undefined;
}

/**
 * If `token` (after trim) matches a registered cross-cutting boolean
 * directive, returns its key. Otherwise returns null. Case-sensitive: option
 * words are lowercase (§1.9), so `No-title` is content, not the option.
 */
export function recognizeGlobalBoolean(token: string): string | null {
  const t = token.trim();
  return GLOBAL_BOOLEANS.has(t) ? t : null;
}

/**
 * Try to parse a line as a cross-chart-type bare-keyword option. Returns true
 * if the line matched (and the option was set on `options[key] = 'on'`).
 *
 * Use inside each parser's option block so the keyword is recognized uniformly
 * across all chart types without each parser duplicating the regex.
 */
export function tryParseSharedOption(
  line: string,
  options: Record<string, string>
): boolean {
  const key = recognizeGlobalBoolean(line);
  if (key) {
    // §1.9 fill family is mutually exclusive, last one wins: seeing any
    // member clears the other two so `fillModeFromOptions` reads the winner.
    if (FILL_FAMILY_TOKENS.has(key)) {
      for (const t of FILL_FAMILY_TOKENS) delete options[t];
    }
    options[key] = 'on';
    return true;
  }
  return false;
}

// ── New shared utilities ─────────────────────────────────────

/**
 * Parse the first non-empty, non-comment line to extract chart type and optional title.
 * The first token is matched against `ALL_CHART_TYPES`; the remainder is the title.
 *
 * Returns `null` if the first token is not a recognized chart type.
 */
export function parseFirstLine(
  line: string
): { chartType: string; title: string | undefined } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;

  // First token is chart type, rest is title
  const spaceIdx = trimmed.indexOf(' ');
  if (spaceIdx === -1) {
    const ct = trimmed.toLowerCase();
    return ALL_CHART_TYPES.has(ct) ? { chartType: ct, title: undefined } : null;
  }
  const firstToken = trimmed.substring(0, spaceIdx).toLowerCase();
  if (!ALL_CHART_TYPES.has(firstToken)) return null;
  return {
    chartType: firstToken,
    title: trimmed.substring(spaceIdx + 1).trim() || undefined,
  };
}

/** A bare identifier: the shape a chart-type keyword is allowed to take. */
const CHART_TYPE_TOKEN_RE = /^[A-Za-z][A-Za-z0-9-]*$/;
/** A title: words and light punctuation only — no digits, arrows, brackets. */
const TITLE_LIKE_RE = /^[A-Za-z][A-Za-z\s'&,.\-—–]*$/;

/**
 * Decide whether an unrecognized first line is a botched chart-type
 * declaration (so the parser can say "unsupported chart type") rather than a
 * data row or an option that happens to lead the file.
 *
 * Call this only when {@link parseFirstLine} has already declined, i.e. the
 * first token is not in `ALL_CHART_TYPES` at all. Returns the offending token,
 * or `null` to fall through to normal line parsing.
 *
 * Since decision #48 made line 1 the title-bearing declaration line for every
 * chart type, `bubble Empty` is just as much a bad declaration as bare
 * `bubble` — matching only the bare form let titled unknown types parse
 * silently. The remaining conditions keep declaration-less content working:
 * data rows carry digits (`Apples 30`), options are recognized by key
 * (`direction LR`), and link/container syntax carries punctuation
 * (`A -> B`, `[Group Name]`).
 *
 * @param line The trimmed first non-empty, non-comment line
 * @param knownOptionKeys Option and boolean keys this parser recognizes
 */
export function detectBadChartTypeDeclaration(
  line: string,
  knownOptionKeys: ReadonlySet<string>
): string | null {
  const trimmed = line.trim();
  // A colon means metadata or a `key: value` pair, never a declaration.
  if (!trimmed || trimmed.includes(':')) return null;

  const spaceIdx = trimmed.indexOf(' ');
  const token = spaceIdx === -1 ? trimmed : trimmed.substring(0, spaceIdx);
  if (!CHART_TYPE_TOKEN_RE.test(token)) return null;
  const lower = token.toLowerCase();
  // An option or directive leading the file is not a botched declaration.
  if (knownOptionKeys.has(lower) || ALL_REGISTRY_TOKENS.has(lower)) return null;

  // Bare token: unchanged pre-#48 behavior.
  if (spaceIdx === -1) return /\d/.test(token) ? null : token;

  // Token + remainder: only a title-shaped remainder makes this a declaration.
  const rest = trimmed.substring(spaceIdx + 1).trim();
  if (!rest || !TITLE_LIKE_RE.test(rest)) return null;
  return token;
}

/** Result of `prescanOptions()` — options collected from a two-pass scan. */
interface PrescanResult {
  /** Key-value options, e.g., `direction LR` → `{ direction: 'LR' }` */
  options: Record<string, string>;
  /** Presence-based boolean options, e.g., `critical-path` → Set('critical-path') */
  booleans: Set<string>;
  /** Negated booleans, e.g., `no-dependencies` → Set('dependencies') */
  negated: Set<string>;
}

/**
 * Pre-scan all lines to collect options that can appear anywhere in the file.
 *
 * For each non-indented, non-comment line:
 * - If the first token is a known option key and the line has more tokens → key-value option
 * - If the first token is a known boolean key (bare keyword) → boolean enabled
 * - If the first token starts with `no-` and the rest is a known boolean → negated
 *
 * Comment handling: full comment lines (`// ...`) are skipped. Inline comments
 * are stripped before extraction (`direction LR // override` → option `direction: LR`).
 *
 * @param lines All lines of the document
 * @param knownOptions Set of recognized option key names (e.g., `direction`, `start`, `notation`)
 * @param knownBooleans Set of recognized boolean option names (e.g., `critical-path`, `animate`)
 */
export function prescanOptions(
  lines: string[],
  knownOptions: Set<string>,
  knownBooleans: Set<string> = new Set()
): PrescanResult {
  const options: Record<string, string> = {};
  const booleans = new Set<string>();
  const negated = new Set<string>();

  for (const raw of lines) {
    // Skip indented lines — these are content, not top-level options
    if (raw.length > 0 && (raw[0] === ' ' || raw[0] === '\t')) continue;

    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    // Strip inline comments
    const commentIdx = trimmed.indexOf(' //');
    const effective =
      commentIdx >= 0 ? trimmed.substring(0, commentIdx).trim() : trimmed;
    if (!effective) continue;

    // Extract first token
    const spaceIdx = effective.indexOf(' ');
    const firstToken =
      spaceIdx === -1 ? effective : effective.substring(0, spaceIdx);

    // Check for bare boolean (presence = on)
    if (spaceIdx === -1 && knownBooleans.has(firstToken)) {
      booleans.add(firstToken);
      continue;
    }

    // Check for negated boolean: `no-X` where X is a known boolean
    if (spaceIdx === -1 && firstToken.startsWith('no-')) {
      const base = firstToken.substring(3);
      if (knownBooleans.has(base)) {
        negated.add(base);
        continue;
      }
    }

    // Check for boolean with a value (a known boolean followed by a value) —
    // must come before pure key-value check so booleans flag is also set
    if (spaceIdx !== -1 && knownBooleans.has(firstToken)) {
      booleans.add(firstToken);
      options[firstToken] = effective.substring(spaceIdx + 1).trim();
      continue;
    }

    // Check for key-value option
    if (spaceIdx !== -1 && knownOptions.has(firstToken)) {
      options[firstToken] = effective.substring(spaceIdx + 1).trim();
      continue;
    }
  }

  return { options, booleans, negated };
}

/**
 * Normalize a numeric token with visual separators (commas or underscores) to a plain number string.
 *
 * Supported formats:
 * - Comma-grouped integers: `1,000` → `'1000'`, `9495,725` → `'9495725'` (every suffix is exactly 3 digits)
 * - Comma-grouped decimals: `1,234.56` → `'1234.56'`
 * - Underscore-separated integers: `1_000` → `'1000'`, `10_00_000` → `'1000000'` (any grouping)
 * - Underscore-separated decimals: `1_234.56` → `'1234.56'` (no underscores in decimal part)
 * - Negatives: `-1,000` → `'-1000'`, `-1_000` → `'-1000'`
 *
 * Returns `null` if:
 * - Token has no commas or underscores (caller should use raw token as-is)
 * - Token has BOTH commas and underscores (mixed separators rejected)
 * - Token has separators but doesn't match any valid pattern
 */
export function normalizeNumericToken(token: string): string | null {
  // No separators → null (caller uses raw token)
  if (!token.includes(',') && !token.includes('_')) return null;
  // Mixed separators → rejected
  if (token.includes(',') && token.includes('_')) return null;

  // Strip optional leading minus sign
  let sign = '';
  let unsigned = token;
  if (unsigned.startsWith('-')) {
    sign = '-';
    unsigned = unsigned.substring(1);
  }
  if (!unsigned) return null;

  if (unsigned.includes(',')) {
    // Comma-grouped integers: accept a long leading group (`9495,725`) when
    // every group after a comma is exactly three digits. Internal malformed
    // groups such as `1,24,000` remain rejected.
    if (/^\d+(,\d{3})+$/.test(unsigned))
      return sign + unsigned.replace(/,/g, '');
    // Comma-grouped decimals: 1,234.56
    if (/^\d+(,\d{3})+\.\d+$/.test(unsigned))
      return sign + unsigned.replace(/,/g, '');
    return null;
  }

  // Underscore-separated integers: 1_000, 10_00_000
  if (/^\d+(_\d+)+$/.test(unsigned)) return sign + unsigned.replace(/_/g, '');
  // Underscore-separated decimals: 1_234.56 (no underscores in decimal part)
  if (/^\d+(_\d+)*\.\d+$/.test(unsigned) && unsigned.includes('_'))
    return sign + unsigned.replace(/_/g, '');
  return null;
}

/**
 * The one number token of a data value (§16 Rule A, decision #122): an
 * optional sign — `+`, `-` or the true minus `−` (U+2212) — then digits with
 * optional `,`/`_` grouping, a decimal part and an exponent. No `%`, currency
 * symbol or `k`/`M`/`B` suffix: those are what `format` prints (§16.1.4).
 */
const NUMBER_TOKEN_RE =
  /^([+\-−])?((?:\d[\d,_]*(?:\.\d*)?|\.\d+))((?:e[+-]?\d+)?)$/i;

/**
 * Read one number token (see `NUMBER_TOKEN_RE`). Returns null for anything
 * else, including malformed grouping (`1,00`), so `parseFloat`'s silent
 * prefix read (`12%` → 12) never happens.
 */
export function parseNumberToken(token: string): number | null {
  const m = NUMBER_TOKEN_RE.exec(token);
  if (!m) return null;
  const grouped = /[,_]/.test(m[2]!);
  if (grouped && m[3]) return null;
  const digits = grouped ? normalizeNumericToken(m[2]!) : m[2]!;
  if (digits === null) return null;
  const n = Number(digits + m[3]!);
  if (!Number.isFinite(n)) return null;
  return m[1] === '-' || m[1] === '−' ? -n : n;
}

/** True when `token` is one number token (`parseNumberToken`). */
export function isNumberToken(token: string): boolean {
  return parseNumberToken(token) !== null;
}

/**
 * The fix hint for a symbol-shaped value (`12%`, `$5`, `1.5k`) sitting just
 * left of a row's trailing numbers, or null. Call it only on a row that came
 * up short of values, where that token can only be a mistyped value.
 */
export function symbolBeforeValues(line: string): string | null {
  const tokens = line.trim().split(/\s+/);
  let i = tokens.length - 1;
  while (i >= 0 && isNumberToken(tokens[i]!)) i--;
  return i >= 1 ? numberSymbolHint(tokens[i]!) : null;
}

/**
 * A data row with its colour after the values (`North 1500 red`) is not read:
 * the colour goes before them (§1.5, decision #123). Returns the row rewritten
 * in that order (`North red 1500`) for the fix hint, or null. Only the 11
 * lowercase colour names count, and the label keeps at least one token.
 */
function colorAfterValues(line: string): string | null {
  const tokens = line.trim().split(/\s+/);
  const color = tokens[tokens.length - 1]!;
  if (
    tokens.length < 3 ||
    !(RECOGNIZED_COLOR_NAMES as readonly string[]).includes(color)
  )
    return null;
  let i = tokens.length - 2;
  while (i >= 1 && isNumberToken(tokens[i]!)) i--;
  if (i === tokens.length - 2) return null;
  return [...tokens.slice(0, i + 1), color, ...tokens.slice(i + 1, -1)].join(
    ' '
  );
}

/** The `unrecognizedLine` options for a row `colorAfterValues` matched. */
export function colorAfterValuesHint(
  line: string
): { expected: string; suggestion: string } | null {
  const fixed = colorAfterValues(line);
  return fixed
    ? { expected: "A row's colour goes before its values.", suggestion: fixed }
    : null;
}

const CURRENCY_SYMBOL_CODES: Readonly<Record<string, string>> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
};
const MAGNITUDE_SUFFIXES: Readonly<Record<string, number>> = {
  k: 1e3,
  K: 1e3,
  M: 1e6,
  B: 1e9,
};

/**
 * The fix for a number written with a symbol a data value does not take
 * (decision #122): `12%`, `$5`, `1.5k`. Returns a sentence naming the plain
 * number and the `format` line that prints it, or null when `token` is not
 * such a number.
 */
export function numberSymbolHint(token: string): string | null {
  const pct = /^(.+)%$/.exec(token);
  if (pct && isNumberToken(pct[1]!))
    return `A value is a plain number: write '${pct[1]}' and add the line 'format percent'.`;
  const cur = /^([+\-−]?)([$€£¥])(.+)$/.exec(token);
  if (cur && isNumberToken(cur[1]! + cur[3]!))
    return `A value is a plain number: write '${cur[1]}${cur[3]}' and add the line 'format currency ${CURRENCY_SYMBOL_CODES[cur[2]!]!}'.`;
  const mag = /^(.+?)([kKMB])$/.exec(token);
  if (mag) {
    const n = parseNumberToken(mag[1]!);
    if (n !== null) {
      const full = Math.round(n * MAGNITUDE_SUFFIXES[mag[2]!]! * 1e6) / 1e6;
      return `A value is a plain number: write '${full}' and add the line 'format compact' to print it short.`;
    }
  }
  return null;
}

/**
 * Strip surrounding quotes (`"` or `'`) from a token.
 * Returns the unquoted content, or the original string if not quoted.
 */
export function stripQuotes(token: string): string {
  if (token.length >= 2) {
    if (
      (token[0] === '"' && token[token.length - 1] === '"') ||
      (token[0] === "'" && token[token.length - 1] === "'")
    ) {
      return token.substring(1, token.length - 1);
    }
  }
  return token;
}

/**
 * Consume `"..."` (or `'...'`) around an entity name as delimiters, per
 * spec §2.2: quoting is the escape hatch for a reserved character in a
 * name, so the quotes are syntax and never label text.
 *
 * Stricter than {@link stripQuotes}, and the difference is the point:
 * a name with an interior quote is returned untouched, because the
 * language has no escape form — those quotes are characters the author
 * typed (`say "hi" loudly`). Apply it symmetrically at declaration AND
 * reference sites, or a quoted declaration and a bare reference become
 * two entities.
 */
export function peelQuotedName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 2) return name;
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if ((first !== '"' || last !== '"') && (first !== "'" || last !== "'"))
    return name;
  const inner = trimmed.slice(1, -1);
  if (inner.length === 0 || inner.includes(first)) return name;
  return inner;
}

/**
 * The first character of a bare name, as regex source (§2.2, decision #87).
 * Anything but whitespace, a double quote, a §2.2 reserved character, or the
 * `-` / `~` an arrow line opens with. A digit, `_`, `.`, `&`, `#`, `/`, an
 * emoji and a lowercase letter all start a name, on every chart type.
 */
export const BARE_NAME_START = String.raw`[^\s"|:\[\](){}<>\-~]`;

/** A trailing `is a <type>` / `is an <type>` on a name (§3.1). */
const IS_A_SUFFIX_RE = /^(.*?)(?<!\s)(\s+is\s+an?\s+[A-Za-z][\w-]*)\s*$/i;

/**
 * Peel a wrong-language `is a <type>` suffix off a name on a chart type that
 * declares no kind (§3.1, decision #85): only sequence and c4 read it. Returns
 * the name without the suffix and, when one was peeled, the
 * `W_IS_A_UNSUPPORTED` warning. A fully quoted name keeps its words: the
 * closing quote is not a type word, so `"Boss is a person"` never matches.
 */
export function peelIsASuffix(
  name: string,
  chartType: string,
  lineNumber: number,
  detail?: string
): { head: string; warning?: DgmoError } {
  const m = name.match(IS_A_SUFFIX_RE);
  if (!m) return { head: name };
  const head = m[1]!.trim();
  return {
    head,
    warning: emit(IS_A_UNSUPPORTED_DX, lineNumber, {
      chartType,
      suffix: m[2]!.trim(),
      name: peelQuotedName(head),
      ...(detail !== undefined && { detail }),
    }),
  };
}

/**
 * Quote-aware tokenizer — splits a string by whitespace but keeps quoted
 * substrings (`"double"` or `'single'`) as single tokens.
 * Quotes are preserved in the output tokens — call `stripQuotes()` to remove them.
 */
export function tokenizeQuoteAware(input: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < input.length) {
    // Skip whitespace
    if (input[i] === ' ' || input[i] === '\t') {
      i++;
      continue;
    }

    // Quoted token
    if (input[i] === '"' || input[i] === "'") {
      const quote = input[i];
      const start = i;
      i++; // skip opening quote
      while (i < input.length && input[i] !== quote) i++;
      if (i < input.length) i++; // skip closing quote
      tokens.push(input.substring(start, i));
      continue;
    }

    // Unquoted token
    const start = i;
    while (i < input.length && input[i] !== ' ' && input[i] !== '\t') i++;
    tokens.push(input.substring(start, i));
  }
  return tokens;
}

/**
 * Collect indented continuation lines as individual values.
 * Used when a property like `series:` has an empty value — subsequent
 * indented lines each become one value entry.
 *
 * - Skips blank lines and `//` comment lines within the block
 * - Stops at first non-indented non-empty line (or EOF)
 * - Strips trailing commas from values (user habit tolerance)
 * - Returns `newIndex` so caller does `i = newIndex` and the loop's `i++` lands correctly
 */
export function collectIndentedValues(
  lines: string[],
  startIndex: number
): { values: string[]; lineNumbers: number[]; newIndex: number } {
  const values: string[] = [];
  const lineNumbers: number[] = [];
  let j = startIndex + 1;
  for (; j < lines.length; j++) {
    // In-bounds by loop guard.
    const raw = lines[j]!;
    const trimmed = raw.trim();
    // Skip blank lines within the block
    if (!trimmed) continue;
    // Skip comment lines within the block
    if (trimmed.startsWith('//')) continue;
    // Stop at non-indented lines (first char is not whitespace)
    if (raw[0] !== ' ' && raw[0] !== '\t') break;
    // Strip trailing comma and collect
    values.push(trimmed.replace(/,\s*$/, ''));
    lineNumbers.push(j + 1); // 1-based
  }
  return { values, lineNumbers, newIndex: j - 1 };
}

/** A series' mark (#1852): how a combo chart draws that one series. */
export type SeriesMark = 'bar' | 'line' | 'step';
const SERIES_MARKS: readonly SeriesMark[] = ['bar', 'line', 'step'];

/**
 * Peel a series line's same-line `mark:` metadata (§1.4.1, #1852) off the
 * name region. An unknown value is an error and leaves the series in the
 * chart's own mark.
 */
function peelSeriesMark(
  raw: string,
  diagnostics: DgmoError[] | undefined,
  line: number | undefined
): { raw: string; mark?: SeriesMark } {
  const cut = cutUnionMetadata(raw, CHART_SERIES_REGISTRY);
  if (cut < 0) return { raw };
  const meta = parseMetadataRegion(
    raw.substring(cut),
    new Map(),
    diagnostics,
    line
  );
  const rest = raw.substring(0, cut).trimEnd();
  const value = meta['mark']?.trim().toLowerCase();
  if (value === undefined) return { raw: rest };
  if ((SERIES_MARKS as readonly string[]).includes(value))
    return { raw: rest, mark: value as SeriesMark };
  if (diagnostics && line !== undefined) {
    const hint = suggest(value, SERIES_MARKS);
    diagnostics.push(
      makeDgmoError(
        line,
        `Unknown mark "${meta['mark']}" — a series mark is bar, line or step.${hint ? ' ' + hint : ''}`
      )
    );
  }
  return { raw: rest };
}

/**
 * Parse series names from a `series:` value or indented block, extracting
 * optional per-name color suffixes. Shared between chart.ts and echarts.ts.
 *
 * Returns the parsed names, optional colors, and the raw series string
 * (for single-series display), plus `newIndex` if indented values were consumed.
 */
export function parseSeriesNames(
  value: string,
  lines: string[],
  lineIndex: number,
  palette?: PaletteColors,
  diagnostics?: DgmoError[],
  /** A trailing word that marks a name, peeled before its color — bar
   *  `stack diverging`'s `neutral` (#1980). Only the flat form reads it. */
  flag?: string,
  /** Where an unknown `mark:` is reported (#1852), when `diagnostics` is
   *  not given; defaults to `diagnostics`. */
  markDiagnostics: DgmoError[] | undefined = diagnostics
): {
  series: string;
  names: string[];
  /** Indices of the names that carried `flag`. */
  flagged?: number[];
  nameColors: (string | undefined)[];
  /** Per-name `mark:` (#1852), parallel to `names`; present only when a
   *  series carries one. */
  marks?: (SeriesMark | undefined)[];
  nameLineNumbers: number[];
  newIndex: number;
  /** Per-name axis assignment — present only for the grouped (dual-axis) form. */
  axes?: ('left' | 'right')[];
  /** The grouped form's `y-axis` / `y-right-axis` header lines, read whole
   *  (title, range, scale), with the line each sat on. */
  leftAxis?: AxisLine & { lineNumber: number };
  rightAxis?: AxisLine & { lineNumber: number };
  /** The grouped form's `format` / `unit` / `locale` lines (#2116), each
   *  under the header it follows; the caller applies them to that axis. */
  axisSettings?: { side: 'left' | 'right'; text: string; lineNumber: number }[];
} {
  let rawNames: string[];
  let series: string;
  let newIndex = lineIndex;
  let nameLineNumbers: number[] = []; // eslint-disable-line no-useless-assignment
  if (value) {
    series = value;
    rawNames = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Inline series names all share the same line number
    nameLineNumbers = rawNames.map(() => lineIndex + 1);
  } else {
    const collected = collectIndentedValues(lines, lineIndex);
    newIndex = collected.newIndex;
    rawNames = collected.values;
    nameLineNumbers = collected.lineNumbers;
    series = rawNames.join(', ');
  }

  // Grouped (dual-axis) form: the indented block contains `y-axis` /
  // `y-right-axis` header lines that partition the series across two y-axes
  // (§16.1.1). Detected by the presence of any header line. Order is
  // preserved: series accumulate under the most recent header (default
  // left). A header is a whole axis line — title, range and scale.
  const isHeader = (s: string): 'left' | 'right' | 'old' | null => {
    const tok = s.split(/\s+/, 1)[0];
    if (tok === 'y-axis') return 'left';
    if (tok === 'y-right-axis') return 'right';
    if (tok === 'y-label' || tok === 'y-right-label') return 'old';
    return null;
  };
  if (rawNames.some((r) => isHeader(r) !== null)) {
    const names: string[] = [];
    const nameColors: (string | undefined)[] = [];
    const axes: ('left' | 'right')[] = [];
    const marks: (SeriesMark | undefined)[] = [];
    const memberLineNumbers: number[] = [];
    let leftAxis: (AxisLine & { lineNumber: number }) | undefined;
    let rightAxis: (AxisLine & { lineNumber: number }) | undefined;
    let currentAxis: 'left' | 'right' = 'left';
    const axisSettings: {
      side: 'left' | 'right';
      text: string;
      lineNumber: number;
    }[] = [];
    for (let i = 0; i < rawNames.length; i++) {
      const raw = rawNames[i]!;
      if (/^(format|unit|locale)(?=\s|$)/.test(raw)) {
        axisSettings.push({
          side: currentAxis,
          text: raw,
          lineNumber: nameLineNumbers[i]!,
        });
        continue;
      }
      const side = isHeader(raw);
      if (side === 'old') {
        // A bare `series` block passes only `markDiagnostics`; the old
        // header must still be reported there, or its title vanishes
        // without a word (#2207).
        const sink = diagnostics ?? markDiagnostics;
        if (sink) rejectOldAxisLine(raw, nameLineNumbers[i]!, sink);
        currentAxis = raw.startsWith('y-right') ? 'right' : 'left';
        continue;
      }
      if (side !== null) {
        const read = readAxisLine(raw);
        currentAxis = side;
        if (read) {
          const at = { ...read, lineNumber: nameLineNumbers[i]! };
          if (side === 'left') leftAxis = at;
          else rightAxis = at;
        }
        continue;
      }
      const peeled = peelSeriesMark(raw, markDiagnostics, nameLineNumbers[i]);
      const extracted = extractColor(
        peeled.raw,
        palette,
        diagnostics,
        nameLineNumbers[i]
      );
      names.push(extracted.label);
      nameColors.push(extracted.color);
      marks.push(peeled.mark);
      axes.push(currentAxis);
      memberLineNumbers.push(nameLineNumbers[i]!);
    }
    return {
      series: names.join(', '),
      names,
      nameColors,
      ...(marks.some(Boolean) && { marks }),
      nameLineNumbers: memberLineNumbers,
      newIndex,
      axes,
      ...(leftAxis !== undefined && { leftAxis }),
      ...(rightAxis !== undefined && { rightAxis }),
      ...(axisSettings.length > 0 && { axisSettings }),
    };
  }

  const names: string[] = [];
  const nameColors: (string | undefined)[] = [];
  const flagged: number[] = [];
  const marks: (SeriesMark | undefined)[] = [];
  for (let i = 0; i < rawNames.length; i++) {
    // Loop bound guarantees both are defined; nameLineNumbers is built
    // 1:1 with rawNames in both upstream branches.
    const peeled = peelSeriesMark(
      rawNames[i]!,
      markDiagnostics,
      nameLineNumbers[i]
    );
    marks.push(peeled.mark);
    let raw = peeled.raw;
    if (flag) {
      const m = raw.match(/^(.+?)(?<!\s)\s+(\S+)$/);
      if (m?.[2] === flag) {
        raw = m[1]!;
        flagged.push(i);
      }
    }
    const extracted = extractColor(
      raw,
      palette,
      diagnostics,
      nameLineNumbers[i]
    );
    nameColors.push(extracted.color);
    names.push(extracted.label);
  }
  if (names.length === 1) {
    series = names[0]!;
  }
  return {
    series,
    names,
    nameColors,
    ...(marks.some(Boolean) && { marks }),
    nameLineNumbers,
    newIndex,
    ...(flag && { flagged }),
  };
}

/**
 * Peel a trailing recognized color name from a label region, returning the
 * raw color name (not a resolved hex). Used by chart types that pair the
 * universal trailing-token shortcut with their own pipe-metadata `color: …`
 * long form (cycle, pyramid, ring, raci, boxes-and-lines).
 *
 * Caller contract: `label` must already have pipe metadata stripped — this
 * function operates only on the label region.
 *
 * Returns `{ label, colorName? }`. If the trailing token is not a recognized
 * lowercase color, returns the original label and `colorName: undefined`.
 */
export function peelTrailingColorName(
  label: string,
  diagnostics?: DgmoError[],
  line?: number
): {
  label: string;
  colorName?: string;
} {
  const lastSpaceIdx = Math.max(
    label.lastIndexOf(' '),
    label.lastIndexOf('\t')
  );
  const trailing = lastSpaceIdx < 0 ? '' : label.substring(lastSpaceIdx + 1);
  if (!RECOGNIZED_COLOR_SET.has(trailing)) {
    // A colour written wrong (`Scout crimson`, `Done(green)`) stays in the
    // name, with the one bad-colour warning (§1.5, #3422).
    if (diagnostics && line !== undefined) {
      const diag = invalidColorDiagnostic(trailing, line, label);
      if (diag) diagnostics.push(diag);
    }
    return { label };
  }
  return {
    label: label.substring(0, lastSpaceIdx).trimEnd(),
    colorName: trailing,
  };
}

/**
 * Peel a trailing bare `collapsed` flag token (decision #48, spec §1.8) from a
 * group-header tail or name region. The canonical collapse spelling is the
 * bare lowercase `collapsed` token in trailing position on the group/container
 * line (`[Backend] collapsed`, `[Done] blue collapsed`); the older
 * `collapsed: true` metadata form was removed (#3430, #3431) and warns.
 *
 * Case-sensitive, lowercase-only — a group actually named "… Collapsed"
 * (capitalized) or a quoted name (`"mission collapsed"`) does NOT trigger,
 * mirroring how trailing color tokens avoid name collisions.
 *
 * A lone `collapsed` (the whole region) peels to an empty rest — callers whose
 * region is a NAME (not a post-bracket tail) should keep the original text
 * when `rest` comes back empty, matching the color-peel never-empty rule.
 * A trailing comma left behind by comma-list authors (`t: X, collapsed`) is
 * stripped from the rest.
 */
export function peelTrailingCollapsedFlag(text: string): {
  rest: string;
  collapsed: boolean;
} {
  const t = text.trimEnd();
  if (t === 'collapsed') return { rest: '', collapsed: true };
  if (/[ \t]collapsed$/.test(t)) {
    return {
      rest: t
        .slice(0, t.length - 'collapsed'.length)
        .trimEnd()
        .replace(/,\s*$/, ''),
      collapsed: true,
    };
  }
  return { rest: text, collapsed: false };
}

/**
 * Peel up to TWO trailing recognized color names from a label region — the
 * shared value-ramp coloring convention (`<metric> <low?> <high?>`). Peels from
 * the right, stops at the first non-color token, peels AT MOST 2, and NEVER
 * reduces the label to empty (a 2nd peel that would empty the label is left as
 * label text).
 *
 * Mapping (locked): one peeled color ⇒ `{ high }` only (today's neutral→hue
 * meaning); two peeled ⇒ first(left) = `low`, second(right) = `high`.
 * Order-respecting — NO sorting, NO "did-you-mean" intent detection.
 *
 * Shared by any value-ramp chart type (map `region-heat`, b&l `heat`,
 * and future ramps). `peelTrailingColorName` (single-token) stays untouched for
 * the non-ramp callers (d3, sitemap, cycle, …).
 */
export function peelRampColors(label: string): {
  label: string;
  low?: string;
  high?: string;
} {
  // Peel a single trailing recognized color, but only if a token remains in
  // front of it (a lone token is never peeled — that would empty the label).
  const peelOne = (s: string): { rest: string; color?: string } => {
    const idx = Math.max(s.lastIndexOf(' '), s.lastIndexOf('\t'));
    if (idx < 0) return { rest: s };
    const trailing = s.substring(idx + 1);
    if (!RECOGNIZED_COLOR_SET.has(trailing)) return { rest: s };
    return { rest: s.substring(0, idx).trimEnd(), color: trailing };
  };
  // High (rightmost) first.
  const first = peelOne(label);
  if (first.color === undefined) return { label };
  // Low (second-from-right) — only if a non-empty label still remains after.
  const second = peelOne(first.rest);
  if (second.color === undefined) {
    return { label: first.rest, high: first.color };
  }
  return { label: second.rest, low: second.color, high: first.color };
}

// ============================================================
// Unified Metadata Grammar (§1.4) — splitNameAndMeta
// ============================================================
//
// Same-line metadata split for the unified §1.4 grammar.
//
// Cut order on the input line (per §1.5):
//   1. Locate the first reserved-key `<key>:` token (anchors the
//      name region / metadata region boundary).
//   2. Strip `as <alias>` postfix from the right side of the name
//      region.
//   3. Apply §1.5 trailing-token color to whatever remains of the
//      name region.
//
// Quoted name tokens (`"Auth: Service"`) are tokenized as one unit
// BEFORE the first-`:`-token scan — colons inside quoted strings do
// not trigger the metadata cut.
//
// Quoted metadata values (`description: "with, commas"`) escape the
// comma terminator within the metadata region.

export interface SplitNameAndMetaResult {
  /** Name region with color and `as <alias>` postfix stripped. */
  name: string;
  /** Parsed metadata key/value pairs (alias-resolved per the registry). */
  meta: Record<string, string>;
  /**
   * Trailing-token color name from the name region, if any
   * (raw color word like "blue" — NOT a resolved hex string).
   * Callers wanting hex should pass the result through `resolveColor()`.
   */
  color?: string;
  /** Alias declared via `as <alias>` postfix, if any. */
  alias?: string;
}

const RESERVED_KEY_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;
const AS_ALIAS_RE = /(?<!\s)\s+as\s+([a-z][A-Za-z0-9_]{0,11})$/;
/** Map's routing token (§24B.14) keeps the any-case shape. */
const AS_ANY_CASE_ALIAS_RE = /(?<!\s)\s+as\s+([A-Za-z][A-Za-z0-9_]{0,11})$/;

/**
 * Peel a trailing `as <alias>` postfix (§2A.2) off `text`: one word, a
 * lowercase letter then at most 11 letters, digits or `_`, after whitespace.
 * A capitalised word stays in the name (`Infrastructure as Code`, #3434). `head` is the text
 * before it with trailing whitespace dropped; with no postfix, `head` is
 * `text` unchanged. The one peel every parser uses (#3432).
 */
export function peelAsAlias(
  text: string,
  anyCase = false
): { head: string; alias?: string } {
  const m = (anyCase ? AS_ANY_CASE_ALIAS_RE : AS_ALIAS_RE).exec(text);
  if (!m) return { head: text };
  // Group 1 is non-optional — always defined on a match.
  return { head: text.slice(0, m.index).trimEnd(), alias: m[1]! };
}

/**
 * Tokenize a line for the §1.4 metadata-cut scan:
 * preserves quoted strings (`"..."` / `'...'`) as single tokens and
 * tracks the byte offset of each token's start in the original line
 * so callers can recover the exact name-region substring.
 */
interface ScanToken {
  /** Token text (with surrounding quotes preserved for quoted tokens). */
  readonly text: string;
  /** Start offset in the original line. */
  readonly start: number;
  /** End offset (exclusive) in the original line. */
  readonly end: number;
  /** True if this token was quoted (`"..."` / `'...'`). */
  readonly quoted: boolean;
}

function scanTokens(line: string): ScanToken[] {
  const tokens: ScanToken[] = [];
  let i = 0;
  while (i < line.length) {
    // Skip whitespace
    if (line[i] === ' ' || line[i] === '\t') {
      i++;
      continue;
    }
    if (line[i] === '"' || line[i] === "'") {
      const quote = line[i];
      const start = i;
      i++; // skip opening quote
      while (i < line.length && line[i] !== quote) i++;
      if (i < line.length) i++; // skip closing quote
      tokens.push({
        text: line.substring(start, i),
        start,
        end: i,
        quoted: true,
      });
      continue;
    }
    const start = i;
    while (i < line.length && line[i] !== ' ' && line[i] !== '\t') i++;
    tokens.push({
      text: line.substring(start, i),
      start,
      end: i,
      quoted: false,
    });
  }
  return tokens;
}

/**
 * Locate the first colon-bearing position whose preceding identifier
 * matches a reserved key, tolerating whitespace around `:` (per spec
 * §1.4.1). Returns the byte offset in the original line where the
 * name region ends (i.e. start of the key token), or `-1` if no
 * metadata cut applies.
 *
 * Quoted-token contents (a `:` inside `"..."`) never trigger the cut.
 */
/**
 * A key-shaped word (lowercase, 4+ characters) that is no reserved key or
 * declared alias but is near one: `descripton`, `assigne`. Such a word before
 * a colon is a typo of a key, not name text, so the metadata cut takes it
 * (#3421, §1.4.1). A key-shaped word near nothing (`two:` in
 * `Phase two: build`) stays in the name.
 */
function isMisspeltKey(word: string, registry: ReservedKeyRegistry): boolean {
  if (!/^[a-z][a-z0-9_-]{3,}$/.test(word)) return false;
  if (isReservedKey(registry, word)) return false;
  return (
    closestCandidate(word, [...registry.keys, ...registry.tagAliases]) !== null
  );
}

function findMetadataCutOffset(
  line: string,
  tokens: ScanToken[],
  registry: ReservedKeyRegistry,
  misspeltKeyCut = true
): number {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (tok.quoted) continue;
    const inlineColon = tok.text.indexOf(':');

    if (inlineColon > 0) {
      // Shape `<key>:[...]` inside this token (no whitespace before `:`).
      const keyPart = tok.text.substring(0, inlineColon);
      if (
        RESERVED_KEY_RE.test(keyPart) &&
        isReservedKey(registry, keyPart.toLowerCase())
      ) {
        return tok.start;
      }
      // A misspelt key (`descripton:`) cuts too, so it warns
      // W_UNKNOWN_METADATA_KEY rather than being drawn as name text (#3421).
      if (
        misspeltKeyCut &&
        inlineColon === tok.text.length - 1 &&
        isMisspeltKey(keyPart, registry)
      ) {
        return tok.start;
      }
    } else if (inlineColon < 0) {
      // Token has no colon — check whether (a) the whole token is a
      // reserved key and (b) the next non-empty content begins with `:`.
      if (
        RESERVED_KEY_RE.test(tok.text) &&
        isReservedKey(registry, tok.text.toLowerCase())
      ) {
        const tail = line.substring(tok.end).replace(/^[ \t]+/, '');
        if (tail.startsWith(':')) {
          return tok.start;
        }
      }
    }
    // `inlineColon === 0` — token starts with `:`, e.g. `:Bar` after
    // a bare key. Skip; the bare-key path above (one iteration earlier)
    // already considered the preceding token.
  }
  return -1;
}

/**
 * The first `<key>:` inside an unquoted metadata value whose key is one of
 * `keys` (case-insensitive, after a word and whitespace), split around it;
 * null when there is none.
 */
function keyInValue(
  value: string,
  keys: ReadonlySet<string>
): { key: string; before: string; after: string } | null {
  if (keys.size === 0) return null;
  const re = /\s([A-Za-z][\w-]*)\s*:/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    const key = m[1]!.toLowerCase();
    if (!keys.has(key)) continue;
    return {
      key,
      before: value.substring(0, m.index).trim(),
      after: value.substring(m.index + m[0].length).trim(),
    };
  }
  return null;
}

/**
 * Parse the metadata region (substring starting at the metadata cut
 * token through end-of-line) into a key/value record. Handles
 * quoted values (`"with, commas"`) for comma escape, whitespace
 * tolerance around `:`, empty-value diagnostics, and tag-alias
 * resolution via the supplied aliasMap (callers responsible for
 * converting `tag Concern as c` declarations into `c → concern`).
 *
 * An unquoted value that holds a key of the line — a tag alias or group
 * from `aliasMap`, or one of `knownKeys` — warns (#3179): the comma before
 * it is missing, so the pair was read as text.
 */
export function parseMetadataRegion(
  region: string,
  aliasMap: Map<string, string>,
  diagnostics?: DgmoError[],
  line?: number,
  knownKeys?: ReadonlySet<string>
): Record<string, string> {
  const meta: Record<string, string> = {};
  const keysOfLine = new Set<string>([
    ...aliasMap.keys(),
    ...aliasMap.values(),
    ...(knownKeys ?? []),
  ]);
  let lastKey: string | undefined;
  let i = 0;
  while (i < region.length) {
    // Skip leading whitespace + commas (commas separate pairs)
    while (
      i < region.length &&
      (region[i] === ' ' || region[i] === '\t' || region[i] === ',')
    )
      i++;
    if (i >= region.length) break;
    // Read key
    const keyStart = i;
    while (i < region.length && region[i] !== ':' && region[i] !== ',') i++;
    if (i >= region.length || region[i] !== ':') {
      // A segment with no `key:` — almost always the tail of an unquoted
      // value that held a comma (`label: Paris, France, size: 5`). Drop it
      // with a warning that names it, and keep parsing the pairs after it
      // so `size: 5` still applies (#2384).
      const dropped = region.substring(keyStart, i).trim();
      if (dropped && diagnostics && line !== undefined) {
        diagnostics.push(
          makeDgmoError(
            line,
            unkeyedMetadataMessage(dropped, lastKey, meta[lastKey ?? '']),
            'warning',
            METADATA_DIAGNOSTIC_CODES.UNKEYED_METADATA_SEGMENT
          )
        );
      }
      continue;
    }
    const rawKey = region.substring(keyStart, i).trim().toLowerCase();
    if (!rawKey) {
      // `: value` with no key — skip past it to the next pair.
      while (i < region.length && region[i] !== ',') i++;
      continue;
    }
    i++; // skip ':'
    // Skip whitespace after colon
    while (i < region.length && (region[i] === ' ' || region[i] === '\t')) i++;
    // Read value — quoted (everything up to closing quote) or
    // unquoted (everything up to next unquoted comma).
    let value: string;
    if (i < region.length && (region[i] === '"' || region[i] === "'")) {
      const quote = region[i];
      i++; // skip opening quote
      const vStart = i;
      while (i < region.length && region[i] !== quote) i++;
      value = region.substring(vStart, i);
      if (i < region.length) i++; // skip closing quote
      // Skip trailing whitespace; next iteration handles comma.
      while (i < region.length && (region[i] === ' ' || region[i] === '\t'))
        i++;
    } else {
      const vStart = i;
      while (i < region.length && region[i] !== ',') i++;
      value = region.substring(vStart, i).trim();
      if (diagnostics && line !== undefined) {
        const inner = keyInValue(value, keysOfLine);
        if (inner) {
          diagnostics.push(
            makeDgmoError(
              line,
              metadataKeyInValueMessage(
                rawKey,
                inner.key,
                inner.before,
                inner.after
              ),
              'warning',
              METADATA_DIAGNOSTIC_CODES.METADATA_KEY_IN_VALUE
            )
          );
        }
      }
    }
    const key = aliasMap.get(rawKey) ?? rawKey;
    if (!value) {
      if (diagnostics && line !== undefined) {
        diagnostics.push(
          makeDgmoError(
            line,
            emptyMetadataValueMessage(rawKey),
            'warning',
            METADATA_DIAGNOSTIC_CODES.EMPTY_METADATA_VALUE
          )
        );
      }
      // Drop the empty-value pair per §1.4.1.
      continue;
    }
    meta[key] = value;
    lastKey = key;
  }
  return meta;
}

/**
 * Split a single line into name region + metadata per the unified
 * §1.4 metadata grammar.
 *
 * Applies the §1.5 cut order: metadata-cut first, then `as <alias>`
 * postfix strip, then trailing-token color on what remains of the
 * name region.
 *
 * @param line       The source line (already trimmed of leading indent).
 * @param registry   Active reserved-key registry for this chart type.
 * @param aliasMap   Optional tag-alias → canonical-key map (e.g. `c → concern`).
 * @param palette    Optional palette for color resolution.
 * @param diagnostics Optional accumulator for `W_EMPTY_METADATA_VALUE`.
 * @param lineNumber 1-based line number for diagnostics.
 */
export interface SplitNameAndMetaOptions {
  /**
   * When `false`, the §1.5 `as <alias>` postfix peel is skipped.
   * Set this for parsers whose name region can legitimately contain
   * the word "as" followed by a short identifier (e.g. tech-radar's
   * `Infrastructure as Code` blip name). Chart types that own an
   * alias form via their own keywords (`alias <a>`, `aka <a>`) are
   * the typical reason to disable. Default: true.
   */
  readonly peelAlias?: boolean;
  /**
   * When `true`, the alias may start with a capital (map's routing token,
   * §24B.14). Default: false — a capitalised word after `as` is part of the
   * name (#3434).
   */
  readonly aliasAnyCase?: boolean;
  /**
   * When `false`, a misspelt key (`descripton:`) does not cut the line.
   * Set this for prose types (swot items), whose text may hold any
   * `word:` (#3421). Default: true.
   */
  readonly misspeltKeyCut?: boolean;
  /**
   * When `false`, a colour-shaped last word (`crimson`) does not warn.
   * Set this where the name has no colour slot (swot items are prose:
   * "The navy") (#3422). Default: true.
   */
  readonly badColorCheck?: boolean;
  /**
   * When `false`, a trailing colour word is not peeled: it stays in the name
   * and `color` is undefined. Set this where the element has no colour slot,
   * so the word is name text instead of vanishing (spec §1.5 "Which nodes
   * take a colour word", #3502). Default: true.
   */
  readonly peelColor?: boolean;
}

/**
 * Public wrapper over the module-private metadata-cut scan: returns the byte
 * offset in `line` where the reserved-key metadata region begins (start of the
 * first `<key>:` token), or `-1` if no metadata cut applies. Quoted-token
 * contents never trigger the cut, so ` + ` or `:` inside `"..."` is protected.
 *
 * The family parser uses this to peel UNION-LEVEL metadata (`m: <year>`) off a
 * union line before splitting on ` + ` — cleaner than exporting the three
 * private scan symbols (`scanTokens` / `ScanToken` / `findMetadataCutOffset`).
 */
export function cutUnionMetadata(
  line: string,
  registry: ReservedKeyRegistry
): number {
  return findMetadataCutOffset(line, scanTokens(line), registry);
}

export function splitNameAndMeta(
  line: string,
  registry: ReservedKeyRegistry,
  aliasMap: Map<string, string> = new Map(),
  palette?: PaletteColors,
  diagnostics?: DgmoError[],
  lineNumber?: number,
  options: SplitNameAndMetaOptions = {}
): SplitNameAndMetaResult {
  const tokens = scanTokens(line);
  const cutOffset = findMetadataCutOffset(
    line,
    tokens,
    registry,
    options.misspeltKeyCut !== false
  );

  let nameRegion: string;
  let metaRegion: string;

  if (cutOffset === -1) {
    nameRegion = line.trim();
    metaRegion = '';
  } else {
    nameRegion = line.substring(0, cutOffset).trimEnd();
    metaRegion = line.substring(cutOffset);
  }

  // §1.5 cut order on the name region:
  // (1) trailing-token color, (2) `as <alias>` postfix.
  // Aliases sit *between* the label and the trailing color in source
  // order (`<label> as <alias> <color>`), so peeling color first
  // exposes the alias at end-of-string for the regex.
  // Use the raw-color-name peel (not the hex-resolved one) so the
  // returned `color` field matches the storage shape most parsers
  // expect — callers wanting hex pass through `resolveColor()`.
  const peeled = peelTrailingColorName(
    nameRegion,
    options.badColorCheck === false ? undefined : diagnostics,
    lineNumber
  );
  const colorResult =
    options.peelColor === false
      ? { label: nameRegion, colorName: undefined }
      : peeled;
  let postColorName = colorResult.label;

  let alias: string | undefined;
  if (options.peelAlias !== false) {
    const aliasPeel = peelAsAlias(postColorName, options.aliasAnyCase === true);
    if (aliasPeel.alias !== undefined) {
      alias = aliasPeel.alias;
      postColorName = aliasPeel.head;
    }
    // The two alias rules that need only the token: a reserved keyword, and a
    // malformed one. The malformed case is why this check reads the name
    // region BEFORE the peel — an over-length or hyphenated alias never
    // matches AS_ALIAS_RE, so nothing is peeled and the whole
    // `Name as thirteencharss` string becomes the name, silently (§2A.2,
    // issue #200). The namespace rules need the whole source and live in
    // `AliasRegistry` instead.
    if (diagnostics && lineNumber !== undefined) {
      diagnostics.push(...checkAliasSyntax(postColorName, alias, lineNumber));
    }
  }

  const meta =
    metaRegion.length > 0
      ? parseMetadataRegion(
          metaRegion,
          aliasMap,
          diagnostics,
          lineNumber,
          new Set([...registry.keys, ...registry.tagAliases])
        )
      : {};

  // Mark palette/diagnostics as intentionally unused for the
  // current peel path (kept on the signature for future hex-mode
  // callers); reference them once so eslint no-unused-vars is happy.
  void palette;
  // Avoid breaking call sites that pass diagnostics — currently we
  // only emit W_EMPTY_METADATA_VALUE from inside parseMetadataRegion.
  // The lineNumber + palette stay for symmetry with extractColor.

  return {
    name: postColorName,
    meta,
    ...(colorResult.colorName !== undefined && {
      color: colorResult.colorName,
    }),
    ...(alias !== undefined && { alias }),
  };
}

/**
 * The shared check for metadata keys this chart type does not reserve
 * (#3421, §26.9): one `W_UNKNOWN_METADATA_KEY` per key, with a did-you-mean
 * against the reserved keys and declared tag aliases.
 *
 * - A key in `meta` (after a reserved key or a misspelt key cut the line)
 *   warns; the parser decides what the pair does.
 * - A key-shaped token in `nameToScan` (`Rum descripton: x`, where nothing
 *   cut the line) stays in the name, as §1.4.1 says; the warning says so.
 *
 * `warn` receives the message and its code; pass both to the parser's
 * diagnostic list.
 */
export function warnUnknownMetaKeys(
  meta: Record<string, string>,
  registry: ReservedKeyRegistry,
  warn: (message: string, code: string) => void,
  nameToScan?: string
): void {
  const candidates = [...registry.keys, ...registry.tagAliases];
  const send = (d: DgmoError) => warn(d.message, d.code!);

  for (const key of Object.keys(meta)) {
    if (isReservedKey(registry, key)) continue;
    send(unknownMetadataKey(0, key, { candidates }));
  }

  if (nameToScan) {
    const key = unknownKeyInName(nameToScan, (k) => isReservedKey(registry, k));
    if (key)
      send(unknownMetadataKey(0, key, { candidates, name: nameToScan.trim() }));
  }
}

/**
 * One `W_UNKNOWN_DIRECTIVE` for a spelling removed before DGMO 1.0 (#3430,
 * decision #69): `direction LR`, `show-values`, `days`, `sort tag:X`,
 * `collapsed: true` and the rest. The parser no longer reads the old form;
 * this names its replacement (`suggestion`) or says what to do instead
 * (`detail`), and the caller skips the line. `tests/removed-spellings.test.ts`
 * lists every removed form and the chart types that report it.
 */
export function removedSpellingWarning(
  word: string,
  lineNumber: number,
  fix: { readonly suggestion: string } | { readonly detail: string }
): DgmoError {
  return emit(UNKNOWN_DIRECTIVE_DX, lineNumber, { word, ...fix });
}

/**
 * The removed `collapsed: true` / `collapsed: false` metadata (#3430): the
 * bare trailing `collapsed` flag on the group line is the one spelling
 * (§1.8). `value` is what followed the key; `indented` says the key sat on
 * its own line beneath the group.
 */
export function removedCollapsedWarning(
  value: string,
  lineNumber: number,
  indented = false
): DgmoError {
  const v = value.trim();
  return removedSpellingWarning(`collapsed: ${v}`, lineNumber, {
    detail:
      v.toLowerCase() !== 'true'
        ? "Delete it: a line without 'collapsed' starts open."
        : indented
          ? "Write a bare 'collapsed' at the end of the line above instead."
          : "Write a bare 'collapsed' at the end of the line instead.",
  });
}

/** The `lane-by` line a removed `sort tag:Team` / `sort tag` names (#3430). */
export function removedSortSuggestion(value: string): string {
  const m = /^tag\s*:\s*(.+)$/i.exec(value.trim());
  return m ? `lane-by ${m[1]!.trim()}` : 'lane-by';
}

/** `direction LR` / `direction TB`, the key+value form removed by #3430. */
const REMOVED_DIRECTION_RE = /^direction\s+(lr|tb)$/i;

/** The removed `direction LR|TB` line → its `direction-lr|tb` warning. */
export function removedDirectionWarning(
  trimmed: string,
  lineNumber: number
): DgmoError | null {
  const m = REMOVED_DIRECTION_RE.exec(trimmed);
  if (!m) return null;
  return removedSpellingWarning(trimmed, lineNumber, {
    suggestion: `direction-${m[1]!.toLowerCase()}`,
  });
}

/**
 * Warn when a line's first word is a misspelled keyword of this chart
 * (`W_UNKNOWN_DIRECTIVE`, #2503), or null when the line should pass silently.
 *
 * 🔴 Precision first: a false warning on a real name is worse than a missed
 * typo, because names are most of what a diagram holds. So it fires only when
 * ALL of these hold:
 * - the first word is written in lowercase (`Direction Lead` is a person);
 * - it is not itself one of `knownDirectives`;
 * - `closestCandidate` finds one of `knownDirectives` near it;
 * - the line sits in the settings region before the first node, OR the word
 *   is hyphenated and 5+ characters long, a shape names rarely take.
 *
 * Order `knownDirectives` by preference: a tie goes to the earlier one.
 */
export function unknownLineWarning(
  line: string,
  lineNumber: number,
  knownDirectives: readonly string[],
  opts: { readonly directiveRegion: boolean; readonly readAs?: string }
): DgmoError | null {
  const word = line.trim().split(/\s+/)[0] ?? '';
  if (!/^[a-z][a-z0-9-]*$/.test(word)) return null;
  if (knownDirectives.includes(word)) return null;
  if (!opts.directiveRegion && !(word.includes('-') && word.length >= 5)) {
    return null;
  }
  const suggestion = closestCandidate(word, knownDirectives);
  if (!suggestion) return null;
  return emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
    word,
    suggestion,
    readAs: opts.readAs,
  });
}
