// ============================================================
// Centralized legend layout engine
// Pure function: config + state + width → positions
// ============================================================

import {
  LEGEND_HEIGHT,
  LEGEND_PILL_PAD,
  LEGEND_PILL_FONT_SIZE,
  LEGEND_CAPSULE_PAD,
  LEGEND_DOT_R,
  LEGEND_ENTRY_FONT_SIZE,
  LEGEND_ENTRY_DOT_GAP,
  LEGEND_ENTRY_TRAIL,
  LEGEND_GROUP_GAP,
  LEGEND_MAX_ENTRY_ROWS,
  LEGEND_GEAR_PILL_W,
  LEGEND_TOGGLE_DOT_R,
  measureLegendText,
  truncateLegendText,
} from './legend-constants';

import { compactNumber } from './number-format';
import { FRAME_INSET } from './title-constants';
import type { LegendGroupData } from './legend-types';
import type {
  LegendAlign,
  LegendConfig,
  LegendState,
  LegendLayout,
  LegendPillLayout,
  LegendCapsuleLayout,
  LegendControlLayout,
  LegendEntryLayout,
  LegendControl,
  ControlsGroupLayout,
  ControlsGroupToggleLayout,
} from './legend-types';

// ── Constants ───────────────────────────────────────────────

const CONTROL_PILL_PAD = 16;
const CONTROL_FONT_SIZE = 11;
const CONTROL_ICON_GAP = 4;
const CONTROL_GAP = 8;

// Continuous-ramp swatch dims (choropleth groups) — match the legacy map ramp
// block so the gradient reads the same now that it lives in the top legend.
const RAMP_LEGEND_W = 80;
const RAMP_LEGEND_H = 8;
const RAMP_LABEL_GAP = 6;

/** Compact numeric label for a ramp end — shared with the map's on-region value
 *  labels (`compactNumber`) so the gradient ends and region values read the same
 *  (`40M` legend end ↔ a `39.5M` region). */
function fmtRamp(n: number): string {
  return compactNumber(n);
}

/** Width of a gradient group's capsule: pill + min label + ramp + max label. */
function gradientCapsuleWidth(
  name: string,
  gradient: NonNullable<LegendGroupData['gradient']>
): number {
  const pw = pillWidth(name);
  const minW = measureLegendText(
    gradient.minLabel ?? fmtRamp(gradient.min),
    LEGEND_ENTRY_FONT_SIZE
  );
  const maxW = measureLegendText(
    gradient.maxLabel ?? fmtRamp(gradient.max),
    LEGEND_ENTRY_FONT_SIZE
  );
  return (
    LEGEND_CAPSULE_PAD +
    pw +
    4 +
    minW +
    RAMP_LABEL_GAP +
    RAMP_LEGEND_W +
    RAMP_LABEL_GAP +
    maxW +
    LEGEND_CAPSULE_PAD
  );
}

/** Active capsule for a continuous-ramp (choropleth) group. */
function buildGradientCapsuleLayout(
  group: LegendGroupData,
  gradient: NonNullable<LegendGroupData['gradient']>
): LegendCapsuleLayout {
  const pw = pillWidth(group.name);
  const minText = gradient.minLabel ?? fmtRamp(gradient.min);
  const maxText = gradient.maxLabel ?? fmtRamp(gradient.max);
  const minW = measureLegendText(minText, LEGEND_ENTRY_FONT_SIZE);
  const gx = LEGEND_CAPSULE_PAD + pw + 4;
  const minX = gx;
  const rampX = gx + minW + RAMP_LABEL_GAP;
  const maxX = rampX + RAMP_LEGEND_W + RAMP_LABEL_GAP;
  const width = gradientCapsuleWidth(group.name, gradient);
  return {
    groupName: group.name,
    x: 0,
    y: 0,
    width,
    height: LEGEND_HEIGHT,
    pill: {
      groupName: group.name,
      x: LEGEND_CAPSULE_PAD,
      y: LEGEND_CAPSULE_PAD,
      width: pw,
      height: LEGEND_HEIGHT - LEGEND_CAPSULE_PAD * 2,
      isActive: true,
    },
    entries: [],
    gradient: {
      rampX,
      rampY: (LEGEND_HEIGHT - RAMP_LEGEND_H) / 2,
      rampW: RAMP_LEGEND_W,
      rampH: RAMP_LEGEND_H,
      min: gradient.min,
      max: gradient.max,
      minText,
      minX,
      maxText,
      maxX,
      textY: LEGEND_HEIGHT / 2,
      low: gradient.low,
      high: gradient.high,
      ...(gradient.stops && { stops: gradient.stops }),
    },
  };
}

