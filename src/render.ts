import { rewriteMathText } from './math-text';
import type { RenderForExportOptions } from './utils/export-context';
import { renderForExport } from './d3';
import { NOTE_TICK_DX } from './annotations/note-ticks';
import { renderDataChartD3 } from './charts-d3';
import { fitSvgToContent } from './utils/export-fit';
import { injectHoverStyles } from './utils/hover-styles';
import { injectToggleCue, stripFoldAffordance } from './utils/card';
import { applyRootA11y, applyRootDesc } from './utils/root-a11y';
import { summarizeDiagram } from './utils/diagram-summary';
import { REGISTRY_BY_ID } from './chart-type-registry';
import { getRenderCategory, parseDgmo } from './dgmo-router';
import type { DgmoError } from './diagnostics';
import { makeDgmoError } from './diagnostics';
import { legendInlineSupported } from './utils/inline-header';
import { getPalette } from './palettes/registry';
import { choosePalette, extractPaletteDirective } from './palettes/directive';
import {
  extractCanvasSizeDirective,
  resolveCanvasSize,
} from './canvas-size-directive';
import { applyThemeStyle, type ThemeStyle } from './palettes/theme-style';
import {
  applyHighlightOverride,
  liftUnsupportedHighlight,
} from './utils/emphasis';
import { parseDgmoChartType } from './chart-type-detect';
import { liftLateOptions, liftUnknownOptions } from './unknown-option';
import { qrContrastWarnings } from './qr/contrast';
import type { CompactViewState } from './sharing';
import type { MapDataSource } from './d3';
import type * as Jsdom from 'jsdom';
import { MIN_READABLE_TYPE_PX } from './utils/text-measure';
import { normalizeLineSeparators } from './utils/line-separators';
import { stripXmlIllegalChars } from './utils/xml-chars';

/**
 * The diagram's own title, read from its parsed model, for the root
 * `aria-label` — or null when it sets none. Most parsers keep it on `title`;
 * gantt keeps it on `options.title`, where a `title` option line also lands.
 * Only gantt: flowchart, class, state and sitemap also file a body `title`
 * line under `options`, but draw nothing from it, and the label must not
 * name a title nobody sees.
 */
function diagramTitle(
  content: string,
  chartType: string | null
): string | null {
  const parse = chartType ? REGISTRY_BY_ID.get(chartType)?.parse : undefined;
  if (!parse) return null;
  const model = parse(content) as {
    title?: unknown;
    options?: { title?: unknown };
  };
  const title = chartType === 'gantt' ? model.options?.title : model.title;
  return typeof title === 'string' && title.trim() ? title.trim() : null;
}

// DOM globals installed for Node-side D3 rendering, scoped with ref-counting.
//
// These need to exist on `globalThis` while a D3 renderer runs (it reaches for
// `document`). The naive approach — install them once and leave them — leaks a
// jsdom `window` into the host Node process forever. That breaks hosts that run
// their OWN SSR/SSG in the same process after calling render(): notably
// Docusaurus static export, whose theme then believes it is in a browser
// (`canUseDOM` true) and crashes on bare globals this shim does NOT define
// (`requestAnimationFrame`, `MutationObserver`) or on opaque-origin
// `localStorage`. So we install on the first concurrent render and tear down
// once the last one finishes, leaving the host a clean Node environment.
const DOM_GLOBALS = [
  'document',
  'window',
  'navigator',
  'HTMLElement',
  'SVGElement',
] as const;
// The ref-count state lives on `globalThis` under a well-known symbol rather
// than in module state: dist/index and dist/block are each self-contained
// bundles, so a host importing both gets two copies of this module. With
// per-copy state, each copy keeps its own ref-count over the SAME
// `globalThis.document` — one copy's release tears down globals mid-render of
// the other. `Symbol.for` puts every copy on one shared count.
//
// The jsdom window itself outlives the globals: building one costs ~10 ms, most
// of a small chart's render, so the next render reuses it rather than paying
// again. Only the globals are torn down between renders; the window is held
// here, off `globalThis`'s named properties, where no host code can see it.
interface DomGlobalsState {
  refCount: number;
  installPromise: Promise<void> | null;
  installedByUs: boolean;
  /** Optional: a state object made by an older dgmo bundle has no field. */
  window?: Jsdom.DOMWindow;
}
const DOM_STATE_KEY = Symbol.for('diagrammo.dgmo.dom-globals');

