// ============================================================
// Collapse Projection for Sequence Diagram Groups
// ============================================================
//
// Pure projection function that transforms a parsed sequence diagram
// by collapsing specified groups into single virtual participants.
// The parsed AST (ParsedSequenceDgmo) stays immutable.

import type {
  ParsedSequenceDgmo,
  ParticipantId,
  SequenceBlock,
  SequenceElement,
  SequenceGroup,
  SequenceMessage,
  SequenceNote,
  SequenceParticipant,
} from './parser';
import {
  isSequenceBlock,
  isSequenceNote,
  isSequenceSection,
} from './element-guards';

export interface CollapsedView {
  participants: readonly SequenceParticipant[];
  messages: readonly SequenceMessage[];
  elements: readonly SequenceElement[];
  groups: readonly SequenceGroup[];
  /** Maps member participant ID → its collapsed group's virtual ParticipantId. */
  collapsedGroupIds: Map<ParticipantId, ParticipantId>;
}

/**
 * Can this group collapse? Not with one member: the box would only swap that
 * participant's name for the group's, hiding nothing.
 */
export function isCollapsibleGroup(group: SequenceGroup): boolean {
  return group.participantIds.length > 1;
}

/**
 * The virtual ParticipantId a collapsed group stands as. Its name, unless
 * another group shares that name — two `[NEC]` groups collapsed together
 * would otherwise merge into one column. The label stays the name.
 */
export function collapsedGroupId(
  group: SequenceGroup,
  groups: readonly SequenceGroup[]
): ParticipantId {
  const shared = groups.some((g) => g !== group && g.name === group.name);
  return (
    shared ? `${group.name}@${group.lineNumber}` : group.name
  ) as ParticipantId;
}

/**
 * Project a parsed sequence diagram into a collapsed view.
 *
 * @param parsed - The immutable parsed sequence diagram
 * @param requestedGroups - Set of group lineNumbers to collapse; a group that
 *   cannot collapse (isCollapsibleGroup) is ignored
 * @returns A new CollapsedView with remapped participants, messages, elements, and groups
 */
export function applyCollapseProjection(
  parsed: ParsedSequenceDgmo,
  requestedGroups: Set<number>
): CollapsedView {
  const collapsedGroups = new Set(
    parsed.groups
      .filter((g) => requestedGroups.has(g.lineNumber) && isCollapsibleGroup(g))
      .map((g) => g.lineNumber)
  );
  if (collapsedGroups.size === 0) {
    return {
      participants: parsed.participants,
      messages: parsed.messages,
      elements: parsed.elements,
      groups: parsed.groups,
      collapsedGroupIds: new Map(),
    };
  }

  const byName = new Map(parsed.groups.map((g) => [g.name, g]));

  /**
   * Is some ancestor of this group collapsed? A group inside a collapsed one
   * is not drawn at all — its members were already absorbed into the ancestor's
   * virtual participant, so it has nothing left to frame.
   */
  const insideCollapsed = (group: SequenceGroup): boolean => {
    let parentName = group.parent;
    const seen = new Set<string>();
    while (parentName !== undefined && !seen.has(parentName)) {
      seen.add(parentName);
      const ancestor = byName.get(parentName);
      if (!ancestor) return false;
      if (collapsedGroups.has(ancestor.lineNumber)) return true;
      parentName = ancestor.parent;
    }
    return false;
  };

  // Build memberToGroup map: participantId → the group's virtual ParticipantId
  // (collapsedGroupId). Minted here; the rest of the pipeline treats them as
  // bona fide ParticipantIds.
  //
  // 🔴 Shallowest group first, and a member already claimed is never
  // re-claimed: when both a group and one nested inside it are collapsed, the
  // OUTER one wins. Collapsing a container has to take everything in it —
  // otherwise the inner group would mint a virtual participant that the outer
  // one has already swallowed, and the same lifeline would be drawn twice.
  const memberToGroup = new Map<ParticipantId, ParticipantId>();
  const virtualIds = new Set<string>();
  const groupById = new Map<ParticipantId, SequenceGroup>();
  const byDepth = [...parsed.groups].sort((a, b) => a.depth - b.depth);
  for (const group of byDepth) {
    if (!collapsedGroups.has(group.lineNumber)) continue;
    if (insideCollapsed(group)) continue;
    const id = collapsedGroupId(group, parsed.groups);
    virtualIds.add(id);
    groupById.set(id, group);
    for (const memberId of group.participantIds) {
      if (!memberToGroup.has(memberId)) {
        memberToGroup.set(memberId, id);
      }
    }
  }

  // Participants: remove members of collapsed groups, insert virtual participant per group
  // Skip non-member participants that collide with a collapsed group name
  const participants: SequenceParticipant[] = [];
  const insertedGroups = new Set<string>();

  for (const p of parsed.participants) {
    const groupId = memberToGroup.get(p.id);
    if (groupId) {
      // Replace first occurrence with virtual group participant
      if (!insertedGroups.has(groupId)) {
        insertedGroups.add(groupId);
        const group = groupById.get(groupId)!;
        // No position: the renderer orders the expanded diagram and folds
        // this box into its first member's slot (foldCollapsedParticipants).
        participants.push({
          id: groupId,
          label: group.name,
          type: 'default',
          lineNumber: group.lineNumber,
        });
      }
      // Skip member — it's absorbed into the group
    } else if (virtualIds.has(p.id)) {
      // Skip — participant name collides with a collapsed group name;
      // the virtual group participant takes precedence
    } else {
      participants.push(p);
    }
  }

  // Remap helper — collapse member IDs to their group's virtual participant ID.
  const remap = (id: ParticipantId): ParticipantId =>
    memberToGroup.get(id) ?? id;

  // Messages: remap from/to, preserving order
  const messages: SequenceMessage[] = parsed.messages.map((msg) => ({
    ...msg,
    from: remap(msg.from),
    to: remap(msg.to),
  }));

  // Elements: deep clone with remapping and internal return suppression
  const elements = remapElements(parsed.elements, memberToGroup);

  // Groups: remove collapsed groups (they're now virtual participants) and
  // everything nested inside one. A surviving OUTER group keeps its frame but
  // its member list is remapped, because a collapsed inner group's members no
  // longer exist as columns — the virtual participant standing in for them
  // does, and it has to sit inside the outer frame.
  const groups = parsed.groups
    .filter((g) => !collapsedGroups.has(g.lineNumber) && !insideCollapsed(g))
    .map((g) => {
      const remapped: ParticipantId[] = [];
      for (const id of g.participantIds) {
        const to = memberToGroup.get(id) ?? id;
        if (!remapped.includes(to)) remapped.push(to);
      }
      return { ...g, participantIds: remapped };
    });

  return {
    participants,
    messages,
    elements,
    groups,
    collapsedGroupIds: memberToGroup,
  };
}

