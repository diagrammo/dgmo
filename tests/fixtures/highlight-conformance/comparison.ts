import type { HighlightFixture } from './_types';

export const fixture: HighlightFixture = {
  chartType: 'comparison',
  specSection: '44',
  source: `comparison Where the jobs run
direction-tb
tag Fit as f marks checks colored
  Gap
  Meets
criteria
  Review the roles list
  Compute  lower-better

BigQuery
  highlight
  Review: Meets
  Compute: $3,800
`,
  assertions: [
    // A keyword in another chart type stays text here (#1734).
    { text: 'roles', role: 'default' },
    { text: 'comparison', role: 'chartType' },
    { text: 'direction-tb', role: 'keyword' },
    { text: 'marks', role: 'keyword' },
    { text: 'colored', role: 'keyword' },
    { text: 'criteria', role: 'controlKeyword' },
    { text: 'lower-better', role: 'keyword' },
  ],
};
