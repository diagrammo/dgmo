import { describe, expect, it } from 'vitest';
import {
  parseComparison,
  parseComparisonNumber,
} from '../src/comparison/parser';
import { spreadScale } from '../src/comparison/scales';
import { validate } from '../src/index';
import { measureGrowth } from './perf-helpers';

const codes = (src: string) =>
  parseComparison(src).diagnostics.map((d) => d.code);

const BASE = `comparison Vendors
criteria
  Speed
  Cost now
  Cost later
`;

describe('comparison parser', () => {
  it('reads criteria, options, cells and notes', () => {
    const p = parseComparison(`${BASE}
Alpha
  Speed: full
    Fast on our
    biggest table
  Cost now: $3,800
  Cost later: next year
Beta
  highlight
  Speed: half
`);
    expect(p.error).toBeNull();
    expect(p.diagnostics).toEqual([]);
    expect(p.criteria.map((c) => c.name)).toEqual([
      'Speed',
      'Cost now',
      'Cost later',
    ]);
    expect(p.options.map((o) => o.name)).toEqual(['Alpha', 'Beta']);
    expect(p.highlight).toBe(1);
    const [speed, now, later] = p.options[0]!.cells;
    expect(speed!.value).toEqual({ kind: 'mark', value: 'full' });
    expect(speed!.note).toEqual(['Fast on our', 'biggest table']);
    expect(now!.value).toEqual({
      kind: 'number',
      value: 3800,
      raw: '$3,800',
      unit: '$',
    });
    expect(later!.value).toEqual({ kind: 'text', text: 'next year' });
  });

  it('defaults to harvey, then the first declared scale, then `scale`', () => {
    expect(parseComparison(`${BASE}\nA\n  Speed: full`).defaultScale).toBe(
      'harvey'
    );
    const declared = `comparison V\ntag Fit marks checks\n  Gap\n  Meets\ncriteria\n  Speed\n\nA\n  Speed: Meets`;
    expect(parseComparison(declared).defaultScale).toBe('Fit');
    expect(
      parseComparison(declared.replace('criteria', 'scale stars\ncriteria'))
        .defaultScale
    ).toBe('stars');
  });

  it('peels `marks <set> [colored]` off a tag line, leaving a tag group without', () => {
    const p = parseComparison(`comparison V
tag Effort as e marks stars colored
  Hard
  Easy
tag Risk as r
  Low green
  High red
criteria
  Setup  scale: e

A
  Setup: Easy, r: High
`);
    expect(p.scales['Effort']).toMatchObject({ alias: 'e', set: 'stars' });
    expect(p.scales['Effort']!.values.map((v) => [v.mark, v.ramp])).toEqual([
      ['1', 0],
      ['5', 1],
    ]);
    expect(p.tagGroups.map((g) => g.name)).toEqual(['Risk']);
    expect(p.criteria[0]!.scale).toBe('Effort');
    expect(p.options[0]!.cells[0]!.tags).toEqual({ risk: 'High' });
    expect(p.diagnostics).toEqual([]);
  });

  it('peels `marks` the same after a long whitespace run (#2878)', () => {
    const src = (gap: string, tail: string) => `comparison V
tag Effort as e${gap}marks${tail}
  Hard
  Easy
criteria
  Setup  scale: e

A
  Setup: Easy
`;
    for (const [gap, tail] of [
      [' '.repeat(500), ' stars colored'],
      [' '.repeat(500), ' stars'],
      [' '.repeat(500), ''],
      ['\t  \t', '   stars   colored'],
    ] as const) {
      const plain = parseComparison(
        src(' ', tail.trim() && ` ${tail.trim().replace(/\s+/g, ' ')}`)
      );
      const p = parseComparison(src(gap, tail));
      expect(p.scales['Effort']).toEqual(plain.scales['Effort']);
      expect(p.scales['Effort']).toBeDefined();
      expect(p.tagGroups).toEqual([]);
      expect(p.diagnostics).toEqual(plain.diagnostics);
    }
  });

  it('reads a tag line with a long whitespace run in linear time (#2878)', () => {
    const limit = 1.5;
    const exponent = measureGrowth({
      small: 1000,
      large: 4000,
      prepare: (n) =>
        `comparison V\ntag Fit${' '.repeat(n)}Gap\n  Low\ncriteria\n  Speed\n\nA\n  Speed: 1`,
      run: (src) => parseComparison(src),
      limit,
    });
    expect(exponent).toBeLessThan(limit);
  });

  it('gives an explicit mark word and colour their own place', () => {
    const p = parseComparison(`comparison V
tag Status marks circles
  Not started  gray
  In progress
  Done  green full
criteria
  Build

A
  Build: Done
`);
    const v = p.scales['Status']!.values;
    expect(v.map((x) => [x.value, x.mark, x.color])).toEqual([
      ['Not started', 'empty', 'gray'],
      ['In progress', 'full', undefined],
      ['Done', 'full', 'green'],
    ]);
  });

  it('matches a cell to a criterion by a unique prefix', () => {
    const p = parseComparison(`${BASE}\nA\n  spe: full\n  Cost l: half`);
    expect(p.options[0]!.cells.map((c) => c.criterion)).toEqual([0, 2]);
  });

  it('reads a quoted value as text, even when it is a scale value', () => {
    const p = parseComparison(`${BASE}\nA\n  Speed: "full"`);
    expect(p.options[0]!.cells[0]!.value).toEqual({
      kind: 'text',
      text: 'full',
    });
  });

  it('reports every diagnostic the spec names', () => {
    expect(codes(`${BASE}scale harvy\n\nA\n  Speed: full`)).toContain(
      'W_COMPARISON_UNKNOWN_SCALE'
    );
    expect(
      codes(`comparison V\ncriteria\n  Speed  scale: stras\n\nA\n  Speed: 1/5`)
    ).toContain('W_COMPARISON_UNKNOWN_ROW_SCALE');
    expect(
      codes(
        `comparison V\ntag Fit marks checks\n  Gap full\n  Meets\ncriteria\n  Speed\n\nA\n  Speed: Meets`
      )
    ).toContain('W_COMPARISON_MARK_NOT_IN_SET');
    expect(
      codes(
        `comparison V\ntag Fit marks checks\n  A\n  B\n  C\n  D\ncriteria\n  Speed\n\nA\n  Speed: A`
      )
    ).toContain('W_COMPARISON_MORE_VALUES_THAN_MARKS');
    expect(
      codes(
        `comparison V\ntag Fit marks circles\n  A\n  B\n  C\n  D\ncriteria\n  Speed\n\nA\n  Speed: A`
      )
    ).toContain('W_COMPARISON_UNEVEN_SPREAD');
    expect(
      codes(
        `comparison V\ntag Fit marks tickz\n  A\ncriteria\n  Speed\n\nA\n  Speed: A`
      )
    ).toContain('W_COMPARISON_UNKNOWN_MARK_SET');
    expect(codes(`${BASE}\nA\n  Speed: yes`)).toContain(
      'W_COMPARISON_OTHER_SCALE_VALUE'
    );
    expect(codes(`${BASE}\nA\n  Sped: full`)).toContain(
      'E_COMPARISON_UNKNOWN_CRITERION'
    );
    expect(codes(`${BASE}\nA\n  Cost: full`)).toContain(
      'E_COMPARISON_AMBIGUOUS_CRITERION'
    );
    expect(codes(`${BASE}\nA\n  Speed: full\n  Speed: half`)).toContain(
      'W_COMPARISON_DUPLICATE_CELL'
    );
    expect(
      codes(
        `${BASE}\nA\n  highlight\n  Speed: full\nB\n  highlight\n  Speed: half`
      )
    ).toContain('W_COMPARISON_SECOND_HIGHLIGHT');
    expect(
      codes(
        `comparison V\ncriteria\n  Cost  lower-better\n\nA\n  Cost: $3\nB\n  Cost: 4 EUR`
      )
    ).toContain('W_COMPARISON_MIXED_UNITS');
    expect(
      codes(
        `comparison V\ntag Risk as r\n  Low green\ncriteria\n  Speed\n\nA\n  Speed: full, r: Lo`
      )
    ).toContain('W_COMPARISON_UNKNOWN_TAG');
    expect(codes(`comparison V\n\nA\n  Speed: full`)).toContain(
      'E_COMPARISON_NO_CRITERIA'
    );
    expect(codes(`comparison V\ncriteria\n  Speed`)).toContain(
      'E_COMPARISON_NO_OPTIONS'
    );
    expect(
      codes(
        `comparison V\nEarly\n${BASE.split('\n').slice(1).join('\n')}\nA\n  Speed: full`
      )
    ).toContain('E_COMPARISON_OPTION_BEFORE_CRITERIA');
  });

  it('takes the highlight as an indented line, with an optional colour', () => {
    const p = parseComparison(
      `${BASE}\nAlpha\n  Speed: full\nBeta\n  highlight teal\n  Speed: half`
    );
    expect(p.diagnostics).toEqual([]);
    expect(p.highlight).toBe(1);
    expect(p.highlightColor).toBe('teal');
    // A name ending in "highlight" is a name, read whole.
    const named = parseComparison(`${BASE}\nHair highlight\n  Speed: full`);
    expect(named.options[0]!.name).toBe('Hair highlight');
    expect(named.highlight).toBeUndefined();
    // Anything but a colour warns, and the column is still filled.
    const bad = parseComparison(
      `${BASE}\nA\n  highlight bright\n  Speed: full`
    );
    expect(bad.highlight).toBe(0);
    expect(bad.highlightColor).toBeUndefined();
    expect(bad.diagnostics.map((d) => d.code)).toContain(
      'W_COMPARISON_HIGHLIGHT_ARG'
    );
  });

  it('draws despite a bad cell: only a missing table is fatal', () => {
    expect(parseComparison(`${BASE}\nA\n  Sped: full`).error).toBeNull();
    expect(
      parseComparison(`comparison V\ncriteria\n  Speed`).error
    ).not.toBeNull();
  });

  it('reaches validate() through the registry', () => {
    const { diagnostics } = validate(`${BASE}\nA\n  Speed: yes`);
    expect(diagnostics.map((d) => d.code)).toContain(
      'W_COMPARISON_OTHER_SCALE_VALUE'
    );
  });
});

