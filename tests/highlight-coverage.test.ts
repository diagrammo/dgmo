/**
 * Highlight anti-drift guard — coverage spine (Phase 1b, Design A).
 *
 * The conformance harness (highlight-conformance.test.ts) only asserts
 * hand-picked (text, role) pairs. This file closes two gaps it leaves open:
 *
 *  1. **Parser-authority diff (R1).** Each parser's *exported* vocabulary Set
 *     (the real authority — `keywords.ts` is a hand-typed duplicate) must be
 *     covered by the editor keyword sets: a bare token in a specializer-read
 *     Set, a colon `key: value` token in `ATTRIBUTE_KEYS`. A token the parser
 *     accepts but the editor sets don't cover would silently fail to
 *     highlight — this test names it. Derives from the parser Sets, never from
 *     `keywords.ts` itself (would be circular).
 *
 *  2. **Rendered-role spine (R2).** Set membership doesn't prove a token
 *     actually highlights — the tokenizer may split it, or a post-pass may
 *     demote it. These cases run real source lines through `highlightDgmo()`
 *     and assert the *emitted* role, so the T1 infra recategorization and the
 *     keyword wiring can't silently regress (AC7).
 */
import { describe, expect, it } from 'vitest';

import {
  CHART_TYPES,
  DIRECTIVE_KEYWORDS,
  CONTROL_KEYWORDS,
  STATUS_KEYWORDS,
  MODIFIER_KEYWORDS,
  TAG_KEYWORD,
} from '../src/editor/keywords';
import { ATTRIBUTE_KEYS, highlightDgmo } from '../src/editor/highlight-api';
import {
  REGISTRY_DIRECTIVE_TOKENS,
  REGISTRY_CONTROL_TOKENS,
  REGISTRY_COLON_KEY_TOKENS,
  REGISTRY_NON_HIGHLIGHT_TOKENS,
} from '../src/directives-registry';
import { COMPLETION_REGISTRY } from '../src/completion-registry';
import { ALL_REGISTRY_TOKENS } from '../src/directives-registry';
import { GANTT_KNOWN_OPTIONS, GANTT_KNOWN_BOOLEANS } from '../src/gantt/parser';
import { MAP_DIRECTIVE_SET } from '../src/map/parser';
import { INFRA_TOP_LEVEL_OPTIONS } from '../src/infra/parser';
import { INFRA_BEHAVIOR_KEYS, EDGE_ONLY_KEYS } from '../src/infra/types';

// ============================================================
// Coverage sets derived from the editor keyword sets
// ============================================================

/** Tokens the Lezer specializer (tokens.ts) reclassifies into keyword nodes. */
const SPECIALIZER_BARE = new Set<string>([
  ...CHART_TYPES,
  TAG_KEYWORD,
  ...DIRECTIVE_KEYWORDS,
  ...CONTROL_KEYWORDS,
  ...STATUS_KEYWORDS,
  ...MODIFIER_KEYWORDS,
]);

/**
 * Tokens intentionally NOT highlighted even though a parser accepts them.
 * Each entry is a deliberate, reviewed exclusion (capped — keep it tiny):
 *   - `dependencies`: a gantt boolean that is ON by default, so it is almost
 *     never written bare (authors write `no-dependencies` to turn it OFF, and
 *     THAT highlights). The bare word collides with common English, and the
 *     specializer is context-free (would highlight it in every chart type), so
 *     it stays plain. See keywords.ts STATUS_KEYWORDS comment for the same
 *     prose-collision rationale applied to `new`/`up`/`down`.
 */
const INTENTIONAL_NON_HIGHLIGHT = new Set<string>(['dependencies']);

// ============================================================
// 1. Parser-authority diff (R1)
// ============================================================

interface VocabSource {
  /** Human label for failure messages. */
  name: string;
  tokens: Iterable<string>;
  /** How the token appears in source — gates which coverage set applies. */
  kind: 'bare' | 'colon' | 'either';
}

