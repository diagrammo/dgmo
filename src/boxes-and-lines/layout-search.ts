// ============================================================
// Boxes and Lines — experimental "search" layout (behind a flag)
// ============================================================
//
// dagre placement + spline routing, with a multi-seed search over node
// orderings, scored on the actual spline geometry (curveBasis, sampled
// headlessly — no DOM) plus an optional stability term (drift from the
// previous layout). Picks the lowest combined-score ordering.
//
// Rationale: dagre placement reads better than orthogonal routing; crossings
// come from within-layer ordering, so we search orderings rather than reroute.
// Sync (dagre) — no ELK, no async.

import dagre from '@dagrejs/dagre';
import type { EdgeLabel, GraphLabel } from '@dagrejs/dagre';
import { layoutInPlace, type DagreInput } from '../utils/dagre-laid-out';
import { line as d3line, curveBasis } from 'd3-shape';
import type { ParsedBoxesAndLines, BLGroup } from './types';
import { NODE_WIDTH, NODE_HEIGHT } from './node-metrics';
import {
  computeNodeSize,
  type BLLayoutResult,
  type BLLayoutEdge,
} from './layout';
import { layeredCandidates } from './layout-layered';
import { groupedTierCandidates } from './layout-grouped';
import { clipEndpointsToNodes } from './edge-clip';
import { measureEdgeLabel, EDGE_LABEL_FONT_SIZE } from './label-placement';
import { measureText } from '../utils/text-measure';
import { tryStableCollapseLayout } from './layout-stable-collapse';
import { packUnlinkedMembers } from './pack-unlinked';
import { layoutRankdir } from './rankdir';
import { rankWithHints, applyRankOrder } from './rank-hints';

type Pt = { x: number; y: number };

// Default stability weight: combined = crossings + lambda · (meanDriftPx / 100).
// Only applies when previousPositions is supplied (re-layout on edit/collapse).
const DEFAULT_LAMBDA = 4;

// Adaptive escalation thresholds (see layoutBoxesAndLinesSearch). Only graphs
// whose base-budget badness is at least ESCALATE_THRESHOLD spend an extra seed
// batch; ESCALATE_MAX_N bounds it so huge graphs don't blow the time budget.
const ESCALATE_THRESHOLD = 4;
/** Fewest edgeless members a group needs before they wrap into a grid (#1974). */
const WRAP_MIN_ISOLATED = 4;
/** A frozen collapse layout may cover at most this multiple of a fresh
 *  layout's area (#1974). Measured 2026-11-13: an ordinary freeze (the
 *  stable-collapse fixture) runs ~2.8×; the owner's unreadable one ran 7.6×. */
const STABLE_COLLAPSE_MAX_WASTE = 4;
const ESCALATE_MAX_N = 45;
const ESCALATE_SEEDS = 18;
const ESCALATE_REFINE = 10;

// Deterministic cap on candidate GENERATION. A wall clock stood here until
// 2026-09-20 (`DEFAULT_SEARCH_BUDGET_MS = 5000`, with `opts.budgetMs` to
// override it) under a comment claiming it "can only fire on a pathological
// graph, never as a tuning knob that would make ordinary output
// machine-dependent". That was false, and #868 is the disproof: the 13-label
// OAUTH fixture in tests/boxes-and-lines-edge-labels.test.ts is an ordinary
// diagram, it runs the search TWICE (layout.ts's label-reserving relayout is a
// second search with its own clock), it needs ~2.5s a pass on an idle 8-core
// Linux box — and under that suite's own parallel load it crossed 5s and five
// labels that place on an idle machine came out sitting on node boxes, with no
// diagnostic anywhere. A clock inside the product makes the picture depend on
// how busy the machine was.
//
// So the bound counts WORK. One unit is one candidate placement on a graph of
// unit size; `place()` cost against size (nodes + edges), measured on an idle
// M4 on 2026-09-20 as the slope between 2 and 22 explicit configs, 3 runs each:
//
//   n=  4  e=  3   size=  7     0.26 ms per candidate
//   n=  7  e= 13   size= 20     5.23 ms   ← the OAUTH fixture of #868
//   n= 13  e= 14   size= 27     5.73 ms   ← gallery/boxes-and-lines.dgmo
//   n= 32  e= 45   size= 77    16.66 ms   ← the online-marketplace gauntlet
//   n= 57  e=135   size=192   134.92 ms   ← the largest diagram in the corpus
//
// cost / size^1.5 lands in 0.014–0.059 ms across that 27× spread of sizes, so
// size^1.5 is the weight; a linear weight is off by 19× over the same range.
// EDGE count is in `size` deliberately — the label-reserving relayout reserves
// a virtual node per labelled edge, which is what makes a 7-node diagram like
// OAUTH cost what a 27-element one does, and node count alone (which is all
// `seedCount` below reads) cannot see it.
//
// 36,000 units is the largest whole search any real diagram asks for: the
// marketplace wants 31 base configs plus 18 escalation seeds at size 77, which
// is 33,109. Every boxes-and-lines source in this repo's tests and gallery
// fixtures asks for at most 11,803, so the cap cannot move an ordinary picture
// — no snapshot shifted when it landed. The 192-element diagram asks for
// 50,540 and is cut to 13 of its 19 candidates, which is roughly where the 5s
// wall used to land, except now at the same place on every machine.
const SEARCH_WORK_CAP = 36_000;
// Floor, so a graph past anything we have seen still gets a full stage-2
// refine set (REFINE_K) rather than a single candidate. It only binds above
// size 330; the largest diagram in the corpus is 192.
const MIN_SEARCH_CANDIDATES = 6;

/**
 * The search's budget for a graph of `nodes` nodes and `edges` edges: how many
 * seed-shuffles to try (by node count, #981), and the most candidate
 * placements to attempt in all (SEARCH_WORK_CAP). The flowchart and state
 * search (`src/graph/layout.ts`, #1240) spends the same budget.
 */
export function searchBudget(
  nodes: number,
  edges: number
): { seeds: number; maxCandidates: number } {
  const seeds = nodes <= 22 ? 20 : nodes <= 35 ? 22 : 10;
  const size = Math.max(1, nodes + edges);
  return {
    seeds,
    maxCandidates: Math.max(
      MIN_SEARCH_CANDIDATES,
      Math.floor(SEARCH_WORK_CAP / Math.pow(size, 1.5))
    ),
  };
}

function rng(s: number) {
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(a: readonly T[], r: () => number): T[] {
  const x = a.slice();
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [x[i], x[j]] = [x[j]!, x[i]!];
  }
  return x;
}

// Sifting (#1135): after the search picks its winner, move one entry at a time
// to every other slot in its rank and keep a slot only on a strict drop in
// total badness — a local pass the seed-shuffles never make. An entry is a box
// or a bend of a long line (dagre's dummy node), and it moves only among its
// SIBLINGS (same rank, same parent group), so a group's band stays contiguous
// by construction. Every sift placement counts against the SAME running total
// as the pool and the escalation batch (`attempts` vs `maxCandidates`), so the
// search's work cap still bounds it: a diagram that spent its cap on candidates
// is not sifted at all. Deterministic: the cap is fixed before any placement.
const SIFT_MAX_SWEEPS = 4;

/** A within-rank ordering for one dagre run: each entry is a run of sibling
 *  entries (same rank, same parent) in cross-axis order, keyed by its sorted
 *  membership so a forced run can find it again. */
type OrderPlan = Map<string, string[]>;

type OrderNode = {
  rank?: number;
  order?: number;
  dummy?: string;
  edgeObj?: { v: string; w: string; name?: string };
  edgeLabel?: { forwardName?: string };
};
type OrderGraph = {
  nodes(): string[];
  node(v: string): OrderNode;
  isCompound(): boolean;
  parent(v: string): string | undefined | void;
};

/** An id for `v` that is the same in every run of one config: a box keeps its
 *  label; a line's bend is named by its line and rank (dagre's own dummy ids
 *  come from a global counter). Group borders and anything else: null. */
function siftId(
  v: string,
  nd: OrderNode,
  real: ReadonlySet<string>
): string | null {
  if (real.has(v)) return v;
  if ((nd.dummy === 'edge' || nd.dummy === 'edge-label') && nd.edgeObj) {
    const name = nd.edgeLabel?.forwardName ?? nd.edgeObj.name ?? '';
    return `\u0001${nd.edgeObj.v}\u0001${nd.edgeObj.w}\u0001${name}\u0001${nd.rank}`;
  }
  return null;
}

/** dagre `customOrder` body: record the sibling runs into `captured`, and
 *  where `forced` names a run, put its entries into that order using the same
 *  slots (group borders keep theirs). */
function applyOrderPlan(
  lg: OrderGraph,
  real: ReadonlySet<string>,
  forced: OrderPlan | undefined,
  captured: OrderPlan
): void {
  const runs = new Map<string, { v: string; id: string }[]>();
  for (const v of lg.nodes()) {
    const nd = lg.node(v);
    if (nd.rank === undefined) continue;
    const id = siftId(v, nd, real);
    if (id === null) continue;
    const parent = lg.isCompound() ? lg.parent(v) : undefined;
    const key = `${nd.rank}\u0000${parent ?? ''}`;
    let run = runs.get(key);
    if (!run) runs.set(key, (run = []));
    run.push({ v, id });
  }
  for (const run of runs.values()) {
    if (run.length < 2) continue;
    run.sort((a, b) => lg.node(a.v).order! - lg.node(b.v).order!);
    const ids = run.map((e) => e.id);
    const key = [...ids].sort().join('\u0000');
    const want = forced?.get(key);
    if (want) {
      const slots = run.map((e) => lg.node(e.v).order!);
      const byId = new Map(run.map((e) => [e.id, e.v]));
      want.forEach((id, i) => (lg.node(byId.get(id)!).order = slots[i]!));
    }
    captured.set(key, want ? [...want] : ids);
  }
}

const splineGen = d3line<Pt>()
  .x((d) => d.x)
  .y((d) => d.y)
  .curve(curveBasis);

// Path tokenizer for `flatten` — module-scope so it isn't recompiled per call.
// String.match with a /g regex is stateless (ignores lastIndex), so a shared
// instance is safe to reuse.
const PATH_TOKEN_RE = /[MLQC]|-?\d*\.?\d+(?:e-?\d+)?/gi;
// flatten an SVG path "d" (M/L/Q/C) into a polyline for crossing detection
function flatten(d: string): Pt[] {
  const toks = d.match(PATH_TOKEN_RE) ?? [];
  const pts: Pt[] = [];
  let i = 0,
    cx = 0,
    cy = 0,
    cmd = '';
  const num = () => parseFloat(toks[i++]!);
  const samp = (p0: Pt, c1: Pt, c2: Pt | null, p1: Pt) => {
    for (let t = 0; t <= 1; t += 0.12) {
      const u = 1 - t;
      if (c2)
        pts.push({
          x:
            u * u * u * p0.x +
            3 * u * u * t * c1.x +
            3 * u * t * t * c2.x +
            t * t * t * p1.x,
          y:
            u * u * u * p0.y +
            3 * u * u * t * c1.y +
            3 * u * t * t * c2.y +
            t * t * t * p1.y,
        });
      else
        pts.push({
          x: u * u * p0.x + 2 * u * t * c1.x + t * t * p1.x,
          y: u * u * p0.y + 2 * u * t * c1.y + t * t * p1.y,
        });
    }
  };
  while (i < toks.length) {
    const tk = toks[i]!;
    if (/[MLQC]/i.test(tk)) {
      cmd = tk;
      i++;
    }
    if (cmd === 'M' || cmd === 'L') {
      const x = num(),
        y = num();
      pts.push({ x, y });
      cx = x;
      cy = y;
    } else if (cmd === 'Q') {
      const c1 = { x: num(), y: num() },
        p1 = { x: num(), y: num() };
      samp({ x: cx, y: cy }, c1, null, p1);
      cx = p1.x;
      cy = p1.y;
    } else if (cmd === 'C') {
      const c1 = { x: num(), y: num() },
        c2 = { x: num(), y: num() },
        p1 = { x: num(), y: num() };
      samp({ x: cx, y: cy }, c1, c2, p1);
      cx = p1.x;
      cy = p1.y;
    } else i++;
  }
  return pts;
}
// Flattened edge polyline + its bbox. Building it requires an SVG-string
// round-trip (d3 spline → regex parse), so it's memoized per layout: every
// candidate is scored by countSplineCrossings + countEdgeOverlaps +
// countEdgeNodePierces, which would otherwise each re-flatten all edges.
type FlatPoly = { pts: Pt[]; x0: number; y0: number; x1: number; y1: number };
const FLAT_CACHE = new WeakMap<object, FlatPoly[]>();
function flatPolys(layout: BLLayoutResult): FlatPoly[] {
  const key = layout.edges as unknown as object;
  const hit = FLAT_CACHE.get(key);
  if (hit) return hit;
  const polys = layout.edges.map((e) => {
    const pts =
      e.points.length >= 2 ? flatten(splineGen(e.points as Pt[]) ?? '') : [];
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const p of pts) {
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    return { pts, x0, y0, x1, y1 };
  });
  FLAT_CACHE.set(key, polys);
  return polys;
}
function segPoint(p1: Pt, p2: Pt, p3: Pt, p4: Pt): Pt | null {
  const den = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(den) < 1e-9) return null;
  const t =
      ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / den,
    u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / den;
  return t > 0 && t < 1 && u > 0 && u < 1
    ? { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) }
    : null;
}

// trustworthy crossing count on the spline geometry: exclude intersections
// near a genuinely shared endpoint node; cluster near-duplicate hits.
// Exported so the playground + benchmark score with the SAME counter the
// engine optimizes against.
export function countSplineCrossings(
  layout: BLLayoutResult,
  /** Abort early once the running total exceeds this (the caller only needs to
   *  know X has passed the best-so-far badness — the exact value no longer
   *  matters). Returns a value > floor in that case; identical otherwise. */
  floor = Infinity
): number {
  const center = new Map<string, Pt>();
  for (const n of layout.nodes) center.set(n.label, { x: n.x, y: n.y });
  // collapsed group boxes are edge endpoints too (`__group_<label>`); without
  // them, edges meeting AT a collapsed box are miscounted as crossings.
  for (const g of layout.groups)
    if (g.collapsed) center.set('__group_' + g.label, { x: g.x, y: g.y });
  const polys = flatPolys(layout);
  const edges = layout.edges;
  const R2 = 34 * 34;
  let total = 0;
  for (let a = 0; a < polys.length; a++)
    for (let b = a + 1; b < polys.length; b++) {
      const A = polys[a]!,
        B = polys[b]!;
      if (A.pts.length < 2 || B.pts.length < 2) continue;
      if (A.x1 < B.x0 || B.x1 < A.x0 || A.y1 < B.y0 || B.y1 < A.y0) continue; // bbox disjoint
      const ea = edges[a]!,
        eb = edges[b]!;
      // Shared-endpoint centres (≤2) — inlined to avoid allocating a filter/map
      // array on every one of the O(E²) edge pairs.
      let sh0: Pt | undefined, sh1: Pt | undefined;
      if (ea.source === eb.source || ea.source === eb.target)
        sh0 = center.get(ea.source);
      if (ea.target === eb.source || ea.target === eb.target)
        sh1 = center.get(ea.target);
      const hits: Pt[] = [];
      const ap = A.pts,
        bp = B.pts;
      for (let i = 1; i < ap.length; i++) {
        const a0 = ap[i - 1]!,
          a1 = ap[i]!;
        const axMin = a0.x < a1.x ? a0.x : a1.x,
          axMax = a0.x > a1.x ? a0.x : a1.x,
          ayMin = a0.y < a1.y ? a0.y : a1.y,
          ayMax = a0.y > a1.y ? a0.y : a1.y;
        // segment outside B's whole bbox — no segment of B can cross it
        if (axMax < B.x0 || axMin > B.x1 || ayMax < B.y0 || ayMin > B.y1)
          continue;
        for (let j = 1; j < bp.length; j++) {
          const b0 = bp[j - 1]!,
            b1 = bp[j]!;
          // per-segment bbox reject — disjoint segments can't cross
          if (axMax < (b0.x < b1.x ? b0.x : b1.x)) continue;
          if ((b0.x > b1.x ? b0.x : b1.x) < axMin) continue;
          if (ayMax < (b0.y < b1.y ? b0.y : b1.y)) continue;
          if ((b0.y > b1.y ? b0.y : b1.y) < ayMin) continue;
          const p = segPoint(a0, a1, b0, b1);
          if (!p) continue;
          if (sh0 && (p.x - sh0.x) ** 2 + (p.y - sh0.y) ** 2 < R2) continue;
          if (sh1 && (p.x - sh1.x) ** 2 + (p.y - sh1.y) ** 2 < R2) continue;
          if (!hits.some((h) => (h.x - p.x) ** 2 + (h.y - p.y) ** 2 < 36))
            hits.push(p);
        }
      }
      total += hits.length;
      if (total > floor) return total; // can't win — stop counting
    }
  return total;
}

