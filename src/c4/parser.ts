// ============================================================
// C4 Architecture Diagram — Parser
// ============================================================

import type { PaletteColors } from '../palettes';
import { withPaletteLifted } from '../palettes/directive';
import { AliasRegistry } from '../utils/alias-registry';
import {
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import { TAG_DECLARED_AFTER_CONTENT_MESSAGE } from '../diagnostics';
import type { DgmoError } from '../diagnostics';
import { peelGroupColor } from '../colors';
import {
  duplicateName,
  chainedArrows,
  flatArrow,
  isChainedArrowLine,
  readEdgeMetadata,
  undeclaredTarget,
  unrecognizedLine,
  unsupportedArrow,
} from '../language-rule-diagnostics';
import { parseInArrowLabel } from '../utils/arrows';
import { normalizeName } from '../utils/name-normalize';
import type { TagGroup } from '../utils/tag-groups';
import { treatmentRules } from '../utils/tag-treatments';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import {
  matchTagBlockHeading,
  stripDefaultModifier,
  validateTagGroupNames,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  tagAttrKey,
  activeTagNoMatchMessage,
  peelTagTreatments,
} from '../utils/tag-groups';
import { inferParticipantType } from '../sequence/participant-inference';
import {
  measureIndent,
  extractColor,
  splitNameAndMeta,
  parseFirstLine,
  peelQuotedName,
  OPTION_NOCOLON_RE,
  warnUnknownMetaKeys,
  peelAsAlias,
  removedDirectionWarning,
  removedCollapsedWarning,
} from '../utils/parsing';
import { C4_REGISTRY, withTagAliases } from '../utils/reserved-key-registry';
import { tryStripDescriptionKeyword } from '../utils/description-helpers';
import type {
  ParsedC4,
  C4Element,
  C4ElementType,
  C4Shape,
  C4ArrowType,
  C4Relationship,
  C4Group,
  C4DeploymentNode,
  C4LevelView,
} from './types';

// ============================================================
// Regex patterns
// ============================================================

// Group boundary `[Name]` with an optional collapse marker: canonical bare
// `collapsed` trailing flag (§1.8, decision #48; capture 2, case-sensitive
// lowercase) or the removed `collapsed: <val>` metadata (capture 3, #3430:
// warns, folds nothing). Any other
// tail keeps the line out of this regex, preserving prior diagnostics.
const CONTAINER_RE = /^\[([^\]]+)\](?:\s+(collapsed)|\s+collapsed:\s*(\S+))?$/;

// The same boundary carrying a §1.4 same-line metadata tail —
// `[Backend] s: Red` (diagrammo/diagrammo#585). Kept as a SECOND pattern rather
// than loosening the anchor above, because the `$` there is load-bearing: a
// tail that is not metadata must stay out of both patterns so the existing
// unrecognized-line error still fires on it. The tail is accepted only
// when `parseC4MetaTail` finds at least one `key: value` pair.
const CONTAINER_META_RE = /^\[([^\]]+)\]\s+(.+)$/;

/** Matches element declarations: `person Name`, `system Name | k: v` */
const ELEMENT_RE = /^(person|system|container|component)\s+(.+)$/i;

/** Matches `is a <shape>` in the element name portion */
const IS_A_RE = /(?<!\s)\s+is\s+a(?:n)?\s+(\w+)\s*$/i;

/** Matches `Name is a <type>` declarations (new preferred syntax) */
const C4_IS_A_RE =
  /^([^:]+?)(?<!\s)\s+is\s+an?\s+(person|system|container|component|external|database)\b(.*)$/i;

/** Matches relationship arrows: `->`, `~>`, and the refused `<->`, `<~>` */
const RELATIONSHIP_RE = /^(<?-?>|<?~?>)\s*(.+)$/;

/**
 * Labeled arrow relationships: -label->, ~label~>, <-label->, <~label~>.
 * Label captured lazily so a line splits at the FIRST arrow — matches every
 * other chart parser (which use lazy `.+?`); greedy `.+` split at the last.
 */
const C4_LABELED_SYNC_RE = /^-(.+?)->\s*(.+)$/;
const C4_LABELED_ASYNC_RE = /^~(.+?)~>\s*(.+)$/;
const C4_LABELED_BIDI_SYNC_RE = /^<-(.+?)->\s*(.+)$/;
const C4_LABELED_BIDI_ASYNC_RE = /^<~(.+?)~>\s*(.+)$/;

/** Matches section headers: `containers`, `components`, `deployment` (bare keyword) */
const SECTION_HEADER_RE = /^(containers|components|deployment)\s*$/;

/** Matches `container X` references inside deployment nodes */
const CONTAINER_REF_RE = /^container\s+(.+)$/i;

/** Matches indented metadata: `key: value` (colon-separated) */
const METADATA_RE = /^([a-z][a-z0-9-]*):\s+(.+)$/i;

// ============================================================
// Helpers
// ============================================================

const VALID_ELEMENT_TYPES = new Set<string>([
  'person',
  'system',
  'container',
  'component',
]);

const VALID_SHAPES = new Set<string>([
  'default',
  'database',
  'cache',
  'queue',
  'cloud',
  'external',
]);

/** Known top-level option keys for C4 diagrams. */
const KNOWN_C4_OPTIONS = new Set<string>(['active-tag', 'level']);

/** Known C4 boolean options (bare keyword = on). */
const KNOWN_C4_BOOLEANS = new Set<string>([
  'direction-tb',
  'direction-lr',
  'fill-tint',
  'fill-solid',
  'fill-outline',
  'no-title',
  'no-legend',
  'legend-inline',
]);

const ALL_CHART_TYPES = [
  'c4',
  'org',
  'class',
  'flowchart',
  'sequence',
  'er',
  'bar',
  'line',
  'pie',
  'scatter',
  'sankey',
  'venn',
  'timeline',
  'arc',
  'slope',
  'kanban',
];

/** Map from ParticipantType inference → C4Shape */
function participantTypeToC4Shape(pType: string): C4Shape {
  switch (pType) {
    case 'database':
      return 'database';
    case 'cache':
      return 'cache';
    case 'queue':
      return 'queue';
    case 'external':
      return 'external';
    case 'networking':
      return 'cloud';
    default:
      return 'default';
  }
}

