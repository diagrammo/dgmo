// ============================================================
// Boxes and Lines Diagram — Parser
// ============================================================

import {
  makeDgmoError,
  suggest,
  emit,
  nameMergedMessage,
  NAME_DIAGNOSTIC_CODES,
} from '../diagnostics';
import { TAG_DECLARED_AFTER_CONTENT_MESSAGE } from '../diagnostics';
import { BL_PIPE_IN_NAME_DX } from './diagnostics';
import type { DgmoError } from '../diagnostics';
import {
  groupTooDeep,
  MAX_GROUP_DEPTH,
  readEdgeMetadata,
  unknownMetadataKey,
} from '../language-rule-diagnostics';
import { parseInArrowLabel } from '../utils/arrows';
import { normalizeName } from '../utils/name-normalize';
import { AliasRegistry } from '../utils/alias-registry';
import type { ParsedBoxesAndLines, BLNode, BLEdge, BLGroup } from './types';
import {
  matchTagBlockHeading,
  injectDefaultTagMetadata,
  validateTagValues,
  validateTagGroupNames,
  stripDefaultModifier,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  tagAttrKey,
  activeTagNoMatchMessage,
  peelTagTreatments,
} from '../utils/tag-groups';
import { treatmentRules } from '../utils/tag-treatments';
import type { TagGroup } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import {
  extractColor,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  peelRampColors,
  peelTrailingCollapsedFlag,
  peelQuotedName,
  splitNameAndMeta,
  tryParseSharedOption,
  warnUnknownMetaKeys,
  peelAsAlias,
  removedDirectionWarning,
  removedSpellingWarning,
  removedCollapsedWarning,
  numberSymbolHint,
  parseNumberToken,
} from '../utils/parsing';
import {
  BOXES_AND_LINES_REGISTRY,
  isReservedKey,
  withTagAliases,
} from '../utils/reserved-key-registry';
import {
  parseEmphasisDirective,
  resolveHighlightPaths,
  highlightPathWarnings,
} from '../utils/emphasis';
import { tryCollectNote, resolveNotes, type DiagramNote } from '../utils/notes';
import type { PaletteColors } from '../palettes';
import { peelGroupColor } from '../colors';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { normalizeLineSeparators } from '../utils/line-separators';
import { hasOwnKey } from '../utils/own-key';
import { descriptionBodyLine } from '../utils/description-helpers';

/** Tag treatments boxes-and-lines draws on a node (#2965): all four. The
 *  edges keep their own styles, so a treatment never touches a line. */
const BL_TREATMENTS = treatmentRules(
  'boxes-and-lines',
  ['bold', 'faded', 'struck', 'dashed'],
  {}
);

/** Boxes-and-lines requires explicit first line — no heuristic detection. */
export function looksLikeBoxesAndLines(_content: string): boolean {
  return false;
}

/** Measure leading whitespace (tabs = 4 spaces) */
function measureIndent(line: string): number {
  let count = 0;
  for (const ch of line) {
    if (ch === ' ') count++;
    else if (ch === '\t') count += 4;
    else break;
  }
  return count;
}

/**
 * Parse the trailing meta segment of a structural line — accepts both
 * the legacy `| key: value, …` and the new §1.4 same-line `key: value, …`
 * forms (a leading `|` is tolerated and stripped). Extracts
 * `description` separately so callers can hang it on the node body.
 */
function parseTailMeta(
  rawTail: string,
  metaAliasMap: Map<string, string>,
  warnUnknown?: (d: DgmoError) => void
): { metadata: Record<string, string>; description?: string[] } {
  const segment = rawTail.trim();
  if (!segment) return { metadata: {} };

  const metadata: Record<string, string> = {};
  let description: string[] | undefined;

  for (const item of segment.split(',')) {
    const trimmed = item.trim();
    if (!trimmed) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx >= 0) {
      const rawKey = trimmed.slice(0, colonIdx).trim().toLowerCase();
      const value = trimmed.slice(colonIdx + 1).trim();
      if (rawKey === 'description') {
        description = [value];
      } else if (warnUnknown && !isKnownTailKey(rawKey, metaAliasMap)) {
        // An undeclared key is dropped with a warning, never kept as silent
        // tag data that cascades to members and draws nothing (#1929).
        warnUnknown(
          unknownMetadataKey(0, rawKey, {
            candidates: [
              ...BOXES_AND_LINES_REGISTRY.keys,
              ...metaAliasMap.keys(),
            ],
          })
        );
      } else {
        const resolvedKey = metaAliasMap.get(rawKey) ?? rawKey;
        metadata[resolvedKey] = value;
      }
    }
    // Bare words are ignored (no status system)
  }

  return { metadata, ...(description !== undefined && { description }) };
}

/** A tail key is known when it is reserved or names a declared tag group. */
function isKnownTailKey(
  rawKey: string,
  metaAliasMap: Map<string, string>
): boolean {
  const registry = withTagAliases(
    BOXES_AND_LINES_REGISTRY,
    new Set(metaAliasMap.keys())
  );
  return isReservedKey(registry, rawKey);
}

/** Convert group label to internal ID */
function groupId(label: string): string {
  return `__group_${label}`;
}

// Local mutable shapes — element-level metadata/description need to be
// mutated during parse (cascading group metadata, description collection).
// These widen the readonly fields to writable; assignment back into the
// readonly-typed ParsedBoxesAndLines is covariant on Record → Readonly<Record>.
type MutBLNode = Omit<Writable<BLNode>, 'metadata' | 'description'> & {
  metadata: Record<string, string>;
  description?: string[];
};
type MutBLEdge = Omit<Writable<BLEdge>, 'metadata'> & {
  metadata: Record<string, string>;
};
type MutBLGroup = Omit<Writable<BLGroup>, 'metadata' | 'children'> & {
  metadata: Record<string, string>;
  children: string[];
};

