// ============================================================
// Infra Chart Parser
// ============================================================
//
// Parses `infra [Title]` syntax into a structured InfraModel.
// Handles: chart metadata, component blocks with indented properties
// and connections, [Group] containers, tag groups, pipe metadata.

import { tagAttrKey, peelTagTreatments } from '../utils/tag-groups';
import { treatmentRules } from '../utils/tag-treatments';
import { withPaletteLifted } from '../palettes/directive';
import type { DgmoError } from '../diagnostics';
import {
  emit,
  formatDgmoError,
  makeDgmoError,
  NAME_DIAGNOSTIC_CODES,
  nameMergedMessage,
  suggest,
} from '../diagnostics';
import { GRAPH_DX } from '../graph/diagnostics';
import {
  chainedArrows,
  edgeMetadataWarnings,
  flatArrow,
  groupNestingUnsupported,
  isChainedArrowLine,
  unrecognizedLine,
} from '../language-rule-diagnostics';
import { INFRA_DX, INFRA_MAX_NODES } from './limits';
import { tryStripDescriptionKeyword } from '../utils/description-helpers';
import { parseInArrowLabel } from '../utils/arrows';
import {
  measureIndent,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  tryParseSharedOption,
  warnUnknownMetaKeys,
  peelQuotedName,
  peelAsAlias,
  peelIsASuffix,
  BARE_NAME_START,
  removedDirectionWarning,
  removedSpellingWarning,
  removedCollapsedWarning,
} from '../utils/parsing';
import { isRecognizedColorName, peelGroupColor } from '../colors';
import { normalizeName, displayName } from '../utils/name-normalize';
import {
  autoTagColorCycle,
  matchTagBlockHeading,
  stripDefaultModifier,
  validateTagGroupNames,
  activeTagNoMatchMessage,
} from '../utils/tag-groups';
import { INFRA_REGISTRY, withTagAliases } from '../utils/reserved-key-registry';
import { AliasRegistry } from '../utils/alias-registry';
import type {
  ParsedInfra,
  InfraNode,
  InfraEdge,
  InfraGroup,
  InfraTagGroup,
  InfraTagValue,
} from './types';
import { INFRA_BEHAVIOR_KEYS, EDGE_ONLY_KEYS } from './types';
import { INFRA_TOP_LEVEL_OPTION_SET } from '../directives-registry';
import type { Writable } from '../utils/brand';
import {
  parseEmphasisDirective,
  highlightPathWarnings,
} from '../utils/emphasis';
import { resolveInfraHighlight } from './highlight';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';

// ============================================================
// Regex patterns
// ============================================================

// Connection: -label-> Target  or  -> Target  (pipe metadata handled by extractPipeMetadata)
const CONNECTION_RE = /^-(?:([^-].*?))?->\s*(.+?)(?<!\s)\s*$/;

// Simple connection shorthand: -> Target (no label, no dash prefix needed for edge)
const SIMPLE_CONNECTION_RE = /^->\s*(.+?)(?<!\s)\s*$/;

// Async connection: ~label~> Target  or  ~> Target
const ASYNC_CONNECTION_RE = /^~(?:([^~].*?))?~>\s*(.+?)(?<!\s)\s*$/;

// Async simple connection shorthand: ~> Target
const ASYNC_SIMPLE_CONNECTION_RE = /^~>\s*(.+?)(?<!\s)\s*$/;

// Deprecated xN fanout suffix (e.g. "x5" at end of line)
const DEPRECATED_FANOUT_RE = /\bx(\d+)\s*$/;

// Group declaration: [Group Name] with optional `as <alias>`, optional bare
// `collapsed` trailing flag (§1.8, decision #48 — canonical collapse
// spelling; case-sensitive lowercase, colon-less so the removed
// `collapsed: true` falls through to the metadata tail and warns), and
// optional metadata (legacy `| ...` or same-line `key: value` per §1.4).
// A colour word may follow the alias (§1.8, #3470); the use site confirms it.
// Capture order: 1=label, 2=alias, 3=colour word, 4=bare collapsed flag,
// 5=metadata tail.
const GROUP_RE =
  /^\[([^\]]+)\]\s*(?:as\s+([a-z][A-Za-z0-9_]{0,11})\s*)?(?:(?!collapsed(?:\s|:|$))([^\s:|]+)(?=\s|$)\s*)?(?:(collapsed)(?!\s*:)\s*)?((?:\|.*)|(?:[a-zA-Z_]\w*\s*:.*))?$/;

// Tag value: `Name` or `Name color` (trailing-token color form). Color is
// extracted via the shared `extractColor` helper at use-site (see
// `dgmo/src/utils/parsing.ts:extractColor`), not via this regex. This regex
// just confirms the line shape is a valid tag value (no reserved sigils).
const TAG_VALUE_RE = /^(\w[\w\s]+?)(?<!\s)\s*$/;

// Component line. Accepts either a quoted name ("name with | : reserved chars")
// or a bare name (multi-word allowed; any non-reserved character, §2.2 and
// decision #87, so `3rd Party`, `Dr. Smith` and `C#/.NET` are nodes; an arrow-led
// line never starts one — BARE_NAME_START). Metadata follows
// after a `|` separator (legacy) or as same-line `key: value` (§1.4).
//
// Named captures: qname (quoted content), uname (bare name), alias (`as <x>`
// postfix), meta (the metadata tail). qname/uname are mutually exclusive.
//
// A component declaration: a quoted display name OR a bare name, an OPTIONAL
// `as <alias>` postfix (alias mirrors peelAlias: letter-led, ≤12 chars), then
// optional same-line metadata. The `as` capture is what makes a quoted name +
// alias parse — `"Web App" as web` — which the bare-name path got for free by
// sweeping the alias into the lazy name group and peeling it later, but the
// quoted path could not reach past the closing quote.
//
// `isa` captures a wrong-language `is a <type>` suffix rather than rejecting
// the line: infra has no such declaration, and the callers hand the suffix to
// `peelInfraDecorations` so the author gets the warning that says so. The bare
// path used to reach that warning by sweeping the suffix into the lazy name
// group; a quoted name fell through to the generic "Unexpected line" instead.
//
// The metadata key admits hyphens (`latency-ms:`) — every infra property is
// spelled that way, and a key the regex could not see left the lazy name group
// swallowing half of it (`Api Gateway latency-`) on the bare path and killed
// the whole match on the quoted one.
const COMPONENT_RE = new RegExp(
  String.raw`^(?:"(?<qname>[^"]+)"|(?<uname>${BARE_NAME_START}[^"|:\[\](){}<>]*?))(?<isa>(?<!\s)\s+is\s+an?\s+[A-Za-z][\w-]*)?(?:(?<!\s)\s+as\s+(?<alias>[a-z][A-Za-z0-9_]{0,11}))?(?<!\s)\s*(?<meta>(?:\|.*)|(?:[a-zA-Z_][\w-]*\s*:.*))?$`,
  'u'
);

// Legacy pipe metadata: | key: value  or  | k1: v1, k2: v2  (comma-separated).
// Kept for transitional back-compat extraction; new same-line metadata
// (§1.4) is preferred and extracted via SAMELINE_META_RE below.
const PIPE_META_RE = /[|,]\s*([\w-]+)\s*:\s*([^|,]+)/g;
// Same-line metadata (post-0.18.0 §1.4): `k: v, k2: v2` after any name
// region — matches a colon-bearing key-value, comma-separated.
// Hyphens are part of the key (`latency-ms`), not a break inside it — reading
// `ms` as the key is how a misplaced property warned about a key nobody wrote.
const SAMELINE_META_RE =
  /(?:^|[\s,])([\w-]+)\s*:\s*([^,]+?)(?<!\s)(?=\s*,|\s*$)/g;