/**
 * Calls of the two geometry tests the search's cost grows with: point-to-segment
 * distance in the overlap scan, and point-in-box in the pierce scan. Read and
 * reset only by `tests/boxes-and-lines-search-growth.test.ts`, which asserts
 * how fast they grow with the diagram (#3526). Not re-exported by any barrel.
 */
export const geometryCallCounts = { pointSegDist: 0, pierceInside: 0 };

// squared distance from point p to segment a–b
function pointSegDist2(p: Pt, a: Pt, b: Pt): number {
  geometryCallCounts.pointSegDist++;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let qx = p.x - a.x,
    qy = p.y - a.y;
  if (len2 >= 1e-9) {
    let t = (qx * dx + qy * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    qx -= t * dx;
    qy -= t * dy;
  }
  return qx * qx + qy * qy;
}
// is p strictly within `dist` of the polyline? Squared compares and an early
// exit: this sits inside the O(E²·P²) overlap scan, where Math.hypot and a full
// min-scan were a quarter of all search time (#981).
function nearPoly(p: Pt, poly: FlatPoly, dist: number): boolean {
  if (
    p.x < poly.x0 - dist ||
    p.x > poly.x1 + dist ||
    p.y < poly.y0 - dist ||
    p.y > poly.y1 + dist
  )
    return false;
  const d2 = dist * dist,
    pts = poly.pts;
  if (pts.length <= SEG_GRID_MIN_PTS) {
    for (let i = 1; i < pts.length; i++)
      if (pointSegDist2(p, pts[i - 1]!, pts[i]!) < d2) return true;
    return false;
  }
  // Only the segments in a cell within `dist` of p can be within `dist` of it:
  // the nearest point of such a segment lies in one of those cells (#3526).
  const g = segGrid(poly);
  const tick = ++g.tick;
  const cx0 = Math.floor((p.x - dist) / SEG_CELL),
    cx1 = Math.floor((p.x + dist) / SEG_CELL),
    cy0 = Math.floor((p.y - dist) / SEG_CELL),
    cy1 = Math.floor((p.y + dist) / SEG_CELL);
  for (let cx = cx0; cx <= cx1; cx++)
    for (let cy = cy0; cy <= cy1; cy++) {
      const segs = g.cells.get(cx * SEG_KEY + cy);
      if (!segs) continue;
      for (const i of segs) {
        if (g.seen[i] === tick) continue;
        g.seen[i] = tick;
        if (pointSegDist2(p, pts[i - 1]!, pts[i]!) < d2) return true;
      }
    }
  return false;
}

// A uniform grid over one flattened polyline's segments, so the overlap scan
// tests a point against the segments near it, not every segment of every other
// edge: that scan made the search grow near the cube of the diagram (#3526).
const SEG_CELL = 32;
// Cell key = cx * SEG_KEY + cy; unique while |cy| < SEG_KEY / 2 (y within
// ±33M px, far past any canvas).
const SEG_KEY = 2 ** 21;
// A polyline this short is cheaper to scan than to index.
const SEG_GRID_MIN_PTS = 8;
type SegGrid = {
  /** Cell key → indices i of the segments pts[i-1]–pts[i] passing through it. */
  cells: Map<number, number[]>;
  /** Per segment, the query that last tested it — one test per query. */
  seen: Int32Array;
  tick: number;
};
const SEG_GRIDS = new WeakMap<FlatPoly, SegGrid>();
function segGrid(poly: FlatPoly): SegGrid {
  const hit = SEG_GRIDS.get(poly);
  if (hit) return hit;
  const cells = new Map<number, number[]>();
  const pts = poly.pts;
  const add = (x0: number, y0: number, x1: number, y1: number, i: number) => {
    const ax = Math.floor(Math.min(x0, x1) / SEG_CELL),
      bx = Math.floor(Math.max(x0, x1) / SEG_CELL),
      ay = Math.floor(Math.min(y0, y1) / SEG_CELL),
      by = Math.floor(Math.max(y0, y1) / SEG_CELL);
    for (let cx = ax; cx <= bx; cx++)
      for (let cy = ay; cy <= by; cy++) {
        const k = cx * SEG_KEY + cy;
        const list = cells.get(k);
        if (!list) cells.set(k, [i]);
        else if (list[list.length - 1] !== i) list.push(i);
      }
  };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!,
      b = pts[i]!;
    // Cut a long segment into pieces under half a cell, each indexed by its
    // own box, so a long diagonal does not claim its whole bounding box.
    const n = Math.max(
      1,
      Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (SEG_CELL / 2))
    );
    let px = a.x,
      py = a.y;
    for (let k = 1; k <= n; k++) {
      const qx = k === n ? b.x : a.x + ((b.x - a.x) * k) / n,
        qy = k === n ? b.y : a.y + ((b.y - a.y) * k) / n;
      add(px, py, qx, qy, i);
      px = qx;
      py = qy;
    }
  }
  const g: SegGrid = { cells, seen: new Int32Array(pts.length), tick: 0 };
  SEG_GRIDS.set(poly, g);
  return g;
}
type Rect = { x: number; y: number; w: number; h: number };
// distance from point p to an axis-aligned rectangle (0 if inside)
function pointRectDist(p: Pt, r: Rect): number {
  const dx = Math.max(r.x - r.w / 2 - p.x, 0, p.x - (r.x + r.w / 2));
  const dy = Math.max(r.y - r.h / 2 - p.y, 0, p.y - (r.y + r.h / 2));
  return Math.hypot(dx, dy);
}

/** A stretch where one edge runs ALONG another (within `dist`, for at least
 *  `minLen` of length) — i.e. two lines "stepping on" each other. Distinct from
 *  a true X-crossing (which is a momentary touch, not a sustained run). */
export interface OverlapRun {
  mid: Pt;
  length: number;
  pts: Pt[];
}

/**
 * Detect edge-overlap runs on the rendered spline geometry. Two edges sharing
 * an endpoint legitimately CONVERGE at that node's port — runs within `nodeClear`
 * of a shared node centre are excluded; only overlap along the open path counts.
 */
export function detectEdgeOverlaps(
  layout: BLLayoutResult,
  opts?: { dist?: number; minLen?: number; nodeClear?: number }
): OverlapRun[] {
  const dist = opts?.dist ?? 8;
  const minLen = opts?.minLen ?? 16;
  // Margin BEYOND the shared node's box that still counts as "converging to the
  // port" (excluded). Edges legitimately meet at a node — only overlap out in
  // the open, away from any shared node, is a real "stepping on another line".
  const nodeClear = opts?.nodeClear ?? 12;

  const rect = new Map<string, Rect>();
  for (const n of layout.nodes)
    rect.set(n.label, { x: n.x, y: n.y, w: n.width, h: n.height });
  for (const g of layout.groups)
    if (g.collapsed)
      rect.set('__group_' + g.label, {
        x: g.x,
        y: g.y,
        w: g.width,
        h: g.height,
      });

  const polys = flatPolys(layout);
  const edges = layout.edges;

  const runs: OverlapRun[] = [];
  for (let a = 0; a < polys.length; a++)
    for (let b = a + 1; b < polys.length; b++) {
      const A = polys[a]!,
        B = polys[b]!;
      if (A.pts.length < 2 || B.pts.length < 2) continue;
      if (
        A.x1 + dist < B.x0 ||
        B.x1 + dist < A.x0 ||
        A.y1 + dist < B.y0 ||
        B.y1 + dist < A.y0
      )
        continue;
      const ea = edges[a]!,
        eb = edges[b]!;
      // Shared-endpoint rects (≤2) — inlined to avoid a per-pair filter/map array.
      let shr0: Rect | undefined, shr1: Rect | undefined;
      if (ea.source === eb.source || ea.source === eb.target)
        shr0 = rect.get(ea.source);
      if (ea.target === eb.source || ea.target === eb.target)
        shr1 = rect.get(ea.target);
      // Walk A; accumulate contiguous "covered" runs (close to B, off any shared
      // node). A run counts once if it reaches minLen.
      let run: Pt[] = [];
      let runLen = 0;
      const flush = (): void => {
        if (runLen >= minLen && run.length >= 2)
          runs.push({
            mid: run[Math.floor(run.length / 2)]!,
            length: runLen,
            pts: run.slice(),
          });
        run = [];
        runLen = 0;
      };
      for (const p of A.pts) {
        const nearShared =
          (shr0 !== undefined && pointRectDist(p, shr0) < nodeClear) ||
          (shr1 !== undefined && pointRectDist(p, shr1) < nodeClear);
        const covered = !nearShared && nearPoly(p, B, dist);
        if (covered) {
          if (run.length)
            runLen += Math.hypot(
              p.x - run[run.length - 1]!.x,
              p.y - run[run.length - 1]!.y
            );
          run.push(p);
        } else flush();
      }
      flush();
    }
  return runs;
}

/** Count of edge-overlap runs — the "stepping on another line" metric. */
export function countEdgeOverlaps(
  layout: BLLayoutResult,
  opts?: { dist?: number; minLen?: number; nodeClear?: number }
): number {
  return detectEdgeOverlaps(layout, opts).length;
}

/** An edge routing THROUGH a node box it doesn't connect to. Counts as a
 *  crossing — the line is where it shouldn't be. */
export interface NodePierce {
  edgeIdx: number;
  node: string;
  pts: Pt[];
}

/**
 * Detect edges that pass through (substantially inside, by `inset`) the box of a
 * node that is NOT one of their endpoints. Endpoints — including collapsed group
 * boxes (`__group_<label>`) — are excluded; an edge legitimately meets those.
 */
/** Sample spacing a straight run is filled in at, so a pierce test that
 *  counts points inside a box sees a straight line through it — the
 *  flattened spline holds only the two ends of an `L` segment (#2062). */
const PIERCE_STEP = 4;
/** Grid cell the pierce scan files node boxes under (#3526). */
const PIERCE_CELL = 64;
function densify(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const b = pts[i]!;
    if (i > 0) {
      const a = pts[i - 1]!;
      const n = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / PIERCE_STEP);
      for (let k = 1; k < n; k++)
        out.push({
          x: a.x + ((b.x - a.x) * k) / n,
          y: a.y + ((b.y - a.y) * k) / n,
        });
    }
    out.push(b);
  }
  return out;
}

export function detectEdgeNodePierces(
  layout: BLLayoutResult,
  opts?: { inset?: number; minPts?: number }
): NodePierce[] {
  const inset = opts?.inset ?? 6;
  const minPts = opts?.minPts ?? 2;
  const rects: (Rect & { key: string })[] = [];
  for (const n of layout.nodes)
    rects.push({ key: n.label, x: n.x, y: n.y, w: n.width, h: n.height });
  for (const g of layout.groups)
    if (g.collapsed)
      rects.push({
        key: '__group_' + g.label,
        x: g.x,
        y: g.y,
        w: g.width,
        h: g.height,
      });
  const inside = (p: Pt, r: Rect): boolean => {
    geometryCallCounts.pierceInside++;
    return (
      Math.abs(p.x - r.x) < r.w / 2 - inset &&
      Math.abs(p.y - r.y) < r.h / 2 - inset
    );
  };
  // Each box's inset interior, filed under every grid cell it covers, so a
  // point is tested against the boxes in its own cell rather than every box —
  // every point against every box made this scan grow with the cube of the
  // diagram (#3526). A box whose interior is empty can hold no point.
  const cells = new Map<number, number[]>();
  rects.forEach((r, ri) => {
    const hw = r.w / 2 - inset,
      hh = r.h / 2 - inset;
    if (hw <= 0 || hh <= 0) return;
    const ax = Math.floor((r.x - hw) / PIERCE_CELL),
      bx = Math.floor((r.x + hw) / PIERCE_CELL),
      ay = Math.floor((r.y - hh) / PIERCE_CELL),
      by = Math.floor((r.y + hh) / PIERCE_CELL);
    for (let cx = ax; cx <= bx; cx++)
      for (let cy = ay; cy <= by; cy++) {
        const k = cx * SEG_KEY + cy;
        const list = cells.get(k);
        if (list) list.push(ri);
        else cells.set(k, [ri]);
      }
  });
  const out: NodePierce[] = [];
  const polys = flatPolys(layout);
  layout.edges.forEach((e, idx) => {
    if (e.points.length < 2) return;
    const own = (r: Rect & { key: string }): boolean =>
      r.key === e.source ||
      r.key === e.target ||
      '__group_' + r.key === e.source ||
      '__group_' + r.key === e.target;
    // Hits per box, each in the edge's own point order.
    const hitsBy = new Map<number, Pt[]>();
    for (const p of densify(polys[idx]!.pts)) {
      const list = cells.get(
        Math.floor(p.x / PIERCE_CELL) * SEG_KEY + Math.floor(p.y / PIERCE_CELL)
      );
      if (!list) continue;
      for (const ri of list) {
        const r = rects[ri]!;
        if (own(r) || !inside(p, r)) continue;
        const hits = hitsBy.get(ri);
        if (hits) hits.push(p);
        else hitsBy.set(ri, [p]);
      }
    }
    // Reported in box order, as a scan of every box would.
    for (const ri of [...hitsBy.keys()].sort((a, b) => a - b)) {
      const hits = hitsBy.get(ri)!;
      if (hits.length >= minPts)
        out.push({ edgeIdx: idx, node: rects[ri]!.key, pts: hits });
    }
  });
  return out;
}

/** Count of edges routing through unrelated node boxes — the "line going through
 *  a node" metric. */
export function countEdgeNodePierces(
  layout: BLLayoutResult,
  opts?: { inset?: number; minPts?: number }
): number {
  return detectEdgeNodePierces(layout, opts).length;
}

/**
 * Re-routed copy of a layout that bends edges AROUND any node box they pierce:
 * for each pierced (edge, node) it inserts a waypoint pushing the edge out past
 * the node, perpendicular to the edge, on the side it's already leaning. The
 * curveBasis spline then bows around the node instead of through it. Returned as
 * an ALTERNATIVE candidate — the caller keeps it only if total badness drops, so
 * a detour that trades a pierce for a crossing is simply rejected.
 */
/**
 * Trim every edge in `layout` back to its endpoint nodes' boundaries.
 *
 * Applied to the hand-rolled candidates only. The dagre candidates already
 * arrive clipped (dagre's own `intersectRect`) and re-clipping them would move
 * endpoints that are already correct, so they are deliberately left alone.
 * Returns the input unchanged when nothing needed trimming, so a caller can
 * still compare by identity.
 */
function clipLayoutEdgesToNodes(layout: BLLayoutResult): BLLayoutResult {
  const rectOf = new Map(
    layout.nodes.map((n) => [
      n.label,
      { x: n.x, y: n.y, w: n.width, h: n.height },
    ])
  );
  let changed = false;
  const edges = layout.edges.map((e) => {
    if (e.source === e.target) return e;
    const clipped = clipEndpointsToNodes(
      e.points,
      rectOf.get(e.source),
      rectOf.get(e.target)
    );
    if (clipped === e.points) return e;
    changed = true;
    return { ...e, points: clipped };
  });
  return changed ? { ...layout, edges } : layout;
}

export function deroutePierces(layout: BLLayoutResult): BLLayoutResult {
  const pierces = detectEdgeNodePierces(layout);
  if (!pierces.length) return layout;
  const rect = new Map<string, Rect>();
  for (const n of layout.nodes)
    rect.set(n.label, { x: n.x, y: n.y, w: n.width, h: n.height });
  for (const g of layout.groups)
    if (g.collapsed)
      rect.set('__group_' + g.label, {
        x: g.x,
        y: g.y,
        w: g.width,
        h: g.height,
      });
  const byEdge = new Map<number, string[]>();
  for (const p of pierces) {
    const arr = byEdge.get(p.edgeIdx);
    if (arr) arr.push(p.node);
    else byEdge.set(p.edgeIdx, [p.node]);
  }
  const edges = layout.edges.map((e, idx) => {
    const nodes = byEdge.get(idx);
    if (!nodes) return e;
    let pts: Pt[] = e.points.map((p) => ({ x: p.x, y: p.y }));
    for (const label of nodes) {
      const r = rect.get(label);
      if (r) pts = detourAround(pts, r);
    }
    return { ...e, points: pts };
  });
  return { ...layout, edges };
}

