// ============================================================
// Shared legend SVG string generator
// Produces SVG <g> elements matching the standard legend style
// used across all diagram types (capsule pills with colored dots).
//
// Both renderLegendSvg() (string, used by ECharts + static export) and
// renderLegendD3() (DOM, used by every structured diagram) now drive off
// the SAME layout engine — `computeLegendLayout` — so the ECharts legend
// wraps long entry lists onto multiple rows exactly like the D3 diagrams.
// This file is the SSR/string view of that layout; legend-d3.ts is the
// interactive DOM view. Text is centred with `dominant-baseline="central"`,
// the same way and for the same reasons as the DOM view — the note above
// `centerText` in legend-d3.ts carries the argument and the measurements.
// ============================================================

import { labelOneLine } from './text-measure';
import { tagAttrKey } from './tag-groups';
import type {
  LegendConfig,
  LegendState,
  LegendPalette,
  LegendCapsuleLayout,
  LegendPillLayout,
  LegendGroupData,
  LegendMode,
} from './legend-types';
import {
  LEGEND_HEIGHT,
  LEGEND_PILL_FONT_SIZE,
  LEGEND_DOT_R,
  LEGEND_ENTRY_FONT_SIZE,
  LEGEND_FADED_OPACITY,
  legendChromeColors,
} from './legend-constants';
import { computeLegendLayoutWith } from './legend-layout';
import { valueRampStops } from '../palettes/color-utils';
import { FONT_FAMILY } from '../fonts';
import { FULL_TEXT_ATTR } from './full-text';

/** Vertical centring, matching legend-d3.ts's `centerText`. */
const CENTER = 'dominant-baseline="central"';

// ── Types ────────────────────────────────────────────────────

