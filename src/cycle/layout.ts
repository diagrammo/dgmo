// ============================================================
// Cycle Diagram — Layout Engine
// ============================================================

import {
  DEFAULT_EDGE_WIDTH,
  MIN_EDGE_WIDTH,
  arrowHeadLength,
  type ParsedCycle,
  type CycleLayoutNode,
  type CycleLayoutEdge,
  type CycleLayoutResult,
} from './types';
import type { Writable } from '../utils/brand';
import {
  wrapDescriptionLines,
  type WrappedDescLine,
} from '../utils/wrapped-desc';
import {
  measureText,
  splitLabelBreaks,
  truncateText,
  wrapTextToWidth,
} from '../utils/text-measure';
import { fitLabel } from '../utils/fit-label';

// The least arc a step keeps; it also sets the step limit (#2430).
import { MIN_ARC_ANGLE } from './limits';

// ── Font sizes (must match cycle/renderer.ts) ──
// Layout sizes nodes/labels from text; the renderer draws them. Both measure
// the same string at the same font size so reserved space matches ink.
const LABEL_FONT_SIZE = 13;
const CIRCLE_LABEL_FONT_SIZE = 16;
const DESC_FONT_SIZE = 11;
const EDGE_LABEL_FONT_SIZE = 11;

/** Minimum node width. */
const MIN_NODE_WIDTH = 70;

/** Maximum node width. */
const MAX_NODE_WIDTH = 260;

/** Minimum width to consider for described nodes (avoid ultra-narrow columns). */
const DESC_MIN_WIDTH = 140;

/** Width sweep step when choosing the best aspect ratio for described nodes. */
const DESC_WIDTH_STEP = 20;

/** Target width:height ratio for described rectangular nodes. */
const DESC_TARGET_RATIO = 1.6;

/** Node height for label-only nodes. */
const PLAIN_NODE_HEIGHT = 50;

/** Header height (label zone) in described nodes. */
const HEADER_HEIGHT = 36;

/** Extra height per wrapped description line. */
const DESC_LINE_HEIGHT = 16;

/** Vertical padding around description zone. */
const DESC_PAD_Y = 14;

/** Horizontal padding inside node for text. */
const NODE_PAD_X = 20;

/** Minimum circle-node radius. */
const MIN_CIRCLE_RADIUS = 35;

/** Padding inside circle for text. */
const CIRCLE_PAD = 14;

// ── Long text (#2431): wrap first, then cut the last line with `…` ──

/** Most lines a step name wraps to. */
export const STEP_LABEL_MAX_LINES = 3;
/** Most lines a rect step's description draws; the last one is cut with `…`. */
export const DESC_MAX_LINES = 12;
/** Widest a circle step's name runs on one line before it wraps. */
const CIRCLE_LABEL_ONE_LINE_W = MAX_NODE_WIDTH - CIRCLE_PAD * 2;
/** Width a circle step's name wraps to once it is too long for one line. */
const CIRCLE_LABEL_WRAP_W = 180;
/** Room above and below a wrapped name in a header strip or a plain step. */
const LABEL_PAD_Y = 10;
/** Most lines the `center` text wraps to. */
export const CENTER_MAX_LINES = 3;

/** Font of a rect step's name at a node scale (the renderer draws at it). */
export function rectLabelFont(scale: number): number {
  return Math.max(6, Math.round(LABEL_FONT_SIZE * scale));
}

/** Font of a circle step's name at a node scale. */
export function circleLabelFont(scale: number): number {
  return Math.max(8, Math.round(CIRCLE_LABEL_FONT_SIZE * scale));
}

/** Line spacing of a wrapped name at a font. */
export function labelLineHeight(font: number): number {
  return Math.round(font * 1.25);
}

/** A step name fitted to `innerW` at `font`: one line when it fits. */
function fitStepLabel(label: string, font: number, innerW: number): string[] {
  return fitLabel(label, font, innerW, STEP_LABEL_MAX_LINES, { bold: true })
    .lines;
}

/**
 * Height of a described rect's header strip holding `lines` name lines, at a
 * node scale. One line keeps the fixed strip; more lines grow it.
 */
export function headerHeight(lines: number, scale: number): number {
  const fixed = HEADER_HEIGHT * scale;
  if (lines <= 1) return fixed;
  const lh = labelLineHeight(rectLabelFont(scale));
  return Math.max(fixed, lines * lh + 2 * LABEL_PAD_Y * scale);
}

/** Height of a plain rect step holding `lines` name lines (unscaled). */
function plainNodeHeight(lines: number): number {
  if (lines <= 1) return PLAIN_NODE_HEIGHT;
  const lh = labelLineHeight(LABEL_FONT_SIZE);
  return Math.max(PLAIN_NODE_HEIGHT, lines * lh + 2 * LABEL_PAD_Y);
}

/** Keep at most DESC_MAX_LINES description lines; the last kept one carries the rest, cut with `…`. */
function capDescLines(
  lines: WrappedDescLine[],
  textWidth: number
): WrappedDescLine[] {
  if (lines.length <= DESC_MAX_LINES) return lines;
  const kept = lines.slice(0, DESC_MAX_LINES - 1);
  const rest = lines
    .slice(DESC_MAX_LINES - 1)
    .map((l) => l.text)
    .join(' ');
  // truncateText keeps what fits and ends in `…`; a rest that happens to fit
  // still needs the mark, since lines were dropped.
  let last = truncateText(rest, DESC_FONT_SIZE, textWidth);
  if (last === rest) last = truncateText(`${rest}…`, DESC_FONT_SIZE, textWidth);
  if (!last.endsWith('…')) last = `${last}…`;
  kept.push({ ...lines[DESC_MAX_LINES - 1]!, text: last });
  return kept;
}

/**
 * Compute cycle diagram layout: positions nodes equidistant (or span-weighted)
 * on a circle, and generates curved edge paths between consecutive nodes.
 */
