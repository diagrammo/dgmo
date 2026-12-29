// ============================================================
// .dgmo Unified Format — Chart Type Router
// ============================================================

// parseVisualization is the no-explicit-type fallback parser in parseDgmo (not
// part of the derived chartTypeParsers, which come from the registry).
import { detectInlineComments } from './utils/inline-comment';
import { parseVisualization } from './visualizations/parse';
import { rewriteMathText } from './math-text';
// Detection lives in its own module so importing it costs no parser table —
// see the header there (#638). Re-exported here because this has always been
// its address for consumers and tests.
import { parseDgmoChartType } from './chart-type-detect';
import { extractPaletteDirective } from './palettes/directive';
import { qrContrastWarnings } from './qr/contrast';
import {
  extractCanvasSizeDirective,
  resolveCanvasSize,
} from './canvas-size-directive';
import { liftUnsupportedEmphasis } from './utils/emphasis';
import {
  isHeaderOnly,
  liftLateOptions,
  liftUnknownOptions,
} from './unknown-option';
import {
  detectBorrowedArrows,
  liftUnsupportedArrows,
} from './utils/borrowed-arrows';
import { liftUnclosedBrackets } from './utils/unclosed-bracket';
export {
  parseDgmoChartType,
  looksLikeGantt,
  looksLikeC4,
} from './chart-type-detect';
import {
  makeDgmoError,
  suggest,
  dedupeDiagnostics,
  emit,
  MISTYPED_CHART_TYPE_DX,
  EMPTY_DIAGRAM_DX,
} from './diagnostics';
import { attachHints } from './diagnostics-registry';
import type { DgmoError } from './diagnostics';
import { chartTypes, RETIRED_CHART_TYPES } from './chart-types';
import {
  CHART_TYPE_REGISTRY,
  REGISTRY_BY_ID,
  isExtendedChartParser,
} from './chart-type-registry';
import type { RenderCategory } from './chart-type-registry';
import { normalizeLineSeparators } from './utils/line-separators';
import { ownValue } from './utils/own-key';

// ============================================================
// Public render-category API — derived from the chart-type registry.
// ============================================================

/** User-visible rendering category for dispatch and routing. */
export type { RenderCategory };

/**
 * Returns the render category for a given chart type, or `null` if unknown.
 * Use this instead of the internal framework map for dispatch in consumers.
 */
export function getRenderCategory(chartType: string): RenderCategory | null {
  return REGISTRY_BY_ID.get(chartType.toLowerCase())?.category ?? null;
}

/**
 * Returns true if the chart type is an extended chart type
 * handled by parseExtendedChart (scatter, sankey, function, heatmap, funnel).
 * Returns false for standard chart types and all other types.
 */
export function isExtendedChartType(chartType: string): boolean {
  const descriptor = REGISTRY_BY_ID.get(chartType.toLowerCase());
  return descriptor ? isExtendedChartParser(descriptor.parse) : false;
}

/**
 * Returns all supported chart type identifiers in canonical (tier) order,
 * derived from `chartTypes`. Consumers that need alphabetical order should
 * call `.sort()` explicitly.
 */
export function getAllChartTypes(): string[] {
  return chartTypes.map((c) => c.id);
}

/**
 * Canonical descriptions for every supported chart type. Derived from
 * `chartTypes` so there is exactly one place to update when adding a new
 * type. Consumed by the CLI `dgmo types` command, the editor autocomplete
 * popup, and the MCP `list_chart_types` tool.
 */
export const CHART_TYPE_DESCRIPTIONS: Record<string, string> =
  Object.fromEntries(chartTypes.map((c) => [c.id, c.description]));

// ============================================================
// Parser registry — single source of truth for id → parser
// ============================================================

type ParseResult = { diagnostics: readonly DgmoError[] };
type ParseFn = (content: string) => ParseResult;

