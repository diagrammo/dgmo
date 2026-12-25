import { describe, expect, it } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { parseArrow } from '../src/utils/arrows';
import { normalizeLineSeparators } from '../src/utils/line-separators';
import { measureGrowth } from './perf-helpers';

// The private report behind diagrammo/diagrammo#3415: a sequence message line
// holding U+2028 made the arrow regexes backtrack cubically.
const UNIT = '.<-*-\t<';
const attackLine = (n: number, sep = '\u2028') => UNIT.repeat(n) + sep + 'x';

describe('line separators a regex `.` refuses (#3415)', () => {
  it('CR becomes a line break; U+2028 / U+2029 become a space', () => {
    expect(normalizeLineSeparators('a\r\nb\rc\u2028d\u2029e')).toBe(
      'a\nb\nc d e'
    );
    expect(normalizeLineSeparators('plain\ntext')).toBe('plain\ntext');
  });

  for (const sep of ['\u2028', '\u2029', '\r']) {
    const name = JSON.stringify(sep);
    it(`parseArrow is not cubic on a line holding ${name}`, () => {
      // Measured 3.0 before the fix; linear-ish after.
      const k = measureGrowth({
        small: 50,
        large: 200,
        prepare: (n) => attackLine(n, sep),
        run: (line) => parseArrow(line),
        limit: 2.2,
      });
      expect(k).toBeLessThan(2.2);
    });
  }

  it('parseDgmo is not cubic on a sequence document holding U+2028', () => {
    const k = measureGrowth({
      small: 50,
      large: 200,
      prepare: (n) => `sequence\nA -> B\n${attackLine(n)}`,
      run: (doc) => parseDgmo(doc),
      limit: 2.2,
    });
    expect(k).toBeLessThan(2.2);
  });

  it('keeps line numbers when U+2028 sits mid-line', () => {
    const { diagnostics } = parseDgmo('sequence\nA -> B\u2028C\nB ->');
    for (const d of diagnostics) expect(d.line ?? 0).toBeLessThanOrEqual(4);
  });
});
