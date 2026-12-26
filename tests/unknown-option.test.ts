// An unknown option in the header warns the same on every chart type
// (diagrammo/diagrammo#3419, spec §26.9, decision #71).
import { describe, it, expect } from 'vitest';
import { liftUnknownOptions } from '../src/unknown-option';

const lift = (src: string) => {
  const chartType = src.split('\n')[0]!.split(/\s+/)[0]!;
  return liftUnknownOptions(src, chartType);
};

describe('liftUnknownOptions', () => {
  it('lifts a misspelt option with a did-you-mean', () => {
    const r = lift('bar Sales\nno-legnd\nQ1 10\n');
    expect(r.content.split('\n')[1]).toBe('//');
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]).toMatchObject({
      line: 2,
      code: 'W_UNKNOWN_DIRECTIVE',
      severity: 'warning',
    });
    expect(r.diagnostics[0]!.message).toContain("'no-legend'");
  });

  it('says a known option takes no colon', () => {
    const r = lift('infra Edge\ndefault-rps: 100\nedge\n');
    expect(r.diagnostics[0]!.message).toContain("write 'default-rps 100'");
  });

  it('names an option of another chart type', () => {
    const r = lift('org Team\nno-percent\nAlice\n');
    expect(r.diagnostics[0]!.message).toContain('other chart types');
  });

  it('drops a value-display flag silently on a chart that has some', () => {
    const r = lift('bar Sales\nno-percent\nQ1 10\n');
    expect(r.diagnostics).toEqual([]);
    expect(r.content.split('\n')[1]).toBe('//');
  });

  it('leaves valid options, names and the body alone', () => {
    for (const src of [
      'bar Sales\nno-legend\nQ1 10\n',
      'org Team\nAlice\nno-legnd\n',
      'flowchart F\nbogus-opt val\n',
      'pestle P\nview: grid\n',
    ]) {
      const r = lift(src);
      expect(r.diagnostics, src).toEqual([]);
      expect(r.content, src).toBe(src);
    }
  });

  it('leaves an inferred chart alone', () => {
    const src = 'A -> B\nno-legnd\n';
    expect(liftUnknownOptions(src, 'flowchart').content).toBe(src);
  });
});
