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

/** `FREQ=…` with its interval and weekday; `start` is DTSTART as written. */
function frequency(cadence: Cadence, start: number): string {
  switch (cadence.kind) {
    case 'year':
      return 'FREQ=YEARLY';
    case 'month':
      return 'FREQ=MONTHLY';
    case 'week':
      return 'FREQ=WEEKLY';
    case 'month-weekday': {
      const d = new Date(start);
      const nth = cadence.last ? -1 : Math.ceil(d.getUTCDate() / 7);
      return `FREQ=MONTHLY;BYDAY=${nth}${WEEKDAYS[d.getUTCDay()]!}`;
    }
    case 'interval': {
      const freq = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY' }[
        cadence.unit
      ];
      return `FREQ=${freq}${cadence.n > 1 ? `;INTERVAL=${cadence.n}` : ''}`;
    }
  }
}

export interface Repeat {
  readonly cadence: Cadence;
  readonly until?: Wall;
  readonly count?: number;
}

/** The `DTSTART`, `DTEND` and `RRULE` lines of an event. */
export function eventTimeLines(
  times: EventTimes,
  tz: string | null,
  repeat: Repeat | null
): string[] {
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
    let rule = frequency(repeat.cadence, startMs);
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