// Bend a waypoint polyline around a rectangle it passes through: find the
// segment whose closest point to the rect centre is nearest, and insert a
// waypoint there pushed out past the rect corner (+margin) on the leaning side.
function detourAround(pts: Pt[], r: Rect): Pt[] {
  if (pts.length < 2) return pts;
  const c = { x: r.x, y: r.y };
  let bestSeg = -1;
  let bestT = 0;
  let bestD = Infinity;
  let bestPt: Pt = pts[0]!;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!,
      b = pts[i + 1]!;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1e-9;
    let t = ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(q.x - c.x, q.y - c.y);
    if (d < bestD) {
      bestD = d;
      bestSeg = i;
      bestT = t;
      bestPt = q;
    }
  }
  if (bestSeg < 0) return pts;
  // push direction: away from rect centre, on the side the edge already leans;
  // if the closest point is dead-centre, pick the box's shorter axis to exit.
  let nx = bestPt.x - c.x;
  let ny = bestPt.y - c.y;
  if (Math.hypot(nx, ny) < 1) {
    if (r.w <= r.h) {
      nx = 1;
      ny = 0;
    } else {
      nx = 0;
      ny = 1;
    }
  }
  const nlen = Math.hypot(nx, ny) || 1;
  nx /= nlen;
  ny /= nlen;
  // Local edge direction (along the closest segment), for shaping a SMOOTH hump
  // around the node instead of a single spike: ease out → peak → ease back in.
  const a = pts[bestSeg]!,
    b = pts[bestSeg + 1]!;
  let ex = b.x - a.x,
    ey = b.y - a.y;
  const elen = Math.hypot(ex, ey) || 1;
  ex /= elen;
  ey /= elen;
  const clear = Math.hypot(r.w, r.h) / 2 + 18;
  const hw = Math.hypot(r.w, r.h) / 2; // hump half-width along the edge
  void bestT;
  const before = {
    x: bestPt.x - ex * hw + nx * clear * 0.5,
    y: bestPt.y - ey * hw + ny * clear * 0.5,
  };
  const peak = { x: c.x + nx * clear, y: c.y + ny * clear };
  const after = {
    x: bestPt.x + ex * hw + nx * clear * 0.5,
    y: bestPt.y + ey * hw + ny * clear * 0.5,
  };
  const out = pts.slice(0, bestSeg + 1);
  out.push(before, peak, after);
  out.push(...pts.slice(bestSeg + 1));
  return out;
}
/** Count of edges that come CLOSE to another edge without overlapping — lines
 *  that "almost touch". Runs within `near` px (but not already overlapping within
 *  `tight` px). Same shared-node exclusion as overlaps. */
export function countEdgeNearMiss(
  layout: BLLayoutResult,
  opts?: { near?: number; tight?: number; minLen?: number }
): number {
  const near = opts?.near ?? 14;
  const tight = opts?.tight ?? 8;
  const minLen = opts?.minLen ?? 18;
  const close = detectEdgeOverlaps(layout, { dist: near, minLen }).length;
  const over = detectEdgeOverlaps(layout, { dist: tight, minLen }).length;
  return Math.max(0, close - over);
}

// Renderer extends a parent group's box UPWARD by this label zone (mirrors
// GROUP_LABEL_ZONE in renderer.ts) — so the collision metric must use the
// RENDERED box, or near-touching parents read as fine when they actually overlap.
const GROUP_LABEL_ZONE = 32;
/** Mirrors GROUP_LABEL_FONT_SIZE in renderer.ts. */
const GROUP_TITLE_FONT_SIZE = 14;

/** Labels of GROUP boxes that touch/overlap a non-nested sibling group. Proper
 *  nesting (one box fully inside another) is excluded; only sibling/unrelated
 *  collisions count. Uses the RENDERED box (parent groups grow up by the label
 *  zone, which is what actually makes near-touching parents collide). */
export function detectGroupOverlaps(
  layout: BLLayoutResult,
  opts?: { margin?: number }
): string[] {
  const margin = opts?.margin ?? 4;
  const raw = layout.groups.map((g) => ({
    label: g.label,
    l: g.x - g.width / 2,
    r: g.x + g.width / 2,
    t: g.y - g.height / 2,
    b: g.y + g.height / 2,
  }));
  const contains = (
    outer: (typeof raw)[number],
    inner: (typeof raw)[number]
  ): boolean =>
    outer.l <= inner.l + margin &&
    outer.r >= inner.r - margin &&
    outer.t <= inner.t + margin &&
    outer.b >= inner.b - margin;
  const rend = raw.map((a, i) => {
    const parent = raw.some((b, j) => j !== i && contains(a, b));
    return parent ? { ...a, t: a.t - GROUP_LABEL_ZONE } : a;
  });
  const hit = new Set<string>();
  for (let i = 0; i < raw.length; i++)
    for (let j = i + 1; j < raw.length; j++) {
      if (contains(raw[i]!, raw[j]!) || contains(raw[j]!, raw[i]!)) continue; // nesting
      const a = rend[i]!,
        b = rend[j]!;
      const dx = Math.max(a.l - b.r, b.l - a.r);
      const dy = Math.max(a.t - b.b, b.t - a.b);
      if (Math.max(dx, dy) < margin) {
        hit.add(raw[i]!.label);
        hit.add(raw[j]!.label);
      }
    }
  return [...hit];
}

/** Count of group-box collisions (pairs touching/overlapping). */
export function countGroupOverlaps(
  layout: BLLayoutResult,
  opts?: { margin?: number }
): number {
  const margin = opts?.margin ?? 4;
  const raw = layout.groups.map((g) => ({
    l: g.x - g.width / 2,
    r: g.x + g.width / 2,
    t: g.y - g.height / 2,
    b: g.y + g.height / 2,
  }));
  const contains = (
    outer: (typeof raw)[number],
    inner: (typeof raw)[number]
  ): boolean =>
    outer.l <= inner.l + margin &&
    outer.r >= inner.r - margin &&
    outer.t <= inner.t + margin &&
    outer.b >= inner.b - margin;
  const rend = raw.map((a, i) => {
    const parent = raw.some((b, j) => j !== i && contains(a, b));
    return parent ? { ...a, t: a.t - GROUP_LABEL_ZONE } : a;
  });
  let count = 0;
  for (let i = 0; i < raw.length; i++)
    for (let j = i + 1; j < raw.length; j++) {
      if (contains(raw[i]!, raw[j]!) || contains(raw[j]!, raw[i]!)) continue;
      const a = rend[i]!,
        b = rend[j]!;
      const dx = Math.max(a.l - b.r, b.l - a.r);
      const dy = Math.max(a.t - b.b, b.t - a.b);
      if (Math.max(dx, dy) < margin) count++;
    }
  return count;
}

// How far (px) a drawn edge must reach inside a group's box before it counts as
// passing through it — an edge skimming the frame is not a pass-through. The
// layout-engine study (#1221) counted at the same depth.
const FOREIGN_GROUP_MIN_DEPTH = 12;
// The same depth for a stable collapse's straight segments (#2061). Twelve
// lets a segment cut a frame's corner unbent, and a straight line across a
// corner reads as running through the group; the rubric counts from 2.
const STABLE_BEND_MIN_DEPTH = 2;

// Group label → every endpoint key the group holds, at any depth: member node
// labels plus the `__group_` key of the group and each group nested in it. A
// child absent from `groups` may be a collapsed sub-group, whose edges now end
// on its `__group_` box, so both spellings are kept for every child.
const HOLDINGS_CACHE = new WeakMap<object, Map<string, Set<string>>>();
function groupHoldings(groups: readonly BLGroup[]): Map<string, Set<string>> {
  const hit = HOLDINGS_CACHE.get(groups);
  if (hit) return hit;
  const byLabel = new Map(groups.map((g) => [g.label, g]));
  const memo = new Map<string, Set<string>>();
  const walk = (label: string, seen: Set<string>): Set<string> => {
    const done = memo.get(label);
    if (done) return done;
    const out = new Set<string>(['__group_' + label]);
    const g = byLabel.get(label);
    if (!g || seen.has(label)) return out;
    seen.add(label);
    for (const c of g.children) {
      out.add(c);
      out.add('__group_' + c);
      if (byLabel.has(c)) for (const k of walk(c, seen)) out.add(k);
    }
    memo.set(label, out);
    return out;
  };
  for (const g of groups) walk(g.label, new Set());
  HOLDINGS_CACHE.set(groups, memo);
  return memo;
}

// Whether segment a→b enters the OPEN rect [l, r] × [t, b] (Liang–Barsky).
// Touching an edge or a corner does not count.
function segmentEntersRect(
  a: Pt,
  b: Pt,
  l: number,
  t: number,
  r: number,
  bot: number
): boolean {
  let t0 = 0,
    t1 = 1;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q > 0;
    const u = q / p;
    if (p < 0) {
      if (u >= t1) return false;
      if (u > t0) t0 = u;
    } else {
      if (u <= t0) return false;
      if (u < t1) t1 = u;
    }
    return true;
  };
  return (
    clip(-dx, a.x - l) &&
    clip(dx, r - a.x) &&
    clip(-dy, a.y - t) &&
    clip(dy, bot - a.y) &&
    t0 < t1
  );
}

/**
 * How far a layout's cross-axis order strays from source order (#1887): the
 * number of pairs drawn in the reverse of their declaration order. Two kinds of
 * pair count. Sibling groups (same parent, or both top level) whose rank-axis
 * extents overlap, so one stacks beside the other. And nodes in the same rank
 * (same rank-axis centre) with the same direct group, or both ungrouped. The
 * search uses it only to break a badness tie — it never trades a crossing for
 * source order.
 */
export function countOrderInversions(
  layout: BLLayoutResult,
  parsed: Pick<ParsedBoxesAndLines, 'nodes' | 'groups' | 'direction'>
): number {
  const isTB = parsed.direction === 'TB';
  const rankC = (p: { x: number; y: number }) => (isTB ? p.y : p.x);
  const crossC = (p: { x: number; y: number }) => (isTB ? p.x : p.y);
  let inv = 0;

  const groupIdx = new Map(parsed.groups.map((g, i) => [g.label, i]));
  const parentOf = new Map(
    parsed.groups.map((g) => [g.label, g.parentGroup ?? ''])
  );
  const gs = layout.groups
    .filter((g) => groupIdx.has(g.label))
    .sort((a, b) => groupIdx.get(a.label)! - groupIdx.get(b.label)!);
  for (let i = 0; i < gs.length; i++)
    for (let j = i + 1; j < gs.length; j++) {
      const a = gs[i]!,
        b = gs[j]!;
      if (parentOf.get(a.label) !== parentOf.get(b.label)) continue;
      const ha = (isTB ? a.height : a.width) / 2;
      const hb = (isTB ? b.height : b.width) / 2;
      if (Math.abs(rankC(a) - rankC(b)) >= ha + hb) continue;
      if (crossC(b) < crossC(a)) inv++;
    }

  const nodeIdx = new Map(parsed.nodes.map((n, i) => [n.label, i]));
  const directGroup = new Map<string, string>();
  for (const g of parsed.groups)
    for (const c of g.children) directGroup.set(c, g.label);
  const ns = layout.nodes
    .filter((n) => nodeIdx.has(n.label))
    .sort((a, b) => nodeIdx.get(a.label)! - nodeIdx.get(b.label)!);
  for (let i = 0; i < ns.length; i++)
    for (let j = i + 1; j < ns.length; j++) {
      const a = ns[i]!,
        b = ns[j]!;
      if (Math.abs(rankC(a) - rankC(b)) > 0.5) continue;
      if (directGroup.get(a.label) !== directGroup.get(b.label)) continue;
      if (crossC(b) < crossC(a)) inv++;
    }
  return inv;
}

/**
 * Count of (edge, group) pairs where the edge's drawn path passes through an
 * expanded group box that holds neither of its endpoints — reaching more than
 * `minDepth` px inside it. An edge leaving its own group, or any enclosing
 * group, is legitimate and never counted. Collapsed group boxes are left to
 * `countEdgeNodePierces`, which treats them as nodes. `groups` is the parsed
 * group list the layout was made from — it says which nodes each group holds.
 */
export function countForeignGroupCrossings(
  layout: BLLayoutResult,
  groups: readonly BLGroup[],
  opts?: { minDepth?: number }
): number {
  return detectForeignGroupCrossings(layout, groups, opts).length;
}

// The (edge index, group label) pairs `countForeignGroupCrossings` counts.
function detectForeignGroupCrossings(
  layout: BLLayoutResult,
  groups: readonly BLGroup[],
  opts?: { minDepth?: number }
): { edgeIdx: number; group: string }[] {
  const d = opts?.minDepth ?? FOREIGN_GROUP_MIN_DEPTH;
  const boxes = layout.groups.filter((g) => !g.collapsed);
  if (boxes.length === 0) return [];
  const holdings = groupHoldings(groups);
  const polys = flatPolys(layout);
  const out: { edgeIdx: number; group: string }[] = [];
  layout.edges.forEach((e, idx) => {
    const poly = polys[idx]!;
    if (poly.pts.length < 2) return;
    for (const g of boxes) {
      const held = holdings.get(g.label);
      if (!held || held.has(e.source) || held.has(e.target)) continue;
      const l = g.x - g.width / 2 + d,
        r = g.x + g.width / 2 - d,
        t = g.y - g.height / 2 + d,
        b = g.y + g.height / 2 - d;
      // `!(<)` also skips a box dagre left unsized (NaN), e.g. an empty group.
      if (!(l < r) || !(t < b)) continue;
      if (poly.x1 <= l || poly.x0 >= r || poly.y1 <= t || poly.y0 >= b)
        continue;
      for (let i = 0; i + 1 < poly.pts.length; i++)
        if (segmentEntersRect(poly.pts[i]!, poly.pts[i + 1]!, l, t, r, b)) {
          out.push({ edgeIdx: idx, group: g.label });
          break;
        }
    }
  });
  return out;
}

/** Polyline length of `pts`. */
function pathLength(pts: readonly Pt[]): number {
  let d = 0;
  for (let k = 1; k < pts.length; k++)
    d += Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y);
  return d;
}

/**
 * Re-routed copy of a layout that bends each edge around every expanded group
 * box it runs through while holding neither of its endpoints — the pairs
 * `countForeignGroupCrossings` counts (#1839). Same smooth hump as
 * `deroutePierces`, sized to the group box. Returned as an ALTERNATIVE
 * candidate: the caller keeps it only if badness drops, so a detour that trades
 * the group pass for a crossing is rejected. Returns the input unchanged when
 * no edge passes through a foreign group.
 */
export function derouteForeignGroups(
  layout: BLLayoutResult,
  groups: readonly BLGroup[]
): BLLayoutResult {
  const passes = detectForeignGroupCrossings(layout, groups);
  if (!passes.length) return layout;
  const rect = new Map<string, Rect>();
  for (const g of layout.groups)
    if (!g.collapsed)
      rect.set(g.label, { x: g.x, y: g.y, w: g.width, h: g.height });
  const byEdge = new Map<number, string[]>();
  for (const p of passes) {
    const arr = byEdge.get(p.edgeIdx);
    if (arr) arr.push(p.group);
    else byEdge.set(p.edgeIdx, [p.group]);
  }
  const edges = layout.edges.map((e, idx) => {
    const labels = byEdge.get(idx);
    if (!labels) return e;
    let pts: Pt[] = e.points.map((p) => ({ x: p.x, y: p.y }));
    for (const label of labels) {
      const r = rect.get(label);
      if (r) pts = detourAroundBox(pts, r) ?? detourAround(pts, r);
    }
    return { ...e, points: pts };
  });
  return { ...layout, edges };
}

// Stable collapse routes every edge as one straight border-to-border segment,
// so an arrow between two boxes on either side of an expanded group runs
// straight through it (#1975, rule 2). Bend those edges around the group one
// at a time, keeping each bend only when it lowers the foreign-group passes and
// adds no crossing, overlap, pierce or group collision. One edge at a time,
// because a bend that clears one group can cross the next edge's line.
//
// An edge through two groups is offered three bends: around both, and around
// each alone (#2061). The bend around both often crosses another line where
// the bend around just one does not, and clearing one group of two still
// lowers the count. `minDepth` is how deep a pass must reach to count; the
// stable path passes a small one, so a straight segment clipping a frame's
// corner is bent too.
function bendAroundForeignGroups(
  layout: BLLayoutResult,
  groups: readonly BLGroup[],
  opts?: { minDepth?: number; capDetour?: ReadonlySet<number> }
): BLLayoutResult {
  const depth = opts?.minDepth ?? FOREIGN_GROUP_MIN_DEPTH;
  const passes = detectForeignGroupCrossings(layout, groups, {
    minDepth: depth,
  });
  if (!passes.length) return layout;
  const rect = new Map<string, Rect>();
  for (const g of layout.groups)
    if (!g.collapsed)
      rect.set(g.label, { x: g.x, y: g.y, w: g.width, h: g.height });
  const byEdge = new Map<number, string[]>();
  for (const p of passes) {
    const arr = byEdge.get(p.edgeIdx);
    if (arr) arr.push(p.group);
    else byEdge.set(p.edgeIdx, [p.group]);
  }
  const bend = (pts0: readonly Pt[], labels: readonly string[]): Pt[] => {
    let pts: Pt[] = pts0.map((p) => ({ x: p.x, y: p.y }));
    for (const label of labels) {
      const r = rect.get(label);
      if (r) pts = detourAroundBox(pts, r) ?? detourAround(pts, r);
    }
    return pts;
  };
  const bad = (l: BLLayoutResult) =>
    countSplineCrossings(l) +
    countEdgeOverlaps(l) +
    countEdgeNodePierces(l) +
    countGroupOverlaps(l);
  const foreignOf = (l: BLLayoutResult) =>
    countForeignGroupCrossings(l, groups, { minDepth: depth });
  let cur = layout;
  let curForeign = foreignOf(cur);
  let curBad = bad(cur);
  for (const [idx, labels] of [...byEdge].sort((a, b) => a[0] - b[0])) {
    const e = cur.edges[idx]!;
    const options =
      labels.length > 1 ? [labels, ...labels.map((l) => [l])] : [labels];
    let pick: { next: BLLayoutResult; foreign: number; bad: number } | null =
      null;
    // `capDetour` (the frozen collapse path, #3372): the arrows already bent
    // off a box (bendFrozenPierces). Bent again here, one runs no longer than
    // DETOUR_RATIO × its chord unless the old route already did (rubric rule
    // 5). Under dagre 3.1.5 box-office's Middleware (folded) → ScheduleQueue,
    // once bent off a box, swung round [Ticketing Core] at 1.5× its chord.
    const maxLen = opts?.capDetour?.has(idx)
      ? Math.max(
          DETOUR_RATIO *
            Math.hypot(
              e.points[e.points.length - 1]!.x - e.points[0]!.x,
              e.points[e.points.length - 1]!.y - e.points[0]!.y
            ),
          pathLength(e.points)
        )
      : Infinity;
    for (const ls of options) {
      const pts = bend(e.points, ls);
      if (pathLength(pts) > maxLen) continue;
      const edges = cur.edges.slice();
      edges[idx] = { ...e, points: pts };
      const next = { ...cur, edges };
      const foreign = foreignOf(next);
      if (foreign >= (pick?.foreign ?? curForeign)) continue;
      const b = bad(next);
      if (b > curBad) continue;
      pick = { next, foreign, bad: b };
    }
    if (pick) {
      cur = pick.next;
      curForeign = pick.foreign;
      curBad = pick.bad;
    }
  }
  return cur;
}

