import { describe, it, expect } from 'vitest';
import { parseSequenceDgmo } from '../src/sequence/parser';
import {
  resolveSequenceView,
  sequenceViewChanged,
  sequenceStateAsWritten,
} from '../src/sequence/views';

const BASE = `sequence Checkout

tag c
  Internal red
  Happy green
  PII blue

[Storefront]
  Web
  API
[Money]
  Payments
  Stripe
[Solo] collapsed
  Only

== Place order ==
Web -POST-> API | c: Internal
API -charge-> Payments | c: Happy
if score below 0.8
  Payments -intent-> Stripe | c: PII
else if manual review
  Payments -review-> API
else
  Payments -declined-> API
== Confirm ==
loop retry payment
  API -ok-> Web
loop retry payment
  API -ok-> Web
`;

const parse = (views: string) => parseSequenceDgmo(BASE + '\n' + views);
const resolve = (views: string, name = 'V') =>
  resolveSequenceView(parse(views), name);

describe('view block parsing', () => {
  it('reads the block and every verb', () => {
    const p = parse(`view V
  collapse Storefront
  expand Money
  fold Place order
  pick if score below 0.8: else
  hide c: Internal
  only c: PII
  tag c
`);
    expect(p.views).toHaveLength(1);
    expect(p.views[0]!.actions.map((a) => a.verb)).toEqual([
      'collapse',
      'expand',
      'fold',
      'pick',
      'hide',
      'only',
      'tag',
    ]);
    expect(p.error).toBeNull();
  });

  it('warns on an unknown verb and keeps going', () => {
    const p = parse('view V\n  frobnicate X\n  collapse Storefront');
    expect(p.diagnostics.some((d) => /not a view verb/.test(d.message))).toBe(
      true
    );
    expect(p.views[0]!.actions).toHaveLength(1);
    expect(p.error).toBeNull();
  });

  it('a diagram with no view has none', () => {
    expect(parseSequenceDgmo(BASE).views).toEqual([]);
  });
});

describe('view verbs, each alone', () => {
  it('collapse folds a group', () => {
    const p = parse('view V\n  collapse Storefront');
    const line = p.groups.find((g) => g.name === 'Storefront')!.lineNumber;
    expect([...resolveSequenceView(p, 'V').state.collapsedGroups]).toContain(
      line
    );
  });
  it('expand opens a group the source collapsed', () => {
    const p = parse('view V\n  expand Solo');
    // Solo has one member, so it cannot collapse anyway; use a real one.
    expect(resolveSequenceView(p, 'V').warnings).toEqual([]);
    const src = BASE.replace('[Money]', '[Money] collapsed');
    const q = parseSequenceDgmo(src + '\nview V\n  expand Money');
    expect(sequenceStateAsWritten(q).collapsedGroups.size).toBe(1);
    expect(resolveSequenceView(q, 'V').state.collapsedGroups.size).toBe(0);
  });
  it('fold folds a section by title and a block by head', () => {
    const r = resolve('view V\n  fold Place order, if score below 0.8');
    const p = parse('');
    expect(r.state.collapsedSections.size).toBe(1);
    expect(r.state.collapsedBlocks.size).toBe(1);
    expect(r.warnings).toEqual([]);
    expect(p).toBeTruthy();
  });
  it('fold of two blocks with one label folds both and warns', () => {
    const r = resolve('view V\n  fold loop retry payment');
    expect(r.state.collapsedBlocks.size).toBe(2);
    expect(r.warnings[0]!.message).toMatch(/2 blocks are named/);
  });
  it('pick picks one branch of an if', () => {
    const p = parse('view V\n  pick if score below 0.8: else');
    const r = resolveSequenceView(p, 'V');
    const ifBlock = p.elements.find(
      (e) => e.kind === 'block' && e.type === 'if'
    );
    expect(r.state.pickedBranches.size).toBe(1);
    expect([...r.state.pickedBranches][0]).toBe(
      (ifBlock as { elseLineNumber: number }).elseLineNumber
    );
  });
  it('pick takes an else if by its label', () => {
    const r = resolve('view V\n  pick if score below 0.8: manual review');
    expect(r.warnings).toEqual([]);
    expect(r.state.pickedBranches.size).toBe(1);
  });
  it('hide hides a tag value, never a lifeline', () => {
    const r = resolve('view V\n  hide c: Internal, Happy');
    expect([...r.state.hiddenTagValues.get('c')!].sort()).toEqual([
      'happy',
      'internal',
    ]);
  });
  it('only hides every other value', () => {
    const r = resolve('view V\n  only c: PII');
    expect([...r.state.hiddenTagValues.get('c')!].sort()).toEqual([
      'happy',
      'internal',
    ]);
  });
  it('tag sets the active group', () => {
    expect(resolve('view V\n  tag c').state.activeTagGroup).toBe('c');
  });
});

