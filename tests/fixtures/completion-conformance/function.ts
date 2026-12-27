import type { ConformanceFixture } from './_types';
import {
  FRAME_DIRECTIVES,
  Y_AXIS_DIRECTIVES,
  NUMBER_FORMAT_DIRECTIVES,
} from './_frame';

// Spec §16 / §15.4. Functional family — colon REQUIRED between name and
// expression (§15.4). `x-axis` sets the sampled range; `fill` shades the
// area below curves.
export const fixture: ConformanceFixture = {
  chartType: 'function',
  specSection: '16',
  firstLineKeyword: 'function',
  directives: [
    ...FRAME_DIRECTIVES,
    // #1831 number format.
    ...NUMBER_FORMAT_DIRECTIVES,
    // #1830 axis range and scale.
    ...Y_AXIS_DIRECTIVES,
    'no-legend',
    'x-axis',
    'y-axis',
    'fill',
    // §1.9 fill family, solid-only: fill-outline warns (#3452).
    'fill-tint',
    'fill-solid',
  ],
  pipeKeys: {},
};
