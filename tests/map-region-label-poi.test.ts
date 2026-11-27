import { describe, it, expect } from 'vitest';
import { parseMap } from '../src/map/parser';
import { resolveMap } from '../src/map/resolver';
import { layoutMap } from '../src/map/layout';
import { loadMapData } from '../src/map/load-data';
import { getPalette } from '../src/palettes';
import { segmentRectOverlap } from '../src/label-layout';
import type { LabelRect } from '../src/label-layout';
import { measureLegendText } from '../src/utils/legend-constants';

// #2451: Texas was called out to a margin chip although its name fits inside
// the state — the Austin POI blocks the centroid, and a valueless subject went
// straight to a leader before trying any other in-shape seat. The leader then
// ran over the Austin marker, since callout leaders were never tested against
// POIs.
const SRC = `map US adoption
tag Stage as s
  Live green
  Pilot orange
Texas s: Live
California s: Live
Florida s: Pilot
New York s: Pilot
poi Austin
poi Seattle
`;

// Connecticut cannot hold its name in place, so it takes a callout; the
// shortest open hop runs south over Long Island Sound, straight through the
// buoy. The leader guard alone decides this case (Texas above needs no leader
// once the in-shape seats are tried).
const SRC_CT = `map Sound
tag Stage as s
  Live green
Connecticut s: Live
Texas s: Live
poi 41.0 -72.6 as buoy label: Buoy
`;

// A city on (or right beside) the centroid of a state that needs a callout:
// every leader starts under the Hartford dot, so the dot must not rule them
// all out — Connecticut keeps its callout.
const SRC_HARTFORD = `map Sound
tag Stage as s
  Live green
Connecticut s: Live
Texas s: Live
poi Hartford
`;

const POI_NAMES = new Set(['Austin', 'Seattle', 'Buoy', 'Hartford']);

const SIZES: Array<[number, number]> = [
  [600, 400],
  [640, 480],
  [700, 500],
  [800, 600],
  [900, 600],
  [960, 540],
  [1000, 650],
  [1220, 716],
];

const layout = async (width: number, height: number, src = SRC) => {
  const data = await loadMapData();
  return layoutMap(
    resolveMap(parseMap(src), data),
    data,
    { width, height },
    { palette: getPalette('nord').light, isDark: false }
  );
};

describe('map region labels vs POIs (#2451)', () => {
  it.each(SIZES)(
    'Texas is labelled inside the state at %ix%i',
    async (w, h) => {
      const r = await layout(w, h);
      const texas = r.labels.find((l) => l.text === 'Texas');
      expect(texas, 'Texas keeps its label').toBeDefined();
      expect(texas!.leader, 'Texas needs no callout').toBeUndefined();
      expect(texas!.calloutDot).toBeUndefined();
    }
  );

  const leaderCrossings = async (
    w: number,
    h: number,
    src: string
  ): Promise<string[]> => {
    const r = await layout(w, h, src);
    expect(r.pois.length).toBeGreaterThan(0);
    const obstacles: Array<{ what: string; rect: LabelRect }> = [];
    for (const p of r.pois)
      obstacles.push({
        what: 'a POI marker',
        rect: { x: p.cx - p.r, y: p.cy - p.r, w: 2 * p.r, h: 2 * p.r },
      });
    for (const l of r.labels) {
      if (!POI_NAMES.has(l.text) || l.hidden) continue;
      const fs = l.fontSize ?? 11;
      const tw = measureLegendText(l.text, fs);
      const x =
        l.anchor === 'start'
          ? l.x
          : l.anchor === 'end'
            ? l.x - tw
            : l.x - tw / 2;
      obstacles.push({
        what: `the ${l.text} label`,
        rect: { x, y: l.y - fs * 0.6, w: tw, h: fs * 1.2 },
      });
    }
    const hits: string[] = [];
    for (const lab of r.labels) {
      if (!lab.leader || POI_NAMES.has(lab.text)) continue;
      const L = lab.leader;
      for (const o of obstacles)
        if (segmentRectOverlap(L.x1, L.y1, L.x2, L.y2, o.rect))
          hits.push(`${lab.text} leader crosses ${o.what}`);
    }
    return hits;
  };

  it.each(SIZES)('no region leader crosses a POI at %ix%i', async (w, h) => {
    expect(await leaderCrossings(w, h, SRC)).toEqual([]);
  });

  it.each([
    [800, 600],
    [1000, 650],
    [1220, 716],
  ])(
    'a callout leader steers around a POI in its path at %ix%i',
    async (w, h) => {
      expect(await leaderCrossings(w, h, SRC_CT)).toEqual([]);
      const r = await layout(w, h, SRC_CT);
      expect(
        r.labels.find((l) => l.text === 'Connecticut')?.leader
      ).toBeDefined();
    }
  );

  it.each([
    [800, 600],
    [1000, 650],
    [1220, 716],
  ])(
    'a POI on the centroid does not cost the region its callout at %ix%i',
    async (w, h) => {
      const r = await layout(w, h, SRC_HARTFORD);
      const ct = r.labels.find((l) => l.text === 'Connecticut');
      expect(ct, 'Connecticut keeps its label').toBeDefined();
      expect(ct!.hidden).toBeFalsy();
    }
  );
});
