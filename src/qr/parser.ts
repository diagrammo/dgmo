// ============================================================
// QR code — Parser (spec §45)
// ============================================================
//
//   qr [Title]
//   subtitle <text> / footnote <text>
//   link <url> | payload <text>       the contents on the kind line
//   wifi | contact | event | place    its `field: value` lines indented
//   <option words>
//
// `payload` on the result is exactly what the code holds. It is null when an
// error leaves nothing safe to draw: a wrong code looks like a right one.

import { parseCadence, isValidZone, MAX_INTERVAL_N } from '../countdown/parser';
import type { Cadence } from '../countdown/resolve';
import {
  closestCandidate,
  emit,
  formatDgmoError,
  makeDgmoError,
  makeFail,
  type DiagnosticParams,
  type DiagnosticSpec,
  type DgmoError,
} from '../diagnostics';
import { unrecognizedLine } from '../language-rule-diagnostics';
import { withPaletteLifted } from '../palettes/directive';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import {
  fillModeFromToken,
  measureIndent,
  unknownLineWarning,
} from '../utils/parsing';
import { QR_DX } from './diagnostics';
import { eventTimeLines, readWall, readWhen, type Repeat } from './event-time';
import {
  addressPayload,
  coordinatesPayload,
  eventPayload,
  linkPayload,
  mecardPayload,
  payloadMisread,
  vcardPayload,
  wifiPayload,
} from './payload';
import type { ParsedQr, QrField, QrKind, QrOptions } from './types';

/** Every kind and the fields it takes. */
const KIND_FIELDS: Readonly<Record<QrKind, readonly string[]>> = {
  link: [],
  wifi: ['network', 'password', 'security', 'hidden'],
  contact: [
    'name',
    'role',
    'org',
    'mobile',
    'phone',
    'email',
    'website',
    'address',
  ],
  event: ['when', 'where', 'description', 'every', 'until', 'count', 'tz'],
  place: ['at', 'address'],
  payload: [],
};

const OPTION_WORDS = [
  'direction-lr',
  'direction-tb',
  'fill-tint',
  'fill-solid',
  'fill-outline',
  'no-details',
  'no-title',
  'no-legend',
  'maps',
  'contact-mecard',
];

const TOP_LEVEL_WORDS = [
  ...Object.keys(KIND_FIELDS),
  'subtitle',
  'footnote',
  ...OPTION_WORDS,
  'aspect',
  'palette',
];

const FIRST_LINE_RE = /^qr(?:\s+(.*))?$/i;
const FIELD_RE = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/;
/** Lifted out by `render()`; a caller with the raw source still has them. */
const CANVAS_LINE_RE = /^(?:size|aspect)(?:\s|$)/;
const COORDINATES_RE =
  /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*,\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/;

const isKind = (word: string): word is QrKind =>
  Object.hasOwn(KIND_FIELDS, word);

export function parseQr(content: string): ParsedQr {
  return withPaletteLifted(content, parseQrRaw);
}

/** What an error-raising builder needs to report against the file. */
interface Reporter {
  /** A problem that leaves no code to draw. */
  stop(line: number, spec: DiagnosticSpec, params?: DiagnosticParams): null;
  /** The same for a field value with no code of its own. */
  badValue(name: string, field: QrField, takes: string): null;
  /** The same for any other problem with no code of its own. */
  refuse(line: number, message: string): null;
  /** A problem the code is drawn in spite of. */
  note(line: number, spec: DiagnosticSpec, params?: DiagnosticParams): void;
}