describe('comparison numbers', () => {
  it.each([
    ['$3,800', 3800, '$'],
    ['-12%', -12, '%'],
    ['1_200/mo', 1200, '/mo'],
    ['€2.5 k', 2.5, '€k'],
  ])('%s', (text, value, unit) => {
    expect(parseComparisonNumber(text)).toMatchObject({ value, unit });
  });
  it('is not a number without a leading digit', () => {
    expect(parseComparisonNumber('next year')).toBeNull();
  });
});

describe('the spread', () => {
  const raw = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ value: `v${i}`, lineNumber: 1 }));
  it('maps n values onto the set by round(i/(n-1)·(M-1))', () => {
    expect(
      spreadScale('circles', raw(4), false).values.map((v) => v.mark)
    ).toEqual(['empty', 'quarter', 'three-quarter', 'full']);
    expect(
      spreadScale('circles', raw(3), false).values.map((v) => v.mark)
    ).toEqual(['empty', 'half', 'full']);
  });
  it('gives a lone value the last mark', () => {
    expect(spreadScale('checks', raw(1), false).values[0]!.mark).toBe('check');
  });
  it('flags uneven and overfull spreads, but never a dots scale', () => {
    expect(spreadScale('circles', raw(4), false).uneven).toBe(true);
    expect(spreadScale('circles', raw(3), false).uneven).toBe(false);
    expect(spreadScale('checks', raw(4), false).overfull).toBe(true);
    const dots = spreadScale('dots', raw(3), false);
    expect([dots.overfull, dots.uneven]).toEqual([false, false]);
    expect(dots.values.map((v) => v.ramp)).toEqual([0, 0.5, 1]);
  });
});