export function parseBoxesAndLines(
  content: string,
  palette?: PaletteColors
): ParsedBoxesAndLines {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const options: Record<string, string> = {};
  const notes: DiagramNote[] = [];
  const initialHiddenTagValues = new Map<string, Set<string>>();
  const nodes: MutBLNode[] = [];
  const edges: MutBLEdge[] = [];
  const groups: MutBLGroup[] = [];
  const result: Writable<ParsedBoxesAndLines> = {
    type: 'boxes-and-lines',
    title: null,
    titleLineNumber: null,
    nodes,
    edges,
    groups,
    tagGroups: [],
    options,
    initialHiddenTagValues,
    direction: 'LR',
    diagnostics: [],
    error: null,
  };

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  const nodeLabels = new Set<string>();
  const groupLabels = new Set<string>();
  let lastNodeLabel: string | null = null;
  let lastSourceIsGroup = false;
  let lastNodeIndent = 0;

  // Description collection state
  let descState: {
    nodeLabel: string;
    indent: number;
    lines: string[];
    edgeSeen: boolean;
  } | null = null;

  function flushDescription() {
    if (descState && descState.lines.length > 0) {
      const node = nodes.find((n) => n.label === descState!.nodeLabel);
      if (node) {
        const existing = node.description ?? [];
        node.description = [...existing, ...descState.lines];
      }
    }
    descState = null;
  }

  // Group stack for nesting
  interface GroupState {
    group: MutBLGroup;
    indent: number;
    depth: number;
  }
  const groupStack: GroupState[] = [];

  // `same-rank` / `order` lines, names resolved; matched to boxes at the end.
  const rankHints: {
    kind: 'same-rank' | 'order';
    lineNumber: number;
    names: string[];
  }[] = [];
  // `A ~~ B` lines (#2002), names resolved; matched to boxes at the end.
  const invisibleHints: {
    lineNumber: number;
    source: string;
    target: string;
  }[] = [];

  // Tag block state
  let contentStarted = false;
  let headerLineSeen = false;
  let activeTagOptionLine = 0;
  let currentTagGroup: Writable<TagGroup> | null = null;
  // metaAliasMap: tag-group metadata-key aliases (per A1).
  const metaAliasMap = new Map<string, string>();
  // nameAliasMap: TD-18 entity-name aliases (`a` → `<canonical id>`). Per C8.
  // An AliasRegistry rather than a bare Map so the namespace rules — collision,
  // rebinding, shadows-name, alias-of-alias, before-decl, after-canonical —
  // are decided over the whole source and reported (§2A.2, issue #200).
  const nameAliasMap = new AliasRegistry();
  const pushWarning = (lineNumber: number, message: string, code?: string) => {
    result.diagnostics.push(
      makeDgmoError(lineNumber, message, 'warning', code)
    );
  };

  /** Get the innermost active group, if any */
  function currentGroupState(): GroupState | null {
    // In-bounds by length guard.
    return groupStack.length > 0 ? groupStack[groupStack.length - 1]! : null;
  }

  /** Close groups that are at or deeper than a given indent level */
  function closeGroupsToIndent(indent: number) {
    while (
      groupStack.length > 0 &&
      // In-bounds by length guard.
      groupStack[groupStack.length - 1]!.indent >= indent
    ) {
      const gs = groupStack.pop()!;
      result.groups.push(gs.group);
    }
  }

  /** Ensure a node exists (implicit creation) */
  function ensureNode(label: string, lineNum: number) {
    const key = normalizeName(label);
    if (!nodeLabels.has(key)) {
      result.nodes.push({
        label,
        lineNumber: lineNum,
        metadata: {},
      });
      nodeLabels.add(key);
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    // In-bounds by loop guard.
    const raw = lines[i]!;
    const trimmed = raw.trim();
    const indent = measureIndent(raw);

    // Skip blanks and comments
    if (!trimmed || trimmed.startsWith('//')) continue;
    // Only the first content line can be the chart declaration (#1942):
    // a later `Family` or `Kanban` is a node or tag value, not a chart type.
    const isHeaderLine = !headerLineSeen;
    headerLineSeen = true;

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    // Before the first-line check, which would read `subtitle Foo` as a chart type.
    if (i > 0 && parseChartFrameLine(result, raw, lineNum, result.diagnostics))
      continue;

    // First line: `boxes-and-lines [Title]`
    const firstLineResult = isHeaderLine ? parseFirstLine(trimmed) : null;
    if (firstLineResult && !contentStarted) {
      if (firstLineResult.chartType !== 'boxes-and-lines') {
        const diag = makeDgmoError(
          lineNum,
          `Expected chart type "boxes-and-lines", got "${firstLineResult.chartType}"`
        );
        result.diagnostics.push(diag);
        result.error = diag.message;
        return result;
      }
      if (firstLineResult.title) {
        result.title = firstLineResult.title;
        result.titleLineNumber = lineNum;
      }
      continue;
    }

    // Directives (non-indented, before or during content)
    if (indent === 0) {
      // Story view (#2041): `highlight <Box>` / `highlight A -> B`.
      if (/^highlight(\s|$)/.test(trimmed)) {
        const emphasis = parseEmphasisDirective(trimmed, lineNum);
        if (emphasis?.kind === 'highlight') result.emphasis = emphasis;
        continue;
      }

      // Layout direction — booleans `direction-lr` / `direction-tb` (§1.9,
      // last one wins). The removed key+value `direction LR` gets a
      // did-you-mean (#3430).
      const dirMatch = trimmed.match(/^direction-(tb|lr)$/);
      if (dirMatch) {
        // Regex capture group present after successful match.
        result.direction = dirMatch[1]!.toUpperCase() as 'LR' | 'TB';
        continue;
      }
      const removedDir = removedDirectionWarning(trimmed, lineNum);
      if (removedDir) {
        result.diagnostics.push(removedDir);
        continue;
      }

      // A layout word with a direction value — `mode lr`, `layout TB`,
      // `direction RL` — is an option this chart type does not have. It used
      // to become a box named "mode lr" with no word (#3210). Only a
      // direction value is caught: any other two words are a legal box name.
      const badDir = trimmed.match(/^([a-z][\w-]*)\s+(lr|tb|rl|bt)$/i);
      if (badDir && !/->|<-|~|\|/.test(trimmed)) {
        result.diagnostics.push(
          makeDgmoError(
            lineNum,
            `Unknown option '${trimmed}'. Boxes-and-lines sets its layout with 'direction-lr' (the default) or 'direction-tb'.`
          )
        );
        continue;
      }

      // Rank hints (#1840): `same-rank A, B, …` and `order A, B, …`. `order`
      // needs a comma, so a box named `order queue` stays a box.
      const hintMatch = trimmed.match(
        /^(same-rank|order)\s+([^,]+(?:,[^,]*)+)$/
      );
      if (hintMatch && !/->|<-|~/.test(trimmed)) {
        rankHints.push({
          kind: hintMatch[1] as 'same-rank' | 'order',
          lineNumber: lineNum,
          names: hintMatch[2]!
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length > 0)
            .map((s) => resolveEndpoint(s, lineNum, nameAliasMap)),
        });
        continue;
      }

      // Invisible line (#2002): `A ~~ B` ranks B after A like a line would,
      // but nothing routes, scores or draws it.
      const invisibleMatch = trimmed.match(
        /^([^~|]+?)(?<!\s)\s*~~\s*([^~|]+)$/
      );
      if (invisibleMatch && !/->|<-/.test(trimmed)) {
        invisibleHints.push({
          lineNumber: lineNum,
          source: resolveEndpoint(
            invisibleMatch[1]!.trim(),
            lineNum,
            nameAliasMap
          ),
          target: resolveEndpoint(
            invisibleMatch[2]!.trim(),
            lineNum,
            nameAliasMap
          ),
        });
        continue;
      }

      // hide directive: `hide team:Backend, team:Frontend`
      const hideMatch = trimmed.match(/^hide\s+(.+)/);
      if (hideMatch && !trimmed.match(/^hide\s*\|/)) {
        // Regex capture group present after successful match.
        const pairs = hideMatch[1]!.split(',');
        for (const pair of pairs) {
          const colonIdx = pair.indexOf(':');
          if (colonIdx > 0) {
            const groupKey = pair.substring(0, colonIdx).trim().toLowerCase();
            const value = pair
              .substring(colonIdx + 1)
              .trim()
              .toLowerCase();
            if (groupKey && value) {
              if (!initialHiddenTagValues.has(groupKey)) {
                initialHiddenTagValues.set(groupKey, new Set());
              }
              initialHiddenTagValues.get(groupKey)!.add(value);
            }
          }
        }
        continue;
      }

      // heat / value-label directives — pre-content only (like
      // active-tag). Explicit regex branches: a bare flag and a
      // `key value` form won't both match the active-tag OPTION codepath.
      if (!contentStarted) {
        const metricMatch = trimmed.match(/^heat\s+(.+)$/);
        if (metricMatch) {
          // Regex capture group present after successful match.
          const { label, low, high } = peelRampColors(metricMatch[1]!.trim());
          result.boxMetric = label;
          if (high !== undefined) result.boxMetricColor = high;
          if (low !== undefined) result.boxMetricLowColor = low;
          continue;
        }
        // Values render by default (decision #48): `no-value` suppresses.
        // The removed `show-values` asked for the default (#3430).
        if (/^no-value$/.test(trimmed)) {
          result.showValues = false;
          continue;
        }
        if (/^show-values$/.test(trimmed)) {
          result.diagnostics.push(
            removedSpellingWarning(trimmed, lineNum, {
              detail: 'Values show by default, so delete the line.',
            })
          );
          continue;
        }
      }

      // active-tag directive
      if (!contentStarted) {
        const optMatch = trimmed.match(OPTION_NOCOLON_RE);
        if (optMatch) {
          // Regex capture groups present after successful match.
          const key = optMatch[1]!.toLowerCase();
          const value = optMatch[2]!.trim();
          if (key === 'active-tag') {
            options[key] = value;
            activeTagOptionLine = lineNum;
            continue;
          }
        }
        if (tryParseSharedOption(trimmed, options)) {
          continue;
        }
      }
    }

    // Note annotation (§1.15): `note [text] [color]` indented under the box
    // it marks, + an optional indented body. Checked before tag/group/node/
    // edge matching and the description body, so a note is never mistaken
    // for a box or a description line. In column 1 it is the removed
    // `note <Box>` form, an error. `note -> X` is excluded.
    {
      const owner =
        descState !== null && indent > descState.indent
          ? descState.nodeLabel
          : null;
      const noteResult = tryCollectNote(
        lines,
        i,
        indent,
        owner,
        palette,
        result.diagnostics,
        'box'
      );
      if (noteResult) {
        if (noteResult.note) notes.push(noteResult.note);
        i = noteResult.lastIndex;
        continue;
      }
    }

    // Tag group heading — must be checked BEFORE group/node/edge matching
    const tagBlockMatch = matchTagBlockHeading(trimmed);
    if (tagBlockMatch && indent === 0) {
      if (contentStarted) {
        result.diagnostics.push(
          makeDgmoError(
            lineNum,
            TAG_DECLARED_AFTER_CONTENT_MESSAGE,
            'error',
            'E_TAG_DECLARED_AFTER_CONTENT'
          )
        );
        continue;
      }
      const newTagGroup: Writable<TagGroup> = {
        name: tagBlockMatch.name,
        ...(tagBlockMatch.alias !== undefined && {
          alias: tagBlockMatch.alias,
        }),
        entries: [],
        lineNumber: lineNum,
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
      if (tagBlockMatch.inlineValues) {
        for (const rawVal of tagBlockMatch.inlineValues) {
          const { text: cleanVal, isDefault } = stripDefaultModifier(rawVal);
          const { label: colorless, color } = extractColor(
            cleanVal,
            palette,
            result.diagnostics,
            lineNum
          );
          const { label, treatments } = peelTagTreatments(
            colorless,
            BL_TREATMENTS.accepted,
            BL_TREATMENTS.refusal,
            result.diagnostics,
            lineNum
          );
          newTagGroup.entries.push({
            value: label,
            color: color ?? AUTO_TAG_COLOR_SENTINEL,
            ...(treatments.length > 0 && { treatments }),
            lineNumber: lineNum,
          });
          if (isDefault) newTagGroup.defaultValue = label;
        }
        if (!newTagGroup.defaultValue && newTagGroup.entries.length > 0) {
          // In-bounds by length guard.
          newTagGroup.defaultValue = newTagGroup.entries[0]!.value;
        }
      }
      result.tagGroups.push(newTagGroup);
      continue;
    }

    // Tag group entries (indented under tag heading)
    if (currentTagGroup && !contentStarted && indent > 0) {
      const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
      const { label: colorless, color } = extractColor(
        cleanEntry,
        palette,
        result.diagnostics,
        lineNum
      );
      const { label, treatments } = peelTagTreatments(
        colorless,
        BL_TREATMENTS.accepted,
        BL_TREATMENTS.refusal,
        result.diagnostics,
        lineNum
      );
      currentTagGroup.entries.push({
        value: label,
        color: color ?? AUTO_TAG_COLOR_SENTINEL,
        ...(treatments.length > 0 && { treatments }),
        lineNumber: lineNum,
      });
      if (isDefault) {
        currentTagGroup.defaultValue = label;
      } else if (currentTagGroup.entries.length === 1) {
        currentTagGroup.defaultValue = label;
      }
      continue;
    }

    // Non-indented line closes tag group
    if (currentTagGroup && indent === 0) {
      currentTagGroup = null;
    }

    // Description collection: indented non-edge lines under a node
    if (descState !== null) {
      if (indent > descState.indent) {
        // Check if this is an edge line
        if (trimmed.includes('->') || trimmed.includes('<->')) {
          descState.edgeSeen = true;
          // Fall through to normal edge processing
        } else if (descState.edgeSeen) {
          // Text after edges — emit warning
          result.diagnostics.push(
            makeDgmoError(
              lineNum,
              `Move description lines above edges for '${descState.nodeLabel}' — descriptions must come before -> lines`,
              'warning'
            )
          );
          continue;
        } else if (
          /^-\s*\w/.test(trimmed) &&
          !trimmed.startsWith('- ') &&
          !trimmed.includes('->') &&
          !trimmed.includes('<->')
        ) {
          // Looks like a malformed edge (e.g. "-Target" but not "- list item")
          result.diagnostics.push(
            makeDgmoError(
              lineNum,
              `Looks like an incomplete edge — did you mean "-> ${trimmed.slice(1).trim()}"?`,
              'warning'
            )
          );
          descState.lines.push(trimmed);
          continue;
        } else {
          // Collect as description
          descState.lines.push(descriptionBodyLine(trimmed));
          continue;
        }
      } else {
        // Indent decreased — flush description
        flushDescription();
      }
    }

    // Close groups that are no longer scoped by indent
    if (indent === 0) {
      closeGroupsToIndent(0);
    } else if (groupStack.length > 0) {
      // Close groups deeper than current indent
      closeGroupsToIndent(indent);
    }

    // Per-group layout direction (#2001): `direction-tb` / `direction-lr`
    // indented inside a group lays out that group's members on that axis, as
    // a sub-layout inside the outer one. The removed `direction TB` warns.
    {
      const gs = currentGroupState();
      const inGroup = gs !== null && gs !== undefined && indent > gs.indent;
      const removedDir = inGroup
        ? removedDirectionWarning(trimmed, lineNum)
        : null;
      if (removedDir) {
        result.diagnostics.push(removedDir);
        continue;
      }
      const groupDir = inGroup ? trimmed.match(/^direction-(tb|lr)$/) : null;
      if (gs && groupDir) {
        contentStarted = true;
        currentTagGroup = null;
        // Regex capture group present after successful match.
        gs.group.direction = groupDir[1]!.toUpperCase() as 'LR' | 'TB';
        continue;
      }
    }

    // Group-to-group edge: [Group A] -> [Group B] or [Group A] <-> [Group B]
    // An arrow chain goes to the edge branch below, which splits it (#2496).
    const isChain = (trimmed.match(/->/g)?.length ?? 0) > 1;
    const groupEdgeMatch = isChain
      ? null
      : trimmed.match(/^\[(.+?)\]\s*(<->|->)\s*\[(.+?)\](.*)$/);
    if (groupEdgeMatch) {
      contentStarted = true;
      currentTagGroup = null;
      const sourceLabel = groupEdgeMatch[1];
      const arrow = groupEdgeMatch[2];
      const targetLabel = groupEdgeMatch[3];
      const rawTail = groupEdgeMatch[4] ?? '';

      const edgeMeta = parseTailMeta(rawTail, metaAliasMap, (d) =>
        pushWarning(lineNum, d.message, d.code)
      ).metadata;

      result.edges.push({
        // Regex capture groups present after successful match.
        source: groupId(sourceLabel!),
        target: groupId(targetLabel!),
        bidirectional: arrow === '<->',
        lineNumber: lineNum,
        metadata: edgeMeta,
      });
      continue;
    }

    // Labeled group-to-group edge: [Group A] -label-> [Group B]
    const labeledGroupEdgeMatch = isChain
      ? null
      : trimmed.match(/^\[(.+?)\]\s*(?:<-(.+)->|-(.+)->)\s*\[(.+?)\](.*)$/);
    if (labeledGroupEdgeMatch) {
      contentStarted = true;
      currentTagGroup = null;
      const sourceLabel = labeledGroupEdgeMatch[1];
      const biLabel = labeledGroupEdgeMatch[2];
      const uniLabel = labeledGroupEdgeMatch[3];
      const targetLabel = labeledGroupEdgeMatch[4];
      const rawTail = labeledGroupEdgeMatch[5] ?? '';

      const edgeMeta = parseTailMeta(rawTail, metaAliasMap, (d) =>
        pushWarning(lineNum, d.message, d.code)
      ).metadata;

      const labeledEdgeLabel = (biLabel ?? uniLabel)?.trim();
      result.edges.push({
        // Regex capture groups present after successful match.
        source: groupId(sourceLabel!),
        target: groupId(targetLabel!),
        ...(labeledEdgeLabel !== undefined && { label: labeledEdgeLabel }),
        bidirectional: !!biLabel,
        lineNumber: lineNum,
        metadata: edgeMeta,
      });
      continue;
    }

    // Group header: [Group Name] or [Group Name] key: value
    const groupMatch = trimmed.match(/^\[(.+?)\](.*)$/);
    if (groupMatch && !trimmed.includes('->') && !trimmed.includes('<->')) {
      contentStarted = true;
      currentTagGroup = null;
      flushDescription();
      // TD-18: peel optional `as <alias>` from the group label.
      // Regex capture group present after successful match.
      const groupPeeled = peelAsAlias(groupMatch[1]!.trim());
      const label = groupPeeled.head;
      if (groupPeeled.alias)
        nameAliasMap.declare(groupPeeled.alias, groupId(label), lineNum);
      nameAliasMap.noteCanonical(groupId(label), lineNum);

      // Check nesting depth
      const currentDepth = groupStack.length + 1;
      if (currentDepth > MAX_GROUP_DEPTH) {
        // §1.8 (#3468): the shared cap — deep enough for account → VPC →
        // subnet → service (#1840). Its members join the group above.
        result.diagnostics.push(
          groupTooDeep(
            lineNum,
            label,
            currentDepth,
            groupStack[groupStack.length - 1]!.group.label
          )
        );
        continue;
      }

      // `collapsed` fold marker (#1741): the bare trailing flag
      // (`[Core] collapsed`, `[Core] color: blue, collapsed`). The removed
      // `collapsed: true` metadata (#3430) warns and is dropped, so it
      // neither cascades to members nor draws as a value.
      const groupPeel = peelTrailingCollapsedFlag(groupMatch[2] ?? '');
      // A colour word opens the tail (§1.8, #3470): `[Core] blue collapsed`.
      const colorPeel = peelGroupColor(
        groupPeel.rest,
        lineNum,
        result.diagnostics,
        palette
      );
      const groupMeta = parseTailMeta(colorPeel.rest, metaAliasMap, (d) =>
        pushWarning(lineNum, d.message, d.code)
      ).metadata;
      const groupCollapsed = groupPeel.collapsed;
      if (groupMeta['collapsed'] !== undefined) {
        result.diagnostics.push(
          removedCollapsedWarning(groupMeta['collapsed'], lineNum)
        );
        delete groupMeta['collapsed'];
      }

      const parentGs = currentGroupState();
      const group: MutBLGroup = {
        label,
        children: [],
        lineNumber: lineNum,
        metadata: groupMeta,
        ...(colorPeel.color !== undefined && { color: colorPeel.color }),
        ...(groupCollapsed && { collapsed: true }),
        ...(parentGs ? { parentGroup: parentGs.group.label } : {}),
      };

      // Add nested group as child of parent group
      if (parentGs && indent > parentGs.indent) {
        parentGs.group.children.push(label);
      }

      groupLabels.add(normalizeName(label));
      groupStack.push({ group, indent, depth: currentDepth });
      lastNodeLabel = label;
      lastSourceIsGroup = true;
      continue;
    }

    // Edge detection: contains `->` or `<->`
    if (trimmed.includes('->') || trimmed.includes('<->')) {
      contentStarted = true;
      currentTagGroup = null;
      let edgeText = trimmed;

      // Indented shorthand: `-> Target` or `-label-> Target`
      if (trimmed.startsWith('->') || /^-[^>].*->/.test(trimmed)) {
        // If the edge is at group-child indent level, use the containing group
        // UNLESS lastNodeLabel is a plain node (not a group) — then the edge
        // is indented under that node and should source from it.
        const gs = currentGroupState();
        const inGroup = gs && indent > gs.indent;
        // Edge is deeper than the last node → indented under that node, use it
        const indentedUnderNode =
          lastNodeLabel && !lastSourceIsGroup && indent > lastNodeIndent;
        if (inGroup && !indentedUnderNode) {
          const sourcePrefix = `[${gs.group.label}]`;
          edgeText = `${sourcePrefix} ${trimmed}`;
        } else if (lastNodeLabel) {
          const sourcePrefix = lastSourceIsGroup
            ? `[${lastNodeLabel}]`
            : lastNodeLabel;
          edgeText = `${sourcePrefix} ${trimmed}`;
        } else {
          result.diagnostics.push(
            makeDgmoError(
              lineNum,
              'Indented edge has no preceding node to use as source',
              'warning'
            )
          );
          continue;
        }
      }

      // A chain `A -> B -> C` is one edge per leg (#2496).
      const legs = splitEdgeChain(edgeText) ?? [edgeText];
      const parsed: BLEdge[] = [];
      for (const leg of legs) {
        const edge = parseEdgeLine(
          leg,
          lineNum,
          metaAliasMap,
          result.diagnostics,
          nameAliasMap
        );
        if (!edge) {
          parsed.length = 0;
          break;
        }
        parsed.push({
          ...edge,
          // An indented edge borrows its source from the line above, already
          // checked there; only a source written on this line is checked.
          source: trimmed.includes(edge.source)
            ? cutPipe(edge.source, trimmed, lineNum, result.diagnostics)
            : edge.source,
          target: cutPipe(edge.target, trimmed, lineNum, result.diagnostics),
        });
      }
      // Trailing metadata after the last node belongs to the whole chain.
      const chainMeta = parsed[parsed.length - 1]?.metadata;
      for (const edge of parsed) {
        result.edges.push(
          legs.length > 1 && chainMeta ? { ...edge, metadata: chainMeta } : edge
        );
      }
      continue;
    }

    // Node: everything else
    contentStarted = true;
    currentTagGroup = null;
    flushDescription(); // Flush any pending description from previous node
    const node = parseNodeLine(
      trimmed,
      lineNum,
      metaAliasMap,
      result.diagnostics,
      nameAliasMap
    );
    if (!node) {
      result.diagnostics.push(
        makeDgmoError(lineNum, `Unexpected line: '${trimmed}'.`, 'warning')
      );
      continue;
    }
    node.label = cutPipe(node.label, trimmed, lineNum, result.diagnostics);
    lastNodeLabel = node.label;
    lastSourceIsGroup = false;
    lastNodeIndent = indent;

    const gs = currentGroupState();
    const isGroupChild = gs && indent > gs.indent;

    const key = normalizeName(node.label);
    if (nodeLabels.has(key)) {
      // A free-form graph type: the same name is the same box (§26.2,
      // decision #80). Fold this declaration into the first one.
      const first = nodes.find((n) => normalizeName(n.label) === key)!;
      if (first.label !== node.label) {
        result.diagnostics.push(
          makeDgmoError(
            lineNum,
            nameMergedMessage({
              incomingDisplay: node.label,
              incomingLine: lineNum,
              existingDisplay: first.label,
              existingLine: first.lineNumber,
            }),
            'warning',
            NAME_DIAGNOSTIC_CODES.NAME_MERGED
          )
        );
      }
      Object.assign(first.metadata, node.metadata);
      if (node.description)
        first.description = [...(first.description ?? []), ...node.description];
      if (node.value !== undefined) first.value = node.value;
      if (isGroupChild) gs.group.children.push(first.label);
      lastNodeLabel = first.label;
      descState = {
        nodeLabel: first.label,
        indent,
        lines: [],
        edgeSeen: false,
      };
      continue;
    }
    nodeLabels.add(key);

    // Cascade group metadata into node (group provides defaults, node overrides)
    if (isGroupChild) {
      for (const [key, val] of Object.entries(gs.group.metadata)) {
        if (!hasOwnKey(node.metadata, key)) {
          node.metadata[key] = val;
        }
      }
      gs.group.children.push(node.label);
    }

    result.nodes.push(node);
    descState = { nodeLabel: node.label, indent, lines: [], edgeSeen: false };
  }

  // Flush any remaining description
  flushDescription();

  // Close any remaining groups
  while (groupStack.length > 0) {
    const gs = groupStack.pop()!;
    result.groups.push(gs.group);
  }

  // Validate group references and implicitly create node endpoints
  const validEdges: BLEdge[] = [];
  const allGroups = Array.from(groupLabels);
  for (const edge of result.edges) {
    let valid = true;

    // Check group references exist
    if (edge.source.startsWith('__group_')) {
      const label = edge.source.slice('__group_'.length);
      const found = groupLabels.has(normalizeName(label));
      if (!found) {
        let msg = `Group '[${label}]' not found`;
        const hint = suggest(normalizeName(label), allGroups);
        if (hint) msg += `. ${hint}`;
        result.diagnostics.push(makeDgmoError(edge.lineNumber, msg));
        valid = false;
      }
    } else {
      ensureNode(edge.source, edge.lineNumber);
    }

    if (edge.target.startsWith('__group_')) {
      const label = edge.target.slice('__group_'.length);
      const found = groupLabels.has(normalizeName(label));
      if (!found) {
        let msg = `Group '[${label}]' not found`;
        const hint = suggest(normalizeName(label), allGroups);
        if (hint) msg += `. ${hint}`;
        result.diagnostics.push(makeDgmoError(edge.lineNumber, msg));
        valid = false;
      }
    } else {
      ensureNode(edge.target, edge.lineNumber);
    }

    if (valid) {
      validEdges.push(edge);
    }
  }
  result.edges = validEdges;

  if (invisibleHints.length > 0)
    resolveInvisibleEdges(result, invisibleHints, pushWarning);
  if (rankHints.length > 0) resolveRankHints(result, rankHints, pushWarning);

  // Resolve note refs against box labels (forward refs OK). The id→note
  // binding is recomputed in layout; this pass surfaces diagnostics.
  if (notes.length > 0) {
    result.notes = notes;
    resolveNotes(
      notes,
      result.nodes.map((n) => ({ id: n.label, label: n.label })),
      result.diagnostics
    );
  }

  // Assign palette colors to bare (colorless) tag values. Boxes-and-lines
  // resolves explicit tag colors against the Nord defaults (no palette is
  // passed to extractColor above), so auto colors match for consistency.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[]);

  // Post-parse: inject default tag metadata and validate tag values
  if (result.tagGroups.length > 0) {
    injectDefaultTagMetadata(result.nodes, result.tagGroups);
    validateTagValues(result.nodes, result.tagGroups, pushWarning, suggest);
    validateTagGroupNames(result.tagGroups, pushWarning, (line, msg) => {
      const diag = makeDgmoError(line, msg);
      result.diagnostics.push(diag);
      result.error ??= diag.message;
    });
  }

  // `active-tag <group>` must name a declared tag group — warn (never error)
  // when it doesn't, or the diagram silently renders in flat neutral colours
  // and reads as "tags aren't working" rather than "you spelled it wrong".
  // Deliberately OUTSIDE the `tagGroups.length` guard above: naming a group
  // when none are declared is exactly the case worth reporting.
  const activeTagWarning = activeTagNoMatchMessage(
    options['active-tag'],
    result.tagGroups,
    // The value metric is a legitimate `active-tag` target here (§14.9), named
    // by `box-metric` and defaulting to `Value` — but only when some box
    // actually carries a value, which is what the renderer gates on.
    result.nodes.some((n) => n.value !== undefined)
      ? // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty metric name also falls back to 'Value'
        [result.boxMetric?.trim() || 'Value']
      : [],
    'the value metric'
  );
  if (activeTagWarning) {
    pushWarning(
      activeTagOptionLine || 1,
      activeTagWarning,
      'W_ACTIVE_TAG_NO_MATCH'
    );
  }

  if (result.emphasis) {
    const paths = resolveHighlightPaths(
      result.emphasis,
      result.nodes.map((n) => n.label),
      result.edges.map((e) => ({
        from: e.source,
        to: e.target,
        ...(e.label !== undefined && { label: e.label }),
      }))
    );
    for (const msg of highlightPathWarnings(paths))
      pushWarning(result.emphasis.lineNumber, msg);
  }

  // The alias namespace rules are decided over the whole source, so they can
  // only be settled once every declaration, reference and canonical is in.
  result.diagnostics.push(...nameAliasMap.finish());

  return result;
}

/**
 * Match `A ~~ B` names to boxes (#2002). Like a rank hint, an invisible line
 * names boxes only and never creates one: a name that is no box, or a group,
 * is warned and the line dropped, and so is a line from a box to itself.
 */
function resolveInvisibleEdges(
  result: Writable<ParsedBoxesAndLines>,
  hints: readonly { lineNumber: number; source: string; target: string }[],
  warn: (lineNumber: number, message: string) => void
): void {
  const byKey = new Map(
    result.nodes.map((n) => [normalizeName(n.label), n.label])
  );
  const boxOf = (name: string, lineNumber: number): string | undefined => {
    if (name.startsWith('__group_')) {
      warn(
        lineNumber,
        `~~ names the group [${name.slice('__group_'.length)}] — it takes boxes only`
      );
      return undefined;
    }
    const label = byKey.get(normalizeName(name));
    if (label === undefined) {
      let msg = `~~ names '${name}', which is not a box`;
      const s = suggest(normalizeName(name), [...byKey.keys()]);
      if (s) msg += `. ${s}`;
      warn(lineNumber, msg);
    }
    return label;
  };
  const edges: { source: string; target: string }[] = [];
  for (const hint of hints) {
    const source = boxOf(hint.source, hint.lineNumber);
    const target = boxOf(hint.target, hint.lineNumber);
    if (source === undefined || target === undefined) continue;
    if (source === target) {
      warn(hint.lineNumber, `~~ joins '${source}' to itself — ignored`);
      continue;
    }
    edges.push({ source, target });
  }
  if (edges.length > 0) result.invisibleEdges = edges;
}

/**
 * Match `same-rank` / `order` names to boxes (#1840). A hint names boxes only,
 * never creates one; a name that is no box, or a group, is warned and left
 * out, and a hint left with fewer than two boxes is dropped. A `same-rank` set
 * where one member reaches another along the lines cannot share a rank, so it
 * is warned and dropped whole.
 */
function resolveRankHints(
  result: Writable<ParsedBoxesAndLines>,
  hints: readonly {
    kind: 'same-rank' | 'order';
    lineNumber: number;
    names: readonly string[];
  }[],
  warn: (lineNumber: number, message: string) => void
): void {
  const byKey = new Map(
    result.nodes.map((n) => [normalizeName(n.label), n.label])
  );
  const boxOf = (name: string): string | undefined =>
    byKey.get(normalizeName(name));
  const succ = new Map<string, string[]>();
  for (const e of result.edges) {
    const s = boxOf(e.source);
    const t = boxOf(e.target);
    if (s === undefined || t === undefined) continue;
    (succ.get(s) ?? succ.set(s, []).get(s)!).push(t);
    if (e.bidirectional) (succ.get(t) ?? succ.set(t, []).get(t)!).push(s);
  }
  for (const e of result.invisibleEdges ?? [])
    (succ.get(e.source) ?? succ.set(e.source, []).get(e.source)!).push(
      e.target
    );
  const reaches = (
    from: string,
    targets: ReadonlySet<string>
  ): string | null => {
    const seen = new Set<string>([from]);
    const stack = [...(succ.get(from) ?? [])];
    while (stack.length > 0) {
      const v = stack.pop()!;
      if (v !== from && targets.has(v)) return v;
      if (seen.has(v)) continue;
      seen.add(v);
      stack.push(...(succ.get(v) ?? []));
    }
    return null;
  };

  const sameRank: string[][] = [];
  const rankOrder: string[][] = [];
  for (const hint of hints) {
    const labels: string[] = [];
    const seenLabels = new Set<string>();
    for (const name of hint.names) {
      if (name.startsWith('__group_')) {
        warn(
          hint.lineNumber,
          `${hint.kind} names the group [${name.slice('__group_'.length)}] — it takes boxes only`
        );
        continue;
      }
      const label = boxOf(name);
      if (label === undefined) {
        let msg = `${hint.kind} names '${name}', which is not a box`;
        const s = suggest(normalizeName(name), [...byKey.keys()]);
        if (s) msg += `. ${s}`;
        warn(hint.lineNumber, msg);
        continue;
      }
      if (!seenLabels.has(label)) {
        // `label` is already a resolved box label, not raw input (#2273).
        // eslint-disable-next-line name-normalize/required-at-insertion
        seenLabels.add(label);
        labels.push(label);
      }
    }
    if (labels.length < 2) {
      warn(hint.lineNumber, `${hint.kind} needs at least two boxes — ignored`);
      continue;
    }
    if (hint.kind === 'same-rank') {
      const members = new Set(labels);
      const clash = labels
        .map((a) => [a, reaches(a, members)] as const)
        .find(([, b]) => b !== null);
      if (clash) {
        warn(
          hint.lineNumber,
          `same-rank ${labels.join(', ')}: a line runs from '${clash[0]}' to '${clash[1]}', so they cannot share a rank — ignored`
        );
        continue;
      }
      sameRank.push(labels);
    } else {
      rankOrder.push(labels);
    }
  }
  if (sameRank.length > 0) result.sameRank = sameRank;
  if (rankOrder.length > 0) result.rankOrder = rankOrder;
}

// ============================================================
// Line parsers
// ============================================================

/**
 * An unquoted `|` in a box name is the retired pipe-metadata form (#1974).
 * Raise `E_BL_PIPE_IN_NAME` and recover by cutting the name at the pipe, so
 * `AuthMS | s:doing` and an edge to `AuthMS` still meet at one box. A quoted
 * name (`"Order | Items"`) keeps its pipe.
 */
function cutPipe(
  label: string,
  raw: string,
  lineNum: number,
  diagnostics: DgmoError[]
): string {
  const at = label.indexOf('|');
  if (at < 0 || raw.includes(`"${label}"`)) return label;
  const name = label.slice(0, at).trim();
  if (!name) return label;
  diagnostics.push(emit(BL_PIPE_IN_NAME_DX, lineNum, { label, name }));
  return name;
}

/**
 * Parse a node line. Supports both the new §1.4 same-line form
 * (`Label key: value, key2: value2`) and the legacy pipe form
 * (`Label | key: value, ...`); the top-of-loop pipe diagnostic
 * already fires for the latter.
 */
function parseNodeLine(
  trimmed: string,
  lineNum: number,
  metaAliasMap: Map<string, string>,
  diagnostics: DgmoError[],
  nameAliasMap?: AliasRegistry
): MutBLNode | null {
  const registry = withTagAliases(
    BOXES_AND_LINES_REGISTRY,
    new Set(metaAliasMap.keys())
  );
  const split = splitNameAndMeta(
    trimmed,
    registry,
    metaAliasMap,
    undefined,
    diagnostics,
    lineNum
  );
  warnUnknownMetaKeys(
    split.meta,
    registry,
    (msg, code) =>
      diagnostics.push(makeDgmoError(lineNum, msg, 'warning', code)),
    split.name
  );

  let label = peelQuotedName(split.name);
  const metadata: Record<string, string> = { ...split.meta };
  let description: string[] | undefined;
  // §1.5 trailing-token color sits in the label slot for nodes
  // that don't store color separately — re-attach so the literal
  // label text matches author intent.
  if (split.color !== undefined) {
    label = `${label} ${split.color}`;
  }

  // Promote a `description` key out of metadata for the new path.
  if (metadata['description'] !== undefined) {
    description = [metadata['description']];
    delete metadata['description'];
  }

  // Lift `heat: X` out of metadata into a typed numeric field (mirror of the
  // map parser's region `heat:`). Validate finite-numeric; delete from metadata
  // so it never becomes a `data-tag-value` attribute.
  let value: number | undefined;
  if (metadata['heat'] !== undefined) {
    const raw = metadata['heat'];
    const num = parseNumberToken(raw);
    if (num !== null) {
      value = num;
    } else {
      diagnostics.push(
        makeDgmoError(
          lineNum,
          `heat must be a number (got "${raw}")` +
            (numberSymbolHint(raw) ? `. ${numberSymbolHint(raw)}` : ''),
          'error'
        )
      );
    }
    delete metadata['heat'];
  }

  // TD-18 alias is now peeled by splitNameAndMeta — re-register if set.
  if (split.alias) {
    nameAliasMap?.declare(normalizeName(split.alias), label, lineNum);
  }
  nameAliasMap?.noteCanonical(label, lineNum);

  if (!label) return null;

  return {
    label,
    lineNumber: lineNum,
    metadata,
    ...(description !== undefined && { description }),
    ...(value !== undefined && { value }),
  };
}

/**
 * Split the right-hand side of an edge (`Target k: v`) into a clean
 * target name + parsed metadata. The metadata cut is at the first
 * reserved key (via splitNameAndMeta + BOXES_AND_LINES_REGISTRY).
 *
 * `[Group]` bracket targets are preserved verbatim — the bracket
 * literal is the target name, not a structural sigil to peel.
 */
function splitTargetAndMeta(
  rest: string,
  metaAliasMap: Map<string, string>,
  lineNum: number,
  diagnostics: DgmoError[]
): { target: string; metadata: Record<string, string> } {
  // §1.4 same-line: cut at the first reserved-key colon. If the
  // target is wrapped in `[brackets]` (group endpoint), keep the
  // bracketed form intact.
  const registry = withTagAliases(
    BOXES_AND_LINES_REGISTRY,
    new Set(metaAliasMap.keys())
  );
  const split = splitNameAndMeta(rest, registry, metaAliasMap);
  // §1.10.2 (#3444): an edge reads `color:` and tag values only.
  const tagKeys = new Set([...metaAliasMap.keys(), ...metaAliasMap.values()]);
  const read = readEdgeMetadata(
    lineNum,
    'boxes-and-lines',
    split.name,
    split.meta,
    (k) => k === 'color' || tagKeys.has(k),
    ['color', ...metaAliasMap.keys()]
  );
  diagnostics.push(...read.diagnostics);
  const { name, metadata } = read;
  let target = name;
  if (split.color !== undefined) {
    // Colors as trailing tokens stay on the target literal for
    // identifier-style endpoints; reattach.
    target = `${target} ${split.color}`;
  }
  return { target, metadata };
}

/**
 * Convert `[Group Name]` to `__group_Group Name`, resolve TD-18 alias
 * literals to their canonical name, otherwise return as-is.
 */
function resolveEndpoint(
  name: string,
  lineNum: number,
  nameAliasMap?: AliasRegistry
): string {
  const m = name.match(/^\[(.+)\]$/);
  // Regex capture group present after successful match.
  if (m) return groupId(m[1]!.trim());
  if (nameAliasMap) {
    // `resolve` doubles as the reference recorder — it is what makes the
    // strict-ordering rule (§2A.2) decidable at the end of the parse.
    const aliased = nameAliasMap.resolve(name, lineNum);
    if (aliased !== undefined) return aliased;
  }
  return peelQuotedName(name);
}

/**
 * Split an arrow chain (`A -> B -x-> C <-> D`) into one edge line per leg
 * (#2496). Returns null when the line holds fewer than two arrows, so a
 * single edge keeps its existing path. Arrows inside double quotes are
 * literal name text. Trailing metadata after the last node applies to every
 * leg; the caller copies it.
 */
function splitEdgeChain(line: string): string[] | null {
  const arrows: { start: number; end: number }[] = [];
  let floor = 0;
  let inQuote = false;
  for (let i = 0; i < line.length - 1; i++) {
    if (line[i] === '"') inQuote = !inQuote;
    if (inQuote || line[i] !== '-' || line[i + 1] !== '>') continue;
    let start = i;
    if (i > floor && line[i - 1] === '<') {
      start = i - 1; // `<->`
    } else {
      // Opening of a labelled arrow: the leftmost `-` (or `<-`) after the
      // previous arrow that follows whitespace — `A -x-> B`, `A <-x-> B`.
      for (let j = floor + 1; j < i; j++) {
        if (line[j] !== '-' || !/\s/.test(line.charAt(j - 1))) continue;
        start = j;
        break;
      }
      if (start === i) {
        for (let j = floor + 1; j < i; j++) {
          if (
            line[j] === '<' &&
            line[j + 1] === '-' &&
            /\s/.test(line.charAt(j - 1))
          ) {
            start = j;
            break;
          }
        }
      }
    }
    arrows.push({ start, end: i + 2 });
    floor = i + 2;
    i++;
  }
  if (arrows.length < 2) return null;
  const nodes: string[] = [];
  let last = 0;
  for (const a of arrows) {
    nodes.push(line.slice(last, a.start).trim());
    last = a.end;
  }
  nodes.push(line.slice(last).trim());
  return arrows.map(
    (a, k) => `${nodes[k]} ${line.slice(a.start, a.end)} ${nodes[k + 1]}`
  );
}

/**
 * Parse an edge line. Supports:
 * - `Source -> Target`
 * - `Source -> Target key: value`
 * - `Source -label-> Target`
 * - `Source <-> Target`
 * - `Source <-label-> Target`
 * - `Source -label-> Target key: value`
 *
 * `[Group Name]` in source or target position is resolved to `__group_Group Name`.
 */
function parseEdgeLine(
  trimmed: string,
  lineNum: number,
  metaAliasMap: Map<string, string>,
  diagnostics: DgmoError[],
  nameAliasMap?: AliasRegistry
): BLEdge | null {
  // Check for bidirectional labeled: `Source <-label-> Target`
  const biLabeledMatch = trimmed.match(/^(.+?)(?<!\s)\s*<-(.+)->\s*(.+)$/);
  if (biLabeledMatch) {
    // Regex capture groups present after successful match.
    const rawSource = biLabeledMatch[1]!.trim();
    const source = resolveEndpoint(rawSource, lineNum, nameAliasMap);
    const labelResult = parseInArrowLabel(biLabeledMatch[2]!, lineNum);
    diagnostics.push(...labelResult.diagnostics);
    const label = labelResult.label;
    let rest = biLabeledMatch[3]!.trim();

    const { target: biTarget, metadata } = splitTargetAndMeta(
      rest,
      metaAliasMap,
      lineNum,
      diagnostics
    );
    rest = biTarget;

    if (!source || !rest) {
      diagnostics.push(
        makeDgmoError(lineNum, 'Edge is missing source or target')
      );
      return null;
    }

    if (rawSource.endsWith(':') || rest.endsWith(':')) {
      diagnostics.push(
        makeDgmoError(
          lineNum,
          `Trailing colon is not valid — write '${rawSource.replace(/:$/, '')} <-> ${rest.replace(/:$/, '')}' instead`
        )
      );
      return null;
    }

    return {
      source,
      target: resolveEndpoint(rest, lineNum, nameAliasMap),
      ...(label !== undefined && { label }),
      bidirectional: true,
      lineNumber: lineNum,
      metadata,
    };
  }

  // Check for bidirectional plain: `Source <-> Target`
  const biIdx = trimmed.indexOf('<->');
  if (biIdx >= 0) {
    const rawSource = trimmed.slice(0, biIdx).trim();
    const source = resolveEndpoint(rawSource, lineNum, nameAliasMap);
    let rest = trimmed.slice(biIdx + 3).trim();

    const { target: plainTarget, metadata } = splitTargetAndMeta(
      rest,
      metaAliasMap,
      lineNum,
      diagnostics
    );
    rest = plainTarget;

    if (!source || !rest) {
      diagnostics.push(
        makeDgmoError(lineNum, 'Edge is missing source or target')
      );
      return null;
    }

    if (rawSource.endsWith(':') || rest.endsWith(':')) {
      diagnostics.push(
        makeDgmoError(
          lineNum,
          `Trailing colon is not valid — write '${rawSource.replace(/:$/, '')} <-> ${rest.replace(/:$/, '')}' instead`
        )
      );
      return null;
    }

    return {
      source,
      target: resolveEndpoint(rest, lineNum, nameAliasMap),
      bidirectional: true,
      lineNumber: lineNum,
      metadata,
    };
  }

  // Check for labeled arrow: `Source -label-> Target` (label lazy → split
  // at the first arrow, consistent with the other parsers).
  const labeledMatch = trimmed.match(/^(.+?)(?<!\s)\s+-(.+?)->\s*(.+)$/);
  if (labeledMatch) {
    // Regex capture groups present after successful match.
    const rawSource = labeledMatch[1]!.trim();
    const source = resolveEndpoint(rawSource, lineNum, nameAliasMap);
    const labelResult = parseInArrowLabel(labeledMatch[2]!, lineNum);
    diagnostics.push(...labelResult.diagnostics);
    const label = labelResult.label;
    let rest = labeledMatch[3]!.trim();

    if (label) {
      const { target: labeledTarget, metadata } = splitTargetAndMeta(
        rest,
        metaAliasMap,
        lineNum,
        diagnostics
      );
      rest = labeledTarget;

      if (!source || !rest) {
        diagnostics.push(
          makeDgmoError(lineNum, 'Edge is missing source or target')
        );
        return null;
      }

      if (rawSource.endsWith(':') || rest.endsWith(':')) {
        diagnostics.push(
          makeDgmoError(
            lineNum,
            `Trailing colon is not valid — write '${rawSource.replace(/:$/, '')} -> ${rest.replace(/:$/, '')}' instead`
          )
        );
        return null;
      }

      return {
        source,
        target: resolveEndpoint(rest, lineNum, nameAliasMap),
        label,
        bidirectional: false,
        lineNumber: lineNum,
        metadata,
      };
    }
  }

  // Plain arrow: `Source -> Target`
  const arrowIdx = trimmed.indexOf('->');
  if (arrowIdx < 0) return null;

  const rawSource = trimmed.slice(0, arrowIdx).trim();
  const source = resolveEndpoint(rawSource, lineNum, nameAliasMap);
  let rest = trimmed.slice(arrowIdx + 2).trim();

  if (!source || !rest) {
    diagnostics.push(
      makeDgmoError(lineNum, 'Edge is missing source or target')
    );
    return null;
  }

  const { target: plainTarget, metadata } = splitTargetAndMeta(
    rest,
    metaAliasMap,
    lineNum,
    diagnostics
  );
  rest = plainTarget;

  if (!rest) {
    diagnostics.push(makeDgmoError(lineNum, 'Edge is missing target'));
    return null;
  }

  if (rawSource.endsWith(':') || rest.endsWith(':')) {
    diagnostics.push(
      makeDgmoError(
        lineNum,
        `Trailing colon is not valid — write '${rawSource.replace(/:$/, '')} -> ${rest.replace(/:$/, '')}' instead`
      )
    );
    return null;
  }

  return {
    source,
    target: resolveEndpoint(rest, lineNum, nameAliasMap),
    bidirectional: false,
    lineNumber: lineNum,
    metadata,
  };
}
