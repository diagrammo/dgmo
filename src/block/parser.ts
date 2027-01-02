// ============================================================
// Block diagram — Parser
// ============================================================
//
// Grid-structured (not a pure indent hierarchy): one source line = one row of
// `[bracket]` cells (+ `_` gaps). A block becomes a CONTAINER by indenting a
// sub-grid under it. Metadata is parsed from the tail AFTER the `]` (the
// boxes-and-lines group idiom — robust to colons inside a label) and a group's
// tag cascades to children. Columns are inferred from the widest row unless
// `columns N` is given; short rows that evenly divide the column count spread to
// fill, a lone block fills the width, and an over-long span clamps to the count.
// A `rows: N` block covers N rows; the rows below place their cells in the
// first free columns, so they flow around it (#2841). A block alone on its line
// whose indented body is `- note` lines carries those notes instead of a grid;
// under a row of several blocks, `[Label] - note` lines give a note to the box
// they name.

import type { DgmoError } from '../diagnostics';
import type { PaletteColors } from '../palettes';
import { peelGroupColor } from '../colors';
import { withPaletteLifted } from '../palettes/directive';
import {
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import { TAG_DECLARED_AFTER_CONTENT_MESSAGE } from '../diagnostics';
import {
  unclosedBracket,
  unrecognizedLine,
} from '../language-rule-diagnostics';
import type { Writable } from '../utils/brand';
import type { TagGroup } from '../utils/tag-groups';
import {
  matchTagBlockHeading,
  validateTagValues,
  validateTagGroupNames,
  stripDefaultModifier,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  tagAttrKey,
  activeTagNoMatchMessage,
  peelUndrawnTreatments,
} from '../utils/tag-groups';
import {
  measureIndent,
  extractColor,
  parseFirstLine,
  fillModeFromToken,
  removedCollapsedWarning,
} from '../utils/parsing';
import type {
  ParsedBlock,
  BlockOptions,
  BlockGrid,
  BlockCell,
  BlockNode,
} from './types';
import { isBlockNode } from './types';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { hasOwnKey, ownValue } from '../utils/own-key';

type ContentLine = { indent: number; trimmed: string; lineNumber: number };

/** A `- note` line in a block's indented body; the match is the marker. */
const NOTE_RE = /^-(?:\s+|$)/;

/** A note under a row of several blocks, naming its box: `[Label] - note`. */
const LABELED_NOTE_RE = /^\[([^\]]*)\]\s*-(?:\s+(.*)|$)/;

/**
 * Place a grid's cells, CSS-grid style: each row fills left to right, and a
 * cell takes the first columns at or after the previous cell's end that no
 * tall (`rows: N`) block above still covers and that fit inside `cols`. A cell
 * that fits nowhere inside goes after the last one, past the edge, as an
 * over-wide row always has. Sets each cell's `col`; returns the widest row's
 * end column and the rows a tall block starts in or covers.
 */
/**
 * Most columns a grid has and most a block spans (#3666). `columns N` and
 * `span: N` clamp to it at parse time: placement walks every column a span
 * covers, so an uncapped author number cost seconds of CPU and then a
 * RangeError. The value matches the layout's widest column, in pixels
 * (`MAX_COL`, layout.ts), only by coincidence: this one counts columns.
 */
const MAX_GRID_COLUMNS = 250;

/** Clamp a `columns N` / `span: N` value, warning once when it is cut. */
function capColumns(
  value: number,
  directive: string,
  line: number,
  pushWarning: (line: number, message: string, code?: string) => void
): number {
  if (value <= MAX_GRID_COLUMNS) return value;
  pushWarning(
    line,
    `${directive} ${value} is over the limit of ${MAX_GRID_COLUMNS} columns — using ${MAX_GRID_COLUMNS}`
  );
  return MAX_GRID_COLUMNS;
}

function placeCells(
  grid: BlockGrid,
  cols: number
): { width: number; tallRows: Set<number> } {
  const covered: Set<number>[] = grid.rows.map(() => new Set<number>());
  const tallRows = new Set<number>();
  let width = 0;
  grid.rows.forEach((row, r) => {
    const taken = covered[r]!;
    const free = (c: number, span: number): boolean => {
      for (let k = c; k < c + span; k++) if (taken.has(k)) return false;
      return true;
    };
    let cursor = 0;
    for (const cell of row) {
      const span = cell.span || 1;
      let c = cursor;
      while (c < cols && !(c + span <= cols && free(c, span))) c++;
      if (!(c + span <= cols && free(c, span))) {
        c = cursor;
        while (!free(c, span)) c++;
      }
      cell.col = c;
      const rows = isBlockNode(cell) ? cell.rows : 1;
      for (let rr = r; rr < r + rows && rr < grid.rows.length; rr++) {
        for (let k = c; k < c + span; k++) covered[rr]!.add(k);
        if (rows > 1) tallRows.add(rr);
      }
      cursor = c + span;
      width = Math.max(width, cursor);
    }
  });
  return { width, tallRows };
}

