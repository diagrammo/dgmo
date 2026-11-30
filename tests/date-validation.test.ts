import { describe, it, expect } from 'vitest';
import { parseDateToken, normalizeDate, daysInMonth } from '../src/utils/date';
import { parseVisualization } from '../src/d3';
import { parseCountdown } from '../src/countdown/parser';
import { parseEventLine } from '../src/event-line/parser';
import { parseFamily } from '../src/family/parser';

const bad = (s: string) => parseDateToken(s)?.token.invalidDate;

describe('calendar validator (#2509)', () => {
  it('rejects month and day out of range in every date form', () => {
    expect(bad('2020-13-01')).toMatch(/month 13/);
    expect(bad('2020-02-30')).toMatch(/February 2020 has 29 days/);
    expect(bad('2023-02-29')).toMatch(/February 2023 has 28 days/);
    expect(bad('2026-04-31')).toMatch(/April 2026 has 30 days/);
    expect(bad('2026-00-10')).toMatch(/month 0/);
    expect(bad('2026-01-00')).toMatch(/has 31 days, not 0/);
    expect(bad('Feb 30, 2020')).toMatch(/not a date/);
    expect(bad('31 Apr 2026')).toMatch(/not a date/);
    expect(bad('300-02-30 CE')).toMatch(/not a date/);
    expect(bad('4/31/2026')).toMatch(/not a date/);
  });

  it('accepts real dates, leap days and era years', () => {
    expect(bad('2024-02-29')).toBeUndefined();
    expect(bad('2000-02-29')).toBeUndefined();
    expect(bad('1900-02-29')).toMatch(/not a date/);
    expect(bad('Feb 29')).toBeUndefined(); // year unknown: leap allowed
    expect(bad('2026-12-31')).toBeUndefined();
    expect(bad('44-03-15 BCE')).toBeUndefined();
    expect(daysInMonth(4, 2)).toBe(29); // 5 BCE is -4, a leap year
    expect(daysInMonth(-4, 2)).toBe(29);
  });

  it('normalizeDate refuses an impossible date instead of rolling it over', () => {
    expect(normalizeDate('2026-02-30')).toBeNull();
    expect(normalizeDate('2024-02-29')).toBe('2024-02-29');
  });
});

describe('timeline (#2509)', () => {
  const errs = (src: string) =>
    parseVisualization(src).diagnostics.filter((d) => d.severity === 'error');

  it.each([
    ['2020-02-30 Bad day', 2],
    ['2020-13-01 Bad month', 2],
  ])('rejects %s with its line number and drops the event', (line, ln) => {
    const p = parseVisualization(`timeline\n${line}\n2021 Fine`);
    const e = p.diagnostics.filter((d) => d.severity === 'error');
    expect(e).toHaveLength(1);
    expect(e[0]!.line).toBe(ln);
    expect(p.timelineEvents.map((x) => x.label)).toEqual(['Fine']);
  });

  it('rejects a reversed span', () => {
    const src = 'timeline\n2022 -> 2020 Backwards';
    const e = errs(src);
    expect(e).toHaveLength(1);
    expect(e[0]!.line).toBe(2);
    expect(e[0]!.message).toMatch(/ends before it starts/);
  });

  it('accepts a leap day and an in-order span', () => {
    expect(errs('timeline\n2024-02-29 Leap\n2020 -> 2022 Span')).toHaveLength(
      0
    );
  });
});

describe('countdown (#2509)', () => {
  it('rejects target 2026-02-30 and does not roll it to March', () => {
    const r = parseCountdown('countdown X\ntarget 2026-02-30');
    const e = r.diagnostics.filter((d) => d.severity === 'error');
    expect(e.length).toBeGreaterThan(0);
    expect(e[0]!.line).toBe(2);
    expect(e[0]!.message).toMatch(/February 2026 has 28 days/);
  });

  it('accepts a leap-day target', () => {
    const r = parseCountdown('countdown X\ntarget 2028-02-29');
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
  });
});

describe('event-line (#2509)', () => {
  const errs = (src: string) =>
    parseEventLine(src).diagnostics.filter((d) => d.severity === 'error');

  it('rejects 2026-13-45 and an out-of-range time with the line number', () => {
    const a = errs('event-line X\n2026-13-45 A');
    expect(a).toHaveLength(1);
    expect(a[0]!.line).toBe(2);
    expect(a[0]!.code).toBe('E_EVENT_LINE_INVALID_DATE');
    const b = errs('event-line X\n2026-01-01 25:99 B');
    expect(b).toHaveLength(1);
    expect(b[0]!.message).toMatch(/Invalid time/);
  });

  it('accepts a leap day, rejects a non-leap one', () => {
    expect(errs('event-line X\n2024-02-29 A')).toHaveLength(0);
    expect(errs('event-line X\n2023-02-29 A')).toHaveLength(1);
  });

  it('says "use YYYY-MM-DD" for 2026-1-1, not "out of order"', () => {
    const p = parseEventLine('event-line X\n2026-01-01 a\n2026-1-1 b');
    const e = p.diagnostics.filter((d) => d.severity === 'error');
    expect(e).toHaveLength(1);
    expect(e[0]!.line).toBe(3);
    expect(e[0]!.message).toMatch(/YYYY-MM-DD/);
    expect(p.diagnostics.some((d) => /out of order/.test(d.message))).toBe(
      false
    );
    expect(p.events[1]!.label).toBe('b');
  });
});

describe('family years (#2509)', () => {
  const warns = (src: string) =>
    parseFamily(src).diagnostics.filter(
      (d) => d.code === 'W_FAMILY_IMPLAUSIBLE_YEAR'
    );

  it.each([
    ['Anne b: 1900, d: 1850', /before being born/],
    ['Anne b: abc', /not a year/],
    ['Anne b: -50', /outside the years/],
    ['Anne b: 99999', /outside the years/],
    ['Anne d: 3000', /outside the years/],
  ])('warns on %s, line number kept, person still drawn', (line, re) => {
    const p = parseFamily(`family\n${line}`);
    const w = p.diagnostics.filter(
      (d) => d.code === 'W_FAMILY_IMPLAUSIBLE_YEAR'
    );
    expect(w).toHaveLength(1);
    expect(w[0]!.severity).toBe('warning');
    expect(w[0]!.line).toBe(2);
    expect(w[0]!.message).toMatch(re);
    expect(p.persons.has('anne')).toBe(true);
  });

  it('stays quiet for ordinary years', () => {
    expect(warns('family\nAnne b: 1900, d: 1980')).toHaveLength(0);
  });
});
