import { withPaletteLifted } from '../palettes/directive';
import type { PaletteColors } from '../palettes';
import {
  emit,
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import { TAG_DECLARED_AFTER_CONTENT_MESSAGE } from '../diagnostics';
import type { TagGroup } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import {
  matchTagBlockHeading,
  validateTagValues,
  validateTagGroupNames,
  openTagGroup,
  addTagEntryLine,
  finalizeAutoTagColors,
  cascadeTagMetadata,
  activeTagNoMatchMessage,
} from '../utils/tag-groups';
import {
  measureIndent,
  peelTrailingCollapsedFlag,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  splitNameAndMeta,
  tryParseSharedOption,
  warnUnknownMetaKeys,
  removedCollapsedWarning,
} from '../utils/parsing';
import {
  MINDMAP_REGISTRY,
  withTagAliases,
} from '../utils/reserved-key-registry';
import type { MindmapNode, ParsedMindmap } from './types';
import { markTitleRoot } from './title-root';
import { MAX_MINDMAP_DEPTH, MAX_MINDMAP_NODES, MINDMAP_DX } from './limits';
import {
  parseEmphasisDirective,
  parseHighlightChain,
  resolveHighlightPaths,
  highlightPathWarnings,
} from '../utils/emphasis';
import type { ResolvedPaths } from '../utils/emphasis';
import { tryStripDescriptionKeyword } from '../utils/description-helpers';
import { normalizeLineSeparators } from '../utils/line-separators';

// ============================================================
// Constants
// ============================================================

/** Known mindmap options (key-value). */
const KNOWN_OPTIONS = new Set(['active-tag']);

/** What a `highlight` lights on a mindmap: node ids and `parent>child` edge keys. */
export interface MindmapHighlight {
  readonly paths: ResolvedPaths;
  readonly litIds: ReadonlySet<string>;
  readonly litEdges: ReadonlySet<string>;
}

/**
 * Resolves the map's `highlight` over the tree. A plain name lights the node,
 * its whole subtree and its path up to the root (#2607). A chain lights its
 * path, and the node it ends on lights as a plain name would — so a chain
 * names one node among several with the same label (`Treasure -> Foo Bar`),
 * which is how Spotlight writes a click on such a node (#2612). Names are
 * labels or ids; edges run parent to child.
 */
export function resolveMindmapHighlight(
  parsed: Pick<ParsedMindmap, 'roots' | 'emphasis'>
): MindmapHighlight {
  const byName = new Map<string, MindmapNode>();
  const names: string[] = [];
  const edges: { from: string; to: string }[] = [];
  const keys: string[] = [];
  const parentOf = new Map<MindmapNode, MindmapNode>();
  const add = (n: MindmapNode) => {
    for (const nm of [n.label, n.id]) {
      if (!byName.has(nm)) {
        byName.set(nm, n);
        names.push(nm);
      }
    }
  };
  const walk = (n: MindmapNode) => {
    add(n);
    for (const c of n.children) {
      parentOf.set(c, n);
      for (const f of [n.label, n.id])
        for (const t of [c.label, c.id]) {
          edges.push({ from: f, to: t });
          keys.push(`${n.id}>${c.id}`);
        }
      walk(c);
    }
  };
  // Parallel to `edges` and `keys`: the two nodes each edge joins.
  const pairs: { parent: MindmapNode; child: MindmapNode }[] = [];
  const walkPairs = (n: MindmapNode) => {
    for (const c of n.children) {
      for (let k = 0; k < 4; k++) pairs.push({ parent: n, child: c });
      walkPairs(c);
    }
  };
  parsed.roots.forEach(walk);
  parsed.roots.forEach(walkPairs);
  const expand = (hits: ReadonlySet<string>): string[] => {
    const out: string[] = [];
    const down = (n: MindmapNode) => {
      out.push(n.label, n.id);
      n.children.forEach(down);
    };
    for (const h of hits) {
      const n = byName.get(h);
      if (!n) continue;
      down(n);
      for (let p = parentOf.get(n); p; p = parentOf.get(p))
        out.push(p.label, p.id);
    }
    return out;
  };
  const paths = resolveHighlightPaths(
    parsed.emphasis,
    names,
    edges,
    expand,
    'both'
  );
  const litIds = new Set<string>();
  const litEdges = new Set<string>();
  if (paths.active) {
    // Nodes a chain passes through are lit by its edges, which know the
    // node; by name they would resolve to the first node with that label.
    const chainNames = new Set<string>();
    const ends: { from: string; to: string }[] = [];
    const links: { from: string; to: string }[] = [];
    const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');
    for (const item of parsed.emphasis?.kind === 'highlight'
      ? parsed.emphasis.names
      : []) {
      const chain = parseHighlightChain(item);
      if (!chain) continue;
      chain.nodes.forEach((nm) => chainNames.add(norm(nm)));
      for (const l of chain.links)
        links.push({ from: norm(l.from), to: norm(l.to) });
      const last = chain.links[chain.links.length - 1]!;
      ends.push({ from: norm(last.from), to: norm(last.to) });
    }
    for (const nm of paths.litNodes) {
      if (chainNames.has(norm(nm))) continue;
      const n = byName.get(nm);
      if (n) litIds.add(n.id);
    }
    for (const i of paths.litEdges) {
      litEdges.add(keys[i]!);
      const pair = pairs[i]!;
      const e = edges[i]!;
      const on = (x: { from: string; to: string }) =>
        x.from === norm(e.from) && x.to === norm(e.to);
      // Only a chain's own links light their ends; a link lit because both
      // its names are lit may join a different node with the same name.
      if (!links.some(on)) continue;
      litIds.add(pair.parent.id);
      litIds.add(pair.child.id);
      // The chain's last node lights its subtree, as a plain name does.
      if (ends.some(on)) {
        const down = (n: MindmapNode) => {
          litIds.add(n.id);
          for (const c of n.children) {
            litEdges.add(`${n.id}>${c.id}`);
            down(c);
          }
        };
        down(pair.child);
        for (
          let c = pair.parent, p = parentOf.get(c);
          p;
          c = p, p = parentOf.get(p)
        ) {
          litIds.add(p.id);
          litEdges.add(`${p.id}>${c.id}`);
        }
      }
    }
  }
  return { paths, litIds, litEdges };
}

// ============================================================
// Parser
// ============================================================

export function parseMindmap(
  content: string,
  palette?: PaletteColors
): ParsedMindmap {
  // The app's previews call this on raw source, so the palette block must be
  // lifted here, or its `accent #0d7680` rows read as names with a bad
  // colour (#2110, #3422).
  return withPaletteLifted(content, (lifted) =>
    parseMindmapRaw(lifted, palette)
  );
}

function parseMindmapRaw(
  content: string,
  palette?: PaletteColors
): ParsedMindmap {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const options: Record<string, string> = {};
  const result: Writable<ParsedMindmap> = {
    title: null,
    titleLineNumber: null,
    roots: [],
    tagGroups: [],
    options,
    diagnostics: [],
    error: null,
  };

  const fail = makeFail(result);

  const pushError = (line: number, message: string, code?: string): void => {
    const diag = makeDgmoError(line, message, 'error', code);
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  const pushWarning = (line: number, message: string, code?: string): void => {
    result.diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };

  if (!content?.trim()) {
    return fail(0, 'No content provided');
  }

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let contentStarted = false;
  let headerLineSeen = false;
  let activeTagOptionLine = 0;
  let nodeCounter = 0;
  // Node limit (#2454): the first node line past MAX_MINDMAP_NODES, and how
  // many node lines the source holds in all.
  let firstLeftOutLine = 0;
  let nodeLinesSeen = 0;
  // Depth limit (#2455): the indent of the last line dropped as too deep;
  // lines indented at least as far belong under it and are dropped too.
  let tooDeepIndent: number | null = null;
  let tooDeepReported = false;

  // Tag group parsing state
  let currentTagGroup: Writable<TagGroup> | null = null;
  const aliasMap = new Map<string, string>();

  // Indent stack for hierarchy tracking
  const indentStack: { node: Writable<MindmapNode>; indent: number }[] = [];

  // Track which nodes have had a child added (for late-description warnings)
  const nodesWithChildren = new Set<string>();

  // Title-derived root node (if title exists on first line)
  let titleRoot: Writable<MindmapNode> | null = null;

  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard (i < lines.length).
    const line = lines[i]!;
    const lineNumber = i + 1;
    const trimmed = line.trim();

    // Skip empty lines
    if (!trimmed) {
      if (currentTagGroup) {
        currentTagGroup = null;
      }
      continue;
    }

    // Skip comments
    if (trimmed.startsWith('//')) continue;
    // Only the first content line can be the chart declaration (#1942):
    // a later `Family` or `Kanban` is a node or tag value, not a chart type.
    const isHeaderLine = !headerLineSeen;
    headerLineSeen = true;

    // Story-view `highlight` line (#2041): reserved, never a node.
    if (!isHeaderLine && /^highlight(\s|$)/.test(line)) {
      const d = parseEmphasisDirective(line, lineNumber);
      if (d?.kind === 'highlight') result.emphasis = d;
      currentTagGroup = null;
      continue;
    }

    // --- Header phase ---

    if (!contentStarted) {
      // Extract chart type + title from first line
      const firstLine = isHeaderLine ? parseFirstLine(trimmed) : null;
      if (firstLine) {
        if (firstLine.chartType !== 'mindmap') {
          let msg = `Expected chart type "mindmap", got "${firstLine.chartType}"`;
          const hint = suggest(firstLine.chartType, ['mindmap']);
          if (hint) msg += `. ${hint}`;
          return fail(lineNumber, msg);
        }
        if (firstLine.title) {
          // Title IS the root
          const label = firstLine.title;
          result.title = label;
          result.titleLineNumber = lineNumber;

          nodeCounter++;
          const titleMetadata: Record<string, string> = {};
          titleRoot = {
            id: `node-${nodeCounter}`,
            label,
            metadata: titleMetadata,
            children: [],
            parentId: null,
            lineNumber,
          };
          markTitleRoot(titleRoot);
          result.roots.push(titleRoot);
          // Push title root onto indent stack at indent -1 so all indent-0 lines become children
          indentStack.push({ node: titleRoot, indent: -1 });
        }
        continue;
      }
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (parseChartFrameLine(result, line, lineNumber, result.diagnostics)) {
      currentTagGroup = null;
      continue;
    }

    // Tag group heading
    const tagBlockMatch = matchTagBlockHeading(trimmed);
    if (tagBlockMatch) {
      if (contentStarted) {
        pushError(
          lineNumber,
          TAG_DECLARED_AFTER_CONTENT_MESSAGE,
          'E_TAG_DECLARED_AFTER_CONTENT'
        );
        continue;
      }
      currentTagGroup = openTagGroup(
        tagBlockMatch,
        lineNumber,
        aliasMap,
        result.tagGroups
      );
      continue;
    }

    // Tag group entries (indented Value color under tag heading).
    // 🔴 Runs BEFORE the option block below, and the order is load-bearing: a
    // non-indented line ends the tag block, and the option block is gated on
    // `!currentTagGroup`. Checked the other way round, the first directive after a
    // tag block closes the group and is then lost — silently on a single-group
    // source, and as a misleading "tag groups must appear before content" error on
    // the next tag block when there is one (#301).
    if (currentTagGroup && !contentStarted) {
      const indent = measureIndent(line);
      if (indent > 0) {
        addTagEntryLine(
          currentTagGroup,
          trimmed,
          palette,
          result.diagnostics,
          lineNumber,
          'mindmap'
        );
        continue;
      }
      currentTagGroup = null;
    }

    // Options: key-value (e.g., `active-tag Priority`)
    if (!contentStarted && !currentTagGroup && measureIndent(line) === 0) {
      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch) {
        // Capture groups [1] and [2] are guaranteed by OPTION_NOCOLON_RE shape.
        const key = optMatch[1]!.trim().toLowerCase();
        if (KNOWN_OPTIONS.has(key)) {
          options[key] = optMatch[2]!.trim();
          if (key === 'active-tag') activeTagOptionLine = lineNumber;
          continue;
        }
      }
      const lower = trimmed;
      if (lower === 'no-descriptions') {
        pushWarning(
          lineNumber,
          '"no-descriptions" has been removed — delete description lines from your source instead.'
        );
        continue;
      }
      // Bare flag: colour nodes by depth instead of by tag (off by default).
      // View-state directive written by the app's Color-by-depth toggle.
      if (lower === 'color-by-depth') {
        options['color-by-depth'] = 'on';
        continue;
      }
      // Bare flag: radial layout — the root at the centre, branches around
      // it by leaf count (#1843). Bare as treemap's `radial` is.
      if (lower === 'radial') {
        options['radial'] = 'on';
        continue;
      }
      if (tryParseSharedOption(trimmed, options)) {
        continue;
      }
    }

    // --- Content phase ---
    contentStarted = true;
    currentTagGroup = null;

    const indent = measureIndent(line);

    if (tooDeepIndent !== null) {
      if (indent >= tooDeepIndent) continue;
      tooDeepIndent = null;
    }

    // Past the node limit nothing more is drawn: count node lines for the
    // message, and drop descriptions too so none lands on a kept node.
    if (firstLeftOutLine > 0) {
      if (!(indent > 0 && isDescriptionLine(trimmed))) nodeLinesSeen++;
      continue;
    }

    // Check for indented `description: text` metadata
    if (indent > 0) {
      const descResult = tryStripDescriptionKeyword(trimmed);
      if (descResult.isKeyword && !descResult.needsColon) {
        // Find parent node from indent stack
        const parent = findMetadataParent(indent, indentStack);
        if (parent) {
          const descValue = descResult.text.trim();
          if (!descValue) {
            // Empty description: silently skip
            continue;
          }
          // Check if parent already has children at this indent level
          if (nodesWithChildren.has(parent.id)) {
            pushWarning(
              lineNumber,
              `description after child nodes under "${parent.label}" — should precede children`
            );
            continue;
          }
          // The parser builds every description array itself, so it can
          // append in place; copying per line made this quadratic (#2273).
          if (parent.description)
            (parent.description as string[]).push(descValue);
          else parent.description = [descValue];
          continue;
        }
      }
    }

    // It's a node line — possibly with same-line metadata
    if (depthAt(indent, indentStack) > MAX_MINDMAP_DEPTH) {
      tooDeepIndent = indent;
      if (!tooDeepReported) {
        tooDeepReported = true;
        result.diagnostics.push(emit(MINDMAP_DX.TOO_DEEP, lineNumber));
      }
      continue;
    }
    nodeLinesSeen++;
    if (nodeCounter >= MAX_MINDMAP_NODES) {
      firstLeftOutLine = lineNumber;
      continue;
    }
    const node = parseNodeLine(
      trimmed,
      lineNumber,
      palette,
      ++nodeCounter,
      aliasMap,
      result.diagnostics
    );
    attachNode(node, indent, indentStack, result, nodesWithChildren);
  }

  if (firstLeftOutLine > 0) {
    const count = nodeLinesSeen + (titleRoot ? 1 : 0);
    result.diagnostics.push(
      emit(MINDMAP_DX.TOO_MANY_NODES, firstLeftOutLine, { count })
    );
  }

  // If no title and roots exist, infer title from first root
  if (result.title === null && result.roots.length > 0) {
    // In-bounds: roots.length > 0 from the condition above.
    result.title = result.roots[0]!.label;
    result.titleLineNumber = result.roots[0]!.lineNumber;
  }

  // Validate tag group values
  // Assign palette colors to bare (colorless) tag values.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  if (result.tagGroups.length > 0) {
    const allNodes: MindmapNode[] = [];
    const collectAll = (nodes: readonly MindmapNode[]) => {
      for (const node of nodes) {
        allNodes.push(node);
        collectAll(node.children);
      }
    };
    collectAll(result.roots);
    validateTagValues(allNodes, result.tagGroups, pushWarning, suggest);
    validateTagGroupNames(result.tagGroups, pushWarning);

    // Cascade explicit tag values down the tree so sub-nodes inherit a tagged
    // ancestor's value (overridable per-node). Runs after validation (so we
    // don't double-warn on inherited values) and before the layout's
    // global-default injection (so an inherited value wins over the default).
    cascadeTagMetadata(result.roots, result.tagGroups);
  }

  // `side` places a branch of the root; anywhere else it does nothing.
  const warnSide = (nodes: readonly MindmapNode[], depth: number): void => {
    for (const n of nodes) {
      if (n.side !== undefined && depth !== 1)
        pushWarning(
          n.lineNumber,
          'side only places a branch of the root; it does nothing here'
        );
      warnSide(n.children, depth + 1);
    }
  };
  warnSide(result.roots, 0);

  // Check for empty mindmap
  if (result.roots.length === 0 && !result.error) {
    const diag = makeDgmoError(1, 'No nodes found in mindmap');
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
  } else if (
    titleRoot?.children.length === 0 &&
    result.roots.length === 1 &&
    !result.error
  ) {
    // Title-only mindmap with no children is valid (single node)
    // No error needed
  }

  // `active-tag <group>` must name a declared tag group — warn (never error)
  // when it doesn't, or the diagram silently renders in flat neutral colours
  // and reads as "tags aren't working" rather than "you spelled it wrong".
  // Deliberately OUTSIDE any `tagGroups.length` guard: naming a group when
  // none are declared is exactly the case worth reporting.
  const activeTagWarning = activeTagNoMatchMessage(
    options['active-tag'],
    result.tagGroups
  );
  if (activeTagWarning) {
    pushWarning(
      activeTagOptionLine || 1,
      activeTagWarning,
      'W_ACTIVE_TAG_NO_MATCH'
    );
  }

  if (result.emphasis) {
    for (const msg of highlightPathWarnings(
      resolveMindmapHighlight(result).paths
    ))
      pushWarning(result.emphasis.lineNumber, msg);
  }

  return result;
}

