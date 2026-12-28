// removed-spellings.test.ts — the pre-1.0 legacy spellings stay removed
// (diagrammo/diagrammo#3430, decision #69).
//
// Each row is one removed form on one chart type. The form must draw exactly
// one W_UNKNOWN_DIRECTIVE on its own line, naming the replacement (or saying
// what to do instead), and the canonical spelling beside it must parse clean
// of that code. A new alias is a new silent spelling: add no rows here for it.
import { describe, expect, it } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';

interface Row {
  readonly chart: string;
  /** The removed line, as an author would write it. */
  readonly removed: string;
  /** Text the warning must carry: the did-you-mean or the instruction. */
  readonly says: string;
  /** The canonical spelling of the same line ('' when the answer is "delete it"). */
  readonly canonical: string;
  /** Lines after the removed one, making a chart that parses clean. */
  readonly body: string;
}

const FLOW = 'A -> B';
const DIRECTION_CHARTS: readonly [string, string][] = [
  ['flowchart', FLOW],
  ['state', 'Idle -> Run'],
  ['boxes-and-lines', FLOW],
  ['org', 'Alice\n  Bob'],
  ['c4', 'person Alice\nsystem Shop\nAlice -uses-> Shop'],
  ['infra', 'edge\n  -> web\nweb'],
  ['sitemap', 'Home\n  About'],
  ['pert', 'start-date 2026-01-01\nDesign 3d\nBuild 5d\nDesign -> Build'],
];

const ROWS: readonly Row[] = [
  ...DIRECTION_CHARTS.flatMap(([chart, body]): Row[] => [
    {
      chart,
      removed: 'direction LR',
      says: "Did you mean 'direction-lr'?",
      canonical: 'direction-lr',
      body,
    },
    {
      chart,
      removed: 'direction TB',
      says: "Did you mean 'direction-tb'?",
      canonical: 'direction-tb',
      body,
    },
  ]),
  {
    chart: 'gantt',
    removed: 'start 2026-01-01',
    says: "Did you mean 'start-date 2026-01-01'?",
    canonical: 'start-date 2026-01-01',
    body: 'Design 3d',
  },
  {
    chart: 'gantt',
    removed: 'sort tag:Team',
    says: "Did you mean 'lane-by Team'?",
    canonical: 'lane-by Team',
    body: 'tag Team\n  Core\nDesign 3d, team: Core',
  },
  {
    chart: 'gantt',
    removed: '[Build] collapsed: true',
    says: "Write a bare 'collapsed' at the end of the line instead.",
    canonical: '[Build] collapsed',
    body: '  Design 3d',
  },
  {
    chart: 'boxes-and-lines',
    removed: 'show-values',
    says: 'Values show by default, so delete the line.',
    canonical: '',
    body: FLOW,
  },
  {
    chart: 'tech-radar',
    removed: 'show-blip-legend',
    says: 'The blip listing shows by default, so delete the line.',
    canonical: '',
    body: '[Tools]\n  Adopt\n    Vitest',
  },
  {
    chart: 'treemap',
    removed: 'no-values',
    says: "Did you mean 'no-value'?",
    canonical: 'no-value',
    body: 'A 10\nB 20',
  },
  {
    chart: 'goal',
    removed: 'no-note',
    says: "Did you mean 'no-notes'?",
    canonical: 'no-notes',
    body: 'target 100\ncurrent 40',
  },
  {
    chart: 'map',
    removed: 'days mon-fri',
    says: "Did you mean 'workweek mon-fri'?",
    canonical: 'workweek mon-fri',
    body: 'poi Paris',
  },
  {
    chart: 'clock',
    removed: 'direction columns',
    says: "Did you mean 'direction-lr'?",
    canonical: 'direction-lr',
    body: 'London Europe/London',
  },
  {
    chart: 'bracket',
    removed: 'accent red',
    says: "Put the color at the end of the title line: 'bracket <Title> red'.",
    canonical: '',
    body: '[Round 1]\n  Ann vs Bob',
  },
  {
    chart: 'infra',
    removed: '[API] collapsed: true',
    says: "Write a bare 'collapsed' at the end of the line instead.",
    canonical: '[API] collapsed',
    body: '  web\nedge\n  -> web',
  },
  {
    chart: 'mindmap',
    removed: 'Root collapsed: true',
    says: "Write a bare 'collapsed' at the end of the line instead.",
    canonical: 'Root collapsed',
    body: '  Child',
  },
  {
    chart: 'org',
    removed: 'Alice collapsed: true',
    says: "Write a bare 'collapsed' at the end of the line instead.",
    canonical: 'Alice collapsed',
    body: '  Bob',
  },
  {
    chart: 'timeline',
    removed: '[Crew] collapsed: true',
    says: "Write a bare 'collapsed' at the end of the line instead.",
    canonical: '[Crew] collapsed',
    body: '  2026-01-01 Launch',
  },
  {
    chart: 'org',
    removed: '[Eng] collapsed: true',
    says: "Write a bare 'collapsed' at the end of the line instead.",
    canonical: '[Eng] collapsed',
    body: '  Bob',
  },
  {
    chart: 'timeline',
    removed: 'sort tag:Team',
    says: "Did you mean 'lane-by Team'?",
    canonical: 'lane-by Team',
    body: 'tag Team\n  Core\n2026-01-01 Launch, team: Core',
  },
  {
    chart: 'timeline',
    removed: 'swimlanes',
    says: 'Delete it: [Group] headers already draw as rows',
    canonical: '',
    body: '[Crew]\n  2026-01-01 Launch',
  },
  {
    chart: 'pert',
    removed: 'time-unit s',
    says: "Did you mean 'time-unit sprint'?",
    canonical: 'time-unit sprint',
    body: 'Design 3sprint\nBuild 2sprint\nDesign -> Build',
  },
  {
    chart: 'pert',
    removed: 'time-unit sp',
    says: "Did you mean 'time-unit sprint'?",
    canonical: 'time-unit sprint',
    body: 'Design 3sprint\nBuild 2sprint\nDesign -> Build',
  },
  {
    chart: 'sequence',
    removed: '== Phase == collapsed: true',
    says: "Write a bare 'collapsed' at the end of the line instead.",
    canonical: '== Phase == collapsed',
    body: 'A -hi-> B',
  },
  {
    chart: 'kanban',
    removed: '[Todo] collapsed: false',
    says: "Delete it: a line without 'collapsed' starts open.",
    canonical: '[Todo]',
    body: '  Task a',
  },
];

