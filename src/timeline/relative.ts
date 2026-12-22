// A timeline placed by arrows with no dated start sits in gantt's hidden year
// 2000 (#3278), as an undated gantt does. The axis and the dates it prints
// count Week / Month / Quarter from 1 instead of showing that year.

import type { RelativeUnit } from '../gantt/relative-axis';

/** The hidden year an undated schedule is placed in. */
export const HIDDEN_YEAR = 2000;

/** `Unit N` for an internal `YYYY-MM-DD…` date in the hidden year. */
export function relativeLabel(internal: string, unit: RelativeUnit): string {
  const [y, m, d] = internal
    .slice(0, 10)
    .split('-')
    .map((x) => parseInt(x, 10)) as [number, number, number];
  if (unit === 'Week') {
    const days = Math.round(
      (Date.UTC(y, m - 1, d) - Date.UTC(HIDDEN_YEAR, 0, 1)) / 86_400_000
    );
    return `Week ${Math.floor(days / 7) + 1}`;
  }
  const months = (y - HIDDEN_YEAR) * 12 + (m - 1);
  return unit === 'Month'
    ? `Month ${months + 1}`
    : `Quarter ${Math.floor(months / 3) + 1}`;
}

// `Week N` / `Month N` / `Quarter N` at a date position (#3275), the unit
// named in full and N from 1. One word so a name like `Weekly sync` is not one.
const RELATIVE_DATE_RE = /^(week|month|quarter)\s+(\d{1,4})(?![\w.:-])/i;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * A leading `Unit N` as the internal date where that unit starts in the
 * hidden year — the same place an undated gantt puts it — or null when the
 * input does not start with one.
 */
export function parseRelativeDate(
  input: string
): { date: string; unit: RelativeUnit; consumed: number } | null {
  const m = RELATIVE_DATE_RE.exec(input);
  if (!m) return null;
  const n = parseInt(m[2]!, 10);
  if (n < 1) return null;
  const word = m[1]!.toLowerCase();
  const unit: RelativeUnit =
    word === 'week' ? 'Week' : word === 'month' ? 'Month' : 'Quarter';
  let at: Date;
  if (unit === 'Week') {
    at = new Date(HIDDEN_YEAR, 0, 1 + 7 * (n - 1));
  } else {
    at = new Date(HIDDEN_YEAR, unit === 'Month' ? n - 1 : 3 * (n - 1), 1);
  }
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return { date, unit, consumed: m[0].length };
}
