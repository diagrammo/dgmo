// ============================================================
// @diagrammo/dgmo — Public API
// ============================================================
//
// This is the frozen public surface. Everything else lives in
// `@diagrammo/dgmo/advanced` (unstable, no semver), `@diagrammo/dgmo/editor`,
// or `@diagrammo/dgmo/highlight`. The browser drop-ins are files you point a
// `<script src>` at, published as `@diagrammo/dgmo-standalone` — NOT subpath
// imports, and no longer in this package.
//
// If you need something not exported here, import from `/advanced` and
// accept the no-semver contract. (The legacy `/internal` alias was removed at 1.0.)

import { render as renderInternal } from './render';
import {
  encodeDiagramUrl as encodeDiagramUrlInternal,
  decodeDiagramUrl as decodeDiagramUrlInternal,
  type CompactViewState,
} from './sharing';
import { parseDgmo as validate } from './dgmo-router';
import { palettes, getPalette } from './palettes';
import type { PaletteConfig } from './palettes/types';
import type { Theme } from './themes';
import type { MapDataSource } from './d3';
import { formatDgmoError, type DgmoError } from './diagnostics';
import { renderErrorCard } from './error-card';
import { choosePalette, extractPaletteDirective } from './palettes/directive';

export type { CompactViewState } from './sharing';

// ============================================================
// render(text, options?)
// ============================================================

export interface RenderOptions {
  theme?: Theme;
  /**
   * A `PaletteConfig` (e.g. `palettes.catppuccin`) or a palette id string
   * (e.g. `'catppuccin'`). Unknown ids fall back to the default palette.
   */
  palette?: PaletteConfig | string;
  /**
   * A palette that beats the diagram's own `palette` line — for a deliberate
   * per-embed choice such as a fence attribute or a CLI flag. Same forms as
   * `palette`. Who wins, highest first: `paletteOverride`, the file's own
   * `palette` line, `palette`, Slate.
   */
  paletteOverride?: PaletteConfig | string;
  /**
   * How to handle parse errors:
   *   'svg'    — render an inline error SVG (default)
   *   'silent' — return empty svg + diagnostics; caller handles UI
   *   'throw'  — throw an Error with the diagnostics
   */
  onError?: 'svg' | 'silent' | 'throw';
  /**
   * Pre-applied interactive view state — collapsed sections/columns,
   * active swimlane tag-group, etc. Used to render a specific view
   * non-interactively (server-side render, share-link decode).
   */
  viewState?: CompactViewState;
  /**
   * Canvas to draw onto, in px. Defaults to the 1200x800 export sheet.
   *
   * Omit these and nothing changes. Pass them when the result is going into a
   * box whose shape you already know — fitting the default sheet to a narrow
   * column inherits its aspect, so a one-line meter arrives as tall as a poster.
   */
  width?: number;
  height?: number;
  /**
   * Basemap assets for `map` charts — the data itself, or a loader returning
   * it. `render()` reads nothing from the filesystem or the network on its own,
   * so this is the only way a map obtains a basemap, and its presence here is
   * what tells a caller whether a render can touch the environment.
   *
   * - Node / CLI / SSR: pass the `loadMapData` loader from
   *   `@diagrammo/dgmo/advanced`. It runs only when the content really is a
   *   map, so a non-map render never pays to read the assets.
   * - Browser / Worker / Obsidian: pass your bundled `MapData`.
   *
   * Omit it and a map renders empty with an `E_MAP_DATA_NOT_SUPPLIED`
   * diagnostic. Every other chart type ignores this option.
   */
  mapData?: MapDataSource;
  /**
   * Whiteboard images: turn an image ref (a relative path such as
   * `board.assets/9f3c.webp`, or an `https://` URL) into an href — a data URI
   * or a URL. Supplied → its answer is final, and `undefined` draws a plain
   * box labelled "image not uploaded". Omitted → `https://` refs pass through
   * and everything else is that box. Every other chart type ignores it.
   */
  resolveImage?: (ref: string) => string | undefined;
  /**
   * Whiteboard sticky notes: `true` draws them and `false` hides them,
   * whatever the board's `no-notes` says. Omitted, the directive decides.
   * Every other chart type ignores it.
   */
  showNotes?: boolean;
}

export type { MapDataSource };

export interface RenderResult {
  svg: string;
  diagnostics: DgmoError[];
}

/**
 * Render DGMO source to an SVG string.
 *
 * @example
 * ```ts
 * import { render, palettes, themes } from '@diagrammo/dgmo';
 *
 * const { svg } = await render(text, {
 *   palette: palettes.catppuccin,
 *   theme: themes.dark,
 * });
 * document.getElementById('chart').innerHTML = svg;
 * ```
 */
