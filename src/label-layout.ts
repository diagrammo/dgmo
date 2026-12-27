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

  return {
    hitsPlaced: (rect) => placed.some((p) => rectsOverlap(rect, p)),
    hitsObstacle: (rect) => obstacles.some((o) => rectsOverlap(rect, o)),
    hitsMarker: (rect) => markers.some((m) => rectCircleOverlap(rect, m)),
    leaderCrosses: ([x0, y0, x1, y1]) =>
      leaders.some((l) =>
        segmentsCross(x0, y0, x1, y1, l[0], l[1], l[2], l[3])
      ),
    leaderHitsPlaced: ([x0, y0, x1, y1]) =>
      placed.some((p) => segmentRectOverlap(x0, y0, x1, y1, p)),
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
        let collision = false;
        for (const pl of placedLabels) {
          if (rectsOverlap(cand.rect, pl)) {
            collision = true;
            break;
          }
        }

        // Check collisions with point circles
        if (!collision) {
          for (const circle of pointCircles) {
            if (rectCircleOverlap(cand.rect, circle)) {
              collision = true;
              break;
            }
          }
        }

        // Check collisions with obstacle rects (quadrant labels)
        if (!collision) {
          for (const obs of obstacles) {
            if (rectsOverlap(cand.rect, obs)) {
              collision = true;
              break;
            }
          }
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
          const area =
            placedLabels.reduce((a, pl) => a + overlapArea(cand.rect, pl), 0) +
            obstacles.reduce((a, o) => a + overlapArea(cand.rect, o), 0) +
            pointCircles.reduce(
              (a, c) =>
                a +
                overlapArea(cand.rect, {
                  x: c.cx - c.r,
                  y: c.cy - c.r,
                  w: 2 * c.r,
                  h: 2 * c.r,
                }),
              0
            );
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
