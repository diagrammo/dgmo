// #2040: a lowercase `highlight` line is reserved on every chart type. On a
// type that cannot read it yet it warns once and draws nothing — never an
// element named "highlight …". Covers every type in the registry.
import { describe, it, expect } from 'vitest';
import { validate } from '../src/index';
import { render } from '../src/render';
import { knownChartTypeIds } from '../src/dgmo-router';
import { DIRECTIVES_REGISTRY } from '../src/directives-registry';
import {
  DIM_CHART_TYPES,
  HIGHLIGHT_CHART_TYPES,
  liftUnsupportedEmphasis,
} from '../src/utils/emphasis';

const unsupported = knownChartTypeIds.filter(
  (id) => !HIGHLIGHT_CHART_TYPES.has(id)
);
const doc = (id: string) => `${id}\nhighlight Zed\nAlpha\n`;

describe('highlight on a chart type that cannot read it (#2040)', () => {
  it('names only registry types, the same ones the editor highlights', () => {
    const entry = DIRECTIVES_REGISTRY.find((d) => d.token === 'highlight');
    expect([...HIGHLIGHT_CHART_TYPES].sort()).toEqual(
      [...(entry?.chartTypes ?? [])].sort()
    );
    for (const id of HIGHLIGHT_CHART_TYPES)
      expect(knownChartTypeIds).toContain(id);
  });

  it.each(unsupported)('%s warns once, on the highlight line', (id) => {
    const { diagnostics } = validate(doc(id));
    const hits = diagnostics.filter(
      (d) => d.code === 'W_HIGHLIGHT_UNSUPPORTED'
    );
    expect(hits).toEqual([
      expect.objectContaining({
        line: 2,
        severity: 'warning',
        message: `highlight is not supported on ${id} yet`,
      }),
    ]);
    // No other diagnostic reads the line as content.
    for (const d of diagnostics)
      if (d !== hits[0]) expect(d.message).not.toContain('highlight Zed');
  });

  it.each(unsupported)('%s draws no "highlight …" element', async (id) => {
    const { svg, diagnostics } = await render(doc(id));
    expect(svg).not.toMatch(/highlight Zed/i);
    expect(diagnostics.map((d) => d.code)).toContain('W_HIGHLIGHT_UNSUPPORTED');
  });

  it.each([...HIGHLIGHT_CHART_TYPES])('%s keeps its own highlight', (id) => {
    const { diagnostics } = validate(doc(id));
    expect(diagnostics.map((d) => d.code)).not.toContain(
      'W_HIGHLIGHT_UNSUPPORTED'
    );
  });

  it('leaves a capitalised Highlight as content', async () => {
    const src = 'boxes-and-lines\nHighlight Reel\n';
    expect(liftUnsupportedEmphasis(src, 'boxes-and-lines')).toEqual({
      content: src,
      diagnostics: [],
    });
    const { svg } = await render(src);
    expect(svg).toContain('Highlight Reel');
  });

  it('keeps line numbers: the lifted line becomes a comment', () => {
    const lifted = liftUnsupportedEmphasis(
      'timeline\nhighlight A\n2024-01-01 A',
      'timeline'
    );
    expect(lifted.content).toBe('timeline\n//\n2024-01-01 A');
  });
});

// #3510: `dim` is the same family and takes the same path. Only sankey reads
// it; every other type, including the ones that read `highlight`, warns once
// and draws no "dim …" element.
const dimUnsupported = knownChartTypeIds.filter(
  (id) => !DIM_CHART_TYPES.has(id)
);
const dimDoc = (id: string) => `${id}\ndim Zed\nAlpha\n`;

describe('dim on a chart type that cannot read it (#3510)', () => {
  it('names only registry types, the same ones the editor offers', () => {
    const entry = DIRECTIVES_REGISTRY.find((d) => d.token === 'dim');
    expect([...DIM_CHART_TYPES].sort()).toEqual(
      [...(entry?.chartTypes ?? [])].sort()
    );
    for (const id of DIM_CHART_TYPES) {
      expect(knownChartTypeIds).toContain(id);
      expect(HIGHLIGHT_CHART_TYPES.has(id)).toBe(true);
    }
  });

  it.each(dimUnsupported)('%s warns once, on the dim line', (id) => {
    const { diagnostics } = validate(dimDoc(id));
    const hits = diagnostics.filter((d) => d.code === 'W_DIM_UNSUPPORTED');
    expect(hits).toEqual([
      expect.objectContaining({
        line: 2,
        severity: 'warning',
        message: `dim is not supported on ${id} yet`,
      }),
    ]);
    for (const d of diagnostics)
      if (d !== hits[0]) expect(d.message).not.toContain('dim Zed');
  });

  it.each(dimUnsupported)('%s draws no "dim …" element', async (id) => {
    const { svg, diagnostics } = await render(dimDoc(id));
    expect(svg).not.toMatch(/dim Zed/i);
    expect(diagnostics.map((d) => d.code)).toContain('W_DIM_UNSUPPORTED');
  });

  it.each([...DIM_CHART_TYPES])('%s keeps its own dim', (id) => {
    const { diagnostics } = validate(dimDoc(id));
    expect(diagnostics.map((d) => d.code)).not.toContain('W_DIM_UNSUPPORTED');
  });

  // The four forms of the audit (#3510): each now warns, and none is read as
  // a node, a leaf or an unexpected line.
  it.each([
    ['org', 'org Crew\n\nBlackbeard\n  Anne\n\ndim Anne\n', 6],
    ['boxes-and-lines', 'boxes-and-lines Ship\n\nA -> B\n\ndim A\n', 5],
    ['treemap', 'treemap Hold\n\nAlpha 10\nBeta 5\n\ndim Beta\n', 6],
    ['sequence', 'sequence Talk\n\nA -hi-> B\n\ndim A\n', 5],
  ])('%s: the audit form warns and draws nothing', (id, src, line) => {
    const { diagnostics } = validate(src);
    expect(diagnostics).toEqual([
      expect.objectContaining({
        line,
        severity: 'warning',
        code: 'W_DIM_UNSUPPORTED',
        message: `dim is not supported on ${id} yet`,
      }),
    ]);
  });

  it('leaves a capitalised Dim as content', async () => {
    const src = 'org Crew\nDim Reel\n';
    expect(liftUnsupportedEmphasis(src, 'org')).toEqual({
      content: src,
      diagnostics: [],
    });
    const { svg } = await render(src);
    expect(svg).toContain('Dim Reel');
  });

  it('a type that reads neither lifts both lines', () => {
    const lifted = liftUnsupportedEmphasis(
      'timeline\nhighlight A\ndim B\n2024-01-01 A',
      'timeline'
    );
    expect(lifted.content).toBe('timeline\n//\n//\n2024-01-01 A');
    expect(lifted.diagnostics.map((d) => d.code)).toEqual([
      'W_HIGHLIGHT_UNSUPPORTED',
      'W_DIM_UNSUPPORTED',
    ]);
  });
});
