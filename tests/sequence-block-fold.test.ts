// Folding a whole `if` / `loop` / `parallel` block (#2959, slice 1): the
// `collapsed` flag on the block line, the band drawn in the frame's place —
// per-lifeline marks, the collapse bar, the label copy — and how it sits with
// nesting, sections, activation bars, autonumber and notes.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import {
  parseSequenceDgmo,
  isSequenceBlock,
  type SequenceBlock,
  type SequenceElement,
} from '../src/sequence/parser';
import { collapsedSequenceBlockLinesFromSource } from '../src/sequence/collapse';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';
import { COLLAPSE_BAR_HEIGHT } from '../src/utils/visual-conventions';
import { mix, themeBaseBg } from '../src/palettes/color-utils';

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
  expect(svg).not.toBeNull();
  return svg;
}

function blocks(src: string): SequenceBlock[] {
  const parsed = parseSequenceDgmo(src);
  expect(parsed.error).toBeNull();
  const out: SequenceBlock[] = [];
  const walk = (els: readonly SequenceElement[]): void => {
    for (const el of els) {
      if (!isSequenceBlock(el)) continue;
      out.push(el);
      walk(el.children);
      for (const b of el.elseIfBranches ?? []) walk(b.children);
      walk(el.elseChildren);
    }
  };
  walk(parsed.elements);
  return out;
}

const texts = (svg: Element, sel = 'text'): string[] =>
  [...svg.querySelectorAll(sel)].map((t) => t.textContent ?? '');
const num = (el: Element | null, attr: string): number =>
  Number(el?.getAttribute(attr));

const IF_ELSE = [
  'sequence Checkout',
  'Orders -start-> Payments',
  'if score below 0.8 collapsed',
  '  Payments -create intent-> Stripe',
  '  Stripe -succeeded-> Payments',
  '  Payments -paid-> Orders',
  'else',
  '  Payments -declined-> Orders',
  '  Orders -retry-> Inventory',
  'Orders -done-> Payments',
].join('\n');

describe('#2959 parser: `collapsed` on a block line', () => {
  it('folds if, loop and parallel, and peels the flag off the label', () => {
    const got = blocks(
      [
        'sequence X',
        'if score below 0.8 collapsed',
        '  A -x-> B',
        'loop retry up to 3x with backoff collapsed',
        '  A -y-> B',
        'parallel compensate collapsed',
        '  A -z-> B',
        'if plain',
        '  A -w-> B',
      ].join('\n')
    ).map((b) => [b.type, b.label, b.collapsed ?? false]);
    expect(got).toEqual([
      ['if', 'score below 0.8', true],
      ['loop', 'retry up to 3x with backoff', true],
      ['parallel', 'compensate', true],
      ['if', 'plain', false],
    ]);
  });

  it('a label that really ends in the word is capitalized or quoted', () => {
    const got = blocks(
      [
        'sequence X',
        'if menu Collapsed',
        '  A -x-> B',
        'if "label printed collapsed"',
        '  A -y-> B',
        'loop collapsed',
        '  A -z-> B',
      ].join('\n')
    ).map((b) => [b.label, b.collapsed ?? false]);
    expect(got).toEqual([
      ['menu Collapsed', false],
      ['label printed collapsed', false],
      // A lone `collapsed` stays the label: nothing else would name it.
      ['collapsed', false],
    ]);
  });

  it('collapsedSequenceBlockLinesFromSource lists the marked lines, nested ones too', () => {
    const parsed = parseSequenceDgmo(
      [
        'sequence X',
        'loop outer',
        '  if inner collapsed',
        '    A -x-> B',
        'parallel side collapsed',
        '  A -y-> B',
      ].join('\n')
    );
    expect([...collapsedSequenceBlockLinesFromSource(parsed)]).toEqual([3, 5]);
  });
});