const PARSER_VOCAB: VocabSource[] = [
  { name: 'gantt KNOWN_OPTIONS', tokens: GANTT_KNOWN_OPTIONS, kind: 'bare' },
  { name: 'gantt KNOWN_BOOLEANS', tokens: GANTT_KNOWN_BOOLEANS, kind: 'bare' },
  { name: 'map DIRECTIVE_SET', tokens: MAP_DIRECTIVE_SET, kind: 'bare' },
  {
    name: 'infra TOP_LEVEL_OPTIONS',
    tokens: INFRA_TOP_LEVEL_OPTIONS,
    kind: 'bare',
  },
  // Behavior + edge keys appear as colon `key: value` node properties, EXCEPT
  // the three slo-* keys which are also bare top-level options (dual-use) —
  // `either` lets them satisfy coverage via the specializer set.
  {
    name: 'infra INFRA_BEHAVIOR_KEYS',
    tokens: INFRA_BEHAVIOR_KEYS,
    kind: 'either',
  },
  { name: 'infra EDGE_ONLY_KEYS', tokens: EDGE_ONLY_KEYS, kind: 'colon' },
];

function isCovered(token: string, kind: VocabSource['kind']): boolean {
  if (INTENTIONAL_NON_HIGHLIGHT.has(token)) return true;
  const bare = SPECIALIZER_BARE.has(token);
  const colon = ATTRIBUTE_KEYS.has(token);
  if (kind === 'bare') return bare;
  if (kind === 'colon') return colon;
  return bare || colon;
}

describe('highlight coverage — parser-authority diff (R1)', () => {
  for (const src of PARSER_VOCAB) {
    for (const token of src.tokens) {
      it(`${src.name}: '${token}' is covered by the editor keyword sets`, () => {
        expect(
          isCovered(token, src.kind),
          `Parser '${src.name}' accepts '${token}' but no editor keyword set covers it ` +
            `(${src.kind === 'colon' ? 'expected in ATTRIBUTE_KEYS' : src.kind === 'bare' ? 'expected in a specializer-read Set' : 'expected in a specializer-read Set OR ATTRIBUTE_KEYS'}). ` +
            `Add it to dgmo/src/editor/keywords.ts or highlight-api.ts ATTRIBUTE_KEYS, ` +
            `or add it to INTENTIONAL_NON_HIGHLIGHT with a documented reason.`
        ).toBe(true);
      });
    }
  }
});

// ============================================================
// 2. Rendered-role spine (R2) — infra recategorization can't regress
// ============================================================

/** Find the role the highlighter actually emits for the nth `text` token. */
function roleOf(source: string, text: string, nth = 1): string | undefined {
  const matches = highlightDgmo(source).filter((t) => t.text === text);
  return matches[nth - 1]?.role;
}

describe('highlight coverage — rendered role (R2)', () => {
  // The 17 keys moved out of DIRECTIVE_KEYWORDS render as propertyName in
  // their colon form (the T1 fix). Render each under a real infra node.
  const MOVED_BEHAVIOR_KEYS = [
    'latency-ms',
    'uptime',
    'instances',
    'max-rps',
    'cache-hit',
    'firewall-block',
    'ratelimit-rps',
    'buffer',
    'drain-rate',
    'retention-hours',
    'partitions',
    'concurrency',
    'duration-ms',
    'cold-start-ms',
    'cb-error-threshold',
    'cb-latency-threshold-ms',
    'timeout-ms',
    'retries',
  ];

  for (const key of MOVED_BEHAVIOR_KEYS) {
    it(`infra '${key}: …' renders as propertyName, not keyword`, () => {
      const source = `infra\nAPI\n  ${key}: 1\n`;
      expect(roleOf(source, key)).toBe('propertyName');
    });
  }

  it(`infra edge 'rps: …' renders as propertyName`, () => {
    expect(roleOf('infra\nedge\n  rps: 10000\n', 'rps')).toBe('propertyName');
  });

  it('infra top-level SLO option renders as keyword (bare form kept)', () => {
    expect(roleOf('infra\nslo-availability 0.999\n', 'slo-availability')).toBe(
      'keyword'
    );
  });

  it('stale `mode` is gone — renders as a plain identifier', () => {
    expect(roleOf('flowchart\nmode -> A\n', 'mode')).toBe('default');
  });
});

