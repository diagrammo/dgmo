#!/usr/bin/env node

// ============================================================
// gallery-snapshot.mjs — Visual regression CI gate for parser /
// renderer changes. Renders every fixture in gallery/fixtures/ on
// the canonical palette + theme (nord/light), writes SVGs to
// gallery/snapshots/, and byte-compares against the committed
// baseline. Exits non-zero on any diff.
//
// CI runs this with no flags. Re-baseline after intentional render
// changes with `--update`.
// ============================================================

import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { selectSince } from './gallery-select.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');

const CLI_PATH = join(ROOT, 'cli', 'dist', 'cli.cjs');
const FIXTURES_DIR = join(ROOT, 'gallery', 'fixtures');
const SNAPSHOTS_DIR = join(ROOT, 'gallery', 'snapshots');

// Canonical palette + theme — kept fixed so any render diff signals
// a real change in parser or renderer behavior, not a config drift.
const PALETTE = 'nord';
const THEME = 'light';

// Pinned instant handed to every render, so the chart types that draw
// the current moment produce the same bytes today and next year. Chosen
// as a Thursday inside the clock fixture's 9am–5pm Mon–Fri window, which
// exercises its working-hours path rather than the weekend one.
// Without this, `clock` differs between two runs a second apart and
// `countdown` is wrong the day after it is recorded — the reason four
// chart types had no snapshot at all until 2026-08-29 (#533).
const NOW = '2026-01-15T09:00:00Z';

// Fixtures excluded from snapshot diffing. Each entry MUST cite the
// reason — bare skips rot. Skipped fixtures still get walked (so a
// removal is noticed) but neither rendered nor compared.
//
// Empty since 2026-08-29 (#533). It had held seven fixtures across four
// chart types — c4, clock, countdown and wordcloud — which therefore
// shipped with no rendered evidence anywhere. Two of the reasons had
// gone stale under the parser and renderer that fixed them: the c4
// parser accepts labeled arrows (`-Uses-> Banking`) and wordcloud has a
// no-canvas placement path for headless Node. The other two were real,
// and `--now` below is what closed them.
const SKIP = new Map([]);

// ============================================================
// CLI argument parsing
// ============================================================

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    update: false,
    concurrency: cpus().length,
    filter: null,
    since: null,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--update' || arg === '-u') opts.update = true;
    else if (arg === '--concurrency')
      opts.concurrency = parseInt(args[++i], 10);
    else if (arg === '--filter') opts.filter = args[++i];
    else if (arg === '--since') opts.since = args[++i];
    else if (arg === '--help' || arg === '-h') {
      console.log(`Usage: node scripts/gallery-snapshot.mjs [options]

Renders every gallery fixture on palette=${PALETTE}, theme=${THEME} and
byte-compares against gallery/snapshots/. Exits non-zero on any diff.

Options:
  --update, -u         Re-baseline: overwrite snapshots with fresh renders.
  --filter <substr>    Only process fixtures whose relative path contains substr.
  --since <commit>     Only the fixtures a change since <commit> can redraw
                       (scripts/gallery-select.mjs); all of them when unsure.
  --concurrency <n>    Max concurrent renders (default: CPU count)
  --help, -h           Show this help`);
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(1);
    }
  }
  return opts;
}

// ============================================================
// Discover fixtures recursively
// ============================================================

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (entry.endsWith('.dgmo')) yield full;
  }
}

function discoverFixtures(filter) {
  if (!existsSync(FIXTURES_DIR)) {
    console.error(`Error: Fixtures directory not found: ${FIXTURES_DIR}`);
    process.exit(1);
  }
  const all = [...walk(FIXTURES_DIR)].sort();
  const filtered = filter ? all.filter((f) => f.includes(filter)) : all;
  if (filtered.length === 0) {
    console.error(
      filter
        ? `No fixtures match filter "${filter}"`
        : 'No .dgmo fixtures found'
    );
    process.exit(1);
  }
  return filtered;
}

// ============================================================
// Render one fixture and return its SVG bytes
// ============================================================