// ── Measurement helpers ─────────────────────────────────────

export function pillWidth(name: string): number {
  return measureLegendText(name, LEGEND_PILL_FONT_SIZE) + LEGEND_PILL_PAD;
}

/** Most of the legend's width a group's name may take before it is cut with
 *  …, so the name never pushes its entries (or itself) off the canvas (#2421). */
const NAME_MAX_SHARE = 0.5;

/**
 * A group name's pill, fitted to `containerWidth`: drawn in full while it
 * takes at most NAME_MAX_SHARE of the width, cut with … past that.
 */
function fitPill(
  name: string,
  containerWidth: number
): { width: number; displayName?: string } {
  const pw = pillWidth(name);
  const cap = containerWidth * NAME_MAX_SHARE;
  if (pw <= cap) return { width: pw };
  const shown = truncateLegendText(
    name,
    LEGEND_PILL_FONT_SIZE,
    Math.max(0, cap - LEGEND_PILL_PAD)
  );
  return { width: pillWidth(shown), displayName: shown };
}

/** The text room an entry has in `rowW` px, after its dot, gap and trail. */
const entryTextRoom = (rowW: number): number =>
  rowW - (LEGEND_DOT_R * 2 + LEGEND_ENTRY_DOT_GAP + LEGEND_ENTRY_TRAIL);

/** What an entry shows: its `label`, else its value. */
const shownText = (e: {
  readonly value: string;
  readonly label?: string;
}): string => e.label ?? e.value;

function entriesWidth(
  entries: ReadonlyArray<{ readonly value: string; readonly label?: string }>
): number {
  let w = 0;
  for (const e of entries) {
    w +=
      LEGEND_DOT_R * 2 +
      LEGEND_ENTRY_DOT_GAP +
      measureLegendText(shownText(e), LEGEND_ENTRY_FONT_SIZE) +
      LEGEND_ENTRY_TRAIL;
  }
  return w;
}

/**
 * The full advance width of one legend entry — dot, gap, label and trail.
 *
 * Public because a caller sizing `capsuleTrailingAddonWidth` has to reserve
 * room for something that will be DRAWN as an entry, and measuring it any other
 * way is a second implementation of `measureLegendText` plus four constants.
 */
export function legendEntryWidth(value: string): number {
  return (
    LEGEND_DOT_R * 2 +
    LEGEND_ENTRY_DOT_GAP +
    measureLegendText(value, LEGEND_ENTRY_FONT_SIZE) +
    LEGEND_ENTRY_TRAIL
  );
}

const entryWidth = legendEntryWidth;

function controlWidth(control: LegendControl): number {
  let w = CONTROL_PILL_PAD;
  if (control.label) {
    w += measureLegendText(control.label, CONTROL_FONT_SIZE);
    if (control.icon) w += CONTROL_ICON_GAP;
  }
  // Icon space (approximate — icons are typically ~14px)
  if (control.icon) w += 14;
  if (control.children) {
    for (const child of control.children) {
      w += measureLegendText(child.label, CONTROL_FONT_SIZE) + 12;
    }
  }
  return w;
}

function capsuleWidth(
  name: string,
  entries: ReadonlyArray<{ readonly value: string; readonly label?: string }>,
  containerWidth: number,
  addonWidth = 0,
  trailWidth = 0
): {
  width: number;
  entryRows: number;
  moreCount: number;
  visibleEntries: number;
} {
  const pw = fitPill(name, containerWidth).width;
  const maxCapsuleW = containerWidth;
  const baseW = LEGEND_CAPSULE_PAD * 2 + pw + 4 + addonWidth;

  // Try single row first. Tolerate sub-pixel float drift: the caller
  // typically sizes its container to exactly match singleRowW, and FP
  // associativity in intermediate sums can leave maxCapsuleW short by
  // ~1e-14 (same family of bug fixed in 069a327 for the per-entry pass).
  const ew = entriesWidth(entries);
  const singleRowW = baseW + ew + trailWidth;
  if (singleRowW <= maxCapsuleW + 0.5) {
    return {
      width: singleRowW,
      entryRows: 1,
      moreCount: 0,
      visibleEntries: entries.length,
    };
  }

  // Multi-row: compute how many entries fit per row
  // Right boundary leaves one LEGEND_CAPSULE_PAD for right padding;
  // left padding is already baked into the starting rowX.
  //
  // 🔴 The trailing addon is reserved on EVERY row, not just the last. Which
  // row is last is not known until the packing is done, and an addon added
  // afterwards would either overhang the capsule or sit on top of an entry.
  // The cost is that rows wrap marginally earlier; the benefit is that the
  // addon can never be the thing pushed past LEGEND_MAX_ENTRY_ROWS — which for
  // an authoring affordance means the control that adds a value cannot be
  // dropped by having too many values.
  const rowWidth = maxCapsuleW - LEGEND_CAPSULE_PAD - trailWidth;
  let row = 1;
  let rowX = LEGEND_CAPSULE_PAD + pw + 4 + addonWidth;
  let visible = 0;

  for (let i = 0; i < entries.length; i++) {
    let ew2 = entryWidth(shownText(entries[i]!));
    const availW = rowWidth - rowX;
    if (ew2 > availW && i > 0) {
      row++;
      rowX = LEGEND_CAPSULE_PAD + pw + 4 + addonWidth;
      if (row > LEGEND_MAX_ENTRY_ROWS) {
        return {
          width: maxCapsuleW,
          entryRows: LEGEND_MAX_ENTRY_ROWS,
          moreCount: entries.length - visible,
          visibleEntries: visible,
        };
      }
    }
    // Cap to available width (mirrors truncation in buildCapsuleLayout)
    ew2 = Math.min(ew2, rowWidth - rowX);
    rowX += ew2;
    visible++;
  }

  return {
    width: maxCapsuleW,
    entryRows: row,
    moreCount: 0,
    visibleEntries: entries.length,
  };
}

