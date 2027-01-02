import type { DgmoError } from '../diagnostics';
import { emit, makeDgmoError } from '../diagnostics';
import { splitNameAndMeta, warnUnknownMetaKeys } from '../utils/parsing';
import { checkAliasSyntax } from '../utils/alias-registry';
import {
  TIMELINE_REGISTRY,
  withTagAliases,
  type ReservedKeyRegistry,
} from '../utils/reserved-key-registry';
import {
  DATE_RANGE_WORD_DX,
  parseDateToken,
  rangeWordNearMiss,
  toInternal,
  type DateOrder,
  type DateToken,
  type ResolveOutcome,
} from '../utils/date';
import {
  addBusinessDays,
  DURATION_WORDS_DX,
  durationWordsFix,
  parseDuration,
  TIMELINE_DURATION_UNITS,
} from '../utils/duration';
import type { TimelineEvent } from './types';
import type { RelativeUnit } from '../gantt/relative-axis';
import { parseRelativeDate, relativeLabel } from './relative';

// ── Duration units of a timeline (§2B.7, #3493) ──────────────
// Gantt's units with seconds in place of sprints: TIMELINE_DURATION_UNITS.
type TimelineDurationUnit =
  'd' | 'bd' | 'w' | 'm' | 'q' | 'y' | 'h' | 'min' | 's';

/** `45s`, `2w`, `8bd`: a timeline duration, read with gantt's parser. */
function parseTimelineDuration(
  token: string
): { amount: number; unit: TimelineDurationUnit } | null {
  const sec = /^(\d+(?:\.\d+)?)s$/.exec(token);
  if (sec) return { amount: parseFloat(sec[1]!), unit: 's' };
  const d = parseDuration(token);
  // Internally a sprint is unit `s`; a timeline has no sprints.
  if (!d || d.unit === 's' || token.endsWith('sprint')) return null;
  return { amount: d.amount, unit: d.unit as TimelineDurationUnit };
}

/** Why a `duration:` value is not a timeline duration, with its fix. */
function durationProblem(token: string): string {
  const sprint = /^(\d+(?:\.\d+)?)sprints?$/.exec(token);
  if (sprint) {
    return `Invalid duration '${token}'. A timeline has no sprints (they are gantt and pert units): write the length in weeks, like '${parseFloat(sprint[1]!) * 2}w'.`;
  }
  return `Invalid duration '${token}'. Expected a number and a unit, like "45s", "30min", "2h", "30d", "8bd", "2w", "1.5m", "1q", "1y".`;
}

const ARROW_RE = /^\s*(?:->|–>)\s*/;

/**
 * Carry-forward date resolution context (§ BL-121). Threaded through a parser's
 * event loop so bare month-days derive their year (explicit → `year` directive →
 * sibling carry-forward + rollover → current year). Absent → each date resolves
 * standalone against `currentYear`, preserving the pre-BL-121 single-date view.
 */
export interface DatePrefixCtx {
  order?: DateOrder | undefined;
  /** Stateful resolver (mutates its own YearContext across calls). */
  resolve?: ((tok: DateToken) => ResolveOutcome) | undefined;
  currentYear?: number | undefined;
  /** `now` (§2B) reads this minute instead of today (the chart has times). */
  nowHasTime?: boolean | undefined;
  /** A timeline reads `Week N` / `Month N` / `Quarter N` as a date (#3275). */
  relative?: boolean | undefined;
}

/** True when a source writes a time of day anywhere (`14:30`). */
export function sourceHasTimes(content: string): boolean {
  return /(?:^|[\s>])\d{1,2}:\d{2}(?![\d:])/m.test(content);
}

