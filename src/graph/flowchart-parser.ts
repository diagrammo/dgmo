import { withPaletteLifted } from '../palettes/directive';
import {
  edgeMetadata,
  splitEdgeMetadata,
  unrecognizedLine,
} from '../language-rule-diagnostics';
import type { DgmoError } from '../diagnostics';
import type { PaletteColors } from '../palettes';
import {
  emit,
  makeDgmoError,
  formatDgmoError,
  suggest,
  NAME_DIAGNOSTIC_CODES,
  nameMergedMessage,
} from '../diagnostics';
import { GRAPH_DX } from './diagnostics';
import { parseInArrowLabel, splitArrows } from '../utils/arrows';
import {
  measureIndent,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  ALL_CHART_TYPES,
  tryParseSharedOption,
  FILL_FAMILY_TOKENS,
  peelAsAlias,
  peelQuotedName,
  removedDirectionWarning,
} from '../utils/parsing';
import { normalizeName, displayName } from '../utils/name-normalize';
import type { Writable } from '../utils/brand';
import type {
  ParsedGraph,
  GraphNode,
  GraphEdge,
  GraphShape,
  GraphNote,
} from './types';
import { tryCollectNote, resolveNotes, noteOwner } from './notes';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { parseEmphasisDirective } from '../utils/emphasis';
import { resolveGraphHighlight, graphHighlightWarnings } from './highlight';
import { normalizeLineSeparators } from '../utils/line-separators';
import { AliasRegistry } from '../utils/alias-registry';

// ============================================================
// Helpers
// ============================================================

function nodeId(shape: GraphShape, label: string): string {
  return `${shape}:${normalizeName(label)}`;
}

/** A name written in a shape's delimiters, for messages: `[Done]`, `(Done)`. */
function shapeSpelling(shape: GraphShape, label: string): string {
  switch (shape) {
    case 'terminal':
      return `(${label})`;
    case 'decision':
      return `<${label}>`;
    case 'io':
      return `/${label}/`;
    case 'subroutine':
      return `[[${label}]]`;
    case 'document':
      return `[${label}~]`;
    default:
      return `[${label}]`;
  }
}

interface NodeRef {
  id: string;
  label: string;
  shape: GraphShape;
  color?: string;
}

/** A shape's inner text as a node: quotes around the name are delimiters, never label text (§2.2a). */
function shapeRef(shape: GraphShape, inner: string): NodeRef {
  const label = peelQuotedName(inner.trim());
  return { id: nodeId(shape, label), label, shape };
}

/**
 * Try to parse a node reference from a text fragment.
 * Order matters: subroutine & document before process.
 */
function parseNodeRef(text: string): NodeRef | null {
  const t = text.trim();
  if (!t) return null;

  // Subroutine: [[Label]]
  let m = t.match(/^\[\[([^\]]+)\]\]$/);
  if (m) {
    // Capture group 1 guaranteed present by successful regex match.
    return shapeRef('subroutine', m[1]!);
  }

  // Document: [Label~]
  m = t.match(/^\[([^\]]+)~\]$/);
  if (m) {
    // Capture group 1 guaranteed present by successful regex match.
    return shapeRef('document', m[1]!);
  }

  // Process: [Label]
  m = t.match(/^\[([^\]]+)\]$/);
  if (m) {
    // Capture group 1 guaranteed present by successful regex match.
    return shapeRef('process', m[1]!);
  }

  // Terminal: (Label) — use .+ (greedy) so (Label(color)) matches outermost parens
  m = t.match(/^\((.+)\)$/);
  if (m) {
    // Capture group 1 guaranteed present by successful regex match.
    return shapeRef('terminal', m[1]!);
  }

  // Decision: <Label>
  m = t.match(/^<([^>]+)>$/);
  if (m) {
    // Capture group 1 guaranteed present by successful regex match.
    return shapeRef('decision', m[1]!);
  }

  // I/O: /Label/
  m = t.match(/^\/([^/]+)\/$/);
  if (m) {
    // Capture group 1 guaranteed present by successful regex match.
    return shapeRef('io', m[1]!);
  }

  return null;
}

/**
 * Match a leading shape token plus any trailing text. Used to SALVAGE a node
 * that `parseNodeRef` rejects because of trailing junk — most commonly an
 * unsupported tag/metadata suffix the AI emits (`(Denied) s: Denied`).
 * Flowcharts have no metadata/tag-group system (color a node inline instead:
 * `(Denied red)`), so rather than silently drop the node AND its edge we keep
 * the node, strip the suffix, and let the caller warn. The shape regexes are
 * non-greedy so the FIRST balanced delimiter wins.
 */