function domState(): DomGlobalsState {
  const g = globalThis as { [DOM_STATE_KEY]?: DomGlobalsState };
  return (g[DOM_STATE_KEY] ??= {
    refCount: 0,
    installPromise: null,
    installedByUs: false,
  });
}

async function installDom(state: DomGlobalsState): Promise<void> {
  let win = state.window;
  if (win) {
    // Reused: drop anything an earlier render left in the document, so this
    // render starts from the same empty page a fresh jsdom would give it.
    win.document.head.replaceChildren();
    win.document.body.replaceChildren();
  } else {
    const { JSDOM, VirtualConsole } = await loadJsdom();
    // Concrete URL → non-opaque origin, so host code that touches
    // window.localStorage during a same-process render doesn't throw.
    win = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
      url: 'http://localhost/',
      // Silent console: jsdom prints "Not implemented: ..." (e.g. the wordcloud
      // canvas probe) to process stderr by default. Real errors still throw.
      virtualConsole: new VirtualConsole(),
    }).window;
    state.window = win;
  }
  const values: Record<(typeof DOM_GLOBALS)[number], unknown> = {
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  };
  for (const key of DOM_GLOBALS) {
    Object.defineProperty(globalThis, key, {
      value: values[key],
      configurable: true,
    });
  }
  state.installedByUs = true;
}

/**
 * Make DOM globals available for the duration of a render. No-ops in a real
 * browser or any host that already provides `document` (we never touch globals
 * we did not install). Pair every successful call with `releaseDom()`.
 */
async function acquireDom(): Promise<void> {
  const state = domState();
  if (typeof document !== 'undefined' && !state.installedByUs) return;
  state.refCount++;
  state.installPromise ??= installDom(state);
  await state.installPromise;
}

/**
 * Tear down the jsdom globals once no render is in flight. The window stays
 * on the state for the next render's `installDom`.
 */
function releaseDom(): void {
  const state = domState();
  if (!state.installedByUs) return;
  if (--state.refCount > 0) return;
  for (const key of DOM_GLOBALS) {
    delete (globalThis as Record<string, unknown>)[key];
  }
  state.installedByUs = false;
  state.installPromise = null;
  state.refCount = 0;
}

/**
 * Load jsdom server-side. The specifier is constructed at runtime so
 * downstream bundlers (Vite, Rollup, esbuild, webpack) cannot statically
 * resolve it. Without this indirection, every browser bundle of
 * @diagrammo/dgmo emits a 5+ MB jsdom chunk even though `acquireDom()`
 * guards execution with a `typeof document` check — the guard prevents
 * runtime evaluation, but the static dependency edge still pulls jsdom
 * into the bundle.
 */
async function loadJsdom(): Promise<typeof Jsdom> {
  const spec = ['js', 'dom'].join('');
  return import(/* @vite-ignore */ /* webpackIgnore: true */ spec) as Promise<
    typeof Jsdom
  >;
}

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
export async function render(
  source: string,
  options?: {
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
    legendState?: { activeGroup?: string; hiddenAttributes?: string[] };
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
  }
): Promise<{
  svg: string;
  diagnostics: DgmoError[];
  /** Detected chart type (e.g. `map`, `clock`), or undefined when inference
   *  failed. Embed callers use it to pick the default embed background. */
  chartType: string | undefined;
}> {
  // The one exit every branch passes through: whatever the source held, the
  // SVG returned is well-formed XML (#3524).
  const out = await renderUnchecked(source, options);
  return { ...out, svg: stripXmlIllegalChars(out.svg) };
}

