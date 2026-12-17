// ============================================================
// Centralized legend D3 renderer
// Thin adapter: layout engine → D3 DOM
// ============================================================

import { tagAttrKey } from './tag-groups';
import { LEGEND_PILL_TOGGLE_CLASS } from './legend-constants';
import {
  LEGEND_HEIGHT,
  LEGEND_PILL_FONT_SIZE,
  LEGEND_DOT_R,
  LEGEND_ENTRY_FONT_SIZE,
  LEGEND_FADED_OPACITY,
  LEGEND_ENTRY_DOT_GAP,
  LEGEND_TOGGLE_DOT_R,
  LEGEND_TOGGLE_OFF_OPACITY,
  CONTROLS_ICON_PATH,
  measureLegendText,
  legendChromeColors,
} from './legend-constants';
import { computeLegendLayout } from './legend-layout';
import { valueRampStops } from '../palettes/color-utils';
import { FONT_FAMILY } from '../fonts';
import { FULL_TEXT_ATTR } from './full-text';
import { CHIP_H, wireLegendPin } from './legend-pin';
import type {
  LegendConfig,
  LegendState,
  LegendCallbacks,
  LegendHandle,
  LegendPalette,
  LegendLayout,
  LegendPillLayout,
  LegendCapsuleLayout,
  LegendControlLayout,
  ControlsGroupLayout,
  D3Sel,
} from './legend-types';

// Vertically center an SVG <text> by asking the renderer to do it, which is
// the only way that stays right in a font we did not choose.
//
// The legend centred by hand until 2026-08-09 — the alphabetic baseline plus
// an em offset — and the number was wrong twice over. It was 0.32em until
// 2026-08-07, copied from legend-svg.ts's pill formula (fontSize / 2 - 2 =
// 0.318em at 11px), which lands 0.044em short, so every legend label rode
// high beside its dot while the node labels around it, already centred with
// `central`, sat correctly. The same file put entry labels at fontSize / 2 - 1
// = 0.40em, so the screen and the export did not even agree with each other.
// Replacing both with Inter's true 0.3638em fixed the arithmetic and left the
// real problem: that number is exact only where Inter is the font that draws,
// and dgmo does not control that. FONT_FAMILY names Inter first and then falls
// back, so any host embedding a diagram without loading Inter — which the
// ecosystem docs site did until 2026-08-09, and which a site using the
// remark/Astro/Docusaurus wrappers may well do — was centring its legend
// labels by a constant belonging to a font that was not on the page.
//
// Measured 2026-08-09, label centre against dot centre, 0 is level:
//
//                            central     dy 0.3638em
//   Chromium, Inter loaded       0           +0.05
//   Chromium, Inter ABSENT       0           -0.95    <- what this buys
//   WebKit,   Inter loaded       0            0
//   WebKit,   Inter ABSENT       0           -0.56    <- what this buys
//   resvg 2.6.2                  0            0       (identical pixels)
//
// It does NOT fix non-Latin labels, which is worth writing down because it is
// the plausible-sounding reason to reach for this and it is wrong. A baseline
// is computed from the FIRST AVAILABLE FONT, not per glyph — so with Inter
// loaded, 日本語 measured +0.05 in Chromium exactly like "Client", though Inter
// has no CJK and a fallback face drew every character. resvg agrees: Japanese
// and Devanagari came out identical under both approaches.
//
// `central` (midpoint of ascender and descender), never `middle`, which is the
// baseline plus half the x-height and sits noticeably low. Safe in the desktop
// app too: boxes-and-lines and raci node labels have centred this way all along
// with no compensating offset, and a WKWebView that dropped the attribute would
// put every one of them half a line low.
function centerText(sel: D3Sel): D3Sel {
  return sel.attr('dominant-baseline', 'central');
}

// ── Main renderer ───────────────────────────────────────────

