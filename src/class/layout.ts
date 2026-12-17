import dagre from '@dagrejs/dagre';
import type { GraphLabel } from '@dagrejs/dagre';
import { Bounds, shiftLayout } from '../utils/bounds';
import {
  dagreScored,
  searchPlacement,
  sourceOrder,
  type Shuffle,
} from '../utils/placement-search';
import { measureText } from '../utils/text-measure';
import {
  layoutInPlace,
  type DagreInput,
  type DagreLaidOut,
} from '../utils/dagre-laid-out';
import {
  resolveNotes,
  buildPlacedNotes,
  noteCanvasShift,
  type PlacedNote,
} from '../utils/notes';
import type { ParsedClassDiagram, ClassNode, RelationshipType } from './types';

// ============================================================
// Layout types
// ============================================================

export interface ClassLayoutNode extends ClassNode {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly headerHeight: number;
  readonly fieldsHeight: number;
  readonly methodsHeight: number;
  /** A note floated beside this class (never moves the box). */
  readonly note?: PlacedNote;
}

export interface ClassLayoutOptions {
  /**
   * 1-based source line numbers of notes the user has collapsed. A
   * collapsed note renders as a corner badge and reserves no space.
   */
  collapsedNotes?: ReadonlySet<number>;
}

export interface ClassLayoutEdge {
  readonly source: string;
  readonly target: string;
  readonly type: RelationshipType;
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly label?: string;
  readonly lineNumber: number;
}

export interface ClassLayoutResult {
  readonly nodes: readonly ClassLayoutNode[];
  readonly edges: readonly ClassLayoutEdge[];
  readonly width: number;
  readonly height: number;
}

// ============================================================
// Sizing constants
// ============================================================

const MIN_WIDTH = 140;
const PADDING_X = 24;
const HEADER_BASE = 36;
// Font sizes mirror the renderer: class name at CLASS_FONT_SIZE, members and
// the modifier badge at MEMBER_FONT_SIZE. Keep these in sync with renderer.ts.
const CLASS_FONT_SIZE = 13;
const MEMBER_FONT_SIZE = 11;
const MODIFIER_BADGE = 16; // extra height for <<interface>> etc.
const MEMBER_LINE_HEIGHT = 18;
const COMPARTMENT_PADDING_Y = 8;
const SEPARATOR_HEIGHT = 1;

// ============================================================
// Node sizing
// ============================================================

function computeNodeDimensions(node: ClassNode): {
  width: number;
  height: number;
  headerHeight: number;
  fieldsHeight: number;
  methodsHeight: number;
} {
  const fields = node.members.filter((m) => !m.isMethod);
  const methods = node.members.filter((m) => m.isMethod);
  const isEnum = node.modifier === 'enum';

  // Width: max rendered pixel width of class name, modifier badge, and members.
  // Measure each at the font size the renderer draws it with.
  // The class name is drawn bold; the badge and members below are regular.
  let maxTextWidth = measureText(node.name, CLASS_FONT_SIZE, { bold: true });
  if (node.modifier) {
    // Renderer draws the badge as «modifier» at MEMBER_FONT_SIZE.
    maxTextWidth = Math.max(
      maxTextWidth,
      measureText(`«${node.modifier}»`, MEMBER_FONT_SIZE)
    );
  }
  for (const m of node.members) {
    let memberText = m.name;
    if (m.isMethod) {
      memberText += `(${m.params ?? ''})`;
      if (m.type) memberText += `: ${m.type}`;
    } else if (m.type) {
      memberText += `: ${m.type}`;
    }
    // Add visibility prefix width
    memberText = `+ ${memberText}`;
    maxTextWidth = Math.max(
      maxTextWidth,
      measureText(memberText, MEMBER_FONT_SIZE)
    );
  }
  const width = Math.max(MIN_WIDTH, maxTextWidth + PADDING_X);

  // Header height
  const headerHeight = HEADER_BASE + (node.modifier ? MODIFIER_BADGE : 0);

  // Fields compartment
  let fieldsHeight: number;
  if (isEnum) {
    // Enum values go in fields compartment
    const enumValues = node.members; // all members are enum values
    if (enumValues.length > 0) {
      fieldsHeight =
        COMPARTMENT_PADDING_Y * 2 +
        enumValues.length * MEMBER_LINE_HEIGHT +
        SEPARATOR_HEIGHT;
    } else {
      fieldsHeight = SEPARATOR_HEIGHT + COMPARTMENT_PADDING_Y;
    }
  } else {
    if (fields.length > 0) {
      fieldsHeight =
        COMPARTMENT_PADDING_Y * 2 +
        fields.length * MEMBER_LINE_HEIGHT +
        SEPARATOR_HEIGHT;
    } else {
      // UML: always show attributes compartment
      fieldsHeight = SEPARATOR_HEIGHT + COMPARTMENT_PADDING_Y;
    }
  }

  // Methods compartment (not for enums)
  let methodsHeight = 0;
  if (!isEnum) {
    if (methods.length > 0) {
      methodsHeight =
        COMPARTMENT_PADDING_Y * 2 +
        methods.length * MEMBER_LINE_HEIGHT +
        SEPARATOR_HEIGHT;
    } else {
      // UML: always show methods compartment
      methodsHeight = SEPARATOR_HEIGHT + COMPARTMENT_PADDING_Y;
    }
  }

  const height = headerHeight + fieldsHeight + methodsHeight;

  return { width, height, headerHeight, fieldsHeight, methodsHeight };
}

