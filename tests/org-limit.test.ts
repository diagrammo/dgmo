import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseOrg } from '../src/org/parser';
import { renderOrgForExport } from '../src/org/renderer';
import {
  MAX_ORG_NODES,
  MAX_ORG_SIBLINGS,
  MAX_ORG_VIEWBOX_WIDTH,
} from '../src/org/limits';
import type { OrgNode } from '../src/org/parser';
import { getPalette } from '../src/palettes';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  for (const [k, v] of Object.entries({
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  }))
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
});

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

describe('org sibling limit (#2504)', () => {
  it('draws exactly MAX_ORG_SIBLINGS reports with no error', () => {
    const parsed = parseOrg(reports(MAX_ORG_SIBLINGS), palette.light);
    expect(parsed.roots[0]!.children).toHaveLength(MAX_ORG_SIBLINGS);
    expect(
      errors(reports(MAX_ORG_SIBLINGS), 'E_ORG_TOO_MANY_SIBLINGS')
    ).toEqual([]);
  });

  it('250 reports: keeps the limit, one error on the first dropped line', () => {
    const src = reports(250);
    const parsed = parseOrg(src, palette.light);
    expect(parsed.roots[0]!.children).toHaveLength(MAX_ORG_SIBLINGS);
    const errs = errors(src, 'E_ORG_TOO_MANY_SIBLINGS');
    expect(errs).toHaveLength(1);
    // Line 1 is `org`, 2 is `Boss`, report i is line 3 + i.
    expect(errs[0]!.line).toBe(3 + MAX_ORG_SIBLINGS);
    expect(errs[0]!.message).toContain('250');
    expect(errs[0]!.severity).toBe('error');
  });

  it('120 container members: same result for the members', () => {
    const src = members(120);
    const container = parseOrg(src, palette.light).roots[0]!.children[0]!;
    expect(container.isContainer).toBe(true);
    expect(container.children).toHaveLength(MAX_ORG_SIBLINGS);
    const errs = errors(src, 'E_ORG_TOO_MANY_SIBLINGS');
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(4 + MAX_ORG_SIBLINGS);
  });

  it('draws within the measured viewBox width', () => {
    const svg = renderOrgForExport(reports(250), 'light', palette.light);
    const vb = svg.match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/);
    expect(vb).not.toBeNull();
    expect(Number(vb![3])).toBeLessThanOrEqual(MAX_ORG_VIEWBOX_WIDTH);
  });
});

describe('org node limit (#2504)', () => {
  it('draws exactly MAX_ORG_NODES people with no error', () => {
    const src = tree(MAX_ORG_NODES);
    expect(people(parseOrg(src, palette.light).roots)).toBe(MAX_ORG_NODES);
    expect(errors(src, 'E_ORG_TOO_MANY_NODES')).toEqual([]);
  });

  it('a 255-node binary tree keeps the limit, one error on the first left out', () => {
    const src = tree(255);
    const parsed = parseOrg(src, palette.light);
    expect(people(parsed.roots)).toBe(MAX_ORG_NODES);
    const errs = errors(src, 'E_ORG_TOO_MANY_NODES');
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(2 + MAX_ORG_NODES);
    expect(errs[0]!.message).toContain('255');
  });

  it('containers are not counted as people', () => {
    const src =
      'org\nBoss\n' +
      Array.from(
        { length: 5 },
        (_, t) =>
          `  [Team ${t}]\n` +
          Array.from({ length: 9 }, (_, i) => `    P${t}_${i}`).join('\n')
      ).join('\n');
    // 1 boss + 45 members = 46 people under 5 containers.
    expect(errors(src, 'E_ORG_TOO_MANY_NODES')).toEqual([]);
    expect(people(parseOrg(src, palette.light).roots)).toBe(46);
  });
});
