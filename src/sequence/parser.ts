// ============================================================
// Sequence Diagram Parser (.dgmo format)
// ============================================================

import type { ChartFrame } from '../utils/chart-frame-parse';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { resolveSequenceView, SEQUENCE_VIEW_VERBS } from './views';
import {
  isSequenceBlock,
  isSequenceNote,
  isSequenceSection,
} from './element-guards';
import { inferParticipantType } from './participant-inference';
import { ARROW_PATTERN } from './detect';
import type { Brand, Writable } from '../utils/brand';
import type { DgmoError } from '../diagnostics';
import {
  chainedArrows,
  groupTooDeep,
  isChainedArrowLine,
  MAX_GROUP_DEPTH,
  readEdgeMetadata,
  unrecognizedLine,
  unsupportedArrow,
} from '../language-rule-diagnostics';
import { TAG_DECLARED_AFTER_CONTENT_MESSAGE } from '../diagnostics';
import type { PaletteColors } from '../palettes/types';
import { peelGroupColor } from '../colors';
import { extractPaletteDirective } from '../palettes/directive';
import {
  DIRECTIVE_AFTER_CONTENT_DX,
  emit,
  formatDgmoError,
  makeDgmoError,
  makeFail,
  NAME_DIAGNOSTIC_CODES,
  nameMergedMessage,
  suggest,
} from '../diagnostics';
import { normalizeName, displayName } from '../utils/name-normalize';
import { parseArrow, parseInArrowLabel } from '../utils/arrows';
import { AliasRegistry } from '../utils/alias-registry';
import {
  measureIndent,
  extractColor,
  peelQuotedName,
  peelTrailingCollapsedFlag,
  splitNameAndMeta,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  warnUnknownMetaKeys,
  FILL_FAMILY_TOKENS,
  removedCollapsedWarning,
} from '../utils/parsing';
import {
  SEQUENCE_REGISTRY,
  withTagAliases,
} from '../utils/reserved-key-registry';
import {
  SEQUENCE_DIAGNOSTIC_CODES,
  elseWithoutIfMessage,
  positionOutOfRangeMessage,
} from './diagnostics';
import {
  parseEmphasisDirective,
  parseHighlightChain,
  resolveHighlightPaths,
  highlightPathWarnings,
} from '../utils/emphasis';
import type { EmphasisDirective, ResolvedPaths } from '../utils/emphasis';
import type { TagGroup, TagTreatment } from '../utils/tag-groups';
import {
  matchTagBlockHeading,
  peelTagTreatments,
  validateTagValues,
  validateTagGroupNames,
  stripDefaultModifier,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  activeTagNoMatchMessage,
  tagAttrKey,
} from '../utils/tag-groups';
import { normalizeLineSeparators } from '../utils/line-separators';

/** The tag treatments sequence draws (#2964). `dashed` is refused: dashes
 *  already mean a reply or an async message. */
const SEQUENCE_TREATMENTS: ReadonlySet<TagTreatment> = new Set<TagTreatment>([
  'bold',
  'faded',
  'struck',
]);
const sequenceTreatmentRefusal = (t: TagTreatment): string =>
  `'${t}' is not drawn in a sequence diagram: dashes already mean a reply or an async message`;

/** Known sequence-diagram options that take a value (space-separated). */
const KNOWN_SEQ_OPTIONS = new Set(['active-tag']);

/** Known sequence-diagram boolean options (bare keyword or `no-` prefix). */
const KNOWN_SEQ_BOOLEANS = new Set([
  'fill-tint',
  'fill-solid',
  'fill-outline',
  'no-title',
  'no-legend',
  'legend-inline',
  'autonumber',
  'no-notes',
  'no-note-tint',
  'collapse-notes',
]);

/** Boolean options that only support the `no-` prefix form (no bare or key-value). */
const NO_PREFIX_ONLY_BOOLEANS = new Set(['activations']);

/**
 * Participant types that can be declared via "Name is a type" syntax.
 *
 * The 0.16.0 trim retained only the types whose shapes carry semantic
 * weight at a glance: stick figure (actor), cylinder (database),
 * dashed cylinder (cache), horizontal pipe (queue), plus the default
 * rectangle. Any other type word falls back to `default`.
 */
export type ParticipantType =
  'default' | 'database' | 'actor' | 'queue' | 'cache';

const VALID_PARTICIPANT_TYPES: ReadonlySet<string> = new Set([
  'database',
  'actor',
  'queue',
  'cache',
]);

/**
 * Branded participant identifier — a normalized name string that has
 * been minted through `addParticipant` and registered in the parser's
 * `participantMap`. Distinct from a raw display label or any other
 * `string`, so the type system catches "passed label where id expected"
 * at compile time.
 */
export type ParticipantId = Brand<string, 'ParticipantId'>;

/**
 * A declared or inferred participant in the sequence diagram.
 */
export interface SequenceParticipant {
  /** Internal identifier (e.g. "AuthService") */
  readonly id: ParticipantId;
  /** Display label — first-seen casing/spacing of the name */
  readonly label: string;
  /** Participant shape type */
  readonly type: ParticipantType;
  /** Source line number (1-based) */
  readonly lineNumber: number;
  /** Explicit layout position override (0-based from left, negative from right) */
  readonly position?: number;
  /** Pipe-delimited tag metadata (e.g. `| role: Gateway`) */
  readonly metadata?: Readonly<Record<string, string>>;
}

/**
 * A message between two participants.
 *
 * `kind: 'message'` is the discriminator for the SequenceElement union.
 * Pre-1.0 type addition — Epic 105 Story 105.17.
 */
export interface SequenceMessage {
  readonly kind: 'message';
  readonly from: ParticipantId;
  readonly to: ParticipantId;
  readonly label: string;
  readonly lineNumber: number;
  readonly async?: boolean;
  /** Pipe-delimited tag metadata (e.g. `| c: Caching`) */
  readonly metadata?: Readonly<Record<string, string>>;
}

/**
 * A conditional or loop block in the sequence diagram.
 */
export interface ElseIfBranch {
  readonly label: string;
  readonly children: readonly SequenceElement[];
  readonly lineNumber: number;
  /** Folded by source: `else if <label> collapsed` (#2960). */
  readonly collapsed?: boolean;
}

export interface SequenceBlock {
  readonly kind: 'block';
  readonly type: 'if' | 'loop' | 'parallel';
  readonly label: string;
  readonly children: readonly SequenceElement[];
  readonly elseChildren: readonly SequenceElement[];
  readonly elseIfBranches?: readonly ElseIfBranch[];
  readonly elseLineNumber?: number;
  /** Folded by source: `else collapsed` on the bare `else` line (#2960). */
  readonly elseCollapsed?: boolean;
  readonly lineNumber: number;
  /**
   * Folded by source — the bare trailing `collapsed` flag on the block's own
   * line (`if score below 0.8 collapsed`, #2959). Absent = no marker. A label
   * that really ends in the word capitalizes it or quotes the label.
   */
  readonly collapsed?: boolean;
}

/**
 * A labeled horizontal divider between message phases.
 */
export interface SequenceSection {
  readonly kind: 'section';
  readonly label: string;
  readonly lineNumber: number;
  /**
   * Folded by source — the bare trailing `collapsed` flag after the divider
   * (`== Phase == collapsed`, #1741). Absent = no marker.
   */
  readonly collapsed?: boolean;
}

/**
 * An annotation attached to a message, rendered as a folded-corner box.
 */
export interface SequenceNote {
  readonly kind: 'note';
  readonly text: string;
  readonly position: 'right' | 'left';
  readonly participantId: ParticipantId;
  readonly lineNumber: number;
  readonly endLineNumber: number;
  /**
   * Authored collapse marker (#1741, #2981) on a note's opening line: the
   * bare trailing `collapsed` flag; `collapsed: false` keeps one note open
   * under `collapse-notes` (the one colon form left, #3430). A one-line note
   * takes it only when the text left after peeling is not empty (see
   * {@link peelNoteHeadMarker}).
   */
  readonly collapsed?: boolean;
}

export type SequenceElement =
  SequenceMessage | SequenceBlock | SequenceSection | SequenceNote;

export { isSequenceBlock, isSequenceSection, isSequenceNote };

/**
 * A named group of participants rendered as a labeled box.
 */
export interface SequenceGroup {
  readonly name: string;
  /**
   * Every participant under this group, nested ones included, in source
   * order. Transitive so a frame — outer or inner — can size itself from one
   * list; `parent` is what distinguishes the two. Members of a nested group
   * are contiguous inside their parent's list because the source order that
   * built it is the order they were written in.
   */
  readonly participantIds: readonly ParticipantId[];
  readonly lineNumber: number;
  /** Name of the enclosing group, when this one is indented inside another. */
  readonly parent?: string;
  /** 0 for a top-level group, 1 for one nested inside it. Capped at MAX_GROUP_DEPTH - 1 (§1.8). */
  readonly depth: number;
  /** Pipe-delimited tag metadata (e.g. `[Backend | t: Product]`) */
  readonly metadata?: Readonly<Record<string, string>>;
  /** The trailing colour word, resolved (§1.8, #3470); a tag value wins. */
  readonly color?: string;
  /** Whether this group is collapsed by default */
  readonly collapsed?: boolean;
}

/**
 * Parsed result from a .dgmo sequence diagram.
 */
export type SequenceViewVerb = (typeof SEQUENCE_VIEW_VERBS)[number];

/** One line of a `view` block: the verb and what follows it, as written. */
export interface SequenceViewAction {
  readonly verb: SequenceViewVerb;
  readonly arg: string;
  readonly lineNumber: number;
}

/** A named bundle of reader actions (#2966); resolved by `resolveSequenceView`. */
export interface SequenceView {
  readonly name: string;
  readonly lineNumber: number;
  readonly actions: readonly SequenceViewAction[];
}

export interface ParsedSequenceDgmo {
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  readonly participants: readonly SequenceParticipant[];
  readonly messages: readonly SequenceMessage[];
  readonly elements: readonly SequenceElement[];
  readonly groups: readonly SequenceGroup[];
  readonly sections: readonly SequenceSection[];
  readonly tagGroups: readonly TagGroup[];
  /** `view` blocks (#2966), in source order. */
  readonly views: readonly SequenceView[];
  readonly options: Readonly<Record<string, string>>;
  readonly diagnostics: readonly DgmoError[];
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  /** `highlight …` story-view directive (#2041); resolved by the renderer. */
  readonly emphasis?: EmphasisDirective;
  readonly error: string | null;
}

/**
 * What a `highlight` lights in a sequence diagram (#2041). A participant is
 * named by its id or its label; a chain `A -> B` lights every message from A
 * to B. `litLines` holds the source line of each lit message, which is stable
 * across the collapsed views the renderer projects.
 */
