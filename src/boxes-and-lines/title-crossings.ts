// ============================================================
// Keep every segment of an edge off expanded group titles (#2582)
// ============================================================
//
// `clearGroupTitles` (layout.ts, #2299) moves an edge's trailing VERTICAL drop
// off a title. That is one shape. An edge can also cross a title strip on a
// diagonal final segment, or anywhere earlier in its path — leaving its own
// group upward through the title, or entering a lower group from above — and
// none of those has a vertical tail to move.
//
// This pass finds a crossing on the curve the renderer actually draws
// (curveBasis over the points, so the control polygon alone would miss some
// and invent others), and puts a short vertical run beside the title, at the
// nearer side of the strip, where the path passes through the strip's band. A
// run of four collinear points keeps the B-spline straight through the band.
// An end that sits in or just past the band slides along its box's face to the
// run's x, so the edge stays attached.
//
// Every candidate is checked on the sampled curve before it is taken: it must
// clear the title it was built for, cross no title the old route did not, and
// run through no box (its own two included) the old route did not. A route
// with nothing that passes is left as it was. Diagrams whose edges cross no
// title are returned unchanged, object for object.
//
// When the jog has no route, `bends` replaces the whole stretch of path
// through the band and may move an end to the face of its box that looks
// along the run (#3371). `clearBoxGrazes` then moves lines off the box
// corners they cut by less than the placement search's pierce inset.

import type { BLLayoutEdge, BLLayoutResult } from './layout';
import { sampleDrawnCurve } from './label-placement';

type Pt = { readonly x: number; readonly y: number };

/** An expanded group's title, as the box an edge must stay out of. */
export interface TitleStrip {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

type Box = { x: number; y: number; w: number; h: number };

/** Gap kept between the vertical run and the band, above and below. */
const RUN_CLEAR = 4;
/** Room an end of an edge keeps off its box's corner. */
const PORT_CORNER_CLEAR = 6;
/** Most titles one edge is moved off. */
const MAX_JOGS = 4;
const CURVE_STEP = 4;

function drawn(e: BLLayoutEdge, pts: readonly Pt[]): Pt[] {
  if (!e.deferred) return sampleDrawnCurve(pts);
  // A deferred edge is drawn as a straight polyline (renderer.ts).
  const out: Pt[] = pts.length > 0 ? [pts[0]!] : [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const n = Math.max(
      1,
      Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / CURVE_STEP)
    );
    for (let k = 1; k <= n; k++)
      out.push({
        x: a.x + ((b.x - a.x) * k) / n,
        y: a.y + ((b.y - a.y) * k) / n,
      });
  }
  return out;
}

/** Longest a moved route may run, as a multiple of the straight line between
 *  its ends, unless the old route already ran longer. */
const DETOUR_MAX = 1.3;

/** Polyline length of `pts` over the distance between its ends. */
function detour(pts: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++)
    len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  return chord > 0 ? len / chord : 1;
}

/** Whether `cand` stays within the detour the route `old` was allowed. */
function straightEnough(cand: readonly Pt[], old: readonly Pt[]): boolean {
  return detour(cand) <= Math.max(DETOUR_MAX, detour(old));
}

function inStrip(p: Pt, s: TitleStrip): boolean {
  return p.x > s.x0 && p.x < s.x1 && p.y > s.y0 && p.y < s.y1;
}

function inBox(p: Pt, b: Box): boolean {
  return Math.abs(p.x - b.x) < b.w / 2 - 1 && Math.abs(p.y - b.y) < b.h / 2 - 1;
}

function hitStrips(
  curve: readonly Pt[],
  strips: readonly TitleStrip[]
): Set<number> {
  const hit = new Set<number>();
  strips.forEach((s, i) => {
    if (curve.some((p) => inStrip(p, s))) hit.add(i);
  });
  return hit;
}

