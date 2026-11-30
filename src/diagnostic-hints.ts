// The "add something like this" half of each empty-body warning. The example
// is real DGMO written in the syntax the guides teach, and
// tests/diagnostic-hints.test.ts parses every one and asserts it draws data, so
// a hint can no longer quote syntax the parser has dropped (#2506).

export interface DiagnosticHint {
  /** The warning text, ending in the example. */
  message: string;
  /** Body lines that parse clean under the chart type's header. */
  example: string;
}

const hint = (
  lead: string,
  example: string,
  shown = example
): DiagnosticHint => ({
  message: `${lead} ${shown.includes('\n') ? shown.replace(/\n/g, ' / ') : shown}`,
  example,
});

export const HINTS = {
  bar: hint('No data points found. Add data like:', 'Item A 123'),
  funnel: hint('No data found. Add data like:', 'Item A 123'),
  scatter: hint(
    'No scatter points found. Add points like:',
    'Item A 3 4',
    'Item A 3 4 (x y), or Item A 3 4 10 (x y size)'
  ),
  heatmapRows: hint(
    'No heatmap data found. Add rows like:',
    'Row A 5 4 3',
    'Row A 5 4 3 (a label, then one value per column)'
  ),
  heatmapColumns: hint(
    'No columns defined. Add a line like:',
    'columns Jan, Feb, Mar'
  ),
  function: hint(
    'No functions found. Add functions like:',
    'Wave blue: sin(x)',
    'Wave blue: sin(x) (a label, an optional color, a colon, an expression)'
  ),
  sankey: hint('No links found. Add links like:', 'Source -> Target 123'),
  histogram: hint(
    'No values found. Add numbers, any number per line:',
    '12 15 17.5'
  ),
  wordcloud: hint(
    'No words found. Add words like:',
    'word 5',
    '"word 5" (a word, then a weight), one per line, or paste freeform text'
  ),
  arc: hint('No links found. Add links like:', 'Alice -> Bob 5'),
  quadrant: hint(
    'No data points found. Add points like:',
    'Item A 0.5 0.7',
    'Item A 0.5 0.7 (x y, each from 0 to 1)'
  ),
} as const satisfies Record<string, DiagnosticHint>;