export function renderLegendD3(
  container: D3Sel,
  config: LegendConfig,
  state: LegendState,
  palette: LegendPalette,
  isDark: boolean,
  callbacks?: LegendCallbacks,
  containerWidth?: number
): LegendHandle {
  const width = containerWidth ?? parseFloat(container.attr('width') || '800');
  let currentState = { ...state };
  let currentLayout: LegendLayout;

  const legendG = container
    .append('g')
    .attr('class', 'dgmo-legend')
    .attr('data-legend-title-relation', config.position.titleRelation)
    .attr(
      'data-legend-capsule-addon-width',
      String(config.capsulePillAddonWidth ?? 0)
    );
  // The frame directives (#1838), stamped so a consumer that re-renders this
  // legend from the DOM (the app's export fast path) can carry them (#2014).
  // Written only when set, so a legend without them is unchanged.
  if (config.keyStyle) legendG.attr('data-legend-key-style', config.keyStyle);
  if (config.align && config.align !== 'left')
    legendG.attr('data-legend-align', config.align);

  function render() {
    currentLayout = computeLegendLayout(config, currentState, width);
    legendG.selectAll('*').remove();
    // A redraw draws its own hint line.
    legendG.each(function () {
      this.parentElement
        ?.querySelectorAll(':scope > .dgmo-legend-hint')
        .forEach((el: Element) => el.remove());
    });

    if (currentLayout.height === 0) return;

    // Set active attribute on container
    if (currentState.activeGroup) {
      legendG.attr('data-legend-active', tagAttrKey(currentState.activeGroup));
    } else {
      legendG.attr('data-legend-active', null);
    }

    const { groupBg, pillBorder } = legendChromeColors(palette, isDark);
    const interactive = config.mode !== 'export';

    // The extent the groups were laid out across, for the frame to put on
    // its edge (#1838). Controls are not counted: they ride the far edge.
    const items = currentLayout.rows.flatMap((row) =>
      row.items.filter((it) => 'groupName' in it)
    );
    if (items.length) {
      legendG
        .attr('data-legend-left', Math.min(...items.map((it) => it.x)))
        .attr(
          'data-legend-right',
          Math.max(...items.map((it) => it.x + it.width))
        );
    }

    // Render active capsule
    if (currentLayout.activeCapsule) {
      renderCapsule(
        legendG,
        currentLayout.activeCapsule,
        palette,
        groupBg,
        pillBorder,
        isDark,
        interactive,
        callbacks,
        config.keyStyle,
        config.pin
          ? {
              // Beside the legend, not in it: a hidden line of text inside
              // `.dgmo-legend` would count in whatever measures the legend.
              legendG: container,
              hintX: currentLayout.activeCapsule.x,
              hintY: currentLayout.height + CHIP_H / 2 + 4,
              noun: config.hintNoun ?? 'item',
              hint: config.hint !== false,
              palette,
            }
          : undefined
      );
    }

    // Render collapsed pills
    for (const pill of currentLayout.pills) {
      renderPill(legendG, pill, palette, groupBg, interactive, callbacks);
    }

    // Render controls group (gear pill / capsule)
    if (currentLayout.controlsGroup) {
      renderControlsGroup(
        legendG,
        currentLayout.controlsGroup,
        palette,
        groupBg,
        pillBorder,
        callbacks,
        config
      );
    }

    // Render controls
    for (const ctrl of currentLayout.controls) {
      renderControl(
        legendG,
        ctrl,
        palette,
        groupBg,
        pillBorder,
        isDark,
        config.controls
      );
    }

    if (interactive) restorePillFocus(legendG.node());
  }

  render();

  return {
    setState(newState: LegendState) {
      currentState = { ...newState };
      render();
    },
    destroy() {
      legendG.remove();
    },
    getHeight() {
      return currentLayout?.height ?? 0;
    },
    getLayout() {
      return currentLayout;
    },
  };
}

// ── Keyboard ────────────────────────────────────────────────

/**
 * Makes a tag-group pill reachable by Tab and operable by Enter or Space
 * (#1060). Before, only a mouse could switch the active tag group, so a
 * keyboard user never reached any group but the active one — nor its swimlane
 * ("Group by") icon, which is drawn on the active pill only.
 *
 * The target is the pill's own rect, not its `<g>`: the active capsule's `<g>`
 * holds entries and, on gantt/kanban/timeline, the swimlane button, and a
 * button must not contain another control.
 *
 * A key press dispatches a real bubbling click on the rect. Most charts toggle
 * groups in the APP, by a click listener that looks for `[data-legend-group]`
 * (org, family, map, sequence, c4, …), and the rest through `onGroupToggle` on
 * the `<g>`; one synthetic click reaches both without dgmo knowing which.
 *
 * The toggle usually redraws the legend, which removes the focused rect and
 * drops focus to the page. So the press first records which pill it was, and
 * the next legend drawn in the same host hands focus back to it — see
 * `restorePillFocus`. The record is not cleared when the pill is still in the
 * page after the click: an app redraw has simply not happened yet.
 */
