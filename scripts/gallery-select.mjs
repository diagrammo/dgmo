// Which gallery fixtures a push can redraw (diagrammo/diagrammo#2745).
//
// The pre-push gate redrew all ~200 fixtures for any change under src/ (62 s median on anchor,
// 2026-11-27..12-05). Most commits touch one chart type. This picks the fixtures whose chart
// type can reach a changed file, and falls back to ALL whenever it cannot be sure.
//
// Used by scripts/gallery-snapshot.mjs `--since <base>`. The full gallery still runs nightly
// (`gallery:full` in the root repo's scripts/gate.sh), the backstop for anything this misses.
//
// The rules, in `select()` below and tested in gallery-select.test.mjs:
//   - gallery/fixtures/<f>.dgmo or gallery/snapshots/<f>.svg → that fixture
//   - markdown anywhere, tests/, docs/, changelog.d/, api-baseline/, stress/, .github/,
//     .githooks/, .claude/, scripts/*.test.mjs → no drawing can change
//   - src/<dir>/… where <dir> is a chart type's directory → every chart directory whose files
//     import it, followed transitively. An importer that is a DISPATCH ROOT (d3.ts, render.ts,
//     index.ts, …) is not followed: it dispatches by chart type, so it reaches the changed file
//     only for that type. An importer anywhere else in src/ (utils/, a top-level module) → ALL
//   - any other src/ file is shared code → ALL
//   - anything else (package.json, fonts/, scripts/, tsup config, …) → ALL
//   - a fixture whose chart type maps to no directory is always drawn
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';

/**
 * Modules that pick a chart type's code by its name: the entry points, the export dispatch, and
 * the registries keyed by chart type. Reaching one is not reaching every type. chart-type-detect
 * runs its `looksLike*` predicates only for content that declares no type, and every fixture
 * declares one (readFixtures takes the type from its first line).
 */
export const DISPATCH_ROOTS = new Set([
  'src/d3.ts',
  'src/render.ts',
  'src/index.ts',
  'src/advanced.ts',
  'src/cli.ts',
  'src/chart-type-detect.ts',
  'src/chart-type-registry.ts',
  'src/completion-registry.ts',
  'src/diagnostics-registry.ts',
  'src/directives-registry.ts',
  'src/utils/diagram-summary.ts',
]);

const NO_DRAW = [
  /\.md$/,
  /^tests\//,
  /^docs\//,
  /^changelog\.d\//,
  /^api-baseline\//,
  /^stress\//,
  /^\.github\//,
  /^\.githooks\//,
  /^\.claude\//,
  /^scripts\/[^/]+\.test\.mjs$/,
  /^\.(cursorrules|windsurfrules)$/,
];

/**
 * Decide which fixtures to draw.
 *   changed   repo-relative paths
 *   importers Map<src file, Set<src files that import it>>
 *   dirOf     Map<chart keyword, chart directory name under src/>
 *   fixtures  [{ rel, type }] — rel is the path under gallery/fixtures/, type its first keyword
 * Returns { mode: 'all', reason } or { mode: 'some', fixtures: [rel], reason }.
 */
export function select(changed, importers, dirOf, fixtures, drawn = null) {
  const chartDirs = new Set(dirOf.values());
  const dirs = new Set();
  const named = new Set();
  const all = (reason) => ({ mode: 'all', reason });

  for (const f of changed) {
    if (NO_DRAW.some((re) => re.test(f))) continue;
    const fx = f.match(/^gallery\/fixtures\/(.+\.dgmo)$/);
    const sn = f.match(/^gallery\/snapshots\/(.+)\.svg$/);
    if (fx || sn) {
      named.add(fx ? fx[1] : `${sn[1]}.dgmo`);
      continue;
    }
    if (!f.startsWith('src/')) return all(`${f} changed`);
    if (drawn && /\.tsx?$/.test(f) && !drawn.has(f)) continue;
    const own = chartDir(f, chartDirs);
    if (!own) return all(`${f} is shared code`);
    dirs.add(own);
    const seen = new Set([f]);
    const queue = [f];
    while (queue.length) {
      for (const g of importers.get(queue.shift()) ?? []) {
        if (seen.has(g) || DISPATCH_ROOTS.has(g)) continue;
        if (drawn && !drawn.has(g)) continue;
        seen.add(g);
        const d = chartDir(g, chartDirs);
        if (!d) return all(`${f} is reached by shared code (${g})`);
        dirs.add(d);
        queue.push(g);
      }
    }
  }

  const picked = fixtures
    .filter(
      (x) =>
        named.has(x.rel) || !dirOf.has(x.type) || dirs.has(dirOf.get(x.type))
    )
    .map((x) => x.rel);
  const what = [...dirs].sort().join(', ') || 'none';
  return {
    mode: 'some',
    fixtures: picked,
    reason: `chart directories: ${what}`,
  };
}

