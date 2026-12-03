import { describe, it, expect } from 'vitest';
import { parseOrg } from '../src/org/parser';
import { MAX_ORG_NODES } from '../src/org/limits';
import type { OrgNode } from '../src/org/parser';
import { getPalette } from '../src/palettes';

const palette = getPalette('nord');

const people = (nodes: readonly OrgNode[]): number =>
  nodes.reduce(
    (sum, n) => sum + (n.isContainer ? 0 : 1) + people(n.children),
    0
  );

const errors = (src: string, code: string) =>
  parseOrg(src, palette.light).diagnostics.filter((d) => d.code === code);

const reports = (n: number) =>
  'org\nBoss\n' +
  Array.from({ length: n }, (_, i) => `  Report ${i}`).join('\n');

const members = (n: number) =>
  'org\nBoss\n  [Team]\n' +
  Array.from({ length: n }, (_, i) => `    Member ${i}`).join('\n');

/** Binary tree of `n` people, depth-first like the source reads. */
const tree = (n: number) => {
  const out = ['org'];
  let made = 0;
  const grow = (indent: number) => {
    if (made >= n) return;
    out.push(`${'  '.repeat(indent)}Node ${made++}`);
    grow(indent + 1);
    grow(indent + 1);
  };
  grow(0);
  return out.join('\n');
};

describe('org has no per-parent limit (#2618)', () => {
  it('draws every report under one boss', () => {
    const n = MAX_ORG_NODES - 1;
    const parsed = parseOrg(reports(n), palette.light);
    expect(parsed.roots[0]!.children).toHaveLength(n);
    expect(parsed.diagnostics).toEqual([]);
  });

  it('draws every member of one container', () => {
    const parsed = parseOrg(members(120), palette.light);
    const container = parsed.roots[0]!.children[0]!;
    expect(container.isContainer).toBe(true);
    expect(container.children).toHaveLength(120);
    expect(parsed.diagnostics).toEqual([]);
  });
});

describe('org node limit (#2504, #2618)', () => {
  it('is 250 people', () => {
    expect(MAX_ORG_NODES).toBe(250);
  });

  it('draws exactly MAX_ORG_NODES people with no error', () => {
    const src = tree(MAX_ORG_NODES);
    expect(people(parseOrg(src, palette.light).roots)).toBe(MAX_ORG_NODES);
    expect(errors(src, 'E_ORG_TOO_MANY_NODES')).toEqual([]);
  });

  it('a 255-node tree keeps the limit, one error on the first left out', () => {
    const src = tree(255);
    const parsed = parseOrg(src, palette.light);
    expect(people(parsed.roots)).toBe(MAX_ORG_NODES);
    const errs = errors(src, 'E_ORG_TOO_MANY_NODES');
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(2 + MAX_ORG_NODES);
    expect(errs[0]!.message).toContain('255');
    expect(errs[0]!.message).toContain('first 250');
    expect(errs[0]!.severity).toBe('error');
  });

  it('containers are not counted as people', () => {
    const src =
      'org\nBoss\n' +
      Array.from(
        { length: 5 },
        (_, t) =>
          `  [Team ${t}]\n` +
          Array.from({ length: 49 }, (_, i) => `    P${t}_${i}`).join('\n')
      ).join('\n');
    // 1 boss + 245 members = 246 people; with the 5 containers, 251.
    expect(errors(src, 'E_ORG_TOO_MANY_NODES')).toEqual([]);
    expect(people(parseOrg(src, palette.light).roots)).toBe(246);
  });
});
