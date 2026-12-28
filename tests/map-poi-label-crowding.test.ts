import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMap } from '../src/map/parser';
import { resolveMap } from '../src/map/resolver';
import { layoutMap } from '../src/map/layout';
import type { MapLayout } from '../src/map/layout';
import { loadMapData } from '../src/map/load-data';
import { mapExportDimensions } from '../src/map/dimensions';
import { pointSegmentDistance } from '../src/map/dot-labels';
import { getPalette } from '../src/palettes';
import {
  rectCircleOverlap,
  rectsOverlap,
  segmentRectOverlap,
  segmentsCross,
} from '../src/label-layout';
import type { LabelRect } from '../src/label-layout';
import { measureLegendText } from '../src/utils/legend-constants';

// #3208: on a POI-only map, nearly coincident points overprinted each other's
// labels (a blocked singleton's fallback column was committed without a clean
// check), and others drew no label at all (a cluster whose column was not clean
// went hover-only). The source is the #3207 user report: the Fujairah anchorage
// and the Hormuz approaches, 21 attacks in under 2° of sea.
const SRC = readFileSync(
  join(__dirname, 'fixtures', 'map-poi-crowding-3208.dgmo'),
  'utf8'
);

const FONT = 11;
const LAB_H = FONT * 1.25;

/** Each POI label's box, rebuilt from its baseline and anchor. */
function labelBoxes(r: MapLayout): Array<{
  text: string;
  poiId: string;
  rect: LabelRect;
  leader?: { x1: number; y1: number; x2: number; y2: number };
}> {
  return r.labels
    .filter((l) => l.poiId !== undefined && !l.hidden)
    .map((l) => {
      const w = measureLegendText(l.text, FONT);
      const x =
        l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2;
      return {
        text: l.text,
        poiId: l.poiId!,
        rect: { x, y: l.y - FONT / 3 - LAB_H / 2, w, h: LAB_H },
        ...(l.leader && { leader: l.leader }),
      };
    });
}

/**
 * Every way a POI label can fail to read: no label, a hover-only one, two
 * overprinting, one over a dot, a note card or off the canvas, a leader through
 * a label, two leaders crossing. With `strictLeaders`, also a leader through a
 * dot that is not its own.
 */
function labelFaults(
  r: MapLayout,
  width: number,
  height: number,
  strictLeaders: boolean
): string[] {
  const faults: string[] = [];
  const noted = new Set(
    r.notes.filter((n) => n.kind === 'poi').map((n) => n.id)
  );
  const boxes = labelBoxes(r);
  for (const l of r.labels)
    if (l.poiId !== undefined && l.hidden) faults.push(`hover-only: ${l.text}`);
  for (const p of r.pois) {
    if (noted.has(p.id)) continue; // its note card names it
    const n = boxes.filter((b) => b.poiId === p.id).length;
    if (n !== 1) faults.push(`${p.id} has ${n} visible labels`);
  }
  boxes.forEach((a, i) => {
    const { x, y, w, h } = a.rect;
    if (x < 0 || y < 0 || x + w > width || y + h > height)
      faults.push(`off-canvas: ${a.text}`);
    for (const b of boxes.slice(i + 1))
      if (rectsOverlap(a.rect, b.rect))
        faults.push(`overprint: ${a.text} / ${b.text}`);
    for (const p of r.pois)
      if (rectCircleOverlap(a.rect, p))
        faults.push(`${a.text} covers dot ${p.id}`);
    for (const n of r.notes)
      if (n.card && rectsOverlap(a.rect, n.card))
        faults.push(`${a.text} covers a note card`);
    const L = a.leader;
    if (!L) return;
    for (const b of boxes)
      if (b !== a && segmentRectOverlap(L.x1, L.y1, L.x2, L.y2, b.rect))
        faults.push(`${a.text} leader crosses ${b.text}`);
    for (const b of boxes.slice(i + 1)) {
      const M = b.leader;
      if (M && segmentsCross(L.x1, L.y1, L.x2, L.y2, M.x1, M.y1, M.x2, M.y2))
        faults.push(`${a.text} leader crosses ${b.text} leader`);
    }
    if (strictLeaders)
      for (const p of r.pois)
        if (
          p.id !== a.poiId &&
          pointSegmentDistance(p.cx, p.cy, L.x1, L.y1, L.x2, L.y2) < p.r
        )
          faults.push(`${a.text} leader crosses dot ${p.id}`);
  });
  return faults;
}

async function lay(
  width: number,
  height: number,
  isDark: boolean,
  src: string = SRC
): Promise<{ r: MapLayout; height: number }> {
  const data = await loadMapData();
  const resolved = resolveMap(parseMap(src), data);
  const dims = mapExportDimensions(resolved, data, width);
  const h = height || dims.height;
  const pal = getPalette('nord');
  const r = layoutMap(
    resolved,
    data,
    { width, height: h },
    {
      palette: isDark ? pal.dark : pal.light,
      isDark,
      preferContain: dims.preferContain,
    }
  );
  return { r, height: h };
}

