// ============================================================
// Trailing `//` notes (diagrammo/diagrammo#3503, decision #128)
// ============================================================
//
// DGMO comments are `//` full-line only (§1.2). A ` // note` after content is
// part of the line: it lands in a label, a value or a name. Swimlane, family,
// clock, map and the header-option scan used to cut it off; they no longer do,
// so this names the line once at the router instead of each parser staying
// silent. PERT is the one chart type that reads trailing comments (§13A).
//
// `//` with no space before it is never flagged, so a URL (`http://…`) is text.

import type { DgmoError, DiagnosticSpec } from '../diagnostics';
import { emit } from '../diagnostics';

export const INLINE_COMMENT_DX: DiagnosticSpec = {
  code: 'W_INLINE_COMMENT',
  severity: 'warning',
  chartType: null,
  title: 'Comment after content',
  message:
    '`//` starts a comment only at the start of a line, so the `//` text here is part of the line. Put the note on its own `//` line above.',
  hint: 'Move the note to a line of its own that starts with `//`. A URL such as `https://example.com` is not affected.',
  example: 'family Crew\nAnne b: 1662 // the captain',
};

/** A space, then `//`, after some content. */
const TRAILING = /\S\s+\/\//;

function stripQuoted(line: string): string {
  return line.replace(/"[^"]*"/g, (m) => ' '.repeat(m.length));
}

/** One warning per line that carries a ` // note` after content. */
export function detectInlineComments(
  content: string,
  chartType: string
): DgmoError[] {
  if (chartType === 'pert') return [];
  const out: DgmoError[] = [];
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    if (TRAILING.test(stripQuoted(trimmed)))
      out.push(emit(INLINE_COMMENT_DX, i + 1));
  }
  return out;
}