// ============================================================
// 3. Negative / collision (R3, T10)
// ============================================================

// ============================================================
// 4. Registry wiring (Design B, single-source) — T14 analog
// ============================================================
//
// directives-registry.ts is the single source consumed by both the parsers
// (which derive their membership Sets) and the editor keyword sets (which
// spread its contributions). These assertions guard that the spread wiring
// stays intact — remove a `...REGISTRY_*` spread and this fails, the
// direct-import equivalent of a regen-diff.

// Full inventory snapshot — the specializer keyword sets are now spread
// entirely from the registry. This pins their EXACT contents so the relocation
// (and any future registry edit) cannot silently add or drop a token without a
// visible diff here, even for chart types whose conformance fixtures don't
// assert every token.
const INVENTORY = {
  DIRECTIVE: [
    'abstract',
    'accent',
    'activations',
    'active-tag',
    'actual',
    'align',
    'analog',
    'animate',
    'aspect',
    'autonumber',
    'band',
    'bands',
    'bin-start',
    'bin-width',
    'bins',
    'bottom-left',
    'bottom-right',
    'center',
    'circle-nodes',
    'collapse-notes',
    'color',
    'color-by',
    'color-by-depth',
    'colored',
    'columns',
    'compact',
    'components',
    'connector',
    'contact-mecard',
    'containers',
    'counterclockwise',
    'critical-path',
    'date-order',
    'days',
    'default-confidence',
    'default-latency-ms',
    'default-rps',
    'default-uptime',
    'deployment',
    'dim',
    'direction',
    'direction-lr',
    'direction-tb',
    'empty',
    'end-date',
    'enum',
    'era',
    'extends',
    'facet',
    'facet-free-y',
    'fill',
    'fill-between',
    'fill-outline',
    'fill-solid',
    'fill-tint',
    'flow-width',
    'focus',
    'footer-align',
    'footnote',
    'format',
    'from',
    'gap',
    'gauge',
    'generations',
    'heat',
    'hide',
    'higher-better',
    'highlight',
    'hole',
    'holiday',
    'horizontal',
    'hours',
    'icicle',
    'implements',
    'import',
    'interface',
    'inverted',
    'join-gaps',
    'labels',
    'lane',
    'lane-by',
    'layout',
    'legend-align',
    'legend-box',
    'legend-inline',
    'legend-pill',
    'level',
    'locale',
    'lollipop',
    'lower-better',
    'maps-apple',
    'maps-google',
    'marker',
    'marks',
    'max',
    'mean',
    'median',
    'mirror',
    'months-per-row',
    'moving-average',
    'no-activations',
    'no-auto-color',
    'no-auto-y',
    'no-axes',
    'no-blip-legend',
    'no-box',
    'no-center-total',
    'no-cities',
    'no-cluster-pois',
    'no-coastline',
    'no-colorize',
    'no-connectors',
    'no-context',
    'no-context-labels',
    'no-current-year',
    'no-daggers',
    'no-dependencies',
    'no-details',
    'no-extremes',
    'no-head',
    'no-headers',
    'no-labels',
    'no-lanes',
    'no-legend',
    'no-name',
    'no-note-tint',
    'no-notes',
    'no-percent',
    'no-poi-labels',
    'no-region-heat-value',
    'no-region-labels',
    'no-relief',
    'no-ribbon',
    'no-ribbon-labels',
    'no-scale',
    'no-semantic-colors',
    'no-summary',
    'no-sun',
    'no-tint-items',
    'no-title',
    'no-value',
    'no-visual',
    'node-detail',
    'notation',
    'now',
    'now-marker',
    'order',
    'orientation',
    'orientation-horizontal',
    'orientation-vertical',
    'other-below',
    'pareto',
    'percent',
    'period',
    'persona',
    'poi',
    'poi-size',
    'points',
    'pool',
    'projected',
    'proportional',
    'radial',
    'rank',
    'region-heat',
    'rings',
    'roles',
    'rotate',
    'rounds',
    'route',
    'rows',
    'same-rank',
    'scale',
    'scrubber-trials',
    'seed',
    'series',
    'shapes',
    'shared-scale',
    'show-sub-node-count',
    'size',
    'size-label',
    'slo-availability',
    'slo-p90-latency-ms',
    'slo-warning-margin',
    'sort',
    'sprint-length',
    'sprint-number',
    'sprint-start',
    'stacked',
    'start',
    'start-date',
    'step-before',
    'sub-node-label',
    'subtitle',
    'subtitle-align',
    'sunburst',
    'tags',
    'target',
    'technology',
    'thermometer',
    'time-24',
    'time-unit',
    'title-align',
    'top-left',
    'top-right',
    'trend',
    'trials',
    'tz',
    'unit',
    'url',
    'values',
    'waffle',
    'week-start',
    'widths',
    'word-size',
    'workweek',
    'x-axis',
    'x-labels',
    'y-axis',
    'y-labels',
    'y-right-axis',
    'year',
  ],
  CONTROL: [
    'access-point',
    'alert',
    'arrow',
    'beats',
    'chart',
    'cloud',
    'contact',
    'criteria',
    'demographic',
    'economic',
    'ellipse',
    'else',
    'environmental',
    'ethical',
    'event',
    'firewall',
    'globe',
    'if',
    'image',
    'ink',
    'laptop',
    'legal',
    'link',
    'lock',
    'loop',
    'mobile',
    'modal',
    'nav',
    'note',
    'opportunities',
    'parallel',
    'payload',
    'place',
    'political',
    'progress',
    'rectangle',
    'router',
    'server',
    'skeleton',
    'social',
    'storage',
    'strengths',
    'switch',
    'table',
    'tabs',
    'technological',
    'threats',
    'user',
    'users',
    'vs',
    'weaknesses',
    'wifi',
  ],
  STATUS: [
    'backlog',
    'blocked',
    'done',
    'in-progress',
    'na',
    'ready',
    'todo',
    'wip',
  ],
  MODIFIER: [
    'aka',
    'alias',
    'as',
    'boolean',
    'collapsed',
    'date',
    'decimal',
    'default',
    'double-elim',
    'fk',
    'float',
    'int',
    'no-round',
    'no-rounds',
    'nullable',
    'pk',
    'position',
    'seeded',
    'single-elim',
    'text',
    'timestamp',
    'unique',
    'varchar',
  ],
};

