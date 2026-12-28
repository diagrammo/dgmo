// A colour word after `[Group]` colours the group on every chart type
// (diagrammo/diagrammo#3470, spec §1.8, decision #106). A wrong colour warns
// W_INVALID_COLOR and is dropped, and the line stays a group. The
// conformance suite probes the grouping types once; this file pins each form.

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { parseSitemap } from '../src/sitemap/parser';
import { parseOrg } from '../src/org/parser';
import { parseGantt } from '../src/gantt/parser';
import { parsePert } from '../src/pert/parser';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { parseBlock } from '../src/block/parser';
import { parseJourneyMap } from '../src/journey-map/parser';
import { parseInfra } from '../src/infra/parser';
import { parseC4 } from '../src/c4/parser';
import { parseKanban } from '../src/kanban/parser';
import { parseState } from '../src/graph/state-parser';
import { parseEventLine } from '../src/event-line/parser';
import { parseComparison } from '../src/comparison/parser';
import { parseTimeline } from '../src/timeline/viz-parser';

const PARSE: Record<string, (src: string) => unknown> = {
  gantt: parseGantt,
  pert: parsePert,
  sitemap: parseSitemap,
  sequence: parseSequenceDgmo,
  'boxes-and-lines': parseBoxesAndLines,
  block: parseBlock,
  org: parseOrg,
  'journey-map': parseJourneyMap,
  infra: parseInfra,
  c4: parseC4,
  kanban: parseKanban,
  state: parseState,
  'event-line': parseEventLine,
  comparison: parseComparison,
  timeline: parseTimeline,
};

/** Each form: source with a `blue` (comparison: `purple`) group, and its name. */
const FORMS: Record<string, { src: string; name: string; word: string }> = {
  gantt: {
    name: 'Outer',
    word: 'blue',
    src: 'gantt Harbor Refit\nstart-date 1718-06-01\n\nHull Repairs 12bd\n  -> Rigging Overhaul 8bd\nDeck Sealing 5bd\n[Outer] blue\n  Paint the Hull 3bd\n',
  },
  pert: {
    name: 'Outer',
    word: 'blue',
    src: 'pert Voyage to the Atoll\n\nsail to atoll 4 5 7\nrecruit crew 1 2 4\n  -> sail to atoll\n[Outer] blue\n  scrub the decks 1 2 3\n',
  },
  sitemap: {
    name: 'Outer',
    word: 'blue',
    src: 'sitemap Pirate Bay Trading Co.\n\nHome\n  Shop\n    -buy-> Checkout\n  Checkout\n[Outer] blue\n  Lookout\n',
  },
  sequence: {
    name: 'Outer',
    word: 'blue',
    src: 'sequence Treasure Claim\n\n[Outer] blue\n  ClaimAPI\n\nUser -Claim-> ClaimAPI\n',
  },
  'boxes-and-lines': {
    name: 'Outer',
    word: 'blue',
    src: 'boxes-and-lines Pirate Fleet Command\n\nFlagship\n  -orders-> Watchtower\n  -orders-> Signal Flags\n[Outer] blue\n  Lookout\n',
  },
  block: {
    name: 'Outer',
    word: 'blue',
    src: 'block Web\n\n[Outer] blue\n  [Auth] [Orders]\n',
  },
  org: {
    name: 'Outer',
    word: 'blue',
    src: 'org The Dread Fleet\n\nBlackbeard\n  Anne Bonny\n    Cannonball Pete\n    Cutlass Jim\n  Calico Rackham\n  [Outer] blue\n    Powder Monkey\n',
  },
  'journey-map': {
    name: 'The Prize',
    word: 'blue',
    src: "journey-map A Cabin Boy's First Voyage\n\n[The Tempest]\n  Caught in a squall score: 1, emotion: Terrified\n  Dawn, and she still floats score: 3, emotion: Relieved\n\n[The Prize] blue\n  Strike the colors score: 5, emotion: Triumphant\n",
  },
  infra: {
    name: 'Outer',
    word: 'blue',
    src: 'infra Pirate Communication Network\n\nedge\n  rps: 200\n  -> SignalFlags\n\nSignalFlags\n  description: Flag semaphore relay between ships\n  latency-ms: 30000\n  -> Flagship\n\nFlagship\n  max-rps: 50\n  latency-ms: 5000\n[Outer] blue\n  Flagship\n',
  },
  c4: {
    name: 'Outer',
    word: 'blue',
    src: 'c4 Map\n\nCaptain is a person\nShip is a system\n  [Outer] blue\n    Deck is a container\n',
  },
  kanban: {
    name: 'Outer',
    word: 'blue',
    src: 'kanban Crew Tasks\n\n[Backlog]\n  Reinforce the gunwales\n[In Progress]\n  Caulk the hull seams\n[Done]\n  Inventory the hold\n[Outer] blue\n  Patch the sails\n',
  },
  state: {
    name: 'Outer',
    word: 'blue',
    src: 'state Ship Battle Lifecycle\n\n[*] -> Sailing\n\nSailing\n  -enemy spotted-> Engaging\n\nEngaging\n  -enemy strikes colours-> Sailing\n  -outgunned-> [*]\n[Outer] blue\n  Moored\n    -cast off-> Sailing\n',
  },
  'event-line': {
    name: 'Outer',
    word: 'blue',
    src: 'event-line Product Milestones\n\n2019-09 Private beta\n  First fifty users kick the tires.\n2021-01 Public launch\n  Open to everyone, no waitlist.\n[Outer] blue\n  2022-03 Pricing change\n',
  },
  comparison: {
    name: 'People',
    word: 'purple',
    src: 'comparison C\ncriteria\n  [People] purple\n    Speed\n  Cost\n\nAlpha\n  Speed: full\n  Cost: half\n',
  },
  timeline: {
    name: 'Blackbeard',
    word: 'blue',
    src: 'timeline Golden Age of Piracy\n\nera 1717-01 -> 1718-12 Royal Navy Response\nmarker 1718-05 Rogers arrives in Nassau\n\n[Blackbeard] blue\n  1717-03 -> 1717-09 Blockade of Charles Town\n  1718-11 Last stand at Ocracoke\n',
  },
};