/**
 * Deep clone and remap elements, suppressing internal returns within collapsed groups.
 */
function remapElements(
  elements: readonly SequenceElement[],
  memberToGroup: Map<ParticipantId, ParticipantId>
): SequenceElement[] {
  const remap = (id: ParticipantId): ParticipantId =>
    memberToGroup.get(id) ?? id;
  const result: SequenceElement[] = [];

  for (const el of elements) {
    if (isSequenceSection(el)) {
      // Sections have no participant references — pass through unchanged
      result.push(el);
    } else if (isSequenceNote(el)) {
      // Remap note participant
      result.push({
        ...el,
        participantId: remap(el.participantId),
      });
    } else if (isSequenceBlock(el)) {
      // Recurse into block children
      result.push({
        ...el,
        children: remapElements(el.children, memberToGroup),
        elseChildren: remapElements(el.elseChildren, memberToGroup),
        ...(el.elseIfBranches
          ? {
              elseIfBranches: el.elseIfBranches.map((branch) => ({
                ...branch,
                children: remapElements(branch.children, memberToGroup),
              })),
            }
          : {}),
      });
    } else {
      // Message element (narrowed by discriminator: kind === 'message')
      const msg = el;
      const from = remap(msg.from);
      const to = remap(msg.to);

      // Suppress internal return: both endpoints in same collapsed group
      // and this is a return message (unlabeled response)
      if (from === to && from !== msg.from && !msg.label) {
        continue; // internal return suppressed
      }

      result.push({ ...msg, from, to });
    }
  }

  return result;
}

/** Every note in an element tree, block branches included, in source order. */
function collectNotes(
  els: readonly SequenceElement[],
  out: SequenceNote[]
): SequenceNote[] {
  for (const el of els) {
    if (isSequenceNote(el)) out.push(el);
    else if (isSequenceBlock(el)) {
      collectNotes(el.children, out);
      for (const branch of el.elseIfBranches ?? [])
        collectNotes(branch.children, out);
      collectNotes(el.elseChildren, out);
    }
  }
  return out;
}

/**
 * The opening lines of the notes the source collapses: every note under
 * `collapse-notes`, and those carrying the `collapsed` marker (#2981). Any
 * note collapses, one-line notes included. The app seeds its runtime note set
 * from this; the static render collapses these when no runtime set is given.
 */
export function collapsedSequenceNoteLinesFromSource(
  parsed: ParsedSequenceDgmo
): Set<number> {
  const all = parsed.options['collapse-notes'] === 'on';
  return new Set(
    collectNotes(parsed.elements, [])
      .filter((n) => (all ? n.collapsed !== false : n.collapsed === true))
      .map((n) => n.lineNumber)
  );
}