// Property: key: value (colon-separated)
const PROPERTY_RE = /^([\w-]+):\s*(.+)$/;

// Percentage value: 80% or 99.99%
const PERCENT_RE = /^([\d.]+)%$/;

// Range value: N-M (for instances)
const RANGE_RE = /^(\d+)-(\d+)$/;

// Node names that act as the traffic entry point (edge node)
const EDGE_NODE_NAMES = new Set(['edge', 'internet']);

// Known top-level option keys (space-separated, no colon). Derived from the
// single-source directives registry; the anti-drift guard
// (tests/highlight-coverage.test.ts) cross-checks it against the editor sets.
export const INFRA_TOP_LEVEL_OPTIONS: ReadonlySet<string> =
  INFRA_TOP_LEVEL_OPTION_SET;
const TOP_LEVEL_OPTIONS = INFRA_TOP_LEVEL_OPTIONS;

// ============================================================
// Helpers
// ============================================================

/**
 * Give every colorless tag value a deterministic categorical color.
 *
 * The spec is explicit that color is optional — a bare value auto-assigns from
 * the canonical rotation, skipping names already claimed explicitly in the same
 * group. Infra could not use the shared `assignAutoTagColors` because it stores
 * color NAMES (resolved against whichever palette is active at render time)
 * while that helper resolves to hex; the rotation is the same either way.
 *
 * Without this the legend builder, which skips any value with no color, dropped
 * every entry and then dropped the group — a tag group declared without colors
 * disappeared from the diagram with no diagnostic at all.
 */
function assignAutoTagColorNames(groups: ReadonlyArray<InfraTagGroup>): void {
  for (const group of groups) {
    const explicit = new Set(
      group.values
        .filter((v) => v.color !== undefined)
        .map((v) => v.color!.toLowerCase())
    );
    let cursor = 0;
    for (const value of group.values) {
      if (value.color !== undefined) continue;
      while (
        cursor < autoTagColorCycle.length &&
        explicit.has(autoTagColorCycle[cursor]!.toLowerCase())
      ) {
        cursor++;
      }
      // In-bounds by modulo — the cycle wraps once names are exhausted.
      const name = autoTagColorCycle[cursor % autoTagColorCycle.length]!;
      cursor++;
      (value as Writable<InfraTagValue>).color = name;
    }
  }
}

function nodeId(name: string): string {
  return normalizeName(name);
}

function groupId(name: string): string {
  return `[${normalizeName(name)}]`;
}

function parsePropertyValue(raw: string): string | number {
  const pct = raw.match(PERCENT_RE);
  // Capture group 1 in-bounds after successful match.
  if (pct) return parseFloat(pct[1]!);

  const num = parseFloat(raw);
  if (!isNaN(num) && String(num) === raw.trim()) return num;

  return raw.trim();
}

function extractPipeMetadata(rest: string): {
  tags: Record<string, string>;
  clean: string;
  hadPipe: boolean;
} {
  const tags: Record<string, string> = {};
  let clean = rest;
  let match: RegExpExecArray | null;
  const hadPipe = rest.includes('|');
  if (hadPipe) {
    PIPE_META_RE.lastIndex = 0;
    while ((match = PIPE_META_RE.exec(rest)) !== null) {
      tags[match[1]!.trim()] = match[2]!.trim();
      clean = clean.replace(match[0], '');
    }
    return { tags, clean: clean.trim(), hadPipe: true };
  }
  // §1.4 same-line metadata: no pipe, but `key: value, key2: value2`
  // may follow the name. Extract from right-to-left so the leftmost
  // name region is preserved as `clean`.
  SAMELINE_META_RE.lastIndex = 0;
  let firstMatchIdx = -1;
  while ((match = SAMELINE_META_RE.exec(rest)) !== null) {
    tags[match[1]!.trim()] = match[2]!.trim();
    if (firstMatchIdx === -1) firstMatchIdx = match.index;
  }
  if (firstMatchIdx >= 0) {
    clean = rest.substring(0, firstMatchIdx).trim();
  }
  return { tags, clean: clean.trim(), hadPipe: false };
}

// Detect unparsed pipe metadata left in a target name after extractPipeMetadata.
// Common case: `split 100%` without a colon isn't picked up by PIPE_META_RE.
const UNPARSED_SPLIT_RE = /\bsplit\s+(\d+)%/;

function warnUnparsedPipeMeta(
  targetName: string,
  lineNumber: number,
  warnFn: (line: number, message: string) => void
): void {
  if (!targetName.includes('|')) return;
  const splitMatch = targetName.match(UNPARSED_SPLIT_RE);
  if (splitMatch) {
    warnFn(
      lineNumber,
      `'split ${splitMatch[1]}%' needs a colon — use 'split: ${splitMatch[1]}%'`
    );
  } else {
    warnFn(
      lineNumber,
      `Unparsed pipe metadata in target — pipe values use 'key: value' syntax`
    );
  }
}

// ============================================================
// Parser
// ============================================================

/** Tag treatments infra draws on a component (#2965): bold, faded, struck.
 *  Dashed is refused: a dashed border already means an open circuit breaker. */
const INFRA_TREATMENTS = treatmentRules('infra', ['bold', 'faded', 'struck'], {
  dashed: 'a dashed component border already means its circuit breaker is open',
});

export function parseInfra(content: string): ParsedInfra {
  return withPaletteLifted(content, (lifted) => parseInfraRaw(lifted));
}

