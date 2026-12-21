/**
 * Standard DGMO embed block (BL-114) — the ONE canonical
 * "diagram + source chrome" HTML builder shared by every embed surface:
 * remark-dgmo (and through it the astro/docusaurus/fumadocs/nextra/vitepress
 * wrappers), the `/auto` script-tag drop-in, `<dgmo-diagram>`, dgmo-mcp HTML
 * reports, the marketing site, and the Obsidian plugin.
 *
 * Chrome contract (user-approved 2026-07-05): the diagram is the star. A slim
 * icon toolbar sits in a reserved row below the SVG, invisible until the
 * block is hovered/focused or the source is open. Four wordless icon
 * buttons — `</>` toggles the hidden source panel, expand (full-screen),
 * copy, open-in-editor. No disclosure triangle, no text labels. The toolbar
 * IS the <summary> of a native <details>, so show/hide works with zero
 * JavaScript; copy and expand need a small delegated click handler
 * (remark-dgmo's `bindDgmo` is the reference — expand's lightbox helper is
 * mirrored across every client surface, same as copy).
 *
 * Markup vocabulary: `figure.dgmo` (`--diagram`/`--showcase`/`--error`),
 * `.dgmo-light`/`.dgmo-dark` (dual color-mode) or `.dgmo-svg` (single),
 * `details.dgmo-source-wrap > summary.dgmo-toolbar`, `.dgmo-source-inner`,
 * `pre.dgmo-pre > span.dgmo-code` with `.dgmo-tok-<role>` token spans. While
 * the source is open the wrapper gets one shared frame (`:has()` rule) so
 * diagram + code read as a single unit. No visible caption — `title` becomes
 * the wrapper's aria-label. Styles ship as `BLOCK_CSS` / `dist/block.css`.
 */

import { render } from '../render';
import type { MapDataSource } from '../d3';
import { encodeDiagramUrl } from '../sharing';
import { getPalette, resolvePaletteOrFallback } from '../palettes';
import { choosePalette, extractPaletteDirective } from '../palettes/directive';
import { highlightDgmo } from '../editor/highlight-api';
import {
  normalizeSvgForEmbed,
  defaultEmbedBackground,
} from '../utils/svg-embed';
import { renderErrorCard, docsLink } from '../error-card';
import { escapeHtml, escapeAttr } from './escape';
import { isValidAnchorId, messageAnchorLayer } from './message-anchors';
import { parseSequenceDgmo } from '../sequence/parser';
import { findSequenceView } from '../sequence/views';

export { BLOCK_CSS } from './css';

/**
 * The host fold edit (#1741), re-exported here so a browser host that already
 * reaches this entry to re-render a block — remark-dgmo's client, on a fold
 * toggle — gets the edit from the same import. Its graph is the chart-type
 * detector, three parsers and the marker helpers, all of which this entry
 * already carries; the main entry would add everything else dgmo exports.
 */
export { foldAtLine } from '../utils/fold-at-line';

/**
 * The shape `mapData` accepts. A TYPE export, deliberately — `loadMapData`
 * itself is NOT re-exported here and must not be. This entry is loaded in
 * browsers (the `<dgmo-diagram>` element, and remark-dgmo's opt-in client
 * re-render, which reaches it by dynamic import), and the loader's module
 * carries `import('fs/promises')`; pulling it in would put an unresolvable
 * Node builtin into every browser bundle of this entry to save a Node host one
 * import. Node hosts take `loadMapData` from `@diagrammo/dgmo/advanced`.
 */
export type { MapDataSource } from '../d3';

/** Default hosted editor used by "Open in editor" links. */
export const EDITOR_BASE_URL = 'https://online.diagrammo.app';

export type BlockMode = 'diagram' | 'showcase';

/**
 * Color-mode strategy for the emitted SVG(s).
 * - `auto` — render twice (light + dark) and let CSS flip visibility.
 * - `light` / `dark` / `transparent` — single render with that theme.
 */
