// ============================================================
// radar — the axis floor (#3210, owner's decision 2026-12-19)
// ============================================================
//
// A radar needs RADAR_MIN_AXES spokes to enclose an area; with fewer, the
// renderer has no polygon to draw and the SVG is empty. That used to happen
// with no diagnostic. The parser now raises an error naming the count.

import type { DiagnosticSpec } from '../diagnostics';

/** Fewest axes a radar draws: three spokes are the smallest closed shape. */
export const RADAR_MIN_AXES = 3;

export const RADAR_DX = {
  TOO_FEW_AXES: {
    code: 'E_RADAR_TOO_FEW_AXES',
    severity: 'error',
    chartType: 'radar',
    title: 'Too few axes',
    message: (p: { count?: number }) =>
      `A radar needs at least ${RADAR_MIN_AXES} axes, found ${p.count ?? 'fewer'}. Nothing is drawn. Add axes, or use a bar chart to compare ${p.count === 1 ? 'one value' : 'two values'}.`,
    hint: `Give a radar at least ${RADAR_MIN_AXES} axes. For one or two values, use a bar chart.`,
    example: `radar Crew\n\nSpeed 80\nStrength 60`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const RADAR_AXIS_DIAGNOSTICS: DiagnosticSpec[] = Object.values(RADAR_DX);
