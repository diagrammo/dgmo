import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { parseOrg } from '../src/org/parser';
import { layoutOrg } from '../src/org/layout';

// #2556: a team box stacks its people — the lead on top, the reports
// straight beneath, no trunk line and no indent. People on no team sit
// beside the boxes together, in source order.

const fixture = (name: string): string =>
  readFileSync(resolve(__dirname, 'fixtures/org-2556', name), 'utf-8');

type Layout = ReturnType<typeof layoutOrg>;
const byLabel = (layout: Layout, label: string) => {
  const n = layout.nodes.find((x) => x.label === label);
  if (!n) throw new Error(`no node ${label}`);
  return n;
};

const TEAMS: Record<string, string[]> = {
  Quarterdeck: ['Quartermaster Bonnet', 'Navigator Vane'],
  'Larboard Watch': ['Bosun Rackham', 'Topman Hale', 'Helmsman Cobb'],
  'Starboard Watch': ['Bosun Read', 'Topman Finch', 'Lookout Bonny'],
  'Gun Deck': ['Master Gunner Roberts', 'PowderMonkey Tam', 'PowderMonkey Kit'],
};

describe('org team boxes stack their people (#2556)', () => {
  const layout = layoutOrg(parseOrg(fixture('report.dgmo')));

  it('draws no edge between two people in the same team box', () => {
    const team = new Map<string, string>();
    for (const [box, people] of Object.entries(TEAMS))
      for (const p of people) team.set(byLabel(layout, p).id, box);
    for (const e of layout.edges) {
      const a = team.get(e.sourceId);
      const b = team.get(e.targetId);
      expect(a !== undefined && a === b).toBe(false);
    }
  });

  it('stacks the lead on top and the reports beneath at one width and x', () => {
    for (const people of Object.values(TEAMS)) {
      const cards = people.map((p) => byLabel(layout, p));
      for (const c of cards) {
        expect(c.x).toBe(cards[0]!.x);
        expect(c.width).toBe(cards[0]!.width);
      }
      for (let k = 1; k < cards.length; k++)
        expect(cards[k]!.y).toBeGreaterThan(
          cards[k - 1]!.y + cards[k - 1]!.height / 2
        );
    }
  });

  it('keeps the sub-node count on the lead', () => {
    expect(byLabel(layout, 'Bosun Rackham').metadata.Hands).toBe('2');
    expect(byLabel(layout, 'Quartermaster Bonnet').metadata.Hands).toBe('1');
  });

  it('keeps each team inside its own box', () => {
    for (const [box, people] of Object.entries(TEAMS)) {
      const c = layout.containers.find((x) => x.label === box)!;
      for (const p of people) {
        const n = byLabel(layout, p);
        expect(n.x - n.width / 2).toBeGreaterThanOrEqual(c.x);
        expect(n.x + n.width / 2).toBeLessThanOrEqual(c.x + c.width);
        expect(n.y + n.height).toBeLessThanOrEqual(c.y + c.height);
      }
    }
  });
});

describe('org people on no team stay together (#2556)', () => {
  const layout = layoutOrg(parseOrg(fixture('option-1.dgmo')));
  const loose = ['Surgeon Maynard', 'Cook Silver', 'Carpenter Pew'].map((p) =>
    byLabel(layout, p)
  );

  it('draws the unteamed people adjacent, in source order', () => {
    for (let k = 1; k < loose.length; k++)
      expect(loose[k]!.x).toBeGreaterThan(loose[k - 1]!.x);
    const lo = loose[0]!.x;
    const hi = loose[loose.length - 1]!.x;
    for (const c of layout.containers) {
      const cx = c.x + c.width / 2;
      expect(cx > lo && cx < hi).toBe(false);
    }
  });
});
