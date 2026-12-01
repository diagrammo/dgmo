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
        for (const cand of jogs(
          pts,
          s,
          h,
          boxes.get(e.source),
          boxes.get(e.target)
        )) {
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
