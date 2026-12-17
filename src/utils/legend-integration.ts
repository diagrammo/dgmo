// ============================================================
// Legend integration door (Story 110.6)
// ============================================================
//
// ~15 renderers hand-rolled the same `build LegendConfig + LegendState (+
// callbacks) → renderLegendD3(...)` integration, re-deriving the position
// default and the 7-positional-arg call each time. This door owns that
// assembly: a renderer creates its wrapper `<g>` and the legend's own data
// (groups, callbacks, any controls), then makes one call. The D3-vs-SVG choice
// (ECharts uses the SVG-string path) and the renderLegendD3 call convention live
// here, not at every call site.
//
// Output is byte-identical to the prior inline code: optional config/state
// fields are spread conditionally exactly as the renderers did, and the
// position default matches the value every D3 renderer used.

import { renderLegendD3 } from './legend-d3';
import { getMaxLegendReservedHeight } from './legend-layout';
import { frameAlign, type ChartFrame } from './chart-frame-parse';
import type {
  ControlsGroupConfig,
  D3Sel,
  LegendCallbacks,
  LegendConfig,
  LegendControl,
  LegendGroupData,
  LegendHandle,
  LegendMode,
  LegendPalette,
  LegendPosition,
} from './legend-types';

/** The default placement every D3 renderer used inline. */
const DEFAULT_POSITION: LegendPosition = {
  placement: 'top-center',
  titleRelation: 'below-title',
};

export interface IntegratedLegendOptions {
  /** Legend group data (often a single tag group; `[]` for controls-only legends). */
  groups: readonly LegendGroupData[];
  palette: LegendPalette;
  isDark: boolean;
  /** Container width passed through to layout (px). */
  width: number;
  mode: LegendMode;
  /** Defaults to top-center / below-title (the value all D3 renderers used). */
  position?: LegendPosition;
  /**
   * The chart's frame lines (#1838): `legend-align` / `align` set the row
   * edge, `legend-box` / `legend-pill` frame a static key. Left and bare
   * without it.
   */
  frame?: ChartFrame | undefined;
  activeGroup?: string | null;
  callbacks?: LegendCallbacks;
  // ── Optional config passthroughs (spread only when provided) ──
  controls?: LegendControl[];
  controlsGroup?: ControlsGroupConfig;
  controlsHost?: 'app' | 'inline';
  titleWidth?: number;
  pin?: boolean;
  hintNoun?: string;
  hint?: boolean;
  capsulePillAddonWidth?: number;
  pillAddonWidths?: Readonly<Record<string, number>>;
  showEmptyGroups?: boolean;
  showInactivePills?: boolean;
  // ── Optional state passthroughs ──
  hiddenAttributes?: Set<string>;
  controlsExpanded?: boolean;
}

/**
 * Build the legend config/state and render it into `container` (the renderer's
 * wrapper `<g>`). Returns the `LegendHandle` from `renderLegendD3`.
 */
function integratedLegendConfig(
  opts: Omit<IntegratedLegendOptions, 'palette' | 'isDark'>
): LegendConfig {
  return {
    groups: opts.groups,
    position: opts.position ?? DEFAULT_POSITION,
    mode: opts.mode,
    align: frameAlign(opts.frame, 'legend'),
    ...(opts.frame?.legendStyle !== undefined && {
      keyStyle: opts.frame.legendStyle,
    }),
    ...(opts.controls !== undefined && { controls: opts.controls }),
    ...(opts.controlsGroup !== undefined && {
      controlsGroup: opts.controlsGroup,
    }),
    ...(opts.controlsHost !== undefined && {
      controlsHost: opts.controlsHost,
    }),
    ...(opts.titleWidth !== undefined && { titleWidth: opts.titleWidth }),
    ...(opts.pin !== undefined && { pin: opts.pin }),
    ...(opts.hintNoun !== undefined && { hintNoun: opts.hintNoun }),
    ...(opts.hint !== undefined && { hint: opts.hint }),
    ...(opts.capsulePillAddonWidth !== undefined && {
      capsulePillAddonWidth: opts.capsulePillAddonWidth,
    }),
    ...(opts.pillAddonWidths !== undefined && {
      pillAddonWidths: opts.pillAddonWidths,
    }),
    ...(opts.showEmptyGroups !== undefined && {
      showEmptyGroups: opts.showEmptyGroups,
    }),
    ...(opts.showInactivePills !== undefined && {
      showInactivePills: opts.showInactivePills,
    }),
  };
}

