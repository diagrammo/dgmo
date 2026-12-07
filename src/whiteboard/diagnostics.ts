// ============================================================
// Whiteboard diagram — Diagnostic codes (spec §39.8)
// ============================================================
//
// Every one is a WARNING: a malformed line is skipped and the rest of the
// board renders. Only a wrong first line or an empty board is fatal, and those
// use the code-less parse-error path every chart type shares.

import type { DiagnosticMessageParams, DiagnosticSpec } from '../diagnostics';

export const WHITEBOARD_DIAGNOSTIC_CODES = {
  UNKNOWN_ELEMENT: 'W_WHITEBOARD_UNKNOWN_ELEMENT',
  BAD_GEOMETRY: 'W_WHITEBOARD_BAD_GEOMETRY',
  OUT_OF_RANGE: 'W_WHITEBOARD_OUT_OF_RANGE',
  UNKNOWN_COLOR: 'W_WHITEBOARD_UNKNOWN_COLOR',
  UNKNOWN_KEY: 'W_WHITEBOARD_UNKNOWN_KEY',
  UNKNOWN_STYLE: 'W_WHITEBOARD_UNKNOWN_STYLE',
  BAD_VALUE: 'W_WHITEBOARD_BAD_VALUE',
  BAD_INK: 'W_WHITEBOARD_BAD_INK',
  BAD_IMAGE_REF: 'W_WHITEBOARD_BAD_IMAGE_REF',
  EMPTY_TEXT: 'W_WHITEBOARD_EMPTY_TEXT',
  UNEXPECTED_BODY: 'W_WHITEBOARD_UNEXPECTED_BODY',
  BAD_TAG_ENTRY: 'W_WHITEBOARD_BAD_TAG_ENTRY',
  UNKNOWN_SHAPE_SET: 'W_WHITEBOARD_UNKNOWN_SHAPE_SET',
  SHAPE_SET_OFF: 'W_WHITEBOARD_SHAPE_SET_OFF',
  UNKNOWN_MEANING: 'W_WHITEBOARD_UNKNOWN_MEANING',
  MEANING_AND_COLOR: 'W_WHITEBOARD_MEANING_AND_COLOR',
} as const;

const s = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '?';

