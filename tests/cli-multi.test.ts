// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';

// diagrammo/diagrammo#3273 — `dgmo a.dgmo b.dgmo`, `dgmo 'docs/*.dgmo'`: several
// files in one run. Each writes beside itself (or under `-o <dir>`), a clash
// is refused before anything renders, `--json` is an array, and the exit code
// is the worst of the run. One file keeps today's behaviour and JSON shape.
//
// CI runs `pnpm test` before `pnpm build`, so this bundles `src/cli.ts` itself.

const REPO = resolve(__dirname, '..');
const CLEAN = 'bar Hauls\n\nTortuga 40\nNassau 31\n';
const WARNS = 'bar Two\n\nX 1\nstray line here\n';
const ERRORS = 'cycle\n';

let root: string;
let cli: string;
let n = 0;

beforeAll(async () => {
  root = mkdtempSync(join(REPO, 'node_modules', '.cli-multi-test-'));
  cli = join(root, 'cli.cjs');
  await build({
    entryPoints: [join(REPO, 'src', 'cli.ts')],
    outfile: cli,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['@resvg/resvg-js', 'jsdom'],
    logLevel: 'silent',
  });
}, 60_000);

afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A fresh working directory holding `files` (relative path → source). */
function workdir(files: Record<string, string>): string {
  const dir = join(root, `case-${n++}`);
  for (const [rel, src] of Object.entries(files)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), src);
  }
  return dir;
}

function run(cwd: string, argv: string[]) {
  return spawnSync(process.execPath, [cli, ...argv], {
    cwd,
    encoding: 'utf-8',
  });
}