const removedWarnings = (src: string) =>
  parseDgmo(src).diagnostics.filter((d) => d.code === 'W_UNKNOWN_DIRECTIVE');

describe('removed pre-1.0 spellings (#3430)', () => {
  it.each(ROWS.map((r) => [`${r.chart}: ${r.removed}`, r] as const))(
    '%s warns with its replacement',
    (_name, row) => {
      const src = `${row.chart}\n${row.removed}\n${row.body}`;
      const found = removedWarnings(src);
      expect(found.map((d) => d.line)).toEqual([2]);
      expect(found[0]!.message).toContain(row.says);
    }
  );

  it.each(
    ROWS.map((r) => [`${r.chart}: ${r.canonical || '(deleted)'}`, r] as const)
  )('%s parses clean', (_name, row) => {
    const lines = [row.chart, row.canonical, row.body].filter((l) => l);
    expect(removedWarnings(lines.join('\n'))).toEqual([]);
  });

  it('a sequence note keeps collapsed: false under collapse-notes (#2981)', () => {
    const src =
      'sequence\ncollapse-notes\nA -hi-> B\nnote right of B collapsed: false\n  text';
    expect(removedWarnings(src)).toEqual([]);
  });

  it('a c4 element folds nothing: `collapsed` is no key there (#3431)', () => {
    const codes = parseDgmo(
      'c4\nShop is a system collapsed: true\nAPI is a container\n  -uses-> Shop'
    ).diagnostics.map((d) => d.code);
    expect(codes).toContain('W_UNKNOWN_METADATA_KEY');
  });
});
