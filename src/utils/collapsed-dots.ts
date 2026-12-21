// The member dots a folded group draws in place of its hidden members — a
// collapsed sequence group's participants (#2906), a folded comparison
// criteria group and a folded RACI phase (diagrammo/diagrammo#3223).

import type { D3Sel } from './legend-types';
import { measureText } from './text-measure';

/** A member dot's radius inside a folded group (#2906). */
export const COLLAPSED_DOT_RADIUS = 3;
/**
 * Past this many members a folded group draws one dot per tag value with a
 * count, not one per member: the row's width then follows the tag count (#2906).
 */
export const COLLAPSED_DOT_CAP = 8;

export interface CollapsedMemberDot {
  /** The member's value in the active tag group; undefined when untagged. */
  value: string | undefined;
  /** The member's id, when the dot stands for one member. */
  id?: string;
  /** How many members share the value, when the row folds to one per tag. */
  count?: number;
  /**
   * The members a folded dot stands for, so a selection can light the dot
   * when any of them talks to the selected participant (#2985).
   */
  ids?: string[];
}

/**
 * The dots a folded group draws for its members: one per member up to
 * `COLLAPSED_DOT_CAP`, past it one per tag value in first-seen order, with
 * untagged members last. With no tags at all, past the cap that is one dot
 * carrying the whole count.
 */
export function collapsedMemberDots(
  memberIds: readonly string[],
  tagOf: (id: string) => string | undefined
): CollapsedMemberDot[] {
  if (memberIds.length <= COLLAPSED_DOT_CAP) {
    return memberIds.map((id) => ({ value: tagOf(id), id }));
  }
  const counts = new Map<
    string,
    { value: string; count: number; ids: string[] }
  >();
  const untagged: string[] = [];
  for (const id of memberIds) {
    const value = tagOf(id);
    if (!value) {
      untagged.push(id);
      continue;
    }
    const key = value.toLowerCase();
    const hit = counts.get(key);
    if (hit) {
      hit.count++;
      hit.ids.push(id);
    } else counts.set(key, { value, count: 1, ids: [id] });
  }
  const dots: CollapsedMemberDot[] = [...counts.values()];
  if (untagged.length > 0) {
    dots.push({ value: undefined, count: untagged.length, ids: untagged });
  }
  return dots;
}

/** The space between two dots in a row, and between a dot and its count. */
export const COLLAPSED_DOT_GAP = 4;
/** A folded dot's count, when the row folds to one dot past the cap. */
const COUNT_FONT = 9;
const COUNT_LEAD = 2;

/**
 * The dots standing for `n` hidden, untagged members, left to right: `n`
 * dots up to `COLLAPSED_DOT_CAP`, past it one dot and the number.
 */
export function hiddenMemberDots(n: number): CollapsedMemberDot[] {
  return collapsedMemberDots(
    Array.from({ length: n }, (_, i) => String(i)),
    () => undefined
  );
}

const countWidth = (d: CollapsedMemberDot) =>
  d.count === undefined
    ? 0
    : COUNT_LEAD + measureText(String(d.count), COUNT_FONT);

/** How wide {@link drawCollapsedDotRow} draws `dots`. */
export function collapsedDotRowWidth(
  dots: readonly CollapsedMemberDot[],
  r = COLLAPSED_DOT_RADIUS
): number {
  if (dots.length === 0) return 0;
  return (
    dots.reduce((w, d) => w + 2 * r + countWidth(d), 0) +
    (dots.length - 1) * COLLAPSED_DOT_GAP
  );
}

/**
 * Draws `dots` in one row from `x`, centred on `cy`, each in `color`, a
 * dot's count after it in `countColor`. Returns the row's width.
 */
export function drawCollapsedDotRow(
  parent: D3Sel,
  dots: readonly CollapsedMemberDot[],
  opts: {
    x: number;
    cy: number;
    color: string;
    countColor: string;
    className: string;
    r?: number;
  }
): number {
  const r = opts.r ?? COLLAPSED_DOT_RADIUS;
  let x = opts.x;
  for (const d of dots) {
    parent
      .append('circle')
      .attr('class', opts.className)
      .attr('cx', x + r)
      .attr('cy', opts.cy)
      .attr('r', r)
      .attr('fill', opts.color);
    x += 2 * r;
    if (d.count !== undefined) {
      parent
        .append('text')
        .attr('class', `${opts.className}-count`)
        .attr('x', x + COUNT_LEAD)
        .attr('y', opts.cy)
        .attr('dominant-baseline', 'central')
        .attr('font-size', COUNT_FONT)
        .attr('fill', opts.countColor)
        .text(String(d.count));
      x += countWidth(d);
    }
    x += COLLAPSED_DOT_GAP;
  }
  return collapsedDotRowWidth(dots, r);
}
