// One rule for a nested `[Group]` (diagrammo/diagrammo#3468, spec §1.8,
// decision #105). On a type whose groups nest (GROUPS_NEST), a group more
// than MAX_GROUP_DEPTH deep warns W_GROUP_TOO_DEEP and its members join the
// group above. On a type whose groups do not nest, a group inside a group
// warns W_GROUP_NESTING_UNSUPPORTED and its members join the outer group.
// The conformance suite probes each type once; this file pins each form.

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { parseState } from '../src/graph/state-parser';
import { parsePert } from '../src/pert/parser';
import { parseEventLine } from '../src/event-line/parser';
import { parseKanban } from '../src/kanban/parser';
import { parseInfra } from '../src/infra/parser';
import { parseGantt } from '../src/gantt/parser';
import { parseOrg } from '../src/org/parser';
import { parseSitemap } from '../src/sitemap/parser';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { GROUPS_NEST, MAX_GROUP_DEPTH } from '../src/language-rule-diagnostics';

const codes = (src: string): string[] =>
  parseDgmo(src).diagnostics.map((d) => `${d.severity}:${d.code ?? '?'}`);

const NESTED = 'warning:W_GROUP_NESTING_UNSUPPORTED';
const TOO_DEEP = 'warning:W_GROUP_TOO_DEEP';

describe('a group inside a group, where groups do not nest', () => {
  it('state: warns, and the inner members join the outer group', () => {
    const src = [
      'state Harbour',
      '',
      '[Port]',
      '  Docked',
      '  [Quay]',
      '    Moored',
      '  Loading',
      '',
      'Docked',
      '  -tie up-> Moored',
      'Moored',
      '  -load-> Loading',
    ].join('\n');
    expect(codes(src)).toEqual([NESTED]);
    const parsed = parseState(src);
    expect(parsed.groups.map((g) => g.label)).toEqual(['Port']);
    expect(parsed.groups[0]!.nodeIds).toEqual([
      'state:docked',
      'state:moored',
      'state:loading',
    ]);
  });

  it('pert: warns, and the inner activities join the outer group', () => {
    const src = [
      'pert Refit',
      '',
      '[Prep]',
      '  sail 1 2 3',
      '  [Inner]',
      '    load 1 2 3',
      '  stow 1 2 3',
    ].join('\n');
    expect(codes(src)).toEqual([NESTED]);
    const parsed = parsePert(src);
    expect(parsed.groups.map((g) => g.name)).toEqual(['Prep']);
    expect(parsed.groups[0]!.activityIds).toEqual(['sail', 'load', 'stow']);
  });

  it('event-line: warns, and the inner events join the outer era', () => {
    const src = [
      'event-line Releases',
      '',
      '[Early]',
      '  2019-09 Beta',
      '  [Inner]',
      '    2020-01 Launch',
      '  2021-01 Second year',
    ].join('\n');
    expect(codes(src)).toEqual([NESTED]);
    const parsed = parseEventLine(src);
    expect(parsed.eras.map((e) => e.name)).toEqual(['Early']);
    expect(parsed.events.map((e) => e.era)).toEqual([
      'Early',
      'Early',
      'Early',
    ]);
  });

  it('kanban: warns on an indented column, and a `[Tag] text` card stays a card', () => {
    const src = [
      'kanban Board',
      '',
      '[Backlog]',
      '  Task one',
      '  [Doing]',
      '  Task two',
      '  [Bug] Fix login',
    ].join('\n');
    expect(codes(src)).toEqual([NESTED]);
    const parsed = parseKanban(src);
    expect(parsed.columns.map((c) => c.name)).toEqual(['Backlog']);
    expect(parsed.columns[0]!.cards.map((c) => c.title)).toEqual([
      'Task one',
      'Task two',
      '[Bug] Fix login',
    ]);
  });

  it('infra: warns once (not E_UNRECOGNIZED_LINE), and members join the outer group', () => {
    const src = [
      'infra Network',
      '',
      'edge',
      '  -> Api',
      '',
      '[Cloud]',
      '  Api',
      '    -> Db',
      '  [Inner]',
      '  Db',
    ].join('\n');
    expect(codes(src)).toEqual([NESTED]);
    const parsed = parseInfra(src);
    expect(parsed.groups.map((g) => g.label)).toEqual(['Cloud']);
    expect(
      parsed.nodes.filter((n) => n.id !== 'edge').map((n) => n.groupId)
    ).toEqual(['[cloud]', '[cloud]']);
  });

  it('names the inner and the outer group in the message', () => {
    const d = parseDgmo(
      'pert Refit\n\n[Prep]\n  sail 1 2 3\n  [Inner]\n    load 1 2 3\n'
    ).diagnostics[0]!;
    expect(d.line).toBe(5);
    expect(d.message).toContain('"[Inner]"');
    expect(d.message).toContain('"[Prep]"');
  });
});

