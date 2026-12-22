/**
 * A timeline written with `Week N` / `Month N` / `Quarter N` at the date
 * position and no real dates (#3275), under the undated gantt's rule (#3251):
 * the axis counts from 1, and a calendar date, era, marker or now-marker warns
 * and is dropped. No test reads the clock.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { getPalette } from '../src/palettes';
import { parseVisualization, renderTimeline } from '../src/d3';
import { summarizeDiagram } from '../src/utils/diagram-summary';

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

// The mockup's source (Q6 of the undated-axis mockup, 2026-12-20).
const LAUNCH = `timeline Product Launch
era Week 1 -> Week 11 Discovery
era Week 11 -> Week 35 Build blue
era Week 35 -> Week 47 Launch orange
Week 3 Customer interviews done
Week 11 Build starts
Week 35 Beta release
Week 47 Public launch
`;

describe('Week N at the date position', () => {
  it('places each event where its week starts in the hidden year', () => {
    const p = parse(LAUNCH);
    expect(p.timelineEvents.map(row)).toEqual([
      ['Customer interviews done', '2000-01-15', null],
      ['Build starts', '2000-03-11', null],
      ['Beta release', '2000-08-26', null],
      ['Public launch', '2000-11-18', null],
    ]);
    expect(p.timelineRelativeUnit).toBe('Week');
    expect(p.diagnostics).toEqual([]);
  });

  it('reads eras with Week N ends', () => {
    const p = parse(LAUNCH);
    expect(
      p.timelineEras.map((e) => [e.label, e.startDate, e.endDate])
    ).toEqual([
      ['Discovery', '2000-01-01', '2000-03-11'],
      ['Build', '2000-03-11', '2000-08-26'],
      ['Launch', '2000-08-26', '2000-11-18'],
    ]);
  });

  it('reads a range, a duration and a marker', () => {
    const p = parse(`timeline X
marker Week 4 Review red
Week 2 -> Week 5 Build
Week 6 Test duration: 2w
`);
    expect(p.timelineEvents.map(row)).toEqual([
      ['Build', '2000-01-08', '2000-01-29'],
      ['Test', '2000-02-05', '2000-02-19'],
    ]);
    expect(p.timelineMarkers.map((m) => [m.label, m.date])).toEqual([
      ['Review', '2000-01-22'],
    ]);
    expect(p.diagnostics).toEqual([]);
  });

  it('places Month N and Quarter N on calendar months of the hidden year', () => {
    const p = parse(`timeline X
Month 2 Plan
Quarter 3 Ship
Month 14 Review
`);
    expect(p.timelineEvents.map(row)).toEqual([
      ['Plan', '2000-02-01', null],
      ['Ship', '2000-07-01', null],
      ['Review', '2001-02-01', null],
    ]);
  });

  it('takes the axis unit from the first one written', () => {
    expect(
      parse('timeline X\nMonth 1 A\nWeek 30 B\n').timelineRelativeUnit
    ).toBe('Month');
    expect(
      parse('timeline X\nQuarter 1 A\nMonth 9 B\n').timelineRelativeUnit
    ).toBe('Quarter');
  });
});

describe('the undated gantt rule: no calendar', () => {
  it('drops a dated event, era, marker and now-marker with a warning', () => {
    const p = parse(`timeline X
now-marker now
era 2026-01 -> 2026-03 Real
marker 2026-05 Real date
Week 1 Kickoff
2026-03 Real event
`);
    expect(p.timelineEvents.map((e) => e.label)).toEqual(['Kickoff']);
    expect(p.timelineEras).toEqual([]);
    expect(p.timelineMarkers).toEqual([]);
    expect(p.timelineNowMarker).toBeNull();
    const dropped = p.diagnostics.filter((d) =>
      /needs a calendar, and this chart counts Week N/.test(d.message)
    );
    expect(dropped.map((d) => d.line).sort()).toEqual([2, 3, 4, 6]);
    expect(dropped.every((d) => d.severity === 'warning')).toBe(true);
  });

  it('refuses a range that mixes Week N with a calendar date', () => {
    const p = parse('timeline X\nWeek 1 A\nWeek 2 -> 2026-04 B\n');
    expect(p.timelineEvents.map((e) => e.label)).toEqual(['A']);
    expect(messages('timeline X\nWeek 1 A\nWeek 2 -> 2026-04 B\n')).toContain(
      'A range cannot mix Week N / Month N / Quarter N with a calendar date. Write both ends the same way.'
    );
  });

  it('names the backwards span in Week N, not the hidden year', () => {
    expect(messages('timeline X\nWeek 5 -> Week 2 B\n')).toContain(
      "Time span ends before it starts: 'Week 2' is earlier than 'Week 5'. Write the earlier date first."
    );
  });

  it('leaves a chart with no Week N on the calendar', () => {
    const p = parse('timeline X\n2026-01-05 Week 3 review\n');
    expect(p.timelineEvents.map(row)).toEqual([
      ['Week 3 review', '2026-01-05', null],
    ]);
    expect(p.timelineRelativeUnit).toBeNull();
  });

  it('reads Weekly or Week 0 as no date', () => {
    for (const line of ['Weekly sync', 'Week 0 Start', 'Week 1.5 Mid']) {
      expect(parse(`timeline X\n${line}\n`).timelineEvents).toEqual([]);
    }
  });
});

describe('with gantt arrows (#3278)', () => {
  it('starts a chain at a Week N event', () => {
    const p = parse(`timeline X
Week 2 Kickoff duration: 1w
  -> Build 4w
`);
    expect(p.timelineEvents.map(row)).toEqual([
      ['Kickoff', '2000-01-08', '2000-01-15'],
      ['Build', '2000-01-15', '2000-02-12'],
    ]);
    expect(p.timelineRelativeUnit).toBe('Week');
  });

  it('keeps a Week N event beside an undated chain', () => {
    const p = parse(`timeline X
Kickoff 1w
  -> Build 4w
Week 3 Review
`);
    expect(p.timelineEvents.map(row)).toEqual([
      ['Kickoff', '2000-01-01', '2000-01-08'],
      ['Build', '2000-01-08', '2000-02-05'],
      ['Review', '2000-01-15', null],
    ]);
    expect(p.diagnostics).toEqual([]);
  });

  it('drops a dated chain start and the arrows under it', () => {
    const p = parse(`timeline X
Week 1 Kickoff
2026-01-01 Dated
  -> Other 1w
`);
    expect(p.timelineEvents.map((e) => e.label)).toEqual(['Kickoff']);
    expect(
      p.diagnostics
        .filter((d) => /needs a calendar/.test(d.message))
        .map((d) => d.line)
    ).toEqual([3, 4]);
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

  it('counts the axis in weeks and prints no year', () => {
    const text = labels(LAUNCH);
    expect(text.some((t) => /^Week \d+$/.test(t))).toBe(true);
    expect(text.join(' ')).not.toMatch(/2000|Jan|Feb/);
  });

  it('counts the axis in months for Month N', () => {
    const text = labels('timeline X\nMonth 1 A\nMonth 9 B\n');
    expect(text).toContain('Month 1');
    expect(text.join(' ')).not.toMatch(/2000/);
  });
});

describe('the chart summary', () => {
  it('reads Week N, not the hidden year', () => {
    const summary = summarizeDiagram(LAUNCH, 'timeline') ?? '';
    expect(summary).toMatch(/^Timeline of 4 events from Week 3 to Week 47/);
    expect(summary).not.toMatch(/2000/);
  });
});
