// ============================================================
// Whiteboard diagram — Types (spec §39)
// ============================================================
//
// Free placement on an infinite canvas: shapes, free arrows and lines, free
// text, images and freehand ink. Every element carries absolute integer canvas pixels; the
// renderer crops to the content. The renderer draws in kind bands (spec §39.2:
// images; shapes, notes, arrows and lines; text; ink), file order inside a band,
// so the model keeps one ordered list rather than one list per kind.

import type { DgmoError } from '../diagnostics';
import type { InkPoint } from './ink-codec';
import type { TagGroup } from '../utils/tag-groups';
import type { GlyphName } from '../glyphs/registry';
import type { ChartFrame } from '../utils/chart-frame-parse';

/**
 * Colour NAMES — never values. `ink` is the palette's text colour, so it flips
 * near-black ↔ near-white with the theme; every other name takes the palette's
 * own light or dark shade of that hue. `ink` is the default and never written
 * on a shape, arrow or text line.
 */
export const WHITEBOARD_COLORS = [
  'ink',
  'red',
  'green',
  'blue',
  'teal',
  'purple',
  'orange',
  'yellow',
  'cyan',
  'gray',
] as const;

export type WhiteboardColor = (typeof WHITEBOARD_COLORS)[number];

/** Boxed shapes — position + size + optional centred label. */
export const WHITEBOARD_SHAPE_KINDS = [
  'rectangle',
  'ellipse',
  'database',
  'queue',
  'file',
] as const;

export type WhiteboardShapeKind = (typeof WHITEBOARD_SHAPE_KINDS)[number];

/** Every line-leading element keyword, in spec order. */
export const WHITEBOARD_ELEMENT_KEYWORDS = [
  ...WHITEBOARD_SHAPE_KINDS,
  'note',
  'arrow',
  'line',
  'text',
  'image',
  'ink',
] as const;

/**
 * Stroke styles for arrows, lines and shape outlines (#2191). `solid` is the
 * default and never written; `style:` in source accepts only the other values.
 */
export const WHITEBOARD_STROKE_STYLES = ['solid', 'dashed'] as const;

export type WhiteboardStrokeStyle = (typeof WHITEBOARD_STROKE_STYLES)[number];

/**
 * How a boxed shape is filled. `tint` (a pale wash of its colour) is the
 * default and never written; `solid` fills with the colour itself; `outline`
 * leaves the inside empty, so whatever is behind shows through. The same
 * three words as the other diagram types' `fill-*` family.
 */
export const WHITEBOARD_FILLS = ['tint', 'solid', 'outline'] as const;
export type WhiteboardFill = (typeof WHITEBOARD_FILLS)[number];

/**
 * Where a shape's label sits, top centre or middle centre. Left off, it is
 * automatic: a rectangle enclosing another shape, note or image draws its
 * label at the top, everything else in the middle (#1601). `label:` is
 * written only when it differs from the automatic answer.
 */
export const WHITEBOARD_LABEL_POSITIONS = ['top', 'middle'] as const;
export type WhiteboardLabelPosition =
  (typeof WHITEBOARD_LABEL_POSITIONS)[number];

/**
 * Which ends of an arrow carry a head. `end` (at `to:`) is the default and
 * never written; `both` is written `heads: both`. A head at `from:` alone is
 * never stored — the canvas swaps the ends and writes an `end` arrow.
 */
export const WHITEBOARD_HEADS = ['end', 'both'] as const;
export type WhiteboardHeads = (typeof WHITEBOARD_HEADS)[number];

export interface WhiteboardShape {
  readonly kind: 'shape';
  /** The outline the shape is drawn, attached and hit-tested by. */
  readonly shape: WhiteboardShapeKind;
  /** Top-left corner, canvas px. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Centred label; '' for none. */
  readonly label: string;
  readonly color: WhiteboardColor;
  /**
   * The first `tag` group's entry this element wears (#2689), as written by
   * `<key>: <value>` where the key is that group's alias or name. `color` is
   * then the entry's colour, so a new colour on the entry repaints every element
   * wearing it. Absent for an element with a plain `color:` (or none).
   */
  readonly meaning?: string;
  /** How the inside is filled; `tint` unless `fill:` says otherwise. */
  readonly fill: WhiteboardFill;
  /** `label:` as written; absent means automatic (`whiteboardLabelPosition`). */
  readonly labelPosition?: WhiteboardLabelPosition;
  /**
   * The outline's stroke, from `style:` (#2191). Present only when written —
   * absent means solid, the default — so it is never `solid`. Glyphs and
   * notes take no `style:`.
   */
  readonly style?: WhiteboardStrokeStyle;
  /**
   * A glyph from a bundled set (`../glyphs/registry`), written as its own
   * keyword (`router Edge at: …`). It is drawn as a line icon in the box with
   * its label beneath; `shape` is then `rectangle`, the box arrows attach to,
   * so a host that draws no glyphs still shows it as a labelled box. It takes
   * `color:` but no `fill:` or `label:`. Absent on the five built-in shapes.
   */
  readonly glyph?: GlyphName;
  readonly lineNumber: number;
}

/** A sticky note's size when `size:` is left off, px. */
export const WHITEBOARD_NOTE_WIDTH = 160;
export const WHITEBOARD_NOTE_HEIGHT = 99;
/** A sticky note's colour when `color:` is left off. */
export const WHITEBOARD_NOTE_COLOR: WhiteboardColor = 'yellow';

