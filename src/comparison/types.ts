import type { DgmoError } from '../diagnostics';
import type { ChartFrame } from '../utils/chart-frame-parse';
import type { TagGroup } from '../utils/tag-groups';

/** The seven mark sets a scale draws with (`tag … marks <set>`). */
export type ComparisonMarkSet =
  'circles' | 'checks' | 'stars' | 'dots' | 'numbers' | 'arrows' | 'signs';

/** One value of a scale: its label, the mark it draws and its colour. */
export interface ComparisonScaleValue {
  readonly value: string;
  /** A mark word of the scale's set (`half`, `check`, `3`). */
  readonly mark: string;
  /** An authored colour NAME, resolved against the palette when drawn. */
  readonly color?: string;
  /** The ramp position, 0 (red) to 1 (green), for a coloured scale value
   *  with no colour of its own. Absent: the mark draws in the ink colour. */
  readonly ramp?: number;
  /** A verdict preset's no-change middle (`flat`, `same`): drawn gray, not
   *  on the ramp. */
  readonly neutral?: boolean;
  readonly lineNumber: number;
}

/** A scale: a declared `tag … marks <set>` group, or a built-in preset. */
export interface ComparisonScale {
  /** The preset id, or the tag group's name. */
  readonly name: string;
  readonly alias?: string;
  readonly set: ComparisonMarkSet;
  readonly values: readonly ComparisonScaleValue[];
  readonly preset: boolean;
  /** The built-in scale a declared one of the same name extends (#2917). */
  readonly extends?: string;
  /** 0 for a preset. */
  readonly lineNumber: number;
}

export type ComparisonDirection = 'lower-better' | 'higher-better';

export interface ComparisonCriterion {
  readonly name: string;
  /** Name of the row's scale (key into `ParsedComparison.scales`). */
  readonly scale: string;
  readonly direction?: ComparisonDirection;
  /** Index into `ParsedComparison.groups`, when indented under a `[Group]`. */
  readonly group?: number;
  readonly lineNumber: number;
}

export interface ComparisonGroup {
  readonly name: string;
  /** An authored colour NAME, resolved when drawn. */
  readonly color?: string;
  /** `[Group] … collapsed`: the group starts folded to its band (#2875). */
  readonly collapsed?: boolean;
  readonly lineNumber: number;
}

/** What one cell holds. */
export type ComparisonCellValue =
  | { readonly kind: 'mark'; readonly value: string }
  | {
      readonly kind: 'number';
      readonly value: number;
      /** The text as written, drawn as is. */
      readonly raw: string;
      /** Currency symbol plus suffix, whitespace removed (`$`, `%`, `/mo`). */
      readonly unit: string;
    }
  | { readonly kind: 'text'; readonly text: string };

export interface ComparisonCell {
  readonly criterion: number;
  readonly value: ComparisonCellValue;
  /** The note lines indented under the cell line, as written. */
  readonly note: readonly string[];
  /** Cell-colour tag values: group key (`tagAttrKey`) → value. */
  readonly tags: Readonly<Record<string, string>>;
  readonly lineNumber: number;
}

export interface ComparisonOption {
  readonly name: string;
  readonly cells: readonly ComparisonCell[];
  readonly lineNumber: number;
}

export interface ParsedComparison {
  readonly type: 'comparison';
  /** `subtitle`, `footnote`, `align` … (#1827). */
  readonly frame?: ChartFrame;
  readonly title?: string;
  readonly titleLineNumber?: number;
  /** `direction-tb`: options down the side, criteria across the top. */
  readonly direction: 'lr' | 'tb';
  /** The chart-default scale's name. */
  readonly defaultScale: string;
  /** Every scale a row uses or the source declares, by name. */
  readonly scales: Readonly<Record<string, ComparisonScale>>;
  /** Tag groups with no `marks`: they tint cells. */
  readonly tagGroups: readonly TagGroup[];
  readonly groups: readonly ComparisonGroup[];
  readonly criteria: readonly ComparisonCriterion[];
  readonly options: readonly ComparisonOption[];
  /** Index of the `highlight` option. */
  readonly highlight?: number;
  /** The colour word on that option's `highlight` line, if any. */
  readonly highlightColor?: string;
  /** Header options as read (`no-legend`, `active-tag`, `no-title`). */
  readonly settings: Readonly<Record<string, string>>;
  readonly diagnostics: readonly DgmoError[];
  readonly error: string | null;
}
