// ============================================================
// Whiteboard diagram — shape label wrapping (spec §39)
// ============================================================
//
// A shape's label, and a sticky note's text, wraps to its inner width. Manual
// lines (indented body lines) are kept, and each wraps on its own. Arrow, line
// and free-text labels never wrap — they have no box to wrap to.
//
// What is DRAWN is the fit (#1225): the font steps down until the wrapped
// block fits the inner box, long words break only at the floor, and what
// still does not fit is cut at the last line that does, ending in an ellipsis.
//
// Pure, no DOM: the renderer draws these lines, and the app canvas draws the
// same lines by calling the same function, so the CLI render and the canvas
// break a label at the same words.

import { CYLINDER_RY, QUEUE_CAP } from '../shape-caps';
import { whiteboardDocumentWave } from './geometry';
import { measureText, wrapTextToWidth } from '../utils/text-measure';
import { whiteboardLabelPosition } from './geometry';
import type {
  WhiteboardElement,
  WhiteboardLabelPosition,
  WhiteboardNote,
  WhiteboardShape,
} from './types';

/** Shape label font size, px. */
export const WHITEBOARD_LABEL_FONT = 14;
/** A top (container) label's font size, px, drawn semibold (#1605). */
export const WHITEBOARD_CONTAINER_FONT = 16;
/** A top label's weight: semibold, measured with the bold widths. */
export const WHITEBOARD_CONTAINER_WEIGHT = 600;
/** Clear space between a top label and the first shape under it, px. */
const CONTAINER_GAP = 4;
/** Sticky note text font size, px — smaller than a shape label. */
export const WHITEBOARD_NOTE_FONT = 12;
/** Shape label line height, as a multiple of the font size. */
export const WHITEBOARD_LABEL_LINE = 1.25;
/** Space between a shape's side and its label, px. */
const LABEL_PAD = 8;
/** Space between a sticky note's edge and its text, px. */
export const WHITEBOARD_NOTE_PAD = 12;
/**
 * A sticky note's inset above and below its text once the text overflows at
 * the floor font: the padding gives way so more of the text shows. Less below
 * than above, which keeps the first line clear of the folded corner.
 */
const NOTE_TIGHT_TOP = 6;
const NOTE_TIGHT_BOTTOM = 3;
/** An ellipse loses this share of its width on each side to its curve. */
const ELLIPSE_INSET = 0.15;
/** Narrowest wrap width, px — a tiny shape still puts a word on a line. */
const MIN_WRAP = 20;
/** Smallest font a label shrinks to before it is cut, px. */
export const WHITEBOARD_LABEL_MIN_FONT = 9;

/**
 * What the wrap needs to know about a shape or sticky note: its kind and its
 * width. A whole `WhiteboardShape` or `WhiteboardNote` fits.
 */
export type WhiteboardLabelBox =
  | Pick<WhiteboardShape, 'shape' | 'width'>
  | Pick<WhiteboardNote, 'kind' | 'width'>;

/** Width a label wraps to inside `box`, px. */
export function whiteboardLabelWidth(box: WhiteboardLabelBox): number {
  if ('kind' in box && box.kind === 'note') {
    return Math.max(box.width - 2 * WHITEBOARD_NOTE_PAD, MIN_WRAP);
  }
  if ('shape' in box && box.shape === 'queue') {
    // The body between the two caps: the back cap bulges QUEUE_CAP past the
    // left end, but the front cap is a whole ellipse, 2 × QUEUE_CAP wide, at
    // the right — text there runs under its outline.
    return Math.max(box.width - 2 * LABEL_PAD - 3 * QUEUE_CAP, MIN_WRAP);
  }
  const inset =
    'shape' in box && box.shape === 'ellipse' ? box.width * ELLIPSE_INSET : 0;
  return Math.max(box.width - 2 * (LABEL_PAD + inset), MIN_WRAP);
}