function parseInfraRaw(content: string): ParsedInfra {
  const lines = content.split('\n');
  const options: Record<string, string> = {};
  let activeTagLine = 0;
  const result: Writable<ParsedInfra> = {
    type: 'infra',
    title: null,
    titleLineNumber: null,
    direction: 'LR',
    nodes: [],
    edges: [],
    groups: [],
    tagGroups: [],
    options,
    diagnostics: [],
    error: null,
  };

  const nodeMap = new Map<string, Writable<InfraNode>>();
  // Sidecar mutable tag-records, keyed by node id. The same Record object is
  // also referenced from `node.tags`; mutating it here updates both views.
  const nodeMutableTags = new Map<string, Record<string, string>>();

  // Push a description line onto a node. Manages the underlying mutable
  // array and assigns it back so `node.description` stays in sync.
  function pushDescription(node: Writable<InfraNode>, text: string): void {
    const existing = (node.description as string[] | undefined) ?? [];
    existing.push(text);
    node.description = existing;
  }

  // Tag-alias set grows as `tag Name as <x>` groups are parsed.
  const tagAliasSet = new Set<string>();
  const EDGE_PIPE_REGISTRY = {
    keys: new Set(['split', 'fanout', 'timeout-ms', 'retries']),
    tagAliases: new Set<string>(),
  } as const;

  /**
   * Read a connection's pipe metadata: `split`, `fanout`, `timeout-ms`,
   * `retries`. An async `~>` connection never waits on its target, so a
   * timeout or retry count on one is warned about and dropped.
   */
  function parseEdgeMeta(
    tags: Record<string, string>,
    lineNumber: number,
    isAsync: boolean
  ): {
    split: number | null;
    fanout: number | null;
    timeoutMs: number | null;
    retries: number | null;
  } {
    const split = tags['split'] ? parseFloat(tags['split']) : null;
    const fanoutRaw = tags['fanout'] ? parseInt(tags['fanout'], 10) : null;
    if (fanoutRaw !== null && fanoutRaw < 1) {
      warn(
        lineNumber,
        `Fan-out multiplier must be at least 1 (got fanout: ${fanoutRaw}). Ignoring.`
      );
    }
    const fanout = fanoutRaw !== null && fanoutRaw >= 1 ? fanoutRaw : null;

    let timeoutMs: number | null = null;
    let retries: number | null = null;
    const rawTimeout = tags['timeout-ms'];
    const rawRetries = tags['retries'];
    if (isAsync) {
      for (const [key, raw] of [
        ['timeout-ms', rawTimeout],
        ['retries', rawRetries],
      ] as const) {
        if (raw !== undefined)
          warn(
            lineNumber,
            `'${key}' has no effect on an async '~>' connection — the caller does not wait for it. Ignoring.`
          );
      }
    } else {
      if (rawTimeout !== undefined) {
        const v = Number(rawTimeout);
        if (Number.isFinite(v) && v > 0) timeoutMs = v;
        else
          warn(
            lineNumber,
            `'timeout-ms' must be a number of milliseconds above 0 (got ${rawTimeout}). Ignoring.`
          );
      }
      if (rawRetries !== undefined) {
        const v = Number(rawRetries);
        if (Number.isInteger(v) && v >= 0) retries = v;
        else
          warn(
            lineNumber,
            `'retries' must be a whole number, 0 or more (got ${rawRetries}). Ignoring.`
          );
      }
    }
    return { split, fanout, timeoutMs, retries };
  }

  /**
   * Edge metadata infra does not read (§1.10.2, #3444): warned once per key
   * and dropped from `tags`, so the edge still draws to its target.
   */
  function warnEdgeMeta(tags: Record<string, string>, lineNumber: number) {
    const { dropped, diagnostics } = edgeMetadataWarnings(
      lineNumber,
      'infra',
      tags,
      (k) => EDGE_PIPE_REGISTRY.keys.has(k),
      [...EDGE_PIPE_REGISTRY.keys]
    );
    for (const k of dropped) delete tags[k];
    result.diagnostics.push(...diagnostics);
  }

  // Per-parse alias literal → canonical node id (TD-18). Per C8.
  const nameAliasMap = new AliasRegistry();

  // Infra nodes have no "is a <type>" declaration — capability comes from
  // properties (cache-hit, buffer, drain-rate, …). Strip the suffix if a
  // user wrote it (likely copying from sequence/c4 syntax) and warn (§3.1).
  function peelInfraDecorations(
    rawName: string,
    lineNumber: number
  ): { label: string; alias?: string } {
    const peeled = peelAsAlias(rawName.trim());
    const isA = peelIsASuffix(
      peeled.head,
      'infra',
      lineNumber,
      'An infra node takes its kind from its properties (cache-hit, buffer, drain-rate, …).'
    );
    if (isA.warning) result.diagnostics.push(isA.warning);
    return {
      label: isA.head,
      ...(peeled.alias !== undefined && { alias: peeled.alias }),
    };
  }

  /**
   * A node property written on the declaration line instead of indented
   * under it (§4.3). Drop it from the tag bag — a property is not a tag —
   * and say where it belongs, rather than reporting it as unknown metadata.
   */
  function warnMisplacedProperties(
    tags: Record<string, string>,
    label: string,
    lineNumber: number
  ): void {
    for (const key of Object.keys(tags)) {
      if (!INFRA_BEHAVIOR_KEYS.has(key) && !EDGE_ONLY_KEYS.has(key)) continue;
      warn(
        lineNumber,
        `'${key}' is a node property — indent it under '${label}' as '${key}: ${tags[key]}', not on the declaration line.`
      );
      delete tags[key];
    }
  }
  /**
   * Resolve a connection-target token. If the token exactly matches a
   * declared alias, return the bound canonical id. Otherwise fall
   * through to the normal `nodeId()` hash.
   */
  function resolveTargetId(rawName: string): string {
    const aliasResolved = nameAliasMap.resolve(rawName.trim());
    if (aliasResolved !== undefined) return aliasResolved;
    return nodeId(rawName);
  }

  // Tracks first-seen display form for each normalized edge-target id.
  // Used to give forward-reference stubs a readable label (e.g. 'CDN'
  // instead of the lowercased internal 'cdn').
  const targetDisplays = new Map<string, string>();
  const rememberTargetDisplay = (key: string, display: string): void => {
    if (!targetDisplays.has(key)) targetDisplays.set(key, display.trim());
  };

  const setError = (line: number, message: string) => {
    const diag = makeDgmoError(line, message);
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  const warn = (line: number, message: string, code?: string) => {
    result.diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };

  const unreadable = (line: number, text: string, expected: string): void => {
    // A flat `A -> B` (§1.7): infra arrows are indented under their source.
    const diag =
      flatArrow(line, text, 'node', 'infra') ??
      unrecognizedLine(line, text, { expected });
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  // A component line inside a group: the node it declares, with the group's
  // metadata cascaded into its tags (node-level metadata overrides).
  function declareGroupedComponent(
    groups: Record<string, string | undefined>,
    lineNumber: number,
    group: Writable<InfraGroup>
  ): Writable<InfraNode> {
    const { qname, uname, isa, alias: asAlias, meta } = groups;
    // The `is a <type>` suffix rides back onto the name so the peeler can
    // warn about it — infra has no such declaration on either path.
    const rawName = ((qname ?? uname ?? '') + (isa ?? '')).trim();
    const peeled = peelInfraDecorations(rawName, lineNumber);
    const name = peeled.label;
    const alias = asAlias ?? peeled.alias;
    const rest = meta ?? '';
    const { tags: nodeTags } = extractPipeMetadata(rest);
    warnMisplacedProperties(nodeTags, name, lineNumber);
    warnUnknownMetaKeys(
      nodeTags,
      withTagAliases(INFRA_REGISTRY, tagAliasSet),
      (msg, code) => warn(lineNumber, msg, code)
    );
    // A bare reference line may be an alias for an already-declared node
    // (its label-slug differs from the alias, e.g. "Web App" as web). Resolve
    // through the alias map first so an edge-source/reference merges into
    // that node instead of spawning a duplicate stub.
    const id = nameAliasMap.resolve(name) ?? nodeId(name);
    if (alias) nameAliasMap.declare(alias, id, lineNumber);
    nameAliasMap.noteCanonical(id, lineNumber);
    const tags: Record<string, string> = group.metadata
      ? { ...group.metadata, ...nodeTags }
      : nodeTags;
    nodeMutableTags.set(id, tags);
    return {
      id,
      label: name,
      properties: [],
      groupId: group.id,
      tags,
      isEdge: false,
      lineNumber,
    };
  }

  // Track parser state
  let currentNode: Writable<InfraNode> | null = null;
  let currentGroup: Writable<InfraGroup> | null = null;
  let currentTagGroup: Writable<InfraTagGroup> | null = null;
  let baseIndent = 0; // indent of the current component line
  // The `infra [Title]` declaration is only legal on the first content line.
  // parseFirstLine() must run ONCE, there — otherwise a later bare node line
  // whose name is a chart-type keyword (e.g. an edge-block header `timeline`)
  // is mis-read as a nested chart declaration and the parse aborts.
  let firstLineConsumed = false;

  function finishCurrentNode() {
    if (!currentNode) return;
    const key = currentNode.id;
    const existing = nodeMap.get(key);
    if (existing) {
      const incomingDisplay = displayName(currentNode.label);
      const existingDisplay = displayName(existing.label);
      // A bare reference line that is a declared alias of `existing` (e.g. an
      // edge-block header `web` for a node `"Web App" as web`) is an intentional
      // pointer, not a near-duplicate name — don't flag it as a case/whitespace
      // typo. Genuine collisions (no matching alias) still warn.
      const isAliasRef = nameAliasMap.lookup(currentNode.label) === key;
      if (incomingDisplay !== existingDisplay && !isAliasRef) {
        result.diagnostics.push(
          makeDgmoError(
            currentNode.lineNumber,
            nameMergedMessage({
              incomingDisplay,
              incomingLine: currentNode.lineNumber,
              existingDisplay,
              existingLine: existing.lineNumber,
            }),
            'warning',
            NAME_DIAGNOSTIC_CODES.NAME_MERGED
          )
        );
      }
      currentNode = null;
      return;
    }
    // Validate mutual exclusion: concurrency vs instances/max-rps
    const keys = new Set(currentNode.properties.map((p) => p.key));
    if (
      keys.has('concurrency') &&
      (keys.has('instances') || keys.has('max-rps'))
    ) {
      const conflicting = [
        keys.has('instances') ? 'instances' : '',
        keys.has('max-rps') ? 'max-rps' : '',
      ]
        .filter(Boolean)
        .join(', ');
      warn(
        currentNode.lineNumber,
        `'concurrency' (serverless) is mutually exclusive with ${conflicting}. Serverless nodes scale via concurrency, not instances.`
      );
    }
    // Validate mutual exclusion: buffer (queue) vs max-rps (service)
    if (keys.has('buffer') && keys.has('max-rps')) {
      warn(
        currentNode.lineNumber,
        `'buffer' (queue) and 'max-rps' (service) represent different capacity models. A queue buffers messages; a service processes them.`
      );
    }
    nodeMap.set(key, currentNode);
    result.nodes.push(currentNode);
    currentNode = null;
  }

  function finishCurrentTagGroup() {
    if (currentTagGroup) {
      result.tagGroups.push(currentTagGroup);
    }
    currentTagGroup = null;
  }

  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const raw = lines[i]!;
    const lineNumber = i + 1;
    nameAliasMap.at(lineNumber);
    const trimmed = raw.trim();
    const indent = measureIndent(raw);

    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith('//')) continue;

    // Skip markdown section headers
    if (/^#{2,}\s+/.test(trimmed)) continue;

    // ---- Top-level metadata (no indent) ----
    if (indent === 0) {
      // Close any open blocks
      if (indent === 0 && currentNode && !trimmed.startsWith('-')) {
        finishCurrentNode();
      }

      // First line: `infra [Title]` or legacy `chart: infra` — only ever
      // attempted on the first content line (see firstLineConsumed). A node or
      // alias named like a chart type elsewhere is a normal node, not a redecl.
      if (!firstLineConsumed) {
        firstLineConsumed = true;
        const firstLineResult = parseFirstLine(trimmed);
        if (firstLineResult) {
          if (firstLineResult.chartType !== 'infra') {
            setError(
              lineNumber,
              `Expected chart type 'infra', got '${firstLineResult.chartType}'`
            );
          }
          if (firstLineResult.title) {
            result.title = firstLineResult.title;
            result.titleLineNumber = lineNumber;
          }
          continue;
        }
      }

      // `highlight A -> B` story view (#2041), lowercase at column 0.
      if (/^highlight(\s|$)/.test(trimmed)) {
        const hl = parseEmphasisDirective(trimmed, lineNumber);
        if (hl?.kind === 'highlight') {
          result.emphasis = hl;
          continue;
        }
      }

      // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
      if (parseChartFrameLine(result, raw, lineNumber, result.diagnostics)) {
        continue;
      }

      // direction-lr / direction-tb — bare booleans (§1.9, last one wins;
      // direction-lr restates the LR default)
      const dirBool = trimmed.match(/^direction-(lr|tb)$/);
      if (dirBool) {
        result.direction = dirBool[1]!.toUpperCase() as 'LR' | 'TB';
        continue;
      }
      // The removed key+value `direction LR` (#3430).
      const removedDir = removedDirectionWarning(trimmed, lineNumber);
      if (removedDir) {
        result.diagnostics.push(removedDir);
        continue;
      }

      if (trimmed === 'animate' || trimmed === 'no-animate') {
        warn(
          lineNumber,
          '"animate" / "no-animate" have been removed — animation is controlled by the rendering context.'
        );
        continue;
      }

      if (tryParseSharedOption(trimmed, options)) {
        continue;
      }

      // Top-level options: `key value` (space-separated, no colon)
      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      // Capture groups 1 & 2 in-bounds after successful match.
      if (optMatch && TOP_LEVEL_OPTIONS.has(optMatch[1]!.toLowerCase())) {
        options[optMatch[1]!.toLowerCase()] = optMatch[2]!.trim();
        if (optMatch[1]!.toLowerCase() === 'active-tag') {
          activeTagLine = lineNumber;
        }
        continue;
      }

      // Tag group: `tag Name as <alias>` (via shared matchTagBlockHeading)
      const tagMatch = matchTagBlockHeading(trimmed);
      if (tagMatch) {
        finishCurrentNode();
        finishCurrentTagGroup();
        if (tagMatch.alias) tagAliasSet.add(normalizeName(tagMatch.alias));
        currentTagGroup = {
          name: tagMatch.name,
          alias: tagMatch.alias ?? null,
          values: [],
          lineNumber,
        };
        continue;
      }

      // [Group Name] [as <alias>] [| t: Engineering] — TD-18 native `as` postfix
      let groupMatch = trimmed.match(GROUP_RE);
      // The word after `]` must be a colour, written right or wrong (§1.8).
      let groupColorName: string | undefined;
      if (groupMatch?.[3] !== undefined) {
        const colorDiags: DgmoError[] = [];
        const peel = peelGroupColor(groupMatch[3], lineNumber, colorDiags);
        if (peel.colorName !== undefined || colorDiags.length > 0) {
          groupColorName = peel.colorName;
          result.diagnostics.push(...colorDiags);
        } else {
          groupMatch = null;
        }
      }
      if (groupMatch) {
        finishCurrentNode();
        finishCurrentTagGroup();
        // Capture group 1 in-bounds after successful match.
        const gLabel = groupMatch[1]!.trim();
        const groupAlias = groupMatch[2];
        const gId = groupId(gLabel);
        if (groupAlias) nameAliasMap.declare(groupAlias, gId, lineNumber);
        nameAliasMap.noteCanonical(gId, lineNumber);
        // Canonical bare `collapsed` trailing flag (capture 4).
        const groupCollapsed = groupMatch[4] !== undefined;
        const groupMeta = groupMatch[5]
          ? extractPipeMetadata(groupMatch[5]).tags
          : undefined;
        if (groupMeta) {
          // The removed same-line `collapsed: true` (#3430): warn and drop it
          // so it doesn't cascade into child node tags.
          if (groupMeta['collapsed'] !== undefined) {
            result.diagnostics.push(
              removedCollapsedWarning(groupMeta['collapsed'], lineNumber)
            );
            delete groupMeta['collapsed'];
          }
          warnUnknownMetaKeys(
            groupMeta,
            withTagAliases(INFRA_REGISTRY, tagAliasSet),
            (msg, code) => warn(lineNumber, msg, code)
          );
        }
        const hasMeta = groupMeta && Object.keys(groupMeta).length > 0;
        const newGroup: Writable<InfraGroup> = {
          id: gId,
          label: gLabel,
          ...(hasMeta && { metadata: groupMeta }),
          ...(groupColorName !== undefined && { color: groupColorName }),
          ...(groupCollapsed && { collapsed: true }),
          lineNumber,
        };
        currentGroup = newGroup;
        result.groups.push(newGroup);
        continue;
      }

      // Component at top level (no indent) — supports `as` postfix
      const compMatch = trimmed.match(COMPONENT_RE);
      if (compMatch) {
        finishCurrentNode();
        finishCurrentTagGroup();

        const { qname, uname, isa, alias: asAlias, meta } = compMatch.groups!;
        // The `is a <type>` suffix rides back onto the name so the peeler can
        // warn about it — infra has no such declaration on either path.
        const rawName = ((qname ?? uname ?? '') + (isa ?? '')).trim();
        const peeled = peelInfraDecorations(rawName, lineNumber);
        const name = peeled.label;
        // Explicit `as` capture wins; fall back to an alias the peeler split out
        // of a bare name (and the quoted-literal `"Foo as bar"` legacy case).
        const alias = asAlias ?? peeled.alias;
        const rest = meta ?? '';
        const { tags } = extractPipeMetadata(rest);
        warnMisplacedProperties(tags, name, lineNumber);
        warnUnknownMetaKeys(
          tags,
          withTagAliases(INFRA_REGISTRY, tagAliasSet),
          (msg, code) => warn(lineNumber, msg, code)
        );
        // A bare reference line may be an alias for an already-declared node
        // (its label-slug differs from the alias, e.g. "Web App" as web). Resolve
        // through the alias map first so an edge-source/reference merges into
        // that node instead of spawning a duplicate stub.
        const id = nameAliasMap.resolve(name) ?? nodeId(name);
        if (alias) nameAliasMap.declare(alias, id, lineNumber);
        nameAliasMap.noteCanonical(id, lineNumber);
        const isEdge = EDGE_NODE_NAMES.has(id.toLowerCase());

        currentNode = {
          id,
          label: name,
          properties: [],
          groupId: null,
          tags,
          isEdge,
          lineNumber,
        };
        nodeMutableTags.set(id, tags);
        currentGroup = null;
        baseIndent = 0;
        continue;
      }
    }

    // ---- Indented lines ----

    // Tag value inside tag group — first value is the default unless another is marked `default`
    if (currentTagGroup && indent > 0) {
      const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
      // Trailing-token color (universal rule, §1.5): peel off a lowercase
      // recognized color word from the end of the line. Downstream stores
      // the raw color NAME (not the palette hex) so the renderer can resolve
      // against whichever theme/palette is active at render time.
      const lastSpaceIdx = cleanEntry.lastIndexOf(' ');
      let valueName = cleanEntry;
      let rawColor: string | undefined;
      if (lastSpaceIdx > 0) {
        const trailing = cleanEntry.substring(lastSpaceIdx + 1);
        if (isRecognizedColorName(trailing)) {
          rawColor = trailing;
          valueName = cleanEntry.substring(0, lastSpaceIdx).trimEnd();
        }
      }
      // §2.2 quoting is what lets a value carry a reserved character. Peel
      // AFTER the trailing-color scan above — the closing quote is what keeps
      // a color word inside the value — and before the shape check below,
      // which admits only bare words. The assignment side peels already, so
      // an unpeeled declaration would fail to match its own use.
      const peel = peelTagTreatments(
        valueName,
        INFRA_TREATMENTS.accepted,
        INFRA_TREATMENTS.refusal,
        result.diagnostics,
        lineNumber
      );
      valueName = peel.label;
      const peeledValue = peelQuotedName(valueName);
      const wasQuoted = peeledValue !== valueName;
      valueName = peeledValue;
      const tvMatch = valueName.match(TAG_VALUE_RE);
      if (wasQuoted || tvMatch || /^\w+$/.test(valueName)) {
        currentTagGroup.values.push({
          name: valueName,
          ...(rawColor !== undefined && { color: rawColor }),
          ...(peel.treatments.length > 0 && { treatments: peel.treatments }),
        });
        if (isDefault) {
          currentTagGroup.defaultValue = valueName;
        } else if (currentTagGroup.values.length === 1) {
          currentTagGroup.defaultValue = valueName;
        }
        continue;
      }
      warn(
        lineNumber,
        `Invalid tag value '${trimmed}' in tag group '${currentTagGroup.name}' — a value is a bare word with an optional trailing color (e.g. 'Production red'); no ':' or '|'.`
      );
      continue;
    }

    // §1.8 (#3468): infra groups do not nest. An indented `[Group]` inside a
    // group is not opened; the components under it stay in the group it sits
    // in.
    if (
      currentGroup &&
      indent > 0 &&
      !(currentNode && indent > baseIndent) &&
      GROUP_RE.test(trimmed)
    ) {
      finishCurrentNode();
      finishCurrentTagGroup();
      result.diagnostics.push(
        groupNestingUnsupported(
          lineNumber,
          trimmed.slice(1, trimmed.indexOf(']')).trim(),
          currentGroup.label,
          'infra groups'
        )
      );
      continue;
    }

    // Inside a [Group] but no current node — group properties or component declaration
    if (currentGroup && !currentNode && indent > 0) {
      // Group-level properties (instances, collapsed)
      const propMatch = trimmed.match(PROPERTY_RE);
      if (propMatch) {
        // Capture groups 1 & 2 in-bounds after successful match.
        const key = propMatch[1]!.toLowerCase();
        const val = propMatch[2]!.trim();
        if (key === 'instances') {
          const rangeM = val.match(RANGE_RE);
          if (rangeM) {
            currentGroup.instances = val;
          } else {
            const num = parseInt(val, 10);
            if (!isNaN(num)) currentGroup.instances = num;
          }
          continue;
        }
        if (key === 'collapsed') {
          result.diagnostics.push(
            removedCollapsedWarning(val, lineNumber, true)
          );
          continue;
        }
        // Fall through to component matching — could be a component name
        // that happens to match PROPERTY_RE (e.g., "MyService: v2")
      }

      // The removed space-form group properties (#3430): `instances N` names
      // `instances: N`; `collapsed true` names the bare group-line flag.
      // Value shapes are matched tightly so a component named e.g.
      // "instances tracker" still falls through to the component branch.
      const spacePropMatch = trimmed.match(
        /^(instances|collapsed)\s+(\S+)\s*$/
      );
      if (spacePropMatch) {
        const key = spacePropMatch[1]!;
        const val = spacePropMatch[2]!;
        if (key === 'instances' && (RANGE_RE.test(val) || /^\d+$/.test(val))) {
          result.diagnostics.push(
            removedSpellingWarning(trimmed, lineNumber, {
              suggestion: `instances: ${val}`,
            })
          );
          continue;
        }
        if (key === 'collapsed' && /^(true|false)$/i.test(val)) {
          result.diagnostics.push(
            removedCollapsedWarning(val, lineNumber, true)
          );
          continue;
        }
        // Anything else falls through to component matching.
      }

      const compMatch = trimmed.match(COMPONENT_RE);
      if (compMatch) {
        finishCurrentTagGroup();
        currentNode = declareGroupedComponent(
          compMatch.groups!,
          lineNumber,
          currentGroup
        );
        baseIndent = indent;
        continue;
      }
    }

    // Inside a component block — properties and connections
    if (currentNode && indent > baseIndent) {
      // Detect deprecated xN fanout syntax
      const deprecatedFanout = trimmed.match(DEPRECATED_FANOUT_RE);
      if (
        deprecatedFanout &&
        (trimmed.startsWith('->') ||
          trimmed.startsWith('-') ||
          trimmed.startsWith('~'))
      ) {
        const n = deprecatedFanout[1];
        setError(
          lineNumber,
          `'x${n}' fanout syntax is no longer supported — use 'fanout: ${n}' instead`
        );
        continue;
      }

      // One arrow per line (§1.7): `-> A -> B` would be a node "A -> B".
      if (/^[-~]/.test(trimmed) && isChainedArrowLine(trimmed)) {
        const diag = chainedArrows(lineNumber, trimmed, 'infra');
        result.diagnostics.push(diag);
        result.error ??= formatDgmoError(diag);
        continue;
      }

      // Async simple connection: ~> Target
      const asyncSimpleConn = trimmed.match(ASYNC_SIMPLE_CONNECTION_RE);
      if (asyncSimpleConn) {
        // Capture group 1 in-bounds after successful match.
        const targetRaw = asyncSimpleConn[1]!.trim();
        const pipeMeta = extractPipeMetadata(targetRaw);
        const targetName = pipeMeta.clean || targetRaw;
        warnUnparsedPipeMeta(targetName, lineNumber, warn);
        warnEdgeMeta(pipeMeta.tags, lineNumber);
        const { split, fanout, timeoutMs, retries } = parseEdgeMeta(
          pipeMeta.tags,
          lineNumber,
          true
        );
        const targetIdAsync = resolveTargetId(targetName);
        rememberTargetDisplay(targetIdAsync, targetName);
        result.edges.push({
          sourceId: currentNode.id,
          targetId: targetIdAsync,
          label: '',
          async: true,
          split,
          fanout,
          timeoutMs,
          retries,
          lineNumber,
        });
        continue;
      }

      // Async labeled connection: ~label~> Target
      const asyncConnMatch = trimmed.match(ASYNC_CONNECTION_RE);
      if (asyncConnMatch) {
        const rawLabel = asyncConnMatch[1] ?? '';
        const labelResult = parseInArrowLabel(rawLabel, lineNumber);
        result.diagnostics.push(...labelResult.diagnostics);
        const label = labelResult.label ?? '';
        // Capture group 2 in-bounds after successful match.
        const targetRaw = asyncConnMatch[2]!.trim();
        const pipeMeta = extractPipeMetadata(targetRaw);
        const targetName = pipeMeta.clean || targetRaw;
        warnUnparsedPipeMeta(targetName, lineNumber, warn);
        warnEdgeMeta(pipeMeta.tags, lineNumber);
        const { split, fanout, timeoutMs, retries } = parseEdgeMeta(
          pipeMeta.tags,
          lineNumber,
          true
        );

        let targetId: string;
        const targetGroupMatch = targetName.match(/^\[([^\]]+)\]/);
        if (targetGroupMatch) {
          // Capture group 1 in-bounds after successful match.
          targetId = groupId(targetGroupMatch[1]!);
          rememberTargetDisplay(targetId, `[${targetGroupMatch[1]}]`);
        } else {
          targetId = resolveTargetId(targetName);
          rememberTargetDisplay(targetId, targetName);
        }

        result.edges.push({
          sourceId: currentNode.id,
          targetId,
          label,
          async: true,
          split,
          fanout,
          timeoutMs,
          retries,
          lineNumber,
        });
        continue;
      }

      // Simple connection: -> Target  or  -> Target | fanout: 5
      const simpleConn = trimmed.match(SIMPLE_CONNECTION_RE);
      if (simpleConn) {
        // Capture group 1 in-bounds after successful match.
        const targetRaw = simpleConn[1]!.trim();
        const pipeMeta = extractPipeMetadata(targetRaw);
        const targetName = pipeMeta.clean || targetRaw;
        warnUnparsedPipeMeta(targetName, lineNumber, warn);
        warnEdgeMeta(pipeMeta.tags, lineNumber);
        const { split, fanout, timeoutMs, retries } = parseEdgeMeta(
          pipeMeta.tags,
          lineNumber,
          false
        );
        const targetIdSimple = resolveTargetId(targetName);
        rememberTargetDisplay(targetIdSimple, targetName);
        result.edges.push({
          sourceId: currentNode.id,
          targetId: targetIdSimple,
          label: '',
          async: false,
          split,
          fanout,
          timeoutMs,
          retries,
          lineNumber,
        });
        continue;
      }

      // Labeled connection: -label-> Target | split: N%, fanout: 3
      const connMatch = trimmed.match(CONNECTION_RE);
      if (connMatch) {
        const rawLabel = connMatch[1] ?? '';
        const labelResult = parseInArrowLabel(rawLabel, lineNumber);
        result.diagnostics.push(...labelResult.diagnostics);
        const label = labelResult.label ?? '';
        // Capture group 2 in-bounds after successful match.
        const targetRaw = connMatch[2]!.trim();
        const pipeMeta = extractPipeMetadata(targetRaw);
        const targetName = pipeMeta.clean || targetRaw;
        warnUnparsedPipeMeta(targetName, lineNumber, warn);
        warnEdgeMeta(pipeMeta.tags, lineNumber);
        const { split, fanout, timeoutMs, retries } = parseEdgeMeta(
          pipeMeta.tags,
          lineNumber,
          false
        );

        // Target might be a group ref like [API Pods] or an alias literal.
        let targetId: string;
        const targetGroupMatch = targetName.match(/^\[([^\]]+)\]/);
        if (targetGroupMatch) {
          // Capture group 1 in-bounds after successful match.
          targetId = groupId(targetGroupMatch[1]!);
          rememberTargetDisplay(targetId, `[${targetGroupMatch[1]}]`);
        } else {
          targetId = resolveTargetId(targetName);
          rememberTargetDisplay(targetId, targetName);
        }

        result.edges.push({
          sourceId: currentNode.id,
          targetId,
          label,
          async: false,
          split,
          fanout,
          timeoutMs,
          retries,
          lineNumber,
        });
        continue;
      }

      // Empty description (no value) — silently skip rather than emitting "Unexpected line"
      if (/^description\s*:?\s*$/i.test(trimmed)) continue;

      // Property: key: value
      const propMatch = trimmed.match(PROPERTY_RE);
      if (propMatch) {
        // Capture groups 1 & 2 in-bounds after successful match.
        const key = propMatch[1]!.toLowerCase();
        const rawVal = propMatch[2]!.trim();

        // description is display metadata, not a behavior key; silently ignored on edge nodes.
        // Single-line only — no length enforcement, but keep it short for legibility.
        if (key === 'description' && currentNode) {
          if (!currentNode.isEdge) {
            pushDescription(currentNode, rawVal);
          }
          continue;
        }

        // Indented tag assignment — `t: Edge` on its own line, the indented twin
        // of same-line `Name t: Edge`. A tag alias is neither a behavior property
        // nor 'description', so without this it falls through to the unknown-key
        // path and is mis-collected as description text, silently dropping the
        // node's tier. currentNode.tags is the same object held in
        // nodeMutableTags, so a direct assign is enough.
        if (currentNode && tagAliasSet.has(normalizeName(key))) {
          const mut = nodeMutableTags.get(currentNode.id);
          if (mut) mut[tagAttrKey(key)] = rawVal;
          continue;
        }

        // Unknown keys: decide between property typo warning vs description collection.
        // Heuristic: if the key looks like a plausible property (alphanumeric-hyphen, close
        // match to a known key, or the value looks numeric/percentage), warn as typo.
        // Otherwise treat the whole line as description text.
        if (!INFRA_BEHAVIOR_KEYS.has(key) && !EDGE_ONLY_KEYS.has(key)) {
          const allKeys = [...INFRA_BEHAVIOR_KEYS, ...EDGE_ONLY_KEYS];
          const hint = suggest(key, allKeys);
          const valueLooksNumeric = /^[\d.]+%?$/.test(rawVal);
          if (hint || valueLooksNumeric) {
            // Likely a typo — warn
            let msg = `Unknown infra property '${key}'.`;
            if (hint) msg += ` ${hint}`;
            else
              msg +=
                ` Properties are colon-keyed 'key: value' from the known schema` +
                ` (e.g. latency-ms, max-rps, cache-hit, instances, concurrency).`;
            warn(lineNumber, msg);
          } else if (!currentNode.isEdge) {
            // Likely prose — collect as description
            pushDescription(currentNode, trimmed);
            continue;
          }
          continue;
        }

        // Validate edge-only keys
        if (EDGE_ONLY_KEYS.has(key) && !currentNode.isEdge) {
          warn(
            lineNumber,
            `Property '${key}' belongs on the entry point — declare it indented under an 'internet' or 'edge' node, not on '${currentNode.label}'.`
          );
        }

        const value = parsePropertyValue(rawVal);
        currentNode.properties.push({ key, value, lineNumber });
        continue;
      }

      // Indented line inside a component: only the `description` keyword
      // attaches as a description; a bare prose line is no longer auto-promoted.
      const descResult = tryStripDescriptionKeyword(trimmed);
      if (descResult.isKeyword && !descResult.needsColon) {
        if (currentNode.isEdge) {
          // description on edge nodes is silently ignored
          continue;
        }
        pushDescription(currentNode, descResult.text);
        continue;
      }
      unreadable(
        lineNumber,
        trimmed,
        `Inside component '${currentNode.label}', expected a property (key: value), connection (-> Target), or a description (description: text).`
      );
      continue;
    }

    // Component inside group (same indent as group children)
    if (currentGroup && indent > 0) {
      finishCurrentNode();

      const compMatch = trimmed.match(COMPONENT_RE);
      if (compMatch) {
        currentNode = declareGroupedComponent(
          compMatch.groups!,
          lineNumber,
          currentGroup
        );
        baseIndent = indent;
        continue;
      }
    }

    // If we reach here and indent is 0, try as a top-level component
    if (indent === 0) {
      const compMatch = trimmed.match(COMPONENT_RE);
      if (compMatch) {
        finishCurrentNode();
        finishCurrentTagGroup();
        currentGroup = null;

        const { qname, uname, isa, alias: asAlias, meta } = compMatch.groups!;
        // The `is a <type>` suffix rides back onto the name so the peeler can
        // warn about it — infra has no such declaration on either path.
        const rawName = ((qname ?? uname ?? '') + (isa ?? '')).trim();
        const peeled = peelInfraDecorations(rawName, lineNumber);
        const name = peeled.label;
        const alias = asAlias ?? peeled.alias;
        const rest = meta ?? '';
        const { tags } = extractPipeMetadata(rest);
        warnMisplacedProperties(tags, name, lineNumber);
        warnUnknownMetaKeys(
          tags,
          withTagAliases(INFRA_REGISTRY, tagAliasSet),
          (msg, code) => warn(lineNumber, msg, code)
        );
        // A bare reference line may be an alias for an already-declared node
        // (its label-slug differs from the alias, e.g. "Web App" as web). Resolve
        // through the alias map first so an edge-source/reference merges into
        // that node instead of spawning a duplicate stub.
        const id = nameAliasMap.resolve(name) ?? nodeId(name);
        if (alias) nameAliasMap.declare(alias, id, lineNumber);
        nameAliasMap.noteCanonical(id, lineNumber);

        currentNode = {
          id,
          label: name,
          properties: [],
          groupId: null,
          tags,
          isEdge: EDGE_NODE_NAMES.has(id.toLowerCase()),
          lineNumber,
        };
        nodeMutableTags.set(id, tags);
        baseIndent = 0;
        continue;
      }
    }

    // Catch-all: nothing matched this line
    unreadable(
      lineNumber,
      trimmed,
      currentGroup
        ? `Inside a group, indent a component name under the '[Group]'.`
        : `Expected a node ('Api Gateway'), a group ('[Backend]'), a tag group ('tag Tier as t'), or an option ('default-rps 100'); node properties go indented under a node as 'key: value'.`
    );
  }

  // Flush last open blocks
  finishCurrentNode();
  finishCurrentTagGroup();

  // Ensure referenced targets exist (create stub nodes for forward references)
  for (const edge of result.edges) {
    if (!nodeMap.has(edge.targetId)) {
      // Check if target is a group
      const isGroup = result.groups.some((g) => g.id === edge.targetId);
      if (!isGroup) {
        // Create a stub node for forward-referenced targets. Display label
        // recovers the user's first-seen casing so the rendered SVG shows
        // 'CDN' instead of the lowercased internal id.
        const stubDisplay = targetDisplays.get(edge.targetId) ?? edge.targetId;
        const stubTags: Record<string, string> = {};
        const stub: Writable<InfraNode> = {
          id: edge.targetId,
          label: stubDisplay,
          properties: [],
          groupId: null,
          tags: stubTags,
          isEdge: false,
          lineNumber: edge.lineNumber,
        };
        // stub.id is edge.targetId, already-normalized via nodeId() at edge construction
        // eslint-disable-next-line name-normalize/required-at-insertion
        nodeMap.set(stub.id, stub);
        result.nodes.push(stub);
        nodeMutableTags.set(stub.id, stubTags);
      }
    }
  }

  // A tag value is stored under the GROUP's slug, never the alias the author
  // typed to apply it — the alias is input spelling, the group is the thing
  // being named. The renderer stamps `data-tag-<key>` straight off this bag,
  // and the legend marks the active group as `data-legend-active="<group>"`,
  // so keying it by alias produced a marker that matched no mark (#249) and
  // left infra the one tag-group chart whose exported legend could not hover.
  // Every other tag-group chart keys its bag this way. The same-line path
  // (`Name f: Edge`) stores the raw key it read, so slug both sides.
  for (const tg of result.tagGroups) {
    const groupKey = tagAttrKey(tg.name);
    const applied = new Set([groupKey]);
    if (tg.alias) applied.add(tagAttrKey(tg.alias));
    for (const node of result.nodes) {
      const tags = nodeMutableTags.get(node.id);
      if (!tags) continue;
      for (const key of Object.keys(tags)) {
        if (key === groupKey || !applied.has(tagAttrKey(key))) continue;
        tags[groupKey] = tags[key]!;
        delete tags[key];
      }
    }
    // GROUPS need the same slugging, and did not get it until 2026-08-30
    // (#585). This loop walked `result.nodes` alone, so a group authored with
    // the alias (`[Backend] f: Edge`) kept the key `f` while every node was
    // rewritten to `flavor` — and any consumer resolving the group's color by
    // the tag group's own name found nothing on exactly the groups the author
    // had tagged.
    for (const group of result.groups as Writable<InfraGroup>[]) {
      const tags = group.metadata as Record<string, string> | undefined;
      if (!tags) continue;
      for (const key of Object.keys(tags)) {
        if (key === groupKey || !applied.has(tagAttrKey(key))) continue;
        tags[groupKey] = tags[key]!;
        delete tags[key];
      }
    }
  }

  // Inject default tag values into nodes that don't have one
  for (const tg of result.tagGroups) {
    if (!tg.defaultValue) continue;
    const key = tagAttrKey(tg.name);
    for (const node of result.nodes) {
      if (node.isEdge) continue;
      if (!hasOwnKey(node.tags, key)) {
        const tags = nodeMutableTags.get(node.id);
        if (tags) tags[key] = tg.defaultValue;
      }
    }
  }

  assignAutoTagColorNames(result.tagGroups);
  validateTagGroupNames(result.tagGroups, warn, setError);
  const activeTagWarning = activeTagNoMatchMessage(
    options['active-tag'],
    result.tagGroups
  );
  if (activeTagWarning) {
    warn(activeTagLine || 1, activeTagWarning, 'W_ACTIVE_TAG_NO_MATCH');
  }

  // The node limit (#2446): past INFRA_MAX_NODES nothing is drawn. The error
  // sits on the first node past the limit, in source order (a stub node made
  // for a forward reference counts at its edge's line).
  if (result.nodes.length > INFRA_MAX_NODES) {
    const lines = result.nodes.map((n) => n.lineNumber).sort((a, b) => a - b);
    const diag = emit(INFRA_DX.TOO_MANY_NODES, lines[INFRA_MAX_NODES]!, {
      count: result.nodes.length,
    });
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
    return result;
  }

  checkReachability(result);
  checkSplitSums(result);

  if (result.emphasis) {
    const hl = resolveInfraHighlight(result.emphasis, {
      nodes: result.nodes,
      groups: result.groups,
      edges: result.edges,
    });
    for (const msg of highlightPathWarnings({
      active: hl.active,
      litNodes: new Set(),
      litEdges: new Set(),
      unknown: hl.unknown,
    })) {
      warn(result.emphasis.lineNumber, msg);
    }
  }

  // Alias namespace rules (§2A.2) — decidable only once the whole
  // source has been read.
  result.diagnostics.push(...nameAliasMap.finish());

  return result;
}