/** Infer C4Shape from element name and optional technology value. */
function inferC4Shape(name: string, tech?: string): C4Shape {
  // Try tech value first (more specific)
  if (tech) {
    const techShape = participantTypeToC4Shape(inferParticipantType(tech));
    if (techShape !== 'default') return techShape;
  }
  // Fall back to name inference
  return participantTypeToC4Shape(inferParticipantType(name));
}

/**
 * Pull metadata out of a c4 line tail (the part after `name is a type`
 * or after a target identifier), accepting both legacy and new forms:
 *   - legacy: `| k: v, k: v`
 *   - new (§1.4): `k: v, k: v`
 * Returns `{}` when the tail has no metadata.
 */
function parseC4MetaTail(
  tail: string,
  metaAliasMap: Map<string, string>
): Record<string, string> {
  const trimmed = tail.trim();
  if (!trimmed) return {};
  if (!trimmed.includes(':')) {
    // Non-empty tail with no `key:` — the removed bare-description/tech form.
    // The caller hard-errors on this (1.0 freeze) before rendering; this stays
    // a safe fallback that returns no metadata.
    return {};
  }
  const registry = withTagAliases(C4_REGISTRY, new Set(metaAliasMap.keys()));
  // Force the whole tail into the metadata region by leading with the
  // always-reserved `color:` key (sentinel), then drop that pair. This
  // parses every `key: value` pair regardless of whether the first key
  // is reserved (matching the prior same-line metadata behavior).
  const split = splitNameAndMeta(
    `color: __c4ph, ${trimmed}`,
    registry,
    metaAliasMap
  );
  const meta = split.meta;
  if (meta['color'] === '__c4ph') delete meta['color'];
  return meta;
}

/**
 * Split a name-prefixed line into `{ name, metadata }`. Accepts both:
 *   - legacy: `Name | k: v, k: v`     (first-`|` cut)
 *   - new (§1.4): `Name k: v, k: v`   (first reserved-key cut via
 *     `splitNameAndMeta` against `C4_REGISTRY` plus declared tag
 *     aliases)
 */
function parseC4NameAndMeta(
  text: string,
  metaAliasMap: Map<string, string>
): { name: string; metadata: Record<string, string> } {
  const registry = withTagAliases(C4_REGISTRY, new Set(metaAliasMap.keys()));
  const split = splitNameAndMeta(text, registry, metaAliasMap);
  return { name: split.name, metadata: split.meta };
}

function parseArrowType(arrow: string): C4ArrowType | null {
  switch (arrow) {
    case '->':
      return 'sync';
    case '~>':
      return 'async';
    default:
      return null;
  }
}

// ============================================================
// Stack entry types
// ============================================================

interface ElementStackEntry {
  kind: 'element';
  element: Writable<C4Element>;
  indent: number;
}

interface GroupStackEntry {
  kind: 'group';
  group: Writable<C4Group>;
  parentElement: Writable<C4Element>;
  indent: number;
}

interface SectionStackEntry {
  kind: 'section';
  sectionType: 'containers' | 'components';
  parentElement: Writable<C4Element>;
  indent: number;
}

interface DeploymentStackEntry {
  kind: 'deployment';
  node: Writable<C4DeploymentNode>;
  indent: number;
}

type StackEntry =
  | ElementStackEntry
  | GroupStackEntry
  | SectionStackEntry
  | DeploymentStackEntry;

// ============================================================
// Parser
// ============================================================

/** Tag treatments C4 draws on a card (#2965): bold, faded, struck. Dashed is
 *  refused: a dashed card border already marks an external element. */
const C4_TREATMENTS = treatmentRules('c4', ['bold', 'faded', 'struck'], {
  dashed: 'a dashed card border already marks an external element',
});

export function parseC4(content: string, palette?: PaletteColors): ParsedC4 {
  return withPaletteLifted(content, (lifted) => parseC4Raw(lifted, palette));
}

