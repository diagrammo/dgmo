import type { HighlightFixture } from './_types';

export const fixture: HighlightFixture = {
  chartType: 'pestle',
  specSection: '46',
  source: `pestle E-bike subscriptions, UK, 2027
view: grid

political
  + Cycle-to-work cap raised  impact: high, likely: high, when: now
    Consultation closes in March
economic
  - Household budgets squeezed  impact: medium, likely: high
social
  - Fewer delivery roles  impact: low, likely: medium
legal
  Right-to-repair rules
`,
  assertions: [
    // A keyword in another chart type stays text here (#1734).
    { text: 'roles', role: 'default' },
    { text: 'pestle', role: 'chartType' },
    { text: 'political', role: 'controlKeyword' },
    { text: 'economic', role: 'controlKeyword' },
    { text: 'legal', role: 'controlKeyword' },
  ],
};
