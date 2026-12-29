import { peelGroupColor } from '../colors';
import { withPaletteLifted } from '../palettes/directive';
import type { DgmoError } from '../diagnostics';
import type { PaletteColors } from '../palettes';
import {
  makeDgmoError,
  formatDgmoError,
  suggest,
  NAME_DIAGNOSTIC_CODES,
  nameMergedMessage,
} from '../diagnostics';
import {
  groupNestingUnsupported,
  readEdgeMetadata,
  unknownMetadataKey,
  unrecognizedLine,
} from '../language-rule-diagnostics';
import { parseInArrowLabel, splitArrows } from '../utils/arrows';
import {
  measureIndent,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  ALL_CHART_TYPES,
  tryParseSharedOption,
  FILL_FAMILY_TOKENS,
  extractColor,
  cutUnionMetadata,
  parseMetadataRegion,
  peelAsAlias,
  peelQuotedName,
  removedDirectionWarning,
  removedCollapsedWarning,
} from '../utils/parsing';
import {
  STATE_REGISTRY,
  withTagAliases,
  type ReservedKeyRegistry,
} from '../utils/reserved-key-registry';
import {
  matchTagBlockHeading,
  tagAttrKey,
  stripDefaultModifier,
  finalizeAutoTagColors,
  validateTagValues,
  validateTagGroupNames,
  activeTagNoMatchMessage,
  AUTO_TAG_COLOR_SENTINEL,
  type TagGroup,
} from '../utils/tag-groups';
import { peelTagTreatments } from '../utils/tag-groups';
import { treatmentRules } from '../utils/tag-treatments';
import { normalizeName, displayName } from '../utils/name-normalize';
import { AliasRegistry } from '../utils/alias-registry';

/** Tag treatments state draws on a state box (#2965): all four. Transition
 *  arrows keep their own styles; a treatment never touches a line. */
const STATE_TREATMENTS = treatmentRules(
  'state',
  ['bold', 'faded', 'struck', 'dashed'],
  {}
);
import type { Writable } from '../utils/brand';
import type { ParsedGraph, GraphNode, GraphGroup, GraphNote } from './types';
import { tryCollectNote, resolveNotes, noteOwner } from './notes';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { parseEmphasisDirective } from '../utils/emphasis';
import { resolveGraphHighlight, graphHighlightWarnings } from './highlight';

// ============================================================
// Constants
// ============================================================

const PSEUDOSTATE_ID = 'pseudostate:[*]';
const PSEUDOSTATE_LABEL = '[*]';
/**
 * `[*]` written as a transition TARGET is the final state — its own node,
 * drawn as a ringed bullseye (UML). Sharing one node with the start made
 * dagre rank it first, so every end transition became a back edge looping
 * around the whole diagram (#1891).
 */
export const FINAL_PSEUDOSTATE_ID = 'pseudostate:[*]:final';

// `[Group]`, `[Group] color`, and an optional trailing collapse marker
// (§1.8 "Collapsing groups"): canonical bare `collapsed` flag
// (`[Fulfillment] collapsed`, decision #48) or the removed `collapsed: <val>`
// (#3430, warns).
// Color (group 2) must be a recognized lowercase palette word; group 3 is
// the literal `collapsed` keyword when present (case-sensitive lowercase);
// group 4 is the removed form's raw value (absent for the bare flag).
const GROUP_BRACKET_RE =
  /^\[([^\]]+)\](?:\s+(?!collapsed(?:\s|:|$))([^\s,:]+))?(?:,?\s+(collapsed)(?::\s*(\S+))?)?\s*$/;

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
  // Edges have no color slot (§1.7); arrow content between `-` and `->`
  // is pure label text.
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
// Node ref parser
// ============================================================

interface NodeRef {
  id: string;
  label: string;
  shape: 'state' | 'pseudostate';
  color?: string;
}

function parseStateNodeRef(text: string): NodeRef | null {
  const t = text.trim();
  if (!t) return null;

  // Pseudostate: [*]
  if (t === '[*]') {
    return {
      id: PSEUDOSTATE_ID,
      label: PSEUDOSTATE_LABEL,
      shape: 'pseudostate',
    };
  }

  // State: bare text. Quotes around the name are delimiters, never label
  // text (§2.2a), so `"Order | Items"` and `Order | Items` are one state.
  const label = peelQuotedName(t);
  if (!label) return null;
  return {
    id: `state:${normalizeName(label)}`,
    label,
    shape: 'state',
  };
}

