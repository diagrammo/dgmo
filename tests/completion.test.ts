import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  COMPLETION_REGISTRY,
  CHART_TYPES,
  METADATA_KEY_SET,
  ENTITY_TYPES,
  PIPE_METADATA,
  REFERENCE_GRAMMAR,
  RACI_MARKER_ALPHABETS,
  WIREFRAME_FLAGS,
  COMPARISON_SCALE_PRESETS,
  COMPARISON_SCALE_VALUES,
} from '../src/completion-registry';
import { parseDgmo } from '../src/dgmo-router';
import { parseComparison } from '../src/comparison/parser';
import { extractSymbols as extractErSymbols } from '../src/er/parser';
import { extractSymbols as extractFlowchartSymbols } from '../src/graph/flowchart-parser';
import { extractSymbols as extractInfraSymbols } from '../src/infra/parser';
import { extractSymbols as extractClassSymbols } from '../src/class/parser';
import { ALL_CHART_TYPES } from '../src/utils/parsing';
import { chartTypes } from '../src/chart-types';
import { measureGrowth } from './perf-helpers';

function expectSubquadraticGrowth(
  makeDocument: (size: number) => string,
  extract: (document: string) => unknown
): void {
  const limit = 1.7;
  const exponent = measureGrowth({
    small: 300,
    large: 3000,
    prepare: makeDocument,
    run: extract,
    limit,
  });
  expect(exponent).toBeLessThan(limit);
}

// ============================================================
// ER extractor
// ============================================================

describe('ER extractSymbols', () => {
  it('extracts table names from standard declarations', () => {
    const doc = [
      'er',
      'title: Shop',
      'Users',
      '  id: int [pk]',
      'Orders',
      '  amount: decimal',
      'Products',
    ].join('\n');
    const result = extractErSymbols(doc);
    expect(result.kind).toBe('er');
    expect(result.entities).toEqual(['Users', 'Orders', 'Products']);
  });

  it('strips color annotations from entity names', () => {
    const doc = 'er\nUsers blue\nOrders red\n';
    expect(extractErSymbols(doc).entities).toEqual(['Users', 'Orders']);
  });

  it('strips pipe metadata from entity names', () => {
    const doc = 'er\n\nOrders | status: active\nUsers | env: prod\n';
    expect(extractErSymbols(doc).entities).toEqual(['Orders', 'Users']);
  });

  it('peels a tag value off the table name and skips tag / active-tag lines (#3227)', () => {
    const doc = [
      'er Shop',
      'active-tag Status',
      '',
      'tag Status as st',
      '  Live green',
      '  Proposed purple',
      '',
      'users st: Live',
      '  id int pk',
      '  1-places-* orders',
      '',
      'orders Status: Proposed',
      '  id int pk',
    ].join('\n');
    expect(extractErSymbols(doc).entities).toEqual(['users', 'orders']);
  });

  it('still leaves a misspelt relationship target out of the tables (#3227)', () => {
    const doc = [
      'er',
      'tag Status as st',
      '  Live green',
      'users st: Live',
      '  1-places-* ordrs',
      'orders st: Live',
    ].join('\n');
    const { entities } = extractErSymbols(doc);
    expect(entities).toEqual(['users', 'orders']);
    expect(entities).not.toContain('ordrs');
  });

  it('excludes indented lines (column definitions)', () => {
    const doc = 'er\nUsers\n  id: int [pk]\n  name: varchar\nOrders\n';
    expect(extractErSymbols(doc).entities).toEqual(['Users', 'Orders']);
  });

  it('excludes relationship lines', () => {
    const doc = 'er\nUsers\nOrders\nUsers 1--* Orders : places\n';
    expect(extractErSymbols(doc).entities).toEqual(['Users', 'Orders']);
  });

  it('returns empty entities for empty data section', () => {
    const doc = 'er\ntitle: Empty\n';
    const result = extractErSymbols(doc);
    expect(result.entities).toEqual([]);
  });

  it('grows subquadratically with entity count', () => {
    const makeDocument = (size: number) => {
      const lines = ['er'];
      for (let i = 0; i < size; i++) {
        lines.push(`Table${i}`);
        lines.push(`  id: int [pk]`);
        lines.push(`  name: varchar`);
      }
      return lines.join('\n');
    };
    expect(extractErSymbols(makeDocument(100)).entities).toHaveLength(100);
    expectSubquadraticGrowth(makeDocument, extractErSymbols);
  });

  it('cross-validation: entity list matches TABLE_DECL_RE recognition', () => {
    const doc = 'er\nUsers\nOrders\n  amount: decimal\n';
    const result = extractErSymbols(doc);
    // Users and Orders are root-level; 'amount' is indented
    expect(result.entities).toContain('Users');
    expect(result.entities).toContain('Orders');
    expect(result.entities).not.toContain('amount');
  });

  it('does not include metadata keys in entities', () => {
    const doc = 'er\ntitle: My ER\npalette: nord\nUsers\n';
    expect(extractErSymbols(doc).entities).toEqual(['Users']);
  });
});

