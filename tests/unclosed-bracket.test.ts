// A `[` with no `]` on its line is one E_UNCLOSED_BRACKET error on every
// chart type (diagrammo/diagrammo#3424, spec §26.9). The forms are the
// audit's: before this, boxes-and-lines, event-line, pert and sitemap said
// nothing; kanban, c4 and gantt gave an error that did not name the bracket;
// journey-map, raci, sequence, state and infra read "[Outer" as a name; org
// and block warned in their own words.

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { parseBlock } from '../src/block/parser';
import { parseOrg } from '../src/org/parser';

const keys = (src: string) =>
  parseDgmo(src)
    .diagnostics.map((d) => `${d.severity}:${d.code ?? '?'}:${d.line}`)
    .sort();

// Each form is written closed; the test opens its `[Outer]` line.
const FORMS: [string, string][] = [
  ['boxes-and-lines', 'boxes-and-lines T\n[Outer]\n  A\n  B\nA -> B\n'],
  [
    'event-line',
    'event-line T\n[Outer] 1700 -> 1710\n  1705 Launch\n  1708 Landfall\n',
  ],
  ['pert', 'pert T\n[Outer]\n  Plan 2d\n  Build 3d\n    after: Plan\n'],
  ['sitemap', 'sitemap T\n[Outer]\n  Home\n  About\n'],
  ['kanban', 'kanban T\n[Outer]\n  Task one\n[Done]\n  Task two\n'],
  [
    'c4',
    'c4 T\nUser is a person\n  -Uses-> Bank\nBank is a system\n  containers\n    [Outer]\n      Web is a container\n      Db is a container\n',
  ],
  ['gantt', 'gantt T\nstart-date 2026-01-05\n[Outer]\n  Build 5d\n'],
  ['org', 'org T\nAlice\n  [Outer]\n    Bob\n'],
  ['block', 'block T\n[Outer]\n  [A] [B]\n'],
  ['journey-map', 'journey-map T\n[Outer]\n  Search 4\n  Compare 2\n'],
  ['raci', 'raci T\nroles PM, Dev\n[Outer]\n  Plan\n    PM: A\n    Dev: R\n'],
  ['sequence', 'sequence T\n[Outer]\n  A\n  B\nA -> B: hi\n'],
  ['state', 'state T\n[Outer]\n  Idle\n  Busy\nIdle -> Busy\n'],
  ['infra', 'infra T\nedge\n  -> Api\n[Outer]\n  Api\n'],
];

describe('an unclosed [ is E_UNCLOSED_BRACKET (§26.9)', () => {
  it.each(FORMS)(
    '%s: one error on the line, and nothing else changes',
    (_, closed) => {
      const open = closed.replace('[Outer]', '[Outer');
      const line =
        open.split('\n').findIndex((l) => l.trim().startsWith('[Outer')) + 1;
      expect(keys(open)).toEqual(
        [...keys(closed), `error:E_UNCLOSED_BRACKET:${line}`].sort()
      );
      const err = parseDgmo(open).diagnostics.find(
        (d) => d.code === 'E_UNCLOSED_BRACKET'
      )!;
      expect(err.message).toMatch(
        /^The "\[" in "\[Outer.*" is never closed\.$/
      );
    }
  );

  it('skips the declaration line and comments', () => {
    expect(keys('kanban [Draft\n// [note\n[Todo]\n  Task\n')).toEqual(
      keys('kanban [Draft\n[Todo]\n  Task\n')
    );
  });

  it('a block row with a later cell left open errors in the parser', () => {
    const r = parseBlock('block T\n[A] [B\n');
    expect(r.diagnostics.map((d) => `${d.severity}:${d.code}`)).toContain(
      'error:E_UNCLOSED_BRACKET'
    );
    expect(keys('block T\n[A] [B\n')).toContain('error:E_UNCLOSED_BRACKET:2');
  });

  it('the org parser called directly errors too', () => {
    const r = parseOrg('org T\nAlice\n  [Outer\n');
    expect(r.diagnostics.map((d) => `${d.severity}:${d.code}`)).toContain(
      'error:E_UNCLOSED_BRACKET'
    );
    expect(r.error).toBeTruthy();
  });
});
