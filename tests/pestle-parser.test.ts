import { describe, expect, it } from 'vitest';
import { parsePestle, pestleAcronym } from '../src/pestle/parser';
import {
  rankedFactors,
  sectionPressure,
  sortByScore,
  topFactors,
} from '../src/pestle/rank';
import type { PestleSectionKey } from '../src/pestle/types';
import { measureGrowth } from './perf-helpers';

const codes = (src: string): (string | undefined)[] =>
  parsePestle(src).diagnostics.map((d) => d.code);
const section = (src: string, key: string) =>
  parsePestle(src).sections.find((s) => s.key === key)!;

const SAMPLE = `pestle E-bike subscriptions, UK, 2027
view: grid

political
  + Cycle-to-work cap raised  impact: high, likely: high, when: now
    Consultation closes in March
  - Low-traffic zones rolled back  impact: medium, likely: medium, when: 1-3y, trend: new
economic
  - Household budgets squeezed  impact: high, likely: medium, when: now, trend: up
`;

describe('parsePestle — factors', () => {
  it('reads direction, impact, likely, when, trend and notes', () => {
    const parsed = parsePestle(SAMPLE);
    expect(parsed.error).toBeNull();
    expect(parsed.title).toBe('E-bike subscriptions, UK, 2027');
    expect(parsed.view).toBe('grid');
    const [cap, zones] = section(SAMPLE, 'political').factors;
    expect(cap).toMatchObject({
      text: 'Cycle-to-work cap raised',
      direction: 'opportunity',
      impact: 3,
      likely: 3,
      score: 9,
      when: 'now',
      trend: null,
      notes: ['Consultation closes in March'],
      lineNumber: 5,
      endLineNumber: 6,
    });
    expect(zones).toMatchObject({
      text: 'Low-traffic zones rolled back',
      direction: 'threat',
      impact: 2,
      likely: 2,
      score: 4,
      when: '1-3y',
      trend: 'new',
    });
  });

  it('takes 1 | 2 | 3 as well as low | medium | high', () => {
    const [f] = section(
      'pestle\npolitical\n  + Grant  impact: 1, likely: 3',
      'political'
    ).factors;
    expect(f).toMatchObject({ impact: 1, likely: 3, score: 3 });
    const [g] = section(
      'pestle\npolitical\n  + Grant  impact: Medium, likely: LOW',
      'political'
    ).factors;
    expect(g).toMatchObject({ impact: 2, likely: 1, score: 2 });
  });

  it('a factor with no prefix is neutral, and no score without both parts', () => {
    const [f] = section(
      'pestle\nsocial\n  Remote work stays  impact: high',
      'social'
    ).factors;
    expect(f).toMatchObject({
      text: 'Remote work stays',
      direction: 'neutral',
      impact: 3,
      likely: null,
      score: null,
    });
  });

  it('a dash with no space after it stays in the text', () => {
    const [f] = section(
      'pestle\neconomic\n  -5% GDP forecast',
      'economic'
    ).factors;
    expect(f).toMatchObject({ text: '-5% GDP forecast', direction: 'neutral' });
  });

  it('a bad value warns and is ignored', () => {
    const src =
      'pestle\npolitical\n  + Grant  impact: huge, when: soon, trend: sideways';
    const [f] = section(src, 'political').factors;
    expect(f).toMatchObject({ impact: null, when: null, trend: null });
    expect(codes(src).filter((c) => c === 'W_PESTLE_BAD_VALUE')).toHaveLength(
      3
    );
  });
});

describe('parsePestle — sections', () => {
  it('keeps only the sections written, in PESTLE order', () => {
    const parsed = parsePestle(
      'pestle\nlegal\n  A\npolitical\n  B\nenvironmental\n  C'
    );
    expect(parsed.sections.map((s) => s.key)).toEqual([
      'political',
      'legal',
      'environmental',
    ]);
  });

  it('relabels a section and takes a colour', () => {
    const s = section('pestle\npolitical Policy & rules red\n  A', 'political');
    expect(s.label).toBe('Policy & rules');
    expect(s.color).not.toBe('purple');
  });

  it('names the acronym from the section set', () => {
    const p: PestleSectionKey[] = [
      'political',
      'economic',
      'social',
      'technological',
    ];
    expect(pestleAcronym(p)).toBe('PEST');
    expect(pestleAcronym([...p, 'environmental'])).toBe('STEEP');
    expect(pestleAcronym([...p, 'legal', 'environmental'])).toBe('PESTLE');
    expect(pestleAcronym([...p, 'legal', 'environmental', 'ethical'])).toBe(
      'STEEPLE'
    );
    expect(
      pestleAcronym([...p, 'legal', 'environmental', 'ethical', 'demographic'])
    ).toBe('STEEPLED');
    expect(pestleAcronym(['political', 'legal'])).toBe('PL');
  });
});

