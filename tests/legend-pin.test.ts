/**
 * One legend rule across charts (#2963): hover lights, a click pins, and the
 * hint line under the legend says so. The pin is the legend's own, for every
 * chart that opts in with `pin`.
 */
import { describe, it, expect, vi } from 'vitest';
import { select } from 'd3-selection';
import { renderLegendD3 } from '../src/utils/legend-d3';
import { LEGEND_PIN_EVENT } from '../src/utils/legend-pin';
import type { LegendConfig } from '../src/utils/legend-types';

const palette = {
  bg: '#ffffff',
  surface: '#f0f0f0',
  text: '#333333',
  textMuted: '#888888',
};

const groups = [
  {
    name: 'Priority',
    entries: [
      { value: 'High', color: '#e53e3e' },
      { value: 'Low', color: '#38a169' },
    ],
  },
];

function draw(
  config: Partial<LegendConfig> = {},
  mode: 'preview' | 'export' = 'preview',
  onEntryHover?: (g: string, v: string | null) => void
): { svg: SVGSVGElement; host: HTMLElement; legend: SVGGElement } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const svg = select(host).append('svg').attr('width', 800).attr('height', 200);
  // Two marks the legend's value finds.
  svg.append('rect').attr('data-tag-priority', 'high');
  svg.append('rect').attr('data-tag-priority', 'high');
  svg.append('rect').attr('data-tag-priority', 'low');
  const g = svg.append('g');
  renderLegendD3(
    g,
    {
      groups,
      position: { placement: 'top-center', titleRelation: 'below-title' },
      mode,
      ...config,
    },
    { activeGroup: 'Priority' },
    palette,
    false,
    onEntryHover ? { onEntryHover } : undefined,
    800
  );
  return {
    svg: svg.node()!,
    host,
    legend: g.node()!,
  };
}

const entry = (el: Element, v: string): SVGGElement =>
  el.querySelector(`[data-legend-entry="${v}"]`)!;
const click = (el: Element, init: MouseEventInit = {}): void => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
};

describe('legend pin (#2963)', () => {
  it('does nothing unless the chart opts in', () => {
    const { svg } = draw();
    click(entry(svg, 'high'));
    expect(entry(svg, 'high').hasAttribute('data-legend-pinned')).toBe(false);
    expect(svg.querySelector('.dgmo-legend-hint')).toBeNull();
  });

  it('a click pins the value and tells whoever listens; a second click lets go', () => {
    const { svg } = draw({ pin: true });
    const heard: (string | null)[] = [];
    svg.addEventListener(LEGEND_PIN_EVENT, (e) =>
      heard.push((e as CustomEvent).detail.value)
    );
    click(entry(svg, 'high'));
    expect(entry(svg, 'high').getAttribute('data-legend-pinned')).toBe('true');
    expect(entry(svg, 'high').getAttribute('aria-pressed')).toBe('true');
    click(entry(svg, 'low'));
    expect(entry(svg, 'high').hasAttribute('data-legend-pinned')).toBe(false);
    expect(entry(svg, 'low').getAttribute('data-legend-pinned')).toBe('true');
    click(entry(svg, 'low'));
    expect(heard).toEqual(['high', 'low', null]);
  });

  it('the click does not reach the group toggle', () => {
    const { svg, host } = draw({ pin: true });
    const reached = vi.fn();
    host.addEventListener('click', reached);
    click(entry(svg, 'high'));
    expect(reached).not.toHaveBeenCalled();
  });

  it('Enter pins, and a chart that hears hover hears the pin', () => {
    const calls: [string, string | null][] = [];
    const { svg } = draw({ pin: true }, 'preview', (g, v) =>
      calls.push([g, v])
    );
    entry(svg, 'high').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(calls.at(-1)).toEqual(['Priority', 'High']);
    // Leaving the value goes back to the pin, not to nothing.
    entry(svg, 'low').dispatchEvent(new MouseEvent('mouseleave'));
    expect(calls.at(-1)).toEqual(['Priority', 'High']);
  });

  it('the hint names the value, counts its marks and says what a click does', () => {
    const { svg } = draw({ pin: true, hintNoun: 'task' });
    entry(svg, 'high').dispatchEvent(new MouseEvent('mouseenter'));
    const hint = svg.querySelector('.dgmo-legend-hint')!;
    expect((hint as SVGElement).style.display).not.toBe('none');
    expect(hint.textContent).toBe('High · 2 tasks. Click to keep them lit.');
    expect(hint.getAttribute('data-export-ignore')).toBe('true');
    entry(svg, 'high').dispatchEvent(new MouseEvent('mouseleave'));
    expect((hint as SVGElement).style.display).toBe('none');
  });

  it('a chart that draws its own hint gets none from the legend', () => {
    const { svg } = draw({ pin: true, hint: false });
    expect(svg.querySelector('.dgmo-legend-hint')).toBeNull();
  });

  it('an export draws no pin, hint or button', () => {
    const { svg } = draw({ pin: true }, 'export');
    expect(svg.querySelector('.dgmo-legend-hint')).toBeNull();
    expect(entry(svg, 'high').hasAttribute('tabindex')).toBe(false);
  });

  it('the pin outlives a redraw into the same host', () => {
    const first = draw({ pin: true });
    click(entry(first.svg, 'high'));
    const g2 = select(first.svg).append('g');
    renderLegendD3(
      g2,
      {
        groups,
        position: { placement: 'top-center', titleRelation: 'below-title' },
        mode: 'preview',
        pin: true,
      },
      { activeGroup: 'Priority' },
      palette,
      false,
      undefined,
      800
    );
    expect(
      g2
        .node()!
        .querySelector('[data-legend-entry="high"]')!
        .getAttribute('data-legend-pinned')
    ).toBe('true');
  });
});