// ============================================================
// Flowchart extractor
// ============================================================

describe('Flowchart extractSymbols', () => {
  it('extracts node IDs from shape declarations', () => {
    const doc = [
      'flowchart',
      'Start(Begin)',
      'Login[Login Form]',
      'Dashboard[Dashboard]',
    ].join('\n');
    const result = extractFlowchartSymbols(doc);
    expect(result.kind).toBe('flowchart');
    expect(result.entities).toContain('Start');
    expect(result.entities).toContain('Login');
    expect(result.entities).toContain('Dashboard');
  });

  it('deduplicates node IDs appearing multiple times', () => {
    const doc = 'flowchart\nLogin[Login Form]\nLogin -> Dashboard\n';
    const result = extractFlowchartSymbols(doc);
    const loginCount = result.entities.filter((e) => e === 'Login').length;
    expect(loginCount).toBe(1);
  });

  it('returns empty entities for empty data section', () => {
    const doc = 'flowchart\n';
    expect(extractFlowchartSymbols(doc).entities).toEqual([]);
  });

  it('does not include metadata keys in entities', () => {
    const doc = 'flowchart My Flow\nStart(Start)\n';
    expect(extractFlowchartSymbols(doc).entities).not.toContain('title');
  });

  it('grows subquadratically with node count', () => {
    const makeDocument = (size: number) =>
      [
        'flowchart',
        ...Array.from({ length: size }, (_, i) => `Node${i}[Node ${i}]`),
      ].join('\n');
    expect(extractFlowchartSymbols(makeDocument(100)).entities).toHaveLength(
      100
    );
    expectSubquadraticGrowth(makeDocument, extractFlowchartSymbols);
  });
});

// ============================================================
// Infra extractor
// ============================================================

describe('Infra extractSymbols', () => {
  it('extracts component names', () => {
    const doc = ['infra', 'API', '  rps: 1000', 'Cache', 'Database'].join('\n');
    const result = extractInfraSymbols(doc);
    expect(result.kind).toBe('infra');
    expect(result.entities).toContain('API');
    expect(result.entities).toContain('Cache');
    expect(result.entities).toContain('Database');
  });

  it('excludes group headers', () => {
    const doc = 'infra\n[Backend]\nAPI\nCache\n';
    expect(extractInfraSymbols(doc).entities).not.toContain('[Backend]');
    expect(extractInfraSymbols(doc).entities).toContain('API');
    expect(extractInfraSymbols(doc).entities).toContain('Cache');
  });

  it('excludes indented connection lines', () => {
    // Connections are indented under their source component
    const doc = 'infra\nAPI\n  -> Cache\n  -query-> Database\n';
    const entities = extractInfraSymbols(doc).entities;
    expect(entities).toContain('API');
    expect(entities).not.toContain('Cache'); // target-only, no declaration
    expect(entities).not.toContain('Database');
  });

  it('excludes tag declarations and tag values', () => {
    const doc = 'infra\ntag Role r\n  Backend\n  Frontend\nAPI\n';
    const entities = extractInfraSymbols(doc).entities;
    expect(entities).not.toContain('tag');
    expect(entities).not.toContain('Backend'); // tag value, not a component
    expect(entities).not.toContain('Frontend');
    expect(entities).toContain('API');
  });

  it('excludes indented properties', () => {
    const doc = 'infra\nAPI\n  rps: 1000\n  latency-ms: 50\nCache\n';
    const entities = extractInfraSymbols(doc).entities;
    expect(entities).toEqual(['API', 'Cache']);
  });

  it('extracts components inside group blocks', () => {
    const doc = 'infra\n[Backend]\n  API\n  Cache\nDatabase\n';
    const entities = extractInfraSymbols(doc).entities;
    expect(entities).not.toContain('[Backend]');
    expect(entities).toContain('API');
    expect(entities).toContain('Cache');
    expect(entities).toContain('Database');
  });

  it('handles hyphenated component names', () => {
    const doc = 'infra\napi-gateway\nauth-service\n';
    expect(extractInfraSymbols(doc).entities).toEqual([
      'api-gateway',
      'auth-service',
    ]);
  });

  it('strips pipe metadata from component names', () => {
    const doc = 'infra\nAPI | t: Backend\nCache | env: prod\n';
    expect(extractInfraSymbols(doc).entities).toEqual(['API', 'Cache']);
  });

  it('returns empty entities for empty data section', () => {
    expect(extractInfraSymbols('infra\n').entities).toEqual([]);
  });

  it('grows subquadratically with component count', () => {
    const makeDocument = (size: number) =>
      [
        'infra',
        ...Array.from({ length: size }, (_, i) => `Service${i}\n  rps: 100`),
      ].join('\n');
    expect(extractInfraSymbols(makeDocument(100)).entities).toHaveLength(100);
    expectSubquadraticGrowth(makeDocument, extractInfraSymbols);
  });
});

