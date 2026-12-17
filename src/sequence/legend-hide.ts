// ============================================================
// Sequence — hiding messages by tag value from the legend (#2962)
// ============================================================
//
// The renderer hides what `hiddenTagValues` names (slice 1). This module draws
// what a reader uses to change that set, and what shows that it is changed:
//
// - a hidden value's entry: a hollow swatch and a muted label, in every render
//   (an export draws what the reader sees);
// - and, only when the caller can act on a click (`onVisibilityToggle`, never
//   an export), the controls: an eye on the hovered or focused value, the hint
//   line under the legend, the closed eye a hidden value keeps at rest,
//   `Show all · N hidden`, a collapsed group pill's closed eye and hidden
//   count (#3045), and the strips' hover list and click.
//
// Every control carries `data-export-ignore`. None is drawn at rest except the
// closed eyes and `Show all`, which are state.

import type { PaletteColors } from '../palettes';
import { FONT_FAMILY } from '../fonts';
import { CHIP_H, drawChip } from '../utils/legend-pin';
import type { TagGroup } from '../utils/tag-groups';
import { tagAttrKey } from '../utils/tag-groups';
import type {
  D3Sel,
  LegendGroupData,
  LegendLayout,
} from '../utils/legend-types';
import {
  EYE_CLOSED_PATH,
  EYE_OPEN_PATH,
  LEGEND_ENTRY_FONT_SIZE,
  LEGEND_HEIGHT,
  LEGEND_PILL_FONT_SIZE,
  LEGEND_PILL_PAD,
  LEGEND_PILL_TOGGLE_CLASS,
  measureLegendText,
} from '../utils/legend-constants';

/** The hidden set as the share link's `htv` carries it: lower-case group
 *  name → lower-case values. */
export type HiddenSet = Map<string, Set<string>>;

/** The eye glyph's drawn size; the path is authored in a 14 px box. */
const EYE_SIZE = 10;
const EYE_SCALE = EYE_SIZE / 14;
/** Gap from the end of a value's label to its eye. */
const EYE_GAP = 3;
/** The eye's hit square for a pointer, and for a finger (the mockup's 28). */
const EYE_HIT_MOUSE = 18;
const EYE_HIT_TOUCH = 28;
/** A hollow swatch: the dot's radius and ring. */
const HOLLOW_R = 3.4;
const HOLLOW_STROKE = 1.4;
/** A hidden value's label. */
const HIDDEN_LABEL_OPACITY = 0.55;
/** A collapsed pill's closed eye (#3045): gap from the name, gap to the
 *  count. The pill's own right padding follows the count. */
const PILL_EYE_GAP = 4;
const PILL_COUNT_GAP = 3;

/** What a collapsed pill shows after its name: how many values are hidden. */
const pillCountText = (n: number): string => String(n);

/**
 * The width each collapsed group pill grows by to carry its closed eye and
 * hidden count (#3045), by lower-case group name: every group with something
 * hidden. The layout reads it for collapsed pills only, so the active group's
 * capsule is untouched, and one config serves every group a click can make
 * active (the legend's reserved height). For the layout's `pillAddonWidths`;
 * the caller passes it only when it draws the controls (`onToggle`), as the
 * active group's closed eyes are.
 */
export function pillHiddenAddons(hidden: HiddenSet): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [group, values] of hidden) {
    if (values.size === 0) continue;
    out[group] =
      PILL_EYE_GAP +
      EYE_SIZE +
      PILL_COUNT_GAP +
      measureLegendText(pillCountText(values.size), LEGEND_PILL_FONT_SIZE);
  }
  return out;
}

/** Between the legend and a `Show all` beside it. */
const SHOW_ALL_GAP = 10;
/** The row `Show all` takes under a legend with no room beside it. */
export const SHOW_ALL_ROW_H = 20;
const SHOW_ALL_TEXT = 'Show all';
const showAllCountText = (messages: number): string =>
  ` \u00b7 ${messages} hidden`;

