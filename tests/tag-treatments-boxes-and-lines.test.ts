// Tag treatments on boxes-and-lines nodes (#2965).
import { describe, it, expect } from 'vitest';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { layoutBoxesAndLines } from '../src/boxes-and-lines/layout';
import { renderBoxesAndLines } from '../src/boxes-and-lines/renderer';
import { getPalette } from '../src/palettes';
import { FADED_TREATMENT_OPACITY } from '../src/utils/tag-treatments';

const P = getPalette('nord').light;

const SRC = [
  'boxes-and-lines',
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
  'Cache st: Proposed, tm: Edge',
  'Old st: Retiring, tm: Core',
  'Gone st: Dropped, tm: Edge',
].join('\n');

async function render(src: string, active: string | null) {
  const parsed = parseBoxesAndLines(src);
  const layout = await layoutBoxesAndLines(parsed);
  const el = document.createElement('div');
  renderBoxesAndLines(el, parsed, layout, P, false, {
    exportDims: { width: 800, height: 600 },
    activeTagGroup: active,
  });
  return el.querySelector('svg')!;
}
const node = (svg: SVGSVGElement, id: string) =>
  svg.querySelector<SVGGElement>(`.bl-node[data-node-id="${id}"]`)!;

describe('boxes-and-lines tag treatments', () => {
  it('parses each treatment and keeps the value name clean', () => {
    const p = parseBoxesAndLines(SRC);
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

  it('draws dashed on the border while the group is active', async () => {
    const svg = await render(SRC, 'Stage');
    expect(
      node(svg, 'Cache').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeTruthy();
    expect(
      node(svg, 'Api').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeNull();
  });

  it('draws bold as a thicker border and struck as a line through the label', async () => {
    const svg = await render(SRC, 'Stage');
    const plain = Number(
      node(svg, 'Api').querySelector('rect')!.getAttribute('stroke-width')
    );
    const bold = Number(
      node(svg, 'Old').querySelector('rect')!.getAttribute('stroke-width')
    );
    expect(bold).toBeGreaterThan(plain);
    expect(
      node(svg, 'Gone')
        .querySelector('text')!
        .nextElementSibling?.hasAttribute('data-struck-line')
    ).toBe(true);
    expect(
      node(svg, 'Api').querySelector('text')!.getAttribute('text-decoration')
    ).toBeNull();
  });

  it('draws faded on the children, so a legend dim on the node still reads', async () => {
    const svg = await render(SRC, 'Stage');
    const old = node(svg, 'Old');
    expect(old.getAttribute('opacity')).toBeNull();
    expect(old.querySelector('rect')!.getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
    expect(
      node(svg, 'Api').querySelector('rect')!.getAttribute('opacity')
    ).toBeNull();
  });

  it('draws nothing under another group, or none', async () => {
    for (const active of ['Team', null]) {
      const svg = await render(SRC, active);
      for (const id of ['Cache', 'Old', 'Gone']) {
        const g = node(svg, id);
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

  it('the legend entry wears the value treatments', async () => {
    const svg = await render(SRC, 'Stage');
    const entry = svg.querySelector('[data-legend-entry="dropped"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });
});
