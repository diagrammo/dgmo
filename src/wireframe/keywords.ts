// Wireframe keyword sets, data only. They live apart from the parser so that
// `completion-registry.ts`, a light entry, reads them without reaching the
// parser's imports (tests/light-entries-stay-light.test.ts, #3514).

/** Keywords that only make sense on groups — force group interpretation (EC1).
 *  Editor completion drops them for non-group elements. */
export const GROUP_ONLY_METADATA = new Set([
  'horizontal',
  'scrollable',
  'collapsed',
]);

/** Recognized state keywords for pipe metadata. Editor completion consumes
 *  the closed set directly instead of hand-copying it (one-oracle). */
export const STATE_KEYWORDS = new Set([
  'disabled',
  'active',
  'selected',
  'empty',
  'ghost',
  'destructive',
  'success',
  'warning',
  'info',
  'scrollable',
  'collapsed',
  'toggle',
  'password',
  'textarea',
  'horizontal',
  'primary',
]);
