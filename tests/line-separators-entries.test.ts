import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDataRowValues } from '../src/chart';
import { CHART_TYPE_REGISTRY } from '../src/chart-type-registry';
import { normalizeLineSeparators } from '../src/utils/line-separators';

// Every chart type's parser is public (`/advanced`), so each one normalizes
// U+2028 / U+2029 / lone CR itself rather than trusting parseDgmo() to have
// done it: with one of them in a line, `$` is out of reach for `.` and the
// line regexes backtrack (diagrammo/diagrammo#3415, #3514). Driven by the
// registry, so a new chart type is checked without being listed here.
//
// The check: a parser handed raw text reads it exactly as it reads the
// normalized text. The growth gauntlet (tests/growth/line-separators.growth.ts,
// nightly) measures the cost side.
const raw = (id: string) =>
  [
    `${id} Title\u2028here`,
    'A -> B: one\u2028two',
    '[a]\u2029(b) -> c',
    'x\ry\r\nz',
    '  - item #tag\u2028more',
    '"a" 1\u20292',
  ].join('\n') + '\n';

describe('every registry parser normalizes line separators (#3514)', () => {
  // Two parses must agree, so neither may read a different clock (gantt's
  // calculator reads `new Date()` directly, not `now()`).
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const d of CHART_TYPE_REGISTRY) {
    it(`${d.id}: raw input parses as its normalized form`, () => {
      const text = raw(d.id);
      const normalized = normalizeLineSeparators(text);
      expect(normalized).not.toMatch(/[\r\u2028\u2029]/);
      const fromRaw = d.parse(text);
      const fromNormalized = d.parse(normalized);
      expect(JSON.stringify(fromRaw)).toBe(JSON.stringify(fromNormalized));
    });
  }
});

// parseDataRowValues is public (`/advanced`) and takes one line, which may end
// in a terminator the line splitter kept. Its quoted-label regex once refused
// it with `.`, fell back to the unquoted reading, and on a run of `"a" ` grew
// quadratically (the growth gauntlet's parseDataRowValues case).
describe('parseDataRowValues reads a quoted label past a line terminator (#3514)', () => {
  for (const [name, sep] of [
    ['U+2028', '\u2028'],
    ['U+2029', '\u2029'],
    ['CR', '\r'],
  ] as const) {
    it(`a quoted label followed by values and ${name}`, () => {
      const row = parseDataRowValues(`"Wi-Fi 6" 70 80${sep}`, {
        multiValue: true,
      });
      expect(row).toEqual(
        parseDataRowValues('"Wi-Fi 6" 70 80', { multiValue: true })
      );
      expect(row?.label).toBe('Wi-Fi 6');
      expect(row?.quotedLabel).toBe(true);
    });
  }
});