export type BlockColorMode = 'auto' | 'light' | 'dark' | 'transparent';

export interface DgmoBlockOptions {
  /** `diagram` (default): SVG only. `showcase`: SVG + source chrome. */
  mode?: BlockMode;
  /**
   * Palette name — the surface's default, which a diagram's own `palette`
   * line beats. Default `slate`; unknown names warn + fall back.
   */
  palette?: string;
  /**
   * A palette name that beats the diagram's own `palette` line: a deliberate
   * per-embed choice such as a fence attribute (#1038). Unknown names warn +
   * fall back, like `palette`.
   */
  paletteOverride?: string;
  /**
   * A per-embed `highlight` (#2042), such as a fence's `highlight="Europe"`:
   * replaces the diagram's own `highlight` line; `none` clears it.
   */
  highlight?: string;
  /** Default `auto` (dual light/dark render). */
  colorMode?: BlockColorMode;
  /**
   * Embed background. `auto` (default) strips the theme's opaque root
   * background so the diagram blends into the host page — except for
   * background-meaningful types like `map`, which stay opaque. `transparent` /
   * `opaque` force the choice regardless of type (the embedder opt-out).
   */
  background?: 'auto' | 'transparent' | 'opaque';
  /** Default: true in showcase mode, false in diagram mode. */
  showSource?: boolean;
  /**
   * Start with the source panel expanded, so the reader sees the DGMO beside
   * the picture without pressing `</>`. Implies `showSource`. Default: false.
   * For teaching pages, where the source IS the point.
   */
  sourceOpen?: boolean;
  /** Default: true in showcase mode, false in diagram mode. */
  showCopy?: boolean;
  /**
   * Show the copy-as-image toolbar button. Default: follows `showCopy`. Needs
   * the client handler from `@diagrammo/dgmo/copy-image`; markup-only surfaces
   * can omit it.
   */
  showCopyImage?: boolean;
  /**
   * Show the expand (full-screen) toolbar button. Default: true in showcase
   * mode, false in diagram mode. Needs the client lightbox handler to do
   * anything (mirrored across surfaces); markup-only surfaces can omit it.
   */
  showExpand?: boolean;
  /** Default: true in showcase mode, false in diagram mode. */
  showOpenInEditor?: boolean;
  /** Base URL for the open-in-editor link. Default: online.diagrammo.app. */
  editorBaseUrl?: string;
  /** Outer wrapper element. Default `figure`. */
  wrapper?: 'figure' | 'div';
  /** Base class for the wrapper (styling hook). Default `dgmo`. */
  className?: string;
  /** Extra classes appended to every emitted wrapper (compat shims). */
  legacyClassNames?: string[];
  /**
   * Accessible name for the block (`aria-label` on the wrapper). NOT rendered
   * visually — the chart's visible title belongs in the DGMO source itself.
   */
  title?: string;
  /**
   * Extra `data-*` attributes for the outer wrapper, as bare names → values
   * (`{ 'dgmo-ref': 'dgm_01H…' }` emits `data-dgmo-ref="dgm_01H…"`).
   *
   * Exists so a surface can mark a block for its own client code without
   * string-patching the emitted HTML — remark-dgmo's cloud references stamp the
   * diagram id and the revision they were baked from here, and its client script
   * reads them back to decide whether a refresh is even worth a fetch. Values are
   * attribute-escaped; a key that isn't a plain identifier is dropped rather than
   * trusted, since these end up in markup verbatim.
   */
  dataAttributes?: Record<string, string>;
  /**
   * Map basemap assets, forwarded to `render()`. Without them a ` ```dgmo `
   * fence containing a map emits the error card ("This map has no basemap
   * data") — this module reads nothing from disk or the network on its own,
   * and it has no environment default, because it runs in browsers as much as
   * in build scripts.
   *
   * A Node host (a remark build, a static-site generator, a report writer)
   * passes `loadMapData` from `@diagrammo/dgmo/advanced` — as the FUNCTION, so
   * the eleven basemap JSON files are read only for a fence that turns out to
   * be a map. A browser host supplies the data itself, or a loader that
   * fetches it.
   */
  mapData?: MapDataSource;
  /**
   * Whether fold toggles answer a click on this surface (#1741). Default:
   * true. A host with no fold handler passes `false`, and each SVG is drawn
   * without the toggles' pointer cursor, hover cue and button markup; the
   * collapse bar stays. Forwarded to `render()`.
   */
  interactiveFolds?: boolean;
  /**
   * Prose deep links (#2968), such as a fence's `id=checkout`: a sequence
   * diagram with `autonumber` gets one HTML anchor per drawn message,
   * `<anchorId>-<n>` from the number `autonumber` draws, so a page link
   * `#checkout-9` scrolls to message 9 with no script. The anchors sit outside
   * the SVG, so an exported picture is unchanged. Ignored for other charts and
   * for a diagram without `autonumber`; an id that is not a letter followed by
   * letters, digits, `-` or `_` warns and is ignored.
   */
  anchorId?: string;
  /**
   * The named view to draw (#2967), such as a fence's `view=Overview`: a
   * sequence diagram is drawn in its `view` block of that name, as an export
   * draws it, with no view chip. A name no `view` block carries, or a chart
   * that has no views, draws the diagram as written and warns.
   */
  view?: string;
  /**
   * Fit to width, for a sequence diagram: fold participant groups, cheapest
   * first, until it fits `width` px at a readable size. The SVG then carries
   * `data-fit-folded` (the folded groups' lines), each folded group a
   * `data-fit-folded-group`, and a chip above the diagram reading "N folded
   * to fit · Show all" — markup only (`data-fit-chip`, `data-fit-action`
   * `show-all` or `fit-again`), the host wires the taps. `keepOpen` holds the
   * groups' lines the reader opened; `showAll` draws full size, in a
   * sideways-scrolling frame. A diagram that already fits is drawn as without
   * `fit`. Ignored for other charts.
   */
  fit?: { width: number; keepOpen?: readonly number[]; showAll?: boolean };
  /** Receives palette-fallback warnings. Default: console.warn. */
  onWarn?: (message: string) => void;
}