describe('highlight coverage — keyword-set inventory snapshot', () => {
  const cases: [string, Set<string>, string[]][] = [
    ['DIRECTIVE_KEYWORDS', DIRECTIVE_KEYWORDS, INVENTORY.DIRECTIVE],
    ['CONTROL_KEYWORDS', CONTROL_KEYWORDS, INVENTORY.CONTROL],
    ['STATUS_KEYWORDS', STATUS_KEYWORDS, INVENTORY.STATUS],
    ['MODIFIER_KEYWORDS', MODIFIER_KEYWORDS, INVENTORY.MODIFIER],
  ];
  for (const [name, set, expected] of cases) {
    it(`${name} contents are unchanged by the registry relocation`, () => {
      expect([...set].sort()).toEqual(expected);
    });
  }
});

describe('highlight coverage — registry wiring (Design B)', () => {
  it('every registry directive token is in DIRECTIVE_KEYWORDS', () => {
    for (const t of REGISTRY_DIRECTIVE_TOKENS) {
      expect(
        DIRECTIVE_KEYWORDS.has(t),
        `'${t}' missing from DIRECTIVE_KEYWORDS`
      ).toBe(true);
    }
  });

  it('every registry control token is in CONTROL_KEYWORDS', () => {
    for (const t of REGISTRY_CONTROL_TOKENS) {
      expect(
        CONTROL_KEYWORDS.has(t),
        `'${t}' missing from CONTROL_KEYWORDS`
      ).toBe(true);
    }
  });

  it('every registry colon-key is in ATTRIBUTE_KEYS', () => {
    for (const t of REGISTRY_COLON_KEY_TOKENS) {
      expect(ATTRIBUTE_KEYS.has(t), `'${t}' missing from ATTRIBUTE_KEYS`).toBe(
        true
      );
    }
  });

  it('registry colon-keys are NOT bare keywords (no double-classification)', () => {
    for (const t of REGISTRY_COLON_KEY_TOKENS) {
      expect(
        DIRECTIVE_KEYWORDS.has(t),
        `'${t}' is a colon-key but also a bare directive — it would never reach ` +
          `the ATTRIBUTE_KEYS colon gate (which only fires on 'default' tokens).`
      ).toBe(false);
    }
  });

  it('registry non-highlight tokens are in NO highlight set', () => {
    for (const t of REGISTRY_NON_HIGHLIGHT_TOKENS) {
      const anywhere =
        DIRECTIVE_KEYWORDS.has(t) ||
        CONTROL_KEYWORDS.has(t) ||
        ATTRIBUTE_KEYS.has(t);
      expect(
        anywhere,
        `'${t}' is marked noHighlight but appears in a highlight set`
      ).toBe(false);
    }
  });
});

