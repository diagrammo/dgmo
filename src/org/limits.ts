// ============================================================
// org — the node limit and the sibling limit (#2504)
// ============================================================
//
// The org layout puts every child of one parent on one rank and the preview
// fits the whole chart to the canvas, so wide input shrinks everything: 250
// reports under one boss drew a 42,520 px wide chart, a 120-member container
// a column 7,125 px tall. Values were measured on the default 1200x800 canvas
// (2026-11-30) as the fit scale min(1200/width, 800/height, 1) of layoutOrg:
//   - Reports under one boss (one rank, 170 px per card): 12 reports scale
//     0.57; 14, 0.49; 20, 0.35; 40, 0.18; 80, 0.09.
//   - Members of one [Container] (one column, 58 px per card): 22 members
//     scale 0.54; 24, 0.50; 26, 0.47; 40, 0.32.
//   - Binary tree, first N nodes in source order: 40 nodes scale 0.68; 50,
//     0.51; 60, 0.41; 127 (depth 7), 0.19; 255 (depth 8), 0.10.
//   - Fan-out 3 prefixes: 60 nodes 0.66, 80 nodes 0.47. Fan-out 5: 80 nodes
//     0.51. Fan-out 8: 60 nodes 0.55, 80 nodes 0.39.
// MAX_ORG_SIBLINGS = 13 keeps one boss with that many reports at about 0.53
// of its natural size; the container column is always the narrower case.
// MAX_ORG_NODES = 50 keeps the worst measured shape (the binary tree) at 0.51
// and every wider fan-out above it.
// Past a limit the parser keeps the first items in source order, drops the
// rest with their subtrees, and raises one error on the first item left out,
// naming the count. Not author-tunable: crowding is the renderer's decision
// (dgmo/CLAUDE.md → Output rules).

import type { DiagnosticSpec } from '../diagnostics';

/** Most people one org chart draws; containers are not counted. */
export const MAX_ORG_NODES = 50;

/** Most children under one parent, and most members in one container. */
export const MAX_ORG_SIBLINGS = 13;

/**
 * Widest export viewBox (px) one parent with MAX_ORG_SIBLINGS reports may
 * produce, measured 2026-11-30 at exactly 2,300 for 13 reports. A test asserts it, so a layout change that widens the chart past
 * the measured bound fails there instead of shipping silently.
 */
export const MAX_ORG_VIEWBOX_WIDTH = 2300;

export const ORG_DX = {
  TOO_MANY_NODES: {
    code: 'E_ORG_TOO_MANY_NODES',
    severity: 'error',
    chartType: 'org',
    title: 'Too many people',
    message: (p) =>
      `This org chart has ${(p.count as number) ?? 'too many'} people; only the first ${MAX_ORG_NODES} are drawn. Split the chart into several org charts, one per department.`,
    hint: `Keep an org chart to ${MAX_ORG_NODES} people or fewer: split it into several org charts (one per department), or collapse a team into one box.`,
    example: `org\nBoss\n  Ana\n  Ben`,
  },
  TOO_MANY_SIBLINGS: {
    code: 'E_ORG_TOO_MANY_SIBLINGS',
    severity: 'error',
    chartType: 'org',
    title: 'Too many reports under one parent',
    message: (p) =>
      `This parent has ${(p.count as number) ?? 'too many'} direct reports (or container members); only the first ${MAX_ORG_SIBLINGS} are drawn. Group them under sub-teams, or split the chart.`,
    hint: `Keep ${MAX_ORG_SIBLINGS} or fewer under one parent or in one [Container]: group the rest under sub-teams, or split the chart.`,
    example: `org\nBoss\n  Lead A\n    Ana\n    Ben\n  Lead B\n    Cy\n    Di`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const ORG_DIAGNOSTICS: DiagnosticSpec[] = Object.values(ORG_DX);
