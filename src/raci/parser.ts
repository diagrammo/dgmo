// ============================================================
// RACI / RASCI / DACI parser
// ============================================================
//
// Three-level indented hierarchy under the chart-type header:
//   raci [title]
//   <directives>           // e.g. `no-rule-enforcement`
//   [Phase]               // optional, one level deep, bracketed
//     Task name
//       Optional description line(s)
//       Role: <markers>
//
// Patterns followed:
//   - Stack-based indent parse (org/c4 precedent)
//   - measureIndent() from utils/parsing
//   - Forgiving identity via normalizeName() — first-seen casing wins
//   - All diagnostics accumulated in result.diagnostics; never throws
//
// See `docs/dgmo-language-spec.md` § "RACI Matrix".

import { emit, makeDgmoError, makeFail, suggest } from '../diagnostics';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import { extractPaletteDirective } from '../palettes/directive';
import { MAX_RACI_ROLES, MAX_RACI_TASKS, RACI_DX } from './diagnostics';
import { resolveColorWithDiagnostic } from '../colors';
import { RACI_REGISTRY } from '../utils/reserved-key-registry';
import {
  measureIndent,
  parseFirstLine,
  splitNameAndMeta,
  peelTrailingCollapsedFlag,
  OPTION_NOCOLON_RE,
  tryParseSharedOption,
  warnUnknownMetaKeys,
  removedCollapsedWarning,
} from '../utils/parsing';
import {
  normalizeName,
  displayName as displayNameOf,
} from '../utils/name-normalize';
import { NAME_DIAGNOSTIC_CODES, nameMergedMessage } from '../diagnostics';
import type { PaletteColors } from '../palettes';
import { VARIANTS, ALL_MARKERS, inferVariant } from './variants';
import type {
  ParsedRaci,
  RaciMarker,
  RaciPhase,
  RaciRoleAssignment,
  RaciTask,
} from './types';
import type { Writable } from '../utils/brand';
import { normalizeLineSeparators } from '../utils/line-separators';
import { ownValue } from '../utils/own-key';

/** Header options that take a value (`key value`). */
/** Header options that are bare booleans (presence = on). */
const KNOWN_BOOLEANS = new Set<string>(['no-title']);
const REMOVED_BOOLEANS: Record<string, string> = {
  'no-rule-enforcement':
    '"no-rule-enforcement" has been removed — RACI validation is always active.',
};
/**
 * Valued options this chart recognizes only to say it does nothing with them.
 * A directive a chart accepts is a promise it does something, and raci has no
 * tag groups at all — there is nothing for `active-tag` to select even in
 * principle (#251). Warning beats not knowing the key: an
 * unrecognized `key value` line here falls through and becomes a TASK named
 * "active-tag Priority", which is a louder wrong answer than silence.
 */
const INERT_OPTIONS: Record<string, string> = {
  'active-tag':
    '"active-tag" does nothing on a raci chart — it has no tag groups. Colour comes from the roles; give a role its own with the block form of "roles".',
};

// Allow optional trailing color shortcut and/or pipe metadata after the
// bracket: `[Voyage] blue | desc: …` (per §1.5 universal trailing-token
// rule + the modern cycle/pyramid/ring/journey-map/b&l idiom).
// Captures: 1=label, 2=trailing content (parsed below for color + metadata).
const PHASE_RE = /^\[(.+?)\]\s*(.*)$/;
const PHASE_PALETTE_COLOR_RE =
  /^(red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white)\b/;
const ROLE_ASSIGNMENT_RE = /^([^:]+):\s*(.*)$/;
// A task line's same-line `description:` key and its value (§1.4.3, #3483).
const TASK_DESCRIPTION_RE = /(?:^|\s)description\s*:\s*(.+)$/;

/** Strip one pair of double quotes around a metadata value (§1.4.1). */
function unquoteValue(v: string): string {
  return v.length >= 2 && v.startsWith('"') && v.endsWith('"')
    ? v.slice(1, -1)
    : v;
}

