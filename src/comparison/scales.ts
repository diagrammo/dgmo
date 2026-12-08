// ============================================================
// Comparison scales — mark sets, built-in presets and the spread (#2819)
// ============================================================
//
// A scale maps values onto the marks of one set. Values with no mark word of
// their own spread over the set in declared order, worst to best:
// index = round(i / (n − 1) · (M − 1)); a lone value takes the last mark.

import type {
  ComparisonMarkSet,
  ComparisonScale,
  ComparisonScaleValue,
} from './types';

/** Each set's mark words, worst to best. */
export const COMPARISON_MARK_SETS: Readonly<
  Record<ComparisonMarkSet, readonly string[]>
> = {
  circles: ['empty', 'quarter', 'half', 'three-quarter', 'full'],
  checks: ['cross', 'tilde', 'check'],
  stars: ['1', '2', '3', '4', '5'],
  dots: ['dot'],
  numbers: ['1', '2', '3', '4', '5'],
  arrows: ['down', 'flat', 'up'],
  signs: ['minus', 'same', 'plus'],
};

export const COMPARISON_MARK_SET_NAMES = Object.keys(
  COMPARISON_MARK_SETS
) as ComparisonMarkSet[];

export function isMarkSet(word: string): word is ComparisonMarkSet {
  return Object.prototype.hasOwnProperty.call(COMPARISON_MARK_SETS, word);
}

/** The built-in scales, usable without declaring them. */
export const COMPARISON_PRESETS: Readonly<
  Record<
    string,
    { readonly set: ComparisonMarkSet; readonly values: readonly string[] }
  >
> = {
  harvey: {
    set: 'circles',
    values: ['none', 'quarter', 'half', 'three-quarter', 'full'],
  },
  halves: { set: 'circles', values: ['none', 'half', 'full'] },
  check: { set: 'checks', values: ['no', 'partly', 'yes'] },
  stars: { set: 'stars', values: ['1/5', '2/5', '3/5', '4/5', '5/5'] },
  status: { set: 'dots', values: ['red', 'amber', 'green'] },
  score: { set: 'numbers', values: ['1', '2', '3', '4', '5'] },
  trend: { set: 'arrows', values: ['down', 'flat', 'up'] },
  pugh: { set: 'signs', values: ['worse', 'same', 'better'] },
};

export const COMPARISON_PRESET_IDS = Object.keys(COMPARISON_PRESETS);

/** The scale used when neither `scale` nor a declared scale names one. */
export const DEFAULT_COMPARISON_SCALE = 'harvey';

/** A value as authored, before the spread gives it a mark. */
export interface RawScaleValue {
  readonly value: string;
  readonly mark?: string;
  readonly color?: string;
  readonly lineNumber: number;
}

export interface SpreadResult {
  readonly values: ComparisonScaleValue[];
  /** n > M: some spread values share a mark. */
  readonly overfull: boolean;
  /** The spread skips marks unevenly. */
  readonly uneven: boolean;
  /** How many values took part in the spread. */
  readonly spreadCount: number;
}

/**
 * Give every value its mark and colour. `colored` (or the `dots` set) ramps
 * the values with no colour of their own from red to green.
 */
export function spreadScale(
  set: ComparisonMarkSet,
  raw: readonly RawScaleValue[],
  colored: boolean
): SpreadResult {
  const marks = COMPARISON_MARK_SETS[set];
  const m = marks.length;
  const spread = raw.filter((v) => v.mark === undefined);
  const n = spread.length;
  const ramped = colored || set === 'dots';
  let k = 0;
  const values = raw.map((v): ComparisonScaleValue => {
    let mark: string;
    let pos: number;
    if (v.mark !== undefined) {
      mark = v.mark;
      const at = marks.indexOf(mark);
      pos = m > 1 ? at / (m - 1) : 1;
    } else {
      const i = k++;
      const index = n === 1 ? m - 1 : Math.round((i / (n - 1)) * (m - 1));
      mark = marks[index]!;
      pos = n === 1 ? 1 : i / (n - 1);
    }
    return {
      value: v.value,
      mark,
      ...(v.color !== undefined && { color: v.color }),
      ...(v.color === undefined && ramped && { ramp: pos }),
      lineNumber: v.lineNumber,
    };
  });
  // `dots` has one mark by design: its values share it and colour tells
  // them apart, so it never reports a repeat.
  const overfull = set !== 'dots' && n > m;
  const uneven = !overfull && m > 1 && n > 1 && (m - 1) % (n - 1) !== 0;
  return { values, overfull, uneven, spreadCount: n };
}

/** A built-in scale, ready to draw. */
export function presetScale(id: string): ComparisonScale | undefined {
  const p = COMPARISON_PRESETS[id];
  if (!p) return undefined;
  const { values } = spreadScale(
    p.set,
    p.values.map((value) => ({ value, lineNumber: 0 })),
    false
  );
  return { name: id, set: p.set, values, preset: true, lineNumber: 0 };
}