function renderOne(fixturePath, outputPath) {
  return new Promise((res) => {
    mkdirSync(dirname(outputPath), { recursive: true });
    // A fixture carrying its own `palette` line or block is drawn in it —
    // the theme-style fixture is one (#1836). `--palette` would override it.
    const ownPalette = /^palette\b/m.test(readFileSync(fixturePath, 'utf8'));
    const args = [
      CLI_PATH,
      fixturePath,
      ...(ownPalette ? [] : ['--palette', PALETTE]),
      '--theme',
      THEME,
      '--now',
      NOW,
      '-o',
      outputPath,
    ];
    execFile(
      'node',
      args,
      {
        timeout: 30_000,
        env: { ...process.env, TZ: 'UTC' },
      },
      (err, _stdout, stderr) => {
        // Exit 2 is drawn-with-warnings (src/cli.ts EXIT_WARNINGS, #3209):
        // the image is real, and several fixtures warn on purpose.
        if (err && err.code !== 2) {
          res({ ok: false, error: stderr || err.message });
        } else {
          stripEmbeddedFonts(outputPath);
          res({ ok: true });
        }
      }
    );
  });
}

// Draw every job, a few processes for all of them (diagrammo/diagrammo#2546).
// One `node cli.cjs` per fixture spent ~1.5 s of each ~1.8 s warming up
// (anchor, 2026-11-30); `dgmo __batch` runs a list of invocations through the
// same `main()` in one process, so the bytes are the ones a lone run writes.
// A job the batch did not report as clean — a render error, or anything after
// a line that exited the process — is drawn again alone by renderOne, which
// is where its error text comes from. Returns Map<outputPath, {ok, error?}>.
const BATCH_PROCESSES = 4;

function batchArgs(fixturePath, outputPath) {
  const ownPalette = /^palette\b/m.test(readFileSync(fixturePath, 'utf8'));
  return [
    fixturePath,
    ...(ownPalette ? [] : ['--palette', PALETTE]),
    '--theme',
    THEME,
    '--now',
    NOW,
    '-o',
    outputPath,
  ];
}

function runBatch(jobs, index) {
  return new Promise((res) => {
    const manifest = join(
      SNAPSHOTS_DIR,
      `.batch-${process.pid}-${index}.jsonl`
    );
    mkdirSync(SNAPSHOTS_DIR, { recursive: true });
    for (const j of jobs) mkdirSync(dirname(j.outputPath), { recursive: true });
    writeFileSync(
      manifest,
      jobs
        .map((j) => JSON.stringify(batchArgs(j.fixturePath, j.outputPath)))
        .join('\n')
    );
    execFile(
      'node',
      [CLI_PATH, '__batch', manifest],
      {
        timeout: 30_000 * jobs.length,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, TZ: 'UTC' },
      },
      (_err, stdout) => {
        rmSync(manifest, { force: true });
        const clean = new Set();
        // 0 is clean, 2 is drawn with warnings; both wrote the image.
        for (const m of String(stdout).matchAll(/^batch-done (\d+) [02]$/gm))
          clean.add(Number(m[1]));
        res(jobs.filter((_, i) => clean.has(i)));
      }
    );
  });
}

// A map suffixes its def ids `__m<n>` from a counter that is deliberately never
// reset in a process, so two maps inlined on one page cannot share an id
// (mapInstanceCounter, src/map/renderer.ts). A lone run is always `__m0`; in a
// batch the nth map drawn is `__m<n>`. One file is one render and so one
// suffix: writing it back to `__m0` gives the bytes of the lone run.
function resetMapInstanceIds(path) {
  const svg = readFileSync(path, 'utf8');
  const reset = svg.replace(/__m\d+\b/g, '__m0');
  if (reset !== svg) writeFileSync(path, reset);
}

async function renderAll(jobs, concurrency) {
  const out = new Map();
  const n = Math.max(1, Math.min(BATCH_PROCESSES, concurrency, jobs.length));
  // Dealt round-robin: the fixtures sort by chart type, and the slow types
  // (maps, whiteboards) would otherwise share one process.
  const hands = Array.from({ length: n }, () => []);
  jobs.forEach((j, i) => hands[i % n].push(j));
  const done = await Promise.all(hands.map((h, i) => runBatch(h, i)));
  for (const j of done.flat()) {
    stripEmbeddedFonts(j.outputPath);
    resetMapInstanceIds(j.outputPath);
    out.set(j.outputPath, { ok: true });
  }
  const rest = jobs.filter((j) => !out.has(j.outputPath));
  const solo = await runPool(rest, concurrency, (j) =>
    renderOne(j.fixturePath, j.outputPath)
  );
  rest.forEach((j, i) => out.set(j.outputPath, solo[i]));
  return out;
}