type ResolvedBlockOptions = Required<
  Omit<
    DgmoBlockOptions,
    | 'title'
    | 'onWarn'
    | 'mapData'
    | 'paletteOverride'
    | 'highlight'
    | 'anchorId'
    | 'view'
    | 'fit'
  >
> & {
  title: string | undefined;
  anchorId: string | undefined;
  view: string | undefined;
  fit: DgmoBlockOptions['fit'];
  paletteOverride: string | undefined;
  highlight: string | undefined;
  mapData: MapDataSource | undefined;
  onWarn: (message: string) => void;
};

export interface DgmoBlockResult {
  html: string;
  diagnostics: Array<{ message: string; line?: number; severity?: string }>;
}

function resolveBlockOptions(opts: DgmoBlockOptions): ResolvedBlockOptions {
  const mode: BlockMode = opts.mode ?? 'diagram';
  const showcase = mode === 'showcase';
  return {
    mode,
    palette: opts.palette ?? 'slate',
    paletteOverride: opts.paletteOverride,
    highlight: opts.highlight,
    colorMode: opts.colorMode ?? 'auto',
    background: opts.background ?? 'auto',
    showSource: (opts.showSource ?? showcase) || !!opts.sourceOpen,
    sourceOpen: opts.sourceOpen ?? false,
    showCopy: opts.showCopy ?? showcase,
    showCopyImage: opts.showCopyImage ?? opts.showCopy ?? showcase,
    showExpand: opts.showExpand ?? showcase,
    showOpenInEditor: opts.showOpenInEditor ?? showcase,
    editorBaseUrl: opts.editorBaseUrl ?? EDITOR_BASE_URL,
    wrapper: opts.wrapper ?? 'figure',
    className: opts.className ?? 'dgmo',
    legacyClassNames: opts.legacyClassNames ?? [],
    dataAttributes: opts.dataAttributes ?? {},
    title: opts.title,
    mapData: opts.mapData,
    interactiveFolds: opts.interactiveFolds ?? true,
    anchorId: opts.anchorId,
    view: opts.view,
    fit: opts.fit,

    onWarn: opts.onWarn ?? ((message) => console.warn(message)),
  };
}

