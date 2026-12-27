// ============================================================
// Structured Diagnostic Types
// ============================================================

export type DgmoSeverity = 'error' | 'warning';

export interface DgmoError {
  line: number; // 1-based (0 = no line info)
  column?: number; // optional 1-based column
  message: string; // without "Line N:" prefix
  severity: DgmoSeverity;
  /**
   * Optional stable diagnostic code (e.g. 'E_ARROW_SUBSTRING_IN_LABEL').
   * Additive; pre-existing diagnostics omit this field and existing
   * substring-on-`.message` assertions keep working unchanged.
   */
  code?: string;
  /**
   * Set only when the error was raised in a file OTHER than the one being
   * parsed — today, a file pulled in by an org chart's `import`. Holds that
   * file's path as the import directive wrote it. When present, `line` points
   * at the top-level `import` line that led there, NOT at the offending line,
   * and `fileLine` carries the line within `file`.
   */
  file?: string;
  /** 1-based line within `file`. Only set alongside `file`. */
  fileLine?: number;
  /**
   * The fix, in a sentence, copied from the emitting `DiagnosticSpec`.
   *
   * 🔴 This exists so an EDITOR can show it. Until 2026-09-01 the registry's
   * hints reached `dgmo diagnostics --json` and nothing else: `emit()` copied
   * line, message, severity and code and never read `spec.hint`, so 84
   * sentences saying how to repair each mistake were written, reviewed and
   * then dropped one function before any consumer could render them. Do not
   * "tidy" this away as unused — the app reads it.
   */
  hint?: string;
  /**
   * A one-step repair an editor can offer as a quick fix (#1845). It names
   * WHAT to change, never offsets: the document has usually moved on since
   * the parse, so the editor computes the edit against its current text.
   */
  fix?: DgmoFix;
}

/**
 * The quick fixes a diagnostic can carry, by `kind`.
 *
 * - `shape-set` — turn bundled glyph set `set` on: apply
 *   `shapeSetEdits(doc, set, true)` from `@diagrammo/dgmo/completion`.
 *   `title` is the action's label, e.g. "Add `shapes network`".
 */
export interface DgmoFix {
  kind: 'shape-set';
  set: string;
  title: string;
}

export function makeDgmoError(
  line: number,
  message: string,
  severity: DgmoSeverity = 'error',
  code?: string
): DgmoError {
  return code !== undefined
    ? { line, message, severity, code }
    : { line, message, severity };
}

// ============================================================
// Declarative Diagnostic Registry
// ============================================================
//
// Every coded diagnostic is declared ONCE as a `DiagnosticSpec` — the
// single source of truth for its code, severity, owning chart type,
// canonical wording, and a triggering example. Parsers emit through
// `emit(spec, line, params)` instead of re-typing the code/severity/
// message at each call site, and consumers (the CLI `diagnostics`
// subcommand, the console error-review surface, MCP `validate_diagram`,
// and the spec docs) enumerate the catalog via `listDiagnosticCodes()`
// in `diagnostics-registry.ts`. This keeps parser output and the spec's
// error catalog from drifting.

/** Runtime params passed to `emit()` and forwarded to a message builder. */
export type DiagnosticParams = Record<string, unknown>;

/**
 * Parameter type for a `DiagnosticSpec.message` builder body. Typed loosely
 * (`any`) on purpose: builders are hand-authored interpolation bags keyed by
 * ad-hoc names, and dgmo's tsconfig enables `noPropertyAccessFromIndexSignature`
 * (which forbids `p.name` dot-access on a `Record<string, unknown>`). Using
 * `any` here keeps builder bodies readable (`p.name`) instead of forcing
 * `p['name']` bracket access at every interpolation site.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DiagnosticMessageParams = any;

export interface DiagnosticSpec {
  /** Stable diagnostic code, e.g. `'E_MAP_UNKNOWN_PLACE'`. */
  code: string;
  /** Severity — must agree with the `E_`/`W_`/`I_` code prefix. */
  severity: DgmoSeverity;
  /** Owning chart type (`'map'`, `'swimlane'`, …) or `null` for universal/global codes. */
  chartType: string | null;
  /** Short human label for the catalog UI. */
  title: string;
  /**
   * Canonical message wording. A plain string for static messages, or a
   * builder `(params) => string` when the message interpolates runtime
   * values. The builder must tolerate being called with `{}` so the
   * catalog can show a representative message without live params.
   */
  message: string | ((params: DiagnosticMessageParams) => string);
  /** Optional fix guidance shown alongside the message. */
  hint?: string;
  /** Minimal `.dgmo` source that triggers this diagnostic (for docs/console). */
  example?: string;
}

