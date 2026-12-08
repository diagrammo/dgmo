// The wireframe table cell limit (#2792 slice c): a two-line wireframe could
// ask for rows × columns elements with no ceiling, and `table 400x400` ran a
// render out of memory. Every way of asking for cells is counted by the same
// shape renderTable draws with, and past WIREFRAME_MAX_TABLE_CELLS the parser
// refuses the diagram and the renderer draws nothing.
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseWireframe } from '../src/wireframe/parser';
import { layoutWireframe } from '../src/wireframe/layout';
import { renderWireframe } from '../src/wireframe/renderer';
import { WIREFRAME_MAX_TABLE_CELLS } from '../src/wireframe/limits';
import { render } from '../src/render';
import { getPalette } from '../src/palettes';

const CODE = 'E_WIREFRAME_TABLE_TOO_LARGE';

function errs(src: string) {
  return parseWireframe(src).diagnostics.filter((d) => d.code === CODE);
}

const headerRow = (n: number) =>
  '  ' + Array.from({ length: n }, (_, i) => `H${i + 1}`).join(', ');

describe('wireframe table cell limit (#2792)', () => {
  it('is 2500 cells', () => {
    expect(WIREFRAME_MAX_TABLE_CELLS).toBe(2500);
  });

  it.each([
    ['the audit payload 100x100', 'wireframe\ntable 100x100'],
    ['400x400', 'wireframe\ntable 400x400'],
    ['100000x100000', 'wireframe\ntable 100000x100000'],
    ['a row count past Number range', `wireframe\ntable ${'9'.repeat(400)}x2`],
    // A 0-column skeleton falls back to 3 columns: 1000 × 3.
    ['zero columns falling back to 3', 'wireframe\ntable 1000x0'],
    // The header row overrides the shorthand's column count: 300 × 10.
    [
      'a header row widening the shorthand',
      `wireframe\ntable 300x1\n${headerRow(10)}`,
    ],
    // No shorthand: a header row of 60 over 50 data rows is 3000 cells.
    [
      'a header row over data rows',
      `wireframe\ntable\n${headerRow(60)}\n${Array.from({ length: 50 }, () => '  a, b').join('\n')}`,
    ],
    // A header row with no data rows still draws one cell per column.
    ['a header-only table', `wireframe\ntable\n${headerRow(3000)}`],
    // Header-only tables add up: 6 tables of 500 header cells each.
    [
      'many small header-only tables',
      `wireframe\nmain\n${Array.from({ length: 6 }, () => `  table\n  ${headerRow(500)}`).join('\n')}`,
    ],
    // Every table counts: two tables of 1500 cells each.
    ['two tables together', 'wireframe\nmain\n  table 50x30\n  table 50x30'],
    ['a table in a modal', 'wireframe\nmodal Big\n  table 60x50'],
  ])('refuses %s', (_name, src) => {
    const parsed = parseWireframe(src);
    const e = errs(src);
    expect(e).toHaveLength(1);
    expect(e[0]!.severity).toBe('error');
    expect(e[0]!.message).toContain(
      `a wireframe draws at most ${WIREFRAME_MAX_TABLE_CELLS} table cells`
    );
    expect(parsed.error).not.toBeNull();
  });

  it('names the table that crosses the limit', () => {
    const e = errs('wireframe\nmain\n  table 50x30\n  table 50x30');
    expect(e[0]!.line).toBe(4);
    expect(e[0]!.message).toContain('have 3000 cells');
  });

  it.each([
    ['exactly 2500 cells', 'wireframe\ntable 50x50'],
    [
      'the documented example',
      `wireframe\ntable 5x4\n  Name, Email, Role, Status`,
    ],
    [
      'a data table',
      'wireframe\ntable\n  Name, Email, Role\n  John, john@, Admin\n  Sally, sally@, Editor',
    ],
    ['an empty table', 'wireframe\ntable'],
    [
      'a header-only table at the limit',
      `wireframe\ntable\n${headerRow(2500)}`,
    ],
  ])('accepts %s', (_name, src) => {
    expect(errs(src)).toHaveLength(0);
    expect(parseWireframe(src).error).toBeNull();
  });

  it('the renderer draws nothing for a refused wireframe, and draws a table within the limit', () => {
    const draw = (src: string) => {
      const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
      const container = dom.window.document.createElement('div');
      dom.window.document.body.appendChild(container);
      const parsed = parseWireframe(src);
      renderWireframe(
        container,
        parsed,
        layoutWireframe(parsed),
        getPalette('nord').light,
        false,
        undefined,
        { width: 1200, height: 800 }
      );
      return container;
    };
    expect(draw('wireframe\ntable 400x400').querySelectorAll('*')).toHaveLength(
      0
    );
    // 50 × 50 skeleton cells, one rect each, plus the border and header.
    expect(
      draw('wireframe\ntable 50x50').querySelectorAll('rect').length
    ).toBeGreaterThanOrEqual(2500);
  });

  it('render() refuses the payload with the error and no SVG', async () => {
    const { svg, diagnostics } = await render('wireframe\ntable 400x400');
    expect(svg).toBe('');
    expect(diagnostics.some((d) => d.code === CODE)).toBe(true);
  });
});