function parseNodeRefLoose(
  text: string
): { ref: NodeRef; trailing: string } | null {
  const t = text.trim();
  // Order mirrors parseNodeRef: subroutine/document before process.
  const shapeRe =
    /^(\[\[.+?\]\]|\[.+?~\]|\[.+?\]|\(.+?\)|<.+?>|\/.+?\/)\s+(\S.*)$/;
  const m = t.match(shapeRe);
  if (!m) return null;
  const ref = parseNodeRef(m[1]!);
  if (!ref) return null;
  return { ref, trailing: m[2]!.trim() };
}

interface ArrowInfo {
  label?: string;
}

function parseArrowToken(
  token: string,
  _palette: PaletteColors | undefined,
  lineNumber: number,
  diagnostics: DgmoError[]
): ArrowInfo {
  if (token === '->') return {};
  // Edges have no color slot (spec §1.7 "Edge color is not a feature"). The
  // whole content between `-` and `->` is the label, including parens.
  const m = token.match(/^-(.+?)->$/);
  if (m) {
    const rawLabel = m[1] ?? '';
    const labelResult = parseInArrowLabel(rawLabel, lineNumber);
    diagnostics.push(...labelResult.diagnostics);
    return {
      ...(labelResult.label !== undefined && { label: labelResult.label }),
    };
  }
  return {};
}

// ============================================================
// Main parser
// ============================================================

export function parseFlowchart(
  content: string,
  palette?: PaletteColors
): ParsedGraph {
  // The app's previews call this on raw source, so the palette block must be
  // lifted here, or its rows are unrecognized lines (#2110, #3420).
  return withPaletteLifted(content, (lifted) =>
    parseFlowchartRaw(lifted, palette)
  );
}