export const WHITEBOARD_DIAGNOSTICS: DiagnosticSpec[] = [
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.UNKNOWN_ELEMENT,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unknown whiteboard element',
    message: (p) =>
      `Unknown element "${s(p.word)}" — a whiteboard line starts with rectangle, ellipse, database, queue, file, note, arrow, line, text, image or ink; line skipped${p.hint ? `. ${s(p.hint)}` : ''}`,
    hint: 'Start the line with one of the ten element keywords.',
    example: 'whiteboard\nsquare Start at: 0 0, size: 120 60',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.BAD_GEOMETRY,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Missing or malformed position',
    message: (p) =>
      `${s(p.element)} needs ${s(p.need)} — got ${s(p.got)}; line skipped`,
    hint: 'Positions and sizes are two whole numbers separated by a space: at: 40 -20, size: 160 80.',
    example: 'whiteboard\nellipse Idea at: 40, size: 160 80',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.OUT_OF_RANGE,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Coordinate out of range',
    message: (p) =>
      `${s(p.key)}: "${s(p.raw)}" is out of range — coordinates stay within ±${s(p.max)} px and sizes are at least 1; line skipped`,
    hint: 'Keep the board near the origin; a runaway drag value is the usual cause.',
    example: 'whiteboard\nrectangle at: 0 0, size: 0 50',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.UNKNOWN_COLOR,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unknown colour',
    message: (p) =>
      `Unknown colour "${s(p.color)}" — drawn in ${p.fallback ? s(p.fallback) : 'ink'} (valid: ink, red, green, blue, teal, purple, orange, yellow, cyan, gray)${p.hint ? `. ${s(p.hint)}` : ''}`,
    hint: 'Colours are palette names, never hex values.',
    example: 'whiteboard\ntext Ship it at: 0 0, color: crimson',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.UNKNOWN_KEY,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unknown metadata key',
    message: (p) =>
      `Unknown key "${s(p.key)}" on ${s(p.element)} — ignored (valid here: ${s(p.valid)})${p.hint ? `. ${s(p.hint)}` : ''}`,
    hint: 'Quote a label that itself contains "word:" so it is not read as a key.',
    example: 'whiteboard\ntext Ship at: 0 0, colour: red',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.UNKNOWN_STYLE,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unknown line style',
    message: (p) =>
      `Unknown style "${s(p.style)}" — drawn solid (valid: dashed; solid is the default and never written)${p.hint ? `. ${s(p.hint)}` : ''}`,
    hint: 'Arrows, lines and shapes take `style: dashed`; leave style off for a solid stroke.',
    example: 'whiteboard\nline from: 0 0, to: 120 0, style: dotted',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.BAD_VALUE,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unknown whiteboard value',
    message: (p) =>
      `Unknown ${s(p.key)}: "${s(p.value)}" — ${s(p.fallback)} used instead (valid: ${s(p.valid)})${p.hint ? `. ${s(p.hint)}` : ''}`,
    hint: 'Shapes take `fill: solid` or `fill: outline`, and `label: top` or `label: middle`; arrows take `heads: both`; arrows and lines take `bend:` as a whole number.',
    example: 'whiteboard\nrectangle at: 0 0, size: 100 60, fill: hatched',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.BAD_INK,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unreadable ink stroke',
    message: (p) => `Ink stroke skipped — ${s(p.reason)}`,
    hint: 'An ink line is `ink <colour> <width> <encoded path>`, written by the whiteboard canvas. Do not hand-write or edit the path.',
    example: 'whiteboard\nink red 3 !!!',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.BAD_IMAGE_REF,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unusable image reference',
    message: (p) =>
      `Image "${s(p.ref)}" skipped — an image is a path relative to the diagram (name.assets/file.webp), never a URL`,
    hint: 'Save the picture beside the diagram and use its relative path.',
    example:
      'whiteboard\nimage https://example.com/a.png at: 0 0, size: 320 200',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.EMPTY_TEXT,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Empty text',
    message: () => 'A text line needs some text — line skipped',
    hint: 'Write the words between `text` and `at:`, or on indented lines under it.',
    example: 'whiteboard\ntext at: 0 0',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.UNEXPECTED_BODY,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Indented lines under an element with no label',
    message: (p) =>
      `${s(p.element)} takes no indented lines — ${s(p.count)} ignored`,
    hint: 'Only shapes, notes, arrows, lines and text have a label that can run over indented lines. Unindent the line if it is meant as its own element.',
    example:
      'whiteboard\nimage board.assets/a.webp at: 0 0, size: 320 200\n  caption',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.BAD_TAG_ENTRY,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Tag entry without a colour',
    message: (p) =>
      `Tag entry "${s(p.entry)}" names no colour — ignored (end it with one of: red, green, blue, teal, purple, orange, yellow, cyan, gray)`,
    hint: 'A whiteboard tag entry gives a colour a meaning, so it ends with the colour it names: `Blocked red`.',
    example: 'whiteboard\ntag Meaning\n  Blocked',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.UNKNOWN_SHAPE_SET,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unknown shape set',
    message: (p) =>
      `Unknown shape set "${s(p.set)}" — ignored (sets: ${s(p.valid)})${p.hint ? `. ${s(p.hint)}` : ''}`,
    hint: 'A `shapes` line names bundled glyph sets, separated by commas: `shapes network`.',
    example: 'whiteboard\nshapes networks',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.SHAPE_SET_OFF,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Glyph used without its shape set',
    message: (p) =>
      `${s(p.glyph)} is in the ${s(p.label)} shape set — add \`shapes ${s(p.set)}\` to this file; drawn anyway`,
    hint: 'A glyph draws without its `shapes` line, but the line is what turns the set on in the editor. Add it under the title.',
    example: 'whiteboard\nrouter Edge at: 0 0, size: 48 48',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.UNKNOWN_MEANING,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Unknown meaning',
    message: (p) =>
      `${s(p.key)}: "${s(p.value)}" is not an entry of the ${s(p.group)} tag block — drawn in ${s(p.fallback)} (entries: ${s(p.valid)})${p.hint ? `. ${s(p.hint)}` : ''}`,
    hint: 'An element names a meaning from the first `tag` block; the colour comes from that entry. Add the entry, or fix its spelling.',
    example:
      'whiteboard\ntag Legend as l\n  Tracker green\nrectangle Queue at: 0 0, size: 120 60, l: Trackers',
  },
  {
    code: WHITEBOARD_DIAGNOSTIC_CODES.MEANING_AND_COLOR,
    severity: 'warning',
    chartType: 'whiteboard',
    title: 'Meaning and colour on one element',
    message: (p) =>
      `${s(p.element)} names the meaning ${s(p.value)}, which owns its colour — \`color: ${s(p.color)}\` ignored`,
    hint: 'A meaning takes its colour from its `tag` entry. Drop `color:`, or drop the meaning to give the element a colour of its own.',
    example:
      'whiteboard\ntag Legend as l\n  Tracker green\nrectangle Queue at: 0 0, size: 120 60, l: Tracker, color: red',
  },
];

const BY_CODE = new Map(WHITEBOARD_DIAGNOSTICS.map((d) => [d.code, d]));

/** The registered message for `code` — the parser's single source of wording. */
export function whiteboardMessage(
  code: (typeof WHITEBOARD_DIAGNOSTIC_CODES)[keyof typeof WHITEBOARD_DIAGNOSTIC_CODES],
  params: DiagnosticMessageParams
): string {
  const msg = BY_CODE.get(code)!.message;
  return typeof msg === 'string' ? msg : msg(params);
}
