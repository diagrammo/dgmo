// Tag treatments on ER tables (#2965). Tags sit on tables, not columns.
import { describe, it, expect } from 'vitest';
import { parseERDiagram } from '../src/er/parser';
import { layoutERDiagram } from '../src/er/layout';
import { renderERDiagram } from '../src/er/renderer';
import { getPalette } from '../src/palettes';
import { FADED_TREATMENT_OPACITY } from '../src/utils/tag-treatments';

const P = getPalette('nord').light;

const SRC = [
  'er',
  'tag Stage as st',
  '  Live green',
  '  Proposed dashed blue',
  '  Retiring faded bold orange',
  '  Dropped struck red',
  'tag Team as tm',
  '  Core purple',
  '  Edge teal',
  '',
  'Api st: Live, tm: Core',
  '  id int pk',
  'Cache st: Proposed, tm: Edge',
  '  id int pk',
  'Old st: Retiring, tm: Core',
  '  id int pk',
  'Gone st: Dropped, tm: Edge',
  '  id int pk',
].join('\n');

function render(src: string, active: string | null) {
  const parsed = parseERDiagram(src, P);
  const layout = layoutERDiagram(parsed);
  const el = document.createElement('div');
  renderERDiagram(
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
const table = (svg: SVGSVGElement, id: string) =>
  svg.querySelector<SVGGElement>(
    `.er-table[data-node-id="${id.toLowerCase()}"]`
  )!;

describe('er tag treatments', () => {
  it('parses each treatment and keeps the value name clean', () => {
    const p = parseERDiagram(SRC, P);
    const e = p.tagGroups[0]!.entries;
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
    const svg = render(SRC, 'Stage');
    expect(
      table(svg, 'Cache')
        .querySelector('rect')!
        .getAttribute('stroke-dasharray')
    ).toBeTruthy();
    expect(
      table(svg, 'Api').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeNull();
  });

  it('draws bold as a thicker border and struck as a line through the name', () => {
    const svg = render(SRC, 'Stage');
    const w = (id: string) =>
      Number(
        table(svg, id).querySelector('rect')!.getAttribute('stroke-width')
      );
    expect(w('Old')).toBeGreaterThan(w('Api'));
    expect(
      table(svg, 'Gone')
        .querySelector('text')!
        .nextElementSibling?.hasAttribute('data-struck-line')
    ).toBe(true);
    expect(
      table(svg, 'Api').querySelector('text')!.getAttribute('text-decoration')
    ).toBeNull();
  });

  it('draws faded on the children, never on the table itself', () => {
    const svg = render(SRC, 'Stage');
    const old = table(svg, 'Old');
    expect(old.getAttribute('opacity')).toBeNull();
    expect(old.querySelector('rect')!.getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
    expect(
      table(svg, 'Api').querySelector('rect')!.getAttribute('opacity')
    ).toBeNull();
  });

  it('draws nothing under another group, or none', () => {
    for (const active of ['Team', null]) {
      const svg = render(SRC, active);
      for (const id of ['Cache', 'Old', 'Gone']) {
        const g = table(svg, id);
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
    const svg = render(SRC, 'Stage');
    const entry = svg.querySelector('[data-legend-entry="dropped"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });
});
