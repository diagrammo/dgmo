// ============================================================
// Whiteboard diagram — connector geometry (spec §39)
// ============================================================
//
// Containment IS the binding: an arrow or line end whose stored point lies
// inside a shape is attached to it, and is drawn clipped at that shape's
// border. Nothing in the source records the attachment — it is read off the
// geometry every time, so moving a shape (and the ends inside it) keeps it.
//
// Pure functions, no DOM: the renderer uses them to draw, and the app canvas
// uses them both to draw and to learn which ends move with a shape.
//
// Every outline is the one the renderer draws, decomposed into convex pieces
// (axis-aligned rectangles and ellipses) whose UNION is the shape. The first
// point where a segment enters a union of convex pieces is the earliest entry
// into any one of them, so the clip is exact for every kind:
// The database, queue and document outlines come from `shapes/geometry.ts`,
// shared with the c4 and flowchart renderers that draw the same symbols.
//   rectangle — two rectangles plus four corner circles (the rounded corners)
//   ellipse   — the ellipse
//   database  — the body rectangle plus the top and bottom cap ellipses
//   queue     — the body rectangle plus the left and right cap ellipses
//   document  — the body rectangle down to the wave's highest point, plus one
//               vertical-sided strip per sampled step of the wavy bottom
//   note      — a sticky note's card: a rectangle with its top-right corner
//               cut on the diagonal (the fold), one convex polygon
//
// A sticky note is attachable exactly like a shape: "shape" below means any
// boxed element a connector end can sit in.

import { CYLINDER_RY, DOCUMENT_WAVE, QUEUE_CAP } from '../shape-caps';
import {
  DOCUMENT_WAVE_STEPS,
  cylinderPieces,
  documentPath,
  documentPieces,
  documentWavePoints,
  ellipsePiece,
  queuePieces,
  rectPiece,
  type ShapePiece,
} from '../shapes/geometry';
import type {
  WhiteboardArrow,
  WhiteboardElement,
  WhiteboardLabelPosition,
  WhiteboardLine,
  WhiteboardNote,
  WhiteboardShape,
} from './types';

/** Corner radius of a whiteboard rectangle, before clamping to its size. */
export const RECT_RADIUS = 6;
/** Leg of a sticky note's folded top-right corner, before clamping, px. */
const NOTE_FOLD = 18;

/**
 * Leg of a sticky note's folded corner: its top-right corner is cut on the
 * diagonal this far along each edge. Shared by the renderer, the connector
 * clip and the app canvas.
 */
export function whiteboardNoteFold(width: number, height: number): number {
  return Math.max(0, Math.min(NOTE_FOLD, width / 3, height / 3));
}

/** An element a connector end can attach to: a shape or a sticky note. */
export type WhiteboardAttachable = WhiteboardShape | WhiteboardNote;

function isAttachable(el: WhiteboardElement): el is WhiteboardAttachable {
  return el.kind === 'shape' || el.kind === 'note';
}

/** Containment and collapse tolerance, px. */
const EPS = 1e-6;

export interface WhiteboardPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * A drawn connector, `x1 y1` the tail and `x2 y2` the head end. A bent
 * connector also carries `cx cy`, the control point of the quadratic curve
 * it is drawn along; a straight one has none.
 */
export interface WhiteboardSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly cx?: number;
  readonly cy?: number;
}

/** Element indices of the shapes each end is attached to; -1 for a free end. */
export interface WhiteboardConnectorAttachments {
  readonly from: number;
  readonly to: number;
}

type Piece = ShapePiece;
const rect = rectPiece;
const ellipse = ellipsePiece;

/** A rounded rectangle as a union of convex pieces. */
function roundedRect(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): Piece[] {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (r === 0) return rect(x, y, x + w, y + h);
  return [
    ...rect(x + r, y, x + w - r, y + h),
    ...rect(x, y + r, x + w, y + h - r),
    ...ellipse(x + r, y + r, r, r),
    ...ellipse(x + w - r, y + r, r, r),
    ...ellipse(x + r, y + h - r, r, r),
    ...ellipse(x + w - r, y + h - r, r, r),
  ];
}

/** Depth of a document's wavy bottom: `DOCUMENT_WAVE`, at most a quarter of `h`. */
export function whiteboardDocumentWave(h: number): number {
  return Math.max(0, Math.min(DOCUMENT_WAVE, h / 4));
}