function hitBoxes(
  curve: readonly Pt[],
  boxes: ReadonlyMap<string, Box>
): Set<string> {
  const hit = new Set<string>();
  for (const [label, b] of boxes)
    if (curve.some((p) => inBox(p, b))) hit.add(label);
  return hit;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** `x` slid along a horizontal face of `box`, if it stays off the corners. */
function onFace(box: Box | undefined, end: Pt, x: number): boolean {
  if (!box) return false;
  const onTopOrBottom =
    Math.abs(end.y - (box.y - box.h / 2)) < 1 ||
    Math.abs(end.y - (box.y + box.h / 2)) < 1;
  return (
    onTopOrBottom &&
    x >= box.x - box.w / 2 + PORT_CORNER_CLEAR &&
    x <= box.x + box.w / 2 - PORT_CORNER_CLEAR
  );
}

/**
 * Routes that pass `s` beside the title on the segment of `pts` nearest the
 * crossing `h`, nearer side first.
 */
function jogs(
  pts: readonly Pt[],
  s: TitleStrip,
  h: Pt,
  srcBox: Box | undefined,
  tgtBox: Box | undefined
): Pt[][] {
  const n = pts.length;
  let i = 0;
  let best = Infinity;
  for (let k = 0; k + 1 < n; k++) {
    const d = distToSegment(h, pts[k]!, pts[k + 1]!);
    if (d < best) {
      best = d;
      i = k;
    }
  }
  const a = pts[i]!;
  const b = pts[i + 1]!;
  const dir = Math.sign(b.y - a.y);
  if (dir === 0) return [];
  // Four collinear points: the B-spline is straight from about the second to
  // the third, so those two sit just outside the band and the outer two far
  // enough out that the straight part starts before the band does.
  const reach = Math.max(20, s.y1 - s.y0 - 4 * RUN_CLEAR + 4);
  const down = [
    s.y0 - RUN_CLEAR - reach,
    s.y0 - RUN_CLEAR,
    s.y1 + RUN_CLEAR,
    s.y1 + RUN_CLEAR + reach,
  ];
  const ys = dir > 0 ? down : [...down].reverse();
  const between = (y: number, from: Pt, to: Pt): boolean =>
    dir > 0 ? y > from.y + 1 && y < to.y - 1 : y < from.y - 1 && y > to.y + 1;

  const sides = [s.x0 - 0.5, s.x1 + 0.5].sort(
    (p, q) => Math.abs(p - h.x) - Math.abs(q - h.x)
  );
  const out: Pt[][] = [];
  for (const x of sides) {
    let from = a;
    let to = b;
    // An end in or just past the band slides along its box face to the run.
    const firstFits = between(ys[0]!, a, b);
    const lastFits = between(ys[3]!, a, b);
    if (!firstFits) {
      if (i !== 0 || !onFace(srcBox, a, x)) continue;
      from = { x, y: a.y };
    }
    if (!lastFits) {
      if (i + 1 !== n - 1 || !onFace(tgtBox, b, x)) continue;
      to = { x, y: b.y };
    }
    const run = ys.filter((y) => between(y, from, to)).map((y) => ({ x, y }));
    // The run must at least span the band, or it bends inside it.
    const spans =
      run.some((p) => (dir > 0 ? p.y <= s.y0 : p.y >= s.y1)) || from !== a;
    const ends =
      run.some((p) => (dir > 0 ? p.y >= s.y1 : p.y <= s.y0)) || to !== b;
    if (!spans || !ends) continue;
    // Straight on from the run first; failing that, leave and rejoin the old
    // segment one `reach` either side of it, so the rest of the route keeps
    // the line it had (a long diagonal swung to a new start can cut a box).
    const onSeg = (y: number): Pt => ({
      x: a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y),
      y,
    });
    const leave = ys[0]! - dir * reach;
    const rejoin = ys[3]! + dir * reach;
    const pre =
      run.length === 4 && between(leave, from, to) ? [onSeg(leave)] : [];
    const post =
      run.length === 4 && between(rejoin, from, to) ? [onSeg(rejoin)] : [];
    const head = [...pts.slice(0, i), from];
    const tail = [to, ...pts.slice(i + 2)];
    out.push([...head, ...run, ...tail]);
    if (pre.length + post.length > 0)
      out.push([...head, ...pre, ...run, ...post, ...tail]);
  }
  return out;
}