interface DatePrefix {
  startDate: string;
  endDate: string | null;
  uncertain: boolean;
  remainder: string;
  startTimeValid: boolean;
  endTimeValid: boolean;
  invalidStartTime: string | undefined;
  invalidEndTime: string | undefined;
  /** Calendar-impossible start / end date (month 13, Feb 30, ...). */
  invalidStartDate?: string | undefined;
  invalidEndDate?: string | undefined;
  /** `Week N` / `Month N` / `Quarter N` ends (#3275); null for a calendar date. */
  startUnit?: RelativeUnit | null;
  endUnit?: RelativeUnit | null;
}

function parseDateWithOptionalTime(
  input: string,
  ctx?: DatePrefixCtx
): {
  date: string;
  rest: string;
  timeValid: boolean;
  invalidTime: string | undefined;
  invalidDate: string | undefined;
  unit?: RelativeUnit;
} | null {
  const rel = ctx?.relative ? parseRelativeDate(input) : null;
  if (rel) {
    return {
      date: rel.date,
      rest: input.slice(rel.consumed),
      timeValid: true,
      invalidTime: undefined,
      invalidDate: undefined,
      unit: rel.unit,
    };
  }
  const res = parseDateToken(input, {
    dateOrder: ctx?.order,
    nowHasTime: ctx?.nowHasTime,
  });
  if (!res) return null;
  const { token, consumed } = res;
  const internal = ctx?.resolve
    ? ctx.resolve(token).internal
    : toInternal(
        token,
        token.year ?? ctx?.currentYear ?? new Date().getFullYear()
      );
  return {
    date: internal,
    rest: input.slice(consumed),
    timeValid: !token.invalidTime,
    invalidTime: token.invalidTime,
    invalidDate: token.invalidDate,
  };
}

export function extractDatePrefix(
  line: string,
  ctx?: DatePrefixCtx
): DatePrefix | null {
  const startResult = parseDateWithOptionalTime(line, ctx);
  if (!startResult) return null;

  const { date: startDate } = startResult;
  let { rest } = startResult;

  const arrowMatch = rest.match(ARROW_RE);
  if (arrowMatch) {
    rest = rest.slice(arrowMatch[0].length);
    const endResult = parseDateWithOptionalTime(rest, ctx);
    if (endResult) {
      let uncertain = false;
      let afterEnd = endResult.rest;
      if (afterEnd.startsWith('?')) {
        uncertain = true;
        afterEnd = afterEnd.slice(1);
      }
      const remainder = afterEnd.trimStart();
      return {
        startDate,
        endDate: endResult.date,
        uncertain,
        remainder,
        startTimeValid: startResult.timeValid,
        endTimeValid: endResult.timeValid,
        invalidStartTime: startResult.invalidTime,
        invalidEndTime: endResult.invalidTime,
        invalidStartDate: startResult.invalidDate,
        invalidEndDate: endResult.invalidDate,
        startUnit: startResult.unit ?? null,
        endUnit: endResult.unit ?? null,
      };
    }
    // Arrow present but no valid end date — fall through to point event
    // (could be a duration like ->30d, which is legacy syntax we're removing)
    return null;
  }

  // No arrow — must have remainder (the event name)
  const remainder = rest.trimStart();
  if (!remainder) {
    return {
      startDate,
      endDate: null,
      uncertain: false,
      remainder: '',
      startTimeValid: startResult.timeValid,
      endTimeValid: true,
      invalidStartTime: startResult.invalidTime,
      invalidEndTime: undefined,
      invalidStartDate: startResult.invalidDate,
      startUnit: startResult.unit ?? null,
    };
  }

  return {
    startDate,
    endDate: null,
    uncertain: false,
    remainder,
    startTimeValid: startResult.timeValid,
    endTimeValid: true,
    invalidStartTime: startResult.invalidTime,
    invalidEndTime: undefined,
    invalidStartDate: startResult.invalidDate,
    startUnit: startResult.unit ?? null,
  };
}

// ── Shared date-string decomposition ─────────────────────────
// Internal date strings are `[-]YYYY[-MM[-DD]][ HH:MM[:SS]]`. A leading `-`
// marks a BCE year (stored signed). Years may be 1–4 digits (ancient/BCE).