/**
 * Points along a document's wavy bottom, right to left: the cubic the renderer
 * draws (`whiteboardDocumentPath`), sampled in `steps` steps.
 */
export function whiteboardDocumentWavePoints(
  x: number,
  y: number,
  w: number,
  h: number,
  steps = DOCUMENT_WAVE_STEPS
): WhiteboardPoint[] {
  return documentWavePoints(x, y, w, h, whiteboardDocumentWave(h), steps);
}

/**
 * A document's outline as an SVG path: a page whose bottom edge is one wave —
 * the flowchart document symbol, from the same `documentPath`.
 */
export function whiteboardDocumentPath(
  x: number,
  y: number,
  w: number,
  h: number
): string {
  return documentPath(x, y, w, h, whiteboardDocumentWave(h));
}

/**
 * A whiteboard queue as SVG: `body` is the pipe with only the far cap's outer
 * half on the LEFT, and `cap` is the near end, a whole ellipse on the RIGHT.
 * Draw `body` then `cap`.
 *
 * 🔴 This is the whiteboard's own orientation, NOT C4's `drawQueueCard`, whose
 * whole ellipse is on the left. `whiteboardLabelShift` and
 * `whiteboardLabelWidth` assume this one, and the app's canvas and the static
 * renderer both draw from here, so the two cannot disagree again (#2149).
 */
export function whiteboardQueuePath(
  x: number,
  y: number,
  w: number,
  h: number
): { body: string; cap: { cx: number; cy: number; rx: number; ry: number } } {
  const rx = QUEUE_CAP;
  return {
    body: `M${x + w - rx} ${y}H${x + rx}A${rx} ${h / 2} 0 0 0 ${x + rx} ${y + h}H${x + w - rx}`,
    cap: { cx: x + w - rx, cy: y + h / 2, rx, ry: h / 2 },
  };
}

/** The element's drawn outline as a union of convex pieces. */
function piecesOf(s: WhiteboardAttachable): Piece[] {
  const { x, y, width: w, height: h } = s;
  if (s.kind === 'note') {
    const f = whiteboardNoteFold(w, h);
    if (f === 0) return rect(x, y, x + w, y + h);
    const pts = [
      { x, y },
      { x: x + w - f, y },
      { x: x + w, y: y + f },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    return [{ kind: 'poly', pts }];
  }
  const cx = x + w / 2;
  const cy = y + h / 2;
  switch (s.shape) {
    case 'rectangle':
      return roundedRect(x, y, w, h, RECT_RADIUS);
    case 'ellipse':
      return ellipse(cx, cy, w / 2, h / 2);
    case 'database':
      return cylinderPieces(x, y, w, h, CYLINDER_RY);
    case 'queue':
      return queuePieces(x, y, w, h, QUEUE_CAP);
    case 'document':
      return documentPieces(x, y, w, h, whiteboardDocumentWave(h));
  }
}

/**
 * Each edge of a clockwise convex polygon as `[nx, ny, c]`: a point is inside
 * that edge's half-plane when `nx·x + ny·y <= c`.
 */
function halfPlanes(
  pts: readonly WhiteboardPoint[]
): [number, number, number][] {
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    // Outward normal of a clockwise (y-down) edge a → b.
    const nx = b.y - a.y;
    const ny = -(b.x - a.x);
    const len = Math.hypot(nx, ny) || 1;
    return [nx / len, ny / len, (nx * a.x + ny * a.y) / len];
  });
}

function pieceContains(p: Piece, px: number, py: number): boolean {
  if (p.kind === 'poly') {
    return halfPlanes(p.pts).every(
      ([nx, ny, c]) => nx * px + ny * py <= c + EPS
    );
  }
  if (p.kind === 'rect') {
    return (
      px >= p.x0 - EPS &&
      px <= p.x1 + EPS &&
      py >= p.y0 - EPS &&
      py <= p.y1 + EPS
    );
  }
  const nx = (px - p.cx) / p.rx;
  const ny = (py - p.cy) / p.ry;
  return nx * nx + ny * ny <= 1 + EPS;
}

/** Whether `point` lies inside (or on) the shape's or note's drawn outline. */
export function whiteboardShapeContains(
  shape: WhiteboardAttachable,
  point: WhiteboardPoint
): boolean {
  return piecesOf(shape).some((p) => pieceContains(p, point.x, point.y));
}

