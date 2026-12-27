// language-conformance.test.ts — one rule for an unknown or malformed line
// (diagrammo/diagrammo#3418, spec §26.9, decision #67).
//
// The rule lives in `src/language-rule-diagnostics.ts` (LANGUAGE_RULE): for each construct
// it names ONE code and ONE severity, the same on every chart type. This suite
// drives every registered chart type's conformance fixture through a probe per
// construct — a small edit that plants exactly one instance of that construct —
// and asserts the probe adds exactly the rule's diagnostic, nothing else.
//
// Most types do not conform yet. The rows that convert the parsers are
// #3419–#3425; until each lands, its pairs sit in KNOWN_NONCONFORMING so the
// suite stays green. That list may only SHRINK:
//   - every listed pair must still fail, so a fix forces its removal;
//   - KNOWN_NONCONFORMING_CEILING must equal the list's size. Lower it when you
//     shrink the list. Never raise it: a new nonconforming pair is a defect in
//     the parser, not a new entry here.
//
// NOT_APPLICABLE is the other escape, and it needs a reason: a type where the
// construct cannot occur (a bare line IS a legal element there) or where the
// fixture has no site for the probe (no `[Group]` line, no arrow).
//
// Diagnostics are compared by severity + code (an uncoded one counts as `?`),
// as a multiset difference against the unprobed fixture, so a fixture's own
// warnings never count against the probe.
//
// Set DGMO_LANG_CONFORMANCE_DUMP=1 to print every pair's outcome.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { CHART_TYPE_REGISTRY } from '../src/chart-type-registry';
import { COMPLETION_REGISTRY } from '../src/completion-registry';
import { DIRECTIVES_REGISTRY } from '../src/directives-registry';
import { parseDgmo } from '../src/dgmo-router';
import { parseChart } from '../src/chart';
import { parseMap } from '../src/map/parser';
import { listDiagnosticCodes } from '../src/diagnostics-registry';
import {
  GROUPS_NEST,
  LANGUAGE_RULE,
  MAX_GROUP_DEPTH,
  type RuleConstruct,
} from '../src/language-rule-diagnostics';
import { parseCalendar, dayToIso } from '../src/calendar/parser';
import { parseWhiteboard } from '../src/whiteboard/parser';

// `__dirname`: the suite runs under jsdom, where import.meta.url is http://.
const FIXTURE_DIR = join(__dirname, 'fixtures/conformance');
const IDS = CHART_TYPE_REGISTRY.map((d) => d.id);
const DATA_CHARTS = new Set(
  CHART_TYPE_REGISTRY.filter((d) => d.category === 'data-chart').map(
    (d) => d.id
  )
);

const fixture = (id: string): string =>
  readFileSync(join(FIXTURE_DIR, `${id}.dgmo`), 'utf8');

/** Index of the last line that is neither blank nor a comment (never line 0). */
function lastContentLine(lines: string[]): number {
  for (let i = lines.length - 1; i > 0; i--) {
    const t = lines[i].trim();
    if (t && !t.startsWith('//')) return i;
  }
  return -1;
}

/**
 * Where a type's colour slot is, when the last element line is not one: the
 * fixture text to replace, and the same text with `{c}` where the colour
 * goes (#3422). A valid name there must add nothing (checked below), so each
 * site is a real colour slot.
 */
const INVALID_COLOR_SITES: Record<string, [string, string]> = {
  'boxes-and-lines': ['\nFlagship\n', '\nFlagship {c}\n'],
  swimlane: ['lane Writer gray', 'lane Writer {c}'],
  'version-control': ['feature/login from main', 'feature/login from main {c}'],
  ownership: ['Holdings Ltd\n', 'Holdings Ltd {c}\n'],
  bar: ['Nassau 1100', 'Nassau {c} 1100'],
  line: ['Mar 505', 'Mar {c} 505'],
  pie: ['Marines 15', 'Marines {c} 15'],
  radar: ['Armor 60', 'Armor {c} 60'],
  'polar-area': ['Leadership 85', 'Leadership {c} 85'],
  scatter: ['Anne Bonny 70 28', 'Anne Bonny {c} 70 28'],
  function: ['45 degrees red:', '45 degrees {c}:'],
  funnel: ['Paid plans 90', 'Paid plans {c} 90'],
  boxplot: ['[Payments]', '[Payments] {c}'],
  slope: ['Bartholomew Roberts 12 52', 'Bartholomew Roberts {c} 12 52'],
  waterfall: ['Down -25', 'Down {c} -25'],
  dot: ['series Before, After', 'series Before, After {c}'],
  wordcloud: ['seamanship 46', 'seamanship {c} 46'],
  arc: ['[Caribbean] red', '[Caribbean] {c}'],
  timeline: ['[Blackbeard]', '[Blackbeard] {c}'],
  'event-line': ['2021-01 Public launch', '2021-01 Public launch {c}'],
  treemap: ['\nProvisions\n', '\nProvisions {c}\n'],
  er: ['\nships\n', '\nships {c}\n'],
  sitemap: ['  Shop\n', '  Shop {c}\n'],
  bracket: ['bracket AL Playoffs', 'bracket AL Playoffs {c}'],
};

function colorProbe(s: string, id: string, color: string): string | null {
  const site = INVALID_COLOR_SITES[id];
  if (site) {
    if (!s.includes(site[0])) return null;
    return s.replace(site[0], site[1].replace('{c}', color));
  }
  const l = s.trimEnd().split('\n');
  const i = lastContentLine(l);
  if (i < 0) return null;
  const m = /\s[\w-]+: /.exec(l[i]);
  l[i] = m
    ? `${l[i].slice(0, m.index)} ${color}${l[i].slice(m.index)}`
    : `${l[i]} ${color}`;
  return `${l.join('\n')}\n`;
}

/**
 * Where each edge type's fixture gets an arrow to `Ghost`, a name declared
 * nowhere (#3428, §1.7): the fixture text to replace and its replacement.
 * A type in UNDECLARED_TARGET_CREATES draws Ghost as a new node and must add
 * nothing; every other type here must add E_UNDECLARED_TARGET.
 */
const UNDECLARED_TARGET_SITES: Record<string, [string, string]> = {
  // Curated node sets: the arrow is an error.
  c4: ['-Plots the next raid-> TreasureMap', '-Plots the next raid-> Ghost'],
  cycle: ['\nBoard\n', '\nBoard\n  -> Ghost\n'],
  gantt: ['Deck Sealing 5bd', 'Deck Sealing 5bd\n  -> Ghost'],
  timeline: [
    '  1718-11 Last stand at Ocracoke',
    '  1718-11 Last stand at Ocracoke\n    -> Ghost',
  ],
  ownership: ['40% -> Labs Ltd', '40% -> Ghost Ltd'],
  pert: ['  -> sail to atoll', '  -> sail to atoll\n  -> ghost'],
  sitemap: ['-buy-> Checkout', '-buy-> Ghost'],
  swimlane: ['Draft Post -> Review', 'Draft Post -> Ghost'],
  // Free-form node sets: the arrow creates the node.
  arc: ['Blackbeard -> Vane 5', 'Blackbeard -> Ghost 5'],
  'boxes-and-lines': ['-orders-> Watchtower', '-orders-> Ghost'],
  class: ['Galleon extends Vessel', 'Galleon extends Vessel\n  -> Ghost'],
  er: [
    '1-aboard-* crew_members',
    '1-aboard-* crew_members\n  1-haunts-* ghosts',
  ],
  flowchart: ['-no-> (Reach Port)', '-no-> (Ghost)'],
  infra: ['  -> Flagship', '  -> Flagship\n  -> Ghost'],
  map: ['poi Singapore', 'poi Singapore\nLondon -> Tokyo'],
  sankey: [
    '  Nassau Distillery 2500',
    '  Nassau Distillery 2500\nNassau Distillery -> Ghost 100',
  ],
  sequence: [
    'MapDB -Claim accepted-> ClaimAPI',
    'MapDB -Claim accepted-> Ghost',
  ],
  state: ['-outgunned-> [*]', '-outgunned-> Ghost'],
};

/**
 * Flat and chained edges (#3441, §1.7, decision #89). Each entry is fixture
 * text and its replacement; `null` appends the second string as a new line.
 * The REFUSE tables must add exactly the rule's error; the ACCEPT tables, on
 * the types where the form is legal, must add nothing (checked below).
 */
type EdgeSite = [string | null, string];
/**
 * A date range written `a to b` on each type that reads date ranges (#3491,
 * §2B.1): appended to the fixture. Gantt reads ranges in its holidays block.
 */
const DATE_RANGE_WORD_SITES: Record<string, EdgeSite> = {
  timeline: [null, '1718-02 to 1718-04 Truce'],
  'event-line': [null, '2021-03 to 2021-05 Roadshow'],
  calendar: [null, '03-12 to 03-14 Trip'],
  gantt: [null, 'holidays\n  1718-07-04 to 1718-07-09 Fair'],
};

/**
 * A duration written in words (#3493, §2B.7) on each type that reads a
 * duration token: appended to the fixture. Timeline's is a dated event's
 * `duration:`. Countdown's cadence is the one duration in words.
 */
const DURATION_WORDS_SITES: Record<string, EdgeSite> = {
  gantt: [null, 'Careening 3 days'],
  timeline: [null, '1718-02 Careening duration: 3 days'],
  pert: [null, 'scrape hull 3 days'],
};

const FLAT_ARROW_SITES: Record<string, EdgeSite> = {
  sitemap: [null, 'Home -> Checkout'],
  pert: [null, 'recruit crew -> sail to atoll'],
  er: [null, 'crew_members *--1 ships'],
  class: [null, 'Galleon --|> Vessel'],
  cycle: [null, 'Scout -> Board'],
  infra: [null, 'SignalFlags -> Flagship'],
  c4: [null, 'Captain -> TreasureMap'],
  gantt: [null, 'Hull Repairs -> Deck Sealing'],
};
const FLAT_ARROW_ACCEPT: Record<string, EdgeSite> = {
  flowchart: [null, '(Weigh Anchor) -> (Reach Port)'],
  state: [null, 'Sailing -> Engaging'],
  'boxes-and-lines': [null, 'Watchtower -> Flagship'],
  swimlane: ['\n  Schedule', '\n  Schedule -> Review'],
  sequence: [null, 'User -> MapDB'],
};
const CHAINED_ARROWS_SITES: Record<string, EdgeSite> = {
  sitemap: ['-buy-> Checkout', '-buy-> Checkout -> Home'],
  pert: ['  -> sail to atoll', '  -> sail to atoll -> recruit crew'],
  er: ['1-aboard-* crew_members', '1-aboard-* crew_members 1--* ships'],
  class: [null, '  --|> Vessel --|> Galleon'],
  cycle: ['\nBoard\n', '\nBoard\n  -> Celebrate -> Scout\n'],
  // Appended under Flagship: replacing an edge would strand a node.
  infra: [null, '  -> SignalFlags -> Flagship'],
  c4: [
    '-Plots the next raid-> TreasureMap',
    '-Plots the next raid-> TreasureMap -> Captain',
  ],
  gantt: [
    '  -> Rigging Overhaul 8bd',
    '  -> Rigging Overhaul 8bd -> Deck Sealing',
  ],
  sequence: [
    'MapDB -Claim accepted-> ClaimAPI',
    'MapDB -Claim accepted-> ClaimAPI -> User',
  ],
};
const CHAINED_ARROWS_ACCEPT: Record<string, EdgeSite> = {
  flowchart: [null, '(Reach Port) -> [Set Sail] -> (Weigh Anchor)'],
  state: [null, 'Sailing -> Engaging -> Sailing'],
  'boxes-and-lines': [null, 'Watchtower -> Signal Flags -> Flagship'],
  swimlane: ['  Draft Post -> Review', '  Draft Post -> Review -> Schedule'],
};

/** §1.10.1 (#3442): an arrow line for the edge types whose fixture has no
 *  `->` — an arrow the type does not read, written where an edge would go. */
const UNSUPPORTED_ARROW_SITES: Record<string, EdgeSite> = {
  class: [null, 'Galleon ~> Vessel'],
  er: [null, 'crew_members <-> ships'],
  map: [null, 'San Francisco <-> London'],
  sankey: [null, 'Rum ~> Port 5'],
};

