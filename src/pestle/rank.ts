// ============================================================
// PESTLE ranking — the score sort every view shares
// ============================================================

import type { PestleDirection, PestleFactor, PestleSection } from './types';

/** How many factors the grid marks as the top overall. */
export const PESTLE_TOP_COUNT = 3;

/** The lowest score (impact × likely) `view: swot` carries into O and T. */
export const PESTLE_SWOT_CUTOFF = 6;

/**
 * Highest score first; a factor with no score after every scored one; ties
 * keep source order.
 */
export function compareByScore(a: PestleFactor, b: PestleFactor): number {
  const sa = a.score ?? -1;
  const sb = b.score ?? -1;
  if (sa !== sb) return sb - sa;
  return a.order - b.order;
}

/** A section's factors in score order. */
export function sortByScore(
  factors: readonly PestleFactor[]
): readonly PestleFactor[] {
  return [...factors].sort(compareByScore);
}

/**
 * The top `PESTLE_TOP_COUNT` scored factors across every section, as a map of
 * factor id → rank (1-based). Unscored factors are never ranked.
 */
export function topFactors(
  sections: readonly PestleSection[]
): ReadonlyMap<string, number> {
  const scored = sections
    .flatMap((s) => s.factors)
    .filter((f) => f.score !== null)
    .sort(compareByScore)
    .slice(0, PESTLE_TOP_COUNT);
  return new Map(scored.map((f, i) => [f.id, i + 1]));
}

/** For-against weights of a section: each factor counts its score, or 1. */
export function sectionPressure(section: PestleSection): {
  readonly forWeight: number;
  readonly againstWeight: number;
} {
  let forWeight = 0;
  let againstWeight = 0;
  for (const factor of section.factors) {
    const weight = factor.score ?? 1;
    if (factor.direction === 'opportunity') forWeight += weight;
    else if (factor.direction === 'threat') againstWeight += weight;
  }
  return { forWeight, againstWeight };
}

/**
 * The factors `view: swot` puts in its Opportunities or Threats panel: every
 * factor of that direction scoring `PESTLE_SWOT_CUTOFF` or more, across all
 * sections, in score order. An unscored factor never makes the cut.
 */
export function swotFactors(
  sections: readonly PestleSection[],
  direction: Exclude<PestleDirection, 'neutral'>
): readonly PestleFactor[] {
  return sections
    .flatMap((s) => s.factors)
    .filter(
      (f) =>
        f.direction === direction &&
        f.score !== null &&
        f.score >= PESTLE_SWOT_CUTOFF
    )
    .sort(compareByScore);
}

/** One row of `view: ranked`: a factor and its rank, null when unscored. */
export interface RankedFactor {
  readonly factor: PestleFactor;
  readonly rank: number | null;
}

/**
 * Every factor across all sections in score order, for `view: ranked`. Tied
 * scores share a rank and the next rank skips past them (9, 6, 6, 4 rank
 * 1, 2, 2, 4); an unscored factor comes last and is never ranked.
 */
export function rankedFactors(
  sections: readonly PestleSection[]
): readonly RankedFactor[] {
  const sorted = sections.flatMap((s) => s.factors).sort(compareByScore);
  const rows: RankedFactor[] = [];
  sorted.forEach((factor, i) => {
    const prev = rows[i - 1];
    const rank =
      factor.score === null
        ? null
        : prev?.factor.score === factor.score
          ? prev.rank
          : i + 1;
    rows.push({ factor, rank });
  });
  return rows;
}