/**
 * Build the legend config/state and render it into `container` (the renderer's
 * wrapper `<g>`). Returns the `LegendHandle` from `renderLegendD3`.
 */
export function renderIntegratedLegend(
  container: D3Sel,
  opts: IntegratedLegendOptions
): LegendHandle {
  return renderLegendD3(
    container,
    integratedLegendConfig(opts),
    {
      activeGroup: opts.activeGroup ?? null,
      ...(opts.hiddenAttributes !== undefined && {
        hiddenAttributes: opts.hiddenAttributes,
      }),
      ...(opts.controlsExpanded !== undefined && {
        controlsExpanded: opts.controlsExpanded,
      }),
    },
    opts.palette,
    opts.isDark,
    opts.callbacks,
    opts.width
  );
}

/**
 * The height to reserve for a legend `renderIntegratedLegend` will draw with
 * the same options: the tallest it gets under any group a click can make
 * active, wrapped rows included (#2572). A renderer that reserves a fixed
 * LEGEND_HEIGHT draws every wrapped row over its diagram.
 */
export function integratedLegendHeight(
  opts: Omit<IntegratedLegendOptions, 'palette' | 'isDark'>
): number {
  return getMaxLegendReservedHeight(integratedLegendConfig(opts), opts.width);
}

/** Marks an interactive swimlane icon, so a re-render can find it again. */
const SWIMLANE_TOGGLE_CLASS = 'dgmo-swimlane-toggle';

/**
 * Wires a legend pill's swimlane ("Group by") icon (#952). Before, the icon
 * took only a click and was named only by a hover `<title>`, so Tab never
 * reached it and a screen reader had nothing to call it.
 *
 * Every icon gets the `<title>` and the click. Only an `interactive` one — a
 * render whose caller can act on the toggle — is also a button: focusable,
 * named, pressed or not, with Enter or Space doing what a click does. A static
 * render (export, docs embed) stays inert, so it never announces a control
 * that does nothing.
 */
export function wireSwimlaneToggle(
  iconEl: D3Sel,
  groupName: string,
  isActive: boolean,
  interactive: boolean,
  activate: () => void
): void {
  const label = `Group by ${groupName}`;
  iconEl.append('title').text(label);
  iconEl.style('cursor', 'pointer').on('click', (event: Event) => {
    event.stopPropagation();
    activate();
  });
  if (!interactive) return;
  iconEl
    .classed(SWIMLANE_TOGGLE_CLASS, true)
    .attr('role', 'button')
    .attr('tabindex', '0')
    .attr('aria-label', label)
    .attr('aria-pressed', isActive ? 'true' : 'false')
    .on('keydown', (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      activate();
    });
}

/**
 * Runs `render`, which replaces `container`'s chart, and puts keyboard focus
 * back on the swimlane toggle that held it before (#952). Enter on a toggle
 * re-renders the chart — the timeline itself, the app on its callback — and
 * without this the focused icon is removed, focus drops to the page, and the
 * new pressed state is never announced. A tag-group pill restores its own
 * focus where the legend is drawn (`legend-d3.ts`), since the app often
 * redraws after this would have returned.
 */
export function keepSwimlaneToggleFocus(
  container: Element,
  render: () => void
): void {
  const active = container.ownerDocument.activeElement;
  const label =
    active &&
    container.contains(active) &&
    active.classList.contains(SWIMLANE_TOGGLE_CLASS)
      ? active.getAttribute('aria-label')
      : null;
  render();
  if (label === null) return;
  for (const el of container.querySelectorAll<SVGElement>(
    `.${SWIMLANE_TOGGLE_CLASS}`
  )) {
    if (el.getAttribute('aria-label') === label) {
      el.focus();
      return;
    }
  }
}
