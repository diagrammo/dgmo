// Clone ratchet (#3135). `.jscpd.json` only fails above 5 percent duplicated
// lines, so a 40-line copy slips past it. This runs jscpd at a size that
// catches a copied function (30 lines, 200 tokens) and fails when the number
// of clones differs from MAX_CLONES. The number only goes down: after a fix,
// lower it to what the report says.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MAX_CLONES = 12;
export const MIN_LINES = 30;
export const MIN_TOKENS = 200;

export function checkClones(report, max = MAX_CLONES) {
  const duplicates = report?.duplicates;
  if (!Array.isArray(duplicates)) {
    throw new TypeError('jscpd report has no `duplicates` array');
  }
  const found = duplicates.map(
    (d) =>
      `${d.lines} lines: ${d.firstFile.name}:${d.firstFile.startLoc.line}-${d.firstFile.endLoc.line}` +
      ` and ${d.secondFile.name}:${d.secondFile.startLoc.line}-${d.secondFile.endLoc.line}`
  );
  return {
    count: found.length,
    found,
    tooMany: found.length > max,
    tooFew: found.length < max,
  };
}

function runJscpd() {
  const out = mkdtempSync(join(tmpdir(), 'check-clones-'));
  try {
    execFileSync(
      'pnpm',
      [
        'exec',
        'jscpd',
        './src',
        '--min-lines',
        String(MIN_LINES),
        '--min-tokens',
        String(MIN_TOKENS),
        '--reporters',
        'json',
        '--output',
        out,
      ],
      { stdio: ['ignore', 'ignore', 'inherit'] }
    );
    return JSON.parse(readFileSync(join(out, 'jscpd-report.json'), 'utf8'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

function main() {
  const { count, found, tooMany, tooFew } = checkClones(runJscpd());

  if (tooMany) {
    console.error(
      `${count} clones of ${MIN_LINES}+ lines, the limit is ${MAX_CLONES}. Extract the new copy into one function:`
    );
    for (const line of found) console.error(`  ${line}`);
    process.exitCode = 1;
    return;
  }
  if (tooFew) {
    console.error(
      `${count} clones, fewer than the recorded ${MAX_CLONES}. Lower MAX_CLONES in scripts/check-clones.mjs to ${count}.`
    );
    process.exitCode = 1;
    return;
  }
  console.log(`${count} clones of ${MIN_LINES}+ lines (limit ${MAX_CLONES})`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