export async function render(
  text: string,
  options?: RenderOptions
): Promise<RenderResult> {
  // Accept either a PaletteConfig object or a palette-id string. The embed
  // block and other callers pass the id by name; normalizing here means the
  // resolved config flows to BOTH renderInternal and the error card (which
  // indexes palette.light/.dark — a bare string id crashed it).
  const palette =
    typeof options?.palette === 'string'
      ? getPalette(options.palette)
      : (options?.palette ?? palettes.slate);
  const override =
    typeof options?.paletteOverride === 'string'
      ? getPalette(options.paletteOverride)
      : options?.paletteOverride;
  const onError = options?.onError ?? 'svg';

  const result = await renderInternal(text, {
    ...(options?.theme !== undefined && { theme: options.theme }),
    palette: palette.id,
    ...(override !== undefined && { paletteOverride: override.id }),
    ...(options?.viewState !== undefined && { viewState: options.viewState }),
    ...(options?.width !== undefined && { width: options.width }),
    ...(options?.height !== undefined && { height: options.height }),
    ...(options?.mapData !== undefined && { mapData: options.mapData }),
    ...(options?.resolveImage !== undefined && {
      resolveImage: options.resolveImage,
    }),
    ...(options?.showNotes !== undefined && {
      showNotes: options.showNotes,
    }),
  });

  const errors = result.diagnostics.filter((d) => d.severity === 'error');

  if (errors.length === 0) {
    return result;
  }

  if (onError === 'throw') {
    throw new Error(
      `DGMO parse error: ${errors.map(formatDgmoError).join('; ')}`
    );
  }

  if (onError === 'silent') {
    return result;
  }

  // 'svg' (default): render an inline error card so the author sees what
  // broke, on which line, and the offending source — see error-card.ts.
  // We show the card whenever there are error-severity diagnostics, even if a
  // parser produced a partial SVG: a misleading half-diagram is worse than a
  // clear "here's what's wrong" for an embedded host (remark/astro/obsidian).
  // The card is drawn in the palette the diagram would have been drawn in.
  const chosen = choosePalette(extractPaletteDirective(text), {
    palette: palette.id,
    ...(override !== undefined && { paletteOverride: override.id }),
    ...(options?.theme !== undefined && { theme: options.theme }),
  });
  const cardPalette =
    override ??
    chosen.palette ??
    (chosen.paletteId === palette.id ? palette : getPalette(chosen.paletteId));
  return {
    svg: renderErrorCard(errors, text, cardPalette, chosen.theme),
    diagnostics: result.diagnostics,
  };
}

// ============================================================
// validate(text)
// ============================================================

export { validate };

// The file's own canvas — its `size` / `aspect` line (#1966). `render()` and
// `validate()` lift it already; a host drawing with the per-type renderers
// lifts it with this, so the line never reaches a parser as content.
export {
  extractCanvasSizeDirective,
  resolveCanvasSize,
} from './canvas-size-directive';
export type { CanvasSizeDirective } from './canvas-size-directive';
export { rewriteMathText } from './math-text';
export type { MathRewrite } from './math-text';

// ============================================================
// formatDgmoError(err)
// ============================================================

export { formatDgmoError };

// ============================================================
// Sharing — encodeDiagramUrl / decodeDiagramUrl
// ============================================================

export interface EncodeDiagramUrlOptions {
  baseUrl?: string;
  palette?: PaletteConfig;
  theme?: Theme;
  filename?: string;
  /**
   * Initial view state to embed in the URL — re-applied when the link is
   * decoded so recipients open the diagram in the same configuration.
   */
  viewState?: CompactViewState;
}

/**
 * Encode DGMO text into a shareable URL. Returns null if the compressed
 * payload exceeds the 8 KB URL limit.
 */
export function encodeDiagramUrl(
  text: string,
  options?: EncodeDiagramUrlOptions
): string | null {
  const internalTheme =
    options?.theme === 'light' || options?.theme === 'dark'
      ? options.theme
      : undefined;
  const result = encodeDiagramUrlInternal(text, {
    ...(options?.baseUrl !== undefined && { baseUrl: options.baseUrl }),
    ...(options?.palette?.id !== undefined && { palette: options.palette.id }),
    ...(internalTheme !== undefined && { theme: internalTheme }),
    ...(options?.filename !== undefined && { filename: options.filename }),
    ...(options?.viewState !== undefined && { viewState: options.viewState }),
  });
  return 'error' in result && result.error ? null : (result.url ?? null);
}

export interface DecodedDiagramUrl {
  text: string;
  palette?: PaletteConfig;
  theme?: Theme;
  filename?: string;
}

/**
 * Decode a share URL back into DGMO text plus optional palette/theme/filename.
 * Returns null if the URL contains no valid DGMO payload.
 */
export function decodeDiagramUrl(url: string): DecodedDiagramUrl | null {
  const decoded = decodeDiagramUrlInternal(url);
  if (!decoded.dsl) return null;
  const palette = decoded.palette ? getPalette(decoded.palette) : undefined;
  const out: DecodedDiagramUrl = { text: decoded.dsl };
  if (palette) out.palette = palette;
  if (decoded.theme) out.theme = decoded.theme;
  if (decoded.filename) out.filename = decoded.filename;
  return out;
}

// ============================================================
// Palettes + themes (namespaces)
// ============================================================

