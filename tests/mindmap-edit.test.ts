import { describe, it, expect } from 'vitest';
import {
  copyMindmapSubtree,
  deleteMindmapNode,
  deleteMindmapNodeKeepChildren,
  insertMindmapParent,
  insertMindmapSiblingAbove,
  insertMindmapChild,
  insertMindmapSibling,
  insertMindmapSubtree,
  mindmapGroupTops,
  moveMindmapNode,
  moveMindmapNodes,
  readMindmapOutline,
  renameMindmapNode,
  renameMindmapTagValue,
  setMindmapNodeColor,
  setMindmapNodeDescription,
  setMindmapNodeTag,
  type MindmapEditResult,
} from '../src/mindmap/edit';
import { parseMindmap } from '../src/mindmap/parser';
import { MAX_MINDMAP_DEPTH, MAX_MINDMAP_NODES } from '../src/mindmap/limits';
import type { MindmapNode } from '../src/mindmap/types';

// The canvas-editing ops (#2575): each is text → text, keyed by a node's
// source line, and refuses rather than write a file that reads back wrong.

const lines = (...l: string[]): string => l.join('\n');

const BASE = lines(
  'mindmap Launch plan', //    1
  '  Marketing', //            2
  '    Blog post', //          3
  '    Newsletter', //         4
  '  Product', //              5
  '    Beta invites', //       6
  '    Pricing page', //       7
  '  Support', //              8
  '    FAQ' //                 9
);

function ok(r: MindmapEditResult): { text: string; line: number | null } {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r;
}

/** The tree as nested labels, so a test reads as the outline it expects. */
function shape(text: string): unknown {
  const walk = (n: MindmapNode): unknown =>
    n.children.length ? { [n.label]: n.children.map(walk) } : n.label;
  return parseMindmap(text).roots.map(walk);
}

describe('insertMindmapChild', () => {
  it('adds a last child at the existing children’s indent', () => {
    const r = ok(insertMindmapChild(BASE, 5, 'Changelog'));
    expect(r.text.split('\n')[7]).toBe('    Changelog');
    expect(r.line).toBe(8);
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Marketing: ['Blog post', 'Newsletter'] },
          { Product: ['Beta invites', 'Pricing page', 'Changelog'] },
          { Support: ['FAQ'] },
        ],
      },
    ]);
  });

  it('gives a leaf its first child one indent step deeper', () => {
    const r = ok(insertMindmapChild(BASE, 7, 'Tiers'));
    expect(r.text.split('\n')[7]).toBe('      Tiers');
    expect(r.line).toBe(8);
  });

  it('goes after the subtree’s description lines, never between node and description', () => {
    const text = lines(
      'mindmap Root',
      '  Auth',
      '    description: Handle login',
      '  Billing'
    );
    const r = ok(insertMindmapChild(text, 2, 'Login page'));
    expect(r.text).toBe(
      lines(
        'mindmap Root',
        '  Auth',
        '    description: Handle login',
        '    Login page',
        '  Billing'
      )
    );
    expect(parseMindmap(r.text).diagnostics).toEqual([]);
  });

  it('keeps blank and comment lines inside a subtree but inserts before trailing ones', () => {
    const text = lines('mindmap Root', '  A', '', '    A1', '  // note', '  B');
    const r = ok(insertMindmapChild(text, 2, 'A2'));
    expect(r.text).toBe(
      lines('mindmap Root', '  A', '', '    A1', '    A2', '  // note', '  B')
    );
  });

  it('adds a top-level branch on the title root, after the whole tree', () => {
    const r = ok(insertMindmapChild(BASE, 1, 'Sales'));
    expect(r.text.split('\n').at(-1)).toBe('  Sales');
    expect(r.line).toBe(10);
  });

  it('adds the first branch of an empty map after its tag block, not before it', () => {
    const text = lines(
      'mindmap Root',
      '',
      'tag Priority as p',
      '  High red',
      ''
    );
    const r = ok(insertMindmapChild(text, 1, 'First'));
    expect(r.text).toBe(
      lines('mindmap Root', '', 'tag Priority as p', '  High red', 'First', '')
    );
    expect(shape(r.text)).toEqual([{ Root: ['First'] }]);
  });

  it('follows a tab-indented file with tabs', () => {
    const text = lines('mindmap Root', '\tA', '\t\tA1');
    const r = ok(insertMindmapChild(text, 3, 'deep'));
    expect(r.text.split('\n')[3]).toBe('\t\t\tdeep');
  });

  it('follows a four-space file with four spaces', () => {
    const text = lines('mindmap Root', '    A');
    const r = ok(insertMindmapChild(text, 2, 'A1'));
    expect(r.text.split('\n')[2]).toBe('        A1');
  });

  it('refuses a label the parser would read differently', () => {
    const r = insertMindmapChild(BASE, 5, 'Turn it blue');
    expect(r.ok).toBe(false);
  });

  it('refuses an empty or multi-line label', () => {
    expect(insertMindmapChild(BASE, 5, '  ').ok).toBe(false);
    expect(insertMindmapChild(BASE, 5, 'a\nb').ok).toBe(false);
  });

  it('refuses past MAX_MINDMAP_NODES', () => {
    const many = ['mindmap Root'];
    for (let i = 1; i < MAX_MINDMAP_NODES; i++) many.push(`  N${i}`);
    const r = insertMindmapChild(many.join('\n'), 1, 'One more');
    expect(r).toEqual({
      ok: false,
      reason: expect.stringContaining(String(MAX_MINDMAP_NODES)),
    });
  });

  it('refuses past MAX_MINDMAP_DEPTH', () => {
    const deep = ['mindmap Root'];
    for (let d = 1; d < MAX_MINDMAP_DEPTH; d++)
      deep.push(`${'  '.repeat(d)}L${d}`);
    const r = insertMindmapChild(deep.join('\n'), deep.length, 'Too deep');
    expect(r).toEqual({
      ok: false,
      reason: expect.stringContaining(String(MAX_MINDMAP_DEPTH)),
    });
  });

  it('names a missing line', () => {
    expect(insertMindmapChild(BASE, 99, 'X').ok).toBe(false);
  });
});

