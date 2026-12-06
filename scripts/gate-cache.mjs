// The pre-push gate's lint, format and spelling steps, with what they learned kept between gates
// (diagrammo/diagrammo#2740). Every gate is a fresh worktree, so without this each step rescanned
// the whole project: median 98 s eslint, 63 s prettier, 27 s cspell on anchor, 2026-11-27..12-05.
//
// Usage: node scripts/gate-cache.mjs <eslint|prettier|cspell|tsc>   (cwd = the gate worktree, clean
//        at the pushed commit). DGMO_GATE_CACHE_DIR overrides the store, default
//        ~/.diagrammo/gate-cache/dgmo. DGMO_GATE_CACHE=0 runs the plain package.json script.
//
// The store is keyed on the lockfile (every tool and plugin version) and the tool's config files,
// so an upgrade or a config change starts cold. Each store holds `sha`, the commit it was made at.
//
// eslint and cspell — the tool's own cache, `--cache --cache-strategy content` (content, never
//   metadata: a fresh checkout resets every mtime), copied in from the store and back out.
//   - eslint keys entries by ABSOLUTE path and every gate has a new one: the stored copy has the
//     worktree root replaced by ROOT, and load puts the new root back. Each entry also carries a
//     hash of the resolved config, which holds the root too; load recomputes it (eslintCache). cspell keys by path relative
//     to the cache file, which `.gate-cache/<tool>` keeps the same in every gate.
//   - 🔴 eslint runs type-aware rules (recommendedTypeChecked): a file's result depends on the types
//     it imports, so a content hit is not enough. The files `importers()` names for the change
//     since the stored commit are evicted and linted again. A change to a tsconfig or a .d.ts, or
//     a stored commit this repo does not have, starts cold.
// tsc — TypeScript's incremental mode, its build-info file copied in and out like cspell's cache
//   (diagrammo/diagrammo#2747). The file names sources relative to itself, and a file's version
//   is a hash of its text, so it carries across worktrees; tsc rechecks every file whose
//   dependencies' declared types changed, the same as a local incremental build.
// prettier — its own cache cannot cross worktrees: the options it hashes into every entry carry
//   the file's absolute path (prettier 3.10, legacy-cli getHashOfOptions). Formatting is a pure
//   function of one file, its config and the prettier version, so the store keeps the last commit
//   whose FULL check passed, and a gate checks only the files changed since it.
//
// Save writes temp files and renames them, so a concurrent gate reads a whole store or none.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ROOT = '@DGMO_GATE_ROOT@';

export const TOOLS = {
  eslint: {
    script: 'lint',
    config: ['eslint.config.js', 'eslint-plugin-local', 'tsconfig.json'],
  },
  prettier: {
    script: 'format:check',
    config: ['.prettierrc', '.prettierignore', '.gitignore'],
  },
  cspell: { script: 'check:spelling', config: ['cspell.json'] },
  tsc: { script: 'typecheck', config: ['tsconfig.json'] },
};

/** What each native tool is told about its cache file, appended to its package.json script. */
const cacheArgs = (tool, local) =>
  tool === 'tsc'
    ? ['--incremental', '--tsBuildInfoFile', local]
    : ['--cache', '--cache-strategy', 'content', '--cache-location', local];

const CODE = /\.(m|c)?[jt]sx?$|\.json$/;
const SPEC =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g;

