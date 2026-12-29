// ============================================================
// Visualization parser — Story 109.2 (arch-review).
//
// The unified parse state machine, relocated verbatim out of d3.ts. Moving it
// here breaks the d3 -> dgmo-router -> chart-type-registry -> d3 cycle that
// Story 109.1 left behind: dgmo-router + chart-type-registry now import
// parseVisualization from this module, not from d3.ts. Behavior is identical.
// ============================================================

import { HINTS } from '../diagnostic-hints';
import { unrecognizedLine } from '../language-rule-diagnostics';
import type { ChartNote, RawAnnotation } from '../annotations/types';
import {
  malformedAnnotation,
  parseAnnotationLine,
  parseChartNoteLine,
  resolveAnnotations,
} from '../annotations/parse';
import {
  anchoredEmphasis,
  anchoredNoteText,
  declaresType,
  highlightColor,
  leadingName,
  liftAnchored,
  topLevelMoved,
  warnNoAnchor,
} from '../annotations/anchored';

const SLOPE_ONLY: ReadonlySet<string> = new Set(['slope']);
import { chartTypes, RETIRED_CHART_TYPES } from '../chart-types';
import type { PaletteColors } from '../palettes';
import { invalidColorDiagnostic, resolveColorWithDiagnostic } from '../colors';
import {
  formatDgmoError,
  makeDgmoError,
  suggest,
  emit,
  TITLE_DIRECTIVE_DX,
  NEGATIVE_VALUE_DX,
} from '../diagnostics';
import {
  collectIndentedValues,
  extractColor,
  fillModeFromToken,
  measureIndent,
  numberSymbolHint,
  parseNumberToken,
  symbolBeforeValues,
  parseFirstLine,
  parseMetadataRegion,
  cutUnionMetadata,
  peelTrailingColorName,
  peelRampColors,
  peelQuotedName,
  peelTrailingCollapsedFlag,
  removedCollapsedWarning,
  splitNameAndMeta,
  warnUnknownMetaKeys,
  removedSpellingWarning,
  removedSortSuggestion,
  colorAfterValuesHint,
} from '../utils/parsing';
import { AliasRegistry } from '../utils/alias-registry';
import type {
  TimelineEra,
  TimelineEvent,
  TimelineMarker,
} from '../timeline/types';
import {
  ArrowChart,
  arrowParents,
  isArrowLine,
  sourceUsesArrows,
} from '../timeline/arrows';
import { normalizeName } from '../utils/name-normalize';
import {
  anchorTokens,
  bracketName,
  leadingName as leadingEraName,
  splitEraArrow,
  unknownEraName,
} from '../utils/era-anchor';
import {
  TIMELINE_REGISTRY,
  VENN_REGISTRY,
  withTagAliases,
} from '../utils/reserved-key-registry';
import { VENN_DX } from '../venn/diagnostics';
import { MAX_SLOPE_ROWS, SLOPE_DX } from '../slope/limits';
import { checkVennSizes } from '../venn/sizes';
import {
  matchTagBlockHeading,
  stripDefaultModifier,
  validateTagGroupNames,
  activeTagNoMatchMessage,
  validateTagValues,
  tagAttrKey,
  peelTagTreatments,
} from '../utils/tag-groups';
import { treatmentRules } from '../utils/tag-treatments';
import type { TagGroup } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { parseEmphasisDirective } from '../utils/emphasis';
import {
  parseAxisLine,
  readAxisLine,
  rejectAxisOnEndLabels,
  rejectOldAxisLine,
  settleAxisSpec,
} from '../utils/axis-spec';
import {
  AXIS_FORMAT_PLANS,
  parseAxisBlock,
  resolveAxisFormats,
  type AxisFormats,
} from '../utils/axis-format';
import { parseNumberFormatLine } from '../utils/number-format';
import {
  parseTimelineEventLine,
  sourceHasTimes,
  type DatePrefixCtx,
} from '../timeline/parser';
import { parseRelativeDate } from '../timeline/relative';
import type { RelativeUnit } from '../gantt/relative-axis';
import { NOW_MARKER_LINE_RE, parseNowMarker } from '../utils/now-marker';
import {
  parseDateToken,
  makeYearContext,
  resolveTokenYear,
  toInternal,
  type DateOrder,
  type DateToken,
} from '../utils/date';
import {
  DEFAULT_CLOUD_OPTIONS,
  type ParsedVisualization,
  type QuadrantLabel,
  type VennOverlap,
  type WordCloudWord,
  type ParsedVizFull,
} from './types';
import { ownValue } from '../utils/own-key';

const allChartTypeIds: readonly string[] = chartTypes.map((c) => c.id);

/** The numeric axes slope has (#1830). */
const SLOPE_AXES: ReadonlySet<'x' | 'y'> = new Set(['y']);

/**
 * Parses D3 chart text format into structured data. Returns the discriminated
 * {@link ParsedVisualization} union; internally the single state machine fills a
 * fat {@link ParsedVizFull} accumulator, which is a structural superset of every
 * variant, so the narrowing is sound and runtime-identical.
 */
/** Tag treatments a timeline event draws (#2965). */
const TIMELINE_TREATMENTS = treatmentRules(
  'timeline',
  ['bold', 'faded', 'struck', 'dashed'],
  {}
);

export function parseVisualization(
  content: string,
  palette?: PaletteColors
): ParsedVisualization {
  return parseVisualizationFull(content, palette) as ParsedVisualization;
}

