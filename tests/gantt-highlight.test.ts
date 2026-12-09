import { describe, expect, it } from 'vitest';
import * as d3Selection from 'd3-selection';
import {
  DEP_ARROW_OPACITY,
  FADE_OPACITY,
  applyCriticalPathHighlight,
  byAttr,
  fadeGantt,
  resetHighlight,
} from '../src/gantt/highlight';

// One element per hover-fading class, chart parts inside the chart group and
// the label column on the svg, as the renderer draws them.
const CHART = [
  'gantt-task',
  'gantt-milestone',
  'gantt-group-bar',
  'gantt-group-summary',
  'gantt-lane-band-group',
  'gantt-dep-arrow',
  'gantt-dep-arrowhead',
  'gantt-marker-group',
  'gantt-era-group',
];
const SVG = [
  'gantt-group-label',
  'gantt-group-band-bg',
  'gantt-group-band-accent',
  'gantt-task-label',
  'gantt-lane-header',
  'gantt-lane-band-bg',
  'gantt-lane-band-accent',
];

function setup() {
  document.body.innerHTML = '';
  const svg = d3Selection.select(document.body).append('svg');
  const g = svg.append('g');
  for (const c of SVG) svg.append('g').attr('class', c);
  for (const c of CHART) g.append('g').attr('class', c);
  return { svg, g };
}

const opacityOf = (cls: string) =>
  document.querySelector(`.${cls}`)!.getAttribute('opacity');

const isArrow = (c: string) => c.startsWith('gantt-dep-arrow');

describe('gantt hover highlight', () => {
  it('fades every part when nothing is kept', () => {
    const { svg, g } = setup();
    fadeGantt(g, svg);
    for (const c of [...CHART, ...SVG]) {
      expect(opacityOf(c), c).toBe(String(FADE_OPACITY));
    }
  });

  it('restores every part it faded', () => {
    const { svg, g } = setup();
    fadeGantt(g, svg);
    resetHighlight(g, svg);
    for (const c of [...CHART, ...SVG]) {
      expect(opacityOf(c), c).toBe(String(isArrow(c) ? DEP_ARROW_OPACITY : 1));
    }
  });

  it('keeps what a rule lights and fades the rest', () => {
    const { svg, g } = setup();
    g.select('.gantt-task').attr('data-task-id', 't1');
    fadeGantt(g, svg, { task: byAttr('data-task-id', 't1') });
    expect(opacityOf('gantt-task')).toBe('1');
    expect(opacityOf('gantt-milestone')).toBe(String(FADE_OPACITY));
  });

  it('returns to the critical path, not to rest, while it is switched on', () => {
    const { svg, g } = setup();
    g.select('.gantt-task').attr('data-critical-path', 'true');
    applyCriticalPathHighlight(svg, g);
    fadeGantt(g, svg);
    resetHighlight(g, svg);
    expect(opacityOf('gantt-task')).toBe('1');
    expect(opacityOf('gantt-era-group')).toBe(String(FADE_OPACITY));
  });
});