// ============================================================
// Internal helpers
// ============================================================

function parseNodeLine(
  trimmed: string,
  lineNumber: number,
  _palette: PaletteColors | undefined,
  counter: number,
  aliasMap: Map<string, string>,
  diagnostics: ReturnType<typeof makeDgmoError>[]
): Writable<MindmapNode> {
  // Canonical bare `collapsed` trailing flag (§1.8, decision #48) — peeled
  // from the end of the node line before the metadata split, so
  // `Research collapsed` and `Research blue collapsed` fold the subtree.
  // Case-sensitive lowercase (`Research Collapsed` stays a plain label), and
  // never empties the label: a lone `collapsed` line remains a node name,
  // mirroring the trailing-color never-empty rule.
  let bareCollapsed = false;
  let nodeText = trimmed;
  {
    const barePeel = peelTrailingCollapsedFlag(nodeText);
    if (barePeel.collapsed && barePeel.rest) {
      bareCollapsed = true;
      nodeText = barePeel.rest;
    }
  }

  // §1.4 unified metadata grammar — build registry with active tag aliases.
  const registry = withTagAliases(MINDMAP_REGISTRY, new Set(aliasMap.keys()));
  const split = splitNameAndMeta(
    nodeText,
    registry,
    aliasMap,
    undefined,
    diagnostics,
    lineNumber,
    // No name reference exists here, so `as` is part of the name (§2A.7).
    { peelAlias: false }
  );
  warnUnknownMetaKeys(
    split.meta,
    registry,
    (msg, code) =>
      diagnostics.push(makeDgmoError(lineNumber, msg, 'warning', code)),
    split.name
  );
  const label = split.name;
  const metadata: Record<string, string> = { ...split.meta };
  if (split.color !== undefined) metadata['color'] = split.color;

  let description: string[] | undefined;
  if ('description' in metadata) {
    const descVal = metadata['description'].trim();
    if (descVal) description = [descVal];
    delete metadata['description'];
  }

  // The bare trailing flag peeled above; the removed `collapsed: true`
  // metadata (#3430) warns and is dropped.
  const collapsed: boolean | undefined = bareCollapsed ? true : undefined;
  if ('collapsed' in metadata) {
    diagnostics.push(
      removedCollapsedWarning(metadata['collapsed'], lineNumber)
    );
    delete metadata['collapsed'];
  }

  // `side: left|right` pins a branch of the root to one side (#2628).
  let side: 'left' | 'right' | undefined;
  if ('side' in metadata) {
    const v = metadata['side'].trim().toLowerCase();
    if (v === 'left' || v === 'right') side = v;
    else
      diagnostics.push(
        makeDgmoError(
          lineNumber,
          `side is left or right, not "${metadata['side'].trim()}"`,
          'warning'
        )
      );
    delete metadata['side'];
  }

  return {
    id: `node-${counter}`,
    label,
    ...(description !== undefined && { description }),
    metadata,
    children: [],
    parentId: null,
    lineNumber,
    ...(collapsed !== undefined && { collapsed }),
    ...(side !== undefined && { side }),
  };
}