// ── Controls group layout helpers ───────────────────────────

export function controlsGroupCapsuleWidth(
  toggles: Array<{ label: string }>
): number {
  let w = LEGEND_CAPSULE_PAD * 2 + LEGEND_GEAR_PILL_W + 4;
  for (const t of toggles) {
    w +=
      LEGEND_TOGGLE_DOT_R * 2 +
      LEGEND_ENTRY_DOT_GAP +
      measureLegendText(t.label, LEGEND_ENTRY_FONT_SIZE) +
      LEGEND_ENTRY_TRAIL;
  }
  return w;
}

/** True when the controlsGroup should be hosted by the app overlay strip
 *  (gear suppressed, controls row + anchor reserved) rather than drawn inline.
 *  Never gates on the export path. */
function isAppHostedControls(config: LegendConfig, isExport: boolean): boolean {
  return (
    !isExport &&
    config.controlsHost === 'app' &&
    !!config.controlsGroup &&
    config.controlsGroup.toggles.length > 0
  );
}

function buildControlsGroupLayout(
  config: LegendConfig,
  state: LegendState
): ControlsGroupLayout | undefined {
  const cg = config.controlsGroup;
  if (!cg || cg.toggles.length === 0) return undefined;

  const expanded = !!state.controlsExpanded;
  const pillH = LEGEND_HEIGHT - LEGEND_CAPSULE_PAD * 2;

  if (!expanded) {
    // Collapsed: just a gear pill
    return {
      x: 0,
      y: 0,
      width: LEGEND_GEAR_PILL_W,
      height: LEGEND_HEIGHT,
      expanded: false,
      pill: { x: 0, y: 0, width: LEGEND_GEAR_PILL_W, height: LEGEND_HEIGHT },
      toggles: [],
    };
  }

  // Expanded capsule
  const capsuleW = controlsGroupCapsuleWidth(cg.toggles);
  const toggleLayouts: ControlsGroupToggleLayout[] = [];
  let tx = LEGEND_CAPSULE_PAD + LEGEND_GEAR_PILL_W + 4;

  for (const toggle of cg.toggles) {
    const dotCx = tx + LEGEND_TOGGLE_DOT_R;
    const dotCy = LEGEND_HEIGHT / 2;
    const textX = tx + LEGEND_TOGGLE_DOT_R * 2 + LEGEND_ENTRY_DOT_GAP;
    const textY = LEGEND_HEIGHT / 2;

    toggleLayouts.push({
      id: toggle.id,
      label: toggle.label,
      active: toggle.active,
      dotCx,
      dotCy,
      textX,
      textY,
    });

    tx +=
      LEGEND_TOGGLE_DOT_R * 2 +
      LEGEND_ENTRY_DOT_GAP +
      measureLegendText(toggle.label, LEGEND_ENTRY_FONT_SIZE) +
      LEGEND_ENTRY_TRAIL;
  }

  return {
    x: 0,
    y: 0,
    width: capsuleW,
    height: LEGEND_HEIGHT,
    expanded: true,
    pill: {
      x: LEGEND_CAPSULE_PAD,
      y: LEGEND_CAPSULE_PAD,
      width: LEGEND_GEAR_PILL_W - LEGEND_CAPSULE_PAD * 2,
      height: pillH,
    },
    toggles: toggleLayouts,
  };
}

// ── Main layout computation ─────────────────────────────────

