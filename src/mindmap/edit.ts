// ============================================================
// Mindmap source edits — the text side of editing on the canvas (#2575)
// ============================================================
//
// Pure `text → text` operations a host runs when someone edits a mindmap in
// its preview: add a child, a sibling (below or above) or a parent, delete
// (with or without the children), rename, describe, move, recolour, tag,
// copy and paste branches, and rename a tag value. Each names its node by the 1-based source line the
// parser gives it (`MindmapNode.lineNumber`), so a host can go straight from a
// clicked `data-line-number` to an edit.
//
// Every operation re-parses its result and checks the edit landed as meant
// (the node is where it should be, with the label, colour or tag it should
// have). When it would not — a label ending in a colour word, a node past
// `MAX_MINDMAP_NODES` — it refuses with a reason and leaves the text alone, so
// a host never writes a file that parses to something else.
//
// Layout is written in one place only: a branch of the root dropped on a
// side gets `side: left|right` (#2628), and so does any branch the drop would
// otherwise move. Everything else the two-sided layout places. The forms
// written are the ones the language already has — child lines, a trailing
// colour word (§1.5), `key: value` tag metadata (§1.4), the `tag` block.

import { RECOGNIZED_COLOR_NAMES } from '../colors';
import { tryStripDescriptionKeyword } from '../utils/description-helpers';
import { measureIndent } from '../utils/parsing';
import { tagAttrKey } from '../utils/tag-groups';
import { placeMindmapBranches } from './layout';
import { MAX_MINDMAP_DEPTH, MAX_MINDMAP_NODES } from './limits';
import { parseMindmap } from './parser';
import { isTitleRoot } from './title-root';
import type { MindmapNode, ParsedMindmap } from './types';

/** What an edit returns: the new text and the line of the node to select. */
export type MindmapEditResult =
  | {
      readonly ok: true;
      readonly text: string;
      /** The node to select afterwards, by its line in the NEW text. */
      readonly line: number | null;
    }
  | { readonly ok: false; readonly reason: string };

/** Where a moved node goes: under `parentLine`, at sibling position `index`. */
export interface MindmapMoveTarget {
  /** The new parent's line; `null` makes it a root of a title-less mindmap. */
  readonly parentLine: number | null;
  /** Position among the new parent's children, the moved node excluded. */
  readonly index: number;
}

const COLOR_NAMES = new Set<string>(RECOGNIZED_COLOR_NAMES);
const BARE_COLLAPSED = /(?:\s*,)?[ \t]+collapsed\s*$/;
const TAB_WIDTH = 4; // measureIndent's width for a tab
const UNREADABLE_LABEL =
  'The new label would not read back as written; capitalize a trailing colour word or drop a `key:`.';

const fail = (
  reason: string
): { readonly ok: false; readonly reason: string } => ({ ok: false, reason });
const done = (text: string, line: number | null): MindmapEditResult => ({
  ok: true,
  text,
  line,
});

// ------------------------------------------------------------------ tree

interface Located {
  readonly node: MindmapNode;
  readonly parent: MindmapNode | null;
  /** Siblings, the node included — the parent's children, or the roots. */
  readonly siblings: readonly MindmapNode[];
  /** 1 for a root (titled or not). */
  readonly depth: number;
}

function locate(parsed: ParsedMindmap, line: number): Located | null {
  const walk = (
    nodes: readonly MindmapNode[],
    parent: MindmapNode | null,
    depth: number
  ): Located | null => {
    for (const node of nodes) {
      if (node.lineNumber === line) {
        return { node, parent, siblings: nodes, depth };
      }
      const hit = walk(node.children, node, depth + 1);
      if (hit) return hit;
    }
    return null;
  };
  return walk(parsed.roots, null, 1);
}

function countNodes(nodes: readonly MindmapNode[]): number {
  return nodes.reduce((n, c) => n + 1 + countNodes(c.children), 0);
}

/** Levels in a subtree: 1 for a leaf. */
function height(node: MindmapNode): number {
  return 1 + Math.max(0, ...node.children.map(height));
}

function contains(root: MindmapNode, line: number): boolean {
  return (
    root.lineNumber === line || root.children.some((c) => contains(c, line))
  );
}

function hasTitle(parsed: ParsedMindmap): boolean {
  const first = parsed.roots[0];
  return first !== undefined && isTitleRoot(first);
}

// ------------------------------------------------------------------ lines

const isBlank = (s: string): boolean => s.trim() === '';
const isComment = (s: string): boolean => s.trimStart().startsWith('//');
const skippable = (s: string): boolean => isBlank(s) || isComment(s);

interface IndentStyle {
  readonly tabs: boolean;
  readonly unit: number;
}

/** How this file indents its nodes: tabs or spaces, and the step width. */
function indentStyle(
  lines: readonly string[],
  parsed: ParsedMindmap
): IndentStyle {
  let tabs = false;
  let unit = Infinity;
  const visit = (node: MindmapNode, parentIndent: number | null): void => {
    const raw = lines[node.lineNumber - 1] ?? '';
    // A title root sits at 0 for its children's sake: branches written at 4
    // under it say the step is 4.
    const own = isTitleRoot(node) ? 0 : measureIndent(raw);
    if (!isTitleRoot(node) && /^\s*\t/.test(raw)) tabs = true;
    if (parentIndent !== null && own > parentIndent) {
      unit = Math.min(unit, own - parentIndent);
    }
    for (const c of node.children) visit(c, own);
  };
  for (const r of parsed.roots) visit(r, null);
  if (!Number.isFinite(unit)) unit = tabs ? TAB_WIDTH : 2;
  return { tabs, unit };
}

function whitespace(width: number, style: IndentStyle): string {
  if (!style.tabs) return ' '.repeat(width);
  return (
    '\t'.repeat(Math.floor(width / TAB_WIDTH)) + ' '.repeat(width % TAB_WIDTH)
  );
}

function withIndent(line: string, width: number, style: IndentStyle): string {
  if (isBlank(line)) return '';
  return whitespace(Math.max(0, width), style) + line.trimStart();
}

/**
 * The 0-based index of a subtree's last line: its deepest-last descendant plus
 * the indented lines that belong to it (`description:` lines). Blank and
 * comment lines inside the subtree are kept; trailing ones are not.
 */
function subtreeEnd(lines: readonly string[], node: MindmapNode): number {
  let last = node;
  while (last.children.length > 0) {
    last = last.children[last.children.length - 1]!;
  }
  if (isTitleRoot(last)) {
    // A title root with no children: everything after the title line is
    // options and tag blocks, so the end of the file is where a child goes.
    let end = lines.length - 1;
    while (end > 0 && isBlank(lines[end]!)) end--;
    return end;
  }
  const start = last.lineNumber - 1;
  const lastIndent = measureIndent(lines[start] ?? '');
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    const s = lines[i]!;
    if (skippable(s)) continue;
    if (measureIndent(s) > lastIndent) end = i;
    else break;
  }
  return end;
}

