// ============================================================
// Fit to width — which participant group folds first (#2969)
// ============================================================
//
// A sequence is wide because of its lifelines, one per participant, so fit to
// width folds participant GROUPS and nothing else: never a section, a block or
// a tag. Folding a group swaps its columns for one box and turns every message
// between two of its columns into a self-call, so each fold has a price — the
// messages it hides — and a gain — the columns it saves.
//
// The rule (option 1 of the design, cheapest first): fold the group that hides
// the fewest messages for each column it saves. Equal cost → the bigger saving
// first, then the group written first. On the checkout in the design, Money
// (2 columns, 4 messages, cost 2) folds before Storefront (1 column, 2
// messages, cost 2), and Order Platform (2 columns, 5 messages, cost 2.5)
// folds last.
//
// Pure: no DOM, no layout. The caller says whether a given fold set fits.

import { applyCollapseProjection, isCollapsibleGroup } from './collapse';
import type {
  ParsedSequenceDgmo,
  ParticipantId,
  SequenceGroup,
} from './parser';

/** What folding one group would cost, measured on the current fold set. */
export interface GroupFoldCost {
  /** The group's line, as `collapsedGroups` keys it. */
  readonly lineNumber: number;
  readonly name: string;
  /** Columns that disappear: the group's columns now drawn, less the one box. */
  readonly columnsSaved: number;
  /** Messages between two of those columns — they become self-calls. */
  readonly messagesHidden: number;
  /** `messagesHidden / columnsSaved`. */
  readonly cost: number;
}

/**
 * The price of folding each group that could still fold on top of
 * `collapsed`: a group of one never folds (isCollapsibleGroup), nor one
 * already folded or inside a folded group, nor one in `keepOpen` or holding a
 * group in it (folding the outer group would hide the one the reader
 * opened), nor one that would save no column. Messages are counted across
 * the whole source — a collapsed section or a folded block still holds them.
 */
export function groupFoldCosts(
  parsed: ParsedSequenceDgmo,
  collapsed: ReadonlySet<number>,
  keepOpen: ReadonlySet<number> = new Set()
): GroupFoldCost[] {
  const view = applyCollapseProjection(parsed, new Set(collapsed));
  const column = (id: ParticipantId): ParticipantId =>
    view.collapsedGroupIds.get(id) ?? id;
  const costs: GroupFoldCost[] = [];
  for (const group of parsed.groups) {
    if (!isCollapsibleGroup(group)) continue;
    if (collapsed.has(group.lineNumber) || keepOpen.has(group.lineNumber))
      continue;
    if (insideFolded(group, parsed.groups, collapsed)) continue;
    if (holdsKeptOpen(group, parsed.groups, keepOpen)) continue;
    const columns = new Set(group.participantIds.map(column));
    const columnsSaved = columns.size - 1;
    if (columnsSaved < 1) continue;
    let messagesHidden = 0;
    for (const message of parsed.messages) {
      const from = column(message.from);
      const to = column(message.to);
      if (from !== to && columns.has(from) && columns.has(to)) messagesHidden++;
    }
    costs.push({
      lineNumber: group.lineNumber,
      name: group.name,
      columnsSaved,
      messagesHidden,
      cost: messagesHidden / columnsSaved,
    });
  }
  return costs;
}

/** Cheapest first; equal cost → the bigger saving; then the earlier line. */
function cheaper(a: GroupFoldCost, b: GroupFoldCost): number {
  return (
    a.cost - b.cost ||
    b.columnsSaved - a.columnsSaved ||
    a.lineNumber - b.lineNumber
  );
}

function insideFolded(
  group: SequenceGroup,
  groups: readonly SequenceGroup[],
  collapsed: ReadonlySet<number>
): boolean {
  return ancestorsOf(group, groups).some((a) => collapsed.has(a.lineNumber));
}

/** A group in `keepOpen` sits somewhere inside `group`. */
function holdsKeptOpen(
  group: SequenceGroup,
  groups: readonly SequenceGroup[],
  keepOpen: ReadonlySet<number>
): boolean {
  return groups.some(
    (inner) =>
      keepOpen.has(inner.lineNumber) &&
      ancestorsOf(inner, groups).some((a) => a.lineNumber === group.lineNumber)
  );
}

/** The groups `group` sits inside, nearest first. */
function ancestorsOf(
  group: SequenceGroup,
  groups: readonly SequenceGroup[]
): SequenceGroup[] {
  const byName = new Map(groups.map((g) => [g.name, g]));
  const seen = new Set<string>();
  const ancestors: SequenceGroup[] = [];
  let parent = group.parent;
  while (parent !== undefined && !seen.has(parent)) {
    seen.add(parent);
    const ancestor = byName.get(parent);
    if (!ancestor) break;
    ancestors.push(ancestor);
    parent = ancestor.parent;
  }
  return ancestors;
}

export interface SequenceFit {
  /** The whole fold set to draw: the starting set plus `folded`. */
  readonly collapsedGroups: Set<number>;
  /** The groups fit folded, in the order it folded them. */
  readonly folded: number[];
}

/**
 * Fold groups, cheapest first, until `fits` says the diagram fits or no group
 * is left to fold. `collapsed` is where it starts (the author's or the
 * reader's folds); `keepOpen` holds groups the reader opened, never folded.
 * Each step re-prices the groups left, so a fold that changes another
 * group's columns (a nested one) is priced on what is really drawn.
 */
export function planSequenceFit(
  parsed: ParsedSequenceDgmo,
  fits: (collapsedGroups: ReadonlySet<number>) => boolean,
  collapsed: ReadonlySet<number>,
  keepOpen: ReadonlySet<number> = new Set()
): SequenceFit {
  const current = new Set(collapsed);
  const folded: number[] = [];
  while (!fits(current)) {
    const next = groupFoldCosts(parsed, current, keepOpen).sort(cheaper)[0];
    if (!next) break;
    current.add(next.lineNumber);
    folded.push(next.lineNumber);
  }
  return { collapsedGroups: current, folded };
}