/**
 * Render one ```dgmo source block to the standard embed HTML. Async because
 * it runs the full dgmo render pipeline (once per color mode).
 *
 * Render errors are NOT caught here — callers decide between throwing,
 * `errorBlockHtml()`, or their own fallback.
 */
export async function renderDgmoBlock(
  source: string,
  options: DgmoBlockOptions = {}
): Promise<DgmoBlockResult> {
  const opts = resolveBlockOptions(options);
  const trimmed = source.trim();
  // Resolve-with-fallback so unknown names warn here. The full config (not just
  // the id) is needed for the error card below, which indexes palette.light/.dark.
  const palette = resolvePaletteOrFallback(opts.palette, opts.onWarn);
  const override =
    opts.paletteOverride === undefined
      ? undefined
      : resolvePaletteOrFallback(opts.paletteOverride, opts.onWarn);
  const diagnostics: DgmoBlockResult['diagnostics'] = [];

  // Render one theme. `render` here is the low-level renderer, which returns an
  // empty/partial SVG (not the friendly error card) when the source has
  // error-severity diagnostics. So substitute the shared error card — the same
  // fall-through image every host shows — whenever the parse errored. Without
  // this the block emits an empty `.dgmo-light`/`.dgmo-dark` div: a blank box.
  // The detected chart type (same across color modes) selects the default embed
  // background — `map` and other background-meaningful types stay opaque.
  let chartType: string | undefined;
  // A diagram may name its own palette and pin a mode (`palette nord dark`).
  // The render honours it; the error card, the lightbox ground and the
  // background stripping below must draw from the same choice.
  const directive = extractPaletteDirective(trimmed);
  const drawnIn = (theme: 'light' | 'dark' | 'transparent') => {
    const chosen = choosePalette(directive, {
      palette: palette.id,
      ...(override !== undefined && { paletteOverride: override.id }),
      theme,
    });
    const config =
      chosen.palette ??
      [palette, override].find((p) => p?.id === chosen.paletteId) ??
      getPalette(chosen.paletteId);
    return {
      config,
      theme: chosen.theme,
      bg: config[chosen.theme === 'dark' ? 'dark' : 'light'].bg,
      // Drawn in another mode than the slot asked for: its colours were
      // picked against its own ground, so stripping that ground would put
      // dark-mode text on a light page.
      pinned: chosen.theme !== theme,
    };
  };
  const backgroundFor = (theme: 'light' | 'dark' | 'transparent') => {
    if (opts.background !== 'auto') return opts.background;
    return drawnIn(theme).pinned ? 'opaque' : defaultEmbedBackground(chartType);
  };
  const renderTheme = async (
    theme: 'light' | 'dark' | 'transparent'
  ): Promise<string> => {
    // `mapData` is spread in only when the host supplied one: under
    // `exactOptionalPropertyTypes` an explicit `undefined` is not the same as
    // an absent key, and `render()`'s option is optional rather than nullable.
    const r = await render(trimmed, {
      palette: palette.id,
      ...(override !== undefined && { paletteOverride: override.id }),
      theme,
      ...(opts.highlight !== undefined && { highlight: opts.highlight }),
      ...(opts.mapData !== undefined ? { mapData: opts.mapData } : {}),
      ...(!opts.interactiveFolds && { interactiveFolds: false }),
      // The named view (#2967) rides as a share link's `vw` would: the
      // export path draws the view's state and no chip.
      ...(opts.view !== undefined && { viewState: { vw: opts.view } }),
      ...(opts.fit !== undefined && {
        sequenceFit: {
          width: opts.fit.width,
          ...(opts.fit.keepOpen && { keepOpen: new Set(opts.fit.keepOpen) }),
          ...(opts.fit.showAll && { showAll: true }),
        },
      }),
    });
    chartType = r.chartType;
    diagnostics.push(...r.diagnostics);
    const errors = r.diagnostics.filter((d) => d.severity === 'error');
    const drawn = drawnIn(theme);
    return errors.length
      ? renderErrorCard(errors, trimmed, drawn.config, drawn.theme)
      : opts.fit
        ? pinShowAllWidth(r.svg)
        : r.svg;
  };

  // Message anchors (#2968): one layer before the theme wrappers, placed from
  // the first drawn SVG (both themes share one layout). Never on an error card.
  const anchorLayer = (svg: string): string => {
    const id = opts.anchorId;
    if (id === undefined || chartType !== 'sequence') return '';
    if (diagnostics.some((d) => d.severity === 'error')) return '';
    if (!isValidAnchorId(id)) {
      opts.onWarn(
        `anchor id "${id}" is not a usable HTML id (a letter, then letters, digits, - or _); no message anchors`
      );
      return '';
    }
    return messageAnchorLayer(trimmed, svg, id);
  };

  let svgsHtml: string;
  if (opts.colorMode === 'auto') {
    const [light, dark] = await Promise.all([
      renderTheme('light'),
      renderTheme('dark'),
    ]);
    const lightSvg = normalizeSvgForEmbed(light, {
      background: backgroundFor('light'),
    });
    svgsHtml =
      anchorLayer(lightSvg) +
      `<div class="${escapeAttr(innerClasses(opts, 'dgmo-light'))}" data-dgmo-bg="${escapeAttr(drawnIn('light').bg)}">${lightSvg}</div>` +
      // 🔴 An inline `display: none` is what makes a dual-render embed safe on
      // a host that never loaded our stylesheet. The rule that hides one of
      // the two lives only in BLOCK_CSS / remark-dgmo's client.css, and two of
      // the five framework wrappers make the consumer import that by hand — so
      // a forgotten import used to render the SAME diagram twice, stacked,
      // with a green build and nothing said (issue 507, reported from a real
      // Astro site 2026-08-26).
      //
      // 🔴 This was the `hidden` ATTRIBUTE until issue 647 and must never go
      // back. Tailwind v4's preflight ships
      //   [hidden]:where(:not([hidden='until-found'])) { display: none !important }
      // inside `@layer base`, and an important declaration in a layer outranks
      // an important declaration in no layer whatever its specificity — so the
      // dark override below could not win at any strength, and every diagram
      // on a Tailwind v4 host rendered as a zero-height empty box in dark mode
      // (measured on diagrammo.app/compare/, 2026-09-02). An inline style is
      // plain author origin, which `display: block !important` beats.
      //
      // The cost, accepted: a host whose Content-Security-Policy forbids inline
      // styles drops this attribute, and its no-stylesheet floor goes back to
      // "both diagrams". A page that DID load the stylesheet is unaffected —
      // `.dgmo-dark { display: none }` covers it.
      `<div class="${escapeAttr(innerClasses(opts, 'dgmo-dark'))}" data-dgmo-bg="${escapeAttr(drawnIn('dark').bg)}" style="display:none">${normalizeSvgForEmbed(dark, { background: backgroundFor('dark') })}</div>`;
  } else {
    const svg = await renderTheme(opts.colorMode);
    // Stash the real palette background so the expand lightbox can paint an
    // opaque surface even when this embed renders transparent (§transparent
    // embeds strip the chart bg from the SVG itself). `transparent` colorMode
    // falls back to the light background.
    const paletteBg = drawnIn(opts.colorMode).bg;
    const drawn = normalizeSvgForEmbed(svg, {
      background: backgroundFor(opts.colorMode),
    });
    svgsHtml =
      anchorLayer(drawn) +
      `<div class="${escapeAttr(innerClasses(opts, 'dgmo-svg'))}" data-dgmo-bg="${escapeAttr(paletteBg)}">${drawn}</div>`;
  }

  // A view the diagram does not have (#2967) draws it as written; a page
  // cannot show the chip that says so, so the build is told instead.
  if (
    opts.view !== undefined &&
    !diagnostics.some((d) => d.severity === 'error')
  ) {
    if (chartType !== 'sequence') {
      opts.onWarn(
        `view "${opts.view}": only sequence diagrams have views; drawn as written`
      );
    } else if (!findSequenceView(parseSequenceDgmo(trimmed), opts.view)) {
      opts.onWarn(
        `view "${opts.view}" not found in this diagram; drawn as written`
      );
    }
  }

  return { html: assembleBlock(trimmed, svgsHtml, opts), diagnostics };
}