function attachNode(
  node: Writable<MindmapNode>,
  indent: number,
  indentStack: { node: Writable<MindmapNode>; indent: number }[],
  result: Writable<ParsedMindmap>,
  nodesWithChildren: Set<string>
): void {
  // Pop stack entries with indent >= current indent
  while (indentStack.length > 0) {
    // In-bounds: indentStack.length > 0 from loop guard.
    const top = indentStack[indentStack.length - 1]!;
    if (top.indent < indent) break;
    indentStack.pop();
  }

  if (indentStack.length > 0) {
    // In-bounds: indentStack.length > 0 from condition above.
    const parent = indentStack[indentStack.length - 1]!.node;
    node.parentId = parent.id;
    parent.children.push(node);
    nodesWithChildren.add(parent.id);
  } else {
    result.roots.push(node);
  }

  indentStack.push({ node, indent });
}

/**
 * The level a node at `indent` takes, the root as level 1: one more than the
 * stack entries it would sit under (attachNode pops the rest).
 */
function depthAt(
  indent: number,
  indentStack: readonly { indent: number }[]
): number {
  let i = indentStack.length;
  while (i > 0 && indentStack[i - 1]!.indent >= indent) i--;
  return i + 1;
}

/** An indented `description: text` line, which is never a node. */
function isDescriptionLine(trimmed: string): boolean {
  const d = tryStripDescriptionKeyword(trimmed);
  return d.isKeyword && !d.needsColon;
}

function findMetadataParent(
  indent: number,
  indentStack: { node: Writable<MindmapNode>; indent: number }[]
): Writable<MindmapNode> | null {
  for (let i = indentStack.length - 1; i >= 0; i--) {
    // In-bounds by loop guard (i in [0, indentStack.length)).
    const entry = indentStack[i]!;
    if (entry.indent < indent) {
      return entry.node;
    }
  }
  if (indentStack.length > 0) {
    // In-bounds: indentStack.length > 0 from condition above.
    return indentStack[indentStack.length - 1]!.node;
  }
  return null;
}