describe('parsePestle — diagnostics', () => {
  it('an unknown section is an error naming the nearest', () => {
    const parsed = parsePestle('pestle\npolitics\n  A');
    expect(parsed.error).toMatch(/Did you mean 'political'/);
    expect(codes('pestle\npolitics\n  A')).toContain('E_UNRECOGNIZED_LINE');
  });

  it('a duplicate section, an orphan factor and no sections are errors', () => {
    expect(codes('pestle\nlegal\n  A\nlegal\n  B')).toContain(
      'E_PESTLE_DUPLICATE_SECTION'
    );
    expect(codes('pestle\n  A\nlegal\n  B')).toContain(
      'E_PESTLE_ORPHAN_FACTOR'
    );
    expect(codes('pestle\n// nothing')).toContain('E_PESTLE_NO_SECTIONS');
  });

  it('a note under a note is too deep', () => {
    expect(codes('pestle\nlegal\n  A\n    note\n      deeper')).toContain(
      'E_PESTLE_TOO_DEEP'
    );
  });

  it('warns on an empty section', () => {
    expect(codes('pestle\nlegal\n  A\nsocial')).toContain(
      'W_PESTLE_EMPTY_SECTION'
    );
  });

  it('warns when most factors are high impact', () => {
    const src =
      'pestle\nlegal\n  A  impact: high\n  B  impact: high\nsocial\n  C  impact: low';
    expect(codes(src)).toContain('W_PESTLE_ALL_HIGH');
    const fewer =
      'pestle\nlegal\n  A  impact: high\n  B  impact: low\nsocial\n  C  impact: low';
    expect(codes(fewer)).not.toContain('W_PESTLE_ALL_HIGH');
  });

  it('flags a factor scoring 2 or less as a candidate to drop', () => {
    expect(codes('pestle\nlegal\n  A  impact: low, likely: medium')).toContain(
      'W_PESTLE_LOW_SCORE'
    );
    expect(
      codes('pestle\nlegal\n  A  impact: low, likely: high')
    ).not.toContain('W_PESTLE_LOW_SCORE');
  });

  it('view: matrix parses and draws as itself, with no warning', () => {
    const src = 'pestle\nview: matrix\nlegal\n  A  impact: high, likely: low';
    expect(parsePestle(src).view).toBe('matrix');
    expect(codes(src)).not.toContain('W_PESTLE_VIEW_NOT_DRAWN');
    expect(parsePestle('pestle\nview: MATRIX\nlegal\n  A').view).toBe('matrix');
  });

  it('view: radar parses and draws as itself, with no warning', () => {
    const src = 'pestle\nview: radar\nlegal\n  A  impact: high, when: now';
    expect(parsePestle(src).view).toBe('radar');
    expect(codes(src)).not.toContain('W_PESTLE_VIEW_NOT_DRAWN');
    expect(parsePestle('pestle\nview: Radar\nlegal\n  A').view).toBe('radar');
  });

  it('view: swot parses and draws as itself, with no warning', () => {
    const src = 'pestle\nview: swot\nlegal\n  + A  impact: high, likely: high';
    expect(parsePestle(src).view).toBe('swot');
    expect(codes(src)).not.toContain('W_PESTLE_VIEW_NOT_DRAWN');
    expect(parsePestle('pestle\nview: SWOT\nlegal\n  A').view).toBe('swot');
  });

  it('view: ranked parses and draws as itself, with no warning', () => {
    const src = 'pestle\nview: ranked\nlegal\n  A  impact: high, likely: low';
    const parsed = parsePestle(src);
    expect(parsed.view).toBe('ranked');
    expect(parsed.error).toBeNull();
    expect(parsed.diagnostics).toEqual([]);
    expect(parsePestle('pestle\nview: Ranked\nlegal\n  A').view).toBe('ranked');
  });

  it('an unknown view warns and draws the grid', () => {
    const parsed = parsePestle('pestle\nview: table\nlegal\n  A');
    expect(parsed.view).toBe('grid');
    expect(parsed.error).toBeNull();
    expect(codes('pestle\nview: table\nlegal\n  A')).toContain(
      'W_PESTLE_UNKNOWN_VIEW'
    );
  });
});

