// ============================================================
// One legend rule across charts (#2963): hover lights a tag value, a click
// pins it lit, and (where a chart has something to put away) its eye hides it.
// This module owns the click and the hint line. The hover itself stays with
// each chart; a chart that dims on hover hears the pin as an `onEntryHover`
// call, or as the bubbling `dgmo-legend-pin` event (the app's delegated hover
// and the renderer-owned hovers listen for it).
// ============================================================

import { FONT_FAMILY } from '../fonts';
import { measureLegendText } from './legend-constants';
import type { D3Sel, LegendPalette } from './legend-types';

/** Bubbles from the entry whenever a pin is set, moved, cleared or restored.
 *  `detail`: `{ group, value }`, the value lower-cased as `data-legend-entry` holds it;
 *  `value` is null when nothing is pinned. */
export const LEGEND_PIN_EVENT = 'dgmo-legend-pin';
/** On the pinned entry. Baked hover CSS reads it like `:hover`. */
export const LEGEND_PINNED_ATTR = 'data-legend-pinned';

export interface LegendPinDetail {
  group: string;
  value: string | null;
}

const HINT_FONT_SIZE = 10;
const CHIP_PAD_X = 6;
export const CHIP_H = 16;

const pins = new WeakMap<Element, { group: string; value: string }>();

/** The element that outlives a redraw: the parent of the outermost `<svg>`. */
export function hostOf(el: Element): Element | null {
  let svg = el.closest('svg');
  let outer = svg?.parentElement?.closest('svg');
  while (outer) {
    svg = outer;
    outer = svg.parentElement?.closest('svg');
  }
  return svg?.parentElement ?? null;
}

/** A muted line of text on a chip of the ground, readable over anything. */
export function drawChip(
  parent: D3Sel,
  cls: string,
  palette: LegendPalette
): { g: D3Sel; set: (text: string, x: number, y: number) => void } {
  const g = parent
    .append('g')
    .attr('class', cls)
    .attr('data-export-ignore', 'true')
    .attr('pointer-events', 'none')
    .style('display', 'none');
  const rect = g
    .append('rect')
    .attr('height', CHIP_H)
    .attr('rx', 3)
    .attr('fill', palette.bg)
    .attr('stroke', (palette as { border?: string }).border ?? palette.surface)
    .attr('stroke-width', 0.5);
  const text = g
    .append('text')
    .attr('font-size', HINT_FONT_SIZE)
    .attr('font-family', FONT_FAMILY)
    .attr('fill', palette.textMuted)
    .attr('dominant-baseline', 'central');
  return {
    g,
    set(content, x, y) {
      const w = measureLegendText(content, HINT_FONT_SIZE) + CHIP_PAD_X * 2;
      rect
        .attr('x', x)
        .attr('y', y - CHIP_H / 2)
        .attr('width', w);
      text
        .attr('x', x + CHIP_PAD_X)
        .attr('y', y)
        .text(content);
      g.style('display', null);
    },
  };
}

/** The hint under a legend for a value that has no eye: what a click does. */
export function pinHint(
  value: string,
  count: number | null,
  noun: string,
  pinned: boolean
): string {
  const n =
    count === null ? '' : ` · ${count} ${noun}${count === 1 ? '' : 's'}`;
  const them = count === 1 ? 'it' : 'them';
  return pinned
    ? `${value}${n}. Pinned. Click again to let go.`
    : `${value}${n}. Click to keep ${them} lit.`;
}

/** How many marks carry `value` in `group`, or null when the chart does not
 *  stamp `data-tag-<group>` on its marks. The legend's own entries do not
 *  count. */
function countMarks(svg: Element, group: string, value: string): number | null {
  const attr = `data-tag-${group}`;
  const found = [...svg.querySelectorAll(`[${attr}]`)].filter(
    (el) => !el.closest('.dgmo-legend')
  );
  if (found.length === 0) return null;
  return found.filter(
    (el) => el.getAttribute(attr)?.toLowerCase() === value.toLowerCase()
  ).length;
}

export interface LegendPinOptions {
  /** The group's `data-legend-group` key. */
  group: string;
  groupName: string;
  value: string;
  /** The legend's own `<g>`, where the hint chip is drawn. */
  legendG: D3Sel;
  /** Where the hint goes: the capsule's left edge and the legend's height. */
  hintX: number;
  hintY: number;
  noun: string;
  /** Draw the hint (a chart with eyes draws its own). */
  hint: boolean;
  palette: LegendPalette;
  onHover?: ((group: string, value: string | null) => void) | undefined;
}

function dispatch(entry: Element, group: string, value: string | null): void {
  const win = entry.ownerDocument.defaultView;
  if (!win) return;
  entry.dispatchEvent(
    new win.CustomEvent<LegendPinDetail>(LEGEND_PIN_EVENT, {
      bubbles: true,
      detail: { group, value: value === null ? null : value.toLowerCase() },
    })
  );
}

