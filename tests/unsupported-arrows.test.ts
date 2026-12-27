// An arrow a chart type does not draw is one E_UNSUPPORTED_ARROW error, on
// every edge-bearing type (diagrammo/diagrammo#3423, spec §26.9). The forms
// are the audit's: before this, most types drew a wrong edge, a node named
// "A <", or nothing, with no diagnostic.

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';

const keys = (src: string) =>
  parseDgmo(src).diagnostics.map((d) => `${d.severity}:${d.code}:${d.line}`);

const UNSUPPORTED: [string, string, string][] = [
  ['flowchart <->', 'flowchart T\n[A]\n  <-> [C]\n', '<->'],
  ['flowchart ~>', 'flowchart T\n[A]\n  ~> [B]\n', '~>'],
  ['state <->', 'state T\nA\nB\nA <-> B\n', '<->'],
  ['state ~>', 'state T\nA\nB\nA ~> B\n', '~>'],
  ['sitemap <->', 'sitemap T\nA\nC\nA <-> C\n', '<->'],
  ['class indented <->', 'class T\nA\n  <-> C\nC\n', '<->'],
  ['cycle <->', 'cycle T\nA\nC\nA <-> C\n', '<->'],
  ['cycle ~>', 'cycle T\nA\n  ~> C\nC\n', '~>'],
  ['infra <->', 'infra T\nedge\n  <-> C\nC\n', '<->'],
  ['boxes-and-lines ~>', 'boxes-and-lines T\nA\nB\nA ~> B\n', '~>'],
  ['boxes-and-lines <~>', 'boxes-and-lines T\nA\nB\nA <~> B\n', '<~>'],
  ['boxes-and-lines --', 'boxes-and-lines T\nA\nB\nA -- B\n', '--'],
  ['boxes-and-lines ..', 'boxes-and-lines T\nA\nB\nA .. B\n', '..'],
  ['boxes-and-lines =>', 'boxes-and-lines T\nA\nB\nA => B\n', '=>'],
  ['boxes-and-lines -label=>', 'boxes-and-lines T\nA\nB\nA -x=> B\n', '=>'],
  ['sequence <->', 'sequence T\nA -> B\nA <-> B\n', '<->'],
  ['sequence <-', 'sequence T\nA -> B\nB <- A\n', '<-'],
  ['sequence <-label-', 'sequence T\nA -> B\nB <-ok- A\n', '<-ok-'],
  ['c4 <->', 'c4 T\nA is a person\n  <-> B\nB is a system\n', '<->'],
  ['sankey =>', 'sankey T\nA -> B 10\nB => C 10\n', '=>'],
  ['gantt =>', 'gantt T\nstart-date 2026-01-05\nA 5d\n  => B 3d\nB 3d\n', '=>'],
  ['timeline =>', 'timeline T\n2020-01 => 2020-06 Build\n', '=>'],
  // One arrow table (#3442, spec §1.10.1): each finding's form, per type.
  ['flowchart --', 'flowchart T\nA\nB\nA -- B\n', '--'],
  ['state --', 'state T\nA\nB\nA -- B\n', '--'],
  ['sitemap ~>', 'sitemap T\nA\nB\nA ~> B\n', '~>'],
  ['sitemap --', 'sitemap T\nA\nB\nA -- B\n', '--'],
  ['cycle --', 'cycle T\nA\nB\nA -- B\n', '--'],
  ['infra --', 'infra T\nedge\n  -- C\nC\n', '--'],
  ['c4 <-label->', 'c4 T\nA is a person\n  <-x-> B\nB is a system\n', '<-x->'],
  ['c4 --', 'c4 T\nA is a person\n  -- B\nB is a system\n', '--'],
  ['sequence --', 'sequence T\nA -> B\nA -- B\n', '--'],
  ['sankey ~>', 'sankey T\nA -> B 10\nA ~> C 3\n', '~>'],
  ['sankey <->', 'sankey T\nA -> B 10\nA <-> C 3\n', '<->'],
  ['class unindented <->', 'class T\nA\nC\nA <-> C\n', '<->'],
  ['class unindented ~>', 'class T\nA\nC\nA ~> C\n', '~>'],
  ['class unindented --', 'class T\nA\nC\nA -- C\n', '--'],
  ['class indented ~>', 'class T\nA\n  ~> C\nC\n', '~>'],
  ['er ~>', 'er T\nA\n  id int pk\nC\n  id int pk\nA ~> C\n', '~>'],
  ['er <->', 'er T\nA\n  id int pk\nC\n  id int pk\nA <-> C\n', '<->'],
  ['er ->', 'er T\nA\n  id int pk\nC\n  id int pk\nA -> C\n', '->'],
  ['er indented ~>', 'er T\nA\n  id int pk\n  ~> C\nC\n  id int pk\n', '~>'],
];

