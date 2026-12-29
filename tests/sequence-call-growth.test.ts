// How a sequence diagram's parse and layout grow, counted, never timed
// (diagrammo/diagrammo#3527).
//
// V8's block coverage counts how many times every block of code ran. The
// hottest block of a file that is linear in the diagram runs about twice as
// often when the diagram doubles; one that scans a list per item runs four
// times as often. Counts do not move with load, so this holds on a shared
// machine. Before #3527, at 80 → 160 messages (20 → 40 participants), the
// hottest blocks were scans of a whole list per item, 4× per doubling
// (parser.ts 14,712 → 58,872 runs, renderer.ts 12,800 → 51,200):
//   parser.ts   `namesUse`'s walk of every use per name, and
//               `participants.find(normalizeName…)` per message and note
//   renderer.ts the activations × activations busy-bar pass (6,400 → 25,600),
//               every message per note (`closestPrecedingMsgIndex`,
//               `isNoteAfterSelfCall`: 12,800 → 51,200), every bar per
//               arrow end (`activeDepthAt`) and per note leader
//
// Not covered: a note whose target is not quoted is still matched against
// every participant in turn (`resolveParticipantAndText`), so these notes
// quote theirs.
//
// It imports `./perf-helpers`, which puts it in the `growth` project: run on
// its own and without the suite's coverage, which would share these counters.
import { describe, expect, it, vi } from 'vitest';
import { Session } from 'node:inspector/promises';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { growthExponent } from './perf-helpers';

/**
 * `n` messages among `n / 4` participants with multi-word names, declared on
 * lines of their own (a bare multi-word line is a participant only when a
 * message names it — `namesUse`). No call returns, so every bar ends where
 * the next step is (the busy-bar pass), and every fourth message carries a
 * note that names its sender, quoted.
 */
function diagram(n: number): string {
  const p = n / 4;
  const name = (i: number) => `Service Number ${i}`;
  const lines = ['sequence Growth'];
  for (let i = 0; i < p; i++) lines.push(name(i));
  for (let i = 0; i < n; i++) {
    const from = i % p;
    let to = (i * 7 + 3) % p;
    if (to === from) to = (to + 1) % p;
    lines.push(`${name(from)} -call ${i}-> ${name(to)}`);
    if (i % 4 === 0) lines.push(`note right of "${name(from)}" step ${i}`);
  }
  return lines.join('\n');
}

/**
 * The run count of the hottest block of `file` during each of `runs`, in
 * order. Code that ran before counting began, or that V8 optimised with the
 * debugger off, drops counts: a warm-up parse first read 14,712 at 80
 * messages and 5,104 at 160 on the unfixed parser, and the same parse read
 * 360 and then 200 at one size. So the debugger is on, counting starts before
 * the code under test is loaded, and is never paused; `runs` import what they
 * call. A second reading of a size then equals the first. Taking the counts
 * resets them.
 */
async function hottestBlock(
  file: string,
  runs: readonly (() => unknown)[]
): Promise<number[]> {
  const session = new Session();
  session.connect();
  try {
    await session.post('Debugger.enable');
    await session.post('Profiler.enable');
    await session.post('Profiler.startPreciseCoverage', {
      callCount: true,
      detailed: true,
    });
    await session.post('Profiler.takePreciseCoverage');
    // Code compiled before counting began does not count: load it afresh.
    vi.resetModules();
    const counts: number[] = [];
    for (const run of runs) {
      await run();
      const { result } = await session.post('Profiler.takePreciseCoverage');
      let max = 0;
      for (const script of result) {
        if (!script.url.includes(`/src/${file}`)) continue;
        for (const f of script.functions) {
          for (const r of f.ranges) max = Math.max(max, r.count);
        }
      }
      counts.push(max);
    }
    await session.post('Profiler.stopPreciseCoverage');
    await session.post('Debugger.disable');
    return counts;
  } finally {
    session.disconnect();
  }
}

const PARSER = 'sequence/parser.ts';
const RENDERER = 'sequence/renderer.ts';
const SMALL = 80;
const LARGE = 160;

describe('sequence parse and layout grow linearly, by count (#3527)', () => {
  it('the generated diagram parses clean, with every participant', () => {
    const parsed = parseSequenceDgmo(diagram(SMALL));
    expect(parsed.error).toBeNull();
    expect(parsed.participants).toHaveLength(SMALL / 4);
    expect(parsed.messages).toHaveLength(SMALL);
  });

  for (const [what, file, run] of [
    [
      'the parse',
      PARSER,
      async (src: string) =>
        (await import('../src/sequence/parser')).parseSequenceDgmo(src),
    ],
    [
      'the render',
      RENDERER,
      async (src: string) =>
        (await import('../src/render')).render(src, {
          theme: 'light',
          palette: 'nord',
        }),
    ],
  ] as const) {
    it(`${what}: the hottest block of ${file} runs under 3× as often at ${String(LARGE)} messages as at ${String(SMALL)}`, async () => {
      const smallSrc = diagram(SMALL);
      const largeSrc = diagram(LARGE);
      // Each size twice: the second reading of a size must equal the first,
      // or the counts are not counting the work.
      const [s1, l1, s2, l2] = await hottestBlock(file, [
        () => run(smallSrc),
        () => run(largeSrc),
        () => run(smallSrc),
        () => run(largeSrc),
      ]);
      expect(s1, `${file} ran no counted block`).toBeGreaterThan(0);
      expect([s2, l2], 'a second reading of each size').toEqual([s1, l1]);
      const [small, large] = [s1!, l1!];
      const exponent = growthExponent(
        { n: SMALL, ms: small },
        { n: LARGE, ms: large }
      );
      expect(
        large / small,
        `${file}: ${String(small)} → ${String(large)} runs of its hottest block (exponent ${exponent.toFixed(2)})`
      ).toBeLessThan(3);
    });
  }
});