interface LegendRenderOptions {
  palette: { bg: string; surface: string; text: string; textMuted: string };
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

// ── Helpers ──────────────────────────────────────────────────

/** Legend text is one line: a `\n` in a name reads as a space (§1.18). */
function escLine(s: string): string {
  return esc(labelOneLine(s));
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * An entry's swatch: a dot, or the series' own mark in a chart that mixes
 * bars and lines (#1852) — a square chip or a short stroke, in the dot's box.
 */
function legendSwatch(entry: {
  dotCx: number;
  dotCy: number;
  color: string;
  mark?: 'bar' | 'line';
}): string {
  const c = esc(entry.color);
  const r = LEGEND_DOT_R;
  if (entry.mark === 'bar')
    return `<rect x="${entry.dotCx - r}" y="${entry.dotCy - r}" width="${r * 2}" height="${r * 2}" rx="1" fill="${c}"/>`;
  if (entry.mark === 'line')
    return `<line x1="${entry.dotCx - r - 1}" x2="${entry.dotCx + r + 1}" y1="${entry.dotCy}" y2="${entry.dotCy}" stroke="${c}" stroke-width="2.5" stroke-linecap="round"/>`;
  return `<circle cx="${entry.dotCx}" cy="${entry.dotCy}" r="${r}" fill="${c}"/>`;
}

/** Wrapped colored-dot entries → SVG strings. */
function emitEntries(
  capsule: LegendCapsuleLayout,
  palette: LegendRenderOptions['palette'],
  interactive: boolean
): string[] {
  const out: string[] = [];
  const cursor = interactive ? ' style="cursor:pointer"' : '';
  for (const entry of capsule.entries) {
    const label = entry.displayValue ?? entry.label ?? entry.value;
    const full =
      entry.displayValue !== undefined
        ? ` ${FULL_TEXT_ATTR}="${esc(entry.label ?? entry.value)}"`
        : '';
    // Transparent hit-rect spanning the whole entry so hover/click land on the
    // full pill area, not only the dot/text glyphs (legend-hover emphasis in
    // charts-d3/interactions.ts needs a filled mouseenter target).
    const hit =
      entry.width != null
        ? `<rect x="${entry.x}" y="${entry.y}" width="${entry.width}" height="${LEGEND_HEIGHT}" fill="transparent"/>`
        : '';
    // The value's treatments are drawn on its entry (#2964).
    const t = entry.treatments;
    const faded = t?.includes('faded')
      ? ` opacity="${LEGEND_FADED_OPACITY}"`
      : '';
    const weight = t?.includes('bold') ? ' font-weight="bold"' : '';
    const strike = t?.includes('struck')
      ? ' text-decoration="line-through"'
      : '';
    out.push(
      `<g data-legend-entry="${esc(entry.value.toLowerCase())}" data-series-name="${esc(entry.value)}"${cursor}${faded}>` +
        hit +
        legendSwatch(entry) +
        `<text x="${entry.textX}" y="${entry.dotCy}" ${CENTER} font-size="${LEGEND_ENTRY_FONT_SIZE}" fill="${esc(palette.textMuted)}" font-family="${esc(FONT_FAMILY)}"${weight}${strike}${full}>${escLine(label)}</text>` +
        `</g>`
    );
  }
  return out;
}

/**
 * A continuous-ramp group's `min ▭ramp▭ max` swatch → SVG string; the string
 * twin of legend-d3's `renderGradientRamp`. The gradient id carries a hash of
 * the stops, so two charts on one page with differently coloured ramps never
 * borrow each other's `<linearGradient>`.
 */
function emitGradient(
  capsule: LegendCapsuleLayout,
  palette: LegendRenderOptions['palette'],
  isDark: boolean
): string {
  const gr = capsule.gradient;
  if (!gr) return '';
  const stops = gr.stops ?? valueRampStops(gr.low, gr.high, { isDark });
  let h = 0;
  for (const ch of stops.map((st) => `${st.offset}${st.color}`).join('|'))
    h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const id = `dgmo-legend-ramp-${tagAttrKey(capsule.groupName).replace(/[^a-z0-9]+/g, '-')}-${h.toString(36)}`;
  const text = (x: number, label: string): string =>
    `<text x="${x}" y="${gr.textY}" ${CENTER} font-size="${LEGEND_ENTRY_FONT_SIZE}" fill="${esc(palette.textMuted)}" pointer-events="none" font-family="${esc(FONT_FAMILY)}">${esc(label)}</text>`;
  return (
    `<defs><linearGradient id="${id}">` +
    stops
      .map(
        (st) =>
          `<stop offset="${st.offset * 100}%" stop-color="${esc(st.color)}"/>`
      )
      .join('') +
    `</linearGradient></defs>` +
    text(gr.minX, gr.minText) +
    `<rect class="dgmo-legend-gradient-ramp" data-ramp-min="${gr.min}" data-ramp-max="${gr.max}" x="${gr.rampX}" y="${gr.rampY}" width="${gr.rampW}" height="${gr.rampH}" rx="2" fill="url(#${id})"/>` +
    text(gr.maxX, gr.maxText)
  );
}

/**
 * Export-mode active group → a plain key (#1826): entries only, no capsule, no
 * group pill. The layout engine already removed the row cap and truncation. A
 * ramp keeps its group's name as a caption: a colour bar is unreadable without
 * the name of what it measures.
 */
function emitStaticKey(
  capsule: LegendCapsuleLayout,
  palette: LegendRenderOptions['palette'],
  isDark: boolean,
  keyStyle?: 'box' | 'pill',
  groupBg?: string,
  pillBorder?: string
): string {
  // The author's frame round the key (#1838); matches legend-d3's drawKeyFrame.
  const pad = 6;
  const frame = keyStyle
    ? `<rect class="dgmo-legend-key-${keyStyle}" x="${-pad}" y="0" width="${capsule.width + pad * 2}" height="${capsule.height}" rx="${keyStyle === 'pill' ? Math.min(capsule.height / 2, LEGEND_HEIGHT / 2) : 3}" fill="${keyStyle === 'pill' ? groupBg : 'none'}" stroke="${pillBorder}" stroke-width="${keyStyle === 'pill' ? 0.5 : 0.75}"/>`
    : '';
  const caption = capsule.gradient
    ? `<text x="${capsule.pill.x}" y="${LEGEND_HEIGHT / 2}" ${CENTER} font-size="${LEGEND_PILL_FONT_SIZE}" font-weight="normal" fill="${esc(palette.text)}" font-family="${esc(FONT_FAMILY)}">${escLine(capsule.groupName)}</text>`
    : '';
  return `<g transform="translate(${capsule.x},${capsule.y})" data-legend-group="${esc(tagAttrKey(capsule.groupName))}">${frame}${caption}${emitGradient(capsule, palette, isDark)}${emitEntries(capsule, palette, false).join('')}</g>`;
}

/** Active capsule (group pill + wrapped colored-dot entries) → SVG string. */
function emitCapsule(
  capsule: LegendCapsuleLayout,
  palette: LegendRenderOptions['palette'],
  isDark: boolean,
  groupBg: string,
  pillBorder: string
): string {
  const inner: string[] = [];
  const pill = capsule.pill;

  // Outer capsule background (grows to the wrapped entry rows' height)
  inner.push(
    `<rect width="${capsule.width}" height="${capsule.height}" rx="${LEGEND_HEIGHT / 2}" fill="${esc(groupBg)}"/>`
  );

  // Inner pill background + border
  inner.push(
    `<rect x="${pill.x}" y="${pill.y}" width="${pill.width}" height="${pill.height}" rx="${pill.height / 2}" fill="${esc(palette.bg)}"/>`,
    `<rect x="${pill.x}" y="${pill.y}" width="${pill.width}" height="${pill.height}" rx="${pill.height / 2}" fill="none" stroke="${esc(pillBorder)}" stroke-width="0.75"/>`
  );

  // Pill text — vertically centered in the first row.
  inner.push(
    `<text x="${pill.x + pill.width / 2}" y="${LEGEND_HEIGHT / 2}" ${CENTER} font-size="${LEGEND_PILL_FONT_SIZE}" font-weight="normal" fill="${esc(palette.text)}" text-anchor="middle" font-family="${esc(FONT_FAMILY)}"${pillFullText(pill)}>${escLine(pill.displayName ?? capsule.groupName)}</text>`
  );

  // A continuous-ramp group draws its colour bar where entries would go.
  inner.push(emitGradient(capsule, palette, isDark));

  // Wrapped entries — dots + labels positioned by the layout engine.
  inner.push(...emitEntries(capsule, palette, true));

  return `<g transform="translate(${capsule.x},${capsule.y})" data-legend-group="${esc(tagAttrKey(capsule.groupName))}" style="cursor:pointer">${inner.join('')}</g>`;
}

/** The full group name, on a pill whose name was cut with … (#2421). */
function pillFullText(pill: LegendPillLayout): string {
  return pill.displayName !== undefined
    ? ` ${FULL_TEXT_ATTR}="${esc(pill.groupName)}"`
    : '';
}

/** Collapsed group pill (no active group) → SVG string. */
function emitPill(
  pill: LegendPillLayout,
  palette: LegendRenderOptions['palette'],
  groupBg: string
): string {
  return (
    `<g transform="translate(${pill.x},${pill.y})" data-legend-group="${esc(tagAttrKey(pill.groupName))}" style="cursor:pointer">` +
    `<rect width="${pill.width}" height="${pill.height}" rx="${pill.height / 2}" fill="${esc(groupBg)}"/>` +
    `<text x="${pill.width / 2}" y="${pill.height / 2}" ${CENTER} font-size="${LEGEND_PILL_FONT_SIZE}" font-weight="normal" fill="${esc(palette.textMuted)}" text-anchor="middle" font-family="${esc(FONT_FAMILY)}"${pillFullText(pill)}>${escLine(pill.displayName ?? pill.groupName)}</text>` +
    `</g>`
  );
}

// ── Main renderer ────────────────────────────────────────────

export function renderLegendSvg(
  groups: readonly LegendGroupData[],
  options: LegendRenderOptions
): LegendRenderResult {
  return renderLegendSvgInMode(groups, options, 'preview');
}

/**
 * `renderLegendSvg` with the legend mode chosen by the caller. `'export'` is a
 * static render — the CLI, an export, an embed — and draws the plain key
 * (#1826); `'preview'` draws the app's capsule. Module-internal: the data-chart
 * engine is its one caller, and the package surface stays `renderLegendSvg`.
 */
export function renderLegendSvgInMode(
  groups: readonly LegendGroupData[],
  options: LegendRenderOptions,
  mode: LegendMode
): LegendRenderResult {
  if (groups.length === 0) return { svg: '', height: 0, width: 0 };

  const { palette, isDark, containerWidth, activeGroup, className } = options;

  // The layout engine wraps entries against the available width. Callers that
  // CSS-center the legend pass containerWidth: 0 — fall back to a generous
  // budget so a single row still fits rather than wrapping one-per-line.
  const wrapWidth = containerWidth > 0 ? containerWidth : 1200;

  const config: LegendConfig = {
    groups,
    position: {
      placement: 'top-center',
      titleRelation:
        options.align === 'left' ? 'inline-with-title' : 'below-title',
    },
    align: options.rowAlign ?? 'left',
    mode,
  };
  const state: LegendState = { activeGroup: activeGroup ?? null };
  // A data chart's one group is the synthetic "Series": its key has no caption.
  const layout = computeLegendLayoutWith(config, state, wrapWidth, false);

  if (!layout.activeCapsule && layout.pills.length === 0) {
    return { svg: '', height: 0, width: 0 };
  }

  const { groupBg, pillBorder } = legendChromeColors(palette, isDark);

  const parts: string[] = [];
  let bottom = 0;
  let left = Infinity;
  let right = 0;

  const track = (x: number, y: number, w: number, h: number): void => {
    left = Math.min(left, x);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
  };

  if (layout.activeCapsule) {
    const c = layout.activeCapsule;
    parts.push(
      mode === 'export'
        ? emitStaticKey(
            c,
            palette,
            isDark,
            options.keyStyle,
            groupBg,
            pillBorder
          )
        : emitCapsule(c, palette, isDark, groupBg, pillBorder)
    );
    track(c.x, c.y, c.width, c.height);
  }
  for (const pill of layout.pills) {
    parts.push(emitPill(pill, palette, groupBg));
    track(pill.x, pill.y, pill.width, pill.height);
  }

  const classAttr = className ? ` class="${esc(className)}"` : '';
  const activeAttr = activeGroup
    ? ` data-legend-active="${esc(tagAttrKey(activeGroup))}"`
    : '';
  // The extent drawn, for the frame to put on its edge (#1838).
  const extentAttr =
    left === Infinity
      ? ''
      : ` data-legend-left="${left}" data-legend-right="${right}"`;
  const svg = `<g${classAttr}${activeAttr}${extentAttr}>${parts.join('')}</g>`;

  return {
    svg,
    height: bottom,
    width: right - (left === Infinity ? 0 : left),
  };
}

// ── Config-based API ────────────────────────────────────────

export function renderLegendSvgFromConfig(
  config: LegendConfig,
  state: LegendState,
  palette: LegendPalette & { isDark: boolean },
  containerWidth: number
): LegendRenderResult {
  // Delegate to existing renderer with adapted parameters
  return renderLegendSvg(config.groups, {
    palette: {
      bg: palette.bg,
      surface: palette.surface,
      text: palette.text,
      textMuted: palette.textMuted,
    },
    isDark: palette.isDark,
    containerWidth,
    activeGroup: state.activeGroup,
  });
}