/**
 * Edge metadata (#3444, §1.10.2, decision #92). Each site puts `weight: 3`,
 * a key no edge reads, on one edge; the ACCEPT sites put the keys the type
 * does read and must add nothing. Tag values are tested in
 * tests/edge-metadata.test.ts, since no fixture declares a tag group.
 */
const EDGE_METADATA_SITES: Record<string, EdgeSite> = {
  flowchart: [
    '(Weigh Anchor) -> [Set Sail] -> <Crew Discontent?>',
    '(Weigh Anchor) -> [Set Sail] -> <Crew Discontent?> weight: 3',
  ],
  state: ['[*] -> Sailing', '[*] -> Sailing weight: 3'],
  sitemap: ['-buy-> Checkout', '-buy-> Checkout weight: 3'],
  'boxes-and-lines': ['-orders-> Watchtower', '-orders-> Watchtower weight: 3'],
  infra: ['  -> Flagship', '  -> Flagship weight: 3'],
  c4: [
    '-Plots the next raid-> TreasureMap',
    '-Plots the next raid-> TreasureMap weight: 3',
  ],
  sequence: [
    'User -Claim the sunken chest-> ClaimAPI',
    'User -Claim the sunken chest-> ClaimAPI weight: 3',
  ],
  map: [null, 'San Francisco -> London weight: 3'],
  cycle: ['\nBoard\n', '\nBoard\n  -> Celebrate weight: 3\n'],
  er: ['1-aboard-* crew_members', '1-aboard-* crew_members weight: 3'],
  ownership: ['40% -> Labs Ltd', '40% -> Labs Ltd weight: 3'],
  pert: ['  -> sail to atoll', '  -> sail to atoll weight: 3'],
};
const EDGE_METADATA_ACCEPT: Record<string, EdgeSite> = {
  cycle: ['\nBoard\n', '\nBoard\n  -> Celebrate color: red, width: 3\n'],
  'boxes-and-lines': [
    '-orders-> Watchtower',
    '-orders-> Watchtower color: red',
  ],
  map: [null, 'San Francisco -> London width: 3'],
  infra: ['  -> Flagship', '  -> Flagship retries: 3'],
  c4: [
    '-Plots the next raid-> TreasureMap',
    '-Plots the next raid-> TreasureMap tech: HTTPS',
  ],
};

/**
 * Dependency slot (#3447, §1.10, §13.9). Each site puts text that is not a
 * dependency in a gantt, timeline or PERT arrow's slot; the ACCEPT sites put
 * the forms the type reads and must add nothing. Timeline reads arrows only
 * once a chart uses one, so its site hangs a chain from a dated event.
 */
const TIMELINE_ROOT = '  1718-11 Last stand at Ocracoke';
const TIMELINE_CHAIN = (slot: string): EdgeSite => [
  TIMELINE_ROOT,
  `${TIMELINE_ROOT}\n    -> Careening 2w\n      ${slot} Set Sail 1w`,
];
const DEPENDENCY_LABEL_SITES: Record<string, EdgeSite> = {
  gantt: ['  -> Rigging Overhaul 8bd', '  -SS+2d-> Rigging Overhaul 8bd'],
  timeline: TIMELINE_CHAIN('-blocks->'),
  pert: ['  -> sail to atoll', '  -blocks-> sail to atoll'],
};
const DEPENDENCY_LABEL_ACCEPT: Record<string, EdgeSite[]> = {
  gantt: [
    ['  -> Rigging Overhaul 8bd', '  -3d-> Rigging Overhaul 8bd'],
    ['  -> Rigging Overhaul 8bd', '  --2d-> Rigging Overhaul 8bd'],
  ],
  timeline: [TIMELINE_CHAIN('-3d->'), TIMELINE_CHAIN('--2d->')],
  pert: [
    ['  -> sail to atoll', '  -SS+2d-> sail to atoll'],
    ['  -> sail to atoll', '  -2d-> sail to atoll'],
    ['  -> sail to atoll', '  -FF-> sail to atoll'],
  ],
};

function edgeProbe(s: string, site: EdgeSite | undefined): string | null {
  if (!site) return null;
  const [from, to] = site;
  if (from === null) return `${s.trimEnd()}\n${to}\n`;
  return s.includes(from) ? s.replace(from, to) : null;
}

const EDGE_TYPES_OUT_OF_SCOPE =
  'not an edge type decision #89 covers: no flat or chained node edge to refuse';

/**
 * Where each folding type's fixture carries a fold (#3431, §1.8): the fixture
 * text to replace, and the same text with `{m}` where the marker goes. The
 * bare `collapsed` there must add nothing (checked below); the removed
 * `collapsed: true` must add exactly the rule's warning.
 */
const COLLAPSED_SITES: Record<string, [string, string]> = {
  block: ['[Postgres]', '[Postgres] {m}'],
  'boxes-and-lines': ['\nFlagship\n', '\n[Fleet] {m}\n  Flagship\n'],
  c4: [
    '    Vault is a container',
    '    [Strongroom] {m}\n      Vault is a container',
  ],
  comparison: ['  Speed\n  Cost\n', '  [Perf] {m}\n    Speed\n    Cost\n'],
  'event-line': [
    '\n2019-09 Private beta',
    '\n[Origins] {m}\n2019-09 Private beta',
  ],
  gantt: ['\nDeck Sealing 5bd', '\n[Deck] {m}\n  Deck Sealing 5bd'],
  infra: [
    '\nSignalFlags\n  description: Flag semaphore relay between ships\n  latency-ms: 30000\n  -> Flagship\n',
    '\n[Relay] {m}\n  SignalFlags\n    description: Flag semaphore relay between ships\n    latency-ms: 30000\n    -> Flagship\n',
  ],
  'journey-map': ['[The Tempest]', '[The Tempest] {m}'],
  kanban: ['[Backlog]', '[Backlog] {m}'],
  mindmap: ['\nTreasure\n', '\nTreasure {m}\n'],
  org: ['  Anne Bonny\n', '  Anne Bonny {m}\n'],
  pert: ['\nsail to atoll 4 5 7', '\n[outfit] {m}\n  sail to atoll 4 5 7'],
  raci: ['\nPlot the course', '\n[Launch] {m}\nPlot the course'],
  sequence: ['\nUser -Claim', '\n== Phase == {m}\nUser -Claim'],
  sitemap: ['  Shop\n', '  Shop {m}\n'],
  state: ['\nSailing\n', '\n[Voyage] {m}\n  Sailing\n'],
  timeline: ['[Blackbeard]', '[Blackbeard] {m}'],
};

function collapsedProbe(s: string, id: string, marker: string): string | null {
  const site = COLLAPSED_SITES[id];
  if (!site || !s.includes(site[0])) return null;
  return s.replace(site[0], site[1].replace('{m}', marker));
}

/** §1.7: the types whose arrow creates an undeclared target. */
const UNDECLARED_TARGET_CREATES = new Set([
  'arc',
  'boxes-and-lines',
  'class',
  'er',
  'flowchart',
  'infra',
  'map',
  'sankey',
  'sequence',
  'state',
]);

function undeclaredTargetProbe(s: string, id: string): string | null {
  const site = UNDECLARED_TARGET_SITES[id];
  if (!site || !s.includes(site[0])) return null;
  return s.replace(site[0], site[1]);
}

/**
 * Where each named-node type's fixture declares a name a second time (#3429,
 * §26.2): the fixture text to replace and its replacement. A type in
 * DUPLICATE_NAME_MERGES folds the repeat into the first node and must add
 * nothing; every other type here must add E_DUPLICATE_NAME.
 */
const DUPLICATE_NAME_SITES: Record<string, [string, string]> = {
  // Curated node sets: a name is declared once in its scope.
  c4: ['Captain is a person\n', 'Captain is a person\ncaptain is a person\n'],
  cycle: ['\nBoard\n', '\nBoard\nboard\n'],
  gantt: ['Deck Sealing 5bd', 'Deck Sealing 5bd\nDeck Sealing 2bd'],
  ownership: ['Fund LP', 'Holdings Ltd\nFund LP'],
  timeline: [
    '  1718-11 Last stand at Ocracoke',
    '  1718-11 Last stand at Ocracoke\n    -> Parley 1w\n  1718-12 Pardon\n    -> parley 2w',
  ],
  pert: ['recruit crew 1 2 4', 'recruit crew 1 2 4\nrecruit crew 1 2 4'],
  sitemap: ['\n  Checkout', '\n  Checkout\n  checkout'],
  swimlane: ['\n  Schedule', '\n  Schedule\n  Schedule'],
  // Free-form node sets: the repeat is the same node.
  'boxes-and-lines': ['Flagship\n', 'Flagship\nWatchtower\nFlagship\n'],
  class: ['Galleon extends Vessel', 'Galleon extends Vessel\nGalleon'],
  er: ['\ncrew_members\n', '\ncrew_members\nships\n'],
  flowchart: ['-no-> (Reach Port)', '-no-> (Reach Port)\n[Set Sail]'],
  infra: ['\nFlagship\n', '\nSignalFlags\n\nFlagship\n'],
  sequence: ['MapDB -Claim', 'User is a person\nMapDB -Claim'],
  state: ['\nEngaging\n', '\nSailing\n\nEngaging\n'],
};

/** §26.2: the types where a repeated name is the same node. */
const DUPLICATE_NAME_MERGES = new Set([
  'boxes-and-lines',
  'class',
  'er',
  'flowchart',
  'infra',
  'sequence',
  'state',
]);

function duplicateNameProbe(s: string, id: string): string | null {
  const site = DUPLICATE_NAME_SITES[id];
  if (!site || !s.includes(site[0])) return null;
  return s.replace(site[0], site[1]);
}

/**
 * Where each alias-binding type's fixture declares two names (#3433, §2A.7):
 * each pair is fixture text and the same text giving that name `as zz`. Both
 * edits together bind one alias to two names: E_ALIAS_COLLISION.
 */
const ALIAS_COLLISION_SITES: Record<string, [string, string][]> = {
  'boxes-and-lines': [['Flagship\n', 'Flagship as zz\nWatchtower as zz\n']],
  sequence: [
    [
      'User -Claim',
      'User is a person as zz\nMapDB is a database as zz\nUser -Claim',
    ],
  ],
  infra: [
    ['SignalFlags\n  description', 'SignalFlags as zz\n  description'],
    ['Flagship\n  max-rps', 'Flagship as zz\n  max-rps'],
  ],
  org: [
    ['Anne Bonny\n', 'Anne Bonny as zz\n'],
    ['Calico Rackham', 'Calico Rackham as zz'],
  ],
  sitemap: [
    ['  Shop\n', '  Shop as zz\n'],
    ['\n  Checkout', '\n  Checkout as zz'],
  ],
  c4: [
    ['Captain is a person\n', 'Captain as zz is a person\n'],
    ['TreasureMap is a system', 'TreasureMap as zz is a system'],
  ],
  class: [
    ['abstract Vessel\n', 'abstract Vessel as zz\n'],
    ['Galleon extends Vessel', 'Galleon extends Vessel as zz'],
  ],
  er: [
    ['\nships\n', '\nships as zz\n'],
    ['\ncrew_members\n', '\ncrew_members as zz\n'],
  ],
  kanban: [
    ['[Backlog]', '[Backlog] as zz'],
    ['[In Progress]', '[In Progress] as zz'],
  ],
  gantt: [
    ['Hull Repairs 12bd', 'Hull Repairs as zz 12bd'],
    ['Deck Sealing 5bd', 'Deck Sealing as zz 5bd'],
  ],
  flowchart: [
    [
      '(Weigh Anchor) -> [Set Sail]',
      '(Weigh Anchor) as zz -> [Set Sail] as zz',
    ],
  ],
  state: [
    ['[*] -> Sailing', '[*] -> Sailing as zz'],
    ['-enemy spotted-> Engaging', '-enemy spotted-> Engaging as zz'],
  ],
  cycle: [
    ['\nScout\n', '\nScout as zz\n'],
    ['\nPursue\n', '\nPursue as zz\n'],
  ],
  timeline: [
    ['1718-11 Last stand at Ocracoke', '1718-11 Last stand at Ocracoke as zz'],
    ['Blockade of Charles Town', 'Blockade of Charles Town as zz'],
  ],
  pert: [
    ['sail to atoll 4 5 7', 'sail to atoll 4 5 7 as zz'],
    ['recruit crew 1 2 4', 'recruit crew 1 2 4 as zz'],
  ],
  family: [
    ['Redbeard b: 1638', 'Redbeard as zz b: 1638'],
    ['Blackheart Bess b:', 'Blackheart Bess as zz b:'],
  ],
  swimlane: [
    ['  <Review>', '  <Review> as zz'],
    ['\n  Schedule', '\n  Schedule\n    -> <Hold?> as zz'],
  ],
  venn: [
    ['Navigation as nav blue', 'Navigation as nav blue\nCartography as sw'],
  ],
  sankey: [
    ['  Tortuga Distillery 3000', '  Tortuga Distillery as zz 3000'],
    ['  Nassau Distillery 2500', '  Nassau Distillery as zz 2500'],
  ],
};