function parseVisualizationFull(
  content: string,
  palette?: PaletteColors
): ParsedVizFull {
  const result: ParsedVizFull = {
    type: null,
    title: null,
    titleLineNumber: null,
    orientation: 'horizontal',
    periods: [],
    data: [],
    words: [],
    cloudOptions: { ...DEFAULT_CLOUD_OPTIONS },
    links: [],
    arcOrder: 'appearance',
    arcNodeGroups: [],
    timelineEvents: [],
    timelineGroups: [],
    timelineEras: [],
    timelineMarkers: [],
    timelineNowMarker: null,
    timelineRelativeUnit: null,
    timelineTagGroups: [],
    timelineSort: null,
    timelineScale: true,
    vennSets: [],
    vennOverlaps: [],
    quadrantLabels: {
      topRight: null,
      topLeft: null,
      bottomLeft: null,
      bottomRight: null,
    },
    quadrantPoints: [],
    quadrantXAxis: null,
    quadrantXAxisLineNumber: null,
    quadrantYAxis: null,
    quadrantYAxisLineNumber: null,
    quadrantTitleLineNumber: null,
    diagnostics: [],
    error: null,
  };

  const fail = (line: number, message: string): ParsedVizFull => {
    const diag = makeDgmoError(line, message);
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
    return result;
  };

  const warn = (line: number, message: string): void => {
    result.diagnostics.push(makeDgmoError(line, message, 'warning'));
  };

  // A line the chart type cannot read as anything: E_UNRECOGNIZED_LINE (#3420).
  const unreadable = (
    line: number,
    text: string,
    opts: Parameters<typeof unrecognizedLine>[2]
  ): void => {
    const diag = unrecognizedLine(line, text, opts);
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  // Wordcloud's `rotate` and `max`. A bad value used to be dropped without a
  // word (#2503); it still falls back to the default, now with a warning.
  // Other visualization types read these lines silently, as before.
  const readCloudRotate = (raw: string, line: number): void => {
    const v = raw.trim().toLowerCase();
    if (v === 'none' || v === 'mixed' || v === 'angled') {
      result.cloudOptions.rotate = v;
    } else if (result.type === 'wordcloud') {
      const hint = suggest(v, ['none', 'mixed', 'angled']);
      warn(
        line,
        `Unknown rotate '${raw.trim()}' — use 'none', 'mixed' or 'angled'.${hint ? ` ${hint}` : ''}`
      );
    }
  };
  const readCloudMax = (raw: string, line: number): void => {
    const v = parseInt(raw.trim(), 10);
    if (!isNaN(v) && v > 0) {
      result.cloudOptions.max = v;
    } else if (result.type === 'wordcloud') {
      warn(
        line,
        `max must be a whole number above 0, got '${raw.trim()}'. All words are shown.`
      );
    }
  };

  // Wordcloud's `size <min> <max>`: two whole numbers, space-separated like
  // every other option, min below max. Any other form used to be dropped
  // without a word (#3210); it is now an error and the default range stays.
  const readCloudSize = (raw: string, line: number): void => {
    const v = raw.trim();
    const parts = v.split(/\s+/);
    const nums = parts.map((p) => (/^\d+$/.test(p) ? parseInt(p, 10) : NaN));
    if (
      nums.length === 2 &&
      nums.every((n) => !isNaN(n) && n > 0) &&
      // In-bounds by length === 2 check.
      nums[0]! < nums[1]!
    ) {
      result.cloudOptions.minSize = nums[0]!;
      result.cloudOptions.maxSize = nums[1]!;
    } else if (result.type === 'wordcloud') {
      result.diagnostics.push(
        makeDgmoError(
          line,
          `word-size takes two whole numbers above 0, smallest first, separated by a space — like 'word-size 14 80'. Got '${v}'; the default word sizes are used.`
        )
      );
    }
  };

  if (!content?.trim()) {
    return fail(0, 'Empty content');
  }

  // The footnote block and its markdown body (#2093), before any line is
  // read — and before slope lifts the rows indented under its series.
  const raw = content.split('\n');
  takeFootnoteBlock(result, raw, result.diagnostics);
  // Slope's `note` and `highlight` sit indented under their series row
  // (#2078, #2080); lifted here, resolved at the end.
  const lifted = declaresType(raw, SLOPE_ONLY) ? liftAnchored(raw) : null;
  const lines = lifted ? lifted.lines : raw;

  // ── BL-121: timeline date directives + carry-forward year context ──
  // Pre-scanned so directives may precede or follow the dates they govern, and
  // a bare month-day derives its year (explicit → `year` → sibling carry-forward
  // + rollover → current). Harmless for non-timeline types (no date lines).
  let tlDateOrder: DateOrder = 'mdy';
  let tlNoCurrentYear = false;
  let tlDirectiveYear: number | null = null;
  for (const raw of lines) {
    const t = raw.trim();
    if (t === 'no-current-year') tlNoCurrentYear = true;
    else if (t === 'date-order dmy') tlDateOrder = 'dmy';
    else if (t === 'date-order mdy') tlDateOrder = 'mdy';
    else {
      const ym = t.match(/^year\s+(\d{1,4})$/);
      if (ym) tlDirectiveYear = parseInt(ym[1]!, 10);
    }
  }
  let tlPrescan: number | null = null;
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    const p = parseDateToken(t, { dateOrder: tlDateOrder });
    if (p?.token.year != null && !p.token.isNow) {
      tlPrescan = p.token.sign * p.token.year;
      break;
    }
  }
  const tlYearCtx = makeYearContext({
    order: tlDateOrder,
    directiveYear: tlDirectiveYear,
    prescanYear: tlPrescan,
    noCurrentYear: tlNoCurrentYear,
  });
  const tlHasTimes = sourceHasTimes(content);
  const tlDateCtx: DatePrefixCtx = {
    order: tlDateOrder,
    resolve: (tok) => resolveTokenYear(tok, tlYearCtx),
    nowHasTime: tlHasTimes,
    relative: true,
  };
  const isTlDateDirective = (t: string): boolean =>
    t === 'no-current-year' ||
    t === 'date-order dmy' ||
    t === 'date-order mdy' ||
    /^year\s+\d{1,4}$/.test(t);

  // ── BL-121: liberal era/marker dates ──
  // Eras/markers accept the same liberal grammar as events, but resolve against
  // a fixed base year (directive → first explicit-year date → current) rather
  // than joining the events' mutating carry-forward chain — an era band is not a
  // chronological row in that sequence.
  const tlBaseYear = tlDirectiveYear ?? tlPrescan;
  const tlCurrentYear = new Date().getFullYear();
  const tlResolveYear = (tok: DateToken): string | null => {
    if (tok.year != null) return toInternal(tok, tok.year);
    if (tlBaseYear == null && tlNoCurrentYear) return null;
    return toInternal(tok, tlBaseYear ?? tlCurrentYear);
  };
  const TL_TRAILING_COLOR =
    /(?<!\s)\s+(red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white)\s*$/;
  const splitTrailingColor = (
    s: string,
    lineNumber: number
  ): { label: string; color: string | null } => {
    const m = s.match(TL_TRAILING_COLOR);
    if (!m) peelTrailingColorName(s.trim(), result.diagnostics, lineNumber);
    return m
      ? { label: s.slice(0, m.index).trim(), color: m[1]!.toLowerCase() }
      : { label: s.trim(), color: null };
  };
  // `Week N` / `Month N` / `Quarter N` (#3275): the first one names the unit
  // the axis counts in, and every item written with one is kept by that rule.
  const tlRelative: TimelineRelative = {
    unit: null,
    events: new Set(),
    eras: new Set(),
    markers: new Set(),
    calendarEvents: [],
    calendarEras: new Set(),
    calendarMarkers: new Set(),
  };
  const tlLeadingDate = (
    s: string
  ): { iso: string; rest: string; unit?: RelativeUnit } | null => {
    const rel = parseRelativeDate(s);
    if (rel) {
      tlRelative.unit ??= rel.unit;
      return { iso: rel.date, rest: s.slice(rel.consumed), unit: rel.unit };
    }
    const res = parseDateToken(s, {
      dateOrder: tlDateOrder,
      nowHasTime: tlHasTimes,
    });
    if (
      !res ||
      res.consumed === 0 ||
      res.token.invalidTime ||
      res.token.invalidDate
    )
      return null;
    const iso = tlResolveYear(res.token);
    return iso == null ? null : { iso, rest: s.slice(res.consumed) };
  };
  // `era <from> -> <to> [label] [color]` — each end a date or the name of an
  // event or `[Lane]`, resolved once every event is read, so the band follows
  // the event (§15.3, #2405). False when the body is not an era range.
  const tlEraRefs = new Map<
    TimelineEra,
    { startRef?: string; endRef?: string }
  >();
  const tlEra = (body: string, lineNumber: number): boolean => {
    const split = splitEraArrow(body);
    if (!split?.left || !split.right) return false;
    const tail = splitTrailingColor(split.right, lineNumber);
    const ls = tlLeadingDate(split.left);
    const startDate = ls && !ls.rest.trim() ? ls.iso : '';
    const le = tlLeadingDate(tail.label);
    const endDate = le ? le.iso : '';
    // A word date (`May`) could also be an event's name; the name wins.
    // `Week N` is never a name (#3275).
    const startRef =
      !startDate || (!ls?.unit && /^[^\d-]/.test(split.left))
        ? split.left
        : undefined;
    const endRef =
      !le || (!le.unit && /^[^\d-]/.test(tail.label)) ? tail.label : undefined;
    const label = le ? le.rest.trim() : '';
    if (!startRef && !endRef && !label) return false;
    const era: TimelineEra = {
      startDate,
      endDate,
      label: peelQuotedName(label),
      color: tail.color
        ? (resolveColorWithDiagnostic(
            tail.color,
            lineNumber,
            result.diagnostics,
            palette
          ) ?? null)
        : null,
      lineNumber,
    };
    result.timelineEras.push(era);
    const startUnit = startDate ? ls?.unit : undefined;
    if (startUnit || le?.unit) tlRelative.eras.add(era);
    if (
      (startDate && !startUnit && startRef === undefined) ||
      (le && !le.unit && endRef === undefined)
    ) {
      tlRelative.calendarEras.add(era);
    }
    if (startRef !== undefined || endRef !== undefined) {
      tlEraRefs.set(era, {
        ...(startRef !== undefined && { startRef }),
        ...(endRef !== undefined && { endRef }),
      });
    }
    return true;
  };

  // `marker <date | event | [Lane]> [label] [color]`. A named marker sits at
  // the element's start once every event is read (§15.4, #2407).
  const tlMarkerRefs = new Map<TimelineMarker, string>();
  const tlMarker = (body: string, lineNumber: number): boolean => {
    const tail = splitTrailingColor(body, lineNumber);
    if (!tail.label) return false;
    const d = tlLeadingDate(tail.label);
    // A word date (`May`) could also be an event's name; the name wins.
    // `Week N` is never a name (#3275).
    const ref =
      !d || (!d.unit && /^[^\d-]/.test(tail.label)) ? tail.label : undefined;
    const label = d ? d.rest.trim() : '';
    if (!ref && !label) return false;
    const marker: TimelineMarker = {
      date: d ? d.iso : '',
      label: peelQuotedName(label),
      color: tail.color
        ? (resolveColorWithDiagnostic(
            tail.color,
            lineNumber,
            result.diagnostics,
            palette
          ) ?? null)
        : null,
      lineNumber,
    };
    result.timelineMarkers.push(marker);
    if (d?.unit) tlRelative.markers.add(marker);
    else if (d && ref === undefined) tlRelative.calendarMarkers.add(marker);
    if (ref !== undefined) tlMarkerRefs.set(marker, ref);
    return true;
  };

  const freeformLines: string[] = [];
  let currentArcGroup: string | null = null;
  let currentTimelineGroup: string | null = null;
  let currentTimelineGroupMeta: Record<string, string> = {};
  let currentTimelineTagGroup: Writable<TagGroup> | null = null;
  let inTimelineEraBlock = false;
  let timelineEraBlockIndent = 0;
  let inTimelineMarkerBlock = false;
  let timelineMarkerBlockIndent = 0;
  let inSlopePeriodBlock = false;
  // The slope y-axis block (#2116), folded into `numberFormat` at the end.
  const slopeAxis: { axisFormats?: AxisFormats } = {};
  const slopeAnnotations: RawAnnotation[] = [];
  const timelineAliasMap = new Map<string, string>();
  const VALID_D3_TYPES = new Set([
    'slope',
    'wordcloud',
    'arc',
    'timeline',
    'venn',
    'quadrant',
    'sequence',
  ]);
  let firstLineParsed = false;
  // Event after event with gantt's dependency arrow (#3278): set when the
  // source has an arrow line, and read only once the chart is a timeline.
  const tlArrow = sourceUsesArrows(lines) ? new ArrowChart(lines) : null;
  // Dated events' `as` aliases (§2A.7). Gantt polices the ones it is handed
  // (chain roots, undated tasks); this registry covers every dated event.
  const tlEventAliases = new AliasRegistry();
  const tlArrowParents = tlArrow ? arrowParents(lines) : new Set<number>();
  let timelineActiveTagLine = 0;

  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const rawLine = lines[i]!;
    const line = rawLine.trim();
    const indent = measureIndent(rawLine);
    const lineNumber = i + 1;

    // Skip empty lines
    if (!line) continue;

    // Skip comments
    if (line.startsWith('//')) continue;

    // First non-empty, non-comment line: chart type + optional title
    if (!firstLineParsed) {
      firstLineParsed = true;
      const firstLineResult = parseFirstLine(line);
      if (firstLineResult && VALID_D3_TYPES.has(firstLineResult.chartType)) {
        result.type = firstLineResult.chartType as ParsedVisualization['type'];
        if (firstLineResult.title) {
          result.title = firstLineResult.title;
          result.titleLineNumber = lineNumber;
        }
        if (result.type === 'timeline') tlArrow?.declare(i);
        continue;
      }
      // Not a bare chart type — fall through to normal parsing
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    // A column-1 line closes every open block, as any other directive does.
    if (
      indent === 0 &&
      parseChartFrameLine(result, line, lineNumber, result.diagnostics)
    ) {
      currentArcGroup = null;
      currentTimelineGroup = null;
      currentTimelineGroupMeta = {};
      currentTimelineTagGroup = null;
      inTimelineEraBlock = false;
      inTimelineMarkerBlock = false;
      inSlopePeriodBlock = false;
      continue;
    }

    // §1.11 emphasis (#1829): `highlight A, B` on slope keeps the named series
    // and recedes the rest. Column 1, lowercase, like the frame lines above, so
    // a series named `Highlight Reel` stays data. `dim` is not adopted here.
    // Number format on slope (#1831) and arc (#3495): `format …`, `unit …`,
    // `locale …`.
    if (
      (result.type === 'slope' || result.type === 'arc') &&
      indent === 0 &&
      parseNumberFormatLine(line, lineNumber, result, result.diagnostics)
    ) {
      inSlopePeriodBlock = false;
      continue;
    }

    // The axis line on slope (decision #60): `y-axis 0..100 log` sets the
    // vertical range, so two slope charts can share one scale.
    if (
      result.type === 'slope' &&
      indent === 0 &&
      parseAxisLine(
        line,
        lineNumber,
        (result.axes ??= {}),
        SLOPE_AXES,
        result.diagnostics
      )
    ) {
      inSlopePeriodBlock = false;
      const axis = readAxisLine(line)?.axis;
      if (axis)
        i = parseAxisBlock(
          lines,
          i,
          axis,
          slopeAxis,
          AXIS_FORMAT_PLANS['slope'],
          result.diagnostics
        );
      continue;
    }

    // Annotations and notes on slope (#2039), column 1.
    if (result.type === 'slope' && indent === 0) {
      const annotation = parseAnnotationLine(
        line,
        lineNumber,
        result.diagnostics,
        palette
      );
      const malformed = annotation ? null : malformedAnnotation(line);
      if (annotation || malformed) {
        if (annotation) slopeAnnotations.push(annotation);
        else warn(lineNumber, malformed!);
        inSlopePeriodBlock = false;
        continue;
      }
      const noteLine = parseChartNoteLine(
        lines,
        i,
        0,
        result.diagnostics,
        palette
      );
      if (noteLine) {
        // The old top-level form (#2078): a note sits under its series row.
        result.diagnostics.push(
          topLevelMoved(
            'note',
            noteLine.note.text.split('\n')[0] ?? '',
            lineNumber,
            noteLine.note.series ?? (noteLine.note.target || '<series>')
          )
        );
        i = noteLine.lastIndex;
        inSlopePeriodBlock = false;
        continue;
      }
      if (line === 'no-notes') {
        result.noNotes = true;
        inSlopePeriodBlock = false;
        continue;
      }
      // `rank` (#1854): the values are positions, drawn as a bump chart.
      if (line === 'rank') {
        result.rank = true;
        inSlopePeriodBlock = false;
        continue;
      }
    }

    if (result.type === 'slope' && indent === 0 && /^highlight\s/.test(line)) {
      const directive = parseEmphasisDirective(line, lineNumber);
      if (directive) {
        // The old top-level form (#2080): it sits under its series row now.
        result.diagnostics.push(
          topLevelMoved('highlight', '', lineNumber, directive.names[0]!)
        );
        inSlopePeriodBlock = false;
        continue;
      }
    }

    // Timeline tag group heading: `tag Name [alias X]`
    if (result.type === 'timeline' && indent === 0) {
      if (isTlDateDirective(line)) {
        continue; // BL-121 date directive — consumed in the pre-scan above
      }
      const tagBlockMatch = matchTagBlockHeading(line);
      if (tagBlockMatch) {
        const newGroup: Writable<TagGroup> = {
          name: tagBlockMatch.name,
          ...(tagBlockMatch.alias !== undefined && {
            alias: tagBlockMatch.alias,
          }),
          entries: [],
          lineNumber,
        };
        currentTimelineTagGroup = newGroup;
        if (tagBlockMatch.alias) {
          timelineAliasMap.set(
            tagBlockMatch.alias.toLowerCase(),
            tagAttrKey(tagBlockMatch.name)
          );
        } else {
          timelineAliasMap.set(
            tagAttrKey(tagBlockMatch.name),
            tagAttrKey(tagBlockMatch.name)
          );
        }
        result.timelineTagGroups.push(newGroup);
        tlArrow?.copy(i, rawLine);
        continue;
      }
    }

    // Timeline tag group entries (indented under tag heading)
    if (currentTimelineTagGroup && indent > 0) {
      const { text: entryText, isDefault } = stripDefaultModifier(line);
      const { label: colorless, color } = extractColor(
        entryText,
        palette,
        result.diagnostics,
        lineNumber
      );
      const { label, treatments } = peelTagTreatments(
        colorless,
        TIMELINE_TREATMENTS.accepted,
        TIMELINE_TREATMENTS.refusal,
        result.diagnostics,
        lineNumber
      );
      if (color) {
        if (isDefault) {
          currentTimelineTagGroup.defaultValue = label;
        } else if (currentTimelineTagGroup.entries.length === 0) {
          currentTimelineTagGroup.defaultValue = label;
        }
        currentTimelineTagGroup.entries.push({
          value: label,
          color,
          ...(treatments.length > 0 && { treatments }),
          lineNumber,
        });
        tlArrow?.copy(i, rawLine);
        continue;
      }
    }

    // End tag group on non-indented line
    if (currentTimelineTagGroup && indent === 0) {
      currentTimelineTagGroup = null;
    }

    // [Group] container headers for arc / timeline (§1.5 trailing-token):
    //   `[Group]`           — no color
    //   `[Group] color`     — trailing-token color (recognized palette word)
    //   `[Group] key: value`  — timeline group metadata
    if (result.type === 'timeline') {
      const tlGroupMatch = line.match(/^\[(.+?)\]\s*(.*?)(?<!\s)\s*$/);
      if (tlGroupMatch) {
        const name = tlGroupMatch[1]!.trim();
        // Bare `collapsed` fold marker (#1741) — peeled before the colour /
        // metadata tail so `[Alpha] blue collapsed` keeps its colour.
        const lanePeel = peelTrailingCollapsedFlag(tlGroupMatch[2] ?? '');
        const trailing = lanePeel.rest;
        const collapsed = lanePeel.collapsed;
        let color: string | null = null;
        let groupMeta: Record<string, string> = {};

        if (trailing) {
          const { label: peeled, colorName } = peelTrailingColorName(
            ' ' + trailing,
            result.diagnostics,
            lineNumber
          );
          if (colorName && peeled.trim() === '') {
            color =
              resolveColorWithDiagnostic(
                colorName,
                lineNumber,
                result.diagnostics,
                palette
              ) ?? null;
          } else {
            const tlRegistry = withTagAliases(
              TIMELINE_REGISTRY,
              new Set([
                ...timelineAliasMap.keys(),
                ...timelineAliasMap.values(),
              ])
            );
            const split = splitNameAndMeta(
              trailing,
              tlRegistry,
              timelineAliasMap
            );
            // A lane line has no name in its tail, so a key left there warns.
            warnUnknownMetaKeys(
              split.meta,
              tlRegistry,
              (msg, code) =>
                result.diagnostics.push(
                  makeDgmoError(lineNumber, msg, 'warning', code)
                ),
              split.name
            );
            if (split.color) {
              color =
                resolveColorWithDiagnostic(
                  split.color,
                  lineNumber,
                  result.diagnostics,
                  palette
                ) ?? null;
            }
            groupMeta = { ...split.meta };
            if (groupMeta['color']) {
              color =
                resolveColorWithDiagnostic(
                  groupMeta['color'],
                  lineNumber,
                  result.diagnostics,
                  palette
                ) ?? null;
              delete groupMeta['color'];
            }
          }
        }

        // The removed `collapsed: <val>` metadata (#3430, #3431) warns, folds
        // nothing, and is dropped so the lane's events do not inherit it.
        if (groupMeta['collapsed'] !== undefined) {
          result.diagnostics.push(
            removedCollapsedWarning(groupMeta['collapsed'], lineNumber)
          );
          delete groupMeta['collapsed'];
        }

        result.timelineGroups.push({
          name,
          color,
          metadata: groupMeta,
          lineNumber,
          ...(collapsed && { collapsed: true }),
        });
        currentTimelineGroup = name;
        currentTimelineGroupMeta = groupMeta;
        tlArrow?.group(i, name);
        continue;
      }
    }

    // [Group] for arc: the word after the bracket is its colour slot, so a
    // bad colour there warns (#3422) rather than leaving the line unread.
    const groupMatch = line.match(
      result.type === 'arc'
        ? /^\[(.+?)\](?:\s+(\S+))?\s*$/
        : /^\[(.+?)\](?:\s+(red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white))?\s*$/
    );
    if (groupMatch) {
      if (result.type === 'arc') {
        const name = groupMatch[1]!.trim();
        const color = groupMatch[2]
          ? (resolveColorWithDiagnostic(
              groupMatch[2].trim(),
              lineNumber,
              result.diagnostics,
              palette
            ) ?? null)
          : null;
        result.arcNodeGroups.push({ name, nodes: [], color, lineNumber });
        currentArcGroup = name;
      }
      continue;
    }

    // Reject legacy ## group syntax
    if (
      /^#{2,}\s+/.test(line) &&
      (result.type === 'arc' || result.type === 'timeline')
    ) {
      const name = line
        .replace(/^#{2,}\s+/, '')
        .replace(/(?<!\s)\s*\([^)]*\)\s*$/, '')
        .trim();
      result.diagnostics.push(
        makeDgmoError(
          lineNumber,
          `'## ${name}' is no longer supported. Use '[${name}]' instead`,
          'warning'
        )
      );
      continue;
    }

    // Clear group context on un-indented lines (except [Group] already handled above)
    if (indent === 0) {
      currentArcGroup = null;
      currentTimelineGroup = null;
      currentTimelineGroupMeta = {};
    }

    // Arc link line (§1.5 trailing-token):
    //   `source -> target [color] [weight]` — color before weight
    if (result.type === 'arc') {
      // The colour after the weight (`A -> C 8 red`) used to make a target
      // named `C 8 red` in silence (#3445). It is the error, as on sankey.
      // `(?!\s)` after the arrow: without it a long space run there is O(n²).
      const late = line.match(
        /^(.+?)(?<!\s)\s*->\s*(?!\s)(.+?)(?<!\s)\s+([+\-−]?[\d,_]+(?:\.[\d]+)?)\s+(red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white)$/
      );
      if (late) {
        const [, src, tgt, weight, color] = late;
        unreadable(lineNumber, line, {
          expected: "A link's colour goes before its weight.",
          suggestion: `${src} -> ${tgt} ${color} ${weight}`,
        });
        continue;
      }
      const linkMatch = line.match(
        /^(.+?)(?<!\s)\s*->\s*(.+?)(?:(?<!\s)\s+(red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white))?(?:(?<!\s)\s+([+\-−]?[\d,_]+(?:\.[\d]+)?))?$/
      );
      if (linkMatch) {
        // Capture groups 1 and 2 are guaranteed by the regex match.
        const source = linkMatch[1]!.trim();
        const target = linkMatch[2]!.trim();
        if (source.endsWith(':') || target.endsWith(':')) {
          result.diagnostics.push(
            makeDgmoError(
              lineNumber,
              `Trailing colon is not valid in arc edges — write '${source.replace(/:$/, '')} -> ${target.replace(/:$/, '')}' instead`
            )
          );
          continue;
        }
        const weightSymbol = linkMatch[4]
          ? null
          : numberSymbolHint(target.split(/\s+/).pop() ?? '');
        if (weightSymbol) {
          result.diagnostics.push(
            unrecognizedLine(lineNumber, line, { expected: weightSymbol })
          );
          continue;
        }
        const linkColor = linkMatch[3]
          ? (resolveColorWithDiagnostic(
              linkMatch[3].trim(),
              lineNumber,
              result.diagnostics,
              palette
            ) ?? null)
          : null;
        const arcValue = linkMatch[4]
          ? (parseNumberToken(linkMatch[4]) ?? NaN)
          : 1;
        // A link's ribbon weight encodes magnitude — negative has no visual.
        if (arcValue < 0) {
          result.diagnostics.push(
            emit(NEGATIVE_VALUE_DX, lineNumber, {
              value: arcValue,
              label: `${source} -> ${target}`,
              channel: 'arc link weights',
            })
          );
          continue;
        }
        result.links.push({
          source,
          target,
          value: arcValue,
          color: linkColor,
          lineNumber,
        });
        // Assign nodes to current group (first-appearance wins)
        if (currentArcGroup !== null) {
          const group = result.arcNodeGroups.find(
            (g) => g.name === currentArcGroup
          );
          if (group) {
            const allGrouped = new Set(
              result.arcNodeGroups.flatMap((g) => g.nodes)
            );
            if (!allGrouped.has(source)) group.nodes.push(source);
            if (!allGrouped.has(target)) group.nodes.push(target);
          }
        }
        continue;
      }
    }

    // Timeline era block entries (indented under bare `era`)
    if (result.type === 'timeline' && inTimelineEraBlock) {
      if (indent <= timelineEraBlockIndent) {
        inTimelineEraBlock = false;
        // fall through to process this line normally
      } else {
        if (line.startsWith('//')) continue;
        // Timeline era block entry (\u00a71.5 trailing-token, \u00a7 BL-121 liberal date):
        //   `<start> -> <end> Label`           (no color)
        //   `<start> -> <end> Label color`     (trailing color word)
        if (!tlEra(line, lineNumber)) {
          warn(
            lineNumber,
            `Unrecognized era entry: "${line}" — use '<start> -> <end> Label [color]', where each end is a date or an event or [Lane] name (e.g. '1716 -> 1717 Reign').`
          );
        }
        continue;
      }
    }

    // Timeline marker block entries (indented under bare `marker`)
    if (result.type === 'timeline' && inTimelineMarkerBlock) {
      if (indent <= timelineMarkerBlockIndent) {
        inTimelineMarkerBlock = false;
        // fall through to process this line normally
      } else {
        if (line.startsWith('//')) continue;
        // Timeline marker block entry (§1.5 trailing-token, § BL-121 liberal date).
        if (!tlMarker(line, lineNumber)) {
          warn(
            lineNumber,
            `Unrecognized marker entry: "${line}" — use '<date or event name> Label [color]' (e.g. '1776 Independence').`
          );
        }
        continue;
      }
    }

    // Timeline era/marker block starters and inline forms
    if (result.type === 'timeline') {
      // `now-marker <value> [caption] [color]` (§2B, #2816). Last one wins.
      const nowLine = line.match(NOW_MARKER_LINE_RE);
      if (nowLine) {
        result.timelineNowMarker =
          parseNowMarker(nowLine[1] ?? '', lineNumber, result.diagnostics, {
            dateOrder: tlDateOrder,
            year: tlBaseYear,
          }) ?? result.timelineNowMarker;
        continue;
      }

      // Bare `era` keyword starts a block
      if (line === 'era') {
        inTimelineEraBlock = true;
        timelineEraBlockIndent = indent;
        continue;
      }

      // Bare `marker` keyword starts a block
      if (line === 'marker') {
        inTimelineMarkerBlock = true;
        timelineMarkerBlockIndent = indent;
        continue;
      }

      // Timeline era lines, inline (\u00a71.5 trailing-token, \u00a7 BL-121 liberal date):
      //   `era <start> -> <end> Label`        \u2014 no color
      //   `era <start> -> <end> Label color`  \u2014 trailing-token color
      const eraInline = line.match(/^era\s+(.+)$/);
      if (eraInline && tlEra(eraInline[1]!, lineNumber)) continue;

      // Timeline marker lines, inline (§1.5 trailing-token, § BL-121 liberal date):
      //   `marker <date> Label`        — no color
      //   `marker <date> Label color`  — trailing-token color
      const markerInline = line.match(/^marker\s+(.+)$/);
      if (markerInline && tlMarker(markerInline[1]!, lineNumber)) continue;
    }

    // Timeline sort directive: `sort time | group`. The removed
    // `sort tag:X` (#3430) names `lane-by X`.
    if (result.type === 'timeline') {
      const sortMatch = line.match(/^sort\s+(time|group|tag\b.*)$/);
      if (sortMatch) {
        const kind = sortMatch[1]!.toLowerCase();
        if (kind === 'time') result.timelineSort = 'time';
        else if (kind === 'group') result.timelineSort = 'group';
        else
          result.diagnostics.push(
            removedSpellingWarning(line, lineNumber, {
              suggestion: removedSortSuggestion(sortMatch[1]!),
            })
          );
        continue;
      }
    }

    // Timeline display directives (§15.6, space-separated, no colon):
    //   no-scale         — drop the date axis/scale
    //   active-tag <X>   — authored active tag group / `none` / value-ramp label
    if (result.type === 'timeline') {
      const lower = line;
      if (lower === 'no-scale') {
        result.timelineScale = false;
        continue;
      }
      // `swimlanes` was read and never drawn; removed (#3476).
      if (lower === 'swimlanes') {
        result.diagnostics.push(
          removedSpellingWarning(line, lineNumber, {
            detail:
              "Delete it: [Group] headers already draw as rows; 'lane-by <tag group>' slices by a tag.",
          })
        );
        continue;
      }
      // `lane-by <group>`: the swimlane-axis directive (view-state).
      // `swimlane` is a chart type, hence the `lane-by` keyword.
      const laneByMatch = line.match(/^lane-by\s+(.+)$/);
      if (laneByMatch) {
        result.timelineSort = 'tag';
        result.timelineDefaultSwimlaneTG = laneByMatch[1]!.trim();
        continue;
      }
      const activeTagMatch = line.match(/^active-tag\s+(.+)$/);
      if (activeTagMatch) {
        result.timelineActiveTag = activeTagMatch[1]!.trim();
        timelineActiveTagLine = lineNumber;
        continue;
      }
    }

    // Timeline event lines: date-first syntax
    if (result.type === 'timeline') {
      // An arrow line belongs to gantt's scheduler (#3278).
      if (tlArrow && isArrowLine(rawLine)) {
        tlArrow.task(
          i,
          rawLine,
          currentTimelineGroup,
          currentTimelineGroupMeta
        );
        continue;
      }
      const tlRegistry = withTagAliases(
        TIMELINE_REGISTRY,
        new Set([...timelineAliasMap.keys(), ...timelineAliasMap.values()])
      );

      const eventResult = parseTimelineEventLine(
        line,
        lineNumber,
        currentTimelineGroup,
        currentTimelineGroupMeta,
        timelineAliasMap,
        tlRegistry,
        tlDateCtx
      );

      if (eventResult) {
        result.diagnostics.push(...eventResult.diagnostics);
        if (eventResult.event) {
          result.timelineEvents.push(eventResult.event);
          if (eventResult.alias !== undefined) {
            tlEventAliases.declare(
              eventResult.alias,
              eventResult.event.label,
              lineNumber
            );
          }
          tlEventAliases.noteCanonical(eventResult.event.label, lineNumber);
          if (eventResult.unit) {
            tlRelative.unit ??= eventResult.unit;
            tlRelative.events.add(eventResult.event);
          } else {
            tlRelative.calendarEvents.push({
              event: eventResult.event,
              index: i,
            });
          }
          // A dated event with arrows under it starts a chain.
          if (tlArrow && tlArrowParents.has(i)) {
            tlArrow.datedRoot(
              i,
              rawLine,
              eventResult.event,
              eventResult.aliasedLabel
            );
          }
        }
        continue;
      }

      // Undated name line in a chart that uses arrows: a gantt task, its
      // trailing duration the length (Q7). Without arrows it is no event.
      if (
        tlArrow &&
        !line.startsWith('[') &&
        !/^(era|marker|now-marker|tag|sort|active-tag|no-scale|no-legend|no-title|lane-by|fill-tint|fill-solid|fill-outline)\b/.test(
          line
        )
      ) {
        tlArrow.task(
          i,
          rawLine,
          currentTimelineGroup,
          currentTimelineGroupMeta
        );
        continue;
      }

      // Bare name with no date prefix (not a keyword). The §1.9 fill-family
      // tokens are cross-chart bare keywords — let them fall through to the
      // shared bare-keyword block below (same carve-out venn makes).
      if (
        !/^(era|marker|now-marker|tag|sort|active-tag|no-scale|no-legend|no-title|lane-by|fill-tint|fill-solid|fill-outline)\b/.test(
          line
        ) &&
        !line.startsWith('[')
      ) {
        unreadable(lineNumber, line, {
          expected: `Expected a date at the start — e.g., '1718 ${line}'.`,
        });
        continue;
      }
    }

    // Venn diagram DSL
    if (result.type === 'venn') {
      // `size:` (#1992) is same-line metadata: cut it before anything else
      // so an overlap label or a set name never swallows it.
      let vennBody = line;
      let vennSize: number | null = null;
      const vennCut = cutUnionMetadata(line, VENN_REGISTRY);
      if (vennCut >= 0) {
        vennBody = line.substring(0, vennCut).trimEnd();
        const meta = parseMetadataRegion(
          line.substring(vennCut),
          new Map(),
          result.diagnostics,
          lineNumber
        );
        const rawSize = meta['size'];
        if (rawSize !== undefined) {
          const isOverlap = /\+/.test(vennBody);
          const num = parseNumberToken(rawSize) ?? NaN;
          if (Number.isFinite(num) && (isOverlap ? num >= 0 : num > 0)) {
            vennSize = num;
          } else {
            result.diagnostics.push(
              emit(VENN_DX.SIZE_INVALID, lineNumber, {
                value: rawSize,
                overlap: isOverlap,
              })
            );
          }
        }
      }
      // Skip cross-chart bare-keyword options so they don't get parsed as
      // a 4th set name (the bare-keyword block at line ~1132 runs AFTER
      // type-specific parsing).
      if (
        /^(fill-tint|fill-solid|fill-outline|no-name|no-value|no-percent|no-title)$/.test(
          line
        )
      ) {
        // Fall through to the bare-keyword block below.
      } else if (/^proportional$/.test(line)) {
        result.proportional = true;
        continue;
      } else if (/\+/.test(vennBody)) {
        // Build lookup of known set names and aliases for label extraction
        const knownSetRefs = new Set<string>();
        for (const s of result.vennSets) {
          knownSetRefs.add(s.name.toLowerCase());
          if (s.alias) knownSetRefs.add(s.alias.toLowerCase());
        }

        const segments = vennBody
          .split('+')
          .map((s) => s.trim())
          .filter(Boolean);
        if (segments.length >= 2) {
          // All segments except the last are pure set references
          const rawSets = segments.slice(0, -1);
          // In-bounds by length check (segments.length >= 2).
          const lastSeg = segments[segments.length - 1]!;

          // For the last segment, extract set reference and optional label.
          // Find where the set reference ends and label begins.
          // Try progressively shorter prefixes against known set names/aliases.
          const words = lastSeg.split(/\s+/);
          let matchLen = 0;
          // A candidate longer than the longest known name cannot match.
          let maxRefWords = 1;
          for (const ref of knownSetRefs)
            maxRefWords = Math.max(maxRefWords, ref.split(/\s+/).length);
          for (let w = Math.min(words.length, maxRefWords); w >= 1; w--) {
            const candidate = words.slice(0, w).join(' ');
            if (knownSetRefs.has(candidate.toLowerCase())) {
              matchLen = w;
              break;
            }
          }
          let lastSetRef: string;
          let label: string | null;
          if (matchLen > 0) {
            lastSetRef = words.slice(0, matchLen).join(' ');
            label =
              words.length > matchLen ? words.slice(matchLen).join(' ') : null;
          } else {
            // No known set matched — assume first word is the set ref, rest is label
            // words is non-empty (split always returns at least one).
            lastSetRef = words[0]!;
            label = words.length > 1 ? words.slice(1).join(' ') : null;
          }
          rawSets.push(lastSetRef);
          result.vennOverlaps.push({
            sets: rawSets,
            label,
            size: vennSize,
            lineNumber,
          });
          continue;
        }
      }

      // Set declaration (§1.5 universal trailing-token, §2A.2 modifier order):
      //   `Name` / `Name color` / `Name as <alias>` / `Name as <alias> color`
      // Color is the line-trailing token, peeled first; alias follows the name
      // via the `as` keyword. Only attempt set parsing if the line wasn't a
      // bare-keyword option (handled above).
      if (
        !/^(fill-tint|fill-solid|fill-outline|no-name|no-value|no-percent|no-title)$/.test(
          line
        )
      ) {
        // Peel a trailing color word from the whole line first so the
        // remaining text is `Name [alias <alias>]` / `Name [as <alias>]`.
        const { label: lineWithoutColor, colorName } = peelTrailingColorName(
          vennBody,
          result.diagnostics,
          lineNumber
        );
        let color: string | null = null;
        if (colorName) {
          color =
            resolveColorWithDiagnostic(
              colorName,
              lineNumber,
              result.diagnostics,
              palette
            ) ?? null;
        }

        const setDeclMatch = lineWithoutColor.match(
          /^(.+?)(?:(?<!\s)\s+as\s+([a-z][A-Za-z0-9_]{0,11}))?(?<!\s)\s*$/
        );
        if (setDeclMatch) {
          // Capture group 1 guaranteed by the regex match.
          const name = setDeclMatch[1]!.trim();
          const alias = setDeclMatch[2]?.trim() ?? null;
          // `Name(red) as sw`: the alias hid the brackets from the peel.
          if (alias && !colorName) {
            const d = invalidColorDiagnostic('', lineNumber, name);
            if (d) result.diagnostics.push(d);
          }
          result.vennSets.push({
            name,
            alias,
            color,
            size: vennSize,
            lineNumber,
          });
          continue;
        }
      }
    }

    // Quadrant-specific parsing
    if (result.type === 'quadrant') {
      if (rejectAxisOnEndLabels(line, lineNumber, result.diagnostics)) continue;
      if (rejectOldAxisLine(line, lineNumber, result.diagnostics)) continue;
      // x-labels Low, High  — or indented multi-line (#3460)
      const xAxisMatch = line.match(/^x-labels(?:\s+(.*))?$/);
      if (xAxisMatch) {
        // Capture group 1 guaranteed by the regex match.
        const val = (xAxisMatch[1] ?? '').trim();
        let parts: string[];
        if (val) {
          parts = val.split(',').map((s) => s.trim());
        } else {
          const collected = collectIndentedValues(lines, i);
          i = collected.newIndex;
          parts = collected.values;
        }
        if (parts.length >= 2) {
          // In-bounds by length check above.
          result.quadrantXAxis = [parts[0]!, parts[1]!];
          result.quadrantXAxisLineNumber = lineNumber;
        }
        continue;
      }

      // y-labels Low, High  — or indented multi-line
      const yAxisMatch = line.match(/^y-labels(?:\s+(.*))?$/);
      if (yAxisMatch) {
        // Capture group 1 guaranteed by the regex match.
        const val = (yAxisMatch[1] ?? '').trim();
        let parts: string[];
        if (val) {
          parts = val.split(',').map((s) => s.trim());
        } else {
          const collected = collectIndentedValues(lines, i);
          i = collected.newIndex;
          parts = collected.values;
        }
        if (parts.length >= 2) {
          // In-bounds by length check above.
          result.quadrantYAxis = [parts[0]!, parts[1]!];
          result.quadrantYAxisLineNumber = lineNumber;
        }
        continue;
      }

      // Quadrant position labels (§1.5 trailing-token):
      //   `top-right Label`        — no color
      //   `top-right Label color`  — trailing-token color (recognized palette word)
      const quadrantLabelRe =
        /^(top-right|top-left|bottom-left|bottom-right)\s+(.+)/i;
      const quadrantMatch = line.match(quadrantLabelRe);
      if (quadrantMatch) {
        // Capture groups 1-2 guaranteed by the regex match.
        const position = quadrantMatch[1]!.toLowerCase();
        const labelPart = quadrantMatch[2]!.trim();
        // Peel trailing recognized color word from the label.
        const { label: text, colorName } = peelTrailingColorName(
          labelPart,
          result.diagnostics,
          lineNumber
        );
        const color = colorName
          ? (resolveColorWithDiagnostic(
              colorName,
              lineNumber,
              result.diagnostics,
              palette
            ) ?? null)
          : null;
        const label: QuadrantLabel = { text, color, lineNumber };

        if (position === 'top-right') result.quadrantLabels.topRight = label;
        else if (position === 'top-left') result.quadrantLabels.topLeft = label;
        else if (position === 'bottom-left')
          result.quadrantLabels.bottomLeft = label;
        else if (position === 'bottom-right')
          result.quadrantLabels.bottomRight = label;
        continue;
      }

      // Data points: Label x, y  OR  Label x y
      const pointMatch = line.match(
        /^(.+?)(?<!\s)\s+([+\-−]?[0-9][0-9,_]*(?:\.[0-9]+)?)(\s*,\s*|\s+)([+\-−]?[0-9][0-9,_]*(?:\.[0-9]+)?)\s*$/
      );
      if (pointMatch) {
        // Capture groups 1-4 guaranteed by the regex match.
        const label = pointMatch[1]!.trim();
        // Skip if it looks like a quadrant position keyword
        const lowerLabel = label.toLowerCase();
        if (
          lowerLabel !== 'top-right' &&
          lowerLabel !== 'top-left' &&
          lowerLabel !== 'bottom-left' &&
          lowerLabel !== 'bottom-right'
        ) {
          const x = parseNumberToken(pointMatch[2]!) ?? NaN;
          const y = parseNumberToken(pointMatch[4]!) ?? NaN;
          result.quadrantPoints.push({
            label,
            x,
            y,
            lineNumber,
          });
        }
        continue;
      }
    }

    // ── Space-separated options (no colon) ──────────────────
    const spaceIdx = line.indexOf(' ');
    if (spaceIdx >= 0) {
      const firstToken = line.substring(0, spaceIdx);
      const restValue = line.substring(spaceIdx + 1).trim();

      if (
        firstToken === 'chart' &&
        VALID_D3_TYPES.has(restValue.toLowerCase())
      ) {
        result.type = restValue.toLowerCase() as ParsedVisualization['type'];
        continue;
      }

      if (firstToken === 'title') {
        // Removed (decision #48): the chart title is line 1. Error + ignore.
        result.diagnostics.push(emit(TITLE_DIRECTIVE_DX, lineNumber));
        continue;
      }

      if (firstToken === 'order') {
        const v = restValue.toLowerCase();
        if (v === 'name' || v === 'group' || v === 'degree') {
          result.arcOrder = v;
        }
        continue;
      }

      // `layout arc|chord` (#26): the same links as arcs on a line (default)
      // or as ribbons on a ring (#1856).
      if (firstToken === 'layout') {
        const v = restValue.toLowerCase();
        if (v === 'arc' || v === 'chord') result.layout = v;
        else if (result.type === 'arc') {
          const hint = suggest(v, ['arc', 'chord']);
          warn(
            lineNumber,
            `Unknown layout '${restValue}' — use 'arc' or 'chord'.${hint ? ` ${hint}` : ''}`
          );
        }
        continue;
      }

      if (firstToken === 'rotate') {
        readCloudRotate(restValue, lineNumber);
        continue;
      }

      // Word colour (#2768): the clock's `color-by` and the shared ramp line
      // `heat <Label> [low] [high]` (boxes-and-lines, treemap, calendar).
      if (result.type === 'wordcloud' && firstToken === 'color-by') {
        const v = restValue.toLowerCase();
        if (v === 'word' || v === 'none') {
          result.cloudOptions.colorBy = v;
        } else {
          const hint = suggest(v, ['word', 'none']);
          warn(
            lineNumber,
            `Unknown color-by '${restValue}' — use 'word' or 'none'.${hint ? ` ${hint}` : ''}`
          );
        }
        continue;
      }
      if (result.type === 'wordcloud' && firstToken === 'heat') {
        const { label, low, high } = peelRampColors(restValue);
        result.cloudOptions.heat = {
          label,
          ...(low !== undefined ? { low } : {}),
          ...(high !== undefined ? { high } : {}),
        };
        continue;
      }

      if (firstToken === 'max') {
        readCloudMax(restValue, lineNumber);
        continue;
      }

      if (firstToken === 'word-size') {
        readCloudSize(restValue, lineNumber);
        continue;
      }
    }

    // ── Bare-keyword no-* flags (show-everything default) ──────
    {
      const bareToken = line;
      if (bareToken === 'no-name') {
        result.noName = true;
        continue;
      }
      if (bareToken === 'no-value') {
        result.noValue = true;
        continue;
      }
      if (bareToken === 'no-percent') {
        result.noPercent = true;
        continue;
      }
      const fillFamily = fillModeFromToken(bareToken);
      if (fillFamily !== null) {
        if (fillFamily === 'tint') delete result.fillMode;
        else result.fillMode = fillFamily;
        continue;
      }
      if (bareToken === 'no-title') {
        result.noTitle = true;
        continue;
      }
      if (bareToken === 'no-legend') {
        result.noLegend = true;
        continue;
      }
      // Arc orientation (standard boolean form; default horizontal).
      if (bareToken === 'orientation-vertical') {
        if (result.type === 'arc') result.orientation = 'vertical';
        continue;
      }
      if (bareToken === 'orientation-horizontal') {
        if (result.type === 'arc') result.orientation = 'horizontal';
        continue;
      }
      // Silent-ignore unrecognized no-* flags (typos, future flags).
      if (bareToken.startsWith('no-')) {
        continue;
      }
    }

    // ── Slope chart: period directive + right-scan data rows ──
    if (result.type === 'slope') {
      // Period block: indented lines inside `period` block
      // (blank lines are pre-filtered at loop top, so only non-indented lines close the block)
      if (inSlopePeriodBlock) {
        if (indent > 0) {
          result.periods.push(line);
          continue;
        }
        // Non-indented line → close block, fall through to process normally
        inSlopePeriodBlock = false;
      }

      // Period directive: `period Label1 Label2` or bare `period` (block open)
      // Only accept before data rows start (F4: prevent keyword shadowing labels)
      if (result.data.length === 0) {
        const periodMatch = line.match(/^period\b(.*)$/);
        if (periodMatch) {
          if (result.periods.length > 0 && !inSlopePeriodBlock) {
            // F5: warn on duplicate period directives
            warn(
              lineNumber,
              `Duplicate 'period' directive — periods are already defined`
            );
          }
          // Capture group 1 guaranteed by the regex match.
          const rest = periodMatch[1]!.trim();
          if (rest) {
            // One-line: `period 1715 1725`
            const periodLabels = rest.split(/\s+/);
            result.periods.push(...periodLabels);
          } else {
            // Block open: bare `period`
            inSlopePeriodBlock = true;
          }
          continue;
        }
      }

      // Migration error: bare period line (old syntax — comma-separated, no keyword)
      // F1: Only fire when ALL comma-separated tokens are short (≤20 chars) and non-empty
      if (
        result.periods.length === 0 &&
        line.includes(',') &&
        !line.includes(':')
      ) {
        const tokens = line
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        const looksLikePeriods =
          tokens.length >= 2 && tokens.every((t) => t.length <= 20);
        if (looksLikePeriods) {
          return fail(
            lineNumber,
            `Period lines require the 'period' keyword — use 'period ${tokens.join(' ')}'`
          );
        }
      }

      // Migration error: old colon syntax in data rows
      // F2: Only fire when content after colon is predominantly numeric (old "Label: val1, val2" pattern)
      if (line.includes(':')) {
        const colonPos = line.indexOf(':');
        const afterColon = line.substring(colonPos + 1).trim();
        const numericTokens = afterColon
          .split(/[,\s]+/)
          .filter((v) => /^-?\d/.test(v));
        // Only trigger if most tokens after the colon are numeric (old data pattern)
        if (numericTokens.length >= 1) {
          const allTokens = afterColon.split(/[,\s]+/).filter(Boolean);
          if (numericTokens.length >= allTokens.length * 0.5) {
            const label = line.substring(0, colonPos).trim();
            return fail(
              lineNumber,
              `Colons are no longer used in slope data rows — use '${label} ${numericTokens.join(' ')}'`
            );
          }
        }
      }

      // Right-scan data row parsing (requires periods to be known)
      if (result.periods.length >= 2) {
        const P = result.periods.length;
        const tokens = line.split(/\s+/);
        const values: number[] = [];

        // Scan from right, capped at P values
        let rightIdx = tokens.length - 1;
        while (rightIdx >= 0 && values.length < P) {
          // In-bounds by while condition (rightIdx >= 0 && < tokens.length).
          const tok = tokens[rightIdx]!;
          const num = parseNumberToken(tok);
          if (num !== null) {
            values.unshift(num);
            rightIdx--;
          } else {
            break;
          }
        }

        if (values.length === 0) {
          // `North 40 50 red`: the colour goes before the values (#3497).
          unreadable(
            lineNumber,
            line,
            colorAfterValuesHint(line) ?? {
              expected:
                "Expected a data row ('Label value value', one number per period) or a known option.",
            }
          );
          continue;
        }

        if (values.length < P) {
          warn(
            lineNumber,
            `Data row has ${values.length} numeric value(s) but ${P} period(s) are defined — expected ${P} values` +
              (numberSymbolHint(tokens[rightIdx] ?? '')
                ? `. ${numberSymbolHint(tokens[rightIdx] ?? '')}`
                : '')
          );
          continue;
        }

        // Remaining left tokens = label
        const labelTokens = tokens.slice(0, rightIdx + 1);
        const joinedLabel = labelTokens.join(' ');

        if (!joinedLabel) {
          warn(
            lineNumber,
            `Data row has no label — add a label before the numeric values`
          );
          continue;
        }

        // Color annotation (§1.5 trailing-token): `Label color` → split.
        const { label: labelPart, colorName: colorWord } =
          peelTrailingColorName(joinedLabel, result.diagnostics, lineNumber);
        const colorPart = colorWord
          ? (resolveColorWithDiagnostic(
              colorWord,
              lineNumber,
              result.diagnostics,
              palette
            ) ?? null)
          : null;

        if (!labelPart) {
          warn(
            lineNumber,
            `Data row has no label — add a label before the numeric values`
          );
          continue;
        }

        // F3: Warn on purely numeric labels — likely a mistake
        if (/^\d[\d,.]*$/.test(labelPart)) {
          warn(
            lineNumber,
            `Label '${labelPart}' looks numeric — this may indicate too many values or a missing label`
          );
        }

        result.data.push({
          label: labelPart,
          values,
          color: colorPart,
          lineNumber,
        });
        continue;
      }

      // If we get here in a slope chart, it's an unrecognized line
      if (firstLineParsed) {
        unreadable(lineNumber, line, {
          expected:
            "Expected a data row ('Label value value', one number per period) or a known option.",
        });
      }
      continue;
    }

    // ── Colon-separated metadata / options (legacy + data lines) ──
    const colonIndex = line.indexOf(':');

    if (colonIndex !== -1) {
      const rawKey = line.substring(0, colonIndex).trim();
      const key = rawKey;

      // Check for color annotation in raw key: "Label(color)"
      const colorMatch = rawKey.match(/^(.+?)\(([^)]+)\)\s*$/);

      if (key === 'title') {
        // Removed (decision #48) — colon spelling of the same dead directive.
        result.diagnostics.push(emit(TITLE_DIRECTIVE_DX, lineNumber));
        continue;
      }

      if (key === 'order') {
        const v = line
          .substring(colonIndex + 1)
          .trim()
          .toLowerCase();
        if (v === 'name' || v === 'group' || v === 'degree') {
          result.arcOrder = v;
        }
        continue;
      }

      if (key === 'rotate') {
        readCloudRotate(line.substring(colonIndex + 1), lineNumber);
        continue;
      }

      if (key === 'max') {
        readCloudMax(line.substring(colonIndex + 1), lineNumber);
        continue;
      }

      if (key === 'word-size') {
        readCloudSize(line.substring(colonIndex + 1), lineNumber);
        continue;
      }

      // Data line: "Label: value1, value2" or "Label(color): value1, value2"
      // Capture groups 1-2 guaranteed by the regex match.
      const labelPart = colorMatch ? colorMatch[1]!.trim() : rawKey;
      const colorPart = colorMatch
        ? (resolveColorWithDiagnostic(
            colorMatch[2]!.trim(),
            lineNumber,
            result.diagnostics,
            palette
          ) ?? null)
        : null;
      const valuePart = line.substring(colonIndex + 1).trim();
      const values = valuePart.split(',').map((v) => v.trim());

      // Check if this looks like a data line (values should be numeric)
      const numericValues: number[] = [];
      let allNumeric = true;
      for (const v of values) {
        const num = parseFloat(v);
        if (isNaN(num)) {
          allNumeric = false;
          break;
        }
        numericValues.push(num);
      }

      if (allNumeric && numericValues.length > 0) {
        // Wordcloud does not use colon data format — skip to freeform handling
        if (result.type !== 'wordcloud') {
          result.data.push({
            label: labelPart,
            values: numericValues,
            color: colorPart,
            lineNumber,
          });
          continue;
        }
      }
    }

    // For wordcloud: collect non-metadata lines for freeform fallback
    if (result.type === 'wordcloud') {
      if (colonIndex === -1 && !line.includes(' ')) {
        // Single bare word — structured mode
        result.words.push({ text: line, weight: 10, lineNumber });
      } else if (colonIndex === -1) {
        // Try "word weight" or "multi-word-label weight" space-separated format
        const lastSpace = line.lastIndexOf(' ');
        const rawWeight = lastSpace >= 0 ? line.substring(lastSpace + 1) : '';
        const maybeWeight =
          lastSpace >= 0 ? (parseNumberToken(rawWeight) ?? NaN) : NaN;
        if (lastSpace >= 0 && !isNaN(maybeWeight) && maybeWeight > 0) {
          // `Label color weight`: a trailing colour before the number, as
          // in data rows (§15) — never empties the word.
          const { label: wordText, colorName } = peelTrailingColorName(
            line.substring(0, lastSpace).trim(),
            result.diagnostics,
            lineNumber
          );
          result.words.push({
            text: wordText,
            weight: maybeWeight,
            lineNumber,
            ...(colorName ? { color: colorName } : {}),
          });
        } else if (lastSpace >= 0 && !isNaN(maybeWeight) && maybeWeight < 0) {
          // "word -30" is an authored weight, not freeform prose — a word's
          // size encodes magnitude, so reject rather than swallow it as text.
          result.diagnostics.push(
            emit(NEGATIVE_VALUE_DX, lineNumber, {
              value: maybeWeight,
              label: line.substring(0, lastSpace).trim(),
              channel: 'wordcloud weights',
            })
          );
        } else {
          freeformLines.push(line);
        }
      } else {
        // Non-numeric colon line — freeform text
        freeformLines.push(line);
      }
      continue;
    }

    // Catch-all: nothing matched this line
    // Skip on first line — chart type suggestion is handled post-loop
    if (firstLineParsed) {
      unreadable(lineNumber, line, {
        expected:
          symbolBeforeValues(line) ??
          numberSymbolHint(line.split(/\s+/).pop() ?? '') ??
          'Expected a known option or a data line for this chart type.',
      });
    }
  }

  // Validation
  if (!result.type) {
    const firstNonEmpty =
      lines.find((l) => l.trim() && !l.trim().startsWith('//'))?.trim() ?? '';
    // split always returns at least one element.
    // 🔴 Suggest against EVERY chart type, and never enumerate this parser's own
    // list. `validD3Types` is the seven types this legacy visualization parser
    // handles; the product has 51. Until 2026-09-02 the first keystroke in a new
    // file answered `Unsupported chart type: "f". Supported types: slope,
    // wordcloud, arc, timeline, venn, quadrant, sequence` — the product's
    // opening move was a wrong answer, offering a seventh of what it can draw
    // and omitting `flowchart`, the likeliest thing the person was typing.
    const word = firstNonEmpty.split(/\s/)[0]!;
    const successor = ownValue(RETIRED_CHART_TYPES, word.toLowerCase());
    const hint = successor
      ? `Did you mean '${successor}'?`
      : suggest(word.toLowerCase(), allChartTypeIds);
    let msg = `'${word}' is not a chart type`;
    msg += hint
      ? `. ${hint}`
      : ` — line 1 names the chart type, e.g. \`bar Sales\` or \`flowchart Deploy\`.`;

    // 🔴 Lead with it. This is the ROOT cause; every `Unexpected line:` already
    // in the array is a consequence of the parser not knowing what it is
    // reading. Consumers show the first error — the app's parse card takes
    // `diagnostics.find(d => d.severity === 'error')` — so appending this left
    // the person looking at a complaint about their content when the real
    // answer was about line 1.
    const diag = makeDgmoError(1, msg);
    result.diagnostics.unshift(diag);
    result.error = formatDgmoError(diag);
    return result;
  }

  // Sequence diagrams are parsed by their own dedicated parser
  if (result.type === 'sequence') {
    return result;
  }

  if (result.type === 'wordcloud') {
    // If no structured words were found, parse freeform text as word frequencies
    if (result.words.length === 0 && freeformLines.length > 0) {
      result.words = tokenizeFreeformText(freeformLines.join(' '));
    }
    if (result.words.length === 0) {
      warn(1, HINTS.wordcloud.message);
    }
    // Apply max word limit (words are already sorted by weight desc for freeform)
    if (
      result.cloudOptions.max > 0 &&
      result.words.length > result.cloudOptions.max
    ) {
      result.words = result.words
        .slice()
        .sort((a, b) => b.weight - a.weight)
        .slice(0, result.cloudOptions.max);
    }
    return result;
  }

  if (result.type === 'arc') {
    if (result.links.length === 0) {
      warn(1, HINTS.arc.message);
    }
    // Validate arc ordering vs groups
    if (result.arcNodeGroups.length > 0) {
      if (result.arcOrder === 'name' || result.arcOrder === 'degree') {
        warn(
          1,
          `Cannot use "order ${result.arcOrder}" with [Group] headers. Use "order group" or remove group headers.`
        );
        result.arcOrder = 'group';
      }
      if (result.arcOrder === 'appearance') {
        result.arcOrder = 'group';
      }
    }
    return result;
  }

  if (result.type === 'timeline') {
    if (tlRelative.unit) dropCalendarItems(result, tlRelative, tlArrow);
    if (tlArrow) {
      lowerTimelineArrows(result, tlArrow, tlEraRefs, tlMarkerRefs, tlRelative);
    } else if (tlRelative.unit) {
      result.timelineRelativeUnit = tlRelative.unit;
    }
    // A chain root's alias reached gantt too: report each finding once.
    const seen = new Set(result.diagnostics.map((d) => `${d.line}:${d.code}`));
    for (const d of tlEventAliases.finish()) {
      if (!seen.has(`${d.line}:${d.code}`)) result.diagnostics.push(d);
    }
    resolveTimelineAnchors(result, tlEraRefs, tlMarkerRefs);
    if (result.timelineEvents.length === 0) {
      warn(
        1,
        'No events found. Add events like "1718 Event Name" or "1716 -> 1717 Event Name"'
      );
    }
    // Validate tag values and inject defaults
    if (result.timelineTagGroups.length > 0) {
      validateTagValues(
        result.timelineEvents,
        result.timelineTagGroups,
        (line, msg) =>
          result.diagnostics.push(makeDgmoError(line, msg, 'warning')),
        suggest
      );
      validateTagGroupNames(
        result.timelineTagGroups,
        (line, msg) =>
          result.diagnostics.push(makeDgmoError(line, msg, 'warning')),
        (line, msg) => {
          const diag = makeDgmoError(line, msg);
          result.diagnostics.push(diag);
          result.error ??= formatDgmoError(diag);
        }
      );
      for (const group of result.timelineTagGroups) {
        if (!group.defaultValue) continue;
        const key = tagAttrKey(group.name);
        for (const event of result.timelineEvents) {
          // an empty value also takes the group default
          if (!ownValue(event.metadata, key)) {
            event.metadata[key] = group.defaultValue;
          }
        }
      }
    }
    const activeTagWarning = activeTagNoMatchMessage(
      result.timelineActiveTag,
      result.timelineTagGroups
    );
    if (activeTagWarning) {
      result.diagnostics.push(
        makeDgmoError(
          timelineActiveTagLine || 1,
          activeTagWarning,
          'warning',
          'W_ACTIVE_TAG_NO_MATCH'
        )
      );
    }

    return result;
  }

  if (result.type === 'venn') {
    if (result.vennSets.length < 2) {
      return fail(
        1,
        'At least 2 sets are required. Add set names (e.g., "Apples", "Oranges")'
      );
    }
    if (result.vennSets.length > 3) {
      return fail(1, 'Venn diagrams support 2–3 sets');
    }
    // Build lookup: full name (lowercase) and alias → canonical name
    const setNameLower = new Map<string, string>(
      result.vennSets.map((s) => [s.name.toLowerCase(), s.name])
    );
    const aliasLower = new Map<string, string>();
    for (const s of result.vennSets) {
      if (s.alias) aliasLower.set(s.alias.toLowerCase(), s.name);
    }
    const resolveSetRef = (ref: string): string | null =>
      setNameLower.get(ref.toLowerCase()) ??
      aliasLower.get(ref.toLowerCase()) ??
      null;

    // Resolve intersection set references; drop invalid ones with a diagnostic
    const validOverlaps: VennOverlap[] = [];
    for (const ov of result.vennOverlaps) {
      const resolvedSets: string[] = [];
      let valid = true;
      for (const ref of ov.sets) {
        const resolved = resolveSetRef(ref);
        if (!resolved) {
          result.diagnostics.push(
            makeDgmoError(
              ov.lineNumber,
              `Intersection references unknown set or alias "${ref}" — declare the set first on its own line ('Name [as <alias>] [color]', e.g. 'Navigation as nav blue'), then reference it by that name or alias. (§17.4)`
            )
          );
          // diagnostics non-empty: we just pushed to it.
          result.error ??= formatDgmoError(
            result.diagnostics[result.diagnostics.length - 1]!
          );
          valid = false;
          break;
        }
        resolvedSets.push(resolved);
      }
      if (valid) validOverlaps.push({ ...ov, sets: resolvedSets.sort() });
    }
    result.vennOverlaps = validOverlaps;
    checkVennSizes(result);
    return result;
  }

  if (result.type === 'quadrant') {
    if (result.quadrantPoints.length === 0) {
      warn(1, HINTS.quadrant.message);
    }
    return result;
  }

  // Slope chart validation
  if (result.periods.length < 2) {
    return fail(
      1,
      "Missing 'period' directive. Add 'period 2020 2024' before data rows (minimum 2 periods required)"
    );
  }

  if (result.data.length === 0) {
    warn(
      1,
      "No data lines found. Add data as 'Label value1 value2' (e.g., 'Blackbeard 40 4')"
    );
  }

  // Validate value counts match period count — warn and skip mismatched items
  for (const item of result.data) {
    if (item.values.length !== result.periods.length) {
      warn(
        item.lineNumber,
        `Data item "${item.label}" has ${item.values.length} value(s) but ${result.periods.length} period(s) are defined`
      );
    }
  }
  result.data = result.data.filter(
    (item) => item.values.length === result.periods.length
  );
  // `rank` (#1854): each value is a position as written, 1 = first. No
  // value-to-rank conversion — a row holding anything else is dropped.
  if (result.rank) {
    result.data = result.data.filter((item) => {
      const bad = item.values.findIndex((v) => !Number.isInteger(v) || v < 1);
      if (bad === -1) return true;
      result.diagnostics.push(
        makeDgmoError(
          item.lineNumber,
          `"${item.label}" has position ${item.values[bad]} in ${result.periods[bad]} — under rank every value is a position: a whole number from 1 (first)`
        )
      );
      return false;
    });
    if (result.axes?.y) {
      warn(
        result.axes.y.lineNumber ?? 1,
        'y-axis has no effect under rank — positions run from 1 at the top'
      );
    }
  }
  // Row limit (#2465): past MAX_SLOPE_ROWS the end labels cannot stack at a
  // readable size, so keep the first MAX_SLOPE_ROWS and flag the next row.
  if (result.data.length > MAX_SLOPE_ROWS) {
    result.diagnostics.push(
      emit(SLOPE_DX.TOO_MANY_ROWS, result.data[MAX_SLOPE_ROWS]!.lineNumber, {
        count: result.data.length,
      })
    );
    result.data = result.data.slice(0, MAX_SLOPE_ROWS);
  }
  settleAxisSpec(
    'y',
    result.axes?.y,
    result.data.flatMap((d) => d.values),
    result.diagnostics
  );

  // Annotations (#2039): the periods are slope's category axis.
  const annotations = resolveAnnotations(
    slopeAnnotations,
    { categories: result.periods },
    result.diagnostics
  );
  if (annotations.length) result.annotations = annotations;
  const rowAt = new Map(result.data.map((d, k) => [d.lineNumber, k]));
  const notes: ChartNote[] = [];
  const lit: { name: string; color: string | null; lineNumber: number }[] = [];
  for (const a of lifted?.anchored ?? []) {
    const k = rowAt.get(a.anchorLine);
    if (k === undefined) {
      warnNoAnchor(a, 'a series row', result.diagnostics);
      continue;
    }
    if (a.keyword === 'highlight') {
      lit.push({
        name: result.data[k]!.label,
        color: highlightColor(a, result.diagnostics),
        lineNumber: a.lineNumber,
      });
      continue;
    }
    if (a.keyword === 'marker') {
      warn(
        a.lineNumber,
        'On slope a marker is a value or a period, not a series — write it on its own line: marker 50 Target, or marker 2022 Launch.'
      );
      continue;
    }
    // A note names the period it marks first: `note 2025 Overtakes Go`.
    const note = anchoredNoteText(a, result.diagnostics, palette);
    const hit = leadingName(note.header, result.periods);
    if (!hit) {
      warn(
        a.lineNumber,
        `A slope note starts with the period it marks: note ${result.periods.at(-1) ?? '<period>'} ${note.header || '…'}`
      );
      continue;
    }
    const text = [hit.rest, note.body].filter(Boolean).join('\n');
    if (!text.trim()) {
      warn(a.lineNumber, 'This note has no text — ignored.');
      continue;
    }
    notes.push({
      series: k,
      index: hit.index,
      text,
      color: note.color,
      lineNumber: a.lineNumber,
    });
  }
  if (notes.length) result.notes = notes;
  const emphasis = lifted?.override ?? anchoredEmphasis(lit);
  if (emphasis) result.emphasis = emphasis;

  if (slopeAxis.axisFormats) {
    const held = {
      ...(result.numberFormat && { numberFormat: result.numberFormat }),
      axisFormats: slopeAxis.axisFormats,
    };
    resolveAxisFormats(held, AXIS_FORMAT_PLANS['slope']);
    if (held.numberFormat) result.numberFormat = held.numberFormat;
  }

  return result;
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'is',
  'am',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'could',
  'should',
  'may',
  'might',
  'shall',
  'can',
  'it',
  'its',
  'this',
  'that',
  'these',
  'those',
  'i',
  'me',
  'my',
  'we',
  'us',
  'our',
  'you',
  'your',
  'he',
  'him',
  'his',
  'she',
  'her',
  'they',
  'them',
  'their',
  'what',
  'which',
  'who',
  'whom',
  'how',
  'when',
  'where',
  'why',
  'not',
  'no',
  'nor',
  'so',
  'if',
  'then',
  'than',
  'too',
  'very',
  'just',
  'about',
  'up',
  'out',
  'from',
  'into',
  'over',
  'after',
  'before',
  'between',
  'under',
  'again',
  'there',
  'here',
  'all',
  'each',
  'every',
  'both',
  'few',
  'more',
  'most',
  'other',
  'some',
  'such',
  'only',
  'own',
  'same',
  'also',
  'as',
  'because',
  'until',
  'while',
  'during',
  'through',
]);

