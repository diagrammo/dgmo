import type { PaletteColors } from '../palettes';
import { peelGroupColor, resolveColorWithDiagnostic } from '../colors';
import {
  emit,
  formatDgmoError,
  makeDgmoError,
  makeFail,
  suggest,
} from '../diagnostics';
import { extractPaletteDirective } from '../palettes/directive';
import { JOURNEY_DX, JOURNEY_MAX_STEPS } from './limits';
import {
  JOURNEY_MAP_REGISTRY,
  withTagAliases,
} from '../utils/reserved-key-registry';
import {
  splitNameAndMeta,
  warnUnknownMetaKeys,
  peelTrailingColorName,
  peelTrailingCollapsedFlag,
  removedCollapsedWarning,
} from '../utils/parsing';
import {
  matchTagBlockHeading,
  stripDefaultModifier,
  validateTagGroupNames,
  finalizeAutoTagColors,
  AUTO_TAG_COLOR_SENTINEL,
  tagAttrKey,
  activeTagNoMatchMessage,
  peelUndrawnTreatments,
} from '../utils/tag-groups';
import {
  measureIndent,
  extractColor,
  parseFirstLine,
  OPTION_NOCOLON_RE,
} from '../utils/parsing';
import { tryStripDescriptionKeyword } from '../utils/description-helpers';
import type {
  ParsedJourneyMap,
  JourneyMapPhase,
  JourneyMapStep,
  JourneyMapPersona,
  JourneyMapAnnotation,
} from './types';
import type { TagGroup } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import type { DgmoError } from '../diagnostics';
import { normalizeLineSeparators } from '../utils/line-separators';

// ============================================================
// Regex patterns
// ============================================================

/** `[Name]`, optionally followed by a same-line tail (the `collapsed` marker). */
const PHASE_RE = /^\[(.+?)\](?:[ \t]+(.*))?$/;
const ANNOTATION_RE = /^(pain|opportunity|thought)\s*:\s*(.+)$/i;

/** Known journey-map options (key-value). */
const KNOWN_OPTIONS = new Set(['active-tag']);
/** Known journey-map boolean options (bare keyword = on). */
const KNOWN_BOOLEANS = new Set([
  'fill-tint',
  'fill-solid',
  'fill-outline',
  'no-title',
  'no-legend',
  'legend-inline',
]);

// ============================================================
// Parser
// ============================================================