/** The indent a new child of `node` takes. */
function childIndent(
  lines: readonly string[],
  parsed: ParsedMindmap,
  node: MindmapNode,
  style: IndentStyle
): number {
  const first = node.children[0];
  if (first) return measureIndent(lines[first.lineNumber - 1] ?? '');
  // An empty titled map: an indented first branch after a `tag` block would
  // read as one more tag entry, so it goes at 0 — still the title's child.
  if (isTitleRoot(node)) return parsed.tagGroups.length > 0 ? 0 : style.unit;
  return measureIndent(lines[node.lineNumber - 1] ?? '') + style.unit;
}

// ------------------------------------------------------------------ labels

function checkLabel(label: string): string | null {
  if (label.trim() === '') return 'A node needs a label.';
  if (/[\r\n]/.test(label)) return 'A label is one line.';
  return null;
}

/**
 * Split a node line into its parts around the parsed label:
 * `indent · label · colour? · metadata? · bare collapsed?`.
 */
interface NodeLine {
  readonly indent: string;
  readonly label: string;
  readonly color: string | null;
  /** Metadata text after the label and colour, trimmed (`p: High, …`). */
  readonly meta: string;
  readonly bareCollapsed: boolean;
}

function splitNodeLine(raw: string, label: string): NodeLine | null {
  const indent = raw.slice(0, raw.length - raw.trimStart().length);
  let body = raw.trimStart();
  if (!body.startsWith(label)) return null;
  let bareCollapsed = false;
  if (body.trim() !== label && BARE_COLLAPSED.test(body)) {
    bareCollapsed = true;
    body = body.replace(BARE_COLLAPSED, '');
  }
  let rest = body.slice(label.length);
  let color: string | null = null;
  const c = /^\s+([a-z]+)(?=\s|,|$)/.exec(rest);
  if (c && COLOR_NAMES.has(c[1]!)) {
    color = c[1]!;
    rest = rest.slice(c[0].length);
  }
  return { indent, label, color, meta: rest.trim(), bareCollapsed };
}

function joinNodeLine(p: NodeLine): string {
  let out = p.indent + p.label;
  if (p.color) out += ' ' + p.color;
  if (p.meta) out += ' ' + p.meta;
  if (p.bareCollapsed) out += p.meta ? ', collapsed' : ' collapsed';
  return out;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Set, replace or (value null) remove `key: value` in a metadata string. */
function setMeta(
  meta: string,
  keys: readonly string[],
  key: string,
  value: string | null
): string {
  const keyRe = keys.map(escapeRe).join('|');
  const pair = new RegExp(`(^|,\\s*)(?:${keyRe})\\s*:\\s*[^,]*`, 'i');
  const m = pair.exec(meta);
  if (m) {
    if (value === null) {
      const before = meta.slice(0, m.index);
      const after = meta.slice(m.index + m[0].length).replace(/^\s*,\s*/, '');
      return [before.replace(/\s*,\s*$/, ''), after]
        .filter((s) => s.trim())
        .join(', ');
    }
    return (
      meta.slice(0, m.index) +
      `${m[1]}${key}: ${value}` +
      meta.slice(m.index + m[0].length)
    );
  }
  if (value === null) return meta;
  return meta ? `${meta}, ${key}: ${value}` : `${key}: ${value}`;
}

// ------------------------------------------------------------------ parse + verify

function parse(text: string): ParsedMindmap {
  return parseMindmap(text);
}

function verifyNode(
  text: string,
  line: number,
  check: (node: MindmapNode, parsed: ParsedMindmap) => boolean,
  reason: string
): MindmapEditResult {
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at || !check(at.node, parsed)) return fail(reason);
  return done(text, line);
}

function limitReason(
  parsed: ParsedMindmap,
  adding: number,
  depth: number
): string | null {
  if (countNodes(parsed.roots) + adding > MAX_MINDMAP_NODES) {
    return `A mindmap draws at most ${MAX_MINDMAP_NODES} nodes.`;
  }
  if (depth > MAX_MINDMAP_DEPTH) {
    return `A mindmap nests at most ${MAX_MINDMAP_DEPTH} levels.`;
  }
  return null;
}

function insertLines(
  lines: readonly string[],
  at: number,
  add: readonly string[]
): string {
  return [...lines.slice(0, at), ...add, ...lines.slice(at)].join('\n');
}

// ------------------------------------------------------------------ operations

/** Add `label` as the last child of the node on `line`. */
export function insertMindmapChild(
  text: string,
  line: number,
  label: string
): MindmapEditResult {
  const bad = checkLabel(label);
  if (bad) return fail(bad);
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  const limit = limitReason(parsed, 1, at.depth + 1);
  if (limit) return fail(limit);
  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);
  const indent = childIndent(lines, parsed, at.node, style);
  const pos = subtreeEnd(lines, at.node) + 1;
  const next = insertLines(lines, pos, [
    whitespace(indent, style) + label.trim(),
  ]);
  return verifyNode(
    next,
    pos + 1,
    (n) => n.label === label.trim() && n.parentId === at.node.id,
    UNREADABLE_LABEL
  );
}

/**
 * Add `label` as the next sibling of the node on `line`. On a title root it
 * adds a top-level branch, as Enter there does.
 */
export function insertMindmapSibling(
  text: string,
  line: number,
  label: string
): MindmapEditResult {
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  if (isTitleRoot(at.node)) return insertMindmapChild(text, line, label);
  const bad = checkLabel(label);
  if (bad) return fail(bad);
  const limit = limitReason(parsed, 1, at.depth);
  if (limit) return fail(limit);
  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);
  const indent = measureIndent(lines[line - 1] ?? '');
  const pos = subtreeEnd(lines, at.node) + 1;
  const next = insertLines(lines, pos, [
    whitespace(indent, style) + label.trim(),
  ]);
  const parentId = at.node.parentId;
  return verifyNode(
    next,
    pos + 1,
    (n) => n.label === label.trim() && n.parentId === parentId,
    UNREADABLE_LABEL
  );
}

/**
 * Delete the node on `line` and its whole subtree. The returned line is the
 * node to select next: the previous sibling, else the parent, else the next
 * root.
 */
export function deleteMindmapNode(
  text: string,
  line: number
): MindmapEditResult {
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  if (isTitleRoot(at.node))
    return fail('The title is the root; rename it instead.');
  const lines = text.split('\n');
  const start = line - 1;
  const end = subtreeEnd(lines, at.node);
  const next = [...lines.slice(0, start), ...lines.slice(end + 1)].join('\n');
  const i = at.siblings.indexOf(at.node);
  const removed = end - start + 1;
  let select: number | null = null;
  const prev = at.siblings[i - 1];
  const after = at.siblings[i + 1];
  if (prev) select = prev.lineNumber;
  else if (at.parent) select = at.parent.lineNumber;
  else if (after) select = after.lineNumber - removed;
  return done(next, select);
}

/**
 * Add `label` as the previous sibling of the node on `line` (⇧Enter). On a
 * title root it adds the first branch.
 */
