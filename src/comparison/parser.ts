// ============================================================
// Comparison parser — options × criteria, a mark, number or text per cell
// (#2819)
// ============================================================
//
//   comparison Where the nightly analytics jobs run
//   scale Fit
//   tag Fit as f marks checks
//     Gap
//     Partly
//     Meets
//   tag Risk as r
//     Low green
//     High red
//   criteria
//     [Fit] teal
//       Handles 2 TB a night
//     Compute per month  lower-better
//
//   BigQuery
//     Handles: Meets, r: Low
//     Compute: $3,800
//   Snowflake
//     highlight teal
//     Handles: Meets
//       a note, indented under the cell line
//
// A `tag` group with `marks <set> [colored]` is a SCALE; one without tints
// cells. Rows are criteria, columns options (`direction-tb` transposes).

import {
  closestCandidate,
  emit,
  formatDgmoError,
  makeDgmoError,
  suggest,
} from '../diagnostics';
import type {
  DgmoError,
  DiagnosticParams,
  DiagnosticSpec,
} from '../diagnostics';
import type { PaletteColors } from '../palettes';
import { withPaletteLifted } from '../palettes/directive';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
  type ChartFrame,
} from '../utils/chart-frame-parse';
import {
  extractColor,
  measureIndent,
  parseFirstLine,
  peelTrailingCollapsedFlag,
  stripQuotes,
  tryParseSharedOption,
  removedDirectionWarning,
  removedCollapsedWarning,
} from '../utils/parsing';
import {
  activeTagNoMatchMessage,
  AUTO_TAG_COLOR_SENTINEL,
  finalizeAutoTagColors,
  matchTagBlockHeading,
  tagAttrKey,
  validateTagGroupNames,
  type TagGroup,
  peelUndrawnTreatments,
} from '../utils/tag-groups';
import { RECOGNIZED_COLOR_NAMES } from '../colors';
import { COMPARISON_DX } from './diagnostics';
import {
  COMPARISON_MARK_SETS,
  COMPARISON_MARK_SET_NAMES,
  COMPARISON_PRESET_IDS,
  builtInPreset,
  DEFAULT_COMPARISON_SCALE,
  isMarkSet,
  presetScale,
  spreadScale,
  type RawScaleValue,
} from './scales';
import type {
  ComparisonCell,
  ComparisonCellValue,
  ComparisonCriterion,
  ComparisonDirection,
  ComparisonGroup,
  ComparisonMarkSet,
  ComparisonOption,
  ComparisonScale,
  ParsedComparison,
} from './types';

/**
 * `marks <set> [colored]` at the end of a `tag` line. The `(?<!\s)` enters a
 * whitespace run only at its start; without it the leading `\s+` is retried
 * from every position inside a long run, which is quadratic (#2878).
 */
const MARKS_RE = /(?<!\s)\s+marks(?:\s+(\S+))?(\s+colored)?\s*$/;
const GROUP_RE = /^\[(.+?)\]\s*(.*)$/;
const DIRECTION_WORDS = new Set<string>(['lower-better', 'higher-better']);
/** `scale: Name` or `scale: "Two words"` on a criterion line. */
const ROW_SCALE_RE = /(?:^|\s)scale:\s*("[^"]*"|'[^']*'|\S+)/;
/** A sign and/or currency symbol, then a digit. */
const NUMBER_RE = /^([+\-−]?)([$€£¥₹]?)([+\-−]?)(\d[\d,_]*(?:\.\d+)?)(.*)$/;
/** `, alias: Value` after a cell's value. */
const TAG_PAIR_RE = /,\s*([A-Za-z][A-Za-z0-9_-]*)\s*:\s*/g;
const COLOR_WORDS: ReadonlySet<string> = new Set(RECOGNIZED_COLOR_NAMES);
const ALL_MARK_WORDS: ReadonlySet<string> = new Set(
  Object.values(COMPARISON_MARK_SETS).flat()
);

export function parseComparison(
  content: string,
  palette?: PaletteColors
): ParsedComparison {
  return withPaletteLifted(content, (lifted) =>
    parseComparisonRaw(lifted, palette)
  );
}

