import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

/**
 * Weekly npm version updates with a three-day hold (diagrammo/diagrammo#2651).
 * Dependabot's cooldown holds the bumped packages; lockfile-age.py holds what
 * they pull in, because a frozen-lockfile install never checks age.
 */
function npmEntry(): string {
  const entries = read('.github/dependabot.yml')
    .split(/^\s*- package-ecosystem:/m)
    .slice(1);
  const npm = entries.find((e) =>
    /^\s*['"]?npm['"]?\s*$/m.test(e.split('\n')[0])
  );
  if (!npm) throw new Error('dependabot.yml has no npm entry');
  return npm;
}

describe('Dependabot npm version updates', () => {
  it('checks the root package weekly', () => {
    expect(npmEntry()).toMatch(/^\s*directory:\s*['"]?\/['"]?\s*$/m);
    expect(npmEntry()).toMatch(/^\s*interval:\s*['"]?weekly['"]?\s*$/m);
  });

  it('holds a new version for at least three days', () => {
    const days = npmEntry().match(/^\s*default-days:\s*(\d+)\s*$/m);
    expect(Number(days?.[1])).toBeGreaterThanOrEqual(3);
  });

  it('puts only minor and patch bumps in the group that merges itself', () => {
    const group = npmEntry().match(
      /^\s*npm-minor-patch:\s*\n((?:\s{8,}.*\n?)+)/m
    )?.[1];
    expect(group, 'the npm-minor-patch group').toBeDefined();
    const types = [
      ...(group ?? '').matchAll(/^\s*- ['"]?(\w+)['"]?\s*$/gm),
    ].map((m) => m[1]);
    expect(types.sort()).toEqual(['minor', 'patch']);
  });

  it('merges that group only after the lockfile age check', () => {
    const wf = read('.github/workflows/dependabot-automerge.yml');
    expect(wf).toContain('npm-minor-patch group');
    expect(wf).toContain('python3 .github/scripts/lockfile-age.py');
  });

  // knip 6.49+ pulls oxc-parser 0.160+, whose binary dies with SIGILL on a CPU
  // without AVX2 — anchor's, where pre-push runs knip (diagrammo/diagrammo#2658).
  // 6.48.0 is the newest whose oxc-parser (0.156) still runs there.
  it('keeps knip exactly at 6.48.0 and out of the update group', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.devDependencies.knip).toBe('6.48.0');
    expect(npmEntry()).toMatch(/^\s*- dependency-name:\s*['"]?knip['"]?\s*$/m);
  });

  // subset-font 2.9+ needs harfbuzzjs 1.x, which its own require() cannot load.
  it('holds subset-font below 2.9.0', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(
      pkg.dependencies['subset-font'] ?? pkg.devDependencies['subset-font']
    ).toBe('2.8.0');
    expect(npmEntry()).toMatch(
      /- dependency-name:\s*['"]?subset-font['"]?\s*\n\s*versions:\s*\[\s*['"]>=2\.9\.0['"]\s*\]/
    );
  });

  // A dagre bump moves gallery snapshots; it must reach a human, not automerge.
  it('keeps dagre out of the group that merges itself', () => {
    expect(npmEntry()).toMatch(
      /exclude-patterns:\s*\n\s*- ['"]?@dagrejs\/dagre['"]?/
    );
  });
});

describe('pnpm overrides', () => {
  // Dependabot regenerates the lockfile with pnpm 11, which reads overrides only
  // from pnpm-workspace.yaml. One left only in package.json's `pnpm` field is
  // dropped from its lockfile, and CI's frozen install refuses the PR
  // (diagrammo/diagrammo#2658). A package.json copy may stay for pnpm 9.
  it('keeps every package.json override in pnpm-workspace.yaml too', () => {
    const pkg = JSON.parse(read('package.json')) as {
      pnpm?: { overrides?: Record<string, string> };
    };
    const wanted = Object.entries(pkg.pnpm?.overrides ?? {});
    if (wanted.length === 0) return;
    const block =
      read('pnpm-workspace.yaml').match(
        /^overrides:\s*\n((?:[ \t]+.*\n?)+)/m
      )?.[1] ?? '';
    const unq = (s: string) => s.trim().replace(/^['"]|['"]$/g, '');
    const have = new Map(
      block
        .split('\n')
        .filter((l) => /^\s+[^#\s]/.test(l))
        .map((l) => {
          const i = l.search(/['"]?:\s/);
          const k = l.slice(0, l.indexOf(':', i)).trim();
          return [unq(k), unq(l.slice(l.indexOf(':', i) + 1))] as const;
        })
    );
    for (const [k, v] of wanted) expect(have.get(k), k).toBe(v);
  });
});

describe('lockfile-age.py', () => {
  const lock = (pkgs: string[]) =>
    `lockfileVersion: '9.0'\n\nimporters:\n\n  .:\n    dependencies: {}\n\npackages:\n\n${pkgs
      .map((p) => `  '${p}':\n    resolution: {integrity: sha512-x}\n`)
      .join(
        '\n'
      )}\nsnapshots:\n\n  'late@9.9.9':\n    resolution: {integrity: sha512-x}\n`;
  const daysAgo = (d: number) =>
    new Date(Date.now() - d * 86_400_000).toISOString();

  function check(head: string[], times: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'lockfile-age-'));
    writeFileSync(join(dir, 'base.lock'), lock(['old@1.0.0']));
    writeFileSync(join(dir, 'head.lock'), lock(['old@1.0.0', ...head]));
    writeFileSync(join(dir, 'times.json'), JSON.stringify(times));
    const p = spawnSync(
      'python3',
      [
        resolve(root, '.github/scripts/lockfile-age.py'),
        join(dir, 'base.lock'),
        join(dir, 'head.lock'),
      ],
      {
        encoding: 'utf8',
        env: { ...process.env, LOCKFILE_AGE_TIMES: join(dir, 'times.json') },
      }
    );
    return { status: p.status, out: p.stdout + p.stderr };
  }

  it('passes when every new version is at least three days old', () => {
    const r = check(['@scope/a@2.1.0', 'b@3.0.1'], {
      '@scope/a@2.1.0': daysAgo(4),
      'b@3.0.1': daysAgo(30),
    });
    expect(r.out).toContain('2 new resolved versions, 0 under 3 days');
    expect(r.status).toBe(0);
  });

  it('holds when a new version is younger than three days', () => {
    const r = check(['b@3.0.1'], { 'b@3.0.1': daysAgo(1) });
    expect(r.out).toContain('b@3.0.1');
    expect(r.status).toBe(1);
  });

  it('holds when a publish time cannot be read', () => {
    expect(check(['c@1.0.0'], {}).status).toBe(1);
  });

  it('skips our own packages and reads only the packages section', () => {
    const r = check(['@diagrammo/dgmo@0.200.0', 'remark-dgmo@0.9.0'], {});
    expect(r.out).toContain('2 new resolved versions, 0 under 3 days');
    expect(r.status).toBe(0);
  });

  it('holds a lookalike -dgmo name and skips exactly the six wrappers', () => {
    const lookalikes = check(
      ['evil-dgmo@1.0.0', 'x-dgmo@1.0.0', 'dgmo@1.0.0'],
      {}
    );
    expect(lookalikes.out).toContain('3 new resolved versions, 3 under 3 days');
    expect(lookalikes.status).toBe(1);
    const ours = check(
      [
        'remark-dgmo@1.0.0',
        'astro-dgmo@1.0.0',
        'docusaurus-plugin-dgmo@1.0.0',
        'fumadocs-dgmo@1.0.0',
        'nextra-dgmo@1.0.0',
        'vitepress-dgmo@1.0.0',
        '@diagrammo/x@1.0.0',
      ],
      {}
    );
    expect(ours.out).toContain('7 new resolved versions, 0 under 3 days');
    expect(ours.status).toBe(0);
  });
});