export function computeCycleLayout(
  parsed: ParsedCycle,
  options?: { width?: number; height?: number; hideDescriptions?: boolean }
): CycleLayoutResult {
  const width = options?.width ?? 800;
  const height = options?.height ?? 600;
  const hideDescriptions = options?.hideDescriptions ?? false;

  if (parsed.nodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      cx: width / 2,
      cy: height / 2,
      radius: 0,
      width,
      height,
      scale: 1,
    };
  }

  const nodeCount = parsed.nodes.length;
  const cx = width / 2;
  const cy = height / 2;
  const circleNodes = parsed.options['circle-nodes'] === 'true';

  // ── Compute node dimensions with word wrapping ──
  const nodeDims = parsed.nodes.map((node) => {
    const hasDesc = !hideDescriptions && node.description.length > 0;
    const labelWidth = Math.max(
      MIN_NODE_WIDTH,
      // Node labels draw at 600; the description lines under them do not.
      measureText(node.label, LABEL_FONT_SIZE, { bold: true }) + NODE_PAD_X * 2
    );

    if (circleNodes) {
      return computeCircleNodeDims(node, hasDesc);
    }

    const width = Math.min(MAX_NODE_WIDTH, labelWidth);
    // A name wider than the widest box wraps to it (#2431).
    const labelLines =
      labelWidth > MAX_NODE_WIDTH
        ? fitStepLabel(
            node.label,
            LABEL_FONT_SIZE,
            MAX_NODE_WIDTH - NODE_PAD_X * 2
          )
        : splitLabelBreaks(node.label);
    if (!hasDesc) {
      return {
        width,
        height: plainNodeHeight(labelLines.length),
        wrappedDesc: [] as WrappedDescLine[],
        labelLines,
      };
    }

    return {
      ...chooseDescribedRectDims(
        node.description,
        labelWidth,
        headerHeight(labelLines.length, 1)
      ),
      labelLines,
    };
  });

  // ── Uniform circle sizing: all circles match the largest ──
  if (circleNodes) {
    const maxDiam = Math.max(...nodeDims.map((d) => d.width));
    for (const d of nodeDims) {
      d.width = maxDiam;
      d.height = maxDiam;
      // Re-wrap descriptions to fit the larger circle
      const nodeIdx = nodeDims.indexOf(d);
      // In-bounds: nodeDims is built 1:1 from parsed.nodes.
      const node = parsed.nodes[nodeIdx]!;
      const hasDesc = !hideDescriptions && node.description.length > 0;
      if (hasDesc) {
        d.wrappedDesc = wrapLinesForCircle(
          node.description,
          maxDiam / 2,
          d.labelLines.length
        ).map((text) => ({ text, kind: 'plain' as const }));
      }
    }
  }

  // ── Compute angles using span weights ──
  const totalSpan = parsed.nodes.reduce((sum, n) => sum + n.span, 0);

  // Clamp: ensure no arc angle falls below MIN_ARC_ANGLE
  let rawAngles = parsed.nodes.map((n) => (n.span / totalSpan) * 2 * Math.PI);
  const tooSmall = rawAngles.filter((a) => a < MIN_ARC_ANGLE);
  if (tooSmall.length > 0 && tooSmall.length < nodeCount) {
    const deficit = tooSmall.reduce((sum, a) => sum + (MIN_ARC_ANGLE - a), 0);
    const largeTotal = rawAngles
      .filter((a) => a >= MIN_ARC_ANGLE)
      .reduce((sum, a) => sum + a, 0);

    rawAngles = rawAngles.map((a) => {
      if (a < MIN_ARC_ANGLE) return MIN_ARC_ANGLE;
      return a - (a / largeTotal) * deficit;
    });
  }

  // ── Compute radius that prevents node overlap ──
  const isClockwise = parsed.direction === 'clockwise';

  // For each pair of adjacent nodes, compute the minimum radius so they
  // don't overlap: the chord between adjacent centers must be >= sum of
  // their half-diagonals + a gap.
  const GAP = 20;
  let minRadiusForNodes = 0;
  for (let i = 0; i < nodeCount; i++) {
    const j = (i + 1) % nodeCount;
    // In-bounds: i and j are within [0, nodeCount), nodeDims.length === nodeCount.
    const diA =
      Math.sqrt(nodeDims[i]!.width ** 2 + nodeDims[i]!.height ** 2) / 2;
    const diB =
      Math.sqrt(nodeDims[j]!.width ** 2 + nodeDims[j]!.height ** 2) / 2;
    const neededChord = diA + diB + GAP;
    // chord = 2 * r * sin(angle/2)  →  r = chord / (2 * sin(angle/2))
    const halfAngle = rawAngles[i]! / 2;
    if (halfAngle > 0.001) {
      const r = neededChord / (2 * Math.sin(halfAngle));
      minRadiusForNodes = Math.max(minRadiusForNodes, r);
    }
  }

  // Max radius that fits in the canvas (leave room for the largest node)
  const maxNodeHalf = Math.max(
    ...nodeDims.map((d) => Math.max(d.width, d.height) / 2)
  );
  const maxRadius = Math.min(cx, cy) - maxNodeHalf - 10;

  let radius: number;
  let scale = 1;

  if (minRadiusForNodes <= maxRadius) {
    // Fill the available canvas — use maxRadius so the diagram scales up
    radius = Math.max(100, maxRadius);
  } else {
    // Nodes are too big to fit without overlap — shrink them
    radius = Math.max(80, maxRadius);
    scale = radius / minRadiusForNodes;
    // Scale down all node dimensions and re-wrap descriptions so text always
    // fits inside the shrunk rectangle (font scales linearly in the renderer,
    // so chars-per-line stays roughly constant — but line *count* must match
    // the new height budget).
    for (let i = 0; i < nodeDims.length; i++) {
      // In-bounds by loop guard; nodeDims and parsed.nodes are parallel arrays.
      const d = nodeDims[i]!;
      const node = parsed.nodes[i]!;
      const hasDesc = !hideDescriptions && node.description.length > 0;
      const newW = Math.max(50, d.width * scale);
      // Refit the name at the size it is drawn at, so it never runs wider
      // than the shrunk box (fonts round and have floors).
      if (!circleNodes)
        d.labelLines = fitStepLabel(
          node.label,
          rectLabelFont(scale),
          newW - NODE_PAD_X * scale
        );
      if (circleNodes) {
        d.width = newW;
        d.height = newW;
        if (hasDesc) {
          d.wrappedDesc = wrapLinesForCircle(
            node.description,
            newW / 2,
            d.labelLines.length
          ).map((text) => ({ text, kind: 'plain' as const }));
        }
      } else if (hasDesc) {
        d.width = newW;
        // Re-wrap at the unscaled width: layout-space char count stays
        // constant under uniform font scaling, so wrap on d.width / scale,
        // which equals the original chosen width in pre-scale units.
        const layoutWidth = newW / scale;
        d.wrappedDesc = wrapDescForWidth(node.description, layoutWidth);
        d.height = renderedDescNodeHeight(
          d.wrappedDesc.length,
          scale,
          d.labelLines.length
        );
      } else {
        d.width = newW;
        const lh = labelLineHeight(rectLabelFont(scale));
        d.height = Math.max(
          30,
          d.height * scale,
          d.labelLines.length > 1
            ? d.labelLines.length * lh + 2 * LABEL_PAD_Y * scale
            : 0
        );
      }
    }
  }

  // ── Compute angular footprints for uniform edge-gap spacing ──
  // Iteratively refine: estimate footprints at current positions, redistribute
  // with uniform gaps, then recompute footprints at the new positions. Converges
  // in 2-3 iterations so positions and footprints are self-consistent.
  const nodeAngles = new Array<number>(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    nodeAngles[i] =
      -Math.PI / 2 + i * ((2 * Math.PI) / nodeCount) * (isClockwise ? 1 : -1);
  }

  const ITERATIONS = 3;
  const footprints = new Array<number>(nodeCount);

  for (let iter = 0; iter < ITERATIONS; iter++) {
    // Compute footprints at current estimated positions
    for (let i = 0; i < nodeCount; i++) {
      const theta = nodeAngles[i]!;
      const approxX = cx + radius * Math.cos(theta);
      const approxY = cy + radius * Math.sin(theta);
      // In-bounds by loop guard.
      const hw = nodeDims[i]!.width / 2;
      const hh = nodeDims[i]!.height / 2;
      let exitCW: number, exitCCW: number;
      if (circleNodes) {
        const nodeR = hw; // width === height for circles
        exitCW = circleNodeExitAngle(nodeR, radius, theta, 1);
        exitCCW = circleNodeExitAngle(nodeR, radius, theta, -1);
      } else {
        exitCW = circleRectExitAngle(
          approxX,
          approxY,
          hw,
          hh,
          cx,
          cy,
          radius,
          theta,
          1
        );
        exitCCW = circleRectExitAngle(
          approxX,
          approxY,
          hw,
          hh,
          cx,
          cy,
          radius,
          theta,
          -1
        );
      }
      footprints[i] = Math.abs(exitCW - exitCCW);
    }

    // Distribute remaining arc as gaps (weighted by span)
    const totalFootprint = footprints.reduce((s, f) => s + f, 0);
    const totalGapAngle = Math.max(0, 2 * Math.PI - totalFootprint);
    const gapAngles = parsed.nodes.map(
      (n) => (n.span / totalSpan) * totalGapAngle
    );

    // Reposition nodes
    let cumAngle = -Math.PI / 2;
    for (let i = 0; i < nodeCount; i++) {
      nodeAngles[i] = cumAngle;
      const nextIdx = (i + 1) % nodeCount;
      // In-bounds: i, nextIdx in [0, nodeCount); arrays sized to nodeCount.
      const advance =
        footprints[i]! / 2 + gapAngles[i]! + footprints[nextIdx]! / 2;
      cumAngle += isClockwise ? advance : -advance;
    }
  }

  // ── Build layout nodes at converged positions ──
  const layoutNodes: Writable<CycleLayoutNode>[] = [];
  for (let i = 0; i < nodeCount; i++) {
    // In-bounds by loop guard; all arrays sized to nodeCount.
    const angle = nodeAngles[i]!;
    layoutNodes.push({
      label: parsed.nodes[i]!.label,
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
      angle,
      width: nodeDims[i]!.width,
      height: nodeDims[i]!.height,
      wrappedDesc: nodeDims[i]!.wrappedDesc,
      labelLines: nodeDims[i]!.labelLines,
      isCircle: circleNodes,
    });
  }

  // ── Compute edge paths ──
  let layoutEdges = computeEdgePaths(
    layoutNodes,
    parsed,
    cx,
    cy,
    radius,
    isClockwise
  );

  // ── Fit-to-canvas: shrink if edge labels overflow ──
  const fitResult = fitToCanvas(
    layoutNodes,
    layoutEdges,
    parsed,
    cx,
    cy,
    radius,
    width,
    height,
    isClockwise
  );
  if (fitResult) {
    radius = fitResult.radius;
    // Reposition nodes on the smaller circle
    for (let i = 0; i < nodeCount; i++) {
      // In-bounds by loop guard.
      layoutNodes[i]!.x = cx + radius * Math.cos(nodeAngles[i]!);
      layoutNodes[i]!.y = cy + radius * Math.sin(nodeAngles[i]!);
    }
    layoutEdges = computeEdgePaths(
      layoutNodes,
      parsed,
      cx,
      cy,
      radius,
      isClockwise
    );
  }

  return {
    nodes: layoutNodes,
    edges: layoutEdges,
    cx,
    cy,
    radius,
    width,
    height,
    scale,
  };
}

