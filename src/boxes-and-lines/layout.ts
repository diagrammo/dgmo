// ============================================================
// Boxes and Lines Diagram — Layout Engine
// ============================================================
//
// Node sizing + the public `layoutBoxesAndLines` entry. Placement and edge
// routing are delegated to the dagre placement-search engine (layout-search.ts);
// this module owns node sizing, parallel-edge fan offsets, and note floating —
// the engine-agnostic post-passes applied to whatever the engine returns.

import { LAYOUT_MARGIN } from './types';
import { layoutRankdir } from './rankdir';
import type { ParsedBoxesAndLines, BLNode, BLGroup } from './types';
import type { BLSearchConfig } from './layout-search';
import {
  contentBounds,
  mergeSubLayout,
  splitSubLayout,
  subLayoutGroups,
  type SubLayoutSplit,
} from './sub-layout';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  NODE_FONT_SIZE,
  NODE_TEXT_PADDING,
} from './node-metrics';
import {
  LABEL_BREAK_ESCAPE,
  measureText,
  splitLabelBreaks,
  wrapTextToWidth,
} from '../utils/text-measure';
import { LABEL_REACH_WIDE, placeEdgeLabels } from './label-placement';
import {
  clearBoxGrazes,
  clearTitleCrossings,
  countTitleCrossings,
  type TitleStrip,
} from './title-crossings';
import {
  fitGroupTitle,
  groupTitleExtraHeight,
  groupTitleWidth,
} from './group-title';
import {
  resolveNotes,
  buildPlacedNotes,
  noteCanvasShift,
  type PlacedNote,
} from '../utils/notes';

// ── Constants ──────────────────────────────────────────────
const MARGIN = LAYOUT_MARGIN;
const MAX_PARALLEL_EDGES = 5;
const PARALLEL_SPACING = 22;
// A route bowing further than two lanes off its port-to-port line was sent round
// something by the router, and the fan leaves it alone (#932).
const DETOUR_TOLERANCE = 2 * PARALLEL_SPACING;
// Closest two edge ends may sit on one side of a box before they are spread,
// and how far from a corner a spread end must stay (#932).
const MIN_PORT_GAP = 16;
const PORT_CORNER_CLEAR = 6;
// Group title: bold, centred in the top GROUP_LABEL_ZONE of the frame
// (renderer.ts); an edge end keeps TITLE_CLEAR px off its text (#2299).
const GROUP_LABEL_ZONE = 32;
const TITLE_CLEAR = 6;

const DESC_NODE_WIDTH = 140;
const DESC_FONT_SIZE = 10;
const DESC_LINE_HEIGHT = 1.4;
const DESC_PADDING = 8;
const SEPARATOR_GAP = 4;
const MAX_DESC_LINES = 6;
const MAX_LABEL_LINES = 3;
const LABEL_LINE_HEIGHT = 1.3;
const LABEL_PAD = 12;
// Bottom value-row reserved on a DESCRIBED node with a value (default-on;
// suppressed by `no-value`): a thin divider + a "Metric: value" footer line
// (replaces the old corner badge).
const VALUE_ROW_FONT = 11;
const VALUE_ROW_H =
  SEPARATOR_GAP + VALUE_ROW_FONT * DESC_LINE_HEIGHT + DESC_PADDING;

// ── Result types ───────────────────────────────────────────

export interface BLLayoutNode {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** A note floated beside this box (never moves the box). */
  readonly note?: PlacedNote;
}

export interface BLLayoutEdge {
  readonly source: string;
  readonly target: string;
  readonly label?: string;
  readonly bidirectional: boolean;
  readonly lineNumber: number;
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  /** Centre of the label box (set by label-placement). */
  readonly labelX?: number;
  readonly labelY?: number;
  /** Wrapped label box dimensions + lines (set by label-placement; the renderer
   *  draws the halo + tspans straight from these). */
  readonly labelWidth?: number;
  readonly labelHeight?: number;
  readonly labelLines?: readonly string[];
  /** `false` when label-placement could not clear the label of the boxes it
   *  must avoid, so the renderer draws it on an opaque knockout (#703). Set on
   *  every labelled edge; absent on an edge with no label. */
  readonly labelResolved?: boolean;
  readonly yOffset: number;
  readonly parallelCount: number;
  readonly metadata: Readonly<Record<string, string>>;
  /** Marker for renderer: draw with linear curve, not curveBasis (ELK gives
   * us orthogonal polylines and curveBasis would smooth corners into waves) */
  readonly deferred?: boolean;
}

export interface BLLayoutGroup {
  readonly label: string;
  readonly lineNumber: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly collapsed: boolean;
  readonly childCount?: number;
}

export interface BLLayoutResult {
  readonly nodes: readonly BLLayoutNode[];
  readonly edges: readonly BLLayoutEdge[];
  readonly groups: readonly BLLayoutGroup[];
  readonly width: number;
  readonly height: number;
}

// ── Node sizing ────────────────────────────────────────────

function splitCamelCase(word: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (let i = 1; i < word.length; i++) {
    // In-bounds by loop guard (i >= 1 and i < word.length).
    const prev = word.charAt(i - 1);
    const curr = word.charAt(i);
    const next = i + 1 < word.length ? word.charAt(i + 1) : '';
    const lowerToUpper =
      prev >= 'a' && prev <= 'z' && curr >= 'A' && curr <= 'Z';
    const upperRunEnd =
      prev >= 'A' &&
      prev <= 'Z' &&
      curr >= 'A' &&
      curr <= 'Z' &&
      next >= 'a' &&
      next <= 'z';
    if (lowerToUpper || upperRunEnd) {
      parts.push(word.slice(start, i));
      start = i;
    }
  }
  parts.push(word.slice(start));
  return parts.length > 1 ? parts : [word];
}