/** Longest a cross-unit arrow may run against its chord (#2062, rubric
 *  rule 5) before a straight route is tried. */
const DETOUR_RATIO = 1.3;

/** Arrows between two top-level units (an outermost group, or a box in no
 *  group), at least one of them a group, that dagre routed far around — a long edge whose dummy chain sat
 *  across the flow from both ends (#2062, rubric rule 5). Each is redrawn
 *  centre to centre, clipped to its boxes, one at a time, and kept only when
 *  that adds no crossing, overlap, pierce, group collision or foreign-group
 *  pass. Edges ending on a group frame are left alone. */
function straightenDetours(
  layout: BLLayoutResult,
  groups: readonly BLGroup[]
): BLLayoutResult {
  const groupOf = new Map<string, string>();
  const parentOf = new Map<string, string | undefined>();
  for (const g of groups) {
    parentOf.set(g.label, g.parentGroup);
    for (const c of g.children) groupOf.set(c, g.label);
  }
  const unit = (label: string): string => {
    let g = groupOf.get(label);
    if (g === undefined) return label;
    while (parentOf.get(g) !== undefined) g = parentOf.get(g)!;
    return '__group_' + g;
  };
  const node = new Map(layout.nodes.map((n) => [n.label, n]));
  const len = (pts: readonly Pt[]): number => {
    let d = 0;
    for (let i = 1; i < pts.length; i++)
      d += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    return d;
  };
  const bad = (l: BLLayoutResult) =>
    countSplineCrossings(l) +
    countEdgeOverlaps(l) +
    countEdgeNodePierces(l) +
    countGroupOverlaps(l);
  const foreignOf = (l: BLLayoutResult) =>
    countForeignGroupCrossings(l, groups);
  let cur = layout;
  let curBad: number | undefined;
  let curForeign: number | undefined;
  for (let idx = 0; idx < cur.edges.length; idx++) {
    const e = cur.edges[idx]!;
    const s = node.get(e.source);
    const t = node.get(e.target);
    if (!s || !t || e.points.length < 3) continue;
    const [us, ut] = [unit(e.source), unit(e.target)];
    if (us === ut || !(us.startsWith('__group_') || ut.startsWith('__group_')))
      continue;
    const p = e.points;
    const chord = Math.hypot(
      p[p.length - 1]!.x - p[0]!.x,
      p[p.length - 1]!.y - p[0]!.y
    );
    if (!(chord > 0) || len(p) <= DETOUR_RATIO * chord) continue;
    const edges = cur.edges.slice();
    edges[idx] = {
      ...e,
      points: [
        { x: s.x, y: s.y },
        { x: t.x, y: t.y },
      ],
    };
    const next = clipLayoutEdgesToNodes({ ...cur, edges });
    curBad ??= bad(cur);
    curForeign ??= foreignOf(cur);
    const b = bad(next);
    if (b > curBad) continue;
    const f = foreignOf(next);
    if (f > curForeign) continue;
    cur = next;
    curBad = b;
    curForeign = f;
  }
  return cur;
}

// How far outside a group box a detour runs.
const GROUP_DETOUR_MARGIN = 16;

// Route a waypoint polyline around a box instead of through it: where it first
// enters the box (grown by the margin) and where it last leaves, keep those two
// boundary points and walk the box's perimeter between them the shorter way,
// through its corners. curveBasis then rounds the corners into a gentle arc
// that hugs the box. Null when the waypoints themselves never cross the
// boundary twice (only the smoothed curve clips the box) — the caller then
// falls back to the hump.
function detourAroundBox(
  pts: Pt[],
  r: Rect,
  m = GROUP_DETOUR_MARGIN
): Pt[] | null {
  const l = r.x - r.w / 2 - m,
    rt = r.x + r.w / 2 + m,
    t = r.y - r.h / 2 - m,
    b = r.y + r.h / 2 + m;
  const inside = (p: Pt): boolean => p.x > l && p.x < rt && p.y > t && p.y < b;
  // Where segment a→c crosses the boundary, as a fraction along it; the
  // smallest when `first`, else the largest.
  const cross = (a: Pt, c: Pt, first: boolean): number | null => {
    const hits: number[] = [];
    const dx = c.x - a.x,
      dy = c.y - a.y;
    const tryAt = (u: number): void => {
      if (!(u >= 0 && u <= 1)) return;
      const x = a.x + u * dx,
        y = a.y + u * dy;
      if (x >= l - 1e-6 && x <= rt + 1e-6 && y >= t - 1e-6 && y <= b + 1e-6)
        hits.push(u);
    };
    if (dx !== 0) {
      tryAt((l - a.x) / dx);
      tryAt((rt - a.x) / dx);
    }
    if (dy !== 0) {
      tryAt((t - a.y) / dy);
      tryAt((b - a.y) / dy);
    }
    if (!hits.length) return null;
    return first ? Math.min(...hits) : Math.max(...hits);
  };
  const at = (a: Pt, c: Pt, u: number): Pt => ({
    x: a.x + u * (c.x - a.x),
    y: a.y + u * (c.y - a.y),
  });
  if (pts.length < 2 || inside(pts[0]!) || inside(pts[pts.length - 1]!))
    return null;
  let i = -1;
  let entry: Pt | null = null;
  for (let k = 0; k + 1 < pts.length && i < 0; k++) {
    const u = cross(pts[k]!, pts[k + 1]!, true);
    if (u !== null) {
      i = k;
      entry = at(pts[k]!, pts[k + 1]!, u);
    }
  }
  let j = -1;
  let exit: Pt | null = null;
  for (let k = pts.length - 2; k >= 0 && j < 0; k--) {
    const u = cross(pts[k]!, pts[k + 1]!, false);
    if (u !== null) {
      j = k;
      exit = at(pts[k]!, pts[k + 1]!, u);
    }
  }
  if (!entry || !exit || j < i) return null;
  if (Math.hypot(exit.x - entry.x, exit.y - entry.y) < 1) return null;
  // Perimeter position, clockwise from the top-left corner.
  const W = rt - l,
    H = b - t,
    P = 2 * (W + H);
  const pos = (p: Pt): number => {
    const dl = Math.abs(p.x - l),
      dr = Math.abs(p.x - rt),
      dt = Math.abs(p.y - t),
      db = Math.abs(p.y - b);
    const min = Math.min(dl, dr, dt, db);
    if (min === dt) return p.x - l;
    if (min === dr) return W + (p.y - t);
    if (min === db) return W + H + (rt - p.x);
    return 2 * W + H + (b - p.y);
  };
  const corners: [number, Pt][] = [
    [0, { x: l, y: t }],
    [W, { x: rt, y: t }],
    [W + H, { x: rt, y: b }],
    [2 * W + H, { x: l, y: b }],
  ];
  const s0 = pos(entry),
    s1 = pos(exit);
  const cw = (s1 - s0 + P) % P;
  const way: Pt[] = [];
  if (cw <= P - cw) {
    for (const [cp, c] of [
      ...corners,
      ...corners.map(([q, c2]) => [q + P, c2] as [number, Pt]),
    ])
      if (cp > s0 && cp < s0 + cw) way.push(c);
  } else {
    const ccw = P - cw;
    for (const [cp, c] of [
      ...corners.map(([q, c2]) => [q - P, c2] as [number, Pt]),
      ...corners,
    ].reverse())
      if (cp < s0 && cp > s0 - ccw) way.push(c);
  }
  // Drop the boundary point on either side when the path can reach its first
  // (last) corner straight from the waypoint before (after) it without
  // entering the box — no doubling back along a side.
  const clears = (a: Pt, c: Pt): boolean =>
    !segmentEntersRect(a, c, l + 1, t + 1, rt - 1, b - 1);
  const before = pts[i]!,
    after = pts[j + 1]!;
  const path: Pt[] = [];
  if (!way.length || !clears(before, way[0]!)) path.push(entry);
  path.push(...way);
  if (!way.length || !clears(way[way.length - 1]!, after)) path.push(exit);
  // Pin each corner with a waypoint either side of it, so curveBasis rounds
  // the corner tightly instead of cutting across the box's own corner.
  const pinned: Pt[] = [];
  const all = [before, ...path, after];
  for (let k = 1; k + 1 < all.length; k++) {
    const c = all[k]!;
    if (!way.includes(c)) {
      pinned.push(c);
      continue;
    }
    const toward = (q: Pt): Pt => {
      const len = Math.hypot(q.x - c.x, q.y - c.y);
      const u = len > 0 ? Math.min(2 * m, len / 2) / len : 0;
      return { x: c.x + (q.x - c.x) * u, y: c.y + (q.y - c.y) * u };
    };
    pinned.push(toward(all[k - 1]!), c, toward(all[k + 1]!));
  }
  return [...pts.slice(0, i + 1), ...pinned, ...pts.slice(j + 1)];
}

/**
 * Separated copy of a layout that pushes overlapping TOP-LEVEL group bands apart
 * along the cross-axis. dagre's compound layout sometimes wedges a small group
 * into a too-tight channel between two others (the multi-cloud On-Prem box lands
 * in AWS's label zone). Translating each top-level group rigidly along the
 * cross-axis preserves every node's rank/column, so the only thing that changes
 * is the gap between bands. Member nodes + nested sub-group boxes move by their
 * band's delta; edge waypoints blend smoothly between their endpoints' deltas
 * (intra-band edges keep their shape exactly; cross-band edges ease across).
 *
 * Returned as an ALTERNATIVE candidate — the caller keeps it only if total
 * badness drops, so a separation that introduces a crossing/pierce is rejected.
 * Fully-expanded graphs only (skips when any group is collapsed).
 */
export function separateGroupBands(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines
): BLLayoutResult {
  if (layout.groups.some((g) => g.collapsed)) return layout;
  if (countGroupOverlaps(layout) === 0) return layout;

  // Resolve each group label to its top-level ancestor (walk parentGroup).
  const parentOf = new Map<string, string | undefined>();
  for (const g of parsed.groups) parentOf.set(g.label, g.parentGroup);
  const topOf = (label: string): string => {
    let cur = label;
    const seen = new Set<string>();
    for (;;) {
      const p = parentOf.get(cur);
      if (!p || seen.has(p)) return cur;
      seen.add(cur);
      cur = p;
    }
  };
  const topLabels = parsed.groups
    .filter((g) => !g.parentGroup)
    .map((g) => g.label);
  if (topLabels.length < 2) return layout;

  // Each node's top-level group (a node sits in exactly one leaf group).
  const nodeTop = new Map<string, string>();
  for (const g of parsed.groups)
    for (const child of g.children)
      if (!parsed.groups.some((gg) => gg.label === child))
        nodeTop.set(child, topOf(g.label));

  // Cross-axis: LR stacks bands vertically (Y); TB stacks them horizontally (X).
  // The label zone always extends a parent's box upward (Y), so it only lands on
  // the cross-axis for LR — for TB this pass can still separate plain X overlaps.
  const axis: 'x' | 'y' = parsed.direction === 'TB' ? 'x' : 'y';
  const boxByLabel = new Map(layout.groups.map((g) => [g.label, g]));

  // Rendered cross-interval per top-level group (label zone folded in on Y).
  type Band = { label: string; lo: number; hi: number; c: number };
  const bands: Band[] = topLabels.map((label) => {
    const g = boxByLabel.get(label)!;
    const half = (axis === 'y' ? g.height : g.width) / 2;
    let lo = (axis === 'y' ? g.y : g.x) - half;
    const hi = (axis === 'y' ? g.y : g.x) + half;
    // A top-level group with children is a parent → its rendered box grows up.
    const isParent = parsed.groups.some((c) => c.parentGroup === label);
    if (axis === 'y' && isParent) lo -= GROUP_LABEL_ZONE;
    return { label, lo, hi, c: (lo + hi) / 2 };
  });
  bands.sort((a, b) => a.c - b.c);

  // 1D block-merge (PAV) separation: keep each band's centre as close to where
  // it is as possible, subject to a minimum gap between consecutive bands.
  const GAP = 16;
  const half = bands.map((b) => (b.hi - b.lo) / 2);
  const off: number[] = [0];
  for (let i = 1; i < bands.length; i++)
    off[i] = off[i - 1]! + half[i - 1]! + GAP + half[i]!;
  const desired = bands.map((b, i) => b.c - off[i]!);
  type Blk = { pos: number; count: number; sum: number; first: number };
  const blocks: Blk[] = [];
  for (let i = 0; i < bands.length; i++) {
    let blk: Blk = { pos: desired[i]!, count: 1, sum: desired[i]!, first: i };
    while (blocks.length && blocks[blocks.length - 1]!.pos >= blk.pos) {
      const prev = blocks.pop()!;
      const count = prev.count + blk.count;
      const sum = prev.sum + blk.sum;
      blk = { pos: sum / count, count, sum, first: prev.first };
    }
    blocks.push(blk);
  }
  const newC = new Array<number>(bands.length);
  for (const blk of blocks)
    for (let k = 0; k < blk.count; k++)
      newC[blk.first + k] = blk.pos + off[blk.first + k]!;

  // Delta per top-level group; bail if nothing actually moves.
  const delta = new Map<string, number>();
  let moved = false;
  bands.forEach((b, i) => {
    const d = newC[i]! - b.c;
    delta.set(b.label, d);
    if (Math.abs(d) > 0.5) moved = true;
  });
  if (!moved) return layout;

  return translateTopGroups(layout, parsed, delta);
}

/** Copy of a layout with each top-level group (members, nested frames and
 *  group-incident arrow ends) moved across the flow by its `delta`. Arrow
 *  waypoints blend between their two ends' deltas, so an arrow inside one
 *  group keeps its shape and one between groups eases across. The canvas is
 *  re-measured over the moved content. */
function translateTopGroups(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines,
  delta: ReadonlyMap<string, number>
): BLLayoutResult {
  const parentOf = new Map<string, string | undefined>();
  for (const g of parsed.groups) parentOf.set(g.label, g.parentGroup);
  const topOf = (label: string): string => {
    let cur = label;
    const seen = new Set<string>();
    for (;;) {
      const p = parentOf.get(cur);
      if (!p || seen.has(p)) return cur;
      seen.add(cur);
      cur = p;
    }
  };
  const nodeTop = new Map<string, string>();
  for (const g of parsed.groups)
    for (const child of g.children)
      if (!parsed.groups.some((gg) => gg.label === child))
        nodeTop.set(child, topOf(g.label));
  const axis: 'x' | 'y' = parsed.direction === 'TB' ? 'x' : 'y';
  const nodeDelta = (label: string): number => {
    // Group-incident edge endpoints carry the group's gid, not a node label.
    if (label.startsWith('__group_'))
      return delta.get(topOf(label.slice('__group_'.length))) ?? 0;
    const top = nodeTop.get(label);
    return top ? (delta.get(top) ?? 0) : 0;
  };
  const shift = (p: Pt, d: number): Pt =>
    axis === 'y' ? { x: p.x, y: p.y + d } : { x: p.x + d, y: p.y };

  const nodes = layout.nodes.map((n) => {
    const d = nodeDelta(n.label);
    return d
      ? { ...n, ...(axis === 'y' ? { y: n.y + d } : { x: n.x + d }) }
      : n;
  });
  const groups = layout.groups.map((g) => {
    const d = delta.get(topOf(g.label)) ?? 0;
    return d
      ? { ...g, ...(axis === 'y' ? { y: g.y + d } : { x: g.x + d }) }
      : g;
  });
  const edges = layout.edges.map((e) => {
    const ds = nodeDelta(e.source);
    const dt = nodeDelta(e.target);
    if (!ds && !dt) return e;
    const N = e.points.length;
    const points = e.points.map((p, i) => {
      const f = N > 1 ? i / (N - 1) : 0;
      return shift(p, ds * (1 - f) + dt * f);
    });
    return { ...e, points };
  });

  // Recompute canvas bbox (+ margin) over the shifted content.
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const acc = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const n of nodes) {
    acc(n.x - n.width / 2, n.y - n.height / 2);
    acc(n.x + n.width / 2, n.y + n.height / 2);
  }
  for (const g of groups) {
    acc(g.x - g.width / 2, g.y - g.height / 2 - GROUP_LABEL_ZONE);
    acc(g.x + g.width / 2, g.y + g.height / 2);
  }
  for (const e of edges) for (const p of e.points) acc(p.x, p.y);
  const M = 40;
  const sx = M - minX,
    sy = M - minY;
  const reshift = sx !== 0 || sy !== 0;
  return {
    nodes: reshift
      ? nodes.map((n) => ({ ...n, x: n.x + sx, y: n.y + sy }))
      : nodes,
    groups: reshift
      ? groups.map((g) => ({ ...g, x: g.x + sx, y: g.y + sy }))
      : groups,
    edges: reshift
      ? edges.map((e) => ({
          ...e,
          points: e.points.map((p) => ({ x: p.x + sx, y: p.y + sy })),
        }))
      : edges,
    width: maxX - minX + 2 * M,
    height: maxY - minY + 2 * M,
  };
}

