// @vitest-environment node
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';

// diagrammo/diagrammo#2506 — the CLI wrote an error card and exited 0 for a
// cycle with no nodes and a `bar` + `mirror` with no series. An error card is
// a failure a script must see.

const REPO = resolve(__dirname, '..');
let dir: string;
let cli: string;

beforeAll(async () => {
  dir = mkdtempSync(join(REPO, 'node_modules', '.cli-error-exit-test-'));
  cli = join(dir, 'cli.cjs');
  await build({
    entryPoints: [join(REPO, 'src', 'cli.ts')],
    outfile: cli,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['@resvg/resvg-js', 'jsdom'],
    logLevel: 'silent',
  });
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (name: string, source: string) => {
  const input = join(dir, `${name}.dgmo`);
  const output = join(dir, `${name}.svg`);
  writeFileSync(input, source);
  const r = spawnSync(process.execPath, [cli, input, '-o', output], {
    cwd: dir,
    encoding: 'utf-8',
  });
  return { ...r, output };
};

describe('CLI exit code on an error card', () => {
  it.each([
    ['cycle', 'cycle\n'],
    ['bar-mirror', 'bar\nmirror\n'],
  ])('%s: writes the card and exits 1', (name, source) => {
    const r = run(name, source);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/✖ /);
    expect(r.stderr).not.toMatch(/nothing reported why/);
    expect(existsSync(r.output)).toBe(true);
  });

  it('a valid bar exits 0', () => {
    const r = run('valid-bar', 'bar\nA 1\nB 2\n');
    expect(r.status).toBe(0);
  });

  it.each(['bar', 'histogram', 'scatter', 'heatmap'])(
    'empty %s: one empty-body message, no fallback line',
    (type) => {
      const r = run(`empty-${type}`, `${type}\n`);
      expect(r.status).toBe(1);
      expect(r.stderr).not.toMatch(/nothing reported why/);
      expect(r.stderr).not.toMatch(/No content after chart type/);
      expect(r.stderr.match(/Line 1: No /g)).toHaveLength(1);
    }
  );
});
