// ============================================================
// Gantt Chart Parser
// ============================================================

import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { withPaletteLifted } from '../palettes/directive';
import { resolveColor } from '../colors';
import { emit, formatDgmoError, makeDgmoError } from '../diagnostics';
import {
  chainedArrows,
  invalidDependency,
  flatArrow,
  groupTooDeep,
  isChainedArrowLine,
  MAX_GROUP_DEPTH,
  unrecognizedLine,
} from '../language-rule-diagnostics';
import { GANTT_DX, GANTT_MAX_SPAN_DAYS, GANTT_MAX_TASKS } from './limits';
import { collectTasks, isResolverError, resolveTaskName } from './resolver';
import {
  GANTT_REGISTRY,
  withTagAliases,
  isReservedKey,
} from '../utils/reserved-key-registry';
import {
  peelTrailingCollapsedFlag,
  splitNameAndMeta,
  warnUnknownMetaKeys,
  peelAsAlias,
  removedSpellingWarning,
  removedSortSuggestion,
  removedCollapsedWarning,
} from '../utils/parsing';
import { GANTT_OPTION_SET, GANTT_BOOLEAN_SET } from '../directives-registry';
import { NOW_MARKER_KEYWORD, parseNowMarker } from '../utils/now-marker';
import type { DgmoError } from '../diagnostics';
import type { TagGroup } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import {
  finalizeAutoTagColors,
  matchTagBlockHeading,
  stripDefaultModifier,
  validateTagGroupNames,
  tagAttrKey,
  activeTagNoMatchMessage,
  peelTagTreatments,
} from '../utils/tag-groups';
import { treatmentRules } from '../utils/tag-treatments';
import {
  measureIndent,
  extractColor,
  parseFirstLine,
  peelQuotedName,
} from '../utils/parsing';
import {
  parseOffset,
  parseOffsetPrefix,
  parseDuration,
  removedSprintSuffix,
  DURATION_WORDS_DX,
  durationWordsFix,
  SCHEDULE_DURATION_UNITS,
} from '../utils/duration';
import {
  DATE_RANGE_WORD_DX,
  parseDateToken,
  rangeWordNearMiss,
  toInternal,
  type DateOrder,
  type DateGrain,
  type DateToken,
} from '../utils/date';
import { normalizeName } from '../utils/name-normalize';
import { splitEraArrow } from '../utils/era-anchor';
import { AliasRegistry } from '../utils/alias-registry';
import type { PaletteColors } from '../palettes';
import { getSeriesColors } from '../palettes';
import type {
  ParsedGantt,
  GanttNode,
  GanttTask,
  GanttGroup,
  GanttParallelBlock,
  Duration,
  DurationUnit,
  Offset,
  Weekday,
} from './types';

// ── Regexes ─────────────────────────────────────────────────

/** Group container: `[GroupName]` with optional pipe metadata */
const GROUP_RE = /^\[(.+?)\]\s*(.*)$/;

/**
 * Any arrow with text in its slot: `-SS+2d-> Target`, `-blocks-> Target`.
 * Gantt reads only a lag or a lead there (§13.9), so a match that is neither
 * is E_INVALID_DEPENDENCY (#3447).
 */
const SLOT_ARROW_RE = /^-(.+?)->\s*(.+)$/;

/** Comment line */
const COMMENT_RE = /^\/\//;

// Era / marker / holiday date entries are parsed via the shared liberal date
// core (§ BL-121) — `leadingDate` / `leadingRange` in parseGantt — rather than
// dedicated ISO regexes, so they accept slash / month-name / bare-year forms.

/** Workweek override: `workweek sun-thu` */
const WORKWEEK_RE = /^workweek\s+(.+)$/;

// ── New-syntax regexes (v2: positional duration, arrow graph) ─

/** Offset prefix at line start: `+4w Task...` or `+10bd [Group]` */
const OFFSET_PREFIX_RE =
  /^\+(\d+(?:\.\d+)?(?:min|bd|sprint|d|w|m|q|y|h))\s+(.*)/;

/** Duration token (for right-to-left positional scan) */
const DURATION_TOKEN_RE = /^(\d+(?:\.\d+)?)(min|bd|sprint|d|w|m|q|y|h)(\?)?$/;

/** Arrow with lag: `-3w-> Rest` */
const LAG_ARROW_RE = /^-(\d+(?:\.\d+)?(?:min|bd|sprint|d|w|m|q|y|h))->\s*(.*)/;

/** Arrow with lead (negative lag): `--2w-> Rest` */
const LEAD_ARROW_RE =
  /^--(\d+(?:\.\d+)?(?:min|bd|sprint|d|w|m|q|y|h))->\s*(.*)/;

/** Basic arrow: `-> Rest` */
const BASIC_ARROW_RE = /^->\s*(.*)/;

/** Era with offset: `era +4w -> +8w Label [color]` */
const ERA_OFFSET_RE =
  /^era\s+\+(\d+(?:\.\d+)?(?:min|bd|sprint|d|w|m|q|y|h))\s*(?:->|–>)\s*\+(\d+(?:\.\d+)?(?:min|bd|sprint|d|w|m|q|y|h))\s+(.+)$/;

/** Marker with offset: `marker +10w Label [color]` */
const MARKER_OFFSET_RE =
  /^marker\s+\+(\d+(?:\.\d+)?(?:min|bd|sprint|d|w|m|q|y|h))\s+(.+)$/;

// Valid weekday names
const WEEKDAY_MAP: Record<string, Weekday> = {
  mon: 'mon',
  tue: 'tue',
  wed: 'wed',
  thu: 'thu',
  fri: 'fri',
  sat: 'sat',
  sun: 'sun',
  monday: 'mon',
  tuesday: 'tue',
  wednesday: 'wed',
  thursday: 'thu',
  friday: 'fri',
  saturday: 'sat',
  sunday: 'sun',
};

/** What an `era` line takes, for a line that is not one (§13.5). */
function eraUsage(line: string): string {
  return `Unrecognized era: "${line}". An era is '<from> -> <to> [Label] [color]', where each end is a date, a +offset, or a task or [Group] name (e.g. 'era Design -> Build Crunch orange'). (§13.5)`;
}

// ── Block Stack ─────────────────────────────────────────────

type ContainerType = 'group' | 'parallel' | 'task';

interface BlockEntry {
  node: Writable<GanttGroup> | Writable<GanttParallelBlock>;
  indent: number;
  containerType: ContainerType;
  taskRef?: Writable<GanttNode & { kind: 'task' }>;
}

// ── Parser ──────────────────────────────────────────────────

/**
 * First explicit-year date found anywhere in the document — the anchor for bare
 * month-days (§ BL-121 prescan-anchor). Strips a leading directive/keyword and
 * an optional range arrow so the date after `start-date`/`start`/`marker`/
 * `holiday`/`era`/`<date> ->` is seen. Returns the signed year, or null when none carries a year.
 */
function prescanGanttYear(lines: string[], order: DateOrder): number | null {
  for (const raw of lines) {
    let cand = raw.trim();
    if (!cand) continue;
    cand = cand.replace(
      /^(?:start-date|start|marker|holiday|era|sprint-start|now-marker)\s+/,
      ''
    );
    cand = cand.replace(/^(?:->|–>)\s*/, '');
    const res = parseDateToken(cand, { dateOrder: order });
    if (res?.token.year != null && !res.token.isNow)
      return res.token.sign * res.token.year;
  }
  return null;
}

/** Tag treatments a gantt bar draws (#2965): all four. Dependency arrows and
 *  the critical path are separate marks, so a bar border is free for `dashed`. */
const GANTT_TREATMENTS = treatmentRules(
  'gantt',
  ['bold', 'faded', 'struck', 'dashed'],
  {}
);

export function parseGantt(
  content: string,
  palette?: PaletteColors
): ParsedGantt {
  return withPaletteLifted(content, (lifted) => parseGanttRaw(lifted, palette));
}

