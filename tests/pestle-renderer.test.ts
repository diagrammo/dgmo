// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderForExport } from '../src/d3';
import { getPalette } from '../src/palettes';
import { parsePestle } from '../src/pestle/parser';
import { PESTLE_SWOT_CUTOFF } from '../src/pestle/rank';
import { pestleColumns, renderPestle } from '../src/pestle/renderer';

const palette = getPalette('nord').light;

function draw(src: string): HTMLElement {
  const parsed = parsePestle(src, palette);
  const container = document.createElement('div');
  vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
    width: 0,
  } as DOMRect);
  renderPestle(container, parsed, palette, false);
  return container;
}

const panelRect = (c: HTMLElement, key: string) => {
  const r = c
    .querySelector(`.pestle-panel[data-section="${key}"]`)!
    .querySelector('rect')!;
  return { x: Number(r.getAttribute('x')), y: Number(r.getAttribute('y')) };
};

const SIX = `pestle Plan
political
  + P1  impact: 1, likely: 2
  - P2  impact: 3, likely: 3
economic
  - E1  impact: 2, likely: 3
social
  S1
technological
  + T1  impact: 2, likely: 2
legal
  L1
environmental
  + N1  impact: 1, likely: 1
`;

describe('renderPestle — grid', () => {
  it('lays out 2×2 for four sections, 3 across for six, 4 across for eight', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(pestleColumns)).toEqual([
      1, 2, 3, 2, 3, 3, 4, 4,
    ]);
    const c = draw(SIX);
    const ys = new Set(
      ['political', 'economic', 'social'].map((k) => panelRect(c, k).y)
    );
    expect(ys.size).toBe(1);
    expect(panelRect(c, 'technological').x).toBe(panelRect(c, 'political').x);
    expect(panelRect(c, 'technological').y).toBeGreaterThan(
      panelRect(c, 'political').y
    );
  });

  it('sorts each panel by score', () => {
    const c = draw(SIX);
    const texts = [
      ...c.querySelectorAll(
        '.pestle-panel[data-section="political"] .pestle-factor > text:not(.pestle-meta)'
      ),
    ].map((t) => t.textContent);
    expect(texts).toEqual(['P2', 'P1']);
  });

  it('marks direction, impact and the top three', () => {
    const c = draw(SIX);
    const p2 = [...c.querySelectorAll('.pestle-factor')].find((g) =>
      g.textContent?.includes('P2')
    )!;
    expect(p2.getAttribute('data-direction')).toBe('threat');
    expect(p2.querySelector('.pestle-mark')).not.toBeNull();
    expect(p2.querySelectorAll('.pestle-impact circle')).toHaveLength(3);
    expect(p2.querySelector('.pestle-top text')!.textContent).toBe('1');
    // A neutral factor draws no mark.
    const s1 = [...c.querySelectorAll('.pestle-factor')].find(
      (g) => g.textContent === 'S1'
    )!;
    expect(s1.querySelector('.pestle-mark')).toBeNull();
    expect(c.querySelectorAll('.pestle-top')).toHaveLength(3);
  });

  it('draws a pressure bar only where a factor has a direction', () => {
    const c = draw(SIX);
    expect(
      c.querySelector(
        '.pestle-panel[data-section="political"] .pestle-pressure'
      )
    ).not.toBeNull();
    expect(
      c.querySelector('.pestle-panel[data-section="social"] .pestle-pressure')
    ).toBeNull();
  });

  it('shows the score, when and trend under a factor', () => {
    const c = draw(
      'pestle\nlegal\n  + A  impact: high, likely: medium, when: 1-3y, trend: up'
    );
    expect(c.querySelector('.pestle-meta')!.textContent).toBe(
      'score 6 · in 1–3 years · rising'
    );
  });

  it('titles the chart with its acronym when no title is written', () => {
    const titled = draw(SIX);
    expect(titled.querySelector('.chart-title')!.textContent).toBe(
      'PlanPESTLE'
    );
    expect(titled.querySelector('.pestle-acronym')!.textContent).toBe('PESTLE');
    const bare = draw(
      'pestle\npolitical\n  A\neconomic\n  B\nsocial\n  C\ntechnological\n  D'
    );
    expect(bare.querySelector('.chart-title')!.textContent).toBe('PEST');
  });

  it('exports light and dark', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const svg = await renderForExport(SIX, theme, palette);
      expect(svg).toContain('pestle-panel');
      expect(svg).not.toMatch(/="[^"]*\b(NaN|undefined)\b/);
    }
  });
});

