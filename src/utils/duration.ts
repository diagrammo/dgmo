// ============================================================
// Duration & Business Day Arithmetic
// ============================================================

import type {
  Duration,
  DurationUnit,
  GanttHolidays,
  Offset,
  Weekday,
} from '../gantt/types';
import type { DiagnosticSpec } from '../diagnostics';

// ── Weekday constants ─────────────────────────────────────

/** JS Date.getDay() → Weekday mapping (0=Sun, 1=Mon, ..., 6=Sat) */
const JS_DAY_TO_WEEKDAY: Weekday[] = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
];

/**
 * Check if a date is a workday (not a weekend and not a holiday).
 */
export function isWorkday(
  date: Date,
  workweek: readonly Weekday[],
  holidaySet: Set<string>
): boolean {
  // date.getDay() returns 0..6; JS_DAY_TO_WEEKDAY is length 7.
  const dayName = JS_DAY_TO_WEEKDAY[date.getDay()]!;
  if (!workweek.includes(dayName)) return false;
  if (holidaySet.has(formatDateKey(date))) return false;
  return true;
}

/**
 * Format a Date as YYYY-MM-DD for holiday set lookups.
 */
export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Build a Set of holiday date strings for efficient lookup.
 * Expands date ranges into individual dates.
 */
export function buildHolidaySet(holidays: GanttHolidays): Set<string> {
  const set = new Set<string>();

  for (const h of holidays.dates) {
    set.add(h.date);
  }

  for (const range of holidays.ranges) {
    const start = new Date(range.startDate + 'T00:00:00');
    const end = new Date(range.endDate + 'T00:00:00');
    const current = new Date(start);
    while (current <= end) {
      set.add(formatDateKey(current));
      current.setDate(current.getDate() + 1);
    }
  }

  return set;
}

/**
 * Add business days to a start date, skipping weekends and holidays.
 *
 * For fractional business days, rounds to the nearest whole day first.
 * Handles both positive amounts (forward) and zero (returns start date).
 */
export function addBusinessDays(
  startDate: Date,
  count: number,
  workweek: readonly Weekday[],
  holidaySet: Set<string>,
  direction: 1 | -1 = 1
): Date {
  const days = Math.round(Math.abs(count));
  if (days === 0) return new Date(startDate);

  // Guard: an invalid start date would produce an infinite loop because
  // isWorkday() always returns false for NaN day-of-week. This happens
  // mid-edit when the user is typing a partial date like `start 2026-`.
  if (Number.isNaN(startDate.getTime())) return new Date(startDate);

  // Guard: a workweek with no workdays (or fully blocked by holidays) would
  // also loop forever. Bound the search at days * 14 calendar days, which
  // covers up to 2 weeks of skipped days per business day requested.
  const current = new Date(startDate);
  let remaining = days;
  let safety = days * 14 + 14;

  // Jump whole weeks first (#2792). Any 7 consecutive days hold each weekday
  // once, so a week holds `perWeek` workdays less the holidays that fall on
  // them, which a binary search counts. A long span no longer costs one step
  // per calendar day, and the end date is the one the walk below would reach:
  // a jump never uses up the last business day, so the walk still finds it.
  const perWeek = new Set(workweek).size;
  if (perWeek > 0) {
    const off = workdayHolidays(holidaySet, workweek);
    while (remaining > perWeek && safety > 7) {
      // Never jump past the safety budget, so the end date is the walk's
      // even when holidays fill nearly every workday.
      const weeks = Math.min(
        Math.floor((remaining - 1) / perWeek),
        Math.floor(safety / 7)
      );
      const from = dayNumber(current);
      current.setDate(current.getDate() + direction * 7 * weeks);
      if (Number.isNaN(current.getTime())) return current;
      const to = dayNumber(current);
      // Forward the jump covers the days (from, to]; backward [to, from).
      const lost =
        direction === 1
          ? countUpTo(off, to) - countUpTo(off, from)
          : countUpTo(off, from - 1) - countUpTo(off, to - 1);
      remaining -= weeks * perWeek - lost;
      safety -= 7 * weeks;
    }
  }

  while (remaining > 0 && safety-- > 0) {
    current.setDate(current.getDate() + direction);
    // Past the last representable date every step stays invalid (#2792).
    if (Number.isNaN(current.getTime())) break;
    if (isWorkday(current, workweek, holidaySet)) {
      remaining--;
    }
  }

  return current;
}

