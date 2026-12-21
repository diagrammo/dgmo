// Tag treatments on infra components (#2965).
import { describe, it, expect } from 'vitest';
import { parseInfra } from '../src/infra/parser';
import { computeInfra } from '../src/infra/compute';
import { layoutInfra } from '../src/infra/layout';
import { renderInfra } from '../src/infra/renderer';
import { getPalette } from '../src/palettes';
import { FADED_TREATMENT_OPACITY } from '../src/utils/tag-treatments';

const P = getPalette('nord').light;

const SRC = [
  'infra',
  'tag Stage as st',
  '  Live green',
  '  Retiring faded bold orange',
  '  Dropped struck red',
  'tag Team as tm',
  '  Core purple',
  '  Edge teal',
  '',
  'edge',
  '  rps: 100',
  '  -> Api',
  '',
  'Api | st: Live, tm: Core',
  '  -> Old',
  '  -> Gone',
  'Old | st: Retiring, tm: Core',
  'Gone | st: Dropped, tm: Edge',
].join('\n');

function render(src: string, active: string | null) {
  const parsed = parseInfra(src);
  const layout = layoutInfra(computeInfra(parsed));
  const el = document.createElement('div');
  renderInfra(
    el,
    layout,
    P,
    false,
    parsed.title,
    parsed.titleLineNumber,
    parsed.tagGroups,
    active
  );
  return el;
}
const node = (svg: Element, id: string) =>
  svg.querySelector<SVGGElement>(`.infra-node[data-infra-node="${id}"]`)!;
const rect = (g: Element) => g.querySelector(':scope > rect')!;
const label = (g: Element) => g.querySelector(':scope > text')!;

describe('infra tag treatments', () => {
  it('parses each accepted treatment and keeps the value name clean', () => {
    const p = parseInfra(SRC);
    const v = p.tagGroups[0]!.values;
    expect(v.map((x) => x.name)).toEqual(['Live', 'Retiring', 'Dropped']);
    expect(v[1]!.treatments).toEqual(['faded', 'bold']);
    expect(v[2]!.treatments).toEqual(['struck']);
    expect(v[1]!.color).toBe('orange');
    expect(p.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('refuses dashed with a warning and keeps the value name clean', () => {
    const p = parseInfra(
      [
        'infra',
        'tag Stage',
        '  Proposed dashed blue',
        '  Live green',
        'A',
      ].join('\n')
    );
    expect(p.tagGroups[0]!.values[0]!.name).toBe('Proposed');
    expect(p.tagGroups[0]!.values[0]!.treatments).toBeUndefined();
    const w = p.diagnostics.filter((d) => d.message.includes('not drawn'));
    expect(w).toHaveLength(1);
    expect(w[0]!.severity).toBe('warning');
    expect(w[0]!.message).toContain("'dashed' is not drawn in infra");
  });

  it('draws bold as a thicker border and struck as a line through the label', () => {
    const svg = render(SRC, 'Stage');
    expect(
      Number(rect(node(svg, 'old')).getAttribute('stroke-width'))
    ).toBeGreaterThan(
      Number(rect(node(svg, 'api')).getAttribute('stroke-width'))
    );
    expect(
      label(node(svg, 'gone')).nextElementSibling?.hasAttribute(
        'data-struck-line'
      )
    ).toBe(true);
    expect(label(node(svg, 'api')).getAttribute('text-decoration')).toBeNull();
  });

  it('draws faded on the children, never on the node', () => {
    const svg = render(SRC, 'Stage');
    const old = node(svg, 'old');
    expect(old.getAttribute('opacity')).toBeNull();
    expect(rect(old).getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
    expect(rect(node(svg, 'api')).getAttribute('opacity')).toBeNull();
  });

  it('draws nothing under another group, or none', () => {
    const plain = Number(
      rect(node(render(SRC, 'Stage'), 'api')).getAttribute('stroke-width')
    );
    for (const active of ['Team', null]) {
      const svg = render(SRC, active);
      for (const id of ['old', 'gone']) {
        const g = node(svg, id);
        expect(Number(rect(g).getAttribute('stroke-width'))).toBe(plain);
        expect(rect(g).getAttribute('opacity')).toBeNull();
        expect(label(g).getAttribute('text-decoration')).toBeNull();
      }
    }
  });

  it('the legend entry wears the value treatments', () => {
    const svg = render(SRC, 'Stage');
    const entry = svg.querySelector('[data-legend-entry="dropped"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });
});