describe('insertMindmapSibling', () => {
  it('adds the next sibling after the node’s whole subtree', () => {
    const r = ok(insertMindmapSibling(BASE, 2, 'Sales'));
    expect(r.text.split('\n')[4]).toBe('  Sales');
    expect(r.line).toBe(5);
  });

  it('on the title root adds a branch', () => {
    const r = ok(insertMindmapSibling(BASE, 1, 'Sales'));
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Marketing: ['Blog post', 'Newsletter'] },
          { Product: ['Beta invites', 'Pricing page'] },
          { Support: ['FAQ'] },
          'Sales',
        ],
      },
    ]);
  });

  it('in a mindmap with no title adds another root', () => {
    const text = lines('mindmap', 'One', '  One a', 'Two');
    const r = ok(insertMindmapSibling(text, 2, 'One and a half'));
    expect(r.text).toBe(
      lines('mindmap', 'One', '  One a', 'One and a half', 'Two')
    );
  });
});

describe('deleteMindmapNode', () => {
  it('removes the node and its subtree, selecting the previous sibling', () => {
    const r = ok(deleteMindmapNode(BASE, 5));
    expect(r.text).toBe(
      lines(
        'mindmap Launch plan',
        '  Marketing',
        '    Blog post',
        '    Newsletter',
        '  Support',
        '    FAQ'
      )
    );
    expect(r.line).toBe(2);
  });

  it('selects the parent when the first child goes', () => {
    expect(ok(deleteMindmapNode(BASE, 3)).line).toBe(2);
  });

  it('takes the description lines with it', () => {
    const text = lines('mindmap R', '  A', '    description: x', '  B');
    expect(ok(deleteMindmapNode(text, 2)).text).toBe(lines('mindmap R', '  B'));
  });

  it('refuses the title root', () => {
    expect(deleteMindmapNode(BASE, 1).ok).toBe(false);
  });
});

describe('insertMindmapSiblingAbove (#2636)', () => {
  it('adds the previous sibling on the node’s own line', () => {
    const r = ok(insertMindmapSiblingAbove(BASE, 5, 'Sales'));
    expect(r.text.split('\n').slice(3, 6)).toEqual([
      '    Newsletter',
      '  Sales',
      '  Product',
    ]);
    expect(r.line).toBe(5);
  });

  it('on the title root adds the first branch', () => {
    const r = ok(insertMindmapSiblingAbove(BASE, 1, 'Sales'));
    expect(r.text.split('\n')[1]).toBe('  Sales');
    expect(r.line).toBe(2);
    expect(parseMindmap(r.text).roots[0]!.children[0]!.label).toBe('Sales');
  });

  it('on an empty title adds its first branch', () => {
    const r = ok(insertMindmapSiblingAbove('mindmap R', 1, 'A'));
    expect(shape(r.text)).toEqual([{ R: ['A'] }]);
  });

  it('in a mindmap with no title adds a root above', () => {
    const text = lines('mindmap', 'One', '  One a', 'Two');
    const r = ok(insertMindmapSiblingAbove(text, 4, 'Half'));
    expect(r.text).toBe(lines('mindmap', 'One', '  One a', 'Half', 'Two'));
  });
});

