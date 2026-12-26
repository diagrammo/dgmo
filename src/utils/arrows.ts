// ============================================================
// Shared Arrow Parsing Utility
// ============================================================
//
// Labeled arrow syntax (always left-to-right):
//   Sync:  `-label->`
//   Async: `~label~>`
//
// In-arrow label character-set contract (see docs/dgmo-language-spec.md
// §"In-Arrow Message Labels"):
//   - Allowed: any codepoint except the forbidden substrings and forbidden
//     control characters below.
//   - Forbidden substrings: "->", "~>" (arrow-token lookalikes inside labels).
//     Use the post-colon form for labels that need these symbols:
//       `A -> B: uses -> to chain`
//   - Forbidden characters: C0 control chars U+0000–U+001F EXCEPT U+0009 (tab),
//     and U+007F (DEL).
//   - Whitespace: leading/trailing trimmed; internal runs (incl. tab, NBSP,
//     ZWSP) preserved — never collapsed.
//   - Plain text only: no markdown interpretation. `*`, `_`, backticks,
//     `[`, `]`, `{`, `}` are literal characters.

import type { DgmoError } from '../diagnostics';
import { makeDgmoError } from '../diagnostics';
import { normalizeLineSeparators } from './line-separators';
import { unsupportedArrow } from '../language-rule-diagnostics';

interface ParsedArrow {
  from: string;
  to: string;
  label: string;
  async: boolean;
}

// ============================================================
// Diagnostic codes (TD-16)
// ============================================================

/**
 * Stable diagnostic codes for in-arrow label parsing errors.
 *
 * **Active codes** — emitted by the parser pipeline today:
 *   - `ARROW_SUBSTRING_IN_LABEL` (TD-13)
 *   - `CONTROL_CHAR_IN_LABEL` (TD-14)
 *
 * See `docs/dgmo-language-spec-decisions.md` → TD-16 for the rationale.
 */
export const ARROW_DIAGNOSTIC_CODES = {
  /** Active: label contains `->` or `~>` substring (TD-13). */
  ARROW_SUBSTRING_IN_LABEL: 'E_ARROW_SUBSTRING_IN_LABEL',
  /** Active: label contains a forbidden control character (TD-14). */
  CONTROL_CHAR_IN_LABEL: 'E_CONTROL_CHAR_IN_LABEL',
} as const;

// ============================================================
// validateLabelCharacters (TD-13, TD-14)
// ============================================================

/**
 * Validate an in-arrow label against the TD-13 and TD-14 character-set
 * contract. Returns diagnostics (possibly empty). Does NOT mutate the label —
 * callers that want a normalized label should trim before calling.
 *
 * TD-13: label must not contain the substrings "->" or "~>".
 * TD-14: label must not contain C0 control chars other than tab, and no DEL.
 */
export function validateLabelCharacters(
  label: string,
  lineNumber: number
): DgmoError[] {
  const out: DgmoError[] = [];

  // TD-13: forbidden substrings
  if (label.includes('->') || label.includes('~>')) {
    out.push(
      makeDgmoError(
        lineNumber,
        'Arrow symbols (-> or ~>) are not allowed inside a label. ' +
          'Reword the label without them — e.g. "A -chains to-> B". ' +
          'See "In-Arrow Message Labels" → Forbidden.',
        'error',
        ARROW_DIAGNOSTIC_CODES.ARROW_SUBSTRING_IN_LABEL
      )
    );
  }

  // TD-14: control chars (iterate codepoints to handle surrogate pairs)
  for (const ch of label) {
    const cp = ch.codePointAt(0)!;
    const isC0 = cp >= 0x00 && cp <= 0x1f && cp !== 0x09; // allow tab
    const isDel = cp === 0x7f;
    if (isC0 || isDel) {
      const hex = cp.toString(16).toUpperCase().padStart(4, '0');
      out.push(
        makeDgmoError(
          lineNumber,
          `Label contains a control character (U+${hex}). ` +
            'Remove it and use plain text.',
          'error',
          ARROW_DIAGNOSTIC_CODES.CONTROL_CHAR_IN_LABEL
        )
      );
      break; // one diagnostic per label is enough
    }
  }

  return out;
}

// ============================================================
// parseInArrowLabel (TD-1, TD-8, TD-10, TD-13, TD-14)
// ============================================================

export interface ParseInArrowLabelResult {
  /** Cleaned label (trimmed; `undefined` if empty after trim per TD-10). */
  label: string | undefined;
  diagnostics: DgmoError[];
}