function aliasCollisionProbe(s: string, id: string): string | null {
  let out = s;
  const sites = ALIAS_COLLISION_SITES[id];
  if (!sites) return null;

  for (const [from, to] of sites) {
    if (!out.includes(from)) return null;
    out = out.replace(from, to);
  }
  return out;
}

/**
 * Where each grouping type's fixture gets a stack of nested `[Group]` lines
 * (#3468, §1.8): the fixture text the stack goes in front of (null: the end
 * of the file), the indent of the outermost group, and the member lines of
 * the innermost one (each a name the fixture already connects, so the member
 * draws no warning of its own). On a type in GROUPS_NEST the stack nests; on
 * the others a group inside a group warns once, with
 * W_GROUP_NESTING_UNSUPPORTED.
 */
const GROUP_NEST_SITES: Record<
  string,
  { before: string | null; indent: number; member: string[] }
> = {
  // Groups do not nest.
  state: {
    before: null,
    indent: 0,
    member: ['Moored', '  -cast off-> Sailing'],
  },
  pert: { before: null, indent: 0, member: ['scrub the decks 1 2 3'] },
  'event-line': { before: null, indent: 0, member: ['2022-03 Pricing change'] },
  kanban: { before: null, indent: 0, member: ['Patch the sails'] },
  infra: { before: null, indent: 0, member: ['Flagship'] },
  // Groups nest, MAX_GROUP_DEPTH deep.
  'boxes-and-lines': { before: null, indent: 0, member: ['Lookout'] },
  gantt: { before: null, indent: 0, member: ['Paint the Hull 3bd'] },
  org: { before: null, indent: 2, member: ['Powder Monkey'] },
  sequence: { before: 'User -Claim', indent: 0, member: ['ClaimAPI'] },
  sitemap: { before: null, indent: 0, member: ['Lookout'] },
};

/** `depth` nested groups around one member, at GROUP_NEST_SITES[id]. */
function groupNestProbe(s: string, id: string, depth: number): string | null {
  const site = GROUP_NEST_SITES[id];
  if (!site) return null;
  const pad = (n: number) => ' '.repeat(site.indent + 2 * n);
  const block = [
    ...Array.from({ length: depth }, (_, k) => `${pad(k)}[Deck ${k + 1}]`),
    ...site.member.map((m) => `${pad(depth)}${m}`),
  ].join('\n');
  if (site.before === null) return `${s.trimEnd()}\n${block}\n`;
  if (!s.includes(site.before)) return null;
  return s.replace(site.before, `${block}\n\n${site.before}`);
}

// ── Probes ── each returns the probed source, or null when the fixture has no
// site for it (the type must then be listed in NOT_APPLICABLE).
const PROBES: Record<
  RuleConstruct,
  (src: string, id: string) => string | null
> = {
  // A line no chart type reads as anything.
  'unrecognized-line': (s) => `${s.trimEnd()}\n~~ frobnicate ~~\n`,
  // A misspelt universal option, in the header.
  'unknown-option': (s) => {
    const l = s.split('\n');
    l.splice(1, 0, 'no-legnd');
    return l.join('\n');
  },
  // A misspelt metadata key on the last element line.
  'unknown-metadata-key': (s) => {
    const l = s.trimEnd().split('\n');
    const i = lastContentLine(l);
    if (i < 0) return null;
    l[i] += /\w: /.test(l[i]) ? ', descripton: x' : ' descripton: x';
    return `${l.join('\n')}\n`;
  },
  // A colour outside the 11 names, in a trailing-colour slot: the type's
  // INVALID_COLOR_SITES line when it has one, else the last element line
  // (before its metadata, if it has any).
  'invalid-color': (s, id) => colorProbe(s, id, 'crimson'),
  // The first arrow in the fixture becomes `=>`, which no type accepts.
  // A fixture with no `->` gets a line with an arrow its type does not read
  // (UNSUPPORTED_ARROW_SITES, #3442).
  'unsupported-arrow': (s, id) =>
    s.includes('->')
      ? s.replace('->', '=>')
      : edgeProbe(s, UNSUPPORTED_ARROW_SITES[id]),
  // The first `[Group]` header loses its closing bracket. A type with no
  // `[Group]` line gets a `[Outer` line at the end: no DGMO line opens a `[`
  // it does not close (#3424).
  'unclosed-bracket': (s) => {
    const l = s.split('\n');
    const i = l.findIndex((x, j) => j > 0 && /^\s*\[(?!\*)[^\]]+\]/.test(x));
    if (i < 0) return `${s.trimEnd()}\n[Outer\n`;
    const k = l[i].lastIndexOf(']');
    l[i] = l[i].slice(0, k) + l[i].slice(k + 1);
    return l.join('\n');
  },
  // A universal option after the last content line. Every type reads
  // `no-title` in its header (#3508), so the probe tests where the option is,
  // not whether the type reads it at all (#3425).
  'option-after-content': (s) => `${s.trimEnd()}\nno-title\n`,
  // A tag group heading after the last content line (no entries, so only the
  // heading is probed).
  'tag-after-content': (s) => `${s.trimEnd()}\ntag Zone\n`,
  // An arrow to `Ghost`, declared nowhere (UNDECLARED_TARGET_SITES).
  'undeclared-target': undeclaredTargetProbe,
  // A second declaration of a name (DUPLICATE_NAME_SITES).
  'duplicate-name': duplicateNameProbe,
  // The removed colon form of the fold marker (COLLAPSED_SITES).
  'collapsed-colon': (s, id) => collapsedProbe(s, id, 'collapsed: true'),
  // One alias on two declared names (ALIAS_COLLISION_SITES).
  'alias-collision': aliasCollisionProbe,
  // A flat `A -> B` on a type that reads arrows indented (FLAT_ARROW_SITES).
  'flat-arrow': (s, id) => edgeProbe(s, FLAT_ARROW_SITES[id]),
  // `A -> B -> C` on a type that reads one arrow per line.
  'chained-arrows': (s, id) => edgeProbe(s, CHAINED_ARROWS_SITES[id]),
  // `weight: 3`, a key no edge reads, on one edge (EDGE_METADATA_SITES).
  'edge-metadata': (s, id) => edgeProbe(s, EDGE_METADATA_SITES[id]),
  // Text in a dependency arrow's slot (DEPENDENCY_LABEL_SITES).
  'dependency-label': (s, id) => edgeProbe(s, DEPENDENCY_LABEL_SITES[id]),
  // A `title` line under the chart-type line (#3450, §1.1).
  'title-directive': (s) => {
    const l = s.split('\n');
    l.splice(1, 0, 'title Fleet Report');
    return l.join('\n');
  },
  // A group inside a group, on a type whose groups do not nest (§1.8).
  'nested-group': (s, id) => groupNestProbe(s, id, 2),
  // One group past MAX_GROUP_DEPTH, on a type whose groups nest (§1.8).
  'group-too-deep': (s, id) => groupNestProbe(s, id, MAX_GROUP_DEPTH + 1),
  // `a to b` where `a -> b` goes (DATE_RANGE_WORD_SITES).
  'date-range-word': (s, id) => edgeProbe(s, DATE_RANGE_WORD_SITES[id]),
  // `3 days` where a duration token goes (DURATION_WORDS_SITES).
  'duration-words': (s, id) => edgeProbe(s, DURATION_WORDS_SITES[id]),
  // A `note <Target> text` in column 1, the removed form (#3506, §1.15).
  'top-level-note': (s) =>
    `${s.replace(/\n+$/, '')}\nnote Fleet Fix the hull\n`,
  // A ` // note` after the chart-type line (#3503, §1.2).
  'inline-comment': (s) => {
    const l = s.split('\n');
    l[0] = `${l[0]} // note`;
    return l.join('\n');
  },
  // A `dim` line after the last content line (§1.11, #3510).
  'unsupported-dim': (s) => `${s.trimEnd()}\ndim Fleet\n`,
};

const BARE_LINE_IS_ELEMENT =
  'a bare line is a legal element on this type, so no line is unrecognized';
const NO_ARROW = 'the fixture has no arrow to misspell';
const NO_ELEMENTS = 'the type has no element line to carry it';
const NO_NESTING_GROUPS =
  'no `[Group]` that holds members, or its `[...]` means something else (#3468 scope)';
const NO_TAGS =
  'the type takes no tag group (language reference, the tag-group rule)';

/** The types whose notes sit indented under the element they mark (§1.15). */
const NOTE_TYPES = [
  'bar',
  'boxes-and-lines',
  'class',
  'er',
  'flowchart',
  'line',
  'map',
  'scatter',
  'slope',
  'state',
  'version-control',
];
const NOTE_OWN_FORM: Record<string, string> = {
  sequence:
    'a note sits on the timeline and names its side: note right of X (§3.5)',
  whiteboard: 'a sticky is placed by `at:`, not under an element (§39.7)',
  goal: 'the goal note is the chart caption, written in column 1 (§34.7)',
  calendar: 'a calendar note is a bare line under its event, no keyword (§41)',
};

