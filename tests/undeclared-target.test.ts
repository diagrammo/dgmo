// An arrow to a name that is never declared (diagrammo/diagrammo#3428, spec
// §1.7, decision #78). Free-form graph types create the node; curated types
// emit E_UNDECLARED_TARGET. One case per form in the issue's findings table.

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';

const diags = (src: string) =>
  parseDgmo(src).diagnostics.map((d) => [d.severity, d.code ?? '?']);

const CREATES: Record<string, string> = {
  flowchart: 'flowchart T\n\n[A] -> [Ghost]\n',
  state: 'state T\n\nA\nA -> Ghost\n',
  'boxes-and-lines': 'boxes-and-lines T\n\nA\nA -> Ghost\n',
  class: 'class T\n\nVessel\n  -> Ghost\n',
  er: 'er T\n\nships\n  id int pk\n  1-aboard-* ghost\n',
  infra: 'infra T\n\nedge\n  -> Ghost\n',
  sequence: 'sequence T\n\nA -hi-> Ghost\n',
  sankey: 'sankey T\n\nSugar -> Ghost 300\n',
  arc: 'arc T\n\nBlackbeard -> Ghost 8\n',
  map: 'map T\n\npoi London\nLondon -> Tokyo\n',
};

const REJECTS: Record<string, [src: string, word: string]> = {
  sitemap: ['sitemap T\n\nHome\n  -buy-> Ghost\nGhosts\n', 'page'],
  cycle: ['cycle T\n\nScout\n  -> Ghost\nGhosts\n', 'step'],
  c4: [
    'c4 T\n\nCaptain is a person\n  -raids-> Ghost\nGhosts is a system\n',
    'element',
  ],
  gantt: [
    'gantt T\nstart-date 2026-01-05\n\nHull 3d\n  -> Ghost\nGhosts 2d\n',
    'task',
  ],
  pert: ['pert T\n\nsail 4 5 7\n  -> Ghost\nGhosts 1 2 3\n', 'activity'],
  swimlane: ['swimlane T\n\nlane Writer\n  Draft -> Ghost\n  Ghosts\n', 'task'],
  ownership: [
    'ownership T\n\nHoldings Ltd\n  40% -> Ghost\nGhosts\n',
    'entity',
  ],
};

describe('undeclared edge target — free-form types create the node', () => {
  it.each(Object.entries(CREATES))('%s', (_id, src) => {
    expect(diags(src)).toEqual([]);
  });
});

describe('undeclared edge target — curated types error', () => {
  it.each(Object.entries(REJECTS))('%s', (_id, [src, word]) => {
    const r = parseDgmo(src);
    expect(r.diagnostics.map((d) => [d.severity, d.code])).toEqual([
      ['error', 'E_UNDECLARED_TARGET'],
    ]);
    const msg = r.diagnostics[0]!.message;
    expect(msg).toContain(`No ${word} named "Ghost" is declared`);
    expect(msg).toContain("Did you mean 'Ghosts'?");
  });
});

describe('undeclared edge target — what still declares or resolves', () => {
  it('gantt `-> Ghost 3d` declares the task inline', () => {
    expect(
      diags('gantt T\nstart-date 2026-01-05\n\nHull 3d\n  -> Ghost 3d\n')
    ).toEqual([]);
  });

  it('pert `-> ghost 1 2 4` is no inline declaration', () => {
    expect(diags('pert T\n\nsail 4 5 7\n  -> ghost 1 2 4\n')).toEqual([
      ['error', '?'],
    ]);
  });

  it('swimlane creates a delimited target', () => {
    expect(diags('swimlane T\n\nlane Writer\n  Draft -> (Ghost)\n')).toEqual(
      []
    );
  });

  it.each([
    [
      'c4',
      'c4 T\n\nCaptain is a person\n  -raids-> Vault\nVault is a system\n',
    ],
    ['cycle', 'cycle T\n\nScout\n  -> Board\nPursue\nBoard\n'],
    ['sitemap', 'sitemap T\n\nHome\n  -buy-> Checkout\nCheckout\n'],
    [
      'gantt',
      'gantt T\nstart-date 2026-01-05\n\nHull 3d\n  -> Deck\nDeck 2d\n',
    ],
    ['pert', 'pert T\n\nrecruit 1 2 4\n  -> sail\nsail 4 5 7\n'],
    [
      'ownership',
      'ownership T\n\nFund LP\n  40% -> Labs Ltd\nHoldings Ltd\n  60% Labs Ltd\n',
    ],
  ])('%s accepts a target declared after the arrow', (_id, src) => {
    expect(diags(src)).toEqual([]);
  });

  it('an undeclared c4 target draws the error card, not a partial chart', () => {
    const r = parseDgmo('c4 T\n\nCaptain is a person\n  -raids-> Ghost\n');
    expect(r.diagnostics[0]?.severity).toBe('error');
  });
});
