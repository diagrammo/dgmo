// ============================================================
// Gantt Schedule Calculator
// ============================================================
//
// Takes a ParsedGantt and resolves all tasks to concrete start/end dates.
// Algorithm:
// 1. Flatten task tree, build dependency graph
// 2. Topological sort with cycle detection
// 3. Forward pass: resolve dates using universal max rule
// 4. (Optional) Critical path: backward pass to find zero-slack chain

import { emit, formatDgmoError, makeDgmoError } from '../diagnostics';
import { duplicateName, undeclaredTarget } from '../language-rule-diagnostics';
import { GANTT_DX, GANTT_MAX_SPAN_DAYS } from './limits';
import type { DgmoError } from '../diagnostics';
import type {
  ParsedGantt,
  GanttNode,
  GanttTask,
  GanttHolidays,
  GanttOptions,
  Duration,
  ResolvedSchedule,
  ResolvedSprint,
  ResolvedGroup,
  Offset,
  GanttEra,
  GanttMarker,
} from './types';
import { collectTasks, resolveTaskName, isResolverError } from './resolver';
import {
  anchorTokens,
  bracketName,
  leadingName,
  unknownEraName,
} from '../utils/era-anchor';
import { normalizeName } from '../utils/name-normalize';
import { peelQuotedName } from '../utils/parsing';
import {
  addGanttDuration,
  buildHolidaySet,
  parseGanttDate,
} from '../utils/duration';

// ── Internal types ──────────────────────────────────────────

interface TaskNode {
  task: GanttTask;
  /** IDs of tasks this task depends on (both implicit and explicit) */
  predecessors: string[];
  /** Resolved start/end dates (filled during forward pass) */
  startDate: Date | null;
  endDate: Date | null;
}

// ── Main calculator ─────────────────────────────────────────

