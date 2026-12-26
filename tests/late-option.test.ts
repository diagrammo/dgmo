import { describe, expect, it } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { liftLateOptions } from '../src/unknown-option';
import { parseOrg } from '../src/org/parser';
import { parseKanban } from '../src/kanban/parser';

// An option after content is one warning on every chart type, and it is
// still applied (spec §1.9, decision #67, #3425).
const late = (src: string) =>
  parseDgmo(src)
    .diagnostics.filter((d) => d.code === 'W_DIRECTIVE_AFTER_CONTENT')
    .map((d) => d.line);

describe('liftLateOptions', () => {
  it('moves a late option and its block to the header end', () => {
    const src = 'bar Loot\nGold 10\nstack\n  Rum orange\nSilver 5\n';
    const r = liftLateOptions(src, 'bar');
    expect(r.content).toBe(
      'bar Loot\nstack\n  Rum orange\nGold 10\nSilver 5\n'
    );
    expect(r.diagnostics.map((d) => d.line)).toEqual([3]);
    // Rewritten line → the author's line.
    expect([1, 2, 3, 4, 5].map(r.toOriginal)).toEqual([1, 3, 4, 2, 5]);
  });

  it('leaves alone a data row named like an option', () => {
    expect(late('bar Loot\nGold 10\nmean 40 40\n')).toEqual([]);
  });

  it('leaves alone words that belong to the element above', () => {
    expect(late('goal Chests\n[Hold]\nactual 64\ntarget 100\n')).toEqual([]);
    expect(late('bracket Cup\nseed 1 Pearl\nseed 2 Anne\n')).toEqual([]);
  });

  it('leaves alone options legal anywhere', () => {
    expect(
      late('pie Loot\nGold 10\nSilver 5\nsubtitle Q1\npalette nord\n')
    ).toEqual([]);
  });

  it('warns once per late line and keeps the author line numbers', () => {
    const src =
      'sequence Login\nA -hi-> B\nautonumber\nB -ok-> C\nno-activations\n';
    expect(late(src).sort()).toEqual([3, 5]);
    expect(parseDgmo(src).diagnostics).toHaveLength(2);
  });

  it('an element keyword starts the content', () => {
    expect(late('swimlane Flow\nlane Writer\n  Draft\ndirection-tb\n')).toEqual(
      [4]
    );
  });
});

describe('parsers called directly apply a late option', () => {
  it('org reads a late direction-lr as the option, not a node', () => {
    const r = parseOrg('org Crew\nAlice\n  Bob\ndirection-lr\n');
    expect(r.direction).toBe('LR');
    expect(r.roots.map((n) => n.label)).toEqual(['Alice']);
    expect(r.diagnostics.map((d) => `${d.line}:${d.code}`)).toEqual([
      '4:W_DIRECTIVE_AFTER_CONTENT',
    ]);
  });

  it('kanban reads a late no-legend as the option, not a card', () => {
    const r = parseKanban('kanban Board\n[Todo]\n  Card one\nno-legend\n');
    expect(r.columns.flatMap((c) => c.cards.map((k) => k.title))).toEqual([
      'Card one',
    ]);
    expect(r.diagnostics.map((d) => `${d.line}:${d.code}`)).toEqual([
      '4:W_DIRECTIVE_AFTER_CONTENT',
    ]);
  });
});