/**
 * Choose width + height for a described rectangular node by sweeping candidate
 * widths and picking the one whose resulting aspect ratio is closest to
 * DESC_TARGET_RATIO. Width grows with content so long descriptions get wider
 * boxes instead of tall thin columns.
 */
function chooseDescribedRectDims(
  description: readonly string[],
  labelWidth: number,
  headerH: number
): { width: number; height: number; wrappedDesc: WrappedDescLine[] } {
  const minW = Math.min(
    MAX_NODE_WIDTH,
    Math.max(MIN_NODE_WIDTH, labelWidth, DESC_MIN_WIDTH)
  );
  let best: {
    width: number;
    height: number;
    wrappedDesc: WrappedDescLine[];
  } | null = null;
  let bestScore = Infinity;
  for (let w = minW; w <= MAX_NODE_WIDTH; w += DESC_WIDTH_STEP) {
    const wrapped = wrapDescForWidth(description, w);
    const h = headerH + wrapped.length * DESC_LINE_HEIGHT + DESC_PAD_Y;
    const ratio = w / h;
    const score = Math.abs(Math.log(ratio / DESC_TARGET_RATIO));
    if (score < bestScore) {
      bestScore = score;
      best = { width: w, height: h, wrappedDesc: wrapped };
    }
  }
  if (best) return best;
  const wrapped = wrapDescForWidth(description, minW);
  return {
    width: minW,
    height: headerH + wrapped.length * DESC_LINE_HEIGHT + DESC_PAD_Y,
    wrappedDesc: wrapped,
  };
}

/** Wrap description lines for a rect node of the given total width. */
function wrapDescForWidth(
  description: readonly string[],
  nodeWidth: number
): WrappedDescLine[] {
  // Wrap to a real pixel budget. `wrapDescriptionLines` is bullet-aware (it
  // emits bullet-first/cont kinds the renderer relies on), so feed it a pixel
  // `lengthFn` + pixel limit instead of a character count.
  const textWidth = Math.max(40, nodeWidth - NODE_PAD_X * 2);
  return capDescLines(
    wrapDescriptionLines([...description], textWidth, (s) =>
      measureText(s, DESC_FONT_SIZE)
    ),
    textWidth
  );
}

// ── Renderer-aligned font/line-height clamps ──
// These mirror the floor clamps in cycle/renderer.ts so the layout's reserved
// height always matches what the renderer actually draws — preventing the
// "text spills out the bottom of the box" bug at small scales.
const RENDERER_DESC_FONT = 11;
const RENDERER_DESC_FONT_MIN = 8;
const RENDERER_DESC_LINE_H = 15;
const RENDERER_DESC_LINE_H_MIN = 11;

/**
 * Reserved height for a rectangular described node at the given scale,
 * computed using the renderer's clamped font + line-height so text always
 * fits inside the rectangle even when scale is small enough to trigger the
 * renderer's minimum-size clamps.
 */
function renderedDescNodeHeight(
  numLines: number,
  scale: number,
  labelLines = 1
): number {
  const headerH = headerHeight(labelLines, scale);
  const descFont = Math.max(
    RENDERER_DESC_FONT_MIN,
    Math.round(RENDERER_DESC_FONT * scale)
  );
  const descLineH = Math.max(
    RENDERER_DESC_LINE_H_MIN,
    Math.round(RENDERER_DESC_LINE_H * scale)
  );
  // Renderer: descStartY = sepY + 4 + scaledDescFont, then (N-1) more lines
  // at scaledDescLineH. Add a small bottom pad so the last descender clears
  // the box border.
  const textBlockH = 4 + descFont + (numLines - 1) * descLineH;
  const bottomPad = 8;
  return headerH + textBlockH + bottomPad;
}

// ── Edge-label wrapping (shared with renderer) ──

/**
 * Maximum pixel width per line for edge labels and edge descriptions.
 * Long single-line text gets wrapped to multiple lines so it doesn't
 * shoot off-canvas when positioned at a cycle quadrant. ~197px ≈ the old
 * 32-char budget at the 11px edge-label font.
 */
export const EDGE_LABEL_MAX_WIDTH = 197;

/**
 * Wrap an edge label string + description lines into rendered lines.
 * Used by both layout (for fit-to-canvas sizing) and renderer (for drawing).
 * The label, if present, is the first wrapped block; each description string
 * is its own wrapped block. Empty strings are filtered.
 */
export function wrapEdgeLabelText(
  label: string | undefined,
  description: readonly string[],
  maxWidth: number = EDGE_LABEL_MAX_WIDTH
): { labelLines: string[]; descLines: string[] } {
  // The renderer draws the label block at 600 — bold, since only Regular and
  // Bold ship and CSS font matching resolves 600 up — and the description
  // block below it at the default weight.
  const labelLines = label
    ? wrapTextToWidth(label, EDGE_LABEL_FONT_SIZE, maxWidth, { bold: true })
    : [];
  const descLines: string[] = [];
  for (const d of description) {
    descLines.push(...wrapTextToWidth(d, EDGE_LABEL_FONT_SIZE, maxWidth));
  }
  return { labelLines, descLines };
}

// ── Helper: circle node dimensions ──

