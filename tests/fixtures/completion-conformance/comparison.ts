import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §44: tag (a scale when it carries `marks`), criteria, scale,
// direction-lr / direction-tb, active-tag, no-legend, no-auto-color.
export const fixture: ConformanceFixture = {
  chartType: 'comparison',
  structuralKeywords: ['tag', 'criteria'],
  specSection: '44',
  firstLineKeyword: 'comparison',
  directives: [
    ...FRAME_DIRECTIVES,
    'scale',
    'direction-lr',
    'direction-tb',
    'active-tag',
    'no-legend',
    'no-auto-color',
  ],
  pipeKeys: {},
};
