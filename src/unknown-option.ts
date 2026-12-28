// cspell:ignore legnd inlin
// ============================================================
// Unknown header option — one warning on every chart type (#3419)
// ============================================================
//
// Spec §26.9, decision #71. A misspelt option in the header (`no-legnd`,
// `legend-inlin`, `default-rps: 100`) used to get a different outcome on
// every chart type: silent, an "Unexpected line" with no code, an error, or a node
// named after the typo. It is now lifted out before any parser reads it, the
// way `palette` and an unsupported `highlight` are, and warns
// `W_UNKNOWN_DIRECTIVE` once. The line is commented out, so the chart draws
// as if it were not there.
//
// 🔴 Precision first (#2503): a false warning on a real name is worse than a
// missed typo. A line is lifted only when ALL of these hold:
// - it sits in the header: after the chart-type line, at indent 0, before
//   the first line whose first word is no option of any chart type;
// - its first word is lowercase and hyphenated, a shape names rarely take;
// - it is no option of this chart type, and one of: an option of another
//   chart type (`collapse-all` on bar), a bare `no-…` word alone on its line,
//   a word with a near option of this chart type to suggest, or a known
//   option written `key: value`;
// - it is not a value-display flag (`no-percent`) on a chart that honours
//   any of them: those stay silent, so a block copied between data charts
//   keeps working (spec §16.1).
// A hyphenated word with nothing near it (`bogus-opt val`) is content, and
// what content does is the unrecognized-line rule (#3420).

import { parseFirstLine } from './utils/parsing';
import {
  closestCandidate,
  DIRECTIVE_AFTER_CONTENT_DX,
  emit,
  TITLE_DIRECTIVE_DX,
  UNKNOWN_DIRECTIVE_DX,
} from './diagnostics';
import type { DgmoError } from './diagnostics';
import {
  COMPLETION_REGISTRY,
  ENTITY_TYPES,
  STRUCTURAL_KEYWORDS,
} from './completion-registry';
import { DIRECTIVES_REGISTRY } from './directives-registry';

const HYPHENATED_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const WORD_RE = /^[a-z][a-z0-9-]*$/;
/** `title`, `title Foo` or `title: Foo` — the removed title directive. */
const TITLE_LINE_RE = /^title(?::|\s|$)/;

/** The value-display flags of the data charts (spec §16.1). */
const VALUE_FLAGS: ReadonlySet<string> = new Set([
  'no-name',
  'no-value',
  'no-percent',
  'no-extremes',
  'values',
]);

/** The option words of one chart type, in registry order. */
// Header words a parser reads itself, though no registry lists them: a live
// option the completion popup leaves out, or a removed spelling whose own
// warning names the fix. The lift leaves these lines to that parser.
const PARSER_OWNED: Readonly<Record<string, readonly string[]>> = {
  class: ['active-tag', 'no-auto-color'],
  kanban: ['no-auto-color'],
  er: ['no-semantic-colors'],
  infra: ['animate', 'no-animate'],
  pert: ['no-analysis'],
  mindmap: ['no-descriptions'],
  cycle: ['no-descriptions', 'direction-counterclockwise'],
  raci: ['active-tag', 'no-rule-enforcement'],
  'event-line': ['direction-tb', 'direction-lr'],
  'tech-radar': ['show-blip-legend'],
  goal: ['no-note'],
  // `x-axis` and the older `x-label` on charts whose axes are end labels
  // (#3460): the parser's warning names `x-labels`.
  quadrant: ['x-axis', 'y-axis', 'x-label', 'y-label'],
  swot: ['x-axis', 'y-axis', 'x-label', 'y-label'],
};

function chartOptions(chartType: string): string[] {
  const out = new Set<string>(
    Object.keys(COMPLETION_REGISTRY.get(chartType)?.directives ?? {})
  );
  for (const w of STRUCTURAL_KEYWORDS.get(chartType) ?? []) out.add(w);
  for (const w of ENTITY_TYPES.get(chartType) ?? []) out.add(w);
  for (const w of PARSER_OWNED[chartType] ?? []) out.add(w);
  for (const e of DIRECTIVES_REGISTRY) {
    if (e.chartTypes === 'all' || e.chartTypes.includes(chartType as never))
      out.add(e.token);
  }
  return [...out];
}

const OPTIONS_BY_TYPE = new Map<string, string[]>();
function optionsOf(chartType: string): string[] {
  let o = OPTIONS_BY_TYPE.get(chartType);
  if (!o) OPTIONS_BY_TYPE.set(chartType, (o = chartOptions(chartType)));
  return o;
}

