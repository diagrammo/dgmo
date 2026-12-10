// ============================================================
// Comparison diagnostic catalog (#2819)
// ============================================================
//
// Every coded diagnostic the comparison parser emits, reached through
// `emit(COMPARISON_DX.<KEY>, line, params)`. Every message builder tolerates
// `{}`.

// The examples misspell on purpose, to show what each warning catches.
// cspell:ignore harvy stras tickz

import type { DiagnosticSpec } from '../diagnostics';

const s = (v: unknown, d: string): string =>
  typeof v === 'string' && v ? v : d;

const EXAMPLE = `comparison Where the jobs run
criteria
  Speed
  Cost

BigQuery
  Speed: full
  Cost: half`;

export const COMPARISON_DX = {
  UNKNOWN_SCALE: {
    code: 'W_COMPARISON_UNKNOWN_SCALE',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Scale not known',
    message: (p) =>
      `\`scale ${s(p.name, '')}\` names no built-in scale and no declared scale, so the chart uses ${s(p.fallback, 'harvey')}.${p.hint ? ` ${p.hint as string}` : ''}`,
    hint: 'Use a built-in scale (harvey, halves, check, stars, status, score, trend, pugh) or a `tag … marks <set>` group.',
    example: `comparison Vendors\nscale harvy\ncriteria\n  Speed\n\nA\n  Speed: full`,
  },
  UNKNOWN_ROW_SCALE: {
    code: 'W_COMPARISON_UNKNOWN_ROW_SCALE',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Row scale not known',
    message: (p) =>
      `\`scale: ${s(p.name, '')}\` on '${s(p.criterion, 'this criterion')}' names no scale, so the row uses ${s(p.fallback, 'harvey')}.${p.hint ? ` ${p.hint as string}` : ''}`,
    hint: 'Name a built-in scale or a declared `tag … marks <set>` group.',
    example: `comparison Vendors\ncriteria\n  Speed  scale: stras\n\nA\n  Speed: 3/5`,
  },
  UNKNOWN_MARK_SET: {
    code: 'W_COMPARISON_UNKNOWN_MARK_SET',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Mark set not known',
    message: (p) =>
      `\`marks ${s(p.name, '')}\` is not a mark set, so the scale draws circles.${p.hint ? ` ${p.hint as string}` : ''}`,
    hint: 'Use one of: circles, checks, stars, dots, numbers, arrows, signs.',
    example: `comparison Vendors\ntag Fit marks tickz\n  Gap\n  Meets\ncriteria\n  Speed\n\nA\n  Speed: Meets`,
  },
  MARK_NOT_IN_SET: {
    code: 'W_COMPARISON_MARK_NOT_IN_SET',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Mark word from another set',
    message: (p) =>
      `'${s(p.mark, 'This mark')}' is not a ${s(p.set, '')} mark, so it is ignored. The ${s(p.set, '')} marks are: ${s(p.words, '')}.`,
    hint: 'Use a mark word of the set named on the `tag` line, or change the set.',
    example: `comparison Vendors\ntag Fit marks checks\n  Gap\n  Meets full\ncriteria\n  Speed\n\nA\n  Speed: Meets`,
  },
  MORE_VALUES_THAN_MARKS: {
    code: 'W_COMPARISON_MORE_VALUES_THAN_MARKS',
    severity: 'warning',
    chartType: 'comparison',
    title: 'More values than marks',
    message: (p) =>
      `Scale ${s(p.scale, '')} has ${(p.count as number) ?? 'more'} values but ${s(p.set, 'its set')} has ${(p.marks as number) ?? 'fewer'} marks, so some values share a mark.`,
    hint: 'Drop values, pick a set with more marks, or give a value its own mark word.',
    example: `comparison Vendors\ntag Fit marks checks\n  Gap\n  Weak\n  Partly\n  Meets\ncriteria\n  Speed\n\nA\n  Speed: Meets`,
  },
  UNEVEN_SPREAD: {
    code: 'W_COMPARISON_UNEVEN_SPREAD',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Values spread unevenly over the marks',
    message: (p) =>
      `Scale ${s(p.scale, '')} spreads ${(p.count as number) ?? 'its'} values over ${(p.marks as number) ?? 'the'} ${s(p.set, '')} marks unevenly: ${s(p.spread, '')}.`,
    hint: 'Give a value its own mark word (`Value full`), or use a count that divides the set evenly.',
    example: `comparison Vendors\ntag Fit marks circles\n  Gap\n  Weak\n  Partly\n  Meets\ncriteria\n  Speed\n\nA\n  Speed: Meets`,
  },
  OTHER_SCALE_VALUE: {
    code: 'W_COMPARISON_OTHER_SCALE_VALUE',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Value from another scale',
    message: (p) =>
      `'${s(p.value, 'This value')}' is not a ${s(p.scale, '')} value; this row uses ${s(p.scale, '')}: ${s(p.values, '')}. It is drawn as text.`,
    hint: 'Use a value of the row’s scale, set the row’s scale with `scale:`, or quote the value to keep it as text.',
    example: `comparison Vendors\ncriteria\n  Speed\n\nA\n  Speed: yes`,
  },
  NOT_A_STATUS: {
    code: 'W_COMPARISON_NOT_A_STATUS',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Not a status colour',
    message: (p) =>
      `'${s(p.value, 'This value')}' is not a status colour; a status cell is one of ${s(p.colors, 'the palette colours')}. It is drawn as text.`,
    hint: 'For states of your own, declare a scale: `tag Health marks dots`, then one state per line with its colour (`Blocked red`). Quote the value to keep it as text.',
    example: `comparison Services\nscale status\ncriteria\n  Health\n\nA\n  Health: blocked`,
  },
  UNKNOWN_CRITERION: {
    code: 'E_COMPARISON_UNKNOWN_CRITERION',
    severity: 'error',
    chartType: 'comparison',
    title: 'Criterion not found',
    message: (p) =>
      `'${s(p.ref, 'This')}' names no criterion, so the cell is not drawn.${p.hint ? ` ${p.hint as string}` : ''}`,
    hint: 'Start the cell line with a criterion name, or the first letters of one.',
    example: `comparison Vendors\ncriteria\n  Speed\n\nA\n  Sped: full`,
  },
  AMBIGUOUS_CRITERION: {
    code: 'E_COMPARISON_AMBIGUOUS_CRITERION',
    severity: 'error',
    chartType: 'comparison',
    title: 'Criterion reference is ambiguous',
    message: (p) =>
      `'${s(p.ref, 'This')}' could be any of: ${s(p.candidates, '')}. The cell is not drawn.`,
    hint: 'Write more of the criterion name, enough to name one.',
    example: `comparison Vendors\ncriteria\n  Cost now\n  Cost later\n\nA\n  Cost: full`,
  },
  DUPLICATE_CELL: {
    code: 'W_COMPARISON_DUPLICATE_CELL',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Cell given twice',
    message: (p) =>
      `'${s(p.option, 'This option')}' gives '${s(p.criterion, 'a criterion')}' twice; the last one is drawn.`,
    hint: 'Keep one line per criterion under each option.',
    example: `comparison Vendors\ncriteria\n  Speed\n\nA\n  Speed: full\n  Speed: half`,
  },
  SECOND_HIGHLIGHT: {
    code: 'W_COMPARISON_SECOND_HIGHLIGHT',
    severity: 'warning',
    chartType: 'comparison',
    title: 'More than one highlight',
    message: (p) =>
      `'${s(p.option, 'This option')}' is a second highlight; only '${s(p.first, 'the first')}' is highlighted.`,
    hint: 'Highlight one option.',
    example: `comparison Vendors\ncriteria\n  Speed\n\nA\n  highlight\n  Speed: full\nB\n  highlight\n  Speed: half`,
  },
  HIGHLIGHT_ARG: {
    code: 'W_COMPARISON_HIGHLIGHT_ARG',
    severity: 'warning',
    chartType: 'comparison',
    title: 'highlight takes only a colour',
    message: (p) =>
      `'highlight ${s(p.arg, '…')}': the option above names what is lit, so highlight takes only a colour here; the default colour is used.`,
    hint: 'Write highlight, or highlight orange.',
    example: `comparison Vendors\ncriteria\n  Speed\n\nA\n  highlight bright\n  Speed: full`,
  },
  MIXED_UNITS: {
    code: 'W_COMPARISON_MIXED_UNITS',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Mixed units in a ranked row',
    message: (p) =>
      `'${s(p.criterion, 'This row')}' mixes units (${s(p.units, '')}), so its numbers are not tinted.`,
    hint: 'Write every number in the row in the same unit.',
    example: `comparison Vendors\ncriteria\n  Cost  lower-better\n\nA\n  Cost: $3,800\nB\n  Cost: 2,900 EUR`,
  },
  UNKNOWN_TAG: {
    code: 'W_COMPARISON_UNKNOWN_TAG',
    severity: 'warning',
    chartType: 'comparison',
    title: 'Cell colour not found',
    message: (p) =>
      `'${s(p.text, 'This tag')}' names no cell-colour group value, so the cell is not tinted.${p.hint ? ` ${p.hint as string}` : ''}`,
    hint: 'Declare a `tag` group without `marks` and use its alias and one of its values: `, r: Low`.',
    example: `comparison Vendors\ntag Risk as r\n  Low green\n  High red\ncriteria\n  Speed\n\nA\n  Speed: full, r: Lo`,
  },
  NO_CRITERIA: {
    code: 'E_COMPARISON_NO_CRITERIA',
    severity: 'error',
    chartType: 'comparison',
    title: 'No criteria',
    message: () => 'The chart has no criteria to compare on.',
    hint: 'Add a `criteria` line with one criterion indented under it per line.',
    example: `comparison Vendors\n\nA\n  Speed: full`,
  },
  NO_OPTIONS: {
    code: 'E_COMPARISON_NO_OPTIONS',
    severity: 'error',
    chartType: 'comparison',
    title: 'No options',
    message: () => 'The chart has no options to compare.',
    hint: 'After the criteria block, add one line per option with its cells indented under it.',
    example: `comparison Vendors\ncriteria\n  Speed`,
  },
  OPTION_BEFORE_CRITERIA: {
    code: 'E_COMPARISON_OPTION_BEFORE_CRITERIA',
    severity: 'error',
    chartType: 'comparison',
    title: 'Option before the criteria',
    message: (p) =>
      `'${s(p.line, 'This line')}' comes before the \`criteria\` block, so it is not read.`,
    hint: 'Put the `criteria` block first, then the options.',
    example: EXAMPLE.replace('criteria', 'Snowflake\ncriteria'),
  },
} satisfies Record<string, DiagnosticSpec>;

export const COMPARISON_DIAGNOSTICS: DiagnosticSpec[] =
  Object.values(COMPARISON_DX);