/** Repo-relative paths a module specifier in `from` can name, most likely first. */
function candidates(from, spec) {
  const p = posix.normalize(posix.join(posix.dirname(from), spec));
  const stem = p.replace(/\.(m|c)?js$/, '');
  return [
    p,
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.mts`,
    `${p}.ts`,
    `${p}.js`,
    `${p}.mjs`,
    `${p}.json`,
    `${p}/index.ts`,
    `${p}/index.js`,
  ];
}

const REEXPORT =
  /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/g;

function reverseEdges(sources, re, known) {
  const rdeps = new Map();
  for (const [file, text] of sources) {
    for (const m of text.matchAll(re)) {
      const target = candidates(file, m[1]).find((c) => known.has(c));
      if (!target) continue;
      if (!rdeps.has(target)) rdeps.set(target, new Set());
      rdeps.get(target).add(file);
    }
  }
  return rdeps;
}

/**
 * The files whose type-aware lint result a change to `changed` can move: the changed files, every
 * barrel that re-exports one of them (transitively), and every file that imports any of those.
 * One import hop, not the whole closure: the closure re-linted a median 221 of 1403 files over
 * the last 60 commits (2026-12-06), this rule 21. A type that travels two hops through an
 * INFERRED export is missed here and caught by the nightly full `lint:full` (root scripts/gate.sh).
 * `sources` maps repo-relative path → text.
 */
export function importers(changed, sources) {
  const known = new Set([...sources.keys(), ...changed]);
  const reexports = reverseEdges(sources, REEXPORT, known);
  const imports = reverseEdges(sources, SPEC, known);
  const exposed = new Set(changed);
  const queue = [...changed];
  while (queue.length) {
    for (const f of reexports.get(queue.pop()) ?? []) {
      if (!exposed.has(f)) {
        exposed.add(f);
        queue.push(f);
      }
    }
  }
  const out = new Set(exposed);
  for (const f of exposed) for (const i of imports.get(f) ?? []) out.add(i);
  return out;
}

/** A change that can move the types of files it does not touch: start cold. */
export function coldTrigger(changed) {
  return changed.find((f) =>
    /(^|\/)tsconfig[^/]*\.json$|\.d\.[cm]?ts$/.test(f)
  );
}

function git(args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 64 << 20,
  });
}

function storeDir(tool) {
  // The node version too: eslint hashes it into every entry, and a store outlives an upgrade.
  const h = createHash('sha256').update(`${process.version}\0`);
  for (const f of ['pnpm-lock.yaml', ...TOOLS[tool].config]) {
    h.update(`\0${f}\0`);
    if (!existsSync(f)) continue;
    const files = statSync(f).isDirectory()
      ? git(['ls-files', '-z', f]).split('\0').filter(Boolean).sort()
      : [f];
    for (const g of files) h.update(`${g}\0`).update(readFileSync(g));
  }
  const base =
    process.env.DGMO_GATE_CACHE_DIR ||
    join(homedir(), '.diagrammo/gate-cache/dgmo');
  return { base, dir: join(base, `${tool}-${h.digest('hex').slice(0, 16)}`) };
}

/** Files changed between the store's commit and HEAD, or null when that diff cannot be taken. */
function changedSinceStore(dir, filter = 'ACDMRTUXB') {
  const sha = join(dir, 'sha');
  const from = existsSync(sha) ? readFileSync(sha, 'utf8').trim() : '';
  if (!from) return null;
  try {
    const out = git([
      'diff',
      '--name-only',
      `--diff-filter=${filter}`,
      from,
      'HEAD',
    ]);
    return { from, changed: out.split('\n').filter(Boolean) };
  } catch {
    return null;
  }
}

/**
 * eslint's cache, as eslint itself reads it: flat-cache's flatted array of { key, value }, each
 * value.data holding the results and `hashOfConfig`. That hash covers the resolved config, which
 * carries `tsconfigRootDir` — the worktree's absolute path — so no entry would match in a new
 * gate. `configHash` recomputes it the way eslint does (lib/cli-engine/lint-result-cache.js,
 * eslint 10.4), and save checks it against what eslint wrote before trusting it.
 */
async function eslintCache() {
  // Real paths, because pnpm's node_modules/<pkg> is a symlink and resolution starts from the link.
  const eslintReq = createRequire(
    realpathSync('node_modules/eslint/package.json')
  );
  let req = eslintReq;
  for (const dep of ['file-entry-cache', 'flat-cache'])
    req = createRequire(realpathSync(req.resolve(dep)));
  const flatted = req('flatted');
  const stringify = eslintReq('json-stable-stringify-without-jsonify');
  const murmur = eslintReq('imurmurhash');
  const { version } = eslintReq('./package.json');
  const { ESLint } = await import(
    pathToFileURL(eslintReq.resolve('eslint')).href
  );
  const eslint = new ESLint({ cwd: process.cwd() });
  const memo = new WeakMap();
  const configHash = async (file) => {
    const config = await eslint.calculateConfigForFile(file);
    if (!memo.has(config))
      memo.set(
        config,
        murmur(`${version}_${process.version}_${stringify(config)}`)
          .result()
          .toString(36)
      );
    return memo.get(config);
  };
  const parse = (text) => {
    const entries = flatted.parse(text);
    if (!Array.isArray(entries))
      throw new Error('unexpected eslint cache shape');
    return entries;
  };
  return { parse, stringify: (e) => flatted.stringify(e), configHash };
}

async function loadNative(tool, dir, local) {
  const cache = join(dir, 'cache');
  if (!existsSync(cache)) return 'cold: nothing stored';
  let text = readFileSync(cache, 'utf8').replaceAll(ROOT, process.cwd());
  let note = 'warm';
  if (tool === 'eslint') {
    const since = changedSinceStore(dir, 'ACDMRTUXB');
    if (!since) return 'cold: stored commit is not in this repo';
    const trigger = coldTrigger(since.changed);
    if (trigger) return `cold: ${trigger} changed`;
    const sources = new Map();
    for (const f of git(['ls-files', '-z']).split('\0')) {
      if (CODE.test(f) && existsSync(f))
        sources.set(f, readFileSync(f, 'utf8'));
    }
    const evict = new Set(
      [...importers(since.changed, sources)].map((f) => join(process.cwd(), f))
    );
    const ec = await eslintCache();
    const entries = ec.parse(text);
    const kept = entries.filter((e) => !evict.has(e?.key));
    for (const e of kept) {
      if (e.value?.data) e.value.data.hashOfConfig = await ec.configHash(e.key);
    }
    text = ec.stringify(kept);
    note = `warm from ${since.from.slice(0, 9)}: ${since.changed.length} changed, ${entries.length - kept.length} cached results dropped`;
  }
  mkdirSync(dirname(local), { recursive: true });
  writeFileSync(local, text);
  return note;
}

function put(dir, name, text) {
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.tmp-${process.pid}-${name}`);
  writeFileSync(tmp, text);
  renameSync(tmp, join(dir, name));
}