/**
 * How far a label's centre sits right of its box's centre, px (negative is
 * left). A queue's readable body is off-centre — its front cap takes twice the
 * room its back cap does — so its label moves left by half a cap. Every other
 * shape's label is centred.
 */
export function whiteboardLabelShift(box: WhiteboardLabelBox): number {
  return 'shape' in box && box.shape === 'queue' ? -QUEUE_CAP / 2 : 0;
}

/** What the fit needs: a label box plus its height. */
export type WhiteboardFitBox = WhiteboardLabelBox &
  Pick<WhiteboardShape, 'height'>;

/** Height a label fits inside `box`, px — the box less its padding, an
 *  ellipse's curve, a database's two caps and a document's wavy bottom. Never
 *  below zero. */
export function whiteboardLabelHeight(box: WhiteboardFitBox): number {
  if ('kind' in box && box.kind === 'note') {
    return Math.max(box.height - 2 * WHITEBOARD_NOTE_PAD, 0);
  }
  const shape = 'shape' in box ? box.shape : 'rectangle';
  const inset =
    shape === 'ellipse'
      ? box.height * ELLIPSE_INSET
      : shape === 'database'
        ? 2 * CYLINDER_RY
        : shape === 'document'
          ? whiteboardDocumentWave(box.height) / 2
          : 0;
  return Math.max(box.height - 2 * (LABEL_PAD + inset), 0);
}

/**
 * The lines a shape label or a sticky note's text is drawn as: each written
 * line wrapped to the inner width at its font — the label font for a shape,
 * `WHITEBOARD_NOTE_FONT` for a note. An empty written line stays one empty
 * drawn line. `''` gives `[]`.
 */
export function wrapWhiteboardLabel(
  label: string,
  box: WhiteboardLabelBox
): string[] {
  if (!label) return [];
  const width = whiteboardLabelWidth(box);
  const font =
    'kind' in box && box.kind === 'note'
      ? WHITEBOARD_NOTE_FONT
      : WHITEBOARD_LABEL_FONT;
  return label
    .split('\n')
    .flatMap((line) => (line ? wrapTextToWidth(line, font, width) : ['']));
}

/**
 * The lines a shape label or a sticky note's text is DRAWN as, and the font
 * they are drawn at. From the full size (`WHITEBOARD_LABEL_FONT`, a note's
 * `WHITEBOARD_NOTE_FONT`) down to `WHITEBOARD_LABEL_MIN_FONT`, the first size
 * whose wrap fits the inner box in both width and height wins. At the floor,
 * a word wider than the box breaks inside itself, and lines past the last one
 * that fits are dropped, the last kept line ending in `…`. At least one line
 * is always kept. `''` gives no lines.
 *
 * A sticky note that overflows at the floor gives up most of its vertical
 * padding first, and its last line needs only its own font height, so it
 * shows as much text as the card can hold. `top` is how far below the note's
 * top edge its text block starts; a shape centres its block and ignores it.
 */
