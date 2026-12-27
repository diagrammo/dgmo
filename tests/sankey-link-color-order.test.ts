// A link's colour goes before its value on sankey and arc (#3445, decision
// #93, spec §16.5 and §17.3). The colour after the value is E_UNRECOGNIZED_LINE.
import { describe, it, expect } from 'vitest';
import { parseSankey } from '../src/data-chart-parser';
import { parseVisualization } from '../src/visualizations/parse';

const codes = (ds: { code?: string; severity: string }[]) =>
  ds.map((d) => `${d.severity}:${d.code ?? '?'}`);

describe('sankey link colour', () => {
  it('a colour before the value colours the link, not the target node', () => {
    const r = parseSankey('sankey T\nA -> B red 3500\nA -> C 2000\n');
    expect(codes(r.diagnostics)).toEqual([]);
    expect(r.links?.map((l) => [l.target, l.value, !!l.color])).toEqual([
      ['B', 3500, true],
      ['C', 2000, false],
    ]);
    expect(r.nodeColors?.['B']).toBeUndefined();
  });

  it('a source colour still colours the source node', () => {
    const r = parseSankey('sankey T\nA red -> B blue 10\n');
    expect(codes(r.diagnostics)).toEqual([]);
    expect(r.nodeColors?.['A']).toBeDefined();
    expect(r.links?.[0]?.color).toBeDefined();
  });

  it('an undirected link takes the colour in the same place', () => {
    const r = parseSankey('sankey T\nA -- B teal 5\n');
    expect(r.links?.[0]).toMatchObject({ target: 'B', directed: false });
    expect(r.links?.[0]?.color).toBeDefined();
  });

  it.each(['A -> B 3500 red', 'A -- B 3500 red', 'A -> B 3500 crimson'])(
    '%s: a word after the value is the error, with the fix',
    (line) => {
      const r = parseSankey(`sankey T\n${line}\nA -> C 2000\n`);
      const err = r.diagnostics.find((d) => d.code === 'E_UNRECOGNIZED_LINE');
      expect(err?.line).toBe(2);
      const [src, arrow, tgt, value, word] = line.split(' ');
      expect(err?.message).toContain(
        `Did you mean '${src} ${arrow} ${tgt} ${word} ${value}'?`
      );
      expect(r.links?.map((l) => l.target)).toEqual(['C']);
    }
  );
});

describe('arc link colour', () => {
  it('a colour before the weight colours the link', () => {
    const r = parseVisualization('arc T\nA -> B red 8\n');
    expect(codes(r.diagnostics)).toEqual([]);
    expect(r.links[0]).toMatchObject({ target: 'B', value: 8 });
    expect(r.links[0]?.color).toBeTruthy();
  });

  it('a colour after the weight is the error, not a target named "C 8 red"', () => {
    const r = parseVisualization('arc T\nA -> B 2\nA -> C 8 red\n');
    const err = r.diagnostics.find((d) => d.code === 'E_UNRECOGNIZED_LINE');
    expect(err?.line).toBe(3);
    expect(err?.message).toContain("Did you mean 'A -> C red 8'?");
    expect(r.links.map((l) => l.target)).toEqual(['B']);
  });

  it('a target ending in a number and a non-colour word is still a name', () => {
    const r = parseVisualization('arc T\nA -> Route 66 Diner\n');
    expect(r.links.map((l) => l.target)).toEqual(['Route 66 Diner']);
  });
});