/** What `Show all · N hidden` adds to the legend's width when beside it. */
export function showAllWidth(messages: number): number {
  return (
    SHOW_ALL_GAP +
    measureLegendText(SHOW_ALL_TEXT, LEGEND_ENTRY_FONT_SIZE) +
    measureLegendText(showAllCountText(messages), LEGEND_ENTRY_FONT_SIZE)
  );
}

/** Whether `Show all` fits beside a legend laid out in `width`. */
export function showAllFitsBeside(
  layout: LegendLayout,
  messages: number,
  width: number
): boolean {
  const items = layout.rows.flatMap((r) => r.items);
  const right = Math.max(0, ...items.map((it) => it.x + it.width));
  return right + showAllWidth(messages) <= width;
}

/**
 * `groups` with room after every hidden value for its closed eye, so the eye
 * never covers the next value's dot: the entry's trail then follows the eye.
 * The caller passes it only when it draws the controls (`onToggle`).
 */
export function withEyeRoom(
  groups: readonly LegendGroupData[],
  hidden: HiddenSet
): LegendGroupData[] {
  return groups.map((g) => {
    const values = hidden.get(g.name.trim().toLowerCase());
    if (!values) return g;
    return {
      ...g,
      entries: g.entries.map((e) =>
        values.has(e.value.trim().toLowerCase())
          ? { ...e, addonWidth: EYE_GAP + EYE_SIZE }
          : e
      ),
    };
  });
}

/**
 * The reader's hidden set keyed by each group's own name, whatever name or
 * alias the caller used (#2962). Only string values are read, as the renderer
 * reads them, so a hand-edited link never throws.
 */
export function canonicalHidden(
  groups: readonly TagGroup[],
  hidden: ReadonlyMap<string, ReadonlySet<string>> | undefined
): HiddenSet {
  const out: HiddenSet = new Map();
  if (!hidden) return out;
  for (const group of groups) {
    const names = [group.name, group.alias]
      .filter((n): n is string => !!n)
      .map((n) => n.trim().toLowerCase());
    const values = new Set<string>();
    for (const [k, vs] of hidden) {
      if (typeof k !== 'string' || !names.includes(k.trim().toLowerCase()))
        continue;
      for (const v of vs as Iterable<unknown>)
        if (typeof v === 'string') values.add(v.trim().toLowerCase());
    }
    if (values.size > 0) out.set(group.name.trim().toLowerCase(), values);
  }
  return out;
}

function copyHidden(hidden: HiddenSet): HiddenSet {
  return new Map([...hidden].map(([k, vs]) => [k, new Set(vs)]));
}

/** `hidden` with one value hidden, or shown again if it was hidden. */
export function toggleHidden(
  hidden: HiddenSet,
  group: string,
  value: string
): HiddenSet {
  const next = copyHidden(hidden);
  const g = group.trim().toLowerCase();
  const v = value.trim().toLowerCase();
  const values = next.get(g) ?? new Set<string>();
  if (values.has(v)) values.delete(v);
  else values.add(v);
  if (values.size > 0) next.set(g, values);
  else next.delete(g);
  return next;
}

/** `hidden` without the `group:value` keys a strip holds. */
export function showHiddenKeys(
  hidden: HiddenSet,
  keys: readonly string[]
): HiddenSet {
  const next = copyHidden(hidden);
  for (const key of keys) {
    const at = key.indexOf(':');
    if (at < 0) continue;
    const g = key.slice(0, at);
    const values = next.get(g);
    if (!values) continue;
    values.delete(key.slice(at + 1));
    if (values.size === 0) next.delete(g);
  }
  return next;
}

/** `hidden` with every value of `group` but `value` hidden: Alt-click on an
 *  eye (#2963). On a second Alt-click, when it already is the only one shown,
 *  the group is shown again, as a layer panel's solo is. */