/**
 * Where a shape's label sits: as written, else automatic — top when the
 * shape is a rectangle enclosing another shape, sticky note or image (every
 * edge on or inside it, and not the same box), middle otherwise (#1601).
 * Read off the geometry every time, like attachment, so dragging a child out
 * of a container brings its label back to the middle.
 */
export function whiteboardLabelPosition(
  shape: WhiteboardShape,
  elements: readonly WhiteboardElement[]
): WhiteboardLabelPosition {
  if (shape.labelPosition) return shape.labelPosition;
  return shape.shape === 'rectangle' && whiteboardEnclosesAny(shape, elements)
    ? 'top'
    : 'middle';
}

/** Whether `outer` encloses any shape, sticky note or image in `elements`. */
export function whiteboardEnclosesAny(
  outer: WhiteboardShape,
  elements: readonly WhiteboardElement[]
): boolean {
  const x1 = outer.x + outer.width;
  const y1 = outer.y + outer.height;
  return elements.some(
    (el) =>
      el !== outer &&
      (el.kind === 'shape' || el.kind === 'note' || el.kind === 'image') &&
      el.x >= outer.x &&
      el.y >= outer.y &&
      el.x + el.width <= x1 &&
      el.y + el.height <= y1 &&
      !(
        el.x === outer.x &&
        el.y === outer.y &&
        el.width === outer.width &&
        el.height === outer.height
      )
  );
}

/**
 * Index in `elements` of the topmost shape or sticky note containing `point`
 * — the one latest in the file — or -1 when the point is on none.
 */
export function whiteboardShapeAt(
  point: WhiteboardPoint,
  elements: readonly WhiteboardElement[]
): number {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]!;
    if (isAttachable(el) && whiteboardShapeContains(el, point)) return i;
  }
  return -1;
}

/**
 * Index of the element a connector end at `point` attaches to: the topmost
 * shape containing it, or — only when no shape does — the topmost sticky note.
 * A note laid over a shape must not take the shape's connectors (#1926).
 * -1 when the point is on neither.
 */
export function whiteboardAttachTargetAt(
  point: WhiteboardPoint,
  elements: readonly WhiteboardElement[]
): number {
  let note = -1;
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]!;
    if (!isAttachable(el) || !whiteboardShapeContains(el, point)) continue;
    if (el.kind !== 'note') return i;
    if (note < 0) note = i;
  }
  return note;
}

/**
 * Which shape each end of `connector` is attached to. An end attaches to the
 * element `whiteboardAttachTargetAt` names — unless the other end lies inside
 * that same element, in which case the end stays free.
 */
export function whiteboardConnectorAttachments(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[]
): WhiteboardConnectorAttachments {
  const memo = boardMemo(elements).attachments;
  const hit = memo.get(connector);
  if (hit) return hit;
  const at = attachmentsOf(connector, elements);
  // Only a connector in the board is memoised: a copy (the canvas mid-drag)
  // is not keyed by anything the next call will hold.
  if (elements.includes(connector)) memo.set(connector, at);
  return at;
}

/**
 * Work derived from one elements array, kept while the array lives (#2024).
 * Every arrow asked "which shapes am I on" and "who shares my two shapes"
 * of the whole board, per call, so drawing a board cost about n³. Elements
 * arrays are never mutated after parsing — every edit builds a new one —
 * so the array's identity is the cache key.
 */
interface BoardMemo {
  attachments: Map<WhiteboardElement, WhiteboardConnectorAttachments>;
  /** Straight connectors by their attached pair `lo,hi`, in element order. */
  fanGroups: Map<string, (WhiteboardArrow | WhiteboardLine)[]> | null;
}

const BOARD_MEMO = new WeakMap<readonly WhiteboardElement[], BoardMemo>();

function boardMemo(elements: readonly WhiteboardElement[]): BoardMemo {
  let m = BOARD_MEMO.get(elements);
  if (!m) {
    m = { attachments: new Map(), fanGroups: null };
    BOARD_MEMO.set(elements, m);
  }
  return m;
}