export function fitWhiteboardLabel(
  label: string,
  box: WhiteboardFitBox,
  opts: {
    /** The size to start from, instead of the kind's own. */
    readonly font?: number;
    /** Measured, and so wrapped, at the bold widths. */
    readonly bold?: boolean;
    /** The height to fit, instead of the inner box's. */
    readonly height?: number;
  } = {}
): { lines: string[]; font: number; top: number } {
  const isNote = 'kind' in box && box.kind === 'note';
  const full =
    opts.font ?? (isNote ? WHITEBOARD_NOTE_FONT : WHITEBOARD_LABEL_FONT);
  const pad = isNote ? WHITEBOARD_NOTE_PAD : LABEL_PAD;
  if (!label) return { lines: [], font: full, top: pad };
  const bold = opts.bold ?? false;
  const width = whiteboardLabelWidth(box);
  const height = opts.height ?? whiteboardLabelHeight(box);
  const measure = (l: string, font: number): number =>
    measureText(l, font, { bold });
  const wrap = (font: number, hardBreak: boolean): string[] =>
    label
      .split('\n')
      .flatMap((line) =>
        line ? wrapTextToWidth(line, font, width, { hardBreak, bold }) : ['']
      );
  const tall = (n: number, font: number): boolean =>
    n * font * WHITEBOARD_LABEL_LINE > height;
  for (let font = full; font >= WHITEBOARD_LABEL_MIN_FONT; font--) {
    const lines = wrap(font, false);
    if (
      !tall(lines.length, font) &&
      lines.every((l) => measure(l, font) <= width)
    )
      return { lines, font, top: pad };
  }
  const font = WHITEBOARD_LABEL_MIN_FONT;
  const lines = wrap(font, true);
  const lh = font * WHITEBOARD_LABEL_LINE;
  const room = isNote
    ? Math.max(
        1,
        Math.floor(
          (box.height - NOTE_TIGHT_TOP - NOTE_TIGHT_BOTTOM - font) / lh
        ) + 1
      )
    : Math.max(1, Math.floor(height / lh));
  const top = isNote ? NOTE_TIGHT_TOP : pad;
  if (lines.length <= room) return { lines, font, top };
  const kept = lines.slice(0, room);
  let last = kept[room - 1]!;
  while (last && measure(`${last}\u2026`, font) > width)
    last = [...last].slice(0, -1).join('');
  kept[room - 1] = `${last.trimEnd()}\u2026`;
  return { lines: kept, font, top };
}

/**
 * The vertical centre of a shape label's drawn block, `blockHeight` tall.
 * `middle` centres it in the shape; `top` sets it against the top of the
 * inner box, the same padding the wrap leaves (#1601).
 */
export function whiteboardLabelCentreY(
  box: WhiteboardFitBox & { readonly y: number },
  position: WhiteboardLabelPosition,
  blockHeight: number
): number {
  if (position === 'middle') return box.y + box.height / 2;
  const innerTop = box.y + (box.height - whiteboardLabelHeight(box)) / 2;
  return innerTop + blockHeight / 2;
}

/** A shape label as drawn: its lines, font, weight and vertical centre. */
export interface WhiteboardShapeLabel {
  readonly lines: string[];
  readonly font: number;
  readonly bold: boolean;
  /** Vertical centre of the drawn block, canvas px. */
  readonly cy: number;
  /** Set into the top border: no room inside, so it halos in the ground. */
  readonly onEdge: boolean;
}

/**
 * How shape `el`'s label is drawn on `elements`, with `text` in place of
 * its label (the app's text field passes its draft). No label runs into
 * another shape (#1605): a shape, note or image overlapping the box is an
 * obstacle, unless it encloses the box. A top label (#1601) is
 * `WHITEBOARD_CONTAINER_FONT` semibold and fits the strip above the highest
 * obstacle, else the strip below the lowest. A middle label fits the clear
 * strip holding the box's centre, else the tallest clear strip, centred as
 * near the middle as that strip allows; with no obstacle, that is the whole
 * box, as before. With no room anywhere, either is one line set into the
 * top border. Each fit wraps, then shrinks to the floor, then ends in `…`.
 */
