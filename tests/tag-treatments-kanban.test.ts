// Tag treatments on kanban cards (#2965).
import { describe, it, expect } from 'vitest';
import { parseKanban } from '../src/kanban/parser';
import { renderKanban } from '../src/kanban/renderer';
import { getPalette } from '../src/palettes';
import { FADED_TREATMENT_OPACITY } from '../src/utils/tag-treatments';

const P = getPalette('nord').light;

const SRC = [
  'kanban',
  'tag Status as st',
  '  Live green',
  '  Proposed dashed blue',
  '  Retiring faded bold orange',
  '  Cancelled struck red',
  'tag Team as tm',
  '  Core purple',
  '  Edge teal',
  '',
  '[Todo]',
  '  Api card st: Live, tm: Core',
  '  Cache card st: Proposed, tm: Edge',
  '  Old card st: Retiring, tm: Core',
  '  Gone card st: Cancelled, tm: Edge',
].join('\n');

function render(src: string, active: string | null) {
  const parsed = parseKanban(src, P);
  const el = document.createElement('div');
  renderKanban(el, parsed, P, false, {
    exportDims: { width: 900, height: 600 },
    activeTagGroup: active,
  } as never);
  return el.querySelector('svg')!;
}
const card = (svg: SVGSVGElement, title: string) =>
  Array.from(svg.querySelectorAll<SVGGElement>('.kanban-card')).find((g) =>
    g.textContent?.startsWith(title)
  )!;

describe('kanban tag treatments', () => {
  it('parses each treatment and keeps the value name clean', () => {
    const p = parseKanban(SRC, P);
    const e = p.tagGroups[0]!.entries;
    expect(e.map((x) => x.value)).toEqual([
      'Live',
      'Proposed',
      'Retiring',
      'Cancelled',
    ]);
    expect(e[1]!.treatments).toEqual(['dashed']);
    expect(e[2]!.treatments).toEqual(['faded', 'bold']);
    expect(e[3]!.treatments).toEqual(['struck']);
    expect(p.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('draws dashed on the card border while the group is active', () => {
    const svg = render(SRC, 'Status');
    expect(
      card(svg, 'Cache').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeTruthy();
    expect(
      card(svg, 'Api').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeNull();
  });

  it('draws bold as a thicker border and bold title, struck as a line through the title', () => {
    const svg = render(SRC, 'Status');
    const w = (t: string) =>
      Number(card(svg, t).querySelector('rect')!.getAttribute('stroke-width'));
    expect(w('Old')).toBeGreaterThan(w('Api'));
    expect(
      card(svg, 'Old').querySelector('text')!.getAttribute('font-weight')
    ).toBe('bold');
    expect(
      card(svg, 'Gone')
        .querySelector('text')!
        .nextElementSibling?.hasAttribute('data-struck-line')
    ).toBe(true);
    expect(
      card(svg, 'Api').querySelector('text')!.getAttribute('text-decoration')
    ).toBeNull();
  });

  it('draws faded on the children, not the card', () => {
    const svg = render(SRC, 'Status');
    const old = card(svg, 'Old');
    expect(old.getAttribute('opacity')).toBeNull();
    expect(old.querySelector('rect')!.getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
    expect(
      card(svg, 'Api').querySelector('rect')!.getAttribute('opacity')
    ).toBeNull();
  });

  it('draws nothing under another group, or none', () => {
    for (const active of ['Team', null]) {
      const svg = render(SRC, active);
      for (const t of ['Cache', 'Old', 'Gone']) {
        const g = card(svg, t);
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
    const svg = render(SRC, 'Status');
    const entry = svg.querySelector('[data-legend-entry="cancelled"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });

  it('draws on swimlane cards too', () => {
    const parsed = parseKanban(SRC, P);
    const el = document.createElement('div');
    renderKanban(el, parsed, P, false, {
      exportDims: { width: 900, height: 600 },
      activeTagGroup: 'Status',
      currentSwimlaneGroup: 'Team',
    });
    const svg = el.querySelector('svg')!;
    expect(
      card(svg, 'Gone')
        .querySelector('text')!
        .nextElementSibling?.hasAttribute('data-struck-line')
    ).toBe(true);
    expect(
      card(svg, 'Cache').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeTruthy();
  });
});