function computeCircleNodeDims(
  node: { label: string; description: readonly string[] },
  hasDesc: boolean
): {
  width: number;
  height: number;
  wrappedDesc: WrappedDescLine[];
  labelLines: string[];
} {
  const textW = measureText(node.label, CIRCLE_LABEL_FONT_SIZE, {
    bold: true,
  });
  // A name too long for one line wraps (#2431); a shorter one stays as is.
  const labelLines =
    textW <= CIRCLE_LABEL_ONE_LINE_W
      ? splitLabelBreaks(node.label)
      : fitStepLabel(node.label, CIRCLE_LABEL_FONT_SIZE, CIRCLE_LABEL_WRAP_W);
  const labelW = Math.max(
    ...labelLines.map((l) =>
      measureText(l, CIRCLE_LABEL_FONT_SIZE, { bold: true })
    )
  );
  const nameLineH = labelLineHeight(CIRCLE_LABEL_FONT_SIZE);
  if (!hasDesc) {
    const r =
      labelLines.length === 1
        ? Math.max(MIN_CIRCLE_RADIUS, textW / 2 + CIRCLE_PAD)
        : Math.max(
            MIN_CIRCLE_RADIUS,
            Math.hypot(labelW / 2, (labelLines.length * nameLineH) / 2) +
              CIRCLE_PAD
          );
    return { width: r * 2, height: r * 2, wrappedDesc: [], labelLines };
  }

  let r = MIN_CIRCLE_RADIUS;

  for (let attempt = 0; attempt < 10; attempt++) {
    const wrappedDesc = wrapLinesForCircle(
      node.description,
      r,
      labelLines.length
    );
    const totalLines = labelLines.length + wrappedDesc.length;
    const textBlockH = totalLines * DESC_LINE_HEIGHT + CIRCLE_PAD;

    if (textBlockH / 2 <= r * 0.85) {
      const labelY = -textBlockH / 2 + DESC_LINE_HEIGHT;
      const availW = 2 * Math.sqrt(Math.max(0, r * r - labelY * labelY));
      if (labelW <= availW - CIRCLE_PAD) {
        return {
          width: r * 2,
          height: r * 2,
          wrappedDesc: wrappedDesc.map((text) => ({
            text,
            kind: 'plain' as const,
          })),
          labelLines,
        };
      }
    }
    r += 10;
  }

  const wrappedDesc = wrapLinesForCircle(
    node.description,
    r,
    labelLines.length
  );
  return {
    width: r * 2,
    height: r * 2,
    wrappedDesc: wrappedDesc.map((text) => ({ text, kind: 'plain' as const })),
    labelLines,
  };
}

/**
 * Wrap description lines to fit inside a circle of given radius.
 * Each line gets a different max width based on its vertical position
 * within the circle — wider at the center, narrower near edges.
 */
function wrapLinesForCircle(
  descriptions: readonly string[],
  radius: number,
  labelLines = 1
): string[] {
  // First pass: wrap to the center pixel-width to estimate line count.
  const centerWidth = radius * 2 * 0.75;
  const roughWrapped = descriptions.flatMap((d) =>
    wrapTextToWidth(d, DESC_FONT_SIZE, centerWidth)
  );
  const totalLines = labelLines + roughWrapped.length;
  const blockH = totalLines * DESC_LINE_HEIGHT;

  // Second pass: re-wrap each source line with a position-aware pixel width —
  // wider near the circle's vertical center, narrower toward the edges.
  const result: string[] = [];
  let lineIdx = labelLines; // start after the name's lines
  for (const srcLine of descriptions) {
    const words = srcLine.split(/\s+/).filter((w) => w.length > 0);
    let current = '';
    for (const word of words) {
      // Compute available pixel width at this line's y position.
      const y = -blockH / 2 + (lineIdx + 0.5) * DESC_LINE_HEIGHT;
      const rSq = radius * radius;
      const availPx = Math.max(
        20,
        y * y < rSq ? 2 * Math.sqrt(rSq - y * y) - CIRCLE_PAD * 2 : centerWidth
      );

      const test = current ? `${current} ${word}` : word;
      if (measureText(test, DESC_FONT_SIZE) > availPx && current) {
        result.push(current);
        lineIdx++;
        current = word;
      } else {
        current = test;
      }
    }
    if (current) {
      result.push(current);
      lineIdx++;
    }
  }
  return result;
}

// ── Circle-circle intersection exit angle ──

/**
 * For a circular node of radius `nodeR` centered on the cycle circle of radius
 * `cycleR`, compute the angle where the cycle circle exits the node boundary.
 * Uses the law of cosines: the half-angle subtended at the cycle center is
 * arccos(1 - nodeR²/(2·cycleR²)).
 */
function circleNodeExitAngle(
  nodeR: number,
  cycleR: number,
  nodeAngle: number,
  direction: number
): number {
  // Law of cosines in the triangle: cycle-center, node-center, intersection-point
  // sides: R (to intersection), R (to node center), nodeR (node center to intersection)
  // cos(α) = (R² + R² - nodeR²) / (2·R·R) = 1 - nodeR²/(2·R²)
  const cosAlpha = Math.max(
    -1,
    Math.min(1, 1 - (nodeR * nodeR) / (2 * cycleR * cycleR))
  );
  const halfAngle = Math.acos(cosAlpha);
  return nodeAngle + direction * halfAngle;
}

/** Corner radius of a rectangular node (renderer draws rx = ry = 6). */
const NODE_CORNER_RADIUS = 6;

/**
 * Is the point (px, py) inside the rounded rect centered at (rx, ry) with
 * half-dims (hw, hh)? Rounded, because the arrow must meet the outline the
 * renderer draws — a square-corner test leaves a gap where the ring crosses
 * near a corner.
 */
function insideRect(
  px: number,
  py: number,
  rx: number,
  ry: number,
  hw: number,
  hh: number
): boolean {
  const dx = Math.abs(px - rx);
  const dy = Math.abs(py - ry);
  if (dx >= hw || dy >= hh) return false;
  const r = Math.min(NODE_CORNER_RADIUS, hw, hh);
  const cornerDx = dx - (hw - r);
  const cornerDy = dy - (hh - r);
  if (cornerDx > 0 && cornerDy > 0) {
    return cornerDx * cornerDx + cornerDy * cornerDy < r * r;
  }
  return true;
}

/**
 * Find the exact angle where the circle exits the node rect boundary.
 * Uses coarse walk + binary search refinement for pixel-accurate results.
 */
function circleRectExitAngle(
  nodeCx: number,
  nodeCy: number,
  halfW: number,
  halfH: number,
  circleCx: number,
  circleCy: number,
  radius: number,
  nodeAngle: number,
  direction: number // +1 or -1
): number {
  // Coarse walk to find the first angle outside the rect
  const steps = 90;
  const maxSweep = Math.PI;
  const step = maxSweep / steps;
  let insideAngle = nodeAngle;
  let outsideAngle = nodeAngle + direction * step;

  for (let i = 1; i <= steps; i++) {
    const angle = nodeAngle + direction * step * i;
    const px = circleCx + radius * Math.cos(angle);
    const py = circleCy + radius * Math.sin(angle);
    if (!insideRect(px, py, nodeCx, nodeCy, halfW, halfH)) {
      outsideAngle = angle;
      insideAngle = nodeAngle + direction * step * (i - 1);
      break;
    }
  }

  // Binary search between insideAngle and outsideAngle for exact boundary
  for (let i = 0; i < 16; i++) {
    const mid = (insideAngle + outsideAngle) / 2;
    const px = circleCx + radius * Math.cos(mid);
    const py = circleCy + radius * Math.sin(mid);
    if (insideRect(px, py, nodeCx, nodeCy, halfW, halfH)) {
      insideAngle = mid;
    } else {
      outsideAngle = mid;
    }
  }

  // Return the boundary crossing point (midpoint of final bracket)
  return (insideAngle + outsideAngle) / 2;
}

