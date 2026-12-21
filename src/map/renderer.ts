// Renderer (step 4, part 2): MapLayout → SVG, via d3-selection. THIN — all
// geometry/color/collision decisions are layout.ts; this only emits attributes.
// Layering regions → legs(edges/routes) → POIs → labels → legend (§24B.11).
// Mirrors every structured renderer's contract (container in, SVG appended,
// returns void). Legend uses renderLegendD3 — the d3-selection legend path —
// NOT the string renderLegendSvg (AR1).
import * as d3Selection from 'd3-selection';
import { FONT_FAMILY } from '../fonts';
import {
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_LINE_HEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import { mix } from '../palettes/color-utils';
import { measureText } from '../utils/text-measure';
import {
  footerOnly,
  growChartFrame,
  SUBTITLE_FONT_SIZE,
  SUBTITLE_LINE_HEIGHT,
} from '../utils/chart-frame';
import { renderClockCards } from './clock-card';
import { renderIntegratedLegend } from '../utils/legend-integration';
import type { LegendConfig } from '../utils/legend-types';
import { mapLegendConfig, mapLegendGroups, mapLegendTop } from './legend-band';
import { FULL_TEXT_ATTR, isCutShort } from '../utils/full-text';
import type { PaletteColors } from '../palettes/types';
import type { D3ExportDimensions } from '../utils/d3-types';
import type { MapData, ResolvedMap } from './resolved-types';
import {
  layoutMap,
  parsePathRings,
  type MapLayout,
  type MapLayoutRegion,
  type MapLayoutCoastlineStyle,
  type PlacedLabel,
} from './layout';
import { tagAttrKey } from '../utils/tag-groups';
import { renderInlineText } from '../utils/inline-markdown';
import {
  drawNoteKey,
  planNoteKey,
  type NoteKeyItem,
} from '../annotations/notes';
import {
  NOTE_BODY_FONT,
  NOTE_CARD_PAD,
  NOTE_HEAD_FONT,
  NOTE_LINE_RATIO,
  NOTE_NAME_FONT,
  type MapLayoutNote,
} from './notes';
import { CANVAS_BG_ATTR } from '../utils/legend-pin';

const LABEL_FONT = 11;

/** Stroke the traced coast rings (`layout.coastlineStyle.lines[].path`, from
 *  `coast-rings.ts`) thin: one path per ring, its own width, no erase pass and
 *  no mask — the rings are iso-lines on the water side by construction (#1770). */
function appendWaterLines(
  g: Sel,
  style: MapLayoutCoastlineStyle,
  pick: (line: MapLayoutCoastlineStyle['lines'][number]) => string
): void {
  for (const line of style.lines) {
    const d = pick(line);
    if (!d) continue;
    g.append('path')
      .attr('d', d)
      .attr('stroke', style.color)
      .attr('stroke-width', line.thickness)
      .attr('stroke-opacity', line.opacity)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-linecap', 'round');
  }
}

// Per-render namespace for SVG def ids (clipPaths, masks, filters, markers, the
// `<use>`-shared coast path). SVG `url(#id)` / `href="#id"` resolve document-
// globally to the FIRST matching id, so when several maps are inlined on one
// page (the docs gallery, an MDX page) shared constant ids made every later map
// reference the first map's defs — its coast `<use>` ghosted through. A
// monotonic per-render suffix makes every render's ids unique. NOT reset between
// renders, so re-renders (legend flips) and same-page siblings never collide.
let mapInstanceCounter = 0;

/** Remove the previous drawing, keeping the tooltip. Direct children only:
 *  removing the old `<svg>` takes its whole subtree, while a bare `:not(…)`
 *  matched every descendant and removed each of the ~1,400 elements of a world
 *  map one call at a time (#1943). */
function clearMapContainer(container: HTMLDivElement): void {
  d3Selection
    .select(container)
    .selectAll(':scope > :not([data-d3-tooltip])')
    .remove();
}

/** Render a resolved map into `container` (d3-selection appends an `<svg>`). */
export function renderMap(
  container: HTMLDivElement,
  resolved: ResolvedMap,
  data: MapData,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void,
  exportDims?: D3ExportDimensions,
  /** Live override of the active colouring group (interactive legend flip). */
  activeGroupOverride?: string | null
): void {
  clearMapContainer(container);
  const width = exportDims?.width ?? container.clientWidth;
  const height = exportDims?.height ?? container.clientHeight;
  if (width <= 0 || height <= 0) return;

  const layout = layoutMap(
    resolved,
    data,
    { width, height },
    {
      palette,
      isDark,
      // Export-only: forward the contain-fit request from mapExportDimensions so a
      // clamped/floored (off-aspect) export canvas letterboxes instead of
      // stretch-distorting. The in-app preview pane passes no exportDims → unset →
      // keeps the global stretch-fill.
      preferContain: exportDims?.preferContain ?? false,
      // Reserve the legend band for the mode actually drawn below (export shows
      // only the active group; preview keeps the inactive pills).
      legendMode: exportDims ? 'export' : 'preview',
      ...(activeGroupOverride !== undefined && {
        activeGroup: activeGroupOverride,
      }),
    }
  );
  drawMap(
    container,
    layout,
    resolved,
    palette,
    isDark,
    onClickItem,
    exportDims
  );
}

/** Draw a map layout the caller already computed — typically off the main thread
 *  (the app lays maps out in a worker, #645) — into `container`, exactly as
 *  `renderMap` would draw it. PREVIEW only: an export goes through `renderMap`
 *  with its export dimensions. `layout` must come from `layoutMap` over this same
 *  `resolved` with the preview legend mode; it may have crossed `postMessage`. */
export function renderMapLayout(
  container: HTMLDivElement,
  layout: MapLayout,
  resolved: ResolvedMap,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem?: (lineNumber: number) => void
): void {
  clearMapContainer(container);
  if (layout.width <= 0 || layout.height <= 0) return;
  drawMap(container, layout, resolved, palette, isDark, onClickItem, undefined);
}

function drawMap(
  container: HTMLDivElement,
  layout: MapLayout,
  resolved: ResolvedMap,
  palette: PaletteColors,
  isDark: boolean,
  onClickItem: ((lineNumber: number) => void) | undefined,
  exportDims: D3ExportDimensions | undefined
): void {
  const { width, height } = layout;
  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .style('font-family', FONT_FAMILY)
    // Match the SVG element background to the water rect so any letterboxing
    // (when the host container's aspect differs from the viewBox) shows water,
    // not the gray palette bg that finalizeSvgExport would otherwise apply —
    // i.e. no stray band above/below the map.
    .style('background', layout.background);

  svg
    .append('rect')
    .attr('width', width)
    .attr('height', height)
    .attr('fill', layout.background)
    .attr(CANVAS_BG_ATTR, '');

  // Arrowhead markers for directed legs. Sized in user-space (NOT the SVG
  // default of stroke-width units) so a heavy weighted line doesn't blow the
  // arrowhead up to a giant wedge. The size grows gently with the line width —
  // enough to stay distinct from the stroke — but is firmly capped.
  const defs = svg.append('defs');
  // Namespace every def id minted below so multiple maps on one page don't share
  // `url(#…)` targets (see mapInstanceCounter).
  const uid = mapInstanceCounter++;
  const nid = (base: string): string => `${base}__m${uid}`;
  // Dampened: ~8px at the thinnest leg, easing toward a 15px cap as legs widen.
  const arrowSize = (w: number): number => Math.min(15, 7 + w * 0.95);

  // Neutral bg (not the water-tinted backdrop) so label halos read over both
  // land and ocean.
  const haloColor = palette.bg;

  // Title / subtitle are rendered LAST (see end of function) so they
  // sit in the foreground above the basemap, POIs, and labels.

  // ── Regions ──
  const gRegions = svg.append('g').attr('class', 'dgmo-map-regions');
  const drawRegion = (
    g: Sel,
    r: MapLayoutRegion,
    strokeWidth: number
  ): d3Selection.Selection<SVGPathElement, unknown, null, undefined> => {
    const p = g
      .append('path')
      .attr('d', r.d)
      .attr('fill', r.fill)
      .attr('stroke', r.stroke)
      .attr('stroke-width', strokeWidth);
    // Display name on EVERY region (authored + base/context) so the app can
    // surface it on hover — decorative metadata, no visible text drawn here.
    if (r.label) p.attr('data-region-name', r.label);
    // ISO id on EVERY political region (authored + base/context + inset states),
    // so the Inspect tool can resolve a reverse-geocoded `{iso}` to its drawn path
    // and outline it. Distinct from `data-region` (data-layer-only, legend hover):
    // this lands on base/context land too. Lakes carry no iso (not a place).
    if (r.id && r.id !== 'lake') p.attr('data-iso', r.id);
    // Area-weighted centroid (px) the app anchors the hover label to — robust to
    // antimeridian crossers where a bounding-box centre lands in open ocean.
    if (r.labelX !== undefined && r.labelY !== undefined) {
      p.attr('data-label-x', r.labelX).attr('data-label-y', r.labelY);
    }
    // Data layer? Tag it so the app can highlight on legend hover / gradient
    // scrub. `data-value` for ramp-proximity, `data-tag-<group>` per tag value
    // (both lowercased to match the lowercased legend-entry attributes).
    if (r.layer !== 'base') {
      p.classed('dgmo-map-region', true).attr('data-region', r.id);
      if (r.value !== undefined) p.attr('data-value', r.value);
      if (r.tags) {
        for (const [group, value] of Object.entries(r.tags)) {
          p.attr(`data-tag-${tagAttrKey(group)}`, value.toLowerCase());
        }
      }
    }
    if (r.lineNumber >= 0) {
      p.attr('data-line-number', r.lineNumber);
      if (onClickItem) {
        p.style('cursor', 'pointer').on('click', () =>
          onClickItem(r.lineNumber)
        );
      }
    }
    return p;
  };
  const regionPaths = layout.regions.map((r) => drawRegion(gRegions, r, 0.5));

  // ── Relief (mountain-range hachure over ALL land, under rivers/POIs/labels) ──
  // Rule horizontal lines across the whole canvas, clipped to the INTERSECTION
  // of (a) the union of range polygons and (b) the land — nested clipPaths, so
  // the hachure never bleeds onto water (coarse range polygons overrun the
  // coast, and horizontal lines on the sea read as the water convention). The
  // land clip is every drawn region except lakes — INCLUDING value-/tag-coloured
  // regions, so the relief texture sits ATOP the choropleth/tag fills (a range
  // crossing a valued state still reads as mountains there). It stays below
  // rivers, POIs, and labels. Explicit <line>s in a <clipPath> (not a tiled
  // <pattern>) dodge WKWebView/resvg pattern quirks. A non-scaling stroke keeps
  // the width constant in device px at any zoom/DPR (uniform, no moire); kept
  // sub-pixel + low-contrast so the texture stays faint. Decorative — no data attrs.
  if (layout.relief.length && layout.reliefHatch) {
    const h = layout.reliefHatch;
    const rangeClipId = nid('dgmo-relief-clip');
    const landClipId = nid('dgmo-relief-land');
    const rangeClip = defs.append('clipPath').attr('id', rangeClipId);
    for (const s of layout.relief) rangeClip.append('path').attr('d', s.d);
    // Each land entry is a `<use>` of the region path already drawn above, not
    // a second copy of its `d`: on a world map those copies were ~220KB (#1013).
    // Per region, never one compound path — a union of separately clipped
    // shapes and one nonzero compound differ at shared borders by a few pixels.
    const landClip = defs.append('clipPath').attr('id', landClipId);
    layout.regions.forEach((r, i) => {
      if (r.id === 'lake') return;
      const id = nid(`dgmo-map-region-${i}`);
      regionPaths[i]!.attr('id', id);
      landClip.append('use').attr('href', `#${id}`);
    });
    const gRelief = svg
      .append('g')
      .attr('clip-path', `url(#${landClipId})`) // outer: land only
      // Decorative texture — never a pointer target, so region hover (the app's
      // name-on-hover) always reaches the region path beneath. WebKit hit-tests
      // masked/clipped overlays unlike Chromium, so this must be explicit.
      .style('pointer-events', 'none')
      .append('g')
      .attr('class', 'dgmo-map-relief')
      .attr('clip-path', `url(#${rangeClipId})`) // inner: ∩ ranges
      .attr('stroke', h.color)
      .attr('stroke-width', h.width)
      // Non-scaling stroke = constant device width at any zoom/DPR (uniform,
      // no moire). NOT crispEdges — that snaps to a solid ~1px in WebKit and
      // reads far too heavy; plain AA keeps the sub-pixel lines whisper-thin.
      .attr('vector-effect', 'non-scaling-stroke');
    // ONE path of full-width horizontal runs, not a `<line>` per run: a world
    // map has ~340 of them, and creating and attributing each one was a
    // quarter of the redraw's DOM work (#1943). Same geometry, same stroke.
    let hatch = '';
    for (let y = h.spacing; y < height; y += h.spacing) {
      hatch += `M0 ${y}H${width}`;
    }
    if (hatch) gRelief.append('path').attr('d', hatch).attr('fill', 'none');
  }

  // ── Coastline water-lines (faint nautical-chart lines on the WATER side) ──
  // Coast-parallel rings fading seaward, traced once in layout as offset
  // iso-lines of the distance from the coast (`coast-rings.ts`), so they lie on
  // water by construction and stop short of the AK/HI boxes. Decorative — no
  // data attrs, plain strokes. Below rivers/POIs/legs/labels, above region and
  // relief fills. §24B.2, #1770.
  if (layout.coastlineStyle) {
    const gWater = svg
      .append('g')
      .attr('class', 'dgmo-map-water-lines')
      .attr('fill', 'none')
      // Decorative nautical lines — never a pointer target.
      .style('pointer-events', 'none');
    appendWaterLines(gWater, layout.coastlineStyle, (l) => l.path);
  }

  // ── Rivers (thin water centerlines over the land, under POIs/edges) ──
  if (layout.rivers.length) {
    const gRivers = svg
      .append('g')
      .attr('class', 'dgmo-map-rivers')
      .attr('fill', 'none')
      .style('pointer-events', 'none'); // decorative — pass hover to regions below
    for (const r of layout.rivers) {
      gRivers
        .append('path')
        .attr('d', r.d)
        .attr('stroke', r.color)
        .attr('stroke-width', r.width)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round');
    }
  }

  // ── City dots — a faint gazetteer scatter for geographic orientation, over
  // the basemap but under connectors/POIs/labels. Decorative (no pointer events,
  // no data attributes); muted ink at low opacity so it reads as texture, not
  // data. Suppressed entirely by the `no-cities` directive (empty array). ──
  if (layout.cityDots.length) {
    const gCities = svg
      .append('g')
      .attr('class', 'dgmo-map-cities')
      .attr('fill', palette.textMuted)
      .attr('fill-opacity', 0.28)
      .style('pointer-events', 'none');
    for (const c of layout.cityDots) {
      gCities.append('circle').attr('cx', c.cx).attr('cy', c.cy).attr('r', c.r);
    }
  }

  // ── Label clarity patch — repaint the clean region FILL under each POI label
  // so the basemap line work beneath it (region borders, relief hachure, coast +
  // river lines) dissolves where it would clutter the text. Crucially this is NOT
  // a halo: the patch IS the same fill that already surrounds the label, so over
  // plain land it is invisible and ONLY the crossing lines disappear — no white
  // pad over flat colour. A blurred-blob mask feathers each patch into the map
  // (soft edges, no hard rectangle). Sits above all basemap line work, below the
  // dots / legs / labels. POI labels only; context/water labels keep their lines
  // (they read as cartographic texture, not clutter).
  //
  // Collapsed cluster members are HIDDEN at rest, so their labels aren't on screen
  // — patching under them would fade the basemap beneath an invisible label. So
  // each cluster's member patches go in a per-cluster group tagged
  // `data-cluster-deco`, which the app's spiderfy controller toggles in lockstep
  // with the legs / member dots: the fade only appears once the fan is expanded.
  // Non-clustered POI labels (and ALL labels in export / `no-cluster-pois`, where
  // the fan is permanently open) keep the always-on patch so the static image
  // matches what's on screen.
  // A note's card points at its marker, so a stack holding a noted POI stays
  // fanned out: collapsing it would leave the card pointing at nothing (#2215).
  const notedStack = layout.notes.some(
    (n) =>
      n.kind === 'poi' &&
      layout.pois.some((p) => p.id === n.id && p.clusterId !== undefined)
  );
  const clusterUi =
    !exportDims && !resolved.directives.noClusterPois && !notedStack;
  const poiLabels = layout.labels.filter(
    (l) => l.poiId !== undefined && !l.hidden
  );
  if (poiLabels.length) {
    const patchBlurId = nid('dgmo-map-label-patch-blur');
    // Soft falloff so the patch dissolves into the surrounding basemap instead of
    // ending on a hard edge. Tuned at the 11px label font. One shared filter for
    // every patch group.
    defs
      .append('filter')
      .attr('id', patchBlurId)
      .attr('x', '-50%')
      .attr('y', '-50%')
      .attr('width', '200%')
      .attr('height', '200%')
      .append('feGaussianBlur')
      .attr('in', 'SourceGraphic')
      .attr('stdDeviation', 2.5);
    const PAD = 8; // ≳ blur reach so culled regions can't lose a fringe

    // Build one patch (mask of blurred blobs + the region fills they cross) for a
    // set of labels. `decoCluster` tags the group so the app toggles it with the
    // rest of the cluster's spiderfy decoration.
    const buildPatch = (
      labels: typeof poiLabels,
      maskId: string,
      decoCluster?: string
    ): void => {
      if (!labels.length) return;
      const patchMask = defs
        .append('mask')
        .attr('id', maskId)
        // userSpaceOnUse: the patch group's bbox is the whole basemap, but keep
        // the mask region pinned to the canvas (parity with the water masks).
        .attr('maskUnits', 'userSpaceOnUse')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', width)
        .attr('height', height);
      // White blobs = where the patch shows; the surrounding black hides it. Each
      // blob is a SOLID rounded rect sized to the text bbox so the core fully
      // hides the line work behind the glyphs; the blur only feathers the outer
      // edge. Solid core → if an engine drops the in-mask blur (some WebKit
      // builds), it degrades to a clean stadium patch, never a halo.
      const blobs = patchMask
        .append('g')
        .attr('filter', `url(#${patchBlurId})`);
      // Padded rects (incl. the blur reach) drive both the mask AND the region
      // cull below, so the two never disagree.
      const blobRects: Array<{
        x0: number;
        y0: number;
        x1: number;
        y1: number;
      }> = [];
      for (const l of labels) {
        const multi = l.lines && l.lines.length > 1;
        const tw = multi
          ? Math.max(...l.lines.map((s) => measureText(s, LABEL_FONT)))
          : measureText(l.text, LABEL_FONT);
        const th = multi ? l.lines.length * (LABEL_FONT + 2) : LABEL_FONT;
        // Anchor → blob centre x; cy nudged up from the text baseline to the
        // glyph visual centre.
        const cx =
          l.anchor === 'start'
            ? l.x + tw / 2
            : l.anchor === 'end'
              ? l.x - tw / 2
              : l.x;
        const cy = l.y - LABEL_FONT * 0.3;
        const w = tw + 8;
        const h = th + 6;
        blobs
          .append('rect')
          .attr('x', cx - w / 2)
          .attr('y', cy - h / 2)
          .attr('width', w)
          .attr('height', h)
          .attr('rx', h / 2)
          .attr('fill', 'white');
        blobRects.push({
          x0: cx - w / 2 - PAD,
          y0: cy - h / 2 - PAD,
          x1: cx + w / 2 + PAD,
          y1: cy + h / 2 + PAD,
        });
      }
      const gPatch = svg
        .append('g')
        .attr('class', 'dgmo-map-label-patch')
        .attr('mask', `url(#${maskId})`)
        // Decorative cover — never a pointer target so region hover / name-on-
        // hover reaches the real region paths beneath (WebKit hit-tests masked
        // content).
        .style('pointer-events', 'none');
      // Per-cluster patch: tag as cluster decoration so the spiderfy controller
      // shows/hides it in step with the fan. (The app collapses all `[data-
      // cluster-deco]` to opacity 0 at rest, pre-paint, so there's no flash.)
      if (decoCluster !== undefined)
        gPatch.attr('data-cluster-deco', decoCluster);
      // Redraw fills only (no stroke), in document order, but ONLY for regions
      // whose bbox overlaps a label blob — the mask already hides everything
      // else, so emitting the rest is pure SVG weight (matters on dense world
      // maps). The kept regions reproduce the exact composite colour under each
      // label, so the patch is seamless and the only visible change is the
      // vanished line work.
      for (const r of layout.regions) {
        // bbox is precomputed once in layoutMap (roadmap #2); fall back to
        // parsing only for layouts predating that field.
        let minX: number, minY: number, maxX: number, maxY: number;
        if (r.bbox) {
          [minX, minY, maxX, maxY] = r.bbox;
        } else {
          minX = Infinity;
          minY = Infinity;
          maxX = -Infinity;
          maxY = -Infinity;
          for (const ring of parsePathRings(r.d))
            for (const [px, py] of ring) {
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (py < minY) minY = py;
              if (py > maxY) maxY = py;
            }
        }
        const hit = blobRects.some(
          (b) => minX <= b.x1 && maxX >= b.x0 && minY <= b.y1 && maxY >= b.y0
        );
        if (hit) gPatch.append('path').attr('d', r.d).attr('fill', r.fill);
      }
    };

    if (clusterUi) {
      // Always-on patch for labels that are visible at rest (non-cluster members).
      buildPatch(
        poiLabels.filter((l) => l.clusterMember === undefined),
        nid('dgmo-map-label-patch')
      );
      // Per-cluster patches, hidden until the fan expands.
      const byCluster = new Map<string, typeof poiLabels>();
      for (const l of poiLabels) {
        if (l.clusterMember === undefined) continue;
        const arr = byCluster.get(l.clusterMember);
        if (arr) arr.push(l);
        else byCluster.set(l.clusterMember, [l]);
      }
      // Safe mask id from the iteration index — cluster ids can be coord-based
      // (`@lat,lon`) and aren't `url(#…)`-safe; the raw id rides on the
      // data-cluster-deco attribute instead.
      let ci = 0;
      for (const [cid, labs] of byCluster)
        buildPatch(labs, nid(`dgmo-map-label-patch-c${ci++}`), cid);
    } else {
      // Export / `no-cluster-pois`: fan is permanently open → one always-on patch
      // over every POI label.
      buildPatch(poiLabels, nid('dgmo-map-label-patch'));
    }
  }

  // ── AK / HI insets (albers-usa) — drawn in the FOREGROUND so the opaque ocean
  // box hides the main-map neighbour land (Mexico's Baja) behind it; the state
  // then draws on top, framed by the box border. ──
  if (layout.insets.length) {
    const insetG = svg.append('g').attr('class', 'dgmo-map-insets');
    layout.insets.forEach((box, bi) => {
      // Angled-top quad frame — rides under the conus coast so it never covers
      // neighbouring states. Closed path from the four corners.
      const d =
        box.points.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('') +
        'Z';
      insetG
        .append('path')
        .attr('d', d)
        .attr('fill', layout.background)
        .attr('stroke', mix(palette.text, palette.bg, 55))
        .attr('stroke-width', 1)
        .attr('stroke-linejoin', 'round');
      // Neighbour land (Canada beside Alaska) clipped to this box, behind the
      // state — so a land border reads as land rather than sprouting coast rings.
      if (box.contextLand) {
        const clipId = nid(`dgmo-map-inset-clip-${bi}`);
        defs.append('clipPath').attr('id', clipId).append('path').attr('d', d);
        insetG
          .append('path')
          .attr('d', box.contextLand.d)
          .attr('fill', box.contextLand.fill)
          .attr('clip-path', `url(#${clipId})`);
      }
    });
    for (const r of layout.insetRegions) drawRegion(insetG, r, 0.5);

    // Inset coastline water-lines (AK/HI box interiors), traced per box in
    // layout and already eroded inside each frame — see the main pass.
    if (layout.coastlineStyle) {
      const gInsetWater = insetG
        .append('g')
        .attr('class', 'dgmo-map-inset-water-lines')
        .attr('fill', 'none')
        .style('pointer-events', 'none'); // decorative — pass hover to inset regions
      appendWaterLines(gInsetWater, layout.coastlineStyle, (l) => l.insetPath);
    }

    // Re-stroke each inset frame ON TOP (stroke-only, no fill) as the final
    // inset layer — the early border path sits under the contextLand fill,
    // region fills, and water-lines, so its inner half gets covered near the
    // top/right edges and the frame reads as thin/fuzzy. This overlay keeps a
    // crisp full-width border on every side.
    for (const box of layout.insets) {
      const d =
        box.points.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('') +
        'Z';
      insetG
        .append('path')
        .attr('d', d)
        .attr('fill', 'none')
        .attr('stroke', mix(palette.text, palette.bg, 55))
        .attr('stroke-width', 1)
        .attr('stroke-linejoin', 'round')
        .style('pointer-events', 'none');
    }
  }

  // Code↔diagram sync: tag a synced element with its 1-based source line and,
  // in preview, make it jump the editor cursor on click. Source-derived elements
  // (regions, POIs, legs, labels) all carry `lineNumber`; generated context
  // labels use 0 as a "no source line" sentinel, so guard on `>= 1`.
  const wireSync = <E extends Element>(
    sel: d3Selection.Selection<E, unknown, null, undefined>,
    lineNumber: number
  ): void => {
    if (lineNumber < 1) return;
    sel.attr('data-line-number', lineNumber);
    if (onClickItem)
      sel.style('cursor', 'pointer').on('click', () => onClickItem(lineNumber));
  };

  // ── Legs (edges + route legs) ──
  const gLegs = svg
    .append('g')
    .attr('class', 'dgmo-map-legs')
    .attr('fill', 'none');
  // Parse a single-segment leg path (`M…L…` or `M…Q…`) into its end point and the
  // unit tangent arriving there. Returns null for anything unexpected (then the
  // leg renders without the trimmed-arrow treatment).
  const legEnd = (
    d: string
  ): { ex: number; ey: number; tx: number; ty: number } | null => {
    const m =
      /^M(-?[\d.]+),(-?[\d.]+)(?:L(-?[\d.]+),(-?[\d.]+)|Q(-?[\d.]+),(-?[\d.]+) (-?[\d.]+),(-?[\d.]+))$/.exec(
        d
      );
    if (!m) return null;
    const x0 = +m[1]!;
    const y0 = +m[2]!;
    let ex: number;
    let ey: number;
    let fromX: number;
    let fromY: number;
    if (m[3] !== undefined) {
      ex = +m[3];
      ey = +m[4]!;
      fromX = x0;
      fromY = y0;
    } else {
      ex = +m[7]!;
      ey = +m[8]!;
      fromX = +m[5]!; // quadratic control → tangent at the end
      fromY = +m[6]!;
    }
    const dx = ex - fromX;
    const dy = ey - fromY;
    const len = Math.hypot(dx, dy);
    if (!(len > 0)) return null;
    return { ex, ey, tx: dx / len, ty: dy / len };
  };
  layout.legs.forEach((leg) => {
    // A directed leg's stroke is TRIMMED back to the arrowhead base so a heavy
    // weighted line doesn't run through (and bulge past) the narrowing arrowhead.
    // The arrowhead itself is drawn as a filled triangle at the true endpoint,
    // sized to always be a touch wider than the stroke so the stroke end is fully
    // covered. Undirected (or unparseable) legs keep the full path.
    const end = leg.arrow ? legEnd(leg.d) : null;
    let drawD = leg.d;
    let arrowTri: string | null = null;
    if (end) {
      const aLen = arrowSize(leg.width); // arrow depth along the line
      const aHalf = Math.max(aLen * 0.5, leg.width * 0.6 + 1); // half base ≥ stroke
      const bx = end.ex - end.tx * aLen; // base centre
      const by = end.ey - end.ty * aLen;
      const px = -end.ty; // perpendicular
      const py = end.tx;
      arrowTri = `M${bx + px * aHalf},${by + py * aHalf}L${end.ex},${end.ey}L${bx - px * aHalf},${by - py * aHalf}z`;
      // Re-point the stroke's end at the arrow base (small along-tangent shift; for
      // an arc leg the negligible end-curvature change is hidden by the arrowhead).
      drawD = leg.d.replace(
        /(-?[\d.]+),(-?[\d.]+)$/,
        `${bx.toFixed(2)},${by.toFixed(2)}`
      );
    }
    const p = gLegs
      .append('path')
      .attr('d', drawD)
      .attr('stroke', leg.color)
      .attr('stroke-width', leg.width)
      .attr('stroke-linecap', 'round')
      // Endpoint POI ids so a focused leg can co-highlight its two POIs (§17 sync).
      .attr('data-from-id', leg.fromId)
      .attr('data-to-id', leg.toId);
    // Tag the line per tag value (lowercased, matching the legend-entry attrs) so
    // a legend hover spotlights only the matching lines (§24B.6) — mirrors POIs.
    if (leg.tags) {
      for (const [group, value] of Object.entries(leg.tags)) {
        p.attr(`data-tag-${tagAttrKey(group)}`, value.toLowerCase());
      }
    }
    // A 0-width invisible leg path is hard to hit; pointer-events on the visible
    // stroke is enough for the line widths legs use.
    wireSync(p, leg.lineNumber);
    // Surface the leg's weight on hover. A native <title> gives a tooltip on the
    // visible stroke in every surface (app, exported SVG, Obsidian, web) with no
    // viewer code; `data-value` is also emitted so an app overlay can style it
    // later. The label (when any) prefixes the number for context ("fiber: 28").
    if (leg.value !== undefined) {
      p.attr('data-value', leg.value);
      p.append('title').text(
        leg.label !== undefined
          ? `${leg.labelFull ?? leg.label}: ${leg.value}`
          : `${leg.value}`
      );
    }
    if (arrowTri) {
      // Filled arrowhead at the true endpoint — a flat triangle whose base sits
      // where the trimmed stroke ends, so the line meets it cleanly with no
      // show-through. Round join keeps the tip from looking spiky on thin legs.
      const a = gLegs
        .append('path')
        .attr('d', arrowTri)
        .attr('fill', leg.color)
        .attr('stroke', leg.color)
        .attr('stroke-width', 1)
        .attr('stroke-linejoin', 'round')
        .attr('data-from-id', leg.fromId)
        .attr('data-to-id', leg.toId);
      // Mirror the leg's tag attrs onto the arrowhead so a legend hover dims/keeps
      // the arrow in lockstep with its line (§24B.6) — else the arrow stays dimmed
      // while its matching line stays bright.
      if (leg.tags) {
        for (const [group, value] of Object.entries(leg.tags)) {
          a.attr(`data-tag-${tagAttrKey(group)}`, value.toLowerCase());
        }
      }
    }
    if (leg.label !== undefined && leg.labelX !== undefined) {
      // Text shade is contrast-picked in layout against the fill under the label
      // (dark scored country ⇒ light text, pale land ⇒ dark), with the ghost halo
      // only when that contrast is marginal. Fall back to the muted default for
      // legs that predate the computed style.
      const lt = emitText(
        gLegs,
        leg.labelX,
        leg.labelY ?? 0,
        leg.label,
        'middle',
        leg.labelColor ?? palette.textMuted,
        leg.labelHaloColor ?? haloColor,
        leg.labelHalo ?? true,
        LABEL_FONT - 1
      );
      if (leg.labelFull !== undefined) lt.attr(FULL_TEXT_ATTR, leg.labelFull);
      wireSync(lt, leg.lineNumber);
    }
  });

  // ── Coincident-stack spider legs + hub (under the dots) ──
  // Legs + hub are DECORATIVE (`data-cluster-deco`, pointer-events none) — the app
  // toggles only their opacity. Drawn VISIBLE so export + the no-JS default show
  // the expanded fan. An invisible hit-area circle (interactive only) owns all
  // pointer interaction so hover/click drives the spiderfy controller robustly.
  // `no-cluster-pois` (or any export) keeps the fan permanently expanded: draw
  // the legs/hub/members visible but emit NO hit-area + NO badge, so there is
  // nothing for the app's spiderfy controller to collapse — the map reads the
  // same on screen as on paper.
  const gSpider = svg.append('g').attr('class', 'dgmo-map-spider');
  for (const cl of layout.clusters) {
    // Pointer hit-area — bottom of the stack so member dots still take their own
    // clicks (line-jump); clicks on the empty centre fall through to here.
    if (clusterUi) {
      gSpider
        .append('circle')
        .attr('cx', cl.cx)
        .attr('cy', cl.cy)
        .attr('r', cl.hitR)
        .attr('fill', 'transparent')
        .attr('data-cluster-hit', cl.id)
        .style('cursor', 'pointer');
    }
    for (const leg of cl.legs) {
      gSpider
        .append('line')
        .attr('x1', cl.cx)
        .attr('y1', cl.cy)
        .attr('x2', leg.x2)
        .attr('y2', leg.y2)
        .attr('stroke', leg.color)
        .attr('stroke-width', 1)
        .attr('data-cluster-deco', cl.id)
        .style('pointer-events', 'none');
    }
    // Faint neutral hub anchoring the legs (RQ3).
    gSpider
      .append('circle')
      .attr('cx', cl.cx)
      .attr('cy', cl.cy)
      .attr('r', 2)
      .attr('fill', mix(palette.textMuted, palette.bg, 40))
      .attr('data-cluster-deco', cl.id)
      .style('pointer-events', 'none');
  }

  // ── POIs ──
  const gPois = svg.append('g').attr('class', 'dgmo-map-pois');
  for (const poi of layout.pois) {
    if (poi.isOrigin) {
      gPois
        .append('circle')
        .attr('cx', poi.cx)
        .attr('cy', poi.cy)
        .attr('r', poi.r + 3)
        .attr('fill', 'none')
        .attr('stroke', poi.stroke)
        .attr('stroke-width', 1.5);
    }
    const c = gPois
      .append('circle')
      .attr('cx', poi.cx)
      .attr('cy', poi.cy)
      .attr('r', poi.r)
      .attr('fill', poi.fill)
      .attr('fill-opacity', poi.fillOpacity)
      .attr('stroke', poi.stroke)
      .attr('stroke-width', 1)
      .attr('data-line-number', poi.lineNumber)
      .attr('data-poi', poi.id);
    // Coincident-stack member: tag so the app hides it when collapsing the stack.
    if (poi.clusterId !== undefined)
      c.attr('data-cluster-member', poi.clusterId);
    // Tag the marker per tag value (lowercased, matching the lowercased
    // legend-entry attributes) so the app can spotlight it on legend hover.
    if (poi.tags) {
      for (const [group, value] of Object.entries(poi.tags)) {
        c.attr(`data-tag-${tagAttrKey(group)}`, value.toLowerCase());
      }
    }
    if (onClickItem) {
      c.style('cursor', 'pointer').on('click', () =>
        onClickItem(poi.lineNumber)
      );
    }
    if (poi.routeNumber !== undefined) {
      emitText(
        gPois,
        poi.cx,
        poi.cy + 3,
        String(poi.routeNumber),
        'middle',
        palette.bg,
        poi.fill,
        false,
        LABEL_FONT - 2
      );
    }
  }

  // ── Labels (leaders + halo text) ──
  const gLabels = svg.append('g').attr('class', 'dgmo-map-labels');
  for (const lab of layout.labels) {
    // Hover-only labels: OMIT entirely from static export (export = the
    // hover-less default view); in preview emit invisible + flagged so the app
    // can reveal them on hover. They carry no leader, so the leader block below
    // is skipped naturally.
    if (lab.hidden) {
      if (exportDims) continue;
      emitText(
        gLabels,
        lab.x,
        lab.y,
        lab.text,
        lab.anchor,
        lab.color,
        lab.haloColor,
        lab.halo,
        lab.fontSize ?? LABEL_FONT,
        lab.italic,
        lab.letterSpacing
      )
        .attr('data-poi', lab.poiId ?? null)
        .attr('data-poi-hidden', '')
        .style('opacity', 0)
        .style('pointer-events', 'none');
      continue;
    }
    if (lab.leader) {
      const line = gLabels
        .append('line')
        .attr('x1', lab.leader.x1)
        .attr('y1', lab.leader.y1)
        .attr('x2', lab.leader.x2)
        .attr('y2', lab.leader.y2)
        // Tie the leader to its dot by colour; neutral grey when it has none.
        .attr(
          'stroke',
          lab.leaderColor ?? mix(palette.textMuted, palette.bg, 60)
        )
        .attr('stroke-width', lab.leaderColor ? 1 : 0.75);
      if (lab.poiId !== undefined) line.attr('data-poi', lab.poiId);
      // Spiderfy member leader: toggle it with the badge (same as its text).
      if (lab.clusterMember !== undefined)
        line.attr('data-cluster-member', lab.clusterMember);
      wireSync(line, lab.lineNumber);
    }
    // Region callout anchor dot: a small disc at the (too-small) region's true
    // centroid, in the region's fill, so the leader visibly originates on the map.
    if (lab.calloutDot) {
      gLabels
        .append('circle')
        .attr('cx', lab.calloutDot.x)
        .attr('cy', lab.calloutDot.y)
        .attr('r', 2.5)
        .attr('fill', lab.calloutDot.color)
        .attr('stroke', mix(palette.text, palette.bg, 55))
        .attr('stroke-width', 0.75);
    }
    const t = emitText(
      gLabels,
      lab.x,
      lab.y,
      lab.text,
      lab.anchor,
      lab.color,
      lab.haloColor,
      lab.halo,
      lab.fontSize ?? LABEL_FONT,
      lab.italic,
      lab.letterSpacing,
      lab.lines,
      lab.valueLine
    );
    if (lab.fullText !== undefined) t.attr(FULL_TEXT_ATTR, lab.fullText);
    // POI labels are spotlightable: tag with the POI id and make the text the
    // hover target (the app dims the other dots/labels on enter).
    if (lab.poiId !== undefined) {
      t.attr('data-poi', lab.poiId).style('cursor', 'default');
    }
    // Coincident-stack member label: hidden by the app when its stack collapses.
    if (lab.clusterMember !== undefined) {
      t.attr('data-cluster-member', lab.clusterMember);
    }
    // Click a region/POI label to jump to its source line (sets cursor:pointer,
    // overriding the default above for POI labels).
    wireSync(t, lab.lineNumber);
  }

  // ── Coincident-stack badges (collapsed view). Interactive ONLY — a static
  // export keeps the expanded fan (every label visible), so no badge there. A
  // neutral dot ringed with the bare member count, emitted hidden; the app shows
  // it at rest and hides it (revealing the spider) on click. ──
  if (clusterUi && layout.clusters.length) {
    const gBadge = svg.append('g').attr('class', 'dgmo-map-cluster-badges');
    for (const cl of layout.clusters) {
      // Decorative: the hit-area (drawn under the dots) owns hover + click; the
      // badge just shows the count, so it never intercepts pointer events.
      const g = gBadge
        .append('g')
        .attr('data-cluster', cl.id)
        .style('opacity', 0)
        .style('pointer-events', 'none');
      const R = 9;
      // Inner neutral disc + outer ring → reads as "more than one here" (RQ2).
      g.append('circle')
        .attr('cx', cl.cx)
        .attr('cy', cl.cy)
        .attr('r', R)
        .attr('fill', mix(palette.textMuted, palette.bg, 35))
        .attr('stroke', palette.textMuted)
        .attr('stroke-width', 1);
      g.append('circle')
        .attr('cx', cl.cx)
        .attr('cy', cl.cy)
        .attr('r', R + 2.5)
        .attr('fill', 'none')
        .attr('stroke', palette.textMuted)
        .attr('stroke-width', 1);
      // Directional colour beads: one small dot threaded on the outer ring per
      // member, placed at the ANGLE of that member's spider leg (centroid → its
      // expanded position) and filled with the member's own marker colour. So the
      // collapsed badge previews WHAT is stacked here and roughly WHERE each item
      // will fan out, before the spider opens. A bg-coloured halo keeps adjacent
      // beads + the ring line legible.
      const beadR = R + 2.5;
      for (const leg of cl.legs) {
        const a = Math.atan2(leg.y2 - cl.cy, leg.x2 - cl.cx);
        g.append('circle')
          .attr('class', 'dgmo-map-cluster-bead')
          .attr('cx', cl.cx + beadR * Math.cos(a))
          .attr('cy', cl.cy + beadR * Math.sin(a))
          .attr('r', 1.8)
          .attr('fill', leg.color)
          .attr('stroke', palette.bg)
          .attr('stroke-width', 0.5);
      }
      // Bare count (RQ1).
      emitText(
        g,
        cl.cx,
        cl.cy + 3,
        String(cl.count),
        'middle',
        palette.text,
        palette.bg,
        false,
        LABEL_FONT
      );
    }
  }

  // ── Notes (#2215) — cards with leaders, over markers and labels. ──
  if (layout.notes.some((n) => n.card))
    drawNoteCards(svg, layout.notes, palette);

  // ── Clock cards (BL-122) — live local-time cards above POIs flagged `clock`
  // (each carries a resolved `tz`). Layered above markers/labels; the baked
  // snapshot ticks live via the shared clock ticker on interactive surfaces. ──
  if (resolved.pois.some((p) => p.tz !== undefined)) {
    const gCards = svg.append('g').attr('class', 'dgmo-map-clock-cards');
    renderClockCards(
      gCards,
      layout.pois,
      resolved,
      palette,
      isDark,
      Date.now(),
      width,
      height,
      layout.topReserved
    );
  }

  // Height a wrapped title takes below its one-line band (#2453).
  const titleExtra =
    Math.max(0, (layout.titleLines?.length ?? 1) - 1) * TITLE_LINE_HEIGHT;
  const bannerExtra =
    titleExtra +
    Math.max(0, (layout.subtitleLines?.length ?? 1) - 1) * SUBTITLE_LINE_HEIGHT;

  // ── Legend (categorical via renderLegendD3 + ramp/size/weight blocks; AR1) ──
  if (layout.legend) {
    const legendY = mapLegendTop(
      Boolean(layout.title),
      Boolean(layout.subtitle),
      bannerExtra
    );
    const legendG = svg
      .append('g')
      .attr('class', 'dgmo-map-legend')
      .attr('transform', `translate(0, ${legendY})`);
    // The value ramp is a selectable colouring group alongside the tag groups
    // (the user flips between them); its capsule renders the gradient inline.
    // Built from the shared helper so the drawn legend matches the band the
    // layout reserved for it (see legend-band.ts).
    const groups = mapLegendGroups(layout.legend);
    if (groups.length > 0) {
      const config: LegendConfig = mapLegendConfig(
        groups,
        exportDims ? 'export' : 'preview'
      );
      renderIntegratedLegend(legendG, {
        pin: true,
        frame: resolved.frame,
        ...config,
        palette,
        isDark,
        width,
        activeGroup: layout.legend.activeGroup,
      });
    }
  }

  // ── Title / subtitle (foreground — drawn last so they sit above the
  // basemap, POIs, and labels; layout reserves top padding so POIs clear them) ──
  // Soft bg halo so the banner stays legible over busy land/water (the muted
  // subtitle otherwise washes out on mid-toned palettes like nord).
  if (layout.title) {
    const lines = layout.titleLines?.length
      ? layout.titleLines
      : [layout.title];
    const titleEl = svg
      .append('text')
      .attr('class', 'dgmo-map-title')
      .attr('x', width / 2)
      .attr('y', TITLE_Y)
      .attr('text-anchor', 'middle')
      .attr('font-size', TITLE_FONT_SIZE)
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .attr('fill', palette.text)
      .attr('paint-order', 'stroke fill')
      .attr('stroke', palette.bg)
      .attr('stroke-width', 4)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-opacity', 0.7);
    // One line stays a bare text node (byte-identical); a wrapped title
    // stacks tspans down from the first baseline (#2453).
    if (lines.length === 1) titleEl.text(lines[0]!);
    else
      lines.forEach((line, i) => {
        titleEl
          .append('tspan')
          .attr('x', width / 2)
          .attr('dy', i === 0 ? 0 : TITLE_LINE_HEIGHT)
          .text(line);
      });
    if (isCutShort(lines, [layout.title]))
      titleEl.attr(FULL_TEXT_ATTR, layout.title);
  }
  // The chart frame's subtitle (#1827), in the frame's type and place, fitted
  // to the one line the layout reserves for it.
  if (layout.subtitle) {
    const subtitleY = layout.title
      ? TITLE_Y + titleExtra + SUBTITLE_LINE_HEIGHT + 2
      : TITLE_Y;
    const subtitleLines = layout.subtitleLines?.length
      ? layout.subtitleLines
      : [layout.subtitle];
    const subtitleLine = resolved.frame?.subtitleLineNumber;
    const subtitleEl = svg
      .append('text')
      .attr('class', 'dgmo-map-subtitle chart-subtitle')
      .attr('x', width / 2)
      .attr('y', subtitleY)
      .attr('text-anchor', 'middle')
      .attr('font-size', SUBTITLE_FONT_SIZE)
      .attr('fill', palette.text)
      .attr('paint-order', 'stroke fill')
      .attr('stroke', palette.bg)
      .attr('stroke-width', 3)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-opacity', 0.7);
    if (subtitleLines.length === 1) subtitleEl.text(subtitleLines[0]!);
    else
      subtitleLines.forEach((line, i) => {
        subtitleEl
          .append('tspan')
          .attr('x', width / 2)
          .attr('dy', i === 0 ? 0 : SUBTITLE_LINE_HEIGHT)
          .text(line);
      });
    if (subtitleLine) subtitleEl.attr('data-line-number', subtitleLine);
    if (isCutShort(subtitleLines, [layout.subtitle]))
      subtitleEl.attr(FULL_TEXT_ATTR, layout.subtitle);
  }

  // Stepped-down notes (#2215): a numbered disc at each element and the key
  // under the map. The drawing grows to hold the key; the footer goes below it.
  const pinned = layout.notes.filter((n) => n.pin);
  if (pinned.length > 0) drawPinnedNotes(svg, pinned, width, height, palette);

  // The chart frame's footer (#1827) — footnotes, `Source: …`, byline — under
  // the map. The subtitle is the banner's, above, so it is left out here.
  if (resolved.frame) {
    growChartFrame(svg.node(), footerOnly(resolved.frame), palette, {
      title: null,
    });
    // The water rect was stretched over the footer band; a footnote sits on the
    // chart's own background, as on every other chart type (#3207).
    const node = svg.node();
    const vb = node?.viewBox.baseVal;
    const grown = vb ? vb.y + vb.height : height;
    const footer = node?.querySelector('g.chart-frame');
    if (node && footer && grown > height) {
      const band = node.ownerDocument.createElementNS(
        'http://www.w3.org/2000/svg',
        'rect'
      );
      band.setAttribute('class', 'dgmo-map-footer-bg');
      band.setAttribute('x', String(vb!.x));
      band.setAttribute('y', String(height));
      band.setAttribute('width', String(vb!.width));
      band.setAttribute('height', String(grown - height));
      band.setAttribute('fill', palette.bg);
      node.insertBefore(band, footer);
    }
  }
}

type SvgSel = d3Selection.Selection<SVGSVGElement, unknown, null, undefined>;

/** Draws each placed note's card and leader (#2215): the element's name in
 *  bold, the heading in the element's colour, the markdown body below. */
function drawNoteCards(
  svg: SvgSel,
  notes: readonly MapLayoutNote[],
  palette: PaletteColors
): void {
  const g = svg.append('g').attr('class', 'dgmo-map-notes');
  for (const n of notes) {
    const c = n.card;
    if (!c) continue;
    const ng = g
      .append('g')
      .attr('class', 'dgmo-map-note')
      .attr('data-line-number', n.lineNumber)
      .attr('data-note-target', n.kind)
      .attr(n.kind === 'poi' ? 'data-poi' : 'data-note-id', n.id);
    if (n.leader) {
      ng.append('line')
        .attr('class', 'dgmo-map-note-leader')
        .attr('x1', n.leader.x1)
        .attr('y1', n.leader.y1)
        .attr('x2', n.leader.x2)
        .attr('y2', n.leader.y2)
        .attr('stroke', n.color)
        .attr('stroke-width', 1)
        .attr('stroke-opacity', 0.85);
    }
    // A region or edge has no marker of its own: a dot shows where the note
    // points.
    if (n.ar === 0)
      ng.append('circle')
        .attr('class', 'dgmo-map-note-anchor')
        .attr('cx', n.ax)
        .attr('cy', n.ay)
        .attr('r', 2.5)
        .attr('fill', n.color)
        .attr('stroke', palette.bg)
        .attr('stroke-width', 1);
    ng.append('rect')
      .attr('class', 'dgmo-map-note-card')
      .attr('x', c.x)
      .attr('y', c.y)
      .attr('width', c.w)
      .attr('height', c.h)
      .attr('rx', 4)
      .attr('fill', palette.bg)
      .attr('fill-opacity', 0.92)
      .attr('stroke', n.color)
      .attr('stroke-opacity', 0.8);
    const x = c.x + NOTE_CARD_PAD * c.scale;
    let y = c.y + NOTE_CARD_PAD * c.scale;
    const line = (
      text: string,
      font: number,
      fill: string,
      weight: number | null,
      markdown: boolean
    ): void => {
      const t = ng
        .append('text')
        .attr('x', x)
        .attr('y', y + font * 0.95)
        .attr('font-size', font)
        .attr('fill', fill);
      if (weight !== null) t.attr('font-weight', weight);
      if (markdown) renderInlineText(t, text, palette, font);
      else t.text(text);
      y += font * NOTE_LINE_RATIO;
    };
    const k = c.scale;
    for (const l of c.nameLines)
      line(l, NOTE_NAME_FONT * k, palette.text, 700, false);
    for (const l of c.headLines)
      line(l, NOTE_HEAD_FONT * k, n.color, 600, false);
    for (const l of c.bodyLines)
      line(l, NOTE_BODY_FONT * k, palette.textMuted, null, true);
  }
}

/** Side margin of the stepped-down notes' key. */
const NOTE_KEY_SIDE = 16;
/** Space under the key. */
const NOTE_KEY_BOTTOM = 10;

/** Draws stepped-down notes (#2215): a numbered disc at each element and the
 *  key under the map, growing the drawing to hold it. */
function drawPinnedNotes(
  svg: SvgSel,
  pinned: readonly MapLayoutNote[],
  width: number,
  height: number,
  palette: PaletteColors
): void {
  const items: NoteKeyItem[] = pinned.map((n) => ({
    num: n.pin!.num,
    text:
      `**${n.name}**` +
      (n.heading ? ` · ${n.heading}` : '') +
      (n.body ? `\n${n.body}` : ''),
    color: n.color,
    lineNumber: n.lineNumber,
  }));
  const plan = planNoteKey(items, width - 2 * NOTE_KEY_SIDE);
  drawNoteKey(
    svg,
    pinned.map((n, i) => ({ x: n.pin!.x, y: n.pin!.y, item: items[i]! })),
    plan,
    { x: NOTE_KEY_SIDE, y: height },
    { colors: { text: palette.text, bg: palette.bg }, palette }
  );
  const h = height + plan.h + NOTE_KEY_BOTTOM;
  // The key sits on the page colour, under the map's water.
  svg
    .insert('rect', ':first-child')
    .attr('class', 'dgmo-map-note-key-bg')
    .attr('y', height)
    .attr('width', width)
    .attr('height', h - height)
    .attr('fill', palette.bg);
  svg.attr('height', h).attr('viewBox', `0 0 ${width} ${h}`);
}

/** Export wrapper (no click handler) — matches the structured-renderer contract. */
export function renderMapForExport(
  container: HTMLDivElement,
  resolved: ResolvedMap,
  data: MapData,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions
): void {
  renderMap(container, resolved, data, palette, isDark, undefined, exportDims);
}

type Sel = d3Selection.Selection<SVGGElement, unknown, null, undefined>;

function emitText(
  g: Sel,
  x: number,
  y: number,
  text: string,
  anchor: PlacedLabel['anchor'],
  color: string,
  halo: string,
  withHalo: boolean,
  fontSize: number,
  italic?: boolean,
  letterSpacing?: number,
  lines?: readonly string[],
  valueLine?: string
): d3Selection.Selection<SVGTextElement, unknown, null, undefined> {
  const t = g
    .append('text')
    .attr('x', x)
    .attr('y', y)
    .attr('text-anchor', anchor)
    .attr('font-size', fontSize)
    .attr('fill', color);
  // Multi-line context labels (water names): stack centred tspans around `y` so
  // the block's vertical centre matches the placement rect. Single-line keeps the
  // bare `.text()` form so every other call site stays byte-identical.
  if (lines && lines.length > 1) {
    const lineHeight = fontSize + 2; // MUST match context-labels LINE_HEIGHT
    const startDy = -((lines.length - 1) / 2) * lineHeight;
    lines.forEach((ln, i) => {
      t.append('tspan')
        .attr('x', x)
        .attr('dy', i === 0 ? startDy : lineHeight)
        .text(ln);
    });
  } else if (valueLine !== undefined) {
    // A choropleth region's name over its metric value: name on top, value below
    // in a smaller, dimmer line (same fill, reduced opacity). Raise the block so
    // its centre sits on the placement `y`. The halo (set below) wraps both lines.
    const valueSize = Math.round(fontSize * 0.82);
    t.append('tspan')
      .attr('x', x)
      .attr('dy', -fontSize * 0.28)
      .text(text);
    t.append('tspan')
      .attr('x', x)
      .attr('dy', fontSize * 0.92)
      .attr('font-size', valueSize)
      .attr('fill-opacity', 0.72)
      .text(valueLine);
  } else {
    t.text(text);
  }
  // Cartographic styling for context labels; absent on every other call site so
  // existing output stays byte-identical (only emitted when explicitly set).
  if (italic) t.attr('font-style', 'italic');
  if (letterSpacing) t.attr('letter-spacing', letterSpacing);
  if (withHalo) {
    // Thin, even outline (2px / 1px-per-side at the 11px label font — 3px read
    // top-heavy as adjacent glyph tops merged their strokes). Round join + cap
    // keep the edge uniform around every glyph.
    t.attr('paint-order', 'stroke fill')
      .attr('stroke', halo)
      .attr('stroke-width', 2)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-linecap', 'round')
      .attr('stroke-opacity', 0.55);
  }
  return t;
}
