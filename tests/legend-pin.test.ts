/**
 * One legend rule across charts (#2963): hover lights, a click pins. The pin
 * is the legend's own, for every
 * chart that opts in with `pin`.
 */
import { describe, it, expect, vi } from 'vitest';
import { select } from 'd3-selection';
import { renderLegendD3 } from '../src/utils/legend-d3';
import { legendPinCss } from '../src/utils/hover-styles';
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

  it('draws no hint chip on hover (#3239)', () => {
    const { svg } = draw({ pin: true });
    entry(svg, 'high').dispatchEvent(new MouseEvent('mouseenter'));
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

describe('the swatch becomes the pin (#3222)', () => {
  const glyph = (e: Element, kind: 'hover' | 'pinned'): SVGGElement =>
    e.querySelector(`[data-legend-pin-glyph="${kind}"]`)!;

  it('a pinned value gets no ring', () => {
    const { svg } = draw({ pin: true });
    click(entry(svg, 'high'));
    const hit = entry(svg, 'high').querySelector('[data-legend-hit]')!;
    expect(hit.hasAttribute('stroke')).toBe(false);
    expect(hit.hasAttribute('stroke-width')).toBe(false);
  });

  it('draws an outline pin and a filled, tilted pin in the value colour, over its dot', () => {
    const { svg } = draw({ pin: true });
    const e = entry(svg, 'high');
    const dot = e.querySelector('circle')!;
    const at = `translate(${dot.getAttribute('cx')},${dot.getAttribute('cy')})`;
    const out = glyph(e, 'hover');
    const pinned = glyph(e, 'pinned');
    expect(out.getAttribute('transform')!.startsWith(at)).toBe(true);
    expect(out.getAttribute('transform')).not.toContain('rotate');
    expect(pinned.getAttribute('transform')!.startsWith(at)).toBe(true);
    expect(pinned.getAttribute('transform')).toContain('rotate(30)');
    const [outHead] = out.querySelectorAll('path');
    const [pinHead] = pinned.querySelectorAll('path');
    expect(outHead!.getAttribute('fill')).toBe('none');
    expect(outHead!.getAttribute('stroke')).toBe('#e53e3e');
    expect(pinHead!.getAttribute('fill')).toBe('#e53e3e');
    // Hidden until the stylesheet shows one; never in the way of a click.
    for (const g of [out, pinned]) {
      expect(g.getAttribute('display')).toBe('none');
      expect(g.getAttribute('pointer-events')).toBe('none');
      expect(g.getAttribute('data-export-ignore')).toBe('true');
    }
    expect(dot.hasAttribute('data-legend-swatch')).toBe(true);
  });

  it('one stylesheet per chart shows the pin and hides the dot', () => {
    const { svg } = draw({ pin: true });
    const sheets = svg.querySelectorAll('style[data-legend-pin-style]');
    expect(sheets).toHaveLength(1);
    const css = sheets[0]!.textContent!;
    expect(sheets[0]!.getAttribute('data-export-ignore')).toBe('true');
    expect(css).toContain(
      '[data-legend-entry][data-legend-pinned]>[data-legend-pin-glyph="pinned"]'
    );
    expect(css).toContain(
      '[data-legend-entry]:is(:hover,:focus-visible):not([data-legend-pinned])>[data-legend-pin-glyph="hover"]'
    );
    expect(css).toContain(
      '[data-legend-entry][data-legend-pinned]>[data-legend-swatch]'
    );
    expect(css).toContain('{visibility:hidden}');
  });

  it('an export of a pinned chart draws the plain dot', () => {
    const { svg } = draw({ pin: true });
    click(entry(svg, 'high'));
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.querySelectorAll('[data-export-ignore]').forEach((el) => el.remove());
    const e = entry(copy, 'high');
    expect(e.querySelector('[data-legend-pin-glyph]')).toBeNull();
    expect(copy.querySelector('style[data-legend-pin-style]')).toBeNull();
    expect(e.querySelector('circle')!.getAttribute('fill')).toBe('#e53e3e');
  });

  it('draws no pin where the chart does not pin, or in an export', () => {
    for (const { svg } of [draw(), draw({ pin: true }, 'export')]) {
      expect(svg.querySelector('[data-legend-pin-glyph]')).toBeNull();
      expect(svg.querySelector('style[data-legend-pin-style]')).toBeNull();
    }
  });

  it('Escape lets go of the pin', () => {
    const calls: [string, string | null][] = [];
    const { svg } = draw({ pin: true }, 'preview', (g, v) =>
      calls.push([g, v])
    );
    const heard: (string | null)[] = [];
    svg.addEventListener(LEGEND_PIN_EVENT, (e) =>
      heard.push((e as CustomEvent).detail.value)
    );
    click(entry(svg, 'high'));
    entry(svg, 'high').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(entry(svg, 'high').hasAttribute('data-legend-pinned')).toBe(false);
    expect(heard).toEqual(['high', null]);
    // The pointer is not on the value: the chart is told nothing is lit.
    expect(calls.at(-1)).toEqual(['Priority', null]);
  });

  it('a click on the empty canvas lets go; a click on a mark does not', () => {
    const { svg } = draw({ pin: true });
    click(entry(svg, 'high'));
    click(svg.querySelector('rect[data-tag-priority]')!);
    expect(entry(svg, 'high').getAttribute('data-legend-pinned')).toBe('true');
    click(svg);
    expect(entry(svg, 'high').hasAttribute('data-legend-pinned')).toBe(false);
  });

  it('a click on the painted canvas background lets go too', () => {
    const { svg } = draw({ pin: true });
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('class', 'dgmo-canvas-bg');
    svg.insertBefore(bg, svg.firstChild);
    click(entry(svg, 'high'));
    click(bg);
    expect(entry(svg, 'high').hasAttribute('data-legend-pinned')).toBe(false);
  });
});

describe('the group is still switched by its own label (#2963)', () => {
  function withToggle(): { svg: SVGSVGElement; toggled: string[] } {
    const toggled: string[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const svg = select(host).append('svg').attr('width', 800);
    const g = svg.append('g');
    renderLegendD3(
      g,
      {
        groups,
        position: { placement: 'top-center', titleRelation: 'below-title' },
        mode: 'preview',
        pin: true,
        showInactivePills: true,
      },
      { activeGroup: 'Priority' },
      palette,
      false,
      { onGroupToggle: (name) => toggled.push(name) },
      800
    );
    return { svg: svg.node()!, toggled };
  }

  it('a click on the group name toggles it; a click on a value does not', () => {
    const { svg, toggled } = withToggle();
    click(entry(svg, 'high'));
    expect(toggled).toEqual([]);
    const capsule = svg.querySelector('[data-legend-group="priority"]')!;
    // The pill is the first rect after the capsule background.
    click(capsule.querySelectorAll('rect')[1]!);
    expect(toggled).toEqual(['Priority']);
  });

  it('the pill is reachable by keyboard, as before', () => {
    const { svg, toggled } = withToggle();
    const pill = svg.querySelector(
      '[data-legend-group="priority"] rect[tabindex]'
    )!;
    pill.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(toggled).toEqual(['Priority']);
  });
});

describe('legendPinCss', () => {
  const rule =
    'svg:has([data-legend-entry="high"]:hover) .n:not([data-tag-p="High"]){opacity:.4}';
  it('lights a rule for the pinned entry too, and yields to a hover', () => {
    const out = legendPinCss(rule);
    expect(out).toContain(
      ':has([data-legend-entry="high"][data-legend-pinned]):not(:has([data-legend-entry]:hover))'
    );
    expect(out).toContain(':has([data-legend-entry="high"]:hover)');
    expect(out.endsWith('{opacity:.4}')).toBe(true);
  });
  it('leaves a rule keyed off a mark alone', () => {
    const r =
      'svg:has(.n[data-tag-p="High"]:hover) [data-legend-entry="high"]{opacity:1}';
    expect(legendPinCss(r)).toBe(r);
  });
});
