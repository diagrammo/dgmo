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