/**
 * The width a legend may fill inside a container as wide as the canvas. The
 * chart frame puts the legend on an edge `FRAME_INSET` in from the canvas
 * (`placeFrameLegend`), so a legend laid out to the full width ran off the
 * far side or touched it (#2438). Rows wrap, and long entries are cut, to the
 * canvas less that inset on both sides.
 */
export function legendFitWidth(
  containerWidth: number,
  config?: Pick<LegendConfig, 'position'>
): number {
  // A legend beside an inline title is laid out in the room the title left
  // it, and the frame does not move it, so it keeps that whole width.
  if (config?.position?.titleRelation === 'inline-with-title')
    return containerWidth;
  return Math.max(0, containerWidth - 2 * FRAME_INSET);
}

export function computeLegendLayout(
  config: LegendConfig,
  state: LegendState,
  containerWidth: number
): LegendLayout {
  return computeLegendLayoutWith(config, state, containerWidth, true);
}

/**
 * `computeLegendLayout`, choosing whether an export-mode key opens with its
 * group's name as a caption. A tag group's name says what its colours mean
 * ("Trust Zone"); a data chart's single series group is the synthetic
 * "Series", and its string renderer passes `false`. Module-internal.
 */
export function computeLegendLayoutWith(
  config: LegendConfig,
  state: LegendState,
  containerWidth: number,
  staticCaption: boolean
): LegendLayout {
  const { groups, controls: configControls, mode } = config;
  const isExport = mode === 'export';

  // App-hosted controls: suppress the inline gear, reserve a header row + anchor.
  const gated = isAppHostedControls(config, isExport);

  // Filter groups for export: only active group shown
  const activeGroupName = state.activeGroup?.toLowerCase() ?? null;

  // In export mode with no active group and no groups, no legend
  if (isExport && !activeGroupName) {
    return {
      height: 0,
      width: 0,
      rows: [],
      controls: [],
      pills: [],
    };
  }

  // Controls group (gear): suppressed in export and when app-hosted.
  const controlsGroupLayout =
    isExport || gated ? undefined : buildControlsGroupLayout(config, state);

  const visibleGroups = config.showEmptyGroups
    ? groups
    : groups.filter((g) => g.entries.length > 0 || !!g.gradient);
  if (
    visibleGroups.length === 0 &&
    (!configControls || configControls.length === 0) &&
    !controlsGroupLayout
  ) {
    return {
      height: 0,
      width: 0,
      rows: [],
      controls: [],
      pills: [],
    };
  }

  // Compute control layouts (right-aligned)
  const controlLayouts: LegendControlLayout[] = [];
  let totalControlsW = 0;

  if (configControls && !isExport) {
    for (const ctrl of configControls) {
      const w = controlWidth(ctrl);
      const children = ctrl.children?.map((c) => ({
        id: c.id,
        label: c.label,
        x: 0,
        y: 0,
        width: measureLegendText(c.label, CONTROL_FONT_SIZE) + 12,
        ...(c.isActive !== undefined && { isActive: c.isActive }),
      }));
      controlLayouts.push({
        id: ctrl.id,
        x: 0, // positioned later
        y: 0,
        width: w,
        height: LEGEND_HEIGHT,
        icon: ctrl.icon,
        ...(ctrl.label !== undefined && { label: ctrl.label }),
        exportBehavior: ctrl.exportBehavior,
        ...(children !== undefined && { children }),
      });
      totalControlsW += w + CONTROL_GAP;
    }
    if (totalControlsW > 0) totalControlsW -= CONTROL_GAP; // remove trailing gap
  } else if (configControls && isExport) {
    // In export, include controls with exportBehavior 'include' or 'static'
    for (const ctrl of configControls) {
      if (ctrl.exportBehavior === 'strip') continue;
      const w = controlWidth(ctrl);
      const children = ctrl.children?.map((c) => ({
        id: c.id,
        label: c.label,
        x: 0,
        y: 0,
        width: measureLegendText(c.label, CONTROL_FONT_SIZE) + 12,
        ...(c.isActive !== undefined && { isActive: c.isActive }),
      }));
      controlLayouts.push({
        id: ctrl.id,
        x: 0,
        y: 0,
        width: w,
        height: LEGEND_HEIGHT,
        icon: ctrl.icon,
        ...(ctrl.label !== undefined && { label: ctrl.label }),
        exportBehavior: ctrl.exportBehavior,
        ...(children !== undefined && { children }),
      });
      totalControlsW += w + CONTROL_GAP;
    }
    if (totalControlsW > 0) totalControlsW -= CONTROL_GAP;
  }

  // Available width for tag groups (controls anchor right, gear pill at end of pills)
  const controlsSpace =
    totalControlsW > 0 ? totalControlsW + LEGEND_GROUP_GAP * 2 : 0;
  const gearSpace = controlsGroupLayout
    ? controlsGroupLayout.width + LEGEND_GROUP_GAP
    : 0;
  const groupAvailW =
    legendFitWidth(containerWidth, config) - controlsSpace - gearSpace;

  // Build pill/capsule layouts
  const pills: LegendPillLayout[] = [];
  let activeCapsule: LegendCapsuleLayout | undefined;

  for (const g of visibleGroups) {
    const isActive = activeGroupName === g.name.toLowerCase();

    // In export mode, skip non-active groups
    if (isExport && !isActive) continue;

    if (isActive) {
      activeCapsule = isExport
        ? buildStaticKeyLayout(g, groupAvailW, staticCaption)
        : buildCapsuleLayout(
            g,
            groupAvailW,
            config.capsulePillAddonWidth ?? 0,
            config.capsuleTrailingAddonWidth ?? 0
          );
    } else {
      const addon = Math.max(
        0,
        config.pillAddonWidths?.[g.name.toLowerCase()] ?? 0
      );
      if (activeGroupName && !config.showInactivePills && addon === 0) continue;
      const fitted = fitPill(g.name, groupAvailW);
      pills.push({
        groupName: g.name,
        x: 0,
        y: 0,
        width: fitted.width + addon,
        height: LEGEND_HEIGHT,
        isActive: false,
        ...(fitted.displayName !== undefined && {
          displayName: fitted.displayName,
        }),
        ...(addon > 0 && { addonWidth: addon }),
      });
    }
  }

  // Position elements in rows
  // Beside an inline title the legend runs from its left edge; otherwise it
  // sits on the frame's edge (#1838), left unless the author said otherwise.
  const rowAlign =
    config.position.titleRelation === 'inline-with-title'
      ? 'left'
      : (config.align ?? 'left');
  const rows = layoutRows(
    activeCapsule,
    pills,
    controlLayouts,
    groupAvailW,
    containerWidth,
    totalControlsW,
    rowAlign,
    controlsGroupLayout
  );

  // App-hosted controls: the controlsGroup was dropped above (no gear), and the
  // app overlay strip pins itself to the top edge of the preview — dgmo reserves
  // no row and emits no anchor, so the chart reclaims that space.
  // A static key wraps onto as many rows as its labels need (no row cap, no
  // truncation), so in export the band is as tall as the key actually is.
  const keyBottom =
    isExport && activeCapsule ? activeCapsule.y + activeCapsule.height : 0;
  const height = Math.max(legendRowsBottom(rows), keyBottom);
  const width = containerWidth;

  return {
    height,
    width,
    rows,
    ...(activeCapsule !== undefined && { activeCapsule }),
    controls: controlLayouts,
    pills,
    ...(controlsGroupLayout !== undefined && {
      controlsGroup: controlsGroupLayout,
    }),
  };
}

