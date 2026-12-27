// A bare name holds any non-reserved character on every chart type (§2.2,
// decision #87, diagrammo/diagrammo#3439). Class, er and infra used to need a
// letter (class: an uppercase one) first and, on infra, no punctuation.
import { describe, it, expect } from 'vitest';
import { parseClassDiagram } from '../src/class/parser';
import { parseERDiagram } from '../src/er/parser';
import { parseInfra } from '../src/infra/parser';

const NAMES = [
  '3rd Party',
  'R&D v2.0',
  'Dr. Smith',
  'C#/.NET',
  '_internal',
  'v2.0 API',
  'café 日本',
  'user account',
];

const errors = (d: readonly { severity: string; message: string }[]) =>
  d.filter((x) => x.severity === 'error').map((x) => x.message);

describe('bare-name character set (§2.2)', () => {
  it.each(NAMES)('infra: %s is a node', (name) => {
    const r = parseInfra(`infra\n\nEdge\n  -> ${name}\n${name}\n`);
    expect(errors(r.diagnostics)).toEqual([]);
    expect(r.nodes.map((n) => n.label)).toContain(name);
  });

  it.each(NAMES)('class: %s is a class', (name) => {
    const r = parseClassDiagram(`class\n\n${name}\n  + id: int\n`);
    expect(errors(r.diagnostics)).toEqual([]);
    expect(r.classes.map((c) => c.name)).toEqual([name]);
    expect(r.classes[0]!.members).toHaveLength(1);
  });

  it.each(NAMES)('er: %s is a table', (name) => {
    const r = parseERDiagram(`er\n\n${name}\n  id int pk\n`);
    expect(errors(r.diagnostics)).toEqual([]);
    expect(r.tables.map((t) => t.name)).toEqual([name]);
  });

  it('class: a relationship target takes the same characters', () => {
    const r = parseClassDiagram('class\n\nShip\n  --|> 3rd.party\n');
    expect(r.classes.map((c) => c.name)).toEqual(['Ship', '3rd.party']);
  });

  it('er: a relationship target takes the same characters', () => {
    const r = parseERDiagram('er\n\nusers\n  1--* 3rd Party\n');
    expect(r.relationships).toHaveLength(1);
    expect(r.tables.map((t) => t.name)).toContain('3rd Party');
  });

  it('class: a known option word before the first class is still an option', () => {
    const r = parseClassDiagram('class\n\nno-title\nShip\n');
    expect(r.options['no-title']).toBe('on');
    expect(r.classes.map((c) => c.name)).toEqual(['Ship']);
  });

  it('class: the kind word still leads a lowercase name', () => {
    const r = parseClassDiagram('class\n\ninterface serializable\n');
    expect(r.classes[0]).toMatchObject({
      name: 'serializable',
      modifier: 'interface',
    });
  });

  it('er: a relationship in column 1 is not a table', () => {
    const r = parseERDiagram('er\n\nusers\n1--* orders\n');
    expect(r.tables.map((t) => t.name)).toEqual(['users']);
    expect(r.diagnostics.map((d) => d.message)).toContain(
      '"1--* orders" must be indented under its source table, so the arrow is not drawn.'
    );
  });

  it('infra: an arrow line never starts a node', () => {
    const r = parseInfra('infra\n\nEdge\n  -> API\nAPI\n  ~> Queue\n');
    expect(r.nodes.map((n) => n.label).sort()).toEqual([
      'API',
      'Edge',
      'Queue',
    ]);
  });
});
