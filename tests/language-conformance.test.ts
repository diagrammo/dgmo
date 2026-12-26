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
import { parseDgmo } from '../src/dgmo-router';
import { listDiagnosticCodes } from '../src/diagnostics-registry';
import {
  LANGUAGE_RULE,
  type RuleConstruct,
} from '../src/language-rule-diagnostics';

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

// ── Probes ── each returns the probed source, or null when the fixture has no
// site for it (the type must then be listed in NOT_APPLICABLE).
const PROBES: Record<RuleConstruct, (src: string) => string | null> = {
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
  // A colour outside the 11 names, in the trailing-colour slot of the last
  // element line (before its metadata, if it has any).
  'invalid-color': (s) => {
    const l = s.trimEnd().split('\n');
    const i = lastContentLine(l);
    if (i < 0) return null;
    const m = /\s[\w-]+: /.exec(l[i]);
    l[i] = m
      ? `${l[i].slice(0, m.index)} crimson${l[i].slice(m.index)}`
      : `${l[i]} crimson`;
    return `${l.join('\n')}\n`;
  },
  // The first arrow in the fixture becomes `=>`, which no type accepts.
  'unsupported-arrow': (s) => (s.includes('->') ? s.replace('->', '=>') : null),
  // The first `[Group]` header loses its closing bracket.
  'unclosed-bracket': (s) => {
    const l = s.split('\n');
    const i = l.findIndex((x, j) => j > 0 && /^\s*\[(?!\*)[^\]]+\]/.test(x));
    if (i < 0) return null;
    const k = l[i].lastIndexOf(']');
    l[i] = l[i].slice(0, k) + l[i].slice(k + 1);
    return l.join('\n');
  },
  // A universal option after the first content line.
  'option-after-content': (s) => `${s.trimEnd()}\nno-legend\n`,
  // A tag group heading after the last content line (no entries, so only the
  // heading is probed).
  'tag-after-content': (s) => `${s.trimEnd()}\ntag Zone\n`,
};

const BARE_LINE_IS_ELEMENT =
  'a bare line is a legal element on this type, so no line is unrecognized';
const NO_GROUP = 'the fixture has no [Group] header to leave open';
const NO_ARROW = 'the fixture has no arrow to misspell';
const NO_ELEMENTS = 'the type has no element line to carry it';
const NO_TAGS =
  'the type takes no tag group (language reference, the tag-group rule)';

