// ============================================================
// Export content fit — the exported frame is the diagram, not the sheet
// ============================================================
// Most renderers draw onto the fixed EXPORT_WIDTH x EXPORT_HEIGHT sheet and
// centre their drawing in it, so a narrow diagram exported as a PNG carried a
// band of background on each side (diagrammo/diagrammo#1638). This pass
// measures what was drawn and shrinks the root viewBox to it plus
// EXPORT_FIT_PAD, then repaints the opaque background rect at the new bounds
// so a PNG stays a solid rectangle.
//
// THE TRUST RULE. The measurer walks tags (as text, or as the live tree; the
// two read alike, #3525), not a layout engine, so it may only shrink the
// frame when it can prove it saw every drawn element:
//   - it composes every `transform` (translate / scale / rotate / matrix /
//     skew) down the element tree, so `transform`-positioned groups and words
//     are measured where they are drawn — the word-cloud blind spot of the
//     embed tightener (svg-embed.ts, computeBBox) does not exist here;
//   - it parses path data as commands (relative and absolute) and takes the
//     true extent of every curve and of the span each arc sweeps (#2117: the
//     whole circle put a polar wedge's box far above the wedge);
//   - text is measured with Inter's advance widths (measureText) times
//     TEXT_WIDTH_SAFETY, honouring text-anchor, dominant-baseline, tspans,
//     dx/dy and textPath (the referenced path is measured, even inside defs).
// Anything it cannot place — a `<use>`, a CSS `transform` in a style
// attribute, a transform or path it cannot parse — marks the measurement
// incomplete, and an incomplete measurement leaves the SVG byte-for-byte as
// rendered. The box is also clamped to the renderer's canvas, so the result
// can never show less than today's output did. Because the measurement is
// complete, the embed's >= 0.5 coverage guard is not needed: a small drawing
// on a big sheet is exactly the case this exists to trim.
//
// Two more rules keep content-sized charts as they were:
//   - an axis is only trimmed when it sheds at least EXPORT_FIT_MIN_TRIM px,
//     so a chart that already sizes itself from content comes out unchanged;
//   - the width never drops below MIN_CANVAS_WIDTH (or the canvas, if
//     narrower), the floor content-sized charts already observe.

import { MIN_CANVAS_WIDTH } from './fit-canvas';
import { carryLiveSvg } from './live-svg';
import { readViewBox } from './svg-embed';
import { measureText } from './text-measure';

/** Air left around the measured content, in px — a little more than the embed's 16. */
export const EXPORT_FIT_PAD = 24;

/** An axis is only trimmed when that frees at least this many px. */
export const EXPORT_FIT_MIN_TRIM = EXPORT_FIT_PAD * 2;

/** Inter's advance widths are an estimate of the font that draws; err wide. */
export const TEXT_WIDTH_SAFETY = 1.15;

/** Room for an arrowhead or other marker drawn past a line's end. */
const MARKER_ALLOWANCE = 12;

/** SVG's initial font-size, used when nothing sets one. */
const DEFAULT_FONT_SIZE = 16;

/** Elements whose children never draw where they are written. */
const NON_RENDERING = new Set([
  'defs',
  'clippath',
  'mask',
  'marker',
  'pattern',
  'symbol',
  'lineargradient',
  'radialgradient',
  'filter',
  'style',
  'title',
  'desc',
  'metadata',
  'script',
]);

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Frame {
  tag: string;
  m: Matrix;
  fontSize: number;
  anchor: string;
  baseline: string;
  bold: boolean;
  mono: boolean;
  strokeW: number;
  /** The inherited `stroke` paint — null when nothing has set one. */
  stroke: string | null;
  skip: boolean;
}

interface TextPiece {
  x0: number;
  x1: number;
  y: number;
  fontSize: number;
  baseline: string;
}

interface TextState {
  m: Matrix;
  curX: number;
  curY: number;
  chunkX: number;
  chunkAnchor: string;
  pieces: TextPiece[];
}

export interface ContentMeasurement {
  /** Union of everything drawn, in root user space; null when nothing was. */
  box: Box | null;
  /** False when some drawn element could not be placed — do not trim. */
  complete: boolean;
}

export function multiply(p: Matrix, q: Matrix): Matrix {
  return [
    p[0] * q[0] + p[2] * q[1],
    p[1] * q[0] + p[3] * q[1],
    p[0] * q[2] + p[2] * q[3],
    p[1] * q[2] + p[3] * q[3],
    p[0] * q[4] + p[2] * q[5] + p[4],
    p[1] * q[4] + p[3] * q[5] + p[5],
  ];
}

const NUM_RE = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function nums(s: string): number[] {
  return (s.match(NUM_RE) ?? []).map(Number);
}