/** Every option word of every chart type: the sibling-flag exception. */
const ANY_OPTION: ReadonlySet<string> = new Set([
  ...[...COMPLETION_REGISTRY.values()].flatMap((s) =>
    Object.keys(s.directives)
  ),
  ...[...STRUCTURAL_KEYWORDS.values()].flat(),
  ...[...ENTITY_TYPES.values()].flat(),
  ...DIRECTIVES_REGISTRY.map((e) => e.token),
]);

/**
 * The warning for one header line, or `'option'` when the line is a known
 * option (the header goes on), `'content'` when it ends the header, or
 * `'silent'` for a sibling value-display flag, dropped without a word.
 */
function classify(
  trimmed: string,
  chartType: string,
  lineNumber: number
): DgmoError | 'option' | 'content' | 'silent' {
  const tokens = trimmed.split(/\s+/);
  const first = tokens[0]!;
  const options = optionsOf(chartType);
  if (first.endsWith(':') && first.length > 1) {
    const key = first.slice(0, -1);
    if (!WORD_RE.test(key)) return 'content';
    const value = trimmed.slice(first.length).trim();
    // Hyphenated only: pestle reads `view: grid` as its own spelling.
    if (HYPHENATED_RE.test(key) && options.includes(key))
      return emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
        word: first,
        detail: `An option takes no colon: write '${value ? `${key} ${value}` : key}'.`,
      });
    if (!HYPHENATED_RE.test(key) || ANY_OPTION.has(key)) return 'content';
    const near = closestCandidate(key, options);
    return near
      ? emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
          word: first,
          suggestion: near,
        })
      : 'content';
  }
  if (!WORD_RE.test(first)) return 'content';
  if (options.includes(first)) return 'option';
  const shaped = HYPHENATED_RE.test(first) && !/->|<-|:/.test(trimmed);
  if (ANY_OPTION.has(first)) {
    // Another chart type's option. A value-display flag stays silent on a
    // chart that honours any of them (spec §16.1), so a block copied
    // between data charts keeps working. Line's `values` is one word, so
    // it is checked before the shape test (#3464).
    if (
      VALUE_FLAGS.has(first) &&
      (shaped || tokens.length === 1) &&
      options.some((o) => VALUE_FLAGS.has(o))
    )
      return 'silent';
    if (!shaped) return 'option';
    return emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
      word: first,
      detail: `It is an option of other chart types, not of ${chartType}, so the line is ignored.`,
    });
  }
  if (!shaped) return 'content';
  const near = closestCandidate(first, options);
  if (near)
    return emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
      word: first,
      suggestion: near,
    });
  if (first.startsWith('no-') && tokens.length === 1)
    return emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
      word: first,
      detail: `It is not an option of ${chartType}, so the line is ignored.`,
    });
  return 'content';
}

/**
 * Comment out every unknown option in the header of `content` and warn once
 * for each (`W_UNKNOWN_DIRECTIVE`), and every `title` line, which errors
 * (`E_TITLE_DIRECTIVE`). With no chart type, or when the first
 * line does not declare it (an inferred chart has no header), the content
 * comes back as is.
 */
export function liftUnknownOptions(
  content: string,
  chartType: string | null
): { content: string; diagnostics: DgmoError[] } {
  const diagnostics: DgmoError[] = [];
  if (!chartType) return { content, diagnostics };
  const lines = content.split('\n');
  let changed = false;
  let i = 0;
  for (; i < lines.length; i++) {
    const t = lines[i]!.trim();
    if (!t || t.startsWith('//')) continue;
    if (parseFirstLine(t)?.chartType !== chartType)
      return { content, diagnostics };
    break;
  }
  for (i++; i < lines.length; i++) {
    const line = lines[i]!;
    const t = line.trim();
    if (!t || t.startsWith('//')) continue;
    // An indented line belongs to the header line above it (a tag group's
    // entries, a footnote body).
    if (/^\s/.test(line)) continue;
    // A `title` line is an error on every chart type (#3450, decision #96):
    // the chart title is line 1. It used to set the title on gantt and
    // flowchart, draw a node on org, vanish on kanban and warn on sequence.
    if (TITLE_LINE_RE.test(t)) {
      lines[i] = '//';
      changed = true;
      diagnostics.push(emit(TITLE_DIRECTIVE_DX, i + 1));
      continue;
    }
    const c = classify(t, chartType, i + 1);
    if (c === 'content') break;
    if (c === 'option') continue;
    lines[i] = '//';
    changed = true;
    if (c !== 'silent') diagnostics.push(c);
  }
  return changed
    ? { content: lines.join('\n'), diagnostics }
    : { content, diagnostics };
}