const NOT_APPLICABLE: Record<RuleConstruct, Record<string, string>> = {
  'unrecognized-line': Object.fromEntries(
    [
      'boxes-and-lines',
      'clock',
      'comparison',
      'cycle',
      'family',
      'journey-map',
      'mindmap',
      'org',
      'ownership',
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
  },
  'invalid-color': {
    'live-link': NO_ELEMENTS,
    countdown: NO_ELEMENTS,
    goal: NO_ELEMENTS,
    qr: NO_ELEMENTS,
  },
  'unsupported-arrow': Object.fromEntries(
    [
      'bar',
      'block',
      'body',
      'boxplot',
      'bracket',
      'calendar',
      'class',
      'clock',
      'comparison',
      'countdown',
      'cycle',
      'dot',
      'er',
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
      'map',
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
      'sankey',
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
  'unclosed-bracket': Object.fromEntries(
    [
      'bar',
      'body',
      'boxes-and-lines',
      'bracket',
      'c4',
      'calendar',
      'class',
      'clock',
      'comparison',
      'countdown',
      'cycle',
      'dot',
      'er',
      'event-line',
      'family',
      'flowchart',
      'function',
      'funnel',
      'gantt',
      'goal',
      'heatmap',
      'histogram',
      'infra',
      'line',
      'live-link',
      'map',
      'mindmap',
      'org',
      'ownership',
      'pert',
      'pestle',
      'pie',
      'polar-area',
      'pyramid',
      'qr',
      'quadrant',
      'raci',
      'radar',
      'ring',
      'sankey',
      'scatter',
      'sequence',
      'sitemap',
      'slope',
      'state',
      'swimlane',
      'swot',
      'tech-radar',
      'treemap',
      'venn',
      'version-control',
      'waterfall',
      'whiteboard',
      'wireframe',
      'wordcloud',
    ].map((id) => [id, NO_GROUP])
  ),
  'option-after-content': {
    'live-link': 'a live link is one line; it has no content to come after',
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
};

// Pairs that do not conform yet. Each follow-up row removes its own.
const KNOWN_NONCONFORMING: Record<RuleConstruct, readonly string[]> = {
  'unrecognized-line': [
    'arc',
    'bar',
    'block',
    'body',
    'boxplot',
    'bracket',
    'c4',
    'calendar',
    'class',
    'countdown',
    'dot',
    'er',
    'event-line',
    'flowchart',
    'function',
    'funnel',
    'gantt',
    'goal',
    'heatmap',
    'histogram',
    'infra',
    'kanban',
    'line',
    'live-link',
    'map',
    'pert',
    'pestle',
    'pie',
    'polar-area',
    'qr',
    'quadrant',
    'radar',
    'scatter',
    'sequence',
    'slope',
    'swimlane',
    'swot',
    'tech-radar',
    'timeline',
    'waterfall',
    'whiteboard',
  ],
  'unknown-option': [
    'arc',
    'bar',
    'block',
    'body',
    'boxes-and-lines',
    'boxplot',
    'bracket',
    'c4',
    'calendar',
    'class',
    'clock',
    'comparison',
    'countdown',
    'cycle',
    'dot',
    'er',
    'event-line',
    'family',
    'flowchart',
    'function',
    'funnel',
    'gantt',
    'goal',
    'heatmap',
    'histogram',
    'infra',
    'journey-map',
    'kanban',
    'line',
    'live-link',
    'map',
    'mindmap',
    'ownership',
    'pert',
    'pestle',
    'pie',
    'polar-area',
    'pyramid',
    'qr',
    'quadrant',
    'raci',
    'radar',
    'ring',
    'sankey',
    'scatter',
    'sequence',
    'sitemap',
    'slope',
    'state',
    'swimlane',
    'swot',
    'tech-radar',
    'timeline',
    'treemap',
    'venn',
    'version-control',
    'waterfall',
    'whiteboard',
    'wireframe',
    'wordcloud',
  ],
  'unknown-metadata-key': [
    'arc',
    'block',
    'body',
    'boxes-and-lines',
    'bracket',
    'c4',
    'calendar',
    'class',
    'clock',
    'comparison',
    'cycle',
    'dot',
    'er',
    'event-line',
    'family',
    'gantt',
    'infra',
    'journey-map',
    'kanban',
    'map',
    'mindmap',
    'org',
    'ownership',
    'pert',
    'pestle',
    'pyramid',
    'quadrant',
    'raci',
    'ring',
    'sequence',
    'sitemap',
    'slope',
    'state',
    'swimlane',
    'swot',
    'tech-radar',
    'timeline',
    'treemap',
    'venn',
    'version-control',
    'waterfall',
    'whiteboard',
    'wireframe',
    'wordcloud',
  ],
  'invalid-color': [
    'arc',
    'bar',
    'block',
    'body',
    'boxes-and-lines',
    'boxplot',
    'bracket',
    'c4',
    'calendar',
    'class',
    'clock',
    'comparison',
    'cycle',
    'dot',
    'er',
    'event-line',
    'family',
    'flowchart',
    'function',
    'funnel',
    'gantt',
    'heatmap',
    'histogram',
    'infra',
    'journey-map',
    'kanban',
    'line',
    'map',
    'mindmap',
    'org',
    'ownership',
    'pert',
    'pestle',
    'pie',
    'polar-area',
    'pyramid',
    'quadrant',
    'raci',
    'radar',
    'ring',
    'scatter',
    'sequence',
    'sitemap',
    'slope',
    'state',
    'swimlane',
    'swot',
    'tech-radar',
    'timeline',
    'treemap',
    'venn',
    'version-control',
    'waterfall',
    'whiteboard',
    'wireframe',
    'wordcloud',
  ],
  'unsupported-arrow': [
    'arc',
    'boxes-and-lines',
    'c4',
    'flowchart',
    'gantt',
    'infra',
    'ownership',
    'pert',
    'sequence',
    'sitemap',
    'state',
    'swimlane',
    'timeline',
  ],
  'unclosed-bracket': [
    'arc',
    'block',
    'boxplot',
    'journey-map',
    'kanban',
    'timeline',
  ],
  'option-after-content': [
    'arc',
    'bar',
    'block',
    'body',
    'boxes-and-lines',
    'boxplot',
    'bracket',
    'c4',
    'calendar',
    'class',
    'clock',
    'comparison',
    'countdown',
    'cycle',
    'dot',
    'er',
    'event-line',
    'family',
    'flowchart',
    'function',
    'funnel',
    'gantt',
    'goal',
    'heatmap',
    'histogram',
    'infra',
    'journey-map',
    'kanban',
    'line',
    'map',
    'mindmap',
    'ownership',
    'pert',
    'pestle',
    'pie',
    'polar-area',
    'pyramid',
    'qr',
    'quadrant',
    'raci',
    'radar',
    'ring',
    'sankey',
    'scatter',
    'sequence',
    'sitemap',
    'slope',
    'state',
    'swimlane',
    'swot',
    'tech-radar',
    'timeline',
    'treemap',
    'venn',
    'version-control',
    'waterfall',
    'whiteboard',
    'wireframe',
    'wordcloud',
  ],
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
};

/**
 * Lower this when you shrink KNOWN_NONCONFORMING. Never raise it, except in
 * the change that adds a construct (#3427 raised it by its own list).
 */
const KNOWN_NONCONFORMING_CEILING = 296;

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
  const probed = PROBES[construct](base);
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