/**
 * Split lint: the sync edges leaving a node divide that node's request
 * traffic, so when every one of them declares a `split:` the percentages must
 * total 100% — anything else silently mis-states downstream capacity. Async
 * (`~>`) edges are derived streams, not a share of inbound traffic, so they
 * are outside the denominator (mirrors resolveSplits in compute.ts).
 * Partially-declared groups are fine: the remainder is spread evenly over the
 * undeclared edges, and only an over-100% declared sum is reported.
 */
function checkSplitSums(result: Writable<ParsedInfra>): void {
  const outbound = new Map<string, InfraEdge[]>();
  for (const edge of result.edges) {
    if (edge.async) continue;
    const list = outbound.get(edge.sourceId) ?? [];
    list.push(edge);
    // edge.sourceId is already a normalized id from parse time.
    outbound.set(edge.sourceId, list);
  }

  for (const [sourceId, edges] of outbound) {
    if (edges.length <= 1) continue;
    const declared = edges.filter((e) => e.split !== null);
    if (declared.length === 0) continue;

    const sum = declared.reduce((s, e) => s + (e.split ?? 0), 0);
    const allDeclared = declared.length === edges.length;
    // All declared → must be exactly 100. Some declared → only an overflow
    // is wrong; an under-100 sum leaves the remainder for the rest.
    if (allDeclared ? Math.abs(sum - 100) > 0.01 : sum > 100) {
      const label =
        result.nodes.find((n) => n.id === sourceId)?.label ?? sourceId;
      result.diagnostics.push(
        // In-bounds: declared.length > 0 here.
        emit(GRAPH_DX.INFRA_SPLIT_SUM, declared[0]!.lineNumber, {
          label,
          sum: String(Number(sum.toFixed(2))),
        })
      );
    }
  }
}

