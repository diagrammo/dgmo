// ============================================================
// wireframe — the table cell limit (#2792)
// ============================================================
//
// A table draws one element per cell, and the number of cells comes from
// the text, not from its length: `table 400x400` is two short lines that ask
// for 160,000 cells, and a render of it ran out of memory (1 GiB, about 10 s
// of CPU). Three ways reach a large table — the `RxC` shorthand, a header row
// that widens a shorthand table past its `C`, and a header row over many
// data rows — so the limit is not checked on any one of them. `tableShape`
// is the one place that says how many rows and columns `renderTable` draws,
// and both the parser's error and the renderer's refusal count with it.
// Not author-tunable: crowding is the renderer's decision (dgmo/CLAUDE.md →
// Output rules).

import type { DiagnosticSpec } from '../diagnostics';
import type { ParsedWireframe, WireframeElement } from './types';

/** Most table cells one wireframe draws, counted across all its tables. */
export const WIREFRAME_MAX_TABLE_CELLS = 2500;

type TableFields = Pick<
  WireframeElement,
  'tableRows' | 'tableCols' | 'tableHeaders' | 'tableData'
>;

/** The rows and columns `renderTable` draws for a table element. */
export function tableShape(el: TableFields): { rows: number; cols: number } {
  const isSkeleton = el.tableRows !== undefined && el.tableCols !== undefined;
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- a 0-column skeleton (`table 3x0`) also falls back to 3 columns
  const cols = el.tableHeaders?.length || el.tableCols || 3;
  // A 0-row skeleton (`table 0x3`) also falls back to 3 rows.
  const rows = isSkeleton ? el.tableRows || 3 : (el.tableData?.length ?? 0);
  return { rows, cols };
}

/**
 * Cells one table element draws: its rows times its columns. A table with no
 * rows still draws its header row, one element per column, so it counts as
 * one row — otherwise a header-only table would draw any number of header
 * cells and count none.
 */
export function tableCellCount(el: TableFields): number {
  const { rows, cols } = tableShape(el);
  return Math.max(rows, 1) * cols;
}

function* walk(
  els: readonly WireframeElement[]
): Generator<WireframeElement, void, undefined> {
  for (const el of els) {
    yield el;
    if (el.inlineElements) yield* walk(el.inlineElements);
    yield* walk(el.children);
  }
}

/**
 * The first table at which the wireframe's running cell count passes
 * WIREFRAME_MAX_TABLE_CELLS, with the total of every table; null when the
 * whole wireframe is within the limit.
 */
export function tableCellOverflow(
  parsed: Pick<ParsedWireframe, 'roots' | 'modals'>
): { line: number; cells: number } | null {
  let total = 0;
  let line: number | null = null;
  for (const el of walk([...parsed.roots, ...parsed.modals])) {
    if (el.type !== 'table') continue;
    total += tableCellCount(el);
    if (line === null && total > WIREFRAME_MAX_TABLE_CELLS) {
      line = el.lineNumber;
    }
  }
  return line === null ? null : { line, cells: total };
}

export const WIREFRAME_DX = {
  TABLE_TOO_LARGE: {
    code: 'E_WIREFRAME_TABLE_TOO_LARGE',
    severity: 'error',
    chartType: 'wireframe',
    title: 'Table too large',
    message: (p: { cells?: number }) =>
      `This wireframe's tables have ${Number.isFinite(p.cells) ? String(p.cells) : 'too many'} cells; a wireframe draws at most ${WIREFRAME_MAX_TABLE_CELLS} table cells. Show a few sample rows, or use a smaller table RxC.`,
    hint: `Keep the tables in one wireframe to ${WIREFRAME_MAX_TABLE_CELLS} cells or fewer (rows times columns): a mockup needs a few sample rows, not the whole data set.`,
    example: `wireframe\ntable 100x100`,
  },
} satisfies Record<string, DiagnosticSpec>;

export const WIREFRAME_DIAGNOSTICS: DiagnosticSpec[] =
  Object.values(WIREFRAME_DX);
