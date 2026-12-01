// A tag legend that wraps onto extra rows never lands on the diagram (#2572).
// Renderers once reserved one LEGEND_HEIGHT whatever the legend drew, and the
// shared max-height helper counted only the active capsule's entry rows, never
// inactive pills wrapping onto a row of their own.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getPalette } from '../src/palettes';
import { parseC4 } from '../src/c4/parser';
import { layoutC4Components, layoutC4Context } from '../src/c4/layout';
import { renderC4Containers, renderC4Context } from '../src/c4/renderer';
import { LEGEND_HEIGHT } from '../src/utils/legend-constants';
import {
  computeLegendLayout,
  getMaxLegendReservedHeight,
} from '../src/utils/legend-layout';
import type { LegendConfig } from '../src/utils/legend-types';

function translateOf(el: Element | null): { x: number; y: number; k: number } {
  const t = el?.getAttribute('transform') ?? '';
  const m = /translate\(\s*([-\d.e]+)[\s,]+([-\d.e]+)\s*\)/.exec(t);
  const k = /scale\(\s*([-\d.e]+)/.exec(t);
  return {
    x: m ? Number(m[1]) : 0,
    y: m ? Number(m[2]) : 0,
    k: k ? Number(k[1]) : 1,
  };
}

/** Bottom of the fixed legend strip and top of the drawing, in svg px. */
function c4Clearance(
  el: HTMLDivElement,
  layout: ReturnType<typeof layoutC4Context>
): { legendBottom: number; bodyTop: number } {
  const strip = el.querySelector('.c4-legend-fixed');
  const stripY = translateOf(strip).y;
  let legendBottom = 0;
  strip?.querySelectorAll('[data-legend-group]').forEach((g) => {
    legendBottom = Math.max(
      legendBottom,
      stripY + translateOf(g).y + LEGEND_HEIGHT
    );
  });
  const content = [...el.querySelectorAll('svg > g')].find(
    (g) =>
      !g.classList.contains('c4-legend-fixed') &&
      /scale\(/.test(g.getAttribute('transform') ?? '')
  )!;
  const { y, k } = translateOf(content);
  const tops = [
    ...layout.nodes.map((n) => n.y - n.height / 2),
    ...layout.groupBoundaries.map((b) => b.y),
    ...(layout.boundary ? [layout.boundary.y] : []),
  ];
  return { legendBottom, bodyTop: y + k * Math.min(...tops) };
}

// The app's live preview, not export: the legend is a fixed strip at the pane
// width with every inactive group as a pill. This is the owner's report — the
// Crew and Risk pills wrapped onto a second row over the person cards.
describe('c4 preview legend wraps clear of the diagram (#2572)', () => {
  const src = readFileSync(
    join(__dirname, 'fixtures', 'c4-legend-wrap.dgmo'),
    'utf8'
  );
  const palette = getPalette('nord').dark;

  function preview(
    draw: (el: HTMLDivElement) => void,
    w: number,
    h: number
  ): HTMLDivElement {
    const el = document.createElement('div');
    Object.defineProperty(el, 'clientWidth', { value: w });
    Object.defineProperty(el, 'clientHeight', { value: h });
    draw(el);
    return el;
  }

  it.each([
    [360, 700],
    [570, 700],
    [570, 420],
  ])('context view at %ix%i', (w, h) => {
    const parsed = parseC4(src, palette);
    const layout = layoutC4Context(parsed);
    const el = preview(
      (el) =>
        renderC4Context(
          el,
          parsed,
          layout,
          palette,
          true,
          undefined,
          undefined,
          'Technology'
        ),
      w,
      h
    );
    // The legend must actually wrap, or this proves nothing.
    expect(
      el.querySelectorAll('.c4-legend-fixed [data-legend-group]').length
    ).toBeGreaterThan(1);
    const { legendBottom, bodyTop } = c4Clearance(el, layout);
    expect(legendBottom).toBeGreaterThan(LEGEND_HEIGHT * 2);
    expect(legendBottom).toBeLessThanOrEqual(bodyTop);
  });

  it.each([
    [360, 700],
    [570, 700],
  ])('components view at %ix%i', (w, h) => {
    const parsed = parseC4(src, palette);
    const layout = layoutC4Components(
      parsed,
      'Harbor Authority',
      'Manifest API'
    );
    const el = preview(
      (el) =>
        renderC4Containers(
          el,
          parsed,
          layout,
          palette,
          true,
          undefined,
          undefined,
          'Technology'
        ),
      w,
      h
    );
    // The legend must actually wrap, or this proves nothing.
    expect(
      el.querySelectorAll('.c4-legend-fixed [data-legend-group]').length
    ).toBeGreaterThan(1);
    const { legendBottom, bodyTop } = c4Clearance(el, layout);
    expect(legendBottom).toBeGreaterThan(LEGEND_HEIGHT * 2);
    expect(legendBottom).toBeLessThanOrEqual(bodyTop);
  });
});

describe('shared legend layout counts every row it draws (#2572)', () => {
  const entries = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      value: `Value number ${i}`,
      color: '#888888',
    }));
  const config = (showInactivePills: boolean): LegendConfig => ({
    groups: [
      { name: 'Technology', entries: entries(7) },
      { name: 'Crew', entries: entries(2) },
      { name: 'Risk', entries: entries(2) },
    ],
    position: { placement: 'top-center', titleRelation: 'below-title' },
    mode: 'preview',
    showInactivePills,
  });

  it('starts the next row under a capsule whose entries wrap', () => {
    const layout = computeLegendLayout(
      config(true),
      { activeGroup: 'Technology' },
      400
    );
    const capsule = layout.activeCapsule!;
    expect(capsule.height).toBeGreaterThan(LEGEND_HEIGHT);
    for (const pill of layout.pills)
      if (pill.y > capsule.y)
        expect(pill.y).toBeGreaterThanOrEqual(capsule.y + capsule.height);
    const bottom = Math.max(
      capsule.y + capsule.height,
      ...layout.pills.map((p) => p.y + p.height)
    );
    expect(layout.height).toBe(bottom);
  });

  it('reserves the inactive pills that wrap onto their own row', () => {
    for (const w of [300, 400, 570, 800]) {
      const c = config(true);
      const reserved = getMaxLegendReservedHeight(c, w);
      for (const activeGroup of [null, 'Technology', 'Crew', 'Risk'])
        expect(reserved).toBeGreaterThanOrEqual(
          computeLegendLayout(c, { activeGroup }, w).height
        );
    }
  });
});