/**
 * Reachability lint: an infra diagram traces request traffic flowing inward
 * from an `internet`/`edge` entry, so every node must have a directed path
 * back to an entry. A node nothing routes to carries no traffic — it's dead
 * and doesn't belong. Emits `warning`-severity diagnostics (never blocks
 * rendering). Mirrors the compute model: an edge targeting a `[Group]`
 * delivers to all of that group's children.
 */
function checkReachability(result: Writable<ParsedInfra>): void {
  if (result.nodes.length === 0) return;

  const entries = result.nodes.filter((n) => n.isEdge);

  // No entry at all: the rule can't be satisfied. One diagnostic, not N.
  if (entries.length === 0) {
    const line = result.titleLineNumber ?? result.nodes[0]?.lineNumber ?? 1;
    result.diagnostics.push(emit(GRAPH_DX.INFRA_NO_ENTRY, line));
    return;
  }

  // groupId -> child node ids (for expanding edges that target a [Group]).
  const groupChildMap = new Map<string, string[]>();
  for (const node of result.nodes) {
    if (node.groupId) {
      const list = groupChildMap.get(node.groupId) ?? [];
      list.push(node.id);
      // node.groupId is already a normalized id from parse time.
      // eslint-disable-next-line name-normalize/required-at-insertion
      groupChildMap.set(node.groupId, list);
    }
  }

  // Outbound adjacency: an edge to a group reaches every child of that group.
  const outbound = new Map<string, string[]>();
  for (const edge of result.edges) {
    const targets = groupChildMap.get(edge.targetId) ?? [edge.targetId];
    const list = outbound.get(edge.sourceId) ?? [];
    list.push(...targets);
    outbound.set(edge.sourceId, list);
  }

  // BFS from every entry node.
  const reachable = new Set<string>();
  const queue: string[] = [];
  for (const entry of entries) {
    reachable.add(entry.id);
    queue.push(entry.id);
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of outbound.get(current) ?? []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }

  for (const node of result.nodes) {
    if (node.isEdge || reachable.has(node.id)) continue;
    result.diagnostics.push(
      emit(GRAPH_DX.INFRA_UNREACHABLE, node.lineNumber, { label: node.label })
    );
  }
}

