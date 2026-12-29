import { describe, it, expect } from 'vitest';
import { parseFlowchart } from '../src/graph/flowchart-parser';
import { parseState } from '../src/graph/state-parser';
import { resolveNotes } from '../src/graph/notes';
import { getPalette } from '../src/palettes';

const nord = getPalette('nord').light;

const errors = (d: { severity: string }[]) =>
  d.filter((x) => x.severity === 'error');
const warnings = (d: { severity: string }[]) =>
  d.filter((x) => x.severity === 'warning');

describe('graph notes — parsing', () => {
  // AC1
  it('collects a single-line node note with no errors', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(Start) -> [Validate] -> (Done)',
        '[Validate]',
        '  note a comment',
      ].join('\n')
    );
    expect(parsed.error).toBeNull();
    expect(parsed.notes?.length).toBe(1);
    expect(parsed.notes![0]!.ref).toBe('Validate');
    expect(parsed.notes![0]!.body).toBe('a comment');
    expect(errors([...parsed.diagnostics])).toHaveLength(0);

    // The ref resolves to the Validate node's id.
    const byNode = resolveNotes(parsed.notes!, parsed.nodes);
    const validate = parsed.nodes.find((n) => n.label === 'Validate')!;
    expect(byNode.get(validate.id)?.body).toBe('a comment');
  });

  // AC2
  it('collects an indented multi-line body and tracks endLineNumber', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(A) -> (B)',
        '(A)',
        '  note',
        '    line one',
        '    line two',
      ].join('\n')
    );
    expect(parsed.notes?.length).toBe(1);
    const note = parsed.notes![0]!;
    expect(note.body).toBe('line one\nline two');
    expect(note.lineNumber).toBe(4);
    expect(note.endLineNumber).toBe(6);
  });

  it('joins an inline body with following indented lines', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(A) -> (B)',
        '(A)',
        '  note inline start',
        '    more detail',
      ].join('\n')
    );
    expect(parsed.notes![0]!.body).toBe('inline start\nmore detail');
    expect(parsed.notes![0]!.endLineNumber).toBe(5);
  });

  // AC3
  it('errors on a column-1 note and draws nothing (E_NOTE_NOT_INDENTED)', () => {
    const parsed = parseFlowchart(
      ['flowchart', '(Start) -> (Done)', 'note Done finish here'].join('\n')
    );
    expect(parsed.notes ?? []).toHaveLength(0);
    expect(
      errors([...parsed.diagnostics]).some(
        (e) => e.code === 'E_NOTE_NOT_INDENTED'
      )
    ).toBe(true);
  });

  // AC4
  it('state: note resolves and is not swallowed by [Group] parsing', () => {
    const parsed = parseState(
      [
        'state',
        '[Region]',
        '  Idle -> Active',
        '  Idle',
        '    note waiting',
      ].join('\n')
    );
    expect(parsed.error).toBeNull();
    expect(parsed.notes?.length).toBe(1);
    expect(parsed.notes![0]!.ref).toBe('Idle');
    expect(errors([...parsed.diagnostics])).toHaveLength(0);
    const byNode = resolveNotes(parsed.notes!, parsed.nodes);
    const idle = parsed.nodes.find((n) => n.label === 'Idle')!;
    expect(byNode.has(idle.id)).toBe(true);
  });

  it('state: `note -> Active` stays a transition, not an annotation', () => {
    const parsed = parseState(['state', 'note -> Active'].join('\n'));
    // "note" is a state, edge to Active — no note collected.
    expect(parsed.notes ?? []).toHaveLength(0);
    expect(parsed.edges.length).toBe(1);
  });

  // AC5
  it('errors on a column-1 note naming a typo (nothing resolved, no silent drop)', () => {
    const parsed = parseFlowchart(
      ['flowchart', '(Start) -> [Process] -> (Done)', 'note Proces typo'].join(
        '\n'
      )
    );
    expect(parsed.notes ?? []).toHaveLength(0);
    const errs = errors([...parsed.diagnostics]);
    expect(errs.some((e) => e.code === 'E_NOTE_NOT_INDENTED')).toBe(true);
  });

  // AC6
  it('warns and keeps the first when a node has two notes', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(Start) -> [Validate] -> (Done)',
        '[Validate]',
        '  note first',
        '  note second',
      ].join('\n')
    );
    expect(parsed.notes?.length).toBe(2);
    const warns = warnings([...parsed.diagnostics]);
    expect(warns.some((w) => /multiple notes/i.test(w.message))).toBe(true);

    const byNode = resolveNotes(parsed.notes!, parsed.nodes);
    const validate = parsed.nodes.find((n) => n.label === 'Validate')!;
    expect(byNode.get(validate.id)?.body).toBe('first');
  });

  it('parses `no-notes` as a boolean option', () => {
    const parsed = parseFlowchart(
      ['flowchart', 'no-notes', '(A) -> (B)', '(A)', '  note x'].join('\n')
    );
    expect(parsed.options['no-notes']).toBe('on');
  });

  // AC7 (second clause): parse runs even with no-notes, so a column-1
  // note still errors (suppression is render-time only — ADR-4).
  it('still errors on a column-1 note under no-notes', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        'no-notes',
        '(Start) -> [Process] -> (Done)',
        'note Proces typo',
      ].join('\n')
    );
    expect(
      errors([...parsed.diagnostics]).some(
        (e) => e.code === 'E_NOTE_NOT_INDENTED'
      )
    ).toBe(true);
  });

  it('allows arrows inside a note body (no silent drop)', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(Start) -> [Validate] -> (Done)',
        '[Validate]',
        '  note flows A -> B internally',
      ].join('\n')
    );
    expect(parsed.notes?.length).toBe(1);
    expect(parsed.notes![0]!.body).toBe('flows A -> B internally');
    expect(errors([...parsed.diagnostics])).toHaveLength(0);
  });

  it('warns and skips a note with no text', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(Start) -> [Validate] -> (Done)',
        '[Validate]',
        '  note',
      ].join('\n')
    );
    expect(parsed.notes ?? []).toHaveLength(0);
    expect(
      warnings([...parsed.diagnostics]).some((w) => /no text/.test(w.message))
    ).toBe(true);
  });

  it('colors a note via a trailing lowercase color word', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(Start) -> [Validate] -> (Done)',
        '[Validate]',
        '  note checks the manifest red',
      ].join('\n'),
      nord
    );
    const note = parsed.notes![0]!;
    expect(note.color).toBe(nord.colors.red);
    expect(note.body).toBe('checks the manifest');
  });

  it('keeps a capitalized color word as literal body text (escape hatch)', () => {
    const parsed = parseFlowchart(
      [
        'flowchart',
        '(Start) -> [Validate]',
        '[Validate]',
        '  note stays Red',
      ].join('\n'),
      nord
    );
    const note = parsed.notes![0]!;
    expect(note.color).toBeUndefined();
    expect(note.body).toBe('stays Red');
  });

  it('does not peel a color from a node named like a color', () => {
    const parsed = parseFlowchart(
      ['flowchart', '(red) -> (Done)', '(red)', '  note be careful'].join('\n'),
      nord
    );
    const note = parsed.notes![0]!;
    expect(note.ref).toBe('red');
    expect(note.color).toBeUndefined();
    expect(note.body).toBe('be careful');
  });

  it('colors a state note too', () => {
    const parsed = parseState(
      ['state', '[*] -> Idle -> Active', 'Active', '  note waiting green'].join(
        '\n'
      ),
      nord
    );
    expect(parsed.notes![0]!.color).toBe(nord.colors.green);
    expect(parsed.notes![0]!.body).toBe('waiting');
  });

  it('owner is the last node of a chain; a multi-word label is the ref', () => {
    const parsed = parseFlowchart(
      ['flowchart', '(Done) -> (Order Received)', '  note ok'].join('\n')
    );
    expect(errors([...parsed.diagnostics])).toHaveLength(0);
    const byNode = resolveNotes(parsed.notes!, parsed.nodes);
    const node = parsed.nodes.find((n) => n.label === 'Order Received')!;
    expect(byNode.get(node.id)?.body).toBe('ok');
  });
});