function wireGroupToggleKeys(
  target: D3Sel,
  groupName: string,
  isActive: boolean
): void {
  target
    .classed(LEGEND_PILL_TOGGLE_CLASS, true)
    .attr('role', 'button')
    .attr('tabindex', '0')
    .attr('aria-label', groupName)
    .attr('aria-pressed', isActive ? 'true' : 'false')
    .on('keydown', (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      const el = event.currentTarget as Element;
      const view = el.ownerDocument.defaultView;
      if (!view) return;
      const host = legendHost(el);
      pendingPillFocus = host ? { host, label: groupName } : null;
      el.dispatchEvent(new view.MouseEvent('click', { bubbles: true }));
    });
}

/**
 * The pill a key press toggled, waiting for the redraw that follows (#1060).
 *
 * Who redraws varies. dgmo does it inside the click for gantt, kanban and
 * timeline; the app does it for most charts, from its own click listener and
 * a React render, so after the key handler has returned. Restoring focus where
 * the legend is drawn covers both without knowing which.
 */
let pendingPillFocus: { host: Element; label: string } | null = null;

/**
 * The element that outlives a redraw: the parent of the outermost `<svg>`. A
 * re-render replaces the svg, never the container the app or caller owns.
 */
function legendHost(el: Element): Element | null {
  let svg = (el as SVGElement).ownerSVGElement;
  while (svg?.ownerSVGElement) svg = svg.ownerSVGElement;
  return svg?.parentElement ?? null;
}

/**
 * Hands focus back to the pill a key press toggled, once a legend in the same
 * host draws a pill of that name. Only while focus is lost to the page: if the
 * user has moved on to anything else, the redraw does not take focus from it.
 */
function restorePillFocus(root: Element | null): void {
  const pending = pendingPillFocus;
  if (!pending || !root || !pending.host.contains(root)) return;
  const doc = root.ownerDocument;
  if (doc.activeElement && doc.activeElement !== doc.body) return;
  for (const el of root.querySelectorAll<SVGElement>(
    `.${LEGEND_PILL_TOGGLE_CLASS}`
  )) {
    if (el.getAttribute('aria-label') === pending.label) {
      pendingPillFocus = null;
      el.focus();
      return;
    }
  }
}

// ── Capsule (active group) ──────────────────────────────────

