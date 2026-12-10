// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseComparison } from '../src/comparison/parser';
import { renderComparison } from '../src/comparison/renderer';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';
import { hoverCssFor } from '../src/utils/hover-styles';
import { resolveActiveTagGroup } from '../src/utils/tag-groups';

const palette = getPalette('nord').light;
const fixture = (name: string) =>
  readFileSync(join(__dirname, '..', 'gallery', 'fixtures', name), 'utf8');

function draw(src: string): HTMLElement {
  const parsed = parseComparison(src, palette);
  const container = document.createElement('div');
  vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
    width: 0,
  } as DOMRect);
  renderComparison(container, parsed, palette, false, {
    activeTagGroup: resolveActiveTagGroup(
      parsed.tagGroups,
      parsed.settings['active-tag']
    ),
    exportMode: true,
  });
  return container;
}

const num = (el: Element | null, attr: string) =>
  Number(el?.getAttribute(attr));

describe('comparison renderer', () => {
  it('draws a header per option and a row per criterion', () => {
    const c = draw(fixture('comparison.dgmo'));
    expect(
      [...c.querySelectorAll('.comparison-col-name')].map((t) => t.textContent)
    ).toEqual(['BigQuery', 'Snowflake', 'Self-hosted Spark']);
    expect(c.querySelectorAll('.comparison-row')).toHaveLength(5);
    expect(
      c.querySelectorAll('.comparison-table .comparison-mark')
    ).toHaveLength(12);
    expect(c.querySelectorAll('.comparison-text')).toHaveLength(3);
    expect(c.querySelectorAll('.comparison-note')).toHaveLength(2);
  });

  it('fills the highlighted column top to bottom, with no label', () => {
    const c = draw(fixture('comparison.dgmo'));
    const hl = c.querySelector('.comparison-highlight')!;
    const names = [...c.querySelectorAll('.comparison-col-name tspan')];
    const snow = names.find((t) => t.textContent === 'Snowflake')!;
    const x = num(hl, 'x');
    const w = num(hl, 'width');
    expect(num(snow, 'x')).toBeCloseTo(x + w / 2, 5);
    expect(c.textContent).not.toMatch(/highlight/i);
  });

  it('fills the highlighted column in the colour its line names', () => {
    const src = fixture('comparison.dgmo');
    const plain = draw(src).querySelector('.comparison-highlight')!;
    const teal = draw(
      src.replace(/^(\s+)highlight$/m, '$1highlight teal')
    ).querySelector('.comparison-highlight')!;
    expect(teal.getAttribute('fill')).not.toBe(plain.getAttribute('fill'));
  });

  it('swaps the axes under direction-tb', () => {
    const c = draw(fixture('comparison-tb.dgmo'));
    expect(
      [...c.querySelectorAll('.comparison-row-name')].map((t) => t.textContent)
    ).toEqual(['Billing', 'Search', 'Accounts']);
    expect(c.querySelectorAll('.comparison-col-name')).toHaveLength(4);
    // The highlight is a row now: as wide as the table.
    const hl = c.querySelector('.comparison-highlight')!;
    const rules = [...c.querySelectorAll('.comparison-rules line')];
    expect(num(hl, 'width')).toBeCloseTo(
      num(rules[0]!, 'x2') - num(rules[0]!, 'x1'),
      5
    );
  });

  it('tints a ranked number row, as a chip in the highlighted column', () => {
    const c = draw(fixture('comparison-scales.dgmo'));
    expect(c.querySelectorAll('.comparison-number-tint')).toHaveLength(2);
    expect(c.querySelectorAll('.comparison-number-chip')).toHaveLength(1);
  });

  it('keeps a mixed-unit row plain', () => {
    const c = draw(`comparison V
criteria
  Cost  lower-better
A
  Cost: $3
B
  Cost: 4 EUR
`);
    expect(
      c.querySelectorAll('.comparison-number-tint, .comparison-number-chip')
    ).toHaveLength(0);
  });

  it('colours cells by the active cell-colour group, never with a tint behind the cell, and pairs them with the legend', () => {
    const c = draw(fixture('comparison-scales.dgmo'));
    const tinted = c.querySelectorAll('.comparison-cell[data-tag-risk]');
    expect(tinted).toHaveLength(4);
    expect(c.querySelectorAll('.comparison-cell-tint')).toHaveLength(0);
    expect(c.querySelector('.dgmo-legend')).not.toBeNull();
    const none = draw(
      fixture('comparison-scales.dgmo').replace(
        'criteria',
        'active-tag none\ncriteria'
      )
    );
    expect(none.querySelectorAll('.comparison-cell-tint')).toHaveLength(0);
  });

  it('draws a legend line per declared scale in use, none for a preset, hidden by no-legend', () => {
    const c = draw(fixture('comparison-scales.dgmo'));
    // Status is the built-in status preset: its dots say what they mean.
    expect(
      [...c.querySelectorAll('.comparison-legend-scale')].map(
        (t) => t.textContent
      )
    ).toEqual(['Fit', 'Effort']);
    for (const preset of ['stars', 'status', 'score', 'trend', 'halves']) {
      const p = draw(`comparison P
scale ${preset}
criteria
  One
A
  One: ${preset === 'stars' ? '3/5' : preset === 'status' ? 'green' : preset === 'score' ? '3' : preset === 'trend' ? 'up' : 'half'}
`);
      expect(p.querySelector('.comparison-scale-legend'), preset).toBeNull();
    }
    const hidden = draw(
      fixture('comparison-scales.dgmo').replace(
        'criteria',
        'no-legend\ncriteria'
      )
    );
    expect(hidden.querySelector('.comparison-scale-legend')).toBeNull();
    expect(hidden.querySelector('.dgmo-legend')).toBeNull();
  });

  it('puts a dot beside text, and colours an uncoloured glyph, by the cell-colour tag', () => {
    const c = draw(`comparison Risk
scale check
tag Risk as r
  Low   green
  High  red
criteria
  Skills
  SQL
A
  Skills: we'd have to hire, r: High
  SQL: yes, r: Low
`);
    const text = c.querySelector('.comparison-cell[data-tag-risk="high"]')!;
    expect(text.querySelector('.comparison-tag-dot')).not.toBeNull();
    const mark = c.querySelector('.comparison-cell[data-tag-risk="low"]')!;
    expect(mark.querySelector('.comparison-tag-dot')).toBeNull();
    const green = palette.colors.green.toLowerCase();
    expect(mark.innerHTML.toLowerCase()).toContain(green);
  });

  it('puts every glyph in a row on one line, notes or not', () => {
    const c = draw(`comparison Contract renewals
scale halves
criteria
  Price holds
A
  Price holds: full
B
  Price holds: half
    a 4% rise is capped
C
  Price holds: none
    rises with their own costs, which they do not publish, and the last two renewals each added more
`);
    const row = c.querySelector('.comparison-row')!;
    const ys = [...row.querySelectorAll('.comparison-cell')].map((cell) => {
      const m = cell.querySelector('circle, path')!;
      return (
        m.getAttribute('cy') ??
        m.getAttribute('d')!.match(/[\d.]+[ ,]([\d.]+)/)![1]
      );
    });
    expect(new Set(ys.map((y) => Number(y).toFixed(2))).size).toBe(1);
  });

  it('draws at its own width whatever the pane, for the host to fit and centre', () => {
    const parsed = parseComparison(fixture('comparison.dgmo'), palette);
    const wide = document.createElement('div');
    vi.spyOn(wide, 'getBoundingClientRect').mockReturnValue({
      width: 3000,
    } as DOMRect);
    renderComparison(wide, parsed, palette, false);
    const natural = draw(fixture('comparison.dgmo')).querySelector('svg')!;
    expect(wide.querySelector('svg')!.getAttribute('viewBox')).toBe(
      natural.getAttribute('viewBox')
    );
  });

  it('dims the other columns while a column header is hovered', () => {
    const svg = draw(fixture('comparison.dgmo')).querySelector('svg')!;
    expect(svg.querySelectorAll('.comparison-col[data-col]')).toHaveLength(3);
    const css = hoverCssFor(svg.outerHTML, 'comparison');
    for (const j of ['0', '1', '2'])
      expect(css).toContain(
        `svg:has(.comparison-col[data-col="${j}"]:hover) :is(.comparison-cell:not([data-col="${j}"])`
      );
  });

  it('hovering a cell is a cross-hair: its row and its column stay', () => {
    const svg = draw(fixture('comparison.dgmo')).querySelector('svg')!;
    const cells = svg.querySelectorAll('.comparison-cell');
    // Every cell and every row label has a full-size hit rect (#2863).
    expect(svg.querySelectorAll('.comparison-cell-hit')).toHaveLength(
      cells.length
    );
    expect(svg.querySelectorAll('.comparison-row-hit')).toHaveLength(
      svg.querySelectorAll('.comparison-row').length
    );
    const css = hoverCssFor(svg.outerHTML, 'comparison');
    for (const j of ['0', '1', '2'])
      expect(css).toContain(
        `svg:has(.comparison-cell[data-col="${j}"]:hover) :is(.comparison-row:not(:hover) .comparison-cell:not([data-col="${j}"]),.comparison-row:not(:hover) .comparison-row-name,.comparison-col:not([data-col="${j}"]))`
      );
    // The whole-row dim stands only while no cell is hovered; a dimmed row
    // group could not un-dim the hovered column's cell inside it.
    expect(css).toContain(
      'svg:has(.comparison-row:hover):not(:has(.comparison-cell:hover)) .comparison-row:not(:hover)'
    );
    expect(css).not.toMatch(
      /svg:has\(\.comparison-row:hover\) \.comparison-row:not/
    );
  });

  it('draws through render() in the dark theme', async () => {
    const { svg } = await render(fixture('comparison-scales.dgmo'), {
      theme: 'dark',
    });
    expect(svg).toContain('comparison-table');
    expect(svg).not.toContain('NaN');
  });
});