// ============================================================
// Option after content — one warning on every chart type (#3425)
// ============================================================
//
// Spec §1.9 and §26.9, decision #67: an option written after the first
// content line warns `W_DIRECTIVE_AFTER_CONTENT` and is still applied. It
// used to get a different outcome on every chart type: silently honoured,
// read as a node, an error, or an unrecognized line.
//
// The lift moves each late option up to the end of the header, so every
// parser reads it as a header option. That moves the content lines between
// the header and the option down by one, so `toOriginal` maps a line of the
// rewritten source back to the line the author wrote; the router maps every
// parser diagnostic through it.
//
// 🔴 Precision first (#2503). A line is a late option only when ALL hold:
// - it comes after the header (see `headerEnd`), at indent 0;
// - its first word is a lowercase option of this chart type that the
//   completion registry lists, its parser owns, or §1.9 makes universal,
//   written bare or `key value` (no colon, no arrow);
// - the word is not legal anywhere (`ANYWHERE`) and is not a structural
//   keyword (`tag`, `lane`, …), which is content.

/**
 * Words the spec allows anywhere in the file, so they are never "late":
 * palette, subtitle, footnote, size, aspect (§1.9, §1.13, §1.14, §1.16); the
 * data-chart `marker`, `band`, `era` and `note`; the base `year`; the
 * sankey/treemap `highlight` and `dim`; sequence `view`; and the
 * boxes-and-lines rank hints `same-rank` and `order`. The spec places each
 * "anywhere" in its own section.
 */
const ANYWHERE: ReadonlySet<string> = new Set([
  'palette',
  'subtitle',
  'footnote',
  'size',
  'aspect',
  'marker',
  'band',
  'era',
  'note',
  'year',
  'highlight',
  'dim',
  'view',
  'same-rank',
  'order',
]);

/** The §1.9 options of every chart type (decisions #48, #50). */
const UNIVERSAL = ['no-title', 'no-legend', 'legend-inline'];

/**
 * Option words that, once the content starts, belong to the element above
 * them: a goal measure's `actual` / `target` / `bands`, a bracket's `seed`
 * entries. They are never late.
 */
const ELEMENT_KEYS: ReadonlyMap<string, readonly string[]> = new Map([
  ['goal', ['actual', 'target', 'bands', 'note']],
  ['bracket', ['seed']],
]);

const LATE_BY_TYPE = new Map<string, ReadonlySet<string>>();
function lateOptionsOf(chartType: string): ReadonlySet<string> {
  let s = LATE_BY_TYPE.get(chartType);
  if (s) return s;
  const content = new Set([
    ...(STRUCTURAL_KEYWORDS.get(chartType) ?? []),
    ...(ENTITY_TYPES.get(chartType) ?? []),
    ...(ELEMENT_KEYS.get(chartType) ?? []),
  ]);
  s = new Set(
    [
      ...Object.keys(COMPLETION_REGISTRY.get(chartType)?.directives ?? {}),
      ...(PARSER_OWNED[chartType] ?? []),
      ...UNIVERSAL,
    ].filter((w) => WORD_RE.test(w) && !content.has(w) && !ANYWHERE.has(w))
  );
  LATE_BY_TYPE.set(chartType, s);
  return s;
}

/**
 * Structural keywords that open a header block, not content: tag groups and
 * the declaration blocks that, like them, come before the elements (raci
 * `roles`, tech-radar `rings`, comparison `criteria`, journey-map `persona`,
 * the gantt calendar), plus cycle's layout flags. Every other structural or
 * entity keyword (`lane`, `poi`, `wifi`, `strengths`, `rectangle`, …) starts
 * an element, so it ends the header.
 */
const HEADER_KEYWORDS: ReadonlySet<string> = new Set([
  'tag',
  'roles',
  'rings',
  'criteria',
  'persona',
  'holiday',
  'workweek',
  'era',
  'marker',
  'counterclockwise',
  'circle-nodes',
  'center',
  'autonumber',
]);

const ELEMENTS_BY_TYPE = new Map<string, ReadonlySet<string>>();
function elementKeywordsOf(chartType: string): ReadonlySet<string> {
  let s = ELEMENTS_BY_TYPE.get(chartType);
  if (!s) {
    s = new Set(
      [
        ...(STRUCTURAL_KEYWORDS.get(chartType) ?? []),
        ...(ENTITY_TYPES.get(chartType) ?? []),
      ].filter((w) => !HEADER_KEYWORDS.has(w))
    );
    // A qr card is one payload block and its options, in any order (§45):
    // it has no content for an option to come after.
    if (chartType === 'qr') s = new Set();
    ELEMENTS_BY_TYPE.set(chartType, s);
  }
  return s;
}

/**
 * Index of the first content line of `lines`: the first line after the
 * chart-type line, at indent 0, that opens an element or that the header
 * scan of `liftUnknownOptions` reads as content. -1 when the first line
 * declares no `chartType` or the file has no content.
 */