export function soloHidden(
  hidden: HiddenSet,
  group: string,
  value: string,
  allValues: readonly string[]
): HiddenSet {
  const next = copyHidden(hidden);
  const g = group.trim().toLowerCase();
  const v = value.trim().toLowerCase();
  const others = allValues
    .map((x) => x.trim().toLowerCase())
    .filter((x) => x !== v);
  const now = next.get(g) ?? new Set<string>();
  const alone = !now.has(v) && others.every((o) => now.has(o));
  if (alone || others.length === 0) next.delete(g);
  else next.set(g, new Set(others));
  return next;
}

/** The hint line's copy for one value (#2962, #2963): what a click keeps lit
 *  and what the eye puts away. `noun` is the chart's word for its marks. */
export function hideHint(
  value: string,
  count: number,
  isHidden: boolean,
  noun = 'message'
): string {
  const n = `${count} ${noun}${count === 1 ? '' : 's'}`;
  const them = count === 1 ? 'it' : 'them';
  return isHidden
    ? `${value} \u00b7 ${n} hidden. Click the eye to show ${them}.`
    : `${value} \u00b7 ${n}. Click to keep ${them} lit, click the eye to put ${them} away.`;
}

// ── Focus across a redraw ────────────────────────────────────

/**
 * The control a key press acted on, waiting for the redraw that follows: the
 * caller re-renders on `onVisibilityToggle`, which removes the focused element
 * and drops focus to the page. The next legend drawn in the same host hands
 * focus back, as `legend-d3.ts` does for a group pill.
 */
let pendingFocus: { host: Element; id: string } | null = null;

/** The element that outlives a redraw: the parent of the outermost `<svg>`. */
function hostOf(el: Element): Element | null {
  let svg = el.closest('svg');
  let outer = svg?.parentElement?.closest('svg');
  while (outer) {
    svg = outer;
    outer = svg.parentElement?.closest('svg');
  }
  return svg?.parentElement ?? null;
}

/**
 * Hands focus back to the control a key press acted on, once the redraw that
 * followed has drawn it again. Called LAST in a render: the chart frame
 * re-parents the legend, which would drop focus again.
 */
export function restoreHideFocus(svgEl: Element): void {
  const pending = pendingFocus;
  if (!pending?.host.contains(svgEl)) return;
  const doc = svgEl.ownerDocument;
  const active = doc.activeElement;
  // Focus is lost when it is on the page, or on the element the redraw took.
  if (active && active !== doc.body && active.isConnected) return;
  for (const el of svgEl.querySelectorAll<SVGElement>('[data-hide-focus]')) {
    if (el.getAttribute('data-hide-focus') === pending.id) {
      pendingFocus = null;
      el.focus();
      return;
    }
  }
}

/** A control: focusable, named, pressed or not, Enter and Space as a click. */
export function asButton(
  el: D3Sel,
  label: string,
  focusId: string,
  act: (alt: boolean) => void,
  pressed?: boolean
): void {
  el.attr('role', 'button')
    .attr('tabindex', '0')
    .attr('aria-label', label)
    .attr('data-hide-focus', focusId)
    .style('cursor', 'pointer')
    .on('click', (event: Event) => {
      event.stopPropagation();
      act((event as MouseEvent).altKey);
    })
    .on('keydown.hide', (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      const node = event.currentTarget as Element;
      const host = hostOf(node);
      pendingFocus = host ? { host, id: focusId } : null;
      act(event.altKey);
    });
  if (pressed !== undefined)
    el.attr('aria-pressed', pressed ? 'true' : 'false');
}

// ── The legend ───────────────────────────────────────────────