function parseQrRaw(content: string): ParsedQr {
  const options: Writable<QrOptions> = {
    direction: 'tb',
    noDetails: false,
    noTitle: false,
    mecard: false,
  };
  const fields: Record<string, QrField> = {};
  const result: Writable<Omit<ParsedQr, 'fields' | 'options'>> &
    Pick<ParsedQr, 'fields' | 'options'> = {
    type: 'qr',
    title: null,
    titleLineNumber: null,
    kind: null,
    kindLineNumber: null,
    text: null,
    fields,
    options,
    payload: null,
    diagnostics: [],
    error: null,
  };
  const { diagnostics } = result;
  const fail = makeFail(result);
  const stopWith = (diag: DgmoError): null => {
    diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
    return null;
  };
  const report: Reporter = {
    stop: (line, spec, params) => stopWith(emit(spec, line, params)),
    badValue: (name, field, takes) =>
      stopWith(
        makeDgmoError(
          field.lineNumber,
          `\`${name}:\` takes ${takes}, not "${field.value}". No code is drawn.`
        )
      ),
    refuse: (line, message) => stopWith(makeDgmoError(line, message)),
    note: (line, spec, params) => {
      diagnostics.push(emit(spec, line, params));
    },
  };

  if (!content.trim()) return fail(0, 'No content provided');

  const lines = content.split(/\r?\n/);
  takeFootnoteBlock(result, lines, diagnostics);

  /** Whose indented block the current line would sit in. */
  let block: 'kind' | 'ignored' | null = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const trimmed = raw.trim();
    const lineNumber = i + 1;
    if (!trimmed || trimmed.startsWith('//')) continue;

    if (result.titleLineNumber === null) {
      const first = FIRST_LINE_RE.exec(trimmed);
      if (!first)
        return fail(lineNumber, 'Expected "qr [Title]" as the first line.');
      result.title = first[1] ? first[1].trim() : null;
      result.titleLineNumber = lineNumber;
      continue;
    }

    if (measureIndent(raw) > 0) {
      if (block === 'kind') readField(result.kind!, trimmed, lineNumber);
      else if (block === null)
        diagnostics.push(
          makeDgmoError(
            lineNumber,
            `"${trimmed}" is indented under no kind line, so it is ignored. Fields go under the kind, such as \`wifi\`.`,
            'warning'
          )
        );
      continue;
    }
    block = null;

    if (
      parseChartFrameLine(result, raw, lineNumber, diagnostics, {
        heroTitle: 'QR code',
      })
    )
      continue;
    if (CANVAS_LINE_RE.test(trimmed)) continue;

    const word = /^\S+/.exec(trimmed)![0];
    const rest = trimmed.slice(word.length).trim();

    if (isKind(word)) {
      const textBlock = word === 'payload' ? readTextBlock(lines, i) : null;
      if (textBlock) i = textBlock.last;
      if (result.kind !== null) {
        report.note(lineNumber, QR_DX.SECOND_KIND, {
          first: result.kind,
          second: word,
        });
        block = 'ignored';
        continue;
      }
      result.kind = word;
      result.kindLineNumber = lineNumber;
      block = 'kind';
      if (word === 'link') result.text = rest || null;
      else if (textBlock)
        result.text =
          [rest, textBlock.text].filter((part) => part !== '').join('\n') ||
          null;
      else if (rest)
        diagnostics.push(
          makeDgmoError(
            lineNumber,
            `\`${word}\` stands alone on its line, so "${rest}" is ignored. Its fields go indented below it.`,
            'warning'
          )
        );
      continue;
    }

    if (!rest && readOption(word, options)) continue;
    // `maps google|apple` (#3456): a chart-specific choice is `key value`.
    if (word === 'maps' && rest) {
      const app = rest.toLowerCase();
      if (app === 'google' || app === 'apple') options.maps = app;
      else report.note(lineNumber, QR_DX.BAD_MAPS, { value: rest });
      continue;
    }

    diagnostics.push(
      unknownLineWarning(trimmed, lineNumber, TOP_LEVEL_WORDS, {
        directiveRegion: true,
      }) ??
        unrecognizedLine(lineNumber, trimmed, {
          expected: 'Fields such as `network:` are indented under their kind.',
        })
    );
    result.error ??= formatDgmoError(diagnostics[diagnostics.length - 1]!);
  }

  if (result.titleLineNumber === null)
    return fail(0, 'Expected "qr [Title]" as the first line.');
  if (result.kind === null) {
    report.stop(result.titleLineNumber, QR_DX.NO_KIND);
    return result;
  }
  const payload = buildPayload(result, result.kind, report);
  const excess = payload === null ? null : overCapacity(payload);
  if (excess)
    report.stop(
      result.kindLineNumber ?? result.titleLineNumber,
      QR_DX.TOO_LONG,
      excess
    );
  else result.payload = payload;
  return result;

  function readField(kind: QrKind, line: string, lineNumber: number): void {
    const known = KIND_FIELDS[kind];
    const match = FIELD_RE.exec(line);
    const name = (match?.[1] ?? /^\S+/.exec(line)![0]).toLowerCase();
    if (!match || !known.includes(name)) {
      const near = known.includes(name) ? name : closestCandidate(name, known);
      report.note(lineNumber, QR_DX.UNKNOWN_FIELD, {
        field: match ? `${match[1]!}:` : line,
        kind,
        hint: near ? `Did you mean \`${near}:\`?` : undefined,
      });
      return;
    }
    const value = match[2]!.trim();
    if (!value) return;
    if (fields[name])
      diagnostics.push(
        makeDgmoError(
          lineNumber,
          `\`${name}:\` is given more than once; the last one is used.`,
          'warning'
        )
      );
    fields[name] = { value, lineNumber };
  }
}

