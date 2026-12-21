// ============================================================
// One legend rule across charts (#2963): hover lights a tag value, a click
// pins it lit, and (where a chart has something to put away) its eye hides it.
// This module owns the click. The hover itself stays with
// each chart; a chart that dims on hover hears the pin as an `onEntryHover`
// call, or as the bubbling `dgmo-legend-pin` event (the app's delegated hover
// and the renderer-owned hovers listen for it).
// ============================================================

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

const pins = new WeakMap<Element, { group: string; value: string }>();

/** The element that outlives a redraw: the parent of the outermost `<svg>`. */
export function hostOf(el: Element): Element | null {
  return rootSvgOf(el)?.parentElement ?? null;
}

export interface LegendPinOptions {
  /** The group's `data-legend-group` key. */
  group: string;
  groupName: string;
  value: string;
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

// ── The pin glyph (#3222) ───────────────────────────────────
// The value's swatch turns into a pin of its colour: an outline pin while the
// pointer or focus is on a value that can pin, a filled pin tilted 30° once
// pinned. Both are drawn up front, hidden, over the swatch, so the entry never
// reflows; one stylesheet per chart shows them and hides the swatch. Glyphs
// and stylesheet carry `data-export-ignore`, so an export draws the plain dot.

/** The pin in a 12 × 14 box (the mockup's), drawn about its centre. */
const PIN_HEAD = 'M3.5 1h5l-.6 4.2L10.5 8h-9l2.6-2.8z';
const PIN_NEEDLE = 'M6 8v5';
const PIN_SCALE = 0.8;
const PIN_TILT = 30;
export const PIN_GLYPH_ATTR = 'data-legend-pin-glyph';
/** Marks the background rect a renderer paints itself (map, cycle, treemap,
 *  journey-map): a click there is a click on the empty canvas (#3222). */
export const CANVAS_BG_ATTR = 'data-canvas-bg';
const SWATCH_ATTR = 'data-legend-swatch';
const STYLE_ATTR = 'data-legend-pin-style';

const PIN_CSS =
  `[data-legend-entry]:is(:hover,:focus-visible):not([${LEGEND_PINNED_ATTR}])>[${PIN_GLYPH_ATTR}="hover"],` +
  `[data-legend-entry][${LEGEND_PINNED_ATTR}]>[${PIN_GLYPH_ATTR}="pinned"]{display:inline}` +
  `[data-legend-entry]:is(:hover,:focus-visible)>[${SWATCH_ATTR}],` +
  `[data-legend-entry][${LEGEND_PINNED_ATTR}]>[${SWATCH_ATTR}]{visibility:hidden}`;

/** The outermost `<svg>` holding `el`. */
function rootSvgOf(el: Element): SVGSVGElement | null {
  let svg = el.closest('svg');
  let outer = svg?.parentElement?.closest('svg');
  while (outer) {
    svg = outer;
    outer = svg.parentElement?.closest('svg');
  }
  return svg;
}

/** The entry's dot, bar or line: the mark the pin stands in for. */
const swatchOf = (entry: Element): SVGElement | null =>
  entry.querySelector(
    ':scope > circle, :scope > line, :scope > rect:not([data-legend-hit])'
  );

function drawPinGlyphs(entry: Element, palette: LegendPalette): void {
  const swatch = swatchOf(entry);
  if (!swatch) return;
  const color =
    swatch.getAttribute('fill') ??
    swatch.getAttribute('stroke') ??
    palette.textMuted;
  const num = (a: string): number => Number(swatch.getAttribute(a) ?? 0);
  const [cx, cy] =
    swatch.tagName === 'circle'
      ? [num('cx'), num('cy')]
      : swatch.tagName === 'line'
        ? [(num('x1') + num('x2')) / 2, num('y1')]
        : [num('x') + num('width') / 2, num('y') + num('height') / 2];
  swatch.setAttribute(SWATCH_ATTR, '');
  const doc = entry.ownerDocument;
  const ns = 'http://www.w3.org/2000/svg';
  for (const kind of ['hover', 'pinned'] as const) {
    const g = doc.createElementNS(ns, 'g');
    g.setAttribute(PIN_GLYPH_ATTR, kind);
    g.setAttribute('data-export-ignore', 'true');
    g.setAttribute('pointer-events', 'none');
    // Hidden without the stylesheet, so a host that drops it shows the dot.
    g.setAttribute('display', 'none');
    g.setAttribute(
      'transform',
      `translate(${cx},${cy})` +
        (kind === 'pinned' ? ` rotate(${PIN_TILT})` : '') +
        ` scale(${PIN_SCALE}) translate(-6,-7)`
    );
    const head = doc.createElementNS(ns, 'path');
    head.setAttribute('d', PIN_HEAD);
    head.setAttribute('fill', kind === 'pinned' ? color : 'none');
    head.setAttribute('stroke', color);
    head.setAttribute('stroke-width', '1.3');
    head.setAttribute('stroke-linejoin', 'round');
    const needle = doc.createElementNS(ns, 'path');
    needle.setAttribute('d', PIN_NEEDLE);
    needle.setAttribute('stroke', color);
    needle.setAttribute('stroke-width', kind === 'pinned' ? '1.6' : '1.3');
    needle.setAttribute('stroke-linecap', 'round');
    g.append(head, needle);
    entry.insertBefore(g, swatch.nextSibling);
  }
}

/** What lets go of each pinned entry, for Escape and the empty canvas. */
const releasers = new WeakMap<Element, () => void>();
const wiredHosts = new WeakSet<Element>();

/** Once per chart: the pin stylesheet, and Escape or a click on the empty
 *  canvas letting go of the pin. */
function wireSvg(svg: SVGSVGElement): void {
  // A chart redrawn into the same <svg> loses the sheet: put it back.
  if (!svg.querySelector(`:scope > style[${STYLE_ATTR}]`)) {
    const style = svg.ownerDocument.createElementNS(
      'http://www.w3.org/2000/svg',
      'style'
    );
    style.setAttribute(STYLE_ATTR, '');
    style.setAttribute('data-export-ignore', 'true');
    style.textContent = PIN_CSS;
    svg.append(style);
  }
  // Listeners live on the host, which outlives a redraw and also holds a
  // `*-legend-fixed` <svg> that sits beside the diagram's own (infra, c4,
  // mindmap, org, sitemap).
  const host = svg.parentElement ?? svg;
  if (wiredHosts.has(host)) return;
  wiredHosts.add(host);
  const letGo = (): void => {
    for (const e of host.querySelectorAll(`[${LEGEND_PINNED_ATTR}]`))
      releasers.get(e)?.();
  };
  // Escape works while focus is in the host, or nowhere in particular: a
  // redraw drops focus to <body>.
  const doc = svg.ownerDocument;
  const onKey = (event: KeyboardEvent): void => {
    if (!host.isConnected) {
      doc.removeEventListener('keydown', onKey);
      wiredHosts.delete(host);
      return;
    }
    if (event.key !== 'Escape') return;
    const active = doc.activeElement;
    if (!active || active === doc.body || host.contains(active)) letGo();
  };
  doc.addEventListener('keydown', onKey);
  // The empty canvas: any <svg> of the chart itself, or the background rect
  // a chart paints over it — the shared `dgmo-canvas-bg`, or a renderer's
  // own, marked with CANVAS_BG_ATTR.
  host.addEventListener('click', (event) => {
    const t = event.target as Element | null;
    if (
      t?.localName === 'svg' ||
      t?.classList.contains('dgmo-canvas-bg') ||
      t?.hasAttribute(CANVAS_BG_ATTR)
    )
      letGo();
  });
}

/** Marks an entry pinned, or not. The pin glyph shows by the style below. */
function markEntry(entry: Element, on: boolean): void {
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
}

/**
 * Makes one legend value pinnable: a click or Enter pins it as if the hover
 * stayed, and again lets it go. The pin outlives a redraw (it is held per
 * host, not per SVG) and comes back as an event once the chart is drawn.
 */
export function wireLegendPin(entryG: D3Sel, o: LegendPinOptions): void {
  const entry = entryG.node() as Element;
  const host = (): Element | null => hostOf(entry);
  const isPinned = (): boolean => entry.hasAttribute(LEGEND_PINNED_ATTR);
  const set = (on: boolean, hovering = true): void => {
    const h = host();
    const entries = [
      ...(entry
        .closest('.dgmo-legend')
        ?.querySelectorAll('[data-legend-entry]') ?? []),
    ];
    for (const e of entries) markEntry(e, false);
    if (h) {
      if (on) pins.set(h, { group: o.group, value: o.value });
      else pins.delete(h);
    }
    markEntry(entry, on);
    // The pointer is still over the value: the hover carries on.
    o.onHover?.(o.groupName, hovering ? o.value : null);
    dispatch(entry, o.group, on ? o.value : null);
  };
  const toggle = (): void => set(!isPinned());
  releasers.set(entry, () => set(false, false));
  drawPinGlyphs(entry, o.palette);
  const svg = rootSvgOf(entry);
  if (svg) wireSvg(svg);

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
    .on('mouseleave.pin', () => {
      const h = host();
      const p = h ? pins.get(h) : undefined;
      // Leaving a value goes back to the pin, if there is one.
      o.onHover?.(o.groupName, p?.group === o.group ? p.value : null);
    });
  // A pin held across a redraw is drawn again, and told once the chart is.
  const h = host();
  const held = h ? pins.get(h) : undefined;
  if (held?.group === o.group && held.value === o.value) {
    markEntry(entry, true);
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
  }
}