function renderCapsule(
  parent: D3Sel,
  capsule: LegendCapsuleLayout,
  palette: LegendPalette,
  groupBg: string,
  pillBorder: string,
  isDark: boolean,
  interactive: boolean,
  callbacks?: LegendCallbacks,
  keyStyle?: 'box' | 'pill',
  pin?: EntryPin
): void {
  const g = parent
    .append('g')
    .attr('transform', `translate(${capsule.x},${capsule.y})`)
    .attr('data-legend-group', tagAttrKey(capsule.groupName));

  if (!interactive) {
    if (keyStyle) drawKeyFrame(g, capsule, keyStyle, groupBg, pillBorder);
    renderStaticKey(g, capsule, palette, isDark, callbacks);
    return;
  }
  g.style('cursor', 'pointer');

  // Outer capsule background
  g.append('rect')
    .attr('width', capsule.width)
    .attr('height', capsule.height)
    .attr('rx', LEGEND_HEIGHT / 2)
    .attr('fill', groupBg);

  // Inner pill
  const pill = capsule.pill;
  const pillRect = g
    .append('rect')
    .attr('x', pill.x)
    .attr('y', pill.y)
    .attr('width', pill.width)
    .attr('height', pill.height)
    .attr('rx', pill.height / 2)
    .attr('fill', palette.bg);
  if (interactive) wireGroupToggleKeys(pillRect, capsule.groupName, true);

  // Pill border
  g.append('rect')
    .attr('x', pill.x)
    .attr('y', pill.y)
    .attr('width', pill.width)
    .attr('height', pill.height)
    .attr('rx', pill.height / 2)
    .attr('fill', 'none')
    .attr('stroke', pillBorder)
    .attr('stroke-width', 0.75);

  // Pill text
  g.append('text')
    .attr('x', pill.x + pill.width / 2)
    .attr('y', LEGEND_HEIGHT / 2)
    .attr('text-anchor', 'middle')
    .call(centerText)
    .attr('font-size', LEGEND_PILL_FONT_SIZE)
    .attr('font-weight', 'normal')
    .attr('fill', palette.text)
    .attr('pointer-events', 'none')
    .attr('font-family', FONT_FAMILY)
    .attr(
      FULL_TEXT_ATTR,
      pill.displayName !== undefined ? capsule.groupName : null
    )
    .text(pill.displayName ?? capsule.groupName);

  renderGradientRamp(g, capsule, palette, isDark);
  renderEntries(g, capsule, palette, true, callbacks, pin);

  // Click handler on pill
  if (callbacks?.onGroupToggle) {
    const cb = callbacks.onGroupToggle;
    const name = capsule.groupName;
    g.on('click', () => cb(name));
  }

  // Post-render callback for chart-specific addons
  if (callbacks?.onGroupRendered) {
    callbacks.onGroupRendered(capsule.groupName, g, true);
  }
}

/**
 * The export-mode view of the active group: a plain key (#1826). The layout
 * engine already dropped the pill, the row cap and truncation
 * (`buildStaticKeyLayout`); this draws no capsule, no pill and no button, and
 * runs no `onGroupRendered` addon — those are the preview's switches (gantt's
 * swimlane toggle, org's eye). Entries keep their `data-legend-entry` /
 * `data-series-name` attributes, which baked embed hover pairs against.
 */
/** Padding between a framed static key and its frame (#1838). */
const KEY_FRAME_PAD = 6;

/**
 * The author's frame round a static key (#1838): `legend-box` draws a
 * hairline box, `legend-pill` a faint rounded band. Neither carries the app's
 * group button, so neither reads as something to press.
 */
function drawKeyFrame(
  g: D3Sel,
  capsule: LegendCapsuleLayout,
  style: 'box' | 'pill',
  groupBg: string,
  pillBorder: string
): void {
  const h = capsule.height;
  g.append('rect')
    .attr('class', `dgmo-legend-key-${style}`)
    .attr('x', -KEY_FRAME_PAD)
    .attr('y', 0)
    .attr('width', capsule.width + KEY_FRAME_PAD * 2)
    .attr('height', h)
    .attr('rx', style === 'pill' ? Math.min(h / 2, LEGEND_HEIGHT / 2) : 3)
    .attr('fill', style === 'pill' ? groupBg : 'none')
    .attr('stroke', pillBorder)
    .attr('stroke-width', style === 'pill' ? 0.5 : 0.75);
}

function renderStaticKey(
  g: D3Sel,
  capsule: LegendCapsuleLayout,
  palette: LegendPalette,
  isDark: boolean,
  callbacks?: LegendCallbacks
): void {
  // The group's name, as a caption rather than a pill: a tag group's name says
  // what its colours mean, and a ramp is unreadable without its metric's name.
  if (capsule.gradient || capsule.pill.width > 0) {
    g.append('text')
      .attr('x', capsule.pill.x)
      .attr('y', LEGEND_HEIGHT / 2)
      .call(centerText)
      .attr('font-size', LEGEND_PILL_FONT_SIZE)
      .attr('font-weight', 'normal')
      .attr('fill', palette.text)
      .attr('font-family', FONT_FAMILY)
      .attr(
        FULL_TEXT_ATTR,
        capsule.pill.displayName !== undefined ? capsule.groupName : null
      )
      .text(capsule.pill.displayName ?? capsule.groupName);
  }
  renderGradientRamp(g, capsule, palette, isDark);
  renderEntries(g, capsule, palette, false, callbacks);
}

