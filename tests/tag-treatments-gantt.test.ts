import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseGantt } from '../src/gantt/parser';
import { calculateSchedule } from '../src/gantt/calculator';
import { renderGantt } from '../src/gantt/renderer';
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
  'gantt',
  'start-date 2024-01-15',
  'tag Status as s',
  '  Live green',
  '  Tentative faded bold orange',
  '  Dropped struck red',
  '  Proposed dashed blue',
  'tag Team as t',
  '  Core purple',
  '  Edge teal',
  '',
  'Api duration: 5d, s: Live, t: Core',
  'Maybe duration: 5d, s: Tentative, t: Edge',
  'Gone duration: 5d, s: Dropped, t: Core',
  'Idea duration: 5d, s: Proposed, t: Edge',
  'Launch duration: 0d, s: Tentative, t: Core',
].join('\n');

function render(active: string | null, src = SRC) {
  const parsed = parseGantt(src, palette);
  const resolved = calculateSchedule(parsed);
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 800 });
  Object.defineProperty(container, 'clientHeight', { value: 500 });
  document.body.appendChild(container);
  renderGantt(
    container,
    resolved,
    palette,
    false,
    { currentActiveGroup: active },
    { width: 800, height: 500 }
  );
  return container;
}
const bar = (c: Element, name: string) =>
  c.querySelector<SVGGElement>(`.gantt-task[data-task-name="${name}"]`)!;
const label = (c: Element, name: string) =>
  [...c.querySelectorAll<SVGTextElement>('.gantt-task-label')].find((t) =>
    (t.textContent ?? '').includes(name)
  )!;

describe('gantt tag treatments', () => {
  it('parses each treatment, keeps value names clean, raises no warning', () => {
    const p = parseGantt(SRC, palette);
    const e = p.tagGroups[0]!.entries;
    expect(e.map((x) => x.value)).toEqual([
      'Live',
      'Tentative',
      'Dropped',
      'Proposed',
    ]);
    expect(e[1]!.treatments).toEqual(['faded', 'bold']);
    expect(e[2]!.treatments).toEqual(['struck']);
    expect(e[3]!.treatments).toEqual(['dashed']);
    expect(p.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('draws dashed and bold on the bar border while the group is active', () => {
    const c = render('Status');
    expect(
      bar(c, 'Idea').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeTruthy();
    expect(
      bar(c, 'Api').querySelector('rect')!.getAttribute('stroke-dasharray')
    ).toBeNull();
    const plain = Number(
      bar(c, 'Api').querySelector('rect')!.getAttribute('stroke-width')
    );
    const bold = Number(
      bar(c, 'Maybe').querySelector('rect')!.getAttribute('stroke-width')
    );
    expect(bold).toBeGreaterThan(plain);
  });

  it('draws struck as its own line through the task name (#3346)', () => {
    const c = render('Status');
    const gone = label(c, 'Gone');
    expect(gone.getAttribute('text-decoration')).toBeNull();
    const line = gone.nextElementSibling!;
    expect(line.tagName).toBe('line');
    expect(line.hasAttribute(STRUCK_LINE_ATTR)).toBe(true);
    expect(Number(line.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(
      STRUCK_LINE_MIN_WIDTH
    );
    // `dy="0.35em"` drops the words below `y`; the strike goes with them.
    const y = Number(gone.getAttribute('y'));
    const fs = Number.parseFloat(gone.getAttribute('font-size')!);
    const ly = Number(line.getAttribute('y1'));
    expect(ly).toBeGreaterThan(y - fs * 0.2);
    expect(ly).toBeLessThan(y + fs * 0.35);
    expect(label(c, 'Api').nextElementSibling?.tagName).not.toBe('line');
    expect(label(c, 'Api').getAttribute('text-decoration')).toBeNull();
  });

  it('a struck faded bar keeps its strike at full strength (#3346)', () => {
    // A name the left column cuts is also printed on the bar, inside the
    // faded group.
    const long =
      'Retire every legacy reporting service and its nightly exports';
    const src =
      SRC.replace('Dropped struck red', 'Dropped struck faded red') +
      `\n${long} duration: 30d, s: Dropped, t: Core`;
    const c = render('Status', src);
    const g = bar(c, long);
    expect(g.querySelectorAll('text').length).toBeGreaterThan(0);
    const strikes = g.querySelectorAll(`[${STRUCK_LINE_ATTR}]`);
    expect(strikes.length).toBeGreaterThan(0);
    for (const l of strikes) expect(l.getAttribute('opacity')).toBeNull();
    for (const t of g.querySelectorAll('text')) {
      expect(t.getAttribute('text-decoration')).toBeNull();
      expect(t.getAttribute('opacity')).toBe(String(FADED_TREATMENT_OPACITY));
    }
  });

  it('strikes a struck milestone through its own line (#3346)', () => {
    const src = SRC.replace(
      'Launch duration: 0d, s: Tentative',
      'Launch duration: 0d, s: Dropped'
    );
    const c = render('Status', src);
    const launch = label(c, 'Launch');
    expect(launch.getAttribute('text-decoration')).toBeNull();
    expect(launch.nextElementSibling!.hasAttribute(STRUCK_LINE_ATTR)).toBe(
      true
    );
  });

  it('draws faded on the bar children, never on the bar itself', () => {
    const c = render('Status');
    const maybe = bar(c, 'Maybe');
    expect(maybe.getAttribute('opacity')).toBeNull();
    expect(maybe.querySelector('rect')!.getAttribute('opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
    expect(
      bar(c, 'Api').querySelector('rect')!.getAttribute('opacity')
    ).toBeNull();
  });

  it('fades a milestone through fill and stroke opacity, not opacity', () => {
    const c = render('Status');
    const m = c.querySelector('.gantt-milestone')!;
    expect(m.getAttribute('opacity')).toBeNull();
    expect(m.getAttribute('fill-opacity')).toBe(
      String(FADED_TREATMENT_OPACITY)
    );
  });

  it('draws nothing under another group, or none', () => {
    for (const active of ['Team', null]) {
      const c = render(active);
      for (const n of ['Maybe', 'Gone', 'Idea']) {
        const r = bar(c, n).querySelector('rect')!;
        expect(r.getAttribute('stroke-dasharray')).toBeNull();
        expect(r.getAttribute('opacity')).toBeNull();
        expect(label(c, n).getAttribute('text-decoration')).toBeNull();
      }
      expect(c.querySelector(`[${STRUCK_LINE_ATTR}]`)).toBeNull();
      expect(
        c.querySelector('.gantt-milestone')!.getAttribute('fill-opacity')
      ).toBeNull();
    }
  });

  it('the legend entry wears the value treatments', () => {
    const c = render('Status');
    const entry = c.querySelector('[data-legend-entry="dropped"] text')!;
    expect(entry.getAttribute('text-decoration')).toBe('line-through');
  });
});