/** What the largest code holds at level M, by how the text can be packed. */
const CAPACITY = [
  { fits: /^\d*$/, max: 5596, unit: 'digits' },
  { fits: /^[A-Z\d $%*+./:-]*$/, max: 3391, unit: 'characters' },
] as const;
const CAPACITY_BYTES = 2331;

/** How far past the largest code `payload` runs, or null when it fits. */
function overCapacity(payload: string): { over: number; unit: string } | null {
  const packed = CAPACITY.find((c) => c.fits.test(payload));
  const over = packed
    ? payload.length - packed.max
    : new TextEncoder().encode(payload).length - CAPACITY_BYTES;
  return over > 0 ? { over, unit: packed?.unit ?? 'bytes' } : null;
}

/**
 * The indented lines under a `payload` line, without their shared indent.
 * `//` lines are part of the text: a payload is encoded exactly as written.
 */
function readTextBlock(
  lines: readonly string[],
  at: number
): { text: string; last: number } {
  let last = at;
  for (let j = at + 1; j < lines.length; j++) {
    if (!lines[j]!.trim()) continue;
    if (!/^\s/.test(lines[j]!)) break;
    last = j;
  }
  const body = lines.slice(at + 1, last + 1);
  const indent = Math.min(
    ...body.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length)
  );
  return { text: body.map((l) => l.slice(indent)).join('\n'), last };
}

/** Set one option word. False when `word` is not one. */
function readOption(word: string, options: Writable<QrOptions>): boolean {
  const fill = fillModeFromToken(word);
  if (fill !== null) {
    if (fill === 'tint') delete options.fillMode;
    else options.fillMode = fill;
    return true;
  }
  switch (word) {
    case 'direction-lr':
      options.direction = 'lr';
      return true;
    case 'direction-tb':
      options.direction = 'tb';
      return true;
    case 'no-details':
      options.noDetails = true;
      return true;
    case 'no-title':
      options.noTitle = true;
      return true;
    case 'no-legend':
      // §1.9 universal; a QR code draws no legend, so this is a no-op.
      return true;
    case 'contact-mecard':
      options.mecard = true;
      return true;
    default:
      return false;
  }
}

type Built = Pick<ParsedQr, 'title' | 'text' | 'fields' | 'options'> & {
  readonly kindLineNumber: number | null;
};

function buildPayload(
  qr: Built,
  kind: QrKind,
  report: Reporter
): string | null {
  const kindLine = qr.kindLineNumber ?? 1;
  const missing = (need: string): null =>
    report.stop(kindLine, QR_DX.MISSING_FIELD, { kind, need });
  const value = (name: string): string | undefined => qr.fields[name]?.value;

  switch (kind) {
    case 'link':
      return qr.text === null
        ? missing('an address on its line, such as `link https://example.com`')
        : linkPayload(qr.text);
    case 'payload': {
      if (qr.text === null)
        return missing('its text, on the line or indented under it');
      const why = payloadMisread(qr.text);
      if (why) report.note(kindLine, QR_DX.PAYLOAD_MISREAD, { why });
      return qr.text;
    }
    case 'wifi': {
      const network = value('network');
      if (network === undefined) return missing('a `network:`');
      const { security, hidden } = qr.fields;
      if (security && !/^(?:wpa|none)$/i.test(security.value))
        return report.badValue('security', security, '`wpa` or `none`');
      if (hidden && !/^(?:yes|no)$/i.test(hidden.value))
        return report.badValue('hidden', hidden, '`yes` or `no`');
      return wifiPayload({
        network,
        password: value('password'),
        open: security?.value.toLowerCase() === 'none',
        hidden: hidden?.value.toLowerCase() === 'yes',
      });
    }
    case 'contact': {
      const name = value('name') ?? qr.title;
      if (!name) return missing('a `name:`, or a title to take the name from');
      const contact = {
        name,
        role: value('role'),
        org: value('org'),
        mobile: value('mobile'),
        phone: value('phone'),
        email: value('email'),
        website: value('website'),
        address: value('address'),
      };
      return qr.options.mecard ? mecardPayload(contact) : vcardPayload(contact);
    }
    case 'place':
      return placePayload(qr, missing, report);
    case 'event':
      return buildEvent(qr, missing, report);
  }
}

