// ============================================================
// Pyramid Diagram — Parser
// ============================================================

import { makeDgmoError, makeFail } from '../diagnostics';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { extractPaletteDirective } from '../palettes/directive';
import type { Writable } from '../utils/brand';
import {
  measureIndent,
  parseFirstLine,
  splitNameAndMeta,
  tryParseSharedOption,
  warnUnknownMetaKeys,
} from '../utils/parsing';
import { PYRAMID_REGISTRY } from '../utils/reserved-key-registry';
import type { ParsedPyramid, PyramidLayer } from './types';
import { normalizeLineSeparators } from '../utils/line-separators';
import { descriptionBodyLine } from '../utils/description-helpers';

const MAX_LAYERS = 15;

/**
 * Parse a `.dgmo` pyramid diagram document.
 *
 * Top of file = apex of pyramid (reads top-down).
 *
 * Syntax:
 * ```
 * pyramid Maslow's Hierarchy of Needs
 *
 * inverted                               // optional — flips apex to bottom
 *
 * Self-Actualization                     // indented body = description
 *   Achieving one's full potential.
 *
 * Esteem | Respect, recognition          // bare pipe shorthand = description
 *
 * Love & Belonging | color: blue         // structured metadata
 *   Friendship, intimacy, family.
 *
 * Physiological | Food, water, rest
 * ```
 */
export function parsePyramid(content: string): ParsedPyramid {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const options: Record<string, string> = {};
  const result: Writable<ParsedPyramid> = {
    type: 'pyramid',
    title: '',
    titleLineNumber: 0,
    layers: [],
    inverted: false,
    options,
    diagnostics: [],
    error: null,
  };

  // The `palette` line is every chart type's (src/palettes/directive.ts).
  // The app preview calls this parser on raw source, so lift it here too
  // (#1469); lifting is idempotent, so the palette warnings are raised once.
  const directive = extractPaletteDirective(content);
  result.diagnostics.push(...directive.diagnostics);
  const lines = directive.content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let headerParsed = false;
  let currentLayer: Writable<PyramidLayer> | null = null;

  const fail = makeFail(result);

  const warn = (
    line: number,
    message: string,
    severity: 'warning' | 'error' = 'warning',
    code?: string
  ): void => {
    result.diagnostics.push(makeDgmoError(line, message, severity, code));
  };

  const flushLayer = (): void => {
    if (currentLayer) {
      result.layers.push(currentLayer);
      currentLayer = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    // In-bounds by loop guard.
    const raw = lines[i]!;
    const trimmed = raw.trim();

    if (!trimmed || trimmed.startsWith('//')) continue;

    const indent = measureIndent(raw);

    // ── First line: chart type declaration ──
    if (!headerParsed) {
      const firstLineResult = parseFirstLine(trimmed);
      if (firstLineResult?.chartType === 'pyramid') {
        result.title = firstLineResult.title ?? '';
        result.titleLineNumber = lineNum;
        headerParsed = true;
        continue;
      }
      return fail(lineNum, 'Expected "pyramid [Title]" as the first line.');
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    // A column-1 line closes the open layer, as a layer declaration would.
    if (parseChartFrameLine(result, raw, lineNum, result.diagnostics)) {
      flushLayer();
      continue;
    }

    // ── Bare directive: inverted ──
    if (indent === 0 && trimmed === 'inverted') {
      result.inverted = true;
      continue;
    }

    // ── Shared bare keyword: solid-fill ──
    if (indent === 0 && tryParseSharedOption(trimmed, options)) {
      continue;
    }

    // ── Top-level: layer declaration ──
    if (indent === 0) {
      flushLayer();

      // §1.4 unified metadata grammar — same-line cut.
      const split = splitNameAndMeta(
        trimmed,
        PYRAMID_REGISTRY,
        new Map(),
        undefined,
        result.diagnostics,
        lineNum,
        // No name reference exists here, so `as` is part of the name (§2A.7).
        { peelAlias: false }
      );
      warnUnknownMetaKeys(
        split.meta,
        PYRAMID_REGISTRY,
        (msg, code) => warn(lineNum, msg, 'warning', code),
        split.name
      );
      const label = split.name;
      const restMeta: Record<string, string> = { ...split.meta };
      // Color may arrive via the §1.5 trailing-token slot (`Top blue`)
      // or via the explicit `color: <name>` metadata key. Either feeds
      // the typed color slot; the metadata copy is dropped.
      const color = split.color ?? restMeta['color'];
      delete restMeta['color'];
      const description: string[] = [];
      const descFromMeta = restMeta['description'];
      if (descFromMeta) description.push(descFromMeta);
      delete restMeta['description'];

      if (!label) {
        warn(lineNum, 'Empty layer label.');
        continue;
      }

      currentLayer = {
        label,
        lineNumber: lineNum,
        ...(color !== undefined && { color }),
        description,
        metadata: restMeta,
      };
      continue;
    }

    // ── Indented: description line under current layer ──
    if (!currentLayer) {
      warn(
        lineNum,
        `Indented description "${trimmed}" has no layer above it — add a layer name on a non-indented line first. (§23)`
      );
      continue;
    }
    const descLine = trimmed.startsWith('- ')
      ? `• ${trimmed.substring(2)}`
      : descriptionBodyLine(trimmed);
    currentLayer.description.push(descLine);
  }

  flushLayer();

  if (result.layers.length < 2) {
    return fail(
      result.titleLineNumber || 1,
      'pyramid requires at least 2 layers.'
    );
  }

  if (result.layers.length > MAX_LAYERS) {
    return fail(
      result.titleLineNumber || 1,
      `pyramid supports at most ${MAX_LAYERS} layers; got ${result.layers.length}.`
    );
  }

  return result;
}
