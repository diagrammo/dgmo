// The live tree behind the SVG string a render just serialized
// (diagrammo/diagrammo#3525, slice 3).
//
// Renderers build a DOM, serialize it once (`serializeSvg`) and hand back the
// string. Baking hover CSS needs that tree's marks — their classes and data
// attributes — and used to get them by parsing the string back into a second
// DOM (`innerHTML`), a full reparse of what was just built. This slot keeps the
// tree the string came from, so the hover pass reads it instead.
//
// Keyed by the exact string: a reader gets the tree only when the string it
// holds is the one that tree serialized to (or one a `carryLiveSvg` step
// derived from it), so any other edit to the string falls back to a parse and
// is never wrong. One slot, overwritten by the next serialization and emptied
// when read, so it holds at most one detached tree.

let slot: { svg: string; root: Element } | null = null;

/** Remember `root` as the tree `svg` was serialized from. */
export function rememberLiveSvg(svg: string, root: Element): void {
  slot = { svg, root };
}

/**
 * `to` is `from` with only the root tag's attributes and the canvas
 * background rect's geometry changed — no element added, removed or
 * re-classed, and no data attribute touched — so the tree behind `from`
 * still answers for it.
 */
export function carryLiveSvg(from: string, to: string): void {
  if (slot && from !== to && slot.svg === from) slot.svg = to;
}

/**
 * The tree `svg` was serialized from, or null when this string did not come
 * straight from one. Reading empties the slot.
 */
export function takeLiveSvg(svg: string): Element | null {
  const s = slot;
  if (s?.svg !== svg) return null;
  slot = null;
  return s.root;
}
