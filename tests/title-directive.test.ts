// title-directive.test.ts — the `title` line is one error on every chart type
// (diagrammo/diagrammo#3450, spec §1.1 and §26.9, decision #96).
//
// Before #3450 the same line errored on data charts, warned on sequence, drew
// a node on org, set the title on gantt and flowchart, and vanished on kanban.
// It is now lifted out of the header by liftUnknownOptions, so every type
// emits E_TITLE_DIRECTIVE once and no parser reads the line.
// language-conformance.test.ts probes every registered type; this suite pins
// each form of the audit's findings table.

import { describe, expect, it } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { render } from '../src/render';
import { parseOrg } from '../src/org/parser';
import { parseKanban } from '../src/kanban/parser';
import { liftUnknownOptions } from '../src/unknown-option';

const codes = (src: string) =>
  parseDgmo(src).diagnostics.map((d) => `${d.severity}:${d.code ?? '?'}`);

describe('title directive (#3450)', () => {
  it.each([
    ['bar', 'bar Sales\ntitle Foo\nNorth 3\nSouth 5'],
    ['sequence', 'sequence Login\ntitle Foo\nUser -login-> Server'],
    [
      'sequence, colon form',
      'sequence Login\ntitle: Foo\nUser -login-> Server',
    ],
    ['org', 'org Team\ntitle Foo\nCEO\n  CTO'],
    ['gantt', 'gantt Plan\nstart-date 2025-01-01\ntitle Foo\nDesign 5d'],
    ['flowchart', 'flowchart Flow\ntitle Foo\n[A] -> [B]'],
    ['kanban', 'kanban Board\ntitle Foo\n[Todo]\n  Write docs'],
  ])('%s: a title line is E_TITLE_DIRECTIVE, alone', (_, src) => {
    expect(codes(src)).toEqual(['error:E_TITLE_DIRECTIVE']);
  });

  it('a bare `title` line is the same error', () => {
    expect(codes('org Team\ntitle\nCEO')).toEqual(['error:E_TITLE_DIRECTIVE']);
  });

  it('the line is lifted, so no parser reads it', () => {
    const org = liftUnknownOptions('org Team\ntitle Foo\nCEO', 'org');
    expect(org.content).toBe('org Team\n//\nCEO');
    expect(parseOrg(org.content).roots.map((r) => r.label)).toEqual(['CEO']);
    const kanban = liftUnknownOptions(
      'kanban Board\ntitle Foo\n[Todo]\n  Write docs',
      'kanban'
    );
    expect(parseKanban(kanban.content).columns.map((c) => c.name)).toEqual([
      'Todo',
    ]);
  });

  it('`title-align` is an option, not the title directive', () => {
    expect(codes('flowchart Flow\ntitle-align left\n[A] -> [B]')).toEqual([]);
  });

  it('a gantt title comes from line 1 only', async () => {
    const { svg } = await render(
      'gantt Plan\nstart-date 2025-01-01\ntitle Foo\nDesign 5d'
    );
    expect(svg).not.toContain('>Foo<');
  });
});
