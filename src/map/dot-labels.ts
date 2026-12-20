import type { LabelRect } from '../label-layout';

/**
 * Inline label placement for a lone POI dot — the slot a singleton's label takes
 * beside its own marker, chosen from eight candidates around it.
 *
 * Pure geometry: everything the choice reads arrives in the arguments, so a test
 * can drive it with hand-made dots and no map. `layoutMap` supplies the real
 * obstacles (`collides`) and the land/water sampler (`openness`).
 */

/** Candidate inline placements around a marker, in escalation order: the four
 *  cardinal sides first (most legible — horizontal flanks, then above/below for
 *  a hub whose edges leave sideways and block both flanks, e.g. a POI fed by
 *  routes from the east AND west). The four DIAGONAL corners are a fallback tier
 *  (standard 8-position cartographic placement): a route hub fed from several
 *  cardinal directions leaves the diagonal gaps open, so a corner label clears
 *  the arrows + neighbour dots instead of being dumped on top of them. */
export type DotLabelSide =
  | 'right'
  | 'left'
  | 'above'
  | 'below'
  | 'below-right'
  | 'below-left'
  | 'above-right'
  | 'above-left';

/** A marker as label placement sees it: screen centre and radius. */
export interface LabelDot {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

/** A connector piece as `[x1, y1, x2, y2]` in screen px. */
export type LabelSegment = readonly [number, number, number, number];

/** px between a dot's rim and its inline label. */
export const DOT_LABEL_GAP = 3;

/** The label box for `side` of `dot`, `w`×`h` px. */
export function dotLabelRect(
  dot: LabelDot,
  w: number,
  h: number,
  side: DotLabelSide
): LabelRect {
  const GAP = DOT_LABEL_GAP;
  switch (side) {
    case 'right':
      return { x: dot.cx + dot.r + GAP, y: dot.cy - h / 2, w, h };
    case 'left':
      return { x: dot.cx - dot.r - GAP - w, y: dot.cy - h / 2, w, h };
    case 'above':
      return { x: dot.cx - w / 2, y: dot.cy - dot.r - GAP - h, w, h };
    case 'below':
      return { x: dot.cx - w / 2, y: dot.cy + dot.r + GAP, w, h };
    // Diagonal corners: offset both axes by (r+GAP)/√2 so the box's near
    // corner clears the dot rim by the same gap as a cardinal side.
    case 'below-right': {
      const d = (dot.r + GAP) * 0.7071;
      return { x: dot.cx + d, y: dot.cy + d, w, h };
    }
    case 'below-left': {
      const d = (dot.r + GAP) * 0.7071;
      return { x: dot.cx - d - w, y: dot.cy + d, w, h };
    }
    case 'above-right': {
      const d = (dot.r + GAP) * 0.7071;
      return { x: dot.cx + d, y: dot.cy - d - h, w, h };
    }
    case 'above-left': {
      const d = (dot.r + GAP) * 0.7071;
      return { x: dot.cx - d - w, y: dot.cy - d - h, w, h };
    }
  }
}

/** True when `rect` lies wholly on the `width`×`height` canvas and hits nothing. */
export function dotLabelFits(
  rect: LabelRect,
  width: number,
  height: number,
  collides: (rect: LabelRect) => boolean
): boolean {
  return (
    rect.x >= 0 &&
    rect.x + rect.w <= width &&
    rect.y >= 0 &&
    rect.y + rect.h <= height &&
    !collides(rect)
  );
}

// Placement quality for a singleton's inline label. Beyond the hard collision
// veto (dotLabelFits drops any slot that overlaps a dot/label/arrow), we rank
// the SURVIVING candidates so the label takes the roomiest slot, not just the
// first clean cardinal flank. Three terms:
//   • clearance (PRIMARY) — how far the slot sits from the NEAREST other POI
//     dot and the nearest connector arrow (capped). This is what makes a hub
//     run its label out into the open AWAY from a neighbour cluster + the legs,
//     rather than hugging them on a technically-clean flank.
//   • openness (secondary tiebreaker) — water-facing + canvas-edge clearance
//     (the caller's sampler), down-weighted so a roomy slot beats a cramped one
//     even when the cramped slot sits over slightly more open water.
//   • legibility (tertiary) — a mild prior: horizontal flanks read best, then
//     above/below, then the diagonal corners. Breaks near-ties toward the
//     conventional layout without overriding a clearly roomier slot.
const CLEAR_CAP = 48; // px past which a slot already reads as wide-open
const CLEAR_W = 8; // weight on clearance (CLEAR_CAP·W ≈ 384 — the dominant term)
const WATER_W = 0.25; // down-weight the openness term to a tiebreaker (≤ ~250)
const LEGIBILITY: Record<DotLabelSide, number> = {
  right: 160,
  left: 160,
  above: 100,
  below: 100,
  'below-right': 0,
  'below-left': 0,
  'above-right': 0,
  'above-left': 0,
};
const ALL_SIDES = Object.keys(LEGIBILITY) as DotLabelSide[];

/** Distance from point (px,py) to segment a→b. */
export function pointSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function clearanceOf(
  rect: LabelRect,
  ownId: string,
  dots: readonly LabelDot[],
  segments: readonly LabelSegment[]
): number {
  const cxL = rect.x + rect.w / 2;
  const cyL = rect.y + rect.h / 2;
  let d = CLEAR_CAP;
  for (const q of dots) {
    if (q.id === ownId) continue; // its own dot is meant to be adjacent
    d = Math.min(d, Math.hypot(q.cx - cxL, q.cy - cyL) - q.r);
  }
  for (const s of segments)
    d = Math.min(d, pointSegmentDistance(cxL, cyL, s[0], s[1], s[2], s[3]));
  return Math.max(0, d);
}

/**
 * The roomiest clean inline slot for `dot`'s `w`×`h` label, or null when every
 * one of the eight is off-canvas or collides. Ties keep the earlier side in
 * escalation order.
 */
export function placeDotLabel(args: {
  readonly dot: LabelDot;
  /** Label box size in px. */
  readonly w: number;
  readonly h: number;
  /** Canvas size in px; a slot must lie wholly inside it. */
  readonly width: number;
  readonly height: number;
  /** Hard veto: true when a slot overlaps a marker, a committed label or a leg. */
  readonly collides: (rect: LabelRect) => boolean;
  /** Every dot on the map; `dot` itself is skipped by id. */
  readonly dots: readonly LabelDot[];
  /** Connector pieces the label should keep clear of. */
  readonly segments: readonly LabelSegment[];
  /** Open-space score of a slot (higher = more open). */
  readonly openness: (rect: LabelRect) => number;
}): { readonly side: DotLabelSide; readonly rect: LabelRect } | null {
  const { dot, w, h, width, height, collides, dots, segments, openness } = args;
  let best: { side: DotLabelSide; rect: LabelRect; v: number } | null = null;
  for (const side of ALL_SIDES) {
    const rect = dotLabelRect(dot, w, h, side);
    if (!dotLabelFits(rect, width, height, collides)) continue;
    const v =
      CLEAR_W * clearanceOf(rect, dot.id, dots, segments) +
      WATER_W * openness(rect) +
      LEGIBILITY[side];
    if (best === null || v > best.v) best = { side, rect, v };
  }
  return best && { side: best.side, rect: best.rect };
}

/** px between successive rings of the callout search. */
export const CALLOUT_RING_STEP = 10;
/** Directions the callout search tries on each ring (every 11.25°): fine enough to thread a leader between close neighbours. */
const CALLOUT_DIRECTIONS = 32;

/** A leader-lined label seated off its dot: the box, its text anchor and the
 *  leader from the dot centre to the box edge facing it. */
export interface CalloutPlacement {
  readonly rect: LabelRect;
  readonly anchor: 'start' | 'end' | 'middle';
  /** Text x for `anchor` (box left, right or centre). */
  readonly textX: number;
  readonly leader: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  };
}