/** Continuous ramp (choropleth group): min | gradient | max, in place of dots. */
function renderGradientRamp(
  g: D3Sel,
  capsule: LegendCapsuleLayout,
  palette: LegendPalette,
  isDark: boolean
): void {
  if (capsule.gradient) {
    const gr = capsule.gradient;
    const gradId = `dgmo-legend-ramp-${tagAttrKey(capsule.groupName).replace(/[^a-z0-9]+/g, '-')}`;
    const def = g.append('defs').append('linearGradient').attr('id', gradId);
    // Sample the SAME ramp the fills use (direct = 2 endpoints; a group with
    // its own stops — heatmap's ramp, a diverging ramp — draws those), so the
    // legend matches what it keys.
    for (const stop of gr.stops ??
      valueRampStops(gr.low, gr.high, { isDark })) {
      def
        .append('stop')
        .attr('offset', `${stop.offset * 100}%`)
        .attr('stop-color', stop.color);
    }
    g.append('text')
      .attr('x', gr.minX)
      .attr('y', gr.textY)
      .call(centerText)
      .attr('font-size', LEGEND_ENTRY_FONT_SIZE)
      .attr('fill', palette.textMuted)
      .attr('pointer-events', 'none')
      .attr('font-family', FONT_FAMILY)
      .text(gr.minText);
    // Class + raw min/max so the app can scrub the ramp (x → value) and
    // highlight the regions whose score lands near the cursor.
    g.append('rect')
      .attr('class', 'dgmo-legend-gradient-ramp')
      .attr('data-ramp-min', gr.min)
      .attr('data-ramp-max', gr.max)
      .attr('x', gr.rampX)
      .attr('y', gr.rampY)
      .attr('width', gr.rampW)
      .attr('height', gr.rampH)
      .attr('rx', 2)
      .attr('fill', `url(#${gradId})`);
    g.append('text')
      .attr('x', gr.maxX)
      .attr('y', gr.textY)
      .call(centerText)
      .attr('font-size', LEGEND_ENTRY_FONT_SIZE)
      .attr('fill', palette.textMuted)
      .attr('pointer-events', 'none')
      .attr('font-family', FONT_FAMILY)
      .text(gr.maxText);
  }
}

/** What a legend that pins its values needs besides the entry (#2963). */
type EntryPin = Pick<
  Parameters<typeof wireLegendPin>[1],
  'legendG' | 'hintX' | 'hintY' | 'noun' | 'hint' | 'palette'
>;

