// ============================================================
// Unit-suffixed metadata keys (#2577)
// ============================================================
//
// A card metadata row whose key ends in a known unit suffix and whose value
// is a plain number draws the unit on the value: `latency-ms: 4` becomes the
// key "latency" and the value "4 ms". Layout and renderer both call this, so
// a card is measured as it is drawn. Infra has its own property table and
// does not use this.

/** Suffix (lower case, after the last hyphen) → unit drawn after the number. */
const UNIT_SUFFIXES: ReadonlyMap<string, string> = new Map([
  ['ms', 'ms'],
  ['s', 's'],
  ['rps', 'rps'],
  ['pct', '%'],
  ['kb', 'KB'],
  ['mb', 'MB'],
  ['gb', 'GB'],
]);

const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;

/** Units written flush against the number rather than after a space. */
const FLUSH_UNITS = new Set(['%']);

export interface MetaRow {
  key: string;
  value: string;
}

/**
 * Move a unit suffix from the key to the value. Returns the row unchanged
 * when the key has no known suffix, the suffix is the whole key, or the
 * value is not a plain number.
 */
export function unitizeMeta(key: string, value: string): MetaRow {
  const dash = key.lastIndexOf('-');
  if (dash <= 0) return { key, value };
  const unit = UNIT_SUFFIXES.get(key.slice(dash + 1).toLowerCase());
  const trimmed = value.trim();
  if (!unit || !PLAIN_NUMBER.test(trimmed)) return { key, value };
  const sep = FLUSH_UNITS.has(unit) ? '' : ' ';
  return { key: key.slice(0, dash), value: `${trimmed}${sep}${unit}` };
}
