// ============================================================
// Sequence Diagram SVG Renderer
// ============================================================

import { growChartFrame } from '../utils/chart-frame';
import { frameAlign } from '../utils/chart-frame-parse';
import { tagAttrKey, keepUsedTagValues } from '../utils/tag-groups';
import { fillModeFromOptions } from '../utils/parsing';
import * as d3Selection from 'd3-selection';
import type { PaletteColors } from '../palettes';
import {
  contrastText,
  mix,
  shapeFill,
  themeBaseBg,
} from '../palettes/color-utils';
import {
  parseInlineMarkdown,
  truncateBareUrl,
  renderInlineText,
} from '../utils/inline-markdown';
export { parseInlineMarkdown, truncateBareUrl };
import { FONT_FAMILY } from '../fonts';
import type {
  ParsedSequenceDgmo,
  ParticipantId,
  SequenceElement,
  SequenceGroup,
  SequenceMessage,
  SequenceNote,
  SequenceParticipant,
  SequenceSection,
  SequenceBlock,
} from './parser';
import {
  isSequenceBlock,
  isSequenceSection,
  isSequenceNote,
  resolveSequenceHighlight,
} from './parser';
import { storyGround } from '../utils/emphasis';
import {
  PARTICIPANT_BOX_HEIGHT,
  participantShape,
  type ParticipantShape,
} from './participant-shapes';
import {
  applyCollapseProjection,
  collapsedGroupId,
  collapsedSequenceBlockLinesFromSource,
  collapsedSequenceNoteLinesFromSource,
  foldsWithPicks,
  isCollapsibleGroup,
  pickedSequenceArm,
  sequenceBlockArms,
} from './collapse';
import type { CollapsedView, SequenceBlockArm } from './collapse';
import { planSequenceFit } from './fit-width';
import {
  wrapDescriptionLines,
  type WrappedDescLine,
} from '../utils/wrapped-desc';
import {
  measureText,
  truncateText,
  wrapTextToWidth,
} from '../utils/text-measure';
import {
  ARROWHEAD_HEIGHT,
  ARROWHEAD_WIDTH,
  EDGE_DASH,
  HAIRLINE_DASH,
  NODE_STROKE_WIDTH,
} from '../utils/visual-conventions';
import { collapseBarHeight, renderCollapseBar } from '../utils/card';
import {
  appendBranchPickControl,
  appendHoverChevron,
  appendHoverOutline,
  HOVER_ITEM_ATTR,
  HOVER_SHIFT_CLASS,
  HOVER_UNDERLINE_CLASS,
} from '../utils/hover-control';
import { resolveSequenceTags } from './tag-resolution';
import {
  canonicalHidden,
  decorateLegendForHiding,
  pillHiddenAddons,
  restoreHideFocus,
  wireHiddenStrips,
  withEyeRoom,
  SHOW_ALL_ROW_H,
  showAllFitsBeside,
  showAllWidth,
  type HiddenSet,
} from './legend-hide';
import { decorateFit } from './fit-chip';
import { decorateView } from './view-chip';
import { resolveSequenceView, sequenceViewChanged } from './views';
import type { ResolvedTagMap } from './tag-resolution';
import type { TagGroup, TagTreatment } from '../utils/tag-groups';
import { resolveActiveTagGroup } from '../utils/tag-groups';
import {
  computeLegendLayout,
  getMaxLegendReservedHeight,
  getLegendExtent,
} from '../utils/legend-layout';
import { legendSuppressed, legendInlineRequested } from '../utils/parsing';
import {
  layoutInlineHeader,
  type InlineHeaderGeometry,
} from '../utils/inline-header';
import { renderIntegratedLegend } from '../utils/legend-integration';
import { legendChromeColors, legendInkBottom } from '../utils/legend-constants';
import type {
  D3Sel,
  LegendCallbacks,
  LegendConfig,
} from '../utils/legend-types';
import {
  LEGEND_BODY_GAP,
  TITLE_FONT_SIZE,
  TITLE_FONT_WEIGHT,
  TITLE_Y,
} from '../utils/title-constants';
import { ScaleContext } from '../utils/scaling';
import {
  collectSequenceSteps,
  foldsAtStep,
  stepIndexAtLine,
  type SequenceStep,
} from './steps';

// ============================================================
// Layout Constants
// ============================================================

const PARTICIPANT_GAP = 160;
const PARTICIPANT_BOX_WIDTH = 120;
const LABEL_FONT_SIZE = 13;
const TOP_MARGIN = 20;
const TITLE_HEIGHT = 30;
const PARTICIPANT_Y_OFFSET = 10;
const MESSAGE_START_OFFSET = 50;
const LIFELINE_TAIL = 30;

// Note rendering constants (#2978). A note sits in one column per lane: the
// lane between its lifeline and the neighbour on its side, NOTE_GAP clear of
// each edge (a lifeline, or an activation bar's edge where the participant has
// one). Lanes never widen for notes; text wraps.
const NOTE_MAX_W = 200; // a lone participant's note, with no lane to fill
const NOTE_MIN_W = 80; // a narrow lane's note never shrinks below this
const NOTE_FOLD = 10;
const NOTE_PAD_H = 8;
const NOTE_PAD_V = 6;
const NOTE_FONT_SIZE = 10;
const NOTE_LINE_H = 14;
const NOTE_GAP = 14;
/** The leader's hairline and its dot on the lifeline or bar end. */
const NOTE_LEADER_W = 0.75;
const NOTE_LEADER_DOT_R = 2;
// A collapsed note (#2981) is a `...` chip in one short row.
const NOTE_CHIP_W = 20;
const NOTE_CHIP_H = 12;
const NOTE_CHIP_ROW = 26;
const NOTE_CHIP_DOT_R = 1;
const NOTE_CHIP_DOT_SPACING = 4;
const NOTE_CHIP_LEADER_DOT_R = 1.5;
const NOTE_CHIP_FOLD = 4;
const NOTE_CHIP_RADIUS = 1.5;
const ACTIVATION_WIDTH = 10;
/**
 * Gap between the bottom of an activation bar with no explicit return and the
 * next message's line. Vertical, so it is deliberately not scaled — it lives
 * in the same coordinate space as `stepSpacing` (35), which ScaleContext also
 * leaves alone.
 */
const ACTIVATION_IMPLICIT_END_CLEARANCE = 8;
/**
 * How far above a block frame's bottom edge (or the next branch's divider) a
 * bar with no return of its own stops, when that edge comes first (#2666).
 * Smaller than the clearance above: the frame's padding below its last
 * message is only `FRAME_PADDING_BOTTOM`.
 */
const ACTIVATION_FRAME_END_CLEARANCE = 4;
/**
 * How far above its first arrow a bar carried into an `else` branch starts
 * (#2682). It continues an activation opened before the block, so it must not
 * begin exactly on the arrow; 10 keeps it below the divider's label, which
 * sits 30 (`BLOCK_HEADER_SPACE`) above that arrow.
 */
const ACTIVATION_RESUME_LEAD = 10;
/**
 * Space left between the end of an implicitly-ended bar and the top of a
 * label that crosses its column (see `labelRoomBefore`).
 */
const ACTIVATION_LABEL_GAP = 4;
/** A call's label: font size, and its baseline's height above the arrow. */
const MSG_LABEL_FONT_SIZE = 12;
const MSG_LABEL_OFFSET = 8;
/**
 * How far a call label's first line reaches above its arrow: the baseline
 * offset, a full em (CJK and accented capitals reach the em top), and the
 * 2px halo of its 4px stroke. Text, so it does not scale (#3240).
 */
const FIRST_LABEL_EXTENT = MSG_LABEL_OFFSET + MSG_LABEL_FONT_SIZE + 2;
/** A labeled return's label: font size, and its baseline above the arrow. */
const RETURN_LABEL_FONT_SIZE = 11;
const RETURN_LABEL_OFFSET = 6;
/**
 * The narrowest a message label wraps to (#2977), about 45 characters at
 * 12px. A label wraps to the span between its arrow's ends, but never
 * narrower than this, so a short arrow between neighbours keeps the one-line
 * labels it has always had and only a sentence-length one wraps.
 */
const MSG_LABEL_MIN_WRAP_WIDTH = 300;
/** Lines a message label wraps to before its last one ends in `…` (#2977). */
const MSG_LABEL_MAX_LINES = 3;
/** Baseline to baseline between a wrapped message label's lines. */
const msgLabelLineHeight = (fontSize: number): number => fontSize + 3;

/** A message label as drawn: its lines, and whether text was cut. */
interface MessageLabelLines {
  lines: string[];
  /** Lines past `MSG_LABEL_MAX_LINES` were dropped and the last ends in `…`. */
  truncated: boolean;
}

/**
 * Break a message label into the lines it is drawn on (#2977): at each `\n`
 * the author typed, then at words wherever a line is wider than `maxWidth`
 * (mid-word only when one word alone is wider). Past `MSG_LABEL_MAX_LINES`
 * the rest is dropped and the last line kept ends in `…`. A line that fits is
 * kept exactly as written.
 */
function messageLabelLines(
  label: string,
  maxWidth: number,
  fontSize: number
): MessageLabelLines {
  if (!label) return { lines: [], truncated: false };
  const lines: string[] = [];
  const pieces = label.includes('\\n')
    ? label
        .split('\\n')
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
    : [label];
  for (const piece of pieces) {
    if (measureText(piece, fontSize) <= maxWidth) lines.push(piece);
    else
      lines.push(
        ...wrapTextToWidth(piece, fontSize, maxWidth, { hardBreak: true })
      );
  }
  if (lines.length <= MSG_LABEL_MAX_LINES) return { lines, truncated: false };
  const kept = lines.slice(0, MSG_LABEL_MAX_LINES);
  // Cut back until the `…` fits too; truncateText keeps one of its own.
  const ended = kept[MSG_LABEL_MAX_LINES - 1]! + '…';
  kept[MSG_LABEL_MAX_LINES - 1] =
    measureText(ended, fontSize) <= maxWidth
      ? ended
      : truncateText(ended, fontSize, maxWidth);
  return { lines: kept, truncated: true };
}

/**
 * Fit to width's label wrap (#2969): a one-line label wider than its arrow's
 * span (a self-call has none) wraps onto two lines, at whole words, so its
 * overhang past the columns halves before any group folds. A label that
 * already wraps, fits its span, or will not go onto two lines at whole words
 * keeps `lines`.
 */
function fitWrapLabel(
  label: string,
  lines: MessageLabelLines,
  span: number,
  fontSize: number
): MessageLabelLines {
  if (lines.lines.length !== 1 || label.includes('\\n')) return lines;
  const width = measureText(label, fontSize);
  if (width <= span) return lines;
  const words = label.trim().split(/\s+/);
  if (words.length < 2) return lines;
  for (let w = Math.max(span, width / 2); w < width; w *= 1.08) {
    const wrapped = messageLabelLines(label, w, fontSize);
    if (wrapped.lines.length > 2 || wrapped.truncated) continue;
    const drawn = wrapped.lines.flatMap((l) => l.trim().split(/\s+/));
    if (drawn.join(' ') === words.join(' ')) return wrapped;
  }
  return lines;
}

/** A message label's full text, as its `<title>` shows it on hover. */
const messageLabelFullText = (label: string): string =>
  label
    .split('\\n')
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .join('\n');

/**
 * The tag treatments a message draws with (#2964). Each owns one visual
 * channel, so they combine freely with each other and with the tag's colour:
 * `bold` the arrow's weight and the label's, `faded` opacity, `struck` a line
 * through the label. Empty unless the value's group is the active one.
 */
interface Treatments {
  readonly bold: boolean;
  readonly faded: boolean;
  readonly struck: boolean;
}

/** A `faded` message's arrow, label and activation bar draw at this opacity.
 *  The `opacity` attribute, not a style: a legend hover dims with a style and
 *  clears it, so a lit faded message comes back at its faded look. */
const FADED_TREATMENT_OPACITY = 0.45;
/** A `bold` call's stroke, against the plain 1.2. */
const BOLD_CALL_WIDTH = 2.4;
/** A `bold` reply's stroke, against the plain 1; its dashes stay. */
const BOLD_RETURN_WIDTH = 2;

function applyArrowTreatment<E extends SVGElement>(
  el: d3Selection.Selection<E, unknown, null, undefined>,
  t: Treatments
): void {
  if (t.faded) el.attr('opacity', FADED_TREATMENT_OPACITY);
}

function applyLabelTreatment(
  el: d3Selection.Selection<SVGTextElement, unknown, null, undefined>,
  t: Treatments
): void {
  if (t.bold) el.attr('font-weight', 'bold');
  if (t.struck) el.attr('text-decoration', 'line-through');
  if (t.faded) el.attr('opacity', FADED_TREATMENT_OPACITY);
}

/**
 * Write a message label's drawn lines into its `<text>` (#2977). One line is
 * plain text, as it always was. More are `<tspan>`s `msgLabelLineHeight`
 * apart: stacked upward to end at `y` over an arrow (`'up'`), or downward
 * from `y` beside a self-call's loop (`'down'`). A cut label carries its full
 * text in a `<title>`, the hover the owner asked for in the app and in an
 * exported SVG.
 */
function writeMessageLabel(
  labelEl: d3Selection.Selection<SVGTextElement, unknown, null, undefined>,
  label: string,
  drawn: MessageLabelLines,
  at: { x: number; y: number },
  fontSize: number,
  flow: 'up' | 'down'
): void {
  const { lines } = drawn;
  // `truncated` means more than MSG_LABEL_MAX_LINES, so one line never is.
  if (lines.length <= 1) {
    labelEl.text(lines[0] ?? label);
    return;
  }
  if (drawn.truncated) {
    labelEl.append('title').text(messageLabelFullText(label));
  }
  const lh = msgLabelLineHeight(fontSize);
  lines.forEach((line, k) => {
    labelEl
      .append('tspan')
      .attr('x', at.x)
      .attr(
        'y',
        flow === 'up' ? at.y - (lines.length - 1 - k) * lh : at.y + k * lh
      )
      .text(line);
  });
}

const SELF_CALL_HEIGHT = 25;
const SELF_CALL_WIDTH = 30;
// An actor's name sits under its stick figure, and the two together fill the
// height of the box every other participant has. Drawn below the box, the name
// was cut by the foot of a group frame (#3110).
/** The stick figure's height above a one-line name in a nominal box. */
const ACTOR_FIGURE_HEIGHT = 35;
/** Room under the last line's baseline, for descenders. */
const ACTOR_LABEL_DESCENT = 3;

/** Height of `lines` lines of an actor's name, baseline to baseline. */
function actorLabelHeight(lines: number, fontSize: number): number {
  return lines * (fontSize + 2);
}

function wrapTextLines(
  text: string,
  maxWidth: number,
  fontSize: number
): WrappedDescLine[] {
  // Convert leading "- " to the canonical bullet prefix so the shared wrap
  // helper can split bullet lines into bullet-first / bullet-cont kinds and
  // give us hanging-indent alignment on continuation lines.
  const rawLines = text
    .split('\n')
    .map((l) => (l.startsWith('- ') ? '• ' + l.slice(2) : l));
  // Drive the shared bullet-aware wrapper by pixel width: passing the note's
  // available text width as the limit and a glyph-accurate measurer as the
  // length function turns its char-count comparison into a true pixel wrap.
  return wrapDescriptionLines(rawLines, maxWidth, (s) =>
    measureText(s, fontSize)
  );
}

/**
 * Available pixel width for a participant label inside a box of the given
 * width (the 10px accounts for the same left/right inset the layout uses).
 */
const labelTextWidth = (boxW: number): number => boxW - 10;

/** Vertical inset between a box edge and its outermost label line. */
const PARTICIPANT_LABEL_PAD_V = 2;

/**
 * Box height that holds `lines` label lines at `fontSize` (line height
 * `fontSize + 2`, as drawn). Three lines at 13px fit the 50px default.
 */
const participantLabelHeight = (lines: number, fontSize: number): number =>
  lines * (fontSize + 2) + PARTICIPANT_LABEL_PAD_V * 2;

/**
 * Split a participant label into multiple lines if it exceeds the box width.
 * Splits on spaces first, then dashes, then camelCase boundaries.
 */
function splitParticipantLabel(
  label: string,
  maxWidth: number,
  fontSize: number
): string[] {
  if (measureText(label, fontSize) <= maxWidth) return [label];

  // Split on spaces — the space is kept when words share a line
  if (label.includes(' ')) {
    return wrapLabelWords(label.split(' '), maxWidth, fontSize, ' ');
  }

  // Split on dashes/underscores/colons/slashes
  if (/[-_:/]/.test(label)) {
    const parts = label.split(/[-_:/]+/);
    return wrapLabelWords(parts, maxWidth, fontSize);
  }

  // Split on camelCase boundaries: "UserLookupCloudFx" → ["User", "Lookup", "Cloud", "Fx"]
  const camelParts = label
    .replace(/([a-z])([A-Z])/g, '$1\x00$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1\x00$2')
    .split('\x00');
  if (camelParts.length > 1) {
    return wrapLabelWords(camelParts, maxWidth, fontSize);
  }

  return [label];
}

/**
 * Greedily join word parts into lines that fit within maxWidth pixels.
 * `sep` re-joins parts that share a line: a space for space-split words,
 * nothing for dash and camelCase parts.
 */
function wrapLabelWords(
  words: string[],
  maxWidth: number,
  fontSize: number,
  sep = ''
): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? current + sep + word : word;
    if (measureText(test, fontSize) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Shared fill/stroke helpers — accept optional color override for per-participant coloring.
// When `color` is provided we use the canonical shapeFill() 25% tint.
// When omitted we fall back to a subtle-neutral surface highlight (out of scope for the
// shape-fill standardization spec — see TD-2 / F11). Participants without a color should
// recede; bumping them to 25% intent would defeat that intent.
const fill = (
  palette: PaletteColors,
  isDark: boolean,
  color?: string,
  fillMode?: 'solid' | 'outline'
): string =>
  color
    ? shapeFill(palette, color, isDark, { mode: fillMode })
    : isDark
      ? mix(palette.overlay, palette.surface, 50)
      : mix(palette.bg, palette.surface, 50);
const stroke = (palette: PaletteColors, color?: string): string =>
  color ?? palette.border;
const W = PARTICIPANT_BOX_WIDTH;
const H = PARTICIPANT_BOX_HEIGHT;

/**
 * The one participant drawer (#1732): every shape is a list of parts from
 * `participantShape`, and fill, stroke and the highlight class are applied
 * here and nowhere else.
 */
function drawParticipantShape(
  g: d3Selection.Selection<SVGGElement, unknown, null, undefined>,
  shape: ParticipantShape,
  fillColor: string,
  strokeColor: string
): void {
  for (const part of shape.parts) {
    const el = g.append(part.tag);
    if (part.paint === 'body') el.attr('class', 'participant-body');
    for (const [name, value] of Object.entries(part.attrs))
      el.attr(name, value);
    if (part.paint === 'body') {
      el.attr('fill', fillColor).attr('stroke', 'none');
      continue;
    }
    if (part.paint !== 'line')
      el.attr('fill', part.paint === 'ring' ? 'none' : fillColor);
    el.attr('stroke', strokeColor).attr('stroke-width', shape.strokeWidth);
    if (shape.dashed) el.attr('stroke-dasharray', EDGE_DASH);
  }
}

// ============================================================
// Collapsible Section Support
// ============================================================

export interface SectionMessageGroup {
  section: SequenceSection;
  messageIndices: number[]; // indices into messages[]
}

export interface SequenceRenderOptions {
  collapsedSections?: Set<number>; // keyed by section lineNumber
  collapsedGroups?: Set<number>; // keyed by group lineNumber
  /**
   * Collapsed notes, keyed by the note's opening line. AUTHORITATIVE when
   * supplied (the app's runtime set, seeded from
   * `collapsedSequenceNoteLinesFromSource`): a line in it draws as a `...`
   * chip, a line missing from it draws open, whatever the source says.
   * Absent, the source markers and `collapse-notes` decide.
   */
  collapsedNotes?: Set<number>;
  /**
   * Folded `if` / `loop` / `parallel` blocks, keyed by the block's line
   * (#2959). AUTHORITATIVE when supplied: a line missing from it draws open,
   * whatever the source says. Absent, the source's `collapsed` markers decide.
   */
  collapsedBlocks?: Set<number>;
  /**
   * The branch picked in each `if` (#2961), by branch key as `cb` keys them
   * (an `else` / `else if` label's line, the `if` arm the negative of its
   * block's line) — the share link's `pb`. A picked branch stays open under a
   * filled target; every other branch of its block folds to a faded strip,
   * neighbours merged into one. View state with no source form: a block with
   * one branch ignores it, and a block with two picks keeps the first.
   */
  pickedBranches?: ReadonlySet<number>;
  /**
   * Branches of a picked block the reader opened from their strip, so the
   * pick stays on the others (#2961) — the share link's `po`.
   */
  openedBranches?: ReadonlySet<number>;
  /**
   * Tag values the reader hid (#2962), keyed by tag group name, values by
   * tag value, both case-insensitive — the share link's `htv`. Every message
   * carrying a hidden value leaves the diagram; each run of them draws as
   * one thin strip, and autonumber numbers do not change.
   */
  hiddenTagValues?: ReadonlyMap<string, ReadonlySet<string>>;
  /**
   * Called with the whole hidden set, in the `htv` shape (lower-case group
   * name → lower-case values), when the reader hides or shows a tag value:
   * an eye in the legend, `Show all`, or a strip (#2962). Given, and not an
   * export, the legend draws its eyes, hint line and `Show all`, and a strip
   * takes a click. The caller re-renders with the new `hiddenTagValues`.
   */
  onVisibilityToggle?: (hidden: Map<string, Set<string>>) => void;
  /**
   * Fit to width (#2969): when the diagram cannot fit the container at a
   * readable text size, fold participant groups, cheapest first (the fewest
   * messages hidden per column saved), on top of `collapsedGroups`, until it
   * does or no group is left. Never sections, blocks or tags. Off unless
   * given, and never in an export. `keepOpen` holds groups the reader opened:
   * fit never folds them. The SVG's `data-fit-folded` lists the folded groups'
   * lines, in the order they folded. Before any group folds, a message label
   * wider than its arrow wraps onto two lines. `showAll` is the reader's Show
   * all: nothing folds and nothing shrinks, so the diagram draws at full
   * size and the host's frame scrolls sideways.
   */
  fitToWidth?: boolean | { keepOpen?: ReadonlySet<number>; showAll?: boolean };
  /**
   * Called with the reader's new fit state when they act on it (#2969): the
   * chip's Show all or Fit again, or a tap on a group fit folded, which opens
   * it (its line joins `keepOpen`). Given, with `fitToWidth`, and not an
   * export, the chip above the diagram reads "N folded to fit · Show all"
   * while fit folds a group, or "Full width · Fit again" under `showAll`.
   * The caller re-renders with the new `fitToWidth`.
   */
  onFitChange?: (fit: { keepOpen: Set<number>; showAll: boolean }) => void;
  /**
   * The named view to open on (#2966), by its `view` block's name. Every part
   * of the reader state the host leaves out (`collapsedGroups`,
   * `collapsedSections`, `collapsedBlocks`, `pickedBranches`,
   * `openedBranches`, `hiddenTagValues`, `activeTagGroup`) takes the view's;
   * a part the host gives is the reader's and stays. A name no `view`
   * block carries draws the diagram as written. The Picture draws the view,
   * so an export passes it and gets no chip.
   */
  view?: string;
  /**
   * Called when the reader presses the view chip's action (#2966): `show-all`
   * draws the diagram as written, `reset` goes back to the view. Given, with
   * `view`, and not an export, the chip above the diagram reads "Overview ·
   * Show all" on the view, "Overview, changed · Reset" once the reader's
   * state differs from it, and `"Overview" not found · all shown` for a name
   * no `view` block carries. The caller redraws with the state it holds for
   * the action, from `resolveSequenceView` / `sequenceStateAsWritten`.
   */
  onViewAction?: (action: 'show-all' | 'reset') => void;
  exportWidth?: number; // Explicit width for CLI/export rendering (bypasses getBoundingClientRect)
  activeTagGroup?: string | null; // Active tag group name for tag-driven recoloring; null = explicitly none
  /**
   * Step-through (#2970): the source line of the last step shown — a
   * message's, or a folded section's or block's (see {@link sequenceSteps}) —
   * the share link's `st`; `0` is step 0, the participants and empty
   * lifelines. A line that is no step's falls back to the nearest step above
   * it. Every later message is absent, not drawn, and nothing drawn moves:
   * the layout is the final one. A folded section or block opens on the step
   * after its own. The SVG's `data-step` / `data-step-count` say where.
   */
  step?: number;
}

/**
 * Group messages by the top-level section that precedes them.
 * Messages before the first section are ungrouped (always visible).
 * Only top-level sections are collapsible — sections inside blocks are excluded.
 */
export function groupMessagesBySection(
  elements: readonly SequenceElement[],
  messages: readonly SequenceMessage[]
): SectionMessageGroup[] {
  const groups: SectionMessageGroup[] = [];
  let currentGroup: SectionMessageGroup | null = null;

  // Look up by lineNumber — collapse projection creates separate spread copies
  // for messages[] and the messages embedded in elements[], breaking reference
  // equality. lineNumber is preserved across spreads.
  const msgLineToIdx = new Map<number, number>();
  messages.forEach((m, i) => msgLineToIdx.set(m.lineNumber, i));

  // Recursively collect all message indices from an element subtree
  const collectIndices = (els: readonly SequenceElement[]): number[] => {
    const indices: number[] = [];
    for (const el of els) {
      if (isSequenceBlock(el)) {
        indices.push(
          ...collectIndices(el.children),
          ...collectIndices(el.elseChildren)
        );
        if (el.elseIfBranches) {
          for (const branch of el.elseIfBranches) {
            indices.push(...collectIndices(branch.children));
          }
        }
      } else if (isSequenceSection(el) || isSequenceNote(el)) {
        // Sections and notes inside blocks are not messages — skip
        continue;
      } else {
        const idx = msgLineToIdx.get(el.lineNumber) ?? -1;
        if (idx >= 0) indices.push(idx);
      }
    }
    return indices;
  };

  for (const el of elements) {
    if (isSequenceSection(el)) {
      // Start a new group for this top-level section
      currentGroup = { section: el, messageIndices: [] };
      groups.push(currentGroup);
    } else if (currentGroup) {
      // Collect messages from this element into the current group
      if (isSequenceBlock(el)) {
        currentGroup.messageIndices.push(...collectIndices([el]));
      } else if (!isSequenceNote(el)) {
        const idx = msgLineToIdx.get(el.lineNumber) ?? -1;
        if (idx >= 0) currentGroup.messageIndices.push(idx);
      }
    }
    // Messages before the first section are ungrouped — skip
  }

  // A message the collapse projection dropped from `elements` (an unlabeled
  // message between two members of one collapsed group) is still drawn from
  // `messages`, as a self-call on the group. Claim it by source line for the
  // top-level section that precedes it, or a collapsed section leaks it.
  const claimed = new Set<number>();
  for (const g of groups) for (const i of g.messageIndices) claimed.add(i);
  messages.forEach((m, i) => {
    if (claimed.has(i)) return;
    let owner: SectionMessageGroup | undefined;
    for (const g of groups) {
      if (g.section.lineNumber < m.lineNumber) owner = g;
    }
    owner?.messageIndices.push(i);
  });
  for (const g of groups) g.messageIndices.sort((a, b) => a - b);

  return groups;
}

/** Height of a section band with nothing but its label. */
const SECTION_BAND_HEIGHT = 22;
/**
 * Height of a collapsed band, which carries a second row of participant
 * marks beneath its label. The label and the marks cannot share a row: the
 * label is left-aligned once it has marks to make room for (a centred one
 * lands on the middle column, which is usually the busiest participant in
 * the fold), and a mark landing under that label is then unreadable either
 * way — hidden behind the text, or punched through it and reading as damage.
 */
const COLLAPSED_SECTION_BAND_HEIGHT = 36;
/** Split evenly above and below the section anchor, so the band stays centred. */
const COLLAPSED_SECTION_BAND_EXTRA =
  COLLAPSED_SECTION_BAND_HEIGHT - SECTION_BAND_HEIGHT;
/** Distance from the section anchor down to the row of participant marks. */
const COLLAPSED_SECTION_MARK_OFFSET = 9;
/** Distance from the section anchor up to the label baseline when collapsed. */
const COLLAPSED_SECTION_LABEL_BASELINE = -4;
/**
 * Breathing room around a section label, where the lifelines are cut away.
 * At 11px bold the glyphs run about 8px above the baseline and 3px below, so
 * these leave a few pixels of clear band on every side — enough that a dash
 * ending near the label reads as absent rather than as a clipped stroke.
 */
const SECTION_LABEL_CLEARANCE_X = 8;
const SECTION_LABEL_CLEARANCE_ABOVE = 12;
const SECTION_LABEL_CLEARANCE_BELOW = 5;

/** What one participant did inside a run of messages. */
export interface SectionParticipation {
  /** Messages it sent. */
  sends: number;
  /** Messages addressed to it. */
  receives: number;
  /**
   * Source line the mark's click lands on: the first message in the run this
   * participant SENDS, falling back to the first that merely addresses it.
   *
   * Not the first message that touches it, which is what this was until
   * 2026-08-18 (#286). The first arrow pointing at a participant is often
   * somebody else's business — a fold in which Cook sent three orders landed
   * Cook's mark on the line where the quartermaster handed over the keys — so
   * intent beats mere involvement. The fallback is what a receive-only
   * participant gets, and it is the same rule the mark's own shape already
   * shows: filled exactly when `sends > 0`, so a filled dot goes to what it
   * said and a ring to what was said to it.
   */
  firstLine: number;
}

/**
 * Who takes part in a hidden run of messages, and how.
 *
 * A collapsed band draws one mark per participant, and the mark's shape comes
 * from this: anything that sends is filled, a participant that only ever
 * receives is drawn as a ring, and one that appears in neither column gets the
 * absent tick. A self-message counts on both sides — the participant plainly
 * spoke — so it never produces a ring.
 *
 * Keyed by participant id in whatever space `messages` is expressed in, which
 * after a group-collapse projection is the group's virtual id rather than the
 * member's. That is what the band wants: the mark goes on the lifeline the
 * reader can actually see.
 */
export function summarizeSectionParticipation(
  messages: readonly SequenceMessage[],
  msgIndices: readonly number[]
): Map<string, SectionParticipation> {
  const summary = new Map<string, SectionParticipation>();
  // The first SEND wins the destination, so a participant's line can move
  // later as the run is walked — `firstLine` cannot be fixed at creation the
  // way it was when any touch would do. Tracked here rather than in the entry:
  // once a send has been seen the answer is settled, and a receive-only
  // participant keeps the first line that addressed it.
  const sendLine = new Map<string, number>();
  const bump = (
    id: string,
    key: 'sends' | 'receives',
    lineNumber: number
  ): void => {
    // msgIndices arrive in source order, so the message that introduces a
    // participant is the first one that touches it.
    const entry = summary.get(id) ?? {
      sends: 0,
      receives: 0,
      firstLine: lineNumber,
    };
    entry[key] += 1;
    if (key === 'sends' && !sendLine.has(id)) {
      sendLine.set(id, lineNumber);
      entry.firstLine = lineNumber;
    }
    summary.set(id, entry);
  };
  for (const idx of msgIndices) {
    const msg = messages[idx];
    if (!msg) continue;
    bump(msg.from, 'sends', msg.lineNumber);
    bump(msg.to, 'receives', msg.lineNumber);
  }
  return summary;
}

/**
 * Radius of a participant's mark, stepped by how many hidden messages touch
 * it. Three tiers rather than a continuous scale — beyond three, the sizes
 * stop being tellable apart and read as noise instead of as weight.
 */
function sectionMarkRadius(touches: number): number {
  if (touches >= 4) return 6;
  if (touches >= 2) return 4.5;
  return 3.5;
}

/**
 * How big a mark's invisible click target is, whatever the mark's own radius.
 * The band is 36px tall, so a 9px radius stays inside it while giving the
 * smallest mark a target five times its drawn area.
 */
const SECTION_MARK_HIT_RADIUS = 9;

// ============================================================
// Render Sequence Builder (stack-based return placement)
// ============================================================

export interface RenderStep {
  type: 'call' | 'return';
  from: string;
  to: string;
  label: string;
  messageIndex: number;
  async?: boolean;
  /**
   * An unlabeled call that is never drawn. It reopens a bar at the start of an `else`
   * branch (#2682): the activation was open before the block and an earlier
   * branch closed it.
   */
  resume?: boolean;
  /**
   * A return the author wrote (`C -> B` answering `B -> C`). It draws even
   * unlabelled, as a dashed arrow; only inferred returns are dropped (#2843).
   */
  written?: boolean;
}

/**
 * An `if` block with more than one branch, by message index: where the block
 * starts and where each branch after the first starts. Every branch is an
 * alternative to the others, so each starts from the call stack the block
 * started with.
 */
export interface BranchPoints {
  readonly blockStart: number;
  readonly branchStarts: readonly number[];
}

/** The `if` blocks with branches in an element tree, by message index. */
export function collectBranchPoints(
  elements: readonly SequenceElement[],
  messages: readonly SequenceMessage[]
): BranchPoints[] {
  // By line number: the collapse projection spreads separate copies into
  // messages[] and elements[], so references do not match.
  const indexOf = new Map<number, number>();
  messages.forEach((m, i) => indexOf.set(m.lineNumber, i));
  const out: BranchPoints[] = [];
  const minIndex = (els: readonly SequenceElement[]): number => {
    let min = Infinity;
    for (const el of els) {
      if (isSequenceBlock(el)) {
        min = Math.min(
          min,
          minIndex(el.children),
          minIndex(el.elseChildren),
          ...(el.elseIfBranches ?? []).map((b) => minIndex(b.children))
        );
      } else if (!isSequenceSection(el) && !isSequenceNote(el)) {
        const i = indexOf.get(el.lineNumber);
        if (i !== undefined) min = Math.min(min, i);
      }
    }
    return min;
  };
  const walk = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      if (!isSequenceBlock(el)) continue;
      walk(el.children);
      for (const b of el.elseIfBranches ?? []) walk(b.children);
      walk(el.elseChildren);
      if (el.type !== 'if') continue;
      const starts = [
        minIndex(el.children),
        ...(el.elseIfBranches ?? []).map((b) => minIndex(b.children)),
        minIndex(el.elseChildren),
      ].filter((i) => i < Infinity);
      if (starts.length < 2) continue;
      out.push({ blockStart: starts[0]!, branchStarts: starts.slice(1) });
    }
  };
  walk(elements);
  return out;
}

/**
 * Build an ordered render sequence from flat messages.
 * Uses a call stack to infer where returns should be placed:
 * returns appear after all nested sub-calls complete.
 *
 * With `branches`, each later branch of an `if` block first returns to the
 * call stack the block started with (#2682): calls an earlier branch left open
 * are closed, and calls it closed are reopened by `resume` steps.
 */
export function buildRenderSequence(
  messages: readonly SequenceMessage[],
  branches: readonly BranchPoints[] = []
): RenderStep[] {
  const steps: RenderStep[] = [];
  type Frame = { from: string; to: string; messageIndex: number };
  const stack: Frame[] = [];
  const snapshotAt = new Map<number, number[]>();
  const restoreAt = new Map<number, number[]>();
  branches.forEach((b, bi) => {
    snapshotAt.set(b.blockStart, [...(snapshotAt.get(b.blockStart) ?? []), bi]);
    for (const st of b.branchStarts) {
      restoreAt.set(st, [...(restoreAt.get(st) ?? []), bi]);
    }
  });
  const snapshots = new Map<number, Frame[]>();

  for (let mi = 0; mi < messages.length; mi++) {
    // In-bounds by loop guard.
    const msg = messages[mi]!;
    for (const bi of restoreAt.get(mi) ?? []) {
      const snap = snapshots.get(bi);
      if (!snap) continue;
      let k = 0;
      while (k < stack.length && k < snap.length && stack[k] === snap[k]) k++;
      while (stack.length > k) {
        const top = stack.pop()!;
        steps.push({
          type: 'return',
          from: top.to,
          to: top.from,
          label: '',
          messageIndex: mi,
        });
      }
      for (let j = k; j < snap.length; j++) {
        const f = snap[j]!;
        stack.push(f);
        steps.push({
          type: 'call',
          from: f.from,
          to: f.to,
          label: '',
          messageIndex: mi,
          resume: true,
        });
      }
    }
    for (const bi of snapshotAt.get(mi) ?? []) snapshots.set(bi, [...stack]);
    // Pop returns for callees that are no longer the sender
    while (stack.length > 0) {
      // In-bounds: stack.length > 0 guard above.
      const top = stack[stack.length - 1]!;
      if (top.to === msg.from) break; // callee is still working
      stack.pop();
      steps.push({
        type: 'return',
        from: top.to,
        to: top.from,
        label: '',
        messageIndex: top.messageIndex,
      });
    }

    // Response heuristic: if B sends back to A and the top of the
    // stack is A→B, treat this as a response (pop) rather than a new
    // call.  Covers the common request-response ping-pong pattern.
    if (stack.length > 0 && !msg.async && msg.from !== msg.to) {
      const top = stack[stack.length - 1]!;
      if (top.from === msg.to && top.to === msg.from) {
        stack.pop();
        steps.push({
          type: 'return',
          from: msg.from,
          to: msg.to,
          label: msg.label,
          messageIndex: mi,
          written: true,
        });
        continue;
      }
    }

    // Emit call
    steps.push({
      type: 'call',
      from: msg.from,
      to: msg.to,
      label: msg.label,
      messageIndex: mi,
      ...(msg.async ? { async: true } : {}),
    });

    // Async messages: no return arrow, no activation on target
    if (msg.async) {
      continue;
    }

    if (msg.from === msg.to) {
      // Self-call: immediately emit return (completes instantly)
      steps.push({
        type: 'return',
        from: msg.to,
        to: msg.from,
        label: '',
        messageIndex: mi,
      });
    } else {
      // Push onto stack for pending return
      stack.push({
        from: msg.from,
        to: msg.to,
        messageIndex: mi,
      });
    }
  }

  // Flush remaining returns
  while (stack.length > 0) {
    const top = stack.pop()!;
    steps.push({
      type: 'return',
      from: top.to,
      to: top.from,
      label: '',
      messageIndex: top.messageIndex,
    });
  }

  return steps;
}