describe('insertMindmapParent (#2636)', () => {
  it('puts a new node between a deep node and its parent', () => {
    const r = ok(insertMindmapParent(BASE, 6, 'Invites'));
    expect(r.text.split('\n').slice(4, 8)).toEqual([
      '  Product',
      '    Invites',
      '      Beta invites',
      '    Pricing page',
    ]);
    expect(r.line).toBe(6);
  });

  it('carries the whole subtree and its descriptions down a level', () => {
    const text = lines(
      'mindmap R',
      '  A',
      '    description: about A',
      '    A1',
      '      A1a',
      '  B'
    );
    const r = ok(insertMindmapParent(text, 2, 'Group'));
    expect(r.text).toBe(
      lines(
        'mindmap R',
        '  Group',
        '    A',
        '      description: about A',
        '      A1',
        '        A1a',
        '  B'
      )
    );
    const a = parseMindmap(r.text).roots[0]!.children[0]!.children[0]!;
    expect(a.description).toEqual(['about A']);
  });

  it('hands a root branch’s side to the new branch', () => {
    const text = lines('mindmap R', '  A side: left', '    A1', '  B');
    const r = ok(insertMindmapParent(text, 2, 'Group'));
    expect(r.text).toBe(
      lines('mindmap R', '  Group side: left', '    A', '      A1', '  B')
    );
    expect(parseMindmap(r.text).diagnostics).toEqual([]);
  });

  it('keeps the node’s colour and tags on the node', () => {
    const text = lines(
      'mindmap R',
      '',
      'tag Priority as p',
      '  High red',
      '',
      '  A blue p: High, side: right'
    );
    const r = ok(insertMindmapParent(text, 6, 'G'));
    expect(r.text.split('\n').slice(5)).toEqual([
      '  G side: right',
      '    A blue p: High',
    ]);
  });

  it('in a mindmap with no title makes a new root', () => {
    const text = lines('mindmap', 'One', '  One a', 'Two');
    const r = ok(insertMindmapParent(text, 4, 'Top'));
    expect(shape(r.text)).toEqual([{ One: ['One a'] }, { Top: ['Two'] }]);
  });

  it('refuses the title root and a nesting past the limit', () => {
    expect(insertMindmapParent(BASE, 1, 'X').ok).toBe(false);
    const deep = [
      'mindmap',
      ...Array.from(
        { length: MAX_MINDMAP_DEPTH },
        (_, i) => '  '.repeat(i) + `N${i}`
      ),
    ].join('\n');
    expect(insertMindmapParent(deep, 2, 'X').ok).toBe(false);
  });
});

describe('deleteMindmapNodeKeepChildren (#2637)', () => {
  it('lifts the children into the node’s place, in order', () => {
    const r = ok(deleteMindmapNodeKeepChildren(BASE, 5));
    expect(r.text).toBe(
      lines(
        'mindmap Launch plan',
        '  Marketing',
        '    Blog post',
        '    Newsletter',
        '  Beta invites',
        '  Pricing page',
        '  Support',
        '    FAQ'
      )
    );
    expect(r.line).toBe(2); // the previous sibling, as a delete selects
  });

  it('drops the node’s description and keeps grandchildren under their parent', () => {
    const text = lines(
      'mindmap R',
      '  A',
      '    description: about A',
      '    A1',
      '      A1a',
      '    A2'
    );
    const r = ok(deleteMindmapNodeKeepChildren(text, 2));
    expect(r.text).toBe(lines('mindmap R', '  A1', '    A1a', '  A2'));
    expect(r.line).toBe(1); // no previous sibling: the parent
  });

  it('keeps the tag values the children showed, and their own colours', () => {
    const text = lines(
      'mindmap R',
      '',
      'tag Priority as p',
      '  Low gray',
      '  High red',
      '',
      '  A p: High',
      '    A1 blue',
      '    A2 p: Low'
    );
    const r = ok(deleteMindmapNodeKeepChildren(text, 7));
    const kids = parseMindmap(r.text).roots[0]!.children;
    expect(kids.map((k) => k.label)).toEqual(['A1', 'A2']);
    expect(kids.map((k) => k.metadata['priority'])).toEqual(['High', 'Low']);
    expect(kids[0]!.metadata['color']).toBe('blue');
  });

  it('gives lifted branches of the root the removed branch’s side', () => {
    const text = lines(
      'mindmap R',
      '  A side: left',
      '    A1',
      '    A2',
      '  B'
    );
    const r = ok(deleteMindmapNodeKeepChildren(text, 2));
    expect(r.text).toBe(
      lines('mindmap R', '  A1 side: left', '  A2 side: left', '  B')
    );
  });

  it('on a root of a mindmap with no title makes its children roots', () => {
    const text = lines('mindmap', 'One', '  One a', '  One b', 'Two');
    const r = ok(deleteMindmapNodeKeepChildren(text, 2));
    expect(r.text).toBe(lines('mindmap', 'One a', 'One b', 'Two'));
    expect(r.line).toBe(2);
  });

  it('on a leaf is a plain delete; refuses the title root', () => {
    expect(ok(deleteMindmapNodeKeepChildren(BASE, 4)).text).toBe(
      ok(deleteMindmapNode(BASE, 4)).text
    );
    expect(deleteMindmapNodeKeepChildren(BASE, 1).ok).toBe(false);
  });
});

describe('renameMindmapNode', () => {
  it('keeps colour, tag and collapse on the line', () => {
    const text = lines(
      'mindmap R',
      '',
      'tag Priority as p',
      '  High red',
      '',
      '  Product blue p: High, collapsed: true',
      '    Child'
    );
    const r = ok(renameMindmapNode(text, 6, 'Platform'));
    expect(r.text.split('\n')[5]).toBe(
      '  Platform blue p: High, collapsed: true'
    );
  });

  it('keeps a bare trailing collapsed flag', () => {
    const text = lines('mindmap R', '  Product collapsed', '    Child');
    const r = ok(renameMindmapNode(text, 2, 'Platform'));
    expect(r.text.split('\n')[1]).toBe('  Platform collapsed');
    expect(parseMindmap(r.text).roots[0]!.children[0]!.collapsed).toBe(true);
  });

  it('rewrites the title on the title root', () => {
    expect(
      ok(renameMindmapNode(BASE, 1, 'Spring launch')).text.split('\n')[0]
    ).toBe('mindmap Spring launch');
  });

  it('refuses a label ending in a lowercase colour word', () => {
    expect(renameMindmapNode(BASE, 5, 'Product red').ok).toBe(false);
    expect(ok(renameMindmapNode(BASE, 5, 'Product Red')).line).toBe(5);
  });
});

