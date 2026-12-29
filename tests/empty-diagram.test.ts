// @vitest-environment node
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';
import { parseDgmo } from '../src/dgmo-router';
import { chartTypes } from '../src/chart-types';

// diagrammo/diagrammo#2505 — a file with only its chart-type line behaved three
// ways: exit 1 with "nothing reported why", a blank PNG with exit 0, or an
// error card with exit 0. Now every chart type reports one E_EMPTY_DIAGRAM
// error, draws the error card, and the CLI exits 1.

// A one-line file is the whole diagram for these two (dgmo-router.ts).
const EXEMPT = new Set(['live-link', 'whiteboard']);
const TYPES = chartTypes.map((c) => c.id).filter((id) => !EXEMPT.has(id));

describe('empty diagram — parse', () => {
  it.each(TYPES)('%s reports exactly one E_EMPTY_DIAGRAM error', (type) => {
    const errors = parseDgmo(type).diagnostics.filter(
      (d) => d.severity === 'error'
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe('E_EMPTY_DIAGRAM');
    expect(errors[0]!.line).toBe(1);
  });

  it("keeps the chart's own wording for what is missing", () => {
    const [err] = parseDgmo('sankey').diagnostics;
    expect(err!.message).toMatch(/No links found/);
  });

  it('comments and blank lines still count as empty', () => {
    const codes = parseDgmo('bar\n\n// nothing yet\n').diagnostics.map(
      (d) => d.code
    );
    expect(codes).toEqual(['E_EMPTY_DIAGRAM']);
  });

  it('a # line is content, not a comment (§1.2, #3503)', () => {
    const codes = parseDgmo('bar\n\n# todo\n').diagnostics.map((d) => d.code);
    expect(codes).toEqual(['E_UNRECOGNIZED_LINE']);
  });

  it('PERT still reads a # line as a comment', () => {
    const codes = parseDgmo('pert\n# todo\n').diagnostics.map((d) => d.code);
    expect(codes).toContain('E_EMPTY_DIAGRAM');
  });

  it.each([...EXEMPT])('%s header-only is not an empty diagram', (type) => {
    const codes = parseDgmo(type).diagnostics.map((d) => d.code);
    expect(codes).not.toContain('E_EMPTY_DIAGRAM');
  });

  it('a diagram with content is not empty', () => {
    const codes = parseDgmo('bar\nA 1\nB 2').diagnostics.map((d) => d.code);
    expect(codes).not.toContain('E_EMPTY_DIAGRAM');
  });
});

// CI runs `pnpm test` before `pnpm build`, so this bundles `src/cli.ts` itself.
const REPO = resolve(__dirname, '..');
let dir: string;
let cli: string;

beforeAll(async () => {
  dir = mkdtempSync(join(REPO, 'node_modules', '.cli-empty-test-'));
  cli = join(dir, 'cli.cjs');
  await build({
    entryPoints: [join(REPO, 'src', 'cli.ts')],
    outfile: cli,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['@resvg/resvg-js', 'jsdom'],
    logLevel: 'silent',
  });
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('empty diagram — CLI', () => {
  // One type from each of the three old behaviours.
  it.each(['bar', 'sankey', 'class'])(
    '%s writes the error card, says why on stderr, and exits 1',
    (type) => {
      const input = join(dir, `${type}.dgmo`);
      const output = join(dir, `${type}.svg`);
      writeFileSync(input, `${type}\n`);
      const run = spawnSync(process.execPath, [cli, input, '-o', output], {
        cwd: dir,
        encoding: 'utf-8',
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toMatch(/✖ Line 1: No /);
      expect(run.stderr).not.toMatch(/nothing reported why/);
      expect(existsSync(output)).toBe(true);
    }
  );
});
