// #3013 — the editor re-analyses a PERT diagram on every keystroke, and
// the analysis ran the 10,000-trial Monte Carlo simulation every time.
// A keystroke that leaves the schedule alone must reuse the last result;
// one that changes what the simulation reads must re-run it.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parsePert } from '../src/pert/parser';
import { analyzePert } from '../src/pert/analyzer';
import * as monteCarlo from '../src/pert/monte-carlo';

vi.mock('../src/pert/monte-carlo', async (importOriginal) => {
  const actual = await importOriginal<typeof monteCarlo>();
  return { ...actual, simulateCanonical: vi.fn(actual.simulateCanonical) };
});

const simulateCanonical = vi.mocked(monteCarlo.simulateCanonical);

// Each test uses its own seed so the module-level memo never carries a
// result from one test into another.
const schedule = (seed: number, extra = '') => `pert Foundation
time-unit d
seed ${seed}
${extra}
dig footings 2 3 5
pour concrete 1 1 2
frame walls 4 6 8
roof 3 4 5
inspect 1 1 1

dig footings
  -> pour concrete
pour concrete
  -3d-> frame walls
frame walls
  -SS+2d-> roof
frame walls
  -> inspect
roof
  -> inspect
`;

const analyze = (src: string) => analyzePert(parsePert(src));

describe('pert — simulation is not re-run for an unchanged schedule (#3013)', () => {
  // A braced body: a function returned from beforeEach is run as a cleanup
  // hook, and mockClear() returns the mock.
  beforeEach(() => {
    simulateCanonical.mockClear();
  });

  it('typing a comment, one key at a time, simulates once', () => {
    // As the issue's probe does: the `// ` is already there, then keys.
    const first = analyze(schedule(101, '// '));
    expect(first.mode).toBe('monte-carlo');
    const text = 'typing probe burst text abcdef';
    let last = first;
    for (let i = 1; i <= text.length; i++) {
      last = analyze(schedule(101, '// ' + text.slice(0, i)));
    }
    expect(simulateCanonical).toHaveBeenCalledTimes(1);
    expect(last.monteCarloResult).toEqual(first.monteCarloResult);
    expect(last.activities.map((a) => a.criticality)).toEqual(
      first.activities.map((a) => a.criticality)
    );
  });

  it('a memo hit returns what an uncached run returns', () => {
    const cold = analyze(schedule(102));
    const warm = analyze(schedule(102, '// a comment'));
    expect(simulateCanonical).toHaveBeenCalledTimes(1);
    const direct = monteCarlo.simulateCanonical(warm, warm.expandedActivities, {
      trials: warm.options.trials,
      seed: 102,
    });
    expect(warm.monteCarloResult?.p50).toBe(direct.p50);
    expect(warm.monteCarloResult?.p95).toBe(direct.p95);
    expect(warm.monteCarloResult?.criticalityByActivity).toEqual(
      direct.criticalityByActivity
    );
    expect(warm.monteCarloResult).toEqual(cold.monteCarloResult);
  });

  it('changing an estimate re-runs the simulation', () => {
    analyze(schedule(103));
    analyze(schedule(103).replace('roof 3 4 5', 'roof 3 4 6'));
    expect(simulateCanonical).toHaveBeenCalledTimes(2);
  });

  it('changing an edge lag or type re-runs the simulation', () => {
    analyze(schedule(104));
    analyze(schedule(104).replace('-3d->', '-4d->'));
    analyze(schedule(104).replace('-SS+2d->', '-FF+2d->'));
    expect(simulateCanonical).toHaveBeenCalledTimes(3);
  });

  it('changing trials or seed re-runs the simulation', () => {
    analyze(schedule(105));
    analyze(schedule(106));
    analyze(schedule(105).replace('seed 105', 'seed 105\ntrials 500'));
    expect(simulateCanonical).toHaveBeenCalledTimes(3);
  });

  it("a caller's edit to one result never reaches the next", () => {
    const a = analyze(schedule(107));
    const before = structuredClone(a.monteCarloResult);
    a.monteCarloResult!.criticalityByActivity['inspect'] = -1;
    a.monteCarloResult!.modalCriticalPath.push('nope');
    a.monteCarloResult!.tornadoSwings.length = 0;
    const b = analyze(schedule(107, '// again'));
    expect(simulateCanonical).toHaveBeenCalledTimes(1);
    expect(b.monteCarloResult).toEqual(before);
  });
});