function parseGanttRaw(content: string, palette?: PaletteColors): ParsedGantt {
  const lines = content.split('\n');
  const diagnostics: DgmoError[] = [];

  // ── Universal date handling (§ BL-121) ────────────────────
  // Pre-scan the document for the date directives so they govern every date
  // regardless of where they appear. `date-order` picks how a numeric slash
  // date reads (US month-first by default); `year 20XX` sets the base year for
  // bare month-days; `no-current-year` forbids the current-year last resort.
  let dateOrder: DateOrder = 'mdy';
  let directiveYear: number | null = null;
  let noCurrentYear = false;
  // Line of the `sprint-length` directive, for the span limit (#2792).
  let sprintLengthLine = 0;
  for (const raw of lines) {
    const t = raw.trim();
    const dm = t.match(/^date-order\s+(mdy|dmy)$/);
    if (dm) dateOrder = dm[1]!.toLowerCase() as DateOrder;
    const ym = t.match(/^year\s+(\d{1,4})$/);
    if (ym) directiveYear = parseInt(ym[1]!, 10);
    if (t === 'no-current-year') noCurrentYear = true;
  }
  // Prescan-anchor: bare month-days derive their year from the directive, else
  // the first explicit-year date found anywhere (usually `start`). Gantt is
  // dependency-driven rather than a chronological row list, so it anchors to a
  // single base year rather than carrying/rolling forward per row.
  const currentYear = new Date().getFullYear();
  const baseYear = directiveYear ?? prescanGanttYear(lines, dateOrder);

  // Resolve a parsed token's year via the ladder. Returns canonical ISO, or
  // null when a bare date has no derivable year and `no-current-year` forbids
  // the current-year fallback.
  const resolveToken = (tok: DateToken): string | null => {
    if (tok.year != null) return toInternal(tok, tok.year);
    if (baseYear == null && noCurrentYear) return null;
    return toInternal(tok, baseYear ?? currentYear);
  };

  // Parse a whole-string date field (start, task `start:`, sprint-start).
  // `now` (§2B) is today. Rejects trailing junk and partial dates below `minGrain`.
  const wholeDate = (
    rawStr: string,
    minGrain: DateGrain = 1
  ): { iso: string; grain: DateGrain; hasTime: boolean } | null => {
    const s = rawStr.trim();
    const res = parseDateToken(s, { dateOrder });
    if (res?.consumed !== s.length || res.token.invalidTime) return null;
    if (res.token.grain < minGrain) return null;
    const iso = resolveToken(res.token);
    return iso == null
      ? null
      : { iso, grain: res.token.grain, hasTime: res.token.hasTime };
  };

  // A day past its month's end (`2026-02-30`) parses as a token but is no
  // date; say so rather than letting it roll into the next month (#2373).
  let curLine = 0;
  const reportedBadDates = new Set<string>();
  const reportImpossibleDate = (iso: string, written: string): void => {
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const last = new Date(y, mo, 0).getDate();
    if (d <= last) return;
    const key = `${curLine}:${written}`;
    if (reportedBadDates.has(key)) return;
    reportedBadDates.add(key);
    diagnostics.push(
      makeDgmoError(
        curLine,
        `"${written.trim()}" is not a real date — that month has ${last} days.`
      )
    );
  };

  // Split a leading date off a `<date> <label>` entry; `rest` keeps its
  // original leading whitespace so the caller trims/parses the label.
  const leadingDate = (
    s: string
  ): { iso: string; grain: DateGrain; rest: string } | null => {
    const res = parseDateToken(s, { dateOrder });
    if (!res || res.consumed === 0 || res.token.invalidTime) return null;
    const iso = resolveToken(res.token);
    if (iso == null) return null;
    reportImpossibleDate(iso, s.slice(0, res.consumed));
    return { iso, grain: res.token.grain, rest: s.slice(res.consumed) };
  };

  // Split a `<date> -> <date> <label>` range entry.
  const leadingRange = (
    s: string
  ): { start: string; end: string; rest: string } | null => {
    const a = leadingDate(s);
    if (!a) return null;
    const arrow = a.rest.match(/^\s*(?:->|–>)\s*/);
    if (!arrow) return null;
    const b = leadingDate(a.rest.slice(arrow[0].length));
    if (!b) return null;
    return { start: a.iso, end: b.iso, rest: b.rest };
  };

  const holidays: Writable<ParsedGantt['holidays']> = {
    dates: [],
    ranges: [],
    workweek: ['mon', 'tue', 'wed', 'thu', 'fri'],
  };
  const result: Writable<ParsedGantt> = {
    nodes: [],
    holidays,
    tagGroups: [],
    eras: [],
    markers: [],
    options: {
      start: null,
      title: null,
      titleLineNumber: null,
      nowMarker: null,
      criticalPath: false,
      dependencies: true,
      sort: 'default',
      defaultSwimlaneGroup: null,
      activeTag: null,
      optionLineNumbers: {},
      holidaysLineNumber: null,
      sprintLength: null,
      sprintNumber: null,
      sprintStart: null,
      sprintMode: null,
      fillMode: undefined,
      noTitle: false,
      noLegend: false,
    },
    diagnostics,
    error: null,
    syntaxMode: 'new', // always new-mode at 1.0
  };

  // Bespoke (not the shared makeFail, Story 111.4): gantt accumulates into a
  // local `diagnostics` array, not `result.diagnostics`.
  const fail = (line: number, message: string): ParsedGantt => {
    const diag = makeDgmoError(line, message);
    diagnostics.push(diag);
    result.error = formatDgmoError(diag);
    return result;
  };

  const warn = (line: number, message: string, code?: string): void => {
    diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };

  /**
   * A `duration:` value. In words (`2 weeks`, §2B.7) it is E_DURATION_WORDS
   * naming `2w`, and the value applies.
   */
  const durationKey = (value: string, line: number): Duration | null => {
    const d = parseDuration(value);
    if (d) return d;
    const words = /^(\S+)\s+(\S+)$/.exec(value.trim());
    const fix = words
      ? durationWordsFix(words[1]!, words[2]!, SCHEDULE_DURATION_UNITS)
      : null;
    if (!fix) return null;
    diagnostics.push(
      emit(DURATION_WORDS_DX, line, { words: value.trim(), fix })
    );
    return parseDuration(fix);
  };

  /** Red squiggly but parsing continues — line is wrong, rest of chart is fine */
  const softError = (line: number, message: string): void => {
    diagnostics.push(makeDgmoError(line, message, 'error'));
  };

  // ── Alias map for pipe metadata (per A1 convention) ─────

  const metaAliasMap = new Map<string, string>();
  // ── nameAliasMap: TD-18 entity-name aliases (per C8) ────
  const nameAliasMap = new AliasRegistry();
  function resolveAliasTarget(token: string): string {
    return nameAliasMap.resolve(token.trim()) ?? token;
  }

  // ── Block stack ─────────────────────────────────────────

  const blockStack: BlockEntry[] = [];

  const currentContainer = (): GanttNode[] => {
    // Walk down from the top of the stack to find the nearest
    // group/parallel container. Skip task entries — tasks don't
    // contain other tasks in the tree (deps are via arrows, not nesting).
    for (let k = blockStack.length - 1; k >= 0; k--) {
      if (blockStack[k]!.containerType !== 'task') {
        return blockStack[k]!.node.children;
      }
    }
    return result.nodes;
  };

  const currentGroupPath = (): string[] => {
    const path: string[] = [];
    for (const entry of blockStack) {
      if (entry.containerType === 'group') {
        path.push((entry.node as GanttGroup).name);
      }
    }
    return path;
  };

  // ── Eras ────────────────────────────────────────────────
  // `era <from> -> <to> [label] [color]`. Each endpoint is a date, a +offset,
  // or a task / `[Group]` name that the calculator resolves after scheduling,
  // so the band follows the task (§13.5, #2373). Returns false when the body
  // is not an era range, so the caller reports it.
  const ERA_END_OFFSET_RE =
    /^\+\d+(?:\.\d+)?(?:min|bd|sprint|d|w|m|q|y|h)(?=\s|$)/;
  // A trailing lowercase color word, alone or after a label (§1.5).
  const eraColor = (
    text: string,
    lineNumber: number,
    report: boolean
  ): { label: string; color: string | null } => {
    const x = extractColor(
      '_ ' + text.trim(),
      palette,
      report ? diagnostics : undefined,
      report ? lineNumber : undefined
    );
    return { label: x.label.slice(2).trim(), color: x.color ?? null };
  };
  const pushEra = (body: string, lineNumber: number): boolean => {
    const split = splitEraArrow(body);
    if (!split?.left || !split.right) return false;

    let startDate = '';
    let offsetStart: Offset | undefined;
    let startRef: string | undefined;
    const lo = split.left.match(ERA_END_OFFSET_RE);
    if (lo?.[0].length === split.left.length) {
      offsetStart = parseOffsetPrefix(lo[0]) ?? undefined;
    } else {
      const d = leadingDate(split.left);
      if (d && !d.rest.trim()) startDate = d.iso;
      // A word date (`May`) could also be a task's name; the name wins.
      if (!startDate || /^[^\d+-]/.test(split.left)) startRef = split.left;
    }

    // The color word ends the line whichever form the end takes (§1.5).
    const tail = eraColor(split.right, lineNumber, true);
    let endDate = '';
    let offsetEnd: Offset | undefined;
    let endRef: string | undefined;
    let label = '';
    const ro = tail.label.match(ERA_END_OFFSET_RE);
    if (ro) {
      offsetEnd = parseOffsetPrefix(ro[0]) ?? undefined;
      label = tail.label.slice(ro[0].length).trim();
    } else {
      const d = leadingDate(tail.label);
      if (d) {
        endDate = d.iso;
        label = d.rest.trim();
      }
      if (!d || /^[^\d+-]/.test(tail.label)) endRef = tail.label;
    }
    result.eras.push({
      startDate,
      endDate,
      // Peel after the color — quotes keep a final color word in the label.
      label: peelQuotedName(label),
      color: tail.color,
      lineNumber,
      ...(offsetStart && { offsetStart }),
      ...(offsetEnd && { offsetEnd }),
      ...(startRef !== undefined && { startRef }),
      ...(endRef !== undefined && { endRef }),
    });
    return true;
  };

  // `marker <date | task | [Group]> [label] [color]`. A named marker sits at
  // the element's start, resolved after scheduling (§13.6, #2407).
  const pushMarker = (body: string, lineNumber: number): boolean => {
    const text = body.trim();
    if (!text) return false;
    const d = leadingDate(text);
    // A word date (`May`) could also be a task's name; the name wins.
    const named = !d || /^[^\d+-]/.test(text);
    // A date is not a label, so after one a lone color word IS the label
    // (`marker 2026-03-27 orange` names the milestone "orange", §1.5). A
    // named marker peels its color from the whole line instead.
    const dated = d
      ? extractColor(d.rest.trim(), palette, diagnostics, lineNumber)
      : null;
    const whole = named
      ? extractColor(text, palette, dated ? undefined : diagnostics, lineNumber)
      : null;
    result.markers.push({
      date: d ? d.iso : '',
      // Peel after the color — quotes keep a final color word in the label.
      label: peelQuotedName(dated?.label ?? ''),
      color: (dated ? dated.color : whole?.color) ?? null,
      lineNumber,
      ...(whole && { ref: whole.label }),
    });
    return true;
  };

  // ── State ───────────────────────────────────────────────

  let seenChartType = false;
  let inHolidaysBlock = false;
  let holidaysBlockIndent = 0;
  let inTagBlock = false;
  let currentTagGroup: Writable<TagGroup> | null = null;
  let tagBlockIndent = 0;
  let inEraBlock = false;
  let eraBlockIndent = 0;
  let inMarkerBlock = false;
  let markerBlockIndent = 0;
  let lastTaskNode: Writable<GanttNode & { kind: 'task' }> | null = null;
  let taskIdCounter = 0;
  const seriesColors = palette ? getSeriesColors(palette) : [];
  // 1.0: parser is always new-mode; legacy scheduling forms were removed.
  const syntaxMode = 'new' as const;
  result.syntaxMode = syntaxMode;
  // const definedTaskNames = new Map<string, string>(); // normalized name → scope key (Phase 6 diagnostics)

  // ── Main Parse Loop ─────────────────────────────────────

  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const rawLine = lines[i]!;
    const line = rawLine.trim();
    const indent = measureIndent(rawLine);
    const lineNumber = i + 1;
    curLine = lineNumber;
    nameAliasMap.at(lineNumber);

    // Skip empty lines
    if (!line) {
      // Empty line ends holidays/tag/era/marker blocks only if at root indent
      if (inHolidaysBlock && indent <= holidaysBlockIndent) {
        inHolidaysBlock = false;
      }
      if (inEraBlock && indent <= eraBlockIndent) {
        inEraBlock = false;
      }
      if (inMarkerBlock && indent <= markerBlockIndent) {
        inMarkerBlock = false;
      }
      if (inTagBlock && indent <= tagBlockIndent) {
        inTagBlock = false;
        if (currentTagGroup) {
          result.tagGroups.push(currentTagGroup);
          currentTagGroup = null;
        }
      }
      continue;
    }

    // ── Chart type ────────────────────────────────────────

    if (!seenChartType) {
      const firstLineResult = parseFirstLine(line);
      if (firstLineResult) {
        if (firstLineResult.chartType !== 'gantt') {
          return fail(
            lineNumber,
            `Expected chart type "gantt", got "${firstLineResult.chartType}"`
          );
        }
        seenChartType = true;
        if (firstLineResult.title) {
          result.options.title = firstLineResult.title;
          result.options.titleLineNumber = lineNumber;
        }
        continue;
      }
    }

    // ── Chart frame: subtitle, source, footnote, byline (#1827) ──
    // Column 1, so it closes the open blocks the way an empty line does.

    if (parseChartFrameLine(result, rawLine, lineNumber, result.diagnostics)) {
      inHolidaysBlock = false;
      inEraBlock = false;
      inMarkerBlock = false;
      if (inTagBlock) {
        inTagBlock = false;
        if (currentTagGroup) {
          result.tagGroups.push(currentTagGroup);
          currentTagGroup = null;
        }
      }
      continue;
    }

    // ── Holidays block ────────────────────────────────────

    if (inHolidaysBlock) {
      if (indent <= holidaysBlockIndent) {
        inHolidaysBlock = false;
        // fall through to process this line normally
      } else {
        // Parse holiday entries (liberal date input, § BL-121).
        const rangeMatch = leadingRange(line);
        if (rangeMatch?.rest.trim()) {
          holidays.ranges.push({
            startDate: rangeMatch.start,
            endDate: rangeMatch.end,
            label: rangeMatch.rest.trim(),
            lineNumber,
          });
          continue;
        }

        const dateMatch = leadingDate(line);
        if (dateMatch?.grain === 3 && dateMatch.rest.trim()) {
          const word = rangeWordNearMiss(dateMatch.rest, dateOrder);
          if (word)
            diagnostics.push(emit(DATE_RANGE_WORD_DX, lineNumber, { word }));
          holidays.dates.push({
            date: dateMatch.iso,
            label: dateMatch.rest.trim(),
            lineNumber,
          });
          continue;
        }

        const workweekMatch = line.match(WORKWEEK_RE);
        if (workweekMatch) {
          // Capture group 1 guaranteed by successful regex match.
          const days = parseWorkweek(workweekMatch[1]!.trim());
          if (days) {
            holidays.workweek = days;
          } else {
            warn(
              lineNumber,
              `Invalid workweek format: "${workweekMatch[1]}". Use day range like "sun-thu" or comma-separated days.`
            );
          }
          continue;
        }

        // Skip comments inside holidays
        if (COMMENT_RE.test(line)) continue;

        warn(
          lineNumber,
          `Unrecognized holiday entry: "${line}". Use a date '2024-02-19 Presidents Day' or a range '2024-05-27 -> 2024-05-29 Memorial Weekend'. (§13.3)`
        );
        continue;
      }
    }

    // ── Era block entries ─────────────────────────────────

    if (inEraBlock) {
      if (indent <= eraBlockIndent) {
        inEraBlock = false;
        // fall through to process this line normally
      } else {
        if (COMMENT_RE.test(line)) continue;
        if (!pushEra(line, lineNumber)) {
          warn(lineNumber, eraUsage(line));
        }
        continue;
      }
    }

    // ── Marker block entries ─────────────────────────────

    if (inMarkerBlock) {
      if (indent <= markerBlockIndent) {
        inMarkerBlock = false;
        // fall through to process this line normally
      } else {
        if (COMMENT_RE.test(line)) continue;
        if (!pushMarker(line, lineNumber)) {
          warn(
            lineNumber,
            `Unrecognized marker entry: "${line}". Use '<date or task name> Label [color]' (e.g. '2026-03-27 Board Review' or 'Launch Go-live green'). (§13.6)`
          );
        }
        continue;
      }
    }

    // ── Tag block entries ─────────────────────────────────

    if (inTagBlock && currentTagGroup) {
      if (indent <= tagBlockIndent) {
        // End of tag block
        inTagBlock = false;
        result.tagGroups.push(currentTagGroup);
        currentTagGroup = null;
        // fall through to process this line normally
      } else {
        // Parse tag entry: `Value color` or `Value`
        // First entry is the default unless another is marked `default`
        if (COMMENT_RE.test(line)) continue;
        const { text: cleanEntry, isDefault } = stripDefaultModifier(line);
        const colorExtracted = extractColor(
          cleanEntry,
          palette,
          diagnostics,
          lineNumber
        );
        const peeled = peelTagTreatments(
          colorExtracted.label,
          GANTT_TREATMENTS.accepted,
          GANTT_TREATMENTS.refusal,
          diagnostics,
          lineNumber
        );
        const extracted = {
          label: peeled.label,
          color: colorExtracted.color,
        };
        const color =
          extracted.color ??
          seriesColors[currentTagGroup.entries.length % seriesColors.length] ??
          '#888888';
        const isFirstEntry = currentTagGroup.entries.length === 0;
        currentTagGroup.entries.push({
          value: extracted.label,
          color,
          ...(peeled.treatments.length > 0 && {
            treatments: peeled.treatments,
          }),
          lineNumber,
        });
        if (isDefault) {
          currentTagGroup.defaultValue = extracted.label;
        } else if (isFirstEntry) {
          currentTagGroup.defaultValue = extracted.label;
        }
        continue;
      }
    }

    // ── Close blocks when indent decreases ────────────────
    // CRITICAL: close blocks BEFORE matching new elements

    // Track pop depth for sequential vs parallel arrow semantics.
    // Consecutive same-indent arrows = sequential chain.
    // Returning from a deeper subtree = parallel branch from parent.
    {
      let hadDeeperPop = false;
      let lastPoppedTaskRef: typeof lastTaskNode = null;

      while (blockStack.length > 0) {
        const top = blockStack[blockStack.length - 1]!;
        if (indent <= top.indent) {
          if (top.indent > indent) hadDeeperPop = true;
          if (top.containerType === 'task' && top.taskRef) {
            lastPoppedTaskRef = top.taskRef;
          }
          blockStack.pop();
        } else {
          break;
        }
      }

      if (hadDeeperPop) {
        // Came back from deeper subtree → parallel from parent
        for (let k = blockStack.length - 1; k >= 0; k--) {
          if (
            blockStack[k]!.containerType === 'task' &&
            blockStack[k]!.taskRef
          ) {
            lastTaskNode = blockStack[k]!.taskRef!;
            break;
          }
        }
        if (
          blockStack.length === 0 ||
          !blockStack.some((e) => e.containerType === 'task')
        ) {
          lastTaskNode = null;
        }
      } else if (lastPoppedTaskRef) {
        // Same-indent pop only → sequential from popped sibling
        lastTaskNode = lastPoppedTaskRef;
      }
      // If nothing was popped, lastTaskNode stays the same
    }

    // ── NEW-MODE: arrow / task / group / metadata parsing ──

    if (syntaxMode === 'new') {
      // 1. Arrow lines: `->`, `-3w->`, `--2w->`, `-label-> Target`
      const arrowResult = matchArrowLine(line);
      // One arrow per line (§1.7): `-> B -> C` would look for "B -> C".
      if (arrowResult && isChainedArrowLine(line)) {
        diagnostics.push(chainedArrows(lineNumber, line, 'gantt'));
        continue;
      }
      if (arrowResult?.invalid !== undefined) {
        diagnostics.push(
          invalidDependency(lineNumber, arrowResult.invalid, 'gantt')
        );
        continue;
      }
      if (arrowResult) {
        // Parse remainder as task content (name + optional duration +
        // metadata).
        const content = parseNewTaskContent(arrowResult.rest, lineNumber);

        if (content.duration || content.explicitStart) {
          // Definition + dependency: create task AND edge
          const task = makeTask(
            content.name,
            content.duration,
            content.uncertain,
            lineNumber,
            content.explicitStart,
            content.preExtracted
          );
          // Bind the alias to the peeled label (§2.2), not the quoted source.
          if (content.alias) nameAliasMap.declare(content.alias, task.label);
          nameAliasMap.noteCanonical(task.label);
          const taskNode: GanttNode = { kind: 'task', ...task };

          // Add dependency ON lastTaskNode pointing TO the new task.
          // Convention: task.dependencies[].targetName = "the task that starts after this task finishes"
          if (lastTaskNode) {
            // Point at the task's final label, so a quoted declaration and a
            // bare reference resolve to the one task (§2.2).
            lastTaskNode.dependencies.push({
              targetName: task.label,
              ...(arrowResult.lag !== undefined && { offset: arrowResult.lag }),
              lineNumber,
            });
          }

          currentContainer().push(taskNode);
          const writableTask = taskNode as Writable<
            GanttNode & { kind: 'task' }
          >;
          lastTaskNode = writableTask;
          blockStack.push({
            node: taskNode as unknown as Writable<GanttGroup>,
            indent,
            containerType: 'task',
            taskRef: writableTask,
          });
        } else {
          // Reference only: dependency edge from lastTaskNode to target.
          // The target body may carry offset metadata in the §1.4
          // (`Target offset: 2bd`) form.
          if (lastTaskNode) {
            const depBody = arrowResult.rest;
            let targetSegment: string;
            let meta: Record<string, string>;
            {
              const depRegistry = withTagAliases(
                GANTT_REGISTRY,
                new Set(metaAliasMap.keys())
              );
              const split = splitNameAndMeta(
                depBody.trim(),
                depRegistry,
                metaAliasMap
              );
              warnUnknownMetaKeys(
                split.meta,
                depRegistry,
                (msg, code) => warn(lineNumber, msg, code),
                split.name
              );
              targetSegment = split.name;
              meta = split.meta;
            }
            // Peel after the metadata split — the quotes shield the name's
            // reserved characters up to here (§2.2).
            const targetName = resolveAliasTarget(
              peelQuotedName(targetSegment)
            );
            let offset: Offset | undefined = arrowResult.lag;

            if (meta['lag'] || meta['lead']) {
              const key = meta['lag'] ? 'lag' : 'lead';
              softError(
                lineNumber,
                `"${key}" is no longer supported — use "offset: ${meta[key]}" instead.${key === 'lead' ? ' Negate the value for lead behavior: "offset: -...".' : ''}`
              );
            }
            if (meta['offset']) {
              const raw = meta['offset'];
              if (raw.trim().startsWith('+')) {
                warn(
                  lineNumber,
                  `Invalid offset: "${raw}". Explicit "+" is not supported — use "${raw.trim().slice(1)}" instead.`
                );
              } else {
                offset = parseOffset(raw) ?? undefined;
                if (!offset) {
                  warn(
                    lineNumber,
                    `Invalid offset: "${raw}". Expected format like "3bd", "-5d", or "0bd".`
                  );
                }
              }
            }

            lastTaskNode.dependencies.push({
              targetName,
              ...(offset !== undefined && { offset }),
              lineNumber,
            });
          } else {
            softError(
              lineNumber,
              `Arrow '-> ${content.name}' has no source task — indent it under the task it follows (e.g. 'Design 5bd' then indented '-> ${content.name} 3bd'). (§13)`
            );
          }
        }
        continue;
      }

      // 2. Scope-based metadata: indented `key: value` under a task
      if (indent > 0 && lastTaskNode) {
        const colonIdx = line.indexOf(':');
        if (colonIdx > 0) {
          const candidateKey = line.substring(0, colonIdx).trim().toLowerCase();
          const registry = withTagAliases(
            GANTT_REGISTRY,
            new Set(metaAliasMap.keys())
          );
          const resolvedKey =
            metaAliasMap.get(normalizeName(candidateKey)) ?? candidateKey;
          if (isReservedKey(registry, resolvedKey)) {
            const value = line.substring(colonIdx + 1).trim();
            // Attach to the owning task (walk up block stack)
            const ownerTask =
              findOwningTask(blockStack, indent) ?? lastTaskNode;
            if (ownerTask) {
              const mutableMeta = ownerTask.metadata as Record<string, string>;
              if (resolvedKey === 'progress') {
                const p = parseFloat(value);
                if (!Number.isNaN(p)) {
                  (ownerTask as Writable<GanttTask>).progress = p;
                }
              } else if (resolvedKey === 'offset') {
                const off = parseOffsetPrefix(value) ?? parseOffset(value);
                if (off) (ownerTask as Writable<GanttTask>).offset = off;
              } else {
                mutableMeta[resolvedKey] = value;
              }
            }
            continue;
          }
        }
      }

      // 3. Comment under a task
      if (lastTaskNode && indent > 0 && COMMENT_RE.test(line)) {
        const commentText = line.replace(/^\/\/\s?/, '');
        lastTaskNode.comment = lastTaskNode.comment
          ? lastTaskNode.comment + '\n' + commentText
          : commentText;
        continue;
      }

      // 4. Top-level comment
      if (COMMENT_RE.test(line)) continue;

      // 5. Skip to shared header options (holidays, tags, eras, markers, options)
      // These are handled below in the shared section. Fall through to them.
      // But first check for: era/marker with offsets, offset+group, offset+task, group, positional task

      // 6. Era with offset: `era +4w -> +8w Label [color]`
      const eraOffsetMatch = line.match(ERA_OFFSET_RE);
      if (eraOffsetMatch) {
        const startOff = parseOffsetPrefix('+' + eraOffsetMatch[1]!);
        const endOff = parseOffsetPrefix('+' + eraOffsetMatch[2]!);
        const eraLabelRaw = eraOffsetMatch[3]!.trim();
        const eraExtracted = extractColor(
          eraLabelRaw,
          palette,
          diagnostics,
          lineNumber
        );
        result.eras.push({
          startDate: '',
          endDate: '',
          label: peelQuotedName(eraExtracted.label),
          color: eraExtracted.color ?? null,
          lineNumber,
          ...(startOff && { offsetStart: startOff }),
          ...(endOff && { offsetEnd: endOff }),
        });
        continue;
      }

      // 7. Marker with offset: `marker +10w Label [color]`
      const markerOffsetMatch = line.match(MARKER_OFFSET_RE);
      if (markerOffsetMatch) {
        const dateOff = parseOffsetPrefix('+' + markerOffsetMatch[1]!);
        const markerLabelRaw = markerOffsetMatch[2]!.trim();
        const markerExtracted = extractColor(
          markerLabelRaw,
          palette,
          diagnostics,
          lineNumber
        );
        result.markers.push({
          date: '',
          label: peelQuotedName(markerExtracted.label),
          color: markerExtracted.color ?? null,
          lineNumber,
          ...(dateOff && { offsetDate: dateOff }),
        });
        continue;
      }

      // Fall through to shared sections (holidays, tags, date-based eras/markers,
      // options). They will continue if matched. If nothing matches, we reach
      // the new-mode task/group section below (after shared options).
    }

    // ── Top-level comment ─────────────────────────────────

    if (COMMENT_RE.test(line)) continue;

    // ── Universal date directives (§ BL-121, pre-scanned above) ──
    // Consumed here so they don't fall through to the unknown-option warning.
    if (
      /^date-order\s+(mdy|dmy)$/.test(line) ||
      /^year\s+\d{1,4}$/.test(line) ||
      line === 'no-current-year'
    ) {
      result.options.optionLineNumbers[line.split(/\s+/)[0]!] = lineNumber;
      continue;
    }

    // ── Header options ────────────────────────────────────

    if (line === 'holiday' || line === 'holidays') {
      inHolidaysBlock = true;
      holidaysBlockIndent = indent;
      result.options.holidaysLineNumber = lineNumber;
      continue;
    }

    // Single-line holiday: `holiday 2024-12-25 Christmas` (liberal date input).
    const holidayInlinePrefix = line.match(/^holiday\s+(.+)$/);
    if (holidayInlinePrefix) {
      const ld = leadingDate(holidayInlinePrefix[1]!);
      if (ld?.grain === 3 && ld.rest.trim()) {
        holidays.dates.push({
          date: ld.iso,
          label: ld.rest.trim(),
          lineNumber,
        });
        result.options.holidaysLineNumber ??= lineNumber;
        continue;
      }
    }

    // Tag block heading
    const tagMatch = matchTagBlockHeading(line);
    if (tagMatch) {
      inTagBlock = true;
      tagBlockIndent = indent;
      currentTagGroup = {
        name: tagMatch.name,
        ...(tagMatch.alias !== undefined && { alias: tagMatch.alias }),
        entries: [],
        lineNumber,
      };
      if (tagMatch.alias) {
        metaAliasMap.set(
          normalizeName(tagMatch.alias),
          tagAttrKey(tagMatch.name)
        );
      }
      metaAliasMap.set(normalizeName(tagMatch.name), tagAttrKey(tagMatch.name));
      continue;
    }

    // Top-level workweek (outside holiday block)
    const topWorkweekMatch = line.match(WORKWEEK_RE);
    if (topWorkweekMatch) {
      // Capture group 1 guaranteed by successful regex match.
      const days = parseWorkweek(topWorkweekMatch[1]!.trim());
      if (days) {
        holidays.workweek = days;
      } else {
        warn(
          lineNumber,
          `Invalid workweek format: "${topWorkweekMatch[1]}". Use day range like "sun-thu" or comma-separated days.`
        );
      }
      continue;
    }

    // Era block: bare `era` keyword starts a block
    if (line === 'era') {
      inEraBlock = true;
      eraBlockIndent = indent;
      continue;
    }

    // Era (inline, liberal date input)
    const eraInlinePrefix = line.match(/^era\s+(.+)$/);
    if (eraInlinePrefix) {
      if (!pushEra(eraInlinePrefix[1]!, lineNumber)) {
        softError(lineNumber, eraUsage(line));
      }
      continue;
    }

    // Marker block: bare `marker` keyword starts a block
    if (line === 'marker') {
      inMarkerBlock = true;
      markerBlockIndent = indent;
      continue;
    }

    // Marker (inline, liberal date input)
    const markerInlinePrefix = line.match(/^marker\s+(.+)$/);
    if (markerInlinePrefix) {
      if (pushMarker(markerInlinePrefix[1]!, lineNumber)) continue;
    }

    // ── New-syntax task: `Name duration: Xd` or `Name start: DATE` ─
    {
      const registry = withTagAliases(
        GANTT_REGISTRY,
        new Set(metaAliasMap.keys())
      );
      const split = splitNameAndMeta(
        line,
        registry,
        metaAliasMap,
        undefined,
        diagnostics,
        lineNumber
      );
      warnUnknownMetaKeys(
        split.meta,
        registry,
        (msg, code) => warn(lineNumber, msg, code),
        split.name
      );
      const rawDur = split.meta['duration'];
      const rawStart = split.meta['start'];

      if (rawDur !== undefined || rawStart !== undefined) {
        let duration: Duration | null = null;
        let uncertain = false;

        if (rawDur !== undefined) {
          const uncertainMatch = rawDur.match(/^(.+)\?$/);
          const durStr = uncertainMatch ? uncertainMatch[1]! : rawDur;
          if (uncertainMatch) uncertain = true;
          duration = durationKey(durStr, lineNumber);
          if (!duration) {
            softError(
              lineNumber,
              `Invalid duration: "${rawDur}". Expected format like "30bd", "5d", "1.5w".`
            );
            continue;
          }
        }

        let explicitStart: string | undefined;
        if (rawStart !== undefined) {
          const sd = wholeDate(rawStart, 3);
          if (!sd) {
            softError(
              lineNumber,
              `Invalid start date: "${rawStart}". Expected a date like YYYY-MM-DD, 7/4, or Jul 4 (optionally with HH:MM).`
            );
            continue;
          }
          explicitStart = sd.iso;
        }

        const taskName = split.name.trim();
        if (!taskName) {
          softError(lineNumber, `Task name cannot be empty.`);
          continue;
        }

        const preExtracted = { ...split.meta };
        delete preExtracted['duration'];
        delete preExtracted['start'];
        if (split.color) preExtracted['color'] = split.color;

        const task = makeTask(
          taskName,
          duration,
          uncertain,
          lineNumber,
          explicitStart,
          preExtracted
        );
        // Bind the alias to the peeled label (§2.2), not the quoted source.
        if (split.alias) nameAliasMap.declare(split.alias, task.label);
        nameAliasMap.noteCanonical(task.label);
        const taskNode: GanttNode = { kind: 'task', ...task };
        currentContainer().push(taskNode);
        const writableTaskN = taskNode as Writable<
          GanttNode & { kind: 'task' }
        >;
        lastTaskNode = writableTaskN;
        blockStack.push({
          node: taskNode as unknown as Writable<GanttGroup>,
          indent,
          containerType: 'task',
          taskRef: writableTaskN,
        });
        continue;
      }
    }

    // Options — space-separated: `start 2024-04-01`, `title My Plan`
    // Boolean options: bare keyword = on, `no-X` = off
    const optNoColonMatch = line.match(/^([a-z][a-z0-9-]*)\s+(.+)$/);
    const bareKeyword = line.match(/^([a-z][a-z0-9-]*)$/);

    // Bare `now-marker` has no value: an error naming `now-marker now`.
    if (bareKeyword?.[1] === NOW_MARKER_KEYWORD) {
      result.options.optionLineNumbers[NOW_MARKER_KEYWORD] = lineNumber;
      parseNowMarker('', lineNumber, diagnostics);
      continue;
    }

    // Bare boolean keywords
    // Capture group 1 guaranteed by successful regex match.
    if (bareKeyword && KNOWN_BOOLEANS.has(bareKeyword[1]!)) {
      const key = bareKeyword[1]!;
      result.options.optionLineNumbers[key] = lineNumber;
      switch (key) {
        case 'critical-path':
          result.options.criticalPath = true;
          break;
        case 'fill-solid':
          result.options.fillMode = 'solid';
          break;
        case 'fill-outline':
          result.options.fillMode = 'outline';
          break;
        case 'fill-tint':
          result.options.fillMode = undefined;
          break;
        case 'no-title':
          result.options.noTitle = true;
          break;
        case 'no-legend':
          result.options.noLegend = true;
          break;
        case 'legend-inline':
          result.options.legendInline = true;
          break;
      }
      continue;
    }

    // Negated booleans: `no-dependencies`, `no-critical-path`
    // Capture group 1 guaranteed by successful regex match.
    if (bareKeyword?.[1]!.startsWith('no-')) {
      const base = bareKeyword[1]!.substring(3);
      if (KNOWN_BOOLEANS.has(base)) {
        result.options.optionLineNumbers[base] = lineNumber;
        switch (base) {
          case 'dependencies':
            result.options.dependencies = false;
            break;
          case 'critical-path':
            result.options.criticalPath = false;
            break;
        }
        continue;
      }
    }

    // Capture groups 1-2 guaranteed by successful regex match. The removed
    // `start`/`sort` (#3430) claim a line only in their old shape, so a task
    // named `Sort Plunder 1sprint` or `Start Build 3d` stays a task.
    if (
      optNoColonMatch &&
      isKnownOption(optNoColonMatch[1]!) &&
      !isTaskNamedLikeRemovedOption(optNoColonMatch[1]!, optNoColonMatch[2]!)
    ) {
      const key = optNoColonMatch[1]!;
      const value = optNoColonMatch[2]!.trim();
      result.options.optionLineNumbers[key] = lineNumber;

      switch (key) {
        // `start-date` (decision #48, pert parity). The removed bare
        // `start` (#3430) names it.
        case 'start':
          diagnostics.push(
            removedSpellingWarning(line.trim(), lineNumber, {
              suggestion: `start-date ${value}`,
            })
          );
          break;
        case 'start-date': {
          // Liberal input → canonical ISO (§ BL-121). Unparseable input is an
          // error and leaves the chart undated: passed through verbatim it
          // became an Invalid Date, and render never returned (#3522).
          const sd = wholeDate(value);
          if (!sd) {
            softError(
              lineNumber,
              `Invalid start-date: "${value}". Expected a date like YYYY-MM-DD, 7/4, or Jul 4 (optionally with HH:MM).`
            );
          } else {
            result.options.start = sd.iso;
          }
          break;
        }
        case 'now-marker':
          result.options.nowMarker =
            parseNowMarker(value, lineNumber, diagnostics, {
              dateOrder,
              year: baseYear,
            }) ?? result.options.nowMarker;
          break;
        case 'critical-path':
          result.options.criticalPath = true;
          break;
        case 'dependencies':
          // Boolean with value — but `dependencies` is now default ON, so only `no-dependencies` turns it off
          result.options.dependencies = true;
          break;
        // The removed `sort tag:Group` / `sort tag` (#3430) names `lane-by`.
        case 'sort':
          diagnostics.push(
            removedSpellingWarning(line.trim(), lineNumber, {
              suggestion: removedSortSuggestion(value),
            })
          );
          break;
        // `lane-by <group>`: the swimlane-axis directive (view-state) —
        // enables tag swimlanes on the named group.
        case 'lane-by':
          result.options.sort = 'tag';
          result.options.defaultSwimlaneGroup = value.trim() || null;
          break;
        case 'active-tag':
          result.options.activeTag = value;
          break;
        case 'sprint-length': {
          const dur = parseDuration(value);
          if (!dur) {
            warn(
              lineNumber,
              `Invalid sprint-length value: "${value}". Expected a duration like "2w" or "10d".`
            );
          } else if (dur.unit !== 'd' && dur.unit !== 'w') {
            warn(
              lineNumber,
              `sprint-length only accepts "d" or "w" units, got "${dur.unit}".`
            );
          } else if (dur.amount <= 0) {
            warn(lineNumber, `sprint-length must be greater than 0.`);
          } else if (
            !Number.isInteger(dur.amount * (dur.unit === 'w' ? 7 : 1))
          ) {
            warn(
              lineNumber,
              `sprint-length must resolve to a whole number of days.`
            );
          } else {
            result.options.sprintLength = dur;
            sprintLengthLine = lineNumber;
          }
          break;
        }
        case 'sprint-number': {
          const n = Number(value);
          if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
            warn(
              lineNumber,
              `sprint-number must be a positive integer, got "${value}".`
            );
          } else {
            result.options.sprintNumber = n;
          }
          break;
        }
        case 'sprint-start': {
          const ss = wholeDate(value, 3);
          if (!ss || ss.hasTime) {
            warn(
              lineNumber,
              `sprint-start requires a full date (e.g. YYYY-MM-DD, 7/4, or Jul 4), got "${value}".`
            );
          } else if (Number.isNaN(new Date(ss.iso + 'T00:00:00').getTime())) {
            warn(lineNumber, `sprint-start is not a valid date: "${value}".`);
          } else {
            result.options.sprintStart = ss.iso;
          }
          break;
        }
      }
      continue;
    }

    // ── NEW-MODE: offset prefix + group / positional task ──

    if (syntaxMode === 'new') {
      // Check for offset prefix: `+4w [Group]` or `+4w Task 30bd`
      let restAfterOffset = line;
      let lineOffset: Offset | undefined;
      const offMatch = line.match(OFFSET_PREFIX_RE);
      if (offMatch) {
        lineOffset = parseOffsetPrefix('+' + offMatch[1]!) ?? undefined;
        restAfterOffset = offMatch[2]!;
      }

      // Group: `[GroupName]` with optional offset
      const gm = restAfterOffset.match(GROUP_RE);
      if (gm) {
        if (
          blockStack.length > 0 &&
          blockStack[blockStack.length - 1]!.containerType === 'task'
        ) {
          softError(
            lineNumber,
            `Cannot nest a group inside a task. Groups must be inside other groups.`
          );
          continue;
        }
        let afterBrackets = gm[2]!.trim();
        // Canonical bare `collapsed` trailing flag (§1.8, decision #48) —
        // peeled from the tail before the metadata split. Case-sensitive
        // lowercase; bracketed names never collide.
        let collapsed = false;
        const barePeel = peelTrailingCollapsedFlag(afterBrackets);
        if (barePeel.collapsed) {
          collapsed = true;
          afterBrackets = barePeel.rest;
        }
        let metadata: Record<string, string> = {};
        // A trailing colour word colours the group (§1.8, #3470).
        let groupColor: string | null = null;
        if (afterBrackets) {
          const groupRegistry = withTagAliases(
            GANTT_REGISTRY,
            new Set(metaAliasMap.keys())
          );
          // `afterBrackets` is the same-line metadata tail; run it through
          // splitNameAndMeta with a placeholder name so only the meta region
          // is parsed (§1.4 same-line `key: value`).
          const split = splitNameAndMeta(
            `_ ${afterBrackets}`,
            groupRegistry,
            metaAliasMap,
            undefined,
            result.diagnostics,
            lineNumber
          );
          warnUnknownMetaKeys(
            split.meta,
            groupRegistry,
            (msg, code) => warn(lineNumber, msg, code),
            split.name
          );
          metadata = split.meta;
          if (split.color !== undefined)
            groupColor = resolveColor(split.color, palette);
        }
        // The removed `[Group] collapsed: true` metadata (#3430; the bare
        // trailing flag peeled above is the one spelling): warn and drop it.
        if (metadata['collapsed'] !== undefined) {
          diagnostics.push(
            removedCollapsedWarning(metadata['collapsed'], lineNumber)
          );
          delete metadata['collapsed'];
        }
        const groupPeeled = peelAsAlias(gm[1]!.trim());
        // §2.2 quoting escapes reserved characters in the group name; the
        // bracket contents carry no other token decisions, and the metadata
        // tail was split off above, so this is the late point for the peel.
        const groupName = peelQuotedName(groupPeeled.head);
        // §1.8 (#3468): groups nest at most MAX_GROUP_DEPTH deep. A deeper
        // one is not opened; its tasks join the group above.
        const outer = currentGroupPath();
        if (outer.length >= MAX_GROUP_DEPTH) {
          diagnostics.push(
            groupTooDeep(
              lineNumber,
              groupName,
              outer.length + 1,
              outer[outer.length - 1]!
            )
          );
          continue;
        }
        if (groupPeeled.alias)
          nameAliasMap.declare(groupPeeled.alias, groupName);
        nameAliasMap.noteCanonical(groupName);
        const group: Writable<GanttGroup> = {
          name: groupName,
          color: groupColor,
          metadata,
          ...(lineOffset && { offset: lineOffset }),
          ...(collapsed && { collapsed: true }),
          lineNumber,
          children: [],
        };
        const groupNode: GanttNode = { kind: 'group', ...group };
        currentContainer().push(groupNode);
        blockStack.push({
          node: groupNode as unknown as Writable<GanttGroup>,
          indent,
          containerType: 'group',
        });
        lastTaskNode = null;
        continue;
      }

      // A flat `A -> B` (§1.7): gantt arrows are indented under their
      // source task, so this would otherwise be a task named "A -> B".
      {
        const flat = flatArrow(lineNumber, restAfterOffset, 'task', 'gantt');
        if (flat) {
          diagnostics.push(flat);
          continue;
        }
      }

      // Positional task: `[+offset] Name Duration [metadata]`
      // Also handles milestones: `Launch 0d`, offset tasks: `+4w Task 30bd`
      {
        const content = parseNewTaskContent(restAfterOffset, lineNumber);
        if (
          content.name &&
          !content.duration &&
          !content.explicitStart &&
          !lineOffset
        ) {
          diagnostics.push(
            unrecognizedLine(lineNumber, line, {
              expected: `Expected a task with a duration or start (e.g., "${content.name} 5d"), group brackets (e.g., "[Group]"), or a known option.`,
            })
          );
          continue;
        }
        if (content.name || content.duration || content.explicitStart) {
          const task = makeTask(
            content.name,
            content.duration,
            content.uncertain,
            lineNumber,
            content.explicitStart,
            content.preExtracted
          );
          // Bind the alias to the peeled label (§2.2), not the quoted source.
          if (content.alias) nameAliasMap.declare(content.alias, task.label);
          nameAliasMap.noteCanonical(task.label);
          if (lineOffset) {
            (task as Writable<GanttTask>).offset = lineOffset;
          }
          const taskNode: GanttNode = { kind: 'task', ...task };
          currentContainer().push(taskNode);
          const writableTask = taskNode as Writable<
            GanttNode & { kind: 'task' }
          >;
          lastTaskNode = writableTask;
          blockStack.push({
            node: taskNode as unknown as Writable<GanttGroup>,
            indent,
            containerType: 'task',
            taskRef: writableTask,
          });
          continue;
        }
      }

      // If nothing matched in new mode, emit error
      softError(
        lineNumber,
        `Expected task (e.g., "Task Name 5d"), arrow (e.g., "-> Task 3w"), group (e.g., "[Group]"), or directive. Got: "${line}"`
      );
      continue;
    }
  }

  // ── Finalize ────────────────────────────────────────────

  // Push final tag group if still open
  if (currentTagGroup) {
    result.tagGroups.push(currentTagGroup);
  }

  // Shared end-of-parse normalization: peels §2.2 quoting off every value so
  // a declared `"High | Risk"` matches the assignment side, which peels too.
  // Colors are already assigned above (gantt fills a bare value from its own
  // series rotation), so the auto-color half of this pass is a no-op here.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  // If no chart type was declared, that's acceptable (inferred from context)

  // Validate lane-by: it needs tag groups
  if (result.options.sort === 'tag' && result.tagGroups.length === 0) {
    warn(0, 'lane-by has no effect — no tag groups defined.');
    result.options.sort = 'default';
  }

  validateTagGroupNames(result.tagGroups, warn, (line, msg) => {
    const diag = makeDgmoError(line, msg);
    diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  });

  // `active-tag <group>` must name a declared tag group — warn (never error)
  // when it doesn't, or the chart silently renders in flat neutral colours and
  // reads as "tags aren't working" rather than "you spelled it wrong".
  const activeTagWarning = activeTagNoMatchMessage(
    result.options.activeTag,
    result.tagGroups
  );
  if (activeTagWarning) {
    warn(
      result.options.optionLineNumbers['active-tag'] ?? 1,
      activeTagWarning,
      'W_ACTIVE_TAG_NO_MATCH'
    );
  }

  // ── Undated chart: calendar-bound items have no axis to sit on ──
  // With no `start-date` the axis counts Week N / Month N / Quarter N, so a
  // dated now-marker, holiday or marker has nowhere to land: warn and drop.
  if (!result.options.start) {
    const dropped = (line: number, what: string): void =>
      warn(
        line,
        `${what} needs a calendar, and this chart has no start-date — it is ignored. Add a start-date to use it.`
      );
    if (result.options.nowMarker) {
      dropped(result.options.nowMarker.lineNumber, 'now-marker');
      result.options.nowMarker = null;
    }
    for (const h of [...holidays.dates, ...holidays.ranges]) {
      dropped(h.lineNumber, `Holiday "${h.label}"`);
    }
    holidays.dates = [];
    holidays.ranges = [];
    const dated = result.markers.filter((m) => m.date !== '');
    for (const m of dated) dropped(m.lineNumber, `Marker "${m.label}"`);
    if (dated.length > 0) {
      const keep = result.markers.filter((m) => m.date === '');
      result.markers.length = 0;
      result.markers.push(...keep);
    }
    const datedEras = result.eras.filter((e) => e.startDate || e.endDate);
    for (const e of datedEras) {
      dropped(e.lineNumber, e.label ? `Era "${e.label}"` : 'Era');
    }
    if (datedEras.length > 0) {
      const keep = result.eras.filter((e) => !e.startDate && !e.endDate);
      result.eras.length = 0;
      result.eras.push(...keep);
    }
  }

  // ── Sprint mode detection ──────────────────────────────
  const hasSprintOption =
    result.options.sprintLength !== null ||
    result.options.sprintNumber !== null ||
    result.options.sprintStart !== null;

  const hasSprintUnit = hasSprintDurationUnit(result.nodes);

  if (hasSprintOption) {
    result.options.sprintMode = 'explicit';
  } else if (hasSprintUnit) {
    result.options.sprintMode = 'auto';
  }

  // Apply defaults when sprint mode is active
  if (result.options.sprintMode) {
    result.options.sprintLength ??= { amount: 2, unit: 'w' };
    result.options.sprintNumber ??= 1;
    // sprintStart defaults to chart start or today — handled in calculator
  }

  // Alias namespace rules (§2A.2) — decidable only once the whole
  // source has been read.
  result.diagnostics.push(...nameAliasMap.finish());

  capGanttTasks(result);
  capGanttSpans(result, sprintLengthLine);

  return result;

  // ── Helper: match arrow line (new syntax) ──────────────

  interface ArrowMatch {
    rest: string;
    lag?: Offset | undefined;
    /** Text in the arrow's slot that is not a lag or a lead (#3447). */
    invalid?: string | undefined;
  }

  function matchArrowLine(trimmedLine: string): ArrowMatch | null {
    // Lead arrow: `--2w-> Rest` (negative lag)
    const leadMatch = trimmedLine.match(LEAD_ARROW_RE);
    if (leadMatch) {
      const dur = parseDuration(leadMatch[1]!);
      const match: ArrowMatch = { rest: leadMatch[2]! };
      if (dur) match.lag = { duration: dur, direction: -1 };
      return match;
    }
    // Lag arrow: `-3w-> Rest` (positive lag)
    const lagMatch = trimmedLine.match(LAG_ARROW_RE);
    if (lagMatch) {
      const dur = parseDuration(lagMatch[1]!);
      const match: ArrowMatch = { rest: lagMatch[2]! };
      if (dur) match.lag = { duration: dur, direction: 1 };
      return match;
    }
    // Basic arrow: `-> Rest`
    const basicMatch = trimmedLine.match(BASIC_ARROW_RE);
    if (basicMatch) {
      return { rest: basicMatch[1]! };
    }
    // Any other text in the slot (`-SS+2d->`, `-blocks->`) is not a
    // dependency gantt reads: the caller refuses the line (#3447).
    const slotMatch = trimmedLine.match(SLOT_ARROW_RE);
    if (slotMatch) {
      return { rest: slotMatch[2]!, invalid: slotMatch[1]!.trim() };
    }
    return null;
  }

  // ── Helper: parse new task content (positional duration) ─

  interface NewTaskContent {
    name: string;
    duration: Duration | null;
    uncertain: boolean;
    explicitStart?: string | undefined;
    preExtracted: Record<string, string>;
    /**
     * TD-18 alias peeled by `splitNameAndMeta`. Carried out so the caller can
     * bind it once the task's final label is known — dropping it here is what
     * made `Hull Repairs 12bd as hr` accept the alias and then resolve `-> hr`
     * to nothing, deleting the dependency with no diagnostic. The alias never
     * survives to `makeTask`'s peel (`peelAsAlias`), because the positional-duration
     * scan has already rewritten the name by then.
     */
    alias?: string | undefined;
  }

  function parseNewTaskContent(rawContent: string, ln: number): NewTaskContent {
    const registry = withTagAliases(
      GANTT_REGISTRY,
      new Set(metaAliasMap.keys())
    );
    const split = splitNameAndMeta(
      rawContent,
      registry,
      metaAliasMap,
      undefined,
      diagnostics,
      ln
    );
    warnUnknownMetaKeys(
      split.meta,
      registry,
      (msg, code) => warn(ln, msg, code),
      split.name
    );

    let name = split.name;
    let duration: Duration | null = null;
    let uncertain = false;
    let explicitStart: string | undefined;
    const metadata = { ...split.meta };

    // Check for explicit `duration:` key (fallback for ambiguous names)
    if (metadata['duration']) {
      const durStr = metadata['duration'];
      const uncertainMatch = durStr.match(/^(.+)\?$/);
      const cleanDur = uncertainMatch ? uncertainMatch[1]! : durStr;
      if (uncertainMatch) uncertain = true;
      duration = durationKey(cleanDur, ln);
      if (!duration) {
        softError(
          ln,
          `Invalid duration: "${durStr}". Expected format like "30bd", "5d", "1.5w".`
        );
      }
      delete metadata['duration'];
    }

    // Check for explicit `start:` key
    if (metadata['start']) {
      const raw = metadata['start'];
      const sd = wholeDate(raw, 3);
      if (!sd) {
        softError(
          ln,
          `Invalid start date: "${raw}". Expected a date like YYYY-MM-DD, 7/4, or Jul 4.`
        );
      } else {
        explicitStart = sd.iso;
      }
      delete metadata['start'];
    }

    // Right-to-left scan for positional duration (only if no explicit keys)
    if (!duration && !explicitStart) {
      const tokens = name.split(/\s+/).filter(Boolean);
      for (let j = tokens.length - 1; j >= 0; j--) {
        // A removed sprint duration, `5s` (#3430) or `5sp` (#3492), names `5sprint`.
        const sprint = removedSprintSuffix(tokens[j]!);
        if (sprint) {
          diagnostics.push(
            removedSpellingWarning(tokens[j]!, ln, { suggestion: sprint })
          );
          name = tokens.slice(0, j).join(' ');
          break;
        }
        const m = tokens[j]!.match(DURATION_TOKEN_RE);
        if (m) {
          // `sprint` is the sprint suffix; internally a sprint is unit `s`.
          const unit = (m[2] === 'sprint' ? 's' : m[2]) as DurationUnit;
          duration = { amount: parseFloat(m[1]!), unit };
          uncertain = !!m[3];
          name = tokens.slice(0, j).join(' ');
          break;
        }
      }
      // `Design 3 days` (§2B.7, #3493): words are not a duration. An error
      // naming `3d`, and the value applies so the chart still schedules.
      if (!duration && tokens.length >= 3) {
        const words = tokens.slice(-2);
        const fix = durationWordsFix(
          words[0]!,
          words[1]!,
          SCHEDULE_DURATION_UNITS
        );
        if (fix) {
          diagnostics.push(
            emit(DURATION_WORDS_DX, ln, { words: words.join(' '), fix })
          );
          duration = parseDuration(fix);
          name = tokens.slice(0, -2).join(' ');
        }
      }
    }

    // Build pre-extracted metadata (color, remaining keys)
    const preExtracted = { ...metadata };
    if (split.color) preExtracted['color'] = split.color;

    return {
      name: name.trim(),
      duration,
      uncertain,
      explicitStart,
      preExtracted,
      alias: split.alias,
    };
  }

  // ── Helper: find owning task for scope-based metadata ───

  function findOwningTask(
    stack: BlockEntry[],
    metaIndent: number
  ): Writable<GanttNode & { kind: 'task' }> | null {
    for (let k = stack.length - 1; k >= 0; k--) {
      const entry = stack[k]!;
      if (
        entry.containerType === 'task' &&
        entry.taskRef &&
        entry.indent < metaIndent
      ) {
        return entry.taskRef;
      }
    }
    return null;
  }

  // ── Helper: create a task ───────────────────────────────

  function makeTask(
    labelRaw: string,
    duration: Duration | null,
    uncertain: boolean,
    ln: number,
    explicitStart?: string,
    preExtractedMeta?: Record<string, string>
  ): GanttTask {
    // TD-18: peel optional `as <alias>` from the label.
    const peeled = peelAsAlias(labelRaw.trim());
    let label = peeled.head;

    // Check for reserved keyword
    if (label.toLowerCase() === 'parallel') {
      softError(
        ln,
        `"parallel" is a reserved keyword and cannot be used as a task name.`
      );
    }

    const metadata: Record<string, string> = {};

    // §1.4 unified metadata grammar — pick up the same-line form
    // (`Name key: value`) by running splitNameAndMeta on the label.
    {
      const registry = withTagAliases(
        GANTT_REGISTRY,
        new Set(metaAliasMap.keys())
      );
      const split = splitNameAndMeta(
        label,
        registry,
        metaAliasMap,
        undefined,
        result.diagnostics,
        ln
      );
      warnUnknownMetaKeys(
        split.meta,
        registry,
        (msg, code) => warn(ln, msg, code),
        split.name
      );
      if (Object.keys(split.meta).length > 0) {
        label = split.name;
        Object.assign(metadata, split.meta);
      }
    }

    // §2.2 quoting is the escape hatch for a reserved character in a name —
    // the quotes are syntax, never label text. Peeled here, last: the
    // positional-duration scan and the metadata split above both need the
    // quotes intact (`"Rev 5d" 3d` keeps `5d` out of the duration scan).
    label = peelQuotedName(label);
    if (peeled.alias) nameAliasMap.declare(peeled.alias, label);
    nameAliasMap.noteCanonical(label);

    if (preExtractedMeta) {
      Object.assign(metadata, preExtractedMeta);
    }

    // Extract progress from metadata or shorthand
    let progress: number | null = null;
    if (metadata['progress']) {
      progress = parseFloat(metadata['progress']);
      delete metadata['progress'];
    }

    // Reject lag/lead — use offset instead
    if (metadata['lag'] || metadata['lead']) {
      const key = metadata['lag'] ? 'lag' : 'lead';
      softError(
        ln,
        `"${key}" is no longer supported — use "offset: ${metadata[key]}" instead.${key === 'lead' ? ' Negate the value for lead behavior: "offset: -...".' : ''}`
      );
    }

    // Extract task-level offset from metadata
    let taskOffset: Offset | undefined;
    if (metadata['offset']) {
      const raw = metadata['offset'];
      if (raw.trim().startsWith('+')) {
        warn(
          ln,
          `Invalid offset: "${raw}". Explicit "+" is not supported — use "${raw.trim().slice(1)}" instead.`
        );
      } else {
        taskOffset = parseOffset(raw) ?? undefined;
        if (!taskOffset) {
          warn(
            ln,
            `Invalid offset: "${raw}". Expected format like "3bd", "-5d", or "0bd".`
          );
        }
      }
      delete metadata['offset'];
    }

    // Inherit metadata from parent groups (tag inheritance)
    const groupPath = currentGroupPath();
    const inheritedMeta: Record<string, string> = {};
    for (const entry of blockStack) {
      if (entry.containerType === 'group') {
        const groupNode = entry.node as GanttGroup;
        Object.assign(inheritedMeta, groupNode.metadata);
      }
      // parallel blocks are transparent for tags — skip
    }
    // Task's own metadata overrides inherited
    const effectiveMetadata = { ...inheritedMeta, ...metadata };

    const id = `task_${taskIdCounter++}`;

    return {
      id,
      label,
      duration,
      ...(explicitStart !== undefined && { explicitStart }),
      uncertain,
      progress,
      ...(taskOffset !== undefined && { offset: taskOffset }),
      isDefinition: duration !== null || explicitStart !== undefined,
      dependencies: [],
      metadata: effectiveMetadata,
      lineNumber: ln,
      groupPath,
    };
  }
}