/** Compute edge paths for all edges in the parsed diagram. */
function computeEdgePaths(
  layoutNodes: CycleLayoutNode[],
  parsed: ParsedCycle,
  cx: number,
  cy: number,
  radius: number,
  isClockwise: boolean
): CycleLayoutEdge[] {
  const nodeCount = layoutNodes.length;
  const edgeLabelSize = (edge: ParsedCycle['edges'][number]) => {
    const { labelLines, descLines } = wrapEdgeLabelText(
      edge.label,
      edge.description
    );
    let w = 0;
    for (const l of labelLines)
      w = Math.max(w, measureText(l, EDGE_LABEL_FONT_SIZE, { bold: true }));
    for (const l of descLines)
      w = Math.max(w, measureText(l, EDGE_LABEL_FONT_SIZE));
    return { lineCount: labelLines.length + descLines.length, width: w };
  };
  const strokeOf = (edge: ParsedCycle['edges'][number]) =>
    Math.max(edge.width ?? DEFAULT_EDGE_WIDTH, MIN_EDGE_WIDTH);
  // A target that is not the next step on the ring (#2219): the previous step
  // gets an inner arc, any other step a chord through the ring's interior.
  const kindOf = (edge: ParsedCycle['edges'][number]) => {
    if (edge.targetIndex === (edge.sourceIndex + 1) % nodeCount) return 'arc';
    if (edge.targetIndex === (edge.sourceIndex - 1 + nodeCount) % nodeCount)
      return 'inner';
    return 'chord';
  };

  const result: (CycleLayoutEdge | null)[] = parsed.edges.map((edge) => {
    const kind = kindOf(edge);
    if (kind === 'chord') return null; // second pass, once arc labels are known
    // In-bounds: sourceIndex/targetIndex are validated by the parser to point into nodes.
    const src = layoutNodes[edge.sourceIndex]!;
    const tgt = layoutNodes[edge.targetIndex]!;
    // Arrowhead effective reach: full length minus the 10% overlap that
    // slides the marker back to cover the stroke/arrowhead junction line.
    const arrowLen = arrowHeadLength(strokeOf(edge)) * 0.9;
    let path: string;
    let midAngle: number;
    let labelRadius = radius;
    if (kind === 'arc') {
      ({ path, midAngle } = buildEdgeArc(
        src,
        tgt,
        cx,
        cy,
        radius,
        isClockwise,
        arrowLen
      ));
    } else {
      ({ path, midAngle, labelRadius } = buildInnerBackArc(
        src,
        tgt,
        cx,
        cy,
        radius,
        isClockwise,
        strokeOf(edge),
        arrowLen
      ));
    }

    // Smart label placement: scale offset with label size and pick whichever
    // side of the arc (outward toward canvas edge, inward toward center) has
    // the most clearance from node bounding boxes.
    const { lineCount, width: labelPxW } = edgeLabelSize(edge);
    const { labelX, labelY, labelAngle } = computeEdgeLabelPosition(
      midAngle,
      labelRadius,
      cx,
      cy,
      lineCount,
      labelPxW,
      layoutNodes,
      kind === 'inner'
    );
    const layoutEdge: CycleLayoutEdge = {
      sourceIndex: edge.sourceIndex,
      targetIndex: edge.targetIndex,
      path,
      labelX,
      labelY,
      labelAngle,
      ...(edge.label !== undefined && { label: edge.label }),
    };
    return layoutEdge;
  });

  // ── Chords: obstacles are the other nodes, the centre text and the labels
  // already placed on the ring arcs. ──
  if (result.some((e) => e === null)) {
    const obstacles: Box[] = [];
    for (let i = 0; i < result.length; i++) {
      const le = result[i];
      if (!le) continue;
      // In-bounds: result and parsed.edges are parallel arrays.
      const { lineCount, width } = edgeLabelSize(parsed.edges[i]!);
      if (lineCount === 0 || width === 0) continue;
      const box = approxLabelBox(le, width, lineCount);
      obstacles.push(box);
    }
    const centerText = parsed.options['center'];
    if (centerText)
      obstacles.push(centerTextBox(centerText, layoutNodes, cx, cy, radius));

    for (let i = 0; i < result.length; i++) {
      if (result[i]) continue;
      // In-bounds by loop guard; parallel arrays.
      const edge = parsed.edges[i]!;
      const { lineCount, width } = edgeLabelSize(edge);
      const chord = buildChord(
        layoutNodes,
        edge.sourceIndex,
        edge.targetIndex,
        cx,
        cy,
        radius,
        strokeOf(edge),
        arrowHeadLength(strokeOf(edge)) * 0.9,
        obstacles,
        lineCount > 0 && width > 0
          ? { w: width + 12, h: lineCount * 15 + 6 }
          : null
      );
      // A later chord's label must clear this one's (#2342).
      if (lineCount > 0 && width > 0)
        obstacles.push({
          x: chord.labelX,
          y: chord.labelY,
          hw: width / 2 + 6,
          hh: (lineCount * 15 + 6) / 2,
        });
      result[i] = {
        sourceIndex: edge.sourceIndex,
        targetIndex: edge.targetIndex,
        path: chord.path,
        labelX: chord.labelX,
        // First-line baseline, so the label block centres on the curve.
        labelY: chord.labelY - (lineCount * 15 + 6) / 2 + 15,
        // Straight down: the renderer centres the text (anchor middle).
        labelAngle: Math.PI / 2,
        ...(edge.label !== undefined && { label: edge.label }),
      };
    }
  }
  return result as CycleLayoutEdge[];
}

// ============================================================
// Back edges and chords (#2219)
// ============================================================

/** Axis-aligned box by centre and half-dimensions. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly hw: number;
  readonly hh: number;
}

/** Is (px, py) inside the node's drawn outline? */
function insideNode(n: CycleLayoutNode, px: number, py: number): boolean {
  if (n.isCircle) {
    const r = n.width / 2;
    return (px - n.x) ** 2 + (py - n.y) ** 2 < r * r;
  }
  return insideRect(px, py, n.x, n.y, n.width / 2, n.height / 2);
}

/**
 * The angle where a circle of radius `r` about (cx, cy), walked from
 * `startAngle` in `direction`, leaves the node. The start point must be
 * inside the node. Coarse walk, then binary search.
 */
function ringLeaveAngle(
  n: CycleLayoutNode,
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  direction: number
): number {
  const at = (a: number) =>
    insideNode(n, cx + r * Math.cos(a), cy + r * Math.sin(a));
  const step = Math.PI / 90;
  let lo = startAngle;
  let hi = startAngle + direction * Math.PI;
  for (let i = 1; i <= 90; i++) {
    const a = startAngle + direction * step * i;
    if (!at(a)) {
      hi = a;
      lo = a - direction * step;
      break;
    }
  }
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid)) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Distance from the ring centre to a node's outline, along its radial. */
function radialHalfExtent(n: CycleLayoutNode): number {
  if (n.isCircle) return n.width / 2;
  const c = Math.abs(Math.cos(n.angle));
  const s = Math.abs(Math.sin(n.angle));
  return Math.min(
    c > 1e-6 ? n.width / 2 / c : Infinity,
    s > 1e-6 ? n.height / 2 / s : Infinity
  );
}

/**
 * An edge to the PREVIOUS step on the ring: an arc just inside the ring,
 * running backwards, so it never lies on the forward arc between the same
 * two steps.
 */