/**
 * Routes that bend around `s` when `jogs` has none: the crossing may span
 * several segments, and an end may sit too close to the band for the run to
 * fit on its one segment (#3371). The part of the path from the last point
 * before the band to the first point after it is replaced by a vertical run
 * beside the title. An end of the edge may move to the face of its box that
 * looks along the run, so a line that left its box sideways just under the
 * title can leave upward beside it instead. Other groups' frames are not
 * avoided (owner, #3371); the caller still refuses any route that crosses a
 * new title, runs through a new box, or detours past `DETOUR_MAX`.
 */
function bends(
  pts: readonly Pt[],
  s: TitleStrip,
  h: Pt,
  srcBox: Box | undefined,
  tgtBox: Box | undefined
): Pt[][] {
  const n = pts.length;
  let i = 0;
  let best = Infinity;
  for (let k = 0; k + 1 < n; k++) {
    const d = distToSegment(h, pts[k]!, pts[k + 1]!);
    if (d < best) {
      best = d;
      i = k;
    }
  }
  const zone = (p: Pt): boolean =>
    p.y >= s.y0 - RUN_CLEAR && p.y <= s.y1 + RUN_CLEAR;
  let lo = i;
  while (lo > 0 && zone(pts[lo]!)) lo--;
  let hi = i + 1;
  while (hi < n - 1 && zone(pts[hi]!)) hi++;
  const a = pts[lo]!;
  const b = pts[hi]!;
  const dir = Math.sign(b.y - a.y);
  if (dir === 0) return [];
  const reach = Math.max(20, s.y1 - s.y0 - 4 * RUN_CLEAR + 4);
  const down = [
    s.y0 - RUN_CLEAR - reach,
    s.y0 - RUN_CLEAR,
    s.y1 + RUN_CLEAR,
    s.y1 + RUN_CLEAR + reach,
  ];
  const ys = dir > 0 ? down : [...down].reverse();
  const between = (y: number, from: Pt, to: Pt): boolean =>
    dir > 0 ? y > from.y + 1 && y < to.y - 1 : y < from.y - 1 && y > to.y + 1;
  // The face of `box` an edge leaving it along `d` starts on.
  const face = (box: Box | undefined, d: number, x: number): Pt | undefined =>
    box &&
    x >= box.x - box.w / 2 + PORT_CORNER_CLEAR &&
    x <= box.x + box.w / 2 - PORT_CORNER_CLEAR
      ? { x, y: d > 0 ? box.y + box.h / 2 : box.y - box.h / 2 }
      : undefined;

  const sides = [s.x0 - 0.5, s.x1 + 0.5].sort(
    (p, q) => Math.abs(p - h.x) - Math.abs(q - h.x)
  );
  const out: Pt[][] = [];
  for (const x of sides) {
    const starts: Pt[] = [a];
    const ends: Pt[] = [b];
    if (lo === 0) {
      const f = face(srcBox, dir, x);
      if (f && (f.x !== a.x || f.y !== a.y)) starts.push(f);
    }
    if (hi === n - 1) {
      const t = face(tgtBox, -dir, x);
      if (t && (t.x !== b.x || t.y !== b.y)) ends.push(t);
    }
    for (const from of starts)
      for (const to of ends) {
        const run = ys
          .filter((y) => between(y, from, to))
          .map((y) => ({ x, y }));
        if (run.length === 0) continue;
        const head = [...pts.slice(0, lo), from];
        const tail = [to, ...pts.slice(hi + 1)];
        out.push([...head, ...run, ...tail]);
        // The same run with its ends doubled, so the spline turns tighter
        // into and out of it.
        out.push([...head, run[0]!, ...run, run[run.length - 1]!, ...tail]);
      }
  }
  return out;
}

/**
 * How many (edge, title) pairs cross: each edge's drawn curve against every
 * strip. The label-reserving relayout (layout.ts) breaks a tie on placed
 * labels with it, since the pass below leaves labelled edges where they are.
 */
