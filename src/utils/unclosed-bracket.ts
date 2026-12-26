// ============================================================
// Unclosed brackets (diagrammo/diagrammo#3424, spec §26.9)
// ============================================================
//
// `[Outer` with no `]` read differently on every chart type: silence on
// boxes-and-lines, pert and sitemap, a node named "[Outer" on state and
// sequence, a column-less board on kanban, and W_UNCLOSED_BRACKET on org
// only. No DGMO line opens with a `[` it does not close, so this lifts it at
// the router, on every chart type: one error, E_UNCLOSED_BRACKET. The parser
// is handed the line closed (`[Outer]`), so what it reads after it is what
// the author meant, and its own diagnostics on the line are dropped.

import type { DgmoError } from '../diagnostics';
import { unclosedBracket } from '../language-rule-diagnostics';

/** A line that opens with `[` and holds no `]` (`[*` included). */
const UNCLOSED = /^\[[^\]]*$/;

export function liftUnclosedBrackets(content: string): {
  content: string;
  diagnostics: DgmoError[];
  lines: ReadonlySet<number>;
} {
  const diagnostics: DgmoError[] = [];
  const lines = content.split('\n');
  let sawDeclaration = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#'))
      continue;
    // The declaration line is a title, which may say anything.
    if (!sawDeclaration) {
      sawDeclaration = true;
      continue;
    }
    if (!UNCLOSED.test(trimmed)) continue;
    diagnostics.push(unclosedBracket(i + 1, trimmed));
    lines[i] = `${line.trimEnd()}]`;
  }
  return {
    content: diagnostics.length ? lines.join('\n') : content,
    diagnostics,
    lines: new Set(diagnostics.map((d) => d.line)),
  };
}