/**
 * One wrap-break opportunity within a label.
 *
 * `spaceBefore` records whether the author's text had a space here, so a
 * chunk that stays on the same line as its predecessor rejoins exactly as
 * typed. Hyphens and camelCase boundaries are break opportunities with NO
 * separator — the hyphen itself rides along on the chunk that precedes it.
 */
interface LabelChunk {
  text: string;
  spaceBefore: boolean;
}

/**
 * Split a label into wrap chunks at spaces, hyphens and camelCase humps.
 * Shared with the renderer so a box is sized from the chunks it draws.
 *
 * A hyphen keeps its own character: `us-east-1` → `us-`, `east-`, `1`, so
 * rejoining without a separator reproduces the source. Materializing a
 * break opportunity as a space is what silently turned `Alpha-One` into
 * `Alpha One` on the canvas.
 */
export function splitLabelChunks(label: string): LabelChunk[] {
  const chunks: LabelChunk[] = [];
  const words = label.split(/\s+/).filter((w) => w.length > 0);
  for (let wi = 0; wi < words.length; wi++) {
    // In-bounds by loop guard.
    const word = words[wi]!;
    // Break after each hyphen, keeping the hyphen on the left chunk.
    const hyphenParts: string[] = [];
    let start = 0;
    for (let i = 0; i < word.length; i++) {
      if (word[i] === '-') {
        hyphenParts.push(word.slice(start, i + 1));
        start = i + 1;
      }
    }
    if (start < word.length) hyphenParts.push(word.slice(start));

    let firstOfWord = true;
    for (const part of hyphenParts) {
      for (const camel of splitCamelCase(part)) {
        chunks.push({ text: camel, spaceBefore: wi > 0 && firstOfWord });
        firstOfWord = false;
      }
    }
  }
  return chunks;
}

/**
 * Width of a box without a description: wide enough for its widest label
 * chunk at the title font, never narrower than NODE_WIDTH and never wider
 * than DESC_NODE_WIDTH. A chunk wider than that is hard-broken by the
 * renderer instead of cut with "…" (#2172).
 */
function plainNodeWidth(label: string): number {
  let widest = 0;
  for (const c of splitLabelChunks(label))
    widest = Math.max(
      widest,
      measureText(c.text, NODE_FONT_SIZE, { bold: true })
    );
  const needed = Math.ceil(widest + 2 * NODE_TEXT_PADDING);
  return Math.min(DESC_NODE_WIDTH, Math.max(NODE_WIDTH, needed));
}

function estimateLabelLines(label: string, nodeWidth = NODE_WIDTH): number {
  // An author's `\n` (#3504): each piece wraps on its own.
  if (label.includes(LABEL_BREAK_ESCAPE))
    return splitLabelBreaks(label).reduce(
      (n, piece) => n + estimateLabelLines(piece, nodeWidth),
      0
    );
  const rawParts = label.split(/[\s-]+/);
  const words: string[] = [];
  for (const part of rawParts) {
    if (!part) continue;
    words.push(...splitCamelCase(part));
  }
  const maxTextWidth = nodeWidth - 24;
  for (let fontSize = 13; fontSize >= 9; fontSize--) {
    if (maxTextWidth < measureText('MM', fontSize)) continue;
    let lines = 1;
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (measureText(test, fontSize) <= maxTextWidth) {
        current = test;
      } else {
        lines++;
        current = word;
      }
    }
    if (lines <= MAX_LABEL_LINES) return Math.min(lines, MAX_LABEL_LINES);
  }
  return MAX_LABEL_LINES;
}

export function computeNodeSize(
  node: BLNode,
  reserveValueRow: boolean
): { width: number; height: number } {
  if (!node.description || node.description.length === 0) {
    return { width: plainNodeWidth(node.label), height: NODE_HEIGHT };
  }
  const w = DESC_NODE_WIDTH;
  const labelLines = estimateLabelLines(node.label, w);
  const labelHeight = labelLines * 13 * LABEL_LINE_HEIGHT + LABEL_PAD;
  const maxTextWidth = w - 24;
  let totalRenderedLines = 0;
  for (const line of node.description) {
    if (measureText(line, DESC_FONT_SIZE) <= maxTextWidth) {
      totalRenderedLines += 1;
    } else {
      // Hard-break long words to match the renderer's slicing behaviour.
      totalRenderedLines += wrapTextToWidth(
        line,
        DESC_FONT_SIZE,
        maxTextWidth,
        {
          hardBreak: true,
        }
      ).length;
    }
  }
  totalRenderedLines = Math.min(totalRenderedLines, MAX_DESC_LINES);
  const descriptionHeight =
    totalRenderedLines * DESC_FONT_SIZE * DESC_LINE_HEIGHT;
  const totalHeight =
    labelHeight +
    SEPARATOR_GAP +
    DESC_PADDING +
    descriptionHeight +
    DESC_PADDING +
    (reserveValueRow ? VALUE_ROW_H : 0);
  return { width: w, height: Math.max(NODE_HEIGHT, totalHeight) };
}