describe('dgmo with several inputs', () => {
  it('writes each output beside its input, exit is the worst (warnings → 2)', () => {
    const dir = workdir({ 'a/one.dgmo': CLEAN, 'b/two.dgmo': WARNS });
    const r = run(dir, ['a/one.dgmo', 'b/two.dgmo', '--format', 'svg']);
    expect(r.status).toBe(2);
    expect(existsSync(join(dir, 'a', 'one.svg'))).toBe(true);
    expect(existsSync(join(dir, 'b', 'two.svg'))).toBe(true);
    expect(r.stderr).toMatch(/^b\/two\.dgmo: ⚠ /m);
    expect(r.stderr).toMatch(/Rendered 2 files: 0 failed, 1 with warnings\./);
  });

  it('expands a quoted glob itself, attempts every file, and an error wins (→ 1)', () => {
    const dir = workdir({
      'd/bad.dgmo': ERRORS,
      'd/ok.dgmo': CLEAN,
      'd/warn.dgmo': WARNS,
    });
    const r = run(dir, ['d/*.dgmo', '--format', 'svg', '--json']);
    expect(r.status).toBe(1);
    const out = JSON.parse(r.stdout) as {
      input: string;
      output: string | null;
      exit: number;
      diagnostics: { severity: string; message: string }[];
    }[];
    expect(Array.isArray(out)).toBe(true);
    expect(out.map((x) => [x.input, x.exit])).toEqual([
      ['d/bad.dgmo', 1],
      ['d/ok.dgmo', 0],
      ['d/warn.dgmo', 2],
    ]);
    for (const x of out) {
      expect(Object.keys(x).sort()).toEqual([
        'diagnostics',
        'exit',
        'input',
        'output',
      ]);
    }
    expect(out[0]!.diagnostics[0]!.severity).toBe('error');
    expect(out[1]!.diagnostics).toEqual([]);
    expect(out[2]!.diagnostics[0]!.severity).toBe('warning');
    // The error card is still written, as a lone render writes it.
    expect(out[0]!.output).toBe(join(dir, 'd', 'bad.svg'));
    expect(existsSync(join(dir, 'd', 'bad.svg'))).toBe(true);
    expect(existsSync(join(dir, 'd', 'warn.svg'))).toBe(true);
  });

  it('all clean exits 0, and a glob given twice renders each file once', () => {
    const dir = workdir({ 'e/x.dgmo': CLEAN, 'e/y.dgmo': CLEAN });
    const r = run(dir, ['e/*.dgmo', 'e/x.dgmo', '--format', 'svg', '--json']);
    expect(r.status).toBe(0);
    expect((JSON.parse(r.stdout) as unknown[]).length).toBe(2);
  });

  it('** reaches nested folders but not node_modules or .git', () => {
    const dir = workdir({
      'p/a.dgmo': CLEAN,
      'p/deep/er/b.dgmo': CLEAN,
      'p/node_modules/pkg/c.dgmo': CLEAN,
      'p/.git/d.dgmo': CLEAN,
    });
    const r = run(dir, ['p/**/*.dgmo', '--format', 'svg', '--json']);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout) as { input: string }[];
    expect(out.map((x) => x.input)).toEqual(['p/a.dgmo', 'p/deep/er/b.dgmo']);
  });

  it('a glob that matches nothing is an error naming the pattern', () => {
    const dir = workdir({ 'f/x.dgmo': CLEAN });
    const r = run(dir, ['nope/*.dgmo', 'f/x.dgmo']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('No files match "nope/*.dgmo"');
    expect(existsSync(join(dir, 'f', 'x.png'))).toBe(false);
  });

  it('-o names a directory, created if missing; outputs are <dir>/<basename>.<ext>', () => {
    const dir = workdir({ 'g/a.dgmo': CLEAN, 'h/b.dgmo': CLEAN });
    const r = run(dir, [
      'g/a.dgmo',
      'h/b.dgmo',
      '-o',
      'out/svgs',
      '--format',
      'svg',
    ]);
    expect(r.status).toBe(0);
    expect(readdirSync(join(dir, 'out', 'svgs')).sort()).toEqual([
      'a.svg',
      'b.svg',
    ]);
  });

  it('a basename clash under -o is refused before anything renders', () => {
    const dir = workdir({ 'i/same.dgmo': CLEAN, 'j/same.dgmo': CLEAN });
    const r = run(dir, ['i/same.dgmo', 'j/same.dgmo', '-o', 'out']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(
      /i\/same\.dgmo and j\/same\.dgmo would both write/
    );
    expect(r.stderr).toContain('Nothing was rendered.');
    expect(existsSync(join(dir, 'out'))).toBe(false);
  });

  it('-o that is an existing file is refused with several inputs', () => {
    const dir = workdir({
      'k/a.dgmo': CLEAN,
      'k/b.dgmo': CLEAN,
      'k/f.svg': '',
    });
    const r = run(dir, ['k/a.dgmo', 'k/b.dgmo', '-o', 'k/f.svg']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/-o must be a directory/);
  });

  it('an unreadable input fails that file only', () => {
    const dir = workdir({ 'l/a.dgmo': CLEAN });
    const r = run(dir, [
      'l/a.dgmo',
      'l/missing.dgmo',
      '--format',
      'svg',
      '--json',
    ]);
    expect(r.status).toBe(1);
    const out = JSON.parse(r.stdout) as {
      exit: number;
      output: string | null;
    }[];
    expect(out.map((x) => x.exit)).toEqual([0, 1]);
    expect(out[1]!.output).toBeNull();
    expect(existsSync(join(dir, 'l', 'a.svg'))).toBe(true);
  });
});

describe('dgmo with one input keeps today’s behaviour', () => {
  it('--json is the single object, and the file goes to the working directory', () => {
    const dir = workdir({ 'm/a.dgmo': CLEAN });
    const r = run(dir, ['m/a.dgmo', '--json', '-o', 'a.svg']);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({
      success: true,
      output: join(dir, 'a.svg'),
      chartType: 'bar',
    });
  });

  it('--format with no -o writes <basename>.<format> in the working directory', () => {
    const dir = workdir({ 'n/a.dgmo': CLEAN });
    const r = run(dir, ['n/a.dgmo', '--format', 'svg']);
    expect(r.status).toBe(0);
    expect(existsSync(join(dir, 'a.svg'))).toBe(true);
  });

  it('--format that contradicts -o, an unknown --format, and an unknown option are errors', () => {
    const dir = workdir({ 'o/a.dgmo': CLEAN });
    expect(
      run(dir, ['o/a.dgmo', '-o', 'a.svg', '--format', 'png']).stderr
    ).toMatch(/names \.svg but --format is png/);
    expect(run(dir, ['o/a.dgmo', '--format', 'gif']).status).toBe(1);
    const r = run(dir, ['o/a.dgmo', '--bogus']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Unknown option "--bogus"');
  });
});
