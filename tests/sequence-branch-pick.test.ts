// Picking one branch of an `if` (#2961): the pick folds every other branch to
// a faded strip, neighbours merged; the picked label keeps a filled target;
// state lives in `pb` / `po`, which no source line spells.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import {
  foldsWithPicks,
  pickBranch,
  pruneBranchPicks,
  setPickedBlockBranchOpen,
  unpickBranch,
} from '../src/sequence/collapse';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { collectSequenceSteps } from '../src/sequence/steps';
import { getPalette } from '../src/palettes';
import { renderForExport } from '../src/d3';
import { encodeDiagramUrl, decodeDiagramUrl } from '../src/sharing';
import { stripFoldAffordance, toggleCueCss } from '../src/utils/card';

let win: JSDOM['window'];
let doc: Document;
beforeAll(() => {
  win = new JSDOM('<!DOCTYPE html><html><body></body></html>').window;
  doc = win.document;
  for (const key of [
    'document',
    'window',
    'navigator',
    'HTMLElement',
    'SVGElement',
  ] as const) {
    Object.defineProperty(globalThis, key, {
      value: key === 'window' ? win : win[key],
      configurable: true,
    });
  }
});

const palette = getPalette('nord').light;

function renderToSvg(
  input: string,
  options?: SequenceRenderOptions
): SVGSVGElement {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  doc.body.appendChild(container);
  renderSequenceDiagram(container, parsed, palette, false, undefined, {
    exportWidth: 800,
    ...options,
  });
  const svg = container.querySelector('svg')!;
  doc.body.removeChild(container);
  return svg;
}

// Line 3 is the `if` (key -3), 7 and 10 are `else if`s, 13 the `else`.
const CHAIN = [
  'sequence Checkout',
  'Orders -start-> Payments',
  'if score below 0.8',
  '  Payments -create intent-> Stripe',
  '  Stripe -succeeded-> Payments',
  '  Payments -paid-> Orders',
  'else if rate_limited',
  '  Payments -hold-> Inventory',
  '  Inventory -reserved-> Payments',
  'else if timeout',
  '  Payments -retry-> Stripe',
  '  Stripe -late-> Payments',
  'else',
  '  Payments -declined-> Orders',
  '  Orders -retry-> Inventory',
  'Orders -done-> Payments',
].join('\n');

const strips = (svg: Element): Element[] => [
  ...svg.querySelectorAll('.block-fold'),
];
const stripLabels = (svg: Element): string[] =>
  [...svg.querySelectorAll('text.block-fold-label')].map(
    (t) => t.textContent ?? ''
  );
const picks = (svg: Element): Element[] => [
  ...svg.querySelectorAll('[data-pick-toggle]'),
];
const marks = (svg: Element): Element[] => [
  ...svg.querySelectorAll('.dgmo-pick-mark'),
];
const keysOf = (...k: number[]): Set<number> => new Set(k);

