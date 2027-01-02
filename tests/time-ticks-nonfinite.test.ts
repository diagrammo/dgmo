// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bundleBoundedRunner,
  removeBoundedRunner,
  runBounded,
} from './helpers/bounded-run';

// diagrammo/diagrammo#3667 — a NaN, infinite or reversed domain has a span
// that is NaN or negative, which picked the seconds branch, whose
// `while (true)` compared NaN and never broke. Every case runs in a child
// node with a wall limit, so the old hang fails here instead of stalling.

beforeAll(bundleBoundedRunner, 120_000);
afterAll(removeBoundedRunner);

// One reversed domain per scale branch, sized by its span: years, months,
// days, hours, minutes, seconds.
const SECOND = 1 / 31536000;
const REVERSED: [string, number, number][] = [
  ['years', 2030, 2020],
  ['months', 2020.6, 2020],
  ['days', 2020.1, 2020],
  ['hours', 2020 + 48 * 3600 * SECOND, 2020],
  ['minutes', 2020 + 3 * 3600 * SECOND, 2020],
  ['seconds', 2020 + 120 * SECOND, 2020],
];

const CASES: [string, number, number][] = [
  ['(NaN, NaN)', NaN, NaN],
  ['(Infinity, -Infinity)', Infinity, -Infinity],
  ['(2020, -Infinity)', 2020, -Infinity],
  ['(2020, NaN)', 2020, NaN],
  ...REVERSED.map(
    ([branch, min, max]) =>
      [`reversed, ${branch} span`, min, max] as [string, number, number]
  ),
];

describe.each(['time', 'clock'] as const)('%s ticks', (fn) => {
  it.each(CASES)('%s returns [] and returns at all', (_name, min, max) => {
    const r = runBounded({ kind: 'ticks', fn, min, max });
    expect(r).toEqual({ done: true, value: [] });
  });

  it.each(REVERSED)(
    'the same %s domain the right way round still has ticks',
    (_branch, min, max) => {
      const r = runBounded({ kind: 'ticks', fn, min: max, max: min });
      expect(r).toMatchObject({ done: true });
      expect((r as { value: unknown[] }).value.length).toBeGreaterThan(0);
    }
  );
});