// ============================================================
// Activation Computation
// ============================================================

export interface Activation {
  participantId: string;
  startStep: number;
  endStep: number;
  depth: number;
  /** Reopened at the start of an `else` branch (#2682). */
  resumed?: boolean;
}

/**
 * Compute activation rectangles from render steps.
 * Each call pushes onto the callee's stack; each return pops it.
 */
export function computeActivations(steps: RenderStep[]): Activation[] {
  const activations: Activation[] = [];
  // Per-participant stack of open activations (step index)
  const stacks = new Map<string, number[]>();

  const getStack = (id: string): number[] => {
    if (!stacks.has(id)) stacks.set(id, []);
    return stacks.get(id)!;
  };

  for (let i = 0; i < steps.length; i++) {
    // In-bounds by loop guard.
    const step = steps[i]!;
    if (step.type === 'call') {
      // An async arrow draws no bar and takes none (#2666): pushed here, a
      // later return popped it and stole the bar of an earlier sync call.
      if (step.async) continue;
      const s = getStack(step.to);
      s.push(i);
    } else {
      // return: step.from is the callee returning
      const s = getStack(step.from);
      if (s.length > 0) {
        const startIdx = s.pop()!;
        activations.push({
          participantId: step.from,
          startStep: startIdx,
          endStep: i,
          depth: s.length,
          ...(steps[startIdx]!.resume ? { resumed: true } : {}),
        });
      }
    }
  }

  return activations;
}

// ============================================================
// Position Override Sorting
// ============================================================

/**
 * Reorder participants based on explicit `position` overrides.
 * Positive positions are 0-based from the left; negative positions count from the right (-1 = last).
 * Unpositioned participants maintain their relative order, filling remaining slots.
 */
export function applyPositionOverrides(
  participants: readonly SequenceParticipant[]
): SequenceParticipant[] {
  // Copy to a mutable array on the no-op path so callers always get a
  // fresh `SequenceParticipant[]` regardless of input mutability.
  if (!participants.some((p) => p.position !== undefined))
    return [...participants];

  const total = participants.length;
  const positioned: { participant: SequenceParticipant; index: number }[] = [];
  const unpositioned: SequenceParticipant[] = [];

  for (const p of participants) {
    if (p.position !== undefined) {
      // Resolve negative: -1 → last, -2 → second-to-last
      let idx = p.position < 0 ? total + p.position : p.position;
      // Clamp to valid range
      idx = Math.max(0, Math.min(total - 1, idx));
      positioned.push({ participant: p, index: idx });
    } else {
      unpositioned.push(p);
    }
  }

  // Sort positioned by target index for deterministic placement
  positioned.sort((a, b) => a.index - b.index);

  // Place positioned participants, resolving conflicts by finding nearest free slot
  const result: (SequenceParticipant | null)[] =
    new Array<SequenceParticipant | null>(total).fill(null);
  const usedIndices = new Set<number>();

  for (const { participant, index } of positioned) {
    let idx = index;
    if (usedIndices.has(idx)) {
      // Find nearest free slot
      for (let offset = 1; offset < total; offset++) {
        if (idx + offset < total && !usedIndices.has(idx + offset)) {
          idx = idx + offset;
          break;
        }
        if (idx - offset >= 0 && !usedIndices.has(idx - offset)) {
          idx = idx - offset;
          break;
        }
      }
    }
    result[idx] = participant;
    usedIndices.add(idx);
  }

  // Fill remaining slots with unpositioned participants in order
  let uIdx = 0;
  for (let i = 0; i < total; i++) {
    if (result[i] === null) {
      // In-bounds: positioned.length + unpositioned.length === total, so the
      // remaining `null` slots equal unpositioned.length.
      result[i] = unpositioned[uIdx++]!;
    }
  }

  return result as SequenceParticipant[];
}

// Group Ordering
/**
 * Column order for a collapsed view.
 *
 * 🔴 Order the EXPANDED diagram, then fold. Positions are slot indices, and
 * collapsing removes slots, so ordering the projected participants shifts
 * every positioned column — a collapsed group would push an unpositioned
 * neighbour past it and tear the frames around it (#1560). Folding keeps
 * every other column where it was; each collapsed group takes the slot of
 * its first member.
 */
export function foldCollapsedParticipants(
  parsed: ParsedSequenceDgmo,
  view: CollapsedView
): SequenceParticipant[] {
  const expanded = applyPositionOverrides(
    applyGroupOrdering(parsed.participants, parsed.groups, parsed.messages)
  );
  const byId = new Map(view.participants.map((p) => [p.id, p]));
  const result: SequenceParticipant[] = [];
  const placed = new Set<string>();
  for (const p of expanded) {
    const id = view.collapsedGroupIds.get(p.id) ?? p.id;
    const target = byId.get(id);
    if (!target || placed.has(id)) continue;
    placed.add(id);
    result.push(target);
  }
  return result;
}

// ============================================================

/**
 * Order participants by first appearance in messages, then pull grouped
 * members adjacent.
 *
 * The baseline is first-occurrence order (spec §2.2 priority 3): the first
 * participant referenced by a message gets the leftmost column, regardless of
 * declaration order. A bare declaration line assigns a tag/type only — it does
 * NOT pin a column. Participants that never appear in any message fall back to
 * declaration order (priority 4) and are appended after the message-referenced
 * ones.
 *
 * When spatial `[Group]` boxes exist (priority 2), each group's members are
 * pulled adjacent at the group's first-appearance anchor, overriding their
 * individual appearance slots. With no groups this reduces to pure
 * appearance order.
 *
 * Explicit `position` overrides (priority 1) are handled separately by
 * `applyPositionOverrides`, which runs after this pass.
 */
export function applyGroupOrdering(
  participants: readonly SequenceParticipant[],
  groups: readonly SequenceGroup[],
  messages: readonly SequenceMessage[] = []
): SequenceParticipant[] {
  // Build a map: participantId → group.
  //
  // Only ROOT groups place columns. A nested group's members are already in
  // its parent's transitive `participantIds`, and contiguous within it, so the
  // parent placing its whole list puts the inner group's columns side by side
  // as a side effect. Letting the inner group place them too would pull them
  // out of the parent's run and leave its frame spanning a gap.
  const idToGroup = new Map<string, SequenceGroup>();
  for (const group of groups) {
    if (group.parent !== undefined) continue;
    for (const id of group.participantIds) {
      idToGroup.set(id, group);
    }
  }

  // Build first-appearance index from messages (order in which participants
  // are first referenced). Participants not in any message keep their
  // declaration order from the participants array.
  const appearanceOrder: string[] = [];
  const seen = new Set<string>();
  for (const msg of messages) {
    for (const id of [msg.from, msg.to]) {
      if (!seen.has(id)) {
        seen.add(id);
        appearanceOrder.push(id);
      }
    }
  }
  // Append any participants not referenced in messages (declaration-only)
  for (const p of participants) {
    if (!seen.has(p.id)) {
      seen.add(p.id);
      appearanceOrder.push(p.id);
    }
  }

  // Walk appearance order; when we encounter a grouped participant,
  // insert the entire group at that position (if not already placed).
  const result: SequenceParticipant[] = [];
  const placed = new Set<string>();
  const placedGroups = new Set<SequenceGroup>();

  for (const id of appearanceOrder) {
    if (placed.has(id)) continue;

    const group = idToGroup.get(id);
    if (group && !placedGroups.has(group)) {
      // Place entire group here
      placedGroups.add(group);
      for (const gid of group.participantIds) {
        const p = participants.find((pp) => pp.id === gid);
        if (p && !placed.has(gid)) {
          result.push(p);
          placed.add(gid);
        }
      }
    } else if (!group) {
      // Ungrouped participant
      const p = participants.find((pp) => pp.id === id);
      if (p) {
        result.push(p);
        placed.add(id);
      }
    }
    // If group already placed, skip (member already included)
  }

  return result;
}

// Main Renderer
// ============================================================

// --- Block-aware Y spacing ---
const BLOCK_HEADER_SPACE = 30;
const BLOCK_AFTER_SPACE = 15;
const FRAME_PADDING_TOP = 42;
const FRAME_PADDING_X = 30;
const FRAME_PADDING_BOTTOM = 15;
const FRAME_LABEL_HEIGHT = 18;
/** A block's or branch's label: its font size, and baseline to baseline. */
const BLOCK_LABEL_FONT_SIZE = 11;
const BLOCK_LABEL_LINE_HEIGHT = msgLabelLineHeight(BLOCK_LABEL_FONT_SIZE);
/** The narrowest a block label wraps to, however narrow its frame (#3237). */
const BLOCK_LABEL_MIN_WRAP_WIDTH = 160;
/** A block label's inset from its frame's left edge, kept on the right too. */
const BLOCK_LABEL_INSET = 6;
/** A divider label's first baseline, below its divider line. */
const DIVIDER_LABEL_BASELINE = 14;
/**
 * Room a divider's label needs below its last baseline: descenders, and the
 * halo of the call label under it (#3237).
 */
const DIVIDER_LABEL_DESCENT = 4;
/** Gap between a nested block frame and its parent's sides and bottom (#2826). */
const BLOCK_NEST_INSET = 6;
const SELF_ARROW_FRAME_PAD = 10;

// Group box layout constants
const GROUP_PADDING_X = 15;
// How much narrower each level of nesting draws its frame, and the floor it
// may not cross — below ~4px the inner stroke reads as a double border on
// the outer one rather than as a box inside a box.
const GROUP_NEST_INSET_X = 6;
const GROUP_NEST_MIN_PAD_X = 4;
// How much lower each enclosing level draws its bottom edge. The header band
// above grows the same way, so a nested frame is inset on all four sides
// rather than sharing a line with the box that contains it.
const GROUP_NEST_INSET_Y = 6;
const GROUP_PADDING_TOP = 22;
const GROUP_PADDING_BOTTOM = 8;
const GROUP_LABEL_SIZE = 11;
const GROUP_LABEL_WEIGHT = 'bold';

/**
 * How far below the participant boxes a group frame at this depth closes. An
 * OUTER frame reaches lower so an inner one clears it; a flat diagram is
 * `maxGroupDepth === 0` and gets exactly GROUP_PADDING_BOTTOM.
 */
function groupBottomPad(depth: number, maxGroupDepth: number): number {
  return GROUP_PADDING_BOTTOM + (maxGroupDepth - depth) * GROUP_NEST_INSET_Y;
}

function isSectionCollapsed(
  sec: SequenceSection,
  collapsedSections: ReadonlySet<number> | undefined
): boolean {
  return collapsedSections?.has(sec.lineNumber) ?? false;
}

// ── Folded blocks (#2959) ─────────────────────────────────

/** A folded `if` / `loop` / `parallel` block, drawn as one band. */
interface BlockFold {
  readonly block: SequenceBlock;
  /**
   * The fold-set key: the block's line for a whole block, the branch's key
   * for one folded branch of an open frame (#2960).
   */
  readonly key: number;
  /** Set when only this branch of the block is folded. */
  readonly arm?: SequenceBlockArm;
  /** Every message inside it, nested blocks and sections included, ascending. */
  readonly msgIndices: readonly number[];
  /** Those messages' elements, in source order — the folded block's children. */
  readonly msgElements: readonly SequenceElement[];
  /** Notes inside it that would be drawn. */
  readonly notes: number;
  /**
   * A strip standing for several neighbouring branches of a picked block
   * (#2961), in source order; `arm` is the first. The others own no band: the
   * fold is registered under each key.
   */
  readonly merged?: readonly SequenceBlockArm[];
  /** A strip of a block with a pick: drawn at lower contrast (#2961). */
  readonly faded?: boolean;
  /** The picked branch, folded by the reader: its strip keeps the mark (#2961). */
  readonly picked?: boolean;
}

/** A faded strip's contrast: the strips a pick leaves, over the ground (#2961). */
const FADED_STRIP_OPACITY = 0.45;
/** From a label's end to a pick control's target. */
const PICK_LABEL_GAP = 6;

/** A band's height: label row, marks row and the collapse bar. */
const FOLD_BAND_HEIGHT = 40;
/** From the band's top down to its label's baseline. */
const FOLD_BAND_LABEL_BASELINE = 14;
/** A branch strip's gap to the frame's side, so the frame still shows. */
const BRANCH_STRIP_INSET = 3;
/** From the band's top down to its row of participant marks. */
const FOLD_BAND_MARK_OFFSET = 28;
/** Proxy steps stand for a folded block in the layout and draw nothing. */
const FOLD_STEP_FROM = '\u0000fold';

/** The branches of a block, the `if` branch first. */
function blockBranches(block: SequenceBlock): (readonly SequenceElement[])[] {
  return [
    block.children,
    ...(block.elseIfBranches ?? []).map((b) => b.children),
    block.elseChildren,
  ];
}

/** What a fold would hide: its messages (ascending), their elements, notes. */
function foldContents(
  branches: readonly (readonly SequenceElement[])[],
  startLine: number,
  messages: readonly SequenceMessage[]
): {
  msgIndices: number[];
  elements: SequenceElement[];
  notes: number;
} {
  // By line number: the collapse projection copies messages[] and elements[].
  const msgLineToIdx = new Map<number, number>();
  messages.forEach((m, i) => msgLineToIdx.set(m.lineNumber, i));
  const out: SequenceElement[] = [];
  let notes = 0;
  let lastLine = startLine;
  const walk = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      lastLine = Math.max(
        lastLine,
        isSequenceNote(el) ? el.endLineNumber : el.lineNumber
      );
      if (isSequenceBlock(el)) {
        for (const branch of blockBranches(el)) walk(branch);
      } else if (isSequenceNote(el)) {
        notes += 1;
      } else if (!isSequenceSection(el)) {
        out.push(el);
      }
    }
  };
  for (const branch of branches) walk(branch);
  const claimed = new Set<number>();
  for (const m of out) {
    const idx = msgLineToIdx.get(m.lineNumber);
    if (idx !== undefined) claimed.add(idx);
  }
  // A message the group-collapse projection dropped from `elements`
  // (an unlabeled one between members of one collapsed group) is
  // still drawn from `messages`: claim it by line, or it leaks out.
  messages.forEach((m, i) => {
    if (m.lineNumber > startLine && m.lineNumber <= lastLine) claimed.add(i);
  });
  return {
    msgIndices: [...claimed].sort((x, y) => x - y),
    elements: out,
    notes,
  };
}

/** A block folded whole, or null when it holds no message. */
function wholeFoldOf(
  block: SequenceBlock,
  messages: readonly SequenceMessage[]
): BlockFold | null {
  const inner = foldContents(blockBranches(block), block.lineNumber, messages);
  if (inner.msgIndices.length === 0) return null;
  return {
    block,
    key: block.lineNumber,
    msgIndices: inner.msgIndices,
    msgElements: inner.elements,
    notes: inner.notes,
  };
}

/** One branch of an `if` folded to a strip, or null when it holds no message. */
function armFoldOf(
  block: SequenceBlock,
  arm: SequenceBlockArm,
  messages: readonly SequenceMessage[]
): BlockFold | null {
  const inner = foldContents([arm.children], arm.openLine, messages);
  if (inner.msgIndices.length === 0) return null;
  return {
    block,
    key: arm.key,
    arm,
    msgIndices: inner.msgIndices,
    msgElements: inner.elements,
    notes: inner.notes,
  };
}

/**
 * The strip a pick leaves for a run of neighbouring unpicked branches
 * (#2961): one fold holding every message in them, faded. A run of one is the
 * branch's own strip. Null when the run holds no message.
 */
function pickRunFold(
  block: SequenceBlock,
  run: readonly SequenceBlockArm[],
  messages: readonly SequenceMessage[]
): BlockFold | null {
  const first = run[0]!;
  const inner = foldContents(
    run.map((a) => a.children),
    first.openLine,
    messages
  );
  if (inner.msgIndices.length === 0) return null;
  return {
    block,
    key: first.key,
    arm: first,
    msgIndices: inner.msgIndices,
    msgElements: inner.elements,
    notes: inner.notes,
    faded: true,
    ...(run.length > 1 && { merged: run }),
  };
}

/** A fold under every branch key it covers: a merged strip owns several. */
function foldsByKey(folds: readonly BlockFold[]): Map<number, BlockFold> {
  const out = new Map<number, BlockFold>();
  for (const f of folds) {
    out.set(f.key, f);
    for (const a of f.merged ?? []) out.set(a.key, f);
  }
  return out;
}

/**
 * Whether a block reads as folded whole (#2960): its own line is in `folded`,
 * or every branch that holds a message is. State is per branch; folding the
 * last open one is what a reader means by folding the block, so it draws as
 * the one band rather than as a frame holding only strips.
 */
function isBlockFoldedWhole(
  block: SequenceBlock,
  folded: ReadonlySet<number>,
  messages: readonly SequenceMessage[],
  picked: ReadonlySet<number>
): boolean {
  if (folded.has(block.lineNumber)) return true;
  // A pick keeps its branch on show, even a branch with nothing in it (its
  // messages hidden by tag): the block is a frame of strips, never one band.
  const pick = pickedSequenceArm(block, picked);
  if (pick && !folded.has(pick.key)) return false;
  const withMessages = sequenceBlockArms(block).filter(
    (a) => armFoldOf(block, a, messages) !== null
  );
  return (
    withMessages.length > 0 && withMessages.every((a) => folded.has(a.key))
  );
}

/**
 * The blocks and branches drawn folded: those in `folded` that hold at least
 * one message, outermost only — a fold inside a folded block is hidden with
 * it and keeps its own state for when the parent opens. A block under a
 * collapsed section is hidden with the section, so it is not a band of its
 * own.
 */
function findBlockFolds(
  elements: readonly SequenceElement[],
  messages: readonly SequenceMessage[],
  folded: ReadonlySet<number>,
  collapsedSections: ReadonlySet<number> | undefined,
  picked: ReadonlySet<number>
): BlockFold[] {
  if (folded.size === 0) return [];
  const folds: BlockFold[] = [];
  const visit = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      if (!isSequenceBlock(el)) continue;
      if (isBlockFoldedWhole(el, folded, messages, picked)) {
        const fold = wholeFoldOf(el, messages);
        if (fold) {
          folds.push(fold);
          continue;
        }
      }
      const arms = sequenceBlockArms(el);
      if (arms.length === 0) {
        for (const branch of blockBranches(el)) visit(branch);
        continue;
      }
      const pick = pickedSequenceArm(el, picked);
      for (let i = 0; i < arms.length; i++) {
        const arm = arms[i]!;
        if (pick && arm.key !== pick.key && folded.has(arm.key)) {
          // Neighbouring branches a pick left folded are one strip (#2961).
          let end = i;
          while (
            end + 1 < arms.length &&
            arms[end + 1]!.key !== pick.key &&
            folded.has(arms[end + 1]!.key)
          ) {
            end++;
          }
          const run = arms.slice(i, end + 1);
          const fold = pickRunFold(el, run, messages);
          if (fold) folds.push(fold);
          else for (const a of run) visit(a.children);
          i = end;
          continue;
        }
        const fold = folded.has(arm.key) ? armFoldOf(el, arm, messages) : null;
        if (fold)
          folds.push(pick?.key === arm.key ? { ...fold, picked: true } : fold);
        else visit(arm.children);
      }
    }
  };
  let sectionFolded = false;
  for (const el of elements) {
    if (isSequenceSection(el)) {
      sectionFolded = collapsedSections?.has(el.lineNumber) ?? false;
    } else if (!sectionFolded) {
      visit([el]);
    }
  }
  return folds;
}

/**
 * The element tree as laid out: each folded block keeps only its messages,
 * flat, which a single proxy step stands for. Its notes, sections and nested
 * blocks are hidden with it.
 */
function stripBlockFolds(
  els: readonly SequenceElement[],
  foldByKey: ReadonlyMap<number, BlockFold>
): readonly SequenceElement[] {
  if (foldByKey.size === 0) return els;
  return els.map((el): SequenceElement => {
    if (!isSequenceBlock(el)) return el;
    const fold = foldByKey.get(el.lineNumber);
    if (fold && !fold.arm) {
      // Its branches go with it: only the flat messages stay.
      const stripped: SequenceBlock = {
        kind: 'block',
        type: el.type,
        label: el.label,
        lineNumber: el.lineNumber,
        children: fold.msgElements,
        elseChildren: [],
        ...(el.elseLineNumber !== undefined && {
          elseLineNumber: el.elseLineNumber,
        }),
        ...(el.collapsed && { collapsed: true }),
      };
      return stripped;
    }
    // A folded branch keeps its frame; the branch holds only its flat
    // messages, which one proxy step stands for (#2960).
    // A branch a merged strip absorbed holds nothing: the strip's first
    // branch holds every message in it (#2961).
    const branch = (
      key: number,
      children: readonly SequenceElement[]
    ): readonly SequenceElement[] => {
      const fold = foldByKey.get(key);
      if (!fold) return stripBlockFolds(children, foldByKey);
      return fold.key === key ? fold.msgElements : [];
    };
    return {
      ...el,
      children: branch(-el.lineNumber, el.children),
      elseChildren:
        el.elseLineNumber !== undefined
          ? branch(el.elseLineNumber, el.elseChildren)
          : stripBlockFolds(el.elseChildren, foldByKey),
      ...(el.elseIfBranches && {
        elseIfBranches: el.elseIfBranches.map((b) => ({
          ...b,
          children: branch(b.lineNumber, b.children),
        })),
      }),
    };
  });
}

/**
 * A folded band's label: the block's own line, then what it hides —
 * `if score below 0.8 (2 branches, 5 messages)`. Branches only when there is
 * more than one; notes only when there are some; nested blocks never.
 */
function blockFoldLabel(
  fold: BlockFold,
  hidden?: ReadonlyMap<number, unknown>
): string {
  return `${blockFoldHead(fold)} (${blockFoldCounts(fold, hidden)})`;
}

/** What a fold's label and accessible name start with. */
function blockFoldHead(fold: BlockFold): string {
  if (fold.merged)
    return fold.merged.map((a) => armName(fold.block, a)).join(', ');
  return fold.arm ? fold.arm.head : blockHead(fold.block);
}

/** A branch as a merged strip names it: its condition, or `else` (#2961). */
function armName(block: SequenceBlock, arm: SequenceBlockArm): string {
  if (arm.kind === 'else') return 'else';
  if (arm.kind === 'elseif') return arm.head.replace(/^else if /, '');
  return block.label || 'if';
}

/** A block's own line as drawn: `if score below 0.8`. */
function blockHead(block: SequenceBlock): string {
  return block.label ? `${block.type} ${block.label}` : block.type;
}

/** What a fold hides — `2 branches, 5 messages` (see {@link blockFoldLabel}). */
function blockFoldCounts(
  fold: BlockFold,
  hidden?: ReadonlyMap<number, unknown>
): string {
  const { block } = fold;
  const plural = (n: number, one: string): string =>
    `${n} ${one}${n === 1 ? '' : 's'}`;
  const branches =
    block.type === 'if' && !fold.arm
      ? 1 +
        (block.elseIfBranches?.length ?? 0) +
        (block.elseLineNumber !== undefined || block.elseChildren.length > 0
          ? 1
          : 0)
      : 1;
  const parts: string[] = [];
  if (branches > 1) parts.push(`${branches} branches`);
  // A view or the legend may hide some of the messages: count honestly,
  // `4 of 7 messages`, never `4 messages` (#2966).
  const total = fold.msgIndices.length;
  const shown = hidden
    ? fold.msgIndices.filter((mi) => !hidden.has(mi)).length
    : total;
  parts.push(
    shown < total
      ? `${String(shown)} of ${plural(total, 'message')}`
      : plural(total, 'message')
  );
  if (fold.notes > 0) parts.push(plural(fold.notes, 'note'));
  return parts.join(', ');
}

/**
 * What folding each block would hide, by the block's line (#2959), and each
 * `if` branch, by its key (#2960) — the count its fold toggle names. A block holding no message is missing: it has
 * nothing to fold, so it gets no toggle.
 */
function blockFoldCountsByLine(
  elements: readonly SequenceElement[],
  messages: readonly SequenceMessage[]
): Map<number, string> {
  const out = new Map<number, string>();
  const walk = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      if (!isSequenceBlock(el)) continue;
      const fold = wholeFoldOf(el, messages);
      if (fold) out.set(el.lineNumber, blockFoldCounts(fold));
      // A branch's own toggle, keyed as the fold set keys it (#2960).
      for (const arm of sequenceBlockArms(el)) {
        const armFold = armFoldOf(el, arm, messages);
        if (armFold) out.set(arm.key, blockFoldCounts(armFold));
      }
      for (const branch of blockBranches(el)) walk(branch);
    }
  };
  walk(elements);
  return out;
}

// ── Hidden tag values (#2962) ─────────────────────────────

/** Prefix of the proxy steps that stand for a strip of hidden messages. */
const HIDDEN_STEP_FROM = '\u0000hidden';
/** A strip's height: a thin rounded row, not a band. */
const HIDDEN_STRIP_HEIGHT = 8;

/** One hidden tag value a message carries: its group and value as written. */
interface HiddenValue {
  readonly group: string;
  readonly value: string;
}

/** A run of consecutive messages hidden by tag value, drawn as one strip. */
interface HiddenRun {
  /** The run's messages, ascending. */
  readonly msgIndices: readonly number[];
}

/** Whether a message carries a tag of its own, in any group. */
function hasOwnTag(m: SequenceMessage): boolean {
  return Object.values(m.metadata ?? {}).some((v) => !!v);
}

/**
 * The call each reply the author wrote answers, by message index, replaying
 * the activation stack (#2962). A reopened bar stands for the call it reopens.
 */
function writtenReplyCalls(steps: readonly RenderStep[]): Map<number, number> {
  const answers = new Map<number, number>();
  const stack: number[] = [];
  steps.forEach((s, j) => {
    if (s.type === 'call') {
      if (s.async || s.from === s.to) return;
      if (!s.resume) {
        stack.push(s.messageIndex);
        return;
      }
      // A reopened bar stands for the call it reopens: the last one between
      // the same two participants before it.
      let call = s.messageIndex;
      for (let k = j - 1; k >= 0; k--) {
        const p = steps[k]!;
        if (
          p.type === 'call' &&
          !p.resume &&
          p.from === s.from &&
          p.to === s.to
        ) {
          call = p.messageIndex;
          break;
        }
      }
      stack.push(call);
      return;
    }
    // A self-call's return was never pushed.
    if (s.from === s.to) return;
    const call = stack.pop();
    if (s.written && call !== undefined) answers.set(s.messageIndex, call);
  });
  return answers;
}

/**
 * The value of one tag group each message is drawn with (#2962): its own
 * tag; for a reply the author wrote with no tag of its own, its call's; else
 * the group's default (spec §1.3), so the legend tells the truth about the
 * untagged messages hiding the default takes away. The same rule
 * `messagesHiddenByTag` hides by.
 */
function drawnTagValues(
  messages: readonly SequenceMessage[],
  replyCalls: ReadonlyMap<number, number>,
  groupKey: string,
  fallback: string | undefined
): (string | undefined)[] {
  const out: (string | undefined)[] = [];
  const valueOf = (i: number, depth: number): string | undefined => {
    if (i in out) return out[i];
    const m = messages[i]!;
    const call = replyCalls.get(i);
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty tag value means no tag
    const own = m.metadata?.[groupKey] || undefined;
    const v =
      own ??
      (call !== undefined && !hasOwnTag(m) && depth < messages.length
        ? valueOf(call, depth + 1)
        : fallback);
    out[i] = v;
    return v;
  };
  messages.forEach((_, i) => valueOf(i, 0));
  return out;
}

/**
 * The messages a reader hid by tag value (#2962). `hidden` is keyed by tag
 * group name (or alias), its values by tag value, both case-insensitive — the
 * share link's `htv` shape. A message is hidden when ANY of its values is
 * hidden; an untagged message carries its group's default value, so hiding
 * the default hides it. A reply the author wrote with no tag of its own
 * follows the call it answers; one with a tag decides for itself.
 */
function messagesHiddenByTag(
  tagGroups: readonly TagGroup[],
  messages: readonly SequenceMessage[],
  steps: readonly RenderStep[],
  hidden: ReadonlyMap<string, ReadonlySet<string>> | undefined
): Map<number, readonly HiddenValue[]> {
  const out = new Map<number, readonly HiddenValue[]>();
  if (!hidden || hidden.size === 0) return out;
  // Each group that has a hidden value: its metadata key, default, values.
  const rules: {
    group: string;
    key: string;
    fallback?: string;
    values: Set<string>;
  }[] = [];
  for (const group of tagGroups) {
    const names = [group.name, group.alias]
      .filter((n): n is string => !!n)
      .map((n) => n.trim().toLowerCase());
    const values = new Set<string>();
    for (const [k, vs] of hidden) {
      if (!names.includes(k.trim().toLowerCase())) continue;
      for (const v of vs)
        if (typeof v === 'string') values.add(v.trim().toLowerCase());
    }
    if (values.size === 0) continue;
    rules.push({
      group: group.name,
      key: tagAttrKey(group.name),
      ...(group.defaultValue !== undefined && {
        fallback: group.defaultValue,
      }),
      values,
    });
  }
  if (rules.length === 0) return out;
  const ownTag = hasOwnTag;
  const hiddenByOwnTags = (m: SequenceMessage): HiddenValue[] => {
    const found: HiddenValue[] = [];
    for (const r of rules) {
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty tag value means no tag
      const value = m.metadata?.[r.key] || r.fallback;
      if (value !== undefined && r.values.has(value.toLowerCase()))
        found.push({ group: r.group, value });
    }
    return found;
  };
  const answers = writtenReplyCalls(steps);
  messages.forEach((m, i) => {
    const call = answers.get(i);
    if (call !== undefined && !ownTag(m)) return;
    const own = hiddenByOwnTags(m);
    if (own.length > 0) out.set(i, own);
  });
  // A reply with no tag of its own follows its call, in source order so a
  // reply to a reply follows too.
  for (const [reply, call] of [...answers].sort((a, b) => a[0] - b[0])) {
    const byCall = out.get(call);
    if (!ownTag(messages[reply]!) && byCall) out.set(reply, byCall);
  }
  return out;
}

/**
 * Group hidden messages into strips (#2962): each run of consecutive hidden
 * messages in one branch, section or block body is one strip. A visible
 * message, a section, or a nested block ends the run; a note does not (notes
 * stay, and hang below the strip). Messages already folded away are skipped.
 */
function findHiddenRuns(
  elements: readonly SequenceElement[],
  messages: readonly SequenceMessage[],
  hidden: ReadonlySet<number>
): HiddenRun[] {
  if (hidden.size === 0) return [];
  const msgLineToIdx = new Map<number, number>();
  messages.forEach((m, i) => msgLineToIdx.set(m.lineNumber, i));
  const runs: HiddenRun[] = [];
  const walk = (els: readonly SequenceElement[]): void => {
    let run: number[] = [];
    const close = (): void => {
      if (run.length > 0) runs.push({ msgIndices: run });
      run = [];
    };
    for (const el of els) {
      if (isSequenceNote(el)) continue;
      if (isSequenceSection(el)) {
        close();
        continue;
      }
      if (isSequenceBlock(el)) {
        close();
        for (const branch of blockBranches(el)) walk(branch);
        continue;
      }
      const idx = msgLineToIdx.get(el.lineNumber);
      if (idx === undefined) continue;
      if (hidden.has(idx)) run.push(idx);
      else close();
    }
    close();
  };
  walk(elements);
  return runs;
}

/**
 * A strip's label: the autonumber range it holds (`3–4 hidden`, `3 hidden`),
 * or how many messages without autonumber (`2 hidden`). Numbers never change
 * when messages hide (spec §2.7).
 */
function hiddenRunLabel(
  run: HiddenRun,
  numberOf: ((mi: number) => number | undefined) | null
): string {
  if (numberOf) {
    const first = numberOf(run.msgIndices[0]!);
    const last = numberOf(run.msgIndices[run.msgIndices.length - 1]!);
    if (first !== undefined && last !== undefined) {
      return first === last ? `${first} hidden` : `${first}–${last} hidden`;
    }
  }
  return `${run.msgIndices.length} hidden`;
}

/** The element tree with every note removed, when `drop` is set. */
function withoutNotes(
  els: readonly SequenceElement[],
  drop: boolean
): readonly SequenceElement[] {
  if (!drop) return els;
  return els
    .filter((el) => !isSequenceNote(el))
    .map((el) =>
      isSequenceBlock(el)
        ? {
            ...el,
            children: withoutNotes(el.children, true),
            elseChildren: withoutNotes(el.elseChildren, true),
            ...(el.elseIfBranches && {
              elseIfBranches: el.elseIfBranches.map((b) => ({
                ...b,
                children: withoutNotes(b.children, true),
              })),
            }),
          }
        : el
    );
}

/** Where one note is drawn: its lane column and its row. */
interface NoteLayout {
  topY: number;
  /** The side it hangs on, after flipping an edge note inward. */
  position: 'left' | 'right';
  /** The column's left edge, relative to the note's own lifeline. */
  dx: number;
  /** The column's width: every note in a lane shares it (#2978). */
  width: number;
  /** Width available to the wrapped text inside the card. */
  textWidth: number;
  /** Drawn as the `...` chip rather than the card (#2981). */
  collapsed: boolean;
}

/**
 * A note's folded-corner card and the lines of text set in it, or — when
 * collapsed — its `...` chip, in which case `x`/`y`/`width`/`height` are the
 * chip's and `lines` is empty.
 */
interface NoteBox {
  collapsed: boolean;
  /** The side it hangs on, after flipping an edge note inward. */
  position: 'left' | 'right';
  /**
   * The tether to the owning participant: from a dot at `dotX` (its lifeline,
   * or the edge of an activation bar active at `y`) to the card's near edge.
   */
  leader: { dotX: number; endX: number; y: number };
  x: number;
  y: number;
  width: number;
  height: number;
  lines: Array<{
    kind: WrappedDescLine['kind'];
    text: string;
    x: number;
    y: number;
    /** Where a bullet's glyph sits, on a bullet's first line only. */
    bulletX?: number;
  }>;
}

/** One activation bar, index-aligned with `activations`. */
interface ActivationBar {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Still open at a step-through's cut (#2970): it fades out there. */
  fadeOut?: boolean;
}

/** Where a step's arrow is drawn, index-aligned with `renderSteps`. */
type MessageArrow =
  | {
      kind: 'self';
      /** The loop leaves and re-enters the bar's right edge here. */
      x: number;
      loopX: number;
      y: number;
      /** Bottom of the loop, where the arrowhead lands. */
      returnY: number;
      label: { x: number; y: number };
    }
  | {
      kind: 'call' | 'return';
      x1: number;
      x2: number;
      y: number;
      label: { x: number; y: number };
    };

/** A participant's mark on a collapsed section's band. */
interface SectionMark {
  participantId: string;
  x: number;
  /** Absent from the fold — drawn hollow and faint. */
  part?: SectionParticipation;
  radius: number;
}

interface SectionRegion {
  section: SequenceSection;
  msgIndices: number[]; // message indices belonging to this section
}

/** An expanded group's frame. */
interface GroupFrame {
  group: SequenceGroup;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The strip above the member boxes — the collapse toggle's hit area. */
  headerHeight: number;
  labelX: number;
  labelY: number;
}

/** A member dot's radius inside a collapsed group box (#2906). */
const COLLAPSED_DOT_RADIUS = 3;
/**
 * Past this many members a collapsed group draws one dot per tag value with a
 * count, not one per member: the row's width then follows the tag count (#2906).
 */
export const COLLAPSED_DOT_CAP = 8;

interface CollapsedMemberDot {
  /** The member's value in the active tag group; undefined when untagged. */
  value: string | undefined;
  /** The member's participant id, when the dot stands for one member. */
  id?: string;
  /** How many members share the value, when the row folds to one per tag. */
  count?: number;
  /**
   * The members a folded dot stands for, so a selection can light the dot
   * when any of them talks to the selected participant (#2985).
   */
  ids?: string[];
}

/**
 * The dots a collapsed group draws for its members: one per member up to
 * `COLLAPSED_DOT_CAP`, past it one per tag value in first-seen order, with
 * untagged members last.
 */
export function collapsedMemberDots(
  memberIds: readonly string[],
  tagOf: (id: string) => string | undefined
): CollapsedMemberDot[] {
  if (memberIds.length <= COLLAPSED_DOT_CAP) {
    return memberIds.map((id) => ({ value: tagOf(id), id }));
  }
  const counts = new Map<
    string,
    { value: string; count: number; ids: string[] }
  >();
  const untagged: string[] = [];
  for (const id of memberIds) {
    const value = tagOf(id);
    if (!value) {
      untagged.push(id);
      continue;
    }
    const key = value.toLowerCase();
    const hit = counts.get(key);
    if (hit) {
      hit.count++;
      hit.ids.push(id);
    } else counts.set(key, { value, count: 1, ids: [id] });
  }
  const dots: CollapsedMemberDot[] = [...counts.values()];
  if (untagged.length > 0) {
    dots.push({ value: undefined, count: untagged.length, ids: untagged });
  }
  return dots;
}

/** A collapsed group, drawn as one box standing in its participant column. */
interface CollapsedGroupBox {
  /** The group's name — its label. Keyed by collapsedGroupId, which may differ. */
  name: string;
  lineNumber: number;
  depth: number;
  participantIds: readonly string[];
  metadata?: Record<string, string>;
  /** How far the box reaches above and below an ordinary participant box. */
  padTop: number;
  padBottom: number;
  /** The whole box, top `-padTop` in the participant's own coordinates. */
  height: number;
  /** The name's centre line, in the box above the collapse bar. */
  nameY: number;
}

/** Text set inside a frame, at its baseline's left end. */
interface FrameLabel {
  x: number;
  y: number;
  text: string;
  /** Its lines as drawn, top down, when it wraps (#3237); else `text`. */
  lines?: MessageLabelLines | undefined;
}

