// Gantt hover highlight: every part that fades on hover, in one table.
//
// Every hover — a task, a milestone, a group, a lane, a legend entry, an era,
// a marker, a sprint, today, the critical path — fades every part below except
// the ones it names in `lit`. Restoring walks the same table, so a new kind of
// gantt part is added in one place and cannot fade without coming back.

import * as d3Selection from 'd3-selection';

type ChartG = d3Selection.Selection<SVGGElement, unknown, null, undefined>;
type Svg = d3Selection.Selection<SVGSVGElement, unknown, null, undefined>;
type El = d3Selection.Selection<Element, unknown, null, undefined>;

export const FADE_OPACITY = 0.1;

/**
 * Dependency arrows are drawn opaque in a colour mixed toward the ground, so
 * they read in an exported image as well as on hover (#1958). They used to sit
 * at half of a 50% mix — a quarter of the text's contrast — which was fine
 * while exports hid them and too faint once they became the default.
 */
export const DEP_ARROW_OPACITY = 1;

/** Opacity of a critical-path arrow while the critical path is shown. */
const CRITICAL_ARROW_OPACITY = 0.7;

const PARTS = {
  task: { root: 'chart', selector: '.gantt-task', rest: 1 },
  milestone: { root: 'chart', selector: '.gantt-milestone', rest: 1 },
  groupBar: {
    root: 'chart',
    selector: '.gantt-group-bar, .gantt-group-summary',
    rest: 1,
  },
  groupLabel: { root: 'svg', selector: '.gantt-group-label', rest: 1 },
  groupBand: {
    root: 'svg',
    selector: '.gantt-group-band-bg, .gantt-group-band-accent',
    rest: 1,
  },
  taskLabel: { root: 'svg', selector: '.gantt-task-label', rest: 1 },
  laneHeader: { root: 'svg', selector: '.gantt-lane-header', rest: 1 },
  laneBand: {
    root: 'svg',
    selector: '.gantt-lane-band-bg, .gantt-lane-band-accent',
    rest: 1,
  },
  laneBar: { root: 'chart', selector: '.gantt-lane-band-group', rest: 1 },
  depArrow: {
    root: 'chart',
    selector: '.gantt-dep-arrow, .gantt-dep-arrowhead',
    rest: DEP_ARROW_OPACITY,
  },
  marker: { root: 'chart', selector: '.gantt-marker-group', rest: 1 },
  era: { root: 'chart', selector: '.gantt-era-group', rest: 1 },
} as const;

export type GanttPart = keyof typeof PARTS;

/** Decides one element's opacity: true = rest, false = faded, a number = that. */
export type LitRule = (el: El) => boolean | number;

export type LitRules = Partial<Record<GanttPart, LitRule>>;

function eachPart(
  chartG: ChartG,
  svg: Svg,
  fn: (
    sel: d3Selection.Selection<Element, unknown, Element, unknown>,
    part: GanttPart
  ) => void
): void {
  for (const part of Object.keys(PARTS) as GanttPart[]) {
    const { root, selector } = PARTS[part];
    const sel =
      root === 'chart'
        ? chartG.selectAll<Element, unknown>(selector)
        : svg.selectAll<Element, unknown>(selector);
    fn(sel, part);
  }
}

/** Fade every gantt part except what `lit` keeps. */
export function fadeGantt(chartG: ChartG, svg: Svg, lit: LitRules = {}): void {
  eachPart(chartG, svg, (sel, part) => {
    const rule = lit[part];
    if (!rule) {
      sel.attr('opacity', FADE_OPACITY);
      return;
    }
    const rest = PARTS[part].rest;
    sel.each(function () {
      const el = d3Selection.select<Element, unknown>(this);
      const v = rule(el);
      el.attr('opacity', v === true ? rest : v === false ? FADE_OPACITY : v);
    });
  });
}

/** Every gantt part back at its resting opacity. */
function restAll(chartG: ChartG, svg: Svg): void {
  eachPart(chartG, svg, (sel, part) => {
    sel.attr('opacity', PARTS[part].rest);
  });
}

/** Lit when the element's `attr` equals `value`. */
export function byAttr(attr: string, value: string): LitRule {
  return (el) => el.attr(attr) === value;
}

/** Lit when the element's `attr` is in `values`. */
export function attrIn(attr: string, values: ReadonlySet<string>): LitRule {
  return (el) => {
    const v = el.attr(attr);
    return v !== null && values.has(v);
  };
}

/** Keep every element of the part at rest. */
export const always: LitRule = () => true;

/** Show the critical path and fade the rest; remembered on the svg for later restores. */
export function applyCriticalPathHighlight(svg: Svg, chartG: ChartG): void {
  svg.attr('data-critical-path-active', 'true');
  const onPath = byAttr('data-critical-path', 'true');
  fadeGantt(chartG, svg, {
    task: onPath,
    taskLabel: onPath,
    depArrow: (el) => onPath(el) && CRITICAL_ARROW_OPACITY,
  });
}

/**
 * End a hover: back to the critical-path view if it is switched on,
 * otherwise every part at rest.
 */
export function resetHighlight(chartG: ChartG, svg: Svg): void {
  if (svg.attr('data-critical-path-active') === 'true') {
    applyCriticalPathHighlight(svg, chartG);
    return;
  }
  restAll(chartG, svg);
}