describe('automatic colour (#2872, #2873, #2874)', () => {
  const chart = (scale: string, extra = '') =>
    parseComparison(
      `comparison V\n${extra}scale ${scale}\ncriteria\n  One\n\nA\n  One: x`
    );

  it('ramps the verdict presets red to green, with a gray no-change middle', () => {
    for (const id of ['check', 'stars', 'score', 'trend', 'pugh']) {
      const values = chart(id).scales[id]!.values;
      expect(values[0]!.ramp, id).toBe(0);
      expect(values[values.length - 1]!.ramp, id).toBe(1);
    }
    expect(
      chart('trend').scales['trend']!.values.map((v) => !!v.neutral)
    ).toEqual([false, true, false]);
    expect(
      chart('pugh').scales['pugh']!.values.map((v) => !!v.neutral)
    ).toEqual([false, true, false]);
    // `partly` is a half yes, not no change: it stays on the ramp (yellow).
    expect(chart('check').scales['check']!.values[1]).toMatchObject({
      ramp: 0.5,
    });
  });

  it('leaves the amount presets in the text colour', () => {
    for (const id of ['harvey', 'halves'])
      expect(
        chart(id).scales[id]!.values.every(
          (v) => v.ramp === undefined && v.color === undefined
        ),
        id
      ).toBe(true);
  });

  it('no-auto-color drops preset and `colored` ramps, keeps written colours', () => {
    const p = parseComparison(`comparison V
no-auto-color
tag Effort marks stars colored
  Hard
  Easy
tag Trend-own marks arrows
  down red
  up green
criteria
  One  scale: trend
  Two  scale: Effort
  Three  scale: Trend-own
  Four  scale: status

A
  One: up
  Two: Easy
  Three: up
  Four: orange
`);
    expect(p.diagnostics).toEqual([]);
    expect(p.settings['no-auto-color']).toBe('on');
    for (const name of ['trend', 'Effort'])
      expect(
        p.scales[name]!.values.every((v) => v.ramp === undefined && !v.neutral),
        name
      ).toBe(true);
    expect(p.scales['Trend-own']!.values.map((v) => v.color)).toEqual([
      'red',
      'green',
    ]);
    expect(
      p.scales['status']!.values.find((v) => v.value === 'orange')!.color
    ).toBe('orange');
  });

  it('status takes every palette colour as a value, and keeps amber', () => {
    const p = parseComparison(`comparison V
scale status
criteria
  Health
  Load
  Open

A
  Health: orange
  Load: amber
  Open: 2
B
  Health: purple
  Load: "on hold"
`);
    expect(p.diagnostics).toEqual([]);
    const [health, load, open] = p.options[0]!.cells;
    expect(health!.value).toEqual({ kind: 'mark', value: 'orange' });
    expect(load!.value).toEqual({ kind: 'mark', value: 'amber' });
    expect(open!.value.kind).toBe('number');
    const values = p.scales['status']!.values;
    expect(values.find((v) => v.value === 'amber')!.color).toBe('yellow');
    expect(values.find((v) => v.value === 'purple')!.color).toBe('purple');
  });

  it('warns on a status cell that is no colour, pointing at `tag … marks`', () => {
    const p = parseComparison(`comparison V
scale status
criteria
  Health

A
  Health: blocked
`);
    expect(p.diagnostics.map((d) => d.code)).toEqual([
      'W_COMPARISON_NOT_A_STATUS',
    ]);
    expect(p.diagnostics[0]!.message).toContain('blocked');
    expect(p.options[0]!.cells[0]!.value).toEqual({
      kind: 'text',
      text: 'blocked',
    });
    // Free text in any other row stays quiet.
    expect(
      codes(`comparison V\ncriteria\n  Ships\n\nA\n  Ships: this week`)
    ).toEqual([]);
  });

  it('a declared scale takes every palette colour on its values', () => {
    const p = parseComparison(`comparison V
tag Work marks dots
  Not started gray
  Blocked red
  In progress orange
  Done green
  Review purple
  Shipped teal
criteria
  Build

A
  Build: In progress
`);
    expect(p.diagnostics).toEqual([]);
    expect(p.scales['Work']!.values.map((v) => v.color)).toEqual([
      'gray',
      'red',
      'orange',
      'green',
      'purple',
      'teal',
    ]);
  });
});