export function parseJourneyMap(
  content: string,
  palette?: PaletteColors
): ParsedJourneyMap {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const options: Record<string, string> = {};
  const result: Writable<ParsedJourneyMap> = {
    type: 'journey-map',
    phases: [],
    steps: [],
    tagGroups: [],
    options,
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

  // The `palette` line is every chart type's (src/palettes/directive.ts).
  // The app preview calls this parser on raw source, so lift it here too
  // (#1469); lifting is idempotent, so the palette warnings are raised once.
  const directive = extractPaletteDirective(content);
  result.diagnostics.push(...directive.diagnostics);
  const lines = directive.content.split('\n');
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  let contentStarted = false;
  let headerLineSeen = false;
  let activeTagOptionLine = 0;
  let currentTagGroup: Writable<TagGroup> | null = null;
  let inPersona = false;
  let currentPhase: Writable<JourneyMapPhase> | null = null;
  let currentStep: Writable<JourneyMapStep> | null = null;
  let currentPersona: Writable<JourneyMapPersona> | null = null;
  let stepBaseIndent = 0;
  let phaseCounter = 0;
  let stepCounter = 0;
  let hasPhases = false;

  const aliasMap = new Map<string, string>();
  const tagValueSets = new Map<string, Set<string>>();

  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const line = lines[i]!;
    const lineNumber = i + 1;
    const trimmed = line.trim();

    // Skip empty lines
    if (!trimmed) {
      if (currentTagGroup) currentTagGroup = null;
      if (inPersona) inPersona = false;
      continue;
    }

    // Skip comments
    if (trimmed.startsWith('//')) continue;
    // Only the first content line can be the chart declaration (#1942):
    // a later `Family` or `Kanban` is a node or tag value, not a chart type.
    const isHeaderLine = !headerLineSeen;
    headerLineSeen = true;

    const indent = measureIndent(line);

    // --- Header phase ---

    // Extract chart type + title from first line
    if (!contentStarted && !currentTagGroup && !inPersona) {
      const firstLine = isHeaderLine ? parseFirstLine(trimmed) : null;
      if (firstLine) {
        if (firstLine.chartType !== 'journey-map') {
          const allTypes = ['journey-map', 'kanban', 'sequence', 'flowchart'];
          let msg = `Expected chart type "journey-map", got "${firstLine.chartType}"`;
          const hint = suggest(firstLine.chartType, allTypes);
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
    if (parseChartFrameLine(result, line, lineNumber, result.diagnostics)) {
      inPersona = false;
      continue;
    }

    // Persona keyword
    if (!contentStarted && !currentTagGroup && indent === 0) {
      const personaMatch = trimmed.match(/^persona\s+(.+)$/);
      if (personaMatch) {
        // Capture group 1 present by regex shape.
        const afterKeyword = personaMatch[1]!.trim();
        let personaName: string;
        let personaColor: string | undefined;

        // Same-line form (pipes removed in 0.18.0). Two ways to set color:
        //   1. explicit `persona <name> color: <token>` (long form)
        //   2. universal §1.5 trailing-token color (`persona <name> green`);
        //      capitalize the word (`Green`) to keep it as literal name text.
        const colorMatch = afterKeyword.match(
          /^(.+?)(?<!\s)\s+color:\s*(\S+)$/i
        );
        if (colorMatch) {
          personaName = colorMatch[1]!.trim();
          personaColor =
            resolveColorWithDiagnostic(
              colorMatch[2]!,
              lineNumber,
              result.diagnostics,
              palette
            ) ?? undefined;
        } else {
          const { label, colorName } = peelTrailingColorName(afterKeyword);
          if (colorName) {
            personaName = label;
            personaColor =
              resolveColorWithDiagnostic(
                colorName,
                lineNumber,
                result.diagnostics,
                palette
              ) ?? undefined;
          } else {
            personaName = afterKeyword;
          }
        }

        if (!personaName) {
          return fail(lineNumber, 'persona requires a name');
        }

        currentPersona = {
          name: personaName,
          ...(personaColor !== undefined && { color: personaColor }),
          lineNumber,
        };
        result.persona = currentPersona;
        inPersona = true;
        continue;
      }
      if (/^persona\s*$/.test(trimmed)) {
        return fail(lineNumber, 'persona requires a name');
      }
    }

    // Persona description (indented lines while inPersona)
    if (inPersona && indent > 0) {
      if (currentPersona) {
        currentPersona.description = currentPersona.description
          ? currentPersona.description + '\n' + trimmed
          : trimmed;
      }
      continue;
    }

    // End persona on non-indented line
    if (inPersona && indent === 0) {
      inPersona = false;
    }

    // Tag group heading
    if (!contentStarted) {
      const tagBlockMatch = matchTagBlockHeading(trimmed);
      if (tagBlockMatch) {
        currentTagGroup = {
          name: tagBlockMatch.name,
          ...(tagBlockMatch.alias !== undefined && {
            alias: tagBlockMatch.alias,
          }),
          entries: [],
          lineNumber,
        };
        if (tagBlockMatch.alias) {
          aliasMap.set(
            tagBlockMatch.alias.toLowerCase(),
            tagAttrKey(tagBlockMatch.name)
          );
        }
        aliasMap.set(
          tagAttrKey(tagBlockMatch.name),
          tagAttrKey(tagBlockMatch.name)
        );
        result.tagGroups.push(currentTagGroup);
        continue;
      }
    }

    // Tag group entries (indented under tag heading)
    if (currentTagGroup && !contentStarted) {
      if (indent > 0) {
        const { text: cleanEntry, isDefault } = stripDefaultModifier(trimmed);
        const { label: colorless, color } = extractColor(
          cleanEntry,
          palette,
          result.diagnostics,
          lineNumber
        );
        const label = peelUndrawnTreatments(
          colorless,
          'journey-map',
          result.diagnostics,
          lineNumber
        );
        // Bare value (no explicit color) → keep it; finalized below.
        if (isDefault) {
          currentTagGroup.defaultValue = label;
        } else if (currentTagGroup.entries.length === 0) {
          currentTagGroup.defaultValue = label;
        }
        currentTagGroup.entries.push({
          value: label,
          color: color ?? AUTO_TAG_COLOR_SENTINEL,
          lineNumber,
        });
        continue;
      }
      currentTagGroup = null;
    }

    // Generic header options
    if (!contentStarted && !currentTagGroup && indent === 0) {
      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch && !PHASE_RE.test(trimmed)) {
        // Capture groups 1 and 2 present by regex shape.
        const key = optMatch[1]!.trim();
        if (KNOWN_OPTIONS.has(key)) {
          options[key] = optMatch[2]!.trim();
          if (key === 'active-tag') activeTagOptionLine = lineNumber;
          continue;
        }
      }
      if (KNOWN_BOOLEANS.has(trimmed) && !PHASE_RE.test(trimmed)) {
        options[trimmed] = 'on';
        continue;
      }
    }

    // --- Content phase detection ---

    // Phase header at indent 0
    const phaseMatch = indent === 0 ? trimmed.match(PHASE_RE) : null;
    if (phaseMatch) {
      contentStarted = true;
      currentTagGroup = null;
      inPersona = false;
      hasPhases = true;

      // Finalize previous step
      if (currentStep) {
        currentStep.endLineNumber = lineNumber - 1;
      }
      currentStep = null;

      // Header tail: the bare `collapsed` flag (#1741); the removed
      // `collapsed: true` metadata (#3430) warns. Nothing else rides on a
      // phase header.
      let collapsed = false;
      let tail = (phaseMatch[2] ?? '').trim();
      const barePeel = peelTrailingCollapsedFlag(tail);
      if (barePeel.collapsed) {
        collapsed = true;
        tail = barePeel.rest.trim();
      }
      const colorPeel = peelGroupColor(
        tail,
        lineNumber,
        result.diagnostics,
        palette
      );
      tail = colorPeel.rest;
      if (tail) {
        const split = splitNameAndMeta(
          `_ ${tail}`,
          JOURNEY_MAP_REGISTRY,
          new Map(),
          undefined,
          result.diagnostics,
          lineNumber
        );
        const meta = { ...split.meta };
        if ('collapsed' in meta) {
          result.diagnostics.push(
            removedCollapsedWarning(meta['collapsed'], lineNumber)
          );
          delete meta['collapsed'];
        }
        if (split.name !== '_' || Object.keys(meta).length > 0) {
          warn(
            lineNumber,
            `Unexpected text after phase header "[${phaseMatch[1]!.trim()}]" — only a colour word and \`collapsed\` may follow it.`
          );
        }
      }

      phaseCounter++;
      currentPhase = {
        id: `phase-${phaseCounter}`,
        // Capture group 1 present by regex shape.
        name: phaseMatch[1]!.trim(),
        steps: [],
        lineNumber,
        ...(collapsed && { collapsed: true }),
        ...(colorPeel.color !== undefined && { color: colorPeel.color }),
      };
      result.phases.push(currentPhase);
      continue;
    }

    // Flat mode: indent-0 line that is not a phase/keyword — check if step
    if (indent === 0 && !contentStarted) {
      // Check if this looks like a step (contains pipe or is a bare step name)
      if (
        trimmed.includes('|') ||
        (!KNOWN_OPTIONS.has(trimmed) && !KNOWN_BOOLEANS.has(trimmed))
      ) {
        contentStarted = true;
      }
    }

    // --- Content phase ---

    if (!contentStarted) continue;

    // Mixed mode check: indent-0 non-phase line when phases exist
    if (indent === 0 && hasPhases && !phaseMatch) {
      // Stray line between phases
      if (trimmed.includes('|') || !PHASE_RE.test(trimmed)) {
        warn(
          lineNumber,
          `Step "${trimmed}" sits outside any phase and is ignored — indent it under a '[Phase]' header (per §22).`
        );
        continue;
      }
    }

    // Annotations/description on current step (deeper indent)
    if (currentStep && indent > stepBaseIndent) {
      // Check for annotation keywords
      const annoMatch = trimmed.match(ANNOTATION_RE);
      if (annoMatch) {
        // Capture groups 1 and 2 present by regex shape.
        currentStep.annotations.push({
          type: annoMatch[1]!.toLowerCase() as JourneyMapAnnotation['type'],
          text: annoMatch[2]!.trim(),
        });
        currentStep.endLineNumber = lineNumber;
        continue;
      }

      // Check for description keyword
      const descResult = tryStripDescriptionKeyword(trimmed);
      if (descResult.isKeyword) {
        currentStep.description = descResult.text;
        currentStep.endLineNumber = lineNumber;
        continue;
      }

      // Unknown deeper-indented line — treat as detail, skip silently
      currentStep.endLineNumber = lineNumber;
      continue;
    }

    // Step line (indented under phase, or indent-0 in flat mode)
    if ((currentPhase && indent > 0) || (!hasPhases && indent === 0)) {
      // Finalize previous step
      if (currentStep) {
        currentStep.endLineNumber = lineNumber - 1;
      }

      stepCounter++;
      const step = parseStepLine(
        trimmed,
        lineNumber,
        stepCounter,
        aliasMap,
        warn,
        result.diagnostics
      );
      stepBaseIndent = indent;
      currentStep = step;

      if (currentPhase) {
        currentPhase.steps.push(step);
      } else {
        result.steps.push(step);
      }
      continue;
    }

    // Unrecognized line
    if (indent > 0 && !currentPhase && hasPhases) {
      warn(
        lineNumber,
        `Indented line outside any phase — add a '[Phase]' header above it, or unindent it to a top-level step. (§22)`
      );
    }
  }

  // Finalize last step
  if (currentStep) {
    currentStep.endLineNumber = lines.length;
  }

  // --- Post-parse validation ---

  // Build tag value sets
  for (const group of result.tagGroups) {
    const values = new Set(group.entries.map((e) => e.value.toLowerCase()));
    tagValueSets.set(tagAttrKey(group.name), values);
  }

  // Validate tag values on all steps
  const allSteps = hasPhases
    ? result.phases.flatMap((p) => p.steps)
    : result.steps;

  for (const step of allSteps) {
    for (const [tagKey, tagValue] of Object.entries(step.tags)) {
      const groupKey =
        aliasMap.get(tagKey.toLowerCase()) ?? tagKey.toLowerCase();
      const validValues = tagValueSets.get(groupKey);
      if (validValues && !validValues.has(tagValue.toLowerCase())) {
        const entries = result.tagGroups
          .find((g) => tagAttrKey(g.name) === groupKey)
          ?.entries.map((e) => e.value);
        let msg = `Unknown tag value "${tagValue}" for group "${groupKey}"`;
        if (entries) {
          const hint = suggest(tagValue, entries);
          if (hint) msg += `. ${hint}`;
        }
        warn(step.lineNumber, msg);
      }
    }

    // Hint for missing scores
    if (step.score === undefined) {
      warn(
        step.lineNumber,
        `Step "${step.title}" has no score — it will not appear on the emotion curve`
      );
    }
  }

  // No content check
  if (
    result.phases.length === 0 &&
    result.steps.length === 0 &&
    !result.error
  ) {
    return fail(1, 'No phases or steps found');
  }

  capJourneySteps(result);

  // Assign palette colors to bare (colorless) tag values.
  finalizeAutoTagColors(result.tagGroups as Writable<TagGroup>[], palette);

  validateTagGroupNames(result.tagGroups, warn, (line, msg) => {
    const diag = makeDgmoError(line, msg);
    result.diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  });

  // `active-tag <group>` must name a declared tag group — warn (never error)
  // when it doesn't, or the diagram silently renders in flat neutral colours
  // and reads as "tags aren't working" rather than "you spelled it wrong".
  // Deliberately OUTSIDE any `tagGroups.length` guard: naming a group when
  // none are declared is exactly the case worth reporting.
  const activeTagWarning = activeTagNoMatchMessage(
    options['active-tag'],
    result.tagGroups,
    // The renderer synthesises a `Score` group from step scores, so it is a
    // legitimate target the parser never sees as a declared group.
    ['Score'],
    'the score legend'
  );
  if (activeTagWarning) {
    warn(activeTagOptionLine || 1, activeTagWarning, 'W_ACTIVE_TAG_NO_MATCH');
  }

  return result;
}

// Step limit (#2448): keep the first JOURNEY_MAX_STEPS steps in source order.
// A phase cut mid-way keeps its header; phases that start after the first
// dropped step go. The error sits on the first step not drawn.
function capJourneySteps(result: Writable<ParsedJourneyMap>): void {
  const all = [...result.phases.flatMap((p) => p.steps), ...result.steps];
  if (all.length <= JOURNEY_MAX_STEPS) return;
  const firstDropped = all[JOURNEY_MAX_STEPS]!.lineNumber;
  result.diagnostics.push(
    emit(JOURNEY_DX.TOO_MANY_STEPS, firstDropped, { count: all.length })
  );
  let room = JOURNEY_MAX_STEPS;
  const phases: JourneyMapPhase[] = [];
  for (const phase of result.phases) {
    if (phase.lineNumber > firstDropped) break;
    const steps = phase.steps.slice(0, room);
    room -= steps.length;
    phases.push({ ...phase, steps });
  }
  result.phases = phases;
  result.steps = result.steps.slice(0, room);
}

// ============================================================
// Step line parser
// ============================================================

function parseStepLine(
  trimmed: string,
  lineNumber: number,
  counter: number,
  aliasMap: Map<string, string>,
  warn: (line: number, message: string, code?: string) => void,
  diagnostics?: DgmoError[]
): Writable<JourneyMapStep> {
  let score: number | undefined;
  let emotionLabel: string | undefined;
  const tags: Record<string, string> = {};

  // §1.4 unified metadata grammar — same-line form; use splitNameAndMeta to
  // extract `score:`, `emotion:`, and any other reserved/tag-alias keys.
  const registry = withTagAliases(
    JOURNEY_MAP_REGISTRY,
    new Set(aliasMap.keys())
  );
  const split = splitNameAndMeta(
    trimmed,
    registry,
    aliasMap,
    undefined,
    diagnostics,
    lineNumber,
    // No name reference exists here, so `as` is part of the name (§2A.7).
    // No colour slot either: a colour word is name text (§1.5).
    { peelAlias: false, peelColor: false }
  );
  warnUnknownMetaKeys(
    split.meta,
    registry,
    (msg, code) => warn(lineNumber, msg, code),
    split.name
  );
  const title = split.name;
  const splitMeta = { ...split.meta };
  // Extract reserved score / emotion into the dedicated fields.
  if ('score' in splitMeta) {
    const scoreVal = splitMeta['score'];
    delete splitMeta['score'];
    const parsed = parseInt(scoreVal, 10);
    if (
      !isNaN(parsed) &&
      scoreVal === String(parsed) &&
      parsed >= 1 &&
      parsed <= 5
    ) {
      score = parsed;
    } else if (!isNaN(parsed) && (parsed < 1 || parsed > 5)) {
      warn(lineNumber, `Score out of range: ${parsed} (must be 1-5)`);
    } else {
      warn(lineNumber, `Score must be an integer 1-5, got ${scoreVal}`);
    }
  }
  if ('emotion' in splitMeta) {
    const emotionVal = splitMeta['emotion'];
    delete splitMeta['emotion'];
    if (emotionVal.includes(' ')) {
      warn(
        lineNumber,
        `Emotion label must be a single word — got "${emotionVal}"`
      );
    } else {
      emotionLabel = emotionVal;
    }
  }
  Object.assign(tags, splitMeta);

  return {
    id: `step-${counter}`,
    title,
    ...(score !== undefined && { score }),
    ...(emotionLabel !== undefined && { emotionLabel }),
    tags,
    annotations: [],
    lineNumber,
    endLineNumber: lineNumber,
  };
}
