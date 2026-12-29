// ---------------------------------------------------------------------------
// Shared label collision detection and placement utilities
// ---------------------------------------------------------------------------

import { measureText } from './utils/text-measure';
import { fitLabel, fittedWidth } from './utils/fit-label';

export interface LabelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PointCircle {
  cx: number;
  cy: number;
  r: number;
}

/** Axis-aligned bounding box overlap test. */
export function rectsOverlap(a: LabelRect, b: LabelRect): boolean {
  return (
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  );
}

/** Rect vs circle overlap using nearest-point-on-rect distance check. */
export function rectCircleOverlap(
  rect: LabelRect,
  circle: PointCircle
): boolean {
  const nearestX = Math.max(rect.x, Math.min(circle.cx, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(circle.cy, rect.y + rect.h));
  const dx = nearestX - circle.cx;
  const dy = nearestY - circle.cy;
  return dx * dx + dy * dy < circle.r * circle.r;
}

/** Line-segment vs axis-aligned rect intersection (Liang–Barsky clip). True
 *  when any part of the segment lies inside or crosses the rect. */
export function segmentRectOverlap(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rect: LabelRect
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  const edges: Array<[number, number]> = [
    [-dx, x0 - rect.x],
    [dx, rect.x + rect.w - x0],
    [-dy, y0 - rect.y],
    [dy, rect.y + rect.h - y0],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false; // parallel and outside this edge
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

/** Segment vs segment proper intersection (orientation test). True when the two
 *  open segments cross. Shared endpoints / collinear touching count as crossing
 *  too (the conservative choice for "do these two leader lines tangle?"). */
export function segmentsCross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const o = (
    px: number,
    py: number,
    qx: number,
    qy: number,
    rx: number,
    ry: number
  ): number => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  const o1 = o(ax, ay, bx, by, cx, cy);
  const o2 = o(ax, ay, bx, by, dx, dy);
  const o3 = o(cx, cy, dx, dy, ax, ay);
  const o4 = o(cx, cy, dx, dy, bx, by);
  if (o1 !== o2 && o3 !== o4) return true;
  // Collinear-overlap edge cases: treat any on-segment touch as a crossing.
  const onSeg = (
    px: number,
    py: number,
    qx: number,
    qy: number,
    rx: number,
    ry: number
  ): boolean =>
    Math.min(px, qx) <= rx &&
    rx <= Math.max(px, qx) &&
    Math.min(py, qy) <= ry &&
    ry <= Math.max(py, qy);
  if (o1 === 0 && onSeg(ax, ay, bx, by, cx, cy)) return true;
  if (o2 === 0 && onSeg(ax, ay, bx, by, dx, dy)) return true;
  if (o3 === 0 && onSeg(cx, cy, dx, dy, ax, ay)) return true;
  if (o4 === 0 && onSeg(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// A grid of boxes, so a collision test reads the boxes near it, not all of them
// ---------------------------------------------------------------------------

/** Side of one grid cell, px: about one label tall, a few wide. */
const CELL = 48;
/** A box spanning more cells than this on a side is checked every time. */
const MAX_SPAN = 64;
/** Cells past this index are not gridded: far out, `cell + 1` can round back
 *  to `cell`, and the walk over a box's cells would never end. */
const MAX_CELL = 1e9;

/** The closed cell range a box covers on one axis, or null when it cannot be
 *  gridded (not finite, or too wide). */
function cellSpan(lo: number, hi: number): [number, number] | null {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  const a = Math.floor(Math.min(lo, hi) / CELL);
  const b = Math.floor(Math.max(lo, hi) / CELL);
  if (a < -MAX_CELL || b > MAX_CELL) return null;
  return b - a > MAX_SPAN ? null : [a, b];
}

/**
 * The boxes of a list, by grid cell (diagrammo/diagrammo#3527). `near(box)`
 * returns, in list order, the index of every item whose box shares a cell with
 * `box`, plus every item that could not be gridded. Two boxes that touch share
 * a cell, so every overlap test that can pass is still made, in the same
 * order, and a scan of the whole list per candidate becomes a scan of its
 * neighbours. Items are only ever added (`sync` picks up a list that grew).
 */
class BoxGrid {
  private readonly cells = new Map<string, number[]>();
  /** Items checked on every query: not finite, or too wide to grid. */
  private readonly loose: number[] = [];
  private count = 0;
  /** Stamp per item: the query that last returned it, so each comes once. */
  private readonly seen: number[] = [];
  private query = 0;

  constructor(
    private readonly box: (i: number) => LabelRect,
    private readonly length: () => number
  ) {}

  /** Index every item added to the list since the last call. */
  sync(): void {
    const n = this.length();
    for (let i = this.count; i < n; i++) {
      const r = this.box(i);
      const xs = cellSpan(r.x, r.x + r.w);
      const ys = cellSpan(r.y, r.y + r.h);
      if (!xs || !ys) {
        this.loose.push(i);
        continue;
      }
      for (let cx = xs[0]; cx <= xs[1]; cx++) {
        for (let cy = ys[0]; cy <= ys[1]; cy++) {
          const key = `${String(cx)},${String(cy)}`;
          const cell = this.cells.get(key);
          if (cell) cell.push(i);
          else this.cells.set(key, [i]);
        }
      }
    }
    while (this.seen.length < n) this.seen.push(0);
    this.count = n;
  }

  /** True when `test` holds for some item that can touch `r`. Stops at the
   *  first; the order it tries them in does not change the answer. */
  any(r: LabelRect, test: (i: number) => boolean): boolean {
    this.sync();
    const xs = cellSpan(r.x, r.x + r.w);
    const ys = cellSpan(r.y, r.y + r.h);
    if (!xs || !ys) {
      for (let i = 0; i < this.count; i++) if (test(i)) return true;
      return false;
    }
    for (const i of this.loose) if (test(i)) return true;
    const stamp = ++this.query;
    for (let cx = xs[0]; cx <= xs[1]; cx++) {
      for (let cy = ys[0]; cy <= ys[1]; cy++) {
        const cell = this.cells.get(`${String(cx)},${String(cy)}`);
        if (!cell) continue;
        for (const i of cell) {
          if (this.seen[i] === stamp) continue;
          this.seen[i] = stamp;
          if (test(i)) return true;
        }
      }
    }
    return false;
  }

  /** Indices, ascending, of every item that can touch `r`. */
  near(r: LabelRect): number[] {
    this.sync();
    const xs = cellSpan(r.x, r.x + r.w);
    const ys = cellSpan(r.y, r.y + r.h);
    if (!xs || !ys) return Array.from({ length: this.count }, (_, i) => i);
    const stamp = ++this.query;
    const out: number[] = [];
    for (const i of this.loose) {
      this.seen[i] = stamp;
      out.push(i);
    }
    for (let cx = xs[0]; cx <= xs[1]; cx++) {
      for (let cy = ys[0]; cy <= ys[1]; cy++) {
        const cell = this.cells.get(`${String(cx)},${String(cy)}`);
        if (!cell) continue;
        for (const i of cell) {
          if (this.seen[i] === stamp) continue;
          this.seen[i] = stamp;
          out.push(i);
        }
      }
    }
    return out.sort((a, b) => a - b);
  }
}

/** A grid over a list of rects. */
function rectGrid(rects: readonly LabelRect[]): BoxGrid {
  return new BoxGrid(
    (i) => rects[i]!,
    () => rects.length
  );
}

/** A grid over a list of circles, by their bounding squares. */
function circleGrid(circles: readonly PointCircle[]): BoxGrid {
  return new BoxGrid(
    (i) => {
      const c = circles[i]!;
      const r = Math.abs(c.r);
      return { x: c.cx - r, y: c.cy - r, w: 2 * r, h: 2 * r };
    },
    () => circles.length
  );
}

/** The bounding box of a segment. */
function segmentBox(x0: number, y0: number, x1: number, y1: number): LabelRect {
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------------------------------------------------------------------------
// Placement state — the accumulators a greedy pass runs on
// ---------------------------------------------------------------------------

/** A leader line as `[x0, y0, x1, y1]`, label anchor → chip inner edge. */
export type Leader = [number, number, number, number];

/**
 * The mutable state a greedy label pass carries between iterations: what has
 * been placed so far, and what was blocked from the start.
 *
 * This exists because the predicates above are individually pure but
 * collectively stateful — each iteration is only correct if the previous
 * winner was pushed onto the right array, and it took two arrays plus a leader
 * to do that by hand at every commit point. `commit()` is one call that cannot
 * be half-done, which is the whole reason to own the state here rather than in
 * the caller.
 *
 * Candidate GENERATION deliberately stays with the caller. A map ray-marches
 * outward until it leaves a region's fill and scores by open space; a quadrant
 * chart steps four directions and scores by distance. Those have no shared
 * middle worth naming — what they share is this bookkeeping.
 */
export interface LabelPlacement {
  /** Blocked by something already placed (or reserved up front). */
  hitsPlaced(rect: LabelRect): boolean;
  /** Blocked by a static obstacle — POI dots and their hugging labels. */
  hitsObstacle(rect: LabelRect): boolean;
  /** Blocked by a point marker (the dot itself). */
  hitsMarker(rect: LabelRect): boolean;
  /** Would tangle with a leader already drawn, or cross a fixed line. */
  leaderCrosses(leader: Leader): boolean;
  /** Would run through a label box already placed. */
  leaderHitsPlaced(leader: Leader): boolean;
  /** Accept a candidate: its box, and its leader when it has one. */
  commit(rect: LabelRect, leader?: Leader): void;
  /** Everything placed so far, for callers that must read the set directly. */
  readonly placed: readonly LabelRect[];
}

export function createLabelPlacement(init?: {
  /** Boxes blocked before the pass starts — a title band, a legend overlay. */
  reserved?: readonly LabelRect[];
  /** Static obstacles that never grow during the pass. */
  obstacles?: readonly LabelRect[];
  /** Point markers that labels must clear. */
  markers?: readonly PointCircle[];
  /** Lines already drawn that a leader must not cross — a map's route legs.
   *  A leader across a route reads as part of the route. */
  lines?: readonly Leader[];
}): LabelPlacement {
  const placed: LabelRect[] = [...(init?.reserved ?? [])];
  const leaders: Leader[] = [...(init?.lines ?? [])];
  const obstacles = init?.obstacles ?? [];
  const markers = init?.markers ?? [];
  const placedGrid = rectGrid(placed);
  const obstacleGrid = rectGrid(obstacles);
  const markerGrid = circleGrid(markers);

  return {
    hitsPlaced: (rect) =>
      placedGrid.any(rect, (i) => rectsOverlap(rect, placed[i]!)),
    hitsObstacle: (rect) =>
      obstacleGrid.any(rect, (i) => rectsOverlap(rect, obstacles[i]!)),
    hitsMarker: (rect) =>
      markerGrid.any(rect, (i) => rectCircleOverlap(rect, markers[i]!)),
    leaderCrosses: ([x0, y0, x1, y1]) =>
      leaders.some((l) =>
        segmentsCross(x0, y0, x1, y1, l[0], l[1], l[2], l[3])
      ),
    leaderHitsPlaced: ([x0, y0, x1, y1]) =>
      placedGrid.any(segmentBox(x0, y0, x1, y1), (i) =>
        segmentRectOverlap(x0, y0, x1, y1, placed[i]!)
      ),
    commit: (rect, leader) => {
      placed.push(rect);
      if (leader) leaders.push(leader);
    },
    get placed() {
      return placed;
    },
  };
}

// ---------------------------------------------------------------------------
// Quadrant chart point label placement
// ---------------------------------------------------------------------------

export interface QuadrantLabelPoint {
  label: string;
  cx: number; // pixel x
  cy: number; // pixel y
  r?: number; // per-point radius override (bubble charts); falls back to pointRadius
  /** Per-point cap on `fit.maxLines`, so a caller can re-place one crowded
   *  label on fewer lines (#2459). */
  maxLines?: number;
}

interface PlacedQuadrantLabel {
  label: string;
  x: number; // text x
  y: number; // text y (center of label)
  anchor: 'middle' | 'start' | 'end';
  /** Lines to draw, top to bottom; one unless `fit` wrapped the label. */
  lines: string[];
  /** True when `fit` cut the label with `…`: the caller keeps the full text. */
  truncated: boolean;
  /** The label's box, padding included. */
  rect: LabelRect;
  connectorLine?: { x1: number; y1: number; x2: number; y2: number };
  /** True when no clear spot existed, so the label sits where it overlaps
   *  least (or, without `fit`, wherever the fallback put it) (#2459). */
  collided?: boolean;
}

/** Wrap-then-cut limits for a point label (#2464). */
export interface PointLabelFit {
  /** Widest a line may be, in px. */
  maxWidth: number;
  /** Most lines a label may take before its last one ends in `…`. */
  maxLines: number;
  /** Baseline-to-baseline distance of the drawn lines, in px. */
  lineHeight: number;
}

/** Area two rects share. */
function overlapArea(a: LabelRect, b: LabelRect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Greedy label placement for quadrant chart points.
 * Avoids collisions with other point labels, point circles, and obstacle rects
 * (quadrant watermark labels). Labels are constrained within chartBounds.
 *
 * Pure function — no DOM dependency.
 */
export function computeQuadrantPointLabels(
  points: QuadrantLabelPoint[],
  chartBounds: { left: number; top: number; right: number; bottom: number },
  obstacles: LabelRect[],
  pointRadius: number,
  fontSize: number,
  /** True where the caller draws these labels at 700 — quadrant does, the
   *  scatter chart does not. */
  bold = false,
  /** When given, a long label wraps, then ends in `…` (#2464); and a label
   *  with no clear side takes the in-bounds side that overlaps least, never
   *  a spot outside `chartBounds`. */
  fit?: PointLabelFit
): PlacedQuadrantLabel[] {
  const oneLineHeight = fontSize + 4;
  const stepSize = oneLineHeight + 2;

  // Build collision circles for all points (per-point radius when given)
  const pointCircles: PointCircle[] = points.map((p) => ({
    cx: p.cx,
    cy: p.cy,
    r: p.r ?? pointRadius,
  }));

  const placedLabels: LabelRect[] = [];
  const results: PlacedQuadrantLabel[] = [];
  // Each candidate reads only the boxes near it (#3527): a scan of every
  // placed label and every point per candidate made the pass quadratic.
  const placedGrid = rectGrid(placedLabels);
  const circleIndex = circleGrid(pointCircles);
  const obstacleGrid = rectGrid(obstacles);

  for (let i = 0; i < points.length; i++) {
    const pt = points[i]!; // In-bounds by loop guard.
    const minGap = (pt.r ?? pointRadius) + 4;
    const fitted = fit
      ? fitLabel(
          pt.label,
          fontSize,
          fit.maxWidth,
          Math.min(fit.maxLines, pt.maxLines ?? fit.maxLines),
          { bold }
        )
      : { lines: [pt.label], truncated: false };
    const labelWidth =
      (fit
        ? fittedWidth(fitted, fontSize)
        : measureText(pt.label, fontSize, { bold })) + 8;
    const labelHeight =
      oneLineHeight + (fitted.lines.length - 1) * (fit?.lineHeight ?? 0);

    // Try 4 directions: above, below, left, right
    // Each direction generates candidate (labelX, labelY, anchor)
    type Candidate = {
      rect: LabelRect;
      textX: number;
      textY: number;
      anchor: 'middle' | 'start' | 'end';
      dist: number;
    };

    let best: Candidate | null = null;

    // Direction generators: for a given offset, produce a candidate rect + text position
    const directions: Array<{
      gen: (offset: number) => {
        rect: LabelRect;
        textX: number;
        textY: number;
        anchor: 'middle' | 'start' | 'end';
      } | null;
    }> = [
      {
        // Above
        gen: (offset) => {
          const lx = pt.cx - labelWidth / 2;
          const ly = pt.cy - offset - labelHeight;
          if (
            ly < chartBounds.top ||
            lx < chartBounds.left ||
            lx + labelWidth > chartBounds.right
          )
            return null;
          return {
            rect: { x: lx, y: ly, w: labelWidth, h: labelHeight },
            textX: pt.cx,
            textY: ly + labelHeight / 2,
            anchor: 'middle',
          };
        },
      },
      {
        // Below
        gen: (offset) => {
          const lx = pt.cx - labelWidth / 2;
          const ly = pt.cy + offset;
          if (
            ly + labelHeight > chartBounds.bottom ||
            lx < chartBounds.left ||
            lx + labelWidth > chartBounds.right
          )
            return null;
          return {
            rect: { x: lx, y: ly, w: labelWidth, h: labelHeight },
            textX: pt.cx,
            textY: ly + labelHeight / 2,
            anchor: 'middle',
          };
        },
      },
      {
        // Right
        gen: (offset) => {
          const lx = pt.cx + offset;
          const ly = pt.cy - labelHeight / 2;
          if (
            lx + labelWidth > chartBounds.right ||
            ly < chartBounds.top ||
            ly + labelHeight > chartBounds.bottom
          )
            return null;
          return {
            rect: { x: lx, y: ly, w: labelWidth, h: labelHeight },
            textX: lx,
            textY: pt.cy,
            anchor: 'start',
          };
        },
      },
      {
        // Left
        gen: (offset) => {
          const lx = pt.cx - offset - labelWidth;
          const ly = pt.cy - labelHeight / 2;
          if (
            lx < chartBounds.left ||
            ly < chartBounds.top ||
            ly + labelHeight > chartBounds.bottom
          )
            return null;
          return {
            rect: { x: lx, y: ly, w: labelWidth, h: labelHeight },
            textX: lx + labelWidth,
            textY: pt.cy,
            anchor: 'end',
          };
        },
      },
    ];

    // A point outside the bounds (a value off the axis, or not finite) has
    // no spot beside it to walk toward. Every walk below steps out from the
    // point, and from one ~1e24 px away `cy + offset` rounds the offset away,
    // so the walk never ends (#3522). Such a point goes to the fallbacks.
    const pointInBounds =
      pt.cx >= chartBounds.left &&
      pt.cx <= chartBounds.right &&
      pt.cy >= chartBounds.top &&
      pt.cy <= chartBounds.bottom;

    for (const { gen } of pointInBounds ? directions : []) {
      for (let offset = minGap; ; offset += stepSize) {
        const cand = gen(offset);
        if (!cand) break; // out of bounds in this direction

        // Check collisions with placed labels
        let collision = placedGrid.any(cand.rect, (k) =>
          rectsOverlap(cand.rect, placedLabels[k]!)
        );

        // Check collisions with point circles
        if (!collision) {
          collision = circleIndex.any(cand.rect, (k) =>
            rectCircleOverlap(cand.rect, pointCircles[k]!)
          );
        }

        // Check collisions with obstacle rects (quadrant labels)
        if (!collision) {
          collision = obstacleGrid.any(cand.rect, (k) =>
            rectsOverlap(cand.rect, obstacles[k]!)
          );
        }

        if (!collision) {
          const dist = offset;
          if (!best || dist < best.dist) {
            best = {
              rect: cand.rect,
              textX: cand.textX,
              textY: cand.textY,
              anchor: cand.anchor,
              dist,
            };
          }
          break; // best for this direction found
        }
      }
    }

    const collided = !best;
    // Fallback with `fit`: of every in-bounds spot, the one that overlaps
    // least; a label with no in-bounds spot at all is pinned inside the plot.
    if (!best && fit) {
      let leastArea = Infinity;
      for (const { gen } of pointInBounds ? directions : []) {
        for (let offset = minGap; ; offset += stepSize) {
          const cand = gen(offset);
          if (!cand) break;
          // Summed in list order over the boxes near the candidate: every box
          // left out shares no area with it, so the sum is the same number.
          const area =
            placedGrid
              .near(cand.rect)
              .reduce(
                (a, k) => a + overlapArea(cand.rect, placedLabels[k]!),
                0
              ) +
            obstacleGrid
              .near(cand.rect)
              .reduce((a, k) => a + overlapArea(cand.rect, obstacles[k]!), 0) +
            circleIndex.near(cand.rect).reduce((a, k) => {
              const c = pointCircles[k]!;
              return (
                a +
                overlapArea(cand.rect, {
                  x: c.cx - c.r,
                  y: c.cy - c.r,
                  w: 2 * c.r,
                  h: 2 * c.r,
                })
              );
            }, 0);
          if (area < leastArea) {
            leastArea = area;
            best = { ...cand, dist: offset };
          }
        }
      }
      if (!best) {
        const w = Math.min(labelWidth, chartBounds.right - chartBounds.left);
        const lx = Math.min(
          Math.max(pt.cx - w / 2, chartBounds.left),
          chartBounds.right - w
        );
        const ly = Math.max(
          chartBounds.top,
          Math.min(
            pt.cy - minGap - labelHeight,
            chartBounds.bottom - labelHeight
          )
        );
        best = {
          rect: { x: lx, y: ly, w, h: labelHeight },
          textX: lx + w / 2,
          textY: ly + labelHeight / 2,
          anchor: 'middle',
          dist: minGap,
        };
      }
    }

    // Fallback: place above at minGap (may overlap, but at least visible)
    if (!best) {
      const lx = pt.cx - labelWidth / 2;
      const ly = pt.cy - minGap - labelHeight;
      best = {
        rect: { x: lx, y: ly, w: labelWidth, h: labelHeight },
        textX: pt.cx,
        textY: ly + labelHeight / 2,
        anchor: 'middle',
        dist: minGap,
      };
    }

    placedLabels.push(best.rect);

    // Connector line when label is pushed beyond immediate adjacency
    let connectorLine: PlacedQuadrantLabel['connectorLine'];
    if (best.dist > minGap + stepSize) {
      // Determine connector endpoints: from point edge to label edge
      const dx = best.textX - pt.cx;
      const dy = best.textY - pt.cy;
      const angle = Math.atan2(dy, dx);
      const ptR = pt.r ?? pointRadius;
      const x1 = pt.cx + Math.cos(angle) * ptR;
      const y1 = pt.cy + Math.sin(angle) * ptR;

      // Label edge: closest point on label rect to the point
      const x2 = Math.max(
        best.rect.x,
        Math.min(pt.cx, best.rect.x + best.rect.w)
      );
      const y2 = Math.max(
        best.rect.y,
        Math.min(pt.cy, best.rect.y + best.rect.h)
      );

      connectorLine = { x1, y1, x2, y2 };
    }

    results.push({
      label: pt.label,
      x: best.textX,
      y: best.textY,
      anchor: best.anchor,
      lines: fitted.lines,
      truncated: fitted.truncated,
      rect: best.rect,
      ...(connectorLine !== undefined && { connectorLine }),
      ...(collided && { collided: true }),
    });
  }

  return results;
}