/** The line opening an `else if` or `else` branch inside a block frame. */
/** A branch's pick control: the target icon, filled once picked (#2961). */
interface BranchPick {
  /** The branch's key, as `pb` keys it. */
  key: number;
  picked: boolean;
  /** The block's other branches: what a pick folds. */
  others: number;
}

interface BlockDivider {
  x1: number;
  x2: number;
  y: number;
  label: FrameLabel;
  /** Source line of the branch, when it has one. */
  lineNumber?: number;
  /** The branch's toggle: its fold-set key, what folding it hides, its area (#2960). */
  fold?: {
    key: number;
    counts: string;
    y: number;
    height: number;
    pick?: BranchPick;
  };
}

/** An `if` / `loop` / … block's frame, in the order they are drawn. */
interface BlockFrame {
  lineNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label: FrameLabel;
  dividers: BlockDivider[];
  /** What folding it would hide; absent when it holds no message (#2959). */
  foldCounts?: string;
  /** The `if` arm's own fold, for Alt-click on the top label (#2960). */
  ifArm?: { key: number; counts: string; pick?: BranchPick };
  /** Cut by a step-through (#2970): top and sides only, to the cut. */
  openBottom?: boolean;
}

/** A section's band across the diagram and the label set on it. */
interface SectionBand {
  region: SectionRegion;
  collapsed: boolean;
  /** The band's centre line — the section's divider Y. */
  y: number;
  x: number;
  width: number;
  height: number;
  labelText: string;
  labelX: number;
  labelBaseline: number;
  labelWidth: number;
  /** Where a collapsed band's participant marks sit. */
  markY: number;
  /** A collapsed band's marks, one per participant, in column order. */
  marks: SectionMark[];
  /** The hairline between the outermost columns a fold touches, if two do. */
  reach: { x1: number; x2: number } | null;
}

/** A folded block's band, drawn where its frame would be (#2959). */
interface FoldBand {
  /** The fold-set key: the block's line, or a folded branch's key (#2960). */
  key: number;
  /** Source line the toggle jumps to; the branch's own line for a strip. */
  lineNumber: number;
  /** An `if` block's branch keys, on a whole-block band (#2960). */
  armKeys?: number[];
  /** A strip for one branch, not a band for the block (#2960). */
  branch?: true;
  x: number;
  y: number;
  width: number;
  height: number;
  label: FrameLabel;
  /** What the fold hides — the label's bracketed part. */
  foldCounts: string;
  /** The block's own line, for the toggle's accessible name. */
  head: string;
  /** A strip of a block with a pick: drawn at lower contrast (#2961). */
  faded?: true;
  /** The picked branch folded by the reader: the strip keeps its mark. */
  pick?: BranchPick;
  /** One mark per lifeline the band spans, in column order. */
  marks: SectionMark[];
  markY: number;
  reach: { x1: number; x2: number } | null;
}

/** A strip standing for a run of messages hidden by tag value (#2962). */
interface HiddenStrip {
  /** Source line of the run's first message. */
  lineNumber: number;
  x1: number;
  x2: number;
  /** The strip's centre line — its row's Y. */
  y: number;
  height: number;
  /** `3–4 hidden`, or `2 hidden` without autonumber. */
  label: string;
  /** What it holds, one entry per message: `3 score(order) · Internal`. */
  holds: string[];
  /** The hidden values it holds, as lower-case `group:value`, for undo. */
  values: string[];
  /** The same values as the author wrote them, for the hover text. */
  valueNames: string[];
  /** One mark per lifeline the run touches: filled sent, ring received. */
  marks: SectionMark[];
}

/** Everything `renderSequenceDiagram` draws from — see {@link layoutSequence}. */
interface SequenceLayout {
  ctx: ScaleContext;
  /** The view laid out: collapsed groups already folded into one column. */
  participants: SequenceParticipant[];
  messages: readonly SequenceMessage[];
  elements: readonly SequenceElement[];
  groups: readonly SequenceGroup[];
  effectiveCollapsedGroups: Set<number>;
  /** Groups fit to width folded (#2969), in the order it folded them. */
  fitFolded: number[];
  /** Laid out under the reader's Show all: full size, nothing fit folded. */
  fitShowAll: boolean;
  activeTagGroup: string | undefined;
  /** The steps drawn, in order; every per-step array below shares its index. */
  renderSteps: RenderStep[];
  stepLabels: string[];
  /** Each step's label as drawn: wrapped, and cut at MSG_LABEL_MAX_LINES. */
  stepLabelLines: MessageLabelLines[];
  stepYPositions: number[];
  /** Where each step's slot starts, above any section band before it. */
  stepTopY: number[];
  labelRoomBefore: number[];
  activations: (Activation & {
    implicitEnd: boolean;
    endsAfterLast: boolean;
  })[];
  /** `null` for a bar whose participant has no column in this view. */
  activationBars: (ActivationBar | null)[];
  /** `null` for a step drawn by another (a self-call's return) or off the view. */
  messageArrows: (MessageArrow | null)[];
  msgToFirstStep: Map<number, number>;
  msgToLastStep: Map<number, number>;
  /** Section divider Y, keyed by the section's line number. */
  sectionYPositions: Map<number, number>;
  sectionRegions: SectionRegion[];
  sectionMsgCounts: Map<number, number>;
  noteLayouts: Map<SequenceNote, NoteLayout>;
  /** Every note whose participant has a column. */
  noteBoxes: Map<SequenceNote, NoteBox>;
  /** Lifeline X, keyed by participant id. */
  participantX: Map<string, number>;
  participantStartY: number;
  lifelineStartY0: number;
  lifelineLength: number;
  /**
   * Each lifeline's runs of dashes, top to bottom, keyed by participant id —
   * starting below a collapsed group's box, and cut
   * around every section label it crosses.
   */
  lifelines: Map<string, Array<[number, number]>>;
  /** Expanded groups' frames, outermost first — the order they are drawn. */
  groupFrames: GroupFrame[];
  /** Collapsed groups, keyed by the participant id that stands for each. */
  collapsedGroupBoxes: Map<string, CollapsedGroupBox>;
  blockFrames: BlockFrame[];
  foldBands: FoldBand[];
  hiddenStrips: HiddenStrip[];
  /** A row is kept under the legend for `Show all` (#2962). */
  showAllRow: boolean;
  /** Step-through (#2970): where the drawing stops; absent, it does not. */
  stepCut?: StepCut;
  /** The call each written reply answers, by message index (#2962). */
  replyCalls: Map<number, number>;
  sectionBands: SectionBand[];
  maxGroupDepth: number;
  svgWidth: number;
  totalHeight: number;
  showTitle: boolean;
  titleOffset: number;
  noLegend: boolean;
  legendConfig: LegendConfig;
  header: InlineHeaderGeometry;
  // Sizes after scaling to the width available.
  sTopMargin: number;
  sBoxW: number;
  sBoxH: number;
  /** Height of an actor's stick figure; its name fills the rest of sBoxH. */
  sActorFigureH: number;
  sLabelFontSize: number;
  sLabelTextWidth: number;
  sGroupLabelSize: number;
  sActivationWidth: number;
  ACTIVATION_NEST_OFFSET: number;
  sArrowheadW: number;
  sArrowheadH: number;
  sSelfCallWidth: number;
  sSelfCallHeight: number;
  sNoteFold: number;
  sNoteFontSize: number;
  sNoteGap: number;
  sNoteLineH: number;
  sNotePadH: number;
  sNotePadV: number;
}

/**
 * Lay a sequence diagram out without drawing it: the participant columns, the
 * Y of every step, section divider and note, the activation bars and the
 * canvas size. Pure — no DOM, no SVG; the caller passes the width it has.
 * Returns `null` when there is no participant to lay out.
 */
export function layoutSequence(
  parsed: ParsedSequenceDgmo,
  containerWidth: number,
  callerOptions?: SequenceRenderOptions
): SequenceLayout | null {
  const options = withView(parsed, callerOptions);
  if (options?.step === undefined)
    return layoutFitted(parsed, containerWidth, options);
  // Step-through (#2970): laid out under the step's folds, then cut.
  const at = stepThrough(parsed, options, options.step);
  // A fold a step opened stays open under a pick (#2961): the pick folds
  // every branch it does not list as opened.
  const stepOpened = [...blocksFolded(parsed, options)].filter(
    (k) => !at.collapsedBlocks.has(k)
  );
  const layout = layoutFitted(parsed, containerWidth, {
    ...options,
    collapsedSections: at.collapsedSections,
    collapsedBlocks: at.collapsedBlocks,
    ...(stepOpened.length > 0 && {
      openedBranches: new Set([
        ...(options.openedBranches ?? []),
        ...stepOpened,
      ]),
    }),
  });
  return layout && { ...layout, stepCut: stepCutOf(layout, at) };
}

function layoutFitted(
  parsed: ParsedSequenceDgmo,
  containerWidth: number,
  options?: SequenceRenderOptions
): SequenceLayout | null {
  const fit = options?.fitToWidth;
  if (!fit || options?.exportWidth || !(containerWidth > 0))
    return layoutScaled(parsed, containerWidth, options);
  // Show all (#2969): nothing folds to fit and nothing shrinks — full size,
  // and the host's frame scrolls sideways.
  if (typeof fit === 'object' && fit.showAll) {
    const full = layoutSequencePass(
      parsed,
      containerWidth,
      options,
      ScaleContext.identity()
    );
    return full && { ...full, fitShowAll: true };
  }
  const fits = (layout: SequenceLayout | null): boolean =>
    !layout || (!layout.ctx.isBelowFloor && layout.svgWidth <= containerWidth);
  // A diagram that fits as it is draws as it is: no wrap, no fold, no chip.
  const asIs = layoutScaled(parsed, containerWidth, options);
  if (fits(asIs)) return asIs;
  // Fit to width (#2969): first wrap each label wider than its arrow onto two
  // lines — cheaper than folding a group — then fold groups, cheapest first,
  // until the diagram fits the container above the text floor. Nothing left
  // to fold → the last layout, which shrinks to the floor and goes fluid as
  // ever.
  const start =
    options.collapsedGroups ??
    new Set(parsed.groups.filter((g) => g.collapsed).map((g) => g.lineNumber));
  const keepOpen = typeof fit === 'object' ? fit.keepOpen : undefined;
  const layouts = new Map<string, SequenceLayout | null>();
  const layoutFor = (collapsedGroups: ReadonlySet<number>) => {
    const key = [...collapsedGroups].sort((a, b) => a - b).join(',');
    if (!layouts.has(key))
      layouts.set(
        key,
        layoutScaled(
          parsed,
          containerWidth,
          { ...options, collapsedGroups: new Set(collapsedGroups) },
          { wrapLabels: true }
        )
      );
    return layouts.get(key)!;
  };
  const plan = planSequenceFit(
    parsed,
    (collapsedGroups) => fits(layoutFor(collapsedGroups)),
    start,
    keepOpen
  );
  const layout = layoutFor(plan.collapsedGroups);
  return layout && { ...layout, fitFolded: plan.folded };
}

// ── Step-through (#2970) ──────────────────────────────────

/** The author's folds and the messages hidden by tag, as steps see them. */
function stepFolds(
  parsed: ParsedSequenceDgmo,
  options: SequenceRenderOptions | undefined
): {
  collapsedSections: ReadonlySet<number> | undefined;
  collapsedBlocks: ReadonlySet<number>;
  hiddenLines: Set<number>;
} {
  const hidden = messagesHiddenByTag(
    parsed.tagGroups,
    parsed.messages,
    buildRenderSequence(
      parsed.messages,
      collectBranchPoints(parsed.elements, parsed.messages)
    ),
    options?.hiddenTagValues
  );
  const hiddenLines = new Set<number>();
  for (const mi of hidden.keys()) {
    const message = parsed.messages[mi];
    if (message) hiddenLines.add(message.lineNumber);
  }
  return {
    collapsedSections: options?.collapsedSections,
    collapsedBlocks: blocksFolded(parsed, options),
    hiddenLines,
  };
}

/**
 * The fold set a render draws under: the host's `collapsedBlocks` (or the
 * source's markers), plus what a pick folds (#2961).
 */
function blocksFolded(
  parsed: ParsedSequenceDgmo,
  options: SequenceRenderOptions | undefined
): Set<number> {
  return foldsWithPicks(
    parsed,
    options?.collapsedBlocks ?? collapsedSequenceBlockLinesFromSource(parsed),
    options?.pickedBranches ?? EMPTY_KEYS,
    options?.openedBranches ?? EMPTY_KEYS
  );
}

const EMPTY_KEYS: ReadonlySet<number> = new Set();

/**
 * The options with the chosen view's state under every part the host left
 * out (#2966). The host's own parts are the reader's and stay. Idempotent.
 */
function withView(
  parsed: ParsedSequenceDgmo,
  options: SequenceRenderOptions | undefined
): SequenceRenderOptions | undefined {
  if (!options?.view) return options;
  const view = resolveSequenceView(parsed, options.view);
  if (!view.found) return options;
  const s = view.state;
  return {
    ...options,
    collapsedGroups: options.collapsedGroups ?? s.collapsedGroups,
    collapsedSections: options.collapsedSections ?? s.collapsedSections,
    collapsedBlocks: options.collapsedBlocks ?? s.collapsedBlocks,
    pickedBranches: options.pickedBranches ?? s.pickedBranches,
    openedBranches: options.openedBranches ?? s.openedBranches,
    hiddenTagValues: options.hiddenTagValues ?? s.hiddenTagValues,
    ...(options.activeTagGroup === undefined &&
      s.activeTagGroup !== undefined && { activeTagGroup: s.activeTagGroup }),
  };
}

/**
 * The steps of a step-through (#2970), in order, under the same folds and
 * hidden tags a render with these options draws: one per message the author
 * wrote, a message hidden by tag excepted, and one per folded section or
 * block. Step `k` shows the first `k`; pass `steps[k - 1].line` as
 * `step` to draw it.
 */
export function sequenceSteps(
  parsed: ParsedSequenceDgmo,
  options?: SequenceRenderOptions
): SequenceStep[] {
  return collectSequenceSteps(
    parsed,
    stepFolds(parsed, withView(parsed, options))
  );
}

interface StepAt {
  steps: SequenceStep[];
  /** Steps shown: `steps[0..index-1]`. */
  index: number;
  collapsedSections: Set<number>;
  collapsedBlocks: Set<number>;
  /** Blocks with a step shown and a step still to come: no bottom edge yet. */
  openBlocks: Set<number>;
}

function stepThrough(
  parsed: ParsedSequenceDgmo,
  options: SequenceRenderOptions | undefined,
  line: number
): StepAt {
  const folds = stepFolds(parsed, options);
  const steps = collectSequenceSteps(parsed, folds);
  const index = stepIndexAtLine(steps, line);
  const next = index < steps.length ? steps[index]!.line : Infinity;
  const openBlocks = new Set<number>();
  // The last line inside each block, nested content included.
  const lastLine = (els: readonly SequenceElement[]): number => {
    let max = -Infinity;
    for (const el of els) {
      max = Math.max(
        max,
        el.kind === 'note' ? el.endLineNumber : el.lineNumber
      );
      if (isSequenceBlock(el)) {
        max = Math.max(
          max,
          lastLine(el.children),
          lastLine(el.elseChildren),
          ...(el.elseIfBranches ?? []).map((b) => lastLine(b.children))
        );
        if (el.lineNumber < next && max >= next) openBlocks.add(el.lineNumber);
      }
    }
    return max;
  };
  lastLine(parsed.elements);
  return {
    steps,
    index,
    openBlocks,
    ...foldsAtStep(
      steps,
      index,
      folds.collapsedSections,
      folds.collapsedBlocks
    ),
  };
}

/** Where a step-through's drawing stops (#2970). */
interface StepCut {
  /** Steps shown, and how many there are. */
  index: number;
  count: number;
  /** The last step shown's line; `0` at step 0. */
  last: number;
  /** The next step's line; `Infinity` on the last step. */
  next: number;
  /** The first render step not drawn. */
  fromStep: number;
  /** The top of the next step's slot: nothing below it is drawn but lifelines. */
  y: number;
  openBlocks: ReadonlySet<number>;
}

function stepCutOf(layout: SequenceLayout, at: StepAt): StepCut {
  const { steps, index } = at;
  const last = index > 0 ? steps[index - 1]!.line : 0;
  const next = index < steps.length ? steps[index]!.line : Infinity;
  let fromStep = layout.renderSteps.length;
  let y = Infinity;
  if (next !== Infinity) {
    // Everything above the next step: render steps are in Y order, so an
    // inferred return drawn below the next message waits for it too.
    const s = layout.renderSteps.findIndex(
      (step) => (layout.messages[step.messageIndex]?.lineNumber ?? -1) >= next
    );
    if (s >= 0) {
      fromStep = s;
      y = layout.stepTopY[s]!;
    } else {
      // A folded section after the last message drawn.
      const band = layout.sectionBands.find(
        (b) => b.region.section.lineNumber >= next
      );
      y = band ? band.y - band.height / 2 : layout.totalHeight;
    }
  }
  return {
    index,
    count: steps.length,
    last,
    next,
    fromStep,
    y,
    openBlocks: at.openBlocks,
  };
}

/**
 * The layout as drawn at a step (#2970): later messages, notes, strips,
 * bands and labels are absent; activation bars and open block frames stop
 * at the cut; lifelines run to the foot. A section heading or a block's
 * frame and label waits for the first step under it. Nothing moves.
 */
function cutLayout(layout: SequenceLayout, cut: StepCut): SequenceLayout {
  // The last step draws the whole diagram.
  if (cut.next === Infinity) return layout;
  const { last, next, fromStep, y, openBlocks } = cut;
  const lifelines = new Map<string, Array<[number, number]>>();
  for (const [id, runs] of layout.lifelines) {
    // A run is cut around a section label; one below the cut has no label.
    const merged: Array<[number, number]> = [];
    for (const run of runs) {
      const prev = merged[merged.length - 1];
      if (prev && prev[1] >= y) prev[1] = Math.max(prev[1], run[1]);
      else merged.push([run[0], run[1]]);
    }
    lifelines.set(id, merged);
  }
  return {
    ...layout,
    messageArrows: layout.messageArrows.map((a, i) =>
      i < fromStep ? a : null
    ),
    activationBars: layout.activationBars.map((bar) => {
      if (!bar || bar.y >= y) return null;
      return bar.y + bar.height > y
        ? { ...bar, height: y - bar.y, fadeOut: true }
        : bar;
    }),
    noteBoxes: new Map(
      [...layout.noteBoxes].filter(([note]) => note.lineNumber < next)
    ),
    blockFrames: layout.blockFrames
      .filter((f) => f.lineNumber < last)
      .map((f) => ({
        ...f,
        dividers: f.dividers.filter((d) =>
          d.lineNumber !== undefined ? d.lineNumber < last : d.y < y
        ),
        ...(openBlocks.has(f.lineNumber) && {
          height: Math.max(0, y - f.y),
          openBottom: true,
        }),
      })),
    foldBands: layout.foldBands.filter((b) => b.lineNumber <= last),
    hiddenStrips: layout.hiddenStrips.filter((s) => s.lineNumber < next),
    sectionBands: layout.sectionBands.filter((b) =>
      b.collapsed
        ? b.region.section.lineNumber <= last
        : b.region.section.lineNumber < last
    ),
    lifelines,
  };
}

/**
 * How a fit-to-width layout differs from a plain one (#2969). Internal: the
 * public switch is `SequenceRenderOptions.fitToWidth`.
 */
interface LayoutTweaks {
  /** A one-line label wider than its arrow wraps onto two lines. */
  wrapLabels?: boolean;
}

/** {@link layoutSequence} with no fit: shrink the text to the container. */
function layoutScaled(
  parsed: ParsedSequenceDgmo,
  containerWidth: number,
  options?: SequenceRenderOptions,
  tweaks?: LayoutTweaks
): SequenceLayout | null {
  let layout = layoutSequencePass(
    parsed,
    containerWidth,
    options,
    undefined,
    tweaks
  );
  if (options?.exportWidth) return layout;
  // The first factor fits `participants × gap` only; the margins added after
  // it (group frames, box overhang, edge pad, unscaled 12px message labels)
  // do not shrink at the same rate, so the canvas can still come out wider
  // than the container and the preview scrolls sideways (#1510). Re-measure
  // and tighten until it fits. Width is close to linear in the factor with a
  // large fixed part, so after the first step each step is a secant one — a
  // proportional step crawled (537, 511, 495, 484, 476 in a 450px container).
  // Aim a pixel inside, or the steps only converge from above.
  const target = containerWidth - 1;
  let prev: SequenceLayout | null = null;
  for (let i = 0; i < 4 && layout && !layout.ctx.isBelowFloor; i++) {
    if (layout.svgWidth <= containerWidth) return layout;
    let factor = (layout.ctx.factor * target) / layout.svgWidth;
    if (prev && prev.ctx.factor !== layout.ctx.factor) {
      const slope =
        (prev.svgWidth - layout.svgWidth) /
        (prev.ctx.factor - layout.ctx.factor);
      if (slope > 0)
        factor = layout.ctx.factor - (layout.svgWidth - target) / slope;
    }
    prev = layout;
    layout = layoutSequencePass(
      parsed,
      containerWidth,
      options,
      ScaleContext.fromFactor(factor),
      tweaks
    );
  }
  // Still wider: take the floor, where the root goes fluid and the viewBox
  // scales into the container — never a fixed width past it.
  if (layout && !layout.ctx.isBelowFloor && layout.svgWidth > containerWidth) {
    layout = layoutSequencePass(
      parsed,
      containerWidth,
      options,
      ScaleContext.fromFactor(0),
      tweaks
    );
  }
  return layout;
}