describe('highlight coverage — label demotion (R3)', () => {
  // A directive keyword used inside a message label must demote to default —
  // it is content, not a directive. This is the only collision mitigation the
  // context-free specializer allows (label-zone demotion post-pass).
  it("'start' inside an arrow label renders as default, not keyword", () => {
    // A label made entirely of keyword words (`start now`) is still text: the
    // demotion pass treats any keyword-bearing zone as a label (not an offset
    // like `--1w->`) and demotes them all.
    const tokens = highlightDgmo('flowchart\nA -start now-> B\n');
    const label = tokens.filter((t) => t.text === 'start');
    expect(label.length).toBeGreaterThanOrEqual(1);
    expect(label[0]!.role).toBe('default');
  });

  it('goal `actual`/`target` highlight as leaders but demote inside labels', () => {
    const goal = highlightDgmo('goal Quota\nactual 6400\ntarget 10000\n');
    expect(goal.find((t) => t.text === 'actual')!.role).toBe('keyword');
    expect(goal.find((t) => t.text === 'target')!.role).toBe('keyword');

    // Same words inside a flowchart arrow label must NOT light up.
    const nowLabel = highlightDgmo('flowchart\nA -start now-> B\n');
    expect(nowLabel.find((t) => t.text === 'now')!.role).toBe('default');
    const targetLabel = highlightDgmo('flowchart\nA -pay target-> B\n');
    expect(targetLabel.find((t) => t.text === 'target')!.role).toBe('default');
  });
});

// ============================================================
// 3. Completion registry vs directives registry (#3501)
// ============================================================

/**
 * Completion keys that are not bare directives and so are not registry tokens.
 * Each is a reviewed exclusion: a value word, a statement keyword or a prefix.
 */
const COMPLETION_NOT_DIRECTIVES = new Set<string>([
  'palette', // global, lifted out before any parser reads it; offered after `pal`
  // version-control statements
  'merge',
  'cherry-pick',
  'rebase',
  'reset',
  'revert',
  'ref',
  // body view / figure values
  'muscle',
  'skin',
  'male',
  'female',
  'front',
  'back',
  // event-line date prefix
  'TBD',
]);

describe('completion registry vs directives registry (#3501)', () => {
  for (const [chart, spec] of COMPLETION_REGISTRY) {
    for (const key of Object.keys(spec.directives)) {
      it(`${chart}: completion key '${key}' is a registry token, a colon key or a reviewed exclusion`, () => {
        expect(
          ALL_REGISTRY_TOKENS.has(key) ||
            ATTRIBUTE_KEYS.has(key) ||
            COMPLETION_NOT_DIRECTIVES.has(key),
          `completion-registry offers '${key}' for ${chart} but directives-registry.ts has no entry. ` +
            `Add one (category, or noHighlight for an everyday word), or list it in COMPLETION_NOT_DIRECTIVES.`
        ).toBe(true);
      });
    }
  }
});