const hitOf = (entry: Element): SVGElement | null =>
  entry.querySelector('[data-legend-hit]');

/** Draws the pinned mark on an entry, or takes it away. */
function markEntry(entry: Element, on: boolean, palette: LegendPalette): void {
  if (on) entry.setAttribute(LEGEND_PINNED_ATTR, 'true');
  else entry.removeAttribute(LEGEND_PINNED_ATTR);
  entry.setAttribute('aria-pressed', on ? 'true' : 'false');
  const text = entry.querySelector('text');
  if (text) {
    if (on) {
      if (!text.hasAttribute('data-pin-weight'))
        text.setAttribute(
          'data-pin-weight',
          text.getAttribute('font-weight') ?? ''
        );
      text.setAttribute('font-weight', '600');
    } else if (text.hasAttribute('data-pin-weight')) {
      const w = text.getAttribute('data-pin-weight');
      if (w) text.setAttribute('font-weight', w);
      else text.removeAttribute('font-weight');
      text.removeAttribute('data-pin-weight');
    }
  }
  const hit = hitOf(entry);
  if (hit) {
    if (on) {
      hit.setAttribute('stroke', palette.textMuted);
      hit.setAttribute('stroke-width', '0.75');
      hit.setAttribute('rx', '9');
    } else {
      hit.removeAttribute('stroke');
      hit.removeAttribute('stroke-width');
    }
  }
}

/**
 * Makes one legend value pinnable: a click or Enter pins it as if the hover
 * stayed, and again lets it go. The pin outlives a redraw (it is held per
 * host, not per SVG) and comes back as an event once the chart is drawn.
 */
export function wireLegendPin(entryG: D3Sel, o: LegendPinOptions): void {
  const entry = entryG.node() as Element;
  const host = (): Element | null => hostOf(entry);
  const hint = o.hint
    ? drawChip(o.legendG, 'dgmo-legend-hint', o.palette)
    : null;
  const isPinned = (): boolean => entry.hasAttribute(LEGEND_PINNED_ATTR);
  const showHint = (): void => {
    if (!hint) return;
    const svg = entry.closest('svg');
    const count = svg ? countMarks(svg, o.group, o.value) : null;
    hint.set(pinHint(o.value, count, o.noun, isPinned()), o.hintX, o.hintY);
  };
  const set = (on: boolean): void => {
    const h = host();
    const entries = [
      ...(entry
        .closest('.dgmo-legend')
        ?.querySelectorAll('[data-legend-entry]') ?? []),
    ];
    for (const e of entries) markEntry(e, false, o.palette);
    if (h) {
      if (on) pins.set(h, { group: o.group, value: o.value });
      else pins.delete(h);
    }
    markEntry(entry, on, o.palette);
    // The pointer is still over the value: the hover carries on.
    o.onHover?.(o.groupName, o.value);
    dispatch(entry, o.group, on ? o.value : null);
    showHint();
  };
  const toggle = (): void => set(!isPinned());

  entryG
    .attr('tabindex', '0')
    .attr('role', 'button')
    .attr('aria-pressed', 'false')
    .on('click.pin', (event: Event) => {
      event.stopPropagation();
      toggle();
    })
    .on('keydown.pin', (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      toggle();
    })
    .on('mouseenter.pin', showHint)
    .on('mouseleave.pin', () => {
      hint?.g.style('display', 'none');
      const h = host();
      const p = h ? pins.get(h) : undefined;
      // Leaving a value goes back to the pin, if there is one.
      o.onHover?.(o.groupName, p?.group === o.group ? p.value : null);
    });
  entryG.on('focus.pin', showHint).on('blur.pin', () => {
    hint?.g.style('display', 'none');
  });

  // A pin held across a redraw is drawn again, and told once the chart is.
  const h = host();
  const held = h ? pins.get(h) : undefined;
  if (held?.group === o.group && held.value === o.value) {
    markEntry(entry, true, o.palette);
    o.onHover?.(o.groupName, o.value);
    queueMicrotask(() => {
      if (entry.isConnected) dispatch(entry, o.group, o.value);
    });
  }
}

/** Lets go of a legend pin, for a chart whose own focus replaced it: the
 *  entry's mark goes and the redraw no longer restores it. */
export function releaseLegendPin(container: Element): void {
  const host = container;
  pins.delete(host);
  for (const e of container.querySelectorAll(`[${LEGEND_PINNED_ATTR}]`)) {
    e.removeAttribute(LEGEND_PINNED_ATTR);
    e.setAttribute('aria-pressed', 'false');
    const text = e.querySelector('text');
    if (text?.hasAttribute('data-pin-weight')) {
      const w = text.getAttribute('data-pin-weight');
      if (w) text.setAttribute('font-weight', w);
      else text.removeAttribute('font-weight');
      text.removeAttribute('data-pin-weight');
    }
    e.querySelector('[data-legend-hit]')?.removeAttribute('stroke');
  }
}
