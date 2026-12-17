import js from '@eslint/js';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const localPlugin = require('./eslint-plugin-local');

export default tseslint.config(
  {
    ignores: [
      'dist',
      'scripts',
      'test-fixtures',
      'eslint-plugin-local',
      'gallery',
      'api-baseline',
      'playground',
    ],
  },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
    ],
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
      // Every site converted or kept as `||` with a reasoned disable where an
      // empty string or 0 must still take the fallback (#1117); now an error
      // so none return.
      '@typescript-eslint/prefer-nullish-coalescing': 'error',
      // Every site converted (#1057); now an error so none return.
      '@typescript-eslint/prefer-optional-chain': 'error',
      // Every inline import() type converted to `import type` (#993); now an
      // error so none return.
      '@typescript-eslint/consistent-type-imports': 'error',
      // Measured at zero hits and turned on as a ratchet (#992): an object
      // interpolated as `[object Object]`, string eval, a non-string in a
      // template literal.
      '@typescript-eslint/no-base-to-string': 'error',
      '@typescript-eslint/no-implied-eval': 'error',
      '@typescript-eslint/restrict-template-expressions': 'error',
      // Every site removed by its autofix (#1393); now an error so none return.
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      // Errors since #3136. Two overrides below turn them off: the diagnostics
      // files for good, and a shrink-only list of files not yet typed.
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      // Every site typed (#1530); now an error so none return.
      '@typescript-eslint/no-unsafe-argument': 'error',
    },
  },
  security.configs.recommended,
  {
    rules: {
      'security/detect-object-injection': 'off',
      // Parser regexes process local diagram markup, not untrusted network input
      'security/detect-unsafe-regex': 'off',
      // Parser builds regexes from known strings, not user-supplied patterns
      'security/detect-non-literal-regexp': 'off',
      // String comparisons in parsers are not timing-sensitive
      'security/detect-possible-timing-attacks': 'off',
      // CLI and tests read files from known paths
      'security/detect-non-literal-fs-filename': 'off',
    },
  },
  // Permanent: `DiagnosticMessageParams` is `any` on purpose (src/diagnostics.ts),
  // so message builders can read `p.name` without a cast. Every site in these
  // files is that one type.
  {
    files: [
      'src/**/diagnostics.ts',
      'src/**/*-diagnostics.ts',
      'src/diagnostics-registry.ts',
    ],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
  // Shrink-only (#3136): files not yet typed. Type the value where it enters,
  // then delete the file from this list. Never add a file. The list must name
  // exactly the files that still report, no extra and no missing.
  {
    files: [
      'src/annotations/note-ticks.ts',
      'src/annotations/notes.ts',
      'src/boxes-and-lines/layout.ts',
      'src/charts-d3/alluvial-parse.ts',
      'src/charts-d3/bar-limits.ts',
      'src/charts-d3/boxplot-parse.ts',
      'src/charts-d3/date-axis.ts',
      'src/charts-d3/function-limits.ts',
      'src/charts-d3/funnel-limits.ts',
      'src/charts-d3/heatmap-limits.ts',
      'src/charts-d3/histogram-parse.ts',
      'src/charts-d3/pie-limits.ts',
      'src/charts-d3/polar-limits.ts',
      'src/charts-d3/sankey-limits.ts',
      'src/charts-d3/sankey.ts',
      'src/cli.ts',
      'src/cycle/limits.ts',
      'src/event-line/parser.ts',
      'src/gantt/limits.ts',
      'src/goal/limits.ts',
      'src/infra/layout.ts',
      'src/infra/limits.ts',
      'src/journey-map/limits.ts',
      'src/mindmap/limits.ts',
      'src/org/layout.ts',
      'src/org/limits.ts',
      'src/overlays/parse.ts',
      'src/pert/monte-carlo.ts',
      'src/sequence/renderer.ts',
      'src/sharing.ts',
      'src/slope/limits.ts',
      'src/swimlane/layout.ts',
      'src/tech-radar/limits.ts',
      'src/utils/axis-format.ts',
      'src/utils/axis-spec.ts',
      'src/utils/borrowed-arrows.ts',
      'src/utils/now-marker.ts',
      'src/utils/number-format.ts',
      'src/wireframe/layout.ts',
      'src/wireframe/limits.ts',
    ],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
  // Bench and debug scripts print their results on purpose (#1058).
  {
    files: ['tests/*-bench.ts', 'tests/__debug-*.ts'],
    rules: { 'no-console': 'off' },
  },
  // Disable type-checked linting for files outside tsconfig
  {
    files: ['**/*.config.ts', 'tests/**/*.ts'],
    ...tseslint.configs.disableTypeChecked,
  },
  // Universal Name Handling guardrail — see eslint-plugin-local/rules/.
  // Phase B migrated every parser insertion site through normalizeName /
  // getOrCreateName; the rule is now an error so future insertions can't
  // silently re-introduce phantom-entity bugs.
  {
    files: ['src/**/*.ts'],
    plugins: { 'name-normalize': localPlugin },
    rules: { 'name-normalize/required-at-insertion': 'error' },
  }
);