export function resolveSequenceHighlight(parsed: ParsedSequenceDgmo): {
  paths: ResolvedPaths;
  litLines: ReadonlySet<number>;
} {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const idByName = new Map<string, string>();
  for (const p of parsed.participants) {
    idByName.set(norm(p.label), p.id);
    idByName.set(norm(p.id), p.id);
  }
  const toId = (n: string) => idByName.get(norm(n)) ?? n;
  const directive = parsed.emphasis;
  const mapped: EmphasisDirective | undefined = directive && {
    ...directive,
    names: directive.names.map((item) => {
      const chain = parseHighlightChain(item);
      if (!chain) return toId(item);
      return chain.nodes
        .map((n, i) => {
          const label = i > 0 ? chain.links[i - 1]!.label : undefined;
          return (i > 0 ? (label ? ` -${label}-> ` : ' -> ') : '') + toId(n);
        })
        .join('');
    }),
  };
  const paths = resolveHighlightPaths(
    mapped,
    parsed.participants.map((p) => p.id),
    parsed.messages.map((m) => ({ from: m.from, to: m.to, label: m.label })),
    undefined,
    'either'
  );
  const litLines = new Set<number>();
  paths.litEdges.forEach((i) => litLines.add(parsed.messages[i]!.lineNumber));
  return { paths, litLines };
}

// "Name is a type" pattern — e.g. "Auth Server is a database"
// Participant names may contain spaces; [^:]+? stops at colons so that
// note lines like "note right of A: this is an actor" are not falsely matched.
// Remainder after type carries the optional `as <alias>` modifier.
const IS_A_PATTERN = /^([^:]+?)(?<!\s)\s+is\s+an?\s+(\w+)(?:\s+(.+))?$/i;

// Colored participant declaration — e.g. "Tapin2(green)", "API(blue)"
// Scoped to recognized 11-name palette colors only (§1.5) so legitimate
// `funcCall(arg)` lines don't trigger the legacy-color diagnostic.
const COLORED_PARTICIPANT_PATTERN =
  /^(\S+?)\((red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white)\)\s*$/;

// Group heading pattern — "[Backend]", "[Backend] | t: Product"
// Group 1: name (no ] or | inside brackets), Group 2: color in parens, Group 3: after-bracket text

const GROUP_HEADING_PATTERN = /^\[([^\]|]+?)(?:\(([^)]+)\))?\]\s*(.*)$/;
// Fallback: allows anything inside brackets (used to detect pipe-inside-brackets error)
const GROUP_HEADING_FALLBACK = /^\[([^\]]+)\]\s*(.*)$/;

// Section divider pattern — "== Label ==", "== Label(color) ==", or "== Label" (trailing == optional)
const SECTION_PATTERN = /^==\s+(.+?)(?<!\s)(?:\s*==)?\s*$/;

// Note patterns — colon-free syntax only
// Single-line: "note text", "note left text", "note right of X text", "note left X text"
// Multi-line:  "note", "note right", "note right of X", "note left X" (body indented below)
//
// The colon-free positioned form requires participant resolution — the parser
// already has participant collection infrastructure, so we match the general
// structure here and resolve participant vs text in the parsing logic.
const NOTE_BARE = /^note\s+(.+)$/i;
const NOTE_MULTI =
  /^note(?:\s+(right|left)(?:\s+(?:of\s+)?(.+?)(?<!\s))?)?\s*$/i;

/**
 * Every place a message or note names a participant, as normalized text
 * (#2665). A bare multi-word line in the preamble declares a participant only
 * when one of these uses it, so a stray prose line is still not a column.
 * The text after a name may still carry metadata or note prose, so a use is a
 * prefix match on whole words — see `namesUse`.
 */
function collectNameUses(lines: readonly string[]): string[] {
  const uses: string[] = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (!t || t.startsWith('//')) continue;
    const note = t.match(/^note\s+(?:left|right)\s+(?:of\s+)?(.+)$/i);
    if (note) {
      const target = note[1]!;
      const quoted = target.match(/^"([^"]+)"/);
      uses.push(normalizeName(quoted ? quoted[1]! : target));
      continue;
    }
    if (!ARROW_PATTERN.test(t)) continue;
    const labeled = parseArrow(t);
    if (labeled && !('error' in labeled)) {
      uses.push(normalizeName(peelQuotedName(labeled.from)));
      uses.push(normalizeName(peelQuotedName(labeled.to)));
      continue;
    }
    const bare = t.match(/^(.+?)(?<!\s)\s*[-~]>\s*(.+)$/);
    if (bare) {
      uses.push(normalizeName(peelQuotedName(bare[1]!)));
      uses.push(normalizeName(peelQuotedName(bare[2]!)));
    }
  }
  return uses;
}

/**
 * Every use, and every run of its first whole words: each prefix of a use
 * that a space follows. `namesUse` then asks one set instead of scanning
 * every use for every name, which made a parse quadratic (#3527).
 */
function indexNameUses(uses: readonly string[]): Set<string> {
  const index = new Set<string>();
  for (const u of uses) {
    index.add(u);
    for (let i = u.indexOf(' '); i >= 0; i = u.indexOf(' ', i + 1)) {
      index.add(u.slice(0, i));
    }
  }
  return index;
}

/** Whether `name` is one of the uses, or the first whole words of one. */
function namesUse(useIndex: ReadonlySet<string>, name: string): boolean {
  const key = normalizeName(peelQuotedName(name));
  if (!key) return false;
  return useIndex.has(key);
}

/**
 * Peel the collapse marker off a note's opening line (#1741): the bare
 * trailing `collapsed` flag, or a `collapsed: <v>` metadata tail. Only
 * `collapsed: false` is read (#2981); any other value is the removed
 * `collapsed: true` (#3430), returned as `removed` and folding nothing.
 * Returns null when the line carries neither. The caller keeps the result when the peeled
 * line is a multi-line note head with a body, or a one-line note that still
 * has text (#2981) — so `note right of A collapsed` with no body stays a note
 * reading "collapsed".
 */
function peelNoteHeadMarker(
  trimmed: string
): { head: string; collapsed?: boolean; removed?: string } | null {
  const bare = peelTrailingCollapsedFlag(trimmed);
  if (bare.collapsed && bare.rest !== '') {
    return { head: bare.rest, collapsed: true };
  }
  const { meta } = splitNameAndMeta(trimmed, SEQUENCE_REGISTRY);
  const keys = Object.keys(meta);
  if (keys.length !== 1 || keys[0] !== 'collapsed') return null;
  const at = trimmed.lastIndexOf('collapsed:');
  if (at <= 0) return null;
  const head = trimmed.slice(0, at).trimEnd().replace(/,\s*$/, '');
  if (head === '') return null;
  const value = meta['collapsed'] ?? '';
  return value.toLowerCase() === 'false'
    ? { head, collapsed: false }
    : { head, removed: value };
}

/**
 * The label of an `if`, `loop` or `parallel` line and its fold marker
 * (#2959): a bare trailing lowercase `collapsed` is the marker, as on groups
 * and sections. A lone `collapsed` stays the label — nothing would be left to
 * name the block. Quoting is the escape (`if "label printed collapsed"`), so
 * the quotes are syntax and never label text.
 */
function peeledBlock(raw: string): { label: string; collapsed?: true } {
  const peel = peelTrailingCollapsedFlag(raw.trim());
  if (peel.collapsed && peel.rest !== '') {
    return { label: peelQuotedName(peel.rest), collapsed: true };
  }
  return { label: peelQuotedName(raw.trim()) };
}

/**
 * Peel the collapse marker off a section divider (#1741): `== Phase ==
 * collapsed`, or the same without the closing `==`. The removed
 * `collapsed: <v>` tail (#3430) comes back as `removed` and folds nothing.
 * Returns null when the line carries no marker, or when peeling it would
 * leave no divider — `== collapsed ==` is a section named "collapsed".
 */
function peelSectionMarker(
  trimmed: string
): { line: string; collapsed: boolean; removed?: string } | null {
  const meta = /^(.*?)(?<!\s)(?:\s*,)?\s+collapsed:\s*(\S+)\s*$/.exec(trimmed);
  if (meta && SECTION_PATTERN.test(meta[1]!)) {
    return { line: meta[1]!, collapsed: false, removed: meta[2]! };
  }
  const bare = peelTrailingCollapsedFlag(trimmed);
  if (bare.collapsed && SECTION_PATTERN.test(bare.rest)) {
    return { line: bare.rest, collapsed: true };
  }
  return null;
}

/** Result of parseNoteLine — indicates what the parser should do. */
type NoteParseResult =
  | {
      kind: 'single';
      position: 'right' | 'left';
      participantId: ParticipantId;
      text: string;
    }
  | {
      kind: 'multi-head';
      position: 'right' | 'left';
      participantId: ParticipantId;
    }
  | {
      // Nothing to hang the note on yet: no message before it, or a
      // participant no line has named so far. Resolved once the whole file
      // is read (#2976). `target` is the text after `of` (the name, then any
      // note text), or null for "the first participant"; `text` is the note
      // text when it is already known.
      kind: 'pending';
      position: 'right' | 'left';
      target: string | null;
      text: string;
    }
  | null; // not a note line at all

/**
 * Parse a note line, resolving participant names from the known participants list.
 *
 * Supports:
 * - `note text` — default position (right), last msg sender
 * - `note left of X text` / `note left X text`
 * - `note right` — multi-line head
 * - `note right of X` / `note left X` — multi-line head
 * - Quoted participant: `note left "Auth Service" text`
 */
