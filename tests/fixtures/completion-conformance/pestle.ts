import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §46: the eight section keywords, `view:`, and the factor metadata
// impact, likely, when, trend.
export const fixture: ConformanceFixture = {
  chartType: 'pestle',
  structuralKeywords: [
    'political',
    'economic',
    'social',
    'technological',
    'legal',
    'environmental',
    'ethical',
    'demographic',
  ],
  specSection: '46',
  firstLineKeyword: 'pestle',
  directives: [
    ...FRAME_DIRECTIVES,
    'view',
    // §1.9 fill family (#3452).
    'fill-tint',
    'fill-solid',
    'fill-outline',
  ],
  pipeKeys: {
    node: ['impact', 'likely', 'when', 'trend'],
  },
  enumChecks: [
    {
      directive: 'view',
      values: ['grid', 'matrix', 'radar', 'swot', 'ranked'],
    },
  ],
};
