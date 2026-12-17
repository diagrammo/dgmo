// ============================================================
// tech-radar — the blip limits (#2504)
// ============================================================
//
// The export is 1300x1500. The blip legend below the radar takes 24 px a row
// for the busiest quadrant, so every blip in one quadrant shrinks the radar
// itself (at 100 blips per quadrant the radar fell to its 200 px floor and
// the legend ran off the canvas). Blips are placed within their ring and
// quadrant slice, so a crowded slice stacks them. Measured 2026-11-30 on the
// 1300x1500 export with four rings, as the closest pair of blip centres
// against two blip radii (24 px at the 12 px base radius):
//   - 2 blips a slice (8 per quadrant): radar 507 px, closest pair 45.6 px.
//   - 3 blips a slice (12 per quadrant): 28.2 px.   4 a slice (16): 30.5 px.
//   - 5 a slice (20 per quadrant, 80 in all): radar 380 px, 26.4 px. Fits.
//   - 6 a slice (24 per quadrant, 96 in all): radar 338 px, 6.5 px. Overlaps.
//   - 8 a slice (32 per quadrant): 2.5 px.
//   - All of one quadrant's blips in a single ring: 8 blips fit (25.4 px),
//     16 do not (4.1 px), 25 do not (0.0 px).
// MAX_RADAR_BLIPS_PER_RING = 5 and MAX_RADAR_BLIPS = 80 (four rings, four
// quadrants) are the largest values where no two blips overlap. Past a limit
// the parser keeps the first blips in source order, drops the rest, and
// raises one error on the first blip left out, naming the count. Not
// author-tunable: crowding is the renderer's decision (dgmo/CLAUDE.md →
// Output rules).

import type { DiagnosticSpec } from '../diagnostics';

/** Most blips one tech radar draws, all quadrants together. */
export const MAX_RADAR_BLIPS = 80;

/** Most blips one ring of one quadrant draws. */
export const MAX_RADAR_BLIPS_PER_RING = 5;

export const RADAR_DX = {
  TOO_MANY_BLIPS: {
    code: 'E_RADAR_TOO_MANY_BLIPS',
    severity: 'error',
    chartType: 'tech-radar',
    title: 'Too many blips',
    message: (p: { count?: number }) =>
      `This tech radar has ${p.count ?? 'too many'} blips; only the first ${MAX_RADAR_BLIPS} are drawn. Split it into several radars, one per area.`,
    hint: `Keep a tech radar to ${MAX_RADAR_BLIPS} blips or fewer: split it into several radars (one per area), or drop the items you are not deciding on.`,
    example: `tech-radar Stack\n\nrings\n  Adopt\n  Trial\n  Assess\n  Hold\n\nTools quadrant: top-left\n  Vite ring: Adopt`,
  },
  TOO_MANY_PER_RING: {
    code: 'E_RADAR_TOO_MANY_PER_RING',
    severity: 'error',
    chartType: 'tech-radar',
    title: 'Too many blips in one ring',
    message: (p: { count?: number }) =>
      `This ring of this quadrant has ${p.count ?? 'too many'} blips; only the first ${MAX_RADAR_BLIPS_PER_RING} are drawn. Move some to another ring, or split the radar.`,
    hint: `Keep ${MAX_RADAR_BLIPS_PER_RING} blips or fewer in one ring of one quadrant: move some to a neighbouring ring, or split the radar.`,
    example: `tech-radar Stack\n\nrings\n  Adopt\n  Trial\n  Assess\n  Hold\n\nTools quadrant: top-left\n  Vite ring: Adopt\n  Vitest ring: Trial`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const RADAR_DIAGNOSTICS: DiagnosticSpec[] = Object.values(RADAR_DX);
