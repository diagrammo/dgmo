import { describe, it, expect } from 'vitest';
import { parseFlowchart } from '../src/graph/flowchart-parser';
import { parseState } from '../src/graph/state-parser';
import { parseCycle } from '../src/cycle/parser';
import { parseSwimlane } from '../src/swimlane/parser';

// Spec §2.2a: quoting is a delimiter, not part of the name. A parser that
// keeps the quote marks in the label is a parser defect (#3436). These four
// kept them; the rest of the alias-capable parsers already consumed them.
// The quotes must also go at REFERENCE sites, or `"X"` and `X` become two
// entities.

const Q = '"Order | Items"';
const NAME = 'Order | Items';

describe('flowchart: quoted node names (§2.2a)', () => {
  const shapes: Array<[string, string]> = [
    ['process', `[${Q}]`],
    ['terminal', `(${Q})`],
    ['decision', `<${Q}>`],
    ['io', `/${Q}/`],
    ['subroutine', `[[${Q}]]`],
    ['document', `[${Q}~]`],
  ];
  for (const [shape, token] of shapes) {
    it(`${shape} ${token} is labelled ${NAME}`, () => {
      const r = parseFlowchart(`flowchart T\n\n${token} -> [Ship]\n`);
      const node = r.nodes.find((n) => n.shape === shape);
      expect(node?.label).toBe(NAME);
    });
  }

  it('a quoted and a bare mention are one node', () => {
    const r = parseFlowchart(
      `flowchart T\n\n[${Q}] -> [Ship]\n[${NAME}] -> (Done)\n`
    );
    expect(r.nodes.map((n) => n.label)).toEqual([NAME, 'Ship', 'Done']);
    expect(r.diagnostics).toEqual([]);
  });

  it('interior quotes are characters the author typed', () => {
    const r = parseFlowchart('flowchart T\n\n[say "hi" loudly] -> [Ship]\n');
    expect(r.nodes[0]?.label).toBe('say "hi" loudly');
  });
});

describe('state: quoted state names (§2.2a)', () => {
  it('declaration and reference give one state, without quotes', () => {
    const r = parseState(`state T\n\n[*] -> ${Q}\n${Q}\n  -go-> Done\n`);
    const states = r.nodes.filter((n) => n.shape === 'state');
    expect(states.map((n) => n.label)).toEqual([NAME, 'Done']);
  });

  it('a quoted name with an alias', () => {
    const r = parseState(`state T\n\n${Q} as oi\n  -go-> Done\n`);
    expect(r.nodes[0]?.label).toBe(NAME);
  });

  it('a quoted and a bare mention are one state', () => {
    const r = parseState(`state T\n\n[*] -> ${Q}\n${NAME} -> Done\n`);
    const states = r.nodes.filter((n) => n.shape === 'state');
    expect(states.map((n) => n.label)).toEqual([NAME, 'Done']);
  });
});

describe('cycle: quoted step names (§2.2a)', () => {
  it('a quoted step is labelled without quotes', () => {
    const r = parseCycle(`cycle T\n\n${Q}\nShip\nBill\n`);
    expect(r.nodes.map((n) => n.label)).toEqual([NAME, 'Ship', 'Bill']);
  });

  it('a quoted explicit target finds the step', () => {
    const r = parseCycle(`cycle T\n\nShip\n  -> ${Q}\nBill\n${Q}\n`);
    expect(r.diagnostics).toEqual([]);
    expect(r.edges[0]).toMatchObject({ sourceIndex: 0, targetIndex: 2 });
  });

  it('quoted with a colour keeps the colour', () => {
    const r = parseCycle(`cycle T\n\n${Q} red\nShip\n`);
    expect(r.nodes[0]?.label).toBe(NAME);
    expect(r.nodes[0]?.color).toBeDefined();
  });
});

describe('swimlane: quoted node and lane names (§2.2a)', () => {
  it('a quoted node has the name as id and label', () => {
    const r = parseSwimlane(
      `swimlane T\n\nlane Writer\n  ${Q} -> Ship\n  Ship\n`
    );
    const node = r.nodes.find((n) => n.label === NAME);
    expect(node).toMatchObject({ id: NAME, label: NAME });
    expect(r.diagnostics).toEqual([]);
  });

  it('a quoted terminal and a quoted reference', () => {
    const r = parseSwimlane(
      `swimlane T\n\nlane W\n  ("Paid") -> ${Q}\n  ${NAME}\n`
    );
    expect(r.nodes.map((n) => n.label)).toEqual(['Paid', NAME]);
    expect(r.diagnostics).toEqual([]);
  });

  it('a quoted lane with a colour, referenced as Lane.Step', () => {
    const r = parseSwimlane(
      'swimlane T\n\nlane "Ops | Dev" blue\n  A -> B\n  B\nlane QA\n  C -> "Ops | Dev".A\n'
    );
    expect(r.lanes[0]).toMatchObject({ id: 'Ops | Dev', label: 'Ops | Dev' });
    expect(r.lanes[0]?.color).toBeDefined();
    expect(r.edges).toHaveLength(2);
    expect(r.diagnostics).toEqual([]);
  });

  it('quoted pool and phase names', () => {
    const p = parseSwimlane(
      'swimlane T\n\npool "Acme | HQ"\n  lane Sales\n    A -> B\n    B\n'
    );
    expect(p.pools[0]?.label).toBe('Acme | HQ');
    const ph = parseSwimlane(
      'swimlane T\n\nlane W\n["Plan | Do"]\n  lane W\n    A -> B\n    B\n'
    );
    expect(ph.phases[0]?.label).toBe('Plan | Do');
  });
});