export function insertMindmapSiblingAbove(
  text: string,
  line: number,
  label: string
): MindmapEditResult {
  const bad = checkLabel(label);
  if (bad) return fail(bad);
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);
  let parentId: string | null;
  let pos: number;
  let indent: number;
  let depth: number;
  if (isTitleRoot(at.node)) {
    const first = at.node.children[0];
    if (!first) return insertMindmapChild(text, line, label);
    parentId = at.node.id;
    pos = first.lineNumber - 1;
    indent = measureIndent(lines[pos] ?? '');
    depth = at.depth + 1;
  } else {
    parentId = at.node.parentId;
    pos = line - 1;
    indent = measureIndent(lines[pos] ?? '');
    depth = at.depth;
  }
  const limit = limitReason(parsed, 1, depth);
  if (limit) return fail(limit);
  const next = insertLines(lines, pos, [
    whitespace(indent, style) + label.trim(),
  ]);
  return verifyNode(
    next,
    pos + 1,
    (n) => n.label === label.trim() && n.parentId === parentId,
    UNREADABLE_LABEL
  );
}

/**
 * Put a new node `label` between the node on `line` and its parent (⌘Enter):
 * the node, with its subtree, becomes the new node's only child. A branch of
 * the root hands its `side:` to the new branch, which now stands in its place.
 */
export function insertMindmapParent(
  text: string,
  line: number,
  label: string
): MindmapEditResult {
  const bad = checkLabel(label);
  if (bad) return fail(bad);
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  if (isTitleRoot(at.node))
    return fail('The title is the root; it has no parent.');
  const limit = limitReason(parsed, 1, at.depth + height(at.node));
  if (limit) return fail(limit);
  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);
  const start = line - 1;
  const end = subtreeEnd(lines, at.node);
  const indent = measureIndent(lines[start] ?? '');
  const side = at.node.side ?? null;
  const block = lines
    .slice(start, end + 1)
    .map((l) => withIndent(l, measureIndent(l) + style.unit, style));
  if (side) {
    const parts = splitNodeLine(block[0]!, at.node.label);
    if (!parts) return fail('The label could not be found on its line.');
    block[0] = joinNodeLine({
      ...parts,
      meta: setMeta(parts.meta, ['side'], 'side', null),
    });
  }
  const head = joinNodeLine({
    indent: whitespace(indent, style),
    label: label.trim(),
    color: null,
    meta: side ? `side: ${side}` : '',
    bareCollapsed: false,
  });
  const next = [
    ...lines.slice(0, start),
    head,
    ...block,
    ...lines.slice(end + 1),
  ].join('\n');
  const parentId = at.node.parentId;
  return verifyNode(
    next,
    line,
    (n) =>
      n.label === label.trim() &&
      n.parentId === parentId &&
      (n.side ?? null) === side &&
      n.children.length === 1 &&
      n.children[0]!.label === at.node.label &&
      n.children[0]!.lineNumber === line + 1,
    UNREADABLE_LABEL
  );
}

/**
 * Delete the node on `line` but keep its children (⇧Delete): they take its
 * place, in order, one level up. Each keeps the tag values it showed, and
 * lifted branches of the root take the removed branch's `side:`. Selects as
 * `deleteMindmapNode` does: the previous sibling, else the parent, else the
 * first lifted child or the next root.
 */
export function deleteMindmapNodeKeepChildren(
  text: string,
  line: number
): MindmapEditResult {
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  if (isTitleRoot(at.node))
    return fail('The title is the root; rename it instead.');
  const kids = at.node.children;
  if (kids.length === 0) return deleteMindmapNode(text, line);
  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);
  const start = line - 1;
  const first = kids[0]!.lineNumber - 1;
  const end = subtreeEnd(lines, at.node);
  const delta =
    measureIndent(lines[start] ?? '') - measureIndent(lines[first] ?? '');
  const lifted = lines
    .slice(first, end + 1)
    .map((l) => withIndent(l, measureIndent(l) + delta, style));
  const shift = first - start;
  const kidLines = kids.map((k) => k.lineNumber - shift);
  let next = [
    ...lines.slice(0, start),
    ...lifted,
    ...lines.slice(end + 1),
  ].join('\n');

  // Children keep what they showed: tag values cascaded from the removed
  // node, and its side when they become branches of the root.
  const side = at.node.side ?? null;
  for (let i = 0; i < kids.length; i++) {
    const was = kids[i]!;
    for (const g of parsed.tagGroups) {
      const field = g.name.toLowerCase();
      const want = was.metadata[field];
      if (want === undefined) continue;
      const now = locate(parse(next), kidLines[i]!);
      if (!now) return fail('The children would not read back as written.');
      if (now.node.metadata[field] === want) continue;
      const r = setMindmapNodeTag(next, kidLines[i]!, g.name, want);
      if (!r.ok) return r;
      next = r.text;
    }
    if (side && at.depth === 2) {
      const r = setMindmapNodeSide(next, kidLines[i]!, side);
      if (!r.ok) return r;
      next = r.text;
    }
  }

  const check = parse(next);
  const parentId = at.node.parentId;
  const parentAfter = at.parent ? locate(check, at.parent.lineNumber) : null;
  const ok = kids.every((k, i) => {
    const n = locate(check, kidLines[i]!);
    return (
      n !== null &&
      n.node.label === k.label &&
      (parentAfter
        ? n.node.parentId === parentAfter.node.id
        : parentId === null && n.node.parentId === null)
    );
  });
  if (!ok) return fail('The children would not read back as written.');
  const i = at.siblings.indexOf(at.node);
  const prev = at.siblings[i - 1];
  let select: number | null;
  if (prev) select = prev.lineNumber;
  else if (at.parent) select = at.parent.lineNumber;
  else select = kidLines[0]!;
  return done(next, select);
}

/** Rename the node on `line`. On a title root it rewrites the title. */
export function renameMindmapNode(
  text: string,
  line: number,
  label: string
): MindmapEditResult {
  const bad = checkLabel(label);
  if (bad) return fail(bad);
  const clean = label.trim();
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  const lines = text.split('\n');
  const raw = lines[line - 1] ?? '';
  if (isTitleRoot(at.node)) {
    const m = /^(\s*mindmap)(\s+.*)?$/i.exec(raw);
    if (!m) return fail('The title line is not a `mindmap` line.');
    lines[line - 1] = `${m[1]} ${clean}`;
  } else {
    const parts = splitNodeLine(raw, at.node.label);
    if (!parts) return fail('The label could not be found on its line.');
    lines[line - 1] = joinNodeLine({ ...parts, label: clean });
  }
  return verifyNode(
    lines.join('\n'),
    line,
    (n) => n.label === clean,
    UNREADABLE_LABEL
  );
}

/**
 * Move the node on `line`, with its subtree, under `target.parentLine` at
 * sibling position `target.index`. Re-indents every line it carries. Reorder
 * is a move to the same parent; lift and sink are moves to the grandparent
 * and to the previous sibling.
 */