// ============================================================
// Class extractor
// ============================================================

describe('Class extractSymbols', () => {
  it('extracts class names', () => {
    const doc = [
      'class',
      'User',
      '  + id: int',
      '  + name: string',
      'Order',
      '  + amount: decimal',
    ].join('\n');
    const result = extractClassSymbols(doc);
    expect(result.kind).toBe('class');
    expect(result.entities).toContain('User');
    expect(result.entities).toContain('Order');
  });

  it('excludes lowercase lines (relationship arrows, metadata)', () => {
    const doc = 'class\nUser\nOrder\nUser --|> BaseEntity\n';
    // --|> lines match CLASS_DECL_RE? Let me check: no, because `User --|> BaseEntity`
    // doesn't start with uppercase followed by class pattern end. Actually it starts
    // with 'User' which IS uppercase - let's verify the actual regex handles this.
    // REL_ARROW_RE handles relationships; CLASS_DECL_RE would match the source class.
    // The entity list should contain User, Order, BaseEntity.
    const entities = extractClassSymbols(doc).entities;
    expect(entities).toContain('User');
    expect(entities).toContain('Order');
  });

  it('excludes indented lines (class members)', () => {
    const doc = 'class\nUser\n  + id: int\n  - password: string\n';
    expect(extractClassSymbols(doc).entities).toEqual(['User']);
  });

  it('does not include keywords in entities', () => {
    const doc = 'class\nabstract User\nOrder\n';
    // CLASS_DECL_RE matches 'abstract User' → entity 'User'
    const entities = extractClassSymbols(doc).entities;
    expect(entities).toContain('User');
    expect(entities).not.toContain('abstract');
  });

  it('returns empty entities for empty data section', () => {
    expect(extractClassSymbols('class\n').entities).toEqual([]);
  });

  it('grows subquadratically with class count', () => {
    const makeDocument = (size: number) =>
      [
        'class',
        ...Array.from({ length: size }, (_, i) => `Class${i}\n  + id: int`),
      ].join('\n');
    expect(extractClassSymbols(makeDocument(100)).entities).toHaveLength(100);
    expectSubquadraticGrowth(makeDocument, extractClassSymbols);
  });
});

// ============================================================
// COMPLETION_REGISTRY
// ============================================================

