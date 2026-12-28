// One number token on every chart type (decision #122, §16 Rule A).
//
// A value may carry a leading `+`, `-` or `−` (U+2212, the true minus) and
// `,`/`_` grouping. `%`, a currency symbol and a `k`/`M`/`B` suffix are not
// part of a value: the chart says how to print one with `format percent`,
// `format currency` or `format compact`, and a row that writes the symbol is
// an error or warning that names that fix.

import { describe, it, expect } from 'vitest';
import { parseDgmo as validate } from '../src/dgmo-router';
import {
  isNumberToken,
  numberSymbolHint,
  parseNumberToken,
  symbolBeforeValues,
} from '../src/utils/parsing';
import { parseGoal } from '../src/goal/parser';

describe('parseNumberToken', () => {
  it.each([
    ['3', 3],
    ['+3', 3],
    ['-3', -3],
    ['−3', -3],
    ['12.5', 12.5],
    ['.5', 0.5],
    ['-.5', -0.5],
    ['+1,000', 1000],
    ['−1_000.5', -1000.5],
    ['1e3', 1000],
    ['-2.5E-1', -0.25],
  ])('reads %s as %d', (token, value) => {
    expect(parseNumberToken(token)).toBe(value);
    expect(isNumberToken(token)).toBe(true);
  });

  it.each([
    '12%',
    '$5',
    '€5',
    '1.5k',
    '2M',
    '3B',
    '+',
    '−',
    '--3',
    '+-3',
    '1,5',
    '1,000e3',
    'abc',
    '',
    'Infinity',
    '0x10',
  ])('rejects %s', (token) => {
    expect(parseNumberToken(token)).toBeNull();
    expect(isNumberToken(token)).toBe(false);
  });
});

describe('numberSymbolHint', () => {
  it('names format percent for a percent value', () => {
    expect(numberSymbolHint('12%')).toMatch(/'12'.*'format percent'/);
    expect(numberSymbolHint('−12.5%')).toMatch(/'−12.5'.*'format percent'/);
  });

  it('names format currency with the ISO code for a currency value', () => {
    expect(numberSymbolHint('$5')).toMatch(/'5'.*'format currency USD'/);
    expect(numberSymbolHint('€1,200')).toMatch(
      /'1,200'.*'format currency EUR'/
    );
    expect(numberSymbolHint('£3')).toMatch(/format currency GBP/);
    expect(numberSymbolHint('¥3')).toMatch(/format currency JPY/);
  });

  it('names format compact and the full number for a suffixed value', () => {
    expect(numberSymbolHint('1.5k')).toMatch(/'1500'.*'format compact'/);
    expect(numberSymbolHint('2M')).toMatch(/'2000000'/);
  });

  it('says nothing for a plain number or a word', () => {
    for (const t of ['12', '+3', '−3', 'Sales', 'Q3', 'k', '%']) {
      expect(numberSymbolHint(t)).toBeNull();
    }
  });

  it('symbolBeforeValues finds the symbol just left of the values', () => {
    expect(symbolBeforeValues('A 12% 5')).toMatch(/format percent/);
    expect(symbolBeforeValues('A $5')).toMatch(/format currency USD/);
    expect(symbolBeforeValues('A 12 5')).toBeNull();
    // The first token is the label, never a value.
    expect(symbolBeforeValues('12% 5')).toBeNull();
  });
});

const codes = (text: string): string[] =>
  validate(text).diagnostics.map((d) => `${d.severity}:${d.message}`);

/** One chart per row: its source with `V` where the value goes. */
const SITES: Record<string, string> = {
  bar: 'bar T\n\nA V\nB 5',
  line: 'line T\n\nA V\nB 5',
  sankey: 'sankey T\n\nA -> B V\nC -> D 5',
  treemap: 'treemap T\n\nA V\nB 5',
  waterfall: 'waterfall T\n\nStart 10\nA V',
  dot: 'dot T\nseries B, A\n\nA V 14',
  goal: 'goal T\n\nactual V\ntarget 10',
  slope: 'slope T\nperiod 2024 2025\n\nA V 5',
  scatter: 'scatter T\n\nA V 5\nB 4 4',
  heatmap: 'heatmap T\ncolumns X Y\n\nA V 5',
  boxplot: 'boxplot T\n\n[G]\nV 5 6 7 8 9',
  histogram: 'histogram T\n\nV 5 6',
  arc: 'arc T\n\nA -> B V\nC -> D 2',
  map: 'map T\n\nFrance heat: V\nSpain heat: 4',
  'boxes-and-lines': 'boxes-and-lines T\n\nA heat: V\nB heat: 4',
  quadrant: 'quadrant T\n\nA V 0.5\nB 0.2 0.3',
};

describe('a signed value reads on every chart type', () => {
  it.each(Object.entries(SITES))('%s takes +3 like 3', (_type, src) => {
    expect(codes(src.replace('V', '+3'))).toEqual(codes(src.replace('V', '3')));
  });

  // Types that reject a negative say so with their own diagnostic; those
  // where a negative is legal must read `−3` exactly as `-3`.
  it.each(Object.entries(SITES))('%s takes −3 like -3', (_type, src) => {
    expect(codes(src.replace('V', '−3'))).toEqual(
      codes(src.replace('V', '-3'))
    );
  });
});

describe('a symbol in a value is reported with its fix', () => {
  it.each(Object.entries(SITES))('%s reports 12%%, $5 and 1.5k', (_t, src) => {
    for (const v of ['12%', '$5', '1.5k']) {
      const all = codes(src.replace('V', v)).join('\n');
      expect(all, v).toMatch(/A value is a plain number/);
    }
  });

  it('goal no longer reads 12% as 12 or 1.5k as 1.5', () => {
    for (const v of ['12%', '1.5k', '$5']) {
      const g = parseGoal(`goal T\n\nactual ${v}\ntarget 10`);
      expect(g.actual, v).not.toBe(parseFloat(v.replace('$', '')));
      expect(
        g.diagnostics.some((d) => /needs a number/.test(d.message)),
        v
      ).toBe(true);
    }
  });

  it('a symbol in label position stays label text (Rule A-bis)', () => {
    expect(codes('bar T\n\nTop 10% 5\nB 4')).toEqual([]);
  });
});
