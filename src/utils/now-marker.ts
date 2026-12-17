// ============================================================
// now-marker — the you-are-here mark (§2B, diagrammo/diagrammo#2816)
// ============================================================
//
// `now-marker <value> [caption] [color]` on gantt, timeline, event-line and
// calendar. One parser, one resolver, one label format, one distance wording
// and one tab, so the mark behaves the same on all four:
//
// - The value is required: `now`, a date, a time (`14:30`, today's date), or
//   a date with a time. Bare `now-marker` is an error naming `now-marker now`.
// - The label is the resolved value at the chart's grain (`Dec 8`, `14:30`,
//   `Dec 8 14:30`), never the word "Today", so an export stays true later.
// - Red (`palette.destructive`) unless a trailing named colour replaces it.
// - Outside the chart's span it stands past the edge with a break and the
//   distance (`9 days`, `3 hours`); it is never silently dropped.
// - `now` is read when the chart is drawn, from `now()` (pinnable for
//   snapshots), never frozen at authoring time.

import type * as d3Selection from 'd3-selection';
import { isRecognizedColorName, resolveColor } from '../colors';
import type { DgmoError, DiagnosticSpec } from '../diagnostics';
import { emit } from '../diagnostics';
import { FONT_FAMILY } from '../fonts';
import type { PaletteColors } from '../palettes';
import {
  contrastText,
  mix,
  shapeFill,
  themeBaseBg,
} from '../palettes/color-utils';
import { parseDateToken, type DateOrder } from './date';
import { now as currentMs } from './now';

/** The directive word. */
export const NOW_MARKER_KEYWORD = 'now-marker';

/** `now-marker` with or without a value; group 1 is everything after it. */
export const NOW_MARKER_LINE_RE = /^now-marker(?:\s+(.*))?$/i;

/** What the value of a `now-marker` line names. */
export type NowMarkerValue =
  | { readonly kind: 'now' }
  | { readonly kind: 'time'; readonly hour: number; readonly minute: number }
  | {
      readonly kind: 'date';
      readonly year: number;
      readonly month: number;
      readonly day: number;
    }
  | {
      readonly kind: 'datetime';
      readonly year: number;
      readonly month: number;
      readonly day: number;
      readonly hour: number;
      readonly minute: number;
    };

/** A parsed `now-marker` line. */
export interface NowMarker {
  readonly value: NowMarkerValue;
  /** The value as written (`now`, `2026-12-08`, `14:30`). */
  readonly raw: string;
  /** Author caption, or null to caption the tab with the resolved value. */
  readonly caption: string | null;
  /** Named palette colour, or null for `palette.destructive`. */
  readonly color: string | null;
  readonly lineNumber: number;
}

export const NOW_MARKER_NO_VALUE_DX: DiagnosticSpec = {
  code: 'E_NOW_MARKER_NO_VALUE',
  severity: 'error',
  chartType: null,
  title: '`now-marker` needs a value',
  message:
    '`now-marker` needs a value. Write now-marker now to mark the present.',
  hint: 'Give it `now`, a date such as `2026-12-08`, or a time such as `14:30`.',
  example: 'gantt\nstart-date 2026-12-01\nnow-marker\nScout 3d\n',
};

export const NOW_MARKER_BAD_VALUE_DX: DiagnosticSpec = {
  code: 'W_NOW_MARKER_BAD_VALUE',
  severity: 'warning',
  chartType: null,
  title: '`now-marker` value is not a date or a time',
  message: (p: { value?: string }) =>
    `'${String(p.value ?? '')}' is not a date or a time. Write now-marker now to mark the present.`,
  hint: 'Give it `now`, a date such as `2026-12-08`, or a time such as `14:30`.',
  example: 'gantt\nstart-date 2026-12-01\nnow-marker soon\nScout 3d\n',
};

const TIME_ONLY_RE = /^(\d{1,2}):(\d{2})(?![\d:])/;