// ============================================================
// Layout engine
// ============================================================

const newDagreGraph = (): DagreInput => new dagre.graphlib.Graph();
type DagreGraph = DagreLaidOut;

export function layoutClassDiagram(
  parsed: ParsedClassDiagram,
  options?: ClassLayoutOptions
): ClassLayoutResult {
  if (parsed.classes.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }

  // Compute dimensions
  const dimMap = new Map<
    string,
    {
      width: number;
      height: number;
      headerHeight: number;
      fieldsHeight: number;
      methodsHeight: number;
    }
  >();
  for (const node of parsed.classes) {
    dimMap.set(node.id, computeNodeDimensions(node));
  }

  // One dagre placement. `shuffle` (a seeded search candidate, #1240) varies
  // the insertion order of the edges, which is what dagre's within-rank
  // ordering starts from. Classes keep their source order: dagre breaks a
  // cycle in node order, so a shuffled class list mostly turns an edge
  // backward, and the search refuses that candidate (#2871).
  const place = (
    ranker: NonNullable<GraphLabel['ranker']>,
    shuffle?: Shuffle
  ): DagreGraph => {
    const ord = shuffle ?? sourceOrder;
    const g = newDagreGraph();
    g.setGraph({
      rankdir: 'TB',
      ranker,
      nodesep: 60,
      ranksep: 80,
      edgesep: 20,
    });
    g.setDefaultEdgeLabel(() => ({}));
    for (const node of parsed.classes) {
      const dims = dimMap.get(node.id)!;
      g.setNode(node.id, {
        label: node.name,
        width: dims.width,
        height: dims.height,
      });
    }
    for (const rel of ord(parsed.relationships)) {
      g.setEdge(rel.source, rel.target, { label: rel.label ?? '' });
    }
    layoutInPlace(g);
    return g;
  };

  // The placement search (#1240). The scorers read the edges in
  // `parsed.relationships` order, so a rerouted edge maps back by index.
  const { g, edgePoints } = searchPlacement('TB', place, (lay) =>
    dagreScored(lay, parsed.classes, parsed.relationships)
  );

  // ── Notes ──────────────────────────────────────────────────
  // Resolve note anchors (no diagnostics here — the parser already emitted
  // them). `no-notes` drops the reserved footprint so layout matches an
  // un-annotated diagram. The note floats beside its class WITHOUT moving
  // it (class TB layout → default side right).
  const notesSuppressed = parsed.options?.['no-notes'] === 'on';
  const noteByNode =
    notesSuppressed || !parsed.notes
      ? new Map()
      : resolveNotes(
          parsed.notes,
          parsed.classes.map((c) => ({ id: c.id, label: c.name }))
        );
  const placedNotes = buildPlacedNotes(
    parsed.classes.map((node) => {
      const pos = g.node(node.id);
      return {
        id: node.id,
        x: pos.x,
        y: pos.y,
        width: pos.width,
        height: pos.height,
      };
    }),
    noteByNode,
    'TB',
    options?.collapsedNotes
  );

  // Extract positioned nodes
  const layoutNodes: ClassLayoutNode[] = parsed.classes.map((node) => {
    const pos = g.node(node.id);
    const dims = dimMap.get(node.id)!;
    const note = placedNotes.get(node.id);
    return {
      ...node,
      x: pos.x,
      y: pos.y,
      width: dims.width,
      height: dims.height,
      headerHeight: dims.headerHeight,
      fieldsHeight: dims.fieldsHeight,
      methodsHeight: dims.methodsHeight,
      ...(note && { note }),
    };
  });

  // Extract edge waypoints
  const layoutEdges: ClassLayoutEdge[] = parsed.relationships.map((rel, i) => {
    const edgeData = g.edge(rel.source, rel.target);
    const layoutEdge: ClassLayoutEdge = {
      source: rel.source,
      target: rel.target,
      type: rel.type,
      points: edgePoints?.[i] ?? edgeData?.points ?? [],
      ...(rel.label !== undefined && { label: rel.label }),
      lineNumber: rel.lineNumber,
    };
    return layoutEdge;
  });

  // Content bbox over nodes, their (floated) notes and the edge routes. A
  // note placed above/left can land at negative coords, and so can an edge
  // the placement search bent around a class; when either does, shift
  // everything so nothing clips. Otherwise min ≥ 0 → no shift.
  const bb = new Bounds();
  for (const node of layoutNodes) {
    bb.addCentred(node);
    if (node.note && !node.note.collapsed) {
      bb.add(
        node.x + node.note.x,
        node.y + node.note.y,
        node.x + node.note.x + node.note.width,
        node.y + node.note.y + node.note.height
      );
    }
  }
  for (const edge of layoutEdges) {
    bb.addPoints(edge.points);
  }
  bb.orZero();

  const { shiftX, shiftY } = noteCanvasShift(bb.minX, bb.minY);
  const { nodes: finalNodes, edges: finalEdges } = shiftLayout(
    shiftX,
    shiftY,
    layoutNodes,
    layoutEdges
  );

  // Totals: max extent (incl. notes) + the prior 40 px margin.
  const totalWidth = bb.maxX + shiftX + 40;
  const totalHeight = bb.maxY + shiftY + 40;

  return {
    nodes: finalNodes,
    edges: finalEdges,
    width: totalWidth,
    height: totalHeight,
  };
}
