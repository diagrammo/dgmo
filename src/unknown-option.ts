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
import { closestCandidate, emit, UNKNOWN_DIRECTIVE_DX } from './diagnostics';
import type { DgmoError } from './diagnostics';
import {
  COMPLETION_REGISTRY,
  ENTITY_TYPES,
  STRUCTURAL_KEYWORDS,
} from './completion-registry';
import { DIRECTIVES_REGISTRY } from './directives-registry';

const HYPHENATED_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const WORD_RE = /^[a-z][a-z0-9-]*$/;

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
  cycle: ['no-descriptions'],
  raci: ['active-tag', 'no-rule-enforcement'],
  line: ['no-auto-y'],
  'event-line': ['direction-tb', 'direction-lr'],
  'tech-radar': ['show-blip-legend'],
  goal: ['no-note'],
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
    // between data charts keeps working.
    if (!shaped) return 'option';
    if (VALUE_FLAGS.has(first) && options.some((o) => VALUE_FLAGS.has(o)))
      return 'silent';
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
 * for each (`W_UNKNOWN_DIRECTIVE`). With no chart type, or when the first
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
