import type { PaletteColors } from '../palettes';
import { withPaletteLifted } from '../palettes/directive';
import { resolveColorWithDiagnostic } from '../colors';
import {
  emit,
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import type {
  DgmoError,
  DiagnosticParams,
  DiagnosticSpec,
} from '../diagnostics';
import { PESTLE_REGISTRY } from '../utils/reserved-key-registry';
import {
  extractColor,
  measureIndent,
  parseFirstLine,
  peelQuotedName,
  splitNameAndMeta,
  warnUnknownMetaKeys,
} from '../utils/parsing';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { PESTLE_DX } from './diagnostics';
import type {
  ParsedPestle,
  PestleDirection,
  PestleFactor,
  PestleSection,
  PestleSectionKey,
  PestleTrend,
  PestleView,
  PestleWhen,
} from './types';

// Source order never matters: this table is the drawing order.
const SECTION_DEFAULTS: readonly {
  key: PestleSectionKey;
  label: string;
  color: string;
}[] = [
  { key: 'political', label: 'Political', color: 'purple' },
  { key: 'economic', label: 'Economic', color: 'blue' },
  { key: 'social', label: 'Social', color: 'orange' },
  { key: 'technological', label: 'Technological', color: 'cyan' },
  { key: 'legal', label: 'Legal', color: 'yellow' },
  { key: 'environmental', label: 'Environmental', color: 'green' },
  { key: 'ethical', label: 'Ethical', color: 'teal' },
  { key: 'demographic', label: 'Demographic', color: 'red' },
];
const SECTION_KEYS = SECTION_DEFAULTS.map((s) => s.key) as readonly string[];

/** The named section sets; any other set shows its initials. */
const ACRONYMS: readonly {
  acronym: string;
  keys: readonly PestleSectionKey[];
}[] = [
  {
    acronym: 'PEST',
    keys: ['political', 'economic', 'social', 'technological'],
  },
  {
    acronym: 'STEEP',
    keys: ['political', 'economic', 'social', 'technological', 'environmental'],
  },
  {
    acronym: 'PESTLE',
    keys: [
      'political',
      'economic',
      'social',
      'technological',
      'legal',
      'environmental',
    ],
  },
  {
    acronym: 'STEEPLE',
    keys: [
      'political',
      'economic',
      'social',
      'technological',
      'legal',
      'environmental',
      'ethical',
    ],
  },
  {
    acronym: 'STEEPLED',
    keys: [
      'political',
      'economic',
      'social',
      'technological',
      'legal',
      'environmental',
      'ethical',
      'demographic',
    ],
  },
];

const VIEWS: readonly PestleView[] = [
  'grid',
  'matrix',
  'radar',
  'swot',
  'ranked',
];
const DRAWN_VIEWS: ReadonlySet<PestleView> = new Set(['grid']);
const WHENS: readonly PestleWhen[] = ['now', '1-3y', '3-5y'];
const TRENDS: readonly PestleTrend[] = ['new', 'up', 'down', 'stable'];
const LEVELS: Readonly<Record<string, number>> = {
  low: 1,
  medium: 2,
  high: 3,
  '1': 1,
  '2': 2,
  '3': 3,
};
const LEVEL_WORDS = 'low, medium, high, 1, 2, 3';

/** A factor at or below this score is reported as a candidate to drop. */
export const PESTLE_LOW_SCORE = 2;
/** The all-high warning needs at least this many factors with an impact. */
const ALL_HIGH_MIN_FACTORS = 3;

const BOOLEAN_OPTIONS = new Set(['no-title']);
const VALUE_OPTIONS = new Set(['palette']);

/**
 * Edit distance, for the unknown-section ruling, which names the nearest
 * keyword always; `suggest()` stays silent when nothing is close.
 */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + cost));
    }
    row = next;
  }
  return row[b.length]!;
}

function nearestSection(word: string): string {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  let best = SECTION_KEYS[0]!;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const key of SECTION_KEYS) {
    const distance = editDistance(clean, key);
    if (distance < bestDistance) {
      best = key;
      bestDistance = distance;
    }
  }
  return best;
}

/** The acronym for a set of sections: a named one, else the initials. */
export function pestleAcronym(keys: readonly PestleSectionKey[]): string {
  const set = new Set(keys);
  const named = ACRONYMS.find(
    (a) => a.keys.length === set.size && a.keys.every((k) => set.has(k))
  );
  if (named) return named.acronym;
  return SECTION_DEFAULTS.filter((s) => set.has(s.key))
    .map((s) => s.label[0]!)
    .join('');
}

export function parsePestle(
  content: string,
  palette?: PaletteColors
): ParsedPestle {
  return withPaletteLifted(content, (lifted) =>
    parsePestleRaw(lifted, palette)
  );
}

