import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { loadMapData } from '../src/map/load-data';
import { render } from '../src/render';
import {
  buildHoverCss,
  escCssString,
  injectHoverStyles,
  HOVER_SPECS,
  MAX_HOVER_GROUPS,
  type HoverSpec,
} from '../src/utils/hover-styles';

const ENUM: HoverSpec = {
  markSelector: '.dgmo-datum',
  strategy: 'enumerated',
  groupAttr: 'data-emph-key',
};

describe('escCssString (F16)', () => {
  it('escapes quote, backslash, newline, controls per CSS <string> spec', () => {
    expect(escCssString('a"b')).toBe('a\\"b');
    expect(escCssString('a\\b')).toBe('a\\\\b');
    expect(escCssString('a\nb')).toBe('a\\a b'); // newline → \A (0x0a) + space
    expect(escCssString('a\tb')).toBe('a\\9 b');
  });
  it('leaves ordinary + unicode chars intact', () => {
    expect(escCssString('Sales 2024')).toBe('Sales 2024');
    expect(escCssString('café 🚀')).toBe('café 🚀');
  });
  it('neutralizes `<` so a </style> raw-text breakout is impossible (security)', () => {
    const out = escCssString('a</style><script>x');
    expect(out).not.toContain('<');
    expect(out).toContain('\\3c ');
  });
});

describe('injectHoverStyles — no </style> breakout via malicious label', () => {
  it('a label containing </style> cannot terminate the injected style element', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<path class="dgmo-datum" data-emph-key="a</style><script>evil()</script>b"/>' +
      '</svg>';
    const out = injectHoverStyles(svg, 'pie', { bakeHover: true });
    // The style block must contain no raw </style> that would close it early.
    const styleBody = out.slice(
      out.indexOf('<style>') + 7,
      out.indexOf('</style>')
    );
    expect(styleBody.toLowerCase()).not.toContain('</style');
    expect(styleBody).toContain('\\3c '); // escaped `<`
  });
});