/**
 * Maps every chart-type id to the parser that handles it, DERIVED from
 * `CHART_TYPE_REGISTRY` (src/chart-type-registry.ts). Adding a new chart type
 * means adding ONE descriptor there plus its `chartTypes` metadata entry; the
 * `chart-type-registry.test.ts` cross-check asserts the registry, `chartTypes`,
 * the render-category sites, and the export handlers all stay in sync.
 */
export const chartTypeParsers: ReadonlyArray<readonly [string, ParseFn]> =
  CHART_TYPE_REGISTRY.map((d) => [d.id, d.parse] as const);

/** Ids in the same order as `chartTypeParsers`; used for cross-checks. */
export const knownChartTypeIds: readonly string[] = chartTypeParsers.map(
  ([id]) => id
);

const PARSER_BY_ID: Map<string, ParseFn> = new Map(chartTypeParsers);

/** All known chart type names for colon-pattern detection. */
const ALL_KNOWN_TYPES: ReadonlySet<string> = new Set(knownChartTypeIds);

/**
 * Parse DGMO content and return diagnostics without rendering.
 * Useful for the CLI and editor to surface all errors before attempting render.
 */
export function parseDgmo(content: string): {
  diagnostics: DgmoError[];
  chartType: string | null;
  /**
   * The canvas the file's own `size` / `aspect` line asks for, in canvas px,
   * or null when it has neither (#1966). An `aspect` line alone takes the
   * 1200px export width, as `render()` does with no caller width. A host
   * drawing with the per-type renderers sizes its chart from this.
   */
  canvas: { width: number; height: number } | null;
} {
  // Dedupe at the parse boundary so one offending line never reports the same
  // problem N times — keeps the fix-loop signal clean for the CLI, the editor,
  // and the MCP `validate_diagram` tool.
  // The `palette` line is every chart type's, so it is lifted out here rather
  // than taught to each parser — its warnings ride along with theirs.
  // `$…$` math too (#2527) — its warnings travel with the rest.
  // U+2028 / U+2029 / lone CR first: they make line regexes backtrack (#3415).
  const math = rewriteMathText(normalizeLineSeparators(content));
  const directive = extractPaletteDirective(math.content);
  // So are `size` and `aspect`, the file's own canvas (#1966).
  const sized = extractCanvasSizeDirective(directive.content);
  const result = parseDgmoUndeduped(sized.content);
  result.diagnostics = [
    ...math.diagnostics,
    ...directive.diagnostics,
    ...sized.diagnostics,
    ...result.diagnostics,
    ...(result.chartType === 'qr'
      ? qrContrastWarnings(
          sized.content,
          directive,
          directive.mode ? [directive.mode] : ['light', 'dark']
        )
      : []),
  ];
  return {
    // `attachHints` backfills the registry's repair sentence by code, so the
    // hint travels however the diagnostic was constructed. See its own comment.
    diagnostics: attachHints(dedupeDiagnostics(result.diagnostics)),
    chartType: result.chartType,
    canvas: fileCanvas(sized),
  };
}

/** The file's canvas, from its lifted `size` / `aspect` line, or null. */
function fileCanvas(
  sized: ReturnType<typeof extractCanvasSizeDirective>
): { width: number; height: number } | null {
  const { width, height } = resolveCanvasSize(sized, {});
  return width !== undefined && height !== undefined ? { width, height } : null;
}