describe('#2959 the folded band', () => {
  it('draws a band in place of the frame and hides what it holds', () => {
    const svg = renderToSvg(IF_ELSE);
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(0);
    expect(svg.querySelectorAll('.block-divider')).toHaveLength(0);
    const band = svg.querySelector('.block-fold-band');
    expect(band).not.toBeNull();
    expect(num(band, 'height')).toBe(40);
    const shown = texts(svg).join('|');
    for (const hidden of ['create intent', 'succeeded', 'declined', 'retry'])
      expect(shown).not.toContain(hidden);
    expect(shown).toContain('start');
    expect(shown).toContain('done');
  });

  it('label copy: branches first when more than one, then messages, then notes', () => {
    const label = (src: string): string[] =>
      texts(renderToSvg(src), '.block-fold-label');
    expect(label(IF_ELSE)).toEqual([
      'if score below 0.8 (2 branches, 5 messages)',
    ]);
    expect(
      label(
        [
          'sequence X',
          'if label printed collapsed',
          '  A -print-> B',
          '  B -ok-> A',
        ].join('\n')
      )
    ).toEqual(['if label printed (2 messages)']);
    expect(
      label(
        [
          'sequence X',
          'loop retry up to 3x with backoff collapsed',
          '  A -try-> B',
          '  note right of B: backs off',
          '  B -fail-> A',
        ].join('\n')
      )
    ).toEqual(['loop retry up to 3x with backoff (2 messages, 1 note)']);
    // Nested blocks are not counted; their messages are.
    expect(
      label(
        [
          'sequence X',
          'parallel compensate collapsed',
          '  A -release-> B',
          '  if refund due',
          '    A -refund-> C',
          '  A -notify-> C',
        ].join('\n')
      )
    ).toEqual(['parallel compensate (3 messages)']);
  });

  it('one mark per lifeline it spans: filled sent, ring only received, tick none', () => {
    const svg = renderToSvg(IF_ELSE);
    const marks = [...svg.querySelectorAll('.block-fold-mark')].map((m) => [
      m.getAttribute('data-participant-id'),
      m.getAttribute('class')!.replace('block-fold-mark ', ''),
    ]);
    // Orders sent `retry`; Payments and Stripe sent; Inventory only received.
    expect(marks).toEqual([
      ['Orders', 'block-fold-mark-sends'],
      ['Payments', 'block-fold-mark-sends'],
      ['Stripe', 'block-fold-mark-sends'],
      ['Inventory', 'block-fold-mark-receives'],
    ]);
    const absent = renderToSvg(
      [
        'sequence X',
        'A -hi-> B',
        'B -hi-> C',
        'loop poll collapsed',
        '  A -ping-> C',
        '  C -pong-> A',
      ].join('\n')
    );
    const b = absent.querySelector('.block-fold-mark[data-participant-id="B"]');
    expect(b?.getAttribute('class')).toContain('block-fold-mark-absent');
  });

  it('carries the collapse bar along its bottom edge', () => {
    const svg = renderToSvg(IF_ELSE);
    const band = svg.querySelector('.block-fold-band')!;
    const bars = svg.querySelectorAll('.block-fold .dgmo-collapse-bar');
    expect(bars).toHaveLength(1);
    const bar = bars[0]!;
    expect(num(bar, 'height')).toBe(COLLAPSE_BAR_HEIGHT);
    expect(num(bar, 'y') + num(bar, 'height')).toBe(
      num(band, 'y') + num(band, 'height')
    );
  });

  it('an empty block has nothing to fold: no band', () => {
    const svg = renderToSvg(
      ['sequence X', 'A -hi-> B', 'loop idle collapsed', 'B -bye-> A'].join(
        '\n'
      )
    );
    expect(svg.querySelector('.block-fold')).toBeNull();
  });

  it('collapsedBlocks is authoritative: it opens a source fold and folds an open block', () => {
    const opened = renderToSvg(IF_ELSE, { collapsedBlocks: new Set() });
    expect(opened.querySelector('.block-fold')).toBeNull();
    expect(opened.querySelectorAll('.block-frame')).toHaveLength(1);
    const folded = renderToSvg(IF_ELSE.replace(' collapsed', ''), {
      collapsedBlocks: new Set([3]),
    });
    expect(texts(folded, '.block-fold-label')).toEqual([
      'if score below 0.8 (2 branches, 5 messages)',
    ]);
  });

  it('the band takes the room of a one-message block: nothing overlaps it', () => {
    const svg = renderToSvg(IF_ELSE);
    const band = svg.querySelector('.block-fold-band')!;
    const top = num(band, 'y');
    const bottom = top + num(band, 'height');
    const arrowYs = [...svg.querySelectorAll('line, path')]
      .filter((l) => (l.getAttribute('class') ?? '').includes('message'))
      .map((l) => num(l, 'y1'))
      .filter((y) => Number.isFinite(y) && y > 0);
    expect(arrowYs.length).toBeGreaterThan(0);
    for (const y of arrowYs) expect(y < top || y > bottom).toBe(true);
  });
});