describe('E_UNSUPPORTED_ARROW (#3423)', () => {
  it.each(UNSUPPORTED)('%s is the one error on its line', (_, src, token) => {
    const ds = parseDgmo(src).diagnostics;
    const line = src.split('\n').findIndex((l) => l.includes(token)) + 1;
    const arrow = ds.filter((d) => d.code === 'E_UNSUPPORTED_ARROW');
    expect(arrow).toHaveLength(1);
    expect(arrow[0]!.line).toBe(line);
    expect(arrow[0]!.severity).toBe('error');
    expect(arrow[0]!.message).toContain(`"${token}"`);
    // Nothing else about that line: the parser read it as `->`.
    expect(ds.filter((d) => d.line === line)).toHaveLength(1);
  });

  it('names the arrows the type reads, and the fix for two-way arrows', () => {
    const [d] = parseDgmo('state T\nA\nB\nA <-> B\n').diagnostics;
    expect(d!.message).toBe(
      '"<->" is not an arrow in state. Use \'->\'. To draw both directions, write two edges.'
    );
  });

  const ACCEPTED: [string, string][] = [
    ['boxes-and-lines <->', 'boxes-and-lines T\nA\nB\nA <-> B\n'],
    ['boxes-and-lines <-label->', 'boxes-and-lines T\nA\nB\nA <-x-> B\n'],
    ['infra ~>', 'infra T\nedge\n  ~> C\nC\n'],
    ['c4 ~>', 'c4 T\nA is a person\n  ~> B\nB is a system\n'],
    ['sequence ~>', 'sequence T\nA ~> B\n'],
    ['a quoted name', 'boxes-and-lines T\n"A => B"\n'],
    ['an ellipsis in a name', 'boxes-and-lines T\nLoading...\n'],
    ['text in metadata', 'boxes-and-lines T\nA description: x => y\n'],
    ['a class member type', 'class T\nA\n  run(cb: () => void)\n'],
    [
      'a gantt lead',
      'gantt T\nstart-date 2026-01-05\nA 5d\n  --2d-> B 3d\nB 3d\n',
    ],
    ['er relationship', 'er T\nA\n  id int pk\n  1-has-* C\nC\n  id int pk\n'],
    ['sankey undirected --', 'sankey T\nA -> B 10\nB -- C 5\n'],
    [
      'swimlane ~> between pools',
      'swimlane T\npool P\n  lane L\n    A\npool Q\n  lane M\n    C\nA ~> C\n',
    ],
    ['boxes-and-lines ~~', 'boxes-and-lines T\nA\nB\nA ~~ B\n'],
    [
      'map arc ~> and ~~',
      'map T\nregion us\npoi Denver\npoi Boulder\nDenver ~> Boulder\nDenver ~~ Boulder\n',
    ],
    [
      'map undirected --',
      'map T\nregion us\npoi Denver\npoi Boulder\nDenver -- Boulder\n',
    ],
  ];

  it.each(ACCEPTED)('%s is not an unsupported arrow', (_, src) => {
    expect(keys(src).filter((k) => k.includes('E_UNSUPPORTED_ARROW'))).toEqual(
      []
    );
  });

  it('er names its cardinalities, not an arrow', () => {
    const d = parseDgmo(
      'er T\nA\n  id int pk\nC\n  id int pk\nA -rel-> C\n'
    ).diagnostics.find((x) => x.code === 'E_UNSUPPORTED_ARROW');
    expect(d!.message).toBe(
      "\"->\" is not an arrow in er. Use '1-*', '?-1' or '1-label-*'."
    );
  });

  it('a borrowed arrow keeps its one warning', () => {
    expect(keys('boxes-and-lines T\nA\nB\nA --> B\n')).toEqual([
      'warning:W_BORROWED_ARROW:4',
    ]);
  });
});