/**
 * Assemble the standard block around already-rendered SVG markup. Exposed for
 * surfaces that render through their own pipeline (e.g. dgmo-mcp's
 * renderPipeline) but must emit the canonical chrome. `svgsHtml` must be the
 * `.dgmo-light`+`.dgmo-dark` (or `.dgmo-svg`) wrapper divs.
 */
export function buildDgmoBlockHtml(
  source: string,
  svgsHtml: string,
  options: DgmoBlockOptions = {}
): string {
  return assembleBlock(source.trim(), svgsHtml, resolveBlockOptions(options));
}

/**
 * Standard error card for a block that failed to parse/render. Same shape on
 * every surface: `.dgmo--error` with `role="alert"`, message + offending
 * source.
 */
export function errorBlockHtml(
  err: unknown,
  source: string,
  options: Pick<DgmoBlockOptions, 'className' | 'legacyClassNames'> = {}
): string {
  const msg =
    err instanceof Error ? err.message : 'Failed to render dgmo block.';
  const base = options.className ?? 'dgmo';
  const legacy = (options.legacyClassNames ?? []).join(' ');
  const cls = legacy
    ? `${base} ${legacy} ${base}--error`
    : `${base} ${base}--error`;
  // Always-present documentation link (chart-type-specific when detectable).
  const docs = docsLink(source);
  return (
    `<div class="${escapeAttr(cls)}" role="alert">` +
    `<strong>dgmo render error:</strong> ${escapeHtml(msg)}` +
    `<pre>${escapeHtml(source)}</pre>` +
    `<a class="${escapeAttr(base)}-error-docs" href="${escapeAttr(docs.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(docs.label)}</a>` +
    `</div>`
  );
}

