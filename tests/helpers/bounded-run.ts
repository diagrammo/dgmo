import { mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

// diagrammo/diagrammo#3667 — a call that never returns cannot be tested in
// the test's own process: a synchronous loop blocks vitest's timeout as well.
// So the call runs in a child node on a bundle of `src/`, killed at a wall
// limit, and a hang comes back as a failed assertion instead of a stuck gate.

const REPO = resolve(__dirname, '..', '..');

/** What the child runs: one `render()` or one tick computation. */
export type BoundedJob =
  | { kind: 'render'; text: string }
  | { kind: 'ticks'; fn: 'time' | 'clock'; min: number; max: number };

export type BoundedResult =
  { done: true; value: unknown } | { done: false; reason: string };

const ENTRY = `
import { render } from ${JSON.stringify(join(REPO, 'src', 'index.ts'))};
import { computeTimeTicks, computeClockTicks } from ${JSON.stringify(
  join(REPO, 'src', 'utils', 'time-ticks.ts')
)};
import { scaleLinear } from 'd3-scale';

// JSON has no NaN or Infinity: they travel as strings.
const num = (v) => (typeof v === 'string' ? Number(v) : v);

const job = JSON.parse(process.argv[2]);
const out = async () => {
  if (job.kind === 'render') {
    const r = await render(job.text);
    return { svg: typeof r.svg === 'string' ? r.svg : null, diagnostics: r.diagnostics };
  }
  const min = num(job.min);
  const max = num(job.max);
  const scale = scaleLinear().domain([min, max]).range([0, 800]);
  return job.fn === 'clock'
    ? computeClockTicks(min, max, scale, { fontSize: 10 })
    : computeTimeTicks(min, max, scale);
};
out().then((v) => process.stdout.write(JSON.stringify(v)));
`;

let dir: string | null = null;
let bundle: string | null = null;

/** Bundle `src/` once for the calling file. Call from `beforeAll`. */
export async function bundleBoundedRunner(): Promise<void> {
  dir = mkdtempSync(join(REPO, 'node_modules', '.bounded-run-'));
  bundle = join(dir, 'runner.cjs');
  await build({
    stdin: { contents: ENTRY, resolveDir: REPO, loader: 'ts' },
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['@resvg/resvg-js', 'jsdom'],
    logLevel: 'silent',
  });
}

/** Remove the bundle. Call from `afterAll`. */
export function removeBoundedRunner(): void {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
  bundle = null;
}

const encode = (job: BoundedJob): string =>
  JSON.stringify(job, (_k, v) =>
    typeof v === 'number' && !Number.isFinite(v) ? String(v) : v
  );

/** Run one job in a child node, killed after `wallMs`. */
export function runBounded(job: BoundedJob, wallMs = 15_000): BoundedResult {
  if (!bundle) throw new Error('bundleBoundedRunner() was not called');
  const r = spawnSync(process.execPath, [bundle, encode(job)], {
    cwd: REPO,
    encoding: 'utf-8',
    timeout: wallMs,
    killSignal: 'SIGKILL',
  });
  if (r.error || r.signal || r.status !== 0) {
    return {
      done: false,
      reason: r.signal
        ? `killed (${r.signal}) at the ${wallMs} ms wall limit`
        : `exit ${r.status}: ${r.stderr.slice(0, 500)}`,
    };
  }
  return { done: true, value: JSON.parse(r.stdout) };
}