/** Parse an SVG `transform` list; null when any part is not understood. */
export function parseTransform(value: string): Matrix | null {
  let m: Matrix = IDENTITY;
  const re =
    /\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)\s*,?/gy;
  let consumed = 0;
  for (const t of value.matchAll(re)) {
    consumed = (t.index ?? 0) + t[0].length;
    const a = nums(t[2]!);
    let local: Matrix;
    switch (t[1]) {
      case 'matrix':
        if (a.length !== 6) return null;
        local = a as Matrix;
        break;
      case 'translate':
        if (a.length < 1 || a.length > 2) return null;
        local = [1, 0, 0, 1, a[0]!, a[1] ?? 0];
        break;
      case 'scale':
        if (a.length < 1 || a.length > 2) return null;
        local = [a[0]!, 0, 0, a[1] ?? a[0]!, 0, 0];
        break;
      case 'rotate': {
        if (a.length !== 1 && a.length !== 3) return null;
        const r = (a[0]! * Math.PI) / 180;
        const c = Math.cos(r);
        const s = Math.sin(r);
        const rot: Matrix = [c, s, -s, c, 0, 0];
        if (a.length === 3) {
          const [, cx, cy] = a as [number, number, number];
          local = multiply(multiply([1, 0, 0, 1, cx, cy], rot), [
            1,
            0,
            0,
            1,
            -cx,
            -cy,
          ]);
        } else local = rot;
        break;
      }
      case 'skewX':
        if (a.length !== 1) return null;
        local = [1, 0, Math.tan((a[0]! * Math.PI) / 180), 1, 0, 0];
        break;
      default:
        if (a.length !== 1) return null;
        local = [1, Math.tan((a[0]! * Math.PI) / 180), 0, 1, 0, 0];
    }
    m = multiply(m, local);
  }
  return value.slice(consumed).trim() === '' ? m : null;
}

/** Points on a Bézier where one axis turns: t in (0, 1), roots of B'(t). */
function bezierTurns(p: readonly number[]): number[] {
  const out: number[] = [];
  const push = (t: number) => {
    if (t > 0 && t < 1) out.push(t);
  };
  if (p.length === 3) {
    const den = p[0]! - 2 * p[1]! + p[2]!;
    if (den !== 0) push((p[0]! - p[1]!) / den);
    return out;
  }
  const a = -p[0]! + 3 * p[1]! - 3 * p[2]! + p[3]!;
  const b = 2 * (p[0]! - 2 * p[1]! + p[2]!);
  const c = p[1]! - p[0]!;
  if (Math.abs(a) < 1e-12) {
    if (b !== 0) push(-c / b);
    return out;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return out;
  const q = Math.sqrt(disc);
  push((-b + q) / (2 * a));
  push((-b - q) / (2 * a));
  return out;
}

/** A Bézier's value on one axis at t. */
function bezierAt(p: readonly number[], t: number): number {
  const u = 1 - t;
  return p.length === 3
    ? u * u * p[0]! + 2 * u * t * p[1]! + t * t * p[2]!
    : u * u * u * p[0]! +
        3 * u * u * t * p[1]! +
        3 * u * t * t * p[2]! +
        t * t * t * p[3]!;
}

/** Add a Bézier's true extent: its ends and every turning point. */
function bezierExtent(
  xs: readonly number[],
  ys: readonly number[],
  add: (x: number, y: number) => void
): void {
  for (const t of [...bezierTurns(xs), ...bezierTurns(ys)])
    add(bezierAt(xs, t), bezierAt(ys, t));
}

/**
 * Path data → its local bounding box, or null when it cannot be parsed.
 * Curves contribute their true extent (#1838: a hull of control points put a
 * tall arc's box far above the arc); arcs the extremes of the span they
 * sweep (#2117).
 */
function pathBox(d: string): Box | null {
  let i = 0;
  const n = d.length;
  const box: Box = {
    x0: Infinity,
    y0: Infinity,
    x1: -Infinity,
    y1: -Infinity,
  };
  const add = (x: number, y: number) => {
    if (x < box.x0) box.x0 = x;
    if (x > box.x1) box.x1 = x;
    if (y < box.y0) box.y0 = y;
    if (y > box.y1) box.y1 = y;
  };
  const skipSep = () => {
    while (i < n && /[\s,]/.test(d[i]!)) i++;
  };
  const numAt = (): number | null => {
    skipSep();
    const m = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
    m.lastIndex = i;
    const r = m.exec(d);
    if (!r) return null;
    i += r[0].length;
    return Number(r[0]);
  };
  const flagAt = (): number | null => {
    skipSep();
    const c = d[i];
    if (c !== '0' && c !== '1') return null;
    i++;
    return c === '1' ? 1 : 0;
  };
  const moreNumbers = () => {
    skipSep();
    return i < n && /[-+.\d]/.test(d[i]!);
  };
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  // The previous segment's last control point, for S and T reflection.
  let lastC: [number, number] | null = null;
  let lastQ: [number, number] | null = null;
  while (true) {
    skipSep();
    if (i >= n) break;
    const c = d[i]!;
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(c)) {
      cmd = c;
      i++;
    } else if (!cmd || cmd === 'Z' || cmd === 'z' || !/[-+.\d]/.test(c)) {
      return null;
    }
    const rel = cmd === cmd.toLowerCase();
    const up = cmd.toUpperCase();
    if (up === 'Z') {
      cx = sx;
      cy = sy;
      continue;
    }
    const arity: Record<string, number> = {
      M: 2,
      L: 2,
      T: 2,
      H: 1,
      V: 1,
      C: 6,
      S: 4,
      Q: 4,
      A: 7,
    };
    do {
      const k = arity[up]!;
      const a: number[] = [];
      for (let j = 0; j < k; j++) {
        const v = up === 'A' && (j === 3 || j === 4) ? flagAt() : numAt();
        if (v === null) return null;
        a.push(v);
      }
      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      if (up === 'H') {
        cx = a[0]! + ox;
      } else if (up === 'V') {
        cy = a[0]! + oy;
      } else if (up === 'A') {
        const x2 = a[5]! + ox;
        const y2 = a[6]! + oy;
        arcExtent(cx, cy, a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, x2, y2, add);
        cx = x2;
        cy = y2;
      } else if (up === 'C' || up === 'S') {
        const c1: [number, number] =
          up === 'C'
            ? [a[0]! + ox, a[1]! + oy]
            : lastC
              ? [2 * cx - lastC[0], 2 * cy - lastC[1]]
              : [cx, cy];
        const o = up === 'C' ? 2 : 0;
        const c2: [number, number] = [a[o]! + ox, a[o + 1]! + oy];
        const end: [number, number] = [a[o + 2]! + ox, a[o + 3]! + oy];
        bezierExtent(
          [cx, c1[0], c2[0], end[0]],
          [cy, c1[1], c2[1], end[1]],
          add
        );
        cx = end[0];
        cy = end[1];
      } else if (up === 'Q' || up === 'T') {
        const c1: [number, number] =
          up === 'Q'
            ? [a[0]! + ox, a[1]! + oy]
            : lastQ
              ? [2 * cx - lastQ[0], 2 * cy - lastQ[1]]
              : [cx, cy];
        const o = up === 'Q' ? 2 : 0;
        const end: [number, number] = [a[o]! + ox, a[o + 1]! + oy];
        bezierExtent([cx, c1[0], end[0]], [cy, c1[1], end[1]], add);
        lastQ = c1;
        cx = end[0];
        cy = end[1];
      } else {
        cx = a[k - 2]! + ox;
        cy = a[k - 1]! + oy;
      }
      if (up === 'C' || up === 'S') lastC = [a[k - 4]! + ox, a[k - 3]! + oy];
      else lastC = null;
      if (up !== 'Q' && up !== 'T') lastQ = null;
      add(cx, cy);
      if (up === 'M') {
        sx = cx;
        sy = cy;
      }
    } while (moreNumbers());
    // Implicit commands after a moveto are line-to commands.
    if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
  }
  return box.x0 <= box.x1 ? box : null;
}

