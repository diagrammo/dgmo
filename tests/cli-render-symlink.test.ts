// @vitest-environment node
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';

// diagrammo/diagrammo#3668 — the CLI never writes a render through a symlink.
// (Its own file, not tests/cli-render.test.ts: that file runs in a jsdom, and
// esbuild refuses to load there — "TextEncoder ... instanceof Uint8Array".)
//
// `dgmo d.dgmo` writes ./d.png. In a cloned repo a committed `d.png -> a file
// of the user's` made that write replace the file with PNG bytes. Every render
// write — implicit, `-o`, `--json`, several inputs — now refuses a destination
// that is a symlink; a regular file is overwritten and a missing one created.

describe('CLI render refuses to write through a symlink', () => {
  const REPO = resolve(__dirname, '..');
  const SOURCE = 'sequence\nA -hi-> B\n';
  const ORIGINAL = 'DUMMY-ORIGINAL';
  const REFUSED = /refusing to write through a symlink: .*(link|d)\.png/;
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let root: string;
  let cli: string;
  let n = 0;

  beforeAll(async () => {
    root = mkdtempSync(join(REPO, 'node_modules', '.cli-render-symlink-test-'));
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

  /** A fresh directory with d.dgmo, victim.txt and `link` -> victim.txt. */
  function workdir(link?: string): string {
    const dir = join(root, `case-${n++}`);
    mkdirSync(dir);
    writeFileSync(join(dir, 'd.dgmo'), SOURCE);
    writeFileSync(join(dir, 'victim.txt'), ORIGINAL);
    if (link) symlinkSync('victim.txt', join(dir, link));
    return dir;
  }

  const run = (cwd: string, argv: string[]) =>
    spawnSync(process.execPath, [cli, ...argv], { cwd, encoding: 'utf-8' });

  function expectUntouched(dir: string, link: string) {
    expect(readFileSync(join(dir, 'victim.txt'), 'utf-8')).toBe(ORIGINAL);
    expect(lstatSync(join(dir, link)).isSymbolicLink()).toBe(true);
  }

  it('implicit ./d.png that is a symlink: exits non-zero, victim unchanged', () => {
    const dir = workdir('d.png');
    const r = run(dir, ['d.dgmo']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(REFUSED);
    expect(r.stderr).not.toMatch(/Wrote /);
    expectUntouched(dir, 'd.png');
  });

  it('-o link.png that is a symlink: exits non-zero, victim unchanged', () => {
    const dir = workdir('link.png');
    const r = run(dir, ['d.dgmo', '-o', 'link.png']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(REFUSED);
    expectUntouched(dir, 'link.png');
  });

  it('-o link.svg that is a symlink: exits non-zero, victim unchanged', () => {
    const dir = workdir('link.svg');
    const r = run(dir, ['d.dgmo', '-o', 'link.svg']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(
      /refusing to write through a symlink: .*link\.svg/
    );
    expectUntouched(dir, 'link.svg');
  });

  it.each([
    ['-o link.png', 'link.png', ['d.dgmo', '--json', '-o', 'link.png']],
    ['implicit d.png', 'd.png', ['d.dgmo', '--json']],
  ])(
    '--json with %s a symlink: success false, victim unchanged',
    (_, link, argv) => {
      const dir = workdir(link);
      const r = run(dir, argv);
      expect(r.status).not.toBe(0);
      const out = JSON.parse(r.stdout) as { success: boolean; error: string };
      expect(out.success).toBe(false);
      expect(out.error).toMatch(REFUSED);
      expectUntouched(dir, link);
    }
  );

  it('several inputs: the symlinked output fails, the other is written', () => {
    const dir = workdir('d.png');
    writeFileSync(join(dir, 'e.dgmo'), SOURCE);
    const r = run(dir, ['d.dgmo', 'e.dgmo']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(REFUSED);
    expectUntouched(dir, 'd.png');
    expect(readFileSync(join(dir, 'e.png')).subarray(0, 8)).toEqual(PNG);
  });

  it('a regular d.png is overwritten and a missing one is created', () => {
    const dir = workdir();
    writeFileSync(join(dir, 'd.png'), 'old bytes');
    expect(run(dir, ['d.dgmo']).status).toBe(0);
    expect(readFileSync(join(dir, 'd.png')).subarray(0, 8)).toEqual(PNG);

    const fresh = workdir();
    expect(existsSync(join(fresh, 'd.png'))).toBe(false);
    expect(run(fresh, ['d.dgmo']).status).toBe(0);
    expect(readFileSync(join(fresh, 'd.png')).subarray(0, 8)).toEqual(PNG);
  });
});