// The spec §46.2 sample, as a matrix.
const MATRIX = `pestle E-bike subscriptions, UK, 2027
view: matrix

political
  + Cycle-to-work cap raised  impact: high, likely: high, when: now
    Consultation closes in March
  - Low-traffic zones rolled back  impact: medium, likely: medium, when: 1-3y, trend: new
economic
  - Household budgets squeezed  impact: high, likely: medium, when: now, trend: up
social
  + Commuters want to skip the car  impact: medium, likely: high, when: now
technological
  + Swappable batteries get cheaper  impact: high, likely: medium, when: 1-3y
  Battery recycling rules  impact: high
legal
  - E-bike insurance becomes mandatory  impact: medium, likely: medium, when: 3-5y
environmental Climate green
  + City clean-air targets tighten  impact: medium, likely: high, when: 1-3y, trend: up
`;

describe('renderPestle — view: matrix', () => {
  const cellOf = (c: HTMLElement, impact: number, likely: number) =>
    c.querySelector(
      `.pestle-cell[data-impact="${impact}"][data-likely="${likely}"]`
    )!;
  const numbersIn = (el: Element) =>
    [...el.querySelectorAll('.pestle-dot')].map((d) =>
      Number(d.getAttribute('data-number'))
    );

  it('draws a 3×3 grid with one "Act now" cell, high impact and high likelihood', () => {
    const c = draw(MATRIX);
    expect(c.querySelectorAll('.pestle-panel')).toHaveLength(0);
    expect(c.querySelectorAll('.pestle-cell')).toHaveLength(9);
    const actNow = c.querySelectorAll('.pestle-act-now');
    expect(actNow).toHaveLength(1);
    expect(actNow[0]!.getAttribute('data-impact')).toBe('3');
    expect(actNow[0]!.getAttribute('data-likely')).toBe('3');
    expect(actNow[0]!.textContent).toContain('Act now');
    // High impact sits above low impact; high likelihood right of low.
    const rect = (impact: number, likely: number) =>
      cellOf(c, impact, likely).querySelector('rect')!;
    expect(Number(rect(3, 1).getAttribute('y'))).toBeLessThan(
      Number(rect(1, 1).getAttribute('y'))
    );
    expect(Number(rect(1, 3).getAttribute('x'))).toBeGreaterThan(
      Number(rect(1, 1).getAttribute('x'))
    );
  });

  it('numbers the dots by score, highest first, ties in source order', () => {
    const c = draw(MATRIX);
    // Scores: cap 9; budgets 6, commuters 6, batteries 6, clean-air 6
    // (source order: budgets, commuters, batteries, clean-air); zones 4, insurance 4.
    const keyText = [...c.querySelectorAll('.pestle-key-entry')].map(
      (e) =>
        `${e.getAttribute('data-number')} ${e.textContent!.replace(/^\d+/, '')}`
    );
    expect(keyText).toEqual([
      '1 Cycle-to-work cap raised',
      '2 Household budgets squeezed',
      '3 Commuters want to skip the car',
      '4 Swappable batteries get cheaper',
      '5 City clean-air targets tighten',
      '6 Low-traffic zones rolled back',
      '7 E-bike insurance becomes mandatory',
    ]);
  });

  it('puts each factor in the cell its impact and likely name', () => {
    const c = draw(MATRIX);
    expect(numbersIn(cellOf(c, 3, 3))).toEqual([1]);
    expect(numbersIn(cellOf(c, 3, 2))).toEqual([2, 4]);
    expect(numbersIn(cellOf(c, 2, 3))).toEqual([3, 5]);
    expect(numbersIn(cellOf(c, 2, 2))).toEqual([6, 7]);
    expect(numbersIn(cellOf(c, 1, 1))).toEqual([]);
  });

  it('colours a dot by its section and rings only the threats, dashed', () => {
    const c = draw(MATRIX);
    const parsed = parsePestle(MATRIX, palette);
    const colorOf = (key: string) =>
      parsed.sections.find((s) => s.key === key)!.color;
    const dots = [...c.querySelectorAll('.pestle-matrix .pestle-dot')];
    expect(dots).toHaveLength(7);
    for (const dot of dots) {
      expect(dot.querySelector('circle')!.getAttribute('fill')).toBe(
        colorOf(dot.getAttribute('data-section')!)
      );
      const ring = dot.querySelector('.pestle-threat-ring');
      if (dot.getAttribute('data-direction') === 'threat') {
        expect(ring).not.toBeNull();
        expect(ring!.getAttribute('stroke-dasharray')).toBeTruthy();
      } else {
        expect(ring).toBeNull();
      }
    }
  });

  it('lists a factor with no likely under the key, with no number', () => {
    const c = draw(MATRIX);
    const unplaced = [...c.querySelectorAll('.pestle-unplaced')];
    expect(unplaced.map((u) => u.textContent)).toEqual([
      'Battery recycling rules',
    ]);
    expect(c.querySelector('.pestle-unplaced-heading')).not.toBeNull();
  });

  it('every dot and key entry jumps to its factor line', () => {
    const c = draw(MATRIX);
    const lines = MATRIX.split('\n');
    for (const el of c.querySelectorAll('.pestle-dot, .pestle-key-entry')) {
      const n = Number(el.getAttribute('data-line-number'));
      const number = Number(el.getAttribute('data-number'));
      const entry = c.querySelector(
        `.pestle-key-entry[data-number="${number}"]`
      )!;
      const text = entry.textContent!.replace(/^\d+/, '');
      expect(lines[n - 1]).toContain(text);
    }
  });

  it('exports as SVG through renderForExport, light and dark', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const svg = await renderForExport(MATRIX, theme, palette);
      expect(svg).toContain('pestle-act-now');
      expect(svg).toContain('Likelihood');
      expect(svg).not.toMatch(/="[^"]*\b(NaN|undefined)\b/);
    }
  });
});

