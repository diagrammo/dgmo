// A node's identity is its name, not its shape (diagrammo/diagrammo#3440,
// spec §5.2 and §6.2, decision #88). One case per form in the issue's findings
// table: flowchart keyed `<shape>:<name>` made `[Done]` and `(Done)` two
// nodes; state names have one shape, so they already were one key per name.

import { describe, it, expect } from 'vitest';
import { parseFlowchart } from '../src/graph/flowchart-parser';
import { parseState } from '../src/graph/state-parser';

const codes = (r: { diagnostics: { code?: string }[] }) =>
  r.diagnostics.map((d) => d.code);

describe('flowchart: same name, same node', () => {
  it('[Done] then (Done) is one node; the first shape stands', () => {
    const r = parseFlowchart(
      'flowchart\n\n(Start) -> [Done]\n[Work] -> (Done)\n'
    );
    const done = r.nodes.filter((n) => n.label === 'Done');
    expect(done).toHaveLength(1);
    expect(done[0]!.shape).toBe('process');
    expect(done[0]!.id).toBe('process:done');
    expect(r.edges.map((e) => `${e.source}>${e.target}`)).toEqual([
      'terminal:start>process:done',
      'process:work>process:done',
    ]);
  });

  it('the later shape warns W_FLOWCHART_SHAPE_CONFLICT on its own line', () => {
    const r = parseFlowchart(
      'flowchart\n\n(Start) -> [Done]\n[Work] -> (Done)\n'
    );
    const w = r.diagnostics.filter(
      (d) => d.code === 'W_FLOWCHART_SHAPE_CONFLICT'
    );
    expect(w).toHaveLength(1);
    expect(w[0]!.severity).toBe('warning');
    expect(w[0]!.line).toBe(4);
    expect(w[0]!.message).toContain('(Done) is the node [Done] from line 3');
  });

  it.each([
    ['[Do thing]', '(Do thing)'],
    ['(Start here)', '[Start here]'],
    ['<Ok?>', '/Ok?/'],
    ['[[Pay]]', '[Pay~]'],
  ])('%s and %s are one node', (a, b) => {
    const r = parseFlowchart(`flowchart\n\n${a} -> [Next]\n[Next] -> ${b}\n`);
    expect(r.nodes).toHaveLength(2);
    expect(codes(r)).toContain('W_FLOWCHART_SHAPE_CONFLICT');
  });

  it('a case difference across shapes merges and warns both ways', () => {
    const r = parseFlowchart(
      'flowchart\n\n[Done] -> [Next]\n[Next] -> (done)\n'
    );
    expect(r.nodes).toHaveLength(2);
    expect(codes(r)).toEqual(
      expect.arrayContaining(['W_FLOWCHART_SHAPE_CONFLICT', 'I_NAME_MERGED'])
    );
  });

  it('the same shape twice adds no diagnostic', () => {
    const r = parseFlowchart(
      'flowchart\n\n(Start) -> [Done]\n[Done] -> (End)\n'
    );
    expect(r.nodes).toHaveLength(3);
    expect(codes(r)).not.toContain('W_FLOWCHART_SHAPE_CONFLICT');
  });

  it('an alias reaches the node whatever shape a later mention used', () => {
    const r = parseFlowchart(
      'flowchart\n\n[Done] as d -> (Done)\n(Start) -> d\n'
    );
    expect(r.nodes.filter((n) => n.label === 'Done')).toHaveLength(1);
    expect(r.edges.some((e) => e.target === 'process:done')).toBe(true);
  });
});

describe('state: a name is one state', () => {
  it('a repeated name is one key, state:<name>', () => {
    const r = parseState('state\n\n[*] -> Idle\nIdle -> Run\nRun -> idle\n');
    expect(r.nodes.filter((n) => n.shape === 'state').map((n) => n.id)).toEqual(
      ['state:idle', 'state:run']
    );
  });

  it('[*] is the pseudostate, not a name', () => {
    const r = parseState('state\n\n[*] -> Idle\nIdle -> [*]\n');
    expect(r.nodes.filter((n) => n.shape === 'pseudostate')).toHaveLength(2);
    expect(codes(r)).not.toContain('W_FLOWCHART_SHAPE_CONFLICT');
  });
});
