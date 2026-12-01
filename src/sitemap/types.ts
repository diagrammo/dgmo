// ============================================================
// Sitemap Diagram Types
// ============================================================

import type { DgmoError } from '../diagnostics';
import type { TagGroup } from '../utils/tag-groups';
import type { ChartFrame } from '../utils/chart-frame-parse';

export interface SitemapNode {
  readonly id: string;
  readonly label: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly children: readonly SitemapNode[];
  readonly parentId: string | null;
  readonly description?: readonly string[];
  /** True for [Group Name] container nodes */
  readonly isContainer: boolean;
  readonly lineNumber: number;
  readonly color?: string;
  /**
   * Folded by source — the bare trailing `collapsed` flag or `collapsed: true`
   * (same-line or indented) on the page/container. `false` = explicit
   * `collapsed: false`; absent = no marker.
   */
  readonly collapsed?: boolean;
  /**
   * `[Group] steps` (#1861): the group's pages come in source order and draw
   * as a numbered row joined by bold arrows. Containers only.
   */
  readonly steps?: boolean;
  /**
   * Bare trailing `global` flag (#2564): every page links here (Logout, an
   * account bar). Drawn in the "On every page" box, apart from the tree.
   */
  readonly global?: boolean;
}

export interface SitemapEdge {
  readonly sourceId: string;
  readonly targetId: string;
  readonly label?: string;
  readonly lineNumber: number;
}

export type SitemapDirection = 'TB' | 'LR';

export interface ParsedSitemap {
  readonly title: string | null;
  readonly titleLineNumber: number | null;
  readonly direction: SitemapDirection;
  /** Top-level nodes (roots of the hierarchy) */
  readonly roots: readonly SitemapNode[];
  /** All cross-link edges */
  readonly edges: readonly SitemapEdge[];
  readonly tagGroups: readonly TagGroup[];
  readonly options: Readonly<Record<string, string>>;
  readonly diagnostics: readonly DgmoError[];
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly error: string | null;
}