/** Add the extremes of the span an SVG arc segment sweeps (SVG 1.1 F.6.5). */
function arcExtent(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  rotDeg: number,
  large: number,
  sweep: number,
  x2: number,
  y2: number,
  add: (x: number, y: number) => void
): void {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return;
  const phi = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  const lambda = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const factor =
    (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den || 0));
  const cxp = (factor * rx * yp) / ry;
  const cyp = (-factor * ry * xp) / rx;
  const ccx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const ccy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  // The swept span (F.6.5.5-6), then every axis extreme of the ellipse that
  // falls inside it; the endpoints themselves the caller adds.
  const ang = (ux: number, uy: number, vx: number, vy: number) =>
    Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const ux = (xp - cxp) / rx;
  const uy = (yp - cyp) / ry;
  const t1 = ang(1, 0, ux, uy);
  let dt = ang(ux, uy, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const tx = Math.atan2(-ry * sin, rx * cos);
  const ty = Math.atan2(ry * cos, rx * sin);
  const TAU = 2 * Math.PI;
  for (const t of [tx, tx + Math.PI, ty, ty + Math.PI]) {
    // Distance from the start, along the sweep's direction, in [0, 2pi).
    const along = (((dt >= 0 ? t - t1 : t1 - t) % TAU) + TAU) % TAU;
    if (along > Math.abs(dt) + 1e-9) continue;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    add(
      ccx + rx * cos * ct - ry * sin * st,
      ccy + rx * sin * ct + ry * cos * st
    );
  }
}

// Each attribute reader is compiled once per name, not once per read (#3525).
// No `g` flag, so a shared regex carries no lastIndex between reads. The
// measurer itself reads an element's attributes through `ElementAttrs`,
// parsed once per element; `attrOf` serves the root-tag reads.
const ATTR_RE = new Map<string, RegExp>();

