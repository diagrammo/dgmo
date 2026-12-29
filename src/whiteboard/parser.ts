// ============================================================
// Whiteboard diagram — Parser (spec §39)
// ============================================================
//
// One source line = one element, led by its kind keyword:
//
//   rectangle Sign in at: 60 60, size: 180 70
//   ellipse OAuth? at: 345 53, size: 170 84, color: blue, style: dashed
//   arrow from: 240 95, to: 340 95
//   line from: 240 300, to: 300 400, style: dashed
//   text keep it to ONE screen at: 62 184
//   note ask legal about SSO at: 600 40
//   image login-ideas.assets/9f3c2a71.webp at: 420 200, size: 250 170
//   ink red 3 <encoded path>
//
// A label may run over several lines: each line indented deeper than its
// element line is one more line of that label. Lines are never joined; a
// shape's or note's lines each wrap to its width (`./label`).
// An inline label, when present, is the first line:
//
//   rectangle at: 0 0, size: 100 50
//     Sign in
//     with email
//
// The label (or image ref) is the bare-name region before the first `key:`;
// metadata is the same-line `key: value, key: value` idiom every DGMO type
// uses. `color:` is always the long form — it rides with `at:`/`size:` on
// every line, which is when §1.5 asks for the long form. Ink is the one
// positional line, because it is written by a pen and read by nobody.
//
// Leniency: a malformed line is a warning and is skipped. Only a non-
// whiteboard first line or a board with no elements is fatal.

import type { PaletteColors } from '../palettes';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import {
  closestCandidate,
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
  type DgmoFix,
} from '../diagnostics';
import { unrecognizedLine } from '../language-rule-diagnostics';
import { extractPaletteDirective } from '../palettes/directive';
import type { Writable } from '../utils/brand';
import {
  measureIndent,
  parseFirstLine,
  recognizeGlobalBoolean,
} from '../utils/parsing';
import {
  matchTagBlockHeading,
  peelUndrawnTreatments,
  tagAttrKey,
  type TagEntry,
  type TagGroup,
} from '../utils/tag-groups';
import { unknownMetadataKey } from '../language-rule-diagnostics';
import {
  WHITEBOARD_DIAGNOSTIC_CODES as CODES,
  whiteboardMessage,
} from './diagnostics';
import { decodeInk } from './ink-codec';
import type {
  ParsedWhiteboard,
  WhiteboardColor,
  WhiteboardElement,
  WhiteboardFill,
  WhiteboardHeads,
  WhiteboardLabelPosition,
  WhiteboardStrokeStyle,
} from './types';
import {
  WHITEBOARD_COLORS,
  WHITEBOARD_LABEL_POSITIONS,
  WHITEBOARD_ELEMENT_KEYWORDS,
  WHITEBOARD_NOTE_COLOR,
  WHITEBOARD_NOTE_HEIGHT,
  WHITEBOARD_NOTE_WIDTH,
  isWhiteboardColor,
  isWhiteboardShapeKind,
} from './types';
import {
  GLYPH_NAMES,
  GLYPH_SETS,
  glyphSetById,
  glyphSetOf,
  isGlyphName,
  type GlyphName,
} from '../glyphs/registry';
import { normalizeLineSeparators } from '../utils/line-separators';

/**
 * Coordinates and sizes stay within this many px of the origin. Far past any
 * real board, and small enough that a runaway value cannot blow the SVG
 * viewBox up past what a browser draws.
 */
const WHITEBOARD_COORD_MAX = 1_000_000;

/** A metadata key: lowercase word + colon + whitespace or end of line. */
const META_KEY_RE = /(^|\s)([a-z][a-z-]*):(?=\s|$)/;
const INT_PAIR_RE = /^(-?\d+)\s+(-?\d+)$/;
const INK_LINE_RE = /^(\S+)\s+(\S+)\s+(\S+)$/;
const INK_WIDTH_RE = /^\d+(\.\d+)?$/;
/** Largest pen width accepted; a wider stroke is a corrupt line. */
const INK_WIDTH_MAX = 200;