function buildInnerBackArc(
  src: CycleLayoutNode,
  tgt: CycleLayoutNode,
  cx: number,
  cy: number,
  radius: number,
  isClockwise: boolean,
  strokeWidth: number,
  arrowLength: number
): { path: string; midAngle: number; labelRadius: number } {
  const dir = isClockwise ? -1 : 1; // backwards around the ring
  // Inset: clear of the forward arc, but still inside both nodes so the
  // stroke starts and ends under them.
  const inset = Math.min(
    14 + strokeWidth * 2,
    0.6 * Math.min(radialHalfExtent(src), radialHalfExtent(tgt))
  );
  const r = radius - inset;
  const srcExit = ringLeaveAngle(src, cx, cy, r, src.angle, dir);
  const tgtEntry = ringLeaveAngle(tgt, cx, cy, r, tgt.angle, -dir);
  const endAngle = tgtEntry - (dir * arrowLength) / r;
  const startX = cx + r * Math.cos(src.angle);
  const startY = cy + r * Math.sin(src.angle);
  const endX = cx + r * Math.cos(endAngle);
  const endY = cy + r * Math.sin(endAngle);
  let sweep = (endAngle - src.angle) * dir;
  if (sweep <= 0) sweep += 2 * Math.PI;
  const largeArc = sweep > Math.PI ? 1 : 0;
  const sweepFlag = dir === 1 ? 1 : 0;
  const path = `M ${startX} ${startY} A ${r} ${r} 0 ${largeArc} ${sweepFlag} ${endX} ${endY}`;
  let visible = (tgtEntry - srcExit) * dir;
  if (visible <= 0) visible += 2 * Math.PI;
  return { path, midAngle: srcExit + (dir * visible) / 2, labelRadius: r };
}