const NOT_APPLICABLE: Record<RuleConstruct, Record<string, string>> = {
  'unrecognized-line': Object.fromEntries(
    [
      'boxes-and-lines',
      'clock',
      'comparison',
      'cycle',
      'event-line',
      'family',
      'journey-map',
      'mindmap',
      'org',
      'ownership',
      'pert',
      'pyramid',
      'raci',
      'ring',
      'sankey',
      'sitemap',
      'state',
      'treemap',
      'venn',
      'version-control',
      'wireframe',
      'wordcloud',
    ].map((id) => [id, BARE_LINE_IS_ELEMENT])
  ),
  'unknown-option': {},
  'unknown-metadata-key': {
    // §26.3: data-chart rows carry no metadata keys.
    ...Object.fromEntries(
      [...DATA_CHARTS].map((id) => [
        id,
        'data-chart rows take no metadata (§26.3)',
      ])
    ),
    flowchart: 'flowchart nodes take no metadata (§26.3)',
    'live-link': NO_ELEMENTS,
    countdown: NO_ELEMENTS,
    goal: NO_ELEMENTS,
    qr: NO_ELEMENTS,
    // The issue's prose exemptions (#3421): free text may hold any `word:`.
    class: 'class members are prose and type expressions, not metadata',
    er: 'the probe line is a column; ER columns are space-separated, not key: value',
    swot: 'a swot item is prose, so a `word:` in it is item text',
    state: 'state reserves no key; only declared tag aliases cut a line',
    // §1.10.2 (#3444): the probe line is an edge, so edge-metadata owns it.
    sequence: 'the last line is a message: an edge key is W_EDGE_METADATA',
    'boxes-and-lines':
      'the last line is an edge: an edge key is W_EDGE_METADATA',
  },
  'invalid-color': {
    pert: 'an activity has no colour slot ("count gold" is a name)',
    'live-link': NO_ELEMENTS,
    countdown: NO_ELEMENTS,
    goal: NO_ELEMENTS,
    qr: NO_ELEMENTS,
    flowchart:
      'a node shape takes no trailing colour (W_FLOWCHART_NODE_SUFFIX)',
    wireframe: 'a wireframe element takes no colour',
    histogram: 'a histogram has one series and no colour slot',
    swot: 'a swot item is prose with no colour slot ("The navy")',
    infra: 'an infra node takes no trailing colour',
    whiteboard:
      'whiteboard keeps its own colour set and code, W_WHITEBOARD_UNKNOWN_COLOR (decision #65)',
  },
  'unsupported-arrow': Object.fromEntries(
    [
      'bar',
      'block',
      'body',
      'boxplot',
      'bracket',
      'calendar',
      'clock',
      'comparison',
      'countdown',
      'cycle',
      'dot',
      'event-line',
      'family',
      'function',
      'funnel',
      'goal',
      'heatmap',
      'histogram',
      'journey-map',
      'kanban',
      'line',
      'live-link',
      'mindmap',
      'org',
      'pestle',
      'pie',
      'polar-area',
      'pyramid',
      'qr',
      'quadrant',
      'raci',
      'radar',
      'ring',
      'scatter',
      'slope',
      'swot',
      'tech-radar',
      'treemap',
      'venn',
      'version-control',
      'waterfall',
      'whiteboard',
      'wireframe',
      'wordcloud',
    ].map((id) => [id, NO_ARROW])
  ),
  // #3424: the router lifts it on every type (src/utils/unclosed-bracket.ts).
  'unclosed-bracket': {},
  'option-after-content': {
    'live-link': 'a live link is one line; it has no content to come after',
    countdown:
      'a countdown is all options; it has no content for an option to come after',
    qr: 'a qr card is one payload block and its options, in any order (§45)',
  },
  'tag-after-content': Object.fromEntries(
    [
      ...DATA_CHARTS,
      'arc',
      'class',
      'clock',
      'countdown',
      'dot',
      'flowchart',
      'goal',
      'live-link',
      'pestle',
      'pyramid',
      'qr',
      'quadrant',
      'raci',
      'ring',
      'slope',
      'tech-radar',
      'venn',
      'version-control',
      'waterfall',
      'wireframe',
      'wordcloud',
    ].map((id) => [id, NO_TAGS])
  ),
  // §1.7 (#3428): types with no arrow to a name, and the free-form types,
  // where an arrow creates its target (checked to add nothing, below).
  'undeclared-target': Object.fromEntries(
    IDS.filter((id) => !(id in UNDECLARED_TARGET_SITES))
      .map((id) => [id, 'no arrow on this type names a target'])
      .concat(
        [...UNDECLARED_TARGET_CREATES].map((id) => [
          id,
          'nodes are free-form: an arrow creates its target (§1.7)',
        ])
      )
  ),
  // §26.2 (#3429): types with no name an arrow finds (a repeat is another
  // item), and the free-form types, where a repeat is the same node (checked
  // to add nothing, below).
  'duplicate-name': Object.fromEntries(
    IDS.filter((id) => !(id in DUPLICATE_NAME_SITES))
      .map((id) => [
        id,
        'no arrow finds a node by name: a repeat is another item',
      ])
      .concat(
        [...DUPLICATE_NAME_MERGES].map((id) => [
          id,
          'nodes are free-form: a repeated name is the same node (§26.2)',
        ])
      )
  ),
  // §2A.7 (#3433): a type that takes no `as` keeps the words in the name.
  'alias-collision': Object.fromEntries(
    IDS.filter((id) => !(id in ALIAS_COLLISION_SITES)).map((id) => [
      id,
      'the type takes no `as`: it stays in the name (§2A.7)',
    ])
  ),
  // §1.7 (#3441, decision #89): the types where a flat edge is legal (checked
  // to add nothing, below), and the types with no node edges in scope.
  'date-range-word': Object.fromEntries(
    IDS.filter((id) => !(id in DATE_RANGE_WORD_SITES)).map((id) => [
      id,
      'the type reads no date range (§2B.1)',
    ])
  ),
  'duration-words': Object.fromEntries(
    IDS.filter((id) => !(id in DURATION_WORDS_SITES)).map((id) => [
      id,
      id === 'countdown'
        ? 'the cadence is the one duration in words: every 2 weeks (§2B.7)'
        : 'the type reads no duration token (§2B.7)',
    ])
  ),
  'flat-arrow': Object.fromEntries(
    IDS.filter((id) => !(id in FLAT_ARROW_SITES)).map((id) => [
      id,
      id in FLAT_ARROW_ACCEPT
        ? 'a flat edge is legal on this type (§1.7)'
        : EDGE_TYPES_OUT_OF_SCOPE,
    ])
  ),
  'chained-arrows': Object.fromEntries(
    IDS.filter((id) => !(id in CHAINED_ARROWS_SITES)).map((id) => [
      id,
      id in CHAINED_ARROWS_ACCEPT
        ? 'a chain is legal on this type: one edge per arrow (§1.7)'
        : EDGE_TYPES_OUT_OF_SCOPE,
    ])
  ),
  // §1.10.2 (#3444): the types whose edges carry no `key: value` tail.
  'edge-metadata': Object.fromEntries(
    IDS.filter((id) => !(id in EDGE_METADATA_SITES)).map((id) => [
      id,
      id === 'swimlane'
        ? "a `key: value` after a swimlane target is that node's metadata (§1.10.2)"
        : id === 'class'
          ? 'the text after a class relationship colon is its label (§10.4)'
          : id === 'gantt'
            ? "a gantt arrow declares its task inline; the metadata is the task's"
            : 'no node edge to carry metadata, or #3445 (sankey, arc) owns it',
    ])
  ),
  // §1.10 (#3447): only gantt, timeline and PERT put a dependency in the
  // arrow's slot; every other type reads text there or has no arrow.
  'dependency-label': Object.fromEntries(
    IDS.filter((id) => !(id in DEPENDENCY_LABEL_SITES)).map((id) => [
      id,
      "the arrow's slot holds no dependency on this type (§1.10)",
    ])
  ),
  'title-directive': {},
  // §1.15 (#3506): the types that take no `note`, and the four whose note
  // keeps its own form.
  'top-level-note': Object.fromEntries(
    IDS.filter((id) => !NOTE_TYPES.includes(id)).map((id) => [
      id,
      NOTE_OWN_FORM[id] ??
        'the type takes no `note`: the line is an ordinary line (§1.15)',
    ])
  ),
  // §1.11 (#3510): sankey alone reads `dim`.
  'unsupported-dim': { sankey: 'sankey reads `dim` (§1.11)' },
  'inline-comment': {
    pert: 'PERT alone reads a trailing comment, with `#` (§1.2, §13A)',
    'live-link':
      'line 1 holds the diagram id, so the note becomes part of the id and errors too',
  },
  // §1.8 (#3468): the types whose `[...]` is not a group (or that have none)
  // are out of scope; a type whose groups nest checks the cap instead.
  'nested-group': Object.fromEntries(
    IDS.filter(
      (id) => !(id in GROUP_NEST_SITES) || GROUPS_NEST.includes(id)
    ).map((id) => [
      id,
      GROUPS_NEST.includes(id)
        ? 'groups nest on this type; group-too-deep checks the cap (§1.8)'
        : NO_NESTING_GROUPS,
    ])
  ),
  'group-too-deep': Object.fromEntries(
    IDS.filter((id) => !GROUPS_NEST.includes(id)).map((id) => [
      id,
      id in GROUP_NEST_SITES
        ? 'groups do not nest on this type; nested-group checks it (§1.8)'
        : NO_NESTING_GROUPS,
    ])
  ),
  // §1.8 (#3431): only the types that fold carry the marker.
  'collapsed-colon': Object.fromEntries(
    IDS.filter((id) => !(id in COLLAPSED_SITES)).map((id) => [
      id,
      'the type folds nothing',
    ])
  ),
};

// Pairs that do not conform yet. Each follow-up row removes its own.
const KNOWN_NONCONFORMING: Record<RuleConstruct, readonly string[]> = {
  // #3420: every type emits unrecognizedLine (src/language-rule-diagnostics.ts).
  'unrecognized-line': [],
  // #3419: every type warns, through liftUnknownOptions (src/unknown-option.ts).
  'unknown-option': [],
  'unknown-metadata-key': [
    'arc',
    'block',
    'body',
    'bracket',
    'calendar',
    'clock',
    'comparison',
    'dot',
    'event-line',
    'infra',
    'map',
    'ownership',
    'pert',
    'quadrant',
    'raci',
    'slope',
    'swimlane',
    'treemap',
    'venn',
    'version-control',
    'waterfall',
    'whiteboard',
    'wireframe',
    'wordcloud',
  ],
  'invalid-color': [
    'body',
    'c4',
    'calendar',
    'class',
    'clock',
    'comparison',
    'heatmap',
    'quadrant',
    'raci',
    'sequence',
    'state',
    'tech-radar',
    'venn',
  ],
  // #3423: liftUnsupportedArrows (src/utils/borrowed-arrows.ts), at the router.
  'unsupported-arrow': [],
  // #3424: liftUnclosedBrackets (src/utils/unclosed-bracket.ts), at the router.
  'unclosed-bracket': [],
  // #3425: liftLateOptions (src/unknown-option.ts), at the router.
  'option-after-content': [],
  // Added by #3427. These read a late `tag` heading silently or as content.
  'tag-after-content': [
    'body',
    'bracket',
    'calendar',
    'comparison',
    'er',
    'family',
    'gantt',
    'infra',
    'journey-map',
    'kanban',
    'map',
    'ownership',
    'state',
    'swimlane',
    'swot',
    'timeline',
    'whiteboard',
  ],
  // #3428: every curated type emits undeclaredTarget.
  'undeclared-target': [],
  // #3429: every curated type emits duplicateName.
  'duplicate-name': [],
  // #3431: every folding type warns on the removed colon form.
  'collapsed-colon': [],
  // #3433: venn keeps its own set resolution, with no AliasRegistry.
  'alias-collision': ['venn'],
  // #3441: every edge type that refuses a form emits flatArrow/chainedArrows.
  'flat-arrow': [],
  'chained-arrows': [],
  // #3491: every type that reads a date range warns on `to` / `..`.
  'date-range-word': [],
  'duration-words': [],
  // #3444: every edge type warns with W_EDGE_METADATA.
  'edge-metadata': [],
  // #3447: gantt, timeline and PERT emit invalidDependency.
  'dependency-label': [],
  // #3450: every type errors, through liftUnknownOptions (src/unknown-option.ts).
  'title-directive': [],
  // #3503: one router-level warning on every type.
  'inline-comment': [],
  // #3506: every note type errors with E_NOTE_NOT_INDENTED.
  'top-level-note': [],
  // #3510: one router-level warning on every type but sankey.
  'unsupported-dim': [],
  // #3468: every grouping type warns on a nested or too-deep group.
  'nested-group': [],
  'group-too-deep': [],
};

/**
 * Lower this when you shrink KNOWN_NONCONFORMING. Never raise it, except in
 * the change that adds a construct (#3427 and #3433 raised it by their own
 * lists).
 */
const KNOWN_NONCONFORMING_CEILING = 55;

const CONSTRUCTS = Object.keys(LANGUAGE_RULE) as RuleConstruct[];

const key = (d: { severity: string; code?: string }) =>
  `${d.severity}:${d.code ?? '?'}`;

/** Severity+code keys the probe adds over the unprobed fixture (a multiset). */
function added(base: string, probed: string): string[] {
  const left = parseDgmo(base).diagnostics.map(key);
  const out: string[] = [];
  for (const k of parseDgmo(probed).diagnostics.map(key)) {
    const at = left.indexOf(k);
    if (at >= 0) left.splice(at, 1);
    else out.push(k);
  }
  return out;
}

type Outcome =
  | { kind: 'na'; reason: string }
  | { kind: 'no-site' }
  | { kind: 'ok' }
  | { kind: 'bad'; got: string[] };

function outcome(construct: RuleConstruct, id: string): Outcome {
  const reason = NOT_APPLICABLE[construct][id];
  if (reason) return { kind: 'na', reason };
  const base = fixture(id);
  const probed = PROBES[construct](base, id);
  if (probed === null) return { kind: 'no-site' };
  const rule = LANGUAGE_RULE[construct];
  const got = added(base, probed);
  return got.length === 1 && got[0] === `${rule.severity}:${rule.code}`
    ? { kind: 'ok' }
    : { kind: 'bad', got };
}

