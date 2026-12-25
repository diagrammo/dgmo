// The gantt span limit (#2792). Scheduling and drawing walk a gantt one day at
// a time, so a tiny diagram with a huge duration, offset or holiday range
// stalled the renderer. Each payload below is refused with an error before
// any day-by-day walk runs.
import { describe, it, expect, vi } from 'vitest';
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

// No wall-clock assertions: unfixed, each payload below runs for many seconds
// and fails on vitest's own test timeout; the week jump's cost is pinned by
// counting steps, below.
function run(src: string) {
  const parsed = parseGantt(src, palette);
  const resolved = calculateSchedule(parsed);
  const errs = resolved.diagnostics.filter((d) => d.code === CODE);
  return { parsed, resolved, errs };
}

describe('gantt span limit (#2792)', () => {
  it('refuses the issue payload, 100000bd, at once', () => {
    const { resolved, errs } = run(
      'gantt Forever\nstart-date 2026-01-05\n\nBuild 100000bd'
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.severity).toBe('error');
    expect(errs[0]!.line).toBe(4);
    expect(errs[0]!.message).toContain(`at most ${GANTT_MAX_SPAN_DAYS} days`);
    expect(resolved.error).not.toBeNull();
    expect(resolved.tasks).toHaveLength(0);
  });

  it('refuses 999999999bd at once', () => {
    const { errs } = run('gantt\nstart-date 2026-01-05\n\nBuild 999999999bd');
    expect(errs).toHaveLength(1);
  });

  it('refuses a holiday range from year 1000 to 9999 at once', () => {
    const { resolved, errs } = run(
      'gantt\nstart-date 2026-01-05\nholiday\n  1000-01-01 -> 9999-12-31 Forever\n\nBuild 5bd'
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(4);
    expect(errs[0]!.message).toContain('holiday range');
    expect(resolved.error).not.toBeNull();
  });

  it('refuses holiday ranges that are long only together', () => {
    const ranges = Array.from(
      { length: 3 },
      (_, i) => `  ${2100 + i * 100}-01-01 -> ${2169 + i * 100}-12-31 R${i}`
    ).join('\n');
    const { errs } = run(
      `gantt\nstart-date 2026-01-05\nholiday\n${ranges}\n\nBuild 5bd`
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(5);
    expect(errs[0]!.message).toContain('holiday ranges together');
  });

  it('refuses a huge lag, task offset, group offset and era offset', () => {
    for (const src of [
      'gantt\nstart-date 2026-01-05\n\nA 5d\n  -100000d-> B 3d',
      'gantt\nstart-date 2026-01-05\n\n+200y Build 5d',
      'gantt\nstart-date 2026-01-05\n\n+200y [Late]\n  App 2w',
      'gantt\nstart-date 2026-01-05\n\nera +4w -> +200y Long\n\nTask 1w',
    ]) {
      const { errs } = run(src);
      expect(errs, src).toHaveLength(1);
    }
  });

  it('refuses a schedule whose tasks reach past the limit together', () => {
    for (const src of [
      // Chained: each 30 years, 120 together.
      'gantt\nstart-date 2026-01-05\n\nA 30y\n  -> B 30y\n  -> C 30y\n  -> D 30y',
      // An explicit start two centuries on.
      'gantt\nstart-date 2026-01-05\n\nA 5d\nB 5d start: 2226-01-05',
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
      `gantt\nstart-date 2026-01-05\n\nBuild ${GANTT_MAX_SPAN_DAYS}d`
    );
    expect(errs).toHaveLength(0);
    expect(resolved.error).toBeNull();
    expect(resolved.tasks).toHaveLength(1);
  });

  it('refuses one day past the limit', () => {
    const { errs } = run(
      `gantt\nstart-date 2026-01-05\n\nBuild ${GANTT_MAX_SPAN_DAYS + 1}d`
    );
    expect(errs).toHaveLength(1);
  });

  it('ordinary business-day plans are untouched', () => {
    const { resolved, errs } = run(
      'gantt\nstart-date 2026-01-05\nholiday\n  2026-12-24 -> 2026-12-26 Winter\n\nBuild 200bd\nShip 3w'
    );
    expect(errs).toHaveLength(0);
    expect(resolved.error).toBeNull();
    expect(resolved.tasks).toHaveLength(2);
  });

  it('refuses a sprint length past the limit', () => {
    const { resolved, errs } = run(
      'gantt\nstart-date 2026-01-05\nsprint-length 1000000w\n\nBuild 5d'
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(3);
    expect(errs[0]!.message).toContain('sprint length');
    expect(resolved.error).not.toBeNull();
    expect(resolved.tasks).toHaveLength(0);
  });

  it('refuses a chart the last sprint band stretches past the limit', () => {
    const { resolved, errs } = run(
      `gantt\nstart-date 2026-01-05\nsprint-length 20000d\n\nBuild ${GANTT_MAX_SPAN_DAYS - 100}d`
    );
    expect(errs).toHaveLength(1);
    expect(errs[0]!.message).toContain('This gantt covers');
    expect(resolved.tasks).toHaveLength(0);
    expect(resolved.sprints).toHaveLength(0);
  });

  it('counts a business day by the workweek', () => {
    // Seven workdays a week: 30000bd spans 30000 days, under the limit.
    const { errs } = run(
      'gantt\nstart-date 2026-01-05\nworkweek mon-sun\n\nBuild 30000bd'
    );
    expect(errs).toHaveLength(0);
    // Five a week: 30000bd spans about 42000 days, past it.
    expect(
      run('gantt\nstart-date 2026-01-05\n\nBuild 30000bd').errs
    ).toHaveLength(1);
  });

  it('draws 100 years in years, months or quarters', () => {
    for (const d of ['100y', '1200m', '400q']) {
      const { resolved, errs } = run(
        `gantt\nstart-date 2026-01-05\n\nBuild ${d}`
      );
      expect(errs, d).toHaveLength(0);
      expect(resolved.tasks, d).toHaveLength(1);
    }
    expect(run('gantt\nstart-date 2026-01-05\n\nBuild 101y').errs).toHaveLength(
      1
    );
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

  it('jumps whole weeks: 26000bd takes a handful of steps, not one per day', () => {
    const start = new Date(2026, 0, 5);
    const holidays = new Set(['2026-12-24', '2026-12-25', '2027-07-05']);
    const workweek: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
    const steps = (count: number): number => {
      const spy = vi.spyOn(Date.prototype, 'setDate');
      try {
        addBusinessDays(start, count, workweek, holidays);
        return spy.mock.calls.length;
      } finally {
        spy.mockRestore();
      }
    };
    // The day-by-day walk took ~36400 steps for 26000bd.
    expect(steps(26000)).toBeLessThan(50);
    expect(steps(26000)).toBeLessThanOrEqual(steps(260) + 10);
  });

  it('an impossible holiday date moves no end date', () => {
    // 2027-02-29 and 2026-02-30 would roll over to a Monday; the walk never
    // meets their keys, so the jump must not count them either.
    const workweek: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
    for (const key of ['2027-02-29', '2026-02-30', '2026-04-31']) {
      for (const extra of [[], ['2027-03-01', '2026-03-02', '2026-05-01']]) {
        const holidays = new Set([key, ...extra]);
        for (const direction of [1, -1] as const) {
          const start = new Date(direction === 1 ? 2026 : 2027, 1, 1);
          for (const count of [10, 40, 400]) {
            expect(
              formatDateKey(
                addBusinessDays(start, count, workweek, holidays, direction)
              ),
              `${key} ${extra.join(',')} ${count} ${direction}`
            ).toBe(
              formatDateKey(walk(start, count, workweek, holidays, direction))
            );
          }
        }
      }
    }
  });

  it('a gantt with an impossible holiday ends where it did', () => {
    const { resolved } = run(
      'gantt\nstart-date 2027-02-22\nholiday 2027-02-29 Oops\n\nBuild 10bd'
    );
    expect(formatDateKey(resolved.tasks[0]!.endDate)).toBe('2027-03-08');
  });

  it('matches the walk when holidays fill nearly every workday', () => {
    // The safety budget stops both before the count is used up.
    const start = new Date(2026, 0, 5);
    const workweek: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
    const holidays = new Set<string>();
    for (let i = -3000; i < 3000; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      if (i % 50 !== 0) holidays.add(formatDateKey(d));
    }
    for (const count of [20, 40, 100]) {
      for (const direction of [1, -1] as const) {
        expect(
          formatDateKey(
            addBusinessDays(start, count, workweek, holidays, direction)
          ),
          `${count} ${direction}`
        ).toBe(
          formatDateKey(walk(start, count, workweek, holidays, direction))
        );
      }
    }
  });
});