interface DateParts {
  sign: 1 | -1;
  year: number; // absolute (unsigned) year value
  month: number; // 1-based, defaults to 1
  day: number; // defaults to 1
  hour: number;
  minute: number;
  second: number;
  /** Number of date components present (1=year, 2=year-month, 3=full). */
  granularity: 1 | 2 | 3;
  hasTime: boolean;
}

function splitDateParts(input: string): DateParts {
  let s = input;
  let sign: 1 | -1 = 1;
  if (s.startsWith('-')) {
    sign = -1;
    s = s.slice(1);
  }

  const spaceIdx = s.indexOf(' ');
  let datePart = s;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let hasTime = false;

  if (spaceIdx !== -1) {
    datePart = s.slice(0, spaceIdx);
    const tp = s.slice(spaceIdx + 1).split(':');
    if (tp.length >= 2) {
      hasTime = true;
      hour = parseInt(tp[0]!, 10) || 0;
      minute = parseInt(tp[1]!, 10) || 0;
      second = tp.length >= 3 ? parseInt(tp[2]!, 10) || 0 : 0;
    }
  }

  const parts = datePart.split('-').map((p) => parseInt(p, 10));
  const granularity = parts.length >= 3 ? 3 : parts.length === 2 ? 2 : 1;
  return {
    sign,
    year: parts[0]!,
    month: parts.length >= 2 ? parts[1]! : 1,
    day: parts.length >= 3 ? parts[2]! : 1,
    hour,
    minute,
    second,
    granularity,
    hasTime,
  };
}

// ── Duration date arithmetic ─────────────────────────────────

/** Roughly how many years one of each duration unit is. */
const DURATION_UNIT_YEARS: Record<TimelineDurationUnit, number> = {
  d: 1 / 365,
  bd: 1 / 260,
  w: 7 / 365,
  m: 1 / 12,
  q: 1 / 4,
  y: 1,
  h: 1 / 8760,
  min: 1 / 525600,
  s: 1 / 31536000,
};

/**
 * A JS date spans about ±275,000 years from 1970, so no duration longer than
 * the whole of it ends on a date. Refused before the arithmetic, so an amount
 * like `99999999999bd` never walks its weeks (#3667).
 */
const MAX_DURATION_YEARS = 600000;

