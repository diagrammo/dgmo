// How er's role classification and gantt's schedule grow, counted, never
// timed (diagrammo/diagrammo#3527, slice 3: er, gantt).
//
// V8's block coverage counts how many times every block of code ran (see
// tests/sequence-call-growth.test.ts for why the debugger is on and counting
// starts before the code loads). A pass that is linear in its input runs its
// hottest block about twice as often when the input doubles; one that scans a
// whole list per item runs it four times as often. Before #3527:
//   er/classify.ts      filtered every relationship once per table, for its
//                       external relationships and its self-loop
//                       (tables × relationships; 96 → 192 tables: 19,968 →
//                       80,448 runs);
//   gantt/calculator.ts searched the whole group tree once per task in a
//                       group, for the group's offset (`findGroupOffset`,
//                       tasks × nodes; 48 → 96 tasks: 1,704 → 6,864 runs).
// Both now read an index built once (376 → 760 and 72 → 144 runs).
//
// Not covered: gantt's `children.indexOf(node)` after a parallel block scans
// that block's siblings, which only parallel blocks pay.
//
// It imports `./perf-helpers`, which puts it in the `growth` project: run on
// its own and without the suite's coverage, which would share these counters.
import { describe, expect, it, vi } from 'vitest';
import { Session } from 'node:inspector/promises';
import type { ERRelationship, ERTable } from '../src/er/types';
import { parseGantt } from '../src/gantt/parser';
import { growthExponent } from './perf-helpers';

/**
 * `n` tables: each has a key, a foreign key to the table before it and a
 * name, and every fifth table also points at itself. Two relationships per
 * table on average, so the input itself is linear.
 */
function erInput(n: number): {
  tables: ERTable[];
  relationships: ERRelationship[];
} {
  const tables: ERTable[] = [];
  const relationships: ERRelationship[] = [];
  for (let i = 0; i < n; i++) {
    const id = `table_${String(i)}`;
    tables.push({
      id,
      name: id,
      columns: [
        { name: 'id', constraints: ['pk'], lineNumber: 1 },
        { name: 'parent_id', constraints: ['fk'], lineNumber: 1 },
        { name: 'name', constraints: [], lineNumber: 1 },
      ],
      metadata: {},
      lineNumber: i + 1,
    });
    if (i > 0) {
      relationships.push({
        source: `table_${String(i - 1)}`,
        target: id,
        cardinality: { from: '1', to: '*' },
        lineNumber: i + 1,
      });
    }
    if (i > 2) {
      relationships.push({
        source: id,
        target: `table_${String((i * 7) % i)}`,
        cardinality: { from: '*', to: '1' },
        lineNumber: i + 1,
      });
    }
    if (i % 5 === 0) {
      relationships.push({
        source: id,
        target: id,
        cardinality: { from: '1', to: '*' },
        lineNumber: i + 1,
      });
    }
  }
  return { tables, relationships };
}

/**
 * `n` tasks in `n / 2` groups of two, each group starting a week after the
 * project start (`+1w [Group i]`), so every task reads its group's offset.
 * A gantt keeps its first GANTT_MAX_TASKS (100) tasks, so gantt is measured
 * at 48 → 96 tasks.
 */
function ganttSource(n: number): string {
  const lines = ['gantt Growth', 'start-date 2024-01-15', ''];
  for (let g = 0; g < n / 2; g++) {
    lines.push(`+1w [Group ${String(g)}]`);
    for (let t = 0; t < 2; t++) {
      lines.push(`  Task ${String(g)}-${String(t)} 2d`);
    }
  }
  return lines.join('\n');
}

/**
 * The run count of the hottest block of `file` during each of `runs`, in
 * order — the same counter as tests/sequence-call-growth.test.ts.
 */
async function hottestBlock(
  file: string,
  runs: readonly (() => unknown)[]
): Promise<number[]> {
  const session = new Session();
  session.connect();
  try {
    await session.post('Debugger.enable');
    await session.post('Profiler.enable');
    await session.post('Profiler.startPreciseCoverage', {
      callCount: true,
      detailed: true,
    });
    await session.post('Profiler.takePreciseCoverage');
    // Code compiled before counting began does not count: load it afresh.
    vi.resetModules();
    const counts: number[] = [];
    for (const run of runs) {
      await run();
      const { result } = await session.post('Profiler.takePreciseCoverage');
      let max = 0;
      for (const script of result) {
        if (!script.url.includes(`/src/${file}`)) continue;
        for (const f of script.functions) {
          for (const r of f.ranges) max = Math.max(max, r.count);
        }
      }
      counts.push(max);
    }
    await session.post('Profiler.stopPreciseCoverage');
    await session.post('Debugger.disable');
    return counts;
  } finally {
    session.disconnect();
  }
}

const ER_SIZES = [96, 192] as const;
const GANTT_SIZES = [48, 96] as const;

const er = (n: number) => {
  const { tables, relationships } = erInput(n);
  return async () =>
    (await import('../src/er/classify')).classifyEREntities(
      tables,
      relationships
    );
};

const gantt = (n: number) => {
  const src = ganttSource(n);
  return async () => {
    const { parseGantt: parse } = await import('../src/gantt/parser');
    const { calculateSchedule } = await import('../src/gantt/calculator');
    return calculateSchedule(parse(src));
  };
};

describe('er classification and gantt scheduling grow linearly, by count (#3527)', () => {
  it('the generated gantt parses clean, with every task in an offset group', () => {
    const [, large] = GANTT_SIZES;
    const parsed = parseGantt(ganttSource(large));
    expect(parsed.error).toBeNull();
    expect(parsed.diagnostics.filter((d) => d.severity === 'error')).toEqual(
      []
    );
    const groups = parsed.nodes.filter((n) => n.kind === 'group');
    expect(groups).toHaveLength(large / 2);
    for (const g of groups) {
      if (g.kind === 'group') expect(g.offset).toBeTruthy();
    }
  });

  for (const [what, file, input, [SMALL, LARGE]] of [
    ['er roles (classifyEREntities)', 'er/classify.ts', er, ER_SIZES],
    [
      'a gantt schedule (calculateSchedule)',
      'gantt/calculator.ts',
      gantt,
      GANTT_SIZES,
    ],
  ] as const) {
    it(`${what}: the hottest block of ${file} runs under 3× as often at ${String(LARGE)} as at ${String(SMALL)}`, async () => {
      const small = input(SMALL);
      const large = input(LARGE);
      // Each size twice: the second reading of a size must equal the first,
      // or the counts are not counting the work.
      const [s1, l1, s2, l2] = await hottestBlock(file, [
        small,
        large,
        small,
        large,
      ]);
      expect(s1, `${file} ran no counted block`).toBeGreaterThan(0);
      expect([s2, l2], 'a second reading of each size').toEqual([s1, l1]);
      const exponent = growthExponent(
        { n: SMALL, ms: s1! },
        { n: LARGE, ms: l1! }
      );
      expect(
        l1! / s1!,
        `${what}: ${String(s1)} → ${String(l1)} runs of the hottest block of ${file} (exponent ${exponent.toFixed(2)})`
      ).toBeLessThan(3);
    });
  }
});