// ============================================================
// Internals
// ============================================================

function wrapperClasses(
  opts: ResolvedBlockOptions,
  variant: 'diagram' | 'showcase'
): string {
  const base = `${opts.className} ${opts.className}--${variant}`;
  const legacy = opts.legacyClassNames.join(' ');
  return legacy ? `${base} ${legacy}` : base;
}

function innerClasses(opts: ResolvedBlockOptions, primary: string): string {
  const legacy = opts.legacyClassNames.join(' ');
  const named = legacy ? `${primary} ${legacy}` : primary;
  // Fit to width: the sideways-scrolling frame Show all draws into.
  return opts.fit ? `${named} dgmo-fit-frame` : named;
}

/**
 * Under Show all the SVG draws at full size, which the frame scrolls: the
 * root's width is stripped for the fluid embed, so its floor is stated here.
 */
function pinShowAllWidth(svg: string): string {
  const root = /<svg\b[^>]*>/.exec(svg)?.[0];
  if (!root?.includes('data-fit-show-all')) return svg;
  const w = /viewBox="[\d.-]+ [\d.-]+ ([\d.]+) /.exec(root)?.[1];
  if (!w) return svg;
  const pinned = `min-width:${w}px`;
  const tag = /style="([^"]*)"/.test(root)
    ? root.replace(/style="([^"]*)"/, `style="$1;${pinned}"`)
    : root.replace(/>$/, ` style="${pinned}">`);
  return svg.replace(root, tag);
}