// Fast crossing estimate for RANKING candidates: straight segments on raw
// waypoints (no curveBasis flatten) + bbox pruning + early-out per pair.
// ~10× cheaper than countSplineCrossings; topology-equivalent for ranking.
function segCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const d1x = p2.x - p1.x,
    d1y = p2.y - p1.y,
    d2x = p4.x - p3.x,
    d2y = p4.y - p3.y;
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / den;
  const s = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / den;
  return t > 0.001 && t < 0.999 && s > 0.001 && s < 0.999;
}
function countCrossingsFast(layout: BLLayoutResult): number {
  const E = layout.edges.filter((e) => e.points.length >= 2);
  const bb = E.map((e) => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const p of e.points) {
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    return { x0, y0, x1, y1 };
  });
  let count = 0;
  for (let i = 0; i < E.length; i++)
    for (let j = i + 1; j < E.length; j++) {
      const A = E[i]!,
        B = E[j]!;
      if (
        A.source === B.source ||
        A.source === B.target ||
        A.target === B.source ||
        A.target === B.target
      )
        continue;
      const a = bb[i]!,
        b = bb[j]!;
      if (a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue;
      const pa = A.points,
        pb = B.points;
      let hit = false;
      for (let ai = 0; ai < pa.length - 1 && !hit; ai++)
        for (let bi = 0; bi < pb.length - 1; bi++) {
          if (segCross(pa[ai]!, pa[ai + 1]!, pb[bi]!, pb[bi + 1]!)) {
            hit = true;
            break;
          }
        }
      if (hit) count++;
    }
  return count;
}
function meanDrift(
  layout: BLLayoutResult,
  prev: ReadonlyMap<string, Pt> | undefined
): number {
  if (!prev?.size) return 0;
  let sum = 0,
    n = 0;
  for (const node of layout.nodes) {
    const p = prev.get(node.label);
    if (p) {
      sum += Math.hypot(node.x - p.x, node.y - p.y);
      n++;
    }
  }
  return n ? sum / n : 0;
}
// total edge length — positioning tiebreaker (shorter/straighter reads better)
function edgeLength(layout: BLLayoutResult): number {
  let total = 0;
  for (const e of layout.edges)
    for (let i = 1; i < e.points.length; i++)
      total += Math.hypot(
        e.points[i]!.x - e.points[i - 1]!.x,
        e.points[i]!.y - e.points[i - 1]!.y
      );
  return total;
}

/** One dagre candidate configuration (ranker × spacing × optional shuffle
 *  seed). Exposed so layout.ts can re-run just the winning stage-1 candidate
 *  family with `reserveEdgeLabels` instead of regenerating the whole seed
 *  pool (the label reservation is the only thing that changed). */
export interface BLSearchConfig {
  ranker: NonNullable<GraphLabel['ranker']>;
  nodesep: number;
  ranksep: number;
  seed?: number;
}

/** The search's terminal failure: every candidate choked AND so did the plain
 *  fallback, with and without reserved label space. There is no layout to
 *  return, so this throws — but it throws something that says which diagram and
 *  which configuration ran out of options, because the geometry error the
 *  placement engine raises names neither and is what made a red suite indict a
 *  different, passing test each run (#644).
 *
 *  🔴 The original error is carried as `cause`, never spliced into the message:
 *  it is the engine's internal wording, it reads as if the diagram were
 *  malformed when it is not, and a message is the one part of this a user sees.
 */
function layoutFailure(
  parsed: ParsedBoxesAndLines,
  cfg: BLSearchConfig,
  reservedLabelSpace: boolean,
  cause: unknown
): Error {
  const which = parsed.title
    ? `boxes-and-lines diagram "${parsed.title}"`
    : 'untitled boxes-and-lines diagram';
  const shape =
    `${parsed.nodes.length} boxes, ${parsed.edges.length} lines, ` +
    `${parsed.groups.length} groups, direction ${parsed.direction}`;
  const config =
    `ranker ${cfg.ranker}, nodesep ${cfg.nodesep}, ranksep ${cfg.ranksep}` +
    (reservedLabelSpace ? ', retried without reserved label space' : '');
  return new Error(
    `Could not lay out the ${which} (${shape}). Every candidate arrangement ` +
      `failed, and so did the fallback (${config}).`,
    { cause }
  );
}

/** Natural frame padding dagre leaves around a group's contents (measured
 *  2026-11-13: 30 each side, 35 top and bottom; `bl-rubric.ts` rule 6). */
const FRAME_PAD_X = 30;
const FRAME_PAD_Y = 35;
/** Slack past the natural padding a side may keep before it is trimmed —
 *  so a frame dagre already sized naturally is left exactly as it was. */
const FRAME_SLACK = 4;
/** Room either side of an expanded group's centred title. */
const FRAME_TITLE_PAD = 16;

/** Shrinks each expanded group frame to its contents plus the natural
 *  padding (#2062 rule 6). Dagre gives stacked compound nodes one shared
 *  width, so a one-box group under a wide one inherits the wide frame. Only
 *  a side with slack past the padding moves, never outward, and the title
 *  keeps its width. Innermost groups go first, so a parent fits the
 *  already-tightened child. Mutates `groups`. */
export function tightenGroupFrames(
  nodes: readonly {
    label: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }[],
  groups: BLLayoutResult['groups'][number][],
  parsedGroups: readonly BLGroup[],
  originalGroups?: readonly BLGroup[]
): void {
  const parentOf = new Map<string, string | undefined>();
  for (const pg of [...(originalGroups ?? []), ...parsedGroups])
    parentOf.set(pg.label, pg.parentGroup);
  const depth = (label: string): number => {
    let d = 0;
    for (let p = parentOf.get(label); p !== undefined; p = parentOf.get(p)) d++;
    return d;
  };
  const byLabel = new Map(groups.map((gr) => [gr.label, gr]));
  const nodeByLabel = new Map(nodes.map((n) => [n.label, n]));
  const order = parsedGroups
    .filter((pg) => byLabel.get(pg.label) && !byLabel.get(pg.label)!.collapsed)
    .sort((a, b) => depth(b.label) - depth(a.label));
  for (const pg of order) {
    const fr = byLabel.get(pg.label)!;
    const inside: { x: number; y: number; width: number; height: number }[] =
      [];
    for (const c of pg.children) {
      const n = nodeByLabel.get(c);
      if (n) inside.push(n);
    }
    for (const gr of groups)
      if (gr.label !== pg.label && parentOf.get(gr.label) === pg.label)
        inside.push(gr);
    if (inside.length === 0) continue;
    const cl = Math.min(...inside.map((r) => r.x - r.width / 2));
    const cr = Math.max(...inside.map((r) => r.x + r.width / 2));
    const ct = Math.min(...inside.map((r) => r.y - r.height / 2));
    const cb = Math.max(...inside.map((r) => r.y + r.height / 2));
    let l = fr.x - fr.width / 2;
    let r = fr.x + fr.width / 2;
    let t = fr.y - fr.height / 2;
    let b = fr.y + fr.height / 2;
    const [ol, or] = [l, r];
    if (cl - l > FRAME_PAD_X + FRAME_SLACK) l = cl - FRAME_PAD_X;
    if (r - cr > FRAME_PAD_X + FRAME_SLACK) r = cr + FRAME_PAD_X;
    if (ct - t > FRAME_PAD_Y + FRAME_SLACK) t = ct - FRAME_PAD_Y;
    if (b - cb > FRAME_PAD_Y + FRAME_SLACK) b = cb + FRAME_PAD_Y;
    const title =
      measureText(pg.label, GROUP_TITLE_FONT_SIZE, { bold: true }) +
      2 * FRAME_TITLE_PAD;
    if (r - l < title) {
      // Grow back toward the old sides, centred on the contents.
      const mid = (cl + cr) / 2;
      l = Math.max(ol, Math.min(l, mid - title / 2));
      r = Math.min(or, Math.max(r, mid + title / 2));
      if (r - l < title) {
        const need = title - (r - l);
        const roomL = l - ol;
        const takeL = Math.min(roomL, need);
        l -= takeL;
        r = Math.min(or, r + need - takeL);
      }
    }
    Object.assign(fr, {
      x: (l + r) / 2,
      y: (t + b) / 2,
      width: r - l,
      height: b - t,
    });
  }
}

/** A frozen collapse layout keeps the expanded routes, so an arrow that
 *  now reaches a pill can run through a box in its way (#2062, rubric rule
 *  4). Bend those round the box, kept only on a strict badness drop that
 *  adds no foreign-group pass (rule 2): all at
 *  once first, then one arrow at a time, since bending every arrow together
 *  can trade the pierces for a crossing that one arrow alone would not add.
 *  Each arrow tries the general detour, and its own line and the straight
 *  line between its ends bent round each box in turn at each clearance. */
// What a line through a box costs against a crossing when a frozen collapse
// layout is re-bent. A line through a box reads as an arrow to it; a
// crossing reads as a crossing.
const FROZEN_PIERCE_WEIGHT = 2;

function bendFrozenPierces(
  layout: BLLayoutResult,
  groups: readonly BLGroup[]
): BLLayoutResult {
  const bad = (l: BLLayoutResult) =>
    countSplineCrossings(l) +
    countEdgeOverlaps(l) +
    FROZEN_PIERCE_WEIGHT * countEdgeNodePierces(l) +
    countGroupOverlaps(l);
  const foreign = (l: BLLayoutResult) =>
    countForeignGroupCrossings(l, groups, { minDepth: STABLE_BEND_MIN_DEPTH });
  const holds = groupHoldings(groups);
  let cur = layout;
  let curBad = bad(cur);
  let curForeign = foreign(cur);
  const keep = (next: BLLayoutResult): void => {
    const b = bad(next);
    if (b >= curBad) return;
    const f = foreign(next);
    if (f > curForeign) return;
    [cur, curBad, curForeign] = [next, b, f];
  };
  const dp = deroutePierces(cur);
  if (dp !== cur) keep(dp);
  const pierced = [
    ...new Set(detectEdgeNodePierces(cur).map((q) => q.edgeIdx)),
  ];
  for (const idx of pierced) {
    const e = cur.edges[idx]!;
    if (e.points.length < 2) continue;
    const ends = new Set([e.source, e.target]);
    const variants: Pt[][] = [];
    const single = deroutePierces(cur).edges[idx];
    if (single && single !== e) variants.push([...single.points]);
    const bases: Pt[][] = [
      [...e.points],
      [e.points[0]!, e.points[e.points.length - 1]!],
    ];
    for (const margin of REROUTE_MARGINS)
      for (const base of bases) {
        let pts = base;
        for (let k = 0; k < REROUTE_BENDS; k++) {
          const hit = firstBoxHit(pts, cur.nodes, ends);
          if (!hit) break;
          const bent = detourAroundBox(pts, hit, margin);
          if (!bent) break;
          pts = bent;
        }
        if (pts !== base) variants.push(pts);
      }
    // A bend may not cut across a group the arrow neither leaves nor enters,
    // even at a corner the depth allowance above would forgive — unless the
    // arrow's own line already cuts across that group (#3372). Lines may pass
    // through other groups (owner, #3371), so a bend that only keeps such a
    // pass adds none. Under dagre 3.1.5 box-office's BoxOffice → Ticketing
    // Core (folded) runs straight up through Wallet and across [Ingress], and
    // every bend round Wallet still crosses [Ingress], so all were refused.
    const cuts = (pts: readonly Pt[], g: (typeof cur.groups)[number]) =>
      pts.some(
        (p, k) =>
          k > 0 &&
          segmentEntersRect(
            pts[k - 1]!,
            p,
            g.x - g.width / 2,
            g.y - g.height / 2,
            g.x + g.width / 2,
            g.y + g.height / 2
          )
      );
    const foreignFrames = cur.groups.filter(
      (g) =>
        !g.collapsed &&
        !holds.get(g.label)?.has(e.source) &&
        !holds.get(g.label)?.has(e.target) &&
        !cuts(e.points, g)
    );
    const cutsForeign = (pts: Pt[]) => foreignFrames.some((g) => cuts(pts, g));
    for (const pts of variants) {
      if (cutsForeign(pts)) continue;
      const edges = cur.edges.slice();
      edges[idx] = { ...e, points: pts };
      keep({ ...cur, edges });
    }
  }
  return cur;
}

/** A group's unlinked boxes fill its grid's holes (#2062, rubric rule 4):
 *  `packUnlinkedMembers` moves them, the frames shrink to the packed
 *  contents, and the result is kept only when it adds no crossing, overlap,
 *  pierce, group collision or foreign-group pass. A box named by a layout
 *  hint stays where the hint put it. */
function packGroupHoles(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines,
  originalGroups?: readonly BLGroup[]
): BLLayoutResult {
  const pinned = new Set<string>([
    ...(parsed.sameRank ?? []).flat(),
    ...(parsed.rankOrder ?? []).flat(),
    ...(parsed.invisibleEdges ?? []).flatMap((e) => [e.source, e.target]),
  ]);
  const packed = packUnlinkedMembers(
    layout,
    parsed.groups,
    parsed.direction !== 'TB',
    pinned
  );
  if (packed === layout) return layout;
  tightenGroupFrames(
    packed.nodes,
    packed.groups as BLLayoutResult['groups'][number][],
    parsed.groups,
    originalGroups
  );
  // An arrow clipped to a frame that just shrank would end in empty space.
  const ends = new Set(layout.edges.flatMap((e) => [e.source, e.target]));
  for (const [i, f] of layout.groups.entries()) {
    if (!ends.has(`__group_${f.label}`) && !ends.has(f.label)) continue;
    const q = packed.groups[i]!;
    if (
      q.x !== f.x ||
      q.y !== f.y ||
      q.width !== f.width ||
      q.height !== f.height
    )
      return layout;
  }
  const bad = (l: BLLayoutResult) =>
    countSplineCrossings(l) +
    countEdgeOverlaps(l) +
    countEdgeNodePierces(l) +
    countGroupOverlaps(l);
  if (bad(packed) > bad(layout)) return layout;
  if (
    countForeignGroupCrossings(packed, parsed.groups) >
    countForeignGroupCrossings(layout, parsed.groups)
  )
    return layout;
  return packed;
}

/** Top-level frames that share no side with another top-level frame
 *  (rubric rule 7), within ALIGN_TOL. */
function unalignedTopGroups(
  layout: BLLayoutResult,
  groups: readonly BLGroup[]
): string[] {
  const tops = groups.filter((g) => !g.parentGroup).map((g) => g.label);
  const frames = layout.groups.filter(
    (f) => !f.collapsed && tops.includes(f.label)
  );
  if (frames.length < 2) return [];
  const sides = (f: (typeof frames)[number]) => [
    f.y - f.height / 2,
    f.y + f.height / 2,
    f.x - f.width / 2,
    f.x + f.width / 2,
  ];
  return frames
    .filter((f) => {
      const a = sides(f);
      return !frames.some(
        (o) =>
          o !== f && sides(o).some((v, i) => Math.abs(v - a[i]!) <= ALIGN_TOL)
      );
    })
    .map((f) => f.label);
}

const ALIGN_TOL = 1;
// Clear space an aligned frame must keep from every box and frame it does
// not hold.
const ALIGN_CLEARANCE = 16;

const REROUTE_BENDS = 3;

/** The first box (not `skip`) that segment chain `pts` enters. */
function firstBoxHit(
  pts: readonly Pt[],
  nodes: BLLayoutResult['nodes'],
  skip: ReadonlySet<string>
): Rect | undefined {
  for (const n of nodes) {
    if (skip.has(n.label)) continue;
    const [l, t] = [n.x - n.width / 2, n.y - n.height / 2];
    const [r, b] = [n.x + n.width / 2, n.y + n.height / 2];
    if (
      pts.some((p, k) => k > 0 && segmentEntersRect(pts[k - 1]!, p, l, t, r, b))
    )
      return { x: n.x, y: n.y, w: n.width, h: n.height };
  }
  return undefined;
}

