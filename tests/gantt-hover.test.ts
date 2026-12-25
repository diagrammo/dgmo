import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseGantt } from '../src/gantt/parser';
import { calculateSchedule } from '../src/gantt/calculator';
import { renderGantt } from '../src/gantt/renderer';
import type { GanttInteractiveOptions } from '../src/gantt/renderer';
import { FADE_OPACITY } from '../src/gantt/highlight';
import { getPalette } from '../src/palettes';

// Fires the renderer's own hover handlers on a rendered gantt and reads the
// opacities they leave behind. Disabling a handler turns a test here red.

const palette = getPalette('nord').light;
let win: JSDOM['window'];

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  win = dom.window;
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

function render(input: string, options?: GanttInteractiveOptions) {
  const resolved = calculateSchedule(parseGantt(input, palette));
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 800 });
  Object.defineProperty(container, 'clientHeight', { value: 500 });
  document.body.appendChild(container);
  renderGantt(container, resolved, palette, false, options, {
    width: 800,
    height: 500,
  });
  return container;
}

function fire(el: Element, type: string) {
  el.dispatchEvent(new win.Event(type));
}

const op = (el: Element) => el.getAttribute('opacity');
const task = (c: Element, id: string) =>
  c.querySelector(`.gantt-task[data-task-id="${id}"]`)!;
const FADED = String(FADE_OPACITY);

const TASKS = `Alpha 2w
Beta 2w
Gamma 2w`;

const LANES = `gantt
title Lanes
start-date 2024-01-15

tag Team as t
  Engineering blue
  Design purple

Alpha duration: 10d, t: Engineering
Beta duration: 10d, t: Design
Gamma duration: 10d, t: Design`;

function ids(c: Element) {
  return [...c.querySelectorAll('.gantt-task')].map((t) => ({
    id: t.getAttribute('data-task-id')!,
    lane: t.getAttribute('data-tag-team'),
  }));
}

describe('gantt hover handlers', () => {
  describe('swimlane', () => {
    const opts = { currentSwimlaneGroup: 'Team' };

    it('lane header hover keeps its lane lit and fades another lane', () => {
      const c = render(LANES, opts);
      const header = c.querySelector(
        '.gantt-lane-header[data-lane="Engineering"]'
      )!;
      const other = c.querySelector('.gantt-lane-header[data-lane="Design"]')!;
      const t = ids(c);
      const inLane = t.find((x) => x.lane === 'engineering')!;
      const outLane = t.find((x) => x.lane === 'design')!;
      fire(header, 'mouseenter');
      expect(op(header)).toBe('1');
      expect(op(task(c, inLane.id))).toBe('1');
      expect(op(other)).toBe(FADED);
      expect(op(task(c, outLane.id))).toBe(FADED);
      fire(header, 'mouseleave');
      expect(op(other)).toBe('1');
      expect(op(task(c, outLane.id))).toBe('1');
    });

    it('lane band hover keeps its lane lit and fades another lane', () => {
      const c = render(LANES, opts);
      const band = c.querySelector(
        '.gantt-lane-band-group[data-lane="Engineering"]'
      )!;
      const otherBand = c.querySelector(
        '.gantt-lane-band-group[data-lane="Design"]'
      )!;
      const header = c.querySelector(
        '.gantt-lane-header[data-lane="Engineering"]'
      )!;
      const t = ids(c);
      const outLane = t.find((x) => x.lane === 'design')!;
      fire(band, 'mouseenter');
      expect(op(band)).toBe('1');
      expect(op(header)).toBe('1');
      expect(op(otherBand)).toBe(FADED);
      expect(op(task(c, outLane.id))).toBe(FADED);
      fire(band, 'mouseleave');
      expect(op(otherBand)).toBe('1');
      expect(op(task(c, outLane.id))).toBe('1');
    });
  });

  it('collapsed group summary hover keeps its group lit and fades a task outside it', () => {
    const c = render(
      `gantt\nstart-date 2024-01-15\n\n[Build]\n  Alpha 2w\n  Beta 2w\n\n[Ship]\n  Gamma 2w\n  Delta 2w`,
      { collapsedGroups: new Set(['Build']) }
    );
    const summary = c.querySelector(
      '.gantt-group-summary[data-group="Build"]'
    )!;
    const outside = c.querySelector('.gantt-task')!;
    expect(outside).toBeTruthy();
    fire(summary, 'mouseenter');
    expect(op(summary)).toBe('1');
    expect(op(outside)).toBe(FADED);
    fire(summary, 'mouseleave');
    expect(op(outside)).toBe('1');
  });

  it('today marker hover fades the tasks and leave restores them', () => {
    const c = render(
      `gantt\nstart-date 2024-01-15\nnow-marker 2024-01-22\n${TASKS}`
    );
    const hover = c.querySelector('.gantt-today-hover')!;
    expect(hover).toBeTruthy();
    const alpha = task(c, ids(c)[0].id);
    fire(hover, 'mouseenter');
    expect(op(alpha)).toBe(FADED);
    fire(hover, 'mouseleave');
    expect(op(alpha)).toBe('1');
  });

  it('holiday band hover shows its header label and leave hides it', () => {
    const c = render(
      `gantt\nstart-date 2024-01-15\nholiday\n  2024-01-24 Special Day\n${TASKS}`
    );
    const band = c.querySelector('.gantt-holiday-band')!;
    const label = c.querySelector('.gantt-holiday-hover-label')!;
    expect(op(label)).toBe('0');
    fire(band, 'mouseenter');
    expect(op(label)).toBe('1');
    fire(band, 'mouseleave');
    expect(op(label)).toBe('0');
  });

  it('era hover keeps the era lit, fades tasks and leave restores them', () => {
    const c = render(
      `gantt\nstart-date 2024-01-15\nera 2024-01-15 -> 2024-02-15 Phase One\n${TASKS}`
    );
    const eras = [...c.querySelectorAll('.gantt-era-group')];
    expect(eras.length).toBe(1);
    const alpha = task(c, ids(c)[0].id);
    fire(eras[0], 'mouseenter');
    expect(op(eras[0])).toBe('1');
    expect(op(alpha)).toBe(FADED);
    fire(eras[0], 'mouseleave');
    expect(op(alpha)).toBe('1');
  });

  it('sprint hover keeps a task inside the sprint lit and fades one outside', () => {
    const c = render(
      `gantt
start-date 2024-01-15
sprint-length 1w
Alpha 1w
  -> Beta
Beta 1w
  -> Gamma
Gamma 1w`
    );
    const sprints = [...c.querySelectorAll('.gantt-sprint-group')];
    expect(sprints.length).toBeGreaterThan(1);
    const t = [...c.querySelectorAll('.gantt-task')];
    fire(sprints[0], 'mouseenter');
    const opacities = t.map(op);
    expect(opacities).toContain('1');
    expect(opacities).toContain(FADED);
    fire(sprints[0], 'mouseleave');
    expect(t.map(op).every((o) => o === '1')).toBe(true);
  });

  it('tag legend click recolours the task bars', () => {
    const c = render(LANES);
    const alpha = task(c, ids(c)[0].id);
    const before = alpha.querySelector('rect')!.getAttribute('fill');
    const group = c.querySelector('[data-legend-group="team"]')!;
    expect(group).toBeTruthy();
    fire(group, 'click');
    expect(alpha.querySelector('rect')!.getAttribute('fill')).not.toBe(before);
  });
});
