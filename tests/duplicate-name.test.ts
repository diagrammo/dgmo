// A name declared twice (diagrammo/diagrammo#3429, spec §26.2, decision #80).
// Curated types emit E_DUPLICATE_NAME; free-form graph types merge the node;
// types with no name lookup keep two items. One case per form in the issue's
// findings table.

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { listDiagnosticCodes } from '../src/diagnostics-registry';

const diags = (src: string) =>
  parseDgmo(src).diagnostics.map((d) => [d.severity, d.code ?? '?']);

const REJECTS: Record<string, [src: string, word: string, line: number]> = {
  sitemap: ['sitemap T\n\nHome\n  Shop\n  shop\n', 'page', 4],
  cycle: ['cycle T\n\nScout\nRaid\nscout\n', 'step', 3],
  c4: ['c4 T\n\nCaptain is a person\ncaptain is a person\n', 'element', 3],
  gantt: [
    'gantt T\nstart-date 2026-01-05\n\nCareen 5bd\nCareen 2bd\n',
    'task',
    4,
  ],
  timeline: [
    'timeline T\n\n1718-11 Battle\n  -> Parley 1w\n1718-12 Pardon\n  -> parley 2w\n',
    'task',
    4,
  ],
  pert: ['pert T\n\nrecruit 1 2 4\nrecruit 2 3 5\n', 'activity', 3],
  swimlane: ['swimlane T\n\nlane Crew\n  Load\n  load\n', 'task', 4],
  ownership: ['ownership T\n\nFund LP\nfund lp\n', 'entity', 3],
};

describe('curated types: a second declaration is E_DUPLICATE_NAME', () => {
  for (const [type, [src, word, line]] of Object.entries(REJECTS)) {
    it(type, () => {
      const dups = parseDgmo(src).diagnostics.filter(
        (d) => d.code === 'E_DUPLICATE_NAME'
      );
      expect(dups).toHaveLength(1);
      expect(dups[0]!.severity).toBe('error');
      expect(dups[0]!.message).toContain(`The ${word} `);
      expect(dups[0]!.message).toContain(`(first on line ${line})`);
    });
  }

  it('gantt: the same name in another group is allowed', () => {
    const src =
      'gantt T\nstart-date 2026-01-05\n\n[Bow]\n  Careen 5bd\n[Stern]\n  Careen 2bd\n';
    expect(diags(src)).toEqual([]);
  });

  it('swimlane: another lane may reuse the name', () => {
    const src = 'swimlane T\n\nlane Crew\n  Load\nlane Officers\n  Load\n';
    expect(diags(src).filter(([, c]) => c === 'E_DUPLICATE_NAME')).toEqual([]);
  });

  it('pert: a bare source line with no estimate is a reference', () => {
    const src = 'pert T\n\nrecruit 1 2 4\nload 1\nrecruit\n  -> load\n';
    expect(diags(src).filter(([, c]) => c === 'E_DUPLICATE_NAME')).toEqual([]);
  });

  it('pert: equal estimates still count as two declarations', () => {
    const src = 'pert T\n\nrecruit 1 2 4\nrecruit 1 2 4\n';
    expect(diags(src)).toContainEqual(['error', 'E_DUPLICATE_NAME']);
  });
});

describe('boxes-and-lines: a repeat is the same node', () => {
  it('merges metadata into the first declaration, silently', () => {
    const r = parseBoxesAndLines(
      'boxes-and-lines T\n\ntag Team\n  Ops\ntag Tier\n  Edge\n\n' +
        'API team: Ops\nDB\nAPI tier: Edge\n  -> DB\n'
    );
    expect(r.diagnostics).toEqual([]);
    const api = r.nodes.filter((n) => n.label === 'API');
    expect(api).toHaveLength(1);
    expect(api[0]!.metadata).toMatchObject({ team: 'Ops', tier: 'Edge' });
    expect(r.edges).toHaveLength(1);
  });

  it('a different spelling is I_NAME_MERGED and keeps the first spelling', () => {
    const r = parseBoxesAndLines('boxes-and-lines T\n\nAPI\napi\n');
    expect(r.diagnostics.map((d) => d.code)).toEqual(['I_NAME_MERGED']);
    expect(r.nodes.map((n) => n.label)).toEqual(['API']);
  });
});

describe('types with no name lookup keep both items', () => {
  const SILENT: Record<string, string> = {
    org: 'org T\n\nCaptain\n  Mate\n  Mate\n',
    kanban: 'kanban T\n\n[Todo]\n  Fix sail\n  Fix sail\n',
    mindmap: 'mindmap T\n\nShip\n  Sail\n  Sail\n',
  };
  for (const [type, src] of Object.entries(SILENT)) {
    it(type, () => {
      expect(diags(src)).toEqual([]);
    });
  }
});

describe('retired', () => {
  it('no hint mentions the never-built # allow-merge annotation', () => {
    expect(JSON.stringify(listDiagnosticCodes())).not.toContain('allow-merge');
  });
});