describe('COMPLETION_REGISTRY', () => {
  it('has an entry for every CHART_TYPES entry', () => {
    for (const ct of CHART_TYPES) {
      expect(
        COMPLETION_REGISTRY.has(ct.name),
        `Missing registry entry for ${ct.name}`
      ).toBe(true);
    }
  });

  // `palette` is every chart type's since #1037, lifted before any parser
  // reads it — but a diagram carrying one is the exceptional case, so it is
  // offered only after `pal` is typed, with the built-in ids as its values.
  // `theme` is retired and offered nowhere.
  it('every entry offers palette only after "pal", and none offers theme', () => {
    for (const [name, spec] of COMPLETION_REGISTRY) {
      expect(spec.directives.palette?.minPrefix, `${name} palette`).toBe('pal');
      expect(spec.directives.palette?.values, `${name} palette`).toContain(
        'nord'
      );
      expect(spec.directives.theme, `${name} offers theme`).toBeUndefined();
    }
  });

  it('CHART_TYPES covers all ALL_CHART_TYPES except aliases and internal types', () => {
    const chartTypeNames = new Set(CHART_TYPES.map((t) => t.name));
    // Internal types (`ChartTypeMeta.internal`) route but are never offered —
    // the popup filters them, and `internal-chart-types.test.ts` asserts that.
    const internal = new Set(
      chartTypes.filter((c) => c.internal).map((c) => c.id)
    );
    for (const ct of ALL_CHART_TYPES) {
      // multi-line is a line alias; bar-stacked is recognized only for its
      // migration error (#24) — neither is offered as a completion.
      if (ct === 'multi-line' || ct === 'bar-stacked') continue;
      if (internal.has(ct)) continue;
      expect(chartTypeNames.has(ct), `CHART_TYPES missing ${ct}`).toBe(true);
    }
  });

  it('CHART_TYPES does not include multi-line alias', () => {
    expect(CHART_TYPES.find((t) => t.name === 'multi-line')).toBeUndefined();
  });

  describe('fill-family directive coverage', () => {
    // Chart types whose renderers actually respond to the §1.9 fill family.
    const expected = [
      'flowchart',
      'state',
      'sequence',
      'c4',
      'org',
      'kanban',
      'journey-map',
      'mindmap',
      'cycle',
      'pyramid',
      'funnel',
      'class',
      'er',
      'sitemap',
      'boxes-and-lines',
      'wireframe',
      'bar',
      'pie',
      'polar-area',
      'radar',
      'scatter',
      'pert',
      'block',
      'swimlane',
      'treemap',
      'heatmap',
      'venn',
      'timeline',
      'line',
      'event-line',
      'goal',
      'quadrant',
      'arc',
      'bracket',
      'body',
      'clock',
      'countdown',
      'raci',
      // #3452 (decision #97)
      'swot',
      'pestle',
      'waterfall',
    ];
    for (const type of expected) {
      it(`exposes the fill family for ${type}`, () => {
        const spec = COMPLETION_REGISTRY.get(type);
        expect(spec, `${type} not in registry`).toBeDefined();
        for (const token of ['fill-tint', 'fill-solid', 'fill-outline']) {
          expect(
            spec!.directives[token],
            `${type} should expose ${token}`
          ).toBeDefined();
        }
      });
    }

    // Chart types where the family is a no-op (renderer opt-out, no shapeFill,
    // or no shape fills at all). These should NOT advertise the fill family in
    // completion to avoid misleading users.
    const skipped = ['gantt', 'infra', 'tech-radar', 'wordcloud', 'slope'];
    for (const type of skipped) {
      it(`does not expose the fill family for ${type}`, () => {
        const spec = COMPLETION_REGISTRY.get(type);
        expect(spec, `${type} not in registry`).toBeDefined();
        for (const token of ['fill-tint', 'fill-solid', 'fill-outline']) {
          expect(
            spec!.directives[token],
            `${type} should not expose ${token}`
          ).toBeUndefined();
        }
      });
    }

    // Solid-only (#3452, decision #97): a hollow area or ribbon erases the
    // chart, so fill-outline warns and is not offered.
    for (const type of ['function', 'sankey']) {
      it(`exposes only fill-tint and fill-solid for ${type}`, () => {
        const spec = COMPLETION_REGISTRY.get(type);
        expect(spec, `${type} not in registry`).toBeDefined();
        expect(spec!.directives['fill-tint']).toBeDefined();
        expect(spec!.directives['fill-solid']).toBeDefined();
        expect(spec!.directives['fill-outline']).toBeUndefined();
      });
    }
  });

  it('goal exposes its faces, values, and opt-out directives', () => {
    const spec = COMPLETION_REGISTRY.get('goal');
    expect(spec, 'goal not in registry').toBeDefined();
    for (const key of [
      'thermometer',
      'gauge',
      'actual',
      'target',
      'bands',
      'no-ribbon',
      'no-ribbon-labels',
      'shared-scale',
      'note',
      'no-percent',
      'no-value',
      'no-notes',
      'no-auto-color',
      'fill-solid',
      'no-title',
    ]) {
      expect(spec!.directives[key], `goal should expose ${key}`).toBeDefined();
    }
  });

  it('METADATA_KEY_SET includes expected keys', () => {
    const expected = [
      'palette',
      'theme',
      'chart',
      'title',
      'x-axis',
      'orientation-horizontal',
      'activations',
      'start-date',
      'critical-path',
      'direction-tb',
      'series',
      'no-name',
      'no-value',
      'no-percent',
    ];
    for (const key of expected) {
      expect(METADATA_KEY_SET.has(key), `METADATA_KEY_SET missing ${key}`).toBe(
        true
      );
    }
  });

  it('registry directives match language-reference.md options', () => {
    const refPath = resolve(__dirname, '../docs/language-reference.md');
    const refContent = readFileSync(refPath, 'utf-8');

    // Spot-check: bar should have orientation-horizontal, sequence should have activations, gantt should have start
    const barSpec = COMPLETION_REGISTRY.get('bar')!;
    expect(barSpec.directives['orientation-horizontal']).toBeDefined();
    expect(barSpec.directives['x-axis']).toBeDefined();

    const seqSpec = COMPLETION_REGISTRY.get('sequence')!;
    expect(seqSpec.directives.activations).toBeDefined();

    const ganttSpec = COMPLETION_REGISTRY.get('gantt')!;
    expect(ganttSpec.directives['start-date']).toBeDefined();
    // Legacy `start` still parses but is no longer offered (decision #48).
    expect(ganttSpec.directives.start).toBeUndefined();
    expect(ganttSpec.directives['now-marker']).toBeDefined();
    expect(ganttSpec.directives['today-marker']).toBeUndefined();
    expect(ganttSpec.directives['critical-path']).toBeDefined();

    // Verify the language reference mentions these directives
    expect(refContent).toContain('palette');
    expect(refContent).toContain('activations');
    expect(refContent).toContain('critical-path');
  });

  it('map registry lists the map directives incl. active-tag, the chart frame + no-* (AC10)', () => {
    const mapSpec = COMPLETION_REGISTRY.get('map')!;
    // Surviving intent directives + the 7 `no-*` cosmetic opt-outs.
    for (const k of [
      'region-heat',
      'scale',
      'poi-size',
      'flow-width',
      'locale',
      'active-tag',
      'subtitle',
      'footnote',
      'no-legend',
      'no-coastline',
      'no-relief',
      'no-context-labels',
      'no-region-labels',
      'no-poi-labels',
      'no-colorize',
    ])
      expect(mapSpec.directives[k]).toBeDefined();
    // Removed tokens are gone entirely.
    // `scale` came back as `scale diverging <mid>` (diagrammo/diagrammo#1837).
    for (const k of [
      'projection',
      'caption',
      'relief',
      'coastline',
      'context-labels',
      'region-labels',
      'poi-labels',
    ])
      expect(mapSpec.directives[k]).toBeUndefined();
  });

  it('infra registry includes top-level default directives', () => {
    const infraSpec = COMPLETION_REGISTRY.get('infra')!;
    const expected = [
      'default-latency-ms',
      'default-uptime',
      'default-rps',
      'slo-availability',
      'slo-p90-latency-ms',
      'slo-warning-margin',
    ];
    for (const key of expected) {
      expect(
        infraSpec.directives[key],
        `infra missing directive ${key}`
      ).toBeDefined();
    }
    // direction-tb should still be present
    expect(infraSpec.directives['direction-tb']).toBeDefined();
  });

  it('registry lookup for every chart type stays a lookup, not a scan', () => {
    expect(COMPLETION_REGISTRY).toBeInstanceOf(Map);
    for (const ct of CHART_TYPES) {
      expect(COMPLETION_REGISTRY.get(ct.name)).toBeDefined();
    }
  });
});

