// ============================================================
// Calendar parser — marks and events on a span of days (§41, #1877)
// ============================================================
//
//   calendar Habits 2027
//   year 2027
//   heat Commits as c
//     unit commit
//   tag Mood as m
//     Great green
//     Rough red
//
//   01-05 c: 3, m: Great        ← marks: metadata only
//   03-10 Dentist m: Rough      ← an event: text, then optional metadata
//   07-04 -> 07-18 Vacation     ← a range
//
//   2027-09                     ← a month block: day numbers under it
//     18 -> 20 Offsite
//       Agenda in the **wiki**  ← a note under an event
//
// Every line is collected first and read after the loop: a group may be
// declared after its entries, and `MM-DD` needs the span, which `year`,
// `from` and month headers set wherever they stand.

import {
  emit,
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import type {
  DgmoError,
  DiagnosticParams,
  DiagnosticSpec,
} from '../diagnostics';
import { unrecognizedLine } from '../language-rule-diagnostics';
import { withPaletteLifted } from '../palettes/directive';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { normalizeName } from '../utils/name-normalize';
import { parseNumberFormatLine } from '../utils/number-format';
import {
  cutUnionMetadata,
  extractColor,
  fillModeFromToken,
  measureIndent,
  parseFirstLine,
  parseMetadataRegion,
  peelRampColors,
  peelAsAlias,
  parseNumberToken,
} from '../utils/parsing';
import {
  type ReservedKeyRegistry,
  withTagAliases,
} from '../utils/reserved-key-registry';
import type { TagGroup } from '../utils/tag-groups';
import {
  activeTagNoMatchMessage,
  AUTO_TAG_COLOR_SENTINEL,
  finalizeAutoTagColors,
  matchTagBlockHeading,
  stripDefaultModifier,
  tagAttrKey,
  peelUndrawnTreatments,
} from '../utils/tag-groups';
import { dayNumber, dayToIso, daysInMonth, parts, rollingDay } from './dates';
import { CALENDAR_DX } from './diagnostics';
import {
  DATE_RANGE_WORD_DX,
  parseDateToken,
  rangeWordNearMiss,
  type DateOrder,
  type DateToken,
} from '../utils/date';
import { now as currentMs } from '../utils/now';
import { parseNowMarker } from '../utils/now-marker';

/** The longest span a calendar draws, in years; a longer one is clamped. */
export const CALENDAR_MAX_SPAN_YEARS = 10;
import type {
  CalendarDay,
  CalendarEvent,
  CalendarGroupRef,
  CalendarLayout,
  CalendarNumberGroup,
  DayNumber,
  ParsedCalendar,
} from './types';
import { ownValue } from '../utils/own-key';

export { dayToIso } from './dates';

const BOOLEAN_OPTIONS = new Set([
  'no-summary',
  'no-title',
  'no-legend',
  'legend-inline',
  'no-notes',
  'orientation-horizontal',
]);
const VALUE_OPTIONS = new Set(['palette']);
const LAYOUTS: readonly CalendarLayout[] = ['weeks', 'months', 'month'];
const OPTION_WORDS = [
  'year',
  'unit',
  'format',
  'locale',
  'from',
  'date-order',
  'week-start',
  'max',
  'heat',
  'tag',
  'layout',
  'months-per-row',
  'empty',
  'active-tag',
  'now-marker',
  'fill-tint',
  'fill-solid',
  'fill-outline',
  ...BOOLEAN_OPTIONS,
  ...VALUE_OPTIONS,
];

const MONTH_HEADER_RE = /^(\d{4})-(\d{2})$/;
const DAY_RE = /^\d{1,2}$/;
const NUMBER_RE = /^[+]?(\d+(\.\d*)?|\.\d+)$/;
/** A one-word value meant as a number but not a valid one: `-3`, `2,5`, `$5`. */
const NUMERIC_LOOKING_RE = /^[-+−]?[$€£¥]?[\d.]/;

/** A mark's value: the shared number token (decision #122), zero or more. */
function markNumber(token: string): number | null {
  const n = parseNumberToken(token);
  return n !== null && n >= 0 ? n : null;
}

/** The key the implied number group stores its marks under. */
export const IMPLIED_GROUP_KEY = 'value';
export const DEFAULT_EMPTY_LABEL = 'Not logged';

interface MonthHeader {
  year: number;
  month: number;
  lineNumber: number;
}

interface RawEntry {
  text: string;
  month: MonthHeader | null;
  indent: number;
  lineNumber: number;
  children: { text: string; lineNumber: number }[];
}

type DateRead =
  | { kind: 'ok'; day: DayNumber }
  | { kind: 'not-date' }
  | { kind: 'bad-date' }
  | { kind: 'no-year' }
  | { kind: 'outside-month'; max: number };

/** A day-grain date at the front of `text`, in the §2B grammar. */
interface LeadDate {
  token: DateToken;
  /** The date as written (`Jul 4`, `07-04`, `2026-07-04`, `now`). */
  raw: string;
  /** What follows the date, untrimmed. */
  rest: string;
}

/** A time of day the shared parser took after the date (`T14:30`, ` 9:05`). */
const TRAILING_TIME_RE = /[T ]\d{1,2}:\d{2}(?::\d{2})?$/;

/**
 * Reads the §2B date at the front of `text`. A calendar draws days, so the
 * date must be a whole day (not `2026` or `2026-07`), and a time after it
 * stays in the text, as before (`03-10 10:00 Standup` names `10:00 Standup`).
 * The date must end at a space or the end of the line.
 */
function leadDate(text: string, dateOrder: DateOrder): LeadDate | null {
  const res = parseDateToken(text, { dateOrder });
  if (!res) return null;
  const { token } = res;
  let len = res.consumed;
  if (token.hasTime && !token.isNow) {
    const time = TRAILING_TIME_RE.exec(text.slice(0, len));
    if (time) len -= time[0].length;
  }
  if (token.grain !== 3 || token.sign < 0) return null;
  if (len < text.length && !/\s/.test(text[len]!)) return null;
  return { token, raw: text.slice(0, len), rest: text.slice(len) };
}

/** `->` between two dates of a range, with the spaces around it. */
const RANGE_ARROW_RE = /^\s*->\s*/;

/** Today as a day number, from the pinnable clock: what `now` means (§2B). */
function todayDay(): DayNumber {
  const d = new Date(currentMs());
  return dayNumber(d.getFullYear(), d.getMonth() + 1, d.getDate())!;
}

/** True when `a` and `b` differ by one insert, delete, change, or swap of
 *  two neighbouring letters. */
function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length)
    return (
      a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] &&
        a[i + 1] === b[i] &&
        a.slice(i + 2) === b.slice(i + 2))
    );
  return a.length > b.length
    ? a.slice(i + 1) === b.slice(i)
    : a.slice(i) === b.slice(i + 1);
}

