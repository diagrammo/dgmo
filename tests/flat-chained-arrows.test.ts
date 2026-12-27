// Flat and chained edges, per chart type (#3441, spec §1.7, decision #89).
// A type either draws the form or refuses it with one coded error, and a
// refused line never becomes a node named "A -> B".

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { parseSitemap } from '../src/sitemap/parser';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { parseInfra } from '../src/infra/parser';

const codes = (src: string): string[] =>
  parseDgmo(src)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.code ?? '?');

describe('flat edge `A -> B` (§1.7)', () => {
  it.each([
    ['sitemap', 'sitemap\nHome\nCheckout\nHome -> Checkout'],
    ['pert', 'pert\ndig 1 2 3\nfill 1 2 3\ndig -> fill'],
    ['er', 'er\nships\n  id int pk\ncrew\n  id int pk\nships 1--* crew'],
    [
      'er labelled',
      'er\nships\n  id int pk\ncrew\n  id int pk\nships 1-aboard-* crew',
    ],
    ['class', 'class\nVessel\nShip\nShip --|> Vessel'],
    ['cycle', 'cycle\nScout\nBoard\nScout -> Board'],
    ['infra', 'infra\nedge\n  -> A\nA\nB\nA -> B'],
    ['c4', 'c4\nUser is a person\nApp is a system\nUser -> App'],
    ['gantt', 'gantt\nstart-date 2026-01-05\nA 2d\nB 2d\nA -> B'],
  ])('%s refuses it with E_FLAT_ARROW', (_t, src) => {
    expect(codes(src)).toEqual(['E_FLAT_ARROW']);
  });

  it('the message names the source and the indented form', () => {
    const d = parseDgmo('sitemap\nHome\nCheckout\nHome -> Checkout')
      .diagnostics[0]!;
    expect(d.message).toContain('"Home -> Checkout" must be indented');
    expect(d.message).toContain('"-> Checkout" indented below it');
  });

  it('er keeps a multi-word target whole', () => {
    const d = parseDgmo('er\nships\n  id int pk\nships 1--* Dr. Smith')
      .diagnostics[0]!;
    expect(d.message).toContain('"1--* Dr. Smith"');
  });

  it('sitemap draws no page named "Home -> Checkout"', () => {
    const r = parseSitemap('sitemap\nHome\nCheckout\nHome -> Checkout');
    expect(r.roots.map((n) => n.label)).toEqual(['Home', 'Checkout']);
  });

  it('infra draws no node named "A -> B"', () => {
    const r = parseInfra('infra\nedge\n  -> A\nA\nB\nA -> B');
    expect(r.nodes.map((n) => n.label)).not.toContain('A -> B');
  });

  it.each([
    ['flowchart', 'flowchart\n[A] -> [B]'],
    ['state', 'state\nA -> B'],
    ['boxes-and-lines', 'boxes-and-lines\nA\nB\nA -> B'],
    ['swimlane', 'swimlane\nlane L\n  A -> B\n  B'],
    ['sequence', 'sequence\nA -> B'],
  ])('%s draws it', (_t, src) => {
    expect(codes(src)).toEqual([]);
  });
});

describe('chained edge `A -> B -> C` (§1.7)', () => {
  it.each([
    ['sequence', 'sequence\nA -> B -> C'],
    ['sequence labelled', 'sequence\nA -hi-> B -yo-> C'],
    ['sitemap', 'sitemap\nA\n  -> B -> C\nB\nC'],
    ['sitemap flat', 'sitemap\nA\nB\nC\nA -> B -> C'],
    ['pert', 'pert\na 1 2 3\n  -> b -> c\nb 1 2 3\nc 1 2 3'],
    ['cycle', 'cycle\nA\n  -> B -> C\nB\nC'],
    ['infra', 'infra\nedge\n  -> A -> B\nA\nB'],
    ['c4', 'c4\nU is a person\n  -> A -> B\nA is a system\nB is a system'],
    ['gantt', 'gantt\nstart-date 2026-01-05\nA 2d\n  -> B 2d -> C\nC 2d'],
    ['class', 'class\nA\n  --|> B --|> C\nB\nC'],
    ['er', 'er\na\n  id int pk\n  1--* b 1--* c\nb\n  id int pk'],
  ])('%s refuses it with E_CHAINED_ARROWS', (_t, src) => {
    expect(codes(src)).toEqual(['E_CHAINED_ARROWS']);
  });

  it('sequence draws no participant named "B -> C"', () => {
    const r = parseSequenceDgmo('sequence\nA -> B -> C');
    expect(r.participants.map((p) => p.id)).not.toContain('B -> C');
    expect(r.messages).toHaveLength(0);
  });

  it('an arrow inside a sequence label is not a chain', () => {
    const r = parseSequenceDgmo('A -bad->val-> B');
    expect(r.diagnostics[0]!.code).not.toBe('E_CHAINED_ARROWS');
  });

  it.each([
    ['flowchart', 'flowchart\n[A] -> [B] -> [C]'],
    ['state', 'state\nA -> B -> C'],
    ['boxes-and-lines', 'boxes-and-lines\nA\nB\nC\nA -> B -> C'],
    ['swimlane', 'swimlane\nlane L\n  A -> B -> C\n  B\n  C'],
  ])('%s draws one edge per arrow', (_t, src) => {
    expect(codes(src)).toEqual([]);
  });
});
