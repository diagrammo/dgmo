#!/usr/bin/env node
/* eslint-disable */
/**
 * Bundle-size regression guard (deterministic — raw bytes, no timing).
 *
 * Sums the size of every published JavaScript file in the three
 * packages this repo builds — the library's dist/, standalone/dist/ and
 * cli/dist/ (all *.js + *.cjs, excluding the static map-data/ assets) — and
 * fails if the total has grown past the recorded baseline by more than
 * `budget` bytes.
 *
 * Why every package and not one entry: the library is code-split (0.47), so a
 * core regression lands in shared chunks and is re-bundled into the three
 * self-contained outputs (standalone/dist/auto.js, standalone/dist/element.js,
 * cli/dist/cli.cjs). Summing everything makes any real growth visible.
 *
 * 🔴 A new build output directory goes in OUT_DIRS. When the self-contained
 * bundles left dist/ (2026-08-06/07) this list was not updated, and the guard
 * sat 1.6 MB under a stale baseline for three months, unable to fire
 * (diagrammo/diagrammo#1772). measure() refuses a missing directory for the
 * same reason.
 *
 * 🔴 The budget is on RAW bytes, not gzip. Gzip output depends on the zlib
 * the running Node links: on 2026-12-02 the same tree gzipped to +44 KB on
 * the Mac (Node 26.7, zlib 1.2.12) and +63 KB on anchor (Node 26.12, zlib
 * 1.3.2), within 478 raw bytes of each other — so a baseline taken on one
 * machine refused every landing gated on the other (diagrammo/diagrammo#2608).
 * Raw size is what the build emits and is the same everywhere. Gzip is still
 * printed, as information only.
 *
 *   node scripts/check-bundle-size.cjs           # check (CI); exit 1 if over budget
 *   node scripts/check-bundle-size.cjs --update   # rebaseline to current sizes
 *
 * When an intended change legitimately grows the bundle (e.g. a new chart
 * type), run --update in the same PR so a human ratifies the increase.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const repo = path.resolve(__dirname, '..');
const baselinePath = path.join(repo, '.bundle-baseline.json');
const OUT_DIRS = ['dist', 'standalone/dist', 'cli/dist'].map((d) =>
  path.join(repo, d)
);

// Growth (raw bytes) allowed above the baseline before CI fails. 200 KB raw is
// the old 60 KB gzip budget at this bundle's ~3.3:1 ratio: it absorbs normal
// churn, and a whole chart type's worth of growth trips it, which is the
// intended signal to inspect + rebaseline.
const DEFAULT_BUDGET_RAW = 204800;

function gzipLen(buf) {
  return zlib.gzipSync(buf, { level: 9 }).length;
}

function fmt(bytes) {
  const sign = bytes < 0 ? '-' : '';
  const b = Math.abs(bytes);
  return `${sign}${(b / 1024).toFixed(1)} KB (${bytes.toLocaleString()} B)`;
}

/** All published JS files under dist/, excluding the static map-data assets. */
function collectJsFiles(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === 'map-data') continue;
      out = out.concat(collectJsFiles(path.join(dir, entry.name)));
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.cjs')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function measure() {
  const files = [];
  for (const dir of OUT_DIRS) {
    const rel = path.relative(repo, dir);
    if (!fs.existsSync(dir)) {
      console.error(`Missing ${rel}/; run \`pnpm build\` first.`);
      process.exit(1);
    }
    const found = collectJsFiles(dir);
    if (found.length === 0) {
      console.error(`No JS files under ${rel}/; run \`pnpm build\` first.`);
      process.exit(1);
    }
    files.push(...found);
  }
  let rawTotal = 0;
  let gzipTotal = 0;
  const per = [];
  for (const f of files) {
    const buf = fs.readFileSync(f);
    const gz = gzipLen(buf);
    rawTotal += buf.length;
    gzipTotal += gz;
    per.push({ name: path.relative(repo, f), raw: buf.length, gzip: gz });
  }
  per.sort((a, b) => b.gzip - a.gzip);
  return { fileCount: files.length, rawTotal, gzipTotal, per };
}

function main() {
  const update = process.argv.includes('--update');
  const m = measure();

  console.log(
    `Bundle: ${m.fileCount} JS files, raw ${fmt(m.rawTotal)}, gzip ${fmt(
      m.gzipTotal
    )}`
  );
  console.log('Largest (gzip):');
  for (const e of m.per.slice(0, 6)) {
    console.log(`  ${e.name.padEnd(28)} ${fmt(e.gzip)}`);
  }

  if (update) {
    const baseline = {
      totalGzip: m.gzipTotal,
      totalRaw: m.rawTotal,
      fileCount: m.fileCount,
      budgetRaw: DEFAULT_BUDGET_RAW,
      measuredAt: new Date().toISOString().slice(0, 10),
      notes:
        'Budget is on totalRaw: bytes over {dist,standalone/dist,cli/dist}/**/*.{js,cjs} except map-data/. ' +
        'totalGzip (level 9) is information only: it varies with the machine zlib. ' +
        'Regenerate with `pnpm check:size:update` after an intended size change.',
    };
    fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
    console.log(`\nRebaselined → ${path.relative(repo, baselinePath)}`);
    console.log(
      `  totalRaw=${fmt(m.rawTotal)} budgetRaw=${fmt(DEFAULT_BUDGET_RAW)}`
    );
    return;
  }

  if (!fs.existsSync(baselinePath)) {
    console.error(
      `\nMissing ${path.relative(repo, baselinePath)} — run ` +
        '`pnpm check:size:update` to create it.'
    );
    process.exit(1);
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const budget = baseline.budgetRaw ?? DEFAULT_BUDGET_RAW;
  const delta = m.rawTotal - baseline.totalRaw;

  console.log(
    `\nBaseline raw ${fmt(baseline.totalRaw)} (measured ${
      baseline.measuredAt ?? '?'
    })`
  );
  console.log(
    `Delta raw ${delta >= 0 ? '+' : ''}${fmt(delta)} | budget ${fmt(budget)}`
  );

  if (delta > budget) {
    console.error(
      `\n✖ Bundle-size budget exceeded: +${fmt(delta)} > budget ${fmt(
        budget
      )}.\n  If this growth is intended, run \`pnpm check:size:update\` and commit ` +
        'the new .bundle-baseline.json in the same change.'
    );
    process.exit(1);
  }
  // A large shrink means the baseline is stale — nudge, don't fail.
  if (delta < -budget) {
    console.log(
      `\n✓ Within budget. (Bundle shrank ${fmt(
        -delta
      )} below baseline — consider \`pnpm check:size:update\` to tighten it.)`
    );
    return;
  }
  console.log('\n✓ Bundle size within budget.');
}

main();