function layoutSequencePass(
  parsed: ParsedSequenceDgmo,
  containerWidth: number,
  options: SequenceRenderOptions | undefined,
  fit?: ScaleContext,
  tweaks?: LayoutTweaks
): SequenceLayout | null {
  const { title, options: parsedOptions } = parsed;

  // Effective collapsed groups. `options.collapsedGroups` is the AUTHORITATIVE
  // desired set when supplied — the app seeds it from the source `collapsed:
  // true` markers and mutates it on toggle (write-through keeps source in sync),
  // so it must NOT be XOR'd against the syntax-declared set (doing so cancelled
  // a seeded set back to expanded). With no set supplied (bare render / CLI),
  // default to the syntax-declared collapsed groups. Mirrors gantt/kanban/state.
  // A one-member group never collapses, whoever asked (isCollapsibleGroup).
  const requestedCollapsedGroups = options?.collapsedGroups
    ? new Set(options.collapsedGroups)
    : new Set(
        parsed.groups.filter((g) => g.collapsed).map((g) => g.lineNumber)
      );
  const collapsibleGroupLines = new Set(
    parsed.groups.filter(isCollapsibleGroup).map((g) => g.lineNumber)
  );
  const effectiveCollapsedGroups = new Set(
    parsed.groups
      .map((g) => g.lineNumber)
      .filter(
        (line) =>
          requestedCollapsedGroups.has(line) && collapsibleGroupLines.has(line)
      )
  );

  // Apply collapse projection before participant ordering
  const collapsed: CollapsedView | null =
    effectiveCollapsedGroups.size > 0
      ? applyCollapseProjection(parsed, effectiveCollapsedGroups)
      : null;

  const messages = collapsed ? collapsed.messages : parsed.messages;
  // `no-notes` (#2981): no note, no leader, no reserved room.
  // The full tree; `elements` below is it with folded blocks stripped (#2959).
  const treeElements = withoutNotes(
    collapsed ? collapsed.elements : parsed.elements,
    parsedOptions['no-notes'] === 'on'
  );
  const groups = collapsed ? collapsed.groups : parsed.groups;
  const collapsedSections = options?.collapsedSections;
  // Collapsed notes (#2981): the runtime set when supplied, else the source
  // markers and `collapse-notes`. A collapsed note draws as a `...` chip.
  const collapsedNoteLines =
    options?.collapsedNotes ?? collapsedSequenceNoteLinesFromSource(parsed);
  const isNoteFolded = (note: SequenceNote): boolean =>
    collapsedNoteLines.has(note.lineNumber);
  const autonumber = parsedOptions['autonumber']?.toLowerCase() === 'on';
  /** The steps standing for folded blocks (#2959): no arrow, no label. */
  const foldProxies = new Set<RenderStep>();
  const sourceMessageNumberByLine = new Map(
    parsed.messages.map((message, index) => [message.lineNumber, index + 1])
  );
  const displayMessageLabel = (step: RenderStep): string => {
    if (foldProxies.has(step)) return '';
    if (!autonumber) return step.label;
    const message = messages[step.messageIndex];
    if (!message) return step.label;
    // An inferred return is a renderer-created step, not a message the author
    // can point to. Explicit response arrows carry their source label and are
    // numbered like every other source message.
    if (
      step.type === 'return' &&
      !step.label &&
      (step.from !== message.from || step.to !== message.to)
    )
      return '';
    const number = sourceMessageNumberByLine.get(message.lineNumber);
    if (number === undefined) return step.label;
    return step.label ? `${number}. ${step.label}` : String(number);
  };

  const participants = collapsed
    ? foldCollapsedParticipants(parsed, collapsed)
    : applyPositionOverrides(
        applyGroupOrdering(parsed.participants, parsed.groups, parsed.messages)
      );
  if (participants.length === 0) return null;

  // Compute group boundaries for inter-group spacing redistribution.
  // A gap is "between" (wider) whenever the two adjacent lifelines are not
  // members of the same group — this includes group→group, group→loose, and
  // loose→group transitions. Only two lifelines inside the same group, or two
  // adjacent loose lifelines, get the tighter "within" gap. Treating a loose
  // participant as its own non-group prevents it from being jammed against an
  // adjacent group box (whose frame extends GROUP_PADDING_X past its members).
  const groupBoundaryIds = new Set<string>();
  if (groups.length > 0) {
    // Root groups only — a nested frame sits inside its parent's, so the gap
    // between an inner member and an outer one is still a within-group gap.
    const pToG = new Map<string, number>();
    for (let gi = 0; gi < groups.length; gi++) {
      if (groups[gi]!.parent !== undefined) continue;
      for (const pid of groups[gi]!.participantIds) pToG.set(pid, gi);
    }
    const LOOSE = -1;
    for (let i = 1; i < participants.length; i++) {
      const prevGi = pToG.get(participants[i - 1]!.id) ?? LOOSE;
      const gi = pToG.get(participants[i]!.id) ?? LOOSE;
      // Different group membership → boundary. Two loose lifelines (both LOOSE)
      // stay tight since neither carries a group frame.
      if (gi !== prevGi && !(gi === LOOSE && prevGi === LOOSE)) {
        groupBoundaryIds.add(participants[i]!.id);
      }
    }
  }
  const numGroupGaps = groupBoundaryIds.size;

  // Content-adaptive box width: measure widest label, use uniform width for all
  const MAX_BOX_WIDTH = 225;
  let uniformBoxWidth = PARTICIPANT_BOX_WIDTH;
  for (const p of participants) {
    const lines = splitParticipantLabel(
      p.label,
      labelTextWidth(PARTICIPANT_BOX_WIDTH),
      LABEL_FONT_SIZE
    );
    if (lines.length === 0) continue;
    const widest = Math.max(
      ...lines.map((l) => measureText(l, LABEL_FONT_SIZE))
    );
    const labelWidth = widest + 10;
    uniformBoxWidth = Math.max(uniformBoxWidth, labelWidth);
  }
  uniformBoxWidth = Math.min(MAX_BOX_WIDTH, uniformBoxWidth);
  const effectiveGap = Math.max(PARTICIPANT_GAP, uniformBoxWidth + 30);

  const idealWidth = Math.max(
    participants.length * effectiveGap,
    uniformBoxWidth + 40
  );
  const ctx =
    fit ??
    (options?.exportWidth
      ? ScaleContext.identity()
      : ScaleContext.from(containerWidth, idealWidth));

  const sGap = ctx.structural(effectiveGap);
  const sBoxW = ctx.structural(uniformBoxWidth);
  const sTopMargin = ctx.aesthetic(TOP_MARGIN);
  const sTitleHeight = ctx.aesthetic(TITLE_HEIGHT);
  const sParticipantYOffset = ctx.aesthetic(PARTICIPANT_Y_OFFSET);
  // The first arrow's room under the participant row holds its label's first
  // line, whose text never shrinks with the scale (labels draw at
  // MSG_LABEL_FONT_SIZE in every mode), and a gap above it. Only the gap
  // scales: scaling the whole offset left a narrow preview 25px for a 22px
  // label, so a tall first line (CJK, diacritics, emoji) touched the boxes
  // (#3240). Wrapped lines above it are `labelRoomBefore`'s.
  const sMsgStartOffset =
    FIRST_LABEL_EXTENT +
    ctx.structural(MESSAGE_START_OFFSET - FIRST_LABEL_EXTENT);
  const sLifelineTail = ctx.structural(LIFELINE_TAIL);
  const sArrowheadW = ctx.structural(ARROWHEAD_WIDTH);
  const sArrowheadH = ctx.structural(ARROWHEAD_HEIGHT);
  const sNoteMaxW = ctx.structural(NOTE_MAX_W);
  const sNoteFold = ctx.structural(NOTE_FOLD);
  const sNotePadH = ctx.structural(NOTE_PAD_H);
  const sNotePadV = ctx.structural(NOTE_PAD_V);
  const sNoteFontSize = ctx.text(NOTE_FONT_SIZE);
  const sNoteLineH = ctx.structural(NOTE_LINE_H);
  const sNoteGap = ctx.structural(NOTE_GAP);
  const sActivationWidth = ctx.structural(ACTIVATION_WIDTH);
  const sSelfCallHeight = SELF_CALL_HEIGHT;
  const sSelfCallWidth = ctx.structural(SELF_CALL_WIDTH);
  const sLabelFontSize = ctx.text(LABEL_FONT_SIZE);
  // Pixel width available for a participant label inside the scaled box.
  const sLabelTextWidth = labelTextWidth(sBoxW);
  // Every box in the row takes the height of the tallest wrapped label drawn
  // inside one, so no header line leaves its box (#1421). An actor's name
  // shares the height with its figure, so it is counted apart.
  let maxInBoxLines = 1;
  let maxActorLines = 0;
  for (const p of participants) {
    const n = splitParticipantLabel(
      p.label,
      sLabelTextWidth,
      sLabelFontSize
    ).length;
    if (p.type === 'actor') maxActorLines = Math.max(maxActorLines, n);
    else maxInBoxLines = Math.max(maxInBoxLines, n);
  }
  // The same figure height for every actor in the row, whatever its own name
  // wraps to, so the figures line up.
  const sActorLabelH = actorLabelHeight(maxActorLines, sLabelFontSize);
  const sBoxH = Math.max(
    ctx.structural(PARTICIPANT_BOX_HEIGHT),
    participantLabelHeight(maxInBoxLines, sLabelFontSize),
    maxActorLines > 0 ? ctx.structural(ACTOR_FIGURE_HEIGHT) + sActorLabelH : 0
  );
  const sActorFigureH = sBoxH - sActorLabelH;

  // Participant index lookup — used to clamp note width within one lane
  const participantIndexMap = new Map<string, number>();
  participants.forEach((p, i) => participantIndexMap.set(p.id, i));

  // Notes anchored to the outermost participant on the side they'd extend
  // toward have no neighbor lane to fit into, so they would overflow the SVG.
  // Flip them to the inside when there's a participant on the other side.
  const effectiveNotePosition = (note: SequenceNote): 'left' | 'right' => {
    const idx = participantIndexMap.get(note.participantId);
    if (idx === undefined) return note.position;
    if (note.position === 'right' && idx === participants.length - 1 && idx > 0)
      return 'left';
    if (note.position === 'left' && idx === 0 && participants.length > 1)
      return 'right';
    return note.position;
  };

  const activationsOff = parsedOptions['activations']?.toLowerCase() === 'off';

  // Tag resolution — shared utility handles priority chain:
  // programmatic override → diagram-level active-tag → auto-activate first group
  const activeTagGroup =
    resolveActiveTagGroup(
      parsed.tagGroups.filter((tg) => tg.entries.length > 0),
      parsedOptions['active-tag'],
      options?.activeTagGroup
    ) ?? undefined;

  // Build hidden message set for collapse support
  const hiddenMsgIndices = new Set<number>();
  if (collapsedSections && collapsedSections.size > 0) {
    const sectionGroups = groupMessagesBySection(treeElements, messages);
    for (const grp of sectionGroups) {
      if (collapsedSections.has(grp.section.lineNumber)) {
        for (const idx of grp.messageIndices) {
          hiddenMsgIndices.add(idx);
        }
      }
    }
  }

  // Folded blocks (#2959): their messages are hidden like a collapsed
  // section's, and one proxy step stands where the block would be drawn, so
  // frames, notes and spacing around it lay out as for a one-message block.
  const pickedSet = options?.pickedBranches ?? EMPTY_KEYS;
  const blockFolds = findBlockFolds(
    treeElements,
    messages,
    blocksFolded(parsed, options),
    collapsedSections,
    pickedSet
  );
  // By fold-set key: a whole block's line, or a folded branch's key (#2960);
  // a merged strip is under each of its branches' keys (#2961).
  const foldByKey = foldsByKey(blockFolds);
  const foldOfMsg = new Map<number, BlockFold>();
  for (const fold of blockFolds) {
    for (const mi of fold.msgIndices) {
      foldOfMsg.set(mi, fold);
      hiddenMsgIndices.add(mi);
    }
  }
  const elements = stripBlockFolds(treeElements, foldByKey);
  const foldCountsByLine = blockFoldCountsByLine(treeElements, messages);

  // Build render sequence with stack-based return placement
  // Run on ALL messages first (preserves call stack correctness), then filter
  const allRenderSteps = buildRenderSequence(
    messages,
    collectBranchPoints(treeElements, messages)
  );

  // Messages hidden by tag value (#2962): hidden like a collapsed section's,
  // and each run of them is one proxy step — a real row the strip is drawn
  // on, so a bar whose call is hidden has somewhere to start. A message
  // already folded away stays with its fold.
  const hiddenValuesOf = messagesHiddenByTag(
    parsed.tagGroups,
    messages,
    allRenderSteps,
    options?.hiddenTagValues
  );
  const tagHidden = new Set(
    [...hiddenValuesOf.keys()].filter((mi) => !hiddenMsgIndices.has(mi))
  );
  const hiddenRuns = findHiddenRuns(elements, messages, tagHidden);
  const runOfMsg = new Map<number, HiddenRun>();
  for (const run of hiddenRuns) {
    for (const mi of run.msgIndices) runOfMsg.set(mi, run);
  }
  for (const mi of tagHidden) hiddenMsgIndices.add(mi);
  // A step survives into the laid-out sequence when it is not hidden by a
  // collapsed section AND it is either a call, a written return, or a
  // *labeled* return. Unlabeled inferred returns are dropped from the layout — they add vertical noise without
  // conveying information — but they still balance the activation stack, so
  // dropping them before computeActivations would corrupt nesting depth
  // (self-call returns are unlabeled; their pushes would never pop, shifting
  // the parent activation to a bogus depth). Compute depth on the full
  // balanced sequence, then remap step indices to the laid-out array.
  const stepSurvives = (s: RenderStep): boolean =>
    (hiddenMsgIndices.size === 0 || !hiddenMsgIndices.has(s.messageIndex)) &&
    (s.type === 'call' ? !s.resume : !!s.written || !!displayMessageLabel(s));
  const renderSteps: RenderStep[] = [];
  // allRenderSteps index → laid-out (renderSteps) index. A dropped step maps to
  // the next surviving step, so an activation whose closing return was dropped
  // still extends to the following event rather than collapsing to zero height.
  const allToFiltered: number[] = new Array<number>(allRenderSteps.length);
  // A folded block's steps all map to its proxy, laid out at its first.
  const foldStepOf = new Map<BlockFold, number>();
  // A strip's steps all map to its proxy, laid out at its first.
  const runStepOf = new Map<HiddenRun, number>();
  for (let j = 0; j < allRenderSteps.length; j++) {
    const s = allRenderSteps[j]!;
    const run = runOfMsg.get(s.messageIndex);
    if (run) {
      let at = runStepOf.get(run);
      if (at === undefined) {
        at = renderSteps.length;
        runStepOf.set(run, at);
        const proxy: RenderStep = {
          type: 'call',
          from: HIDDEN_STEP_FROM,
          to: `${HIDDEN_STEP_FROM}:${messages[run.msgIndices[0]!]!.lineNumber}`,
          label: '',
          messageIndex: run.msgIndices[0]!,
        };
        foldProxies.add(proxy);
        renderSteps.push(proxy);
      }
      allToFiltered[j] = at;
      continue;
    }
    const fold = foldOfMsg.get(s.messageIndex);
    if (fold) {
      let at = foldStepOf.get(fold);
      if (at === undefined) {
        at = renderSteps.length;
        foldStepOf.set(fold, at);
        const proxy: RenderStep = {
          type: 'call',
          from: FOLD_STEP_FROM,
          to: `${FOLD_STEP_FROM}:${fold.key}`,
          label: '',
          messageIndex: fold.msgIndices[0]!,
        };
        foldProxies.add(proxy);
        renderSteps.push(proxy);
      }
      allToFiltered[j] = at;
      continue;
    }
    allToFiltered[j] = renderSteps.length;
    if (stepSurvives(s)) renderSteps.push(s);
  }
  const lastStepIdx = Math.max(renderSteps.length - 1, 0);
  const clampStep = (i: number): number =>
    Math.min(Math.max(i, 0), lastStepIdx);
  // Activations computed on the balanced sequence for correct nesting depth,
  // then remapped to laid-out indices for Y positioning.
  const activations = activationsOff
    ? []
    : computeActivations(allRenderSteps)
        // A bar opened AND closed inside a collapsed section has nothing on
        // screen to stand beside: drop it, or it leaks under the band (#2911).
        .filter((a) => {
          const open = allRenderSteps[a.startStep];
          const close = allRenderSteps[a.endStep];
          const hidden = (s: RenderStep | undefined): boolean =>
            s === undefined || hiddenMsgIndices.has(s.messageIndex);
          return !(hidden(open) && hidden(close));
        })
        .map((a) => {
          const closingStep = allRenderSteps[a.endStep];
          const openingStep = allRenderSteps[a.startStep];
          const inFold = (s: RenderStep | undefined): boolean =>
            s !== undefined &&
            (foldOfMsg.has(s.messageIndex) || runOfMsg.has(s.messageIndex));
          return {
            ...a,
            // A bar opened or closed inside a folded block stops at (or
            // starts from) the band's bottom edge (#2959).
            startsInFold: inFold(openingStep),
            endsInFold: inFold(closingStep),
            startStep: clampStep(allToFiltered[a.startStep] ?? 0),
            endStep: clampStep(allToFiltered[a.endStep] ?? 0),
            // True when the return that closes this bar was dropped from the
            // layout, so `endStep` is not the bar's own event but whatever
            // happens next. The bar has to stop short of it — see the render.
            implicitEnd:
              closingStep !== undefined && !stepSurvives(closingStep),
            // True when nothing laid out follows the dropped return, so
            // `endStep` clamps back onto the last step and the bar ends where
            // a next step WOULD sit instead (#1436); a last unreturned call's
            // bar used to draw 0 tall. Only for a bar whose own call is laid
            // out: one opened inside a collapsed section clamps onto a step
            // that is not its own, and stays the 0-tall bar it always was.
            endsAfterLast:
              openingStep !== undefined &&
              (stepSurvives(openingStep) || !!openingStep.resume) &&
              (allToFiltered[a.endStep] ?? 0) >= renderSteps.length,
          };
        });
  // Redistribute gap: tighter within groups, wider between groups.
  // Total width stays exactly participants.length * sGap — no viewBox change.
  // Computed before the vertical layout, which needs the columns' spacing to
  // tell whether a label crosses a bar (see `labelRoomBefore`) and how wide
  // each note's lane is (see `noteColumn`).
  const totalGaps = participants.length > 1 ? participants.length - 1 : 0;
  const numWithinGaps = totalGaps - numGroupGaps;
  let sWithinGap = sGap;
  let sBetweenGap = sGap;
  if (numGroupGaps > 0 && totalGaps > 0) {
    sWithinGap = sGap * 0.88;
    sBetweenGap =
      (totalGaps * sGap - numWithinGaps * sWithinGap) / numGroupGaps;
  }

  // Column centres relative to the first lifeline: only differences matter.
  const relX = new Map<string, number>();
  {
    let px = 0;
    participants.forEach((p, i) => {
      relX.set(p.id, px);
      if (i < participants.length - 1) {
        const nextId = participants[i + 1]!.id;
        px += groupBoundaryIds.has(nextId) ? sBetweenGap : sWithinGap;
      }
    });
  }
  // Each step's label as drawn (#2977): wrapped to the span between its
  // arrow's ends, or MSG_LABEL_MIN_WRAP_WIDTH if that is wider, and cut to
  // MSG_LABEL_MAX_LINES. A self-call's label hangs right of its loop and
  // takes the minimum.
  const stepLabelFonts = renderSteps.map((step) =>
    step.type === 'call' ? MSG_LABEL_FONT_SIZE : RETURN_LABEL_FONT_SIZE
  );
  const stepLabelLines: MessageLabelLines[] = renderSteps.map((step, i) => {
    const fromX = relX.get(step.from);
    const toX = relX.get(step.to);
    const span =
      fromX === undefined || toX === undefined || step.from === step.to
        ? 0
        : Math.abs(toX - fromX) - sActivationWidth - 8;
    const label = displayMessageLabel(step);
    const lines = messageLabelLines(
      label,
      Math.max(MSG_LABEL_MIN_WRAP_WIDTH, span),
      stepLabelFonts[i]!
    );
    return tweaks?.wrapLabels
      ? fitWrapLabel(label, lines, span, stepLabelFonts[i]!)
      : lines;
  });
  /** The widest line of step `i`'s label, as drawn, measured at `fontSize`. */
  const stepLabelWidth = (
    i: number,
    fontSize: number = stepLabelFonts[i]!
  ): number =>
    Math.max(
      0,
      ...stepLabelLines[i]!.lines.map((l) => measureText(l, fontSize))
    );
  /**
   * How far a wrapped label's extra lines reach above (or, on a self-call,
   * around) its one-line position; the row makes room for it (#2977).
   */
  const stepLabelExtraHeight = (i: number): number =>
    Math.max(0, stepLabelLines[i]!.lines.length - 1) *
    msgLabelLineHeight(stepLabelFonts[i]!);

  // ── Note columns (#2978) ──────────────────────────────────
  // A lane's edges are its two lifelines, or the edge of an activation bar
  // for a participant that has one, so every note in a lane shares one left
  // edge and one width whatever the bars are doing at its row.
  const barredParticipants = new Set(activations.map((a) => a.participantId));
  const laneEdgeInset = (id: string): number =>
    barredParticipants.has(id) ? sActivationWidth / 2 : 0;
  /** Gap from participant `i`'s lifeline to participant `i + 1`'s. */
  const gapAfter = (i: number): number =>
    groupBoundaryIds.has(participants[i + 1]!.id) ? sBetweenGap : sWithinGap;
  /** The note's column: left edge relative to its own lifeline, and width. */
  const noteColumn = (
    note: SequenceNote
  ): { position: 'left' | 'right'; dx: number; width: number } => {
    const position = effectiveNotePosition(note);
    const idx = participantIndexMap.get(note.participantId);
    const leftIdx =
      idx === undefined ? -1 : position === 'right' ? idx : idx - 1;
    if (
      idx === undefined ||
      leftIdx < 0 ||
      leftIdx >= participants.length - 1
    ) {
      // A lone participant: no lane to fill, so a fixed-width card.
      const near = laneEdgeInset(note.participantId) + sNoteGap;
      return {
        position,
        dx: position === 'right' ? near : -near - sNoteMaxW,
        width: sNoteMaxW,
      };
    }
    const gap = gapAfter(leftIdx);
    const laneLeft = laneEdgeInset(participants[leftIdx]!.id);
    const laneRight = gap - laneEdgeInset(participants[leftIdx + 1]!.id);
    const laneW = laneRight - laneLeft;
    // A narrow lane shrinks the note to NOTE_MIN_W and no further; past that
    // it stays centred in the lane rather than growing over one neighbour.
    const width = Math.max(NOTE_MIN_W, laneW - sNoteGap * 2);
    const colLeft = laneLeft + (laneW - width) / 2;
    return {
      position,
      dx: position === 'right' ? colLeft : colLeft - gap,
      width,
    };
  };
  /** Width left for the wrapped text inside a card of `width`. */
  const noteTextWidth = (width: number): number =>
    width - sNotePadH * 2 - sNoteFold;

  // Vertical spacing is NOT compressed by ScaleContext — the container scrolls
  // vertically, so keeping full spacing preserves message readability at all scales.
  const stepSpacing = 35;

  // Build maps from messageIndex to render step indices (needed early for spacing)
  const msgToFirstStep = new Map<number, number>();
  const msgToLastStep = new Map<number, number>();
  renderSteps.forEach((step, si) => {
    if (!msgToFirstStep.has(step.messageIndex)) {
      msgToFirstStep.set(step.messageIndex, si);
    }
    msgToLastStep.set(step.messageIndex, si);
  });
  // Every message in a folded block is laid out at its proxy (#2959).
  for (const [fold, at] of foldStepOf) {
    for (const mi of fold.msgIndices) {
      msgToFirstStep.set(mi, at);
      msgToLastStep.set(mi, at);
    }
  }
  // Every message in a strip is laid out at its proxy (#2962).
  for (const [run, at] of runStepOf) {
    for (const mi of run.msgIndices) {
      msgToFirstStep.set(mi, at);
      msgToLastStep.set(mi, at);
    }
  }
  /** The fold a step stands for, if it is a proxy. */
  const foldAtStep = new Map<number, BlockFold>();
  for (const [fold, at] of foldStepOf) foldAtStep.set(at, fold);
  /** The strip a step stands for, if it is a proxy. */
  const runAtStep = new Map<number, HiddenRun>();
  for (const [run, at] of runStepOf) runAtStep.set(at, run);

  // Map a note to the last render-step index of its preceding message
  // (the return arrow if present, otherwise the call arrow).
  // This ensures notes are positioned below the return arrow so they
  // don't overlap it.
  // If the note's closest preceding message is hidden (collapsed section), return -1
  // so the note is hidden along with its section.
  const closestPrecedingMsgIndex = (note: SequenceNote): number => {
    let closestMsgIndex = -1;
    let closestLine = -1;
    for (let mi = 0; mi < messages.length; mi++) {
      // In-bounds by loop guard.
      const m = messages[mi]!;
      if (m.lineNumber < note.lineNumber && m.lineNumber > closestLine) {
        closestLine = m.lineNumber;
        closestMsgIndex = mi;
      }
    }
    return closestMsgIndex;
  };
  /** A note folded away with its collapsed section — see `findAssociatedLastStep`. */
  const isNoteHiddenByCollapse = (note: SequenceNote): boolean => {
    const closestMsgIndex = closestPrecedingMsgIndex(note);
    // A note after a folded block hangs below its band (#2959); the notes
    // inside one are stripped from the tree with it.
    return (
      closestMsgIndex >= 0 &&
      hiddenMsgIndices.has(closestMsgIndex) &&
      !foldOfMsg.has(closestMsgIndex) &&
      !runOfMsg.has(closestMsgIndex)
    );
  };
  const findAssociatedLastStep = (note: SequenceNote): number => {
    // If the closest preceding message is hidden, hide the note too
    if (isNoteHiddenByCollapse(note)) return -1;
    const closestMsgIndex = closestPrecedingMsgIndex(note);
    if (closestMsgIndex < 0) return -1;
    return msgToLastStep.get(closestMsgIndex) ?? -1;
  };

  // Check whether a note's preceding message is a self-call.
  // Self-call loopback arrows extend SELF_CALL_HEIGHT below the step Y,
  // so notes after self-calls need a larger vertical offset.
  const isNoteAfterSelfCall = (note: SequenceNote): boolean => {
    let closestMsgIndex = -1;
    let closestLine = -1;
    for (let mi = 0; mi < messages.length; mi++) {
      // In-bounds by loop guard.
      const m = messages[mi]!;
      if (m.lineNumber < note.lineNumber && m.lineNumber > closestLine) {
        closestLine = m.lineNumber;
        closestMsgIndex = mi;
      }
    }
    if (closestMsgIndex < 0) return false;
    // In-bounds: closestMsgIndex was set from a valid `mi` above.
    const msg = messages[closestMsgIndex]!;
    return msg.from === msg.to;
  };

  // Extra gap below self-call loop before note starts
  const SELF_CALL_NOTE_GAP = ctx.structural(8);
  const noteOffsetBelow = (note: SequenceNote): number =>
    isNoteAfterSelfCall(note)
      ? sSelfCallHeight + NOTE_OFFSET_BELOW + SELF_CALL_NOTE_GAP
      : NOTE_OFFSET_BELOW;

  // Find the first visible message index in an element subtree.
  // Use lineNumber lookup instead of indexOf — collapse projection creates
  // separate spread copies for messages[] and elements[], breaking reference equality.
  const msgLineToIdx = new Map<number, number>();
  messages.forEach((m, i) => msgLineToIdx.set(m.lineNumber, i));

  const findFirstMsgIndex = (els: readonly SequenceElement[]): number => {
    for (const el of els) {
      if (isSequenceBlock(el)) {
        const idx = findFirstMsgIndex(el.children);
        if (idx >= 0) return idx;
        if (el.elseIfBranches) {
          for (const branch of el.elseIfBranches) {
            const branchIdx = findFirstMsgIndex(branch.children);
            if (branchIdx >= 0) return branchIdx;
          }
        }
        const elseIdx = findFirstMsgIndex(el.elseChildren);
        if (elseIdx >= 0) return elseIdx;
      } else if (!isSequenceSection(el) && !isSequenceNote(el)) {
        const idx = msgLineToIdx.get(el.lineNumber) ?? -1;
        // A folded block's message stands for its proxy step (#2959).
        if (idx >= 0 && (!hiddenMsgIndices.has(idx) || foldOfMsg.has(idx)))
          return idx;
      }
    }
    return -1;
  };

  // Collect message indices from an element subtree
  const collectMsgIndices = (els: readonly SequenceElement[]): number[] => {
    const indices: number[] = [];
    for (const el of els) {
      if (isSequenceBlock(el)) {
        indices.push(
          ...collectMsgIndices(el.children),
          ...collectMsgIndices(el.elseChildren)
        );
        if (el.elseIfBranches) {
          for (const branch of el.elseIfBranches) {
            indices.push(...collectMsgIndices(branch.children));
          }
        }
      } else if (!isSequenceSection(el) && !isSequenceNote(el)) {
        // By line number, not messages.indexOf(): collapse projection copies
        // messages[] and elements[] separately, so references never match
        // and every block was skipped when a group was collapsed (#2823).
        const idx = msgLineToIdx.get(el.lineNumber);
        if (idx !== undefined) indices.push(idx);
      }
    }
    return indices;
  };

  // Section layout constants
  /** Half the collapsed band's extra height, added on each side of the anchor. */
  const collapsedBandPad = (sec: SequenceSection): number =>
    isSectionCollapsed(sec, collapsedSections)
      ? COLLAPSED_SECTION_BAND_EXTRA / 2
      : 0;
  const SECTION_TOP_PAD = 35;
  const SECTION_BOTTOM_PAD = 45;

  // Block spacing via extraBeforeMsg (sections handled separately below)
  const extraBeforeMsg = new Map<number, number>();
  const addExtra = (msgIdx: number, amount: number) => {
    extraBeforeMsg.set(msgIdx, (extraBeforeMsg.get(msgIdx) ?? 0) + amount);
  };

  // ── Block and branch labels (#3237) ─────────────────────
  // A frame's label and each divider's wrap like a message label: to the
  // frame's inner width, at most MSG_LABEL_MAX_LINES, then `…`. Each line past
  // the first adds BLOCK_LABEL_LINE_HEIGHT to the room above the branch's
  // first call, so the label and that call's label never share a band. A
  // folded header draws as a one-line band, so it keeps one line.
  /** Each branch's header as drawn, keyed by the branch's element list. */
  const headerLabels = new Map<readonly SequenceElement[], MessageLabelLines>();
  /**
   * Room a divider adds so its label clears its first call's label, when the
   * two share columns. A divider sits BLOCK_HEADER_SPACE above that call, so
   * its label's baseline sits lower than a frame's, below the top of a call
   * label; a short label beside a centred call never meets it, a long one
   * reaching the frame's left edge did.
   */
  const dividerClear = new Map<readonly SequenceElement[], number>();
  {
    const isFoldKey = (block: SequenceBlock, key: number): boolean =>
      foldByKey.get(key)?.block === block;
    /** The block's lifelines' extent, from its calls; undefined with none. */
    const blockXs = (block: SequenceBlock): number[] => {
      const xs: number[] = [];
      for (const mi of collectMsgIndices([block])) {
        // In-bounds: collectMsgIndices returns valid message indices.
        const m = messages[mi]!;
        for (const id of [m.from, m.to]) {
          const x = relX.get(id);
          if (x !== undefined) xs.push(x);
        }
      }
      return xs;
    };
    const wrapWidth = (xs: readonly number[]): number => {
      const span =
        xs.length > 0
          ? Math.max(...xs) - Math.min(...xs) + 2 * FRAME_PADDING_X
          : 0;
      return Math.max(BLOCK_LABEL_MIN_WRAP_WIDTH, span - 2 * BLOCK_LABEL_INSET);
    };
    /** Whether a divider's label, at the frame's left, meets its call's. */
    const meetsFirstCall = (
      children: readonly SequenceElement[],
      lines: MessageLabelLines,
      frameLeft: number
    ): boolean => {
      const step = msgToFirstStep.get(findFirstMsgIndex(children));
      if (step === undefined) return false;
      // In-bounds: msgToFirstStep maps to valid step indices.
      const s = renderSteps[step]!;
      if (s.from === s.to || stepLabelLines[step]!.lines.length === 0)
        return false;
      const fromX = relX.get(s.from);
      const toX = relX.get(s.to);
      if (fromX === undefined || toX === undefined) return false;
      // The call label is centred between its lifelines; 2 for its halo.
      const callLeft = (fromX + toX) / 2 - stepLabelWidth(step) / 2 - 2;
      const labelRight =
        frameLeft +
        BLOCK_LABEL_INSET +
        Math.max(
          ...lines.lines.map((l) => measureText(l, BLOCK_LABEL_FONT_SIZE))
        );
      return callLeft < labelRight;
    };
    const dividerRoom =
      DIVIDER_LABEL_BASELINE +
      DIVIDER_LABEL_DESCENT -
      (BLOCK_HEADER_SPACE - FIRST_LABEL_EXTENT);
    const put = (
      children: readonly SequenceElement[],
      text: string,
      folded: boolean,
      xs: readonly number[],
      divider = true
    ): void => {
      const lines: MessageLabelLines = folded
        ? { lines: [text], truncated: false }
        : messageLabelLines(text, wrapWidth(xs), BLOCK_LABEL_FONT_SIZE);
      headerLabels.set(children, lines);
      if (
        divider &&
        !folded &&
        xs.length > 0 &&
        meetsFirstCall(children, lines, Math.min(...xs) - FRAME_PADDING_X)
      )
        dividerClear.set(children, Math.max(0, dividerRoom));
    };
    const walk = (els: readonly SequenceElement[]): void => {
      for (const el of els) {
        if (!isSequenceBlock(el)) continue;
        const width = blockXs(el);
        const whole = isFoldKey(el, el.lineNumber);
        put(
          el.children,
          `${el.type} ${el.label}`,
          whole || isFoldKey(el, -el.lineNumber),
          width,
          false
        );
        for (const branch of el.elseIfBranches ?? []) {
          put(
            branch.children,
            `else if ${branch.label}`,
            whole || isFoldKey(el, branch.lineNumber),
            width
          );
          walk(branch.children);
        }
        put(
          el.elseChildren,
          'else',
          whole ||
            (el.elseLineNumber !== undefined &&
              isFoldKey(el, el.elseLineNumber)),
          width
        );
        walk(el.children);
        walk(el.elseChildren);
      }
    };
    if (elements && elements.length > 0) walk(elements);
  }
  /**
   * Room a branch's header takes beyond BLOCK_HEADER_SPACE: its label's lines
   * past the first, and a divider's clearance over its first call's label.
   */
  const headerExtra = (children: readonly SequenceElement[]): number =>
    Math.max(0, (headerLabels.get(children)?.lines.length ?? 1) - 1) *
      BLOCK_LABEL_LINE_HEIGHT +
    (dividerClear.get(children) ?? 0);
  /** The room a branch's header takes above its first call. */
  const headerSpace = (children: readonly SequenceElement[]): number =>
    BLOCK_HEADER_SPACE + headerExtra(children);

  // A folded branch's strip is a band, taller than the divider it replaces:
  // the extra room puts its top where the divider's line would have been (#2960).
  const foldedBranchRoom = (key: number): number =>
    foldByKey.get(key)?.key === key
      ? FRAME_PADDING_TOP - BLOCK_HEADER_SPACE
      : 0;

  const markBlockSpacing = (els: readonly SequenceElement[]): void => {
    for (let i = 0; i < els.length; i++) {
      // In-bounds by loop guard.
      const el = els[i]!;
      if (isSequenceSection(el)) continue; // sections handled separately
      if (!isSequenceBlock(el)) continue;

      const firstIdx = findFirstMsgIndex(el.children);
      if (firstIdx >= 0) addExtra(firstIdx, headerSpace(el.children));

      if (el.elseIfBranches) {
        for (const branch of el.elseIfBranches) {
          const firstBranchIdx = findFirstMsgIndex(branch.children);
          if (firstBranchIdx >= 0)
            addExtra(
              firstBranchIdx,
              headerSpace(branch.children) + foldedBranchRoom(branch.lineNumber)
            );
          markBlockSpacing(branch.children);
        }
      }

      const firstElseIdx = findFirstMsgIndex(el.elseChildren);
      if (firstElseIdx >= 0)
        addExtra(
          firstElseIdx,
          headerSpace(el.elseChildren) +
            (el.elseLineNumber !== undefined
              ? foldedBranchRoom(el.elseLineNumber)
              : 0)
        );

      markBlockSpacing(el.children);
      markBlockSpacing(el.elseChildren);

      if (i + 1 < els.length) {
        // In-bounds: i + 1 < els.length guard.
        const nextIdx = findFirstMsgIndex([els[i + 1]!]);
        if (nextIdx >= 0) addExtra(nextIdx, BLOCK_AFTER_SPACE);
      }
    }
  };

  if (elements && elements.length > 0) {
    markBlockSpacing(elements);
  }

  // Note spacing — add vertical room after messages that have notes attached
  const NOTE_OFFSET_BELOW = ctx.structural(14);
  // The next message label extends ~17px above its arrow line (8px offset + 9px cap height).
  // When notes share horizontal space with subsequent arrows, generous vertical clearance
  // is needed so note boxes don't visually cover message labels.
  const NOTE_TRAILING_GAP = ctx.aesthetic(35);
  // Below a run of nothing but chips: their row already carries its own
  // margin, so the next label needs only to clear the chip (#2981).
  const NOTE_CHIP_TRAILING_GAP = ctx.aesthetic(24);
  /** The height a note takes: its wrapped card, or one chip row. */
  const noteHeight = (note: SequenceNote): number => {
    if (isNoteFolded(note)) return NOTE_CHIP_ROW;
    const lines = wrapTextLines(
      note.text,
      noteTextWidth(noteColumn(note).width),
      sNoteFontSize
    );
    return lines.length * sNoteLineH + sNotePadV * 2;
  };
  let trailingNoteSpace = 0; // extra space for notes at the end with no following message
  // A note with no call above it — one at the top of the file, or before the
  // first participant was named (#2976) — has no step to hang below. These
  // stack under the participant row, in source order, and the first call
  // sits below them; they were dropped from the drawing before.
  const isLeadingNote = (note: SequenceNote): boolean =>
    closestPrecedingMsgIndex(note) < 0;
  /** Each leading note's top, below the top of the leading stack. */
  const leadingNoteRel = new Map<SequenceNote, number>();
  /** The leading stack's height, or 0 with no leading note. */
  let leadingNotesHeight = 0;
  {
    let y = 0;
    const walkLeading = (els: readonly SequenceElement[]): void => {
      for (const el of els) {
        if (isSequenceNote(el)) {
          if (!isLeadingNote(el) || isNoteHiddenByCollapse(el)) continue;
          leadingNoteRel.set(el, y);
          leadingNotesHeight = y + noteHeight(el);
          y = leadingNotesHeight + NOTE_OFFSET_BELOW;
        } else if (isSequenceBlock(el)) {
          walkLeading(el.children);
          for (const b of el.elseIfBranches ?? []) walkLeading(b.children);
          walkLeading(el.elseChildren);
        }
      }
    };
    if (elements && elements.length > 0) walkLeading(elements);
  }
  const extraBeforeSection = new Map<number, number>(); // section lineNumber → room for notes above it
  /**
   * Room a note needs below it, still to be reserved, and how many block
   * frames close between the note and whatever follows. A note that ends a
   * block has nothing after it in its own list; its room is owed to the first
   * message after the block — reserved at the document's end instead, the
   * next call's label ran into the note (#2842).
   */
  type NoteRoom = { room: number; frames: number };
  const NO_NOTE_ROOM: NoteRoom = { room: 0, frames: 0 };
  // The innermost frame's bottom fits inside the note's trailing gap as a
  // message's does; each frame around it sits BLOCK_NEST_INSET lower.
  const noteRoomAmount = (r: NoteRoom): number =>
    r.room > 0 ? r.room + BLOCK_NEST_INSET * Math.max(0, r.frames - 1) : 0;
  const widerNoteRoom = (a: NoteRoom, b: NoteRoom): NoteRoom =>
    noteRoomAmount(b) > noteRoomAmount(a) ? b : a;
  /**
   * Reserves `room` above the first thing after `els[from - 1]` — a section
   * divider or a message — and returns false when nothing follows in `els`.
   */
  const placeNoteRoom = (
    els: readonly SequenceElement[],
    from: number,
    room: number
  ): boolean => {
    // Scan forward past blocks and other non-message elements to the next message
    let nextMsgIdx = -1;
    let sectionBetween: SequenceSection | null = null;
    for (let k = from; k < els.length; k++) {
      // In-bounds by loop guard.
      const next = els[k]!;
      if (isSequenceSection(next)) {
        sectionBetween = next;
        break;
      }
      nextMsgIdx = findFirstMsgIndex([next]);
      if (nextMsgIdx >= 0) break;
    }
    // 🔴 A `==` divider between the note and the next message takes the
    // room ABOVE itself. Reserved before the message instead, the divider
    // stayed put — over the note — and the gap below it grew (#2384).
    if (sectionBetween) {
      extraBeforeSection.set(
        sectionBetween.lineNumber,
        Math.max(extraBeforeSection.get(sectionBetween.lineNumber) ?? 0, room)
      );
      return true;
    }
    if (nextMsgIdx < 0) return false;
    // If a block follows, its frame extends FRAME_PADDING_TOP above the first
    // message but only BLOCK_HEADER_SPACE is reserved. Add the difference so
    // the note doesn't overlap the frame.
    // In-bounds: from < els.length, since a message was found at or after it.
    if (isSequenceBlock(els[from]!)) {
      room += FRAME_PADDING_TOP - BLOCK_HEADER_SPACE;
    }
    addExtra(nextMsgIdx, room);
    return true;
  };
  const markNoteSpacing = (els: readonly SequenceElement[]): NoteRoom => {
    let owed = NO_NOTE_ROOM;
    for (let i = 0; i < els.length; i++) {
      // In-bounds by loop guard.
      const el = els[i]!;
      if (isSequenceNote(el)) {
        // 🔴 A note folded away with its collapsed section is not drawn, so it
        // reserves nothing. It used to reserve anyway, and the scan below skips
        // hidden messages, so its room landed on the first VISIBLE message —
        // the opening message of the next expanded section. Every note
        // collapsed above piled up there: 668px between the `After purchase`
        // divider and its first message, against 56px expanded (#899).
        // Consecutive notes follow the same message, so the run hides together.
        // A note with no call above it is laid out above the first call
        // (`leadingNotesBottom`), so the room below a call is not its own.
        if (isNoteHiddenByCollapse(el) || isLeadingNote(el)) {
          while (i + 1 < els.length && isSequenceNote(els[i + 1]!)) i++;
          continue;
        }
        // Total vertical extent of notes from the message arrow:
        //   offset (gap above first note — larger after self-calls)
        //   + each note's height + NOTE_OFFSET_BELOW (inter-note gap)
        //   + NOTE_TRAILING_GAP (gap below last note — clears next message label)
        const firstOffset = noteOffsetBelow(el);
        let totalExtent = firstOffset;
        let j = i;
        let allChips = true;
        // In-bounds: j < els.length guard inside the while.
        while (j < els.length && isSequenceNote(els[j]!)) {
          // In-bounds: same guard as while.
          const note = els[j]! as SequenceNote;
          totalExtent += noteHeight(note) + NOTE_OFFSET_BELOW;
          if (!isNoteFolded(note)) allChips = false;
          j++;
        }
        // Replace the final inter-note gap with a proportional trailing gap
        // so tall/stacked notes get extra clearance while short notes keep baseline
        const trailingGap = allChips
          ? NOTE_CHIP_TRAILING_GAP
          : Math.max(NOTE_TRAILING_GAP, totalExtent * 0.3);
        totalExtent += trailingGap - NOTE_OFFSET_BELOW;
        // Only reserve space beyond the existing stepSpacing gap
        const extraNeeded = Math.max(0, totalExtent - stepSpacing);
        if (!placeNoteRoom(els, j, extraNeeded)) {
          // Notes at the end of this list — owed to whatever follows it
          owed = widerNoteRoom(owed, { room: extraNeeded, frames: 0 });
        }
        // Skip over the consecutive notes we just processed
        i = j - 1;
      } else if (isSequenceBlock(el)) {
        // A branch that ends in notes owes its room to the next branch's
        // first message, under that branch's divider; the last branch owes it
        // to what follows the block, one frame further out.
        const branches = [
          el.children,
          ...(el.elseIfBranches ?? []).map((branch) => branch.children),
          el.elseChildren,
        ];
        let carried = NO_NOTE_ROOM;
        branches.forEach((branch, b) => {
          const r = markNoteSpacing(branch);
          if (r.room <= 0) return;
          const nextBranch = branches
            .slice(b + 1)
            .find((later) => findFirstMsgIndex(later) >= 0);
          if (nextBranch) {
            addExtra(findFirstMsgIndex(nextBranch), noteRoomAmount(r));
          } else {
            carried = widerNoteRoom(carried, {
              room: r.room,
              frames: r.frames + 1,
            });
          }
        });
        if (
          carried.room > 0 &&
          !placeNoteRoom(els, i + 1, noteRoomAmount(carried))
        ) {
          owed = widerNoteRoom(owed, carried);
        }
      }
    }
    return owed;
  };
  if (elements && elements.length > 0) {
    // Notes at the end — reserve only the excess beyond stepSpacing
    trailingNoteSpace = noteRoomAmount(markNoteSpacing(elements));
  }

  // The blocks that open on the first call of `els`, outermost first, each
  // take their header's room above that call (markBlockSpacing), so a
  // parent's label sits above each block nested at its very top rather than
  // on the same line (#2826). This is that room, for the blocks inside `els`.
  const leadingHeaderSpace = (els: readonly SequenceElement[]): number => {
    for (const el of els) {
      if (findFirstMsgIndex([el]) < 0) continue;
      if (!isSequenceBlock(el)) return 0;
      return findFirstMsgIndex(el.children) >= 0
        ? headerSpace(el.children) + leadingHeaderSpace(el.children)
        : 0;
    }
    return 0;
  };
  /**
   * How far a step's wrapped label reaches above its one-line top. The row
   * moves down by it (`labelRoomBefore`), so a frame or divider opening on
   * that step moves up by it to keep the label below the header (#3237).
   */
  const labelRise = (step: number): number => {
    const s = renderSteps[step];
    return s && s.from !== s.to ? stepLabelExtraHeight(step) : 0;
  };
  /** `labelRise` of a branch's first call, or 0 with none. */
  const branchRise = (els: readonly SequenceElement[]): number => {
    const step = msgToFirstStep.get(findFirstMsgIndex(els));
    return step === undefined ? 0 : labelRise(step);
  };

  // ── Note-led branches (#2957) ────────────────────────────
  // A branch whose first drawn element is a note has no call of its own to
  // hang its divider (or, for a block's first branch, its frame) on, so the
  // dividers above were taken from calls alone: a branch holding only a note
  // got no height and its label landed on the next branch's. This walk lays
  // such a branch out below the call before it — its header, then its notes —
  // and records how far below that call the next call must sit to clear them.
  // Every offset is from the Y of the closest call above (the note's anchor).
  /** The header of a note-led branch, keyed by the branch's element list. */
  const noteLedHeaderRel = new Map<
    readonly SequenceElement[],
    { anchorMsgIdx: number; rel: number }
  >();
  /** A note's top, placed by this walk because note-led layout came first. */
  const noteLedTopRel = new Map<SequenceNote, number>();
  /** The least distance from the anchor call's Y to this call's Y. */
  const minGapAfterAnchor = new Map<
    number,
    { anchorMsgIdx: number; gap: number }
  >();
  {
    const isDrawnNote = (note: SequenceNote): boolean =>
      !isNoteHiddenByCollapse(note) && findAssociatedLastStep(note) >= 0;
    /** Whether a note comes before any visible call in `els`. */
    const isNoteLed = (els: readonly SequenceElement[]): boolean => {
      for (const el of els) {
        if (isSequenceSection(el)) continue;
        if (isSequenceNote(el)) {
          if (isDrawnNote(el)) return true;
          continue;
        }
        if (isSequenceBlock(el)) {
          const branches = [
            el.children,
            ...(el.elseIfBranches ?? []).map((b) => b.children),
            el.elseChildren,
          ];
          for (const branch of branches) {
            if (isNoteLed(branch)) return true;
            if (findFirstMsgIndex(branch) >= 0) return false;
          }
          continue;
        }
        if (findFirstMsgIndex([el]) >= 0) return false;
      }
      return false;
    };
    // What the cursor last passed: a call's arrow, a note's bottom, a
    // branch header's label line, or a frame's bottom edge.
    type CursorKind = 'call' | 'note' | 'header' | 'frame';
    let anchor = -1;
    let cursor = 0;
    let kind: CursorKind = 'call';
    // Set once note-led layout has moved the cursor since the anchor call;
    // until then the notes keep their usual places.
    let ledSinceAnchor = false;
    let pendingGap = 0;
    const owe = (gap: number): void => {
      pendingGap = Math.max(pendingGap, gap);
    };
    /** The gap above a branch header: a frame's top or a divider. */
    const headerGap = (firstBranch: boolean): number => {
      if (kind === 'header') return 0;
      if (kind !== 'call') return BLOCK_AFTER_SPACE;
      // Where a call-led frame's top or divider sits below the call above.
      return firstBranch
        ? stepSpacing + BLOCK_HEADER_SPACE - FRAME_PADDING_TOP
        : stepSpacing;
    };
    const visit = (els: readonly SequenceElement[]): void => {
      for (const el of els) {
        if (isSequenceSection(el)) continue;
        if (isSequenceNote(el)) {
          if (!isDrawnNote(el) || anchor < 0) continue;
          const top =
            cursor +
            (kind === 'call'
              ? noteOffsetBelow(el)
              : kind === 'header'
                ? 0
                : NOTE_OFFSET_BELOW);
          // 🔴 A note after a block is laid out from the frame's bottom, not
          // from the call inside it, or it lands on the frame's edge (#2997).
          if (kind === 'frame') ledSinceAnchor = true;
          if (ledSinceAnchor) {
            noteLedTopRel.set(el, top);
            owe(top + noteHeight(el) + NOTE_TRAILING_GAP);
          }
          cursor = top + noteHeight(el);
          kind = 'note';
          continue;
        }
        if (isSequenceBlock(el)) {
          visitBlock(el);
          continue;
        }
        const idx = msgLineToIdx.get(el.lineNumber);
        if (idx === undefined) continue;
        if (pendingGap > 0 && anchor >= 0 && !hiddenMsgIndices.has(idx)) {
          minGapAfterAnchor.set(idx, { anchorMsgIdx: anchor, gap: pendingGap });
        }
        anchor = hiddenMsgIndices.has(idx) ? -1 : idx;
        cursor = 0;
        kind = 'call';
        ledSinceAnchor = false;
        pendingGap = 0;
      }
    };
    const visitBlock = (block: SequenceBlock): void => {
      const branches = [
        block.children,
        ...(block.elseIfBranches ?? []).map((b) => b.children),
        block.elseChildren,
      ];
      branches.forEach((branch, b) => {
        if (anchor >= 0 && isNoteLed(branch)) {
          const header = cursor + headerGap(b === 0);
          noteLedHeaderRel.set(branch, { anchorMsgIdx: anchor, rel: header });
          cursor = header + headerSpace(branch);
          kind = 'header';
          ledSinceAnchor = true;
        } else if (ledSinceAnchor && findFirstMsgIndex(branch) >= 0) {
          // A call-led branch below note-led layout: its call sits low enough
          // for its own frame top or divider to clear what is above.
          owe(
            cursor +
              headerGap(b === 0) +
              (b === 0
                ? FRAME_PADDING_TOP + headerExtra(branch)
                : headerSpace(branch)) +
              leadingHeaderSpace(branch) +
              branchRise(branch)
          );
        }
        visit(branch);
      });
      if (anchor < 0) return;
      // The cursor passes the frame's bottom edge, wherever the block ended.
      if (kind === 'call') {
        // In-bounds: anchor is a valid message index once >= 0.
        const last = messages[anchor]!;
        if (last.from === last.to) cursor += sSelfCallHeight;
      }
      cursor += kind === 'frame' ? BLOCK_NEST_INSET : FRAME_PADDING_BOTTOM;
      kind = 'frame';
      if (ledSinceAnchor) owe(cursor + stepSpacing);
    };
    if (elements && elements.length > 0) visit(elements);
  }

  // --- Section-aware Y layout ---
  // Sections get their own Y positions computed from content above them (not anchored
  // to messages below). This ensures toggling collapse/expand doesn't move the divider.

  // Walk top-level elements to build section regions
  const preSectionMsgIndices: number[] = [];
  const sectionRegions: SectionRegion[] = [];
  {
    // Build lineNumber → message index lookup.  This is used instead of
    // messages.indexOf() because collapse projection creates spread copies
    // of messages, breaking reference equality.
    const msgLineToIndex = new Map<number, number>();
    messages.forEach((m, i) => msgLineToIndex.set(m.lineNumber, i));

    const findMsgIndex = (child: SequenceElement): number =>
      msgLineToIndex.get(child.lineNumber) ?? -1;

    const collectMsgIndicesFromBlock = (block: SequenceBlock): number[] => {
      const indices: number[] = [];
      for (const child of block.children) {
        if (isSequenceBlock(child)) {
          indices.push(...collectMsgIndicesFromBlock(child));
        } else if (!isSequenceSection(child) && !isSequenceNote(child)) {
          const idx = findMsgIndex(child);
          if (idx >= 0) indices.push(idx);
        }
      }
      if (block.elseIfBranches) {
        for (const branch of block.elseIfBranches) {
          for (const child of branch.children) {
            if (isSequenceBlock(child)) {
              indices.push(...collectMsgIndicesFromBlock(child));
            } else if (!isSequenceSection(child) && !isSequenceNote(child)) {
              const idx = findMsgIndex(child);
              if (idx >= 0) indices.push(idx);
            }
          }
        }
      }
      for (const child of block.elseChildren) {
        if (isSequenceBlock(child)) {
          indices.push(...collectMsgIndicesFromBlock(child));
        } else if (!isSequenceSection(child) && !isSequenceNote(child)) {
          const idx = findMsgIndex(child);
          if (idx >= 0) indices.push(idx);
        }
      }
      return indices;
    };

    let currentTarget = preSectionMsgIndices;
    for (const el of elements) {
      if (isSequenceSection(el)) {
        const region: SectionRegion = { section: el, msgIndices: [] };
        sectionRegions.push(region);
        currentTarget = region.msgIndices;
      } else if (isSequenceBlock(el)) {
        currentTarget.push(...collectMsgIndicesFromBlock(el));
      } else {
        const idx = findMsgIndex(el);
        if (idx >= 0) currentTarget.push(idx);
      }
    }
  }

  // Build mapping from original (all) render step index → filtered step index
  const allMsgToFirstStep = new Map<number, number>();
  allRenderSteps.forEach((step, si) => {
    if (!allMsgToFirstStep.has(step.messageIndex)) {
      allMsgToFirstStep.set(step.messageIndex, si);
    }
  });

  const originalToFiltered = new Map<number, number>();
  {
    for (let oi = 0; oi < allRenderSteps.length; oi++) {
      // In-bounds by loop guard.
      const step = allRenderSteps[oi]!;
      // allToFiltered counts the folded blocks' proxies (#2959).
      if (stepSurvives(step) || foldOfMsg.has(step.messageIndex)) {
        originalToFiltered.set(oi, allToFiltered[oi]!);
      }
    }
  }

  // For each section, find the filtered step index where its padding should be inserted
  const findFilteredInsertionPoint = (origStep: number): number | null => {
    for (let i = origStep; i < allRenderSteps.length; i++) {
      const fi = originalToFiltered.get(i);
      if (fi !== undefined) return fi;
    }
    return null;
  };

  // Map: filtered step index → sections to insert before it (in document order)
  const sectionsBeforeStep = new Map<number, SequenceSection[]>();
  const trailingSections: SequenceSection[] = [];

  for (const region of sectionRegions) {
    if (region.msgIndices.length === 0) {
      trailingSections.push(region.section);
      continue;
    }
    // In-bounds: msgIndices.length === 0 guard above.
    const firstMsgIdx = region.msgIndices[0]!;
    const origStep = allMsgToFirstStep.get(firstMsgIdx);
    if (origStep === undefined) {
      trailingSections.push(region.section);
      continue;
    }
    const filteredStep = findFilteredInsertionPoint(origStep);
    if (filteredStep === null) {
      trailingSections.push(region.section);
      continue;
    }
    const existing = sectionsBeforeStep.get(filteredStep) ?? [];
    existing.push(region.section);
    sectionsBeforeStep.set(filteredStep, existing);
  }

  // Section message counts for collapsed labels
  const sectionMsgCounts = new Map<number, number>();
  for (const region of sectionRegions) {
    sectionMsgCounts.set(region.section.lineNumber, region.msgIndices.length);
  }

  // Group box layout constants (needed early for Y offset)
  // Clear air between the outermost drawn edge and the canvas. Was an
  // unnamed `+ 10` on the right and nothing at all on the left.
  const sEdgePad = ctx.aesthetic(20);
  // The type of the group's name on its EXPANDED header strip only. Scaled
  // like every other label here; the strip's reserved height
  // (GROUP_PADDING_TOP + GROUP_LABEL_SIZE, above) is not, so a scaled-down
  // name simply sits in a roomier strip.
  //
  // A COLLAPSED group no longer borrows this (#447, reversing #242). #242's
  // argument was that collapsing is a reading gesture, so the name must not
  // change type under it. The counter-argument, which won on the mockup: a
  // collapsed group is not a header any more, it is a box standing on the
  // participant row, and every sibling there draws its name at
  // LABEL_FONT_SIZE weight 500. Matching the strip made it the one name on
  // that row set in something else.
  const sGroupLabelSize = ctx.text(GROUP_LABEL_SIZE);

  // Compute cumulative Y positions for each step, with section dividers as stable anchors
  const showTitle = !!title && parsedOptions['no-title'] !== 'on';
  const titleOffset = showTitle ? sTitleHeight : 0;
  const LEGEND_FIXED_GAP = 8;
  // Used tag values per group, as the renderer colours them: participants
  // (group propagation, receiver inheritance and default included), messages,
  // and group boxes' own metadata.
  const usedTagRecords: Record<string, string>[] = [];
  for (const tg of parsed.tagGroups) {
    const key = tagAttrKey(tg.name);
    const tm = resolveSequenceTags(parsed, tg.name);
    for (const v of [...tm.participants.values(), ...tm.messages.values()]) {
      if (v) usedTagRecords.push({ [key]: v });
    }
  }
  for (const g of parsed.groups) {
    if (g.metadata) usedTagRecords.push({ ...g.metadata });
  }
  const resolvedGroups = keepUsedTagValues(
    parsed.tagGroups
      .filter((tg) => tg.entries.length > 0)
      .map((tg) => ({
        name: tg.name,
        entries: tg.entries.map((e) => ({
          value: e.value,
          color: e.color,
          ...(e.treatments && { treatments: e.treatments }),
        })),
      })),
    parsed.tagGroups,
    usedTagRecords
  );
  // A collapsed pill whose group has hidden values grows to carry a closed eye
  // and the count, and stays in view beside the active group (#3045); in the
  // active group each hidden value gets room for its own closed eye (#2962).
  // Only where the legend's controls are drawn (`decorateLegendForHiding`).
  const eyesFor: HiddenSet =
    options?.exportWidth || !options?.onVisibilityToggle
      ? new Map<string, Set<string>>()
      : canonicalHidden(parsed.tagGroups, options.hiddenTagValues);
  const pillAddons = pillHiddenAddons(eyesFor);
  const legendConfig: LegendConfig = {
    groups: withEyeRoom(resolvedGroups, eyesFor),
    position: { placement: 'top-center', titleRelation: 'below-title' },
    // `exportWidth` is set by the export handler alone (the CLI, embeds, the
    // app's export); a static render draws the plain key, never the app's
    // group pill (#1826).
    mode: options?.exportWidth ? 'export' : 'preview',
    ...(Object.keys(pillAddons).length > 0 && {
      pillAddonWidths: pillAddons,
    }),
  };
  // §1.9 `no-legend` — suppress the legend and collapse the band reserved for
  // it above the participant row.
  const noLegend = legendSuppressed(parsedOptions);
  // `Show all` goes on a row of its own when the legend leaves no room beside
  // it (#2962). Decided here, before the strips are counted, so against the
  // most messages it can name; the row is kept in the band and the drawing
  // follows this decision.
  const activeLegend =
    eyesFor.size > 0 && !noLegend
      ? computeLegendLayout(
          { ...legendConfig, align: frameAlign(parsed.frame, 'legend') },
          { activeGroup: activeTagGroup ?? null },
          containerWidth
        )
      : null;
  const showAllRow =
    activeLegend !== null &&
    !showAllFitsBeside(activeLegend, parsed.messages.length, containerWidth);
  const legendTopSpace =
    parsed.tagGroups.length > 0 && !noLegend
      ? Math.max(
          getMaxLegendReservedHeight(legendConfig, containerWidth),
          showAllRow ? activeLegend.height + SHOW_ALL_ROW_H : 0
        ) + LEGEND_FIXED_GAP
      : 0;
  // With a legend above the participants the drawing starts LEGEND_BODY_GAP
  // under the legend's ink (#1838). The band is the legend's own row start, so
  // what the participant offset and a group's empty label strip already add
  // below it comes off the reserve.
  const legendBand =
    legendTopSpace > 0
      ? legendInkBottom(legendTopSpace - LEGEND_FIXED_GAP) +
        LEGEND_BODY_GAP -
        sParticipantYOffset -
        (parsed.groups.length > 0 ? GROUP_LABEL_SIZE : 0)
      : 0;
  // §1.9 `legend-inline` (decision #50): try a one-line header (title left,
  // legend flushed right). Falls back to the stacked band when the legend can't
  // fit beside the title. The header is laid out against `containerWidth` — the
  // same width the legend reserve (getMaxLegendReservedHeight above) uses and
  // the only width finalized this early (svgWidth is derived downstream), so the
  // participant-offset decision here and the title/legend render below share one
  // consistent `header`.
  const inlineRequested = legendInlineRequested(parsedOptions);
  const hasLegendForHeader = parsed.tagGroups.length > 0 && !noLegend;
  const legendExtent =
    inlineRequested && hasLegendForHeader
      ? getLegendExtent(
          {
            ...legendConfig,
            position: {
              placement: 'top-center',
              titleRelation: 'inline-with-title',
            },
          },
          { activeGroup: activeTagGroup ?? null },
          containerWidth
        )
      : { width: 0, height: 0 };
  const header = layoutInlineHeader({
    requested: inlineRequested,
    title: title ?? '',
    hasLegend: hasLegendForHeader,
    legendWidth:
      legendExtent.width +
      (activeLegend ? showAllWidth(parsed.messages.length) : 0),
    legendHeight: legendExtent.height,
    containerWidth,
    titleBandHeight: titleOffset,
    legendReserve: legendTopSpace,
    titleBaselineY: ctx.structural(TITLE_Y),
    titleFontSize: ctx.text(TITLE_FONT_SIZE),
  });
  // Use parsed.groups (not projected groups) to keep vertical space consistent
  // even when all groups are collapsed into virtual participants.
  //
  // §2.3 nesting: every level of containment stacks one more label strip above
  // the participant row, because the lifelines all start together and so the
  // header has to grow upward instead. A flat diagram is `maxGroupDepth === 0`
  // and reserves exactly what it always did.
  const maxGroupDepth = parsed.groups.reduce((d, g) => Math.max(d, g.depth), 0);
  const groupOffset =
    parsed.groups.length > 0
      ? (maxGroupDepth + 1) * GROUP_PADDING_TOP + GROUP_LABEL_SIZE
      : 0;
  const participantStartY =
    sTopMargin +
    titleOffset +
    (header.inline ? 0 : legendBand) +
    sParticipantYOffset +
    groupOffset;
  const lifelineStartY0 = participantStartY + sBoxH;
  const messageStartOffset =
    sMsgStartOffset +
    (parsed.groups.length > 0 ? groupBottomPad(0, maxGroupDepth) : 0);
  const ACTIVATION_NEST_OFFSET = ctx.structural(6);

  // Room inserted before a step whose label would sit on the end of a bar it
  // only passes. A bar with no return ends ACTIVATION_IMPLICIT_END_CLEARANCE
  // above the next step — the same height the next step's label is drawn at,
  // so a label centred over that bar's column was drawn on top of its end
  // (tracker #972). The room goes between the bar's end and the row: the bar
  // keeps ending where it did, and the row moves down far enough for its
  // label to clear it.
  const labelRoomBefore: number[] = new Array<number>(renderSteps.length).fill(
    0
  );
  {
    for (const act of activations) {
      if (!act.implicitEnd || act.endsAfterLast) continue;
      if (act.endStep <= act.startStep) continue;
      const step = renderSteps[act.endStep];
      if (!step || step.from === step.to) continue;
      // Its own arrow is supposed to touch it
      if (step.from === act.participantId || step.to === act.participantId) {
        continue;
      }
      const hasLabel = stepLabelLines[act.endStep]!.lines.length > 0;
      const fromX = relX.get(step.from);
      const toX = relX.get(step.to);
      const barX = relX.get(act.participantId);
      if (!hasLabel || fromX === undefined || toX === undefined) continue;
      if (barX === undefined) continue;
      const isCall = step.type === 'call';
      const fontSize = isCall ? MSG_LABEL_FONT_SIZE : RETURN_LABEL_FONT_SIZE;
      const baseline = isCall ? MSG_LABEL_OFFSET : RETURN_LABEL_OFFSET;
      // The label is drawn between the arrow's activation edges, which sit up
      // to half a bar width off the lifeline centres used here; the halo is
      // half the label's 4px stroke.
      const halfW = stepLabelWidth(act.endStep) / 2 + sActivationWidth / 2 + 2;
      const midX = (fromX + toX) / 2;
      const left =
        barX - sActivationWidth / 2 + act.depth * ACTIVATION_NEST_OFFSET;
      if (midX + halfW <= left || midX - halfW >= left + sActivationWidth) {
        continue;
      }
      // Label top (baseline, glyph height, halo, wrapped lines) clears the
      // bar's end by ACTIVATION_LABEL_GAP.
      const room =
        baseline +
        fontSize +
        2 +
        stepLabelExtraHeight(act.endStep) +
        ACTIVATION_LABEL_GAP -
        ACTIVATION_IMPLICIT_END_CLEARANCE;
      labelRoomBefore[act.endStep] = Math.max(
        labelRoomBefore[act.endStep]!,
        room
      );
    }
    // A wrapped label's extra lines stack upward from its arrow, so the row
    // moves down by their height and the label's top stays where a one-line
    // label's was (#2977). A self-call's lines run down beside its loop
    // instead, and the row after it moves (see the layout loop).
    renderSteps.forEach((step, i) => {
      if (step.from === step.to) return;
      labelRoomBefore[i] = Math.max(
        labelRoomBefore[i]!,
        stepLabelExtraHeight(i)
      );
    });
  }

  const stepYPositions: number[] = [];
  // Where step i would sit with no section heading before it (#2828).
  const stepYBeforeSection: number[] = [];
  const sectionYPositions = new Map<number, number>(); // section lineNumber → Y
  let layoutEndY: number; // final Y after all steps and trailing sections
  let stepsEndY: number; // where a step after the last one would sit
  // Notes with no call above them stack here, clear of the participant row and
  // a group frame's foot (#2976).
  const leadingNotesTop =
    lifelineStartY0 +
    (messageStartOffset - sMsgStartOffset) +
    NOTE_OFFSET_BELOW;
  {
    let curY = lifelineStartY0 + messageStartOffset;
    if (leadingNoteRel.size > 0) {
      curY = Math.max(
        curY,
        leadingNotesTop + leadingNotesHeight + NOTE_TRAILING_GAP
      );
    }
    for (let i = 0; i < renderSteps.length; i++) {
      // Insert section padding before this step if needed
      const sections = sectionsBeforeStep.get(i);
      stepYBeforeSection.push(curY);
      if (sections) {
        for (const sec of sections) {
          const bandPad = collapsedBandPad(sec);
          curY += extraBeforeSection.get(sec.lineNumber) ?? 0;
          curY += SECTION_TOP_PAD + bandPad;
          sectionYPositions.set(sec.lineNumber, curY);
          curY += SECTION_BOTTOM_PAD + bandPad;
        }
      }

      // In-bounds by loop guard.
      const step = renderSteps[i]!;
      // Add extra spacing before the first render step of a flagged message (block spacing)
      if (msgToFirstStep.get(step.messageIndex) === i) {
        const extra = extraBeforeMsg.get(step.messageIndex) ?? 0;
        curY += extra;
      }
      curY += labelRoomBefore[i]!;
      // Clear the note-led branches between this call and its anchor (#2957).
      const minGap =
        msgToFirstStep.get(step.messageIndex) === i
          ? minGapAfterAnchor.get(step.messageIndex)
          : undefined;
      if (minGap) {
        const anchorStep = msgToLastStep.get(minGap.anchorMsgIdx);
        if (anchorStep !== undefined && anchorStep < i) {
          curY = Math.max(curY, stepYPositions[anchorStep]! + minGap.gap);
        }
      }
      stepYPositions.push(curY);
      const isSelfCall = step.type === 'call' && step.from === step.to;
      curY += isSelfCall
        ? sSelfCallHeight + 25 + stepLabelExtraHeight(i)
        : stepSpacing;
    }
    stepsEndY = curY;
    // Handle trailing sections (after all steps)
    for (const sec of trailingSections) {
      const bandPad = collapsedBandPad(sec);
      curY += extraBeforeSection.get(sec.lineNumber) ?? 0;
      curY += SECTION_TOP_PAD + bandPad;
      sectionYPositions.set(sec.lineNumber, curY);
      curY += SECTION_BOTTOM_PAD + bandPad;
    }
    // Extend for trailing notes that have no following message
    curY += trailingNoteSpace;
    layoutEndY = curY;
  }

  // Helper: compute Y for a step index
  // Callers always pass a valid filtered step index from renderSteps (which is
  // 1:1 with stepYPositions by construction in the layout loop above).
  const stepY = (i: number) => stepYPositions[i]!;

  // Compute absolute Y positions for each note element
  const noteYMap = new Map<SequenceNote, number>();
  {
    // The lowest bottom of the notes placed so far below each call's step.
    // Every note under one call stacks below all the others, wherever each
    // sits in the source — a note after a block used to take the same Y as
    // the note ending that block (#2976).
    const stackBottom = new Map<number, number>();
    const computeNotePositions = (els: readonly SequenceElement[]): void => {
      for (let i = 0; i < els.length; i++) {
        // In-bounds by loop guard.
        const el = els[i]!;
        if (isSequenceNote(el)) {
          const leadingRel = leadingNoteRel.get(el);
          if (leadingRel !== undefined) {
            noteYMap.set(el, leadingNotesTop + leadingRel);
            continue;
          }
          const si = findAssociatedLastStep(el);
          if (si < 0) continue;
          const ledTopRel = noteLedTopRel.get(el);
          let noteTopY =
            ledTopRel !== undefined
              ? // Below a note-led branch's header (#2957)
                stepY(si) + ledTopRel
              : // Larger offset after self-calls
                stepY(si) + noteOffsetBelow(el);
          const below = stackBottom.get(si);
          if (below !== undefined) {
            noteTopY = Math.max(noteTopY, below + NOTE_OFFSET_BELOW);
          }
          stackBottom.set(si, noteTopY + noteHeight(el));
          noteYMap.set(el, noteTopY);
        } else if (isSequenceBlock(el)) {
          computeNotePositions(el.children);
          if (el.elseIfBranches) {
            for (const branch of el.elseIfBranches) {
              computeNotePositions(branch.children);
            }
          }
          computeNotePositions(el.elseChildren);
        }
      }
    };
    if (elements && elements.length > 0) {
      computeNotePositions(elements);
    }
  }

  // Ensure contentBottomY accounts for all note extents
  const lastStep = renderSteps[renderSteps.length - 1];
  const lastIsSelfCall =
    lastStep?.type === 'call' && lastStep.from === lastStep.to;
  const lastStepTrailing = lastIsSelfCall
    ? sSelfCallHeight + 25 + stepLabelExtraHeight(renderSteps.length - 1)
    : stepSpacing;
  let contentBottomY =
    renderSteps.length > 0
      ? Math.max(
          // In-bounds: renderSteps.length > 0 guarantees stepYPositions is
          // non-empty (1:1 with renderSteps in the layout loop above).
          stepYPositions[stepYPositions.length - 1]! + lastStepTrailing,
          layoutEndY
        )
      : layoutEndY;
  /** The bottom edge of a drawn note's box (or its chip row). */
  const noteBottomY = (note: SequenceNote, noteTopY: number): number =>
    noteTopY + noteHeight(note);
  for (const [note, noteTopY] of noteYMap) {
    contentBottomY = Math.max(
      contentBottomY,
      noteBottomY(note, noteTopY) + NOTE_TRAILING_GAP
    );
  }
  const noteLayouts = new Map<SequenceNote, NoteLayout>();
  for (const [note, topY] of noteYMap) {
    const { position, dx, width } = noteColumn(note);
    noteLayouts.set(note, {
      topY,
      position,
      dx,
      width,
      textWidth: noteTextWidth(width),
      collapsed: isNoteFolded(note),
    });
  }
  const stepLabels = renderSteps.map((step) => displayMessageLabel(step));
  const messageAreaHeight = contentBottomY - lifelineStartY0;
  const lifelineLength = messageAreaHeight + sLifelineTail;
  /**
   * How far past the OUTERMOST lifeline on a side the drawn content reaches.
   * A participant box overhangs its lifeline by half its width, and a group
   * frame around that participant reaches GROUP_PADDING_X further still.
   */
  const edgeProjection = (id: ParticipantId | undefined): number => {
    if (!id) return sBoxW / 2;
    const framed = parsed.groups.some((g: SequenceGroup) =>
      g.participantIds.includes(id)
    );
    return framed ? sBoxW / 2 + GROUP_PADDING_X : sBoxW / 2;
  };

  // Compute right-edge projection: how far content extends past the rightmost lifeline
  const rightmostId = participants[participants.length - 1]?.id;
  let rightProjection = edgeProjection(rightmostId);
  if (rightmostId) {
    // Self-calls on rightmost: loop + label projection (+ activation nesting buffer)
    for (const step of renderSteps) {
      if (step.from === step.to && step.from === rightmostId) {
        const selfProj = sActivationWidth + sSelfCallWidth;
        let labelProj = 0;
        // Self-call labels render at the fixed 12px message-label size, and
        // reach as far as their widest wrapped line (#2977).
        const w = stepLabelWidth(renderSteps.indexOf(step));
        if (w > 0) labelProj = w + 15;
        rightProjection = Math.max(rightProjection, selfProj + labelProj);
      }
    }
    // Block frames spanning rightmost participant (must match FRAME_PADDING_X = 30 in block rendering below)
    const blockFramePadX = 30;
    const hasBlockWithRightmost = (
      els: readonly SequenceElement[]
    ): boolean => {
      for (const el of els) {
        if (isSequenceBlock(el)) {
          const involvesRightmost = (
            children: readonly SequenceElement[]
          ): boolean =>
            children.some(
              (c) =>
                !isSequenceBlock(c) &&
                !isSequenceNote(c) &&
                !isSequenceSection(c) &&
                'from' in c &&
                (c.from === rightmostId || c.to === rightmostId)
            );
          if (
            involvesRightmost(el.children) ||
            involvesRightmost(el.elseChildren) ||
            el.elseIfBranches?.some((b) => involvesRightmost(b.children))
          )
            return true;
          if (
            hasBlockWithRightmost(el.children) ||
            hasBlockWithRightmost(el.elseChildren) ||
            el.elseIfBranches?.some((b) => hasBlockWithRightmost(b.children))
          )
            return true;
        }
      }
      return false;
    };
    if (elements && hasBlockWithRightmost(elements))
      rightProjection = Math.max(rightProjection, sBoxW / 2 + blockFramePadX);
  }
  let rightMargin = Math.max(rightProjection + sEdgePad, sGap / 2);

  // 🔴 The left side gets the SAME projection as the right. It used to be a
  // bare `sGap / 2`, with nothing said about the box or the group frame — so a
  // leftmost participant inside a `[Group]` had its frame drawn 15px past a
  // margin that never budgeted for it, and the frame sat flush against the
  // canvas edge or was cut by it. Nothing projects further left than a group
  // frame: notes hang to the right of their lifeline and a self-call loops
  // right, which is why the right side alone carries those two terms.
  let leftMargin = Math.max(
    edgeProjection(participants[0]?.id) + sEdgePad,
    sGap / 2
  );
  // Lifelines span (n-1) gaps; overhang past the last lifeline (box half,
  // group padding) is already covered by rightMargin's rightProjection. The
  // previous `participants.length * sGap` baked one phantom trailing gap into
  // totalWidth, so wide-container centering sat every diagram left of center.
  const diagramWidth = Math.max(0, participants.length - 1) * sGap;
  let totalWidth = Math.max(
    leftMargin + diagramWidth + rightMargin,
    sBoxW + 40
  );
  const contentHeight =
    participantStartY + sBoxH + Math.max(lifelineLength, 40) + 40;
  const totalHeight = contentHeight;

  let svgWidth = Math.max(totalWidth, containerWidth);

  let offsetX = leftMargin + Math.max(0, (svgWidth - totalWidth) / 2);

  // Build participant x-position lookup with redistributed gaps
  const participantX = new Map<string, number>();
  const buildParticipantX = (): void => {
    let px = offsetX;
    participantX.clear();
    participants.forEach((p, i) => {
      participantX.set(p.id, px);
      if (i < participants.length - 1) {
        const nextId = participants[i + 1]!.id;
        px += groupBoundaryIds.has(nextId) ? sBetweenGap : sWithinGap;
      }
    });
  };
  buildParticipantX();

  // Post-layout content scan: detect labels/notes that overflow the SVG
  // boundaries. Message labels render at a fixed 12px font (unscaled) so they
  // can extend past the scaled participant grid at small scale factors.
  //
  // This must ITERATE. A single pass is coordinate-inconsistent in two ways:
  //   1. Padding the left margin shifts the whole grid rightward, which moves
  //      right-edge content that was already measured — leaving the right pad
  //      short by exactly the left pad (content clips off the right edge).
  //   2. When the container is wider than the diagram, the centering term only
  //      absorbs a fraction of a one-shot pad, so left content can still poke
  //      out negative.
  // Re-scanning in the shifted frame until stable resolves both. Padding only
  // ever grows, so this converges in a couple of passes; cap it for safety.
  //
  // 🔴 Overflow is measured against the diagram's OWN extent — `totalWidth`,
  // starting at the centering shift — never the centered canvas. Measured
  // against the canvas, a pad on one side re-centres the grid by half of it,
  // and pads on both sides cancel: a label stayed 3px past a canvas fitted to
  // its container however many passes ran (#1510). Content inside the extent
  // is inside the canvas too, which is the extent plus the shift each side.
  //
  // The activation-width safety margin covers a second mismatch: the scan places
  // message labels at the lifeline-center midpoint, but the renderer anchors
  // them at the activation-box-edge midpoint (see the `midX = (x1 + x2) / 2`
  // using `arrowEdgeX` below). Those differ by up to half an activation width
  // when the two endpoints' activation states are asymmetric.
  // Half an activation width covers the lifeline-center vs activation-edge
  // mismatch; +2px covers the label's stroke halo (`stroke-width: 4`, painted
  // under the fill) so glyph edges never touch the viewBox boundary.
  const labelSafety = sActivationWidth / 2 + 2;
  const scanNotes = (
    els: readonly SequenceElement[],
    acc: { left: number; right: number }
  ): void => {
    for (const el of els) {
      if (isSequenceNote(el)) {
        const px = participantX.get(el.participantId);
        if (px !== undefined) {
          const { dx, width } = noteColumn(el);
          acc.left = Math.min(acc.left, px + dx);
          acc.right = Math.max(acc.right, px + dx + width);
        }
      } else if (isSequenceBlock(el)) {
        scanNotes(el.children, acc);
        scanNotes(el.elseChildren, acc);
        if (el.elseIfBranches) {
          for (const b of el.elseIfBranches) scanNotes(b.children, acc);
        }
      }
    }
  };
  for (let pass = 0; pass < 4; pass++) {
    const extentLeft = offsetX - leftMargin;
    const extentRight = extentLeft + totalWidth;
    let contentLeft = extentLeft;
    let contentRight = extentRight;
    for (const [si, step] of renderSteps.entries()) {
      // The widest line as drawn: a wrapped label is no wider (#2977).
      const labelW = stepLabelWidth(si, 12);
      if (labelW === 0) continue;
      if (step.from === step.to) {
        const px = participantX.get(step.from);
        if (px !== undefined) {
          const loopRight =
            px +
            sActivationWidth / 2 +
            sSelfCallWidth +
            5 +
            labelW +
            labelSafety;
          contentRight = Math.max(contentRight, loopRight);
        }
      } else {
        const fromX = participantX.get(step.from);
        const toX = participantX.get(step.to);
        if (fromX !== undefined && toX !== undefined) {
          const midX = (fromX + toX) / 2;
          contentLeft = Math.min(contentLeft, midX - labelW / 2 - labelSafety);
          contentRight = Math.max(
            contentRight,
            midX + labelW / 2 + labelSafety
          );
        }
      }
    }
    // Scan notes for overflow past either edge (a lone participant's note,
    // or a minimum-width note in a narrow outer lane)
    if (elements) {
      const acc = { left: contentLeft, right: contentRight };
      scanNotes(elements, acc);
      contentLeft = acc.left;
      contentRight = acc.right;
    }
    const neededLeftPad = Math.max(0, extentLeft - contentLeft);
    const neededRightPad = Math.max(0, contentRight - extentRight);
    if (neededLeftPad <= 0.5 && neededRightPad <= 0.5) break;
    leftMargin += neededLeftPad;
    rightMargin += neededRightPad;
    totalWidth = Math.max(leftMargin + diagramWidth + rightMargin, sBoxW + 40);
    svgWidth = Math.max(totalWidth, containerWidth);
    offsetX = leftMargin + Math.max(0, (svgWidth - totalWidth) / 2);
    buildParticipantX();
  }

  // ── Frames ───────────────────────────────────────────────

  // Every collapsed group, from the source groups: the collapse projection
  // drops them from `groups`, and the participant standing for each is
  // named after it.
  const collapsedGroupBoxes = new Map<string, CollapsedGroupBox>();
  // Is any group still drawn as a frame on this row? The collapse projection
  // empties a collapsed group's `participantIds`, so a group with members that
  // still resolve to a column is an expanded one. A collapsed group sizes
  // itself against this: matching an expanded frame when there is one to match,
  // and an ordinary participant when there is not (#447).
  const hasExpandedGroup = groups.some((g) =>
    g.participantIds.some((id) => participantX.has(id))
  );
  for (const group of parsed.groups) {
    if (!effectiveCollapsedGroups.has(group.lineNumber)) continue;
    // A collapsed group agrees with whatever else is on the participant row.
    // When another group is expanded it matches that frame exactly, top and
    // bottom, so the two read as the same kind of object. When nothing else
    // is expanded there is nothing to agree with, and it takes an ordinary
    // participant's height so the row keeps one shared top edge instead of
    // one box standing 30px proud of its neighbours (#447).
    //
    // Layout is unaffected either way: `groupOffset` and `messageStartOffset`
    // reserve the group padding from `parsed.groups`, not from the projected
    // view, so toggling a group still moves nothing. A compact box simply
    // leaves the reserved strip above it empty.
    // At its own depth, so a collapsed group stands exactly where its frame
    // would have: a nested one keeps the inner strip's top edge and stays
    // inside the parent frame it is a column of, rather than rising to the
    // outermost one and punching through it. At its own depth at the bottom
    // too, so it closes on the same line its frame would have — inside its
    // parent's, not level with it.
    const padTop = hasExpandedGroup
      ? (maxGroupDepth + 1 - group.depth) * GROUP_PADDING_TOP
      : 0;
    const padBottom = hasExpandedGroup
      ? groupBottomPad(group.depth, maxGroupDepth)
      : 0;
    const height = sBoxH + padTop + padBottom;
    const barHeight = collapseBarHeight(ctx);
    collapsedGroupBoxes.set(collapsedGroupId(group, parsed.groups), {
      name: group.name,
      lineNumber: group.lineNumber,
      depth: group.depth,
      participantIds: group.participantIds,
      ...(group.metadata !== undefined && { metadata: group.metadata }),
      padTop,
      padBottom,
      height,
      // Centred in the box ABOVE the bar, so the bar does not push the name
      // off-centre the way it would if the whole box were used.
      nameY: -padTop + (height - barHeight) / 2,
    });
  }

  // 🔴 Outermost first. A nested frame is drawn ON TOP of its parent's, so its
  // own header strip and hit area win the clicks inside it; the other order
  // buries an inner group under the box that contains it, where nothing can
  // toggle it.
  const framedGroups = [...groups].sort((a, b) => a.depth - b.depth);
  // Every column's x, ascending — used to find the lifeline on either side of
  // a nested group so its frame can split the gap between them.
  const allColumnXs = [...participantX.values()].sort((a, b) => a - b);
  // Each frame's horizontal extent, by group name. Filled outermost-first, so
  // a nested group always finds its parent's already computed.
  const frameExtents = new Map<string, { minX: number; maxX: number }>();
  const groupFrames: GroupFrame[] = [];
  for (const group of framedGroups) {
    if (group.participantIds.length === 0) continue;

    // Find X bounds from member participant positions
    const memberXs = group.participantIds
      .map((id) => participantX.get(id))
      .filter((x): x is number => x !== undefined);
    if (memberXs.length === 0) continue;

    const firstX = Math.min(...memberXs);
    const lastX = Math.max(...memberXs);
    // A nested frame draws narrower rather than its parent drawing wider, so a
    // flat diagram's horizontal extents — and every margin computed from
    // GROUP_PADDING_X — are exactly what they were.
    const padX = Math.max(
      GROUP_NEST_MIN_PAD_X,
      GROUP_PADDING_X - group.depth * GROUP_NEST_INSET_X
    );
    let minX = firstX - sBoxW / 2 - padX;
    let maxX = lastX + sBoxW / 2 + padX;

    // A nested frame's side borders BISECT the gap to the column outside it,
    // rather than sitting a fixed distance from their own edge member. Boxes
    // are uniformly wide and centred on their lifeline, so the midpoint of two
    // adjacent centres is also the midpoint of the space between the boxes —
    // the frame lands exactly halfway, and the air it leaves on the inside
    // matches the air on the outside however the gap was redistributed.
    if (group.depth > 0) {
      const prevX = allColumnXs.filter((x) => x < firstX).pop();
      const nextX = allColumnXs.find((x) => x > lastX);
      if (prevX !== undefined) minX = (prevX + firstX) / 2;
      if (nextX !== undefined) maxX = (lastX + nextX) / 2;

      // The neighbour may sit OUTSIDE the parent — a nested group that is its
      // parent's first or last member has one — and bisecting to it would put
      // the inner frame through the outer one's wall. Keep it inside.
      const parent = group.parent ? frameExtents.get(group.parent) : undefined;
      if (parent) {
        minX = Math.max(minX, parent.minX + GROUP_NEST_MIN_PAD_X);
        maxX = Math.min(maxX, parent.maxX - GROUP_NEST_MIN_PAD_X);
      }
    }
    frameExtents.set(group.name, { minX, maxX });

    // Each level of nesting gives up one strip of the reserved header, so the
    // outermost frame starts highest and every frame's members share a
    // baseline. The same happens below, so a nested frame's bottom edge clears
    // its parent's instead of sharing a line with it.
    const boxY =
      participantStartY - (maxGroupDepth + 1 - group.depth) * GROUP_PADDING_TOP;
    groupFrames.push({
      group,
      x: minX,
      y: boxY,
      width: maxX - minX,
      height:
        sBoxH +
        (participantStartY - boxY) +
        groupBottomPad(group.depth, maxGroupDepth),
      headerHeight: participantStartY - boxY,
      // Centred across the header strip.
      labelX: (minX + maxX) / 2,
      labelY: boxY + sGroupLabelSize + 4,
    });
  }

  /** The first drawn step of any of these messages, or `Infinity`. */
  const firstStepOf = (indices: readonly number[]): number => {
    let first = Infinity;
    for (const mi of indices) {
      const step = msgToFirstStep.get(mi);
      if (step !== undefined) first = Math.min(first, step);
    }
    return first;
  };

  // Self-loop projects ACTIVATION_WIDTH/2 + SELF_CALL_WIDTH (=35) past the
  // lifeline; FRAME_PADDING_X (=30) leaves no breathing room. When a block
  // contains a self-arrow, extend the frame on the loop's side so the loop
  // sits comfortably inside.
  const SELF_ARROW_PROJECTION = sActivationWidth / 2 + sSelfCallWidth;

  // ── Note boxes ───────────────────────────────────────────
  const noteBoxes = new Map<SequenceNote, NoteBox>();
  // A bullet's body sits this far right of its glyph, continuation lines too.
  const BULLET_BODY_INDENT = 10;
  for (const [note, noteLayout] of noteLayouts) {
    const px = participantX.get(note.participantId);
    if (px === undefined) continue;
    const { topY, position, dx, width, textWidth, collapsed } = noteLayout;
    const isRight = position === 'right';
    const colX = px + dx;
    if (collapsed) {
      // The chip sits at the column's near edge, centred in its row.
      const chipX = isRight ? colX : colX + width - NOTE_CHIP_W;
      const chipY = topY + (NOTE_CHIP_ROW - NOTE_CHIP_H) / 2;
      const leaderY = chipY + NOTE_CHIP_H / 2;
      noteBoxes.set(note, {
        collapsed: true,
        position,
        leader: {
          dotX: px, // moved to a live bar's edge once bars exist
          endX: isRight ? chipX : chipX + NOTE_CHIP_W,
          y: leaderY,
        },
        x: chipX,
        y: chipY,
        width: NOTE_CHIP_W,
        height: NOTE_CHIP_H,
        lines: [],
      });
      continue;
    }
    const wrappedLines = wrapTextLines(note.text, textWidth, sNoteFontSize);
    const noteH = wrappedLines.length * sNoteLineH + sNotePadV * 2;
    // Level with the first line of text: the middle of its line box.
    const leaderY = topY + sNotePadV + sNoteLineH / 2;
    noteBoxes.set(note, {
      collapsed: false,
      position,
      leader: {
        dotX: px, // moved to a live bar's edge once bars exist
        endX: isRight ? colX : colX + width,
        y: leaderY,
      },
      x: colX,
      y: topY,
      width,
      height: noteH,
      lines: wrappedLines.map((line, li) => ({
        kind: line.kind,
        text: line.text,
        x: colX + sNotePadH + (line.kind === 'plain' ? 0 : BULLET_BODY_INDENT),
        y: topY + sNotePadV + (li + 1) * sNoteLineH - 3,
        ...(line.kind === 'bullet-first' && { bulletX: colX + sNotePadH }),
      })),
    });
  }

  /** Where the walk put a note-led branch's header, or undefined (#2957). */
  const headerYOf = (
    children: readonly SequenceElement[]
  ): number | undefined => {
    const header = noteLedHeaderRel.get(children);
    if (!header) return undefined;
    const anchorStep = msgToLastStep.get(header.anchorMsgIdx);
    return anchorStep === undefined
      ? undefined
      : stepY(anchorStep) + header.rel;
  };
  // Block frames, parent before child — the order they are drawn.
  const blockFrames: BlockFrame[] = [];
  const foldBands: FoldBand[] = [];
  // Strips of hidden messages (#2962): from the leftmost lifeline the run
  // touches to the rightmost, on the proxy's row, with the folded section's
  // marks — filled where a participant sent, a ring where it only received.
  const hiddenStrips: HiddenStrip[] = [];
  for (const [run, at] of runStepOf) {
    const participation = summarizeSectionParticipation(
      messages,
      run.msgIndices
    );
    const marks: SectionMark[] = [];
    for (const participant of participants) {
      const markX = participantX.get(participant.id);
      const part = participation.get(participant.id);
      if (markX === undefined || !part) continue;
      marks.push({ participantId: participant.id, x: markX, part, radius: 3 });
    }
    if (marks.length === 0) continue;
    const xs = marks.map((m) => m.x);
    let x1 = Math.min(...xs);
    let x2 = Math.max(...xs);
    // Self-calls only: a stub to the right, where the loop would be.
    if (x2 - x1 < sSelfCallWidth) x2 = x1 + sSelfCallWidth;
    x1 -= HIDDEN_STRIP_HEIGHT / 2;
    x2 += HIDDEN_STRIP_HEIGHT / 2;
    const numberOf = (mi: number): number | undefined => {
      const m = messages[mi];
      return m ? sourceMessageNumberByLine.get(m.lineNumber) : undefined;
    };
    const values = new Map<string, HiddenValue>();
    const holds: string[] = [];
    for (const mi of run.msgIndices) {
      const m = messages[mi]!;
      const n = autonumber ? numberOf(mi) : undefined;
      const text = m.label || `${m.from} \u2192 ${m.to}`;
      holds.push(n === undefined ? text : `${n} ${text}`);
      for (const v of hiddenValuesOf.get(mi) ?? [])
        values.set(`${v.group}:${v.value}`.toLowerCase(), v);
    }
    hiddenStrips.push({
      lineNumber: messages[run.msgIndices[0]!]!.lineNumber,
      x1,
      x2,
      y: stepY(at),
      height: HIDDEN_STRIP_HEIGHT,
      label: hiddenRunLabel(run, autonumber ? numberOf : null),
      holds,
      values: [...values.keys()],
      valueNames: [...values.values()].map((v) => v.value),
      marks,
    });
  }
  // Each branch of each block — its messages and the Y its region ends at
  // (the next divider, or the frame's bottom). A bar with no return of its
  // own stops inside the branch it started in (#2666).
  const branchSpans: { indices: ReadonlySet<number>; bottom: number }[] = [];
  /**
   * The lowest a block's frame must reach to hold the notes inside it, at any
   * depth: FRAME_PADDING_BOTTOM below its own last note, BLOCK_NEST_INSET
   * below a nested block's. A note ending a block used to hang below the
   * frame, since the frame stopped at its last call (#2842).
   */
  const notesBottomIn = (els: readonly SequenceElement[]): number => {
    let bottom = -Infinity;
    for (const el of els) {
      if (isSequenceNote(el)) {
        const noteTopY = noteYMap.get(el);
        if (noteTopY !== undefined) {
          bottom = Math.max(
            bottom,
            noteBottomY(el, noteTopY) + FRAME_PADDING_BOTTOM
          );
        }
      } else if (isSequenceBlock(el)) {
        bottom = Math.max(bottom, blockNotesBottom(el) + BLOCK_NEST_INSET);
      }
    }
    return bottom;
  };
  const blockNotesBottom = (block: SequenceBlock): number =>
    Math.max(
      notesBottomIn(block.children),
      ...(block.elseIfBranches ?? []).map((b) => notesBottomIn(b.children)),
      notesBottomIn(block.elseChildren)
    );
  /**
   * A fold's band — the whole block's, or a folded branch's strip — over the
   * columns from `x` to `right`, with the folded section's marks (#2959,
   * #2960).
   */
  const makeFoldBand = (
    fold: BlockFold,
    foldAt: number,
    x: number,
    right: number
  ): FoldBand => {
    // A branch strip stands under the frame's label row when it is the `if`
    // arm, whose label is the frame's own; elsewhere it takes the head's row.
    const top =
      stepY(foldAt) -
      FRAME_PADDING_TOP +
      (fold.arm?.kind === 'if' ? FRAME_LABEL_HEIGHT : 0);
    // A message hidden by tag value leaves no mark on the band (#2962).
    const participation = summarizeSectionParticipation(
      messages,
      fold.msgIndices.filter((mi) => !hiddenValuesOf.has(mi))
    );
    const marks: SectionMark[] = [];
    for (const participant of participants) {
      const markX = participantX.get(participant.id);
      if (markX === undefined || markX < x || markX > right) continue;
      const part = participation.get(participant.id);
      marks.push({
        participantId: participant.id,
        x: markX,
        ...(part !== undefined && { part }),
        radius: part ? sectionMarkRadius(part.sends + part.receives) : 2.5,
      });
    }
    const involvedXs = marks.filter((m) => m.part).map((m) => m.x);
    const armKeys = sequenceBlockArms(fold.block).map((a) => a.key);
    return {
      key: fold.key,
      lineNumber: fold.arm ? fold.arm.openLine : fold.block.lineNumber,
      x,
      y: top,
      width: right - x,
      height: FOLD_BAND_HEIGHT,
      label: {
        x: x + 6,
        y: top + FOLD_BAND_LABEL_BASELINE,
        text: blockFoldLabel(fold, hiddenValuesOf),
      },
      foldCounts: blockFoldCounts(fold, hiddenValuesOf),
      head: blockFoldHead(fold),
      ...(fold.arm && { branch: true as const }),
      ...(!fold.arm && armKeys.length > 1 && { armKeys }),
      ...(fold.merged && { armKeys: fold.merged.map((a) => a.key) }),
      ...(fold.faded && { faded: true as const }),
      ...(fold.picked &&
        fold.arm && {
          pick: {
            key: fold.arm.key,
            picked: true,
            others: sequenceBlockArms(fold.block).length - 1,
          },
        }),
      marks,
      markY: top + FOLD_BAND_MARK_OFFSET,
      reach:
        involvedXs.length > 1
          ? { x1: Math.min(...involvedXs), x2: Math.max(...involvedXs) }
          : null,
    };
  };

  const layoutBlockFrames = (
    els: readonly SequenceElement[],
    parent?: { x: number; right: number; bottom: number }
  ): void => {
    for (const el of els) {
      if (!isSequenceBlock(el)) continue;

      const ifIndices = collectMsgIndices(el.children);
      const elseIfBranchData = (el.elseIfBranches ?? []).map((branch) => ({
        label: branch.label,
        indices: collectMsgIndices(branch.children),
        lineNumber: branch.lineNumber,
        children: branch.children,
      }));
      const elseIndices = collectMsgIndices(el.elseChildren);
      const allIndices = [
        ...ifIndices,
        ...elseIfBranchData.flatMap((b) => b.indices),
        ...elseIndices,
      ];
      // The notes drawn anywhere in the block: a block holding only notes
      // takes its frame from them (#2957).
      const blockNotes: SequenceNote[] = [];
      const collectNotes = (inner: readonly SequenceElement[]): void => {
        for (const c of inner) {
          if (isSequenceNote(c)) {
            if (noteBoxes.has(c)) blockNotes.push(c);
          } else if (isSequenceBlock(c)) {
            collectNotes(c.children);
            for (const branch of c.elseIfBranches ?? []) {
              collectNotes(branch.children);
            }
            collectNotes(c.elseChildren);
          }
        }
      };
      collectNotes([el]);
      const firstHeaderY = headerYOf(el.children);

      // Find render step range
      let minStep = Infinity;
      let maxStep = -Infinity;
      for (const mi of allIndices) {
        const first = msgToFirstStep.get(mi);
        const last = msgToLastStep.get(mi);
        if (first !== undefined) minStep = Math.min(minStep, first);
        if (last !== undefined) maxStep = Math.max(maxStep, last);
      }
      if (minStep === Infinity && firstHeaderY === undefined) continue;

      // Find participant X range
      const involved = new Set<string>();
      for (const mi of allIndices) {
        // In-bounds: allIndices is built from valid message indices via
        // collectMsgIndices (only pushes indices found in msgLineToIdx).
        const m = messages[mi]!;
        involved.add(m.from);
        involved.add(m.to);
      }
      let minPX = Infinity;
      let maxPX = -Infinity;
      for (const pid of involved) {
        const px = participantX.get(pid);
        if (px !== undefined) {
          minPX = Math.min(minPX, px);
          maxPX = Math.max(maxPX, px);
        }
      }
      // With no call to span, the frame spans its notes' lifelines and boxes.
      let noteLeft = Infinity;
      let noteRight = -Infinity;
      if (involved.size === 0) {
        for (const note of blockNotes) {
          const px = participantX.get(note.participantId);
          const box = noteBoxes.get(note);
          if (px === undefined || box === undefined) continue;
          minPX = Math.min(minPX, px);
          maxPX = Math.max(maxPX, px);
          noteLeft = Math.min(noteLeft, box.x);
          noteRight = Math.max(noteRight, box.x + box.width);
        }
        if (minPX === Infinity) continue;
      }

      // Self-arrow geometry: extend frame on the loop's side so loops sit
      // comfortably inside, and extend vertically if the block's last step
      // is a self-call (whose loop drops SELF_CALL_HEIGHT below stepY).
      let extraRight = 0;
      let maxStepIsSelfCall = false;
      for (const mi of allIndices) {
        // In-bounds: same guarantee as above (allIndices built from valid indices).
        const m = messages[mi]!;
        if (m.from === m.to) {
          const px = participantX.get(m.from);
          if (px !== undefined) {
            const loopMax = px + SELF_ARROW_PROJECTION;
            const need =
              loopMax - (maxPX + FRAME_PADDING_X) + SELF_ARROW_FRAME_PAD;
            if (need > 0) extraRight = Math.max(extraRight, need);
          }
          // A folded block's self-call draws no loop below its band.
          if (msgToLastStep.get(mi) === maxStep && !foldOfMsg.has(mi)) {
            maxStepIsSelfCall = true;
          }
        }
      }

      let frameX = Math.min(minPX - FRAME_PADDING_X, noteLeft - sNoteGap);
      // A note-led first branch puts the frame's top above its notes (#2957).
      const frameY =
        firstHeaderY ??
        stepY(minStep) -
          FRAME_PADDING_TOP -
          headerExtra(el.children) -
          leadingHeaderSpace(el.children) -
          labelRise(minStep);
      let frameRight = Math.max(
        maxPX + FRAME_PADDING_X + extraRight,
        noteRight + sNoteGap
      );
      let frameBottom =
        maxStep === -Infinity
          ? -Infinity
          : stepY(maxStep) +
            FRAME_PADDING_BOTTOM +
            (maxStepIsSelfCall ? sSelfCallHeight : 0);
      frameBottom = Math.max(frameBottom, blockNotesBottom(el));
      // A nested block sits inside its parent with a gap at the sides and
      // bottom, so two blocks over the same calls stay two boxes (#2826).
      if (parent) {
        frameX = Math.max(frameX, parent.x + BLOCK_NEST_INSET);
        frameRight = Math.min(frameRight, parent.right - BLOCK_NEST_INSET);
        frameBottom = Math.min(frameBottom, parent.bottom - BLOCK_NEST_INSET);
      }
      // A folded block is a band where its frame's head would be, over the
      // columns the frame would span (#2959). Nothing inside it is laid out.
      const fold = foldByKey.get(el.lineNumber);
      const foldAt = fold ? foldStepOf.get(fold) : undefined;
      if (fold && !fold.arm && foldAt !== undefined) {
        foldBands.push(makeFoldBand(fold, foldAt, frameX, frameRight));
        continue;
      }
      const frameW = frameRight - frameX;
      const frameH = frameBottom - frameY;

      const divider = (
        firstStep: number,
        text: string,
        lineNumber: number | undefined,
        children: readonly SequenceElement[]
      ): BlockDivider => {
        const dividerY =
          stepY(firstStep) -
          headerSpace(children) -
          leadingHeaderSpace(children) -
          labelRise(firstStep);
        return {
          x1: frameX,
          x2: frameX + frameW,
          y: dividerY,
          label: {
            x: frameX + BLOCK_LABEL_INSET,
            y: dividerY + DIVIDER_LABEL_BASELINE,
            text,
            lines: headerLabels.get(children),
          },
          ...(lineNumber !== undefined && { lineNumber }),
        };
      };
      /** A note-led branch's divider, at the header the walk gave it. */
      const noteLedDivider = (
        children: readonly SequenceElement[],
        text: string,
        lineNumber: number | undefined
      ): BlockDivider | undefined => {
        const dividerY = headerYOf(children);
        if (dividerY === undefined) return undefined;
        return {
          x1: frameX,
          x2: frameX + frameW,
          y: dividerY,
          label: {
            x: frameX + BLOCK_LABEL_INSET,
            y: dividerY + DIVIDER_LABEL_BASELINE,
            text,
            lines: headerLabels.get(children),
          },
          ...(lineNumber !== undefined && { lineNumber }),
        };
      };
      const dividers: BlockDivider[] = [];
      // Else-if dividers
      for (const branchData of elseIfBranchData) {
        const firstBranchStep = firstStepOf(branchData.indices);
        const led = noteLedDivider(
          branchData.children,
          `else if ${branchData.label}`,
          branchData.lineNumber
        );
        if (led) {
          dividers.push(led);
        } else if (firstBranchStep < Infinity) {
          dividers.push(
            divider(
              firstBranchStep,
              `else if ${branchData.label}`,
              branchData.lineNumber,
              branchData.children
            )
          );
        }
      }
      // Else divider
      const firstElseStep = firstStepOf(elseIndices);
      const elseLed = noteLedDivider(
        el.elseChildren,
        'else',
        el.elseLineNumber
      );
      if (elseLed) {
        dividers.push(elseLed);
      } else if (firstElseStep < Infinity) {
        dividers.push(
          divider(firstElseStep, 'else', el.elseLineNumber, el.elseChildren)
        );
      }

      const branchIndexSets = [
        ifIndices,
        ...elseIfBranchData.map((b) => b.indices),
        elseIndices,
      ];
      // A branch ends at the first divider below its last step, or at the
      // frame's bottom.
      const branchBottoms: (number | undefined)[] = [];
      for (const idx of branchIndexSets) {
        let last = -Infinity;
        for (const mi of idx) {
          const ls = msgToLastStep.get(mi);
          if (ls !== undefined) last = Math.max(last, ls);
        }
        if (last === -Infinity) {
          branchBottoms.push(undefined);
          continue;
        }
        const lastY = stepY(last);
        let bottom = frameY + frameH;
        for (const dv of dividers) {
          if (dv.y > lastY) bottom = Math.min(bottom, dv.y);
        }
        branchSpans.push({ indices: new Set(idx), bottom });
        branchBottoms.push(bottom);
      }

      // Each branch of an `if` is its own fold (#2960). A folded one becomes a
      // strip inside this frame in place of its divider; an open one's divider
      // label is the toggle that folds it, over the branch's own area.
      const arms = sequenceBlockArms(el);
      const pickedArm = pickedSequenceArm(el, pickedSet);
      const pickOf = (arm: SequenceBlockArm): BranchPick => ({
        key: arm.key,
        picked: arm.key === pickedArm?.key,
        others: arms.length - 1,
      });
      let ifArm: BlockFrame['ifArm'];
      for (const [i, arm] of arms.entries()) {
        const armFold = foldByKey.get(arm.key);
        // A branch a merged strip absorbed has no strip of its own (#2961).
        if (armFold?.arm && armFold.key !== arm.key) {
          const at = dividers.findIndex((d) => d.lineNumber === arm.key);
          if (at >= 0) dividers.splice(at, 1);
          continue;
        }
        const armAt = armFold?.arm ? foldStepOf.get(armFold) : undefined;
        if (armFold && armAt !== undefined) {
          foldBands.push(
            makeFoldBand(
              armFold,
              armAt,
              frameX + BRANCH_STRIP_INSET,
              frameRight - BRANCH_STRIP_INSET
            )
          );
          const at = dividers.findIndex((d) => d.lineNumber === arm.key);
          if (at >= 0) dividers.splice(at, 1);
          continue;
        }
        const counts = foldCountsByLine.get(arm.key);
        if (counts === undefined || arms.length < 2) continue;
        if (arm.kind === 'if') {
          ifArm = { key: arm.key, counts, pick: pickOf(arm) };
          continue;
        }
        const dv = dividers.find((d) => d.lineNumber === arm.key);
        const bottom = branchBottoms[i];
        if (dv && bottom !== undefined) {
          dv.fold = {
            key: arm.key,
            counts,
            y: dv.y,
            height: bottom - dv.y,
            pick: pickOf(arm),
          };
        }
      }

      const foldCounts = foldCountsByLine.get(el.lineNumber);
      blockFrames.push({
        lineNumber: el.lineNumber,
        x: frameX,
        y: frameY,
        width: frameW,
        height: frameH,
        label: {
          x: frameX + BLOCK_LABEL_INSET,
          y: frameY + FRAME_LABEL_HEIGHT - 4,
          text: `${el.type} ${el.label}`,
          lines: headerLabels.get(el.children),
        },
        dividers,
        ...(foldCounts !== undefined && { foldCounts }),
        ...(ifArm !== undefined && { ifArm }),
      });

      // Recurse into nested blocks
      const bounds = { x: frameX, right: frameRight, bottom: frameBottom };
      layoutBlockFrames(el.children, bounds);
      for (const branch of el.elseIfBranches ?? []) {
        layoutBlockFrames(branch.children, bounds);
      }
      layoutBlockFrames(el.elseChildren, bounds);
    }
  };
  if (elements && elements.length > 0) layoutBlockFrames(elements);

  // ── Section bands ────────────────────────────────────────
  const sectionLineX1 =
    Math.min(...Array.from(participantX.values())) - sBoxW / 2 - 10;
  const sectionLineX2 =
    Math.max(...Array.from(participantX.values())) + sBoxW / 2 + 10;
  const sectionLabelX = (sectionLineX1 + sectionLineX2) / 2;
  const sectionBands: SectionBand[] = [];
  for (const region of sectionRegions) {
    const sec = region.section;
    const secY = sectionYPositions.get(sec.lineNumber);
    if (secY === undefined) continue;
    const isCollapsed = isSectionCollapsed(sec, collapsedSections);
    const count = sectionMsgCounts.get(sec.lineNumber) ?? 0;
    const shown = region.msgIndices.filter(
      (mi) => !hiddenValuesOf.has(mi)
    ).length;
    // Centred in both states — the lifelines are cut around it (see
    // `lifelines`) rather than the label moving aside, and on a collapsed
    // band the marks have their own row below it.
    const labelText = isCollapsed
      ? `${sec.label} (${shown < count ? `${String(shown)} of ` : ''}${count} ${count === 1 ? 'message' : 'messages'})`
      : sec.label;
    // Taller when collapsed, to carry the mark row.
    const height = isCollapsed
      ? COLLAPSED_SECTION_BAND_HEIGHT
      : SECTION_BAND_HEIGHT;
    // A collapsed band's participant marks: the count says how much the fold
    // swallowed, these say who was in it.
    const marks: SectionMark[] = [];
    let reach: SectionBand['reach'] = null;
    if (isCollapsed) {
      // A message hidden by tag value leaves no mark on the band (#2962).
      const participation = summarizeSectionParticipation(
        messages,
        region.msgIndices.filter((mi) => !hiddenValuesOf.has(mi))
      );
      const involvedXs = participants
        .filter((p) => participation.has(p.id))
        .map((p) => participantX.get(p.id))
        .filter((x): x is number => x !== undefined);
      if (involvedXs.length > 1) {
        reach = { x1: Math.min(...involvedXs), x2: Math.max(...involvedXs) };
      }
      for (const participant of participants) {
        const markX = participantX.get(participant.id);
        if (markX === undefined) continue;
        const part = participation.get(participant.id);
        marks.push({
          participantId: participant.id,
          x: markX,
          ...(part !== undefined && { part }),
          radius: part ? sectionMarkRadius(part.sends + part.receives) : 2.5,
        });
      }
    }
    sectionBands.push({
      region,
      collapsed: isCollapsed,
      y: secY,
      x: sectionLineX1 - 10,
      width: sectionLineX2 - sectionLineX1 + 20,
      height,
      labelText,
      labelX: sectionLabelX,
      labelBaseline: isCollapsed
        ? secY + COLLAPSED_SECTION_LABEL_BASELINE
        : secY + 4,
      // The section label is set at a fixed 11px, bold.
      labelWidth: measureText(labelText, 11, { bold: true }),
      markY: secY + COLLAPSED_SECTION_MARK_OFFSET,
      marks,
      reach,
    });
  }

  /**
   * The rectangle each section label occupies. Lifelines run behind the band
   * and the band is a tint rather than a fill, so a dashed line crosses the
   * label text and turns a name into something you decode. These boxes are cut
   * out of the lifelines below — actually suppressing the dashes rather than
   * painting over them, which would show as an opaque patch wherever the
   * diagram is rendered on no background at all.
   */
  const sectionLabelBoxes = sectionBands.map((band) => ({
    x1: band.labelX - band.labelWidth / 2 - SECTION_LABEL_CLEARANCE_X,
    x2: band.labelX + band.labelWidth / 2 + SECTION_LABEL_CLEARANCE_X,
    y1: band.labelBaseline - SECTION_LABEL_CLEARANCE_ABOVE,
    y2: band.labelBaseline + SECTION_LABEL_CLEARANCE_BELOW,
  }));

  // Lifelines — collapsed groups start below the taller box.
  const lifelines = new Map<string, Array<[number, number]>>();
  for (const participant of participants) {
    const cx = participantX.get(participant.id)!;
    const collapsedBox = collapsedGroupBoxes.get(participant.id);
    const yTop = collapsedBox
      ? lifelineStartY0 + collapsedBox.padBottom
      : lifelineStartY0;
    const yBottom = lifelineStartY0 + lifelineLength;
    // One run of dashes per gap between the section labels it crosses.
    const cuts = sectionLabelBoxes
      .filter((b) => cx >= b.x1 && cx <= b.x2 && b.y2 > yTop && b.y1 < yBottom)
      .sort((a, b) => a.y1 - b.y1);
    const segments: Array<[number, number]> = [];
    let y = yTop;
    for (const cut of cuts) {
      if (cut.y1 > y) segments.push([y, cut.y1]);
      y = Math.max(y, cut.y2);
    }
    if (y < yBottom) segments.push([y, yBottom]);
    lifelines.set(participant.id, segments);
  }

  // ── Activation bars ──────────────────────────────────────
  // The step a bar with no return of its own is last busy at (#2824): its
  // own opening call, or a later call its participant sends while the call
  // stack still holds the bar open, or the last busy step of a callee it is
  // waiting on. The frame clamp below keeps the bar inside the block branch
  // of THAT step, so a participant that carries on after its branch runs on
  // to its later call — into another block's frame too, where it then stops
  // like any other bar. The #2666 case is unchanged: there the participant
  // sends nothing later, so its bar is last busy where it started. A bar
  // that started outside every block is never clamped, as before. The same
  // step decides whether the bar may cross a section heading (#2828).
  const busyUntil = activations.map((a) => a.startStep);
  const inBranch = (step: number): boolean => {
    const mi = renderSteps[step]?.messageIndex;
    return mi !== undefined && branchSpans.some((sp) => sp.indices.has(mi));
  };
  const barEnd = (a: (typeof activations)[number]): number =>
    a.endsAfterLast ? renderSteps.length : a.endStep;
  activations.forEach((act, i) => {
    if (!act.implicitEnd && !act.endsAfterLast) return;
    for (let s = act.startStep + 1; s < barEnd(act); s++) {
      const st = renderSteps[s]!;
      if (st.type === 'call' && !st.resume && st.from === act.participantId) {
        busyUntil[i] = s;
      }
    }
  });
  // A caller waits on the bars of the calls it made, so it is busy at least
  // as long as they are.
  let grew = true;
  while (grew) {
    grew = false;
    activations.forEach((caller, i) => {
      if (!caller.implicitEnd && !caller.endsAfterLast) return;
      activations.forEach((callee, j) => {
        if (
          callee.startStep > caller.startStep &&
          callee.startStep < barEnd(caller) &&
          renderSteps[callee.startStep]?.from === caller.participantId &&
          busyUntil[j]! > busyUntil[i]! &&
          busyUntil[j]! < barEnd(caller)
        ) {
          busyUntil[i] = busyUntil[j]!;
          grew = true;
        }
      });
    });
  }
  const activationBars: (ActivationBar | null)[] = activations.map((act, i) => {
    const px = participantX.get(act.participantId);
    if (px === undefined) return null;
    const x = px - sActivationWidth / 2 + act.depth * ACTIVATION_NEST_OFFSET;
    const y1 =
      stepY(act.startStep) - (act.resumed ? ACTIVATION_RESUME_LEAD : 0);
    // A bar closed by an explicit return ends ON that return, which is its own
    // arrow leaving it. A bar with no return ends at whatever happens NEXT —
    // and that next message is very often one between two other participants
    // crossing this column, so its line landed exactly on the bar's bottom
    // edge and read as though the bar terminated in an arrow. Stop short of it.
    // Extra vertical spacing does not fix this and never could: the edge is
    // pinned to the next message's Y, so moving that message moves the edge
    // with it. What extra space does fix is a crossing LABEL, so the room
    // `labelRoomBefore` inserted before the next step lies below every
    // implicitly-ended bar: the bar ends where it would have, the row moves.
    // A bar with nothing after it ends where the next step would sit, so it
    // is as tall as any other unreturned bar followed by a plain step.
    const rawY2 = act.endsAfterLast ? stepsEndY : stepY(act.endStep);
    const roomBefore = act.endsAfterLast ? 0 : labelRoomBefore[act.endStep]!;
    const implicitY2 = rawY2 - roomBefore - ACTIVATION_IMPLICIT_END_CLEARANCE;
    // A bar with no return of its own stays inside the block branch it
    // started in: the next event may sit in another branch or after the
    // frame, and the bar must not cross the frame's edge to reach it (#2666)
    // — counted from the branch it is last busy in, not the one it started
    // in, when its participant carries on after that (#2824).
    let branchY2 = Infinity;
    if ((act.implicitEnd || act.endsAfterLast) && inBranch(act.startStep)) {
      const startMsg = renderSteps[busyUntil[i]!]?.messageIndex;
      const endMsg = act.endsAfterLast
        ? undefined
        : renderSteps[act.endStep]?.messageIndex;
      if (startMsg !== undefined) {
        for (const span of branchSpans) {
          if (
            span.indices.has(startMsg) &&
            (endMsg === undefined || !span.indices.has(endMsg))
          ) {
            branchY2 = Math.min(
              branchY2,
              span.bottom - ACTIVATION_FRAME_END_CLEARANCE
            );
          }
        }
      }
    }
    // A bar with no return of its own stops above a section heading when it
    // is not busy past it: it ends where the next step would sit without the
    // heading, as tall as an unreturned bar followed by a plain step. A bar
    // whose participant still calls, or waits on a callee that still calls,
    // under the heading carries on across it (#2828).
    let sectionEnd = Infinity;
    if (act.implicitEnd || act.endsAfterLast) {
      for (
        let s = busyUntil[i]! + 1;
        s < barEnd(act) + (act.endsAfterLast ? 0 : 1);
        s++
      ) {
        if (sectionsBeforeStep.has(s)) {
          sectionEnd = s;
          break;
        }
      }
    }
    const sectionY2 =
      sectionEnd === Infinity
        ? Infinity
        : stepYBeforeSection[sectionEnd]! - ACTIVATION_IMPLICIT_END_CLEARANCE;
    const unclampedRaw =
      act.implicitEnd && implicitY2 > y1 + sActivationWidth
        ? implicitY2
        : rawY2;
    const unclamped =
      sectionY2 < unclampedRaw
        ? Math.max(sectionY2, y1 + sActivationWidth)
        : unclampedRaw;
    // The frame bound wins even over the minimum bar height: a bar that
    // starts on a branch's last message is short, not outside its frame.
    const y2 =
      branchY2 < unclamped
        ? Math.max(branchY2, y1 + ACTIVATION_FRAME_END_CLEARANCE)
        : unclamped;
    // A bar that opens or closes inside a folded block meets the band's
    // bottom edge (#2959): it runs into the band from above, or out of it.
    // A strip of hidden messages is a row of its own (#2962): a bar whose
    // call or reply it holds starts or ends at the strip's edge.
    const foldBottom = (step: number): number | undefined =>
      foldAtStep.has(step)
        ? stepY(step) -
          FRAME_PADDING_TOP +
          (foldAtStep.get(step)?.arm?.kind === 'if' ? FRAME_LABEL_HEIGHT : 0) +
          FOLD_BAND_HEIGHT
        : runAtStep.has(step)
          ? stepY(step) + HIDDEN_STRIP_HEIGHT / 2
          : undefined;
    const barTop =
      (act.startsInFold ? foldBottom(act.startStep) : undefined) ?? y1;
    const stripTop = (step: number): number | undefined =>
      runAtStep.has(step) ? stepY(step) - HIDDEN_STRIP_HEIGHT / 2 : undefined;
    const barBottom = act.endsInFold
      ? (stripTop(act.endStep) ?? foldBottom(act.endStep) ?? y2)
      : y2;
    if (barBottom <= barTop) return null;
    return {
      x,
      y: barTop,
      width: sActivationWidth,
      height: barBottom - barTop,
    };
  });

  // ── Message arrows ───────────────────────────────────────
  // The deepest bar a participant has open at a step, or -1 for none.
  const activeDepthAt = (pid: string, stepIdx: number): number => {
    let maxDepth = -1;
    for (const act of activations) {
      if (
        act.participantId === pid &&
        act.startStep <= stepIdx &&
        // A bar whose return was dropped stops short of its end step, so an
        // arrow there meets the bar beneath it, not empty space (#2682). A bar
        // with nothing after it runs past that step, so it still counts.
        (stepIdx < act.endStep ||
          (stepIdx === act.endStep &&
            (!act.implicitEnd || act.endsAfterLast))) &&
        act.depth > maxDepth
      ) {
        maxDepth = act.depth;
      }
    }
    return maxDepth;
  };
  // An arrow's end X, snapped to the edge of the bar it meets.
  const arrowEdgeX = (
    pid: string,
    stepIdx: number,
    side: 'left' | 'right'
  ): number => {
    const px = participantX.get(pid)!;
    const depth = activeDepthAt(pid, stepIdx);
    if (depth < 0) return px;
    const offset = depth * ACTIVATION_NEST_OFFSET;
    return side === 'right'
      ? px + sActivationWidth / 2 + offset
      : px - sActivationWidth / 2 + offset;
  };
  const messageArrows: (MessageArrow | null)[] = renderSteps.map((step, i) => {
    const fromX = participantX.get(step.from);
    const toX = participantX.get(step.to);
    if (fromX === undefined || toX === undefined) return null;
    const y = stepY(i);
    if (step.from === step.to) {
      // A self-call's return is drawn by its call's loop.
      if (step.type !== 'call') return null;
      // Always loops to the right; the canvas widens for it via the
      // right-edge projection.
      const x = arrowEdgeX(step.from, i, 'right');
      const loopX = x + sSelfCallWidth;
      return {
        kind: 'self',
        x,
        loopX,
        y,
        returnY: y + sSelfCallHeight,
        label: { x: loopX + 5, y: y + sSelfCallHeight / 2 + 4 },
      };
    }
    const goingRight = fromX < toX;
    const x1 = arrowEdgeX(step.from, i, goingRight ? 'right' : 'left');
    const x2 = arrowEdgeX(step.to, i, goingRight ? 'left' : 'right');
    return {
      kind: step.type,
      x1,
      x2,
      y,
      label: {
        x: (x1 + x2) / 2,
        y: y - (step.type === 'call' ? MSG_LABEL_OFFSET : RETURN_LABEL_OFFSET),
      },
    };
  });

  /**
   * Where a leader leaves the participant at height `y`: the outer edge of
   * the widest of its activation bars live there, else the lifeline itself.
   */
  const leaderDotX = (
    participantId: string,
    px: number,
    isRight: boolean,
    y: number
  ): number => {
    let edge = px;
    activationBars.forEach((bar, i) => {
      if (!bar || activations[i]!.participantId !== participantId) return;
      if (y < bar.y || y > bar.y + bar.height) return;
      edge = isRight
        ? Math.max(edge, bar.x + bar.width)
        : Math.min(edge, bar.x);
    });
    return edge;
  };
  // A leader leaves from the edge of a bar live at its height (#2978); the
  // boxes were placed before the bars existed, for the frames that read them.
  for (const [note, box] of noteBoxes) {
    const px = participantX.get(note.participantId);
    if (px === undefined) continue;
    box.leader.dotX = leaderDotX(
      note.participantId,
      px,
      box.position === 'right',
      box.leader.y
    );
  }

  return {
    ctx,
    participants,
    messages,
    elements,
    groups,
    effectiveCollapsedGroups,
    fitFolded: [],
    fitShowAll: false,
    activeTagGroup,
    renderSteps,
    stepLabels,
    stepLabelLines,
    activations,
    activationBars,
    messageArrows,
    labelRoomBefore,
    msgToFirstStep,
    msgToLastStep,
    stepYPositions,
    stepTopY: stepYBeforeSection,
    sectionYPositions,
    sectionRegions,
    sectionMsgCounts,
    noteLayouts,
    noteBoxes,
    participantX,
    participantStartY,
    lifelineStartY0,
    lifelineLength,
    lifelines,
    groupFrames,
    collapsedGroupBoxes,
    blockFrames,
    foldBands,
    hiddenStrips,
    showAllRow: showAllRow && !header.inline,
    replyCalls: writtenReplyCalls(allRenderSteps),
    sectionBands,
    maxGroupDepth,
    svgWidth,
    totalHeight,
    showTitle,
    titleOffset,
    noLegend,
    legendConfig,
    header,
    sTopMargin,
    sBoxW,
    sBoxH,
    sActorFigureH,
    sLabelFontSize,
    sLabelTextWidth,
    sGroupLabelSize,
    sActivationWidth,
    ACTIVATION_NEST_OFFSET,
    sArrowheadW,
    sArrowheadH,
    sSelfCallWidth,
    sSelfCallHeight,
    sNoteFold,
    sNoteFontSize,
    sNoteGap,
    sNoteLineH,
    sNotePadH,
    sNotePadV,
  };
}

