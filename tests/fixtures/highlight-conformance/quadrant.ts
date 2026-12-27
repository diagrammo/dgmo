import type { HighlightFixture } from './_types';

export const fixture: HighlightFixture = {
  chartType: 'quadrant',
  specSection: '17',
  source: `quadrant Crew
x-labels Low Skill, High Skill
y-labels Low Loyalty, High Loyalty

top-right Promote green
top-left Train yellow
bottom-right Watch purple
bottom-left Maroon red

Quartermaster 0.9 0.95
Review the roles list
`,
  assertions: [
    // A keyword in another chart type stays text here (#1734).
    { text: 'roles', role: 'default' },
    { text: 'quadrant', role: 'chartType' },
    { text: 'x-labels', role: 'keyword' },
    { text: 'y-labels', role: 'keyword' },
    { text: 'top-right', role: 'keyword' },
    { text: 'top-left', role: 'keyword' },
    { text: 'bottom-right', role: 'keyword' },
    { text: 'bottom-left', role: 'keyword' },
  ],
};