function parseC4Raw(content: string, palette?: PaletteColors): ParsedC4 {
  const options: Record<string, string> = {};
  const result: Writable<ParsedC4> = {
    title: null,
    titleLineNumber: null,
    options,
    direction: 'TB',
    level: { level: 'context' },
    tagGroups: [],
    elements: [],
    relationships: [],
    deployment: [],
    diagnostics: [],
    error: null,
  };

  const pushError = (
    line: number,
    message: string,
    severity: 'error' | 'warning' = 'error',
    code?: string
  ): void => {
    const diag = makeDgmoError(line, message, severity, code);
    result.diagnostics.push(diag);
    if (!result.error && severity === 'error')
      result.error = formatDgmoError(diag);
  };

  const fail = makeFail(result);

  if (!content?.trim()) {
    return fail(0, 'No content provided');
  }

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let contentStarted = false;
  let activeTagOptionLine = 0;
  let levelOptionLine = 0;
  let sawChartType = false;
  let inDeployment = false;

  // Tag group parsing state
  let currentTagGroup: Writable<TagGroup> | null = null;
  // metaAliasMap: pipe-metadata-key aliases (`tech:` → `technology:`).
  // Distinct from nameAliasMap below per the A1 naming convention.
  const metaAliasMap = new Map<string, string>();

  // nameAliasMap: TD-18 entity-name aliases (`os` → `Order Service`).
  // Per C8: per-parse, never persisted, fresh each parse.
  const nameAliasMap = new AliasRegistry();
  function resolveNameRef(rawName: string): string {
    const trimmed = rawName.trim();
    // §2.2: `"..."` around a reference delimits the name — peel so a
    // quoted declaration and a bare reference key the same element.
    return nameAliasMap.resolve(trimmed) ?? peelQuotedName(trimmed);
  }

  /**
   * A relationship's target and the `tech:` it carries (§1.10.2, #3444).
   * Any other key is warned and dropped, so the arrow still draws.
   */
  function relationshipTarget(
    body: string,
    lineNumber: number
  ): { name: string; metadata: Record<string, string> } {
    const parsed = parseC4NameAndMeta(body, metaAliasMap);
    const read = readEdgeMetadata(
      lineNumber,
      'c4',
      parsed.name,
      parsed.metadata,
      (k) => k === 'tech' || k === 'technology',
      ['tech']
    );
    result.diagnostics.push(...read.diagnostics);
    return read;
  }

  // Name uniqueness tracking
  const knownNames = new Map<string, number>(); // name → lineNumber
  // The names as written, for the did-you-mean of an undeclared target.
  const declaredNames: string[] = [];

  // Sidecar: each element's metadata is a mutable Record we own. The
  // C4Element.metadata field types it as Readonly, so post-construction
  // mutation goes through this map.
  const elementMetadata = new WeakMap<
    Writable<C4Element>,
    Record<string, string>
  >();
  // Sidecar: each element's description is a mutable string[] we own.
  const elementDescription = new WeakMap<Writable<C4Element>, string[]>();

  // Indent stack for hierarchy tracking
  const stack: StackEntry[] = [];

  // Deployment indent stack
  const deployStack: { node: Writable<C4DeploymentNode>; indent: number }[] =
    [];

  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const line = lines[i]!;
    const lineNumber = i + 1;
    nameAliasMap.at(lineNumber);
    const trimmed = line.trim();

    // Skip empty lines
    if (!trimmed) {
      if (currentTagGroup) currentTagGroup = null;
      continue;
    }

    // Skip comments
    if (trimmed.startsWith('//')) continue;

    // --- Header phase ---

    // First line: `c4` or `c4 My Title`
    if (!contentStarted && !sawChartType) {
      const firstLine = parseFirstLine(trimmed);
      if (firstLine) {
        if (firstLine.chartType !== 'c4') {
          let msg = `Expected chart type "c4", got "${firstLine.chartType}"`;
          const hint = suggest(firstLine.chartType, ALL_CHART_TYPES);
          if (hint) msg += `. ${hint}`;
          return fail(lineNumber, msg);
        }
        sawChartType = true;
        if (firstLine.title) {
          result.title = firstLine.title;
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

    // Tag group heading — `tag Name as <alias>`
    // Must be checked BEFORE OPTION_RE to prevent `tag: Rank` being swallowed as option
    const tagBlockMatch = matchTagBlockHeading(trimmed);
    if (tagBlockMatch) {
      if (contentStarted) {
        pushError(
          lineNumber,
          TAG_DECLARED_AFTER_CONTENT_MESSAGE,
          'error',
          'E_TAG_DECLARED_AFTER_CONTENT'
        );
        continue;
      }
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
      metaAliasMap.set(
        normalizeName(tagBlockMatch.name),
        tagAttrKey(tagBlockMatch.name)
      );
      result.tagGroups.push(currentTagGroup);
      continue;
    }

    // Tag group entries — first entry is the default unless another is marked `default`.
    // 🔴 Runs BEFORE the option block below, and the order is load-bearing: a
    // non-indented line ends the tag block, and the option block is gated on
    // `!currentTagGroup`. Checked the other way round, the first directive after a
    // tag block closes the group and then falls into the content phase, which
    // rejects it as unexpected content and names the wrong cause (#301).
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
        const { label, treatments } = peelTagTreatments(
          colorless,
          C4_TREATMENTS.accepted,
          C4_TREATMENTS.refusal,
          result.diagnostics,
          lineNumber
        );
        // Bare value (no explicit color) → keep it; the post-parse
        // finalize pass assigns a deterministic palette color.
        if (isDefault) {
          currentTagGroup.defaultValue = label;
        } else if (currentTagGroup.entries.length === 0) {
          currentTagGroup.defaultValue = label;
        }
        currentTagGroup.entries.push({
          value: label,
          color: color ?? AUTO_TAG_COLOR_SENTINEL,
          ...(treatments.length > 0 && { treatments }),
          lineNumber,
        });
        continue;
      }
      currentTagGroup = null;
    }

    // Generic header options (space-separated: `key value` or bare boolean)
    if (!contentStarted && !currentTagGroup && measureIndent(line) === 0) {
      // The removed key+value `direction LR` (#3430).
      const removedDir = removedDirectionWarning(trimmed, lineNumber);
      if (removedDir) {
        result.diagnostics.push(removedDir);
        continue;
      }
      // Bare boolean options
      if (KNOWN_C4_BOOLEANS.has(trimmed)) {
        const boolKey = trimmed;
        // The direction booleans are a mutually-exclusive pair (§1.9,
        // last one wins) — clear the sibling so only the latest survives.
        if (boolKey === 'direction-lr' || boolKey === 'direction-tb') {
          delete options['direction-lr'];
          delete options['direction-tb'];
        }
        options[boolKey] = 'on';
        continue;
      }

      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch) {
        // Capture groups [1] and [2] guaranteed by regex match.
        const key = optMatch[1]!.trim().toLowerCase();
        // `layout` was formerly accepted but never consumed — C4 has a single
        // layered layout engine and no algorithm to switch to. Reject it so the
        // author gets a real diagnostic instead of a silent no-op. Orientation
        // is controlled by the `direction-tb` (default) / `direction-lr`
        // booleans (§8.7).
        if (key === 'layout') {
          pushError(
            lineNumber,
            `'layout' is not a valid C4 option — C4 diagrams have a single layered layout with no algorithm to select. Use the 'direction-tb' (default) or 'direction-lr' booleans to change orientation (§8.7).`
          );
          continue;
        }
        // `level is a system` declares an element named "level", not the
        // option — the `is a` tail is the declaration grammar.
        if (
          KNOWN_C4_OPTIONS.has(key) &&
          !(key === 'level' && /^is\s+an?\s/i.test(optMatch[2]!.trim()))
        ) {
          options[key] = optMatch[2]!.trim();
          if (key === 'active-tag') activeTagOptionLine = lineNumber;
          if (key === 'level') levelOptionLine = lineNumber;
          continue;
        }
      }
    }

    // --- Content phase ---
    contentStarted = true;
    currentTagGroup = null;

    if (!sawChartType) {
      return fail(lineNumber, 'Missing "c4" header');
    }

    const indent = measureIndent(line);

    // ── Deployment section ──────────────────────────────────
    if (inDeployment) {
      // Pop deployment stack for decreased indent
      while (deployStack.length > 0) {
        // In-bounds by length > 0 check.
        const top = deployStack[deployStack.length - 1]!;
        if (top.indent < indent) break;
        deployStack.pop();
      }

      // Check for top-level non-deployment content (section ended)
      if (
        indent === 0 &&
        (C4_IS_A_RE.test(trimmed) || ELEMENT_RE.test(trimmed))
      ) {
        inDeployment = false;
        // Fall through to element parsing below
      } else {
        // container X reference?
        const refMatch = trimmed.match(CONTAINER_REF_RE);
        if (refMatch) {
          // Capture group [1] guaranteed by regex match.
          const refName = peelQuotedName(refMatch[1]!.trim());
          if (deployStack.length > 0) {
            // In-bounds by length > 0 check.
            deployStack[deployStack.length - 1]!.node.containerRefs.push(
              refName
            );
          } else {
            pushError(
              lineNumber,
              `"container ${refName}" must be indented under a deployment node (e.g. under 'Prod is a deployment-node')`
            );
          }
          continue;
        }

        // Otherwise it's a deployment node (possibly with metadata).
        // Accepts both `Name | k: v` (legacy) and `Name k: v` (§1.4).
        const parsedNode = parseC4NameAndMeta(trimmed, metaAliasMap);
        const nodeName = peelQuotedName(parsedNode.name);
        const metadata = parsedNode.metadata;
        warnUnknownMetaKeys(
          metadata,
          withTagAliases(C4_REGISTRY, new Set(metaAliasMap.keys())),
          (msg, code) => pushError(lineNumber, msg, 'warning', code),
          nodeName
        );
        const shape = inferC4Shape(
          nodeName,
          metadata['tech'] ?? metadata['technology']
        );

        const dNode: Writable<C4DeploymentNode> = {
          name: nodeName,
          metadata,
          shape,
          children: [],
          containerRefs: [],
          lineNumber,
        };

        if (deployStack.length > 0) {
          // In-bounds by length > 0 check.
          deployStack[deployStack.length - 1]!.node.children.push(dNode);
        } else {
          result.deployment.push(dNode);
        }
        deployStack.push({ node: dNode, indent });
        continue;
      }
    }

    // ── Section headers ─────────────────────────────────────
    const sectionMatch = trimmed.match(SECTION_HEADER_RE);
    if (sectionMatch) {
      // Capture group [1] guaranteed by regex match.
      const sectionType = sectionMatch[1]!.toLowerCase();

      if (sectionType === 'deployment') {
        inDeployment = true;
        continue;
      }

      // containers / components must be inside an element
      const parentEntry = findParentElement(indent, stack);
      if (parentEntry) {
        parentEntry.element.sectionHeader = sectionType as
          'containers' | 'components';
        parentEntry.element.sectionHeaderLineNumber = lineNumber;
        stack.push({
          kind: 'section',
          sectionType: sectionType as 'containers' | 'components',
          parentElement: parentEntry.element,
          indent,
        });
      } else {
        pushError(
          lineNumber,
          `"${sectionType}" must be indented under an element (e.g. under 'Web App is a container')`
        );
      }
      continue;
    }

    // ── Pop stack for decreased indent ──────────────────────
    while (stack.length > 0) {
      // In-bounds by length > 0 check.
      const top = stack[stack.length - 1]!;
      if (top.indent < indent) break;
      stack.pop();
    }

    // ── Group boundaries: [Group Name] ──────────────────────
    // A colour word may open the tail (§1.8, #3470): `[Backend] blue s: Red`.
    // Written right or wrong it is peeled, so the line stays a group.
    let groupLine = trimmed;
    let groupColor: string | undefined;
    {
      const head =
        /^(\[[^\]]+\])\s+(?!collapsed(?:\s|:|$))([^\s:]+)(?=\s|$)(.*)$/.exec(
          trimmed
        );
      if (head) {
        const colorDiags: DgmoError[] = [];
        const peel = peelGroupColor(head[2]!, lineNumber, colorDiags, palette);
        if (peel.colorName !== undefined || colorDiags.length > 0) {
          groupColor = peel.color;
          result.diagnostics.push(...colorDiags);
          groupLine = `${head[1]}${head[3]}`;
        }
      }
    }
    const containerMatch = groupLine.match(CONTAINER_RE);
    // A boundary with a metadata tail is the same construct; it is matched
    // separately so a non-metadata tail keeps falling through to the
    // unrecognized-line error exactly as before (#585).
    let containerMeta: Record<string, string> = {};
    let metaMatch: RegExpMatchArray | null = null;
    if (!containerMatch) {
      metaMatch = groupLine.match(CONTAINER_META_RE);
      if (metaMatch) {
        containerMeta = parseC4MetaTail(metaMatch[2]!, metaAliasMap);
        if (Object.keys(containerMeta).length === 0) metaMatch = null;
        else
          warnUnknownMetaKeys(
            containerMeta,
            withTagAliases(C4_REGISTRY, new Set(metaAliasMap.keys())),
            (msg, code) => pushError(lineNumber, msg, 'warning', code)
          );
      }
    }
    if (containerMatch || metaMatch) {
      // Capture group [1] guaranteed by whichever regex matched.
      const groupName = (containerMatch ?? metaMatch)![1]!.trim();
      // The bare `collapsed` flag (capture 2). The removed `collapsed: <v>`
      // metadata (capture 3, #3430) warns and folds nothing.
      const groupCollapsed = containerMatch?.[2] !== undefined;
      if (containerMatch?.[3] !== undefined) {
        result.diagnostics.push(
          removedCollapsedWarning(containerMatch[3], lineNumber)
        );
      }
      const parentEntry = findParentElement(indent, stack);
      if (parentEntry) {
        const group: Writable<C4Group> = {
          name: groupName,
          children: [],
          ...(groupCollapsed && { collapsed: true }),
          ...(groupColor !== undefined && { color: groupColor }),
          ...(Object.keys(containerMeta).length > 0 && {
            metadata: containerMeta,
          }),
          lineNumber,
        };
        parentEntry.element.groups.push(group);
        stack.push({
          kind: 'group',
          group,
          parentElement: parentEntry.element,
          indent,
        });
      } else {
        pushError(
          lineNumber,
          `Group [${groupName}] must be indented under an element (e.g. under 'Web App is a container')`
        );
      }
      continue;
    }

    // One arrow per line (§1.7): `-> A -> B` would look for "A -> B".
    if (/^<?[-~]/.test(trimmed) && isChainedArrowLine(trimmed)) {
      const diag = chainedArrows(lineNumber, trimmed, 'c4');
      result.diagnostics.push(diag);
      result.error ??= formatDgmoError(diag);
      continue;
    }

    // ── Labeled arrow relationships: -label->, ~label~>, <-label->, <~label~> ──
    // Must be checked BEFORE plain RELATIONSHIP_RE to avoid partial matches
    {
      // A two-way arrow is refused (§1.10.1): the router lifts it first, so
      // only a direct parseC4 call reaches these two.
      const labeledPatterns: {
        re: RegExp;
        arrowType: C4ArrowType | '<->' | '<~>';
      }[] = [
        { re: C4_LABELED_BIDI_SYNC_RE, arrowType: '<->' },
        { re: C4_LABELED_BIDI_ASYNC_RE, arrowType: '<~>' },
        { re: C4_LABELED_SYNC_RE, arrowType: 'sync' },
        { re: C4_LABELED_ASYNC_RE, arrowType: 'async' },
      ];
      let labeledHandled = false;
      for (const { re, arrowType } of labeledPatterns) {
        const m = trimmed.match(re);
        if (!m) continue;
        // Capture groups [1] and [2] guaranteed by regex match.
        const rawLabel = m[1]!.trim();
        const targetBody = m[2]!.trim();
        if (!rawLabel) break; // empty label — fall through to plain arrow

        if (arrowType === '<->' || arrowType === '<~>') {
          const source = findParentElement(indent, stack)?.element.name ?? '?';
          const d = unsupportedArrow(
            lineNumber,
            arrowType,
            'c4',
            ['->', '~>'],
            `To draw both directions, write two arrows: '-${rawLabel}-> ${targetBody}' under ${source}, and '${targetBody} -${rawLabel}-> ${source}'.`
          );
          pushError(lineNumber, d.message, 'error', d.code);
          labeledHandled = true;
          break;
        }

        // TD-5: the trailing `[tech]` sugar is no longer extracted from the
        // in-arrow label. The entire label stays as the label. Technology
        // metadata comes from post-colon or pipe metadata on the target.
        // Also run TD-13/TD-14 validation on the label characters.
        const labelResult = parseInArrowLabel(rawLabel, lineNumber);
        labelResult.diagnostics.forEach((d) => result.diagnostics.push(d));
        const label: string | undefined = labelResult.label;
        let technology: string | undefined;

        // Extract metadata from target body. Accepts both
        // `Database | tech: SQL` (legacy) and `Database tech: SQL`
        // (§1.4). tech/technology on metadata override `[tech]` in
        // the label.
        const targetParsed = relationshipTarget(targetBody, lineNumber);
        const target = targetParsed.name;
        const targetTech =
          targetParsed.metadata['tech'] ?? targetParsed.metadata['technology'];
        if (targetTech) {
          technology = targetTech;
        }

        const rel: C4Relationship = {
          target: resolveNameRef(target),
          ...(label !== undefined && { label }),
          ...(technology !== undefined && { technology }),
          arrowType,
          lineNumber,
        };

        const parentEntry = findParentElement(indent, stack);
        if (parentEntry) {
          parentEntry.element.relationships.push(rel);
        } else {
          result.relationships.push(rel);
        }
        labeledHandled = true;
        break;
      }
      if (labeledHandled) continue;
    }

    // ── Relationships (plain arrows: ->, ~>) ─────────────────
    const relMatch = trimmed.match(RELATIONSHIP_RE);
    if (relMatch) {
      // Capture groups [1] and [2] guaranteed by regex match.
      const arrow = relMatch[1]!;
      const arrowType = parseArrowType(arrow);
      if (arrowType || arrow === '<->' || arrow === '<~>') {
        if (!arrowType) {
          const target = relMatch[2]!.trim();
          const source = findParentElement(indent, stack)?.element.name ?? '?';
          const d = unsupportedArrow(
            lineNumber,
            arrow,
            'c4',
            ['->', '~>'],
            `To draw both directions, write two arrows: '-> ${target}' under ${source}, and '${target} -> ${source}'.`
          );
          pushError(lineNumber, d.message, 'error', d.code);
          continue;
        }

        // Plain arrow: the body is the target and its `tech:` (§1.10.2).
        const targetParsed = relationshipTarget(
          relMatch[2]!.trim(),
          lineNumber
        );
        const tech =
          targetParsed.metadata['tech'] ?? targetParsed.metadata['technology'];
        const rel: C4Relationship = {
          target: resolveNameRef(targetParsed.name),
          ...(tech !== undefined && { technology: tech }),
          arrowType,
          lineNumber,
        };

        // Attach to nearest parent element
        const parentEntry = findParentElement(indent, stack);
        if (parentEntry) {
          parentEntry.element.relationships.push(rel);
        } else {
          // Top-level relationship (orphan) — add to result-level relationships
          result.relationships.push(rel);
        }
        continue;
      }
    }

    // ── "Name is a type" declarations (preferred syntax) ────
    const isATypeMatch = trimmed.match(C4_IS_A_RE);
    if (isATypeMatch) {
      // Capture groups [1], [2], [3] guaranteed by regex match.
      let namePart = isATypeMatch[1]!.trim();
      const rawType = isATypeMatch[2]!.toLowerCase();
      let remainder = isATypeMatch[3]!;

      // TD-18: peel optional `as <alias>` from the trailing remainder
      // (modifier order: `Name is a TYPE [is a SHAPE] as <alias> [| meta]`).
      let declaredAlias: string | undefined;
      const asPostfix = remainder.match(
        /^(.*?)(?<!\s)\s+as\s+([a-z][A-Za-z0-9_]{0,11})\s*(\|.*)?$/
      );
      if (asPostfix) {
        // Capture groups [1] and [2] guaranteed by regex match.
        declaredAlias = asPostfix[2]!;
        remainder = (asPostfix[1]! + (asPostfix[3] ?? '')).trim();
      } else {
        // Or peel from the namePart itself in `Name as <alias> is a TYPE` form.
        const asInName = peelAsAlias(namePart.trim());
        if (asInName.alias !== undefined) {
          namePart = asInName.head;
          declaredAlias = asInName.alias;
        }
      }

      // §2.2: `"..."` around a name is a delimiter, never label text — it
      // is what lets a reserved character (`|`) live in the name. Peel
      // before the alias map and the `knownNames` key so a quoted
      // declaration and a bare reference resolve to one element.
      namePart = peelQuotedName(namePart);
      if (declaredAlias !== undefined)
        nameAliasMap.declare(declaredAlias, namePart, lineNumber);
      nameAliasMap.noteCanonical(namePart, lineNumber);

      // Map external/database to shape overrides with default element type
      let elementType: C4ElementType;
      let explicitShape: C4Shape | null = null;
      if (rawType === 'external') {
        elementType = 'system';
        explicitShape = 'external';
      } else if (rawType === 'database') {
        elementType = 'container';
        explicitShape = 'database';
      } else {
        elementType = rawType as C4ElementType;
      }

      // Parse metadata from remainder. Accepts both legacy
      // (`| k: v, ...`) and new §1.4 (`k: v, ...`) forms.
      const remainderTrimmed = remainder.trim();
      let metaTail = remainderTrimmed;

      // Check for additional `is a <shape>` in the name (e.g., already stripped by C4_IS_A_RE won't happen,
      // but handle remainder like "is a cylinder" after type)
      const remainderIsA = remainderTrimmed.match(
        /^\s*is\s+a(?:n)?\s+(\w+)\s*(.*)$/i
      );
      if (remainderIsA) {
        // Capture groups [1] and [2] guaranteed by regex match.
        const shapeName = remainderIsA[1]!.toLowerCase();
        if (VALID_SHAPES.has(shapeName)) {
          explicitShape = shapeName as C4Shape;
        } else {
          pushError(
            lineNumber,
            `Unknown shape "${remainderIsA[1]}". Valid shapes: ${[...VALID_SHAPES].join(', ')}`
          );
        }
        // Re-parse remainder after shape
        metaTail = remainderIsA[2]!.trim();
      }

      // Also check for `is a <shape>` within the name part itself
      const nameIsAMatch = namePart.match(IS_A_RE);
      if (nameIsAMatch) {
        // Capture group [1] guaranteed by regex match.
        const shapeName = nameIsAMatch[1]!.toLowerCase();
        if (VALID_SHAPES.has(shapeName)) {
          explicitShape = shapeName as C4Shape;
        } else {
          pushError(
            lineNumber,
            `Unknown shape "${nameIsAMatch[1]}". Valid shapes: ${[...VALID_SHAPES].join(', ')}`
          );
        }
        namePart = namePart.substring(0, nameIsAMatch.index).trim();
      }

      // 1.0 freeze: a non-empty tail after `is a <type>` with no `key:` is the
      // removed bare same-line description/tech form. After the #28 diagnostic-
      // family deletion it was dropped *silently* (data loss). Restore a hard
      // error — `result.error` makes the whole C4 diagram fail to render
      // (renderer bails on `parsed.error`), matching the prefix-form removal.
      const bareTail = metaTail.trim();
      if (bareTail && !bareTail.includes(':')) {
        pushError(
          lineNumber,
          `text after 'is a ${rawType}' must be 'key: value' metadata — '${bareTail}' is not recognized (did you mean 'description: ${bareTail}'?)`
        );
      }

      const metadata = parseC4MetaTail(metaTail, metaAliasMap);
      warnUnknownMetaKeys(
        metadata,
        withTagAliases(C4_REGISTRY, new Set(metaAliasMap.keys())),
        (msg, code) => pushError(lineNumber, msg, 'warning', code)
      );

      const shape =
        explicitShape ??
        inferC4Shape(namePart, metadata['tech'] ?? metadata['technology']);

      // Extract description from pipe metadata into dedicated field
      let isADescription: string[] | undefined;
      if ('description' in metadata) {
        const descVal = metadata['description'].trim();
        if (descVal) isADescription = [descVal];
        delete metadata['description'];
      }

      const element: Writable<C4Element> = {
        name: namePart,
        type: elementType,
        shape,
        metadata,
        ...(isADescription !== undefined && { description: isADescription }),
        children: [],
        groups: [],
        relationships: [],
        lineNumber,
      };
      elementMetadata.set(element, metadata);
      if (isADescription !== undefined)
        elementDescription.set(element, isADescription);

      // Check for duplicate name (forgiving: case + whitespace insensitive)
      const key = normalizeName(namePart);
      const existingLine = knownNames.get(key);
      if (existingLine !== undefined) {
        const diag = duplicateName(
          lineNumber,
          namePart,
          'element',
          existingLine
        );
        result.diagnostics.push(diag);
        result.error ??= formatDgmoError(diag);
      } else {
        knownNames.set(key, lineNumber);
        declaredNames.push(namePart);
      }

      attachElement(element, indent, stack, result);
      continue;
    }

    // ── Element declarations (deprecated prefix syntax) ─────
    const elementMatch = trimmed.match(ELEMENT_RE);
    if (elementMatch) {
      // Capture groups [1] and [2] guaranteed by regex match.
      const elementType = elementMatch[1]!.toLowerCase() as C4ElementType;
      const nameAndRest = elementMatch[2]!;

      const parsed = parseC4NameAndMeta(nameAndRest, metaAliasMap);
      warnUnknownMetaKeys(
        parsed.metadata,
        withTagAliases(C4_REGISTRY, new Set(metaAliasMap.keys())),
        (msg, code) => pushError(lineNumber, msg, 'warning', code),
        parsed.name
      );
      // §2.2: peel the quote delimiters before the shape check and the
      // `knownNames` key, same as the `is a <type>` path above.
      let namePart = peelQuotedName(parsed.name);
      const metadata = parsed.metadata;

      // Check for `is a <shape>` in the name portion
      let explicitShape: C4Shape | null = null;
      const isAMatch = namePart.match(IS_A_RE);
      if (isAMatch) {
        // Capture group [1] guaranteed by regex match.
        const shapeName = isAMatch[1]!.toLowerCase();
        if (VALID_SHAPES.has(shapeName)) {
          explicitShape = shapeName as C4Shape;
        } else {
          pushError(
            lineNumber,
            `Unknown shape "${isAMatch[1]}". Valid shapes: ${[...VALID_SHAPES].join(', ')}`
          );
        }
        namePart = namePart.substring(0, isAMatch.index).trim();
      }

      // Emit deprecation error with migration hint
      pushError(
        lineNumber,
        `'${elementMatch[1]} ${namePart}' prefix syntax is no longer supported — use '${namePart} is a ${elementType}' instead`
      );

      // Determine shape: explicit > inference
      const shape =
        explicitShape ??
        inferC4Shape(namePart, metadata['tech'] ?? metadata['technology']);

      // Extract description from pipe metadata into dedicated field
      let prefixDescription: string[] | undefined;
      if ('description' in metadata) {
        const descVal = metadata['description'].trim();
        if (descVal) prefixDescription = [descVal];
        delete metadata['description'];
      }

      const element: Writable<C4Element> = {
        name: namePart,
        type: elementType,
        shape,
        metadata,
        ...(prefixDescription !== undefined && {
          description: prefixDescription,
        }),
        children: [],
        groups: [],
        relationships: [],
        lineNumber,
      };
      elementMetadata.set(element, metadata);
      if (prefixDescription !== undefined)
        elementDescription.set(element, prefixDescription);

      // Check for duplicate name (forgiving: case + whitespace insensitive)
      const key = normalizeName(namePart);
      const existingLine = knownNames.get(key);
      if (existingLine !== undefined) {
        const diag = duplicateName(
          lineNumber,
          namePart,
          'element',
          existingLine
        );
        result.diagnostics.push(diag);
        result.error ??= formatDgmoError(diag);
      } else {
        knownNames.set(key, lineNumber);
        declaredNames.push(namePart);
      }

      // Attach to parent or push to top-level
      attachElement(element, indent, stack, result);
      continue;
    }

    // ── Indented metadata (key: value) ──────────────────────
    // Only if we have a parent element and line doesn't look like a keyword
    const metadataMatch = trimmed.match(METADATA_RE);
    if (metadataMatch && !ELEMENT_RE.test(trimmed)) {
      const parentEntry = findParentElement(indent, stack);
      if (parentEntry) {
        // Capture groups [1] and [2] guaranteed by regex match.
        const rawKey = metadataMatch[1]!.trim().toLowerCase();

        // Special case: `import: file.dgmo`
        if (rawKey === 'import') {
          parentEntry.element.importPath = metadataMatch[2]!.trim();
          continue;
        }

        const key = metaAliasMap.get(rawKey) ?? rawKey;
        const value = metadataMatch[2]!.trim();

        // Extract description into dedicated field
        if (key === 'description') {
          let desc = elementDescription.get(parentEntry.element);
          if (!desc) {
            desc = [];
            elementDescription.set(parentEntry.element, desc);
            parentEntry.element.description = desc;
          }
          desc.push(value);
          continue;
        }

        const meta = elementMetadata.get(parentEntry.element);
        if (meta) meta[key] = value;
        continue;
      }
    }

    // ── Unknown line ────────────────────────────────────────
    // Check if it looks like a misspelled element keyword
    // split() always produces at least one segment.
    const firstWord = trimmed.split(/\s+/)[0]!.toLowerCase();
    if (firstWord.length > 3) {
      const hint = suggest(firstWord, [...VALID_ELEMENT_TYPES]);
      if (hint) {
        pushError(lineNumber, `Unknown keyword "${firstWord}". ${hint}`);
        continue;
      }
    }

    // If inside a parent, only the `description` keyword attaches as a
    // description; a bare prose line is no longer auto-promoted.
    const parent = findParentElement(indent, stack);
    const descResult = tryStripDescriptionKeyword(trimmed);
    if (parent && descResult.isKeyword && !descResult.needsColon) {
      let desc = elementDescription.get(parent.element);
      if (!desc) {
        desc = [];
        elementDescription.set(parent.element, desc);
        parent.element.description = desc;
      }
      desc.push(descResult.text);
    } else {
      // A flat `User -> App` (§1.7): c4 arrows are indented under their
      // source element.
      const diag =
        flatArrow(lineNumber, trimmed, 'element', 'c4') ??
        unrecognizedLine(lineNumber, trimmed, {
          expected: `Expected an element ('Web App is a container'), a relationship ('-Uses-> Database'), indented metadata ('tech: React'), or a group ('[Backend]'). (§8)`,
        });
      result.diagnostics.push(diag);
      result.error ??= formatDgmoError(diag);
    }
  }

  // Assign palette colors to bare (colorless) tag values.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  // ── Post-parse validation ───────────────────────────────
  validateRelationshipTargets(result, knownNames, declaredNames, (d) => {
    result.diagnostics.push(d);
    result.error ??= formatDgmoError(d);
  });
  validateDeploymentRefs(result, knownNames, pushError);
  validateTagGroupNames(result.tagGroups, (line, msg) =>
    pushError(line, msg, 'warning')
  );

  // Resolve the layout direction (§8.7). The boolean pair is mutually
  // exclusive and already collapsed to a single surviving key above
  // (§1.9, last one wins), so a lone presence check is sufficient.
  // Absent both, C4 views keep their long-standing top-down orientation.
  result.direction = options['direction-lr'] ? 'LR' : 'TB';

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
    pushError(
      activeTagOptionLine || 1,
      activeTagWarning,
      'warning',
      'W_ACTIVE_TAG_NO_MATCH'
    );
  }

  // `level` pins the view a static render draws (#2328). Resolved after the
  // whole file is read, since it names elements declared below it.
  if (options['level'] !== undefined) {
    result.level = resolveC4Level(
      options['level'],
      result.elements,
      result.deployment.length > 0,
      (msg) => pushError(levelOptionLine || 1, msg, 'warning')
    );
  }

  // Alias namespace rules (§2A.2) — decidable only once the whole
  // source has been read.
  result.diagnostics.push(...nameAliasMap.finish());

  return result;
}

