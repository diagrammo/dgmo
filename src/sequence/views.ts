// ============================================================
// Named views (#2966)
// ============================================================
//
// A `view` block is a named bundle of reader actions — groups folded,
// sections and blocks folded, a branch picked, tag values hidden — written
// in the source so a share link or a fence can say "open on Overview". Each
// verb names a click the reader can already make, and each resolves to the
// same sets the click would change: `collapsedGroups`, `collapsedSections`,
// `collapsedBlocks`, `pickedBranches`, `hiddenTagValues`, `activeTagGroup`.
//
// A view starts from the diagram as written and applies its lines in order.
// It never inherits from another view and never hides a participant.
// A name that no longer exists is a warning, and the rest of the view still
// applies.

import type {
  ParsedSequenceDgmo,
  SequenceBlock,
  SequenceElement,
  SequenceView,
  SequenceViewAction,
} from './parser';
import { isSequenceBlock, isSequenceSection } from './element-guards';
import {
  collapsedSequenceBlockLinesFromSource,
  collapsedSequenceSectionLinesFromSource,
  isCollapsibleGroup,
  pickBranch,
  sequenceBlockArms,
} from './collapse';
import type { TagGroup } from '../utils/tag-groups';

/** The reader state a view sets: the render options a click would change. */
export interface SequenceViewState {
  collapsedGroups: Set<number>;
  collapsedSections: Set<number>;
  collapsedBlocks: Set<number>;
  pickedBranches: Set<number>;
  openedBranches: Set<number>;
  /** Keyed by lower-case tag group name, values lower-case (the `htv` shape). */
  hiddenTagValues: Map<string, Set<string>>;
  /** `undefined`: the source's own `active-tag`; `null`: none. */
  activeTagGroup: string | null | undefined;
}

export interface SequenceViewWarning {
  /** The view's own line for a block-level problem, else the action's. */
  line: number;
  message: string;
}

export interface ResolvedSequenceView {
  /** The view's name as written, or as asked for when none matched. */
  name: string;
  found: boolean;
  state: SequenceViewState;
  warnings: SequenceViewWarning[];
}

