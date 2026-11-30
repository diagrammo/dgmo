// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';

// diagrammo/diagrammo#2546 — `dgmo __batch <manifest>` runs many invocations in
// one process for scripts/gallery-snapshot.mjs. The gate's snapshot is only as
// good as this: a batched file must be the bytes a lone run writes.
//
// CI runs `pnpm test` before `pnpm build`, so this bundles `src/cli.ts` itself.

const REPO = resolve(__dirname, '..');
const BAR = 'bar Hauls\n\nTortuga 40\nNassau 31\n';
const SEQUENCE = 'sequence Parley\n\nAnne -> Mary: Ahoy\nMary -> Anne: Aye\n';

let dir: string;
let cli: string;

beforeAll(async () => {
  dir = mkdtempSync(join(REPO, 'node_modules', '.cli-batch-test-'));
  cli = join(dir, 'dist', 'cli.cjs');
  await build({
    entryPoints: [join(REPO, 'src', 'cli.ts')],
    outfile: cli,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['@resvg/resvg-js', 'jsdom'],
    logLevel: 'silent',
  });
  mkdirSync(join(dir, 'in'));
  writeFileSync(join(dir, 'in', 'bar.dgmo'), BAR);
  writeFileSync(join(dir, 'in', 'sequence.dgmo'), SEQUENCE);
  writeFileSync(join(dir, 'in', 'empty.dgmo'), 'bar Empty\n');
}, 60_000);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const args = (name: string, out: string) => [
  join(dir, 'in', `${name}.dgmo`),
  '--theme',
  'light',
  '--now',
  '2026-01-15T09:00:00Z',
  '-o',
  join(dir, out),
];

function run(argv: string[]) {
  return spawnSync('node', [cli, ...argv], {
    encoding: 'utf-8',
    env: { ...process.env, TZ: 'UTC' },
  });
}

describe('dgmo __batch', () => {
  it('writes the bytes a lone run writes, and carries on past a failed line', () => {
    expect(run(args('bar', 'lone-bar.svg')).status).toBe(0);
    expect(run(args('sequence', 'lone-sequence.svg')).status).toBe(0);

    const manifest = join(dir, 'manifest.jsonl');
    writeFileSync(
      manifest,
      [
        args('sequence', 'batch-sequence.svg'),
        args('empty', 'batch-empty.svg'),
        args('bar', 'batch-bar.svg'),
        args('bar', 'batch-bar-again.svg'),
      ]
        .map((a) => JSON.stringify(a))
        .join('\n')
    );
    const batch = run(['__batch', manifest]);
    expect(batch.status).toBe(0);
    expect(batch.stdout.trim().split('\n')).toEqual([
      'batch-done 0 0',
      'batch-done 1 1',
      'batch-done 2 0',
      'batch-done 3 0',
    ]);

    const read = (f: string) => readFileSync(join(dir, f), 'utf-8');
    expect(read('batch-bar.svg')).toBe(read('lone-bar.svg'));
    expect(read('batch-bar-again.svg')).toBe(read('lone-bar.svg'));
    expect(read('batch-sequence.svg')).toBe(read('lone-sequence.svg'));
  }, 60_000);
});