/**
 * The last placement a POI label gets before hover-only (#3208): a leader-lined
 * box searched outward from the dot. Rings grow by CALLOUT_RING_STEP from the
 * rim to `maxReach`; each ring tries CALLOUT_DIRECTIONS directions. A box to the
 * east starts at the ring point, one to the west ends there, and a near-vertical
 * one is centred over or under it. The nearest ring with a clean box wins; on a
 * ring, a flatter direction beats a steeper one (it reads as a side label).
 *
 * Clean means: wholly on the canvas, `collides(rect)` false, and the leader —
 * from the dot rim to the box — not `leaderBlocked`. Null when nothing within
 * reach is clean; the caller then falls back to a hover-only label.
 *
 * With `leaderCost`, every ring is scanned and the lowest cost wins (each unit
 * of cost outweighs any distance within reach), so a boxed-in dot's leader
 * crosses as few neighbours as it can.
 */
export function placeCalloutLabel(args: {
  readonly dot: LabelDot;
  readonly w: number;
  readonly h: number;
  readonly width: number;
  readonly height: number;
  readonly collides: (rect: LabelRect) => boolean;
  /** True when the leader segment x1,y1 → x2,y2 crosses something it must not. */
  readonly leaderBlocked: (
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ) => boolean;
  /** Farthest ring, in px from the dot centre. */
  readonly maxReach: number;
  /** Soft penalty for a leader, e.g. how many dots it crosses. */
  readonly leaderCost?: (
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ) => number;
}): CalloutPlacement | null {
  const { dot, w, h, width, height, collides, leaderBlocked, maxReach } = args;
  const { leaderCost } = args;
  let best = null as { p: CalloutPlacement; v: number } | null;
  for (
    let d = dot.r + 2 * DOT_LABEL_GAP + CALLOUT_RING_STEP;
    d <= maxReach;
    d += CALLOUT_RING_STEP
  ) {
    for (let i = 0; i < CALLOUT_DIRECTIONS; i++) {
      const a = (i * 2 * Math.PI) / CALLOUT_DIRECTIONS;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const ax = dot.cx + ux * d;
      const ay = dot.cy + uy * d;
      let rect: LabelRect;
      let anchor: CalloutPlacement['anchor'];
      let textX: number;
      if (ux > 0.3) {
        rect = { x: ax, y: ay - h / 2, w, h };
        anchor = 'start';
        textX = ax;
      } else if (ux < -0.3) {
        rect = { x: ax - w, y: ay - h / 2, w, h };
        anchor = 'end';
        textX = ax;
      } else {
        rect = { x: ax - w / 2, y: uy < 0 ? ay - h : ay, w, h };
        anchor = 'middle';
        textX = ax;
      }
      if (!dotLabelFits(rect, width, height, collides)) continue;
      // Leader from the rim (not the centre) so it never tests against its own dot.
      const x1 = dot.cx + ux * dot.r;
      const y1 = dot.cy + uy * dot.r;
      // Stop the leader 2px short of the box so it never touches the text.
      const x2 = ax - ux * 2;
      const y2 = ay - uy * 2;
      if (leaderBlocked(x1, y1, x2, y2)) continue;
      const v = leaderCost
        ? leaderCost(x1, y1, x2, y2) * 10 * maxReach + d + Math.abs(uy)
        : Math.abs(uy);
      if (best === null || v < best.v)
        best = {
          p: {
            rect,
            anchor,
            textX,
            leader: { x1: dot.cx, y1: dot.cy, x2, y2 },
          },
          v,
        };
    }
    if (best && !leaderCost) return best.p;
  }
  return best?.p ?? null;
}
