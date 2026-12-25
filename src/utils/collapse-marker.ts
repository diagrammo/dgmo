/**
 * Add or remove the collapse view-state marker on an element's source line
 * (mindmap node label, or a `[group]` header via the group-header variant),
 * preserving any other same-line metadata. This is what makes a host's (the app's, Obsidian's)
 * automatic write-through (collapse in the preview → mutate the source) land as
 * clean, hand-editable dgmo rather than a naive append.
 *
 * The marker is the bare trailing flag (§1.8): `Gold collapsed`, or
 * `Wine w: Prized, collapsed` after metadata. `collapsed: true` was removed
 * from every line but an org PERSON's (#3430), where a bare trailing word could
 * be part of the name (decision #55); that one caller passes `'colon'`.
 * Expanding removes either form.
 */

const MARKER_VALUE = /collapsed:\s*\S+/;
const BARE_FLAG = /(?:\s*,)?[ \t]+collapsed\s*$/;
const META_KEY = /(?:^|[\s,|])[\w-]+\s*:/;

/** A line that is only the label carries no flag: `collapsed` is its name. */
const hasBareFlag = (line: string, label: string): boolean =>
  line.trim() !== label && BARE_FLAG.test(line);

/** Which spelling a collapse writes: the bare flag, or an org person's `collapsed: true`. */
export type CollapsedMarkerForm = 'bare' | 'colon';

/** Toggle the collapse marker on a single line, given the node's label. */
export function applyCollapsedMarker(
  line: string,
  label: string,
  collapse: boolean,
  form: CollapsedMarkerForm = 'bare'
): string {
  if (collapse) {
    // Idempotent: an existing marker of the written form normalizes to it.
    if (form === 'colon' && MARKER_VALUE.test(line)) {
      return line.replace(MARKER_VALUE, 'collapsed: true');
    }
    if (form === 'bare' && MARKER_VALUE.test(line)) {
      return applyCollapsedMarker(
        applyCollapsedMarker(line, label, false),
        label,
        true
      );
    }
    if (hasBareFlag(line, label)) return line;
    const stripped = line.replace(/(?<!\s)\s+$/, '');
    const body = line.trimStart();
    // Only a `key:` after the label is metadata to comma-join onto. A bare
    // trailing token (a colour: `Products blue`) is part of the name region,
    // so a host passing the PARSED label still writes `Products blue
    // collapsed`, not `Products blue, collapsed` (#1741).
    const hasMeta =
      body.startsWith(label) && META_KEY.test(body.slice(label.length));
    const marker = form === 'colon' ? 'collapsed: true' : 'collapsed';
    return hasMeta ? `${stripped}, ${marker}` : `${stripped} ${marker}`;
  }
  // Expand: remove the marker and tidy the surrounding separator, whichever
  // position it occupies (", collapsed: X" | "collapsed: X, " | " collapsed: X").
  const expanded = line
    .replace(/(?<!\s)\s*,\s*collapsed:\s*[^,\s]+/, '')
    .replace(/\bcollapsed:\s*[^,\s]+\s*,\s*/, '')
    .replace(/(?<!\s)\s+collapsed:\s*[^,\s]+/, '')
    .replace(/(?<!\s)\s+$/, '');
  return hasBareFlag(expanded, label)
    ? expanded.replace(BARE_FLAG, '')
    : expanded;
}

/** Apply {@link applyCollapsedMarker} to the given 1-based line of a document. */
export function applyCollapsedMarkerAtLine(
  text: string,
  lineNumber: number,
  label: string,
  collapse: boolean,
  form: CollapsedMarkerForm = 'bare'
): string {
  const lines = text.split('\n');
  const idx = lineNumber - 1;
  const target = lines[idx];
  if (target === undefined) return text;
  lines[idx] = applyCollapsedMarker(target, label, collapse, form);
  return lines.join('\n');
}

/**
 * Toggle the bare `collapsed` flag on a bracketed group-header line (`[Name]` →
 * `[Name] collapsed`), used by sequence/gantt/etc. where the collapse
 * marker rides on the group header rather than a node label. The `]` is the
 * label/metadata boundary, so no separate label argument is needed.
 */