function parsePestleRaw(
  content: string,
  palette?: PaletteColors
): ParsedPestle {
  const options: Record<string, string> = {};
  const sectionsByKey = new Map<PestleSectionKey, Writable<PestleSection>>();
  const result: Writable<ParsedPestle> & { diagnostics: DgmoError[] } = {
    type: 'pestle',
    view: 'grid',
    acronym: '',
    sections: [],
    options,
    diagnostics: [],
    error: null,
  };
  const diagnostics = result.diagnostics;
  const fail = makeFail(result);

  const report = (
    spec: DiagnosticSpec,
    line: number,
    params: DiagnosticParams
  ): void => {
    const diag = emit(spec, line, params);
    diagnostics.push(diag);
    if (diag.severity === 'error') result.error ??= formatDgmoError(diag);
  };
  const defaultColor = (word: string, line: number): string =>
    resolveColorWithDiagnostic(word, line, diagnostics, palette) ?? word;

  if (!content?.trim()) {
    return fail(0, 'No content provided');
  }

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, diagnostics);
  let firstLineSeen = false;
  let currentSection: Writable<PestleSection> | null = null;
  let currentFactor: Writable<PestleFactor> | null = null;
  let factorIndent = 0;
  let noteIndent: number | null = null;
  let factorCount = 0;

  /** A level word or digit, or null with a warning. */
  const level = (key: string, raw: string, line: number): number | null => {
    const value = LEVELS[raw.trim().toLowerCase()];
    if (value !== undefined) return value;
    report(PESTLE_DX.BAD_VALUE, line, {
      key,
      value: raw,
      allowed: LEVEL_WORDS,
    });
    return null;
  };
  /** One of `allowed`, or null with a warning. */
  const pick = <T extends string>(
    key: string,
    raw: string,
    allowed: readonly T[],
    line: number
  ): T | null => {
    const value = raw.trim().toLowerCase();
    if ((allowed as readonly string[]).includes(value)) return value as T;
    report(PESTLE_DX.BAD_VALUE, line, {
      key,
      value: raw,
      allowed: allowed.join(', '),
    });
    return null;
  };

  const parseFactor = (
    trimmed: string,
    lineNumber: number,
    section: PestleSection
  ): Writable<PestleFactor> => {
    let direction: PestleDirection = 'neutral';
    let text = trimmed;
    const sign = /^([+-])\s+/.exec(text);
    if (sign) {
      direction = sign[1] === '+' ? 'opportunity' : 'threat';
      text = text.slice(sign[0].length);
    }
    // `peelAlias: false`: a factor is prose with no reference grammar.
    const split = splitNameAndMeta(
      text,
      PESTLE_REGISTRY,
      new Map(),
      undefined,
      diagnostics,
      lineNumber,
      { peelAlias: false }
    );
    warnUnknownMetaKeys(
      split.meta,
      PESTLE_REGISTRY,
      (msg) => diagnostics.push(makeDgmoError(lineNumber, msg, 'warning')),
      split.name
    );
    const name = peelQuotedName(split.name);
    // A factor has no colour slot, so a trailing colour word stays in the text.
    const factorText =
      split.color !== undefined ? `${name} ${split.color}` : name;
    const meta = split.meta;
    const impact =
      meta['impact'] !== undefined
        ? level('impact', meta['impact'], lineNumber)
        : null;
    const likely =
      meta['likely'] !== undefined
        ? level('likely', meta['likely'], lineNumber)
        : null;
    const when =
      meta['when'] !== undefined
        ? pick('when', meta['when'], WHENS, lineNumber)
        : null;
    const trend =
      meta['trend'] !== undefined
        ? pick('trend', meta['trend'], TRENDS, lineNumber)
        : null;
    const order = factorCount++;
    return {
      id: `factor-${order + 1}`,
      text: factorText,
      direction,
      impact,
      likely,
      score: impact !== null && likely !== null ? impact * likely : null,
      when,
      trend,
      notes: [],
      sectionKey: section.key,
      order,
      lineNumber,
      endLineNumber: lineNumber,
    };
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const lineNumber = i + 1;
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('//')) continue;

    if (!firstLineSeen) {
      firstLineSeen = true;
      const firstLine = parseFirstLine(trimmed);
      if (firstLine) {
        if (firstLine.chartType !== 'pestle') {
          let msg = `Expected chart type "pestle", got "${firstLine.chartType}"`;
          const hint = suggest(firstLine.chartType, ['pestle']);
          if (hint) msg += `. ${hint}`;
          return fail(lineNumber, msg);
        }
        if (firstLine.title) {
          result.title = firstLine.title;
          result.titleLineNumber = lineNumber;
        }
        continue;
      }
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (parseChartFrameLine(result, line, lineNumber, diagnostics)) {
      currentFactor = null;
      continue;
    }

    const indent = measureIndent(line);

    if (indent === 0) {
      currentFactor = null;
      const viewMatch = /^view\s*:\s*(.*)$/i.exec(trimmed);
      if (viewMatch) {
        const raw = viewMatch[1]!.trim();
        const view = raw.toLowerCase() as PestleView;
        if (!VIEWS.includes(view)) {
          report(PESTLE_DX.UNKNOWN_VIEW, lineNumber, { view: raw });
        } else if (!DRAWN_VIEWS.has(view)) {
          report(PESTLE_DX.VIEW_NOT_DRAWN, lineNumber, { view });
        } else {
          result.view = view;
        }
        continue;
      }

      const space = trimmed.search(/\s/);
      const word = space < 0 ? trimmed : trimmed.slice(0, space);
      const rest = space < 0 ? '' : trimmed.slice(space + 1).trim();
      const keyword = word.toLowerCase();

      if (SECTION_KEYS.includes(keyword)) {
        const key = keyword as PestleSectionKey;
        const existing = sectionsByKey.get(key);
        if (existing) {
          report(PESTLE_DX.DUPLICATE_SECTION, lineNumber, { section: keyword });
          // Factors that follow still land somewhere, so one slip reports once.
          currentSection = existing;
          continue;
        }
        // Prefixed with the keyword so a lone colour word (`legal yellow`)
        // still has the leading space the §1.5 trailing-token peel looks for.
        const { label, color } = extractColor(
          `${keyword} ${rest}`.trim(),
          palette,
          diagnostics,
          lineNumber
        );
        const defaults = SECTION_DEFAULTS.find((s) => s.key === key)!;
        const written = peelQuotedName(label.slice(keyword.length).trim());
        currentSection = {
          key,
          label: written || defaults.label,
          color: color ?? defaultColor(defaults.color, lineNumber),
          factors: [],
          lineNumber,
        };
        sectionsByKey.set(key, currentSection);
        continue;
      }

      if (BOOLEAN_OPTIONS.has(keyword) && !rest) {
        options[keyword] = 'on';
        continue;
      }
      if (VALUE_OPTIONS.has(keyword) && rest) {
        options[keyword] = rest;
        continue;
      }

      report(PESTLE_DX.UNKNOWN_SECTION, lineNumber, {
        word,
        nearest: nearestSection(word),
      });
      // The factors under it belong to the mistyped section; do not also
      // report each one as an orphan.
      currentSection = null;
      continue;
    }

    if (!currentSection) {
      if (result.error === null) {
        report(PESTLE_DX.ORPHAN_FACTOR, lineNumber, { factor: trimmed });
      }
      continue;
    }

    if (currentFactor && indent > factorIndent) {
      if (noteIndent === null || indent <= noteIndent) {
        currentFactor.notes = [...currentFactor.notes, trimmed];
        currentFactor.endLineNumber = lineNumber;
        noteIndent = indent;
      } else {
        report(PESTLE_DX.TOO_DEEP, lineNumber, { line: trimmed });
      }
      continue;
    }

    currentFactor = parseFactor(trimmed, lineNumber, currentSection);
    factorIndent = indent;
    noteIndent = null;
    currentSection.factors = [...currentSection.factors, currentFactor];
  }

  result.sections = SECTION_DEFAULTS.flatMap((d) => {
    const section = sectionsByKey.get(d.key);
    return section ? [section] : [];
  });
  result.acronym = pestleAcronym(result.sections.map((s) => s.key));

  if (result.sections.length === 0) {
    if (result.error === null) report(PESTLE_DX.NO_SECTIONS, 1, {});
    return result;
  }

  const factors = result.sections.flatMap((s) => s.factors);
  for (const section of result.sections) {
    if (section.factors.length === 0) {
      report(PESTLE_DX.EMPTY_SECTION, section.lineNumber, {
        section: section.key,
      });
    }
  }
  for (const factor of factors) {
    if (factor.score !== null && factor.score <= PESTLE_LOW_SCORE) {
      report(PESTLE_DX.LOW_SCORE, factor.lineNumber, {
        factor: factor.text,
        score: factor.score,
      });
    }
  }
  const high = factors.filter((f) => f.impact === 3).length;
  if (factors.length >= ALL_HIGH_MIN_FACTORS && high * 2 > factors.length) {
    const first = factors.find((f) => f.impact === 3)!;
    report(PESTLE_DX.ALL_HIGH, first.lineNumber, {
      high,
      total: factors.length,
    });
  }

  return result;
}
