// ============================================================
// sequence/steps.ts — step-through (#2970): what a step is, and which folds
// are open at each one. Pure: no DOM, no layout.
// ============================================================

import type {
  ParsedSequenceDgmo,
  SequenceBlock,
  SequenceElement,
} from './parser';
import { isSequenceBlock, isSequenceSection } from './element-guards';
import { sequenceBlockArms } from './collapse';

/**
 * One step of a step-through (#2970): a message the author wrote, or a folded
 * section or block, which is one step and opens on the next.
 */
export interface SequenceStep {
  /**
   * Source line: the message's, or the folded section's or block's. The share
   * link's `st` holds the line of the last step shown, never a count.
   */
  readonly line: number;
  readonly kind: 'message' | 'fold';
  /**
   * The fold set's key when it is not the line: a folded `if` branch (#2960),
   * keyed as `sequenceBlockArms` describes. Absent = the line.
   */
  readonly key?: number;
  /** The message's label, or the folded section's or block's. */
  readonly label: string;
  /** A message's sender and receiver, by participant label. */
  readonly from?: string;
  readonly to?: string;
  /** The top-level section the step sits under, by label. */
  readonly section?: string;
}

/** The folds and hidden messages a step list is taken under. */
export interface SequenceStepFolds {
  /** Folded sections by divider line (the renderer's `collapsedSections`). */
  readonly collapsedSections?: ReadonlySet<number> | undefined;
  /** Folded blocks by block line (the renderer's resolved `collapsedBlocks`). */
  readonly collapsedBlocks: ReadonlySet<number>;
  /** Source lines of the messages hidden by tag: not steps. */
  readonly hiddenLines: ReadonlySet<number>;
}

function blockLabel(block: SequenceBlock): string {
  return block.label ? `${block.type} ${block.label}` : block.type;
}

/**
 * The steps of a sequence, in source order, under the author's folds (#2970).
 * A message hidden by tag is not a step. A folded section or block is one
 * step, followed by the steps inside it; a folded participant group changes
 * nothing, its messages still count.
 */
export function collectSequenceSteps(
  parsed: ParsedSequenceDgmo,
  folds: SequenceStepFolds
): SequenceStep[] {
  const labelOf = new Map(parsed.participants.map((p) => [p.id, p.label]));
  const steps: SequenceStep[] = [];
  let section: string | undefined;
  const walk = (els: readonly SequenceElement[], top: boolean): void => {
    for (const el of els) {
      if (isSequenceSection(el)) {
        // Only a top-level section folds, and only it groups the dots.
        if (!top) continue;
        section = el.label;
        if (folds.collapsedSections?.has(el.lineNumber)) {
          steps.push({
            line: el.lineNumber,
            kind: 'fold',
            label: el.label,
            section,
          });
        }
      } else if (isSequenceBlock(el)) {
        if (folds.collapsedBlocks.has(el.lineNumber)) {
          steps.push({
            line: el.lineNumber,
            kind: 'fold',
            label: blockLabel(el),
            ...(section !== undefined && { section }),
          });
        }
        const arms = sequenceBlockArms(el);
        if (arms.length === 0) walk(el.children, false);
        // A folded branch is a step of its own, then the steps inside it.
        for (const arm of arms) {
          if (folds.collapsedBlocks.has(arm.key)) {
            steps.push({
              line: arm.openLine,
              kind: 'fold',
              key: arm.key,
              label: `${blockLabel(el)} \u2014 ${arm.head}`,
              ...(section !== undefined && { section }),
            });
          }
          walk(arm.children, false);
        }
      } else if (el.kind === 'message') {
        if (folds.hiddenLines.has(el.lineNumber)) continue;
        steps.push({
          line: el.lineNumber,
          kind: 'message',
          label: el.label,
          from: labelOf.get(el.from) ?? el.from,
          to: labelOf.get(el.to) ?? el.to,
          ...(section !== undefined && { section }),
        });
      }
    }
  };
  walk(parsed.elements, true);
  return steps;
}

/**
 * The step a source line stands for: 0 is step 0 (nothing revealed), `k` shows
 * `steps[0..k-1]`. A line that is no step's — the message was edited away,
 * or a hidden tag took it — falls back to the nearest step above it.
 */
export function stepIndexAtLine(
  steps: readonly SequenceStep[],
  line: number
): number {
  let k = 0;
  for (let i = 0; i < steps.length; i++) {
    // In-bounds by loop guard.
    if (steps[i]!.line <= line) k = i + 1;
    else break;
  }
  return k;
}

/**
 * The folds drawn at step `k` (#2970, open on arrival, fold on the way back):
 * a folded section or block shows folded at its own step and opens on the
 * next, so every fold step before step `k` is open. The picture depends only
 * on `k` and the author's folds.
 */
export function foldsAtStep(
  steps: readonly SequenceStep[],
  k: number,
  collapsedSections: ReadonlySet<number> | undefined,
  collapsedBlocks: ReadonlySet<number>
): { collapsedSections: Set<number>; collapsedBlocks: Set<number> } {
  const opened = new Set<number>();
  for (let i = 0; i < k - 1 && i < steps.length; i++) {
    // In-bounds by loop guard.
    const step = steps[i]!;
    if (step.kind === 'fold') opened.add(step.key ?? step.line);
  }
  return {
    collapsedSections: new Set(
      [...(collapsedSections ?? [])].filter((l) => !opened.has(l))
    ),
    collapsedBlocks: new Set(
      [...collapsedBlocks].filter((l) => !opened.has(l))
    ),
  };
}
