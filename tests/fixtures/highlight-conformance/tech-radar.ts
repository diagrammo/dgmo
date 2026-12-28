import type { HighlightFixture } from './_types';

// Tech-radar exposes a name-collision: `ring` is both a chart-type keyword
// AND a pipe-metadata key here. The current
// highlighter doesn't context-distinguish, so they stay as `chartType`
// even after a `|`. Documented limitation — fixture asserts only on
// the unambiguous tokens until contextual override lands.
export const fixture: HighlightFixture = {
  chartType: 'tech-radar',
  specSection: '20',
  source: `tech-radar Engineering Radar

rings
  Adopt
  Trial

top-left Tools
  Vite | ring: Adopt, trend: up
  Review the roles list
`,
  assertions: [
    // A keyword in another chart type stays text here (#1734).
    { text: 'roles', role: 'default' },
    { text: 'tech-radar', role: 'chartType' },
    { text: 'rings', role: 'keyword' },
    { text: 'top-left', role: 'keyword' },
    { text: 'trend', role: 'keyword' },
  ],
};