describe('map POI labels in a crowded cluster (#3208)', () => {
  // The reporter's preview width (1168), the export width, and the app's own
  // pane aspects. Here every label threads a clean leader as well.
  // Height 0 = the export's own height for that width.
  const CLEAN: Array<[number, number]> = [
    [1168, 0],
    [1200, 0],
    [1000, 0],
    [1168, 700],
    [900, 700],
  ];
  // Tighter frames: a dot boxed in by its neighbours may run its leader across
  // one of their dots, but nothing else may fail.
  const TIGHT: Array<[number, number]> = [
    [1168, 900],
    [1400, 800],
    [800, 0],
    [640, 0],
  ];
  for (const isDark of [false, true]) {
    const theme = isDark ? 'dark' : 'light';
    it.each(CLEAN)(
      `every POI is labelled cleanly at %ix%i (${theme})`,
      async (w, hh) => {
        const { r, height } = await lay(w, hh, isDark);
        expect(r.pois).toHaveLength(21);
        expect(labelFaults(r, w, height, true)).toEqual([]);
      }
    );
    it.each(TIGHT)(
      `every POI is labelled, none overprinted, at %ix%i (${theme})`,
      async (w, hh) => {
        const { r, height } = await lay(w, hh, isDark);
        expect(labelFaults(r, w, height, false)).toEqual([]);
      }
    );
  }

  it('the Fujairah anchorage keeps all five labels apart', async () => {
    const { r } = await lay(1168, 0, false);
    const names = [
      'Off Fujairah 4 Dec',
      'Off Fujairah 5 Dec',
      'Plata Singapore 16 Dec',
      'Ocean Loyalty 16 Dec',
      'Mooni 16 Dec',
    ];
    const boxes = labelBoxes(r).filter((b) => names.includes(b.text));
    expect(boxes.map((b) => b.text).sort()).toEqual([...names].sort());
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++)
        expect(rectsOverlap(boxes[i]!.rect, boxes[j]!.rect)).toBe(false);
  });
});

describe('map POI labels: hover-only is the last resort (#3208)', () => {
  // Forty long names along a short chain on an 800×600 pane cannot all seat.
  // Those that can, do, cleanly; the rest go hover-only rather than overprint.
  const CROWD = [
    'map',
    'poi 49 -124 as anchorNW',
    'poi 26 -67 as anchorSE',
    ...Array.from(
      { length: 40 },
      (_, i) =>
        `poi ${(38 + i * 0.15).toFixed(2)} ${(-100 - i * 0.15).toFixed(2)} label: Very long station name number ${i}`
    ),
  ].join('\n');

  it('seats what fits, hides the rest, overprints nothing', async () => {
    const data = await loadMapData();
    const r = layoutMap(
      resolveMap(parseMap(CROWD), data),
      data,
      { width: 800, height: 600 },
      { palette: getPalette('nord').light, isDark: false }
    );
    const hidden = r.labels.filter((l) => l.hidden);
    expect(hidden.length).toBeGreaterThan(0);
    expect(labelBoxes(r).length).toBeGreaterThan(hidden.length);
    // A leader may cross another leader since #3578; nothing else may fail.
    const faults = labelFaults(r, 800, 600, false).filter(
      (f) =>
        !f.startsWith('hover-only') &&
        !/has 0 visible/.test(f) &&
        !f.endsWith(' leader')
    );
    expect(faults).toEqual([]);
  });
});

// #3578: a 24-ship anchorage inside 0.13° of a 1200-wide canvas left three
// POIs hover-only and four labels between dots, because pass 3 refused any
// leader that crossed another leader.
const ANCHORAGE = readFileSync(
  join(
    __dirname,
    '..',
    'stress',
    'map',
    'many-items--clustered-anchorage.dgmo'
  ),
  'utf8'
);

describe('map POI labels: a dense anchorage labels every ship (#3578)', () => {
  for (const isDark of [false, true]) {
    const theme = isDark ? 'dark' : 'light';
    it(`all 24 ships get a visible label, none overprinted (${theme})`, async () => {
      const { r, height } = await lay(1200, 0, isDark, ANCHORAGE);
      expect(r.pois).toHaveLength(24);
      const faults = labelFaults(r, 1200, height, false).filter(
        (f) => !f.endsWith(' leader') // a leader may cross a leader; nothing else
      );
      expect(faults).toEqual([]);
      const names = r.pois.map((p) => p.id);
      const seen = new Set(
        r.labels
          .filter((l) => !l.hidden && l.poiId !== undefined)
          .map((l) => l.poiId)
      );
      expect(names.filter((id) => !seen.has(id))).toEqual([]);
    });
  }
});