/** `render()`'s body; its SVG may still hold XML-illegal characters. */
async function renderUnchecked(
  source: string,
  options: Parameters<typeof render>[1]
): ReturnType<typeof render> {
  // The file's `palette` line is lifted out before anything parses it; the
  // rest of this function only ever sees the source with that line commented.
  // So is a `highlight` line on a type that cannot read it (#2040): commented
  // out here, its warning carried with the palette's so every branch keeps it.
  // `$…$` math becomes plain Unicode first, so every chart type and every
  // text — labels, notes, descriptions — reads it the same (#2527).
  // U+2028 / U+2029 / lone CR first: they make line regexes backtrack (#3415).
  const math = rewriteMathText(normalizeLineSeparators(source));
  const palette = extractPaletteDirective(
    applyHighlightOverride(math.content, options?.highlight)
  );
  const highlight = liftUnsupportedHighlight(
    palette.content,
    parseDgmoChartType(palette.content)
  );
  // And a misspelt header option (#3419), so it never draws as a node.
  const unknownOpts = liftUnknownOptions(
    highlight.content,
    parseDgmoChartType(highlight.content)
  );
  const lifted = {
    content: unknownOpts.content,
    diagnostics: [...highlight.diagnostics, ...unknownOpts.diagnostics],
  };
  // The file's `size` / `aspect` line (#1966), lifted the same way. The
  // caller's width and height beat it, one dimension at a time.
  const sized = extractCanvasSizeDirective(
    lifted.content,
    parseDgmoChartType(lifted.content)
  );
  const canvas = resolveCanvasSize(sized, {
    width: options?.width,
    height: options?.height,
  });
  const directive = {
    ...palette,
    content: sized.content,
    diagnostics: [
      ...math.diagnostics,
      ...palette.diagnostics,
      ...lifted.diagnostics,
      ...sized.diagnostics,
    ],
  };
  const content = directive.content;
  const chosen = choosePalette(directive, {
    ...(options?.palette !== undefined && { palette: options.palette }),
    ...(options?.paletteOverride !== undefined && {
      paletteOverride: options.paletteOverride,
    }),
    ...(options?.theme !== undefined && { theme: options.theme }),
  });
  const theme = chosen.theme;
  const bakeHover = options?.bakeHover ?? true;

  const paletteConfig = chosen.palette ?? getPalette(chosen.paletteId);
  const paletteColors = paletteConfig[theme === 'dark' ? 'dark' : 'light'];
  // Theme style (diagrammo/diagrammo#1836): applied to the finished SVG, and
  // the same string back when the palette sets none of it.
  const themeStyle: ThemeStyle = {
    ...(paletteConfig.radius !== undefined && { radius: paletteConfig.radius }),
    ...(paletteConfig.strokeWeight !== undefined && {
      strokeWeight: paletteConfig.strokeWeight,
    }),
    ...((paletteConfig.background === 'transparent' ||
      chosen.transparentDark) && { background: 'transparent' as const }),
  };

  const parsed = parseDgmo(content);
  const chartType = parsed.chartType;
  // An option after the first content line warns in `parseDgmo` and is still
  // applied (#3425): the chart is drawn from the source with it moved up into
  // the header.
  const lateOptions = liftLateOptions(content, chartType);
  const drawn = lateOptions.content;
  let diagnostics = [
    ...directive.diagnostics,
    ...parsed.diagnostics,
    // The palette line is lifted by now, so `parseDgmo` cannot see this one.
    ...(chartType === 'qr' && chosen.palette
      ? qrContrastWarnings(content, palette, [
          theme === 'dark' ? 'dark' : 'light',
        ])
      : []),
  ];
  const category = chartType ? getRenderCategory(chartType) : null;

  // §1.9 `legend-inline` (decision #50): warn when the directive is present on a
  // chart type that doesn't render a one-line header — so it never silently
  // pretends to work. Computed here but merged at each return (some render
  // branches, e.g. map, reassign `diagnostics` and would drop it otherwise).
  const legendInlineWarning = ((): DgmoError | null => {
    if (!chartType || legendInlineSupported(chartType)) return null;
    const idx = content
      .split('\n')
      .findIndex((l) => l.trim().toLowerCase() === 'legend-inline');
    if (idx < 0) return null;
    return makeDgmoError(
      idx + 1,
      `'legend-inline' isn't supported for ${chartType} charts — the title and legend render stacked.`,
      'warning',
      'W_LEGEND_INLINE_UNSUPPORTED'
    );
  })();
  const withLegendInlineWarning = (ds: DgmoError[]): DgmoError[] =>
    legendInlineWarning ? [...ds, legendInlineWarning] : ds;

  /**
   * Tell the caller when the canvas came out WIDER than the width they asked
   * for. Twenty-one chart types size themselves from their own content and
   * discarded the request in silence — an org chart is as wide as its cards
   * are, and no amount of asking makes it narrower.
   *
   * Measured against the produced SVG rather than a list of chart types, so it
   * cannot go stale: a narrower canvas is honouring the request as a maximum
   * and says nothing; only exceeding it is worth a word. Issue #532.
   */
  const withCanvasWidthWarning = (
    ds: DgmoError[],
    svg: string
  ): DgmoError[] => {
    const asked = canvas.width;
    if (!asked || asked <= 0) return ds;
    const vb = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) /.exec(svg);
    const got = vb ? Number(vb[1]) : NaN;
    if (!Number.isFinite(got) || got <= asked + 1) return ds;
    return [
      ...ds,
      makeDgmoError(
        1,
        `This ${chartType ?? 'diagram'} is ${Math.round(got)}px wide — it sizes itself from its content, so the requested width of ${Math.round(asked)}px was not applied.`,
        'warning',
        'W_CANVAS_WIDTH_IGNORED'
      ),
    ];
  };

  /**
   * Tell the caller when `width` with `height` did not give that canvas
   * (#1965). Chart types that lay out onto the canvas come back exactly WxH;
   * the ones that size themselves from their content stay tight to it — they
   * are never padded with background to reach the box — so their height is
   * not the one asked for. Measured against the produced SVG, like the width
   * warning above, so it cannot go stale. A height on its own is not a box
   * request, so it says nothing.
   */
  const withCanvasHeightWarning = (
    ds: DgmoError[],
    svg: string
  ): DgmoError[] => {
    const askedW = canvas.width;
    const askedH = canvas.height;
    if (!askedW || askedW <= 0 || !askedH || askedH <= 0) return ds;
    const vb = /viewBox="[-\d.]+ [-\d.]+ [\d.]+ ([\d.]+)"/.exec(svg);
    const got = vb ? Number(vb[1]) : NaN;
    if (!Number.isFinite(got) || Math.abs(got - askedH) <= 1) return ds;
    return [
      ...ds,
      makeDgmoError(
        1,
        `This ${chartType ?? 'diagram'} is ${Math.round(got)}px tall — it sizes itself from its content, so the requested height of ${Math.round(askedH)}px was not applied.`,
        'warning',
        'W_CANVAS_HEIGHT_IGNORED'
      ),
    ];
  };

  /**
   * Warn when a wide sequence or flowchart would be read below
   * `MIN_READABLE_TYPE_PX` at the stated width (#1844). dgmo never scales type
   * down itself — the consumer shrinks the content-sized canvas into the width
   * it has — so the effective size is the body type times asked/produced. Only
   * a stated width (the caller's or the file's `size`) counts; with none
   * there is nothing to measure
   * against. The body size is the most common `font-size` in the SVG.
   */
  const withMinTypeWarning = (ds: DgmoError[], svg: string): DgmoError[] => {
    if (chartType !== 'sequence' && chartType !== 'flowchart') return ds;
    const asked = canvas.width;
    if (!asked || asked <= 0) return ds;
    const vb = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) /.exec(svg);
    const got = vb ? Number(vb[1]) : NaN;
    if (!Number.isFinite(got) || got <= asked + 1) return ds;
    const counts = new Map<number, number>();
    for (const m of svg.matchAll(/font-size="([\d.]+)"/g)) {
      const px = Number(m[1]);
      counts.set(px, (counts.get(px) ?? 0) + 1);
    }
    let body = 0;
    let best = 0;
    for (const [px, n] of counts) {
      if (n > best) {
        best = n;
        body = px;
      }
    }
    const effective = (body * asked) / got;
    if (!(body > 0) || effective >= MIN_READABLE_TYPE_PX) return ds;
    return [
      ...ds,
      makeDgmoError(
        1,
        `This ${chartType} is ${Math.round(got)}px wide, so at a width of ${Math.round(asked)}px its ${body}px type is drawn at about ${effective.toFixed(1)}px — under the ${MIN_READABLE_TYPE_PX}px minimum. Split it into smaller diagrams.`,
        'warning',
        'W_TYPE_BELOW_MINIMUM'
      ),
    ];
  };
  /**
   * Warn when a faceted line chart's notes list is taller than the chart it
   * sits under (#2491). The grid stamps both heights on the root.
   */
  const withNotesListWarning = (ds: DgmoError[], svg: string): DgmoError[] => {
    const notes = Number(/data-notes-h="([\d.]+)"/.exec(svg)?.[1]);
    const chart = Number(/data-chart-h="([\d.]+)"/.exec(svg)?.[1]);
    if (!(notes > 0) || !(chart > 0) || notes <= chart) return ds;
    const spec = NOTE_TICK_DX.NOTES_TALLER_THAN_CHART;
    return [
      ...ds,
      makeDgmoError(1, spec.message({ notes, chart }), 'warning', spec.code),
    ];
  };
  const withCanvasWarnings = (ds: DgmoError[], svg: string): DgmoError[] =>
    withNotesListWarning(
      withMinTypeWarning(
        withCanvasHeightWarning(withCanvasWidthWarning(ds, svg), svg),
        svg
      ),
      svg
    );

  // Build viewState from legendState (backwards compat) or use provided viewState
  const viewState: CompactViewState | undefined =
    options?.viewState ??
    (options?.legendState
      ? {
          ...(options.legendState.activeGroup !== undefined && {
            tag: options.legendState.activeGroup,
          }),
          ...(options.legendState.hiddenAttributes !== undefined && {
            ha: options.legendState.hiddenAttributes,
          }),
        }
      : undefined);

  if (category === 'data-chart') {
    // All data-chart types render through the hand-built D3 engine (no ECharts).
    await acquireDom();
    try {
      const sizeRequest = {
        ...(canvas.width !== undefined && { width: canvas.width }),
        ...(canvas.height !== undefined && { height: canvas.height }),
      };
      // Framed to what it draws (#1638), as renderForExport frames the rest.
      const raw = fitSvgToContent(
        await renderDataChartD3(drawn, theme, paletteColors, sizeRequest),
        sizeRequest
      );
      // Bake pure-CSS hover while jsdom is still installed (the injector scans
      // the SVG DOM for group values). No-op unless `chartType` has a registry
      // row and `bakeHover` is on.
      const svg = applyRootDesc(
        applyRootA11y(
          injectHoverStyles(applyThemeStyle(raw, themeStyle), chartType, {
            bakeHover,
          }),
          chartType,
          diagramTitle(content, parsed.chartType)
        ),
        summarizeDiagram(content, parsed.chartType)
      );
      return {
        svg,
        diagnostics: withCanvasWarnings(
          withLegendInlineWarning(diagnostics),
          svg
        ),
        chartType: chartType ?? undefined,
      };
    } finally {
      releaseDom();
    }
  }

  // The map pipeline resolves names AFTER parsing (gazetteer/ISO lookup), so its
  // unknown-place / unknown-subdivision errors live on the ResolvedMap, not the
  // ParsedMap. renderForExport's map handler already computes that resolve —
  // capture its diagnostics through the out-param instead of re-running
  // parseMap+resolveMap here. Ref-object (not a bare let) so TS doesn't narrow
  // the closure-assigned value to null at the read below.
  const mapDiag: { current: readonly DgmoError[] | null } = { current: null };

  // Visualization/diagram and unknown/null types all go through the unified renderer
  await acquireDom();
  let svg: string;
  try {
    svg = await renderForExport(drawn, theme, paletteColors, viewState, {
      // `render()` returns a static SVG string — the CLI, embeds, the MCP
      // server — so it renders the way the app's export does. Unset, every
      // renderer that keys its legend on this flag drew the app's capsule,
      // group button and swimlane switch into a PNG (#1826).
      exportMode: true,
      ...(options?.c4Level !== undefined && { c4Level: options.c4Level }),
      ...(options?.c4System !== undefined && { c4System: options.c4System }),
      ...(options?.c4Container !== undefined && {
        c4Container: options.c4Container,
      }),
      ...(options?.tagGroup !== undefined && { tagGroup: options.tagGroup }),
      ...(options?.sequenceFit !== undefined && {
        sequenceFit: options.sequenceFit,
      }),
      ...(options?.mapData !== undefined && { mapData: options.mapData }),
      ...(canvas.width !== undefined && { width: canvas.width }),
      ...(canvas.height !== undefined && { height: canvas.height }),
      ...(options?.resolveImage !== undefined && {
        resolveImage: options.resolveImage,
      }),
      ...(options?.showNotes !== undefined && {
        showNotes: options.showNotes,
      }),
      onMapResolverDiagnostics: (d) => {
        mapDiag.current = d;
      },
    });
    svg = applyThemeStyle(svg, themeStyle);
    // Bake pure-CSS hover while jsdom is still installed (no-op unless the
    // detected `chartType` has a registry row and `bakeHover` is on).
    svg = applyRootDesc(
      applyRootA11y(
        // The fold cue (#1741) rides the same gate: a host that opts out of
        // baked hover opts out of every baked hover rule.
        // `interactiveFolds: false` drops it, and the toggles' button markup.
        options?.interactiveFolds === false
          ? stripFoldAffordance(
              injectHoverStyles(svg, chartType, { bakeHover })
            )
          : bakeHover
            ? injectToggleCue(
                injectHoverStyles(svg, chartType, { bakeHover }),
                theme
              )
            : svg,
        chartType,
        diagramTitle(content, parsed.chartType)
      ),
      summarizeDiagram(content, parsed.chartType)
    );
  } finally {
    releaseDom();
  }

  // resolveMap seeds its diagnostics with the parser's, so this is a superset.
  // (The layout stage has no diagnostics producer, so there is nothing to merge.)
  // When the map assets failed to load, exportMap never resolved and the
  // out-param stays null — keep the parser diagnostics, as before.
  // It read `drawn`, so its lines map back through the late-option lift, and
  // the lift's own warnings join them.
  if (chartType === 'map' && mapDiag.current) {
    diagnostics = [
      ...directive.diagnostics,
      ...lateOptions.diagnostics,
      ...mapDiag.current.map((d) =>
        d.line > 0 ? { ...d, line: lateOptions.toOriginal(d.line) } : d
      ),
    ];
  }

  return {
    svg,
    diagnostics: withCanvasWarnings(withLegendInlineWarning(diagnostics), svg),
    chartType: chartType ?? undefined,
  };
}