const OUTCOMES = new Map<string, Outcome>();
for (const c of CONSTRUCTS)
  for (const id of IDS)
    if (existsSync(join(FIXTURE_DIR, `${id}.dgmo`)))
      OUTCOMES.set(`${c}|${id}`, outcome(c, id));

if (process.env.DGMO_LANG_CONFORMANCE_DUMP) {
  for (const c of CONSTRUCTS) {
    const bad = IDS.filter((id) => OUTCOMES.get(`${c}|${id}`)?.kind === 'bad');
    const noSite = IDS.filter(
      (id) => OUTCOMES.get(`${c}|${id}`)?.kind === 'no-site'
    );
    const ok = IDS.filter((id) => OUTCOMES.get(`${c}|${id}`)?.kind === 'ok');
    console.warn(
      `${c}\n  ok: ${ok.join(' ')}\n  bad: ${JSON.stringify(bad)}\n  no-site: ${JSON.stringify(noSite)}`
    );
  }
}

describe('language rule — registry', () => {
  const registered = new Map(listDiagnosticCodes().map((d) => [d.code, d]));
  it.each(CONSTRUCTS)('%s names a registered code at its severity', (c) => {
    const rule = LANGUAGE_RULE[c];
    expect(registered.get(rule.code)?.severity).toBe(rule.severity);
  });

  it.each(IDS)('%s has a fixture that parses with no error', (id) => {
    expect(existsSync(join(FIXTURE_DIR, `${id}.dgmo`))).toBe(true);
    const errors = parseDgmo(fixture(id)).diagnostics.filter(
      (d) => d.severity === 'error'
    );
    expect(errors).toEqual([]);
  });

  it('every listed type id is a registered chart type', () => {
    const known = new Set(IDS);
    for (const c of CONSTRUCTS) {
      for (const id of [
        ...Object.keys(NOT_APPLICABLE[c]),
        ...KNOWN_NONCONFORMING[c],
      ])
        expect(known.has(id), `${c}: ${id}`).toBe(true);
    }
  });

  it.each(Object.keys(INVALID_COLOR_SITES))(
    '%s: the invalid-color site is a colour slot (a valid name adds nothing)',
    (id) => {
      const base = fixture(id);
      const probed = colorProbe(base, id, 'red');
      expect(probed, 'the site text is not in the fixture').not.toBeNull();
      expect(added(base, probed!)).toEqual([]);
    }
  );

  it.each([...DUPLICATE_NAME_MERGES])(
    '%s: a repeated name is the same node, with no diagnostic (§26.2)',
    (id) => {
      const base = fixture(id);
      const probed = duplicateNameProbe(base, id);
      expect(probed, `${id}: the duplicate-name site is gone`).not.toBeNull();
      expect(added(base, probed!)).toEqual([]);
    }
  );

  it.each([
    ...Object.entries(FLAT_ARROW_ACCEPT).map(([id, site]) => [
      'flat',
      id,
      site,
    ]),
    ...Object.entries(CHAINED_ARROWS_ACCEPT).map(([id, site]) => [
      'chained',
      id,
      site,
    ]),
    ...Object.entries(EDGE_METADATA_ACCEPT).map(([id, site]) => [
      'metadata-carrying',
      id,
      site,
    ]),
  ] as [string, string, EdgeSite][])(
    'a %s edge on %s is legal, with no diagnostic (§1.7, §1.10.2)',
    (_form, id, site) => {
      const base = fixture(id);
      const probed = edgeProbe(base, site);
      expect(probed, 'the site text is not in the fixture').not.toBeNull();
      expect(added(base, probed!)).toEqual([]);
    }
  );

  it.each([...GROUPS_NEST])(
    '%s: groups nest MAX_GROUP_DEPTH deep, with no diagnostic (§1.8)',
    (id) => {
      const base = fixture(id);
      const probed = groupNestProbe(base, id, MAX_GROUP_DEPTH);
      expect(probed, 'the site text is not in the fixture').not.toBeNull();
      expect(added(base, probed!)).toEqual([]);
    }
  );

  it('GROUPS_NEST and GROUP_NEST_SITES agree (§1.8)', () => {
    for (const id of GROUPS_NEST) expect(GROUP_NEST_SITES[id]).toBeDefined();
  });

  it.each([...UNDECLARED_TARGET_CREATES])(
    '%s: an arrow to an undeclared name creates it, with no diagnostic (§1.7)',
    (id) => {
      const base = fixture(id);
      const probed = undeclaredTargetProbe(base, id);
      expect(probed, 'the site text is not in the fixture').not.toBeNull();
      expect(added(base, probed!)).toEqual([]);
    }
  );

  // #3434 (decision #83): an alias starts lowercase, so the alias-collision
  // probe with a capitalised word puts it in both names, and no alias rule
  // fires. Renaming may break a reference to the old name; that is not this
  // rule's concern, so only alias codes are read. After a closing bracket
  // (`[Backlog] as Code`, `<Review> as Code`) the word cannot be name text.
  const AS_AFTER_BRACKET = new Set(['kanban', 'swimlane']);
  it.each(
    Object.keys(ALIAS_COLLISION_SITES).filter((id) => !AS_AFTER_BRACKET.has(id))
  )('%s: a capitalised word after `as` is part of the name (§2A.2)', (id) => {
    const base = fixture(id);
    const probed = aliasCollisionProbe(base, id);
    expect(probed, 'the site text is not in the fixture').not.toBeNull();
    const got = added(base, probed!.replaceAll(' as zz', ' as Code'));
    expect(got.filter((k) => /:[EW]_ALIAS_/.test(k))).toEqual([]);
  });
  // #3435: after `]` or a gateway's `>`, a capitalised word is a malformed
  // alias, so `as` means one thing there too: a §2A.2 token.
  it.each([...AS_AFTER_BRACKET])(
    '%s: a capitalised word after a closing bracket is E_ALIAS_INVALID_FORMAT (§2A.2)',
    (id) => {
      const base = fixture(id);
      const probed = aliasCollisionProbe(base, id);
      expect(probed, 'the site text is not in the fixture').not.toBeNull();
      const got = added(base, probed!.replaceAll(' as zz', ' as Code'));
      expect(got).toContain('error:E_ALIAS_INVALID_FORMAT');
    }
  );

  // #3437 (decision #85, §3.1): only sequence and c4 declare a kind with
  // `is a <type>`. On infra and org the suffix is dropped from the name with
  // W_IS_A_UNSUPPORTED, never kept silently in the label.
  const IS_A_SITES: Record<string, string> = {
    infra: 'Flagship',
    org: 'Blackbeard',
  };
  it.each(Object.entries(IS_A_SITES))(
    '%s: a trailing `is a <type>` is W_IS_A_UNSUPPORTED (§3.1)',
    (id, name) => {
      const base = fixture(id);
      const at = base.indexOf(`\n${name}\n`);
      expect(at, 'the site text is not in the fixture').toBeGreaterThan(-1);
      const probed = base.replace(`\n${name}\n`, `\n${name} is a ship\n`);
      expect(added(base, probed)).toEqual(['warning:W_IS_A_UNSUPPORTED']);
    }
  );

  // #3438 (decision #86, §10.2): class gives a kind one way, the leading
  // keyword. The leading form adds nothing; a trailing `[interface]` is name
  // text and draws W_UNKNOWN_DIRECTIVE naming the leading form.
  it('class: the kind leads the name; a `[kind]` suffix is W_UNKNOWN_DIRECTIVE (§10.2)', () => {
    const base = fixture('class');
    const site = '\nGalleon extends Vessel\n';
    expect(
      base.indexOf(site),
      'the site text is not in the fixture'
    ).toBeGreaterThan(-1);
    expect(
      added(base, base.replace(site, '\ninterface Galleon extends Vessel\n'))
    ).toEqual([]);
    expect(
      added(base, base.replace(site, '\nGalleon [interface] extends Vessel\n'))
    ).toEqual(['warning:W_UNKNOWN_DIRECTIVE']);
    expect(
      added(base, base.replace(site, '\nGalleon extends Vessel [abstract]\n'))
    ).toEqual(['warning:W_UNKNOWN_DIRECTIVE']);
  });

  // #3443 (decision #91, §1.10, §10.4): an edge label has one form per
  // type. Class's follows a colon; its in-arrow and bare forms are refused.
  it('class: a relationship label follows a colon (§10.4, decision #91)', () => {
    const base = fixture('class');
    const site = '\nGalleon extends Vessel\n';
    expect(
      base.indexOf(site),
      'the site text is not in the fixture'
    ).toBeGreaterThan(-1);
    const under = (rel: string) => base.replace(site, `${site}  ${rel}\n`);
    expect(added(base, under('-> Vessel : sails'))).toEqual([]);
    expect(added(base, under('-sails-> Vessel'))).toEqual([
      'error:E_UNSUPPORTED_ARROW',
    ]);
    expect(added(base, under('-> "Vessel" sails'))).toEqual([
      'error:E_UNRECOGNIZED_LINE',
    ]);
  });

  // #3445 (decision #93, §16.5, §17.3): a link's colour goes before its
  // value on sankey and arc. The colour after the value is the error.
  it.each([
    [
      'sankey',
      'Probe Source -> Probe Sink red 30',
      'Probe Source -> Probe Sink 30 red',
    ],
    [
      'arc',
      'Probe Source -> Probe Sink red 3',
      'Probe Source -> Probe Sink 3 red',
    ],
  ])(
    '%s: link-color-order — the colour goes before the value',
    (id, good, late) => {
      const base = fixture(id);
      const probe = (line: string) => `${base.trimEnd()}\n${line}\n`;
      expect(added(base, probe(good))).toEqual([]);
      expect(added(base, probe(late))).toEqual(['error:E_UNRECOGNIZED_LINE']);
    }
  );

  // #3497 (decision #123, §1.5, §16): a data row's colour goes before its
  // values. The colour after them is the error, with the row rewritten.
  it.each(['bar', 'pie', 'line', 'funnel'])(
    '%s: row-color-order — the colour goes before the values',
    (id) => {
      const base = fixture(id).replace(/\s*$/, '');
      expect(added(base, `${base}\nProbe Row red 30\n`)).toEqual([]);
      expect(added(base, `${base}\nProbe Row 30 red\n`)).toEqual([
        'error:E_UNRECOGNIZED_LINE',
      ]);
    }
  );

  it.each([
    ['class', '\n3rd Party\n  + id: int\n'],
    ['er', '\n3rd Party\n  id int\n'],
    ['infra', '\nDr. Smith\n'],
  ])(
    '%s: a bare name holds any non-reserved character (§2.2, decision #87)',
    (id, line) => {
      const base = fixture(id);
      for (const name of ['3rd Party', 'R&D v2.0', 'C#/.NET', '_internal']) {
        const probed = `${base.trimEnd()}\n${line.replace(/3rd Party|Dr\. Smith/, name)}`;
        expect(
          added(base, probed).filter((k) => k.startsWith('error')),
          name
        ).toEqual([]);
      }
    }
  );

  // #3440 (decision #88, §5.2): a node's identity is its name, not its
  // shape. A repeat in another shape is the same node and warns once.
  it('flowchart: a name repeated in another shape is the same node (§5.2, decision #88)', () => {
    const base = fixture('flowchart');
    const probed = `${base.trimEnd()}\n[Reach Port] -> [Set Sail]\n`;
    expect(added(base, probed)).toEqual(['warning:W_FLOWCHART_SHAPE_CONFLICT']);
  });

  it('state: a repeated name is the same state, one shape (§6, decision #88)', () => {
    const base = fixture('state');
    const probed = `${base.trimEnd()}\n\nSailing\n  -> Engaging\n`;
    expect(added(base, probed)).toEqual([]);
  });

  it.each(Object.keys(COLLAPSED_SITES))(
    '%s: the bare collapsed flag at the fold site adds nothing (§1.8)',
    (id) => {
      const base = fixture(id);
      const probed = collapsedProbe(base, id, 'collapsed');
      expect(probed, 'the site text is not in the fixture').not.toBeNull();
      expect(added(base, probed!)).toEqual([]);
    }
  );

  it.each(Object.keys(DEPENDENCY_LABEL_ACCEPT))(
    '%s: a dependency the slot reads adds nothing (§1.10, §13.9)',
    (id) => {
      const base = fixture(id);
      for (const site of DEPENDENCY_LABEL_ACCEPT[id]!) {
        const probed = edgeProbe(base, site);
        expect(probed, 'the site text is not in the fixture').not.toBeNull();
        expect(added(base, probed!), site[1]).toEqual([]);
      }
    }
  );

  it('KNOWN_NONCONFORMING only shrinks', () => {
    const size = CONSTRUCTS.reduce(
      (n, c) => n + KNOWN_NONCONFORMING[c].length,
      0
    );
    expect(size).toBe(KNOWN_NONCONFORMING_CEILING);
  });
});

