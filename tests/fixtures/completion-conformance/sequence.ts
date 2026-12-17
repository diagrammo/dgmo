import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §3 (Sequence) §2.7 Options: autonumber, activations, active-tag,
// no-notes, no-note-tint, collapse-notes.
// the fill family via FILL_FAMILY_CAPABLE.
export const fixture: ConformanceFixture = {
  chartType: 'sequence',
  structuralKeywords: ['if', 'else', 'loop', 'parallel', 'note', 'tag', 'view'],
  specSection: '3',
  firstLineKeyword: 'sequence',
  directives: [
    ...FRAME_DIRECTIVES,
    'no-legend',
    'autonumber',
    'activations',
    'active-tag',
    'fill-tint',
    'fill-solid',
    'fill-outline',
    'no-notes',
    'no-note-tint',
    'collapse-notes',
  ],
  pipeKeys: {},
  enumChecks: [{ directive: 'activations', values: ['on', 'off'] }],
};
