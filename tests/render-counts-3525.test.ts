// What a render repeats per element and per sample, counted, never timed
// (diagrammo/diagrammo#3525, slice 1).
//
// Before #3525:
//   utils/export-fit.ts  built a `new RegExp` on every attribute and style
//                        property read: ~45 reads per output element, so a
//                        96-task gantt constructed tens of thousands of them.
//   utils/expr-eval.ts   lexed each expression once per sample, twice over
//                        (the overflow check, then the renderer): `tokenize`
//                        ran 3,618 times for 4 expressions.
// Each reader regex is now compiled once per name, and an expression's tokens
// once per expression.
//
// The `tokenize` count is V8 precise coverage (as in
// tests/er-gantt-call-growth.test.ts): the debugger is on and the module is
// loaded afresh after counting starts. It imports `./perf-helpers`, which
// puts it in the `growth` project, run without the suite's coverage.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Session } from 'node:inspector/promises';
import { growthExponent } from './perf-helpers';

/** `n` tasks in `n / 2` groups of two. GANTT_MAX_TASKS is 100. */
function ganttSource(n: number): string {
  const lines = ['gantt Counts', 'start-date 2024-01-15', ''];
  for (let g = 0; g < n / 2; g++) {
    lines.push(`[Group ${String(g)}]`);
    for (let t = 0; t < 2; t++)
      lines.push(`  Task ${String(g)}-${String(t)} 2d`);
  }
  return lines.join('\n');
}

/** Elements in an SVG string: every opening tag. */
function elementCount(svg: string): number {
  return (svg.match(/<[a-zA-Z]/g) ?? []).length;
}

/** `new RegExp` constructions during `run`, by every caller. */
async function regexpsBuilt(
  run: () => Promise<unknown>
): Promise<{ built: number; result: unknown }> {
  let built = 0;
  const Native = globalThis.RegExp;
  class CountingRegExp extends Native {
    constructor(pattern: string | RegExp, flags?: string) {
      super(pattern, flags);
      built++;
    }
  }
  vi.stubGlobal('RegExp', CountingRegExp);
  try {
    const result = await run();
    return { built, result };
  } finally {
    vi.unstubAllGlobals();
  }
}

/** Calls of the function named `name` in `src/<file>` during `run`. */
async function callsOf(
  file: string,
  name: string,
  run: () => Promise<unknown>
): Promise<number> {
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
    await run();
    const { result } = await session.post('Profiler.takePreciseCoverage');
    let calls = 0;
    for (const script of result) {
      if (!script.url.includes(`/src/${file}`)) continue;
      for (const f of script.functions) {
        if (f.functionName === name) calls += f.ranges[0]?.count ?? 0;
      }
    }
    await session.post('Profiler.stopPreciseCoverage');
    await session.post('Debugger.disable');
    return calls;
  } finally {
    session.disconnect();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a render compiles its readers once, by count (#3525)', () => {
  it('a 96-task gantt builds at most 10 RegExps per output element, and no more at 96 tasks than at 48', async () => {
    const { render } = await import('../src/render');
    const counts: { n: number; built: number; elements: number }[] = [];
    for (const n of [48, 96]) {
      const { built, result } = await regexpsBuilt(() =>
        render(ganttSource(n))
      );
      const { svg, diagnostics } = result as Awaited<ReturnType<typeof render>>;
      expect(
        diagnostics.filter((d) => d.severity === 'error'),
        `gantt of ${String(n)} tasks renders clean`
      ).toEqual([]);
      counts.push({ n, built, elements: elementCount(svg) });
    }
    const [small, large] = counts;
    expect(large!.elements, 'the 96-task gantt draws elements').toBeGreaterThan(
      96
    );
    expect(
      large!.built / large!.elements,
      `${String(large!.built)} RegExps for ${String(large!.elements)} elements`
    ).toBeLessThanOrEqual(10);
    // A reader built once per name does not grow with the chart; one built
    // per read grows with it (exponent ~1). The floor of 1 keeps a zero
    // count from dividing by zero.
    const exponent = growthExponent(
      { n: small!.n, ms: Math.max(small!.built, 1) },
      { n: large!.n, ms: Math.max(large!.built, 1) }
    );
    expect(
      exponent,
      `RegExps built: ${String(small!.built)} at 48 tasks → ${String(large!.built)} at 96`
    ).toBeLessThan(0.5);
  });

  it('a 4-expression function chart lexes each expression once', async () => {
    const src = [
      'function Counts',
      '',
      'x-axis -5..5',
      '',
      'wave: sin(x) * 2',
      'bowl: x^2 / 4',
      'ramp: 0.5 * x + 1',
      'decay: exp(-x / 3)',
    ].join('\n');
    let diagnostics: { severity: string }[] = [];
    const calls = await callsOf('utils/expr-eval.ts', 'tokenize', async () => {
      const { render } = await import('../src/render');
      ({ diagnostics } = await render(src));
    });
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(calls, 'tokenize ran').toBeGreaterThan(0);
    expect(calls, `tokenize ran ${String(calls)} times`).toBeLessThanOrEqual(4);
  });
});
