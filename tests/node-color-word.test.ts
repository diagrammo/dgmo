// node-color-word.test.ts — which nodes take a trailing colour word
// (diagrammo/diagrammo#3502, spec §1.5 "Which nodes take a colour word",
// decision #127).
//
// One case per row of the spec table. A type in PEELS colours the node from
// `Alpha red`; a type in KEEPS leaves `Alpha red` as the name and colours
// nothing. KEEPS_WITH_META repeats the keep check with same-line metadata,
// the path that used to peel the word and then drop it (#3502).

import { describe, it, expect } from 'vitest';
import { chartTypeParsers } from '../src/dgmo-router';

const PARSERS = new Map(chartTypeParsers);

type Hit = { label: string; color: unknown };

/** Every string field that names the probe node, with its node's colour. */
function hits(parsed: unknown, re: RegExp): Hit[] {
  const out: Hit[] = [];
  const seen = new Set<unknown>();
  const walk = (o: unknown) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (o instanceof Map) {
      for (const v of o.values()) walk(v);
      return;
    }
    const rec = o as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (k === 'diagnostics' || k === 'error') continue;
      if (
        typeof v === 'string' &&
        ['label', 'name', 'title', 'text', 'displayName', 'p1', 'p2'].includes(
          k
        ) &&
        re.test(v)
      ) {
        const meta = rec['metadata'] as Record<string, unknown> | undefined;
        out.push({ label: v, color: rec['color'] ?? meta?.['color'] });
      } else walk(v);
    }
  };
  walk(parsed);
  return out;
}

function parse(src: string): unknown {
  const id = src.slice(0, src.indexOf(' '));
  const fn = PARSERS.get(id);
  if (!fn) throw new Error(`no parser for ${id}`);
  return fn(src);
}

const T = 'tag Team as tm\n  Core\n';

/** The word colours the node: label `Alpha`, a colour set. */
const PEELS: [string, string][] = [
  ['cycle', 'cycle T\nAlpha red\nBeta\n'],
  ['mindmap', 'mindmap T\nAlpha red\n  Beta\n'],
  ['pyramid', 'pyramid T\nAlpha red\nBeta\n'],
  ['ring', 'ring T\nAlpha red\nBeta\n'],
  ['sitemap', 'sitemap T\nAlpha red\n  Beta\n'],
  ['er', 'er T\nAlpha red\n  id int pk\n'],
  ['class', 'class T\nAlpha red\n  + id: int\n'],
  ['venn', 'venn T\nAlpha red\nBeta\n'],
  ['family', 'family T\n\nAlpha red b: 1638, sex: m\n'],
  ['event-line', 'event-line T\n2019-09 Alpha red\n'],
  ['swimlane', 'swimlane T\nlane W\n  Alpha red -> Beta\n  Beta\n'],
  ['gantt', 'gantt T\nstart-date 2026-01-01\nAlpha 5bd red\n'],
  ['map', 'map T\nTexas red\n'],
  ['journey-map', 'journey-map T\npersona Alpha red\n[P]\n  Step score: 3\n'],
];

/** The word stays in the name: label `Alpha red`, no colour. */
const KEEPS: [string, string][] = [
  ['org', 'org T\nAlpha red\n  Beta\n'],
  ['boxes-and-lines', 'boxes-and-lines T\nAlpha red\n  -x-> Beta\n'],
  ['c4', 'c4 T\nAlpha red is a person\n'],
  ['sequence', 'sequence T\nAlpha red -hi-> Beta\n'],
  ['timeline', 'timeline T\n2019-09 Alpha red\n'],
  ['kanban', 'kanban T\n[Todo]\n  Alpha red\n'],
  ['pert', 'pert T\nAlpha red 1 2 3\n'],
  ['ownership', 'ownership T\nAlpha red\n  100% Beta\n'],
  ['infra', 'infra T\nedge\n  -> Alpha red\nAlpha red\n'],
  ['bracket', 'bracket T\nAlpha red vs Beta\n'],
  [
    'tech-radar',
    'tech-radar T\nrings\n  Adopt\ntop-right A\n  Adopt\n    Alpha red\n',
  ],
  ['journey-map', 'journey-map T\n[P]\n  Alpha red score: 3\n'],
  ['treemap', 'treemap T\nAlpha red\n  Beta 3\n'],
  ['quadrant', 'quadrant T\nAlpha red 0.9 0.95\n'],
  ['comparison', 'comparison T\ncriteria\n  Speed\nAlpha red\n  Speed: full\n'],
  ['raci', 'raci T\nroles\n  Cap\nAlpha red\n  Cap: R\n'],
  ['block', 'block T\n[Alpha red] [Beta]\n'],
  ['state', 'state T\nAlpha red\n  -> Beta\n'],
  ['swot', 'swot T\nstrengths\n  Alpha red\n'],
  ['pestle', 'pestle T\npolitical\n  + Alpha red\n'],
  ['flowchart', 'flowchart T\n[Alpha red] -> [Beta]\n'],
];