/** `depth` nested `[Deck n]` lines around `member`, starting at `indent`. */
function stack(depth: number, member: string, indent = 0): string {
  const pad = (n: number) => ' '.repeat(indent + 2 * n);
  return [
    ...Array.from({ length: depth }, (_, k) => `${pad(k)}[Deck ${k + 1}]`),
    `${pad(depth)}${member}`,
  ].join('\n');
}

const NESTING: Record<string, (depth: number) => string> = {
  'boxes-and-lines': (d) => `boxes-and-lines Fleet\n\n${stack(d, 'Lookout')}\n`,
  gantt: (d) =>
    `gantt Refit\nstart-date 2026-01-05\n\n${stack(d, 'Paint 3bd')}\n`,
  org: (d) => `org Crew\n\nCaptain\n${stack(d, 'Lookout', 2)}\n`,
  sequence: (d) =>
    `sequence Claim\n\n${stack(d, 'Api')}\nUser\n\nUser -claim-> Api\n`,
  sitemap: (d) => `sitemap Site\n\n${stack(d, 'Home')}\n`,
};

describe('a group past the shared cap, where groups nest', () => {
  it('covers every type in GROUPS_NEST', () => {
    expect(Object.keys(NESTING).sort()).toEqual([...GROUPS_NEST].sort());
  });

  it.each(Object.keys(NESTING))(
    '%s: MAX_GROUP_DEPTH deep is clean, one deeper warns once',
    (id) => {
      expect(codes(NESTING[id]!(MAX_GROUP_DEPTH))).toEqual([]);
      expect(codes(NESTING[id]!(MAX_GROUP_DEPTH + 1))).toEqual([TOO_DEEP]);
    }
  );

  it('names the refused group, its depth and the group above', () => {
    const d = parseDgmo(NESTING.sitemap!(MAX_GROUP_DEPTH + 1)).diagnostics[0]!;
    expect(d.line).toBe(MAX_GROUP_DEPTH + 3);
    expect(d.message).toContain(`"[Deck ${MAX_GROUP_DEPTH + 1}]"`);
    expect(d.message).toContain(`${MAX_GROUP_DEPTH + 1} groups deep`);
    expect(d.message).toContain(`"[Deck ${MAX_GROUP_DEPTH}]"`);
  });

  it("boxes-and-lines: the refused group's member joins the group above", () => {
    const parsed = parseBoxesAndLines(NESTING['boxes-and-lines']!(5));
    expect(parsed.groups.map((g) => g.label)).not.toContain('Deck 5');
    const deck4 = parsed.groups.find((g) => g.label === 'Deck 4')!;
    expect(deck4.children).toEqual(['Lookout']);
  });

  it("gantt: the refused group's task joins the group above", () => {
    const parsed = parseGantt(NESTING.gantt!(5));
    type Node = { kind?: string; name?: string; children?: Node[] };
    let node: Node | undefined = { children: parsed.nodes as Node[] };
    for (let k = 1; k <= 4; k++)
      node = node?.children?.find((c) => c.name === `Deck ${k}`);
    expect(node?.children?.map((c) => c.kind)).toEqual(['task']);
  });

  it("org and sitemap: the refused container's member joins the one above", () => {
    for (const parsed of [
      parseOrg(NESTING.org!(5)),
      parseSitemap(NESTING.sitemap!(5)),
    ]) {
      type Node = { label?: string; isContainer?: boolean; children: Node[] };
      let node: Node | undefined = { children: parsed.roots as Node[] };
      for (let k = 1; k <= 4; k++)
        node = node?.children
          .flatMap((c) => (c.isContainer ? [c] : c.children))
          .find((c) => c.label === `Deck ${k}`);
      expect(node?.children.map((c) => !!c.isContainer)).toEqual([false]);
    }
  });
});