export interface LegendHideOptions {
  /** The SVG's root, for the strips and a tap elsewhere. */
  svg: D3Sel;
  /** The `<g>` the legend was drawn into. */
  legendG: D3Sel;
  layout: LegendLayout;
  groups: readonly TagGroup[];
  activeGroup: string | null;
  hidden: HiddenSet;
  /** Messages each value of the active group is drawn with, by lower-case
   *  value, hidden ones included. */
  counts: ReadonlyMap<string, number>;
  /** Messages hidden by tag value. */
  hiddenMessages: number;
  /** The width the legend was laid out in. */
  width: number;
  /** The caller kept a row (`SHOW_ALL_ROW_H`) under the legend for
   *  `Show all`, which may not fit beside it. */
  showAllRow: boolean;
  palette: PaletteColors;
  /** The chart's word for what a value colours; default `message`. */
  noun?: string;
  /** The caller acts on a click: draw and wire the controls. */
  onToggle?: (next: HiddenSet) => void;
}

/**
 * Draws a hidden value's entry as hidden, and, when `onToggle` is given, the
 * legend's eyes, hint line and `Show all` (#2962).
 */
export function decorateLegendForHiding(opts: LegendHideOptions): void {
  const { svg, legendG, layout, groups, activeGroup, hidden, palette } = opts;
  const group = activeGroup
    ? groups.find((g) => g.name.toLowerCase() === activeGroup.toLowerCase())
    : undefined;
  const hiddenHere = group
    ? (hidden.get(group.name.trim().toLowerCase()) ?? new Set<string>())
    : new Set<string>();
  const capsule = group
    ? legendG.select<SVGGElement>(
        `[data-legend-group="${tagAttrKey(group.name)}"]`
      )
    : null;
  const entries: { el: SVGGElement; value: string }[] = [];
  capsule
    ?.selectAll<SVGGElement, unknown>('[data-legend-entry]')
    .each(function () {
      entries.push({
        el: this,
        value: this.getAttribute('data-series-name') ?? '',
      });
    });

  // A hidden value's entry, in every render: hollow swatch, muted label.
  for (const { el, value } of entries) {
    if (!hiddenHere.has(value.toLowerCase())) continue;
    el.setAttribute('data-legend-hidden', 'true');
    const dot = el.querySelector('circle');
    if (dot) {
      const color = dot.getAttribute('fill') ?? palette.textMuted;
      dot.setAttribute('r', String(HOLLOW_R));
      dot.setAttribute('fill', palette.bg);
      dot.setAttribute('stroke', color);
      dot.setAttribute('stroke-width', String(HOLLOW_STROKE));
    }
    el.querySelector('text')?.setAttribute(
      'opacity',
      String(HIDDEN_LABEL_OPACITY)
    );
  }

  const onToggle = opts.onToggle;
  if (!onToggle) return;

  // Above everything in the legend, so a neighbour's dot never paints over
  // an eye that reaches into the gap after its label. In the legend's own
  // root, whose frame the layout's coordinates are in.
  const root = legendG.select<SVGGElement>('.dgmo-legend');
  const overlay = (root.empty() ? legendG : root)
    .append('g')
    .attr('class', 'sequence-legend-hide')
    .attr('data-export-ignore', 'true');
  const hint = drawChip(overlay, 'sequence-legend-hint', palette);
  const showAllBelow =
    hidden.size > 0 &&
    (opts.showAllRow ||
      !showAllFitsBeside(layout, opts.hiddenMessages, opts.width));
  const hintY =
    layout.height + (showAllBelow ? SHOW_ALL_ROW_H : 0) + CHIP_H / 2 + 4;

  if (group && capsule && !capsule.empty()) {
    const offset = translateOf(capsule.node()!);
    const eyes: {
      entry: SVGGElement;
      eye: SVGGElement;
      hide: () => void;
    }[] = [];
    let touchArmed: SVGGElement | null = null;

    entries.forEach(({ el, value }, i) => {
      const isHidden = hiddenHere.has(value.toLowerCase());
      const text = el.querySelector('text');
      const label = text?.textContent ?? value;
      const textX = Number(text?.getAttribute('x') ?? 0);
      const eyeX =
        offset.x +
        textX +
        measureLegendText(label, LEGEND_ENTRY_FONT_SIZE) +
        EYE_GAP;
      // The entry's own row: a long group wraps inside its capsule.
      const eyeCy =
        offset.y + Number(text?.getAttribute('y') ?? LEGEND_HEIGHT / 2);
      const count = opts.counts.get(value.toLowerCase()) ?? 0;
      const hintText = hideHint(value, count, isHidden, opts.noun);

      const eye = overlay
        .append('g')
        .attr('class', `sequence-legend-eye${isHidden ? ' is-hidden' : ''}`)
        .attr('data-legend-eye', value.toLowerCase())
        .attr('data-export-ignore', 'true');
      // A hidden value keeps its closed eye at rest: that is state.
      if (!isHidden) eye.style('display', 'none');
      const hit = eye
        .append('rect')
        .attr('class', 'sequence-legend-eye-hit')
        .attr('fill', 'transparent')
        .attr('pointer-events', 'all');
      const sizeHit = (side: number): void => {
        hit
          .attr('x', eyeX + EYE_SIZE / 2 - side / 2)
          .attr('y', eyeCy - side / 2)
          .attr('width', side)
          .attr('height', side)
          .attr('rx', 4);
      };
      sizeHit(EYE_HIT_MOUSE);
      // The ground under the glyph, so the next value's dot does not show
      // through an eye that reaches it.
      eye
        .append('rect')
        .attr('x', eyeX - 1)
        .attr('y', eyeCy - EYE_SIZE / 2 - 1)
        .attr('width', EYE_SIZE + 2)
        .attr('height', EYE_SIZE + 2)
        .attr('rx', 2)
        .attr('fill', palette.bg)
        .attr('pointer-events', 'none');
      eye
        .append('path')
        .attr('d', isHidden ? EYE_CLOSED_PATH : EYE_OPEN_PATH)
        .attr(
          'transform',
          `translate(${eyeX}, ${eyeCy - EYE_SIZE / 2}) scale(${EYE_SCALE})`
        )
        .attr('fill', 'none')
        .attr('stroke', isHidden ? palette.textMuted : palette.text)
        .attr('stroke-width', 1.4)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round')
        .attr('pointer-events', 'none');
      asButton(
        eye,
        `${isHidden ? 'Show' : 'Hide'} ${value}`,
        `eye:${group.name.toLowerCase()}:${value.toLowerCase()}`,
        (alt) =>
          onToggle(
            alt
              ? soloHidden(
                  hidden,
                  group.name,
                  value,
                  entries.map((e) => e.value)
                )
              : toggleHidden(hidden, group.name, value)
          ),
        isHidden
      );
      const eyeNode = eye.node() as SVGGElement;

      const show = (): void => {
        eye.style('display', null);
        hint.set(hintText, offset.x, hintY);
      };
      const hide = (): void => {
        if (!isHidden) eye.style('display', 'none');
        sizeHit(EYE_HIT_MOUSE);
        hint.g.style('display', 'none');
      };
      eyes.push({ entry: el, eye: eyeNode, hide });
      // By nodeType, not `instanceof Node`: the page may be another realm.
      const within = (target: EventTarget | null): boolean => {
        const node = target as Node | null;
        return (
          typeof node?.nodeType === 'number' &&
          (el.contains(node) || eyeNode.contains(node))
        );
      };

      // The value: Tab reaches it, focus shows its eye and the hint.
      capsule
        .select<SVGGElement>(() => el)
        .attr('tabindex', '0')
        .attr('aria-label', hintText)
        .attr('data-hide-focus', `entry:${value.toLowerCase()}`)
        .on('mouseenter.hide', show)
        .on('mouseleave.hide', (event: MouseEvent) => {
          if (!within(event.relatedTarget) && touchArmed !== el) hide();
        })
        .on('focus.hide', show)
        .on('blur.hide', (event: FocusEvent) => {
          if (!within(event.relatedTarget)) hide();
        })
        .on('pointerdown.hide', (event: PointerEvent) => {
          if (event.pointerType !== 'touch') return;
          // First tap: the eye, with a finger-sized target, and the hint.
          touchArmed = el;
          sizeHit(EYE_HIT_TOUCH);
          show();
        })
        .on('keydown.hide', (event: KeyboardEvent) => {
          // Tab goes from a value to its eye, then to the next value.
          if (event.key !== 'Tab' || event.shiftKey) return;
          event.preventDefault();
          show();
          eyeNode.focus();
        });
      eye
        .on('mouseleave.hide', (event: MouseEvent) => {
          if (!within(event.relatedTarget) && touchArmed !== el) hide();
        })
        .on('focus.hide', show)
        .on('blur.hide', (event: FocusEvent) => {
          if (!within(event.relatedTarget)) hide();
        })
        .on('keydown.tab', (event: KeyboardEvent) => {
          if (event.key !== 'Tab') return;
          if (event.shiftKey) {
            event.preventDefault();
            el.focus();
            return;
          }
          const next = entries[i + 1];
          if (!next) return;
          event.preventDefault();
          next.el.focus();
        });
    });

    // A tap anywhere else takes the eye away again.
    svg.on('pointerdown.hide', (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !touchArmed) return;
      const armed = eyes.find((e) => e.entry === touchArmed);
      const target = event.target as Node | null;
      if (
        armed &&
        target &&
        (armed.entry.contains(target) || armed.eye.contains(target))
      )
        return;
      touchArmed = null;
      for (const e of eyes) e.hide();
    });
  }

  // A collapsed pill with hidden values: a closed eye and the count, in the
  // room the layout left after its name (#3045). The pill keeps its click.
  for (const pill of layout.pills) {
    const addon = pill.addonWidth ?? 0;
    const values = hidden.get(pill.groupName.trim().toLowerCase());
    if (addon <= 0 || !values || values.size === 0) continue;
    const pillG = legendG
      .selectAll<SVGGElement, unknown>(
        `[data-legend-group="${tagAttrKey(pill.groupName)}"]`
      )
      .filter(function () {
        return !this.querySelector('[data-legend-entry]');
      });
    if (pillG.empty()) continue;
    const at = translateOf(pillG.node()!);
    const nameRight = at.x + pill.width - addon - LEGEND_PILL_PAD / 2;
    const eyeX = nameRight + PILL_EYE_GAP;
    const cy = at.y + pill.height / 2;
    const badge = overlay
      .append('g')
      .attr('class', 'sequence-legend-pill-hidden')
      .attr('data-legend-pill-hidden', tagAttrKey(pill.groupName))
      .attr('data-export-ignore', 'true')
      .attr('pointer-events', 'none');
    badge
      .append('path')
      .attr('d', EYE_CLOSED_PATH)
      .attr(
        'transform',
        `translate(${eyeX}, ${cy - EYE_SIZE / 2}) scale(${EYE_SCALE})`
      )
      .attr('fill', 'none')
      .attr('stroke', palette.textMuted)
      .attr('stroke-width', 1.4)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round');
    badge
      .append('text')
      .attr('x', eyeX + EYE_SIZE + PILL_COUNT_GAP)
      .attr('y', cy)
      .attr('dominant-baseline', 'central')
      .attr('font-size', LEGEND_PILL_FONT_SIZE)
      .attr('font-family', FONT_FAMILY)
      .attr('fill', palette.textMuted)
      .text(pillCountText(values.size));
    // The pill's own name stays its label: a key press finds it again by it.
    pillG
      .select(`.${LEGEND_PILL_TOGGLE_CLASS}`)
      .attr(
        'aria-description',
        `${values.size} value${values.size === 1 ? '' : 's'} hidden`
      );
  }

  // `Show all · N hidden`, at the end of the legend, or on a row under it when
  // the legend leaves no room, while anything is hidden.
  if (hidden.size > 0) {
    const items = layout.rows.flatMap((r) => r.items);
    const last = layout.rows[layout.rows.length - 1];
    const right = Math.max(0, ...items.map((it) => it.x + it.width));
    const left = Math.min(...items.map((it) => it.x));
    const cy = showAllBelow
      ? layout.height + SHOW_ALL_ROW_H / 2
      : (last?.y ?? 0) + LEGEND_HEIGHT / 2;
    const link = overlay
      .append('g')
      .attr('class', 'sequence-legend-show-all')
      .attr('data-export-ignore', 'true');
    const textW = showAllWidth(opts.hiddenMessages) - SHOW_ALL_GAP;
    // Under a legend set to the right, it ends where the legend's room does.
    const x = showAllBelow
      ? Math.max(0, Math.min(left + SHOW_ALL_GAP, opts.width - textW))
      : right + SHOW_ALL_GAP;
    link
      .append('rect')
      .attr('x', x - 4)
      .attr('y', cy - SHOW_ALL_ROW_H / 2)
      .attr('width', textW + 8)
      .attr('height', SHOW_ALL_ROW_H)
      .attr('fill', 'transparent');
    const t = link
      .append('text')
      .attr('x', x)
      .attr('y', cy)
      .attr('dominant-baseline', 'central')
      .attr('font-size', LEGEND_ENTRY_FONT_SIZE)
      .attr('font-family', FONT_FAMILY)
      .attr('pointer-events', 'none');
    t.append('tspan')
      .attr('class', 'sequence-legend-show-all-link')
      .attr('fill', palette.primary)
      .text(SHOW_ALL_TEXT);
    t.append('tspan')
      .attr('fill', palette.textMuted)
      .text(showAllCountText(opts.hiddenMessages));
    asButton(link, `Show all, ${opts.hiddenMessages} hidden`, 'show-all', () =>
      onToggle(new Map())
    );
  }
}