export function parseBlock(
  content: string,
  palette?: PaletteColors
): ParsedBlock {
  return withPaletteLifted(content, (lifted) => parseBlockRaw(lifted, palette));
}

function parseBlockRaw(content: string, palette?: PaletteColors): ParsedBlock {
  const options: BlockOptions = { noLegend: false };
  const result: Writable<ParsedBlock> = {
    type: 'block',
    title: null,
    titleLineNumber: null,
    top: { cols: null, rows: [] },
    tagGroups: [],
    options,
    diagnostics: [],
    error: null,
  };

  const fail = makeFail(result);
  const pushError = (line: number, message: string, code?: string): void => {
    const diag = makeDgmoError(line, message, 'error', code);
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };
  const pushWarning = (line: number, message: string, code?: string): void => {
    result.diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };
  const pushDiagError = (diag: DgmoError): void => {
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  if (!content?.trim()) {
    return fail(0, 'No content provided');
  }

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let contentStarted = false;
  let topCols: number | null = null;
  let currentTagGroup: Writable<TagGroup> | null = null;
  let activeTagLine = 0;
  const aliasMap = new Map<string, string>();
  const contentLines: ContentLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const lineNumber = i + 1;
    const trimmed = line.trim();

    if (!trimmed) {
      currentTagGroup = null;
      continue;
    }
    if (trimmed.startsWith('//')) continue;

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (
      i > 0 &&
      parseChartFrameLine(result, line, lineNumber, result.diagnostics)
    )
      continue;

    // --- Header phase ---
    if (!contentStarted) {
      // First line declares `block [Title]`.
      if (result.titleLineNumber === null && i === 0) {
        const firstLine = parseFirstLine(trimmed);
        if (firstLine) {
          if (firstLine.chartType !== 'block') {
            let msg = `Expected chart type "block", got "${firstLine.chartType}"`;
            const hint = suggest(firstLine.chartType, ['block']);
            if (hint) msg += `. ${hint}`;
            return fail(lineNumber, msg);
          }
          result.title = firstLine.title ?? null;
          result.titleLineNumber = lineNumber;
          continue;
        }
      }

      // Tag group heading: `tag Team as t`.
      const tagBlockMatch = matchTagBlockHeading(trimmed);
      if (tagBlockMatch) {
        currentTagGroup = {
          name: tagBlockMatch.name,
          ...(tagBlockMatch.alias !== undefined && {
            alias: tagBlockMatch.alias,
          }),
          entries: [],
          lineNumber,
        };
        if (tagBlockMatch.alias) {
          aliasMap.set(
            tagBlockMatch.alias.toLowerCase(),
            tagAttrKey(tagBlockMatch.name)
          );
        }
        aliasMap.set(
          tagAttrKey(tagBlockMatch.name),
          tagAttrKey(tagBlockMatch.name)
        );
        result.tagGroups.push(currentTagGroup);
        continue;
      }

      // Tag group entries (indented `Value color`).
      if (currentTagGroup) {
        const indent = measureIndent(line);
        if (indent > 0) {
          const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
          const { label: colorless, color } = extractColor(
            cleanEntry,
            palette,
            result.diagnostics,
            lineNumber
          );
          const label = peelUndrawnTreatments(
            colorless,
            'block',
            result.diagnostics,
            lineNumber
          );
          if (isDefault || currentTagGroup.entries.length === 0) {
            currentTagGroup.defaultValue = label;
          }
          currentTagGroup.entries.push({
            value: label,
            color: color ?? AUTO_TAG_COLOR_SENTINEL,
            lineNumber,
          });
          continue;
        }
        currentTagGroup = null;
      }

      // Header directives (indent 0). A top-level `columns N` applies to the
      // outer grid but may sit before the tag block, so it's a header line.
      if (measureIndent(line) === 0) {
        const headerCols = trimmed.match(/^columns\s+(\d+)\s*$/);
        if (headerCols) {
          topCols = capColumns(
            parseInt(headerCols[1]!, 10),
            '`columns`',
            lineNumber,
            pushWarning
          );
          continue;
        }
        if (/^no-legend\s*$/.test(trimmed)) {
          options.noLegend = true;
          continue;
        }
        if (/^no-title\s*$/.test(trimmed)) {
          options.noTitle = true;
          continue;
        }
        // `active-tag <Group>|none` (§1.3): which tag group colours the cells.
        const activeTag = trimmed.match(/^active-tag\s+(.+)$/);
        if (activeTag) {
          options.activeTag = activeTag[1]!.trim();
          activeTagLine = lineNumber;
          continue;
        }
        if (/^legend-inline\s*$/.test(trimmed)) {
          options.legendInline = true;
          continue;
        }
        const fm = fillModeFromToken(trimmed);
        if (fm !== null) {
          if (fm === 'tint') delete options.fillMode;
          else options.fillMode = fm;
          continue;
        }
      }
    }

    // Tag groups after content has begun are an error.
    if (contentStarted && matchTagBlockHeading(trimmed)) {
      pushError(
        lineNumber,
        TAG_DECLARED_AFTER_CONTENT_MESSAGE,
        'E_TAG_DECLARED_AFTER_CONTENT'
      );
      continue;
    }

    // --- Content phase ---
    contentStarted = true;
    currentTagGroup = null;
    contentLines.push({ indent: measureIndent(line), trimmed, lineNumber });
  }

  // Finalize auto tag colors before any color resolution.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  // --- Build the grid tree (recursive over indentation) ---
  let idx = 0;
  let nodeCounter = 0;
  const baseIndent = contentLines.length > 0 ? contentLines[0]!.indent : 0;

  const parseGrid = (base: number): BlockGrid => {
    const grid: BlockGrid = { cols: null, rows: [] };
    while (idx < contentLines.length) {
      const ln = contentLines[idx]!;
      if (ln.indent < base) break;
      if (ln.indent > base) {
        // Orphan deeper line with no container header — skip with a hint.
        pushWarning(
          ln.lineNumber,
          `Over-indented line "${ln.trimmed}" has no parent block — ignored`
        );
        idx++;
        continue;
      }

      const colsMatch = ln.trimmed.match(/^columns\s+(\d+)\s*$/);
      if (colsMatch) {
        grid.cols = capColumns(
          parseInt(colsMatch[1]!, 10),
          '`columns`',
          ln.lineNumber,
          pushWarning
        );
        idx++;
        continue;
      }

      if (/^\[|^_(?=\s|$)|^space(?=\s|$)/.test(ln.trimmed)) {
        const cells = parseRow(
          ln.trimmed,
          ln.lineNumber,
          aliasMap,
          () => ++nodeCounter,
          pushWarning,
          pushDiagError,
          palette
        );
        idx++;
        // A lone block followed by an indented body is a CONTAINER — or, when
        // the body is `- note` lines, a block with notes drawn inside it.
        const only = cells.length === 1 ? cells[0]! : null;
        if (
          only &&
          isBlockNode(only) &&
          idx < contentLines.length &&
          contentLines[idx]!.indent > base
        ) {
          if (NOTE_RE.test(contentLines[idx]!.trimmed)) {
            const notes: string[] = [];
            while (
              idx < contentLines.length &&
              contentLines[idx]!.indent > base &&
              NOTE_RE.test(contentLines[idx]!.trimmed)
            ) {
              const text = contentLines[idx]!.trimmed.replace(NOTE_RE, '');
              if (text) notes.push(text);
              idx++;
            }
            if (notes.length > 0) only.notes = notes;
          } else {
            only.grid = parseGrid(contentLines[idx]!.indent);
          }
        } else if (cells.length > 1) {
          // Under a row of several blocks a note names its box:
          // `[Key Partners] - Suppliers`. A bare `- note` has no one box to go
          // in, and a label that is not in the row, or is in it twice, warns.
          const isNoteLine = (t: string): boolean =>
            NOTE_RE.test(t) || LABELED_NOTE_RE.test(t);
          while (
            idx < contentLines.length &&
            contentLines[idx]!.indent > base &&
            isNoteLine(contentLines[idx]!.trimmed)
          ) {
            const ln2 = contentLines[idx]!;
            idx++;
            const m = ln2.trimmed.match(LABELED_NOTE_RE);
            if (!m) {
              pushWarning(
                ln2.lineNumber,
                `Note "${ln2.trimmed}" is under a row of ${cells.length} blocks — name its box, as in "[Label] - note"; ignored`
              );
              continue;
            }
            const label = m[1]!.trim();
            const text = (m[2] ?? '').trim();
            const rowBlocks = cells.filter(isBlockNode);
            const owners = rowBlocks.filter((c) => c.label === label);
            if (owners.length === 0) {
              let msg = `Note "${ln2.trimmed}" names [${label}], which is not in this row; ignored`;
              const hint = suggest(
                label,
                rowBlocks.map((c) => c.label)
              );
              if (hint) msg += `. ${hint}`;
              pushWarning(ln2.lineNumber, msg);
              continue;
            }
            if (owners.length > 1) {
              pushWarning(
                ln2.lineNumber,
                `Note "${ln2.trimmed}" names [${label}], which is in this row ${owners.length} times; ignored`
              );
              continue;
            }
            if (text) (owners[0]!.notes ??= []).push(text);
          }
        }
        if (cells.length > 0) grid.rows.push(cells);
        continue;
      }

      {
        const diag = unrecognizedLine(ln.lineNumber, ln.trimmed, {
          expected: `Block rows are bracketed (e.g. [A] [B]) or a "columns N" directive.`,
        });
        result.diagnostics.push(diag);
        result.error ??= formatDgmoError(diag);
      }
      idx++;
    }
    return grid;
  };

  result.top = parseGrid(baseIndent);
  if (topCols !== null && result.top.cols === null) result.top.cols = topCols;

  // --- Layout inference: row clamp, columns, span clamp, even-fill,
  // placement (recursive) ---
  const inferGrid = (grid: BlockGrid): void => {
    // A tall block covers at most the rows left in its grid.
    grid.rows.forEach((row, r) => {
      for (const c of row)
        if (isBlockNode(c) && c.rows > grid.rows.length - r)
          c.rows = grid.rows.length - r;
    });
    const natural = placeCells(grid, Infinity);
    const cols = grid.cols ?? Math.max(1, natural.width);
    grid.cols = cols;
    const touched = natural.tallRows;
    grid.rows.forEach((row, r) => {
      for (const c of row) if (c.span > cols) c.span = cols; // clamp overflow
      // A row a tall block starts in or passes through keeps its spans: the
      // free columns there are not the whole width.
      if (touched.has(r)) return;
      const cnt = row.length;
      const allOne = row.every((c) => (c.span || 1) === 1);
      if (allOne && cnt > 0 && cnt < cols && cols % cnt === 0) {
        const sp = cols / cnt;
        for (const c of row) c.span = sp; // even-fill divisible short rows
      }
    });
    placeCells(grid, cols);
    for (const row of grid.rows)
      for (const c of row) if (isBlockNode(c) && c.grid) inferGrid(c.grid);
  };
  inferGrid(result.top);

  // --- Tags: cascade group → children, then validate ---
  const allNodes: BlockNode[] = [];
  const collect = (grid: BlockGrid): void => {
    for (const row of grid.rows)
      for (const c of row)
        if (isBlockNode(c)) {
          allNodes.push(c);
          if (c.grid) collect(c.grid);
        }
  };
  collect(result.top);

  if (result.tagGroups.length > 0) {
    const tagKeys = result.tagGroups.map((g) => tagAttrKey(g.name));
    const cascade = (
      grid: BlockGrid,
      inherited: Record<string, string>
    ): void => {
      for (const row of grid.rows)
        for (const c of row) {
          if (!isBlockNode(c)) continue;
          for (const k of tagKeys) {
            if (
              !hasOwnKey(c.metadata, k) &&
              ownValue(inherited, k) !== undefined
            ) {
              c.metadata[k] = ownValue(inherited, k)!;
            }
          }
          if (c.grid) cascade(c.grid, c.metadata);
        }
    };
    cascade(result.top, {});
    validateTagValues(allNodes, result.tagGroups, pushWarning, suggest);
    validateTagGroupNames(result.tagGroups, pushWarning);
  }

  // Outside the tagGroups guard: naming a group when none is declared is
  // exactly the case worth reporting.
  const activeTagWarning = activeTagNoMatchMessage(
    options.activeTag,
    result.tagGroups
  );
  if (activeTagWarning) {
    pushWarning(activeTagLine || 1, activeTagWarning, 'W_ACTIVE_TAG_NO_MATCH');
  }

  if (allNodes.length === 0 && !result.error) {
    const diag = makeDgmoError(1, 'No blocks found in block diagram');
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
  }

  return result;
}

// ============================================================
// Row + cell parsing
// ============================================================

/** Scan a row left-to-right into cells: each `[label]` carries trailing
 *  metadata up to the next `[` or gap token; `_`/`space` are empty cells. */
function parseRow(
  line: string,
  lineNumber: number,
  aliasMap: Map<string, string>,
  nextId: () => number,
  pushWarning: (line: number, message: string, code?: string) => void,
  pushDiagError: (diag: DgmoError) => void,
  palette?: PaletteColors
): BlockCell[] {
  const cells: BlockCell[] = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    while (i < n && line[i] === ' ') i++;
    if (i >= n) break;

    const gap = line.slice(i).match(/^(_|space)(?=\s|$)/);
    if (gap) {
      cells.push({ empty: true, span: 1, col: 0 });
      i += gap[1]!.length;
      continue;
    }

    if (line[i] === '[') {
      const end = line.indexOf(']', i);
      if (end < 0) {
        pushDiagError(unclosedBracket(lineNumber, line));
        break;
      }
      const label = line.slice(i + 1, end).trim();
      i = end + 1;

      // Collect trailing metadata tokens until the next bracket or gap token.
      let tail = '';
      while (i < n) {
        let k = i;
        while (k < n && line[k] === ' ') k++;
        if (k >= n || line[k] === '[') {
          i = k;
          break;
        }
        let e = k;
        while (e < n && line[e] !== ' ' && line[e] !== '[') e++;
        const tok = line.slice(k, e);
        if (tok === '_' || tok === 'space') {
          i = k;
          break;
        }
        tail += (tail ? ' ' : '') + tok;
        i = e;
      }

      // A colour word opens the tail (§1.8, #3470): `[Auth] blue, span: 2`.
      const head = /^([^\s,:]+)(?=\s|,|$)\s*,?/.exec(tail);
      let color: string | undefined;
      if (head) {
        const colorDiags: DgmoError[] = [];
        const peel = peelGroupColor(head[1]!, lineNumber, colorDiags, palette);
        if (peel.colorName !== undefined || colorDiags.length > 0) {
          color = peel.color;
          colorDiags.forEach(pushDiagError);
          tail = tail.slice(head[0].length).trim();
        }
      }
      const { meta, span, rows, collapsed, removedCollapsed } = parseBlockTail(
        tail,
        aliasMap
      );
      if (removedCollapsed !== undefined) {
        const d = removedCollapsedWarning(removedCollapsed, lineNumber);
        pushWarning(lineNumber, d.message, d.code);
      }
      const node: BlockNode = {
        id: `block-node-${nextId()}`,
        label,
        span:
          span === undefined
            ? 1
            : capColumns(span, '`span:`', lineNumber, pushWarning),
        rows: rows ?? 1,
        col: 0,
        collapsed,
        metadata: meta,
        ...(color !== undefined && { color }),
        lineNumber,
      };
      cells.push(node);
      continue;
    }

    i++; // skip stray character
  }
  return cells;
}

