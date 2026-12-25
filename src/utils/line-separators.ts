/**
 * Normalize the line terminators a regex `.` refuses but `split('\n')` keeps.
 *
 * Every parser splits on `\n` and matches lines with `^…(.+)$` patterns. A line
 * holding U+2028, U+2029 or a lone CR leaves `$` unreachable for `.`, so those
 * patterns try every split of the line before failing: cubic in the sequence
 * arrow parser (diagrammo/diagrammo#3415, a private security report).
 *
 * - CRLF and lone CR become `\n`: editors break the line there too.
 * - U+2028 / U+2029 become a space: editors do not break the line, so
 *   diagnostics keep their line numbers.
 */
const TERMINATORS = /\r\n?|[\u2028\u2029]/g;

export function normalizeLineSeparators(text: string): string {
  if (!/[\r\u2028\u2029]/.test(text)) return text;
  return text.replace(TERMINATORS, (m) => (m.startsWith('\r') ? '\n' : ' '));
}