describe('moveMindmapNode', () => {
  it('re-parents a leaf under another branch and re-indents it', () => {
    const r = ok(moveMindmapNode(BASE, 9, { parentLine: 5, index: 2 }));
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Marketing: ['Blog post', 'Newsletter'] },
          { Product: ['Beta invites', 'Pricing page', 'FAQ'] },
          'Support',
        ],
      },
    ]);
    expect(r.text.split('\n')[r.line! - 1]).toBe('    FAQ');
  });

  it('carries a whole subtree, every line re-indented by the same step', () => {
    const r = ok(moveMindmapNode(BASE, 5, { parentLine: 2, index: 0 }));
    expect(r.text).toBe(
      lines(
        'mindmap Launch plan',
        '  Marketing',
        '    Product',
        '      Beta invites',
        '      Pricing page',
        '    Blog post',
        '    Newsletter',
        '  Support',
        '    FAQ'
      )
    );
    expect(r.line).toBe(3);
  });

  it('reorders among siblings', () => {
    const r = ok(moveMindmapNode(BASE, 7, { parentLine: 5, index: 0 }));
    expect(r.text.split('\n').slice(4, 7)).toEqual([
      '  Product',
      '    Pricing page',
      '    Beta invites',
    ]);
  });

  it('lifts a node to its grandparent', () => {
    const r = ok(moveMindmapNode(BASE, 6, { parentLine: 1, index: 2 }));
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Marketing: ['Blog post', 'Newsletter'] },
          { Product: ['Pricing page'] },
          'Beta invites',
          { Support: ['FAQ'] },
        ],
      },
    ]);
  });

  it('moves to a later parent whose line shifts when the block leaves', () => {
    const r = ok(moveMindmapNode(BASE, 2, { parentLine: 8, index: 1 }));
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Product: ['Beta invites', 'Pricing page'] },
          { Support: ['FAQ', { Marketing: ['Blog post', 'Newsletter'] }] },
        ],
      },
    ]);
  });

  it('refuses a move into its own subtree, and moving the title', () => {
    expect(moveMindmapNode(BASE, 5, { parentLine: 6, index: 0 }).ok).toBe(
      false
    );
    expect(moveMindmapNode(BASE, 1, { parentLine: 5, index: 0 }).ok).toBe(
      false
    );
  });

  it('refuses a move that would nest past MAX_MINDMAP_DEPTH', () => {
    const deep = ['mindmap Root'];
    for (let d = 1; d < MAX_MINDMAP_DEPTH; d++)
      deep.push(`${'  '.repeat(d)}L${d}`);
    deep.push('  Side', '    Side child');
    const text = deep.join('\n');
    const sideLine = deep.indexOf('  Side') + 1;
    expect(
      moveMindmapNode(text, sideLine, { parentLine: deep.length - 2, index: 0 })
        .ok
    ).toBe(false);
  });

  it('makes a root of a title-less mindmap', () => {
    const text = lines('mindmap', 'One', '  Sub', 'Two');
    const r = ok(moveMindmapNode(text, 3, { parentLine: null, index: 2 }));
    expect(r.text).toBe(lines('mindmap', 'One', 'Two', 'Sub'));
  });
});

