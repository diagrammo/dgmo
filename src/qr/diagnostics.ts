// ============================================================
// QR code diagnostic catalog (spec §45.7)
// ============================================================
//
// The low-contrast warning needs the palette, so `contrast.ts` raises it; the
// parser raises every other one. Every message builder tolerates `{}`.

import type { DiagnosticSpec } from '../diagnostics';

const s = (v: unknown, d: string): string =>
  typeof v === 'string' && v ? v : d;

const KINDS = 'link, wifi, contact, event, place or payload';

export const QR_DX = {
  NO_KIND: {
    code: 'E_QR_NO_KIND',
    severity: 'error',
    chartType: 'qr',
    title: 'No kind line',
    message: `A qr chart needs a line that says what the code holds: ${KINDS}.`,
    hint: 'Add one under the title, such as `link https://example.com`.',
    example: 'qr See our menu\nsubtitle Harbour Café',
  },
  SECOND_KIND: {
    code: 'E_QR_SECOND_KIND',
    severity: 'error',
    chartType: 'qr',
    title: 'More than one kind',
    message: (p) =>
      `A file holds one code, and \`${s(p.first, 'the first kind')}\` is already its kind, so \`${s(p.second, 'this one')}\` is not read.`,
    hint: 'Keep one kind line. Put the second code in its own file.',
    example:
      'qr Guest Wi-Fi\nwifi\n  network: Lighthouse Guest\npayload Ask at the desk',
  },
  MISSING_FIELD: {
    code: 'E_QR_MISSING_FIELD',
    severity: 'error',
    chartType: 'qr',
    title: 'Required field missing',
    message: (p) =>
      `\`${s(p.kind, 'This kind')}\` needs ${s(p.need, 'a field it does not have')}, so no code is drawn.`,
    example: 'qr Guest Wi-Fi\nwifi\n  password: kraken',
  },
  ADDRESS_NEEDS_MAPS: {
    code: 'E_QR_ADDRESS_NEEDS_MAPS',
    severity: 'error',
    chartType: 'qr',
    title: 'Address without a map app',
    message:
      '`address:` needs `maps google` or `maps apple`: the default `geo:` code takes coordinates only.',
    hint: 'Add `maps google` or `maps apple` as its own line, or give the place as `at: <lat>, <lng>`.',
    example: 'qr Find the shop\nplace\n  address: 9 Quay Road, Portsmouth',
  },
  AT_AND_ADDRESS: {
    code: 'E_QR_AT_AND_ADDRESS',
    severity: 'error',
    chartType: 'qr',
    title: 'Both coordinates and an address',
    message: 'A place takes `at:` or `address:`, not both.',
    hint: 'Keep `at:` for an exact pin, or `address:` to show the place by name.',
    example:
      'qr Find the shop\nplace\n  at: 50.7952, -1.1068\n  address: 9 Quay Road\nmaps google',
  },
  BAD_COORDINATES: {
    code: 'E_QR_BAD_COORDINATES',
    severity: 'error',
    chartType: 'qr',
    title: 'Coordinates not readable',
    message: (p) =>
      `\`at: ${s(p.value, '…')}\` is not a latitude (-90 to 90) and a longitude (-180 to 180).`,
    hint: 'Write two decimal numbers with a comma: `at: 50.7952, -1.1068`.',
    example: 'qr Where to park\nplace\n  at: 150.7952, -1.1068',
  },
  BAD_WHEN: {
    code: 'E_QR_BAD_WHEN',
    severity: 'error',
    chartType: 'qr',
    title: 'Event time not readable',
    message: (p) =>
      `\`when: ${s(p.value, '…')}\` is not an event time: ${s(p.why, 'it is not a date, a datetime or a range of them')}.`,
    hint: 'Write `when: 2027-04-17 14:00 -> 17:00`, or `when: 2027-04-17` for all day.',
    example: 'qr Book club\nevent\n  when: next Sunday',
  },
  UNTIL_AND_COUNT: {
    code: 'E_QR_UNTIL_AND_COUNT',
    severity: 'error',
    chartType: 'qr',
    title: 'Repeat ended twice',
    message:
      'A repeat ends with `until:` or `count:`, not both. Calendar apps reject a rule with both.',
    hint: 'Keep one of the two.',
    example:
      'qr Swim class\nevent\n  when: 2027-01-14 18:30\n  every: week\n  until: 2027-03-25\n  count: 11',
  },
  TOO_LONG: {
    code: 'E_QR_TOO_LONG',
    severity: 'error',
    chartType: 'qr',
    title: 'Contents too long',
    message: (p) =>
      `The contents are ${typeof p.over === 'number' ? `${p.over} ${s(p.unit, 'bytes')} ` : ''}too long for a QR code, so no code is drawn.`,
    hint: 'Shorten the text, or put it on a web page and use `link` with its address.',
  },
  UNKNOWN_FIELD: {
    code: 'W_QR_UNKNOWN_FIELD',
    severity: 'warning',
    chartType: 'qr',
    title: 'Field not known',
    message: (p) =>
      `\`${s(p.field, 'This line')}\` is not a field of \`${s(p.kind, 'this kind')}\`, so it is ignored.${p.hint ? ` ${p.hint as string}` : ''}`,
    example: 'qr Guest Wi-Fi\nwifi\n  network: Lighthouse Guest\n  colour: red',
  },
  BAD_MAPS: {
    code: 'W_QR_BAD_MAPS',
    severity: 'warning',
    chartType: 'qr',
    title: 'Map app not known',
    message: (p) =>
      `\`maps ${s(p.value, '')}\` is not a map app, so the line is ignored.`,
    hint: 'Write `maps google` or `maps apple`.',
    example: 'qr Find the shop\nplace\n  address: 9 Quay Road\nmaps bing',
  },
  UNKNOWN_ZONE: {
    code: 'W_QR_UNKNOWN_ZONE',
    severity: 'warning',
    chartType: 'qr',
    title: 'Time zone not known',
    message: (p) =>
      `\`tz: ${s(p.zone, '…')}\` is not a time zone, so the event has no fixed zone: its time is local wherever it is read.`,
    hint: 'Use an IANA name such as `Europe/London`.',
    example:
      'qr Swim class\nevent\n  when: 2027-01-14 18:30\n  tz: London time',
  },
  END_WITHOUT_REPEAT: {
    code: 'W_QR_END_WITHOUT_REPEAT',
    severity: 'warning',
    chartType: 'qr',
    title: 'Repeat end without a repeat',
    message: (p) =>
      `\`${s(p.field, 'until')}:\` ends a repeat, and this event has no \`every:\`, so it is ignored.`,
    hint: 'Add `every: week`, or another cadence, to repeat the event.',
    example: 'qr Swim class\nevent\n  when: 2027-01-14 18:30\n  count: 11',
  },
  PAYLOAD_MISREAD: {
    code: 'W_QR_PAYLOAD_MISREAD',
    severity: 'warning',
    chartType: 'qr',
    title: 'Payload a phone will misread',
    message: (p) =>
      `A phone will misread this payload: ${s(p.why, 'it breaks the format it starts with')}. The code is drawn as written.`,
    example: 'qr Guest Wi-Fi\npayload WIFI:T:WPA;P:kraken;;',
  },
  LOW_CONTRAST: {
    code: 'W_QR_LOW_CONTRAST',
    severity: 'warning',
    chartType: 'qr',
    title: 'Symbol contrast too low',
    message: (p) =>
      `The code's symbol contrast is ${typeof p.percent === 'number' ? `${p.percent}%` : 'too low'}; scanners need 40%. Drawn anyway.`,
    hint: "Move the palette's `text` and `bg` colours further apart in lightness.",
  },
} satisfies Record<string, DiagnosticSpec>;

export const QR_DIAGNOSTICS: DiagnosticSpec[] = Object.values(QR_DX);