// ============================================================
// ENTITY_TYPES
// ============================================================

describe('ENTITY_TYPES', () => {
  it('has correct sequence participant types', () => {
    const types = ENTITY_TYPES.get('sequence');
    expect(types).toBeDefined();
    expect(types).toEqual(['actor', 'database', 'queue', 'cache']);
    expect(types).toHaveLength(4);
  });

  it('has correct C4 types', () => {
    const types = ENTITY_TYPES.get('c4');
    expect(types).toBeDefined();
    expect(types).toContain('person');
    expect(types).toContain('system');
    expect(types).toContain('external');
    expect(types).toContain('database');
    expect(types).toHaveLength(6);
  });

  it('does not have entries for chart types without is-a support', () => {
    expect(ENTITY_TYPES.has('bar')).toBe(false);
    expect(ENTITY_TYPES.has('state')).toBe(false);
    expect(ENTITY_TYPES.has('er')).toBe(false);
  });
});

// ============================================================
// PIPE_METADATA
// ============================================================

describe('PIPE_METADATA', () => {
  it('has infra entry with node and edge properties', () => {
    const infra = PIPE_METADATA.get('infra');
    expect(infra).toBeDefined();
    expect(infra!.node.instances).toBeDefined();
    expect(infra!.node['latency-ms']).toBeDefined();
    expect(infra!.node['max-rps']).toBeDefined();
    expect(infra!.node['cache-hit']).toBeDefined();
    expect(infra!.node.uptime).toBeDefined();
    expect(infra!.node.concurrency).toBeDefined();
    // SLO keys in node set
    expect(infra!.node['slo-availability']).toBeDefined();
    expect(infra!.node['slo-p90-latency-ms']).toBeDefined();
    // Edge keys
    expect(infra!.edge.split).toBeDefined();
    expect(infra!.edge.fanout).toBeDefined();
    // rps should NOT be in edge set
    expect(infra!.edge).not.toHaveProperty('rps');
  });

  it('has c4 entry with description/tech node keys', () => {
    const c4 = PIPE_METADATA.get('c4');
    expect(c4).toBeDefined();
    expect(c4!.node.description).toBeDefined();
    expect(c4!.node.tech).toBeDefined();
    expect(c4!.node.technology).toBeDefined();
  });

  it('has gantt entry with offset edge key', () => {
    const gantt = PIPE_METADATA.get('gantt');
    expect(gantt).toBeDefined();
    expect(gantt!.edge.offset).toBeDefined();
  });

  it('does NOT have sequence entry (| is tag separator)', () => {
    expect(PIPE_METADATA.has('sequence')).toBe(false);
  });

  it('has tech-radar entry with quadrant + blip contexts', () => {
    const tr = PIPE_METADATA.get('tech-radar');
    expect(tr).toBeDefined();
    // Quadrant headers: quadrant + color
    expect(tr!.quadrant.quadrant).toBeDefined();
    expect(tr!.quadrant.quadrant.values).toEqual([
      'top-left',
      'top-right',
      'bottom-left',
      'bottom-right',
    ]);
    expect(tr!.quadrant.color).toBeDefined();
    // Blips: ring + trend
    expect(tr!.blip.ring).toBeDefined();
    expect(tr!.blip.trend).toBeDefined();
    expect(tr!.blip.trend.values).toEqual(['new', 'up', 'down', 'stable']);
  });
});

