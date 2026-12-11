// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { resolveColor } from '../src/colors';
import { parseComparison } from '../src/comparison/parser';
import { renderComparison } from '../src/comparison/renderer';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';
import { foldAtLine } from '../src/utils/fold-at-line';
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

  it('draws a legend line per declared scale in use and per coloured preset, hidden by no-legend', () => {
    const c = draw(fixture('comparison-scales.dgmo'));
    // Status is the built-in status preset: its words are its colours.
    expect(
      [...c.querySelectorAll('.comparison-legend-scale')].map(
        (t) => t.textContent
      )
    ).toEqual(['Fit', 'Effort']);
    const sample: Record<string, string> = {
      check: 'yes',
      stars: '3/5',
      status: 'green',
      score: '3',
      trend: 'up',
      pugh: 'same',
      harvey: 'half',
      halves: 'half',
    };
    const legendFor = (preset: string, extra = '') =>
      draw(`comparison P
${extra}scale ${preset}
criteria
  One
A
  One: ${sample[preset]}
`).querySelector('.comparison-scale-legend');
    // A verdict preset's colour is not in its words, so it earns a line.
    for (const preset of ['check', 'stars', 'score', 'trend', 'pugh'])
      expect(legendFor(preset), preset).not.toBeNull();
    for (const preset of ['status', 'harvey', 'halves'])
      expect(legendFor(preset), preset).toBeNull();
    // With the colour off, the glyphs say it all again.
    expect(legendFor('trend', 'no-auto-color\n')).toBeNull();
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
    // Harvey is an amount scale, so its glyphs are uncoloured.
    const c = draw(`comparison Risk
scale harvey
tag Risk as r
  Low   green
  High  red
criteria
  Skills
  SQL
A
  Skills: we'd have to hire, r: High
  SQL: full, r: Low
`);
    const text = c.querySelector('.comparison-cell[data-tag-risk="high"]')!;
    expect(text.querySelector('.comparison-tag-dot')).not.toBeNull();
    const mark = c.querySelector('.comparison-cell[data-tag-risk="low"]')!;
    expect(mark.querySelector('.comparison-tag-dot')).toBeNull();
    const green = palette.colors.green.toLowerCase();
    expect(mark.innerHTML.toLowerCase()).toContain(green);
  });

  it('recolours a verdict glyph by its tag, and keeps a dot beside a status dot (#2917)', () => {
    const c = draw(`comparison Risk
scale check
tag Risk as r
  Low   blue
  High  purple
criteria
  Retries
  Health  scale: status
A
  Retries: yes, r: Low
  Health: red, r: High
`);
    const glyph = c.querySelector('.comparison-cell[data-tag-risk="low"]')!;
    expect(glyph.querySelector('.comparison-tag-dot')).toBeNull();
    expect(glyph.innerHTML.toLowerCase()).toContain(
      palette.colors.blue.toLowerCase()
    );
    expect(glyph.innerHTML.toLowerCase()).not.toContain(
      palette.colors.green.toLowerCase()
    );
    // A status dot's colour is its meaning: the tag goes beside it.
    const dot = c.querySelector('.comparison-cell[data-tag-risk="high"]')!;
    expect(dot.querySelector('.comparison-tag-dot')).not.toBeNull();
  });

  it("lists an extended status scale's own values in its legend, not the colour words (#2917)", () => {
    const c = draw(`comparison Health
tag Status marks
  Blocked purple
criteria
  Errors  scale: status
A
  Errors: blocked
B
  Errors: green
`);
    const legend = c.querySelector('.comparison-scale-legend')!;
    expect(legend).not.toBeNull();
    const values = [...legend.querySelectorAll('.comparison-legend-value')].map(
      (v) => v.textContent
    );
    expect(values).toEqual(['Blocked']);
  });

  it("keeps a tag dot beside a mark on the author's own ramp, dots or colored (#2917)", () => {
    const c = draw(`comparison Risk
tag Risk as r
  Low   blue
tag Phase marks dots
  Not started
  Done
tag Effort marks stars colored
  Painful
  Easy
criteria
  Writes  scale: Phase
  Cost    scale: Effort
A
  Writes: Done, r: Low
  Cost: Painful, r: Low
`);
    const cells = [
      ...c.querySelectorAll('.comparison-cell[data-tag-risk="low"]'),
    ];
    expect(cells.length).toBe(2);
    for (const cell of cells)
      expect(cell.querySelector('.comparison-tag-dot')).not.toBeNull();
  });

  it('recolours a glyph of a verdict preset the author extended (#2917)', () => {
    const c = draw(`comparison Q4
tag Risk as r
  Low   blue
tag Trend marks arrows
  sideways flat
criteria
  Weekly  scale: trend
A
  Weekly: up, r: Low
`);
    const glyph = c.querySelector('.comparison-cell[data-tag-risk="low"]')!;
    expect(glyph.querySelector('.comparison-tag-dot')).toBeNull();
    expect(glyph.innerHTML.toLowerCase()).toContain(
      palette.colors.blue.toLowerCase()
    );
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

  it('pairs the scale legend with the cells on hover, both ways (#2905)', () => {
    const svg = draw(`comparison Service health
scale status
tag Work as w marks dots
  Not started gray
  Blocked red
  Done green

criteria
  Error rate
  Migration  scale: Work

Web
  Error rate: green
  Migration: Done

API
  Error rate: orange
  Migration: Blocked
`).querySelector('svg')!;
    const items = svg.querySelectorAll('.comparison-legend-item');
    expect([...items].map((i) => i.getAttribute('data-scale-value'))).toEqual([
      'Work:Not started',
      'Work:Blocked',
      'Work:Done',
    ]);
    expect(svg.querySelectorAll('.comparison-legend-hit')).toHaveLength(3);
    const done = svg.querySelectorAll(
      '.comparison-cell[data-scale-value="Work:Done"]'
    );
    expect(done).toHaveLength(1);
    const css = hoverCssFor(svg.outerHTML, 'comparison');
    const sv = '[data-scale-value="Work:Done"]';
    expect(css).toContain(
      `svg:has(.comparison-legend-item${sv}:hover) :is(.comparison-cell:not(${sv}),.comparison-legend-item:not(${sv}))`
    );
    expect(css).toContain(
      `svg:has(.comparison-cell${sv}:hover):has(.comparison-legend-item${sv}) .comparison-legend-item:not(${sv})`
    );
    // A row dims the entries it never uses; a glyph-less row dims none (#2913).
    expect(css).toContain(
      `svg:has(.comparison-row:hover .comparison-cell[data-scale-value]):not(:has(.comparison-row:hover .comparison-cell${sv})) .comparison-legend-item${sv}`
    );
  });

  describe('automatic colour (#2872, #2873, #2874)', () => {
    const c = palette.colors;
    /** Every stroke or fill a cell's mark draws with. */
    const inks = (cell: Element | undefined) =>
      new Set(
        [...(cell?.querySelectorAll('.comparison-mark *') ?? [])].flatMap(
          (el) =>
            ['stroke', 'fill']
              .map((a) => el.getAttribute(a))
              .filter((v): v is string => !!v && v !== 'none')
              .map((v) => v.toLowerCase())
        )
      );
    const cells = (svg: HTMLElement) => [
      ...svg.querySelectorAll('.comparison-table .comparison-cell'),
    ];
    const trend = (extra = '', row = 'Support tickets') =>
      draw(`comparison Q4
${extra}scale trend
criteria
  ${row}

Down
  Support: down
Flat
  Support: flat
Up
  Support: up
`);

    it('draws a verdict preset red to green, its no-change middle gray', () => {
      const [down, flat, up] = cells(trend());
      expect(inks(down)).toContain(c.red.toLowerCase());
      expect(inks(flat)).toContain(c.gray.toLowerCase());
      expect(inks(up)).toContain(c.green.toLowerCase());
    });

    it('turns the colours end for end in a lower-better row', () => {
      const [down, flat, up] = cells(
        trend('', 'Support tickets  lower-better')
      );
      expect(inks(down)).toContain(c.green.toLowerCase());
      expect(inks(flat)).toContain(c.gray.toLowerCase());
      expect(inks(up)).toContain(c.red.toLowerCase());
    });

    it('draws every mark in the text colour under no-auto-color', () => {
      for (const cell of cells(trend('no-auto-color\n')))
        expect([...inks(cell)]).toEqual([palette.text.toLowerCase()]);
    });

    it('keeps an amount preset in the text colour', () => {
      const svg = draw(fixture('comparison.dgmo'));
      const marks = cells(svg).filter((x) =>
        x.querySelector('.comparison-mark')
      );
      expect(marks.length).toBeGreaterThan(0);
      for (const cell of marks)
        expect(inks(cell)).toContain(palette.text.toLowerCase());
      for (const cell of marks)
        for (const hue of ['red', 'green'] as const)
          expect(inks(cell)).not.toContain(c[hue].toLowerCase());
    });

    it('draws a status cell in the palette colour it names, written colours surviving no-auto-color', () => {
      for (const extra of ['', 'no-auto-color\n']) {
        const svg = draw(`comparison S
${extra}scale status
criteria
  Health
A
  Health: orange
B
  Health: purple
`);
        const [orange, purple] = cells(svg);
        expect(inks(orange)).toContain(c.orange.toLowerCase());
        expect(inks(purple)).toContain(c.purple.toLowerCase());
      }
    });

    it('lists a declared scale with its own colours in the legend', () => {
      const svg = draw(`comparison W
tag Work marks dots
  Not started gray
  Blocked red
  In progress orange
  Done green
criteria
  Build
A
  Build: Blocked
`);
      const legend = svg.querySelector('.comparison-scale-legend')!;
      expect(
        [...legend.querySelectorAll('.comparison-legend-value')].map(
          (t) => t.textContent
        )
      ).toEqual(['Not started', 'Blocked', 'In progress', 'Done']);
      expect(legend.innerHTML.toLowerCase()).toContain(c.orange.toLowerCase());
    });
  });

  describe('criteria groups (#2875)', () => {
    const grouped = `comparison Where the nightly analytics jobs run
criteria
  [Fit] teal
    Handles 2 TB a night
    Our SQL dialect
  [People] purple
    On-call burden
    Upgrades
  Compute per month
BigQuery
  Handles: full
  Our SQL: half
  On-call: full
  Upgrades: full
  Compute: $3,800
Snowflake  highlight
  Handles: full
  Our SQL: full
  On-call: full
  Upgrades: full
  Compute: $2,900
`;
    const bandOf = (g: Element) => g.querySelector('.comparison-group-band')!;
    const railOf = (g: Element) => g.querySelector('.comparison-group-rail')!;
    const rowOf = (svg: Element, name: string) =>
      [...svg.querySelectorAll('.comparison-row')]
        .find((r) =>
          r.querySelector('.comparison-row-name')!.textContent!.startsWith(name)
        )!
        .querySelector('.comparison-row-hit')!;

    it('draws each group as a band across the whole table, not a pill', () => {
      const svg = draw(grouped);
      const groups = [...svg.querySelectorAll('.comparison-group')];
      expect(groups.map((g) => g.textContent)).toEqual(['Fit', 'People']);
      const rules = [...svg.querySelectorAll('.comparison-rules line')];
      const x1 = num(rules[0]!, 'x1');
      const x2 = num(rules[0]!, 'x2');
      for (const g of groups) {
        const b = bandOf(g);
        expect(num(b, 'x')).toBeCloseTo(x1, 5);
        expect(num(b, 'width')).toBeCloseTo(x2 - x1, 5);
        // Not a pill: a pill's corner radius is half its height.
        expect(num(b, 'rx')).toBeLessThan(num(b, 'height') / 2);
      }
    });

    it('runs a rail in the group colour from its band down to its last row, and no further', () => {
      const svg = draw(grouped);
      const [fit, people] = [...svg.querySelectorAll('.comparison-group')];
      const teal = (resolveColor('teal', palette) ?? '').toLowerCase();
      const purple = (resolveColor('purple', palette) ?? '').toLowerCase();
      expect(railOf(fit!).getAttribute('fill')!.toLowerCase()).toBe(teal);
      expect(railOf(people!).getAttribute('fill')!.toLowerCase()).toBe(purple);
      for (const [g, first, last] of [
        [fit!, 'Handles', 'Our SQL'],
        [people!, 'On-call', 'Upgrades'],
      ] as const) {
        const rail = railOf(g);
        const top = num(rail, 'y');
        const foot = top + num(rail, 'height');
        expect(top).toBeCloseTo(num(bandOf(g), 'y'), 5);
        const firstRow = rowOf(svg, first);
        const lastRow = rowOf(svg, last);
        expect(foot).toBeGreaterThan(num(firstRow, 'y'));
        expect(foot).toBeGreaterThan(
          num(lastRow, 'y') + num(lastRow, 'height') / 2
        );
        expect(foot).toBeLessThanOrEqual(
          num(lastRow, 'y') + num(lastRow, 'height')
        );
      }
      // The ungrouped row after the People group is outside its rail.
      const compute = rowOf(svg, 'Compute');
      const peopleRail = railOf(people!);
      expect(
        num(peopleRail, 'y') + num(peopleRail, 'height')
      ).toBeLessThanOrEqual(num(compute, 'y'));
    });

    it('never widens the label column for a long group name', () => {
      const short = draw(grouped);
      const long = draw(
        grouped.replace(
          '[Fit] teal',
          '[Fit for a two terabyte nightly workload] teal'
        )
      );
      expect(long.querySelector('svg')!.getAttribute('width')).toBe(
        short.querySelector('svg')!.getAttribute('width')
      );
    });

    it('under direction-tb, bands the group columns with the rail along the foot', () => {
      const svg = draw(
        grouped.replace('criteria\n', 'direction-tb\ncriteria\n')
      );
      const groups = [...svg.querySelectorAll('.comparison-group')];
      expect(groups.map((g) => g.textContent)).toEqual(['Fit', 'People']);
      const cols = [...svg.querySelectorAll('.comparison-col-hit')];
      const [fit] = groups;
      const b = bandOf(fit!);
      const rail = railOf(fit!);
      // Fit heads the first two columns.
      expect(num(b, 'x')).toBeGreaterThanOrEqual(num(cols[0]!, 'x'));
      expect(num(b, 'x') + num(b, 'width')).toBeLessThanOrEqual(
        num(cols[1]!, 'x') + num(cols[1]!, 'width')
      );
      expect(num(b, 'x') + num(b, 'width')).toBeGreaterThan(num(cols[1]!, 'x'));
      expect(num(rail, 'y') + num(rail, 'height')).toBeCloseTo(
        num(b, 'y') + num(b, 'height'),
        5
      );
      expect(num(rail, 'width')).toBeCloseTo(num(b, 'width'), 5);
    });

    describe('folding a group (#2875)', () => {
      const drawWith = (src: string, collapsedGroups?: ReadonlySet<string>) => {
        const parsed = parseComparison(src, palette);
        const container = document.createElement('div');
        vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
          width: 0,
        } as DOMRect);
        renderComparison(container, parsed, palette, false, {
          exportMode: true,
          ...(collapsedGroups && { collapsedGroups }),
        });
        return container;
      };
      const folded = grouped.replace(
        '[People] purple',
        '[People] purple collapsed'
      );
      const groupNamed = (svg: Element, name: string) =>
        [...svg.querySelectorAll('.comparison-group')].find(
          (g) => g.querySelector('.comparison-group-name')!.textContent === name
        )!;
      const rowNames = (svg: Element) =>
        [...svg.querySelectorAll('.comparison-row-name')].map(
          (t) => t.textContent
        );

      it('reads `collapsed` after the colour and keeps the colour', () => {
        const parsed = parseComparison(folded, palette);
        expect(
          parsed.groups.map((g) => [g.name, g.color, !!g.collapsed])
        ).toEqual([
          ['Fit', 'teal', false],
          ['People', 'purple', true],
        ]);
        expect(parsed.diagnostics).toEqual([]);
        const bare = parseComparison(
          grouped.replace('[People] purple', '[People] collapsed'),
          palette
        );
        expect(bare.groups[1]!.collapsed).toBe(true);
        expect(bare.groups[1]!.color).toBeUndefined();
      });

      it('folds a source-collapsed group to its band, with the hidden count', () => {
        const svg = drawWith(folded);
        expect(rowNames(svg)).toEqual([
          'Handles 2 TB a night',
          'Our SQL dialect',
          'Compute per month',
        ]);
        const people = groupNamed(svg, 'People');
        expect(people.getAttribute('data-group-toggle')).toBe('People');
        expect(people.getAttribute('aria-expanded')).toBe('false');
        expect(people.getAttribute('data-collapsed')).toBe('1');
        expect(
          people.querySelector('.comparison-group-count')!.textContent
        ).toBe('2 criteria');
        expect(people.querySelectorAll('.dgmo-collapse-bar')).toHaveLength(1);
        expect(people.querySelector('.comparison-group-rail')).toBeNull();
        const purple = (resolveColor('purple', palette) ?? '').toLowerCase();
        expect(
          people
            .querySelector('.dgmo-collapse-bar')!
            .getAttribute('fill')!
            .toLowerCase()
        ).toBe(purple);
        // The ungrouped row starts right under the folded band.
        const band = people.querySelector('.comparison-group-band')!;
        const compute = rowOf(svg, 'Compute');
        expect(num(compute, 'y')).toBeGreaterThanOrEqual(
          num(band, 'y') + num(band, 'height')
        );
        expect(num(compute, 'y')).toBeLessThan(
          num(band, 'y') + num(band, 'height') + 10
        );
        // The open group is untouched: a toggle that says so, its rail, no bar.
        const fit = groupNamed(svg, 'Fit');
        expect(fit.getAttribute('aria-expanded')).toBe('true');
        expect(fit.querySelectorAll('.dgmo-collapse-bar')).toHaveLength(0);
        expect(fit.querySelector('.comparison-group-rail')).not.toBeNull();
        expect(fit.querySelector('.comparison-group-count')).toBeNull();
      });

      it('draws the folded table shorter, its cells gone', () => {
        const open = drawWith(grouped);
        const shut = drawWith(folded);
        const h = (svg: Element) =>
          Number(svg.querySelector('svg')!.getAttribute('height'));
        expect(h(shut)).toBeLessThan(h(open));
        expect(shut.querySelectorAll('.comparison-row')).toHaveLength(3);
        expect(shut.textContent).not.toMatch(/On-call|Upgrades/);
      });

      it('takes a runtime set over the source markers', () => {
        const fitShut = drawWith(grouped, new Set(['Fit']));
        expect(rowNames(fitShut)).toEqual([
          'On-call burden',
          'Upgrades',
          'Compute per month',
        ]);
        expect(groupNamed(fitShut, 'Fit').getAttribute('aria-expanded')).toBe(
          'false'
        );
        // An empty set opens a group the source folded: a click can expand.
        const reopened = drawWith(folded, new Set());
        expect(rowNames(reopened)).toHaveLength(5);
        expect(
          groupNamed(reopened, 'People').getAttribute('aria-expanded')
        ).toBe('true');
      });

      it('under direction-tb, keeps one empty column under the folded band', () => {
        const svg = drawWith(
          folded.replace('criteria\n', 'direction-tb\ncriteria\n')
        );
        expect(
          [...svg.querySelectorAll('.comparison-col-name')].map(
            (t) => t.textContent
          )
        ).toEqual([
          'Handles 2 TB a night',
          'Our SQL dialect',
          'Compute per month',
        ]);
        const people = groupNamed(svg, 'People');
        expect(people.getAttribute('aria-expanded')).toBe('false');
        expect(
          people.querySelector('.comparison-group-count')!.textContent
        ).toBe('2 criteria');
        expect(svg.textContent).not.toMatch(/On-call|Upgrades/);
        expect(svg.innerHTML).not.toContain('NaN');
      });

      it('folds from share-link lines in the static render', async () => {
        const line =
          grouped.split('\n').findIndex((l) => l.includes('[Fit]')) + 1;
        const { svg } = await render(grouped, {
          theme: 'light',
          viewState: { cs: [line] },
        });
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        expect(
          [...doc.querySelectorAll('.comparison-row-name')].map(
            (t) => t.textContent
          )
        ).toEqual(['On-call burden', 'Upgrades', 'Compute per month']);
      });

      it('writes the fold back to the group header line', () => {
        const line =
          grouped.split('\n').findIndex((l) => l.includes('[People]')) + 1;
        const shut = foldAtLine(grouped, line, true)!;
        expect(shut.split('\n')[line - 1]).toBe(
          '  [People] purple collapsed: true'
        );
        // The written form parses as folded, colour kept.
        const g = parseComparison(shut, palette).groups[1]!;
        expect([g.color, g.collapsed]).toEqual(['purple', true]);
        expect(parseComparison(shut, palette).diagnostics).toEqual([]);
        expect(foldAtLine(shut, line, false)).toBe(grouped);
      });
    });
  });

  it('draws through render() in the dark theme', async () => {
    const { svg } = await render(fixture('comparison-scales.dgmo'), {
      theme: 'dark',
    });
    expect(svg).toContain('comparison-table');
    expect(svg).not.toContain('NaN');
  });
});