// ============================================================
// Symbol extraction (for completion API)
// ============================================================

import type { DiagramSymbols } from '../completion-types';
import { hasOwnKey } from '../utils/own-key';

/**
 * Extract component names (entities) from infra document text.
 * Used by the dgmo completion API for ghost hints and popup completions.
 */
/** Strip ` as <alias>` and ` is a/an <type>` decorations from a node name
 *  so completion suggests the bare identifier the user will reference. */
function stripNodeDecorations(name: string): string {
  let s = name.trim();
  const aliasMatch = s.match(
    /^(.*?)(?<!\s)\s+as\s+[a-z][A-Za-z0-9_]{0,11}\s*$/
  );
  // Capture group 1 in-bounds after successful match.
  if (aliasMatch) s = aliasMatch[1]!.trim();
  const isAMatch = s.match(/^(.*?)(?<!\s)\s+is\s+an?\s+[A-Za-z][\w-]*\s*$/i);
  // Capture group 1 in-bounds after successful match.
  if (isAMatch) s = isAMatch[1]!.trim();
  return s;
}

export function extractSymbols(docText: string): DiagramSymbols {
  const entities: string[] = [];
  const seen = new Set<string>();
  let inMetadata = true;
  let inTagGroup = false;
  for (const rawLine of docText.split('\n')) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const indented = /^\s/.test(rawLine);

    // Metadata phase: skip until first non-metadata root-level line.
    // Metadata includes: `infra [Title]`, `chart: type`, `direction X`, `slo-*`, etc.
    if (inMetadata) {
      if (!indented) {
        // Recognize new-style bare options (`key value`) and old-style (`key: value`)
        const firstLine = parseFirstLine(line);
        if (firstLine) continue; // chart type line
        if (
          /^(?:direction-tb|direction-lr|animate|no-animate|slo-|default-)/.test(
            line
          )
        )
          continue;
        if (/^[a-z-]+\s*:/i.test(line)) continue; // legacy colon options
        inMetadata = false;
      } else {
        continue;
      }
    }

    if (!indented) {
      // Root-level: tag group declaration, group header, or component
      if (/^tag\s/i.test(line)) {
        inTagGroup = true;
        continue;
      }
      if (/^tag\s*:/i.test(line)) {
        inTagGroup = true;
        continue;
      } // legacy
      inTagGroup = false;
      if (/^\[/.test(line)) continue; // [Group] header
      const m = COMPONENT_RE.exec(line);
      if (m) {
        const name = stripNodeDecorations((m[1] ?? m[2] ?? '').trim());
        if (name && !seen.has(name)) {
          seen.add(name);
          entities.push(name);
        }
      }
    } else {
      // Indented: skip tag values, connections, and properties; extract grouped components
      if (inTagGroup) continue;
      if (/^->/.test(line)) continue; // simple connection
      if (/^~>/.test(line)) continue; // async simple connection
      if (/^-[^>]+-?>/.test(line)) continue; // labeled connection
      if (/^~[^~]+~>/.test(line)) continue; // async labeled connection
      if (/^\w[\w-]*\s*:/.test(line)) continue; // property (key: value) legacy
      // New-style property: first token is a known behavior/property key
      // String.split always returns at least one element; line.length > 0 here.
      const firstToken = line.split(/\s/)[0]!.toLowerCase();
      if (
        (INFRA_BEHAVIOR_KEYS.has(firstToken) ||
          EDGE_ONLY_KEYS.has(firstToken) ||
          firstToken === 'description' ||
          firstToken === 'instances' ||
          firstToken === 'collapsed') &&
        /\s/.test(line)
      )
        continue;
      const m = COMPONENT_RE.exec(line);
      if (m) {
        const name = stripNodeDecorations((m[1] ?? m[2] ?? '').trim());
        if (name && !seen.has(name)) {
          seen.add(name);
          entities.push(name);
        }
      }
    }
  }
  return { kind: 'infra', entities };
}