describe('a tag group named like a built-in scale extends it (#2917)', () => {
  const scaleOf = (src: string, name: string) =>
    parseComparison(src).scales[name]!;

  it('adds new values, overrides a listed one and keeps the rest', () => {
    const p = parseComparison(`comparison Service health
tag Status marks
  Blocked purple
  amber orange
criteria
  Error rate  scale: status

A
  Error rate: blocked
B
  Error rate: amber
C
  Error rate: green
`);
    expect(p.diagnostics).toEqual([]);
    const s = p.scales['Status']!;
    expect(s.set).toBe('dots');
    const byValue = Object.fromEntries(s.values.map((v) => [v.value, v]));
    // Added after the built-in values, in its own colour.
    expect(s.values.at(-1)).toMatchObject({
      value: 'Blocked',
      color: 'purple',
    });
    // Overridden in place: same position, the author's colour.
    expect(s.values.findIndex((v) => v.value === 'amber')).toBe(1);
    expect(byValue['amber']).toMatchObject({ mark: 'dot', color: 'orange' });
    // Kept: the rest of the built-in values, colours and all.
    expect(byValue['green']).toMatchObject({ mark: 'dot', color: 'green' });
    expect(byValue['red']).toMatchObject({ color: 'red' });
    expect(s.values.length).toBe(
      parseComparison(
        `comparison V\nscale status\ncriteria\n  One\n\nA\n  One: red`
      ).scales['status']!.values.length + 1
    );
    expect(p.options.map((o) => o.cells[0]!.value)).toEqual([
      { kind: 'mark', value: 'Blocked' },
      { kind: 'mark', value: 'amber' },
      { kind: 'mark', value: 'green' },
    ]);
  });

  it('keeps a verdict preset ramped, its middle gray, a new value placed by its mark', () => {
    const s = scaleOf(
      `comparison Q4
tag Trend marks arrows
  up blue
  sideways flat
criteria
  Weekly  scale: trend

A
  Weekly: sideways
`,
      'Trend'
    );
    expect(s.values.map((v) => [v.value, v.mark])).toEqual([
      ['down', 'down'],
      ['flat', 'flat'],
      ['up', 'up'],
      ['sideways', 'flat'],
    ]);
    expect(s.values[0]).toMatchObject({ ramp: 0 });
    expect(s.values[1]).toMatchObject({ ramp: 0.5, neutral: true });
    expect(s.values[2]).toMatchObject({ color: 'blue' });
    expect(s.values[2]!.ramp).toBeUndefined();
    expect(s.values[3]).toMatchObject({ ramp: 0.5 });
    expect(s.values[3]!.neutral).toBeUndefined();
  });

  it('a bare `marks` takes the built-in set without a warning; another set replaces it', () => {
    expect(
      codes(
        `comparison V\ntag Score marks\n  6\ncriteria\n  One  scale: score\n\nA\n  One: 6`
      )
    ).toEqual([]);
    const replaced = scaleOf(
      `comparison V
tag Score marks circles
  Low
  High
criteria
  One  scale: score

A
  One: High
`,
      'Score'
    );
    expect(replaced.set).toBe('circles');
    expect(replaced.values.map((v) => v.value)).toEqual(['Low', 'High']);
  });

  it('no-auto-color drops the ramp from an extended verdict preset, keeps written colours', () => {
    const s = scaleOf(
      `comparison V
no-auto-color
tag check marks
  partly orange
criteria
  One  scale: check

A
  One: yes
`,
      'check'
    );
    expect(s.values.every((v) => v.ramp === undefined && !v.neutral)).toBe(
      true
    );
    expect(s.values[1]).toMatchObject({ value: 'partly', color: 'orange' });
  });

  it('a tag group named like an inherited object key is an ordinary scale', () => {
    const s = scaleOf(
      `comparison V\ntag constructor marks\n  Low\n  High\ncriteria\n  One  scale: constructor\n\nA\n  One: High`,
      'constructor'
    );
    expect(s.set).toBe('circles');
    expect(s.values.map((v) => v.value)).toEqual(['Low', 'High']);
    expect(s.extends).toBeUndefined();
  });

  it('an extended status still warns on a word that is neither colour nor value', () => {
    expect(
      codes(`comparison V
tag status marks
  Blocked purple
criteria
  Health  scale: status

A
  Health: wibble
`)
    ).toEqual(['W_COMPARISON_NOT_A_STATUS']);
  });
});
