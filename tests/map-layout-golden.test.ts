import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '../src/render';
import { loadMapData } from '../src/map/load-data';

/**
 * Golden output gate for `layoutMap`.
 *
 * `src/map/layout.ts` is the largest and most-churned file in the library, and
 * almost all of it is one function whose ten output arrays are built across
 * dependent stages. Nothing else in the suite would catch a stage being
 * reordered or a shared local being read a line too early: the other map tests
 * assert on individual properties, so a change that shifts every label by two
 * pixels passes all of them.
 *
 * This renders each map fixture end-to-end and pins a hash of the SVG. It says
 * only "the drawn output changed" — which is exactly the question a refactor of
 * that file needs answered, and the one no other test asks. When a hash moves:
 *
 *   - intentionally → eyeball the fixture, then `vitest -u`
 *   - during a refactor → the change is not behaviour-preserving; find the stage
 *
 * The per-fixture byte length sits alongside each hash so a diff shows roughly
 * how much moved, not just that something did.
 */

const withMapData = { mapData: loadMapData };

const GALLERY = join(__dirname, '..', 'gallery', 'fixtures');
const CONTENT = join(__dirname, '..', '..', 'dgmo-content', 'examples', 'map');

/** Every `map` fixture we can reach, by name, deterministically ordered. */
function mapSources(): Array<{ name: string; source: string }> {
  const out: Array<{ name: string; source: string }> = [];

  for (const f of readdirSync(GALLERY).sort()) {
    // `sitemap-*` / `treemap-*` / `heatmap` are different chart types.
    if (!f.startsWith('map-') || !f.endsWith('.dgmo')) continue;
    out.push({ name: f, source: readFileSync(join(GALLERY, f), 'utf8') });
  }

  // The shipped examples live in a sibling repo. Absent in a bare checkout of
  // dgmo alone, so their absence is skipped rather than failed — the gallery
  // fixtures above are the part that must always be there.
  if (existsSync(CONTENT)) {
    for (const f of readdirSync(CONTENT).sort()) {
      if (!f.endsWith('.dgmo')) continue;
      out.push({
        name: `content/${f}`,
        source: readFileSync(join(CONTENT, f), 'utf8'),
      });
    }
  }

  return out;
}

const SOURCES = mapSources();

/** Canvases chosen to exercise the size-dependent stages, not just one fit. */
const CANVASES = [
  { label: '1200x800', width: 1200, height: 800 },
  // Tall and narrow: forces the contain-fit path and squeezes label escalation.
  { label: '520x900', width: 520, height: 900 },
] as const;

/**
 * Two things differ between identical renders, and both are folded before
 * hashing:
 *
 *   - `renderMap` namespaces every def id with a monotonic per-render counter
 *     (`mapInstanceCounter`, `src/map/renderer.ts`), never reset, so the Nth
 *     render in a process gets `__mN`. Folded to a constant.
 *   - Map geometry is projected with trigonometry, and macOS and Linux disagree
 *     in the last bits of `Math.sin` and friends, so the same fixture
 *     serialized coordinates whose final digits differ (1–10 bytes in ~400,000
 *     on CI, 2026-08-05). Every decimal is rounded to 2 places, far below a
 *     visible move and far above that noise.
 *
 * Until 2026-12-19 the test skipped every platform but darwin instead, on the
 * assumption that the Mac's pre-push ran it. Once the landing queue gated on
 * anchor (Linux, #2477) it ran in no gate, and the map footnote band
 * (da4a4e33) left main red unseen (#3250). One rounded hash runs everywhere.
 */
function stable(svg: string): string {
  return svg.replace(/__m\d+\b/g, '__mX').replace(/-?\d+\.\d+/g, (n) => {
    const r = Number(n).toFixed(2);
    return r === '-0.00' ? '0.00' : r;
  });
}

const digest = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * Each case renders every map fixture end-to-end — around nineteen of them, the
 * heaviest layout in the library — so one case is seconds of real work and the
 * file is the slowest in the suite.
 *
 * Vitest's 5s default is therefore not a deadline this test could ever meet
 * under contention. Run alone it passes; run inside the full suite on a busy
 * machine it timed out, which reads exactly like a golden mismatch and is not
 * one. Give it a real ceiling so a failure here means the drawn output changed.
 */
const GOLDEN_TIMEOUT_MS = 120_000;

describe('map layout golden output', () => {
  // `clock` POIs draw the real current time (`map-office-hours` is four of
  // them), so those fixtures re-render differently every minute — and change
  // LENGTH when a label crosses a digit boundary. Pin the instant. The suite
  // runs under `TZ=UTC` (see the `test` script), which the clock labels also
  // depend on; a bare `vitest run` without it will not match this snapshot.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-15T12:00:00.000Z'));
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it('finds the gallery fixtures', () => {
    // Guards the glob itself: an empty corpus would make every test below pass
    // by rendering nothing.
    expect(SOURCES.length).toBeGreaterThanOrEqual(16);
  });

  for (const theme of ['light', 'dark'] as const) {
    for (const canvas of CANVASES) {
      // NOTE: the title is the snapshot key — renaming it orphans the recorded
      // baseline, so it stays exactly as it is.
      it(
        `is unchanged — ${theme}, ${canvas.label}`,
        async () => {
          const rows: Record<string, string> = {};

          for (const { name, source } of SOURCES) {
            const { svg, diagnostics } = await render(source, {
              ...withMapData,
              theme,
              width: canvas.width,
              height: canvas.height,
            });
            const errs = diagnostics.filter(
              (d) => d.severity === 'error'
            ).length;
            const text = stable(svg);
            rows[name] = `${digest(text)} ${text.length}b${
              errs > 0 ? ` ${errs}err` : ''
            }`;
          }

          expect(rows).toMatchSnapshot();
        },
        GOLDEN_TIMEOUT_MS
      );
    }
  }
});
