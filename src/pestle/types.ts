import type { DgmoError } from '../diagnostics';
import type { ChartFrame } from '../utils/chart-frame-parse';

/** The section keywords, in drawing order: PESTLE, then ethical, demographic. */
export type PestleSectionKey =
  | 'political'
  | 'economic'
  | 'social'
  | 'technological'
  | 'legal'
  | 'environmental'
  | 'ethical'
  | 'demographic';

/** `+` an opportunity, `-` a threat, no prefix neutral. */
export type PestleDirection = 'opportunity' | 'threat' | 'neutral';

/** `when:` — how soon the factor bites. */
export type PestleWhen = 'now' | '1-3y' | '3-5y';

/** `trend:` — as `tech-radar`'s blips. */
export type PestleTrend = 'new' | 'up' | 'down' | 'stable';

/** The views `view:` names. `grid`, `matrix`, `radar` and `swot` draw; `ranked` draws the grid. */
export type PestleView = 'grid' | 'matrix' | 'radar' | 'swot' | 'ranked';

export interface PestleFactor {
  readonly id: string;
  readonly text: string;
  readonly direction: PestleDirection;
  /** 1–3, from `impact: low|medium|high` or `impact: 1|2|3`. */
  readonly impact: number | null;
  /** 1–3, from `likely: low|medium|high` or `likely: 1|2|3`. */
  readonly likely: number | null;
  /** impact × likely (1–9); null unless both are given. */
  readonly score: number | null;
  readonly when: PestleWhen | null;
  readonly trend: PestleTrend | null;
  /** Indented lines under the factor. */
  readonly notes: readonly string[];
  readonly sectionKey: PestleSectionKey;
  /** Source order across the whole chart, from 0. */
  readonly order: number;
  readonly lineNumber: number;
  readonly endLineNumber: number;
}

export interface PestleSection {
  readonly key: PestleSectionKey;
  readonly label: string;
  readonly color: string;
  /** Source order. The renderer sorts by score. */
  readonly factors: readonly PestleFactor[];
  readonly lineNumber: number;
}

export interface ParsedPestle {
  readonly type: 'pestle';
  /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
  readonly frame?: ChartFrame;
  readonly title?: string;
  readonly titleLineNumber?: number;
  readonly view: PestleView;
  /** PEST, STEEP, PESTLE, STEEPLE, STEEPLED — or the sections' initials. */
  readonly acronym: string;
  /** Only the sections the source wrote, in drawing order. */
  readonly sections: readonly PestleSection[];
  readonly options: Readonly<Record<string, string>>;
  readonly diagnostics: readonly DgmoError[];
  readonly error: string | null;
}
