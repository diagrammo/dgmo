// ============================================================
// Centralized legend system — shared type definitions
// ============================================================

import type { Selection } from 'd3-selection';

// ── State ───────────────────────────────────────────────────

export interface LegendState {
  activeGroup: string | null;
  hiddenAttributes?: Set<string>;
  controlsExpanded?: boolean;
}

export interface LegendCallbacks {
  onGroupToggle?: (groupName: string) => void;
  onVisibilityToggle?: (attribute: string) => void;
  onStateChange?: (newState: LegendState) => void;
  /** Called when an entry is hovered. Chart renderers can use this for cross-element highlighting. */
  onEntryHover?: (groupName: string, entryValue: string | null) => void;
  /** Called after each group <g> is rendered — lets chart renderers inject custom elements (swimlane icons, etc.) */
  onGroupRendered?: (
    groupName: string,
    groupEl: D3Sel,
    isActive: boolean
  ) => void;
  /** Called when the controls group gear pill is clicked (expand/collapse) */
  onControlsExpand?: () => void;
  /** Called when a controls group toggle entry is clicked */
  onControlsToggle?: (toggleId: string, active: boolean) => void;
}

// ── Position & Layout ───────────────────────────────────────

export interface LegendPosition {
  placement: 'top-center';
  titleRelation: 'below-title' | 'inline-with-title';
}

export type LegendMode = 'preview' | 'export';

export type LegendControlExportBehavior = 'include' | 'strip' | 'static';

export interface LegendControl {
  id: string;
  /** SVG markup for the control icon, or a string label */
  icon: string;
  label?: string;
  exportBehavior: LegendControlExportBehavior;
  onClick?: () => void;
  children?: LegendControlEntry[];
}

export interface LegendControlEntry {
  id: string;
  label: string;
  isActive?: boolean;
  onClick?: () => void;
}

// ── Controls Group ─────────────────────────────────────────

export interface ControlsGroupToggle {
  id: string;
  /** Only 'toggle' is implemented in v1. 'select' and 'action' future-proof for Infra playback etc. */
  type: 'toggle' | 'select' | 'action';
  label: string;
  active: boolean;
  onToggle: (active: boolean) => void;
}

export interface ControlsGroupConfig {
  toggles: ControlsGroupToggle[];
}

// ── Group Data ──────────────────────────────────────────────

export interface LegendGroupData {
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

// ── Config ──────────────────────────────────────────────────

/** Which edge a legend's rows sit on (#1838). */
export type LegendAlign = 'left' | 'center' | 'right';

export interface LegendConfig {
  groups: readonly LegendGroupData[];
  position: LegendPosition;
  /** Row alignment, default left (#1838). Ignored beside an inline title. */
  align?: LegendAlign;
  /** A static key's frame (#1838): none, a hairline box, or a faint pill. */
  keyStyle?: 'box' | 'pill';
  /**
   * One legend rule across charts (#2963): a click on a value pins it lit, as
   * if the hover stayed, and shows the hint line under the legend. Opt in per
   * chart, where something hears the pin. Preview only.
   */
  pin?: boolean;
  /** The chart's word for what a value colours, in the hint. Default `item`. */
  hintNoun?: string;
  /** False when the chart draws its own hint (sequence, event-line: eyes). */
  hint?: boolean;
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

export interface LegendPalette {
  bg: string;
  surface: string;
  text: string;
  textMuted: string;
  primary?: string;
}

// ── Layout output ───────────────────────────────────────────

export interface LegendPillLayout {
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

export interface LegendEntryLayout {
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

export interface LegendCapsuleLayout {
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
  trailingAddon?: { x: number; y: number; width: number };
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
    stops?: ReadonlyArray<{ readonly offset: number; readonly color: string }>;
  };
}

export interface LegendControlLayout {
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

export interface ControlsGroupToggleLayout {
  id: string;
  label: string;
  active: boolean;
  dotCx: number;
  dotCy: number;
  textX: number;
  textY: number;
}

export interface ControlsGroupLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  expanded: boolean;
  /** The gear pill layout (collapsed or inside capsule) */
  pill: { x: number; y: number; width: number; height: number };
  /** Toggle entries (only present when expanded) */
  toggles: ControlsGroupToggleLayout[];
}

export interface LegendRowLayout {
  y: number;
  items: Array<LegendPillLayout | LegendCapsuleLayout | LegendControlLayout>;
}

export interface LegendLayout {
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

// ── Handle ──────────────────────────────────────────────────

export interface LegendHandle {
  setState: (state: LegendState) => void;
  destroy: () => void;
  getHeight: () => number;
  getLayout: () => LegendLayout;
}

// ── D3 selection shorthand ──────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type D3Sel = Selection<any, unknown, any, unknown>;
