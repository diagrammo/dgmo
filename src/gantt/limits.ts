// ============================================================
// gantt — the task limit (#2442, owner's decision 2026-11-26)
// ============================================================
//
// A gantt is read row by row. At the renderer's BAR_H + ROW_GAP row pitch
// (28 px) GANTT_MAX_TASKS rows are already about 2,800 px, a long scroll; past it the
// preview scales the chart to fit and the rows turn to hairlines. The parser
// keeps the first GANTT_MAX_TASKS tasks in source order, with their groups,
// drops dependencies onto tasks it did not keep, and raises an error naming
// the count. Not author-tunable: crowding is the renderer's decision
// (dgmo/CLAUDE.md → Output rules).

import type { DiagnosticSpec } from '../diagnostics';

/** Most tasks one gantt draws, counted across all groups. */
export const GANTT_MAX_TASKS = 100;

// ── The span limit (#2792) ────────────────────────────────
//
// Scheduling and drawing walk a gantt one day at a time: business days are
// counted day by day, a holiday range is expanded day by day, and the weekend
// bands visit every day the chart covers. A two-line diagram asking for
// `100000bd` cost ~14 CPU-seconds and ~750 MB; a holiday range from year 1000
// to 9999 ~39 CPU-seconds. So no single duration, offset or holiday range,
// and no resolved schedule, may cover more than GANTT_MAX_SPAN_DAYS calendar
// days. Past it the chart is refused with an error, before any such walk.

/** Longest stretch one gantt may cover, in calendar days: 100 years. */
export const GANTT_MAX_SPAN_DAYS = 36525;

export const GANTT_DX = {
  TOO_MANY_TASKS: {
    code: 'E_GANTT_TOO_MANY_TASKS',
    severity: 'error',
    chartType: 'gantt',
    title: 'Too many tasks',
    message: (p: { count?: number }) =>
      `This gantt has ${p.count ?? 'too many'} tasks; only the first ${GANTT_MAX_TASKS} are drawn. Split the plan into several charts, or roll small tasks up into one.`,
    hint: `Keep a gantt to ${GANTT_MAX_TASKS} tasks or fewer: split the plan into several charts (one per phase or team), or roll small tasks up into one.`,
    example: `gantt Launch\nstart 2026-01-05\n\nDesign 5d\n  -> Build\nBuild 10d`,
  },
  SPAN_TOO_LONG: {
    code: 'E_GANTT_SPAN_TOO_LONG',
    severity: 'error',
    chartType: 'gantt',
    title: 'Span too long',
    message: (p: { what?: string; days?: number }) =>
      `${p.what ?? 'This gantt'} covers about ${p.days ?? 'too many'} days; a gantt covers at most ${GANTT_MAX_SPAN_DAYS} days (100 years).`,
    hint: `Keep every duration, offset, sprint length and holiday range, and the whole schedule, within 100 years (${GANTT_MAX_SPAN_DAYS} days).`,
    example: `gantt Forever\nstart 2026-01-05\n\nBuild 100000bd`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const GANTT_DIAGNOSTICS: DiagnosticSpec[] = Object.values(GANTT_DX);
