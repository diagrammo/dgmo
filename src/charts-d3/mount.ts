// ============================================================
// Framework-agnostic mount controller for hand-built data charts — SPIKE.
//
// The imperative glue a host (React preview, Obsidian, plain DOM) wraps to get
// a live, interactive D3 data-chart with NO ECharts: render the SVG, inject it,
// attach the DOM interaction adapter, and expose update()/destroy() for the
// host's lifecycle. Keeping this here (not in the React component) means it is
// testable headlessly and reusable across every consumer.
//
// A React wrapper is ~15 lines:
//   useEffect(() => {
//     const c = mountD3DataChart(ref.current, content, { theme, palette, onNavigate });
//     return () => c.destroy();
//   }, []);
//   useEffect(() => { ctrl.update(content, { theme, palette }); }, [content, theme, palette]);
// ============================================================

import { render } from '../render';
import { getPalette } from '../palettes';
import { sanitizeSvgInPlace } from '../utils/sanitize-svg';
import { renderDataChartD3 } from './index';
import {
  attachDataChartInteractions,
  type DataChartController,
} from './interactions';

export interface MountD3Opts {
  theme?: 'light' | 'dark' | 'transparent';
  palette?: string;
  /** Forwarded to the interaction adapter: source-line navigation on click. */
  onNavigate?: (line: number) => void;
  mutedColor?: string;
  surface?: string;
  text?: string;
}

export interface MountedD3Chart {
  /** Re-render with new content and/or theme/palette; re-attaches interactions. */
  update: (content: string, opts?: Partial<MountD3Opts>) => Promise<void>;
  /** Emphasize the chart element on the given source line (editor cursor sync);
   *  pass null to clear. */
  highlight: (line: number | null) => void;
  /** Tear down listeners + overlays and clear the container. */
  destroy: () => void;
}

/**
 * Render + mount an interactive D3 data chart into `container`. Returns a
 * controller; call `destroy()` on unmount. No-op interactions if the rendered
 * type carries no interactive markup.
 */
function paletteOf(o: MountD3Opts) {
  const theme = o.theme ?? 'light';
  return getPalette(o.palette ?? 'slate')[theme === 'dark' ? 'dark' : 'light'];
}

export function mountD3DataChart(
  container: HTMLElement,
  content: string,
  opts: MountD3Opts = {}
): MountedD3Chart {
  let interaction: DataChartController | null = null;
  let current: MountD3Opts = { ...opts };
  let text = content;
  let token = 0;
  let pinnedLine: number | null = null;
  // The container's size as last measured. A redraw reuses it rather than
  // reading layout again (#3050): `paint` has just replaced the SVG, so reading
  // clientWidth on the next redraw forces a synchronous layout on every
  // keystroke. The ResizeObserver keeps it current; with no observer (headless,
  // an old host) nothing reports a resize, so every paint measures.
  let lastW = 0;
  let lastH = 0;
  let sized = false;
  let resizeTimer: ReturnType<typeof setTimeout> | null = null;

  const paint = async (): Promise<void> => {
    const mine = ++token;
    // Render at the container's actual size so the chart fills the pane and
    // re-lays-out (not CSS-scales) — matching ECharts' resize behavior. When
    // unmeasured (no layout yet / headless), renderDataChartD3 falls back to
    // its default export dimensions and the ResizeObserver repaints once sized.
    if (!sized) {
      lastW = container.clientWidth;
      lastH = container.clientHeight;
      sized = ro !== null;
    }
    const width = lastW;
    const height = lastH;
    const dims = width > 0 && height > 0 ? { width, height } : undefined;

    let svg = await renderDataChartD3(
      text,
      current.theme ?? 'light',
      paletteOf(current),
      dims,
      true
    );
    // Fallback (parse error / unsupported type) → error card via render().
    if (!svg) {
      const r = await render(text, {
        ...(current.theme && { theme: current.theme }),
        ...(current.palette && { palette: current.palette }),
      });
      svg = r.svg;
    }
    if (mine !== token) return; // a newer paint superseded this one

    if (interaction) {
      interaction.destroy();
      interaction = null;
    }
    // The library's own live-DOM mount, so it goes through the same boundary
    // every host is asked to use — and the way `auto/index.ts` and
    // `element/index.ts` use it: parse into a DETACHED holder, take the <svg>
    // and nothing else, sanitize it there, and only then put it in the page.
    //
    // Both halves are load-bearing. Sanitizing after assigning into
    // `container` would be one line too late — connecting the subtree is what
    // creates an <iframe>'s browsing context and runs a custom element's
    // connectedCallback, synchronously inside the assignment. And moving every
    // child of the holder across would connect whatever sat BESIDE the
    // diagram, which is the one thing the detached parse was protecting.
    //
    // Renderer output is trusted only as far as the renderer that produced it,
    // and the error card on the fallback path above carries parser text
    // straight from the author's source.
    const holder = document.createElement('div');
    holder.innerHTML = svg;
    const parsed = holder.querySelector('svg');
    container.innerHTML = '';
    if (parsed) {
      sanitizeSvgInPlace(parsed);
      container.append(parsed);
    }
    const el = container.querySelector('svg');
    if (el) {
      const pal = paletteOf(current);
      interaction = attachDataChartInteractions(el, {
        ...(current.onNavigate && { onNavigate: current.onNavigate }),
        mutedColor: current.mutedColor ?? pal.border,
        surface: current.surface ?? pal.surface,
        text: current.text ?? pal.text,
      });
      // re-apply the editor cursor highlight after a re-render
      if (pinnedLine != null) interaction.highlight(pinnedLine);
    }
  };

  // Re-render (debounced) when the pane size changes. The callback runs after
  // layout, so reading the size here costs no extra layout; it is the only
  // place a mounted chart learns its size once the first paint has measured.
  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          const w = container.clientWidth;
          const h = container.clientHeight;
          if (w === lastW && h === lastH) return;
          lastW = w;
          lastH = h;
          sized = true;
          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(() => void paint(), 120);
        })
      : null;
  ro?.observe(container);

  void paint();

  return {
    update: async (nextContent: string, patch?: Partial<MountD3Opts>) => {
      text = nextContent;
      current = { ...current, ...patch };
      await paint();
    },
    highlight: (line: number | null) => {
      pinnedLine = line;
      interaction?.highlight(line);
    },
    destroy: () => {
      token++;
      if (resizeTimer) clearTimeout(resizeTimer);
      ro?.disconnect();
      if (interaction) interaction.destroy();
      interaction = null;
      container.innerHTML = '';
    },
  };
}
