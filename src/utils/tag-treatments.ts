// ============================================================
// Tag treatments beyond sequence (#2965): the one place a chart that draws
// `bold`, `faded`, `struck` or `dashed` on a tag value gets its parse rules,
// its per-node lookup and its drawing helpers. Sequence (#2964) predates it
// and keeps its own constants.
//
// A treatment draws only while its tag group is the ACTIVE one: the lookup goes
// through `resolveTagValue`, which answers nothing without an active group.
// ============================================================

import { resolveTagValue, tagAttrKey } from './tag-groups';
import type { TagGroup, TagTreatment } from './tag-groups';
import { measureText } from './text-measure';

/** A `faded` shape draws at this opacity (the same as a faded sequence message). */
export const FADED_TREATMENT_OPACITY = 0.45;
/** A `bold` border is this many times the plain stroke width. */
export const BOLD_STROKE_SCALE = 2;
/** The dash pattern of a `dashed` border. */
export const DASHED_TREATMENT_DASH = '5 3';
/**
 * A `struck` label's line is this fraction of its font size thick, and never
 * under {@link STRUCK_LINE_MIN_WIDTH}. A `text-decoration` strike is about 1px
 * and all but vanished under `faded` (#3228), so the strike is its own line.
 */
export const STRUCK_LINE_WIDTH_RATIO = 0.125;
export const STRUCK_LINE_MIN_WIDTH = 1.5;
/** The strike sits this many em above the alphabetic baseline (mid x-height). */
const STRUCK_LINE_RISE_EM = 0.28;
/** How far a `central` baseline sits above the alphabetic one, in em (Inter). */
const CENTRAL_BASELINE_RISE_EM = 0.36;
/** Marks the strike line so `fadeChildren` leaves it at full strength. */
export const STRUCK_LINE_ATTR = 'data-struck-line';

/** What one chart accepts, and why it refuses the rest. */
export interface TreatmentRules {
  readonly accepted: ReadonlySet<TagTreatment>;
  readonly refusal: (t: TagTreatment) => string;
}

/**
 * Build a chart's rules: `accepted` words are drawn, every other word is peeled
 * and warns `'<word>' is not drawn in <chart>: <reason>`.
 */
export function treatmentRules(
  chart: string,
  accepted: readonly TagTreatment[],
  reasons: Partial<Record<TagTreatment, string>>
): TreatmentRules {
  return {
    accepted: new Set(accepted),
    refusal: (t) =>
      `'${t}' is not drawn in ${chart}: ${reasons[t] ?? 'it clashes with a line style the chart already uses'}`,
  };
}

/** The treatments in force on one mark. All false unless its group is active. */
export interface DrawnTreatments {
  readonly bold: boolean;
  readonly faded: boolean;
  readonly struck: boolean;
  readonly dashed: boolean;
  /** True when any one is on. */
  readonly any: boolean;
}

const NONE: DrawnTreatments = {
  bold: false,
  faded: false,
  struck: false,
  dashed: false,
  any: false,
};

export function drawnTreatments(
  list: readonly TagTreatment[] | undefined
): DrawnTreatments {
  if (!list || list.length === 0) return NONE;
  return {
    bold: list.includes('bold'),
    faded: list.includes('faded'),
    struck: list.includes('struck'),
    dashed: list.includes('dashed'),
    any: true,
  };
}

/**
 * The treatments the ACTIVE tag group gives a mark through its metadata.
 * Nothing when no group is active, the mark has no value, or the value
 * carries none — so a treatment never draws under another group's colours.
 */
export function treatmentsFor(
  metadata: Readonly<Record<string, string>> | undefined,
  tagGroups: readonly TagGroup[],
  activeGroupName: string | null,
  isContainer?: boolean
): DrawnTreatments {
  if (!activeGroupName || !metadata) return NONE;
  const value = resolveTagValue(
    { ...metadata },
    [...tagGroups],
    activeGroupName,
    isContainer
  );
  if (!value) return NONE;
  const group = tagGroups.find(
    (g) => tagAttrKey(g.name) === tagAttrKey(activeGroupName)
  );
  const entry = group?.entries.find(
    (e) => e.value.toLowerCase() === value.toLowerCase()
  );
  return drawnTreatments(entry?.treatments);
}

/** Minimal slice of a d3 selection / DOM node the helpers touch. */
type NodeLike = { node(): Element | null };

/**
 * Draw `faded` on a mark by fading its CHILDREN, never the mark itself.
 * The legend hover dims the mark with a CSS `opacity` (0.4), which beats an
 * `opacity` attribute on the same element, so a faded mark dimmed would draw at
 * 0.4 against its lit 0.45 and the dim would not read. Nested, the two
 * multiply: a dimmed faded mark is plainly fainter than a lit one.
 */
