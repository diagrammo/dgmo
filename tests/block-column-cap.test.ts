import { describe, it, expect } from 'vitest';
import { parseBlock } from '../src/block/parser';
import { isBlockNode, type BlockGrid } from '../src/block/types';

// #3666: `span:` and `columns N` were uncapped. Placement walks every column a
// span covers, so `[A] span: 20000000` burned ~9 s of CPU and then threw
// "Set maximum size exceeded". Both clamp at parse time to 250 columns.
const CAP = 250;

function spans(g: BlockGrid): number[] {
  return g.rows.flat().map((c) => c.span);
}

function capWarnings(r: ReturnType<typeof parseBlock>) {
  return r.diagnostics.filter((d) => /limit of 250 columns/.test(d.message));
}

describe('block columns and span are capped (#3666)', () => {
  it('a huge span clamps to the cap with one warning, without throwing', () => {
    let r!: ReturnType<typeof parseBlock>;
    expect(() => {
      r = parseBlock('block\n[A] span: 20000000\n');
    }).not.toThrow();
    const w = capWarnings(r);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain('`span:`');
    expect(w[0]!.line).toBe(2);
    expect(r.top.cols!).toBeLessThanOrEqual(CAP);
    expect(Math.max(...spans(r.top))).toBeLessThanOrEqual(CAP);
  });

  it('a huge header `columns` clamps to the cap with one warning, without throwing', () => {
    let r!: ReturnType<typeof parseBlock>;
    expect(() => {
      r = parseBlock('block\ncolumns 1000000000\n[A]\n');
    }).not.toThrow();
    const w = capWarnings(r);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain('`columns`');
    expect(r.top.cols).toBe(CAP);
    expect(Math.max(...spans(r.top))).toBeLessThanOrEqual(CAP);
  });

  it('a huge `columns` inside a container clamps the same way', () => {
    const r = parseBlock('block\n[Outer]\n  columns 1000000000\n  [A]\n');
    expect(capWarnings(r)).toHaveLength(1);
    const outer = r.top.rows[0]![0]!;
    expect(isBlockNode(outer) && outer.grid).toBeTruthy();
    if (isBlockNode(outer) && outer.grid) {
      expect(outer.grid.cols).toBe(CAP);
      expect(Math.max(...spans(outer.grid))).toBeLessThanOrEqual(CAP);
    }
  });

  it('values at or under the cap are unchanged and warn nothing', () => {
    const a = parseBlock('block\n[A] span: 3\n');
    expect(capWarnings(a)).toHaveLength(0);
    expect(a.top.rows[0]![0]!.span).toBe(3);

    const b = parseBlock('block\ncolumns 4\n[A] [B] [C] [D]\n');
    expect(capWarnings(b)).toHaveLength(0);
    expect(b.diagnostics.filter((d) => d.severity === 'warning')).toHaveLength(
      0
    );
    expect(b.top.cols).toBe(4);

    const c = parseBlock(`block\ncolumns ${CAP}\n[A] span: ${CAP}\n`);
    expect(capWarnings(c)).toHaveLength(0);
    expect(c.top.cols).toBe(CAP);
    expect(c.top.rows[0]![0]!.span).toBe(CAP);
  });
});