/** Parse the metadata tail after a `]`: comma-separated `key: value` pairs
 *  (boxes-and-lines idiom), plus the `span:` and `rows:` keys and the bare
 *  `collapsed` flag. `removedCollapsed` is the value of a removed
 *  `collapsed: <v>` (#3430). */
function parseBlockTail(
  tail: string,
  aliasMap: Map<string, string>
): {
  meta: Record<string, string>;
  span?: number;
  rows?: number;
  collapsed: boolean;
  removedCollapsed?: string;
} {
  let collapsed = false;
  const stripped = tail.replace(/(^|\s)collapsed(?=\s|$)/i, (_m, a: string) => {
    collapsed = true;
    return a;
  });

  const meta: Record<string, string> = {};
  let span: number | undefined;
  let rows: number | undefined;
  let removedCollapsed: string | undefined;
  for (const seg of stripped.split(',')) {
    const t = seg.trim();
    if (!t) continue;
    const colonIdx = t.indexOf(':');
    if (colonIdx < 0) continue; // bare words ignored (no status system)
    const rawKey = t.slice(0, colonIdx).trim().toLowerCase();
    const value = t.slice(colonIdx + 1).trim();
    if (rawKey === 'span') {
      const num = parseInt(value, 10);
      if (Number.isFinite(num) && num >= 1) span = num;
    } else if (rawKey === 'rows') {
      const num = parseInt(value, 10);
      if (Number.isFinite(num) && num >= 1) rows = num;
    } else if (rawKey === 'collapsed') {
      removedCollapsed = value;
    } else if (value) {
      meta[aliasMap.get(rawKey) ?? rawKey] = value;
    }
  }

  return {
    meta,
    ...(span !== undefined && { span }),
    ...(rows !== undefined && { rows }),
    collapsed,
    ...(removedCollapsed !== undefined && { removedCollapsed }),
  };
}