function attrOf(attrs: string, name: string): string | null {
  let re = ATTR_RE.get(name);
  if (!re) {
    re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`);
    ATTR_RE.set(name, re);
  }
  const m = re.exec(attrs);
  return m ? (m[2] ?? m[3] ?? '') : null;
}

/**
 * One element's attributes and inline style, as the measurer reads them
 * (#3525: before, each of ~45 reads per element re-scanned the attribute
 * text). Values read as the serialized SVG spells them, so a measurement
 * taken from the live DOM matches one taken from its `outerHTML`.
 */
interface ElementAttrs {
  attr(name: string): string | null;
  /** The `style` attribute's `prop`, matched case-insensitively. */
  style(prop: string): string | null;
  /** The attribute text names a marker (`marker-start`, `-mid`, `-end`). */
  marker(): boolean;
}

const MARKER_RE = /marker-(?:start|mid|end)/;

/**
 * An inline style's properties, keyed lowercase: the first declaration of a
 * name with a non-empty value wins, its value trimmed.
 */
function styleProps(style: string): Map<string, string> {
  const props = new Map<string, string>();
  for (const decl of style.split(';')) {
    const colon = decl.indexOf(':');
    if (colon < 0) continue;
    const raw = decl.slice(colon + 1);
    if (raw === '') continue;
    const key = decl.slice(0, colon).trim().toLowerCase();
    if (!props.has(key)) props.set(key, raw.trim());
  }
  return props;
}

function elementAttrs(
  attr: (name: string) => string | null,
  marker: () => boolean
): ElementAttrs {
  let style: Map<string, string> | undefined;
  return {
    attr,
    style(prop) {
      style ??= styleProps(attr('style') ?? '');
      return style.get(prop) ?? null;
    },
    marker,
  };
}

/** Attributes from a tag's attribute text, parsed in one pass. */
function textAttrs(text: string): ElementAttrs {
  const values = new Map<string, string>();
  for (const m of text.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    if (!values.has(m[1]!)) values.set(m[1]!, m[2] ?? m[3] ?? '');
  }
  return elementAttrs(
    (name) => values.get(name) ?? null,
    () => MARKER_RE.test(text)
  );
}

// What jsdom's serializer escapes, so a live read sees what `outerHTML` had.
const ATTR_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '"': '&quot;',
  '<': '&lt;',
  '>': '&gt;',
  '\u00a0': '&nbsp;',
};
const TEXT_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '\u00a0': '&nbsp;',
};

/** Attributes of a live element. */
function liveAttrs(el: Element): ElementAttrs {
  return elementAttrs(
    (name) => {
      const v = el.getAttribute(name);
      // Only the style is split on `;`, which an escape introduces.
      return v !== null && name === 'style'
        ? v.replace(/[&"<>\u00a0]/g, (c) => ATTR_ESCAPES[c]!)
        : v;
    },
    () =>
      Array.from(el.attributes).some(
        (a) => MARKER_RE.test(a.name) || MARKER_RE.test(a.value)
      )
  );
}

/** A presentation property: inline style beats the attribute. */
function prop(a: ElementAttrs, name: string): string | null {
  return a.style(name) ?? a.attr(name);
}

function lengthOf(
  v: string | null,
  basis: number,
  fontSize: number
): number | null {
  if (v === null) return null;
  const m =
    /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*(px|em|%|pt)?/.exec(v);
  if (!m) return null;
  const n = Number(m[1]);
  switch (m[2]) {
    case 'em':
      return n * fontSize;
    case '%':
      return (n / 100) * basis;
    case 'pt':
      return (n * 4) / 3;
    default:
      return n;
  }
}

function firstLength(
  v: string | null,
  basis: number,
  fontSize: number
): number | null {
  if (v === null) return null;
  return lengthOf(v.trim().split(/[\s,]+/)[0] ?? '', basis, fontSize);
}

/** Vertical extent of a line of text around its baseline y, in em. */
function verticalEm(baseline: string): [number, number] {
  switch (baseline) {
    case 'middle':
    case 'central':
    case 'mathematical':
      return [0.65, 0.65];
    case 'hanging':
    case 'text-before-edge':
    case 'before-edge':
      return [0.1, 1.25];
    case 'text-after-edge':
    case 'after-edge':
    case 'ideographic':
      return [1.3, 0.1];
    case 'auto':
    case 'alphabetic':
    case 'baseline':
    case '':
      return [1.0, 0.3];
    default:
      return [1.3, 1.25];
  }
}

const SHAPES = new Set([
  'rect',
  'circle',
  'ellipse',
  'line',
  'polygon',
  'polyline',
  'path',
]);

const NO_PAINT = /^(?:none|transparent)$/i;

function zero(v: string | null): boolean {
  return v !== null && Number(v) === 0;
}

/**
 * True when a shape declares, on itself, that it paints nothing: fully
 * transparent, or no visible fill (a line never has one) and no visible
 * stroke. Only the element's own fill counts; an inherited stroke counts.
 */
function paintsNothing(attrs: ElementAttrs, frame: Frame): boolean {
  if (zero(prop(attrs, 'opacity'))) return true;
  const fill = prop(attrs, 'fill');
  const noFill =
    frame.tag === 'line' ||
    (fill !== null && NO_PAINT.test(fill.trim())) ||
    zero(prop(attrs, 'fill-opacity'));
  const noStroke =
    frame.stroke === null ||
    NO_PAINT.test(frame.stroke.trim()) ||
    zero(prop(attrs, 'stroke-opacity')) ||
    frame.strokeW === 0;
  return noFill && noStroke;
}

/**
 * Does any `<style>` rule set a paint or opacity outside a hover state? Hover
 * rules (inside `@media (hover:hover)` or on a `:hover` selector) never apply
 * to an export, so they are ignored; anything else — keyframes included —
 * counts.
 */
function cssCanSetPaint(svg: string): boolean {
  return stylesCanSetPaint(
    Array.from(svg.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g), (m) => m[1]!)
  );
}

function stylesCanSetPaint(sheets: Iterable<string>): boolean {
  for (const sheet of sheets) {
    let css = sheet;
    for (;;) {
      const at = css.search(/@media\s*\(\s*hover\s*:\s*hover\s*\)\s*\{/);
      if (at < 0) break;
      let i = css.indexOf('{', at) + 1;
      for (let depth = 1; i < css.length && depth > 0; i++) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}') depth--;
      }
      css = css.slice(0, at) + css.slice(i);
    }
    for (const r of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      if (r[1]!.includes(':hover')) continue;
      if (
        /(?:^|[;\s])(?:fill|stroke|opacity|fill-opacity|stroke-opacity)\s*:/.test(
          r[2]!
        )
      )
        return true;
    }
  }
  return false;
}

function decodeText(raw: string): string {
  return raw
    .replace(/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/gi, 'M')
    .replace(/\s+/g, ' ');
}

/** The measurer, fed one tag or text run at a time, in document order. */
interface ContentWalk {
  open(rawName: string, attrs: ElementAttrs, selfClose: boolean): void;
  close(rawName: string): void;
  chars(raw: string): void;
  result(): ContentMeasurement;
}

/**
 * Measure what the tags fed to it draw, in root user space. `pathsById` holds
 * the paths a `<textPath>` may reference, wherever they are defined; the
 * invisible-shape skip is only trusted when `trustNoPaint` says no stylesheet
 * can repaint a shape. `decode` turns a text run into the characters drawn.
 */
function contentWalk(
  canvas: { width: number; height: number } | null,
  pathsById: ReadonlyMap<string, string>,
  trustNoPaint: boolean,
  decode: (raw: string) => string
): ContentWalk {
  const cw = canvas?.width ?? 0;
  const ch = canvas?.height ?? 0;
  const out: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  let complete = true;

  const addBox = (m: Matrix, b: Box, inflate: number) => {
    const xs = [b.x0 - inflate, b.x1 + inflate];
    const ys = [b.y0 - inflate, b.y1 + inflate];
    for (const x of xs)
      for (const y of ys) {
        const tx = m[0] * x + m[2] * y + m[4];
        const ty = m[1] * x + m[3] * y + m[5];
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
          complete = false;
          continue;
        }
        if (tx < out.x0) out.x0 = tx;
        if (tx > out.x1) out.x1 = tx;
        if (ty < out.y0) out.y0 = ty;
        if (ty > out.y1) out.y1 = ty;
      }
  };

  const stack: Frame[] = [];
  let text: TextState | null = null;

  const flushChunk = () => {
    if (!text || text.pieces.length === 0) return;
    const right = Math.max(...text.pieces.map((p) => p.x1));
    const w = right - text.chunkX;
    const shift =
      text.chunkAnchor === 'middle'
        ? -w / 2
        : text.chunkAnchor === 'end'
          ? -w
          : 0;
    for (const p of text.pieces) {
      const [up, down] = verticalEm(p.baseline);
      addBox(
        text.m,
        {
          x0: p.x0 + shift,
          x1: p.x1 + shift,
          y0: p.y - up * p.fontSize,
          y1: p.y + down * p.fontSize,
        },
        0
      );
    }
    text.pieces = [];
  };

  return {
    chars(raw) {
      const parent = stack[stack.length - 1];
      if (!text || !parent || parent.skip) return;
      const s = decode(raw);
      if (s.trim() === '') return;
      const fs = parent.fontSize;
      let w = measureText(s, fs, { bold: parent.bold }) * TEXT_WIDTH_SAFETY;
      if (parent.mono) w = Math.max(w, s.length * fs * 0.62);
      text.pieces.push({
        x0: text.curX,
        x1: text.curX + w,
        y: text.curY,
        fontSize: fs,
        baseline: parent.baseline,
      });
      text.curX += w;
    },

    close(rawName) {
      const name = rawName.toLowerCase();
      // Pop to the matching open tag.
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k]!.tag === name) {
          stack.length = k;
          break;
        }
      }
      if (name === 'text' && text) {
        flushChunk();
        text = null;
      }
    },

    open(rawName, attrs, selfClose) {
      const name = rawName.toLowerCase();
      const parent = stack[stack.length - 1];
      // ---- open tag ----
      const isRoot = stack.length === 0;
      const base: Frame = parent ?? {
        tag: '',
        m: IDENTITY,
        fontSize: DEFAULT_FONT_SIZE,
        anchor: 'start',
        baseline: '',
        bold: false,
        mono: false,
        strokeW: 1,
        stroke: null,
        skip: false,
      };
      const skip = base.skip || NON_RENDERING.has(name);
      let m = base.m;
      if (!skip) {
        if (/(?:^|[;\s"])transform\s*:/i.test(attrs.attr('style') ?? '')) {
          complete = false;
        }
        const tr = attrs.attr('transform');
        if (tr !== null && !isRoot) {
          const local = parseTransform(tr);
          if (local === null) complete = false;
          else m = multiply(m, local);
        }
      }
      const fsRaw = prop(attrs, 'font-size');
      let fontSize = base.fontSize;
      if (fsRaw !== null) {
        const v = lengthOf(fsRaw, base.fontSize, base.fontSize);
        fontSize = v !== null && v > 0 ? v : base.fontSize * 2;
      }
      const weight = prop(attrs, 'font-weight');
      const family = prop(attrs, 'font-family');
      const sw = lengthOf(prop(attrs, 'stroke-width'), 1, fontSize);
      const frame: Frame = {
        tag: name,
        m,
        fontSize,
        anchor: prop(attrs, 'text-anchor') ?? base.anchor,
        baseline:
          prop(attrs, 'dominant-baseline') ??
          prop(attrs, 'alignment-baseline') ??
          base.baseline,
        bold: weight !== null ? /bold|bolder|[6-9]00/.test(weight) : base.bold,
        mono: family !== null ? /mono|courier/i.test(family) : base.mono,
        strokeW: sw !== null && sw >= 0 ? sw : base.strokeW,
        stroke: prop(attrs, 'stroke') ?? base.stroke,
        skip,
      };

      if (
        trustNoPaint &&
        !skip &&
        !isRoot &&
        SHAPES.has(name) &&
        paintsNothing(attrs, frame)
      ) {
        // A hit area or a clipped overlay with no paint (venn's region
        // overlays, legend hit rects) draws nothing, so it bounds nothing.
      } else if (!skip && !isRoot) {
        const num = (k: string, basis: number) =>
          lengthOf(attrs.attr(k), basis, fontSize);
        const inflate =
          frame.strokeW / 2 + (attrs.marker() ? MARKER_ALLOWANCE : 0);
        switch (name) {
          case 'rect':
          case 'image':
          case 'foreignobject':
          case 'svg': {
            const cls = attrs.attr('class') ?? '';
            if (name === 'rect' && /\bdgmo-canvas-bg\b/.test(cls)) break;
            const x = num('x', cw) ?? 0;
            const y = num('y', ch) ?? 0;
            const w = num('width', cw);
            const h = num('height', ch);
            if (w === null || h === null) {
              if (name !== 'rect') complete = false;
              break;
            }
            addBox(m, { x0: x, y0: y, x1: x + w, y1: y + h }, inflate);
            // A nested viewport's children are drawn inside it.
            if (name === 'svg') frame.skip = true;
            break;
          }
          case 'circle':
          case 'ellipse': {
            const cx = num('cx', cw) ?? 0;
            const cy = num('cy', ch) ?? 0;
            const rx = name === 'circle' ? num('r', cw) : num('rx', cw);
            const ry = name === 'circle' ? rx : num('ry', ch);
            if (rx === null || ry === null) break;
            addBox(
              m,
              { x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry },
              inflate
            );
            break;
          }
          case 'line': {
            const x1 = num('x1', cw) ?? 0;
            const y1 = num('y1', ch) ?? 0;
            const x2 = num('x2', cw) ?? 0;
            const y2 = num('y2', ch) ?? 0;
            addBox(
              m,
              {
                x0: Math.min(x1, x2),
                y0: Math.min(y1, y2),
                x1: Math.max(x1, x2),
                y1: Math.max(y1, y2),
              },
              inflate
            );
            break;
          }
          case 'polygon':
          case 'polyline': {
            const p = nums(attrs.attr('points') ?? '');
            if (p.length < 2) break;
            const b: Box = {
              x0: Infinity,
              y0: Infinity,
              x1: -Infinity,
              y1: -Infinity,
            };
            for (let k = 0; k + 1 < p.length; k += 2) {
              b.x0 = Math.min(b.x0, p[k]!);
              b.x1 = Math.max(b.x1, p[k]!);
              b.y0 = Math.min(b.y0, p[k + 1]!);
              b.y1 = Math.max(b.y1, p[k + 1]!);
            }
            addBox(m, b, inflate);
            break;
          }
          case 'path': {
            const d = attrs.attr('d');
            if (!d || d.trim() === '' || d.trim().toLowerCase() === 'none')
              break;
            const b = pathBox(d);
            if (b === null) complete = false;
            else addBox(m, b, inflate);
            break;
          }
          case 'use':
            complete = false;
            break;
          case 'text': {
            flushChunk();
            const x = firstLength(attrs.attr('x'), cw, fontSize) ?? 0;
            const y = firstLength(attrs.attr('y'), ch, fontSize) ?? 0;
            const dx = firstLength(attrs.attr('dx'), cw, fontSize) ?? 0;
            const dy = firstLength(attrs.attr('dy'), ch, fontSize) ?? 0;
            text = {
              m,
              curX: x + dx,
              curY: y + dy,
              chunkX: x + dx,
              chunkAnchor: frame.anchor,
              pieces: [],
            };
            break;
          }
          case 'tspan': {
            if (!text) break;
            const x = firstLength(attrs.attr('x'), cw, fontSize);
            const y = firstLength(attrs.attr('y'), ch, fontSize);
            const dx = firstLength(attrs.attr('dx'), cw, fontSize) ?? 0;
            const dy = firstLength(attrs.attr('dy'), ch, fontSize) ?? 0;
            if (x !== null || y !== null) {
              // An absolute position starts a new text chunk.
              flushChunk();
              if (x !== null) text.curX = x;
              if (y !== null) text.curY = y;
              text.curX += dx;
              text.curY += dy;
              text.chunkX = text.curX;
              text.chunkAnchor = frame.anchor;
            } else {
              text.curX += dx;
              text.curY += dy;
            }
            break;
          }
          case 'textpath': {
            if (!text) break;
            // The glyphs ride the referenced path: measure that path, grown by
            // a line of text, and keep the words out of the x/y bookkeeping.
            const href = (
              attrs.attr('href') ??
              attrs.attr('xlink:href') ??
              ''
            ).replace(/^#/, '');
            const d = pathsById.get(href);
            const b = d ? pathBox(d) : null;
            if (b === null) complete = false;
            else addBox(text.m, b, fontSize * 1.3);
            frame.skip = true;
            break;
          }
          default:
            break;
        }
      }

      if (!selfClose) stack.push(frame);
      else if (name === 'text') {
        flushChunk();
        text = null;
      }
    },

    result() {
      const box = out.x0 <= out.x1 && out.y0 <= out.y1 ? out : null;
      return { box, complete };
    },
  };
}

/**
 * Measure what an SVG draws, in root user space, composing every transform.
 * `complete` is false when something drawn could not be placed.
 */
export function measureSvgContent(svg: string): ContentMeasurement {
  // Paths a <textPath> may reference, wherever they are defined.
  const pathsById = new Map<string, string>();
  for (const m of svg.matchAll(/<path\b([^>]*)>/g)) {
    const attrs = textAttrs(m[1]!);
    const id = attrs.attr('id');
    const d = attrs.attr('d');
    if (id && d) pathsById.set(id, d);
  }
  // A stylesheet could repaint a shape its attributes say is invisible, so
  // the invisible-shape skip is only trusted when none can.
  const walk = contentWalk(
    readViewBox(svg),
    pathsById,
    !cssCanSetPaint(svg),
    decodeText
  );

  const tagRe =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<(\/?)([A-Za-z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;

  for (const t of svg.matchAll(tagRe)) {
    const [, close, rawName, attrs = '', selfClose, chars] = t;
    if (chars !== undefined) walk.chars(chars);
    else if (rawName === undefined)
      continue; // comment, CDATA, declaration
    else if (close) walk.close(rawName);
    else walk.open(rawName, textAttrs(attrs), !!selfClose);
  }
  return walk.result();
}

/** A live text run as its serialized, then decoded, form reads. */
function decodeLiveText(raw: string): string {
  return decodeText(raw.replace(/[&<>\u00a0]/g, (c) => TEXT_ESCAPES[c]!));
}

/**
 * Measure what a live SVG element draws, as `measureSvgContent` would measure
 * its `outerHTML` with every element in `hidden` (and all inside it) taken
 * out — without serializing it (#3525). The frame measures the drawing this
 * way twice per render, where each time used to serialize and re-scan the
 * whole SVG.
 */
export function measureSvgNode(
  root: Element,
  hidden: ReadonlySet<Element> = new Set()
): ContentMeasurement {
  // Every element drawn or defined, in document order.
  const shown: Element[] = [];
  const pending: Element[] = [root];
  while (pending.length > 0) {
    const el = pending.pop()!;
    shown.push(el);
    for (let c = el.lastElementChild; c; c = c.previousElementSibling)
      if (!hidden.has(c)) pending.push(c);
  }

  const pathsById = new Map<string, string>();
  const sheets: string[] = [];
  let viewBox: string | null = null;
  for (const el of shown) {
    if (el.localName === 'path') {
      const id = el.getAttribute('id');
      const d = el.getAttribute('d');
      if (id && d) pathsById.set(id, d);
    } else if (el.localName === 'style') {
      sheets.push(
        (el.textContent ?? '').replace(/[&<>\u00a0]/g, (c) => TEXT_ESCAPES[c]!)
      );
    } else if (viewBox === null && el.localName === 'svg') {
      viewBox = el.getAttribute('viewBox');
    }
  }
  const walk = contentWalk(
    viewBox === null ? null : readViewBox(`<svg viewBox="${viewBox}">`),
    pathsById,
    !stylesCanSetPaint(sheets),
    decodeLiveText
  );

  const visit = (el: Element) => {
    walk.open(el.localName, liveAttrs(el), false);
    for (const c of Array.from(el.childNodes)) {
      if (c.nodeType === 1) {
        if (!hidden.has(c as Element)) visit(c as Element);
      } else if (c.nodeType === 3) walk.chars((c as Text).data);
    }
    walk.close(el.localName);
  };
  visit(root);
  return walk.result();
}

export interface FitSvgToContentOptions {
  /** The width the caller asked the renderer for, if any. */
  width?: number;
  /** The height the caller asked the renderer for, if any. */
  height?: number;
}

function fmt(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

function setRootAttr(root: string, name: string, value: string): string {
  const re = new RegExp(`(\\s${name}=)"[^"]*"`);
  return re.test(root)
    ? root.replace(re, `$1"${value}"`)
    : root.replace(/^<svg\b/, `<svg ${name}="${value}"`);
}

