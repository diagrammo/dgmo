// ============================================================
// QR code — the details printed on the card (spec §45.5)
// ============================================================

import type { ParsedQr } from './types';

export interface QrDetail {
  readonly label: string;
  readonly value: string;
  readonly lineNumber: number;
  /** Copied by hand character by character, so it is set monospaced. */
  readonly secret?: boolean;
  /** Kept to one line, cut with `…` at the end if it is still too wide. */
  readonly oneLine?: boolean;
}

/** What each kind prints, in order; a field left out is not printed. */
const FIELD_LABELS: Partial<
  Record<NonNullable<ParsedQr['kind']>, readonly (readonly [string, string])[]>
> = {
  contact: [
    ['mobile', 'Mobile'],
    ['phone', 'Phone'],
    ['email', 'Email'],
    ['website', 'Website'],
  ],
  event: [['where', 'Where']],
};

const withoutHttps = (url: string): string => url.replace(/^https:\/\//i, '');

export function qrDetails(parsed: ParsedQr): QrDetail[] {
  const { kind, fields, options, text } = parsed;
  const kindLine = parsed.kindLineNumber ?? 1;
  if (kind === null || options.noDetails) return [];

  if (kind === 'link') return text ? [linkDetail(text, kindLine)] : [];
  if (kind === 'wifi') {
    const { network, password, security } = fields;
    if (!network) return [];
    const rows: QrDetail[] = [{ label: 'Network', ...network }];
    if (security?.value.toLowerCase() === 'none')
      rows.push({
        label: 'Password',
        value: 'No password',
        lineNumber: security.lineNumber,
      });
    // Left out of a secured network it is not printed: the phone asks for it.
    else if (password)
      rows.push({ label: 'Password', ...password, secret: true });
    return rows;
  }
  return (FIELD_LABELS[kind] ?? []).flatMap(([name, label]) => {
    const field = fields[name];
    if (!field) return [];
    return [
      {
        label,
        value: name === 'website' ? withoutHttps(field.value) : field.value,
        lineNumber: field.lineNumber,
      },
    ];
  });
}

const LINK_LABELS: Record<string, string> = {
  tel: 'Number',
  sms: 'Text',
  mailto: 'Email',
};

/** The address, or the number or mailbox a phone, text or mail link opens. */
function linkDetail(url: string, lineNumber: number): QrDetail {
  const scheme = /^(tel|sms|mailto):([^?]*)/i.exec(url);
  if (!scheme)
    return { label: 'Link', value: shortLink(url), lineNumber, oneLine: true };
  return {
    label: LINK_LABELS[scheme[1]!.toLowerCase()]!,
    value: scheme[2]!.trim(),
    lineNumber,
  };
}

/**
 * A web address prints as its domain and its last path segment, without the
 * query or fragment: `example.com/…/section-11`. The code holds the full URL;
 * the card only says where it goes (#3229).
 */
function shortLink(url: string): string {
  const bare = withoutHttps(url).replace(/[?#][\s\S]*$/, '');
  const [, host = '', path = ''] =
    /^((?:[a-z][a-z\d+.-]*:\/\/)?[^/]*)(.*)$/i.exec(bare)!;
  const segments = path.split('/').filter(Boolean);
  if (segments.length === 0) return host;
  if (segments.length === 1) return `${host}/${segments[0]}`;
  return `${host}/…/${segments[segments.length - 1]}`;
}
