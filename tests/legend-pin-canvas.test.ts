/**
 * A click on the empty canvas lets go of a legend pin (#3222, Q1) on the
 * charts that paint their own background rect instead of the shared
 * `dgmo-canvas-bg` one: the click lands on that rect, never on the <svg>.
 * Drawn by the real renderers, so a background rect that is not marked fails.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getPalette } from '../src/palettes';
import { parseInfra } from '../src/infra/parser';
import { computeInfra } from '../src/infra/compute';
import { layoutInfra } from '../src/infra/layout';
import { renderInfra } from '../src/infra/renderer';
import { parseCycle } from '../src/cycle/parser';
import { renderCycle } from '../src/cycle/renderer';
import { parseTreemap } from '../src/treemap/parser';
import { renderTreemap } from '../src/treemap/renderer';
import { renderTreemapIcicle } from '../src/treemap/renderer-icicle';
import { renderTreemapSunburst } from '../src/treemap/renderer-sunburst';
import { parseJourneyMap } from '../src/journey-map/parser';
import { renderJourneyMap } from '../src/journey-map/renderer';
import { parseMap } from '../src/map/parser';
import { resolveMap } from '../src/map/resolver';
import { renderMap } from '../src/map/renderer';
import { loadMapData } from '../src/map/load-data';
import type { MapData } from '../src/map/resolved-types';

const P = getPalette('nord').light;
const DIMS = { width: 900, height: 600 };
const fixture = (name: string): string =>
  readFileSync(join(__dirname, '..', 'gallery', 'fixtures', name), 'utf8');

let mapData: MapData;
beforeAll(async () => {
  mapData = await loadMapData();
});

const click = (el: Element): void => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

/** The chart's root <svg>, the outermost one in the container. */
const rootSvg = (host: Element): SVGSVGElement =>
  host.querySelector('svg') as SVGSVGElement;

/** Pins the first legend value, then clicks the renderer's own background:
 *  the first <rect> that is a direct child of the root <svg>. */
function pinThenClickBackground(host: HTMLElement): {
  pinnedBefore: boolean;
  pinnedAfter: boolean;
} {
  const svg = rootSvg(host);
  const entry = svg.querySelector('[data-legend-entry]')!;
  expect(entry).toBeTruthy();
  click(entry);
  const pinnedBefore = entry.getAttribute('data-legend-pinned') === 'true';
  const bg = svg.querySelector(':scope > rect')!;
  expect(bg).toBeTruthy();
  click(bg);
  return {
    pinnedBefore,
    pinnedAfter: entry.hasAttribute('data-legend-pinned'),
  };
}

function host(): HTMLDivElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

const CYCLE = `cycle Raid

tag Type as t
  Big green
  Small yellow

Scout t:Big
Pursue t:Small
Board t:Big
`;

const JOURNEY =
  'journey-map Boarding\n\ntag Crew as c\n  Gunners blue\n  Riggers green\n\n[Dock]\n  Climbs the gangway score: 3, c: Gunners\n  Stows the kit score: 4, c: Riggers';

describe('a click on a renderer-painted background lets go of the pin (#3222)', () => {
  it('cycle', () => {
    const el = host();
    renderCycle(el, parseCycle(CYCLE, P), P, false, undefined, DIMS);
    expect(pinThenClickBackground(el)).toEqual({
      pinnedBefore: true,
      pinnedAfter: false,
    });
  });

  it('journey-map', () => {
    const el = host();
    renderJourneyMap(el, parseJourneyMap(JOURNEY, P), P, false, {
      exportDims: DIMS,
    });
    expect(pinThenClickBackground(el)).toEqual({
      pinnedBefore: true,
      pinnedAfter: false,
    });
  });

  for (const [name, draw] of [
    ['treemap', renderTreemap],
    ['treemap icicle', renderTreemapIcicle],
    ['treemap sunburst', renderTreemapSunburst],
  ] as const) {
    it(name, () => {
      const el = host();
      draw(el, parseTreemap(fixture('treemap-tags.dgmo'), P), P, false, DIMS);
      expect(pinThenClickBackground(el)).toEqual({
        pinnedBefore: true,
        pinnedAfter: false,
      });
    });
  }

  it('map', () => {
    // The map pins only in a preview, which reads the pane's size: no
    // exportDims, so give the pane one.
    const el = host();
    Object.defineProperty(el, 'clientWidth', { value: DIMS.width });
    Object.defineProperty(el, 'clientHeight', { value: DIMS.height });
    const src = fixture('map-categorical.dgmo');
    renderMap(el, resolveMap(parseMap(src), mapData), mapData, P, false);
    expect(pinThenClickBackground(el)).toEqual({
      pinnedBefore: true,
      pinnedAfter: false,
    });
  });
});

describe('the pin lets go from the host, not only the legend svg (#3222)', () => {
  it('infra in preview mode: a click on the diagram svg, and Escape after a redraw', () => {
    const el = host();
    const draw = (): void => {
      const parsed = parseInfra(
        'infra T\n\ntag Team as t\n  Backend blue\n  Platform teal\n\nedge\n  rps: 100\n  -> A\n\nA t: Platform\n  -> B\n\nB t: Backend\n'
      );
      const layout = layoutInfra(computeInfra(parsed));
      renderInfra(
        el,
        layout,
        P,
        false,
        null,
        null,
        parsed.tagGroups,
        'Team',
        false
      );
    };
    draw();
    const legendSvg = el.querySelector('.infra-legend-fixed') as SVGSVGElement;
    expect(legendSvg).toBeTruthy();
    const diagram = Array.from(el.querySelectorAll('svg')).find(
      (s) => s !== legendSvg && !legendSvg.contains(s)
    )!;
    const entry = (): Element => el.querySelector('[data-legend-entry]')!;
    click(entry());
    expect(entry().hasAttribute('data-legend-pinned')).toBe(true);
    click(diagram);
    expect(entry().hasAttribute('data-legend-pinned')).toBe(false);

    // Pin, redraw (focus drops to <body>), then Escape.
    click(entry());
    draw();
    expect(entry().hasAttribute('data-legend-pinned')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(entry().hasAttribute('data-legend-pinned')).toBe(false);
  });
});
