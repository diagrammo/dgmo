// The line-separator gauntlet (diagrammo/diagrammo#3514). Nightly on anchor
// only: `pnpm test:growth`, from scripts/nightly-gate.sh in the workspace repo.
//
// The #3415 shape, for every chart type in the registry: a token run repeated n
// times, then a line terminator a regex `.` refuses but `split('\n')` keeps
// (U+2028, U+2029, lone CR), then `x`, handed to the type's own parser — the
// public per-type entry, not parseDgmo(). Before #3514 arc read k = 1.98 on
// such a line against 0.77 with a space in its place.
//
// Each case is compared with its control: the same line with a space where the
// terminator was. A parser that normalizes at entry reads both the same.
import { describe, expect, it } from 'vitest';
import { CHART_TYPE_REGISTRY } from '../../src/chart-type-registry';
import { parseDgmoChartType } from '../../src/chart-type-detect';
import { highlightDgmo } from '../../src/editor/highlight-api';
import { parseVisualization } from '../../src/visualizations/parse';
import { parseExtendedChart } from '../../src/data-chart-parser';
import { parseDataRowValues } from '../../src/chart';
import { validateDiagram } from '../../src/validate-diagram';
import { extractPaletteDirective } from '../../src/palettes/directive';
import { extractCanvasSizeDirective } from '../../src/canvas-size-directive';
import { extractSymbols as extractErSymbols } from '../../src/er/parser';
import { extractSymbols as extractFlowchartSymbols } from '../../src/graph/flowchart-parser';
import { extractSymbols as extractInfraSymbols } from '../../src/infra/parser';
import { extractSymbols as extractClassSymbols } from '../../src/class/parser';
import { extractPertSymbols } from '../../src/pert/parser';
import { parseFirstLine } from '../../src/utils/parsing';
import { parseInlineMarkdown } from '../../src/utils/inline-markdown';
import { parseInArrowLabel } from '../../src/utils/arrows';
import { parseTimelineDate } from '../../src/timeline/parser';
import { parseFixedOffset } from '../../src/clock/resolve';
import { extractSection, parseTypeAliases } from '../../src/agent-reference';
import { dgmoParser } from '../../src/editor';
import { setPinnedNow } from '../../src/utils/now';
import { measureGrowth } from '../perf-helpers';

setPinnedNow(Date.parse('2026-01-15T09:00:00Z'));

// Tokens that made some parser superlinear on 2026-12-25 (probe-3514), plus
// the #3415 sequence unit.
const UNITS = [
  '.<-*-\t<',
  '-> ',
  '<-> ',
  'A -> B: ',
  '[*] -> ',
  '[a] ',
  '#a ',
  '"a" ',
];
const SEPS = { U2028: ' ', U2029: ' ', CR: '\r' };

// A screen at two sizes, best of three, so a linear case costs microseconds.
const SCREEN_SMALL = 100;
const SCREEN_LARGE = 400;
const SCREEN_LIMIT = 1.5;
// The full measurement, for a case the screen could not clear.
const SMALL = 50;
const LARGE = 200;
const MARGIN = 0.3;

function fastest(run: () => unknown): number {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const started = performance.now();
    run();
    best = Math.min(best, performance.now() - started);
  }
  return Math.max(best, 0.01);
}

// Public text entries outside the registry: they take raw text and do not go
// through a chart type's parser (`/advanced`, `/highlight`, `/editor`). The
// line helpers (parseFirstLine, parseInlineMarkdown, …) take one line, but a
// caller may hand them one holding U+2028, so they are measured too.
const EXTRA: {
  id: string;
  header: string;
  parse: (text: string) => unknown;
}[] = [
  { id: 'parseVisualization', header: '', parse: parseVisualization },
  { id: 'parseDgmoChartType', header: '', parse: parseDgmoChartType },
  { id: 'highlightDgmo', header: 'sequence\n', parse: highlightDgmo },
  {
    id: 'parseExtendedChart',
    header: 'sankey\n',
    parse: (t) => parseExtendedChart(t),
  },
  { id: 'parseDataRowValues', header: '', parse: (t) => parseDataRowValues(t) },
  {
    id: 'validateDiagram',
    header: 'sequence\n',
    parse: (t) => validateDiagram(t),
  },
  {
    id: 'extractPaletteDirective',
    header: 'bar\n',
    parse: extractPaletteDirective,
  },
  {
    id: 'extractCanvasSizeDirective',
    header: 'bar\nsize ',
    parse: (t) => extractCanvasSizeDirective(t, 'bar'),
  },
  { id: 'extractErSymbols', header: 'er\n', parse: extractErSymbols },
  {
    id: 'extractFlowchartSymbols',
    header: 'flowchart\n',
    parse: extractFlowchartSymbols,
  },
  { id: 'extractInfraSymbols', header: 'infra\n', parse: extractInfraSymbols },
  { id: 'extractClassSymbols', header: 'class\n', parse: extractClassSymbols },
  { id: 'extractPertSymbols', header: 'pert\n', parse: extractPertSymbols },
  { id: 'parseFirstLine', header: 'sequence ', parse: parseFirstLine },
  { id: 'parseInlineMarkdown', header: '', parse: parseInlineMarkdown },
  {
    id: 'parseInArrowLabel',
    header: '',
    parse: (t) => parseInArrowLabel(t, 1),
  },
  { id: 'parseTimelineDate', header: '', parse: parseTimelineDate },
  { id: 'parseFixedOffset', header: 'UTC', parse: parseFixedOffset },
  { id: 'parseTypeAliases', header: '## sequence\n', parse: parseTypeAliases },
  {
    id: 'extractSection',
    header: '## sequence\n',
    parse: (t) => extractSection(t, 'sequence'),
  },
  {
    id: 'dgmoParser (editor)',
    header: 'sequence\n',
    parse: (t) => dgmoParser.parse(t),
  },
];
const ENTRIES = [
  ...CHART_TYPE_REGISTRY.map((d) => ({
    id: d.id,
    header: `${d.id}\n`,
    parse: d.parse as (text: string) => unknown,
  })),
  ...EXTRA,
];

describe('line-separator gauntlet: every public parser, called directly', () => {
  for (const d of ENTRIES) {
    it(`${d.id}`, () => {
      const slow: string[] = [];
      for (const [sepName, sep] of Object.entries(SEPS)) {
        for (const unit of UNITS) {
          const line = (n: number, s: string) =>
            `${d.header}${unit.repeat(n)}${s}x`;
          const screen =
            Math.log(
              fastest(() => d.parse(line(SCREEN_LARGE, sep))) /
                fastest(() => d.parse(line(SCREEN_SMALL, sep)))
            ) / Math.log(SCREEN_LARGE / SCREEN_SMALL);
          if (screen < SCREEN_LIMIT) continue;
          const measure = (s: string) =>
            measureGrowth({
              small: SMALL,
              large: LARGE,
              prepare: (n) => line(n, s),
              run: (text) => d.parse(text),
              limit: SCREEN_LIMIT,
            });
          const k = measure(sep);
          const control = measure(' ');
          if (k >= Math.max(SCREEN_LIMIT, control + MARGIN)) {
            slow.push(
              `${JSON.stringify(unit)} + ${sepName}: k=${k.toFixed(2)} (control ${control.toFixed(2)})`
            );
          }
        }
      }
      expect(slow, `${d.id}: superlinear on a line terminator`).toEqual([]);
    }, 600_000);
  }
});