// ── Main layout ────────────────────────────────────────────

type LayoutOptions = Parameters<typeof layoutBoxesAndLines>[2];
type CollapseInfo = {
  collapsedChildCounts: Map<string, number>;
  originalGroups: readonly BLGroup[];
};

export async function layoutBoxesAndLines(
  parsed: ParsedBoxesAndLines,
  collapseInfo?: {
    collapsedChildCounts: Map<string, number>;
    originalGroups: readonly BLGroup[];
  },
  layoutOptions?: {
    hideDescriptions?: boolean;
    collapsedNotes?: ReadonlySet<number>;
    /** Previous node positions (label → {x,y}) for layout stability —
     *  minimizes node drift on edit/collapse. */
    previousPositions?: ReadonlyMap<string, { x: number; y: number }>;
    /** Interactive collapse stability: freeze surviving nodes, anchor the
     *  collapsed pill at its members' previous bounding-box centre, and close
     *  the vacated gap — instead of re-running the placement search. Requires
     *  `previousPositions`; falls back to the search when coverage is
     *  incomplete. */
    stableCollapse?: boolean;
    /** Progress hook (interactive path). When set, the search yields between
     *  candidates so the UI can paint a "trying X of Y" indicator. */
    onProgress?: (done: number, total: number, phase: string) => void;
  }
): Promise<BLLayoutResult> {
  const laid = clearGroupTitles(
    reserveGroupTitleRoom(
      await layoutWithSubLayouts(parsed, collapseInfo, layoutOptions),
      parsed
    ),
    parsed
  );
  // Engine-agnostic post-processing: float notes (and shift the canvas to fit
  // them) on the label-placed layout.
  return attachNotes(laid, parsed, layoutOptions?.collapsedNotes);
}

/**
 * Per-group direction (#2001): each group whose `direction` differs from the
 * axis around it is laid out on its own, on its axis, and placed in the outer
 * layout as one box of that size (`sub-layout.ts`). Recursive, so a directed
 * group inside one is the inner layout's to place.
 */
async function layoutWithSubLayouts(
  parsed: ParsedBoxesAndLines,
  collapseInfo: CollapseInfo | undefined,
  layoutOptions: LayoutOptions | undefined
): Promise<BLLayoutResult> {
  const picked = subLayoutGroups(parsed);
  if (picked.length === 0)
    return layoutPlaced(parsed, collapseInfo, layoutOptions);
  const splits: SubLayoutSplit[] = [];
  const inners: BLLayoutResult[] = [];
  const sizeOverrides = new Map<string, { width: number; height: number }>();
  let outer = parsed;
  let outerCollapse = collapseInfo;
  const innerOptions = {
    ...(layoutOptions?.hideDescriptions !== undefined && {
      hideDescriptions: layoutOptions.hideDescriptions,
    }),
  };
  for (const group of picked) {
    const split = splitSubLayout(outer, group, outerCollapse);
    const inner = await layoutWithSubLayouts(
      split.inner,
      split.innerCollapse,
      innerOptions
    );
    const { width, height } = contentBounds(inner);
    sizeOverrides.set(split.placeholder, { width, height });
    splits.push(split);
    inners.push(inner);
    outer = split.outer;
    outerCollapse = split.outerCollapse;
  }
  let laid = await layoutPlaced(
    outer,
    outerCollapse,
    layoutOptions,
    sizeOverrides
  );
  for (let i = splits.length - 1; i >= 0; i--)
    laid = mergeSubLayout(laid, inners[i]!, splits[i]!);
  return laid;
}

