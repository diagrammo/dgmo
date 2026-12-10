import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseVisualization, renderTimeline } from '../src/d3';
import { getPalette } from '../src/palettes';

// Fires the timeline renderer's own hover handlers (era band, tag legend
// entry) and reads the opacities they leave behind. Disabling fadeToEra,
// fadeToTagValue or the legend's onEntryHover turns a test here red.

const palette = getPalette('nord').light;
let win: JSDOM['window'];

beforeAll(() => {
  win = new JSDOM('<!DOCTYPE html><html><body></body></html>').window;
  for (const [k, v] of Object.entries({
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  })) {
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
  }
});

function render(src: string, activeTagGroup?: string) {
  const parsed = parseVisualization(src, palette);
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 900 });
  Object.defineProperty(container, 'clientHeight', { value: 500 });
  document.body.appendChild(container);
  renderTimeline(
    container,
    parsed,
    palette,
    false,
    undefined,
    { width: 900, height: 500 },
    activeTagGroup
  );
  return container;
}

function fire(el: Element, type: string) {
  el.dispatchEvent(new win.Event(type));
}

const op = (el: Element) => el.getAttribute('opacity');
const eventByLine = (c: Element, label: string) =>
  [...c.querySelectorAll('.tl-event')].find((e) =>
    (e.textContent ?? '').includes(label)
  )!;

describe('timeline hover handlers', () => {
  it('era hover keeps events inside the era lit, fades one outside, and leaving restores it', () => {
    const c = render(`timeline
era 2024-01 -> 2024-06 Phase A
2024-02 -> 2024-03 Inside Event
2024-09 -> 2024-10 Outside Event`);
    const era = c.querySelector('.tl-era')!;
    const inside = eventByLine(c, 'Inside Event');
    const outside = eventByLine(c, 'Outside Event');
    expect(inside).toBeTruthy();
    expect(outside).toBeTruthy();

    fire(era, 'mouseenter');
    expect(op(inside)).toBe('1');
    expect(op(outside)).toBe('0.1');

    fire(era, 'mouseleave');
    expect(op(inside)).toBe('1');
    expect(op(outside)).toBe('1');
  });

  it('legend value hover, multi-word group, keeps matching events and its own entry lit', () => {
    const c = render(
      `timeline
tag Release Stage as rs
  Alpha blue
  Beta green

2024-01 -> 2024-03 Early | rs: Alpha
2024-04 -> 2024-06 Late | rs: Beta`,
      'Release Stage'
    );
    const entries = [...c.querySelectorAll('[data-legend-entry]')].filter(
      (e) => e.getAttribute('data-legend-entry') !== '__group__'
    );
    const alphaEntry = entries.find(
      (e) => e.getAttribute('data-legend-entry') === 'alpha'
    )!;
    const betaEntry = entries.find(
      (e) => e.getAttribute('data-legend-entry') === 'beta'
    )!;
    expect(alphaEntry).toBeTruthy();
    expect(betaEntry).toBeTruthy();
    const early = eventByLine(c, 'Early');
    const late = eventByLine(c, 'Late');

    fire(alphaEntry, 'mouseenter');
    expect(op(early)).toBe('1');
    expect(op(late)).toBe('0.1');
    expect(op(alphaEntry)).toBe('1');
    expect(op(betaEntry)).toBe('0.1');

    fire(alphaEntry, 'mouseleave');
    for (const el of [early, late, alphaEntry, betaEntry]) {
      expect(op(el)).toBe('1');
    }
  });
});
