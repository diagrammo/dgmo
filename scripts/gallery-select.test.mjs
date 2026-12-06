// select() decides which gallery fixtures a push redraws (diagrammo/diagrammo#2745).
// Run: node --test scripts/gallery-select.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  readChartDirs,
  readDrawn,
  readFixtures,
  readImporters,
  select,
} from './gallery-select.mjs';

// src/map/parser.ts ← src/map/export.ts ← src/d3.ts (dispatch root)
// src/graph/layout.ts ← src/c4/layout.ts (c4 borrows graph's layout)
// src/utils/text.ts ← src/map/parser.ts  (shared code)
// src/pert/parse.ts ← src/utils/helper.ts (a chart file reached by shared code)
const importers = new Map([
  ['src/map/parser.ts', new Set(['src/map/export.ts'])],
  ['src/map/export.ts', new Set(['src/d3.ts'])],
  ['src/graph/layout.ts', new Set(['src/graph/export.ts', 'src/c4/layout.ts'])],
  ['src/c4/layout.ts', new Set(['src/c4/export.ts'])],
  ['src/utils/text.ts', new Set(['src/map/parser.ts'])],
  ['src/pert/parse.ts', new Set(['src/utils/helper.ts'])],
  ['src/d3.ts', new Set(['src/cli.ts'])],
]);
const dirOf = new Map([
  ['map', 'map'],
  ['flowchart', 'graph'],
  ['state', 'graph'],
  ['c4', 'c4'],
  ['pert', 'pert'],
]);
const fixtures = [
  { rel: 'map-world.dgmo', type: 'map' },
  { rel: 'flowchart.dgmo', type: 'flowchart' },
  { rel: 'state.dgmo', type: 'state' },
  { rel: 'c4.dgmo', type: 'c4' },
  { rel: 'pert.dgmo', type: 'pert' },
  { rel: 'mystery.dgmo', type: 'mystery' },
];
const pick = (changed, drawn) =>
  select(changed, importers, dirOf, fixtures, drawn);

test('a one-chart change draws that chart and the fixtures no directory claims', () => {
  assert.deepEqual(pick(['src/map/parser.ts']).fixtures, [
    'map-world.dgmo',
    'mystery.dgmo',
  ]);
});

test('a dispatch root importing the file does not widen the selection', () => {
  assert.equal(pick(['src/map/export.ts']).mode, 'some');
});

test('a chart directory imported by another draws both', () => {
  assert.deepEqual(pick(['src/graph/layout.ts']).fixtures, [
    'flowchart.dgmo',
    'state.dgmo',
    'c4.dgmo',
    'mystery.dgmo',
  ]);
});

test('shared code draws everything', () => {
  assert.equal(pick(['src/utils/text.ts']).mode, 'all');
  assert.equal(pick(['src/chart.ts']).mode, 'all');
});

test('a chart file reached by shared code draws everything', () => {
  const r = pick(['src/pert/parse.ts']);
  assert.equal(r.mode, 'all');
  assert.match(r.reason, /src\/utils\/helper\.ts/);
});

test('an importer the CLI never reaches is not followed', () => {
  const drawn = new Set(['src/cli.ts', 'src/d3.ts', 'src/pert/parse.ts']);
  assert.deepEqual(pick(['src/pert/parse.ts'], drawn).fixtures, [
    'pert.dgmo',
    'mystery.dgmo',
  ]);
});

test('a source file the CLI never reaches draws nothing it names', () => {
  const drawn = new Set(['src/cli.ts']);
  assert.deepEqual(pick(['src/utils/text.ts'], drawn).fixtures, [
    'mystery.dgmo',
  ]);
});

test('a changed fixture or snapshot draws that fixture', () => {
  assert.deepEqual(
    pick(['gallery/fixtures/pert.dgmo', 'gallery/snapshots/c4.svg']).fixtures,
    ['c4.dgmo', 'pert.dgmo', 'mystery.dgmo']
  );
});

test('docs, tests and the changelog draw no chart', () => {
  const r = pick([
    'README.md',
    'src/map/CLAUDE.md',
    'tests/map.test.ts',
    'docs/language-reference.md',
    'changelog.d/2745-gate.md',
    'scripts/gallery-select.test.mjs',
  ]);
  assert.deepEqual(r.fixtures, ['mystery.dgmo']);
});

test('anything else outside src/ draws everything', () => {
  for (const f of [
    'package.json',
    'pnpm-lock.yaml',
    'fonts/Inter.ttf',
    'scripts/build-fonts.mjs',
  ])
    assert.equal(pick([f]).mode, 'all', f);
});

// Against the real repository: a keyword that maps to no directory is drawn on every push, so a
// new chart type that d3.ts names under another directory must not slip through silently.
const root = fileURLToPath(new URL('..', import.meta.url));

test('every gallery fixture maps to a chart directory', () => {
  const real = readFixtures(root);
  const dirs = readChartDirs(root, new Set(real.map((f) => f.type)));
  const unmapped = real.filter((f) => !dirs.has(f.type)).map((f) => f.rel);
  assert.deepEqual(unmapped, []);
  assert.equal(dirs.get('flowchart'), 'graph');
  assert.equal(dirs.get('bar'), 'charts-d3');
});

test('the import graph reaches the chart directories from the CLI', () => {
  const imp = readImporters(root);
  const drawn = readDrawn(imp);
  for (const f of [
    'src/render.ts',
    'src/d3.ts',
    'src/map/export.ts',
    'src/graph/export.ts',
  ])
    assert.ok(drawn.has(f), f);
});