function prune(tool, base, dir) {
  // A store for an older lockfile or config is never read again.
  for (const d of readdirSync(base)) {
    const p = join(base, d);
    if (
      d.startsWith(`${tool}-`) &&
      p !== dir &&
      Date.now() - statSync(p).mtimeMs > 86_400_000
    )
      rmSync(p, { recursive: true, force: true });
  }
}

function run(cmd, args) {
  return spawnSync(cmd, args, { stdio: 'inherit' }).status ?? 1;
}

async function native(tool, base, dir) {
  const local = join(process.cwd(), '.gate-cache', tool);
  rmSync(local, { force: true });
  let note;
  try {
    note = await loadNative(tool, dir, local);
  } catch (e) {
    rmSync(local, { force: true });
    note = `cold: ${e.message}`;
  }
  console.log(`gate-cache: ${tool} ${note}`);
  const rc = run('pnpm', [
    'run',
    '--silent',
    TOOLS[tool].script,
    ...cacheArgs(tool, local),
  ]);
  if (existsSync(local)) {
    let text = readFileSync(local, 'utf8');
    if (tool === 'eslint') {
      try {
        const ec = await eslintCache();
        // One file per distinct hash: the function is the same for every file, and eslint's own
        // getConfig picks which config a file gets.
        const seen = new Set();
        for (const e of ec.parse(text)) {
          const want = e.value?.data?.hashOfConfig;
          if (!want || seen.has(want)) continue;
          seen.add(want);
          if (want !== (await ec.configHash(e.key)))
            throw new Error(`config hash for ${e.key} disagrees with eslint's`);
        }
      } catch (e) {
        // Storing a cache whose hashes load cannot reproduce would only ever miss.
        console.log(`gate-cache: eslint not saved: ${e.message}`);
        return rc;
      }
    }
    // The sha first: a reader that pairs the new cache with the old sha evicts too much, never
    // too little.
    put(dir, 'sha', git(['rev-parse', 'HEAD']).trim());
    put(dir, 'cache', text.replaceAll(process.cwd(), ROOT));
    prune(tool, base, dir);
  }
  return rc;
}

function prettier(base, dir) {
  const since = changedSinceStore(dir, 'ACMRTUXB');
  let rc;
  if (!since) {
    console.log(
      'gate-cache: prettier cold: no passing commit stored, checking every file'
    );
    rc = run('pnpm', ['run', '--silent', TOOLS.prettier.script]);
  } else if (since.changed.length === 0) {
    console.log(
      `gate-cache: prettier — no file changed since ${since.from.slice(0, 9)}, which passed`
    );
    rc = 0;
  } else {
    console.log(
      `gate-cache: prettier checking ${since.changed.length} file(s) changed since ${since.from.slice(0, 9)}, which passed`
    );
    // --ignore-unknown: a changed file prettier has no parser for is not a failure, as with `.`.
    // .prettierignore and .gitignore still apply to files named on the command line.
    rc = run('pnpm', [
      'exec',
      'prettier',
      '--check',
      '--ignore-unknown',
      '--',
      ...since.changed,
    ]);
  }
  if (rc === 0) {
    put(dir, 'sha', git(['rev-parse', 'HEAD']).trim());
    prune('prettier', base, dir);
  }
  return rc;
}

async function main() {
  const tool = process.argv[2];
  if (!TOOLS[tool]) {
    console.error(`usage: gate-cache.mjs <${Object.keys(TOOLS).join('|')}>`);
    process.exit(2);
  }
  if (process.env.DGMO_GATE_CACHE === '0')
    process.exit(run('pnpm', ['run', '--silent', TOOLS[tool].script]));
  const { base, dir } = storeDir(tool);
  process.exit(
    tool === 'prettier' ? prettier(base, dir) : await native(tool, base, dir)
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