/** A block frame cut by a step-through (#2970): top and sides, no bottom. */
function openFramePath(frame: BlockFrame): string {
  const { x, y, width: w, height: h } = frame;
  const r = Math.min(3, h);
  return (
    `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} ` +
    `L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h}`
  );
}

/** The longest fade an activation bar takes at a step-through's cut. */
const STEP_FADE_LENGTH = 24;

/**
 * A mask that fades what wears it out over its last pixels (#2970): an
 * activation bar still open at a step-through's cut. Returns the `url(#…)`.
 */
function fadeOutMask(
  defs: d3Selection.Selection<SVGDefsElement, unknown, null, undefined>,
  id: string,
  height: number
): string {
  // The mask's rect reaches half a box past the bar on every side but the
  // bottom, so the outline's outer half stays; the ramp spans that rect.
  const solid =
    ((height > 0 ? Math.max(0, 1 - STEP_FADE_LENGTH / height) : 0) + 0.5) / 1.5;
  const gradient = defs
    .append('linearGradient')
    .attr('id', `${id}-ramp`)
    .attr('x1', 0)
    .attr('y1', 0)
    .attr('x2', 0)
    .attr('y2', 1);
  gradient.append('stop').attr('offset', solid).attr('stop-color', 'white');
  gradient.append('stop').attr('offset', 1).attr('stop-color', 'black');
  defs
    .append('mask')
    .attr('id', id)
    .attr('maskContentUnits', 'objectBoundingBox')
    .append('rect')
    .attr('x', -0.5)
    .attr('y', -0.5)
    .attr('width', 2)
    .attr('height', 1.5)
    .attr('fill', `url(#${id}-ramp)`);
  return `url(#${id})`;
}