function assembleBlock(
  source: string,
  svgsHtml: string,
  opts: ResolvedBlockOptions
): string {
  const Wrapper = opts.wrapper;
  const showcase = opts.mode === 'showcase';
  const variant = showcase ? 'showcase' : 'diagram';

  const ariaAttr = opts.title ? ` aria-label="${escapeAttr(opts.title)}"` : '';
  const dataAttrs = dataAttributeString(opts.dataAttributes);

  // The toolbar is emitted whenever ANY of its buttons is enabled — each
  // show* flag is independent, so authors can keep e.g. copy without the
  // source-view toggle. In `diagram` mode every flag defaults off, so this
  // stays empty unless a flag is explicitly turned on.
  const sourceHtml = sourceDisclosure(source, opts);

  return (
    `<${Wrapper} class="${escapeAttr(wrapperClasses(opts, variant))}"${ariaAttr}${dataAttrs}>` +
    svgsHtml +
    sourceHtml +
    `</${Wrapper}>`
  );
}

/**
 * Render `dataAttributes` as ` data-<name>="<value>"` pairs.
 *
 * Keys are restricted to `[a-z0-9-]` and must start with a letter: the value is
 * escaped, but the NAME is written into markup verbatim, so a key carrying a
 * quote or a space could close the attribute and open another. Dropped rather
 * than escaped — a caller passing a name that isn't an attribute name has a bug
 * we should not paper over.
 */
function dataAttributeString(attrs: Record<string, string>): string {
  return Object.entries(attrs)
    .filter(([name]) => /^[a-z][a-z0-9-]*$/.test(name))
    .map(([name, value]) => ` data-${name}="${escapeAttr(value)}"`)
    .join('');
}

// ----- icon SVGs (static author-controlled markup) -----
const CODE_ICON = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 4.5 4 3.5-4 3.5"/><path d="m6 4.5-4 3.5 4 3.5"/></svg>`;
const COPY_ICON = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V3a1.5 1.5 0 0 0-1.5-1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h2.5"/></svg>`;
const EXTERNAL_ICON = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4"/><path d="M13.5 2.5 7 9"/><path d="M12.5 9.5v3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3"/></svg>`;
// Picture frame with a sun and a hill — copy-as-image, distinct from copy-source.
const IMAGE_ICON = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><circle cx="5.5" cy="6" r="1.25"/><path d="m14.5 11-3.5-3.5-6.5 6"/></svg>`;
// Maximize / "arrows out to corners" — the full-screen expand affordance.
const EXPAND_ICON = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4"/><path d="M6.5 13.5h-4v-4"/><path d="M13.5 2.5 9 7"/><path d="M2.5 13.5 7 9"/></svg>`;

/**
 * The overlay toolbar, plus the hidden source panel when the source-view
 * toggle is on. Every button is independently gated by its own `show*` flag,
 * so any subset can be turned off:
 *
 * - `showSource` — the `</>` toggle AND the collapsible source panel. When on,
 *   the wrapper is a native `<details>` whose `<summary>` is the toolbar, so
 *   show/hide needs no JS. The toggle deliberately does NOT get the
 *   `.dgmo-toolbar-btn` class — client copy/open handlers preventDefault on
 *   `.dgmo-toolbar-btn` inside a `<summary>` (to not also toggle), and the
 *   toggle must keep the default.
 * - `showExpand` / `showCopy` / `showCopyImage` / `showOpenInEditor` — the
 *   respective buttons.
 *
 * When the source toggle is off but another button is on, there's no
 * `<details>` to drive, so the wrapper is a plain `<div>` (same
 * `.dgmo-source-wrap` / `.dgmo-toolbar` classes, so the overlay CSS is shared)
 * with no source panel. When nothing is enabled, returns ''.
 */
