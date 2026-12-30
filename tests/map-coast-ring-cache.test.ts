import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as coastRings from '../src/map/coast-rings';
import { parseMap } from '../src/map/parser';
import { resolveMap } from '../src/map/resolver';
import { layoutMap } from '../src/map/layout';
import { loadMapData } from '../src/map/load-data';
import { getPalette } from '../src/palettes';
import type { MapData } from '../src/map/resolved-types';

// Tracing the coast rings — a raster, a distance field and marching squares
// per ring — was 16–30% of every map render, and ran again on every layout
// though nothing it reads had changed (#3526). It is now traced once per
// canvas, style and projected coast.
vi.mock('../src/map/coast-rings', async (importOriginal) => {
  const actual = await importOriginal<typeof coastRings>();
  return { ...actual, traceCoastRings: vi.fn(actual.traceCoastRings) };
});
const trace = vi.mocked(coastRings.traceCoastRings);

const P = getPalette('nord').light;
let data: MapData;
beforeAll(async () => {
  data = await loadMapData();
});
const lay = (src: string, w: number, h: number) =>
  layoutMap(
    resolveMap(parseMap(src), data),
    data,
    { width: w, height: h },
    { palette: P, isDark: false }
  );
const paths = (r: ReturnType<typeof lay>) =>
  r.coastlineStyle!.lines.map((l) => [l.path, l.insetPath]);

describe('coast rings are traced once per projection and viewport (#3526)', () => {
  it('a second layout of the same map traces nothing and draws the same rings', () => {
    trace.mockClear();
    const first = lay('map\npoi Tokyo\npoi Osaka', 800, 610);
    const traced = trace.mock.calls.length;
    expect(traced).toBeGreaterThan(0);
    const again = lay('map\npoi Tokyo\npoi Osaka', 800, 610);
    expect(trace.mock.calls.length).toBe(traced);
    expect(paths(again)).toEqual(paths(first));
  });

  it('an edit that leaves the coast alone (one more point) traces nothing', () => {
    trace.mockClear();
    lay('map\npoi Tokyo\npoi Osaka', 800, 620);
    const traced = trace.mock.calls.length;
    lay('map\npoi Tokyo\npoi Osaka\npoi Kyoto', 800, 620);
    expect(trace.mock.calls.length).toBe(traced);
  });

  it('a new viewport traces again, as do the AK/HI insets', () => {
    const src = 'map\nCalifornia heat: 50\nMaine heat: 20\nAlaska heat: 10';
    trace.mockClear();
    const a = lay(src, 960, 600);
    const traced = trace.mock.calls.length;
    expect(a.insets.length).toBeGreaterThan(0);
    // The main field plus one per inset box.
    expect(traced).toBe(1 + a.insets.length);
    const b = lay(src, 1000, 600);
    expect(trace.mock.calls.length).toBe(2 * traced);
    expect(paths(b)).not.toEqual(paths(a));
    lay(src, 960, 600);
    expect(trace.mock.calls.length).toBe(2 * traced);
  });
});
