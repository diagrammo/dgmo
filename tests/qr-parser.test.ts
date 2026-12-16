import { describe, it, expect } from 'vitest';
import { parseQr } from '../src/qr/parser';

const payload = (src: string): string | null => parseQr(src).payload;
/** `[code, line]` of every diagnostic. */
const codes = (src: string): [string | undefined, number][] =>
  parseQr(src).diagnostics.map((d) => [d.code, d.line]);

const event = (...fields: string[]): string =>
  ['qr Thing', 'event', ...fields.map((f) => `  ${f}`)].join('\n');
const wifi = (...fields: string[]): string =>
  ['qr Thing', 'wifi', ...fields.map((f) => `  ${f}`)].join('\n');

/**
 * The worked examples of the decisions page (2026-12-13-qr-codes-decisions).
 * Each expected payload was decoded from the code drawn beside the example.
 */
const EXAMPLES: [name: string, source: string, payload: string][] = [
  [
    'menu',
    `qr See our menu
subtitle Lighthouse Quay Café
link https://lh.example/menu
footnote Scan with your phone camera`,
    'https://lh.example/menu',
  ],
  [
    'call-us',
    `qr Call the café
link tel:+44 20 7946 0123
fill-outline
palette atlas`,
    'tel:+442079460123',
  ],
  [
    'guest-wifi',
    `qr Guest Wi-Fi
subtitle Welcome — make yourself at home
wifi
  network: Lighthouse Guest
  password: kraken;tide42
footnote Point your phone camera at the code
direction-lr
fill-solid`,
    'WIFI:T:WPA;S:Lighthouse Guest;P:kraken\\;tide42;;',
  ],
  [
    'cafe-wifi',
    `qr Free Wi-Fi
subtitle Harbour Café
wifi
  network: Harbour Café Free
  security: none
palette nord`,
    'WIFI:T:nopass;S:Harbour Café Free;;',
  ],
  [
    'office-wifi',
    `qr Meeting rooms
wifi
  network: LQ-Rooms
  password: mooring-line-7
  hidden: yes
no-details
palette tokyo-night dark`,
    'WIFI:T:WPA;S:LQ-Rooms;P:mooring-line-7;H:true;;',
  ],
  [
    'business-card',
    `qr Marin Okafor
subtitle Harbourmaster · Lighthouse Quay Ops
contact
  role: Harbourmaster
  org: Lighthouse Quay Ops
  mobile: +44 7700 900123
  email: marin@lighthouse.example
direction-lr
aspect 85:55`,
    'BEGIN:VCARD\nVERSION:3.0\nN:Okafor;Marin\nFN:Marin Okafor\nORG:Lighthouse Quay Ops\nTITLE:Harbourmaster\nTEL;TYPE=CELL:+447700900123\nEMAIL:marin@lighthouse.example\nEND:VCARD',
  ],
  [
    'babysitter',
    `qr Who to call
subtitle Sam Reyes — evenings
contact
  name: Sam Reyes
  mobile: +44 7700 900456
contact-mecard
fill-outline
palette catppuccin`,
    'MECARD:N:Reyes,Sam;TEL:+447700900456;;',
  ],
  [
    'maya-party',
    `qr Maya's 7th birthday
subtitle Saturday 17 April · 2–5 pm
event
  when: 2027-04-17 14:00 -> 17:00
  where: 12 Willow Lane
  description: Bring a swimsuit and a towel
footnote Scan to put it in your calendar
fill-solid`,
    "BEGIN:VEVENT\nSUMMARY:Maya's 7th birthday\nDTSTART:20270417T140000\nDTEND:20270417T170000\nLOCATION:12 Willow Lane\nDESCRIPTION:Bring a swimsuit and a towel\nEND:VEVENT",
  ],
  [
    'swim-class',
    `qr Thursday swim class
subtitle Thursdays 6:30–7:30 pm, to 25 March
event
  when: 2027-01-14 18:30 -> 19:30
  where: Quay Leisure Centre
  every: week
  until: 2027-03-25
  tz: Europe/London
direction-lr`,
    'BEGIN:VEVENT\nSUMMARY:Thursday swim class\nDTSTART:20270114T183000Z\nDTEND:20270114T193000Z\nRRULE:FREQ=WEEKLY;UNTIL=20270325T183000Z\nLOCATION:Quay Leisure Centre\nEND:VEVENT',
  ],
  [
    'book-club',
    `qr Book club
subtitle Second Sunday of the month, 7 pm
event
  when: 2027-02-14 19:00 -> 21:00
  where: The Snug, Harbour Café
  every: month by weekday
  count: 6
fill-outline
palette nord`,
    'BEGIN:VEVENT\nSUMMARY:Book club\nDTSTART:20270214T190000\nDTEND:20270214T210000\nRRULE:FREQ=MONTHLY;BYDAY=2SU;COUNT=6\nLOCATION:The Snug, Harbour Café\nEND:VEVENT',
  ],
  [
    'where-to-park',
    `qr Where to park
subtitle Quay car park, level 2
place
  at: 50.7952, -1.1068
footnote 2 minutes' walk to the café`,
    'geo:50.7952,-1.1068',
  ],
  [
    'find-the-shop',
    `qr Find the shop
subtitle Lighthouse Quay Chandlery
place
  address: 9 Quay Road, Portsmouth PO1 3AA
maps-google
direction-lr
fill-solid
palette catppuccin`,
    'https://www.google.com/maps/search/?api=1&query=9+Quay+Road%2C+Portsmouth+PO1+3AA',
  ],
  [
    'washing-machine',
    `qr Washing machine
payload Recycling goes out Monday night. Glass every other week — next is 11 Jan.
no-title
footnote Scan me`,
    'Recycling goes out Monday night. Glass every other week — next is 11 Jan.',
  ],
  [
    'pale-theme',
    `qr Guest Wi-Fi
wifi
  network: Lighthouse Guest
  password: kraken;tide42
palette Pale
  light
    bg #ffffff
    text #d6dbe0
    primary #c9d3dd`,
    'WIFI:T:WPA;S:Lighthouse Guest;P:kraken\\;tide42;;',
  ],
];

