// ============================================================
// Gantt Task Reference Resolver
// ============================================================
//
// Resolves `-> TargetName` dependency references to actual tasks.
// A group qualifier is bracketed: `[Group].Task` (§1.8, decision #110).

import type { GanttTask, GanttNode } from './types';
import { normalizeName } from '../utils/name-normalize';
import { peelQuotedName } from '../utils/parsing';

interface ResolverMatch {
  task: GanttTask;
}

interface ResolverError {
  kind: 'not_found' | 'ambiguous';
  message: string;
  /** A bare `Group.Task`: the bracketed rewrite to suggest (decision #110). */
  fix?: string;
}

type ResolverResult = ResolverMatch | ResolverError;

export function isResolverError(r: ResolverResult): r is ResolverError {
  return 'kind' in r;
}

/**
 * Collect all tasks from a tree of GanttNodes, annotating each with its
 * fully qualified group path (e.g., ["Backend", "API"]).
 */
export function collectTasks(nodes: readonly GanttNode[]): GanttTask[] {
  const tasks: GanttTask[] = [];
  function walk(children: readonly GanttNode[]) {
    for (const node of children) {
      if (node.kind === 'task') {
        tasks.push(node);
      } else if (node.kind === 'group' || node.kind === 'parallel') {
        walk(node.children);
      }
    }
  }
  walk(nodes);
  return tasks;
}

/**
 * Resolve a dependency target name to a task.
 *
 * A group is referenced in the brackets it is declared with (§1.8, decision
 * #110): `[Backend].Deploy`, or `[Backend].[API].Deploy` for a nested group.
 * A bare name matches a task label exactly, dots and all, so `v1.2 Release`
 * is one task. A bare `Backend.Deploy` that would name a task in group
 * Backend resolves nothing; its error names the bracketed rewrite.
 *
 * Returns a match or an error with helpful suggestions.
 */
const BRACKET_QUALIFIER_RE = /^\[(.+?)\]\.(.+)$/;

/** `[Backend].[API].Deploy` → groups `['Backend', 'API']`, label `Deploy`. */
function splitQualifiers(
  name: string
): { groups: string[]; label: string } | null {
  const groups: string[] = [];
  let rest = name;
  for (let m = rest.match(BRACKET_QUALIFIER_RE); m;) {
    groups.push(peelQuotedName(m[1]!.trim()));
    rest = m[2]!.trim();
    m = rest.match(BRACKET_QUALIFIER_RE);
  }
  return groups.length > 0 ? { groups, label: peelQuotedName(rest) } : null;
}

/** The bracketed reference that names one task: `[Backend].[API].Deploy`. */
function qualifiedName(t: GanttTask): string {
  return [...t.groupPath.map((g) => `[${g}]`), t.label].join('.');
}

/** Disambiguation message when a name matches more than one task. */
function ambiguousTaskMessage(trimmed: string, matches: GanttTask[]): string {
  return `Multiple tasks match "${trimmed}". Did you mean ${matches
    .map((t) => `\`${qualifiedName(t)}\``)
    .join(' or ')}?`;
}

/** True when `groups` matches a contiguous run of the task's group path. */
function matchesGroupPath(
  groupPath: readonly string[],
  groups: readonly string[]
): boolean {
  const path = groupPath.map(normalizeName);
  const want = groups.map(normalizeName);
  for (let i = 0; i + want.length <= path.length; i++) {
    if (want.every((g, k) => path[i + k] === g)) return true;
  }
  return false;
}

/**
 * The bracketed rewrite of a bare `Group.Task` reference, when one task
 * answers it: `Backend.Deploy` → `[Backend].Deploy`.
 */
function bracketedRewrite(
  normName: string,
  allTasks: readonly GanttTask[]
): string | null {
  const hits = new Set<string>();
  for (const t of allTasks) {
    const path = t.groupPath;
    for (let i = 0; i < path.length; i++) {
      for (let j = i; j < path.length; j++) {
        const run = path.slice(i, j + 1);
        if (normalizeName([...run, t.label].join('.')) === normName) {
          hits.add([...run.map((g) => `[${g}]`), t.label].join('.'));
        }
      }
    }
  }
  return hits.size === 1 ? [...hits][0]! : null;
}

export function resolveTaskName(
  name: string,
  allTasks: GanttTask[]
): ResolverResult {
  // §2.2 quoting is the escape hatch for a reserved character — peel it so a
  // quoted reference and a bare one land on the same task.
  const trimmed = peelQuotedName(name.trim()).trim();

  const qualified = splitQualifiers(trimmed);
  const normLabel = normalizeName(qualified ? qualified.label : trimmed);
  // Forgiving normalization (case-insensitive, whitespace-collapsed) per the
  // universal name handling spec — `myTask` and `MyTask` are one task.
  const matches = allTasks.filter(
    (t) =>
      normalizeName(t.label) === normLabel &&
      (!qualified || matchesGroupPath(t.groupPath, qualified.groups))
  );
  if (matches.length === 1) {
    // In-bounds by length === 1 check.
    return { task: matches[0]! };
  }
  if (matches.length > 1) {
    return {
      kind: 'ambiguous',
      message: ambiguousTaskMessage(trimmed, matches),
    };
  }

  const rewrite = qualified
    ? null
    : bracketedRewrite(normalizeName(trimmed), allTasks);
  return {
    kind: 'not_found',
    message: `No task found with name "${trimmed}".`,
    ...(rewrite
      ? {
          fix: `A group is referenced in its brackets: write '${rewrite}'.`,
        }
      : {}),
  };
}