export function moveMindmapNode(
  text: string,
  line: number,
  target: MindmapMoveTarget
): MindmapEditResult {
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  if (isTitleRoot(at.node)) return fail('The title root cannot move.');
  if (target.parentLine !== null && contains(at.node, target.parentLine)) {
    return fail('A node cannot move into its own subtree.');
  }
  if (target.parentLine === null && hasTitle(parsed)) {
    return fail('A titled mindmap has one root; move under the title instead.');
  }
  let newDepth = 1;
  if (target.parentLine !== null) {
    const p = locate(parsed, target.parentLine);
    if (!p) return fail(`No node on line ${target.parentLine}.`);
    newDepth = p.depth + 1;
  }
  const limit = limitReason(parsed, 0, newDepth + height(at.node) - 1);
  if (limit) return fail(limit);

  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);
  const start = line - 1;
  const end = subtreeEnd(lines, at.node);
  const block = lines.slice(start, end + 1);
  const oldIndent = measureIndent(block[0]!);
  const rest = [...lines.slice(0, start), ...lines.slice(end + 1)];
  const shift = (l: number): number => (l - 1 > end ? l - block.length : l);

  // Re-read the text without the block, so positions and indents are the
  // ones the moved node will land among.
  const afterCut = parse(rest.join('\n'));
  let siblings: readonly MindmapNode[];
  let newIndent: number;
  let parentNode: MindmapNode | null = null;
  if (target.parentLine === null) {
    siblings = afterCut.roots;
    newIndent = 0;
  } else {
    const p = locate(afterCut, shift(target.parentLine));
    if (!p) return fail(`No node on line ${target.parentLine}.`);
    parentNode = p.node;
    siblings = p.node.children;
    newIndent = childIndent(rest, afterCut, p.node, style);
  }
  const index = Math.max(0, Math.min(target.index, siblings.length));
  let pos: number;
  const before = siblings[index];
  if (before) pos = before.lineNumber - 1;
  else if (parentNode) pos = subtreeEnd(rest, parentNode) + 1;
  else {
    const last = siblings[siblings.length - 1];
    pos = last ? subtreeEnd(rest, last) + 1 : rest.length;
  }
  const delta = newIndent - oldIndent;
  const moved = block.map((l) =>
    withIndent(l, measureIndent(l) + delta, style)
  );
  const next = insertLines(rest, pos, moved);
  const parentLine =
    target.parentLine === null ? null : shift(target.parentLine);
  return verifyNode(
    next,
    pos + 1,
    (n, p2) => {
      if (n.label !== at.node.label) return false;
      if (parentLine === null) return n.parentId === null;
      const parentAfter =
        parentLine > pos ? parentLine + block.length : parentLine;
      const pl = locate(p2, parentAfter);
      return pl !== null && n.parentId === pl.node.id;
    },
    'The move would not read back as written.'
  );
}

/** A group edit: as `MindmapEditResult`, with every node it placed. */
export type MindmapGroupEditResult =
  | {
      readonly ok: true;
      readonly text: string;
      /** The first moved node, by its line in the NEW text. */
      readonly line: number | null;
      /** Every moved node, in source order, by its line in the NEW text. */
      readonly lines: readonly number[];
    }
  | { readonly ok: false; readonly reason: string };

/**
 * The nodes on `lines` that are not under another of them, in source order:
 * what a group acts on (#2635). A selection holding a node and its
 * descendant acts on the node. Lines that name no node are dropped.
 */
export function mindmapGroupTops(
  text: string,
  lines: readonly number[]
): number[] {
  const parsed = parse(text);
  const want = new Set(lines);
  const out: number[] = [];
  const walk = (nodes: readonly MindmapNode[]): void => {
    for (const n of nodes) {
      if (want.has(n.lineNumber)) out.push(n.lineNumber);
      else walk(n.children);
    }
  };
  walk(parsed.roots);
  return out.sort((a, b) => a - b);
}

/**
 * Move the nodes on `lines`, each with its subtree, under `target.parentLine`
 * at sibling position `target.index`, kept in source order (#2635). A node
 * under another moved node goes with it, not on its own. `target.index`
 * counts the new parent's children without any moved node, as
 * `MindmapMoveTarget` documents. Refuses as `moveMindmapNode` does.
 */
export function moveMindmapNodes(
  text: string,
  lines: readonly number[],
  target: MindmapMoveTarget
): MindmapGroupEditResult {
  const parsed = parse(text);
  for (const l of lines)
    if (!locate(parsed, l)) return fail(`No node on line ${l}.`);
  const tops = mindmapGroupTops(text, lines);
  if (tops.length === 0) return fail('Nothing to move.');
  const nodes = tops.map((l) => locate(parsed, l)!.node);
  if (nodes.some(isTitleRoot)) return fail('The title root cannot move.');
  if (
    target.parentLine !== null &&
    nodes.some((n) => contains(n, target.parentLine!))
  ) {
    return fail('A node cannot move into its own subtree.');
  }
  if (target.parentLine === null && hasTitle(parsed)) {
    return fail('A titled mindmap has one root; move under the title instead.');
  }
  let newDepth = 1;
  if (target.parentLine !== null) {
    const p = locate(parsed, target.parentLine);
    if (!p) return fail(`No node on line ${target.parentLine}.`);
    newDepth = p.depth + 1;
  }
  const tallest = Math.max(...nodes.map(height));
  const limit = limitReason(parsed, 0, newDepth + tallest - 1);
  if (limit) return fail(limit);

  const src = text.split('\n');
  const style = indentStyle(src, parsed);
  // Each block's 0-based [start, end]; blocks never overlap (tops only).
  const spans = nodes.map((n) => ({
    start: n.lineNumber - 1,
    end: subtreeEnd(src, n),
  }));
  const cut = new Set<number>();
  for (const s of spans) for (let i = s.start; i <= s.end; i++) cut.add(i);
  const rest = src.filter((_, i) => !cut.has(i));
  /** A 1-based line of `text` that is not cut, as a line of `rest`. */
  const shift = (l: number): number => {
    let gone = 0;
    for (const s of spans) if (s.end < l - 1) gone += s.end - s.start + 1;
    return l - gone;
  };

  const afterCut = parse(rest.join('\n'));
  let siblings: readonly MindmapNode[];
  let newIndent: number;
  let parentNode: MindmapNode | null = null;
  if (target.parentLine === null) {
    siblings = afterCut.roots;
    newIndent = 0;
  } else {
    const p = locate(afterCut, shift(target.parentLine));
    if (!p) return fail(`No node on line ${target.parentLine}.`);
    parentNode = p.node;
    siblings = p.node.children;
    newIndent = childIndent(rest, afterCut, p.node, style);
  }
  const index = Math.max(0, Math.min(target.index, siblings.length));
  let pos: number;
  const before = siblings[index];
  if (before) pos = before.lineNumber - 1;
  else if (parentNode) pos = subtreeEnd(rest, parentNode) + 1;
  else {
    const last = siblings[siblings.length - 1];
    pos = last ? subtreeEnd(rest, last) + 1 : rest.length;
  }

  const moved: string[] = [];
  const at: number[] = [];
  for (const s of spans) {
    const block = src.slice(s.start, s.end + 1);
    const delta = newIndent - measureIndent(block[0]!);
    at.push(pos + moved.length + 1);
    for (const l of block)
      moved.push(withIndent(l, measureIndent(l) + delta, style));
  }
  const next = insertLines(rest, pos, moved);

  const parentAfter =
    target.parentLine === null
      ? null
      : ((l: number): number => (l > pos ? l + moved.length : l))(
          shift(target.parentLine)
        );
  const p2 = parse(next);
  const parentId =
    parentAfter === null ? null : (locate(p2, parentAfter)?.node.id ?? '');
  const landed = nodes.every((n, i) => {
    const got = locate(p2, at[i]!);
    return (
      got !== null &&
      got.node.label === n.label &&
      (got.node.parentId ?? null) === parentId
    );
  });
  if (!landed) return fail('The move would not read back as written.');
  return { ok: true, text: next, line: at[0] ?? null, lines: at };
}