export function whiteboardShapeLabel(
  el: WhiteboardShape,
  elements: readonly WhiteboardElement[],
  text: string = el.label
): WhiteboardShapeLabel {
  const block = (n: number, font: number): number =>
    n * font * WHITEBOARD_LABEL_LINE;
  const top = whiteboardLabelPosition(el, elements) === 'top';
  const inset = (el.height - whiteboardLabelHeight(el)) / 2;
  const innerTop = el.y + inset;
  const innerBottom = el.y + el.height - inset;
  // The vertical spans other shapes take inside the box, gap included.
  const spans: [number, number][] = [];
  for (const o of elements) {
    if (o === el) continue;
    if (o.kind !== 'shape' && o.kind !== 'note' && o.kind !== 'image') continue;
    const ox1 = o.x + o.width;
    const oy1 = o.y + o.height;
    const overlaps =
      o.x < el.x + el.width &&
      ox1 > el.x &&
      o.y < el.y + el.height &&
      oy1 > el.y;
    const encloses =
      o.x <= el.x &&
      o.y <= el.y &&
      ox1 >= el.x + el.width &&
      oy1 >= el.y + el.height;
    if (overlaps && !encloses)
      spans.push([o.y - CONTAINER_GAP, oy1 + CONTAINER_GAP]);
  }
  // The clear strips between those spans, top to bottom.
  spans.sort((a, b) => a[0] - b[0]);
  const strips: [number, number][] = [];
  let from = innerTop;
  for (const [y0, y1] of spans) {
    if (y0 > from) strips.push([from, Math.min(y0, innerBottom)]);
    from = Math.max(from, y1);
  }
  if (from < innerBottom) strips.push([from, innerBottom]);
  const floorLine = block(1, WHITEBOARD_LABEL_MIN_FONT);
  const roomy = strips.filter(([a, b]) => b - a >= floorLine);
  const font = top ? WHITEBOARD_CONTAINER_FONT : WHITEBOARD_LABEL_FONT;
  const opts = top ? { font, bold: true } : {};
  const into = (
    [a, b]: [number, number],
    centre: number
  ): WhiteboardShapeLabel => {
    const fit = fitWhiteboardLabel(text, el, { ...opts, height: b - a });
    const h = block(fit.lines.length, fit.font);
    const cy = Math.min(Math.max(centre, a + h / 2), b - h / 2);
    return { lines: fit.lines, font: fit.font, bold: top, cy, onEdge: false };
  };
  if (top) {
    const first = roomy[0];
    if (first?.[0] === innerTop) return into(first, -Infinity);
    const last = roomy.at(-1);
    if (last?.[1] === innerBottom) return into(last, Infinity);
  } else {
    const mid = el.y + el.height / 2;
    const strip =
      roomy.find(([a, b]) => a <= mid && mid <= b) ??
      roomy.reduce<[number, number] | undefined>(
        (best, s) => (!best || s[1] - s[0] > best[1] - best[0] ? s : best),
        undefined
      );
    if (strip) return into(strip, mid);
  }
  const fit = fitWhiteboardLabel(text.replace(/\n/g, ' '), el, {
    ...opts,
    height: block(1, font),
  });
  return {
    lines: fit.lines.slice(0, 1),
    font: fit.font,
    bold: top,
    cy: el.y,
    onEdge: true,
  };
}

// ── Sticky note text: simple markdown (#2483) ──────────────────────────────
//
// A note's text reads `**bold**` / `__bold__`, `*italic*` / `_italic_` and a
// list marker (`- `, `• `, `1. `) at the start of a line. Markers are not
// drawn and not measured; a list line hangs its wrapped lines under its text.
// Source lines are still never joined (§39). A line with no markdown wraps,
// fits and draws exactly as `fitWhiteboardLabel` draws it.

/** One styled run of a drawn note line. */
export interface WhiteboardNoteRun {
  readonly text: string;
  readonly bold?: true;
  readonly italic?: true;
}

/** One drawn line of a sticky note. */
export interface WhiteboardNoteLine {
  /** The list marker drawn at the left edge, first line of an item only. */
  readonly marker?: string;
  /** Where the runs start, px right of the text's left edge. */
  readonly indent: number;
  /** The text, in styled runs; `[]` for an empty line. */
  readonly runs: readonly WhiteboardNoteRun[];
}

/** Bit flags of one character's style. */
const BOLD = 1;
const ITALIC = 2;

/** A source line with its markdown read: the drawn text, one style per char. */
interface NoteSource {
  readonly marker: string | null;
  readonly plain: string;
  readonly styles: readonly number[];
}