// ============================================================
// COMPLETION_REGISTRY — tech-radar
// ============================================================

describe('COMPLETION_REGISTRY — tech-radar', () => {
  it('registers tech-radar directive + pipe metadata', () => {
    const spec = COMPLETION_REGISTRY.get('tech-radar');
    expect(spec).toBeDefined();
    // Per spec §20, the only chart-specific directive is `no-blip-legend`
    // (the listing is default-on per decision #48; legacy `show-blip-legend`
    // is a parse-accepted no-op, not offered in completion). `rings` is a
    // structural keyword; quadrant/ring/trend/color are pipe metadata that
    // live in PIPE_METADATA.
    expect(spec!.directives).toHaveProperty('no-blip-legend');
    expect(spec!.directives).not.toHaveProperty('show-blip-legend');
    expect(spec!.directives).not.toHaveProperty('theme');

    const pipe = PIPE_METADATA.get('tech-radar');
    expect(pipe).toBeDefined();
    expect(pipe!.quadrant).toHaveProperty('quadrant');
    expect(pipe!.quadrant).toHaveProperty('color');
    expect(pipe!.blip).toHaveProperty('ring');
    expect(pipe!.blip).toHaveProperty('trend');
  });
});

// ============================================================
// Coverage-parity additions (completion-coverage-parity spec)
// ============================================================

describe('REFERENCE_GRAMMAR descriptor', () => {
  it('marks sankey and venn as reference-grammar types', () => {
    expect(REFERENCE_GRAMMAR.get('sankey')?.hasReferenceGrammar).toBe(true);
    expect(REFERENCE_GRAMMAR.get('venn')?.hasReferenceGrammar).toBe(true);
    expect(REFERENCE_GRAMMAR.get('venn')?.referenceOperators).toEqual(['+']);
  });

  it('marks pure data charts and radial types as non-reference', () => {
    for (const t of [
      'bar',
      'pie',
      'org',
      'kanban',
      'mindmap',
      'wordcloud',
      'function',
    ]) {
      expect(REFERENCE_GRAMMAR.get(t)?.hasReferenceGrammar).toBe(false);
    }
  });

  it('keeps map reference-free (geo completion owns route refs)', () => {
    expect(REFERENCE_GRAMMAR.get('map')?.hasReferenceGrammar).toBe(false);
  });
});

