// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderForExport } from '../src/d3';
import { getPalette } from '../src/palettes';
import { parsePestle } from '../src/pestle/parser';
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
