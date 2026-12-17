import type { HighlightFixture } from './_types';

export const fixture: HighlightFixture = {
  chartType: 'qr',
  specSection: '45',
  source: `qr Ada Lovelace
contact
  org: roles Guild
  mobile: 07700900123
  email: ada@example.com
  website: https://example.com
direction-lr
no-details
contact-mecard
`,
  assertions: [
    { text: 'qr', role: 'chartType' },
    { text: 'contact', role: 'controlKeyword' },
    { text: 'mobile', role: 'propertyName' },
    { text: 'roles', role: 'default' },
    { text: 'email', role: 'propertyName' },
    { text: 'website', role: 'propertyName' },
    { text: 'direction-lr', role: 'keyword' },
    { text: 'no-details', role: 'keyword' },
    { text: 'contact-mecard', role: 'keyword' },
  ],
};