// The spec §46.2 sample, as a radar: every factor has a `when:`.
const RADAR = `pestle E-bike subscriptions, UK, 2027
view: radar

political
  + Cycle-to-work cap raised  impact: high, likely: high, when: now
    Consultation closes in March
  - Low-traffic zones rolled back  impact: medium, likely: medium, when: 1-3y, trend: new
economic
  - Household budgets squeezed  impact: high, likely: medium, when: now, trend: up
social
  + Commuters want to skip the car  impact: medium, likely: high, when: now
technological
  + Swappable batteries get cheaper  impact: high, likely: medium, when: 1-3y
legal
  - E-bike insurance becomes mandatory  impact: medium, likely: medium, when: 3-5y
environmental Climate green
  + City clean-air targets tighten  impact: medium, likely: high, when: 1-3y, trend: up
`;

// Two factors with no `when:`, one of them unscored too.
const RADAR_UNSCHEDULED = `pestle
view: radar

political
  + Grant scheme extended  impact: high, likely: high, when: now
  - Planning rules tighten  impact: low, likely: medium
technological
  + Battery recycling rules
`;

describe('renderPestle — view: radar', () => {
  const dotsIn = (el: Element) =>
    [...el.querySelectorAll('.pestle-dot')].map((d) =>
      Number(d.getAttribute('data-number'))
    );
  const wedge = (c: HTMLElement, section: string, band: string) =>
    c.querySelector(
      `.pestle-wedge[data-section="${section}"][data-band="${band}"]`
    )!;
  const ringLabels = (c: HTMLElement) =>
    [...c.querySelectorAll('.pestle-ring-label')].map((l) => l.textContent);

  it('draws one sector per section, cut into the three when: rings', () => {
    const c = draw(RADAR);
    expect(c.querySelectorAll('.pestle-panel')).toHaveLength(0);
    expect(c.querySelectorAll('.pestle-cell')).toHaveLength(0);
    expect(c.querySelectorAll('.pestle-wedge')).toHaveLength(6 * 3);
    expect(
      [...c.querySelectorAll('.pestle-sector-label')].map((l) => l.textContent)
    ).toEqual([
      'Political',
      'Economic',
      'Social',
      'Technological',
      'Legal',
      'Climate',
    ]);
    // Every factor here has a when:, so there is no unscheduled band.
    expect(ringLabels(c)).toEqual(['Now', '1–3 years', '3–5 years']);
    expect(c.querySelector('[data-band="unscheduled"]')).toBeNull();
  });

  it('puts now at the centre, then 1–3 years, then 3–5 years', () => {
    const c = draw(RADAR);
    // The labels sit on the twelve o'clock line: the outer the ring, the higher.
    const y = (band: string) =>
      Number(
        c
          .querySelector(`.pestle-ring-label[data-band="${band}"]`)!
          .getAttribute('y')
      );
    expect(y('now')).toBeGreaterThan(y('1-3y'));
    expect(y('1-3y')).toBeGreaterThan(y('3-5y'));
  });

  it('puts each factor in its section sector and its when: ring', () => {
    const c = draw(RADAR);
    // Numbers as the matrix: cap 1; budgets 2, commuters 3, batteries 4,
    // clean-air 5; zones 6, insurance 7.
    expect(dotsIn(wedge(c, 'political', 'now'))).toEqual([1]);
    expect(dotsIn(wedge(c, 'political', '1-3y'))).toEqual([6]);
    expect(dotsIn(wedge(c, 'economic', 'now'))).toEqual([2]);
    expect(dotsIn(wedge(c, 'social', 'now'))).toEqual([3]);
    expect(dotsIn(wedge(c, 'technological', '1-3y'))).toEqual([4]);
    expect(dotsIn(wedge(c, 'legal', '3-5y'))).toEqual([7]);
    expect(dotsIn(wedge(c, 'environmental', '1-3y'))).toEqual([5]);
    expect(dotsIn(wedge(c, 'legal', 'now'))).toEqual([]);
    expect(c.querySelectorAll('.pestle-radar .pestle-dot')).toHaveLength(7);
  });

  it('puts a factor with no when: in an outer unscheduled band', () => {
    const c = draw(RADAR_UNSCHEDULED);
    expect(ringLabels(c)).toEqual([
      'Now',
      '1–3 years',
      '3–5 years',
      'Unscheduled',
    ]);
    expect(c.querySelectorAll('.pestle-wedge')).toHaveLength(2 * 4);
    // Grant 9 is 1, Planning 2 is 2, the unscored Battery last at 3.
    expect(dotsIn(wedge(c, 'political', 'now'))).toEqual([1]);
    expect(dotsIn(wedge(c, 'political', 'unscheduled'))).toEqual([2]);
    expect(dotsIn(wedge(c, 'technological', 'unscheduled'))).toEqual([3]);
    // The band is drawn dashed and unfilled, outside every other ring.
    const band = wedge(c, 'political', 'unscheduled').querySelector('path')!;
    expect(band.getAttribute('fill')).toBe('none');
    expect(band.getAttribute('stroke-dasharray')).toBeTruthy();
    const y = (b: string) =>
      Number(
        c
          .querySelector(`.pestle-ring-label[data-band="${b}"]`)!
          .getAttribute('y')
      );
    expect(y('unscheduled')).toBeLessThan(y('3-5y'));
    // Every factor is on the radar: the key lists none as not placed.
    expect(c.querySelectorAll('.pestle-unplaced')).toHaveLength(0);
    expect(c.querySelector('.pestle-unplaced-heading')).toBeNull();
  });

  it('sizes a dot by impact: high over medium over low and none', () => {
    const c = draw(`pestle
view: radar
political
  A  impact: high, when: now
  B  impact: medium, when: now
  C  impact: low, when: now
  D  when: now
`);
    // A is on line 4, B on 5, C on 6, D on 7.
    const r = (text: string) =>
      Number(
        c
          .querySelector(
            `.pestle-radar .pestle-dot[data-line-number="${
              ['A', 'B', 'C', 'D'].indexOf(text) + 4
            }"] circle`
          )!
          .getAttribute('r')
      );
    expect(r('A')).toBeGreaterThan(r('B'));
    expect(r('B')).toBeGreaterThan(r('C'));
    expect(r('D')).toBe(r('C'));
  });

  it('keys every dot with the matrix view’s numbered key, threats ringed', () => {
    const c = draw(RADAR);
    const keyText = [...c.querySelectorAll('.pestle-key-entry')].map(
      (e) =>
        `${e.getAttribute('data-number')} ${e.textContent!.replace(/^\d+/, '')}`
    );
    expect(keyText).toEqual([
      '1 Cycle-to-work cap raised',
      '2 Household budgets squeezed',
      '3 Commuters want to skip the car',
      '4 Swappable batteries get cheaper',
      '5 City clean-air targets tighten',
      '6 Low-traffic zones rolled back',
      '7 E-bike insurance becomes mandatory',
    ]);
    for (const dot of c.querySelectorAll('.pestle-radar .pestle-dot')) {
      const ring = dot.querySelector('.pestle-threat-ring');
      expect(ring !== null).toBe(
        dot.getAttribute('data-direction') === 'threat'
      );
    }
  });

  it('every dot and key entry jumps to its factor line', () => {
    const c = draw(RADAR);
    const lines = RADAR.split('\n');
    for (const el of c.querySelectorAll('.pestle-dot, .pestle-key-entry')) {
      const n = Number(el.getAttribute('data-line-number'));
      const number = Number(el.getAttribute('data-number'));
      const entry = c.querySelector(
        `.pestle-key-entry[data-number="${number}"]`
      )!;
      expect(lines[n - 1]).toContain(entry.textContent!.replace(/^\d+/, ''));
    }
  });

  it('draws a single section as a whole disc', () => {
    const c = draw(
      'pestle\nview: radar\nlegal\n  - A  impact: high, when: 3-5y'
    );
    expect(c.querySelectorAll('.pestle-wedge')).toHaveLength(3);
    expect(dotsIn(wedge(c, 'legal', '3-5y'))).toEqual([1]);
    expect(c.innerHTML).not.toMatch(/="[^"]*\b(NaN|undefined)\b/);
  });

  it('exports as SVG through renderForExport, light and dark', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const svg = await renderForExport(RADAR_UNSCHEDULED, theme, palette);
      expect(svg).toContain('pestle-radar');
      expect(svg).toContain('Unscheduled');
      expect(svg).not.toMatch(/="[^"]*\b(NaN|undefined)\b/);
    }
  });
});