/** Entry dots + labels. */
function renderEntries(
  g: D3Sel,
  capsule: LegendCapsuleLayout,
  palette: LegendPalette,
  interactive: boolean,
  callbacks?: LegendCallbacks,
  pin?: EntryPin
): void {
  for (const entry of capsule.entries) {
    const entryG = g
      .append('g')
      .attr('data-legend-entry', entry.value.toLowerCase())
      .attr('data-series-name', entry.value);
    if (interactive) entryG.style('cursor', 'pointer');

    // Transparent hit-rect spanning the whole entry so hover/click land on the
    // full pill area, not only the dot/text glyphs. Same numbers the string
    // emitter uses (legend-svg.ts) — the shared layout engine already computed
    // the entry's box, so this needs no getBBox() and works under jsdom.
    if (entry.width != null) {
      entryG
        .append('rect')
        .attr('data-legend-hit', '')
        .attr('x', entry.x)
        .attr('y', entry.y)
        .attr('width', entry.width)
        .attr('height', LEGEND_HEIGHT)
        .attr('fill', 'transparent');
    }

    if (entry.mark === 'bar')
      entryG
        .append('rect')
        .attr('x', entry.dotCx - LEGEND_DOT_R)
        .attr('y', entry.dotCy - LEGEND_DOT_R)
        .attr('width', LEGEND_DOT_R * 2)
        .attr('height', LEGEND_DOT_R * 2)
        .attr('rx', 1)
        .attr('fill', entry.color);
    else if (entry.mark === 'line')
      entryG
        .append('line')
        .attr('x1', entry.dotCx - LEGEND_DOT_R - 1)
        .attr('x2', entry.dotCx + LEGEND_DOT_R + 1)
        .attr('y1', entry.dotCy)
        .attr('y2', entry.dotCy)
        .attr('stroke', entry.color)
        .attr('stroke-width', 2.5)
        .attr('stroke-linecap', 'round');
    else
      entryG
        .append('circle')
        .attr('cx', entry.dotCx)
        .attr('cy', entry.dotCy)
        .attr('r', LEGEND_DOT_R)
        .attr('fill', entry.color);

    const entryText = entryG
      .append('text')
      .attr('x', entry.textX)
      .attr('y', entry.textY)
      .call(centerText)
      .attr('font-size', LEGEND_ENTRY_FONT_SIZE)
      .attr('fill', palette.textMuted)
      .attr('font-family', FONT_FAMILY)
      .attr(
        FULL_TEXT_ATTR,
        entry.displayValue !== undefined ? (entry.label ?? entry.value) : null
      )
      .text(entry.displayValue ?? entry.label ?? entry.value);
    // The value's treatments are drawn on its entry (#2964).
    const t = entry.treatments;
    if (t?.includes('bold')) entryText.attr('font-weight', 'bold');
    if (t?.includes('struck'))
      entryText.attr('text-decoration', 'line-through');
    if (t?.includes('faded')) entryG.attr('opacity', LEGEND_FADED_OPACITY);

    // Entry hover callback for chart-level highlighting
    if (callbacks?.onEntryHover) {
      const groupName = capsule.groupName;
      const entryValue = entry.value;
      const onHover = callbacks.onEntryHover;
      entryG
        .on('mouseenter', () => onHover(groupName, entryValue))
        .on('mouseleave', () => onHover(groupName, null));
    }
    // One legend rule (#2963): a click pins the value, and the hint says so.
    if (pin && interactive)
      wireLegendPin(entryG, {
        ...pin,
        group: tagAttrKey(capsule.groupName),
        groupName: capsule.groupName,
        value: entry.value,
        onHover: callbacks?.onEntryHover,
      });
  }
}

// ── Collapsed pill ──────────────────────────────────────────

function renderPill(
  parent: D3Sel,
  pill: LegendPillLayout,
  palette: LegendPalette,
  groupBg: string,
  interactive: boolean,
  callbacks?: LegendCallbacks
): void {
  // Collapsed tag-group pills are hidden in export mode
  // (`LegendConfig.mode === 'export'`) — the layout engine filters them
  // in `computeLegendLayout`. See
  // tech-spec-hide-inactive-tag-pills-in-exports.md.
  const g = parent
    .append('g')
    .attr('transform', `translate(${pill.x},${pill.y})`)
    .attr('data-legend-group', tagAttrKey(pill.groupName))
    .style('cursor', 'pointer');

  const pillRect = g
    .append('rect')
    .attr('width', pill.width)
    .attr('height', pill.height)
    .attr('rx', pill.height / 2)
    .attr('fill', groupBg);
  if (interactive) wireGroupToggleKeys(pillRect, pill.groupName, false);

  // The name stays centred in its own room; an addon follows it (#3045).
  g.append('text')
    .attr('x', (pill.width - (pill.addonWidth ?? 0)) / 2)
    .attr('y', pill.height / 2)
    .attr('text-anchor', 'middle')
    .call(centerText)
    .attr('font-size', LEGEND_PILL_FONT_SIZE)
    .attr('font-weight', 'normal')
    .attr('fill', palette.textMuted)
    .attr('pointer-events', 'none')
    .attr('font-family', FONT_FAMILY)
    .attr(
      FULL_TEXT_ATTR,
      pill.displayName !== undefined ? pill.groupName : null
    )
    .text(pill.displayName ?? pill.groupName);

  if (callbacks?.onGroupToggle) {
    const cb = callbacks.onGroupToggle;
    const name = pill.groupName;
    g.on('click', () => cb(name));
  }

  if (callbacks?.onGroupRendered) {
    callbacks.onGroupRendered(pill.groupName, g, false);
  }
}

// ── Control (right-aligned) ─────────────────────────────────