function fanGroups(
  elements: readonly WhiteboardElement[]
): Map<string, (WhiteboardArrow | WhiteboardLine)[]> {
  const m = boardMemo(elements);
  if (m.fanGroups) return m.fanGroups;
  const groups = new Map<string, (WhiteboardArrow | WhiteboardLine)[]>();
  for (const el of elements) {
    if ((el.kind !== 'arrow' && el.kind !== 'line') || el.bend !== 0) continue;
    const at = whiteboardConnectorAttachments(el, elements);
    const key = `${Math.min(at.from, at.to)},${Math.max(at.from, at.to)}`;
    const g = groups.get(key);
    if (g) g.push(el);
    else groups.set(key, [el]);
  }
  m.fanGroups = groups;
  return groups;
}

function attachmentsOf(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[]
): WhiteboardConnectorAttachments {
  const a = { x: connector.x1, y: connector.y1 };
  const b = { x: connector.x2, y: connector.y2 };
  const attach = (end: WhiteboardPoint, other: WhiteboardPoint): number => {
    const i = whiteboardAttachTargetAt(end, elements);
    if (i < 0) return -1;
    return whiteboardShapeContains(elements[i] as WhiteboardAttachable, other)
      ? -1
      : i;
  };
  return { from: attach(a, b), to: attach(b, a) };
}

/**
 * Px between neighbouring strokes, at their middles, when straight connectors
 * joining the same two shapes are fanned apart. Boxes-and-lines uses 22
 * (PARALLEL_SPACING); a whiteboard stroke carries a label beside it, so wider.
 */
export const WHITEBOARD_FAN_SPACING = 28;

/**
 * The bend a connector is DRAWN with. A `bend:` the author set is kept. A
 * straight connector that shares its two attached shapes with other straight
 * ones (either direction) would draw on top of them, so the group is fanned:
 * spread `WHITEBOARD_FAN_SPACING` apart at the middle, symmetric about the
 * chord, in element order. An odd group keeps its middle one straight. The
 * file is untouched — this is drawing only.
 */
export function whiteboardDrawnBend(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[]
): number {
  if (connector.bend !== 0) return connector.bend;
  const { from, to } = whiteboardConnectorAttachments(connector, elements);
  if (from < 0 || to < 0 || from === to) return 0;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const group = fanGroups(elements).get(`${lo},${hi}`) ?? [];
  if (group.length < 2) return 0;
  let k = group.indexOf(connector);
  if (k < 0) {
    // A copy (the canvas mid-drag): the first one equal to it.
    k = group.findIndex(
      (g) =>
        g.kind === connector.kind &&
        g.x1 === connector.x1 &&
        g.y1 === connector.y1 &&
        g.x2 === connector.x2 &&
        g.y2 === connector.y2
    );
    if (k < 0) return 0;
  }
  const offset = (k - (group.length - 1) / 2) * WHITEBOARD_FAN_SPACING;
  // Offsets are measured on the lo → hi side; a connector running hi → lo has
  // its right-hand normal flipped, so its bend flips too.
  return Math.round(from === lo ? offset : -offset);
}

/**
 * Parameter interval [tIn, tOut] where `a + t·(b − a)` is inside `p`, or null.
 */
function interval(
  p: Piece,
  ax: number,
  ay: number,
  dx: number,
  dy: number
): [number, number] | null {
  if (p.kind === 'poly') {
    // Cyrus–Beck: clip the line against each edge's half-plane.
    let lo = -Infinity;
    let hi = Infinity;
    for (const [nx, ny, c] of halfPlanes(p.pts)) {
      const num = c - (nx * ax + ny * ay);
      const den = nx * dx + ny * dy;
      if (Math.abs(den) < EPS) {
        if (num < -EPS) return null;
        continue;
      }
      const t = num / den;
      if (den > 0) hi = Math.min(hi, t);
      else lo = Math.max(lo, t);
    }
    return lo <= hi ? [lo, hi] : null;
  }
  if (p.kind === 'rect') {
    let lo = -Infinity;
    let hi = Infinity;
    for (const [o, d, min, max] of [
      [ax, dx, p.x0, p.x1],
      [ay, dy, p.y0, p.y1],
    ] as const) {
      if (Math.abs(d) < EPS) {
        if (o < min - EPS || o > max + EPS) return null;
        continue;
      }
      const t0 = (min - o) / d;
      const t1 = (max - o) / d;
      lo = Math.max(lo, Math.min(t0, t1));
      hi = Math.min(hi, Math.max(t0, t1));
    }
    return lo <= hi ? [lo, hi] : null;
  }
  // Scale to the unit circle: |o + t·d|² = 1.
  const ox = (ax - p.cx) / p.rx;
  const oy = (ay - p.cy) / p.ry;
  const ux = dx / p.rx;
  const uy = dy / p.ry;
  const qa = ux * ux + uy * uy;
  const qb = 2 * (ox * ux + oy * uy);
  const qc = ox * ox + oy * oy - 1;
  const disc = qb * qb - 4 * qa * qc;
  if (qa === 0 || disc < 0) return null;
  const s = Math.sqrt(disc);
  return [(-qb - s) / (2 * qa), (-qb + s) / (2 * qa)];
}