/**
 * Decide whether `trimmed` is a role-assignment line and split it into
 * `rawRole` + `markersBlob`. Two accepted forms:
 *   - Explicit colon: `Bos: A R` / `Bos:` (markers may be empty).
 *   - Colon-less:    `Bos A R` / `Bos AR` — the role name is everything
 *                    before the first whitespace-separated token whose
 *                    every character is a marker letter from the union
 *                    of all variant alphabets. If no such token exists,
 *                    this isn't an assignment (likely a description line).
 *
 * The colon-less form uses the widest alphabet (R/A/S/C/I/D) so the
 * tokenizer doesn't depend on knowing the variant up front — variant
 * resolution happens AFTER parsing in a post-pass.
 *
 * Returns null when the line does not look like an assignment. The
 * caller then falls through to description / unexpected-line handling.
 */
function parseRoleAssignmentLine(
  trimmed: string
): { rawRole: string; markersBlob: string } | null {
  const colonMatch = trimmed.match(ROLE_ASSIGNMENT_RE);
  if (colonMatch) {
    return {
      // Capture groups [1] and [2] guaranteed by ROLE_ASSIGNMENT_RE shape.
      rawRole: colonMatch[1]!.trim(),
      markersBlob: colonMatch[2]!.trim(),
    };
  }
  const tokens = trimmed.split(/\s+/).filter((t) => t.length > 0);
  if (tokens.length < 2) return null;
  const isAllMarkers = (tok: string): boolean => {
    if (tok.length === 0) return false;
    for (const ch of tok) {
      if (!ALL_MARKERS.has(ch as RaciMarker)) return false;
    }
    return true;
  };
  let firstMarkerIdx = -1;
  for (let j = 0; j < tokens.length; j++) {
    // In-bounds by loop guard (j < tokens.length).
    if (isAllMarkers(tokens[j]!)) {
      firstMarkerIdx = j;
      break;
    }
  }
  // No marker token found, OR the entire line is markers (no role
  // prefix) — not a role-assignment line.
  if (firstMarkerIdx <= 0) return null;
  return {
    rawRole: tokens.slice(0, firstMarkerIdx).join(' '),
    markersBlob: tokens.slice(firstMarkerIdx).join(' '),
  };
}

/**
 * Parse RACI/RASCI/DACI source. The leading chart-type id (if a
 * recognized variant id) acts as a hint for default variant when the
 * `variant` directive is absent.
 */