// ── Static key for export (#1826) ───────────────────────────

/** Gap between a static key's caption and its first entry. */
const STATIC_CAPTION_GAP = 8;

/**
 * The legend of a STATIC render — CLI, export, embed: a plain key, swatch plus
 * the full label, with none of the preview's controls. No group pill (that is
 * the button that switches groups in the app), no capsule background, no addon
 * icons and never a "+N more": entries wrap onto as many rows as they need. A
 * label wider than a whole row gets a row to itself, cut with … to the row —
 * the last resort, so the key never runs off the canvas (#2421). A continuous ramp keeps its own layout; the
 * renderer draws its group name as plain text rather than as a pill.
 *
 * With `caption`, the group's name opens the key as plain text and wrapped rows
 * hang under the first entry. The caption reuses the `pill` slot — x, y and the
 * text's width — so every renderer and the row layout read the same
 * `LegendCapsuleLayout` shape; without it the pill is zero-width at the origin.
 */
function buildStaticKeyLayout(
  group: LegendGroupData,
  containerWidth: number,
  caption: boolean
): LegendCapsuleLayout {
  if (group.gradient) return buildGradientCapsuleLayout(group, group.gradient);

  // A caption past NAME_MAX_SHARE of the width is cut with … (#2421).
  const captionCap = containerWidth * NAME_MAX_SHARE;
  const fullCaptionW = caption
    ? measureLegendText(group.name, LEGEND_PILL_FONT_SIZE)
    : 0;
  const displayName =
    fullCaptionW > captionCap
      ? truncateLegendText(group.name, LEGEND_PILL_FONT_SIZE, captionCap)
      : undefined;
  const captionW =
    displayName !== undefined
      ? measureLegendText(displayName, LEGEND_PILL_FONT_SIZE)
      : fullCaptionW;
  const start = caption ? captionW + STATIC_CAPTION_GAP : 0;
  const entries: LegendEntryLayout[] = [];
  let rowX = start;
  let row = 0;
  let widest = start;
  for (const entry of group.entries) {
    let ew = entryWidth(shownText(entry));
    // A label wider than a whole row is cut with … to the row (#2421).
    let displayValue: string | undefined;
    if (ew > containerWidth - start + 0.5) {
      displayValue = truncateLegendText(
        shownText(entry),
        LEGEND_ENTRY_FONT_SIZE,
        Math.max(0, entryTextRoom(containerWidth - start))
      );
      ew = entryWidth(displayValue);
    }
    // Tolerate sub-pixel drift, as capsuleWidth does for a single row.
    if (rowX > start && rowX + ew > containerWidth + 0.5) {
      row++;
      rowX = start;
    }
    const ey = row * LEGEND_HEIGHT;
    entries.push({
      value: entry.value,
      color: entry.color,
      ...(entry.mark && { mark: entry.mark }),
      ...(entry.label !== undefined && { label: entry.label }),
      ...(entry.treatments?.length && { treatments: entry.treatments }),
      x: rowX,
      y: ey,
      width: ew,
      dotCx: rowX + LEGEND_DOT_R,
      dotCy: ey + LEGEND_HEIGHT / 2,
      textX: rowX + LEGEND_DOT_R * 2 + LEGEND_ENTRY_DOT_GAP,
      textY: ey + LEGEND_HEIGHT / 2,
      ...(displayValue !== undefined && { displayValue }),
    });
    rowX += ew;
    widest = Math.max(widest, rowX);
  }

  return {
    groupName: group.name,
    x: 0,
    y: 0,
    width: widest,
    height: (row + 1) * LEGEND_HEIGHT,
    pill: {
      groupName: group.name,
      x: 0,
      y: 0,
      width: captionW,
      height: caption ? LEGEND_HEIGHT : 0,
      isActive: true,
      ...(displayName !== undefined && { displayName }),
    },
    entries,
  };
}