/**
 * Parse what follows `now-marker`. Pushes a diagnostic and returns null when
 * the value is missing or is not a date or a time. `year` resolves a bare
 * month-day (`Dec 8`); it defaults to the current year.
 */
export function parseNowMarker(
  rest: string | undefined,
  lineNumber: number,
  diagnostics: DgmoError[],
  opts: { dateOrder?: DateOrder | undefined; year?: number | null } = {}
): NowMarker | null {
  let body = (rest ?? '').trim();
  // Trailing named colour (§1.5): lowercase names only, peeled first.
  let color: string | null = null;
  const lastSpace = Math.max(body.lastIndexOf(' '), body.lastIndexOf('\t'));
  const last = body.slice(lastSpace + 1);
  if (
    last !== '' &&
    last === last.toLowerCase() &&
    isRecognizedColorName(last)
  ) {
    color = last;
    body = lastSpace < 0 ? '' : body.slice(0, lastSpace).trimEnd();
  }
  if (!body) {
    diagnostics.push(emit(NOW_MARKER_NO_VALUE_DX, lineNumber));
    return null;
  }

  let value: NowMarkerValue | null = null;
  let consumed = 0;
  const time = TIME_ONLY_RE.exec(body);
  if (time) {
    const hour = +time[1]!;
    const minute = +time[2]!;
    if (hour <= 23 && minute <= 59) value = { kind: 'time', hour, minute };
    consumed = time[0].length;
  } else if (/^now(?![\w-])/i.test(body)) {
    value = { kind: 'now' };
    consumed = 3;
  } else {
    const res = parseDateToken(body, { dateOrder: opts.dateOrder });
    const tok = res?.token;
    if (
      res &&
      tok?.grain === 3 &&
      tok.sign === 1 &&
      !tok.invalidDate &&
      !tok.invalidTime
    ) {
      const year = tok.year ?? opts.year ?? new Date(currentMs()).getFullYear();
      value = tok.hasTime
        ? {
            kind: 'datetime',
            year,
            month: tok.month,
            day: tok.day,
            hour: tok.hour,
            minute: tok.minute,
          }
        : { kind: 'date', year, month: tok.month, day: tok.day };
      consumed = res.consumed;
    }
  }
  // The value must end at a word boundary: `2026-12-08x` is not a date.
  if (value && consumed < body.length && !/\s/.test(body[consumed]!))
    value = null;
  if (!value) {
    diagnostics.push(
      emit(NOW_MARKER_BAD_VALUE_DX, lineNumber, {
        value: body.split(/\s+/)[0] ?? body,
      })
    );
    return null;
  }
  const caption = body.slice(consumed).trim();
  return {
    value,
    raw: body.slice(0, consumed),
    caption: caption || null,
    color,
    lineNumber,
  };
}

/** A resolved mark: the instant, and whether a time of day is part of it. */
export interface ResolvedNowMarker {
  readonly at: Date;
  readonly hasTime: boolean;
}

/**
 * Resolve the mark's instant. `now` is today at day grain, or this minute
 * when `withTime` (the chart shows times). A time alone takes today's date.
 */
export function resolveNowMarker(
  marker: NowMarker,
  opts: { nowMs?: number | undefined; withTime?: boolean } = {}
): ResolvedNowMarker {
  const n = new Date(opts.nowMs ?? currentMs());
  const v = marker.value;
  switch (v.kind) {
    case 'now':
      return opts.withTime
        ? {
            at: new Date(
              n.getFullYear(),
              n.getMonth(),
              n.getDate(),
              n.getHours(),
              n.getMinutes()
            ),
            hasTime: true,
          }
        : {
            at: new Date(n.getFullYear(), n.getMonth(), n.getDate()),
            hasTime: false,
          };
    case 'time':
      return {
        at: new Date(
          n.getFullYear(),
          n.getMonth(),
          n.getDate(),
          v.hour,
          v.minute
        ),
        hasTime: true,
      };
    case 'date':
      return { at: dateAt(v.year, v.month, v.day, 0, 0), hasTime: false };
    case 'datetime':
      return {
        at: dateAt(v.year, v.month, v.day, v.hour, v.minute),
        hasTime: true,
      };
  }
}