// ── Utility: parse workweek string ────────────────────────

// Own properties only: a name such as `constructor` or `__proto__` must not
// resolve to an inherited Object.prototype value (#2192).
function lookupWeekday(name: string): Weekday | undefined {
  return Object.hasOwn(WEEKDAY_MAP, name) ? WEEKDAY_MAP[name] : undefined;
}

function parseWorkweek(s: string): Weekday[] | null {
  // Try range format: "sun-thu"
  const rangeParts = s.toLowerCase().split('-');
  if (rangeParts.length === 2) {
    // In-bounds by length === 2 check.
    const start = lookupWeekday(rangeParts[0]!.trim());
    const end = lookupWeekday(rangeParts[1]!.trim());
    if (start && end) {
      const allDays: Weekday[] = [
        'mon',
        'tue',
        'wed',
        'thu',
        'fri',
        'sat',
        'sun',
      ];
      const startIdx = allDays.indexOf(start);
      const endIdx = allDays.indexOf(end);
      const days: Weekday[] = [];
      if (startIdx < 0 || endIdx < 0) return null;
      let idx = startIdx;
      // At most 7 steps: idx walks the week once and must meet endIdx (#2192).
      for (let step = 0; step < allDays.length; step++) {
        // In-bounds: allDays has length 7 and idx stays in [0..6] via % 7.
        days.push(allDays[idx]!);
        if (idx === endIdx) break;
        idx = (idx + 1) % 7;
      }
      return days;
    }
  }

  // Try comma-separated: "mon, tue, wed, thu, fri"
  const parts = s
    .toLowerCase()
    .split(',')
    .map((p) => p.trim());
  const days: Weekday[] = [];
  for (const part of parts) {
    const day = lookupWeekday(part);
    if (!day) return null;
    days.push(day);
  }
  return days.length > 0 ? days : null;
}