export function applyGroupHeaderCollapsedMarkerAtLine(
  text: string,
  lineNumber: number,
  collapse: boolean
): string {
  const lines = text.split('\n');
  const idx = lineNumber - 1;
  const target = lines[idx];
  if (target === undefined) return text;
  const close = target.indexOf(']');
  if (close === -1) return text; // not a [group] header — leave untouched
  const header = target.slice(0, close + 1).trimStart(); // e.g. "[Bridge]"
  lines[idx] = applyCollapsedMarker(target, header, collapse);
  return lines.join('\n');
}

const INDENT = (s: string): number => s.length - s.trimStart().length;
const COLLAPSED_LINE = /^\s*collapsed:\s*\S+\s*$/;

/**
 * Toggle `collapsed: true` as an INDENTED property line under an org PERSON,
 * the one place that form survives (#3430; a `[group]` header takes the bare
 * flag via {@link applyGroupHeaderCollapsedMarkerAtLine}).
 * Collapse inserts `  collapsed: true` as the first child; expand
 * removes the immediate-child `collapsed:` line (never a deeper one). Child indent is inferred from
 * the group's existing first child (falls back to header indent + 2).
 */
export function applyIndentedGroupCollapsedMarkerAtLine(
  text: string,
  headerLineNumber: number,
  collapse: boolean
): string {
  const lines = text.split('\n');
  const hIdx = headerLineNumber - 1;
  const header = lines[hIdx];
  if (header === undefined) return text;
  const headerIndent = INDENT(header);

  // Walk the group's child block (until a line indented <= the header).
  let blockEnd = lines.length;
  let childIndent: number | null = null;
  for (let i = hIdx + 1; i < lines.length; i++) {
    const line = lines[i] as string;
    if (line.trim() === '') continue;
    const ind = INDENT(line);
    if (ind <= headerIndent) {
      blockEnd = i;
      break;
    }
    childIndent ??= ind;
  }
  const indentStr = ' '.repeat(childIndent ?? headerIndent + 2);

  if (collapse) {
    for (let i = hIdx + 1; i < blockEnd; i++) {
      if (COLLAPSED_LINE.test(lines[i] as string)) {
        lines[i] = `${indentStr}collapsed: true`;
        return lines.join('\n');
      }
    }
    lines.splice(hIdx + 1, 0, `${indentStr}collapsed: true`);
    return lines.join('\n');
  }
  // Only an IMMEDIATE child line is this header's marker: a deeper one
  // belongs to a nested node or group and must survive.
  for (let i = hIdx + 1; i < blockEnd; i++) {
    const l = lines[i] as string;
    if (INDENT(l) === childIndent && COLLAPSED_LINE.test(l)) {
      lines.splice(i, 1);
      return lines.join('\n');
    }
  }
  return text;
}

/**
 * Toggle the collapse marker on a multi-line note's opening line (`note right
 * of A` → `note right of A collapsed`), used by sequence notes (#1741).
 * The line minus any marker is the label, so the bare flag a hand-written note
 * carries (`note right of A collapsed`) is recognised and removed cleanly.
 * Leaves a line that is not a `note` head untouched.
 */
export function applyNoteCollapsedMarkerAtLine(
  text: string,
  lineNumber: number,
  collapse: boolean
): string {
  const lines = text.split('\n');
  const idx = lineNumber - 1;
  const target = lines[idx];
  if (target === undefined) return text;
  const head = target
    .trim()
    .replace(/(?<!\s)(?:\s*,)?\s+collapsed:\s*\S+$/, '')
    .replace(BARE_FLAG, '');
  if (!/^note(\s|$)/i.test(head)) return text;
  lines[idx] = applyCollapsedMarker(target, head, collapse);
  // Under `collapse-notes` an unmarked note is folded, so opening one writes
  // `collapsed: false` rather than just dropping the marker (#2981).
  if (!collapse && COLLAPSE_NOTES_ON.test(text)) {
    lines[idx] = `${lines[idx].trimEnd()} collapsed: false`;
  }
  return lines.join('\n');
}

/** A `collapse-notes` directive line that is on (bare or `on`). */
const COLLAPSE_NOTES_ON = /^\s*collapse-notes(?:\s+on)?\s*$/im;
