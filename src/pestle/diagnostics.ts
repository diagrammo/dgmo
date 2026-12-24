// ============================================================
// PESTLE Diagnostic Catalog
// ============================================================
//
// Every coded diagnostic the PESTLE parser emits. The parser reaches these
// through `emit(PESTLE_DX.<KEY>, line, params)`, so catalog consumers can list
// them without re-typing the wording. Every message builder tolerates `{}`.

import type { DiagnosticSpec } from '../diagnostics';

export const PESTLE_DX = {
  NO_SECTIONS: {
    code: 'E_PESTLE_NO_SECTIONS',
    severity: 'error',
    chartType: 'pestle',
    title: 'No sections',
    message: () =>
      'A PESTLE needs at least one section, like `political` or `economic`.',
    hint: 'Write a section line at indent 0, then its factors indented under it.',
    example: `pestle\n\npolitical\n  + Grant scheme extended`,
  },
  UNKNOWN_SECTION: {
    code: 'E_PESTLE_UNKNOWN_SECTION',
    severity: 'error',
    chartType: 'pestle',
    title: 'Unknown section',
    message: (p) =>
      `Unknown section '${(p.word as string) ?? 'word'}'. Did you mean '${(p.nearest as string) ?? 'political'}'?`,
    hint: 'A line at indent 0 opens one of: political, economic, social, technological, legal, environmental, ethical, demographic.',
    example: `pestle\n\npolitics\n  + Grant scheme extended`,
  },
  DUPLICATE_SECTION: {
    code: 'E_PESTLE_DUPLICATE_SECTION',
    severity: 'error',
    chartType: 'pestle',
    title: 'Duplicate section',
    message: (p) =>
      `Section '${(p.section as string) ?? 'political'}' appears more than once.`,
    hint: 'Merge the factors under one section line.',
    example: `pestle\n\npolitical\n  + Grant scheme extended\npolitical\n  - Election due`,
  },
  ORPHAN_FACTOR: {
    code: 'E_PESTLE_ORPHAN_FACTOR',
    severity: 'error',
    chartType: 'pestle',
    title: 'Factor before a section',
    message: (p) =>
      `Factor '${(p.factor as string) ?? 'factor'}' comes before any section.`,
    hint: 'Put a section line above it, like `political` or `economic`.',
    example: `pestle\n\n  + Grant scheme extended\npolitical\n  - Election due`,
  },
  TOO_DEEP: {
    code: 'E_PESTLE_TOO_DEEP',
    severity: 'error',
    chartType: 'pestle',
    title: 'Nested too deep',
    message: (p) =>
      `'${(p.line as string) ?? 'line'}' is nested too deep. A factor takes one note level.`,
    hint: 'Move the line up to the note level, or make it a factor of its own.',
    example: `pestle\n\npolitical\n  + Grant scheme extended\n    Budget in March\n      Treasury paper`,
  },
  BAD_VALUE: {
    code: 'W_PESTLE_BAD_VALUE',
    severity: 'warning',
    chartType: 'pestle',
    title: 'Unknown value',
    message: (p) =>
      `'${(p.key as string) ?? 'impact'}: ${(p.value as string) ?? 'value'}' is not a value it takes. Use one of: ${(p.allowed as string) ?? 'low, medium, high'}. The value is ignored.`,
    hint: '`impact:` and `likely:` take low, medium, high or 1, 2, 3; `when:` takes now, 1-3y, 3-5y; `trend:` takes new, up, down, stable.',
    example: `pestle\n\npolitical\n  + Grant scheme extended  impact: huge`,
  },
  UNKNOWN_VIEW: {
    code: 'W_PESTLE_UNKNOWN_VIEW',
    severity: 'warning',
    chartType: 'pestle',
    title: 'Unknown view',
    message: (p) =>
      `Unknown view '${(p.view as string) ?? 'view'}'. Use one of: grid, matrix, radar, swot, ranked. Drawing the grid.`,
    hint: 'Write `view: grid`, or leave the line out for the grid.',
    example: `pestle\nview: table\n\npolitical\n  + Grant scheme extended`,
  },
  VIEW_NOT_DRAWN: {
    code: 'W_PESTLE_VIEW_NOT_DRAWN',
    severity: 'warning',
    chartType: 'pestle',
    title: 'View not available yet',
    message: (p) =>
      `The '${(p.view as string) ?? 'ranked'}' view is not drawn yet. Drawing the grid.`,
    hint: 'Only `view: grid`, `view: matrix`, `view: radar` and `view: swot` draw today; `view: ranked` is coming.',
    example: `pestle\nview: ranked\n\npolitical\n  + Grant scheme extended`,
  },
  EMPTY_SECTION: {
    code: 'W_PESTLE_EMPTY_SECTION',
    severity: 'warning',
    chartType: 'pestle',
    title: 'Empty section',
    message: (p) =>
      `Section '${(p.section as string) ?? 'legal'}' has no factors, so its panel says "None listed".`,
    hint: 'Indent at least one factor under the section line, or leave the section out.',
    example: `pestle\n\npolitical\n  + Grant scheme extended\nlegal`,
  },
  ALL_HIGH: {
    code: 'W_PESTLE_ALL_HIGH',
    severity: 'warning',
    chartType: 'pestle',
    title: 'Nothing stands out',
    message: (p) =>
      `${(p.high as number) ?? 0} of ${(p.total as number) ?? 0} factors are high impact, so nothing stands out.`,
    hint: 'Keep `impact: high` for the few factors that would change the plan.',
    example: `pestle\n\npolitical\n  + Grant scheme  impact: high\n  - Election  impact: high\neconomic\n  - Rates rise  impact: high`,
  },
  LOW_SCORE: {
    code: 'W_PESTLE_LOW_SCORE',
    severity: 'warning',
    chartType: 'pestle',
    title: 'Low-scoring factor',
    message: (p) =>
      `'${(p.factor as string) ?? 'factor'}' scores ${(p.score as number) ?? 1} of 9 (impact × likely): a candidate to drop.`,
    hint: 'A factor that is both low impact and unlikely rarely earns its place.',
    example: `pestle\n\npolitical\n  - Minor rule change  impact: low, likely: low`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const PESTLE_DIAGNOSTICS: DiagnosticSpec[] = Object.values(PESTLE_DX);
