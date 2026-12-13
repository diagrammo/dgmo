// Sequence DETECTION, apart from the sequence parser (#2941).
//
// 🔴 `chart-type-detect.ts` asks every chart "do you look like this?", and
// `@diagrammo/dgmo/chart-meta` re-exports that question to the app's launch
// code. While `looksLikeSequence` sat in `parser.ts`, answering it pulled the
// whole sequence parser into the launch payload — and every feature the
// parser grew grew the editor's first paint with it (#2964's tag treatments
// put diagrammo-app 12 B over its web launch ceiling). So the predicate and
// the one pattern it needs live here, and `parser.ts` imports them from here.
// Nothing in this file may import the parser.

/**
 * Arrow pattern for sequence inference — detects any arrow form.
 * Reduced to its boolean core: the labeled forms (`<-x-`, `-x->`) contain a
 * plain `->`/`<-` with a non-space either side, and one flanking character is
 * enough, so `\S+` runs (cubic on a long dash line) become a single `\S`.
 */
export const ARROW_PATTERN = /\S\s*(?:->|~>|<-|<~)\s*\S/;

/**
 * Detect whether raw content looks like a sequence diagram.
 * Used by the chart type inference logic.
 */
export function looksLikeSequence(content: string): boolean {
  if (!content) return false;
  const lines = content.split('\n');
  return lines.some((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//')) return false;
    return ARROW_PATTERN.test(trimmed);
  });
}