describe('qr — the decisions page', () => {
  it.each(EXAMPLES)('%s encodes the page’s payload', (_name, src, want) => {
    const qr = parseQr(src);
    expect(qr.payload).toBe(want);
    // The page's `Pale` palette is cut short, which the palette reader reports.
    expect(
      qr.diagnostics.filter((d) => d.code !== 'W_PALETTE_INVALID')
    ).toEqual([]);
    expect(qr.error).toBeNull();
  });

  it('swim-class with until: and count: is an error on line 6', () => {
    const src = `qr Thursday swim class
event
  when: 2027-01-14 18:30 -> 19:30
  every: week
  until: 2027-03-25
  count: 11`;
    expect(codes(src)).toEqual([['E_QR_UNTIL_AND_COUNT', 6]]);
    expect(parseQr(src).payload).toBeNull();
    expect(parseQr(src).error).toMatch(/^Line 6: /);
  });
});

describe('qr — the parsed form', () => {
  it('carries the kind, fields, frame and options', () => {
    const qr = parseQr(EXAMPLES[2]![1]);
    expect(qr.title).toBe('Guest Wi-Fi');
    expect(qr.kind).toBe('wifi');
    expect(qr.kindLineNumber).toBe(3);
    expect(qr.fields).toEqual({
      network: { value: 'Lighthouse Guest', lineNumber: 4 },
      password: { value: 'kraken;tide42', lineNumber: 5 },
    });
    expect(qr.frame?.subtitle).toBe('Welcome — make yourself at home');
    expect(qr.frame?.footnote?.lines).toEqual([
      'Point your phone camera at the code',
    ]);
    expect(qr.options).toEqual({
      direction: 'lr',
      fillMode: 'solid',
      noDetails: false,
      noTitle: false,
      mecard: false,
    });
  });

  it('takes the last fill and map word', () => {
    const { options } = parseQr(
      'qr P\nplace\n  at: 1, 2\nfill-solid\nfill-tint\nmaps-google\nmaps-apple\nno-title\nno-details'
    );
    expect(options).toEqual({
      direction: 'tb',
      noDetails: true,
      noTitle: true,
      maps: 'apple',
      mecard: false,
    });
  });

  it('reads CRLF source', () => {
    expect(payload('qr A\r\nwifi\r\n  network: Net\r\n')).toBe(
      'WIFI:T:WPA;S:Net;;'
    );
  });

  it('refuses a file that is not a qr chart', () => {
    expect(parseQr('pie A').error).toContain('qr [Title]');
    expect(parseQr('').error).toBe('No content provided');
    expect(parseQr('// only a comment').error).toContain('qr [Title]');
  });
});