/**
 * The first `t` in [0, 1] at which the segment `a → b` enters `shape`.
 * `a` is outside the shape and `b` inside it, so an entry always exists.
 */
function entryParam(
  shape: WhiteboardAttachable,
  a: WhiteboardPoint,
  b: WhiteboardPoint
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let best = 1;
  for (const p of piecesOf(shape)) {
    const iv = interval(p, a.x, a.y, dx, dy);
    if (!iv || iv[1] < 0 || iv[0] > 1) continue;
    best = Math.min(best, Math.max(0, iv[0]));
  }
  return best;
}

/**
 * The segment a connector is DRAWN along: each attached end aimed at its
 * shape's centre — wherever inside the shape the stored point sits — then
 * pulled back to where the segment first crosses that shape's outline, so an
 * arrowhead sits on the border and a plain line meets the edge. Falls back to
 * the stored segment when it has no length, or when clipping both ends would
 * leave nothing (the ends' shapes overlap along it).
 */
export function clipWhiteboardConnector(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[]
): WhiteboardSegment {
  const { x1, y1, x2, y2 } = connector;
  const stored = { x1, y1, x2, y2 };
  if (Math.hypot(x2 - x1, y2 - y1) < EPS) return stored;
  const { from, to } = whiteboardConnectorAttachments(connector, elements);
  const bend = whiteboardDrawnBend(connector, elements);
  if (bend !== 0) return clipCurve({ ...connector, bend }, elements, from, to);
  if (from < 0 && to < 0) return stored;
  const { a, b } = aimedEnds(connector, elements, from, to);
  if (Math.hypot(b.x - a.x, b.y - a.y) < EPS) return stored;
  // Each end measured from the OTHER stored point, so a border point comes
  // out exact rather than as 1 − t.
  const uEnd =
    to < 0 ? 1 : entryParam(elements[to] as WhiteboardAttachable, a, b);
  const uStart =
    from < 0 ? 1 : entryParam(elements[from] as WhiteboardAttachable, b, a);
  if (uEnd + uStart - 1 < EPS) return stored;
  return {
    x1: b.x + (a.x - b.x) * uStart,
    y1: b.y + (a.y - b.y) * uStart,
    x2: a.x + (b.x - a.x) * uEnd,
    y2: a.y + (b.y - a.y) * uEnd,
  };
}

/** Each end aimed at its attached shape's centre; a free end stays put. */
function aimedEnds(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[],
  from: number,
  to: number
): { a: WhiteboardPoint; b: WhiteboardPoint } {
  const centre = (i: number, x: number, y: number): WhiteboardPoint => {
    if (i < 0) return { x, y };
    const s = elements[i] as WhiteboardAttachable;
    return { x: s.x + s.width / 2, y: s.y + s.height / 2 };
  };
  return {
    a: centre(from, connector.x1, connector.y1),
    b: centre(to, connector.x2, connector.y2),
  };
}

/**
 * The frame a bend is measured in: the aimed chord's ends, its midpoint and
 * its unit normal to the RIGHT of travel on screen (y down), or null when the
 * chord has no length.
 */
function bendFrame(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[],
  // A caller holding a copy (clipCurve's `{ ...connector, bend }`) passes the
  // original's attachments: the copy is not in the board's memo (#2024).
  { from, to }: WhiteboardConnectorAttachments = whiteboardConnectorAttachments(
    connector,
    elements
  )
): {
  a: WhiteboardPoint;
  b: WhiteboardPoint;
  mid: WhiteboardPoint;
  nx: number;
  ny: number;
} | null {
  const { a, b } = aimedEnds(connector, elements, from, to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS) return null;
  return {
    a,
    b,
    mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    nx: -dy / len,
    ny: dx / len,
  };
}

