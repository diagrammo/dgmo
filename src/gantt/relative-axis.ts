// Axis labels for a gantt with no `start-date` (#3251): Week N / Month N /
// Quarter N instead of the hidden year-2000 calendar. The unit comes from the
// span; a month or quarter is the calendar one of the hidden year (Q4).

export type RelativeUnit = 'Week' | 'Month' | 'Quarter';

const WEEKS_MAX_DAYS = 120;
const MONTHS_MAX_DAYS = 730;

export function pickRelativeUnit(spanDays: number): RelativeUnit {
  if (spanDays <= WEEKS_MAX_DAYS) return 'Week';
  if (spanDays <= MONTHS_MAX_DAYS) return 'Month';
  return 'Quarter';
}

function unitStart(start: Date, unit: RelativeUnit, index: number): Date {
  if (unit === 'Week') {
    const d = new Date(start);
    d.setDate(d.getDate() + 7 * index);
    return d;
  }
  const months = unit === 'Month' ? index : index * 3;
  return new Date(start.getFullYear(), start.getMonth() + months, 1);
}

/**
 * One tick per unit boundary inside [start, end], labelled `Unit N` from 1.
 * `toX` maps a date to pixels; labels are thinned to every n-th so no two
 * come within `minGapPx` of each other. `fixedUnit` overrides the span-picked
 * unit, for a chart that already chose one (a timeline's, #3278).
 */
export function relativeAxisTicks(
  start: Date,
  end: Date,
  toX: (d: Date) => number,
  minGapPx: number,
  fixedUnit?: RelativeUnit
): { pos: number; label: string }[] {
  const spanDays = (end.getTime() - start.getTime()) / 86_400_000;
  const unit = fixedUnit ?? pickRelativeUnit(spanDays);
  const all: { pos: number; label: string; n: number }[] = [];
  for (let i = 0; i < 10_000; i++) {
    const at = unitStart(start, unit, i);
    if (at.getTime() > end.getTime()) break;
    all.push({ pos: toX(at), label: `${unit} ${i + 1}`, n: i });
  }
  if (all.length < 2) return all;
  const step = Math.max(
    1,
    Math.ceil(minGapPx / Math.abs(all[1]!.pos - all[0]!.pos))
  );
  return all.filter((t) => t.n % step === 0);
}