// Every renderer that draws a legend sizes its band from the legend layout,
// not from one LEGEND_HEIGHT. A renderer reaches the measurement through one
// of these; one that reaches none is checked by hand and listed with why.
describe('every legend renderer measures its band (#2572)', () => {
  const SRC = join(__dirname, '..', 'src');
  const DRAWS = /renderIntegratedLegend\(|renderLegendD3\(/;
  const MEASURES =
    /integratedLegendHeight\(|getMaxLegendReservedHeight\(|getLegendReservedHeight\(|computeLegendLayout\(|getLegendExtent\(|mapLegendBand|legendBandHeight/;
  const EXEMPT: Record<string, string> = {
    'utils/card.ts': 'draws a legend into a band its caller measured',
    'utils/inline-header.ts': 'takes the measured legend height as input',
    'map/renderer.ts': 'map/legend-band.ts measures with computeLegendLayout',
    'body/renderer.ts':
      'lays the legend out first and starts the figures under its drawn height (#2420)',
  };

  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });
  }

  const drawers = walk(SRC)
    .map((p) => p.slice(SRC.length + 1))
    .filter((rel) => !rel.startsWith('utils/legend-'))
    .filter((rel) => DRAWS.test(readFileSync(join(SRC, rel), 'latin1')));

  it('finds the legend renderers', () => {
    expect(drawers.length).toBeGreaterThan(25);
  });

  it.each(drawers)('%s', (rel) => {
    if (EXEMPT[rel]) return;
    const dir = rel.split('/')[0];
    const siblings = walk(join(SRC, dir)).map((p) => readFileSync(p, 'latin1'));
    expect(siblings.some((t) => MEASURES.test(t))).toBe(true);
  });
});
