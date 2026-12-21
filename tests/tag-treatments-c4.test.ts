// Tag treatments on C4 cards (#2965).
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseC4 } from '../src/c4/parser';
import { layoutC4Containers, layoutC4Context } from '../src/c4/layout';
import { renderC4Containers, renderC4Context } from '../src/c4/renderer';
import { getPalette } from '../src/palettes';
import { FADED_TREATMENT_OPACITY } from '../src/utils/tag-treatments';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  for (const [k, v] of [
    ['document', win.document],
    ['window', win],
    ['navigator', win.navigator],
    ['HTMLElement', win.HTMLElement],
  ] as const) {
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
  }
});

const P = getPalette('nord').light;

const SRC = [
  'c4',
  'tag Stage as st',
  '  Live green',
  '  Retiring faded bold orange',
  '  Dropped struck red',
  'tag Team as tm',
  '  Core purple',
  '  Edge teal',
  '',
  'Bank is a system',
  '  containers',
  '    Web is a container st: Live, tm: Core',
  '    Old is a container st: Retiring, tm: Core',
  '    Gone is a container st: Dropped, tm: Edge',
  '',
].join('\n');

const CTX = [
  'c4',
  'tag Stage as st',
  '  Live green',
  '  Retiring faded bold orange',
  '  Dropped struck red',
  '',
  'Web is a system st: Live',
  'Old is a system st: Retiring',
  'Gone is a system st: Dropped',
  '',
].join('\n');

function containers(src: string, active: string | null) {
  const parsed = parseC4(src, P);
  const layout = layoutC4Containers(parsed, 'Bank');
  const el = document.createElement('div');
  document.body.appendChild(el);
  renderC4Containers(
    el,
    parsed,
    layout,
    P,
    false,
    undefined,
    {
      width: 800,
      height: 600,
    },
    active
  );
  return el.querySelector('svg')!;
}
function context(src: string, active: string | null) {
  const parsed = parseC4(src, P);
  const layout = layoutC4Context(parsed);
  const el = document.createElement('div');
  document.body.appendChild(el);
  renderC4Context(
    el,
    parsed,
    layout,
    P,
    false,
    undefined,
    {
      width: 800,
      height: 600,
    },
    active
  );
  return el.querySelector('svg')!;
}
const card = (svg: SVGSVGElement, name: string) =>
  [...svg.querySelectorAll<SVGGElement>('.c4-card')].find((g) =>
    g.textContent!.includes(name)
  )!;
const rect = (g: Element) => g.querySelector(':scope > rect')!;
const nameText = (g: Element, name: string) =>
  [...g.querySelectorAll(':scope > text')].find((t) => t.textContent === name)!;

const VIEWS = [
  ['containers', containers, SRC],
  ['context', context, CTX],
] as const;

describe('c4 tag treatments', () => {
  it('parses each accepted treatment and keeps the value name clean', () => {
    const p = parseC4(SRC, P);
    const e = p.tagGroups[0]!.entries;
    expect(e.map((x) => x.value)).toEqual(['Live', 'Retiring', 'Dropped']);
    expect(e[1]!.treatments).toEqual(['faded', 'bold']);
    expect(e[2]!.treatments).toEqual(['struck']);
    expect(p.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('refuses dashed with a warning and keeps the value name clean', () => {
    const p = parseC4(
      ['c4', 'tag Stage', '  Proposed dashed blue', '  Live green', ''].join(
        '\n'
      ),
      P
    );
    expect(p.tagGroups[0]!.entries[0]!.value).toBe('Proposed');
    expect(p.tagGroups[0]!.entries[0]!.treatments).toBeUndefined();
    const w = p.diagnostics.filter((d) => d.severity === 'warning');
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain("'dashed' is not drawn in c4");
  });

  for (const [view, draw, src] of VIEWS) {
    describe(view, () => {
      it('draws bold as a thicker border and struck as a line through the name', () => {
        const svg = draw(src, 'Stage');
        expect(
          Number(rect(card(svg, 'Old')).getAttribute('stroke-width'))
        ).toBeGreaterThan(
          Number(rect(card(svg, 'Web')).getAttribute('stroke-width'))
        );
        expect(
          nameText(card(svg, 'Gone'), 'Gone').nextElementSibling?.hasAttribute(
            'data-struck-line'
          )
        ).toBe(true);
        expect(
          nameText(card(svg, 'Web'), 'Web').getAttribute('text-decoration')
        ).toBeNull();
      });

      it('draws faded on the children, never on the card', () => {
        const svg = draw(src, 'Stage');
        const old = card(svg, 'Old');
        expect(old.getAttribute('opacity')).toBeNull();
        expect(rect(old).getAttribute('opacity')).toBe(
          String(FADED_TREATMENT_OPACITY)
        );
        expect(rect(card(svg, 'Web')).getAttribute('opacity')).toBeNull();
      });

      it('draws nothing under another group, or none', () => {
        const plain = Number(
          rect(card(draw(src, 'Stage'), 'Web')).getAttribute('stroke-width')
        );
        for (const active of ['Team', null]) {
          const svg = draw(src, active);
          for (const n of ['Old', 'Gone']) {
            const g = card(svg, n);
            expect(Number(rect(g).getAttribute('stroke-width'))).toBe(plain);
            expect(rect(g).getAttribute('opacity')).toBeNull();
            expect(nameText(g, n).getAttribute('text-decoration')).toBeNull();
          }
        }
      });

      it('the legend entry wears the value treatments', () => {
        const svg = draw(src, 'Stage');
        const entry = svg.querySelector('[data-legend-entry="dropped"] text')!;
        expect(entry.getAttribute('text-decoration')).toBe('line-through');
      });
    });
  }
});