/** Rough box of an already-placed edge label (mirrors the renderer's anchor). */
function approxLabelBox(
  le: CycleLayoutEdge,
  textW: number,
  lineCount: number
): Box {
  const a = ((le.labelAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const isRight = a < Math.PI * 0.4 || a > Math.PI * 1.6;
  const isLeft = a > Math.PI * 0.6 && a < Math.PI * 1.4;
  const hw = textW / 2 + 6;
  const x = isRight
    ? le.labelX + textW / 2
    : isLeft
      ? le.labelX - textW / 2
      : le.labelX;
  const hh = (lineCount * 15 + 6) / 2;
  return { x, y: le.labelY - 13 + hh, hw, hh };
}

// Centre text sizes; the renderer draws what fitCenterText returns.
const CENTER_FONT_SIZE = 36;
const CENTER_FONT_MIN = 12;

/** The `center` text as drawn: its font, lines and line spacing. */
export interface FittedCenterText {
  readonly font: number;
  readonly lines: readonly string[];
  readonly lineHeight: number;
  /** True when the text was cut and ends in `…`. */
  readonly truncated: boolean;
}

/**
 * Fit the `center` text into the ring's inner clearance. It shrinks toward
 * CENTER_FONT_MIN on one line; at the minimum it wraps to at most
 * CENTER_MAX_LINES lines that fit the clearance disc, the last cut with `…`
 * (#2431).
 */
export function fitCenterText(
  text: string,
  nodes: readonly CycleLayoutNode[],
  radius: number
): FittedCenterText {
  const maxNodeHalf = Math.max(
    ...nodes.map((n) => Math.max(n.width, n.height) / 2)
  );
  const clearance = radius - maxNodeHalf;
  const availW = Math.max(60, 2 * clearance * 0.9);
  const natural = measureText(text, CENTER_FONT_SIZE, { bold: true });
  const font = Math.max(
    CENTER_FONT_MIN,
    Math.min(CENTER_FONT_SIZE, (CENTER_FONT_SIZE * availW) / natural)
  );
  const lineHeight = labelLineHeight(font);
  if ((natural * font) / CENTER_FONT_SIZE <= availW) {
    return {
      font,
      lines: splitLabelBreaks(text),
      lineHeight,
      truncated: false,
    };
  }
  // Widest block of CENTER_MAX_LINES lines whose corners stay in the disc.
  const discR = Math.max(0, clearance) * 0.95;
  const halfH = (CENTER_MAX_LINES * lineHeight) / 2;
  const blockW = Math.min(
    availW,
    Math.max(40, 2 * Math.sqrt(Math.max(0, discR * discR - halfH * halfH)))
  );
  const fitted = fitLabel(text, font, blockW, CENTER_MAX_LINES, {
    bold: true,
  });
  return {
    font,
    lines: fitted.lines,
    lineHeight,
    truncated: fitted.truncated,
  };
}

/** Box of the `center` text, sized as the renderer draws it. */
function centerTextBox(
  text: string,
  nodes: CycleLayoutNode[],
  cx: number,
  cy: number,
  radius: number
): Box {
  const fit = fitCenterText(text, nodes, radius);
  if (fit.lines.length === 1 && fit.lines[0] === text) {
    const natural = measureText(text, CENTER_FONT_SIZE, { bold: true });
    return {
      x: cx,
      y: cy,
      hw: (natural * fit.font) / CENTER_FONT_SIZE / 2,
      hh: fit.font * 0.6,
    };
  }
  const w = Math.max(
    ...fit.lines.map((l) => measureText(l, fit.font, { bold: true }))
  );
  return {
    x: cx,
    y: cy,
    hw: w / 2,
    hh: (fit.lines.length * fit.lineHeight) / 2,
  };
}

/** Clearance a chord and its label keep from labels and the centre text. */
const OBSTACLE_PAD = 12;

/** How deep (px, py) sits inside the box grown by `pad`; 0 when outside. */
function boxDepth(b: Box, px: number, py: number, pad: number): number {
  const dx = b.hw + pad - Math.abs(px - b.x);
  const dy = b.hh + pad - Math.abs(py - b.y);
  return dx > 0 && dy > 0 ? Math.min(dx, dy) : 0;
}

/**
 * An edge between two steps that are not ring neighbours: a quadratic curve
 * through the ring's interior, bowed toward the centre. The bow is searched
 * so the curve and its label clear the other nodes, the centre text and the
 * arc labels; among clear bows the one nearest a gentle default wins.
 */
function buildChord(
  nodes: CycleLayoutNode[],
  srcIndex: number,
  tgtIndex: number,
  cx: number,
  cy: number,
  radius: number,
  strokeWidth: number,
  arrowLength: number,
  obstacles: readonly Box[],
  label: { w: number; h: number } | null
): { path: string; labelX: number; labelY: number } {
  // In-bounds: indices come from parser-validated edges.
  const src = nodes[srcIndex]!;
  const tgt = nodes[tgtIndex]!;
  const mx = (src.x + tgt.x) / 2;
  const my = (src.y + tgt.y) / 2;
  const toCx = cx - mx;
  const toCy = cy - my;
  const dist = Math.hypot(toCx, toCy);
  let nx: number, ny: number;
  if (dist > radius * 0.05) {
    nx = toCx / dist;
    ny = toCy / dist;
  } else {
    // Near-diameter: no "toward the centre". Start on the side of the step
    // the edge skips (the source's next step); the search may flip it.
    const len = Math.hypot(tgt.x - src.x, tgt.y - src.y) || 1;
    nx = -(tgt.y - src.y) / len;
    ny = (tgt.x - src.x) / len;
    // In-bounds: modulo keeps the index in range.
    const skipped = nodes[(srcIndex + 1) % nodes.length]!;
    if ((skipped.x - mx) * nx + (skipped.y - my) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
  }

  const bez = (p1x: number, p1y: number, t: number): [number, number] => {
    const u = 1 - t;
    return [
      u * u * src.x + 2 * u * t * p1x + t * t * tgt.x,
      u * u * src.y + 2 * u * t * p1y + t * t * tgt.y,
    ];
  };
  // Apex offset `a` along n puts the curve's t = 0.5 point at M + a·n.
  const control = (a: number): [number, number] => [
    mx + 2 * a * nx,
    my + 2 * a * ny,
  ];

  const others = nodes
    .filter((_, i) => i !== srcIndex && i !== tgtIndex)
    .map((n) => ({ x: n.x, y: n.y, hw: n.width / 2, hh: n.height / 2 }));
  const pad = 10 + strokeWidth / 2;
  const preferred = Math.max(0.35 * dist, 0.12 * radius);

  const score = (a: number): number => {
    const [p1x, p1y] = control(a);
    let penalty = 0;
    const SAMPLES = 48;
    for (let k = 1; k < SAMPLES; k++) {
      const [px, py] = bez(p1x, p1y, k / SAMPLES);
      if (insideNode(src, px, py) || insideNode(tgt, px, py)) continue;
      for (const b of others) penalty += boxDepth(b, px, py, pad);
      for (const b of obstacles) penalty += boxDepth(b, px, py, OBSTACLE_PAD);
    }
    if (label) {
      const [lx, ly] = bez(p1x, p1y, 0.5);
      for (const b of [...others, ...obstacles]) {
        const ox = Math.max(
          0,
          label.w / 2 + b.hw + OBSTACLE_PAD - Math.abs(lx - b.x)
        );
        const oy = Math.max(
          0,
          label.h / 2 + b.hh + OBSTACLE_PAD - Math.abs(ly - b.y)
        );
        penalty += Math.min(ox, oy);
      }
    }
    return penalty * 1000 + Math.abs(a - preferred) / radius;
  };

  let bestA = preferred;
  let bestScore = score(preferred);
  const lo = -0.6 * radius;
  const hi = dist + 0.6 * radius;
  const STEPS = 48;
  for (let k = 0; k <= STEPS; k++) {
    const a = lo + ((hi - lo) * k) / STEPS;
    const sc = score(a);
    if (sc < bestScore) {
      bestScore = sc;
      bestA = a;
    }
  }

  const [p1x, p1y] = control(bestA);
  // Where the curve leaves the source and enters the target.
  let tOut = 0;
  let tOutHi = 0.5;
  for (let i = 0; i < 20; i++) {
    const t = (tOut + tOutHi) / 2;
    const [px, py] = bez(p1x, p1y, t);
    if (insideNode(src, px, py)) tOut = t;
    else tOutHi = t;
  }
  let tInLo = 0.5;
  let tIn = 1;
  for (let i = 0; i < 20; i++) {
    const t = (tInLo + tIn) / 2;
    const [px, py] = bez(p1x, p1y, t);
    if (insideNode(tgt, px, py)) tIn = t;
    else tInLo = t;
  }
  // Stop the stroke one arrowhead short of the target outline.
  const [bx, by] = bez(p1x, p1y, tIn);
  let tEnd = tOut;
  let tEndHi = tIn;
  for (let i = 0; i < 20; i++) {
    const t = (tEnd + tEndHi) / 2;
    const [px, py] = bez(p1x, p1y, t);
    if (Math.hypot(px - bx, py - by) > arrowLength) tEnd = t;
    else tEndHi = t;
  }
  // The sub-curve [0, tEnd] of a quadratic is a quadratic (split at t).
  const qx = src.x + (p1x - src.x) * tEnd;
  const qy = src.y + (p1y - src.y) * tEnd;
  const [ex, ey] = bez(p1x, p1y, tEnd);
  const path = `M ${src.x} ${src.y} Q ${qx} ${qy} ${ex} ${ey}`;
  const [labelX, labelY] = bez(p1x, p1y, (tOut + tIn) / 2);
  return { path, labelX, labelY };
}

/**
 * Position an edge label so its inner corner (the corner of the text bbox
 * closest to the cycle center) sits exactly `EDGE_LABEL_CORNER_OFFSET`
 * pixels radially outward from the arc midpoint. The bbox extends from that
 * corner *away* from the cycle, into the empty quadrant between adjacent
 * nodes — so the label visibly belongs to the arrow, not to either node.
 *
 * For mostly-vertical arc midpoints (top/bottom of the cycle) the bbox is
 * centered horizontally on the radial axis. If the resulting placement still
 * overlaps a node, we flip to inward placement (corner toward center) and
 * adjust labelAngle so the renderer's text-anchor logic points text away
 * from the ring.
 */
function computeEdgeLabelPosition(
  midAngle: number,
  radius: number,
  cx: number,
  cy: number,
  lineCount: number,
  labelPxW: number,
  layoutNodes: CycleLayoutNode[],
  preferInward = false
): { labelX: number; labelY: number; labelAngle: number } {
  if (lineCount === 0 || labelPxW === 0) {
    return {
      labelX: cx + radius * Math.cos(midAngle),
      labelY: cy + radius * Math.sin(midAngle),
      labelAngle: midAngle,
    };
  }

  const EDGE_LABEL_CORNER_OFFSET = 10;
  const labelW = labelPxW;
  const labelH = lineCount * 15;
  const cosT = Math.cos(midAngle);
  const sinT = Math.sin(midAngle);

  type Placement = {
    labelX: number;
    labelY: number;
    labelAngle: number;
    bbX1: number;
    bbX2: number;
    bbY1: number;
    bbY2: number;
    overlap: number;
  };

  function place(sign: 1 | -1): Placement {
    // Inner corner of bbox = arc midpoint M + sign * offset along radial.
    // sign=+1: bbox extends outward (corner inside the cycle, body outside).
    // sign=-1: bbox extends inward (corner outside the cycle, body toward
    // center) — used as fallback when outward overlaps a node.
    const cornerX = cx + (radius + sign * EDGE_LABEL_CORNER_OFFSET) * cosT;
    const cornerY = cy + (radius + sign * EDGE_LABEL_CORNER_OFFSET) * sinT;

    // Bbox extends from inner corner in the direction opposite the cycle
    // center (when sign=+1) or toward the center (sign=-1). Treated axis-
    // aligned: x extends in sign(cosT), y extends in sign(sinT), each scaled
    // by `sign`.
    const ROUND_THRESH = 0.3;
    const radialX = sign * cosT;
    const radialY = sign * sinT;
    const sx = Math.abs(radialX) < ROUND_THRESH ? 0 : Math.sign(radialX);
    const sy = Math.abs(radialY) < ROUND_THRESH ? 0 : Math.sign(radialY);

    const bboxCx = cornerX + (sx * labelW) / 2;
    const bboxCy = cornerY + (sy * labelH) / 2;

    // Map bbox sx → text-anchor: +1 right (start), -1 left (end), 0 middle.
    let labelX: number;
    if (sx > 0) labelX = bboxCx - labelW / 2;
    else if (sx < 0) labelX = bboxCx + labelW / 2;
    else labelX = bboxCx;

    // First-line baseline ≈ top of bbox + 12 (font ascent).
    const labelY = bboxCy - labelH / 2 + 12;

    const bbX1 = bboxCx - labelW / 2;
    const bbX2 = bboxCx + labelW / 2;
    const bbY1 = bboxCy - labelH / 2;
    const bbY2 = bboxCy + labelH / 2;

    let overlap = 0;
    for (const n of layoutNodes) {
      const nx1 = n.x - n.width / 2;
      const nx2 = n.x + n.width / 2;
      const ny1 = n.y - n.height / 2;
      const ny2 = n.y + n.height / 2;
      const ox = Math.max(0, Math.min(bbX2, nx2) - Math.max(bbX1, nx1));
      const oy = Math.max(0, Math.min(bbY2, ny2) - Math.max(bbY1, ny1));
      overlap += ox * oy;
    }

    // For inward placement, flip labelAngle by π so the renderer's anchor
    // logic (driven by labelAngle quadrant) picks an anchor consistent with
    // text growing toward the cycle center rather than away.
    const labelAngle = sign === 1 ? midAngle : midAngle + Math.PI;
    return { labelX, labelY, labelAngle, bbX1, bbX2, bbY1, bbY2, overlap };
  }

  // An inner back arc keeps its label inside the ring, clear of the
  // forward arc's label.
  if (preferInward) {
    const inward = place(-1);
    if (inward.overlap === 0) {
      const { labelX, labelY, labelAngle } = inward;
      return { labelX, labelY, labelAngle };
    }
  }
  const outward = place(1);
  if (outward.overlap === 0) {
    return {
      labelX: outward.labelX,
      labelY: outward.labelY,
      labelAngle: outward.labelAngle,
    };
  }
  const inward = place(-1);
  const best = inward.overlap < outward.overlap ? inward : outward;
  return {
    labelX: best.labelX,
    labelY: best.labelY,
    labelAngle: best.labelAngle,
  };
}

/**
 * Check if edge labels overflow the canvas and return a reduced radius if needed.
 * Returns null if everything fits.
 */
function fitToCanvas(
  nodes: CycleLayoutNode[],
  edges: CycleLayoutEdge[],
  parsed: ParsedCycle,
  _cx: number,
  _cy: number,
  radius: number,
  width: number,
  height: number,
  _isClockwise: boolean
): { radius: number } | null {
  const PADDING = 30;
  let contentMinX = Infinity,
    contentMaxX = -Infinity;
  let contentMinY = Infinity,
    contentMaxY = -Infinity;

  // Node extents
  for (const n of nodes) {
    contentMinX = Math.min(contentMinX, n.x - n.width / 2);
    contentMaxX = Math.max(contentMaxX, n.x + n.width / 2);
    contentMinY = Math.min(contentMinY, n.y - n.height / 2);
    contentMaxY = Math.max(contentMaxY, n.y + n.height / 2);
  }

  // Edge label extents (estimate text width from character count, accounting
  // for line-wrapping that the renderer will apply to long edge labels).
  for (let i = 0; i < edges.length; i++) {
    // In-bounds by loop guard; edges and parsed.edges are parallel arrays.
    const le = edges[i]!;
    const edge = parsed.edges[i]!;

    const { labelLines, descLines } = wrapEdgeLabelText(
      le.label,
      edge.description
    );
    let textWidth = 0;
    for (const l of labelLines)
      textWidth = Math.max(
        textWidth,
        measureText(l, EDGE_LABEL_FONT_SIZE, { bold: true })
      );
    for (const l of descLines)
      textWidth = Math.max(textWidth, measureText(l, EDGE_LABEL_FONT_SIZE));
    if (textWidth === 0) continue;

    // Determine text-anchor direction from label angle (mirrors renderer logic)
    const normAngle =
      ((le.labelAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const isRight = normAngle < Math.PI * 0.4 || normAngle > Math.PI * 1.6;
    const isLeft = normAngle > Math.PI * 0.6 && normAngle < Math.PI * 1.4;

    let labelLeft: number, labelRight: number;
    if (isRight) {
      labelLeft = le.labelX;
      labelRight = le.labelX + textWidth;
    } else if (isLeft) {
      labelLeft = le.labelX - textWidth;
      labelRight = le.labelX;
    } else {
      labelLeft = le.labelX - textWidth / 2;
      labelRight = le.labelX + textWidth / 2;
    }

    contentMinX = Math.min(contentMinX, labelLeft);
    contentMaxX = Math.max(contentMaxX, labelRight);

    // Vertical: account for wrapped label + description line counts
    const lineCount = labelLines.length + descLines.length;
    contentMinY = Math.min(contentMinY, le.labelY - 12);
    contentMaxY = Math.max(contentMaxY, le.labelY + (lineCount - 1) * 15);
  }

  // Check overflow
  const overflowX =
    Math.max(0, PADDING - contentMinX) +
    Math.max(0, contentMaxX - (width - PADDING));
  const overflowY =
    Math.max(0, PADDING - contentMinY) +
    Math.max(0, contentMaxY - (height - PADDING));

  if (overflowX <= 0 && overflowY <= 0) return null;

  // Shrink radius proportionally to eliminate overflow
  const contentW = contentMaxX - contentMinX;
  const contentH = contentMaxY - contentMinY;
  const availW = width - 2 * PADDING;
  const availH = height - 2 * PADDING;
  // Only ever shrinks: content that overflows one axis while it is small on
  // the other would otherwise grow the ring past the canvas (#2429).
  const shrink = Math.min(1, availW / contentW, availH / contentH);
  const newRadius = Math.max(80, radius * shrink);

  return { radius: newRadius };
}

/**
 * Build an SVG arc path that follows the circle circumference between two nodes.
 * Uses SVG `A` (arc) command so the edge traces the actual circle, not a chord.
 * Start/end points are computed as the exact intersection of the circle with
 * each node's boundary (rect or circle) — no gaps.
 */
function buildEdgeArc(
  src: CycleLayoutNode,
  tgt: CycleLayoutNode,
  cx: number,
  cy: number,
  radius: number,
  isClockwise: boolean,
  arrowLength: number = 0
): { path: string; midAngle: number } {
  const dir = isClockwise ? 1 : -1;

  // Path starts at source center (covered by source node), but the *visible*
  // arrow starts where the ring exits the source's boundary. Compute both:
  // the path's startAngle for SVG, and srcExitAngle for the visible midpoint.
  const startAngle = src.angle;
  const srcExitAngle = src.isCircle
    ? circleNodeExitAngle(src.width / 2, radius, src.angle, dir)
    : circleRectExitAngle(
        src.x,
        src.y,
        src.width / 2,
        src.height / 2,
        cx,
        cy,
        radius,
        src.angle,
        dir
      );

  // Where the cycle circle enters the target node (visible end of arrow).
  const nodeEndAngle = tgt.isCircle
    ? circleNodeExitAngle(tgt.width / 2, radius, tgt.angle, -dir)
    : circleRectExitAngle(
        tgt.x,
        tgt.y,
        tgt.width / 2,
        tgt.height / 2,
        cx,
        cy,
        radius,
        tgt.angle,
        -dir
      );

  // Pull back the path endpoint by the arrowhead length so the stroke
  // stops at the arrow base.
  const arrowPullback = arrowLength > 0 ? arrowLength / radius : 0;
  const endAngle = nodeEndAngle - dir * arrowPullback;

  const startX = cx + radius * Math.cos(startAngle);
  const startY = cy + radius * Math.sin(startAngle);
  const endX = cx + radius * Math.cos(endAngle);
  const endY = cy + radius * Math.sin(endAngle);

  let effectiveSweep = (endAngle - startAngle) * dir;
  if (effectiveSweep <= 0) effectiveSweep += 2 * Math.PI;

  const largeArc = effectiveSweep > Math.PI ? 1 : 0;
  const sweepFlag = isClockwise ? 1 : 0;

  const path = `M ${startX} ${startY} A ${radius} ${radius} 0 ${largeArc} ${sweepFlag} ${endX} ${endY}`;

  // Visible-arrow midpoint: between where the ring leaves the source rectangle
  // and where it enters the target rectangle (after arrow pullback). For
  // asymmetric nodes this differs noticeably from the geometric path midpoint.
  let visibleSweep = (nodeEndAngle - srcExitAngle) * dir;
  if (visibleSweep <= 0) visibleSweep += 2 * Math.PI;
  const midAngle = srcExitAngle + (dir * visibleSweep) / 2;
  return { path, midAngle };
}