/**
 * Render a sequence diagram into the given container element.
 */
export function renderSequenceDiagram(
  container: HTMLDivElement,
  parsed: ParsedSequenceDgmo,
  palette: PaletteColors,
  isDark: boolean,
  _onNavigateToLine?: (line: number) => void,
  callerOptions?: SequenceRenderOptions
): void {
  const options = withView(parsed, callerOptions);
  // Clear previous content
  d3Selection.select(container).selectAll('*').remove();

  // 🔴 Layout pixels, not on-screen pixels. `getBoundingClientRect` carries
  // every CSS transform above the container, so a host that draws the
  // diagram at full size and scales it down — the app's finder fits a 900px
  // canvas into its slot at ~0.35 — laid the diagram out at the SCALED width
  // and drew it a third of the size (#1767). `clientWidth` is free of
  // transforms; the rect stays as the fallback where there is no layout box
  // (jsdom, a detached container), which reports 0 for both.
  const laidOut = layoutSequence(
    parsed,
    options?.exportWidth ??
      (container.clientWidth || container.getBoundingClientRect().width),
    options
  );
  if (!laidOut) return;
  // Step-through (#2970): draw only what the step shows.
  const stepCut = laidOut.stepCut;
  const layout = stepCut ? cutLayout(laidOut, stepCut) : laidOut;
  const {
    ctx,
    participants,
    messages,
    elements,
    activeTagGroup,
    renderSteps,
    stepLabels,
    stepLabelLines,
    activations,
    activationBars,
    messageArrows,
    noteBoxes,
    participantX,
    participantStartY,
    lifelines,
    groupFrames,
    collapsedGroupBoxes,
    blockFrames,
    foldBands,
    hiddenStrips,
    showAllRow,
    replyCalls,
    sectionBands,
    svgWidth,
    totalHeight,
    showTitle,
    titleOffset,
    noLegend,
    legendConfig,
    header,
    sTopMargin,
    sBoxW,
    sBoxH,
    sActorFigureH,
    sLabelFontSize,
    sLabelTextWidth,
    sGroupLabelSize,
    sArrowheadW,
    sArrowheadH,
    sSelfCallWidth,
    sSelfCallHeight,
    sNoteFold,
    sNoteFontSize,
  } = layout;
  const { title, options: parsedOptions } = parsed;
  const fillMode = fillModeFromOptions(parsedOptions);

  // The reader's hidden set (#2962), and who to tell when it changes: only a
  // render a caller can redraw, never an export.
  const hiddenSet = canonicalHidden(parsed.tagGroups, options?.hiddenTagValues);
  const onVisibilityToggle = options?.exportWidth
    ? undefined
    : options?.onVisibilityToggle;
  let tagMap: ResolvedTagMap | undefined;
  let drawnValue: (string | undefined)[] = [];
  const tagValueToColor = new Map<string, string>();
  // Only the active group's treatments draw (#2964): one rule for colour and
  // treatment — the open legend group decides how messages look.
  const tagValueToTreatments = new Map<string, readonly TagTreatment[]>();
  if (activeTagGroup) {
    tagMap = resolveSequenceTags(parsed, activeTagGroup);
    const tg = parsed.tagGroups.find(
      (g) => g.name.toLowerCase() === activeTagGroup.toLowerCase()
    );
    if (tg) {
      drawnValue = drawnTagValues(
        messages,
        replyCalls,
        tagAttrKey(tg.name),
        tg.defaultValue
      );
      for (const entry of tg.entries) {
        tagValueToColor.set(entry.value.toLowerCase(), entry.color);
        if (entry.treatments)
          tagValueToTreatments.set(entry.value.toLowerCase(), entry.treatments);
      }
    }
  }
  const getTagColor = (value: string | undefined): string | undefined =>
    value ? tagValueToColor.get(value.toLowerCase()) : undefined;
  const getTreatments = (value: string | undefined): Treatments => {
    const t = value ? tagValueToTreatments.get(value.toLowerCase()) : undefined;
    return {
      bold: !!t?.includes('bold'),
      faded: !!t?.includes('faded'),
      struck: !!t?.includes('struck'),
    };
  };
  const tagKey = activeTagGroup ? tagAttrKey(activeTagGroup) : undefined;

  const svg = d3Selection
    .select(container)
    .append('svg')
    .attr('width', svgWidth)
    .attr('height', totalHeight)
    .attr('viewBox', `0 0 ${svgWidth} ${totalHeight}`)
    .attr('preserveAspectRatio', 'xMidYMin meet')
    .attr('class', 'sequence-diagram')
    .style('font-family', FONT_FAMILY);

  // Fluid only when the content cannot shrink any further, matching raci and
  // mindmap. It was an unconditional `'100%'`, so every EXPORTED sequence
  // diagram carried a percentage root — the one chart type whose .svg had no
  // intrinsic size when opened on its own or rasterised.
  if (ctx.isBelowFloor) {
    svg.attr('width', '100%');
  }
  // What fit to width folded (#2969), for the host: its count is the chip's
  // "N folded to fit", and a group the reader opens is one of these lines.
  if (layout.fitFolded.length > 0) {
    svg.attr('data-fit-folded', layout.fitFolded.join(','));
  }
  // Step-through (#2970), for the host: the step shown and how many there are.
  if (stepCut) {
    svg.attr('data-step', String(stepCut.index));
    svg.attr('data-step-count', String(stepCut.count));
  }

  // `highlight` story view (#2041): what is not lit is painted with the grey
  // ground. Absent or resolving to nothing, `ground` is null and nothing changes.
  const highlight = resolveSequenceHighlight(parsed);
  const ground = highlight.paths.active ? storyGround(palette, isDark) : null;
  const litLines = highlight.litLines;
  const isLitParticipant = (id: string, memberIds?: readonly string[]) =>
    !ground ||
    highlight.paths.litNodes.has(id) ||
    (memberIds?.some((m) => highlight.paths.litNodes.has(m)) ?? false);

  // Define arrowhead markers
  const defs = svg.append('defs');

  // Filled arrowhead for call arrows
  defs
    .append('marker')
    .attr('id', 'seq-arrowhead')
    .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
    .attr('refX', sArrowheadW)
    .attr('refY', sArrowheadH / 2)
    .attr('markerWidth', sArrowheadW)
    .attr('markerHeight', sArrowheadH)
    .attr('orient', 'auto')
    .append('polygon')
    .attr('points', `0,0 ${sArrowheadW},${sArrowheadH / 2} 0,${sArrowheadH}`)
    .attr('fill', palette.text);

  // Open arrowhead for return arrows
  defs
    .append('marker')
    .attr('id', 'seq-arrowhead-open')
    .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
    .attr('refX', sArrowheadW)
    .attr('refY', sArrowheadH / 2)
    .attr('markerWidth', sArrowheadW)
    .attr('markerHeight', sArrowheadH)
    .attr('orient', 'auto')
    .append('polyline')
    .attr('points', `0,0 ${sArrowheadW},${sArrowheadH / 2} 0,${sArrowheadH}`)
    .attr('fill', 'none')
    .attr('stroke', palette.textMuted)
    .attr('stroke-width', 1.2);

  // Open arrowhead for async (fire-and-forget) arrows — same as return but text color
  defs
    .append('marker')
    .attr('id', 'seq-arrowhead-async')
    .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
    .attr('refX', sArrowheadW)
    .attr('refY', sArrowheadH / 2)
    .attr('markerWidth', sArrowheadW)
    .attr('markerHeight', sArrowheadH)
    .attr('orient', 'auto')
    .append('polyline')
    .attr('points', `0,0 ${sArrowheadW},${sArrowheadH / 2} 0,${sArrowheadH}`)
    .attr('fill', 'none')
    .attr('stroke', palette.text)
    .attr('stroke-width', 1.2);

  // Receded arrowheads wear the ground, like the arrows they end.
  if (ground) {
    defs
      .append('marker')
      .attr('id', 'seq-arrowhead-ground')
      .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
      .attr('refX', sArrowheadW)
      .attr('refY', sArrowheadH / 2)
      .attr('markerWidth', sArrowheadW)
      .attr('markerHeight', sArrowheadH)
      .attr('orient', 'auto')
      .append('polygon')
      .attr('points', `0,0 ${sArrowheadW},${sArrowheadH / 2} 0,${sArrowheadH}`)
      .attr('fill', ground.groundStroke);
    defs
      .append('marker')
      .attr('id', 'seq-arrowhead-open-ground')
      .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
      .attr('refX', sArrowheadW)
      .attr('refY', sArrowheadH / 2)
      .attr('markerWidth', sArrowheadW)
      .attr('markerHeight', sArrowheadH)
      .attr('orient', 'auto')
      .append('polyline')
      .attr('points', `0,0 ${sArrowheadW},${sArrowheadH / 2} 0,${sArrowheadH}`)
      .attr('fill', 'none')
      .attr('stroke', ground.groundStroke)
      .attr('stroke-width', 1.2);
  }
  // Per-color arrowhead markers for tag-driven coloring
  const arrowPoints = `0,0 ${sArrowheadW},${sArrowheadH / 2} 0,${sArrowheadH}`;
  for (const [, color] of tagValueToColor) {
    const hex = color.replace('#', '');
    // Filled arrowhead (call arrows)
    defs
      .append('marker')
      .attr('id', `seq-arrowhead-c${hex}`)
      .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
      .attr('refX', sArrowheadW)
      .attr('refY', sArrowheadH / 2)
      .attr('markerWidth', sArrowheadW)
      .attr('markerHeight', sArrowheadH)
      .attr('orient', 'auto')
      .append('polygon')
      .attr('points', arrowPoints)
      .attr('fill', color);
    // Open arrowhead (async arrows)
    defs
      .append('marker')
      .attr('id', `seq-arrowhead-async-c${hex}`)
      .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
      .attr('refX', sArrowheadW)
      .attr('refY', sArrowheadH / 2)
      .attr('markerWidth', sArrowheadW)
      .attr('markerHeight', sArrowheadH)
      .attr('orient', 'auto')
      .append('polyline')
      .attr('points', arrowPoints)
      .attr('fill', 'none')
      .attr('stroke', color)
      .attr('stroke-width', 1.2);
    // Open arrowhead (return arrows)
    defs
      .append('marker')
      .attr('id', `seq-arrowhead-open-c${hex}`)
      .attr('viewBox', `0 0 ${sArrowheadW} ${sArrowheadH}`)
      .attr('refX', sArrowheadW)
      .attr('refY', sArrowheadH / 2)
      .attr('markerWidth', sArrowheadW)
      .attr('markerHeight', sArrowheadH)
      .attr('orient', 'auto')
      .append('polyline')
      .attr('points', arrowPoints)
      .attr('fill', 'none')
      .attr('stroke', color)
      .attr('stroke-width', 1.2);
  }

  // Helper: resolve marker ref for tag-colored arrows
  const coloredMarker = (
    type: 'call' | 'async' | 'return',
    tagColor?: string,
    receded = false
  ): string => {
    if (receded && ground) {
      return type === 'call'
        ? 'url(#seq-arrowhead-ground)'
        : 'url(#seq-arrowhead-open-ground)';
    }
    if (tagColor) {
      const hex = tagColor.replace('#', '');
      switch (type) {
        case 'call':
          return `url(#seq-arrowhead-c${hex})`;
        case 'async':
          return `url(#seq-arrowhead-async-c${hex})`;
        case 'return':
          return `url(#seq-arrowhead-open-c${hex})`;
      }
    }
    switch (type) {
      case 'call':
        return 'url(#seq-arrowhead)';
      case 'async':
        return 'url(#seq-arrowhead-async)';
      case 'return':
        return 'url(#seq-arrowhead-open)';
    }
  };

  // Render title
  if (showTitle) {
    const titleEl = svg
      .append('text')
      .attr('class', 'chart-title')
      .attr('x', header.inline ? header.titleX : svgWidth / 2)
      .attr('y', ctx.structural(TITLE_Y))
      .attr('text-anchor', header.inline ? header.titleAnchor : 'middle')
      .attr('fill', palette.text)
      .attr('font-size', ctx.text(TITLE_FONT_SIZE))
      .attr('font-weight', TITLE_FONT_WEIGHT)
      .text(title);

    if (parsed.titleLineNumber) {
      titleEl.attr('data-line-number', parsed.titleLineNumber);
    }
  }

  const hasTagGroups = parsed.tagGroups.length > 0 && !noLegend;

  /**
   * The accessible name of a group's collapse toggle. The box itself shows
   * only the group's own name, so a screen reader hearing just that learns
   * nothing about what is inside — and a collapsed group has swallowed its
   * members entirely. Spelling them into the name is what the collapsed
   * section band does with its participants (see its aria-label below), and
   * the two collapses are the same gesture, so they name themselves alike.
   *
   * Member labels come from `parsed.participants`: the collapse projection
   * removes members from the rendered participant list, so post-collapse
   * they exist nowhere else.
   */
  const participantLabels = new Map<string, string>(
    parsed.participants.map((p) => [String(p.id), p.label])
  );
  const groupToggleName = (
    groupName: string,
    memberIds: readonly string[]
  ): string => {
    const labels = memberIds.map((id) => participantLabels.get(id) ?? id);
    return labels.length > 0 ? `${groupName}, ${labels.join(', ')}` : groupName;
  };

  /**
   * The colour a participant's own shape wears — its tag colour, falling back
   * to the group's metadata when a collapsed group stands in for its members.
   * A collapsed section's marks read this too, so a mark can never disagree
   * with the column it sits on about what colour that participant is.
   */
  const participantTagColor = (id: string): string | undefined => {
    const direct = getTagColor(tagMap?.participants.get(id));
    if (direct) return direct;
    if (!collapsedGroupBoxes.has(id) || !tagKey) return undefined;
    const meta = collapsedGroupBoxes.get(id);
    return meta?.metadata ? getTagColor(meta.metadata[tagKey]) : undefined;
  };

  // Render group boxes (behind participant shapes), outermost first — see
  // `groupFrames`. A collapsed group is drawn with its participant below.
  for (const frame of groupFrames) {
    const { group } = frame;

    // Group box background — use tag color if group has metadata for the active tag group.
    // Intentionally 15-20% (not the canonical 25% shapeFill): group boxes are
    // CONTAINERS that wrap multiple participants, so they should recede behind
    // the tinted participant shapes inside them. Promoting to 25% would make
    // the wrapper compete with its contents.
    const groupTagValue = tagKey && group.metadata?.[tagKey];
    const groupTagColor = getTagColor(groupTagValue);
    const fillColor = groupTagColor
      ? mix(groupTagColor, themeBaseBg(palette, isDark), isDark ? 15 : 20)
      : isDark
        ? palette.surface
        : palette.bg;
    const strokeColor = groupTagColor ?? palette.textMuted;
    const frameFill = ground ? ground.groundFill : fillColor;
    const frameStroke = ground ? ground.groundStroke : strokeColor;

    // The source group, not this projected one: a collapsed inner group counts
    // as one member here but still holds several.
    const source = parsed.groups.find((g) => g.lineNumber === group.lineNumber);
    const collapsible = source !== undefined && isCollapsibleGroup(source);
    const groupG = svg.append('g').attr('class', 'group-box-wrapper');
    if (collapsible) groupG.attr('data-group-toggle', '');
    groupG.attr('data-group-line', String(group.lineNumber));
    if (collapsible) {
      // The `[Name]` line puts the toggle in reach of the preview selection,
      // which walks data-line-number and operates the line's role="button" on
      // Enter — so it takes no Tab stop of its own (#1090, #1435). Only this
      // <g> carries it: a child with one would resolve to line navigation
      // before the click walk-up reaches data-group-toggle.
      groupG
        .attr('data-line-number', String(group.lineNumber))
        .attr('role', 'button')
        .attr('aria-expanded', 'true')
        .attr('aria-label', groupToggleName(group.name, group.participantIds))
        .attr('cursor', 'pointer');
    }

    // Visual group frame. It is the toggle's hit area (#1741): the whole frame
    // around the members — header strip, side and bottom padding — answers the
    // click. The member boxes are drawn after it, so they keep their own
    // clicks. A group that does not fold keeps the frame inert.
    const frameRect = groupG
      .append('rect')
      .attr('x', frame.x)
      .attr('y', frame.y)
      .attr('width', frame.width)
      .attr('height', frame.height)
      .attr('rx', 6)
      .attr('fill', frameFill)
      .attr('stroke', frameStroke)
      .attr('stroke-width', 1)
      .attr('stroke-opacity', 0.5)
      .attr('class', 'group-box');
    if (!collapsible) frameRect.attr('pointer-events', 'none');
    if (tagKey && groupTagValue) {
      frameRect.attr(`data-tag-${tagKey}`, groupTagValue.toLowerCase());
    }

    // Transparent hit area over the header strip (above the participant boxes,
    // so it is never occluded). Gives the toggle a generous, discoverable
    // click target — mirrors the section-label-hit pattern.
    const labelHit = groupG
      .append('rect')
      .attr('x', frame.x)
      .attr('y', frame.y)
      .attr('width', frame.width)
      .attr('height', frame.headerHeight)
      .attr('fill', 'transparent')
      .attr('class', 'group-label-hit');
    if (tagKey && groupTagValue) {
      labelHit.attr(`data-tag-${tagKey}`, groupTagValue.toLowerCase());
    }

    // Group label — centered across the header strip.
    groupG
      .append('text')
      .attr('x', frame.labelX)
      .attr('y', frame.labelY)
      .attr('text-anchor', 'middle')
      .attr('fill', ground ? ground.groundText : strokeColor)
      .attr('font-size', sGroupLabelSize)
      .attr('font-weight', GROUP_LABEL_WEIGHT)
      .attr('opacity', 0.7)
      .attr('pointer-events', 'none')
      .attr('class', 'group-label')
      .text(group.name);

    // An expanded group that folds: its hover preview of the bar (#1741).
    if (collapsible) {
      renderCollapseBar(groupG, {
        expanded: true,
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
        rx: 6,
        fill: frameStroke,
        clipId: `clip-group-frame-${group.lineNumber}`,
        prefix: 'sequence',
        scale: ctx,
      });
    }
  }

  // Render each participant
  participants.forEach((participant) => {
    const cx = participantX.get(participant.id)!;
    const cy = participantStartY;

    const pTagValue = tagMap?.participants.get(participant.id);
    const pTagAttr =
      tagKey && pTagValue
        ? { key: tagKey, value: pTagValue.toLowerCase() }
        : undefined;
    const isCollapsedGroup = collapsedGroupBoxes.has(participant.id);
    // Falls back to the group's own metadata for a collapsed group.
    const effectiveTagColor = participantTagColor(participant.id);

    renderParticipant(
      svg,
      participant,
      cx,
      cy,
      palette,
      isDark,
      effectiveTagColor,
      pTagAttr,
      fillMode,
      sBoxW,
      sBoxH,
      sLabelTextWidth,
      sLabelFontSize,
      isCollapsedGroup,
      ground && !isLitParticipant(participant.id) ? ground : undefined,
      sActorFigureH
    );

    // Collapsed group: overlay a group-shaped box carrying the collapse bar.
    if (isCollapsedGroup) {
      const meta = collapsedGroupBoxes.get(participant.id)!;
      const pGround =
        ground && !isLitParticipant(participant.id, meta.participantIds)
          ? ground
          : undefined;
      // The collapse bar is a mark the whole system shares — COLLAPSE_BAR_HEIGHT
      // in utils/visual-conventions.ts, drawn by renderCollapseBar in
      // utils/card.ts for every chart type that folds. In every one the bar
      // takes the CARD'S OWN OUTLINE COLOUR, so it lands as an accent on a box
      // that already wears that hue.
      //
      // A tagged group's outline is the tag colour, so the bar takes it
      // unchanged and the match holds. An untagged group's outline falls back
      // to `palette.border`, which is far too faint to read as a mark — and
      // the bar used to jump the other way to full-strength `palette.textMuted`,
      // making this the one place in the system where the bar and the box it
      // sits on disagree, and the heaviest ink on an otherwise 25%-tinted
      // canvas. It now meets in the middle: textMuted mixed into the theme's
      // own ground, which is a real colour in both themes rather than an
      // opacity that would let the lifeline show through (#447).
      const drillColor = pGround
        ? pGround.groundStroke
        : (effectiveTagColor ??
          mix(palette.textMuted, themeBaseBg(palette, isDark), 55));
      const boxW = sBoxW;
      // Sized against the rest of the row — see `collapsedGroupBoxes`.
      const { padTop, height: fullH, nameY } = meta;
      const clipId = `clip-drill-group-${participant.id.replace(/[^a-zA-Z0-9-]/g, '-')}`;

      // Add toggle attributes to the participant <g> so any click on it
      // (overlay rect, label, drill-bar) walks up and triggers the toggle
      const participantG = svg.select<SVGGElement>(
        `.participant[data-participant-id="${participant.id}"]`
      );
      participantG
        .attr('data-group-toggle', '')
        .attr('data-group-line', String(meta.lineNumber))
        // In the selection's reach by its `[Name]` line, like the expanded
        // wrapper above, so no Tab stop (#1435).
        .attr('data-line-number', String(meta.lineNumber))
        .attr('role', 'button')
        .attr('aria-expanded', 'false')
        .attr('aria-label', groupToggleName(meta.name, meta.participantIds))
        .attr('cursor', 'pointer');

      // Overlay rect replacing the standard participant box
      // Same fill and stroke as an expanded participant (#2845).
      const pFill = fill(palette, isDark, effectiveTagColor, fillMode);
      const pStroke = stroke(palette, effectiveTagColor);
      const boxFill = pGround ? pGround.groundFill : pFill;
      const boxStroke = pGround ? pGround.groundStroke : pStroke;

      // Local coords — y=0 is the participant's own box top.
      participantG
        .append('rect')
        .attr('class', 'collapsed-group-box')
        .attr('x', -boxW / 2)
        .attr('y', -padTop)
        .attr('width', boxW)
        .attr('height', fullH)
        .attr('rx', 6)
        .attr('fill', boxFill)
        .attr('stroke', boxStroke)
        .attr('stroke-width', NODE_STROKE_WIDTH);

      // With a tag group active, the members ride inside the box as dots in
      // their tag colours, so a legend hover can show a hidden match (#2906).
      const memberDots = tagKey
        ? collapsedMemberDots(meta.participantIds, (id) =>
            tagMap?.participants.get(id)
          )
        : [];
      // Label and dot row are one block centred on `nameY`, so the dots never
      // read as part of the text (#3238). The gap is a full label size from
      // the label's em box: the glyphs stop well short of that box, so this
      // leaves about half the label's size below the baseline. Half the size
      // from the em box looked unchanged from the old 5.5px.
      const dotR = ctx.aesthetic(COLLAPSED_DOT_RADIUS);
      const countSize = ctx.aesthetic(9);
      const dotRowH = Math.max(
        dotR * 2,
        memberDots.some((d) => d.count !== undefined) ? countSize : 0
      );
      const labelDotGap = sLabelFontSize;
      const blockH =
        memberDots.length > 0
          ? sLabelFontSize + labelDotGap + dotRowH
          : sLabelFontSize;
      const labelY = nameY - blockH / 2 + sLabelFontSize / 2;
      const dotY = nameY + blockH / 2 - dotRowH / 2;

      participantG
        .append('text')
        .attr('x', 0)
        .attr('y', labelY)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        // The participant label's own type and colour: a collapsed group is a
        // box standing on the participant row, and every sibling there is set
        // this way. It borrowed the expanded header's 11px bold until #447 —
        // see the note on GROUP_LABEL_SIZE for why that was reversed. The
        // swallowed members are no longer drawn at all; the toggle's
        // accessible name is where they live.
        .attr('fill', pGround ? pGround.groundText : palette.text)
        .attr('font-size', sLabelFontSize)
        .attr('font-weight', 'normal')
        // NOT `.group-label` — the app's cursor highlight selects that class
        // for the header strip, and a second matching element inside the
        // participant <g> would change what lights up.
        .attr('class', 'collapsed-group-label')
        .text(truncateText(participant.label, sLabelFontSize, sLabelTextWidth));

      if (memberDots.length > 0 && tagKey) {
        const r = dotR;
        // Each slot is a dot, plus its count when the row folds to one dot per
        // tag. Measured, so the row centres under the name.
        const slots = memberDots.map((d) => {
          const countW =
            d.count === undefined
              ? 0
              : ctx.aesthetic(2) + measureText(String(d.count), countSize);
          return { ...d, w: r * 2 + countW };
        });
        const gap = ctx.aesthetic(memberDots[0]!.count === undefined ? 4 : 7);
        const rowW =
          slots.reduce((sum, d) => sum + d.w, 0) + gap * (slots.length - 1);
        const untaggedFill = mix(
          palette.textMuted,
          themeBaseBg(palette, isDark),
          50
        );
        const dotsG = participantG
          .append('g')
          .attr('class', 'collapsed-member-dots');
        let x = -rowW / 2;
        for (const d of slots) {
          const color = getTagColor(d.value) ?? untaggedFill;
          const dot = dotsG
            .append('circle')
            .attr('class', 'collapsed-member-dot')
            .attr('cx', x + r)
            .attr('cy', dotY)
            .attr('r', r)
            .attr('fill', pGround ? pGround.groundStroke : color)
            .attr('data-color', color);
          if (d.value) {
            dot.attr(`data-tag-${tagKey}`, d.value.toLowerCase());
          }
          if (d.id) dot.attr('data-member-id', d.id);
          // A JSON array: participant ids may hold spaces or commas.
          if (d.ids) dot.attr('data-member-ids', JSON.stringify(d.ids));
          if (d.count !== undefined) {
            dotsG
              .append('text')
              .attr('class', 'collapsed-member-count')
              .attr('x', x + r * 2 + ctx.aesthetic(2))
              .attr('y', dotY)
              .attr('dominant-baseline', 'central')
              .attr('font-size', countSize)
              .attr('fill', pGround ? pGround.groundText : palette.textMuted)
              .text(String(d.count));
          }
          x += d.w + gap;
        }
      }

      renderCollapseBar(participantG, {
        x: -boxW / 2,
        y: -padTop,
        width: boxW,
        height: fullH,
        rx: 6,
        fill: drillColor,
        clipId,
        prefix: 'sequence',
        scale: ctx,
      });
    }

    const llLit = isLitParticipant(
      participant.id,
      collapsedGroupBoxes.get(participant.id)?.participantIds
    );
    const llColor =
      ground && !llLit
        ? ground.groundStroke
        : (effectiveTagColor ?? palette.textMuted);
    // One line per run of dashes: a lifeline crossing a section label is cut
    // around it, so the label reads. Every segment carries the same class and
    // attributes, so anything selecting `.lifeline` still finds this
    // participant's, and the topmost segment still reports the true start.
    for (const [segTop, segBottom] of lifelines.get(participant.id) ?? []) {
      const lifelineEl = svg
        .append('line')
        .attr('x1', cx)
        .attr('y1', segTop)
        .attr('x2', cx)
        .attr('y2', segBottom)
        .attr('stroke', llColor)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', EDGE_DASH)
        .attr('class', 'lifeline')
        .attr('data-participant-id', participant.id);
      if (tagKey && pTagValue) {
        lifelineEl.attr(
          `data-tag-${tagAttrKey(tagKey)}`,
          pTagValue.toLowerCase()
        );
      }
    }
  });

  // Render block frames (behind everything else); their dividers and labels
  // are drawn after the activations, so they sit on top.
  for (const frame of blockFrames) {
    // Cut by a step-through (#2970): the top and sides down to the cut; the
    // bottom edge comes with the block's last step.
    const frameEl: d3Selection.Selection<SVGElement, unknown, null, undefined> =
      frame.openBottom
        ? svg.append<SVGElement>('path').attr('d', openFramePath(frame))
        : svg
            .append<SVGElement>('rect')
            .attr('x', frame.x)
            .attr('y', frame.y)
            .attr('width', frame.width)
            .attr('height', frame.height);
    frameEl
      .attr('fill', 'none')
      .attr('stroke', ground ? ground.groundStroke : palette.textMuted)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', HAIRLINE_DASH);
    if (!frame.openBottom) frameEl.attr('rx', 3).attr('ry', 3);
    frameEl
      .attr('class', 'block-frame')
      .attr('data-block-line', String(frame.lineNumber));
  }

  // Folded blocks (#2959): a band where the frame's head would be, one mark
  // per lifeline it spans — the folded section's grammar — and the
  // cross-chart collapse bar along its bottom, since a block is a card.
  // Raised over the activations after they are drawn (#3233): a bar meets the
  // band's edge and its marks stay visible. The label is drawn with the block
  // labels, after the activations.
  // The fold bar (#3235): textMuted at full strength was the heaviest ink on
  // the canvas, so it is mixed into the ground — a real colour in both
  // themes, never an opacity. Lighter than a folded group's 55 (#447).
  const foldBarColor = ground
    ? ground.groundStroke
    : mix(palette.textMuted, themeBaseBg(palette, isDark), 35);
  for (const band of foldBands) {
    const lineColor = ground ? ground.groundStroke : palette.textMuted;
    // Spotlit: the band stays lit when the spotlit participant sent or
    // received inside it; with only a tick it recedes with the rest.
    const receded =
      !!ground &&
      !band.marks.some((m) => m.part && isLitParticipant(m.participantId));
    const bandFill = legendChromeColors(palette, isDark).groupBg;
    const bandG = svg
      .append('g')
      .attr('class', 'block-fold')
      .attr('data-block-line', String(band.lineNumber))
      .attr('data-block-fold', '');
    if (receded || band.faded)
      bandG.attr(
        'opacity',
        (receded ? 0.45 : 1) * (band.faded ? FADED_STRIP_OPACITY : 1)
      );
    bandG
      .append('rect')
      .attr('x', band.x)
      .attr('y', band.y)
      .attr('width', band.width)
      .attr('height', band.height)
      .attr('fill', bandFill)
      .attr('stroke', lineColor)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', HAIRLINE_DASH)
      .attr('rx', 3)
      .attr('ry', 3)
      .attr('class', 'block-fold-band');
    if (band.reach) {
      bandG
        .append('line')
        .attr('x1', band.reach.x1)
        .attr('x2', band.reach.x2)
        .attr('y1', band.markY)
        .attr('y2', band.markY)
        .attr('stroke', lineColor)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', HAIRLINE_DASH)
        .attr('opacity', 0.5)
        .attr('pointer-events', 'none')
        .attr('class', 'block-fold-reach');
    }
    for (const { participantId, x: markX, part, radius } of band.marks) {
      const mark = bandG
        .append('circle')
        .attr('cx', markX)
        .attr('cy', band.markY)
        .attr('r', radius)
        .attr('pointer-events', 'none')
        .attr('data-participant-id', participantId);
      if (!part) {
        mark
          .attr('fill', 'none')
          .attr('stroke', lineColor)
          .attr('stroke-width', 1)
          .attr('opacity', 0.5)
          .attr('class', 'block-fold-mark block-fold-mark-absent');
        continue;
      }
      const markColor = ground
        ? ground.groundStroke
        : (participantTagColor(participantId) ?? palette.text);
      if (part.sends === 0) {
        mark
          .attr('fill', bandFill)
          .attr('stroke', markColor)
          .attr('stroke-width', 1.6)
          .attr('class', 'block-fold-mark block-fold-mark-receives');
      } else {
        mark
          .attr('fill', markColor)
          .attr('class', 'block-fold-mark block-fold-mark-sends');
      }
    }
    renderCollapseBar(bandG, {
      expanded: false,
      x: band.x,
      y: band.y,
      width: band.width,
      height: band.height,
      rx: 3,
      fill: foldBarColor,
      clipId: `clip-block-fold-${band.key}`,
      prefix: 'sequence',
      scale: ctx,
    });
    const involved = new Set(
      band.marks.filter((m) => m.part).map((m) => m.participantId)
    );
    const names = participants
      .filter((p) => involved.has(p.id))
      .map((p) => p.label);
    bandG.attr(
      'aria-label',
      names.length > 0
        ? `${band.label.text}, ${names.join(', ')}`
        : band.label.text
    );
  }

  // Strips of messages hidden by tag value (#2962): one thin rounded row per
  // run, in the overlay colour, from the first lifeline the run touches to
  // the last, with the folded section's marks and its range above it. Never
  // a strike-through — strike belongs to the `struck` treatment.
  for (const strip of hiddenStrips) {
    const inkColor = palette.textMuted;
    const stripG = svg
      .append('g')
      .attr('class', 'hidden-strip')
      .attr('data-hidden-strip', String(strip.lineNumber))
      .attr('data-hidden-values', strip.values.join('|'));
    // What it holds, for the hover chip (legend-hide.ts) — never an SVG
    // <title>, which is a native tooltip.
    const hover = `${strip.holds.join(' · ')} — ${strip.valueNames.join(', ')}`;
    stripG
      .attr('data-hidden-holds', hover)
      .attr('aria-label', `${strip.label}: ${hover}`);
    stripG
      .append('rect')
      .attr('x', strip.x1)
      .attr('y', strip.y - strip.height / 2)
      .attr('width', strip.x2 - strip.x1)
      .attr('height', strip.height)
      .attr('rx', strip.height / 2)
      .attr('ry', strip.height / 2)
      .attr('fill', palette.overlay)
      .attr('class', 'hidden-strip-row');
    for (const { participantId, x: markX, part, radius } of strip.marks) {
      const mark = stripG
        .append('circle')
        .attr('cx', markX)
        .attr('cy', strip.y)
        .attr('r', radius)
        .attr('pointer-events', 'none')
        .attr('data-participant-id', participantId);
      if (part?.sends === 0) {
        mark
          .attr('fill', palette.overlay)
          .attr('stroke', inkColor)
          .attr('stroke-width', 1.4)
          .attr('class', 'hidden-strip-mark hidden-strip-mark-receives');
      } else {
        mark
          .attr('fill', inkColor)
          .attr('class', 'hidden-strip-mark hidden-strip-mark-sends');
      }
    }
    stripG
      .append('text')
      .attr('x', (strip.x1 + strip.x2) / 2)
      .attr('y', strip.y - strip.height / 2 - 3)
      .attr('text-anchor', 'middle')
      .attr('font-size', ctx.text(10))
      .attr('fill', inkColor)
      .attr('class', 'hidden-strip-label')
      .text(strip.label);
  }

  // Render activation rectangles (behind arrows)
  activations.forEach((act, ai) => {
    const bar = activationBars[ai];
    if (!bar) return;
    const { x, y: y1, height } = bar;

    // Collect message line numbers covered by this activation
    const coveredLines: number[] = [];
    for (let si = act.startStep; si <= act.endStep; si++) {
      const step = renderSteps[si];
      if (!step) continue;
      const msg = messages[step.messageIndex];
      if (msg) coveredLines.push(msg.lineNumber);
    }

    // Activation colour: a tag written on the triggering message wins, else
    // the bar wears its participant's colour (matching its box and lifeline),
    // else the palette's primary.
    const triggerStep = renderSteps[act.startStep];
    const triggerMsg =
      triggerStep !== undefined
        ? messages[triggerStep.messageIndex]
        : undefined;
    const actTagValue = triggerMsg
      ? tagMap?.messages.get(triggerMsg.lineNumber)
      : undefined;
    const actTagColor = getTagColor(actTagValue);
    const actBaseColor =
      actTagColor ?? participantTagColor(act.participantId) ?? palette.primary;
    const actReceded = ground && !isLitParticipant(act.participantId);

    // Still open at a step-through's cut (#2970): it fades out there.
    const fadeMask = bar.fadeOut
      ? fadeOutMask(defs, `seq-step-fade-${ai}`, height)
      : undefined;

    // Opaque background to mask the lifeline
    const barBg = svg
      .append('rect')
      .attr('x', x)
      .attr('y', y1)
      .attr('width', bar.width)
      .attr('height', height)
      .attr('fill', themeBaseBg(palette, isDark));
    if (fadeMask) barBg.attr('mask', fadeMask);

    // Canonical 25% tint via shapeFill() (or full intent when solid-fill is on).
    const actFill = shapeFill(palette, actBaseColor, isDark, {
      mode: fillMode,
    });
    const actRect = svg
      .append('rect')
      .attr('x', x)
      .attr('y', y1)
      .attr('width', bar.width)
      .attr('height', height)
      .attr('fill', actReceded ? ground.groundFill : actFill)
      .attr('stroke', actReceded ? ground.groundStroke : actBaseColor)
      .attr('stroke-width', 1)
      .attr('stroke-opacity', 0.5)
      .attr('data-participant-id', act.participantId)
      .attr('data-msg-lines', coveredLines.join(','))
      .attr('data-line-number', coveredLines[0] ?? '')
      .attr('class', 'activation');
    if (fadeMask) actRect.attr('mask', fadeMask);
    if (tagKey && actTagValue) {
      actRect.attr(`data-tag-${tagAttrKey(tagKey)}`, actTagValue.toLowerCase());
    }
    if (getTreatments(actTagValue).faded)
      actRect.attr('opacity', FADED_TREATMENT_OPACITY);
  });
  // A strip's marks sit on lifelines a bar may cover: lift the strips over
  // the bars (#2962). A bar meets a strip's edge, never crosses it.
  svg.selectAll<SVGGElement, unknown>('.hidden-strip').raise();
  // Likewise a folded block's band: its marks sit on lifelines (#3233).
  svg.selectAll<SVGGElement, unknown>('.block-fold').raise();

  // Render block dividers (on top of activations)
  for (const divider of blockFrames.flatMap((frame) => frame.dividers)) {
    const line = svg
      .append('line')
      .attr('x1', divider.x1)
      .attr('y1', divider.y)
      .attr('x2', divider.x2)
      .attr('y2', divider.y)
      .attr('stroke', ground ? ground.groundStroke : palette.textMuted)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', HAIRLINE_DASH)
      .attr('class', 'block-divider');
    if (divider.lineNumber !== undefined)
      line.attr('data-block-line', String(divider.lineNumber));
  }

  // Render section dividers — geometry hoisted above the lifelines, which are
  // drawn first and cut around each label.
  for (const band of sectionBands) {
    const sec = band.region.section;
    const secY = band.y;
    const isCollapsed = band.collapsed;
    const lineColor = ground ? ground.groundStroke : palette.textMuted;

    // Wrap section elements in a <g> for toggle.
    // IMPORTANT: only the <g> carries data-line-number / data-section —
    // children must NOT have them, otherwise the click walk-up resolves
    // to a line-number navigation before reaching data-section-toggle.
    const sectionG = svg
      .append('g')
      .attr('data-section-toggle', '')
      .attr('data-line-number', String(sec.lineNumber))
      .attr('data-section', '')
      .attr('role', 'button')
      .attr('aria-expanded', String(!isCollapsed));

    // Full-width tinted band — taller when collapsed, to carry the mark row
    const BAND_HEIGHT = band.height;
    // A collapsed band is a container holding something you cannot see, which
    // is the same thing the legend's capsule is — so it wears the legend's own
    // background rather than a heavier tint of its own. An expanded band stays
    // a faint tint, because it divides rather than contains.
    const bandFill = isCollapsed
      ? legendChromeColors(palette, isDark).groupBg
      : lineColor;
    const bandOpacity = isCollapsed ? 1 : isDark ? 0.1 : 0.08;
    // Visual band — pointer-events:none so it never intercepts clicks
    // intended for elements rendered earlier (participants, lifelines, etc.).
    // Toggle hit area is the label rect below.
    sectionG
      .append('rect')
      .attr('x', band.x)
      .attr('y', secY - BAND_HEIGHT / 2)
      .attr('width', band.width)
      .attr('height', BAND_HEIGHT)
      .attr('fill', bandFill)
      .attr('opacity', bandOpacity)
      .attr('rx', 2)
      .attr('pointer-events', 'none')
      .attr('class', 'section-divider');

    // No collapse bar and no hover preview of one on a section band, folded or
    // open (#2829, owner 2026-12-08). A band spans the whole diagram, so the
    // card's bar became a heavy rule; the taller filled band, the hidden-message
    // count and the marks row already say it is folded. The one exception to
    // conventions §1 Collapse bar.

    // Build display label. Centred in both states — the lifelines are cut
    // around it (see sectionLabelBoxes) rather than the label moving aside,
    // and on a collapsed band the marks have their own row below it.
    const { labelText, labelWidth, labelX, labelBaseline } = band;

    // Transparent hit area scoped to the label so the toggle stays clickable
    // without the band swallowing clicks across the full diagram width.
    // Label renders at the fixed 11px section-label size.
    // The section label is drawn bold just below.
    const labelHitW = Math.max(80, labelWidth + 24);
    sectionG
      .append('rect')
      .attr('x', labelX - labelHitW / 2)
      .attr('y', secY - BAND_HEIGHT / 2)
      .attr('width', labelHitW)
      .attr('height', BAND_HEIGHT)
      .attr('fill', 'transparent')
      .attr('class', 'section-label-hit');

    sectionG
      .append('text')
      .attr('x', labelX)
      .attr('y', labelBaseline)
      .attr('text-anchor', 'middle')
      .attr('fill', lineColor)
      .attr('font-size', 11)
      .attr('font-weight', 'bold')
      .attr('class', 'section-label')
      .text(labelText);

    if (!isCollapsed) continue;

    // ── Participant marks ────────────────────────────────────
    // The count above says how much the fold swallowed; these say who was in
    // it. Without them the lifelines run through the band untouched, which
    // reads as "nobody was involved" rather than "you cannot see this yet".
    const markY = band.markY;

    // Reach: a hairline between the outermost columns the fold touches, so
    // the span of the hidden traffic reads before any individual mark does.
    if (band.reach) {
      sectionG
        .append('line')
        .attr('x1', band.reach.x1)
        .attr('x2', band.reach.x2)
        .attr('y1', markY)
        .attr('y2', markY)
        .attr('stroke', lineColor)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', HAIRLINE_DASH)
        .attr('opacity', 0.5)
        .attr('pointer-events', 'none')
        .attr('class', 'section-reach');
    }

    for (const { participantId, x: markX, part, radius } of band.marks) {
      const mark = sectionG
        .append('circle')
        .attr('cx', markX)
        .attr('cy', markY)
        .attr('pointer-events', 'none')
        .attr('data-participant-id', participantId);

      if (!part) {
        // Drawn rather than omitted: an empty column is ambiguous between
        // "not in this phase" and "you missed it".
        mark
          .attr('r', radius)
          .attr('fill', 'none')
          .attr('stroke', lineColor)
          .attr('stroke-width', 1)
          .attr('opacity', 0.5)
          .attr('class', 'section-mark section-mark-absent');
        continue;
      }

      const markColor = ground
        ? ground.groundStroke
        : (participantTagColor(participantId) ?? palette.text);

      // A transparent disc over the mark, because the mark itself is 3.5–6px
      // across and nobody hits that. It carries the destination rather than
      // the visible circle so the drawn shape stays inert and unchanged.
      //
      // The attribute is NOT `data-line-number`: a child carrying one resolves
      // to plain line navigation before the click walk-up ever reaches the
      // band's own toggle (see the section wrapper's comment above), which
      // would unfold nothing.
      sectionG
        .append('circle')
        .attr('cx', markX)
        .attr('cy', markY)
        .attr('r', Math.max(radius, SECTION_MARK_HIT_RADIUS))
        .attr('fill', 'transparent')
        .attr('class', 'section-mark-hit')
        .attr('data-participant-id', participantId)
        .attr('data-section-mark-line', String(part.firstLine))
        .attr('cursor', 'pointer');
      if (part.sends === 0) {
        // Hollow against the band itself, so it reads as an outline rather
        // than as a hole punched through to the page behind.
        mark
          .attr('r', radius)
          .attr('fill', bandFill)
          .attr('stroke', markColor)
          .attr('stroke-width', 1.6)
          .attr('class', 'section-mark section-mark-receives');
      } else {
        mark
          .attr('r', radius)
          .attr('fill', markColor)
          .attr('class', 'section-mark section-mark-sends');
      }
    }

    // The band is a button, and its text names only the phase and a count.
    // Spelling the participants into the accessible name hands a screen
    // reader the whole answer without any of the marks above.
    const involved = new Set(
      band.marks.filter((m) => m.part).map((m) => m.participantId)
    );
    const involvedLabels = participants
      .filter((p) => involved.has(p.id))
      .map((p) => p.label);
    if (involvedLabels.length > 0) {
      sectionG.attr('aria-label', `${labelText}, ${involvedLabels.join(', ')}`);
    }
  }

  // Render block labels (on top of activations): each frame's own, then its
  // dividers', parent before child. Drawn after the section bands so a host
  // that makes toggles focusable reaches a block after the sections (#2959).
  //
  // A block that holds a message is a fold toggle (#2959): its top label —
  // or a folded band's label — is the hit target, and the frame line and the
  // dividers still jump to the source. At rest it draws as before; hovered,
  // focused or armed by a first tap, a chevron shows before the label (which
  // steps right to make room), the frame turns solid in the accent colour and
  // the label underlines.
  const accent = palette.colors.blue;
  const labelFill = ground ? ground.groundText : palette.text;
  const appendBlockToggle = (
    lineNumber: number,
    folded: boolean,
    head: string,
    counts: string,
    box: { x: number; y: number; width: number; height: number },
    // The fold set's key for this toggle: the block's line, or a branch's
    // (#2960). A host adds or drops it from `collapsedBlocks`.
    key: number = lineNumber,
    extra: {
      ifArmKey?: number;
      armKeys?: number[];
      what?: string;
      these?: boolean;
    } = {}
  ): D3Sel => {
    const what = extra.what ?? 'block';
    const g = svg
      .append('g')
      .attr('data-block-toggle', '')
      .attr('data-fold-key', String(key))
      .attr('role', 'button')
      .attr('aria-expanded', String(!folded))
      .attr(
        'aria-label',
        `${folded ? 'Expand' : 'Collapse'} ${what} ${head}, ${counts}`
      )
      .attr(
        HOVER_ITEM_ATTR,
        `${folded ? 'Unfold' : 'Fold'} ${extra.these ? 'these' : 'this'} ${what} \u2014 ${counts}`
      );
    // The `if` arm's strip shares its block's line, which names the block's
    // own toggle: it is told apart by its key alone.
    if (key >= 0) g.attr('data-line-number', String(lineNumber));
    if (extra.ifArmKey !== undefined)
      g.attr('data-if-arm-key', String(extra.ifArmKey));
    if (extra.armKeys !== undefined)
      g.attr('data-fold-arm-keys', extra.armKeys.join(','));
    appendHoverOutline(g, { ...box, rx: 3, color: accent });
    return g;
  };
  const appendBlockLabel = (
    parent: D3Sel,
    label: FrameLabel,
    lineNumber: number | undefined,
    cls: string
  ): D3Sel => {
    const t = parent
      .append('text')
      .attr('x', label.x)
      .attr('y', label.y)
      .attr('fill', labelFill)
      .attr('font-size', BLOCK_LABEL_FONT_SIZE)
      .attr('class', cls);
    // Wrapped lines run down from the first baseline; a cut label keeps its
    // full text in a `<title>`, as a message label does (#3237).
    writeMessageLabel(
      t as d3Selection.Selection<SVGTextElement, unknown, null, undefined>,
      label.text,
      label.lines ?? { lines: [label.text], truncated: false },
      label,
      BLOCK_LABEL_FONT_SIZE,
      'down'
    );
    if (lineNumber !== undefined) t.attr('data-block-line', String(lineNumber));
    return t;
  };
  const hoverLabel = `${HOVER_UNDERLINE_CLASS} ${HOVER_SHIFT_CLASS}`;
  /** A branch's pick control, after its label (#2961). */
  const drawPickControl = (
    g: D3Sel,
    label: FrameLabel,
    pick: BranchPick
  ): void =>
    appendBranchPickControl(g, {
      x:
        label.x +
        measureText(
          (label.lines?.lines[0] ?? label.text).trim(),
          BLOCK_LABEL_FONT_SIZE
        ) +
        PICK_LABEL_GAP,
      cy: label.y - 3.5,
      key: pick.key,
      picked: pick.picked,
      others: pick.others,
      color: labelFill,
      accent,
      ground: palette.bg,
    });
  const drawFoldBandLabel = (band: FoldBand): void => {
    const g = appendBlockToggle(
      band.lineNumber,
      true,
      band.head,
      band.foldCounts,
      band,
      band.key,
      {
        what: band.branch
          ? band.armKeys !== undefined
            ? 'branches'
            : 'branch'
          : 'block',
        ...(band.branch && band.armKeys !== undefined && { these: true }),
        ...(band.armKeys !== undefined && { armKeys: band.armKeys }),
      }
    );
    const text = appendBlockLabel(
      g,
      band.label,
      band.lineNumber,
      `block-label block-fold-label ${hoverLabel}`
    );
    if (band.faded) text.attr('opacity', FADED_STRIP_OPACITY);
    // The picked branch folded by the reader keeps its mark: the click on it
    // lifts the pick.
    if (band.pick) drawPickControl(g, band.label, band.pick);
    appendHoverChevron(g, {
      x: band.label.x,
      cy: band.label.y - 3.5,
      size: 7,
      direction: 'right',
      color: labelFill,
    });
  };
  const drawFrameLabels = (frame: BlockFrame): void => {
    if (frame.foldCounts === undefined) {
      appendBlockLabel(svg, frame.label, frame.lineNumber, 'block-label');
    } else {
      const g = appendBlockToggle(
        frame.lineNumber,
        false,
        frame.label.text.trim(),
        frame.foldCounts,
        frame,
        frame.lineNumber,
        frame.ifArm ? { ifArmKey: frame.ifArm.key } : {}
      );
      appendBlockLabel(
        g,
        frame.label,
        frame.lineNumber,
        `block-label ${hoverLabel}`
      );
      appendHoverChevron(g, {
        x: frame.label.x,
        cy: frame.label.y - 3.5,
        size: 7,
        direction: 'down',
        color: labelFill,
      });
      // The `if` arm's pick control, after the block's own label (#2961).
      if (frame.ifArm?.pick) drawPickControl(g, frame.label, frame.ifArm.pick);
      // The fold contract's preview: the collapse bar a click would draw,
      // faded in along the frame's bottom while the label is hovered (#1741).
      renderCollapseBar(g, {
        expanded: true,
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
        rx: 3,
        fill: foldBarColor,
        clipId: `clip-block-preview-${frame.lineNumber}`,
        prefix: 'sequence',
        scale: ctx,
      });
    }
    for (const d of frame.dividers) {
      if (!d.fold || frame.foldCounts === undefined) {
        appendBlockLabel(svg, d.label, d.lineNumber, 'block-label');
        continue;
      }
      // An open branch's label folds that branch only (#2960).
      const box = {
        x: frame.x,
        y: d.fold.y,
        width: frame.width,
        height: d.fold.height,
      };
      const g = appendBlockToggle(
        d.lineNumber ?? d.fold.key,
        false,
        d.label.text.trim(),
        d.fold.counts,
        box,
        d.fold.key,
        { what: 'branch' }
      );
      appendBlockLabel(g, d.label, d.lineNumber, `block-label ${hoverLabel}`);
      appendHoverChevron(g, {
        x: d.label.x,
        cy: d.label.y - 3.5,
        size: 7,
        direction: 'down',
        color: labelFill,
      });
      if (d.fold.pick) drawPickControl(g, d.label, d.fold.pick);
      renderCollapseBar(g, {
        expanded: true,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        rx: 3,
        fill: foldBarColor,
        clipId: `clip-branch-preview-${d.fold.key}`,
        prefix: 'sequence',
        scale: ctx,
      });
    }
  };
  // In source order, so a host's Tab order follows the text.
  const labelled: [number, () => void][] = [
    ...foldBands.map((b): [number, () => void] => [
      b.lineNumber,
      () => drawFoldBandLabel(b),
    ]),
    ...blockFrames.map((f): [number, () => void] => [
      f.lineNumber,
      () => drawFrameLabels(f),
    ]),
  ];
  labelled.sort((a, b) => a[0] - b[0]);
  for (const [, draw] of labelled) draw();

  // Render steps (calls and returns in stack-inferred order)
  // Self-call rendering uses scaled constants
  renderSteps.forEach((step, i) => {
    const arrow = messageArrows[i];
    if (!arrow) return;
    const { y, label } = arrow;

    const HIT_H = 20; // transparent hit area height (10px above + below arrow)

    // Resolve tag color for this message
    // In-bounds: step.messageIndex is built from a valid messages[] index by
    // buildRenderSequence/computeActivations (no synthetic step indices exist).
    const msg = messages[step.messageIndex]!;
    // An untagged message wears its group's default (#2962), a reply with no
    // tag of its own its call's — what hiding the default takes away.
    const msgTagValue = msg ? drawnValue[step.messageIndex] : undefined;
    const msgTagColor = getTagColor(msgTagValue);
    const treat = getTreatments(msgTagValue);

    // Receded: a message not on the highlighted path is painted with the ground.
    const receded = !!ground && !litLines.has(msg.lineNumber);

    if (step.type === 'call') {
      const arrowColor = receded
        ? ground.groundStroke
        : (msgTagColor ?? palette.text);
      const labelColor = receded ? ground.groundText : arrowColor;

      if (arrow.kind === 'self') {
        // Self-call: loopback arrow — always loops to the right.
        const { x, loopX, returnY } = arrow;
        const hitX = x;

        // Hit area for self-call
        const hitArea = svg
          .append('rect')
          .attr('x', hitX)
          .attr('y', y - 5)
          .attr('width', sSelfCallWidth)
          .attr('height', sSelfCallHeight + 10)
          .attr('fill', 'transparent')
          .attr('class', 'message-hit-area')
          .attr('data-line-number', String(msg.lineNumber))
          .attr('data-msg-index', String(step.messageIndex))
          .attr('data-step-index', String(i));
        if (tagKey && msgTagValue) {
          hitArea.attr(
            `data-tag-${tagAttrKey(tagKey)}`,
            msgTagValue.toLowerCase()
          );
        }

        const selfCallEl = svg
          .append('path')
          .attr('d', `M ${x} ${y} H ${loopX} V ${returnY} H ${x}`)
          .attr('fill', 'none')
          .attr('stroke', arrowColor)
          .attr('stroke-width', treat.bold ? BOLD_CALL_WIDTH : 1.2)
          .attr('marker-end', coloredMarker('call', msgTagColor, receded))
          .attr('class', 'message-arrow self-call')
          .attr('data-line-number', String(msg.lineNumber))
          .attr('data-msg-index', String(step.messageIndex))
          .attr('data-step-index', String(i))
          .attr('data-from', step.from)
          .attr('data-to', step.to);
        applyArrowTreatment(selfCallEl, treat);
        if (tagKey && msgTagValue) {
          selfCallEl.attr(
            `data-tag-${tagAttrKey(tagKey)}`,
            msgTagValue.toLowerCase()
          );
        }

        const displayLabel = stepLabels[i];
        if (displayLabel) {
          const labelEl = svg
            .append('text')
            .attr('x', label.x)
            .attr('y', label.y)
            .attr('text-anchor', 'start')
            .attr('fill', labelColor)
            .attr('paint-order', 'stroke fill')
            .attr('stroke', palette.bg)
            .attr('stroke-width', 4)
            .attr('stroke-linejoin', 'round')
            .attr('font-size', 12)
            .attr('class', 'message-label')
            .attr('data-line-number', String(msg.lineNumber))
            .attr('data-msg-index', String(step.messageIndex))
            .attr('data-step-index', String(i));
          if (tagKey && msgTagValue) {
            labelEl.attr(
              `data-tag-${tagAttrKey(tagKey)}`,
              msgTagValue.toLowerCase()
            );
          }
          applyLabelTreatment(labelEl, treat);
          // TD-1: in-arrow labels render as plain text (no markdown interpretation).
          // Fixes the `location[]`-style silent character drop.
          writeMessageLabel(
            labelEl,
            displayLabel,
            stepLabelLines[i]!,
            label,
            MSG_LABEL_FONT_SIZE,
            'down'
          );
        }
      } else {
        // Normal call arrow, its ends on the activation bars' edges
        const { x1, x2 } = arrow;

        // Hit area for call arrow
        const hitArea = svg
          .append('rect')
          .attr('x', Math.min(x1, x2))
          .attr('y', y - HIT_H / 2)
          .attr('width', Math.abs(x2 - x1))
          .attr('height', HIT_H)
          .attr('fill', 'transparent')
          .attr('class', 'message-hit-area')
          .attr('data-line-number', String(msg.lineNumber))
          .attr('data-msg-index', String(step.messageIndex))
          .attr('data-step-index', String(i));
        if (tagKey && msgTagValue) {
          hitArea.attr(
            `data-tag-${tagAttrKey(tagKey)}`,
            msgTagValue.toLowerCase()
          );
        }

        const markerRef = step.async
          ? coloredMarker('async', msgTagColor, receded)
          : coloredMarker('call', msgTagColor, receded);
        const arrowEl = svg
          .append('line')
          .attr('x1', x1)
          .attr('y1', y)
          .attr('x2', x2)
          .attr('y2', y)
          .attr('stroke', arrowColor)
          .attr('stroke-width', treat.bold ? BOLD_CALL_WIDTH : 1.2)
          .attr('marker-end', markerRef)
          .attr('class', 'message-arrow')
          .attr('data-line-number', String(msg.lineNumber))
          .attr('data-msg-index', String(step.messageIndex))
          .attr('data-step-index', String(i))
          .attr('data-from', step.from)
          .attr('data-to', step.to);
        applyArrowTreatment(arrowEl, treat);
        if (tagKey && msgTagValue) {
          arrowEl.attr(
            `data-tag-${tagAttrKey(tagKey)}`,
            msgTagValue.toLowerCase()
          );
        }

        const displayLabel = stepLabels[i];
        if (displayLabel) {
          const labelEl = svg
            .append('text')
            .attr('x', label.x)
            .attr('y', label.y)
            .attr('text-anchor', 'middle')
            .attr('fill', labelColor)
            .attr('paint-order', 'stroke fill')
            .attr('stroke', palette.bg)
            .attr('stroke-width', 4)
            .attr('stroke-linejoin', 'round')
            .attr('font-size', MSG_LABEL_FONT_SIZE)
            .attr('class', 'message-label')
            .attr('data-line-number', String(msg.lineNumber))
            .attr('data-msg-index', String(step.messageIndex))
            .attr('data-step-index', String(i));
          if (tagKey && msgTagValue) {
            labelEl.attr(
              `data-tag-${tagAttrKey(tagKey)}`,
              msgTagValue.toLowerCase()
            );
          }
          applyLabelTreatment(labelEl, treat);
          // TD-1: in-arrow labels render as plain text (no markdown interpretation).
          // Fixes the `location[]`-style silent character drop.
          writeMessageLabel(
            labelEl,
            displayLabel,
            stepLabelLines[i]!,
            label,
            MSG_LABEL_FONT_SIZE,
            'up'
          );
        }
      }
    } else if (arrow.kind === 'return') {
      // Return arrow, its ends on the activation bars' edges. A self-call's
      // return has no arrow of its own — its call's loop draws it.
      const { x1, x2 } = arrow;
      const returnColor = receded
        ? ground.groundStroke
        : (msgTagColor ?? palette.textMuted);

      // Hit area for return arrow
      const hitArea = svg
        .append('rect')
        .attr('x', Math.min(x1, x2))
        .attr('y', y - HIT_H / 2)
        .attr('width', Math.abs(x2 - x1))
        .attr('height', HIT_H)
        .attr('fill', 'transparent')
        .attr('class', 'message-hit-area')
        .attr('data-line-number', String(msg.lineNumber))
        .attr('data-msg-index', String(step.messageIndex))
        .attr('data-step-index', String(i));
      if (tagKey && msgTagValue) {
        hitArea.attr(
          `data-tag-${tagAttrKey(tagKey)}`,
          msgTagValue.toLowerCase()
        );
      }

      const returnEl = svg
        .append('line')
        .attr('x1', x1)
        .attr('y1', y)
        .attr('x2', x2)
        .attr('y2', y)
        .attr('stroke', returnColor)
        // Bold only thickens a reply: it keeps its dashes (#2964).
        .attr('stroke-width', treat.bold ? BOLD_RETURN_WIDTH : 1)
        .attr('stroke-dasharray', EDGE_DASH)
        .attr('marker-end', coloredMarker('return', msgTagColor, receded))
        .attr('class', 'return-arrow')
        .attr('data-line-number', String(msg.lineNumber))
        .attr('data-msg-index', String(step.messageIndex))
        .attr('data-step-index', String(i))
        .attr('data-from', step.from)
        .attr('data-to', step.to);
      applyArrowTreatment(returnEl, treat);
      if (tagKey && msgTagValue) {
        returnEl.attr(
          `data-tag-${tagAttrKey(tagKey)}`,
          msgTagValue.toLowerCase()
        );
      }

      const displayLabel = stepLabels[i];
      if (displayLabel) {
        const labelEl = svg
          .append('text')
          .attr('x', label.x)
          .attr('y', label.y)
          .attr('text-anchor', 'middle')
          .attr('fill', receded ? ground.groundText : returnColor)
          .attr('paint-order', 'stroke fill')
          .attr('stroke', palette.bg)
          .attr('stroke-width', 4)
          .attr('stroke-linejoin', 'round')
          .attr('font-size', RETURN_LABEL_FONT_SIZE)
          .attr('class', 'message-label')
          .attr('data-line-number', String(msg.lineNumber))
          .attr('data-msg-index', String(step.messageIndex))
          .attr('data-step-index', String(i));
        if (tagKey && msgTagValue) {
          labelEl.attr(
            `data-tag-${tagAttrKey(tagKey)}`,
            msgTagValue.toLowerCase()
          );
        }
        applyLabelTreatment(labelEl, treat);
        // TD-1: in-arrow labels render as plain text (no markdown
        // interpretation). Return-arrow labels are currently always empty
        // (buildRenderSequence sets them to '') but this path is kept in
        // sync with the call/self-call sites above to prevent a future
        // change resurrecting the location[] silent-drop bug.
        writeMessageLabel(
          labelEl,
          displayLabel,
          stepLabelLines[i]!,
          label,
          RETURN_LABEL_FONT_SIZE,
          'up'
        );
      }
    }
  });

  // Render notes — folded-corner cards tethered to their lifeline (#2978),
  // or a `...` chip when collapsed (#2981).
  // A note is a yellow sticky by default, every colour mixed from the palette's
  // own yellow into the ground; `no-note-tint` restores the neutral card.
  const noteTint = parsedOptions['no-note-tint'] !== 'on';
  const noteBase = themeBaseBg(palette, isDark);
  const noteYellow = palette.colors.yellow;
  const noteFill = noteTint
    ? mix(noteYellow, noteBase, isDark ? 18 : 25)
    : isDark
      ? mix(palette.surface, palette.bg, 50)
      : mix(palette.bg, palette.surface, 15);
  const noteFoldFill = noteTint
    ? mix(noteYellow, noteBase, isDark ? 28 : 38)
    : 'none';
  const noteStroke = noteTint
    ? mix(noteYellow, noteBase, isDark ? 60 : 65)
    : palette.textMuted;
  // The chip is the open note shrunk (#2986): the same fill, fold and outline,
  // its `...` in a deeper yellow, and a leader fainter than the outline.
  const chipDot = noteTint
    ? isDark
      ? noteStroke
      : mix(noteYellow, palette.text, 55)
    : palette.textMuted;
  const chipLeader = noteTint
    ? mix(noteYellow, noteBase, isDark ? 35 : 40)
    : mix(palette.textMuted, noteBase, 50);

  const renderNoteElements = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      if (isSequenceNote(el)) {
        const box = noteBoxes.get(el);
        if (box === undefined) continue;
        const { x: noteX, y: noteTopY, width: noteW, height: noteH } = box;
        const noteGround =
          ground && !isLitParticipant(el.participantId) ? ground : undefined;

        // Every note is a toggle (#2981). The whole card or chip is the hit
        // area; the toggle value is the runtime set's key, the note's opening
        // line, which is where the `collapsed` marker goes.
        const noteG = svg
          .append('g')
          .attr('class', box.collapsed ? 'note note-collapsed' : 'note')
          .attr('data-line-number', String(el.lineNumber))
          .attr('data-line-end', String(el.endLineNumber))
          .attr('data-note-toggle', String(el.lineNumber))
          .attr('data-note-participant', el.participantId)
          .attr('data-note-state', box.collapsed ? 'collapsed' : 'open')
          .attr('role', 'button')
          .attr('aria-expanded', box.collapsed ? 'false' : 'true')
          .attr('aria-label', el.text.split('\n')[0]!)
          .style('cursor', 'pointer');

        const outline = noteGround ? noteGround.groundStroke : noteStroke;
        const leaderColor = box.collapsed && !noteGround ? chipLeader : outline;

        // Leader: a hairline from the lifeline (or bar edge) to the near edge.
        const { leader } = box;
        if (Math.abs(leader.endX - leader.dotX) > 0) {
          noteG
            .append('line')
            .attr('class', 'note-leader')
            .attr('x1', leader.dotX)
            .attr('y1', leader.y)
            .attr('x2', leader.endX)
            .attr('y2', leader.y)
            .attr('stroke', leaderColor)
            .attr('stroke-width', NOTE_LEADER_W);
          noteG
            .append('circle')
            .attr('class', 'note-leader-dot')
            .attr('cx', leader.dotX)
            .attr('cy', leader.y)
            .attr(
              'r',
              box.collapsed ? NOTE_CHIP_LEADER_DOT_R : NOTE_LEADER_DOT_R
            )
            .attr('fill', leaderColor);
        }

        if (box.collapsed) {
          // A mini sticky: soft corners, the note's folded corner scaled down.
          const k = NOTE_CHIP_FOLD;
          const r = NOTE_CHIP_RADIUS;
          const x0 = noteX;
          const y0 = noteTopY;
          const x1 = noteX + noteW;
          const y1 = noteTopY + noteH;
          noteG
            .append('path')
            .attr('class', 'note-chip')
            .attr(
              'd',
              [
                `M ${x0 + r} ${y0}`,
                `L ${x1 - k} ${y0}`,
                `L ${x1} ${y0 + k}`,
                `L ${x1} ${y1 - r}`,
                `Q ${x1} ${y1} ${x1 - r} ${y1}`,
                `L ${x0 + r} ${y1}`,
                `Q ${x0} ${y1} ${x0} ${y1 - r}`,
                `L ${x0} ${y0 + r}`,
                `Q ${x0} ${y0} ${x0 + r} ${y0}`,
                'Z',
              ].join(' ')
            )
            .attr('fill', noteGround ? noteGround.groundFill : noteFill)
            .attr('stroke', outline)
            .attr('stroke-width', NOTE_LEADER_W);
          noteG
            .append('path')
            .attr('class', 'note-chip-fold')
            .attr(
              'd',
              `M ${x1 - k} ${y0} L ${x1 - k} ${y0 + k} L ${x1} ${y0 + k} Z`
            )
            .attr('fill', noteGround ? 'none' : noteFoldFill)
            .attr('stroke', outline)
            .attr('stroke-width', NOTE_LEADER_W)
            .attr('stroke-linejoin', 'round');
          const cy = noteTopY + noteH / 2;
          // The dots sit a unit left of centre, clear of the fold.
          const firstDotX = noteX + (noteW - NOTE_CHIP_DOT_SPACING * 2) / 2 - 1;
          for (let d = 0; d < 3; d++) {
            noteG
              .append('circle')
              .attr('class', 'note-chip-dot')
              .attr('cx', firstDotX + d * NOTE_CHIP_DOT_SPACING)
              .attr('cy', cy)
              .attr('r', NOTE_CHIP_DOT_R)
              .attr('fill', noteGround ? noteGround.groundText : chipDot);
          }
          continue;
        }

        // Folded-corner path
        noteG
          .append('path')
          .attr(
            'd',
            [
              `M ${noteX} ${noteTopY}`,
              `L ${noteX + noteW - sNoteFold} ${noteTopY}`,
              `L ${noteX + noteW} ${noteTopY + sNoteFold}`,
              `L ${noteX + noteW} ${noteTopY + noteH}`,
              `L ${noteX} ${noteTopY + noteH}`,
              'Z',
            ].join(' ')
          )
          .attr('fill', noteGround ? noteGround.groundFill : noteFill)
          .attr('stroke', outline)
          .attr('stroke-width', 0.75)
          .attr('class', 'note-box');

        // Fold triangle — filled one step deeper than the card when tinted
        noteG
          .append('path')
          .attr(
            'd',
            [
              `M ${noteX + noteW - sNoteFold} ${noteTopY}`,
              `L ${noteX + noteW - sNoteFold} ${noteTopY + sNoteFold}`,
              `L ${noteX + noteW} ${noteTopY + sNoteFold}`,
              noteTint && !noteGround ? 'Z' : '',
            ].join(' ')
          )
          .attr('fill', noteGround ? 'none' : noteFoldFill)
          .attr('stroke', outline)
          .attr('stroke-width', 0.75)
          .attr('class', 'note-fold');

        // Render text with inline markdown. Bullet first lines get a "\u2022"
        // glyph at the left edge with body text indented; bullet continuation
        // lines render at the same indented body column for hanging alignment.
        for (const line of box.lines) {
          if (line.bulletX !== undefined) {
            noteG
              .append('text')
              .attr('x', line.bulletX)
              .attr('y', line.y)
              .attr('fill', noteGround ? noteGround.groundText : palette.text)
              .attr('font-size', sNoteFontSize)
              .text('\u2022');
          }
          const textEl = noteG
            .append('text')
            .attr('x', line.x)
            .attr('y', line.y)
            .attr('fill', noteGround ? noteGround.groundText : palette.text)
            .attr('font-size', sNoteFontSize)
            .attr('class', 'note-text');
          renderInlineText(textEl, line.text, palette, sNoteFontSize);
          // Inline markdown paints its own spans (bold, links, code); a
          // receded note's text takes the ground throughout.
          if (noteGround) {
            textEl.selectAll('tspan').attr('fill', noteGround.groundText);
          }
        }
      } else if (isSequenceBlock(el)) {
        renderNoteElements(el.children);
        if (el.elseIfBranches) {
          for (const branch of el.elseIfBranches) {
            renderNoteElements(branch.children);
          }
        }
        renderNoteElements(el.elseChildren);
      }
    }
  };

  if (elements && elements.length > 0) {
    renderNoteElements(elements);
  }

  // Render legend LAST so it sits on top of all other SVG elements
  // (group boxes, lifelines, participants, etc.) and can receive clicks.
  if (hasTagGroups) {
    const legendY = sTopMargin + titleOffset;
    const legendCallbacks: LegendCallbacks = {};

    const legendG = svg
      .append('g')
      .attr('class', 'sequence-legend')
      .attr(
        'transform',
        header.inline
          ? `translate(${header.legendX}, ${header.legendY})`
          : `translate(0,${legendY})`
      );
    const legendHandle = renderIntegratedLegend(legendG, {
      frame: parsed.frame,
      ...legendConfig,
      // One legend rule (#2963): a click pins the value.
      pin: true,
      // Inline → left-origin so the wrapper's right-flush translate lands the
      // legend at the header's right edge; stacked → centered below the title
      // (identical to legendConfig.position, so the stacked path is unchanged).
      position: {
        placement: 'top-center',
        titleRelation: header.inline ? 'inline-with-title' : 'below-title',
      },
      palette,
      isDark,
      width: svgWidth,
      activeGroup: activeTagGroup ?? null,
      controlsExpanded: false,
      callbacks: legendCallbacks,
    });
    // Hidden values (#2962): every render draws them hollow and muted; a
    // caller that acts on a click also gets the eyes and `Show all`.
    const counts = new Map<string, number>();
    for (const v of drawnValue) {
      if (v)
        counts.set(v.toLowerCase(), (counts.get(v.toLowerCase()) ?? 0) + 1);
    }
    decorateLegendForHiding({
      svg,
      legendG,
      layout: legendHandle.getLayout(),
      groups: parsed.tagGroups,
      activeGroup: activeTagGroup ?? null,
      hidden: hiddenSet,
      counts,
      hiddenMessages: hiddenStrips.reduce((n, s) => n + s.holds.length, 0),
      width: svgWidth,
      showAllRow,
      palette,
      ...(onVisibilityToggle !== undefined && { onToggle: onVisibilityToggle }),
    });
  }
  if (!options?.exportWidth) {
    wireHiddenStrips(svg, hiddenSet, palette, onVisibilityToggle);
  }

  // Chart frame (#1827): subtitle under the title, footer under the chart.
  growChartFrame(svg.node(), parsed.frame, palette, { size: 'grow' });
  // Fit to width (#2969): the chip above the drawing and the taps that open
  // a group fit folded — after the frame, so the viewBox it grows is final.
  // The view chip (#2966) is the first part of the one chip row: it draws
  // before fit's, so fit's appends after it.
  const onViewAction = options?.exportWidth
    ? undefined
    : callerOptions?.onViewAction;
  if (callerOptions?.view && onViewAction) {
    const resolved = resolveSequenceView(parsed, callerOptions.view);
    decorateView({
      svg,
      name: resolved.found ? resolved.name : callerOptions.view,
      state: !resolved.found
        ? 'missing'
        : sequenceViewChanged(resolved, {
              ...(callerOptions.collapsedGroups && {
                collapsedGroups: callerOptions.collapsedGroups,
              }),
              ...(callerOptions.collapsedSections && {
                collapsedSections: callerOptions.collapsedSections,
              }),
              ...(callerOptions.collapsedBlocks && {
                collapsedBlocks: callerOptions.collapsedBlocks,
              }),
              ...(callerOptions.pickedBranches && {
                pickedBranches: callerOptions.pickedBranches,
              }),
              ...(callerOptions.openedBranches && {
                openedBranches: callerOptions.openedBranches,
              }),
              ...(callerOptions.hiddenTagValues && {
                hiddenTagValues: callerOptions.hiddenTagValues,
              }),
              ...(callerOptions.activeTagGroup !== undefined && {
                activeTagGroup: callerOptions.activeTagGroup,
              }),
            })
          ? 'changed'
          : 'view',
      palette,
      onAction: onViewAction,
    });
  }
  const fit = options?.fitToWidth;
  const onFitChange = options?.exportWidth ? undefined : options?.onFitChange;
  if (fit && onFitChange) {
    decorateFit({
      svg,
      folded: layout.fitFolded,
      showAll: layout.fitShowAll,
      keepOpen:
        (typeof fit === 'object' ? fit.keepOpen : undefined) ?? new Set(),
      palette,
      onFitChange,
    });
  }
  // Last: the frame re-parents the legend, which drops focus (#2962).
  if (onVisibilityToggle || onFitChange || onViewAction)
    restoreHideFocus(svg.node()!);
}