export { palettes, getPalette, resolvePaletteOrFallback } from './palettes';
export { themes, type Theme } from './themes';

// ============================================================
// SVG embed normalization (responsive inline embedding)
// ============================================================
// Tightens a static render() SVG's viewBox to its content + strips fixed
// width/height so hosts (Obsidian, remark/markdown, web) can size it to its
// natural aspect ratio with no dead space. Pure string transform.
export {
  normalizeSvgForEmbed,
  getEmbedSvgViewBox,
  defaultEmbedBackground,
} from './utils/svg-embed';
export type { NormalizeSvgForEmbedOptions } from './utils/svg-embed';
// Export framing (#1638): render() and renderForExport() already apply it;
// exported for a host that serializes its own live SVG for export.
export {
  fitSvgToContent,
  measureSvgContent,
  EXPORT_FIT_PAD,
} from './utils/export-fit';
export type {
  FitSvgToContentOptions,
  ContentMeasurement,
} from './utils/export-fit';

// ============================================================
// Map chart-type completion (gazetteer-fed; §24B.5/.8)
// ============================================================
// Pure + dependency-injected: the caller supplies the `Gazetteer` asset. Safe
// to export from the main index — no d3-geo/topojson runtime imports.
export {
  completeMapPlaces,
  completeMapRegions,
  searchMapLocations,
} from './map/completion';
export type {
  MapPlaceCompletion,
  MapRegionCompletion,
  MapCompletionOptions,
  MapLocationMatch,
} from './map/completion';
export type {
  Gazetteer,
  GazetteerEntry,
  RegionName,
  RegionNames,
} from './map/data/types';

// ============================================================
// Chart-type registry (stable; cross-consumer essential — promoted to
// root at 1.0 so consumers needn't reach into the no-semver `/advanced`)
// ============================================================
export { chartTypes } from './chart-types';
export type { ChartTypeMeta, ChartTypeId } from './chart-types';

// ============================================================
// Map data (DI asset shape; stable — promoted to root at 1.0 for the
// obsidian/app browser-render path that injects bundled map JSON)
// ============================================================
export type { MapData } from './map/resolved-types';

// Whiteboard ink codec (spec §39.6) — public so the app's canvas encodes
// strokes with the very function the parser decodes them with.
export {
  encodeInk,
  decodeInk,
  INK_DEFAULT_TOLERANCE,
  INK_PRESSURE_LEVELS,
} from './whiteboard/ink-codec';
export type {
  InkPoint,
  EncodeInkOptions,
  InkDecodeResult,
} from './whiteboard/ink-codec';

// Whiteboard glyphs (#1924) — public so the app's canvas, rail and tool
// cursor draw the very paths dgmo's renderer draws.
export { GLYPH_VIEWBOX, GLYPH_STROKE, glyphPaths } from './glyphs/registry';
export type { GlyphName } from './glyphs/registry';

// ============================================================
// SPIKE: hand-built D3 data-chart engine — interactive mount + adapter
// (browser-runtime; lets hosts replace the ECharts live-preview path)
// ============================================================
export { mountD3DataChart } from './charts-d3/mount';
export type { MountedD3Chart, MountD3Opts } from './charts-d3/mount';
export {
  attachDataChartInteractions,
  type DataChartInteractionOpts,
} from './charts-d3/interactions';
export { supportsD3DataChart, D3_DATA_CHART_TYPES } from './charts-d3';

// ============================================================
// The sanitizing boundary for renderer output entering a live document.
// Browser-only, and it takes an ELEMENT: parse into a detached holder,
// sanitize, then move the result into the page — the module comment says why
// the order is load-bearing. `mountD3DataChart` above does exactly that.
// ============================================================
export { sanitizeSvgInPlace } from './utils/sanitize-svg';

// ============================================================
// Collapse write-through — host-side source edits
// ============================================================
// Pure line edits that add or remove the `collapsed` marker on a node line, a
// `[group]` header, or an indented group property line. A host that binds the
// static SVG's collapse toggles (`data-node-toggle` / `data-group-toggle`)
// writes the result back to its document, so the fold lives in the source.
// ============================================================
export {
  applyCollapsedMarker,
  applyCollapsedMarkerAtLine,
  applyGroupHeaderCollapsedMarkerAtLine,
  applyIndentedGroupCollapsedMarkerAtLine,
  applyNoteCollapsedMarkerAtLine,
} from './utils/collapse-marker';
// The one fold edit a static host needs: give it a toggle's line and state,
// it detects the chart type and returns the edited source (#1741).
export { foldAtLine } from './utils/fold-at-line';

// ============================================================
// Public types
// ============================================================

export type { PaletteConfig, PaletteColors } from './palettes/types';
export type { DgmoError, DgmoFix, DgmoSeverity } from './diagnostics';
export { emit } from './diagnostics';
export type {
  DiagnosticSpec,
  DiagnosticParams,
  EmitOptions,
} from './diagnostics';
export { listDiagnosticCodes, getDiagnosticSpec } from './diagnostics-registry';