describe('moveMindmapNodes (#2635)', () => {
  it('moves several nodes from different parents, kept in source order', () => {
    const r = moveMindmapNodes(BASE, [9, 3], { parentLine: 5, index: 1 });
    if (!r.ok) throw new Error(r.reason);
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Marketing: ['Newsletter'] },
          {
            Product: ['Beta invites', 'Blog post', 'FAQ', 'Pricing page'],
          },
          'Support',
        ],
      },
    ]);
    const out = r.text.split('\n');
    expect(r.lines.map((l) => out[l - 1])).toEqual([
      '    Blog post',
      '    FAQ',
    ]);
    expect(r.line).toBe(r.lines[0]);
  });

  it('carries subtrees and re-indents each by its own step', () => {
    const r = moveMindmapNodes(BASE, [5, 9], { parentLine: 2, index: 0 });
    if (!r.ok) throw new Error(r.reason);
    expect(r.text).toBe(
      lines(
        'mindmap Launch plan',
        '  Marketing',
        '    Product',
        '      Beta invites',
        '      Pricing page',
        '    FAQ',
        '    Blog post',
        '    Newsletter',
        '  Support'
      )
    );
    expect(r.lines).toEqual([3, 6]);
  });

  it('acts on the ancestor when a node and its descendant are both given', () => {
    expect(mindmapGroupTops(BASE, [6, 5, 3])).toEqual([3, 5]);
    const r = moveMindmapNodes(BASE, [6, 5], { parentLine: 8, index: 1 });
    if (!r.ok) throw new Error(r.reason);
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Marketing: ['Blog post', 'Newsletter'] },
          { Support: ['FAQ', { Product: ['Beta invites', 'Pricing page'] }] },
        ],
      },
    ]);
  });

  it('counts the target index without the moved nodes', () => {
    // Marketing (2) and Product (5) after Support, the one branch left.
    const r = moveMindmapNodes(BASE, [2, 5], { parentLine: 1, index: 1 });
    if (!r.ok) throw new Error(r.reason);
    expect(
      (shape(r.text) as [Record<string, { [k: string]: unknown }[]>])[0]![
        'Launch plan'
      ]!.map((b) => Object.keys(b)[0])
    ).toEqual(['Support', 'Marketing', 'Product']);
  });

  it('gives one node the same text as moveMindmapNode', () => {
    const one = moveMindmapNodes(BASE, [9], { parentLine: 5, index: 2 });
    const single = ok(moveMindmapNode(BASE, 9, { parentLine: 5, index: 2 }));
    if (!one.ok) throw new Error(one.reason);
    expect(one.text).toBe(single.text);
    expect(one.line).toBe(single.line);
  });

  it('refuses a move into a moved subtree, the title, or a missing line', () => {
    expect(moveMindmapNodes(BASE, [2, 5], { parentLine: 3, index: 0 }).ok).toBe(
      false
    );
    expect(moveMindmapNodes(BASE, [1, 5], { parentLine: 8, index: 0 }).ok).toBe(
      false
    );
    expect(
      moveMindmapNodes(BASE, [5, 99], { parentLine: 8, index: 0 }).ok
    ).toBe(false);
    expect(moveMindmapNodes(BASE, [], { parentLine: 8, index: 0 }).ok).toBe(
      false
    );
  });

  it('refuses a move that would nest past the depth limit', () => {
    const deep = [
      'mindmap Deep',
      ...Array.from(
        { length: MAX_MINDMAP_DEPTH - 1 },
        (_, i) => '  '.repeat(i + 1) + `L${i + 1}`
      ),
      '  Other',
      '    Child',
    ].join('\n');
    const otherLine = MAX_MINDMAP_DEPTH + 1;
    const r = moveMindmapNodes(deep, [otherLine], {
      parentLine: MAX_MINDMAP_DEPTH,
      index: 0,
    });
    expect(r.ok).toBe(false);
  });
});

describe('setMindmapNodeColor', () => {
  it('adds, replaces and removes the trailing colour word', () => {
    const added = ok(setMindmapNodeColor(BASE, 5, 'purple'));
    expect(added.text.split('\n')[4]).toBe('  Product purple');
    const swapped = ok(setMindmapNodeColor(added.text, 5, 'green'));
    expect(swapped.text.split('\n')[4]).toBe('  Product green');
    expect(ok(setMindmapNodeColor(swapped.text, 5, null)).text).toBe(BASE);
  });

  it('puts the colour before metadata', () => {
    const text = lines('mindmap R', '  A collapsed: true', '    B');
    expect(ok(setMindmapNodeColor(text, 2, 'red')).text.split('\n')[1]).toBe(
      '  A red collapsed: true'
    );
  });

  it('refuses a name outside the eleven', () => {
    expect(setMindmapNodeColor(BASE, 5, 'crimson').ok).toBe(false);
  });
});

describe('setMindmapNodeTag', () => {
  const TAGGED = lines(
    'mindmap R',
    '',
    'tag Priority as p',
    '  Normal gray',
    '  Very High red',
    '',
    '  Product',
    '    Child',
    '  Other collapsed',
    '    Hidden'
  );

  it('writes the alias and a value that may hold spaces', () => {
    const r = ok(setMindmapNodeTag(TAGGED, 7, 'Priority', 'very high'));
    expect(r.text.split('\n')[6]).toBe('  Product p: Very High');
    const child = parseMindmap(r.text).roots[0]!.children[0]!.children[0]!;
    expect(child.metadata['priority']).toBe('Very High'); // the cascade
  });

  it('replaces an existing value and removes it', () => {
    const tagged = ok(setMindmapNodeTag(TAGGED, 7, 'p', 'Very High')).text;
    const swapped = ok(setMindmapNodeTag(tagged, 7, 'p', 'Normal')).text;
    expect(swapped.split('\n')[6]).toBe('  Product p: Normal');
    expect(ok(setMindmapNodeTag(swapped, 7, 'p', null)).text).toBe(TAGGED);
  });

  it('writes before a bare collapsed flag so the flag still folds', () => {
    const r = ok(setMindmapNodeTag(TAGGED, 9, 'p', 'Normal'));
    expect(r.text.split('\n')[8]).toBe('  Other p: Normal, collapsed');
    expect(parseMindmap(r.text).roots[0]!.children[1]!.collapsed).toBe(true);
  });

  it('refuses an unknown group or value', () => {
    expect(setMindmapNodeTag(TAGGED, 7, 'Owner', 'Me').ok).toBe(false);
    expect(setMindmapNodeTag(TAGGED, 7, 'p', 'Urgent').ok).toBe(false);
  });
});