/**
 * Build a mapping from each note's lineNumber to the lineNumber of its
 * associated message (the last message before the note in document order).
 * Used by the app to highlight the associated message when cursor is on a note.
 */
export function buildNoteMessageMap(
  elements: readonly SequenceElement[]
): Map<number, number> {
  const map = new Map<number, number>();
  let lastMessageLine = -1;

  const walk = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      if (isSequenceNote(el)) {
        if (lastMessageLine >= 0) {
          map.set(el.lineNumber, lastMessageLine);
        }
      } else if (isSequenceBlock(el)) {
        walk(el.children);
        if (el.elseIfBranches) {
          for (const branch of el.elseIfBranches) {
            walk(branch.children);
          }
        }
        walk(el.elseChildren);
      } else if (!isSequenceSection(el)) {
        // Narrowed to SequenceMessage by the discriminator (kind === 'message')
        lastMessageLine = el.lineNumber;
      }
    }
  };
  walk(elements);
  return map;
}

function renderParticipant(
  svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>,
  participant: SequenceParticipant,
  cx: number,
  cy: number,
  palette: PaletteColors,
  isDark: boolean,
  color?: string,
  tagAttr?: { key: string; value: string },
  fillMode?: 'solid' | 'outline',
  boxW: number = W,
  boxH: number = H,
  labelTextW: number = labelTextWidth(W),
  labelFontSize: number = LABEL_FONT_SIZE,
  overlaid: boolean = false,
  ground?: { groundFill: string; groundStroke: string; groundText: string },
  actorFigureH: number = ACTOR_FIGURE_HEIGHT
): void {
  const isActor = participant.type === 'actor';
  const g = svg
    .append('g')
    .attr('transform', `translate(${cx}, ${cy})`)
    .attr('class', 'participant')
    .attr('data-participant-id', participant.id);

  // Set data-tag attribute for legend hover dimming
  if (tagAttr) {
    g.attr(`data-tag-${tagAttrKey(tagAttr.key)}`, tagAttr.value);
  }

  // A collapsed group supplies its own box and its own name, drawn into this
  // same <g> by the caller. Drawing an ordinary participant's shape underneath
  // it is not merely wasted — the shapes disagree on corner radius (rx 2 here,
  // rx 6 for anything group-shaped), and when a collapsed group takes an
  // ordinary participant's height the two rects land exactly on top of each
  // other, leaving the sharper corner's stroke sticking out past the rounder
  // one at all four corners (#456). Only the container and its attributes are
  // wanted in that case — every selector in the app addresses this <g>, never
  // the rect inside it.
  if (overlaid) return;

  drawParticipantShape(
    g,
    participantShape(participant.type, boxW, isActor ? actorFigureH : boxH),
    ground ? ground.groundFill : fill(palette, isDark, color, fillMode),
    ground ? ground.groundStroke : stroke(palette, color)
  );

  // Render label — under the figure for actors, centered inside for others
  const labelLines = splitParticipantLabel(
    participant.label,
    labelTextW,
    labelFontSize
  );
  const fontSize = labelFontSize;
  const lineHeight = fontSize + 2;
  // First baseline of an actor's name, directly under the figure.
  const actorBaseY = actorFigureH + lineHeight - ACTOR_LABEL_DESCENT;
  const labelFill = ground
    ? ground.groundText
    : isActor
      ? palette.text
      : contrastText(
          fill(palette, isDark, color, fillMode),
          palette.textOnFillLight,
          palette.textOnFillDark
        );
  const textEl = g
    .append('text')
    .attr('x', 0)
    .attr('text-anchor', 'middle')
    .attr('fill', labelFill)
    .attr('font-size', fontSize)
    .attr('font-weight', 'normal');

  const maxLabelW = labelTextWidth(boxW);
  const truncLine = (text: string): string =>
    truncateText(text, fontSize, maxLabelW);

  if (labelLines.length === 1) {
    textEl
      .attr('y', isActor ? actorBaseY : boxH / 2 + 5)
      .text(truncLine(participant.label));
  } else {
    const totalHeight = labelLines.length * lineHeight;
    const baseY = isActor
      ? actorBaseY
      : boxH / 2 + 5 - (totalHeight - lineHeight) / 2;

    labelLines.forEach((line, i) => {
      textEl
        .append('tspan')
        .attr('x', 0)
        .attr('dy', i === 0 ? `${baseY}px` : `${lineHeight}px`)
        .text(truncLine(line));
    });
  }
}
