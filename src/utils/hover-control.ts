// ============================================================
// Hover controls (#2959) — a per-item control drawn only while the reader is
// on the item it acts on.
// ============================================================
//
// The sequence block fold is the first user: a chevron before the block's
// label, the frame drawn solid and in the accent colour, the label underlined.
// The same three parts serve any later per-item control (a branch-pick icon, a
// legend eye), so they live here rather than in one renderer.
//
// At rest NOTHING is drawn: every part carries `opacity="0"` in the markup, so
// a static render, a PNG and an export with no stylesheet show none of it. The
// baked toggle cue (`toggleCueCss` in ./card) reveals them while the item is
// hovered, focused from the keyboard, or ARMED — a touch host has no hover, so
// its first tap sets {@link HOVER_ARMED_ATTR} on the item (the same state as
// the pointer on it) and its second tap acts.
//
// The control is interactive only: it carries `data-export-ignore`, which the
// export paths strip, and `stripFoldAffordance` removes it where a click does
// nothing. The outline is a cue, not information, so it goes the same way.

import { select as d3Select } from 'd3-selection';
import type { D3Sel } from './legend-types';

/** Class on a control glyph (the chevron). */
export const HOVER_CONTROL_CLASS = 'dgmo-hover-control';
/** Class on an outline that turns solid and coloured while the item is on. */
export const HOVER_OUTLINE_CLASS = 'dgmo-hover-outline';
/** Class on a label that underlines while the item is on. */
export const HOVER_UNDERLINE_CLASS = 'dgmo-hover-underline';
/**
 * Class on a label that steps right while the item is on, by
 * {@link HOVER_CHEVRON_GUTTER}, to make room for a chevron drawn where the
 * label starts. At rest the label sits where it always has.
 */
export const HOVER_SHIFT_CLASS = 'dgmo-hover-shift';
/** How far a {@link HOVER_SHIFT_CLASS} label steps: a 7-unit chevron and a gap. */
export const HOVER_CHEVRON_GUTTER = 11;
/**
 * The item a hover control belongs to. Its value is the tooltip a host shows
 * while the item is on: what the click does and what it costs.
 */
export const HOVER_ITEM_ATTR = 'data-hover-item';
/** Class on a pick control's hit rect: inert until its item is on (#2961). */
export const HOVER_PICK_HIT_CLASS = 'dgmo-pick-hit';
/** Class on the filled mark a picked branch keeps at rest (#2961). */
export const PICK_MARK_CLASS = 'dgmo-pick-mark';
/** Side of a pick control's hit area, as kanban's icon is (#2961). */
export const PICK_HIT_SIZE = 22;
/** Set by a touch host on its first tap: the item shows as if hovered. */
export const HOVER_ARMED_ATTR = 'data-hover-armed';

export interface HoverChevronOptions {
  /** Left edge of the glyph's box. */
  x: number;
  /** Vertical centre of the glyph (the label's middle). */
  cy: number;
  /** Side of the glyph's square box. */
  size: number;
  /** `down` = the item is open and the click folds it; `right` = folded. */
  direction: 'down' | 'right';
  color: string;
}

/**
 * Draw a chevron control into `item`: a filled triangle, hidden at rest.
 * `direction` names the state, ▾ open and ▸ folded, as everywhere else.
 */
export function appendHoverChevron(
  item: D3Sel,
  opts: HoverChevronOptions
): D3Sel {
  const { x, cy, size, direction } = opts;
  const h = size / 2;
  const d =
    direction === 'down'
      ? `M${x},${cy - h / 2}L${x + size},${cy - h / 2}L${x + h},${cy + h / 2}Z`
      : `M${x + h / 2},${cy - h}L${x + h / 2 + h},${cy}L${x + h / 2},${cy + h}Z`;
  return item
    .append('path')
    .attr('d', d)
    .attr('fill', opts.color)
    .attr('opacity', 0)
    .attr('pointer-events', 'none')
    .attr('aria-hidden', 'true')
    .attr('data-export-ignore', '')
    .attr('class', HOVER_CONTROL_CLASS);
}