// ============================================================
// Main parser
// ============================================================

/** A `key:` inside a tag value: a lowercase word, then a colon and a space. */
const INNER_KEY_RE = /\s([a-z][\w-]*):(?=\s|$)/;

export function parseState(
  content: string,
  palette?: PaletteColors
): ParsedGraph {
  return withPaletteLifted(content, (lifted) => parseStateRaw(lifted, palette));
}

function parseStateRaw(content: string, palette?: PaletteColors): ParsedGraph {
  const lines = content.split('\n');
  let activeTagLine = 0;
  const options: Record<string, string> = {};
  const result: Writable<ParsedGraph> = {
    type: 'state',
    direction: 'LR',
    nodes: [],
    edges: [],
    tagGroups: [],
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

  const nodeMap = new Map<string, Writable<GraphNode>>();
  const indentStack: { nodeId: string; indent: number }[] = [];
  const notes: GraphNote[] = [];
  // Source line index → the label of the state an indented line under it
  // belongs to (a note's owner, §1.15).
  const lineOwner = new Map<number, string>();
  let currentGroup: Writable<GraphGroup> | null = null;
  let groupIndent = -1;
  const groups: Writable<GraphGroup>[] = [];
  let contentStarted = false;
  let firstLineParsed = false;

  // ── Tag groups (decision #48) ──────────────────────────────
  // Declaration state mirrors org/boxes-and-lines exactly: a heading opens a
  // group, indented lines are its entries, a blank or non-indented line
  // closes it.
  const tagGroups = result.tagGroups as Writable<TagGroup>[];
  let currentTagGroup: Writable<TagGroup> | null = null;
  // metaAliasMap: tag-group metadata-key aliases (`ph` → `phase`), per A1 —
  // distinct from nameAliasMap (TD-18 entity-name aliases) below.
  const metaAliasMap = new Map<string, string>();
  // Effective §1.4 registry: state has NO static reserved keys, so the cut
  // only ever fires on a declared tag alias / group name. Rebuilt whenever a
  // group is declared.
  let registry: ReservedKeyRegistry = STATE_REGISTRY;
  const refreshRegistry = (): void => {
    registry = withTagAliases(STATE_REGISTRY, new Set(metaAliasMap.keys()));
  };

  /**
   * Peel §1.4.1 same-line tag metadata off a state line. Returns the name
   * region plus the resolved metadata. With no declared tag groups the
   * registry is empty, the cut never fires, and the line is returned
   * untouched — pre-#48 behavior is byte-identical.
   */
  function peelStateMeta(
    text: string,
    lineNumber: number
  ): {
    text: string;
    meta: Record<string, string>;
  } {
    if (metaAliasMap.size === 0) return { text, meta: {} };
    const cut = cutUnionMetadata(text, registry);
    if (cut === -1) return { text, meta: {} };
    const meta = parseMetadataRegion(
      text.substring(cut),
      metaAliasMap,
      result.diagnostics,
      lineNumber
    );
    // State reserves no key of its own: a pair whose key is not a declared
    // tag group warns once, and a `key:` inside a tag value ends the value
    // there instead of being read as part of it (#3487, §1.4.1).
    const known = new Set(metaAliasMap.values());
    const candidates = [...registry.tagAliases];
    for (const [key, value] of Object.entries(meta)) {
      if (!known.has(key)) {
        result.diagnostics.push(
          unknownMetadataKey(lineNumber, key, { candidates })
        );
        delete meta[key];
        continue;
      }
      const inner = INNER_KEY_RE.exec(value);
      if (!inner) continue;
      result.diagnostics.push(
        unknownMetadataKey(lineNumber, inner[1]!, { candidates })
      );
      meta[key] = value.substring(0, inner.index).trim();
    }
    return { text: text.substring(0, cut).trimEnd(), meta };
  }

  // Per-parse alias namespace (TD-18, §2A). Per C8. The registry polices it
  // by label; `nameAliasMap` maps each alias to the node id it first bound.
  const nameAliases = new AliasRegistry();
  const nameAliasMap = new Map<string, string>();
  function declareAlias(
    alias: string,
    node: Writable<GraphNode>,
    line: number
  ): void {
    nameAliases.declare(alias, node.label, line);
    if (!nameAliasMap.has(alias)) nameAliasMap.set(alias, node.id);
  }
  function resolveAlias(token: string, line: number): string | undefined {
    return nameAliases.resolve(token, line) === undefined
      ? undefined
      : nameAliasMap.get(token.trim());
  }
  /**
   * A bare word is a state name, so a declared alias is read FIRST: without
   * that, `i -> Run` after `Idle as i` made a new state called `i`.
   */
  function aliasRef(head: string, line: number): NodeRef | null {
    const id = resolveAlias(head, line);
    const existing = id === undefined ? undefined : nodeMap.get(id);
    if (!existing) return null;
    // Alias resolution only points at nodes this parser created, so the
    // shape is 'state' or 'pseudostate'.
    const shape = existing.shape as 'state' | 'pseudostate';
    return { id: existing.id, label: existing.label, shape };
  }

  function getOrCreateNode(
    ref: NodeRef,
    lineNumber: number,
    meta?: Record<string, string>
  ): Writable<GraphNode> {
    nameAliases.noteCanonical(ref.label, lineNumber);
    const key = ref.id;
    const existing = nodeMap.get(key);
    if (existing) {
      if (meta && Object.keys(meta).length > 0) {
        // A later mention may carry the tag values; merge rather than
        // replace so the first-seen values win only per-key.
        existing.metadata = { ...(existing.metadata ?? {}), ...meta };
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

    const node: Writable<GraphNode> = {
      id: key,
      label: ref.label,
      shape: ref.shape,
      lineNumber,
      ...(ref.color && { color: ref.color }),
      ...(currentGroup && { group: currentGroup.id }),
      ...(meta && Object.keys(meta).length > 0 && { metadata: { ...meta } }),
    };
    nodeMap.set(key, node);
    result.nodes.push(node);

    if (currentGroup && !currentGroup.nodeIds.includes(key)) {
      currentGroup.nodeIds.push(key);
    }

    return node;
  }

  function addEdge(
    sourceId: string,
    targetId: string,
    lineNumber: number,
    label?: string
  ): void {
    result.edges.push({
      source: sourceId,
      target: targetId,
      lineNumber,
      ...(label && { label }),
    });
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

    if (!trimmed) {
      // An empty line ends a tag group block (org/b&l convention).
      currentTagGroup = null;
      continue;
    }
    if (trimmed.startsWith('//')) continue;

    // First line: try parseFirstLine for `state [Title]`
    if (!firstLineParsed && !contentStarted) {
      const firstLineResult = parseFirstLine(trimmed);
      if (firstLineResult) {
        firstLineParsed = true;
        if (firstLineResult.chartType !== 'state') {
          const allTypes = Array.from(ALL_CHART_TYPES);
          let msg = `Expected chart type "state", got "${firstLineResult.chartType}"`;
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
      currentTagGroup = null;
      continue;
    }

    // `highlight A -> B` story view (#2041), lowercase at column 0. A state
    // literally named "highlight" with a transition (`highlight -go-> X`)
    // stays a state: the rest of the line then starts with `-`.
    if (
      indent === 0 &&
      /^highlight(\s|$)/.test(trimmed) &&
      !/^highlight\s+-/.test(trimmed)
    ) {
      const emphasis = parseEmphasisDirective(trimmed, lineNumber);
      if (emphasis?.kind === 'highlight') {
        result.emphasis = emphasis;
        continue;
      }
    }

    // Tag group heading — `tag <Group> as <alias>` (decision #48). Checked
    // BEFORE the option branch so `tag Phase as ph` is not swallowed as the
    // option `tag = "Phase as ph"` by OPTION_NOCOLON_RE.
    if (!contentStarted) {
      const tagBlockMatch = matchTagBlockHeading(trimmed);
      if (tagBlockMatch) {
        currentTagGroup = {
          name: tagBlockMatch.name,
          ...(tagBlockMatch.alias !== undefined && {
            alias: tagBlockMatch.alias,
          }),
          entries: [],
          lineNumber,
        };
        if (tagBlockMatch.alias) {
          metaAliasMap.set(
            normalizeName(tagBlockMatch.alias),
            tagAttrKey(tagBlockMatch.name)
          );
        }
        // §1.4 dispatch: the canonical group name also triggers the cut,
        // so `Draft phase: Intake` works without an explicit alias.
        metaAliasMap.set(
          normalizeName(tagBlockMatch.name),
          tagAttrKey(tagBlockMatch.name)
        );
        refreshRegistry();
        tagGroups.push(currentTagGroup);
        continue;
      }

      // Indented tag-group entries: `Value [color] [default]`. The first
      // entry is the group default unless another is marked `default`.
      if (currentTagGroup && indent > 0) {
        const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
        const { label: colorless, color } = extractColor(
          cleanEntry,
          palette,
          result.diagnostics,
          lineNumber
        );
        const { label, treatments } = peelTagTreatments(
          colorless,
          STATE_TREATMENTS.accepted,
          STATE_TREATMENTS.refusal,
          result.diagnostics,
          lineNumber
        );
        if (isDefault || currentTagGroup.entries.length === 0) {
          currentTagGroup.defaultValue = label;
        }
        currentTagGroup.entries.push({
          value: label,
          // Bare value → sentinel; finalizeAutoTagColors assigns a
          // deterministic palette color after the parse.
          color: color ?? AUTO_TAG_COLOR_SENTINEL,
          ...(treatments.length > 0 && { treatments }),
          lineNumber,
        });
        continue;
      }

      // Any other non-indented line closes an open group.
      currentTagGroup = null;
    }

    // Note annotation (§1.15): `note [text] [color]` indented under the
    // state it marks, + an optional indented body. Only `note -> X` (arrow
    // immediately after `note`) is excluded so a transition FROM a state
    // named "note" still parses.
    const noteResult = tryCollectNote(
      lines,
      i,
      indent,
      noteOwner(lines, i, indent, lineOwner),
      palette,
      result.diagnostics,
      'state'
    );
    if (noteResult) {
      if (noteResult.note) notes.push(noteResult.note);
      i = noteResult.lastIndex;
      continue;
    }

    // Group brackets: [Name] or [Name](color)
    //
    // §1.4 same-line tag metadata is peeled BEFORE the bracket match, and
    // that order is the whole fix for diagrammo/diagrammo#585. `GROUP_BRACKET_RE`
    // is `$`-anchored, so `[Backend] s: Red` never matched it at all: the line
    // fell through to the state-node branch below, which peeled the metadata
    // correctly and then created an ordinary state literally labelled
    // `"[Backend]"`. The group vanished, its children were orphaned, and the
    // only diagnostic was `State "[Backend]" is not connected to any other
    // state` — which names neither the cause nor the line's real intent.
    const groupPeeled = trimmed.startsWith('[')
      ? peelStateMeta(trimmed, lineNumber)
      : { text: trimmed, meta: {} as Record<string, string> };
    let groupMatch = groupPeeled.text.match(GROUP_BRACKET_RE);
    // The word after `]` must be a colour, written right or wrong (§1.8,
    // #3470); any other word keeps the line out of the group branch.
    let groupColor: string | undefined;
    if (groupMatch?.[2] !== undefined) {
      const colorDiags: DgmoError[] = [];
      const peel = peelGroupColor(
        groupMatch[2],
        lineNumber,
        colorDiags,
        palette
      );
      if (peel.colorName !== undefined || colorDiags.length > 0) {
        groupColor = peel.color;
        result.diagnostics.push(...colorDiags);
      } else {
        groupMatch = null;
      }
    }
    // Regex capture group 1 is mandatory in GROUP_BRACKET_RE.
    if (groupMatch && groupMatch[1]!.trim() !== '*') {
      const groupLabel = groupMatch[1]!.trim();
      // §1.8 (#3468): state groups do not nest. An inner `[Group]` is not
      // opened; its states stay members of the group it sits in.
      if (currentGroup && indent > groupIndent) {
        result.diagnostics.push(
          groupNestingUnsupported(
            lineNumber,
            groupLabel,
            currentGroup.label,
            'state groups'
          )
        );
        continue;
      }

      // Bare `collapsed` flag (group 3 present, no value). The removed
      // `collapsed: <val>` (#3430) warns and folds nothing.
      const groupCollapsed =
        groupMatch[3] !== undefined && groupMatch[4] === undefined;
      if (groupMatch[4] !== undefined) {
        result.diagnostics.push(
          removedCollapsedWarning(groupMatch[4], lineNumber)
        );
      }
      currentGroup = {
        id: `group:${groupLabel.toLowerCase()}`,
        label: groupLabel,
        nodeIds: [],
        lineNumber,
        ...(groupColor && { color: groupColor }),
        ...(groupCollapsed && { collapsed: true }),
        ...(Object.keys(groupPeeled.meta).length > 0 && {
          metadata: groupPeeled.meta,
        }),
      };
      groupIndent = indent;
      groups.push(currentGroup);
      continue;
    }

    // Options (space-separated, before content)
    if (!contentStarted) {
      // Bare booleans: direction-lr / direction-tb (§1.9, last one wins;
      // direction-lr restates the LR default)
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

      // Bare boolean: fill family (§1.9, last one wins)
      if (FILL_FAMILY_TOKENS.has(trimmed)) {
        for (const t of FILL_FAMILY_TOKENS) delete options[t];
        if (trimmed !== 'fill-tint') options[trimmed] = 'on';
        continue;
      }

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
      // A line carrying §1.4 tag metadata (`Draft ph: Intake`) is a state
      // declaration, not an option — OPTION_NOCOLON_RE would otherwise eat
      // it as `draft = "ph: Intake"` when it is the first content line.
      const carriesTagMeta =
        metaAliasMap.size > 0 && cutUnionMetadata(trimmed, registry) !== -1;
      if (optMatch && !trimmed.includes('->') && !carriesTagMeta) {
        // Regex capture groups 1 and 2 are mandatory in OPTION_NOCOLON_RE.
        const key = optMatch[1]!.toLowerCase();
        const value = optMatch[2]!.trim();

        if (key === 'no-color') {
          result.diagnostics.push(
            makeDgmoError(
              lineNumber,
              '"no-color" was removed — state colors are assigned automatically; delete this line.',
              'warning'
            )
          );
          continue;
        }

        options[key] = value;
        if (key === 'active-tag') activeTagLine = lineNumber;
        continue;
      }
    }

    // Content line — nodes and edges
    contentStarted = true;

    // Close current group when indent returns to or below the bracket level
    if (currentGroup && indent <= groupIndent) {
      currentGroup = null;
      groupIndent = -1;
    }

    // Pop indent stack entries at same or deeper indent
    while (indentStack.length > 0) {
      // In-bounds by length check above.
      const top = indentStack[indentStack.length - 1]!;
      if (top.indent >= indent) {
        indentStack.pop();
      } else {
        break;
      }
    }

    const implicitSourceId =
      indentStack.length > 0
        ? // In-bounds by length check above.
          indentStack[indentStack.length - 1]!.nodeId
        : null;

    const segments = splitArrows(trimmed);

    if (segments.length === 1) {
      // Single state reference, no arrows — this is the canonical definition.
      // §1.4 tag metadata attaches here and on any state segment of a chain
      // below (tags describe STATES, not transitions).
      // In-bounds by length check above.
      const withMeta = peelStateMeta(segments[0]!, lineNumber);
      const peeled = peelAsAlias(withMeta.text.trim());
      const ref =
        aliasRef(peeled.head, lineNumber) ?? parseStateNodeRef(peeled.head);
      if (ref) {
        const node = getOrCreateNode(ref, lineNumber, withMeta.meta);
        if (peeled.alias) declareAlias(peeled.alias, node, lineNumber);
        // Standalone heading is the "definition" — update lineNumber so
        // clicking the node in the preview navigates here, not to the
        // first edge mention.
        node.lineNumber = lineNumber;
        indentStack.push({ nodeId: node.id, indent });
        lineOwner.set(i, node.label);
      }
      continue;
    }

    // Process chain: alternating nodeText / arrowToken / nodeText / ...
    let lastNodeId: string | null = null;
    let lastNodeLabel: string | null = null;
    let pendingArrow: ArrowInfo | null = null;

    for (let j = 0; j < segments.length; j++) {
      // In-bounds by loop guard.
      const seg = segments[j]!;

      if (seg === '->' || /^-.+->$/.test(seg)) {
        pendingArrow = parseArrowToken(
          seg,
          palette,
          lineNumber,
          result.diagnostics
        );
        continue;
      }

      // Same-line tag metadata may ride on any state segment, declaration
      // or reference (flowchart rule, #2498): peel it before the alias.
      const withMeta = peelStateMeta(seg, lineNumber);
      if (pendingArrow !== null) {
        // §1.10.2 (#3444): a transition reads only the tag values above,
        // which tag its target. Any other `key: value` is warned and cut.
        const read = readEdgeMetadata(
          lineNumber,
          'state',
          withMeta.text.trim(),
          {},
          () => false
        );
        result.diagnostics.push(...read.diagnostics);
        withMeta.text = read.name;
      }
      const peeled = peelAsAlias(withMeta.text.trim());
      let ref =
        aliasRef(peeled.head, lineNumber) ?? parseStateNodeRef(peeled.head);
      if (!ref) continue;
      if (ref.id === PSEUDOSTATE_ID && pendingArrow !== null) {
        ref = { ...ref, id: FINAL_PSEUDOSTATE_ID };
      }

      const node = getOrCreateNode(ref, lineNumber, withMeta.meta);
      if (peeled.alias) declareAlias(peeled.alias, node, lineNumber);

      if (pendingArrow !== null) {
        // Use explicit source if available, else implicit from indent
        const sourceId = lastNodeId ?? implicitSourceId;
        if (sourceId) {
          addEdge(sourceId, node.id, lineNumber, pendingArrow.label);
        }
        pendingArrow = null;
      }

      lastNodeId = node.id;
      lastNodeLabel = node.label;
    }

    if (lastNodeId) {
      indentStack.push({ nodeId: lastNodeId, indent });
      lineOwner.set(i, lastNodeLabel!);
    }
  }

  // ── Tag finalization (decision #48) ────────────────────────
  if (tagGroups.length > 0) {
    // Bare (colorless) tag values get their deterministic palette color.
    finalizeAutoTagColors(tagGroups, palette);

    // §1.3: a state with no explicit value takes the group's default (the
    // first declared entry). State is NOT in the neutral-gray carve-out
    // (that is sketch/body/swimlane), so the default is materialized onto
    // every real state — this is what makes `data-tag-*` and legend
    // hover-dimming complete rather than only covering tagged states.
    const defaults: { key: string; value: string }[] = [];
    for (const group of tagGroups) {
      if (group.defaultValue) {
        defaults.push({
          key: tagAttrKey(group.name),
          value: group.defaultValue,
        });
      }
    }
    const taggable = result.nodes.filter(
      (n) => n.shape !== 'pseudostate'
    ) as Writable<GraphNode>[];
    for (const node of taggable) {
      const meta: Record<string, string> = { ...(node.metadata ?? {}) };
      for (const { key, value } of defaults) {
        if (!(key in meta)) meta[key] = value;
      }
      node.metadata = meta;
    }

    validateTagValues(
      taggable.map((n) => ({
        metadata: n.metadata ?? {},
        lineNumber: n.lineNumber,
      })),
      tagGroups,
      (line, message) =>
        result.diagnostics.push(makeDgmoError(line, message, 'warning')),
      suggest
    );
    validateTagGroupNames(
      tagGroups,
      (line, message) =>
        result.diagnostics.push(makeDgmoError(line, message, 'warning')),
      (line, message) => {
        const diag = makeDgmoError(line, message);
        result.diagnostics.push(diag);
        result.error ??= formatDgmoError(diag);
      }
    );
  }
  const activeTagWarning = activeTagNoMatchMessage(
    options['active-tag'],
    tagGroups
  );
  if (activeTagWarning) {
    result.diagnostics.push(
      makeDgmoError(
        activeTagLine || 1,
        activeTagWarning,
        'warning',
        'W_ACTIVE_TAG_NO_MATCH'
      )
    );
  }

  if (groups.length > 0) result.groups = groups;

  // Resolve note refs against the state node map (forward refs OK).
  if (notes.length > 0) {
    result.notes = notes;
    resolveNotes(notes, result.nodes, result.diagnostics);
  }

  // Validation: no nodes found
  if (result.nodes.length === 0 && !result.error) {
    const diag = makeDgmoError(
      1,
      'No states found. Add state transitions like: Idle -> Active'
    );
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
  }

  // Warn about orphaned states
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
        // An arrow-shaped label (`=>`, `-x-`) is a mistyped transition, not
        // a state nobody linked (#2503).
        if (/^[-=~<>.|*xo]+$/i.test(node.label) && /[-=<>]/.test(node.label)) {
          const unread = unrecognizedLine(node.lineNumber, node.label, {
            expected:
              "It looks like an arrow, but a transition is written 'A -> B'.",
            suggestion: '->',
          });
          result.diagnostics.push(unread);
          result.error ??= formatDgmoError(unread);
          continue;
        }
        result.diagnostics.push(
          makeDgmoError(
            node.lineNumber,
            `State "${node.label}" is not connected to any other state`,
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
 * Detect if content looks like a state diagram (without explicit `chart: state` header).
 * Only matches if `[*]` token is present — too ambiguous to infer from bare names alone.
 */
export function looksLikeState(content: string): boolean {
  // Must have [*] token (start/end pseudostate) and -> arrows
  return content.includes('[*]') && content.includes('->');
}
