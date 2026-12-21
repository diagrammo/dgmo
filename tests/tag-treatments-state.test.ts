// Tag treatments on state boxes (#2965).
import { describe, it, expect } from 'vitest';
import { parseState } from '../src/graph/state-parser';
import { layoutGraph } from '../src/graph/layout';
import { renderState } from '../src/graph/state-renderer';
import { getPalette } from '../src/palettes';
import { FADED_TREATMENT_OPACITY } from '../src/utils/tag-treatments';

const P = getPalette('nord').light;

const body = [
  'tag Stage as st',
  '  Live green',
  '  Proposed dashed blue',
  '  Retiring faded bold orange',
  '  Dropped struck red',
  'tag Team as tm',
  '  Core purple',
  '  Edge teal',
  '',
  '[*] -> Api',
  'Api -> Cache',
  'Cache -> Old',
  'Old -> Gone',
  'Api st: Live, tm: Core',
  'Cache st: Proposed, tm: Edge',
  'Old st: Retiring, tm: Core',
  'Gone st: Dropped, tm: Edge',
];
const src = (active: string) =>
  ['state', ...(active ? [`active-tag ${active}`] : []), ...body].join('\n');

function render(active: string) {
  const parsed = parseState(src(active), P);
  expect(parsed.error).toBeNull();
  const layout = layoutGraph(parsed);
  const el = document.createElement('div');
  renderState(el, parsed, layout, P, false, undefined, {
    width: 800,
    height: 600,
  });
  return el.querySelector('svg')!;
}
const node = (svg: SVGSVGElement, label: string) =>
  [...svg.querySelectorAll<SVGGElement>('.st-node')].find(
    (g) => g.querySelector('text')?.textContent === label
  )!;

describe('state tag treatments', () => {
  it('parses each treatment and keeps the value name clean', () => {
    const p = parseState(src('Stage'), P);
    const e = p.tagGroups![0]!.entries;
    expect(e.map((x) => x.value)).toEqual([
      'Live',
      'Proposed',
      'Retiring',
      'Dropped',
    ]);
    expect(e[1]!.treatments).toEqual(['dashed']);
    expect(e[2]!.treatments).toEqual(['faded', 'bold']);
    expect(e[3]!.treatments).toEqual(['struck']);
    expect(p.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('draws dashed on the border while the group is active', () => {
    const svg = render('Stage');
    expect(
      node(svg, 'Cache').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeTruthy();
    expect(
      node(svg, 'Api').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeNull();
  });

  it('draws bold as a thicker border and bold label, struck as a line through', () => {
    const svg = render('Stage');
    const w = (l: string) =>
      Number(node(svg, l).querySelector('rect')!.getAttribute('stroke-width'));
    expect(w('Old')).toBeGreaterThan(w('Api'));
    expect(
      node(svg, 'Old').querySelector('text')!.getAttribute('font-weight')
    ).toBe('bold');
    expect(
      node(svg, 'Gone')
        .querySelector('text')!
        .nextElementSibling?.hasAttribute('data-struck-line')
    ).toBe(true);
    expect(
      node(svg, 'Api').querySelector('text')!.getAttribute('text-decoration')
    ).toBeNull();
  });

  it('draws faded on the children, never on the state itself', () => {
    const svg = render('Stage');
    const old = node(svg, 'Old');
    expect(old.getAttribute('opacity')).toBeNull();
    expect(old.querySelector('rect')!.getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
    expect(
      node(svg, 'Api').querySelector('rect')!.getAttribute('opacity')
    ).toBeNull();
  });

  it('draws nothing under another group, or none', () => {
    for (const active of ['Team', 'none']) {
      const svg = render(active);
      for (const l of ['Cache', 'Old', 'Gone']) {
        const g = node(svg, l);
        expect(
          g.querySelector('rect')!.getAttribute('stroke-dasharray')
        ).toBeNull();
        expect(g.querySelector('rect')!.getAttribute('opacity')).toBeNull();
        expect(
          g.querySelector('text')!.getAttribute('text-decoration')
        ).toBeNull();
      }
    }
  });

  it('the legend entry wears the value treatments', () => {
    const svg = render('Stage');
    const entry = svg.querySelector('[data-legend-entry="dropped"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });
});