async function layoutPlaced(
  parsed: ParsedBoxesAndLines,
  collapseInfo: CollapseInfo | undefined,
  layoutOptions: LayoutOptions | undefined,
  sizeOverrides?: ReadonlyMap<string, { width: number; height: number }>
): Promise<BLLayoutResult> {
  const { layoutBoxesAndLinesSearch, alignSiblingFrames } =
    await import('./layout-search');
  const searchOpts = {
    ...(layoutOptions?.hideDescriptions !== undefined && {
      hideDescriptions: layoutOptions.hideDescriptions,
    }),
    ...(layoutOptions?.previousPositions !== undefined && {
      previousPositions: layoutOptions.previousPositions,
    }),
    ...(layoutOptions?.stableCollapse !== undefined && {
      stableCollapse: layoutOptions.stableCollapse,
    }),
    ...(layoutOptions?.onProgress !== undefined && {
      onProgress: layoutOptions.onProgress,
    }),
    ...(sizeOverrides !== undefined && { sizeOverrides }),
  };
  // Capture the winning stage-1 candidate family so the (rare) label-reserving
  // relayout below can re-run just those configs instead of regenerating and
  // re-scoring the entire seed pool a second time.
  let topConfigs: BLSearchConfig[] | undefined;
  const searched = await layoutBoxesAndLinesSearch(parsed, collapseInfo, {
    ...searchOpts,
    onTopConfigs: (cfgs) => {
      topConfigs = cfgs;
    },
  });

  // Edge-label legibility (priority ladder): wrap + reposition labels on the
  // chosen layout. If any label still can't clear a node box, escalate ONCE to a
  // label-aware relayout that reserves dagre label space so a gap opens — and
  // keep it only if it actually resolves more labels.
  // `groups` lets the placement tell an expanded group the edge lives inside
  // (valid label space) from one it merely crosses (an obstacle) — #777.
  const labelOpts = { groups: parsed.groups };
  // Sibling frames share an edge (#2062): a frame move is kept only when no
  // more labels go unplaced, and never for a collapse toggled in place,
  // which moves nothing.
  const aligned = (l: BLLayoutResult) => {
    if (layoutOptions?.stableCollapse) return l;
    const a = alignSiblingFrames(l, parsed);
    if (a === l) return l;
    const unplaced = (x: BLLayoutResult) =>
      placeEdgeLabels(
        applyParallelEdgeOffsets(spreadCrowdedPorts(x)),
        labelOpts
      ).unresolved.length;
    return unplaced(a) <= unplaced(l) ? a : l;
  };
  let chosen = applyParallelEdgeOffsets(spreadCrowdedPorts(aligned(searched)));
  let placed = placeEdgeLabels(chosen, labelOpts);
  if (placed.unresolved.length > 0) {
    const relaid = await layoutBoxesAndLinesSearch(parsed, collapseInfo, {
      ...searchOpts,
      reserveEdgeLabels: true,
      // Only the label reservation changed — re-laying-out the top candidates
      // from the first search is enough. Falls back to the full pool when the
      // first search surfaced no dagre candidates.
      ...(topConfigs !== undefined &&
        topConfigs.length > 0 && { configs: topConfigs }),
    });
    const relaidChosen = applyParallelEdgeOffsets(
      spreadCrowdedPorts(aligned(relaid))
    );
    const relaidPlaced = placeEdgeLabels(relaidChosen, labelOpts);
    if (relaidPlaced.unresolved.length < placed.unresolved.length) {
      placed = relaidPlaced;
      chosen = relaidChosen;
    }
    // The relayout above still ranks its candidates by crossings, and this step
    // exists to place labels (#2871). With dagre 3.1.2 pairing parallel-edge
    // dummies correctly, the OAUTH fixture's crossing winner leaves two of the
    // four Client ⇄ Authorization Server labels unplaced, while the third of
    // the same six configs, laid out alone, places all thirteen. So when
    // labels are still left, try each config alone in rank order, keep the first
    // that places the most, and stop at one that places every label. A layout
    // the combined relayout already clears never reaches this.
    //
    // Among layouts that place as many labels, the one whose lines cross fewer
    // group titles wins (#3372): the title pass leaves labelled edges alone,
    // so a labelled edge through a title stays there. Under dagre 3.1.5 the
    // OAUTH relayout's crossing winner places all thirteen labels but runs
    // line 22 through [Client Environment]'s title, while the first of the
    // same six configs, laid out alone, places all thirteen and crosses none.
    // So the configs are also tried when the relayout's choice crosses a title.
    const titles = (l: BLLayoutResult) =>
      countTitleCrossings(l, titleStrips(l, parsed));
    let chosenTitles = titles(placed.layout);
    if (
      (placed.unresolved.length > 0 || chosenTitles > 0) &&
      topConfigs !== undefined
    )
      for (const cfg of topConfigs) {
        const one = await layoutBoxesAndLinesSearch(parsed, collapseInfo, {
          ...searchOpts,
          reserveEdgeLabels: true,
          configs: [cfg],
        });
        const oneChosen = applyParallelEdgeOffsets(
          spreadCrowdedPorts(aligned(one))
        );
        const onePlaced = placeEdgeLabels(oneChosen, labelOpts);
        const oneTitles = titles(onePlaced.layout);
        if (
          onePlaced.unresolved.length < placed.unresolved.length ||
          (onePlaced.unresolved.length === placed.unresolved.length &&
            oneTitles < chosenTitles)
        ) {
          placed = onePlaced;
          chosen = oneChosen;
          chosenTitles = oneTitles;
        }
        if (placed.unresolved.length === 0 && chosenTitles === 0) break;
      }
  }
  // Last resort, AFTER the relayout decision (#703): a label still on a box in
  // the chosen layout gets the wider search. Never before it — a label placed
  // wide on the first layout would stop that layout escalating, and the
  // relayout is what puts labels back on their lines. A label NEAR placed lands
  // in the same spot either way, because the search tries the smallest offset
  // first.
  if (placed.unresolved.length > 0) {
    const wide = placeEdgeLabels(chosen, {
      ...labelOpts,
      perpMax: LABEL_REACH_WIDE,
    });
    if (wide.unresolved.length < placed.unresolved.length) placed = wide;
  }

  return placed.layout;
}

/** Groups whose frame the renderer extends upward by GROUP_LABEL_ZONE. */
function parentGroupLabels(parsed: ParsedBoxesAndLines): Set<string> {
  const groupLabels = new Set(parsed.groups.map((g) => g.label));
  return new Set(
    parsed.groups
      .filter((g) => g.children.some((c) => groupLabels.has(c)))
      .map((g) => g.label)
  );
}

/**
 * Make room for an expanded group title that wraps (#2423). For each extra
 * title line, the layout is stretched by GROUP_TITLE_LINE_H at the frame's
 * drawn top: everything below that line moves down, and a frame that spans it
 * grows. The group itself keeps its top and grows at the bottom, so its
 * contents drop below the wrapped title. The stretch only moves things apart,
 * so it cannot make an overlap. A box moves with its centre and an edge's
 * ends move with their boxes, so no box is resized and no edge comes loose.
 * A layout whose titles all fit on one line is returned unchanged.
 */
