// ============================================================
// Sitemap Diagram Parser
// ============================================================

import type { PaletteColors } from '../palettes';
import { withPaletteLifted } from '../palettes/directive';
import { AliasRegistry } from '../utils/alias-registry';
import type { DgmoError } from '../diagnostics';
import { TAG_DECLARED_AFTER_CONTENT_MESSAGE } from '../diagnostics';
import {
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import {
  SITEMAP_REGISTRY,
  withTagAliases,
} from '../utils/reserved-key-registry';
import { normalizeName } from '../utils/name-normalize';
import {
  chainedArrows,
  duplicateName,
  flatArrow,
  groupTooDeep,
  isChainedArrowLine,
  MAX_GROUP_DEPTH,
  readEdgeMetadata,
  undeclaredTarget,
} from '../language-rule-diagnostics';
import type { TagGroup } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import {
  isTagBlockHeading,
  matchTagBlockHeading,
  validateTagValues,
  validateTagGroupNames,
  activeTagNoMatchMessage,
  stripDefaultModifier,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  tagAttrKey,
  peelUndrawnTreatments,
} from '../utils/tag-groups';
import {
  measureIndent,
  extractColor,
  splitNameAndMeta,
  parseFirstLine,
  peelQuotedName,
  OPTION_NOCOLON_RE,
  ALL_CHART_TYPES,
  tryParseSharedOption,
  warnUnknownMetaKeys,
  peelTrailingCollapsedFlag,
  peelAsAlias,
  removedDirectionWarning,
  removedCollapsedWarning,
} from '../utils/parsing';
import type { SitemapNode, ParsedSitemap } from './types';
import {
  peelGroupColor,
  RECOGNIZED_COLOR_NAMES,
  resolveColorWithDiagnostic,
} from '../colors';
import { tryStripDescriptionKeyword } from '../utils/description-helpers';

// ============================================================
// Regexes
// ============================================================

// Captures: [1]=name, [2]=trailing content (same-line `key: value` metadata).
const CONTAINER_RE = /^\[([^\]]+)\]\s*(.*)$/;
/** Metadata on content nodes: `key: value` (colon-separated, used in content phase) */
const METADATA_RE = /^([^:]+):\s*(.+)$/;

/**
 * Arrow line: `-label->` or `->` followed by target label.
 * Edges have no color slot (spec §1.7).
 * Captures: [1] label, [2] target
 */
const ARROW_RE = /^-([^>][^>]*?(?<!\s))?\s*->\s*(.+)$/;
const BARE_ARROW_RE = /^->\s*(.+)$/;

// ============================================================
// Helpers
// ============================================================

/**
 * An arrow target with its metadata cut off: a sitemap edge reads none
 * (§1.10.2, #3444), so each `key: value` is warned and dropped and the arrow
 * reaches the page.
 */
function edgeTarget(
  raw: string,
  lineNumber: number,
  diagnostics: DgmoError[]
): string {
  const read = readEdgeMetadata(lineNumber, 'sitemap', raw, {}, () => false);
  diagnostics.push(...read.diagnostics);
  return read.name;
}

function parseArrowLine(
  trimmed: string,
  _palette: PaletteColors | undefined,
  lineNumber: number,
  diagnostics: DgmoError[]
): {
  label?: string;
  target: string;
  targetIsGroup: boolean;
} | null {
  // Bare arrow: -> Target
  const bareMatch = trimmed.match(BARE_ARROW_RE);
  if (bareMatch) {
    // Capture group 1 present by regex shape.
    const rawTarget = edgeTarget(bareMatch[1]!.trim(), lineNumber, diagnostics);
    const groupMatch = rawTarget.match(/^\[(.+)\]$/);
    // §2.2: quotes around the target are delimiters — peel before the
    // caller normalizes, so a quoted reference keys like a bare one.
    return {
      target: peelQuotedName(groupMatch ? groupMatch[1]!.trim() : rawTarget),
      targetIsGroup: !!groupMatch,
    };
  }

  // Labeled arrow: -label-> Target
  const arrowMatch = trimmed.match(ARROW_RE);
  if (arrowMatch) {
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty label is stored as no label
    const label = arrowMatch[1]?.trim() || undefined;
    // Capture group 2 present by regex shape.
    const rawTarget = edgeTarget(
      arrowMatch[2]!.trim(),
      lineNumber,
      diagnostics
    );
    const groupMatch = rawTarget.match(/^\[(.+)\]$/);
    return {
      ...(label !== undefined && { label }),
      target: peelQuotedName(groupMatch ? groupMatch[1]!.trim() : rawTarget),
      targetIsGroup: !!groupMatch,
    };
  }

  return null;
}