/** Optional extras when emitting (currently just an explicit column). */
export interface EmitOptions {
  column?: number;
}

/**
 * Emit a diagnostic from its `DiagnosticSpec`. The code, severity, and
 * canonical wording all come from the spec — call sites supply only the
 * line and the interpolation params, so the code/severity can never drift
 * out of sync with the declared spec. Replaces the per-parser
 * `push`/`err`/`fail` wrappers that each re-declared this shape.
 */
export function emit(
  spec: DiagnosticSpec,
  line: number,
  params: DiagnosticParams = {},
  opts: EmitOptions = {}
): DgmoError {
  const message =
    typeof spec.message === 'function' ? spec.message(params) : spec.message;
  const err: DgmoError = {
    line,
    message,
    severity: spec.severity,
    code: spec.code,
  };
  if (spec.hint !== undefined) err.hint = spec.hint;
  if (opts.column !== undefined) err.column = opts.column;
  return err;
}

/**
 * Drop exact-duplicate diagnostics, preserving first-seen order. Two
 * diagnostics are "the same" when their line, column, severity, code, and
 * message all match — i.e. the same problem reported more than once (which
 * happens when several validators flag one offending line). Deduping at the
 * parse boundary keeps the signal clean for every consumer: the CLI, the
 * editor, and the MCP `validate_diagram` tool agents rely on.
 */