function renderControl(
  parent: D3Sel,
  ctrl: LegendControlLayout,
  palette: LegendPalette,
  _groupBg: string,
  pillBorder: string,
  _isDark: boolean,
  configControls?: LegendConfig['controls']
): void {
  const g = parent
    .append('g')
    .attr('transform', `translate(${ctrl.x},${ctrl.y})`)
    .attr('data-legend-control', ctrl.id)
    .style('cursor', 'pointer');

  if (ctrl.exportBehavior === 'strip') {
    g.attr('data-export-ignore', 'true');
  }

  // Outline pill style for controls
  g.append('rect')
    .attr('width', ctrl.width)
    .attr('height', ctrl.height)
    .attr('rx', ctrl.height / 2)
    .attr('fill', 'none')
    .attr('stroke', pillBorder)
    .attr('stroke-width', 0.75);

  // Icon + label
  let textX = ctrl.width / 2;
  if (ctrl.icon && ctrl.label) {
    // Icon on left, label on right
    const iconG = g
      .append('g')
      .attr('transform', `translate(8,${(ctrl.height - 14) / 2})`);
    iconG.html(ctrl.icon);
    textX =
      8 +
      14 +
      LEGEND_ENTRY_DOT_GAP +
      measureLegendText(ctrl.label, LEGEND_PILL_FONT_SIZE) / 2;
  }

  if (ctrl.label) {
    g.append('text')
      .attr('x', textX)
      .attr('y', ctrl.height / 2)
      .attr('text-anchor', 'middle')
      .call(centerText)
      .attr('font-size', LEGEND_PILL_FONT_SIZE)
      .attr('font-weight', 'normal')
      .attr('fill', palette.textMuted)
      .attr('pointer-events', 'none')
      .attr('font-family', FONT_FAMILY)
      .text(ctrl.label);
  }

  // Children (e.g., speed badges)
  if (ctrl.children) {
    let cx = ctrl.width + 4;
    for (const child of ctrl.children) {
      const childG = g
        .append('g')
        .attr('transform', `translate(${cx},0)`)
        .style('cursor', 'pointer');

      childG
        .append('rect')
        .attr('width', child.width)
        .attr('height', ctrl.height)
        .attr('rx', ctrl.height / 2)
        .attr(
          'fill',
          child.isActive ? (palette.primary ?? palette.text) : 'none'
        )
        .attr('stroke', pillBorder)
        .attr('stroke-width', 0.75);

      childG
        .append('text')
        .attr('x', child.width / 2)
        .attr('y', ctrl.height / 2)
        .attr('text-anchor', 'middle')
        .call(centerText)
        .attr('font-size', LEGEND_ENTRY_FONT_SIZE)
        .attr('fill', child.isActive ? palette.bg : palette.textMuted)
        .attr('font-family', FONT_FAMILY)
        .text(child.label);

      // Click handler for child
      const configCtrl = configControls?.find((c) => c.id === ctrl.id);
      const configChild = configCtrl?.children?.find((c) => c.id === child.id);
      if (configChild?.onClick) {
        const onClick = configChild.onClick;
        childG.on('click', () => onClick());
      }

      cx += child.width + 4;
    }
  }

  // Click handler
  const configCtrl = configControls?.find((c) => c.id === ctrl.id);
  if (configCtrl?.onClick) {
    const onClick = configCtrl.onClick;
    g.on('click', () => onClick());
  }
}

// ── Controls group (gear pill / capsule) ───────────────────

