// How often a render measures and serialises its own SVG, counted, never
// timed (diagrammo/diagrammo#3525, slice 2).
//
// Before slice 2, a framed chart (a subtitle or a footer) measured what it
// drew three times per render, each time from text:
//   utils/chart-frame.ts  drawingEdges and growChartFrame each serialised the
//                         live SVG to `outerHTML`, then regex-scanned it;
//   utils/export-fit.ts   fitSvgToContent scanned the output once more,
// and every scan ran ~45 attribute reads (`attrOf`) per element.
// The frame's two measurements now walk the live DOM, and the output's scan
// reads each element's attributes once.
//
// Counted with V8 precise coverage (as in tests/render-counts-3525.test.ts):
// the debugger is on and the modules are loaded afresh after counting starts.
// It imports `./perf-helpers`, which puts it in the `growth` project.
import { describe, expect, it, vi } from 'vitest';
import { Session } from 'node:inspector/promises';
import { growthExponent } from './perf-helpers';

/** `n` tasks in `n / 2` groups of two, with a subtitle and a footer. */
function framedGantt(n: number): string {
  const lines = [
    'gantt Counts',
    'subtitle Two measurements per render before #3525',
    'footnote Measured, not timed',
    'start-date 2024-01-15',
    '',
  ];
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

/**
 * Calls during `run` of each function named in `names`, keyed `name`, found in
 * scripts whose URL contains its `where`.
 */
async function callsOf(
  names: { where: string; name: string }[],
  run: () => Promise<unknown>
): Promise<Map<string, number>> {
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
    const calls = new Map(names.map(({ name }) => [name, 0]));
    for (const script of result) {
      for (const { where, name } of names) {
        if (!script.url.includes(where)) continue;
        for (const f of script.functions) {
          if (f.functionName === name)
            calls.set(name, calls.get(name)! + (f.ranges[0]?.count ?? 0));
        }
      }
    }
    await session.post('Profiler.stopPreciseCoverage');
    await session.post('Debugger.disable');
    return calls;
  } finally {
    session.disconnect();
  }
}

const COUNTED = [
  { where: '/src/utils/export-fit.ts', name: 'measureSvgContent' },
  { where: '/src/utils/export-fit.ts', name: 'attrOf' },
  // jsdom's `outerHTML` getter: one read is one serialisation of a subtree.
  {
    where: 'jsdom/lib/jsdom/living/nodes/Element-impl.js',
    name: 'get outerHTML',
  },
];

describe('a render measures its SVG without re-serialising it (#3525)', () => {
  it('a framed 96-task gantt scans text once, reads attributes ≤10 times per element, and serialises once', async () => {
    const runs: {
      n: number;
      elements: number;
      calls: Map<string, number>;
    }[] = [];
    for (const n of [48, 96]) {
      let svg = '';
      let errors: unknown[] = [];
      const calls = await callsOf(COUNTED, async () => {
        const { render } = await import('../src/render');
        const out = await render(framedGantt(n));
        svg = out.svg;
        errors = out.diagnostics.filter((d) => d.severity === 'error');
      });
      expect(errors, `gantt of ${String(n)} tasks renders clean`).toEqual([]);
      expect(svg, 'the frame is drawn').toContain('chart-footnote');
      runs.push({ n, elements: elementCount(svg), calls });
    }
    const [small, large] = runs;
    const at = (r: typeof large, k: string) => r!.calls.get(k)!;
    const summary = `measureSvgContent ${String(at(large, 'measureSvgContent'))}, attrOf ${String(at(large, 'attrOf'))}, outerHTML ${String(at(large, 'get outerHTML'))}, for ${String(large!.elements)} elements`;
    expect(large!.elements, 'the 96-task gantt draws elements').toBeGreaterThan(
      96
    );
    // The output is scanned once, by fitSvgToContent; the frame's
    // measurements read the live DOM.
    expect(at(large, 'measureSvgContent'), summary).toBe(1);
    expect(
      at(large, 'attrOf') / large!.elements,
      `attrOf calls per element: ${summary}`
    ).toBeLessThanOrEqual(10);
    // The one serialisation is the output itself.
    expect(at(large, 'get outerHTML'), summary).toBeLessThanOrEqual(1);
    // None of the three grows with the chart.
    for (const k of ['measureSvgContent', 'get outerHTML']) {
      const exponent = growthExponent(
        { n: small!.n, ms: Math.max(at(small, k), 1) },
        { n: large!.n, ms: Math.max(at(large, k), 1) }
      );
      expect(exponent, `${k}: ${summary}`).toBeLessThan(0.5);
    }
  });
});
