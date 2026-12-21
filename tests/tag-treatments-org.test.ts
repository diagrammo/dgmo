// Tag treatments on org cards and team containers (#2965).
import { describe, it, expect } from 'vitest';
import { parseOrg } from '../src/org/parser';
import { layoutOrg } from '../src/org/layout';
import { renderOrg } from '../src/org/renderer';
import { getPalette } from '../src/palettes';
import { FADED_TREATMENT_OPACITY } from '../src/utils/tag-treatments';

const P = getPalette('nord').light;

const SRC = [
  'org',
  'tag Status as st',
  '  Filled green',
  '  Open faded orange',
  '  Leaving struck bold red',
  'tag Site as si',
  '  NY blue',
  '  LA teal',
  '',
  'Ceo  st: Filled, si: NY',
  '  Vacant seat  st: Open, si: LA',
  '  Departing  st: Leaving, si: LA',
  '  Eng team  st: Open',
  '    Dev  st: Filled',
].join('\n');

function render(src: string, active: string | null) {
  const parsed = parseOrg(src, P);
  const layout = layoutOrg(parsed, undefined, active);
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: 800 });
  Object.defineProperty(el, 'clientHeight', { value: 600 });
  renderOrg(el, parsed, layout, P, false, undefined, undefined, active);
  return el.querySelector('svg')!;
}
const card = (svg: SVGSVGElement, label: string) =>
  [...svg.querySelectorAll<SVGGElement>('.org-node, .org-container')].find(
    (g) => g.querySelector('text')?.textContent === label
  )!;

describe('org tag treatments', () => {
  it('parses accepted words and keeps value names clean', () => {
    const p = parseOrg(SRC, P);
    const e = p.tagGroups[0]!.entries;
    expect(e.map((x) => x.value)).toEqual(['Filled', 'Open', 'Leaving']);
    expect(e[1]!.treatments).toEqual(['faded']);
    expect(e[2]!.treatments).toEqual(['struck', 'bold']);
    expect(p.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('refuses dashed with a warning and a clean value name', () => {
    const p = parseOrg(
      ['org', 'tag S', '  Open dashed orange', '', 'A  s: Open'].join('\n'),
      P
    );
    expect(p.tagGroups[0]!.entries[0]!.value).toBe('Open');
    expect(p.tagGroups[0]!.entries[0]!.treatments).toBeUndefined();
    const w = p.diagnostics.filter((d) => d.severity === 'warning');
    expect(
      w.some((d) => d.message.includes("'dashed' is not drawn in org"))
    ).toBe(true);
  });

  it('faded draws on the children of a card and a container, not the card', () => {
    const svg = render(SRC, 'Status');
    for (const label of ['Vacant seat', 'Eng team']) {
      const g = card(svg, label);
      expect(g.getAttribute('opacity')).toBeNull();
      expect(g.querySelector('rect')!.getAttribute('opacity')).toBe(
        String(FADED_TREATMENT_OPACITY)
      );
    }
    expect(
      card(svg, 'Ceo').querySelector('rect')!.getAttribute('opacity')
    ).toBeNull();
  });

  it('bold thickens the border and struck strikes the label', () => {
    const svg = render(SRC, 'Status');
    const plain = Number(
      card(svg, 'Ceo').querySelector('rect')!.getAttribute('stroke-width')
    );
    const g = card(svg, 'Departing');
    expect(
      Number(g.querySelector('rect')!.getAttribute('stroke-width'))
    ).toBeGreaterThan(plain);
    expect(
      g
        .querySelector('text')!
        .nextElementSibling?.hasAttribute('data-struck-line')
    ).toBe(true);
    expect(
      card(svg, 'Ceo').querySelector('text')!.getAttribute('text-decoration')
    ).toBeNull();
  });

  it('draws nothing under another group, or none', () => {
    for (const active of ['Site', null]) {
      const svg = render(SRC, active);
      for (const label of ['Vacant seat', 'Departing', 'Eng team']) {
        const g = card(svg, label);
        expect(g.querySelector('rect')!.getAttribute('opacity')).toBeNull();
        expect(
          g.querySelector('text')!.getAttribute('text-decoration')
        ).toBeNull();
      }
    }
  });

  it('the legend entry wears the value treatments', () => {
    const svg = render(SRC, 'Status');
    const entry = svg.querySelector('[data-legend-entry="leaving"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });
});
