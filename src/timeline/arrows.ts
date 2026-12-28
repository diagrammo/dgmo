// Timeline events placed event after event with gantt's dependency arrow
// (#3278). The timeline parser collects the arrow lines and the undated root
// lines they hang from; this module hands them to gantt's own parser and
// scheduler (nothing is forked) and reads each task back as a timeline event.
//
//   timeline Launch plan
//   Kickoff 1w
//     -> Build 4w
//       -> Launch 0d
//
// Line numbers are kept: the gantt source has one line per timeline line, blank
// where a line is not gantt's, so a gantt diagnostic names the right line.

import { parseGantt } from '../gantt/parser';
import { calculateSchedule } from '../gantt/calculator';
import { pickRelativeUnit, type RelativeUnit } from '../gantt/relative-axis';
import { measureIndent } from '../utils/parsing';
import type { DgmoError } from '../diagnostics';
import { makeDgmoError } from '../diagnostics';
import type { TimelineEvent } from './types';

const DURATION = '\\d+(?:\\.\\d+)?(?:min|bd|sprint|d|w|m|q|y|h|s)';
// `->`, a lag `-3w->` or a lead `--2w->`: the forms gantt reads (§13.9). A
// labelled `-text->` is left out, since a BCE year also starts with `-`.
const ARROW_LINE_RE = new RegExp(`^(?:-{1,2}${DURATION})?->\\s*\\S`);
const DATED_ROOT_DURATION_RE =
  /\bduration:\s*(\d+(?:\.\d+)?)(min|bd|d|w|m|q|y|h)\b/i;
const MS_PER_DAY = 86_400_000;

// A seconds or sprint duration: a lag `-5s->` / lead `--2sprint->`, or the
// duration token that ends a line (before any `key: value`).
const LAG_UNIT_RE = /^(\s*)(-{1,2})(\d+(?:\.\d+)?)(s|sprint)->/;
const TAIL_UNIT_RE =
  /(\s)(\d+(?:\.\d+)?)(s|sprint)(\??)(?=(?:\s+[\w-]+:\s.*)?$)/;

/**
 * Seconds and sprints on an arrow line (§2B.7, #3493). Gantt schedules an
 * arrow line, from minutes up and with no seconds, and a timeline has no
 * sprints, so the token has no effect: a lag drops, a length reads `0d`.
 */
function timelineUnits(rawLine: string): { line: string; warning?: string } {
  const why = (amount: string, unit: string): string =>
    unit === 's'
      ? `'${amount}s' is seconds, which an arrow line does not schedule: it counts from minutes up. Write '1min' or more, or give a dated event \`duration: ${amount}s\`.`
      : `'${amount}sprint': a timeline has no sprints (they are gantt and pert units). Write the length in weeks, like '${parseFloat(amount) * 2}w'.`;
  const lag = LAG_UNIT_RE.exec(rawLine);
  if (lag) {
    return {
      line: rawLine.replace(LAG_UNIT_RE, `$1->`),
      warning: why(lag[3]!, lag[4]!),
    };
  }
  const tail = TAIL_UNIT_RE.exec(rawLine);
  if (tail) {
    return {
      line: rawLine.replace(
        TAIL_UNIT_RE,
        (_m, sp: string, _a, _u, q: string) => `${sp}0d${q}`
      ),
      warning: why(tail[2]!, tail[3]!),
    };
  }
  return { line: rawLine };
}

/** True for an indented line that is a gantt dependency arrow. */
export function isArrowLine(rawLine: string): boolean {
  return measureIndent(rawLine) > 0 && ARROW_LINE_RE.test(rawLine.trim());
}

/** True when any line of the source is an arrow: the chart then reads arrows. */
export function sourceUsesArrows(lines: readonly string[]): boolean {
  return lines.some(isArrowLine);
}

/**
 * Line indexes that have an arrow line directly beneath them: the parents a
 * dated event must be to start a chain.
 */