function tokenizeFreeformText(text: string): WordCloudWord[] {
  const counts = new Map<string, number>();

  // Split on non-letter/non-apostrophe chars, lowercase everything
  const tokens = text
    .toLowerCase()
    .split(/[^a-zA-Z']+/)
    .filter(Boolean);

  for (const raw of tokens) {
    // Strip leading/trailing apostrophes
    let start = 0;
    let end = raw.length;
    while (start < end && raw.charCodeAt(start) === 39) start++;
    while (end > start && raw.charCodeAt(end - 1) === 39) end--;
    const word = raw.slice(start, end);
    if (word.length < 2 || STOP_WORDS.has(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([text, count]) => ({ text, weight: count, lineNumber: 0 }))
    .sort((a, b) => b.weight - a.weight);
}

/** Look up a timeline event or `[Lane]` by name: its first and last date. */
function timelineSpan(
  events: ParsedVizFull['timelineEvents']
): (name: string) => { start: string; end: string } | null {
  return (name) => {
    const lane = bracketName(name);
    if (lane != null) {
      const key = normalizeName(peelQuotedName(lane));
      const inLane = events.filter(
        (e) => e.group != null && normalizeName(e.group) === key
      );
      if (inLane.length === 0) return null;
      let start = inLane[0]!.date;
      let end = inLane[0]!.endDate ?? inLane[0]!.date;
      for (const e of inLane) {
        if (e.date < start) start = e.date;
        const eEnd = e.endDate ?? e.date;
        if (eEnd > end) end = eEnd;
      }
      return { start, end };
    }
    const key = normalizeName(peelQuotedName(name));
    const hits = events.filter((e) => normalizeName(e.label) === key);
    if (hits.length !== 1) return null;
    return { start: hits[0]!.date, end: hits[0]!.endDate ?? hits[0]!.date };
  };
}

/**
 * Give each timeline era and marker that names an event or `[Lane]` its
 * dates from the events (#2405, #2407). An era's named start takes the
 * element's start and its named end the element's end (a point event's date
 * for both); a marker takes the start. A name wins over a date that reads the
 * same. One that names nothing and has no date is dropped with an error.
 */
function resolveTimelineAnchors(
  result: ParsedVizFull,
  refs: Map<TimelineEra, { startRef?: string; endRef?: string }>,
  markerRefs: Map<TimelineMarker, string>
): void {
  const span = timelineSpan(result.timelineEvents);
  if (markerRefs.size > 0) {
    const keptMarkers: TimelineMarker[] = [];
    for (const m of result.timelineMarkers) {
      const ref = markerRefs.get(m);
      const hit = ref === undefined ? null : leadingEraName(ref, span);
      if (hit) {
        m.date = hit.hit.start;
        m.label = peelQuotedName(hit.rest);
      } else if (ref !== undefined && !m.date) {
        const first = anchorTokens(ref)[0] ?? ref;
        result.diagnostics.push(
          makeDgmoError(
            m.lineNumber,
            `marker: nothing named "${peelQuotedName(first)}" — a marker takes a date, or an event or [Lane] name.`
          )
        );
        continue;
      }
      keptMarkers.push(m);
    }
    result.timelineMarkers = keptMarkers;
  }
  if (refs.size === 0) return;
  const kept: TimelineEra[] = [];
  for (const era of result.timelineEras) {
    const ref = refs.get(era);
    if (!ref) {
      kept.push(era);
      continue;
    }
    let ok = true;
    if (ref.startRef !== undefined) {
      const s = span(ref.startRef);
      if (s) era.startDate = s.start;
      else if (!era.startDate) {
        result.diagnostics.push(
          makeDgmoError(
            era.lineNumber,
            unknownEraName(
              peelQuotedName(ref.startRef),
              'a date, or an event or [Lane] name'
            )
          )
        );
        ok = false;
      }
    }
    if (ok && ref.endRef !== undefined) {
      const e = leadingEraName(ref.endRef, span);
      if (e) {
        era.endDate = e.hit.end;
        era.label = peelQuotedName(e.rest);
      } else if (!era.endDate) {
        const first = anchorTokens(ref.endRef)[0] ?? ref.endRef;
        result.diagnostics.push(
          makeDgmoError(
            era.lineNumber,
            unknownEraName(
              peelQuotedName(first),
              'a date, or an event or [Lane] name'
            )
          )
        );
        ok = false;
      }
    }
    if (ok) kept.push(era);
  }
  result.timelineEras = kept;
}

/** What a timeline written with `Week N` / `Month N` / `Quarter N` keeps (#3275). */
interface TimelineRelative {
  unit: RelativeUnit | null;
  events: Set<TimelineEvent>;
  eras: Set<TimelineEra>;
  markers: Set<TimelineMarker>;
  calendarEvents: { event: TimelineEvent; index: number }[];
  calendarEras: Set<TimelineEra>;
  calendarMarkers: Set<TimelineMarker>;
}

/**
 * A timeline that counts `Week N` (#3275) has no calendar, as an undated
 * gantt has none: a calendar-dated event, era, marker or now-marker warns and
 * is dropped. A dated event that starts an arrow chain leaves the chain too.
 */
function dropCalendarItems(
  result: ParsedVizFull,
  rel: TimelineRelative,
  chart: ArrowChart | null
): void {
  const unit = rel.unit!;
  const dropped = (line: number, what: string): void => {
    result.diagnostics.push(
      makeDgmoError(
        line,
        `${what} needs a calendar, and this chart counts ${unit} N — it is ignored. Write it as ${unit} N too.`,
        'warning'
      )
    );
  };
  const calendar = new Set(rel.calendarEvents.map((c) => c.event));
  for (const { event, index } of rel.calendarEvents) {
    dropped(event.lineNumber, 'A dated event');
    for (const line of chart?.forget(index) ?? []) {
      dropped(line, 'An arrow under a dated event');
    }
  }
  result.timelineEvents = result.timelineEvents.filter((e) => !calendar.has(e));
  result.timelineEras = result.timelineEras.filter((e) => {
    if (!rel.calendarEras.has(e)) return true;
    dropped(e.lineNumber, 'A dated era');
    return false;
  });
  result.timelineMarkers = result.timelineMarkers.filter((m) => {
    if (!rel.calendarMarkers.has(m)) return true;
    dropped(m.lineNumber, 'A dated marker');
    return false;
  });
  if (result.timelineNowMarker) {
    dropped(result.timelineNowMarker.lineNumber, 'now-marker');
    result.timelineNowMarker = null;
  }
}

/**
 * Read a timeline's arrow lines through gantt (#3278): the undated roots and
 * arrow targets become events. A chart with no dated chain start counts
 * Week 1… like an undated gantt, so a calendar date, era, marker or
 * now-marker has nowhere to land: each warns and is dropped.
 */
function lowerTimelineArrows(
  result: ParsedVizFull,
  chart: ArrowChart,
  eraRefs: Map<TimelineEra, { startRef?: string; endRef?: string }>,
  markerRefs: Map<TimelineMarker, string>,
  rel: TimelineRelative
): void {
  const dropped = (line: number, what: string): void => {
    result.diagnostics.push(
      makeDgmoError(
        line,
        `${what} needs a calendar, and this chart has no dated start — it is ignored. Date the first event to use it.`,
        'warning'
      )
    );
  };
  if (chart.relative) {
    // An item at `Week N` (#3275) is on this chart's axis already.
    result.timelineEvents = result.timelineEvents.filter((e) => {
      if (rel.events.has(e)) return true;
      dropped(e.lineNumber, 'A dated event');
      return false;
    });
    result.timelineEras = result.timelineEras.filter((e) => {
      const ref = eraRefs.get(e);
      const named = ref?.startRef !== undefined && ref.endRef !== undefined;
      if (!named && !rel.eras.has(e)) dropped(e.lineNumber, 'A dated era');
      return named || rel.eras.has(e);
    });
    result.timelineMarkers = result.timelineMarkers.filter((m) => {
      const named = markerRefs.has(m);
      if (!named && !rel.markers.has(m))
        dropped(m.lineNumber, 'A dated marker');
      return named || rel.markers.has(m);
    });
    if (result.timelineNowMarker) {
      dropped(result.timelineNowMarker.lineNumber, 'now-marker');
      result.timelineNowMarker = null;
    }
  }
  const low = chart.lower();
  result.diagnostics.push(...low.diagnostics);
  result.timelineEvents = [...result.timelineEvents, ...low.events].sort(
    (a, b) => a.lineNumber - b.lineNumber
  );
  result.timelineRelativeUnit = rel.unit ?? low.unit;
}