describe('#2961 the pick control', () => {
  it('draws a hover target after every branch label of a multi-branch if, none picked at rest', () => {
    const svg = renderToSvg(CHAIN);
    // if arm (on the block's label) + two else-ifs + else.
    expect(picks(svg).map((p) => p.getAttribute('data-pick-key'))).toEqual([
      '-3',
      '7',
      '10',
      '13',
    ]);
    expect(marks(svg)).toHaveLength(0);
    for (const p of picks(svg)) {
      expect(p.getAttribute('aria-pressed')).toBe('false');
      expect(p.getAttribute('data-hover-item')).toBe(
        'Show only this branch\nThe other branches are folded and faded'
      );
      // The 22-unit click target, inert until the label is on.
      const hit = p.querySelector('.dgmo-pick-hit')!;
      expect(hit.getAttribute('width')).toBe('22');
      expect(hit.getAttribute('height')).toBe('22');
      expect(hit.getAttribute('pointer-events')).toBe('none');
      // Hidden at rest: every glyph part is opacity 0.
      for (const part of p.querySelectorAll('path')) {
        expect(part.getAttribute('opacity')).toBe('0');
      }
    }
  });

  it('says "other branch" when there is one', () => {
    const svg = renderToSvg('sequence X\nif a\n  A -x-> B\nelse\n  B -y-> A');
    expect(picks(svg)[0]!.getAttribute('data-hover-item')).toBe(
      'Show only this branch\nThe other branch is folded and faded'
    );
  });

  it('has none on a loop, a parallel, or an if with no else', () => {
    const svg = renderToSvg(
      [
        'sequence X',
        'loop retry',
        '  A -x-> B',
        'parallel',
        '  A -y-> B',
        'if only',
        '  A -w-> B',
      ].join('\n')
    );
    expect(picks(svg)).toHaveLength(0);
  });

  it('puts the target in the label toggle, so the label shows it', () => {
    const svg = renderToSvg(CHAIN);
    for (const p of picks(svg)) {
      // The control follows its label's toggle as a sibling: a button may
      // not hold a tab stop (axe nested-interactive).
      expect(p.closest('[data-block-toggle]')).toBeNull();
      expect(p.previousElementSibling?.matches('[data-block-toggle]')).toBe(
        true
      );
    }
  });
});

describe('#2961 a pick', () => {
  it('folds every other branch to one merged strip; the picked label keeps a filled mark', () => {
    const svg = renderToSvg(CHAIN, { pickedBranches: keysOf(7) });
    // The if arm above, the else-if timeout and the else below.
    expect(stripLabels(svg)).toEqual([
      'if (3 messages)',
      'timeout, else (4 messages)',
    ]);
    expect(svg.textContent).toContain('hold');
    expect(svg.textContent).not.toContain('create intent');
    expect(svg.textContent).not.toContain('declined');
    expect(marks(svg)).toHaveLength(1);
    const picked = picks(svg).find(
      (p) => p.getAttribute('data-pick-key') === '7'
    )!;
    expect(picked.getAttribute('aria-pressed')).toBe('true');
    expect(
      picked.querySelector('.dgmo-pick-hit')!.getAttribute('pointer-events')
    ).toBe('all');
    // The mark sits in the label toggle the control follows, and an unpicked
    // branch has none.
    expect(marks(svg)[0]!.closest('[data-block-toggle]')).toBe(
      picked.previousElementSibling
    );
    expect(picks(svg)).toHaveLength(1);
  });

  it('a 15-branch chain shows at most three rows: strip, picked branch, strip', () => {
    const lines = ['sequence Big', 'if c0', '  A -m0-> B'];
    for (let i = 1; i < 14; i++) lines.push(`else if c${i}`, `  A -m${i}-> B`);
    lines.push('else', '  A -m14-> B');
    const src = lines.join('\n');
    const parsed = parseSequenceDgmo(src);
    const elseIfLines = parsed.elements.flatMap((e) =>
      e.kind === 'block'
        ? (e.elseIfBranches ?? []).map((b) => b.lineNumber)
        : []
    );
    const svg = renderToSvg(src, { pickedBranches: keysOf(elseIfLines[6]!) });
    expect(strips(svg)).toHaveLength(2);
    const [above, below] = stripLabels(svg);
    expect(above).toBe('c0, c1, c2, c3, c4, c5, c6 (7 messages)');
    expect(below).toBe('c8, c9, c10, c11, c12, c13, else (7 messages)');
    // The frame's label and the picked branch's own: nothing else but strips.
    expect(
      svg.querySelectorAll('text.block-label:not(.block-fold-label)')
    ).toHaveLength(2);
    // One picked branch with its own label, between the two strips.
    expect(svg.textContent).toContain('m7');
  });

  it('the picked branch is the if arm: strips below, merged', () => {
    const svg = renderToSvg(CHAIN, { pickedBranches: keysOf(-3) });
    expect(stripLabels(svg)).toEqual([
      'rate_limited, timeout, else (6 messages)',
    ]);
    // The mark is on the block's own label.
    expect(marks(svg)).toHaveLength(1);
    expect(
      picks(svg)[0]!.previousElementSibling!.getAttribute('data-line-number')
    ).toBe('3');
  });

  it('a click on a merged strip opens the branches in it', () => {
    const svg = renderToSvg(CHAIN, { pickedBranches: keysOf(-3) });
    const t = svg.querySelector('[data-block-toggle][aria-expanded="false"]')!;
    expect(t.getAttribute('data-fold-key')).toBe('7');
    expect(t.getAttribute('data-fold-arm-keys')).toBe('7,10,13');
    expect(t.getAttribute('data-hover-item')).toMatch(/^Unfold these branches/);
  });

  it('opening one strip keeps the pick on the others, and splits a merged run', () => {
    const svg = renderToSvg(CHAIN, {
      pickedBranches: keysOf(-3),
      openedBranches: keysOf(10),
    });
    expect(stripLabels(svg)).toEqual([
      'else if rate_limited (2 messages)',
      'else (2 messages)',
    ]);
    // timeout is open: drawn with its label, and its messages show.
    expect(svg.textContent).toContain('late');
    expect(svg.textContent).not.toContain('declined');
  });

  it('only fades strips of a block with a pick', () => {
    const src = CHAIN.replace('else if timeout', 'else if timeout collapsed');
    const plain = renderToSvg(src);
    expect(
      plain.querySelector('.block-fold')!.getAttribute('opacity')
    ).toBeNull();
    const picked = renderToSvg(src, { pickedBranches: keysOf(7) });
    for (const s of strips(picked)) {
      expect(s.getAttribute('opacity')).toBe('0.45');
    }
  });

  it('keeps no pick on a block with one branch', () => {
    const src = 'sequence X\nif only\n  A -x-> B\nA -y-> B';
    const svg = renderToSvg(src, { pickedBranches: keysOf(-2) });
    expect(strips(svg)).toHaveLength(0);
    expect(marks(svg)).toHaveLength(0);
  });

  it('a block holds one pick: the first in source order wins', () => {
    const svg = renderToSvg(CHAIN, { pickedBranches: keysOf(10, 7) });
    expect(marks(svg)).toHaveLength(1);
    expect(picks(svg)[0]!.getAttribute('data-pick-key')).toBe('7');
  });
});