/** The implied group's pill: the unit's plural, capitalised when it is a
 *  word (`Commits`); a symbol stays as written (`km`). */
function impliedName(unit: string | undefined): string {
  if (!unit) return 'Value';
  const plural = pluralUnit(unit, 2);
  return /[aeiouy]/i.test(unit) && /^[a-z]/i.test(unit)
    ? plural.charAt(0).toUpperCase() + plural.slice(1)
    : plural;
}

/** English plural of a singular unit word; a symbol (`km`) stays as written. */
export function pluralUnit(unit: string, n: number): string {
  if (n === 1 || !/^[a-z]+$/i.test(unit) || !/[aeiouy]/i.test(unit))
    return unit;
  if (/(s|x|z|ch|sh)$/i.test(unit)) return `${unit}es`;
  if (/[b-df-hj-np-tv-z]y$/i.test(unit)) return `${unit.slice(0, -1)}ies`;
  return `${unit}s`;
}

export function parseCalendar(content: string): ParsedCalendar {
  return withPaletteLifted(content, (lifted) => parseCalendarRaw(lifted));
}

function parseCalendarRaw(content: string): ParsedCalendar {
  const options: Record<string, string> = {};
  const result: Writable<ParsedCalendar> & {
    diagnostics: DgmoError[];
  } = {
    type: 'calendar',
    start: 0,
    end: 0,
    weekStart: 0,
    layout: 'weeks',
    horizontal: false,
    emptyLabel: DEFAULT_EMPTY_LABEL,
    fillMode: 'tint',
    numberGroups: [],
    tagGroups: [],
    groups: [],
    days: [],
    events: [],
    nowMarker: null,
    options,
    diagnostics: [],
    error: null,
  };
  const diagnostics = result.diagnostics;
  const fail = makeFail(result);

  const report = (
    spec: DiagnosticSpec,
    line: number,
    params: DiagnosticParams = {}
  ): void => {
    const diag = emit(spec, line, params);
    diagnostics.push(diag);
    if (diag.severity === 'error') result.error ??= formatDgmoError(diag);
  };

  const pushUnrecognized = (line: number, text: string): void => {
    const diag = unrecognizedLine(line, text, {
      expected:
        'Expected a date (2026-03-10, Mar 10, 3/10 or 03-10; a day number under a YYYY-MM header) or a known option.',
      keywords: OPTION_WORDS,
    });
    diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  if (!content?.trim()) return fail(0, 'No content provided');

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, diagnostics);

  let firstLineSeen = false;
  let range: { text: string; lineNumber: number } | null = null;
  let dateOrder: DateOrder = 'mdy';
  let layoutLine = 0;
  let activeTagLine = 0;
  let headerUnit: string | undefined;
  let headerMax: number | undefined;
  const monthHeaders: MonthHeader[] = [];
  const entries: RawEntry[] = [];
  const tagGroups: Writable<TagGroup>[] = [];
  const numberGroups: Writable<CalendarNumberGroup>[] = [];
  const order: CalendarGroupRef[] = [];

  let currentTagGroup: Writable<TagGroup> | null = null;
  let currentHeat: Writable<CalendarNumberGroup> | null = null;
  let currentMonth: MonthHeader | null = null;
  let currentEntry: RawEntry | null = null;

  const addTagValue = (text: string, lineNumber: number): void => {
    const group = currentTagGroup!;
    // `default` means nothing here: a blank day is "Not logged" (§41.5).
    const { text: clean } = stripDefaultModifier(text);
    const { label: colorless, color } = extractColor(
      clean,
      undefined,
      diagnostics,
      lineNumber
    );
    const label = peelUndrawnTreatments(
      colorless,
      'calendar',
      diagnostics,
      lineNumber
    );
    group.entries.push({
      value: label,
      color: color ?? AUTO_TAG_COLOR_SENTINEL,
      ...(color !== undefined && {
        authoredColor: clean.trim().split(/\s+/).pop()!,
      }),
      lineNumber,
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    const indent = measureIndent(line);

    if (!firstLineSeen) {
      firstLineSeen = true;
      const firstLine = parseFirstLine(trimmed);
      if (firstLine) {
        if (firstLine.chartType !== 'calendar') {
          let msg = `Expected chart type "calendar", got "${firstLine.chartType}"`;
          const hint = suggest(firstLine.chartType, ['calendar']);
          if (hint) msg += `. ${hint}`;
          return fail(lineNumber, msg);
        }
        if (firstLine.title) {
          result.title = firstLine.title;
          result.titleLineNumber = lineNumber;
        }
        continue;
      }
    }

    // ── Indented lines: group bodies, notes, month-block entries ──
    if (indent > 0) {
      if (currentTagGroup) {
        addTagValue(trimmed, lineNumber);
        continue;
      }
      if (currentHeat) {
        const [word, ...restParts] = trimmed.split(/\s+/);
        const rest = restParts.join(' ');
        const key = word!;
        if (key === 'unit' && rest) currentHeat.unit = rest;
        else if (key === 'max' && NUMBER_RE.test(rest) && Number(rest) > 0)
          currentHeat.max = Number(rest);
        else
          report(CALENDAR_DX.BAD_OPTION, lineNumber, {
            option: key === 'max' || key === 'unit' ? key : 'heat',
            value: rest || trimmed,
          });
        continue;
      }
      if (currentEntry && indent > currentEntry.indent) {
        currentEntry.children.push({ text: trimmed, lineNumber });
        continue;
      }
      if (currentMonth) {
        currentEntry = {
          text: trimmed,
          month: currentMonth,
          indent,
          lineNumber,
          children: [],
        };
        entries.push(currentEntry);
        continue;
      }
      pushUnrecognized(lineNumber, trimmed);
      continue;
    }

    currentTagGroup = null;
    currentHeat = null;
    currentEntry = null;
    currentMonth = null;

    const tagHeading = matchTagBlockHeading(trimmed);
    if (tagHeading) {
      currentTagGroup = {
        name: tagHeading.name,
        ...(tagHeading.alias !== undefined && { alias: tagHeading.alias }),
        entries: [],
        lineNumber,
      };
      tagGroups.push(currentTagGroup);
      order.push({
        kind: 'tag',
        key: tagAttrKey(tagHeading.name),
        name: tagHeading.name,
      });
      for (const v of tagHeading.inlineValues ?? []) addTagValue(v, lineNumber);
      continue;
    }

    if (parseChartFrameLine(result, line, lineNumber, diagnostics)) continue;

    const words = trimmed.split(/\s+/);
    const word = words[0]!;
    const keyword = word;
    const rest = trimmed.slice(word.length).trim();

    const header = MONTH_HEADER_RE.exec(trimmed);
    if (header) {
      const month = +header[2]!;
      if (month < 1 || month > 12) {
        report(CALENDAR_DX.BAD_DATE, lineNumber, { date: trimmed });
        continue;
      }
      currentMonth = { year: +header[1]!, month, lineNumber };
      monthHeaders.push(currentMonth);
      continue;
    }

    if (BOOLEAN_OPTIONS.has(keyword) && !rest) {
      options[keyword] = 'on';
      continue;
    }
    const fill = rest ? null : fillModeFromToken(keyword);
    if (fill) {
      result.fillMode = fill;
      continue;
    }
    if (VALUE_OPTIONS.has(keyword) && rest) {
      options[keyword] = rest;
      continue;
    }
    if (keyword === 'heat') {
      if (!rest) {
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'heat',
          value: rest,
        });
        continue;
      }
      const ramp = peelRampColors(rest);
      // `as <alias>` at the end of a `heat` name (§1.5).
      const { head: name, alias } = peelAsAlias(ramp.label);
      currentHeat = {
        name,
        key: tagAttrKey(name),
        ...(alias !== undefined && { alias }),
        ...(ramp.low !== undefined && { low: ramp.low }),
        ...(ramp.high !== undefined && { high: ramp.high }),
        implied: false,
        lineNumber,
      };
      numberGroups.push(currentHeat);
      order.push({ kind: 'number', key: currentHeat.key, name });
      continue;
    }
    if (keyword === 'year') {
      if (/^\d{4}$/.test(rest)) result.year = +rest;
      else
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'year',
          value: rest,
        });
      continue;
    }
    if (keyword === 'unit') {
      if (rest) headerUnit = rest;
      else
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'unit',
          value: rest,
        });
      continue;
    }
    // Number format (§16.1.4, #3495): `format …` and `locale …`. `unit` is
    // the calendar's own above: a singular noun that takes a plural.
    if (
      (keyword === 'format' || keyword === 'locale') &&
      parseNumberFormatLine(trimmed, lineNumber, result, diagnostics)
    )
      continue;
    if (keyword === 'max') {
      const n = NUMBER_RE.test(rest) ? Number(rest) : NaN;
      if (n > 0) headerMax = n;
      else
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'max',
          value: rest,
        });
      continue;
    }
    if (keyword === 'week-start') {
      const v = rest.toLowerCase();
      if (v === 'monday') result.weekStart = 1;
      else if (v === 'sunday') result.weekStart = 0;
      else
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'week-start',
          value: rest,
        });
      continue;
    }
    if (keyword === 'from') {
      // Read after the loop, once `year` and `date-order` are known.
      range = { text: rest, lineNumber };
      continue;
    }
    if (keyword === 'date-order') {
      const v = rest.toLowerCase();
      if (v === 'mdy' || v === 'dmy') dateOrder = v;
      else
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'date-order',
          value: rest,
        });
      continue;
    }
    if (keyword === 'layout') {
      const v = rest.toLowerCase() as CalendarLayout;
      if (LAYOUTS.includes(v)) {
        result.layout = v;
        layoutLine = lineNumber;
      } else report(CALENDAR_DX.BAD_LAYOUT, lineNumber, { value: rest });
      continue;
    }
    if (keyword === 'months-per-row') {
      const n = /^\d+$/.test(rest) ? Number(rest) : NaN;
      if (n >= 1 && n <= 6) result.monthsPerRow = n;
      else report(CALENDAR_DX.MONTHS_PER_ROW, lineNumber, { value: rest });
      continue;
    }
    if (keyword === 'empty') {
      if (rest) result.emptyLabel = rest;
      else
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'empty',
          value: rest,
        });
      continue;
    }
    if (keyword === 'now-marker') {
      result.nowMarker =
        parseNowMarker(rest, lineNumber, diagnostics, {
          year: result.year ?? null,
        }) ?? result.nowMarker;
      continue;
    }
    if (keyword === 'active-tag') {
      if (rest) {
        options['active-tag'] = rest;
        activeTagLine = lineNumber;
      } else
        report(CALENDAR_DX.BAD_OPTION, lineNumber, {
          option: 'active-tag',
          value: rest,
        });
      continue;
    }

    // Whether it is a date does not hang on `date-order`, which may come later.
    if (!leadDate(trimmed, 'mdy')) {
      pushUnrecognized(lineNumber, trimmed);
      continue;
    }
    currentEntry = {
      text: trimmed,
      month: null,
      indent: 0,
      lineNumber,
      children: [],
    };
    entries.push(currentEntry);
  }

  // ── Groups ─────────────────────────────────────────────────
  finalizeAutoTagColors(tagGroups);
  // The header `unit` and `max` name the implied group; with exactly one
  // `heat` group and none of its own, they fall to it.
  if (numberGroups.length === 1) {
    const only = numberGroups[0]!;
    if (only.unit === undefined && headerUnit !== undefined)
      only.unit = headerUnit;
    if (only.max === undefined && headerMax !== undefined) only.max = headerMax;
  }
  const declaredNumberGroups = numberGroups.length;
  const declaredGroups = declaredNumberGroups + tagGroups.length;

  // Metadata keys: every group's alias AND its canonical name (§1.4).
  const metaAliasMap = new Map<string, string>();
  const keyKind = new Map<string, 'number' | 'tag'>();
  for (const g of tagGroups) {
    const key = tagAttrKey(g.name);
    if (g.alias) metaAliasMap.set(normalizeName(g.alias), key);
    metaAliasMap.set(normalizeName(g.name), key);
    keyKind.set(key, 'tag');
  }
  for (const g of numberGroups) {
    if (g.alias) metaAliasMap.set(normalizeName(g.alias), g.key);
    metaAliasMap.set(normalizeName(g.name), g.key);
    keyKind.set(g.key, 'number');
  }
  const registry: ReservedKeyRegistry = withTagAliases(
    { keys: new Set<string>(), tagAliases: new Set<string>() },
    new Set(metaAliasMap.keys())
  );
  const tagValueOf = (groupKey: string, raw: string): string | undefined => {
    const g = tagGroups.find((t) => tagAttrKey(t.name) === groupKey);
    return g?.entries.find((e) => e.value.toLowerCase() === raw.toLowerCase())
      ?.value;
  };
  const onlyTagGroup =
    declaredGroups === 1 && tagGroups.length === 1 ? tagGroups[0]! : null;

  let impliedGroup: Writable<CalendarNumberGroup> | null = null;
  const impliedKey = (): string => {
    if (!impliedGroup) {
      impliedGroup = {
        name: impliedName(headerUnit),
        key: IMPLIED_GROUP_KEY,
        ...(headerUnit !== undefined && { unit: headerUnit }),
        ...(headerMax !== undefined && { max: headerMax }),
        implied: true,
        lineNumber: 0,
      };
      numberGroups.unshift(impliedGroup);
      order.unshift({
        kind: 'number',
        key: IMPLIED_GROUP_KEY,
        name: impliedGroup.name,
      });
      keyKind.set(IMPLIED_GROUP_KEY, 'number');
    }
    return IMPLIED_GROUP_KEY;
  };

  // ── The span, before any `MM-DD` is read ───────────────────
  let start: DayNumber | null = null;
  let end: DayNumber | null = null;
  if (result.year !== undefined) {
    start = dayNumber(result.year, 1, 1);
    end = dayNumber(result.year, 12, 31);
  }
  /** A date with a known year, or the `year` line's year. */
  const readSpanDate = (token: DateToken): DateRead => {
    if (token.isNow) return { kind: 'ok', day: todayDay() };
    if (token.invalidDate) return { kind: 'bad-date' };
    const year = token.year ?? result.year;
    if (year === undefined) return { kind: 'no-year' };
    const day = dayNumber(year, token.month, token.day);
    return day === null ? { kind: 'bad-date' } : { kind: 'ok', day };
  };
  /** `from <date>` or `from <date> -> <date>`, the whole line. */
  const splitSpan = (text: string): LeadDate[] | null => {
    const a = leadDate(text, dateOrder);
    if (!a) return null;
    if (!a.rest.trim()) return [a];
    const arrow = RANGE_ARROW_RE.exec(a.rest);
    if (!arrow) return null;
    const b = leadDate(a.rest.slice(arrow[0].length), dateOrder);
    if (!b || b.rest.trim()) return null;
    return [a, b];
  };
  if (range) {
    const dates = splitSpan(range.text);
    const reads = (dates ?? []).map((d) => readSpanDate(d.token));
    let ok = dates !== null;
    if (!dates)
      report(CALENDAR_DX.BAD_OPTION, range.lineNumber, {
        option: 'from',
        value: range.text,
      });
    reads.forEach((read, k) => {
      if (read.kind === 'ok') return;
      ok = false;
      const date = dates![k]!.raw;
      if (read.kind === 'no-year')
        report(CALENDAR_DX.SHORT_DATE_NO_YEAR, range.lineNumber, { date });
      else report(CALENDAR_DX.BAD_DATE, range.lineNumber, { date });
    });
    if (ok) {
      const from = (reads[0] as { day: DayNumber }).day;
      let to: DayNumber;
      if (reads[1]) to = (reads[1] as { day: DayNumber }).day;
      else {
        // `from` alone: one year from that day (a fiscal year).
        const p = parts(from);
        to = rollingDay(p.year + 1, p.month, p.date) - 1;
      }
      if (to < from) {
        report(CALENDAR_DX.BAD_RANGE, range.lineNumber, {
          from: dates![0]!.raw,
          to: dates![1]?.raw ?? '',
        });
      } else {
        start = from;
        end = to;
      }
    }
  }
  if (start === null && monthHeaders.length > 0) {
    for (const h of monthHeaders) {
      const first = dayNumber(h.year, h.month, 1)!;
      const last = dayNumber(h.year, h.month, daysInMonth(h.year, h.month))!;
      start = start === null ? first : Math.min(start, first);
      end = end === null ? last : Math.max(end, last);
    }
  }
  const spanStart = start;
  const spanEnd = end;

  /** `MM-DD` read in the span: the first year that puts it inside. */
  const readShort = (month: number, date: number): DateRead => {
    if (spanStart !== null && spanEnd !== null) {
      for (let y = parts(spanStart).year; y <= parts(spanEnd).year; y++) {
        const day = dayNumber(y, month, date);
        if (day !== null && day >= spanStart && day <= spanEnd)
          return { kind: 'ok', day };
      }
    }
    const year =
      result.year ?? (spanStart !== null ? parts(spanStart).year : undefined);
    if (year === undefined) return { kind: 'no-year' };
    const day = dayNumber(year, month, date);
    return day === null ? { kind: 'bad-date' } : { kind: 'ok', day };
  };

  /**
   * The date at the front of an entry's `text`: a day number under a month
   * header, else any §2B date. A date with no year takes the header's year,
   * or the year the span puts it in.
   */
  const readEntryDate = (
    text: string,
    month: MonthHeader | null,
    after: DayNumber | null
  ): { read: DateRead; raw: string; rest: string } => {
    const word = /^\S*/.exec(text)![0];
    if (month && DAY_RE.test(word)) {
      const rest = text.slice(word.length);
      const dd = +word;
      const max = daysInMonth(month.year, month.month);
      if (dd < 1 || dd > max)
        return { read: { kind: 'outside-month', max }, raw: word, rest };
      const day = dayNumber(month.year, month.month, dd)!;
      return { read: { kind: 'ok', day }, raw: word, rest };
    }
    const lead = leadDate(text, dateOrder);
    if (!lead) return { read: { kind: 'not-date' }, raw: word, rest: '' };
    const { token, raw, rest } = lead;
    const at = (read: DateRead) => ({ read, raw, rest });
    if (token.isNow) return at({ kind: 'ok', day: todayDay() });
    if (token.invalidDate) return at({ kind: 'bad-date' });
    if (token.year !== null) {
      const day = dayNumber(token.year, token.month, token.day);
      return at(day === null ? { kind: 'bad-date' } : { kind: 'ok', day });
    }
    if (month) {
      let day = dayNumber(month.year, token.month, token.day);
      if (day === null) return at({ kind: 'bad-date' });
      // `29 -> 01-02` under `2026-12` runs into the next year.
      if (after !== null && day < after) {
        const next = dayNumber(month.year + 1, token.month, token.day);
        if (next !== null) day = next;
      }
      return at({ kind: 'ok', day });
    }
    return at(readShort(token.month, token.day));
  };

  const dateFailed = (read: DateRead, token: string, entry: RawEntry): void => {
    if (read.kind === 'no-year')
      report(CALENDAR_DX.SHORT_DATE_NO_YEAR, entry.lineNumber, { date: token });
    else if (read.kind === 'bad-date')
      report(CALENDAR_DX.BAD_DATE, entry.lineNumber, { date: token });
    else if (read.kind === 'outside-month')
      report(CALENDAR_DX.DAY_OUTSIDE_MONTH, entry.lineNumber, {
        day: token,
        month: entry.month
          ? `${entry.month.year}-${String(entry.month.month).padStart(2, '0')}`
          : '',
        max: read.max,
      });
    else report(CALENDAR_DX.BAD_ENTRY, entry.lineNumber, { line: entry.text });
  };

  // ── Entries ────────────────────────────────────────────────
  interface Mark {
    first: DayNumber;
    last: DayNumber;
    numbers: Record<string, number>;
    tags: Record<string, string>;
    lineNumber: number;
  }
  const marks: Mark[] = [];
  const rawEvents: Writable<CalendarEvent>[] = [];

  /** Reads `alias: value, …` into number and tag marks; reports bad values. */
  const readMeta = (
    meta: Record<string, string>,
    lineNumber: number,
    into: { numbers: Record<string, number>; tags: Record<string, string> }
  ): void => {
    for (const [key, raw] of Object.entries(meta)) {
      const kind = keyKind.get(key);
      if (kind === 'number') {
        const num = markNumber(raw);
        if (num !== null) into.numbers[key] = (into.numbers[key] ?? 0) + num;
        else report(CALENDAR_DX.BAD_VALUE, lineNumber, { value: raw });
      } else if (kind === 'tag') {
        const value = tagValueOf(key, raw);
        if (value !== undefined) into.tags[key] = value;
        else {
          const g = tagGroups.find((t) => tagAttrKey(t.name) === key)!;
          const hint = suggest(
            raw,
            g.entries.map((e) => e.value)
          );
          report(CALENDAR_DX.UNKNOWN_TAG, lineNumber, {
            tag: raw,
            ...(hint && { hint }),
          });
        }
      }
    }
  };

  /** Splits `text` into the name in front and its `alias: value` metadata. */
  const splitLine = (
    text: string,
    lineNumber: number
  ): { name: string; meta: Record<string, string> } => {
    const cut = cutUnionMetadata(text, registry);
    if (cut < 0) return { name: text.trim(), meta: {} };
    return {
      name: text.slice(0, cut).trim(),
      meta: parseMetadataRegion(
        text.slice(cut),
        metaAliasMap,
        diagnostics,
        lineNumber,
        new Set([...registry.keys, ...registry.tagAliases])
      ),
    };
  };

  for (const entry of entries) {
    const { lineNumber } = entry;
    const start = readEntryDate(entry.text, entry.month, null);
    if (start.read.kind !== 'ok') {
      dateFailed(start.read, start.raw, entry);
      continue;
    }
    const first = start.read.day;
    let last = first;
    let rest = start.rest;
    const arrow = RANGE_ARROW_RE.exec(rest);
    if (arrow) {
      const end = readEntryDate(
        rest.slice(arrow[0].length),
        entry.month,
        first
      );
      if (end.read.kind !== 'ok') {
        dateFailed(end.read, end.raw, entry);
        continue;
      }
      if (end.read.day < first) {
        report(CALENDAR_DX.END_BEFORE_START, lineNumber, {
          from: start.raw,
          to: end.raw,
        });
        continue;
      }
      last = end.read.day;
      rest = end.rest;
    } else {
      // `07-04 to 07-09 Trip` would be an event named `to 07-09 Trip`.
      const word = rangeWordNearMiss(rest, dateOrder);
      if (word) report(DATE_RANGE_WORD_DX, lineNumber, { word });
    }
    rest = rest.trim();
    const { name, meta } = splitLine(rest, lineNumber);

    // Indented `alias: value` lines stay metadata; other lines are notes.
    const notes: { text: string; lineNumber: number }[] = [];
    const childMeta: { meta: Record<string, string>; lineNumber: number }[] =
      [];
    for (const child of entry.children) {
      const split = splitLine(child.text, child.lineNumber);
      if (!split.name && Object.keys(split.meta).length > 0)
        childMeta.push({ meta: split.meta, lineNumber: child.lineNumber });
      else notes.push(child);
    }
    const hasMeta = Object.keys(meta).length > 0 || childMeta.length > 0;

    // ── Marks: metadata only, or the bare shorthand ──
    let mark: Mark | null = null;
    if (!name) {
      if (!hasMeta) {
        report(CALENDAR_DX.BAD_ENTRY, lineNumber, { line: entry.text });
        continue;
      }
      mark = { first, last, numbers: {}, tags: {}, lineNumber };
    } else if (!hasMeta) {
      const asTag = onlyTagGroup
        ? tagValueOf(tagAttrKey(onlyTagGroup.name), name)
        : undefined;
      if (asTag !== undefined) {
        mark = { first, last, numbers: {}, tags: {}, lineNumber };
        mark.tags[tagAttrKey(onlyTagGroup!.name)] = asTag;
      } else if (markNumber(name) !== null) {
        if (declaredNumberGroups >= 2) {
          report(CALENDAR_DX.AMBIGUOUS_NUMBER, lineNumber, {
            value: name,
            groups: numberGroups
              .filter((g) => !g.implied)
              .map((g) => g.alias ?? g.name)
              .join(', '),
          });
          continue;
        }
        const key =
          declaredNumberGroups === 1
            ? numberGroups.find((g) => !g.implied)!.key
            : impliedKey();
        mark = {
          first,
          last,
          numbers: { [key]: markNumber(name)! },
          tags: {},
          lineNumber,
        };
      } else if (NUMERIC_LOOKING_RE.test(name) && !/\s/.test(name)) {
        report(CALENDAR_DX.BAD_VALUE, lineNumber, { value: name });
        continue;
      }
    }
    if (mark) {
      readMeta(meta, lineNumber, mark);
      for (const c of childMeta) readMeta(c.meta, c.lineNumber, mark);
      for (const n of notes)
        report(CALENDAR_DX.BAD_ENTRY, n.lineNumber, { line: n.text });
      marks.push(mark);
      continue;
    }

    // ── An event: a name, then optional tags ──
    if (markNumber(name) !== null && hasMeta) {
      report(CALENDAR_DX.NUMBER_ON_EVENT, lineNumber, { value: name });
      continue;
    }
    const sink = { numbers: {} as Record<string, number>, tags: {} };
    const allMeta = [{ meta, lineNumber }, ...childMeta];
    for (const m of allMeta) {
      for (const key of Object.keys(m.meta))
        if (keyKind.get(key) === 'number') {
          report(CALENDAR_DX.NUMBER_ON_EVENT, m.lineNumber, {
            value: `${key}: ${m.meta[key]!}`,
          });
          delete m.meta[key];
        }
      readMeta(m.meta, m.lineNumber, sink);
    }
    if (onlyTagGroup && !/\s/.test(name)) {
      const near = onlyTagGroup.entries.find((e) =>
        oneEditApart(name.toLowerCase(), e.value.toLowerCase())
      );
      if (near)
        report(CALENDAR_DX.NAME_LIKE_TAG, lineNumber, {
          name,
          tag: near.value,
        });
    }
    rawEvents.push({
      name,
      start: first,
      end: last,
      tags: sink.tags,
      notes: notes.map((n) => n.text),
      lineNumber,
    });
  }

  // ── The span from the dates given, when nothing else set it ──
  // Read from each mark's ends, never its days: a mark's range is clamped
  // to the span BEFORE it is merged day by day (#3664), so a range of
  // millennia costs one diagnostic, not one CalendarDay per day.
  if (start === null || end === null) {
    const all = [
      ...marks.flatMap((m) => [m.first, m.last]),
      ...rawEvents.flatMap((e) => [e.start, e.end]),
    ];
    if (all.length === 0) {
      if (result.error === null) report(CALENDAR_DX.NO_ENTRIES, 1);
      return result;
    }
    start = Math.min(...all);
    end = Math.max(...all);
  }

  // A span past the cap is clamped: the chart draws one cell per day.
  const cappedEnd =
    rollingDay(
      parts(start).year + CALENDAR_MAX_SPAN_YEARS,
      parts(start).month,
      parts(start).date
    ) - 1;
  if (end > cappedEnd) {
    report(CALENDAR_DX.SPAN_TOO_LONG, range?.lineNumber ?? 1, {
      from: dayToIso(start),
      to: dayToIso(end),
      years: CALENDAR_MAX_SPAN_YEARS,
    });
    end = cappedEnd;
  }

  // ── Merge marks by day, inside the span only ───────────────
  const keepFrom: DayNumber = start;
  const keepTo: DayNumber = end;
  const isoRange = (a: DayNumber, b: DayNumber) =>
    a === b ? dayToIso(a) : `${dayToIso(a)} -> ${dayToIso(b)}`;
  const byDay = new Map<DayNumber, Writable<CalendarDay>>();
  for (const m of marks) {
    const lo = Math.max(m.first, keepFrom);
    const hi = Math.min(m.last, keepTo);
    if (lo > hi) {
      report(CALENDAR_DX.OUTSIDE_SPAN, m.lineNumber, {
        date: isoRange(m.first, m.last),
      });
      continue;
    }
    if (m.first < lo || m.last > hi) {
      // One diagnostic for the mark, naming the days it loses.
      const lost = [
        ...(m.first < lo ? [isoRange(m.first, lo - 1)] : []),
        ...(m.last > hi ? [isoRange(hi + 1, m.last)] : []),
      ];
      report(CALENDAR_DX.OUTSIDE_SPAN, m.lineNumber, {
        date: lost.join(' and '),
      });
    }
    for (let day = lo; day <= hi; day++) {
      let d = byDay.get(day);
      if (!d) {
        d = {
          day,
          date: dayToIso(day),
          numbers: {},
          tags: {},
          lineNumber: m.lineNumber,
        };
        byDay.set(day, d);
      }
      const numbers = d.numbers as Record<string, number>;
      const tags = d.tags as Record<string, string>;
      for (const [k, v] of Object.entries(m.numbers))
        numbers[k] = (numbers[k] ?? 0) + v;
      for (const [k, v] of Object.entries(m.tags)) {
        if (ownValue(tags, k) !== undefined)
          report(CALENDAR_DX.DUPLICATE_TAG_DAY, m.lineNumber, {
            date: dayToIso(day),
          });
        tags[k] = v;
      }
    }
  }

  const days: CalendarDay[] = [];
  for (const d of [...byDay.values()].sort((a, b) => a.day - b.day)) {
    // Safety net: the merge above only ever writes days inside the span.
    if (d.day < start || d.day > end) {
      report(CALENDAR_DX.OUTSIDE_SPAN, d.lineNumber, { date: d.date });
      continue;
    }
    days.push(d);
  }
  const events: CalendarEvent[] = [];
  for (const e of rawEvents) {
    if (e.end < start || e.start > end) {
      report(CALENDAR_DX.OUTSIDE_SPAN, e.lineNumber, {
        date: dayToIso(e.start),
      });
      continue;
    }
    events.push({
      ...e,
      start: Math.max(e.start, start),
      end: Math.min(e.end, end),
    });
  }

  // ── Layout default: a wall calendar when anything is an event ──
  if (!layoutLine) result.layout = rawEvents.length > 0 ? 'month' : 'weeks';
  result.horizontal = options['orientation-horizontal'] === 'on';

  // ── `active-tag` names a group of either kind, or its alias ──
  const activeWarning = activeTagNoMatchMessage(
    options['active-tag'],
    tagGroups,
    [
      ...numberGroups.map((g) => g.name),
      ...[...tagGroups, ...numberGroups].flatMap((g) =>
        g.alias ? [g.alias] : []
      ),
    ],
    'number group'
  );
  if (activeWarning)
    diagnostics.push(
      makeDgmoError(
        activeTagLine || 1,
        activeWarning,
        'warning',
        'W_ACTIVE_TAG_NO_MATCH'
      )
    );

  result.start = start;
  result.end = end;
  result.days = days;
  result.events = events;
  result.tagGroups = tagGroups;
  result.numberGroups = numberGroups;
  result.groups = order;
  return result;
}

/** The legend's open group: `override` (the app's switcher) first, then
 *  `active-tag`, then the first declared. `null` = no colour. */
export function resolveCalendarActiveGroup(
  parsed: Pick<
    ParsedCalendar,
    'groups' | 'options' | 'tagGroups' | 'numberGroups'
  >,
  override?: string | null
): CalendarGroupRef | null {
  const pick = override !== undefined ? override : parsed.options['active-tag'];
  if (pick === null || pick === '') return null;
  if (pick === undefined) return parsed.groups[0] ?? null;
  const lower = pick.toLowerCase();
  if (lower === 'none') return null;
  const aliasOf = new Map<string, string>();
  for (const g of [...parsed.tagGroups, ...parsed.numberGroups])
    if (g.alias) aliasOf.set(tagAttrKey(g.name), g.alias.toLowerCase());
  return (
    parsed.groups.find(
      (g) =>
        g.name.toLowerCase() === lower ||
        g.key === lower ||
        aliasOf.get(g.key) === lower
    ) ??
    parsed.groups[0] ??
    null
  );
}
