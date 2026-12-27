import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §17 / §16.2. Options: rotate (enum), max, word-size, color-by (enum), heat.
export const fixture: ConformanceFixture = {
  chartType: 'wordcloud',
  specSection: '17',
  firstLineKeyword: 'wordcloud',
  directives: [
    ...FRAME_DIRECTIVES,
    'rotate',
    'max',
    'word-size',
    'color-by',
    'heat',
  ],
  pipeKeys: {},
  enumChecks: [
    { directive: 'rotate', values: ['none', 'mixed', 'angled'] },
    { directive: 'color-by', values: ['word', 'none'] },
  ],
};