describe.each(CONSTRUCTS)('language rule — %s', (construct) => {
  const rule = LANGUAGE_RULE[construct];
  const known = new Set(KNOWN_NONCONFORMING[construct]);

  it.each(IDS)(
    `%s: probe adds exactly ${rule.code} (${rule.severity})`,
    (id) => {
      const o = OUTCOMES.get(`${construct}|${id}`)!;
      if (o.kind === 'na') return;
      expect(
        o.kind,
        'no site for the probe: add one to the fixture or mark N/A'
      ).not.toBe('no-site');
      if (known.has(id)) {
        expect(
          o.kind,
          `${id} now conforms — remove it from KNOWN_NONCONFORMING and lower the ceiling`
        ).toBe('bad');
      } else {
        expect(o.kind === 'bad' ? o.got : []).toEqual(
          o.kind === 'bad' ? [`${rule.severity}:${rule.code}`] : []
        );
      }
    }
  );

  it('no type is both N/A and known-nonconforming', () => {
    for (const id of known)
      expect(NOT_APPLICABLE[construct][id]).toBeUndefined();
  });
});

// ── §1.9 fill family (#3452, decision #97) ── every type reads `fill-tint`,
// `fill-solid` and `fill-outline` in its header and adds no diagnostic, or it
// is on the §1.9 exemption list and warns W_UNKNOWN_DIRECTIVE once for each
// (the router drops the line). The solid-only tier reads `fill-solid` and
// `fill-tint` and warns on `fill-outline`. A new type is in neither list, so
// it must honour the family or be added here with its reason.
const FILL_FAMILY_EXEMPT: Record<string, string> = {
  map: 'region fills are the choropleth datum',
  infra: 'severity tints are the datum',
  'tech-radar': 'blip fills are the datum',
  comparison: 'cell tints are the good-to-bad ramp',
  dot: 'marks are solid dots and lines',
  slope: 'marks are solid dots and lines',
  'version-control': 'commits and branches are solid dots and lines',
  wordcloud: 'the marks are words',
  whiteboard: "each shape's own `fill:` key sets its fill",
  'live-link': 'a reference card, not a chart',
};
const FILL_SOLID_ONLY = new Set(['function', 'sankey']);
const FILL_TOKENS = ['fill-tint', 'fill-solid', 'fill-outline'] as const;

describe('group colour word — one slot on every [Group] line (§1.8, #3470)', () => {
  /** One `[Deck 1] <word>` group around the site's member. */
  const colorProbe = (id: string, word: string): string | null =>
    groupNestProbe(fixture(id), id, 1)?.replace(
      '[Deck 1]',
      `[Deck 1] ${word}`
    ) ?? null;

  it.each(Object.keys(GROUP_NEST_SITES))(
    '%s: `[Group] blue` adds no diagnostic',
    (id) => {
      const plain = groupNestProbe(fixture(id), id, 1);
      const probed = colorProbe(id, 'blue');
      expect(probed, 'the site text is not in the fixture').not.toBeNull();
      expect(added(plain!, probed!)).toEqual([]);
    }
  );

  it.each(Object.keys(GROUP_NEST_SITES))(
    '%s: `[Group] crimson` adds exactly W_INVALID_COLOR',
    (id) => {
      const plain = groupNestProbe(fixture(id), id, 1);
      const probed = colorProbe(id, 'crimson');
      expect(added(plain!, probed!)).toEqual(['warning:W_INVALID_COLOR']);
    }
  );
});

describe('universal flags — no-title and no-legend on every type (§1.9, #3508)', () => {
  // A no-op where the type draws no title or no legend, never a line the
  // parser reads as content or rejects.
  const cases = IDS.filter((id) =>
    existsSync(join(FIXTURE_DIR, `${id}.dgmo`))
  ).flatMap((id) => (['no-title', 'no-legend'] as const).map((f) => [id, f]));
  it.each(cases)('%s: `%s` in the header adds no diagnostic', (id, flag) => {
    const base = fixture(id);
    const l = base.split('\n');
    l.splice(1, 0, flag);
    expect(added(base, l.join('\n'))).toEqual([]);
  });
});

describe('fill family — honoured, or exempt and warned (§1.9)', () => {
  const W = 'warning:W_UNKNOWN_DIRECTIVE';
  const cases = IDS.filter((id) =>
    existsSync(join(FIXTURE_DIR, `${id}.dgmo`))
  ).flatMap((id) => FILL_TOKENS.map((t) => [id, t] as const));
  it.each(cases)('%s: %s', (id, token) => {
    const base = fixture(id);
    const l = base.split('\n');
    l.splice(1, 0, token);
    const warns =
      id in FILL_FAMILY_EXEMPT ||
      (FILL_SOLID_ONLY.has(id) && token === 'fill-outline');
    expect(added(base, l.join('\n'))).toEqual(warns ? [W] : []);
  });
});

// ── §1.5.1 tag treatments (#3507) ── on every type that reads a tag group, a
// treatment word either draws or warns W_TAG_TREATMENT_NOT_DRAWN; it never
// stays silent. DRAWS_TREATMENTS is the spec's table of which words draw.
const ALL_TREATMENTS = ['bold', 'faded', 'struck', 'dashed'] as const;
const BFS = ['bold', 'faded', 'struck'] as const;
const DRAWS_TREATMENTS: Record<string, readonly string[]> = {
  sequence: BFS,
  'boxes-and-lines': ALL_TREATMENTS,
  infra: BFS,
  c4: BFS,
  kanban: ALL_TREATMENTS,
  gantt: ALL_TREATMENTS,
  timeline: ALL_TREATMENTS,
  org: BFS,
  er: ALL_TREATMENTS,
  state: ALL_TREATMENTS,
};

describe('tag treatments — drawn, or warned (§1.5.1, #3507)', () => {
  const W = 'warning:W_TAG_TREATMENT_NOT_DRAWN';
  const plant = (s: string, value: string): string => {
    const l = s.split('\n');
    l.splice(1, 0, 'tag Probe as pz', `  ${value}`, '  New blue');
    return l.join('\n');
  };
  const tagTypes = IDS.filter(
    (id) =>
      existsSync(join(FIXTURE_DIR, `${id}.dgmo`)) &&
      !(id in NOT_APPLICABLE['tag-after-content'])
  );
  it('every type in the table reads tag groups', () => {
    for (const id of Object.keys(DRAWS_TREATMENTS))
      expect(tagTypes).toContain(id);
  });
  const cases = tagTypes.flatMap((id) =>
    ALL_TREATMENTS.map((t) => [id, t] as const)
  );
  it.each(cases)('%s: `Old %s red`', (id, word) => {
    const base = plant(fixture(id), 'Old red');
    expect(added(fixture(id), base)).toEqual([]);
    const drawn = (DRAWS_TREATMENTS[id] ?? []).includes(word);
    expect(added(base, plant(fixture(id), `Old ${word} red`))).toEqual(
      drawn ? [] : [W]
    );
  });
});

// ── §16.1 positive flags (#3464, decision #103) ── a data-chart flag only
// suppresses a part drawn by default (`no-*`). Two positive flags are named
// exceptions: org `show-sub-node-count` (decision #48) and line `values`
// (decision #103). Any other positive show-flag is a defect.
describe('positive flags — two named exceptions (§16.1, #3464)', () => {
  const rows = [...COMPLETION_REGISTRY].flatMap(([type, spec]) =>
    Object.keys(spec.directives).map((key) => `${type} ${key}`)
  );

  it('the only positive show-flags are org show-sub-node-count and line values', () => {
    expect(
      rows.filter((r) => /^\S+ (show-.*|values|all-values)$/.test(r)).sort()
    ).toEqual(['line values', 'org show-sub-node-count']);
  });

  it('line lists every option its parser reads, no-auto-y included', () => {
    expect(rows).toContain('line no-auto-y');
  });

  const LINE = 'line L\n@\n\nseries\n  A\n\nJan 1\nFeb 3\nMar 2';
  it('line `values` prints every point and draws no diagnostic', () => {
    const on = parseChart(LINE.replace('@', 'values'));
    expect(on.allValues).toBe(true);
    expect(on.diagnostics).toEqual([]);
    expect(parseChart(LINE.replace('@\n', '')).allValues).toBeUndefined();
  });

  it('`values` on another data chart is dropped silently, like any value-display flag', () => {
    for (const src of ['bar B', 'pie P', 'scatter S\n\nA 1 2\nB 2 3']) {
      const [head, ...rest] = src.split('\n');
      const body = rest.length ? rest.join('\n') : '\nA 1\nB 2';
      expect(parseDgmo(`${head}\nvalues\n${body}`).diagnostics, head).toEqual(
        parseDgmo(`${head}\n${body}`).diagnostics
      );
    }
  });
});