/**
 * Normalize and validate a raw in-arrow label.
 *
 * Behavior:
 *   - Trims leading/trailing whitespace (TD-8: internal whitespace preserved).
 *   - Empty-after-trim → `{ label: undefined }` (TD-10 normalization).
 *   - TD-13: emits `E_ARROW_SUBSTRING_IN_LABEL` if `->` or `~>` is present.
 *   - TD-14: emits `E_CONTROL_CHAR_IN_LABEL` for forbidden control chars.
 *
 * This helper is intentionally chart-agnostic: it operates on an already
 * extracted label string, leaving each chart's existing arrow-finding
 * tokenization in place. Edges no longer have a color slot on any chart
 * type (see spec §1.7 "Edge color is not a feature"); arrow content is
 * pure label text.
 */
export function parseInArrowLabel(
  rawLabel: string,
  lineNumber: number
): ParseInArrowLabelResult {
  const trimmed = rawLabel.trim();

  // TD-10: empty/whitespace-only label normalizes to undefined
  if (trimmed.length === 0) {
    return { label: undefined, diagnostics: [] };
  }

  // TD-13 / TD-14 validation
  const diagnostics = validateLabelCharacters(trimmed, lineNumber);

  return { label: trimmed, diagnostics };
}

// Forward (call) patterns — participant names may contain spaces, so use non-greedy (.+?)
// A dash inside a word (`MPV-NGINX`) is a name character, not a label opener.
// An opener is either (a) preceded by whitespace (`A -label-> B`), or (b) tight:
// label starts and ends flush against the dashes (`A-label->B`). `MPV-NGINX -> X`
// matches neither: its would-be label `NGINX ` ends in whitespace.
const SYNC_LABELED_RES = [
  /^(.+?)(?<!\s)\s+-(?!>)(.+)->\s*(.+)$/,
  /^(.+?)-(?![>\s])(.*\S)->\s*(.+)$/,
];
const ASYNC_LABELED_RES = [
  /^(.+?)(?<!\s)\s+~(?!>)(.+)~>\s*(.+)$/,
  /^(.+?)~(?![>\s])(.*\S)~>\s*(.+)$/,
];

// Deprecated patterns — produce errors
const RETURN_SYNC_LABELED_RE = /^(.+?)(?<!\s)\s*<-(.+)-\s*(.+)$/;
const RETURN_ASYNC_LABELED_RE = /^(.+?)(?<!\s)\s*<~(.+)~\s*(.+)$/;
const BIDI_SYNC_RE = /^(.+?)(?<!\s)\s*<-(.+)->\s*(.+)$/;
const BIDI_ASYNC_RE = /^(.+?)(?<!\s)\s*<~(.+)~>\s*(.+)$/;

/**
 * Try to parse a labeled arrow from a trimmed line.
 *
 * Returns:
 *  - `ParsedArrow` if matched and valid
 *  - `{ error: string }` if matched but invalid (deprecated syntax)
 *  - `null` if not a labeled arrow (caller should fall through to bare patterns)
 *
 * Note: arrow-char-in-label validation (TD-13) is NOT performed here —
 * callers must route the returned `label` through `parseInArrowLabel` or
 * `validateLabelCharacters` to get the unified `E_ARROW_SUBSTRING_IN_LABEL`
 * diagnostic with the correct code. In practice this path is unreachable
 * because arrow regexes are greedy enough to absorb inner `->`/`~>` tokens
 * into the source/destination captures, but the check remains at the
 * validator level for defense in depth.
 */
export function parseArrow(
  rawLine: string
): ParsedArrow | { error: string; code: string } | null {
  // The per-type parsers are public too, so the sink guards itself: with one of
  // these in the line `$` is out of reach and the patterns below go cubic (#3415).
  const line = normalizeLineSeparators(rawLine).replace(/\n/g, ' ');
  // Check bidi patterns first — return error
  const bidi = line.match(BIDI_SYNC_RE) ?? line.match(BIDI_ASYNC_RE);
  if (bidi) {
    const [, a, msg, b] = bidi as unknown as [string, string, string, string];
    const label = msg.trim();
    const sync = BIDI_SYNC_RE.test(line);
    return {
      error: unsupportedArrow(
        0,
        sync ? `<-${label}->` : `<~${label}~>`,
        'sequence',
        ['->', '~>'],
        `To draw both directions, write two lines: '${a.trim()} -${label}-> ${b.trim()}' and '${b.trim()} -${label}-> ${a.trim()}'.`
      ).message,
      code: 'E_UNSUPPORTED_ARROW',
    };
  }

  // Check deprecated return arrow patterns — return error
  if (RETURN_SYNC_LABELED_RE.test(line) || RETURN_ASYNC_LABELED_RE.test(line)) {
    const m =
      line.match(RETURN_SYNC_LABELED_RE) ?? line.match(RETURN_ASYNC_LABELED_RE);
    // RETURN_*_LABELED_RE both have 3 capture groups by construction.
    const from = m![3]!;
    const to = m![1]!;
    const label = m![2]!.trim();
    return {
      error: unsupportedArrow(
        0,
        line.match(RETURN_SYNC_LABELED_RE) ? `<-${label}-` : `<~${label}~`,
        'sequence',
        ['->', '~>'],
        `Arrows point left to right: write '${from} -${label}-> ${to}'.`
      ).message,
      code: 'E_UNSUPPORTED_ARROW',
    };
  }

  const patterns: {
    re: RegExp;
    async: boolean;
  }[] = [
    ...SYNC_LABELED_RES.map((re) => ({ re, async: false })),
    ...ASYNC_LABELED_RES.map((re) => ({ re, async: true })),
  ];

  for (const { re, async: isAsync } of patterns) {
    const m = line.match(re);
    if (!m) continue;

    // The labeled regexes all have 3 capture groups.
    const label = m[2]!.trim();

    // Empty label (e.g. `--> B`) — fall through to plain arrow handling
    if (!label) return null;

    return {
      from: m[1]!,
      to: m[3]!,
      label,
      async: isAsync,
    };
  }

  return null;
}