function reserveGroupTitleRoom(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines
): BLLayoutResult {
  const hasSub = parentGroupLabels(parsed);
  const needs = layout.groups
    .filter((g) => !g.collapsed)
    .map((g) => ({
      label: g.label,
      extra: groupTitleExtraHeight(fitGroupTitle(g.label, g.width)),
    }))
    .filter((n) => n.extra > 0);
  if (needs.length === 0) return layout;

  let nodes = [...layout.nodes];
  let groups = [...layout.groups];
  let edges = [...layout.edges];
  let height = layout.height;
  // Lowest title first, so a later cut never lands inside a stretched band.
  const top = (g: BLLayoutGroup): number =>
    g.y - g.height / 2 - (hasSub.has(g.label) ? GROUP_LABEL_ZONE : 0);
  const order = needs
    .map((n) => ({ ...n, g: groups.find((g) => g.label === n.label)! }))
    .sort((a, b) => top(b.g) - top(a.g));
  for (const { label, extra } of order) {
    const g0 = groups.find((g) => g.label === label)!;
    const cut = top(g0);
    const f = (y: number): number => (y > cut ? y + extra : y);
    const moved = new Set<string>();
    nodes = nodes.map((n) => {
      if (n.y <= cut) return n;
      moved.add(n.label);
      return { ...n, y: n.y + extra };
    });
    groups = groups.map((g) => {
      const t = g.y - g.height / 2;
      const b = g.y + g.height / 2;
      if (g.label === label) {
        return { ...g, y: g.y + extra / 2, height: g.height + extra };
      }
      if (g.collapsed) {
        if (g.y <= cut) return g;
        moved.add(g.label);
        return { ...g, y: g.y + extra };
      }
      const nt = f(t);
      const nb = f(b);
      return nt === t && nb === b
        ? g
        : { ...g, y: (nt + nb) / 2, height: nb - nt };
    });
    edges = edges.map((e) => {
      const last = e.points.length - 1;
      const points = e.points.map((p, i) => {
        const end = i === 0 ? e.source : i === last ? e.target : undefined;
        const shift =
          end !== undefined &&
          (nodes.some((n) => n.label === end) ||
            groups.some((g) => g.label === end && g.collapsed))
            ? moved.has(end)
            : p.y > cut;
        return shift ? { x: p.x, y: p.y + extra } : p;
      });
      return {
        ...e,
        points,
        ...(e.labelY !== undefined && { labelY: f(e.labelY) }),
      };
    });
    height += extra;
  }
  return { ...layout, nodes, groups, edges, height };
}

/**
 * Keep edges off expanded group titles. First the #2299 shape — an edge's
 * final vertical drop — then any other crossing anywhere along the drawn
 * curve (#2582, title-crossings.ts).
 */
function clearGroupTitles(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines
): BLLayoutResult {
  const strips = titleStrips(layout, parsed);
  return clearBoxGrazes(
    clearTitleCrossings(clearTrailingDrops(layout, strips), strips),
    strips
  );
}

/** Each expanded group's title, widened by TITLE_CLEAR, as an edge sees it. */
function titleStrips(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines
): TitleStrip[] {
  const hasSub = parentGroupLabels(parsed);
  return layout.groups
    .filter((g) => !g.collapsed)
    .map((g) => {
      const title = fitGroupTitle(g.label, g.width);
      const tw = groupTitleWidth(title);
      const y0 =
        g.y - g.height / 2 - (hasSub.has(g.label) ? GROUP_LABEL_ZONE : 0);
      return {
        x0: g.x - tw / 2 - TITLE_CLEAR,
        x1: g.x + tw / 2 + TITLE_CLEAR,
        y0,
        y1: y0 + GROUP_LABEL_ZONE + groupTitleExtraHeight(title),
      };
    });
}

/**
 * Move an edge's final drop off the group title it would run through (#2299).
 * The routers aim an edge at its box's port, and nothing keeps that port out
 * from under a group title — a single-column group puts it right below the
 * centred title. Runs once on the final layout, after sub-layouts are merged
 * (their frames exist only then), so every engine and both direction cases get
 * it. The tail moves sideways to the nearer side of the title that still lands
 * on the box, with a jog above the strip: three trailing points on the new x
 * keep the B-spline the renderer draws straight through the strip.
 */
function clearTrailingDrops(
  layout: BLLayoutResult,
  strips: readonly TitleStrip[]
): BLLayoutResult {
  if (strips.length === 0) return layout;
  const boxes = new Map<string, { x: number; w: number }>();
  for (const g of layout.groups)
    if (g.collapsed) boxes.set(g.label, { x: g.x, w: g.width });
  for (const n of layout.nodes) boxes.set(n.label, { x: n.x, w: n.width });

  let changed = false;
  const edges = layout.edges.map((e) => {
    const pts = e.points;
    const n = pts.length;
    const box = boxes.get(e.target);
    if (n < 2 || !box || e.source === e.target) return e;
    const end = pts[n - 1]!;
    // The trailing vertical run, entering downward.
    let k = n - 1;
    while (k > 0 && Math.abs(pts[k - 1]!.x - end.x) < 0.5) k--;
    const start = pts[k]!;
    if (k === n - 1 || end.y <= start.y) return e;
    const hit = strips.find(
      (t) => end.x > t.x0 && end.x < t.x1 && start.y < t.y1 && end.y > t.y0
    );
    if (!hit || start.y >= hit.y0 - 1) return e;
    const lo = box.x - box.w / 2 + PORT_CORNER_CLEAR;
    const hi = box.x + box.w / 2 - PORT_CORNER_CLEAR;
    const sides = [hit.x0, hit.x1]
      .filter((x) => x >= lo && x <= hi)
      .sort((a, b) => Math.abs(a - end.x) - Math.abs(b - end.x));
    const x = sides[0];
    if (x === undefined) return e;
    const step = (hit.y0 - start.y) / 5;
    changed = true;
    return {
      ...e,
      points: [
        ...pts.slice(0, k + 1),
        { x: start.x, y: start.y + step },
        { x, y: start.y + 2 * step },
        { x, y: start.y + 3 * step },
        { x, y: start.y + 4 * step },
        { x, y: end.y },
      ],
    };
  });
  return changed ? { ...layout, edges } : layout;
}