// ── The strips ───────────────────────────────────────────────

/**
 * The strips' hover list and, when `onToggle` is given, their click (#2962).
 * A strip lists what it holds on a chip above it while hovered or focused;
 * a click or Enter shows its values again. Preview only.
 */
export function wireHiddenStrips(
  svg: D3Sel,
  hidden: HiddenSet,
  palette: PaletteColors,
  onToggle?: (next: HiddenSet) => void
): void {
  const strips = svg.selectAll<SVGGElement, unknown>('.hidden-strip');
  if (strips.empty()) return;
  const tip = drawChip(svg, 'hidden-strip-tip', palette);
  for (const strip of strips.nodes()) {
    const holds = strip.getAttribute('data-hidden-holds') ?? '';
    const row = strip.querySelector('.hidden-strip-row');
    const x = Number(row?.getAttribute('x') ?? 0);
    const y = Number(row?.getAttribute('y') ?? 0);
    const show = (): void => tip.set(holds, x, y - CHIP_H);
    const hide = (): void => {
      tip.g.style('display', 'none');
    };
    const sel = svg.select<SVGGElement>(() => strip);
    sel
      .on('mouseenter.hide', show)
      .on('mouseleave.hide', hide)
      .on('focus.hide', show)
      .on('blur.hide', hide);
    if (!onToggle) continue;
    const keys = (strip.getAttribute('data-hidden-values') ?? '')
      .split('|')
      .filter(Boolean);
    asButton(
      sel,
      `Show again: ${holds}`,
      `strip:${strip.getAttribute('data-hidden-strip') ?? ''}`,
      () => onToggle(showHiddenKeys(hidden, keys))
    );
  }
  // The tip is drawn last, over everything.
  tip.g.raise();
}

// ── Helpers ──────────────────────────────────────────────────

function translateOf(el: Element): { x: number; y: number } {
  const m = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/.exec(
    el.getAttribute('transform') ?? ''
  );
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
}