function dateAt(y: number, mo: number, d: number, h: number, mi: number) {
  const out = new Date(2000, mo - 1, d, h, mi);
  out.setFullYear(y); // years below 100 must not map to 19xx
  return out;
}

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * A local Date for an internal date string (`YYYY[-MM[-DD]][ HH:MM]`), or
 * null for a form with no calendar date (BCE, five-digit years).
 */
export function isoToLocalDate(iso: string): Date | null {
  const m =
    /^(\d{4})(?!\d)(?:-(\d{2}))?(?:-(\d{2}))?(?:[ T](\d{1,2}):(\d{2}))?/.exec(
      iso
    );
  if (!m) return null;
  return dateAt(
    +m[1]!,
    m[2] ? +m[2] : 1,
    m[3] ? +m[3] : 1,
    m[4] ? +m[4] : 0,
    m[5] ? +m[5] : 0
  );
}

/** `YYYY-MM-DD[ HH:MM]` for a resolved mark (local time). */
export function nowMarkerIso(r: ResolvedNowMarker): string {
  const d = r.at;
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return r.hasTime ? `${day} ${p(d.getHours())}:${p(d.getMinutes())}` : day;
}

/**
 * The tab's label at the chart's grain: `Dec 8` on a chart of days, `14:30`
 * on a chart of one day (`oneDay`), `Dec 8 14:30` when times span days.
 * `showYear` adds the year to a date (`Dec 8, 2026`).
 */
export function formatNowMarkerLabel(
  r: ResolvedNowMarker,
  opts: { oneDay?: boolean; showYear?: boolean } = {}
): string {
  const d = r.at;
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (r.hasTime && opts.oneDay) return hm;
  const date = `${MONTH_ABBR[d.getMonth()]} ${d.getDate()}${opts.showYear ? `, ${d.getFullYear()}` : ''}`;
  return r.hasTime ? `${date} ${hm}` : date;
}

/** The tab text: the author's caption, else the resolved value. */
export function nowMarkerLabel(
  marker: NowMarker,
  r: ResolvedNowMarker,
  opts: { oneDay?: boolean; showYear?: boolean } = {}
): string {
  return marker.caption ?? formatNowMarkerLabel(r, opts);
}

/**
 * The distance drawn beside the break when the mark stands past an edge:
 * `45 minutes`, `3 hours`, `9 days`, `4 months`, `2 years`. Hours and minutes
 * only when the mark carries a time.
 */
export function describeNowDistance(
  aMs: number,
  bMs: number,
  withTime: boolean
): string {
  const unit = (n: number, w: string): string =>
    `${n} ${w}${n === 1 ? '' : 's'}`;
  const diff = Math.abs(bMs - aMs);
  if (withTime && diff < 86_400_000) {
    const minutes = Math.round(diff / 60_000);
    if (minutes < 60) return unit(Math.max(1, minutes), 'minute');
    return unit(Math.round(minutes / 60), 'hour');
  }
  const days = Math.round(diff / 86_400_000);
  if (days < 60) return unit(Math.max(1, days), 'day');
  const months = Math.round(days / 30.44);
  if (months < 24) return unit(months, 'month');
  return unit(Math.round(days / 365.25), 'year');
}

/** The mark's colour: the trailing named colour, else `palette.destructive`. */
export function nowMarkerColor(
  marker: NowMarker,
  palette: PaletteColors
): string {
  return (
    (marker.color ? resolveColor(marker.color, palette) : null) ??
    palette.destructive
  );
}

// ── The tab ───────────────────────────────────────────────────

/** Tab height and font size, shared with event-line's pin. */
export const NOW_TAB_H = 18;
export const NOW_TAB_FONT = 10.5;

