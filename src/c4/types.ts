// ============================================================
// C4 Architecture Diagram — Types
// ============================================================

import type { ChartFrame } from '../utils/chart-frame-parse';
import type { TagGroup, TagEntry } from '../utils/tag-groups';
import type { DgmoError } from '../diagnostics';

/** @deprecated Use `TagEntry` from `utils/tag-groups` */
export type C4TagEntry = TagEntry;
/** @deprecated Use `TagGroup` from `utils/tag-groups` */
export type C4TagGroup = TagGroup;

// ── String unions ────────────────────────────────────────────

export type C4ElementType = 'person' | 'system' | 'container' | 'component';

export type C4Shape =
  'default' | 'database' | 'cache' | 'queue' | 'cloud' | 'external';

export type C4ArrowType = 'sync' | 'async';

// ── Relationships ────────────────────────────────────────────

export interface C4Relationship {
  readonly target: string;
  readonly label?: string;
  readonly technology?: string;
  readonly arrowType: C4ArrowType;
  readonly lineNumber: number;
}

// ── Groups ───────────────────────────────────────────────────

export interface C4Group {
  readonly name: string;
  readonly children: readonly C4Element[];
  /**
   * Authored collapse marker (§1.8, decision #48): bare trailing
   * `collapsed` flag on the `[Group]` line.
   * Parsed and exposed for consumers; the c4 layout does not yet fold
   * group boundaries.
   */
  readonly collapsed?: boolean;
  /**
   * §1.4 same-line tag metadata authored on the boundary line itself
   * (`[Backend] s: Red`), present only when the author wrote some. Resolved
   * by the renderer through `resolveTagColor(..., isContainer: true)`, so a
   * boundary tints only on an explicit value and never inherits the tag
   * group's `defaultValue`.
   */
  readonly metadata?: Readonly<Record<string, string>>;
  /** The colour word after `]`, resolved (§1.8, #3470); a tag value wins. */
  readonly color?: string;
  readonly lineNumber: number;
}

// ── Elements ─────────────────────────────────────────────────

export interface C4Element {
  readonly name: string;
  readonly type: C4ElementType;
  readonly shape: C4Shape;
  readonly metadata: Readonly<Record<string, string>>;
  readonly description?: readonly string[];
  readonly children: readonly C4Element[];
  readonly groups: readonly C4Group[];
  readonly relationships: readonly C4Relationship[];
  readonly importPath?: string;
  readonly lineNumber: number;
  readonly sectionHeader?: 'containers' | 'components';
  readonly sectionHeaderLineNumber?: number;
}

// ── Deployment ───────────────────────────────────────────────

export interface C4DeploymentNode {
  readonly name: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly shape: C4Shape;
  readonly children: readonly C4DeploymentNode[];
  readonly containerRefs: readonly string[];
  readonly lineNumber: number;
}

// ── Parsed result ────────────────────────────────────────────

/** The four C4 zoom levels a view can show. */
export type C4Level = 'context' | 'containers' | 'components' | 'deployment';

/**
 * The level a static render draws, from the `level` option (#2328). Names are
 * resolved against the parsed elements, so `system` / `container` carry the
 * declared spelling. An unresolvable `level` falls back to context and leaves
 * a warning in `diagnostics`.
 */
export interface C4LevelView {
  readonly level: C4Level;
  readonly system?: string;
  readonly container?: string;
}

export interface ParsedC4 {
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  readonly options: Readonly<Record<string, string>>;
  /**
   * Resolved layout direction (§8.7). `direction-lr` / `direction-tb` are a
   * mutually-exclusive boolean pair (§1.9, last one wins). Defaults to 'TB',
   * which is the orientation C4 views have always rendered.
   */
  readonly direction: 'LR' | 'TB';
  /** Resolved `level` option; `{ level: 'context' }` when absent (#2328). */
  readonly level: C4LevelView;
  readonly tagGroups: readonly TagGroup[];
  readonly elements: readonly C4Element[];
  readonly relationships: readonly C4Relationship[];
  readonly deployment: readonly C4DeploymentNode[];
  readonly diagnostics: readonly DgmoError[];
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly error: string | null;
}