/** Re-route every arrow with exactly one end inside `moved`, which a rigid
 *  move left bent for where the frame used to be. Each takes the first of:
 *  a straight line between its ends' centres, that line bent round the box
 *  it runs into, or the blended route it already has. Clipped to the boxes. */
function rerouteMovedEdges(
  layout: BLLayoutResult,
  moved: ReadonlySet<string>,
  margin: number
): BLLayoutResult {
  const centre = new Map<string, Pt>();
  for (const n of layout.nodes) centre.set(n.label, { x: n.x, y: n.y });
  for (const g of layout.groups) {
    centre.set('__group_' + g.label, { x: g.x, y: g.y });
    if (!centre.has(g.label)) centre.set(g.label, { x: g.x, y: g.y });
  }
  const edges = layout.edges.map((e) => {
    if (moved.has(e.source) === moved.has(e.target)) return e;
    const s = centre.get(e.source);
    const t = centre.get(e.target);
    if (!s || !t) return e;
    const ends = new Set([e.source, e.target]);
    // Bend round each box in the way in turn, a few at most.
    let pts: Pt[] = [s, t];
    for (let tries = 0; tries <= REROUTE_BENDS; tries++) {
      const hit = firstBoxHit(pts, layout.nodes, ends);
      if (!hit) return { ...e, points: pts };
      const bent =
        tries < REROUTE_BENDS ? detourAroundBox(pts, hit, margin) : null;
      if (!bent) break;
      pts = bent;
    }
    return e;
  });
  return clipLayoutEdgesToNodes({ ...layout, edges });
}

// Clearances a moved arrow is bent round a box at, tried in turn: the
// usual one first, then a wider one that keeps off a detour already there.
const REROUTE_MARGINS = [GROUP_DETOUR_MARGIN, 2 * GROUP_DETOUR_MARGIN];

/** Routes for the arrows a frame move bent (`shifted`, one end in `mine`).
 *  The pierce count lets a line graze a box by its inset, so a moved arrow
 *  may touch no box but its own two ends: each takes its re-route, else the
 *  blended route, else there is no answer. While the total is still above
 *  `floor`, single arrows go back to the blended route when that helps. */
function routeMovedEdges(
  shifted: BLLayoutResult,
  mine: ReadonlySet<string>,
  margin: number,
  floor: number,
  bad: (l: BLLayoutResult) => number
): { l: BLLayoutResult; b: number } | undefined {
  const rerouted = rerouteMovedEdges(shifted, mine, margin);
  const grazes = (e: BLLayoutResult['edges'][number]) =>
    firstBoxHit(e.points, shifted.nodes, new Set([e.source, e.target])) !==
    undefined;
  const moving = shifted.edges.flatMap((e, i) =>
    mine.has(e.source) !== mine.has(e.target) ? [i] : []
  );
  const edges = rerouted.edges.slice();
  for (const i of moving)
    if (grazes(edges[i]!)) {
      if (grazes(shifted.edges[i]!)) return undefined;
      edges[i] = shifted.edges[i]!;
    }
  let l: BLLayoutResult = { ...rerouted, edges };
  let b = bad(l);
  for (const i of moving) {
    if (b <= floor) break;
    if (l.edges[i] === shifted.edges[i] || grazes(shifted.edges[i]!)) continue;
    const es = l.edges.slice();
    es[i] = shifted.edges[i]!;
    const alt = { ...l, edges: es };
    const ab = bad(alt);
    if (ab < b) {
      l = alt;
      b = ab;
    }
  }
  return { l, b };
}

/** Sibling frames share an edge (#2062, rubric rule 7). For a top-level
 *  frame that lines up with no other, one top-level frame (it, or a
 *  neighbour) moves across the flow, rigidly with its contents, until its
 *  near or far side meets the same side of the other. Moving across the flow
 *  keeps every box's rank. The smallest move wins, and one is kept only when
 *  the unaligned count drops, the moved frame stays clear of everything it
 *  does not hold, and it adds no crossing, overlap, pierce, group collision
 *  or foreign-group pass. The caller judges labels, and keeps a collapse
 *  toggled in place off this path so it still moves nothing. */
export function alignSiblingFrames(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines
): BLLayoutResult {
  const flowX = parsed.direction !== 'TB';
  const bad = (l: BLLayoutResult) =>
    countSplineCrossings(l) +
    countEdgeOverlaps(l) +
    countEdgeNodePierces(l) +
    countGroupOverlaps(l);
  const foreign = (l: BLLayoutResult) =>
    countForeignGroupCrossings(l, parsed.groups);
  const holds = groupHoldings(parsed.groups);
  const tops = new Set(
    parsed.groups.filter((g) => !g.parentGroup).map((g) => g.label)
  );
  const zoneOf = (label: string) =>
    parsed.groups.some((c) => c.parentGroup === label) ? GROUP_LABEL_ZONE : 0;
  const span = (f: BLLayoutResult['groups'][number]): [number, number] =>
    flowX
      ? [f.y - f.height / 2, f.y + f.height / 2]
      : [f.x - f.width / 2, f.x + f.width / 2];
  let cur = layout;
  let curUnaligned = unalignedTopGroups(cur, parsed.groups);
  for (const label of [...curUnaligned]) {
    if (!curUnaligned.includes(label)) continue;
    const frameOf = (l: string) => cur.groups.find((g) => g.label === l)!;
    const others = cur.groups.filter(
      (o) => o.label !== label && !o.collapsed && tops.has(o.label)
    );
    // Either this frame moves to meet another, or another moves to meet it.
    const moves: { mover: string; d: number }[] = [];
    const [lo, hi] = span(frameOf(label));
    for (const o of others) {
      const [olo, ohi] = span(o);
      moves.push(
        { mover: label, d: olo - lo },
        { mover: label, d: ohi - hi },
        { mover: o.label, d: lo - olo },
        { mover: o.label, d: hi - ohi }
      );
    }
    const ordered = moves
      .filter((m) => Math.abs(m.d) > ALIGN_TOL)
      .sort((p, q) => Math.abs(p.d) - Math.abs(q.d));
    let curBad: number | undefined;
    let curForeign: number | undefined;
    for (const { mover, d } of ordered) {
      const f = frameOf(mover);
      const mine = holds.get(mover) ?? new Set<string>();
      const [cx, cy] = flowX ? [f.x, f.y + d] : [f.x + d, f.y];
      const l = cx - f.width / 2 - ALIGN_CLEARANCE;
      const r = cx + f.width / 2 + ALIGN_CLEARANCE;
      const t = cy - f.height / 2 - zoneOf(mover) - ALIGN_CLEARANCE;
      const b = cy + f.height / 2 + ALIGN_CLEARANCE;
      const hits = (q: {
        x: number;
        y: number;
        width: number;
        height: number;
      }) =>
        q.x + q.width / 2 > l &&
        q.x - q.width / 2 < r &&
        q.y + q.height / 2 > t &&
        q.y - q.height / 2 < b;
      if (cur.nodes.some((n) => !mine.has(n.label) && hits(n))) continue;
      if (
        cur.groups.some(
          (g) => g.label !== mover && !mine.has(g.label) && hits(g)
        )
      )
        continue;
      const shifted = clipLayoutEdgesToNodes(
        translateTopGroups(cur, parsed, new Map([[mover, d]]))
      );
      curBad ??= bad(cur);
      let best: { l: BLLayoutResult; b: number } | undefined;
      for (const margin of REROUTE_MARGINS) {
        const got = routeMovedEdges(shifted, mine, margin, curBad, bad);
        if (got && (!best || got.b < best.b)) best = got;
        if (best && best.b <= curBad) break;
      }
      if (!best || best.b > curBad) continue;
      const un = unalignedTopGroups(best.l, parsed.groups);
      if (un.length >= curUnaligned.length) continue;
      curForeign ??= foreign(cur);
      if (foreign(best.l) > curForeign) continue;
      cur = best.l;
      curUnaligned = un;
      break;
    }
  }
  return cur;
}