describe('#2959 nesting and other folds', () => {
  const NESTED = [
    'sequence X',
    'loop outer',
    '  A -one-> B',
    '  if inner collapsed',
    '    B -two-> C',
    '  A -three-> B',
  ].join('\n');

  it('a folded child sits inside its open parent frame', () => {
    const svg = renderToSvg(NESTED);
    const frame = svg.querySelector('.block-frame')!;
    const band = svg.querySelector('.block-fold-band')!;
    expect(num(band, 'y')).toBeGreaterThan(num(frame, 'y'));
    expect(num(band, 'y') + num(band, 'height')).toBeLessThan(
      num(frame, 'y') + num(frame, 'height')
    );
    expect(num(band, 'x')).toBeGreaterThanOrEqual(num(frame, 'x'));
  });

  it('a folded child first in its parent leaves room for the parent label', () => {
    const svg = renderToSvg(
      [
        'sequence X',
        'A -before-> B',
        'loop outer',
        '  if inner collapsed',
        '    B -two-> C',
        '  A -three-> B',
      ].join('\n')
    );
    const frame = svg.querySelector('.block-frame')!;
    const band = svg.querySelector('.block-fold-band')!;
    const parentLabel = [...svg.querySelectorAll('.block-label')].find(
      (t) => t.textContent === 'loop outer'
    )!;
    expect(num(parentLabel, 'y')).toBeLessThan(num(band, 'y'));
    expect(num(frame, 'y')).toBeLessThan(num(band, 'y'));
  });

  it('a folded parent hides its children, whatever their own state', () => {
    const svg = renderToSvg(
      [
        'sequence X',
        'loop outer collapsed',
        '  A -one-> B',
        '  if inner collapsed',
        '    B -two-> C',
      ].join('\n')
    );
    expect(texts(svg, '.block-fold-label')).toEqual([
      'loop outer (2 messages)',
    ]);
    expect(svg.querySelectorAll('.block-fold')).toHaveLength(1);
  });

  it('a block under a collapsed section is hidden with it; the section counts its messages', () => {
    const src = [
      'sequence X',
      'A -hi-> B',
      '== Phase ==',
      'loop poll collapsed',
      '  A -ping-> B',
      '  B -pong-> A',
      'A -bye-> B',
    ].join('\n');
    const svg = renderToSvg(src, { collapsedSections: new Set([3]) });
    expect(svg.querySelector('.block-fold')).toBeNull();
    expect(texts(svg, '.section-label')).toEqual(['Phase (3 messages)']);
  });

  it('a section inside a folded block is hidden with it', () => {
    const svg = renderToSvg(
      [
        'sequence X',
        'loop poll collapsed',
        '  A -ping-> B',
        '  == Inside ==',
        '  B -pong-> A',
      ].join('\n')
    );
    expect(texts(svg).join('|')).not.toContain('Inside');
    expect(texts(svg, '.block-fold-label')).toEqual(['loop poll (2 messages)']);
  });

  it('autonumber keeps every number: the ones after a fold skip', () => {
    const svg = renderToSvg(
      [
        'sequence X',
        'autonumber on',
        'A -one-> B',
        'loop poll collapsed',
        '  A -two-> B',
        '  B -three-> A',
        'A -four-> B',
      ].join('\n')
    );
    const labels = texts(svg).filter((t) => /^\d+\. /.test(t));
    expect(labels).toEqual(['1. one', '4. four']);
  });

  it('a note after a folded block is drawn below its band', () => {
    const svg = renderToSvg(
      [
        'sequence X',
        'A -hi-> B',
        'loop poll collapsed',
        '  A -ping-> B',
        'note right of A: after the loop',
        'A -bye-> B',
      ].join('\n')
    );
    const band = svg.querySelector('.block-fold-band')!;
    const note = [...svg.querySelectorAll('text')].find((t) =>
      (t.textContent ?? '').includes('after the loop')
    );
    expect(note).toBeDefined();
    expect(num(note!, 'y')).toBeGreaterThan(
      num(band, 'y') + num(band, 'height')
    );
  });

  it('a bar that starts above and ends inside stops at the band bottom; one inside is not drawn', () => {
    const src = [
      'sequence X',
      'A -call-> B',
      'loop poll collapsed',
      '  B -ask-> C',
      '  C -answer-> B',
      '  B -reply-> A',
      'A -next-> C',
    ].join('\n');
    const svg = renderToSvg(src);
    const band = svg.querySelector('.block-fold-band')!;
    const bandBottom = num(band, 'y') + num(band, 'height');
    const bars = [...svg.querySelectorAll('.activation')];
    const b = bars.find((r) => r.getAttribute('data-participant-id') === 'B');
    expect(b).toBeDefined();
    expect(num(b!, 'y') + num(b!, 'height')).toBeCloseTo(bandBottom, 5);
    // C's bar opens and closes inside the fold: its mark stands in for it.
    expect(
      bars.filter((r) => r.getAttribute('data-participant-id') === 'C')
    ).toHaveLength(1);
  });

  it('mixes the collapse bar into the ground, never full-strength muted ink (#3235)', () => {
    const svg = renderToSvg(
      ['sequence X', 'loop poll collapsed', '  A -ask-> B'].join('\n')
    );
    const bar = svg.querySelector('.block-fold .dgmo-collapse-bar')!;
    expect(bar.getAttribute('fill')).toBe(
      mix(palette.textMuted, themeBaseBg(palette, false), 35)
    );
  });

  it('draws the marks over a bar that runs through the fold (#3233)', () => {
    const src = [
      'sequence X',
      'A -call-> B',
      'loop poll collapsed',
      '  B -ask-> C',
      '  C -answer-> B',
      'B -reply-> A',
    ].join('\n');
    const svg = renderToSvg(src);
    const bar = [...svg.querySelectorAll('.activation')].find(
      (r) => r.getAttribute('data-participant-id') === 'B'
    )!;
    const mark = svg.querySelector(
      '.block-fold-mark[data-participant-id="B"]'
    )!;
    const band = svg.querySelector('.block-fold-band')!;
    // The band and its marks are drawn over the bar.
    expect(bar.compareDocumentPosition(band) & 4).toBeTruthy();
    expect(bar.compareDocumentPosition(mark) & 4).toBeTruthy();
  });
});

describe('#2959 static render', () => {
  it('draws the source folds, with the band, marks and collapse bar', async () => {
    const { svg } = await render(IF_ELSE, { theme: 'light', palette: 'nord' });
    const out = new win.DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(out.querySelectorAll('.block-fold-band')).toHaveLength(1);
    expect(out.querySelectorAll('.block-fold .dgmo-collapse-bar')).toHaveLength(
      1
    );
    expect(out.querySelectorAll('.block-fold-mark').length).toBeGreaterThan(0);
  });
});