export function fadeChildren(mark: NodeLike): void {
  const el = mark.node();
  if (!el) return;
  for (const child of Array.from(el.children)) {
    if (child.hasAttribute(STRUCK_LINE_ATTR)) continue;
    const prior = Number(child.getAttribute('opacity') ?? '1');
    child.setAttribute(
      'opacity',
      String(
        +(FADED_TREATMENT_OPACITY * (Number.isNaN(prior) ? 1 : prior)).toFixed(
          3
        )
      )
    );
  }
}

/** A bold stroke: the plain width times {@link BOLD_STROKE_SCALE}. */
export function boldStrokeWidth(plain: number): number {
  return plain * BOLD_STROKE_SCALE;
}

/**
 * Bold a label's `<text>` when asked, and strike it through (#3228). The
 * strike is a `<line>` drawn just after the text, over its measured width,
 * {@link STRUCK_LINE_WIDTH_RATIO} of the font size thick, in the text's fill.
 * `fadeChildren` skips it, so a `struck faded` label keeps a full-strength
 * strike over its dimmed words. Call it before `fadeChildren`, and after the
 * text is written. A `dy` on the text moves the strike with it (#3346), and a
 * label wrapped into `<tspan>`s that each carry a `y` gets one strike per
 * line. A text with no numeric `font-size`, `x` and `y` cannot be measured
 * and keeps the `text-decoration` strike instead.
 */
export function styleLabel(
  text: NodeLike,
  t: Pick<DrawnTreatments, 'bold' | 'struck'>
): void {
  const el = text.node();
  if (!el) return;
  if (t.bold) el.setAttribute('font-weight', 'bold');
  if (t.struck) strikeThrough(el);
}

function strikeThrough(el: Element): void {
  const num = (e: Element, name: string): number =>
    Number.parseFloat(e.getAttribute(name) ?? '');
  const fontSize = num(el, 'font-size');
  const x = num(el, 'x');
  const y = num(el, 'y');
  if (![fontSize, x, y].every(Number.isFinite) || !el.parentNode) {
    el.setAttribute('text-decoration', 'line-through');
    return;
  }
  // `dy` in ems or user units, as the charts write it ('0.35em').
  const shift = (e: Element): number => {
    const dy = e.getAttribute('dy')?.trim() ?? '';
    const v = Number.parseFloat(dy);
    if (!Number.isFinite(v)) return 0;
    return dy.endsWith('em') ? v * fontSize : v;
  };
  // A wrapped label: each `<tspan>` with its own `y` is a line of its own.
  const rows = Array.from(el.children).filter(
    (c) => c.localName === 'tspan' && Number.isFinite(num(c, 'y'))
  );
  const runs =
    rows.length > 0
      ? rows.map((r) => ({
          label: r.textContent ?? '',
          x: Number.isFinite(num(r, 'x')) ? num(r, 'x') : x,
          y: num(r, 'y') + shift(r),
        }))
      : [{ label: drawnText(el), x, y: y + shift(el) }];
  const weight = el.getAttribute('font-weight') ?? '';
  const bold = weight === 'bold' || Number(weight) >= 600;
  const anchor = el.getAttribute('text-anchor');
  const baseline = el.getAttribute('dominant-baseline');
  const central = baseline === 'central' || baseline === 'middle';
  const rise =
    fontSize *
    (central
      ? CENTRAL_BASELINE_RISE_EM - STRUCK_LINE_RISE_EM
      : -STRUCK_LINE_RISE_EM);
  const round = (n: number): string => String(+n.toFixed(2));
  const transform = el.getAttribute('transform');
  let after: Element = el;
  for (const run of runs) {
    if (run.label.trim() === '') continue;
    const width = measureText(run.label, fontSize, { bold });
    const x1 =
      anchor === 'middle'
        ? run.x - width / 2
        : anchor === 'end'
          ? run.x - width
          : run.x;
    const lineY = run.y + rise;
    const line = el.ownerDocument.createElementNS(
      'http://www.w3.org/2000/svg',
      'line'
    );
    line.setAttribute('x1', round(x1));
    line.setAttribute('x2', round(x1 + width));
    line.setAttribute('y1', round(lineY));
    line.setAttribute('y2', round(lineY));
    line.setAttribute('stroke', el.getAttribute('fill') ?? 'currentColor');
    line.setAttribute(
      'stroke-width',
      round(Math.max(STRUCK_LINE_MIN_WIDTH, fontSize * STRUCK_LINE_WIDTH_RATIO))
    );
    if (transform) line.setAttribute('transform', transform);
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('pointer-events', 'none');
    line.setAttribute(STRUCK_LINE_ATTR, '');
    el.parentNode.insertBefore(line, after.nextSibling);
    after = line;
  }
}

/** The words a `<text>` draws: its text, less a hover `<title>`'s. */
function drawnText(el: Element): string {
  let out = '';
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === 3) out += c.textContent ?? '';
    else if (c.nodeType === 1 && (c as Element).localName !== 'title')
      out += drawnText(c as Element);
  }
  return out;
}