// The CLI's `.svg` output carries base64 Inter subset to its own text
// (src/svg-embed-font.ts, #1834): ~37 KB of font bytes per file, rewritten
// whenever a label's characters change or the subsetter is bumped. Those bytes are
// not the render this gate guards, and tests/svg-embed-font.test.ts checks
// them; drop the one `<style data-dgmo-fonts>` element so every baseline
// stays the layout alone. Everything else is still byte-compared.
const EMBEDDED_FONTS_RE = /<style data-dgmo-fonts="">[^<]*<\/style>/;

function stripEmbeddedFonts(path) {
  const svg = readFileSync(path, 'utf8');
  const stripped = svg.replace(EMBEDDED_FONTS_RE, '');
  if (stripped !== svg) writeFileSync(path, stripped);
}

// ============================================================
// Concurrent pool runner
// ============================================================

async function runPool(items, concurrency, worker) {
  const out = [];
  let idx = 0;
  async function loop() {
    while (idx < items.length) {
      const i = idx++;
      out[i] = await worker(items[i], i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => loop())
  );
  return out;
}

// ============================================================
// Cross-platform float tolerance
// ============================================================
// Map fixtures render through d3-geo projection math, whose last-digit results
// differ by ~1 ULP between platforms (macOS libm vs the Linux CI runner). At
// geoPath `.digits(1)` that surfaces as a handful of coordinates rounding one
// step apart, so a baseline authored on one OS byte-mismatches the other even
// though the geometry is identical. `withinFloatJitter` forgives ONLY that:
// the structure with every numeric literal blanked must match exactly (so any
// added/removed/reordered element, attribute, or token count still fails), and
// each differing number must be coordinate-scale and within COORD_EPS. Small
// values (opacity, etc.) and all non-numeric content are compared exactly.
const NUM_RE = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const COORD_EPS = 0.2; // px; one digits(1) rounding step is 0.1

function withinFloatJitter(baseline, fresh) {
  const a = baseline.toString('utf8');
  const b = fresh.toString('utf8');
  if (a.replace(NUM_RE, '\0') !== b.replace(NUM_RE, '\0')) return false;
  const an = a.match(NUM_RE) ?? [];
  const bn = b.match(NUM_RE) ?? [];
  if (an.length !== bn.length) return false;
  for (let i = 0; i < an.length; i++) {
    if (an[i] === bn[i]) continue;
    const x = parseFloat(an[i]);
    const y = parseFloat(bn[i]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    // Forgive coordinate-scale sub-pixel noise only; exact for small values.
    if (Math.abs(x - y) > COORD_EPS) return false;
    if (Math.max(Math.abs(x), Math.abs(y)) < 1) return false;
  }
  return true;
}

// ============================================================
// Diff helper — first differing byte offset (lazy)
// ============================================================

function describeDiff(baseline, fresh) {
  if (baseline.length !== fresh.length) {
    return `length differs (baseline=${baseline.length}, fresh=${fresh.length})`;
  }
  for (let i = 0; i < baseline.length; i++) {
    if (baseline[i] !== fresh[i]) {
      const ctx = (buf) =>
        buf
          .subarray(Math.max(0, i - 20), Math.min(buf.length, i + 20))
          .toString('utf8')
          .replace(/\n/g, '\\n');
      return `first diff at byte ${i}: baseline=…${ctx(baseline)}…, fresh=…${ctx(fresh)}…`;
    }
  }
  return 'no diff (unreachable)';
}

// ============================================================
// Main
// ============================================================

async function main() {
  const opts = parseArgs();

  if (!existsSync(CLI_PATH)) {
    console.error(`Error: CLI not built. Run "pnpm build" first.`);
    console.error(`Expected: ${CLI_PATH}`);
    process.exit(1);
  }

  let fixtures = discoverFixtures(opts.filter);
  // The pre-push gate passes the push's merge base (diagrammo/diagrammo#2745).
  if (opts.since) {
    const pick = selectSince(ROOT, opts.since);
    if (pick.mode === 'some') {
      const keep = new Set(pick.fixtures);
      fixtures = fixtures.filter((f) => keep.has(relative(FIXTURES_DIR, f)));
      console.log(
        `gallery-snapshot: ${fixtures.length} fixture(s) this change can redraw — ${pick.reason}; the full gallery runs nightly (gallery:full)`
      );
      if (fixtures.length === 0) return;
    } else {
      console.log(`gallery-snapshot: every fixture — ${pick.reason}`);
    }
  }
  const allTasks = fixtures.map((fixturePath) => {
    const rel = relative(FIXTURES_DIR, fixturePath);
    const snapshotPath = join(SNAPSHOTS_DIR, rel.replace(/\.dgmo$/, '.svg'));
    return { fixturePath, snapshotPath, rel };
  });
  const skipped = allTasks.filter((t) => SKIP.has(t.rel));
  const tasks = allTasks.filter((t) => !SKIP.has(t.rel));

  console.log(
    `gallery-snapshot: ${tasks.length} fixtures (${skipped.length} skipped), palette=${PALETTE}, theme=${THEME}`
  );
  if (opts.update) console.log('mode: --update (overwriting baselines)');
  if (skipped.length) {
    for (const s of skipped)
      console.log(`  skip ${s.rel} — ${SKIP.get(s.rel)}`);
  }
  console.log('');

  if (opts.update) {
    // Re-baseline: render straight to the snapshot path.
    const startTime = Date.now();
    const drawn = await renderAll(
      tasks.map((t) => ({
        fixturePath: t.fixturePath,
        outputPath: t.snapshotPath,
      })),
      opts.concurrency
    );
    const results = tasks.map((t) => ({ ...t, ...drawn.get(t.snapshotPath) }));
    const failed = results.filter((r) => !r.ok);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(
      `Wrote ${results.length - failed.length} snapshot(s) in ${elapsed}s`
    );
    if (failed.length) {
      console.error(`\n${failed.length} render error(s):`);
      for (const f of failed)
        console.error(`  - ${f.rel}: ${(f.error || '').split('\n')[0]}`);
      process.exit(1);
    }
    return;
  }

  // Verify mode: render to a tmp file alongside the baseline, compare.
  // Suffix MUST keep `.svg` last so the CLI infers SVG format from the
  // extension — bare `.fresh` would default to PNG output.
  const startTime = Date.now();
  const freshPath = (t) => t.snapshotPath.replace(/\.svg$/, '.fresh.svg');
  const drawn = await renderAll(
    tasks.map((t) => ({
      fixturePath: t.fixturePath,
      outputPath: freshPath(t),
    })),
    opts.concurrency
  );
  const results = await runPool(tasks, opts.concurrency, async (t) => {
    const tmpPath = freshPath(t);
    const render = drawn.get(tmpPath);
    if (!render.ok) {
      return { ...t, status: 'render-error', error: render.error };
    }
    if (!existsSync(t.snapshotPath)) {
      // Read fresh bytes so an unbaselined fixture surfaces with content,
      // then leave the tmp file in place so the user can inspect it.
      return { ...t, status: 'no-baseline' };
    }
    const baseline = readFileSync(t.snapshotPath);
    const fresh = readFileSync(tmpPath);
    if (baseline.equals(fresh)) {
      rmSync(tmpPath, { force: true });
      return { ...t, status: 'match' };
    }
    if (withinFloatJitter(baseline, fresh)) {
      rmSync(tmpPath, { force: true });
      return { ...t, status: 'match', tolerant: true };
    }
    return { ...t, status: 'diff', detail: describeDiff(baseline, fresh) };
  });

  const matches = results.filter((r) => r.status === 'match');
  const diffs = results.filter((r) => r.status === 'diff');
  const missing = results.filter((r) => r.status === 'no-baseline');
  const errors = results.filter((r) => r.status === 'render-error');

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`${matches.length}/${results.length} match (${elapsed}s)`);

  const tolerant = matches.filter((m) => m.tolerant);
  if (tolerant.length) {
    console.log(
      `  (${tolerant.length} matched within sub-pixel float tolerance: ${tolerant
        .map((t) => t.rel)
        .join(', ')})`
    );
  }

  if (errors.length) {
    console.error(`\n${errors.length} render error(s):`);
    for (const e of errors)
      console.error(`  - ${e.rel}: ${(e.error || '').split('\n')[0]}`);
  }
  if (missing.length) {
    console.error(
      `\n${missing.length} fixture(s) without a baseline (run with --update):`
    );
    for (const m of missing) console.error(`  - ${m.rel}`);
  }
  if (diffs.length) {
    console.error(`\n${diffs.length} fixture(s) with snapshot drift:`);
    for (const d of diffs) console.error(`  - ${d.rel}: ${d.detail}`);
    console.error(
      '\nIf the change is intentional, re-baseline with: pnpm gallery:snapshot:update'
    );
  }

  if (errors.length || missing.length || diffs.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
