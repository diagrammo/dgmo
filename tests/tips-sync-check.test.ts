import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// dgmo-content's registry.guidance is canonical for the TIPS blocks in
// docs/language-reference.md, and only dgmo-content's own gate ran the check.
// A hand-edit made here reached main twice (#1628, #2541) and refused every
// dgmo-content push after it. The pre-push hook now runs the check on the
// pushed tree (.githooks/tips-sync-check.sh).

const SCRIPT = join(import.meta.dirname, '../.githooks/tips-sync-check.sh');
const HOOK = join(import.meta.dirname, '../.githooks/pre-push');
const REAL_CONTENT = join(import.meta.dirname, '../../dgmo-content');
const REAL_REFERENCE = join(
  import.meta.dirname,
  '../docs/language-reference.md'
);
const PROJECTION = 'scripts/project-guidance-to-reference.mjs';

const scratch: string[] = [];
afterEach(() => {
  for (const dir of scratch.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function env(): NodeJS.ProcessEnv {
  const e = { ...process.env };
  delete e.GIT_DIR;
  delete e.GIT_WORK_TREE;
  delete e.TIPS_SYNC_CONTENT_DIR;
  return e;
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    [
      '-c',
      'user.email=nightly@example.com',
      '-c',
      'user.name=nightly',
      '-c',
      'init.defaultBranch=main',
      ...args,
    ],
    { cwd, encoding: 'utf8', env: env() }
  ).trim();
}

/**
 * A workspace holding a gate worktree and a dgmo-content checkout whose
 * `origin/main` carries `files`. The "projection script" the fake carries is a
 * stand-in that reads `../dgmo/docs/language-reference.md` the way the real one
 * does and fails when it holds DRIFT; the real one has a test of its own below.
 */
function world(files: Record<string, string> | null, reference: string | null) {
  const base = mkdtempSync(join(tmpdir(), 'tips-sync-'));
  scratch.push(base);
  const gate = join(base, 'gate');
  mkdirSync(join(gate, 'docs'), { recursive: true });
  if (reference !== null)
    writeFileSync(join(gate, 'docs/language-reference.md'), reference);
  if (files) {
    const origin = join(base, 'origin.git');
    git(base, 'init', '-q', '--bare', origin);
    const content = join(base, 'dgmo-content');
    git(base, 'clone', '-q', origin, content);
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(content, name, '..'), { recursive: true });
      writeFileSync(join(content, name), text);
      git(content, 'add', name);
    }
    git(content, 'commit', '-q', '-m', 'content');
    git(content, 'push', '-q', 'origin', 'main');
  }
  return { base, gate };
}

const FAKE_PROJECTION = `
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const ref = readFileSync(join(here, '../../dgmo/docs/language-reference.md'), 'utf8');
const registry = JSON.parse(readFileSync(join(here, '../registry.json'), 'utf8'));
if (ref.includes('DRIFT:' + registry.marker)) { console.error('✗ fake drift'); process.exit(1); }
console.log('✓ fake in sync');
`;

function run(gate: string, extraEnv: Record<string, string> = {}) {
  return spawnSync('bash', [SCRIPT, gate], {
    cwd: gate,
    encoding: 'utf8',
    env: { ...env(), ...extraEnv },
  });
}

describe('tips-sync-check.sh', () => {
  it('passes a pushed tree that agrees with dgmo-content origin/main', () => {
    const { gate } = world(
      { [PROJECTION]: FAKE_PROJECTION, 'registry.json': '{"marker":"x"}' },
      '# ref\n'
    );
    const r = run(gate);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain('✓ fake in sync');
  });

  it('refuses the PUSHED tree when it has drifted, and names the fix', () => {
    const { gate } = world(
      { [PROJECTION]: FAKE_PROJECTION, 'registry.json': '{"marker":"x"}' },
      '# ref\nDRIFT:x\n'
    );
    const r = run(gate);
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toContain('✗ fake drift');
    expect(r.stdout).toContain('tips-sync FAILED');
    expect(r.stdout).toContain(
      'node scripts/project-guidance-to-reference.mjs'
    );
  });

  it('reads dgmo-content origin/main, not its working tree', () => {
    const { base, gate } = world(
      { [PROJECTION]: FAKE_PROJECTION, 'registry.json': '{"marker":"x"}' },
      '# ref\nDRIFT:y\n'
    );
    // Someone's uncommitted edit makes the gate tree look drifted; origin/main says it is not.
    writeFileSync(join(base, 'dgmo-content/registry.json'), '{"marker":"y"}');
    const r = run(gate);
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });

  it('says so and passes when there is no dgmo-content checkout', () => {
    const { gate } = world(null, '# ref\n');
    const r = run(gate);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('no dgmo-content checkout');
    expect(r.stdout).toContain('not checked');
  });

  it('says so and passes when dgmo-content has no origin/main projection script', () => {
    const { gate } = world({ 'registry.json': '{}' }, '# ref\n');
    const r = run(gate);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`no origin/main:${PROJECTION}`);
  });

  it('says so and passes when the pushed tree has no language reference', () => {
    const { gate } = world(null, null);
    const r = run(gate);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('no docs/language-reference.md');
  });
});

// The real projection script, against the real reference. Skipped where dgmo-content is not
// checked out (CI): the wiring above does not need it, and this needs its registry.
describe.skipIf(!existsSync(join(REAL_CONTENT, PROJECTION)))(
  'against dgmo-content',
  () => {
    function gateWith(reference: string): string {
      const base = mkdtempSync(join(tmpdir(), 'tips-sync-real-'));
      scratch.push(base);
      const gate = join(base, 'gate');
      mkdirSync(join(gate, 'docs'), { recursive: true });
      writeFileSync(join(gate, 'docs/language-reference.md'), reference);
      return gate;
    }

    it('refuses a TIPS block edited by hand in the pushed tree', () => {
      const ref = readFileSync(REAL_REFERENCE, 'utf8');
      const m = ref.match(/<!-- TIPS start -->\n\n\*\*Styling tips:\*\* /);
      expect(
        m,
        'language-reference.md has no TIPS block to edit'
      ).not.toBeNull();
      const drifted = ref.replace(m![0], m![0] + 'A hand-written sentence. ');
      const r = run(gateWith(drifted), { TIPS_SYNC_CONTENT_DIR: REAL_CONTENT });
      // Skipped (exit 0) only when the sibling has no origin/main; the message says which.
      if (r.stdout.includes('not checked')) return;
      expect(r.status, r.stdout + r.stderr).toBe(1);
      expect(r.stdout + r.stderr).toContain(
        'TIPS drift from registry.guidance'
      );
    });
  }
);

describe('pre-push', () => {
  const hook = readFileSync(HOOK, 'utf8');

  it('runs the TIPS check among the cheap steps, before the lock', () => {
    expect(hook).toMatch(/step_tips_sync\(\)\s+\{[^}]*tips-sync-check\.sh/);
    const cheap = hook.match(/run_cheap_checks\(\) \{[\s\S]*?\n\}/)![0];
    expect(cheap).toMatch(/run_steps format [^\n]*\btips_sync\b/);
    expect(hook.indexOf('run_cheap_checks() {')).toBeLessThan(
      hook.indexOf('"$GATE_LOCK" acquire')
    );
  });
});