/** The tab's width for a label (estimate at NOW_TAB_FONT, bold). */
export function nowTabWidth(label: string): number {
  return Math.max(28, label.length * 6.6 + 16);
}

/** Fill, edge and text colours for the tab under the §1.9 fill family. */
export function nowTabColors(
  color: string,
  palette: PaletteColors,
  isDark: boolean,
  fillMode: 'solid' | 'outline' | undefined
): { fill: string; stroke: string; strokeWidth: number; text: string } {
  const base = themeBaseBg(palette, isDark);
  const fill = shapeFill(palette, color, isDark, { mode: fillMode });
  return {
    fill,
    stroke:
      fillMode === 'solid'
        ? 'none'
        : fillMode === 'outline'
          ? color
          : mix(color, base, 55),
    strokeWidth: fillMode === 'solid' ? 0 : fillMode === 'outline' ? 1.3 : 1,
    text:
      fillMode === 'solid'
        ? contrastText(fill, palette.textOnFillLight, palette.textOnFillDark)
        : color,
  };
}

type AnyG = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

/**
 * Draw the tab — a small filled pill holding the label — centred on `cx`,
 * its vertical centre at `cy`. Returns its width.
 */
export function drawNowTab(
  parent: AnyG,
  opts: {
    cx: number;
    cy: number;
    label: string;
    color: string;
    palette: PaletteColors;
    isDark: boolean;
    fillMode?: 'solid' | 'outline' | undefined;
    scale?: number;
  }
): number {
  const k = opts.scale ?? 1;
  const w = nowTabWidth(opts.label) * k;
  const h = NOW_TAB_H * k;
  const c = nowTabColors(opts.color, opts.palette, opts.isDark, opts.fillMode);
  parent
    .append('rect')
    .attr('class', 'now-marker-tab')
    .attr('x', opts.cx - w / 2)
    .attr('y', opts.cy - h / 2)
    .attr('width', w)
    .attr('height', h)
    .attr('rx', h / 2)
    .attr('fill', c.fill)
    .attr('stroke', c.stroke)
    .attr('stroke-width', c.strokeWidth);
  parent
    .append('text')
    .attr('class', 'now-marker-label')
    .attr('x', opts.cx)
    .attr('y', opts.cy)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-family', FONT_FAMILY)
    .attr('font-size', NOW_TAB_FONT * k)
    .attr('font-weight', 'bold')
    .attr('fill', c.text)
    .text(opts.label);
  return w;
}

/**
 * Draw the axis break — two slashes on a short gap — at (`x`, `y`), with the
 * distance written below it (or above, `textAbove`).
 */
export function drawNowBreak(
  parent: AnyG,
  opts: {
    x: number;
    y: number;
    distance: string;
    palette: PaletteColors;
    isDark: boolean;
    textAbove?: boolean;
    /**
     * Write the distance beside the break instead of under it: `end` puts it
     * to the right, `start` to the left.
     */
    textBeside?: 'start' | 'end';
  }
): void {
  const { x, y, palette } = opts;
  parent
    .append('rect')
    .attr('class', 'now-marker-break')
    .attr('x', x - 4)
    .attr('y', y - 3)
    .attr('width', 8)
    .attr('height', 6)
    .attr('fill', themeBaseBg(palette, opts.isDark));
  for (const dx of [-4, 4])
    parent
      .append('line')
      .attr('x1', x + dx - 4)
      .attr('y1', y + 7)
      .attr('x2', x + dx + 4)
      .attr('y2', y - 7)
      .attr('stroke', palette.text)
      .attr('stroke-width', 1.5)
      .attr('stroke-linecap', 'round');
  const beside = opts.textBeside;
  parent
    .append('text')
    .attr('class', 'now-marker-distance')
    .attr('x', beside === 'end' ? x + 12 : beside === 'start' ? x - 12 : x)
    .attr('y', beside ? y : opts.textAbove ? y - 11 : y + 19)
    .attr('dominant-baseline', beside ? 'central' : null)
    .attr(
      'text-anchor',
      beside === 'end' ? 'start' : beside === 'start' ? 'end' : 'middle'
    )
    .attr('font-family', FONT_FAMILY)
    .attr('font-size', 10)
    .attr('fill', palette.textMuted)
    .text(opts.distance);
}