describe('qr — contents per kind', () => {
  it('sends a text link to the number only, and leaves mailto alone', () => {
    expect(payload('qr A\nlink sms:+44 7700 900123?body=hi there')).toBe(
      'sms:+447700900123'
    );
    expect(payload('qr A\nlink mailto:a@b.example?subject=Hi')).toBe(
      'mailto:a@b.example?subject=Hi'
    );
  });

  it('escapes every special character of a Wi-Fi value', () => {
    expect(payload(wifi('network: a\\b;c,d"e:f', 'password: :'))).toBe(
      'WIFI:T:WPA;S:a\\\\b\\;c\\,d\\"e\\:f;P:\\:;;'
    );
  });

  it('writes no password for an open network', () => {
    expect(payload(wifi('network: N', 'password: x', 'security: none'))).toBe(
      'WIFI:T:nopass;S:N;;'
    );
  });

  it('writes every contact field, as vCard and as MeCard', () => {
    const src = `qr Front desk
contact
  name: Ana Maria Silva
  role: Manager
  org: Quay; Sons
  mobile: 07700 900 123
  phone: 020 7946 0123
  email: ana@quay.example
  website: https://quay.example
  address: 9 Quay Road, Portsmouth`;
    expect(payload(src)).toBe(
      [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'N:Silva;Ana Maria',
        'FN:Ana Maria Silva',
        'ORG:Quay\\; Sons',
        'TITLE:Manager',
        'TEL;TYPE=CELL:07700900123',
        'TEL;TYPE=WORK:02079460123',
        'EMAIL:ana@quay.example',
        'URL:https://quay.example',
        'ADR;TYPE=WORK:;;9 Quay Road\\, Portsmouth;;;;',
        'END:VCARD',
      ].join('\n')
    );
    expect(payload(`${src}\ncontact-mecard`)).toBe(
      'MECARD:N:Silva,Ana Maria;TEL:07700900123;TEL:02079460123;EMAIL:ana@quay.example;URL:https\\://quay.example;ADR:9 Quay Road, Portsmouth;;'
    );
  });

  it('reads a one-word name as the given name', () => {
    expect(payload('qr Sam\ncontact\n  mobile: 1')).toContain('N:;Sam\nFN:Sam');
    expect(payload('qr Sam\ncontact\ncontact-mecard')).toBe('MECARD:N:Sam;;');
  });

  it('opens a place in the chosen map app', () => {
    const at = 'qr P\nplace\n  at: +50.7952,-1.1068\n';
    expect(payload(`${at}maps-google`)).toBe(
      'https://www.google.com/maps/search/?api=1&query=50.7952,-1.1068'
    );
    expect(payload(`${at}maps-apple`)).toBe(
      'https://maps.apple.com/place?coordinate=50.7952,-1.1068'
    );
    expect(payload('qr P\nplace\n  address: A & B\nmaps-apple')).toBe(
      'https://maps.apple.com/place?address=A+%26+B'
    );
  });

  it('keeps an indented payload as written, without the shared indent', () => {
    const src = `qr Card
payload
  BEGIN:VCARD
    folded
  // kept

  END:VCARD

no-title`;
    expect(payload(src)).toBe('BEGIN:VCARD\n  folded\n// kept\n\nEND:VCARD');
    expect(codes(src)).toEqual([]);
  });
});

