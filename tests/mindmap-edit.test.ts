import { describe, it, expect } from 'vitest';
import {
  deleteMindmapNode,
  insertMindmapChild,
  insertMindmapSibling,
  moveMindmapNode,
  renameMindmapNode,
  renameMindmapTagValue,
  setMindmapNodeColor,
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