// ------------------------------------------------------------------ clipboard (#2634)

interface OutlineLine {
  /** The line without its indent. */
  readonly body: string;
  /** 0 for a top. A description or comment takes the depth of a child. */
  readonly depth: number;
  readonly isNode: boolean;
}

/** Read lines as an outline by their indents, whatever steps they use. */
function outline(lines: readonly string[]): OutlineLine[] {
  const stack: number[] = [];
  const out: OutlineLine[] = [];
  for (const raw of lines) {
    const body = raw.trim();
    if (body === '') continue;
    const indent = measureIndent(raw);
    let depth = stack.length;
    while (depth > 0 && stack[depth - 1]! >= indent) depth--;
    const d = tryStripDescriptionKeyword(body);
    const isNode =
      !isComment(body) && !(depth > 0 && d.isKeyword && !d.needsColon);
    if (isNode) {
      stack.length = depth;
      stack.push(indent);
    }
    out.push({ body, depth, isNode });
  }
  return out;
}

/** The map's `tag` blocks, so its tag keys read as they do in the map. */
function tagLines(text: string, parsed: ParsedMindmap): string[] {
  const lines = text.split('\n');
  return parsed.tagGroups.flatMap((g) => [
    ...lines.slice(
      g.lineNumber - 1,
      Math.max(g.lineNumber, ...g.entries.map((e) => e.lineNumber))
    ),
    '',
  ]);
}

/** Outline lines parsed on their own, and the line their first one is on. */
function parseOutline(
  text: string,
  parsed: ParsedMindmap,
  items: readonly OutlineLine[]
): { readonly roots: readonly MindmapNode[]; readonly first: number } {
  const head = ['mindmap', '', ...tagLines(text, parsed)];
  // Indented, so no top reads as an option or a `source` line.
  const body = items.map((i) => '  '.repeat(i.depth + 1) + i.body);
  return {
    roots: parse([...head, ...body].join('\n')).roots,
    first: head.length + 1,
  };
}

function flatten(nodes: readonly MindmapNode[]): MindmapNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.children)]);
}

/**
 * Does `got` hold the tree `want` describes? `got` may carry more tags: what
 * it inherits from its new parent.
 */
function sameTree(want: MindmapNode, got: MindmapNode): boolean {
  return (
    got.label === want.label &&
    (got.collapsed ?? false) === (want.collapsed ?? false) &&
    got.side === want.side &&
    (got.metadata['color'] ?? null) === (want.metadata['color'] ?? null) &&
    (got.description ?? []).join('\n') ===
      (want.description ?? []).join('\n') &&
    Object.entries(want.metadata).every(([k, v]) => got.metadata[k] === v) &&
    got.children.length === want.children.length &&
    want.children.every((c, i) => sameTree(c, got.children[i]!))
  );
}

/**
 * The node on `line` and its subtree as DGMO lines starting at column 0, for
 * the clipboard; null when there is no such node. A title root gives its
 * title as a node, with the branches under it.
 */
export function copyMindmapSubtree(text: string, line: number): string | null {
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return null;
  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);
  const block = (n: MindmapNode, base: number): string[] => {
    const start = n.lineNumber - 1;
    const own = lines.slice(start, subtreeEnd(lines, n) + 1);
    const delta = base - measureIndent(own[0]!);
    return own.map((l) => withIndent(l, measureIndent(l) + delta, style));
  };
  if (!isTitleRoot(at.node)) return block(at.node, 0).join('\n');
  const title = escapeLabel(text, parsed, at.node.label) ?? at.node.label;
  return [title, ...at.node.children.flatMap((c) => block(c, style.unit))].join(
    '\n'
  );
}

/** `label` written so that it reads back as a node's name, or null. */
function escapeLabel(
  text: string,
  parsed: ParsedMindmap,
  label: string
): string | null {
  const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
  const reads = (l: string): boolean => {
    const { roots } = parseOutline(text, parsed, outline([l]));
    return roots.length === 1 && roots[0]!.label === l;
  };
  const tries = [
    label,
    // A trailing colour word or `collapsed` is a name when capitalized.
    label.replace(/\S+$/, capital),
    // `Known as Ned` would read `as Ned` as an alias.
    label.replace(/\bas(?=\s+\S+$)/, 'As'),
  ];
  return tries.find(reads) ?? null;
}

