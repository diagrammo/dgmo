// ============================================================
// org — the node limit (#2504, #2618)
// ============================================================
//
// MAX_ORG_NODES = 250 is the owner's choice (2026-12-02, #2618): real
// organizations of ~70 people draw good charts, and the cap measured for
// #2504 (50) refused them. The number is not derived from a fit scale; wide
// input gets a small drawing and the author decides how to split it. There is
// no limit on the reports under one boss or the members of one [Container].
// Past the limit the parser keeps the first people in source order, drops the
// rest with their subtrees, and raises one error on the first one left out,
// naming the count. Not author-tunable.

import type { DiagnosticSpec } from '../diagnostics';

/** Most people one org chart draws; containers are not counted. */
export const MAX_ORG_NODES = 250;

export const ORG_DX = {
  TOO_MANY_NODES: {
    code: 'E_ORG_TOO_MANY_NODES',
    severity: 'error',
    chartType: 'org',
    title: 'Too many people',
    message: (p: { count?: number }) =>
      `This org chart has ${p.count ?? 'too many'} people; only the first ${MAX_ORG_NODES} are drawn. Split the chart into several org charts, one per department.`,
    hint: `Keep an org chart to ${MAX_ORG_NODES} people or fewer: split it into several org charts (one per department), or collapse a team into one box.`,
    example: `org\nBoss\n  Ana\n  Ben`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const ORG_DIAGNOSTICS: DiagnosticSpec[] = Object.values(ORG_DX);