// ============================================================
// `level` option (#2328)
// ============================================================

const C4_LEVEL_NAMES = [
  'context',
  'containers',
  'components',
  'deployment',
] as const;

/** Containers of a system: direct children plus children of its `[Group]`s. */
function containersOf(system: C4Element): C4Element[] {
  return [
    ...system.children,
    ...system.groups.flatMap((g) => g.children),
  ].filter((c) => c.type === 'container');
}

/** True when a container holds at least one component (directly or grouped). */
function hasComponents(container: C4Element): boolean {
  return [
    ...container.children,
    ...container.groups.flatMap((g) => g.children),
  ].some((c) => c.type === 'component');
}

function quoteList(names: readonly string[]): string {
  return names.map((n) => `'${n}'`).join(', ');
}

/**
 * Resolve `level <name> [of <Element>]` against the parsed elements. Every
 * failure warns and falls back to context, so the file still renders.
 */
export function resolveC4Level(
  raw: string,
  elements: readonly C4Element[],
  hasDeployment: boolean,
  warn: (msg: string) => void
): C4LevelView {
  const context: C4LevelView = { level: 'context' };
  const m = raw.trim().match(/^(\S+)(?:\s+of\s+(.+))?$/i);
  const word = (m?.[1] ?? raw).toLowerCase();
  const target = m?.[2]?.trim();
  if (!m || !(C4_LEVEL_NAMES as readonly string[]).includes(word)) {
    const hint = suggest(word, C4_LEVEL_NAMES);
    warn(
      `Unknown C4 level '${raw.trim()}'. Use one of ${quoteList(C4_LEVEL_NAMES)}.` +
        (hint ? ` ${hint}` : '') +
        ' Rendering the context level.'
    );
    return context;
  }
  if (word === 'context' || word === 'deployment') {
    if (target) {
      warn(`'level ${word}' takes no 'of' target; '${target}' is ignored.`);
    }
    if (word === 'deployment' && !hasDeployment) {
      warn(
        `'level deployment' needs a 'deployment' section. Rendering the context level.`
      );
      return context;
    }
    return { level: word };
  }

  const systems = elements.filter((e) => e.type === 'system');

  if (word === 'containers') {
    const withContainers = systems.filter((s) => containersOf(s).length > 0);
    if (!target) {
      if (withContainers.length === 1) {
        return { level: 'containers', system: withContainers[0]!.name };
      }
      warn(
        withContainers.length === 0
          ? `'level containers' needs a system with a 'containers' section. Rendering the context level.`
          : `'level containers' is ambiguous: write 'level containers of <System>' with one of ${quoteList(withContainers.map((s) => s.name))}. Rendering the context level.`
      );
      return context;
    }
    const system = systems.find(
      (s) => s.name.toLowerCase() === target.toLowerCase()
    );
    if (!system || containersOf(system).length === 0) {
      const names = withContainers.map((s) => s.name);
      const hint = suggest(target, names);
      warn(
        (system
          ? `System '${system.name}' has no containers.`
          : `No system named '${target}'.`) +
          (names.length > 0
            ? ` Systems with containers: ${quoteList(names)}.`
            : '') +
          (hint ? ` ${hint}` : '') +
          ' Rendering the context level.'
      );
      return context;
    }
    return { level: 'containers', system: system.name };
  }

  // components
  const candidates = systems.flatMap((s) =>
    containersOf(s)
      .filter(hasComponents)
      .map((c) => ({ system: s.name, container: c.name }))
  );
  if (!target) {
    if (candidates.length === 1) {
      return { level: 'components', ...candidates[0]! };
    }
    warn(
      candidates.length === 0
        ? `'level components' needs a container with a 'components' section. Rendering the context level.`
        : `'level components' is ambiguous: write 'level components of <Container>' with one of ${quoteList(candidates.map((c) => c.container))}. Rendering the context level.`
    );
    return context;
  }
  const hit = candidates.find(
    (c) => c.container.toLowerCase() === target.toLowerCase()
  );
  if (!hit) {
    const names = candidates.map((c) => c.container);
    const hint = suggest(target, names);
    warn(
      `No container named '${target}' with components.` +
        (names.length > 0
          ? ` Containers with components: ${quoteList(names)}.`
          : '') +
        (hint ? ` ${hint}` : '') +
        ' Rendering the context level.'
    );
    return context;
  }
  return { level: 'components', ...hit };
}