/**
 * Where a connector's bend handle sits: on the curve, halfway along it —
 * its drawn bend (`whiteboardDrawnBend`) px off the middle of the aimed chord. A straight connector's handle
 * is the chord's midpoint.
 */
export function whiteboardBendHandle(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[]
): WhiteboardPoint {
  const f = bendFrame(connector, elements);
  if (!f) return { x: connector.x1, y: connector.y1 };
  const bend = whiteboardDrawnBend(connector, elements);
  return {
    x: f.mid.x + f.nx * bend,
    y: f.mid.y + f.ny * bend,
  };
}

/**
 * The `bend:` that puts the handle nearest `p` — its signed distance from the
 * aimed chord, rounded to a whole px. Callers snap small values to 0.
 */
export function whiteboardBendFor(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[],
  p: WhiteboardPoint
): number {
  const f = bendFrame(connector, elements);
  if (!f) return 0;
  return Math.round((p.x - f.mid.x) * f.nx + (p.y - f.mid.y) * f.ny);
}

/** Steps a curve is walked in to find where it leaves an end's shape. */
const CURVE_STEPS = 64;

/** A point on the quadratic `a → b` with control `c`. */
function quad(
  a: WhiteboardPoint,
  c: WhiteboardPoint,
  b: WhiteboardPoint,
  t: number
): WhiteboardPoint {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}

/**
 * A bent connector: one quadratic through the bend handle, each attached end
 * pulled back to where the curve crosses its shape's outline — the curve
 * analogue of the straight clip above. The drawn piece of a quadratic is
 * itself a quadratic, so the result is still one control point.
 */
function clipCurve(
  connector: WhiteboardArrow | WhiteboardLine,
  elements: readonly WhiteboardElement[],
  from: number,
  to: number
): WhiteboardSegment {
  const { x1, y1, x2, y2 } = connector;
  const f = bendFrame(connector, elements, { from, to });
  if (!f) return { x1, y1, x2, y2 };
  const { a, b } = f;
  const h = {
    x: f.mid.x + f.nx * connector.bend,
    y: f.mid.y + f.ny * connector.bend,
  };
  const c = { x: 2 * h.x - f.mid.x, y: 2 * h.y - f.mid.y };
  const inside = (i: number, t: number): boolean => {
    const p = quad(a, c, b, t);
    return whiteboardShapeContains(elements[i] as WhiteboardAttachable, p);
  };
  // The last t still inside shape `i`, walking from `start` towards `end`.
  const leave = (i: number, start: number, end: number): number => {
    let inT = start;
    for (let k = 1; k <= CURVE_STEPS; k++) {
      const t = start + ((end - start) * k) / CURVE_STEPS;
      if (!inside(i, t)) {
        let lo = inT;
        let hi = t;
        for (let n = 0; n < 24; n++) {
          const m = (lo + hi) / 2;
          if (inside(i, m)) lo = m;
          else hi = m;
        }
        return (lo + hi) / 2;
      }
      inT = t;
    }
    return end;
  };
  const t0 = from < 0 ? 0 : leave(from, 0, 1);
  const t1 = to < 0 ? 1 : leave(to, 1, 0);
  const [s0, s1] = t1 - t0 > EPS ? [t0, t1] : [0, 1];
  const p0 = quad(a, c, b, s0);
  const p1 = quad(a, c, b, s1);
  // Blossom of the sub-curve [s0, s1]: its control point.
  const w0 = (1 - s0) * (1 - s1);
  const w1 = (1 - s0) * s1 + s0 * (1 - s1);
  const w2 = s0 * s1;
  return {
    x1: p0.x,
    y1: p0.y,
    x2: p1.x,
    y2: p1.y,
    cx: w0 * a.x + w1 * c.x + w2 * b.x,
    cy: w0 * a.y + w1 * c.y + w2 * b.y,
  };
}

/**
 * The point a connector's label is centred on: halfway along what is drawn —
 * the segment's midpoint, or the curve's point at t = ½.
 */
export function whiteboardSegmentMidpoint(
  s: WhiteboardSegment
): WhiteboardPoint {
  if (s.cx === undefined || s.cy === undefined) {
    return { x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2 };
  }
  return {
    x: (s.x1 + 2 * s.cx + s.x2) / 4,
    y: (s.y1 + 2 * s.cy + s.y2) / 4,
  };
}

