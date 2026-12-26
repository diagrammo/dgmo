// @vitest-environment node
import {
  existsSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';

// diagrammo/diagrammo#2506 — the CLI wrote an error card and exited 0 for a
// cycle with no nodes and a `bar` + `mirror` with no series. An error card is
// a failure a script must see.

const REPO = resolve(__dirname, '..');
let dir: string;
let cli: string;

beforeAll(async () => {
  dir = mkdtempSync(join(REPO, 'node_modules', '.cli-error-exit-test-'));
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
  // The bundle looks for map data at `./data` beside itself
  // (src/map/load-data.ts CANDIDATE_DIRS); the map case below needs it.
  symlinkSync(join(REPO, 'src', 'map', 'data'), join(dir, 'data'));
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (name: string, source: string) => {
  const input = join(dir, `${name}.dgmo`);
  const output = join(dir, `${name}.svg`);
  writeFileSync(input, source);
  const r = spawnSync(process.execPath, [cli, input, '-o', output], {
    cwd: dir,
    encoding: 'utf-8',
  });
  return { ...r, output };
};

describe('CLI exit code on an error card', () => {
  it.each([
    ['cycle', 'cycle\n'],
    ['bar-mirror', 'bar\nmirror\n'],
  ])('%s: writes the card and exits 1', (name, source) => {
    const r = run(name, source);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/✖ /);
    expect(r.stderr).not.toMatch(/nothing reported why/);
    expect(existsSync(r.output)).toBe(true);
  });

  it('a valid bar exits 0', () => {
    const r = run('valid-bar', 'bar\nA 1\nB 2\n');
    expect(r.status).toBe(0);
  });

  it.each(['bar', 'histogram', 'scatter', 'heatmap'])(
    'empty %s: one empty-body message, no fallback line',
    (type) => {
      const r = run(`empty-${type}`, `${type}\n`);
      expect(r.status).toBe(1);
      expect(r.stderr).not.toMatch(/nothing reported why/);
      expect(r.stderr).not.toMatch(/No content after chart type/);
      expect(r.stderr.match(/Line 1: No /g)).toHaveLength(1);
    }
  );
});

// diagrammo/diagrammo#3209 — a file with warnings rendered and exited 0, so CI
// read a typo as a clean diagram. Warnings now exit 2; the image is still written.
describe('CLI exit code on warnings', () => {
  it('a stray line: prints the warning, writes the image, exits 2', () => {
    const r = run('stray-line', 'bar\nA 1\nB 2\nextremes\n');
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(
      /⚠ Line 4: "extremes" is not a statistics overlay/
    );
    expect(existsSync(r.output)).toBe(true);
  });

  it('a junk line on a bar is an error: exits 1 (#3420)', () => {
    const r = run('junk-line', 'bar\nA 1\nB 2\nthis is junk line\n');
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(
      /Line 4: Line not understood: "this is junk line"/
    );
  });

  it('--json lists the warnings and still exits 2', () => {
    const input = join(dir, 'stray-json.dgmo');
    writeFileSync(input, 'bar\nA 1\nB 2\nextremes\n');
    const r = spawnSync(
      process.execPath,
      [cli, input, '--json', '-o', join(dir, 'stray-json.svg')],
      { cwd: dir, encoding: 'utf-8' }
    );
    expect(r.status).toBe(2);
    const out = JSON.parse(r.stdout) as {
      success: boolean;
      warnings: string[];
    };
    expect(out.success).toBe(true);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toMatch(
      /^Line 4: "extremes" is not a statistics overlay/
    );
  });

  it('a render-pass warning (an ambiguous place) is printed once and exits 2', () => {
    const r = run(
      'ambiguous-place',
      'map Caribbean\n\nroute Miami\n  ~> Kingston\n'
    );
    expect(r.status).toBe(2);
    expect(r.stderr.match(/"Kingston" is ambiguous/g)).toHaveLength(1);
  });
});

// diagrammo/diagrammo#3209 — `dgmo validate <file...>` checks without
// rendering, with render's exit codes.
describe('dgmo validate', () => {
  const validate = (files: Record<string, string>, extra: string[] = []) => {
    const paths = Object.entries(files).map(([name, source]) => {
      const p = join(dir, `${name}.dgmo`);
      writeFileSync(p, source);
      return p;
    });
    return spawnSync(process.execPath, [cli, 'validate', ...paths, ...extra], {
      cwd: dir,
      encoding: 'utf-8',
    });
  };

  it('a clean file exits 0 and writes nothing', () => {
    const r = validate({ 'v-clean': 'bar\nA 1\nB 2\n' });
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/Checked 1 file: 0 errors, 0 warnings/);
    expect(existsSync(join(dir, 'v-clean.png'))).toBe(false);
  });

  it('warnings only: exits 2, each line names its file', () => {
    const r = validate({ 'v-warn': 'bar\nA 1\nB 2\nextremes\n' });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(
      /v-warn\.dgmo: ⚠ Line 4: "extremes" is not a statistics overlay/
    );
  });

  it('any error among several files exits 1; an unreadable file is an error', () => {
    const r = validate({ 'v-ok': 'bar\nA 1\n', 'v-err': 'cycle\n' }, [
      join(dir, 'missing.dgmo'),
    ]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/v-err\.dgmo: ✖ Line 1:/);
    expect(r.stderr).toMatch(/missing\.dgmo: ✖ Cannot read/);
    expect(r.stderr).toMatch(/Checked 3 files: 2 errors, 0 warnings/);
  });

  it('resolves map places, as the app does', () => {
    const r = validate({
      'v-map': 'map Caribbean\n\nroute Miami\n  ~> Kingston\n',
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/"Kingston" is ambiguous/);
  });

  it('--json reports per file and in total', () => {
    const r = validate(
      { 'v-j1': 'cycle\n', 'v-j2': 'bar\nA 1\nB 2\nextremes\n' },
      ['--json']
    );
    expect(r.status).toBe(1);
    const out = JSON.parse(r.stdout) as {
      files: { chartType: string; errors: string[]; warnings: string[] }[];
      errors: number;
      warnings: number;
    };
    expect(out.errors).toBe(1);
    expect(out.warnings).toBe(1);
    expect(out.files.map((f) => f.chartType)).toEqual(['cycle', 'bar']);
  });

  it('--json gives each diagnostic its code and hint (#3427)', () => {
    const r = validate({ 'v-j3': 'org\nJane\ntag Zone\n  North blue\n' }, [
      '--json',
    ]);
    const out = JSON.parse(r.stdout) as {
      files: {
        diagnostics: {
          line: number;
          severity: string;
          code?: string;
          hint?: string;
        }[];
      }[];
    };
    const d = out.files[0]!.diagnostics.find(
      (x) => x.code === 'E_TAG_DECLARED_AFTER_CONTENT'
    );
    expect(d).toMatchObject({ line: 3, severity: 'error' });
    expect(d?.hint).toMatch(/top of the diagram/);
  });
});