export function calculateSchedule(parsed: ParsedGantt): ResolvedSchedule {
  const diagnostics: DgmoError[] = [...parsed.diagnostics];
  const result: ResolvedSchedule = {
    tasks: [],
    groups: [],
    startDate: new Date(),
    endDate: new Date(),
    holidays: parsed.holidays,
    tagGroups: parsed.tagGroups.slice(),
    eras: [],
    markers: [],
    sprints: [],
    options: parsed.options,
    diagnostics,
    ...(parsed.frame && { frame: parsed.frame }),
    error: parsed.error,
  };

  if (parsed.error) return result;

  const warn = (line: number, message: string): void => {
    diagnostics.push(makeDgmoError(line, message, 'warning'));
  };

  // ── Build holiday set ───────────────────────────────────

  const holidaySet = buildHolidaySet(parsed.holidays);

  // ── Determine project start ─────────────────────────────

  let projectStart: Date;
  if (parsed.options.start) {
    projectStart = parseGanttDate(parsed.options.start);
  } else {
    // Relative timeline: use epoch-like reference (Day 1 = Jan 1, 2000)
    projectStart = new Date(2000, 0, 1);
  }

  // ── Resolve offset-based eras and markers to absolute dates ──

  const atOffset = (off: Offset): string =>
    formatDate(
      addGanttDuration(
        projectStart,
        off.duration,
        parsed.holidays,
        new Set(),
        off.direction
      )
    );
  // Each end resolves on its own, so `+2w -> 2026-03-01` works; a named end
  // (task or [Group]) waits for the schedule below (#2373).
  const offsetEras = parsed.eras.map((era) => ({
    ...era,
    ...(era.offsetStart && { startDate: atOffset(era.offsetStart) }),
    ...(era.offsetEnd && { endDate: atOffset(era.offsetEnd) }),
  }));

  const offsetMarkers = parsed.markers.map((m) => {
    if (m.offsetDate) {
      const d = addGanttDuration(
        projectStart,
        m.offsetDate.duration,
        parsed.holidays,
        new Set(),
        m.offsetDate.direction
      );
      return { ...m, date: formatDate(d) };
    }
    return m;
  });

  // ── Sprint config ──────────────────────────────────────

  const sprintOpts = parsed.options.sprintLength
    ? { sprintLength: parsed.options.sprintLength }
    : undefined;

  // ── Dep offset storage ─────────────────────────────────

  const depOffsetMap = new Map<string, Offset>();

  // ── Collect all tasks ───────────────────────────────────

  const allTasks = collectTasks(parsed.nodes);
  if (allTasks.length === 0) {
    result.eras = resolveEraAnchors(offsetEras, allTasks, result, diagnostics);
    result.markers = resolveMarkerAnchors(
      offsetMarkers,
      allTasks,
      result,
      diagnostics
    );
    return result; // empty chart is valid
  }

  // A task name is declared once in its group (§26.2, decision #80): arrows
  // find a task by name, so a second task of the same name in the same group
  // is an error. The same name in another group is legal (`[Group].Task`).
  // A repeat is left out of name lookup, so an arrow finds the first one and
  // the error is the only diagnostic the repeat adds.
  const firstTaskLine = new Map<string, number>();
  const repeats = new Set<GanttTask>();
  for (const task of allTasks) {
    const key = [...task.groupPath, task.label]
      .map(normalizeName)
      .join('\u0000');
    const first = firstTaskLine.get(key);
    if (first === undefined) {
      firstTaskLine.set(key, task.lineNumber);
      continue;
    }
    repeats.add(task);
    const diag = duplicateName(task.lineNumber, task.label, 'task', first, {
      fix: 'The same name in another group is allowed.',
    });
    diagnostics.push(diag);
    result.error ??= formatDgmoError(diag);
  }
  const findable = allTasks.filter((t) => !repeats.has(t));

  // Build task map by ID
  const taskMap = new Map<string, TaskNode>();
  for (const task of allTasks) {
    taskMap.set(task.id, {
      task,
      predecessors: [],
      startDate: null,
      endDate: null,
    });
  }

  // ── Build implicit sequential dependencies ──────────────
  // New-mode charts have explicit graph structure (all deps from arrows).
  // Legacy charts need implicit sequential deps between siblings.

  if (parsed.syntaxMode === 'legacy') {
    buildImplicitDeps(parsed.nodes, taskMap);
  }

  // ── Resolve explicit -> dependencies ────────────────────

  for (const task of allTasks) {
    for (const dep of task.dependencies) {
      const resolved = resolveTaskName(dep.targetName, findable);
      if (isResolverError(resolved)) {
        if (resolved.kind === 'not_found') {
          // Tasks are curated: `-> Name` with no duration never creates one
          // (§1.7, #3428). `-> Name 3d` declares it and never gets here.
          const diag = undeclaredTarget(
            dep.lineNumber,
            dep.targetName,
            'task',
            {
              candidates: allTasks.map((t) => t.label),
              fix:
                resolved.fix ??
                `To declare it here, give it a duration ('-> ${dep.targetName} 3d').`,
            }
          );
          diagnostics.push(diag);
          result.error ??= formatDgmoError(diag);
        } else {
          warn(
            dep.lineNumber,
            `\`-> ${dep.targetName}\` — ${resolved.message}`
          );
        }
        continue;
      }

      // The dependency means: target starts after source
      // In our model: target's predecessor is source
      const targetNode = taskMap.get(resolved.task.id);
      if (targetNode) {
        // Check for redundant dependency (already a sequential predecessor)
        if (targetNode.predecessors.includes(task.id)) {
          warn(
            dep.lineNumber,
            parsed.syntaxMode === 'new'
              ? `Redundant dependency: "${dep.targetName}" already follows "${task.label}".`
              : `Redundant dependency: "${dep.targetName}" already follows "${task.label}" sequentially. Did you mean to wrap groups in \`parallel\`?`
          );
        } else {
          targetNode.predecessors.push(task.id);
          // Store dep offset info — we need it during scheduling
          if (dep.offset) {
            depOffsetMap.set(`${task.id}->${resolved.task.id}`, dep.offset);
          }
        }
      }
    }
  }

  // ── Topological sort with cycle detection ───────────────

  let sortedIds = topologicalSort(taskMap);
  if (!sortedIds) {
    // Find cycle, warn, and break it by removing one explicit dep edge
    const cycle = findCycle(taskMap);
    const cycleStr = cycle.map((id) => taskMap.get(id)!.task.label).join(' → ');
    warn(
      // Cycle is non-empty when topo sort failed; preserves prior crash-on-empty behavior.
      taskMap.get(cycle[0]!)!.task.lineNumber,
      `Circular dependency detected: ${cycleStr}. The cycle-creating dependency was dropped.`
    );

    // Remove the last edge in the cycle to break it
    // (prefer removing explicit -> deps over implicit sequential ones)
    breakCycle(cycle, taskMap, depOffsetMap);

    // Retry — if still cyclic after breaking, keep breaking until resolved
    sortedIds = topologicalSort(taskMap);
    let safety = 10;
    while (!sortedIds && safety-- > 0) {
      const nextCycle = findCycle(taskMap);
      if (nextCycle.length === 0) break;
      breakCycle(nextCycle, taskMap, depOffsetMap);
      sortedIds = topologicalSort(taskMap);
    }

    // Truly unresolvable — fall back to task insertion order
    sortedIds ??= [...taskMap.keys()];
  }

  // ── Forward pass: resolve dates ─────────────────────────

  // Indexed once: a walk of the whole tree per task was tasks × nodes (#3527).
  const groupOffsets = indexGroupOffsets(parsed.nodes);

  for (const taskId of sortedIds) {
    const node = taskMap.get(taskId)!;
    const task = node.task;

    // Determine start date: max of all predecessors' end dates (+ dep offset)
    let start: Date;

    if (task.explicitStart) {
      // Explicit date anchor
      start = parseGanttDate(task.explicitStart);
    } else if (node.predecessors.length === 0) {
      // No predecessors: starts at project start
      start = new Date(projectStart);
    } else {
      // Universal max rule: start = max(all predecessor end dates + dep offset)
      start = new Date(-8640000000000000);
      for (const predId of node.predecessors) {
        const predNode = taskMap.get(predId)!;
        if (!predNode.endDate) continue; // shouldn't happen after topo sort

        let predEnd = new Date(predNode.endDate);

        // Apply dep offset if present
        const depOffset = depOffsetMap.get(`${predId}->${taskId}`);
        if (depOffset) {
          predEnd = addGanttDuration(
            predEnd,
            depOffset.duration,
            parsed.holidays,
            holidaySet,
            depOffset.direction,
            sprintOpts
          );
        }

        if (predEnd.getTime() > start.getTime()) {
          start = predEnd;
        }
      }
    }

    // Apply group offset as floor constraint (new mode only)
    if (parsed.syntaxMode === 'new' && task.groupPath.length > 0) {
      const groupOffset =
        groupOffsets.get(task.groupPath[task.groupPath.length - 1]!) ?? null;
      if (groupOffset) {
        const groupFloor = addGanttDuration(
          new Date(projectStart),
          groupOffset.duration,
          parsed.holidays,
          holidaySet,
          groupOffset.direction,
          sprintOpts
        );
        if (groupFloor.getTime() > start.getTime()) {
          start = groupFloor;
        }
      }
    }

    // Apply task-level offset (shifts start forward or backward)
    if (task.offset) {
      start = addGanttDuration(
        start,
        task.offset.duration,
        parsed.holidays,
        holidaySet,
        task.offset.direction,
        sprintOpts
      );
      if (start.getTime() < projectStart.getTime()) {
        warn(
          task.lineNumber,
          `Negative offset on task '${task.label}' exceeds available range; start clamped to project start.`
        );
        start = new Date(projectStart);
      }
    } else if (start.getTime() < projectStart.getTime()) {
      warn(
        task.lineNumber,
        `Negative offset on dependency exceeds available range; start of '${task.label}' clamped to project start.`
      );
      start = new Date(projectStart);
    }

    // If explicit start (+ offset) conflicts with predecessors, warn but honor explicit
    if (task.explicitStart && node.predecessors.length > 0) {
      let maxPredEnd = new Date(-8640000000000000);
      for (const predId of node.predecessors) {
        const predNode = taskMap.get(predId)!;
        if (
          predNode.endDate &&
          predNode.endDate.getTime() > maxPredEnd.getTime()
        ) {
          maxPredEnd = predNode.endDate;
        }
      }
      if (start.getTime() < maxPredEnd.getTime()) {
        warn(
          task.lineNumber,
          `Explicit date ${task.explicitStart}${task.offset ? ' (with offset)' : ''} overlaps with predecessor ending ${formatDate(maxPredEnd)}. Using explicit date.`
        );
      }
    }

    // Calculate end date
    let end: Date;
    if (task.duration) {
      if (task.duration.amount === 0) {
        // Milestone: zero duration, end = start
        end = new Date(start);
      } else {
        end = addGanttDuration(
          start,
          task.duration,
          parsed.holidays,
          holidaySet,
          1,
          sprintOpts
        );
      }
    } else {
      // Explicit date task with no duration = milestone at that date
      end = new Date(start);
    }

    node.startDate = start;
    node.endDate = end;
  }

  // ── Build resolved tasks ────────────────────────────────

  // Critical path calculation (if enabled)
  const criticalSet = parsed.options.criticalPath
    ? computeCriticalPath(
        sortedIds,
        taskMap,
        depOffsetMap,
        parsed.holidays,
        holidaySet,
        sprintOpts
      )
    : new Set<string>();

  // Cascading uncertainty: uncertain if task itself is uncertain OR any predecessor is
  const uncertainSet = new Set<string>();
  for (const taskId of sortedIds) {
    const node = taskMap.get(taskId)!;
    if (node.task.uncertain) {
      uncertainSet.add(taskId);
    } else {
      for (const predId of node.predecessors) {
        if (uncertainSet.has(predId)) {
          uncertainSet.add(taskId);
          break;
        }
      }
    }
  }

  for (const taskId of sortedIds) {
    const node = taskMap.get(taskId)!;
    result.tasks.push({
      task: node.task,
      startDate: node.startDate!,
      endDate: node.endDate!,
      isCriticalPath: criticalSet.has(taskId),
      isUncertain: uncertainSet.has(taskId),
      isMilestone:
        node.task.duration?.amount === 0 ||
        (!node.task.duration && !node.task.explicitStart),
      groupPath: node.task.groupPath.slice(),
      effectiveMetadata: { ...node.task.metadata },
    });
  }

  // ── Build resolved groups ───────────────────────────────

  buildResolvedGroups(parsed.nodes, taskMap, result.groups, 0);

  // ── Resolve eras whose ends name a task or [Group] (#2373) ──

  result.eras = resolveEraAnchors(offsetEras, allTasks, result, diagnostics);
  result.markers = resolveMarkerAnchors(
    offsetMarkers,
    allTasks,
    result,
    diagnostics
  );

  // ── Compute overall date range ──────────────────────────

  if (result.tasks.length > 0) {
    // In-bounds by result.tasks.length > 0 guard.
    let minDate = result.tasks[0]!.startDate;
    let maxDate = result.tasks[0]!.endDate;
    for (const t of result.tasks) {
      if (t.startDate.getTime() < minDate.getTime()) minDate = t.startDate;
      if (t.endDate.getTime() > maxDate.getTime()) maxDate = t.endDate;
    }
    result.startDate = minDate;
    result.endDate = maxDate;

    // Span limit (#2792): each duration was checked in the parser, but tasks
    // on explicit dates or chained one after another can still reach past
    // it. Refuse before anything draws one band per day across the span.
    if (refuseLongSpan(result, diagnostics)) return result;
  }

  // ── Generate sprint bands ──────────────────────────────

  if (
    parsed.options.sprintMode &&
    parsed.options.sprintLength &&
    result.tasks.length > 0
  ) {
    // A milestone is zero-width, so one ON the end date sits in the sprint
    // that starts there (start-inclusive) and that sprint must be drawn.
    const endTime = result.endDate.getTime();
    const milestoneAtEnd = result.tasks.some(
      (t) => t.isMilestone && t.startDate.getTime() === endTime
    );
    result.sprints = generateSprintBands(
      parsed.options,
      result.startDate,
      result.endDate,
      projectStart,
      milestoneAtEnd
    );

    // Extend chart range to include the last sprint's end so it doesn't clip
    if (result.sprints.length > 0) {
      // In-bounds by result.sprints.length > 0 guard.
      const lastSprintEnd = result.sprints[result.sprints.length - 1]!.endDate;
      if (lastSprintEnd.getTime() > result.endDate.getTime()) {
        result.endDate = lastSprintEnd;
      }
    }
    // The last sprint band can stretch the chart past the limit (#2792).
    if (refuseLongSpan(result, diagnostics)) return result;
  }

  // ── Drop markers and eras outside the task range (#2493) ──

  dropOutOfRange(result, diagnostics);

  // ── Warnings ────────────────────────────────────────────

  // Missing parallel warning: 2+ top-level groups without parallel wrapper (legacy only)
  if (parsed.syntaxMode === 'legacy') {
    const topLevelGroups = parsed.nodes.filter((n) => n.kind === 'group');
    if (topLevelGroups.length >= 2) {
      const names = topLevelGroups.map((g) => g.name);
      warn(
        topLevelGroups[0]!.lineNumber,
        `${names.join(' and ')} are sequential. Wrap in \`parallel\` if they should run concurrently.`
      );
    }
  }

  return result;
}

