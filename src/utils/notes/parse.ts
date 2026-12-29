// ============================================================
// Generic diagram note — shared parsing
// ============================================================

import { makeDgmoError, type DgmoError } from '../../diagnostics';
import type { PaletteColors } from '../../palettes';
import { measureIndent, extractColor } from '../parsing';
import type { DiagramNote } from './model';

/**
 * Split a `note` heading's remainder into a `ref` token and inline body.
 * Quote the ref for multi-word labels:
 *   `note Foo a comment`        → { ref: 'Foo', inlineBody: 'a comment' }
 *   `note "Order Received" done` → { ref: 'Order Received', inlineBody: 'done' }
 */
export function parseNoteHeader(rest: string): {
  ref: string;
  inlineBody: string;
} {
  const t = rest.trim();
  const quoted = t.match(/^"([^"]+)"\s*(.*)$/);
  if (quoted) {
    return { ref: quoted[1]!.trim(), inlineBody: quoted[2]!.trim() };
  }
  const m = t.match(/^(\S+)\s*(.*)$/);
  if (m) {
    return { ref: m[1]!, inlineBody: m[2]!.trim() };
  }
  return { ref: t, inlineBody: '' };
}

export interface CollectedNoteBody {
  readonly body: string;
  readonly endLineNumber: number;
  /** 0-based index of the last source line consumed. */
  readonly lastIndex: number;
}

/**
 * Collect a note's multi-line body: following lines indented MORE than the
 * note line. A blank line or a dedent terminates. Lines are trimmed and
 * joined with `\n`; the inline body (if any) leads.
 */
export function collectNoteBody(
  lines: readonly string[],
  noteIndex: number,
  noteIndent: number,
  inlineBody: string
): CollectedNoteBody {
  const parts: string[] = [];
  if (inlineBody) parts.push(inlineBody);

  let lastIndex = noteIndex;
  let endLineNumber = noteIndex + 1;

  for (let j = noteIndex + 1; j < lines.length; j++) {
    const raw = lines[j]!;
    const trimmed = raw.trim();
    if (!trimmed) break;
    if (measureIndent(raw) <= noteIndent) break;
    parts.push(trimmed);
    lastIndex = j;
    endLineNumber = j + 1;
  }

  return { body: parts.join('\n'), endLineNumber, lastIndex };
}

/**
 * The label of the element a `note` at `lines[index]` is indented under:
 * the nearest line above it with less indent, looked up in `lineOwner`
 * (source line index → the label of the element that line declares). Null
 * in column 1, and when that line declares no element (a group header, an
 * option).
 */
export function noteOwner(
  lines: readonly string[],
  index: number,
  indent: number,
  lineOwner: ReadonlyMap<number, string>
): string | null {
  if (indent === 0) return null;
  for (let j = index - 1; j >= 0; j--) {
    const raw = lines[j]!;
    const t = raw.trim();
    if (!t || t.startsWith('//')) continue;
    if (measureIndent(raw) < indent) return lineOwner.get(j) ?? null;
  }
  return null;
}

export interface TryCollectNoteResult {
  /** Absent when nothing was kept (a diagnostic was pushed, lines consumed). */
  readonly note?: DiagramNote;
  /** 0-based index of the last consumed source line. */
  readonly lastIndex: number;
}

/** Code of the error on a `note` line that is not indented under its element. */
export const NOTE_NOT_INDENTED = 'E_NOTE_NOT_INDENTED';

/**
 * The error on a `note` line in column 1 on a chart type whose notes sit
 * indented under the element they mark (§1.15). `rest` is the line after
 * `note`. When `namedTarget`, its first word is taken as the element the
 * author meant (the removed `note <Target> text` form); otherwise all of it
 * is the text and `<element>` stands in for the owner.
 */
export function noteNotIndentedError(
  rest: string,
  lineNumber: number,
  element: string,
  namedTarget: boolean = true
): DgmoError {
  const { ref, inlineBody } = namedTarget
    ? parseNoteHeader(rest)
    : { ref: '', inlineBody: rest.trim() };
  const owner = ref || `<${element}>`;
  const text = inlineBody || '…';
  const why = namedTarget ? ' and does not name it' : '';
  return makeDgmoError(
    lineNumber,
    `A note goes indented under the ${element} it marks${why}, so this one is not drawn. Write:\n${owner}\n  note ${text}`,
    'error',
    NOTE_NOT_INDENTED
  );
}

/**
 * Try to parse a `note` line at `lines[index]` into a {@link DiagramNote}.
 * A note sits indented under the element it marks (§1.15): `owner` is that
 * element's label, as the chart found it on the line above, or null when the
 * line is in column 1 or under something that takes no note. The text is the
 * rest of the line, a trailing colour word peeled (§1.5); lines indented
 * under the note continue it. Returns `null` when the line is not a note:
 * lowercase `note` only, and never `note -> X`, which a chart with bare-name
 * nodes reads as an edge.
 *
 * Each chart calls this in its main loop:
 *   const r = tryCollectNote(lines, i, indent, owner, palette, diags, 'node');
 *   if (r) { if (r.note) notes.push(r.note); i = r.lastIndex; continue; }
 */
export function tryCollectNote(
  lines: readonly string[],
  index: number,
  indent: number,
  owner: string | null,
  palette: PaletteColors | undefined,
  diagnostics: DgmoError[],
  element: string = 'node'
): TryCollectNoteResult | null {
  const trimmed = lines[index]!.trim();
  const m = trimmed.match(/^note(?:\s+(.*))?$/);
  if (!m || /^note\s+->/.test(trimmed)) return null;

  const lineNumber = index + 1;
  const rest = (m[1] ?? '').trim();
  if (owner === null) {
    const collected = collectNoteBody(lines, index, indent, '');
    diagnostics.push(
      indent === 0
        ? noteNotIndentedError(rest, lineNumber, element)
        : makeDgmoError(
            lineNumber,
            `A note marks the ${element} it is indented under, and this line is under no ${element} — ignored.`,
            'warning'
          )
    );
    return { lastIndex: collected.lastIndex };
  }

  // Trailing lowercase color word colors the note (§1.5); capitalize to
  // keep it as literal body text.
  const { label: text, color } = extractColor(
    rest,
    palette,
    diagnostics,
    lineNumber
  );
  const collected = collectNoteBody(lines, index, indent, text.trim());

  if (!collected.body.trim()) {
    diagnostics.push(
      makeDgmoError(
        lineNumber,
        `Note on "${owner}" has no text — ignored.`,
        'warning'
      )
    );
    return { lastIndex: collected.lastIndex };
  }

  return {
    note: {
      ref: owner,
      body: collected.body,
      ...(color && { color }),
      lineNumber,
      endLineNumber: collected.endLineNumber,
    },
    lastIndex: collected.lastIndex,
  };
}
