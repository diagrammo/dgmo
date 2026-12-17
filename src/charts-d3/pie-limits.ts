// ============================================================
// pie — the slice limit (#2456, owner's decision 2026-11-29)
// ============================================================
//
// Past MAX_PIE_SLICES a pie is a fan of hairline wedges whose leader lines
// fill the canvas and whose colours repeat. Pie slices are parts of a whole,
// so the parser keeps the largest MAX_PIE_SLICES − 1 slices (in their own
// order) and sums the rest into one trailing "Other" slice, with a warning.
// The waffle variant shares the parser, so it folds the same way. Not
// author-tunable: crowding is the renderer's decision (dgmo/CLAUDE.md →
// Output rules); `other-below N%` still lets the author fold sooner.

import type { DiagnosticSpec } from '../diagnostics';

/**
 * Most slices one pie draws, "Other" included. How it was chosen
 * (2026-11-29): at the default 720×480 canvas twelve slices average 30°
 * each, so both label columns hold about six labels at one 13px line apart
 * with short leaders; twelve also holds 12 months, and stays near the series
 * palette before its colours repeat as tints.
 */
export const MAX_PIE_SLICES = 12;

export const PIE_DX = {
  TOO_MANY_SLICES: {
    code: 'W_PIE_TOO_MANY_SLICES',
    severity: 'warning',
    chartType: 'pie',
    title: 'Too many slices',
    message: (p: { count?: number; folded?: number }) =>
      `This pie has ${p.count ?? 'too many'} slices; the smallest ${p.folded ?? 'ones'} are merged into one "Other" slice, so ${MAX_PIE_SLICES} are drawn.`,
    hint: `Keep a pie to ${MAX_PIE_SLICES} slices or fewer, or use a bar chart for a long list of categories.`,
    example: `bar Incidents by category\n\nNetwork 42\nStorage 31\nAuth 17`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const PIE_DIAGNOSTICS: DiagnosticSpec[] = Object.values(PIE_DX);