export function arrowParents(lines: readonly string[]): Set<number> {
  const parents = new Set<number>();
  const open: { indent: number; index: number }[] = [];
  lines.forEach((raw, index) => {
    const text = raw.trim();
    if (!text || text.startsWith('//')) return;
    const indent = measureIndent(raw);
    while (open.length > 0 && open[open.length - 1]!.indent >= indent) {
      open.pop();
    }
    if (isArrowLine(raw) && open.length > 0) {
      parents.add(open[open.length - 1]!.index);
    }
    open.push({ indent, index });
  });
  return parents;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** The timeline's internal date string for a local date (a time when it has one). */
export function dateToInternal(d: Date): string {
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return d.getHours() || d.getMinutes()
    ? `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    : day;
}

/** `YYYY`, `YYYY-MM` or `YYYY-MM-DD HH:MM` as the `YYYY-MM-DD` gantt's start-date takes. */
function toDay(internal: string): string {
  const [day = ''] = internal.split(' ');
  const [y = '', m = '01', d = '01'] = day.split('-');
  return `${y}-${m}-${d}`;
}

interface Placed {
  group: string | null;
  meta: Record<string, string>;
}

/** What the parser gathers while it reads the chart, then lowers once. */
export class ArrowChart {
  /** One gantt line per timeline line; '' where the line is not gantt's. */
  readonly ganttLines: string[];
  /** Lines the timeline parser already reads, so gantt's word on them is a repeat. */
  private readonly copied = new Set<number>();
  private readonly placed = new Map<number, Placed>();
  /** Line number → the date of a dated event that starts a chain. */
  private readonly datedRoots = new Map<number, string>();

  /** Each line's indent; null for a blank or comment line. */
  private readonly indents: (number | null)[];

  constructor(lines: readonly string[]) {
    this.ganttLines = lines.map(() => '');
    this.indents = lines.map((raw) => {
      const text = raw.trim();
      return !text || text.startsWith('//') ? null : measureIndent(raw);
    });
  }

  /** A gantt header takes the place of the `timeline` declaration line. */
  declare(index: number): void {
    this.ganttLines[index] = 'gantt';
  }

  /** A `[Lane]` header: gantt groups its tasks the same way. */
  group(index: number, name: string): void {
    this.ganttLines[index] = `[${name}]`;
  }

  /** Tag blocks: written the same in gantt, so they are copied through. */
  copy(index: number, rawLine: string): void {
    this.ganttLines[index] = rawLine;
    this.copied.add(index + 1);
  }

  /** Warnings on a timeline's own units that gantt would misread. */
  private readonly unitWarnings: DgmoError[] = [];

  /** An arrow line, or an undated root line, read as a gantt task. */
  task(
    index: number,
    rawLine: string,
    group: string | null,
    meta: Record<string, string>
  ): void {
    const { line, warning } = timelineUnits(rawLine);
    if (warning) {
      this.unitWarnings.push(makeDgmoError(index + 1, warning, 'warning'));
    }
    this.ganttLines[index] = line;
    this.placed.set(index + 1, { group, meta });
  }

  /**
   * A dated event that starts a chain. The event stays as parsed; gantt gets a
   * task pinned at its date so the arrows below it have a place to start.
   */
  datedRoot(
    index: number,
    rawLine: string,
    event: TimelineEvent,
    // `Name as <alias>`: gantt binds the alias so an arrow can name it.
    label: string = event.label
  ): void {
    const duration = DATED_ROOT_DURATION_RE.exec(rawLine);
    const length = duration
      ? `${duration[1]}${duration[2]!.toLowerCase()}`
      : '0d';
    const indent = ' '.repeat(measureIndent(rawLine));
    this.ganttLines[index] =
      `${indent}${label} start: ${toDay(event.date)}, duration: ${length}`;
    this.datedRoots.set(index + 1, event.date);
  }

  /**
   * A dated event the chart dropped (#3275): it no longer starts a chain, so
   * its line and the arrow lines nested under it leave gantt's source. Returns
   * the line numbers of those arrow lines, each dropped with it.
   */
  forget(index: number): number[] {
    if (!this.datedRoots.delete(index + 1)) return [];
    this.ganttLines[index] = '';
    const below: number[] = [];
    const depth = this.indents[index]!;
    for (let j = index + 1; j < this.ganttLines.length; j++) {
      if (this.indents[j] === null) continue;
      if (this.indents[j]! <= depth) break;
      this.ganttLines[j] = '';
      if (this.placed.delete(j + 1)) below.push(j + 1);
    }
    return below;
  }

  /** True when no dated event starts a chain: the chart counts Week 1… */
  get relative(): boolean {
    return this.datedRoots.size === 0;
  }

  /** Schedule the chain with gantt, and read the undated tasks back as events. */
  lower(): {
    events: TimelineEvent[];
    diagnostics: DgmoError[];
    unit: RelativeUnit | null;
  } {
    const lines = [...this.ganttLines];
    if (!this.relative) {
      const first = [...this.datedRoots.values()].map(toDay).sort()[0]!;
      lines.push(`start-date ${first}`);
    }
    const parsed = parseGantt(lines.join('\n'));
    const schedule = calculateSchedule(parsed);
    const events: TimelineEvent[] = [];
    for (const t of schedule.tasks) {
      if (this.datedRoots.has(t.task.lineNumber)) continue;
      const where = this.placed.get(t.task.lineNumber);
      if (!where) continue;
      const point =
        t.isMilestone || t.endDate.getTime() <= t.startDate.getTime();
      events.push({
        date: dateToInternal(t.startDate),
        endDate: point ? null : dateToInternal(t.endDate),
        label: t.task.label,
        group: where.group,
        metadata: { ...where.meta, ...t.task.metadata },
        lineNumber: t.task.lineNumber,
        ...(t.isUncertain ? { uncertain: true } : {}),
      });
    }
    const unit = this.relative
      ? pickRelativeUnit(
          (schedule.endDate.getTime() - schedule.startDate.getTime()) /
            MS_PER_DAY
        )
      : null;
    return {
      events,
      diagnostics: [
        ...this.unitWarnings,
        ...schedule.diagnostics.filter((d) => !this.copied.has(d.line)),
      ],
      unit,
    };
  }
}