describe('view application', () => {
  it('applies lines in order', () => {
    const r = resolve('view V\n  hide c: Internal\n  only c: PII');
    expect([...r.state.hiddenTagValues.get('c')!].sort()).toEqual([
      'happy',
      'internal',
    ]);
    const r2 = resolve('view V\n  only c: PII\n  hide c: PII');
    expect([...r2.state.hiddenTagValues.get('c')!].sort()).toEqual([
      'happy',
      'internal',
      'pii',
    ]);
  });
  it('does not inherit another view', () => {
    const r = resolve('view A\n  collapse Money\n\nview V\n  fold Confirm');
    expect(r.state.collapsedGroups.size).toBe(0);
  });
});

describe('names that are gone', () => {
  it('warn in the parser, and the rest of the view still applies', () => {
    const p = parse('view V\n  collapse Nope, Storefront\n  fold Missing');
    const msgs = p.diagnostics.map((d) => d.message);
    expect(msgs).toContain('view V: no group named Nope');
    expect(msgs.some((m) => /no section or block named Missing/.test(m))).toBe(
      true
    );
    expect(resolveSequenceView(p, 'V').state.collapsedGroups.size).toBe(1);
    expect(p.error).toBeNull();
  });
  it('a view that does not exist resolves to found: false', () => {
    const r = resolve('view V\n  collapse Money', 'Gone');
    expect(r.found).toBe(false);
    expect(r.state.collapsedGroups.size).toBe(0);
  });
});

describe('sequenceViewChanged', () => {
  it('is false for what the view sets and true once a part differs', () => {
    const r = resolve('view V\n  fold Confirm');
    expect(sequenceViewChanged(r, {})).toBe(false);
    expect(
      sequenceViewChanged(r, { collapsedSections: r.state.collapsedSections })
    ).toBe(false);
    expect(sequenceViewChanged(r, { collapsedSections: new Set() })).toBe(true);
  });
});

describe('view completion', () => {
  const p = parseSequenceDgmo(BASE + '\nview V\n  collapse Storefront');
  const above = ['view V'];
  it('offers the verbs at the start of a view line', async () => {
    const { sequenceViewCompletion } = await import('../src/sequence/views');
    const c = sequenceViewCompletion(p, above, '  ')!;
    expect(c.options.map((o) => o.label)).toEqual([
      'collapse',
      'expand',
      'fold',
      'pick',
      'hide',
      'only',
      'tag',
    ]);
  });
  it('completes each name from the diagram', async () => {
    const { sequenceViewCompletion } = await import('../src/sequence/views');
    const labels = (line: string) =>
      sequenceViewCompletion(p, above, line)?.options.map((o) => o.label);
    expect(labels('  collapse ')).toEqual(['Storefront', 'Money', 'Solo']);
    expect(labels('  fold ')).toContain('Place order');
    expect(labels('  fold ')).toContain('if score below 0.8');
    expect(labels('  pick if score below 0.8: ')).toEqual([
      'if',
      'manual review',
      'else',
    ]);
    expect(labels('  hide c: Internal, ')).toEqual([
      'Internal',
      'Happy',
      'PII',
    ]);
    expect(labels('  tag ')).toEqual(['c']);
  });
  it('is silent outside a view block', async () => {
    const { sequenceViewCompletion } = await import('../src/sequence/views');
    expect(sequenceViewCompletion(p, ['Web -> API'], '  ')).toBeNull();
  });
});
