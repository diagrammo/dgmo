import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error — a plain .mjs script with no declaration file
import { coldTrigger, importers } from '../scripts/gate-cache.mjs';

// The gate's lint, format and spelling steps keep what they learned between gates (#2740). Each
// gate is a fresh worktree at a new path, so the danger is a store that lets a bad file through:
// these build two checkouts at different paths and push a bad file through the second.

const REPO = join(import.meta.dirname, '..');
const SCRIPT = join(REPO, 'scripts/gate-cache.mjs');

describe('importers — what a change re-lints under type-aware rules', () => {
  const sources = new Map([
    ['src/a.ts', 'export const a = 1;\n'],
    ['src/b.ts', "import { a } from './a';\nexport const b = a;\n"],
    ['src/c.ts', "import { b } from './b';\nexport const c = b;\n"],
    ['src/index.ts', "export * from './a';\nexport { b } from './b.js';\n"],
    ['tests/t.test.ts', "import { a } from '../src/index';\n"],
    ['src/far.ts', "import { c } from './c';\n"],
  ]);

  it('takes direct importers and barrels that re-export, not two plain hops', () => {
    expect([...importers(['src/a.ts'], sources)].sort()).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/index.ts',
      'tests/t.test.ts',
    ]);
  });

  it('follows a .js specifier to its .ts source', () => {
    expect(importers(['src/b.ts'], sources).has('src/index.ts')).toBe(true);
  });

  it('starts cold on a change that moves types it does not name', () => {
    expect(coldTrigger(['src/a.ts', 'tsconfig.build.json'])).toBe(
      'tsconfig.build.json'
    );
    expect(coldTrigger(['src/types/global.d.ts'])).toBe(
      'src/types/global.d.ts'
    );
    expect(coldTrigger(['src/a.ts'])).toBeUndefined();
  });
});

describe('gate-cache — a warm store still refuses a bad file', () => {
  const root = mkdtempSync(join(tmpdir(), 'dgmo-gate-cache-'));
  const store = join(root, 'store');
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const env = (): NodeJS.ProcessEnv => {
    const e = { ...process.env, DGMO_GATE_CACHE_DIR: store };
    delete e.GIT_DIR;
    delete e.GIT_WORK_TREE;
    delete e.DGMO_GATE_CACHE;
    return e;
  };
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.email=gate@example.com',
        '-c',
        'user.name=gate',
        '-c',
        'init.defaultBranch=main',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      { cwd, encoding: 'utf8', env: env() }
    );
  const gate = (cwd: string, tool: string) => {
    const r = spawnSync('node', [SCRIPT, tool], {
      cwd,
      encoding: 'utf8',
      env: env(),
    });
    return { rc: r.status, out: `${r.stdout}${r.stderr}` };
  };
  /** A checkout of the seed repo at its own path, as each gate worktree is. */
  const checkout = (name: string) => {
    const dir = join(root, name);
    git(root, 'clone', '--quiet', join(root, 'seed'), dir);
    symlinkSync(join(REPO, 'node_modules'), join(dir, 'node_modules'));
    return dir;
  };
  const commit = (dir: string, file: string, text: string) => {
    writeFileSync(join(dir, file), text);
    git(dir, 'add', file);
    git(dir, 'commit', '--quiet', '-m', file);
  };

  const seed = join(root, 'seed');
  execFileSync('mkdir', ['-p', join(seed, 'src')]);
  git(seed, 'init', '--quiet');
  const files: Record<string, string> = {
    'package.json': `${JSON.stringify(
      {
        name: 'gate-cache-fixture',
        private: true,
        scripts: {
          'format:check': 'prettier --check .',
          'check:spelling': 'cspell "src/**/*.ts"',
        },
      },
      null,
      2
    )}\n`,
    '.prettierrc': '{ "singleQuote": true }\n',
    '.gitignore': '/node_modules\n/.gate-cache/\n',
    'cspell.json': '{ "version": "0.2", "language": "en" }\n',
    'src/a.ts': "export const greeting = 'hello';\n",
  };
  for (const [f, t] of Object.entries(files)) writeFileSync(join(seed, f), t);
  git(seed, 'add', '.');
  git(seed, 'commit', '--quiet', '-m', 'seed');

  it('fills the store from a clean first gate', () => {
    const first = checkout('first');
    expect(gate(first, 'prettier').rc).toBe(0);
    const s = gate(first, 'cspell');
    expect(s.rc).toBe(0);
  }, 60_000);

  it('passes a clean second gate at another path from the store', () => {
    const second = checkout('second');
    const p = gate(second, 'prettier');
    expect(p.rc).toBe(0);
    expect(p.out).toContain('no file changed since');
    const s = gate(second, 'cspell');
    expect(s.rc).toBe(0);
    expect(s.out).toContain('(1 from cache)');
  }, 60_000);

  it('refuses a misformatted file the store has never seen', () => {
    const bad = checkout('misformatted');
    commit(bad, 'src/b.ts', 'export const  b = "two"\n');
    const p = gate(bad, 'prettier');
    expect(p.rc).not.toBe(0);
    expect(p.out).toContain('src/b.ts');
  }, 60_000);

  it('refuses a misspelled word the store has never seen', () => {
    const bad = checkout('misspelled');
    commit(bad, 'src/c.ts', "export const note = 'qwzxvbn';\n");
    const s = gate(bad, 'cspell');
    expect(s.rc).not.toBe(0);
    expect(s.out).toContain('qwzxvbn');
  }, 60_000);

  it('refuses a misformatted file a passing gate committed before', () => {
    // The store's commit passed; editing a file it already holds must still be checked.
    const bad = checkout('edited');
    commit(bad, 'src/a.ts', 'export const greeting="hello"\n');
    expect(gate(bad, 'prettier').rc).not.toBe(0);
  }, 60_000);
});