const NOTE_LIST = /^\s*(?:([-•])|(\d{1,3}[.)]))\s+(?=\S)/;
// `*` must hug its text (so `5 * 3` stays text); `_` must not sit inside a
// word (so `snake_case_name` stays text).
const NOTE_EMPHASIS =
  /\*\*(?!\s)(.+?)(?<!\s)\*\*|(?<![\p{L}\p{N}_])__(?!\s)(.+?)(?<!\s)__(?![\p{L}\p{N}_])|\*(?!\s)(.+?)(?<!\s)\*|(?<![\p{L}\p{N}_])_(?!\s)(.+?)(?<!\s)_(?![\p{L}\p{N}_])/u;

function readEmphasis(
  text: string,
  style: number,
  out: { plain: string; styles: number[] }
): void {
  let rest = text;
  for (;;) {
    const m = NOTE_EMPHASIS.exec(rest);
    if (!m) break;
    const before = rest.slice(0, m.index);
    out.plain += before;
    for (let i = 0; i < before.length; i++) out.styles.push(style);
    const inner = m[1] ?? m[2] ?? m[3] ?? m[4]!;
    const add = m[1] !== undefined || m[2] !== undefined ? BOLD : ITALIC;
    readEmphasis(inner, style | add, out);
    rest = rest.slice(m.index + m[0].length);
  }
  out.plain += rest;
  for (let i = 0; i < rest.length; i++) out.styles.push(style);
}

function readNoteLine(line: string): NoteSource {
  const list = NOTE_LIST.exec(line);
  const marker = list ? (list[1] ? '•' : list[2]!) : null;
  const out = { plain: '', styles: [] as number[] };
  readEmphasis(list ? line.slice(list[0].length) : line, 0, out);
  return { marker, plain: out.plain, styles: out.styles };
}

/** A wrapped line before it becomes runs: its text and one style per char. */
interface NoteDrawn {
  marker?: string;
  indent: number;
  plain: string;
  styles: number[];
}

function toRuns(d: NoteDrawn): WhiteboardNoteRun[] {
  const runs: WhiteboardNoteRun[] = [];
  let i = 0;
  while (i < d.plain.length) {
    const s = d.styles[i]!;
    let j = i + 1;
    while (j < d.plain.length && d.styles[j] === s) j++;
    runs.push({
      text: d.plain.slice(i, j),
      ...(s & BOLD ? { bold: true as const } : {}),
      ...(s & ITALIC ? { italic: true as const } : {}),
    });
    i = j;
  }
  return runs;
}

/** Width of a drawn line's text at `font`, its indent included, px. */
function drawnWidth(d: NoteDrawn, font: number): number {
  return (
    d.indent +
    toRuns(d).reduce(
      (w, r) => w + measureText(r.text, font, { bold: r.bold === true }),
      0
    )
  );
}

/**
 * Wrap one read source line at `font` into `width`. The wrap runs on the
 * drawn text (markers gone), at the bold widths if any of it is bold; each
 * wrapped line takes back the style of the characters it holds.
 */
function wrapNoteSource(
  src: NoteSource,
  font: number,
  width: number,
  hardBreak: boolean
): NoteDrawn[] {
  const indent = src.marker ? measureText(`${src.marker} `, font) : 0;
  if (!src.plain.trim())
    return [
      {
        ...(src.marker ? { marker: src.marker } : {}),
        indent,
        plain: '',
        styles: [],
      },
    ];
  const bold = src.styles.some((s) => s & BOLD);
  const wrapped = wrapTextToWidth(
    src.plain,
    font,
    Math.max(width - indent, MIN_WRAP),
    { hardBreak, bold }
  );
  const ws = (c: string | undefined): boolean =>
    c !== undefined && /\s/.test(c);
  let p = 0;
  return wrapped.map((text, k) => {
    while (ws(src.plain[p])) p++;
    const styles: number[] = [];
    for (const c of text) {
      // `for…of` walks code points; the source index walks UTF-16 units.
      if (c === ' ') {
        styles.push(src.styles[p] ?? 0);
        while (ws(src.plain[p])) p++;
      } else {
        styles.push(src.styles[p] ?? 0);
        if (c.length > 1) styles.push(src.styles[p] ?? 0);
        p += c.length;
      }
    }
    return {
      ...(k === 0 && src.marker ? { marker: src.marker } : {}),
      indent,
      plain: text,
      styles,
    };
  });
}

