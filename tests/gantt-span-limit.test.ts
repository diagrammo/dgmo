// The gantt span limit (#2792). Scheduling and drawing walk a gantt one day at
// a time, so a tiny diagram with a huge duration, offset or holiday range
// stalled the renderer. Each payload below is refused with an error before
// any day-by-day walk runs.
import { describe, it, expect } from 'vitest';
import { parseGantt } from '../src/gantt/parser';
import { calculateSchedule } from '../src/gantt/calculator';
import { GANTT_MAX_SPAN_DAYS } from '../src/gantt/limits';
import {
  addBusinessDays,
  formatDateKey,
  isWorkday,
} from '../src/utils/duration';
import type { Weekday } from '../src/gantt/types';
import { getPalette } from '../src/palettes';

const palette = getPalette('nord').light;
const CODE = 'E_GANTT_SPAN_TOO_LONG';

function run(src: string) {
  const t0 = performance.now();
  const parsed = parseGantt(src, palette);
  const resolved = calculateSchedule(parsed);
  const ms = performance.now() - t0;
  const errs = resolved.diagnostics.filter((d) => d.code === CODE);
  return { parsed, resolved, errs, ms };
}

describe('gantt span limit (#2792)', () => {
  it('refuses the issue payload, 100000bd, at once', () => {
    const { resolved, errs, ms } = run(
      'gantt Forever\nstart 2026-01-05\n\nBuild 100000bd'
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.severity).toBe('error');
    expect(errs[0]!.line).toBe(4);
    expect(errs[0]!.message).toContain(`at most ${GANTT_MAX_SPAN_DAYS} days`);
    expect(resolved.error).not.toBeNull();
    expect(resolved.tasks).toHaveLength(0);
    expect(ms).toBeLessThan(1000);
  });

  it('refuses 999999999bd at once', () => {
    const { errs, ms } = run('gantt\nstart 2026-01-05\n\nBuild 999999999bd');
    expect(errs).toHaveLength(1);
    expect(ms).toBeLessThan(1000);
  });

  it('refuses a holiday range from year 1000 to 9999 at once', () => {
    const { resolved, errs, ms } = run(
      'gantt\nstart 2026-01-05\nholiday\n  1000-01-01 -> 9999-12-31 Forever\n\nBuild 5bd'
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(4);
    expect(errs[0]!.message).toContain('holiday range');
    expect(resolved.error).not.toBeNull();
    expect(ms).toBeLessThan(1000);
  });

  it('refuses holiday ranges that are long only together', () => {
    const ranges = Array.from(
      { length: 3 },
      (_, i) => `  ${2100 + i * 100}-01-01 -> ${2169 + i * 100}-12-31 R${i}`
    ).join('\n');
    const { errs, ms } = run(
      `gantt\nstart 2026-01-05\nholiday\n${ranges}\n\nBuild 5bd`
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(5);
    expect(errs[0]!.message).toContain('holiday ranges together');
    expect(ms).toBeLessThan(1000);
  });

  it('refuses a huge lag, task offset, group offset and era offset', () => {
    for (const src of [
      'gantt\nstart 2026-01-05\n\nA 5d\n  -100000d-> B 3d',
      'gantt\nstart 2026-01-05\n\n+200y Build 5d',
      'gantt\nstart 2026-01-05\n\n+200y [Late]\n  App 2w',
      'gantt\nstart 2026-01-05\n\nera +4w -> +200y Long\n\nTask 1w',
    ]) {
      const { errs, ms } = run(src);
      expect(errs, src).toHaveLength(1);
      expect(ms, src).toBeLessThan(1000);
    }
  });

  it('refuses a schedule whose tasks reach past the limit together', () => {
    for (const src of [
      // Chained: each 30 years, 120 together.
      'gantt\nstart 2026-01-05\n\nA 30y\n  -> B 30y\n  -> C 30y\n  -> D 30y',
      // An explicit start two centuries on.
      'gantt\nstart 2026-01-05\n\nA 5d\nB 5d start: 2226-01-05',
    ]) {
      const { resolved, errs } = run(src);
      expect(errs, src).toHaveLength(1);
      expect(errs[0]!.message, src).toContain('This gantt covers');
      expect(resolved.error, src).not.toBeNull();
      expect(resolved.tasks, src).toHaveLength(0);
    }
  });

  it('draws a gantt right at the limit with no error', () => {
    const { resolved, errs } = run(
      `gantt\nstart 2026-01-05\n\nBuild ${GANTT_MAX_SPAN_DAYS}d`
    );
    expect(errs).toHaveLength(0);
    expect(resolved.error).toBeNull();
    expect(resolved.tasks).toHaveLength(1);
  });

  it('refuses one day past the limit', () => {
    const { errs } = run(
      `gantt\nstart 2026-01-05\n\nBuild ${GANTT_MAX_SPAN_DAYS + 1}d`
    );
    expect(errs).toHaveLength(1);
  });

  it('ordinary business-day plans are untouched', () => {
    const { resolved, errs } = run(
      'gantt\nstart 2026-01-05\nholiday\n  2026-12-24 -> 2026-12-26 Winter\n\nBuild 200bd\nShip 3w'
    );
    expect(errs).toHaveLength(0);
    expect(resolved.error).toBeNull();
    expect(resolved.tasks).toHaveLength(2);
  });

  it('addBusinessDays stops once the date runs past the last valid day', () => {
    const nearEnd = new Date(8.64e15 - 3 * 86_400_000);
    const end = addBusinessDays(
      nearEnd,
      10,
      ['mon', 'tue', 'wed', 'thu', 'fri'],
      new Set()
    );
    expect(Number.isNaN(end.getTime())).toBe(true);
  });
});

// The week jump in addBusinessDays must land where the day-by-day walk does.
describe('addBusinessDays week jump (#2792)', () => {
  function walk(
    start: Date,
    count: number,
    workweek: readonly Weekday[],
    holidays: Set<string>,
    direction: 1 | -1
  ): Date {
    let remaining = Math.round(Math.abs(count));
    const current = new Date(start);
    let safety = remaining * 14 + 14;
    while (remaining > 0 && safety-- > 0) {
      current.setDate(current.getDate() + direction);
      if (isWorkday(current, workweek, holidays)) remaining--;
    }
    return current;
  }

  // A small deterministic generator, so a failure names its case.
  let seed = 2792;
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const ALL: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

  it('matches the day-by-day walk on 400 random cases', () => {
    for (let i = 0; i < 400; i++) {
      const workweek = ALL.filter(() => rand(4) !== 0);
      if (workweek.length === 0) workweek.push('wed');
      const start = new Date(2020 + rand(10), rand(12), 1 + rand(28));
      const holidays = new Set<string>();
      for (let h = rand(60); h > 0; h--) {
        const d = new Date(start);
        d.setDate(d.getDate() + rand(1200) - 400);
        holidays.add(formatDateKey(d));
      }
      const count = rand(600);
      const direction = rand(2) === 0 ? 1 : -1;
      const got = addBusinessDays(start, count, workweek, holidays, direction);
      const want = walk(start, count, workweek, holidays, direction);
      expect(
        formatDateKey(got),
        `${formatDateKey(start)} ${count} ${direction} ${workweek.join(',')} ${[...holidays].join(',')}`
      ).toBe(formatDateKey(want));
    }
  });

  it('a hundred tasks of 26000bd beside a holiday schedule in well under a second', () => {
    const tasks = Array.from({ length: 100 }, (_, i) => `T${i} 26000bd`);
    const src = `gantt\nstart 2026-01-05\nholiday\n  2026-12-24 -> 2026-12-26 Winter\n  2027-07-05 Summer\n\n${tasks.join('\n')}`;
    const t0 = performance.now();
    const resolved = calculateSchedule(parseGantt(src, palette));
    expect(resolved.error).toBeNull();
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
