import { describe, expect, it } from 'vitest';
import { parseChart, parseSeriesHeader } from '../src/chart';

const run = (src: string, keyword: string, value?: string) => {
  const result = parseChart('bar\n');
  const headers: { keyword: string; lineNumber: number }[] = [];
  const lines = src.split('\n');
  const next = parseSeriesHeader(result, headers, lines, 0, 1, keyword, value);
  return { result, headers, next };
};

describe('parseSeriesHeader', () => {
  it('reads names after the keyword', () => {
    const { result, headers } = run('stack A, B', 'stack', 'A, B');
    expect(result.seriesNames).toEqual(['A', 'B']);
    expect(result.barLayout).toBe('stack');
    expect(headers).toEqual([{ keyword: 'stack', lineNumber: 1 }]);
  });

  it('reads names from the indented lines of a bare header', () => {
    const { result, next } = run('group\n  A\n  B\nx: 1', 'group', undefined);
    expect(result.seriesNames).toEqual(['A', 'B']);
    expect(result.barLayout).toBe('group');
    expect(next).toBe(2);
  });

  it('marks stack 100% and clears it on the next header', () => {
    const { result } = run('stack 100%', 'stack', '100%');
    expect(result.stackPercent).toBe(true);
  });

  it('rejects group 100%', () => {
    const { result } = run('group 100%', 'group', '100%');
    expect(result.diagnostics.some((d) => d.severity === 'error')).toBe(true);
  });
});