describe('#2961 edge cases', () => {
  const NESTED = [
    'sequence N',
    'if outer',
    '  A -a1-> B',
    '  if inner',
    '    B -b1-> C',
    '  else',
    '    B -b2-> C',
    'else',
    '  A -a2-> B',
    'A -after-> B',
  ].join('\n');

  it('nested picks: each block keeps its own pick; folding the outer hides both', () => {
    // outer if -2, outer else line 8; inner if -4, inner else line 6.
    const both = renderToSvg(NESTED, { pickedBranches: keysOf(-2, 6) });
    expect(marks(both)).toHaveLength(2);
    expect(stripLabels(both)).toEqual(['if (1 message)', 'else (1 message)']);
    const folded = renderToSvg(NESTED, {
      pickedBranches: keysOf(-2, 6),
      collapsedBlocks: keysOf(2),
    });
    expect(strips(folded)).toHaveLength(1);
    expect(stripLabels(folded)[0]).toMatch(/^if outer/);
    expect(marks(folded)).toHaveLength(0);
    // Opening the outer block shows both picks again.
    const opened = renderToSvg(NESTED, {
      pickedBranches: keysOf(-2, 6),
      collapsedBlocks: keysOf(),
    });
    expect(marks(opened)).toHaveLength(2);
  });

  it('a picked branch inside a loop draws once; the loop label is unchanged', () => {
    const src = [
      'sequence L',
      'loop retry',
      '  if ok',
      '    A -x-> B',
      '  else',
      '    A -y-> B',
    ].join('\n');
    const svg = renderToSvg(src, { pickedBranches: keysOf(5) });
    const labels = [...svg.querySelectorAll('text.block-label')].map(
      (t) => t.textContent
    );
    expect(labels).toContain('loop retry');
    expect(marks(svg)).toHaveLength(1);
    expect(stripLabels(svg)).toEqual(['if (1 message)']);
  });

  it('messages after the block are unchanged', () => {
    const plain = renderToSvg(NESTED);
    const picked = renderToSvg(NESTED, { pickedBranches: keysOf(-2) });
    const after = (svg: Element): string =>
      [...svg.querySelectorAll('text.message-label')]
        .map((t) => t.textContent)
        .filter((t) => t === 'after')
        .join();
    expect(after(picked)).toBe(after(plain));
    expect(after(picked)).toBe('after');
  });

  it('a picked branch emptied by hiding its tag stays picked, as a strip of hidden messages', () => {
    const src = [
      'sequence T',
      'tag Concern',
      '  Public green',
      '  Internal gray',
      'if a',
      '  A -x-> B concern: Public',
      'else',
      '  A -y-> B concern: Internal',
      '  A -z-> B concern: Internal',
    ].join('\n');
    const svg = renderToSvg(src, {
      pickedBranches: keysOf(7),
      hiddenTagValues: new Map([['concern', new Set(['internal'])]]),
    });
    expect(marks(svg)).toHaveLength(1);
    expect(svg.querySelector('.hidden-strip')).not.toBeNull();
    // The if arm is folded to its strip; the picked else is not cancelled.
    expect(stripLabels(svg)).toEqual(['if (1 message)']);
  });

  it('a picked branch with nothing in it keeps its frame; the block is not one band', () => {
    const src = ['sequence E', 'if a', '  A -x-> B', 'else'].join('\n');
    const svg = renderToSvg(src, { pickedBranches: keysOf(4) });
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(1);
  });

  it('folding the picked branch itself reads as the block folded, mark kept on its strip', () => {
    const svg = renderToSvg(CHAIN, {
      pickedBranches: keysOf(7),
      collapsedBlocks: keysOf(7),
    });
    // Every message-holding branch is folded: one band for the block.
    expect(strips(svg)).toHaveLength(1);
    expect(svg.querySelector('.block-frame')).toBeNull();
  });
});

