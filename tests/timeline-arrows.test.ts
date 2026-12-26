/**
 * A timeline placed event after event with gantt's dependency arrow (#3278).
 * No test reads the clock: every date comes from the source or from the
 * schedule gantt computes from it.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { getPalette } from '../src/palettes';
import { parseVisualization, renderTimeline } from '../src/d3';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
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

const palette = getPalette('nord').light;
const parse = (src: string) => parseVisualization(src, palette);
const row = (e: { label: string; date: string; endDate: string | null }) => [
  e.label,
  e.date,
  e.endDate,
];
const messages = (src: string) => parse(src).diagnostics.map((d) => d.message);

const CHAIN = `timeline Launch plan

Kickoff 1w
  -> Build 4w
    -> Launch 0d
`;

describe('arrow chain', () => {
  it('places each event when its parent ends, from Week 1', () => {
    const p = parse(CHAIN);
    expect(p.diagnostics).toEqual([]);
    expect(p.timelineEvents.map(row)).toEqual([
      ['Kickoff', '2000-01-01', '2000-01-08'],
      ['Build', '2000-01-08', '2000-02-05'],
      ['Launch', '2000-02-05', null],
    ]);
    expect(p.timelineRelativeUnit).toBe('Week');
  });

  it('reads a lag and a lead like gantt', () => {
    const p = parse(`timeline X

A 2w
  -1w-> B 1w
C 2w
  --1w-> D 1w
`);
    const by = Object.fromEntries(p.timelineEvents.map((e) => [e.label, e]));
    expect(by['B']!.date).toBe('2000-01-22');
    expect(by['D']!.date).toBe('2000-01-08');
  });

  it('keeps events in source order and in their [Lane]', () => {
    const p = parse(`timeline X

[Plan]
  Kickoff 1w
    -> Build 2w
`);
    expect(p.timelineEvents.map((e) => [e.label, e.group])).toEqual([
      ['Kickoff', 'Plan'],
      ['Build', 'Plan'],
    ]);
  });
});

describe('eras name events', () => {
  it('draws the band from the scheduled dates', () => {
    const p = parse(`timeline X

era Kickoff -> Build Discovery and build blue

Kickoff 1w
  -> Build 4w
`);
    expect(p.diagnostics).toEqual([]);
    expect(p.timelineEras).toHaveLength(1);
    expect(p.timelineEras[0]).toMatchObject({
      label: 'Discovery and build',
      startDate: '2000-01-01',
      endDate: '2000-02-05',
    });
  });

  it('marks an event by name', () => {
    const p = parse(`timeline X

marker Build

Kickoff 1w
  -> Build 4w
`);
    expect(p.timelineMarkers[0]!.date).toBe('2000-01-08');
  });
});

describe('a trailing duration on a root line (Q7)', () => {
  it('is the length in a chart that uses arrows', () => {
    const p = parse('timeline X\n\nKickoff 1w\n  -> Build 1w\n');
    expect(p.timelineEvents[0]).toMatchObject({
      label: 'Kickoff',
      endDate: '2000-01-08',
    });
  });

  it('keeps today’s meaning in a chart with no arrows', () => {
    const p = parse('timeline X\n\nKickoff 1w\n2026-03-20 Sprint 1 30d\n');
    // An undated line is no event; a dated one keeps the duration in its name.
    expect(p.timelineEvents.map(row)).toEqual([
      ['Sprint 1 30d', '2026-03-20', null],
    ]);
    expect(
      messages('timeline X\n\nKickoff 1w\n2026-03-20 Sprint 1 30d\n')
    ).toEqual([expect.stringContaining('Expected a date at the start')]);
    expect(p.timelineRelativeUnit).toBeNull();
  });

  it('leaves a dated event’s name alone even in a chart with arrows', () => {
    const p = parse(`timeline X

Kickoff 1w
  -> Build 1w
2026-03-20 Sprint 1 30d
`);
    // The dated event is dropped: this chart counts Week 1…, with no calendar.
    expect(p.timelineEvents.map((e) => e.label)).toEqual(['Kickoff', 'Build']);
    expect(p.diagnostics.map((d) => d.message)).toEqual([
      expect.stringContaining('A dated event needs a calendar'),
    ]);
  });
});

describe('a dated first event anchors the chain', () => {
  const DATED = `timeline Release train

2026-06-01 Kickoff duration: 1w
  -> Build 4w
    -> Launch 0d
`;

  it('gives the undated targets real dates from the schedule', () => {
    const p = parse(DATED);
    expect(p.diagnostics).toEqual([]);
    expect(p.timelineEvents.map(row)).toEqual([
      ['Kickoff', '2026-06-01', '2026-06-08'],
      ['Build', '2026-06-08', '2026-07-06'],
      ['Launch', '2026-07-06', null],
    ]);
    expect(p.timelineRelativeUnit).toBeNull();
  });

  it('keeps calendar eras and plain dated events', () => {
    const p = parse(`${DATED}
era 2026-06-01 -> 2026-07-01 June blue
2026-09-01 Retro
`);
    expect(p.diagnostics).toEqual([]);
    expect(p.timelineEras).toHaveLength(1);
    expect(p.timelineEvents.map((e) => e.label)).toContain('Retro');
  });

  it('starts an undated chain from a dated event with no duration', () => {
    const p = parse('timeline X\n\n2026-06-01 Kickoff\n  -> Build 4w\n');
    expect(p.timelineEvents.map(row)).toEqual([
      ['Kickoff', '2026-06-01', null],
      ['Build', '2026-06-01', '2026-06-29'],
    ]);
  });
});

describe('errors read like gantt', () => {
  it('drops the arrow that closes a cycle, with a warning', () => {
    const p = parse('timeline X\n\nA 1w\n  -> B 1w\n    -> A\n');
    expect(p.diagnostics).toHaveLength(1);
    expect(p.diagnostics[0]).toMatchObject({
      line: 3,
      severity: 'warning',
      message: expect.stringContaining(
        'Circular dependency detected: A → B → A'
      ),
    });
    expect(p.timelineEvents.map((e) => e.label)).toEqual(['A', 'B']);
  });

  it('errors on an arrow to an unknown event (E_UNDECLARED_TARGET)', () => {
    const p = parse('timeline X\n\nA 1w\n  -> Nope\n');
    expect(p.diagnostics).toHaveLength(1);
    expect(p.diagnostics[0]).toMatchObject({
      line: 4,
      severity: 'error',
      code: 'E_UNDECLARED_TARGET',
      message: expect.stringContaining('No task named "Nope" is declared'),
    });
  });

  it('names an undated root with no duration, as gantt does', () => {
    const msgs = messages('timeline X\n\nKickoff\n  -> Build 4w\n');
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain('Line not understood');
  });
});

describe('a chart with no dated start has no calendar', () => {
  it('drops a dated era, marker and now-marker with a warning', () => {
    const p = parse(`${CHAIN}
era 2026-01-01 -> 2026-02-01 Q1
marker 2026-01-15 Midpoint
now-marker 2026-01-20
`);
    expect(p.timelineEras).toEqual([]);
    expect(p.timelineMarkers).toEqual([]);
    expect(p.timelineNowMarker).toBeNull();
    expect(
      p.diagnostics.filter((d) => /needs a calendar/.test(d.message))
    ).toHaveLength(3);
  });

  it('picks the unit from the span, as an undated gantt does', () => {
    const p = parse('timeline X\n\nA 30w\n  -> B 30w\n');
    expect(p.timelineRelativeUnit).toBe('Month');
  });
});

describe('render', () => {
  function labels(src: string): string[] {
    const container = document.createElement('div') as HTMLDivElement;
    document.body.appendChild(container);
    renderTimeline(container, parse(src), palette, false, undefined, {
      width: 900,
      height: 400,
    });
    return [...container.querySelectorAll('text')].map((t) => t.textContent!);
  }

  it('counts the axis Week 1… and prints no year', () => {
    const text = labels(CHAIN);
    for (const w of ['Week 1', 'Week 2', 'Week 6']) expect(text).toContain(w);
    expect(text.join(' ')).not.toMatch(/2000/);
  });

  it('keeps calendar labels on a dated chain', () => {
    const text = labels(
      'timeline X\n\n2026-06-01 Kickoff duration: 1w\n  -> Build 4w\n'
    );
    expect(text.join(' ')).not.toMatch(/Week \d/);
    expect(text.join(' ')).toMatch(/2026/);
  });
});
