import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseVisualization, renderTimeline } from '../src/d3';
import { getPalette } from '../src/palettes';
import {
  FADED_TREATMENT_OPACITY,
  STRUCK_LINE_ATTR,
  STRUCK_LINE_MIN_WIDTH,
} from '../src/utils/tag-treatments';

const palette = getPalette('nord').light;

beforeAll(() => {
  const win = new JSDOM('<!DOCTYPE html><html><body></body></html>').window;
  for (const [k, v] of Object.entries({
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  })) {
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
  }
});

const SRC = [
  'timeline',
  'tag Status as s',
  '  Live green',
  '  Tentative faded bold orange',
  '  Dropped struck red',
  '  Proposed dashed blue',
  'tag Team as t',
  '  Core purple',
  '  Edge teal',
  '',
  '2024-01 -> 2024-03 Api | s: Live, t: Core',
  '2024-02 -> 2024-04 Maybe | s: Tentative, t: Edge',
  '2024-03 -> 2024-05 Gone | s: Dropped, t: Core',
  '2024-04 -> 2024-06 Idea | s: Proposed, t: Edge',
  '2024-05 Launch | s: Tentative, t: Core',
].join('\n');

function render(active?: string, src = SRC) {
  const parsed = parseVisualization(src, palette);
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 900 });
  Object.defineProperty(container, 'clientHeight', { value: 500 });
  document.body.appendChild(container);
  renderTimeline(
    container,
    parsed,
    palette,
    false,
    undefined,
    { width: 900, height: 500 },
    active
  );
  return { container, parsed };
}
const ev = (c: Element, name: string) =>
  [...c.querySelectorAll<SVGGElement>('.tl-event')].find((e) =>
    (e.textContent ?? '').includes(name)
  )!;

describe('timeline tag treatments', () => {
  it('parses each treatment, keeps value names clean, raises no warning', () => {
    const { parsed } = render();
    const e = parsed.timelineTagGroups[0]!.entries;
    expect(e.map((x) => x.value)).toEqual([
      'Live',
      'Tentative',
      'Dropped',
      'Proposed',
    ]);
    expect(e[1]!.treatments).toEqual(['faded', 'bold']);
    expect(e[2]!.treatments).toEqual(['struck']);
    expect(e[3]!.treatments).toEqual(['dashed']);
    expect(parsed.diagnostics.filter((d) => d.severity === 'warning')).toEqual(
      []
    );
  });

  it('draws dashed and bold on the event border while the group is active', () => {
    const { container: c } = render('Status');
    expect(
      ev(c, 'Idea').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeTruthy();
    expect(
      ev(c, 'Api').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeNull();
    const plain = Number(
      ev(c, 'Api').querySelector('rect')!.getAttribute('stroke-width')
    );
    const bold = Number(
      ev(c, 'Maybe').querySelector('rect')!.getAttribute('stroke-width')
    );
    expect(bold).toBeGreaterThan(plain);
  });

  it('draws struck as its own line through the event label (#3346)', () => {
    const { container: c } = render('Status');
    const gone = ev(c, 'Gone');
    const texts = [...gone.querySelectorAll('text')].filter(
      (t) => (t.textContent ?? '').trim() !== ''
    );
    for (const t of texts) {
      expect(t.getAttribute('text-decoration')).toBeNull();
      const line = t.nextElementSibling!;
      expect(line.hasAttribute(STRUCK_LINE_ATTR)).toBe(true);
      expect(Number(line.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(
        STRUCK_LINE_MIN_WIDTH
      );
    }
    // One strike per label, however often the treatments are drawn.
    expect(gone.querySelectorAll(`[${STRUCK_LINE_ATTR}]`).length).toBe(
      texts.length
    );
    expect(ev(c, 'Api').querySelector(`[${STRUCK_LINE_ATTR}]`)).toBeNull();
    expect(
      ev(c, 'Api').querySelector('text')!.getAttribute('text-decoration')
    ).toBeNull();
  });

  it('a struck faded event keeps its strike at full strength (#3346)', () => {
    const { container: c } = render(
      'Status',
      SRC.replace('Dropped struck red', 'Dropped struck faded red')
    );
    const gone = ev(c, 'Gone');
    const strikes = gone.querySelectorAll(`[${STRUCK_LINE_ATTR}]`);
    expect(strikes.length).toBeGreaterThan(0);
    for (const l of strikes) expect(l.getAttribute('opacity')).toBeNull();
    expect(gone.querySelector('rect')!.getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
  });

  it('draws faded on the event children, never on the event itself', () => {
    const { container: c } = render('Status');
    const maybe = ev(c, 'Maybe');
    expect(maybe.getAttribute('opacity')).toBeNull();
    expect(maybe.querySelector('rect')!.getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
    expect(
      ev(c, 'Api').querySelector('rect')!.getAttribute('opacity')
    ).toBeNull();
    // a point event too
    expect(
      ev(c, 'Launch').querySelector('circle')!.getAttribute('opacity')
    ).toBe(String(FADED_TREATMENT_OPACITY));
  });

  it('draws nothing under another group, or none', () => {
    for (const active of ['Team', undefined]) {
      const { container: c } = render(active);
      for (const n of ['Maybe', 'Gone', 'Idea']) {
        const r = ev(c, n).querySelector('rect')!;
        expect(r.getAttribute('stroke-dasharray')).toBeNull();
        expect(r.getAttribute('opacity')).toBeNull();
        expect(
          ev(c, n).querySelector('text')!.getAttribute('text-decoration')
        ).toBeNull();
        expect(ev(c, n).querySelector(`[${STRUCK_LINE_ATTR}]`)).toBeNull();
      }
    }
  });

  it('draws the same in swimlane (grouped) layout', () => {
    const { container: c } = render(
      'Status',
      SRC.replace('timeline', 'timeline\nsort tag Team')
    );
    expect(
      ev(c, 'Gone').querySelector('text')!.getAttribute('text-decoration')
    ).toBeNull();
    expect(ev(c, 'Gone').querySelector(`[${STRUCK_LINE_ATTR}]`)).not.toBeNull();
    expect(ev(c, 'Maybe').getAttribute('opacity')).toBeNull();
  });

  it('the legend entry wears the value treatments', () => {
    const { container: c } = render('Status');
    const entry = c.querySelector('[data-legend-entry="dropped"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });
});
