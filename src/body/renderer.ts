// ============================================================
// Body chart — Renderer (male/female × front/back, 1 or 2 views)
// ============================================================
//
// Emits a static SVG figure — or two side by side when the diagram names both
// `front` and `back`. A gray segmented muscle silhouette (or a flat skin
// silhouette + head), named parts filled in their tag color.
//
//   • Single view — each named part gets a gutter label on the outer edge with a
//     leader to its anchor.
//   • Dual view   — ONE central label column between the figures; each part's
//     label fans leaders out to the front figure (left) and/or the back figure
//     (right), so a muscle present on both views (deltoids, calves) is labeled
//     once with two leaders.
//
// The figures and labels are a single markup string set as the container's
// innerHTML; HTML5 foreign-content parsing namespaces the `<svg>` subtree in
// both jsdom (CLI/export) and the browser, and `finalizeSvgExport` serializes
// it for resvg.
//
// 🔴 That works only for element names HTML parsing leaves alone, i.e. all-
// lowercase ones. Every element in the markup below is lowercase, and it must
// stay that way. The gradients are the exception and are built with DOM calls
// instead (see the `defs` block in `renderBody`), because `<linearGradient>`
// comes back as `<lineargradient>` — not an SVG element, so the fill vanishes
// and the figures render flat with nothing in the output to explain why.
// Before adding a camelCase element here (`clipPath`, `radialGradient`,
// `textPath`, `foreignObject`, any `fe*` filter), build it with DOM calls.

import * as d3Selection from 'd3-selection';
import type { PaletteColors } from './../palettes';
import type { D3ExportDimensions } from '../utils/d3-types';
import { getSeriesColors, mix, themeBaseBg } from '../palettes/color-utils';
import type { FillMode } from '../utils/parsing';
import { resolveColor } from '../colors';
import { FONT_FAMILY } from '../fonts';
import { growChartFrame } from '../utils/chart-frame';
import {
  resolveActiveTagGroup,
  keepUsedTagValues,
  resolveTagColor,
  tagAttrKey,
} from '../utils/tag-groups';
import { renderIntegratedLegend } from '../utils/legend-integration';
import type { LegendGroupData } from '../utils/legend-types';
import { LEGEND_HEIGHT } from '../utils/legend-constants';
import { fitLabel, type FittedLabel } from '../utils/fit-label';
import { FULL_TEXT_ATTR } from '../utils/full-text';
import {
  fitWrapped,
  measureText,
  wrapTextToWidth,
} from '../utils/text-measure';
import { TITLE_SIDE_PAD } from '../utils/title-constants';
import { getFigure, getPartGeom, resolvePartKey } from './catalog';
import type { BodyFigure, BodyPart, BodyView, ParsedBody } from './types';
import { ownValue } from '../utils/own-key';