describe('pestle ranking', () => {
  const src = `pestle
political
  + A  impact: 1, likely: 3
  - B  impact: 3, likely: 3
  C
  + D  impact: 2, likely: 2
economic
  - E  impact: 3, likely: 2
  + F  impact: 2, likely: 2
`;

  it('sorts by score, unscored last, ties in source order', () => {
    const political = section(src, 'political');
    expect(sortByScore(political.factors).map((f) => f.text)).toEqual([
      'B',
      'D',
      'A',
      'C',
    ]);
  });

  it('ranks the top three across sections', () => {
    const parsed = parsePestle(src);
    const top = topFactors(parsed.sections);
    const byText = new Map(
      parsed.sections.flatMap((s) => s.factors).map((f) => [f.text, f.id])
    );
    expect(top.get(byText.get('B')!)).toBe(1);
    expect(top.get(byText.get('E')!)).toBe(2);
    // D and F both score 4: D comes first in the source.
    expect(top.get(byText.get('D')!)).toBe(3);
    expect(top.has(byText.get('F')!)).toBe(false);
    expect(top.size).toBe(3);
  });

  it('ranks every factor for view: ranked, ties sharing a rank', () => {
    const rows = rankedFactors(parsePestle(src).sections);
    // D and F both score 4: they share rank 3, D first (source order), and
    // the next rank skips to 5. C is unscored: last, and never ranked.
    expect(rows.map((r) => [r.factor.text, r.factor.score, r.rank])).toEqual([
      ['B', 9, 1],
      ['E', 6, 2],
      ['D', 4, 3],
      ['F', 4, 3],
      ['A', 3, 5],
      ['C', null, null],
    ]);
  });

  it('gives a tie at the top rank 1 to both, in source order across sections', () => {
    // Legal draws after social, but L is written first, so it lists first.
    const rows = rankedFactors(
      parsePestle(
        'pestle\nlegal\n  + L  impact: 3, likely: 3\n  X\nsocial\n  - S  impact: 3, likely: 3\n  + T  impact: 1, likely: 1'
      ).sections
    );
    expect(rows.map((r) => [r.factor.text, r.rank])).toEqual([
      ['L', 1],
      ['S', 1],
      ['T', 3],
      ['X', null],
    ]);
  });

  it('weighs for against by score, an unscored factor as 1', () => {
    expect(sectionPressure(section(src, 'political'))).toEqual({
      forWeight: 3 + 4,
      againstWeight: 9,
    });
  });
});

// Each factor and note used to be appended by spreading the whole list, so n
// lines cost n² copies (#3710). Work is compared across two sizes, never
// against a clock.
describe('parsePestle on a long section (#3710)', () => {
  const factors = (n: number) =>
    'pestle\npolitical\n' +
    Array.from({ length: n }, (_, i) => `  factor ${i}`).join('\n');
  const notes = (n: number) =>
    'pestle\npolitical\n  factor\n' +
    Array.from({ length: n }, (_, i) => `    note ${i}`).join('\n');

  it('keeps every factor and every note', () => {
    expect(parsePestle(factors(500)).sections[0]?.factors).toHaveLength(500);
    expect(parsePestle(notes(500)).sections[0]?.factors[0]?.notes).toHaveLength(
      500
    );
  });

  it('costs about linearly in the number of factors in one section', () => {
    const exponent = measureGrowth({
      small: 4000,
      large: 16000,
      prepare: factors,
      run: parsePestle,
      limit: 1.5,
      minMs: 20,
    });
    expect(exponent).toBeLessThan(1.5);
  });

  it('costs about linearly in the number of notes under one factor', () => {
    const exponent = measureGrowth({
      small: 4000,
      large: 16000,
      prepare: notes,
      run: parsePestle,
      limit: 1.5,
      minMs: 20,
    });
    expect(exponent).toBeLessThan(1.5);
  });
});