function parseFlowchartRaw(
  content: string,
  palette?: PaletteColors
): ParsedGraph {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const lines = content.split('\n');
  const options: Record<string, string> = {};
  const result: Writable<ParsedGraph> = {
    type: 'flowchart',
    direction: 'TB',
    nodes: [],
    edges: [],
    options,
    diagnostics: [],
    error: null,
  };

  const fail = (line: number, message: string): ParsedGraph => {
    const diag = makeDgmoError(line, message);
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
    return result;
  };

  // Keyed by the normalized name ALONE: a node's identity is its name, not
  // its shape (spec §5.2, decision #88). The id keeps the first shape seen.
  const nodeMap = new Map<string, GraphNode>();
  const nodeById = new Map<string, GraphNode>();
  const indentStack: { nodeId: string; indent: number }[] = [];
  const notes: GraphNote[] = [];
  // Source line index → the label of the node an indented line under it
  // belongs to (a note's owner, §1.15).
  const lineOwner = new Map<number, string>();
  let contentStarted = false;
  let firstLineParsed = false;
  // The last node id seen on the PREVIOUS content line — the implicit source
  // for a line that begins with a bare arrow (`(Start)` then `-> Next` on its
  // own line). Without this, the same-indent pop empties the indent stack and
  // the leading-arrow line is dropped, orphaning the prior node.
  let prevLineLastNodeId: string | null = null;

  // Per-parse alias namespace (TD-18, §2A). Per C8: never persisted, fresh
  // each parse. The registry polices it by label; `nameAliasMap` maps each
  // alias to the node id it first bound.
  const nameAliases = new AliasRegistry();
  const nameAliasMap = new Map<string, string>();
  function declareAlias(alias: string, node: GraphNode, line: number): void {
    nameAliases.declare(alias, node.label, line);
    if (!nameAliasMap.has(alias)) nameAliasMap.set(alias, node.id);
  }
  function resolveAlias(token: string, line: number): string | undefined {
    return nameAliases.resolve(token, line) === undefined
      ? undefined
      : nameAliasMap.get(token.trim());
  }
  /**
   * Peel any trailing `as <alias>` off a segment. Returns the cleaned
   * segment plus the alias literal if one was found. The caller is
   * expected to register the alias once it knows the canonical node id.
   */

  // Lines we've already warned about an unsupported node suffix on, so a chain
  // with several salvaged nodes doesn't emit duplicate warnings per line.
  const suffixWarnedLines = new Set<number>();
  function warnUnsupportedSuffix(lineNumber: number, trailing: string): void {
    if (suffixWarnedLines.has(lineNumber)) return;
    suffixWarnedLines.add(lineNumber);
    result.diagnostics.push(
      emit(GRAPH_DX.FLOWCHART_NODE_SUFFIX, lineNumber, { trailing })
    );
  }

  // A line that names no node shape and no known alias: one error per line.
  const unreadableLines = new Set<number>();
  function reportUnreadable(lineNumber: number, line: string): void {
    if (unreadableLines.has(lineNumber)) return;
    unreadableLines.add(lineNumber);
    const diag = unrecognizedLine(lineNumber, line, {
      expected:
        'Expected a node shape ([Process], (Terminal), <Decision?>, /Input/, [[Subroutine]], [Document~]), an arrow chain, or a note.',
    });
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  }

  function getOrCreateNode(ref: NodeRef, lineNumber: number): GraphNode {
    nameAliases.noteCanonical(ref.label, lineNumber);
    const key = normalizeName(ref.label);
    const existing = nodeMap.get(key);
    if (existing) {
      // Same name, another shape: still the same node. The first shape
      // stands; the later one warns (decision #88).
      if (ref.shape !== existing.shape) {
        result.diagnostics.push(
          emit(GRAPH_DX.FLOWCHART_SHAPE_CONFLICT, lineNumber, {
            incoming: shapeSpelling(ref.shape, ref.label),
            existing: shapeSpelling(existing.shape, existing.label),
            existingLine: existing.lineNumber,
          })
        );
      }
      const incomingDisplay = displayName(ref.label);
      const existingDisplay = displayName(existing.label);
      if (incomingDisplay !== existingDisplay) {
        result.diagnostics.push(
          makeDgmoError(
            lineNumber,
            nameMergedMessage({
              incomingDisplay,
              incomingLine: lineNumber,
              existingDisplay,
              existingLine: existing.lineNumber,
            }),
            'warning',
            NAME_DIAGNOSTIC_CODES.NAME_MERGED
          )
        );
      }
      return existing;
    }

    const node: GraphNode = {
      id: ref.id,
      label: ref.label,
      shape: ref.shape,
      lineNumber,
      ...(ref.color && { color: ref.color }),
    };
    nodeMap.set(key, node);
    nodeById.set(node.id, node);
    result.nodes.push(node);

    return node;
  }

  function addEdge(
    sourceId: string,
    targetId: string,
    lineNumber: number,
    label?: string
  ): void {
    const edge: GraphEdge = {
      source: sourceId,
      target: targetId,
      lineNumber,
      ...(label && { label }),
    };
    result.edges.push(edge);
  }

  /**
   * Process a content line that may contain nodes and arrows.
   * Returns the last node ID encountered (for indent stack tracking).
   */
  function processContentLine(
    trimmed: string,
    lineNumber: number,
    indent: number
  ): string | null {
    contentStarted = true;

    // Determine implicit source from indent stack
    // Pop stack entries that are at same or deeper indent level
    while (indentStack.length > 0) {
      // In-bounds: length > 0 guarded by while.
      const top = indentStack[indentStack.length - 1]!;
      if (top.indent >= indent) {
        indentStack.pop();
      } else {
        break;
      }
    }

    const implicitSourceId =
      indentStack.length > 0
        ? // In-bounds: length > 0 guarded by ternary.
          indentStack[indentStack.length - 1]!.nodeId
        : null;

    // Split line into segments around arrows
    const segments = splitArrows(trimmed);

    // A line that begins with a bare arrow (first segment empty) is a
    // continuation of the previous line's chain — its source is the last node
    // on the previous content line when the indent stack offers nothing.
    const startsWithArrow = segments.length >= 2 && segments[0]!.trim() === '';
    const effectiveSource =
      implicitSourceId ?? (startsWithArrow ? prevLineLastNodeId : null);

    if (segments.length === 1) {
      // Single node reference, no arrows. May carry an `as <alias>`
      // postfix per TD-18.
      // In-bounds: length === 1 guarded above.
      const peeled = peelAsAlias(segments[0]!.trim());
      const ref = parseNodeRef(peeled.head);
      if (ref) {
        const node = getOrCreateNode(ref, lineNumber);
        if (peeled.alias) declareAlias(peeled.alias, node, lineNumber);
        indentStack.push({ nodeId: node.id, indent });
        return node.id;
      }
      // Salvage a shape with an unsupported trailing suffix (e.g. a tag/
      // metadata assignment `(Denied) s: Denied`) — keep the node, warn.
      const loose = parseNodeRefLoose(peeled.head);
      if (loose) {
        warnUnsupportedSuffix(lineNumber, loose.trailing);
        const node = getOrCreateNode(loose.ref, lineNumber);
        indentStack.push({ nodeId: node.id, indent });
        return node.id;
      }
      // Bare-token alias reference: `os` (no brackets) on its own line
      // resolves to the canonical id and pushes onto the indent stack.
      const aliasResolved = resolveAlias(peeled.head, lineNumber);
      if (aliasResolved !== undefined) {
        indentStack.push({ nodeId: aliasResolved, indent });
        return aliasResolved;
      }
      reportUnreadable(lineNumber, trimmed);
      return null;
    }

    // Process chain: alternating nodeText / arrowToken / nodeText / ...
    let lastNodeId: string | null = null;
    let pendingArrow: ArrowInfo | null = null;

    for (let i = 0; i < segments.length; i++) {
      // In-bounds by loop guard.
      const seg = segments[i]!;

      // Check if this is an arrow token
      if (seg === '->' || /^-.+->$/.test(seg)) {
        pendingArrow = parseArrowToken(
          seg,
          palette,
          lineNumber,
          result.diagnostics
        );
        continue;
      }

      // This is a node text segment. May carry an `as <alias>` postfix.
      const peeled = peelAsAlias(seg.trim());
      let ref = parseNodeRef(peeled.head);
      if (!ref) {
        // Bare alias reference inside a chain: `os -> ps`.
        const aliasResolved = resolveAlias(peeled.head, lineNumber);
        if (aliasResolved !== undefined) {
          // Synthesize a NodeRef shape that exactly matches the bound
          // canonical entry — fed to getOrCreateNode (which dedups by id).
          const existing = nodeById.get(aliasResolved);
          if (existing) {
            ref = {
              id: aliasResolved,
              label: existing.label,
              shape: existing.shape,
            };
          }
        }
      }
      if (!ref) {
        // Salvage a shape with an unsupported trailing suffix (most often a
        // tag/metadata assignment like `(Denied) s: Denied`) so the node AND
        // its edge survive instead of being silently dropped.
        const loose = parseNodeRefLoose(peeled.head);
        if (loose) {
          // §1.10.2 (#3444): `key: value` after an edge's target is edge
          // metadata, and a flowchart edge reads none.
          const meta = splitEdgeMetadata(`x ${loose.trailing}`);
          if (pendingArrow !== null && meta?.name === 'x') {
            if (!suffixWarnedLines.has(lineNumber)) {
              suffixWarnedLines.add(lineNumber);
              result.diagnostics.push(
                edgeMetadata(lineNumber, 'flowchart', meta.meta)
              );
            }
          } else {
            warnUnsupportedSuffix(lineNumber, loose.trailing);
          }
          ref = loose.ref;
        }
      }
      if (!ref) {
        if (peeled.head.trim()) reportUnreadable(lineNumber, trimmed);
        continue;
      }

      const node = getOrCreateNode(ref, lineNumber);
      if (peeled.alias) declareAlias(peeled.alias, node, lineNumber);

      if (pendingArrow !== null) {
        const sourceId = lastNodeId ?? effectiveSource;
        if (sourceId) {
          addEdge(sourceId, node.id, lineNumber, pendingArrow.label);
        }
        pendingArrow = null;
      } else if (lastNodeId === null && effectiveSource === null) {
        // First node in chain, no arrow yet — just register
      }

      lastNodeId = node.id;
    }

    // If we ended with a pending arrow but no target node, that's an edge-only line
    // handled by: the arrow was at the start with implicit source
    if (pendingArrow !== null && lastNodeId === null && implicitSourceId) {
      // Edge-only line like `  -> ` with no target — ignore
    }

    // If line started with an arrow and we have an implicit source
    // but no explicit first node, the first segment was empty
    if (
      segments.length >= 2 &&
      segments[0] === '' &&
      implicitSourceId &&
      lastNodeId
    ) {
      // Already handled above — the implicit source was used
    }

    if (lastNodeId) {
      indentStack.push({ nodeId: lastNodeId, indent });
    }

    return lastNodeId;
  }

  // === Main loop ===
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const raw = lines[i]!;
    const trimmed = raw.trim();
    const lineNumber = i + 1;
    const indent = measureIndent(raw);

    // Skip empty lines
    if (!trimmed) continue;

    // Skip comments
    if (trimmed.startsWith('//')) continue;

    // First line: try parseFirstLine for `flowchart [Title]`
    if (!firstLineParsed && !contentStarted) {
      const firstLineResult = parseFirstLine(trimmed);
      if (firstLineResult) {
        firstLineParsed = true;
        if (firstLineResult.chartType !== 'flowchart') {
          const allTypes = Array.from(ALL_CHART_TYPES);
          let msg = `Expected chart type "flowchart", got "${firstLineResult.chartType}"`;
          const hint = suggest(firstLineResult.chartType, allTypes);
          if (hint) msg += `. ${hint}`;
          return fail(lineNumber, msg);
        }
        if (firstLineResult.title) {
          result.title = firstLineResult.title;
          result.titleLineNumber = lineNumber;
        }
        continue;
      }
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (parseChartFrameLine(result, raw, lineNumber, result.diagnostics)) {
      continue;
    }

    // `highlight A -> B` story view (#2041), lowercase at column 0.
    if (indent === 0 && /^highlight(\s|$)/.test(trimmed)) {
      const emphasis = parseEmphasisDirective(trimmed, lineNumber);
      if (emphasis?.kind === 'highlight') {
        result.emphasis = emphasis;
        continue;
      }
    }

    // Note annotation (§1.15): `note [text] [color]` indented under the
    // node it marks, + an optional indented body. Handled before options so
    // `note foo bar` is never mistaken for an option. Only `note -> X`
    // (arrow immediately after `note`) is excluded so it can edge.
    const noteResult = tryCollectNote(
      lines,
      i,
      indent,
      noteOwner(lines, i, indent, lineOwner),
      palette,
      result.diagnostics
    );
    if (noteResult) {
      if (noteResult.note) notes.push(noteResult.note);
      i = noteResult.lastIndex;
      continue;
    }

    // Options (space-separated, before content)
    if (!contentStarted) {
      // Direction: booleans `direction-lr`/`direction-tb` (§1.9, last one
      // wins). The removed key+value `direction LR` gets a did-you-mean.
      const dirMatch = trimmed.match(/^direction-(lr|tb)$/);
      if (dirMatch) {
        result.direction = dirMatch[1]!.toUpperCase() as 'LR' | 'TB';
        continue;
      }
      const removedDir = removedDirectionWarning(trimmed, lineNumber);
      if (removedDir) {
        result.diagnostics.push(removedDir);
        continue;
      }

      // Bare boolean: fill family (§1.9, last one wins)
      if (FILL_FAMILY_TOKENS.has(trimmed)) {
        for (const t of FILL_FAMILY_TOKENS) delete options[t];
        if (trimmed !== 'fill-tint') options[trimmed] = 'on';
        continue;
      }

      // Removed: no-color
      if (/^no-color$/.test(trimmed)) {
        result.diagnostics.push(
          makeDgmoError(lineNumber, '"no-color" has been removed.', 'warning')
        );
        continue;
      }

      // Cross-chart-type bare booleans (no-title, etc.)
      if (tryParseSharedOption(trimmed, options)) {
        continue;
      }

      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch && !trimmed.includes('->')) {
        // Capture groups 1 and 2 guaranteed present by successful regex match.
        const key = optMatch[1]!.toLowerCase();
        const value = optMatch[2]!.trim();

        if (key === 'no-color') {
          result.diagnostics.push(
            makeDgmoError(
              lineNumber,
              '"no-color" was removed — node colors are assigned automatically by shape; delete this line.',
              'warning'
            )
          );
          continue;
        }

        // Store other options (e.g., color off)
        options[key] = value;
        continue;
      }
    }

    // Content line (nodes and edges)
    const lastId = processContentLine(trimmed, lineNumber, indent);
    const owner = lastId ? nodeById.get(lastId) : undefined;
    if (owner) lineOwner.set(i, owner.label);
    // Remember this line's tail so a following bare-arrow line can attach to
    // it (leading-arrow continuation). Keep the prior value when a line
    // produces no node so blank/unparseable lines don't break the chain.
    if (lastId) prevLineLastNodeId = lastId;
  }

  // Validation: no nodes found
  if (result.nodes.length === 0 && !result.error) {
    const diag = makeDgmoError(
      1,
      'No nodes found. Add flowchart content with shape syntax like [Process] or (Start).'
    );
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
  }

  // Resolve note refs (forward refs OK — runs after all nodes parsed).
  // Emits diagnostics for unknown/ambiguous/duplicate refs; the resolved
  // binding is recomputed in layout from `result.notes`.
  if (notes.length > 0) {
    result.notes = notes;
    resolveNotes(notes, result.nodes, result.diagnostics);
  }

  // Warn about orphaned nodes (not referenced in any edge)
  if (result.nodes.length >= 2 && result.edges.length >= 1 && !result.error) {
    const connectedIds = new Set<string>();
    for (const edge of result.edges) {
      // edge endpoints are already-normalized node IDs (set via getOrCreateNode)
      // eslint-disable-next-line name-normalize/required-at-insertion
      connectedIds.add(edge.source);
      // eslint-disable-next-line name-normalize/required-at-insertion
      connectedIds.add(edge.target);
    }
    for (const node of result.nodes) {
      if (!connectedIds.has(node.id)) {
        result.diagnostics.push(
          makeDgmoError(
            node.lineNumber,
            `Node "${node.label}" is not connected to any other node`,
            'warning'
          )
        );
      }
    }
  }

  // `highlight` story view (#2041): warn on names that match nothing.
  if (result.emphasis) {
    const h = resolveGraphHighlight(
      result.emphasis,
      result.nodes,
      result.edges
    );
    for (const msg of graphHighlightWarnings(h)) {
      result.diagnostics.push(
        makeDgmoError(result.emphasis.lineNumber, msg, 'warning')
      );
    }
  }

  result.diagnostics.push(...nameAliases.finish());
  return result;
}

