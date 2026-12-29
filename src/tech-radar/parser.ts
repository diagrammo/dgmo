import {
  closestCandidate,
  emit,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import { unrecognizedLine } from '../language-rule-diagnostics';
import { MAX_RADAR_BLIPS, MAX_RADAR_BLIPS_PER_RING, RADAR_DX } from './limits';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { TECH_RADAR_REGISTRY } from '../utils/reserved-key-registry';
import {
  measureIndent,
  parseFirstLine,
  splitNameAndMeta,
  OPTION_NOCOLON_RE,
  warnUnknownMetaKeys,
  removedSpellingWarning,
  peelTrailingColorName,
} from '../utils/parsing';
import type { Writable } from '../utils/brand';
import type {
  ParsedTechRadar,
  TechRadarQuadrant,
  TechRadarBlip,
  QuadrantPosition,
  BlipTrend,
} from './types';
import { normalizeLineSeparators } from '../utils/line-separators';
import { descriptionBodyLine } from '../utils/description-helpers';

type WritableQuadrant = Omit<Writable<TechRadarQuadrant>, 'blips'> & {
  blips: Writable<TechRadarBlip>[];
};
type WritableResult = Omit<
  Writable<ParsedTechRadar>,
  'quadrants' | 'options'
> & {
  quadrants: WritableQuadrant[];
  options: Record<string, string>;
};

const VALID_POSITIONS: readonly QuadrantPosition[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

/** `top-left Techniques [colour]`: the position, then the quadrant's name (§20). */
const QUADRANT_HEADER_RE =
  /^(top-left|top-right|bottom-left|bottom-right)\s+(\S.*)$/i;

/**
 * The line a removed `Techniques quadrant: top-left, color: purple` header
 * becomes: `top-left Techniques purple` (#3474).
 */
function rewriteOldQuadrantHeader(line: string): string {
  const m =
    /^(.*?)\s*\bquadrant\s*:\s*([\w-]+)(?:\s*,\s*color\s*:\s*(\S+))?/i.exec(
      line
    );
  if (!m) return '<position> Name';
  return [m[2], m[1]!.trim() || 'Name', m[3]].filter(Boolean).join(' ');
}

const VALID_TRENDS: readonly BlipTrend[] = ['new', 'up', 'down', 'stable'];

/** Clockwise order for global numbering: TL, TR, BR, BL. */
const POSITION_ORDER: readonly QuadrantPosition[] = [
  'top-left',
  'top-right',
  'bottom-right',
  'bottom-left',
];

/** Known tech-radar options (key-value). */
const KNOWN_OPTIONS = new Set<string>([]);
/** Known tech-radar boolean options (bare keyword). */
const KNOWN_BOOLEANS = new Set<string>([
  // Blip listing is default-on (decision #48): `no-blip-legend` suppresses it.
  'no-blip-legend',
  'fill-tint',
  'fill-solid',
  'fill-outline',
  'no-title',
  'no-legend',
]);
// cspell:ignore rigns quadrent -- typos the did-you-mean below exists to catch
/** Every top-level tech-radar keyword, for a did-you-mean (#2503). */
const RADAR_KEYWORDS: readonly string[] = [
  'rings',
  ...VALID_POSITIONS,
  ...KNOWN_OPTIONS,
  ...KNOWN_BOOLEANS,
];

export function parseTechRadar(content: string): ParsedTechRadar {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const result: WritableResult = {
    type: 'tech-radar',
    title: '',
    titleLineNumber: 0,
    rings: [],
    quadrants: [],
    options: {},
    diagnostics: [],
    error: null,
  };

  const fail = makeFail(result);

  const warn = (line: number, message: string, code?: string): void => {
    result.diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };

  if (!content?.trim()) {
    return fail(0, 'No content provided');
  }

  /** Check if a string matches a declared ring name or alias (case-insensitive). */
  function isRingName(name: string): boolean {
    const lower = name.toLowerCase();
    return result.rings.some(
      (r) => r.name.toLowerCase() === lower || r.alias?.toLowerCase() === lower
    );
  }

  /** Get the canonical ring name for a case-insensitive match (by name or alias). */
  function canonicalRingName(name: string): string {
    const lower = name.toLowerCase();
    const ring = result.rings.find(
      (r) => r.name.toLowerCase() === lower || r.alias?.toLowerCase() === lower
    );
    return ring?.name ?? name;
  }

  const lines = content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let headerParsed = false;
  let inRingsBlock = false;
  let currentQuadrant: WritableQuadrant | null = null;
  let currentBlip: Writable<TechRadarBlip> | null = null;
  let blipBaseIndent = 0;
  let currentRing: string | null = null; // active ring section (new syntax)

  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard (i < lines.length).
    const line = lines[i]!;
    const lineNumber = i + 1;
    const trimmed = line.trim();
    const indent = measureIndent(line);

    // Skip empty lines
    if (!trimmed) {
      if (inRingsBlock && result.rings.length > 0) {
        inRingsBlock = false;
      }
      continue;
    }

    // Skip comments
    if (trimmed.startsWith('//')) continue;

    // --- First line: chart type + title ---
    if (!headerParsed) {
      const firstLine = parseFirstLine(trimmed);
      if (firstLine?.chartType === 'tech-radar') {
        result.title = firstLine.title ?? '';
        result.titleLineNumber = lineNumber;
        headerParsed = true;
        continue;
      }
      return fail(lineNumber, 'Expected "tech-radar" chart type declaration');
    }

    // --- Chart frame: subtitle, source, footnote, byline (#1827), column 1 ---
    if (parseChartFrameLine(result, line, lineNumber, result.diagnostics)) {
      inRingsBlock = false;
      currentBlip = null;
      continue;
    }

    // --- Rings block ---
    if (indent === 0 && trimmed === 'rings') {
      if (result.rings.length > 0) {
        warn(
          lineNumber,
          'Duplicate "rings" block — only the last is kept; merge all ring names into one "rings" block.'
        );
        result.rings = [];
      }
      inRingsBlock = true;
      currentBlip = null;
      currentQuadrant = null;
      currentRing = null;
      continue;
    }

    if (inRingsBlock) {
      if (indent > 0) {
        // Parse ring declaration: `Name`, `Name as a`, `Name alias a`, or `Name aka a`
        const aliasMatch = trimmed.match(
          /^(.+?)(?<!\s)\s+(?:as|alias|aka)\s+(\S+)\s*$/i
        );
        if (aliasMatch) {
          result.rings.push({
            // Capture groups [1] and [2] guaranteed by regex match.
            name: aliasMatch[1]!.trim(),
            alias: aliasMatch[2]!.trim(),
            lineNumber,
          });
        } else {
          result.rings.push({ name: trimmed, alias: null, lineNumber });
        }
        continue;
      }
      inRingsBlock = false;
    }

    // --- Options (bare keyword or key value, top-level only) ---
    if (indent === 0 && !trimmed.includes('|')) {
      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch) {
        // Capture groups [1] and [2] guaranteed by OPTION_NOCOLON_RE shape.
        const key = optMatch[1]!;
        if (KNOWN_OPTIONS.has(key)) {
          result.options[key] = optMatch[2]!.trim();
          currentBlip = null;
          continue;
        }
      }
      if (KNOWN_BOOLEANS.has(trimmed)) {
        result.options[trimmed] = 'on';
        currentBlip = null;
        continue;
      }
      // The removed `show-blip-legend` asked for the default (#3430).
      if (trimmed === 'show-blip-legend') {
        result.diagnostics.push(
          removedSpellingWarning(trimmed, lineNumber, {
            detail: 'The blip listing shows by default, so delete the line.',
          })
        );
        currentBlip = null;
        continue;
      }
    }

    // --- Quadrant section header: `top-left Techniques [colour]` (§20) ---
    // The position leads, as on a quadrant chart's label line (§1.8: a keyword
    // from a closed list, then the user's name, then a colour word).
    const quadrantHead = indent === 0 ? QUADRANT_HEADER_RE.exec(trimmed) : null;
    if (quadrantHead) {
      const position = quadrantHead[1]!.toLowerCase() as QuadrantPosition;
      const { label: name, colorName } = peelTrailingColorName(
        quadrantHead[2]!.trim(),
        result.diagnostics,
        lineNumber
      );
      const existing = result.quadrants.find((q) => q.position === position);
      if (existing) {
        result.diagnostics.push(
          makeDgmoError(
            lineNumber,
            `Duplicate quadrant position "${position}" — already used by "${existing.name}"`
          )
        );
        continue;
      }
      currentQuadrant = {
        name,
        position,
        color: colorName ?? null,
        lineNumber,
        blips: [],
      };
      result.quadrants.push(currentQuadrant);
      currentBlip = null;
      currentRing = null;
      continue;
    }

    // --- The removed `Name quadrant: position` header (#3474) ---
    if (indent === 0 && /\bquadrant\s*:/.test(trimmed)) {
      result.diagnostics.push(
        makeDgmoError(
          lineNumber,
          `The quadrant position leads the line now: write '${rewriteOldQuadrantHeader(trimmed)}' (per §20).`
        )
      );
      currentQuadrant = null;
      currentBlip = null;
      currentRing = null;
      continue;
    }

    // --- Inside a quadrant ---
    if (currentQuadrant && indent > 0) {
      // --- Ring section header (new syntax): indented line matching a declared ring name ---
      if (
        !trimmed.includes('|') &&
        result.rings.length > 0 &&
        isRingName(trimmed)
      ) {
        currentRing = canonicalRingName(trimmed);
        currentBlip = null;
        continue;
      }

      // --- Description lines: indented deeper than current blip ---
      if (currentBlip && indent > blipBaseIndent) {
        currentBlip.description.push(descriptionBodyLine(trimmed));
        continue;
      }

      // --- Blip with same-line metadata (§1.4) ---
      if (/\b(?:ring|trend|color|description)\s*:/.test(trimmed)) {
        const split = splitNameAndMeta(
          trimmed,
          TECH_RADAR_REGISTRY,
          undefined,
          undefined,
          undefined,
          undefined,
          // A blip has no colour slot: a colour word is name text (§1.5).
          { peelAlias: false, peelColor: false }
        );
        warnUnknownMetaKeys(
          split.meta,
          TECH_RADAR_REGISTRY,
          (msg, code) => warn(lineNumber, msg, code),
          split.name
        );
        const segments: string[] = [split.name];
        const meta: Record<string, string> = split.meta;

        // Determine ring: explicit `ring:` metadata overrides section ring
        const explicitRing = meta['ring'];
        const effectiveRing = explicitRing
          ? canonicalRingName(explicitRing)
          : currentRing;

        if (!effectiveRing) {
          result.diagnostics.push(
            makeDgmoError(
              lineNumber,
              `Blip "${segments[0]!.trim()}" has no ring assignment. Use a ring section header or add "ring: RingName" metadata.`
            )
          );
          continue;
        }

        // Validate ring name
        if (
          explicitRing &&
          result.rings.length > 0 &&
          !isRingName(explicitRing)
        ) {
          const hint = suggest(
            explicitRing,
            result.rings.map((r) => r.name)
          );
          let msg = `Unknown ring "${explicitRing}" on blip "${segments[0]!.trim()}"`;
          if (hint) msg += `. ${hint}`;
          result.diagnostics.push(makeDgmoError(lineNumber, msg));
          continue;
        }

        // Parse optional trend
        let trend: BlipTrend | null = null;
        if (meta['trend']) {
          const trendVal = meta['trend'].toLowerCase() as BlipTrend;
          if (!VALID_TRENDS.includes(trendVal)) {
            const hint = suggest(meta['trend'], [...VALID_TRENDS]);
            let msg = `Unknown trend "${meta['trend']}" on blip "${segments[0]!.trim()}". Must be one of: ${VALID_TRENDS.join(', ')}`;
            if (hint) msg += `. ${hint}`;
            result.diagnostics.push(makeDgmoError(lineNumber, msg, 'warning'));
          } else {
            trend = trendVal;
          }
        }

        currentBlip = {
          // In-bounds: split() always returns at least one element.
          name: segments[0]!.trim(),
          ring: effectiveRing,
          trend,
          // Same-line `description:` opens the body that indented lines
          // continue (§1.4.3, #3483).
          description: meta['description'] ? [meta['description']] : [],
          lineNumber,
          globalNumber: 0,
        };
        blipBaseIndent = indent;
        currentQuadrant.blips.push(currentBlip);
        continue;
      }

      // --- Blip without pipe metadata (plain name, inherits ring from section) ---
      if (currentRing) {
        currentBlip = {
          name: trimmed,
          ring: currentRing,
          trend: null,
          description: [],
          lineNumber,
          globalNumber: 0,
        };
        blipBaseIndent = indent;
        currentQuadrant.blips.push(currentBlip);
        continue;
      }

      // No ring section and no pipe metadata — error
      result.diagnostics.push(
        makeDgmoError(
          lineNumber,
          `Blip "${trimmed}" has no ring. Put it under a ring section header, or add a colon-keyed ring — '${trimmed} ring: RingName' (per §20).`
        )
      );
      continue;
    }

    // --- Unrecognized top-level line ---
    // A misspelled keyword (`rigns`, `quadrent`) gets a did-you-mean, and
    // warns on its own line even before any ring exists (#2503).
    if (indent === 0 && !trimmed.includes('|') && headerParsed) {
      const hint = suggest(trimmed.split(/\s+/)[0]!, RADAR_KEYWORDS);
      if (result.rings.length > 0 || hint) {
        result.diagnostics.push(
          unrecognizedLine(lineNumber, trimmed, {
            expected:
              "A quadrant header is '<top-left|top-right|bottom-left|bottom-right> Name [colour]' (per §20).",
            suggestion:
              closestCandidate(trimmed.split(/\s+/)[0]!, RADAR_KEYWORDS) ??
              undefined,
          })
        );
      }
    }
  }

  // --- Validation ---

  if (result.rings.length === 0) {
    result.diagnostics.push(
      makeDgmoError(
        0,
        'Missing "rings" block — declare ring names before quadrant sections'
      )
    );
  }

  if (result.quadrants.length !== 4) {
    const msg =
      result.quadrants.length === 0
        ? 'No quadrants declared. Exactly 4 quadrants are required.'
        : `Expected exactly 4 quadrants, found ${result.quadrants.length}. Each quadrant needs a unique position (top-left, top-right, bottom-left, bottom-right).`;
    result.diagnostics.push(makeDgmoError(0, msg));
  }

  enforceRadarLimits(result);

  // --- Global numbering ---
  assignGlobalNumbers(result);

  return result;
}