/**
 * A sticky note's text as DRAWN: `fitWhiteboardLabel`'s ladder (shrink to the
 * floor, then hard-break, then cut with `…`) run on the text's simple markdown
 * read, so what is measured is what is drawn. A note with no markdown gives
 * the same lines, font and top as `fitWhiteboardLabel`, one run per line.
 */
export function fitWhiteboardNote(
  text: string,
  box: Pick<WhiteboardNote, 'width' | 'height'>
): { lines: WhiteboardNoteLine[]; font: number; top: number } {
  const note = { kind: 'note' as const, width: box.width, height: box.height };
  const pad = WHITEBOARD_NOTE_PAD;
  if (!text) return { lines: [], font: WHITEBOARD_NOTE_FONT, top: pad };
  const width = whiteboardLabelWidth(note);
  const height = whiteboardLabelHeight(note);
  const sources = text.split('\n').map((l) => (l ? readNoteLine(l) : null));
  const wrap = (font: number, hardBreak: boolean): NoteDrawn[] =>
    sources.flatMap((s) =>
      s
        ? wrapNoteSource(s, font, width, hardBreak)
        : [{ indent: 0, plain: '', styles: [] }]
    );
  const out = (
    drawn: NoteDrawn[],
    font: number,
    top: number
  ): { lines: WhiteboardNoteLine[]; font: number; top: number } => ({
    lines: drawn.map((d) => ({
      ...(d.marker ? { marker: d.marker } : {}),
      indent: d.indent,
      runs: toRuns(d),
    })),
    font,
    top,
  });
  const tall = (n: number, font: number): boolean =>
    n * font * WHITEBOARD_LABEL_LINE > height;
  for (
    let font = WHITEBOARD_NOTE_FONT;
    font >= WHITEBOARD_LABEL_MIN_FONT;
    font--
  ) {
    const drawn = wrap(font, false);
    if (
      !tall(drawn.length, font) &&
      drawn.every((d) => drawnWidth(d, font) <= width)
    )
      return out(drawn, font, pad);
  }
  const font = WHITEBOARD_LABEL_MIN_FONT;
  const drawn = wrap(font, true);
  const lh = font * WHITEBOARD_LABEL_LINE;
  const room = Math.max(
    1,
    Math.floor((box.height - NOTE_TIGHT_TOP - NOTE_TIGHT_BOTTOM - font) / lh) +
      1
  );
  if (drawn.length <= room) return out(drawn, font, NOTE_TIGHT_TOP);
  const kept = drawn.slice(0, room);
  const last = kept[room - 1]!;
  // Code points, each with its style, so a cut never splits a surrogate pair.
  const chars: { c: string; s: number }[] = [];
  for (let u = 0; u < last.plain.length;) {
    const c = String.fromCodePoint(last.plain.codePointAt(u)!);
    chars.push({ c, s: last.styles[u] ?? 0 });
    u += c.length;
  }
  const ending = (n: number, trim: boolean): NoteDrawn => {
    let m = n;
    while (trim && m > 0 && /\s/.test(chars[m - 1]!.c)) m--;
    const head = chars.slice(0, m);
    const styles = head.flatMap(({ c, s }) => Array<number>(c.length).fill(s));
    styles.push(head.at(-1)?.s ?? 0);
    return {
      ...last,
      plain: `${head.map(({ c }) => c).join('')}\u2026`,
      styles,
    };
  };
  let n = chars.length;
  while (n > 0 && drawnWidth(ending(n, false), font) > width) n--;
  kept[room - 1] = ending(n, true);
  return out(kept, font, NOTE_TIGHT_TOP);
}
