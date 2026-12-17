// Folding one branch of an `if` (#2960): `collapsed` on an `else` / `else if`
// line, the strip drawn inside the frame, the `if` arm folded with its own
// key, every branch folded reading as the whole block, the share link's `cb`
// carrying branches, and step-through opening a folded branch.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import {
  parseSequenceDgmo,
  isSequenceBlock,
  type SequenceBlock,
} from '../src/sequence/parser';
import {
  collapsedSequenceBlockLinesFromSource,
  sequenceBlockArms,
} from '../src/sequence/collapse';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { collectSequenceSteps, foldsAtStep } from '../src/sequence/steps';
import { getPalette } from '../src/palettes';
import { renderForExport } from '../src/d3';
import { encodeDiagramUrl, decodeDiagramUrl } from '../src/sharing';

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

const firstBlock = (src: string): SequenceBlock => {
  const parsed = parseSequenceDgmo(src);
  return parsed.elements.find(isSequenceBlock)!;
};

// Line 3 is the `if`, line 7 an `else if`, line 10 the `else`.
const BRANCHES = [
  'sequence Checkout',
  'Orders -start-> Payments',
  'if score below 0.8',
  '  Payments -create intent-> Stripe',
  '  Stripe -succeeded-> Payments',
  '  Payments -paid-> Orders',
  'else if items out of stock',
  '  Payments -hold-> Inventory',
  '  Inventory -reserved-> Payments',
  'else',
  '  Payments -declined-> Orders',
  '  Orders -retry-> Inventory',
  'Orders -done-> Payments',
].join('\n');
const withLine = (n: number, suffix: string): string =>
  BRANCHES.split('\n')
    .map((l, i) => (i === n - 1 ? `${l} ${suffix}` : l))
    .join('\n');

const toggle = (svg: Element, key: number): Element | null =>
  svg.querySelector(`[data-block-toggle][data-fold-key="${key}"]`);
const strips = (svg: Element): Element[] => [
  ...svg.querySelectorAll('.block-fold'),
];
const labelOf = (el: Element | null): string =>
  el?.querySelector('text.block-fold-label')?.textContent ?? '';