const BULLET = /^(?:[-*+•◦▪‣·–—]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?/;

/**
 * Text from anywhere as outline lines to insert in the map `text`. Indents
 * (spaces, tabs) nest, and so do bullets under a plain line; every line is a
 * name, escaped where a trailing word would read as a colour. Text that
 * carries no bullets and uses the language (a tag of this map,
 * `collapsed: true`, `side`) is taken as the mindmap lines it is.
 */
export function readMindmapOutline(
  text: string,
  clipboard: string
):
  | { readonly ok: true; readonly lines: readonly string[] }
  | { readonly ok: false; readonly reason: string } {
  const parsed = parse(text);
  const raw = clipboard
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .filter((l) => !isBlank(l));
  if (raw.length === 0) return { ok: false, reason: 'Nothing to paste.' };
  if (!raw.some((l) => BULLET.test(l.trim()))) {
    const asIs = parseOutline(text, parsed, outline(raw)).roots;
    const written =
      raw.some((l) => /\bcollapsed:\s*true\b/.test(l)) ||
      flatten(asIs).some(
        (n) =>
          n.side !== undefined ||
          parsed.tagGroups.some((g) => {
            const v = n.metadata[tagAttrKey(g.name)]?.toLowerCase();
            return g.entries.some((e) => e.value.toLowerCase() === v);
          })
      );
    if (written) return { ok: true, lines: raw };
  }
  // Counted before any label is read, so a huge paste is refused at once.
  const room = limitReason(parsed, raw.length, 1);
  if (room) return { ok: false, reason: room };
  const stack: number[] = [];
  const lines: string[] = [];
  for (const l of raw) {
    const body = l.trim();
    const bullet = BULLET.test(body);
    // A bullet sits half a step inside a plain line at the same indent.
    const indent = measureIndent(l) * 2 + (bullet ? 1 : 0);
    while (stack.length > 0 && stack[stack.length - 1]! >= indent) stack.pop();
    const label = body.replace(BULLET, '').trim();
    const bad = checkLabel(label);
    if (bad) return { ok: false, reason: bad };
    const name = escapeLabel(text, parsed, label);
    if (name === null) {
      return {
        ok: false,
        reason: `"${label}" would not read back as written; capitalize a trailing colour word or drop a \`key:\`.`,
      };
    }
    lines.push('  '.repeat(stack.length) + name);
    stack.push(indent);
  }
  return { ok: true, lines };
}

/**
 * Insert outline `lines` (as `copyMindmapSubtree` and `readMindmapOutline`
 * give them) under the node on `parentLine`, its tops starting at sibling
 * position `index`; `parentLine` null makes them roots of a title-less map.
 * Their indents are rewritten in this file's step. `side` is kept only on a
 * branch of the one root. Returns the first top's line.
 */
export function insertMindmapSubtree(
  text: string,
  parentLine: number | null,
  index: number,
  lines: readonly string[]
): MindmapEditResult {
  const parsed = parse(text);
  const parent = parentLine === null ? null : locate(parsed, parentLine);
  if (parentLine !== null && !parent)
    return fail(`No node on line ${parentLine}.`);
  if (!parent && hasTitle(parsed)) {
    return fail('A titled mindmap has one root; paste under the title.');
  }
  const items = outline(lines);
  const nodes = items.filter((i) => i.isNode);
  if (nodes.length === 0) return fail('Nothing to paste.');
  const limit = limitReason(
    parsed,
    nodes.length,
    (parent?.depth ?? 0) + 1 + Math.max(...nodes.map((n) => n.depth))
  );
  if (limit) return fail(limit);

  // What the lines mean on their own; `side` goes where it means nothing.
  const keepsSide = parent?.depth === 1 && parsed.roots.length === 1;
  const alone = parseOutline(text, parsed, items);
  const bodies = items.map((i) => i.body);
  const aloneNodes = flatten(alone.roots);
  for (const n of aloneNodes) {
    const i = n.lineNumber - alone.first;
    const parts = splitNodeLine(bodies[i] ?? '', n.label);
    if (!parts || (keepsSide && items[i]!.depth === 0)) continue;
    const meta = setMeta(parts.meta, ['side'], 'side', null);
    if (meta !== parts.meta) bodies[i] = joinNodeLine({ ...parts, meta });
  }
  const want = parseOutline(
    text,
    parsed,
    items.map((i, k) => ({ ...i, body: bodies[k]! }))
  ).roots;
  if (flatten(want).length !== nodes.length) return fail(UNREADABLE_LABEL);

  const src = text.split('\n');
  const style = indentStyle(src, parsed);
  const siblings = parent?.node.children ?? parsed.roots;
  const slot = Math.max(0, Math.min(index, siblings.length));
  const prev = siblings[slot - 1];
  const next = siblings[slot];
  let pos: number;
  if (next) pos = next.lineNumber - 1;
  else if (prev) pos = subtreeEnd(src, prev) + 1;
  else if (parent) pos = subtreeEnd(src, parent.node) + 1;
  else pos = src.length;
  // Level with the sibling before, whose indent always closes its subtree.
  let base = 0;
  if (prev) base = measureIndent(src[prev.lineNumber - 1] ?? '');
  else if (parent) base = childIndent(src, parsed, parent.node, style);
  const result = insertLines(
    src,
    pos,
    bodies.map(
      (b, i) => whitespace(base + items[i]!.depth * style.unit, style) + b
    )
  );

  const after = parse(result);
  const line = pos + 1 + items.findIndex((i) => i.isNode);
  const top = locate(after, line);
  const kept = (n: MindmapNode): boolean =>
    n.lineNumber <= pos || n.lineNumber > pos + bodies.length;
  const others = flatten(after.roots).filter(kept);
  const olds = flatten(parsed.roots);
  const landed =
    top !== null &&
    (top.parent?.lineNumber ?? null) ===
      (parent === null
        ? null
        : parent.node.lineNumber > pos
          ? parent.node.lineNumber + bodies.length
          : parent.node.lineNumber) &&
    top.siblings.length === siblings.length + want.length &&
    want.every((w, i) => sameTree(w, top.siblings[slot + i]!)) &&
    others.length === olds.length &&
    olds.every((o, i) => others[i]!.label === o.label);
  if (!landed) return fail('The paste would not read back as written.');
  return done(result, line);
}

/** Set the node's trailing colour word (§1.5), or remove it with `null`. */
export function setMindmapNodeColor(
  text: string,
  line: number,
  color: string | null
): MindmapEditResult {
  if (color !== null && !COLOR_NAMES.has(color)) {
    return fail(`"${color}" is not one of the colour names.`);
  }
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  if (isTitleRoot(at.node)) return fail('The title root takes no colour.');
  const lines = text.split('\n');
  const parts = splitNodeLine(lines[line - 1] ?? '', at.node.label);
  if (!parts) return fail('The label could not be found on its line.');
  lines[line - 1] = joinNodeLine({ ...parts, color });
  return verifyNode(
    lines.join('\n'),
    line,
    (n) => (n.metadata['color'] ?? null) === color,
    'The colour would not read back as written.'
  );
}

/**
 * Place a branch of the root on one side (`side: left|right`, #2628), or
 * let the layout choose again with `null`.
 */
export function setMindmapNodeSide(
  text: string,
  line: number,
  side: 'left' | 'right' | null
): MindmapEditResult {
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  const lines = text.split('\n');
  const parts = splitNodeLine(lines[line - 1] ?? '', at.node.label);
  if (!parts) return fail('The label could not be found on its line.');
  const meta = setMeta(parts.meta, ['side'], 'side', side);
  lines[line - 1] = joinNodeLine({ ...parts, meta });
  return verifyNode(
    lines.join('\n'),
    line,
    (n) => n.label === at.node.label && (n.side ?? null) === side,
    'The side would not read back as written.'
  );
}

/** The lines of a description as written: one per line, trimmed, none empty. */
function descriptionLines(value: string | readonly string[] | null): string[] {
  if (value === null) return [];
  const all = typeof value === 'string' ? [value] : value;
  return all
    .flatMap((v) => v.split(/\r?\n/))
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

/** An inline `description:` pair, its value quoted or not (§1.4). */
const INLINE_DESCRIPTION =
  /(^|,\s*)description\s*:\s*(?:"[^"]*"|[^,]*)(?:\s*,\s*)?/i;

/** The metadata string without its `description:` pair. */
function dropInlineDescription(meta: string): string {
  const m = INLINE_DESCRIPTION.exec(meta);
  if (!m) return meta;
  const before = meta.slice(0, m.index);
  const after = meta.slice(m.index + m[0].length);
  return [before.replace(/\s*,\s*$/, ''), after.trim()]
    .filter((s) => s.trim())
    .join(', ');
}

/**
 * Set the node's description (§17.4), or remove it with `null` or nothing
 * but blanks. A string may hold line breaks; an array is one entry a line.
 * Always written as indented `description:` lines straight after the node
 * line: they read verbatim, so a comma or a quote in the text is kept,
 * which the same-line form would cut. A same-line `description:` on the
 * node is folded into them; every other key, the colour, the tags, `side`
 * and `collapsed` stay as written, and the lines go before any child, where
 * the parser reads them.
 */
export function setMindmapNodeDescription(
  text: string,
  line: number,
  value: string | readonly string[] | null
): MindmapEditResult {
  const want = descriptionLines(value);
  const parsed = parse(text);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  const { node } = at;
  const title = isTitleRoot(node);
  const lines = text.split('\n');
  const style = indentStyle(lines, parsed);

  // The node's own description lines: indented ones between its line and
  // its first child (the parser warns on and drops any after a child).
  const first = node.children[0];
  const stop = first ? first.lineNumber - 1 : subtreeEnd(lines, node) + 1;
  const own: number[] = [];
  for (let i = line; i < stop && i < lines.length; i++) {
    const s = lines[i]!;
    if (skippable(s)) continue;
    const d = tryStripDescriptionKeyword(s.trim());
    if (measureIndent(s) > 0 && d.isKeyword && !d.needsColon) own.push(i);
  }

  if (!title) {
    const parts = splitNodeLine(lines[line - 1] ?? '', node.label);
    if (!parts) return fail('The label could not be found on its line.');
    const meta = dropInlineDescription(parts.meta);
    if (meta !== parts.meta) lines[line - 1] = joinNodeLine({ ...parts, meta });
  }

  // Where the lines go, and how deep: where the old ones were, else
  // straight under the node (before the first child under a title, whose
  // own line is followed by options and tag blocks).
  let at0: number;
  let width: number;
  if (own.length > 0) {
    at0 = own[0]!;
    width = measureIndent(lines[at0]!);
  } else {
    at0 = title ? stop : line;
    const kid = childIndent(lines, parsed, node, style);
    width = kid > 0 ? kid : style.unit;
  }
  const pad = whitespace(width, style);
  const add = want.map((s) => `${pad}description: ${s}`);
  const kept = lines.filter((_, i) => !own.includes(i));
  const shift = own.filter((i) => i < at0).length;
  const next = insertLines(kept, at0 - shift, add);

  const same = (got: readonly string[] | undefined): boolean =>
    want.length === 0
      ? got === undefined || got.length === 0
      : got?.length === want.length && got.every((s, i) => s === want[i]);
  return verifyNode(
    next,
    line,
    (n) =>
      n.label === node.label &&
      same(n.description) &&
      n.children.length === node.children.length &&
      (n.collapsed ?? false) === (node.collapsed ?? false) &&
      (n.side ?? null) === (node.side ?? null) &&
      Object.keys(node.metadata).every(
        (k) => n.metadata[k] === node.metadata[k]
      ),
    'The description would not read back as written.'
  );
}

/** The branches of the one root a single-root map has, else null. */
function rootBranches(parsed: ParsedMindmap): readonly MindmapNode[] | null {
  return parsed.roots.length === 1 ? parsed.roots[0]!.children : null;
}

/**
 * Put the branch on `line` of `after` on `side`, and keep every other branch
 * of the root where it was drawn in `before` (#2628). `after` is `before`
 * with that branch added or moved in; `beforeLine` is where a moved branch
 * stood in `before` (null for a new one). A branch the change would send to
 * the other side is given its old `side`, and only that one, so a drop
 * never moves anything but what was dropped.
 */
export function placeMindmapBranch(
  before: string,
  after: string,
  line: number,
  side: 'left' | 'right',
  beforeLine: number | null = null
): MindmapEditResult {
  const r = placeMindmapBranchGroup(
    before,
    after,
    [line],
    side,
    beforeLine === null ? [] : [beforeLine]
  );
  return r.ok ? done(r.text, line) : r;
}

/**
 * `placeMindmapBranch` for several branches at once (#2635): every branch on
 * `lines` of `after` goes on `side`, and every other branch of the root keeps
 * the side it was drawn on in `before`. `beforeLines` are where moved
 * branches stood in `before` (none for new ones).
 */
export function placeMindmapBranchGroup(
  before: string,
  after: string,
  lines: readonly number[],
  side: 'left' | 'right',
  beforeLines: readonly number[] = []
): MindmapGroupEditResult {
  let text = after;
  for (const l of lines) {
    const placed = setMindmapNodeSide(text, l, side);
    if (!placed.ok) return placed;
    text = placed.text;
  }
  const result = (): MindmapGroupEditResult => ({
    ok: true,
    text,
    line: lines[0] ?? null,
    lines,
  });
  const old = rootBranches(parse(before));
  if (!old) return result();
  const was = placeMindmapBranches(old);
  const gone = new Set(beforeLines);
  const placedLines = new Set(lines);
  const oldOthers = old.filter((n) => !gone.has(n.lineNumber));
  // Pinning one branch can move another free one; settle in a few rounds.
  for (let round = 0; round < oldOthers.length + 1; round++) {
    const kids = rootBranches(parse(text));
    if (!kids) return result();
    const others = kids.filter((n) => !placedLines.has(n.lineNumber));
    if (others.length !== oldOthers.length) return result();
    const now = placeMindmapBranches(kids);
    const moved = others.findIndex((n, i) => {
      const then = was.get(oldOthers[i]!.id);
      return then !== undefined && now.get(n.id) !== then;
    });
    if (moved < 0) return result();
    const then = was.get(oldOthers[moved]!.id)!;
    const r = setMindmapNodeSide(text, others[moved]!.lineNumber, then);
    if (!r.ok) return r;
    text = r.text;
  }
  return result();
}

/**
 * Tag the node with `value` from tag group `group` (by name or alias), or
 * remove its own value with `null`. Writes the group's alias when it has one.
 */
export function setMindmapNodeTag(
  text: string,
  line: number,
  group: string,
  value: string | null
): MindmapEditResult {
  const parsed = parse(text);
  const g = parsed.tagGroups.find(
    (t) =>
      t.name.toLowerCase() === group.toLowerCase() ||
      t.alias?.toLowerCase() === group.toLowerCase()
  );
  if (!g) return fail(`No tag group "${group}".`);
  const entry =
    value === null
      ? null
      : g.entries.find((e) => e.value.toLowerCase() === value.toLowerCase());
  if (value !== null && !entry)
    return fail(`"${value}" is not a value of ${g.name}.`);
  const at = locate(parsed, line);
  if (!at) return fail(`No node on line ${line}.`);
  if (isTitleRoot(at.node)) return fail('The title root takes no tag.');
  const lines = text.split('\n');
  const parts = splitNodeLine(lines[line - 1] ?? '', at.node.label);
  if (!parts) return fail('The label could not be found on its line.');
  const keys = [g.name, ...(g.alias ? [g.alias] : [])];
  const key = g.alias ?? g.name;
  const meta = setMeta(parts.meta, keys, key, entry ? entry.value : null);
  lines[line - 1] = joinNodeLine({ ...parts, meta });
  const field = g.name.toLowerCase();
  return verifyNode(
    lines.join('\n'),
    line,
    // Removing the node's own value may leave an inherited one, so a removal
    // checks only that the node still reads back with its label.
    (n) =>
      n.label === at.node.label &&
      (!entry || n.metadata[field] === entry.value),
    'The tag would not read back as written.'
  );
}

/**
 * Rename a value in tag group `group`: its entry in the `tag` block, and every
 * node line that names it, so no node is left holding a value that no longer
 * exists. The entry keeps its colour.
 */
export function renameMindmapTagValue(
  text: string,
  group: string,
  from: string,
  to: string
): MindmapEditResult {
  const bad = checkLabel(to);
  if (bad) return fail(bad);
  const clean = to.trim();
  const parsed = parse(text);
  const g = parsed.tagGroups.find(
    (t) =>
      t.name.toLowerCase() === group.toLowerCase() ||
      t.alias?.toLowerCase() === group.toLowerCase()
  );
  if (!g) return fail(`No tag group "${group}".`);
  const entry = g.entries.find(
    (e) => e.value.toLowerCase() === from.toLowerCase()
  );
  if (!entry) return fail(`"${from}" is not a value of ${g.name}.`);
  if (
    g.entries.some(
      (e) => e !== entry && e.value.toLowerCase() === clean.toLowerCase()
    )
  ) {
    return fail(`${g.name} already has a value "${clean}".`);
  }
  const lines = text.split('\n');
  const raw = lines[entry.lineNumber - 1] ?? '';
  const lead = raw.slice(0, raw.length - raw.trimStart().length);
  const body = raw.trimStart();
  if (!body.startsWith(entry.value))
    return fail('The value could not be found on its line.');
  lines[entry.lineNumber - 1] = lead + clean + body.slice(entry.value.length);

  const keys = [g.name, ...(g.alias ? [g.alias] : [])].map(escapeRe).join('|');
  const use = new RegExp(
    `((?:^|[\\s,])(?:${keys})\\s*:\\s*)${escapeRe(entry.value)}(?=\\s*(?:,|$))`,
    'i'
  );
  const visit = (n: MindmapNode): void => {
    if (!isTitleRoot(n)) {
      const i = n.lineNumber - 1;
      const parts = splitNodeLine(lines[i] ?? '', n.label);
      if (parts && use.test(parts.meta)) {
        lines[i] = joinNodeLine({
          ...parts,
          meta: parts.meta.replace(use, `$1${clean}`),
        });
      }
    }
    n.children.forEach(visit);
  };
  parsed.roots.forEach(visit);

  const next = lines.join('\n');
  const after = parse(next).tagGroups.find((t) => t.name === g.name);
  if (!after?.entries.some((e) => e.value === clean)) {
    return fail('The value would not read back as written.');
  }
  return done(next, null);
}

/**
 * Rename tag group `group` (its name or alias) to `to`: its `tag` heading,
 * every node key that names it in full, and an `active-tag` line that does.
 * Keys written with the alias stay as they are. A name with a space is
 * written quoted (diagrammo/diagrammo#2629).
 */
export function renameMindmapTagGroup(
  text: string,
  group: string,
  to: string
): MindmapEditResult {
  const clean = to.replace(/"/g, '').trim();
  if (clean === '') return fail('A tag group needs a name.');
  if (/[\r\n]/.test(clean)) return fail('A name is one line.');
  const parsed = parse(text);
  const g = parsed.tagGroups.find(
    (t) =>
      t.name.toLowerCase() === group.toLowerCase() ||
      t.alias?.toLowerCase() === group.toLowerCase()
  );
  if (!g) return fail(`No tag group "${group}".`);
  if (clean === g.name) return done(text, null);
  const oldKey = tagAttrKey(g.name);
  const newKey = tagAttrKey(clean);
  if (newKey === '') return fail('A tag group needs a name.');
  if (parsed.tagGroups.some((t) => t !== g && tagAttrKey(t.name) === newKey)) {
    return fail(`There is already a tag group "${clean}".`);
  }

  const lines = text.split('\n');
  const head = lines[g.lineNumber - 1] ?? '';
  const m = /^(\s*tag\s+)(.*)$/i.exec(head);
  if (!m) return fail('The tag heading could not be found.');
  const after = m[2]!;
  const label = /\s/.test(clean) ? `"${clean}"` : clean;
  const quoted = `"${g.name}"`;
  const span = after.toLowerCase().startsWith(quoted.toLowerCase())
    ? quoted.length
    : after.toLowerCase().startsWith(g.name.toLowerCase())
      ? g.name.length
      : -1;
  if (span < 0) return fail('The group name could not be found on its line.');
  lines[g.lineNumber - 1] = m[1]! + label + after.slice(span);

  // A node key names the group when it reads as the group's own key. The
  // key keeps its writing: lower-case stays lower-case.
  const rekey = (key: string): string =>
    key === key.toLowerCase() ? newKey : clean.replace(/\s+/g, '-');
  const keyRe = /(^|,)(\s*)([^,:"]+?)(\s*:)/g;
  const renameKeys = (meta: string): string => {
    let out = '';
    let last = 0;
    for (const k of meta.matchAll(keyRe)) {
      const at = k.index ?? 0;
      // A comma inside a quoted value starts no key.
      const before = meta.slice(0, at);
      if ((before.match(/"/g)?.length ?? 0) % 2 === 1) continue;
      if (tagAttrKey(k[3]!) !== oldKey) continue;
      out += meta.slice(last, at) + k[1]! + k[2]! + rekey(k[3]!) + k[4]!;
      last = at + k[0].length;
    }
    return out + meta.slice(last);
  };
  const was = new Map<number, string>();
  const visit = (n: MindmapNode): void => {
    if (!isTitleRoot(n)) {
      const v = n.metadata[oldKey];
      if (v !== undefined) was.set(n.lineNumber, v);
      const i = n.lineNumber - 1;
      const parts = splitNodeLine(lines[i] ?? '', n.label);
      if (parts?.meta) {
        const meta = renameKeys(parts.meta);
        if (meta !== parts.meta) lines[i] = joinNodeLine({ ...parts, meta });
      }
    }
    n.children.forEach(visit);
  };
  parsed.roots.forEach(visit);

  for (let i = 0; i < lines.length; i++) {
    const a = /^(\s*active-tag\s+)(.+?)\s*$/i.exec(lines[i]!);
    if (a && tagAttrKey(a[2]!.replace(/"/g, '')) === oldKey) {
      lines[i] = a[1]! + clean;
    }
  }

  const next = lines.join('\n');
  const after2 = parse(next);
  const ng = after2.tagGroups.find((t) => tagAttrKey(t.name) === newKey);
  if (ng?.entries.length !== g.entries.length) {
    return fail('The group would not read back as written.');
  }
  let kept = true;
  const check = (n: MindmapNode): void => {
    const v = was.get(n.lineNumber);
    if (v !== undefined && n.metadata[newKey] !== v) kept = false;
    n.children.forEach(check);
  };
  after2.roots.forEach(check);
  if (!kept) return fail('A node would lose its value in the group.');
  return done(next, null);
}
