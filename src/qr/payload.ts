// ============================================================
// QR code — the text each kind encodes (spec §45.3)
// ============================================================

/** Put a `\` before each character of `special` (a regex class body). */
const escaper =
  (special: RegExp) =>
  (value: string): string =>
    value.replace(special, '\\$&');

const escapeWifi = escaper(/[\\;,":]/g);
const escapeVcard = escaper(/[\\;,]/g);
const escapeMecard = escaper(/[\\;:]/g);
const escapeMecardName = escaper(/[\\;:,]/g);
/** A comma stays bare: these fields hold one value, and the code stays small. */
const escapeEvent = escaper(/[\\;]/g);

const noSpaces = (value: string): string => value.replace(/\s+/g, '');

/** A phone number loses its spaces; a text link keeps the number only. */
export function linkPayload(url: string): string {
  if (/^tel:/i.test(url)) return noSpaces(url);
  if (/^sms:/i.test(url)) return noSpaces(url.replace(/\?.*$/, ''));
  return url;
}

export interface WifiContents {
  readonly network: string;
  readonly password?: string | undefined;
  readonly open: boolean;
  readonly hidden: boolean;
}

export function wifiPayload(w: WifiContents): string {
  const password =
    w.open || w.password === undefined ? '' : `P:${escapeWifi(w.password)};`;
  return `WIFI:T:${w.open ? 'nopass' : 'WPA'};S:${escapeWifi(w.network)};${password}${w.hidden ? 'H:true;' : ''};`;
}

export interface ContactContents {
  readonly name: string;
  readonly role?: string | undefined;
  readonly org?: string | undefined;
  readonly mobile?: string | undefined;
  readonly phone?: string | undefined;
  readonly email?: string | undefined;
  readonly website?: string | undefined;
  readonly address?: string | undefined;
}

/** Split at the last space, family name last. One word is a given name. */
function splitName(name: string): { family: string; given: string } {
  const at = name.search(/\s+\S+$/);
  return at < 0
    ? { family: '', given: name }
    : { family: name.slice(at).trim(), given: name.slice(0, at) };
}

export function vcardPayload(c: ContactContents): string {
  const { family, given } = splitName(c.name);
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVcard(family)};${escapeVcard(given)}`,
    `FN:${escapeVcard(c.name)}`,
  ];
  if (c.org) lines.push(`ORG:${escapeVcard(c.org)}`);
  if (c.role) lines.push(`TITLE:${escapeVcard(c.role)}`);
  if (c.mobile) lines.push(`TEL;TYPE=CELL:${noSpaces(c.mobile)}`);
  if (c.phone) lines.push(`TEL;TYPE=WORK:${noSpaces(c.phone)}`);
  if (c.email) lines.push(`EMAIL:${c.email}`);
  if (c.website) lines.push(`URL:${c.website}`);
  // Seven parts; the third is the street, which takes the whole address.
  if (c.address) lines.push(`ADR;TYPE=WORK:;;${escapeVcard(c.address)};;;;`);
  lines.push('END:VCARD');
  return lines.join('\n');
}

export function mecardPayload(c: ContactContents): string {
  const { family, given } = splitName(c.name);
  const parts = [
    `N:${family ? `${escapeMecardName(family)},` : ''}${escapeMecardName(given)}`,
  ];
  for (const tel of [c.mobile, c.phone])
    if (tel) parts.push(`TEL:${escapeMecard(noSpaces(tel))}`);
  if (c.email) parts.push(`EMAIL:${escapeMecard(c.email)}`);
  if (c.website) parts.push(`URL:${escapeMecard(c.website)}`);
  if (c.address) parts.push(`ADR:${escapeMecard(c.address)}`);
  return `MECARD:${parts.join(';')};;`;
}

export interface EventContents {
  readonly summary: string | null;
  readonly timeLines: readonly string[];
  readonly where?: string | undefined;
  readonly description?: string | undefined;
}

export function eventPayload(e: EventContents): string {
  const lines = ['BEGIN:VEVENT'];
  if (e.summary) lines.push(`SUMMARY:${escapeEvent(e.summary)}`);
  lines.push(...e.timeLines);
  if (e.where) lines.push(`LOCATION:${escapeEvent(e.where)}`);
  if (e.description) lines.push(`DESCRIPTION:${escapeEvent(e.description)}`);
  lines.push('END:VEVENT');
  return lines.join('\n');
}

export function coordinatesPayload(
  lat: string,
  lng: string,
  maps: 'google' | 'apple' | undefined
): string {
  const at = `${lat},${lng}`;
  if (maps === 'google')
    return `https://www.google.com/maps/search/?api=1&query=${at}`;
  if (maps === 'apple') return `https://maps.apple.com/place?coordinate=${at}`;
  return `geo:${at}`;
}

export function addressPayload(
  address: string,
  maps: 'google' | 'apple'
): string {
  return maps === 'google'
    ? `https://www.google.com/maps/search/?api=1&${new URLSearchParams({ query: address }).toString()}`
    : `https://maps.apple.com/place?${new URLSearchParams({ address }).toString()}`;
}

/**
 * Why a phone is certain to misread a hand-written payload, or null. Only a
 * text that breaks the format it starts with counts: an unusual version or an
 * unknown format does not.
 */
export function payloadMisread(text: string): string | null {
  if (text.startsWith('WIFI:')) return wifiMisread(text.slice(5));
  for (const block of ['VCARD', 'VEVENT', 'VCALENDAR'])
    if (
      text.startsWith(`BEGIN:${block}`) &&
      !new RegExp(`^END:${block}\\s*$`, 'm').test(text)
    )
      return `it opens with BEGIN:${block} and has no END:${block}`;
  if (text.startsWith('BEGIN:VEVENT')) {
    const stamp = (name: string): string | undefined =>
      new RegExp(
        `^${name}(?:;[^:\\n]*)?:(\\d{8}(?:T\\d{6}Z?)?)\\s*$`,
        'm'
      ).exec(text)?.[1];
    const start = stamp('DTSTART');
    const end = stamp('DTEND');
    if (start && end?.length === start.length && end < start)
      return 'the event ends before it starts';
  }
  if (/^https?:\/\/\S*[^\S\n]+\S/i.test(text))
    return 'the address has a space in it, and the link stops there';
  return null;
}

function wifiMisread(body: string): string | null {
  // Fields end at a `;` with no `\` before it.
  const fields = body.match(/(?:\\[\s\S]|[^;\\])+/g) ?? [];
  const stray = fields.find((f) => !/^[A-Z]+\d*:/.test(f));
  if (stray !== undefined)
    return `"${stray}" belongs to no field; write \`\\;\` for a \`;\` inside a name or password`;
  if (!fields.some((f) => /^S:[\s\S]/.test(f)))
    return 'it has no network name (S:)';
  return null;
}