describe('#2961 state functions', () => {
  const parsed = parseSequenceDgmo(CHAIN);
  const empty = { picked: new Set<number>(), opened: new Set<number>() };

  it('foldsWithPicks adds every other branch, less the opened ones', () => {
    expect(
      [...foldsWithPicks(parsed, keysOf(), keysOf(7), keysOf())].sort(
        (a, b) => a - b
      )
    ).toEqual([-3, 10, 13]);
    expect(
      [...foldsWithPicks(parsed, keysOf(), keysOf(7), keysOf(10))].sort(
        (a, b) => a - b
      )
    ).toEqual([-3, 13]);
    expect([...foldsWithPicks(parsed, keysOf(10), keysOf(), keysOf())]).toEqual(
      [10]
    );
  });

  it('pick, move, open a strip, fold it back, unpick', () => {
    const a = pickBranch(parsed, empty, 7);
    expect([...a.picked]).toEqual([7]);
    const b = setPickedBlockBranchOpen(parsed, a, [10], true)!;
    expect([...b.opened]).toEqual([10]);
    const c = setPickedBlockBranchOpen(parsed, b, [10], false)!;
    expect(c.opened.size).toBe(0);
    // The pick moves; opened strips fold again.
    const d = pickBranch(parsed, b, 13);
    expect([...d.picked]).toEqual([13]);
    expect(d.opened.size).toBe(0);
    const e = unpickBranch(parsed, d, 13);
    expect(e.picked.size).toBe(0);
  });

  it("a click on the picked branch, or in a block with no pick, is not the pick's to handle", () => {
    const a = pickBranch(parsed, empty, 7);
    expect(setPickedBlockBranchOpen(parsed, a, [7], false)).toBeNull();
    expect(setPickedBlockBranchOpen(parsed, empty, [10], true)).toBeNull();
  });

  it('a key that is no branch changes nothing, and prune drops it', () => {
    expect(pickBranch(parsed, empty, 99)).toBe(empty);
    const pruned = pruneBranchPicks(parsed, {
      picked: keysOf(7, 99),
      opened: keysOf(10, 98),
    });
    expect([...pruned.picked]).toEqual([7]);
    expect([...pruned.opened]).toEqual([10]);
  });
});