export interface HoverOutlineOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  color: string;
}

/**
 * Draw the outline that marks what the item's click acts on — for a block,
 * its frame — solid and in `color`, hidden at rest. It takes no pointer
 * events: a click on the frame line itself still reaches the frame beneath.
 */
export function appendHoverOutline(
  item: D3Sel,
  opts: HoverOutlineOptions
): D3Sel {
  return item
    .append('rect')
    .attr('x', opts.x)
    .attr('y', opts.y)
    .attr('width', opts.width)
    .attr('height', opts.height)
    .attr('rx', opts.rx)
    .attr('ry', opts.rx)
    .attr('fill', 'none')
    .attr('stroke', opts.color)
    .attr('stroke-width', 1.5)
    .attr('opacity', 0)
    .attr('pointer-events', 'none')
    .attr('aria-hidden', 'true')
    .attr('data-export-ignore', '')
    .attr('class', HOVER_OUTLINE_CLASS);
}

export interface BranchPickControlOptions {
  /** Left edge of the target's box. */
  x: number;
  /** Vertical centre (the label's middle). */
  cy: number;
  /** The branch's key, as the share link's `pb` keys it. */
  key: number;
  /** Already picked: the target is a filled state mark, drawn at rest. */
  picked: boolean;
  /** The block's other branches, for the tooltip's second line. */
  others: number;
  /** Ink of the unpicked target. */
  color: string;
  /** The filled mark's colour. */
  accent: string;
  /** The ground the mark's ring is cut out of. */
  ground: string;
  /** Opens a tab stop and a click target: false for a folded strip's mark. */
  interactive?: boolean;
}

const PICK_RADIUS = 5;

