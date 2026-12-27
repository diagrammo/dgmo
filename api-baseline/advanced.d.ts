import { D as DgmoError, C as ChartFrame, T as TagGroup, g as TagTreatment, h as TagEntry } from './tag-groups-BJ6k1xpS.js';
export { b as DgmoFix, c as DgmoSeverity, i as autoTagColorCycle, f as formatDgmoError, m as makeDgmoError, r as resolveActiveTagGroup, j as resolveTagColor, k as resolveTagValue, t as tagAttrKey, l as takeFootnoteBlock } from './tag-groups-BJ6k1xpS.js';
import { N as NumberFormatSpec, d as RenderForExportOptions, b as MapData, P as ParsedMap, e as ResolvedMap, f as MapNote, g as MapLayoutLegend, h as GeoExtent } from './export-context-DTttIic-.js';
import { MapDataSource } from './block.js';
export { A as AirportData, B as BoundaryTopology, G as Gazetteer, a as GazetteerEntry, i as MapDirectives, j as MapEdge, k as MapPoi, l as MapRegion, m as MapRoute, n as PoiPos, o as ProjectionFamily, R as RegionName, c as RegionNames, p as ResolvedEdge, q as ResolvedPoi, r as ResolvedRegion, s as ResolvedRoute } from './export-context-DTttIic-.js';
import { P as PaletteConfig, c as PaletteColors, C as CompactViewState } from './chart-types-Vrk6ViOV.js';
export { a as ChartTypeId, b as ChartTypeMeta, D as DecodedDiagramUrl, E as EncodeDiagramUrlOptions, e as EncodeDiagramUrlResult, d as chartTypes, f as decodeDiagramUrl, h as decodeViewState, i as encodeDiagramUrl, j as encodeViewState, k as getAvailablePalettes, g as getPalette, l as isValidHex, m as registerPalette } from './chart-types-Vrk6ViOV.js';
import { InkPoint } from './index.js';
export { C as CHART_TYPE_DESCRIPTIONS, M as MapCompletionOptions, d as MapLocationMatch, e as MapPlaceCompletion, f as MapRegionCompletion, R as RenderCategory, T as Theme, l as chartTypeParsers, g as completeMapPlaces, h as completeMapRegions, m as getAllChartTypes, n as getRenderCategory, o as isExtendedChartType, q as knownChartTypeIds, p as palettes, k as parseDgmo, s as searchMapLocations, t as themes, k as validate } from './themes-TihWz5Gf.js';
import { E as EmphasisDirective, P as ParsedOrg, F as FillMode, R as RaciMarker, a as ParsedRaci, b as RaciVariant, c as RaciTask } from './chart-meta-BFBHv3c0.js';
export { A as ALL_CHART_TYPES, I as ImportSource, O as OrgNode, d as RaciPhase, e as RaciRoleAssignment, f as ReadFileFn, g as ResolveImportsResult, h as contrastText, i as findOrgNodeIdByName, j as getSeriesColors, k as hexToHSL, l as hexToHSLString, m as hslToHex, n as mix, p as parseDgmoChartType, o as parseFirstLine, q as parseOrg, r as parseRaci, s as resolveOrgImports, t as shade, u as shapeFill, v as tint } from './chart-meta-BFBHv3c0.js';
import { Selection } from 'd3-selection';
import * as d3Scale from 'd3-scale';
import { GlyphName } from './index.js';
import { GeoProjection } from 'd3-geo';

/**
 * Stable diagnostic codes for in-arrow label parsing errors.
 *
 * **Active codes** — emitted by the parser pipeline today:
 *   - `ARROW_SUBSTRING_IN_LABEL` (TD-13)
 *   - `CONTROL_CHAR_IN_LABEL` (TD-14)
 *
 * See `docs/dgmo-language-spec-decisions.md` → TD-16 for the rationale.
 */
declare const ARROW_DIAGNOSTIC_CODES: {
    /** Active: label contains `->` or `~>` substring (TD-13). */
    readonly ARROW_SUBSTRING_IN_LABEL: "E_ARROW_SUBSTRING_IN_LABEL";
    /** Active: label contains a forbidden control character (TD-14). */
    readonly CONTROL_CHAR_IN_LABEL: "E_CONTROL_CHAR_IN_LABEL";
};
/**
 * Validate an in-arrow label against the TD-13 and TD-14 character-set
 * contract. Returns diagnostics (possibly empty). Does NOT mutate the label —
 * callers that want a normalized label should trim before calling.
 *
 * TD-13: label must not contain the substrings "->" or "~>".
 * TD-14: label must not contain C0 control chars other than tab, and no DEL.
 */
declare function validateLabelCharacters(label: string, lineNumber: number): DgmoError[];
interface ParseInArrowLabelResult {
    /** Cleaned label (trimmed; `undefined` if empty after trim per TD-10). */
    label: string | undefined;
    diagnostics: DgmoError[];
}
/**
 * Normalize and validate a raw in-arrow label.
 *
 * Behavior:
 *   - Trims leading/trailing whitespace (TD-8: internal whitespace preserved).
 *   - Empty-after-trim → `{ label: undefined }` (TD-10 normalization).
 *   - TD-13: emits `E_ARROW_SUBSTRING_IN_LABEL` if `->` or `~>` is present.
 *   - TD-14: emits `E_CONTROL_CHAR_IN_LABEL` for forbidden control chars.
 *
 * This helper is intentionally chart-agnostic: it operates on an already
 * extracted label string, leaving each chart's existing arrow-finding
 * tokenization in place. Edges no longer have a color slot on any chart
 * type (see spec §1.7 "Edge color is not a feature"); arrow content is
 * pure label text.
 */
declare function parseInArrowLabel(rawLabel: string, lineNumber: number): ParseInArrowLabelResult;

/**
 * Tag a primitive type `T` with a phantom brand `B`. The brand
 * exists only in the type system — `Brand<string, 'X'>` is a `string`
 * at runtime, but TypeScript treats it as nominally distinct from
 * plain `string` and from any other `Brand<string, ...>`.
 */
type Brand<T, B extends string> = T & {
    readonly __brand: B;
};

declare const atlasPalette: PaletteConfig;

declare const blueprintPalette: PaletteConfig;

declare const catppuccinPalette: PaletteConfig;

declare const nordPalette: PaletteConfig;

declare const slatePalette: PaletteConfig;

declare const tidewaterPalette: PaletteConfig;

declare const broadsheetPalette: PaletteConfig;

declare const tokyoNightPalette: PaletteConfig;

interface D3ExportDimensions {
    width?: number;
    height?: number;
    /** Map-only: when true, the map renderer suppresses its global stretch-fill and
     *  contain-fits (letterbox) instead. Set by `mapExportDimensions` when the export
     *  canvas was clamped/floored away from the map's content aspect, so the
     *  off-aspect canvas doesn't re-distort. Ignored by all non-map renderers. */
    preferContain?: boolean;
}

/** What the value of a `now-marker` line names. */
type NowMarkerValue = {
    readonly kind: 'now';
} | {
    readonly kind: 'time';
    readonly hour: number;
    readonly minute: number;
} | {
    readonly kind: 'date';
    readonly year: number;
    readonly month: number;
    readonly day: number;
} | {
    readonly kind: 'datetime';
    readonly year: number;
    readonly month: number;
    readonly day: number;
    readonly hour: number;
    readonly minute: number;
};
/** A parsed `now-marker` line. */
interface NowMarker {
    readonly value: NowMarkerValue;
    /** The value as written (`now`, `2026-12-08`, `14:30`). */
    readonly raw: string;
    /** Author caption, or null to caption the tab with the resolved value. */
    readonly caption: string | null;
    /** Named palette colour, or null for `palette.destructive`. */
    readonly color: string | null;
    readonly lineNumber: number;
}

type RelativeUnit = 'Week' | 'Month' | 'Quarter';

type AxisName = 'x' | 'y' | 'y-right';
type AxisScaleKind = 'linear' | 'log';
/** What the author asked of one numeric axis. Every field is optional. */
interface AxisSpec {
    scale?: AxisScaleKind;
    min?: number;
    max?: number;
    /** Line of the axis directive, for data-check diagnostics. */
    lineNumber?: number;
}
type AxisSpecs = Partial<Record<AxisName, AxisSpec>>;

type TimelineSort = 'time' | 'group' | 'tag';
interface TimelineEvent {
    date: string;
    endDate: string | null;
    label: string;
    group: string | null;
    metadata: Record<string, string>;
    lineNumber: number;
    uncertain?: boolean;
}
interface TimelineGroup {
    name: string;
    color: string | null;
    metadata: Record<string, string>;
    lineNumber: number;
    /** Source `collapsed` marker on the `[Lane]` header line (#1741). */
    collapsed?: boolean;
}
interface TimelineEra {
    startDate: string;
    endDate: string;
    label: string;
    color: string | null;
    lineNumber: number;
}
interface TimelineMarker {
    date: string;
    label: string;
    color: string | null;
    lineNumber: number;
}

/** Which axis a mark sits on. `value` is the value axis (y on a vertical
 *  chart). `cross` is the other one: categories on bar, line and slope, the
 *  numeric x axis on scatter. */
type AnnotationAxis = 'value' | 'cross';
/** `marker <position> [label] [color]` — a dashed line across the plot. */
interface ChartMarker {
    readonly kind: 'marker';
    readonly axis: AnnotationAxis;
    /** A number on a numeric axis; a category name on a category axis. */
    readonly at: number | string;
    readonly label: string;
    /** Resolved CSS color, or null for the theme's text color. */
    readonly color: string | null;
    readonly lineNumber: number;
}
/** `band <from>..<to> [label] [color]` — a shaded value range. */
interface ChartBand {
    readonly kind: 'band';
    /** `cross` only on scatter (`band x 2..4`). */
    readonly axis: AnnotationAxis;
    /** Lower end; the parser orders the two ends. */
    readonly from: number;
    /** Upper end. */
    readonly to: number;
    readonly label: string;
    /** Resolved CSS color, or null for the theme's muted text color. */
    readonly color: string | null;
    readonly lineNumber: number;
}
type ChartAnnotation = ChartMarker | ChartBand;
/** `note <datum> [text]` resolved to one datum on the chart. */
interface ChartNote {
    /** Series index (bar, line), or row index on slope; 0 on scatter. */
    readonly series: number;
    /** Category index (bar, line), period index (slope), point index (scatter). */
    readonly index: number;
    readonly text: string;
    readonly color: string | null;
    readonly lineNumber: number;
}

type VisualizationType = 'slope' | 'wordcloud' | 'arc' | 'timeline' | 'venn' | 'quadrant' | 'sequence' | 'tech-radar' | 'cycle' | 'pyramid' | 'ring';
interface D3DataItem {
    label: string;
    values: number[];
    color: string | null;
    lineNumber: number;
}
interface WordCloudWord {
    text: string;
    weight: number;
    lineNumber: number;
    /** Trailing colour name before the weight (`Docker blue 65`); wins over
     * `heat` and `color-by`. */
    color?: string;
}
/** `color-by word` (default): each word takes the next palette colour.
 * `color-by none`: every word in the palette's primary (§17.2). */
type WordCloudColorBy = 'word' | 'none';
type WordCloudRotate = 'none' | 'mixed' | 'angled';
interface WordCloudOptions {
    rotate: WordCloudRotate;
    max: number;
    minSize: number;
    maxSize: number;
    colorBy: WordCloudColorBy;
    /** `heat <Label> [low] [high]`: colour words along a ramp by weight, the
     * shared ramp line of boxes-and-lines, treemap and calendar. */
    heat?: {
        label: string;
        low?: string;
        high?: string;
    };
}
interface ArcLink {
    source: string;
    target: string;
    value: number;
    color: string | null;
    lineNumber: number;
}
type ArcOrder = 'appearance' | 'name' | 'group' | 'degree';
interface ArcNodeGroup {
    name: string;
    nodes: string[];
    color: string | null;
    lineNumber: number;
}
interface VennSet {
    name: string;
    alias: string | null;
    color: string | null;
    /** `size:` — the set's count, drawn as circle area under `proportional` (#1992). */
    size?: number | null;
    lineNumber: number;
}
interface VennOverlap {
    sets: string[];
    label: string | null;
    /** `size:` — the count shared by every listed set (#1992). */
    size?: number | null;
    lineNumber: number;
}
interface QuadrantLabel {
    text: string;
    color: string | null;
    lineNumber: number;
}
interface QuadrantPoint {
    label: string;
    x: number;
    y: number;
    lineNumber: number;
}
interface QuadrantLabels {
    topRight: QuadrantLabel | null;
    topLeft: QuadrantLabel | null;
    bottomLeft: QuadrantLabel | null;
    bottomRight: QuadrantLabel | null;
}
/** Fields every visualization shares. */
interface ParsedVizBase {
    title: string | null;
    titleLineNumber: number | null;
    /** When true, the renderer suppresses the chart title. */
    noTitle?: boolean;
    /**
     * §1.9 fill family — `'solid'` renders filled marks at full intent
     * saturation, `'outline'` drops the fill to the theme background (color on
     * the stroke). Honored by renderers with a fillable surface (e.g. venn set
     * circles); a no-op for line/point types. Absent ⇒ canonical muted tint.
     */
    fillMode?: 'solid' | 'outline';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    frame?: ChartFrame;
    diagnostics: DgmoError[];
    error: string | null;
}
interface ParsedSlope extends ParsedVizBase {
    type: 'slope';
    periods: string[];
    data: D3DataItem[];
    /** §1.11 emphasis: `highlight <Name>[, <Name>…]` names series (#1829). */
    emphasis?: EmphasisDirective;
    /** Range and scale from the `y-axis` line (decision #60). */
    axes?: AxisSpecs;
    /** `format`, `unit`, `locale` (#1831). */
    numberFormat?: NumberFormatSpec;
    /** `marker` and `band` (#2039). */
    annotations?: ChartAnnotation[];
    /** `note <series> @ <period> …` (#2039). */
    notes?: ChartNote[];
    /** `no-notes` (#2039). */
    noNotes?: boolean;
    /** `rank` (#1854): values are positions as written (1 = first), drawn as a
     *  bump chart — one row per position, S-curves, numbered dots. */
    rank?: boolean;
    noName?: boolean;
    noValue?: boolean;
    noPercent?: boolean;
}
interface ParsedArc extends ParsedVizBase {
    type: 'arc';
    orientation: 'horizontal' | 'vertical';
    links: ArcLink[];
    arcOrder: ArcOrder;
    arcNodeGroups: ArcNodeGroup[];
    noName?: boolean;
    noValue?: boolean;
    noPercent?: boolean;
    /** `format`, `unit`, `locale` for the chord totals and hover (§16.1.4, #3495). */
    numberFormat?: NumberFormatSpec;
    /** The bare `chord` flag (#3456; was `layout chord`, #26) re-renders the same
     *  edges as a circular chord; absent ⇒ the `arc` linear preset. */
    layout?: 'arc' | 'chord';
}
interface ParsedTimeline extends ParsedVizBase {
    type: 'timeline';
    orientation: 'horizontal' | 'vertical';
    timelineEvents: TimelineEvent[];
    timelineGroups: TimelineGroup[];
    timelineEras: TimelineEra[];
    timelineMarkers: TimelineMarker[];
    /** `now-marker <value>` (§2B, #2816), or null when absent. */
    timelineNowMarker: NowMarker | null;
    /** `Week` / `Month` / `Quarter` when the chart is placed by arrows with no dated start (#3278), else null. */
    timelineRelativeUnit: RelativeUnit | null;
    timelineTagGroups: TagGroup[];
    timelineSort: TimelineSort | null;
    timelineDefaultSwimlaneTG?: string;
    timelineScale: boolean;
    /** Authored `active-tag <group|none|metric>` directive (§15.6); resolved at render. */
    timelineActiveTag?: string;
    /** §1.9 fill family (`'solid'` | `'outline'`); absent ⇒ 25% tint. */
    fillMode?: 'solid' | 'outline';
    /** When true, the renderer suppresses the tag legend and the vertical band
     *  it would occupy (#48). */
    noLegend?: boolean;
}
interface ParsedWordcloud extends ParsedVizBase {
    type: 'wordcloud';
    words: WordCloudWord[];
    cloudOptions: WordCloudOptions;
}
interface ParsedVenn extends ParsedVizBase {
    type: 'venn';
    vennSets: VennSet[];
    vennOverlaps: VennOverlap[];
    /** `proportional` — circle and overlap areas follow `size:` (#1992). */
    proportional?: boolean;
    noName?: boolean;
    noValue?: boolean;
    noPercent?: boolean;
}
interface ParsedQuadrant extends ParsedVizBase {
    type: 'quadrant';
    quadrantLabels: QuadrantLabels;
    quadrantPoints: QuadrantPoint[];
    quadrantXAxis: [string, string] | null;
    quadrantXAxisLineNumber: number | null;
    quadrantYAxis: [string, string] | null;
    quadrantYAxisLineNumber: number | null;
    quadrantTitleLineNumber: number | null;
}
/**
 * `sequence` (rendered by its own parser) or an unsupported/empty parse result
 * (`type: null`). Carries only the base fields — callers branch on `error`.
 */
interface ParsedVizEmpty extends ParsedVizBase {
    type: 'sequence' | null;
}
/** What `parseVisualization` returns: discriminated on `type`. */
type ParsedVisualization = ParsedSlope | ParsedArc | ParsedTimeline | ParsedWordcloud | ParsedVenn | ParsedQuadrant | ParsedVizEmpty;

declare function parseVisualization(content: string, palette?: PaletteColors): ParsedVisualization;

type TimelineDurationUnit = 'd' | 'bd' | 'w' | 'm' | 'q' | 'y' | 'h' | 'min' | 's';
declare function addDurationToDate(startDate: string, amount: number, unit: TimelineDurationUnit): string;
declare function parseTimelineDate(s: string): number;

/**
 * Renders a slope chart into the given container using D3.
 */
declare function renderSlopeChart(container: HTMLDivElement, parsed: ParsedSlope, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;

declare function orderArcNodes(links: ArcLink[], order: ArcOrder, groups: ArcNodeGroup[]): string[];
/**
 * Renders an arc diagram into the given container using D3.
 */
declare function renderArcDiagram(container: HTMLDivElement, parsed: ParsedArc, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;

/**
 * Converts a DSL date string to a human-readable label.
 *   '1718'                 → '1718'
 *   '1718-05'              → 'May 1718'
 *   '1718-05-22'           → 'May 22, 1718'
 *   '2024-06-15 14:30'     → 'Jun 15, 2024 14:30'
 *   '2024-06-15 14:30:45'  → 'Jun 15, 2024 14:30:45'
 *   '-753'                 → '753 BCE'  (BCE years stored signed)
 *   '-0044-03'             → 'Mar 44 BCE'
 */
declare function formatDateLabel(dateStr: string): string;
declare function renderTimeline(container: HTMLDivElement, parsed: ParsedTimeline, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions, activeTagGroup?: string | null, swimlaneTagGroup?: string | null, onTagStateChange?: (activeTagGroup: string | null, swimlaneTagGroup: string | null) => void, viewMode?: boolean, exportMode?: boolean): void;

/**
 * Renders a word cloud into the given container.
 */
declare function renderWordCloud(container: HTMLDivElement, parsed: ParsedWordcloud, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;

declare function renderVenn(container: HTMLDivElement, parsed: ParsedVenn, palette: PaletteColors, _isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;

/**
 * Renders a quadrant chart using D3.
 * Displays 4 colored quadrant regions, axis labels, quadrant labels, and data points.
 */
declare function renderQuadrant(container: HTMLDivElement, parsed: ParsedQuadrant, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;

/**
 * Renders a D3 chart to an SVG string for export.
 * Creates a detached DOM element, renders into it, extracts the SVG, then cleans up.
 */
declare function renderForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette?: PaletteColors, viewState?: CompactViewState, options?: RenderForExportOptions): Promise<string>;

/**
 * Render DGMO source to an SVG string.
 *
 * Automatically detects the chart type, selects the appropriate renderer,
 * and returns a complete SVG document string.
 *
 * @param content - DGMO source text
 * @param options - Optional theme and palette settings
 * @returns Object with `svg` (SVG string, empty on error) and `diagnostics` (parse errors/warnings)
 *
 * @example
 * ```ts
 * import { render } from '@diagrammo/dgmo';
 *
 * const { svg, diagnostics } = await render(`pie Languages
 * TypeScript: 45
 * Python: 30
 * Rust: 25`);
 * ```
 */
declare function render(source: string, options?: {
    theme?: 'light' | 'dark' | 'transparent';
    /** The caller's default palette id — the file's own `palette` line beats it. */
    palette?: string;
    /**
     * A palette id that beats the file's own `palette` line: a deliberate
     * per-embed choice (a fence attribute, a CLI flag). Who wins, highest
     * first: this, the file's palette, `palette`, Slate (#1035).
     */
    paletteOverride?: string;
    /**
     * A per-export `highlight` (#2042): replaces the file's own `highlight`
     * line; `none` clears it. A fence attribute, a CLI flag, an MCP parameter.
     */
    highlight?: string;
    c4Level?: 'context' | 'containers' | 'components' | 'deployment';
    c4System?: string;
    c4Container?: string;
    tagGroup?: string;
    /** Legend state for export — controls which tag group is shown in exported SVG. */
    legendState?: {
        activeGroup?: string;
        hiddenAttributes?: string[];
    };
    /** View state for export — controls interactive state (collapse, swimlanes, etc.) */
    viewState?: CompactViewState;
    /** Sequence only: see `RenderForExportOptions.sequenceFit`. */
    sequenceFit?: RenderForExportOptions['sequenceFit'];
    /**
     * Basemap assets for `map` charts — the data itself, or a loader returning
     * it. `render()` reads nothing from the filesystem or the network on its
     * own, so this is the only way a map obtains a basemap, and its presence
     * here is what tells a caller whether a render can touch the environment.
     *
     * - Node / CLI / SSR: pass the `loadMapData` loader from
     *   `@diagrammo/dgmo/advanced`. It is called only when the content really
     *   is a map, so a non-map render never pays for it.
     * - Browser / Worker / Obsidian: pass your bundled `MapData`.
     *
     * Omit it and a map renders empty with an `E_MAP_DATA_NOT_SUPPLIED`
     * diagnostic. Every other chart type ignores this option.
     */
    mapData?: MapDataSource;
    /** Bake pure-CSS hover into the exported SVG (no JS). Default ON — embeds
     *  (Obsidian, doc-site wrappers) get hover feedback for free. The desktop
     *  app renders its live preview through direct renderer calls (not this
     *  entry), so it keeps its JS emphasis; pass `false` to opt out. */
    bakeHover?: boolean;
    /**
     * Whether a fold toggle in this SVG answers a click (#1741). Default ON.
     * Pass `false` for a host that shows the SVG without fold handling, such
     * as a docs site that did not opt in to folding: the SVG then has no
     * pointer cursor, hover cue or bar preview on a toggle, and no
     * `role="button"` / `aria-expanded` / `tabindex`. The collapse bar on a
     * folded thing, `data-line-number` and the `data-*-toggle` attributes stay.
     */
    interactiveFolds?: boolean;
    /**
     * Canvas to draw onto, in px. Defaults to the 1200x800 export sheet.
     *
     * Fitting that sheet to a narrow column inherits its ASPECT, which is how a
     * one-line goal meter ends up taller than the card holding it. A caller
     * that knows the shape it wants passes it here.
     */
    width?: number;
    height?: number;
    /**
     * Whiteboard images: turn an image ref — a relative path such as
     * `board.assets/9f3c.webp` — into an href (a data URI or a URL). When
     * supplied its answer is final, and `undefined` draws a plain box
     * labelled "image not uploaded". When omitted, every image is that box.
     * Never an error. Every other chart type ignores this option.
     */
    resolveImage?: (ref: string) => string | undefined;
    /**
     * Whiteboard sticky notes: `true` draws them and `false` hides them,
     * whatever the board's `no-notes` says. Omitted, the directive decides.
     * Every other chart type ignores this option.
     */
    showNotes?: boolean;
}): Promise<{
    svg: string;
    diagnostics: DgmoError[];
    /** Detected chart type (e.g. `map`, `clock`), or undefined when inference
     *  failed. Embed callers use it to pick the default embed background. */
    chartType: string | undefined;
}>;

/** Every overlay directive dgmo knows. */
type OverlayKind = 'mean' | 'median' | 'target' | 'trend' | 'moving-average' | 'extremes' | 'pareto';
/** One parsed overlay directive. */
interface ChartOverlay {
    readonly kind: OverlayKind;
    /** `target N`: the authored value. `moving-average N`: the window. */
    readonly value?: number;
    /** `target N below`: at or under N is good. */
    readonly below?: boolean;
    /** `target N [below] green`: the named colour a met target paints. */
    readonly color?: string;
    readonly lineNumber: number;
}

type AxisFormats = Partial<Record<AxisName, NumberFormatSpec>>;

type ChartType$1 = 'bar' | 'line' | 'pie' | 'polar-area' | 'radar';
interface ChartDataPoint {
    label: string;
    value: number;
    extraValues?: number[];
    color?: string;
    lineNumber: number;
    /** Clustered-stacked bar (#1879): the category this row is indented
     *  under. The row's own `label` is then its period (free text). */
    cluster?: string;
    /** Marimekko (`widths`, #1872): the column width, the row's first
     *  number. A share when `ParsedChart.widths` is `'share'`, else a size. */
    width?: number;
}
/** A clustered-stacked bar category line (#1879). */
interface ChartCluster {
    label: string;
    lineNumber: number;
}
interface ChartEra {
    start: string;
    end: string;
    label: string;
    color: string | null;
    lineNumber: number;
}
/** An uncertainty band between two series (#1981). */
interface SeriesBand {
    label: string;
    /** Series indices of the lower and upper bound. */
    low: number;
    high: number;
    lineNumber: number;
}
/** A two-colour fill between two series (#1997). */
interface FillBetween {
    /** Series indices. */
    a: number;
    b: number;
    /** Palette colour names: where A is above B, and where B is above A. */
    ahead: string;
    behind: string;
    lineNumber: number;
}

interface ParsedChart {
    type: ChartType$1;
    title?: string;
    titleLineNumber?: number;
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    frame?: ChartFrame;
    series?: string;
    seriesLineNumber?: number;
    xlabel?: string;
    xlabelLineNumber?: number;
    ylabel?: string;
    ylabelLineNumber?: number;
    /** Right (secondary) y-axis label — set by a `y-right-axis` line or a
     *  grouped-series axis header (§16.1 dual-axis line charts). */
    yrlabel?: string;
    yrlabelLineNumber?: number;
    seriesNames?: string[];
    seriesNameLineNumbers?: number[];
    seriesNameColors?: (string | undefined)[];
    /** Per-series axis assignment, parallel to seriesNames. Present only when the
     *  series block uses the grouped (dual-axis) form; absent ⇒ all left. */
    seriesAxes?: ('left' | 'right')[];
    /** Per-series mark (#1852), parallel to seriesNames: `mark: bar` draws a
     *  line chart's series as bars, `mark: step` as a step line. Present only
     *  on a line chart where some series is not a plain line; absent ⇒ every
     *  series in the chart's own mark. */
    seriesMarks?: ('bar' | 'line' | 'step')[];
    /** Line of the first series carrying `mark:`, for its diagnostics. */
    seriesMarkLineNumber?: number;
    /** Multi-series layout, set by a `stack`, `group` or `mirror` block header
     *  (consolidation #24). Absent ⇒ single-series bar. On `bar` it drives
     *  stacked vs clustered rendering in `charts-d3/bar.ts`, and `mirror`
     *  (#1878) draws exactly two series back to back, the first to the left;
     *  on `line`, `stack` draws stacked areas (#1846) and the others are
     *  ignored. */
    barLayout?: 'stack' | 'group' | 'mirror';
    /** `stack 100%` (#1846): each x position is drawn as shares of its total,
     *  on a 0–100% axis. Values stay raw in the source. `bar` and `line`. */
    stackPercent?: boolean;
    /** Marimekko (`widths`, #1872): each row's first number is its column's
     *  width — a share (`42%`, summing to 100) or an absolute size. Implies
     *  `stackPercent`. Set only once the chart passes its checks. */
    widths?: 'share' | 'size';
    /** Line of the `widths` flag, for diagnostics. */
    widthsLineNumber?: number;
    /** Clustered-stacked bar (#1879): categories in source order. Present
     *  when rows are indented under category lines; each data point then
     *  names its `cluster`, and its `label` is the period. */
    clusters?: ChartCluster[];
    /** The periods, in order of first appearance across all categories. A
     *  category missing one leaves that slot empty. */
    periods?: string[];
    /** `stack diverging` (#1980): the stack is centred on 0 — series before
     *  the neutral one grow left (down), series after it grow right (up). */
    diverging?: boolean;
    /** Index of the neutral series of a diverging stack, split half each side
     *  of 0. Absent ⇒ even count, no flag: the split falls between the two
     *  middle series. */
    neutralSeries?: number;
    /** Pie hole inner-radius ratio (0–0.9), set by a `hole` directive
     *  (bare ⇒ default). Absent ⇒ solid pie. (#23) */
    hole?: number;
    /** Draw the pie's rows as a 10×10 waffle grid instead of wedges (bare
     *  `waffle`, #1983). Each cell is one percent of the total. */
    waffle?: boolean;
    /** Suppress the pie center total (bare `no-center-total`). The total
     *  shows by default whenever a hole is present. (#23) */
    noCenterTotal?: boolean;
    /** Pie slice / bar category order (#1978): `sort` / `sort desc` = largest
     *  first, `sort asc` = smallest first. Absent ⇒ source order. */
    sort?: 'asc' | 'desc';
    /** Bar `sort <series name>` (#1978): the series whose values order the
     *  categories. Absent ⇒ the first series (group) or the total (stack). */
    sortSeries?: string;
    /** Line of the `sort` directive, for its diagnostics. */
    sortLineNumber?: number;
    /** Pie `other-below N%`: slices under N% of the total merge into one
     *  trailing "Other" slice. Stored as the percentage N. */
    otherBelow?: number;
    /** Bar (#1979): draw each bar as a thin stem with a dot at its value
     *  (bare `lollipop`). Not with `stack`. */
    lollipop?: boolean;
    /** Line of the `lollipop` flag, for its diagnostics. */
    lollipopLineNumber?: number;
    /** Statistics overlays (#1954): `mean`, `median`, `target N`, `trend`,
     *  `moving-average N`, `extremes`, `pareto`. Only the ones this chart
     *  draws survive parsing. */
    overlays?: ChartOverlay[];
    /** Render a line chart filled, i.e. as an area (bare `fill`). (#25) */
    fill?: boolean;
    orientation?: 'horizontal' | 'vertical';
    color?: string;
    label?: string;
    noName?: boolean;
    noValue?: boolean;
    /** `no-extremes` (#2213): a line chart marks each series' high and low by default. */
    noExtremes?: boolean;
    /** `values` (#2220): a line prints every point's value, not only its
     *  high, low and latest. */
    allValues?: boolean;
    noPercent?: boolean;
    /** §1.9 fill family: `'solid'` = full intent saturation, `'outline'` =
     *  theme-background fill with color on the stroke. Absent ⇒ 25% tint. */
    fillMode?: 'solid' | 'outline';
    /** Cross-chart-type: when true, the renderer suppresses the chart title. */
    noTitle?: boolean;
    /** Cross-chart-type: when true, the renderer suppresses the legend and the
     *  vertical band it would occupy (#48). */
    noLegend?: boolean;
    /** §1.9 `legend-inline`: render the title and the series legend on one line
     *  (title left, legend right) instead of stacking the legend below a centered
     *  title — reclaims a header row. Honoured by the top-center-legend data
     *  charts (bar/line/radar/scatter/function); a no-op elsewhere. Auto-falls
     *  back to the stacked header when the legend can't fit beside the title on a
     *  single row (decision #50). */
    legendInline?: boolean;
    /** Line only: opt out of the data-driven y-axis auto-fit and anchor the
     *  baseline at 0 (magnitude honesty / old ECharts-parity behavior). By
     *  default a line chart fits a padded data-min→max window (§16.1). */
    noAutoY?: boolean;
    /** Line and bar (#2208): on a time axis, keep joining the line across a
     *  gap longer than three median intervals instead of breaking it. */
    joinGaps?: boolean;
    /** Line of the `join-gaps` flag, for its diagnostics. */
    joinGapsLineNumber?: number;
    /** Line only (#1880): draw each series as steps. `after` (bare `step`)
     *  starts a value on its own x; `before` (`step-before`) reaches it there. */
    step?: 'after' | 'before';
    /** Line of the step flag, for its diagnostics. */
    stepLineNumber?: number;
    /** Line only (#1981): `band <label> <low> <high>` shades between two
     *  series, which are then not drawn as lines. Indices into the series. */
    seriesBands?: SeriesBand[];
    /** Line only (#1997): `fill-between A B [ahead] [behind]`, in source order. */
    fillBetween?: FillBetween[];
    /** Line of the bare `fill` flag, for its diagnostics. */
    fillLineNumber?: number;
    /** §1.11 emphasis: `highlight <Name>[, <Name>…]` on bar, line and pie
     *  (#1829). Last one wins. Resolved against the categories, series or
     *  slices at render time via `resolveEmphasis`. */
    emphasis?: EmphasisDirective;
    /** Range and scale from the axis lines (decision #60): `y` from `y-axis`,
     *  `y-right` from `y-right-axis` on a dual-axis line. */
    axes?: AxisSpecs;
    /** `format`, `unit`, `locale` (#1831): how every printed number reads. */
    numberFormat?: NumberFormatSpec;
    /** An axis's own format, from its indented block (#2116). The y block is
     *  folded into `numberFormat` after parsing; what is left is `y-right`. */
    axisFormats?: AxisFormats;
    data: ChartDataPoint[];
    eras?: ChartEra[];
    /** `marker` and `band` (#1832, #2039), bar and line only. */
    annotations?: ChartAnnotation[];
    /** `note <datum> …` (#2039), bar and line only. */
    notes?: ChartNote[];
    /** `projected [label]` under a row (#2672), line only: every series is
     *  solid up to that row and dotted after it. */
    projected?: ChartProjected;
    /** `no-notes`: draw no `note` (#2039). */
    noNotes?: boolean;
    /** Small multiples (#1853), bar and line: bare `facet` draws one panel
     *  per series, in declaration order, on one shared value axis. */
    facet?: boolean;
    /** Line of the `facet` flag, for its diagnostics. */
    facetLineNumber?: number;
    /** `facet-free-y`: each panel takes its own value range. */
    facetFreeY?: boolean;
    /** `no-context`: a faceted line draws no grey context lines. */
    noContext?: boolean;
    /** `facet N`: the facet grid's column count. Absent ⇒ as many as fit. */
    facetColumns?: number;
    diagnostics: DgmoError[];
    error: string | null;
}

/**
 * Parses the simple chart text format into a structured object.
 *
 * Format (colon-free):
 * ```
 * bar My Chart
 * series Revenue
 *
 * Jan 120
 * Feb 200
 * Mar 150
 * ```
 */
/** Where a line chart's projected stretch starts (#2672). */
interface ChartProjected {
    /** The data row the forecast starts at — the last solid point. */
    readonly index: number;
    /** The text at the cut; `Projected` when the line gives none. */
    readonly label: string;
    readonly lineNumber: number;
}
declare function parseChart(content: string, palette?: PaletteColors): ParsedChart;
/**
 * Parse a data row line: everything before the last numeric token(s) is the label,
 * numeric tokens at the end are the values. Values are space-separated.
 *
 * Examples:
 *   "Jan 120"             → { label: "Jan", values: [120] }
 *   "North America 250"   → { label: "North America", values: [250] }
 *   "Q1 10 20 30"         → { label: "Q1", values: [10, 20, 30] }
 *   "Revenue 1_000"       → { label: "Revenue", values: [1000] }
 *   '"Wi-Fi 6" 70 80'     → { label: "Wi-Fi 6", values: [70, 80], quotedLabel: true }
 *
 * A fully-quoted leading label is taken verbatim (quotes stripped) and is never
 * eligible for value peeling — the escape hatch for labels that end in a digit
 * (`"Wi-Fi 6"`, `"Layer 3"`), mirroring the treemap leaf rule.
 *
 * `trailingNumericCount` reports how many consecutive numeric tokens the row
 * actually ends with, which may exceed `values.length` when `expectedValues`
 * caps the walk. Callers use it to flag an over-long row instead of silently
 * absorbing the surplus numbers into the label.
 *
 * Returns null if the line has no numeric value at the end.
 */
declare function parseDataRowValues(line: string, options?: {
    multiValue?: boolean;
    expectedValues?: number;
}): {
    label: string;
    values: number[];
    /** Label prefix with every trailing numeric token removed (diagnostics use
     *  this so the message names "Armor", not the corrupted "Armor 50 60"). */
    bareLabel: string;
    trailingNumericCount: number;
    quotedLabel: boolean;
} | null;

interface LegendState {
    activeGroup: string | null;
    hiddenAttributes?: Set<string>;
    controlsExpanded?: boolean;
}
interface LegendCallbacks {
    onGroupToggle?: (groupName: string) => void;
    onVisibilityToggle?: (attribute: string) => void;
    onStateChange?: (newState: LegendState) => void;
    /** Called when an entry is hovered. Chart renderers can use this for cross-element highlighting. */
    onEntryHover?: (groupName: string, entryValue: string | null) => void;
    /** Called after each group <g> is rendered — lets chart renderers inject custom elements (swimlane icons, etc.) */
    onGroupRendered?: (groupName: string, groupEl: D3Sel, isActive: boolean) => void;
    /** Called when the controls group gear pill is clicked (expand/collapse) */
    onControlsExpand?: () => void;
    /** Called when a controls group toggle entry is clicked */
    onControlsToggle?: (toggleId: string, active: boolean) => void;
}
interface LegendPosition {
    placement: 'top-center';
    titleRelation: 'below-title' | 'inline-with-title';
}
type LegendMode = 'preview' | 'export';
type LegendControlExportBehavior = 'include' | 'strip' | 'static';
interface LegendControl {
    id: string;
    /** SVG markup for the control icon, or a string label */
    icon: string;
    label?: string;
    exportBehavior: LegendControlExportBehavior;
    onClick?: () => void;
    children?: LegendControlEntry[];
}
interface LegendControlEntry {
    id: string;
    label: string;
    isActive?: boolean;
    onClick?: () => void;
}
interface ControlsGroupToggle {
    id: string;
    /** Only 'toggle' is implemented in v1. 'select' and 'action' future-proof for Infra playback etc. */
    type: 'toggle' | 'select' | 'action';
    label: string;
    active: boolean;
    onToggle: (active: boolean) => void;
}
interface ControlsGroupConfig {
    toggles: ControlsGroupToggle[];
}
interface LegendGroupData {
    readonly name: string;
    /** What the group's pill shows and is laid out by while it is active, in
     *  place of `name`, which stays its identity (diagrammo#2629). */
    readonly label?: string;
    readonly entries: ReadonlyArray<{
        readonly value: string;
        readonly color: string;
        /** The swatch shows the series' mark (#1852): a bar chip or a line
         *  stroke, in a chart that mixes the two. Absent ⇒ a dot. */
        readonly mark?: 'bar' | 'line';
        /** What the entry shows and is laid out by, in place of `value`, which
         *  stays its identity (`data-series-name`). The app's legend name fields
         *  lay the legend out around what is being typed (diagrammo#2629). */
        readonly label?: string;
        /** The value's drawing treatments (#2964): the entry is drawn with them,
         *  a bold value's label bold, a struck one struck, a faded one faded. */
        readonly treatments?: ReadonlyArray<'bold' | 'faded' | 'struck' | 'dashed'>;
        /** Extra width (px) after the label, inside the active capsule: room the
         *  caller draws into (sequence: a hidden value's closed eye,
         *  diagrammo/diagrammo#2962). Preview only: a static key ignores it. */
        readonly addonWidth?: number;
    }>;
    /** Continuous (choropleth) groups carry a gradient ramp instead of discrete
     *  entries — its active capsule renders `min ▭gradient▭ max` rather than dots.
     *  Additive: the map, treemap and heatmap set it; every other caller omits it
     *  and renders unchanged. When set, `entries` is empty. */
    readonly gradient?: {
        readonly min: number;
        readonly max: number;
        /** Resolved hex of the LOW (t=0) endpoint. For a single-colour ramp this is
         *  the floored neutral (`mix(hue, base, RAMP_FLOOR)`); for an explicit
         *  two-colour ramp it is the user's low colour. */
        readonly low: string;
        /** Resolved hex of the HIGH (t=1) endpoint (the named hue). */
        readonly high: string;
        /** The ramp's own stops (offset 0–1 along min→max), for a ramp that is
         *  not a straight `low → high` fade: heatmap's four-hue ramp, or a
         *  diverging ramp whose neutral sits at its midpoint. Absent → the
         *  legend fades `low → high`. */
        readonly stops?: ReadonlyArray<{
            readonly offset: number;
            readonly color: string;
        }>;
        /** Words in place of the two end numbers — the calendar's `Less` and
         *  `More`. Absent → the compact numbers. */
        readonly minLabel?: string;
        readonly maxLabel?: string;
    };
}
/** Which edge a legend's rows sit on (#1838). */
type LegendAlign = 'left' | 'center' | 'right';
interface LegendConfig {
    groups: readonly LegendGroupData[];
    position: LegendPosition;
    /** Row alignment, default left (#1838). Ignored beside an inline title. */
    align?: LegendAlign;
    /** A static key's frame (#1838): none, a hairline box, or a faint pill. */
    keyStyle?: 'box' | 'pill';
    /**
     * One legend rule across charts (#2963): a click on a value pins it lit, as
     * if the hover stayed. Opt in per
     * chart, where something hears the pin. Preview only.
     */
    pin?: boolean;
    controls?: LegendControl[];
    controlsGroup?: ControlsGroupConfig;
    mode: LegendMode;
    /** Title width in pixels — used for inline-with-title computation */
    titleWidth?: number;
    /** Extra width (px) reserved after the pill inside an active capsule (e.g. for eye icon addon). Entries start after this offset. */
    capsulePillAddonWidth?: number;
    /**
     * Extra width (px) reserved AFTER the last entry, still inside the active
     * capsule. The counterpart of `capsulePillAddonWidth` at the other end of the
     * row, and reserved during packing rather than added afterwards — so it never
     * competes with an entry for the same pixels, and on a group that wraps it
     * cannot be the thing pushed past `LEGEND_MAX_ENTRY_ROWS` and dropped.
     *
     * Added 2026-08-26 for the app's live sketch canvas, where the legend is the
     * AUTHORING surface and `add a value` has to sit on the same rhythm as the
     * values rather than beside the capsule (diagrammo/diagrammo#514). Nothing
     * else sets it; omitted, the layout is byte-identical to before.
     *
     * Where it landed comes back as `LegendCapsuleLayout.trailingAddon`.
     */
    capsuleTrailingAddonWidth?: number;
    /**
     * Extra width (px) after a collapsed pill's name, by lower-case group name:
     * room the caller draws into (sequence: a closed eye and the hidden count,
     * diagrammo/diagrammo#3045). A group named here keeps its collapsed pill
     * beside an active capsule, as `showInactivePills` would, so what it carries
     * stays in view. Preview only — an export draws no collapsed pill. Omitted,
     * the layout is byte-identical to before.
     */
    pillAddonWidths?: Readonly<Record<string, number>>;
    /** When true, groups with no entries are still rendered as collapsed pills. Default: false (empty groups hidden). */
    showEmptyGroups?: boolean;
    /** When true, INACTIVE sibling groups still render as collapsed pills next to
     *  the active capsule (preview only — export still shows just the active
     *  group). Lets the user click a sibling to switch the active group. Default
     *  false (legacy: when one group is active the others are hidden). */
    showInactivePills?: boolean;
    /** Where the controlsGroup is hosted. Default (undefined / 'inline') renders
     *  the in-SVG gear exactly as before — every non-app consumer (Obsidian,
     *  site, remark-family, CLI) is unaffected. When 'app', the controlsGroup is
     *  dropped entirely (no gear, no reserved row): the app overlay strip owns the
     *  controls, pinned to the top edge of the preview. App preview only; never
     *  set on the export path. */
    controlsHost?: 'app' | 'inline';
}
interface LegendPalette {
    bg: string;
    surface: string;
    text: string;
    textMuted: string;
    primary?: string;
}
interface LegendPillLayout {
    groupName: string;
    /** The name as drawn when it was cut with … to fit the legend (#2421);
     *  absent ⇒ drawn in full. */
    displayName?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    isActive: boolean;
    /** `LegendConfig.pillAddonWidths`' room, at the pill's right end and
     *  included in `width`; absent ⇒ none. */
    addonWidth?: number;
}
interface LegendEntryLayout {
    value: string;
    color: string;
    /** The entry's mark swatch (#1852); absent ⇒ a dot. */
    mark?: 'bar' | 'line';
    x: number;
    y: number;
    dotCx: number;
    dotCy: number;
    textX: number;
    textY: number;
    /** The entry's `label`, when it shows one in place of its value. */
    label?: string;
    /** The value's drawing treatments (#2964), drawn on the entry. */
    treatments?: ReadonlyArray<'bold' | 'faded' | 'struck' | 'dashed'>;
    displayValue?: string;
    /** Full entry advance width (dot + gap + text + trail). Consumers draw a
     *  transparent hit-rect of this width so the whole pill is hoverable, not
     *  just the dot/text glyphs (legend-hover emphasis needs a filled target). */
    width?: number;
}
interface LegendCapsuleLayout {
    groupName: string;
    x: number;
    y: number;
    width: number;
    height: number;
    pill: LegendPillLayout;
    entries: LegendEntryLayout[];
    /** Overflow indicator when entries exceed max rows */
    moreCount?: number;
    /** X offset where addon content (e.g. eye icon) can be placed — after pill, before entries */
    addonX?: number;
    /** Where `capsuleTrailingAddonWidth` came to rest — after the last entry, on
     *  whatever row that entry ended on. Capsule-relative, like `entries`. */
    trailingAddon?: {
        x: number;
        y: number;
        width: number;
    };
    /** Continuous-ramp swatch (choropleth groups) drawn in place of entry dots:
     *  `minText` | gradient rect | `maxText`, all vertically centred. */
    gradient?: {
        rampX: number;
        rampY: number;
        rampW: number;
        rampH: number;
        /** Raw numeric ends (for the app's gradient-scrub: x → value). */
        min: number;
        max: number;
        minText: string;
        minX: number;
        maxText: string;
        maxX: number;
        textY: number;
        /** Resolved hex endpoints (low = t0, high = t1); the renderer samples the
         *  ramp between them via `valueRampStops`. */
        low: string;
        high: string;
        /** The group's own stops, when its ramp is not a two-endpoint fade. */
        stops?: ReadonlyArray<{
            readonly offset: number;
            readonly color: string;
        }>;
    };
}
interface LegendControlLayout {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    icon: string;
    label?: string;
    exportBehavior: LegendControlExportBehavior;
    children?: Array<{
        id: string;
        label: string;
        x: number;
        y: number;
        width: number;
        isActive?: boolean;
    }>;
}
interface ControlsGroupToggleLayout {
    id: string;
    label: string;
    active: boolean;
    dotCx: number;
    dotCy: number;
    textX: number;
    textY: number;
}
interface ControlsGroupLayout {
    x: number;
    y: number;
    width: number;
    height: number;
    expanded: boolean;
    /** The gear pill layout (collapsed or inside capsule) */
    pill: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    /** Toggle entries (only present when expanded) */
    toggles: ControlsGroupToggleLayout[];
}
interface LegendRowLayout {
    y: number;
    items: Array<LegendPillLayout | LegendCapsuleLayout | LegendControlLayout>;
}
interface LegendLayout {
    /** Total computed height including all rows */
    height: number;
    /** Total computed width */
    width: number;
    /** Rows of legend elements (pills wrap to new rows on overflow) */
    rows: LegendRowLayout[];
    /** Active capsule layout (if any group is active) */
    activeCapsule?: LegendCapsuleLayout;
    /** Control layouts (right-aligned) */
    controls: LegendControlLayout[];
    /** All pill layouts (collapsed groups) */
    pills: LegendPillLayout[];
    /** Controls group layout (gear pill / capsule) */
    controlsGroup?: ControlsGroupLayout;
}
interface LegendHandle {
    setState: (state: LegendState) => void;
    destroy: () => void;
    getHeight: () => number;
    getLayout: () => LegendLayout;
}
type D3Sel = Selection<any, unknown, any, unknown>;

/** One `[Name] color` group, or the unnamed group before the first header. */
interface BoxplotGroup {
    /** '' for the unnamed group. */
    readonly name: string;
    color?: string;
    readonly lineNumber: number;
    readonly values: number[];
    /** Source line of each value, for click-to-source. */
    readonly valueLines: number[];
}

/** One pre-counted row: `lo-hi count`. */
interface HistogramRange {
    readonly x0: number;
    readonly x1: number;
    readonly count: number;
    readonly lineNumber: number;
}
/** One `[Name color]` group, or the unnamed group before the first header. */
interface HistogramGroup {
    /** '' for the unnamed group. */
    readonly name: string;
    color?: string;
    readonly lineNumber: number;
    readonly values: number[];
    readonly ranges: HistogramRange[];
}
/** The bin directives as written. */
interface HistogramBinSpec {
    width?: number;
    count?: number;
    start?: number;
    widthLine?: number;
    countLine?: number;
    startLine?: number;
}

/** One path row: one category per period, and its count. */
interface AlluvialPath {
    steps: string[];
    value: number;
    lineNumber: number;
}
/** A sankey drawn in alluvial mode. */
interface SankeyAlluvial {
    /** The column labels, in order. */
    periods: string[];
    periodLineNumber: number;
    /** Every category, declaration order first, then first appearance. */
    categories: string[];
    paths: AlluvialPath[];
}

type ExtendedChartType = 'sankey' | 'function' | 'scatter' | 'heatmap' | 'funnel' | 'boxplot' | 'histogram';
interface ExtendedChartDataPoint {
    label: string;
    value: number;
    color?: string;
    lineNumber: number;
}
interface ParsedSankeyLink {
    source: string;
    target: string;
    value: number;
    color?: string;
    directed?: boolean;
    lineNumber: number;
}
interface ParsedFunction {
    name: string;
    expression: string;
    color?: string;
    lineNumber: number;
    /** Past FUNCTION_MAX_ABS_Y on the x range (#2437): an error, not drawn. */
    overflow?: boolean;
}
interface ParsedScatterPoint {
    name: string;
    /** Numeric x; for a time x (`xLabel` set) days since epoch, or fractions
     *  of a day for a bare time. The renderer reads `xLabel`, not this. */
    x: number;
    /** A time x as written (`2026-11-21 06:30`, `12:30`): the point sits on a time axis. */
    xLabel?: string;
    y: number;
    size?: number;
    color?: string;
    category?: string;
    lineNumber: number;
}
interface ParsedHeatmapRow {
    label: string;
    values: number[];
    lineNumber: number;
}

/** Fields shared by every extended data-chart. */
interface ParsedExtendedBase {
    title?: string;
    titleLineNumber?: number;
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    frame?: ChartFrame;
    series?: string;
    seriesLineNumber?: number;
    seriesNames?: string[];
    seriesNameLineNumbers?: number[];
    seriesNameColors?: (string | undefined)[];
    data: ExtendedChartDataPoint[];
    xlabel?: string;
    xlabelLineNumber?: number;
    ylabel?: string;
    ylabelLineNumber?: number;
    /** X-axis range — read by both function plots and scatter. */
    xRange?: {
        min: number;
        max: number;
    };
    /** Range and scale from the `x-axis` / `y-axis` lines (decision #60). */
    axes?: AxisSpecs;
    /** `format`, `unit`, `locale` (#1831) on the types that print values. */
    numberFormat?: NumberFormatSpec;
    /** An axis's own format, from its indented block (#2116). The value
     *  axis's block is folded into `numberFormat`; what is left is the x of
     *  scatter and function, which otherwise prints plain. */
    axisFormats?: AxisFormats;
    noName?: boolean;
    noValue?: boolean;
    noPercent?: boolean;
    /** `fill` directive — shade the area below each curve (function charts),
     *  parity with the `line` chart's bare `fill`. Opacity follows `fillMode`. */
    fill?: boolean;
    /** §1.9 fill family: `'solid'` = full intent saturation, `'outline'` =
     *  theme-background fill with color on the stroke. Absent ⇒ 25% tint. */
    fillMode?: 'solid' | 'outline';
    /** Cross-chart-type: when true, the renderer suppresses the chart title. */
    noTitle?: boolean;
    /** Cross-chart-type: when true, the renderer suppresses the legend and the
     *  vertical band it would occupy (#48). */
    noLegend?: boolean;
    /** §1.9 `legend-inline`: title + series legend on one line (see ParsedChart).
     *  Honoured by scatter/function among the extended charts (decision #50). */
    legendInline?: boolean;
    /** §1.11 emphasis family: `highlight <Name>…` / `dim <Name>…`. Chart-level,
     *  mutually exclusive, last-one-wins. Resolved against real element names at
     *  render time via `resolveEmphasis`. */
    emphasis?: EmphasisDirective;
    categoryColors?: Record<string, string>;
    categoryLineNumbers?: Record<string, number>;
    nodeColors?: Record<string, string>;
    diagnostics: DgmoError[];
    error: string | null;
}
interface ParsedSankey extends ParsedExtendedBase {
    type: 'sankey';
    links?: ParsedSankeyLink[];
    /** Alluvial mode (#1858): set when a `period` line names the columns. */
    alluvial?: SankeyAlluvial;
}
interface ParsedFunctionChart extends ParsedExtendedBase {
    type: 'function';
    functions?: ParsedFunction[];
}
interface ParsedScatter extends ParsedExtendedBase {
    type: 'scatter';
    /** `marker` and `band` on either axis (#2039). */
    annotations?: ChartAnnotation[];
    /** `note <point> …` (#2039). */
    notes?: ChartNote[];
    /** `no-notes` (#2039). */
    noNotes?: boolean;
    scatterPoints?: ParsedScatterPoint[];
    sizelabel?: string;
    /** Bare `connect` (#1982): join the points in row order, one path per
     *  `[Category]`, with an arrowhead on the last segment. */
    connect?: boolean;
    /** Statistics overlays (#1954): `trend`, one line per `[Category]`. */
    overlays?: ChartOverlay[];
}
interface ParsedHeatmap extends ParsedExtendedBase {
    type: 'heatmap';
    heatmapRows?: ParsedHeatmapRow[];
    columns?: string[];
    rows?: string[];
    /** `scale diverging [<mid>]` (#1837): two hues meeting at a neutral `mid`. */
    heatmapScale?: {
        kind: 'diverging';
        mid: number;
    };
}
interface ParsedFunnel extends ParsedExtendedBase {
    type: 'funnel';
}
interface ParsedBoxplot extends ParsedExtendedBase {
    type: 'boxplot';
    /** The groups in written order; the unnamed group (name '') comes first. */
    boxplotGroups?: BoxplotGroup[];
    /** `points`: every value as a dot beside its box. */
    points?: boolean;
    /** `mean`: a hollow diamond at each group's mean. */
    showMean?: boolean;
    /** `orientation-horizontal`: groups down the left, values across. */
    horizontal?: boolean;
}
interface ParsedHistogram extends ParsedExtendedBase {
    type: 'histogram';
    /** The groups in written order; the unnamed group (name '') comes first. */
    histogramGroups?: HistogramGroup[];
    /** `bin-width`, `bins`, `bin-start` as settled (#1847). */
    histogramBins?: HistogramBinSpec;
    /** `percent`: y is each group's share, not its count. */
    percent?: boolean;
    /** Statistics overlays (#1954): `mean`, `median`. */
    overlays?: ChartOverlay[];
}
/** What `parseExtendedChart` returns: discriminated on `type`. */
type ParsedExtendedChart = ParsedSankey | ParsedFunctionChart | ParsedScatter | ParsedHeatmap | ParsedFunnel | ParsedBoxplot | ParsedHistogram;
/**
 * Parses extended chart content into a structured object.
 *
 * Format (colon-free):
 * ```
 * scatter My Chart
 * xlabel Weight
 *
 * Alice 165, 60
 * Bob 180, 85
 * ```
 */
declare function parseExtendedChart(content: string, palette?: PaletteColors): ParsedExtendedChart;
/**
 * Extracts legend group data from standard chart types (multi-series line/bar).
 * Returns empty array if chart has no multi-series legend.
 */
declare function getSimpleChartLegendGroups(parsed: ParsedChart, colors: string[]): LegendGroupData[];
/**
 * Extracts legend group data from extended chart types.
 * Supports scatter (categories) and function (series).
 */
declare function getExtendedChartLegendGroups(parsed: ParsedExtendedChart, colors: string[]): LegendGroupData[];

/** How the axis draws its tick labels, so they can be measured (#1426). */
interface TickLabelFit {
    /** Font size the labels are drawn at. */
    fontSize: number;
    /** True when labels stack down a vertical axis rather than along a row. */
    vertical?: boolean;
}
/**
 * Generates adaptive tick marks along a time axis.
 * Picks the right granularity (years, months, weeks, days, hours, minutes)
 * based on the domain span.
 *
 * Optional boundary parameters add ticks at exact data start/end:
 * - boundaryStart/boundaryEnd: numeric date values
 * - boundaryStartLabel/boundaryEndLabel: formatted labels for those dates
 *
 * `converters` maps Dates to domain values and back. It defaults to the
 * approximate `month/12 + (day-1)/365` formula the timeline uses; gantt
 * passes its exact elapsed-time pair (#1414).
 */
declare function computeTimeTicks(domainMin: number, domainMax: number, scale: d3Scale.ScaleLinear<number, number>, boundaryStart?: number, boundaryEnd?: number, boundaryStartLabel?: string, boundaryEndLabel?: string, labelFit?: TickLabelFit, converters?: {
    toFractionalYear: (d: Date) => number;
    fromFractionalYear: (frac: number) => Date;
}): {
    pos: number;
    label: string;
}[];

/** The reader state a view sets: the render options a click would change. */
interface SequenceViewState {
    collapsedGroups: Set<number>;
    collapsedSections: Set<number>;
    collapsedBlocks: Set<number>;
    pickedBranches: Set<number>;
    openedBranches: Set<number>;
    /** `undefined`: the source's own `active-tag`; `null`: none. */
    activeTagGroup: string | null | undefined;
}
interface SequenceViewWarning {
    /** The view's own line for a block-level problem, else the action's. */
    line: number;
    message: string;
}
interface ResolvedSequenceView {
    /** The view's name as written, or as asked for when none matched. */
    name: string;
    found: boolean;
    state: SequenceViewState;
    warnings: SequenceViewWarning[];
}
/** The verbs a `view` block takes; each names a click a reader can make. */
declare const SEQUENCE_VIEW_VERBS: readonly ["collapse", "expand", "fold", "pick", "tag"];
/** The view called `name`; the first when two share one. */
declare function findSequenceView(parsed: ParsedSequenceDgmo, name: string): SequenceView | undefined;
/**
 * The reader state of the diagram as written: its `collapsed` marks and
 * nothing else. What a view starts from, and what Show all draws.
 */
declare function sequenceStateAsWritten(parsed: ParsedSequenceDgmo): SequenceViewState;
/**
 * Resolve the view called `name` against the diagram: the state it sets and
 * the warnings for every name that no longer exists. A view that does not
 * exist resolves to the diagram as written with `found: false`.
 */
declare function resolveSequenceView(parsed: ParsedSequenceDgmo, name: string): ResolvedSequenceView;
/** What a host holds right now; a part it leaves out is the view's own. */
type SequenceViewHeld = Partial<{
    collapsedGroups: ReadonlySet<number>;
    collapsedSections: ReadonlySet<number>;
    collapsedBlocks: ReadonlySet<number>;
    pickedBranches: ReadonlySet<number>;
    openedBranches: ReadonlySet<number>;
    activeTagGroup: string | null;
}>;
/**
 * Has the reader left the view? True when any part the host holds differs from
 * what the view sets. A part the host does not hold is the view's, so it
 * cannot differ.
 */
declare function sequenceViewChanged(resolved: ResolvedSequenceView, held: SequenceViewHeld): boolean;
/** What a view line offers at the caret: `from` is a column on the line. */
interface SequenceViewCompletion {
    from: number;
    options: {
        label: string;
        detail?: string;
    }[];
}
/** Is the line below `above` (the lines before it, nearest last) in a `view` block? */
declare function insideSequenceView(above: readonly string[]): boolean;
/**
 * The completions for a line inside a `view` block (#2966): the verbs at the
 * start, then the names the verb takes, each read from the diagram. `before`
 * is the line's text up to the caret. `null` outside a view line.
 */
declare function sequenceViewCompletion(parsed: ParsedSequenceDgmo, above: readonly string[], before: string): SequenceViewCompletion | null;

declare function isSequenceBlock(el: SequenceElement): el is SequenceBlock;
declare function isSequenceNote(el: SequenceElement): el is SequenceNote;

/**
 * Participant types that can be declared via "Name is a type" syntax.
 *
 * The 0.16.0 trim retained only the types whose shapes carry semantic
 * weight at a glance: stick figure (actor), cylinder (database),
 * dashed cylinder (cache), horizontal pipe (queue), plus the default
 * rectangle. Any other type word falls back to `default`.
 */
type ParticipantType = 'default' | 'database' | 'actor' | 'queue' | 'cache';
/**
 * Branded participant identifier — a normalized name string that has
 * been minted through `addParticipant` and registered in the parser's
 * `participantMap`. Distinct from a raw display label or any other
 * `string`, so the type system catches "passed label where id expected"
 * at compile time.
 */
type ParticipantId = Brand<string, 'ParticipantId'>;
/**
 * A declared or inferred participant in the sequence diagram.
 */
interface SequenceParticipant {
    /** Internal identifier (e.g. "AuthService") */
    readonly id: ParticipantId;
    /** Display label — first-seen casing/spacing of the name */
    readonly label: string;
    /** Participant shape type */
    readonly type: ParticipantType;
    /** Source line number (1-based) */
    readonly lineNumber: number;
    /** Explicit layout position override (0-based from left, negative from right) */
    readonly position?: number;
    /** Pipe-delimited tag metadata (e.g. `| role: Gateway`) */
    readonly metadata?: Readonly<Record<string, string>>;
}
/**
 * A message between two participants.
 *
 * `kind: 'message'` is the discriminator for the SequenceElement union.
 * Pre-1.0 type addition — Epic 105 Story 105.17.
 */
interface SequenceMessage {
    readonly kind: 'message';
    readonly from: ParticipantId;
    readonly to: ParticipantId;
    readonly label: string;
    readonly lineNumber: number;
    readonly async?: boolean;
    /** Pipe-delimited tag metadata (e.g. `| c: Caching`) */
    readonly metadata?: Readonly<Record<string, string>>;
}
/**
 * A conditional or loop block in the sequence diagram.
 */
interface ElseIfBranch {
    readonly label: string;
    readonly children: readonly SequenceElement[];
    readonly lineNumber: number;
    /** Folded by source: `else if <label> collapsed` (#2960). */
    readonly collapsed?: boolean;
}
interface SequenceBlock {
    readonly kind: 'block';
    readonly type: 'if' | 'loop' | 'parallel';
    readonly label: string;
    readonly children: readonly SequenceElement[];
    readonly elseChildren: readonly SequenceElement[];
    readonly elseIfBranches?: readonly ElseIfBranch[];
    readonly elseLineNumber?: number;
    /** Folded by source: `else collapsed` on the bare `else` line (#2960). */
    readonly elseCollapsed?: boolean;
    readonly lineNumber: number;
    /**
     * Folded by source — the bare trailing `collapsed` flag on the block's own
     * line (`if score below 0.8 collapsed`, #2959). Absent = no marker. A label
     * that really ends in the word capitalizes it or quotes the label.
     */
    readonly collapsed?: boolean;
}
/**
 * A labeled horizontal divider between message phases.
 */
interface SequenceSection {
    readonly kind: 'section';
    readonly label: string;
    readonly lineNumber: number;
    /**
     * Folded by source — the bare trailing `collapsed` flag after the divider
     * (`== Phase == collapsed`, #1741). Absent = no marker.
     */
    readonly collapsed?: boolean;
}
/**
 * An annotation attached to a message, rendered as a folded-corner box.
 */
interface SequenceNote {
    readonly kind: 'note';
    readonly text: string;
    readonly position: 'right' | 'left';
    readonly participantId: ParticipantId;
    readonly lineNumber: number;
    readonly endLineNumber: number;
    /**
     * Authored collapse marker (#1741, #2981) on a note's opening line: the
     * bare trailing `collapsed` flag; `collapsed: false` keeps one note open
     * under `collapse-notes` (the one colon form left, #3430). A one-line note
     * takes it only when the text left after peeling is not empty (see
     * {@link peelNoteHeadMarker}).
     */
    readonly collapsed?: boolean;
}
type SequenceElement = SequenceMessage | SequenceBlock | SequenceSection | SequenceNote;

/**
 * A named group of participants rendered as a labeled box.
 */
interface SequenceGroup {
    readonly name: string;
    /**
     * Every participant under this group, nested ones included, in source
     * order. Transitive so a frame — outer or inner — can size itself from one
     * list; `parent` is what distinguishes the two. Members of a nested group
     * are contiguous inside their parent's list because the source order that
     * built it is the order they were written in.
     */
    readonly participantIds: readonly ParticipantId[];
    readonly lineNumber: number;
    /** Name of the enclosing group, when this one is indented inside another. */
    readonly parent?: string;
    /** 0 for a top-level group, 1 for one nested inside it. Capped at MAX_GROUP_DEPTH - 1 (§1.8). */
    readonly depth: number;
    /** Pipe-delimited tag metadata (e.g. `[Backend | t: Product]`) */
    readonly metadata?: Readonly<Record<string, string>>;
    /** The trailing colour word, resolved (§1.8, #3470); a tag value wins. */
    readonly color?: string;
    /** Whether this group is collapsed by default */
    readonly collapsed?: boolean;
}
/**
 * Parsed result from a .dgmo sequence diagram.
 */
type SequenceViewVerb = (typeof SEQUENCE_VIEW_VERBS)[number];
/** One line of a `view` block: the verb and what follows it, as written. */
interface SequenceViewAction {
    readonly verb: SequenceViewVerb;
    readonly arg: string;
    readonly lineNumber: number;
}
/** A named bundle of reader actions (#2966); resolved by `resolveSequenceView`. */
interface SequenceView {
    readonly name: string;
    readonly lineNumber: number;
    readonly actions: readonly SequenceViewAction[];
}
interface ParsedSequenceDgmo {
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly participants: readonly SequenceParticipant[];
    readonly messages: readonly SequenceMessage[];
    readonly elements: readonly SequenceElement[];
    readonly groups: readonly SequenceGroup[];
    readonly sections: readonly SequenceSection[];
    readonly tagGroups: readonly TagGroup[];
    /** `view` blocks (#2966), in source order. */
    readonly views: readonly SequenceView[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** `highlight …` story-view directive (#2041); resolved by the renderer. */
    readonly emphasis?: EmphasisDirective;
    readonly error: string | null;
}
/**
 * Parse a .dgmo file with `chart: sequence` into a structured representation.
 */
declare function parseSequenceDgmo(content: string, palette?: PaletteColors): ParsedSequenceDgmo;

/**
 * Detect whether raw content looks like a sequence diagram.
 * Used by the chart type inference logic.
 */
declare function looksLikeSequence(content: string): boolean;

/**
 * Infer participant type from a name using the ordered rules table.
 * Returns 'default' if no rule matches.
 */
declare function inferParticipantType(name: string): ParticipantType;
/**
 * Number of rules in the table. Exported for test assertions.
 */
declare const RULE_COUNT: number;

interface DiagramNote {
    /** Author-typed node id/label the note attaches to. */
    readonly ref: string;
    /** Body text (inline + indented lines, joined with `\n`). */
    readonly body: string;
    /** Resolved hex accent (border + faded fill); default yellow if absent. */
    readonly color?: string;
    readonly lineNumber: number;
    readonly endLineNumber: number;
}

type GraphShape = 'terminal' | 'process' | 'decision' | 'io' | 'subroutine' | 'document' | 'state' | 'pseudostate';
type GraphDirection = 'TB' | 'LR';
interface GraphNode {
    readonly id: string;
    readonly label: string;
    readonly shape: GraphShape;
    readonly color?: string;
    readonly group?: string;
    readonly lineNumber: number;
    /**
     * §1.4 tag metadata keyed by `tagAttrKey(group.name)` (state only —
     * decision #48). Absent on flowchart nodes and on state nodes in
     * diagrams that declare no tag groups.
     */
    readonly metadata?: Readonly<Record<string, string>>;
}
interface GraphEdge {
    readonly source: string;
    readonly target: string;
    readonly label?: string;
    readonly color?: string;
    readonly lineNumber: number;
}
interface GraphGroup {
    readonly id: string;
    readonly label: string;
    readonly color?: string;
    readonly nodeIds: readonly string[];
    readonly lineNumber: number;
    readonly collapsed?: boolean;
    /**
     * §1.4 same-line tag metadata authored on the group line itself
     * (`[Backend] s: Red`), present only when the author wrote some. The
     * renderer resolves it through `resolveTagColor(..., isContainer: true)`
     * so the frame tints only on an explicit value — a container must never
     * pick up the group's `defaultValue`, or every untagged frame in the
     * diagram would wear the first entry's color.
     */
    readonly metadata?: Readonly<Record<string, string>>;
}

type GraphNote = DiagramNote;

interface ParsedGraph {
    readonly type: 'flowchart' | 'state';
    readonly title?: string;
    readonly titleLineNumber?: number;
    readonly direction: GraphDirection;
    readonly nodes: readonly GraphNode[];
    readonly edges: readonly GraphEdge[];
    readonly groups?: readonly GraphGroup[];
    readonly notes?: readonly GraphNote[];
    /**
     * Declared tag groups (state only — decision #48). Optional so the
     * flowchart parser, which has no tag channel, keeps its shape.
     */
    readonly tagGroups?: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** The `highlight` story-view directive (#2041), if authored. */
    readonly emphasis?: EmphasisDirective;
    readonly error: string | null;
}

type ChartType = string;
interface DiagramSymbols {
    kind: ChartType;
    entities: string[];
    /**
     * Map of alias-literal → canonical entity name, collected from
     * `Name as <alias>` declarations in the document. Editor surfaces
     * both forms in autocomplete; selecting an alias inserts the alias
     * literal (the alias is input convenience, not a display name).
     */
    aliases?: Record<string, string>;
}

declare function parseFlowchart(content: string, palette?: PaletteColors): ParsedGraph;
/**
 * Detect if content looks like a flowchart (without explicit `chart: flowchart` header).
 * Checks for shape delimiters combined with `->` arrows.
 * Avoids false-positives on sequence diagrams (which use bare names with `->`)
 */
declare function looksLikeFlowchart(content: string): boolean;

/**
 * Extract node IDs (entities) from flowchart document text.
 * Used by the dgmo completion API for ghost hints and popup completions.
 */
declare function extractSymbols$3(docText: string): DiagramSymbols;

declare function parseState(content: string, palette?: PaletteColors): ParsedGraph;
/**
 * Detect if content looks like a state diagram (without explicit `chart: state` header).
 * Only matches if `[*]` token is present — too ambiguous to infer from bare names alone.
 */
declare function looksLikeState(content: string): boolean;

/**
 * One rendered description line. `kind` controls horizontal placement and
 * whether the renderer draws a bullet glyph:
 *  - `plain`        — flush left at the description's left edge
 *  - `bullet-first` — "•" drawn at the left edge, body text at the bullet column
 *  - `bullet-cont`  — body continuation at the bullet column (no glyph)
 *
 * Splitting first-line bullet rendering into separate text elements lets
 * continuation lines align exactly under the first word past the bullet,
 * regardless of font-width estimation drift.
 */
interface WrappedDescLine {
    text: string;
    kind: 'plain' | 'bullet-first' | 'bullet-cont';
}

type NoteSide$1 = 'above' | 'below' | 'left' | 'right';
/** A note box positioned relative to its anchor node's center. */
interface NoteLayout {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Which side of the node the box sits on (drives the connector). */
    readonly side: NoteSide$1;
    /** Resolved hex accent (border + faded fill); default yellow if absent. */
    readonly color?: string;
    readonly lines: readonly WrappedDescLine[];
    readonly lineNumber: number;
    readonly endLineNumber: number;
    /**
     * When true the note is collapsed: the renderer draws a small badge at
     * the node corner instead of the floated box, and `x/y/width/height/side/
     * lines` are unused. Collapsed notes reserve no layout space.
     */
    readonly collapsed?: boolean;
}
interface LayoutNode {
    readonly id: string;
    readonly label: string;
    readonly shape: GraphShape;
    readonly color?: string;
    readonly group?: string;
    /** §1.4 tag metadata carried through from the parsed node (state only). */
    readonly metadata?: Readonly<Record<string, string>>;
    readonly lineNumber: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /**
     * A note floated beside this node. The shape keeps its natural dagre
     * position and dimensions (so its edges stay connected) — the note is
     * placed in adjacent space and the canvas bounds are expanded to fit
     * it. Absent on un-annotated nodes.
     */
    readonly note?: NoteLayout;
}
interface LayoutEdge {
    readonly source: string;
    readonly target: string;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    readonly label?: string;
    readonly lineNumber: number;
}
interface LayoutGroup {
    readonly id: string;
    readonly label: string;
    readonly color?: string;
    /** The group's own tag metadata, carried through so the renderer can tint
     *  the frame from the active tag group (#585). */
    readonly metadata?: Readonly<Record<string, string>>;
    readonly lineNumber: number;
    readonly collapsed?: boolean;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
interface LayoutOptions$1 {
    /** Map of group ID → number of child nodes (for collapsed groups) */
    collapsedChildCounts?: Map<string, number>;
    /** Original groups before collapse (includes collapsed ones) */
    originalGroups?: readonly GraphGroup[];
    /**
     * 1-based source line numbers of notes the user has collapsed. A
     * collapsed note renders as a corner badge and reserves no space.
     */
    collapsedNotes?: ReadonlySet<number>;
}
interface LayoutResult$1 {
    readonly nodes: readonly LayoutNode[];
    readonly edges: readonly LayoutEdge[];
    readonly groups: readonly LayoutGroup[];
    readonly width: number;
    readonly height: number;
}
declare function layoutGraph(graph: ParsedGraph, options?: LayoutOptions$1): LayoutResult$1;

declare function renderState(container: HTMLDivElement, graph: ParsedGraph, layout: LayoutResult$1, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}): void;
declare function renderStateForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

interface StateCollapseResult {
    parsed: ParsedGraph;
    collapsedChildCounts: Map<string, number>;
    originalGroups: readonly GraphGroup[];
}
/**
 * Pure transform: returns a new ParsedGraph with collapsed groups
 * removed from the diagram content.
 *
 * - Children of collapsed groups removed from nodes
 * - Edges redirected: endpoints in collapsed groups → group ID
 * - Internal edges (both in same collapsed group) dropped
 * - Duplicate edges (same source, target, label) deduplicated
 * - Collapsed groups removed from groups[] (layout handles as nodes)
 */
declare function collapseStateGroups(parsed: ParsedGraph, collapsedGroups: Set<string>): StateCollapseResult;

type NoteSide = 'above' | 'below' | 'left' | 'right';

/** A resolved, placed note ready for the note-box drawer. */
interface PlacedNote {
    /** Box left, LOCAL to the node center (add node.x). Unused if collapsed. */
    readonly x: number;
    /** Box top, LOCAL to the node center (add node.y). Unused if collapsed. */
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly side: NoteSide;
    /** Resolved hex accent (border + faded fill); default yellow if absent. */
    readonly color?: string;
    readonly lines: readonly WrappedDescLine[];
    readonly lineNumber: number;
    readonly endLineNumber: number;
    /** Collapsed → renderer draws a corner badge; box geometry is unused. */
    readonly collapsed?: boolean;
}

type ClassModifier = 'abstract' | 'interface' | 'enum';
type MemberVisibility = 'public' | 'private' | 'protected';
type RelationshipType = 'extends' | 'implements' | 'composes' | 'aggregates' | 'depends' | 'associates';
interface ClassMember {
    readonly name: string;
    readonly type?: string;
    readonly params?: string;
    readonly visibility: MemberVisibility;
    readonly isStatic: boolean;
    readonly isMethod: boolean;
    readonly lineNumber: number;
}
interface ClassNode {
    readonly id: string;
    readonly name: string;
    readonly modifier?: ClassModifier;
    readonly color?: string;
    readonly members: readonly ClassMember[];
    readonly lineNumber: number;
}
interface ClassRelationship {
    readonly source: string;
    readonly target: string;
    readonly type: RelationshipType;
    readonly label?: string;
    readonly lineNumber: number;
}

interface ParsedClassDiagram {
    readonly type: 'class';
    readonly title?: string;
    readonly titleLineNumber?: number;
    readonly classes: readonly ClassNode[];
    readonly relationships: readonly ClassRelationship[];
    readonly options: Readonly<Record<string, string>>;
    /** Generic node notes (`note <ClassName> …`); resolved in layout. */
    readonly notes?: readonly DiagramNote[];
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseClassDiagram(content: string, palette?: PaletteColors): ParsedClassDiagram;
/**
 * Detect if content looks like a class diagram without explicit `chart: class`.
 * Requires class-like patterns (capitalized names with modifiers or UML relationships).
 * Must not false-positive on flowcharts.
 */
declare function looksLikeClassDiagram(content: string): boolean;

/**
 * Extract class names (entities) from class diagram document text.
 * Used by the dgmo completion API for ghost hints and popup completions.
 */
declare function extractSymbols$2(docText: string): DiagramSymbols;

interface ClassLayoutNode extends ClassNode {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly headerHeight: number;
    readonly fieldsHeight: number;
    readonly methodsHeight: number;
    /** A note floated beside this class (never moves the box). */
    readonly note?: PlacedNote;
}
interface ClassLayoutOptions {
    /**
     * 1-based source line numbers of notes the user has collapsed. A
     * collapsed note renders as a corner badge and reserves no space.
     */
    collapsedNotes?: ReadonlySet<number>;
}
interface ClassLayoutEdge {
    readonly source: string;
    readonly target: string;
    readonly type: RelationshipType;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    readonly label?: string;
    readonly lineNumber: number;
}
interface ClassLayoutResult {
    readonly nodes: readonly ClassLayoutNode[];
    readonly edges: readonly ClassLayoutEdge[];
    readonly width: number;
    readonly height: number;
}
declare function layoutClassDiagram(parsed: ParsedClassDiagram, options?: ClassLayoutOptions): ClassLayoutResult;

declare function renderClassDiagram(container: HTMLDivElement, parsed: ParsedClassDiagram, layout: ClassLayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, legendActive?: boolean | null, exportMode?: boolean): void;
declare function renderClassDiagramForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

type ERConstraint = 'pk' | 'fk' | 'unique' | 'nullable';
type ERCardinality = '1' | '*' | '?';
interface ERColumn {
    readonly name: string;
    readonly type?: string;
    readonly constraints: readonly ERConstraint[];
    readonly lineNumber: number;
}
interface ERTable {
    readonly id: string;
    readonly name: string;
    readonly color?: string;
    readonly columns: readonly ERColumn[];
    readonly metadata: Readonly<Record<string, string>>;
    readonly lineNumber: number;
}
interface ERRelationship {
    readonly source: string;
    readonly target: string;
    readonly cardinality: {
        readonly from: ERCardinality;
        readonly to: ERCardinality;
    };
    readonly label?: string;
    readonly lineNumber: number;
}

interface ParsedERDiagram {
    readonly type: 'er';
    readonly title?: string;
    readonly titleLineNumber?: number;
    readonly options: Readonly<Record<string, string>>;
    readonly tables: readonly ERTable[];
    readonly relationships: readonly ERRelationship[];
    readonly tagGroups: readonly TagGroup[];
    /** Generic node notes (`note <Table> …`); resolved in layout. */
    readonly notes?: readonly DiagramNote[];
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseERDiagram(content: string, palette?: PaletteColors): ParsedERDiagram;
/**
 * Detect if content looks like an ER diagram without explicit `er` first line.
 * Looks for indented lines with pk or fk constraint keywords.
 */
declare function looksLikeERDiagram(content: string): boolean;

/**
 * Extract table names (entities) and ER keywords from document text.
 * Used by the dgmo completion API for ghost hints and popup completions.
 */
declare function extractSymbols$1(docText: string): DiagramSymbols;

interface ERLayoutNode extends ERTable {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly headerHeight: number;
    readonly columnsHeight: number;
    /** A note floated beside this table (never moves the box). */
    readonly note?: PlacedNote;
}
interface ERLayoutOptions {
    /** 1-based source lines of notes the user collapsed (corner badge). */
    collapsedNotes?: ReadonlySet<number>;
}
interface ERLayoutEdge {
    readonly source: string;
    readonly target: string;
    readonly cardinality: {
        readonly from: string;
        readonly to: string;
    };
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    readonly label?: string;
    readonly lineNumber: number;
}
interface ERLayoutResult {
    readonly nodes: readonly ERLayoutNode[];
    readonly edges: readonly ERLayoutEdge[];
    readonly width: number;
    readonly height: number;
}
declare function layoutERDiagram(parsed: ParsedERDiagram, options?: ERLayoutOptions): ERLayoutResult;

declare function renderERDiagram(container: HTMLDivElement, parsed: ParsedERDiagram, layout: ERLayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, activeTagGroup?: string | null, 
/** When false, semantic role colors are suppressed and entities use a neutral color. */
semanticColorsActive?: boolean, exportMode?: boolean): void;
declare function renderERDiagramForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

/** Lift the matched group, or dim everything else. Default `lift` (ADR-5). */
type HoverEmphasis = 'lift' | 'dim';
/**
 * How far a mark the hover does not name recedes.
 *
 * 🔴 Exported (as `HOVER_DIM_OPACITY` from `advanced`) so the app's live sketch
 * canvas can pair its own legend with its own marks at the same strength every
 * rendered chart uses (diagrammo/diagrammo#599). That canvas draws the board
 * itself rather than taking a render plus this file's injected CSS, so without
 * the constant it would restate the number — and a legend that dims to a
 * different depth while you are editing than after you export is the same class
 * of drift the colour resolver is exported to prevent.
 */
declare const DEFAULT_DIM_OPACITY = 0.4;
/**
 * Bake pure-CSS hover into a rendered SVG string. No-op (returns the input
 * unchanged) when the gate is off, the chart has no registry row, or there is
 * nothing to emit. Otherwise splices a single `<style>` immediately after the
 * opening `<svg …>` tag — the rest of the markup is byte-for-byte untouched, so
 * a render snapshot diff is purely the added style block.
 */
/**
 * The hover CSS a rendered chart would get baked in, without the SVG around
 * it — for a host that draws into a live DOM node (the app's preview) and so
 * never goes through `render()`'s `injectHoverStyles`. Empty when the chart
 * type has no hover spec or nothing to pair.
 */
declare function hoverCssFor(svg: string, chartType: string | null | undefined, emphasis?: HoverEmphasis): string;
/**
 * `css` with every legend-entry hover rule also firing for the entry a click
 * pinned (#2963: `data-legend-pinned`, set by the legend), for a host that
 * draws live and can hear the click. A pin yields to a hover: while any entry
 * is hovered, only the hovered one's rule applies, so the two never dim the
 * whole chart between them. Rules keyed off a mark are left as they are.
 */
declare function legendPinCss(css: string): string;

/**
 * The attribute {@link toggleCueCss} scopes its rules to. A host that inserts
 * that CSS itself puts `data-dgmo-cue="light"|"dark"` on the element that
 * holds the diagram; {@link injectToggleCue} sets it on the SVG root.
 */
declare const TOGGLE_CUE_ATTR = "data-dgmo-cue";
/**
 * The fold cue every static host gets baked in (#1741, decided 2026-11-07):
 * a pointer cursor on every toggle; on hover the toggle's card (its first
 * `rect`/`path` child) brightens a step and an expanded thing's bar preview
 * fades in at its bottom edge; a focus ring for hosts that add `tabindex`.
 * Nothing is drawn at rest. Light themes darken a step (the app's own
 * `brightness(0.95)`), dark themes lighten one, so the step reads on both. A
 * transparent hit rect as the first child takes a faint tint instead, since a
 * filter on a transparent fill shows nothing.
 */
declare function toggleCueCss(theme?: string): string;

interface InlineSpan {
    text: string;
    bold?: boolean;
    italic?: boolean;
    code?: boolean;
    href?: string;
}
declare function parseInlineMarkdown(text: string): InlineSpan[];
declare function truncateBareUrl(url: string): string;

/**
 * Reduce a name to its canonical key for equality comparison.
 *
 * Idempotent: `normalizeName(normalizeName(x)) === normalizeName(x)`.
 *
 * The returned key is for equality only — never display it. Callers
 * that need to render a name should use the `displayLabel` field of
 * the `NameEntry` returned by `getOrCreateName`.
 */
declare function normalizeName(input: string): string;
/**
 * Reduce a name to its display form: NFC normalize and trim only.
 *
 * Casing AND internal whitespace are preserved verbatim — the spec
 * says "first-seen casing/spacing wins for display" (ADR-002), so a
 * double space typed by the user survives into the rendered label.
 * Renderers may collapse it for layout, but the source-of-truth is
 * what the user typed.
 *
 * Two inputs that share the same `normalizeName(...)` key but have
 * different `displayName(...)` values are a "merge" — surfaced via
 * the `NAME_MERGED` diagnostic.
 */
declare function displayName(input: string): string;
/**
 * One entity, identified by its normalized key.
 *
 * Parsers either use this shape directly in their entity Map or
 * compose it into a richer per-chart node type. Equality MUST use
 * only `normalizedKey`; rendering MUST use only `displayLabel`.
 */
interface NameEntry {
    /** Output of `normalizeName(input)` — the lookup key. */
    normalizedKey: string;
    /** First-seen casing/spacing — what gets rendered. */
    displayLabel: string;
    /** 1-based source line where the name was first declared. */
    declaredLine: number;
}
/**
 * Result of an entity insertion attempt.
 *
 * `created` is true on first sighting. `merged` is present iff the
 * input collided with an existing entry AND the displayed forms
 * differ — that is the case worth reporting via `NAME_MERGED`.
 * Identical re-declarations produce neither `created` nor `merged`.
 */
interface GetOrCreateNameResult {
    entry: NameEntry;
    created: boolean;
    merged?: {
        existingLine: number;
        existingDisplay: string;
        incomingDisplay: string;
    };
}
/**
 * Insert-or-fetch helper for `Map<normalizedKey, NameEntry>` stores.
 *
 * Parsers that need a richer node type (e.g. flowchart's `Node`
 * carries shape + edges) should wrap this helper: call it for the
 * normalization + merge-detection bookkeeping, then store the result
 * in their own `Map<normalizedKey, RichNode>`.
 *
 * When an `aliasStore` is provided, alias resolution runs FIRST: an
 * exact-match (case-sensitive) hit returns the bound canonical entry
 * untouched (the alias literal does NOT contribute to display or
 * merge bookkeeping). Misses fall through to UNH normalization.
 */
declare function getOrCreateName(input: string, store: Map<string, NameEntry>, lineNumber: number, aliasStore?: AliasMap): GetOrCreateNameResult;
/** alias literal → bound canonical entry. Exact-match, case-sensitive. */
type AliasMap = Map<string, NameEntry>;

interface OrgLayoutNode {
    readonly id: string;
    readonly label: string;
    readonly metadata: Readonly<Record<string, string>>;
    /** Original (unfiltered) metadata — used for tag-based hover dimming even when the group is hidden */
    readonly tagMetadata: Readonly<Record<string, string>>;
    readonly isContainer: boolean;
    readonly lineNumber: number;
    readonly color?: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Count of hidden descendants when this node is collapsed */
    readonly hiddenCount?: number;
    /** True if node has children (expanded or collapsed) — drives toggle UI */
    readonly hasChildren?: boolean;
}
interface OrgLayoutEdge {
    readonly sourceId: string;
    readonly targetId: string;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
}
interface OrgContainerBounds {
    readonly nodeId: string;
    readonly label: string;
    readonly lineNumber: number;
    readonly color?: string;
    readonly metadata: Readonly<Record<string, string>>;
    /** Original (unfiltered) metadata — used for tag-based hover dimming even when the group is hidden */
    readonly tagMetadata: Readonly<Record<string, string>>;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly labelHeight: number;
    /** Count of hidden descendants when this container is collapsed */
    readonly hiddenCount?: number;
    /** True if container has children (expanded or collapsed) — drives toggle UI */
    readonly hasChildren?: boolean;
}
interface OrgLegendEntry {
    readonly value: string;
    readonly color: string;
    readonly treatments?: readonly TagTreatment[];
}
interface OrgLegendGroup {
    readonly name: string;
    readonly alias?: string;
    readonly entries: readonly OrgLegendEntry[];
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly minifiedWidth: number;
    readonly minifiedHeight: number;
}
interface OrgLayoutResult {
    readonly nodes: readonly OrgLayoutNode[];
    readonly edges: readonly OrgLayoutEdge[];
    readonly containers: readonly OrgContainerBounds[];
    readonly legend: readonly OrgLegendGroup[];
    readonly width: number;
    readonly height: number;
    /**
     * How far every node, container and edge point was pushed DOWN to leave room
     * for a legend row drawn inside the diagram — 0 when no group is visible.
     * A renderer that draws the legend somewhere else (the app pins it above the
     * scaled diagram at native size) takes this back, so it must read the shift
     * that was actually applied rather than assume one (#325).
     */
    readonly legendShift: number;
}
declare function layoutOrg(parsed: ParsedOrg, hiddenCounts?: Map<string, number>, activeTagGroup?: string | null, hiddenAttributes?: Set<string>, expandAllLegend?: boolean): OrgLayoutResult;

interface CollapsedOrgResult {
    /** ParsedOrg with collapsed subtrees pruned (deep-cloned, never mutates original) */
    parsed: ParsedOrg;
    /** nodeId → count of hidden descendants */
    hiddenCounts: Map<string, number>;
}
interface AncestorInfo {
    id: string;
    label: string;
    lineNumber: number;
    color?: string;
    metadata: Record<string, string>;
    isContainer: boolean;
}
interface FocusOrgResult {
    /** ParsedOrg with only the focused subtree as the single root */
    parsed: ParsedOrg;
    /** Ancestor path from original root → parent of focused node (top-down order) */
    ancestorPath: AncestorInfo[];
}
declare function collapseOrgTree(original: ParsedOrg, collapsedIds: Set<string>): CollapsedOrgResult;
/**
 * Extract a subtree rooted at `focusNodeId`, returning the focused tree
 * and the ancestor breadcrumb path. Returns null if the node is not found.
 */
declare function focusOrgTree(original: ParsedOrg, focusNodeId: string): FocusOrgResult | null;

declare function renderOrg(container: HTMLDivElement, parsed: ParsedOrg, layout: OrgLayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, activeTagGroup?: string | null, hiddenAttributes?: Set<string>, ancestorPath?: AncestorInfo[], exportMode?: boolean): void;
declare function renderOrgForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

/** @deprecated Use `TagEntry` from `utils/tag-groups` */
type KanbanTagEntry = TagEntry;
/** @deprecated Use `TagGroup` from `utils/tag-groups` */
type KanbanTagGroup = TagGroup;
interface KanbanCard {
    readonly id: string;
    readonly title: string;
    readonly tags: Readonly<Record<string, string>>;
    readonly details: readonly string[];
    readonly lineNumber: number;
    readonly endLineNumber: number;
    readonly color?: string;
}
interface KanbanColumn {
    readonly id: string;
    readonly name: string;
    readonly wipLimit?: number;
    readonly color?: string;
    readonly collapsed?: boolean;
    readonly metadata?: Readonly<Record<string, string>>;
    readonly cards: readonly KanbanCard[];
    readonly lineNumber: number;
}
interface ParsedKanban {
    readonly type: 'kanban';
    readonly title?: string;
    readonly titleLineNumber?: number;
    readonly columns: readonly KanbanColumn[];
    readonly tagGroups: readonly KanbanTagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseKanban(content: string, palette?: PaletteColors): ParsedKanban;

/**
 * Compute new file content after moving a card to a different position.
 *
 * @param content     - original file content string
 * @param parsed      - parsed kanban board
 * @param cardId      - id of the card to move
 * @param targetColumnId - id of the destination column
 * @param targetIndex - position within target column (0 = first card)
 * @returns new content string, or null if move is invalid
 */
declare function computeCardMove(content: string, parsed: ParsedKanban, cardId: string, targetColumnId: string, targetIndex: number): string | null;
/**
 * Move a card to the Archive section at the end of the file.
 * Creates `== Archive ==` if it doesn't exist.
 *
 * @returns new content string, or null if the card is not found
 */
declare function computeCardArchive(content: string, parsed: ParsedKanban, cardId: string): string | null;
/** Check if a column name is the archive column (case-insensitive). */
declare function isArchiveColumn(name: string): boolean;

interface KanbanInteractiveOptions {
    onNavigateToLine?: (line: number) => void;
    exportDims?: {
        width: number;
        height: number;
    };
    activeTagGroup?: string | null;
    currentSwimlaneGroup?: string | null;
    onSwimlaneChange?: (group: string | null) => void;
    collapsedLanes?: Set<string>;
    collapsedColumns?: Set<string>;
    exportMode?: boolean;
}
declare function renderKanban(container: HTMLElement, parsed: ParsedKanban, palette: PaletteColors, isDark: boolean, options?: KanbanInteractiveOptions): void;
declare function renderKanbanForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

/** @deprecated Use `TagEntry` from `utils/tag-groups` */
type C4TagEntry = TagEntry;
/** @deprecated Use `TagGroup` from `utils/tag-groups` */
type C4TagGroup = TagGroup;
type C4ElementType = 'person' | 'system' | 'container' | 'component';
type C4Shape = 'default' | 'database' | 'cache' | 'queue' | 'cloud' | 'external';
type C4ArrowType = 'sync' | 'async';
interface C4Relationship {
    readonly target: string;
    readonly label?: string;
    readonly technology?: string;
    readonly arrowType: C4ArrowType;
    readonly lineNumber: number;
}
interface C4Group {
    readonly name: string;
    readonly children: readonly C4Element[];
    /**
     * Authored collapse marker (§1.8, decision #48): bare trailing
     * `collapsed` flag on the `[Group]` line.
     * Parsed and exposed for consumers; the c4 layout does not yet fold
     * group boundaries.
     */
    readonly collapsed?: boolean;
    /**
     * §1.4 same-line tag metadata authored on the boundary line itself
     * (`[Backend] s: Red`), present only when the author wrote some. Resolved
     * by the renderer through `resolveTagColor(..., isContainer: true)`, so a
     * boundary tints only on an explicit value and never inherits the tag
     * group's `defaultValue`.
     */
    readonly metadata?: Readonly<Record<string, string>>;
    /** The colour word after `]`, resolved (§1.8, #3470); a tag value wins. */
    readonly color?: string;
    readonly lineNumber: number;
}
interface C4Element {
    readonly name: string;
    readonly type: C4ElementType;
    readonly shape: C4Shape;
    readonly metadata: Readonly<Record<string, string>>;
    readonly description?: readonly string[];
    readonly children: readonly C4Element[];
    readonly groups: readonly C4Group[];
    readonly relationships: readonly C4Relationship[];
    readonly importPath?: string;
    readonly lineNumber: number;
    readonly sectionHeader?: 'containers' | 'components';
    readonly sectionHeaderLineNumber?: number;
}
interface C4DeploymentNode {
    readonly name: string;
    readonly metadata: Readonly<Record<string, string>>;
    readonly shape: C4Shape;
    readonly children: readonly C4DeploymentNode[];
    readonly containerRefs: readonly string[];
    readonly lineNumber: number;
}
/** The four C4 zoom levels a view can show. */
type C4Level = 'context' | 'containers' | 'components' | 'deployment';
/**
 * The level a static render draws, from the `level` option (#2328). Names are
 * resolved against the parsed elements, so `system` / `container` carry the
 * declared spelling. An unresolvable `level` falls back to context and leaves
 * a warning in `diagnostics`.
 */
interface C4LevelView {
    readonly level: C4Level;
    readonly system?: string;
    readonly container?: string;
}
interface ParsedC4 {
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly options: Readonly<Record<string, string>>;
    /**
     * Resolved layout direction (§8.7). `direction-lr` / `direction-tb` are a
     * mutually-exclusive boolean pair (§1.9, last one wins). Defaults to 'TB',
     * which is the orientation C4 views have always rendered.
     */
    readonly direction: 'LR' | 'TB';
    /** Resolved `level` option; `{ level: 'context' }` when absent (#2328). */
    readonly level: C4LevelView;
    readonly tagGroups: readonly TagGroup[];
    readonly elements: readonly C4Element[];
    readonly relationships: readonly C4Relationship[];
    readonly deployment: readonly C4DeploymentNode[];
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseC4(content: string, palette?: PaletteColors): ParsedC4;

interface C4LayoutNode {
    readonly id: string;
    readonly name: string;
    readonly type: 'person' | 'system' | 'container' | 'component';
    readonly description?: string;
    readonly metadata: Readonly<Record<string, string>>;
    readonly lineNumber: number;
    readonly color?: string;
    readonly shape?: C4Shape;
    readonly technology?: string;
    readonly drillable?: boolean;
    readonly importPath?: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
interface C4LayoutEdge {
    readonly source: string;
    readonly target: string;
    readonly arrowType: C4ArrowType;
    readonly label?: string;
    readonly technology?: string;
    readonly lineNumber: number;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
}
interface C4LegendEntry {
    readonly value: string;
    readonly color: string;
    /** The value's drawing treatments (#2965), drawn on the legend entry. */
    readonly treatments?: readonly TagTreatment[];
}
interface C4LegendGroup {
    readonly name: string;
    readonly entries: readonly C4LegendEntry[];
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
interface C4LayoutBoundary {
    readonly label: string;
    readonly typeLabel: string;
    readonly lineNumber: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** A `[Group]` boundary's own tag metadata, so the renderer can tint the
     *  frame (#585). Absent on element and deployment boundaries. */
    readonly metadata?: Readonly<Record<string, string>>;
    /** A `[Group]` boundary's colour word, resolved (§1.8, #3470). */
    readonly color?: string;
}
interface C4LayoutResult {
    readonly nodes: readonly C4LayoutNode[];
    readonly edges: readonly C4LayoutEdge[];
    readonly legend: readonly C4LegendGroup[];
    readonly boundary?: C4LayoutBoundary;
    readonly groupBoundaries: readonly C4LayoutBoundary[];
    readonly width: number;
    readonly height: number;
}
interface ContextRelationship {
    sourceName: string;
    targetName: string;
    label?: string;
    technology?: string;
    arrowType: C4ArrowType;
    lineNumber: number;
}
/**
 * Roll up container/component-level relationships to system-to-system edges.
 * - Skips internal relationships (same top-level ancestor).
 * - Deduplicates: same source→target pair keeps only one (first seen).
 * - Explicit system-level relationships override rolled-up ones.
 */
declare function rollUpContextRelationships(parsed: ParsedC4): ContextRelationship[];
declare function layoutC4Context(parsed: ParsedC4, activeTagGroup?: string | null): C4LayoutResult;
/**
 * Layout containers within a specific system, plus external elements
 * that have relationships with those containers.
 */
declare function layoutC4Containers(parsed: ParsedC4, systemName: string, activeTagGroup?: string | null): C4LayoutResult;
/**
 * Layout components within a specific container, plus external elements
 * that have relationships with those components.
 */
declare function layoutC4Components(parsed: ParsedC4, systemName: string, containerName: string, activeTagGroup?: string | null): C4LayoutResult;
/**
 * Layout a C4 deployment diagram.
 *
 * Infrastructure nodes become boundary boxes (nested).
 * Container refs inside them become cards.
 * Edges are drawn between referenced containers that have relationships.
 */
declare function layoutC4Deployment(parsed: ParsedC4, activeTagGroup?: string | null): C4LayoutResult;

declare function renderC4Context(container: HTMLDivElement, parsed: ParsedC4, layout: C4LayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, activeTagGroup?: string | null, exportMode?: boolean): void;
declare function renderC4ContextForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;
/**
 * Render a C4 container-level diagram showing containers inside a system boundary
 * with external elements outside.
 */
declare function renderC4Containers(container: HTMLDivElement, parsed: ParsedC4, layout: C4LayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, activeTagGroup?: string | null, exportMode?: boolean): void;
declare function renderC4ContainersForExport(content: string, systemName: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;
declare function renderC4ComponentsForExport(content: string, systemName: string, containerName: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;
/**
 * Render a C4 deployment diagram interactively.
 * Reuses the container renderer — infrastructure boundaries are rendered
 * as group boundaries and container refs as cards (same visual pattern).
 */
declare function renderC4Deployment(container: HTMLDivElement, parsed: ParsedC4, layout: C4LayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, activeTagGroup?: string | null, exportMode?: boolean): void;
/**
 * Export convenience function for deployment diagrams.
 */
declare function renderC4DeploymentForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

interface BLNode {
    readonly label: string;
    readonly lineNumber: number;
    readonly metadata: Readonly<Record<string, string>>;
    readonly description?: readonly string[];
    /** Numeric measure lifted from `heat: X` metadata (mirror of map's
     *  `region.value`). Drives the heat ramp / choropleth tinting. */
    readonly value?: number;
}
interface BLEdge {
    readonly source: string;
    readonly target: string;
    readonly label?: string;
    readonly bidirectional: boolean;
    readonly lineNumber: number;
    readonly metadata: Readonly<Record<string, string>>;
}
interface BLGroup {
    readonly label: string;
    readonly children: readonly string[];
    readonly lineNumber: number;
    readonly metadata: Readonly<Record<string, string>>;
    /** The trailing colour word, resolved (§1.8, #3470); a tag value wins. */
    readonly color?: string;
    /** Source `collapsed` fold marker on the `[Group]` header line (#1741). */
    readonly collapsed?: boolean;
    readonly parentGroup?: string;
    /** `direction-tb` / `direction-lr` inside the group (#2001): its members
     *  are laid out on this axis, as a sub-layout placed inside the outer one.
     *  Absent when the group has no such line. */
    readonly direction?: 'LR' | 'TB';
}
interface ParsedBoxesAndLines {
    readonly type: 'boxes-and-lines';
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly nodes: readonly BLNode[];
    readonly edges: readonly BLEdge[];
    readonly groups: readonly BLGroup[];
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    /** Generic node notes (`note <Box> …`); resolved in layout. */
    readonly notes?: readonly DiagramNote[];
    readonly initialHiddenTagValues: ReadonlyMap<string, ReadonlySet<string>>;
    readonly direction: 'LR' | 'TB';
    /** `same-rank A, B, …` lines (#1840): each set of box labels is laid out
     *  on one rank. Absent when the source has none. */
    readonly sameRank?: readonly (readonly string[])[];
    /** `order A, B, …` lines (#1840): boxes of one set that share a rank (and a
     *  group) keep this order across it. Absent when the source has none. */
    readonly rankOrder?: readonly (readonly string[])[];
    /** `A ~~ B` lines (#2002): B is ranked after A as if a line ran between
     *  them, but nothing routes, scores or draws one. Absent when the source
     *  has none. */
    readonly invisibleEdges?: readonly {
        readonly source: string;
        readonly target: string;
    }[];
    /** `heat <label> [low] [high]` — names the value-ramp dimension and
     *  optionally sets its endpoint colours. One color = high hue over a neutral
     *  low; two = explicit `low high`. Mirror of map's `region-heat`. */
    readonly boxMetric?: string;
    /** Recognized color NAME for the ramp HIGH endpoint. */
    readonly boxMetricColor?: string;
    /** Recognized color NAME for the ramp LOW endpoint (two-colour form). */
    readonly boxMetricLowColor?: string;
    /**
     * Box numeric value labels. Default ON (decision #48) — `no-value` sets
     * `false`. `undefined` = on.
     */
    readonly showValues?: boolean;
    /** `highlight <Box>` / `highlight A -> B` line (#2041); resolved in the
     *  renderer. Absent when the source has none. */
    readonly emphasis?: EmphasisDirective;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseBoxesAndLines(content: string, palette?: PaletteColors): ParsedBoxesAndLines;

interface BLLayoutNode {
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** A note floated beside this box (never moves the box). */
    readonly note?: PlacedNote;
}
interface BLLayoutEdge {
    readonly source: string;
    readonly target: string;
    readonly label?: string;
    readonly bidirectional: boolean;
    readonly lineNumber: number;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    /** Centre of the label box (set by label-placement). */
    readonly labelX?: number;
    readonly labelY?: number;
    /** Wrapped label box dimensions + lines (set by label-placement; the renderer
     *  draws the halo + tspans straight from these). */
    readonly labelWidth?: number;
    readonly labelHeight?: number;
    readonly labelLines?: readonly string[];
    /** `false` when label-placement could not clear the label of the boxes it
     *  must avoid, so the renderer draws it on an opaque knockout (#703). Set on
     *  every labelled edge; absent on an edge with no label. */
    readonly labelResolved?: boolean;
    readonly yOffset: number;
    readonly parallelCount: number;
    readonly metadata: Readonly<Record<string, string>>;
    /** Marker for renderer: draw with linear curve, not curveBasis (ELK gives
     * us orthogonal polylines and curveBasis would smooth corners into waves) */
    readonly deferred?: boolean;
}
interface BLLayoutGroup {
    readonly label: string;
    readonly lineNumber: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly collapsed: boolean;
    readonly childCount?: number;
}
interface BLLayoutResult {
    readonly nodes: readonly BLLayoutNode[];
    readonly edges: readonly BLLayoutEdge[];
    readonly groups: readonly BLLayoutGroup[];
    readonly width: number;
    readonly height: number;
}
declare function layoutBoxesAndLines(parsed: ParsedBoxesAndLines, collapseInfo?: {
    collapsedChildCounts: Map<string, number>;
    originalGroups: readonly BLGroup[];
}, layoutOptions?: {
    hideDescriptions?: boolean;
    collapsedNotes?: ReadonlySet<number>;
    /** Previous node positions (label → {x,y}) for layout stability —
     *  minimizes node drift on edit/collapse. */
    previousPositions?: ReadonlyMap<string, {
        x: number;
        y: number;
    }>;
    /** Interactive collapse stability: freeze surviving nodes, anchor the
     *  collapsed pill at its members' previous bounding-box centre, and close
     *  the vacated gap — instead of re-running the placement search. Requires
     *  `previousPositions`; falls back to the search when coverage is
     *  incomplete. */
    stableCollapse?: boolean;
    /** Progress hook (interactive path). When set, the search yields between
     *  candidates so the UI can paint a "trying X of Y" indicator. */
    onProgress?: (done: number, total: number, phase: string) => void;
}): Promise<BLLayoutResult>;

/**
 * Colour NAMES — never values. `ink` is the palette's text colour, so it flips
 * near-black ↔ near-white with the theme; every other name takes the palette's
 * own light or dark shade of that hue. `ink` is the default and never written
 * on a shape, arrow or text line.
 */
declare const WHITEBOARD_COLORS: readonly ["ink", "red", "green", "blue", "teal", "purple", "orange", "yellow", "cyan", "gray"];
type WhiteboardColor = (typeof WHITEBOARD_COLORS)[number];
/** Boxed shapes — position + size + optional centred label. */
declare const WHITEBOARD_SHAPE_KINDS: readonly ["rectangle", "ellipse", "database", "queue", "document"];
type WhiteboardShapeKind = (typeof WHITEBOARD_SHAPE_KINDS)[number];
/** Every line-leading element keyword, in spec order. */
declare const WHITEBOARD_ELEMENT_KEYWORDS: readonly ["rectangle", "ellipse", "database", "queue", "document", "note", "arrow", "line", "text", "image", "ink"];
/**
 * Stroke styles for arrows, lines and shape outlines (#2191). `solid` is the
 * default and never written; `style:` in source accepts only the other values.
 */
declare const WHITEBOARD_STROKE_STYLES: readonly ["solid", "dashed"];
type WhiteboardStrokeStyle = (typeof WHITEBOARD_STROKE_STYLES)[number];
/**
 * How a boxed shape is filled. `tint` (a pale wash of its colour) is the
 * default and never written; `solid` fills with the colour itself; `outline`
 * leaves the inside empty, so whatever is behind shows through. The same
 * three words as the other diagram types' `fill-*` family.
 */
declare const WHITEBOARD_FILLS: readonly ["tint", "solid", "outline"];
type WhiteboardFill = (typeof WHITEBOARD_FILLS)[number];
/**
 * Where a shape's label sits, top centre or middle centre. Left off, it is
 * automatic: a rectangle enclosing another shape, note or image draws its
 * label at the top, everything else in the middle (#1601). `label:` is
 * written only when it differs from the automatic answer.
 */
declare const WHITEBOARD_LABEL_POSITIONS: readonly ["top", "middle"];
type WhiteboardLabelPosition = (typeof WHITEBOARD_LABEL_POSITIONS)[number];
/**
 * Which ends of an arrow carry a head. `end` (at `to:`) is the default and
 * never written; `both` is written `heads: both`. A head at `from:` alone is
 * never stored — the canvas swaps the ends and writes an `end` arrow.
 */
declare const WHITEBOARD_HEADS: readonly ["end", "both"];
type WhiteboardHeads = (typeof WHITEBOARD_HEADS)[number];
interface WhiteboardShape {
    readonly kind: 'shape';
    /** The outline the shape is drawn, attached and hit-tested by. */
    readonly shape: WhiteboardShapeKind;
    /** Top-left corner, canvas px. */
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Centred label; '' for none. */
    readonly label: string;
    readonly color: WhiteboardColor;
    /**
     * The first `tag` group's entry this element wears (#2689), as written by
     * `<key>: <value>` where the key is that group's alias or name. `color` is
     * then the entry's colour, so a new colour on the entry repaints every element
     * wearing it. Absent for an element with a plain `color:` (or none).
     */
    readonly meaning?: string;
    /** How the inside is filled; `tint` unless `fill:` says otherwise. */
    readonly fill: WhiteboardFill;
    /** `label:` as written; absent means automatic (`whiteboardLabelPosition`). */
    readonly labelPosition?: WhiteboardLabelPosition;
    /**
     * The outline's stroke, from `style:` (#2191). Present only when written —
     * absent means solid, the default — so it is never `solid`. Glyphs and
     * notes take no `style:`.
     */
    readonly style?: WhiteboardStrokeStyle;
    /**
     * A glyph from a bundled set (`../glyphs/registry`), written as its own
     * keyword (`router Edge at: …`). It is drawn as a line icon in the box with
     * its label beneath; `shape` is then `rectangle`, the box arrows attach to,
     * so a host that draws no glyphs still shows it as a labelled box. It takes
     * `color:` but no `fill:` or `label:`. Absent on the five built-in shapes.
     */
    readonly glyph?: GlyphName;
    readonly lineNumber: number;
}
/** A sticky note's size when `size:` is left off, px. */
declare const WHITEBOARD_NOTE_WIDTH = 160;
declare const WHITEBOARD_NOTE_HEIGHT = 99;
/** A sticky note's colour when `color:` is left off. */
declare const WHITEBOARD_NOTE_COLOR: WhiteboardColor;
/**
 * A sticky note: a tinted card with its text top-left, wrapped to the card.
 * Notes are an overlay layer — `no-notes` (or the `showNotes` render option)
 * hides every one. An arrow or line end inside a note attaches to it.
 */
interface WhiteboardNote {
    readonly kind: 'note';
    /** Top-left corner, canvas px. */
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** The note's text; '' for an empty note. */
    readonly text: string;
    readonly color: WhiteboardColor;
    /**
     * The first `tag` group's entry this element wears (#2689), as written by
     * `<key>: <value>` where the key is that group's alias or name. `color` is
     * then the entry's colour, so a new colour on the entry repaints every element
     * wearing it. Absent for an element with a plain `color:` (or none).
     */
    readonly meaning?: string;
    readonly lineNumber: number;
}
/** An arrow, point to point. Head at `to`. An end inside a shape attaches to it (`./geometry`). */
interface WhiteboardArrow {
    readonly kind: 'arrow';
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
    /** Label at the midpoint; '' for none. */
    readonly label: string;
    readonly color: WhiteboardColor;
    /**
     * The first `tag` group's entry this element wears (#2689), as written by
     * `<key>: <value>` where the key is that group's alias or name. `color` is
     * then the entry's colour, so a new colour on the entry repaints every element
     * wearing it. Absent for an element with a plain `color:` (or none).
     */
    readonly meaning?: string;
    readonly style: WhiteboardStrokeStyle;
    /** Which ends carry a head; `end` unless `heads: both`. */
    readonly heads: WhiteboardHeads;
    /**
     * How far the middle of the drawn curve sits from the straight chord, px,
     * to the right of travel from `from:` to `to:` on screen (y down); 0 is
     * straight. One bend only: the connector is a quadratic curve.
     */
    readonly bend: number;
    readonly lineNumber: number;
}
/** A free line: an arrow without a head. */
interface WhiteboardLine {
    readonly kind: 'line';
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
    /** Label at the midpoint; '' for none. */
    readonly label: string;
    readonly color: WhiteboardColor;
    /**
     * The first `tag` group's entry this element wears (#2689), as written by
     * `<key>: <value>` where the key is that group's alias or name. `color` is
     * then the entry's colour, so a new colour on the entry repaints every element
     * wearing it. Absent for an element with a plain `color:` (or none).
     */
    readonly meaning?: string;
    readonly style: WhiteboardStrokeStyle;
    /**
     * How far the middle of the drawn curve sits from the straight chord, px,
     * to the right of travel from `from:` to `to:` on screen (y down); 0 is
     * straight. One bend only: the connector is a quadratic curve.
     */
    readonly bend: number;
    readonly lineNumber: number;
}
/** Free text. `x`/`y` is the top-left of its first line. */
interface WhiteboardText {
    readonly kind: 'text';
    readonly x: number;
    readonly y: number;
    readonly text: string;
    readonly color: WhiteboardColor;
    /**
     * The first `tag` group's entry this element wears (#2689), as written by
     * `<key>: <value>` where the key is that group's alias or name. `color` is
     * then the entry's colour, so a new colour on the entry repaints every element
     * wearing it. Absent for an element with a plain `color:` (or none).
     */
    readonly meaning?: string;
    readonly lineNumber: number;
}
/**
 * A pasted picture. `ref` is a relative path (`<diagram>.assets/<hash>.webp`),
 * never a URL; the renderer asks the host to resolve it and draws a
 * placeholder box when nobody can.
 */
interface WhiteboardImage {
    readonly kind: 'image';
    readonly ref: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly lineNumber: number;
}
/** One freehand stroke. `encoded` is kept verbatim so emit is byte-stable. */
interface WhiteboardInk {
    readonly kind: 'ink';
    readonly color: WhiteboardColor;
    /** Nominal pen diameter, px (may be fractional). */
    readonly width: number;
    readonly encoded: string;
    readonly points: readonly InkPoint[];
    readonly lineNumber: number;
}
type WhiteboardElement = WhiteboardShape | WhiteboardNote | WhiteboardArrow | WhiteboardLine | WhiteboardText | WhiteboardImage | WhiteboardInk;
interface WhiteboardOptions {
    /** §1.9 `no-title` — keep the title in the source, do not draw it. */
    readonly noTitle: boolean;
    /** `no-notes` — keep the sticky notes in the source, do not draw them. */
    readonly noNotes: boolean;
}
interface ParsedWhiteboard {
    readonly type: 'whiteboard';
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    /** Source order = draw order. */
    readonly elements: readonly WhiteboardElement[];
    readonly options: WhiteboardOptions;
    /**
     * `tag` blocks (spec §1.3): each entry names a colour — `Blocked red` says
     * red means Blocked. An element names an entry with `<key>: <value>`
     * (`meaning`, #2689); a plain `color:` stays for a colour with no meaning.
     * An entry's `color` is a {@link WhiteboardColor} NAME, not
     * a hex value, unlike every other chart's tag entries. The first group is the
     * one the legend shows.
     */
    readonly tagGroups: readonly TagGroup[];
    /**
     * The `shapes` line's set ids (`shapes network`), in written order: the
     * glyph sets this file turns on. Empty when there is no `shapes` line.
     */
    readonly shapeSets: readonly string[];
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}
declare function isWhiteboardColor(value: string): value is WhiteboardColor;
declare function isWhiteboardShapeKind(value: string): value is WhiteboardShapeKind;

interface BoxesAndLinesToWhiteboardResult {
    /** Whiteboard source, ending in a newline. */
    readonly source: string;
    /** The intermediate board, for callers that want the elements. */
    readonly board: ParsedWhiteboard;
}
/**
 * Build the whiteboard board from a parsed + laid-out boxes-and-lines diagram.
 * Pure: no layout runs here, so a host can pass the layout it already has.
 */
declare function boxesAndLinesLayoutToWhiteboard(parsed: ParsedBoxesAndLines, layout: BLLayoutResult, 
/** The palette `parsed` was parsed with, so tag colours map back to names. */
palette?: PaletteColors): ParsedWhiteboard;
/**
 * Convert boxes-and-lines source to whiteboard source, laying it out the way
 * the renderer does (every group expanded). Returns null when the source has
 * a parse error or no boxes.
 */
declare function boxesAndLinesToWhiteboard(content: string, palette?: PaletteColors): Promise<BoxesAndLinesToWhiteboardResult | null>;

interface BLRenderOptions {
    onClickItem?: (lineNumber: number) => void;
    exportDims?: {
        width?: number;
        height?: number;
    };
    activeTagGroup?: string | null;
    hiddenTagValues?: Map<string, Set<string>>;
    hideDescriptions?: boolean;
    controlsExpanded?: boolean;
    onToggleDescriptions?: (active: boolean) => void;
    onToggleControlsExpand?: () => void;
    exportMode?: boolean;
    /** When 'app', the description toggle is hosted by the app overlay strip
     *  (inline gear suppressed, controls row + anchor reserved). */
    controlsHost?: 'app' | 'inline';
    /** Explicit value-ramp domain override. When provided, the choropleth ramp
     *  uses these endpoints instead of computing min/max from `parsed.nodes`.
     *  Focus mode passes the GLOBAL (pre-filter) domain so neighbor colours stay
     *  stable when only a subset is rendered (Decision 20 / FM1). */
    rampDomain?: {
        min: number;
        max: number;
    };
    /** Upper bound on the fit-to-pane scale. The app passes the scale it drew
     *  before a fold, so folding a group never makes text bigger (rubric rule
     *  8, diagrammo/diagrammo#2062). The fit still wins when it is smaller, so
     *  unfolding never overflows the pane. The scale used is on the root
     *  `<svg>` as `data-scale`. */
    maxScale?: number;
}
declare function renderBoxesAndLines(container: HTMLDivElement, parsed: ParsedBoxesAndLines, layout: BLLayoutResult, palette: PaletteColors, isDark: boolean, options?: BLRenderOptions): void;
declare function renderBoxesAndLinesForExport(container: HTMLDivElement, parsed: ParsedBoxesAndLines, layout: BLLayoutResult, palette: PaletteColors, isDark: boolean, options?: {
    exportDims?: {
        width: number;
        height: number;
    };
    activeTagGroup?: string | null;
    hiddenTagValues?: Map<string, Set<string>>;
    exportMode?: boolean;
}): void;

interface BLCollapseResult {
    parsed: ParsedBoxesAndLines;
    collapsedChildCounts: Map<string, number>;
    originalGroups: readonly BLGroup[];
}
/**
 * Pure transform: returns a new ParsedBoxesAndLines with collapsed groups
 * removed from the diagram content.
 *
 * - Children of collapsed groups removed from nodes
 * - Edges redirected: endpoints in collapsed groups → group ID
 * - Internal edges (both in same collapsed group) dropped
 * - Duplicate edges (same source, target, label) deduplicated
 * - Collapsed groups removed from groups[] (layout handles as nodes)
 */
declare function collapseBoxesAndLines(parsed: ParsedBoxesAndLines, collapsedGroups: Set<string>): BLCollapseResult;
/**
 * Group labels whose `[Group]` header carries the source `collapsed` marker
 * (#1741). The app seeds its runtime collapsed set from this; the static
 * export unions it with `viewState.cg` via {@link unionCollapsedBLGroups}.
 */
declare function collapsedBLGroupsFromSource(parsed: ParsedBoxesAndLines): Set<string>;

/**
 * Is `ref` a relative path (the only image form)? A URL of any scheme —
 * `https://` included — is refused: diagrams carry no links to images hosted
 * elsewhere (spec §39.5, diagrammo/diagrammo#2720).
 */
declare function isWhiteboardImageRef(ref: string): boolean;
declare function parseWhiteboard(content: string, _palette?: PaletteColors): ParsedWhiteboard;

/**
 * The key an element names a meaning of `group` with (#2689): the alias when
 * there is one, else the group's name as a key. Null with no group.
 */
declare function whiteboardMeaningKey(group: TagGroup | undefined): string | null;
/**
 * One element's source — its line, plus body lines for a multi-line label.
 * `meaningKey` is `whiteboardMeaningKey` of the board the line goes into;
 * left off, a meaning is written as its colour.
 */
declare function emitWhiteboardElement(el: WhiteboardElement, meaningKey?: string | null): string;
/** The whole board as canonical source, ending in a newline. */
declare function emitWhiteboard(board: ParsedWhiteboard): string;
/** Structural equality ignoring line numbers and decoded points. */
declare function sameWhiteboard(a: ParsedWhiteboard, b: ParsedWhiteboard): boolean;

/**
 * Leg of a sticky note's folded corner: its top-right corner is cut on the
 * diagonal this far along each edge. Shared by the renderer, the connector
 * clip and the app canvas.
 */
declare function whiteboardNoteFold(width: number, height: number): number;
/** An element a connector end can attach to: a shape or a sticky note. */
type WhiteboardAttachable = WhiteboardShape | WhiteboardNote;
interface WhiteboardPoint {
    readonly x: number;
    readonly y: number;
}
/**
 * A drawn connector, `x1 y1` the tail and `x2 y2` the head end. A bent
 * connector also carries `cx cy`, the control point of the quadratic curve
 * it is drawn along; a straight one has none.
 */
interface WhiteboardSegment {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
    readonly cx?: number;
    readonly cy?: number;
}
/** Element indices of the shapes each end is attached to; -1 for a free end. */
interface WhiteboardConnectorAttachments {
    readonly from: number;
    readonly to: number;
}
/** Depth of a document's wavy bottom: `DOCUMENT_WAVE`, at most a quarter of `h`. */
declare function whiteboardDocumentWave(h: number): number;
/**
 * Points along a document's wavy bottom, right to left: the cubic the renderer
 * draws (`whiteboardDocumentPath`), sampled in `steps` steps.
 */
declare function whiteboardDocumentWavePoints(x: number, y: number, w: number, h: number, steps?: number): WhiteboardPoint[];
/**
 * A document's outline as an SVG path: a page whose bottom edge is one wave —
 * the flowchart document symbol, from the same `documentPath`.
 */
declare function whiteboardDocumentPath(x: number, y: number, w: number, h: number): string;
/**
 * A whiteboard queue as SVG: `body` is the pipe with only the far cap's outer
 * half on the LEFT, and `cap` is the near end, a whole ellipse on the RIGHT.
 * Draw `body` then `cap`.
 *
 * 🔴 This is the whiteboard's own orientation, NOT C4's `drawQueueCard`, whose
 * whole ellipse is on the left. `whiteboardLabelShift` and
 * `whiteboardLabelWidth` assume this one, and the app's canvas and the static
 * renderer both draw from here, so the two cannot disagree again (#2149).
 */
declare function whiteboardQueuePath(x: number, y: number, w: number, h: number): {
    body: string;
    cap: {
        cx: number;
        cy: number;
        rx: number;
        ry: number;
    };
};
/** Whether `point` lies inside (or on) the shape's or note's drawn outline. */
declare function whiteboardShapeContains(shape: WhiteboardAttachable, point: WhiteboardPoint): boolean;
/**
 * Where a shape's label sits: as written, else automatic — top when the
 * shape is a rectangle enclosing another shape, sticky note or image (every
 * edge on or inside it, and not the same box), middle otherwise (#1601).
 * Read off the geometry every time, like attachment, so dragging a child out
 * of a container brings its label back to the middle.
 */
declare function whiteboardLabelPosition(shape: WhiteboardShape, elements: readonly WhiteboardElement[]): WhiteboardLabelPosition;
/**
 * Index in `elements` of the topmost shape or sticky note containing `point`
 * — the one latest in the file — or -1 when the point is on none.
 */
declare function whiteboardShapeAt(point: WhiteboardPoint, elements: readonly WhiteboardElement[]): number;
/**
 * Index of the element a connector end at `point` attaches to: the topmost
 * shape containing it, or — only when no shape does — the topmost sticky note.
 * A note laid over a shape must not take the shape's connectors (#1926).
 * -1 when the point is on neither.
 */
declare function whiteboardAttachTargetAt(point: WhiteboardPoint, elements: readonly WhiteboardElement[]): number;
/**
 * Which shape each end of `connector` is attached to. An end attaches to the
 * element `whiteboardAttachTargetAt` names — unless the other end lies inside
 * that same element, in which case the end stays free.
 */
declare function whiteboardConnectorAttachments(connector: WhiteboardArrow | WhiteboardLine, elements: readonly WhiteboardElement[]): WhiteboardConnectorAttachments;
/**
 * Px between neighbouring strokes, at their middles, when straight connectors
 * joining the same two shapes are fanned apart. Boxes-and-lines uses 22
 * (PARALLEL_SPACING); a whiteboard stroke carries a label beside it, so wider.
 */
declare const WHITEBOARD_FAN_SPACING = 28;
/**
 * The bend a connector is DRAWN with. A `bend:` the author set is kept. A
 * straight connector that shares its two attached shapes with other straight
 * ones (either direction) would draw on top of them, so the group is fanned:
 * spread `WHITEBOARD_FAN_SPACING` apart at the middle, symmetric about the
 * chord, in element order. An odd group keeps its middle one straight. The
 * file is untouched — this is drawing only.
 */
declare function whiteboardDrawnBend(connector: WhiteboardArrow | WhiteboardLine, elements: readonly WhiteboardElement[]): number;
/**
 * The segment a connector is DRAWN along: each attached end aimed at its
 * shape's centre — wherever inside the shape the stored point sits — then
 * pulled back to where the segment first crosses that shape's outline, so an
 * arrowhead sits on the border and a plain line meets the edge. Falls back to
 * the stored segment when it has no length, or when clipping both ends would
 * leave nothing (the ends' shapes overlap along it).
 */
declare function clipWhiteboardConnector(connector: WhiteboardArrow | WhiteboardLine, elements: readonly WhiteboardElement[]): WhiteboardSegment;
/**
 * Where a connector's bend handle sits: on the curve, halfway along it —
 * its drawn bend (`whiteboardDrawnBend`) px off the middle of the aimed chord. A straight connector's handle
 * is the chord's midpoint.
 */
declare function whiteboardBendHandle(connector: WhiteboardArrow | WhiteboardLine, elements: readonly WhiteboardElement[]): WhiteboardPoint;
/**
 * The `bend:` that puts the handle nearest `p` — its signed distance from the
 * aimed chord, rounded to a whole px. Callers snap small values to 0.
 */
declare function whiteboardBendFor(connector: WhiteboardArrow | WhiteboardLine, elements: readonly WhiteboardElement[], p: WhiteboardPoint): number;
/**
 * The point a connector's label is centred on: halfway along what is drawn —
 * the segment's midpoint, or the curve's point at t = ½.
 */
declare function whiteboardSegmentMidpoint(s: WhiteboardSegment): WhiteboardPoint;
/** The point at `t` along a drawn segment — straight, or its quadratic. */
declare function whiteboardSegmentPoint(s: WhiteboardSegment, t: number): WhiteboardPoint;
/**
 * Unit normal of a drawn segment at `t`, to the RIGHT of travel on screen
 * (y down) — the side a positive bend goes. {0, 0} where it has no direction.
 */
declare function whiteboardSegmentNormal(s: WhiteboardSegment, t: number): WhiteboardPoint;
/**
 * The point of a drawn segment nearest `p`: its `t` and its distance from
 * `p`. A curve is walked in `CURVE_STEPS`, then the best step refined.
 */
declare function whiteboardNearestOnSegment(s: WhiteboardSegment, p: WhiteboardPoint): {
    t: number;
    d: number;
};
/** The band `el` paints in; a band always paints above the one before it. */
declare function whiteboardDrawBand(el: WhiteboardElement): number;
/**
 * The element indices in paint order, bottom first (spec §39.2): by band,
 * file order inside a band — except that an arrow or line always paints
 * just above the latest shape or note it is attached to, so a box never
 * hides its own connector's head. The renderer and the app canvas share it.
 */
declare function whiteboardDrawOrder(elements: readonly WhiteboardElement[]): number[];

interface WhiteboardRenderOptions {
    /**
     * Turn an image ref (a relative path) into an `href` (a data URI or a
     * URL). When supplied, its answer is final: `undefined` draws the
     * placeholder box. When omitted, every image is the placeholder.
     */
    readonly resolveImage?: (ref: string) => string | undefined;
    /**
     * Draw the sticky notes, overriding the board's `no-notes` directive either
     * way — the app's notes toggle and its export pass this. Omitted, the
     * directive decides: notes show unless the board says `no-notes`. Hidden
     * notes are left out entirely — not drawn, not counted in the crop — and so
     * is every arrow or line with an end on one.
     */
    readonly showNotes?: boolean;
}
/**
 * Whole-board indices of the elements a render draws, in order: every
 * element, less the sticky notes when they are hidden (see
 * {@link WhiteboardRenderOptions.showNotes}) and less every arrow or line with
 * an end on a hidden note — a connector drawn from a note goes with it, label
 * and all. Attachment is read on the WHOLE board. A note holds an end only
 * where no shape does (`whiteboardAttachTargetAt`), so hiding it never
 * re-attaches an end elsewhere.
 */
declare function visibleWhiteboardIndices(parsed: ParsedWhiteboard, options?: Pick<WhiteboardRenderOptions, 'showNotes'>): number[];
/**
 * The elements a render draws, in order — {@link visibleWhiteboardIndices},
 * as elements.
 */
declare function visibleWhiteboardElements(parsed: ParsedWhiteboard, options?: Pick<WhiteboardRenderOptions, 'showNotes'>): readonly WhiteboardElement[];
/** Placeholder text for an image no host could resolve. */
declare const IMAGE_NOT_UPLOADED = "image not uploaded";
interface Bounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}
/** Content bounds of every drawn element, in canvas px. */
declare function whiteboardBounds(parsed: ParsedWhiteboard, options?: Pick<WhiteboardRenderOptions, 'showNotes'>): Bounds;
/**
 * Where each connector's label is centred (#1923). Candidates run along the
 * connector from its midpoint out to t ∈ [0.1, 0.9], each either on the line
 * (its halo knocks the stroke out) or set just beside it on either side. A
 * candidate is scored by what its box hits — other text, earlier labels,
 * shape bodies, and every OTHER connector's stroke, so a label never sits on
 * a crossing and cannot be read as naming the wrong line — then by how far it
 * slid, whether it stepped off the line, and how busy its surroundings are,
 * so a label stepping off goes to the quieter side. Nothing clean → the
 * least-bad candidate. Author-placed elements never move. The renderer and
 * the app canvas both place from this, so they cannot disagree.
 */
declare function whiteboardConnectorLabelPoints(elements: readonly WhiteboardElement[], all?: readonly WhiteboardElement[]): ReadonlyMap<WhiteboardElement, WhiteboardPoint>;
/**
 * How near a connector's drawn stroke another connector's end must lie to
 * be attached to it, px (#2688). The canvas drops an end exactly on the
 * stroke; this only absorbs the rounding to whole px.
 */
declare const WHITEBOARD_LINE_ATTACH_PX = 2;
/** A drawn connector label's box, its clearance included. */
interface WhiteboardLabelRect {
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
}
/**
 * The box `connector`'s label occupies as placed — the same box placement
 * keeps clear — or null when it has no label.
 */
declare function whiteboardConnectorLabelBox(connector: WhiteboardElement, elements: readonly WhiteboardElement[]): WhiteboardLabelRect | null;
/**
 * Which other connector each end of `connector` is attached to (#2688), by
 * element index; -1 for neither. An end that no shape or note holds attaches
 * to the topmost connector whose label box holds it or whose drawn stroke
 * passes within `WHITEBOARD_LINE_ATTACH_PX` of it. Like a shape, nothing in
 * the source records it: it is read off where the end sits, and the canvas
 * carries the end along when that connector moves. Both ends on the same
 * connector join nothing, so neither is attached.
 */
declare function whiteboardLineAttachments(connector: WhiteboardElement, elements: readonly WhiteboardElement[]): WhiteboardConnectorAttachments;
/** Radius of the semicircle a connector makes to hop over an earlier one, px. */
declare const WHITEBOARD_HOP_RADIUS = 5;
/**
 * Where a stroke — straight or curved — crosses the connectors drawn before
 * it, as distances along the stroke, ascending, each at least a hop clear of
 * both ends and of the previous hop. A crossing within 5° of parallel never
 * hops.
 */
declare function whiteboardHopStops(stroke: WhiteboardSegment, earlier: readonly WhiteboardSegment[]): number[];
/** What to draw for a connector: one stroke (a line or a curve) and its heads. */
interface WhiteboardConnectorPaint {
    /** A straight stroke, coordinates rounded to 0.01 px. */
    readonly line?: {
        readonly x1: number;
        readonly y1: number;
        readonly x2: number;
        readonly y2: number;
    };
    /** A curved stroke, as one `M … Q …` path. */
    readonly path?: string;
    /** Each head as a polygon `points` string, tip first. */
    readonly heads: readonly string[];
}
/**
 * The stroke and heads of a drawn connector — the renderer and the app canvas
 * both draw from this, so they cannot disagree. The stroke stops at each
 * head's base; a head on a curve points along the bit of curve it covers.
 */
declare function whiteboardConnectorPaint(s: WhiteboardSegment, heads: {
    readonly start: boolean;
    readonly end: boolean;
}, earlier?: readonly WhiteboardSegment[]): WhiteboardConnectorPaint;
/** The outline polygon perfect-freehand produces, as an SVG path. */
declare function inkOutlinePath(points: readonly InkPoint[], width: number): string;
declare function renderWhiteboard(container: HTMLDivElement, parsed: ParsedWhiteboard, palette: PaletteColors, isDark: boolean, options?: WhiteboardRenderOptions): void;

/** A top (container) label's font size, px, drawn semibold (#1605). */
declare const WHITEBOARD_CONTAINER_FONT = 16;
/** A top label's weight: semibold, measured with the bold widths. */
declare const WHITEBOARD_CONTAINER_WEIGHT = 600;
/** Sticky note text font size, px — smaller than a shape label. */
declare const WHITEBOARD_NOTE_FONT = 12;
/** Smallest font a label shrinks to before it is cut, px. */
declare const WHITEBOARD_LABEL_MIN_FONT = 9;
/**
 * What the wrap needs to know about a shape or sticky note: its kind and its
 * width. A whole `WhiteboardShape` or `WhiteboardNote` fits.
 */
type WhiteboardLabelBox = Pick<WhiteboardShape, 'shape' | 'width'> | Pick<WhiteboardNote, 'kind' | 'width'>;
/** Width a label wraps to inside `box`, px. */
declare function whiteboardLabelWidth(box: WhiteboardLabelBox): number;
/**
 * How far a label's centre sits right of its box's centre, px (negative is
 * left). A queue's readable body is off-centre — its front cap takes twice the
 * room its back cap does — so its label moves left by half a cap. Every other
 * shape's label is centred.
 */
declare function whiteboardLabelShift(box: WhiteboardLabelBox): number;
/** What the fit needs: a label box plus its height. */
type WhiteboardFitBox = WhiteboardLabelBox & Pick<WhiteboardShape, 'height'>;
/** Height a label fits inside `box`, px — the box less its padding, an
 *  ellipse's curve, a database's two caps and a document's wavy bottom. Never
 *  below zero. */
declare function whiteboardLabelHeight(box: WhiteboardFitBox): number;
/**
 * The lines a shape label or a sticky note's text is drawn as: each written
 * line wrapped to the inner width at its font — the label font for a shape,
 * `WHITEBOARD_NOTE_FONT` for a note. An empty written line stays one empty
 * drawn line. `''` gives `[]`.
 */
declare function wrapWhiteboardLabel(label: string, box: WhiteboardLabelBox): string[];
/**
 * The lines a shape label or a sticky note's text is DRAWN as, and the font
 * they are drawn at. From the full size (`WHITEBOARD_LABEL_FONT`, a note's
 * `WHITEBOARD_NOTE_FONT`) down to `WHITEBOARD_LABEL_MIN_FONT`, the first size
 * whose wrap fits the inner box in both width and height wins. At the floor,
 * a word wider than the box breaks inside itself, and lines past the last one
 * that fits are dropped, the last kept line ending in `…`. At least one line
 * is always kept. `''` gives no lines.
 *
 * A sticky note that overflows at the floor gives up most of its vertical
 * padding first, and its last line needs only its own font height, so it
 * shows as much text as the card can hold. `top` is how far below the note's
 * top edge its text block starts; a shape centres its block and ignores it.
 */
declare function fitWhiteboardLabel(label: string, box: WhiteboardFitBox, opts?: {
    /** The size to start from, instead of the kind's own. */
    readonly font?: number;
    /** Measured, and so wrapped, at the bold widths. */
    readonly bold?: boolean;
    /** The height to fit, instead of the inner box's. */
    readonly height?: number;
}): {
    lines: string[];
    font: number;
    top: number;
};
/**
 * The vertical centre of a shape label's drawn block, `blockHeight` tall.
 * `middle` centres it in the shape; `top` sets it against the top of the
 * inner box, the same padding the wrap leaves (#1601).
 */
declare function whiteboardLabelCentreY(box: WhiteboardFitBox & {
    readonly y: number;
}, position: WhiteboardLabelPosition, blockHeight: number): number;
/** A shape label as drawn: its lines, font, weight and vertical centre. */
interface WhiteboardShapeLabel {
    readonly lines: string[];
    readonly font: number;
    readonly bold: boolean;
    /** Vertical centre of the drawn block, canvas px. */
    readonly cy: number;
    /** Set into the top border: no room inside, so it halos in the ground. */
    readonly onEdge: boolean;
}
/**
 * How shape `el`'s label is drawn on `elements`, with `text` in place of
 * its label (the app's text field passes its draft). No label runs into
 * another shape (#1605): a shape, note or image overlapping the box is an
 * obstacle, unless it encloses the box. A top label (#1601) is
 * `WHITEBOARD_CONTAINER_FONT` semibold and fits the strip above the highest
 * obstacle, else the strip below the lowest. A middle label fits the clear
 * strip holding the box's centre, else the tallest clear strip, centred as
 * near the middle as that strip allows; with no obstacle, that is the whole
 * box, as before. With no room anywhere, either is one line set into the
 * top border. Each fit wraps, then shrinks to the floor, then ends in `…`.
 */
declare function whiteboardShapeLabel(el: WhiteboardShape, elements: readonly WhiteboardElement[], text?: string): WhiteboardShapeLabel;
/** One styled run of a drawn note line. */
interface WhiteboardNoteRun {
    readonly text: string;
    readonly bold?: true;
    readonly italic?: true;
}
/** One drawn line of a sticky note. */
interface WhiteboardNoteLine {
    /** The list marker drawn at the left edge, first line of an item only. */
    readonly marker?: string;
    /** Where the runs start, px right of the text's left edge. */
    readonly indent: number;
    /** The text, in styled runs; `[]` for an empty line. */
    readonly runs: readonly WhiteboardNoteRun[];
}
/**
 * A sticky note's text as DRAWN: `fitWhiteboardLabel`'s ladder (shrink to the
 * floor, then hard-break, then cut with `…`) run on the text's simple markdown
 * read, so what is measured is what is drawn. A note with no markdown gives
 * the same lines, font and top as `fitWhiteboardLabel`, one run per line.
 */
declare function fitWhiteboardNote(text: string, box: Pick<WhiteboardNote, 'width' | 'height'>): {
    lines: WhiteboardNoteLine[];
    font: number;
    top: number;
};

/** A database's (cylinder's) cap, half-height. */
declare const CYLINDER_RY = 8;
/**
 * Half-width of a queue's end caps — a cylinder on its side (#654).
 *
 * The same deal as `CLOUD_BUMP`, on the other axis:
 * `computeC4NodeDimensions` adds `QUEUE_CAP * 3` to the width (the near cap
 * bulges one cap further into the body), so no cap sits under the card's text.
 *
 * 🔴 It was 8 and that was too shallow to READ — measured by rendering it,
 * not by reasoning about it. `CARD_RADIUS` is 6, so an 8px cap on a 250px
 * card is within a couple of pixels of the rounding every plain card already
 * has, and the queue came out indistinguishable from a box with no override:
 * the exact defect this change exists to fix, reintroduced at a smaller
 * scale. A shape override has to be legible at a glance or it is not an
 * override.
 */
declare const QUEUE_CAP = 16;
/**
 * Depth of a document's wavy bottom edge: the flowchart `document` node and
 * the whiteboard `file` shape (which clamps it to a quarter of its height).
 */
declare const DOCUMENT_WAVE = 10;

interface FocusTarget {
    readonly kind: 'box' | 'group';
    /** Canonical endpoint key the parser uses for edges: a node label for a box,
     *  or `__group_<label>` for a group. */
    readonly id: string;
}
interface FocusResult {
    /** Filtered model to lay out + render (neighbour groups already collapsed via
     *  `collapseBoxesAndLines`). */
    readonly parsed: ParsedBoxesAndLines;
    /** Canonical keys of the 1-hop neighbours kept in view (box labels +
     *  `__group_<label>` for neighbour groups). */
    readonly neighborIds: Set<string>;
    /** Group LABELS of neighbours rendered collapsed. */
    readonly collapsedNeighborGroupIds: Set<string>;
    /** GLOBAL value-ramp domain computed from the ORIGINAL model before filtering
     *  (Decision 20 / FM1); null when the diagram has no `heat:` data. */
    readonly rampDomain: {
        min: number;
        max: number;
    } | null;
    /** Collapse metadata for `layoutBoxesAndLines` so neighbour groups materialise
     *  as collapsed boxes — mirrors the manual-collapse path's `collapseInfo`. */
    readonly collapseInfo: {
        collapsedChildCounts: Map<string, number>;
        originalGroups: readonly BLGroup[];
    };
}
/**
 * Filter `parsed` to the focused element + its 1-hop neighbours.
 *
 * Pure, synchronous, no I/O. Tolerant of dangling/alias endpoints (skips them,
 * never throws). For an edge-less target it returns the lone element (the app
 * decides the "no connections" affordance, Decision 19).
 */
declare function focusBoxesAndLines(parsed: ParsedBoxesAndLines, target: FocusTarget): FocusResult;

/**
 * Node vocabulary (closed). `terminal` is the BPMN event circle; its look
 * (start / mid-flow / end) comes from where it sits in the flow, not from a
 * shape of its own (see `SwimEventPosition`).
 */
type SwimShape = 'task' | 'exclusive' | 'parallel' | 'inclusive' | 'event-based' | 'terminal' | 'subprocess';
/**
 * Event typing (closed): `(!x)` is `error`; the trailing words `success`,
 * `terminate`, `message`, `timer` and `signal` set the rest.
 */
type SwimEvent = 'none' | 'error' | 'success' | 'terminate' | 'message' | 'timer' | 'signal';
/**
 * Where an event sits: no inbound sequence flow is a start (thin circle), no
 * outbound is an end (thick circle), anything else — and every boundary
 * event — is mid-flow (double ring). Message flow (`~>`) does not count.
 */
type SwimEventPosition = 'start' | 'mid' | 'end';
/** BPMN task marker set by `type:` on a task (drawn in its top-left corner). */
type SwimTaskType = 'user' | 'service' | 'manual' | 'script' | 'send' | 'receive';
/**
 * Something attached to a node with a dotted association line: `store:` (data
 * store, a cylinder), `data:` (data object, a folded page) or `note:` (text
 * annotation, an open bracket).
 */
type SwimArtifactKind = 'store' | 'data' | 'note';
interface SwimArtifact {
    readonly kind: SwimArtifactKind;
    readonly label: string;
}
/**
 * A declared pool (`pool Name` at indent 0). A pool with no lanes is an
 * outside party, drawn as a collapsed bar that only sends or receives `~>`.
 */
interface SwimPool {
    readonly id: string;
    readonly label: string;
    /** Lane ids indented under this pool, in declaration order. */
    readonly lanes: readonly string[];
    readonly lineNumber: number;
}
/** One message flow (`~>`). Either end may be a node or a whole pool. */
interface SwimMessage {
    /** Node id, or pool id when `sourceIsPool`. */
    readonly source: string;
    readonly target: string;
    readonly sourceIsPool: boolean;
    readonly targetIsPool: boolean;
    readonly lineNumber: number;
}
type SwimDirection = 'LR' | 'TB';
/** A declared lane (row in LR / column in TB), occupant-neutral. */
interface SwimLane {
    readonly id: string;
    readonly label: string;
    /** Resolved hex color (from the trailing §1.5 color token), if any. */
    readonly color?: string;
    /** Pool id, when the lane is indented under a `pool`. */
    readonly pool?: string;
    readonly lineNumber: number;
}
/** A declared phase column (`[Phase]`). */
interface SwimPhase {
    readonly id: string;
    readonly label: string;
    readonly lineNumber: number;
}
interface SwimNode {
    /** Canonical (display) name — globally unique. */
    readonly id: string;
    readonly label: string;
    readonly shape: SwimShape;
    /** Lane id this node belongs to. */
    readonly lane: string;
    /** Phase id, if declared under a `[Phase]`. */
    readonly phase?: string;
    /** Terminal/event type (only meaningful for `terminal` shapes). */
    readonly event: SwimEvent;
    /** Explicit trailing color token, if any (raw recognized name). */
    readonly color?: string;
    /** Same-line `key: value` metadata (tag-group values). */
    readonly tags: Readonly<Record<string, string>>;
    /** `type:` marker on a task. */
    readonly taskType?: SwimTaskType;
    /** Host node id when this event is a boundary event on a task. */
    readonly boundaryOf?: string;
    /** `store:` / `data:` / `note:` attachments, in source order. */
    readonly artifacts?: readonly SwimArtifact[];
    readonly lineNumber: number;
}
interface SwimEdge {
    readonly source: string;
    readonly target: string;
    /** In-arrow label (`-invalid->`), if any. */
    readonly label?: string;
    readonly lineNumber: number;
}
interface ParsedSwimlane {
    readonly title?: string;
    readonly titleLineNumber?: number;
    readonly direction: SwimDirection;
    /** Lanes in declaration order. */
    readonly lanes: readonly SwimLane[];
    /** Pools in declaration order (empty for a diagram with no `pool` lines). */
    readonly pools: readonly SwimPool[];
    /** Message flows (`~>`), between pools only. */
    readonly messages: readonly SwimMessage[];
    /** Phases in declaration order (empty for a 2-deep, phase-less diagram). */
    readonly phases: readonly SwimPhase[];
    readonly nodes: readonly SwimNode[];
    readonly edges: readonly SwimEdge[];
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error?: string | null;
}
/**
 * A laid-out band (lane or phase). Top-left origin (mirrors `LayoutGroup`),
 * NOT center origin.
 */
interface LayoutBand {
    readonly id: string;
    readonly label: string;
    /** Resolved hex color (lanes only); phases are neutral. */
    readonly color?: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /**
     * Thickness of the label gutter (left for lanes, top for phases, in LR;
     * transposed in TB). The renderer reserves this for the band label.
     */
    readonly headerSize: number;
    /**
     * Lanes inside a pool: where the lane sits in its pool's stack. The
     * renderer squares every corner that meets the pool band or a neighbour.
     */
    readonly inPool?: {
        readonly first: boolean;
        readonly last: boolean;
    };
    readonly lineNumber: number;
}
interface SwimLayoutNode {
    readonly id: string;
    readonly label: string;
    readonly shape: SwimShape;
    readonly event: SwimEvent;
    readonly lane: string;
    readonly phase?: string;
    readonly color?: string;
    readonly tags: Readonly<Record<string, string>>;
    readonly taskType?: SwimTaskType;
    /** Set on `terminal` nodes. */
    readonly eventPosition?: SwimEventPosition;
    readonly boundaryOf?: string;
    /** Center coordinates. */
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly lineNumber: number;
}
interface SwimLayoutEdge {
    readonly source: string;
    readonly target: string;
    readonly label?: string;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    /** True for a routed loop / back-edge (drawn dashed). */
    readonly back: boolean;
    readonly lineNumber: number;
}
/** A laid-out `store:` / `data:` / `note:` attachment (center coordinates). */
interface SwimLayoutArtifact {
    readonly id: string;
    readonly kind: SwimArtifactKind;
    readonly label: string;
    /** The label wrapped to lines (a note's text; a store's or data object's caption). */
    readonly lines: readonly string[];
    /** Host node id. */
    readonly host: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** The dotted association line, host edge → artifact edge. */
    readonly link: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    readonly lineNumber: number;
}
/** A laid-out message flow (`~>`). */
interface SwimLayoutMessage {
    readonly source: string;
    readonly target: string;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    readonly lineNumber: number;
}
/**
 * A laid-out pool. Top-left origin. `headerSize` is the name band (left in
 * LR, top in TB); a collapsed pool (no lanes) is one thin bar.
 */
interface LayoutPool extends LayoutBand {
    readonly collapsed: boolean;
}
interface SwimlaneLayoutResult {
    readonly nodes: readonly SwimLayoutNode[];
    readonly edges: readonly SwimLayoutEdge[];
    readonly messages: readonly SwimLayoutMessage[];
    readonly artifacts: readonly SwimLayoutArtifact[];
    readonly pools: readonly LayoutPool[];
    readonly lanes: readonly LayoutBand[];
    readonly phases: readonly LayoutBand[];
    readonly width: number;
    readonly height: number;
}

declare function parseSwimlane(content: string, palette?: PaletteColors): ParsedSwimlane;

declare function layoutSwimlane(parsed: ParsedSwimlane): SwimlaneLayoutResult;

interface SwimlaneRenderOptions {
    exportDims?: {
        width: number;
        height: number;
    };
    activeTagGroup?: string | null;
    exportMode?: boolean;
}
declare function renderSwimlaneForExport(container: HTMLElement, parsed: ParsedSwimlane, layout: SwimlaneLayoutResult, palette: PaletteColors, isDark: boolean, opts?: SwimlaneRenderOptions): void;

/** Recognized sex values (drives node color). `unknown` = no `sex:` key. */
type FamilySex = 'm' | 'f' | 'unknown';
/**
 * A person — identity is the normalized name. Declared standalone (with full
 * metadata) or first seen inside a union / as a child; later mentions merge
 * into the same person. Metadata lives ONLY on person lines (never per-side on
 * a union line — that form is unsupported).
 */
interface FamilyPerson {
    /** Canonical (display) name — globally unique after name-normalization. */
    readonly id: string;
    readonly label: string;
    /** Resolved from the `sex:` key (`unknown` when unset). */
    readonly sex: FamilySex;
    /** Fixed-key metadata in declaration order (b, d, bp, dp, occupation, …). */
    readonly metadata: Readonly<Record<string, string>>;
    /** Explicit trailing/inline color (raw recognized name), if any — overrides sex color. */
    readonly color?: string;
    /** Tag-group values applied to this person (`{ concern: 'royal' }`). */
    readonly tagMetadata: Readonly<Record<string, string>>;
    /** True when this person is an anonymous `?` placeholder (unmerged, muted card). */
    readonly placeholder?: boolean;
    readonly lineNumber: number;
}
/** One child of a union / single parent. */
interface FamilyChild {
    /** Person id of the child. */
    readonly personId: string;
    /** True when the child line carried the bare `adopted` token (dashed edge). */
    readonly adopted: boolean;
}
/**
 * A union — a couple (1 or 2 parents) whose children are declared indented
 * beneath. A single parent is a union with exactly one parent. `metadata.m`
 * holds the marriage year (there is NO separate `marriageYear` field).
 */
interface FamilyUnion {
    /** Stable synthetic id (declaration order). */
    readonly id: string;
    /** 1–2 parent person ids. */
    readonly parents: readonly string[];
    /** Union-level metadata — only `m` (marriage year) is recognized. */
    readonly metadata: Readonly<Record<string, string>>;
    readonly children: readonly FamilyChild[];
    /** True when the union line carried the bare `divorced` token (dashed bar). */
    readonly divorced?: boolean;
    readonly lineNumber: number;
}
interface ParsedFamily {
    readonly title?: string;
    readonly titleLineNumber?: number;
    /** Persons keyed by normalized id, in first-seen declaration order via `.values()`. */
    readonly persons: ReadonlyMap<string, FamilyPerson>;
    readonly unions: readonly FamilyUnion[];
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** Set (fatal) on an ancestry cycle — the renderer bails before layout. */
    readonly error?: string | null;
}
/** A laid-out person card. Top-left origin (mirrors org's `LayoutNode`). */
interface FamilyLayoutNode {
    readonly id: string;
    readonly label: string;
    readonly sex: FamilySex;
    readonly metadata: Readonly<Record<string, string>>;
    readonly color?: string;
    readonly tagMetadata: Readonly<Record<string, string>>;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Assigned generation row (0 = top). */
    readonly row: number;
    /** Anonymous `?` placeholder — renderer draws a faint, solid-bordered, name-only card. */
    readonly placeholder?: boolean;
    /** Outside the `highlight` person's bloodline — renderer draws it faded. */
    readonly dimmed?: boolean;
    readonly lineNumber: number;
}
/** A horizontal marriage bar joining two spouse cards on one row. */
interface FamilyMarriageBar {
    readonly unionId: string;
    /** Bar endpoints (always horizontal — spouses share a row). */
    readonly x1: number;
    readonly x2: number;
    readonly y: number;
    /** Midpoint (child bus drops from here). */
    readonly midX: number;
    /** Center of the visible gap between the cards — where the `m.` label sits
     * (offset from midX when the two cards differ in width, so the label never
     * tucks under the wider card). */
    readonly labelX: number;
    /** Marriage year (`metadata.m`), if any — drawn at the label position. */
    readonly year?: string;
    /** Dissolved union (`divorced` token) — renderer draws a dashed bar. */
    readonly divorced?: boolean;
    /** Outside the `highlight` bloodline — renderer draws it faded. */
    readonly dimmed?: boolean;
    readonly lineNumber: number;
}
/** A child drop edge (org bus-edge pattern: trunk + bar + per-child drops). */
interface FamilyChildEdge {
    readonly unionId: string;
    readonly childId: string;
    /** Polyline points from the union anchor to the child card top. */
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    /** Adopted children render a dashed drop. */
    readonly adopted: boolean;
    /** Outside the `highlight` bloodline — renderer draws it faded. */
    readonly dimmed?: boolean;
}
/** A collapsed ancestor shown as a small labeled dot above the focused card. */
interface FamilyAncestorDot {
    readonly id: string;
    readonly label: string;
    readonly sex: FamilySex;
    readonly color?: string;
    readonly x: number;
    readonly y: number;
}
interface FamilyLayoutResult {
    readonly nodes: readonly FamilyLayoutNode[];
    readonly bars: readonly FamilyMarriageBar[];
    readonly edges: readonly FamilyChildEdge[];
    /** Focus mode: the focused person's parents, drawn as dots above their card. */
    readonly ancestors: readonly FamilyAncestorDot[];
    /** Top-center of the focused card, for the ancestor-trail connector. */
    readonly focusAnchor?: {
        readonly x: number;
        readonly y: number;
    };
    /** Per-occupied-row bands (for the `generations` gutter labels). */
    readonly rows: readonly {
        readonly row: number;
        readonly y: number;
        readonly height: number;
    }[];
    readonly width: number;
    readonly height: number;
}

declare function parseFamily(content: string, palette?: PaletteColors): ParsedFamily;

declare function layoutFamily(parsed: ParsedFamily, focusId?: string | null): FamilyLayoutResult;

interface FamilyRenderOptions {
    exportDims?: {
        width: number;
        height: number;
    };
    /**
     * App-preview display size (px). When set, the diagram is scaled to fit while
     * the title + legend stay at NATIVE size (always legible). Omit for export.
     */
    fit?: {
        width: number;
        height: number;
    };
    activeTagGroup?: string | null;
    exportMode?: boolean;
}
declare function renderFamilyForExport(container: HTMLElement, parsed: ParsedFamily, layout: FamilyLayoutResult, palette: PaletteColors, isDark: boolean, opts?: FamilyRenderOptions): void;
/** App-preview entry: scales the diagram to fit the container. */
declare function renderFamily(container: HTMLElement, parsed: ParsedFamily, layout: FamilyLayoutResult, palette: PaletteColors, isDark: boolean, opts?: FamilyRenderOptions): void;

interface SitemapNode {
    readonly id: string;
    readonly label: string;
    readonly metadata: Readonly<Record<string, string>>;
    readonly children: readonly SitemapNode[];
    readonly parentId: string | null;
    readonly description?: readonly string[];
    /** True for [Group Name] container nodes */
    readonly isContainer: boolean;
    readonly lineNumber: number;
    readonly color?: string;
    /**
     * Folded by source — the bare trailing `collapsed` flag on the
     * page/container. Absent = no marker.
     */
    readonly collapsed?: boolean;
    /**
     * `[Group] steps` (#1861): the group's pages come in source order and draw
     * as a numbered row joined by bold arrows. Containers only.
     */
    readonly steps?: boolean;
    /**
     * Bare trailing `global` flag (#2564): every page links here (Logout, an
     * account bar). Drawn in the "On every page" box, apart from the tree.
     */
    readonly global?: boolean;
}
interface SitemapEdge {
    readonly sourceId: string;
    readonly targetId: string;
    readonly label?: string;
    readonly lineNumber: number;
}
type SitemapDirection = 'TB' | 'LR';
interface ParsedSitemap {
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly direction: SitemapDirection;
    /** Top-level nodes (roots of the hierarchy) */
    readonly roots: readonly SitemapNode[];
    /** All cross-link edges */
    readonly edges: readonly SitemapEdge[];
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

/**
 * Returns true if content looks like a sitemap diagram.
 * Heuristic: has `->` arrows AND `[Group]` containers but does NOT have
 * flowchart shape delimiters ((...), <...>, /.../) adjacent to arrows.
 */
declare function looksLikeSitemap(content: string): boolean;
declare function parseSitemap(content: string, palette?: PaletteColors): ParsedSitemap;

interface SitemapLayoutNode {
    readonly id: string;
    readonly label: string;
    readonly metadata: Readonly<Record<string, string>>;
    /** Original (unfiltered) metadata for tag-based coloring and hover dimming */
    readonly tagMetadata: Readonly<Record<string, string>>;
    readonly description?: readonly string[];
    readonly isContainer: boolean;
    readonly lineNumber: number;
    readonly color?: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Count of hidden descendants when collapsed */
    readonly hiddenCount?: number;
    /** True if node has children (expanded or collapsed) — drives toggle UI */
    readonly hasChildren?: boolean;
    /**
     * Set on a group drawn as a box around its pages (#2554): the height of its
     * title band. `height` is then the whole box.
     */
    readonly headerHeight?: number;
    /** 1-based position inside a `steps` group (#1861) */
    readonly step?: number;
    /**
     * Ids a hover on this card lights (#2312): itself, both ends of every drawn
     * edge touching it, and its drawn children (a section or root lights the
     * pages under it).
     */
    readonly neighbors: readonly string[];
}
interface SitemapLayoutEdge {
    readonly sourceId: string;
    readonly targetId: string;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    readonly label?: string;
    readonly lineNumber: number;
    /**
     * What drew the line (#1861): `tree` is indentation (grey elbow, no head),
     * `step` joins consecutive pages of a `steps` group (bold, arrow), `link`
     * is a written `-label->` arrow (thin dashed curve over the tree).
     */
    readonly kind: 'tree' | 'step' | 'link';
}
interface SitemapLegendEntry {
    readonly value: string;
    readonly color: string;
}
interface SitemapLegendGroup {
    readonly name: string;
    readonly alias?: string;
    readonly entries: readonly SitemapLegendEntry[];
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly minifiedWidth: number;
    readonly minifiedHeight: number;
}
interface SitemapLayoutResult {
    readonly nodes: readonly SitemapLayoutNode[];
    readonly edges: readonly SitemapLayoutEdge[];
    readonly legend: readonly SitemapLegendGroup[];
    readonly width: number;
    readonly height: number;
}
declare function layoutSitemap(parsed: ParsedSitemap, hiddenCounts?: Map<string, number>, activeTagGroup?: string | null, hiddenAttributes?: Set<string>, expandAllLegend?: boolean): SitemapLayoutResult;

declare function renderSitemap(container: HTMLDivElement, parsed: ParsedSitemap, layout: SitemapLayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, activeTagGroup?: string | null, _hiddenAttributes?: Set<string>, exportMode?: boolean): void;
declare function renderSitemapForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette?: PaletteColors): Promise<string>;

interface CollapsedSitemapResult {
    /** ParsedSitemap with collapsed subtrees pruned (deep-cloned, never mutates original) */
    parsed: ParsedSitemap;
    /** nodeId → count of hidden descendants */
    hiddenCounts: Map<string, number>;
}
/**
 * The ids of every page and container the SOURCE marks collapsed (bare
 * `collapsed` flag), optionally unioned with an
 * interactive set (share link `viewState.cg`, or the app's runtime set).
 * Sitemap analogue of `unionCollapsedOrgNodes`. The static export calls it;
 * the app seeds its runtime set from `unionCollapsedSitemapNodes(parsed)`.
 */
declare function unionCollapsedSitemapNodes(parsed: ParsedSitemap, interactive?: readonly string[]): Set<string>;
declare function collapseSitemapTree(original: ParsedSitemap, collapsedIds: Set<string>): CollapsedSitemapResult;

/** Namespaced behavior property keys recognized by the parser. */
type InfraBehaviorKey = 'cache-hit' | 'firewall-block' | 'ratelimit-rps' | 'latency-ms' | 'uptime' | 'instances' | 'max-rps' | 'cb-error-threshold' | 'cb-latency-threshold-ms' | 'timeout-ms' | 'retries' | 'concurrency' | 'duration-ms' | 'cold-start-ms' | 'buffer' | 'drain-rate' | 'retention-hours' | 'partitions';
/**
 * All recognized property keys (behavior + structural). Derived from the
 * single-source directives registry — do NOT re-list literals here.
 */
declare const INFRA_BEHAVIOR_KEYS: ReadonlySet<string>;
interface InfraProperty {
    readonly key: string;
    readonly value: string | number;
    readonly lineNumber: number;
}
interface InfraNode {
    readonly id: string;
    readonly label: string;
    readonly properties: readonly InfraProperty[];
    readonly groupId: string | null;
    readonly tags: Readonly<Record<string, string>>;
    readonly isEdge: boolean;
    readonly description?: readonly string[];
    readonly lineNumber: number;
}
interface InfraEdge {
    readonly sourceId: string;
    readonly targetId: string;
    readonly label: string;
    readonly async: boolean;
    readonly split: number | null;
    readonly fanout: number | null;
    /** `timeout-ms: N` on this connection; overrides the source node's `timeout-ms`. Always null on async edges. */
    readonly timeoutMs?: number | null;
    /** `retries: N` on this connection; overrides the source node's `retries`. Always null on async edges. */
    readonly retries?: number | null;
    readonly lineNumber: number;
}
interface InfraGroup {
    readonly id: string;
    readonly label: string;
    /** Number of instances (or auto-scaling range "N-M") of this group as a unit. */
    readonly instances?: number | string;
    /** Whether this group should be collapsed by default in the source. */
    readonly collapsed?: boolean;
    /** Pipe metadata on the group header, cascaded to children. */
    readonly metadata?: Readonly<Record<string, string>>;
    /** The colour word after `]`, as a name resolved at render (§1.8, #3470).
     *  The active tag group's value wins over it. */
    readonly color?: string;
    readonly lineNumber: number;
}
interface InfraTagValue {
    readonly name: string;
    readonly color?: string;
    /** Drawing treatments (#2965), drawn only while the group is active. */
    readonly treatments?: readonly TagTreatment[];
}
interface InfraTagGroup {
    readonly name: string;
    readonly alias: string | null;
    readonly values: readonly InfraTagValue[];
    /** Value of the entry marked `default` (nodes without this tag get it automatically). */
    readonly defaultValue?: string;
    readonly lineNumber: number;
}
interface ParsedInfra {
    readonly type: 'infra';
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly direction: 'LR' | 'TB';
    readonly nodes: readonly InfraNode[];
    readonly edges: readonly InfraEdge[];
    readonly groups: readonly InfraGroup[];
    readonly tagGroups: readonly InfraTagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** `highlight …` story-view directive (#2041). */
    readonly emphasis?: EmphasisDirective;
    readonly error: string | null;
}
interface InfraComputeParams {
    rps?: number;
    instanceOverrides?: Record<string, number>;
    /** Per-node property overrides: nodeId -> { propertyKey: numericValue }. */
    propertyOverrides?: Record<string, Record<string, number>>;
    /** Set of group IDs that should be treated as collapsed (virtual nodes). */
    collapsedGroups?: Set<string>;
}
type InfraCbState = 'closed' | 'open' | 'half-open';
interface ComputedInfraNode {
    id: string;
    label: string;
    groupId: string | null;
    isEdge: boolean;
    computedRps: number;
    overloaded: boolean;
    /** True when inbound RPS exceeds the node's ratelimit-rps and traffic is being shed. */
    rateLimited: boolean;
    /** Cumulative latency from edge to this node (ms). */
    computedLatencyMs: number;
    /** Latency percentiles from this node through all downstream paths (ms). */
    computedLatencyPercentiles: InfraLatencyPercentiles;
    /** Component uptime (product of uptimes along path, 0-1). */
    computedUptime: number;
    /** Local availability at this node (0-1), factoring in uptime, overload shed, and rate-limit reject. */
    computedAvailability: number;
    /** Availability percentiles through all downstream paths from this node (0-1 fractions). */
    computedAvailabilityPercentiles: InfraAvailabilityPercentiles;
    /** Circuit breaker state. */
    computedCbState: InfraCbState;
    /** Computed instance count for auto-scaling (min-max) ranges. */
    computedInstances: number;
    /** For serverless nodes: estimated concurrent invocations (Little's Law: RPS × duration_ms / 1000). */
    computedConcurrentInvocations: number;
    /** For collapsed group virtual nodes: worst health state of any child.
     *  'overloaded' > 'warning' > 'normal'. Undefined for regular nodes. */
    childHealthState?: 'normal' | 'warning' | 'overloaded';
    /** Queue metrics — only present when buffer property exists. */
    queueMetrics?: {
        /** Messages per second filling the buffer (inbound - drain-rate, clamped to 0). */
        fillRate: number;
        /** Seconds until buffer overflow at sustained fill rate. Infinity if not filling. */
        timeToOverflow: number;
        /** Queue wait time in ms (pending_messages / drain_rate * 1000). */
        waitTimeMs: number;
    };
    properties: InfraProperty[];
    tags: Record<string, string>;
    description?: string[];
    lineNumber: number;
}
interface ComputedInfraEdge {
    sourceId: string;
    targetId: string;
    label: string;
    async: boolean;
    computedRps: number;
    split: number;
    fanout: number | null;
    /** Timeout that applies to this connection (edge value, else the source node's), or null. */
    timeoutMs: number | null;
    /** Retries that apply to this connection (edge value, else the source node's); 0 when unset. */
    retries: number;
    /** Requests per second whose first attempt timed out on this connection. 0 when none. */
    timedOutRps: number;
    lineNumber: number;
}
interface InfraDiagnostic {
    type: 'SPLIT_SUM' | 'CYCLE' | 'OVERLOAD' | 'RATE_LIMITED' | 'ORPHAN' | 'SYNTAX' | 'UPTIME' | 'TIMEOUT';
    line: number;
    message: string;
}
interface InfraLatencyPercentiles {
    p50: number;
    p90: number;
    p99: number;
}
interface InfraAvailabilityPercentiles {
    p50: number;
    p90: number;
    p99: number;
}
interface ComputedInfraModel {
    nodes: ComputedInfraNode[];
    edges: ComputedInfraEdge[];
    groups: InfraGroup[];
    tagGroups: InfraTagGroup[];
    title: string | null;
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    frame?: ChartFrame;
    /** `highlight …` story-view directive (#2041). */
    emphasis?: EmphasisDirective;
    direction: 'LR' | 'TB';
    /** Diagram-level options (e.g., default-latency-ms, default-uptime). */
    options: Record<string, string>;
    /** Latency percentiles at the edge entry point (weighted by traffic probability). */
    edgeLatency: InfraLatencyPercentiles;
    /** System uptime at edge (weighted average across all paths). */
    systemUptime: number;
    /** System availability at edge (weighted average of compound availability across all paths). */
    systemAvailability: number;
    diagnostics: InfraDiagnostic[];
}

declare function parseInfra(content: string): ParsedInfra;

declare function extractSymbols(docText: string): DiagramSymbols;

declare function computeInfra(parsed: ParsedInfra, params?: InfraComputeParams): ComputedInfraModel;

declare function validateInfra(parsed: ParsedInfra): InfraDiagnostic[];
/**
 * Validate computed model (post-computation warnings).
 * Call after computeInfra() to get uptime/SLA warnings.
 */
declare function validateComputed(computed: ComputedInfraModel): InfraDiagnostic[];

interface InfraLayoutNode {
    readonly id: string;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly computedRps: number;
    readonly overloaded: boolean;
    readonly rateLimited: boolean;
    readonly isEdge: boolean;
    readonly groupId: string | null;
    readonly computedLatencyMs: number;
    readonly computedLatencyPercentiles: ComputedInfraNode['computedLatencyPercentiles'];
    readonly computedUptime: number;
    readonly computedAvailability: number;
    readonly computedAvailabilityPercentiles: ComputedInfraNode['computedAvailabilityPercentiles'];
    readonly computedInstances: number;
    readonly computedConcurrentInvocations: number;
    readonly computedCbState: ComputedInfraNode['computedCbState'];
    readonly childHealthState?: ComputedInfraNode['childHealthState'];
    readonly properties: ComputedInfraNode['properties'];
    readonly queueMetrics?: ComputedInfraNode['queueMetrics'];
    readonly tags: Readonly<Record<string, string>>;
    readonly description?: readonly string[];
    readonly lineNumber: number;
}
interface InfraLayoutEdge {
    readonly sourceId: string;
    readonly targetId: string;
    readonly label: string;
    readonly async: boolean;
    readonly computedRps: number;
    readonly split: number;
    readonly fanout: number | null;
    /** First attempts that timed out on this connection (rps); 0 when none. */
    readonly timedOutRps?: number;
    /** Retries that apply to this connection; 0 when none. */
    readonly retries?: number;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
    readonly lineNumber: number;
}
interface InfraLayoutGroup {
    readonly id: string;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly instances?: number | string;
    /** The group's own tag metadata, carried through so the renderer can tint
     *  the frame without reaching back into the parse result (#585). */
    readonly metadata?: Readonly<Record<string, string>>;
    /** The colour word on the `[Group]` line, as a name (§1.8, #3470). */
    readonly color?: string;
    readonly lineNumber: number;
}
interface InfraLayoutResult {
    readonly nodes: readonly InfraLayoutNode[];
    readonly edges: readonly InfraLayoutEdge[];
    readonly groups: readonly InfraLayoutGroup[];
    /** Diagram-level options (e.g., default-latency-ms, default-uptime). */
    readonly options: Readonly<Record<string, string>>;
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** `highlight …` story-view directive (#2041). */
    readonly emphasis?: EmphasisDirective;
    readonly direction: 'LR' | 'TB';
    readonly width: number;
    readonly height: number;
}
declare function layoutInfra(computed: ComputedInfraModel, expandedNodeIds?: Set<string> | null, collapsedNodes?: Set<string> | null): InfraLayoutResult;

/** Semantic palette slot a role's badge is painted from. */
type RoleColorToken = keyof PaletteColors['colors'];
interface InfraRole {
    name: string;
    /**
     * Palette slot, NOT a hex. These were eight raw Tailwind hues until
     * 2026-08-28, so a role dot kept its own colours under every palette and
     * in dark mode. The renderer resolves the token against the live palette.
     */
    colorToken: RoleColorToken;
}
/**
 * Infer roles from a component's properties.
 * A component can have multiple roles (e.g., Cache + Rate Limiter).
 */
declare function inferRoles(properties: InfraProperty[]): InfraRole[];
/**
 * Collect all unique roles present in the diagram (for legend).
 */
declare function collectDiagramRoles(allProperties: InfraProperty[][]): InfraRole[];

interface InfraLegendEntry {
    value: string;
    color: string;
    treatments?: NonNullable<InfraTagValue['treatments']>;
    /** For role: kebab-case role name. For tag: lowercase tag value. */
    key: string;
}
interface InfraLegendGroup {
    name: string;
    type: 'role' | 'tag';
    /** For tag groups: the key used in data-tag-* attributes (alias or name). */
    tagKey?: string;
    entries: InfraLegendEntry[];
    width: number;
    minifiedWidth: number;
}
/** Build legend groups from roles + tags. */
declare function computeInfraLegendGroups(nodes: readonly InfraLayoutNode[], tagGroups: readonly InfraTagGroup[], palette: PaletteColors, edges?: readonly InfraLayoutEdge[]): InfraLegendGroup[];
interface InfraPlaybackState {
    expanded: boolean;
    paused: boolean;
    speed: number;
    speedOptions: readonly number[];
}
declare function renderInfra(container: HTMLDivElement, layout: InfraLayoutResult, palette: PaletteColors, isDark: boolean, title: string | null, titleLineNumber: number | null, tagGroups?: readonly InfraTagGroup[], activeGroup?: string | null, animate?: boolean, playback?: InfraPlaybackState | null, expandedNodeIds?: Set<string> | null, exportMode?: boolean, collapsedNodes?: Set<string> | null, 
/** When 'app', the playback pill is suppressed and a controls row + anchor are
 *  reserved for the app overlay strip (play/pause + speed live there). */
controlsHost?: 'app' | 'inline'): void;
declare function parseAndLayoutInfra(content: string): {
    parsed: ParsedInfra;
    computed: null;
    layout: null;
} | {
    parsed: ParsedInfra;
    computed: ComputedInfraModel;
    layout: InfraLayoutResult;
};

/** Calendar units: d (days), w (weeks), m (months), q (quarters), y (years), h (hours), min (minutes). bd = business days. s = sprints. */
type DurationUnit = 'd' | 'bd' | 'w' | 'm' | 'q' | 'y' | 'h' | 'min' | 's';
interface Duration {
    amount: number;
    unit: DurationUnit;
}
interface Offset {
    duration: Duration;
    direction: 1 | -1;
}
interface GanttDependency {
    readonly targetName: string;
    readonly offset?: Offset;
    readonly lineNumber: number;
}
interface GanttTask {
    readonly id: string;
    readonly label: string;
    readonly duration: Duration | null;
    readonly explicitStart?: string;
    readonly uncertain: boolean;
    readonly progress: number | null;
    readonly offset?: Offset;
    readonly isDefinition: boolean;
    readonly dependencies: readonly GanttDependency[];
    readonly metadata: Readonly<Record<string, string>>;
    readonly lineNumber: number;
    readonly groupPath: readonly string[];
    readonly comment?: string;
}
interface GanttGroup {
    readonly name: string;
    readonly color: string | null;
    readonly metadata: Readonly<Record<string, string>>;
    readonly offset?: Offset;
    readonly collapsed?: boolean;
    readonly lineNumber: number;
    readonly children: readonly GanttNode[];
}
interface GanttParallelBlock {
    readonly kind: 'parallel';
    readonly lineNumber: number;
    readonly children: readonly GanttNode[];
}
/** A node in the gantt tree: either a task, group, or parallel block. */
type GanttNode = ({
    kind: 'task';
} & GanttTask) | ({
    kind: 'group';
} & GanttGroup) | GanttParallelBlock;
type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
interface HolidayDate {
    readonly date: string;
    readonly label: string;
    readonly lineNumber: number;
}
interface HolidayRange {
    readonly startDate: string;
    readonly endDate: string;
    readonly label: string;
    readonly lineNumber: number;
}
interface GanttHolidays {
    readonly dates: readonly HolidayDate[];
    readonly ranges: readonly HolidayRange[];
    readonly workweek: readonly Weekday[];
}
interface GanttEra {
    readonly startDate: string;
    readonly endDate: string;
    readonly label: string;
    readonly color: string | null;
    readonly lineNumber: number;
    readonly offsetStart?: Offset;
    readonly offsetEnd?: Offset;
    /** Start endpoint as written when it may name a task or `[Group]` (#2373). */
    readonly startRef?: string;
    /** End endpoint plus label as written, when it may name a task or `[Group]`. */
    readonly endRef?: string;
    /** Exact resolved instants, set when an endpoint named a task or group. */
    readonly startAt?: Date;
    readonly endAt?: Date;
}
interface GanttMarker {
    readonly date: string;
    readonly label: string;
    readonly color: string | null;
    readonly lineNumber: number;
    readonly offsetDate?: Offset;
    /** Name plus label as written, when the marker may name a task or `[Group]` (#2407). */
    readonly ref?: string;
    /** Exact resolved instant, set when the marker named a task or group. */
    readonly at?: Date;
}
interface GanttOptions {
    start: string | null;
    title: string | null;
    titleLineNumber: number | null;
    /** `now-marker <value>` (#2816), or null when absent: no mark. */
    nowMarker: NowMarker | null;
    criticalPath: boolean;
    dependencies: boolean;
    sort: 'default' | 'tag';
    defaultSwimlaneGroup: string | null;
    activeTag: string | null;
    /** Line numbers for option/block keywords — maps key to source line */
    optionLineNumbers: Record<string, number>;
    holidaysLineNumber: number | null;
    sprintLength: Duration | null;
    sprintNumber: number | null;
    sprintStart: string | null;
    sprintMode: 'auto' | 'explicit' | null;
    /** When true, render bars at full intent saturation instead of the canonical 25% tint. */
    /** §1.9 fill family; undefined ⇒ canonical 25% tint. */
    fillMode: 'solid' | 'outline' | undefined;
    /** When true, the renderer suppresses the chart banner title. */
    noTitle: boolean;
    /** §1.9 `no-legend` — suppress the tag legend and collapse its reserved band. */
    noLegend: boolean;
    /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
    legendInline?: boolean;
}
interface ParsedGantt {
    readonly nodes: readonly GanttNode[];
    readonly holidays: GanttHolidays;
    readonly tagGroups: readonly TagGroup[];
    readonly eras: readonly GanttEra[];
    readonly markers: readonly GanttMarker[];
    readonly options: GanttOptions;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
    readonly syntaxMode: 'new' | 'legacy';
}
interface ResolvedTask {
    task: GanttTask;
    startDate: Date;
    endDate: Date;
    isCriticalPath: boolean;
    isUncertain: boolean;
    isMilestone: boolean;
    groupPath: string[];
    effectiveMetadata: Record<string, string>;
}
interface ResolvedGroup$1 {
    name: string;
    color: string | null;
    metadata: Record<string, string>;
    startDate: Date;
    endDate: Date;
    progress: number | null;
    lineNumber: number;
    depth: number;
    collapsed?: boolean;
}
interface ResolvedSprint {
    number: number;
    startDate: Date;
    endDate: Date;
}
interface ResolvedSchedule {
    tasks: ResolvedTask[];
    groups: ResolvedGroup$1[];
    startDate: Date;
    endDate: Date;
    holidays: GanttHolidays;
    tagGroups: TagGroup[];
    eras: GanttEra[];
    markers: GanttMarker[];
    sprints: ResolvedSprint[];
    options: GanttOptions;
    diagnostics: DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    frame?: ChartFrame;
    error: string | null;
}

declare function parseGantt(content: string, palette?: PaletteColors): ParsedGantt;

declare function calculateSchedule(parsed: ParsedGantt): ResolvedSchedule;

interface GanttInteractiveOptions {
    onClickItem?: (lineNumber: number) => void;
    collapsedGroups?: Set<string>;
    onToggleGroup?: (groupName: string) => void;
    currentSwimlaneGroup?: string | null;
    onSwimlaneChange?: (group: string | null) => void;
    currentActiveGroup?: string | null;
    onActiveGroupChange?: (group: string | null) => void;
    collapsedLanes?: Set<string>;
    onToggleLane?: (laneName: string) => void;
    viewMode?: boolean;
    exportMode?: boolean;
    /**
     * Where the Critical Path / Dependencies controls are hosted. Default
     * `'inline'` draws the gear pill inside the SVG legend. `'app'` suppresses
     * the inline gear so the desktop app can surface the same toggles in its
     * unified ControlsStrip ("settings pull-down tab"); the toggle state is then
     * driven by `criticalPathActive`/`dependenciesActive` below (re-render on
     * change), matching every other ControlsStrip-hosted chart type.
     */
    controlsHost?: 'app' | 'inline';
    /**
     * The host scales the SVG to fit the container on both axes (the app's
     * preview pane). A chart taller than the container is laid out wider, to the
     * container's aspect ratio, so it fills the width instead of a centred column.
     */
    fitToContainer?: boolean;
    /** Initial Critical Path highlight state (used when `controlsHost` is `'app'`). */
    criticalPathActive?: boolean;
    /** Initial Dependencies-arrow visibility (used when `controlsHost` is `'app'`). */
    dependenciesActive?: boolean;
}
declare function renderGantt(container: HTMLDivElement, resolved: ResolvedSchedule, palette: PaletteColors, isDark: boolean, options?: GanttInteractiveOptions, exportDims?: D3ExportDimensions): void;
type GroupRow = {
    type: 'group';
    group: ResolvedGroup$1;
};
type TaskRow = {
    type: 'task';
    task: ResolvedTask;
};
type LaneHeaderRow = {
    type: 'lane-header';
    laneName: string;
    laneColor: string;
    aggregateProgress: number | null;
    tagKey: string;
    isCollapsed: boolean;
    laneStartDate: Date | null;
    laneEndDate: Date | null;
};
type Row = GroupRow | TaskRow | LaneHeaderRow;

declare function buildTagLaneRowList(resolved: ResolvedSchedule, swimlaneGroup: string, collapsedLanes?: Set<string>): Row[] | null;

interface ResolverMatch {
    task: GanttTask;
}
interface ResolverError {
    kind: 'not_found' | 'ambiguous';
    message: string;
    /** A bare `Group.Task`: the bracketed rewrite to suggest (decision #110). */
    fix?: string;
}
type ResolverResult = ResolverMatch | ResolverError;
/**
 * Collect all tasks from a tree of GanttNodes, annotating each with its
 * fully qualified group path (e.g., ["Backend", "API"]).
 */
declare function collectTasks(nodes: readonly GanttNode[]): GanttTask[];
declare function resolveTaskName(name: string, allTasks: GanttTask[]): ResolverResult;

/**
 * A three-point duration estimate. Each component is a parsed
 * `Duration { amount, unit }` so mixed units (`1w 2w 3m`) are
 * preserved; the analyzer normalizes to `options.timeUnit` for
 * arithmetic.
 */
interface DurationEstimate {
    o: Duration;
    m: Duration;
    p: Duration;
    /**
     * When true, only an M token was given on the source line and the
     * analyzer must expand O/P from confidence factors. When false, the
     * user wrote an explicit O M P triple (even when all three values
     * are equal — zero-variance is a valid, deterministic estimate).
     */
    mOnly: boolean;
}
/**
 * Per-activity layout-overrides shape — the diagrammo-app holds expansion
 * state in its own store and passes overrides to `relayoutPert`.
 */
type LayoutOverrides = Record<string, {
    width: number;
    height: number;
}>;

/** Layout direction. `LR` is the default; `TB` for tall chains. */
type PertDirection = 'LR' | 'TB';
/** `node-detail` directive value. */
type NodeDetail = 'compact' | 'full';
/**
 * Project schedule anchor. Mutually-exclusive at parse time:
 *   - `forward`  — `start-date YYYY-MM-DD` anchors source-activity ES.
 *   - `backward` — `end-date YYYY-MM-DD` anchors sink-activity LF.
 *   - `null`     — no anchor; ES/EF/LS/LF render as numeric offsets.
 */
type Anchor = {
    kind: 'forward';
    date: string;
} | {
    kind: 'backward';
    date: string;
} | null;
/** Diagram-level options collected by the parser. */
interface PertOptions {
    /** Time unit for μ/σ/ES/EF formatting and M-only heuristics. */
    timeUnit: Duration['unit'];
    /** `direction` directive. Defaults to `LR`. */
    direction: PertDirection;
    /** `node-detail` directive. Defaults to `compact`. */
    nodeDetail: NodeDetail;
    /**
     * Global confidence used to fill O/P from M-only durations.
     * Stored verbatim — analyzer applies `resolveConfidence()` to expand
     * named levels (`high`/`medium`/`low`) or `O/P` factor pairs.
     */
    confidence: string;
    /** Monte-Carlo trials for the canonical run (default 10000). */
    trials: number;
    /** Monte-Carlo seed; deterministic across machines via mulberry32. */
    seed: number;
    /** Fast-MC trials for the live duration scrubber (default 300, floor 100). */
    scrubberTrials: number;
    /**
     * Date anchor — discriminated union enforces mutual exclusion.
     * `null` when no `start-date`/`end-date` directive was authored.
     */
    anchor: Anchor;
    /** When true, the renderer suppresses the diagram banner title. */
    noTitle?: boolean;
    /** §1.9 `no-legend` — suppress the tag legend and collapse its reserved band. */
    noLegend?: boolean;
    /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
    legendInline?: boolean;
    /**
     * §1.9 fill family — `fill-solid` renders node/group card fills at full intent
     * saturation instead of the canonical 25% tint (via `shapeFill`).
     */
    fillMode?: 'solid' | 'outline';
    /**
     * `no-analysis` directive — suppresses the analysis layer (tornado +
     * S-curve). The layer renders by default whenever Monte Carlo ran;
     * this bare flag turns it off (mirrors `no-title`). An explicit
     * `viewState.an` (desktop-app toggle / share link) overrides it.
     */
    noAnalysis?: boolean;
    /**
     * `active-tag <name>` directive — selects which declared tag group
     * drives node fill via `resolveTagColor()`. `'none'` (case-insensitive)
     * suppresses tag coloring; `undefined` lets `resolveActiveTagGroup()`
     * auto-activate the first declared group.
     */
    activeTag?: string;
    /**
     * Sprint mode (mirrors Gantt's surface). Activated automatically when
     * `time-unit sprint` is set, or explicitly when any `sprint-*` directive
     * appears. Schedule cells render as `S<n>` instead of numeric offsets
     * or ISO dates.
     */
    sprintLength: Duration | null;
    sprintNumber: number | null;
    sprintStart: string | null;
    sprintMode: 'auto' | 'explicit' | null;
    /**
     * "Today" baked in at parse time (ISO YYYY-MM-DD). Same source as
     * `start-date now`, captured for every parse regardless of whether
     * `now` was authored. The renderer reads it in `buildScurveData` to
     * flag past latest-safe starts in backward mode — a dashed reference
     * line with a `(past)` label. Nothing prints the captured date itself
     * since the Summary card was deleted (#455). Empty string when the
     * parser was given no `now` and no `start-date now` directive (legacy
     * fixtures pre-dating this field) — consumers treat empty as
     * "no today known" and skip past-flagging.
     */
    today: string;
}
/**
 * A PERT activity (node). Activities have either a three-point estimate,
 * an M-only estimate (parser fills O/P from confidence factors), or no
 * estimate at all (TBD — analyzer null-poisons descendants).
 */
interface PertActivity {
    /** Stable id — alias if `as` was given, otherwise normalized name. */
    readonly id: string;
    /** Human-readable label as written in source. */
    readonly name: string;
    /** Optional alias from `<name> <durs> as <id>`. */
    readonly alias?: string;
    /**
     * Activity duration estimate.
     * - `null` → TBD (no estimate); analyzer poisons descendants with `null`.
     */
    readonly duration: DurationEstimate | null;
    /**
     * Per-activity confidence override from pipe metadata (`| confidence: low`).
     * When unset, analyzer uses `options.confidence`.
     */
    readonly confidence?: string;
    /** Group id this activity belongs to (post-resolve). */
    readonly groupId?: string;
    /** Source line of the declaration site (1-based). */
    readonly lineNumber: number;
    /** True for `milestone <name>` primitives (zero-duration, diamond shape). */
    readonly isMilestone: boolean;
    /**
     * Resolved tag-group metadata from pipe-metadata aliases. Keys are
     * lowercased tag-group names (e.g. `priority`, `team`); values are the
     * authored tag entry names. Drives node fill via `resolveTagColor()`
     * when an `active-tag` group is set. Empty when no tag groups are
     * declared or the activity carried no tag metadata.
     */
    readonly tags?: Readonly<Record<string, string>>;
}
/**
 * Forward-style milestone shorthand. Stored as a `PertActivity` with
 * `isMilestone: true` and a zero-duration estimate, but kept here as a
 * distinct exported alias for callers that want to filter by kind.
 */
type PertMilestone = PertActivity & {
    isMilestone: true;
};
/**
 * Dependency type — defaults to FS (Finish-to-Start), the dominant case.
 * - FS: `B.ES ≥ A.EF + lag` (most edges)
 * - SS: `B.ES ≥ A.ES + lag` (parallel start)
 * - FF: `B.EF ≥ A.EF + lag` (synchronized finish)
 * - SF: `B.EF ≥ A.ES + lag` (rare; included for completeness)
 */
type EdgeType = 'FS' | 'SS' | 'FF' | 'SF';
/**
 * Directed dependency edge from `source` activity to `target`.
 * `type` defaults to FS, `lag` to null (zero offset). Lag amount may be
 * negative (a lead — predecessor and successor overlap).
 */
interface PertEdge {
    readonly source: string;
    readonly target: string;
    readonly lineNumber: number;
    readonly type: EdgeType;
    readonly lag: Duration | null;
}
/** Group declared via `[group-name] | metadata`. */
interface PertGroup {
    readonly id: string;
    readonly name: string;
    /** Activity ids belonging to this group, populated in Pass 2. */
    readonly activityIds: readonly string[];
    /** Whether the user authored the bare `collapsed` flag. */
    readonly collapsed: boolean;
    /** Source line of the `[group-name]` header (1-based). */
    readonly lineNumber: number;
    /** The trailing colour word, resolved (§1.8, #3470); a tag value wins. */
    readonly color?: string;
    /**
     * Resolved tag-group metadata for the cluster header — same shape as
     * `PertActivity.tags`. Currently informational; default-tag injection
     * skips groups (containers) so they appear "untagged" unless the user
     * authors an explicit value via pipe metadata.
     */
    readonly tags?: Readonly<Record<string, string>>;
    /**
     * Auto-detected group topology (Pass 2 result).
     * - `hammock`: single entry + single exit — collapses to a super-edge.
     * - `cluster`: multi-entry or multi-exit — collapses to a bounding rect.
     */
    readonly classification?: 'hammock' | 'cluster';
}
/** Output of `parsePert(content)`. */
interface ParsedPert {
    /** Optional title parsed from `pert <title>`. */
    readonly title: string | null;
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly options: PertOptions;
    readonly activities: readonly PertActivity[];
    readonly edges: readonly PertEdge[];
    readonly groups: readonly PertGroup[];
    /**
     * Tag groups declared at the top of the diagram (`tag Priority as p
     * High red, Low green`). Drive node fill via `resolveTagColor()`.
     * Empty when no `tag` blocks are declared.
     */
    readonly tagGroups: readonly TagGroup[];
    /**
     * Map alias-or-name → canonical activity id. Useful for the analyzer
     * and for editor autocomplete; also populated in Pass 2.
     */
    readonly idMap: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** First fatal error message; `null` when parse succeeded. */
    readonly error: string | null;
}
/**
 * Fully-resolved per-activity analysis output. ES/EF/LS/LF/slack are
 * `null` for any activity downstream of a TBD (poison-propagation per
 * AC2.3).
 */
interface ResolvedActivity {
    activity: PertActivity;
    /** Earliest start (forward pass). `null` if upstream TBD. */
    es: number | null;
    /** Earliest finish. */
    ef: number | null;
    /** Latest start (backward pass). */
    ls: number | null;
    /** Latest finish. */
    lf: number | null;
    /** Slack = LS − ES (or LF − EF). 0 = on critical path. `null` if poisoned. */
    slack: number | null;
    /** True iff the M-world critical path passes through this activity. */
    isCriticalPath: boolean;
    /** Resolved μ in `options.timeUnit` (numeric mean of o/m/p). */
    mu: number | null;
    /** Resolved σ in `options.timeUnit` (Beta-PERT std dev). */
    sigma: number | null;
    /**
     * Criticality index from Monte Carlo (0–1). `null` when MC is off or
     * when this activity is downstream of a TBD.
     */
    criticality: number | null;
    /**
     * True iff the source declared an explicit O/M/P triple. M-only,
     * TBD, and milestone activities all report `false`.
     */
    isAuthored: boolean;
}
/** Resolved hammock/cluster group. */
interface ResolvedGroup {
    group: PertGroup;
    /** Aggregate μ/σ along the group's internal critical path. */
    rolledMu: number | null;
    rolledSigma: number | null;
    /** Group entry/exit ids derived in Pass 2. */
    entries: string[];
    exits: string[];
    /**
     * Rolled-up schedule envelope across member activities.
     *   ES = min member.es
     *   EF = max member.ef
     *   LS = min member.ls
     *   LF = max member.lf
     *   slack = LS − ES
     *   criticality = max member.criticality (when MC is on)
     * Each is `null` when no member has a non-null value (e.g. all-TBD group).
     */
    es: number | null;
    ef: number | null;
    ls: number | null;
    lf: number | null;
    slack: number | null;
    criticality: number | null;
}
/**
 * Bare shape for a Monte-Carlo simulation result; Phase 2 fills it.
 * Keeping the shape exported in v1 means analyzer consumers don't break
 * when MC support lands.
 */
interface MonteCarloResult {
    /** Trials run (canonical or fast). */
    trials: number;
    /** Seed used for deterministic reproduction. */
    seed: number;
    /** Project-completion percentiles. */
    p50: number;
    p80: number;
    p95: number;
    /**
     * Central ~68% band — empirical equivalent of a ±1σ window. Used by
     * the S-curve to draw a "where the project most likely lands" shaded
     * region without assuming the finish-time distribution is normal.
     */
    p16: number;
    p84: number;
    /**
     * Empirical lower bound — minimum trial duration in canonical days.
     * Used by the S-curve to anchor its x-axis at the actually-observed
     * span rather than an analytical extrapolation. Backward-mode reads
     * this through `end_date − max` to land the left edge of the
     * candidate-start axis.
     */
    minDurationDays: number;
    /**
     * Empirical upper bound — maximum trial duration in canonical days.
     * Symmetric counterpart to `minDurationDays`. Backward-mode reads
     * this as the latest candidate start that still has a chance of
     * hitting the deadline.
     */
    maxDurationDays: number;
    /** Per-activity criticality index, keyed by activity id. */
    criticalityByActivity: Record<string, number>;
    /** Modal-longest-path tuple (activity ids). */
    modalCriticalPath: string[];
    /**
     * Per-activity tornado swings — how much the project end-date
     * moves when this activity comes in at its optimistic (O) or
     * pessimistic (P) extreme while every other activity stays at
     * its mean (μ). Sorted descending by total swing.
     *
     * `lowSwing` and `highSwing` are in canonical days (≥ 0).
     * Renderer converts to display unit.
     */
    tornadoSwings: TornadoSwing[];
}
/**
 * One row of a true two-sided tornado: the project end-date moves
 * lowSwing days earlier when the activity is at its optimistic
 * extreme, and highSwing days later when at its pessimistic extreme.
 * All other activities held at their μ.
 */
interface TornadoSwing {
    id: string;
    name: string;
    /** Days the project finishes EARLIER when this activity ≈ O. */
    lowSwing: number;
    /** Days the project finishes LATER when this activity ≈ P. */
    highSwing: number;
    /** Per-activity MC criticality index, used by the renderer for bar color. */
    criticality: number | null;
}
/**
 * Per-activity (O, M, P) in canonical days — the analyzer's
 * expanded-estimate cache, populated for every activity that has an
 * estimate (TBDs are omitted). Workers re-running Monte Carlo on an
 * already-resolved PERT can read this directly instead of re-parsing
 * + re-expanding from source.
 */
interface PertExpandedActivity {
    id: string;
    o: number;
    m: number;
    p: number;
}
interface ResolvedPert {
    options: PertOptions;
    /** The chart frame, copied from the parsed source (#1827). */
    frame?: ChartFrame;
    activities: ResolvedActivity[];
    edges: PertEdge[];
    groups: ResolvedGroup[];
    /**
     * Tag groups copied from the parsed source. The renderer reads this
     * + `options.activeTag` to drive node fill via `resolveTagColor()`
     * and to render the legend.
     */
    tagGroups: TagGroup[];
    /**
     * Analysis mode auto-derived from data: `monte-carlo` when at least
     * one non-milestone activity carries an O/M/P triple AND `trials >= 100`,
     * otherwise `analytical`.
     */
    mode: 'monte-carlo' | 'analytical';
    /**
     * One-line project summary rendered as a subtitle under the diagram title.
     * Shape per mode (see §13A.7):
     *   - Forward:    `Expected finish: <date> · ≈ <μ> <unit> of work (± <σ>)`
     *   - Backward:   `Expected start: <date> · ≈ <μ> <unit> lead time (± <σ>)`
     *   - Unanchored: `≈ <μ> <unit> (± <σ>)`
     * Null when analysis bails out before producing any output.
     */
    projectSubtitle: string | null;
    /** μ along the M-world critical path (max EF over all activities). */
    projectMu: number | null;
    /** σ along the M-world critical path (sqrt of variance sum). */
    projectSigma: number | null;
    /** Critical-path activity ids in topological order. */
    criticalPath: string[];
    /**
     * Anchored mode: the date all four schedule labels (ES/EF/LS/LF) are
     * computed off. Forward = start-date; backward = end-date − projectMu;
     * null otherwise (no anchor, or backward + TBD upstream).
     */
    projectStart: string | null;
    /** Populated when `mode === 'monte-carlo'`. */
    monteCarloResult: MonteCarloResult | null;
    /**
     * Per-activity (O, M, P) in canonical days. Always populated; used
     * by Phase 3b Worker / scrubber so the simulator can re-run on a
     * postMessage-cloned ResolvedPert without needing the original
     * ParsedPert or analyzer state.
     */
    expandedActivities: PertExpandedActivity[];
    diagnostics: DgmoError[];
    error: string | null;
}
interface PertLayoutNode {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
interface PertLayoutEdge {
    readonly source: string;
    readonly target: string;
    readonly points: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
}
interface PertLayoutGroup {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly classification: 'hammock' | 'cluster';
    /**
     * True when the group is currently collapsed. Layout sized this rect
     * as a single rolled-up node and hid the group's member activities
     * from `nodes` / re-routed external edges to land on this rect.
     */
    readonly collapsed?: boolean;
}
interface LayoutResult {
    readonly nodes: readonly PertLayoutNode[];
    readonly edges: readonly PertLayoutEdge[];
    readonly groups: readonly PertLayoutGroup[];
    readonly width: number;
    readonly height: number;
}

interface ParsePertOptions {
    /**
     * "Today" reference for `now` (§2B) and `options.today`. Defaults
     * to `now()` (utils/now.ts) at call time; tests inject a fixed date for
     * deterministic snapshots and past-row assertions.
     */
    now?: Date;
    /**
     * Active palette — used when resolving color names on `tag` entries
     * (e.g. `High red` → palette.colors.red). Optional; when omitted the
     * universal default color map is used.
     */
    palette?: PaletteColors;
}
declare function parsePert(content: string, parseOpts?: ParsePertOptions): ParsedPert;
declare function extractPertSymbols(docText: string): DiagramSymbols;
/**
 * Returns true when content lacks an explicit chart type but reads as a
 * PERT diagram. Per spec § Implementation Decisions: drop the
 * "three-number durations" heuristic (too generic) — require any of:
 *   (a) literal `pert` chart-type line (already handled by parseFirstLine)
 *   (b) an `analysis monte-carlo` directive
 *
 * This function is for case (b) inference — case (a) is handled upstream.
 */
declare function looksLikePert(content: string): boolean;

declare function analyzePert(parsed: ParsedPert): ResolvedPert;

declare function layoutPert(resolved: ResolvedPert): LayoutResult;
declare function relayoutPert(resolved: ResolvedPert, overrides: LayoutOverrides, collapsedGroupIds?: ReadonlySet<string>): LayoutResult;

/**
 * Group ids whose `[Group]` header carries the source `collapsed` marker
 * (#1741). The app seeds its runtime collapsed set from this.
 */
declare function collapsedPertGroupIdsFromSource(parsed: ParsedPert): Set<string>;

/**
 * mulberry32: 32-bit seedable PRNG. Portable, deterministic, ~10 lines.
 * Returns a function that yields [0, 1).
 */
declare function mulberry32(seed: number): () => number;
/**
 * Sample one duration from a Beta-PERT distribution defined by (O, M, P).
 * Zero-variance case (O = M = P) bypasses sampling deterministically.
 */
declare function sampleBetaPert(o: number, m: number, p: number, rng: () => number): number;
interface ExpandedActivity {
    id: string;
    o: number;
    m: number;
    p: number;
}
interface SimulateOptions {
    trials: number;
    seed: number;
}
/**
 * Build a runnable simulation context from a `ResolvedPert`. The
 * analyzer will call this then invoke `simulateCanonical` /
 * `simulateFast` on the result.
 */
declare function buildSimulationContext(resolved: ResolvedPert): {
    predecessors: Map<string, string[]>;
    successors: Map<string, string[]>;
    topo: string[];
    terminals: string[];
    poisoned: Set<string>;
};
/**
 * Canonical simulation — N=10000 by default. Used for static export
 * and the "computing…" Worker job in the app.
 */
declare function simulateCanonical(resolved: ResolvedPert, expanded: ExpandedActivity[], opts: SimulateOptions): MonteCarloResult;
/**
 * Fast simulation — N=300 by default. Used by the duration scrubber for
 * sub-100ms re-analysis on each rAF tick.
 */
declare function simulateFast(resolved: ResolvedPert, expanded: ExpandedActivity[], opts: SimulateOptions): MonteCarloResult;

interface PertRenderOptions {
    /** Optional title rendered above the diagram. */
    title?: string | null;
    /**
     * Optional one-line project subtitle rendered under the title (or in
     * the title slot when the title is suppressed via `no-title`). Carries
     * the project-level μ ± σ + anchor-derived date(s) so the duration
     * stays visible even when the Analysis row is toggled off. Pass `null`
     * to suppress (the desktop preview does this — it draws an HTML
     * subtitle below the React `<h1>` instead). Typically wired from
     * `resolved.projectSubtitle`.
     */
    subtitle?: string | null;
    /** Optional callback for click → editor sync. */
    onClickItem?: (lineNumber: number) => void;
    /**
     * Override container dimensions during export. Treated as a hint:
     * the renderer will expand height/width if needed to fit chrome
     * (title + subtitle + diagram body + tag legend + analysis row) so
     * the diagram never clips. Pass `undefined` (or omit) to use the
     * auto-computed natural size.
     */
    exportDims?: {
        width?: number;
        height?: number;
    };
    /**
     * Group ids that should render as a single collapsed surface.
     * When set, the renderer:
     *   - draws the group rect with a solid fill and the rolled-up
     *     attribute body (μ / σ / slack / ES·EF / LS·LF / criticality)
     *   - skips every activity node whose `groupId` is in this set
     *   - skips every edge whose source AND target are both inside a
     *     collapsed group (i.e. internal-only edges)
     */
    collapsedGroupIds?: readonly string[];
    /**
     * Render the 3×2 field-reference mini-card beside the analysis
     * charts. Helps presenters explain what each schedule cell
     * (ES / dur / EF / LS / slack / LF) means while reviewing the
     * diagram. Off by default; the desktop app turns it on with the
     * "Field labels" toggle.
     */
    showFieldLegend?: boolean;
    /**
     * Render the tag-group legend inside the SVG, between the title and
     * the diagram. Defaults to true so CLI exports and share-link images
     * include it; the desktop preview flips it off and renders the legend
     * in a sibling native-pixel SVG instead, so the pill text stays at
     * intended size even when the diagram SVG gets scale-to-fit'd into the
     * panel.
     */
    showLegend?: boolean;
    /**
     * Render the Tornado sensitivity chart below the diagram. Reads
     * existing Monte-Carlo output (criticality + per-activity sigma)
     * and ranks activities by Schedule Sensitivity Index. Off by
     * default; the desktop app exposes it as a cog toggle.
     * When MC didn't run (analytical mode), the widget renders nothing.
     */
    showTornado?: boolean;
    /**
     * Render the S-curve (cumulative completion probability) below the
     * diagram. Reads the empirical CDF of Monte-Carlo trial finish times
     * — gives readers the full distribution shape, not just three
     * percentile dates. Off by default. Silently omits when MC didn't
     * run.
     */
    showScurve?: boolean;
    /**
     * Programmatic override for the active tag group — wins over
     * `options.activeTag` from the parsed source. Used by the desktop
     * preview when the user clicks a tag-legend pill: that interaction
     * sets the override (without mutating the parsed source) and
     * triggers a re-render with the new coloring. Pass `null` (or
     * `'none'`) to explicitly suppress tag coloring; omit to fall
     * through to the parsed `active-tag` directive.
     */
    activeTagOverride?: string | null;
    /** True when rendering for export — strips collapsed pills and cog from legend. */
    exportMode?: boolean;
    containerWidth?: number;
}
declare function renderPert(container: HTMLDivElement, resolved: ResolvedPert, layout: LayoutResult, palette: PaletteColors, isDark: boolean, options?: PertRenderOptions): void;
declare function renderPertForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors, 
/**
 * Optional parse-time "today" override. Threads through to
 * `parsePert({ now })` so the analyzer's backward-mode past-date
 * check stays deterministic. Test snapshots pin this; production code
 * omits it.
 */
now?: Date): string;
/**
 * Measure (without painting) the natural dimensions the analysis layer
 * would consume at the given width. Used by callers that need to lay
 * out the analysis SVG alongside other content — most importantly the
 * desktop preview, which fits diagram + analysis into a fixed panel
 * height by scaling proportionally when natural sizes overflow.
 */
declare function measurePertAnalysisBlock(resolved: ResolvedPert, width: number, options: {
    showTornado?: boolean;
    showScurve?: boolean;
    showFieldLegend?: boolean;
}): {
    width: number;
    height: number;
};
/**
 * Render the PERT analysis layer (Summary + Tornado + S-curve + Field
 * labels) into its own sibling SVG at native pixel size. Used by the
 * desktop preview so the analysis text stays at intended size even when
 * the main diagram SVG is scale-to-fit'd into the panel.
 */
declare function renderPertAnalysisBlock(container: HTMLDivElement, resolved: ResolvedPert, palette: PaletteColors, isDark: boolean, options: {
    width: number;
    showTornado?: boolean;
    showScurve?: boolean;
    showFieldLegend?: boolean;
}): void;

interface MindmapNode {
    readonly id: string;
    readonly label: string;
    readonly description?: readonly string[];
    readonly metadata: Readonly<Record<string, string>>;
    readonly children: readonly MindmapNode[];
    readonly parentId: string | null;
    readonly lineNumber: number;
    readonly color?: string;
    readonly collapsed?: boolean;
    /**
     * `side: left|right` on a branch of the root (#2628): the side it is drawn
     * on. The layout balances only the branches without one.
     */
    readonly side?: 'left' | 'right';
    /**
     * Set only on a collapsed node of a pruned tree: the leaves its hidden
     * subtree holds. The two-sided split weighs branches by leaf count, and
     * reads this so folding a branch never moves branches between sides (#2544).
     */
    readonly hiddenLeaves?: number;
    /**
     * Set beside `hiddenLeaves`: how many children the node had before it was
     * folded. The app draws one dot per child in the fold fan, and layout
     * reserves the fan's height from it (diagrammo/diagrammo#2663).
     */
    readonly hiddenChildren?: number;
}
interface ParsedMindmap {
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly roots: readonly MindmapNode[];
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** Story-view `highlight` line (#2041). */
    readonly emphasis?: EmphasisDirective;
    readonly error: string | null;
}
interface MindmapLayoutNode {
    readonly id: string;
    readonly label: string;
    readonly description?: readonly string[];
    readonly metadata: Readonly<Record<string, string>>;
    readonly lineNumber: number;
    readonly color?: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly depth: number;
    readonly angle: number;
    readonly radius: number;
    readonly hiddenCount?: number;
    readonly hasChildren?: boolean;
}
interface MindmapLayoutEdge {
    readonly sourceId: string;
    readonly targetId: string;
    readonly path: string;
}
interface MindmapLayoutResult {
    readonly nodes: readonly MindmapLayoutNode[];
    readonly edges: readonly MindmapLayoutEdge[];
    readonly width: number;
    readonly height: number;
}

declare function parseMindmap(content: string, palette?: PaletteColors): ParsedMindmap;

declare class ScaleContext {
    readonly factor: number;
    readonly isBelowFloor: boolean;
    private constructor();
    static from(containerSize: number, idealSize: number, minScaleFactor?: number): ScaleContext;
    /**
     * Fit content into a bounding box, scaling by whichever dimension is more
     * constraining (the smaller of the width- and height-fit ratios) so the
     * diagram never overflows the canvas in either axis. Like {@link from}, the
     * factor is clamped to `[minScaleFactor, 1]` (content is never enlarged, and
     * never shrunk past the readability floor).
     */
    static fromBox(containerWidth: number, idealWidth: number, containerHeight: number, idealHeight: number, minScaleFactor?: number): ScaleContext;
    /**
     * Build a context from an explicit raw factor (clamped to
     * `[minScaleFactor, 1]`). Used to refine a fit iteratively: layout scaling is
     * non-linear (gaps shrink faster than floored text), so the first-pass factor
     * can still overflow — re-measure the laid-out result and tighten.
     */
    static fromFactor(rawFactor: number, minScaleFactor?: number): ScaleContext;
    static identity(): ScaleContext;
    aesthetic(value: number): number;
    structural(value: number): number;
    text(fontSize: number, floor?: number): number;
}

declare function layoutMindmap(parsed: ParsedMindmap, palette: PaletteColors, options?: {
    interactive?: boolean;
    hiddenCounts?: Map<string, number>;
    activeTagGroup?: string | null;
    hideDescriptions?: boolean;
    ctx?: ScaleContext;
    /**
     * Above 1: how much wider than its base width a node may grow to keep
     * its text on fewer lines. Below 1: the base widths narrow by this much,
     * trading width for height. Two-sided only; default 1 = fixed widths.
     * The renderer picks it for the canvas (#2565).
     */
    widthFactor?: number;
}): MindmapLayoutResult;

/**
 * A node's hue under `color-by-depth`. Exported for the app's canvas, which
 * draws a folded node's hidden children as dots in their own colours (#2646).
 */
declare function depthColor(depth: number, palette: PaletteColors): string;
declare function renderMindmap(container: HTMLDivElement, parsed: ParsedMindmap, layout: MindmapLayoutResult, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, onToggleNode?: (nodeId: string) => void, hideDescriptions?: boolean, activeTagGroup?: string | null, options?: {
    colorByDepth?: boolean;
    onToggleColorByDepth?: (active: boolean) => void;
    onToggleDescriptions?: (active: boolean) => void;
    controlsExpanded?: boolean;
    onToggleControlsExpand?: () => void;
    exportMode?: boolean;
    /** When 'app', controls (Descriptions / Depth Colors) are hosted by the app
     *  overlay strip — inline gear suppressed, controls row + anchor reserved. */
    controlsHost?: 'app' | 'inline';
    /** What each legend entry shows in place of its value while the app's
     *  name fields are open, so the legend is laid out around the drafts
     *  (diagrammo#2629). `value` is `''` for an unnamed colour; `color` is
     *  the entry's drawn colour. `undefined` keeps the value. */
    legendLabel?: (entry: {
        readonly value: string;
        readonly color: string;
    }) => string | undefined;
    /** What the active group's pill shows in place of its name while its
     *  name field is open (diagrammo#2629). `undefined` keeps the name. */
    legendGroupLabel?: (name: string) => string | undefined;
}): void;
declare function renderMindmapForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

interface CollapsedMindmapResult {
    /** Roots with collapsed subtrees pruned (deep-cloned, never mutates original) */
    roots: MindmapNode[];
    /** nodeId → count of hidden descendants */
    hiddenCounts: Map<string, number>;
}
declare function collapseMindmapTree(roots: readonly MindmapNode[], collapsedIds: Set<string>): CollapsedMindmapResult;

/** What an edit returns: the new text and the line of the node to select. */
type MindmapEditResult = {
    readonly ok: true;
    readonly text: string;
    /** The node to select afterwards, by its line in the NEW text. */
    readonly line: number | null;
} | {
    readonly ok: false;
    readonly reason: string;
};
/** Where a moved node goes: under `parentLine`, at sibling position `index`. */
interface MindmapMoveTarget {
    /** The new parent's line; `null` makes it a root of a title-less mindmap. */
    readonly parentLine: number | null;
    /** Position among the new parent's children, the moved node excluded. */
    readonly index: number;
}
/** Add `label` as the last child of the node on `line`. */
declare function insertMindmapChild(text: string, line: number, label: string): MindmapEditResult;
/**
 * Add `label` as the next sibling of the node on `line`. On a title root it
 * adds a top-level branch, as Enter there does.
 */
declare function insertMindmapSibling(text: string, line: number, label: string): MindmapEditResult;
/**
 * Delete the node on `line` and its whole subtree. The returned line is the
 * node to select next: the previous sibling, else the parent, else the next
 * root.
 */
declare function deleteMindmapNode(text: string, line: number): MindmapEditResult;
/**
 * Add `label` as the previous sibling of the node on `line` (⇧Enter). On a
 * title root it adds the first branch.
 */
declare function insertMindmapSiblingAbove(text: string, line: number, label: string): MindmapEditResult;
/**
 * Put a new node `label` between the node on `line` and its parent (⌘Enter):
 * the node, with its subtree, becomes the new node's only child. A branch of
 * the root hands its `side:` to the new branch, which now stands in its place.
 */
declare function insertMindmapParent(text: string, line: number, label: string): MindmapEditResult;
/**
 * Delete the node on `line` but keep its children (⇧Delete): they take its
 * place, in order, one level up. Each keeps the tag values it showed, and
 * lifted branches of the root take the removed branch's `side:`. Selects as
 * `deleteMindmapNode` does: the previous sibling, else the parent, else the
 * first lifted child or the next root.
 */
declare function deleteMindmapNodeKeepChildren(text: string, line: number): MindmapEditResult;
/** Rename the node on `line`. On a title root it rewrites the title. */
declare function renameMindmapNode(text: string, line: number, label: string): MindmapEditResult;
/**
 * Move the node on `line`, with its subtree, under `target.parentLine` at
 * sibling position `target.index`. Re-indents every line it carries. Reorder
 * is a move to the same parent; lift and sink are moves to the grandparent
 * and to the previous sibling.
 */
declare function moveMindmapNode(text: string, line: number, target: MindmapMoveTarget): MindmapEditResult;
/** A group edit: as `MindmapEditResult`, with every node it placed. */
type MindmapGroupEditResult = {
    readonly ok: true;
    readonly text: string;
    /** The first moved node, by its line in the NEW text. */
    readonly line: number | null;
    /** Every moved node, in source order, by its line in the NEW text. */
    readonly lines: readonly number[];
} | {
    readonly ok: false;
    readonly reason: string;
};
/**
 * The nodes on `lines` that are not under another of them, in source order:
 * what a group acts on (#2635). A selection holding a node and its
 * descendant acts on the node. Lines that name no node are dropped.
 */
declare function mindmapGroupTops(text: string, lines: readonly number[]): number[];
/**
 * Move the nodes on `lines`, each with its subtree, under `target.parentLine`
 * at sibling position `target.index`, kept in source order (#2635). A node
 * under another moved node goes with it, not on its own. `target.index`
 * counts the new parent's children without any moved node, as
 * `MindmapMoveTarget` documents. Refuses as `moveMindmapNode` does.
 */
declare function moveMindmapNodes(text: string, lines: readonly number[], target: MindmapMoveTarget): MindmapGroupEditResult;
/**
 * The node on `line` and its subtree as DGMO lines starting at column 0, for
 * the clipboard; null when there is no such node. A title root gives its
 * title as a node, with the branches under it.
 */
declare function copyMindmapSubtree(text: string, line: number): string | null;
/**
 * Text from anywhere as outline lines to insert in the map `text`. Indents
 * (spaces, tabs) nest, and so do bullets under a plain line; every line is a
 * name, escaped where a trailing word would read as a colour. Text that
 * carries no bullets and uses the language (a tag of this map,
 * a bare `collapsed`, `side`) is taken as the mindmap lines it is.
 */
declare function readMindmapOutline(text: string, clipboard: string): {
    readonly ok: true;
    readonly lines: readonly string[];
} | {
    readonly ok: false;
    readonly reason: string;
};
/**
 * Insert outline `lines` (as `copyMindmapSubtree` and `readMindmapOutline`
 * give them) under the node on `parentLine`, its tops starting at sibling
 * position `index`; `parentLine` null makes them roots of a title-less map.
 * Their indents are rewritten in this file's step. `side` is kept only on a
 * branch of the one root. Returns the first top's line.
 */
declare function insertMindmapSubtree(text: string, parentLine: number | null, index: number, lines: readonly string[]): MindmapEditResult;
/** Set the node's trailing colour word (§1.5), or remove it with `null`. */
declare function setMindmapNodeColor(text: string, line: number, color: string | null): MindmapEditResult;
/**
 * Place a branch of the root on one side (`side: left|right`, #2628), or
 * let the layout choose again with `null`.
 */
declare function setMindmapNodeSide(text: string, line: number, side: 'left' | 'right' | null): MindmapEditResult;
/**
 * Set the node's description (§18.4), or remove it with `null` or nothing
 * but blanks. A string may hold line breaks; an array is one entry a line.
 * Always written as indented `description:` lines straight after the node
 * line: they read verbatim, so a comma or a quote in the text is kept,
 * which the same-line form would cut. A same-line `description:` on the
 * node is folded into them; every other key, the colour, the tags, `side`
 * and `collapsed` stay as written, and the lines go before any child, where
 * the parser reads them.
 */
declare function setMindmapNodeDescription(text: string, line: number, value: string | readonly string[] | null): MindmapEditResult;
/**
 * Put the branch on `line` of `after` on `side`, and keep every other branch
 * of the root where it was drawn in `before` (#2628). `after` is `before`
 * with that branch added or moved in; `beforeLine` is where a moved branch
 * stood in `before` (null for a new one). A branch the change would send to
 * the other side is given its old `side`, and only that one, so a drop
 * never moves anything but what was dropped.
 */
declare function placeMindmapBranch(before: string, after: string, line: number, side: 'left' | 'right', beforeLine?: number | null): MindmapEditResult;
/**
 * `placeMindmapBranch` for several branches at once (#2635): every branch on
 * `lines` of `after` goes on `side`, and every other branch of the root keeps
 * the side it was drawn on in `before`. `beforeLines` are where moved
 * branches stood in `before` (none for new ones).
 */
declare function placeMindmapBranchGroup(before: string, after: string, lines: readonly number[], side: 'left' | 'right', beforeLines?: readonly number[]): MindmapGroupEditResult;
/**
 * Tag the node with `value` from tag group `group` (by name or alias), or
 * remove its own value with `null`. Writes the group's alias when it has one.
 */
declare function setMindmapNodeTag(text: string, line: number, group: string, value: string | null): MindmapEditResult;
/**
 * Rename a value in tag group `group`: its entry in the `tag` block, and every
 * node line that names it, so no node is left holding a value that no longer
 * exists. The entry keeps its colour.
 */
declare function renameMindmapTagValue(text: string, group: string, from: string, to: string): MindmapEditResult;
/**
 * Rename tag group `group` (its name or alias) to `to`: its `tag` heading,
 * every node key that names it in full, and an `active-tag` line that does.
 * Keys written with the alias stay as they are. A name with a space is
 * written quoted (diagrammo/diagrammo#2629).
 */
declare function renameMindmapTagGroup(text: string, group: string, to: string): MindmapEditResult;

/**
 * All wireframe element types.
 * Visual-mnemonic elements are inferred from bracket syntax;
 * keyword elements use a small vocabulary (9 keywords).
 */
type WireframeElementType = 'group' | 'textInput' | 'button' | 'dropdown' | 'checkbox' | 'radio' | 'heading' | 'divider' | 'text' | 'listItem' | 'nav' | 'tabs' | 'table' | 'image' | 'modal' | 'skeleton' | 'alert' | 'progress' | 'chart';
/**
 * Single flat interface for all wireframe elements (ADR-8).
 * No separate WireframeGroup — all elements carry group fields
 * with sensible defaults (isContainer=false, orientation='vertical', isSkeleton=false).
 */
interface WireframeElement {
    readonly id: string;
    readonly type: WireframeElementType;
    /** Display label / placeholder text / heading text */
    readonly label: string;
    /** Child elements (non-empty only when isContainer=true) */
    readonly children: readonly WireframeElement[];
    /** Pipe metadata key-value pairs */
    readonly metadata: Readonly<Record<string, string>>;
    /** State keywords: disabled, active, ghost, destructive, etc. */
    readonly states: readonly string[];
    /** Free-text annotations from pipe metadata */
    readonly annotations: readonly string[];
    /** 1-based line number in source */
    readonly lineNumber: number;
    /** Measured indentation (column) */
    readonly indent: number;
    /** True when element has children (set during parse via indent stack) */
    readonly isContainer: boolean;
    /** Stacking direction for group children */
    readonly orientation: 'vertical' | 'horizontal';
    /** True when inside a skeleton block */
    readonly isSkeleton: boolean;
    /** Heading level: 1 for `#`, 2 for `##` */
    readonly headingLevel?: number;
    /** Dropdown options (for type='dropdown') */
    readonly options?: readonly string[];
    /** Checked state (for type='checkbox') */
    readonly checked?: boolean;
    /** Selected state (for type='radio') */
    readonly selected?: boolean;
    /** Image hint: 'default' | 'round' | 'wide' */
    readonly imageHint?: 'default' | 'round' | 'wide';
    /** Progress value 0-100 (for type='progress') */
    readonly progressValue?: number;
    /** Chart hint: 'line' | 'bar' | 'pie' */
    readonly chartHint?: 'line' | 'bar' | 'pie';
    /** Table dimensions for skeleton shorthand (for type='table') */
    readonly tableRows?: number;
    readonly tableCols?: number;
    /** Table header row labels (for type='table') */
    readonly tableHeaders?: readonly string[];
    /** Table data rows — each row is an array of cell content strings (for type='table') */
    readonly tableData?: ReadonlyArray<readonly string[]>;
    /** Inline elements on the same line (multi-element line) */
    readonly inlineElements?: readonly WireframeElement[];
    /** Label element for label-field pairing */
    readonly labelFor?: WireframeElement;
    /** Color from tag system */
    readonly color?: string;
    /** Field variant: password, textarea */
    readonly fieldVariant?: 'password' | 'textarea';
}
/** Form factor / layout mode */
type WireframeFormFactor = 'desktop' | 'mobile';
interface ParsedWireframe {
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly formFactor: WireframeFormFactor;
    /** Top-level elements (roots of the hierarchy) */
    readonly roots: readonly WireframeElement[];
    /** Modal elements (rendered separately below main) */
    readonly modals: readonly WireframeElement[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseWireframe(content: string): ParsedWireframe;

interface WireframeLayoutNode {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly element: WireframeElement;
    readonly children: readonly WireframeLayoutNode[];
    /** For label-field pairs: the x offset where fields align */
    readonly fieldAlignX?: number;
}
interface WireframeLayout {
    readonly width: number;
    readonly height: number;
    readonly titleHeight: number;
    readonly nodes: readonly WireframeLayoutNode[];
    readonly modalNodes: readonly WireframeLayoutNode[];
}
declare function layoutWireframe(parsed: ParsedWireframe, _options?: Record<string, string>, overrideWidth?: number, showGroupLabels?: boolean): WireframeLayout;

interface WireframeRenderOptions {
    exportDims?: {
        width?: number;
        height?: number;
    };
    theme?: string;
    onClickItem?: (lineNumber: number) => void;
    /** Controls group state */
    controlsExpanded?: boolean;
    fitWidth?: boolean;
    showGroupLabels?: boolean;
    onControlsExpand?: () => void;
    onControlsToggle?: (id: string, active: boolean) => void;
}
declare function renderWireframe(container: HTMLDivElement, parsed: ParsedWireframe, layout: WireframeLayout, palette: PaletteColors, isDark: boolean, _onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}, theme?: string, options?: WireframeRenderOptions): void;

type QuadrantPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
type BlipTrend = 'new' | 'up' | 'down' | 'stable';
interface TechRadarRing {
    readonly name: string;
    readonly alias: string | null;
    readonly lineNumber: number;
}
interface TechRadarBlip {
    readonly name: string;
    readonly ring: string;
    readonly trend: BlipTrend | null;
    readonly description: readonly string[];
    readonly lineNumber: number;
    /** Assigned after parsing — global numbering across all quadrants. */
    readonly globalNumber: number;
}
interface TechRadarQuadrant {
    readonly name: string;
    readonly position: QuadrantPosition;
    readonly color: string | null;
    readonly lineNumber: number;
    readonly blips: readonly TechRadarBlip[];
}
interface ParsedTechRadar {
    readonly type: 'tech-radar';
    readonly title: string;
    readonly titleLineNumber: number;
    readonly rings: readonly TechRadarRing[];
    readonly quadrants: readonly TechRadarQuadrant[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}
interface TechRadarLayoutPoint {
    blip: TechRadarBlip;
    x: number;
    y: number;
    quadrantIndex: number;
    ringIndex: number;
}
interface TechRadarRenderOptions {
    /** Whether the blip listing is visible. Default: true for export, false for interactive. */
    showListing?: boolean;
    /** Callback when the listing toggle is clicked. */
    onToggleListing?: (show: boolean) => void;
    /** Whether the controls legend capsule is expanded. */
    controlsExpanded?: boolean;
    /** Callback when the controls gear pill is clicked (expand/collapse). */
    onToggleControlsExpand?: () => void;
    /** Active legend group name (e.g. 'Trends'). */
    activeLegendGroup?: string | null;
    /** Callback when a legend group pill is toggled. */
    onLegendGroupToggle?: (groupName: string) => void;
    /** Active line from the editor cursor — triggers popover/expansion for that blip. */
    activeLine?: number | null;
    /** True when rendering for export (PNG/SVG/PDF) — controls whether collapsed legend pills and cog are stripped. */
    exportMode?: boolean;
    /** When 'app', the Blip Legend toggle is hosted by the app overlay strip
     *  (inline gear suppressed, controls row + anchor reserved). */
    controlsHost?: 'app' | 'inline';
}

declare function parseTechRadar(content: string): ParsedTechRadar;

/**
 * Compute deterministic, non-overlapping blip positions for a tech radar.
 *
 * Each blip is positioned within its ring+quadrant slice using polar coordinates,
 * then converted to cartesian. The algorithm is:
 * - Stable: changes in one slice don't affect other slices
 * - Deterministic: same input always produces same output
 * - Collision-avoiding: nudges overlapping blips radially within their ring band
 */
declare function computeRadarLayout(parsed: ParsedTechRadar, width: number, height: number, ctx?: ScaleContext): TechRadarLayoutPoint[];
/**
 * Get the center and max radius for a radar at the given dimensions.
 * Useful for renderers that need these values independently.
 */
declare function getRadarGeometry(width: number, height: number, ringCount: number): {
    cx: number;
    cy: number;
    maxRadius: number;
    ringBandWidth: number;
};

declare function renderTechRadar(container: HTMLDivElement, parsed: ParsedTechRadar, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions, viewState?: CompactViewState, options?: TechRadarRenderOptions): void;
declare function renderTechRadarForExport(container: HTMLDivElement, parsed: ParsedTechRadar, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, viewState?: CompactViewState, exportMode?: boolean): void;

declare function renderQuadrantFocus(container: HTMLDivElement, parsed: ParsedTechRadar, quadrantPosition: QuadrantPosition, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions, _options?: TechRadarRenderOptions): void;
declare function renderQuadrantFocusForExport(container: HTMLDivElement, parsed: ParsedTechRadar, quadrantPosition: QuadrantPosition, palette: PaletteColors, isDark: boolean, exportDims: {
    width: number;
    height: number;
}): void;

interface CycleNode {
    readonly label: string;
    readonly lineNumber: number;
    readonly color?: string;
    readonly span: number;
    readonly description: readonly string[];
    readonly metadata: Readonly<Record<string, string>>;
}
interface CycleEdge {
    readonly sourceIndex: number;
    readonly targetIndex: number;
    readonly label?: string;
    readonly color?: string;
    readonly width?: number;
    readonly description: readonly string[];
    readonly lineNumber?: number;
    readonly metadata: Readonly<Record<string, string>>;
    /**
     * A back edge (#2342): an extra arrow to a named step, drawn beside the
     * step's own arrow to the next step. Drawn dashed. Unset on ring arrows and
     * on a redirect (a step whose only edge lines name other steps, #2219).
     */
    readonly back?: true;
}
interface ParsedCycle {
    readonly type: 'cycle';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string;
    readonly titleLineNumber: number;
    readonly nodes: readonly CycleNode[];
    readonly edges: readonly CycleEdge[];
    /** `tag` groups (§1.3). Steps carry their values in `metadata`. */
    readonly tagGroups: readonly TagGroup[];
    readonly direction: 'clockwise' | 'counterclockwise';
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

interface CycleLayoutNode {
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly angle: number;
    readonly width: number;
    readonly height: number;
    /** Pre-wrapped description lines (fit to node width). Empty if no descriptions. */
    readonly wrappedDesc: readonly WrappedDescLine[];
    /**
     * The name as drawn, one entry a line (#2431): the label itself when it
     * fits, else wrapped to the node, the last line cut with `…`.
     */
    readonly labelLines: readonly string[];
    /** Whether this node should be rendered as a circle. */
    readonly isCircle: boolean;
}
interface CycleLayoutEdge {
    readonly sourceIndex: number;
    readonly targetIndex: number;
    readonly path: string;
    readonly labelX: number;
    readonly labelY: number;
    /** Angle of the label position on the circle (radians), for text-anchor. */
    readonly labelAngle: number;
    readonly label?: string;
}
interface CycleLayoutResult {
    readonly nodes: readonly CycleLayoutNode[];
    readonly edges: readonly CycleLayoutEdge[];
    readonly cx: number;
    readonly cy: number;
    readonly radius: number;
    readonly width: number;
    readonly height: number;
    /** Scale factor applied to nodes (1 = no scaling, <1 = shrunk to fit). */
    readonly scale: number;
}

/**
 * Parse a `.dgmo` cycle diagram document.
 *
 * Syntax (§1.4 unified metadata grammar):
 * ```
 * cycle Title
 *
 * counterclockwise
 * center PDCA
 * autonumber
 *
 * tag Phase as p            (optional, before the first step)
 *   Plan blue
 *   Do green
 *
 * NodeLabel p: Plan, span: 3
 *   Description line (indented under node)
 *   -Label-> color: red, width: 6
 *     Edge description (indented under edge)
 *   -Rework-> OtherStep color: red   (back edge, #2342)
 * ```
 */
declare function parseCycle(content: string, palette?: PaletteColors): ParsedCycle;

/**
 * Compute cycle diagram layout: positions nodes equidistant (or span-weighted)
 * on a circle, and generates curved edge paths between consecutive nodes.
 */
declare function computeCycleLayout(parsed: ParsedCycle, options?: {
    width?: number;
    height?: number;
    hideDescriptions?: boolean;
}): CycleLayoutResult;

interface CycleRenderOptions {
    onClickItem?: (lineNumber: number) => void;
    exportDims?: D3ExportDimensions;
    viewState?: CompactViewState;
    hideDescriptions?: boolean;
    controlsExpanded?: boolean;
    onToggleDescriptions?: (active: boolean) => void;
    onToggleControlsExpand?: () => void;
    exportMode?: boolean;
    /** When 'app', the description toggle is hosted by the app overlay strip:
     *  the inline gear is suppressed and a controls row + anchor are reserved.
     *  Default (inline) renders the gear as before. */
    controlsHost?: 'app' | 'inline';
    /** The app's runtime tag switcher: names the tag group to colour by. Wins
     *  over a source `active-tag` line; `'none'` / empty turns colouring off. */
    tagOverride?: string;
}
/**
 * Render a cycle diagram into the given container.
 */
declare function renderCycle(container: HTMLDivElement, parsed: ParsedCycle, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions, viewState?: CompactViewState, renderOptions?: CycleRenderOptions): void;
/**
 * Render for CLI/export (no click handlers).
 */
declare function renderCycleForExport(container: HTMLDivElement, parsed: ParsedCycle, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, viewState?: CompactViewState, exportMode?: boolean, tagOverride?: string): void;

interface JourneyMapAnnotation {
    readonly type: 'pain' | 'opportunity' | 'thought';
    readonly text: string;
}
interface JourneyMapStep {
    readonly id: string;
    readonly title: string;
    readonly score?: number;
    readonly emotionLabel?: string;
    readonly tags: Readonly<Record<string, string>>;
    readonly annotations: readonly JourneyMapAnnotation[];
    readonly description?: string;
    readonly lineNumber: number;
    readonly endLineNumber: number;
}
interface JourneyMapPhase {
    readonly id: string;
    readonly name: string;
    readonly steps: readonly JourneyMapStep[];
    readonly lineNumber: number;
    /** Source `collapsed` marker on the `[Phase]` header line (#1741). */
    readonly collapsed?: boolean;
    /** The colour word after `]`, resolved (§1.8, #3470). */
    readonly color?: string;
}
interface JourneyMapPersona {
    readonly name: string;
    readonly description?: string;
    readonly color?: string;
    readonly lineNumber: number;
}
interface ParsedJourneyMap {
    readonly type: 'journey-map';
    readonly title?: string;
    readonly titleLineNumber?: number;
    readonly persona?: JourneyMapPersona;
    readonly phases: readonly JourneyMapPhase[];
    /** Flat-mode steps (not inside any phase) */
    readonly steps: readonly JourneyMapStep[];
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseJourneyMap(content: string, palette?: PaletteColors): ParsedJourneyMap;

interface CurvePoint {
    x: number;
    y: number;
    score: number;
    emotionLabel?: string;
    stepIndex: number;
}
interface StepLayout {
    x: number;
    y: number;
    width: number;
    height: number;
    step: JourneyMapStep;
    color: string;
}
interface PhaseLayout {
    x: number;
    y: number;
    width: number;
    height: number;
    phase: JourneyMapPhase;
    headerColor: string;
    stepLayouts: StepLayout[];
}
interface JourneyMapLayout {
    phases: PhaseLayout[];
    flatStepLayouts: StepLayout[];
    curvePoints: CurvePoint[];
    totalWidth: number;
    totalHeight: number;
    curveAreaTop: number;
    curveAreaBottom: number;
    /** Bottom edge of the filled curve area and its frame. The renderer draws
     *  to this; `cardAreaTop` sits `CURVE_AREA_PANEL_GAP` below it (#2447). */
    areaBottom: number;
    cardAreaTop: number;
    personaHeight: number;
    /** Top edge of the persona panel: the top padding beside a left title,
     *  or below the title (and tag legend) when it is centred or right. */
    personaTop: number;
    /** The persona panel sits on its own row under the title (#2305). */
    personaBelowTitle: boolean;
    titleHeight: number;
    /** Whether any step has thought annotations */
    hasThoughts: boolean;
}
declare function layoutJourneyMap(parsed: ParsedJourneyMap, palette: PaletteColors, options?: {
    exportDims?: {
        width: number;
        height: number;
    };
    collapsedPhases?: Set<string>;
    isDark?: boolean;
}): JourneyMapLayout;

/**
 * Names of every phase the SOURCE marks collapsed (`[Phase] collapsed`),
 * unioned with an optional runtime set (share link `viewState.cg`, the app).
 * The static export folds from this; the app seeds its own `collapsedPhases`
 * state from it so a click can still expand.
 */
declare function collapsedJourneyPhasesFromSource(parsed: ParsedJourneyMap, interactive?: Iterable<string>): Set<string>;

interface JourneyMapInteractiveOptions {
    onNavigateToLine?: (line: number) => void;
    exportDims?: {
        width: number;
        height: number;
    };
    activeTagGroup?: string | null;
    onActiveTagGroupChange?: (group: string | null) => void;
    /** Current editor cursor line — highlights the matching face + card, dims the rest */
    currentLine?: number | null;
    /** Set of collapsed phase names */
    collapsedPhases?: Set<string>;
    /** Called when a phase is toggled */
    onPhaseToggle?: (phaseName: string) => void;
    exportMode?: boolean;
}
declare function renderJourneyMap(container: HTMLElement, parsed: ParsedJourneyMap, palette: PaletteColors, isDark: boolean, options?: JourneyMapInteractiveOptions): void;
declare function renderJourneyMapForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

interface PyramidLayer {
    readonly label: string;
    readonly lineNumber: number;
    /** Optional palette color name (red/green/blue/…). */
    readonly color?: string;
    /** Description lines — from bare pipe shorthand or indented body. */
    readonly description: readonly string[];
    /** Unconsumed pipe metadata (reserved for future use). */
    readonly metadata: Readonly<Record<string, string>>;
}
interface ParsedPyramid {
    readonly type: 'pyramid';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string;
    readonly titleLineNumber: number;
    readonly layers: readonly PyramidLayer[];
    /** When true, apex points down instead of up. */
    readonly inverted: boolean;
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

/**
 * Parse a `.dgmo` pyramid diagram document.
 *
 * Top of file = apex of pyramid (reads top-down).
 *
 * Syntax:
 * ```
 * pyramid Maslow's Hierarchy of Needs
 *
 * inverted                               // optional — flips apex to bottom
 *
 * Self-Actualization                     // indented body = description
 *   Achieving one's full potential.
 *
 * Esteem | Respect, recognition          // bare pipe shorthand = description
 *
 * Love & Belonging | color: blue         // structured metadata
 *   Friendship, intimacy, family.
 *
 * Physiological | Food, water, rest
 * ```
 */
declare function parsePyramid(content: string): ParsedPyramid;

/**
 * Render a pyramid diagram into the given container.
 */
declare function renderPyramid(container: HTMLDivElement, parsed: ParsedPyramid, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;
/**
 * Render for CLI/export (no click handlers).
 */
declare function renderPyramidForExport(container: HTMLDivElement, parsed: ParsedPyramid, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

type SwotSectionKey = 'strengths' | 'weaknesses' | 'opportunities' | 'threats';
interface SwotItem {
    readonly id: string;
    readonly title: string;
    readonly tags: Readonly<Record<string, string>>;
    readonly details: readonly string[];
    readonly lineNumber: number;
    readonly endLineNumber: number;
}
interface SwotSection {
    readonly key: SwotSectionKey;
    readonly label: string;
    readonly color: string;
    readonly items: readonly SwotItem[];
    /** 0 when the source never wrote this section; its panel is still drawn. */
    readonly lineNumber: number;
}
interface ParsedSwot {
    readonly type: 'swot';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title?: string;
    readonly titleLineNumber?: number;
    /** Always all four, in S W O T order, whatever the source order. */
    readonly sections: readonly SwotSection[];
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly xLabels: readonly [string, string];
    readonly yLabels: readonly [string, string];
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseSwot(content: string, palette?: PaletteColors): ParsedSwot;

interface SwotRenderOptions {
    activeTagGroup?: string | null;
    exportMode?: boolean;
}
declare function renderSwot(container: HTMLElement, parsed: ParsedSwot, palette: PaletteColors, isDark: boolean, options?: SwotRenderOptions): void;

interface EventLineEvent {
    readonly label: string;
    readonly lineNumber: number;
    /** ISO date as written (verbatim caption), or null when the event has no date. */
    readonly date: string | null;
    /** Numeric date value (timeline scale) for to-scale positioning, or null. */
    readonly dateValue: number | null;
    /** True when the date was written as `TBD` — a not-yet-scheduled FUTURE event.
     *  Its `date` caption is `'TBD'`; `dateValue` is inferred from source-order
     *  dated neighbors so the to-scale axis still positions it (see `futureSpan`). */
    readonly future: boolean;
    /** For a `future` event, the dateValue gap it is interpolated WITHIN
     *  (`[lo, hi]`) — present when a dated event follows it. `null` for a trailing
     *  TBD (no dated event after it): the open horizon, drawn as a dashed spine
     *  tail. Distinguishes bracketed vs trailing placement; always null for
     *  non-future events. */
    readonly futureSpan: readonly [number, number] | null;
    /** Tag/metadata — keys are `tagAttrKey(group)` (e.g. `{ genre: 'Pop' }`). */
    readonly metadata: Readonly<Record<string, string>>;
    /** Bare-body description lines (markdown-light; `- ` normalized to `• `). */
    readonly description: readonly string[];
    /** Name of the enclosing era (`[Name]` run delimiter, §28.6a), or null. */
    readonly era: string | null;
}
/**
 * An **era** — a `[Name]` run delimiter (§28.6a) that brackets a contiguous run
 * of events into a labeled section of the spine. Not an indentation container:
 * events stay at indent 0 and belong to the most-recently opened era. Drawn as a
 * horizontal `]` bracket on the side opposite the cards; `collapsed` folds the
 * run into one event-like summary card (bulleted member list) while the bracket
 * stays on the spine.
 */
interface EventLineEra {
    readonly name: string;
    /** Resolved color token (palette name) tinting the bracket/label, or null. */
    readonly color: string | null;
    /** Authored default collapse state (the export/CLI state; the app toggles live). */
    readonly collapsed: boolean;
    readonly lineNumber: number;
}
interface EventLineOptions {
    /** False when `no-scale` — events are spaced evenly instead of by date. */
    readonly scale: boolean;
    /** Card placement: `alternate` (default) or all on one `above`/`below` side. */
    readonly side: 'alternate' | 'above' | 'below';
    /** True when `no-title`. */
    readonly noTitle: boolean;
    /** True when `no-box` — render a card-less label + date on a soft tag-tinted
     *  shelf (with a colored leader-landing edge) + description (slides). */
    readonly noBox: boolean;
    /** True when `no-legend` — hide the tag legend. */
    readonly noLegend: boolean;
    /** §1.3 `active-tag <Group>|none`; absent ⇒ the first declared group. */
    readonly activeTag?: string;
    /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
    readonly legendInline?: boolean;
    /** §1.9 fill family: 'solid' | 'outline'; undefined ⇒ canonical soft tint. */
    readonly fillMode: 'solid' | 'outline' | undefined;
}
interface ParsedEventLine {
    readonly type: 'event-line';
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly events: readonly EventLineEvent[];
    readonly eras: readonly EventLineEra[];
    /**
     * `now-marker <value>` (§2B, #2816) — drawn as a grounded pin: a diamond
     * on the spine, a stem and a tab. Null when absent. Only drawn on a
     * to-scale axis; ignored under `no-scale`.
     */
    readonly nowMarker: NowMarker | null;
    readonly tagGroups: readonly TagGroup[];
    readonly options: EventLineOptions;
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseEventLine(content: string, palette?: PaletteColors): ParsedEventLine;

declare function renderEventLine(container: HTMLDivElement, parsed: ParsedEventLine, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions, tagOverride?: string, 
/** Injectable clock for the computed `now` marker (§28.6b). Defaults to the
 *  live wall-clock; tests/snapshots pass a fixed date for determinism. */
nowDate?: Date, 
/** What an export draws as hidden (a share link's `htv`); a preview reads
 *  the container's set instead. */
hiddenOverride?: EventLineHidden): void;
/** A focus target: a single event (by its `data-evt` id, = source line), an era
 *  (by name), or a tag value (a legend category). `null` clears the focus. */
type EventLineFocus = {
    readonly kind: 'event';
    readonly id: string;
} | {
    readonly kind: 'era';
    readonly name: string;
} | {
    readonly kind: 'tag';
    readonly group: string;
    readonly value: string;
};
/**
 * Clear the preview-only legend-muted tag set persisted on a container (the
 * collapsed-to-dot categories from §28.5). View state is per-document, so a host
 * resets it when the source changes (switching files / edits) — the same
 * contract the app uses for live era collapse toggles. No-op if nothing is set.
 */
declare function clearEventLineMuted(container: HTMLElement): void;
/**
 * Pin a persistent focus on a rendered event-line — e.g. driven by the editor
 * cursor — dimming everything except the target, exactly like hover. Hovering
 * temporarily overrides the pin; leaving the diagram reverts to it. Pass `null`
 * to clear. No-op when the container holds no event-line SVG.
 */
declare function focusEventLine(container: HTMLElement, spec: EventLineFocus | null): void;
/** Tag group name → hidden values, both lower-case, as `htv` carries them. */
type EventLineHidden = ReadonlyMap<string, ReadonlySet<string>>;
/** Fired on the container, with the new set as `detail`, after the reader
 *  hides or shows a value from the legend. */
declare const EVENT_LINE_HIDDEN_EVENT = "dgmo-event-line-hidden";
/** The set a preview container holds (empty when nothing is hidden). */
declare function getEventLineHidden(container: Element): EventLineHidden;
/** Sets what a preview container hides, for the next render: a link's `htv`
 *  arriving, or a reader's click. Pass an empty map to show everything. */
declare function setEventLineHidden(container: Element, hidden: EventLineHidden): void;
declare function renderEventLineForExport(container: HTMLDivElement, parsed: ParsedEventLine, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, tagOverride?: string, nowDate?: Date, hiddenOverride?: EventLineHidden): void;

/** Bubbles from the entry whenever a pin is set, moved, cleared or restored.
 *  `detail`: `{ group, value }`, the value lower-cased as `data-legend-entry` holds it;
 *  `value` is null when nothing is pinned. */
declare const LEGEND_PIN_EVENT = "dgmo-legend-pin";
/** On the pinned entry. Baked hover CSS reads it like `:hover`. */
declare const LEGEND_PINNED_ATTR = "data-legend-pinned";
interface LegendPinDetail {
    group: string;
    value: string | null;
}

/** A resolved recurrence rule. Built by the parser, re-read by the ticker. */
interface RecurRule {
    /** How `on` binds to the cadence. */
    readonly kind: 'month-day' | 'nth-weekday' | 'last-weekday' | 'weekly' | 'interval';
    /** month-day: 0-11. */
    readonly month?: number | undefined;
    /** month-day: 1-31. */
    readonly day?: number | undefined;
    /** nth-weekday: 1-5. */
    readonly nth?: number | undefined;
    /** nth/last/weekly: 0 (Sun) – 6 (Sat). */
    readonly weekday?: number | undefined;
    /** time-of-day hour 0-23 (default 0). */
    readonly hour: number;
    /** time-of-day minute 0-59 (default 0). */
    readonly minute: number;
    /** No `at` time given → the occurrence is the whole DAY (see resolveNext). */
    readonly allDay: boolean;
    /** interval cadence unit. */
    readonly intervalUnit?: 'day' | 'week' | 'month' | undefined;
    /** interval multiplier (>= 1). */
    readonly intervalN?: number | undefined;
    /** interval anchor epoch ms (from `from <date>`). */
    readonly anchorMs?: number | undefined;
    /** IANA zone the anchor's wall-clock resolves in; undefined → viewer-local. */
    readonly tz?: string | undefined;
}
type CountUnits = 'human' | 'days' | 'full' | 'clock' | 'weeks' | 'words' | 'compound';
type RoundMode = 'up' | 'down' | 'nearest';
/** Which `full`-mode segments show. */
type Field = 'd' | 'h' | 'm' | 's';

interface ParsedCountdown {
    readonly type: 'countdown';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    /**
     * Canonical one-shot target string emitted verbatim into `data-dgmo-countdown`.
     * A bare `YYYY-MM-DD` stays a date (ticker resolves it to viewer-local
     * midnight); a datetime keeps its authored form; `now` resolves to a fixed
     * render-time instant. Null for recurring blocks.
     */
    readonly target: string | null;
    /**
     * The one-shot target resolved to absolute epoch ms (bare date → local
     * midnight; `now` → the render-time instant). Null for recurring blocks or an
     * unparseable target. For one-shot blocks this equals `resolvedMs`.
     */
    readonly targetMs: number | null;
    /** The recurrence rule, or null for one-shot blocks. */
    readonly rule: RecurRule | null;
    /**
     * The resolved next instant (epoch ms). For one-shot == the target; for
     * recurring == `resolveNext(rule, renderTime)`. Null when unresolvable.
     */
    readonly resolvedMs: number | null;
    /** Whether the resolved instant carries a meaningful time-of-day (drives footer). */
    readonly hasTime: boolean;
    /**
     * The recurrence anchor — the origin instant every calendar field is derived
     * from (epoch ms), or null for a one-shot `target` block. Also the ordinal's
     * zero point: the anchor occurrence is the 0th (decision #56).
     */
    readonly sinceMs: number | null;
    /**
     * Eyebrow template: `Nth` → ordinal word, `N` → the number. Null → NO eyebrow.
     * The ordinal is opt-in, because `since` is now mandatory on every recurring
     * block and numbering a standing meeting nobody asked to number is noise.
     */
    readonly sinceLabel: string | null;
    /**
     * IANA zone (`America/New_York`) the authored wall-clock times resolve in, so
     * a bare date / offset-free datetime / recurring `at` pins to an absolute
     * instant instead of drifting with the viewer's OS clock (spec §36 tz slot).
     * Null → viewer-local (v1 default). An explicit ISO offset always wins.
     */
    readonly tz: string | null;
    readonly units: CountUnits;
    readonly round: RoundMode;
    readonly fields: readonly Field[];
    readonly lang: string;
    /** Text shown on the occurrence day (recurring only). */
    readonly onDay: string | null;
    /** Explicit text shown once a one-shot target passes; null → count UP ("N ago"). */
    readonly expired: string | null;
    /**
     * Free-text note under the ancillary line — inline (`note buy flowers`) or a
     * `note` header + indented body lines. Simple markdown (**bold** / *italic* /
     * `code` / links / `- ` bullets), like `goal`'s caption.
     */
    readonly note: string | null;
    /**
     * Suppress the "you-are-here → event" calendar band. The band is **default-on**
     * for every date-bearing countdown (the renderer auto-picks the tier from the
     * span to the target — §36.6); `no-visual` collapses the chart to the header.
     */
    readonly noVisual: boolean;
    /** §1.9 `no-title` — the title is not drawn; `title` is kept for hover and aria. */
    readonly noTitle: boolean;
    /**
     * Draw the compact one-row shape (§36.6): title and date, the hero, and a mini
     * calendar on the right — about 80px against the full chart's ~180px. With
     * `no-visual` it is the title and hero alone.
     */
    readonly compact: boolean;
    /**
     * Resolved trailing-token / `color:` hex, if any. Sets the gradient's HOT
     * endpoint (the target color); defaults to red when unset.
     */
    readonly color?: string;
    /**
     * §1.9 fill family (`fill-solid` / `fill-outline`; absent ⇒ the legacy
     * saturated chips). Restyles the calendar-band chips only — the final-day
     * ring gauges are meters and stay saturated in every mode (§36.6).
     */
    readonly fillMode?: FillMode;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

/**
 * Resolve a one-shot target string to absolute epoch ms, or null if unparseable.
 * Thin back-compat wrapper over the canonical (tz-aware) `targetToMs` in
 * `./resolve` — a bare `YYYY-MM-DD` counts to `tz`-midnight (viewer-local when
 * `tz` is null); an ISO offset is always honored as an absolute instant.
 */
declare function targetToMs(target: string, tz?: string | null): number | null;
declare function parseCountdown(content: string, palette?: PaletteColors): ParsedCountdown;

declare function renderCountdown(container: HTMLDivElement, parsed: ParsedCountdown, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;
declare function renderCountdownForExport(container: HTMLDivElement, parsed: ParsedCountdown, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

/** Run one update pass over every countdown node inside `root`. */
declare function tickCountdowns(root?: ParentNode): void;
/**
 * Update `root` immediately, then (once per page) register a single 1s interval
 * that re-scans the whole document. Idempotent — safe to call on every render /
 * route change (mirrors remark's `clickHandlerBound` guard). No-op with no DOM.
 */
declare function startCountdowns(root?: ParentNode): void;

/** Which clock face the whole board renders. EITHER/OR — never both. */
type ClockFace = 'analog' | 'digital';
/**
 * What dimension drives each zone's color (`color-by <dimension>`). Time + label
 * render in the resolved solid color; the lane/column gets a soft wash of it. A
 * hand-set per-zone shade ("defined") always overrides the dimension for that
 * zone — `color-by` only fills the zones you did not color yourself.
 *   • `place`    — a distinct palette accent per place (identity, default)
 *   • `work`     — green in-hours / amber closing / grey off (needs `hours`)
 *   • `daylight` — warm sun-up / cool sun-down
 *   • `time`     — continuous dawn→dusk→night ramp by local hour
 *   • `none`     — neutral greyscale (`color-by none`)
 */
type ClockColorBy = 'place' | 'work' | 'daylight' | 'time' | 'none';
/** A resolved working window, applied in each row's OWN zone-local time. */
interface WorkWindow {
    /** Minutes past midnight the window opens (e.g. 9:00 → 540). */
    readonly startMin: number;
    /** Minutes past midnight the window closes (e.g. 17:00 → 1020). */
    readonly endMin: number;
    /**
     * Working days as a set keyed by the 3-letter weekday abbreviation the
     * `Intl` short weekday emits (`Mon`,`Tue`,…,`Sun`). A day maps to `true` when
     * it is a working day. Defaults to Mon–Fri when `hours` is given without
     * `days`.
     */
    readonly days: Record<string, boolean>;
}
/**
 * How a row's zone was named (§37.3). `iana` — a real, DST-aware zone reached by
 * a city name, an alias, or an explicit IANA id. `fixed` — a raw `UTC±HH:MM`
 * offset that never observes daylight saving (rendered with a "no DST" marker).
 */
type ClockZoneKind = 'iana' | 'fixed';
/** One place/person row on the board. */
interface ClockEntry {
    /** Whether the zone is a real IANA zone or a fixed UTC offset. */
    readonly kind: ClockZoneKind;
    /** The canonical display city ("New York"), or the offset label for a fixed row. */
    readonly place: string;
    /** The IANA zone ("America/New_York"), or the offset label ("UTC+5:30") when fixed. */
    readonly zone: string;
    /** Minutes east of UTC for a `fixed` row; null for an `iana` row. */
    readonly fixedOffsetMin: number | null;
    /** The display alias (`as <label>`), defaulting to `place`. */
    readonly label: string;
    /** Representative latitude for sundown math, or null when unknown. */
    readonly lat: number | null;
    /** Representative longitude for sundown math, or null when unknown. */
    readonly lon: number | null;
    /** Resolved trailing palette color (a faint row tint), or null. */
    readonly color: string | null;
    /** 1-based source line the entry was authored on. */
    readonly lineNumber: number;
}
interface ParsedClock {
    readonly type: 'clock';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    /** Board-level face. Default `digital`. */
    readonly face: ClockFace;
    /** 12-hour am/pm display when true (default), 24-hour when false (`time-24`). */
    readonly hours12: boolean;
    /** Whether the sundown/sunrise line is drawn (default on; `sun false` to hide). */
    readonly sun: boolean;
    /** `no-title` directive — suppress the title AND the working-window summary. */
    readonly noTitle: boolean;
    /** `direction lr` lays entries out as vertical columns (time on top); default rows. */
    readonly columns: boolean;
    /** What drives each zone's color. Default `place`; disable via `color-by none`. */
    readonly colorBy: ClockColorBy;
    /**
     * §1.9 fill family (`fill-solid` / `fill-outline`; absent ⇒ canonical tint).
     * Restyles only DECORATIVE surface tints (card, identity lane washes, dial
     * faces) — state-encoding fills (day/night, work status) keep their fills.
     */
    readonly fillMode?: FillMode;
    /** The working window, or null when no `hours` directive was given. */
    readonly work: WorkWindow | null;
    readonly entries: readonly ClockEntry[];
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseClock(content: string, palette?: PaletteColors): ParsedClock;

declare function renderClock(container: HTMLDivElement, parsed: ParsedClock, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;
declare function renderClockForExport(container: HTMLDivElement, parsed: ParsedClock, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

/** Run one update pass over every clock row inside `root`. */
declare function tickClocks(root?: ParentNode): void;
/**
 * Update `root` immediately, then (once per page) register a single 1s interval
 * that re-scans the whole document. Idempotent — safe to call on every render /
 * route change. No-op with no DOM.
 */
declare function startClocks(root?: ParentNode): void;

/**
 * A `UTC`/`GMT` fixed-offset token → minutes east of UTC, or null when it is not
 * one. Accepts bare `UTC`/`GMT` (→ 0), `UTC+1`, `UTC-7`, `UTC+5:30`, and the
 * unpunctuated `UTC+0530`. `GMT` is treated as an exact synonym of `UTC`. The
 * range is clamped to the real-world span (−12:00 … +14:00); anything outside is
 * rejected (returns null) so a typo like `UTC+99` falls through to an error
 * rather than rendering a nonsense clock.
 */
declare function parseFixedOffset(token: string): number | null;
/** A fixed offset (minutes east of UTC) → its canonical label (`UTC+5:30`, `UTC−7`, `UTC`). */
declare function formatOffsetLabel(offsetMin: number): string;

/** One resolvable place: a canonical display city and the IANA zone it maps to. */
interface GazetteerEntry {
    /** Canonical display city, e.g. "New York". */
    readonly city: string;
    /** IANA zone, e.g. "America/New_York". */
    readonly zone: string;
}
/** Normalize a name for matching: lowercase, fold accents, collapse whitespace. */
declare function normalizePlace(name: string): string;
/** The outcome of resolving a bare place name against the gazetteer. */
type PlaceResolution = {
    readonly kind: 'ok';
    readonly zone: string;
    readonly city: string;
} | {
    readonly kind: 'ambiguous';
    readonly candidates: readonly GazetteerEntry[];
} | {
    readonly kind: 'unknown';
    readonly suggestion: string | null;
};
/**
 * Resolve a bare place name (NOT an IANA id or UTC offset — the parser handles
 * those first) to a zone. Exact/alias hit → `ok`; a name mapping to multiple
 * zones → `ambiguous` with the candidates; nothing close → `unknown` with an
 * optional did-you-mean.
 */
declare function resolvePlace(name: string): PlaceResolution;
/** One autocomplete suggestion: a city, the zone it resolves to, and its live offset. */
interface ZoneSuggestion {
    readonly city: string;
    readonly zone: string;
    /** Current UTC offset label (`UTC+1`), computed live at `nowMs`. */
    readonly offsetLabel: string;
}
/**
 * Search the gazetteer for editor autocomplete. Matches `query` against city
 * names, aliases, and raw IANA text; ranks exact → prefix → substring, then
 * alphabetically. Offsets are computed live at `nowMs` so the dropdown shows the
 * current UTC offset next to each candidate. Returns up to `limit` results.
 */
declare function searchZones(query: string, nowMs: number, limit?: number): ZoneSuggestion[];

/** A named part annotation (`chest e: Primary` + bare-body notes). */
interface BodyPart {
    /** Canonical part name as written (label text). */
    readonly name: string;
    /** Tag metadata — keys are `tagAttrKey(group)` (e.g. `{ effort: 'Primary' }`). */
    readonly metadata: Readonly<Record<string, string>>;
    /** Bare indented body lines (markdown-light; `- ` bullets normalized). */
    readonly notes: readonly string[];
    readonly lineNumber: number;
    /**
     * Optional anatomical side (patient's own left/right) from a `left `/`right `
     * prefix, e.g. `right pec`. Aims the leader at just that side's component.
     */
    readonly side?: 'left' | 'right';
}
type BodyView = 'front' | 'back';
type BodySex = 'male' | 'female';
interface BodyOptions {
    /** Figure form: `muscle` (default) · `skin` · `skeletal` (reserved). */
    readonly form: 'muscle' | 'skin' | 'skeletal';
    /** `male` (default) · `female`. */
    readonly sex: BodySex;
    /** Requested views in declaration order — `['front']` default; both when the
     *  diagram names `front` and `back` (rendered side by side). */
    readonly views: readonly BodyView[];
    /** True when `no-legend` — hide the tag legend. */
    readonly noLegend: boolean;
    /** True when `no-title` — hide the diagram title. */
    readonly noTitle: boolean;
    /** §1.3 `active-tag <Group>|none`; absent ⇒ the first declared group. */
    readonly activeTag?: string;
    /** §1.9 fill family (`fill-solid` / `fill-outline`); absent ⇒ default fill. */
    readonly fillMode?: FillMode;
}
interface ParsedBody {
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly options: BodyOptions;
    readonly tagGroups: readonly TagGroup[];
    readonly parts: readonly BodyPart[];
    readonly diagnostics: readonly DgmoError[];
    readonly error?: DgmoError;
}
/** A resolvable catalog entry: its path geometry + a baked leader anchor. */
interface BodyPartGeometry {
    readonly paths: readonly string[];
    /** Union centroid — used for gutter side (L/R) + vertical ordering. */
    readonly anchor: {
        readonly x: number;
        readonly y: number;
    };
    /**
     * Centroids of each disjoint muscle component (e.g. left + right pec). The
     * renderer aims a leader at whichever component sits nearest the label, so a
     * bilateral muscle connects to the side it's labelled on — not the midline.
     */
    readonly centers?: ReadonlyArray<{
        readonly x: number;
        readonly y: number;
    }>;
}
/** One figure: silhouette + muscle geometry + catalog lookup. */
interface BodyFigure {
    /** SVG viewBox, e.g. `"0 0 724 1448"`. */
    readonly viewBox: string;
    /** True visible extent of the figure (outline + head + hair) in viewBox
     *  coords — used to align/scale figures by real body size, not the padded
     *  viewBox, so front/back line up exactly. */
    readonly contentBox: {
        readonly x: number;
        readonly y: number;
        readonly w: number;
        readonly h: number;
    };
    /** Silhouette outline path `d`. */
    readonly outline: string;
    /** Every muscle path `d` (gray base fill). */
    readonly base: readonly string[];
    /** Head silhouette path(s) — excluded from `outline`; used by skin form. */
    readonly headPaths: readonly string[];
    /** Hair path(s) — drawn atop the head in skin form. */
    readonly hairPaths: readonly string[];
    /** Catalog: canonical name (fine or slug-group) → geometry + anchor. */
    readonly parts: Readonly<Record<string, BodyPartGeometry>>;
}

declare function parseBody(content: string, palette?: PaletteColors): ParsedBody;

declare function renderBody(container: HTMLDivElement, parsed: ParsedBody, palette: PaletteColors, _isDark: boolean, _onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions, tagOverride?: string): void;
declare function renderBodyForExport(container: HTMLDivElement, parsed: ParsedBody, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, tagOverride?: string): void;

interface ParsedLiveLink {
    readonly type: 'live-link';
    /**
     * The headline. `null` for the shorthand form (`live-link <id>`), where the
     * title slot carries the target instead of a name — see §38.3.
     */
    readonly title: string | null;
    readonly titleLineNumber: number;
    /**
     * The diagram id, resolved through the shared reference parser. `null` when
     * absent or unparseable. We store the ID and not the URL on purpose:
     * everything downstream fetches by id, and keeping the raw string too would
     * give two representations of one fact.
     */
    readonly id: string | null;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseLiveLink(content: string): ParsedLiveLink;

/**
 * The reference card for one pointer.
 *
 * Two forms (§38.3), and the difference is not cosmetic: the shorthand has no
 * title, so the ID becomes the headline. A card whose headline is blank reads
 * as broken rather than brief.
 */
declare function renderLiveLinkCard(parsed: ParsedLiveLink, palette: PaletteColors, theme: 'light' | 'dark' | 'transparent'): string;

/** Render face. `bar` is the default (no mode flag). */
type GoalMode = 'bar' | 'thermometer' | 'gauge';
interface GoalOptions {
    /** Hide the `%` label and the band label after it. */
    readonly noPercent: boolean;
    /** Hide the raw value labels. */
    readonly noValue: boolean;
    /** §1.9 fill family; undefined ⇒ canonical 25% tint. */
    readonly fillMode: 'solid' | 'outline' | undefined;
    /** Hide the banner title. */
    readonly noTitle: boolean;
    /** Fill takes the palette colour, not the band (status) colour. */
    readonly noAutoColor: boolean;
    /** Suppress the `note` description block even when one is present. */
    readonly noNote: boolean;
    /** Drop the band ribbon and its labels. */
    readonly noRibbon: boolean;
    /** Keep the ribbon, hide the band names on it. */
    readonly noRibbonLabels: boolean;
    /** Several measures: put every row on one scale. */
    readonly sharedScale: boolean;
}
/** One band, resolved to an absolute start value. Runs to the next band's start. */
interface GoalBand {
    readonly start: number;
    readonly label: string | null;
    /** Resolved colour when the line named one; null ⇒ the position ramp. */
    readonly color: string | null;
    readonly lineNumber: number;
}
/** One measure: a single goal, or one row of a bullet chart. */
interface GoalMeasure {
    /** `[Measure]` header text; null for a single goal. */
    readonly name: string | null;
    readonly lineNumber: number | null;
    /** Current value (raw; may be negative or exceed target). */
    readonly actual: number;
    /** Goal value. `0` when missing/invalid — the renderer draws a 0% shell. */
    readonly target: number;
    /** False when `target` was missing or ≤ 0 (an error was emitted). */
    readonly hasTarget: boolean;
    /** Header / title-line colour: sets the fill. */
    readonly color?: string;
    /**
     * Resolved bands, ascending. With no `bands` block these are the hidden
     * default (0% red, 50% orange, 80% green) and `explicitBands` is false.
     */
    readonly bands: readonly GoalBand[];
    /** True when a `bands` block applies (own or top-level) — draws the ribbon. */
    readonly explicitBands: boolean;
    /** True when this measure has its own `bands` block (bullet label rule). */
    readonly ownBands: boolean;
    /** Where the scale ends: max(target, closing edge, actual) with bands; else target. */
    readonly scaleEnd: number;
}
interface ParsedGoal {
    readonly type: 'goal';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    /** Optional free-text caption shown under the value (via `note <text>`). */
    readonly description: string | null;
    readonly mode: GoalMode;
    /** True when `[Measure]` headers made rows (the bullet chart). */
    readonly multi: boolean;
    /** One entry for a single goal; one per `[Measure]` otherwise. */
    readonly measures: readonly GoalMeasure[];
    /** `format` / `unit` / `locale` for every value printed (§16.1.4, #3495). */
    readonly numberFormat?: NumberFormatSpec;
    readonly options: GoalOptions;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseGoal(content: string, palette?: PaletteColors): ParsedGoal;

declare function renderGoal(container: HTMLDivElement, parsed: ParsedGoal, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;
declare function renderGoalForExport(container: HTMLDivElement, parsed: ParsedGoal, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

/** One calendar day, as a UTC day number (days since 1970-01-01). */
type DayNumber = number;
/** How the days are arranged (§41.3). */
type CalendarLayout = 'weeks' | 'months' | 'month';
/**
 * A number group (§41.5): `heat Name [as a] [low] [high]`, with indented
 * `unit` and `max`, or the implied group bare numbers form when no `heat`
 * line exists.
 */
interface CalendarNumberGroup {
    /** The pill's name; for the implied group, made from `unit`. */
    readonly name: string;
    readonly alias?: string;
    /** Metadata key the marks are stored under (`tagAttrKey(name)`). */
    readonly key: string;
    /** Singular, as written; the renderer makes it plural. */
    readonly unit?: string;
    /** Pins the top band at this value. */
    readonly max?: number;
    /** Up to two palette colour names (§14.9). */
    readonly low?: string;
    readonly high?: string;
    /** True for the group bare numbers form with no `heat` line. */
    readonly implied: boolean;
    readonly lineNumber: number;
}
/** Every group in declaration order, as the legend lists them. */
type CalendarGroupRef = {
    readonly kind: 'number';
    readonly key: string;
    readonly name: string;
} | {
    readonly kind: 'tag';
    readonly key: string;
    readonly name: string;
};
interface CalendarDay {
    /** UTC day number. */
    readonly day: DayNumber;
    /** `YYYY-MM-DD`. */
    readonly date: string;
    /** Number marks by group key; marks written twice add up. */
    readonly numbers: Readonly<Record<string, number>>;
    /** Tag marks by group key, in the group's own spelling of the value. */
    readonly tags: Readonly<Record<string, string>>;
    /** The first source line that wrote this date. */
    readonly lineNumber: number;
}
/** A named thing on one day or a range of days (§41.4). */
interface CalendarEvent {
    readonly name: string;
    /** First and last day, inclusive, clipped to the span. */
    readonly start: DayNumber;
    readonly end: DayNumber;
    /** Tag values by tag-group key, in the group's own spelling. */
    readonly tags: Readonly<Record<string, string>>;
    /** Indented note lines, raw (simple markdown). */
    readonly notes: readonly string[];
    readonly lineNumber: number;
}
interface ParsedCalendar {
    readonly type: 'calendar';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** `format` and `locale` for every amount printed (§16.1.4, #3495). The
     *  calendar's own `unit` stays on its number groups. */
    readonly numberFormat?: NumberFormatSpec;
    readonly title?: string;
    readonly titleLineNumber?: number;
    /** `year YYYY`, when written. */
    readonly year?: number;
    /** First and last day drawn, inclusive. */
    readonly start: DayNumber;
    readonly end: DayNumber;
    /** `week-start monday` sets 1; Sunday (0) is the default. */
    readonly weekStart: 0 | 1;
    /** The arrangement; `layout …`, else `month` when any event exists. */
    readonly layout: CalendarLayout;
    /** `orientation-horizontal`: months as rows in `layout months`. */
    readonly horizontal: boolean;
    /** `months-per-row N` (1–6), for `layout month`. */
    readonly monthsPerRow?: number;
    /** The legend label for a blank tag day (`empty <label>`). */
    readonly emptyLabel: string;
    /** `fill-tint` (default), `fill-solid` or `fill-outline`, for event bars. */
    readonly fillMode: FillMode | 'tint';
    readonly numberGroups: readonly CalendarNumberGroup[];
    /** `tag Name` groups, with their values and colours. */
    readonly tagGroups: readonly TagGroup[];
    /** Every group in declaration order; the first is the open pill. */
    readonly groups: readonly CalendarGroupRef[];
    /** Days with a mark inside the span, in date order. */
    readonly days: readonly CalendarDay[];
    /** Events inside the span, in source order. */
    readonly events: readonly CalendarEvent[];
    /**
     * `now-marker <value>` (§2B, #2816): a ring on that day, plus a tab where
     * the layout has room. Null when absent; the calendar draws no today mark
     * of its own.
     */
    readonly nowMarker: NowMarker | null;
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseCalendar(content: string): ParsedCalendar;
/** The legend's open group: `override` (the app's switcher) first, then
 *  `active-tag`, then the first declared. `null` = no colour. */
declare function resolveCalendarActiveGroup(parsed: Pick<ParsedCalendar, 'groups' | 'options' | 'tagGroups' | 'numberGroups'>, override?: string | null): CalendarGroupRef | null;

interface CalendarRenderOptions {
    exportMode?: boolean;
    /**
     * The open legend pill, by group name; `null` draws no colour. Absent →
     * the source's `active-tag`, else the first group (§41.5).
     */
    activeTagGroup?: string | null;
    /**
     * Called with a group's name when a reader clicks its pill. Absent → the
     * chart redraws itself with that pill open.
     */
    onActiveGroupChange?: (groupName: string) => void;
}
declare function renderCalendar(container: HTMLElement, parsed: ParsedCalendar, palette: PaletteColors, isDark: boolean, options?: CalendarRenderOptions): void;

/** The reserved `type:` values; the type picks the shape. */
declare const ENTITY_TYPES: readonly ["corporation", "partnership", "individual", "trust"];
type EntityType = (typeof ENTITY_TYPES)[number];
interface OwnershipEntity {
    /** Stable id, `e1`, `e2`, … in declaration order. */
    readonly id: string;
    readonly name: string;
    readonly type: EntityType;
    /** Tag values keyed by the group's attr key (`jurisdiction: UK`). */
    readonly metadata: Readonly<Record<string, string>>;
    /** Free description lines (§34.6 simple markdown), in source order. */
    readonly description: readonly string[];
    /** True when the entity is not in the main tree (a fund, a person). */
    readonly outside: boolean;
    /** Indent-0 entities have no tree parent. */
    readonly treeParentId: string | null;
    readonly lineNumber: number;
}
interface OwnershipLink {
    readonly id: string;
    readonly ownerId: string;
    readonly ownedId: string;
    /** The stake, 0 < pct ≤ 100. */
    readonly pct: number;
    /** As written, without the `%` (`33.3`). */
    readonly pctText: string;
    /** `->` form: a cross-holding or an outside owner's stake. */
    readonly arrow: boolean;
    readonly lineNumber: number;
}
interface ParsedOwnership {
    readonly type: 'ownership';
    readonly title?: string;
    readonly titleLineNumber?: number;
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    /** Entities in declaration order; the first in-group one is the root. */
    readonly entities: readonly OwnershipEntity[];
    readonly links: readonly OwnershipLink[];
    readonly rootId: string | null;
    readonly tagGroups: readonly TagGroup[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseOwnership(content: string, palette?: PaletteColors): ParsedOwnership;

interface OwnershipRenderOptions {
    activeTagGroup?: string | null;
    exportMode?: boolean;
}
declare function renderOwnership(container: HTMLElement, parsed: ParsedOwnership, palette: PaletteColors, isDark: boolean, options?: OwnershipRenderOptions): void;

type BracketMode = 'single-elim' | 'double-elim';
/** One authored match line. `p1` is left of the keyword (= winner if decided). */
interface RawMatch {
    /** Left operand — the winner for a `beats` line. */
    readonly p1: string;
    /** Right operand — the loser for a `beats` line. */
    readonly p2: string;
    /** True for `beats` (decided); false for `vs` (pending). */
    readonly decided: boolean;
    /** Cosmetic score text (`2-1`), if present. Never changes the winner (§3). */
    readonly score: string | null;
    /** Owning side label, or null for an indent-0 championship / single ladder. */
    readonly side: string | null;
    /** Home competitor for this match (`@ Name`), or null. */
    readonly home: string | null;
    /** Prose commentary lines indented under the match (`- ` → •, inline md). */
    readonly commentary: readonly string[];
    readonly lineNumber: number;
}
/** A `seed N Name` declaration (seeded mode only). */
interface RawSeed {
    readonly seed: number;
    readonly name: string;
    readonly side: string | null;
    readonly lineNumber: number;
}
interface BracketSide {
    readonly label: string;
    /** Resolved trailing-token color for the side, if any. */
    readonly color?: string;
}
/** A round/column: its name plus an optional color (tints the label + column). */
interface RoundDef {
    readonly name: string;
    readonly color?: string;
}
interface ParsedBracket {
    readonly type: 'bracket';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly mode: BracketMode;
    /** True when any `seed` line was present → full-skeleton (day-0) rendering. */
    readonly seeded: boolean;
    /** Column definitions from `rounds` (entry round → inner), each colorable. */
    readonly roundNames: readonly RoundDef[];
    readonly sides: readonly BracketSide[];
    readonly matches: readonly RawMatch[];
    readonly seeds: readonly RawSeed[];
    /** Tag groups (block/org idiom) — a competitor's tag colors its box outline. */
    readonly tagGroups: readonly TagGroup[];
    /** competitor name → its metadata (`{ tk: 'MLB Ballpark' }`). */
    readonly competitorMeta: ReadonlyMap<string, Record<string, string>>;
    /** Resolved active tag group name (drives outline color + legend), or null. */
    readonly activeTag: string | null;
    /** Hide the tag legend. */
    readonly noLegend: boolean;
    /** §1.9 `no-title` — hide the banner title (`title` is kept). */
    readonly noTitle?: boolean;
    /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
    readonly legendInline?: boolean;
    /** Suppress round/column labels (`no-round`). */
    readonly noRounds: boolean;
    /**
     * Winner accent color override; default blue. Set by a trailing color token
     * on the title line (§1.5).
     */
    readonly accentColor?: string;
    /** §1.9 fill family (`fill-solid` / `fill-outline`); absent ⇒ 25% tint. */
    readonly fillMode?: FillMode;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseBracket(content: string, palette?: PaletteColors): ParsedBracket;

declare function renderBracket(container: HTMLDivElement, parsed: ParsedBracket, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;
declare function renderBracketForExport(container: HTMLDivElement, parsed: ParsedBracket, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

interface ConnectorPoint {
    /** The child match this connector leaves from. */
    readonly matchId: number;
    readonly x: number;
    /** Origin y. For a decided child this is the winner box; for an undecided
     *  child `yA`/`yB` are its two boxes (renderer draws a `]` merge). */
    readonly y: number;
    readonly yA: number;
    readonly yB: number;
}
interface LaidMatch {
    /** Unique match id within this layout — the hover keys off it. */
    readonly id: number;
    /** Ids of the matches whose winners feed this one (0–2). */
    readonly feeders: readonly number[];
    readonly round: number;
    readonly side: string | null;
    /** Center x of this match's two boxes. */
    readonly x: number;
    /** Center y between the two boxes. */
    readonly y: number;
    readonly top: string | null;
    readonly bot: string | null;
    readonly winner: 'top' | 'bot' | null;
    readonly score: string | null;
    /** Both participants known but undecided (`vs`). */
    readonly pending: boolean;
    readonly isChampionship: boolean;
    /** Origin point of the connector into the top box (child winner), or null. */
    readonly topFrom: ConnectorPoint | null;
    readonly botFrom: ConnectorPoint | null;
    /** Prose commentary lines rendered under the match. */
    readonly commentary: readonly string[];
    /** Explicit home competitor (`@ Name`), or null. */
    readonly home: string | null;
    readonly lineNumber: number | null;
}
interface ColumnLabel {
    readonly x: number;
    readonly label: string;
    /** Round color — tints the label and shades the column. */
    readonly color?: string;
}
interface BracketLayout {
    readonly matches: readonly LaidMatch[];
    readonly columns: readonly ColumnLabel[];
    readonly sideLabels: readonly {
        x0: number;
        x1: number;
        label: string;
        color?: string;
    }[];
    readonly width: number;
    readonly height: number;
    readonly champion: string | null;
    readonly diagnostics: readonly DgmoError[];
}
declare function layoutBracket(parsed: ParsedBracket): BracketLayout;

type VCNodeKind = 'commit' | 'merge' | 'cherry';
type VCCommitType = 'normal' | 'highlight' | 'reverse';
type VCDirection = 'LR' | 'TB';
/** A node on the commit DAG (commit / merge / cherry-pick). */
interface VCNode {
    readonly key: number;
    readonly branch: string;
    /** Lane index (the branch's row/column). */
    lane: number;
    /** Topological position along the time axis. */
    readonly seq: number;
    readonly kind: VCNodeKind;
    /** Commit message (the bare line text), or null for an empty/dotless commit. */
    readonly message: string | null;
    readonly type: VCCommitType;
    /** Short SHA — shown only when authored via `id:` (else null). */
    readonly id: string | null;
    /** Release/ref tag rendered as a pill badge. */
    readonly tag: string | null;
    readonly lineNumber: number;
    /** Previous node on the same branch (straight lane segment). */
    prev: number | null;
    /** Branch-point parent (rounded elbow into the first commit of a new branch). */
    parent: number | null;
    /** Merge source tip. */
    mergeFrom: number | null;
    /** Cherry-pick source. */
    cherryFrom: number | null;
    /** Reverted commit (dashed link, reverse styling). */
    revertFrom: number | null;
    /** Squash source tip (dashed link; source commits ghosted). */
    squashFrom: number | null;
    /** Rebase: the solid copy this (faded) original was replayed to. */
    movedTo: number | null;
    /** Faded/dashed abandoned commit (rebase original / reset orphan / squash source). */
    ghost: boolean;
}
interface VCAheadBehind {
    readonly ahead: number;
    readonly behind: number;
}
interface VCBranch {
    readonly name: string;
    readonly lane: number;
    /** Named color token (§1.5), or null → auto by lane order. */
    readonly colorToken: string | null;
    /** Explicit `order:` override, or null → declaration order. */
    readonly order: number | null;
    /** Key of the branch's current tip node, or null if empty. */
    tip: number | null;
    /** Ahead/behind vs an `origin/<name>` ref, or null. */
    ab: VCAheadBehind | null;
}
interface VCRef {
    readonly name: string;
    /** Node the pointer sits on, or null if unresolved. */
    readonly atKey: number | null;
    /** Remote-tracking (origin/…) → ghosted pill. */
    readonly remote: boolean;
    /** HEAD pointer. */
    readonly head: boolean;
    readonly lineNumber: number;
}
interface VCNote {
    readonly num: number;
    readonly anchorKey: number | null;
    readonly text: string;
    /** Trailing colour word (§1.5) — fills the note's badge. Name, not hex. */
    readonly color?: string;
    readonly lineNumber: number;
}
interface VCOptions {
    readonly direction: VCDirection;
    readonly noLabels: boolean;
    readonly noLanes: boolean;
    readonly noHead: boolean;
    /** §1.9 `no-title` — hide the banner title (`title` is kept). */
    readonly noTitle?: boolean;
}
interface ParsedVersionControl {
    readonly type: 'version-control';
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly nodes: readonly VCNode[];
    readonly branches: readonly VCBranch[];
    readonly refs: readonly VCRef[];
    readonly notes: readonly VCNote[];
    readonly options: VCOptions;
    readonly diagnostics: readonly DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseVersionControl(content: string, palette?: PaletteColors): ParsedVersionControl;

declare function renderVersionControl(container: HTMLDivElement, parsed: ParsedVersionControl, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;
declare function renderVersionControlForExport(container: HTMLDivElement, parsed: ParsedVersionControl, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

interface RingLayer {
    readonly label: string;
    readonly lineNumber: number;
    /** Optional palette color name (red/green/blue/…). */
    readonly color?: string;
    /** Description lines — from bare pipe shorthand or indented body. */
    readonly description: readonly string[];
    /** Unconsumed pipe metadata (reserved for future use). */
    readonly metadata: Readonly<Record<string, string>>;
}
interface ParsedRing {
    readonly type: 'ring';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string;
    readonly titleLineNumber: number;
    /** Source order: layers[0] = innermost (filled disc); last = outermost ring. */
    readonly layers: readonly RingLayer[];
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

/**
 * Parse a `.dgmo` ring diagram document.
 *
 * Top of file = innermost ring (rendered as a filled disc).
 * Last layer in source = outermost ring.
 */
declare function parseRing(content: string): ParsedRing;

/**
 * Render a ring diagram into the given container.
 */
declare function renderRing(container: HTMLDivElement, parsed: ParsedRing, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;
/**
 * Render for CLI/export (no click handlers).
 */
declare function renderRingForExport(container: HTMLDivElement, parsed: ParsedRing, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

/** What a bar is: a change up, a change down, or a total from zero. */
type WaterfallKind = 'rise' | 'fall' | 'total';
interface WaterfallRow {
    readonly label: string;
    readonly kind: WaterfallKind;
    /** The number the bar prints: the signed change of a step, or the level of a
     *  total. */
    readonly value: number;
    /** Where the bar starts and ends on the value axis. A step floats from the
     *  running total before it to the one after it; a total runs from 0. */
    readonly from: number;
    readonly to: number;
    /** An authored trailing colour name (§1.5), which overrides the rise / fall /
     *  total hue. Resolved against the palette when drawn. */
    readonly color?: string;
    readonly lineNumber: number;
}
interface ParsedWaterfall {
    readonly type: 'waterfall';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title?: string;
    readonly titleLineNumber?: number;
    /** The rows in source order, already walked. */
    readonly rows: readonly WaterfallRow[];
    /** `lower-better`: a rise is bad (a cost bridge), so it takes red. */
    readonly directionDown: boolean;
    /** `no-connectors` turns the dashed running-total connectors off. */
    readonly connectors: boolean;
    /** `no-value` turns the value labels off. */
    readonly values: boolean;
    /** `orientation-horizontal`: steps down the left. */
    readonly horizontal: boolean;
    /** `format`, `unit`, `locale` (#1831). */
    readonly numberFormat?: NumberFormatSpec;
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseWaterfall(content: string): ParsedWaterfall;

declare function renderWaterfall(container: HTMLDivElement, parsed: ParsedWaterfall, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;

/** The seven mark sets a scale draws with (`tag … marks <set>`). */
type ComparisonMarkSet = 'circles' | 'checks' | 'stars' | 'dots' | 'numbers' | 'arrows' | 'signs';
/** One value of a scale: its label, the mark it draws and its colour. */
interface ComparisonScaleValue {
    readonly value: string;
    /** A mark word of the scale's set (`half`, `check`, `3`). */
    readonly mark: string;
    /** An authored colour NAME, resolved against the palette when drawn. */
    readonly color?: string;
    /** The ramp position, 0 (red) to 1 (green), for a coloured scale value
     *  with no colour of its own. Absent: the mark draws in the ink colour. */
    readonly ramp?: number;
    /** A verdict preset's no-change middle (`flat`, `same`): drawn gray, not
     *  on the ramp. */
    readonly neutral?: boolean;
    readonly lineNumber: number;
}
/** A scale: a declared `tag … marks <set>` group, or a built-in preset. */
interface ComparisonScale {
    /** The preset id, or the tag group's name. */
    readonly name: string;
    readonly alias?: string;
    readonly set: ComparisonMarkSet;
    readonly values: readonly ComparisonScaleValue[];
    readonly preset: boolean;
    /** The built-in scale a declared one of the same name extends (#2917). */
    readonly extends?: string;
    /** 0 for a preset. */
    readonly lineNumber: number;
}
type ComparisonDirection = 'lower-better' | 'higher-better';
interface ComparisonCriterion {
    readonly name: string;
    /** Name of the row's scale (key into `ParsedComparison.scales`). */
    readonly scale: string;
    readonly direction?: ComparisonDirection;
    /** Index into `ParsedComparison.groups`, when indented under a `[Group]`. */
    readonly group?: number;
    readonly lineNumber: number;
}
interface ComparisonGroup {
    readonly name: string;
    /** An authored colour NAME, resolved when drawn. */
    readonly color?: string;
    /** `[Group] … collapsed`: the group starts folded to its band (#2875). */
    readonly collapsed?: boolean;
    readonly lineNumber: number;
}
/** What one cell holds. */
type ComparisonCellValue = {
    readonly kind: 'mark';
    readonly value: string;
} | {
    readonly kind: 'number';
    readonly value: number;
    /** The text as written, drawn as is. */
    readonly raw: string;
    /** Currency symbol plus suffix, whitespace removed (`$`, `%`, `/mo`). */
    readonly unit: string;
} | {
    readonly kind: 'text';
    readonly text: string;
};
interface ComparisonCell {
    readonly criterion: number;
    readonly value: ComparisonCellValue;
    /** The note lines indented under the cell line, as written. */
    readonly note: readonly string[];
    /** Cell-colour tag values: group key (`tagAttrKey`) → value. */
    readonly tags: Readonly<Record<string, string>>;
    readonly lineNumber: number;
}
interface ComparisonOption {
    readonly name: string;
    readonly cells: readonly ComparisonCell[];
    readonly lineNumber: number;
}
interface ParsedComparison {
    readonly type: 'comparison';
    /** `subtitle`, `footnote`, `align` … (#1827). */
    readonly frame?: ChartFrame;
    readonly title?: string;
    readonly titleLineNumber?: number;
    /** `direction-tb`: options down the side, criteria across the top. */
    readonly direction: 'lr' | 'tb';
    /** The chart-default scale's name. */
    readonly defaultScale: string;
    /** Every scale a row uses or the source declares, by name. */
    readonly scales: Readonly<Record<string, ComparisonScale>>;
    /** Tag groups with no `marks`: they tint cells. */
    readonly tagGroups: readonly TagGroup[];
    readonly groups: readonly ComparisonGroup[];
    readonly criteria: readonly ComparisonCriterion[];
    readonly options: readonly ComparisonOption[];
    /** Index of the `highlight` option. */
    readonly highlight?: number;
    /** The colour word on that option's `highlight` line, if any. */
    readonly highlightColor?: string;
    /** Header options as read (`no-legend`, `active-tag`, `no-title`). */
    readonly settings: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseComparison(content: string, palette?: PaletteColors): ParsedComparison;

interface ComparisonRenderOptions {
    activeTagGroup?: string | null;
    exportMode?: boolean;
    /**
     * Names of the criteria groups drawn folded to their band (#2875). Absent,
     * the source's `collapsed` markers decide; given, it is the whole set — the
     * app seeds it from {@link collapsedComparisonGroupsFromSource} and a click
     * on a band's `data-group-toggle` adds or removes the name.
     */
    collapsedGroups?: ReadonlySet<string>;
}
declare function renderComparison(container: HTMLElement, parsed: ParsedComparison, palette: PaletteColors, isDark: boolean, options?: ComparisonRenderOptions): void;

/**
 * Names of every criteria group the SOURCE marks collapsed
 * (`[People] purple collapsed`), unioned with optional runtime groups given as
 * header LINE NUMBERS — the form a share link carries them in
 * (`viewState.cs`). The static render folds from this; the app seeds its own
 * `collapsedGroups` state from it (no second argument) so a click can still
 * expand.
 */
declare function collapsedComparisonGroupsFromSource(parsed: ParsedComparison, interactiveLines?: Iterable<number>): Set<string>;

type QrKind = 'link' | 'wifi' | 'contact' | 'event' | 'place' | 'payload';
/** One `field: value` line under the kind. */
interface QrField {
    readonly value: string;
    readonly lineNumber: number;
}
/** The option words (§45.5). `palette` and `aspect` are lifted by `render()`. */
interface QrOptions {
    readonly direction: 'tb' | 'lr';
    /** Absent: the tinted title band. */
    readonly fillMode?: FillMode;
    readonly noDetails: boolean;
    readonly noTitle: boolean;
    /** Absent: a place opens the phone's own map app (`geo:`). */
    readonly maps?: 'google' | 'apple';
    readonly mecard: boolean;
}
interface ParsedQr {
    readonly type: 'qr';
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    /** `subtitle`, `footnote`, `align` … */
    readonly frame?: ChartFrame;
    readonly kind: QrKind | null;
    readonly kindLineNumber: number | null;
    /** The text of a `link` or `payload`, as written. */
    readonly text: string | null;
    /** The kind's fields as written, by name; an empty one is left out. */
    readonly fields: Readonly<Record<string, QrField>>;
    readonly options: QrOptions;
    /** Exactly what the code holds, or null when no code can be drawn. */
    readonly payload: string | null;
    readonly diagnostics: readonly DgmoError[];
    /** Why there is no code, or null. */
    readonly error: string | null;
}

declare function parseQr(content: string): ParsedQr;

/** `true` is a dark square; `modules[row][column]`, quiet zone left out. */
type QrMatrix = readonly (readonly boolean[])[];
/**
 * Encode `payload` at error correction level M. The encoder is loaded here and
 * nowhere else, so only a `qr` chart pays for it.
 */
declare function encodeQr(payload: string): Promise<QrMatrix>;

declare function renderQr(container: HTMLElement, parsed: ParsedQr, matrix: QrMatrix, palette: PaletteColors, dims?: D3ExportDimensions): void;

/** One `series` name: a column of values, drawn as one colour of dot. */
interface DotSeries {
    readonly name: string;
    /** An authored trailing colour name (§1.5), resolved when drawn. */
    readonly color?: string;
    readonly lineNumber: number;
}
interface DotRow {
    readonly label: string;
    /** One value per series, in `series` order. */
    readonly values: readonly number[];
    readonly lineNumber: number;
}
/** `sort gap` / `sort <series>` / `sort name`; absent ⇒ as written. */
type DotSort = {
    readonly by: 'gap';
} | {
    readonly by: 'name';
} | {
    readonly by: 'series';
    readonly index: number;
};
/** `connector change` colours each connector by its row's rise or fall;
 *  `connector change lower-better` flips it, for when a fall is good. */
type DotConnector = 'grey' | 'change' | 'change-lower-better';
interface ParsedDot {
    readonly type: 'dot';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title?: string;
    readonly titleLineNumber?: number;
    /** The `series` names; empty when the chart has one value per row and no
     *  `series` line. */
    readonly series: readonly DotSeries[];
    /** The rows in drawn order: sorted when `sort` is set, else as written. */
    readonly rows: readonly DotRow[];
    readonly sort?: DotSort;
    /** `gap`: print last − first at each row's right end. */
    readonly gap: boolean;
    readonly connector: DotConnector;
    /** The `x-axis` range and scale (#1830, decision #60). */
    readonly xAxis?: AxisSpec;
    /** `format`, `unit`, `locale` (#1831). */
    readonly numberFormat?: NumberFormatSpec;
    readonly options: Readonly<Record<string, string>>;
    readonly diagnostics: readonly DgmoError[];
    readonly error: string | null;
}

declare function parseDot(content: string): ParsedDot;

declare function renderDot(container: HTMLDivElement, parsed: ParsedDot, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions): void;

/** Runtime color mode for a treemap. Default resolved from source; the app's
 *  legend/settings switcher overrides it live without editing source. */
type TreemapColorMode = 'tag' | 'heat' | 'branch';
interface TreemapNode {
    readonly id: string;
    readonly label: string;
    /**
     * Leaf size = the bare trailing number. `undefined` for branches (the layout
     * auto-sums descendants) and for value-less leaves (treated as 0 + a warning).
     */
    value?: number;
    /** Optional per-node heat metric (`heat:`), drives the color-by-value ramp. */
    heat?: number;
    readonly metadata: Record<string, string>;
    readonly children: TreemapNode[];
    readonly lineNumber: number;
}
interface TreemapOptions {
    /** Label for the heat ramp (`heat <Label> …`). */
    heatLabel?: string;
    /** Explicit ramp colors peeled from the `heat` directive (0–2, named only). */
    readonly heatColors: string[];
    /** `depth N` — render budget (interactive only); undefined = unlimited. */
    maxDepth?: number;
    noValues: boolean;
    noPercent: boolean;
    noHeaders: boolean;
    noLegend: boolean;
    /** §1.9 `no-title` — hide the banner title (`parsed.title` is kept). */
    noTitle: boolean;
    /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
    legendInline?: boolean;
    /** §1.9 fill family; undefined ⇒ canonical 25% tint. */
    fillMode: 'solid' | 'outline' | undefined;
    /** `sunburst` — render as concentric rings instead of rectangles. */
    sunburst: boolean;
    /** `icicle` — render as bands: root on the left, one column per depth level,
     *  each node's height its share of the whole. */
    icicle: boolean;
}
interface ParsedTreemap {
    readonly type: 'treemap';
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    readonly roots: TreemapNode[];
    readonly tagGroups: TagGroup[];
    /** §1.11 emphasis: `highlight <Name>[, <Name>…]` names nodes (#1829). */
    readonly emphasis?: EmphasisDirective;
    /** `format` / `unit` / `locale` for the cell values (§16.1.4, #3495). */
    readonly numberFormat?: NumberFormatSpec;
    /** True when any `heat:` value or a `heat` directive was declared. */
    readonly hasHeat: boolean;
    /** Raw `active-tag` directive value (§24C.6) — source-level pre-selection of
     *  the resting color dimension. `undefined` = directive absent. */
    activeTag?: string;
    /** Line of the `active-tag` directive (diagnostics anchor). */
    activeTagLineNumber?: number;
    /** Source-declared default color mode. Resolution (decision #48): the
     *  `active-tag` directive when it names a known dimension, else the
     *  universal heat > tag > branch precedence (map §24B.4 / b&l §14.9). */
    readonly defaultColorMode: TreemapColorMode;
    readonly options: TreemapOptions;
    readonly diagnostics: DgmoError[];
    readonly error: string | null;
}

declare function parseTreemap(content: string, palette?: PaletteColors): ParsedTreemap;

interface TreemapRenderOptions {
    /** Color mode override (app's runtime switcher). Defaults to source. */
    colorMode?: TreemapColorMode;
    /** Render budget (interactive only). Export omits it → full tree. */
    maxDepth?: number;
    /** Shift the branch-hue index so a drilled-into view keeps the color it had
     *  when expanded (the re-rooted node would otherwise become index 0 = the
     *  first hue). Set to the drilled branch's original top-level index. */
    colorOffset?: number;
    /** Click handler for drillable cells (app interactivity). */
    onClickItem?: (lineNumber: number) => void;
    /** Color-mode switch fired when a legend pill is clicked (app interactivity).
     *  The mode switcher is baked into the legend (clickable group pills), so the
     *  app no longer renders a separate overlay control. */
    onSelectMode?: (mode: TreemapColorMode) => void;
    exportMode?: boolean;
}
/** Render for CLI/export (full tree, no drill chrome). */
declare function renderTreemapForExport(container: HTMLDivElement, parsed: ParsedTreemap, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: TreemapRenderOptions): void;
declare function renderTreemap(container: HTMLDivElement, parsed: ParsedTreemap, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: TreemapRenderOptions): void;

interface TreemapSunburstRenderOptions {
    /** Color mode override (app's runtime switcher). Defaults to source. */
    colorMode?: TreemapColorMode;
    /** Interactive render budget. Export omits it → full tree. */
    maxDepth?: number;
    /** Shift the branch-hue index (drilled-into view keeps its expanded hue). */
    colorOffset?: number;
    exportMode?: boolean;
}
/** Render for CLI/export (full tree, no interactive chrome). */
declare function renderTreemapSunburstForExport(container: HTMLDivElement, parsed: ParsedTreemap, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: TreemapSunburstRenderOptions): void;
declare function renderTreemapSunburst(container: HTMLDivElement, parsed: ParsedTreemap, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: TreemapSunburstRenderOptions): void;

interface TreemapIcicleRenderOptions {
    /** Color mode override (app's runtime switcher). Defaults to source. */
    colorMode?: TreemapColorMode;
    /** Interactive render budget. Export omits it → full tree. */
    maxDepth?: number;
    /** Shift the branch-hue index (drilled-into view keeps its expanded hue). */
    colorOffset?: number;
    exportMode?: boolean;
}
/** Render for CLI/export (full tree, no interactive chrome). */
declare function renderTreemapIcicleForExport(container: HTMLDivElement, parsed: ParsedTreemap, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: TreemapIcicleRenderOptions): void;
declare function renderTreemapIcicle(container: HTMLDivElement, parsed: ParsedTreemap, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: TreemapIcicleRenderOptions): void;

interface TreemapCell {
    /** Original parsed node, or null for the synthetic root. */
    readonly node: TreemapNode | null;
    readonly label: string;
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
    /** 1-based depth within the laid-out (post-drill) tree. */
    readonly depth: number;
    /** Summed value (d3 rollup). */
    readonly value: number;
    /** Has children AND is drawn as a container (depth below the cap). */
    readonly isContainer: boolean;
    /** Has children but sits AT the depth cap — a solid drillable block. */
    readonly isCollapsed: boolean;
    /** Index of the top-level ancestor (drives branch-mode hue). */
    readonly topIndex: number;
    readonly pctOfRoot: number;
    readonly pctOfParent: number;
    /** Own heat, else the mean of descendant leaf heats; undefined if none. */
    readonly heat?: number;
    /** Path of labels from the laid-out root (for tooltips / data-node-path). */
    readonly path: readonly string[];
    readonly lineNumber?: number;
}
interface TreemapLayoutResult {
    readonly cells: readonly TreemapCell[];
    readonly total: number;
}
interface TreemapLayoutOptions {
    readonly width: number;
    readonly height: number;
    /** Top gutter reserved for parent header bars (0 when headers off). */
    readonly headerH: number;
    readonly paddingInner?: number;
    readonly paddingOuter?: number;
    /** Render budget; nodes at this depth collapse to solid blocks. */
    readonly maxDepth?: number;
}
declare function layoutTreemap(roots: readonly TreemapNode[], opts: TreemapLayoutOptions): TreemapLayoutResult;

/** A positioned sunburst arc. Reuses every geometry-NEUTRAL field of
 *  `TreemapCell`, swapping the 4 rect coords for polar `{start/endAngle,
 *  inner/outerR}`. */
interface SunburstCell {
    /** Original parsed node, or null for the synthetic root. */
    readonly node: TreemapNode | null;
    readonly label: string;
    /** Radians, clockwise, 0 = 12 o'clock (d3.arc convention). */
    readonly startAngle: number;
    readonly endAngle: number;
    readonly innerR: number;
    readonly outerR: number;
    /** 1-based depth (ring index; depth 1 = first ring outward from the disc). */
    readonly depth: number;
    readonly value: number;
    /** Has children (drawn as an inner ring with its own outer rings). */
    readonly isContainer: boolean;
    /** Always false for static export (full tree); kept for TreemapCell parity. */
    readonly isCollapsed: boolean;
    /** Index of the top-level ancestor (drives branch-mode hue). */
    readonly topIndex: number;
    readonly pctOfRoot: number;
    readonly pctOfParent: number;
    /** Own heat, else the mean of descendant leaf heats; undefined if none. */
    readonly heat?: number;
    /** Path of labels from the laid-out root (for tooltips / data-node-path). */
    readonly path: readonly string[];
    readonly lineNumber?: number;
}
interface SunburstLayoutResult {
    readonly cells: readonly SunburstCell[];
    /** Grand total (sum of all leaf values). */
    readonly total: number;
    /** Radius of the center disc (title + total holder). */
    readonly discRadius: number;
    /** Deepest ring depth actually present (0 when empty). */
    readonly maxDepthReached: number;
    /** True when `roots` exist but the grand total is 0 (all-zero leaves) —
     *  the renderer draws an empty-state marker in the disc, no arcs. */
    readonly isEmpty: boolean;
}
interface SunburstLayoutOptions {
    /** Outer radius available for the whole sunburst (disc + rings). */
    readonly radius: number;
    /** Center disc radius; defaults to a sensible fraction of `radius`. */
    readonly discRadius?: number;
    /** Interactive render budget; static export leaves it Infinity (full tree). */
    readonly maxDepth?: number;
}
declare function layoutTreemapSunburst(roots: readonly TreemapNode[], opts: SunburstLayoutOptions): SunburstLayoutResult;

/** A single block. Becomes a container when `grid` is present. */
interface BlockNode {
    readonly id: string;
    readonly label: string;
    /** Column span (≥ 1). Resolved/clamped during the layout-inference pass. */
    span: number;
    /** Row span (≥ 1), `rows: N`. Clamped to the rows left in its grid. */
    rows: number;
    /** First column the block occupies (0-based), set by the placement pass. */
    col: number;
    /** `- note` lines from the block's indented body, or `[Label] - note` lines
     *  under its row that name it, drawn inside the box. */
    notes?: string[];
    /** Authored `collapsed` flag — container starts folded (collapse-bar). */
    collapsed: boolean;
    readonly metadata: Record<string, string>;
    /** The colour word after `]`, resolved (§1.8, #3470); a tag value wins. */
    readonly color?: string;
    readonly lineNumber: number;
    /** Present iff this block is a container (has an indented sub-grid). */
    grid?: BlockGrid;
}
/** A deliberate empty cell (`_`), reserving grid space with no block. */
interface EmptyCell {
    readonly empty: true;
    span: number;
    /** First column the cell occupies (0-based), set by the placement pass. */
    col: number;
}
type BlockCell = BlockNode | EmptyCell;
interface BlockGrid {
    /** Explicit `columns N`, or null until the inference pass resolves it from
     *  the widest row. After parse this is always a positive integer. */
    cols: number | null;
    readonly rows: BlockCell[][];
}
interface BlockOptions {
    /** `no-legend` — hide the tag legend. */
    noLegend: boolean;
    /** §1.9 `no-title` — hide the banner title (`parsed.title` is kept). */
    noTitle?: boolean;
    /** §1.3 `active-tag <Group>|none`; absent ⇒ the first declared group. */
    activeTag?: string;
    /** §1.9 `legend-inline` — title left, legend flushed right on one row. */
    legendInline?: boolean;
    /** §1.9 fill family: 'solid' | 'outline'; absent ⇒ canonical 25% tint. */
    fillMode?: 'solid' | 'outline';
}
interface ParsedBlock {
    readonly type: 'block';
    readonly title: string | null;
    readonly titleLineNumber: number | null;
    /** The top-level grid (rows of cells; containers nest their own grids). */
    readonly top: BlockGrid;
    readonly tagGroups: TagGroup[];
    readonly options: BlockOptions;
    readonly diagnostics: DgmoError[];
    /** `subtitle`, `source`, `footnote`, `byline` (#1827). */
    readonly frame?: ChartFrame;
    readonly error: string | null;
}

declare function parseBlock(content: string, palette?: PaletteColors): ParsedBlock;

interface BlockRenderOptions {
    /** Block ids to render folded (app runtime collapse on top of authored). */
    collapsed?: ReadonlySet<string>;
    /** Click handler for a container header (app collapse/expand). */
    onToggle?: (id: string, lineNumber: number) => void;
    exportMode?: boolean;
}
declare function renderBlockForExport(container: HTMLDivElement, parsed: ParsedBlock, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: BlockRenderOptions): void;
declare function renderBlock(container: HTMLDivElement, parsed: ParsedBlock, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, options?: BlockRenderOptions): void;
/** The ids of containers authored with the `collapsed` flag — the app seeds its
 *  live collapsed set from this so authored folds are the initial state yet stay
 *  user-toggleable. */
declare function authoredCollapsedIds(parsed: ParsedBlock): Set<string>;

interface BlockLayoutItem {
    type: 'leaf' | 'container' | 'collapsed' | 'empty';
    x: number;
    y: number;
    w: number;
    h: number;
    label?: string;
    node?: BlockNode;
    lineNumber?: number;
    /** Container children (a nested layout). */
    inner?: BlockLayoutItem[];
    /** The label as drawn: wrapped to the box, a too-wide word hard-broken. */
    labelLines?: string[];
    /** Font size the label lines were wrapped at. */
    labelFs?: number;
    /** A leaf's `- note` lines as drawn: one array of wrapped lines per note. */
    noteLines?: string[][];
    /** Font size the note lines were wrapped at. */
    noteFs?: number;
}
interface BlockLayoutResult {
    width: number;
    height: number;
    items: BlockLayoutItem[];
}
interface BlockLayoutOptions {
    /** Block ids rendered folded (authored `collapsed` + app runtime toggles). */
    collapsed?: ReadonlySet<string>;
}
declare function layoutBlock(grid: BlockGrid, opts?: BlockLayoutOptions): BlockLayoutResult;

declare const FLOWCHART_STRUCTURE_CODE = "E_FLOWCHART_STRUCTURE";
/**
 * Hard-error diagnostics for a flowchart that breaks the structural rules
 * above. Empty = structurally valid, or not enough graph to judge.
 */
declare function validateFlowchartStructure(dgmo: string): DgmoError[];
interface DiagramValidation {
    chartType: string | null;
    /** Blocking: severity `error`, plus every invalid colour. */
    errors: DgmoError[];
    warnings: DgmoError[];
}
interface ValidateDiagramOptions {
    /**
     * Map data, for `map` sources. Place names, routes and references are
     * resolved (and errored) only by `resolveMap`; without it a map is checked
     * by the parser alone, which misses an unknown place. Supplied by the host
     * because loading it differs between Node and the browser.
     */
    mapData?: MapData;
}
/** Every diagnostic an agent should hear about, split into blocking and not. */
declare function validateDiagram(source: string, options?: ValidateDiagramOptions): DiagramValidation;
/** The text both MCP servers return, and whether it is an error result. */
declare function formatDiagramValidation(v: DiagramValidation): {
    text: string;
    isError: boolean;
};

/**
 * Parse the `<!-- TYPE-ALIASES: a=b c=b ... -->` map. Grouped data-chart /
 * matrix ids (line, pie, raci, …) share another id's documented block.
 */
declare function parseTypeAliases(markdown: string): Map<string, string>;
/**
 * Extract the universal color rule (the closed 11-name palette + the explicit
 * "no hex / no CSS color names" guidance) from the language reference. It lives
 * between `<!-- COLORS start -->` / `<!-- COLORS end -->` inside the
 * ANTIPATTERNS block. Returned so per-type slices — which omit the ANTIPATTERNS
 * core — can still carry the color contract for EVERY chart type. Returns null
 * if the markers are absent (older bundled reference).
 */
declare function extractColorRule(markdown: string): string | null;
/**
 * Extract the universal "always title the diagram" rule (the `<!-- TITLE start -->`
 * / `<!-- TITLE end -->` block inside the STYLING core). Like the color rule, it
 * is prepended to EVERY per-type slice so the model is told to title every
 * diagram regardless of type — the STYLING core itself never rides the slice.
 * Returns null if the markers are absent (older bundled reference).
 */
declare function extractTitleRule(markdown: string): string | null;
/**
 * Extract the universal "categorize and color by a tag group" rule (the
 * `<!-- CATEGORIZE start -->` / `<!-- CATEGORIZE end -->` block inside the
 * STYLING core). Like the color + title rules it is prepended to EVERY per-type
 * slice so the model is pushed to find a categorization axis and color by it for
 * every diagram. Returns null if the markers are absent (older bundled reference).
 */
declare function extractCategorizeRule(markdown: string): string | null;
/**
 * Slice the per-type block for `chartType`, resolving aliases first. A block
 * runs from just after its `<!-- TYPE:<id> -->` marker to the next TYPE marker
 * or the next `^## ` (H2) heading, whichever comes first. The opening TYPE
 * marker is a purely structural anchor — it is EXCLUDED from the returned slice
 * so it never reaches a consumer (the model would otherwise echo it verbatim as
 * the first line of its generated diagram). Returns null when no anchor resolves
 * (the id has neither a literal marker nor an alias).
 */
declare function extractSection(markdown: string, chartType: string): string | null;
/**
 * A chart type's reference block with the universal rules in front: the
 * closed colour set, always-title, categorize-and-colour. A per-type slice
 * omits the cores those live in, so without this the model never sees them.
 * TIPS delimiter comments are stripped so no scaffolding is echoed into a
 * generated diagram. Null when the type has no documented block.
 */
declare function referenceForChartType(markdown: string, chartType: string): string | null;
/**
 * The chart types an agent may offer, as `list_chart_types` prints them.
 * An `internal` type routes but is never offered (nobody hand-authors a
 * live-link); a `beta` type is offered and marked, so a model choosing it on
 * someone's behalf can say it is unfinished.
 */
declare function formatChartTypeList(): string;
/**
 * Whether a gallery example belongs to `chartType`. Names are paths relative
 * to gallery/fixtures without `.dgmo`: `<type>` or `<type>-*` at the top
 * level, or anything under a `<type>/` directory.
 */
declare function isExampleFor(name: string, chartType: string): boolean;
/** Examples shown per call, so a type with many does not flood the context. */
declare const EXAMPLES_SHOWN = 5;
/**
 * What `get_examples` returns. Without a chart type, the list of names; with
 * one, up to EXAMPLES_SHOWN sources in dgmo fences. `read` returns a named
 * example's source.
 */
declare function formatExamples(names: readonly string[], read: (name: string) => Promise<string> | string, chartType?: string): Promise<{
    text: string;
    isError: boolean;
}>;

/** True when the first non-blank/non-comment line declares `map`. */
declare function looksLikeMap(content: string): boolean;
declare function parseMap(content: string, palette?: PaletteColors): ParsedMap;

declare function resolveMap(parsed: ParsedMap, data: MapData): ResolvedMap;

/** Load + memoize the four map assets (Node). Throws if none of the candidate
 *  locations contain them, or if a loaded asset fails shape validation. A
 *  rejected load is NOT cached (#7): the memo is cleared on failure so a later
 *  call can retry rather than inheriting a poisoned promise. */
declare function loadMapData(): Promise<MapData>;

interface LabelRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** A subtle gazetteer city dot for basemap orientation (§24B `no-cities`). Just
 *  a position + radius; the renderer paints it muted/low-opacity. No label, no
 *  interactivity — purely decorative context. */
interface MapLayoutCityDot {
    readonly cx: number;
    readonly cy: number;
    readonly r: number;
}

/** The d3-geo projection factories a map layout can use. */
type MapProjectionKind = 'conic-equal-area' | 'mercator' | 'equal-earth' | 'equirectangular' | 'natural-earth';
/** How a projection was constructed, before it is fitted to a canvas. */
interface MapProjectionSpec {
    readonly kind: MapProjectionKind;
    readonly parallels?: readonly [number, number];
    readonly center?: readonly [number, number];
    readonly rotate?: readonly [number, number];
}
/** A fitted projection as structured-cloneable data: its spec plus the
 *  canvas-dependent fit. `rebuildMapProjection` turns it back into a live
 *  projection that projects identically. */
interface MapProjectionParams extends MapProjectionSpec {
    readonly scale: number;
    readonly translate: readonly [number, number];
    readonly clipExtent: readonly [readonly [number, number], readonly [number, number]] | null;
}
/** Rebuild the live projection a layout was fitted with. */
declare function rebuildMapProjection(params: MapProjectionParams): GeoProjection;

/** One element with a note, at its pixel position. */
interface MapNoteTarget {
    readonly kind: 'poi' | 'region' | 'edge';
    /** The POI id, region ISO or edge's first POI id: for `data-*` hooks. */
    readonly id: string;
    /** The element's own line. */
    readonly lineNumber: number;
    /** The name drawn in bold on the card. */
    readonly name: string;
    readonly x: number;
    readonly y: number;
    /** The element's marker radius; 0 for a region or an edge. */
    readonly r: number;
    /** The element's colour: the card's border and heading. */
    readonly color: string;
    readonly note: MapNote;
}
interface MapLayoutNoteCard {
    /** Text scale: font sizes are the NOTE_*_FONT constants times this. */
    readonly scale: number;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly nameLines: readonly string[];
    readonly headLines: readonly string[];
    readonly bodyLines: readonly string[];
}
/** A placed note: a card with its leader, or a numbered pin. */
interface MapLayoutNote {
    readonly kind: MapNoteTarget['kind'];
    readonly id: string;
    /** The element's line. */
    readonly targetLine: number;
    /** The `note` line. */
    readonly lineNumber: number;
    readonly name: string;
    readonly heading: string;
    /** The markdown body, lines joined with `\n`. */
    readonly body: string;
    readonly color: string;
    /** Where the leader starts: the element's anchor. */
    readonly ax: number;
    readonly ay: number;
    readonly ar: number;
    readonly card?: MapLayoutNoteCard;
    readonly leader?: {
        readonly x1: number;
        readonly y1: number;
        readonly x2: number;
        readonly y2: number;
    };
    /** Set when the note stepped down: its number in the key and its disc. */
    readonly pin?: {
        readonly num: number;
        readonly x: number;
        readonly y: number;
    };
}

interface MapLayoutRegion {
    readonly id: string;
    readonly d: string;
    readonly fill: string;
    readonly stroke: string;
    /** Human-readable display name (e.g. "France", "California"). Set for EVERY
     *  region — authored and base/context alike — and emitted as
     *  `data-region-name` so the app can show it on hover. */
    readonly label?: string;
    readonly lineNumber: number;
    readonly layer: 'base' | 'country' | 'us-state';
    /** The region's value (if any) — emitted as `data-value` so the app can
     *  highlight by gradient-scrub proximity. */
    readonly value?: number;
    /** The region's tag values keyed by group (lowercased) — emitted as
     *  `data-tag-<group>` so the app can highlight on legend-entry hover. */
    readonly tags?: Readonly<Record<string, string>>;
    /** Area-weighted screen centroid (px) of the DRAWN geometry — emitted as
     *  `data-label-x`/`data-label-y` so the app can anchor the hover label here
     *  instead of the path's bounding-box centre. The bbox centre breaks for
     *  antimeridian crossers (Russia's wrapped Chukotka sliver pins the box's left
     *  edge to the far side of the map, dropping the centre into the Atlantic); the
     *  area-weighted centroid stays on the body. Honours WORLD_LABEL_ANCHORS. */
    readonly labelX?: number;
    readonly labelY?: number;
    /** Screen-space bounding box `[minX, minY, maxX, maxY]` of the drawn path,
     *  computed once in `layoutMap` (reusing the `fillAt` hit-target parse) so the
     *  renderer's per-POI-label region cull doesn't re-parse every path string per
     *  label blob. Absent only if the layout was built before this field existed —
     *  the renderer falls back to parsing `d`. */
    bbox?: readonly [number, number, number, number];
    /** Parsed screen-space rings of `d`, computed once in `layoutMap` (the same
     *  `fillAt` hit-target parse as `bbox`) so the renderer's coastline buffering
     *  doesn't re-parse every region path on every render. Absent only for layouts
     *  predating this field — callers fall back to `parsePathRings(d)`. */
    rings?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
}
/** A framed inset "cutout" (albers-usa AK/HI), in screen px. The frame is a
 *  quad whose TOP edge is angled to ride just under the conus southern coast,
 *  so a tall box can claim the deep lower-left water without covering AZ/TX.
 *  `points` are the four corners (top-left, top-right, bottom-right,
 *  bottom-left); `x/y/w/h` is the bounding box (legend-collision math + a
 *  rectangular fallback). */
interface MapLayoutInset {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly points: ReadonlyArray<readonly [number, number]>;
    /** The FITTED inset projection (fit to this frame's screen box inside
     *  `placeInset`), as cloneable parameters. Load-bearing for pixel↔lonLat over
     *  the AK/HI insets: the un-fitted Alaska/Hawaii specs would invert to garbage,
     *  so the geo-query rebuilds THIS fit (`rebuildMapProjection`). */
    readonly projectionParams: MapProjectionParams;
    /** Neighbour land (e.g. Canada beside Alaska) projected with this inset's
     *  fitted projection and clipped to the box — drawn BEHIND the state so a land
     *  border reads as land, not coast. Without it the state's outer ring buffers
     *  outward over open box-ocean and the land border sprouts coastline rings.
     *  `undefined` when no neighbour land falls inside the box. */
    readonly contextLand?: {
        readonly d: string;
        readonly fill: string;
    };
}
/** Post-projection non-uniform stretch applied to GLOBAL fits (fill-the-canvas).
 *  `null` for regional fits. The geo-query applies the forward form when
 *  projecting and the inverse before `projection.invert`. Mirrors the `stretch`
 *  closure used for the path stream:  px = ox + (x - bx0) * sx. */
interface MapLayoutStretch {
    readonly sx: number;
    readonly sy: number;
    readonly ox: number;
    readonly oy: number;
    readonly bx0: number;
    readonly by0: number;
}
interface MapLayoutPoi {
    readonly id: string;
    readonly cx: number;
    readonly cy: number;
    readonly r: number;
    readonly fill: string;
    /** Fill opacity scaled by radius — larger bubbles fade so they read as light
     *  rather than heavy. Stroke stays fully opaque (crisp edge at every size). */
    readonly fillOpacity: number;
    readonly stroke: string;
    readonly lineNumber: number;
    readonly implicit: boolean;
    readonly isOrigin: boolean;
    readonly routeNumber?: number;
    /** Tag values keyed by lowercased group name — emitted as `data-tag-<group>`
     *  so the app can spotlight markers on legend-entry hover (mirrors regions). */
    readonly tags?: Readonly<Record<string, string>>;
    /** Set when this marker is a member of a coincident stack (spiderfy). Its
     *  `cx/cy` is the EXPANDED ring position (the source-of-truth used by export +
     *  the no-JS default); the app collapses the stack to a single badge at rest
     *  via `data-cluster-member`. */
    readonly clusterId?: string;
}
/** A coincident POI stack (≥2 markers whose dots overlap). Laid out EXPANDED
 *  (members fanned onto a ring/spiral with legs to the centroid) — that geometry
 *  is the source of truth: a static export shows every member + label with no
 *  special-casing. The renderer ALSO emits a collapsed `+N`-style badge (a neutral
 *  dot ringed with the bare count) at the centroid, hidden by default; the app
 *  collapses each stack at rest (hide members, show badge) and expands on click. */
interface MapLayoutCluster {
    /** Stable id (the first member's POI id). Mirrored on member dots/labels/legs as
     *  `data-cluster-member` and on the badge as `data-cluster`. */
    readonly id: string;
    /** Centroid (collapsed badge position + spider-leg hub). */
    readonly cx: number;
    readonly cy: number;
    /** Member count = badge text (bare `N`, RQ1). */
    readonly count: number;
    /** Radius of the transparent pointer hit-area centred on the centroid — covers
     *  the collapsed badge AND the expanded dot ring so a hover/click anywhere over
     *  the stack drives the spiderfy controller. */
    readonly hitR: number;
    /** Spider legs: centroid → each expanded member dot (member's own colour). */
    readonly legs: ReadonlyArray<{
        readonly x2: number;
        readonly y2: number;
        readonly color: string;
    }>;
}
/** A drawn connector -- an edge or a route leg (same geometry contract). */
interface MapLayoutLeg {
    readonly d: string;
    readonly width: number;
    readonly color: string;
    readonly arrow: boolean;
    /** Endpoint POI ids (resolved `fromId`/`toId`), emitted as `data-from-id` /
     *  `data-to-id`. Lets an interactive preview co-highlight a leg's two endpoint
     *  POIs when the leg is focused (§17 sync). */
    readonly fromId: string;
    readonly toId: string;
    /** Tag values (keyed by lowercased group name) — emitted as `data-tag-*`, like
     *  POI markers, so a legend-entry hover spotlights only the matching lines
     *  (§24B.6). Omitted when the leg carries no tag. */
    readonly tags?: Readonly<Record<string, string>>;
    readonly label?: string;
    /** The author's whole leg label when `label` was cut to fit (#2453). */
    readonly labelFull?: string;
    /** The leg's numeric weight (the `width:` metadata) when present and positive.
     *  Drives {@link width}, but kept here verbatim so the renderer can surface it
     *  on hover (a `<title>` tooltip) — the width alone is lossy. */
    readonly value?: number;
    readonly labelX?: number;
    readonly labelY?: number;
    /** Text colour for the label — contrast-picked against the background fill the
     *  label sits on (the choropleth/tag region under it, or land/water), so a
     *  freight tag over a dark scored country reads light, over pale land reads
     *  dark. Absent ⇒ renderer falls back to the muted default. */
    readonly labelColor?: string;
    /** Whether the label needs a halo. Only set when the chosen text colour's
     *  contrast against the underlying fill is marginal (mid-tone fills); clear
     *  fills get no ghost. */
    readonly labelHalo?: boolean;
    /** Halo colour (opposite lightness of `labelColor`) when {@link labelHalo}. */
    readonly labelHaloColor?: string;
    readonly lineNumber: number;
}
interface PlacedLabel {
    readonly x: number;
    readonly y: number;
    readonly text: string;
    readonly anchor: 'start' | 'middle' | 'end';
    readonly color: string;
    readonly halo: boolean;
    /** Halo/outline colour — the OPPOSITE lightness of `color`, so the text reads
     *  whether it sits on its fill or overflows onto a different-coloured area. */
    readonly haloColor: string;
    readonly leader?: {
        x1: number;
        y1: number;
        x2: number;
        y2: number;
    };
    /** Leader-line colour — the POI's own marker colour, so a called-out label
     *  reads as belonging to its dot. Falls back to a neutral grey when absent. */
    readonly leaderColor?: string;
    /** The POI this label belongs to (POI labels only) — emitted as `data-poi` on
     *  the label + leader so the app can spotlight the dot on label hover. */
    readonly poiId?: string;
    /** Per-label font size in px. Set on context COUNTRY labels, which scale up with
     *  their projected footprint (a big country reads as a faded backdrop name, a
     *  small one stays at the base label font). Absent ⇒ the renderer's default
     *  LABEL_FONT, so every other label type renders byte-identically. */
    readonly fontSize?: number;
    /** Cartographic italic (context-label water names, §24B). Default upright. */
    readonly italic?: boolean;
    /** Cartographic letter-spacing in px (context-label water names). Default 0. */
    readonly letterSpacing?: number;
    /** Pre-wrapped display lines (context-label water names — §24B). When present
     *  the renderer stacks these as centred tspans instead of `text`; `text` keeps
     *  the single-string form for hit-testing/measurement. Absent ⇒ single line. */
    readonly lines?: readonly string[];
    /** The author's whole label when `text` was cut to fit (#2453); the renderer
     *  stamps it as `data-full-text`. Absent ⇒ drawn in full. */
    readonly fullText?: string;
    /** Hover-only label: emitted invisible (opacity 0 + `data-poi-hidden`) in the
     *  preview and revealed on POI/label hover; OMITTED entirely from static
     *  export. The last resort, set only when no clean seat exists within reach
     *  of the dot — inline, column or searched callout (#3208). Default-undefined =
     *  visible. Hidden labels are NOT pushed into `obstacles`. */
    readonly hidden?: boolean;
    /** Set when this label belongs to a coincident-stack member (spiderfy). Emitted
     *  visible (export + expanded view) but tagged `data-cluster-member` so the app
     *  hides it when the stack is collapsed to its badge. */
    readonly clusterMember?: string;
    /** A choropleth region's metric VALUE (already compact-formatted, e.g. `39.5M`),
     *  drawn as a smaller, dimmer second line UNDER `text` (the region name). Set
     *  only on region labels of a `region-heat` map when `no-region-heat-value` is off.
     *  The renderer stacks it as a sub-line; absent ⇒ single name line. */
    readonly valueLine?: string;
    /** A region too small to carry its name+value stack in place gets a leader-lined
     *  callout in a margin column; this marks the region's true centroid so the
     *  renderer draws a small anchor dot there (the leader runs dot → chip). The
     *  colour is the region's fill, tying the dot/leader/chip together. */
    readonly calloutDot?: {
        x: number;
        y: number;
        color: string;
    };
    readonly lineNumber: number;
}

/** A drawn river centerline — an open stroked path (no fill). */
interface MapLayoutRiver {
    readonly d: string;
    readonly color: string;
    readonly width: number;
}
/** A drawn mountain-range relief shape — a projected polygon path. The renderer
 *  unions these into one clip and rules horizontal hachure lines through them. */
interface MapLayoutRelief {
    readonly d: string;
}
/** The shared hachure style for the relief lines. `null` when relief is off or
 *  no range survives the gates. */
interface MapLayoutReliefHatch {
    /** Line stroke — palette.text mixed into the land colour (so it's dark-on-
     *  light and light-on-dark automatically as palette.text flips with theme). */
    readonly color: string;
    /** Vertical gap between lines in SCREEN px (constant density, zoom-stable). */
    readonly spacing: number;
    readonly width: number;
}
/** Style object for the opt-in coastline water-lines (`coastline`, §24B.2).
 *  `null` when the flag is off. Each line carries its traced ring geometry
 *  (`path`), so the renderer only strokes it — no buffering, no mask.
 *  `d`/`thickness` are absolute SCREEN px (already resolved from a
 *  fraction of the fitted canvas, so they stay proportional across export sizes —
 *  ADR-3). */
interface MapLayoutCoastlineStyle {
    /** Water-toned line colour (a touch more contrast than `lakeStroke`). */
    readonly color: string;
    /** The coast-parallel lines, inner→outer. `d` = offshore distance of the
     *  ring's inner edge, `thickness` = ring width (both screen px), `opacity`
     *  fades seaward. `path` is the ring itself — the offset iso-line at
     *  `d + thickness/2`, traced once here (`coast-rings.ts`) and stroked
     *  `thickness` wide; `insetPath` the same inside the AK/HI boxes (#1770). */
    readonly lines: ReadonlyArray<{
        readonly d: number;
        readonly thickness: number;
        readonly opacity: number;
        readonly path: string;
        readonly insetPath: string;
    }>;
    /** Per-subpath bbox-extent floor (screen px): rings smaller than this are
     *  dropped (de-noise tiny islands, bound the stroke cost — R5/R11). */
    readonly minExtent: number;
}
interface MapLayout {
    readonly width: number;
    readonly height: number;
    readonly background: string;
    readonly title: string | null;
    /** The title's drawn lines (#2453): `[title]` when it fits, else wrapped to
     *  two and cut with `…`. Empty when there is no title. */
    readonly titleLines?: readonly string[];
    readonly subtitle?: string;
    /** The subtitle's drawn lines, by the title's rule (#2453). */
    readonly subtitleLines?: readonly string[];
    readonly regions: readonly MapLayoutRegion[];
    /** Major river centerlines, drawn over land/lakes and under POIs/edges. */
    readonly rivers: readonly MapLayoutRiver[];
    /** Mountain-range relief shapes (empty unless `relief` is on + the asset is
     *  present); the renderer clips horizontal hachure lines to their union,
     *  drawn over base land, under rivers/POIs/data fills. */
    readonly relief: readonly MapLayoutRelief[];
    /** Hachure style for the relief lines (null = relief off / none survived). */
    readonly reliefHatch: MapLayoutReliefHatch | null;
    /** Style + traced rings for the opt-in coastline water-lines (null =
     *  `coastline` off). */
    readonly coastlineStyle: MapLayoutCoastlineStyle | null;
    readonly legs: readonly MapLayoutLeg[];
    readonly pois: readonly MapLayoutPoi[];
    /** Subtle gazetteer city dots for orientation (empty when `no-cities` or no
     *  cities fall on-canvas). Drawn over the basemap, under connectors/POIs. */
    readonly cityDots: readonly MapLayoutCityDot[];
    /** Coincident POI stacks (spiderfy). Empty when no ≥2-member overlap exists.
     *  The renderer draws a collapsed badge per stack; the app collapses/expands. */
    readonly clusters: readonly MapLayoutCluster[];
    readonly labels: readonly PlacedLabel[];
    /** POI, region and edge notes (#2215): cards in clear space, or numbered
     *  pins whose text the renderer draws in a key under the map. */
    readonly notes: readonly MapLayoutNote[];
    readonly legend: MapLayoutLegend | null;
    /** The title/subtitle box and the full-width legend band, in canvas px —
     *  the top-band overlays on-map labels dodge and clock cards keep clear of
     *  (#2520). Empty when neither is drawn. */
    readonly topReserved: readonly LabelRect[];
    /** Framed AK/HI inset cutouts (albers-usa only; empty otherwise). */
    readonly insets: readonly MapLayoutInset[];
    /** AK/HI region paths drawn inside the inset boxes (foreground, over an
     *  opaque ocean fill). Paired positionally with `insets`. */
    readonly insetRegions: readonly MapLayoutRegion[];
    /** The fitted MAIN projection (the conus conic for albers-usa), as cloneable
     *  parameters rather than the live d3-geo function, so a layout can cross
     *  `postMessage` (#645). The geo-query's pixel↔lonLat inversion rebuilds it
     *  with `rebuildMapProjection`, which projects bit-identically. */
    readonly projectionParams: MapProjectionParams;
    /** Non-uniform stretch applied for GLOBAL fits (null for regional fits). */
    readonly stretch: MapLayoutStretch | null;
    /** Layout-time diagnostics — callers merge it with the resolver's for the
     *  editor lint channel. Today: `W_MAP_BINNED_CLASSES_MERGED` (#1988). */
    readonly diagnostics: readonly DgmoError[];
}
interface LayoutOptions {
    readonly palette: PaletteColors;
    readonly isDark: boolean;
    /** Live override of the active colouring group (the score ramp or a tag
     *  group). Highest priority — beats the `active-tag` directive. The app's
     *  interactive legend flip passes this; `'score'` (or the metric label)
     *  selects the choropleth ramp, a tag-group name selects that group, `'none'`
     *  / `null` clears it. `undefined` = not provided (use the directive/default). */
    readonly activeGroup?: string | null;
    /** Export-only: when true, suppress the global stretch-fill and contain-fit
     *  (letterbox) instead. Set by `mapExportDimensions` when it clamps/floors the
     *  canvas away from the content aspect, so the off-aspect canvas doesn't
     *  re-distort. The in-app preview pane leaves this unset (keeps stretch-fill). */
    readonly preferContain?: boolean;
    /** Which legend variant gets drawn — `'export'` shows only the active group,
     *  `'preview'` keeps inactive pills. Used to size the reserved legend band so
     *  the projected land starts below the legend. Defaults to `'preview'`. */
    readonly legendMode?: LegendMode;
    /** INTERNAL (set by layoutMap's own second pass — do not pass in). When tiny
     *  valued regions need margin callouts, the first pass measures them and
     *  re-runs with reserved bands: the projection fits into the canvas MINUS these
     *  bands so the data shrinks/shifts inward, opening label room. A cluster on
     *  EACH side reserves its own band (px), so tiny regions on both coasts each get
     *  a column. An absent side reserves nothing there. Also carries the POI
     *  edge-clearance bands (any of the four sides) measured by the POI-label pass
     *  (same fit-box mechanism). Region callouts only ever set left/right. */
    readonly _calloutReserve?: {
        left?: number;
        right?: number;
        top?: number;
        bottom?: number;
    };
    /** INTERNAL (set by layoutMap's own POI-clearance pass — do not pass in). After
     *  POI-label placement, any POI dot/label crossing the edge-clearance band
     *  triggers a re-fit that ADDS the residual intrusion to the reserved band on
     *  that side, sliding the data inward. Re-measured each pass and accumulated
     *  until nothing intrudes (or the pass cap), so a tight cluster on a small canvas
     *  converges instead of giving up after one under-shoot. This counts the passes
     *  taken to bound the recursion. */
    readonly _poiClearancePass?: number;
}
interface Size {
    readonly width: number;
    readonly height: number;
}
/** The map's water / backdrop colour for a palette — the single source of truth
 *  shared by the renderer's `<rect>` fill and any host wrapper that needs to
 *  match it (so letterbox gaps around the SVG don't show a stray band). Always a
 *  VERY faded blue — uniform whether or not a colouring dimension is active — so
 *  it reads as water without competing with saturated blue/green data hues.
 *  `_dataActive` is retained for signature stability (the sea no longer changes
 *  with data; only neighbour land recedes — see layout's `foreignFill`). */
declare function mapBackgroundColor(palette: PaletteColors, isDark?: boolean, _dataActive?: boolean): string;
/** The map's neutral (unscored/untagged) LAND colour — the base every region
 *  blends from. Exported so a host can DIM a region to plain land (rather than
 *  lowering opacity, which would let the water show through and make the shape
 *  read as ocean). Matches the layout's `neutralFill`. Always a VERY faded green
 *  — uniform whether or not data is active — so saturated tag/score tints read
 *  clearly against it. `_dataActive` is retained for signature stability. */
declare function mapNeutralLandColor(palette: PaletteColors, isDark: boolean, _dataActive?: boolean): string;
/** True when an `albers-usa` map should fall back to a geographic conic for this
 *  canvas: the map references neither Alaska nor Hawaii (so the composite draws no
 *  inset for them) AND the canvas aspect is skewed far enough from CONUS's own
 *  projected aspect that contain-fitting CONUS would expose bare ocean where the
 *  elided AK/HI landmass projects — the "water where Alaska is" lie. conic-equal-
 *  area (framed on the data extent) instead draws every landmass in true position,
 *  so Alaska is honestly off-frame rather than faked as sea. Referenced AK/HI keep
 *  albers-usa (its inset boxes are the right tool); near-CONUS aspects keep the
 *  national snap. Aspect comparison is chrome-free (raw width/height vs raw CONUS
 *  bounds) so the headless intrinsic export — sized AT the CONUS aspect — never
 *  trips. Exported for unit tests. */
declare function albersSkewFallback(resolved: ResolvedMap, data: MapData, width: number, height: number): boolean;
declare function layoutMap(resolvedIn: ResolvedMap, data: MapData, size: Size, opts: LayoutOptions): MapLayout;

/** Render a resolved map into `container` (d3-selection appends an `<svg>`). */
declare function renderMap(container: HTMLDivElement, resolved: ResolvedMap, data: MapData, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: D3ExportDimensions, 
/** Live override of the active colouring group (interactive legend flip). */
activeGroupOverride?: string | null): void;
/** Draw a map layout the caller already computed — typically off the main thread
 *  (the app lays maps out in a worker, #645) — into `container`, exactly as
 *  `renderMap` would draw it. PREVIEW only: an export goes through `renderMap`
 *  with its export dimensions. `layout` must come from `layoutMap` over this same
 *  `resolved` with the preview legend mode; it may have crossed `postMessage`. */
declare function renderMapLayout(container: HTMLDivElement, layout: MapLayout, resolved: ResolvedMap, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void): void;
/** Export wrapper (no click handler) — matches the structured-renderer contract. */
declare function renderMapForExport(container: HTMLDivElement, resolved: ResolvedMap, data: MapData, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions): void;

/** The map's intrinsic projected aspect (width / height) for a resolved map.
 *
 *  Measured by fitting the projection + fit target (the SAME `buildMapProjection`
 *  output the renderer draws with) into a square reference box and reading the
 *  projected bounds of the fit target. `fitSize` scales uniformly, so the ratio is
 *  independent of the box size (see the reference-box invariance test).
 *
 *  Returns {@link FALLBACK_ASPECT} (3:2) if the result is non-finite or ≤ 0 — the
 *  helper never emits a NaN/0/Infinity aspect. */
declare function mapContentAspect(resolved: ResolvedMap, data: MapData, 
/** Square reference box for the measurement. Uniform `fitSize` scaling makes the
 *  result invariant to this value; exposed only so tests can assert that. */
ref?: number): number;
/** Content-aware export dimensions for a map: `width` fixed at `baseWidth`,
 *  `height` derived from the clamped intrinsic aspect, with a minimum-map-band
 *  floor for very wide extents. `preferContain` is true when the clamp or floor
 *  forced the canvas off the content aspect — the renderer then contain-fits
 *  (letterbox) instead of stretching, so the off-aspect canvas doesn't re-distort. */
interface MapExportDimensions {
    readonly width: number;
    readonly height: number;
    readonly preferContain: boolean;
}
declare function mapExportDimensions(resolved: ResolvedMap, data: MapData, baseWidth?: number, 
/** WYSIWYG override (app export): the live preview pane's displayed aspect
 *  (width / height). When provided, the canvas adopts it verbatim and
 *  stretch-fills (no clamp, no contain) so the PNG matches exactly what's on
 *  screen. Omitted by every headless consumer (CLI / MCP / SSG / Obsidian),
 *  which keep the intrinsic-aspect sizing below. */
aspectOverride?: number): MapExportDimensions;

/** Nearest gazetteer city to a point: the real haversine distance, plus the
 *  canonical name + ISO + (US-only) subdivision for token shaping. `lon`/`lat`
 *  are the city's own gazetteer coordinates (so callers can mark it on the map,
 *  distinct from the inspected point). */
interface NearestCity {
    readonly name: string;
    readonly iso: string;
    readonly sub?: string;
    readonly distanceKm: number;
    readonly lon: number;
    readonly lat: number;
}
/** A region declaration with its canonical/primary form plus bare alternates
 *  (behind the card's "other forms" expander). */
interface RegionToken {
    /** Explicit scoped form, shown first (`Florida US-FL` / `France FR`). */
    readonly primary: string;
    /** Bare forms (bare ISO, bare code, bare name). */
    readonly alternates: string[];
}
/** Paste-ready DGMO tokens for one inspected point — each round-trips through the
 *  map parser with zero diagnostics (the app inserts verbatim, never synthesizes
 *  syntax). */
interface ResultTokens {
    /** Positional POI line, e.g. `poi 40.7608 -111.891` (NEVER `@lat,lon`). */
    readonly coordPoiLine: string;
    /** US-state region tokens — null when the click isn't in a US state. */
    readonly state: RegionToken | null;
    /** Country region tokens — null over open ocean (no country). */
    readonly country: RegionToken | null;
    /** Scoped city token (`New York US-NY` / `Paris FR`), or a bare ambiguous name. */
    readonly city: {
        readonly token: string;
        readonly ambiguous: boolean;
    } | null;
}
/** The single unified Inspect result. */
interface ResultCard {
    readonly lonLat: [number, number];
    readonly country: {
        iso: string;
        name: string;
    } | null;
    readonly state: {
        iso: string;
        name: string;
    } | null;
    readonly nearestCity: NearestCity | null;
    readonly tokens: ResultTokens;
}
/** A gazetteer city projected to screen pixels for the all-cities overlay. */
interface ProjectedCity {
    readonly name: string;
    readonly iso: string;
    readonly sub?: string;
    readonly lon: number;
    readonly lat: number;
    readonly px: number;
    readonly py: number;
    readonly pop: number;
}
interface MapGeoQuery {
    /** Pixel → `[lon,lat]`, or null for an out-of-domain pixel. */
    invert(px: number, py: number): [number, number] | null;
    /** `[lon,lat]` → pixel, or null if it projects nowhere. */
    project(lonLat: readonly [number, number]): [number, number] | null;
    /** One click → the unified result card, or null if the pixel inverts to
     *  nothing (graceful "no location"). */
    locate(px: number, py: number): ResultCard | null;
    /** Culled + projected cities for the all-cities layer (population-primary). */
    cities(extent?: GeoExtent): ProjectedCity[];
    /** Layout-time, dimension-dependent diagnostics. They live on the geo-query
     *  (bound to the rendered layout) rather than the resolver. Callers merge them
     *  with `resolved.diagnostics`. (No producers currently — always empty.) */
    readonly diagnostics: readonly DgmoError[];
}
interface CreateMapGeoQueryOptions {
    readonly content: string;
    readonly width: number;
    readonly height: number;
    /** Injected map assets — same `MapData` the app passes to `renderMap`. */
    readonly data: MapData;
    /** Same palette/isDark the app renders with (geometry is palette-independent,
     *  but `layoutMap` mandates them). */
    readonly palette: PaletteColors;
    readonly isDark: boolean;
}
/** Construct a geo-query handle bound to the layout for `(content, width,
 *  height, data, palette, isDark)`. Deterministic: identical inputs ⇒ the same
 *  fitted projection the rendered SVG used, so inverted clicks align.
 *
 *  INVARIANT: this is the PREVIEW path — it never passes `preferContain`, so its
 *  layout matches the in-app preview (stretch-fill), where geo-query is used. It is
 *  NOT valid against a content-aware EXPORT canvas (which may set `preferContain` →
 *  contain-fit): the inverted positions would not match that export's pixels. If
 *  geo-query is ever pointed at an export canvas, thread `preferContain` through
 *  `CreateMapGeoQueryOptions` to keep the projection in sync. */
declare function createMapGeoQuery(opts: CreateMapGeoQueryOptions): MapGeoQuery;
/** Construct a geo-query handle bound to a layout the caller already has — the
 *  one it just drew — instead of laying the map out again. A layout that crossed
 *  `postMessage` works: the projection is rebuilt from its parameters. `data` is
 *  the same injected `MapData` the layout was computed from. */
declare function createMapGeoQueryForLayout(layout: MapLayout, data: MapData): MapGeoQuery;

/** Drag-source identity passed to `onMarkerDragStart`. */
type RaciDragSource = {
    kind: 'legend';
    marker: RaciMarker;
} | {
    kind: 'cell';
    marker: RaciMarker;
    taskId: string;
    roleId: string;
};
interface RaciInteractionHandlers {
    onClickLine?: (lineNumber: number) => void;
    /** Fires on `pointerdown` of a legend chip OR an in-cell marker slice. */
    onMarkerDragStart?: (source: RaciDragSource, event: PointerEvent) => void;
    /**
     * Suppress the in-SVG legend strip. The app overlays an HTML legend
     * for native HTML5 drag — SVG `<g> draggable=true` is unreliable.
     * PNG/SVG export keeps the legend by default.
     */
    hideLegend?: boolean;
    /**
     * Phase ids whose tasks should be hidden. The phase header still
     * renders with a "collapsed" chevron so the user can re-expand.
     */
    collapsedPhases?: ReadonlySet<string>;
    /**
     * Suppress the in-SVG title. The app paints its own HTML title
     * above the HTML legend bar so the visual order is title → legend
     * → matrix. PNG/SVG export keeps the title by default.
     */
    hideTitle?: boolean;
}
/**
 * Render a RACI / RASCI / DACI matrix into the given DOM container.
 * Layout is computed once and laid out as SVG; no animation.
 */
declare function renderRaci(container: HTMLDivElement, parsed: ParsedRaci, palette: PaletteColors, isDark: boolean, handlers?: RaciInteractionHandlers | ((lineNumber: number) => void), exportDims?: D3ExportDimensions): void;
declare function renderRaciForExport(container: HTMLDivElement, parsed: ParsedRaci, palette: PaletteColors, isDark: boolean, exportDims?: D3ExportDimensions, interactiveCollapsedLines?: readonly number[]): void;

/**
 * Ids of every phase the SOURCE marks collapsed (`[Phase] collapsed`),
 * unioned with optional runtime phases given as header LINE NUMBERS — the
 * form a share link carries them in (`viewState.cs`). The static export folds
 * from this; the app seeds its own `collapsedPhases` state from it (no second
 * argument) so a click can still expand.
 */
declare function collapsedRaciPhasesFromSource(parsed: ParsedRaci, interactiveLines?: Iterable<number>): Set<string>;

/**
 * Set the markers on a cell to exactly `[marker]`, replacing whatever
 * was there. If `marker` is `null`, the cell is cleared (the role
 * assignment line is removed if it was the only marker; otherwise the
 * line stays with its other markers untouched — see `cellRemove` for
 * specific-marker removal semantics).
 *
 * Insertion point when the role assignment doesn't exist:
 *   - After the last existing role assignment under the task, OR
 *   - After the task's description block, OR
 *   - Immediately after the task line.
 *
 * Returns `null` for no-ops (the cell already contains `[marker]`).
 */
declare function cellReplace(content: string, parsed: ParsedRaci, taskId: string, roleId: string, marker: RaciMarker | null): string | null;
/**
 * Append `marker` to the cell, producing a combined-marker string
 * like `A R`. Idempotent — if `marker` is already present, returns
 * `null`. If the cell is empty (no existing role assignment line),
 * behaves like `cellReplace(content, ..., marker)`.
 */
declare function cellAppendMarker(content: string, parsed: ParsedRaci, taskId: string, roleId: string, marker: RaciMarker): string | null;
/**
 * Remove a single `marker` from the cell, OR all markers when
 * `marker` is `undefined`. If the cell becomes empty as a result,
 * the entire role-assignment line is dropped.
 *
 * Returns `null` for no-ops (e.g. removing a marker that wasn't
 * there).
 */
declare function cellRemove(content: string, parsed: ParsedRaci, taskId: string, roleId: string, marker?: RaciMarker): string | null;
/**
 * Cycle the cell's marker through the variant alphabet. Used by the
 * click-to-cycle interaction in `RACIPreview`. Cycle order:
 *
 *   blank → alphabet[0] → alphabet[1] → … → alphabet[n-1] → blank → …
 *
 * If the cell currently has multiple markers (e.g. `A R`), cycling
 * collapses to a single marker chosen as the *next* one after the
 * first existing marker — interpretation: "cycle from the dominant
 * marker." This keeps the affordance simple; combined-markers stay
 * the territory of drag-from-palette (per TD #10).
 */
declare function cellCycle(content: string, parsed: ParsedRaci, taskId: string, roleId: string, alphabet: ReadonlyArray<RaciMarker>): string | null;

/** Codes for variant-defining structural errors (always fire). */
declare const RACI_ERROR_CODES: {
    readonly MULTI_ACCOUNTABLE: "E_RACI_MULTI_ACCOUNTABLE";
    readonly DACI_MULTI_DRIVER: "E_DACI_MULTI_DRIVER";
    readonly DACI_MULTI_ACCOUNTABLE: "E_DACI_MULTI_ACCOUNTABLE";
    readonly INVALID_MARKER: "E_RACI_INVALID_MARKER";
    readonly UNEXPECTED_LINE: "E_RACI_UNEXPECTED_LINE";
    readonly MIXED_VARIANTS: "E_RACI_MIXED_VARIANTS";
    readonly TOO_MANY_ROLES: "E_RACI_TOO_MANY_ROLES";
    readonly TOO_MANY_TASKS: "E_RACI_TOO_MANY_TASKS";
};
/** Codes for warnings (suppressible chart-wide by the `no-rule-enforcement` directive). */
declare const RACI_WARNING_CODES: {
    readonly MISSING_ACCOUNTABLE: "W_RACI_MISSING_ACCOUNTABLE";
    readonly MISSING_RESPONSIBLE: "W_RACI_MISSING_RESPONSIBLE";
    readonly DACI_MISSING_DRIVER: "W_DACI_MISSING_DRIVER";
    readonly DACI_MISSING_ACCOUNTABLE: "W_DACI_MISSING_ACCOUNTABLE";
    readonly UNKNOWN_ROLE: "W_RACI_UNKNOWN_ROLE";
    readonly EMPTY_TASK: "W_RACI_EMPTY_TASK";
    readonly CONFLICTING_MARKERS: "W_RACI_CONFLICTING_MARKERS";
    readonly TOO_MANY_RESPONSIBLE: "W_RACI_TOO_MANY_RESPONSIBLE";
    readonly ORPHAN_ROLE: "W_RACI_ORPHAN_ROLE";
};
/** A constraint rule produces zero or more diagnostics for a single task. */
type ConstraintRule = (task: RaciTask) => DgmoError[];
interface VariantRuleSet {
    alphabet: ReadonlyArray<RaciMarker>;
    /**
     * Structural errors. Fire whenever `no-rule-enforcement` is off, like
     * the warning rules — kept as a separate bucket so callers (e.g. the
     * editor diagnostics panel) can style them with error severity.
     */
    errorRules: ConstraintRule[];
    /** Hygiene warnings — same suppression as errors. */
    warningRules: ConstraintRule[];
}
declare const VARIANTS: Readonly<Record<RaciVariant, VariantRuleSet>>;

declare function renderFlowchart(container: HTMLDivElement, graph: ParsedGraph, layout: LayoutResult$1, palette: PaletteColors, isDark: boolean, onClickItem?: (lineNumber: number) => void, exportDims?: {
    width?: number;
    height?: number;
}): void;
declare function renderFlowchartForExport(content: string, theme: 'light' | 'dark' | 'transparent', palette: PaletteColors): string;

interface LegendRenderOptions {
    palette: {
        bg: string;
        surface: string;
        text: string;
        textMuted: string;
    };
    isDark: boolean;
    /**
     * Width to wrap entries against (entries flow onto new rows past this).
     * Pass 0 when the caller CSS-centers a natural-width legend; a generous
     * fallback budget is used so a single row still fits on one line.
     */
    containerWidth: number;
    activeGroup?: string | null;
    className?: string;
    /**
     * Row alignment within `containerWidth`. `'center'` (default) matches the
     * historic top-center legend; `'left'` left-origins the row at x=0 so the
     * caller can translate it beside a left-aligned title (§1.9 `legend-inline`).
     */
    align?: 'center' | 'left';
    /** Row edge of a stacked legend (#1838). Default left. */
    rowAlign?: 'left' | 'center' | 'right';
    /** `legend-box` / `legend-pill` round a static key (#1838). */
    keyStyle?: 'box' | 'pill' | undefined;
}
interface LegendRenderResult {
    svg: string;
    height: number;
    /** Natural content width (px). Callers can use this for CSS-based centering. */
    width: number;
}
declare function renderLegendSvg(groups: readonly LegendGroupData[], options: LegendRenderOptions): LegendRenderResult;
declare function renderLegendSvgFromConfig(config: LegendConfig, state: LegendState, palette: LegendPalette & {
    isDark: boolean;
}, containerWidth: number): LegendRenderResult;

declare const FONT_FAMILY = "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif";
declare const DEFAULT_FONT_NAME = "Inter";

/**
 * Which of the two shipped faces a run of text is drawn in.
 *
 * Only 400 and 700 exist — `fonts/` ships `Inter-Regular.ttf` and
 * `Inter-Bold.ttf`, and the app declares exactly those two `@font-face`
 * weights. (Each also has an italic twin, #2679; italic is measured with the
 * upright table, since Inter's italic advances differ by 0.3% on average.)
 * An intermediate weight is therefore not an intermediate width: it
 * lands on one of the two faces, and which one is NOT simply "the nearest".
 * CSS font matching walks *upward* first for any weight above 500, so
 *
 *     400, 500        → the Regular face
 *     600, 700, 800   → the Bold face
 *
 * Verified by rasterising the same string at all four weights through resvg
 * with only these two TTFs loaded: the PNGs come out identical in exactly
 * those two groups. 600 is the most common emphasis weight in this codebase,
 * and reading it as regular is what left ~20 sites mis-measured after the
 * first sweep (issues 167, 168).
 *
 * Pass `bold` wherever the run is drawn at 600 or above — and only there.
 */
interface MeasureOpts {
    bold?: boolean;
}
/**
 * Estimate rendered text width using Inter's proportional advance widths. A
 * label broken with `\n` measures as its widest line.
 */
declare function measureText(text: string, fontSize: number, opts?: MeasureOpts): number;
/**
 * Truncate text with a trailing ellipsis to fit within maxWidth.
 * Returns the original text if it already fits, or '' if even the
 * ellipsis alone won't fit.
 */
declare function truncateText(text: string, fontSize: number, maxWidth: number, opts?: MeasureOpts): string;
/**
 * Greedy word-wrap to a pixel width using accurate glyph measurement.
 *
 * - Splits on whitespace; a word that alone exceeds `maxWidth` is kept
 *   whole unless `hardBreak` is set, in which case it is broken at the
 *   character boundary that fits.
 * - Returns at least one line (`['']` for empty input).
 */
/**
 * Where a single token may be broken, beyond the spaces `wrapTextToWidth`
 * already splits on.
 *
 * Added 2026-08-30 (#586). A label like `SpyglassFeedService` or
 * `powder_store_queue` is ONE word, so the wrapper had nowhere to break it and
 * fell through to `hardBreak`, which chops by grapheme cluster — mid-word, and
 * unreadable. The three opportunities, in the order the request named them:
 *
 * - a space, which the caller has already split on;
 * - `_` or `-`, breaking AFTER the separator so it stays on the end of the
 *   preceding line, the way a hyphenated word reads on paper;
 * - a camelCase boundary, inserting nothing: lower-or-digit followed by upper,
 *   and the last capital of an acronym run before a capitalised word, so
 *   `HTTPServer` gives `HTTP` + `Server` rather than splitting inside the run.
 *
 * 🔴 Atoms CONCATENATE, they are never re-joined with a space. So segmenting a
 * token that fits its line whole is a no-op — the pieces land back together and
 * the output is byte-identical to the unsegmented one. That is why this can run
 * unconditionally rather than only when a word overflows, and why it cannot
 * change what any existing caller renders unless a break was needed anyway.
 */
declare function breakAtoms(word: string): string[];
declare function wrapTextToWidth(text: string, fontSize: number, maxWidth: number, opts?: MeasureOpts & {
    hardBreak?: boolean;
}): string[];
/**
 * Fit a label into a fixed box: wrap, then shrink, then ellipsize.
 *
 * The ladder, in this order, and the order is the point — a long name stays
 * readable across lines rather than becoming tiny on one:
 *
 * 1. **Wrap** at the opportunities `breakAtoms` gives — a space, a `_` or `-`,
 *    a camelCase boundary — falling back to a hard grapheme break only for a
 *    single atom that cannot fit at all.
 * 2. **Shrink** the font one point at a time from `maxFont` to `minFont`,
 *    re-wrapping at each size.
 * 3. **Ellipsize** the last kept line, once the floor font at the line cap
 *    still will not fit.
 *
 * 🔴 It lived inside `sketch/renderer.ts` until 2026-08-30 (#586), which is why
 * the desktop canvas — the one surface that draws a sketch BY HAND rather than
 * through a renderer — had none of it, and drew node labels at full width
 * straight across their neighbours. A second copy on the app side would be the
 * exact divergence that issue is about, so it moved here and is exported.
 *
 * ⚠️ `opts` defaults to BOLD, because every caller when this moved drew these
 * lines bold — the sketch group band at 800, the two card headers at 700 — and
 * 600 and up resolve to the one Bold face that ships. A caller drawing at 400
 * or 500 must say so, or it reserves more room than its glyphs need.
 */
declare function fitWrapped(label: string, maxWidth: number, maxFont: number, minFont: number, maxLines?: number, opts?: MeasureOpts): {
    lines: string[];
    fontSize: number;
};

declare const LEGEND_HEIGHT = 28;
declare const LEGEND_PILL_PAD = 16;
declare const LEGEND_PILL_FONT_SIZE = 11;
declare const LEGEND_CAPSULE_PAD = 4;
declare const LEGEND_DOT_R = 4;
declare const LEGEND_ENTRY_FONT_SIZE = 10;
declare const LEGEND_ENTRY_DOT_GAP = 4;
declare const LEGEND_ENTRY_TRAIL = 8;
declare const LEGEND_GROUP_GAP = 12;
declare const LEGEND_MAX_ENTRY_ROWS = 3;
declare const LEGEND_GEAR_PILL_W: number;

declare function renderLegendD3(container: D3Sel, config: LegendConfig, state: LegendState, palette: LegendPalette, isDark: boolean, callbacks?: LegendCallbacks, containerWidth?: number): LegendHandle;

/**
 * The full advance width of one legend entry — dot, gap, label and trail.
 *
 * Public because a caller sizing `capsuleTrailingAddonWidth` has to reserve
 * room for something that will be DRAWN as an entry, and measuring it any other
 * way is a second implementation of `measureLegendText` plus four constants.
 */
declare function legendEntryWidth(value: string): number;
declare function controlsGroupCapsuleWidth(toggles: Array<{
    label: string;
}>): number;
declare function computeLegendLayout(config: LegendConfig, state: LegendState, containerWidth: number): LegendLayout;
declare function getLegendReservedHeight(config: LegendConfig, state: LegendState, containerWidth: number): number;

interface CollapsedView {
    participants: readonly SequenceParticipant[];
    messages: readonly SequenceMessage[];
    elements: readonly SequenceElement[];
    groups: readonly SequenceGroup[];
    /** Maps member participant ID → its collapsed group's virtual ParticipantId. */
    collapsedGroupIds: Map<ParticipantId, ParticipantId>;
}
/**
 * Project a parsed sequence diagram into a collapsed view.
 *
 * @param parsed - The immutable parsed sequence diagram
 * @param requestedGroups - Set of group lineNumbers to collapse; a group that
 *   cannot collapse (isCollapsibleGroup) is ignored
 * @returns A new CollapsedView with remapped participants, messages, elements, and groups
 */
declare function applyCollapseProjection(parsed: ParsedSequenceDgmo, requestedGroups: Set<number>): CollapsedView;
/**
 * The opening lines of the notes the source collapses: every note under
 * `collapse-notes`, and those carrying the `collapsed` marker (#2981). Any
 * note collapses, one-line notes included. The app seeds its runtime note set
 * from this; the static render collapses these when no runtime set is given.
 */
declare function collapsedSequenceNoteLinesFromSource(parsed: ParsedSequenceDgmo): Set<number>;
/**
 * The note lines a static export collapses: source markers ∪ runtime lines
 * (mirrors org's `unionCollapsedOrgNodes`). A runtime line that is not a
 * note's opening line is ignored.
 */
declare function unionCollapsedSequenceNotes(parsed: ParsedSequenceDgmo, runtime: Iterable<number> | undefined): Set<number>;
/**
 * The section divider lines whose source carries the `collapsed` marker
 * (#1741). The static render folds these together with a share link's `cs`.
 */
declare function collapsedSequenceSectionLinesFromSource(parsed: ParsedSequenceDgmo): Set<number>;
/**
 * One branch of an `if` block (#2960): the `if` arm, each `else if`, and the
 * `else`. A branch folds on its own; its key in the folded-block set (the
 * share link's `cb`) is the line of its label, and the `if` arm — which has no
 * label line of its own — is the NEGATIVE of the block's line, so a number is
 * never both a block and an arm.
 */
interface SequenceBlockArm {
    readonly key: number;
    readonly kind: 'if' | 'elseif' | 'else';
    /** The branch as written: `if`, `else if items out of stock`, `else`. */
    readonly head: string;
    readonly children: readonly SequenceElement[];
    /** The line the branch opens on (the block's own for the `if` arm). */
    readonly openLine: number;
    /** Folded by source marker. The `if` arm has none: `collapsed` there folds the block. */
    readonly collapsed: boolean;
}
/** The foldable branches of an `if`; none for a `loop` or `parallel`. */
declare function sequenceBlockArms(block: SequenceBlock): readonly SequenceBlockArm[];
/**
 * The folded `if`, `loop` and `parallel` blocks and `else` / `else if`
 * branches whose source carries the `collapsed` marker (#2959, #2960), by the
 * keys {@link SequenceBlockArm} describes. The static render folds these; the
 * app seeds its runtime block set from them.
 */
declare function collapsedSequenceBlockLinesFromSource(parsed: ParsedSequenceDgmo): Set<number>;
/**
 * A reader's pick in an `if`: show this branch, fold the others, drawn faded.
 * The pick has no source form (it is view state: the share link's `pb` and
 * `po`), so a named view (#2966) sets the same two sets.
 *
 * `picked` holds branch keys as {@link SequenceBlockArm} keys them, one per
 * block (the first in source order wins when a block has two). `opened`
 * holds the branches of a picked block the reader opened again from their
 * strip: the pick stays on the others.
 */
interface BranchPickState {
    readonly picked: ReadonlySet<number>;
    readonly opened: ReadonlySet<number>;
}
/**
 * The branch of `block` the reader picked, if any: the first of its branches
 * (source order) whose key is in `picked`. A block with one branch has
 * nothing to pick between.
 */
declare function pickedSequenceArm(block: SequenceBlock, picked: ReadonlySet<number>): SequenceBlockArm | undefined;
/**
 * The fold set a render draws under a pick: `folded` plus, for every picked
 * block, each branch but the picked one, less the ones the reader `opened`.
 * Branches that hold no message fold to nothing, so listing them is harmless.
 */
declare function foldsWithPicks(parsed: ParsedSequenceDgmo, folded: ReadonlySet<number>, picked: ReadonlySet<number>, opened: ReadonlySet<number>): Set<number>;
/**
 * Pick the branch `key`: its block shows only it, every other branch folds.
 * A pick already on the block moves; branches the reader opened from strips
 * fold again. A key that is no branch of an `if` changes nothing.
 */
declare function pickBranch(parsed: ParsedSequenceDgmo, state: BranchPickState, key: number): BranchPickState;
/** Lift the pick from the block `key` belongs to: every branch opens again. */
declare function unpickBranch(parsed: ParsedSequenceDgmo, state: BranchPickState, key: number): BranchPickState;
/**
 * A click on the branch `key` of a picked block: a faded strip opens that
 * branch and keeps the pick on the others, an opened one folds back.
 * `null` when the pick does not own the fold: the block has no pick, or `key`
 * is the picked branch itself. The caller then folds it as it would without
 * one.
 */
declare function setPickedBlockBranchOpen(parsed: ParsedSequenceDgmo, state: BranchPickState, keys: readonly number[], open: boolean): BranchPickState | null;
/** The pick with every key that is no branch of an `if` dropped. */
declare function pruneBranchPicks(parsed: ParsedSequenceDgmo, state: BranchPickState): BranchPickState;

/**
 * One step of a step-through (#2970): a message the author wrote, or a folded
 * section or block, which is one step and opens on the next.
 */
interface SequenceStep {
    /**
     * Source line: the message's, or the folded section's or block's. The share
     * link's `st` holds the line of the last step shown, never a count.
     */
    readonly line: number;
    readonly kind: 'message' | 'fold';
    /**
     * The fold set's key when it is not the line: a folded `if` branch (#2960),
     * keyed as `sequenceBlockArms` describes. Absent = the line.
     */
    readonly key?: number;
    /** The message's label, or the folded section's or block's. */
    readonly label: string;
    /** A message's sender and receiver, by participant label. */
    readonly from?: string;
    readonly to?: string;
    /** The top-level section the step sits under, by label. */
    readonly section?: string;
}

interface SectionMessageGroup {
    section: SequenceSection;
    messageIndices: number[];
}
interface SequenceRenderOptions {
    collapsedSections?: Set<number>;
    collapsedGroups?: Set<number>;
    /**
     * Collapsed notes, keyed by the note's opening line. AUTHORITATIVE when
     * supplied (the app's runtime set, seeded from
     * `collapsedSequenceNoteLinesFromSource`): a line in it draws as a `...`
     * chip, a line missing from it draws open, whatever the source says.
     * Absent, the source markers and `collapse-notes` decide.
     */
    collapsedNotes?: Set<number>;
    /**
     * Folded `if` / `loop` / `parallel` blocks, keyed by the block's line
     * (#2959). AUTHORITATIVE when supplied: a line missing from it draws open,
     * whatever the source says. Absent, the source's `collapsed` markers decide.
     */
    collapsedBlocks?: Set<number>;
    /**
     * The branch picked in each `if` (#2961), by branch key as `cb` keys them
     * (an `else` / `else if` label's line, the `if` arm the negative of its
     * block's line) — the share link's `pb`. A picked branch stays open under a
     * filled target; every other branch of its block folds to a faded strip,
     * neighbours merged into one. View state with no source form: a block with
     * one branch ignores it, and a block with two picks keeps the first.
     */
    pickedBranches?: ReadonlySet<number>;
    /**
     * Branches of a picked block the reader opened from their strip, so the
     * pick stays on the others (#2961) — the share link's `po`.
     */
    openedBranches?: ReadonlySet<number>;
    /**
     * Fit to width (#2969): when the diagram cannot fit the container at a
     * readable text size, fold participant groups, cheapest first (the fewest
     * messages hidden per column saved), on top of `collapsedGroups`, until it
     * does or no group is left. Never sections, blocks or tags. Off unless
     * given, and never in an export. `keepOpen` holds groups the reader opened:
     * fit never folds them. The SVG's `data-fit-folded` lists the folded groups'
     * lines, in the order they folded. Before any group folds, a message label
     * wider than its arrow wraps onto two lines. `showAll` is the reader's Show
     * all: nothing folds and nothing shrinks, so the diagram draws at full
     * size and the host's frame scrolls sideways.
     */
    fitToWidth?: boolean | {
        keepOpen?: ReadonlySet<number>;
        showAll?: boolean;
        /**
         * Fit inside an export (`exportWidth` is the width to fit): the chip
         * is drawn as data-attribute markup with no listeners and no
         * `data-export-ignore`, for a host that wires the taps itself
         * (`renderDgmoBlock`'s `fit`).
         */
        markup?: boolean;
    };
    /**
     * Called with the reader's new fit state when they act on it (#2969): the
     * chip's Show all or Fit again, or a tap on a group fit folded, which opens
     * it (its line joins `keepOpen`). Given, with `fitToWidth`, and not an
     * export, the chip above the diagram reads "N folded to fit · Show all"
     * while fit folds a group, or "Full width · Fit again" under `showAll`.
     * The caller re-renders with the new `fitToWidth`.
     */
    onFitChange?: (fit: {
        keepOpen: Set<number>;
        showAll: boolean;
    }) => void;
    /**
     * The named view to open on (#2966), by its `view` block's name. Every part
     * of the reader state the host leaves out (`collapsedGroups`,
     * `collapsedSections`, `collapsedBlocks`, `pickedBranches`,
     * `openedBranches`, `activeTagGroup`) takes the view's;
     * a part the host gives is the reader's and stays. A name no `view`
     * block carries draws the diagram as written. The Picture draws the view,
     * so an export passes it and gets no chip.
     */
    view?: string;
    /**
     * Called when the reader presses the view chip's action (#2966): `show-all`
     * draws the diagram as written, `reset` goes back to the view. Given, with
     * `view`, and not an export, the chip above the diagram reads "Overview ·
     * Show all" on the view, "Overview, changed · Reset" once the reader's
     * state differs from it, and `"Overview" not found · all shown` for a name
     * no `view` block carries. The caller redraws with the state it holds for
     * the action, from `resolveSequenceView` / `sequenceStateAsWritten`.
     */
    onViewAction?: (action: 'show-all' | 'reset') => void;
    exportWidth?: number;
    activeTagGroup?: string | null;
    /**
     * Step-through (#2970): the source line of the last step shown — a
     * message's, or a folded section's or block's (see {@link sequenceSteps}) —
     * the share link's `st`; `0` is step 0, the participants and empty
     * lifelines. A line that is no step's falls back to the nearest step above
     * it. Every later message is absent, not drawn, and nothing drawn moves:
     * the layout is the final one. A folded section or block opens on the step
     * after its own. The SVG's `data-step` / `data-step-count` say where.
     */
    step?: number;
}
/**
 * Group messages by the top-level section that precedes them.
 * Messages before the first section are ungrouped (always visible).
 * Only top-level sections are collapsible — sections inside blocks are excluded.
 */
declare function groupMessagesBySection(elements: readonly SequenceElement[], messages: readonly SequenceMessage[]): SectionMessageGroup[];
interface RenderStep {
    type: 'call' | 'return';
    from: string;
    to: string;
    label: string;
    messageIndex: number;
    async?: boolean;
    /**
     * An unlabeled call that is never drawn. It reopens a bar at the start of an `else`
     * branch (#2682): the activation was open before the block and an earlier
     * branch closed it.
     */
    resume?: boolean;
    /**
     * A return the author wrote (`C -> B` answering `B -> C`). It draws even
     * unlabelled, as a dashed arrow; only inferred returns are dropped (#2843).
     */
    written?: boolean;
}
/**
 * An `if` block with more than one branch, by message index: where the block
 * starts and where each branch after the first starts. Every branch is an
 * alternative to the others, so each starts from the call stack the block
 * started with.
 */
interface BranchPoints {
    readonly blockStart: number;
    readonly branchStarts: readonly number[];
}
/**
 * Build an ordered render sequence from flat messages.
 * Uses a call stack to infer where returns should be placed:
 * returns appear after all nested sub-calls complete.
 *
 * With `branches`, each later branch of an `if` block first returns to the
 * call stack the block started with (#2682): calls an earlier branch left open
 * are closed, and calls it closed are reopened by `resume` steps.
 */
declare function buildRenderSequence(messages: readonly SequenceMessage[], branches?: readonly BranchPoints[]): RenderStep[];
interface Activation {
    participantId: string;
    startStep: number;
    endStep: number;
    depth: number;
    /** Reopened at the start of an `else` branch (#2682). */
    resumed?: boolean;
}
/**
 * Compute activation rectangles from render steps.
 * Each call pushes onto the callee's stack; each return pops it.
 */
declare function computeActivations(steps: RenderStep[]): Activation[];
/**
 * Reorder participants based on explicit `position` overrides.
 * Positive positions are 0-based from the left; negative positions count from the right (-1 = last).
 * Unpositioned participants maintain their relative order, filling remaining slots.
 */
declare function applyPositionOverrides(participants: readonly SequenceParticipant[]): SequenceParticipant[];
/**
 * Order participants by first appearance in messages, then pull grouped
 * members adjacent.
 *
 * The baseline is first-occurrence order (spec §3.2 priority 3): the first
 * participant referenced by a message gets the leftmost column, regardless of
 * declaration order. A bare declaration line assigns a tag/type only — it does
 * NOT pin a column. Participants that never appear in any message fall back to
 * declaration order (priority 4) and are appended after the message-referenced
 * ones.
 *
 * When spatial `[Group]` boxes exist (priority 2), each group's members are
 * pulled adjacent at the group's first-appearance anchor, overriding their
 * individual appearance slots. With no groups this reduces to pure
 * appearance order.
 *
 * Explicit `position` overrides (priority 1) are handled separately by
 * `applyPositionOverrides`, which runs after this pass.
 */
declare function applyGroupOrdering(participants: readonly SequenceParticipant[], groups: readonly SequenceGroup[], messages?: readonly SequenceMessage[]): SequenceParticipant[];
/**
 * The steps of a step-through (#2970), in order, under the same folds and
 * folds a render with these options draws: one per message the author
 * wrote, and one per folded section or
 * block. Step `k` shows the first `k`; pass `steps[k - 1].line` as
 * `step` to draw it.
 */
declare function sequenceSteps(parsed: ParsedSequenceDgmo, options?: SequenceRenderOptions): SequenceStep[];
/**
 * Render a sequence diagram into the given container element.
 */
declare function renderSequenceDiagram(container: HTMLDivElement, parsed: ParsedSequenceDgmo, palette: PaletteColors, isDark: boolean, _onNavigateToLine?: (line: number) => void, callerOptions?: SequenceRenderOptions): void;
/**
 * Build a mapping from each note's lineNumber to the lineNumber of its
 * associated message (the last message before the note in document order).
 * Used by the app to highlight the associated message when cursor is on a note.
 */
declare function buildNoteMessageMap(elements: readonly SequenceElement[]): Map<number, number>;

/**
 * The canonical, closed set of color names accepted by the DGMO language.
 * See `docs/dgmo-language-spec.md` §1.5. Users cannot extend this list —
 * palettes only provide the per-theme hex values for these names.
 */
declare const RECOGNIZED_COLOR_NAMES: readonly ["red", "orange", "yellow", "green", "blue", "purple", "teal", "cyan", "gray", "black", "white"];

/** Complete 16-entry Nord palette. */
declare const nord: {
    nord0: string;
    nord1: string;
    nord2: string;
    nord3: string;
    nord4: string;
    nord5: string;
    nord6: string;
    nord7: string;
    nord8: string;
    nord9: string;
    nord10: string;
    nord11: string;
    nord12: string;
    nord13: string;
    nord14: string;
    nord15: string;
};
/** Color name → Nord hex for inline `(color)` annotations. */
declare const colorNames: Record<string, string>;

/**
 * Returns true iff `name` is one of the 11 recognized DGMO color names.
 */
declare function isRecognizedColorName(name: string): boolean;
/**
 * Resolves a recognized color name to its hex value for the active palette
 * (falling back to the built-in Nord defaults). Returns `null` for any
 * unrecognized input — including hex codes, CSS keywords like `pink`,
 * and typos. Callers MUST treat `null` as a parse error and emit a
 * diagnostic; do not silently fall back to the raw input.
 */
declare function resolveColor(color: string, palette?: {
    colors: Record<string, string>;
}): string | null;

/**
 * Stable diagnostic code for every bad colour, emitted as a `warning`
 * (#3422, §26.9): a hex, `rgb()` or `hsl()` value, a CSS colour name, a
 * misspelt name, or a colour in brackets. The library degrades gracefully
 * (the element keeps its default colour). Consumers that HARD-BLOCK invalid
 * colours (the MCP render gate, `validateDiagram`) block on this code.
 */
declare const INVALID_COLOR_CODE = "W_INVALID_COLOR";
/**
 * CSS / X11 color names that are NOT one of DGMO's 11 — mapped to their hex so
 * a "nearest valid color" hint can be computed. This is the blocklist that lets
 * the trailing-token rule tell an *intended-but-invalid* color (`pink`,
 * `crimson`, `navy`) apart from an ordinary label word (`Zinfandel`, `Blanc`):
 * a lowercase trailing token found here is flagged, anything else stays label
 * text. Our 11 valid names are deliberately excluded. Extend freely — it only
 * sharpens detection. (Case-sensitive lowercase, matching the §1.5 color rule.)
 */
declare const INVALID_CSS_COLOR_HEX: Readonly<Record<string, string>>;
/**
 * Best-effort nearest recognized color NAME for an unsupported hex value.
 * Matches by HUE (with a low-saturation cutoff routing to black/white/gray),
 * NOT raw RGB distance to the muted palette hexes — vivid LLM colors like a
 * `#3cb44b` green would otherwise snap to `gray` against a desaturated sage.
 * Returns null for non-hex input (CSS function/keyword colors, no RGB to read).
 * Used ONLY to enrich a diagnostic — never to silently accept the value.
 */
declare function nearestNamedColor(input: string): string | null;
/**
 * True iff `token` is an INTENDED-but-invalid color: a hex/`rgb()`/`hsl()`
 * literal, or a known CSS color name that isn't one of DGMO's 11. Lets the
 * trailing-token rule flag `Rosé pink` / `Foo #e6194b` while leaving genuine
 * label words (`Zinfandel`) untouched.
 */
declare function isInvalidColorToken(token: string): boolean;
/**
 * Build the `W_INVALID_COLOR` diagnostic for a name region whose colour is
 * written wrong, or return null when it holds none (so the text stays name
 * text, silently). Two forms are flagged: an intended-but-invalid trailing
 * token (`Scout crimson`, `Foo #e6194b`), and a recognized colour in
 * brackets (`Done(green)`). Both stay in the name. Called by `extractColor`
 * and `splitNameAndMeta`, the shared §1.5 colour peel.
 */
declare function invalidColorDiagnostic(token: string, line: number, nameRegion?: string): DgmoError | null;
/**
 * Resolves a color name and pushes a warning diagnostic on failure.
 * Returns the hex string for valid names, or `undefined` for unknown
 * input (after pushing `W_INVALID_COLOR`). Use this from parsers that have
 * a diagnostics array and a line number in scope. Hex, `rgb()`, `hsl()`
 * and CSS names are not DGMO colours (§1.5): only the 11 names recolour
 * correctly across every palette and theme.
 */
declare function resolveColorWithDiagnostic(color: string, line: number, diagnostics: DgmoError[], palette?: {
    colors: Record<string, string>;
}): string | undefined;
/** @deprecated Use getSeriesColors(palette) from '@/lib/palettes' instead. */
declare const seriesColors: string[];

/** What `validateThemeFile` answers. */
type ThemeFileResult = {
    readonly ok: true;
    /** The theme, in the same shape the registry and the renderers take. */
    readonly palette: PaletteConfig;
    /**
     * The single mode the file declared, or `null` when it defined both.
     * A one-mode theme colors both modes identically — the file says which
     * one it was drawn for, and that is what a light/dark control has to
     * show rather than offer.
     */
    readonly mode: 'light' | 'dark' | null;
} | {
    readonly ok: false;
    readonly errors: readonly string[];
};
/**
 * Validate a parsed theme file against the palette shape, and refuse one whose
 * text-on-fill colors cannot be read.
 *
 * The file carries `id`, `name`, and either both `light` and `dark`, or a
 * `mode` naming the single mode it defines. A one-mode file colors both modes
 * from the mode it defined — a desktop theme is written for one of the two and
 * the app has nothing else to show in the other.
 *
 * Every problem is reported, not just the first: somebody is going to edit this
 * file again, and one error per save is a slow way to learn the shape.
 */
declare function validateThemeFile(input: unknown): ThemeFileResult;

type ThemeStyle = Pick<PaletteConfig, 'radius' | 'strokeWeight' | 'background'>;
/**
 * Apply a theme's style fields to a finished SVG. Returns `svg` itself when
 * nothing applies, so a theme without the fields is byte-identical.
 */
declare function applyThemeStyle(svg: string, style: ThemeStyle | undefined): string;

type PaletteMode = 'light' | 'dark';
interface PaletteDirective {
    /** The source with every palette line (and its block) turned into `//`. */
    content: string;
    /** The built-in palette the file names, when it names a valid one. */
    paletteId?: string;
    /** The embedded palette the file carries, when its block validated. */
    palette?: PaletteConfig;
    /** The mode word, or the one mode an embedded block defines. */
    mode?: PaletteMode;
    /** Embedded palette: the line of each section's `text` colour. */
    textLines?: Partial<Record<PaletteMode, number>>;
    diagnostics: DgmoError[];
}
/**
 * Lift the `palette` line(s) out of `content`. The last valid line wins, as
 * the last of the `fill-*` family does. A file with no palette line comes back
 * unchanged, and the same string.
 */
declare function extractPaletteDirective(content: string): PaletteDirective;
type RenderTheme = 'light' | 'dark' | 'transparent';
/**
 * Who wins, highest first: the caller's `paletteOverride` (a deliberate
 * per-embed choice such as a fence attribute or an explicit CLI `--palette`),
 * the file's own line or block, the caller's default `palette`, Slate.
 *
 * The mode — the mode word, or the one mode a block defines — travels with
 * the file's palette and applies only when that palette is the one drawn.
 * `light` keeps a caller's `transparent`, which already draws the light
 * colours with no background; `dark` with a caller's `transparent` draws the
 * dark colours with no background (`transparentDark`, diagrammo/diagrammo#1836).
 *
 * `palette` is set when the file's embedded palette wins; it is in no
 * registry, so a caller draws from it rather than looking `paletteId` up.
 */
declare function choosePalette(directive: PaletteDirective, caller: {
    palette?: string;
    paletteOverride?: string;
    theme?: RenderTheme;
}): {
    paletteId: string;
    palette?: PaletteConfig;
    theme: RenderTheme;
    /**
     * Set when the caller asked for `transparent` and the file pinned `dark`:
     * the dark colours are drawn with no canvas (diagrammo/diagrammo#1836).
     */
    transparentDark?: true;
};

/**
 * Which characters the bundled Inter cannot draw.
 *
 * Inter covers Latin, Greek and Cyrillic. It has no CJK, Devanagari, Tamil,
 * Arabic, Hebrew or Thai — and never did, upstream included. In a browser that
 * is harmless: `FONT_FAMILY` ends in `system-ui, …, sans-serif` and the browser
 * walks that chain per character, so a Japanese reader sees Japanese.
 *
 * 🔴 When rasterising it is not harmless. resvg resolves the whole family chain
 * against the fonts it was given, so text in a script the bundled font lacks
 * falls back to whatever system fonts resvg loaded — and if it loaded none, it
 * draws NOTHING. Not a .notdef box: nothing, silently, exit code 0. Measured
 * 2026-08-07 on `@diagrammo/dgmo-cli` 0.62.3 — a bar chart labelled 日本語
 * rasterised to pixels identical to one labelled with a Private Use codepoint
 * that exists in no font at all.
 *
 * That is why `loadSystemFonts` is now always on at both rasterising call sites.
 * This module covers what that fix cannot: a machine with no font for the script
 * — a bare CI container, most Docker images — still draws nothing, and the
 * output is silently wrong rather than loudly broken. So a diagram carrying
 * characters outside the bundled coverage is a PORTABILITY warning: it renders
 * here because this machine happens to have a font, and may not render there.
 *
 * Coverage is read from `fonts/coverage.json`, generated by
 * `scripts/build-fonts.mjs` from the real subset output — never hand-written,
 * so it cannot drift from the bytes actually shipped.
 */
/** A closed codepoint range, `[start, end]` inclusive. */
type CodepointRange = readonly [number, number];
/** What `fonts/coverage.json` holds. */
interface FontCoverage {
    /** Ranges the built TTF actually contains, ascending and non-overlapping. */
    readonly ranges: readonly CodepointRange[];
}
/** One run of characters the bundled font cannot draw. */
interface UncoveredRun {
    /** The characters themselves, deduplicated, in first-seen order. */
    readonly characters: string;
    /** A human-readable guess at the script, for the message. */
    readonly script: string;
    /** How many distinct codepoints in this run. */
    readonly count: number;
}
/**
 * Pull the drawable text out of a rendered SVG.
 *
 * Reads `<text>` and `<tspan>` content rather than the diagram source, because
 * the source also holds directives, colour names and chart-type keywords that
 * are never drawn — warning about a character in a line nobody sees would be
 * noise. Entities are decoded, since `&amp;` reaches the font as `&`.
 */
declare function textFromSvg(svg: string): string;
/**
 * Group the characters of `text` that the bundled font cannot draw, by script.
 *
 * Control characters and whitespace are ignored — they are never drawn and a
 * newline is not a coverage gap.
 */
declare function uncoveredCharacters(text: string, coverage: FontCoverage): readonly UncoveredRun[];
/**
 * The warning a rasterising caller should print, or `undefined` when every
 * character is covered.
 *
 * Phrased as portability rather than failure, because with system fonts loaded
 * it usually HAS rendered on this machine — the risk is the next machine. It
 * never says "will not render", which would be wrong here and ignored there.
 */
declare function fontPortabilityWarning(runs: readonly UncoveredRun[]): string | undefined;

declare const CLOUD_API = "https://api.diagrammo.app";
interface CloudSpaceTarget {
    /** A space API key (`dgmo_sk_…`). */
    apiKey: string;
    spaceId: string;
    /** Defaults to the global `fetch`. */
    fetch?: typeof fetch;
}
/** A diagram in a space; `folder` is its path from the space root, `''` at the root. */
interface SpaceDiagramSummary {
    id: string;
    title: string;
    folder: string;
    chartType: string | null;
    version: string | null;
    updatedAt: number;
}
interface SpaceDiagram extends SpaceDiagramSummary {
    source: string;
}
interface SpacePutResult {
    action: 'created' | 'updated';
    id: string;
    title: string;
    folder: string;
    version: string | null;
}
/** Any failure; `status` is the Cloud's HTTP status when there was one. */
declare class CloudSpaceError extends Error {
    readonly status?: number | undefined;
    constructor(message: string, status?: number | undefined);
}
/**
 * Write `source` as the diagram titled `title` in `folder` (a path from the
 * space root; omitted = the root): updates that diagram if it exists, else
 * creates it, private. Re-sending the same bytes is a no-op on the server.
 */
declare function putSpaceDiagram(target: CloudSpaceTarget, diagram: {
    source: string;
    title: string;
    folder?: string;
}): Promise<SpacePutResult>;
/** Read one diagram, by `id` or by `title` in `folder` (omitted = the root). */
declare function getSpaceDiagram(target: CloudSpaceTarget, which: {
    id: string;
} | {
    title: string;
    folder?: string;
}): Promise<SpaceDiagram>;
/** Every diagram in the space, sorted by folder path then title. */
declare function listSpaceDiagrams(target: CloudSpaceTarget): Promise<SpaceDiagramSummary[]>;

declare const TITLE_FONT_SIZE = 20;
declare const TITLE_Y = 30;
/**
 * Where the drawing starts under the title (#1838): the top of the first
 * thing drawn, in root units, when a chart has a title and no legend above
 * its drawing. Thirty under the title's baseline.
 */
declare const FRAME_BODY_TOP: number;
/**
 * The gap from the bottom of a legend drawn above the drawing to the top of
 * the drawing (#1838).
 */
declare const LEGEND_BODY_GAP = 24;
/**
 * The canvas edge a left- or right-aligned frame part sits in from (#1838):
 * title, subtitle, legend and footer share it.
 */
declare const FRAME_INSET = 20;
/**
 * Chart types whose title is part of the face, drawn large and placed by the
 * chart itself. They keep it and ignore the alignment lines (owner,
 * 2026-11-13).
 */
declare const HERO_TITLE_TYPES: readonly string[];

/** Pin `now()` to a fixed instant. Pass `null` to go back to real time. */
declare function setPinnedNow(ms: number | null): void;

export { ARROW_DIAGNOSTIC_CODES, CLOUD_API, CYLINDER_RY, CloudSpaceError, CompactViewState, DEFAULT_FONT_NAME, DOCUMENT_WAVE, DgmoError, EVENT_LINE_HIDDEN_EVENT, EXAMPLES_SHOWN, FLOWCHART_STRUCTURE_CODE, FONT_FAMILY, FRAME_BODY_TOP, FRAME_INSET, GeoExtent, HERO_TITLE_TYPES, DEFAULT_DIM_OPACITY as HOVER_DIM_OPACITY, IMAGE_NOT_UPLOADED, INFRA_BEHAVIOR_KEYS, INVALID_COLOR_CODE, INVALID_CSS_COLOR_HEX, LEGEND_BODY_GAP, LEGEND_CAPSULE_PAD, LEGEND_DOT_R, LEGEND_ENTRY_DOT_GAP, LEGEND_ENTRY_FONT_SIZE, LEGEND_ENTRY_TRAIL, LEGEND_GEAR_PILL_W, LEGEND_GROUP_GAP, LEGEND_HEIGHT, LEGEND_MAX_ENTRY_ROWS, LEGEND_PILL_FONT_SIZE, LEGEND_PILL_PAD, LEGEND_PINNED_ATTR, LEGEND_PIN_EVENT, MapData, MapLayoutLegend, MapNote, PaletteColors, PaletteConfig, ParsedMap, ParsedOrg, ParsedRaci, QUEUE_CAP, RACI_ERROR_CODES, VARIANTS as RACI_VARIANTS, RACI_WARNING_CODES, RECOGNIZED_COLOR_NAMES, RULE_COUNT, RaciMarker, RaciTask, RaciVariant, ResolvedMap, SEQUENCE_VIEW_VERBS, ScaleContext, TITLE_FONT_SIZE, TITLE_Y, TOGGLE_CUE_ATTR, TagEntry, TagGroup, WHITEBOARD_COLORS, WHITEBOARD_CONTAINER_FONT, WHITEBOARD_CONTAINER_WEIGHT, WHITEBOARD_ELEMENT_KEYWORDS, WHITEBOARD_FAN_SPACING, WHITEBOARD_FILLS, WHITEBOARD_HEADS, WHITEBOARD_HOP_RADIUS, WHITEBOARD_LABEL_MIN_FONT, WHITEBOARD_LABEL_POSITIONS, WHITEBOARD_LINE_ATTACH_PX, WHITEBOARD_NOTE_COLOR, WHITEBOARD_NOTE_FONT, WHITEBOARD_NOTE_HEIGHT, WHITEBOARD_NOTE_WIDTH, WHITEBOARD_SHAPE_KINDS, WHITEBOARD_STROKE_STYLES, addDurationToDate, albersSkewFallback, analyzePert, applyCollapseProjection, applyGroupOrdering, applyPositionOverrides, applyThemeStyle, atlasPalette, authoredCollapsedIds, blueprintPalette, boxesAndLinesLayoutToWhiteboard, boxesAndLinesToWhiteboard, breakAtoms, broadsheetPalette, buildNoteMessageMap, buildRenderSequence, buildSimulationContext, buildTagLaneRowList, calculateSchedule, catppuccinPalette, choosePalette, clearEventLineMuted, clipWhiteboardConnector, collapseBoxesAndLines, collapseMindmapTree, collapseOrgTree, collapseSitemapTree, collapseStateGroups, collapsedBLGroupsFromSource, collapsedComparisonGroupsFromSource, collapsedJourneyPhasesFromSource, collapsedPertGroupIdsFromSource, collapsedRaciPhasesFromSource, collapsedSequenceBlockLinesFromSource, collapsedSequenceNoteLinesFromSource, collapsedSequenceSectionLinesFromSource, collectDiagramRoles, collectTasks, colorNames, computeActivations, computeCardArchive, computeCardMove, computeCycleLayout, computeInfra, computeInfraLegendGroups, computeLegendLayout, computeRadarLayout, computeTimeTicks, controlsGroupCapsuleWidth, copyMindmapSubtree, createMapGeoQuery, createMapGeoQueryForLayout, deleteMindmapNode, deleteMindmapNodeKeepChildren, displayName, emitWhiteboard, emitWhiteboardElement, encodeQr, extractCategorizeRule, extractSymbols$2 as extractClassSymbols, extractColorRule, extractSymbols$1 as extractErSymbols, extractSymbols$3 as extractFlowchartSymbols, extractSymbols as extractInfraSymbols, extractPaletteDirective, extractPertSymbols, extractSection, extractTitleRule, findSequenceView, fitWhiteboardLabel, fitWhiteboardNote, fitWrapped, focusBoxesAndLines, focusEventLine, focusOrgTree, foldsWithPicks, fontPortabilityWarning, formatChartTypeList, formatDateLabel, formatDiagramValidation, formatExamples, formatOffsetLabel, getEventLineHidden, getExtendedChartLegendGroups, getLegendReservedHeight, getOrCreateName, getRadarGeometry, getSimpleChartLegendGroups, getSpaceDiagram, groupMessagesBySection, hoverCssFor, inferParticipantType, inferRoles, inkOutlinePath, insertMindmapChild, insertMindmapParent, insertMindmapSibling, insertMindmapSiblingAbove, insertMindmapSubtree, insideSequenceView, invalidColorDiagnostic, isArchiveColumn, isExampleFor, isInvalidColorToken, isRecognizedColorName, isSequenceBlock, isSequenceNote, isWhiteboardColor, isWhiteboardImageRef, isWhiteboardShapeKind, layoutBlock, layoutBoxesAndLines, layoutBracket, layoutC4Components, layoutC4Containers, layoutC4Context, layoutC4Deployment, layoutClassDiagram, layoutERDiagram, layoutFamily, layoutGraph, layoutInfra, layoutJourneyMap, layoutMap, layoutMindmap, layoutOrg, layoutPert, layoutSitemap, layoutSwimlane, layoutTreemap, layoutTreemapSunburst, layoutWireframe, legendEntryWidth, legendPinCss, listSpaceDiagrams, loadMapData, looksLikeClassDiagram, looksLikeERDiagram, looksLikeFlowchart, looksLikeMap, looksLikePert, looksLikeSequence, looksLikeSitemap, looksLikeState, mapBackgroundColor, mapContentAspect, mapExportDimensions, mapNeutralLandColor, measurePertAnalysisBlock, measureText, depthColor as mindmapDepthColor, mindmapGroupTops, moveMindmapNode, moveMindmapNodes, mulberry32, nearestNamedColor, nord, nordPalette, normalizeName, normalizePlace, orderArcNodes, parseAndLayoutInfra, parseBlock, parseBody, parseBoxesAndLines, parseBracket, parseC4, parseCalendar, parseChart, parseClassDiagram, parseClock, parseComparison, parseCountdown, parseCycle, parseDataRowValues, parseDot, parseERDiagram, parseEventLine, parseExtendedChart, parseFamily, parseFixedOffset, parseFlowchart, parseGantt, parseGoal, parseInArrowLabel, parseInfra, parseInlineMarkdown, parseJourneyMap, parseKanban, parseLiveLink, parseMap, parseMindmap, parseOwnership, parsePert, parsePyramid, parseQr, parseRing, parseSequenceDgmo, parseSequenceDgmo as parseSequenceDiagram, parseSitemap, parseState, parseSwimlane, parseSwot, parseTechRadar, parseTimelineDate, parseTreemap, parseTypeAliases, parseVersionControl, parseVisualization, parseWaterfall, parseWhiteboard, parseWireframe, pickBranch, pickedSequenceArm, placeMindmapBranch, placeMindmapBranchGroup, pruneBranchPicks, putSpaceDiagram, cellAppendMarker as raciCellAppendMarker, cellCycle as raciCellCycle, cellRemove as raciCellRemove, cellReplace as raciCellReplace, readMindmapOutline, rebuildMapProjection, referenceForChartType, relayoutPert, renameMindmapNode, renameMindmapTagGroup, renameMindmapTagValue, render, renderArcDiagram, renderBlock, renderBlockForExport, renderBody, renderBodyForExport, renderBoxesAndLines, renderBoxesAndLinesForExport, renderBracket, renderBracketForExport, renderC4ComponentsForExport, renderC4Containers, renderC4ContainersForExport, renderC4Context, renderC4ContextForExport, renderC4Deployment, renderC4DeploymentForExport, renderCalendar, renderClassDiagram, renderClassDiagramForExport, renderClock, renderClockForExport, renderComparison, renderCountdown, renderCountdownForExport, renderCycle, renderCycleForExport, renderDot, renderERDiagram, renderERDiagramForExport, renderEventLine, renderEventLineForExport, renderFamily, renderFamilyForExport, renderFlowchart, renderFlowchartForExport, renderForExport, renderGantt, renderGoal, renderGoalForExport, renderInfra, renderJourneyMap, renderJourneyMapForExport, renderKanban, renderKanbanForExport, renderLegendD3, renderLegendSvg, renderLegendSvgFromConfig, renderLiveLinkCard, renderMap, renderMapForExport, renderMapLayout, renderMindmap, renderMindmapForExport, renderOrg, renderOrgForExport, renderOwnership, renderPert, renderPertAnalysisBlock, renderPertForExport, renderPyramid, renderPyramidForExport, renderQr, renderQuadrant, renderQuadrantFocus, renderQuadrantFocusForExport, renderRaci, renderRaciForExport, renderRing, renderRingForExport, renderSequenceDiagram, renderSitemap, renderSitemapForExport, renderSlopeChart, renderState, renderStateForExport, renderSwimlaneForExport, renderSwot, renderTechRadar, renderTechRadarForExport, renderTimeline, renderTreemap, renderTreemapForExport, renderTreemapIcicle, renderTreemapIcicleForExport, renderTreemapSunburst, renderTreemapSunburstForExport, renderVenn, renderVersionControl, renderVersionControlForExport, renderWaterfall, renderWhiteboard, renderWireframe, renderWordCloud, resolveCalendarActiveGroup, resolveColor, resolveColorWithDiagnostic, resolveMap, resolvePlace, resolveSequenceView, resolveTaskName, rollUpContextRelationships, sameWhiteboard, sampleBetaPert, searchZones, sequenceBlockArms, sequenceStateAsWritten, sequenceSteps, sequenceViewChanged, sequenceViewCompletion, seriesColors, setEventLineHidden, setMindmapNodeColor, setMindmapNodeDescription, setMindmapNodeSide, setMindmapNodeTag, setPickedBlockBranchOpen, setPinnedNow, simulateCanonical, simulateFast, slatePalette, startClocks, startCountdowns, targetToMs, textFromSvg, tickClocks, tickCountdowns, tidewaterPalette, toggleCueCss, tokyoNightPalette, truncateBareUrl, truncateText, uncoveredCharacters, unionCollapsedSequenceNotes, unionCollapsedSitemapNodes, unpickBranch, validateComputed, validateDiagram, validateFlowchartStructure, validateInfra, validateLabelCharacters, validateThemeFile, visibleWhiteboardElements, visibleWhiteboardIndices, whiteboardAttachTargetAt, whiteboardBendFor, whiteboardBendHandle, whiteboardBounds, whiteboardConnectorAttachments, whiteboardConnectorLabelBox, whiteboardConnectorLabelPoints, whiteboardConnectorPaint, whiteboardDocumentPath, whiteboardDocumentWave, whiteboardDocumentWavePoints, whiteboardDrawBand, whiteboardDrawOrder, whiteboardDrawnBend, whiteboardHopStops, whiteboardLabelCentreY, whiteboardLabelHeight, whiteboardLabelPosition, whiteboardLabelShift, whiteboardLabelWidth, whiteboardLineAttachments, whiteboardMeaningKey, whiteboardNearestOnSegment, whiteboardNoteFold, whiteboardQueuePath, whiteboardSegmentMidpoint, whiteboardSegmentNormal, whiteboardSegmentPoint, whiteboardShapeAt, whiteboardShapeContains, whiteboardShapeLabel, wrapTextToWidth, wrapWhiteboardLabel };
export type { Activation, AncestorInfo, ArcLink, ArcNodeGroup, BLCollapseResult, BLEdge, BLGroup, BLLayoutEdge, BLLayoutGroup, BLLayoutNode, BLLayoutResult, BLNode, BlipTrend, BlockCell, BlockGrid, BlockLayoutItem, BlockLayoutResult, BlockNode, BlockOptions, BodyFigure, BodyOptions, BodyPart, BoxesAndLinesToWhiteboardResult, BracketMode, BracketSide, BranchPickState, C4ArrowType, C4DeploymentNode, C4Element, C4ElementType, C4Group, C4LayoutBoundary, C4LayoutEdge, C4LayoutNode, C4LayoutResult, C4LegendEntry, C4LegendGroup, C4Relationship, C4Shape, C4TagEntry, C4TagGroup, CalendarRenderOptions, ChartDataPoint, ChartEra, ChartType$1 as ChartType, ClassLayoutEdge, ClassLayoutNode, ClassLayoutResult, ClassMember, ClassModifier, ClassNode, ClassRelationship, ClockEntry, ClockFace, ClockZoneKind, CloudSpaceTarget, CodepointRange, CollapsedMindmapResult, CollapsedOrgResult, CollapsedSitemapResult, CollapsedView, ComparisonRenderOptions, ComputedInfraEdge, ComputedInfraModel, ComputedInfraNode, ContextRelationship, CountUnits, CreateMapGeoQueryOptions, CycleEdge, CycleLayoutEdge, CycleLayoutNode, CycleLayoutResult, CycleNode, CycleRenderOptions, D3ExportDimensions, DiagramSymbols, DiagramValidation, Duration, DurationUnit, ERCardinality, ERColumn, ERConstraint, ERLayoutEdge, ERLayoutNode, ERLayoutResult, ERRelationship, ERTable, ElseIfBranch, EventLineEra, EventLineEvent, EventLineFocus, EventLineHidden, EventLineOptions, ExpandedActivity, ExtendedChartType, FamilyChild, FamilyChildEdge, FamilyLayoutNode, FamilyLayoutResult, FamilyMarriageBar, FamilyPerson, FamilySex, FamilyUnion, FocusOrgResult, FocusResult, FocusTarget, FontCoverage, GanttDependency, GanttEra, GanttGroup, GroupRow as GanttGroupRow, GanttHolidays, GanttInteractiveOptions, LaneHeaderRow as GanttLaneHeaderRow, GanttMarker, GanttNode, GanttOptions, Row as GanttRow, GanttTask, TaskRow as GanttTaskRow, GetOrCreateNameResult, GoalBand, GoalMeasure, GoalMode, GoalOptions, GraphDirection, GraphEdge, GraphGroup, GraphNode, GraphShape, InfraAvailabilityPercentiles, InfraBehaviorKey, InfraCbState, InfraComputeParams, InfraDiagnostic, InfraEdge, InfraGroup, InfraLatencyPercentiles, InfraLayoutEdge, InfraLayoutGroup, InfraLayoutNode, InfraLayoutResult, InfraLegendGroup, InfraNode, InfraPlaybackState, InfraProperty, InfraRole, InfraTagGroup, InlineSpan, JourneyMapAnnotation, JourneyMapInteractiveOptions, JourneyMapLayout, JourneyMapPersona, JourneyMapPhase, JourneyMapStep, KanbanCard, KanbanColumn, KanbanTagEntry, KanbanTagGroup, LayoutEdge, LayoutGroup, LayoutNode, LayoutOptions$1 as LayoutOptions, LayoutResult$1 as LayoutResult, LegendCallbacks, LegendConfig, LegendControl, LegendGroupData, LegendHandle, LegendLayout, LegendMode, LegendPalette, LegendPinDetail, LegendPosition, LegendState, MapExportDimensions, MapGeoQuery, MapLayout, MapLayoutInset, MapLayoutLeg, MapLayoutNote, MapLayoutNoteCard, MapLayoutPoi, MapLayoutRegion, MapLayoutStretch, MapNoteTarget, MapProjectionKind, MapProjectionParams, MapProjectionSpec, MemberVisibility, MindmapEditResult, MindmapGroupEditResult, MindmapLayoutEdge, MindmapLayoutNode, MindmapLayoutResult, MindmapMoveTarget, MindmapNode, MonteCarloResult, NameEntry, NearestCity, NodeDetail, OrgContainerBounds, OrgLayoutEdge, OrgLayoutNode, OrgLayoutResult, PaletteDirective, ParseInArrowLabelResult, ParsedBlock, ParsedBody, ParsedBoxesAndLines, ParsedBracket, ParsedC4, ParsedCalendar, ParsedChart, ParsedClassDiagram, ParsedClock, ParsedComparison, ParsedCountdown, ParsedCycle, ParsedDot, ParsedERDiagram, ParsedEventLine, ParsedExtendedChart, ParsedFamily, ParsedGantt, ParsedGoal, ParsedGraph, ParsedInfra, ParsedJourneyMap, ParsedKanban, ParsedLiveLink, ParsedMindmap, ParsedOwnership, ParsedPert, ParsedPyramid, ParsedQr, ParsedRing, ParsedSequenceDgmo, ParsedSitemap, ParsedSwimlane, ParsedSwot, ParsedTechRadar, ParsedTreemap, ParsedVersionControl, ParsedVisualization, ParsedWaterfall, ParsedWhiteboard, ParsedWireframe, ParticipantType, PertActivity, Anchor as PertAnchor, PertDirection, PertEdge, PertGroup, PertLayoutEdge, PertLayoutGroup, PertLayoutNode, LayoutOverrides as PertLayoutOverrides, LayoutResult as PertLayoutResult, PertMilestone, PertOptions, PertRenderOptions, PlaceResolution, PlacedLabel, ProjectedCity, PyramidLayer, QrMatrix, QuadrantPosition, RaciDragSource, RaciInteractionHandlers, RawMatch, RawSeed, RecurRule, RegionToken, RelationshipType, RenderStep, ResolvedActivity, ResolvedGroup$1 as ResolvedGroup, ResolvedPert, ResolvedGroup as ResolvedPertGroup, ResolvedSchedule, ResolvedSequenceView, ResolvedTask, ResultCard, ResultTokens, RingLayer, RoundMode, SectionMessageGroup, SequenceBlock, SequenceBlockArm, SequenceElement, SequenceGroup, SequenceMessage, SequenceNote, SequenceParticipant, SequenceRenderOptions, SequenceSection, SequenceStep, SequenceView, SequenceViewAction, SequenceViewCompletion, SequenceViewHeld, SequenceViewState, SequenceViewVerb, SequenceViewWarning, SimulateOptions, SitemapDirection, SitemapEdge, SitemapLayoutEdge, SitemapLayoutNode, SitemapLayoutResult, SitemapLegendEntry, SitemapLegendGroup, SitemapNode, SpaceDiagram, SpaceDiagramSummary, SpacePutResult, StateCollapseResult, SunburstCell, SunburstLayoutResult, SwimArtifact, SwimArtifactKind, SwimEdge, SwimEvent, SwimEventPosition, SwimLane, SwimLayoutArtifact, SwimLayoutEdge, SwimLayoutMessage, SwimLayoutNode, SwimMessage, SwimNode, SwimPhase, SwimPool, SwimShape, SwimTaskType, LayoutBand as SwimlaneLayoutBand, LayoutPool as SwimlaneLayoutPool, SwimlaneLayoutResult, SwotItem, SwotRenderOptions, SwotSection, SwotSectionKey, TechRadarBlip, TechRadarLayoutPoint, TechRadarQuadrant, TechRadarRing, ThemeFileResult, ThemeStyle, TreemapCell, TreemapColorMode, TreemapLayoutResult, TreemapNode, TreemapOptions, UncoveredRun, VCBranch, VCNode, VCNote, VCOptions, VCRef, ValidateDiagramOptions, VisualizationType, WhiteboardArrow, WhiteboardAttachable, WhiteboardColor, WhiteboardConnectorAttachments, WhiteboardConnectorPaint, WhiteboardElement, WhiteboardFill, WhiteboardFitBox, WhiteboardHeads, WhiteboardImage, WhiteboardInk, WhiteboardLabelBox, WhiteboardLabelPosition, WhiteboardLabelRect, WhiteboardLine, WhiteboardNote, WhiteboardNoteLine, WhiteboardNoteRun, WhiteboardOptions, WhiteboardPoint, WhiteboardRenderOptions, WhiteboardSegment, WhiteboardShape, WhiteboardShapeKind, WhiteboardShapeLabel, WhiteboardStrokeStyle, WhiteboardText, WireframeElement, WireframeElementType, WireframeFormFactor, WireframeLayout, WireframeLayoutNode, WorkWindow, ZoneSuggestion };
