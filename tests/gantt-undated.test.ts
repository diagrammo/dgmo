import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseGantt } from '../src/gantt/parser';
import { calculateSchedule } from '../src/gantt/calculator';
import { renderGantt } from '../src/gantt/renderer';
import { pickRelativeUnit } from '../src/gantt/relative-axis';
import { getPalette } from '../src/palettes';

// A gantt with no start-date has a relative axis (#3251): Week N / Month N /
// Quarter N, no calendar-bound items, no weekend shading. No test here reads
// the clock — the hidden anchor is the fixed year 2000.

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

const messages = (src: string) =>
  parseGantt(src, palette)
    .diagnostics.filter((d) => d.severity === 'warning')
    .map((d) => d.message);

function axisLabels(src: string): string[] {
  const resolved = calculateSchedule(parseGantt(src, palette));
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 1200 });
  Object.defineProperty(container, 'clientHeight', { value: 500 });
  document.body.appendChild(container);
  renderGantt(container, resolved, palette, false, undefined, {
    width: 1200,
    height: 500,
  });
  const texts = [...container.querySelectorAll('text.gantt-scale-tick')].map(
    (t) => t.textContent ?? ''
  );
  return [...new Set(texts)];
}

describe('undated gantt: parser warnings', () => {
  it('drops now-marker, dated holidays and dated markers with a warning each', () => {
    const src = `gantt
now-marker now
holidays
  2026-12-25 Christmas
marker 2026-03-01 Launch
marker +2w Review
Build 4w`;
    const parsed = parseGantt(src, palette);
    const w = messages(src);
    expect(w.filter((m) => m.includes('now-marker'))).toHaveLength(1);
    expect(w.filter((m) => m.includes('Christmas'))).toHaveLength(1);
    expect(w.filter((m) => m.includes('Launch'))).toHaveLength(1);
    expect(w.some((m) => m.includes('Review'))).toBe(false);
    expect(parsed.options.nowMarker).toBeNull();
    expect(parsed.holidays.dates).toHaveLength(0);
    expect(parsed.markers.map((m) => m.label)).toEqual(['Review']);
  });

  it('drops dated eras with a warning each, keeps offset eras', () => {
    const src = `gantt
era 2026-03-01 -> 2026-04-01 Crunch
era +2w -> +4w Freeze
Build 8w`;
    const parsed = parseGantt(src, palette);
    const w = messages(src);
    expect(w.filter((m) => m.includes('Crunch'))).toHaveLength(1);
    expect(w.some((m) => m.includes('Freeze'))).toBe(false);
    expect(parsed.eras.map((e) => e.label)).toEqual(['Freeze']);
  });

  it('keeps all of them, silently, when start-date is set', () => {
    const src = `gantt
start-date 2026-01-05
now-marker now
marker 2026-03-01 Launch
Build 4w`;
    const parsed = parseGantt(src, palette);
    expect(messages(src)).toEqual([]);
    expect(parsed.options.nowMarker).not.toBeNull();
    expect(parsed.markers).toHaveLength(1);
  });
});

describe('undated gantt: axis labels', () => {
  it('picks the unit from the span', () => {
    expect(pickRelativeUnit(40)).toBe('Week');
    expect(pickRelativeUnit(300)).toBe('Month');
    expect(pickRelativeUnit(1500)).toBe('Quarter');
  });

  it('labels weeks', () => {
    const l = axisLabels('gantt\nBuild 6w');
    expect(l).toContain('Week 1');
    expect(l.every((t) => t.startsWith('Week '))).toBe(true);
  });

  it('labels months', () => {
    const l = axisLabels('gantt\nBuild 32w');
    expect(l).toContain('Month 1');
    expect(l.every((t) => t.startsWith('Month '))).toBe(true);
  });

  it('labels quarters', () => {
    const l = axisLabels('gantt\nBuild 200w');
    expect(l).toContain('Quarter 1');
    expect(l.every((t) => t.startsWith('Quarter '))).toBe(true);
  });

  it('keeps calendar labels when start-date is set', () => {
    const l = axisLabels('gantt\nstart-date 2026-01-05\nBuild 32w');
    expect(l.some((t) => /^(Week|Month|Quarter) \d/.test(t))).toBe(false);
  });
});

describe('undated gantt: sprints', () => {
  it('anchor to the chart start, not today', () => {
    const r = calculateSchedule(
      parseGantt('gantt\nsprint-length 2w\nBuild 6w', palette)
    );
    expect(r.sprints[0]!.number).toBe(1);
    expect(r.sprints[0]!.startDate.getFullYear()).toBe(2000);
    expect(r.sprints[0]!.startDate.getTime()).toBe(r.startDate.getTime());
  });
});