interface DeclaredScale {
  name: string;
  alias?: string;
  set: ComparisonMarkSet;
  colored: boolean;
  raw: RawScaleValue[];
  lineNumber: number;
}

interface ReadCriterion {
  name: string;
  scaleRef?: { name: string; lineNumber: number };
  direction?: ComparisonDirection;
  group?: number;
  lineNumber: number;
}

interface ReadCell {
  ref: string;
  rawValue: string;
  tagPairs: { key: string; value: string }[];
  note: string[];
  lineNumber: number;
}

interface ReadOption {
  name: string;
  highlight: boolean;
  /** The colour word on its `highlight` line, if any. */
  highlightColor?: string;
  cells: ReadCell[];
  lineNumber: number;
}

/** Parse a number cell: `$3,800`, `-12%`, `1,200/mo`. */
export function parseComparisonNumber(
  text: string
): Extract<ComparisonCellValue, { kind: 'number' }> | null {
  const m = NUMBER_RE.exec(text.trim());
  if (!m) return null;
  // A sign may come before or after the currency symbol: `-$3`, `$-3`.
  const negative = /[-−]/.test(`${m[1]}${m[3]}`);
  const n = Number(m[4]!.replace(/[,_]/g, ''));
  if (!Number.isFinite(n)) return null;
  return {
    kind: 'number',
    value: negative ? -n : n,
    raw: text.trim(),
    unit: (m[2]! + m[5]!).replace(/\s+/g, ''),
  };
}

