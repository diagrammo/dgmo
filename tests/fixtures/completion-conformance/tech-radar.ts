import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §20 (Tech Radar). One directive: no-blip-legend (listing default-on
// per decision #48; legacy `show-blip-legend` is a no-op). `rings` is a
// structural block keyword, and so are the four quadrant positions that
// lead a quadrant header (`top-left Tools`, #3474). Blip lines carry the
// metadata keys (ring, trend).
export const fixture: ConformanceFixture = {
  chartType: 'tech-radar',
  structuralKeywords: [
    'rings',
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
  ],
  specSection: '20',
  firstLineKeyword: 'tech-radar',
  directives: [...FRAME_DIRECTIVES, 'no-legend', 'no-blip-legend'],
  pipeKeys: {
    // Stuffed into `node`: the conformance shape has one context. The spec's
    // only metadata is on blips: ring, trend.
    node: ['ring', 'trend'],
  },
};