// ── Known option keys ─────────────────────────────────────

// Derived from the single-source directives registry; the anti-drift guard
// (tests/highlight-coverage.test.ts) cross-checks this vocab against the
// editor keyword sets. Re-exported under the historical names for callers.
export const GANTT_KNOWN_OPTIONS = GANTT_OPTION_SET;
const KNOWN_OPTIONS = GANTT_KNOWN_OPTIONS;

/** Boolean options that can appear as bare keywords or with `no-` prefix. */
export const GANTT_KNOWN_BOOLEANS = GANTT_BOOLEAN_SET;
const KNOWN_BOOLEANS = GANTT_KNOWN_BOOLEANS;

/** A `start`/`sort` line whose value is not the removed form's (#3430). */
function isTaskNamedLikeRemovedOption(key: string, value: string): boolean {
  const k = key;
  if (k === 'sort') return !/^tag\b/i.test(value.trim());
  if (k === 'start') return !/^\d{4}-\d{2}/.test(value.trim());
  return false;
}

function isKnownOption(key: string): boolean {
  return KNOWN_OPTIONS.has(key);
}

/** Check if any task in the tree uses the `s` (sprint) duration unit. */
function hasSprintDurationUnit(nodes: readonly GanttNode[]): boolean {
  for (const node of nodes) {
    if (node.kind === 'task') {
      if (node.duration?.unit === 's') return true;
    } else if (node.kind === 'group' || node.kind === 'parallel') {
      if (hasSprintDurationUnit(node.children)) return true;
    }
  }
  return false;
}

