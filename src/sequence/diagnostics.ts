// ============================================================
// Sequence diagram — Diagnostic codes (spec §2.3)
// ============================================================

import type { DiagnosticMessageParams, DiagnosticSpec } from '../diagnostics';

export const SEQUENCE_DIAGNOSTIC_CODES = {
  GROUP_DEPTH: 'E_SEQ_GROUP_DEPTH',
  ELSE_WITHOUT_IF: 'E_SEQ_ELSE_WITHOUT_IF',
  ELSE_IF_AFTER_ELSE: 'E_SEQ_ELSE_IF_AFTER_ELSE',
  PARALLEL_NO_LABEL: 'W_SEQ_PARALLEL_NO_LABEL',
  EMPTY_BLOCK: 'W_SEQ_EMPTY_BLOCK',
  MIXED_INDENT: 'W_SEQ_MIXED_INDENT',
  POSITION_OUT_OF_RANGE: 'W_SEQ_POSITION_OUT_OF_RANGE',
  VIEW_NAME: 'W_SEQ_VIEW_NAME',
} as const;

/**
 * An `else` / `else if` with no `if` to join (#2956). `block` names the
 * loop or parallel block it was aligned with, when there is one; otherwise
 * the line simply has no `if` at its indent.
 */
export function elseWithoutIfMessage(p: DiagnosticMessageParams): string {
  const keyword = String(p.keyword ?? 'else');
  if (p.block === 'parallel')
    return `parallel blocks don't support ${keyword} — list all concurrent messages directly inside the block`;
  if (p.block === 'loop')
    return `loop blocks don't support ${keyword} — put the choice in an 'if' block inside the loop`;
  return `'${String(p.text ?? keyword)}' has no matching 'if' at this indent.`;
}

/** Where an out-of-range `position:` actually puts the participant (#2956). */
export function positionOutOfRangeMessage(p: DiagnosticMessageParams): string {
  return `'${String(p.name ?? '?')}' has position: ${String(p.position ?? '?')}, but there are only ${String(p.count ?? '?')} participants — it is placed ${String(p.placed ?? 'last')}. Positions run 0 to ${String(Number(p.count ?? 1) - 1)}, or -1 for the rightmost.`;
}

export const SEQUENCE_DIAGNOSTICS: DiagnosticSpec[] = [
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.GROUP_DEPTH,
    severity: 'error',
    chartType: 'sequence',
    title: 'Group nested too deep',
    message: (p) =>
      `Group "${String(p.label ?? '?')}" is nested ${String(p.depth ?? '?')} levels deep — participant groups nest to depth ${String(p.max ?? '?')}; its participants join the group above it`,
    hint: 'Move the inner [Group] up a level — two levels of bracket is the bound.',
    example: 'sequence\n[Monolith]\n  [Linux]\n    [Container]\n      App',
  },
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.ELSE_WITHOUT_IF,
    severity: 'error',
    chartType: 'sequence',
    title: "'else' with no 'if'",
    message: elseWithoutIfMessage,
    hint: "Only an 'if' block takes 'else if' and 'else', aligned with the 'if' line.",
    example: 'sequence\nloop retry\n  A -> B\nelse\n  B -> A',
  },
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.ELSE_IF_AFTER_ELSE,
    severity: 'error',
    chartType: 'sequence',
    title: "'else if' after 'else'",
    message: (p) =>
      `'${String(p.text ?? 'else if')}' comes after 'else' — 'else' must be the last branch`,
    hint: "Move the 'else' branch below every 'else if'.",
    example: 'sequence\nif x\n  A -> B\nelse\n  B -> A\nelse if y\n  A -> A',
  },
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.PARALLEL_NO_LABEL,
    severity: 'warning',
    chartType: 'sequence',
    title: 'Parallel block without a label',
    message:
      "'parallel' needs a label, like 'parallel fan-out' — the frame is drawn with none",
    hint: 'Name what runs at the same time.',
    example: 'sequence\nparallel\n  A -> B\n  A -> C',
  },
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.EMPTY_BLOCK,
    severity: 'warning',
    chartType: 'sequence',
    title: 'Empty block',
    message: (p) =>
      `'${String(p.text ?? 'if')}' has nothing inside — indent the messages it holds under it`,
    hint: 'Blocks hold the lines indented below them.',
    example: 'sequence\nA -> B\nif cache hit\nA -> C',
  },
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.MIXED_INDENT,
    severity: 'warning',
    chartType: 'sequence',
    title: 'Tabs and spaces mixed',
    message: (p) =>
      `This line indents with ${String(p.found ?? 'tabs')}, but line ${String(p.first ?? '?')} indents with ${String(p.expected ?? 'spaces')} — a tab counts as 4 spaces, so blocks may nest differently than they look`,
    hint: 'Indent every line with spaces only, or with tabs only.',
    example: 'sequence\nloop l\n  A -> B\n\tB -> A',
  },
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.POSITION_OUT_OF_RANGE,
    severity: 'warning',
    chartType: 'sequence',
    title: 'Position out of range',
    message: positionOutOfRangeMessage,
    hint: 'Use a position inside the participant count, or -1 for the rightmost.',
    example: 'sequence\nA position: 99\nA -> B',
  },
  {
    code: SEQUENCE_DIAGNOSTIC_CODES.VIEW_NAME,
    severity: 'warning',
    chartType: 'sequence',
    title: 'View names something that is not there',
    message: (p) => String(p.text ?? 'view names something that is not there'),
    hint: 'Check the name against the group, section, block or tag value it should match. The rest of the view still applies.',
    example: 'sequence\nA -> B\nview Overview\n  collapse Money',
  },
];
