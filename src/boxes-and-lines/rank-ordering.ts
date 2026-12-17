// Crossing-minimization steps shared by the layered and grouped layouts:
// crossing counts, a weighted-median sweep and a greedy adjacent-swap pass,
// all working on the caller's `ranks` and `orderOf` in place.

export interface RankOrderingState {
  /** Node ids per rank; `wmedianRank` replaces a rank's array. */
  ranks: string[][];
  up: ReadonlyMap<string, string[]>;
  down: ReadonlyMap<string, string[]>;
  orderOf: Map<string, number>;
  maxRank: number;
  /** Median of a neighbour-order list, -1 when it is empty. */
  median: (vals: number[]) => number;
}

export function createRankOrdering({
  ranks,
  up,
  down,
  orderOf,
  maxRank,
  median,
}: RankOrderingState): {
  totalCrossings: () => number;
  wmedianRank: (r: number, useUp: boolean) => void;
  transpose: () => void;
} {
  // Crossings between ranks r and r+1 given current orderOf (quadratic in the
  // segment count of that gap — graphs here are tiny).
  const gapCrossings = (r: number): number => {
    const lower = ranks[r + 1];
    if (!lower) return 0;
    const es: { p: number; q: number }[] = [];
    for (const a of ranks[r]!) {
      const pa = orderOf.get(a)!;
      for (const b of down.get(a)!) es.push({ p: pa, q: orderOf.get(b)! });
    }
    let c = 0;
    for (let i = 0; i < es.length; i++)
      for (let j = i + 1; j < es.length; j++) {
        const A = es[i]!,
          B = es[j]!;
        if ((A.p - B.p) * (A.q - B.q) < 0) c++;
      }
    return c;
  };
  const totalCrossings = (): number => {
    let c = 0;
    for (let r = 0; r < maxRank; r++) c += gapCrossings(r);
    return c;
  };

  // One median sweep over a rank using the neighbour rank's current order.
  // No-neighbour nodes (median = -1) stay pinned at their current slot; the rest
  // are sorted by median and fill the remaining slots in order.
  const wmedianRank = (r: number, useUp: boolean): void => {
    const ids = ranks[r]!;
    const neigh = useUp ? up : down;
    const med = new Map<string, number>();
    for (const id of ids)
      med.set(id, median(neigh.get(id)!.map((x) => orderOf.get(x)!)));
    const movable = ids
      .filter((id) => med.get(id)! >= 0)
      .sort((a, b) => med.get(a)! - med.get(b)!);
    const out = new Array<string | null>(ids.length).fill(null);
    for (const id of ids) if (med.get(id)! < 0) out[orderOf.get(id)!] = id;
    let mi = 0;
    for (let slot = 0; slot < out.length; slot++)
      if (out[slot] === null) out[slot] = movable[mi++]!;
    const final = out as string[];
    final.forEach((id, i) => orderOf.set(id, i));
    ranks[r] = final;
  };

  // Greedy adjacent-swap transpose until no rank pair improves.
  const transpose = (): void => {
    let improved = true;
    let guard = 0;
    while (improved && guard++ < 12) {
      improved = false;
      for (let r = 0; r <= maxRank; r++) {
        const ids = ranks[r]!;
        for (let i = 0; i < ids.length - 1; i++) {
          const before =
            (r > 0 ? gapCrossings(r - 1) : 0) +
            (r < maxRank ? gapCrossings(r) : 0);
          // swap i, i+1
          const a = ids[i]!,
            b = ids[i + 1]!;
          ids[i] = b;
          ids[i + 1] = a;
          orderOf.set(b, i);
          orderOf.set(a, i + 1);
          const after =
            (r > 0 ? gapCrossings(r - 1) : 0) +
            (r < maxRank ? gapCrossings(r) : 0);
          if (after < before) {
            improved = true;
          } else {
            // revert
            ids[i] = a;
            ids[i + 1] = b;
            orderOf.set(a, i);
            orderOf.set(b, i + 1);
          }
        }
      }
    }
  };

  return { totalCrossings, wmedianRank, transpose };
}