/** The same keep, with same-line metadata after the word (#3502). */
const KEEPS_WITH_META: [string, string][] = [
  ['org', `org T\n${T}Alpha red tm: Core\n  Beta\n`],
  ['boxes-and-lines', `boxes-and-lines T\n${T}Alpha red tm: Core\n`],
  ['c4', 'c4 T\nAlpha red is a person description: hi\n'],
  ['sequence', `sequence T\n${T}Alpha red tm: Core\nAlpha red -hi-> Beta\n`],
  ['kanban', `kanban T\n${T}[Todo]\n  Alpha red tm: Core\n`],
  ['pert', `pert T\n${T}Alpha red 1 2 3 tm: Core\n`],
  ['bracket', `bracket T\n${T}Alpha red tm: Core\nAlpha red vs Beta\n`],
  [
    'tech-radar',
    'tech-radar T\nrings\n  Adopt\ntop-right A\n  Alpha red ring: Adopt\n',
  ],
  ['journey-map', 'journey-map T\n[P]\n  Alpha red score: 3, emotion: Calm\n'],
  ['treemap', `treemap T\n${T}Alpha red 5 tm: Core\n`],
];

describe('node colour word (§1.5, decision #127)', () => {
  it.each(PEELS)('%s: the colour word colours the node', (_id, src) => {
    const found = hits(parse(src), /Alpha|Texas/);
    expect(found.length, 'probe node not found').toBeGreaterThan(0);
    expect(found.some((h) => /^(Alpha|Texas)$/.test(h.label) && h.color)).toBe(
      true
    );
    expect(found.some((h) => /red$/.test(h.label))).toBe(false);
  });

  it.each([...KEEPS, ...KEEPS_WITH_META])(
    '%s: the colour word stays in the name',
    (_id, src) => {
      const found = hits(parse(src), /Alpha/);
      expect(found.length, 'probe node not found').toBeGreaterThan(0);
      expect(found.some((h) => h.label === 'Alpha red')).toBe(true);
      expect(found.filter((h) => h.label === 'Alpha')).toEqual([]);
      expect(found.filter((h) => h.label === 'Alpha red' && h.color)).toEqual(
        []
      );
    }
  );

  // These two keep the colour beside the name rather than on a node object.
  it('raci: a role takes the colour word', () => {
    const r = parse('raci T\nroles\n  Alpha red\nTask\n  Alpha: R\n') as {
      roleDisplayNames: string[];
      roleColors: (string | null)[];
    };
    expect(r.roleDisplayNames).toEqual(['Alpha']);
    expect(r.roleColors[0]).toBeTruthy();
  });

  it('sankey: a node takes the colour word', () => {
    const r = parse('sankey T\nAlpha red\nAlpha -> Beta 5\n') as {
      nodeColors: Record<string, string>;
    };
    expect(Object.keys(r.nodeColors)).toEqual(['Alpha']);
  });

  it('treemap: a colour word after the value stays in the name', () => {
    const found = hits(parse('treemap T\nAlpha 5 red\nBeta 3\n'), /Alpha/);
    expect(found.map((h) => h.label)).toContain('Alpha 5 red');
  });
});