// Escapes both text and double-quoted attribute values: a tag value lands in
// `data-emph-key="…"`, so a bare `"` in it would close the attribute and let
// the rest of the value write new ones (diagrammo/diagrammo#1501).
const esc = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** The attributes every `.dgmo-body-part` mark carries. `tagAttr` is the active
 *  tag group's `data-tag-<slug>`, the attr the baked legend hover pairs each
 *  legend entry with (diagrammo/diagrammo#1215); an untagged part omits it. */
function partAttrs(line: number, emph: string, tagAttr: string | null): string {
  const tag = tagAttr && emph ? ` ${tagAttr}="${esc(emph)}"` : '';
  return ` class="dgmo-body-part" data-line-number="${line}" data-emph-key="${esc(emph)}"${tag}`;
}

const TITLE_H = 60; // title text area
// The figure coordinate space is large (~1400-unit tall bodies), so the shared
// legend — laid out at fixed ~11px — is scaled up to stay legible next to the
// figure labels (font 23).
const LEGEND_SCALE = 2.4;
// Least band reserved under the title for the shared tag legend (scaled).
// The band grows to the legend's measured height plus LEGEND_FIG_GAP when the
// legend wraps onto more rows (#2420); one row fits the least band exactly.
const LEGEND_BAND = 76;
const LEGEND_FIG_GAP = LEGEND_BAND - LEGEND_HEIGHT * LEGEND_SCALE;
const BOTTOM_PAD = 40;
// Breathing room around the whole diagram: the viewBox is padded on every side
// so the figure never crowds the canvas edge (it renders smaller + centered).
const PAGE_MARGIN = 160;
const OUTER_MARGIN = 30;
const CENTER_COL = 420; // dual-view central label column width
const LABEL_FONT = 23;
const NOTE_FONT = 17;
// Long text wraps before it is cut with … (#2421): the title to the drawing,
// part names and notes to their label column.
const TITLE_FONT = 34;
const TITLE_LINE_H = 41;
const TITLE_MAX_LINES = 2;
const NAME_LINE_H = 28;
const NOTE_LINE_H = 21;
const NAME_MAX_LINES = 2;
const NOTE_MAX_LINES = 3;
// Gap between the dual-view label column's text and its edges.
const COL_PAD = 10;

/** A part's name and first note, fitted to its label column's width. */
interface FittedPart {
  name: FittedLabel;
  note: FittedLabel | null;
  fullName: string;
  fullNote: string;
}

function fitPart(name: string, note: string, width: number): FittedPart {
  return {
    name: fitLabel(name, LABEL_FONT, width, NAME_MAX_LINES, { bold: true }),
    note: note ? fitLabel(note, NOTE_FONT, width, NOTE_MAX_LINES) : null,
    fullName: name,
    fullNote: note,
  };
}

/** How far a fitted part's last line sits below a one-line label's. */
function extraDepth(f: FittedPart): number {
  return (
    (f.name.lines.length - 1) * NAME_LINE_H +
    (f.note ? (f.note.lines.length - 1) * NOTE_LINE_H : 0)
  );
}

/**
 * One `<text>`, its lines as `<tspan>`s `lineH` apart. A one-line label is
 * written exactly as before; a cut one carries its full text (#2421).
 */
function textLines(
  lead: string,
  x: number | string,
  y: number | string,
  attrs: string,
  label: FittedLabel,
  full: string,
  lineH: number
): string {
  const fullAttr = label.truncated ? ` ${FULL_TEXT_ATTR}="${esc(full)}"` : '';
  const body =
    label.lines.length === 1
      ? esc(label.lines[0]!)
      : label.lines
          .map(
            (l, i) =>
              `<tspan x="${x}" dy="${i === 0 ? 0 : lineH}">${esc(l)}</tspan>`
          )
          .join('');
  return `<text${lead} x="${x}" y="${y}"${attrs}${fullAttr}>${body}</text>`;
}

type Box = [number, number, number, number]; // vx vy vw vh

/** One silhouette shading gradient, described rather than written as markup —
 *  see the note at the top of this file for why these cannot be a string. */
interface SkinGradient {
  id: string;
  stops: Array<{ offset: string; color: string }>;
}

interface FigureRender {
  fig: BodyFigure;
  body: string; // base + highlighted parts + outline + head (raw coords)
  anchors: Map<
    string,
    {
      x: number;
      y: number;
      centers: Array<{ x: number; y: number }>;
      color: string;
      emph: string;
      part: BodyPart;
    }
  >;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  /** The active tag group's `data-tag-<slug>`, or null when untagged. */
  tagAttr: string | null;
}

/** Absolute x of a path's start point (the initial M/m is always absolute). */
function pathStartX(d: string): number {
  const m = d.match(/[Mm]\s*(-?[\d.]+)/);
  return m ? parseFloat(m[1]!) : 0;
}

/** Distinct anchor-map key so `left biceps` and `right biceps` don't collide. */
function partKey(part: BodyPart): string {
  return (part.side ? `${part.side} ` : '') + part.name.toLowerCase();
}

/** Label text — prefixes the anatomical side when one was given. */
function partLabel(part: BodyPart): string {
  return part.side ? `${part.side} ${part.name}` : part.name;
}

/**
 * Pick the component centre for a named anatomical side. `side` is the
 * patient's own left/right; on a front view that mirrors to the opposite
 * screen side, on a back view it maps straight through.
 */
function sideCenter(
  centers: Array<{ x: number; y: number }>,
  side: 'left' | 'right',
  view: BodyView
): { x: number; y: number } {
  const wantScreenRight = view === 'front' ? side === 'left' : side === 'right';
  return centers.reduce((best, c) =>
    wantScreenRight ? (c.x > best.x ? c : best) : c.x < best.x ? c : best
  );
}

/** Render a figure's body (no labels) + collect per-part anchors in raw coords. */
function renderFigureBody(
  fig: BodyFigure,
  view: BodyView,
  parts: readonly BodyPart[],
  partColor: (p: BodyPart) => string,
  emphKey: (p: BodyPart) => string,
  tagAttr: string | null,
  form: ParsedBody['options']['form'],
  palette: PaletteColors,
  isDark: boolean,
  fillMode: FillMode | undefined,
  defs: SkinGradient[]
): FigureRender {
  const [vx, vy, vw, vh] = fig.viewBox.split(' ').map(Number) as Box;
  const muscleFill = mix(palette.bg, palette.border, 0.7);
  const seam = palette.bg;
  const outlineStroke = palette.textMuted;

  // Shared soft body gradient — both forms fill the silhouette with it so the
  // figure reads as one shaded shape, making highlighted parts + their leaders
  // stand out instead of getting lost in white space.
  const gid = `body-skin-${vx}-${vy}`;
  defs.push({
    id: gid,
    stops: [
      { offset: '0', color: mix(palette.surface, palette.bg, 0.4) },
      { offset: '1', color: mix(palette.border, palette.bg, 0.3) },
    ],
  });

  let out = '';
  if (form === 'skin') {
    out += `<path d="${fig.outline}" fill="url(#${gid})"/>`;
    for (const d of fig.headPaths) {
      out += `<path d="${d}" fill="url(#${gid})" stroke="${outlineStroke}" stroke-width="2.5"/>`;
    }
    const hairFill = mix(palette.text, palette.bg, 0.6);
    for (const d of fig.hairPaths) {
      out += `<path d="${d}" fill="${hairFill}" stroke="${outlineStroke}" stroke-width="1.5"/>`;
    }
  } else {
    // Shade the whole silhouette first, then lay the muscle striations over it
    // as subtle relief so the body is a single tinted shape (not white).
    out += `<path d="${fig.outline}" fill="url(#${gid})"/>`;
    for (const d of fig.base) {
      out += `<path d="${d}" fill="${muscleFill}" fill-opacity="0.55" stroke="${seam}" stroke-width="1"/>`;
    }
    // Muscle silhouette (fig.outline) traces the jaw but not the scalp, so the
    // crown is left un-bordered. Overlay the head + hairline outline (stroke
    // only) so the dark border follows the hairline like every other edge.
    for (const d of fig.headPaths) {
      out += `<path d="${d}" fill="url(#${gid})" stroke="${outlineStroke}" stroke-width="2.5"/>`;
    }
    for (const d of fig.hairPaths) {
      out += `<path d="${d}" fill="none" stroke="${outlineStroke}" stroke-width="2.5"/>`;
    }
  }

  const anchors = new Map<
    string,
    {
      x: number;
      y: number;
      centers: Array<{ x: number; y: number }>;
      color: string;
      emph: string;
      part: BodyPart;
    }
  >();
  const cxMid = vx + vw / 2;
  for (const part of parts) {
    const key = resolvePartKey(fig, part.name);
    if (!key) continue;
    const geom = getPartGeom(fig, key)!;
    const color = partColor(part);
    const emph = emphKey(part).toLowerCase();
    const dataLine = partAttrs(part.lineNumber, emph, tagAttr);
    // With a side modifier, fill only that side's shapes (patient's right pec →
    // the screen-left path), so a one-sided injury highlights one side alone.
    let paths = geom.paths;
    if (part.side) {
      const wantScreenRight =
        view === 'front' ? part.side === 'left' : part.side === 'right';
      const sidePaths = geom.paths.filter((d) =>
        wantScreenRight ? pathStartX(d) >= cxMid : pathStartX(d) < cxMid
      );
      if (sidePaths.length) paths = sidePaths;
    }
    if (fillMode === 'solid') {
      // §1.9 fill-solid: full-saturation region fill, coloured edge.
      for (const d of paths) {
        out += `<path${dataLine} d="${d}" fill="${color}" stroke="${color}" stroke-width="1.5"/>`;
      }
    } else if (fillMode === 'outline') {
      // §1.9 fill-outline: the region is a clean base-bg cut-out; its colour
      // rides on a heavier stroke alone (the only signal, so 2.5 not 1.5).
      const baseBg = themeBaseBg(palette, isDark);
      for (const d of paths) {
        out += `<path${dataLine} d="${d}" fill="${baseBg}" stroke="${color}" stroke-width="2.5"/>`;
      }
    } else if (form === 'skin') {
      for (const d of paths) {
        out += `<path${dataLine} d="${d}" fill="${color}" fill-opacity="0.5" stroke="${color}" stroke-width="1.5"/>`;
      }
    } else {
      // §1.9 fill-tint (default): canonical light tint — 25% colour over the
      // theme base (matches shapeFill everywhere else) with a full-strength
      // coloured edge. Clearly softer than fill-solid; leader reads across it.
      const lightFill = mix(color, themeBaseBg(palette, isDark), 25);
      for (const d of paths) {
        out += `<path${dataLine} d="${d}" fill="${lightFill}" stroke="${color}" stroke-width="1.5"/>`;
      }
    }
    const allCenters = geom.centers?.length
      ? geom.centers.map((c) => ({ x: c.x, y: c.y }))
      : [{ x: geom.anchor.x, y: geom.anchor.y }];
    // A `left`/`right` modifier locks the leader onto that side's component;
    // otherwise keep every component so the label picks the nearest one.
    const chosen =
      part.side && allCenters.length > 1
        ? sideCenter(allCenters, part.side, view)
        : null;
    anchors.set(partKey(part), {
      x: chosen?.x ?? geom.anchor.x,
      y: chosen?.y ?? geom.anchor.y,
      centers: chosen ? [chosen] : allCenters,
      color,
      emph,
      part,
    });
  }

  out += `<path d="${fig.outline}" fill="none" stroke="${outlineStroke}" stroke-width="2.5"/>`;
  return { fig, body: out, anchors, vx, vy, vw, vh, tagAttr };
}

/** Pick the muscle component centroid nearest a target x (the label side). */
function nearestCenter(
  a: { x: number; y: number; centers: Array<{ x: number; y: number }> },
  targetX: number
): { x: number; y: number } {
  let best = a.centers[0] ?? { x: a.x, y: a.y };
  let bestD = Math.abs(best.x - targetX);
  for (const c of a.centers) {
    const d = Math.abs(c.x - targetX);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** Gutter labels for the single-view case (raw coords, drawn inside the g).
 *  `bottom` is the lowest label line's baseline, in the same coords. */
function gutterLabels(
  r: FigureRender,
  palette: PaletteColors,
  colW: number
): { labels: string; bottom: number } {
  const { vx, vw, vh } = r;
  let bottom = -Infinity;
  const cx = vx + vw / 2;
  const list = [...r.anchors.values()];
  // Clearly lateral parts label on their own side; near-midline ones (face,
  // spine, navel…) would all pile onto one gutter, so spread them across both
  // to balance the columns.
  const band = vw * 0.1;
  const left = list.filter((a) => a.x < cx - band);
  const right = list.filter((a) => a.x > cx + band);
  const mid = list
    .filter((a) => a.x >= cx - band && a.x <= cx + band)
    .sort((a, b) => a.y - b.y);
  for (const a of mid) (left.length <= right.length ? left : right).push(a);
  let labels = '';
  const place = (arr: typeof list, side: 'L' | 'R'): void => {
    const gx = side === 'L' ? vx - 14 : vx + vw + 14;
    // Leader starts a short gap in from the label text so the line never
    // crowds the words; `sx` is that start x (pointing toward the figure).
    const sx = side === 'L' ? gx + 26 : gx - 26;
    const anchorX = side === 'L' ? 'end' : 'start';
    const minGap = vh * 0.05;
    // Aim each label at the muscle component nearest its gutter side, then order
    // by that target's y so leaders never cross. Each label sits AT its target y
    // (giving a flat, horizontal leader) and only slides down when the previous
    // label is too close — the single straight leader tilts only when it must.
    const rows = arr
      .map((a) => ({ a, tgt: nearestCenter(a, gx) }))
      .sort((p, q) => p.tgt.y - q.tgt.y);
    let prevY = -1e9;
    for (const { a, tgt } of rows) {
      const ly = Math.max(tgt.y, prevY + minGap);
      const note = a.part.notes.length ? a.part.notes[0]! : '';
      const fit = fitPart(partLabel(a.part), note, colW);
      prevY = ly + extraDepth(fit);
      const dl = partAttrs(a.part.lineNumber, a.emph, r.tagAttr);
      const nameY = ly + (note ? -2 : 7);
      labels +=
        `<path${dl} d="M${sx} ${ly} L${tgt.x} ${tgt.y}" stroke="${a.color}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke" fill="none" opacity="0.85"/>` +
        `<circle${dl} cx="${tgt.x}" cy="${tgt.y}" r="5.5" fill="${a.color}" stroke="${palette.bg}" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        textLines(
          dl,
          gx,
          nameY,
          ` text-anchor="${anchorX}" font-size="${LABEL_FONT}" font-weight="bold" fill="${palette.text}"`,
          fit.name,
          fit.fullName,
          NAME_LINE_H
        );
      bottom = Math.max(
        bottom,
        nameY + (fit.name.lines.length - 1) * NAME_LINE_H
      );
      if (fit.note) {
        const noteY = ly + 22 + (fit.name.lines.length - 1) * NAME_LINE_H;
        labels += textLines(
          dl,
          gx,
          noteY,
          ` text-anchor="${anchorX}" font-size="${NOTE_FONT}" fill="${palette.textMuted}"`,
          fit.note,
          fit.fullNote,
          NOTE_LINE_H
        );
        bottom = Math.max(
          bottom,
          noteY + (fit.note.lines.length - 1) * NOTE_LINE_H
        );
      }
    }
  };
  place(left, 'L');
  place(right, 'R');
  return { labels, bottom };
}

export function renderBody(
  container: HTMLDivElement,
  parsed: ParsedBody,
  palette: PaletteColors,
  _isDark: boolean,
  _onClickItem?: (lineNumber: number) => void,
  exportDims?: D3ExportDimensions,
  tagOverride?: string
): void {
  const accent = getSeriesColors(palette)[0]!;
  const activeGroup = resolveActiveTagGroup(
    parsed.tagGroups,
    parsed.options.activeTag,
    tagOverride
  );
  const partColor = (part: BodyPart): string =>
    resolveTagColor(part.metadata, parsed.tagGroups as never, activeGroup) ??
    accent;
  // Tag value that colours this part, for legend↔chart hover pairing.
  const emphKey = (part: BodyPart): string =>
    activeGroup ? (ownValue(part.metadata, tagAttrKey(activeGroup)) ?? '') : '';
  const tagAttr = activeGroup ? `data-tag-${tagAttrKey(activeGroup)}` : null;

  const defs: SkinGradient[] = [];
  const rendered = parsed.options.views.map((view) =>
    renderFigureBody(
      getFigure(parsed.options.sex, view),
      view,
      parsed.parts,
      partColor,
      emphKey,
      tagAttr,
      parsed.options.form,
      palette,
      _isDark,
      parsed.options.fillMode,
      defs
    )
  );
  // Figures are scaled/aligned by their CONTENT box (real body extent), not the
  // padded viewBox, so front/back tops and bottoms line up exactly.
  const figH = Math.max(...rendered.map((r) => r.fig.contentBox.h));
  const exportMode = !!exportDims;

  // ── Shared tag legend, in a band below the title ──
  // Laid out before the figures, in a detached group, so its drawn height sets
  // where the figures start (#2420); it joins the SVG after the figures, as before.
  let legendNode: SVGGElement | null = null;
  // The title wraps to the drawing's width, then is cut with … (#2421) — the rule
  // `renderChartTitle` applies, at this chart's scale.
  const title = parsed.title && !parsed.options.noTitle ? parsed.title : '';
  let titleLines: string[] = [];
  let titleCut = false;
  const fitTitle = (canvasW: number): number => {
    if (!title) return 0;
    const maxW = canvasW - 2 * TITLE_SIDE_PAD;
    const fits = measureText(title, TITLE_FONT, { bold: true }) <= maxW;
    titleLines = fits
      ? [title]
      : fitWrapped(title, maxW, TITLE_FONT, TITLE_FONT, TITLE_MAX_LINES).lines;
    titleCut =
      !fits &&
      wrapTextToWidth(title, TITLE_FONT, maxW, { bold: true, hardBreak: true })
        .length > TITLE_MAX_LINES;
    return (titleLines.length - 1) * TITLE_LINE_H;
  };
  const figuresTop = (canvasW: number): number => {
    const titleH = TITLE_H + fitTitle(canvasW);
    if (parsed.options.noLegend || !parsed.tagGroups.length)
      return titleH + LEGEND_BAND;
    legendNode = container.ownerDocument.createElementNS(
      'http://www.w3.org/2000/svg',
      'g'
    );
    const legendG = d3Selection
      .select(legendNode)
      .attr('transform', `translate(0, ${titleH}) scale(${LEGEND_SCALE})`);
    const groups: LegendGroupData[] = keepUsedTagValues(
      parsed.tagGroups.map((g) => ({
        name: g.name,
        entries: g.entries.map((e) => ({
          value: e.value,
          color: resolveColor(e.color, palette) ?? e.color,
        })),
      })),
      parsed.tagGroups,
      parsed.parts.map((part) => part.metadata)
    );
    const handle = renderIntegratedLegend(legendG, {
      pin: true,
      frame: parsed.frame,
      groups,
      palette,
      isDark: _isDark,
      // Legend lays out in its own (pre-scale) coordinate space; passing the
      // de-scaled width keeps it centered after the scale transform.
      width: canvasW / LEGEND_SCALE,
      mode: exportMode ? 'export' : 'preview',
      activeGroup,
    });
    return (
      titleH +
      Math.max(LEGEND_BAND, handle.getHeight() * LEGEND_SCALE + LEGEND_FIG_GAP)
    );
  };

  let body = '';
  let totalW: number;
  // Height of the figure + label block under the legend band.
  let blockH = figH;
  let top: number;

  if (rendered.length === 1) {
    // ── Single view: figure with outer gutter labels ──
    const r = rendered[0]!;
    const gutter = r.vw * 0.42;
    totalW = OUTER_MARGIN * 2 + gutter * 2 + r.vw;
    top = figuresTop(totalW);
    const tx = OUTER_MARGIN + gutter - r.vx;
    const ty = top - r.vy;
    // A label column runs from its 14-unit gap at the figure to the drawing's
    // edge; labels that wrap below the figure grow the block (#2421).
    const gl = gutterLabels(r, palette, gutter + OUTER_MARGIN - 14);
    blockH = Math.max(figH, ty + gl.bottom + NOTE_FONT * 0.3 - top);
    body = `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)})">${r.body}${gl.labels}</g>`;
  } else {
    // ── Dual view: figures flank a central label column, content-box aligned ──
    const fL = rendered[0]!;
    const fR = rendered[1]!;
    const cbL = fL.fig.contentBox;
    const cbR = fR.fig.contentBox;
    const sL = figH / cbL.h;
    const sR = figH / cbR.h;
    const leftX = OUTER_MARGIN; // fL content-box left edge on the canvas
    const rightX = OUTER_MARGIN + cbL.w * sL + CENTER_COL; // fR content-box left edge
    totalW = OUTER_MARGIN * 2 + cbL.w * sL + CENTER_COL + cbR.w * sR;
    top = figuresTop(totalW);
    // Map the figure's content-box top-left → (bandLeft, top), scaled. The
    // figures move down by `figShift` once the label column is measured.
    const txL = leftX - cbL.x * sL;
    const txR = rightX - cbR.x * sR;
    let tyL = top - cbL.y * sL;
    let tyR = top - cbR.y * sR;
    const centerX = OUTER_MARGIN + cbL.w * sL + CENTER_COL / 2;
    // Map a figure's raw anchor into scaled master coords.
    const mapL = (a: { x: number; y: number }) => ({
      x: txL + a.x * sL,
      y: tyL + a.y * sL,
    });
    const mapR = (a: { x: number; y: number }) => ({
      x: txR + a.x * sR,
      y: tyR + a.y * sR,
    });

    // One label per unique part name, with leaders to whichever figure(s) hold it.
    interface Item {
      fit: FittedPart;
      color: string;
      emph: string;
      line: number;
      left?: { x: number; y: number };
      right?: { x: number; y: number };
      y: number;
    }
    const seen = new Set<string>();
    const items: Item[] = [];
    for (const part of parsed.parts) {
      const nm = partKey(part);
      if (seen.has(nm)) continue;
      const aL = fL.anchors.get(nm);
      const aR = fR.anchors.get(nm);
      if (!aL && !aR) continue;
      seen.add(nm);
      // Central label column sits between the figures, so aim each figure's
      // leader at the muscle component nearest that inner edge.
      const left = aL ? mapL(nearestCenter(aL, fL.vx + fL.vw)) : undefined;
      const right = aR ? mapR(nearestCenter(aR, fR.vx)) : undefined;
      const ys = [left?.y, right?.y].filter((v): v is number => v != null);
      items.push({
        fit: fitPart(
          partLabel(part),
          part.notes.length ? part.notes[0]! : '',
          CENTER_COL - 2 * COL_PAD
        ),
        color: (aL ?? aR)!.color,
        emph: (aL ?? aR)!.emph,
        line: part.lineNumber,
        ...(left && { left }),
        ...(right && { right }),
        y: ys.reduce((s, v) => s + v, 0) / ys.length,
      });
    }
    items.sort((a, b) => a.y - b.y);

    // De-collide label Y positions in the central column.
    const minGap = figH * 0.052;
    let prevY = -1e9;
    for (const it of items) {
      it.y = Math.max(it.y, prevY + minGap);
      prevY = it.y + extraDepth(it.fit);
    }

    // A label column that hangs past the figures is centred on their midline
    // (#2420): the taller sets the block height, the shorter is centred
    // against it. A column inside the figures' span keeps its labels level
    // with their parts. It runs from the first name's cap height to the last
    // row's note.
    const first = items[0];
    const last = items[items.length - 1];
    const colTop = first ? first.y - 3 - LABEL_FONT : top;
    const colBot = last
      ? last.y +
        extraDepth(last.fit) +
        (last.fit.note ? 20 + NOTE_FONT * 0.3 : 0)
      : top;
    if (colTop < top || colBot > top + figH) {
      const colH = colBot - colTop;
      blockH = Math.max(figH, colH);
      const figShift = (blockH - figH) / 2;
      const colShift = top + (blockH - colH) / 2 - colTop;
      tyL += figShift;
      tyR += figShift;
      for (const it of items) {
        it.y += colShift;
        if (it.left) it.left.y += figShift;
        if (it.right) it.right.y += figShift;
      }
    }
    body += `<g transform="translate(${txL.toFixed(2)} ${tyL.toFixed(2)}) scale(${sL.toFixed(4)})">${fL.body}</g>`;
    body += `<g transform="translate(${txR.toFixed(2)} ${tyR.toFixed(2)}) scale(${sR.toFixed(4)})">${fR.body}</g>`;

    let labels = '';
    const stub = 96; // leader start offset from center, clears the label text
    for (const it of items) {
      const dl = partAttrs(it.line, it.emph, tagAttr);
      if (it.left) {
        labels +=
          `<path${dl} d="M${(centerX - stub).toFixed(1)} ${it.y.toFixed(1)} L${it.left.x.toFixed(1)} ${it.left.y.toFixed(1)}" stroke="${it.color}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke" fill="none" opacity="0.85"/>` +
          `<circle${dl} cx="${it.left.x.toFixed(1)}" cy="${it.left.y.toFixed(1)}" r="5.5" fill="${it.color}" stroke="${palette.bg}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
      }
      if (it.right) {
        labels +=
          `<path${dl} d="M${(centerX + stub).toFixed(1)} ${it.y.toFixed(1)} L${it.right.x.toFixed(1)} ${it.right.y.toFixed(1)}" stroke="${it.color}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke" fill="none" opacity="0.85"/>` +
          `<circle${dl} cx="${it.right.x.toFixed(1)}" cy="${it.right.y.toFixed(1)}" r="5.5" fill="${it.color}" stroke="${palette.bg}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
      }
      const { fit } = it;
      labels += textLines(
        dl,
        centerX,
        (it.y - 3).toFixed(1),
        ` text-anchor="middle" font-size="${LABEL_FONT}" font-weight="bold" fill="${palette.text}"`,
        fit.name,
        fit.fullName,
        NAME_LINE_H
      );
      if (fit.note) {
        const noteY = it.y + 20 + (fit.name.lines.length - 1) * NAME_LINE_H;
        labels += textLines(
          dl,
          centerX,
          noteY.toFixed(1),
          ` text-anchor="middle" font-size="${NOTE_FONT}" fill="${palette.textMuted}"`,
          fit.note,
          fit.fullNote,
          NOTE_LINE_H
        );
      }
    }
    body += labels;
  }

  const totalH = top + blockH + BOTTOM_PAD;

  // ── SVG root (built via d3 so the shared legend framework can attach) ──
  d3Selection.select(container).selectAll('svg').remove();
  const width = exportDims?.width ?? container.clientWidth ?? 1200;
  const height = exportDims?.height ?? container.clientHeight ?? 800;
  // Viewport matches the content aspect, so `meet` has nothing to letterbox —
  // the canvas was left at the caller's 1200x800 while the content is ~1:1,
  // which left a third of the width empty on either side.
  const vbW = totalW + 2 * PAGE_MARGIN;
  const vbH = totalH + 2 * PAGE_MARGIN;
  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', vbW > 0 ? Math.round((width * vbH) / vbW) : height)
    .attr(
      'viewBox',
      `${-PAGE_MARGIN} ${-PAGE_MARGIN} ${vbW.toFixed(0)} ${vbH.toFixed(0)}`
    )
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .style('font-family', FONT_FAMILY);

  // Built with DOM calls, not appended as markup like the figures below.
  // `<linearGradient>` is the one case-sensitive element name this renderer
  // emits, and `.html()` is `innerHTML`, which parses with HTML rules and
  // lowercases it — `lineargradient` is not an SVG element, so the fill
  // silently disappears and the figures render flat. jsdom hides this by
  // applying SVG foreign-content rules; not every DOM implementation does, and
  // one that doesn't turned this into a chart type that looked broken for no
  // visible reason (issue #123). Everything else emitted here is lowercase and
  // survives HTML parsing unchanged, which is why only the gradients moved.
  if (defs.length) {
    const defsSel = svg.append('defs');
    for (const def of defs) {
      const grad = defsSel
        .append('linearGradient')
        .attr('id', def.id)
        .attr('x1', '0')
        .attr('y1', '0')
        .attr('x2', '0')
        .attr('y2', '1');
      for (const stop of def.stops) {
        grad
          .append('stop')
          .attr('offset', stop.offset)
          .attr('stop-color', stop.color);
      }
    }
  }
  svg.append('g').html(body); // figures + labels

  // Title (centered over the whole canvas).
  let titleNode: SVGTextElement | null = null;
  if (title) {
    const titleSel = svg
      .append('text')
      .attr('x', totalW / 2)
      .attr('y', 40)
      .attr('text-anchor', 'middle')
      .attr('font-size', TITLE_FONT)
      .attr('font-weight', 'bold')
      .attr('fill', palette.text);
    if (titleCut) titleSel.attr(FULL_TEXT_ATTR, title);
    if (titleLines.length === 1) titleSel.text(titleLines[0]!);
    else
      titleLines.forEach((line, i) => {
        titleSel
          .append('tspan')
          .attr('x', totalW / 2)
          .attr('dy', i === 0 ? 0 : TITLE_LINE_H)
          .text(line);
      });
    titleNode = titleSel.node();
  }

  // The legend measured above, drawn over the band it reserved.
  if (legendNode) svg.node()!.appendChild(legendNode);

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, {
    size: 'grow',
    title: titleNode,
    keepTitle: true,
  });
}

export function renderBodyForExport(
  container: HTMLDivElement,
  parsed: ParsedBody,
  palette: PaletteColors,
  isDark: boolean,
  exportDims?: D3ExportDimensions,
  tagOverride?: string
): void {
  renderBody(
    container,
    parsed,
    palette,
    isDark,
    undefined,
    exportDims,
    tagOverride
  );
}