/**
 * Shrink an exported SVG's frame to what it draws plus EXPORT_FIT_PAD, under
 * the trust rule at the top of this file. Returns the input unchanged when
 * the measurement is incomplete or the trim would be too small to matter.
 *
 * A caller that asked for a size gets it: when the renderer drew onto the
 * requested canvas, the fitted frame is scaled back up to that width (and/or
 * height, whichever binds first) — fit first, then the requested scale. A
 * caller that asked for BOTH, on a renderer that drew onto exactly that
 * canvas, gets the canvas back untouched: the exact size it named.
 */
export function fitSvgToContent(
  svg: string,
  opts: FitSvgToContentOptions = {}
): string {
  const fitted = fitFrame(svg, opts);
  // Only the root tag and the canvas rect's geometry change, so the tree the
  // renderer serialized still answers the hover pass (#3525).
  carryLiveSvg(svg, fitted);
  return fitted;
}

function fitFrame(svg: string, opts: FitSvgToContentOptions): string {
  const rootMatch = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(svg);
  if (!rootMatch) return svg;
  const root = rootMatch[0];
  // A camera-framed export (sketch) declares its own extent; leave it alone.
  if (/\sdata-export-(?:width|height)=/.test(root)) return svg;
  const canvas = readViewBox(svg);
  if (!canvas) return svg;

  const rootW = Number(attrOf(root.slice(4), 'width'));
  const rootH = Number(attrOf(root.slice(4), 'height'));
  // Both sides asked for, and the renderer drew onto exactly that canvas: the
  // caller named the frame, so it is kept (#1833). Trimming to the content
  // and scaling back up would honour only whichever side binds first.
  if (
    opts.width &&
    opts.width > 0 &&
    opts.height &&
    opts.height > 0 &&
    Math.abs(rootW - opts.width) <= 1 &&
    Math.abs(rootH - opts.height) <= 1
  )
    return svg;

  const { box, complete } = measureSvgContent(svg);
  if (!complete || !box) return svg;

  // Box plus pad, snapped outward to whole px, never past the canvas.
  const cx0 = canvas.x;
  const cy0 = canvas.y;
  const cx1 = canvas.x + canvas.width;
  const cy1 = canvas.y + canvas.height;
  let x0 = Math.max(cx0, Math.floor(box.x0 - EXPORT_FIT_PAD));
  let x1 = Math.min(cx1, Math.ceil(box.x1 + EXPORT_FIT_PAD));
  let y0 = Math.max(cy0, Math.floor(box.y0 - EXPORT_FIT_PAD));
  let y1 = Math.min(cy1, Math.ceil(box.y1 + EXPORT_FIT_PAD));
  if (x1 <= x0 || y1 <= y0) return svg;

  const minW = Math.min(canvas.width, MIN_CANVAS_WIDTH);
  if (x1 - x0 < minW) {
    const grow = minW - (x1 - x0);
    x0 = Math.max(cx0, x0 - Math.floor(grow / 2));
    x1 = x0 + minW;
    if (x1 > cx1) {
      x1 = cx1;
      x0 = cx1 - minW;
    }
  }
  const trimX = canvas.width - (x1 - x0) >= EXPORT_FIT_MIN_TRIM;
  const trimY = canvas.height - (y1 - y0) >= EXPORT_FIT_MIN_TRIM;
  if (!trimX && !trimY) return svg;
  if (!trimX) {
    x0 = cx0;
    x1 = cx1;
  }
  if (!trimY) {
    y0 = cy0;
    y1 = cy1;
  }
  const w = x1 - x0;
  const h = y1 - y0;

  // Root size follows the frame, at the renderer's own px-per-unit ratio.
  const sx = rootW > 0 ? rootW / canvas.width : 1;
  const sy = rootH > 0 ? rootH / canvas.height : 1;
  let outW = w * sx;
  let outH = h * sy;
  const scales: number[] = [];
  if (opts.width && opts.width > 0 && Math.abs(rootW - opts.width) <= 1)
    scales.push(opts.width / w);
  if (opts.height && opts.height > 0 && Math.abs(rootH - opts.height) <= 1)
    scales.push(opts.height / h);
  if (scales.length > 0) {
    const s = Math.min(...scales);
    outW = w * s;
    outH = h * s;
  }

  let newRoot = setRootAttr(root, 'viewBox', `${x0} ${y0} ${w} ${h}`);
  if (rootW > 0) newRoot = setRootAttr(newRoot, 'width', fmt(outW));
  if (rootH > 0) newRoot = setRootAttr(newRoot, 'height', fmt(outH));
  // The pad-to-panel height marker is in the old frame; the fit replaced it.
  if (trimY) newRoot = newRoot.replace(/\sdata-content-height="[^"]*"/, '');

  const body = svg
    .slice(rootMatch.index + root.length)
    .replace(/<rect\b[^>]*\bclass="[^"]*\bdgmo-canvas-bg\b[^"]*"[^>]*>/g, (r) =>
      r
        .replace(/(\sx=)"[^"]*"/, `$1"${x0}"`)
        .replace(/(\sy=)"[^"]*"/, `$1"${y0}"`)
        .replace(/(\swidth=)"[^"]*"/, `$1"${w}"`)
        .replace(/(\sheight=)"[^"]*"/, `$1"${h}"`)
    );
  return svg.slice(0, rootMatch.index) + newRoot + body;
}