export function parseRaci(
  content: string,
  palette?: PaletteColors
): ParsedRaci {
  // A public entry: U+2028 / U+2029 / lone CR make line regexes backtrack (#3415, #3514).
  content = normalizeLineSeparators(content);
  const options: Record<string, string> = {};
  const result: Writable<ParsedRaci> = {
    type: 'raci',
    variant: 'raci',
    roles: [],
    roleDisplayNames: [],
    roleColors: [],
    phases: [],
    tasksWithoutPhase: [],
    options,
    diagnostics: [],
    error: null,
  };

  const fail = makeFail(result);

  const warn = (line: number, message: string, code?: string): void => {
    result.diagnostics.push(makeDgmoError(line, message, 'warning', code));
  };

  const errorAt = (line: number, message: string, code?: string): void => {
    result.diagnostics.push(makeDgmoError(line, message, 'error', code));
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

  // ── Header phase ─────────────────────────────────────────────

  let i = 0;

  // Variant is resolved after parse purely from the markers used
  // (D → daci, S → rasci, else raci). Both D and S → E_RACI_MIXED_VARIANTS.
  // First non-empty / non-comment line: chart type + optional title.
  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  for (; i < lines.length; i++) {
    // In-bounds by loop guard (i < lines.length).
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    const firstLine = parseFirstLine(trimmed);
    if (firstLine?.chartType !== 'raci') {
      return fail(i + 1, 'Expected chart type "raci" on the first line.');
    }
    if (firstLine.title) {
      result.title = firstLine.title;
      result.titleLineNumber = i + 1;
    }
    i++;
    break;
  }

  // ── Directives + body, single pass ───────────────────────────

  // Tracks header-vs-body phase. Once we see a phase or task, the
  // header window closes — directives after that are content errors.
  let bodyStarted = false;

  // Role identity store — single source of truth for role display names.
  // role normalized key → { displayName, declaredLine }
  const roleStore = new Map<
    string,
    { displayName: string; declaredLine: number }
  >();

  // Task identity store — only used for `I_NAME_MERGED` detection on
  // tasks. Mutations look up tasks by `task.id`, which is the
  // normalized key set during parse.
  const taskStore = new Map<
    string,
    { displayName: string; declaredLine: number }
  >();

  // Explicit `roles:` directive → strict column ordering + unknown-role diagnostics.
  let rolesExplicit = false;

  // Stack-based indent tracking: which phase / task is currently
  // accepting children?
  let currentPhase: Writable<RaciPhase> | null = null;
  let currentTask: Writable<RaciTask> | null = null;
  /** Indent of the task line itself (children must be deeper than this). */
  let taskIndent = 0;
  /** True once we've parsed at least one role assignment under `currentTask`.
   *  After that, free-text lines under the task are an error. */
  let taskHasRoleAssignment = false;

  /**
   * Helper: register a role and return its normalized id. The optional
   * `color` (resolved hex) overrides any prior color for that role —
   * declared roles win over usage-only roles.
   */
  const getOrAddRole = (
    label: string,
    line: number,
    color?: string
  ): string | null => {
    const display = displayNameOf(label);
    if (!display) {
      errorAt(line, 'Role name is empty.');
      return null;
    }
    const key = normalizeName(display);
    const existing = roleStore.get(key);
    if (existing) {
      if (existing.displayName !== display) {
        warn(
          line,
          nameMergedMessage({
            incomingDisplay: display,
            incomingLine: line,
            existingDisplay: existing.displayName,
            existingLine: existing.declaredLine,
          }),
          NAME_DIAGNOSTIC_CODES.NAME_MERGED
        );
      }
      // Late color upgrade — if a previously-undeclared role gets
      // color via a later declaration, accept it.
      if (color !== undefined) {
        const idx = result.roles.indexOf(key);
        if (idx >= 0) result.roleColors[idx] = color;
      }
      return key;
    }
    roleStore.set(key, { displayName: display, declaredLine: line });
    result.roles.push(key);
    result.roleDisplayNames.push(display);
    result.roleColors.push(color);
    return key;
  };

  /** Helper: register a task identity (returns normalized id). */
  const registerTask = (display: string, line: number): string => {
    const key = normalizeName(display);
    const existing = taskStore.get(key);
    if (existing) {
      if (existing.displayName !== display) {
        warn(
          line,
          nameMergedMessage({
            incomingDisplay: display,
            incomingLine: line,
            existingDisplay: existing.displayName,
            existingLine: existing.declaredLine,
          }),
          NAME_DIAGNOSTIC_CODES.NAME_MERGED
        );
      }
    } else {
      taskStore.set(key, { displayName: display, declaredLine: line });
    }
    return key;
  };

  /** Finalize the current task — set endLineNumber to last contentful line. */
  const finalizeTask = (uptoLineExclusive: number): void => {
    if (!currentTask) return;
    let end = uptoLineExclusive - 1;
    // In-bounds: end > currentTask.lineNumber >= 1, so end-1 >= 1 and < lines.length.
    while (end > currentTask.lineNumber && !lines[end - 1]!.trim()) end--;
    currentTask.endLineNumber = end;
    if (currentPhase) currentPhase.endLineNumber = end;
    currentTask = null;
    taskHasRoleAssignment = false;
  };

  /** Finalize the current phase (also finalizes its tail task). */
  const finalizePhase = (uptoLineExclusive: number): void => {
    if (currentTask) finalizeTask(uptoLineExclusive);
    if (currentPhase) {
      let end = uptoLineExclusive - 1;
      // In-bounds: end > currentPhase.lineNumber >= 1, so end-1 >= 1 and < lines.length.
      while (end > currentPhase.lineNumber && !lines[end - 1]!.trim()) end--;
      currentPhase.endLineNumber = Math.max(currentPhase.endLineNumber, end);
      currentPhase = null;
    }
  };

  for (; i < lines.length; i++) {
    // In-bounds by loop guard (i < lines.length).
    const raw = lines[i]!;
    const lineNumber = i + 1;
    const trimmed = raw.trim();
    const indent = measureIndent(raw);

    if (!trimmed) continue;
    if (trimmed.startsWith('//')) continue;

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    // A column-1 line closes the open task and phase, as a new one would.
    if (parseChartFrameLine(result, raw, lineNumber, result.diagnostics)) {
      finalizePhase(lineNumber);
      continue;
    }

    // ── Directives (header window only, indent === 0) ──────────
    if (!bodyStarted && indent === 0 && !PHASE_RE.test(trimmed)) {
      // Bare `roles` followed by indented role names (block form):
      //   roles
      //     Cap
      //     QM
      //     Bos
      // Mirrors the kanban-tag-block / `series:` precedents. Both
      // this and the inline `roles Cap, QM, Bos` form are accepted.
      if (trimmed === 'roles') {
        rolesExplicit = true;
        let j = i + 1;
        for (; j < lines.length; j++) {
          // In-bounds by loop guard (j < lines.length).
          const next = lines[j]!;
          const nextTrim = next.trim();
          if (!nextTrim) continue;
          if (nextTrim.startsWith('//')) continue;
          // First non-indented line ends the block.
          if (next.length > 0 && next[0] !== ' ' && next[0] !== '\t') break;
          // Strip a possible trailing comma (user habit tolerance,
          // matches `collectIndentedValues`).
          const stripped = nextTrim.replace(/,\s*$/, '');
          // §1.4 unified metadata grammar — same-line cut.
          const split = splitNameAndMeta(
            stripped,
            RACI_REGISTRY,
            new Map(),
            undefined,
            result.diagnostics,
            j + 1
          );
          warnUnknownMetaKeys(
            split.meta,
            RACI_REGISTRY,
            (msg, code) => warn(j + 1, msg, code),
            split.name
          );
          const roleLabel = split.name;
          let roleColor: string | undefined;
          const colorRaw = split.color ?? split.meta['color'];
          if (colorRaw) {
            roleColor = resolveColorWithDiagnostic(
              colorRaw,
              j + 1,
              result.diagnostics,
              palette
            );
          }
          if (roleLabel) getOrAddRole(roleLabel, j + 1, roleColor);
        }
        i = j - 1; // outer loop's i++ lands on the first non-block line
        continue;
      }

      const lower = trimmed;
      const removedMsg = ownValue(REMOVED_BOOLEANS, lower);
      if (removedMsg) {
        warn(lineNumber, removedMsg);
        continue;
      }
      if (KNOWN_BOOLEANS.has(lower)) {
        options[lower] = 'on';
        continue;
      }
      if (tryParseSharedOption(trimmed, options)) continue;

      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch) {
        // Capture groups [1] and [2] guaranteed by OPTION_NOCOLON_RE shape.
        const key = optMatch[1]!.trim();
        const inertMsg = ownValue(INERT_OPTIONS, key);
        if (inertMsg) {
          warn(lineNumber, inertMsg);
          continue;
        }
        if (key === 'roles') {
          rolesExplicit = true;
          // Inline form is name-only. For per-role color use the
          // block form: each role on its own line with `| color: ...`.
          const declared = optMatch[2]!
            .trim()
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length > 0);
          for (const rawRole of declared) {
            getOrAddRole(rawRole, lineNumber);
          }
          continue;
        }
      }
      // Falls through → treated as a task line below.
    }

    // ── Phase header: `[Label]` at indent 0 ────────────────────
    if (indent === 0) {
      const phaseMatch = trimmed.match(PHASE_RE);
      if (phaseMatch) {
        bodyStarted = true;
        finalizePhase(lineNumber);
        // Capture group [1] guaranteed by PHASE_RE shape.
        const label = phaseMatch[1]!.trim();
        const display = displayNameOf(label);
        if (!display) {
          errorAt(lineNumber, 'Phase label is empty.');
          continue;
        }
        // Parse tail: the bare `collapsed` flag (#1741; the removed
        // `collapsed: true` metadata warns, #3430), then an optional
        // trailing-token color.
        let phaseColor: string | undefined;
        let tail = (phaseMatch[2] ?? '').trim();
        let collapsed = false;
        const barePeel = peelTrailingCollapsedFlag(tail);
        if (barePeel.collapsed) {
          collapsed = true;
          tail = barePeel.rest.trim();
        }
        if (/(?:^|[\s,])collapsed\s*:/.test(tail)) {
          const split = splitNameAndMeta(
            `_ ${tail}`,
            RACI_REGISTRY,
            new Map(),
            undefined,
            result.diagnostics,
            lineNumber
          );
          if ('collapsed' in split.meta) {
            result.diagnostics.push(
              removedCollapsedWarning(split.meta['collapsed'], lineNumber)
            );
          }
        }
        const colorMatch = tail.match(PHASE_PALETTE_COLOR_RE);
        if (colorMatch) {
          phaseColor = resolveColorWithDiagnostic(
            colorMatch[1]!,
            lineNumber,
            result.diagnostics,
            palette
          );
        }
        currentPhase = {
          id: normalizeName(display),
          displayName: display,
          ...(phaseColor !== undefined && { color: phaseColor }),
          tasks: [],
          lineNumber,
          endLineNumber: lineNumber,
          ...(collapsed && { collapsed: true }),
        };
        result.phases.push(currentPhase);
        continue;
      }
    }

    // Helper to start a fresh task. Called from each line-shape that
    // resolves to a task declaration.
    const startTask = (): void => {
      // A task's one same-line key is `description:` (§1.4.3, #3483):
      // the text before it is the name.
      const descCut = trimmed.match(TASK_DESCRIPTION_RE);
      const display = displayNameOf(
        descCut ? trimmed.slice(0, descCut.index).trim() : trimmed
      );
      if (!display) {
        errorAt(lineNumber, 'Task name is empty.');
        return;
      }
      const taskId = registerTask(display, lineNumber);

      const task: Writable<RaciTask> = {
        id: taskId,
        displayName: display,
        description: descCut ? unquoteValue(descCut[1]!.trim()) : '',
        roleAssignments: [],
        lineNumber,
        endLineNumber: lineNumber,
      };

      if (currentPhase) {
        currentPhase.tasks.push(task);
      } else {
        result.tasksWithoutPhase.push(task);
      }
      currentTask = task;
      taskIndent = indent;
      taskHasRoleAssignment = false;
    };

    // ── Top-level task at indent 0 (no current phase) ──────────
    if (indent === 0 && !currentPhase) {
      bodyStarted = true;
      finalizeTask(lineNumber);
      startTask();
      continue;
    }

    // ── Top-level task at indent 0 that closes an open phase ───
    if (indent === 0 && currentPhase) {
      bodyStarted = true;
      finalizePhase(lineNumber);
      startTask();
      continue;
    }

    // ── Task under an open phase: indent > 0 and either no
    //    current task yet, or this line is at-or-shallower than
    //    the current task's indent (a sibling task closing it).
    if (currentPhase && indent > 0 && (!currentTask || indent <= taskIndent)) {
      bodyStarted = true;
      finalizeTask(lineNumber);
      startTask();
      continue;
    }

    // ── Lines under an open task (indent > taskIndent) ──────────
    if (currentTask && indent > taskIndent) {
      // Snapshot — `let`-binding narrowing is lost across nested
      // closures (warn/errorAt/getOrAddRole), so capture the
      // narrowed reference once and use it for the rest of the block.
      const task: Writable<RaciTask> = currentTask;
      // Resolve to (rawRole, markersBlob) for either the colon form
      // (`Bos: A R`) or the colon-less form (`Bos A R`, `Bos AR`).
      // An indented `description: X` is the bare description line `X`
      // (§1.4.3, #3483), never a role named `description`.
      const keyedDesc = trimmed.match(/^description\s*:\s*(.+)$/);
      const parsedAssign = keyedDesc ? null : parseRoleAssignmentLine(trimmed);
      if (parsedAssign) {
        const { rawRole, markersBlob } = parsedAssign;
        const markers: RaciMarker[] = [];
        // Tokens may be space-separated (`A R`), concatenated (`AR`),
        // or any mix (`A RC I`). Split by whitespace, then by character.
        // Validation against the resolved variant's alphabet happens in
        // a post-pass after variant resolution; here we accept any token
        // from the union of alphabets and reject unknown letters outright.
        const tokens: string[] = [];
        for (const tok of markersBlob.split(/\s+/)) {
          if (!tok) continue;
          for (const ch of tok) tokens.push(ch);
        }
        for (const tok of tokens) {
          if (ALL_MARKERS.has(tok as RaciMarker)) {
            markers.push(tok as RaciMarker);
          } else {
            result.diagnostics.push(
              emit(RACI_DX.INVALID_MARKER, lineNumber, { marker: tok })
            );
          }
        }

        const roleId = getOrAddRole(rawRole, lineNumber);
        if (roleId === null) continue;

        // unknown-role diagnostic only when `roles:` is declared.
        if (rolesExplicit) {
          // The role is "unknown" if it wasn't pre-declared at the
          // header — but `getOrAddRole` adds it on first sight. So
          // detect by whether it was declared before `bodyStarted`.
          // We piggyback the `declaredLine` we recorded.
          const entry = roleStore.get(roleId);
          if (entry?.declaredLine === lineNumber) {
            const candidates = result.roleDisplayNames.filter(
              (n) => n !== entry.displayName
            );
            const hint = suggest(rawRole, candidates);
            result.diagnostics.push(
              emit(RACI_DX.UNKNOWN_ROLE, lineNumber, {
                role: rawRole,
                hint: hint ?? '',
              })
            );
          }
        }

        const assignment: RaciRoleAssignment = {
          id: roleId,
          displayName: roleStore.get(roleId)!.displayName,
          markers,
          lineNumber,
          endLineNumber: lineNumber,
        };
        task.roleAssignments.push(assignment);
        task.endLineNumber = lineNumber;
        taskHasRoleAssignment = true;
        continue;
      }

      // Description line — only valid BEFORE the first role assignment.
      if (!taskHasRoleAssignment) {
        const line = keyedDesc ? unquoteValue(keyedDesc[1]!.trim()) : trimmed;
        task.description = task.description
          ? task.description + '\n' + line
          : line;
        task.endLineNumber = lineNumber;
        continue;
      }

      // Free-text line AFTER a role assignment is unexpected.
      result.diagnostics.push(
        emit(RACI_DX.UNEXPECTED_LINE, lineNumber, { task: task.displayName })
      );
      continue;
    }

    // ── Catch-all: stray content line in body ────────────────────
    if (bodyStarted) {
      errorAt(
        lineNumber,
        `Unexpected line: '${trimmed}'. In the body expect a '[Phase]' header, an indented task name, or an assignment 'Role: A R C I' under a task. (§24A)`
      );
    } else {
      // Pre-body unrecognized line — likely a typo'd directive. Tolerate
      // by emitting a warning rather than failing the whole parse.
      warn(lineNumber, `Unrecognized directive: '${trimmed}'.`);
    }
  }

  finalizePhase(lines.length + 1);

  // ── Role and task limits (#2460) ─────────────────────────────
  capRaci(result, roleStore);

  // ── Variant resolution ───────────────────────────────────────
  //
  // Inferred purely from the markers actually used. Mixed `D` + `S` is
  // unresolvable → MIXED_VARIANTS. Falls back to RASCI for downstream rule
  // application so cells still render, but the chart-level error makes the
  // conflict loud.

  const usedMarkers: RaciMarker[] = [];
  for (const task of allTasks(result)) {
    for (const a of task.roleAssignments) {
      for (const m of a.markers) usedMarkers.push(m);
    }
  }

  const inferred = inferVariant(usedMarkers);
  if (inferred === null) {
    const titleLine = result.titleLineNumber ?? 1;
    result.diagnostics.push(emit(RACI_DX.MIXED_VARIANTS, titleLine));
    result.variant = 'rasci';
  } else {
    result.variant = inferred;
  }

  // ── Marker validation against the resolved variant ───────────
  //
  // The first pass accepted any letter from the union alphabet; now
  // that we know the variant, drop markers that fall outside it and
  // surface INVALID_MARKER for each.

  const resolvedAlphabet = VARIANTS[result.variant].alphabet;
  for (const task of allTasks(result)) {
    for (const a of task.roleAssignments) {
      const kept: RaciMarker[] = [];
      for (const m of a.markers) {
        if (resolvedAlphabet.includes(m)) {
          kept.push(m);
        } else {
          result.diagnostics.push(
            emit(RACI_DX.INVALID_MARKER, a.lineNumber, {
              marker: m,
              variant: result.variant.toUpperCase(),
              alphabet: resolvedAlphabet.join(' '),
            })
          );
        }
      }
      (a as Writable<RaciRoleAssignment>).markers = kept;
    }
  }

  // ── Constraint linting ───────────────────────────────────────

  const variantRules = VARIANTS[result.variant];

  for (const task of allTasks(result)) {
    for (const rule of variantRules.errorRules) {
      result.diagnostics.push(...rule(task));
    }
    for (const rule of variantRules.warningRules) {
      result.diagnostics.push(...rule(task));
    }
  }

  // Orphan-role check: any role declared (or first seen via assignment)
  // but never *actually* assigned a marker is dead weight on the matrix.
  const usedRoleIds = new Set<string>();
  for (const task of allTasks(result)) {
    for (const a of task.roleAssignments) {
      if (a.markers.length > 0) usedRoleIds.add(a.id);
    }
  }
  for (let i = 0; i < result.roles.length; i++) {
    const roleId = result.roles[i]!;
    if (usedRoleIds.has(roleId)) continue;
    const declared = roleStore.get(roleId);
    const displayName = result.roleDisplayNames[i] ?? roleId;
    result.diagnostics.push(
      emit(RACI_DX.ORPHAN_ROLE, declared?.declaredLine ?? 1, {
        role: displayName,
      })
    );
  }

  return result;
}