describe('setMindmapNodeDescription (#2639)', () => {
  const desc = (
    text: string,
    path: number[]
  ): readonly string[] | undefined => {
    let n = parseMindmap(text).roots[path[0]!]!;
    for (const i of path.slice(1)) n = n.children[i]!;
    return n.description;
  };

  it('adds a description under a leaf', () => {
    const r = ok(setMindmapNodeDescription(BASE, 3, 'First draft'));
    expect(r.line).toBe(3);
    expect(r.text.split('\n').slice(2, 5)).toEqual([
      '    Blog post',
      '      description: First draft',
      '    Newsletter',
    ]);
    expect(desc(r.text, [0, 0, 0])).toEqual(['First draft']);
  });

  it('adds before the children of a branch', () => {
    const r = ok(setMindmapNodeDescription(BASE, 2, 'Outbound'));
    expect(r.text.split('\n').slice(1, 4)).toEqual([
      '  Marketing',
      '    description: Outbound',
      '    Blog post',
    ]);
    expect(parseMindmap(r.text).diagnostics).toEqual([]);
    expect(shape(r.text)).toEqual(shape(BASE));
  });

  it('changes and removes one, giving back the text it started from', () => {
    const added = ok(setMindmapNodeDescription(BASE, 2, 'Outbound')).text;
    const changed = ok(setMindmapNodeDescription(added, 2, 'Inbound')).text;
    expect(changed.split('\n')[2]).toBe('    description: Inbound');
    expect(changed.split('\n').length).toBe(added.split('\n').length);
    expect(ok(setMindmapNodeDescription(changed, 2, null)).text).toBe(BASE);
    expect(ok(setMindmapNodeDescription(changed, 2, '  ')).text).toBe(BASE);
  });

  it('keeps a comma and a quote whole', () => {
    const r = ok(
      setMindmapNodeDescription(BASE, 3, 'SEO, social, and "email"')
    );
    expect(desc(r.text, [0, 0, 0])).toEqual(['SEO, social, and "email"']);
  });

  it('writes several lines, from an array or from line breaks', () => {
    const a = ok(setMindmapNodeDescription(BASE, 5, ['One', 'Two, three']));
    expect(desc(a.text, [0, 1])).toEqual(['One', 'Two, three']);
    const b = ok(setMindmapNodeDescription(BASE, 5, 'One\n\nTwo, three\n'));
    expect(b.text).toBe(a.text);
    const fewer = ok(setMindmapNodeDescription(a.text, 5, 'Only'));
    expect(desc(fewer.text, [0, 1])).toEqual(['Only']);
    expect(shape(fewer.text)).toEqual(shape(BASE));
  });

  it('folds a same-line description into the lines, keeping the rest', () => {
    const TAGGED = lines(
      'mindmap R',
      '',
      'tag Priority as p',
      '  Normal gray',
      '  High red',
      '',
      '  Product blue description: "Old, quoted", p: High, side: left collapsed',
      '    Child'
    );
    const r = ok(setMindmapNodeDescription(TAGGED, 7, 'New, text'));
    expect(r.text.split('\n').slice(6)).toEqual([
      '  Product blue p: High, side: left, collapsed',
      '    description: New, text',
      '    Child',
    ]);
    const n = parseMindmap(r.text).roots[0]!.children[0]!;
    expect(n.description).toEqual(['New, text']);
    expect(n.metadata['priority']).toBe('High');
    expect(n.metadata['color']).toBe('blue');
    expect(n.side).toBe('left');
    expect(n.collapsed).toBe(true);
    const gone = ok(setMindmapNodeDescription(TAGGED, 7, null));
    expect(gone.text.split('\n')[6]).toBe(
      '  Product blue p: High, side: left, collapsed'
    );
    expect(parseMindmap(gone.text).roots[0]!.children[0]!.description).toBe(
      undefined
    );
  });

  it('replaces both forms at once, where the old lines were', () => {
    const BOTH = lines(
      'mindmap R',
      '  A description: inline, side: left',
      '  // a note',
      '      description: first',
      '      description: second',
      '    Kid'
    );
    const r = ok(setMindmapNodeDescription(BOTH, 2, 'only'));
    expect(r.text).toBe(
      lines(
        'mindmap R',
        '  A side: left',
        '  // a note',
        '      description: only',
        '    Kid'
      )
    );
  });

  it('leaves a description written after a child to its warning', () => {
    const LATE = lines('mindmap R', '  A', '    Kid', '    description: late');
    const r = ok(setMindmapNodeDescription(LATE, 2, 'early'));
    expect(r.text).toBe(
      lines(
        'mindmap R',
        '  A',
        '    description: early',
        '    Kid',
        '    description: late'
      )
    );
  });

  it('follows a file indented with tabs', () => {
    const TABS = 'mindmap R\n\tA\n\t\tKid\n\tB';
    const a = ok(setMindmapNodeDescription(TABS, 2, 'x'));
    expect(a.text).toBe('mindmap R\n\tA\n\t\tdescription: x\n\t\tKid\n\tB');
    const b = ok(setMindmapNodeDescription(TABS, 4, 'y'));
    expect(b.text).toBe('mindmap R\n\tA\n\t\tKid\n\tB\n\t\tdescription: y');
  });

  it('describes the title root, before its first branch', () => {
    const OPTS = lines(
      'mindmap Launch plan',
      'radial',
      '',
      'tag Priority as p',
      '  High red',
      '',
      '  Marketing'
    );
    const r = ok(setMindmapNodeDescription(OPTS, 1, 'Q3'));
    expect(r.text.split('\n').slice(5)).toEqual([
      '',
      '  description: Q3',
      '  Marketing',
    ]);
    const p = parseMindmap(r.text);
    expect(p.roots[0]!.description).toEqual(['Q3']);
    expect(p.options).toEqual(parseMindmap(OPTS).options);
    expect(ok(setMindmapNodeDescription(r.text, 1, null)).text).toBe(OPTS);
  });

  it('describes a root of a title-less map', () => {
    const MULTI = lines('mindmap', '', 'Q1', '  Ship', 'Q2');
    const r = ok(setMindmapNodeDescription(MULTI, 5, 'Later'));
    expect(r.text).toBe(
      lines('mindmap', '', 'Q1', '  Ship', 'Q2', '  description: Later')
    );
    expect(parseMindmap(r.text).roots[1]!.description).toEqual(['Later']);
  });

  it('refuses a line with no node', () => {
    expect(setMindmapNodeDescription(BASE, 99, 'x').ok).toBe(false);
  });
});