describe('qr — event times', () => {
  const lines = (...fields: string[]): string[] =>
    payload(event(...fields))!
      .split('\n')
      .slice(2, -1);

  it('writes an all-day event, its end the day after the last', () => {
    expect(lines('when: 2027-04-17')).toEqual(['DTSTART;VALUE=DATE:20270417']);
    expect(lines('when: 2027-04-30 -> 2027-04-30', 'tz: Asia/Tokyo')).toEqual([
      'DTSTART;VALUE=DATE:20270430',
      'DTEND;VALUE=DATE:20270501',
    ]);
  });

  it('writes a moment when there is no end', () => {
    expect(lines('when: 2027-04-17 14:00')).toEqual([
      'DTSTART:20270417T140000',
    ]);
  });

  it('turns zone times into UTC, across summer time and midnight', () => {
    expect(
      lines('when: 2027-07-01 20:00 -> 21:30', 'tz: America/Los_Angeles')
    ).toEqual(['DTSTART:20270702T030000Z', 'DTEND:20270702T043000Z']);
  });

  it('keeps the last occurrence on the until: date', () => {
    const rule = (...f: string[]): string => lines(...f).at(-1)!;
    expect(rule('when: 2027-04-17', 'every: week', 'until: 2027-05-01')).toBe(
      'RRULE:FREQ=WEEKLY;UNTIL=20270501'
    );
    expect(
      rule('when: 2027-04-17 09:00', 'every: day', 'until: 2027-05-01')
    ).toBe('RRULE:FREQ=DAILY;UNTIL=20270501T090000');
    // The rule steps from 18:30Z, so that is the last occurrence's time even
    // after London's clocks change.
    expect(
      rule(
        'when: 2027-01-14 18:30',
        'every: week',
        'until: 2027-04-29',
        'tz: Europe/London'
      )
    ).toBe('RRULE:FREQ=WEEKLY;UNTIL=20270429T183000Z');
    // 7 pm in Los Angeles is already the next day in UTC.
    expect(
      rule(
        'when: 2027-01-14 19:00',
        'every: week',
        'until: 2027-01-28',
        'tz: America/Los_Angeles'
      )
    ).toBe('RRULE:FREQ=WEEKLY;UNTIL=20270129T030000Z');
  });

  it.each([
    // The second Sunday, 7 pm in Los Angeles, is a Monday in UTC: 9th to 15th.
    [
      'when: 2027-02-14 19:00',
      'month by weekday',
      'America/Los_Angeles',
      'BYDAY=MO;BYMONTHDAY=9,10,11,12,13,14,15',
    ],
    [
      'when: 2027-02-28 19:00',
      'month by last weekday',
      'America/Los_Angeles',
      'BYDAY=MO;BYMONTHDAY=-6,-5,-4,-3,-2,-1,1',
    ],
    // The first Sunday, 8 am in Tokyo, is a Saturday in UTC.
    [
      'when: 2027-02-07 08:00',
      'month by weekday',
      'Asia/Tokyo',
      'BYDAY=SA;BYMONTHDAY=-1,1,2,3,4,5,6',
    ],
    [
      'when: 2027-02-28 08:00',
      'month by last weekday',
      'Asia/Tokyo',
      'BYDAY=SA;BYMONTHDAY=-8,-7,-6,-5,-4,-3,-2',
    ],
    // The 1st in Sydney is the last day of the month before in UTC.
    ['when: 2027-02-01 09:00', 'month', 'Australia/Sydney', 'BYMONTHDAY=-1'],
    [
      'when: 2027-02-01 09:00',
      '2 months',
      'Australia/Sydney',
      'BYMONTHDAY=-1;INTERVAL=2',
    ],
    // Same date in UTC: the plain rule.
    [
      'when: 2027-02-14 14:00',
      'month by weekday',
      'America/Los_Angeles',
      'BYDAY=2SU',
    ],
  ])('%s, %s in %s keeps its own weekday', (when, every, tz, rule) => {
    expect(lines(when, `every: ${every}`, `tz: ${tz}`).at(-1)).toBe(
      `RRULE:FREQ=MONTHLY;${rule}`
    );
  });

  it.each([
    ['2027-01-24 19:00', 'month by weekday', 'America/Los_Angeles'],
    ['2027-01-31 19:00', 'month by weekday', 'America/Los_Angeles'],
    ['2027-01-29 08:00', 'month by weekday', 'Asia/Tokyo'],
    ['2027-01-28 19:00', 'month', 'America/Los_Angeles'],
    ['2027-01-31 19:00', '3 months', 'America/Los_Angeles'],
    ['2027-01-29 08:00', 'month', 'Asia/Tokyo'],
    ['2027-02-28 19:00', 'year', 'America/Los_Angeles'],
    ['2027-03-01 08:00', 'year', 'Asia/Tokyo'],
  ])('%s every %s in %s has no rule in UTC, so no code', (when, every, tz) => {
    const src = event(`when: ${when}`, `every: ${every}`, `tz: ${tz}`);
    const qr = parseQr(src);
    expect(qr.payload).toBeNull();
    expect(qr.diagnostics).toMatchObject([{ line: 4, severity: 'error' }]);
    expect(qr.error).toContain('Remove `tz:`');
    // The same event with no zone is drawn.
    expect(payload(event(`when: ${when}`, `every: ${every}`))).not.toBeNull();
  });

  it.each([
    ['day', 'FREQ=DAILY'],
    ['week', 'FREQ=WEEKLY'],
    ['2 weeks', 'FREQ=WEEKLY;INTERVAL=2'],
    ['10 days', 'FREQ=DAILY;INTERVAL=10'],
    ['3 months', 'FREQ=MONTHLY;INTERVAL=3'],
    ['month', 'FREQ=MONTHLY'],
    ['month by weekday', 'FREQ=MONTHLY;BYDAY=4SU'],
    ['month by last weekday', 'FREQ=MONTHLY;BYDAY=-1SU'],
    ['year', 'FREQ=YEARLY'],
  ])('every: %s', (cadence, rule) => {
    expect(lines('when: 2027-02-28', `every: ${cadence}`).at(-1)).toBe(
      `RRULE:${rule}`
    );
  });
});