/**
 * The note lines a static export collapses: source markers ∪ runtime lines
 * (mirrors org's `unionCollapsedOrgNodes`). A runtime line that is not a
 * note's opening line is ignored.
 */
export function unionCollapsedSequenceNotes(
  parsed: ParsedSequenceDgmo,
  runtime: Iterable<number> | undefined
): Set<number> {
  const out = collapsedSequenceNoteLinesFromSource(parsed);
  if (runtime === undefined) return out;
  const noteLines = new Set(
    collectNotes(parsed.elements, []).map((n) => n.lineNumber)
  );
  for (const line of runtime) if (noteLines.has(line)) out.add(line);
  return out;
}

/**
 * The section divider lines whose source carries the `collapsed` marker
 * (#1741). The static render folds these together with a share link's `cs`.
 */
export function collapsedSequenceSectionLinesFromSource(
  parsed: ParsedSequenceDgmo
): Set<number> {
  return new Set(
    parsed.sections.filter((s) => s.collapsed === true).map((s) => s.lineNumber)
  );
}

/**
 * One branch of an `if` block (#2960): the `if` arm, each `else if`, and the
 * `else`. A branch folds on its own; its key in the folded-block set (the
 * share link's `cb`) is the line of its label, and the `if` arm — which has no
 * label line of its own — is the NEGATIVE of the block's line, so a number is
 * never both a block and an arm.
 */
export interface SequenceBlockArm {
  readonly key: number;
  readonly kind: 'if' | 'elseif' | 'else';
  /** The branch as written: `if`, `else if items out of stock`, `else`. */
  readonly head: string;
  readonly children: readonly SequenceElement[];
  /** The line the branch opens on (the block's own for the `if` arm). */
  readonly openLine: number;
  /** Folded by source marker. The `if` arm has none: `collapsed` there folds the block. */
  readonly collapsed: boolean;
}

/** The foldable branches of an `if`; none for a `loop` or `parallel`. */
export function sequenceBlockArms(
  block: SequenceBlock
): readonly SequenceBlockArm[] {
  if (block.type !== 'if') return [];
  const arms: SequenceBlockArm[] = [
    {
      key: -block.lineNumber,
      kind: 'if',
      head: 'if',
      children: block.children,
      openLine: block.lineNumber,
      collapsed: false,
    },
  ];
  for (const b of block.elseIfBranches ?? []) {
    arms.push({
      key: b.lineNumber,
      kind: 'elseif',
      head: `else if ${b.label}`,
      children: b.children,
      openLine: b.lineNumber,
      collapsed: b.collapsed === true,
    });
  }
  if (block.elseLineNumber !== undefined) {
    arms.push({
      key: block.elseLineNumber,
      kind: 'else',
      head: 'else',
      children: block.elseChildren,
      openLine: block.elseLineNumber,
      collapsed: block.elseCollapsed === true,
    });
  }
  return arms;
}

/**
 * The folded `if`, `loop` and `parallel` blocks and `else` / `else if`
 * branches whose source carries the `collapsed` marker (#2959, #2960), by the
 * keys {@link SequenceBlockArm} describes. The static render folds these; the
 * app seeds its runtime block set from them.
 */
export function collapsedSequenceBlockLinesFromSource(
  parsed: ParsedSequenceDgmo
): Set<number> {
  const out = new Set<number>();
  const walk = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      if (!isSequenceBlock(el)) continue;
      if (el.collapsed === true) out.add(el.lineNumber);
      for (const arm of sequenceBlockArms(el)) {
        if (arm.collapsed) out.add(arm.key);
        walk(arm.children);
      }
      if (el.type !== 'if') walk(el.children);
    }
  };
  walk(parsed.elements);
  return out;
}

// ── Picking one branch of an `if` (#2961) ─────────────────

/**
 * A reader's pick in an `if`: show this branch, fold the others, drawn faded.
 * The pick has no source form (it is view state: the share link's `pb` and
 * `po`), so a named view (#2966) sets the same two sets.
 *
 * `picked` holds branch keys as {@link SequenceBlockArm} keys them, one per
 * block (the first in source order wins when a block has two). `opened`
 * holds the branches of a picked block the reader opened again from their
 * strip: the pick stays on the others.
 */
export interface BranchPickState {
  readonly picked: ReadonlySet<number>;
  readonly opened: ReadonlySet<number>;
}