function sourceDisclosure(source: string, opts: ResolvedBlockOptions): string {
  const toggle = opts.showSource
    ? `<span class="dgmo-toggle" aria-label="View DGMO source">${CODE_ICON}</span>`
    : '';

  const expandButton = opts.showExpand
    ? `<button type="button" class="dgmo-toolbar-btn dgmo-expand" aria-label="View full screen">${EXPAND_ICON}</button>`
    : '';

  const copyButton = opts.showCopy
    ? `<button type="button" class="dgmo-toolbar-btn dgmo-copy" aria-label="Copy DGMO source" data-dgmo-source="${escapeAttr(source)}">${COPY_ICON}</button>`
    : '';

  const copyImageButton = opts.showCopyImage
    ? `<button type="button" class="dgmo-toolbar-btn dgmo-copy-image" aria-label="Copy as image">${IMAGE_ICON}</button>`
    : '';

  let openButton = '';
  if (opts.showOpenInEditor) {
    // 🔴 `via: 'embed'` is what makes the last hop of the loop countable at
    // all (#718). An embedded diagram's toolbar link is the one mechanism that
    // reaches somebody who has never visited the site, and until this marker
    // existed an arrival from it was indistinguishable from a pasted snapshot
    // link. The anchor below is `rel="noopener noreferrer"`, so there is no
    // referrer to read instead — this or nothing.
    const encoded = encodeDiagramUrl(source, {
      baseUrl: opts.editorBaseUrl,
      via: 'embed',
    });
    // `too-large` (or any encode failure) → omit the link; copy remains.
    if (encoded.url) {
      openButton = `<a href="${escapeAttr(encoded.url)}" target="_blank" rel="noopener noreferrer" class="dgmo-toolbar-btn dgmo-open" aria-label="Open in online editor">${EXTERNAL_ICON}</a>`;
    }
  }

  const buttons = `${toggle}${expandButton}${copyButton}${copyImageButton}${openButton}`;
  if (!buttons) return '';

  // No source-view toggle → no <details> to drive; render a plain toolbar
  // overlay with whatever buttons remain (copy/expand still work via JS; the
  // open-in-editor link is a plain anchor and needs no JS).
  if (!opts.showSource) {
    return `<div class="dgmo-source-wrap"><div class="dgmo-toolbar">${buttons}</div></div>`;
  }

  const sourceHtml = highlightedSource(source);
  return (
    `<details class="dgmo-source-wrap"${opts.sourceOpen ? ' open' : ''}>` +
    `<summary class="dgmo-toolbar" aria-label="View DGMO source">${buttons}</summary>` +
    `<div class="dgmo-source-inner">${sourceHtml}</div>` +
    `</details>`
  );
}

function highlightedSource(source: string): string {
  const tokens = highlightDgmo(source);
  const inner = tokens
    .map((t) => {
      const text = escapeHtml(t.text);
      if (!t.role || t.role === 'default') return text;
      return `<span class="dgmo-tok-${escapeAttr(t.role)}">${text}</span>`;
    })
    .join('');
  // <pre><span> rather than <pre><code>: Astro's Shiki rehype plugin and
  // Docusaurus's MDX pipeline post-process any <pre><code> pair (even ones
  // emitted as raw HTML), clobbering pre-rendered highlight spans. A <span>
  // inner element bypasses the matcher while keeping preformatted semantics.
  return `<pre class="dgmo-pre"><span class="dgmo-code">${inner}</span></pre>`;
}