// The spec §46.2 sample, plus a neutral factor, an unscored threat and a
// threat scoring 9 so both panels sort.
const SWOT = `pestle E-bike subscriptions, UK, 2027
view: swot

political
  + Cycle-to-work cap raised  impact: high, likely: high, when: now
    Consultation closes in March
  - Low-traffic zones rolled back  impact: medium, likely: medium, when: 1-3y, trend: new
economic
  - Household budgets squeezed  impact: high, likely: medium, when: now, trend: up
social
  + Commuters want to skip the car  impact: medium, likely: high, when: now
  Cargo bikes in fashion  impact: high, likely: high
technological
  + Swappable batteries get cheaper  impact: high, likely: medium, when: 1-3y
legal
  - E-bike insurance becomes mandatory  impact: medium, likely: medium, when: 3-5y
  - Helmet law  impact: high
  - Battery fire rules tighten  impact: high, likely: high
environmental Climate green
  + City clean-air targets tighten  impact: medium, likely: high, when: 1-3y, trend: up
`;

describe('renderPestle — view: swot', () => {
  const panel = (c: HTMLElement, q: string) =>
    c.querySelector(`.pestle-swot-panel[data-quadrant="${q}"]`)!;
  const texts = (el: Element) =>
    [...el.querySelectorAll('.pestle-factor')].map(
      (f) => f.querySelector(':scope > text:not(.pestle-meta)')!.textContent
    );
  const letters = (el: Element) =>
    [...el.querySelectorAll('.pestle-factor .pestle-letter text')].map(
      (t) => t.textContent
    );

  it('draws four panels, S W on top and O T below', () => {
    const c = draw(SWOT);
    const at = (q: string) => {
      const r = panel(c, q).querySelector('rect')!;
      return [Number(r.getAttribute('x')), Number(r.getAttribute('y'))];
    };
    const [sx, sy] = at('strengths');
    const [wx, wy] = at('weaknesses');
    const [ox, oy] = at('opportunities');
    const [tx, ty] = at('threats');
    expect(sy).toBe(wy);
    expect(oy).toBe(ty);
    expect(oy).toBeGreaterThan(sy!);
    expect(sx).toBe(ox);
    expect(wx).toBe(tx);
    expect(wx).toBeGreaterThan(sx!);
    expect(c.querySelector('.pestle-panel')).toBeNull();
  });

  it('draws Strengths and Weaknesses empty, as internal', () => {
    const c = draw(SWOT);
    for (const q of ['strengths', 'weaknesses']) {
      expect(panel(c, q).querySelectorAll('.pestle-factor')).toHaveLength(0);
      expect(
        panel(c, q).querySelector('.pestle-swot-internal')!.textContent
      ).toBe('Internal: not in a PESTLE');
      expect(
        panel(c, q).querySelector('rect')!.getAttribute('stroke-dasharray')
      ).toBeTruthy();
    }
  });

  it(`fills O and T with factors scoring ${PESTLE_SWOT_CUTOFF} or more, by score`, () => {
    expect(PESTLE_SWOT_CUTOFF).toBe(6);
    const c = draw(SWOT);
    // Ties keep source order; the neutral factor and the unscored threat are out.
    expect(texts(panel(c, 'opportunities'))).toEqual([
      'Cycle-to-work cap raised',
      'Commuters want to skip the car',
      'Swappable batteries get cheaper',
      'City clean-air targets tighten',
    ]);
    expect(texts(panel(c, 'threats'))).toEqual([
      'Battery fire rules tighten',
      'Household budgets squeezed',
    ]);
    const scores = [
      ...panel(c, 'opportunities').querySelectorAll('.pestle-factor'),
    ].map((f) => Number(f.getAttribute('data-score')));
    expect(scores).toEqual([9, 6, 6, 6]);
  });

  it('keeps a factor at the cut-off and drops one just under it', () => {
    const c = draw(
      'pestle\nview: swot\nlegal\n  + At  impact: 3, likely: 2\n  + Under  impact: 2, likely: 2\n  - Also under  impact: 1, likely: 3'
    );
    expect(texts(panel(c, 'opportunities'))).toEqual(['At']);
    expect(
      panel(c, 'threats').querySelector('.pestle-empty')!.textContent
    ).toBe('None scoring 6 or more');
    expect(c.querySelector('.pestle-swot-cutoff')!.textContent).toBe(
      'Opportunities and threats scoring 6 or more (impact × likely); 2 below 6 left out'
    );
  });

  it('tags each factor with its section letter, in its section colour', () => {
    const c = draw(SWOT);
    expect(letters(panel(c, 'opportunities'))).toEqual(['P', 'S', 'T', 'E']);
    expect(letters(panel(c, 'threats'))).toEqual(['L', 'E']);
    const parsed = parsePestle(SWOT, palette);
    const green = parsed.sections.find((s) => s.key === 'environmental')!.color;
    const tag = panel(c, 'opportunities').querySelector(
      '.pestle-letter[data-section="environmental"] rect'
    )!;
    expect(tag.getAttribute('fill')).toBe(green);
  });

  it('keys the letters drawn, by section label, and counts what fell below', () => {
    const c = draw(SWOT);
    const key = c.querySelector('.pestle-key')!;
    expect(
      [...key.querySelectorAll('.pestle-letter')].map((l) =>
        l.getAttribute('data-section')
      )
    ).toEqual([
      'political',
      'economic',
      'social',
      'technological',
      'legal',
      'environmental',
    ]);
    expect(key.textContent).toContain('Climate');
    // 10 factors, 1 neutral: 6 of the 9 with a direction drawn, 3 below.
    expect(c.querySelector('.pestle-swot-cutoff')!.textContent).toContain(
      '; 3 below 6 left out'
    );
  });

  it('every factor jumps to its line, and shows its meta line', () => {
    const c = draw(SWOT);
    const lines = SWOT.split('\n');
    for (const f of c.querySelectorAll('.pestle-factor')) {
      const n = Number(f.getAttribute('data-line-number'));
      const text = f.querySelector(
        ':scope > text:not(.pestle-meta)'
      )!.textContent!;
      expect(lines[n - 1]).toContain(text);
    }
    const first = panel(c, 'opportunities').querySelector('.pestle-meta')!;
    expect(first.textContent).toBe('score 9 · now');
  });

  it('exports as SVG through renderForExport, light and dark', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const svg = await renderForExport(SWOT, theme, palette);
      expect(svg).toContain('pestle-swot');
      expect(svg).toContain('Internal: not in a PESTLE');
      expect(svg).not.toMatch(/="[^"]*\b(NaN|undefined)\b/);
    }
  });
});