function parseDgmoUndeduped(content: string): {
  diagnostics: DgmoError[];
  chartType: string | null;
} {
  const chartType = parseDgmoChartType(content);

  if (!chartType) {
    // Check for common mistake: colon in chart type declaration (e.g. "bar: Sales")
    const colonDiag = detectColonChartType(content);
    if (colonDiag) {
      const fallback = parseVisualization(content).diagnostics;
      return { diagnostics: [colonDiag, ...fallback], chartType: null };
    }

    // No chart type detected — try visualization parser as fallback
    return {
      diagnostics: parseVisualization(content).diagnostics,
      chartType: null,
    };
  }

  // A lowercase `highlight` or `dim` line on a type that cannot read it is
  // lifted out here, so it warns instead of drawing an element named
  // "highlight …" or "dim …" (#2040, #3510).
  const highlight = liftUnsupportedEmphasis(content, chartType);
  // So is a misspelt header option (#3419): it warns instead of becoming a
  // node, an error or nothing.
  const options = liftUnknownOptions(highlight.content, chartType);
  // And an arrow the type does not draw (#3423): one error, and the parser
  // reads the line as if it had said `->`.
  const arrows = liftUnsupportedArrows(options.content, chartType);
  // And a `[` left open (#3424): one error, and the parser reads the line
  // closed.
  const brackets = liftUnclosedBrackets(arrows.content);
  // And an option after the first content line (#3425): one warning, and
  // the parser reads it moved up into the header, so it is still applied.
  // Last, because it reorders lines: every other lift counts the author's
  // lines, and the parser's diagnostics are mapped back through `toOriginal`.
  const late = liftLateOptions(brackets.content, chartType);
  const lifted = {
    content: brackets.content,
    diagnostics: [
      ...highlight.diagnostics,
      ...options.diagnostics,
      ...arrows.diagnostics,
      ...brackets.diagnostics,
      ...late.diagnostics,
    ],
  };
  const liftedLines = new Set([...arrows.lines, ...brackets.lines]);
  const body = lifted.content;

  const parser = PARSER_BY_ID.get(chartType);
  if (parser) {
    const read = parser(late.content);
    const parsed =
      late.content === body
        ? read
        : {
            diagnostics: read.diagnostics.map((d) =>
              d.line > 0 ? { ...d, line: late.toOriginal(d.line) } : d
            ),
          };
    // The parser read a lifted arrow line as `->` and a lifted bracket line
    // closed; what it says about that line is about the rewrite, so the
    // lifted error stands alone.
    const result = liftedLines.size
      ? {
          diagnostics: parsed.diagnostics.filter(
            (d) => !liftedLines.has(d.line)
          ),
        }
      : parsed;
    const mistyped = detectMistypedChartType(content, chartType);
    return {
      diagnostics: [
        ...(mistyped ? [mistyped] : []),
        ...lifted.diagnostics,
        ...emptyDiagramDiagnostics(body, chartType, result.diagnostics),
        ...detectBorrowedArrows(body, chartType),
        ...detectInlineComments(body, chartType),
      ],
      chartType,
    };
  }

  // Unknown id (defensive): fall through to visualization parser.
  const result = parseVisualization(body);
  return {
    diagnostics: [
      ...lifted.diagnostics,
      ...emptyDiagramDiagnostics(body, chartType, result.diagnostics),
    ],
    chartType,
  };
}

// ============================================================
// Common-mistake detectors
// ============================================================

/**
 * Detects colon-separated chart type declarations like "bar: Sales" or "pie: Data".
 * Returns a diagnostic if the word before the colon is a known or similar chart type.
 */
/** Mermaid's spelling → ours, for first words no edit distance would find. */
const MERMAID_FIRST_WORDS: Readonly<Record<string, string>> = {
  graph: 'flowchart',
  journey: 'journey-map',
};

/**
 * The no-colon sibling of `detectColonChartType`: a first line whose opening
 * word is close to a chart type but is not one, on a document that therefore
 * fell through to content inference.
 *
 * 🔴 Only a LOWERCASE bare word is considered. Every chart-type id is
 * lowercase, while the first token of an inferred diagram is usually a node or
 * person name and is capitalised — so this refuses to guess at `Barr Smith` in
 * an org chart, which `suggest` would otherwise offer to "correct" to `bar`.
 */
function detectMistypedChartType(
  content: string,
  resolved: string
): DgmoError | null {
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    const match = trimmed.match(/^([a-z][a-z0-9-]*)(?:\s|$)/);
    if (!match) return null; // not a bare lowercase word — no declaration attempt
    const word = match[1]!;
    if (ALL_KNOWN_TYPES.has(word)) return null; // spelled correctly

    // Words another tool spells differently. Edit distance cannot reach these —
    // `graph` is four edits from `gantt` and nowhere near `flowchart` — and
    // arriving from Mermaid is the single likeliest way to type a first line
    // DGMO does not know.
    const alias =
      ownValue(MERMAID_FIRST_WORDS, word) ??
      ownValue(RETIRED_CHART_TYPES, word);
    const suggestion = alias
      ? `Did you mean '${alias}'?`
      : suggest(word, [...ALL_KNOWN_TYPES]);
    if (!suggestion) return null;
    return emit(MISTYPED_CHART_TYPE_DX, i + 1, { word, resolved, suggestion });
  }
  return null;
}