/**
 * Float notes beside their boxes on the chosen layout (runs after variant
 * selection — notes don't affect scoring). `no-notes` opts out. A note placed
 * above/left can land off-canvas, so the whole layout is shifted to fit.
 * Un-annotated diagrams are returned unchanged (min coords stay ≥ 0).
 */
function attachNotes(
  layout: BLLayoutResult,
  parsed: ParsedBoxesAndLines,
  collapsedNotes?: ReadonlySet<number>
): BLLayoutResult {
  const notesSuppressed = parsed.options?.['no-notes'] === 'on';
  const noteByNode =
    notesSuppressed || !parsed.notes
      ? new Map()
      : resolveNotes(
          parsed.notes,
          parsed.nodes.map((n) => ({ id: n.label, label: n.label }))
        );
  if (noteByNode.size === 0) return layout;

  const placed = buildPlacedNotes(
    layout.nodes.map((n) => ({
      id: n.label,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
    })),
    noteByNode,
    layoutRankdir(parsed),
    collapsedNotes
  );
  const notedNodes: BLLayoutNode[] = layout.nodes.map((n) => {
    const note = placed.get(n.label);
    return note ? { ...n, note } : n;
  });

  // Content bbox over nodes (+ their floated notes) and groups — matches the
  // prior max-extent computation plus the notes.
  let bbMinX = Infinity;
  let bbMinY = Infinity;
  let bbMaxX = -Infinity;
  let bbMaxY = -Infinity;
  const extend = (l: number, t: number, r: number, b: number): void => {
    if (l < bbMinX) bbMinX = l;
    if (t < bbMinY) bbMinY = t;
    if (r > bbMaxX) bbMaxX = r;
    if (b > bbMaxY) bbMaxY = b;
  };
  for (const n of notedNodes) {
    extend(
      n.x - n.width / 2,
      n.y - n.height / 2,
      n.x + n.width / 2,
      n.y + n.height / 2
    );
    if (n.note && !n.note.collapsed) {
      extend(
        n.x + n.note.x,
        n.y + n.note.y,
        n.x + n.note.x + n.note.width,
        n.y + n.note.y + n.note.height
      );
    }
  }
  for (const grp of layout.groups) {
    extend(
      grp.x - grp.width / 2,
      grp.y - grp.height / 2,
      grp.x + grp.width / 2,
      grp.y + grp.height / 2
    );
  }
  if (!Number.isFinite(bbMinX)) return { ...layout, nodes: notedNodes };

  const { shiftX, shiftY } = noteCanvasShift(bbMinX, bbMinY);
  const shifted = shiftX !== 0 || shiftY !== 0;
  const finalNodes = shifted
    ? notedNodes.map((n) => ({ ...n, x: n.x + shiftX, y: n.y + shiftY }))
    : notedNodes;
  const finalEdges = shifted
    ? layout.edges.map((e) => ({
        ...e,
        points: e.points.map((pt) => ({ x: pt.x + shiftX, y: pt.y + shiftY })),
        ...(e.labelX !== undefined && { labelX: e.labelX + shiftX }),
        ...(e.labelY !== undefined && { labelY: e.labelY + shiftY }),
        // labelWidth/labelHeight/labelLines are shift-invariant — carried via spread.
      }))
    : layout.edges;
  const finalGroups = shifted
    ? layout.groups.map((grp) => ({
        ...grp,
        x: grp.x + shiftX,
        y: grp.y + shiftY,
      }))
    : layout.groups;

  return {
    nodes: finalNodes,
    edges: finalEdges,
    groups: finalGroups,
    width: bbMaxX + shiftX + MARGIN,
    height: bbMaxY + shiftY + MARGIN,
  };
}

/**
 * Assign parallel-edge fan offsets on any layout (engine-agnostic). Edges sharing
 * an unordered {source,target} pair are spread into lanes either side of the line
 * joining their two boxes; beyond `MAX_PARALLEL_EDGES` the extras are dropped
 * (`parallelCount: 0` ⇒ renderer skips them). The ELK path computes this inside
 * extractLayout; the search engine produces a single set of points per pair, so it
 * needs the same offsets applied here.
 *
 * 🔴 The lane order comes from the PORTS, not from the edge's index in the group.
 * Assigning by index was blind to the fact that the router has usually separated
 * the two ends already, so a two-way pair could be handed the offsets that drag
 * each edge across the other: on a bare two-node diagram the A→B edge left both
 * boxes 19px BELOW the B→A edge and was then pushed 11px above it in the middle,
 * leaving the two curves 2.8px apart and reading as one line. On a real diagram
 * with a wider port gap the same swap became two true crossings per pair, and the
 * two-way pairs were the only thing crossing on the whole canvas (#642).
 *
 * 🔴 The offset runs PERPENDICULAR to that line, not down the page. A plain y
 * offset is a sideways spread only while the pair happens to be horizontal; on a
 * TB diagram the two boxes sit above one another and shifting in y moves the lane
 * ALONG its own edge, separating nothing.
 */