export function countTitleCrossings(
  layout: BLLayoutResult,
  strips: readonly TitleStrip[]
): number {
  if (strips.length === 0) return 0;
  let n = 0;
  for (const e of layout.edges) {
    if (e.points.length < 2 || e.source === e.target) continue;
    n += hitStrips(drawn(e, e.points), strips).size;
  }
  return n;
}

/**
 * Move every edge's drawn curve off the expanded group titles it crosses
 * anywhere along its path. Runs on the final layout, after
 * `clearGroupTitles`, so every engine gets it.
 *
 * A labelled edge is left alone: its label was placed against the curve as it
 * was, one step earlier, and moving the curve away from it would strand it.
 */
export function clearTitleCrossings(
  layout: BLLayoutResult,
  strips: readonly TitleStrip[]
): BLLayoutResult {
  if (strips.length === 0) return layout;
  const boxes = new Map<string, Box>();
  for (const g of layout.groups)
    if (g.collapsed)
      boxes.set(g.label, { x: g.x, y: g.y, w: g.width, h: g.height });
  for (const nd of layout.nodes)
    boxes.set(nd.label, { x: nd.x, y: nd.y, w: nd.width, h: nd.height });

  let changed = false;
  const edges = layout.edges.map((e) => {
    if (e.points.length < 2 || e.label !== undefined || e.source === e.target)
      return e;
    let pts: readonly Pt[] = e.points;
    let curve = drawn(e, pts);
    let titles = hitStrips(curve, strips);
    if (titles.size === 0) return e;
    let pierced = hitBoxes(curve, boxes);
    for (let jog = 0; jog < MAX_JOGS && titles.size > 0; jog++) {
      let taken = false;
      for (const si of titles) {
        const s = strips[si]!;
        const h = curve.find((p) => inStrip(p, s))!;
        const src = boxes.get(e.source);
        const tgt = boxes.get(e.target);
        for (const cand of [
          ...jogs(pts, s, h, src, tgt),
          ...bends(pts, s, h, src, tgt),
        ]) {
          if (!straightEnough(cand, e.points)) continue;
          const c = drawn(e, cand);
          const t = hitStrips(c, strips);
          if (t.has(si) || [...t].some((k) => !titles.has(k))) continue;
          const b = hitBoxes(c, boxes);
          if ([...b].some((k) => !pierced.has(k))) continue;
          pts = cand;
          curve = c;
          titles = t;
          pierced = b;
          taken = true;
          break;
        }
        if (taken) break;
      }
      if (!taken) break;
    }
    if (pts === e.points) return e;
    changed = true;
    return { ...e, points: pts };
  });
  return changed ? { ...layout, edges } : layout;
}

/** Shifts tried when moving one point of an edge off a box it grazes. */
const NUDGES = [4, 8, 12, 16, 24, 32];
/** Most points of one edge moved off boxes. */
const MAX_NUDGES = 3;
/** How far inside a group frame's stroke a line counts as entering it. */
const FRAME_INSET = 2;

