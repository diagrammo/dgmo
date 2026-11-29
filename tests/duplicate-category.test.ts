// #2256: two bar or line rows with the same category label share one x slot —
// bars overlap and a line doubles back — so the parser warns on the later row.
import { describe, it, expect } from 'vitest';
import { parseChart } from '../src/chart';
import { renderForExport } from '../src/d3';

const dupes = (src: string) =>
  parseChart(src).diagnostics.filter((d) => d.code === 'W_DUPLICATE_CATEGORY');

describe('W_DUPLICATE_CATEGORY', () => {
  it('warns on the repeated row of a line chart, naming the first line', () => {
    const found = dupes('line Vitals\n07:00 4\n08:00 6\n07:00 5');
    expect(found).toHaveLength(1);
    expect(found[0]!.line).toBe(4);
    expect(found[0]!.severity).toBe('warning');
    expect(found[0]!.message).toContain('"07:00"');
    expect(found[0]!.message).toContain('line 2');
    expect(found[0]!.hint).toContain('2026-11-22 07:00');
  });

  it('warns once per repeat, on every later row', () => {
    const found = dupes('line L\nA 1\nA 2\nA 3');
    expect(found.map((d) => d.line)).toEqual([3, 4]);
  });

  it('stays quiet when labels are unique', () => {
    expect(dupes('line L\n2026-11-22 07:00 4\n2026-11-23 07:00 5')).toEqual([]);
  });

  it('keeps the merge: the parse still holds both rows', () => {
    expect(parseChart('line L\nA 1\nB 2\nA 3').data).toHaveLength(3);
  });

  it('leaves bar to E_DUPLICATE_BAR_CATEGORY', () => {
    expect(dupes('bar B\nA 1\nB 2\nA 3')).toEqual([]);
  });

  it('does not fire on pie, where each row is its own slice', () => {
    expect(dupes('pie P\nA 1\nA 2')).toEqual([]);
  });
});

// #2495: on a bar a repeated name is an error; the first row is drawn and
// each repeat is dropped, so one column holds one bar.
const barDupes = (src: string) =>
  parseChart(src).diagnostics.filter(
    (d) => d.code === 'E_DUPLICATE_BAR_CATEGORY'
  );

describe('E_DUPLICATE_BAR_CATEGORY', () => {
  const src = 'bar Totals\nSame 3\nSame -6\nSame 2';

  it('errors once per repeat, naming the line it repeats', () => {
    const found = barDupes(src);
    expect(found.map((d) => d.line)).toEqual([3, 4]);
    for (const d of found) {
      expect(d.severity).toBe('error');
      expect(d.message).toContain('"Same"');
      expect(d.message).toContain('line 2');
    }
  });

  it('keeps only the first row', () => {
    const { data } = parseChart(src);
    expect(data.map((d) => [d.label, d.value])).toEqual([['Same', 3]]);
  });

  it('draws one bar per distinct name', async () => {
    const svg = await renderForExport(src, 'light');
    expect(svg.match(/class="dgmo-datum"/g) ?? []).toHaveLength(1);
    const two = await renderForExport('bar B\nA 1\nB 2\nA 3', 'light');
    expect(two.match(/class="dgmo-datum"/g) ?? []).toHaveLength(2);
  });

  it('applies inside a stack block, per cluster', () => {
    const block =
      'bar Revenue\nstack\n  Hardware blue\n  Software green\n\nNorth\n  2024 40 22\n  2025 44 30\nSouth\n  2024 31 18\n  2025 29 26';
    expect(barDupes(block)).toEqual([]);
    const repeated = block.replace('2025 44 30', '2024 44 30');
    expect(barDupes(repeated).map((d) => d.line)).toEqual([8]);
    expect(parseChart(repeated).data).toHaveLength(3);
  });

  it('applies inside a group block', () => {
    const g =
      'bar Revenue\ngroup\n  Hardware blue\n  Software green\n\nQ1 40 22\nQ2 44 30\nQ1 31 18';
    expect(barDupes(g).map((d) => d.line)).toEqual([8]);
    expect(parseChart(g).data.map((d) => d.label)).toEqual(['Q1', 'Q2']);
  });

  it('drops notes anchored on a dropped row without a second diagnostic', () => {
    const r = parseChart('bar B\nA 1\nA 2\n  note why\nB 3');
    expect(r.diagnostics.filter((d) => d.line === 4)).toEqual([]);
  });
});