describe('buildHoverCss — enumerated (AC1)', () => {
  it('emits one self rule + exactly one cross rule per value', () => {
    const css = buildHoverCss(ENUM, { values: ['A', 'B', 'C'] }, 'dim');
    expect(css).toContain('.dgmo-datum:hover{');
    // one :not() dim rule per value
    const notRules = css.match(/:not\(\[data-emph-key=/g) ?? [];
    expect(notRules).toHaveLength(3);
    expect(css).toContain(
      'svg:has(.dgmo-datum[data-emph-key="A"]:hover) .dgmo-datum:not([data-emph-key="A"]){opacity:0.4}'
    );
  });

  it('escapes adversarial values inside the selector (AC1b)', () => {
    const css = buildHoverCss(ENUM, { values: ['a"b', 'x\\y'] }, 'dim');
    expect(css).toContain('[data-emph-key="a\\"b"]');
    expect(css).toContain('[data-emph-key="x\\\\y"]');
    // one bad value does not truncate the sibling rule
    expect((css.match(/svg:has/g) ?? []).length).toBe(2);
  });
});

describe('buildHoverCss — structural (AC1e)', () => {
  it('emits a single :not(:hover) rule, no enumeration', () => {
    const spec: HoverSpec = {
      markSelector: 'g.dgmo-series',
      strategy: 'structural',
      groupSelector: 'g.dgmo-series',
    };
    const css = buildHoverCss(spec, {}, 'dim');
    expect(css).toContain(
      'svg:has(g.dgmo-series:hover) g.dgmo-series:not(:hover){opacity:0.4}'
    );
    expect((css.match(/svg:has/g) ?? []).length).toBe(1);
  });
});

describe('buildHoverCss — emphasis lift vs dim (AC1f)', () => {
  it('lift targets matched marks with filter and emits no :not() dim', () => {
    const css = buildHoverCss(ENUM, { values: ['A'] }, 'lift');
    expect(css).toContain(
      'svg:has(.dgmo-datum[data-emph-key="A"]:hover) .dgmo-datum[data-emph-key="A"]{filter:'
    );
    expect(css).not.toContain(':not([data-emph-key=');
    expect(css).not.toContain('opacity:0.4');
  });
  it('lift is the default (visible filter emphasis, not a no-op)', () => {
    const css = buildHoverCss(ENUM, { values: ['A'] });
    expect(css).toContain('filter:');
  });
  it('dim targets :not(match) with opacity', () => {
    const css = buildHoverCss(ENUM, { values: ['A'] }, 'dim');
    expect(css).toContain(':not([data-emph-key="A"]){opacity:0.4}');
  });
});

describe('buildHoverCss — legend pairing casing (AC1h / F2)', () => {
  it('matches data-legend-entry lowercased but the group attr raw', () => {
    const spec: HoverSpec = { ...ENUM, legend: true };
    const css = buildHoverCss(spec, { values: ['Sales'] }, 'dim');
    expect(css).toContain('[data-legend-entry="sales"]:hover');
    expect(css).toContain(':not([data-emph-key="Sales"])');
  });
});

describe('buildHoverCss — the mark→legend mirror (diagrammo/diagrammo#852)', () => {
  it('dim: hovering a mark dims every legend entry but its own', () => {
    const spec: HoverSpec = { ...ENUM, legend: true };
    const css = buildHoverCss(spec, { values: ['Sales'] }, 'dim');
    expect(css).toContain(
      'svg:has(.dgmo-datum[data-emph-key="Sales"]:hover):has([data-legend-entry="sales"]) [data-legend-entry]:not([data-legend-entry="sales"]){opacity:0.4}'
    );
  });

  it('lift: hovering a mark lifts its legend entry, with no :not() dim', () => {
    const spec: HoverSpec = { ...ENUM, legend: true };
    const css = buildHoverCss(spec, { values: ['Sales'] }, 'lift');
    expect(css).toContain(
      'svg:has(.dgmo-datum[data-emph-key="Sales"]:hover) [data-legend-entry="sales"]{filter:'
    );
    expect(css).not.toContain(':not([data-legend-entry=');
  });

  it('emits one mirror rule per value, alongside the forward one', () => {
    const spec: HoverSpec = { ...ENUM, legend: true };
    const css = buildHoverCss(spec, { values: ['A', 'B'] }, 'dim');
    const forward = css.match(/svg:has\(\[data-legend-entry=/g) ?? [];
    const mirror = css.match(/\) \[data-legend-entry\]:not\(/g) ?? [];
    expect(forward).toHaveLength(2);
    expect(mirror).toHaveLength(2);
  });

  it('is emitted for a tag-group legend on a non-enumerated chart too', () => {
    // The graph family: cross rules are node→edge, the legend pairs on its own
    // tag attr. The mirror rides with the forward rule at that site as well.
    const spec: HoverSpec = {
      markSelector: '.org-node',
      strategy: 'connection',
      hoverSelector: '.org-node',
      hoverAttr: 'data-node-id',
      edgeSelector: '.org-edge',
      fromAttr: 'data-from',
      toAttr: 'data-to',
      legend: true,
      emphasis: 'dim',
    };
    const css = buildHoverCss(
      spec,
      { ids: [], legendAttr: 'data-tag-rank', legendValues: ['captain'] },
      'dim'
    );
    expect(css).toContain(
      'svg:has(.org-node[data-tag-rank="captain"]:hover):has([data-legend-entry="captain"]) [data-legend-entry]:not([data-legend-entry="captain"])'
    );
  });

  it('escapes the mirror literals exactly as the forward rule does', () => {
    const spec: HoverSpec = { ...ENUM, legend: true };
    const css = buildHoverCss(spec, { values: ['a"b'] }, 'dim');
    expect(css).toContain('[data-emph-key="a\\"b"]:hover');
    expect(css).toContain(
      '[data-legend-entry]:not([data-legend-entry="a\\"b"])'
    );
  });

  it('a pairing still counts ONCE against the cap, not once per direction', () => {
    // 20 values was the legend ceiling before the mirror existed; adding a
    // third rule per value must not retire cross-highlighting a chart has.
    const spec: HoverSpec = { ...ENUM, legend: true };
    const values = Array.from({ length: 20 }, (_, i) => `v${i}`);
    const css = buildHoverCss(spec, { values }, 'dim');
    expect(css).not.toContain('exceeds cap');
    expect((css.match(/\) \[data-legend-entry\]:not\(/g) ?? []).length).toBe(
      20
    );
  });
});

describe('buildHoverCss — cap (AC1c / F10)', () => {
  it('bails to self-emphasis only past the cap, counting legend rules', () => {
    // 30 values × (enumerated + legend) = 60 > 40 → over cap
    const spec: HoverSpec = { ...ENUM, legend: true };
    const values = Array.from({ length: 30 }, (_, i) => `v${i}`);
    const css = buildHoverCss(spec, { values }, 'dim');
    expect(css).not.toContain('svg:has');
    expect(css).toContain('exceeds cap');
    expect(css).toContain('.dgmo-datum:hover{');
  });
  it('stays under cap when legend absent (30 < 40)', () => {
    const values = Array.from({ length: 30 }, (_, i) => `v${i}`);
    const css = buildHoverCss(ENUM, { values }, 'dim');
    expect((css.match(/svg:has/g) ?? []).length).toBe(30);
  });
});

describe('buildHoverCss — empty (AC2) + @media guard (AC1d)', () => {
  it('emits no cross rules for an empty value set', () => {
    const css = buildHoverCss(ENUM, { values: [] }, 'dim');
    expect(css).not.toContain('svg:has');
    expect(css).not.toContain('@media');
    expect(css).toContain('.dgmo-datum:hover'); // self rule still present
  });
  it('wraps cross rules in @media (hover:hover)', () => {
    const css = buildHoverCss(ENUM, { values: ['A'] }, 'dim');
    expect(css).toContain('@media (hover:hover){');
  });
  it('omits self rule when selfEmphasis:false', () => {
    const css = buildHoverCss(
      { ...ENUM, selfEmphasis: false },
      { values: [] },
      'dim'
    );
    expect(css).toBe('');
  });
});

describe('buildHoverCss — connection', () => {
  it('dims edges not incident to the hovered node', () => {
    const spec: HoverSpec = {
      markSelector: '.participant',
      strategy: 'connection',
      hoverSelector: '.participant',
      hoverAttr: 'data-participant-id',
      edgeSelector: '.message-arrow',
      fromAttr: 'data-from',
      toAttr: 'data-to',
    };
    const css = buildHoverCss(spec, { ids: ['n1'] }, 'dim');
    expect(css).toContain(
      'svg:has(.participant[data-participant-id="n1"]:hover) .message-arrow:not([data-from="n1"]):not([data-to="n1"]){opacity:0.4}'
    );
  });
});

describe('injectHoverStyles (AC1g / AC13 gate + self-derive)', () => {
  const pieSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">' +
    '<path class="dgmo-datum" data-emph-key="Rust"/>' +
    '<path class="dgmo-datum" data-emph-key="Go"/>' +
    '<path class="dgmo-datum" data-emph-key="Rust"/>' +
    '</svg>';

  it('no-op when bakeHover is off', () => {
    expect(injectHoverStyles(pieSvg, 'pie', { bakeHover: false })).toBe(pieSvg);
    expect(injectHoverStyles(pieSvg, 'pie')).toBe(pieSvg);
  });

  it('no-op for a chart type with no registry row', () => {
    expect(injectHoverStyles(pieSvg, 'wireframe', { bakeHover: true })).toBe(
      pieSvg
    );
  });

  it('injects exactly one <style> and self-derives distinct values', () => {
    const out = injectHoverStyles(pieSvg, 'pie', { bakeHover: true });
    expect((out.match(/<style>/g) ?? []).length).toBe(1);
    // distinct values only: Rust once, Go once (dedup)
    expect(out).toContain('[data-emph-key="Rust"]');
    expect(out).toContain('[data-emph-key="Go"]');
    // lift default → filter emphasis, marks untouched otherwise
    expect(out).toContain('filter:');
    // markup after </style> is the untouched original body
    expect(out).toContain('<path class="dgmo-datum" data-emph-key="Rust"/>');
  });

  it('splices the <style> immediately after the opening <svg> tag', () => {
    const out = injectHoverStyles(pieSvg, 'pie', { bakeHover: true });
    expect(out).toMatch(/<svg\b[^>]*><style>/);
  });

  it('emits only the self-emphasis floor when no group values are present (AC8)', () => {
    const bare = '<svg width="1" height="1"><path/></svg>';
    const out = injectHoverStyles(bare, 'pie', { bakeHover: true });
    expect(out).toContain('.dgmo-datum:hover'); // universal self floor
    expect(out).not.toContain('svg:has'); // no cross rules with zero values
  });
});

describe('injectHoverStyles — tag-active group discovery (F9)', () => {
  const tagSvg =
    '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<g data-legend-active="crew"></g>' +
    '<rect class="dgmo-treemap-cell" data-tag-crew="Deck"/>' +
    '<rect class="dgmo-treemap-cell" data-tag-crew="Galley"/>' +
    '<rect class="dgmo-treemap-cell" data-tag-crew="Deck"/>' +
    '</svg>';

  it('resolves data-tag-<slug> from data-legend-active and keys off it', () => {
    const out = injectHoverStyles(tagSvg, 'treemap', { bakeHover: true });
    expect(out).toContain('<style>');
    expect(out).toMatch(
      /svg:has\(\.dgmo-treemap-cell\[data-tag-crew="Deck"\]:hover\)/
    );
    // distinct values only (Deck once despite two cells)
    expect((out.match(/data-tag-crew="Deck"/g) ?? []).length).toBeGreaterThan(
      0
    );
    expect(out).toContain('data-tag-crew="Galley"');
  });

  it('legend pairing uses lowercased entry but the raw group-attr casing', () => {
    const out = injectHoverStyles(tagSvg, 'treemap', { bakeHover: true });
    expect(out).toContain('[data-legend-entry="deck"]:hover');
    expect(out).toContain('.dgmo-treemap-cell[data-tag-crew="Deck"]');
  });

  it('falls back to self-emphasis only when no tag group is active', () => {
    const noActive =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<rect class="dgmo-treemap-cell"/></svg>';
    const out = injectHoverStyles(noActive, 'treemap', { bakeHover: true });
    expect(out).toContain('.dgmo-treemap-cell:hover'); // self floor
    expect(out).not.toContain('svg:has'); // no cross rules
  });
});

describe('HOVER_SPECS registry', () => {
  it('covers the MVP CROSS-FREE statistical charts', () => {
    for (const t of ['pie', 'bar', 'funnel', 'heatmap', 'polar-area']) {
      expect(HOVER_SPECS[t]).toBeDefined();
      expect(HOVER_SPECS[t]!.markSelector).toBe('.dgmo-datum');
      expect(HOVER_SPECS[t]!.groupAttr).toBe('data-emph-key');
    }
  });
  it('MAX_HOVER_GROUPS is a sane cap', () => {
    expect(MAX_HOVER_GROUPS).toBeGreaterThanOrEqual(20);
  });
});

describe('render() integration — baked hover gate (AC3/AC6)', () => {
  const pie = 'pie Languages\nRust: 40\nGo: 35\nTypeScript: 25';

  it('bakes a hover <style> by default (embed path)', async () => {
    const { svg } = await render(pie);
    expect(svg).toContain('<style>');
    expect(svg).toContain('.dgmo-datum:hover');
    // enumerated cross rule wired off the self-derived per-slice key
    expect(svg).toMatch(/svg:has\(\.dgmo-datum\[data-emph-key=/);
  });

  it('omits the hover <style> when bakeHover:false (app opt-out)', async () => {
    const { svg } = await render(pie, { bakeHover: false });
    expect(svg).not.toContain('.dgmo-datum:hover');
  });

  it('leaves a chart with no registry row untouched (radar has no row)', async () => {
    const { svg } = await render('radar Skills\nSpeed 4\nPower 3\nRange 5');
    expect(svg).not.toContain('svg:has');
    expect(svg).not.toContain(':hover{filter');
  });
});

describe('render() integration — Task 3 diagram/connection rows', () => {
  it('gantt: enumerated cross-highlight on data-group', async () => {
    const src =
      'gantt Voyage\nstart-date 1718-05-01\n[Prep]\n  Chart course 3d\n  Load rum 2d\n[Sail]\n  Cross sea 4d';
    const { svg } = await render(src);
    expect(svg).toContain('.gantt-task:hover');
    expect(svg).toMatch(/svg:has\(\.gantt-task\[data-group=/);
  });

  it('sequence: connection dims non-incident message arrows', async () => {
    const src = 'Captain -order-> Gunner\nGunner --> Captain';
    const { svg } = await render(src);
    expect(svg).toContain('.participant:hover');
    expect(svg).toMatch(
      /svg:has\(\.participant\[data-participant-id="[^"]+"\]:hover\) \.message-arrow:not\(\[data-from=/
    );
  });

  it('sequence: hovering any tagged mark fades the other legend entries (#3109)', async () => {
    const src = `sequence
active-tag Concern

tag Concern
  Money green
  Cargo blue

Captain -pay-> Gunner concern: Money
Gunner -load-> Captain concern: Cargo`;
    const { svg } = await render(src);
    expect(svg).toContain(
      'svg:has(*[data-tag-concern="money"]:hover):has([data-legend-entry="money"]) [data-legend-entry]:not([data-legend-entry="money"]){opacity:'
    );
    expect(svg).toContain('svg:has(*[data-tag-concern="cargo"]:hover)');
    // The pointer lands on the wide transparent hit area, so it needs the tag.
    const hits = svg.match(/<rect[^>]*message-hit-area[^>]*>/g) ?? [];
    expect(hits).toHaveLength(2);
    for (const h of hits) expect(h).toMatch(/data-tag-concern="(money|cargo)"/);
  });

  it('flowchart: connection dims non-incident edges (baked endpoint attrs)', async () => {
    const { svg } = await render('flowchart Q\n[A] -> [B] -> [C]');
    expect(svg).toContain('.fc-node:hover');
    expect(svg).toMatch(
      /svg:has\(\.fc-node\[data-node-id="[^"]+"\]:hover\) \.fc-edge-group:not\(\[data-source=/
    );
  });

  it('boxes-and-lines: connection highlight on baked data-from/data-to', async () => {
    const { svg } = await render('boxes-and-lines Fleet\n[A] -> [B]');
    if (svg.includes('bl-edge-group')) {
      expect(svg).toMatch(
        /svg:has\(\.bl-node\[data-node-id="[^"]+"\]:hover\) \.bl-edge-group:not\(\[data-from=/
      );
    }
  });

  it('class: connection highlight on baked data-source/data-target', async () => {
    const { svg } = await render(
      'class Domain\nclass Ship\nclass Cannon\nShip -> Cannon'
    );
    if (svg.includes('cd-edge-group')) {
      expect(svg).toMatch(
        /svg:has\(\.cd-class\[data-node-id="[^"]+"\]:hover\) \.cd-edge-group:not\(\[data-source=/
      );
    }
  });

  it('quadrant: enumerated cross-highlight on baked data-quadrant', async () => {
    const { svg } = await render(
      'quadrant Priorities\nx Effort\ny Impact\nQuick Win: 0.2, 0.8\nBig Bet: 0.8, 0.9'
    );
    if (svg.includes('data-quadrant')) {
      expect(svg).toMatch(
        /svg:has\(\.point-group\[data-quadrant="[^"]+"\]:hover\)/
      );
    }
  });

  it('org: connection highlight via baked node-id + edge from/to', async () => {
    const { svg } = await render('org Crew\nCaptain\n  First Mate\n  Bosun');
    if (svg.includes('org-edge')) {
      expect(svg).toMatch(
        /svg:has\(\.org-node\[data-node-id="[^"]+"\]:hover\) \.org-edge:not\(\[data-from=/
      );
    }
  });

  it('cycle: connection highlight keyed on node index', async () => {
    const { svg } = await render(
      'cycle Flow\nPlan -> Build\nBuild -> Ship\nShip -> Plan'
    );
    if (svg.includes('cycle-edge')) {
      expect(svg).toMatch(
        /svg:has\(\.cycle-node\[data-node-index="\d+"\]:hover\) \.cycle-edge:not\(\[data-from=/
      );
    }
  });

  it('raci: enumerated cross-highlight keyed on data-role-id', async () => {
    const src =
      'raci Launch\ntasks\n  Ship it\nroles\n  Cap\nassign\n  Ship it: Cap=A';
    const { svg } = await render(src);
    // renders a role grid keyed by data-role-id (skip precise assign syntax —
    // just assert the row wires when marks are present)
    if (svg.includes('data-role-id')) {
      expect(svg).toMatch(/svg:has\(\[data-role-id\]\[data-role-id=/);
    }
  });
});

describe('deriveFromSvg — tag-active slug robustness', () => {
  const cellMarks =
    '<rect class="dgmo-treemap-cell" data-tag-residents-millions="high"/>' +
    '<rect class="dgmo-treemap-cell" data-tag-residents-millions="low"/>';

  it('slugs a legacy raw legend-active value (spaces/parens) instead of throwing', () => {
    // Pre-0.46 legend writers stamped the raw lowercased group name; building
    // `[data-tag-residents (millions)]` from it threw `Invalid selector`.
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">' +
      '<g data-legend-active="residents (millions)"></g>' +
      cellMarks +
      '</svg>';
    const out = injectHoverStyles(svg, 'treemap', { bakeHover: true });
    expect(out).toContain('[data-tag-residents-millions=');
    expect(out).toContain('"high"');
    expect(out).toContain('"low"');
  });

  it('leaves an already-slugged legend-active value untouched', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">' +
      '<g data-legend-active="residents-millions"></g>' +
      cellMarks +
      '</svg>';
    const out = injectHoverStyles(svg, 'treemap', { bakeHover: true });
    expect(out).toContain('[data-tag-residents-millions=');
  });

  it('unicode / punctuation-heavy group names produce a valid selector', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">' +
      '<g data-legend-active="crew % (naïve)"></g>' +
      '<rect class="dgmo-treemap-cell" data-tag-crew-na-ve="aye"/>' +
      '</svg>';
    expect(() =>
      injectHoverStyles(svg, 'treemap', { bakeHover: true })
    ).not.toThrow();
  });
});

describe('injectHoverStyles — legend pairing on a NON-enumerated chart', () => {
  // The tag-group graph family draws a legend AND a graph: its cross rules are
  // node→edge (`connection`), so before this the legend was rendered with
  // `cursor: pointer` and did nothing at all in an export. The marks already
  // carry `data-tag-<slug>` lowercased for the active group, so the pairing is
  // a generator concern only — no renderer change.
  /** The baked CSS only — the SVG markup itself contains `data-legend-entry`
   *  on the legend elements, so a whole-document assertion cannot tell a
   *  missing RULE from a present legend. */
  const styleOf = (out: string): string =>
    (out.match(/<style>([\s\S]*?)<\/style>/) ?? ['', ''])[1];

  const orgSvg =
    '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<g data-legend-active="rank">' +
    '<g data-legend-entry="captain"></g><g data-legend-entry="gunner"></g>' +
    '</g>' +
    '<g class="org-node" data-node-id="n1" data-tag-rank="captain"></g>' +
    '<g class="org-node" data-node-id="n2" data-tag-rank="gunner"></g>' +
    '<g class="org-node" data-node-id="n3" data-tag-rank="gunner"></g>' +
    '<g class="org-edge" data-from="n1" data-to="n2"></g>' +
    '</svg>';

  it('emits legend rules ALONGSIDE the connection rules, not instead', () => {
    const out = injectHoverStyles(orgSvg, 'org', { bakeHover: true });
    // node hover → dim non-incident edges (unchanged)
    expect(out).toContain(
      'svg:has(.org-node[data-node-id="n1"]:hover) .org-edge:not([data-from="n1"]):not([data-to="n1"])'
    );
    // legend hover → dim non-matching nodes (new)
    expect(out).toContain(
      'svg:has([data-legend-entry="captain"]:hover) .org-node:not([data-tag-rank="captain"])'
    );
  });

  it('emits one legend rule per DISTINCT tag value, read off the marks', () => {
    const out = injectHoverStyles(orgSvg, 'org', { bakeHover: true });
    const rules = out.match(/svg:has\(\[data-legend-entry=/g) ?? [];
    expect(rules.length).toBe(2); // gunner twice on the marks, once in the CSS
  });

  it('derives values from the MARKS, never from the legend', () => {
    // A legend entry with no matching mark must emit no rule — its
    // `:not([attr="v"])` would match every mark and dim the whole chart.
    const withGhost = orgSvg.replace(
      '<g data-legend-entry="gunner"></g>',
      '<g data-legend-entry="gunner"></g><g data-legend-entry="swab"></g>'
    );
    const out = injectHoverStyles(withGhost, 'org', { bakeHover: true });
    expect(styleOf(out)).not.toContain('[data-legend-entry="swab"]');
  });

  it('dims rather than lifts, matching the app’s own legend hover', () => {
    const out = injectHoverStyles(orgSvg, 'org', { bakeHover: true });
    expect(out).toContain(':not([data-tag-rank="captain"]){opacity:0.4}');
  });

  it('emits nothing when no tag group is active (legend is a plain key)', () => {
    const noActive =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<g class="org-node" data-node-id="n1"></g>' +
      '<g class="org-edge" data-from="n1" data-to="n2"></g></svg>';
    const out = injectHoverStyles(noActive, 'org', { bakeHover: true });
    expect(out).toContain('.org-node:hover'); // self floor survives
    expect(styleOf(out)).not.toContain('data-legend-entry');
  });

  it('emits nothing when the active-group marker matches no mark', () => {
    // A renderer keying its mark attrs off the tag ALIAS (`data-tag-r` for a
    // group named `Rank`) leaves the marker naming a group the marks do not
    // carry. Degrade to no legend rules rather than to rules that dim
    // everything. (infra was that renderer until #249.)
    const mismatched = orgSvg.replace(/data-tag-rank/g, 'data-tag-r');
    const out = injectHoverStyles(mismatched, 'org', { bakeHover: true });
    // one distinct data-tag-* on the marks → the fallback still resolves it
    expect(out).toContain('[data-tag-r="captain"]');

    const ambiguous = mismatched.replace(
      '<g class="org-node" data-node-id="n3" data-tag-r="gunner"></g>',
      '<g class="org-node" data-node-id="n3" data-tag-other="x"></g>'
    );
    const out2 = injectHoverStyles(ambiguous, 'org', { bakeHover: true });
    expect(styleOf(out2)).not.toContain('data-legend-entry');
  });

  it('pairs gantt’s legend to its TAG attr, not the attr it enumerates', () => {
    // gantt enumerates `data-group` (the section) while its legend is a tag
    // legend — the two must not be conflated.
    const ganttSvg =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<g data-legend-active="crew">' +
      '<g data-legend-entry="deck"></g><g data-legend-entry="galley"></g>' +
      '</g>' +
      '<rect class="gantt-task" data-group="Rigging" data-tag-crew="deck"/>' +
      '<rect class="gantt-task" data-group="Sailing" data-tag-crew="galley"/>' +
      '</svg>';
    const out = injectHoverStyles(ganttSvg, 'gantt', { bakeHover: true });
    expect(out).toContain('.gantt-task[data-group="Rigging"]'); // unchanged
    expect(out).toContain(
      'svg:has([data-legend-entry="deck"]:hover) .gantt-task'
    );
    expect(out).toContain('[data-tag-crew="deck"]');
  });

  it('pairs infra’s legend against marks keyed by the GROUP, not its alias', async () => {
    // A tag applied through an alias (`f: Blackbeard`) is still stored and
    // stamped under the group's slug, so `data-legend-active="fleet"` finds
    // the marks. Keying the marks by the alias left this the one tag-group
    // chart whose exported legend could not hover (#249).
    const src = [
      'infra Pirate Signals',
      'tag Fleet as f',
      '  Blackbeard red',
      '  Bonny purple',
      'SignalFlags f: Blackbeard',
      '  -> Flagship',
      'Flagship f: Bonny',
    ].join('\n');
    const { svg } = await render(src);
    expect(svg).toContain('data-tag-fleet="blackbeard"');
    expect(svg).not.toContain('data-tag-f=');
    expect(svg).toContain('data-legend-active="fleet"');
    expect(svg).toContain(
      'svg:has([data-legend-entry="blackbeard"]:hover) .infra-node:not([data-tag-fleet="blackbeard"])'
    );
  });
});

describe('render() integration — legend pairing on state / er / pert (#504)', () => {
  // These three bake `data-tag-<slug>` on their marks and draw a tag-group
  // legend, exactly as org / sitemap / infra do, but their registry rows
  // carried no `legend: true` — so the injector emitted their node→edge rules
  // and nothing at all for the legend, and every pill was inert on hover.

  it('state: a legend pill dims the nodes that do not carry its value', async () => {
    const src = [
      'state The life of one diagram',
      '',
      'tag Reachable as r',
      '  Yours to open green',
      '  Gone for good red',
      '',
      '[*] -create-> Live',
      'Live r: Yours to open',
      'Live -delete-> Trashed',
      'Trashed r: Yours to open',
      'Trashed -grace ends-> Destroyed',
      'Destroyed r: Gone for good',
    ].join('\n');
    const { svg } = await render(src);
    expect(svg).toContain('data-legend-active="reachable"');
    expect(svg).toContain('data-tag-reachable="gone for good"');
    expect(svg).toContain(
      'svg:has([data-legend-entry="gone for good"]:hover) .st-node:not([data-tag-reachable="gone for good"])'
    );
    // The connection rules survive alongside — the two triggers cannot both fire.
    expect(svg).toMatch(
      /svg:has\(\.st-node\[data-node-id="[^"]+"\]:hover\) \.st-edge-group:not\(\[data-source=/
    );
  });

  it('er: a legend pill dims the tables that do not carry its value', async () => {
    const src = [
      'er Ship Stores',
      '',
      'tag Domain as d',
      '  Billing blue',
      '  Shipping green',
      '',
      'Users d: Billing',
      '  id int pk',
      '',
      'Orders d: Shipping',
      '  id int pk',
    ].join('\n');
    const { svg } = await render(src);
    expect(svg).toContain('data-legend-active="domain"');
    expect(svg).toContain(
      'svg:has([data-legend-entry="billing"]:hover) .er-table:not([data-tag-domain="billing"])'
    );
  });

  it('pert: a legend pill dims the activities that do not carry its value', async () => {
    const src = [
      'pert Voyage',
      '',
      'tag Priority as pr',
      '  High red',
      '  Low green',
      '',
      'Chart course 1 2 3',
      '  pr: High',
      '  -> Load rum',
      'Load rum 1 2 3',
      '  pr: Low',
    ].join('\n');
    const { svg } = await render(src);
    expect(svg).toContain('data-legend-active="priority"');
    expect(svg).toContain(
      'svg:has([data-legend-entry="high"]:hover) .pert-node:not([data-tag-priority="high"])'
    );
  });
});

describe('render() integration — legend pairing on line and timeline (#1215)', () => {
  it('line: a series legend entry dims the other series, and back', async () => {
    const src =
      'line Haul\nseries\n  Rum Stores blue\n  Powder Kegs green\n\n2019 57 645\n2020 39 638';
    const { svg } = await render(src);
    expect(svg).toContain(
      'svg:has([data-legend-entry="rum stores"]:hover) g.dgmo-series:not([data-series-name="Rum Stores"]){opacity:0.4}'
    );
    expect(svg).toContain(
      'svg:has(g.dgmo-series[data-series-name="Powder Kegs"]:hover):has([data-legend-entry="powder kegs"]) [data-legend-entry]:not([data-legend-entry="powder kegs"]){opacity:0.4}'
    );
    // The structural series-hover rule is untouched.
    expect(svg).toContain(
      'svg:has(g.dgmo-series:hover) g.dgmo-series:not(:hover){opacity:0.4}'
    );
  });

  it('line: a single series draws no legend and bakes no legend rule', async () => {
    const { svg } = await render('line Haul\n2019 57\n2020 39');
    // Neither a legend element nor a rule keyed on one.
    expect(svg).not.toContain('data-legend-entry');
  });

  it('timeline: a tag legend entry lifts the events wearing that tag', async () => {
    const src =
      'timeline Voyages\n\ntag Crew as c\n  Gunners blue\n  Riggers green\n\n2024-01 -> 2024-03 Refit c: Gunners\n2024-02 -> 2024-05 Rerig c: Riggers';
    const { svg } = await render(src);
    expect(svg).toContain(
      'svg:has([data-legend-entry="gunners"]:hover) .tl-event[data-tag-crew="gunners"]{filter:saturate(1.4) brightness(1.06)}'
    );
    expect(svg).toContain(
      'svg:has(.tl-event[data-tag-crew="riggers"]:hover) [data-legend-entry="riggers"]{filter:saturate(1.4) brightness(1.06)}'
    );
  });
});

describe('render() integration — legend pairing on class, er, function, body and treemap (#1215)', () => {
  const fixture = (name: string): string =>
    readFileSync(join(__dirname, '..', 'gallery', 'fixtures', name), 'utf8');
  const LIFT = '{filter:saturate(1.4) brightness(1.06)}';

  it('class: a kind legend entry lifts the classes of that kind', async () => {
    const { svg } = await render(fixture('class-full.dgmo'));
    expect(svg).toContain(
      `svg:has([data-legend-entry="interface"]:hover) .cd-class[data-cd-type="interface"]${LIFT}`
    );
    expect(svg).toContain(
      `svg:has(.cd-class[data-cd-type="class"]:hover) [data-legend-entry="class"]${LIFT}`
    );
  });

  it('er: a role legend entry dims the tables of other roles', async () => {
    const { svg } = await render(fixture('er.dgmo'));
    expect(svg).toContain('data-er-role-label="Core entity"');
    expect(svg).toContain(
      'svg:has([data-legend-entry="core entity"]:hover) .er-table:not([data-er-role-label="Core entity"]){opacity:0.4}'
    );
  });

  it('er: a tag legend still pairs on the tag, not the role', async () => {
    const { svg } = await render(
      'er Fleet\n\ntag Status as s\n  Active green\n  Retired gray\n\nships s: Active\n  id int pk\n  1-carries-* cannons\n\ncannons s: Retired\n  id int pk'
    );
    expect(svg).toContain(
      'svg:has([data-legend-entry="active"]:hover) .er-table:not([data-tag-status="active"]){opacity:0.4}'
    );
    expect(svg).not.toContain('[data-er-role-label=');
  });

  it('function: a curve legend entry lifts that curve', async () => {
    const { svg } = await render(fixture('function.dgmo'));
    expect(svg).toContain(
      `svg:has([data-legend-entry="g(x)"]:hover) .dgmo-datum[data-series-name="g(x)"]${LIFT}`
    );
  });

  it('body: an effort legend entry lifts the parts wearing that tag', async () => {
    const { svg } = await render(fixture('body.dgmo'));
    expect(svg).toContain(
      `svg:has([data-legend-entry="warm-up"]:hover) .dgmo-body-part[data-tag-effort="warm-up"]${LIFT}`
    );
  });

  it('treemap: a branch legend entry lifts every cell in that branch', async () => {
    const { svg } = await render(fixture('treemap-branch.dgmo'));
    expect(svg).toContain(
      `svg:has([data-legend-entry="compute"]:hover) .dgmo-treemap-cell[data-branch="Compute"]${LIFT}`
    );
  });

  it('treemap: a tag legend still pairs on the tag, not the branch', async () => {
    const { svg } = await render(fixture('treemap-tags.dgmo'));
    const style = svg.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
    expect(style).toMatch(
      /\[data-legend-entry="[^"]+"\]:hover\) \.dgmo-treemap-cell\[data-tag-/
    );
    expect(style).not.toContain('[data-branch=');
  });
});

describe('render() integration — legend pairing on kanban, family, map, journey-map and bracket (#1215)', () => {
  const fixture = (name: string): string =>
    readFileSync(join(__dirname, '..', 'gallery', 'fixtures', name), 'utf8');
  const LIFT = '{filter:saturate(1.4) brightness(1.06)}';

  it('kanban: a priority legend entry dims the cards of other priorities', async () => {
    const { svg } = await render(fixture('kanban.dgmo'));
    expect(svg).toContain(
      'svg:has([data-legend-entry="high"]:hover) .kanban-card:not([data-tag-priority="high"]){opacity:0.4}'
    );
    // The column focus it had is kept.
    expect(svg).toContain(
      'svg:has(.kanban-column:hover) .kanban-column:not(:hover){opacity:0.4}'
    );
  });

  it('family: a sex legend entry dims the other cards, and a card dims the other entries', async () => {
    const { svg } = await render(fixture('family.dgmo'));
    expect(svg).toContain(
      'svg:has([data-legend-entry="unknown"]:hover) .family-card:not([data-tag-sex="unknown"]){opacity:0.4}'
    );
    expect(svg).toContain(
      'svg:has(.family-card[data-tag-sex="unknown"]:hover):has([data-legend-entry="unknown"]) [data-legend-entry]:not([data-legend-entry="unknown"]){opacity:0.4}'
    );
    expect(svg).not.toContain('.family-card:hover{filter');
  });

  it('map: a region tag legend entry lifts the regions wearing it', async () => {
    const { svg } = await render(fixture('map-categorical.dgmo'), {
      mapData: loadMapData,
    });
    expect(svg).toContain(
      `svg:has([data-legend-entry="hq"]:hover) :is(.dgmo-map-region,[data-poi],[data-from-id])[data-tag-market="hq"]${LIFT}`
    );
  });

  it('map: a leg legend entry lifts the POIs and route legs wearing it', async () => {
    const { svg } = await render(fixture('map-tagged-legs.dgmo'), {
      mapData: loadMapData,
    });
    expect(svg).toContain(
      `svg:has([data-legend-entry="sail"]:hover) :is(.dgmo-map-region,[data-poi],[data-from-id])[data-tag-leg="sail"]${LIFT}`
    );
    // POI hover still lifts same-leg POIs.
    expect(svg).toContain(
      `svg:has([data-poi][data-tag-leg="sail"]:hover) [data-poi][data-tag-leg="sail"]${LIFT}`
    );
  });

  it('journey-map: a tag legend entry lifts the steps and faces wearing it, never a score rule', async () => {
    const { svg } = await render(
      'journey-map Boarding\n\ntag Crew as c\n  Gunners blue\n  Riggers green\n\n[Dock]\n  Climbs the gangway score: 3, c: Gunners\n  Stows the kit score: 4, c: Riggers'
    );
    expect(svg).toContain(
      `svg:has([data-legend-entry="gunners"]:hover) :is(.journey-step,.journey-face)[data-tag-crew="Gunners"]${LIFT}`
    );
    expect(svg).not.toContain('[data-legend-entry="3"]');
  });

  it('bracket: a tag legend entry lifts the boxes wearing it', async () => {
    const { svg } = await render(
      'bracket Regatta\n\ntag Region as r\n  East blue\n  West green\n\nseed 1 One r: East\nseed 2 Two r: West\nOne beats Two'
    );
    expect(svg).toContain(
      `svg:has([data-legend-entry="east"]:hover) .dgmo-bracket-box[data-tag-region="east"]${LIFT}`
    );
  });

  it('treemap: a branch legend under active-tag none pairs on the branch, not the tag', async () => {
    const src = fixture('treemap-tags.dgmo').replace(
      'treemap Q3 Budget\n',
      'treemap Q3 Budget\nactive-tag none\n'
    );
    const { svg } = await render(src);
    expect(svg).toContain('data-legend-entry="engineering"');
    expect(svg).toContain(
      `svg:has([data-legend-entry="engineering"]:hover) .dgmo-treemap-cell[data-branch="Engineering"]${LIFT}`
    );
    const style = svg.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
    expect(style).not.toContain('[data-tag-team=');
  });

  it('treemap: a heat legend with no tag entries keeps the same-tag cell rules', async () => {
    const { svg } = await render(fixture('treemap-tag-heat.dgmo'));
    expect(svg).toContain(
      `svg:has(.dgmo-treemap-cell[data-tag-squad="Product"]:hover) .dgmo-treemap-cell[data-tag-squad="Product"]${LIFT}`
    );
  });
});