export function dedupeDiagnostics(diagnostics: DgmoError[]): DgmoError[] {
  const seen = new Set<string>();
  const out: DgmoError[] = [];
  for (const d of diagnostics) {
    const key = `${d.line}\0${d.column ?? ''}\0${d.severity}\0${d.code ?? ''}\0${d.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

export function formatDgmoError(err: DgmoError): string {
  return err.line > 0 ? `Line ${err.line}: ${err.message}` : err.message;
}

/**
 * The fatal-error accumulator every structured parser re-declared identically
 * (Story 111.4): push a fresh error diagnostic, set `result.error`, and return
 * the partial result so callers can `return fail(line, msg)`. Generic over any
 * result carrying `diagnostics` + `error`.
 */
export function makeFail<
  T extends { diagnostics: DgmoError[]; error?: string | null },
>(result: T): (line: number, message: string) => T {
  return (line: number, message: string): T => {
    const diag = makeDgmoError(line, message);
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
    return result;
  };
}

// ============================================================
// "Did you mean?" Suggestions
// ============================================================

/**
 * Simple Levenshtein distance between two strings.
 */
function levenshtein(a: string, b: string): number {
  // Optimal string alignment, not plain Levenshtein: a TRANSPOSITION costs 1.
  //
  // 🔴 Right keys, wrong order is the commonest typing slip, and plain
  // Levenshtein charges 2 for it — two substitutions — where a person sees one.
  // On short chart-type ids that is the difference between a right answer and a
  // wrong one, because the threshold is tight: measured 2026-09-02 against the
  // real registry, `bra` scored `er` at 2 and `bar` at 2 and lost the tie, and
  // `pei` did the same. Under OSA they are `bar` at 1 and `pie` at 1.
  //
  // ⚠️ A full matrix, where this used to roll a single row. OSA reads the row
  // TWO steps back (`dp[i-2][j-2]`), which one rolling row cannot hold. Chart
  // type ids are under twenty characters, so the allocation is irrelevant.
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1]![j]! + 1, // deletion
        dp[i]![j - 1]! + 1, // insertion
        dp[i - 1]![j - 1]! + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2]![j - 2]! + 1); // transposition
      }
      dp[i]![j] = best;
    }
  }
  return dp[m]![n]!;
}

/** Longest string compared by `suggest`, and most candidates it considers. */
const SUGGEST_MAX_LEN = 64;
const SUGGEST_MAX_CANDIDATES = 200;

/**
 * Returns a "did you mean 'X'?" suggestion if the input is close to one of the candidates.
 * Returns null if no good match is found.
 * Threshold: distance ≤ max(2, floor(input.length / 3))
 */
export function suggest(
  input: string,
  candidates: readonly string[]
): string | null {
  const best = closestCandidate(input, candidates);
  return best ? `Did you mean '${best}'?` : null;
}

/**
 * The candidate `suggest` would name, bare, or null. For a caller that
 * builds its own sentence around the correction.
 */
export function closestCandidate(
  input: string,
  candidates: readonly string[]
): string | null {
  if (!input || candidates.length === 0) return null;
  const lower = input.toLowerCase();
  // 🔴 Never allow an edit for every character. `max(2, len/3)` alone let a
  // TWO-letter word match anything within two edits — the whole word replaced —
  // so `zz` was answered "Did you mean 'c4'?", and a single letter matched half
  // the registry. Capping at `len - 1` requires at least one character to
  // survive, which is what makes a suggestion a correction rather than a guess.
  // `ba` → `bar` still passes at distance 1; `f` now suggests nothing.
  const threshold = Math.min(
    Math.max(2, Math.floor(lower.length / 3)),
    lower.length - 1
  );

  let best: string | null = null;
  let bestDist = Infinity;
  let bestTie = Infinity;

  // Author-controlled strings: bound the edit-distance work (#2275). Distance
  // is at least the length difference, so a candidate further off than the
  // threshold is skipped unseen; compared text and candidates are capped.
  const compared = lower.slice(0, SUGGEST_MAX_LEN);
  let seen = 0;
  for (const c of candidates) {
    if (++seen > SUGGEST_MAX_CANDIDATES) break;
    if (Math.abs(c.length - lower.length) > threshold) continue;
    const lc = c.toLowerCase();
    const dist = levenshtein(compared, lc.slice(0, SUGGEST_MAX_LEN));
    if (dist === 0 || dist > threshold) continue;

    // 🔴 Break ties deliberately, because the loop used to take the first
    // candidate at the minimum — i.e. registry order decided. Two-character
    // ids are magnets: almost any three-character typo sits within two edits of
    // `er` or `c4`, so `bra` and `pei` were both answered "Did you mean 'er'?".
    // Prefer a candidate that starts with the same letter, then one closer in
    // length. A wrong suggestion is worse than none — it sends the reader to
    // look up a chart type they have never heard of.
    const tie =
      (lower[0] === lc[0] ? 0 : 100) + Math.abs(lower.length - lc.length);
    if (dist < bestDist || (dist === bestDist && tie < bestTie)) {
      bestDist = dist;
      bestTie = tie;
      best = c;
    }
  }

  return best;
}

// ============================================================
// Universal Name Handling diagnostic codes
// ============================================================
//
// Stable diagnostic codes + canonical message strings for the
// universal name handling spec. Parsers MUST import these factories
// rather than inlining wording — a single source of truth keeps
// parser output and the spec's error catalog from drifting.
//
// See `docs/dgmo-language-spec.md` § "Universal Name Handling".

export const NAME_DIAGNOSTIC_CODES = {
  /**
   * Warning: two source-distinct names normalized to the same key
   * (case- or whitespace-only difference). The first occurrence wins
   * for display; subsequent occurrences fold into it. There is no
   * suppression annotation (decision #80).
   *
   * Note: the `I_` prefix is intentionally preserved for stability —
   * callers may have pinned this string. The diagnostic emits at
   * `warning` severity (no `info` severity exists in DgmoError).
   */
  NAME_MERGED: 'I_NAME_MERGED',
} as const;

/**
 * Canonical message for `I_NAME_MERGED`. Emitted when two distinct
 * source labels normalize to the same key AND their displayed forms
 * differ — identical re-declarations are silent.
 *
 * Parsers wrap this with `makeDgmoError(line, msg, 'warning',
 * NAME_DIAGNOSTIC_CODES.NAME_MERGED)`.
 */
export function nameMergedMessage(args: {
  incomingDisplay: string;
  incomingLine: number;
  existingDisplay: string;
  existingLine: number;
}): string {
  return (
    `merged '${args.incomingDisplay}' (line ${args.incomingLine}) into ` +
    `'${args.existingDisplay}' (line ${args.existingLine}) — ` +
    'names differ only in case/whitespace'
  );
}

// ============================================================
// Unified Metadata Grammar diagnostic codes (0.18.0)
// ============================================================
//
// See `docs/dgmo-language-spec.md` §1.4 (Metadata Grammar) and
// `_bmad-output/implementation-artifacts/tech-spec-unified-metadata-no-pipe.md`.
// Parsers MUST import these factories rather than inlining wording —
// the spec's diagnostic catalog (§1.4.4) and parser output must
// not drift.

export const METADATA_DIAGNOSTIC_CODES = {
  /**
   * Error: a `tag` declaration appears after the first non-tag
   * content line. The reserved-key registry is finalized before
   * content-line mode begins; downstream-declared tag aliases
   * cannot retroactively apply to earlier lines.
   */
  TAG_DECLARED_AFTER_CONTENT: 'E_TAG_DECLARED_AFTER_CONTENT',
  /**
   * Warning: a metadata pair has an empty value (`Foo c:`). The
   * pair is dropped from the entity's metadata.
   */
  EMPTY_METADATA_VALUE: 'W_EMPTY_METADATA_VALUE',
  /**
   * Warning: a comma-separated metadata segment has no `key:`
   * (`label: Paris, France`). The segment is dropped; the pairs
   * after it still parse.
   */
  UNKEYED_METADATA_SEGMENT: 'W_UNKEYED_METADATA_SEGMENT',
  /**
   * Warning: an unquoted metadata value holds another key of the line
   * (`label: Port Canaveral s: Home Port`, `s` a tag alias) — a missing
   * comma, so the second pair was read as text (#3179).
   */
  METADATA_KEY_IN_VALUE: 'W_METADATA_KEY_IN_VALUE',
} as const;

/**
 * Canonical message for `E_TAG_DECLARED_AFTER_CONTENT`. Every chart type
 * that reads tag groups emits this one wording (#3427); before, eleven
 * parsers each wrote their own, and seven of them sent it with no code.
 */
export const TAG_DECLARED_AFTER_CONTENT_MESSAGE =
  'A `tag` declaration appears after the first content line — declare all tags before any content.';

/**
 * Canonical message for `W_EMPTY_METADATA_VALUE`. Emitted when a
 * `key:` token has no value following the colon.
 */
export function emptyMetadataValueMessage(key: string): string {
  return (
    `Metadata key '${key}:' has no value — the pair is dropped. ` +
    `Provide a value or remove the key.`
  );
}

/**
 * Canonical message for `W_UNKEYED_METADATA_SEGMENT`. `prevKey` and
 * `prevValue` are the pair just before the dropped text, when there is
 * one — the usual cause is that pair's value holding a comma.
 */
export function unkeyedMetadataMessage(
  dropped: string,
  prevKey?: string,
  prevValue?: string
): string {
  const fix =
    prevKey !== undefined && prevValue !== undefined
      ? `If it belongs to '${prevKey}:', quote the value: ${prevKey}: "${prevValue}, ${dropped}".`
      : 'Give it a key, or quote the value it belongs to.';
  return `Metadata "${dropped}" has no key and is dropped — commas separate metadata pairs. ${fix}`;
}

/**
 * Canonical message for `W_METADATA_KEY_IN_VALUE`. `before` is the value up
 * to the inner key, `after` what follows that key's colon.
 */
export function metadataKeyInValueMessage(
  key: string,
  innerKey: string,
  before: string,
  after: string
): string {
  const value = `${before} ${innerKey}: ${after}`.trim();
  return (
    `'${key}:' reads "${value}", which holds the key '${innerKey}:' — ` +
    `commas separate metadata pairs. Insert a comma: ${key}: ${before}, ${innerKey}: ${after}. ` +
    `To keep it as text, quote the value: ${key}: "${value}".`
  );
}

// ============================================================
// Data-chart `title` directive (decision #48)
// ============================================================

/**
 * The data-chart `title <text>` directive was removed (decision #48): the
 * chart title is line 1 (`bar My Chart`). The directive no longer sets
 * anything — it raises this error. A regular diagnostic, deliberately NOT a
 * resurrected `E_*_REMOVED` guard (#28). Emitted by all three data-chart
 * parsers (`parseChart`, `parseExtendedChart`, `parseVisualization`);
 * gantt's `title` option is a different directive and is unaffected.
 */
/**
 * A trailing `is a <type>` on a chart type that declares no kind (§3.1,
 * decision #85). Only sequence and c4 read `is a`; infra and org once kept it
 * in the name (org) or dropped it with a warning that had no code (infra). Both now
 * drop it from the name and send this code.
 */
export const IS_A_UNSUPPORTED_DX: DiagnosticSpec = {
  code: 'W_IS_A_UNSUPPORTED',
  severity: 'warning',
  chartType: null,
  title: '`is a <type>` not read here',
  message: (p: DiagnosticMessageParams) =>
    `${String(p.chartType ?? 'org')} doesn't use 'is a <type>' — only sequence and c4 declare a kind. '${String(p.suffix ?? 'is a person')}' is dropped from "${String(p.name ?? 'Boss')}".${p.detail ? ` ${String(p.detail)}` : ''}`,
  hint: 'Delete the `is a` suffix. To keep the words in the name, quote the whole name.',
  example: 'org\nBoss is a person\n  Ann',
};

export const NEGATIVE_VALUE_DX: DiagnosticSpec = {
  code: 'E_VALUE_NEGATIVE',
  severity: 'error',
  chartType: null,
  title: 'Negative value on a magnitude channel',
  message: (p: DiagnosticMessageParams) =>
    `Negative value ${p.value ?? -300} on "${p.label ?? 'Refunds'}" — ${p.channel ?? "this chart's values"} encode magnitude and can't be negative.`,
  hint: 'Restate the data as positive magnitudes (e.g. "decline %"). If direction matters, use a bar chart — bars support negative values.',
  example: 'pie Budget\nRent 1200\nRefunds -300',
};

/**
 * A first line that ALMOST names a chart type.
 *
 * 🔴 The router does not fail when line 1 is not a known type — it falls
 * through to content inference, which is a supported path: `[A] -> [B]` with no
 * declaration is legal and draws a sequence. The cost is that a TYPO reaches
 * the same place silently. `flowchar Deploy` over `[A] -> [B]` resolved to a
 * `sequence` and the only diagnostic was a warning about the title line, phrased
 * in the vocabulary of a chart the author never chose. Mermaid muscle memory
 * (`graph TD`) behaved the same way.
 *
 * So this says the word was not understood, names what was drawn instead, and
 * offers the correction. It stays a WARNING because the diagram did render and
 * inference may genuinely be what the author wanted.
 */
// cspell:ignore flowchar -- deliberately misspelled: it is the typo this
// diagnostic exists to catch, and it appears in the message and the example.
export const MISTYPED_CHART_TYPE_DX: DiagnosticSpec = {
  code: 'W_CHART_TYPE_INFERRED',
  severity: 'warning',
  chartType: null,
  title: 'First line almost names a chart type',
  message: (p: DiagnosticMessageParams) =>
    `'${p.word ?? 'flowchar'}' is not a chart type, so this was drawn as a ${p.resolved ?? 'sequence'} inferred from its content. ${p.suggestion ?? "Did you mean 'flowchart'?"}`,
  hint: 'Line 1 names the chart type. Correct the spelling, or delete the line if the content really should be inferred.',
  example: 'flowchar Deploy\n[A] -> [B]',
};

// ── Typos in a chart's own vocabulary (#2503) ──
//
// A misspelled keyword used to be read as something else without a word: a
// node named `direction-xx`, a class named `extend`, a sankey link dropped.
// The charts wired to these emit them one by one, never as a catch-all,
// because a catch-all would flag real names. `unknownLineWarning` in
// `utils/parsing.ts` holds the precision rules for the first.

const paramText = (v: unknown, fallback: string): string =>
  typeof v === 'string' ? v : fallback;

export const UNKNOWN_DIRECTIVE_DX: DiagnosticSpec = {
  code: 'W_UNKNOWN_DIRECTIVE',
  severity: 'warning',
  chartType: null,
  title: 'Misspelled keyword',
  message: (p: DiagnosticMessageParams) =>
    `"${paramText(p.word, 'direction-xx')}" is not a keyword here.` +
    (typeof p.detail === 'string'
      ? ` ${p.detail}`
      : ` Did you mean '${paramText(p.suggestion, 'direction-lr')}'?`) +
    (p.readAs ? ` The line was read as ${String(p.readAs)}.` : ''),
  hint: 'Correct the spelling. If the line really is a name, ignore this warning.',
  example: 'org\ndirection-xx\nAlice\n',
};

export const DIRECTIVE_AFTER_CONTENT_DX: DiagnosticSpec = {
  code: 'W_DIRECTIVE_AFTER_CONTENT',
  severity: 'warning',
  chartType: null,
  title: 'Option after content',
  message: (p: DiagnosticMessageParams) =>
    `"${paramText(p.word, 'no-legend')}" is an option, but it comes after the first content line. It is still applied; options belong in the header.`,
  hint: 'Move the option above the first content line.',
  example: 'org\nAlice\nno-legend\n',
};

/**
 * A file with only its chart-type line (#2505). An error in every chart type,
 * so every one draws the error card and the CLI exits 1. The message is the
 * chart's own "No X found" wording when its parser has one.
 */
export const EMPTY_DIAGRAM_DX: DiagnosticSpec = {
  code: 'E_EMPTY_DIAGRAM',
  severity: 'error',
  chartType: null,
  title: 'Nothing after the chart type',
  message: (p: { reason?: string }) =>
    p.reason ?? 'No content after chart type declaration.',
  hint: "Add the diagram below the chart-type line. The chart type's guide shows its shape.",
  example: 'bar',
};

/** A heatmap `scale` line that names no scale it knows (#1837). */
export const HEATMAP_SCALE_DX: DiagnosticSpec = {
  code: 'W_HEATMAP_SCALE_INVALID',
  severity: 'warning',
  chartType: 'heatmap',
  title: 'Heatmap scale not applied',
  message:
    'scale: expected `scale diverging` or `scale diverging <midpoint>` — the line is ignored and the default ramp is used.',
  hint: 'Write `scale diverging 0` to colour values below and above 0 in two hues, with a neutral at 0.',
  example: 'heatmap Load\ncolumns Mon Tue\nscale binned\nA 1 2',
};

/**
 * A line chart row whose x label repeats an earlier row's (#2256). Both
 * rows land on one x slot and the line doubles back across the chart.
 * Render behaviour is unchanged; this only says so. A bar's repeat is an
 * error instead (DUPLICATE_BAR_CATEGORY_DX).
 */
export const DUPLICATE_CATEGORY_DX: DiagnosticSpec = {
  code: 'W_DUPLICATE_CATEGORY',
  severity: 'warning',
  chartType: null,
  title: 'Repeated category label',
  message: (p: DiagnosticMessageParams) =>
    `"${p.label ?? '07:00'}" is already the label on line ${p.firstLine ?? 2} — both rows share one spot on the x axis.`,
  hint: 'Make each label unique, for example by adding the date: `2026-11-22 07:00`.',
  example: 'line Load\n07:00 4\n08:00 6\n07:00 5',
};

/**
 * A bar row whose category label repeats an earlier row's (#2495). The
 * first row is drawn; the repeat is not, so each name holds one column.
 */
export const DUPLICATE_BAR_CATEGORY_DX: DiagnosticSpec = {
  code: 'E_DUPLICATE_BAR_CATEGORY',
  severity: 'error',
  chartType: 'bar',
  title: 'Repeated bar name',
  message: (p: DiagnosticMessageParams) =>
    `"${p.label ?? 'North'}" is already the bar on line ${p.firstLine ?? 2} — this row is not drawn.`,
  hint: 'Give each bar its own name, or put both values on one row in a stack or group block.',
  example: 'bar Sales\nNorth 3\nSouth 5\nNorth 2',
};

export const TITLE_DIRECTIVE_DX: DiagnosticSpec = {
  code: 'E_TITLE_DIRECTIVE',
  severity: 'error',
  chartType: null,
  title: 'title directive on a data chart',
  message:
    'The `title` directive is not supported — the chart title is line 1 — remove the title directive.',
  hint: 'Put the title on the declaration line (`bar My Chart`) and delete the `title` line.',
  example: 'bar Revenue\ntitle Revenue\nQ1 100',
};
