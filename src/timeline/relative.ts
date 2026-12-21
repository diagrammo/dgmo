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
