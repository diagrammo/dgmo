import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §21 (PERT Charts). Directives: time-unit, confidence, direction
// booleans (§1.9),
// node-detail, trials, seed, scrubber-trials, start-date, end-date,
// sprint-length, sprint-number, sprint-start, active-tag.
export const fixture: ConformanceFixture = {
  chartType: 'pert',
  structuralKeywords: ['tag'],
  specSection: '21',
  firstLineKeyword: 'pert',
  directives: [
    ...FRAME_DIRECTIVES,
    'no-legend',
    'time-unit',
    'confidence',
    'direction-tb',
    'direction-lr',
    'node-detail',
    'trials',
    'seed',
    'scrubber-trials',
    'start-date',
    'end-date',
    'sprint-length',
    'sprint-number',
    'sprint-start',
    'active-tag',
    'fill-tint',
    'fill-solid',
    'fill-outline',
    // Universal date directives (§ BL-121).
    'year',
    'date-order',
    'no-current-year',
  ],
  pipeKeys: {
    node: ['description', 'confidence'],
  },
  enumChecks: [
    {
      directive: 'time-unit',
      // `sprint` is the sprint unit (decision #118); `s` and `sp` are removed.
      values: ['min', 'h', 'd', 'bd', 'w', 'm', 'q', 'y', 'sprint'],
    },
    { directive: 'confidence', values: ['high', 'medium', 'low'] },
    { directive: 'node-detail', values: ['compact', 'full'] },
  ],
};