/** The colour on the first object named `name` anywhere in the parse result. */
function groupOf(result: unknown, name: string): { color?: string } | null {
  const seen = new Set<unknown>();
  const walk = (o: unknown): { color?: string } | null => {
    if (!o || typeof o !== 'object' || seen.has(o)) return null;
    seen.add(o);
    const r = o as Record<string, unknown>;
    for (const k of ['name', 'label'])
      if (typeof r[k] === 'string' && (r[k] as string).trim() === name)
        return r as { color?: string };
    for (const v of Object.values(r)) {
      const hit = walk(v);
      if (hit) return hit;
    }
    return null;
  };
  return walk(result);
}

const codes = (src: string) =>
  parseDgmo(src).diagnostics.map((d) => `${d.severity}:${d.code ?? '?'}`);

describe('[Group] colour word (§1.8, #3470)', () => {
  it.each(Object.keys(FORMS))('%s: the colour word colours the group', (id) => {
    const { src, name } = FORMS[id]!;
    expect(codes(src)).toEqual([]);
    const group = groupOf(PARSE[id]!(src), name);
    expect(group, 'the group is parsed').not.toBeNull();
    expect(group!.color).toBeDefined();
  });

  it.each(Object.keys(FORMS))(
    '%s: a wrong colour warns W_INVALID_COLOR and the line stays a group',
    (id) => {
      const { src, name, word } = FORMS[id]!;
      const bad = src.replace(`${name}] ${word}`, `${name}] crimson`);
      expect(bad).not.toBe(src);
      expect(codes(bad)).toEqual(['warning:W_INVALID_COLOR']);
      const group = groupOf(PARSE[id]!(bad), name);
      expect(group, 'the group is parsed').not.toBeNull();
      expect(group!.color ?? undefined).toBeUndefined();
    }
  );

  it('sitemap: text inside the brackets is name text', () => {
    const r = parseSitemap('sitemap S\n\nHome\n[Admin red]\n  Users\n');
    expect(groupOf(r, 'Admin red')).not.toBeNull();
    expect(groupOf(r, 'Admin red')!.color).toBeUndefined();
  });

  it('org: a word after `]` that is not a colour keeps the line a person', () => {
    const r = parseOrg('org O\n\nCaptain\n  [Crew] aboard\n');
    const person = groupOf(r, '[Crew] aboard') as { isContainer?: boolean };
    expect(person?.isContainer).toBe(false);
  });

  it('order is colour, metadata, then collapsed', () => {
    const r = parseOrg('org O\n\nCaptain\n  [Deck] blue collapsed\n    Pete\n');
    const deck = groupOf(r, 'Deck') as { color?: string; collapsed?: boolean };
    expect(deck.color).toBeDefined();
    expect(deck.collapsed).toBe(true);
  });
});
