import {
  REGISTRY_DIRECTIVE_TOKENS,
  REGISTRY_CONTROL_TOKENS,
  REGISTRY_STATUS_TOKENS,
  REGISTRY_MODIFIER_TOKENS,
} from '../directives-registry';
import { CHART_TYPE_IDS } from '../chart-types';

/**
 * All supported DGMO chart types.
 *
 * Derived from `chart-types.ts` — the same de-duplication already done for
 * DIRECTIVE/CONTROL/STATUS/MODIFIER below, which this list was left out of.
 * Internal types stay in: `live-link` must still highlight when one is open,
 * even though no picker offers it.
 */
export const CHART_TYPES: ReadonlySet<string> = new Set(CHART_TYPE_IDS);

/** Metadata keys recognized across chart types. */
export const METADATA_KEYS = new Set([
  'title',
  'series',
  // Bar layout headers + pie/line directives (consolidation #23–#26)
  'stack',
  'group',
  'mirror',
  'hole',
  'waffle',
  'sort',
  'other-below',
  'fill',
  'layout',
  'orientation',
  'y-right-axis',
  'size-label',
  'x',
  'columns',
  'rows',
  'labels',
  'rotate',
  'max',
  'size',
  'word-size',
  'order',
  'sort',
  'scale',
  'values',
  'notation',
  'x-axis',
  'y-axis',
  // Quadrant + SWOT end labels (#3460)
  'x-labels',
  'y-labels',
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
  // Tech-radar pipe metadata
  'quadrant',
  'ring',
  'trend',
  // Map (§24B) reserved metadata keys
  'value',
  'label',
  'style',
  // Treemap color-by-value metric key
  'heat',
]);

/** Tag declaration keyword. */
export const TAG_KEYWORD = 'tag';

// The four specializer-read keyword sets below are now sourced entirely from
// directives-registry.ts (the single declaration site). Each is a thin spread
// of that registry's category contribution; add or change vocabulary in the
// registry, not here. tests/highlight-coverage.test.ts asserts these sets
// equal the registry contributions exactly (no drift) and pins a full
// inventory snapshot.

/** Directive keywords — commands that configure chart behavior. */
export const DIRECTIVE_KEYWORDS = new Set([...REGISTRY_DIRECTIVE_TOKENS]);

/** Control flow keywords — structural blocks + wireframe element leaders. */
export const CONTROL_KEYWORDS = new Set([...REGISTRY_CONTROL_TOKENS]);

/**
 * Status keywords — kanban. (Tech-radar trend values `new`/`up`/`down`/`stable`
 * are intentionally absent — they collide with common English prose; the
 * tech-radar parser validates them explicitly and completion still suggests
 * them in trend-value position.)
 */
export const STATUS_KEYWORDS = new Set([...REGISTRY_STATUS_TOKENS]);

/** Modifier keywords — adjust declarations (incl. ER column types/modifiers). */
export const MODIFIER_KEYWORDS = new Set([...REGISTRY_MODIFIER_TOKENS]);
