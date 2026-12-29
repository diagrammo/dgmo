// A note has one form (#3506, spec §1.15 / §5.7, decision #131): a
// `note [text] [color]` line indented under the element it marks, which it
// never names. In column 1 it is the error E_NOTE_NOT_INDENTED.
import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { parseFlowchart } from '../src/graph/flowchart-parser';
import { parseState } from '../src/graph/state-parser';
import { parseClassDiagram } from '../src/class/parser';
import { parseERDiagram } from '../src/er/parser';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { parseVersionControl } from '../src/version-control/parser';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { parseBody } from '../src/body/parser';

const codes = (src: string) =>
  parseDgmo(src).diagnostics.map((d) => `${d.severity}:${d.code ?? '?'}`);

describe('indented note — each graph type', () => {
  it('flowchart: under a node, with colour and body', () => {
    const r = parseFlowchart(
      'flowchart\n[Cache]\n  note warm on boot red\n    second line\n  -> [DB]'
    );
    expect(r.notes).toHaveLength(1);
    expect(r.notes![0]).toMatchObject({
      ref: 'Cache',
      body: 'warm on boot\nsecond line',
    });
    expect(r.notes![0]!.color).toBeDefined();
    expect(r.edges).toHaveLength(1);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('flowchart: under a chain line, the last node', () => {
    const r = parseFlowchart('flowchart\n[A] -> [B]\n  note on B');
    expect(r.notes![0]!.ref).toBe('B');
  });

  it('state: under a state', () => {
    const r = parseState('state\n[*] -> Idle\nIdle\n  note waiting\n  -> Busy');
    expect(r.notes![0]).toMatchObject({ ref: 'Idle', body: 'waiting' });
  });

  it('class: under a class, beside its members', () => {
    const r = parseClassDiagram(
      'class\nUser\n  + name string\n  note root entity green\n  + id int'
    );
    expect(r.notes![0]).toMatchObject({ ref: 'User', body: 'root entity' });
    expect(r.classes[0]!.members).toHaveLength(2);
  });

  it('er: under a table; a column named note is quoted', () => {
    const r = parseERDiagram(
      'er\nusers\n  id int pk\n  note holds people\n  "note" text'
    );
    expect(r.notes![0]).toMatchObject({ ref: 'users', body: 'holds people' });
    expect(r.tables[0]!.columns.map((c) => c.name)).toEqual(['id', 'note']);
  });

  it('boxes-and-lines: under a box, never part of its description', () => {
    const r = parseBoxesAndLines(
      'boxes-and-lines\nAPI\n  the back end\n  note owned by core\nWeb\nWeb -> API'
    );
    expect(r.notes![0]).toMatchObject({ ref: 'API', body: 'owned by core' });
    const api = r.nodes.find((n) => n.label === 'API')!;
    expect(api.description).not.toContain('owned by core');
  });
});

describe('column-1 note — E_NOTE_NOT_INDENTED', () => {
  const cases: [string, string][] = [
    ['flowchart', 'flowchart\n[Cache]\nnote Cache warm'],
    ['state', 'state\n[*] -> Idle\nnote Idle waiting'],
    ['class', 'class\nUser\n  + name string\nnote User root'],
    ['er', 'er\nusers\n  id int pk\nnote users people'],
    ['boxes-and-lines', 'boxes-and-lines\nWeb\nnote Web front door'],
    ['bar', 'bar\nA 1\nB 2\nnote A tall'],
    ['line', 'line\nA 1\nB 2\nnote A tall'],
    ['version-control', 'version-control\nmain\n  init\nnote trunk starts'],
    ['map', 'map\npoi Lagos\nnote Busiest port'],
  ];
  for (const [type, src] of cases)
    it(`${type}: errors and draws nothing`, () => {
      expect(codes(src)).toContain('error:E_NOTE_NOT_INDENTED');
    });

  it('names the indented form, with the old target', () => {
    const d = parseFlowchart(
      'flowchart\n[Cache]\nnote Cache warm on boot'
    ).diagnostics.find((x) => x.code === 'E_NOTE_NOT_INDENTED')!;
    expect(d.message).toContain('Cache\n  note warm on boot');
  });

  it('consumes the old body, so no line of it becomes a node', () => {
    const r = parseFlowchart('flowchart\n[A]\nnote A\n  [Ghost]');
    expect(r.notes ?? []).toHaveLength(0);
    expect(r.nodes.map((n) => n.label)).toEqual(['A']);
  });

  it('a note under no element warns and draws nothing', () => {
    const r = parseFlowchart('flowchart\n[Group]\n  [A]\n[B]');
    expect(r.notes ?? []).toHaveLength(0);
  });
});

describe('version-control note colour', () => {
  it('peels a trailing colour word', () => {
    const r = parseVersionControl(
      'version-control\nmain\n  init\n  note trunk starts red'
    );
    expect(r.notes[0]).toMatchObject({ text: 'trunk starts', color: 'red' });
  });
  it('keeps a capitalised colour word as text', () => {
    const r = parseVersionControl(
      'version-control\nmain\n  init\n  note paint it Red'
    );
    expect(r.notes[0]!.text).toBe('paint it Red');
    expect(r.notes[0]!.color).toBeUndefined();
  });
});

describe('sequence: a bare note is never a participant', () => {
  for (const src of [
    'sequence\nnote\nA -> B',
    'sequence\nA\nnote\nB\nA -> B',
    'sequence\nnote right of A\nA -> B',
  ])
    it(JSON.stringify(src), () => {
      const r = parseSequenceDgmo(src);
      expect(r.participants.map((p) => p.id)).not.toContain('note');
      expect(
        r.diagnostics.some((d) => /note has no text/i.test(d.message))
      ).toBe(true);
    });
});

describe('body: a note line that starts with ** keeps its bold', () => {
  it('strips a bullet marker only when a space follows', () => {
    const r = parseBody('body\nchest\n  **sore** after lifting\n  - a bullet');
    expect(r.parts[0]!.notes).toEqual(['**sore** after lifting', 'a bullet']);
  });
});
