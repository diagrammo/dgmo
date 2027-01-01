import { describe, expect, it } from 'vitest';
import { parseCalendar, dayToIso } from '../src/calendar/parser';

// #3664: a mark's range is clamped to the span BEFORE it is merged day by
// day, so a multi-millennium range costs one diagnostic, not one per day.
const HEAD = 'calendar T\nyear 2026\nheat C as c\n';
const WIDE = '1000-01-01 -> 9999-12-31 c: 3\n';
const outside = (src: string) =>
  parseCalendar(src).diagnostics.filter(
    (d) => d.code === 'W_CALENDAR_OUTSIDE_SPAN'
  );

describe('calendar parser — a mark range wider than the span (#3664)', () => {
  it('keeps the span and reports the mark once', () => {
    const p = parseCalendar(HEAD + WIDE);
    expect(p).toBeTypeOf('object');
    expect(p.error).toBeNull();
    expect(outside(HEAD + WIDE).length).toBeLessThanOrEqual(1);
    expect(p.days).toHaveLength(365);
    expect(p.days[0]!.date).toBe('2026-01-01');
    expect(p.days.at(-1)!.date).toBe('2026-12-31');
    expect(p.days.every((d) => d.numbers.c === 3)).toBe(true);
  });

  it('two such lines give at most two diagnostics', () => {
    const src = HEAD + WIDE + '1500-06-01 -> 8000-01-01 c: 1\n';
    expect(outside(src).length).toBeLessThanOrEqual(2);
    expect(parseCalendar(src).days.every((d) => d.numbers.c === 4)).toBe(true);
  });

  it('with no span given, clamps to ten years from the first day', () => {
    const p = parseCalendar('calendar T\nheat C as c\n' + WIDE);
    expect(dayToIso(p.start)).toBe('1000-01-01');
    expect(dayToIso(p.end)).toBe('1009-12-31');
    expect(p.days).toHaveLength(p.end - p.start + 1);
    expect(outside('calendar T\nheat C as c\n' + WIDE).length).toBe(1);
  });

  it('a single day outside the span still names that day', () => {
    const d = outside(HEAD + '2025-12-31 c: 1\n');
    expect(d).toHaveLength(1);
    expect(d[0]!.message).toContain('2025-12-31');
  });
});