describe('#2960 parser: `collapsed` on an else line', () => {
  it('`else collapsed` folds a bare else and stays a bare else', () => {
    const block = firstBlock(withLine(10, 'collapsed'));
    expect(block.elseCollapsed).toBe(true);
    expect(block.elseLineNumber).toBe(10);
    expect(block.elseIfBranches).toHaveLength(1);
    expect(block.elseIfBranches![0]!.collapsed).toBeUndefined();
  });

  it('`else if x collapsed` folds that branch and peels the flag off its label', () => {
    const block = firstBlock(withLine(7, 'collapsed'));
    const b = block.elseIfBranches![0]!;
    expect(b.collapsed).toBe(true);
    expect(b.label).toBe('items out of stock');
    expect(block.collapsed).toBeUndefined();
  });

  it('`else foo collapsed` is an else-if on foo, folded', () => {
    const src = 'sequence X\nif a\n  A -x-> B\nelse foo collapsed\n  B -y-> A';
    const b = firstBlock(src).elseIfBranches![0]!;
    expect(b.label).toBe('foo');
    expect(b.collapsed).toBe(true);
  });

  it('a label that really ends in the word is quoted; a lone word stays the label', () => {
    const quoted = firstBlock(
      'sequence X\nif a\n  A -x-> B\nelse if "stock collapsed"\n  B -y-> A'
    );
    expect(quoted.elseIfBranches![0]).toMatchObject({
      label: 'stock collapsed',
    });
    expect(quoted.elseIfBranches![0]!.collapsed).toBeUndefined();
    const lone = firstBlock(
      'sequence X\nif a\n  A -x-> B\nelse if collapsed\n  B -y-> A'
    );
    expect(lone.elseIfBranches![0]).toMatchObject({ label: 'collapsed' });
    expect(lone.elseIfBranches![0]!.collapsed).toBeUndefined();
  });

  it('`else foo` outside an if still errors with the block hint', () => {
    const parsed = parseSequenceDgmo(
      'sequence X\nloop retry\n  A -x-> B\nelse foo\n  B -y-> A'
    );
    expect(parsed.error).toMatch(/loop blocks don't support/);
    const bare = parseSequenceDgmo(
      'sequence X\nloop retry\n  A -x-> B\nelse collapsed\n  B -y-> A'
    );
    expect(bare.error).toMatch(/loop blocks don't support/);
  });

  it('lists the branch keys: else-if and else by line, nothing for the if arm', () => {
    const src = withLine(10, 'collapsed').replace(
      'else if items out of stock',
      'else if items out of stock collapsed'
    );
    const parsed = parseSequenceDgmo(src);
    expect(
      [...collapsedSequenceBlockLinesFromSource(parsed)].sort((a, b) => a - b)
    ).toEqual([7, 10]);
    expect(sequenceBlockArms(firstBlock(src)).map((a) => a.key)).toEqual([
      -3, 7, 10,
    ]);
  });
});

describe('#2960 the folded branch strip', () => {
  it('draws a strip inside the frame in place of the else divider; the frame stays', () => {
    const svg = renderToSvg(withLine(10, 'collapsed'));
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(1);
    const [strip, ...rest] = strips(svg);
    expect(rest).toHaveLength(0);
    expect(labelOf(svg)).toBe('else (2 messages)');
    const frame = svg.querySelector('.block-frame')!;
    const band = strip!.querySelector('.block-fold-band')!;
    const fx = Number(frame.getAttribute('x'));
    const fy = Number(frame.getAttribute('y'));
    const fw = Number(frame.getAttribute('width'));
    const fh = Number(frame.getAttribute('height'));
    const bx = Number(band.getAttribute('x'));
    const by = Number(band.getAttribute('y'));
    const bw = Number(band.getAttribute('width'));
    const bh = Number(band.getAttribute('height'));
    expect(bx).toBeGreaterThan(fx);
    expect(bx + bw).toBeLessThan(fx + fw);
    expect(by).toBeGreaterThan(fy);
    expect(by + bh).toBeLessThanOrEqual(fy + fh);
    // Its divider is gone; the `if` arm's messages stay drawn.
    expect(svg.querySelectorAll('.block-divider')).toHaveLength(1);
    expect(svg.textContent).not.toContain('declined');
    expect(svg.textContent).toContain('create intent');
  });

  it('label copy: `else if` names its condition, messages counted', () => {
    const svg = renderToSvg(withLine(7, 'collapsed'));
    expect(labelOf(svg)).toBe('else if items out of stock (2 messages)');
  });

  it('has per-lifeline marks and the collapse bar, like a folded block', () => {
    const svg = renderToSvg(withLine(10, 'collapsed'));
    const strip = strips(svg)[0]!;
    // Payments and Orders send, Inventory only receives, Stripe takes no part.
    expect(strip.querySelectorAll('.block-fold-mark').length).toBe(4);
    expect(strip.querySelectorAll('.block-fold-mark-sends').length).toBe(2);
    expect(strip.querySelectorAll('.block-fold-mark-receives').length).toBe(1);
    expect(strip.querySelectorAll('.block-fold-mark-absent').length).toBe(1);
    expect(strip.querySelectorAll('.dgmo-collapse-bar').length).toBe(1);
  });

  it('the strip label is the toggle: it unfolds the branch, keyed by its line', () => {
    const svg = renderToSvg(withLine(10, 'collapsed'));
    const t = toggle(svg, 10)!;
    expect(t.getAttribute('aria-expanded')).toBe('false');
    expect(t.getAttribute('data-line-number')).toBe('10');
    expect(t.getAttribute('aria-label')).toMatch(
      /^Expand branch else, 2 messages/
    );
    expect(t.querySelector('text.block-fold-label')!.textContent).toBe(
      'else (2 messages)'
    );
  });

  it('an open branch label is a toggle with the cost, over its own area', () => {
    const svg = renderToSvg(BRANCHES);
    const t = toggle(svg, 10)!;
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(t.getAttribute('aria-label')).toBe(
      'Collapse branch else, 2 messages'
    );
    expect(t.querySelector('text.block-label')!.textContent).toBe('else');
    expect(toggle(svg, 7)!.getAttribute('aria-label')).toBe(
      'Collapse branch else if items out of stock, 2 messages'
    );
    // The block's own toggle still folds the whole block.
    expect(toggle(svg, 3)!.getAttribute('data-if-arm-key')).toBe('-3');
  });

  it('a block with only an if arm has no branch toggles and no if-arm key', () => {
    const svg = renderToSvg('sequence X\nif a\n  A -x-> B\nA -y-> B');
    expect(svg.querySelectorAll('[data-block-toggle]')).toHaveLength(1);
    expect(
      svg.querySelector('[data-block-toggle]')!.hasAttribute('data-if-arm-key')
    ).toBe(false);
  });

  it('an else branch holding no message gets no toggle', () => {
    const svg = renderToSvg(
      'sequence X\nif a\n  A -x-> B\nelse\n  note right of B: nothing yet'
    );
    expect(toggle(svg, 4)).toBeNull();
  });

  it('a folded branch hides the blocks nested in it, with their messages', () => {
    const src = [
      'sequence X',
      'if a',
      '  A -one-> B',
      'else',
      '  loop retry',
      '    B -two-> C',
      '  A -three-> C',
    ].join('\n');
    const svg = renderToSvg(src, { collapsedBlocks: new Set([4]) });
    expect(labelOf(svg)).toBe('else (2 messages)');
    expect(svg.textContent).not.toContain('retry');
  });

  it('`collapsedBlocks` is authoritative: it opens a source-folded branch', () => {
    const src = withLine(10, 'collapsed');
    expect(strips(renderToSvg(src))).toHaveLength(1);
    expect(
      strips(renderToSvg(src, { collapsedBlocks: new Set() }))
    ).toHaveLength(0);
    expect(
      strips(renderToSvg(BRANCHES, { collapsedBlocks: new Set([7, 10]) }))
    ).toHaveLength(2);
  });
});

describe('#2960 the if arm', () => {
  it('folds with the negative key: a strip under the frame label, which keeps its toggle', () => {
    const svg = renderToSvg(BRANCHES, { collapsedBlocks: new Set([-3]) });
    const frameToggle = svg.querySelector(
      '[data-block-toggle][data-line-number="3"]'
    )!;
    expect(frameToggle.getAttribute('aria-expanded')).toBe('true');
    const t = toggle(svg, -3)!;
    expect(t.getAttribute('aria-expanded')).toBe('false');
    // The strip shares its block's line only through the key.
    expect(t.hasAttribute('data-line-number')).toBe(false);
    expect(t.querySelector('text.block-fold-label')!.textContent).toBe(
      'if (3 messages)'
    );
    const frame = svg.querySelector('.block-frame')!;
    const band = t.parentElement!.querySelector('.block-fold-band')!;
    // Below the label row, inside the frame.
    expect(Number(band.getAttribute('y'))).toBeGreaterThan(
      Number(frame.getAttribute('y')) + 14
    );
    expect(svg.textContent).not.toContain('create intent');
    expect(svg.textContent).toContain('declined');
  });
});

describe('#2960 every branch folded', () => {
  it('reads as the block folded whole: one band, no frame, the block label', () => {
    const svg = renderToSvg(BRANCHES, {
      collapsedBlocks: new Set([-3, 7, 10]),
    });
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(0);
    expect(strips(svg)).toHaveLength(1);
    expect(labelOf(svg)).toBe('if score below 0.8 (3 branches, 7 messages)');
    // Its band lists every branch key, so a host can open them all.
    expect(
      svg
        .querySelector('[data-block-toggle]')!
        .getAttribute('data-fold-arm-keys')
    ).toBe('-3,7,10');
  });

  it('one branch still open keeps the frame', () => {
    const svg = renderToSvg(BRANCHES, { collapsedBlocks: new Set([-3, 7]) });
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(1);
    expect(strips(svg)).toHaveLength(2);
  });
});

describe('#2960 share link: `cb` carries branches', () => {
  const exportWith = (src: string, viewState?: Record<string, unknown>) =>
    renderForExport(src, 'light', palette, viewState, { exportMode: true });
  const doc2 = (svg: string): Document =>
    new win.DOMParser().parseFromString(svg, 'image/svg+xml');
  const count = (svg: string) =>
    doc2(svg).querySelectorAll('.block-fold-band').length;

  it('a branch the source leaves open folds from `cb`', async () => {
    expect(count(await exportWith(BRANCHES))).toBe(0);
    expect(count(await exportWith(BRANCHES, { cb: [10] }))).toBe(1);
    expect(count(await exportWith(BRANCHES, { cb: [-3, 7] }))).toBe(2);
  });

  it('a branch the source folds opens from `cb`: the reader shares it open', async () => {
    const src = withLine(10, 'collapsed');
    expect(count(await exportWith(src))).toBe(1);
    expect(count(await exportWith(src, { cb: [] }))).toBe(0);
    expect(count(await exportWith(src, { cb: [10] }))).toBe(1);
  });

  it('the key survives the URL: encode, decode, render', () => {
    const url = encodeDiagramUrl(BRANCHES, { viewState: { cb: [-3, 10] } });
    expect(url.error).toBeUndefined();
    const decoded = decodeDiagramUrl(url.url!);
    expect(decoded.viewState.cb).toEqual([-3, 10]);
  });
});

describe('#2960 step-through', () => {
  it('a folded branch is a step of its own, then the steps inside it', () => {
    const parsed = parseSequenceDgmo(withLine(10, 'collapsed'));
    const folds = collapsedSequenceBlockLinesFromSource(parsed);
    const steps = collectSequenceSteps(parsed, {
      collapsedBlocks: folds,
      hiddenLines: new Set(),
    });
    const fold = steps.find((s) => s.kind === 'fold')!;
    expect(fold).toMatchObject({ line: 10, key: 10 });
    expect(fold.label).toBe('if score below 0.8 — else');
    const k = steps.indexOf(fold) + 2;
    expect(
      foldsAtStep(
        steps,
        steps.indexOf(fold) + 1,
        undefined,
        folds
      ).collapsedBlocks.has(10)
    ).toBe(true);
    expect(
      foldsAtStep(steps, k, undefined, folds).collapsedBlocks.has(10)
    ).toBe(false);
  });
});