export async function layoutBoxesAndLinesSearch(
  parsed: ParsedBoxesAndLines,
  collapseInfo?: {
    collapsedChildCounts: Map<string, number>;
    originalGroups: readonly BLGroup[];
  },
  opts?: {
    hideDescriptions?: boolean;
    previousPositions?: ReadonlyMap<string, Pt>;
    /** Number of seed orderings to search (default: adaptive by node count). */
    seeds?: number;
    /** Stability weight (default 4). */
    lambda?: number;
    /** How many top candidates to re-rank with the exact counter (default 6). */
    refineK?: number;
    /** Run the sifting pass on the dagre winner (default true; #1135). */
    sift?: boolean;
    /** Progress hook for the interactive path. When provided, the search yields
     *  to a macrotask after each candidate so the host UI can paint a progress
     *  indicator. Omit it (CLI/export) and the search runs straight through with
     *  no added latency. */
    onProgress?: (done: number, total: number, phase: string) => void;
    /** Last-resort label legibility: reserve dagre label space for every labeled
     *  edge so the layout opens a gap wide enough for the (wrapped) label. Only
     *  set by layout.ts when steps 1–2 left a label overlapping a node box. */
    reserveEdgeLabels?: boolean;
    /** Restrict the dagre candidate pool to exactly these configs. Set by the
     *  label-reserving relayout (layout.ts) so it re-lays-out only the top
     *  candidates from the first search instead of regenerating every seed.
     *  Also skips adaptive escalation (the pool IS the chosen family). */
    configs?: readonly BLSearchConfig[];
    /** Receives the top-ranked candidate configs (the stage-1 refine set, plus
     *  the escalation refine set when it runs) once the search completes. */
    onTopConfigs?: (configs: BLSearchConfig[]) => void;
    /** Interactive collapse stability: when a group is collapsed and
     *  `previousPositions` fully covers the surviving nodes, skip the placement
     *  search — freeze every node, anchor the pill at its members' previous
     *  bounding-box centre, and slide far-side content in to close the vacated
     *  gap. Falls back to the normal search when coverage is incomplete or the
     *  frozen layout would overlap. Opt-in (app preview path). */
    stableCollapse?: boolean;
    /** Fixed box sizes by label, over the computed ones. Set only by the
     *  per-group sub-layout (#2001, layout.ts): its placeholder box stands in
     *  for a group laid out on its own axis, at that sub-layout's size. */
    sizeOverrides?: ReadonlyMap<string, { width: number; height: number }>;
  }
): Promise<BLLayoutResult> {
  const hideDescriptions = opts?.hideDescriptions ?? false;
  const reserveEdgeLabels = opts?.reserveEdgeLabels ?? false;
  const onProgress = opts?.onProgress;
  // Yield to a macrotask (lets the browser repaint between heavy placements);
  // no-op when there's no progress observer so non-interactive callers pay
  // nothing.
  const tick = onProgress
    ? (): Promise<void> => new Promise<void>((r) => setTimeout(r))
    : (): undefined => undefined;
  // Yielding is only worth its cost once a search is genuinely slow. A typical
  // diagram finishes its whole candidate pool in tens of ms; yielding (a
  // setTimeout, clamped to ~4ms/turn in browsers) after every one of ~90
  // candidates would turn a 30ms layout into ~1s — all to flash a throbber that
  // never shows (the app only reveals it after 150ms). So we suppress yields
  // until the search has burned through a budget, then throttle them: fast
  // diagrams run flat-out, only truly heavy ones cede the main thread to paint.
  const YIELD_AFTER_MS = 150;
  const YIELD_EVERY_MS = 30;
  const searchStart = performance.now();
  let lastYield = searchStart;
  // 🔴 `searchStart` is the YIELD throttle's clock and nothing else's. It used
  // to be the generation deadline's too — one clock for the whole search — and
  // that deadline is gone (see SEARCH_WORK_CAP). Yielding only decides when the
  // main thread is ceded to paint, so it changes latency and never the layout;
  // never hang anything that picks candidates off this clock again.

  // collapsed group labels (shown as plain boxes) — mirrors the ELK path
  const collapsedGroupLabels = new Set<string>();
  if (collapseInfo) {
    const missing = new Set<string>();
    for (const og of collapseInfo.originalGroups)
      if (!parsed.groups.some((g) => g.label === og.label))
        missing.add(og.label);
    for (const label of missing) {
      const og = collapseInfo.originalGroups.find((g) => g.label === label);
      const parent = og?.parentGroup;
      if (!parent || !missing.has(parent)) collapsedGroupLabels.add(label);
    }
  }

  // node sizes (computeNodeSize + uniform-height pass) — identical to ELK path
  const sizes = new Map<string, { width: number; height: number }>();
  let maxDescH = 0;
  for (const node of parsed.nodes) {
    const s = computeNodeSize(
      hideDescriptions ? { ...node, description: [] } : node,
      parsed.showValues !== false
    );
    sizes.set(node.label, s);
    if (!hideDescriptions && node.description && node.description.length > 0)
      maxDescH = Math.max(maxDescH, s.height);
  }
  if (maxDescH > 0)
    for (const node of parsed.nodes)
      if (node.description && node.description.length > 0) {
        const s = sizes.get(node.label)!;
        sizes.set(node.label, { width: s.width, height: maxDescH });
      }
  for (const [label, s] of opts?.sizeOverrides ?? []) sizes.set(label, s);

  const gid = (label: string) => `__group_${label}`;
  const rankdir = layoutRankdir(parsed);

  // Interactive collapse: freeze-and-anchor fast path (see layout-stable-collapse).
  if (
    opts?.stableCollapse &&
    collapseInfo &&
    collapsedGroupLabels.size > 0 &&
    opts.previousPositions
  ) {
    const frozen = tryStableCollapseLayout({
      parsed,
      collapseInfo,
      collapsedGroupLabels,
      previousPositions: opts.previousPositions,
      sizes,
      rankdir,
    });
    const offBoxes = frozen && bendFrozenPierces(frozen, parsed.groups);
    const samePoints = (a: readonly Pt[], b: readonly Pt[]) =>
      a.length === b.length &&
      a.every((p, k) => p.x === b[k]!.x && p.y === b[k]!.y);
    const stable =
      frozen &&
      offBoxes &&
      bendAroundForeignGroups(offBoxes, parsed.groups, {
        minDepth: STABLE_BEND_MIN_DEPTH,
        capDetour: new Set(
          offBoxes.edges.flatMap((e, i) =>
            samePoints(e.points, frozen.edges[i]!.points) ? [] : [i]
          )
        ),
      });
    if (stable) {
      // Freezing keeps the expanded geometry, so a collapse that empties most
      // of the canvas leaves pills stranded across it with long diagonals
      // (#1974). Past STABLE_COLLAPSE_MAX_WASTE × a fresh layout's area, the
      // fresh one wins: a jump costs less than a diagram nobody can read.
      const fresh = await layoutBoxesAndLinesSearch(parsed, collapseInfo, {
        ...opts,
        stableCollapse: false,
      });
      return stable.width * stable.height >
        STABLE_COLLAPSE_MAX_WASTE * fresh.width * fresh.height
        ? fresh
        : stable;
    }
  }

  // Group-incident edges: dagre cannot attach edges to a compound cluster node
  // (it throws while ranking). So for any edge whose endpoint is an EXPANDED
  // group, we route the dagre edge through a representative descendant node and
  // later clip the polyline back to the group's boundary rect. Collapsed groups
  // are already plain (childless) nodes, so their edges need no redirect.
  const nodeLabelSet = new Set(parsed.nodes.map((n) => n.label));
  const directNodeChildren = new Map<string, string[]>();
  const childGroupsOf = new Map<string, string[]>();
  for (const grp of parsed.groups) {
    directNodeChildren.set(
      grp.label,
      grp.children.filter((c) => nodeLabelSet.has(c))
    );
    if (grp.parentGroup) {
      const arr = childGroupsOf.get(grp.parentGroup) ?? [];
      arr.push(grp.label);
      childGroupsOf.set(grp.parentGroup, arr);
    }
  }
  // All descendant node labels of a group (direct children + nested subgroups).
  const membersCache = new Map<string, string[]>();
  const membersOf = (label: string): string[] => {
    const cached = membersCache.get(label);
    if (cached) return cached;
    membersCache.set(label, []); // cycle guard
    const out = [...(directNodeChildren.get(label) ?? [])];
    for (const sub of childGroupsOf.get(label) ?? [])
      out.push(...membersOf(sub));
    membersCache.set(label, out);
    return out;
  };

  // For a group used as an edge SOURCE the connector should leave from the
  // group's internal exit (the member at the deepest rank); used as a TARGET it
  // should enter at the group's entry (a member with no internal predecessor).
  // Picking by internal-DAG depth keeps the group a contiguous block and the
  // overall flow monotonic, instead of stretching it across the target's rank.
  const gidSourceRep = new Map<string, string>(); // gid -> deepest member
  const gidTargetRep = new Map<string, string>(); // gid -> shallowest member
  for (const grp of parsed.groups) {
    const members = membersOf(grp.label);
    if (members.length === 0) continue;
    const memberSet = new Set(members);
    // Internal predecessors (node->node edges fully inside the group). A
    // member's rank = longest predecessor chain, so entry members rank 0 and
    // exit members rank highest — matching how dagre lays the members out.
    const preds = new Map<string, string[]>();
    for (const e of parsed.edges)
      if (memberSet.has(e.source) && memberSet.has(e.target)) {
        const arr = preds.get(e.target) ?? [];
        arr.push(e.source);
        preds.set(e.target, arr);
      }
    const rankCache = new Map<string, number>();
    const onPath = new Set<string>();
    const rankOf = (n: string): number => {
      const c = rankCache.get(n);
      if (c !== undefined) return c;
      if (onPath.has(n)) return 0; // cycle: treat as root
      onPath.add(n);
      let r = 0;
      for (const p of preds.get(n) ?? []) r = Math.max(r, rankOf(p) + 1);
      onPath.delete(n);
      rankCache.set(n, r);
      return r;
    };
    let exit = members[0]!;
    let entry = members[0]!;
    for (const mem of members) {
      if (rankOf(mem) > rankOf(exit)) exit = mem;
      if (rankOf(mem) < rankOf(entry)) entry = mem;
    }
    gidSourceRep.set(gid(grp.label), exit);
    gidTargetRep.set(gid(grp.label), entry);
  }
  const srcRep = (label: string) => gidSourceRep.get(label) ?? label;
  const tgtRep = (label: string) => gidTargetRep.get(label) ?? label;
  const edgeKey = (e: { source: string; target: string; lineNumber: number }) =>
    `${e.source}->${e.target}#${e.lineNumber}`;

  // Clip a polyline endpoint to a group's boundary rect. `rect` is centre-based.
  // Returns the point where the ray from the rect centre toward `toward` exits
  // the rect.
  const rectBorderPoint = (
    rect: { x: number; y: number; w: number; h: number },
    toward: Pt
  ): Pt => {
    const dx = toward.x - rect.x;
    const dy = toward.y - rect.y;
    const sx = dx === 0 ? Infinity : rect.w / 2 / Math.abs(dx);
    const sy = dy === 0 ? Infinity : rect.h / 2 / Math.abs(dy);
    const s = Math.min(sx, sy);
    if (!Number.isFinite(s)) return { x: rect.x, y: rect.y };
    return { x: rect.x + dx * s, y: rect.y + dy * s };
  };
  const isInsideRect = (
    p: Pt,
    rect: { x: number; y: number; w: number; h: number }
  ) =>
    Math.abs(p.x - rect.x) <= rect.w / 2 &&
    Math.abs(p.y - rect.y) <= rect.h / 2;

  const realBoxes = new Set(parsed.nodes.map((n) => n.label));
  const sameRank = parsed.sameRank ?? [];
  const rankOrder = parsed.rankOrder ?? [];
  const invisibleEdges = parsed.invisibleEdges ?? [];
  // The home-grown layered and tier engines rank and order boxes their own
  // way and know nothing of the hints, so a hinted diagram is dagre's alone.
  const hinted =
    sameRank.length > 0 || rankOrder.length > 0 || invisibleEdges.length > 0;

  // A group's edgeless members all share one rank, so eight of them draw as
  // one tall column (#1974). Chain them into rows of ceil(sqrt(n)) with edges
  // that only dagre sees — never routed, scored or drawn — so they wrap into a
  // grid. A chain runs along `rankdir`, so with the author's axis it is a
  // row under `lr` and a column under `tb`. A diagram with no lines lays out
  // on the swapped axis (#1999); there the chains take every `cols`-th box,
  // so the grid still reads row-major under `lr` and column-major under `tb`.
  const wrapChains: string[][] = [];
  {
    const touched = new Set<string>();
    for (const e of parsed.edges) {
      touched.add(srcRep(e.source));
      touched.add(tgtRep(e.target));
    }
    for (const e of invisibleEdges) {
      touched.add(srcRep(e.source));
      touched.add(tgtRep(e.target));
    }
    for (const grp of parsed.groups) {
      const iso = grp.children.filter(
        (c) => realBoxes.has(c) && !touched.has(c)
      );
      if (iso.length < WRAP_MIN_ISOLATED) continue;
      const cols = Math.ceil(Math.sqrt(iso.length));
      if (rankdir === (parsed.direction === 'TB' ? 'TB' : 'LR')) {
        for (let i = 0; i < iso.length; i += cols)
          wrapChains.push(iso.slice(i, i + cols));
      } else {
        for (let c = 0; c < cols; c++)
          wrapChains.push(iso.filter((_, i) => i % cols === c));
      }
    }
  }

  /** `plan` set: run dagre's ordering, then record (`plan.captured`) and
   *  optionally force (`plan.forced`) the sibling order of every rank — the
   *  sifting pass's two uses. Unset, dagre runs exactly as it always has. */
  function place(
    cfg: BLSearchConfig,
    reserve = reserveEdgeLabels,
    plan?: { forced?: OrderPlan; captured: OrderPlan }
  ): BLLayoutResult {
    const r = cfg.seed === undefined ? null : rng(cfg.seed + 1);
    const ord = <T>(a: readonly T[]): T[] => (r ? shuffle(a, r) : a.slice());
    const g: DagreInput = new dagre.graphlib.Graph({
      compound: true,
      multigraph: true,
    });
    g.setGraph({
      rankdir,
      // A `same-rank` hint replaces dagre's ranker with ours (#1840); dagre
      // 3.1.1 calls a function `ranker` on its internal graph. Its typings
      // still say string.
      ranker:
        sameRank.length > 0
          ? (((lg: Parameters<typeof rankWithHints>[0]) =>
              rankWithHints(
                lg,
                sameRank,
                cfg.ranker !== 'longest-path'
              )) as unknown as BLSearchConfig['ranker'])
          : cfg.ranker,
      nodesep: cfg.nodesep,
      ranksep: cfg.ranksep,
      edgesep: 20,
      marginx: 40,
      marginy: 40,
    });
    g.setDefaultEdgeLabel(() => ({}));
    for (const grp of ord(parsed.groups))
      g.setNode(gid(grp.label), { label: grp.label });
    for (const node of ord(parsed.nodes)) {
      const s = sizes.get(node.label)!;
      g.setNode(node.label, { width: s.width, height: s.height });
    }
    for (const label of collapsedGroupLabels)
      g.setNode(gid(label), { width: NODE_WIDTH, height: NODE_HEIGHT });
    for (const grp of parsed.groups) {
      if (grp.parentGroup && g.hasNode(gid(grp.parentGroup)))
        g.setParent(gid(grp.label), gid(grp.parentGroup));
      for (const c of ord(grp.children)) {
        if (g.hasNode(c)) g.setParent(c, gid(grp.label));
      }
    }
    if (collapseInfo)
      for (const label of collapsedGroupLabels) {
        const og = collapseInfo.originalGroups.find((x) => x.label === label);
        if (
          og?.parentGroup &&
          !collapsedGroupLabels.has(og.parentGroup) &&
          g.hasNode(gid(og.parentGroup))
        )
          g.setParent(gid(label), gid(og.parentGroup));
      }
    for (const e of ord(parsed.edges)) {
      const s = srcRep(e.source);
      const t = tgtRep(e.target);
      if (s !== t && g.hasNode(s) && g.hasNode(t)) {
        // Last-resort label legibility: reserve a virtual label node on the edge
        // so dagre widens the rank gap to fit the (wrapped) label.
        let edgeLabel: EdgeLabel = {};
        if (reserve && e.label) {
          const m = measureEdgeLabel(e.label, EDGE_LABEL_FONT_SIZE);
          edgeLabel = { width: m.width, height: m.height, labelpos: 'c' };
        }
        g.setEdge(s, t, edgeLabel, edgeKey(e));
      }
    }
    for (const [ci, chain] of wrapChains.entries())
      for (let i = 1; i < chain.length; i++)
        g.setEdge(chain[i - 1]!, chain[i]!, {}, `__wrap_${ci}_${i}`);
    // `A ~~ B` (#2002): like a wrap chain, an edge only dagre sees — it ranks
    // and orders the boxes, and is never routed, scored or drawn.
    for (const [ii, e] of invisibleEdges.entries()) {
      const s = srcRep(e.source);
      const t = tgtRep(e.target);
      if (s !== t && g.hasNode(s) && g.hasNode(t))
        g.setEdge(s, t, {}, `__invisible_${ii}`);
    }
    if (plan || rankOrder.length > 0)
      layoutInPlace(g, {
        customOrder: (lg, order) => {
          order(lg, {});
          // `order` hints (#1840) before the plan, so a captured plan records
          // the hinted order, and after it, so a forced plan cannot undo them.
          applyRankOrder(lg, rankOrder);
          if (plan) applyOrderPlan(lg, realBoxes, plan.forced, plan.captured);
          applyRankOrder(lg, rankOrder);
        },
      });
    else layoutInPlace(g);

    const nodes = parsed.nodes.map((n) => {
      const p = g.node(n.label);
      return {
        label: n.label,
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
      };
    });
    const groups: BLLayoutResult['groups'][number][] = parsed.groups.map(
      (grp) => {
        const p = g.node(gid(grp.label));
        return {
          label: grp.label,
          lineNumber: grp.lineNumber,
          x: p.x,
          y: p.y,
          width: p.width,
          height: p.height,
          collapsed: false,
          childCount: grp.children.length,
        };
      }
    );
    for (const label of collapsedGroupLabels) {
      const p = g.node(gid(label));
      groups.push({
        label,
        // The `[Group]` header line, so the folded pill's toggle points at the
        // line the `collapsed` marker belongs on (#1741).
        lineNumber:
          collapseInfo?.originalGroups.find((og) => og.label === label)
            ?.lineNumber ?? 0,
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
        collapsed: true,
        childCount: collapseInfo?.collapsedChildCounts.get(label) ?? 0,
      });
    }
    // A frame dagre stretched past its contents shrinks back (#2062 rule 6)
    // — before the clip rects, so group-incident edges meet the tight frame.
    tightenGroupFrames(
      nodes,
      groups,
      parsed.groups,
      collapseInfo?.originalGroups
    );
    for (const grp of groups) {
      if (grp.collapsed) continue;
      const p = g.node(gid(grp.label));
      if (p)
        Object.assign(p, {
          x: grp.x,
          y: grp.y,
          width: grp.width,
          height: grp.height,
        });
    }
    // Boundary rects for expanded groups — used to clip group-incident edges.
    const groupRectByGid = new Map<
      string,
      { x: number; y: number; w: number; h: number }
    >();
    for (const grp of parsed.groups) {
      const p = g.node(gid(grp.label));
      if (p)
        groupRectByGid.set(gid(grp.label), {
          x: p.x,
          y: p.y,
          w: p.width,
          h: p.height,
        });
    }
    const clipPointsToGroups = (
      pts: Pt[],
      source: string,
      target: string
    ): Pt[] => {
      if (pts.length < 2) return pts;
      let out = pts;
      const srcRect = groupRectByGid.get(source);
      if (srcRect) {
        let k = 0;
        while (k < out.length - 1 && isInsideRect(out[k]!, srcRect)) k++;
        out = [rectBorderPoint(srcRect, out[k]!), ...out.slice(k)];
      }
      const tgtRect = groupRectByGid.get(target);
      if (tgtRect) {
        let k = out.length - 1;
        while (k > 0 && isInsideRect(out[k]!, tgtRect)) k--;
        out = [...out.slice(0, k + 1), rectBorderPoint(tgtRect, out[k]!)];
      }
      return out;
    };
    const edges: BLLayoutEdge[] = parsed.edges.flatMap((e) => {
      const s = srcRep(e.source);
      const t = tgtRep(e.target);
      const key = edgeKey(e);
      if (s === t || !g.hasEdge(s, t, key)) return [];
      const ed = g.edge(s, t, key) as { points?: Pt[] };
      const points = clipPointsToGroups(ed?.points ?? [], e.source, e.target);
      return [
        {
          source: e.source,
          target: e.target,
          ...(e.label !== undefined && { label: e.label }),
          bidirectional: e.bidirectional,
          lineNumber: e.lineNumber,
          points,
          yOffset: 0,
          parallelCount: 1,
          metadata: e.metadata,
        },
      ];
    });
    const gg = g.graph() as { width?: number; height?: number };
    return {
      nodes,
      edges,
      groups,
      width: gg.width ?? 800,
      height: gg.height ?? 600,
    };
  }

  const n = parsed.nodes.length;
  // Search a pool of seed-shuffles, then refine the top few exactly. Small
  // graphs were given 80 seeds; measured on 20 real diagrams of <= 12 nodes
  // (#981), 20 seeds found layouts as good in total badness (19 vs 20) at
  // under half the time, and more seeds can crowd the best candidate out of
  // the top-REFINE_K re-rank. Graphs of 13-22 nodes were given 40 until #1088:
  // on the 9 workspace diagrams that size (2026-10-16), 10, 20, 30 and 40 seeds
  // all reached badness 0, and 20 cut their search time by about a third. The
  // gallery fixture gallery/boxes-and-lines.dgmo (13 nodes) placed 49 dagre
  // candidates a search and now places 29.
  const budget = searchBudget(n, parsed.edges.length);
  const seedCount = opts?.seeds ?? budget.seeds;
  const REFINE_K = opts?.refineK ?? 6;
  const lambda = opts?.lambda ?? DEFAULT_LAMBDA;
  const prev = opts?.previousPositions;

  // Deterministic stopping condition for candidate generation, fixed before a
  // single candidate is placed (see SEARCH_WORK_CAP). `seedCount` above is
  // already size-adaptive on NODES; this is the same idea carried to total
  // work, and it is the only thing that stops the pool loop early — so the
  // same diagram attempts the same candidates on an idle Mac and a loaded
  // Linux box, and the picture no longer records how busy the machine was.
  const maxCandidates = budget.maxCandidates;
  // Candidate placements ATTEMPTED, counted across both generation loops (the
  // base pool and the escalation seed batch, which share the one cap). Attempts
  // rather than successes: a config that makes dagre throw has already cost its
  // `place()`, and a graph where most configs choke is exactly the one the cap
  // is for.
  let attempts = 0;

  // Candidate configs: every (ranker × spacing) combo + seed-shuffles of the
  // default. Diverse candidates lower the crossing floor; seed-shuffles vary
  // dagre's within-layer ordering. An explicit `opts.configs` (label-reserving
  // relayout) replaces the generated pool with the caller's chosen family.
  const configs: BLSearchConfig[] = [];
  if (opts?.configs) {
    configs.push(...opts.configs);
  } else {
    const RANKERS: BLSearchConfig['ranker'][] = [
      'network-simplex',
      'tight-tree',
      'longest-path',
    ];
    const SPACINGS = [
      { nodesep: 50, ranksep: 60 },
      { nodesep: 34, ranksep: 46 },
      { nodesep: 66, ranksep: 82 },
    ];
    for (const ranker of RANKERS)
      for (const sp of SPACINGS) configs.push({ ranker, ...sp });
    for (let s = 0; s < seedCount; s++)
      configs.push({
        ranker: 'network-simplex',
        nodesep: 50,
        ranksep: 60,
        seed: s,
      });
  }

  // Honest "badness" — every kind of line-in-the-wrong-place counts equally:
  //   X true crossings + O overlap runs (lines stepping on each other)
  //     + P edges piercing unrelated node boxes + G group boxes colliding.
  // (A line through a node and two lines sharing a path are crossings too.)
  // Arrows through a foreign group are NOT badness: they break ties in
  // `consider` instead, so they never cost a crossing, a pierce or the
  // 0-badness early exit (#1241).
  // `floor` lets callers skip the expensive O/P passes once X alone already
  // exceeds the best badness found so far (it can't win, return Infinity).
  const badness = (lay: BLLayoutResult, floor: number): number => {
    const x = countSplineCrossings(lay, floor);
    if (x > floor) return Infinity;
    return (
      x +
      countEdgeOverlaps(lay) +
      countEdgeNodePierces(lay) +
      countGroupOverlaps(lay)
    );
  };

  // Objective: badness dominates (×1e6, strictly fewer wins); ties broken by
  // total edge length (positioning) + stability drift (only when prev given).
  const objective = (lay: BLLayoutResult, viol: number) =>
    viol * 1e6 + edgeLength(lay) + lambda * meanDrift(lay, prev) * 10;

  // Progress is reported over the two dominant phases: building the dagre
  // candidate pool, then exact-scoring the top few. `refineK` is clamped below,
  // so estimate the total here for a smooth bar.
  const progressTotal =
    configs.length + Math.min(opts?.refineK ?? 6, configs.length);
  let progressDone = 0;
  // `advance` false reports the phase and yields without counting a step —
  // for the sifting pass, whose length is not known when the total is fixed.
  const step = async (phase: string, advance = true): Promise<void> => {
    if (!onProgress) return;
    onProgress(advance ? ++progressDone : progressDone, progressTotal, phase);
    const now = performance.now();
    if (
      now - searchStart > YIELD_AFTER_MS &&
      now - lastYield > YIELD_EVERY_MS
    ) {
      lastYield = now;
      await tick();
    }
  };

  // Build the candidate pool. Track each layout's config so the top-ranked
  // family can be reported (onTopConfigs) for the label-reserving relayout.
  const pool: BLLayoutResult[] = [];
  const cfgOf = new Map<BLLayoutResult, BLSearchConfig>();
  // Candidates that are already perfect (badness 0) after the base
  // ranker × spacing configs. Seed-shuffles can then only move the edge-length
  // tie-break, so they are skipped — 14 of 20 real diagrams stop here (#981).
  // These are considered explicitly in stage 2, since the cheap straight-segment
  // proxy may rank them outside the refine set.
  const perfect: BLLayoutResult[] = [];
  let seedsChecked = false;
  for (const cfg of configs) {
    if (!opts?.configs && cfg.seed !== undefined && !seedsChecked) {
      seedsChecked = true;
      for (const lay of pool) if (badness(lay, 0) === 0) perfect.push(lay);
      if (perfect.length) break;
    }
    attempts++;
    try {
      const lay = place(cfg);
      pool.push(lay);
      cfgOf.set(lay, cfg);
    } catch {
      /* some rankers choke on odd graphs */
    }
    await step('Optimizing layout');
    // Stop generating once the work cap is spent — a truncated pool still ranks
    // and refines normally, so the search degrades to "fewer candidates"
    // instead of running unbounded. Requires at least one candidate: an empty
    // pool would skip straight to the fallback below and throw away the work.
    if (pool.length && attempts >= maxCandidates) break;
  }
  if (!pool.length) {
    // Last resort: every candidate choked, so lay the graph out with the plain
    // config rather than returning nothing.
    //
    // 🔴 This call was unguarded until 2026-09-02 and was the ONLY route by
    // which a dagre throw escaped this function — every other `place` here is
    // wrapped. It escaped as `Not possible to find intersection inside of the
    // rectangle`, which is dagre's, so nothing in the message says the search
    // decided to keep going and could not.
    //
    // The route is entirely inside the label-reserving relayout: reserving a
    // virtual label node per edge is what makes this graph degenerate, so the
    // whole candidate list throws, the pool is empty, and the fallback throws
    // for the same reason its candidates did. Reproduced on the reported OAuth
    // flow (tests/boxes-and-lines-arrowheads.test.ts) — 3 of 3 runs with the
    // machine loaded, 0 of 5 idle, because it is the FIRST search's truncated
    // budget that leaves a label unresolved and calls the relayout at all.
    //
    // So the retry drops the reservation rather than the config. Label space is
    // an enhancement the caller keeps only if it resolves more labels
    // (src/boxes-and-lines/layout.ts), and a laid-out diagram with a crowded
    // label beats an exception where a diagram should be.
    //
    // 🔴 The 2026-09-02 guard narrowed that escape rather than closing it, and
    // BOTH remaining routes are on this path: the `!reserveEdgeLabels` branch —
    // the common one, since most callers never reserve — was never wrapped at
    // all, and the retry that drops the reservation is itself bare, so a graph
    // dagre cannot lay out either way threw straight out of the search. That is
    // an uncaught throw, so vitest attributes it to whichever test happened to
    // be running, which is why a red full suite indicted a different, passing
    // test each run. Every route now ends in `layoutFailure`, which names the
    // diagram and the config instead of reporting dagre's geometry.
    const plain: BLSearchConfig = {
      ranker: 'network-simplex',
      nodesep: 50,
      ranksep: 60,
    };
    if (!reserveEdgeLabels) {
      try {
        return place(plain);
      } catch (err) {
        throw layoutFailure(parsed, plain, false, err);
      }
    }
    try {
      return place(plain);
    } catch {
      try {
        return place(plain, false);
      } catch (err) {
        throw layoutFailure(parsed, plain, true, err);
      }
    }
  }

  // Home-grown layered candidates (flat graphs only). These own the
  // crossing-minimization stage AND route back-edges around the periphery, so
  // they can reach layouts below dagre's ordering+routing floor (e.g. the
  // pirate-fleet K2,2). Their peripheral back-edges are curved loops that the
  // cheap straight-segment ranker mis-scores, so they bypass stage-1 and are
  // ALWAYS exact-scored in stage 2. Best-effort: never block the dagre pool.
  //
  // Skipped when any group is collapsed: `layeredCandidates` keys off
  // `parsed.groups` (empty after collapse) and emits `groups: []`, so it is
  // blind to the `__group_<label>` placeholder boxes the collapse transform
  // introduces. Left unguarded it would produce a flat candidate that drops
  // every collapsed-group box AND its incident edges, then win on badness for
  // exactly those missing lines — leaving the diagram with no collapsed groups.
  let layered: BLLayoutResult[] = [];
  if (collapsedGroupLabels.size === 0 && !hinted) {
    try {
      layered = layeredCandidates(parsed, sizes);
    } catch {
      /* ignore */
    }
  }

  // Tier-banded grouped candidates. The dagre path treats `[Group]` containers
  // as compound clusters with no tier ORDER and no cycle-aware routing, so
  // tiered architecture diagrams collide bands side-by-side and balloon on
  // back-edges. This generator orders the groups into disjoint rank bands and
  // routes against-tier edges around the periphery. Additive — kept only on a
  // strict badness win. Skipped when any group is collapsed (the generator
  // models fully-expanded groups only).
  // Tier candidates may also win a perfect-badness tie on source order (#1887);
  // the flat layered ones may not — they ignore `reserveEdgeLabels`, so a tie
  // won by one would undo the label-reserving relayout.
  const tierCands = new Set<BLLayoutResult>();
  if (parsed.groups.length > 0 && collapsedGroupLabels.size === 0 && !hinted) {
    try {
      const tier = groupedTierCandidates(parsed, sizes, { reserveEdgeLabels });
      for (const t of tier) tierCands.add(t);
      layered = layered.concat(
        // The reservation is passed on: a tier candidate that wins the pool on
        // badness is the layout that gets drawn, so a relayout asked to open a
        // corridor for a label has to reach this generator too (#778).
        tier
      );
    } catch {
      /* ignore */
    }
  }

  // Stage 1: rank the dagre pool with the cheap straight-segment counter — a
  // cheap proxy to pick which candidates are worth the expensive exact scoring.
  // Widen REFINE_K a little since the proxy only sees crossings, not O/P.
  // Pre-score each candidate ONCE (countCrossingsFast is O(E²)) into a key map,
  // then sort by the stored key — the comparator otherwise recomputes the score
  // for both operands on every comparison (O(C log C) calls vs C). The score is a
  // pure function of the layout, so the resulting order is identical.
  const fastKey = new Map<BLLayoutResult, number>();
  for (const lay of pool)
    fastKey.set(lay, objective(lay, countCrossingsFast(lay)));
  pool.sort((a, b) => fastKey.get(a)! - fastKey.get(b)!);
  const refineK = Math.min(REFINE_K, pool.length);

  // Stage 2: exact-score the top-K dagre candidates on the FULL badness (X+O+P)
  // and pick the best — so the placement search avoids overlaps and node-pierces,
  // not just crossings. Among equal badness, fewer arrows through a foreign
  // group wins, ahead of the edge-length objective (#1241).
  let best = pool[0]!;
  let bestObj = Infinity;
  let bestBad = Infinity;
  let bestForeign = Infinity;
  let bestInv = Infinity;
  const consider = (lay: BLLayoutResult): void => {
    const bad = badness(lay, bestBad);
    if (bad === Infinity || bad > bestBad) return;
    const foreign = countForeignGroupCrossings(lay, parsed.groups);
    const inv = countOrderInversions(lay, parsed);
    const sc = objective(lay, bad);
    // A badness tie is broken by foreign passes, then — between two perfect
    // layouts only — by source order (#1887), and only then by the objective.
    // Below 0 the winner still goes through sifting and the de-piercing and
    // band-separating passes, so a tie there is not final and is left to the
    // objective as before. Everything else compares exactly as before, so a
    // NaN objective (an edge dagre left without coordinates) still wins
    // nothing.
    const wins =
      bad === bestBad && foreign !== bestForeign
        ? foreign < bestForeign && !Number.isNaN(sc)
        : bad === 0 && bestBad === 0 && inv !== bestInv
          ? inv < bestInv && !Number.isNaN(sc)
          : sc < bestObj;
    if (wins) {
      bestObj = sc;
      bestBad = bad;
      bestForeign = foreign;
      bestInv = inv;
      best = lay;
    }
  };
  // Top-ranked candidate configs — the stage-1 refine set (plus the escalation
  // refine set below). Reported via onTopConfigs so layout.ts can re-run just
  // this family when it escalates to a label-reserving relayout.
  const topConfigs: BLSearchConfig[] = [];
  for (const lay of pool.slice(0, refineK)) {
    consider(lay);
    const cfg = cfgOf.get(lay);
    if (cfg) topConfigs.push(cfg);
    await step('Refining layout');
  }
  for (const lay of perfect) {
    if (pool.indexOf(lay) < refineK) continue;
    consider(lay);
    const cfg = cfgOf.get(lay);
    if (cfg) topConfigs.push(cfg);
  }

  // Adaptive escalation: a still-high badness after the base seed budget means
  // the graph is genuinely hard — dense layouts (e.g. the marketplace) need many
  // more random restarts to stumble onto a low-crossing layer ordering, and the
  // good ordering is rare enough that refining the existing pool can't find it
  // (only generating fresh seeds can). Spend an extra seed batch — but ONLY when
  // the result is actually bad, so the easy 0-badness majority of the corpus
  // never pays the latency. Bounded by node count to keep the worst case ~1s.
  // Skipped for an explicit `opts.configs` pool (the label-reserving relayout):
  // the family was already chosen; fresh seeds would defeat the pool reuse.
  if (!opts?.configs && bestBad >= ESCALATE_THRESHOLD && n <= ESCALATE_MAX_N) {
    const extra: BLLayoutResult[] = [];
    for (let s = seedCount; s < seedCount + ESCALATE_SEEDS; s++) {
      const cfg: BLSearchConfig = {
        ranker: 'network-simplex',
        nodesep: 50,
        ranksep: 60,
        seed: s,
      };
      attempts++;
      try {
        const lay = place(cfg);
        extra.push(lay);
        cfgOf.set(lay, cfg);
      } catch {
        /* ignore choking rankers */
      }
      // Same work cap as the base pool, on the same running count: the extra
      // seed batch is the other place a hard graph can spend unbounded time.
      // Dropping out early just means fewer restarts to refine — the stage-1
      // winner still stands.
      if (attempts >= maxCandidates) break;
    }
    const extraKey = new Map<BLLayoutResult, number>();
    for (const lay of extra)
      extraKey.set(lay, objective(lay, countCrossingsFast(lay)));
    extra.sort((a, b) => extraKey.get(a)! - extraKey.get(b)!);
    for (const lay of extra.slice(0, ESCALATE_REFINE)) {
      consider(lay);
      const cfg = cfgOf.get(lay);
      if (cfg) topConfigs.push(cfg);
    }
  }

  // Layered candidates (and their better-routed, de-pierced variants) replace
  // the dagre winner ONLY on a STRICT total-badness reduction — never on an
  // edge-length tiebreak. They're few, so de-piercing each is cheap. The one
  // tie a TIER candidate may win is source order (#1887): both perfect, no more foreign
  // passes, and strictly fewer pairs drawn out of declaration order. Dagre has
  // no notion of source order between disconnected groups, so without this a
  // diagram of independent panels came out in whatever order dagre chose.
  for (const lay of layered) {
    const mayTie = tierCands.has(lay);
    const variants = [lay];
    const dp = deroutePierces(lay);
    if (dp !== lay) variants.push(dp);
    for (const raw of variants) {
      // 🔴 Clip HERE, not only inside the generators. Only the dagre candidates
      // arrive boundary-clipped (dagre's own intersectRect); every hand-rolled
      // candidate routes centre-to-centre, and deroutePierces rebuilds edges
      // from those same centres. An unclipped end puts the marker-end under the
      // target's opaque rect, so the moment such a candidate wins EVERY arrow
      // in the diagram vanishes at once (#625). Clipping before scoring also
      // means badness judges the geometry that will actually be drawn.
      const v = clipLayoutEdgesToNodes(raw);
      const bad = badness(v, bestBad);
      if (bad === Infinity || bad > bestBad) continue;
      if (bad < bestBad) {
        bestBad = bad;
        bestForeign = countForeignGroupCrossings(v, parsed.groups);
        bestInv = countOrderInversions(v, parsed);
        best = v;
        continue;
      }
      // Only between two perfect layouts: below that, the dagre winner still
      // gets the de-piercing and band-separating passes further down, which a
      // tie taken here would forgo.
      if (bestBad > 0 || !mayTie) continue;
      const inv = countOrderInversions(v, parsed);
      if (inv >= bestInv) continue;
      const foreign = countForeignGroupCrossings(v, parsed.groups);
      if (foreign > bestForeign) continue;
      bestForeign = foreign;
      bestInv = inv;
      best = v;
    }
  }

  // Sifting (#1135): improve the dagre winner locally. Re-run its config with
  // the order recorded, then try each entry in every sibling slot of its rank,
  // forcing that order onto the same config; keep a move only on a strict
  // total-badness drop. Sweeps until one improves nothing, bounded by
  // SIFT_MAX_SWEEPS and the work cap. Runs AFTER the layered candidates and
  // only when the dagre winner is still the pick with badness above 0: when a
  // layered candidate already won, or nothing is left to fix, sifting would be
  // pure cost (a gallery fixture spent 4x its search time on it for no change).
  const winnerCfg = cfgOf.get(best);
  if (
    opts?.sift !== false &&
    bestBad > 0 &&
    Number.isFinite(bestBad) &&
    winnerCfg
  ) {
    let current: OrderPlan | undefined;
    try {
      const captured: OrderPlan = new Map();
      attempts++;
      place(winnerCfg, reserveEdgeLabels, { captured });
      current = captured;
    } catch {
      /* the recording run choked — keep the winner as it is */
    }
    for (
      let sweep = 0;
      current && sweep < SIFT_MAX_SWEEPS && attempts < maxCandidates;
      sweep++
    ) {
      let improved = false;
      for (const key of [...current.keys()].sort()) {
        for (const entry of [...current.get(key)!]) {
          const run = current.get(key)!;
          const from = run.indexOf(entry);
          let bestRun: string[] | null = null;
          for (let to = 0; to < run.length; to++) {
            if (to === from || attempts >= maxCandidates) continue;
            const tried = run.filter((v) => v !== entry);
            tried.splice(to, 0, entry);
            const forced: OrderPlan = new Map(current);
            forced.set(key, tried);
            attempts++;
            let lay: BLLayoutResult;
            try {
              lay = place(winnerCfg, reserveEdgeLabels, {
                forced,
                captured: new Map(),
              });
            } catch {
              continue;
            }
            const bad = badness(lay, bestBad - 1);
            if (bad < bestBad) {
              bestBad = bad;
              best = lay;
              bestRun = tried;
            }
          }
          if (bestRun) {
            current.set(key, bestRun);
            improved = true;
          }
          await step('Sifting layout', false);
        }
      }
      if (!improved) break;
    }
  }

  // Feed the objective one more BETTER-ROUTED alternative: bend the current
  // winner's edges around any node they still pierce. Kept only if it strictly
  // lowers total badness (a detour that trades a pierce for a crossing/overlap
  // is rejected).
  if (bestBad > 0) {
    const rerouted = deroutePierces(best);
    if (rerouted !== best && badness(rerouted, bestBad - 1) < bestBad)
      best = rerouted;
  }

  // Better-placed alternative: if the winner still has overlapping group bands
  // (dagre wedged a small group into a tight channel), push the bands apart along
  // the cross-axis. Kept only on strict total-badness drop.
  if (bestBad > 0 && countGroupOverlaps(best) > 0) {
    const separated = separateGroupBands(best, parsed);
    if (separated !== best && badness(separated, bestBad - 1) < bestBad)
      best = separated;
  }
  // The placement search only prefers fewer foreign-group passes on a badness
  // tie, so the winner can still run an arrow straight through a group it
  // neither leaves nor enters (#1975, rule 2). Bend those edges around the
  // group, one at a time, keeping a bend only when it adds no crossing,
  // overlap, pierce or group collision.
  best = bendAroundForeignGroups(best, parsed.groups);
  best = straightenDetours(best, parsed.groups);
  best = packGroupHoles(best, parsed, collapseInfo?.originalGroups);
  opts?.onTopConfigs?.(topConfigs);
  // The last guard, and it covers the dagre winner too. dagre normally
  // clips for itself, but its `intersectRect` throws on some configurations
  // ("Not possible to find intersection inside of the rectangle") and the edges
  // it could not solve keep the node centre as their endpoint — one buried
  // arrowhead on an otherwise correct diagram, which is how #625 survived being
  // fixed in both candidate generators. `isInsideRect` is strict by half a
  // pixel, so an endpoint already sitting on a boundary is left untouched and
  // no correctly routed edge moves.
  return clipLayoutEdgesToNodes(best);
}