describe('#2961 steps under a pick', () => {
  it('a branch the pick folds is a step of its own, in the fold set the render uses', () => {
    const parsed = parseSequenceDgmo(CHAIN);
    const steps = collectSequenceSteps(parsed, {
      collapsedBlocks: foldsWithPicks(parsed, keysOf(), keysOf(7), keysOf()),
      hiddenLines: new Set(),
    });
    expect(steps.filter((s) => s.kind === 'fold').map((s) => s.key)).toEqual([
      -3, 10, 13,
    ]);
  });
});

describe('#2961 share link and export', () => {
  it('pb and po round-trip through the link', () => {
    const url = encodeDiagramUrl(CHAIN, {
      viewState: { pb: [7], po: [10] },
    });
    expect(url.error).toBeUndefined();
    const decoded = decodeDiagramUrl(url.url!);
    expect(decoded.viewState).toMatchObject({ pb: [7], po: [10] });
  });

  it('an export draws the pick: faded strips and the filled mark, no control', async () => {
    const svg = await renderForExport(CHAIN, 'light', undefined, {
      pb: [7],
    });
    expect(svg).toContain('timeout, else (4 messages)');
    expect(svg).toContain('dgmo-pick-mark');
    expect(svg).not.toContain('data-pick-toggle');
    expect(svg).not.toContain('dgmo-pick-hit');
  });

  it('an export of an unpicked diagram draws no pick part at all', async () => {
    const svg = await renderForExport(CHAIN, 'light');
    expect(svg).not.toContain('dgmo-pick');
    expect(svg).not.toContain('data-pick-toggle');
  });

  it('a static host that cannot click drops the control and keeps the mark', () => {
    const svg = renderToSvg(CHAIN, { pickedBranches: keysOf(7) });
    const out = stripFoldAffordance(svg.outerHTML);
    expect(out).not.toContain('data-pick-toggle');
    expect(out).toContain('dgmo-pick-mark');
  });
});

describe('#2961 the toggle cue', () => {
  it('reveals the hit area only while the label is on, and gives it the hand', () => {
    const css = toggleCueCss('light');
    expect(css).toContain('.dgmo-pick-hit{pointer-events:all}');
    expect(css).toContain('[data-pick-toggle]{cursor:pointer}');
  });
});

describe('#2961 the fixture', () => {
  const src = readFileSync(
    resolve(__dirname, 'fixtures/sequence/branch-pick.dgmo'),
    'utf8'
  );
  const parsed = parseSequenceDgmo(src);

  it('parses', () => {
    expect(parsed.error).toBeNull();
  });

  it('nested picks and a pick inside a loop each keep their own block', () => {
    const lines = src.split('\n');
    const at = (text: string): number =>
      lines.findIndex((l) => l.trimStart() === text) + 1;
    // The outer else-if, the inner else, and the loop's else.
    const picked = keysOf(
      at('else if rate_limited'),
      at('else') /* the inner else comes first */,
      lines.lastIndexOf('  else') + 1
    );
    const svg = renderToSvg(src, { pickedBranches: picked });
    expect(marks(svg)).toHaveLength(2);
    // The outer pick folded the block holding the inner one.
    expect(svg.textContent).toContain('hold');
    expect(svg.textContent).toContain('wait');
    expect(svg.textContent).not.toContain('ask for card');
    expect(
      [...svg.querySelectorAll('text.block-label')].map((t) => t.textContent)
    ).toContain('loop each backorder');
  });
});