// ── Out-of-range markers and eras ───────────────────────────

/**
 * Drop each marker more than one chart span beyond the tasks' dates, and each
 * era that does not overlap that widened range, with a warning naming it
 * (#2493). The axis covers only the tasks (plus a 2% pad), so a nearby marker
 * is drawn just past the edge, as the gallery's gantt fixtures do. Far enough
 * right (about two canvas widths, measured 2026-11-29) resvg panics on the
 * element in PNG export; one span keeps every kept element inside that. A date
 * that does not parse is dropped the same way.
 */
function dropOutOfRange(
  result: ResolvedSchedule,
  diagnostics: DgmoError[]
): void {
  const start = result.startDate.getTime();
  const end = result.endDate.getTime();
  // One span either side; a zero-length chart still allows one day.
  const margin = Math.max(end - start, 86400000);
  const lo = start - margin;
  const hi = end + margin;
  const range = `${formatDate(result.startDate)} to ${formatDate(result.endDate)}`;
  const name = (label: string): string => (label ? ` "${label}"` : '');
  const warn = (line: number, message: string): void => {
    diagnostics.push(makeDgmoError(line, message, 'warning'));
  };

  result.markers = result.markers.filter((m) => {
    const t = (m.at ?? parseGanttDate(m.date)).getTime();
    if (t >= lo && t <= hi) return true;
    warn(
      m.lineNumber,
      `marker${name(m.label)} on ${m.date || 'an invalid date'} is further outside the tasks' dates (${range}) than the chart is long, so it is not drawn.`
    );
    return false;
  });

  result.eras = result.eras.filter((e) => {
    const eStart = (e.startAt ?? parseGanttDate(e.startDate)).getTime();
    const eEnd = (e.endAt ?? parseGanttDate(e.endDate)).getTime();
    if (eEnd >= lo && eStart <= hi) return true;
    warn(
      e.lineNumber,
      `era${name(e.label)} (${e.startDate || '?'} -> ${e.endDate || '?'}) is further outside the tasks' dates (${range}) than the chart is long, so it is not drawn.`
    );
    return false;
  });
}