/** The `if` blocks of an element tree, nested ones included, in source order. */
function ifBlocks(
  els: readonly SequenceElement[],
  out: SequenceBlock[] = []
): SequenceBlock[] {
  for (const el of els) {
    if (!isSequenceBlock(el)) continue;
    if (el.type === 'if' && sequenceBlockArms(el).length > 1) out.push(el);
    ifBlocks(el.children, out);
    for (const b of el.elseIfBranches ?? []) ifBlocks(b.children, out);
    ifBlocks(el.elseChildren, out);
  }
  return out;
}

/**
 * The branch of `block` the reader picked, if any: the first of its branches
 * (source order) whose key is in `picked`. A block with one branch has
 * nothing to pick between.
 */
export function pickedSequenceArm(
  block: SequenceBlock,
  picked: ReadonlySet<number>
): SequenceBlockArm | undefined {
  if (picked.size === 0) return undefined;
  const arms = sequenceBlockArms(block);
  return arms.length > 1 ? arms.find((a) => picked.has(a.key)) : undefined;
}

/**
 * The fold set a render draws under a pick: `folded` plus, for every picked
 * block, each branch but the picked one, less the ones the reader `opened`.
 * Branches that hold no message fold to nothing, so listing them is harmless.
 */
export function foldsWithPicks(
  parsed: ParsedSequenceDgmo,
  folded: ReadonlySet<number>,
  picked: ReadonlySet<number>,
  opened: ReadonlySet<number>
): Set<number> {
  const out = new Set(folded);
  if (picked.size === 0) return out;
  for (const block of ifBlocks(parsed.elements)) {
    const pick = pickedSequenceArm(block, picked);
    if (!pick) continue;
    for (const arm of sequenceBlockArms(block)) {
      if (arm.key !== pick.key && !opened.has(arm.key)) out.add(arm.key);
    }
  }
  return out;
}

/** The block a branch key belongs to, with its branches. */
function blockOfArmKey(
  parsed: ParsedSequenceDgmo,
  key: number
): { block: SequenceBlock; arms: readonly SequenceBlockArm[] } | undefined {
  for (const block of ifBlocks(parsed.elements)) {
    const arms = sequenceBlockArms(block);
    if (arms.some((a) => a.key === key)) return { block, arms };
  }
  return undefined;
}

/**
 * Pick the branch `key`: its block shows only it, every other branch folds.
 * A pick already on the block moves; branches the reader opened from strips
 * fold again. A key that is no branch of an `if` changes nothing.
 */
export function pickBranch(
  parsed: ParsedSequenceDgmo,
  state: BranchPickState,
  key: number
): BranchPickState {
  const at = blockOfArmKey(parsed, key);
  if (!at) return state;
  const own = new Set(at.arms.map((a) => a.key));
  return {
    picked: new Set([...state.picked].filter((k) => !own.has(k)).concat(key)),
    opened: new Set([...state.opened].filter((k) => !own.has(k))),
  };
}

/** Lift the pick from the block `key` belongs to: every branch opens again. */
export function unpickBranch(
  parsed: ParsedSequenceDgmo,
  state: BranchPickState,
  key: number
): BranchPickState {
  const at = blockOfArmKey(parsed, key);
  if (!at) return state;
  const own = new Set(at.arms.map((a) => a.key));
  return {
    picked: new Set([...state.picked].filter((k) => !own.has(k))),
    opened: new Set([...state.opened].filter((k) => !own.has(k))),
  };
}

/**
 * A click on the branch `key` of a picked block: a faded strip opens that
 * branch and keeps the pick on the others, an opened one folds back.
 * `null` when the pick does not own the fold: the block has no pick, or `key`
 * is the picked branch itself. The caller then folds it as it would without
 * one.
 */
export function setPickedBlockBranchOpen(
  parsed: ParsedSequenceDgmo,
  state: BranchPickState,
  keys: readonly number[],
  open: boolean
): BranchPickState | null {
  const first = keys[0];
  if (first === undefined) return null;
  const at = blockOfArmKey(parsed, first);
  if (!at) return null;
  const pick = pickedSequenceArm(at.block, state.picked);
  if (!pick || keys.some((k) => k === pick.key)) return null;
  const opened = new Set(state.opened);
  for (const k of keys) {
    if (open) opened.add(k);
    else opened.delete(k);
  }
  return { picked: state.picked, opened };
}

/** The pick with every key that is no branch of an `if` dropped. */
export function pruneBranchPicks(
  parsed: ParsedSequenceDgmo,
  state: BranchPickState
): BranchPickState {
  if (state.picked.size === 0 && state.opened.size === 0) return state;
  const keys = new Set(
    ifBlocks(parsed.elements).flatMap((b) =>
      sequenceBlockArms(b).map((a) => a.key)
    )
  );
  const keep = (set: ReadonlySet<number>): Set<number> =>
    new Set([...set].filter((k) => keys.has(k)));
  return { picked: keep(state.picked), opened: keep(state.opened) };
}