function parseNoteLine(
  trimmed: string,
  participantByKey: ReadonlyMap<string, SequenceParticipant>,
  participantIds: Set<string>,
  sortedParticipantsCache: SequenceParticipant[],
  lastMsgFrom: string | null
): NoteParseResult {
  const lower = trimmed.toLowerCase();
  if (!lower.startsWith('note')) return null;
  // Must be exactly "note" or "note " — not "notebook" etc.
  if (trimmed.length > 4 && trimmed[4] !== ' ') return null;

  // 1. Try multi-line head (no text after note): `note`, `note right`, `note right of X`, `note left X`
  // NOTE: NOTE_MULTI's (.+?) can greedily capture "participant text" as one group.
  // Only trust this match if the captured participant actually exists. Otherwise,
  // fall through to the bare-note handler which does proper participant-aware splitting.
  const multiMatch = trimmed.match(NOTE_MULTI);
  if (multiMatch) {
    const position =
      (multiMatch[1]?.toLowerCase() as 'right' | 'left') || 'right';
    let participantId = multiMatch[2] ?? null;
    if (!participantId) {
      if (!lastMsgFrom) {
        return { kind: 'pending', position, target: null, text: '' };
      }
      participantId = lastMsgFrom;
    }
    // §2.2: quotes around the target name are delimiters, not part of it.
    const lookupKey = normalizeName(peelQuotedName(participantId));
    if (participantIds.has(lookupKey)) {
      // Resolve to first-seen display id so the renderer can find it
      const found = participantByKey.get(lookupKey);
      return {
        kind: 'multi-head',
        position,
        // Verified participant — `participantIds.has(lookupKey)` confirmed.
        participantId: found?.id ?? (participantId as ParticipantId),
      };
    }
    // Participant not found — fall through to bare-note handler for proper resolution
  }

  // 2. Bare note: `note text` or `note left [of] X text`
  const bareMatch = trimmed.match(NOTE_BARE);
  if (bareMatch) {
    // Capture group 1 guaranteed present after successful match.
    const rest = bareMatch[1]!.trim();
    const restLower = rest.toLowerCase();

    // Check for positioned note: `note left/right ...`
    if (restLower.startsWith('left') || restLower.startsWith('right')) {
      const posWord = restLower.startsWith('left') ? 'left' : 'right';
      const position = posWord;
      let afterPos = rest.substring(posWord.length).trim();

      // Strip optional `of` keyword — track whether it was present
      let hadOf = false;
      if (afterPos.toLowerCase().startsWith('of ')) {
        afterPos = afterPos.substring(3).trim();
        hadOf = true;
      }

      if (!afterPos) {
        // Just `note left` or `note right` — multi-line head
        if (!lastMsgFrom || !participantIds.has(normalizeName(lastMsgFrom)))
          return { kind: 'pending', position, target: null, text: '' };
        // Verified — participantIds.has confirmed lastMsgFrom is registered.
        return {
          kind: 'multi-head',
          position,
          participantId: lastMsgFrom as ParticipantId,
        };
      }

      // Try to match a known participant at the start of afterPos
      const resolved = resolveParticipantAndText(
        afterPos,
        participantByKey,
        participantIds,
        sortedParticipantsCache
      );
      if (resolved) {
        if (resolved.text) {
          return {
            kind: 'single',
            position,
            participantId: resolved.participantId,
            text: resolved.text,
          };
        } else {
          // No text after participant — multi-line head
          return {
            kind: 'multi-head',
            position,
            participantId: resolved.participantId,
          };
        }
      }

      // No known participant matched.
      // If `of` was explicit (`note right of Z ...`), the user intended a
      // specific participant: one named later in the file, or none (#2976).
      if (hadOf) {
        return { kind: 'pending', position, target: afterPos, text: '' };
      }

      // Without `of`, treat remaining text as note content on the last-msg sender
      if (!lastMsgFrom || !participantIds.has(normalizeName(lastMsgFrom)))
        return { kind: 'pending', position, target: null, text: afterPos };
      return {
        kind: 'single',
        position,
        // Verified by participantIds.has check above.
        participantId: lastMsgFrom as ParticipantId,
        text: afterPos,
      };
    }

    // Plain `note text` — default position, last msg sender
    if (!lastMsgFrom || !participantIds.has(normalizeName(lastMsgFrom)))
      return { kind: 'pending', position: 'right', target: null, text: rest };
    return {
      kind: 'single',
      position: 'right',
      // Verified by participantIds.has check above.
      participantId: lastMsgFrom as ParticipantId,
      text: rest,
    };
  }

  return null;
}

/**
 * Try to match a known participant name at the start of a string.
 * Returns the matched participant and remaining text, or null if no match.
 * Tries longest match first (multi-word participant names).
 */
function resolveParticipantAndText(
  input: string,
  participantByKey: ReadonlyMap<string, SequenceParticipant>,
  participantIds: Set<string>,
  sortedParticipantsCache: SequenceParticipant[]
): { participantId: ParticipantId; text: string } | null {
  // Handle quoted participant: `"Auth Service" text`
  if (input.startsWith('"') || input.startsWith("'")) {
    // input[0] guaranteed by the startsWith check above.
    const quote = input[0]!;
    const endQuote = input.indexOf(quote, 1);
    if (endQuote > 0) {
      const name = input.substring(1, endQuote);
      const key = normalizeName(name);
      if (participantIds.has(key)) {
        const text = input.substring(endQuote + 1).trim();
        const found = participantByKey.get(key);
        // Verified by participantIds.has(key) above.
        return { participantId: found?.id ?? (name as ParticipantId), text };
      }
    }
    return null;
  }

  // Use pre-sorted participants (longest display id first) for greedy
  // matching. Compare via the shared normalizer so 'auth service text' matches
  // a participant declared as 'Auth Service'.
  const sorted = sortedParticipantsCache;
  for (const p of sorted) {
    const idLen = p.id.length;
    if (input.length < idLen) continue;
    const candidate = input.substring(0, idLen);
    if (normalizeName(candidate) !== normalizeName(p.id)) continue;
    const remaining = input.substring(idLen);
    // Must be followed by whitespace, end of string, or nothing
    if (remaining === '' || remaining[0] === ' ' || remaining[0] === '\t') {
      return { participantId: p.id, text: remaining.trim() };
    }
  }
  return null;
}

/** A `note` head with neither text nor an indented body (#3506). */
function noteNoTextWarning(lineNumber: number): DgmoError {
  return makeDgmoError(
    lineNumber,
    'This note has no text, so it is not drawn. Write the text after `note`, or indent it on the lines below.',
    'warning'
  );
}

/**
 * Parse a .dgmo file with `chart: sequence` into a structured representation.
 */