// ============================================================
// Attachment helpers
// ============================================================

/** Find the nearest parent element entry on the stack at shallower indent. */
function findParentElement(
  indent: number,
  stack: StackEntry[]
): ElementStackEntry | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    // In-bounds by loop guard.
    const entry = stack[i]!;
    if (entry.indent >= indent) continue;
    if (entry.kind === 'element') return entry;
    if (entry.kind === 'group') {
      // Walk further up to find the element that owns this group
      continue;
    }
    if (entry.kind === 'section') {
      // The section's parent element is the attachment target
      return {
        kind: 'element',
        element: entry.parentElement,
        indent: entry.indent,
      };
    }
  }
  return null;
}

function attachElement(
  element: Writable<C4Element>,
  indent: number,
  stack: StackEntry[],
  result: Writable<ParsedC4>
): void {
  // Find the immediate context: group, section, or parent element
  let attached = false;

  for (let i = stack.length - 1; i >= 0; i--) {
    // In-bounds by loop guard.
    const entry = stack[i]!;
    if (entry.indent >= indent) continue;

    if (entry.kind === 'group') {
      // Attach to the group
      entry.group.children.push(element);
      attached = true;
      break;
    }
    if (entry.kind === 'section') {
      // Attach as child of the section's parent element
      entry.parentElement.children.push(element);
      attached = true;
      break;
    }
    if (entry.kind === 'element') {
      entry.element.children.push(element);
      attached = true;
      break;
    }
  }

  if (!attached) {
    result.elements.push(element);
  }

  stack.push({ kind: 'element', element, indent });
}