// ── Build capsule for active group ──────────────────────────

function buildCapsuleLayout(
  group: LegendGroupData,
  containerWidth: number,
  addonWidth = 0,
  trailWidth = 0
): LegendCapsuleLayout {
  if (group.gradient) return buildGradientCapsuleLayout(group, group.gradient);
  const shownName = group.label ?? group.name;
  const fitted = fitPill(shownName, containerWidth);
  const pw = fitted.width;
  const info = capsuleWidth(
    shownName,
    group.entries,
    containerWidth,
    addonWidth,
    trailWidth
  );

  const pill: LegendPillLayout = {
    groupName: group.name,
    x: LEGEND_CAPSULE_PAD,
    y: LEGEND_CAPSULE_PAD,
    width: pw,
    height: LEGEND_HEIGHT - LEGEND_CAPSULE_PAD * 2,
    isActive: true,
    ...((fitted.displayName ?? group.label) !== undefined && {
      displayName: fitted.displayName ?? group.label,
    }),
  };

  const entries: LegendEntryLayout[] = [];
  const ex = LEGEND_CAPSULE_PAD + pw + 4 + addonWidth;
  let ey = 0;
  let rowX = ex;
  // Right boundary: one LEGEND_CAPSULE_PAD for right padding.
  // Left padding is already in ex/rowX starting position.
  const maxRowW = containerWidth - LEGEND_CAPSULE_PAD - trailWidth;
  let currentRow = 0;

  for (let i = 0; i < info.visibleEntries; i++) {
    const entry = group.entries[i]!;
    let ew = entryWidth(shownText(entry));

    if (info.entryRows > 1 && rowX + ew > maxRowW && rowX > ex && i > 0) {
      currentRow++;
      rowX = ex;
      ey = currentRow * LEGEND_HEIGHT;
    }

    let displayValue: string | undefined;
    const availW = maxRowW - rowX;
    if (ew > availW) {
      const textAvail = entryTextRoom(availW);
      if (textAvail > 0) {
        displayValue = truncateLegendText(
          shownText(entry),
          LEGEND_ENTRY_FONT_SIZE,
          textAvail
        );
        ew =
          LEGEND_DOT_R * 2 +
          LEGEND_ENTRY_DOT_GAP +
          measureLegendText(displayValue, LEGEND_ENTRY_FONT_SIZE) +
          LEGEND_ENTRY_TRAIL;
      }
    }

    const dotCx = rowX + LEGEND_DOT_R;
    const dotCy = ey + LEGEND_HEIGHT / 2;
    const textX = rowX + LEGEND_DOT_R * 2 + LEGEND_ENTRY_DOT_GAP;
    const textY = ey + LEGEND_HEIGHT / 2;

    entries.push({
      value: entry.value,
      color: entry.color,
      ...(entry.mark && { mark: entry.mark }),
      ...(entry.label !== undefined && { label: entry.label }),
      ...(entry.treatments?.length && { treatments: entry.treatments }),
      x: rowX,
      y: ey,
      width: ew,
      dotCx,
      dotCy,
      textX,
      textY,
      ...(displayValue !== undefined && { displayValue }),
    });

    rowX += ew;
  }

  const totalRows = info.entryRows;
  const capsuleH = totalRows * LEGEND_HEIGHT;

  return {
    groupName: group.name,
    x: 0,
    y: 0,
    width: info.width,
    height: capsuleH,
    pill,
    entries,
    ...(info.moreCount > 0 && { moreCount: info.moreCount }),
    ...(addonWidth > 0 && { addonX: LEGEND_CAPSULE_PAD + pw + 4 }),
    // After the last entry, on whatever row that entry ended on — `rowX` and
    // `ey` are exactly the cursor the loop left behind.
    ...(trailWidth > 0 && {
      trailingAddon: { x: rowX, y: ey, width: trailWidth },
    }),
  };
}

