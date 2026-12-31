// Baking hover CSS reads the tree the render built, not a reparse of its
// string (diagrammo/diagrammo#3525, slice 3). Counted, never timed.
//
// Before slice 3, `deriveFromSvg` set `innerHTML` on a throwaway <div> to
// find the marks' group values, a full second parse of the SVG the renderer
// had just serialized. It now reads the live tree `serializeSvg` kept, and
// parses only a string that tree did not produce.
//
// Counted with V8 precise coverage (as in tests/render-measure-3525.test.ts):
// a call of jsdom's `innerHTML` setter is one parse. A renderer clearing its
// container (`innerHTML = ''`) calls it too, so the count is the baked render's
// calls less the same chart's unbaked render's. The modules load afresh after
// counting starts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Session } from 'node:inspector/promises';
import { JSDOM } from 'jsdom';

const FIXTURES = join(__dirname, '..', 'gallery', 'fixtures');

/** Chart types with a hover spec, one gallery fixture each. */
const CASES = [
  'bar.dgmo',
  'boxes-and-lines.dgmo',
  'flowchart-groups.dgmo',
  'gantt.dgmo',
  'er.dgmo',
  'c4.dgmo',
  'bracket.dgmo',
] as const;

/** Calls of jsdom's `innerHTML` setter during `run`. */
async function parsesDuring(run: () => Promise<unknown>): Promise<number> {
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
    vi.resetModules();
    await run();
    const { result } = await session.post('Profiler.takePreciseCoverage');
    let n = 0;
    for (const script of result) {
      if (!script.url.includes('jsdom/lib/jsdom/living/domparsing/InnerHTML'))
        continue;
      for (const f of script.functions)
        if (f.functionName === 'set innerHTML') n += f.ranges[0]?.count ?? 0;
    }
    await session.post('Profiler.stopPreciseCoverage');
    await session.post('Debugger.disable');
    return n;
  } finally {
    session.disconnect();
  }
}

/**
 * `fn` with a `document` to parse in. `render` deletes the DOM globals it
 * installed when it returns, so the reference parse brings its own.
 */
function withDocument<T>(fn: () => T): T {
  if (typeof document !== 'undefined') return fn();
  Object.defineProperty(globalThis, 'document', {
    value: new JSDOM('').window.document,
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    delete (globalThis as { document?: Document }).document;
  }
}

/** The baked hover `<style>`'s rules, or '' when none. */
function bakedCss(svg: string): string {
  return /<style>([^<]*:hover[^<]*)<\/style>/.exec(svg)?.[1] ?? '';
}

describe('baking hover CSS reads the live tree (#3525)', () => {
  for (const file of CASES) {
    it(`${file}: no reparse, and the CSS a reparse bakes`, async () => {
      const content = readFileSync(join(FIXTURES, file), 'utf8');
      let baked = '';
      let chartType: string | undefined;
      const parses = await parsesDuring(async () => {
        const { render } = await import('../src/render');
        const out = await render(content);
        baked = out.svg;
        chartType = out.chartType;
      });
      const unbaked = await parsesDuring(async () => {
        const { render } = await import('../src/render');
        await render(content, { bakeHover: false });
      });
      expect(
        parses - unbaked,
        `${file}: parses baking adds (${String(parses)} baked, ${String(unbaked)} unbaked)`
      ).toBe(0);
      const css = bakedCss(baked);
      expect(css, `${file} bakes hover CSS`).not.toBe('');

      // The old path on the same bytes: a parse of the shipped string must
      // find the marks the live tree gave (the style block it now carries
      // is not a mark, so it changes nothing).
      const { hoverCssFor } = await import('../src/utils/hover-styles');
      const reparsed = withDocument(() => hoverCssFor(baked, chartType));
      // A chart with fold toggles carries the toggle cue after the hover
      // rules, in the same block (`injectToggleCue`); it is not derived.
      const rest = css.slice(reparsed.length);
      expect(css.startsWith(reparsed), `${file}: reparse`).toBe(true);
      expect(rest === '' || rest.startsWith('[data-dgmo-cue='), rest).toBe(
        true
      );
      expect(reparsed, `${file}: the reparse pairs marks`).toContain(
        'svg:has('
      );
    });
  }
});
