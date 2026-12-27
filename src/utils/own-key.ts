// Own-property reads for string-keyed lookup tables (diagrammo/diagrammo#3523).
//
// A plain object inherits `constructor`, `__proto__`, `toString`,
// `hasOwnProperty` and `valueOf` from Object.prototype, so `table[word]` and
// `word in table` with a word the author wrote answer with a function (or
// Object.prototype itself) instead of "not there". A diagram naming a node,
// tag or colour `constructor` then threw `x.toLowerCase is not a function`
// deep in a renderer (#1866, #2192, #3523). Every read of a table keyed by a
// word from the source goes through one of these two.

/** `table[key]` when `table` holds `key` itself, otherwise `undefined`. */
export function ownValue<T>(
  table: Readonly<Record<string, T>> | null | undefined,
  key: string
): T | undefined {
  return table != null && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** `key in table`, counting only the table's own keys. */
export function hasOwnKey(
  table: object | null | undefined,
  key: string
): boolean {
  return table != null && Object.hasOwn(table, key);
}