/** The verbs a `view` block takes; each names a click a reader can make. */
export const SEQUENCE_VIEW_VERBS = [
  'collapse',
  'expand',
  'fold',
  'pick',
  'hide',
  'only',
  'tag',
] as const;

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** A name as written: surrounding quotes are a delimiter, not text. */
const unquote = (s: string): string => {
  const t = s.trim();
  return t.length > 1 && /^(["']).*\1$/.test(t) ? t.slice(1, -1).trim() : t;
};

/** The view called `name`; the first when two share one. */
export function findSequenceView(
  parsed: ParsedSequenceDgmo,
  name: string
): SequenceView | undefined {
  const want = norm(name);
  return parsed.views.find((v) => norm(v.name) === want);
}

/**
 * The reader state of the diagram as written: its `collapsed` marks and
 * nothing else. What a view starts from, and what Show all draws.
 */
export function sequenceStateAsWritten(
  parsed: ParsedSequenceDgmo
): SequenceViewState {
  return {
    collapsedGroups: new Set(
      parsed.groups
        .filter((g) => g.collapsed === true && isCollapsibleGroup(g))
        .map((g) => g.lineNumber)
    ),
    collapsedSections: collapsedSequenceSectionLinesFromSource(parsed),
    collapsedBlocks: collapsedSequenceBlockLinesFromSource(parsed),
    pickedBranches: new Set(),
    openedBranches: new Set(),
    hiddenTagValues: new Map(),
    activeTagGroup: undefined,
  };
}

/** Every block of the tree, nested ones included, in source order. */
function allBlocks(
  els: readonly SequenceElement[],
  out: SequenceBlock[] = []
): SequenceBlock[] {
  for (const el of els) {
    if (!isSequenceBlock(el)) continue;
    out.push(el);
    allBlocks(el.children, out);
    for (const b of el.elseIfBranches ?? []) allBlocks(b.children, out);
    allBlocks(el.elseChildren, out);
  }
  return out;
}

/** A block's own line as written: `if score below 0.8`. */
function blockHead(block: SequenceBlock): string {
  return block.label ? `${block.type} ${block.label}` : block.type;
}

/** Split `a, b, c` into names; a name keeps its inner spaces. */
function splitNames(arg: string): string[] {
  return arg
    .split(',')
    .map(unquote)
    .filter((s) => s.length > 0);
}

/**
 * The items of a `fold` or `collapse` line. A name with a comma in it
 * (`fold if a, b`) reads as one name when something carries it whole;
 * otherwise the commas separate.
 */
function itemsOf(arg: string, exists: (name: string) => boolean): string[] {
  const whole = unquote(arg);
  if (whole.includes(',') && exists(whole)) return [whole];
  return splitNames(arg);
}

/** The `if` blocks that have more than one branch, with the head they carry. */
function pickBlocks(parsed: ParsedSequenceDgmo): SequenceBlock[] {
  return allBlocks(parsed.elements).filter(
    (b) => b.type === 'if' && sequenceBlockArms(b).length > 1
  );
}

interface TagValueMatch {
  group: TagGroup;
  value: string;
}

/** The tag group a view names — by its name or its alias. */
function findTagGroup(
  parsed: ParsedSequenceDgmo,
  name: string
): TagGroup | undefined {
  const want = norm(unquote(name));
  return parsed.tagGroups.find(
    (g) => norm(g.name) === want || (g.alias && norm(g.alias) === want)
  );
}

/**
 * Resolve the view called `name` against the diagram: the state it sets and
 * the warnings for every name that no longer exists. A view that does not
 * exist resolves to the diagram as written with `found: false`.
 */
export function resolveSequenceView(
  parsed: ParsedSequenceDgmo,
  name: string
): ResolvedSequenceView {
  const state = sequenceStateAsWritten(parsed);
  const view = findSequenceView(parsed, name);
  if (!view) return { name, found: false, state, warnings: [] };

  const warnings: SequenceViewWarning[] = [];
  const warn = (action: SequenceViewAction, what: string): void => {
    warnings.push({
      line: action.lineNumber,
      message: `view ${view.name}: ${what}`,
    });
  };
  const topSections = parsed.elements.filter(isSequenceSection);
  const blocks = allBlocks(parsed.elements);
  const ifBlocks = pickBlocks(parsed);

  const sectionsNamed = (n: string) =>
    topSections.filter((s) => norm(s.label) === norm(n));
  const blocksNamed = (n: string, among: readonly SequenceBlock[]) =>
    among.filter((b) => norm(blockHead(b)) === norm(n));
  const groupsNamed = (n: string) =>
    parsed.groups.filter((g) => norm(g.name) === norm(n));

  const hide = (group: TagGroup, values: readonly string[]): void => {
    const key = group.name.trim().toLowerCase();
    const set = state.hiddenTagValues.get(key) ?? new Set<string>();
    for (const v of values) set.add(v.trim().toLowerCase());
    if (set.size > 0) state.hiddenTagValues.set(key, set);
  };

  /** `group: v1, v2` — or `v1` alone, found in whichever group holds it. */
  const tagValues = (
    action: SequenceViewAction
  ): { group: TagGroup; found: TagValueMatch[]; asked: string[] } | null => {
    const colon = action.arg.indexOf(':');
    if (colon > 0) {
      const group = findTagGroup(parsed, action.arg.slice(0, colon));
      if (!group) {
        warn(
          action,
          `no tag group named ${unquote(action.arg.slice(0, colon))}`
        );
        return null;
      }
      const asked = splitNames(action.arg.slice(colon + 1));
      const found: TagValueMatch[] = [];
      for (const v of asked) {
        const entry = group.entries.find((e) => norm(e.value) === norm(v));
        if (entry) found.push({ group, value: entry.value });
        else warn(action, `no value named ${v} in tag group ${group.name}`);
      }
      return { group, found, asked };
    }
    const asked = splitNames(action.arg);
    const groups = new Set<TagGroup>();
    const found: TagValueMatch[] = [];
    for (const v of asked) {
      const hit = parsed.tagGroups.flatMap((g) =>
        g.entries
          .filter((e) => norm(e.value) === norm(v))
          .map((e) => ({ group: g, value: e.value }))
      );
      if (hit.length === 0) warn(action, `no tag value named ${v}`);
      for (const h of hit) {
        found.push(h);
        groups.add(h.group);
      }
    }
    const first = [...groups][0];
    return first ? { group: first, found, asked } : null;
  };

  for (const action of view.actions) {
    const arg = action.arg.trim();
    switch (action.verb) {
      case 'collapse':
      case 'expand': {
        for (const n of splitNames(arg)) {
          const hits = groupsNamed(n);
          if (hits.length === 0) {
            warn(action, `no group named ${n}`);
            continue;
          }
          for (const g of hits) {
            if (action.verb === 'collapse') {
              if (isCollapsibleGroup(g))
                state.collapsedGroups.add(g.lineNumber);
            } else state.collapsedGroups.delete(g.lineNumber);
          }
        }
        break;
      }
      case 'fold': {
        const items = itemsOf(
          arg,
          (n) =>
            sectionsNamed(n).length > 0 ||
            blocksNamed(n.replace(/:[^:]*$/, ''), blocks).length > 0
        );
        for (const item of items) {
          const sections = sectionsNamed(item);
          if (sections.length > 0) {
            for (const s of sections) state.collapsedSections.add(s.lineNumber);
            continue;
          }
          // `if score below 0.8: else` folds one branch, as its label does.
          const colon = item.lastIndexOf(':');
          const branch = colon > 0 ? item.slice(colon + 1).trim() : '';
          const head = colon > 0 && branch ? item.slice(0, colon) : item;
          const hits = blocksNamed(head, branch ? ifBlocks : blocks);
          if (hits.length === 0) {
            warn(action, `no section or block named ${item}`);
            continue;
          }
          if (hits.length > 1)
            warn(
              action,
              `${String(hits.length)} blocks are named ${head} — all of them fold`
            );
          for (const b of hits) {
            if (!branch) {
              state.collapsedBlocks.add(b.lineNumber);
              continue;
            }
            const arm = armNamed(b, branch);
            if (arm) state.collapsedBlocks.add(arm.key);
            else warn(action, `no branch named ${branch} in ${head}`);
          }
        }
        break;
      }
      case 'pick': {
        const colon = arg.lastIndexOf(':');
        const branch = colon > 0 ? arg.slice(colon + 1).trim() : '';
        if (!branch) {
          warn(action, `pick ${arg} needs a branch, as in pick if x: else`);
          break;
        }
        const head = arg.slice(0, colon).trim();
        const hits = blocksNamed(head, ifBlocks);
        if (hits.length === 0) {
          warn(action, `no if block named ${head}`);
          break;
        }
        if (hits.length > 1)
          warn(
            action,
            `${String(hits.length)} blocks are named ${head} — all of them pick`
          );
        for (const b of hits) {
          const arm = armNamed(b, branch);
          if (!arm) {
            warn(action, `no branch named ${branch} in ${head}`);
            continue;
          }
          const next = pickBranch(
            parsed,
            { picked: state.pickedBranches, opened: state.openedBranches },
            arm.key
          );
          state.pickedBranches = new Set(next.picked);
          state.openedBranches = new Set(next.opened);
        }
        break;
      }
      case 'hide': {
        const hit = tagValues(action);
        if (!hit) break;
        for (const g of new Set(hit.found.map((f) => f.group)))
          hide(
            g,
            hit.found.filter((f) => f.group === g).map((f) => f.value)
          );
        break;
      }
      case 'only': {
        const hit = tagValues(action);
        if (!hit || hit.found.length === 0) break;
        const keep = new Set(hit.found.map((f) => norm(f.value)));
        const key = hit.group.name.trim().toLowerCase();
        state.hiddenTagValues.delete(key);
        hide(
          hit.group,
          hit.group.entries
            .map((e) => e.value)
            .filter((v) => !keep.has(norm(v)))
        );
        break;
      }
      case 'tag': {
        const group = findTagGroup(parsed, arg);
        if (!group) warn(action, `no tag group named ${unquote(arg)}`);
        else state.activeTagGroup = group.name;
        break;
      }
    }
  }
  return { name: view.name, found: true, state, warnings };
}

/** The branch of an `if` a view names: `if`, `else`, or an `else if` label. */
function armNamed(block: SequenceBlock, branch: string) {
  const want = norm(branch).replace(/^else if /, '');
  return sequenceBlockArms(block).find((a) => {
    if (want === 'if') return a.kind === 'if';
    if (want === 'else') return a.kind === 'else';
    return (
      a.kind === 'elseif' && norm(a.head).replace(/^else if /, '') === want
    );
  });
}

function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function sameHidden(
  a: ReadonlyMap<string, ReadonlySet<string>>,
  b: ReadonlyMap<string, ReadonlySet<string>>
): boolean {
  const live = (m: ReadonlyMap<string, ReadonlySet<string>>) =>
    [...m].filter(([, v]) => v.size > 0);
  const la = live(a);
  const lb = live(b);
  if (la.length !== lb.length) return false;
  return la.every(([k, v]) => {
    const other = lb.find(([k2]) => k2.toLowerCase() === k.toLowerCase());
    const low = (x: ReadonlySet<string>) =>
      new Set([...x].map((q) => q.toLowerCase()));
    return other !== undefined && sameSet(low(v), low(other[1]));
  });
}

/** What a host holds right now; a part it leaves out is the view's own. */
export type SequenceViewHeld = Partial<{
  collapsedGroups: ReadonlySet<number>;
  collapsedSections: ReadonlySet<number>;
  collapsedBlocks: ReadonlySet<number>;
  pickedBranches: ReadonlySet<number>;
  openedBranches: ReadonlySet<number>;
  hiddenTagValues: ReadonlyMap<string, ReadonlySet<string>>;
  activeTagGroup: string | null;
}>;

/**
 * Has the reader left the view? True when any part the host holds differs from
 * what the view sets. A part the host does not hold is the view's, so it
 * cannot differ.
 */
export function sequenceViewChanged(
  resolved: ResolvedSequenceView,
  held: SequenceViewHeld
): boolean {
  const s = resolved.state;
  const diff = (a: ReadonlySet<number> | undefined, b: ReadonlySet<number>) =>
    a !== undefined && !sameSet(a, b);
  return (
    diff(held.collapsedGroups, s.collapsedGroups) ||
    diff(held.collapsedSections, s.collapsedSections) ||
    diff(held.collapsedBlocks, s.collapsedBlocks) ||
    diff(held.pickedBranches, s.pickedBranches) ||
    diff(held.openedBranches, s.openedBranches) ||
    (held.hiddenTagValues !== undefined &&
      !sameHidden(held.hiddenTagValues, s.hiddenTagValues)) ||
    (held.activeTagGroup !== undefined &&
      (held.activeTagGroup?.toLowerCase() ?? null) !==
        (s.activeTagGroup?.toLowerCase() ?? null) &&
      s.activeTagGroup !== undefined)
  );
}

// ── Editor completion ─────────────────────────────────────

/** What a view line offers at the caret: `from` is a column on the line. */
export interface SequenceViewCompletion {
  from: number;
  options: { label: string; detail?: string }[];
}

const VERB_DETAIL: Record<(typeof SEQUENCE_VIEW_VERBS)[number], string> = {
  collapse: 'fold participant groups',
  expand: 'open a group the source collapsed',
  fold: 'fold sections or blocks',
  pick: 'pick one branch of an if',
  hide: 'hide tag values',
  only: 'show only these tag values',
  tag: 'colour by a tag group',
};

/** Is the line below `above` (the lines before it, nearest last) in a `view` block? */
export function insideSequenceView(above: readonly string[]): boolean {
  for (let i = above.length - 1; i >= 0; i--) {
    const text = above[i]!;
    if (!text.trim()) return false;
    if (/^\s/.test(text)) continue;
    return /^view\s+\S/.test(text);
  }
  return false;
}

/**
 * The completions for a line inside a `view` block (#2966): the verbs at the
 * start, then the names the verb takes, each read from the diagram. `before`
 * is the line's text up to the caret. `null` outside a view line.
 */
export function sequenceViewCompletion(
  parsed: ParsedSequenceDgmo,
  above: readonly string[],
  before: string
): SequenceViewCompletion | null {
  if (!/^\s+/.test(before) || !insideSequenceView(above)) return null;
  const verbOnly = /^(\s+)(\w*)$/.exec(before);
  if (verbOnly) {
    return {
      from: verbOnly[1]!.length,
      options: SEQUENCE_VIEW_VERBS.map((v) => ({
        label: v,
        detail: VERB_DETAIL[v],
      })),
    };
  }
  const m = /^(\s+)(\w+)\s+(.*)$/.exec(before);
  if (!m) return null;
  const verb = m[2]!.toLowerCase();
  const argStart = before.length - m[3]!.length;
  const arg = m[3]!;
  const uniq = (xs: string[]) => [...new Set(xs)].map((label) => ({ label }));
  const lastSep = (s: string, delims: string) =>
    Math.max(...[...delims].map((c) => s.lastIndexOf(c)));
  const segFrom = (s: string, delims: string) => {
    const i = lastSep(s, delims);
    return (
      argStart +
      (i < 0 ? 0 : i + 1) +
      (s.slice(i + 1).length - s.slice(i + 1).trimStart().length)
    );
  };
  switch (verb) {
    case 'collapse':
    case 'expand':
      return {
        from: segFrom(arg, ','),
        options: uniq(parsed.groups.map((g) => g.name)),
      };
    case 'fold': {
      const colon = arg.lastIndexOf(':');
      if (colon >= 0) {
        const head = arg.slice(0, colon).trim();
        const block = pickBlocks(parsed).find(
          (b) => norm(blockHead(b)) === norm(head)
        );
        return {
          from: segFrom(arg, ':'),
          options: block ? branchNames(block) : [],
        };
      }
      return {
        from: segFrom(arg, ','),
        options: uniq([
          ...parsed.elements.filter(isSequenceSection).map((s) => s.label),
          ...allBlocks(parsed.elements).map(blockHead),
        ]),
      };
    }
    case 'pick': {
      const colon = arg.lastIndexOf(':');
      if (colon >= 0) {
        const head = arg.slice(0, colon).trim();
        const block = pickBlocks(parsed).find(
          (b) => norm(blockHead(b)) === norm(head)
        );
        return {
          from: segFrom(arg, ':'),
          options: block ? branchNames(block) : [],
        };
      }
      return {
        from: segFrom(arg, ''),
        options: uniq(pickBlocks(parsed).map(blockHead)),
      };
    }
    case 'hide':
    case 'only': {
      const colon = arg.indexOf(':');
      if (colon < 0)
        return {
          from: segFrom(arg, ''),
          options: parsed.tagGroups.map((g) => ({ label: g.name + ':' })),
        };
      const group = findTagGroup(parsed, arg.slice(0, colon));
      return {
        from: segFrom(arg, ':,'),
        options: group ? group.entries.map((e) => ({ label: e.value })) : [],
      };
    }
    case 'tag':
      return {
        from: segFrom(arg, ''),
        options: parsed.tagGroups.map((g) => ({ label: g.name })),
      };
    default:
      return null;
  }
}

function branchNames(block: SequenceBlock): { label: string }[] {
  return sequenceBlockArms(block).map((a) => ({
    label: a.kind === 'elseif' ? a.head.replace(/^else if /, '') : a.kind,
  }));
}
