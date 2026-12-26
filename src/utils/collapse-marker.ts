/**
 * Add or remove the collapse view-state marker on an element's source line
 * (mindmap node label, or a `[group]` header via the group-header variant),
 * preserving any other same-line metadata. This is what makes a host's (the app's, Obsidian's)
 * automatic write-through (collapse in the preview → mutate the source) land as
 * clean, hand-editable dgmo rather than a naive append.
 *
 * The marker is the bare trailing flag (§1.8): `Gold collapsed`, or
 * `Wine w: Prized, collapsed` after metadata, on every chart type (#3430,
 * #3431). Collapsing a line that still carries the removed `collapsed: <val>`
 * rewrites it to the bare flag; expanding removes either form.
 */

const MARKER_VALUE = /collapsed:\s*\S+/;
const BARE_FLAG = /(?:\s*,)?[ \t]+collapsed\s*$/;
const META_KEY = /(?:^|[\s,|])[\w-]+\s*:/;

/** A line that is only the label carries no flag: `collapsed` is its name. */
const hasBareFlag = (line: string, label: string): boolean =>
  line.trim() !== label && BARE_FLAG.test(line);

/** Toggle the collapse marker on a single line, given the node's label. */
export function applyCollapsedMarker(
  line: string,
  label: string,
  collapse: boolean
): string {
  if (collapse) {
    // A removed `collapsed: <val>` is rewritten to the bare flag.
    if (MARKER_VALUE.test(line)) {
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
    return hasMeta ? `${stripped}, collapsed` : `${stripped} collapsed`;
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
  collapse: boolean
): string {
  const lines = text.split('\n');
  const idx = lineNumber - 1;
  const target = lines[idx];
  if (target === undefined) return text;
  lines[idx] = applyCollapsedMarker(target, label, collapse);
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
