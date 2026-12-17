import type { ConformanceFixture } from './_types';
import { FRAME_DIRECTIVES } from './_frame';

// Spec §45.2 (kinds) and §45.5 (options).
export const fixture: ConformanceFixture = {
  chartType: 'qr',
  structuralKeywords: ['link', 'wifi', 'contact', 'event', 'place', 'payload'],
  specSection: '45',
  firstLineKeyword: 'qr',
  directives: [
    ...FRAME_DIRECTIVES,
    'direction-lr',
    'direction-tb',
    'no-details',
    'maps-google',
    'maps-apple',
    'contact-mecard',
    'fill-tint',
    'fill-solid',
    'fill-outline',
  ],
  pipeKeys: {},
};