// ── Helpers ────────────────────────────────────────────────────

/** Iterate every task — phased and unphased, in source order. */
export function* allTasks(parsed: ParsedRaci): Iterable<RaciTask> {
  for (const t of parsed.tasksWithoutPhase) yield t;
  for (const phase of parsed.phases) {
    for (const t of phase.tasks) yield t;
  }
}

// Role and task limits (#2460): keep the first MAX_RACI_ROLES roles in column
// order and the first MAX_RACI_TASKS tasks in source order, drop assignments
// to roles not drawn and phases left with no task, and raise one error per
// limit on the first role or task left out.
function capRaci(
  result: Writable<ParsedRaci>,
  roleStore: ReadonlyMap<string, { declaredLine: number }>
): void {
  const roleCount = result.roles.length;
  if (roleCount > MAX_RACI_ROLES) {
    const firstDropped = result.roles[MAX_RACI_ROLES]!;
    result.diagnostics.push(
      emit(
        RACI_DX.TOO_MANY_ROLES,
        roleStore.get(firstDropped)?.declaredLine ?? 1,
        { count: roleCount }
      )
    );
    result.roles = result.roles.slice(0, MAX_RACI_ROLES);
    result.roleDisplayNames = result.roleDisplayNames.slice(0, MAX_RACI_ROLES);
    result.roleColors = result.roleColors.slice(0, MAX_RACI_ROLES);
    const kept = new Set(result.roles);
    for (const task of allTasks(result)) {
      (task as Writable<RaciTask>).roleAssignments =
        task.roleAssignments.filter((a) => kept.has(a.id));
    }
  }

  const tasks = [...allTasks(result)].sort(
    (a, b) => a.lineNumber - b.lineNumber
  );
  if (tasks.length <= MAX_RACI_TASKS) return;
  result.diagnostics.push(
    emit(RACI_DX.TOO_MANY_TASKS, tasks[MAX_RACI_TASKS]!.lineNumber, {
      count: tasks.length,
    })
  );
  const keptTasks = new Set(tasks.slice(0, MAX_RACI_TASKS));
  const cutLine = tasks[MAX_RACI_TASKS]!.lineNumber;
  result.tasksWithoutPhase = result.tasksWithoutPhase.filter((t) =>
    keptTasks.has(t)
  );
  const phases: RaciPhase[] = [];
  for (const phase of result.phases) {
    const kept = phase.tasks.filter((t) => keptTasks.has(t));
    if (
      kept.length === 0 &&
      (phase.tasks.length > 0 || phase.lineNumber > cutLine)
    )
      continue;
    phases.push({ ...phase, tasks: kept });
  }
  result.phases = phases;
}
