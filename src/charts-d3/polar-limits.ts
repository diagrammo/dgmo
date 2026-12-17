// ============================================================
// polar-area — the wedge limit (#2457, owner's decision 2026-11-26)
// ============================================================
//
// Past MAX_POLAR_AREA_WEDGES a polar-area chart is a starburst of hair-thin
// wedges whose labels pile into an overprinted ring. The parser keeps the
// first MAX_POLAR_AREA_WEDGES wedges and raises an error naming the count.
// A hard limit, not an "Other" wedge: polar-area wedges are not parts of a
// whole. Not author-tunable: crowding is the renderer's decision
// (dgmo/CLAUDE.md → Output rules).

import type { DiagnosticSpec } from '../diagnostics';

/**
 * Most wedges one polar-area chart draws. How it was chosen (2026-11-27): at
 * the default 720×480 canvas the labels sit on a ring about 170px out.
 * Nearest the top and bottom, neighbouring labels are separated only
 * vertically, by `r·(cos(step/2) − cos(3·step/2))`: ~12px at 24 wedges (15°
 * steps), about one 13px line, so the label spread (#2458) clears them with
 * short leaders; ~5px at 36 (10°), where most of each column must move off
 * its wedge. 24 also holds 12 months or 24 hours.
 */
export const MAX_POLAR_AREA_WEDGES = 24;

export const POLAR_AREA_DX = {
  TOO_MANY_WEDGES: {
    code: 'E_POLAR_AREA_TOO_MANY_WEDGES',
    severity: 'error',
    chartType: 'polar-area',
    title: 'Too many wedges',
    message: (p: { count?: number }) =>
      `This polar-area chart has ${p.count ?? 'too many'} wedges; only the first ${MAX_POLAR_AREA_WEDGES} are drawn. Use a bar chart for a long list of categories.`,
    hint: `Keep a polar-area chart to ${MAX_POLAR_AREA_WEDGES} wedges or fewer. For a long list of categories, use a bar chart.`,
    example: `bar Incidents by category\n\nNetwork 42\nStorage 31\nAuth 17`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const POLAR_AREA_DIAGNOSTICS: DiagnosticSpec[] =
  Object.values(POLAR_AREA_DX);