// Task limit (#2442): keep the first GANTT_MAX_TASKS tasks in source order
// with their groups, drop groups and parallel blocks left empty, and drop
// dependencies onto tasks that are not drawn so no arrow dangles.
function capGanttTasks(result: Writable<ParsedGantt>): void {
  const all = collectTasks(result.nodes);
  if (all.length <= GANTT_MAX_TASKS) return;
  const ordered = [...all].sort((a, b) => a.lineNumber - b.lineNumber);
  const kept = new Set(ordered.slice(0, GANTT_MAX_TASKS).map((t) => t.id));
  const firstDropped = ordered[GANTT_MAX_TASKS]!.lineNumber;
  result.diagnostics.push(
    emit(GANTT_DX.TOO_MANY_TASKS, firstDropped, { count: all.length })
  );

  const prune = (nodes: readonly GanttNode[]): GanttNode[] => {
    const out: GanttNode[] = [];
    for (const node of nodes) {
      if (node.kind === 'task') {
        if (kept.has(node.id)) out.push(node);
        continue;
      }
      const children = prune(node.children);
      const hadTasks = collectTasks(node.children).length > 0;
      if (children.length === 0 && (hadTasks || node.lineNumber > firstDropped))
        continue;
      out.push({ ...node, children });
    }
    return out;
  };
  result.nodes = prune(result.nodes);

  for (const task of collectTasks(result.nodes)) {
    const deps = task.dependencies.filter((dep) => {
      const target = resolveTaskName(dep.targetName, all);
      return isResolverError(target) || kept.has(target.task.id);
    });
    if (deps.length !== task.dependencies.length) {
      (task as Writable<GanttTask>).dependencies = deps;
    }
  }
}