// ============================================================
// Inference
// ============================================================

/**
 * Returns true if content looks like a sitemap diagram.
 * Heuristic: has `->` arrows AND `[Group]` containers but does NOT have
 * flowchart shape delimiters ((...), <...>, /.../) adjacent to arrows.
 */
export function looksLikeSitemap(content: string): boolean {
  const lines = content.split('\n');
  let hasArrow = false;
  let hasContainer = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    // Skip header lines
    if (parseFirstLine(trimmed)) continue;
    if (isTagBlockHeading(trimmed)) continue;

    if (/^-.*->\s*.+/.test(trimmed) || /^->\s*.+/.test(trimmed)) {
      hasArrow = true;
    }
    if (CONTAINER_RE.test(trimmed)) {
      hasContainer = true;
    }
  }

  if (!hasArrow || !hasContainer) return false;

  // Exclude flowchart: flowchart arrows connect shaped nodes like (X) -> [Y]
  // Sitemap arrows are indented under a parent node, target is plain text
  const hasFlowchartShapes =
    /[\])][ \t]*-.*->/.test(content) || /->[ \t]*[[(</]/.test(content);

  return !hasFlowchartShapes;
}

// ============================================================
// Parser
// ============================================================

export function parseSitemap(
  content: string,
  palette?: PaletteColors
): ParsedSitemap {
  return withPaletteLifted(content, (lifted) =>
    parseSitemapRaw(lifted, palette)
  );
}

function parseSitemapRaw(
  content: string,
  palette?: PaletteColors
): ParsedSitemap {
  const options: Record<string, string> = {};
  let activeTagLine = 0;
  const result: Writable<ParsedSitemap> = {
    title: null,
    titleLineNumber: null,
    // A sitemap is a top-down page tree (#1861); direction-lr turns it.
    direction: 'TB',
    roots: [],
    edges: [],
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
  let nodeCounter = 0;
  let containerCounter = 0;
  let firstLineParsed = false;

  // Tag group parsing state
  let currentTagGroup: Writable<TagGroup> | null = null;

  // metaAliasMap: tag-group metadata-key aliases (per A1 convention).
  const metaAliasMap = new Map<string, string>();
  // nameAliasMap: TD-18 entity-name aliases (`a` → `node-7`). Per C8.
  const nameAliasMap = new AliasRegistry();

  // Indent stack for hierarchy tracking
  const indentStack: { node: Writable<SitemapNode>; indent: number }[] = [];

  // Map label (lowercased) -> node for arrow target resolution
  const labelToNode = new Map<string, Writable<SitemapNode>>();
  // Pages are curated: a name is declared once, because arrows find a page by
  // name (§26.2, decision #80). The first declaration keeps the name.
  const registerPage = (node: Writable<SitemapNode>): void => {
    const key = normalizeName(node.label);
    const first = labelToNode.get(key);
    if (first) {
      const diag = duplicateName(
        node.lineNumber,
        node.label,
        'page',
        first.lineNumber
      );
      result.diagnostics.push(diag);
      result.error ??= formatDgmoError(diag);
      return;
    }
    labelToNode.set(key, node);
  };

  // Map label (lowercased) -> container for group-targeted arrow resolution
  const labelToContainer = new Map<string, Writable<SitemapNode>>();

  // Deferred arrows: { sourceNode, arrow info, lineNumber }
  const deferredArrows: {
    sourceNode: Writable<SitemapNode>;
    targetLabel: string;
    targetIsGroup: boolean;
    label?: string;
    lineNumber: number;
  }[] = [];

  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const line = lines[i]!;
    const lineNumber = i + 1;
    nameAliasMap.at(lineNumber);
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

    // --- Header phase ---

    // First line: try parseFirstLine for `sitemap [Title]`
    if (!firstLineParsed && !contentStarted) {
      const firstLineResult = parseFirstLine(trimmed);
      if (firstLineResult) {
        firstLineParsed = true;
        if (firstLineResult.chartType !== 'sitemap') {
          const allTypes = Array.from(ALL_CHART_TYPES);
          let msg = `Expected chart type "sitemap", got "${firstLineResult.chartType}"`;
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
      const newTagGroup: Writable<TagGroup> = {
        name: tagBlockMatch.name,
        ...(tagBlockMatch.alias !== undefined && {
          alias: tagBlockMatch.alias,
        }),
        entries: [],
        lineNumber,
      };
      currentTagGroup = newTagGroup;
      if (tagBlockMatch.alias) {
        metaAliasMap.set(
          normalizeName(tagBlockMatch.alias),
          tagAttrKey(tagBlockMatch.name)
        );
      }
      metaAliasMap.set(
        normalizeName(tagBlockMatch.name),
        tagAttrKey(tagBlockMatch.name)
      );
      result.tagGroups.push(newTagGroup);
      continue;
    }

    // Tag group entries (indented `Value color` under tag heading; §1.5)
    // First entry is the default unless another is marked `default`.
    // 🔴 Runs BEFORE the option block below, and the order is load-bearing: a
    // non-indented line ends the tag block, and the option block is gated on
    // `!currentTagGroup`. Checked the other way round, the first directive after a
    // tag block closes the group and is then lost — silently on a single-group
    // source, and as a misleading "tag groups must appear before content" error on
    // the next tag block when there is one (#301).
    if (currentTagGroup && !contentStarted) {
      const indent = measureIndent(line);
      if (indent > 0) {
        const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
        const { label: colorless, color } = extractColor(
          cleanEntry,
          palette,
          result.diagnostics,
          lineNumber
        );
        const label = peelUndrawnTreatments(
          colorless,
          'sitemap',
          result.diagnostics,
          lineNumber
        );
        // Bare value (no explicit color) → keep it; finalized below.
        currentTagGroup.entries.push({
          value: label,
          color: color ?? AUTO_TAG_COLOR_SENTINEL,
          lineNumber,
        });
        if (isDefault) {
          currentTagGroup.defaultValue = label;
        } else if (currentTagGroup.entries.length === 1) {
          currentTagGroup.defaultValue = label;
        }
        continue;
      }
      // Non-indented line after tag group — fall through to content
      currentTagGroup = null;
    }

    // Generic header options (space-separated, before content/tag groups)
    // Skip lines with `|` (pipe metadata), `->` (arrows), or `:` (page
    // with same-line metadata per §1.4) — those are content, not options.
    if (
      !contentStarted &&
      !currentTagGroup &&
      measureIndent(line) === 0 &&
      !trimmed.includes('|') &&
      !trimmed.includes('->') &&
      !trimmed.includes(':') &&
      // `Home collapsed` is a page carrying the bare fold flag, not an option;
      // so is `Logout global` (#2564).
      !/[ \t](?:collapsed|global)$/.test(trimmed)
    ) {
      // Bare booleans: direction-lr / direction-tb (§1.9, last one wins;
      // direction-tb restates the TB default)
      const dirBool = trimmed.match(/^direction-(lr|tb)$/);
      if (dirBool) {
        result.direction = dirBool[1]!.toUpperCase() as 'LR' | 'TB';
        continue;
      }
      const removedDir = removedDirectionWarning(trimmed, lineNumber);
      if (removedDir) {
        result.diagnostics.push(removedDir);
        continue;
      }

      if (tryParseSharedOption(trimmed, options)) {
        continue;
      }

      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      // `Home blue` is a page with a trailing colour (§1.5), not an option.
      const lastToken = trimmed.split(/\s+/).pop() ?? '';
      const endsInColor = (
        RECOGNIZED_COLOR_NAMES as readonly string[]
      ).includes(lastToken);
      if (optMatch && !endsInColor) {
        // Capture groups 1 and 2 present by regex shape.
        const key = optMatch[1]!.trim().toLowerCase();
        options[key] = optMatch[2]!.trim();
        if (key === 'active-tag') activeTagLine = lineNumber;
        continue;
      }
    }

    // --- Content phase ---
    contentStarted = true;
    currentTagGroup = null;

    const indent = measureIndent(line);

    // Check for arrow syntax (must check before metadata — arrows contain `:` in labels
    // but also start with `-`)
    const arrowInfo = parseArrowLine(
      trimmed,
      palette,
      lineNumber,
      result.diagnostics
    );
    if (arrowInfo && isChainedArrowLine(trimmed)) {
      // One arrow per line (§1.7): `-> A -> B` would look for a page "A -> B".
      result.diagnostics.push(chainedArrows(lineNumber, trimmed, 'sitemap'));
      continue;
    }
    if (arrowInfo) {
      // Find the source node: the most recent node on the indent stack
      // at a shallower indent (same pattern as metadata attachment)
      const source = findParentNode(indent, indentStack);
      if (!source) {
        pushError(
          lineNumber,
          "Arrow '-> target' must be indented under its source page — no page precedes it."
        );
      } else {
        deferredArrows.push({
          sourceNode: source,
          targetLabel: arrowInfo.target,
          targetIsGroup: arrowInfo.targetIsGroup,
          ...(arrowInfo.label !== undefined && { label: arrowInfo.label }),
          lineNumber,
        });
      }
      continue;
    }

    // A flat `Shop -> Cart` (§1.7): sitemap arrows are indented under their
    // source page, so this would otherwise be a page named "Shop -> Cart".
    const flat = flatArrow(lineNumber, trimmed, 'page', 'sitemap');
    if (flat) {
      result.diagnostics.push(flat);
      continue;
    }

    // Check for container syntax: [Group Name]
    const containerMatch = trimmed.match(CONTAINER_RE);

    // Check for metadata syntax: `key: value` (the indented form
    // that attaches to the parent node, not a node line with same-line
    // metadata). Require the key region to be a single identifier so
    // `Checkout access: Public` parses as a node, not metadata for the
    // container.
    const metadataMatch = (() => {
      if (trimmed.includes('|')) return null;
      const m = trimmed.match(METADATA_RE);
      if (!m) return null;
      const keyRegion = m[1]!.trim();
      if (/\s/.test(keyRegion)) return null;
      return m;
    })();

    if (containerMatch) {
      // TD-18: peel optional `as <alias>` from container label.
      // Capture group 1 present by regex shape. The colour word goes after
      // the bracket (`[Admin] red`, §1.8, #3470); inside it, it is name text.
      const rawLabel = containerMatch[1]!.trim();
      const asPeel = peelAsAlias(rawLabel);
      const label = peelQuotedName(asPeel.head);

      // Parse the tail after `]`: an optional trailing bare `collapsed` flag
      // (§1.8, decision #48: `[Shop] collapsed`, `[Shop] owner: Ann collapsed`),
      // then optional same-line metadata per §1.4.
      // A trailing bare `global` flag (#2564) peels first, from either side
      // of `collapsed`.
      const globalPeel = peelTrailingGlobalFlag(
        (containerMatch[2] ?? '').trim(),
        true
      );
      const barePeel = peelTrailingCollapsedFlag(globalPeel.rest);
      // A trailing bare `steps` flag (#1861), in either order with collapsed.
      let tail = barePeel.rest.trim();
      let steps = false;
      const stepsPeel = tail.match(/^(.*?)(?:^|\s)steps$/i);
      if (stepsPeel) {
        steps = true;
        tail = stepsPeel[1]!.trim();
      }
      let collapsedFlag = barePeel.collapsed;
      if (steps && !collapsedFlag && /(?:^|\s)collapsed$/i.test(tail)) {
        collapsedFlag = true;
        tail = tail.replace(/(?:^|\s)collapsed$/i, '').trim();
      }
      // A colour word opens the tail (§1.8, #3470): `[Shop] blue collapsed`.
      const colorPeel = peelGroupColor(
        tail,
        lineNumber,
        result.diagnostics,
        palette
      );
      tail = colorPeel.rest;
      const containerMetadata: Record<string, string> = {};
      if (tail.length > 0) {
        Object.assign(
          containerMetadata,
          parseSitemapMetaTail(tail, metaAliasMap)
        );
      }
      // Lifted before attachNode so the marker never cascades to members.
      const containerCollapsed = liftCollapsed(
        containerMetadata,
        collapsedFlag,
        result.diagnostics,
        lineNumber
      );

      // §1.8 (#3468): containers nest at most MAX_GROUP_DEPTH deep. A deeper
      // one is not opened; what is indented under it joins the container
      // above.
      const outer = indentStack
        .filter((e) => e.indent < indent && e.node.isContainer)
        .map((e) => e.node);
      if (outer.length >= MAX_GROUP_DEPTH) {
        result.diagnostics.push(
          groupTooDeep(
            lineNumber,
            label,
            outer.length + 1,
            outer[outer.length - 1]!.label
          )
        );
        continue;
      }

      containerCounter++;
      const containerId = `container-${containerCounter}`;
      if (asPeel.alias !== undefined)
        nameAliasMap.declare(asPeel.alias, containerId, lineNumber);
      nameAliasMap.noteCanonical(containerId, lineNumber);
      const node: Writable<SitemapNode> = {
        id: containerId,
        label,
        metadata: containerMetadata,
        children: [],
        parentId: null,
        isContainer: true,
        lineNumber,
        ...(colorPeel.color !== undefined && { color: colorPeel.color }),
        ...(containerCollapsed !== undefined && {
          collapsed: containerCollapsed,
        }),
        ...(steps && { steps: true }),
        ...(globalPeel.global && { global: true }),
      };

      attachNode(node, indent, indentStack, result);
      // Register in labelToContainer for group-targeted arrows (-> [Group])
      const key = normalizeName(label);
      labelToContainer.set(key, node);
    } else if (metadataMatch && indentStack.length > 0) {
      // Metadata line — attach to parent
      // Capture groups 1 and 2 present by regex shape.
      const rawKey = metadataMatch[1]!.trim().toLowerCase();
      const key = metaAliasMap.get(rawKey) ?? rawKey;
      const value = metadataMatch[2]!.trim();

      const parent = findParentNode(indent, indentStack);
      if (!parent) {
        pushError(
          lineNumber,
          "Metadata 'key: value' must be indented under a page — no page precedes it."
        );
      } else if (key === 'collapsed') {
        // The removed indented `collapsed: true` (#3430): warn, never a
        // metadata row, folds nothing.
        result.diagnostics.push(
          removedCollapsedWarning(value, lineNumber, true)
        );
      } else if (key === 'description') {
        // Repeated indented `description:` lines accumulate, like the bare
        // keyword form below — never a last-wins metadata entry.
        parent.description = [...(parent.description ?? []), value];
      } else {
        parent.metadata = { ...parent.metadata, [key]: value };
      }
    } else if (metadataMatch && indentStack.length === 0) {
      // Could be a node label containing ':'
      if (indent === 0) {
        const node = parseNodeLabel(
          trimmed,
          lineNumber,
          palette,
          ++nodeCounter,
          metaAliasMap,
          pushWarning,
          result.diagnostics,
          nameAliasMap
        );
        attachNode(node, indent, indentStack, result);
        registerPage(node);
      } else {
        pushError(
          lineNumber,
          "Metadata 'key: value' must be indented under a page — no page precedes it."
        );
      }
    } else {
      // Check if this is a description line for a parent node
      const descResult = tryStripDescriptionKeyword(trimmed);
      if (
        descResult.isKeyword &&
        !descResult.needsColon &&
        indentStack.length > 0
      ) {
        const parent = findParentNode(indent, indentStack);
        if (parent) {
          parent.description = [
            ...(parent.description ?? []),
            descResult.text.trim(),
          ];
          continue;
        }
      }

      // §12: reject sub-pages nested under a page inside a container.
      const enclosingContainer = nestedPageInsideContainer(indent, indentStack);
      if (enclosingContainer) {
        pushError(
          lineNumber,
          `Pages inside container '[${enclosingContainer}]' cannot have indented sub-pages. Containers hold a flat list of pages.`
        );
        continue;
      }

      // Node label — possibly with pipe-delimited metadata
      const node = parseNodeLabel(
        trimmed,
        lineNumber,
        palette,
        ++nodeCounter,
        metaAliasMap,
        pushWarning,
        result.diagnostics,
        nameAliasMap
      );
      attachNode(node, indent, indentStack, result);
      registerPage(node);
    }
  }

  // --- Post-parse: resolve arrow targets ---
  for (const arrow of deferredArrows) {
    // TD-18: resolve alias literal first; if hit, use the bound id directly.
    const aliasHit = nameAliasMap.resolve(arrow.targetLabel.trim());
    if (aliasHit !== undefined) {
      result.edges.push({
        sourceId: arrow.sourceNode.id,
        targetId: aliasHit,
        ...(arrow.label !== undefined && { label: arrow.label }),
        lineNumber: arrow.lineNumber,
      });
      continue;
    }
    const targetKey = normalizeName(arrow.targetLabel);

    if (arrow.targetIsGroup) {
      // Group target: look up in labelToContainer
      const targetContainer = labelToContainer.get(targetKey);
      if (!targetContainer) {
        const allLabels = Array.from(labelToContainer.keys());
        let msg = `Group '[${arrow.targetLabel}]' not found`;
        const hint = suggest(targetKey, allLabels);
        if (hint) msg += `. ${hint}`;
        pushError(arrow.lineNumber, msg);
        continue;
      }
      result.edges.push({
        sourceId: arrow.sourceNode.id,
        targetId: targetContainer.id,
        ...(arrow.label !== undefined && { label: arrow.label }),
        lineNumber: arrow.lineNumber,
      });
    } else {
      // Node target: look up in labelToNode (existing behavior)
      const targetNode = labelToNode.get(targetKey);
      if (!targetNode) {
        // A sitemap's pages are curated: an arrow never creates one (§1.7).
        const diag = undeclaredTarget(
          arrow.lineNumber,
          arrow.targetLabel,
          'page',
          { candidates: Array.from(labelToNode.values(), (n) => n.label) }
        );
        result.diagnostics.push(diag);
        result.error ??= formatDgmoError(diag);
        continue;
      }
      result.edges.push({
        sourceId: arrow.sourceNode.id,
        targetId: targetNode.id,
        ...(arrow.label !== undefined && { label: arrow.label }),
        lineNumber: arrow.lineNumber,
      });
    }
  }

  // Validate tag group values on all nodes
  // Assign palette colors to bare (colorless) tag values.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  if (result.tagGroups.length > 0) {
    const allNodes: SitemapNode[] = [];
    const collectAll = (nodes: readonly SitemapNode[]) => {
      for (const node of nodes) {
        allNodes.push(node);
        collectAll(node.children);
      }
    };
    collectAll(result.roots);
    validateTagValues(allNodes, result.tagGroups, pushWarning, suggest);
    validateTagGroupNames(result.tagGroups, pushWarning, pushError);
  }

  const activeTagWarning = activeTagNoMatchMessage(
    options['active-tag'],
    result.tagGroups
  );
  if (activeTagWarning) {
    pushWarning(activeTagLine || 1, activeTagWarning, 'W_ACTIVE_TAG_NO_MATCH');
  }

  if (
    result.roots.length === 0 &&
    result.tagGroups.length === 0 &&
    !result.error
  ) {
    const diag = makeDgmoError(1, 'No pages found in sitemap');
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
  }

  // Alias namespace rules (§2A.2) — decidable only once the whole
  // source has been read.
  result.diagnostics.push(...nameAliasMap.finish());

  return result;
}

// ============================================================
// Internal helpers
// ============================================================

function parseNodeLabel(
  trimmed: string,
  lineNumber: number,
  _palette: PaletteColors | undefined,
  counter: number,
  metaAliasMap: Map<string, string> = new Map(),
  warnFn?: (line: number, msg: string, code?: string) => void,
  _diagnostics?: DgmoError[],
  nameAliasMap?: AliasRegistry
): Writable<SitemapNode> {
  // §1.4 unified metadata grammar — same-line cut.
  const registry = withTagAliases(
    SITEMAP_REGISTRY,
    new Set(metaAliasMap.keys())
  );
  const id = `node-${counter}`;
  // Canonical bare `collapsed` trailing flag (§1.8, decision #48) — peeled
  // before the metadata split. Lowercase only, and never empties the name:
  // a page called `collapsed` stays a page.
  // The bare `global` flag (#2564) peels first, from either side of it.
  const globalPeel = peelTrailingGlobalFlag(trimmed, false);
  trimmed = globalPeel.rest;
  const barePeel = peelTrailingCollapsedFlag(trimmed);
  const bareCollapsed = barePeel.collapsed && barePeel.rest.trim() !== '';
  const split = splitNameAndMeta(
    bareCollapsed ? barePeel.rest : trimmed,
    registry,
    metaAliasMap,
    undefined,
    _diagnostics,
    lineNumber
  );
  if (warnFn) {
    warnUnknownMetaKeys(
      split.meta,
      registry,
      (msg, code) => warnFn(lineNumber, msg, code),
      split.name
    );
  }
  // §2.2: quotes delimit a page name that holds a reserved character —
  // peel before the caller normalizes it into a lookup key.
  const label = peelQuotedName(split.name);
  if (split.alias)
    nameAliasMap?.declare(normalizeName(split.alias), id, lineNumber);
  nameAliasMap?.noteCanonical(id, lineNumber);
  const metadata: Record<string, string> = { ...split.meta };
  // A trailing colour tints the card (node.color, hex) — never a chip.
  const color =
    split.color !== undefined && _diagnostics
      ? resolveColorWithDiagnostic(
          split.color,
          lineNumber,
          _diagnostics,
          _palette
        )
      : undefined;

  // Extract description from pipe metadata into dedicated field
  let description: string[] | undefined;
  if ('description' in metadata) {
    const descVal = metadata['description'].trim();
    if (descVal) {
      description = [descVal];
    }
    delete metadata['description'];
  }
  const collapsed = liftCollapsed(
    metadata,
    bareCollapsed,
    _diagnostics,
    lineNumber
  );

  return {
    id,
    label,
    metadata,
    ...(color !== undefined && { color }),
    ...(collapsed !== undefined && { collapsed }),
    ...(description !== undefined && { description }),
    ...(globalPeel.global && { global: true }),
    children: [],
    parentId: null,
    isContainer: false,
    lineNumber,
  };
}

/**
 * Peel a trailing bare `global` flag (#2564), which may stand before or after
 * `collapsed`. Lowercase only. On a page line it never empties the name (a
 * page called `global` stays a page) and never eats a metadata value
 * (`scope: global`); a `[Group]` tail may be the flag alone.
 *
 * The `(?<![ \t])` lets the separator run be entered only at its start: without
 * it the lazy `(.*?)` retried `[ \t]+` from every position inside a long space
 * run, O(n²) in the run (#2617). The lazy group already took the run's start
 * whenever any match existed, so what matches is unchanged.
 */
function peelTrailingGlobalFlag(
  text: string,
  mayBeAlone: boolean
): { rest: string; global: boolean } {
  const m = text.match(
    /^(.*?)(?:^|(?<![ \t])[ \t]+)global((?:[ \t]+collapsed)?)$/
  );
  if (!m) return { rest: text, global: false };
  const before = m[1]!;
  if (before === '' ? !mayBeAlone : before.endsWith(':'))
    return { rest: text, global: false };
  return { rest: `${before}${m[2]!}`.trim(), global: true };
}

/**
 * Take the `collapsed` key out of `metadata` (so it is not drawn as a row)
 * and read the bare trailing flag. The key is the removed `collapsed: true`
 * (#3430): it warns and folds nothing. `undefined` = no flag.
 */
function liftCollapsed(
  metadata: Record<string, string>,
  bare: boolean,
  diagnostics: DgmoError[] | undefined,
  lineNumber: number
): boolean | undefined {
  const raw = metadata['collapsed'];
  if (raw !== undefined) {
    diagnostics?.push(removedCollapsedWarning(raw, lineNumber));
    delete metadata['collapsed'];
  }
  return bare ? true : undefined;
}

/**
 * Parse a pure-metadata tail (`key: value, k2: v2`) following a
 * `[Container]` heading via the §1.4 grammar. Leads with the
 * always-reserved `color:` sentinel so the entire tail lands in the
 * metadata region regardless of whether the first key is reserved.
 */
function parseSitemapMetaTail(
  tail: string,
  metaAliasMap: Map<string, string>
): Record<string, string> {
  const trimmed = tail.trim();
  if (!trimmed?.includes(':')) return {};
  const registry = withTagAliases(
    SITEMAP_REGISTRY,
    new Set(metaAliasMap.keys())
  );
  const split = splitNameAndMeta(
    `color: __smph, ${trimmed}`,
    registry,
    metaAliasMap
  );
  const meta = split.meta;
  if (meta['color'] === '__smph') delete meta['color'];
  return meta;
}

function attachNode(
  node: Writable<SitemapNode>,
  indent: number,
  indentStack: { node: Writable<SitemapNode>; indent: number }[],
  result: Writable<ParsedSitemap>
): void {
  // Pop stack entries with indent >= current indent
  while (indentStack.length > 0) {
    // In-bounds by length check above.
    const top = indentStack[indentStack.length - 1]!;
    if (top.indent < indent) break;
    indentStack.pop();
  }

  if (indentStack.length > 0) {
    // In-bounds by length check above.
    const parent = indentStack[indentStack.length - 1]!.node;
    node.parentId = parent.id;
    // Cascade container metadata to child nodes (child overrides on conflict)
    if (
      parent.isContainer &&
      Object.keys(parent.metadata).length > 0 &&
      !node.isContainer
    ) {
      node.metadata = { ...parent.metadata, ...node.metadata };
    }
    parent.children.push(node);
  } else {
    result.roots.push(node);
  }

  indentStack.push({ node, indent });
}

/**
 * §12: containers hold a flat list of pages — a page inside a `[Container]`
 * may not have indented sub-pages. Returns the enclosing container's label
 * when attaching a page at `indent` would nest it under a page that itself
 * lives inside a container; otherwise null. Non-destructive (mirrors
 * `attachNode`'s pop logic without mutating the stack).
 */
function nestedPageInsideContainer(
  indent: number,
  indentStack: { node: Writable<SitemapNode>; indent: number }[]
): string | null {
  let idx = indentStack.length - 1;
  while (idx >= 0 && indentStack[idx]!.indent >= indent) idx--;
  if (idx < 0) return null;
  // Immediate parent. A container parent → flat member, allowed.
  if (indentStack[idx]!.node.isContainer) return null;
  // Parent is a page; flag only when an ancestor is a container.
  for (let k = idx - 1; k >= 0; k--) {
    if (indentStack[k]!.node.isContainer) return indentStack[k]!.node.label;
  }
  return null;
}

function findParentNode(
  indent: number,
  indentStack: { node: Writable<SitemapNode>; indent: number }[]
): Writable<SitemapNode> | null {
  for (let i = indentStack.length - 1; i >= 0; i--) {
    // In-bounds by loop guard.
    if (indentStack[i]!.indent < indent) {
      return indentStack[i]!.node;
    }
  }
  if (indentStack.length > 0) {
    // In-bounds by length check above.
    return indentStack[indentStack.length - 1]!.node;
  }
  return null;
}