export function addDurationToDate(
  startDate: string,
  amount: number,
  unit: TimelineDurationUnit
): string {
  const p = splitDateParts(startDate);
  const signedYear = p.sign * p.year;

  // Build via a safe placeholder year then force the literal year, dodging the
  // JS `new Date(0..99, …)` → 1900s coercion that bites ancient/BCE years.
  const date = new Date(2000, p.month - 1, p.day, p.hour, p.minute, p.second);
  date.setFullYear(signedYear);

  switch (unit) {
    case 'd':
      date.setDate(date.getDate() + Math.round(amount));
      break;
    case 'bd': {
      // Monday to Friday: a timeline has no workweek or holidays.
      const end = addBusinessDays(
        date,
        amount,
        ['mon', 'tue', 'wed', 'thu', 'fri'],
        new Set()
      );
      date.setTime(end.getTime());
      break;
    }
    case 'w':
      date.setDate(date.getDate() + Math.round(amount * 7));
      break;
    case 'q': {
      const months = amount * 3;
      const wholeMonths = Math.floor(months);
      const fractionalDays = Math.round((months - wholeMonths) * 30);
      date.setMonth(date.getMonth() + wholeMonths);
      if (fractionalDays > 0) {
        date.setDate(date.getDate() + fractionalDays);
      }
      break;
    }
    case 'm': {
      const wholeMonths = Math.floor(amount);
      const fractionalDays = Math.round((amount - wholeMonths) * 30);
      date.setMonth(date.getMonth() + wholeMonths);
      if (fractionalDays > 0) {
        date.setDate(date.getDate() + fractionalDays);
      }
      break;
    }
    case 'y': {
      const wholeYears = Math.floor(amount);
      const fractionalMonths = Math.round((amount - wholeYears) * 12);
      date.setFullYear(date.getFullYear() + wholeYears);
      if (fractionalMonths > 0) {
        date.setMonth(date.getMonth() + fractionalMonths);
      }
      break;
    }
    case 'h':
      date.setTime(date.getTime() + amount * 3600000);
      break;
    case 'min':
      date.setTime(date.getTime() + amount * 60000);
      break;
    case 's':
      date.setTime(date.getTime() + amount * 1000);
      break;
  }

  const outYear = date.getFullYear();
  const neg = outYear < 0 ? '-' : '';
  const endYear = Math.abs(outYear);
  const endMonth = String(date.getMonth() + 1).padStart(2, '0');
  const endDay = String(date.getDate()).padStart(2, '0');
  const endHour = String(date.getHours()).padStart(2, '0');
  const endMinute = String(date.getMinutes()).padStart(2, '0');
  const endSecond = String(date.getSeconds()).padStart(2, '0');
  const hasTime = unit === 'h' || unit === 'min' || unit === 's' || p.hasTime;
  const showSeconds = unit === 's' || p.second !== 0 || date.getSeconds() !== 0;

  if (p.granularity === 1) {
    return `${neg}${endYear}`;
  } else if (p.granularity === 2) {
    return `${neg}${endYear}-${endMonth}`;
  } else if (
    hasTime &&
    (date.getHours() !== 0 ||
      date.getMinutes() !== 0 ||
      date.getSeconds() !== 0)
  ) {
    const time = showSeconds
      ? `${endHour}:${endMinute}:${endSecond}`
      : `${endHour}:${endMinute}`;
    return `${neg}${endYear}-${endMonth}-${endDay} ${time}`;
  } else {
    return `${neg}${endYear}-${endMonth}-${endDay}`;
  }
}

export function parseTimelineDate(s: string): number {
  const p = splitDateParts(s);
  // BCE years count down toward 0, but months/days within a year still advance
  // forward — so anchor on the signed year and ADD positive sub-year offsets.
  // (753 BCE Jan = -753.0 < 753 BCE Dec = -752.08 < 752 BCE Jan = -752.0.)
  const yearBase = p.sign * p.year;
  return (
    yearBase +
    (p.month - 1) / 12 +
    (p.day - 1) / 365 +
    p.hour / 8760 +
    p.minute / 525600 +
    p.second / 31536000
  );
}

// ── Event line parser ────────────────────────────────────────

/**
 * The warning for a leading token that is a year past four digits (`12000`)
 * or a minus-signed year (`-0500`), or null for any other token. Neither has
 * a plain form; an era suffix carries both (`12000 CE`, `500 BCE`). Shared by
 * timeline and event-line (#2499).
 */
export function longOrNegativeYear(token: string): string | null {
  if (!/^(?:\d{5,}|-\d+)(?:-\d{2}){0,2}$/.test(token)) return null;
  return `Expected date format YYYY, YYYY-MM, or YYYY-MM-DD. Got '${token}'. Write a year past four digits or before year 1 with an era suffix, e.g. '12000 CE' or '500 BCE'.`;
}

export interface ParseEventResult {
  event: TimelineEvent | null;
  diagnostics: DgmoError[];
  /** The event is placed at `Week N` / `Month N` / `Quarter N` (#3275). */
  unit?: RelativeUnit | null;
  /** The event's `as <alias>` (§2A.7), for arrows that name it. */
  alias?: string;
  /** The label with the alias written back where gantt reads it. */
  aliasedLabel?: string;
}