function detectColonChartType(content: string): DgmoError | null {
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    const match = trimmed.match(/^(\w[\w-]*)\s*:\s*(.*)$/);
    if (!match) return null; // First non-empty line doesn't match colon pattern

    // Regex captured groups 1 and 2 by successful match.
    const word = match[1]!.toLowerCase();
    const rest = match[2]!.trim();

    if (ALL_KNOWN_TYPES.has(word)) {
      const example = rest ? `${word} ${rest}` : word;
      return makeDgmoError(
        i + 1,
        `Remove the colon — use '${example}' instead of '${trimmed}'. DGMO chart types don't use colons.`
      );
    }

    // Check if it's a misspelling of a known type
    const hint = suggest(word, [...ALL_KNOWN_TYPES]);
    if (hint) {
      return makeDgmoError(
        i + 1,
        `Unknown chart type: ${word}. ${hint} Also, DGMO chart types don't use colons.`
      );
    }

    return null; // First line has colon but isn't a chart type — normal data
  }
  return null;
}

/**
 * Chart types for which a one-line file is the intended shape, not an omission.
 * `live-link dgm_7f2a91` IS the whole diagram — the shorthand form of §38.3,
 * and the spelling a docs fence uses — so the warning below would fire on every
 * correctly written one. A bare `whiteboard` line is a blank canvas — the
 * state every new board starts in, drawn on rather than typed (#1248).
 */
const EMPTY_CONTENT_EXEMPT = new Set(['live-link', 'whiteboard']);

/**
 * Chart types drawn from their options alone: a `countdown`, `goal` or `qr`
 * file is all header lines (`target 10000`, `payload …`), so a header with
 * no rows below it is the whole diagram, not an empty one (#3524).
 */
const HEADER_IS_CONTENT = new Set(['countdown', 'goal', 'qr']);

/**
 * True when content has no data lines: only the chart type line, or the chart
 * type line and header options (`stack A, B` under `bar`, #3524).
 */
function isEmptyContent(content: string, chartType: string | null): boolean {
  if (chartType && EMPTY_CONTENT_EXEMPT.has(chartType)) return false;
  const nonEmpty = content.split('\n').filter((l) => {
    const t = l.trim();
    // `#` is a comment only in PERT (§1.2); elsewhere it is content.
    if (chartType === 'pert' && t.startsWith('#')) return false;
    return t !== '' && !t.startsWith('//');
  });
  if (nonEmpty.length <= 1) return true;
  return (
    chartType !== null &&
    !HEADER_IS_CONTENT.has(chartType) &&
    isHeaderOnly(content, chartType)
  );
}

/**
 * The parser's diagnostics, made one behaviour for an empty diagram (#2505):
 * every chart type reports exactly one `E_EMPTY_DIAGRAM` error, so each draws
 * the error card and the CLI exits 1. Parsers react to an empty body in their
 * own way (an error, a warning, or nothing), so their empty-body diagnostics
 * are replaced, and the first one's wording is kept as the message because it
 * names what is missing ("No links found").
 */
function emptyDiagramDiagnostics(
  content: string,
  chartType: string | null,
  parserDiagnostics: readonly DgmoError[]
): DgmoError[] {
  if (!isEmptyContent(content, chartType)) return [...parserDiagnostics];
  const own =
    parserDiagnostics.find((d) => d.severity === 'error') ??
    parserDiagnostics.find((d) => d.severity === 'warning');
  return [emit(EMPTY_DIAGRAM_DX, 1, own ? { reason: own.message } : {})];
}