/** Style values accepted in source; `solid` is implied, never written. */
const WRITTEN_STYLES = ['dashed'] as const;

/** Fill values accepted in source; `tint` is implied, never written. */
const WRITTEN_FILLS = ['solid', 'outline'] as const;

/** A shape's `label:` field, present only when written (absent = automatic). */
const labelPart = (
  p: WhiteboardLabelPosition | undefined
): { labelPosition?: WhiteboardLabelPosition } =>
  p ? { labelPosition: p } : {};

const KEYS_BY_KIND: Record<string, readonly string[]> = {
  shape: ['at', 'size', 'color', 'fill', 'label', 'style'],
  // A glyph is a line icon with its label beneath: no fill, no label position.
  glyph: ['at', 'size', 'color'],
  note: ['at', 'size', 'color'],
  arrow: ['from', 'to', 'color', 'style', 'heads', 'bend'],
  line: ['from', 'to', 'color', 'style', 'bend'],
  text: ['at', 'color'],
  image: ['at', 'size'],
};

interface Split {
  readonly name: string;
  readonly meta: Map<string, string>;
}

/**
 * Split `rest` (the line after its keyword) into the name region and the
 * metadata map. A name wrapped in quotes is taken verbatim, so a label that
 * itself contains `word:` survives.
 */
function splitLine(rest: string): Split {
  let name: string;
  let metaRegion: string;
  const q = rest[0];
  const close = q === '"' || q === "'" ? rest.indexOf(q, 1) : -1;
  if (close > 0) {
    name = rest.slice(1, close);
    metaRegion = rest.slice(close + 1);
  } else {
    const m = META_KEY_RE.exec(rest);
    if (m) {
      const cut = m.index + m[1]!.length;
      name = rest.slice(0, cut).trim();
      metaRegion = rest.slice(cut);
    } else {
      name = rest.trim();
      metaRegion = '';
    }
  }
  const meta = new Map<string, string>();
  for (const part of metaRegion.split(',')) {
    const t = part.trim();
    if (!t) continue;
    const colon = t.indexOf(':');
    if (colon <= 0) {
      // A comma-split fragment with no key — treat as part of the previous
      // value so `meta` stays well-formed; the geometry check reports it.
      meta.set('', t);
      continue;
    }
    meta.set(t.slice(0, colon).trim().toLowerCase(), t.slice(colon + 1).trim());
  }
  return { name: name.trim(), meta };
}

/** Leading whitespace width (a tab counts as four, spec 1.6). */
const indentOf = measureIndent;

/**
 * The indented body under the element line at `head`: every following line
 * indented deeper than it, each trimmed. A blank line inside the body is an
 * empty line of it; blank lines after its last line are not part of it.
 * Body lines are literal — a `//` there is text, not a comment.
 */
function collectBody(
  lines: readonly string[],
  head: number
): { body: string[]; end: number } {
  const base = indentOf(lines[head]!);
  const body: string[] = [];
  let end = head;
  let pendingBlanks = 0;
  for (let j = head + 1; j < lines.length; j++) {
    const raw = lines[j]!;
    if (!raw.trim()) {
      pendingBlanks++;
      continue;
    }
    if (indentOf(raw) <= base) break;
    for (; pendingBlanks > 0; pendingBlanks--) body.push('');
    body.push(raw.trim());
    end = j;
  }
  return { body, end };
}

/**
 * The inline label plus body lines, joined with '\n'. Empty lines at either
 * end are dropped; empty lines between two lines of text are kept.
 */
function joinLabel(inline: string, body: readonly string[]): string {
  const all = inline ? [inline, ...body] : [...body];
  while (all.length > 0 && all[0] === '') all.shift();
  while (all.length > 0 && all[all.length - 1] === '') all.pop();
  return all.join('\n');
}

/**
 * Is `ref` a relative path (the only image form)? A URL of any scheme —
 * `https://` included — is refused: diagrams carry no links to images hosted
 * elsewhere (spec §39.5, diagrammo/diagrammo#2720).
 */