// ============================================================
// Post-parse validation
// ============================================================

/**
 * c4's node set is curated: a relationship target must be a declared element
 * (spec §1.7, #3428), so an undeclared one is E_UNDECLARED_TARGET.
 */
function validateRelationshipTargets(
  result: ParsedC4,
  knownNames: Map<string, number>,
  declaredNames: readonly string[],
  push: (d: DgmoError) => void
): void {
  const check = (rel: C4Relationship) => {
    if (knownNames.has(normalizeName(rel.target))) return;
    push(
      undeclaredTarget(rel.lineNumber, rel.target, 'element', {
        candidates: declaredNames,
        fix: `Declare it first ('${rel.target} is a container').`,
      })
    );
  };
  function walkRels(elements: readonly C4Element[]) {
    for (const el of elements) {
      el.relationships.forEach(check);
      walkRels(el.children);
      for (const g of el.groups) {
        walkRels(g.children);
      }
    }
  }
  walkRels(result.elements);

  // Also check top-level relationships
  result.relationships.forEach(check);
}

function validateDeploymentRefs(
  result: ParsedC4,
  knownNames: Map<string, number>,
  pushWarning: (
    line: number,
    message: string,
    severity?: 'error' | 'warning'
  ) => void
): void {
  const allNames = Array.from(knownNames.keys());
  function walkDeploy(nodes: readonly C4DeploymentNode[]) {
    for (const node of nodes) {
      for (const ref of node.containerRefs) {
        if (!knownNames.has(normalizeName(ref))) {
          let msg = `Deployment reference "container ${ref}" not found — declare the container element first, then reference it under the deployment node`;
          const hint = suggest(normalizeName(ref), allNames);
          if (hint) msg += `. ${hint}`;
          pushWarning(node.lineNumber, msg, 'warning');
        }
      }
      walkDeploy(node.children);
    }
  }
  walkDeploy(result.deployment);
}
