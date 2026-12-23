/**
 * The nearest keyword to a word, always — for the unknown-section rulings of
 * the quadrant-style parsers (swot, pestle), which name the closest keyword
 * whatever the distance. `suggest()` stays silent when nothing is close, so it
 * cannot serve here.
 */

/** Plain edit distance, one rolling row. */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + cost));
    }
    row = next;
  }
  return row[b.length]!;
}

/**
 * The key in `keys` closest to `word`, lowercased and stripped to letters
 * first. The first key wins a tie.
 */
export function nearestKeyword(word: string, keys: readonly string[]): string {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  let best = keys[0]!;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const key of keys) {
    const distance = editDistance(clean, key);
    if (distance < bestDistance) {
      best = key;
      bestDistance = distance;
    }
  }
  return best;
}