function placePayload(
  qr: Built,
  missing: (need: string) => null,
  report: Reporter
): string | null {
  const { at, address } = qr.fields;
  const { maps } = qr.options;
  if (at && address)
    return report.stop(
      Math.max(at.lineNumber, address.lineNumber),
      QR_DX.AT_AND_ADDRESS
    );
  if (address)
    return maps
      ? addressPayload(address.value, maps)
      : report.stop(address.lineNumber, QR_DX.ADDRESS_NEEDS_MAPS);
  if (!at) return missing('an `at:` or an `address:`');
  const m = COORDINATES_RE.exec(at.value);
  if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180)
    return report.stop(at.lineNumber, QR_DX.BAD_COORDINATES, {
      value: at.value,
    });
  return coordinatesPayload(
    m[1]!.replace('+', ''),
    m[2]!.replace('+', ''),
    maps
  );
}

function buildEvent(
  qr: Built,
  missing: (need: string) => null,
  report: Reporter
): string | null {
  const { when, tz, where, description } = qr.fields;
  let zone: string | null = null;
  if (tz) {
    if (isValidZone(tz.value)) zone = tz.value;
    else
      report.note(tz.lineNumber, QR_DX.UNKNOWN_ZONE, {
        zone: tz.value,
      });
  }
  // Every problem is reported in one pass, whichever line it is on.
  const times = when ? readWhen(when.value) : missing('a `when:`');
  if (when && typeof times === 'string')
    report.stop(when.lineNumber, QR_DX.BAD_WHEN, {
      value: when.value,
      why: times,
    });
  const repeat = readRepeat(qr.fields, report);
  if (times === null || typeof times === 'string' || repeat === 'invalid')
    return null;
  const timeLines = eventTimeLines(times, zone, repeat);
  if (!timeLines)
    return report.refuse(
      qr.fields['every']!.lineNumber,
      `\`every: ${qr.fields['every']!.value}\` cannot repeat on this date with \`tz:\`. The code holds UTC times, where the event is on another date, and no rule follows it through months of different lengths. Remove \`tz:\` to repeat at the local time. No code is drawn.`
    );
  return eventPayload({
    summary: qr.title,
    timeLines,
    where: where?.value,
    description: description?.value,
  });
}

/** The repeat, null when the event happens once, or `'invalid'`. */
function readRepeat(
  fields: ParsedQr['fields'],
  report: Reporter
): Repeat | null | 'invalid' {
  const { every, until, count } = fields;
  if (until && count) {
    report.stop(
      Math.max(until.lineNumber, count.lineNumber),
      QR_DX.UNTIL_AND_COUNT
    );
    return 'invalid';
  }
  if (!every) {
    const end = until ?? count;
    if (end)
      report.note(end.lineNumber, QR_DX.END_WITHOUT_REPEAT, {
        field: until ? 'until' : 'count',
      });
    return null;
  }
  const cadence = readCadence(every.value);
  if (!cadence) {
    report.badValue(
      'every',
      every,
      '`day`, `week`, `month`, `month by weekday`, `month by last weekday`, `year`, or a number of days, weeks or months such as `2 weeks`'
    );
    return 'invalid';
  }
  if (until) {
    const last = readWall(until.value);
    if (last) return { cadence, until: last };
    report.badValue('until', until, 'a date such as `2027-03-25`');
    return 'invalid';
  }
  if (count) {
    if (/^0*[1-9]\d{0,5}$/.test(count.value))
      return { cadence, count: Number(count.value) };
    report.badValue('count', count, 'a whole number of 1 or more');
    return 'invalid';
  }
  return { cadence };
}

function readCadence(value: string): Cadence | null {
  const cadence = parseCadence(value.split(/\s+/));
  if (cadence?.kind === 'interval' && cadence.n > MAX_INTERVAL_N[cadence.unit])
    return null;
  return cadence;
}