describe('qr — errors', () => {
  it.each<[string, string, string, number]>([
    ['no kind line', 'qr A\nno-title', 'E_QR_NO_KIND', 1],
    ['no network', wifi('password: x'), 'E_QR_MISSING_FIELD', 2],
    ['an empty network', wifi('network:'), 'E_QR_MISSING_FIELD', 2],
    ['no when', event('where: x'), 'E_QR_MISSING_FIELD', 2],
    ['an empty place', 'qr A\nplace', 'E_QR_MISSING_FIELD', 2],
    ['a nameless contact', 'qr\ncontact\n  org: x', 'E_QR_MISSING_FIELD', 2],
    ['a bare link', 'qr A\nlink', 'E_QR_MISSING_FIELD', 2],
    ['a bare payload', 'qr A\npayload\n', 'E_QR_MISSING_FIELD', 2],
    [
      'an address with no map app',
      'qr A\nplace\n  address: 9 Quay Road',
      'E_QR_ADDRESS_NEEDS_MAPS',
      3,
    ],
    [
      'at: and address:',
      'qr A\nplace\n  address: x\n  at: 1, 2\nmaps-google',
      'E_QR_AT_AND_ADDRESS',
      4,
    ],
    ['one number', 'qr A\nplace\n  at: 50.7', 'E_QR_BAD_COORDINATES', 3],
    ['latitude 91', 'qr A\nplace\n  at: 91, 0', 'E_QR_BAD_COORDINATES', 3],
    ['longitude 181', 'qr A\nplace\n  at: 0, -181', 'E_QR_BAD_COORDINATES', 3],
    ['a weekday', event('when: next Sunday'), 'E_QR_BAD_WHEN', 3],
    ['no year', event('when: 04-17'), 'E_QR_BAD_WHEN', 3],
    ['30 February', event('when: 2027-02-30'), 'E_QR_BAD_WHEN', 3],
    ['hour 25', event('when: 2027-02-03 25:00'), 'E_QR_BAD_WHEN', 3],
    [
      'an end before the start',
      event('when: 2027-02-03 22:00 -> 01:00'),
      'E_QR_BAD_WHEN',
      3,
    ],
    [
      'a date to a datetime',
      event('when: 2027-02-03 -> 2027-02-04 10:00'),
      'E_QR_BAD_WHEN',
      3,
    ],
  ])('%s', (_name, src, code, line) => {
    expect(codes(src)).toEqual([[code, line]]);
    const qr = parseQr(src);
    expect(qr.payload).toBeNull();
    expect(qr.error).toContain(`Line ${line}: `);
  });

  it.each([
    ['security', wifi('network: N', 'security: wep'), 4],
    ['hidden', wifi('network: N', 'hidden: maybe'), 4],
    ['every', event('when: 2027-01-01', 'every: Tuesday'), 4],
    ['until', event('when: 2027-01-01', 'every: day', 'until: May'), 5],
    ['count', event('when: 2027-01-01', 'every: day', 'count: 0'), 5],
  ])('a %s: it cannot read stops the code', (field, src, line) => {
    const qr = parseQr(src);
    expect(qr.payload).toBeNull();
    expect(qr.diagnostics).toMatchObject([
      { line, severity: 'error', message: expect.stringContaining(field) },
    ]);
  });

  it('payload beside a helper: the first kind is used', () => {
    const helperFirst = `qr A
wifi
  network: N
payload
  network: other
  text`;
    expect(codes(helperFirst)).toEqual([['E_QR_SECOND_KIND', 4]]);
    expect(payload(helperFirst)).toBe('WIFI:T:WPA;S:N;;');

    const payloadFirst = 'qr A\npayload Hello\nwifi\n  network: N';
    expect(codes(payloadFirst)).toEqual([['E_QR_SECOND_KIND', 3]]);
    expect(payload(payloadFirst)).toBe('Hello');
    expect(parseQr(payloadFirst).diagnostics[0]!.severity).toBe('error');
  });
});