/**
 * Pull apart edge ends that land within MIN_PORT_GAP of each other on the same
 * side of the same box (#932). Each router picks its ports alone, so two edges
 * between the same boxes, or several converging on one, can meet a face a few
 * pixels apart and their arrowheads merge into one blot — 11–13px on the OAUTH
 * fixture. Only the end point moves, along the face it already sits on, and
 * only on a face that is crowded; everything else is returned untouched.
 */
function spreadCrowdedPorts(layout: BLLayoutResult): BLLayoutResult {
  type Box = { x: number; y: number; w: number; h: number };
  const boxes = new Map<string, Box>();
  for (const n of layout.nodes)
    boxes.set(n.label, { x: n.x, y: n.y, w: n.width, h: n.height });
  for (const g of layout.groups)
    if (g.collapsed)
      boxes.set('__group_' + g.label, {
        x: g.x,
        y: g.y,
        w: g.width,
        h: g.height,
      });

  // (box, side) -> the ends sitting on it. `along` is the coordinate that
  // varies along that side: x on top/bottom, y on left/right.
  type End = { edge: number; last: boolean; along: number };
  const faces = new Map<string, { box: Box; horiz: boolean; ends: End[] }>();
  const onSide = (box: Box, p: { x: number; y: number }) => {
    const E = 1;
    const l = box.x - box.w / 2;
    const r = box.x + box.w / 2;
    const t = box.y - box.h / 2;
    const b = box.y + box.h / 2;
    if (p.x < l - E || p.x > r + E || p.y < t - E || p.y > b + E) return null;
    if (Math.abs(p.y - t) <= E) return 'top';
    if (Math.abs(p.y - b) <= E) return 'bottom';
    if (Math.abs(p.x - l) <= E) return 'left';
    if (Math.abs(p.x - r) <= E) return 'right';
    return null;
  };
  layout.edges.forEach((e, i) => {
    if (e.source === e.target || e.points.length < 2) return;
    for (const last of [false, true]) {
      const id = last ? e.target : e.source;
      const box = boxes.get(id);
      const p = last ? e.points[e.points.length - 1]! : e.points[0]!;
      if (!box) continue;
      const side = onSide(box, p);
      if (!side) continue;
      const horiz = side === 'top' || side === 'bottom';
      const key = `${id}\x00${side}`;
      let f = faces.get(key);
      if (!f) faces.set(key, (f = { box, horiz, ends: [] }));
      f.ends.push({ edge: i, last, along: horiz ? p.x : p.y });
    }
  });

  // `${edge}:${last}` -> where that end goes along its face
  const moved = new Map<string, { along: number; horiz: boolean }>();
  for (const { box, horiz, ends } of faces.values()) {
    if (ends.length < 2) continue;
    ends.sort((a, b) => a.along - b.along || a.edge - b.edge);
    let crowded = false;
    for (let k = 1; k < ends.length; k++)
      if (ends[k]!.along - ends[k - 1]!.along < MIN_PORT_GAP) crowded = true;
    if (!crowded) continue;
    const half = (horiz ? box.w : box.h) / 2 - PORT_CORNER_CLEAR;
    const ctr = horiz ? box.x : box.y;
    if (half <= 0) continue;
    const gap = Math.min(MIN_PORT_GAP, (2 * half) / (ends.length - 1));
    const mean = ends.reduce((acc, e) => acc + e.along, 0) / ends.length;
    const span = gap * (ends.length - 1);
    const first = Math.max(
      ctr - half,
      Math.min(ctr + half - span, mean - span / 2)
    );
    ends.forEach((e, k) => {
      moved.set(`${e.edge}:${e.last}`, { along: first + k * gap, horiz });
    });
  }
  if (moved.size === 0) return layout;

  return {
    ...layout,
    edges: layout.edges.map((e, i) => {
      const a = moved.get(`${i}:false`);
      const b = moved.get(`${i}:true`);
      if (a === undefined && b === undefined) return e;
      const pts = e.points.map((p) => ({ x: p.x, y: p.y }));
      const shift = (idx: number, to: { along: number; horiz: boolean }) => {
        if (to.horiz) pts[idx]!.x = to.along;
        else pts[idx]!.y = to.along;
      };
      if (a !== undefined) shift(0, a);
      if (b !== undefined) shift(pts.length - 1, b);
      return { ...e, points: pts };
    }),
  };
}

/** Furthest any routed point strays from the straight line between the two
 *  ports — 0 for a straight edge, large for a loop around other boxes. */
function routeDetour(points: readonly { x: number; y: number }[]): number {
  const s = points[0];
  const t = points[points.length - 1];
  if (!s || !t) return 0;
  const dx = t.x - s.x;
  const dy = t.y - s.y;
  const len = Math.hypot(dx, dy);
  let worst = 0;
  for (const p of points) {
    const d =
      len < 1e-6
        ? Math.hypot(p.x - s.x, p.y - s.y)
        : Math.abs((p.x - s.x) * dy - (p.y - s.y) * dx) / len;
    if (d > worst) worst = d;
  }
  return worst;
}