function parseComparisonRaw(
  content: string,
  palette?: PaletteColors
): ParsedComparison {
  const diagnostics: DgmoError[] = [];
  const settings: Record<string, string> = {};
  const result: Writable<ParsedComparison> & {
    diagnostics: DgmoError[];
    frame?: ChartFrame;
  } = {
    type: 'comparison',
    direction: 'lr',
    defaultScale: DEFAULT_COMPARISON_SCALE,
    scales: {},
    tagGroups: [],
    groups: [],
    criteria: [],
    options: [],
    settings,
    diagnostics,
    error: null,
  };
  const report = (
    spec: DiagnosticSpec,
    line: number,
    params: DiagnosticParams = {}
  ): void => {
    diagnostics.push(emit(spec, line, params));
  };
  const fatal = (spec: DiagnosticSpec, line: number): void => {
    const diag = emit(spec, line, {});
    diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  };

  if (!content?.trim()) {
    result.error = 'No content provided';
    diagnostics.push(makeDgmoError(1, 'No content provided'));
    return result;
  }

  const lines = content.split('\n');
  takeFootnoteBlock(result, lines, diagnostics);

  const declared: DeclaredScale[] = [];
  const colorGroups: Writable<TagGroup>[] = [];
  const groups: ComparisonGroup[] = [];
  const read: ReadCriterion[] = [];
  const options: ReadOption[] = [];
  let scaleLine: { name: string; lineNumber: number } | undefined;
  let activeTagLine = 0;

  let headerSeen = false;
  /** What indented lines currently belong to. */
  type Mode =
    | { kind: 'none' }
    | { kind: 'scale'; scale: DeclaredScale }
    | { kind: 'color'; group: Writable<TagGroup> }
    | { kind: 'criteria' }
    | { kind: 'option'; option: ReadOption | null };
  let mode: Mode = { kind: 'none' };
  let criteriaSeen = false;
  /** Indent of the open `[Group]` line inside the criteria block. */
  let groupAt: { index: number; indent: number } | null = null;
  /** Indent of the cell lines under the open option. */
  let cellIndent = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    const lineNumber = i + 1;
    if (!trimmed || trimmed.startsWith('//')) {
      // A blank line inside a note keeps the paragraph break.
      if (!trimmed && mode.kind === 'option' && mode.option) {
        const last = mode.option.cells[mode.option.cells.length - 1];
        if (last && last.note.length > 0) last.note.push('');
      }
      continue;
    }
    const indent = measureIndent(line);

    if (!headerSeen) {
      headerSeen = true;
      const first = parseFirstLine(trimmed);
      if (first?.chartType === 'comparison') {
        if (first.title) {
          result.title = first.title;
          result.titleLineNumber = lineNumber;
        }
        continue;
      }
      let msg = `Expected chart type "comparison"${first ? `, got "${first.chartType}"` : ''}`;
      const hint = first ? suggest(first.chartType, ['comparison']) : null;
      if (hint) msg += `. ${hint}`;
      const diag = makeDgmoError(lineNumber, msg);
      diagnostics.push(diag);
      result.error = formatDgmoError(diag);
      return result;
    }

    // ── Indented lines: whatever block is open owns them ─────
    if (indent > 0) {
      if (mode.kind === 'scale') {
        mode.scale.raw.push(readScaleValue(mode.scale, trimmed, lineNumber));
        continue;
      }
      if (mode.kind === 'color') {
        const { label: colorless, color } = extractColor(
          trimmed,
          palette,
          diagnostics,
          lineNumber
        );
        const label = peelUndrawnTreatments(
          colorless,
          'comparison',
          diagnostics,
          lineNumber
        );
        mode.group.entries.push({
          value: label,
          color: color ?? AUTO_TAG_COLOR_SENTINEL,
          ...(color !== undefined && {
            authoredColor: trimmed.split(/\s+/).pop()!,
          }),
          lineNumber,
        });
        continue;
      }
      if (mode.kind === 'criteria') {
        if (groupAt && indent <= groupAt.indent) groupAt = null;
        const g = GROUP_RE.exec(trimmed);
        if (g) {
          // `[People] purple collapsed`: the group starts folded (#2875).
          // The removed `collapsed: true` (#3430) warns and folds nothing.
          const peel = peelTrailingCollapsedFlag(g[2]!.trim());
          let tail = peel.rest.trim();
          const collapsed = peel.collapsed;
          const prop = /(?:^|[\s,])collapsed\s*:\s*(\S+)$/i.exec(tail);
          if (prop) {
            diagnostics.push(removedCollapsedWarning(prop[1]!, lineNumber));
            tail = tail.slice(0, prop.index).trim().replace(/,$/, '').trim();
          }
          const color = COLOR_WORDS.has(tail) ? tail : undefined;
          // A hex code or CSS name gets the shared invalid-colour diagnostic.
          if (tail && !color)
            extractColor(`x ${tail}`, palette, diagnostics, lineNumber);
          groups.push({
            name: g[1]!.trim(),
            ...(color !== undefined && { color }),
            ...(collapsed && { collapsed: true }),
            lineNumber,
          });
          groupAt = { index: groups.length - 1, indent };
          continue;
        }
        read.push(
          readCriterion(
            trimmed,
            lineNumber,
            groupAt && indent > groupAt.indent ? groupAt.index : undefined
          )
        );
        continue;
      }
      if (mode.kind === 'option') {
        const option = mode.option;
        if (!option) continue; // under an option line that was refused
        if (cellIndent < 0) cellIndent = indent;
        const last = option.cells[option.cells.length - 1];
        // `highlight [colour]` under the option fills its column (§1.11's
        // data-chart form). A cell always has a colon, so none is read here.
        const hlLine = /^highlight(?:\s+(.*))?$/.exec(trimmed);
        if (hlLine && indent <= cellIndent) {
          option.highlight = true;
          const arg = hlLine[1]?.trim();
          if (arg) {
            if (COLOR_WORDS.has(arg)) option.highlightColor = arg;
            else report(COMPARISON_DX.HIGHLIGHT_ARG, lineNumber, { arg });
          }
          continue;
        }
        if (indent > cellIndent && last) {
          last.note.push(trimmed);
          continue;
        }
        const cell = readCell(trimmed, lineNumber);
        if (cell) option.cells.push(cell);
        else
          report(COMPARISON_DX.UNKNOWN_CRITERION, lineNumber, {
            ref: trimmed,
            hint: 'Write a cell as `Criterion: value`.',
          });
        continue;
      }
      // An indented line with no block open: read it as a column-1 line.
    }

    // ── Column 1 ──────────────────────────────────────────────
    if (parseChartFrameLine(result, line, lineNumber, diagnostics)) {
      mode = { kind: 'none' };
      continue;
    }

    const tagLine = trimmed.toLowerCase().startsWith('tag ')
      ? readTagLine(trimmed, lineNumber)
      : null;
    if (tagLine) {
      mode = tagLine;
      continue;
    }

    const word = trimmed.split(/\s+/)[0]!;
    const rest = trimmed.slice(word.length).trim();
    if (word === 'criteria' && !rest) {
      criteriaSeen = true;
      mode = { kind: 'criteria' };
      groupAt = null;
      continue;
    }
    if (word === 'scale' && rest) {
      scaleLine = { name: stripQuotes(rest), lineNumber };
      mode = { kind: 'none' };
      continue;
    }
    // The removed key+value `direction LR` (#3430).
    const removedDir = removedDirectionWarning(trimmed, lineNumber);
    if (removedDir) {
      diagnostics.push(removedDir);
      continue;
    }
    if ((word === 'direction-tb' || word === 'direction-lr') && !rest) {
      result.direction = word === 'direction-tb' ? 'tb' : 'lr';
      settings[word] = 'on';
      mode = { kind: 'none' };
      continue;
    }
    if (word === 'no-auto-color' && !rest) {
      settings['no-auto-color'] = 'on';
      mode = { kind: 'none' };
      continue;
    }
    if (word === 'active-tag' && rest) {
      settings['active-tag'] = rest;
      activeTagLine = lineNumber;
      mode = { kind: 'none' };
      continue;
    }
    if (!rest && tryParseSharedOption(trimmed, settings)) {
      mode = { kind: 'none' };
      continue;
    }

    // ── An option: `Name`, read whole ────────────────────────
    const name = trimmed;
    cellIndent = -1;
    if (!criteriaSeen) {
      report(COMPARISON_DX.OPTION_BEFORE_CRITERIA, lineNumber, {
        line: trimmed,
      });
      mode = { kind: 'option', option: null };
      continue;
    }
    const option: ReadOption = {
      name: stripQuotes(name),
      highlight: false,
      cells: [],
      lineNumber,
    };
    options.push(option);
    mode = { kind: 'option', option };
  }

  // ── Scales: declared, then the presets a name reaches ────
  // `no-auto-color` drops the automatic colours: a verdict preset's ramp and
  // a `colored` ramp. A colour written on a value still draws.
  const autoColor = settings['no-auto-color'] !== 'on';
  const scales: Record<string, ComparisonScale> = {};
  /** A declared scale's name → the built-in one it extends. */
  const extended = new Map<string, string>();
  for (const d of declared) {
    // A declared scale named like a built-in one, on its set, extends it
    // (#2917): the built-in values keep their marks and colours, a listed
    // one overrides its own, and a new one is added after them.
    const id = d.name.toLowerCase();
    const base = builtInPreset(id);
    const extending = !!base && base.set === d.set;
    if (extending) extended.set(d.name, id);
    const raw = extending ? extendPresetRaw(id, d.raw) : d.raw;
    const colored = (d.colored || (extending && !!base.verdict)) && autoColor;
    const spread = spreadScale(d.set, raw, colored);
    if (spread.overfull)
      report(COMPARISON_DX.MORE_VALUES_THAN_MARKS, d.lineNumber, {
        scale: d.name,
        count: spread.spreadCount,
        set: d.set,
        marks: COMPARISON_MARK_SETS[d.set].length,
      });
    else if (spread.uneven)
      report(COMPARISON_DX.UNEVEN_SPREAD, d.lineNumber, {
        scale: d.name,
        count: spread.spreadCount,
        set: d.set,
        marks: COMPARISON_MARK_SETS[d.set].length,
        spread: spread.values
          .filter((_, k) => raw[k]!.mark === undefined)
          .map((v) => v.mark)
          .join(', '),
      });
    scales[d.name] = {
      name: d.name,
      ...(d.alias !== undefined && { alias: d.alias }),
      set: d.set,
      values: spread.values.map((v) =>
        extending &&
        colored &&
        v.color === undefined &&
        v.value.toLowerCase() === base.neutral
          ? { ...v, neutral: true }
          : v
      ),
      preset: false,
      ...(extending && { extends: id }),
      lineNumber: d.lineNumber,
    };
  }
  const scaleNames = (): string[] => [
    ...declared.map((d) => d.name),
    ...COMPARISON_PRESET_IDS,
  ];
  /** A scale by name or alias, declared first (it shadows a preset). */
  const findScale = (ref: string): ComparisonScale | undefined => {
    const lower = ref.toLowerCase();
    const own = declared.find(
      (d) =>
        d.name.toLowerCase() === lower ||
        tagAttrKey(d.name) === lower ||
        d.alias?.toLowerCase() === lower
    );
    if (own) return scales[own.name];
    const preset = presetScale(lower, autoColor);
    if (preset) scales[preset.name] ??= preset;
    return preset ? scales[preset.name] : undefined;
  };

  // ── The chart-default scale ───────────────────────────────
  const fallback = declared[0]?.name ?? DEFAULT_COMPARISON_SCALE;
  let defaultScale = findScale(fallback)!;
  if (scaleLine) {
    const found = findScale(scaleLine.name);
    if (found) defaultScale = found;
    else
      report(COMPARISON_DX.UNKNOWN_SCALE, scaleLine.lineNumber, {
        name: scaleLine.name,
        fallback,
        hint: suggest(scaleLine.name, scaleNames()) ?? undefined,
      });
  }
  result.defaultScale = defaultScale.name;
  if (scaleLine) settings['scale'] = defaultScale.name;

  // ── Criteria ──────────────────────────────────────────────
  const criteria: ComparisonCriterion[] = read.map((c) => {
    let scale = defaultScale;
    if (c.scaleRef) {
      const found = findScale(c.scaleRef.name);
      if (found) scale = found;
      else
        report(COMPARISON_DX.UNKNOWN_ROW_SCALE, c.scaleRef.lineNumber, {
          name: c.scaleRef.name,
          criterion: c.name,
          fallback: defaultScale.name,
          hint: suggest(c.scaleRef.name, scaleNames()) ?? undefined,
        });
    }
    return {
      name: c.name,
      scale: scale.name,
      ...(c.direction && { direction: c.direction }),
      ...(c.group !== undefined && { group: c.group }),
      lineNumber: c.lineNumber,
    };
  });

  // ── Cell-colour groups ────────────────────────────────────
  finalizeAutoTagColors(colorGroups, palette);
  const warnLine = (line: number, message: string) =>
    diagnostics.push(makeDgmoError(line, message, 'warning'));
  validateTagGroupNames([...colorGroups, ...declared], warnLine);
  const activeWarning = activeTagNoMatchMessage(
    settings['active-tag'],
    colorGroups
  );
  if (activeWarning)
    diagnostics.push(
      makeDgmoError(
        activeTagLine || 1,
        activeWarning,
        'warning',
        'W_ACTIVE_TAG_NO_MATCH'
      )
    );

  // ── Options and their cells ───────────────────────────────
  const otherScaleValues = (rowScale: ComparisonScale, lower: string) => {
    if (parseComparisonNumber(lower)) return false;
    const pools = [
      ...declared.map((d) => scales[d.name]!),
      ...COMPARISON_PRESET_IDS.map((id) => presetScale(id, autoColor)!),
    ];
    return pools.some(
      (s) =>
        s.name !== rowScale.name &&
        s.values.some((v) => v.value.toLowerCase() === lower)
    );
  };
  const resolveValue = (
    raw: string,
    rowScale: ComparisonScale,
    lineNumber: number
  ): ComparisonCellValue => {
    const quoted = /^(["']).*\1$/.test(raw) && raw.length >= 2;
    if (quoted) return { kind: 'text', text: raw.slice(1, -1) };
    const lower = raw.toLowerCase();
    const own = rowScale.values.find((v) => v.value.toLowerCase() === lower);
    if (own) return { kind: 'mark', value: own.value };
    if (otherScaleValues(rowScale, lower)) {
      report(COMPARISON_DX.OTHER_SCALE_VALUE, lineNumber, {
        value: raw,
        scale: rowScale.name,
        values: rowScale.values.map((v) => v.value).join(', '),
      });
      return { kind: 'text', text: raw };
    }
    const number = parseComparisonNumber(raw);
    if (number) return number;
    // A status cell names a colour; any other word is a slip, or a state
    // that wants its own scale.
    const builtIn = rowScale.preset
      ? rowScale.name
      : extended.get(rowScale.name);
    if (builtIn === 'status')
      report(COMPARISON_DX.NOT_A_STATUS, lineNumber, {
        value: raw,
        colors: rowScale.values.map((v) => v.value).join(', '),
      });
    return { kind: 'text', text: raw };
  };

  const names = criteria.map((c) => c.name);
  const findCriterion = (ref: string, lineNumber: number): number | null => {
    const lower = ref.toLowerCase();
    const exact = names.findIndex((n) => n.toLowerCase() === lower);
    if (exact >= 0) return exact;
    const hits = names
      .map((n, k) => (n.toLowerCase().startsWith(lower) ? k : -1))
      .filter((k) => k >= 0);
    if (hits.length === 1) return hits[0]!;
    if (hits.length > 1)
      report(COMPARISON_DX.AMBIGUOUS_CRITERION, lineNumber, {
        ref,
        candidates: hits.map((k) => names[k]).join(', '),
      });
    else {
      const best = closestCandidate(ref, names);
      report(COMPARISON_DX.UNKNOWN_CRITERION, lineNumber, {
        ref,
        hint: best
          ? `Did you mean '${best}'?`
          : names.length
            ? `The criteria are: ${names.join(', ')}.`
            : undefined,
      });
    }
    return null;
  };

  const groupByRef = (ref: string): Writable<TagGroup> | undefined => {
    const lower = ref.toLowerCase();
    return colorGroups.find(
      (g) =>
        g.alias?.toLowerCase() === lower ||
        g.name.toLowerCase() === lower ||
        tagAttrKey(g.name) === lower
    );
  };

  let highlight: number | undefined;
  const builtOptions: ComparisonOption[] = options.map((o, index) => {
    if (o.highlight) {
      if (highlight === undefined) highlight = index;
      else
        report(COMPARISON_DX.SECOND_HIGHLIGHT, o.lineNumber, {
          option: o.name,
          first: options[highlight]!.name,
        });
    }
    const byCriterion = new Map<number, ComparisonCell>();
    for (const c of o.cells) {
      const k = findCriterion(c.ref, c.lineNumber);
      if (k === null) continue;
      if (byCriterion.has(k))
        report(COMPARISON_DX.DUPLICATE_CELL, c.lineNumber, {
          option: o.name,
          criterion: names[k],
        });
      const rowScale = scales[criteria[k]!.scale]!;
      const tags: Record<string, string> = {};
      for (const pair of c.tagPairs) {
        const group = groupByRef(pair.key);
        const entry = group?.entries.find(
          (e) => e.value.toLowerCase() === pair.value.toLowerCase()
        );
        if (group && entry) {
          tags[tagAttrKey(group.name)] = entry.value;
          continue;
        }
        const isScale = declared.some(
          (d) =>
            d.alias?.toLowerCase() === pair.key.toLowerCase() ||
            d.name.toLowerCase() === pair.key.toLowerCase()
        );
        report(COMPARISON_DX.UNKNOWN_TAG, c.lineNumber, {
          text: `${pair.key}: ${pair.value}`,
          hint: isScale
            ? `'${pair.key}' is a scale (it has \`marks\`), not a cell-colour group.`
            : group
              ? `${group.name} values: ${group.entries.map((e) => e.value).join(', ')}.`
              : (suggest(
                  pair.key,
                  colorGroups.flatMap((g) => (g.alias ? [g.alias] : []))
                ) ?? undefined),
        });
      }
      byCriterion.set(k, {
        criterion: k,
        value: resolveValue(c.rawValue, rowScale, c.lineNumber),
        note: trimNote(c.note),
        tags,
        lineNumber: c.lineNumber,
      });
    }
    return {
      name: o.name,
      cells: [...byCriterion.values()].sort(
        (a, b) => a.criterion - b.criterion
      ),
      lineNumber: o.lineNumber,
    };
  });

  // ── Directional number rows: one unit or no tint ──────────
  criteria.forEach((c, k) => {
    if (!c.direction) return;
    const units = new Set<string>();
    for (const o of builtOptions)
      for (const cell of o.cells)
        if (cell.criterion === k && cell.value.kind === 'number')
          units.add(cell.value.unit);
    if (units.size > 1)
      report(COMPARISON_DX.MIXED_UNITS, c.lineNumber, {
        criterion: c.name,
        units: [...units].map((u) => u || 'none').join(', '),
      });
  });

  result.scales = scales;
  result.tagGroups = colorGroups;
  result.groups = groups;
  result.criteria = criteria;
  result.options = builtOptions;
  if (highlight !== undefined) {
    result.highlight = highlight;
    const color = options[highlight]!.highlightColor;
    if (color) result.highlightColor = color;
  }

  if (criteria.length === 0) fatal(COMPARISON_DX.NO_CRITERIA, 1);
  else if (builtOptions.length === 0) fatal(COMPARISON_DX.NO_OPTIONS, 1);
  // Read in source order, whichever pass found them (sort is stable).
  diagnostics.sort((a, b) => a.line - b.line);
  return result;

  // ── Line readers (hoisted; they close over the state above) ──

  function readTagLine(trimmed: string, lineNumber: number): Mode | null {
    const marks = MARKS_RE.exec(trimmed);
    const head = marks ? trimmed.slice(0, marks.index) : trimmed;
    const match = matchTagBlockHeading(head);
    if (!match) return null;
    if (marks) {
      const setWord = (marks[1] ?? '').toLowerCase();
      // A built-in scale's name with a bare `marks` extends it on its own set.
      const builtIn = builtInPreset(match.name);
      let set: ComparisonMarkSet = 'circles';
      if (isMarkSet(setWord)) set = setWord;
      else if (!setWord && builtIn) set = builtIn.set;
      else
        report(COMPARISON_DX.UNKNOWN_MARK_SET, lineNumber, {
          name: marks[1] ?? '',
          hint: suggest(setWord, COMPARISON_MARK_SET_NAMES) ?? undefined,
        });
      const scale: DeclaredScale = {
        name: match.name,
        ...(match.alias !== undefined && { alias: match.alias }),
        set,
        colored: !!marks[2],
        raw: [],
        lineNumber,
      };
      for (const v of match.inlineValues ?? [])
        scale.raw.push(readScaleValue(scale, v, lineNumber));
      declared.push(scale);
      return { kind: 'scale', scale };
    }
    const group: Writable<TagGroup> = {
      name: match.name,
      ...(match.alias !== undefined && { alias: match.alias }),
      entries: [],
      lineNumber,
    };
    for (const v of match.inlineValues ?? []) {
      const { label: colorless, color } = extractColor(
        v,
        palette,
        diagnostics,
        lineNumber
      );
      const label = peelUndrawnTreatments(
        colorless,
        'comparison',
        diagnostics,
        lineNumber
      );
      group.entries.push({
        value: label,
        color: color ?? AUTO_TAG_COLOR_SENTINEL,
        lineNumber,
      });
    }
    colorGroups.push(group);
    return { kind: 'color', group };
  }

  /** `Value [colour] [mark-word]` under a scale. */
  function readScaleValue(
    scale: DeclaredScale,
    text: string,
    lineNumber: number
  ): RawScaleValue {
    const tokens = text.trim().split(/\s+/);
    let mark: string | undefined;
    const own = COMPARISON_MARK_SETS[scale.set];
    const last = tokens[tokens.length - 1]!;
    if (tokens.length > 1 && own.includes(last)) {
      mark = last;
      tokens.pop();
    } else if (
      tokens.length > 1 &&
      ALL_MARK_WORDS.has(last) &&
      !/^\d$/.test(last)
    ) {
      // A word of another set: say which words this set has, and drop it.
      report(COMPARISON_DX.MARK_NOT_IN_SET, lineNumber, {
        mark: last,
        set: scale.set,
        words: own.join(', '),
      });
      tokens.pop();
    }
    let color: string | undefined;
    const tail = tokens[tokens.length - 1]!;
    if (tokens.length > 1 && COLOR_WORDS.has(tail)) {
      color = tail;
      tokens.pop();
    } else if (tokens.length > 1) {
      // A hex code or CSS name gets the shared invalid-colour diagnostic.
      extractColor(tokens.join(' '), palette, diagnostics, lineNumber);
    }
    return {
      value: stripQuotes(tokens.join(' ')),
      ...(mark !== undefined && { mark }),
      ...(color !== undefined && { color }),
      lineNumber,
    };
  }

  /** `Name [scale: X] [lower-better|higher-better]`. */
  function readCriterion(
    trimmed: string,
    lineNumber: number,
    group: number | undefined
  ): ReadCriterion {
    let text = trimmed;
    let scaleRef: ReadCriterion['scaleRef'];
    const sm = ROW_SCALE_RE.exec(text);
    if (sm) {
      scaleRef = { name: stripQuotes(sm[1]!), lineNumber };
      text = (text.slice(0, sm.index) + text.slice(sm.index + sm[0].length))
        .replace(/\s+/g, ' ')
        .trim();
    }
    let direction: ComparisonDirection | undefined;
    const tokens = text.split(/\s+/);
    while (tokens.length > 1 && DIRECTION_WORDS.has(tokens.at(-1)!))
      direction ??= tokens.pop() as ComparisonDirection;
    return {
      name: stripQuotes(tokens.join(' ')),
      ...(scaleRef && { scaleRef }),
      ...(direction && { direction }),
      ...(group !== undefined && { group }),
      lineNumber,
    };
  }

  /** `<criterion-ref>: <value>[, <alias>: <Value> …]`. */
  function readCell(trimmed: string, lineNumber: number): ReadCell | null {
    const colon = trimmed.indexOf(':');
    if (colon <= 0) return null;
    const ref = trimmed.slice(0, colon).trim();
    let rest = trimmed.slice(colon + 1).trim();
    let rawValue: string;
    const q = /^(["'])(.*?)\1/.exec(rest);
    if (q) {
      rawValue = q[0];
      rest = rest.slice(q[0].length);
    } else {
      TAG_PAIR_RE.lastIndex = 0;
      const first = TAG_PAIR_RE.exec(rest);
      rawValue = (first ? rest.slice(0, first.index) : rest).trim();
      rest = first ? rest.slice(first.index) : '';
    }
    const tagPairs: ReadCell['tagPairs'] = [];
    TAG_PAIR_RE.lastIndex = 0;
    const pairs = [...rest.matchAll(TAG_PAIR_RE)];
    pairs.forEach((p, k) => {
      const end = k + 1 < pairs.length ? pairs[k + 1]!.index : rest.length;
      tagPairs.push({
        key: p[1]!,
        value: rest.slice(p.index + p[0].length, end).trim(),
      });
    });
    return { ref, rawValue, tagPairs, note: [], lineNumber };
  }
}

/** The built-in scale's values with their marks and colours, then the
 *  declared ones: a value the built-in has overrides its mark or colour in
 *  place, a new one goes after. Built-in values keep line 0. */
function extendPresetRaw(
  id: string,
  own: readonly RawScaleValue[]
): RawScaleValue[] {
  const merged: RawScaleValue[] = presetScale(id)!.values.map((v) => ({
    value: v.value,
    mark: v.mark,
    ...(v.color !== undefined && { color: v.color }),
    lineNumber: 0,
  }));
  for (const r of own) {
    const at = merged.findIndex(
      (m) => m.value.toLowerCase() === r.value.toLowerCase()
    );
    if (at < 0) {
      merged.push(r);
      continue;
    }
    const was = merged[at]!;
    const mark = r.mark ?? was.mark;
    const color = r.color ?? was.color;
    merged[at] = {
      value: r.value,
      ...(mark !== undefined && { mark }),
      ...(color !== undefined && { color }),
      lineNumber: r.lineNumber,
    };
  }
  return merged;
}

/** Drop the blank lines a note picked up after its last line. */
function trimNote(note: readonly string[]): string[] {
  const out = [...note];
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}