describe('qr — warnings', () => {
  it('names an unknown field and still draws', () => {
    const src = wifi('network: N', 'pasword: x', 'when: 2027-01-01');
    const { diagnostics } = parseQr(src);
    expect(codes(src)).toEqual([
      ['W_QR_UNKNOWN_FIELD', 4],
      ['W_QR_UNKNOWN_FIELD', 5],
    ]);
    expect(diagnostics[0]!.message).toContain('Did you mean `password:`?');
    expect(payload(src)).toBe('WIFI:T:WPA;S:N;;');
  });

  it('a field with no colon is told to take one', () => {
    const { diagnostics } = parseQr(wifi('network: N', 'password x'));
    expect(diagnostics[0]).toMatchObject({
      code: 'W_QR_UNKNOWN_FIELD',
      line: 4,
      message: expect.stringContaining('`password:`'),
    });
  });

  it('keeps floating times under an unknown zone', () => {
    const src = event('when: 2027-01-14 18:30', 'tz: Mars/Olympus');
    expect(codes(src)).toEqual([['W_QR_UNKNOWN_ZONE', 4]]);
    expect(payload(src)).toContain('DTSTART:20270114T183000\n');
  });

  it.each(['until: 2027-03-25', 'count: 3'])(
    'ignores %s with no every:',
    (end) => {
      const src = event('when: 2027-01-14', end);
      expect(codes(src)).toEqual([['W_QR_END_WITHOUT_REPEAT', 4]]);
      expect(payload(src)).not.toContain('RRULE');
    }
  );

  it.each([
    'WIFI:T:WPA;P:x;;',
    'WIFI:T:WPA;S:Lighthouse Guest;P:kraken;tide42;;',
    'BEGIN:VCARD',
    'https://lh.example/my menu',
  ])('warns on a payload that breaks its format: %s', (text) => {
    expect(codes(`qr A\npayload ${text}`)).toEqual([
      ['W_QR_PAYLOAD_MISREAD', 2],
    ]);
    expect(payload(`qr A\npayload ${text}`)).toBe(text);
  });

  it('warns on a hand-written event that ends before it starts', () => {
    const src =
      'qr A\npayload\n  BEGIN:VEVENT\n  DTSTART:20270417T140000\n  DTEND:20270416T140000\n  END:VEVENT';
    expect(codes(src)).toEqual([['W_QR_PAYLOAD_MISREAD', 2]]);
  });

  it.each([
    'WIFI:T:WPA;S:Lighthouse Guest;P:kraken\\;tide42;;',
    'https://lh.example/menu',
    'Ask at the desk',
  ])('says nothing about a sound payload: %s', (text) => {
    expect(codes(`qr A\npayload ${text}`)).toEqual([]);
  });

  it('flags a line it does not know', () => {
    const { diagnostics } = parseQr(
      'qr A\n  stray\nlink https://a.example\ndirection-rl\nnetwork: N'
    );
    expect(diagnostics.map((d) => [d.line, d.severity])).toEqual([
      [2, 'warning'],
      [4, 'warning'],
      [5, 'warning'],
    ]);
  });
});