// Span limit (#2792): scheduling and drawing walk a gantt day by day, so a
// duration, offset or holiday range longer than GANTT_MAX_SPAN_DAYS refuses
// the chart here, before the calculator expands a single day. The resolved
// schedule's own span is checked in the calculator.
const DAYS_PER_UNIT: Record<Exclude<DurationUnit, 's' | 'bd'>, number> = {
  min: 1 / 1440,
  h: 1 / 24,
  d: 1,
  w: 7,
  // Calendar units at their average length, so `100y` is within the limit.
  // A month or year that runs past it on the real calendar is refused by
  // the calculator; adding calendar units walks no days.
  m: 365.2425 / 12,
  q: 365.2425 / 4,
  y: 365.2425,
};

function capGanttSpans(
  result: Writable<ParsedGantt>,
  sprintLengthLine: number
): void {
  const sl = result.options.sprintLength ?? { amount: 2, unit: 'w' };
  const sprintDays = sl.amount * (sl.unit === 'w' ? 7 : 1);
  // A business day spans 7 / (workdays per week) calendar days.
  const bdDays = 7 / Math.max(1, new Set(result.holidays.workweek).size);
  const days = (d: Duration): number =>
    d.amount *
    (d.unit === 's'
      ? sprintDays
      : d.unit === 'bd'
        ? bdDays
        : DAYS_PER_UNIT[d.unit]);

  const over: { line: number; what: string; days: number }[] = [];
  const check = (
    d: Duration | null | undefined,
    line: number,
    what: string
  ): void => {
    if (!d) return;
    const n = days(d);
    if (n > GANTT_MAX_SPAN_DAYS) over.push({ line, what, days: Math.round(n) });
  };

  const walk = (nodes: readonly GanttNode[]): void => {
    for (const node of nodes) {
      if (node.kind === 'task') {
        check(node.duration, node.lineNumber, 'This duration');
        check(node.offset?.duration, node.lineNumber, 'This offset');
        for (const dep of node.dependencies) {
          check(dep.offset?.duration, dep.lineNumber, 'This lag');
        }
      } else {
        if (node.kind === 'group') {
          check(node.offset?.duration, node.lineNumber, 'This offset');
        }
        walk(node.children);
      }
    }
  };
  walk(result.nodes);

  // One sprint band is as long as the sprint, and the chart stretches to the
  // last band's end, so the sprint length is limited too.
  if (result.options.sprintLength) {
    check(result.options.sprintLength, sprintLengthLine, 'This sprint length');
  }

  for (const era of result.eras) {
    check(era.offsetStart?.duration, era.lineNumber, 'This offset');
    check(era.offsetEnd?.duration, era.lineNumber, 'This offset');
  }
  for (const marker of result.markers) {
    check(marker.offsetDate?.duration, marker.lineNumber, 'This offset');
  }
  // Every holiday range is expanded day by day, so they are limited together
  // as well as one by one.
  let holidayDays = 0;
  for (const range of result.holidays.ranges) {
    const start = new Date(range.startDate + 'T00:00:00').getTime();
    const end = new Date(range.endDate + 'T00:00:00').getTime();
    const n = (end - start) / 86_400_000 + 1;
    if (!(n > 0)) continue;
    if (n > GANTT_MAX_SPAN_DAYS) {
      over.push({
        line: range.lineNumber,
        what: 'This holiday range',
        days: Math.round(n),
      });
    } else if (
      holidayDays <= GANTT_MAX_SPAN_DAYS &&
      holidayDays + n > GANTT_MAX_SPAN_DAYS
    ) {
      over.push({
        line: range.lineNumber,
        what: 'With this range the holiday ranges together',
        days: Math.round(holidayDays + n),
      });
    }
    holidayDays += n;
  }

  if (over.length === 0) return;
  over.sort((a, b) => a.line - b.line);
  for (const o of over) {
    result.diagnostics.push(
      emit(GANTT_DX.SPAN_TOO_LONG, o.line, { what: o.what, days: o.days })
    );
  }
  // An error stops the calculator before it builds the holiday set or
  // counts a business day, so nothing is walked.
  result.error ??= formatDgmoError(
    result.diagnostics.find((d) => d.code === GANTT_DX.SPAN_TOO_LONG.code)!
  );
}
