import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §40: section keywords, tag, active-tag, x-labels, y-labels, no-axes, no-tint-items.
export const fixture: ConformanceFixture = {
  chartType: 'swot',
  structuralKeywords: [
    'tag',
    'strengths',
    'weaknesses',
    'opportunities',
    'threats',
  ],
  specSection: '40',
  firstLineKeyword: 'swot',
  directives: [
    ...FRAME_DIRECTIVES,
    'no-legend',
    'active-tag',
    'x-labels',
    'y-labels',
    'no-axes',
    'no-tint-items',
    // §1.9 fill family (#3452).
    'fill-tint',
    'fill-solid',
    'fill-outline',
  ],
  pipeKeys: {},
};
