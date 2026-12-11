// ============================================================
// comparison/collapse.ts — the source `collapsed` marker as a group set
// (diagrammo/diagrammo#2875), as raci/collapse.ts does for phases (#1741).
// ============================================================

import type { ParsedComparison } from './types';

/**
 * Names of every criteria group the SOURCE marks collapsed
 * (`[People] purple collapsed`), unioned with optional runtime groups given as
 * header LINE NUMBERS — the form a share link carries them in
 * (`viewState.cs`). The static render folds from this; the app seeds its own
 * `collapsedGroups` state from it (no second argument) so a click can still
 * expand.
 */
export function collapsedComparisonGroupsFromSource(
  parsed: ParsedComparison,
  interactiveLines?: Iterable<number>
): Set<string> {
  const lines = new Set<number>(interactiveLines ?? []);
  const names = new Set<string>();
  for (const g of parsed.groups) {
    if (g.collapsed || lines.has(g.lineNumber)) names.add(g.name);
  }
  return names;
}
