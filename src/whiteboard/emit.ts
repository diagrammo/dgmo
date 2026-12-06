// ============================================================
// Whiteboard diagram — emitter (model → canonical DGMO source)
// ============================================================
//
// The counterpart of `parseWhiteboard`, for the canvas that authors a board:
//
//     const src  = emitWhiteboard(board);
//     const back = parseWhiteboard(src);
//     assert(sameWhiteboard(board, back));      // round-trip
//     assert(back.diagnostics.length === 0);    // emitter cleanliness
//
// Canonical form: one element per line in z-order, metadata in a fixed key
// order, `color:` omitted when it is the default (`ink`, or `yellow` on a
// note), a note's `size:` omitted when it is the default 160 × 99, `style:`,
// `fill:`, `heads:` and `bend:` omitted at their defaults (`solid`, `tint`,
// `end`, 0), a shape's `label:` only when written, ink payloads verbatim. A one-line label is
// written inline; a label of two or more lines is written as indented body
// lines (two spaces) under an element line that carries no inline label.
// Emitting the parse of canonical text reproduces it byte for byte.
//
// An element wearing a meaning (#2689) is written `<key>: <meaning>` where
// `color:` would go, and never with `color:` — the meaning owns the colour.
// The key is the first `tag` group's alias, else its name
// (`whiteboardMeaningKey`); with no key, or a meaning a same-line value cannot
// hold (a comma), the element is written with its colour instead.

import { tagAttrKey, type TagGroup } from '../utils/tag-groups';
import type {
  ParsedWhiteboard,
  WhiteboardColor,
  WhiteboardElement,
} from './types';
import {
  WHITEBOARD_NOTE_COLOR,
  WHITEBOARD_NOTE_HEIGHT,
  WHITEBOARD_NOTE_WIDTH,
} from './types';

/** Anything the parser would read as the start of metadata, or as quotes. */
const NEEDS_QUOTES_RE = /(^|\s)[a-z][a-z-]*:(\s|$)|^["']/;

/** A label or ref as the parser will read it back. */
function nameText(name: string): string {
  if (!NEEDS_QUOTES_RE.test(name)) return name;
  return name.includes('"') ? `'${name}'` : `"${name}"`;
}

/**
 * The key an element names a meaning of `group` with (#2689): the alias when
 * there is one, else the group's name as a key. Null with no group.
 */
export function whiteboardMeaningKey(
  group: TagGroup | undefined
): string | null {
  if (!group) return null;
  return group.alias ? group.alias.toLowerCase() : tagAttrKey(group.name);
}

/** `color:` (left off at `fallback`), or the meaning that owns the colour. */
function paintPart(
  el: { color: WhiteboardColor; meaning?: string },
  key: string | null,
  fallback: WhiteboardColor = 'ink'
): string[] {
  if (key && el.meaning && !el.meaning.includes(','))
    return [`${key}: ${el.meaning}`];
  return el.color === fallback ? [] : [`color: ${el.color}`];
}

/** Body lines are indented this far under their element line. */
const BODY_INDENT = '  ';

function line(keyword: string, name: string, meta: string[]): string {
  const lines = name.split('\n');
  if (lines.length === 1) {
    const head = name ? `${keyword} ${nameText(name)}` : keyword;
    return `${head} ${meta.join(', ')}`;
  }
  // An empty line inside a label is an empty source line — never trailing
  // spaces, which editors strip.
  const body = lines.map((l) => (l ? `${BODY_INDENT}${l}` : ''));
  return [`${keyword} ${meta.join(', ')}`, ...body].join('\n');
}

/**
 * One element's source — its line, plus body lines for a multi-line label.
 * `meaningKey` is `whiteboardMeaningKey` of the board the line goes into;
 * left off, a meaning is written as its colour.
 */
export function emitWhiteboardElement(
  el: WhiteboardElement,
  meaningKey: string | null = null
): string {
  switch (el.kind) {
    case 'shape':
      // A glyph is written as its own keyword, with no fill or label position.
      return line(el.glyph ?? el.shape, el.label, [
        `at: ${el.x} ${el.y}`,
        `size: ${el.width} ${el.height}`,
        ...paintPart(el, meaningKey),
        ...(el.fill === 'tint' ? [] : [`fill: ${el.fill}`]),
        ...(el.labelPosition ? [`label: ${el.labelPosition}`] : []),
        ...(el.style === 'dashed' ? ['style: dashed'] : []),
      ]);
    case 'note':
      return line('note', el.text, [
        `at: ${el.x} ${el.y}`,
        ...(el.width === WHITEBOARD_NOTE_WIDTH &&
        el.height === WHITEBOARD_NOTE_HEIGHT
          ? []
          : [`size: ${el.width} ${el.height}`]),
        ...paintPart(el, meaningKey, WHITEBOARD_NOTE_COLOR),
      ]);
    case 'arrow':
    case 'line':
      return line(el.kind, el.label, [
        `from: ${el.x1} ${el.y1}`,
        `to: ${el.x2} ${el.y2}`,
        ...paintPart(el, meaningKey),
        ...(el.style === 'solid' ? [] : [`style: ${el.style}`]),
        ...(el.kind === 'arrow' && el.heads === 'both' ? ['heads: both'] : []),
        ...(el.bend === 0 ? [] : [`bend: ${el.bend}`]),
      ]);
    case 'text':
      return line('text', el.text, [
        `at: ${el.x} ${el.y}`,
        ...paintPart(el, meaningKey),
      ]);
    case 'image':
      return line('image', el.ref, [
        `at: ${el.x} ${el.y}`,
        `size: ${el.width} ${el.height}`,
      ]);
    case 'ink':
      return `ink ${el.color} ${String(el.width)} ${el.encoded}`;
  }
}

/** The whole board as canonical source, ending in a newline. */
export function emitWhiteboard(board: ParsedWhiteboard): string {
  const out: string[] = [
    board.title ? `whiteboard ${board.title}` : 'whiteboard',
  ];
  if (board.options.noTitle) out.push('no-title');
  if (board.options.noNotes) out.push('no-notes');
  if (board.shapeSets.length > 0) {
    out.push(`shapes ${board.shapeSets.join(', ')}`);
  }
  for (const g of board.tagGroups) {
    const name = /\s/.test(g.name) ? `"${g.name}"` : g.name;
    out.push(g.alias ? `tag ${name} as ${g.alias}` : `tag ${name}`);
    for (const e of g.entries) out.push(`  ${e.value} ${e.color}`);
  }
  const key = whiteboardMeaningKey(board.tagGroups[0]);
  for (const el of board.elements) out.push(emitWhiteboardElement(el, key));
  return out.join('\n') + '\n';
}

/** Structural equality ignoring line numbers and decoded points. */
export function sameWhiteboard(
  a: ParsedWhiteboard,
  b: ParsedWhiteboard
): boolean {
  const strip = (p: ParsedWhiteboard): unknown => ({
    title: p.title,
    options: p.options,
    shapeSets: p.shapeSets,
    tagGroups: p.tagGroups.map((g) => ({
      name: g.name,
      alias: g.alias,
      entries: g.entries.map((e) => [e.value, e.color]),
    })),
    elements: p.elements.map((el) => {
      const rest: Record<string, unknown> = { ...el };
      delete rest['lineNumber'];
      delete rest['points'];
      return rest;
    }),
  });
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}