// ── Era anchors ─────────────────────────────────────────────

/**
 * Give each era that names a task or `[Group]` its dates from the schedule.
 * A named start takes the element's start and a named end its end, so the
 * band follows duration and start-date changes. A name wins over a date that
 * reads the same (`May`). An end that names nothing drops the era with an
 * error naming the line and the name.
 */
/** Look up a task or `[Group]` by name in the computed schedule. */
function elementSpan(
  allTasks: GanttTask[],
  result: ResolvedSchedule
): (name: string) => { start: Date; end: Date } | null {
  return (name) => {
    const group = bracketName(name);
    if (group != null) {
      const g = result.groups.find(
        (x) => normalizeName(x.name) === normalizeName(peelQuotedName(group))
      );
      return g ? { start: g.startDate, end: g.endDate } : null;
    }
    const hit = resolveTaskName(name, allTasks);
    if (isResolverError(hit)) return null;
    const t = result.tasks.find((r) => r.task.id === hit.task.id);
    return t ? { start: t.startDate, end: t.endDate } : null;
  };
}

/**
 * Give each marker that names a task or `[Group]` the element's start (#2407).
 * A name wins over a date that reads the same; a marker that names nothing
 * and has no date is dropped with an error.
 */
function resolveMarkerAnchors(
  markers: GanttMarker[],
  allTasks: GanttTask[],
  result: ResolvedSchedule,
  diagnostics: DgmoError[]
): GanttMarker[] {
  const span = elementSpan(allTasks, result);
  const out: GanttMarker[] = [];
  for (const m of markers) {
    if (m.ref === undefined) {
      out.push(m);
      continue;
    }
    const hit = leadingName(m.ref, span);
    if (hit) {
      out.push({
        ...m,
        date: formatDate(hit.hit.start),
        at: hit.hit.start,
        label: peelQuotedName(hit.rest),
      });
    } else if (m.date) {
      out.push(m);
    } else {
      const first = anchorTokens(m.ref)[0] ?? m.ref;
      diagnostics.push(
        makeDgmoError(
          m.lineNumber,
          `marker: nothing named "${peelQuotedName(first)}" — a marker takes a date, a +offset, or a task or [Group] name.`
        )
      );
    }
  }
  return out;
}

