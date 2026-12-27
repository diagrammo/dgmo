// ============================================================
// Comparison scales — mark sets, built-in presets and the spread (#2819)
// ============================================================
//
// A scale maps values onto the marks of one set. Values with no mark word of
// their own spread over the set in declared order, worst to best:
// index = round(i / (n − 1) · (M − 1)); a lone value takes the last mark.

import { RECOGNIZED_COLOR_NAMES } from '../colors';
import type {
  ComparisonMarkSet,
  ComparisonScale,
  ComparisonScaleValue,
} from './types';
import { ownValue } from '../utils/own-key';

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

/** A built-in scale. `verdict` scales state a good and a bad, so their marks
 *  ramp red (worst) to green (best) unless the chart says `no-auto-color`;
 *  `neutral` names the no-change middle, drawn gray. `colors` gives values a
 *  colour of their own, which always draws (the status words ARE colours).
 *  Amount scales (`harvey`, `halves`) stay in the text colour. */
export interface ComparisonPreset {
  readonly set: ComparisonMarkSet;
  readonly values: readonly string[];
  readonly verdict?: boolean;
  readonly neutral?: string;
  readonly colors?: Readonly<Record<string, string>>;
}

/** `status` takes red, amber and green, then every other palette colour. */
const STATUS_VALUES: readonly string[] = [
  'red',
  'amber',
  'green',
  ...RECOGNIZED_COLOR_NAMES.filter((c) => c !== 'red' && c !== 'green'),
];

/** The built-in scales, usable without declaring them. */
export const COMPARISON_PRESETS: Readonly<Record<string, ComparisonPreset>> = {
  harvey: {
    set: 'circles',
    values: ['none', 'quarter', 'half', 'three-quarter', 'full'],
  },
  halves: { set: 'circles', values: ['none', 'half', 'full'] },
  check: { set: 'checks', values: ['no', 'partly', 'yes'], verdict: true },
  stars: {
    set: 'stars',
    values: ['1/5', '2/5', '3/5', '4/5', '5/5'],
    verdict: true,
  },
  status: {
    set: 'dots',
    values: STATUS_VALUES,
    colors: Object.fromEntries(
      STATUS_VALUES.map((v) => [v, v === 'amber' ? 'yellow' : v])
    ),
  },
  score: { set: 'numbers', values: ['1', '2', '3', '4', '5'], verdict: true },
  trend: {
    set: 'arrows',
    values: ['down', 'flat', 'up'],
    verdict: true,
    neutral: 'flat',
  },
  pugh: {
    set: 'signs',
    values: ['worse', 'same', 'better'],
    verdict: true,
    neutral: 'same',
  },
};

export const COMPARISON_PRESET_IDS = Object.keys(COMPARISON_PRESETS);

/** The built-in scale a name (any case) refers to, never an inherited key
 *  such as `constructor`. */
export function builtInPreset(name: string): ComparisonPreset | undefined {
  const id = name.toLowerCase();
  return Object.hasOwn(COMPARISON_PRESETS, id)
    ? COMPARISON_PRESETS[id]
    : undefined;
}

/** True when a scale draws a verdict preset's glyphs, built in or extended:
 *  their ramp is the preset's, and a cell-colour tag may recolour them. */
export function drawsVerdictGlyphs(scale: {
  readonly name: string;
  readonly preset: boolean;
  readonly extends?: string;
}): boolean {
  const id = scale.preset ? scale.name : scale.extends;
  return id !== undefined && !!builtInPreset(id)?.verdict;
}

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

/** A built-in scale, ready to draw. `autoColor` false (`no-auto-color`)
 *  drops the verdict ramp; a value's own colour stays. */
export function presetScale(
  id: string,
  autoColor = true
): ComparisonScale | undefined {
  const p = ownValue(COMPARISON_PRESETS, id);
  if (!p) return undefined;
  const colored = autoColor && !!p.verdict;
  const { values } = spreadScale(
    p.set,
    p.values.map((value) => {
      const color = ownValue(p.colors, value);
      return { value, ...(color !== undefined && { color }), lineNumber: 0 };
    }),
    colored
  );
  return {
    name: id,
    set: p.set,
    values: values.map((v) =>
      colored && v.value === p.neutral ? { ...v, neutral: true } : v
    ),
    preset: true,
    lineNumber: 0,
  };
}
