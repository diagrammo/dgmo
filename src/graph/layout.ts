import dagre from '@dagrejs/dagre';
import type { GraphLabel } from '@dagrejs/dagre';
import {
  layoutInPlace,
  type DagreInput,
  type DagreLaidOut,
} from '../utils/dagre-laid-out';
import { Bounds, shiftLayout } from '../utils/bounds';
import type {
  ParsedGraph,
  GraphNode,
  GraphEdge,
  GraphGroup,
  GraphShape,
  GraphNote,
} from './types';
import { resolveNotes } from './notes';
import { noteBoxSize } from '../utils/note-box';
import { placeNotes, noteCanvasShift } from '../utils/notes';
import { unbundleEdges, withoutApproach } from './edge-ports';
import { ARROWHEAD_WIDTH, ARROWHEAD_HEIGHT } from '../utils/visual-conventions';
import {
  LABEL_BREAK_ESCAPE,
  measureText,
  splitLabelBreaks,
} from '../utils/text-measure';
import { elbowRetryEdges } from './retry-elbow';
import {
  countEdgeNodePierces,
  countSplineCrossings,
} from '../boxes-and-lines/layout-search';
import type { BLLayoutResult } from '../boxes-and-lines/layout';
import type { WrappedDescLine } from '../utils/wrapped-desc';
import {
  dagreScored,
  searchPlacement,
  SEARCH_SIZE_LIMIT,
  sourceOrder,
  type Pt,
  type Shuffle,
} from '../utils/placement-search';

/** The renderers' edge-label size, before canvas scaling. */
const EDGE_LABEL_FONT_SIZE = 11;
/** A label's padding (8) plus an 8 px run of edge either side of it. */
const LABEL_RANK_ROOM = 24;

export type NoteSide = 'above' | 'below' | 'left' | 'right';

/** A note box positioned relative to its anchor node's center. */
export interface NoteLayout {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Which side of the node the box sits on (drives the connector). */
  readonly side: NoteSide;
  /** Resolved hex accent (border + faded fill); default yellow if absent. */
  readonly color?: string;
  readonly lines: readonly WrappedDescLine[];
  readonly lineNumber: number;
  readonly endLineNumber: number;
  /**
   * When true the note is collapsed: the renderer draws a small badge at
   * the node corner instead of the floated box, and `x/y/width/height/side/
   * lines` are unused. Collapsed notes reserve no layout space.
   */
  readonly collapsed?: boolean;
}

export interface LayoutNode {
  readonly id: string;
  readonly label: string;
  readonly shape: GraphShape;
  readonly color?: string;
  readonly group?: string;
  /** §1.4 tag metadata carried through from the parsed node (state only). */
  readonly metadata?: Readonly<Record<string, string>>;
  readonly lineNumber: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /**
   * A note floated beside this node. The shape keeps its natural dagre
   * position and dimensions (so its edges stay connected) — the note is
   * placed in adjacent space and the canvas bounds are expanded to fit
   * it. Absent on un-annotated nodes.
   */
  readonly note?: NoteLayout;
}

export interface LayoutEdge {
  readonly source: string;
  readonly target: string;
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly label?: string;
  readonly lineNumber: number;
}