function applyParallelEdgeOffsets(layout: BLLayoutResult): BLLayoutResult {
  const groups = new Map<string, number[]>();
  layout.edges.forEach((e, i) => {
    const [a, b] =
      e.source < e.target ? [e.source, e.target] : [e.target, e.source];
    const key = `${a}\x00${b}`;
    const arr = groups.get(key);
    if (arr) arr.push(i);
    else groups.set(key, [i]);
  });
  if ([...groups.values()].every((g) => g.length < 2)) return layout;

  // Endpoint boxes, so a group can be given a direction. Collapsed groups are
  // edge endpoints too (`__group_<label>`), exactly as in the pierce detector.
  const centre = new Map<string, { x: number; y: number }>();
  for (const n of layout.nodes) centre.set(n.label, { x: n.x, y: n.y });
  for (const g of layout.groups)
    if (g.collapsed) centre.set('__group_' + g.label, { x: g.x, y: g.y });

  const yOffset = new Array<number>(layout.edges.length).fill(0);
  const count = new Array<number>(layout.edges.length).fill(1);
  const normal: ({ x: number; y: number } | undefined)[] = new Array<
    { x: number; y: number } | undefined
  >(layout.edges.length).fill(undefined);
  for (const [key, idxs] of groups) {
    const kept = idxs.slice(0, MAX_PARALLEL_EDGES);
    for (const drop of idxs.slice(MAX_PARALLEL_EDGES)) count[drop] = 0;
    // 🔴 Only edges the router drew as a roughly straight line are fanned. The
    // fan REPLACES the route with a straight port-to-port line, and it runs after
    // the search scored the layout, so replacing a detour threw away the very
    // path that kept the edge clear — on the OAUTH fixture two loops routed
    // around everything became straight lines through the Resource Server box
    // and the Protected APIs group, and the labels were placed on those (#932).
    // A detoured edge is already apart from its siblings, so it keeps its route.
    const capped = kept.filter(
      (idx) => routeDetour(layout.edges[idx]!.points) <= DETOUR_TOLERANCE
    );
    if (capped.length < 2) continue;

    // Lane direction: perpendicular to the line between the two boxes. A self
    // pair, or an endpoint that isn't a box, leaves the old straight-down
    // normal — the renderer's self-loop path draws those, not this fan.
    const sep = key.indexOf('\x00');
    const ca = centre.get(key.slice(0, sep));
    const cb = centre.get(key.slice(sep + 1));
    let nx = 0;
    let ny = 1;
    if (ca && cb) {
      const dx = cb.x - ca.x;
      const dy = cb.y - ca.y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-6) {
        nx = -dy / len;
        ny = dx / len;
      }
    }

    // Where each edge's own ports already sit on that axis. Ties keep the
    // group's insertion order, so the assignment stays deterministic.
    const ordered = capped
      .map((idx) => {
        const pts = layout.edges[idx]!.points;
        const p0 = pts[0];
        const p1 = pts[pts.length - 1];
        const mx = ((p0?.x ?? 0) + (p1?.x ?? 0)) / 2;
        const my = ((p0?.y ?? 0) + (p1?.y ?? 0)) / 2;
        return { idx, along: mx * nx + my * ny };
      })
      .sort((p, q) => p.along - q.along || p.idx - q.idx);

    ordered.forEach(({ idx }, j) => {
      yOffset[idx] = (j - (capped.length - 1) / 2) * PARALLEL_SPACING;
      count[idx] = capped.length;
      normal[idx] = { x: nx, y: ny };
    });
  }
  return {
    ...layout,
    edges: layout.edges.map((e, i) => {
      const off = yOffset[i]!;
      const cnt = count[i]!;
      const base = { ...e, yOffset: off, parallelCount: cnt };
      if (off === 0 || cnt <= 1) return base;
      // 🔴 Build the fan HERE, not at render time. This used to set only the
      // offset and leave `points` alone; the renderer then discarded `points`
      // entirely and drew a five-point fan from the endpoints. So the label —
      // placed by placeEdgeLabels against `points`, one step later — sat on a
      // curve that was never drawn. Where the router had taken a long detour and
      // the fan drew a short direct line, that put the label 216px from its own
      // edge, over blank canvas (#640). 28% of real boxes-and-lines diagrams
      // carry at least one fanned edge, and no gallery fixture does.
      const s = e.points[0];
      const t = e.points[e.points.length - 1];
      if (!s || !t) return base;
      const n = normal[i] ?? { x: 0, y: 1 };
      // A point `u` of the way along the straight port-to-port line, pushed
      // `k · off` off it along the lane normal. Interpolating BOTH coordinates
      // is what keeps a slanted pair straight — the y used to be pinned to the
      // near port's y while x moved, which kinked every non-horizontal fan.
      const at = (u: number, k: number) => ({
        x: s.x + (t.x - s.x) * u + n.x * off * k,
        y: s.y + (t.y - s.y) * u + n.y * off * k,
      });
      return {
        ...base,
        points: [
          { x: s.x, y: s.y }, // port
          at(0.15, 0.5), // separate
          at(0.5, 1), // full spread
          at(0.85, 0.5), // converge
          { x: t.x, y: t.y }, // port
        ],
      };
    }),
  };
}