/**
 * A sticky note: a tinted card with its text top-left, wrapped to the card.
 * Notes are an overlay layer — `no-notes` (or the `showNotes` render option)
 * hides every one. An arrow or line end inside a note attaches to it.
 */
export interface WhiteboardNote {
  readonly kind: 'note';
  /** Top-left corner, canvas px. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The note's text; '' for an empty note. */
  readonly text: string;
  readonly color: WhiteboardColor;
  /**
   * The first `tag` group's entry this element wears (#2689), as written by
   * `<key>: <value>` where the key is that group's alias or name. `color` is
   * then the entry's colour, so a new colour on the entry repaints every element
   * wearing it. Absent for an element with a plain `color:` (or none).
   */
  readonly meaning?: string;
  readonly lineNumber: number;
}

/** An arrow, point to point. Head at `to`. An end inside a shape attaches to it (`./geometry`). */
export interface WhiteboardArrow {
  readonly kind: 'arrow';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  /** Label at the midpoint; '' for none. */
  readonly label: string;
  readonly color: WhiteboardColor;
  /**
   * The first `tag` group's entry this element wears (#2689), as written by
   * `<key>: <value>` where the key is that group's alias or name. `color` is
   * then the entry's colour, so a new colour on the entry repaints every element
   * wearing it. Absent for an element with a plain `color:` (or none).
   */
  readonly meaning?: string;
  readonly style: WhiteboardStrokeStyle;
  /** Which ends carry a head; `end` unless `heads: both`. */
  readonly heads: WhiteboardHeads;
  /**
   * How far the middle of the drawn curve sits from the straight chord, px,
   * to the right of travel from `from:` to `to:` on screen (y down); 0 is
   * straight. One bend only: the connector is a quadratic curve.
   */
  readonly bend: number;
  readonly lineNumber: number;
}

/** A free line: an arrow without a head. */
export interface WhiteboardLine {
  readonly kind: 'line';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  /** Label at the midpoint; '' for none. */
  readonly label: string;
  readonly color: WhiteboardColor;
  /**
   * The first `tag` group's entry this element wears (#2689), as written by
   * `<key>: <value>` where the key is that group's alias or name. `color` is
   * then the entry's colour, so a new colour on the entry repaints every element
   * wearing it. Absent for an element with a plain `color:` (or none).
   */
  readonly meaning?: string;
  readonly style: WhiteboardStrokeStyle;
  /**
   * How far the middle of the drawn curve sits from the straight chord, px,
   * to the right of travel from `from:` to `to:` on screen (y down); 0 is
   * straight. One bend only: the connector is a quadratic curve.
   */
  readonly bend: number;
  readonly lineNumber: number;
}

/** Free text. `x`/`y` is the top-left of its first line. */
export interface WhiteboardText {
  readonly kind: 'text';
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly color: WhiteboardColor;
  /**
   * The first `tag` group's entry this element wears (#2689), as written by
   * `<key>: <value>` where the key is that group's alias or name. `color` is
   * then the entry's colour, so a new colour on the entry repaints every element
   * wearing it. Absent for an element with a plain `color:` (or none).
   */
  readonly meaning?: string;
  readonly lineNumber: number;
}

/**
 * A pasted picture. `ref` is a relative path (`<diagram>.assets/<hash>.webp`)
 * or an `https://` URL; the renderer asks the host to resolve it and draws a
 * placeholder box when nobody can.
 */
export interface WhiteboardImage {
  readonly kind: 'image';
  readonly ref: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly lineNumber: number;
}

/** One freehand stroke. `encoded` is kept verbatim so emit is byte-stable. */
export interface WhiteboardInk {
  readonly kind: 'ink';
  readonly color: WhiteboardColor;
  /** Nominal pen diameter, px (may be fractional). */
  readonly width: number;
  readonly encoded: string;
  readonly points: readonly InkPoint[];
  readonly lineNumber: number;
}

export type WhiteboardElement =
  | WhiteboardShape
  | WhiteboardNote
  | WhiteboardArrow
  | WhiteboardLine
  | WhiteboardText
  | WhiteboardImage
  | WhiteboardInk;

export interface WhiteboardOptions {
  /** §1.9 `no-title` — keep the title in the source, do not draw it. */
  readonly noTitle: boolean;
  /** `no-notes` — keep the sticky notes in the source, do not draw them. */
  readonly noNotes: boolean;
}

export interface ParsedWhiteboard {
  readonly type: 'whiteboard';
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  /** Source order = draw order. */
  readonly elements: readonly WhiteboardElement[];
  readonly options: WhiteboardOptions;
  /**
   * `tag` blocks (spec §1.3): each entry names a colour — `Blocked red` says
   * red means Blocked. An element names an entry with `<key>: <value>`
   * (`meaning`, #2689); a plain `color:` stays for a colour with no meaning.
   * An entry's `color` is a {@link WhiteboardColor} NAME, not
   * a hex value, unlike every other chart's tag entries. The first group is the
   * one the legend shows.
   */
  readonly tagGroups: readonly TagGroup[];
  /**
   * The `shapes` line's set ids (`shapes network`), in written order: the
   * glyph sets this file turns on. Empty when there is no `shapes` line.
   */
  readonly shapeSets: readonly string[];
  readonly diagnostics: readonly DgmoError[];
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly error: string | null;
}

export function isWhiteboardColor(value: string): value is WhiteboardColor {
  return (WHITEBOARD_COLORS as readonly string[]).includes(value);
}

export function isWhiteboardShapeKind(
  value: string
): value is WhiteboardShapeKind {
  return (WHITEBOARD_SHAPE_KINDS as readonly string[]).includes(value);
}
