// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseVisualization } from '../src/d3';
import {
  bundleBoundedRunner,
  removeBoundedRunner,
  runBounded,
} from './helpers/bounded-run';

// diagrammo/diagrammo#3667 — `duration: 99999999999y` gave the event the end
// date `NaN-NaN-NaN`, the axis domain came out non-finite, and the seconds
// branch of the tick loop never ended: render() did not return. The duration
// is now dropped with a warning and the event keeps its start date.

type Diag = { severity: string; message: string; line: number };
type Rendered = { svg: string | null; diagnostics: Diag[] };

beforeAll(bundleBoundedRunner, 120_000);
afterAll(removeBoundedRunner);

const TOO_LARGE = /Duration '([^']+)' is too large/;

describe('timeline: a duration that ends past the calendar', () => {
  it.each(['99999999999y', '99999999999bd', '99999999999d', '99999999999999s'])(
    '`duration: %s` — render() returns, and a warning names the duration',
    (dur) => {
      const r = runBounded({
        kind: 'render',
        text: `timeline T\n2020-01-01 Event duration: ${dur}\n`,
      });
      expect(r).toMatchObject({ done: true });
      const value = (r as { value: Rendered }).value;
      expect(value.svg).toContain('<svg');
      const warning = value.diagnostics.find((d) => TOO_LARGE.test(d.message));
      expect(warning).toMatchObject({ severity: 'warning', line: 2 });
      expect(warning!.message.match(TOO_LARGE)![1]).toBe(dur);
    }
  );

  it('drops the duration and keeps the start date', () => {
    const r = parseVisualization(
      'timeline T\n2020-01-01 Event duration: 99999999999y\n'
    );
    expect(r.timelineEvents).toHaveLength(1);
    expect(r.timelineEvents[0]!.date).toBe('2020-01-01');
    expect(r.timelineEvents[0]!.endDate).toBeNull();
  });

  it('`duration: 5y` still ends five years on, with no warning', () => {
    const src = 'timeline T\n2020-01-01 Event duration: 5y\n';
    const r = parseVisualization(src);
    expect(r.timelineEvents[0]!.endDate).toBe('2025-01-01');
    expect(r.diagnostics).toEqual([]);

    const drawn = runBounded({ kind: 'render', text: src });
    expect(drawn).toMatchObject({ done: true });
    const value = (drawn as { value: Rendered }).value;
    expect(value.svg).toContain('<svg');
    expect(value.diagnostics).toEqual([]);
  });

  it('a long duration the calendar can hold is kept', () => {
    const r = parseVisualization(
      'timeline T\n2020-01-01 Event duration: 200000y\n'
    );
    expect(r.timelineEvents[0]!.endDate).toBe('202020-01-01');
    expect(r.diagnostics.filter((d) => TOO_LARGE.test(d.message))).toEqual([]);
  });
});
