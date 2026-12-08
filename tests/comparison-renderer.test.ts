// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseComparison } from '../src/comparison/parser';
import { renderComparison } from '../src/comparison/renderer';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';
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

  it('tints cells by the active cell-colour group and pairs them with the legend', () => {
    const c = draw(fixture('comparison-scales.dgmo'));
    const tinted = c.querySelectorAll('.comparison-cell[data-tag-risk]');
    expect(tinted).toHaveLength(4);
    expect(c.querySelector('.dgmo-legend')).not.toBeNull();
    const none = draw(
      fixture('comparison-scales.dgmo').replace(
        'criteria',
        'active-tag none\ncriteria'
      )
    );
    expect(none.querySelectorAll('.comparison-cell-tint')).toHaveLength(0);
  });

  it('draws a legend line per scale in use, hidden by no-legend', () => {
    const c = draw(fixture('comparison-scales.dgmo'));
    expect(
      [...c.querySelectorAll('.comparison-legend-scale')].map(
        (t) => t.textContent
      )
    ).toEqual(['Fit', 'Effort', 'Status']);
    const hidden = draw(
      fixture('comparison-scales.dgmo').replace(
        'criteria',
        'no-legend\ncriteria'
      )
    );
    expect(hidden.querySelector('.comparison-scale-legend')).toBeNull();
    expect(hidden.querySelector('.dgmo-legend')).toBeNull();
  });

  it('draws through render() in the dark theme', async () => {
    const { svg } = await render(fixture('comparison-scales.dgmo'), {
      theme: 'dark',
    });
    expect(svg).toContain('comparison-table');
    expect(svg).not.toContain('NaN');
  });
});