export interface LayoutGroup {
  readonly id: string;
  readonly label: string;
  readonly color?: string;
  /** The group's own tag metadata, carried through so the renderer can tint
   *  the frame from the active tag group (#585). */
  readonly metadata?: Readonly<Record<string, string>>;
  readonly lineNumber: number;
  readonly collapsed?: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutOptions {
  /** Map of group ID → number of child nodes (for collapsed groups) */
  collapsedChildCounts?: Map<string, number>;
  /** Original groups before collapse (includes collapsed ones) */
  originalGroups?: readonly GraphGroup[];
  /**
   * 1-based source line numbers of notes the user has collapsed. A
   * collapsed note renders as a corner badge and reserves no space.
   */
  collapsedNotes?: ReadonlySet<number>;
}

export interface LayoutResult {
  readonly nodes: readonly LayoutNode[];
  readonly edges: readonly LayoutEdge[];
  readonly groups: readonly LayoutGroup[];
  readonly width: number;
  readonly height: number;
}

const GROUP_PADDING = 20;

/** A flowchart node label longer than this many characters wraps. */
const LABEL_WRAP_CHARS = 24;

/** Line advance of a wrapped node label, at the 13px node font. */
export const NODE_LABEL_LINE_HEIGHT = 16;

/**
 * Split a flowchart node label at word boundaries. A label of at most
 * `LABEL_WRAP_CHARS` stays on one line; a longer one takes the fewest
 * lines of at most that width, then the width narrows while the line
 * count holds, so the lines come out about even. A word longer than the
 * limit keeps a line of its own. The renderer draws exactly these lines.
 */
export function wrapNodeLabel(label: string): string[] {
  // The author's `\n` breaks first; each piece then wraps on its own.
  if (label.includes(LABEL_BREAK_ESCAPE))
    return splitLabelBreaks(label).flatMap(wrapNodeLabel);
  const words = label.trim().split(/\s+/);
  if (label.length <= LABEL_WRAP_CHARS || words.length < 2) return [label];
  const greedy = (limit: number): string[] => {
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      if (line && line.length + 1 + word.length > limit) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
    return lines;
  };
  let best = greedy(LABEL_WRAP_CHARS);
  for (let limit = LABEL_WRAP_CHARS - 1; limit > 0; limit--) {
    const lines = greedy(limit);
    if (lines.length > best.length) break;
    best = lines;
  }
  return best;
}

function computeNodeWidth(lines: readonly string[], shape: GraphShape): number {
  if (shape === 'pseudostate') return 24;
  const longest = Math.max(...lines.map((l) => l.length));
  const base = Math.max(120, longest * 9 + 40);
  if (shape === 'subroutine') return base + 10;
  return base;
}

function computeNodeHeight(lineCount: number, shape: GraphShape): number {
  if (shape === 'pseudostate') return 24;
  // A diamond narrows toward its points, so each extra line buys twice
  // the advance to keep the outer lines inside it.
  const extra = (lineCount - 1) * NODE_LABEL_LINE_HEIGHT;
  return shape === 'decision' ? 60 + extra * 2 : 50 + extra;
}

const newDagreGraph = (): DagreInput =>
  new dagre.graphlib.Graph({ compound: true });
type DagreGraph = DagreLaidOut;

// What the renderers draw around an edge label (flowchart- and
// state-renderer): `LABEL_PAD` beside the text, `LABEL_H` tall, its centre
// `PERP_OFFSET` off the route's middle waypoint.
const EDGE_LABEL_PAD = 8;
const EDGE_LABEL_H = 16;
const EDGE_LABEL_PERP_OFFSET = 10;

/**
 * Grow `bb` to cover everything drawn for each edge (#2436): its waypoints,
 * its arrowhead (an `ARROWHEAD_WIDTH` deep triangle ending at the last
 * point, aligned with the last segment) and its label box. The label is
 * taken where the renderers first put it: `PERP_OFFSET` to the left of the
 * middle waypoint. Where a renderer may put it on the other side instead —
 * a self-loop, or one of a two-way pair — both sides are covered. A label
 * the renderer later slides along its edge or stacks below another is not
 * followed.
 */
function addEdgeExtents(bb: Bounds, edges: readonly LayoutEdge[]): void {
  const pairs = new Set(edges.map((e) => `${e.source}\u0000${e.target}`));
  for (const edge of edges) {
    const pts = edge.points;
    bb.addPoints(pts);
    if (pts.length < 2) continue;
    const end = pts[pts.length - 1]!;
    const prev = pts[pts.length - 2]!;
    const len = Math.hypot(end.x - prev.x, end.y - prev.y);
    if (len > 0) {
      const ux = (end.x - prev.x) / len;
      const uy = (end.y - prev.y) / len;
      const bx = end.x - ux * ARROWHEAD_WIDTH;
      const by = end.y - uy * ARROWHEAD_WIDTH;
      const hx = (-uy * ARROWHEAD_HEIGHT) / 2;
      const hy = (ux * ARROWHEAD_HEIGHT) / 2;
      bb.addPoints([
        { x: bx + hx, y: by + hy },
        { x: bx - hx, y: by - hy },
      ]);
    }
    if (!edge.label) continue;
    const route = withoutApproach(pts);
    const midIdx = Math.floor(route.length / 2);
    const mid = route[midIdx]!;
    const before = route[Math.max(0, midIdx - 1)]!;
    const after = route[Math.min(route.length - 1, midIdx + 1)]!;
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const dlen = Math.hypot(dx, dy);
    const halfW =
      (measureText(edge.label, EDGE_LABEL_FONT_SIZE) + EDGE_LABEL_PAD) / 2;
    // The renderers draw the box from (cy - h/2 - 1) down.
    const addLabelAt = (cx: number, cy: number) =>
      bb.add(
        cx - halfW,
        cy - EDGE_LABEL_H / 2 - 1,
        cx + halfW,
        cy + EDGE_LABEL_H / 2 - 1
      );
    if (dlen === 0) {
      addLabelAt(mid.x, mid.y);
      continue;
    }
    const ox = (-dy / dlen) * EDGE_LABEL_PERP_OFFSET;
    const oy = (dx / dlen) * EDGE_LABEL_PERP_OFFSET;
    addLabelAt(mid.x + ox, mid.y + oy);
    if (
      edge.source === edge.target ||
      pairs.has(`${edge.target}\u0000${edge.source}`)
    )
      addLabelAt(mid.x - ox, mid.y - oy);
  }
}

export function layoutGraph(
  graph: ParsedGraph,
  options?: LayoutOptions
): LayoutResult {
  const collapsedChildCounts = options?.collapsedChildCounts;
  const originalGroups = options?.originalGroups;
  const collapsedNotes = options?.collapsedNotes;

  // Collapsed groups become synthetic nodes in the graph
  const collapsedGroupNodes: GraphNode[] = [];
  if (collapsedChildCounts && originalGroups) {
    for (const group of originalGroups) {
      if (collapsedChildCounts.has(group.id)) {
        const count = collapsedChildCounts.get(group.id)!;
        collapsedGroupNodes.push({
          id: group.id,
          label: `${group.label} (${count} state${count !== 1 ? 's' : ''})`,
          shape: 'state',
          lineNumber: group.lineNumber,
          ...(group.color && { color: group.color }),
        });
      }
    }
  }

  const allNodes = [...graph.nodes, ...collapsedGroupNodes];

  if (allNodes.length === 0) {
    return { nodes: [], edges: [], groups: [], width: 0, height: 0 };
  }

  // Build a lookup for original node data
  const nodeDataMap = new Map<string, GraphNode>();
  for (const node of allNodes) {
    nodeDataMap.set(node.id, node);
  }

  // Resolve note anchors (no diagnostics here — the parser already
  // emitted them). `no-notes` drops the reserved footprint entirely so
  // layout matches an un-annotated diagram (ADR-4 / AC8).
  const notesSuppressed = graph.options?.['no-notes'] === 'on';
  const noteByNode =
    notesSuppressed || !graph.notes
      ? new Map<string, GraphNote>()
      : resolveNotes(graph.notes, graph.nodes);

  // Pre-computed note geometry, keyed by node id, threaded into LayoutNode.
  // The note does NOT change the node's dagre dims — the shape keeps its
  // position and its edge connections; the note floats beside it and the
  // canvas bounds are expanded to fit it.
  interface NoteGeom {
    noteW: number;
    noteH: number;
    color?: string;
    lines: WrappedDescLine[];
    lineNumber: number;
    endLineNumber: number;
  }
  const noteGeoms = new Map<string, NoteGeom>();
  for (const node of allNodes) {
    const note = noteByNode.get(node.id);
    if (note) {
      const size = noteBoxSize(note.body);
      noteGeoms.set(node.id, {
        noteW: size.width,
        noteH: size.height,
        ...(note.color && { color: note.color }),
        lines: size.lines,
        lineNumber: note.lineNumber,
        endLineNumber: note.endLineNumber,
      });
    }
  }

  // Build edge lookup for original data
  const edgeDataMap = new Map<string, GraphEdge>();
  for (const edge of graph.edges) {
    const key = `${edge.source}->${edge.target}`;
    edgeDataMap.set(key, edge);
  }

  // Seed dagre so a node's children read left-to-right in source-definition
  // order (the first-defined branch sits leftmost). dagre's ordering pass is
  // initialized from edge-insertion order, and empirically the first sibling
  // edge inserted lands RIGHTMOST — so we insert each source node's outgoing
  // edges in REVERSE source order while preserving the order sources first
  // appear (keeps multi-root and cross-parent order intact). Crossing
  // minimization still runs on top; this only biases ties toward source order.
  const outgoingBySource = new Map<string, GraphEdge[]>();
  for (const edge of graph.edges) {
    let group = outgoingBySource.get(edge.source);
    if (!group) {
      group = [];
      outgoingBySource.set(edge.source, group);
    }
    group.push(edge);
  }
  const edgeOrder: GraphEdge[] = [];
  for (const group of outgoingBySource.values())
    for (let i = group.length - 1; i >= 0; i--) edgeOrder.push(group[i]!);

  // Left to right, an edge label's width lies across the gap between ranks
  // and routinely exceeds it, so the gap widens to the widest label plus room
  // either side (#1948). Top to bottom the gap only has to fit a label's
  // height, which the default already does.
  let ranksep = 60;
  if (graph.direction === 'LR')
    for (const e of graph.edges)
      if (e.label)
        ranksep = Math.max(
          ranksep,
          measureText(e.label, EDGE_LABEL_FONT_SIZE) + LABEL_RANK_ROOM
        );

  // One dagre placement. `shuffle` (a seeded search candidate) varies the
  // insertion order of the edges, which is what dagre's within-rank ordering
  // starts from; without it the order is the source-order bias above. Nodes
  // keep their source order, as in class and ER (#2871): under dagre 3.1.5 no
  // node shuffle of the full flowchart fixture reached zero crossings in 12
  // seeds, and an edge shuffle did at the sixth (#3372).
  const place = (
    ranker: NonNullable<GraphLabel['ranker']>,
    shuffle?: Shuffle
  ): DagreGraph => {
    const ord = shuffle ?? sourceOrder;
    const g = newDagreGraph();
    g.setGraph({
      rankdir: graph.direction,
      ranker,
      nodesep: 50,
      ranksep,
      edgesep: 20,
    });
    g.setDefaultEdgeLabel(() => ({}));

    // Add group parent nodes (only non-collapsed groups)
    if (graph.groups) {
      for (const group of graph.groups) {
        g.setNode(group.id, {
          label: group.label,
          clusterLabelPos: 'top',
        });
      }
    }

    // Add nodes with their natural dimensions (notes never inflate them).
    for (const node of sourceOrder(allNodes)) {
      // Only flowcharts wrap; a state draws the lines its author broke.
      const lines =
        graph.type === 'flowchart'
          ? wrapNodeLabel(node.label)
          : splitLabelBreaks(node.label);
      const width = computeNodeWidth(lines, node.shape);
      const height = computeNodeHeight(lines.length, node.shape);
      g.setNode(node.id, { label: node.label, width, height });

      // Set parent for grouped nodes (only for non-collapsed groups)
      if (node.group && graph.groups?.some((gr) => gr.id === node.group)) {
        g.setParent(node.id, node.group);
      }
    }

    for (const edge of ord(edgeOrder)) {
      g.setEdge(edge.source, edge.target, {
        label: edge.label ?? '',
      });
    }

    layoutInPlace(g);
    return g;
  };

  // The scorers read the nodes as boxes and the edges in `graph.edges` order,
  // so a rerouted edge maps back by index.
  // Each group box as it will be drawn (members' bounds, padded), so an edge
  // run through a group holding neither endpoint counts against a placement.
  const scoredGroups = (graph.groups ?? []).filter((gr) => gr.nodeIds.length);
  const { g, edgePoints } = searchPlacement(graph.direction, place, (lay) => ({
    ...dagreScored(lay, allNodes, graph.edges),
    groups: scoredGroups.map((gr) => {
      const box = new Bounds();
      for (const id of gr.nodeIds) {
        const n = lay.node(id) as
          Parameters<Bounds['addCentred']>[0] | undefined;
        if (n) box.addCentred(n);
      }
      const r = box.padded(GROUP_PADDING);
      return {
        id: gr.id,
        x: r.x + r.width / 2,
        y: r.y + r.height / 2,
        width: r.width,
        height: r.height,
        members: gr.nodeIds,
      };
    }),
  }));

  // Extract positioned nodes
  const collapsedGroupIds = collapsedChildCounts
    ? new Set(collapsedChildCounts.keys())
    : new Set<string>();

  // Positioned nodes (no notes yet) — feeds collision-aware placement.
  const basePositioned = allNodes.map((node) => {
    const pos = g.node(node.id);
    return { node, x: pos.x, y: pos.y, width: pos.width, height: pos.height };
  });

  // The final edge routes, in `graph.edges` order: the search's bent copies
  // or dagre's own, with parallel edges fanned apart, arrivals that land on
  // one spot spread along their target's side, and every arrival turned
  // square to the face it meets (#1839).
  // A scoring view of a set of routes; `only` limits it to those edges.
  const scored = (
    rs: readonly (readonly Pt[])[],
    only?: readonly number[]
  ): BLLayoutResult =>
    ({
      nodes: basePositioned.map((p) => ({ ...p, label: p.node.id })),
      edges: (only ?? graph.edges.map((_, i) => i)).map((i) => ({
        ...graph.edges[i]!,
        points: rs[i],
      })),
      groups: [],
      width: 0,
      height: 0,
    }) as unknown as BLLayoutResult;
  const unbundled = unbundleEdges(
    graph.edges,
    graph.edges.map(
      (e, i) => edgePoints?.[i] ?? g.edge(e.source, e.target)?.points ?? []
    ),
    new Map(
      basePositioned.map((p) => [p.node.id, { ...p, shape: p.node.shape }])
    ),
    // Past the search's size limit the arrivals are squared all at once and
    // only node pierces are checked: scoring each one by an all-pairs
    // crossing count grew with the square of the diagram (#1890).
    graph.nodes.length + graph.edges.length > SEARCH_SIZE_LIMIT
      ? () => 0
      : (rs, only) => countSplineCrossings(scored(rs, only)),
    (rs, only) => countEdgeNodePierces(scored(rs, only)),
    graph.type === 'state'
  );
  // A flowchart's retry loop between adjacent ranks leaves its column as an
  // elbow instead of running along the forward edge (#2034).
  const routes =
    graph.type === 'flowchart'
      ? elbowRetryEdges(
          graph.edges,
          unbundled,
          new Map(basePositioned.map((p) => [p.node.id, p])),
          graph.direction,
          graph.nodes.length + graph.edges.length > SEARCH_SIZE_LIMIT
            ? () => 0
            : (rs) => countSplineCrossings(scored(rs))
        )
      : unbundled;

  // ── Collision-aware note placement (shared `utils/notes`) ───
  // The note floats beside its node WITHOUT moving it: try the default
  // side, flip to the opposite, then push outward past blockers — each
  // placed note becoming an obstacle for later notes. Collapsed notes
  // reserve no space (drawn as a corner badge).
  const noteRequests = basePositioned
    .filter((p) => noteGeoms.has(p.node.id))
    .map((p) => {
      const ng = noteGeoms.get(p.node.id)!;
      return {
        key: p.node.id,
        node: { x: p.x, y: p.y, width: p.width, height: p.height },
        noteW: ng.noteW,
        noteH: ng.noteH,
        collapsed: collapsedNotes?.has(ng.lineNumber) ?? false,
      };
    });
  const placements = placeNotes(
    basePositioned.map((p) => ({
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
    })),
    noteRequests,
    graph.direction === 'LR' ? 'LR' : 'TB',
    routes
  );

  const layoutNodes: LayoutNode[] = basePositioned.map((p): LayoutNode => {
    const node = p.node;
    const ng = noteGeoms.get(node.id);
    const placed = placements.get(node.id);
    return {
      id: node.id,
      label: node.label,
      shape: node.shape,
      ...(node.color !== undefined && { color: node.color }),
      ...(node.group !== undefined && { group: node.group }),
      ...(node.metadata !== undefined && { metadata: node.metadata }),
      lineNumber: node.lineNumber,
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
      ...(ng &&
        placed && {
          // Local coords relative to the node center (translate origin).
          note: placed.collapsed
            ? {
                x: 0,
                y: 0,
                width: 0,
                height: 0,
                side: 'right',
                ...(ng.color && { color: ng.color }),
                lines: [],
                lineNumber: ng.lineNumber,
                endLineNumber: ng.endLineNumber,
                collapsed: true,
              }
            : {
                x: placed.x,
                y: placed.y,
                width: ng.noteW,
                height: ng.noteH,
                side: placed.side,
                ...(ng.color && { color: ng.color }),
                lines: ng.lines,
                lineNumber: ng.lineNumber,
                endLineNumber: ng.endLineNumber,
              },
        }),
    };
  });

  // Extract edge waypoints
  const layoutEdges: LayoutEdge[] = graph.edges.map((edge, i): LayoutEdge => {
    return {
      source: edge.source,
      target: edge.target,
      points: routes[i]!,
      ...(edge.label !== undefined && { label: edge.label }),
      lineNumber: edge.lineNumber,
    };
  });

  // Compute group bounding boxes from member node positions
  // Collapsed groups are included as layout groups with collapsed=true
  // (their synthetic node is in layoutNodes for positioning)
  const layoutGroups: LayoutGroup[] = [];
  const allGroups = graph.groups ?? [];

  // Also include collapsed groups from originalGroups
  if (originalGroups) {
    for (const group of originalGroups) {
      if (collapsedGroupIds.has(group.id)) {
        const syntheticNode = layoutNodes.find((n) => n.id === group.id);
        if (syntheticNode) {
          layoutGroups.push({
            id: group.id,
            label: group.label,
            ...(group.color !== undefined && { color: group.color }),
            ...(group.metadata && { metadata: group.metadata }),
            lineNumber: group.lineNumber,
            collapsed: true,
            x: syntheticNode.x - syntheticNode.width / 2,
            y: syntheticNode.y - syntheticNode.height / 2,
            width: syntheticNode.width,
            height: syntheticNode.height,
          });
        }
      }
    }
  }

  if (allGroups.length > 0) {
    const nodeMap = new Map(layoutNodes.map((n) => [n.id, n]));
    for (const group of allGroups) {
      const members = group.nodeIds
        .map((id) => nodeMap.get(id))
        .filter((n): n is LayoutNode => n !== undefined);

      if (members.length === 0) {
        layoutGroups.push({
          id: group.id,
          label: group.label,
          ...(group.color !== undefined && { color: group.color }),
          ...(group.metadata && { metadata: group.metadata }),
          lineNumber: group.lineNumber,
          x: 0,
          y: 0,
          width: 0,
          height: 0,
        });
        continue;
      }

      const box = new Bounds();
      for (const member of members) box.addCentred(member);

      layoutGroups.push({
        id: group.id,
        label: group.label,
        ...(group.color !== undefined && { color: group.color }),
        ...(group.metadata && { metadata: group.metadata }),
        lineNumber: group.lineNumber,
        ...box.padded(GROUP_PADDING),
      });
    }
  }

  // Content bounding box over nodes, their (floated) notes, groups, and
  // every edge — its waypoints, its arrowhead and its label. Notes placed
  // above/left of a node can land at negative coordinates, and so can an
  // edge routed around the outside of a dense graph; when either does,
  // everything is shifted so nothing clips (#2436). The edge spline
  // (`curveBasis`) stays inside the hull of its waypoints, so the points
  // bound the drawn path.
  const bb = new Bounds();
  for (const node of layoutNodes) {
    bb.addCentred(node);
    if (node.note) {
      bb.add(
        node.x + node.note.x,
        node.y + node.note.y,
        node.x + node.note.x + node.note.width,
        node.y + node.note.y + node.note.height
      );
    }
  }
  for (const group of layoutGroups) {
    bb.addRect(group);
  }
  addEdgeExtents(bb, layoutEdges);
  bb.orZero();

  // Shift only when content runs off the top/left (note placed above/left).
  const { shiftX, shiftY } = noteCanvasShift(bb.minX, bb.minY);

  const {
    nodes: finalNodes,
    edges: finalEdges,
    groups: finalGroups,
  } = shiftLayout(shiftX, shiftY, layoutNodes, layoutEdges, layoutGroups);

  // Add margin (matches prior behavior: max-edge + 40).
  const totalWidth = bb.maxX + shiftX + 40;
  const totalHeight = bb.maxY + shiftY + 40;

  return {
    nodes: finalNodes,
    edges: finalEdges,
    groups: finalGroups,
    width: totalWidth,
    height: totalHeight,
  };
}