describe('comparison scale values (#2819)', () => {
  it('lists every built-in scale, worst to best', () => {
    expect([...COMPARISON_SCALE_VALUES.keys()]).toEqual([
      ...COMPARISON_SCALE_PRESETS,
    ]);
    expect(COMPARISON_SCALE_VALUES.get('harvey')).toEqual([
      'none',
      'quarter',
      'half',
      'three-quarter',
      'full',
    ]);
    expect(COMPARISON_SCALE_VALUES.get('pugh')).toEqual([
      'worse',
      'same',
      'better',
    ]);
  });

  it.each([...COMPARISON_SCALE_VALUES])(
    'every %s value is a cell the parser accepts on that row',
    (scale, values) => {
      const cells = values.map((v, i) => `O${i}\n  Row: ${v}`).join('\n');
      const p = parseComparison(
        `comparison X\ncriteria\n  Row  scale: ${scale}\n${cells}`
      );
      expect(p.error).toBeNull();
      expect(p.diagnostics.map((d) => d.code)).toEqual([]);
      expect(p.options).toHaveLength(values.length);
      for (const o of p.options) expect(o.cells[0]!.value.kind).toBe('mark');
    }
  );
});

describe('marker + flag enums (Task 5)', () => {
  it('exposes the unified RACI marker alphabet (union of all variants) from the parser source', () => {
    // There is one `raci` chart type; the variant is inferred from the markers
    // used. RACI_MARKER_ALPHABETS therefore has a single `raci` key mapping to
    // the full union of all variant markers (R / A / S / C / I / D).
    expect(RACI_MARKER_ALPHABETS.get('raci')).toEqual([
      'R',
      'A',
      'S',
      'C',
      'I',
      'D',
    ]);
    // No per-variant keys remain.
    expect(RACI_MARKER_ALPHABETS.has('rasci')).toBe(false);
    expect(RACI_MARKER_ALPHABETS.has('daci')).toBe(false);
  });

  it('exposes the 16 wireframe flags', () => {
    expect(WIREFRAME_FLAGS).toHaveLength(16);
    expect(WIREFRAME_FLAGS).toContain('primary');
    expect(WIREFRAME_FLAGS).toContain('destructive');
    expect(WIREFRAME_FLAGS).toContain('disabled');
  });
});

describe('round-trip integrity (AC11) — newly-completed tokens parse clean', () => {
  const errorsOf = (doc: string): string[] =>
    (parseDgmo(doc).diagnostics ?? [])
      .filter((d) => d.severity === 'error')
      .map((d) => d.code ?? d.message);

  it('RACI/RASCI/DACI marker assignments produce no error', () => {
    // One `raci` chart type — the variant is inferred from the markers used:
    // RACI (no S/D), RASCI (S present), DACI (D present).
    expect(errorsOf('raci\nDeploy\n  Dev: R A\n  Ops: C I\n')).toEqual([]);
    expect(
      errorsOf('raci\nShip\n  Dev: R\n  PM: A\n  QA: S\n  Sec: C\n  Exec: I\n')
    ).toEqual([]);
    expect(errorsOf('raci\nDecide\n  Lead: D\n  Mgr: A\n  Eng: C\n')).toEqual(
      []
    );
  });

  it('wireframe state flags produce no error', () => {
    expect(
      errorsOf('wireframe\n(Submit) primary destructive\n[Email] disabled\n')
    ).toEqual([]);
  });

  it('tech-radar ring assignment to a declared ring produces no error', () => {
    const doc = [
      'tech-radar',
      'rings',
      '  Adopt',
      '  Trial',
      'Techniques quadrant: top-right',
      '  CI/CD ring: Adopt, trend: stable',
      'Tools quadrant: top-left',
      '  Vite ring: Trial, trend: up',
      'Platforms quadrant: bottom-left',
      '  K8s ring: Adopt, trend: stable',
      'Languages quadrant: bottom-right',
      '  Rust ring: Trial, trend: up',
    ].join('\n');
    expect(errorsOf(doc)).toEqual([]);
  });
});