describe('renameMindmapTagValue', () => {
  const TAGGED = lines(
    'mindmap R',
    '',
    'tag Priority as p',
    '  Normal gray',
    '  High red',
    '',
    '  Product p: High',
    '  Other priority: High, collapsed: true',
    '    Kid',
    '  Highway'
  );

  it('renames the entry, keeps its colour, and rewrites every node using it', () => {
    const r = ok(renameMindmapTagValue(TAGGED, 'Priority', 'High', 'Urgent'));
    expect(r.text).toBe(
      lines(
        'mindmap R',
        '',
        'tag Priority as p',
        '  Normal gray',
        '  Urgent red',
        '',
        '  Product p: Urgent',
        '  Other priority: Urgent, collapsed: true',
        '    Kid',
        '  Highway'
      )
    );
  });

  it('refuses a name another value already has', () => {
    expect(renameMindmapTagValue(TAGGED, 'p', 'High', 'normal').ok).toBe(false);
  });
});

describe('copy and paste (#2634)', () => {
  const PIRATE = lines(
    "mindmap A Pirate's Preferred Booty", // 1
    '', //                                   2
    'tag Worth as w', //                     3
    '  Priceless red', //                    4
    '  Prized orange', //                    5
    '', //                                   6
    'Treasure w: Priceless, collapsed: true', // 7
    '  Gold yellow', //                      8
    '  Gems', //                             9
    'Spirits w: Prized, side: right', //     10
    '  Rum w: Prized, collapsed', //         11
    '    description: Dark, aged', //        12
    '    Spiced', //                         13
    '  // the rest', //                      14
    '  Whiskey', //                          15
    'Dry Goods side: left', //               16
    '  Silk' //                              17
  );
  const copied = (text: string, line: number): string[] =>
    copyMindmapSubtree(text, line)!.split('\n');
  const node = (text: string, line: number): MindmapNode => {
    const find = (ns: readonly MindmapNode[]): MindmapNode | undefined =>
      ns
        .flatMap((n) => [n, find(n.children)])
        .find((n) => n?.lineNumber === line);
    return find(parseMindmap(text).roots)!;
  };
  /** A subtree without what depends on where it sits. */
  const bare = (n: MindmapNode): unknown => ({
    label: n.label,
    description: n.description,
    collapsed: n.collapsed,
    metadata: n.metadata,
    children: n.children.map(bare),
  });

  it('copies a subtree at column 0, with everything on its lines', () => {
    expect(copied(PIRATE, 11)).toEqual([
      'Rum w: Prized, collapsed',
      '  description: Dark, aged',
      '  Spiced',
    ]);
    expect(copied(PIRATE, 10)).toHaveLength(6);
    expect(copyMindmapSubtree(PIRATE, 3)).toBeNull();
  });

  it('copies the title root as a node, its name escaped', () => {
    const text = lines(
      'mindmap Deep blue',
      '',
      'A',
      '  A1',
      'source here',
      'B'
    );
    expect(copied(text, 1)).toEqual(['Deep Blue', '  A', '    A1', '  B']);
  });

  it('round-trips tags, colours, collapsed and descriptions', () => {
    for (const from of [7, 10, 11]) {
      const r = ok(insertMindmapSubtree(PIRATE, 16, 1, copied(PIRATE, from)));
      expect(bare(node(r.text, r.line!))).toEqual(bare(node(PIRATE, from)));
      expect(node(r.text, r.line!).side).toBeUndefined();
      // Taking the paste away again gives the file back.
      expect(ok(deleteMindmapNode(r.text, r.line!)).text).toBe(PIRATE);
    }
  });

  it('keeps side on a branch of the root, and drops it anywhere else', () => {
    const cut = ok(deleteMindmapNode(PIRATE, 10)).text;
    const back = ok(insertMindmapSubtree(cut, 1, 1, copied(PIRATE, 10)));
    expect(back.text).toBe(PIRATE);
    const deep = ok(insertMindmapSubtree(PIRATE, 7, 2, copied(PIRATE, 16)));
    expect(deep.text.split('\n')[9]).toBe('  Dry Goods');
    const whole = ok(insertMindmapSubtree(PIRATE, 1, 3, copied(PIRATE, 1)));
    expect(whole.text.match(/side:/g)).toHaveLength(2);
    const multi = lines('mindmap', '', 'One', '  A', 'Two');
    const root = ok(
      insertMindmapSubtree(multi, null, 1, ['B side: left', '  B1'])
    );
    expect(root.text).toBe(
      lines('mindmap', '', 'One', '  A', 'B', '  B1', 'Two')
    );
    expect(root.line).toBe(5);
  });

  it('pastes into a multi-root map, as a child and as a root', () => {
    const multi = lines('mindmap', '', 'One', '    A', 'Two', '');
    const child = ok(insertMindmapSubtree(multi, 3, 1, ['X', '  Y']));
    expect(child.text).toBe(
      lines('mindmap', '', 'One', '    A', '    X', '        Y', 'Two', '')
    );
    const last = ok(insertMindmapSubtree(multi, null, 2, copied(multi, 3)));
    expect(last.text).toBe(
      lines('mindmap', '', 'One', '    A', 'Two', 'One', '    A', '')
    );
    expect(insertMindmapSubtree(PIRATE, null, 1, ['X']).ok).toBe(false);
  });

  it('takes the level of the sibling before it, whatever its step', () => {
    const text = lines('mindmap R', '    A', '  B', '    B1');
    const r = ok(insertMindmapSubtree(text, 1, 2, ['C', '\tC1']));
    expect(shape(r.text)).toEqual([{ R: ['A', { B: ['B1'] }, { C: ['C1'] }] }]);
    const first = ok(insertMindmapSubtree(text, 1, 0, ['C', '\tC1']));
    expect(shape(first.text)).toEqual([
      { R: [{ C: ['C1'] }, 'A', { B: ['B1'] }] },
    ]);
    const tabs = ok(insertMindmapSubtree('mindmap R\n\tA', 2, 0, ['B', '  C']));
    expect(tabs.text).toBe('mindmap R\n\tA\n\t\tB\n\t\t\tC');
  });

  it('pastes several tops, selecting the first', () => {
    const r = ok(insertMindmapSubtree(BASE, 8, 0, ['One', '  Two', 'Three']));
    expect(r.line).toBe(9);
    expect(shape(r.text)).toEqual([
      {
        'Launch plan': [
          { Marketing: ['Blog post', 'Newsletter'] },
          { Product: ['Beta invites', 'Pricing page'] },
          { Support: [{ One: ['Two'] }, 'Three', 'FAQ'] },
        ],
      },
    ]);
  });

  it('refuses past the limits, and what would not read back', () => {
    const many = Array.from(
      { length: MAX_MINDMAP_NODES + 50 },
      (_, i) => `n${i}`
    );
    expect(insertMindmapSubtree('mindmap R', 1, 0, many)).toMatchObject({
      ok: false,
      reason: expect.stringContaining(String(MAX_MINDMAP_NODES)),
    });
    expect(readMindmapOutline('mindmap R', many.join('\n')).ok).toBe(false);
    const deep = Array.from({ length: MAX_MINDMAP_DEPTH }, (_, i) =>
      '  '.repeat(i).concat(`d${i}`)
    );
    expect(insertMindmapSubtree('mindmap R', 1, 0, deep).ok).toBe(false);
    expect(ok(insertMindmapSubtree('mindmap\n\nR', null, 1, deep)).line).toBe(
      4
    );
    expect(insertMindmapSubtree(BASE, 1, 0, []).ok).toBe(false);
    expect(insertMindmapSubtree(BASE, 99, 0, ['X']).ok).toBe(false);
    // At column 0 this line is the map's source, not a node.
    const flat = lines('mindmap R', '', 'A');
    expect(insertMindmapSubtree(flat, 1, 1, ['source the log']).ok).toBe(false);
  });

  const read = (text: string, clip: string): readonly string[] => {
    const r = readMindmapOutline(text, clip);
    if (!r.ok) throw new Error(r.reason);
    return r.lines;
  };

  it('reads indents, tabs and bullets as a subtree', () => {
    expect(read(BASE, 'One line\n')).toEqual(['One line']);
    expect(read(BASE, 'A\r\n\tB\r\n\t\tC\r\n\tD\r\n\r\nE')).toEqual([
      'A',
      '  B',
      '    C',
      '  D',
      'E',
    ]);
    expect(
      read(BASE, '- A\n  * B\n  * C\n    1. D\n    2) E\n- [ ] F\n- [x] G')
    ).toEqual(['A', '  B', '  C', '    D', '    E', 'F', 'G']);
    expect(read(BASE, 'Shopping\n- milk\n- eggs\nCall Ned')).toEqual([
      'Shopping',
      '  milk',
      '  eggs',
      'Call Ned',
    ]);
    expect(read(BASE, '• Word\n\t◦ Nested')).toEqual(['Word', '  Nested']);
  });

  it('makes every line a name', () => {
    expect(
      read(BASE, '- Sky blue\n- The bridge collapsed\n- Known as Ned\n- red')
    ).toEqual(['Sky Blue', 'The bridge Collapsed', 'Known As Ned', 'red']);
    const bad = readMindmapOutline(PIRATE, '- ok\n- description: x');
    expect(bad).toMatchObject({
      ok: false,
      reason: expect.stringContaining('"description: x"'),
    });
    expect(readMindmapOutline(BASE, ' \n').ok).toBe(false);
  });

  it('takes mindmap lines as they are when they say so', () => {
    const src = 'Rum w: Prized\n  Spiced blue';
    expect(read(PIRATE, src)).toEqual(src.split('\n'));
    expect(read(BASE, 'The bridge collapsed')).toEqual([
      'The bridge Collapsed',
    ]);
  });
});
