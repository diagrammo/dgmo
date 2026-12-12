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

/**
 * The rules that reveal an item's hover controls, each behind `scope` (the
 * toggle cue's per-SVG theme scope). On: hovered, keyboard-focused, or armed
 * by a first tap. The label underline follows the same three states.
 */
export function hoverControlCss(scope: string): string {
  const item = `${scope}[${HOVER_ITEM_ATTR}]`;
  const on = (inner: string): string =>
    [':hover', ':focus-visible', `[${HOVER_ARMED_ATTR}]`]
      .map((s) => `${item}${s} .${inner}`)
      .join(',');
  return (
    `${on(HOVER_CONTROL_CLASS)},${on(HOVER_OUTLINE_CLASS)}{opacity:1}` +
    `${on(HOVER_UNDERLINE_CLASS)}{text-decoration:underline}` +
    `${on(HOVER_SHIFT_CLASS)}{transform:translateX(${HOVER_CHEVRON_GUTTER}px)}`
  );
}

/** Every hover-only part, for a host that strips them (see ./card). */
export const HOVER_ONLY_CLASSES = [
  HOVER_CONTROL_CLASS,
  HOVER_OUTLINE_CLASS,
] as const;