/** The point at `t` along a drawn segment — straight, or its quadratic. */
export function whiteboardSegmentPoint(
  s: WhiteboardSegment,
  t: number
): WhiteboardPoint {
  const u = 1 - t;
  if (s.cx === undefined || s.cy === undefined) {
    return { x: u * s.x1 + t * s.x2, y: u * s.y1 + t * s.y2 };
  }
  return {
    x: u * u * s.x1 + 2 * u * t * s.cx + t * t * s.x2,
    y: u * u * s.y1 + 2 * u * t * s.cy + t * t * s.y2,
  };
}

/**
 * Unit normal of a drawn segment at `t`, to the RIGHT of travel on screen
 * (y down) — the side a positive bend goes. {0, 0} where it has no direction.
 */
export function whiteboardSegmentNormal(
  s: WhiteboardSegment,
  t: number
): WhiteboardPoint {
  const u = 1 - t;
  const curved = s.cx !== undefined && s.cy !== undefined;
  const dx = curved
    ? 2 * u * (s.cx - s.x1) + 2 * t * (s.x2 - s.cx)
    : s.x2 - s.x1;
  const dy = curved
    ? 2 * u * (s.cy - s.y1) + 2 * t * (s.y2 - s.cy)
    : s.y2 - s.y1;
  const len = Math.hypot(dx, dy);
  return len < EPS ? { x: 0, y: 0 } : { x: -dy / len, y: dx / len };
}

/**
 * The point of a drawn segment nearest `p`: its `t` and its distance from
 * `p`. A curve is walked in `CURVE_STEPS`, then the best step refined.
 */
export function whiteboardNearestOnSegment(
  s: WhiteboardSegment,
  p: WhiteboardPoint
): { t: number; d: number } {
  if (s.cx === undefined || s.cy === undefined) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const l2 = dx * dx + dy * dy;
    const t =
      l2 < EPS
        ? 0
        : Math.max(
            0,
            Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / l2)
          );
    const q = whiteboardSegmentPoint(s, t);
    return { t, d: Math.hypot(p.x - q.x, p.y - q.y) };
  }
  const dist = (t: number): number => {
    const q = whiteboardSegmentPoint(s, t);
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  let best = 0;
  for (let k = 1; k <= CURVE_STEPS; k++) {
    if (dist(k / CURVE_STEPS) < dist(best)) best = k / CURVE_STEPS;
  }
  // Golden-section search within the steps either side of the best one.
  let lo = Math.max(0, best - 1 / CURVE_STEPS);
  let hi = Math.min(1, best + 1 / CURVE_STEPS);
  for (let n = 0; n < 30; n++) {
    const a = lo + (hi - lo) * 0.382;
    const b = lo + (hi - lo) * 0.618;
    if (dist(a) < dist(b)) hi = b;
    else lo = a;
  }
  const t = (lo + hi) / 2;
  return { t, d: dist(t) };
}

/**
 * The kind bands, bottom to top (spec §39.2): images; shapes, sticky notes,
 * arrows and lines; text; ink. A band always draws above the one before it.
 */
const DRAW_BAND: Readonly<Record<WhiteboardElement['kind'], number>> = {
  image: 0,
  shape: 1,
  note: 1,
  arrow: 1,
  line: 1,
  text: 2,
  ink: 3,
};

/** The band `el` paints in; a band always paints above the one before it. */
export function whiteboardDrawBand(el: WhiteboardElement): number {
  return DRAW_BAND[el.kind];
}

/**
 * The element indices in paint order, bottom first (spec §39.2): by band,
 * file order inside a band — except that an arrow or line always paints
 * just above the latest shape or note it is attached to, so a box never
 * hides its own connector's head. The renderer and the app canvas share it.
 */
export function whiteboardDrawOrder(
  elements: readonly WhiteboardElement[]
): number[] {
  const key = elements.map((el, i) => {
    if (el.kind !== 'arrow' && el.kind !== 'line') return i;
    const { from, to } = whiteboardConnectorAttachments(el, elements);
    const last = Math.max(from, to);
    return last > i ? last + 0.5 : i;
  });
  return elements
    .map((_, i) => i)
    .sort(
      (a, b) =>
        DRAW_BAND[elements[a]!.kind] - DRAW_BAND[elements[b]!.kind] ||
        key[a]! - key[b]! ||
        a - b
    );
}