/**
 * Split a line into segments around arrow tokens.
 * Arrows: `->`, `-label->`, and long-dash variants like `-->`, `--->`,
 * `--foo--->` (TD-9 longest-match: the arrow token is the maximal run of `-+>`).
 *
 * Returns alternating: [nodeText, arrowText, nodeText, arrowText, nodeText, ...]
 * Where arrowText is the synthesized full arrow token like `-yes->` or `->`
 * (with visual dash-run length collapsed to the minimal `-...->` form —
 * edge styling is not yet differentiated by arrow length).
 */
export function splitArrows(line: string): string[] {
  const segments: string[] = [];
  const arrowPositions: {
    start: number;
    end: number;
    label?: string;
  }[] = [];

  // Find all arrow tokens. A token is a maximal run of `-+>` (one-or-more
  // dashes followed by `>`). We scan for `->` and then expand leftward across
  // adjacent dashes to absorb longer forms. `scanFloor` marks the lower
  // bound for the next opening-dash search so an arrow's opening cannot
  // reach back into the territory of a previously consumed arrow.
  let searchFrom = 0;
  let scanFloor = 0;
  while (searchFrom < line.length) {
    const idx = line.indexOf('->', searchFrom);
    if (idx === -1) break;

    // TD-9: absorb the full arrow run leftward from idx, but not past the
    // scanFloor (which is right after the previous arrow).
    let runStart = idx;
    while (runStart > scanFloor && line[runStart - 1] === '-') runStart--;
    const arrowEnd = idx + 2; // position after `>`

    // Look for an opening dash run before the arrow. The opening is the
    // LEFTMOST `-` in the region `[scanFloor, runStart)` that is preceded by
    // whitespace or start-of-line. Any dashes to its right up to the first
    // non-dash character are part of the opening run; content after that is
    // the label; the full arrow token runs from opening through `>`.
    let arrowStart: number;
    let label: string | undefined;

    let openingStart = -1;
    for (let i = scanFloor; i < runStart; i++) {
      if (line[i] !== '-') continue;
      const prevIsWsOrFloor =
        i === 0 || i === scanFloor || /\s/.test(line.charAt(i - 1));
      if (prevIsWsOrFloor) {
        openingStart = i;
        break;
      }
    }

    if (openingStart !== -1) {
      // End of opening run: consume consecutive dashes after openingStart.
      let openingEnd = openingStart;
      while (openingEnd < runStart && line[openingEnd] === '-') openingEnd++;

      // Label content = everything between opening run and the arrow run.
      // Edges have no color slot (§1.7); parens stay literal.
      const labelPart = line.substring(openingEnd, runStart).trim();
      if (labelPart) label = labelPart;
      arrowStart = openingStart;
    } else {
      // No opening dash run found. All absorbed leftward dashes belong to
      // the arrow token itself (e.g. `A --> B` → arrow is `-->`, no label).
      arrowStart = runStart;
    }

    arrowPositions.push({
      start: arrowStart,
      end: arrowEnd,
      ...(label !== undefined && { label }),
    });
    searchFrom = arrowEnd;
    scanFloor = arrowEnd;
  }

  if (arrowPositions.length === 0) {
    return [line];
  }

  // Build segments.
  //
  // NOTE: the synthesized arrow token is always the short form (`->` or
  // `-label->`). The actual dash run-length (`-->`, `--->`, `---->`) seen
  // in the source is collapsed here.
  let lastIndex = 0;
  for (let i = 0; i < arrowPositions.length; i++) {
    // In-bounds by loop guard.
    const arrow = arrowPositions[i]!;
    const beforeText = line.substring(lastIndex, arrow.start).trim();
    if (beforeText || i === 0) {
      segments.push(beforeText);
    }
    const arrowToken = arrow.label ? `-${arrow.label}->` : '->';
    segments.push(arrowToken);
    lastIndex = arrow.end;
  }
  // Remaining text after last arrow
  const remaining = line.substring(lastIndex).trim();
  if (remaining) {
    segments.push(remaining);
  }

  return segments;
}