function headerEnd(lines: readonly string[], chartType: string): number {
  let i = 0;
  for (; i < lines.length; i++) {
    const t = lines[i]!.trim();
    if (!t || t.startsWith('//')) continue;
    if (parseFirstLine(t)?.chartType !== chartType) return -1;
    break;
  }
  for (i++; i < lines.length; i++) {
    const line = lines[i]!;
    const t = line.trim();
    if (!t || t.startsWith('//') || /^\s/.test(line)) continue;
    const first = t.split(/[\s:]/)[0]!;
    if (elementKeywordsOf(chartType).has(first)) return i;
    // A bare hyphenated word is option-shaped even when this type does not
    // know it (`show-values` on boxes-and-lines): liftUnknownOptions warns
    // about it, and it does not start the content.
    if (HYPHENATED_RE.test(first) && !/->|<-|:/.test(t)) continue;
    if (classify(t, chartType, i + 1) === 'content') return i;
  }
  return -1;
}

/**
 * True when `content` declares `chartType` on its first line and every line
 * after it is header: options, comments and blank lines, with nothing that
 * opens content (#3524). `stack A, B` alone under `bar` is such a file, and
 * so is a bare chart-type line. An inferred chart (no chart-type line) is
 * never header-only.
 *
 * Indentation is measured from the chart-type line's own indent, so a block
 * indented as a whole (a fence inside a list item or an indented code block)
 * reads as it does at column 0 (#3557).
 */
export function isHeaderOnly(content: string, chartType: string): boolean {
  const lines = content.split('\n');
  const first = lines.find((l) => l.trim() && !l.trim().startsWith('//'));
  if (!first || parseFirstLine(first.trim())?.chartType !== chartType)
    return false;
  const base = first.length - first.trimStart().length;
  const indented = (line: string) =>
    line.length - line.trimStart().length > base;
  if (headerEnd(lines, chartType) >= 0) return false;
  // headerEnd reads another chart type's option (`users`) as header too, and
  // passes over indented lines. Here every line at the chart-type line's
  // indent must be an option of THIS chart type, or option-shaped, and a
  // line indented past it belongs to the line above it: under an option
  // (`stack` and its series) it is header, under the chart-type line it is
  // content (a mindmap's children).
  const options = optionsOf(chartType);
  const elements = elementKeywordsOf(chartType);
  let underChartLine = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith('//')) continue;
    if (indented(line)) {
      if (underChartLine) return false;
      continue;
    }
    underChartLine = line === first;
    if (underChartLine) continue;
    const word = t.split(/[\s:]/)[0]!;
    const shaped = HYPHENATED_RE.test(word) && !/->|<-|:/.test(t);
    // A bracket's `seed` is an option word (so it is never late) yet opens an
    // entrant: seeds alone are the day-0 skeleton, not an empty diagram.
    if (ELEMENT_KEYS.get(chartType)?.includes(word)) return false;
    if (elements.has(word) || !(options.includes(word) || shaped)) return false;
  }
  return true;
}

/**
 * Move every option written after the first content line of `content` up to
 * the end of the header, and warn once for each (`W_DIRECTIVE_AFTER_CONTENT`).
 * `toOriginal` maps a 1-based line of the returned content to the line of
 * `content` it came from.
 */
export function liftLateOptions(
  content: string,
  chartType: string | null
): {
  content: string;
  diagnostics: DgmoError[];
  toOriginal: (line: number) => number;
} {
  const same = { content, diagnostics: [], toOriginal: (n: number) => n };
  if (!chartType) return same;
  const lines = content.split('\n');
  const h = headerEnd(lines, chartType);
  if (h < 0) return same;
  const words = lateOptionsOf(chartType);
  const late: number[] = [];
  const diagnostics: DgmoError[] = [];
  for (let i = h; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s/.test(line)) continue;
    const t = line.trim();
    if (!t || t.startsWith('//') || /->|<-|~>|<~/.test(t)) continue;
    const [word, ...rest] = t.split(/\s+/);
    if (!words.has(word!)) continue;
    // `mean 40 40` after the rows is a data row named "mean", not an option.
    if (rest.length && rest.every((r) => /^[-+]?[\d.,_]+%?$/.test(r))) continue;
    diagnostics.push(emit(DIRECTIVE_AFTER_CONTENT_DX, i + 1, { word: word! }));
    // The option moves with its indented block (`stack` and its series).
    late.push(i);
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]!)) late.push(++i);
  }
  if (!late.length) return same;
  const moved = new Set(late);
  const order: number[] = [];
  for (let i = 0; i < h; i++) order.push(i);
  order.push(...late);
  for (let i = h; i < lines.length; i++) if (!moved.has(i)) order.push(i);
  return {
    content: order.map((i) => lines[i]!).join('\n'),
    diagnostics,
    toOriginal: (n) => (n >= 1 && n <= order.length ? order[n - 1]! + 1 : n),
  };
}