// ── Row layout ──────────────────────────────────────────────

/** Bottom edge of the last row: each row is at least one LEGEND_HEIGHT and as
 *  tall as its tallest item (a wrapped capsule spans several). */
function legendRowsBottom(
  rows: ReadonlyArray<{ y: number; items: ReadonlyArray<{ height: number }> }>
): number {
  let bottom = 0;
  for (const row of rows) {
    let h = LEGEND_HEIGHT;
    for (const it of row.items) h = Math.max(h, it.height);
    bottom = Math.max(bottom, row.y + h);
  }
  return bottom;
}

function layoutRows(
  activeCapsule: LegendCapsuleLayout | undefined,
  pills: LegendPillLayout[],
  controls: LegendControlLayout[],
  groupAvailW: number,
  containerWidth: number,
  totalControlsW: number,
  rowAlign: LegendAlign = 'left',
  controlsGroup?: ControlsGroupLayout
): Array<{
  y: number;
  items: Array<LegendPillLayout | LegendCapsuleLayout | LegendControlLayout>;
}> {
  const rows: Array<{
    y: number;
    items: Array<LegendPillLayout | LegendCapsuleLayout | LegendControlLayout>;
  }> = [];

  // Collect all group-side items in display order: active capsule first, then collapsed pills
  const groupItems: Array<LegendPillLayout | LegendCapsuleLayout> = [];
  if (activeCapsule) groupItems.push(activeCapsule);
  groupItems.push(...pills);

  // Controls group width for centering offset
  const gearW = controlsGroup ? controlsGroup.width + LEGEND_GROUP_GAP : 0;

  // Compute total group items width
  let currentRowItems: Array<
    LegendPillLayout | LegendCapsuleLayout | LegendControlLayout
  > = [];
  let currentRowW = 0;
  let rowY = 0;
  // A row is as tall as its tallest item: an active capsule whose entries
  // wrap is several LEGEND_HEIGHTs, and the next row starts under it (#2572).
  let currentRowH = LEGEND_HEIGHT;

  for (const item of groupItems) {
    const itemW = item.width + LEGEND_GROUP_GAP;
    if (currentRowW + item.width > groupAvailW && currentRowItems.length > 0) {
      // Commit current row (row 0 needs gear space deducted for centering)
      if (rowAlign !== 'left') {
        const rowGearW = rows.length === 0 ? gearW : 0;
        alignRowItems(
          currentRowItems,
          containerWidth,
          totalControlsW,
          rowGearW,
          rowAlign
        );
      }
      rows.push({ y: rowY, items: currentRowItems });
      rowY += currentRowH;
      currentRowItems = [];
      currentRowW = 0;
      currentRowH = LEGEND_HEIGHT;
    }
    item.x = currentRowW;
    item.y = rowY;
    currentRowItems.push(item);
    currentRowW += itemW;
    currentRowH = Math.max(currentRowH, item.height);
  }

  // Add controls to first row (right-aligned)
  if (controls.length > 0) {
    let cx = containerWidth;
    for (let i = controls.length - 1; i >= 0; i--) {
      const ctrl = controls[i]!;
      cx -= ctrl.width;
      ctrl.x = cx;
      ctrl.y = 0;
      cx -= CONTROL_GAP;
    }
    // Controls go on first row
    if (rows.length > 0) {
      rows[0]!.items.push(...controls);
    } else if (currentRowItems.length > 0) {
      currentRowItems.push(...controls);
    } else {
      // Only controls, no groups
      currentRowItems.push(...controls);
    }
  }

  // Commit last row
  if (currentRowItems.length > 0) {
    if (rowAlign !== 'left') {
      alignRowItems(
        currentRowItems,
        containerWidth,
        totalControlsW,
        gearW,
        rowAlign
      );
    }
    rows.push({ y: rowY, items: currentRowItems });
  }

  // Position controls group AFTER centering so it follows the shifted items
  if (controlsGroup) {
    const row0Items = rows[0]?.items ?? [];
    const groupItemsInRow0 = row0Items.filter((it) => 'groupName' in it);
    if (groupItemsInRow0.length > 0) {
      const last = groupItemsInRow0[groupItemsInRow0.length - 1]!;
      controlsGroup.x = last.x + last.width + LEGEND_GROUP_GAP;
    } else {
      // No group items — center the controls group
      controlsGroup.x = (containerWidth - controlsGroup.width) / 2;
    }
    controlsGroup.y = 0;
  }

  // Ensure at least one row height
  if (rows.length === 0) {
    rows.push({ y: 0, items: [] });
  }

  return rows;
}