function renderControlsGroup(
  parent: D3Sel,
  layout: ControlsGroupLayout,
  palette: LegendPalette,
  groupBg: string,
  pillBorder: string,
  callbacks?: LegendCallbacks,
  config?: LegendConfig
): void {
  const g = parent
    .append('g')
    .attr('transform', `translate(${layout.x},${layout.y})`)
    .attr('data-legend-controls', layout.expanded ? 'expanded' : 'collapsed')
    .attr('data-export-ignore', 'true')
    .style('cursor', 'pointer');

  if (!layout.expanded) {
    // Collapsed: gear pill. Subtle stroke so the affordance reads
    // even when the pill sits alone on an empty canvas (PERT, etc.) —
    // a fill-only pill blends into bg and looks like nothing.
    g.append('rect')
      .attr('width', layout.width)
      .attr('height', layout.height)
      .attr('rx', layout.height / 2)
      .attr('fill', groupBg)
      .attr('stroke', pillBorder)
      .attr('stroke-width', 0.75);

    // Gear icon centered
    const iconSize = 14;
    const iconX = (layout.width - iconSize) / 2;
    const iconY = (layout.height - iconSize) / 2;
    g.append('path')
      .attr('d', CONTROLS_ICON_PATH)
      .attr('transform', `translate(${iconX},${iconY})`)
      .attr('fill', palette.textMuted)
      .attr('fill-rule', 'evenodd')
      .attr('pointer-events', 'none');

    if (callbacks?.onControlsExpand) {
      const cb = callbacks.onControlsExpand;
      g.on('click', () => cb());
    }
  } else {
    // Expanded: capsule with gear pill + toggle entries
    const pill = layout.pill;

    // Outer capsule background
    g.append('rect')
      .attr('width', layout.width)
      .attr('height', layout.height)
      .attr('rx', LEGEND_HEIGHT / 2)
      .attr('fill', groupBg);

    // Inner gear pill
    const pillG = g
      .append('g')
      .attr('class', 'controls-gear-pill')
      .style('cursor', 'pointer');

    pillG
      .append('rect')
      .attr('x', pill.x)
      .attr('y', pill.y)
      .attr('width', pill.width)
      .attr('height', pill.height)
      .attr('rx', pill.height / 2)
      .attr('fill', palette.bg);

    pillG
      .append('rect')
      .attr('x', pill.x)
      .attr('y', pill.y)
      .attr('width', pill.width)
      .attr('height', pill.height)
      .attr('rx', pill.height / 2)
      .attr('fill', 'none')
      .attr('stroke', pillBorder)
      .attr('stroke-width', 0.75);

    // Gear icon inside pill
    const iconSize = 14;
    const iconX = pill.x + (pill.width - iconSize) / 2;
    const iconY = pill.y + (pill.height - iconSize) / 2;
    pillG
      .append('path')
      .attr('d', CONTROLS_ICON_PATH)
      .attr('transform', `translate(${iconX},${iconY})`)
      .attr('fill', palette.text)
      .attr('fill-rule', 'evenodd')
      .attr('pointer-events', 'none');

    // Click on gear pill collapses
    if (callbacks?.onControlsExpand) {
      const cb = callbacks.onControlsExpand;
      pillG.on('click', (event: Event) => {
        event.stopPropagation();
        cb();
      });
    }

    // Toggle entries
    const toggles = config?.controlsGroup?.toggles ?? [];
    for (const tl of layout.toggles) {
      const toggle = toggles.find((t) => t.id === tl.id);
      const entryG = g
        .append('g')
        .attr('data-controls-toggle', tl.id)
        .style('cursor', 'pointer');

      if (tl.active) {
        // Filled dot
        entryG
          .append('circle')
          .attr('cx', tl.dotCx)
          .attr('cy', tl.dotCy)
          .attr('r', LEGEND_TOGGLE_DOT_R)
          .attr('fill', palette.primary ?? palette.text);
      } else {
        // Hollow dot
        entryG
          .append('circle')
          .attr('cx', tl.dotCx)
          .attr('cy', tl.dotCy)
          .attr('r', LEGEND_TOGGLE_DOT_R)
          .attr('fill', 'none')
          .attr('stroke', palette.textMuted)
          .attr('stroke-width', 1);
      }

      // Label
      entryG
        .append('text')
        .attr('x', tl.textX)
        .attr('y', tl.textY)
        .call(centerText)
        .attr('font-size', LEGEND_ENTRY_FONT_SIZE)
        .attr('fill', palette.textMuted)
        .attr('opacity', tl.active ? 1 : LEGEND_TOGGLE_OFF_OPACITY)
        .attr('font-family', FONT_FAMILY)
        .text(tl.label);

      // Click on toggle entry
      if (callbacks?.onControlsToggle && toggle) {
        const cb = callbacks.onControlsToggle;
        const id = tl.id;
        const newActive = !tl.active;
        entryG.on('click', (event: Event) => {
          event.stopPropagation();
          cb(id, newActive);
        });
      }
    }
  }
}