/** A ring and a dot, as paths (a static host strips `path` and `rect` only). */
function targetPaths(
  item: D3Sel,
  cx: number,
  cy: number,
  color: string
): D3Sel[] {
  const r = PICK_RADIUS - 0.75;
  const ring = `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
  const dot = `M${cx - 1.8},${cy}a1.8,1.8 0 1,0 3.6,0a1.8,1.8 0 1,0 -3.6,0Z`;
  return [
    item
      .append('path')
      .attr('d', ring)
      .attr('fill', 'none')
      .attr('stroke', color)
      .attr('stroke-width', 1.5),
    item.append('path').attr('d', dot).attr('fill', color),
  ];
}

/**
 * Draw a branch's pick control for `item` (the branch's label toggle): the
 * target icon (◎) after the label, hidden until the label is on, and a click
 * target 22 units square around it, itself a button and a tab stop so the
 * keyboard picks with Enter (#2961). Picked, the target is a filled blue mark
 * drawn at rest — a state, not a control — and the click target takes the
 * pick back. The mark is kept by an export; the control is not.
 */
export function appendBranchPickControl(
  item: D3Sel,
  opts: BranchPickControlOptions
): void {
  const { x, cy, picked } = opts;
  const cx = x + PICK_RADIUS;
  if (picked) {
    const mark = item
      .append('g')
      .attr('class', `${PICK_MARK_CLASS} ${HOVER_SHIFT_CLASS}`)
      .attr('pointer-events', 'none')
      .attr('aria-hidden', 'true');
    const r = PICK_RADIUS;
    mark
      .append('path')
      .attr(
        'd',
        `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`
      )
      .attr('fill', opts.accent);
    // The disc with a ring and a dot cut out of it: a filled target.
    targetPaths(mark, cx, cy, opts.ground);
  }
  if (opts.interactive === false) return;
  const plural = opts.others > 1;
  // A SIBLING of the label's toggle, never its child: the toggle is a
  // `role="button"` and a button may not hold a tab stop (axe
  // `nested-interactive`). It sits right after the toggle, which the reveal
  // rules in {@link hoverControlCss} rely on.
  const itemNode = item.node() as Element;
  const controlNode = itemNode.ownerDocument.createElementNS(
    'http://www.w3.org/2000/svg',
    'g'
  );
  itemNode.after(controlNode);
  const control = (d3Select(controlNode) as unknown as D3Sel)
    .attr('data-pick-toggle', '')
    .attr('data-pick-key', String(opts.key))
    .attr('role', 'button')
    .attr('aria-pressed', String(picked))
    .attr(
      'aria-label',
      picked
        ? plural
          ? 'Show all branches'
          : 'Show both branches'
        : 'Show only this branch'
    )
    .attr(
      HOVER_ITEM_ATTR,
      picked
        ? `Show ${plural ? 'all branches' : 'both branches'}\nThe faded ${plural ? 'strips open' : 'strip opens'}`
        : `Show only this branch\nThe other ${plural ? 'branches are' : 'branch is'} folded and faded`
    )
    .attr('data-export-ignore', '');
  control
    .append('rect')
    .attr('x', cx - PICK_HIT_SIZE / 2)
    .attr('y', cy - PICK_HIT_SIZE / 2)
    .attr('width', PICK_HIT_SIZE)
    .attr('height', PICK_HIT_SIZE)
    .attr('rx', 4)
    .attr('ry', 4)
    .attr('fill', 'transparent')
    .attr('pointer-events', picked ? 'all' : 'none')
    .attr('class', `${HOVER_PICK_HIT_CLASS} ${HOVER_SHIFT_CLASS}`);
  if (picked) return;
  for (const part of targetPaths(control, cx, cy, opts.color)) {
    part
      .attr('class', `${HOVER_CONTROL_CLASS} ${HOVER_SHIFT_CLASS}`)
      .attr('opacity', 0)
      .attr('pointer-events', 'none')
      .attr('aria-hidden', 'true');
  }
}

/**
 * The rules that reveal an item's hover controls, each behind `scope` (the
 * toggle cue's per-SVG theme scope). On: hovered, keyboard-focused, or armed
 * by a first tap. The label underline follows the same three states.
 */
export function hoverControlCss(scope: string): string {
  const item = `${scope}[${HOVER_ITEM_ATTR}]`;
  const states = [':hover', ':focus-visible', `[${HOVER_ARMED_ATTR}]`];
  // A branch's pick control is the SIBLING right after its label's toggle, so
  // the toggle being on reveals it (`+`), and the pointer or focus on the
  // control keeps the toggle's own cues on (`:has`). The control is itself an
  // item, so its own `item:hover .x` rule still covers its icon.
  const pick = `[data-pick-toggle]`;
  const on = (inner: string): string =>
    states
      .flatMap((s) => [
        `${item}${s} .${inner}`,
        `${item}${s}+${pick} .${inner}`,
      ])
      .concat(
        [':hover', ':focus-visible'].map(
          (s) => `${item}:has(+${pick}${s}) .${inner}`
        )
      )
      .join(',');
  return (
    `${on(HOVER_CONTROL_CLASS)},${on(HOVER_OUTLINE_CLASS)}{opacity:1}` +
    // A pick control's click target takes the pointer only while its item is on.
    `${on(HOVER_PICK_HIT_CLASS)}{pointer-events:all}` +
    `${on(HOVER_UNDERLINE_CLASS)}{text-decoration:underline}` +
    `${on(HOVER_SHIFT_CLASS)}{transform:translateX(${HOVER_CHEVRON_GUTTER}px)}`
  );
}

/** Every hover-only part, for a host that strips them (see ./card). */
export const HOVER_ONLY_CLASSES = [
  HOVER_CONTROL_CLASS,
  HOVER_OUTLINE_CLASS,
  HOVER_PICK_HIT_CLASS,
] as const;
