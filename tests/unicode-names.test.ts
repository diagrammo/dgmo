import { describe, it, expect } from 'vitest';
import { parseClassDiagram } from '../src/class/parser';
import { parseERDiagram } from '../src/er/parser';
import { parseInfra } from '../src/infra/parser';
import { parseFlowchart } from '../src/graph/flowchart-parser';
import { parseState } from '../src/graph/state-parser';
import { parseOrg } from '../src/org/parser';
import { parseFamily } from '../src/family/parser';
import { parseSitemap } from '../src/sitemap/parser';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';

// Names outside Latin script must parse in every name-bearing chart type
// (diagrammo/diagrammo#2508).
describe('non-Latin names parse without diagnostics', () => {
  it('class: CJK name with extends, Arabic name with member', () => {
    const r = parseClassDiagram(
      'class\n轮船 extends 容器\n  +名称: string\n容器\n  *-- سفينة\nسفينة\n  +رقم: number'
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.classes.map((c) => c.name)).toEqual(['轮船', '容器', 'سفينة']);
    expect(r.relationships.some((x) => x.type === 'extends')).toBe(true);
  });

  it('class: lowercase Latin still warns, Greek capital accepted', () => {
    expect(
      parseClassDiagram('class\nvessel').diagnostics.length
    ).toBeGreaterThan(0);
    expect(parseClassDiagram('class\nΣχήμα').diagnostics).toEqual([]);
  });

  it('er: Arabic table with column, CJK relationship', () => {
    const r = parseERDiagram(
      'er\nسفينة\n  رقم int pk\n船员\n  id int pk\n  1--* سفينة'
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.tables.map((t) => t.name)).toEqual(['سفينة', '船员']);
    expect(r.tables[0]!.columns[0]!.name).toBe('رقم');
    const r2 = parseERDiagram(
      'er\n船员\n  id int pk\n  1-属于-* 船\n船\n  id int pk'
    );
    expect(r2.diagnostics).toEqual([]);
    expect(r2.relationships[0]!.label).toBe('属于');
  });

  it('infra: CJK node and leading-emoji node keep their following lines', () => {
    const r = parseInfra(
      'infra\nedge\n  rps: 1000\n  -> 网关\n网关\n  -> 🌐 Web\n🌐 Web\n  instances: 2'
    );
    expect(r.diagnostics).toEqual([]);
    const names = r.nodes.map((n) => n.label);
    expect(names).toContain('网关');
    expect(names).toContain('🌐 Web');
  });

  const cases: [string, (s: string) => { diagnostics: unknown[] }, string][] = [
    [
      'flowchart',
      parseFlowchart as never,
      'flowchart\n(开始) -> [处理] -> (انتهاء)',
    ],
    [
      'state',
      parseState as never,
      'state\n[*] -> 开始\n开始 -> مكتمل\nمكتمل -> [*]',
    ],
    ['org', parseOrg as never, 'org\n总经理\n  مدير'],
    ['family', parseFamily as never, 'family\n祖父\n  父亲\n    أحمد'],
    ['sitemap', parseSitemap as never, 'sitemap\n首页\n  关于\n  اتصل'],
    [
      'boxes-and-lines',
      parseBoxesAndLines as never,
      'boxes-and-lines\n服务 -> قاعدة',
    ],
  ];
  for (const [name, parse, src] of cases) {
    it(name, () => {
      expect(parse(src).diagnostics).toEqual([]);
    });
  }
});