function resolveEraAnchors(
  eras: GanttEra[],
  allTasks: GanttTask[],
  result: ResolvedSchedule,
  diagnostics: DgmoError[]
): GanttEra[] {
  const span = elementSpan(allTasks, result);
  const out: GanttEra[] = [];
  for (const era of eras) {
    if (era.startRef === undefined && era.endRef === undefined) {
      out.push(era);
      continue;
    }
    let next: GanttEra = era;
    if (era.startRef !== undefined) {
      const s = span(era.startRef);
      if (s) {
        next = { ...next, startDate: formatDate(s.start), startAt: s.start };
      } else if (!era.startDate) {
        diagnostics.push(
          makeDgmoError(
            era.lineNumber,
            unknownEraName(
              era.startRef,
              'a date, a +offset, or a task or [Group] name'
            )
          )
        );
        continue;
      }
    }
    if (era.endRef !== undefined) {
      const e = leadingName(era.endRef, span);
      if (e) {
        next = {
          ...next,
          endDate: formatDate(e.hit.end),
          endAt: e.hit.end,
          label: peelQuotedName(e.rest),
        };
      } else if (!era.endDate) {
        diagnostics.push(
          makeDgmoError(
            era.lineNumber,
            unknownEraName(
              anchorTokens(era.endRef)[0] ?? era.endRef,
              'a date, a +offset, or a task or [Group] name'
            )
          )
        );
        continue;
      }
    }
    // A band that ends before it starts draws nothing; say why (#2373).
    const s0 = next.startAt?.getTime() ?? Date.parse(next.startDate);
    const e0 = next.endAt?.getTime() ?? Date.parse(next.endDate);
    if (e0 < s0) {
      diagnostics.push(
        makeDgmoError(
          era.lineNumber,
          `era ends before it starts (${next.endDate} is before ${next.startDate}), so it is not drawn.`,
          'warning'
        )
      );
    }
    out.push(next);
  }
  return out;
}

// ── Implicit dependency builder ─────────────────────────────

/**
 * Walk the gantt tree and create implicit sequential dependencies.
 * - Siblings are sequential (each task depends on the previous sibling)
 * - Parallel block children all share the parent's predecessor
 * - Groups: children are sequential within the group
 */