/**
 * Keep the first MAX_RADAR_BLIPS blips and the first MAX_RADAR_BLIPS_PER_RING
 * of each ring in each quadrant, in source order, and drop the rest. One
 * error per limit, on the first blip left out (#2504).
 */
function enforceRadarLimits(result: WritableResult): void {
  let total = 0;
  for (const q of result.quadrants) total += q.blips.length;

  let kept = 0;
  let totalLine = 0;
  let ringLine = 0;
  let ringCount = 0;
  for (const q of result.quadrants) {
    const perRing = new Map<string, number>();
    const ringTotals = new Map<string, number>();
    for (const b of q.blips)
      ringTotals.set(b.ring, (ringTotals.get(b.ring) ?? 0) + 1);
    q.blips = q.blips.filter((b) => {
      if (kept >= MAX_RADAR_BLIPS) {
        totalLine ||= b.lineNumber;
        return false;
      }
      const n = (perRing.get(b.ring) ?? 0) + 1;
      if (n > MAX_RADAR_BLIPS_PER_RING) {
        if (!ringLine) {
          ringLine = b.lineNumber;
          ringCount = ringTotals.get(b.ring) ?? n;
        }
        return false;
      }
      perRing.set(b.ring, n);
      kept++;
      return true;
    });
  }
  if (ringLine)
    result.diagnostics.push(
      emit(RADAR_DX.TOO_MANY_PER_RING, ringLine, { count: ringCount })
    );
  if (totalLine)
    result.diagnostics.push(
      emit(RADAR_DX.TOO_MANY_BLIPS, totalLine, { count: total })
    );
}

/**
 * Assign global blip numbers. Order:
 * 1. Quadrants in clockwise order: top-left, top-right, bottom-right, bottom-left
 * 2. Within each quadrant: rings from innermost to outermost
 * 3. Within each ring: declaration order
 */
function assignGlobalNumbers(result: WritableResult): void {
  const ringOrder = result.rings.map((r) => r.name);
  let counter = 1;

  for (const position of POSITION_ORDER) {
    const quadrant = result.quadrants.find((q) => q.position === position);
    if (!quadrant) continue;

    const sortedBlips = [...quadrant.blips].sort((a, b) => {
      const aRing = ringOrder.indexOf(a.ring);
      const bRing = ringOrder.indexOf(b.ring);
      if (aRing !== bRing) return aRing - bRing;
      return a.lineNumber - b.lineNumber;
    });

    for (const blip of sortedBlips) {
      blip.globalNumber = counter++;
    }
  }
}