/**
 * The mark on a time axis (gantt, timeline): a rule across the plot and the
 * tab. On a horizontal axis (`axis: 'x'`) the rule is full height and the tab
 * sits in its header row; on a vertical one (`axis: 'y'`) the rule runs
 * across and the tab sits on it at `tabCross`. Past either end of the span it
 * does not vanish: the tab stands at that edge with a break and the distance
 * beside it (`[Dec 1] ⫽ 9 days`, `9 days ⫽ [Dec 17]`).
 * Returns the rule's position when the mark is inside the span, else null.
 */
export function drawAxisNowMarker(
  parent: AnyG,
  o: {
    at: Date;
    hasTime: boolean;
    label: string;
    color: string;
    spanStart: Date;
    spanEnd: Date;
    /** Map an instant to its position along the axis. */
    posOf: (d: Date) => number;
    /** Which way time runs. Default `x`. */
    axis?: 'x' | 'y';
    /** The plot's ends along the axis (`lo` holds the earlier end). */
    lo: number;
    hi: number;
    /** The tab's centre across the axis (its header row on `x`). */
    tabCross: number;
    /** The rule's ends across the axis. */
    ruleFrom: number;
    ruleTo: number;
    palette: PaletteColors;
    isDark: boolean;
    fillMode?: 'solid' | 'outline' | undefined;
    lineNumber?: number | undefined;
    className?: string;
  }
): number | null {
  const vertical = o.axis === 'y';
  const g = parent
    .append('g')
    .attr('class', `now-marker${o.className ? ` ${o.className}` : ''}`)
    .attr('data-now-marker', nowMarkerIso({ at: o.at, hasTime: o.hasTime }))
    .attr('pointer-events', 'none');
  if (o.lineNumber != null) g.attr('data-line-number', String(o.lineNumber));
  const t = o.at.getTime();
  const before = t < o.spanStart.getTime();
  const after = t > o.spanEnd.getTime();
  const tab = (p: number): number =>
    drawNowTab(g, {
      ...o,
      cx: vertical ? o.tabCross : p,
      cy: vertical ? p : o.tabCross,
    });
  if (!before && !after) {
    const p = o.posOf(o.at);
    g.append('line')
      .attr('class', 'now-marker-rule')
      .attr('x1', vertical ? o.ruleFrom : p)
      .attr('x2', vertical ? o.ruleTo : p)
      .attr('y1', vertical ? p : o.ruleFrom)
      .attr('y2', vertical ? p : o.ruleTo)
      .attr('stroke', o.color)
      .attr('stroke-width', 1.5)
      .attr('opacity', 0.85);
    tab(p);
    return p;
  }
  g.attr('data-off-span', before ? 'before' : 'after');
  const distance = describeNowDistance(
    t,
    (before ? o.spanStart : o.spanEnd).getTime(),
    o.hasTime
  );
  // The tab sits flush with the edge it is past; the break and the distance
  // run inward from it, so nothing leaves the plot.
  const half = vertical ? NOW_TAB_H / 2 : nowTabWidth(o.label) / 2;
  const p = before ? o.lo + half : o.hi - half;
  tab(p);
  const inward = before ? 1 : -1;
  const bp = p + inward * (half + 12);
  drawNowBreak(g, {
    x: vertical ? o.tabCross : bp,
    y: vertical ? bp : o.tabCross,
    distance,
    palette: o.palette,
    isDark: o.isDark,
    textBeside: vertical ? 'end' : before ? 'end' : 'start',
  });
  return null;
}