function buildImplicitDeps(
  nodes: readonly GanttNode[],
  taskMap: Map<string, TaskNode>
): void {
  walkChildren(nodes, null);

  function walkChildren(
    children: readonly GanttNode[],
    afterTaskId: string | null
  ) {
    let prevTaskId = afterTaskId;

    for (const node of children) {
      if (node.kind === 'task') {
        if (prevTaskId) {
          const taskNode = taskMap.get(node.id);
          if (taskNode && !taskNode.predecessors.includes(prevTaskId)) {
            taskNode.predecessors.push(prevTaskId);
          }
        }
        prevTaskId = node.id;
      } else if (node.kind === 'group') {
        // Walk group children sequentially, starting after prevTaskId
        const lastId = walkSequential(node.children, prevTaskId);
        if (lastId) prevTaskId = lastId;
      } else if (node.kind === 'parallel') {
        // All parallel children start after prevTaskId
        // The parallel block "ends" when all children end
        // We need to find the last task in each branch
        const branchLastIds: string[] = [];
        for (const child of node.children) {
          if (child.kind === 'task') {
            if (prevTaskId) {
              const taskNode = taskMap.get(child.id);
              if (taskNode && !taskNode.predecessors.includes(prevTaskId)) {
                taskNode.predecessors.push(prevTaskId);
              }
            }
            branchLastIds.push(child.id);
          } else if (child.kind === 'group') {
            // First task in group depends on prevTaskId
            const firstId = findFirstTask(child.children);
            if (firstId && prevTaskId) {
              const taskNode = taskMap.get(firstId);
              if (taskNode && !taskNode.predecessors.includes(prevTaskId)) {
                taskNode.predecessors.push(prevTaskId);
              }
            }
            // Walk sequentially within the group
            walkSequential(child.children, null); // internal deps only
            const lastId = findLastTask(child.children);
            if (lastId) branchLastIds.push(lastId);
          } else if (child.kind === 'parallel') {
            // Nested parallel — recurse
            walkChildren([child], prevTaskId);
            const lastId = findLastTask(child.children);
            if (lastId) branchLastIds.push(lastId);
          }
        }
        // After parallel, next sibling depends on ALL branch ends
        if (branchLastIds.length > 0) {
          prevTaskId = null;
          const nextIdx = children.indexOf(node) + 1;
          if (nextIdx < children.length) {
            // In-bounds by nextIdx < children.length guard.
            const nextFirstId = findFirstTask([children[nextIdx]!]);
            if (nextFirstId) {
              const nextNode = taskMap.get(nextFirstId);
              if (nextNode) {
                for (const branchId of branchLastIds) {
                  if (!nextNode.predecessors.includes(branchId)) {
                    nextNode.predecessors.push(branchId);
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  function walkSequential(
    children: readonly GanttNode[],
    afterTaskId: string | null
  ): string | null {
    let prevTaskId = afterTaskId;
    for (const node of children) {
      if (node.kind === 'task') {
        if (prevTaskId) {
          const taskNode = taskMap.get(node.id);
          if (taskNode && !taskNode.predecessors.includes(prevTaskId)) {
            taskNode.predecessors.push(prevTaskId);
          }
        }
        prevTaskId = node.id;
      } else if (node.kind === 'group') {
        const lastId = walkSequential(node.children, prevTaskId);
        if (lastId) prevTaskId = lastId;
      } else if (node.kind === 'parallel') {
        walkChildren([node], prevTaskId);
        const lastId = findLastTask(node.children);
        if (lastId) prevTaskId = lastId;
      }
    }
    return prevTaskId;
  }
}

/** Find the first task ID in a tree (depth-first). */
function findFirstTask(nodes: readonly GanttNode[]): string | null {
  for (const node of nodes) {
    if (node.kind === 'task') return node.id;
    if (node.kind === 'group' || node.kind === 'parallel') {
      const found = findFirstTask(node.children);
      if (found) return found;
    }
  }
  return null;
}

/** Find the last task ID in a tree (depth-first, last branch). */
function findLastTask(nodes: readonly GanttNode[]): string | null {
  for (let i = nodes.length - 1; i >= 0; i--) {
    // In-bounds by reverse loop guard (i ranges over valid indices).
    const node = nodes[i]!;
    if (node.kind === 'task') return node.id;
    if (node.kind === 'group' || node.kind === 'parallel') {
      const found = findLastTask(node.children);
      if (found) return found;
    }
  }
  return null;
}

// ── Topological sort ────────────────────────────────────────

function topologicalSort(taskMap: Map<string, TaskNode>): string[] | null {
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const [id, node] of taskMap) {
    inDegree.set(id, node.predecessors.length);
    for (const pred of node.predecessors) {
      const adj = adjacency.get(pred) ?? [];
      adj.push(id);
      adjacency.set(pred, adj);
    }
  }

  const queue: string[] = [];
  for (const [id, degree] of inDegree) {
    if (degree === 0) queue.push(id);
  }

  const sorted: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    sorted.push(current);
    for (const succ of adjacency.get(current) ?? []) {
      const newDegree = (inDegree.get(succ) ?? 1) - 1;
      inDegree.set(succ, newDegree);
      if (newDegree === 0) queue.push(succ);
    }
  }

  return sorted.length === taskMap.size ? sorted : null;
}

function findCycle(taskMap: Map<string, TaskNode>): string[] {
  const visited = new Set<string>();
  const onStack = new Set<string>();
  const parent = new Map<string, string>();

  for (const id of taskMap.keys()) {
    if (!visited.has(id)) {
      const cycle = dfs(id);
      if (cycle) return cycle;
    }
  }
  return [];

  function dfs(id: string): string[] | null {
    visited.add(id);
    onStack.add(id);

    const successors: string[] = [];
    for (const [otherId, otherNode] of taskMap) {
      if (otherNode.predecessors.includes(id)) {
        successors.push(otherId);
      }
    }

    for (const succ of successors) {
      if (!visited.has(succ)) {
        parent.set(succ, id);
        const cycle = dfs(succ);
        if (cycle) return cycle;
      } else if (onStack.has(succ)) {
        const cycle = [succ];
        let current = id;
        while (current !== succ) {
          cycle.push(current);
          current = parent.get(current)!;
        }
        cycle.push(succ);
        return cycle.reverse();
      }
    }

    onStack.delete(id);
    return null;
  }
}

/**
 * Break a cycle by removing the last edge. The cycle array is [A, B, ..., A]
 * (starts and ends with the same node). We remove A's predecessor edge to
 * the penultimate node, which breaks the cycle.
 */
function breakCycle(
  cycle: string[],
  taskMap: Map<string, TaskNode>,
  depOffsetMap: Map<string, Offset>
): void {
  if (cycle.length < 3) return; // need at least [A, B, A]
  // Remove the edge from second-to-last → first (i.e. the edge that closes the cycle)
  // In-bounds by cycle.length >= 3 guard above.
  const fromId = cycle[cycle.length - 2]!;
  const toId = cycle[0]!;
  const toNode = taskMap.get(toId);
  if (toNode) {
    const idx = toNode.predecessors.indexOf(fromId);
    if (idx !== -1) {
      toNode.predecessors.splice(idx, 1);
      depOffsetMap.delete(`${fromId}->${toId}`);
    }
  }
}

// ── Critical path ───────────────────────────────────────────

function computeCriticalPath(
  sortedIds: string[],
  taskMap: Map<string, TaskNode>,
  depOffsetMap: Map<string, Offset>,
  holidays: GanttHolidays,
  holidaySet: Set<string>,
  sprintOpts?: { sprintLength?: Duration }
): Set<string> {
  if (sortedIds.length === 0) return new Set();

  const latestEnd = new Map<string, number>();
  const latestStart = new Map<string, number>();

  let projectEnd = 0;
  for (const id of sortedIds) {
    const node = taskMap.get(id)!;
    if (node.endDate && node.endDate.getTime() > projectEnd) {
      projectEnd = node.endDate.getTime();
    }
  }

  const successors = new Map<string, string[]>();
  for (const [id, node] of taskMap) {
    for (const pred of node.predecessors) {
      const succs = successors.get(pred) ?? [];
      succs.push(id);
      successors.set(pred, succs);
    }
  }

  // Backward pass (reverse order)
  for (let i = sortedIds.length - 1; i >= 0; i--) {
    // In-bounds by loop guard.
    const id = sortedIds[i]!;
    const node = taskMap.get(id)!;
    const succs = successors.get(id) ?? [];

    if (succs.length === 0) {
      latestEnd.set(id, projectEnd);
    } else {
      let minVal = Infinity;
      for (const succId of succs) {
        let succLS = latestStart.get(succId);
        if (succLS === undefined) continue;

        // Reverse successor's task-level offset
        const succTask = taskMap.get(succId)!.task;
        if (succTask.offset) {
          const reverseDir = (succTask.offset.direction * -1) as 1 | -1;
          const adjusted = addGanttDuration(
            new Date(succLS),
            succTask.offset.duration,
            holidays,
            holidaySet,
            reverseDir,
            sprintOpts
          );
          succLS = adjusted.getTime();
        }

        // Reverse dep offset
        const depOffset = depOffsetMap.get(`${id}->${succId}`);
        if (depOffset) {
          const reverseDir = (depOffset.direction * -1) as 1 | -1;
          const adjusted = addGanttDuration(
            new Date(succLS),
            depOffset.duration,
            holidays,
            holidaySet,
            reverseDir,
            sprintOpts
          );
          succLS = adjusted.getTime();
        }

        if (succLS < minVal) {
          minVal = succLS;
        }
      }
      latestEnd.set(id, minVal);
    }

    const duration = node.endDate!.getTime() - node.startDate!.getTime();
    latestStart.set(id, latestEnd.get(id)! - duration);
  }

  const critical = new Set<string>();
  for (const id of sortedIds) {
    const node = taskMap.get(id)!;
    const slack = (latestStart.get(id) ?? 0) - node.startDate!.getTime();
    if (Math.abs(slack) < 86400000) {
      critical.add(id);
    }
  }

  return critical;
}

// ── Resolved groups builder ─────────────────────────────────

function buildResolvedGroups(
  nodes: readonly GanttNode[],
  taskMap: Map<string, TaskNode>,
  groups: ResolvedGroup[],
  depth: number
): void {
  for (const node of nodes) {
    if (node.kind === 'group') {
      const childTasks = collectTasks(node.children);
      if (childTasks.length === 0) {
        groups.push({
          name: node.name,
          color: node.color,
          metadata: node.metadata,
          startDate: new Date(),
          endDate: new Date(),
          progress: null,
          lineNumber: node.lineNumber,
          depth,
          ...(node.collapsed && { collapsed: true }),
        });
        continue;
      }

      let minStart = Infinity;
      let maxEnd = -Infinity;
      let totalProgress = 0;
      let totalDuration = 0;
      let hasProgress = false;

      for (const task of childTasks) {
        const resolved = taskMap.get(task.id);
        if (!resolved?.startDate || !resolved?.endDate) continue;
        if (resolved.startDate.getTime() < minStart)
          minStart = resolved.startDate.getTime();
        if (resolved.endDate.getTime() > maxEnd)
          maxEnd = resolved.endDate.getTime();
        const dur = resolved.endDate.getTime() - resolved.startDate.getTime();
        totalDuration += dur;
        if (task.progress !== null) {
          totalProgress += task.progress * dur;
          hasProgress = true;
        }
      }

      groups.push({
        name: node.name,
        color: node.color,
        metadata: node.metadata,
        startDate: new Date(minStart === Infinity ? 0 : minStart),
        endDate: new Date(maxEnd === -Infinity ? 0 : maxEnd),
        progress:
          hasProgress && totalDuration > 0
            ? totalProgress / totalDuration
            : null,
        lineNumber: node.lineNumber,
        depth,
        ...(node.collapsed && { collapsed: true }),
      });

      buildResolvedGroups(node.children, taskMap, groups, depth + 1);
    } else if (node.kind === 'parallel') {
      buildResolvedGroups(node.children, taskMap, groups, depth);
    }
  }
}

// ── Sprint band generation ──────────────────────────────────

function generateSprintBands(
  options: GanttOptions,
  chartStart: Date,
  chartEnd: Date,
  projectStart: Date,
  milestoneAtEnd = false
): ResolvedSprint[] {
  const sprintLength = options.sprintLength!;
  const sprintNumber = options.sprintNumber ?? 1;

  // Determine anchor date: sprint-start, else the chart start (dated or relative)
  let anchorDate: Date;
  if (options.sprintStart) {
    anchorDate = new Date(options.sprintStart + 'T00:00:00');
  } else {
    anchorDate = new Date(projectStart);
  }
  anchorDate.setHours(0, 0, 0, 0);

  // Sprint length in whole days (parser ensures only d/w with integer day result)
  const sprintDays = Math.round(
    sprintLength.amount * (sprintLength.unit === 'w' ? 7 : 1)
  );
  if (sprintDays <= 0) return []; // defensive guard

  // Bail if anchor date is invalid (e.g. sprint-start 2026-13-45)
  if (Number.isNaN(anchorDate.getTime())) return [];

  // Calculate which sprint chartStart falls in, relative to the anchor
  const chartStartTime = new Date(chartStart);
  chartStartTime.setHours(0, 0, 0, 0);
  const chartEndTime = new Date(chartEnd);
  chartEndTime.setHours(0, 0, 0, 0);

  const msPerDay = 86400000;
  const dayDiff = Math.floor(
    (chartStartTime.getTime() - anchorDate.getTime()) / msPerDay
  );
  // Floor division: which sprint index (from anchor) does chartStart fall in?
  const startSprintIndex = Math.floor(dayDiff / sprintDays);

  const sprints: ResolvedSprint[] = [];
  const maxSprints = 1000; // safety guard against infinite loops

  // Generate sprints that overlap with [chartStart, chartEnd]
  // Sprint at index i (relative to anchor) has number: sprintNumber + i
  for (let i = startSprintIndex; sprints.length < maxSprints; i++) {
    const sprintStartDate = new Date(anchorDate);
    sprintStartDate.setDate(sprintStartDate.getDate() + i * sprintDays);
    sprintStartDate.setHours(0, 0, 0, 0);

    const sprintEndDate = new Date(sprintStartDate);
    sprintEndDate.setDate(sprintEndDate.getDate() + sprintDays);
    sprintEndDate.setHours(0, 0, 0, 0);

    // chartEnd is EXCLUSIVE (a task's end is the midnight after its last
    // day), so a sprint starting on it holds no work and is not drawn —
    // unless a zero-width milestone sits exactly there (#2384).
    const startTime = sprintStartDate.getTime();
    if (startTime > chartEndTime.getTime()) break;
    if (startTime === chartEndTime.getTime() && !milestoneAtEnd) break;

    sprints.push({
      number: sprintNumber + i,
      startDate: sprintStartDate,
      endDate: sprintEndDate,
    });
  }

  return sprints;
}

// ── Utility ─────────────────────────────────────────────────

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * The offset of each group name: the first group of that name, in document
 * order (depth first), that carries one. The same answer a search of the
 * whole tree per task gave, read once.
 */
function indexGroupOffsets(nodes: readonly GanttNode[]): Map<string, Offset> {
  const offsets = new Map<string, Offset>();
  function walk(children: readonly GanttNode[]): void {
    for (const node of children) {
      if (node.kind === 'group') {
        if (node.offset && !offsets.has(node.name)) {
          offsets.set(node.name, node.offset);
        }
        walk(node.children);
      } else if (node.kind === 'parallel') {
        walk(node.children);
      }
    }
  }
  walk(nodes);
  return offsets;
}

/**
 * Span limit (#2792): refuse a resolved schedule that covers more than
 * GANTT_MAX_SPAN_DAYS, and empty it so nothing draws one band per day.
 * Returns true when it refused.
 */
function refuseLongSpan(
  result: ResolvedSchedule,
  diagnostics: DgmoError[]
): boolean {
  const spanDays =
    (result.endDate.getTime() - result.startDate.getTime()) / 86_400_000;
  if (!(spanDays > GANTT_MAX_SPAN_DAYS)) return false;
  const last =
    result.tasks.find(
      (t) => t.endDate.getTime() === result.endDate.getTime()
    ) ?? result.tasks[result.tasks.length - 1];
  const diag = emit(GANTT_DX.SPAN_TOO_LONG, last?.task.lineNumber ?? 1, {
    what: 'This gantt',
    days: Math.round(spanDays),
  });
  diagnostics.push(diag);
  result.error = formatDgmoError(diag);
  result.tasks = [];
  result.groups = [];
  result.eras = [];
  result.markers = [];
  result.sprints = [];
  return true;
}