/** Days since 1970-01-01 of a calendar date, whatever its year (#2792). */
function utcDayNumber(year: number, month: number, day: number): number {
  const t = new Date(0);
  t.setUTCFullYear(year, month, day);
  return Math.round(t.getTime() / 86_400_000);
}

function dayNumber(date: Date): number {
  return utcDayNumber(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Count of the sorted `days` that are at most `n`. */
function countUpTo(days: readonly number[], n: number): number {
  let lo = 0;
  let hi = days.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (days[mid]! <= n) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const workdayHolidayCache = new WeakMap<Set<string>, Map<string, number[]>>();

/**
 * The holidays that fall on a workday, as sorted day numbers. Cached per
 * holiday set and workweek: one schedule asks for it once per bd duration.
 */
function workdayHolidays(
  holidaySet: Set<string>,
  workweek: readonly Weekday[]
): readonly number[] {
  if (holidaySet.size === 0) return [];
  let byWeek = workdayHolidayCache.get(holidaySet);
  if (!byWeek) {
    byWeek = new Map();
    workdayHolidayCache.set(holidaySet, byWeek);
  }
  // The size is in the key so a set that grew since is read again.
  const key = `${workweek.join(',')}|${holidaySet.size}`;
  let days = byWeek.get(key);
  if (!days) {
    days = [];
    for (const k of holidaySet) {
      const m = /^(-?\d+)-(\d{2})-(\d{2})$/.exec(k);
      // Only a key formatDateKey can produce ever matches a day (no padded year).
      const year = m?.[1];
      if (!m || year === undefined || String(+year) !== year) continue;
      const month = +m[2]! - 1;
      const day = +m[3]!;
      const n = utcDayNumber(+year, month, day);
      if (Number.isNaN(n)) continue;
      // An impossible date such as 2026-02-30 rolls into the next month here,
      // but the day walk never meets its key, so it is no holiday at all.
      const back = new Date(n * 86_400_000);
      if (
        back.getUTCFullYear() !== +year ||
        back.getUTCMonth() !== month ||
        back.getUTCDate() !== day
      ) {
        continue;
      }
      // 1970-01-01 was a Thursday; JS_DAY_TO_WEEKDAY starts at Sunday.
      const weekday = JS_DAY_TO_WEEKDAY[(((n + 4) % 7) + 7) % 7]!;
      if (workweek.includes(weekday)) days.push(n);
    }
    days.sort((a, b) => a - b);
    byWeek.set(key, days);
  }
  return days;
}

/**
 * Add a gantt duration to a start date, producing an end date.
 *
 * Calendar units (d, w, m, q, y) ignore holidays.
 * Business day units (bd) skip weekends and holidays.
 */
export function addGanttDuration(
  startDate: Date,
  duration: Duration,
  holidays: GanttHolidays,
  holidaySet: Set<string>,
  direction: 1 | -1 = 1,
  opts?: { sprintLength?: Duration }
): Date {
  const { amount, unit } = duration;

  switch (unit) {
    case 'bd':
      return addBusinessDays(
        startDate,
        amount,
        holidays.workweek,
        holidaySet,
        direction
      );

    case 'd': {
      const result = new Date(startDate);
      result.setDate(result.getDate() + Math.round(amount) * direction);
      return result;
    }

    case 'w': {
      const result = new Date(startDate);
      result.setDate(result.getDate() + Math.round(amount * 7) * direction);
      return result;
    }

    case 'm': {
      const result = new Date(startDate);
      const wholeMonths =
        direction === -1 ? Math.round(amount) : Math.floor(amount);
      const fractionalDays =
        direction === -1 ? 0 : Math.round((amount - wholeMonths) * 30);
      result.setMonth(result.getMonth() + wholeMonths * direction);
      if (fractionalDays > 0) {
        result.setDate(result.getDate() + fractionalDays * direction);
      }
      return result;
    }

    case 'q': {
      const result = new Date(startDate);
      const totalMonths = amount * 3;
      const wholeMonths =
        direction === -1 ? Math.round(totalMonths) : Math.floor(totalMonths);
      const fractionalDays =
        direction === -1 ? 0 : Math.round((totalMonths - wholeMonths) * 30);
      result.setMonth(result.getMonth() + wholeMonths * direction);
      if (fractionalDays > 0) {
        result.setDate(result.getDate() + fractionalDays * direction);
      }
      return result;
    }

    case 'y': {
      const result = new Date(startDate);
      const wholeYears =
        direction === -1 ? Math.round(amount) : Math.floor(amount);
      const fractionalMonths =
        direction === -1 ? 0 : Math.round((amount - wholeYears) * 12);
      result.setFullYear(result.getFullYear() + wholeYears * direction);
      if (fractionalMonths > 0) {
        result.setMonth(result.getMonth() + fractionalMonths * direction);
      }
      return result;
    }

    case 'h': {
      const result = new Date(startDate);
      result.setTime(result.getTime() + amount * 3600000 * direction);
      return result;
    }

    case 'min': {
      const result = new Date(startDate);
      result.setTime(result.getTime() + amount * 60000 * direction);
      return result;
    }

    case 's': {
      if (!opts?.sprintLength) {
        throw new Error(
          'Sprint duration unit "s" requires sprintLength configuration'
        );
      }
      const sl = opts.sprintLength;
      const totalDays = amount * sl.amount * (sl.unit === 'w' ? 7 : 1);
      const result = new Date(startDate);
      result.setDate(result.getDate() + Math.round(totalDays) * direction);
      return result;
    }
  }
}

/**
 * Parse a duration string like "3bd" or "5d". `sprint` is the sprint suffix
 * (§13.11, decision #118); internally a sprint is unit `s`. The removed `5s`
 * and `5sp` (#3430, #3492) no longer parse — see {@link removedSprintSuffix}.
 */
export function parseDuration(s: string): Duration | null {
  const match = s.trim().match(/^(\d+(?:\.\d+)?)(min|bd|sprint|d|w|m|q|y|h)$/);
  if (!match) return null;
  const unit = (match[2] === 'sprint' ? 's' : match[2]) as DurationUnit;
  return { amount: parseFloat(match[1]!), unit };
}

/**
 * The `sprint` spelling of a removed sprint duration, `s` (#3430) or `sp`
 * (#3492): `5s` → `5sprint`, `-2sp` → `-2sprint`, `+1s` → `+1sprint`. Null
 * when the token is not one. A letter has one meaning, and `s` is seconds.
 */
export function removedSprintSuffix(token: string): string | null {
  const m = /^([+-]{0,2}\d+(?:\.\d+)?)sp?(\?)?$/.exec(token.trim());
  return m ? `${m[1]}sprint${m[2] ?? ''}` : null;
}

// ── One duration grammar (§2B.7, #3493) ─────────────────────

/** The units gantt and pert schedule with, and timeline's arrow lines. */
export const SCHEDULE_DURATION_UNITS: readonly string[] = [
  'min',
  'h',
  'd',
  'bd',
  'w',
  'm',
  'q',
  'y',
  'sprint',
];

/** The units of a timeline: seconds in place of sprints. */
export const TIMELINE_DURATION_UNITS: readonly string[] = [
  's',
  'min',
  'h',
  'd',
  'bd',
  'w',
  'm',
  'q',
  'y',
];

/** A unit written as a word, and the unit it is. */
const UNIT_WORDS: Readonly<Record<string, string>> = {
  second: 's',
  seconds: 's',
  sec: 's',
  secs: 's',
  minute: 'min',
  minutes: 'min',
  mins: 'min',
  hour: 'h',
  hours: 'h',
  hr: 'h',
  hrs: 'h',
  day: 'd',
  days: 'd',
  week: 'w',
  weeks: 'w',
  wk: 'w',
  wks: 'w',
  month: 'm',
  months: 'm',
  quarter: 'q',
  quarters: 'q',
  year: 'y',
  years: 'y',
  yr: 'y',
  yrs: 'y',
  sprint: 'sprint',
  sprints: 'sprint',
};

/**
 * `3 days` → `3d`: the token a duration written in words stands for, when
 * its unit is one of `units`. Null when `amount word` is not a duration.
 * Only countdown's cadence (`every 2 weeks`, §36.3) is written in words.
 */
export function durationWordsFix(
  amount: string,
  word: string,
  units: readonly string[]
): string | null {
  const m = /^(\d+(?:\.\d+)?)$/.exec(amount);
  const unit = UNIT_WORDS[word.toLowerCase()];
  if (!m || !unit || !units.includes(unit)) return null;
  return `${m[1]}${unit}`;
}

export const DURATION_WORDS_DX: DiagnosticSpec = {
  code: 'E_DURATION_WORDS',
  severity: 'error',
  chartType: null,
  title: 'Duration written in words',
  message: (p: { words?: string; fix?: string }) =>
    `'${String(p.words ?? '3 days')}' is a duration written in words. Write it as a number and a unit: '${String(p.fix ?? '3d')}'.`,
  hint: 'A duration is a number then a unit, with no space: 45s, 30min, 2h, 3d, 8bd, 2w, 1.5m, 1q, 1y, 2sprint (§2B.7). Only countdown writes its cadence in words: every 2 weeks.',
  example: 'gantt\nDesign 3 days\n',
};

/**
 * Parse an offset string like "5bd", "-3bd", or "0d".
 * Returns null if the format is invalid.
 * Explicit '+' prefix (e.g. "+5bd") returns null — caller should warn.
 */
export function parseOffset(value: string): Offset | null {
  const trimmed = value.trim();
  let direction: 1 | -1 = 1;
  let remainder = trimmed;

  if (trimmed.startsWith('-')) {
    direction = -1;
    remainder = trimmed.slice(1);
  } else if (trimmed.startsWith('+')) {
    return null; // explicit + is not supported
  }

  const duration = parseDuration(remainder);
  if (!duration) return null;
  return { duration, direction };
}

/**
 * Parse an offset prefix like "+4w", "+10bd", "-3d".
 * Unlike parseOffset(), this accepts explicit '+' prefix (used by new gantt syntax).
 */
export function parseOffsetPrefix(value: string): Offset | null {
  const trimmed = value.trim();
  let direction: 1 | -1 = 1;
  let remainder = trimmed;

  if (trimmed.startsWith('+')) {
    remainder = trimmed.slice(1);
  } else if (trimmed.startsWith('-')) {
    direction = -1;
    remainder = trimmed.slice(1);
  }

  const duration = parseDuration(remainder);
  if (!duration) return null;
  return { duration, direction };
}

/**
 * Parse a date string (YYYY-MM-DD, YYYY-MM, YYYY, or YYYY-MM-DD HH:MM) into a Date object.
 * Returns midnight local time unless HH:MM is specified.
 */
export function parseGanttDate(s: string): Date {
  // Split on space to detect optional time component
  const spaceIdx = s.indexOf(' ');
  let datePart = s;
  let hour = 0;
  let minute = 0;

  if (spaceIdx !== -1) {
    datePart = s.slice(0, spaceIdx);
    const timePart = s.slice(spaceIdx + 1);
    const timeParts = timePart.split(':');
    if (timeParts.length === 2) {
      const h = parseInt(timeParts[0]!, 10);
      const m = parseInt(timeParts[1]!, 10);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        hour = h;
        minute = m;
      }
    }
  }

  const parts = datePart.split('-').map((p) => parseInt(p, 10));
  // split() always returns ≥1 element, so parts[0] is defined.
  const year = parts[0]!;
  const month = parts.length >= 2 ? parts[1]! - 1 : 0; // JS months are 0-based
  const day = parts.length >= 3 ? parts[2]! : 1;
  return new Date(year, month, day, hour, minute);
}

/**
 * Format a Date as YYYY-MM-DD string, or YYYY-MM-DD HH:MM if time is non-midnight.
 */
export function formatGanttDate(date: Date): string {
  const dateStr = formatDateKey(date);
  const h = date.getHours();
  const m = date.getMinutes();
  if (h === 0 && m === 0) return dateStr;
  return `${dateStr} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