export function isWhiteboardImageRef(ref: string): boolean {
  if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) return false; // any scheme
  if (ref.startsWith('/') || ref.startsWith('\\')) return false;
  return ref.length > 0;
}

/**
 * The metadata keys that name a meaning from `group` (#2689): its alias and
 * its name, as every chart's tag assignment reads them (`l: Tracker`).
 */
function whiteboardMeaningKeys(group: TagGroup | undefined): string[] {
  if (!group) return [];
  const keys = [tagAttrKey(group.name)];
  if (group.alias) keys.unshift(group.alias.toLowerCase());
  return keys;
}

export function parseWhiteboard(
  content: string,
  _palette?: PaletteColors
): ParsedWhiteboard {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const options = { noTitle: false, noNotes: false };
  const elements: WhiteboardElement[] = [];
  const result: Writable<ParsedWhiteboard> = {
    type: 'whiteboard',
    title: null,
    titleLineNumber: null,
    elements,
    options,
    tagGroups: [],
    shapeSets: [],
    diagnostics: [],
    error: null,
  };
  const shapeSets: string[] = result.shapeSets;
  /** Each glyph line, checked against the `shapes` line once all are read. */
  const glyphUses: { name: GlyphName; line: number }[] = [];
  const fail = makeFail(result);
  const warn = (
    line: number,
    code: (typeof CODES)[keyof typeof CODES],
    params: Record<string, unknown>,
    fix?: DgmoFix
  ): void => {
    const d = makeDgmoError(
      line,
      whiteboardMessage(code, params),
      'warning',
      code
    );
    result.diagnostics.push(fix ? { ...d, fix } : d);
  };

  if (!content?.trim()) return fail(0, 'No content provided');

  const readColor = (
    raw: string | undefined,
    line: number,
    fallback: WhiteboardColor = 'ink'
  ): WhiteboardColor => {
    if (raw === undefined) return fallback;
    const c = raw.trim().toLowerCase();
    if (isWhiteboardColor(c)) return c;
    warn(line, CODES.UNKNOWN_COLOR, {
      color: raw,
      fallback,
      hint: suggest(c, WHITEBOARD_COLORS) ?? '',
    });
    return fallback;
  };

  /** `style:` — only `dashed` is ever written; solid is the default. */
  const readStyle = (
    raw: string | undefined,
    line: number
  ): WhiteboardStrokeStyle => {
    if (raw === undefined) return 'solid';
    const v = raw.trim().toLowerCase();
    if (v === 'dashed') return 'dashed';
    warn(line, CODES.UNKNOWN_STYLE, {
      style: raw,
      hint: suggest(v, WRITTEN_STYLES) ?? '',
    });
    return 'solid';
  };

  /** `fill:` — `tint` is the default and never written. */
  const readFill = (raw: string | undefined, line: number): WhiteboardFill => {
    if (raw === undefined) return 'tint';
    const v = raw.trim().toLowerCase();
    if (v === 'solid' || v === 'outline') return v;
    warn(line, CODES.BAD_VALUE, {
      key: 'fill',
      value: raw,
      fallback: 'tint',
      valid: WRITTEN_FILLS.join(', '),
      hint: suggest(v, WRITTEN_FILLS) ?? '',
    });
    return 'tint';
  };

  /** `label:` — absent means automatic, so a bad value falls back to that. */
  const readLabelPosition = (
    raw: string | undefined,
    line: number
  ): WhiteboardLabelPosition | undefined => {
    if (raw === undefined) return undefined;
    const v = raw.trim().toLowerCase();
    if (v === 'top' || v === 'middle') return v;
    warn(line, CODES.BAD_VALUE, {
      key: 'label',
      value: raw,
      fallback: 'automatic',
      valid: WHITEBOARD_LABEL_POSITIONS.join(', '),
      hint: suggest(v, WHITEBOARD_LABEL_POSITIONS) ?? '',
    });
    return undefined;
  };

  /** `heads:` — only `both` is ever written; a head at `to:` is the default. */
  const readHeads = (
    raw: string | undefined,
    line: number
  ): WhiteboardHeads => {
    if (raw === undefined) return 'end';
    const v = raw.trim().toLowerCase();
    if (v === 'both') return 'both';
    warn(line, CODES.BAD_VALUE, {
      key: 'heads',
      value: raw,
      fallback: 'one head, at to:',
      valid: 'both',
      hint: suggest(v, ['both']) ?? '',
    });
    return 'end';
  };

  /** `bend:` — one whole number, in range; 0 (straight) otherwise. */
  const readBend = (raw: string | undefined, line: number): number => {
    if (raw === undefined) return 0;
    const v = raw.trim();
    if (/^-?\d+$/.test(v) && Math.abs(Number(v)) <= WHITEBOARD_COORD_MAX) {
      return Number(v);
    }
    warn(line, CODES.BAD_VALUE, {
      key: 'bend',
      value: raw,
      fallback: 'straight',
      valid: 'a whole number of px',
      hint: '',
    });
    return 0;
  };

  /** Two integers, in range; null (with a warning) otherwise. */
  const readPair = (
    meta: Map<string, string>,
    key: string,
    element: string,
    line: number,
    positive: boolean
  ): [number, number] | null => {
    const raw = meta.get(key);
    const m = raw === undefined ? null : INT_PAIR_RE.exec(raw);
    if (!m) {
      warn(line, CODES.BAD_GEOMETRY, {
        element,
        need: `${key}: <x> <y> as two whole numbers`,
        got: raw === undefined ? `no ${key}:` : `"${raw}"`,
      });
      return null;
    }
    const a = Number(m[1]);
    const b = Number(m[2]);
    const bad = (v: number): boolean =>
      Math.abs(v) > WHITEBOARD_COORD_MAX || (positive && v < 1);
    if (bad(a) || bad(b)) {
      warn(line, CODES.OUT_OF_RANGE, {
        key,
        raw,
        max: WHITEBOARD_COORD_MAX,
      });
      return null;
    }
    return [a, b];
  };

  const checkKeys = (
    meta: Map<string, string>,
    kind: string,
    _element: string,
    line: number
  ): void => {
    const valid = [
      ...KEYS_BY_KIND[kind]!,
      // Everything that takes `color:` may name a meaning instead (#2689).
      ...(KEYS_BY_KIND[kind]!.includes('color')
        ? whiteboardMeaningKeys(result.tagGroups[0])
        : []),
    ];
    for (const key of meta.keys()) {
      if (key === '' || valid.includes(key)) continue;
      result.diagnostics.push(
        unknownMetadataKey(line, key, { candidates: valid })
      );
    }
  };

  /**
   * An element's colour, and the meaning it wears (#2689). A meaning names an
   * entry of the first `tag` block by its alias or name (`l: Tracker`) and
   * takes that entry's colour, so a new colour on the entry repaints it. Without
   * one, `color:` gives the element a colour of its own.
   */
  const readPaint = (
    meta: Map<string, string>,
    element: string,
    line: number,
    fallback: WhiteboardColor = 'ink'
  ): { color: WhiteboardColor; meaning?: string } => {
    const group = result.tagGroups[0];
    const key = whiteboardMeaningKeys(group).find((k) => meta.has(k));
    const colorRaw = meta.get('color');
    if (!group || key === undefined)
      return { color: readColor(colorRaw, line, fallback) };
    const value = meta.get(key)!.trim();
    const entry = group.entries.find(
      (e) => e.value.toLowerCase() === value.toLowerCase()
    );
    if (!entry) {
      const color = readColor(colorRaw, line, fallback);
      const names = group.entries.map((e) => e.value);
      warn(line, CODES.UNKNOWN_MEANING, {
        key,
        value,
        group: group.name,
        fallback: color,
        valid: names.join(', ') || 'none',
        hint: suggest(value, names) ?? '',
      });
      return { color };
    }
    if (colorRaw !== undefined) {
      warn(line, CODES.MEANING_AND_COLOR, {
        element,
        value: entry.value,
        color: colorRaw,
      });
    }
    return { color: entry.color as WhiteboardColor, meaning: entry.value };
  };

  // The `palette` line is every chart type's (src/palettes/directive.ts).
  // The app preview calls this parser on raw source, so lift it here too
  // (#1469); lifting is idempotent, so the palette warnings are raised once.
  const directive = extractPaletteDirective(content);
  result.diagnostics.push(...directive.diagnostics);
  const lines = directive.content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let firstLineSeen = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    if (!firstLineSeen) {
      firstLineSeen = true;
      const first = parseFirstLine(trimmed);
      if (first?.chartType !== 'whiteboard') {
        let msg = `Expected chart type "whiteboard", got "${first?.chartType ?? trimmed.split(/\s+/)[0]}"`;
        const hint = suggest(first?.chartType ?? '', ['whiteboard']);
        if (hint) msg += `. ${hint}`;
        return fail(lineNumber, msg);
      }
      result.title = first.title ?? null;
      result.titleLineNumber = lineNumber;
      continue;
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (parseChartFrameLine(result, lines[i]!, lineNumber, result.diagnostics))
      continue;

    // §1.9 universal flags — `no-title` and `no-notes` mean something here,
    // the rest are harmless no-ops rather than unknown elements.
    const shared = recognizeGlobalBoolean(trimmed);
    if (shared !== null) {
      if (shared === 'no-title') options.noTitle = true;
      if (shared === 'no-notes') options.noNotes = true;
      continue;
    }

    const sp = trimmed.search(/\s/);
    const word = (sp === -1 ? trimmed : trimmed.slice(0, sp)).toLowerCase();
    const rest = sp === -1 ? '' : trimmed.slice(sp + 1).trim();

    // §1.3 `tag` block: each entry gives a colour a meaning (`Blocked red`).
    // The name attaches to the colour, so an entry must end with one.
    if (word === 'tag') {
      const heading = matchTagBlockHeading(trimmed);
      if (heading) {
        const entries: TagEntry[] = [];
        const addEntry = (raw: string, line: number): void => {
          const text = raw.trim();
          const sp2 = text.lastIndexOf(' ');
          const color = sp2 === -1 ? '' : text.slice(sp2 + 1);
          const value = sp2 === -1 ? '' : text.slice(0, sp2).trim();
          if (!value || !isWhiteboardColor(color) || color === 'ink') {
            warn(line, CODES.BAD_TAG_ENTRY, { entry: text });
            return;
          }
          entries.push({
            value: peelUndrawnTreatments(
              value,
              'whiteboard',
              result.diagnostics,
              line
            ),
            color,
            authoredColor: color,
            lineNumber: line,
          });
        };
        for (const v of heading.inlineValues ?? []) addEntry(v, lineNumber);
        const base = indentOf(lines[i]!);
        for (let j = i + 1; j < lines.length; j++) {
          const raw = lines[j]!;
          if (!raw.trim()) continue;
          if (indentOf(raw) <= base) break;
          i = j;
          if (raw.trim().startsWith('//')) continue;
          addEntry(raw, j + 1);
        }
        const group: TagGroup = {
          name: heading.name,
          ...(heading.alias !== undefined && { alias: heading.alias }),
          entries,
          lineNumber,
        };
        result.tagGroups.push(group);
        continue;
      }
    }

    // Every element line owns the lines indented under it — consumed here,
    // so a skipped element takes its body with it.
    const { body, end } = collectBody(lines, i);
    i = end;
    const noBody = (element: string): void => {
      if (body.length > 0) {
        warn(lineNumber, CODES.UNEXPECTED_BODY, {
          element,
          count: body.filter((b) => b !== '').length,
        });
      }
    };

    // `shapes network, …` turns bundled glyph sets on for this file (#1845).
    if (word === 'shapes') {
      noBody('shapes');
      for (const raw of rest.split(/[\s,]+/)) {
        const id = raw.toLowerCase();
        if (!id) continue;
        if (!glyphSetById(id)) {
          const ids = GLYPH_SETS.map((st) => st.id);
          warn(lineNumber, CODES.UNKNOWN_SHAPE_SET, {
            set: raw,
            valid: ids.join(', '),
            hint: suggest(id, ids) ?? '',
          });
          continue;
        }
        if (!shapeSets.includes(id)) shapeSets.push(id);
      }
      continue;
    }

    if (word === 'ink') {
      noBody('ink');
      const m = INK_LINE_RE.exec(rest);
      if (!m) {
        warn(lineNumber, CODES.BAD_INK, {
          reason: 'expected `ink <colour> <width> <encoded path>`',
        });
        continue;
      }
      const color = readColor(m[1], lineNumber);
      const widthRaw = m[2]!;
      const width = Number(widthRaw);
      if (!INK_WIDTH_RE.test(widthRaw) || width <= 0 || width > INK_WIDTH_MAX) {
        warn(lineNumber, CODES.BAD_INK, {
          reason: `width "${widthRaw}" must be a number above 0 and at most ${INK_WIDTH_MAX}`,
        });
        continue;
      }
      const decoded = decodeInk(m[3]!);
      if (decoded.error !== null || decoded.points.length === 0) {
        warn(lineNumber, CODES.BAD_INK, {
          reason: decoded.error ?? 'the stroke has no points',
        });
        continue;
      }
      if (
        decoded.points.some(
          (p) =>
            Math.abs(p.x) > WHITEBOARD_COORD_MAX ||
            Math.abs(p.y) > WHITEBOARD_COORD_MAX
        )
      ) {
        warn(lineNumber, CODES.BAD_INK, {
          reason: `a point lies beyond ±${WHITEBOARD_COORD_MAX} px`,
        });
        continue;
      }
      elements.push({
        kind: 'ink',
        color,
        width,
        encoded: m[3]!,
        points: decoded.points,
        lineNumber,
      });
      continue;
    }

    if (isWhiteboardShapeKind(word)) {
      const { name, meta } = splitLine(rest);
      checkKeys(meta, 'shape', word, lineNumber);
      const at = readPair(meta, 'at', word, lineNumber, false);
      if (!at) continue;
      const size = readPair(meta, 'size', word, lineNumber, true);
      if (!size) continue;
      elements.push({
        kind: 'shape',
        shape: word,
        x: at[0],
        y: at[1],
        width: size[0],
        height: size[1],
        label: joinLabel(name, body),
        ...readPaint(meta, word, lineNumber),
        fill: readFill(meta.get('fill'), lineNumber),
        ...labelPart(readLabelPosition(meta.get('label'), lineNumber)),
        ...(readStyle(meta.get('style'), lineNumber) === 'dashed'
          ? { style: 'dashed' as const }
          : {}),
        lineNumber,
      });
      continue;
    }

    // A glyph from a bundled set. It draws whether or not its set is on; a
    // missing `shapes` line is a warning, raised after every line is read.
    if (isGlyphName(word)) {
      const { name, meta } = splitLine(rest);
      checkKeys(meta, 'glyph', word, lineNumber);
      const at = readPair(meta, 'at', word, lineNumber, false);
      if (!at) continue;
      const size = readPair(meta, 'size', word, lineNumber, true);
      if (!size) continue;
      glyphUses.push({ name: word, line: lineNumber });
      elements.push({
        kind: 'shape',
        shape: 'rectangle',
        x: at[0],
        y: at[1],
        width: size[0],
        height: size[1],
        label: joinLabel(name, body),
        ...readPaint(meta, word, lineNumber),
        fill: 'tint',
        glyph: word,
        lineNumber,
      });
      continue;
    }

    if (word === 'note') {
      const { name, meta } = splitLine(rest);
      checkKeys(meta, 'note', 'note', lineNumber);
      const at = readPair(meta, 'at', 'note', lineNumber, false);
      if (!at) continue;
      // `size:` is optional on a note; left off, the note is the default card.
      const size = meta.has('size')
        ? readPair(meta, 'size', 'note', lineNumber, true)
        : [WHITEBOARD_NOTE_WIDTH, WHITEBOARD_NOTE_HEIGHT];
      if (!size) continue;
      // An empty note is valid: the canvas drops one ready to type into.
      elements.push({
        kind: 'note',
        x: at[0],
        y: at[1],
        width: size[0]!,
        height: size[1]!,
        text: joinLabel(name, body),
        ...readPaint(meta, 'note', lineNumber, WHITEBOARD_NOTE_COLOR),
        lineNumber,
      });
      continue;
    }

    if (word === 'arrow' || word === 'line') {
      const { name, meta } = splitLine(rest);
      checkKeys(meta, word, word, lineNumber);
      const from = readPair(meta, 'from', word, lineNumber, false);
      if (!from) continue;
      const to = readPair(meta, 'to', word, lineNumber, false);
      if (!to) continue;
      const common = {
        x1: from[0],
        y1: from[1],
        x2: to[0],
        y2: to[1],
        label: joinLabel(name, body),
        ...readPaint(meta, word, lineNumber),
        style: readStyle(meta.get('style'), lineNumber),
        bend: readBend(meta.get('bend'), lineNumber),
        lineNumber,
      };
      elements.push(
        word === 'arrow'
          ? {
              kind: 'arrow',
              ...common,
              heads: readHeads(meta.get('heads'), lineNumber),
            }
          : { kind: 'line', ...common }
      );
      continue;
    }

    if (word === 'text') {
      const { name, meta } = splitLine(rest);
      checkKeys(meta, 'text', 'text', lineNumber);
      const text = joinLabel(name, body);
      if (!text) {
        warn(lineNumber, CODES.EMPTY_TEXT, {});
        continue;
      }
      const at = readPair(meta, 'at', 'text', lineNumber, false);
      if (!at) continue;
      elements.push({
        kind: 'text',
        x: at[0],
        y: at[1],
        text,
        ...readPaint(meta, 'text', lineNumber),
        lineNumber,
      });
      continue;
    }

    if (word === 'image') {
      const { name, meta } = splitLine(rest);
      checkKeys(meta, 'image', 'image', lineNumber);
      noBody('image');
      if (!isWhiteboardImageRef(name)) {
        warn(lineNumber, CODES.BAD_IMAGE_REF, { ref: name });
        continue;
      }
      const at = readPair(meta, 'at', 'image', lineNumber, false);
      if (!at) continue;
      const size = readPair(meta, 'size', 'image', lineNumber, true);
      if (!size) continue;
      elements.push({
        kind: 'image',
        ref: name,
        x: at[0],
        y: at[1],
        width: size[0],
        height: size[1],
        lineNumber,
      });
      continue;
    }

    const diag = unrecognizedLine(lineNumber, trimmed, {
      expected:
        'A whiteboard line starts with rectangle, ellipse, database, queue, document, note, arrow, line, text, image or ink, or a shape-set glyph name.',
      // `file` was the whiteboard's name for the flowchart `document`
      // symbol; one shape vocabulary names it `document` everywhere (#3511).
      suggestion:
        word === 'file'
          ? 'document'
          : (closestCandidate(word, [
              ...WHITEBOARD_ELEMENT_KEYWORDS,
              ...GLYPH_NAMES,
            ]) ?? undefined),
    });
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  }

  if (!firstLineSeen) return fail(0, 'No content provided');

  // One warning per set that is off, at its first glyph: a board of twenty
  // routers needs one `shapes network` line, not twenty warnings saying so.
  const warnedSets = new Set<string>();
  for (const use of glyphUses) {
    const set = glyphSetOf(use.name);
    if (shapeSets.includes(set.id) || warnedSets.has(set.id)) continue;
    warnedSets.add(set.id);
    // The quick fix names what to add, never where (DgmoFix).
    warn(
      use.line,
      CODES.SHAPE_SET_OFF,
      { glyph: use.name, label: set.label, set: set.id },
      { kind: 'shape-set', set: set.id, title: `Add \`shapes ${set.id}\`` }
    );
  }

  // An empty board is valid: a blank canvas is where drawing starts, and
  // erasing everything must not turn the file into an error (#1248).
  return result;
}