function chartDir(f, chartDirs) {
  const m = f.match(/^src\/([^/]+)\//);
  return m && chartDirs.has(m[1]) ? m[1] : null;
}

// ── Reading the repository ───────────────────────────────────────────────────

const IMPORT_RES = [
  /\b(?:import|export)\s[^;'"]*?\bfrom\s*['"](\.[^'"]+)['"]/g,
  /\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  /\bimport\s+['"](\.[^'"]+)['"]/g,
];

function walk(dir, test, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, test, out);
    else if (test(name)) out.push(p);
  }
  return out;
}

function resolveImport(from, spec, files) {
  const base = normalize(join(dirname(from), spec)).replace(/\.(m?js)$/, '');
  for (const c of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.json`,
    `${base}/index.ts`,
  ])
    if (files.has(c)) return c;
  return null;
}

/** Reverse import graph over src/: Map<file, Set<importer>>. Paths are repo-relative. */
export function readImporters(root) {
  const files = new Set(
    walk(join(root, 'src'), (n) => /\.(tsx?|json)$/.test(n)).map((p) =>
      relative(root, p)
    )
  );
  const importers = new Map();
  for (const f of files) {
    if (!/\.tsx?$/.test(f)) continue;
    const text = readFileSync(join(root, f), 'utf8');
    for (const re of IMPORT_RES) {
      for (const m of text.matchAll(re)) {
        const to = resolveImport(f, m[1], files);
        if (!to) continue;
        if (!importers.has(to)) importers.set(to, new Set());
        importers.get(to).add(f);
      }
    }
  }
  return importers;
}

/** Every src/ file the CLI reaches from src/cli.ts: the only code a gallery render runs. */
export function readDrawn(importers, entry = 'src/cli.ts') {
  const imports = new Map();
  for (const [to, sources] of importers)
    for (const f of sources) {
      if (!imports.has(f)) imports.set(f, new Set());
      imports.get(f).add(to);
    }
  const drawn = new Set([entry]);
  const queue = [entry];
  while (queue.length)
    for (const t of imports.get(queue.shift()) ?? [])
      if (!drawn.has(t)) (drawn.add(t), queue.push(t));
  return drawn;
}

/**
 * Chart keyword → directory, from the export dispatch table in src/d3.ts and the data-chart
 * family in src/charts-d3/index.ts; a keyword with a src/<keyword>/ directory maps to it.
 */
export function readChartDirs(root, keywords) {
  const d3 = readFileSync(join(root, 'src/d3.ts'), 'utf8');
  const handlerDir = new Map();
  for (const m of d3.matchAll(
    /import\s*\{([^}]+)\}\s*from\s*'\.\/([^/']+)\/export'/g
  ))
    for (const h of m[1].split(',')) handlerDir.set(h.trim(), m[2]);
  const dirOf = new Map();
  const table = d3.match(/DIAGRAM_EXPORT_HANDLERS[^=]*=\s*\{([\s\S]*?)\n\};/);
  if (table)
    for (const m of table[1].matchAll(/^\s*'?([\w-]+)'?\s*:\s*(\w+)\s*,/gm))
      if (handlerDir.has(m[2])) dirOf.set(m[1], handlerDir.get(m[2]));
  const dataFamily = readFileSync(join(root, 'src/charts-d3/index.ts'), 'utf8');
  for (const k of keywords) {
    if (dirOf.has(k)) continue;
    if (
      existsSync(join(root, 'src', k)) &&
      statSync(join(root, 'src', k)).isDirectory()
    )
      dirOf.set(k, k);
    else if (dataFamily.includes(`'${k}'`)) dirOf.set(k, 'charts-d3');
  }
  return dirOf;
}

/** Every gallery fixture with its chart keyword: the first word of its first real line. */
export function readFixtures(root) {
  const dir = join(root, 'gallery/fixtures');
  return walk(dir, (n) => n.endsWith('.dgmo'))
    .sort()
    .map((p) => {
      const line = readFileSync(p, 'utf8')
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('//'));
      return { rel: relative(dir, p), type: (line ?? '').split(/\s+/)[0] };
    });
}

/** The fixtures a push from `base` to HEAD can redraw, in `root`. Any failure → all. */
export function selectSince(root, base) {
  let changed;
  try {
    changed = execFileSync('git', ['diff', '--name-only', base, 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .filter(Boolean);
  } catch {
    return { mode: 'all', reason: `cannot diff against ${base}` };
  }
  const fixtures = readFixtures(root);
  const dirOf = readChartDirs(root, new Set(fixtures.map((f) => f.type)));
  const importers = readImporters(root);
  return select(changed, importers, dirOf, fixtures, readDrawn(importers));
}
