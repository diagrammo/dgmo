// ============================================================
// QR code — event times and repeats as iCalendar text (spec §45.4)
// ============================================================

import { DAY_MS, wallToMs, type Cadence } from '../countdown/resolve';
import { parseDateToken } from '../utils/date';

/** A wall-clock time held as if it were UTC, so day arithmetic has no DST. */
interface Wall {
  readonly ms: number;
  readonly hasTime: boolean;
}

export interface EventTimes {
  readonly start: Wall;
  readonly end: Wall | null;
}

const TIME_ONLY_RE = /^\d{1,2}:\d{2}(?::\d{2})?$/;

/** A full date, or a date and time. Null for anything else. */
export function readWall(text: string): Wall | null {
  const s = text.trim();
  const res = parseDateToken(s);
  if (res?.consumed !== s.length) return null;
  const t = res.token;
  // `now` and a date with no year would give a different code on each draw.
  if (t.isNow || t.year === null || t.grain !== 3 || t.sign < 0) return null;
  if (t.invalidDate || t.invalidTime) return null;
  return {
    ms: Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second),
    hasTime: t.hasTime,
  };
}

/** Read `when:`. A string is the reason it cannot be read. */
export function readWhen(value: string): EventTimes | string {
  const parts = value.split('->').map((p) => p.trim());
  if (parts.length > 2) return 'it has more than one `->`';
  const start = readWall(parts[0]!);
  if (!start) return `"${parts[0]!}" is not a date or a datetime`;
  if (parts.length === 1) return { start, end: null };

  const endText = parts[1]!;
  const timeOnly = TIME_ONLY_RE.test(endText);
  const end = readWall(
    timeOnly
      ? `${new Date(start.ms).toISOString().slice(0, 10)} ${endText}`
      : endText
  );
  if (!end) return `"${endText}" is not a date, a datetime or a time`;
  if (start.hasTime !== end.hasTime)
    return 'one side has a time and the other does not';
  if (start.hasTime ? end.ms <= start.ms : end.ms < start.ms)
    return timeOnly
      ? 'it ends before it starts; give the end its own date if it runs past midnight'
      : 'it ends before it starts';
  return { start, end };
}

const compact = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '');

/** The UTC instant of a wall-clock time in `tz`. */
function toUtc(wall: number, tz: string): number {
  const d = new Date(wall);
  return (
    wallToMs(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      d.getUTCHours(),
      d.getUTCMinutes(),
      tz
    ) +
    d.getUTCSeconds() * 1000
  );
}

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/**
 * The rule for a monthly or yearly repeat when UTC puts the event on the day
 * before (`shift` -1) or after (1) its own date. Null when no rule follows the
 * event's own dates: the day after the 28th is the 29th or the 1st, by month.
 */
function shiftedFrequency(
  kind: 'month' | 'year' | 'month-weekday',
  nth: number,
  start: Date,
  written: Date,
  shift: number
): string | null {
  const day = start.getUTCDate();
  if (kind === 'year') {
    // Only the end of February moves between years.
    const month = start.getUTCMonth();
    const moves =
      (month === 1 && (day === 29 || (day === 28 && shift > 0))) ||
      (month === 2 && day === 1 && shift < 0);
    return moves ? null : 'FREQ=YEARLY';
  }
  if (kind === 'month') {
    if (day > (shift > 0 ? 27 : 28)) return null;
    // The day before the 1st is the last of the month, whatever its length.
    return `FREQ=MONTHLY${day + shift === 0 ? ';BYMONTHDAY=-1' : ''}`;
  }
  // The second Sunday is the 8th to the 14th, so the Monday after it is the
  // 9th to the 15th, which is not always the second Monday.
  if (nth > (shift > 0 ? 3 : 4)) return null;
  const first = (nth < 0 ? -7 : nth * 7 - 6) + shift;
  const days = Array.from({ length: 7 }, (_, i) => first + i)
    // Day 0 is a neighbouring month's last day, or its 1st counted from the end.
    .map((d) => (d === 0 ? (nth < 0 ? 1 : -1) : d));
  return `FREQ=MONTHLY;BYDAY=${WEEKDAYS[written.getUTCDay()]!};BYMONTHDAY=${days.join(',')}`;
}

/**
 * `FREQ=…` with its interval and weekday. `startMs` is the event's own start
 * and `writtenMs` is DTSTART as the code holds it, which a zone can move by a
 * day. Null when no rule repeats the event on its own dates.
 */
function frequency(
  cadence: Cadence,
  startMs: number,
  writtenMs: number
): string | null {
  const start = new Date(startMs);
  const written = new Date(writtenMs);
  const shift = Math.floor(writtenMs / DAY_MS) - Math.floor(startMs / DAY_MS);
  switch (cadence.kind) {
    case 'year':
      return shift === 0
        ? 'FREQ=YEARLY'
        : shiftedFrequency('year', 0, start, written, shift);
    case 'month':
      return shift === 0
        ? 'FREQ=MONTHLY'
        : shiftedFrequency('month', 0, start, written, shift);
    case 'week':
      return 'FREQ=WEEKLY';
    case 'month-weekday': {
      const nth = cadence.last ? -1 : Math.ceil(start.getUTCDate() / 7);
      return shift === 0
        ? `FREQ=MONTHLY;BYDAY=${nth}${WEEKDAYS[start.getUTCDay()]!}`
        : shiftedFrequency('month-weekday', nth, start, written, shift);
    }
    case 'interval': {
      const every = cadence.n > 1 ? `;INTERVAL=${cadence.n}` : '';
      if (cadence.unit === 'month') {
        const rule =
          shift === 0
            ? 'FREQ=MONTHLY'
            : shiftedFrequency('month', 0, start, written, shift);
        return rule && rule + every;
      }
      return `FREQ=${cadence.unit === 'day' ? 'DAILY' : 'WEEKLY'}${every}`;
    }
  }
}

export interface Repeat {
  readonly cadence: Cadence;
  readonly until?: Wall;
  readonly count?: number;
}

/**
 * The `DTSTART`, `DTEND` and `RRULE` lines of an event, or null when the repeat
 * cannot be written in UTC.
 */
export function eventTimeLines(
  times: EventTimes,
  tz: string | null,
  repeat: Repeat | null
): string[] | null {
  const { start, end } = times;
  const allDay = !start.hasTime;
  const shown = (wall: number): number =>
    tz && !allDay ? toUtc(wall, tz) : wall;
  const stamp = (ms: number): string =>
    allDay ? compact(ms).slice(0, 8) : `${compact(ms)}${tz ? 'Z' : ''}`;
  const param = allDay ? ';VALUE=DATE' : '';

  const startMs = shown(start.ms);
  const lines = [`DTSTART${param}:${stamp(startMs)}`];
  if (end) {
    // An all-day DTEND is the day after the last one (RFC 5545 §3.6.1).
    const endMs = allDay ? end.ms + DAY_MS : shown(end.ms);
    lines.push(`DTEND${param}:${stamp(endMs)}`);
  }
  if (repeat) {
    let rule = frequency(repeat.cadence, start.ms, startMs);
    if (rule === null) return null;
    if (repeat.until) {
      // UNTIL is compared with each occurrence, so it carries DTSTART's time:
      // whole days on from the start, as the rule itself steps.
      const days =
        Math.floor(repeat.until.ms / DAY_MS) - Math.floor(start.ms / DAY_MS);
      rule += `;UNTIL=${stamp(startMs + days * DAY_MS)}`;
    } else if (repeat.count !== undefined) {
      rule += `;COUNT=${repeat.count}`;
    }
    lines.push(`RRULE:${rule}`);
  }
  return lines;
}