export function parseSequenceDgmo(
  content: string,
  palette?: PaletteColors
): ParsedSequenceDgmo {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  // Diagram-level options accumulator (Readonly<Record<...>> on the public
  // type; mutated locally during parse and assigned back via `result.options`).
  const optionsAccumulator: Record<string, string> = {};
  const result: Writable<ParsedSequenceDgmo> & {
    options: Record<string, string>;
  } = {
    title: null,
    titleLineNumber: null,
    participants: [],
    messages: [],
    elements: [],
    groups: [],
    sections: [],
    tagGroups: [],
    views: [],
    options: optionsAccumulator,
    diagnostics: [],
    error: null,
  };

  // Per-parse entity alias literal → canonical participantId map
  // (TD-18). Distinct from `aliasMap` further down, which is for
  // tag-group aliases (per the A1 naming convention). Per C8:
  // never persisted, fresh each parse.
  const nameAliasMap = new AliasRegistry();
  const resolveAlias = (token: string): string => {
    const trimmed = token.trim();
    return nameAliasMap.resolve(trimmed) ?? trimmed;
  };

  const fail = makeFail(result);

  /** Push a recoverable error and continue parsing. */
  const pushError = (line: number, message: string, code?: string): void => {
    const diag = makeDgmoError(line, message, 'error', code);
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  /** Push a non-fatal warning (does not set result.error). */
  const pushWarning = (line: number, message: string, code?: string): void => {
    result.diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };

  if (!content?.trim()) {
    return fail(0, 'Empty content');
  }

  // The `palette` line is every chart type's (src/palettes/directive.ts).
  // `render()` and `parseDgmo()` lift it before this parser runs, but the app
  // preview calls this parser on raw source, where the line would be an
  // unexpected one (#1469). Lifting is idempotent: an already-lifted line is
  // `//`, so the palette warnings are raised once, by whoever lifts first.
  const directive = extractPaletteDirective(content);
  result.diagnostics.push(...directive.diagnostics);

  const lines = directive.content.split('\n');
  // Tabs count as 4 spaces (measureIndent); a file that mixes the two nests
  // its blocks by that rule, not by how the editor draws them (#2956).
  {
    let first: { line: number; style: 'tabs' | 'spaces' } | null = null;
    for (let n = 0; n < lines.length; n++) {
      const lead = /^[ \t]*/.exec(lines[n]!)![0];
      if (!lead || lead.length === lines[n]!.length) continue;
      const style: 'tabs' | 'spaces' | 'mixed' =
        lead.includes('\t') && lead.includes(' ')
          ? 'mixed'
          : lead.includes('\t')
            ? 'tabs'
            : 'spaces';
      if (style !== 'mixed' && (!first || first.style === style)) {
        first ??= { line: n + 1, style };
        continue;
      }
      pushWarning(
        n + 1,
        first && style !== 'mixed'
          ? `This line indents with ${style}, but line ${String(first.line)} indents with ${first.style} — a tab counts as 4 spaces, so blocks may nest differently than they look`
          : 'This line indents with tabs and spaces together — a tab counts as 4 spaces, so blocks may nest differently than they look',
        SEQUENCE_DIAGNOSTIC_CODES.MIXED_INDENT
      );
      break;
    }
  }
  // Lazily: most diagrams never declare a multi-word name on its own line.
  let nameUses: Set<string> | null = null;
  const isUsedName = (name: string): boolean =>
    namesUse((nameUses ??= indexNameUses(collectNameUses(lines))), name);
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let hasExplicitChart = false;
  let contentStarted = false;
  let activeTagOptionLine = 0;
  // Whether the message body has begun (first message, section, block, or note).
  // Unlike `contentStarted` — which any declaration trips to close the
  // options/tag-group "headers first" window — `bodyStarted` stays false through
  // the entire declaration preamble so bare and typed participant declarations
  // can be freely interleaved. It gates bare-name declarations: once real body
  // content appears, a bare word is treated as a stray line, not a participant.
  let bodyStarted = false;
  let firstLineIndex = -1; // line index of the `sequence [Title]` first line (to skip in main loop)

  // Handle first non-empty, non-comment line for `sequence Title` syntax
  for (let fi = 0; fi < lines.length; fi++) {
    // In-bounds by loop guard.
    const fl = lines[fi]!.trim();
    if (!fl || fl.startsWith('//')) continue;
    const parsed = parseFirstLine(fl);
    if (parsed?.chartType === 'sequence') {
      hasExplicitChart = true;
      firstLineIndex = fi;
      if (parsed.title) {
        result.title = parsed.title;
        result.titleLineNumber = fi + 1;
      }
    }
    break;
  }

  // Group parsing state — the open [Group] headings, outermost first.
  // A `[Linux]` indented under `[Monolith]` NESTS rather than replacing it
  // (§3.3), so the owning group of a participant line is the deepest heading
  // less indented than that line; a heading or participant at indent N closes
  // every open group whose own heading sits at indent N or deeper. Mutated
  // during parse (participantIds.push); typed Writable so the local
  // accumulator can grow before the readonly-typed value is exposed.
  const groupStack: Array<{
    group: Writable<SequenceGroup>;
    indent: number;
  }> = [];
  /** The innermost open group, or null at the top level. */
  const activeGroup = (): Writable<SequenceGroup> | null =>
    groupStack.length > 0 ? groupStack[groupStack.length - 1]!.group : null;
  /** Close every open group whose heading sits at `indent` or deeper. */
  const closeGroupsTo = (indent: number): void => {
    while (
      groupStack.length > 0 &&
      groupStack[groupStack.length - 1]!.indent >= indent
    ) {
      groupStack.pop();
    }
  };
  /**
   * File a participant into the innermost open group and every ancestor above
   * it, so each frame's `participantIds` is its own full span. Membership is
   * still one group per participant — the innermost — which is what the
   * duplicate check reports on.
   */
  const joinActiveGroup = (
    key: ParticipantId,
    id: string,
    lineNumber: number
  ): void => {
    const innermost = activeGroup();
    if (!innermost || innermost.participantIds.includes(key)) return;
    const existingGroup = participantGroupMap.get(key);
    if (existingGroup) {
      pushError(
        lineNumber,
        `Participant '${id}' is already in group '${existingGroup}' — participants can only belong to one group`
      );
      return;
    }
    for (const frame of groupStack) {
      if (!frame.group.participantIds.includes(key)) {
        frame.group.participantIds.push(key);
      }
    }
    // participantGroupMap is keyed by normalized participant key
    participantGroupMap.set(key, innermost.name);
  };

  // Fast lookup set for participant existence checks (mirrors result.participants).
  // Holds NORMALIZED participant keys so 'Auth Service' and 'auth service' fold
  // to the same entry. Display label survives in result.participants[i].label.
  const participantIds = new Set<string>();

  // Map<normalizedKey, first-seen participant.id> — the canonical
  // identifier callers store on messages, group memberships, etc.
  const idByKey = new Map<string, string>();

  // Map<normalized participant.id, first participant with it> — what a scan
  // of result.participants for that key found, kept as each one is added so a
  // lookup is not a walk of every participant (#3527).
  const participantByKey = new Map<string, SequenceParticipant>();

  /**
   * Get-or-create a participant by normalized key. Returns the FIRST-SEEN
   * `participant.id` — which is the user's original casing/spacing.
   * Callers should use the returned value on messages, group memberships,
   * notes, etc. so all references resolve to the canonical id.
   *
   * Emits NAME_MERGED warning when an incoming source label normalizes to
   * an existing key but its display form differs (case/whitespace).
   */
  const addParticipant = (
    name: string,
    lineNumber: number,
    extras?: {
      type?: ParticipantType;
      position?: number;
      label?: string;
      metadata?: Record<string, string>;
    }
  ): ParticipantId => {
    // §2.2: `"..."` around a name is a delimiter, not label text. Peel before
    // normalizing so a quoted declaration and a bare reference key the same.
    const peeled = peelQuotedName(name);
    // A participant name never contains a colon — every `key: value` tail is
    // peeled into metadata before we get here, so one that survived means the
    // rest of a line was swallowed into the name. This is the backstop for the
    // shapes the colon-postfix guard cannot see, e.g. `A -label-> B: extra`,
    // where the labeled-arrow parser succeeds and never reaches that guard.
    // Quoting is the explicit opt-in (§2.2), so a peeled name is exempt.
    if (peeled === name.trim() && peeled.includes(':')) {
      pushError(
        lineNumber,
        `'${peeled}' is not a participant name — a colon here means the rest of the line was read as the name. Put the message inside the arrow: 'A -message-> B'`
      );
    }
    const key = normalizeName(peeled);
    const trimmed = peeled.trim() as ParticipantId;
    const incomingLabel = extras?.label ?? trimmed;
    if (participantIds.has(key)) {
      const existing = participantByKey.get(key);
      if (existing) {
        if (
          displayName(existing.label) !== displayName(incomingLabel) ||
          displayName(existing.id) !== displayName(trimmed)
        ) {
          result.diagnostics.push(
            makeDgmoError(
              lineNumber,
              nameMergedMessage({
                incomingDisplay: trimmed,
                incomingLine: lineNumber,
                existingDisplay: existing.id,
                existingLine: existing.lineNumber,
              }),
              'warning',
              NAME_DIAGNOSTIC_CODES.NAME_MERGED
            )
          );
        }
        return existing.id;
      }
      // Fallback: idByKey lookup hit but participant somehow missing.
      return (idByKey.get(key) ?? trimmed) as ParticipantId;
    }
    participantIds.add(key);

    idByKey.set(key, trimmed);
    sortedCacheDirty = true;
    const added: SequenceParticipant = {
      id: trimmed,
      label: incomingLabel,
      type: extras?.type ?? inferParticipantType(peeled),
      lineNumber,
      ...(extras?.position !== undefined ? { position: extras.position } : {}),
      // takePosition() may have emptied the metadata record (position was
      // its only key) — don't attach an empty object.
      ...(extras?.metadata && Object.keys(extras.metadata).length > 0
        ? { metadata: extras.metadata }
        : {}),
    };
    result.participants.push(added);
    if (!participantByKey.has(normalizeName(added.id))) {
      participantByKey.set(normalizeName(added.id), added);
    }
    return trimmed;
  };

  // Cache sorted participants (longest ID first) for greedy name matching in notes.
  // Invalidated whenever a new participant is added.
  let sortedParticipantsCache: SequenceParticipant[] = [];
  let sortedCacheDirty = true;

  /** Get sorted participants (longest display label first), rebuilding only when dirty. */
  const getSortedParticipants = (): SequenceParticipant[] => {
    if (sortedCacheDirty) {
      sortedParticipantsCache = [...result.participants].sort(
        (a, b) => b.label.length - a.label.length
      );
      sortedCacheDirty = false;
    }
    return sortedParticipantsCache;
  };

  // Track participant → group name for duplicate membership detection
  const participantGroupMap = new Map<string, string>();

  // Tag group parsing state
  let currentTagGroup: Writable<TagGroup> | null = null;
  const aliasMap = new Map<string, string>();

  /**
   * Split same-line metadata from a line: "core k: v" (§1.4)
   * → { core, meta }. Dispatched via splitNameAndMeta + SEQUENCE_REGISTRY.
   */
  const splitPipe = (
    text: string,
    ln?: number
  ): { core: string; meta?: Record<string, string>; alias?: string } => {
    // §1.4 unified metadata grammar — same-line cut, no pipe.
    const registry = withTagAliases(
      SEQUENCE_REGISTRY,
      new Set(aliasMap.keys())
    );
    // A participant has no colour slot: a colour word is name text (§1.5).
    const split = splitNameAndMeta(
      text,
      registry,
      aliasMap,
      undefined,
      undefined,
      undefined,
      { peelColor: false }
    );
    // A message line's keys are read by the edge rule below (§1.10.2).
    const isMessage = ARROW_PATTERN.test(text) && !/^note(\s|$)/i.test(text);
    if (ln != null && !isMessage) {
      warnUnknownMetaKeys(
        split.meta,
        registry,
        (msg, code) => pushWarning(ln, msg, code),
        split.name
      );
    }
    if (Object.keys(split.meta).length > 0) {
      // splitNameAndMeta peels a trailing `as <alias>` off the name region
      // when same-line metadata is present (the alias must precede the meta,
      // which runs to EOL). Propagate it so callers can register the alias —
      // the no-meta branch below leaves `as <alias>` in `core` for the
      // caller's own peeling.
      return {
        core: split.name,
        meta: split.meta,
        ...(split.alias !== undefined && { alias: split.alias }),
      };
    }
    return { core: text };
  };

  /**
   * Pull the layout-order `position:` key out of a participant's
   * parsed metadata (§3.2). Position is a layout directive, not display
   * metadata, so it is *removed* from the record after extraction. A
   * non-integer value raises an error and yields no position.
   */
  const takePosition = (
    meta: Record<string, string> | undefined,
    ln: number
  ): number | undefined => {
    if (meta?.['position'] === undefined) return undefined;
    const raw = meta['position'];
    delete meta['position'];
    const n = parseInt(raw, 10);
    if (!/^-?\d+$/.test(raw.trim()) || Number.isNaN(n)) {
      pushError(ln, `'position: ${raw}' must be an integer slot index`);
      return undefined;
    }
    return n;
  };

  // Block parsing state — blocks are built mutably during parse, then
  // assigned back into the readonly-typed `ParsedSequenceDgmo`.
  const blockStack: {
    block: Writable<SequenceBlock>;
    indent: number;
    inElse: boolean;
    activeElseIfBranch?: Writable<ElseIfBranch>;
  }[] = [];
  const currentContainer = (): SequenceElement[] => {
    if (blockStack.length === 0) return result.elements;
    // In-bounds by the length check above.
    const top = blockStack[blockStack.length - 1]!;
    if (top.activeElseIfBranch) return top.activeElseIfBranch.children;
    return top.inElse ? top.block.elseChildren : top.block.children;
  };

  // Track last message sender for default note positioning
  let lastMsgFrom: string | null = null;
  /** Notes read before their participant could be told (#2976). */
  const pendingNotes: {
    note: Writable<SequenceNote>;
    container: SequenceElement[];
    target: string | null;
    nameOnly: boolean;
  }[] = [];

  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const raw = lines[i]!;
    const trimmed = raw.trim();
    const lineNumber = i + 1;
    nameAliasMap.at(lineNumber);

    // Skip empty lines
    if (!trimmed) {
      closeGroupsTo(0);
      currentTagGroup = null;
      continue;
    }

    // Skip first line already handled as `sequence [Title]`
    if (i === firstLineIndex) continue;

    // `highlight …` story view (#2041): consumed before any block or section
    // matching, and it neither opens nor closes a block.
    if (/^highlight(\s|$)/.test(raw)) {
      const emphasis = parseEmphasisDirective(trimmed, lineNumber);
      if (emphasis?.kind === 'highlight') {
        result.emphasis = emphasis;
        continue;
      }
    }

    // `view Name` block (#2966): a name, then indented `verb names` lines.
    // Closes every open block and group, like any line at column 0.
    if (/^view\s+\S/.test(raw) && !/[-~]>|<[-~]/.test(trimmed)) {
      blockStack.length = 0;
      closeGroupsTo(0);
      currentTagGroup = null;
      const actions: SequenceViewAction[] = [];
      while (
        i + 1 < lines.length &&
        lines[i + 1]!.trim() &&
        /^\s/.test(lines[i + 1]!)
      ) {
        i++;
        const t = lines[i]!.trim();
        if (t.startsWith('//')) continue;
        const m = /^(\S+?)(?:\s+(.*))?$/.exec(t);
        const verb = m![1]!.toLowerCase();
        if (!(SEQUENCE_VIEW_VERBS as readonly string[]).includes(verb)) {
          pushWarning(
            i + 1,
            `'${m![1]!}' is not a view verb — use ${SEQUENCE_VIEW_VERBS.join(', ')}`,
            SEQUENCE_DIAGNOSTIC_CODES.VIEW_NAME
          );
          continue;
        }
        const arg = (m![2] ?? '').trim();
        if (!arg) {
          pushWarning(
            i + 1,
            `'${verb}' needs a name after it`,
            SEQUENCE_DIAGNOSTIC_CODES.VIEW_NAME
          );
          continue;
        }
        actions.push({
          verb: verb as SequenceViewVerb,
          arg,
          lineNumber: i + 1,
        });
      }
      result.views.push({
        name: trimmed.slice(4).trim(),
        lineNumber,
        actions,
      });
      continue;
    }

    // Parse group heading — [Group Name] or [Group Name] | k: v
    const groupMatch = trimmed.match(GROUP_HEADING_PATTERN);
    if (groupMatch) {
      // Capture group 1 guaranteed present after successful match.
      const groupName = groupMatch[1]!.trim();
      const groupColor = groupMatch[2]?.trim();
      let groupMeta: Record<string, string> | undefined;

      // Parse metadata and collapse state AFTER the closing bracket
      let afterBracket = groupMatch[3]?.trim() ?? '';
      let isCollapsed = false;

      // Canonical bare `collapsed` trailing flag (§1.8, decision #48) —
      // peeled from the tail before the metadata split. Case-sensitive
      // lowercase, so `[Mission Collapsed]`-style names never collide.
      const barePeel = peelTrailingCollapsedFlag(afterBracket);
      if (barePeel.collapsed) {
        isCollapsed = true;
        afterBracket = barePeel.rest;
      }

      // A colour word opens the tail (§1.8, #3470): `[Auth] blue t: Core`.
      const colorPeel = peelGroupColor(
        afterBracket,
        lineNumber,
        result.diagnostics,
        palette
      );
      afterBracket = colorPeel.rest;

      // §1.4 same-line metadata on group header
      if (afterBracket) {
        const groupRegistry = withTagAliases(
          SEQUENCE_REGISTRY,
          new Set(aliasMap.keys())
        );
        const split = splitNameAndMeta(afterBracket, groupRegistry, aliasMap);
        warnUnknownMetaKeys(
          split.meta,
          groupRegistry,
          (msg, code) => pushWarning(lineNumber, msg, code),
          split.name
        );
        if (Object.keys(split.meta).length > 0) groupMeta = split.meta;
        // The removed `[Group] collapsed: true` (#3430): warn and drop it.
        if (groupMeta?.['collapsed'] !== undefined) {
          result.diagnostics.push(
            removedCollapsedWarning(groupMeta['collapsed'], lineNumber)
          );
          delete groupMeta['collapsed'];
          if (Object.keys(groupMeta).length === 0) groupMeta = undefined;
        }
      }

      if (groupColor) {
        pushWarning(
          lineNumber,
          `'(${groupColor})' parens-color syntax removed from sequence diagrams — use 'tag:' groups for coloring`
        );
      }
      contentStarted = true;

      // §3.3 — a heading at indent N closes every group opened at N or
      // deeper, so `[Linux]` at indent 2 nests inside `[Monolith]` at 0 while
      // a sibling `[NEC Cloud]` back at 0 does not.
      const headingIndent = measureIndent(raw);
      closeGroupsTo(headingIndent);
      const depth = groupStack.length;

      if (depth >= MAX_GROUP_DEPTH) {
        // §1.8 (#3468): the too-deep group is refused rather than dropped on
        // the floor: it never opens, so its participants file into the group
        // above it.
        result.diagnostics.push(
          groupTooDeep(
            lineNumber,
            groupName,
            depth + 1,
            activeGroup()?.name ?? ''
          )
        );
        continue;
      }

      const parentGroup = activeGroup();
      const group: Writable<SequenceGroup> = {
        name: groupName,
        participantIds: [],
        lineNumber,
        depth,
        ...(parentGroup ? { parent: parentGroup.name } : {}),
        ...(groupMeta ? { metadata: groupMeta } : {}),
        ...(colorPeel.color !== undefined ? { color: colorPeel.color } : {}),
        ...(isCollapsed ? { collapsed: true } : {}),
      };
      result.groups.push(group);
      groupStack.push({ group, indent: headingIndent });
      continue;
    }

    // Detect pipe-inside-brackets error: [Name | meta] → suggest [Name] | meta
    if (trimmed.startsWith('[')) {
      const fallbackMatch = trimmed.match(GROUP_HEADING_FALLBACK);
      // Capture group 1 guaranteed present after successful match.
      if (fallbackMatch?.[1]!.includes('|')) {
        const rawInside = fallbackMatch[1]!;
        const pipeIdx = rawInside.indexOf('|');
        const cleanName = rawInside
          .substring(0, pipeIdx)
          .trim()
          .replace(/\([^)]*\)$/, '')
          .trim();
        const metaPart = rawInside
          .substring(pipeIdx)
          .replace(/^\|\s*/, '')
          .trim();
        pushError(
          lineNumber,
          `Metadata goes after the bracket with no pipe — use '[${cleanName}] ${metaPart}' (e.g. '[Backend] t: Product'), not '[${rawInside.trim()}]'`
        );
        continue;
      }
    }

    // Close every group this line's indentation has left behind. At indent 0
    // that is all of them, which is what one `activeGroup` slot used to do.
    closeGroupsTo(measureIndent(raw));

    // Skip comments — only // is supported
    if (trimmed.startsWith('//')) continue;

    // Reject # as comment syntax
    if (trimmed.startsWith('#')) {
      pushError(lineNumber, 'Use // for comments');
      continue;
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (parseChartFrameLine(result, raw, lineNumber, result.diagnostics)) {
      currentTagGroup = null;
      continue;
    }

    // ---- Tag group handling ----
    // Tag block heading: "tag Name as <alias>"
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
        aliasMap.set(
          tagBlockMatch.alias.toLowerCase(),
          tagAttrKey(tagBlockMatch.name)
        );
      }
      aliasMap.set(
        normalizeName(tagBlockMatch.name),
        tagAttrKey(tagBlockMatch.name)
      );
      result.tagGroups.push(newTagGroup);
      continue;
    }

    // Tag group entries (indented Value color under tag heading)
    // First entry is the default unless another is marked `default`
    if (currentTagGroup && !contentStarted && measureIndent(raw) > 0) {
      const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
      const { label: colorless, color } = extractColor(
        cleanEntry,
        palette,
        result.diagnostics,
        lineNumber
      );
      const { label, treatments } = peelTagTreatments(
        colorless,
        SEQUENCE_TREATMENTS,
        sequenceTreatmentRefusal,
        result.diagnostics,
        lineNumber
      );
      // Bare value (no explicit color) → keep it; finalized below.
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

    // Non-indented line after tag group — close it
    if (currentTagGroup) {
      currentTagGroup = null;
    }

    // Parse section dividers — "== Label ==" or "== Label(color) =="
    // Close blocks first — sections at indent 0 should not nest inside blocks
    const sectionPeel = trimmed.startsWith('==')
      ? peelSectionMarker(trimmed)
      : null;
    if (sectionPeel?.removed !== undefined) {
      result.diagnostics.push(
        removedCollapsedWarning(sectionPeel.removed, lineNumber)
      );
    }
    const sectionMatch = (sectionPeel?.line ?? trimmed).match(SECTION_PATTERN);
    if (sectionMatch) {
      const sectionIndent = measureIndent(raw);
      while (blockStack.length > 0) {
        // In-bounds by the length check above.
        const top = blockStack[blockStack.length - 1]!;
        if (sectionIndent > top.indent) break;
        blockStack.pop();
      }
      // Capture group 1 guaranteed present after successful match.
      const labelRaw = sectionMatch[1]!.trim();
      // Scoped to recognized 11-name palette colors only (§1.5).
      const colorMatch = labelRaw.match(
        /^(.+?)\((red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white)\)$/
      );
      if (colorMatch) {
        pushWarning(
          lineNumber,
          `'(${colorMatch[2]})' parens-color syntax removed from sequence diagrams — use 'tag:' groups for coloring`
        );
      }
      contentStarted = true;
      bodyStarted = true;
      const section: SequenceSection = {
        kind: 'section',
        // Capture group 1 guaranteed present after successful match.
        label: colorMatch ? colorMatch[1]!.trim() : labelRaw,
        lineNumber,
        ...(sectionPeel?.collapsed && { collapsed: true }),
      };
      result.sections.push(section);
      currentContainer().push(section);
      continue;
    }

    // Parse header key: value lines (always top-level)
    // Skip 'note' lines — parsed in the indent-aware section below
    const colonIndex = trimmed.indexOf(':');
    // §1.4: a real header key is a single identifier. Participant
    // lines with same-line metadata (`CheckoutSvc o: Checkout`) have
    // a space inside the pre-colon region — those are content lines,
    // not header options.
    const preColon =
      colonIndex > 0 ? trimmed.substring(0, colonIndex).trim() : '';
    const preColonIsSingleIdent = /^[A-Za-z][\w-]*$/.test(preColon);
    if (
      colonIndex > 0 &&
      preColonIsSingleIdent &&
      !trimmed.includes('->') &&
      !trimmed.includes('~>') &&
      !trimmed.includes('<-') &&
      !trimmed.includes('<~') &&
      !trimmed.includes('|')
    ) {
      const key = preColon.toLowerCase();
      if (key === 'note' || key.startsWith('note ')) {
        // Fall through to indent-aware note parsing below
      } else {
        const value = trimmed.substring(colonIndex + 1).trim();

        // Enforce headers-before-content
        if (contentStarted) {
          pushError(
            lineNumber,
            `Options like '${key}: ${value}' must appear before the first message or declaration`
          );
          continue;
        }

        // Store other options
        result.options[key] = value;
        continue;
      }
    }

    // Parse space-separated options (no colon): `no-activations`, `solid-fill`, `active-tag Priority`
    {
      const optLower = trimmed;
      // Negated boolean: `no-activations` → options.activations = 'off'
      if (optLower.startsWith('no-')) {
        const base = optLower.substring(3);
        if (KNOWN_SEQ_BOOLEANS.has(base) || NO_PREFIX_ONLY_BOOLEANS.has(base)) {
          // §1.9 (#3425): after content it is still applied, with a warning.
          if (contentStarted)
            result.diagnostics.push(
              emit(DIRECTIVE_AFTER_CONTENT_DX, lineNumber, { word: optLower })
            );
          result.options[base] = 'off';
          continue;
        }
      }
      // Key-value option: `active-tag Priority`
      const spaceMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (spaceMatch) {
        // Capture groups 1 and 2 guaranteed present after successful match.
        const optKey = spaceMatch[1]!.toLowerCase();
        const optVal = spaceMatch[2]!.trim();
        if (KNOWN_SEQ_OPTIONS.has(optKey) || KNOWN_SEQ_BOOLEANS.has(optKey)) {
          if (contentStarted)
            result.diagnostics.push(
              emit(DIRECTIVE_AFTER_CONTENT_DX, lineNumber, { word: optKey })
            );
          result.options[optKey] = optVal;
          if (optKey === 'active-tag') activeTagOptionLine = lineNumber;
          continue;
        }
      }
      // Bare boolean keyword: fill family (§1.9) / `no-title`
      if (KNOWN_SEQ_BOOLEANS.has(optLower)) {
        if (contentStarted)
          result.diagnostics.push(
            emit(DIRECTIVE_AFTER_CONTENT_DX, lineNumber, { word: optLower })
          );
        if (FILL_FAMILY_TOKENS.has(optLower)) {
          for (const t of FILL_FAMILY_TOKENS) delete result.options[t];
          if (optLower === 'fill-tint') continue;
        }
        result.options[optLower] = 'on';
        continue;
      }
    }

    // Parse "Name is a type [position N]" declarations (always top-level).
    // The legacy `aka Alias` modifier is no longer supported — Universal Name
    // Handling makes aliasing unnecessary because forgiving normalization
    // handles casing/whitespace differences automatically.
    // Skip lines starting with 'note' — handled by note parsing below.
    const {
      core: isACore,
      meta: isAMeta,
      alias: isAAlias,
    } = splitPipe(trimmed, lineNumber);
    // A line carrying a sequence arrow is a message, even when its label
    // reads "it is a big deal" (#2955) — never a declaration.
    const isAMatch =
      !/^note(\s|$)/i.test(trimmed) && !ARROW_PATTERN.test(isACore)
        ? isACore.match(IS_A_PATTERN)
        : null;
    if (isAMatch) {
      contentStarted = true;
      // Capture groups 1 and 2 guaranteed present after successful match.
      const id = isAMatch[1]!;
      const typeStr = isAMatch[2]!.toLowerCase();
      const remainder = isAMatch[3]?.trim() ?? '';

      const participantType: ParticipantType = VALID_PARTICIPANT_TYPES.has(
        typeStr
      )
        ? (typeStr as ParticipantType)
        : 'default';

      // TD-18: extract trailing `as <alias>` and register it. Order on the
      // line is `Name is a TYPE as <alias> [position: N]`. When same-line
      // metadata is present, splitPipe already peeled the alias (it must
      // precede the metadata) and handed it back as `isAAlias`; otherwise
      // the alias is still in `remainder` for us to peel here.
      if (isAAlias !== undefined) {
        nameAliasMap.declare(isAAlias, id, lineNumber);
      }
      nameAliasMap.noteCanonical(id, lineNumber);
      const asInRemainder = remainder.match(
        /^(.*?)\s*\bas\s+([a-z][A-Za-z0-9_]{0,11})\s*$/
      );
      if (asInRemainder) {
        // Capture group 2 guaranteed present after successful match.
        nameAliasMap.declare(asInRemainder[2]!, id, lineNumber);
      }

      // Position is colon-keyed metadata (§3.2) — pull it from the parsed meta.
      const position = takePosition(isAMeta, lineNumber);

      // Avoid duplicate participant declarations
      const key = addParticipant(id, lineNumber, {
        type: participantType,
        ...(position !== undefined && { position }),
        ...(isAMeta !== undefined && { metadata: isAMeta }),
      });
      // Track group membership
      joinActiveGroup(key, id, lineNumber);
      continue;
    }

    // Legacy `Name(color)` participant declaration at any level (§1.5 hard
    // break). Scoped to the 11-name palette so `funcCall(arg)` doesn't trip.
    const { core: colorCore, meta: colorMeta } = splitPipe(trimmed, lineNumber);
    const coloredMatch = colorCore.match(COLORED_PARTICIPANT_PATTERN);
    if (coloredMatch && !ARROW_PATTERN.test(colorCore)) {
      // Capture groups 1 and 2 guaranteed present after successful match.
      const id = coloredMatch[1]!;
      const color = coloredMatch[2]!.trim();
      pushError(
        lineNumber,
        `'${id}(${color})' parens-color syntax is no longer supported — use 'tag:' groups for coloring`
      );
      contentStarted = true;
      const key = addParticipant(id, lineNumber, {
        ...(colorMeta !== undefined && { metadata: colorMeta }),
      });
      joinActiveGroup(key, id, lineNumber);
      continue;
    }

    // Bare participant name — either inside an active group (indented) or top-level declaration
    // Supports pipe metadata: "  API | c: Gateway" or "Tapin2 | l:Park"
    {
      const {
        core: bareCore,
        meta: bareMeta,
        alias: bareAlias,
      } = splitPipe(trimmed, lineNumber);
      const inGroup = activeGroup() !== null && measureIndent(raw) > 0;
      // `note collapsed: true` is a folded note head (#1741), not a
      // participant named `note` carrying metadata.
      // A bare `note` / `note left of X` line with its text still to come is
      // a note too, never a participant named `note` (#3506).
      const isNoteHead =
        (/^note(\s|$)/i.test(bareCore) &&
          bareMeta?.['collapsed'] !== undefined) ||
        /^note(\s+(left|right)(\s+of\b.*)?)?$/.test(bareCore);
      if (
        !isNoteHead &&
        // One token always declares. A multi-word name declares when the
        // line carries metadata (#1823), is quoted, or names a participant a
        // message or note uses (#2665) — so a stray prose line still does
        // not become a column.
        (/^\S+$/.test(bareCore) ||
          (/^\S(.*\S)?$/.test(bareCore) &&
            (bareMeta !== undefined ||
              /^"[^"]+"$/.test(bareCore) ||
              isUsedName(bareCore)))) &&
        !ARROW_PATTERN.test(bareCore) &&
        (inGroup || !bodyStarted || bareMeta)
      ) {
        contentStarted = true;
        const id = bareCore;
        if (bareAlias !== undefined)
          nameAliasMap.declare(bareAlias, id, lineNumber);
        nameAliasMap.noteCanonical(id, lineNumber);
        // Colon-keyed `position: N` (§3.2) arrives as metadata here.
        const position = takePosition(bareMeta, lineNumber);
        const key = addParticipant(id, lineNumber, {
          ...(position !== undefined && { position }),
          ...(bareMeta !== undefined && { metadata: bareMeta }),
        });
        joinActiveGroup(key, id, lineNumber);
        continue;
      }
    }

    // ---- Indent-aware parsing for messages and block keywords ----
    const indent = measureIndent(raw);

    // Close blocks whose scope has ended (indent decreased)
    // The block this line closes at its own indent: an `else` aligned with a
    // `loop` names the loop in its error, not a missing `if` (#2956).
    let closedAtIndent: SequenceBlock['type'] | null = null;
    while (blockStack.length > 0) {
      // In-bounds by the length check above.
      const top = blockStack[blockStack.length - 1]!;
      if (indent > top.indent) break;
      // Keep block on stack when an 'else' line matches current indent — handled below
      if (
        indent === top.indent &&
        (top.block.type === 'if' || top.block.type === 'parallel')
      ) {
        if (/^else(\s+\S.*)?$/i.test(trimmed)) break;
      }
      if (indent === top.indent) closedAtIndent = top.block.type;
      blockStack.pop();
    }
    // The loop or parallel block a stray `else` sits in or beside, if any.
    const elseOwner = (): 'loop' | 'parallel' | undefined => {
      if (closedAtIndent === 'loop') return 'loop';
      const enclosing = blockStack[blockStack.length - 1]?.block.type;
      return enclosing === 'loop' || enclosing === 'parallel'
        ? enclosing
        : undefined;
    };

    // Split pipe metadata before arrow parsing (arrows use $ anchor)
    const isMessageLine =
      ARROW_PATTERN.test(trimmed) && !/^note(\s|$)/i.test(trimmed);
    const piped = splitPipe(trimmed, lineNumber);
    let arrowCore = piped.core;
    let arrowMeta = piped.meta;
    if (isMessageLine) {
      // §1.10.2 (#3444): a message reads tag values only. Any other key after
      // its target is warned and cut, so the message reaches the participant.
      const end = Math.max(
        arrowCore.lastIndexOf('->'),
        arrowCore.lastIndexOf('~>')
      );
      const head = end < 0 ? '' : arrowCore.slice(0, end + 2);
      const read = readEdgeMetadata(
        lineNumber,
        'sequence',
        arrowCore.slice(head.length),
        arrowMeta ?? {},
        (k) => aliasMap.has(k) || [...aliasMap.values()].includes(k),
        [...aliasMap.keys()]
      );
      for (const d of read.diagnostics) result.diagnostics.push(d);
      arrowCore = `${head} ${read.name}`.trim();
      arrowMeta =
        Object.keys(read.metadata).length > 0 ? read.metadata : undefined;
    }

    // Parse message lines first — arrows take priority over keywords
    // Reject "async" keyword prefix — use ~> instead
    const asyncPrefixMatch = arrowCore.match(/^async\s+(.+)$/i);
    // Capture group 1 guaranteed present after successful match.
    if (asyncPrefixMatch && ARROW_PATTERN.test(asyncPrefixMatch[1]!)) {
      pushError(lineNumber, 'Use ~> for async messages: A ~> B: message');
      continue;
    }

    // One message per line (§1.7): `A -> B -> C` would draw a message to a
    // participant named "B -> C". A reply is its own line, so no chain.
    if (!/^note(\s|$)/i.test(arrowCore) && isChainedArrowLine(arrowCore)) {
      const d = chainedArrows(lineNumber, arrowCore, 'sequence');
      pushError(lineNumber, d.message, d.code);
      continue;
    }

    // ---- Labeled arrows: -label->, ~label~> ----
    // Must be checked BEFORE plain arrow patterns to avoid partial matches
    const labeledArrow = parseArrow(arrowCore);
    if (labeledArrow && 'error' in labeledArrow) {
      pushError(lineNumber, labeledArrow.error, labeledArrow.code);
      continue;
    }
    if (labeledArrow) {
      contentStarted = true;
      bodyStarted = true;
      const { from, to, label: rawLabel, async: isAsync } = labeledArrow;
      const fromKey = addParticipant(resolveAlias(from), lineNumber);
      const toKey = addParticipant(resolveAlias(to), lineNumber);
      lastMsgFrom = fromKey;

      // TD-13/TD-14: validate in-arrow label characters
      const labelResult = parseInArrowLabel(rawLabel, lineNumber);
      labelResult.diagnostics.forEach((d) => result.diagnostics.push(d));
      const label = labelResult.label ?? rawLabel;

      const msg: SequenceMessage = {
        kind: 'message',
        from: fromKey,
        to: toKey,
        label,
        lineNumber,
        ...(isAsync ? { async: true } : {}),
        ...(arrowMeta ? { metadata: arrowMeta } : {}),
      };
      result.messages.push(msg);
      currentContainer().push(msg);
      continue;
    }

    // ---- Error: old colon-postfix syntax (A -> B: msg) ----
    // Participant names may contain spaces, so both sides are `.+?` rather
    // than single tokens. They were `\S+` and `[^\s:]+` until 2026-08-07, which
    // meant `Dify Agent -> Python Bridge: POST /mcp` missed this guard entirely,
    // fell through to the bare-arrow branch below, and drew a participant
    // literally named `Python Bridge: POST /mcp` — valid, silent, and not the
    // diagram anyone wrote. Every legitimate `key: value` tail has already been
    // peeled into `arrowMeta` by splitPipe above, so a colon still standing in
    // `arrowCore` after a bare arrow is always the removed syntax.
    // Excluding `"` from the target keeps a deliberately quoted name out of it:
    // `A -> "B: lit"` is someone asking for that colon (§2.2), not the old
    // syntax. A lookahead does not work here — `\s*` backtracks to zero width
    // and the check then passes on the space before the quote.
    const colonPostfixSync = arrowCore.match(
      /^(.+?)(?<!\s)\s*->\s*(?!\s)([^:"]+?)(?<!\s)\s*:\s*(.+)$/
    );
    const colonPostfixAsync = arrowCore.match(
      /^(.+?)(?<!\s)\s*~>\s*(?!\s)([^:"]+?)(?<!\s)\s*:\s*(.+)$/
    );
    const colonPostfix = colonPostfixSync ?? colonPostfixAsync;
    if (colonPostfix) {
      // Capture groups 1-3 guaranteed present after successful match.
      const a = colonPostfix[1]!;
      const b = colonPostfix[2]!;
      const msg = colonPostfix[3]!.trim();
      const arrowChar = colonPostfixAsync ? '~' : '-';
      const arrowEnd = colonPostfixAsync ? '~>' : '->';
      pushError(
        lineNumber,
        `Colon syntax is no longer supported. Use '${a} ${arrowChar}${msg}${arrowEnd} ${b}' instead`
      );
      continue;
    }

    // ---- Error: plain bidirectional arrows (A <-> B, A <~> B) ----
    const bidiPlainMatch = arrowCore.match(
      /^(.+?)(?<!\s)\s*(?:<->|<~>)\s*(.+)/
    );
    if (bidiPlainMatch) {
      const d = unsupportedArrow(
        lineNumber,
        arrowCore.includes('<~>') ? '<~>' : '<->',
        'sequence',
        ['->', '~>'],
        "To draw both directions, write two lines: 'A -msg-> B' and 'B -msg-> A'."
      );
      pushError(lineNumber, d.message, d.code);
      continue;
    }

    // ---- Deprecated bare return arrows: A <- B, A <~ B ----
    const bareReturnSync = arrowCore.match(/^(.+?)(?<!\s)\s*<-\s*(.+)$/);
    const bareReturnAsync = arrowCore.match(/^(.+?)(?<!\s)\s*<~\s*(.+)$/);
    const bareReturn = bareReturnSync ?? bareReturnAsync;
    if (bareReturn) {
      const to = bareReturn[1];
      const from = bareReturn[2];
      const d = unsupportedArrow(
        lineNumber,
        bareReturnSync ? '<-' : '<~',
        'sequence',
        ['->', '~>'],
        `Arrows point left to right: write '${from} -> ${to}'.`
      );
      pushError(lineNumber, d.message, d.code);
      continue;
    }

    // ---- Bare (unlabeled) call arrows: A -> B, A ~> B ----
    const bareCallSync = arrowCore.match(/^(.+?)(?<!\s)\s*->\s*(.+)$/);
    const bareCallAsync = arrowCore.match(/^(.+?)(?<!\s)\s*~>\s*(.+)$/);
    const bareCall = bareCallSync ?? bareCallAsync;
    if (bareCall) {
      contentStarted = true;
      bodyStarted = true;
      // Capture groups 1 and 2 guaranteed present after successful match.
      const from = bareCall[1]!;
      const to = bareCall[2]!;
      const fromKey = addParticipant(resolveAlias(from), lineNumber);
      const toKey = addParticipant(resolveAlias(to), lineNumber);
      lastMsgFrom = fromKey;

      const msg: SequenceMessage = {
        kind: 'message',
        from: fromKey,
        to: toKey,
        label: '',
        lineNumber,
        ...(bareCallAsync ? { async: true } : {}),
        ...(arrowMeta ? { metadata: arrowMeta } : {}),
      };
      result.messages.push(msg);
      currentContainer().push(msg);
      continue;
    }

    // Parse 'if <label>' block keyword
    const ifMatch = trimmed.match(/^if\s+(.+)$/i);
    if (ifMatch) {
      contentStarted = true;
      bodyStarted = true;
      const block: Writable<SequenceBlock> = {
        kind: 'block',
        type: 'if',
        // Capture group 1 guaranteed present after successful match.
        ...peeledBlock(ifMatch[1]!),
        children: [],
        elseChildren: [],
        lineNumber,
      };
      currentContainer().push(block);
      blockStack.push({ block, indent, inElse: false });
      continue;
    }

    // Parse 'loop <label>' block keyword
    const loopMatch = trimmed.match(/^loop\s+(.+)$/i);
    if (loopMatch) {
      contentStarted = true;
      bodyStarted = true;
      const block: Writable<SequenceBlock> = {
        kind: 'block',
        type: 'loop',
        // Capture group 1 guaranteed present after successful match.
        ...peeledBlock(loopMatch[1]!),
        children: [],
        elseChildren: [],
        lineNumber,
      };
      currentContainer().push(block);
      blockStack.push({ block, indent, inElse: false });
      continue;
    }

    // Parse 'parallel [label]' block keyword
    const parallelMatch = trimmed.match(/^parallel(?:\s+(.+))?$/i);
    if (parallelMatch) {
      contentStarted = true;
      bodyStarted = true;
      const block: Writable<SequenceBlock> = {
        kind: 'block',
        type: 'parallel',
        ...peeledBlock(parallelMatch[1] ?? ''),
        children: [],
        elseChildren: [],
        lineNumber,
      };
      if (!block.label) {
        pushWarning(
          lineNumber,
          "'parallel' needs a label, like 'parallel fan-out' — the frame is drawn with none",
          SEQUENCE_DIAGNOSTIC_CODES.PARALLEL_NO_LABEL
        );
      }
      currentContainer().push(block);
      blockStack.push({ block, indent, inElse: false });
      continue;
    }

    // 'else if' with nothing after it is not the label "if".
    if (/^else\s+if$/i.test(trimmed)) {
      pushError(lineNumber, "'else if' needs a condition.");
      continue;
    }

    // Parse 'else if <label>', and 'else <label>', which means the same (#1131).
    // Must come before bare 'else'.
    // `else collapsed` is a bare `else` folded (#2960), handled below.
    const elseFoldOnly = /^[Ee][Ll][Ss][Ee]\s+collapsed$/.test(trimmed);
    const elseIfMatch = elseFoldOnly
      ? null
      : trimmed.match(/^else\s+(if\s+)?(.+)$/i);
    if (elseIfMatch) {
      if (
        blockStack.length > 0 &&
        // In-bounds by the length check above.
        blockStack[blockStack.length - 1]!.indent === indent
      ) {
        // In-bounds by the length check above.
        const top = blockStack[blockStack.length - 1]!;
        if (top.block.type === 'parallel') {
          pushError(
            lineNumber,
            elseWithoutIfMessage({ keyword: 'else if', block: 'parallel' }),
            SEQUENCE_DIAGNOSTIC_CODES.ELSE_WITHOUT_IF
          );
          continue;
        }
        if (top.block.type === 'if') {
          if (top.inElse) {
            pushError(
              lineNumber,
              `'${trimmed}' comes after 'else' — 'else' must be the last branch`,
              SEQUENCE_DIAGNOSTIC_CODES.ELSE_IF_AFTER_ELSE
            );
          }
          // A trailing `collapsed` folds this branch only (#2960); quoting
          // the label is the escape, as on the block's own line.
          const branch: Writable<ElseIfBranch> = {
            // Capture group 2 guaranteed present after successful match.
            ...peeledBlock(elseIfMatch[2]!),
            children: [],
            lineNumber,
          };
          // `elseIfBranches` is optional on SequenceBlock — Writable<>'s
          // shallow strip doesn't unwrap optional readonly arrays, so seed
          // and access through a typed-mutable local alias.
          top.block.elseIfBranches ??= [];
          const branches = top.block.elseIfBranches as Writable<ElseIfBranch>[];
          branches.push(branch);
          top.activeElseIfBranch = branch;
          top.inElse = false;
        }
      } else {
        pushError(
          lineNumber,
          elseWithoutIfMessage({
            text: trimmed,
            keyword: elseIfMatch[1] ? 'else if' : 'else',
            block: elseOwner(),
          }),
          SEQUENCE_DIAGNOSTIC_CODES.ELSE_WITHOUT_IF
        );
      }
      continue;
    }

    // Parse 'else' keyword (only applies to 'if' blocks)
    if (trimmed.toLowerCase() === 'else' || elseFoldOnly) {
      if (
        blockStack.length > 0 &&
        // In-bounds by the length check above.
        blockStack[blockStack.length - 1]!.indent === indent
      ) {
        // In-bounds by the length check above.
        const top = blockStack[blockStack.length - 1]!;
        if (top.block.type === 'parallel') {
          pushError(
            lineNumber,
            elseWithoutIfMessage({ keyword: 'else', block: 'parallel' }),
            SEQUENCE_DIAGNOSTIC_CODES.ELSE_WITHOUT_IF
          );
          continue;
        }
        if (top.block.type === 'if') {
          top.inElse = true;
          delete top.activeElseIfBranch;
          top.block.elseLineNumber = lineNumber;
          if (elseFoldOnly) top.block.elseCollapsed = true;
        }
      } else {
        pushError(
          lineNumber,
          elseWithoutIfMessage({
            text: trimmed,
            block: elseOwner(),
          }),
          SEQUENCE_DIAGNOSTIC_CODES.ELSE_WITHOUT_IF
        );
      }
      continue;
    }

    // 'elif <label>' → suggest 'else if <label>'
    const elifMatch = trimmed.match(/^elif\b\s*(.*)$/i);
    if (elifMatch) {
      // Capture group 1 guaranteed present after successful match.
      const tailRaw = elifMatch[1]!.trim();
      const tail = tailRaw ? ' ' + tailRaw : '';
      pushError(
        lineNumber,
        `'elif' is not a keyword. Did you mean 'else if${tail}'?`
      );
      continue;
    }

    // ---- Note parsing (space-separated only) ----
    // Strategy:
    // 1. Try bare note: `note text` — position defaults, text is everything after `note`
    // 2. For positioned: `note left [of] X text` — needs participant lookup to split name vs text
    // 3. Multi-line: `note`, `note right`, `note right [of] X` (body indented below)
    {
      // A multi-line note's opening line may carry the collapse marker.
      let noteLine = trimmed;
      let noteCollapsed: boolean | undefined;
      const bodyRaw = lines[i + 1];
      if (
        /^note(\s|$)/i.test(trimmed) &&
        bodyRaw !== undefined &&
        bodyRaw.trim() !== '' &&
        measureIndent(bodyRaw) > indent
      ) {
        const peeled = peelNoteHeadMarker(trimmed);
        const head = peeled
          ? parseNoteLine(
              peeled.head,
              participantByKey,
              participantIds,
              getSortedParticipants(),
              lastMsgFrom
            )
          : null;
        if (
          peeled &&
          (head?.kind === 'multi-head' ||
            (head?.kind === 'pending' && head.text === ''))
        ) {
          noteLine = peeled.head;
          noteCollapsed = peeled.collapsed;
          if (peeled.removed !== undefined) {
            result.diagnostics.push(
              removedCollapsedWarning(peeled.removed, lineNumber)
            );
          }
        }
      } else if (/^note(\s|$)/i.test(trimmed)) {
        // A one-line note collapses too (#2981) — when the marker comes off
        // and leaves a note with text. `note right of A collapsed` peels to a
        // bare head, so it stays a note reading "collapsed".
        const peeled = peelNoteHeadMarker(trimmed);
        if (peeled) {
          const single = parseNoteLine(
            peeled.head,
            participantByKey,
            participantIds,
            getSortedParticipants(),
            lastMsgFrom
          );
          if (single?.kind === 'single' && single.text.trim() !== '') {
            noteLine = peeled.head;
            noteCollapsed = peeled.collapsed;
            if (peeled.removed !== undefined) {
              result.diagnostics.push(
                removedCollapsedWarning(peeled.removed, lineNumber)
              );
            }
          }
        }
      }
      const noteParsed = parseNoteLine(
        noteLine,
        participantByKey,
        participantIds,
        getSortedParticipants(),
        lastMsgFrom
      );
      if (noteParsed) {
        if (noteParsed.kind === 'single') {
          const note: SequenceNote = {
            kind: 'note',
            text: noteParsed.text,
            position: noteParsed.position,
            participantId: noteParsed.participantId,
            lineNumber,
            endLineNumber: lineNumber,
            ...(noteCollapsed !== undefined && { collapsed: noteCollapsed }),
          };
          bodyStarted = true;
          currentContainer().push(note);
          continue;
        }
        if (noteParsed.kind === 'multi-head') {
          // Collect indented body lines
          const noteLines: string[] = [];
          while (i + 1 < lines.length) {
            // In-bounds by the length check above.
            const nextRaw = lines[i + 1]!;
            const nextTrimmed = nextRaw.trim();
            if (!nextTrimmed) break;
            const nextIndent = measureIndent(nextRaw);
            if (nextIndent <= indent) break;
            noteLines.push(nextTrimmed);
            i++;
          }
          if (noteLines.length === 0) {
            result.diagnostics.push(noteNoTextWarning(lineNumber));
            continue;
          }
          const note: SequenceNote = {
            kind: 'note',
            text: noteLines.join('\n'),
            position: noteParsed.position,
            participantId: noteParsed.participantId,
            lineNumber,
            endLineNumber: i + 1, // i has advanced past the body lines (1-based)
            ...(noteCollapsed !== undefined && { collapsed: noteCollapsed }),
          };
          bodyStarted = true;
          currentContainer().push(note);
          continue;
        }
        if (noteParsed.kind === 'pending') {
          // Placed once the whole file is read (#2976): the note keeps its
          // spot in the timeline, and its participant is filled in below.
          const noteLines: string[] = [];
          while (i + 1 < lines.length) {
            // In-bounds by the length check above.
            const nextRaw = lines[i + 1]!;
            const nextTrimmed = nextRaw.trim();
            if (!nextTrimmed) break;
            if (measureIndent(nextRaw) <= indent) break;
            noteLines.push(nextTrimmed);
            i++;
          }
          const hasBody = noteLines.length > 0;
          // A head with no body and no text draws nothing, and says so.
          if (
            !hasBody &&
            noteParsed.text === '' &&
            noteParsed.target === null
          ) {
            result.diagnostics.push(noteNoTextWarning(lineNumber));
            continue;
          }
          const note: Writable<SequenceNote> = {
            kind: 'note',
            text: hasBody ? noteLines.join('\n') : noteParsed.text,
            position: noteParsed.position,
            participantId: '' as ParticipantId,
            lineNumber,
            endLineNumber: hasBody ? i + 1 : lineNumber,
            ...(hasBody &&
              noteCollapsed !== undefined && { collapsed: noteCollapsed }),
          };
          const container = currentContainer();
          pendingNotes.push({
            note,
            container,
            target: noteParsed.target,
            // A one-line `note right of X text` still holds its text.
            nameOnly: hasBody || noteParsed.text !== '',
          });
          bodyStarted = true;
          container.push(note);
          continue;
        }
      }
    }

    // Catch-all: nothing matched this line
    {
      const diag = unrecognizedLine(lineNumber, trimmed, {
        expected: `Expected a message ('A -> B' or 'A -label-> B'), participant ('Name', '"Two Words"' or 'Name is a actor'), note ('note right of A Text'), section ('== Name =='), or block ('if/loop/parallel <label>').`,
      });
      result.diagnostics.push(diag);
      result.error ??= formatDgmoError(diag);
    }
  }

  // A note read before its participant could be told is placed now that the
  // whole file is read (#2976): it used to be dropped without a word. One
  // with no message above it goes on the first participant; one naming a
  // participant that a later line brings in goes on that participant; one
  // naming a participant no other line uses gives it a column of its own.
  for (const { note, container, target, nameOnly } of pendingNotes) {
    let name: string | null = null;
    let participantId: ParticipantId | undefined;
    if (target === null) {
      participantId = result.participants[0]?.id;
    } else if (nameOnly) {
      name = target;
    } else {
      const resolved = resolveParticipantAndText(
        target,
        participantByKey,
        participantIds,
        getSortedParticipants()
      );
      if (resolved) {
        participantId = resolved.participantId;
        note.text = resolved.text;
      } else {
        // The name is the quoted run, or the first word; the rest is text.
        const quoted = /^(["'])(.+?)\1\s*(.*)$/.exec(target);
        const word = /^(\S+)\s*(.*)$/.exec(target);
        const split = quoted
          ? { name: quoted[2]!, text: quoted[3]! }
          : { name: word?.[1] ?? target, text: word?.[2] ?? '' };
        name = split.name;
        note.text = split.text;
      }
    }
    if (name !== null && note.text !== '') {
      // `note right of B: text` names B: the colon is not part of the name.
      const bare = name.replace(/:$/, '');
      const key = normalizeName(peelQuotedName(bare));
      const found = participantByKey.get(key);
      if (found) {
        participantId = found.id;
      } else {
        participantId = addParticipant(bare, note.lineNumber);
        pushWarning(
          note.lineNumber,
          `'${peelQuotedName(bare)}' is named only by this note, so it gets a column of its own. Check the name, or add the messages it takes part in.`
        );
      }
    }
    if (participantId === undefined || note.text === '') {
      // Nothing to hang it on, or nothing to say: not drawn, and said so.
      if (note.text === '')
        result.diagnostics.push(noteNoTextWarning(note.lineNumber));
      container.splice(container.indexOf(note), 1);
      continue;
    }
    note.participantId = participantId;
  }

  // Validate: if no explicit chart line, check for arrow-based inference
  if (!hasExplicitChart && result.messages.length === 0) {
    // Check if raw content has arrow patterns for inference
    const hasArrows = lines.some((line) => ARROW_PATTERN.test(line.trim()));
    if (!hasArrows) {
      return fail(1, 'No "sequence" header and no sequence content detected');
    }
  }

  // Nothing to draw: say so, or the preview is an empty pane with no reason
  // (diagrammo/diagrammo#1575). Participants alone still draw their columns,
  // and an earlier diagnostic already gives the reason.
  if (
    result.messages.length === 0 &&
    result.participants.length === 0 &&
    result.diagnostics.length === 0
  ) {
    pushWarning(
      1,
      "No participants or messages found. Add a message like 'Alice -> Bob'."
    );
  }

  // A block with no line inside it draws an empty frame, or nothing (#2956).
  const warnEmptyBlocks = (elements: readonly SequenceElement[]): void => {
    for (const el of elements) {
      if (!isSequenceBlock(el)) continue;
      const branches = el.elseIfBranches ?? [];
      if (
        el.children.length === 0 &&
        el.elseChildren.length === 0 &&
        branches.every((b) => b.children.length === 0)
      ) {
        const text = el.label ? `${el.type} ${el.label}` : el.type;
        pushWarning(
          el.lineNumber,
          `'${text}' has nothing inside — indent the messages it holds under it`,
          SEQUENCE_DIAGNOSTIC_CODES.EMPTY_BLOCK
        );
      }
      warnEmptyBlocks(el.children);
      warnEmptyBlocks(el.elseChildren);
      for (const b of branches) warnEmptyBlocks(b.children);
    }
  };
  warnEmptyBlocks(result.elements);

  // `position:` past either end is clamped by the renderer; say where (#2956).
  const participantCount = result.participants.length;
  for (const p of result.participants) {
    if (p.position === undefined) continue;
    const idx = p.position < 0 ? participantCount + p.position : p.position;
    if (idx >= 0 && idx < participantCount) continue;
    pushWarning(
      p.lineNumber,
      positionOutOfRangeMessage({
        name: p.label,
        position: p.position,
        count: participantCount,
        placed: idx < 0 ? 'first' : 'last',
      }),
      SEQUENCE_DIAGNOSTIC_CODES.POSITION_OUT_OF_RANGE
    );
  }

  // Warn about unused participants (only when the diagram has messages)
  if (result.messages.length > 0) {
    const usedIds = new Set<string>();
    for (const msg of result.messages) {
      // msg.from / msg.to / el.participantId are normalized participant keys
      // (set via addParticipant during parsing)
      // eslint-disable-next-line name-normalize/required-at-insertion
      usedIds.add(msg.from);
      // eslint-disable-next-line name-normalize/required-at-insertion
      usedIds.add(msg.to);
    }
    // Walk elements recursively to find note participant references
    const walkElements = (elements: readonly SequenceElement[]): void => {
      for (const el of elements) {
        if (isSequenceNote(el)) {
          // eslint-disable-next-line name-normalize/required-at-insertion
          usedIds.add(el.participantId);
        } else if (isSequenceBlock(el)) {
          walkElements(el.children);
          walkElements(el.elseChildren);
          if (el.elseIfBranches) {
            for (const branch of el.elseIfBranches) {
              walkElements(branch.children);
            }
          }
        }
      }
    };
    walkElements(result.elements);

    for (const p of result.participants) {
      if (!usedIds.has(p.id)) {
        pushWarning(
          p.lineNumber,
          `Participant "${p.label}" is declared but never used in any message or note`
        );
      }
    }
  }

  // Warn about empty groups
  for (const group of result.groups) {
    if (group.participantIds.length === 0) {
      pushWarning(
        group.lineNumber,
        `Empty group '${group.name}' — did you mean '== ${group.name} ==' for a section divider?`
      );
    }
  }

  // Assign palette colors to bare (colorless) tag values.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  // Validate tag group values on participants and messages
  if (result.tagGroups.length > 0) {
    const entities: Array<{
      metadata: Record<string, string>;
      lineNumber: number;
    }> = [];
    for (const p of result.participants) {
      if (p.metadata)
        entities.push({ metadata: p.metadata, lineNumber: p.lineNumber });
    }
    for (const m of result.messages) {
      if (m.metadata)
        entities.push({ metadata: m.metadata, lineNumber: m.lineNumber });
    }
    for (const g of result.groups) {
      if (g.metadata)
        entities.push({ metadata: g.metadata, lineNumber: g.lineNumber });
    }
    validateTagValues(entities, result.tagGroups, pushWarning, suggest);
    validateTagGroupNames(result.tagGroups, pushWarning, pushError);
  }

  // `active-tag <group>` must name a declared tag group — warn (never error)
  // when it doesn't, or the diagram silently renders in flat neutral colours
  // and reads as "tags aren't working" rather than "you spelled it wrong".
  // Deliberately OUTSIDE any `tagGroups.length` guard: naming a group when
  // none are declared is exactly the case worth reporting.
  const activeTagWarning = activeTagNoMatchMessage(
    result.options['active-tag'],
    // What was DECLARED. The renderer narrows this to groups with entries
    // (`sequence/renderer.ts`), and checking against that filtered list would
    // report a group the author can plainly see in their source.
    result.tagGroups
  );
  if (activeTagWarning) {
    pushWarning(
      activeTagOptionLine || 1,
      activeTagWarning,
      'W_ACTIVE_TAG_NO_MATCH'
    );
  }

  // Alias namespace rules (§2A.2) — decidable only once the whole
  // source has been read.
  result.diagnostics.push(...nameAliasMap.finish());

  // A view's names resolve against the whole diagram, so it is checked last.
  for (const view of result.views) {
    for (const w of resolveSequenceView(result, view.name).warnings)
      pushWarning(w.line, w.message, SEQUENCE_DIAGNOSTIC_CODES.VIEW_NAME);
  }

  if (result.emphasis) {
    for (const msg of highlightPathWarnings(
      resolveSequenceHighlight(result).paths
    )) {
      pushWarning(result.emphasis.lineNumber, msg);
    }
  }

  return result;
}