// ============================================================
// Detection helper
// ============================================================

/**
 * Detect if content looks like a flowchart (without explicit `chart: flowchart` header).
 * Checks for shape delimiters combined with `->` arrows.
 * Avoids false-positives on sequence diagrams (which use bare names with `->`)
 */
export function looksLikeFlowchart(content: string): boolean {
  // Must have -> arrows
  if (!content.includes('->')) return false;

  // Must have at least one shape delimiter pattern
  // Shape delimiters: [...], (...), <...>, /.../, [[...]], [...~]
  // Sequence diagrams use bare names like "Alice -> Bob: msg" — no delimiters around names
  const hasShapeDelimiter =
    /\[[^\]]+\]/.test(content) ||
    /\([^)]+\)/.test(content) ||
    /<[^>]+>/.test(content) ||
    /\/[^/]+\//.test(content);

  if (!hasShapeDelimiter) return false;

  // Check that shape delimiters appear near arrows (not just random brackets)
  // Look for patterns like `[X] ->` or `-> [X]` or `(X) ->` etc.
  const shapeNearArrow =
    /[\])][ \t]*-.*->/.test(content) || // shape ] or ) followed by arrow
    /->[ \t]*[[(</]/.test(content); // arrow followed by shape opener

  return shapeNearArrow;
}

// ============================================================
// Symbol extraction (for completion API)
// ============================================================

import type { DiagramSymbols } from '../completion-types';

// Node ID: identifier at line start followed by a shape delimiter or space (arrow line)
const NODE_ID_RE = /^([a-zA-Z_][\w-]*)[\s([</{]/;

/**
 * Extract node IDs (entities) from flowchart document text.
 * Used by the dgmo completion API for ghost hints and popup completions.
 */
export function extractSymbols(docText: string): DiagramSymbols {
  const entities: string[] = [];
  const seen = new Set<string>();
  let inMetadata = true;
  for (const rawLine of docText.split('\n')) {
    const line = rawLine.trim();
    // Skip old-style colon metadata and new-style space-separated options
    if (
      inMetadata &&
      (/^[a-z-]+\s*:/i.test(line) || /^[a-z-]+\s+\S/i.test(line))
    )
      continue;
    inMetadata = false;
    if (line.length === 0 || /^\s/.test(rawLine)) continue;
    const m = NODE_ID_RE.exec(line);
    if (m && !seen.has(m[1]!)) {
      seen.add(m[1]!);
      entities.push(m[1]!);
    }
  }
  return { kind: 'flowchart', entities };
}
