// Renaming a mindmap tag group from its legend title (diagrammo/diagrammo#2629).
import { describe, expect, it } from 'vitest';
import { renameMindmapTagGroup } from '../src/mindmap/edit';
import { parseMindmap } from '../src/mindmap/parser';

const ok = (r: ReturnType<typeof renameMindmapTagGroup>): string => {
  if (!r.ok) throw new Error(r.reason);
  return r.text;
};

describe('renameMindmapTagGroup', () => {
  it('renames the heading and every full-name key, leaving alias keys', () => {
    const src = [
      'mindmap Loot',
      'active-tag Worth',
      'tag Worth as w',
      '  Priceless red',
      '  Trifling blue',
      'Gold worth: Priceless',
      'Rope w: Trifling, description: "frayed, worth: nothing"',
    ].join('\n');
    expect(ok(renameMindmapTagGroup(src, 'Worth', 'Value'))).toBe(
      [
        'mindmap Loot',
        'active-tag Value',
        'tag Value as w',
        '  Priceless red',
        '  Trifling blue',
        'Gold value: Priceless',
        'Rope w: Trifling, description: "frayed, worth: nothing"',
      ].join('\n')
    );
  });

  it('quotes a name with a space and keys nodes by its key', () => {
    const src = [
      'mindmap Loot',
      'tag Worth',
      '  Priceless red',
      'Gold worth: Priceless',
    ].join('\n');
    const next = ok(renameMindmapTagGroup(src, 'worth', 'Street Value'));
    expect(next.split('\n')[1]).toBe('tag "Street Value"');
    expect(next.split('\n')[3]).toBe('Gold street-value: Priceless');
    const p = parseMindmap(next);
    expect(p.tagGroups[0]!.name).toBe('Street Value');
    const all = (ns: typeof p.roots): typeof p.roots =>
      ns.flatMap((n) => [n, ...all(n.children)]);
    expect(
      all(p.roots).find((n) => n.label === 'Gold')!.metadata['street-value']
    ).toBe('Priceless');
  });

  it('keeps inline entries on the heading', () => {
    const src = [
      'mindmap Loot',
      'tag Worth as w High red, Low blue',
      'Gold w: High',
    ].join('\n');
    expect(
      ok(renameMindmapTagGroup(src, 'Worth', 'Value')).split('\n')[1]
    ).toBe('tag Value as w High red, Low blue');
  });

  it('refuses an empty name and a name another group has', () => {
    const src = [
      'mindmap Loot',
      'tag Worth',
      '  A red',
      'tag Hold',
      '  B blue',
      'X worth: A',
    ].join('\n');
    expect(renameMindmapTagGroup(src, 'Worth', '  ').ok).toBe(false);
    expect(renameMindmapTagGroup(src, 'Worth', 'hold').ok).toBe(false);
    expect(renameMindmapTagGroup(src, 'Nope', 'X').ok).toBe(false);
  });

  it('is a no-op for the same name', () => {
    const src = ['mindmap Loot', 'tag Worth', '  A red'].join('\n');
    expect(ok(renameMindmapTagGroup(src, 'Worth', 'Worth'))).toBe(src);
  });
});
