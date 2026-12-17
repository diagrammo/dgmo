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

/** A `faded` shape draws at this opacity (the same as a faded sequence message). */
export const FADED_TREATMENT_OPACITY = 0.45;
/** A `bold` border is this many times the plain stroke width. */
export const BOLD_STROKE_SCALE = 2;
/** The dash pattern of a `dashed` border. */
export const DASHED_TREATMENT_DASH = '5 3';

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

/** Strike a label's `<text>` elements through; bold them when asked. */
export function styleLabel(
  text: NodeLike,
  t: Pick<DrawnTreatments, 'bold' | 'struck'>
): void {
  const el = text.node();
  if (!el) return;
  if (t.bold) el.setAttribute('font-weight', 'bold');
  if (t.struck) el.setAttribute('text-decoration', 'line-through');
}