/** Whether segment `a`–`b` enters the open rectangle `r` (Liang–Barsky). */
function segEnters(a: Pt, b: Pt, r: Box): boolean {
  const x0 = r.x - r.w / 2;
  const x1 = r.x + r.w / 2;
  const y0 = r.y - r.h / 2;
  const y1 = r.y + r.h / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a.x - x0],
    [dx, x1 - a.x],
    [-dy, a.y - y0],
    [dy, y1 - a.y],
  ] as const) {
    if (p === 0) {
      if (q <= 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return false;
  }
  return true;
}

/** The expanded group frames the polyline `pts` enters. */
function hitFrames(
  pts: readonly Pt[],
  frames: ReadonlyMap<string, Box>
): Set<string> {
  const hit = new Set<string>();
  for (const [label, f] of frames)
    for (let i = 0; i + 1 < pts.length; i++)
      if (segEnters(pts[i]!, pts[i + 1]!, f)) {
        hit.add(label);
        break;
      }
  return hit;
}

/** `p` moved by `d` along `axis`, if that keeps it a legal point of `e`. */
function nudged(
  pts: readonly Pt[],
  k: number,
  axis: 'x' | 'y',
  d: number,
  srcBox: Box | undefined,
  tgtBox: Box | undefined
): Pt[] | undefined {
  const p = pts[k]!;
  const q = axis === 'x' ? { x: p.x + d, y: p.y } : { x: p.x, y: p.y + d };
  const end = k === 0 ? srcBox : k === pts.length - 1 ? tgtBox : null;
  if (end === undefined) return undefined;
  if (end) {
    // An end only slides along the face it sits on, clear of the corners.
    const onX =
      Math.abs(Math.abs(p.y - end.y) - end.h / 2) < 1 &&
      Math.abs(q.x - end.x) <= end.w / 2 - PORT_CORNER_CLEAR;
    const onY =
      Math.abs(Math.abs(p.x - end.x) - end.w / 2) < 1 &&
      Math.abs(q.y - end.y) <= end.h / 2 - PORT_CORNER_CLEAR;
    if (axis === 'x' ? !onX : !onY) return undefined;
  }
  const out = [...pts];
  out[k] = q;
  return out;
}

/**
 * Move every edge's drawn curve out of the boxes it grazes (#3371). The
 * placement search counts a line through a box only past a 6px inset, so a
 * winner may cut a box's corner by a few pixels; this pass, after the title
 * passes, moves one point of the edge at a time — an end along its box's
 * face, an inner point sideways or up and down, smallest shift first — until
 * the curve clears every box. A move is taken only when the curve then runs
 * through fewer boxes, none it did not before, crosses no title it did not
 * before, and enters no group frame it did not before. Labelled edges are left alone, as in `clearTitleCrossings`.
 * Diagrams with no grazing edge are returned unchanged, object for object.
 */
export function clearBoxGrazes(
  layout: BLLayoutResult,
  strips: readonly TitleStrip[]
): BLLayoutResult {
  const boxes = new Map<string, Box>();
  for (const g of layout.groups)
    if (g.collapsed)
      boxes.set(g.label, { x: g.x, y: g.y, w: g.width, h: g.height });
  for (const nd of layout.nodes)
    boxes.set(nd.label, { x: nd.x, y: nd.y, w: nd.width, h: nd.height });
  // A line along a frame's border is not inside it: the frame is taken
  // FRAME_INSET in from its stroke on every side.
  const frames = new Map<string, Box>();
  for (const g of layout.groups)
    if (!g.collapsed)
      frames.set(g.label, {
        x: g.x,
        y: g.y,
        w: g.width - 2 * FRAME_INSET,
        h: g.height - 2 * FRAME_INSET,
      });

  let changed = false;
  const edges = layout.edges.map((e) => {
    if (e.points.length < 2 || e.label !== undefined || e.source === e.target)
      return e;
    let pts: readonly Pt[] = e.points;
    const curve = drawn(e, pts);
    let pierced = hitBoxes(curve, boxes);
    if (pierced.size === 0) return e;
    const entered = hitFrames(pts, frames);
    const titles = hitStrips(curve, strips);
    const src = boxes.get(e.source);
    const tgt = boxes.get(e.target);
    for (let move = 0; move < MAX_NUDGES && pierced.size > 0; move++) {
      let taken = false;
      for (const d of NUDGES) {
        for (let k = 0; k < pts.length && !taken; k++)
          for (const axis of ['x', 'y'] as const)
            for (const sign of [-1, 1]) {
              if (taken) break;
              const cand = nudged(pts, k, axis, sign * d, src, tgt);
              if (!cand || !straightEnough(cand, e.points)) continue;
              const c = drawn(e, cand);
              const b = hitBoxes(c, boxes);
              if (b.size >= pierced.size || [...b].some((x) => !pierced.has(x)))
                continue;
              const t = hitStrips(c, strips);
              if ([...t].some((x) => !titles.has(x))) continue;
              // Nor into a group frame the line did not already enter.
              if ([...hitFrames(cand, frames)].some((x) => !entered.has(x)))
                continue;
              pts = cand;
              pierced = b;
              taken = true;
            }
        if (taken) break;
      }
      if (!taken) break;
    }
    if (pts === e.points) return e;
    changed = true;
    return { ...e, points: pts };
  });
  return changed ? { ...layout, edges } : layout;
}