function alignRowItems(
  items: Array<LegendPillLayout | LegendCapsuleLayout | LegendControlLayout>,
  containerWidth: number,
  totalControlsW: number,
  controlsGroupW: number,
  rowAlign: LegendAlign
): void {
  // Only center group items (pills and capsules), not controls
  const groupItems = items.filter((it) => 'groupName' in it);

  if (groupItems.length === 0) return;

  const totalGroupW =
    groupItems.reduce((s, it) => s + it.width, 0) +
    (groupItems.length - 1) * LEGEND_GROUP_GAP;

  const availW =
    containerWidth -
    (totalControlsW > 0 ? totalControlsW + LEGEND_GROUP_GAP * 2 : 0) -
    controlsGroupW;
  const slack = Math.max(0, availW - totalGroupW);
  const offset = rowAlign === 'right' ? slack : slack / 2;

  let x = offset;
  for (const item of groupItems) {
    item.x = x;
    x += item.width + LEGEND_GROUP_GAP;
  }
}

// ── Public: height reservation ──────────────────────────────

export function getLegendReservedHeight(
  config: LegendConfig,
  state: LegendState,
  containerWidth: number
): number {
  const layout = computeLegendLayout(config, state, containerWidth);
  return layout.height;
}

export function getMaxLegendReservedHeight(
  config: LegendConfig,
  containerWidth: number
): number {
  // The tallest the legend can get under any state a click can reach: no
  // group active, or any one group active, with the controls open or shut.
  // Measured with the real layout, so inactive pills that wrap onto a row of
  // their own are counted, not only the active capsule's entry rows (#2572).
  // Reserving the maximum keeps the diagram still while groups are toggled.
  if (config.groups.length === 0) return LEGEND_HEIGHT;
  const candidates: Array<string | null> = [
    null,
    ...config.groups.map((g) => g.name),
  ];
  let max = LEGEND_HEIGHT;
  for (const activeGroup of candidates) {
    for (const controlsExpanded of [false, true]) {
      const h = computeLegendLayout(
        config,
        { activeGroup, controlsExpanded },
        containerWidth
      ).height;
      if (h > max) max = h;
    }
  }
  return max;
}

/**
 * Natural rendered extent (content width + height) of a legend at a given
 * container width, computed from the shared layout engine — no DOM/string
 * rendering. Used by the §1.9 `legend-inline` fit test (decision #50): a legend
 * whose extent height stays one row and whose width fits beside the title may go
 * inline; otherwise the header falls back to stacked. Pass a generous
 * `containerWidth` (e.g. the full chart width) to read the single-row width.
 */
export function getLegendExtent(
  config: LegendConfig,
  state: LegendState,
  containerWidth: number
): { width: number; height: number } {
  const layout = computeLegendLayout(config, state, containerWidth);
  let left = Infinity;
  let right = 0;
  let bottom = 0;
  const track = (x: number, y: number, w: number, h: number): void => {
    left = Math.min(left, x);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
  };
  if (layout.activeCapsule) {
    const c = layout.activeCapsule;
    track(c.x, c.y, c.width, c.height);
  }
  for (const pill of layout.pills)
    track(pill.x, pill.y, pill.width, pill.height);
  return {
    width: right - (left === Infinity ? 0 : left),
    height: bottom || LEGEND_HEIGHT,
  };
}