// ── §1.9 direction vs orientation (#3458, decision #100) ── `direction-*`
// names which way a laid-out chart flows and nothing else: only
// `direction-lr` and `direction-tb` exist. `orientation-*` names a cartesian
// axis flip, and is the only spelling of one. A rotation sense or a
// good-or-bad polarity takes its own word (`counterclockwise`,
// `lower-better`, `connector change`).
describe('direction and orientation — one meaning each (§1.9)', () => {
  const tokens = [
    ...[...COMPLETION_REGISTRY.entries()].flatMap(([id, spec]) =>
      Object.entries(spec.directives).flatMap(([t, d]) => [
        [id, t] as const,
        ...((d as { values?: readonly string[] }).values ?? []).map(
          (v) => [id, `${t} ${v}`] as const
        ),
      ])
    ),
    // The bare stems `direction` and `orientation` are highlight-only
    // entries for the family prefix, not options.
    ...DIRECTIVES_REGISTRY.filter(
      (e) => e.token !== 'direction' && e.token !== 'orientation'
    ).map((e) => ['*', e.token] as const),
  ];
  it('the only direction- options are direction-lr and direction-tb', () => {
    const bad = tokens
      .filter(
        ([, t]) =>
          /^direction\b/.test(t) && t !== 'direction-lr' && t !== 'direction-tb'
      )
      .map(([id, t]) => `${id}\t${t}`);
    expect(bad).toEqual([]);
  });
  it('the only orientation- options are orientation-horizontal and orientation-vertical', () => {
    const bad = tokens.filter(
      ([, t]) =>
        /^orientation\b/.test(t) &&
        t !== 'orientation-horizontal' &&
        t !== 'orientation-vertical'
    );
    expect(bad).toEqual([]);
  });
  it('no option word takes direction as its value', () => {
    expect(tokens.filter(([, t]) => / direction\b/.test(t))).toEqual([]);
  });
  it.each([
    ['cycle T\n\ndirection-counterclockwise\n\nA\nB\nC', 'counterclockwise'],
    ['waterfall T\nhorizontal\n\nA 1', 'orientation-horizontal'],
  ])('the removed spelling in %j warns and names %s', (src, fix) => {
    const ds = parseDgmo(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(['W_UNKNOWN_DIRECTIVE']);
    expect(ds[0]!.message).toContain(`'${fix}'`);
  });
  it('dot connector direction warns W_DOT_BAD_CONNECTOR', () => {
    const ds = parseDgmo(
      'dot T\nseries 2020, 2025\nconnector direction\n\nA 1 2\nB 3 2'
    ).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(['W_DOT_BAD_CONNECTOR']);
  });
});

describe('reused header words — one grammar per keyword (#3460, decision #101)', () => {
  const owners = (token: string): string[] =>
    [...COMPLETION_REGISTRY.entries()]
      .filter(([, spec]) => token in spec.directives)
      .map(([id]) => id)
      .sort();
  it('x-labels / y-labels belong to quadrant and swot; x-axis / y-axis do not', () => {
    for (const t of ['x-labels', 'y-labels'])
      expect(owners(t)).toEqual(['quadrant', 'swot']);
    for (const t of ['x-axis', 'y-axis']) {
      expect(owners(t)).not.toContain('quadrant');
      expect(owners(t)).not.toContain('swot');
    }
  });
  it('size is the canvas only: no chart type registers its own `size`', () => {
    expect(owners('size')).toEqual([]);
    expect(owners('word-size')).toEqual(['wordcloud']);
  });
  it.each([
    [
      'quadrant T\nx-axis Low, High\n\nA 0.2 0.8',
      'W_UNKNOWN_DIRECTIVE',
      'x-labels Low, High',
    ],
    [
      'swot\ny-axis In, Out\nstrengths\n  A\nweaknesses\n  B\nopportunities\n  C\nthreats\n  D',
      'W_UNKNOWN_DIRECTIVE',
      'y-labels In, Out',
    ],
    [
      'wordcloud T\nsize 14 80\n\nalpha 5\nbeta 3',
      'E_CANVAS_SIZE_INVALID',
      'word-size 14 80',
    ],
  ])('the old form in %j is %s naming %s', (src, code, fix) => {
    const ds = parseDgmo(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual([code]);
    expect(ds[0]!.message).toContain(fix);
  });
});

// ── §1.8 section headers (#3474, decision #108) ── A user-named section is a
// `[Name]` bracket, its colour word after the `]`. A section from a closed
// list leads with the keyword: swot `strengths`, swimlane `lane`, and the
// quadrant position on both quadrant charts, `top-left Tools blue`.
describe('section headers — bracket for a name, keyword for a closed list (§1.8, #3474)', () => {
  const RADAR = (header: string) =>
    `tech-radar R\nrings\n  Adopt\n\n${header}\n  CD ring: Adopt\ntop-left B\n  V ring: Adopt\nbottom-left C\n  K ring: Adopt\nbottom-right D\n  T ring: Adopt`;
  it.each([
    ['quadrant T\ntop-right Promote green\n\nA 0.2 0.8'],
    [RADAR('top-right Techniques green')],
    ['goal T\n[New customers] green\nactual 1\ntarget 2'],
  ])('the position-first or bracket form in %j is clean', (src) => {
    expect(parseDgmo(src).diagnostics).toEqual([]);
  });
  it('the removed `Name quadrant: position` header errors, naming the rewrite', () => {
    const ds = parseDgmo(
      RADAR('Techniques quadrant: top-right, color: green')
    ).diagnostics;
    expect(ds.map((d) => d.message)).toContainEqual(
      expect.stringContaining("'top-right Techniques green'")
    );
  });
});

// ── §1.8 group references (#3478, decision #110) ── A group is referenced
// with the sigil it is declared with. A `[Group]` is referenced in brackets
// (`-> [Group]`, `[Group].Task`, `era [Group] -> [Group]`); a swimlane `lane`
// is declared bare, so it is referenced bare (`Lane.Node`).
describe('group references — the sigil the group is declared with (§1.8, #3478)', () => {
  const GANTT = (ref: string) =>
    `gantt\nstart-date 2026-01-05\n[Backend]\n  API Design 5d\n[Frontend]\n  Wireframes 3d\n    -> ${ref}`;
  it.each([
    ['boxes-and-lines', 'boxes-and-lines\n[A]\n  x\n[B]\n  y\n[A] -> [B]'],
    ['sitemap', 'sitemap\nHome\n  -> [Port Market]\n[Port Market]\n  Shop'],
    ['gantt [Group].Task', GANTT('[Backend].API Design')],
    [
      'gantt era',
      'gantt\nstart-date 2026-01-05\n[Build]\n  Design 5d\n    -> Code 4d\nera [Build] -> [Build] Win',
    ],
    [
      'timeline [Group].Task',
      'timeline\n[Build]\n  Kickoff 1w\n[Ship]\n  Launch 1w\n    -> [Build].Kickoff 1w',
    ],
    [
      'swimlane Lane.Node',
      'swimlane\nlane Harbor\n  Inspect -> Ship\n  Ship\nlane Port\n  Inspect -> Harbor.Inspect',
    ],
  ])('%s is clean', (_name, src) => {
    expect(parseDgmo(src).diagnostics).toEqual([]);
  });
  it.each([
    [
      'gantt bare Group.Task',
      GANTT('Backend.API Design'),
      "'[Backend].API Design'",
    ],
    [
      'timeline bare Group.Task',
      'timeline\n[Build]\n  Kickoff 1w\n[Ship]\n  Launch 1w\n    -> Build.Kickoff',
      "'[Build].Kickoff'",
    ],
    [
      'gantt bare era group',
      'gantt\nstart-date 2026-01-05\n[Build]\n  Design 5d\nera Build -> Build Win',
      'nothing named "Build"',
    ],
    [
      'sitemap bare container',
      'sitemap\nHome\n  -> Port Market\n[Port Market]\n  Shop',
      'Port Market',
    ],
    [
      'swimlane bracketed lane',
      'swimlane\nlane Harbor\n  Inspect\nlane Port\n  Go -> [Harbor].Inspect',
      '[Harbor].Inspect',
    ],
  ])('%s is an error', (_name, src, says) => {
    const errs = parseDgmo(src).diagnostics.filter(
      (d) => d.severity === 'error'
    );
    expect(errs.map((d) => d.message)).toContainEqual(
      expect.stringContaining(says)
    );
  });
});

// ── §1.9 option words are lowercase (#3462, decision #102) ── A header option
// matches only as written in the registry. A capitalised or upper-case
// spelling is not the option: the type reads it as any other line (a node, a
// row, an unknown line), so a node can be named `Hide` or `Direction-lr`.
// Each pair plants the option at line 1 of the type's fixture three ways and
// asserts the capitalised and upper-case parses differ from the lowercase one
// — equal parses mean the parser folded the case. A pair whose lowercase
// option does not change the fixture's model is skipped.
describe('option words are lowercase (§1.9, #3462)', () => {
  // Registry entries that are body words, not header options: a shape,
  // element or section keyword names a thing the author draws, and these
  // chart types read it in any case on purpose (§19, §39, §40, §46).
  const BODY_WORDS: Record<string, readonly string[]> = {
    whiteboard: [
      'note',
      'image',
      'rectangle',
      'ellipse',
      'arrow',
      'ink',
      'text',
      'router',
      'switch',
      'firewall',
      'server',
      'access-point',
      'cloud',
      'globe',
      'lock',
      'user',
      'users',
      'laptop',
      'mobile',
      'storage',
    ],
    wireframe: [
      'chart',
      'nav',
      'tabs',
      'table',
      'image',
      'modal',
      'skeleton',
      'alert',
      'progress',
    ],
    swot: ['strengths', 'weaknesses', 'opportunities', 'threats'],
    pestle: [
      'political',
      'economic',
      'social',
      'technological',
      'legal',
      'environmental',
      'ethical',
      'demographic',
    ],
  };
  const ser = (v: unknown): string => {
    const seen = new WeakSet<object>();
    return JSON.stringify(v, (_k, x: unknown) => {
      if (x instanceof Map) return ['Map', [...x.entries()]];
      if (x instanceof Set) return ['Set', [...x]];
      if (typeof x === 'function') return 'fn';
      if (x && typeof x === 'object') {
        if (seen.has(x)) return 'cycle';
        seen.add(x);
      }
      return x;
    });
  };
  const cases = CHART_TYPE_REGISTRY.filter((d) =>
    existsSync(join(FIXTURE_DIR, `${d.id}.dgmo`))
  ).flatMap((d) => {
    const toks = new Set<string>();
    for (const [t, s] of Object.entries(
      COMPLETION_REGISTRY.get(d.id)?.directives ?? {}
    ))
      toks.add(s.values?.length ? `${t} ${s.values[0]}` : t);
    for (const e of DIRECTIVES_REGISTRY)
      if ((e.chartTypes as readonly string[] | undefined)?.includes(d.id))
        toks.add(e.token);
    // A token with no lowercase letter (event-line's `TBD`) has no other case.
    return [...toks]
      .filter((t) => /[a-z]/.test(t))
      .filter((t) => !BODY_WORDS[d.id]?.includes(t))
      .map((t) => [`${d.id}: ${t}`, d, t] as const);
  });
  it.each(cases)('%s', (_name, d, token) => {
    const base = fixture(d.id).split('\n');
    const parse = (line: string): string => {
      const l = [...base];
      l.splice(1, 0, line);
      return ser(d.parse(l.join('\n')));
    };
    const lower = parse(token);
    // An option that leaves this fixture's model as it was (a default, or a
    // flag the parser reads elsewhere) cannot show a fold: nothing to check.
    if (lower === parse('// probe')) return;
    const capital = token[0]!.toUpperCase() + token.slice(1);
    expect(parse(capital), `${capital} read as the option`).not.toBe(lower);
    expect(
      parse(token.toUpperCase()),
      'upper case read as the option'
    ).not.toBe(lower);
  });
});

describe('duration unit letters — one meaning each (§13.11, #3492, decision #118)', () => {
  const diag = (src: string) =>
    parseDgmo(src).diagnostics.map((d) => `${d.code ?? '?'} ${d.message}`);

  it('`s` is seconds on timeline', () => {
    const src = 'timeline\n2024-01-15 10:00:00 Boot duration: 45s';
    expect(diag(src)).toEqual([]);
  });

  it.each(['gantt', 'pert'])('%s: `sprint` is the sprint unit', (chart) => {
    const src = `${chart}\nstart-date 2026-01-05\nDesign 2sprint\nBuild 1sprint`;
    expect(diag(src).filter((d) => d.includes('sprint'))).toEqual([]);
  });

  it.each([
    ['gantt', '3s'],
    ['gantt', '3sp'],
    ['pert', '3s'],
    ['pert', '3sp'],
  ])('%s: the removed %s names 3sprint', (chart, token) => {
    const src = `${chart}\nstart-date 2026-01-05\nDesign ${token}`;
    expect(diag(src).some((d) => d.includes("'3sprint'"))).toBe(true);
  });
});

describe('date anchors — each word names what the date is (§2B.4, #3494, decision #120)', () => {
  const diag = (src: string) =>
    parseDgmo(src).diagnostics.map((d) => `${d.code ?? '?'} ${d.message}`);
  const span = (src: string) => {
    const p = parseCalendar(src);
    return [dayToIso(p.start), dayToIso(p.end)];
  };

  it.each([
    ['gantt', 'gantt\nstart-date 2026-01-05\nDesign 5d'],
    ['pert, forward', 'pert\nstart-date 2026-01-05\nDesign 5d'],
    ['pert, backward', 'pert\nend-date 2026-03-01\nDesign 5d'],
    ['countdown, one-shot', 'countdown Launch\ntarget 2027-01-15'],
    ['countdown, recurring', 'countdown Standup\nsince 2026-01-05\nevery week'],
    [
      'countdown, zone pin',
      'countdown Launch\ntarget 2027-01-15 09:00\ntz America/Denver',
    ],
    [
      'timeline, dates on rows',
      'timeline\n2026-01-05 Kickoff\n2026-03-03 Launch',
    ],
    ['event-line, dates on rows', 'event-line\n2026-01-05 v1\n2026-03-03 v2'],
    ['family, years on people', 'family\nJohn b: 1950, d: 2020'],
    ['clock, zone on the row', 'clock\nUTC-7 as Denver\nLondon'],
  ])('%s: the anchor reads clean', (_name, src) => {
    expect(diag(src)).toEqual([]);
  });

  it('pert takes one anchor: start-date or end-date, not both', () => {
    const src = 'pert\nstart-date 2026-01-05\nend-date 2026-03-01\nDesign 5d';
    expect(diag(src).some((d) => d.includes('not both'))).toBe(true);
  });

  it('countdown takes target or since, not both', () => {
    const src = 'countdown\ntarget 2027-01-05\nsince 2026-01-05';
    expect(diag(src).some((d) => d.includes('not both'))).toBe(true);
  });

  it('gantt `start` is removed and names start-date (decision #69)', () => {
    const src = 'gantt\nstart 2026-01-05\nDesign 5d';
    expect(diag(src)).toEqual([
      `W_UNKNOWN_DIRECTIVE "start 2026-01-05" is not a keyword here. Did you mean 'start-date 2026-01-05'?`,
    ]);
  });

  it('pert `start` names start-date', () => {
    const src = 'pert\nstart 2026-01-05\nDesign 5d';
    expect(diag(src).some((d) => d.includes("'start-date'"))).toBe(true);
  });

  it('calendar `year` is the span and the base year', () => {
    const src = 'calendar\nyear 2026\n07-04 Trip';
    expect(span(src)).toEqual(['2026-01-01', '2026-12-31']);
    expect(parseCalendar(src).events.map((e) => dayToIso(e.start))).toEqual([
      '2026-07-04',
    ]);
  });

  it('calendar `from` sets the span; `year` stays the base year', () => {
    expect(span('calendar\nfrom 2026-07-01\n03-10 Review')).toEqual([
      '2026-07-01',
      '2027-06-30',
    ]);
    // `year` reads the yearless `from`; the span is from, not the year.
    expect(span('calendar\nyear 2026\nfrom 07-01\n03-10 Review')).toEqual([
      '2026-07-01',
      '2027-06-30',
    ]);
    expect(
      span('calendar\nfrom 2026-01-01 -> 2026-03-31\n01-05 Kickoff')
    ).toEqual(['2026-01-01', '2026-03-31']);
  });

  it('`year` is the base year on the other date charts', () => {
    expect(diag('timeline\nyear 2026\nJan 5 Kickoff\nMar 3 Launch')).toEqual(
      []
    );
  });

  it.each([
    ['timeline', 'timeline\nstart-date 2026-01-05\n2026-02-01 X'],
    ['event-line', 'event-line\nstart-date 2026-01-05\n2026-02-01 X'],
    ['calendar', 'calendar\nstart-date 2026-01-05\n2026-02-01 X'],
    ['countdown', 'countdown\nstart-date 2026-01-05\ntarget 2027-01-05'],
    ['family', 'family\nstart-date 1900\nJohn b: 1950'],
  ])('%s: a borrowed `start-date` is reported, not read', (_name, src) => {
    expect(diag(src).some((d) => d.startsWith('W_UNKNOWN_DIRECTIVE'))).toBe(
      true
    );
  });

  it('calendar: a borrowed `since` is reported, not read', () => {
    expect(diag('calendar\nsince 2026-01-05\n2026-02-01 X').length).toBe(1);
  });

  it('clock: a borrowed `tz` names the row form', () => {
    expect(diag('clock\ntz America/Denver\nLondon')).toEqual([
      `W_UNKNOWN_DIRECTIVE "tz America/Denver" is not a keyword here. A clock row is its zone: write 'America/Denver' on its own line.`,
    ]);
  });
});

describe('number format — one directive on every value chart (§16.1.4, #3495)', () => {
  // A minimal body per chart type; the registry's `format` row is the list.
  const BODY: Record<string, string> = {
    arc: 'A -> B 5',
    bar: 'A 1',
    boxplot: '1 2 3 4 5',
    calendar: '2026-01-05 3',
    dot: 'A 1',
    function: 'f: x^2',
    funnel: 'A 10\nB 5',
    goal: 'actual 40\ntarget 100',
    heatmap: 'columns Mon, Tue\nA 1, 2',
    histogram: '1\n2\n3',
    line: 'A 1\nB 2',
    map: 'California heat: 5',
    pie: 'A 1',
    'polar-area': 'A 1',
    radar: 'A 1\nB 2\nC 3',
    sankey: 'A -> B 5',
    scatter: 'A 1 2',
    slope: 'period 2020 2024\nA 1 2',
    treemap: 'A 1',
    waterfall: 'Start 10\nB -2',
  };
  const typesOf = (token: string): string[] => {
    const e = DIRECTIVES_REGISTRY.find(
      (r) => r.token === token && r.category === 'directive'
    );
    return Array.isArray(e?.chartTypes) ? [...e.chartTypes] : [];
  };
  const diag = (src: string) =>
    parseDgmo(src).diagnostics.map((d) => `${d.code ?? '?'} ${d.message}`);

  it('the registry lists every value chart, and only those', () => {
    expect(typesOf('format').sort()).toEqual(Object.keys(BODY).sort());
  });

  it.each(Object.keys(BODY))('%s reads `format currency USD` clean', (t) => {
    expect(diag(`${t} X\nformat currency USD\n${BODY[t]}`)).toEqual([]);
  });

  it.each(Object.keys(BODY).filter((t) => t !== 'map'))(
    '%s reads `locale de-DE` clean',
    (t) => {
      expect(diag(`${t} X\nlocale de-DE\n${BODY[t]}`)).toEqual([]);
    }
  );

  it.each(Object.keys(BODY))('%s reads `unit` clean', (t) => {
    expect(diag(`${t} X\nunit kg\n${BODY[t]}`)).toEqual([]);
  });

  it.each(Object.keys(BODY))('%s warns on a format it cannot read', (t) => {
    expect(diag(`${t} X\nformat money\n${BODY[t]}`)).toEqual([
      'W_NUMBER_FORMAT_INVALID format: "money" is not a format — use currency, percent, compact or a quoted pattern — the line is ignored.',
    ]);
  });

  it('map keeps `locale` as its name scope, not a number locale', () => {
    const d = parseMap(
      'map X\nlocale US\nformat compact\nCalifornia heat: 5'
    ).directives;
    expect(d.locale).toBe('US');
    expect(d.numberFormat).toEqual({ kind: 'compact' });
  });
});

describe('label line break — `\\n` is label text on every parser (§1.18, #3504)', () => {
  // The renderers draw the break; tests/label-line-break-every-type.test.ts
  // probes every type. Here: the parser keeps the two characters and says
  // nothing about them.
  const SITES: Record<string, [string, string]> = {
    flowchart: ['Set Sail', 'Set\\nSail'],
    org: ['Blackbeard', 'Black\\nbeard'],
    pie: ['Sailors', 'Able\\nSailors'],
    gantt: ['Hull Repairs', 'Hull\\nRepairs'],
  };
  it.each(Object.keys(SITES))(
    '%s: a `\\n` in a label adds no diagnostic',
    (id) => {
      const [from, to] = SITES[id]!;
      const plain = fixture(id);
      expect(plain.includes(from), 'the site text is not in the fixture').toBe(
        true
      );
      expect(added(plain, plain.replace(from, to))).toEqual([]);
    }
  );
});

describe('`icon:` is reserved by no chart type (§1.4.3, #3509)', () => {
  // No chart draws an icon from a metadata key; whiteboard glyphs are their
  // own element, not a key. So `icon:` warns as an unknown key everywhere.
  const SITES: Record<string, [string, string]> = {
    infra: ['\nSignalFlags\n', '\nSignalFlags icon: flag\n'],
    cycle: ['Scout\n', 'Scout color: green, icon: flag\n'],
  };
  it.each(Object.keys(SITES))(
    '%s: `icon:` adds exactly W_UNKNOWN_METADATA_KEY',
    (id) => {
      const [from, to] = SITES[id]!;
      const plain = fixture(id);
      expect(plain.includes(from), 'the site text is not in the fixture').toBe(
        true
      );
      expect(added(plain, plain.replace(from, to))).toEqual([
        'warning:W_UNKNOWN_METADATA_KEY',
      ]);
    }
  );
});

// ── §1.19 shape words (#3511, decision #136) ── a symbol several types draw
// has one name. The whiteboard's page-with-a-wave is `document`, as on the
// flowchart; `file` is no keyword and its did-you-mean names `document`.
describe('shape words — one name per symbol (§1.19, #3511)', () => {
  it('whiteboard `document` draws the document shape', () => {
    const p = parseWhiteboard(
      'whiteboard\ndocument Spec at: 0 0, size: 120 80'
    );
    expect(p.diagnostics).toEqual([]);
    expect(p.elements[0]).toMatchObject({ kind: 'shape', shape: 'document' });
  });

  it('whiteboard `file` is E_UNRECOGNIZED_LINE suggesting `document`', () => {
    const p = parseWhiteboard('whiteboard\nfile Spec at: 0 0, size: 120 80');
    expect(p.diagnostics.map((d) => d.code)).toEqual(['E_UNRECOGNIZED_LINE']);
    expect(p.diagnostics[0]!.message).toMatch(/Did you mean 'document'\?/);
    expect(p.elements).toEqual([]);
  });

  it('database and queue are shape words on sequence, c4 and whiteboard', () => {
    for (const word of ['database', 'queue']) {
      expect(
        parseWhiteboard(`whiteboard\n${word} X at: 0 0, size: 80 60`)
          .diagnostics
      ).toEqual([]);
      expect(
        parseDgmo(`sequence S\nX is a ${word}\nA -hi-> X`).diagnostics
      ).toEqual([]);
      expect(
        parseDgmo(`c4 C\nX is a container is a ${word}`).diagnostics
      ).toEqual([]);
    }
  });
});

// §1.9 "Picking one of several modes" (decision #99, #3456): each kind of
// choice has one form. These guard the completion registry, which lists every
// header option, against a new option written the wrong way.
describe('enumerated header options — one form per kind of choice (§1.9)', () => {
  // A `key value` with one listed value is allowed only where the key is
  // shared with another chart type, or its value comes from a larger set.
  const ONE_VALUE_KEY_VALUE: Record<string, string> = {
    'heatmap scale': 'shared with map (`scale diverging|binned`)',
    'line stack': 'shared with bar (`stack 100%|diverging`)',
    'er notation': 'a notation system; more than one exists',
  };
  // A `key-choice` family is for a set several chart types share.
  const SHARED_FAMILIES = new Set([
    'direction',
    'fill',
    'legend',
    'orientation',
  ]);
  // Keys that share a first word but each take a value: not a family.
  const VALUED_KEYS = new Set(['bin', 'default', 'sprint']);

  const rows = [...COMPLETION_REGISTRY].flatMap(([type, spec]) =>
    Object.entries(spec.directives).map(([key, v]) => ({ type, key, v }))
  );

  it('no option is `key on|off`: a two-state option is a bare word', () => {
    const bad = rows.filter(
      (r) => r.v.values?.includes('on') || r.v.values?.includes('off')
    );
    expect(bad.map((r) => `${r.type} ${r.key}`)).toEqual([]);
  });

  it('a one-value `key value` is a shared key or a larger set, else a bare word', () => {
    const bad = rows.filter(
      (r) =>
        r.v.values?.length === 1 &&
        !(`${r.type} ${r.key}` in ONE_VALUE_KEY_VALUE)
    );
    expect(bad.map((r) => `${r.type} ${r.key}`)).toEqual([]);
  });

  it('a `key-choice` family with two or more members is a shared family', () => {
    const byPrefix = new Map<string, Set<string>>();
    for (const r of rows) {
      const m = /^([a-z]+)-([a-z]+)$/.exec(r.key);
      if (!m || r.key.startsWith('no-') || r.v.values) continue;
      let set = byPrefix.get(`${r.type} ${m[1]}`);
      if (!set) byPrefix.set(`${r.type} ${m[1]}`, (set = new Set()));
      set.add(r.key);
    }
    const bad = [...byPrefix]
      .filter(
        ([k, keys]) =>
          keys.size > 1 &&
          !SHARED_FAMILIES.has(k.split(' ')[1]!) &&
          !VALUED_KEYS.has(k.split(' ')[1]!)
      )
      .map(([k, keys]) => `${k}: ${[...keys].join(' ')}`);
    expect(bad).toEqual([]);
  });

  it.each([
    ['arc', 'chord', 'layout chord', 'arc A\n@\n\nA -> B 5'],
    [
      'waterfall',
      'lower-better',
      'direction down',
      'waterfall W\n@\n\nA 10 total\nB +5',
    ],
    [
      'qr',
      'maps google',
      'maps-google',
      'qr Q\nplace\n  address: 9 Quay Road\n@',
    ],
    [
      'sequence',
      'no-activations',
      'activations off',
      'sequence S\n@\n\nA -hi-> B',
    ],
  ])('%s: `%s` is read, the old `%s` is not', (_t, now, old, src) => {
    expect(parseDgmo(src.replace('@', now)).diagnostics).toEqual([]);
    expect(parseDgmo(src.replace('@', old)).diagnostics.length).toBeGreaterThan(
      0
    );
  });
});