const RANKED = `pestle E-bike subscriptions, UK, 2027
view: ranked

political
  + Cycle-to-work cap raised  impact: high, likely: high, when: now
    Consultation closes in March
  - Low-traffic zones rolled back  impact: medium, likely: medium, when: 1-3y, trend: new
economic
  - Household budgets squeezed  impact: high, likely: medium, when: now, trend: up
social
  + Commuters want to skip the car  impact: medium, likely: high, when: now
  Cargo bikes in fashion
technological
  + Swappable batteries get cheaper  impact: high, likely: medium, when: 1-3y
legal
  - E-bike insurance becomes mandatory  impact: medium, likely: medium, when: 3-5y
environmental Climate green
  + City clean-air targets tighten  impact: medium, likely: high, when: 1-3y, trend: up
`;

describe('renderPestle — view: ranked', () => {
  const rows = (c: HTMLElement) => [...c.querySelectorAll('.pestle-factor')];
  const cell = (row: Element, cls: string) =>
    row.querySelector(`.${cls}`)!.textContent;
  const factorText = (row: Element) =>
    [...row.querySelectorAll('.pestle-ranked-text')]
      .map((t) => t.textContent)
      .join(' ');

  it('draws one table, not panels, with the seven columns', () => {
    const c = draw(RANKED);
    expect(c.querySelector('.pestle-ranked')).not.toBeNull();
    expect(c.querySelector('.pestle-panel')).toBeNull();
    expect(
      [...c.querySelectorAll('.pestle-ranked-head text')].map(
        (t) => t.textContent
      )
    ).toEqual(['Rank', 'Score', 'Factor', 'Direction', 'When', 'Trend']);
    expect(rows(c)).toHaveLength(8);
  });

  it('lists every factor across sections by score, ties sharing a rank', () => {
    const c = draw(RANKED);
    expect(
      rows(c).map((r) => [
        factorText(r),
        cell(r, 'pestle-ranked-rank'),
        cell(r, 'pestle-ranked-score'),
      ])
    ).toEqual([
      ['Cycle-to-work cap raised', '1', '9'],
      ['Household budgets squeezed', '2', '6'],
      ['Commuters want to skip the car', '2', '6'],
      ['Swappable batteries get cheaper', '2', '6'],
      ['City clean-air targets tighten', '2', '6'],
      ['Low-traffic zones rolled back', '6', '4'],
      ['E-bike insurance becomes mandatory', '6', '4'],
      ['Cargo bikes in fashion', '—', '—'],
    ]);
    // The unscored factor is last and carries no data-rank.
    const last = rows(c).at(-1)!;
    expect(factorText(last)).toBe('Cargo bikes in fashion');
    expect(last.hasAttribute('data-rank')).toBe(false);
  });

  it('tags each row with its section letter, in the section colour', () => {
    const c = draw(RANKED);
    expect(
      rows(c).map((r) => r.querySelector('.pestle-letter text')!.textContent)
    ).toEqual(['P', 'E', 'S', 'T', 'E', 'P', 'L', 'S']);
    const parsed = parsePestle(RANKED, palette);
    const green = parsed.sections.find((s) => s.key === 'environmental')!.color;
    expect(
      c
        .querySelector(
          '.pestle-factor .pestle-letter[data-section="environmental"] rect'
        )!
        .getAttribute('fill')
    ).toBe(green);
  });

  it('reads direction, when and trend in words, a dash when not given', () => {
    const c = draw(RANKED);
    const [top] = rows(c);
    expect(cell(top!, 'pestle-ranked-direction')).toBe('Opportunity');
    expect(top!.querySelector('.pestle-mark')).not.toBeNull();
    expect(cell(top!, 'pestle-ranked-when')).toBe('Now');
    expect(cell(top!, 'pestle-ranked-trend')).toBe('—');
    const budgets = rows(c)[1]!;
    expect(cell(budgets, 'pestle-ranked-direction')).toBe('Threat');
    expect(cell(budgets, 'pestle-ranked-trend')).toBe('Rising');
    const cargo = rows(c).at(-1)!;
    expect(cell(cargo, 'pestle-ranked-direction')).toBe('Neutral');
    expect(cargo.querySelector('.pestle-mark')).toBeNull();
    expect(cell(cargo, 'pestle-ranked-when')).toBe('—');
    expect(
      rows(c)
        .map((r) => cell(r, 'pestle-ranked-when'))
        .slice(0, 7)
    ).toEqual([
      'Now',
      'Now',
      'Now',
      '1–3 years',
      '1–3 years',
      '1–3 years',
      '3–5 years',
    ]);
  });

  it("draws a factor's notes under it, and every row jumps to its line", () => {
    const c = draw(RANKED);
    expect(rows(c)[0]!.querySelector('.pestle-note')!.textContent).toBe(
      'Consultation closes in March'
    );
    const lines = RANKED.split('\n');
    for (const r of rows(c)) {
      const n = Number(r.getAttribute('data-line-number'));
      expect(lines[n - 1]).toContain(factorText(r));
    }
  });

  it('keys the letters drawn by section label, and says how it sorts', () => {
    const c = draw(RANKED);
    const key = c.querySelector('.pestle-key')!;
    expect(key.textContent).toContain('Climate');
    expect(c.querySelector('.pestle-ranked-order')!.textContent).toBe(
      'Sorted by score (impact × likely), highest first; tied scores share a rank, unscored factors come last'
    );
  });

  it('stripes every second row, the last one down to the table edge', () => {
    const c = draw(RANKED);
    const striped = rows(c).map((r) =>
      r.querySelector('.pestle-ranked-stripe') ? 1 : 0
    );
    expect(striped).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    const frame = c.querySelector('.pestle-ranked-frame')!;
    const bottom =
      Number(frame.getAttribute('y')) + Number(frame.getAttribute('height'));
    const d = rows(c)
      .at(-1)!
      .querySelector('.pestle-ranked-stripe')!
      .getAttribute('d')!;
    // Its rounded bottom corners end on the 1px outline's inner edge.
    expect(d).toContain(`,${bottom - 1}H`);
    expect(d).not.toMatch(new RegExp(`V${bottom - 1}`));
  });

  it('says None listed when no section has a factor', () => {
    const c = draw('pestle\nview: ranked\nlegal\nsocial');
    expect(rows(c)).toHaveLength(0);
    expect(c.querySelector('.pestle-empty')!.textContent).toBe('None listed');
  });

  it('exports as SVG through renderForExport, light and dark', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const svg = await renderForExport(RANKED, theme, palette);
      expect(svg).toContain('pestle-ranked');
      expect(svg).toContain('Cycle-to-work cap raised');
      expect(svg).not.toMatch(/="[^"]*\b(NaN|undefined)\b/);
    }
  });
});