export function parseTimelineEventLine(
  line: string,
  lineNumber: number,
  currentGroup: string | null,
  groupMetadata: Record<string, string>,
  aliasMap: Map<string, string>,
  registry?: ReservedKeyRegistry,
  dateCtx?: DatePrefixCtx
): ParseEventResult | null {
  const diagnostics: DgmoError[] = [];

  const prefix = extractDatePrefix(line, dateCtx);
  if (!prefix) {
    const firstToken = line.split(/\s/)[0]!;
    // A year past four digits (`12000`) or written negative (`-0500`) has no
    // plain form: only an era suffix carries it (#2499).
    const longYear = longOrNegativeYear(firstToken);
    if (longYear) {
      diagnostics.push(makeDgmoError(lineNumber, longYear, 'warning'));
      return { event: null, diagnostics };
    }
    // Check if line starts with digits but doesn't match date format
    if (/^\d/.test(line)) {
      if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(firstToken)) {
        diagnostics.push(
          makeDgmoError(
            lineNumber,
            `Expected date format YYYY, YYYY-MM, or YYYY-MM-DD. Got '${firstToken}'.`,
            'warning'
          )
        );
        return { event: null, diagnostics };
      }
    }
    return null;
  }

  // Calendar-impossible dates are errors: the item is dropped rather than drawn
  // with a rolled-over or `undefined` label (#2509).
  const badDate = prefix.invalidStartDate ?? prefix.invalidEndDate;
  if (badDate) {
    diagnostics.push(makeDgmoError(lineNumber, badDate, 'error'));
    return { event: null, diagnostics };
  }

  // Validate times
  if (!prefix.startTimeValid && prefix.invalidStartTime) {
    diagnostics.push(
      makeDgmoError(
        lineNumber,
        `Invalid time '${prefix.invalidStartTime}'. Hours must be 0-23, minutes 0-59.`,
        'warning'
      )
    );
  }
  if (!prefix.endTimeValid && prefix.invalidEndTime) {
    diagnostics.push(
      makeDgmoError(
        lineNumber,
        `Invalid time '${prefix.invalidEndTime}'. Hours must be 0-23, minutes 0-59.`,
        'warning'
      )
    );
  }

  // `Week 3 -> 2026-05` has no common axis: one end counts from an unknown
  // start, the other is a calendar date (#3275).
  if (prefix.endDate && !prefix.startUnit !== !prefix.endUnit) {
    diagnostics.push(
      makeDgmoError(
        lineNumber,
        'A range cannot mix Week N / Month N / Quarter N with a calendar date. Write both ends the same way.',
        'error'
      )
    );
    return { event: null, diagnostics };
  }

  if (
    prefix.endDate &&
    parseTimelineDate(prefix.endDate) < parseTimelineDate(prefix.startDate)
  ) {
    const shown = (d: string, unit: RelativeUnit | null | undefined): string =>
      unit ? relativeLabel(d, unit) : d;
    diagnostics.push(
      makeDgmoError(
        lineNumber,
        `Time span ends before it starts: '${shown(prefix.endDate, prefix.endUnit)}' is earlier than '${shown(prefix.startDate, prefix.startUnit)}'. Write the earlier date first.`,
        'error'
      )
    );
    return { event: null, diagnostics };
  }

  // `2026-07-04 to 2026-07-09 Trip` reads as a point named `to 2026-…`.
  const rangeWord = prefix.endDate
    ? null
    : rangeWordNearMiss(prefix.remainder, dateCtx?.order);
  if (rangeWord)
    diagnostics.push(emit(DATE_RANGE_WORD_DX, lineNumber, { word: rangeWord }));

  // Check for bare date with no name after
  if (!prefix.remainder) {
    diagnostics.push(
      makeDgmoError(lineNumber, 'Event needs a name after the date.', 'warning')
    );
    return { event: null, diagnostics };
  }

  const tlRegistry =
    registry ??
    withTagAliases(
      TIMELINE_REGISTRY,
      new Set([...aliasMap.keys(), ...aliasMap.values()])
    );

  const split = splitNameAndMeta(prefix.remainder, tlRegistry, aliasMap);
  diagnostics.push(...checkAliasSyntax(split.name, split.alias, lineNumber));
  // The name is scanned too, so an unknown key left in it warns (§1.4.1).
  warnUnknownMetaKeys(
    split.meta,
    tlRegistry,
    (msg, code) =>
      diagnostics.push(makeDgmoError(lineNumber, msg, 'warning', code)),
    split.name
  );

  const name = split.name;
  let endDate = prefix.endDate;
  let uncertain = prefix.uncertain;
  const metadata: Record<string, string> = { ...split.meta };

  // Handle duration: metadata key overrides positional
  let duration: { amount: number; unit: TimelineDurationUnit } | null = null;
  let durationText = '';

  if (metadata['duration']) {
    const durStr = metadata['duration'];
    const uncertainMatch = durStr.match(/^(.+)\?$/);
    const cleanDur = uncertainMatch ? uncertainMatch[1]! : durStr;
    if (uncertainMatch) uncertain = true;
    durationText = cleanDur.trim();
    duration = parseTimelineDuration(durationText);
    const words = /^(\S+)\s+(\S+)$/.exec(cleanDur.trim());
    const fix = words
      ? durationWordsFix(words[1]!, words[2]!, TIMELINE_DURATION_UNITS)
      : null;
    if (!duration && fix) {
      // `duration: 3 days` (§2B.7): an error naming `3d`, and the value applies.
      duration = parseTimelineDuration(fix);
      diagnostics.push(
        emit(DURATION_WORDS_DX, lineNumber, { words: cleanDur.trim(), fix })
      );
    } else if (!duration) {
      diagnostics.push(
        makeDgmoError(lineNumber, durationProblem(cleanDur.trim()), 'warning')
      );
    }
    delete metadata['duration'];
  }

  // Warn if both end date and duration present
  if (endDate && duration) {
    diagnostics.push(
      makeDgmoError(
        lineNumber,
        'Event has both an end date and duration. End date takes precedence.',
        'warning'
      )
    );
  }

  // Compute endDate from duration if no explicit end date. A duration that
  // carries the end past the calendar (#3667) is dropped with a warning and
  // the event keeps its start date: its end is `NaN-NaN-NaN`, which no axis
  // can draw.
  if (!endDate && duration) {
    const end =
      Math.abs(duration.amount) * DURATION_UNIT_YEARS[duration.unit] <=
      MAX_DURATION_YEARS
        ? addDurationToDate(prefix.startDate, duration.amount, duration.unit)
        : null;
    if (end !== null && Number.isFinite(parseTimelineDate(end))) {
      endDate = end;
    } else {
      diagnostics.push(
        makeDgmoError(
          lineNumber,
          `Duration '${durationText}' is too large: the event would end past the last date a timeline can draw. The event keeps its start date only.`,
          'warning'
        )
      );
    }
  }

  // Re-append trailing color to label if present
  let label = name;
  if (split.color !== undefined) {
    label = `${label} ${split.color}`;
  }

  // Merge group metadata (group defaults, event overrides)
  const mergedMetadata: Record<string, string> = {
    ...groupMetadata,
    ...metadata,
  };
  if (split.color) {
    mergedMetadata['color'] = split.color;
  }

  // Remove color from merged metadata — it goes on the label as trailing token
  const eventMeta = { ...mergedMetadata };
  if (split.color) delete eventMeta['color'];

  const event: TimelineEvent = {
    date: prefix.startDate,
    endDate,
    label,
    group: currentGroup,
    metadata: eventMeta,
    lineNumber,
    ...(uncertain ? { uncertain: true } : {}),
  };

  return {
    event,
    diagnostics,
    unit: prefix.startUnit ?? null,
    ...(split.alias !== undefined && {
      alias: split.alias,
      aliasedLabel:
        `${name} as ${split.alias}` +
        (split.color !== undefined ? ` ${split.color}` : ''),
    }),
  };
}
