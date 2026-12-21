// Folding a whole `if` / `loop` / `parallel` block (#2959, slice 2): the block
// label as a fold toggle with its hover control — nothing drawn at rest; a
// chevron, the frame outline and an underline revealed while it is hovered,
// focused or armed by a first tap — and the share link's `cb` key, with `cs`
// fixed to carry a section the reader opened.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';
import { renderForExport } from '../src/d3';
import {
  HOVER_ARMED_ATTR,
  HOVER_CONTROL_CLASS,
  HOVER_ITEM_ATTR,
  HOVER_OUTLINE_CLASS,
  hoverControlCss,
} from '../src/utils/hover-control';
import { stripFoldAffordance } from '../src/utils/card';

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

const parse = (svg: string): Document =>
  new win.DOMParser().parseFromString(svg, 'image/svg+xml');

// Line 3 is the `if`, line 7 its `else`, line 11 a `loop` holding only a note.
const IF_ELSE = [
  'sequence Checkout',
  'Orders -start-> Payments',
  'if score below 0.8',
  '  Payments -create intent-> Stripe',
  '  Stripe -succeeded-> Payments',
  '  Payments -paid-> Orders',
  'else',
  '  Payments -declined-> Orders',
  '  Orders -retry-> Inventory',
  'Orders -done-> Payments',
  'loop nothing yet',
  '  note right of Orders: to do',
  'end',
].join('\n');
const FOLDED = IF_ELSE.replace(
  'if score below 0.8',
  'if score below 0.8 collapsed'
);

const toggles = (root: ParentNode): Element[] => [
  ...root.querySelectorAll('[data-block-toggle]'),
];

describe('#2959 the block label is a fold toggle', () => {
  it('an open block: one toggle on its line, named with what a click hides', () => {
    const svg = renderToSvg(IF_ELSE);
    // The block's own, then its `else` branch's (#2960).
    const [t, ...rest] = toggles(svg);
    expect(rest).toHaveLength(1);
    expect(rest[0]!.getAttribute('data-line-number')).toBe('7');
    expect(t!.getAttribute('data-line-number')).toBe('3');
    expect(t!.getAttribute('role')).toBe('button');
    expect(t!.getAttribute('aria-expanded')).toBe('true');
    expect(t!.getAttribute('aria-label')).toBe(
      'Collapse block if score below 0.8, 2 branches, 5 messages'
    );
    // No tooltip text (#3232): the attribute only marks the item.
    expect(t!.getAttribute(HOVER_ITEM_ATTR)).toBe('');
    // The top label is the hit target; the frame and dividers stay outside
    // it, so a click on them still reaches the source line.
    const label = t!.querySelector('text.block-label')!;
    expect(label.textContent).toBe('if score below 0.8');
    expect(t!.querySelector('.block-frame, .block-divider')).toBeNull();
    const elseLabel = [...svg.querySelectorAll('text.block-label')].find(
      (el) => el.textContent === 'else'
    )!;
    // The `else` label folds its own branch only, never the block.
    expect(elseLabel.closest('[data-block-toggle]')).toBe(rest[0]);
  });

  it('draws nothing extra at rest: the chevron and outline are hidden, the label is where it was', () => {
    const svg = renderToSvg(IF_ELSE);
    const t = toggles(svg)[0]!;
    const frame = svg.querySelector('.block-frame[data-block-line="3"]')!;
    const label = t.querySelector('text.block-label')!;
    expect(Number(label.getAttribute('x'))).toBe(
      Number(frame.getAttribute('x')) + 6
    );
    const chevron = t.querySelector(`.${HOVER_CONTROL_CLASS}`)!;
    expect(chevron.getAttribute('opacity')).toBe('0');
    expect(chevron.hasAttribute('data-export-ignore')).toBe(true);
    expect(chevron.getAttribute('pointer-events')).toBe('none');
    const outline = t.querySelector(`.${HOVER_OUTLINE_CLASS}`)!;
    expect(outline.getAttribute('opacity')).toBe('0');
    expect(outline.getAttribute('pointer-events')).toBe('none');
    expect(outline.getAttribute('stroke')).toBe(palette.colors.blue);
    // The outline is the frame, drawn solid.
    for (const a of ['x', 'y', 'width', 'height'])
      expect(outline.getAttribute(a)).toBe(frame.getAttribute(a));
    expect(outline.hasAttribute('stroke-dasharray')).toBe(false);
    // The fold contract's preview bar, hidden at rest.
    const preview = t.querySelector('.dgmo-collapse-bar-preview')!;
    expect(preview.getAttribute('opacity')).toBe('0');
  });

  it('the open chevron points down; the folded one points right', () => {
    const open = toggles(renderToSvg(IF_ELSE))[0]!;
    const folded = toggles(renderToSvg(FOLDED))[0]!;
    const extent = (el: Element) => {
      const nums = (
        el
          .querySelector(`.${HOVER_CONTROL_CLASS}`)!
          .getAttribute('d')!
          .match(/-?[\d.]+/g) ?? []
      ).map(Number);
      const xs = nums.filter((_, i) => i % 2 === 0);
      const ys = nums.filter((_, i) => i % 2 === 1);
      return {
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
      };
    };
    expect(extent(open).w).toBeGreaterThan(extent(open).h);
    expect(extent(folded).h).toBeGreaterThan(extent(folded).w);
  });

  it('a folded band: its label is the toggle, and a click unfolds', () => {
    const svg = renderToSvg(FOLDED);
    const [t, ...rest] = toggles(svg);
    expect(rest).toHaveLength(0);
    expect(t!.getAttribute('data-line-number')).toBe('3');
    expect(t!.getAttribute('aria-expanded')).toBe('false');
    // No tooltip text (#3232): the attribute only marks the item.
    expect(t!.getAttribute(HOVER_ITEM_ATTR)).toBe('');
    expect(t!.querySelector('text.block-fold-label')!.textContent).toBe(
      'if score below 0.8 (2 branches, 5 messages)'
    );
    // The band's own collapse bar stays with the band, not the toggle.
    expect(t!.querySelector('.dgmo-collapse-bar')).toBeNull();
    expect(svg.querySelectorAll('.block-fold .dgmo-collapse-bar')).toHaveLength(
      1
    );
  });

  it('a block with no message gets no toggle, but keeps its label', () => {
    const svg = renderToSvg(IF_ELSE);
    const empty = [...svg.querySelectorAll('text.block-label')].find((el) =>
      el.textContent?.startsWith('loop')
    );
    expect(empty).toBeDefined();
    expect(empty!.closest('[data-block-toggle]')).toBeNull();
  });

  it('a nested block is its own toggle, counted on its own', () => {
    const svg = renderToSvg(
      [
        'sequence Nest',
        'loop retry',
        '  A -try-> B',
        '  if failed',
        '    B -error-> A',
        '  end',
        'end',
      ].join('\n')
    );
    const byLine = new Map(
      toggles(svg).map((t) => [
        t.getAttribute('data-line-number'),
        t.getAttribute('aria-label'),
      ])
    );
    expect(byLine.get('2')).toBe('Collapse block loop retry, 2 messages');
    expect(byLine.get('4')).toBe('Collapse block if failed, 1 message');
  });

  it('comes after every section toggle in document order (Tab order)', () => {
    const svg = renderToSvg(
      [
        'sequence Order',
        'A -hello-> B',
        '== Setup ==',
        'if ready',
        '  A -go-> B',
        'end',
        '== Run ==',
        'B -done-> A',
      ].join('\n')
    );
    const all = [
      ...svg.querySelectorAll('[data-section-toggle], [data-block-toggle]'),
    ];
    const kinds = all.map((el) =>
      el.hasAttribute('data-section-toggle') ? 's' : 'b'
    );
    expect(kinds).toContain('s');
    expect(kinds.join('')).toMatch(/^s+b+$/);
  });
});

describe('#2959 the hover control is shown on hover, focus or a first tap', () => {
  it('the baked cue reveals it in each of the three states', async () => {
    const { svg } = await render(IF_ELSE, { theme: 'light', palette: 'nord' });
    const css = [...svg.matchAll(/<style>([^<]*)<\/style>/g)]
      .map((m) => m[1]!)
      .join('');
    const scope = '[data-dgmo-cue="light"] ';
    expect(css).toContain(hoverControlCss(scope));
    for (const state of [':hover', ':focus-visible', `[${HOVER_ARMED_ATTR}]`]) {
      expect(css).toContain(
        `${scope}[${HOVER_ITEM_ATTR}]${state} .${HOVER_CONTROL_CLASS}`
      );
      expect(css).toContain(
        `${scope}[${HOVER_ITEM_ATTR}]${state} .${HOVER_OUTLINE_CLASS}`
      );
    }
    expect(css).toContain('text-decoration:underline');
    expect(css).toContain('transform:translateX(11px)');
    expect(css).toContain('[data-block-toggle]{cursor:pointer}');
  });

  it('interactiveFolds: false drops the control, the outline and the tooltip', async () => {
    const { svg } = await render(IF_ELSE, {
      theme: 'light',
      palette: 'nord',
      interactiveFolds: false,
    });
    expect(svg).not.toContain(HOVER_CONTROL_CLASS);
    expect(svg).not.toContain(HOVER_OUTLINE_CLASS);
    expect(svg).not.toContain(HOVER_ITEM_ATTR);
    const out = parse(svg);
    const t = out.querySelector('[data-block-toggle]')!;
    expect(t.hasAttribute('role')).toBe(false);
    expect(t.getAttribute('aria-label')).toBe(
      'Block if score below 0.8, 2 branches, 5 messages'
    );
    expect(t.querySelector('text.block-label')!.textContent).toBe(
      'if score below 0.8'
    );
  });

  it('stripFoldAffordance removes a self-closing control too', () => {
    const svg =
      '<svg><g data-block-toggle="" data-line-number="3" role="button" data-hover-item="Fold"><text>if</text>' +
      '<path class="dgmo-hover-control" d="M0,0Z"/><rect class="dgmo-hover-outline" x="0"></rect></g></svg>';
    expect(stripFoldAffordance(svg)).toBe(
      '<svg><g data-block-toggle="" data-line-number="3"><text>if</text></g></svg>'
    );
  });
});

describe('#2959 export draws the folds the reader sees, without the control', () => {
  it('drops the chevron and outline, keeps the band, marks and collapse bar', async () => {
    const svg = await renderForExport(FOLDED, 'light', palette, undefined, {
      exportMode: true,
    });
    expect(svg).not.toContain(HOVER_CONTROL_CLASS);
    expect(svg).not.toContain(HOVER_OUTLINE_CLASS);
    const out = parse(svg);
    expect(out.querySelectorAll('.block-fold-band')).toHaveLength(1);
    expect(out.querySelectorAll('.block-fold-mark').length).toBeGreaterThan(0);
    expect(out.querySelectorAll('.block-fold .dgmo-collapse-bar')).toHaveLength(
      1
    );
  });
});

describe('#2959 share link: `cb`, and `cs` carrying an opened fold', () => {
  const exportWith = (src: string, viewState?: Record<string, unknown>) =>
    renderForExport(src, 'light', palette, viewState, { exportMode: true });
  const bands = (svg: string) =>
    parse(svg).querySelectorAll('.block-fold-band').length;

  it('`cb` folds a block the source leaves open', async () => {
    expect(bands(await exportWith(IF_ELSE))).toBe(0);
    expect(bands(await exportWith(IF_ELSE, { cb: [3] }))).toBe(1);
  });

  it('`cb` opens a block the source folds; absent, the source decides', async () => {
    expect(bands(await exportWith(FOLDED))).toBe(1);
    expect(bands(await exportWith(FOLDED, { cb: [] }))).toBe(0);
    expect(bands(await exportWith(FOLDED, { cb: [3] }))).toBe(1);
  });

  it('ignores malformed `cb` entries', async () => {
    expect(bands(await exportWith(IF_ELSE, { cb: ['3', 'x', null] }))).toBe(1);
  });

  const SECTIONED = [
    'sequence Phases',
    'A -hello-> B',
    '== Setup == collapsed',
    'A -config-> B',
    'B -ack-> A',
  ].join('\n');
  const arrows = (svg: string) =>
    (svg.match(/class="message-arrow"/g) ?? []).length;

  it('`cs` opens a section the source folds; absent, the source decides', async () => {
    const source = arrows(await exportWith(SECTIONED));
    const opened = arrows(await exportWith(SECTIONED, { cs: [] }));
    expect(opened).toBeGreaterThan(source);
    expect(arrows(await exportWith(SECTIONED, { cs: [3] }))).toBe(source);
  });
});

describe('#2959 toggles follow the source order', () => {
  it('a folded band and an open block, in line order', () => {
    const svg = renderToSvg(
      [
        'sequence Order',
        'if first',
        '  A -one-> B',
        'end',
        'loop second collapsed',
        '  B -two-> A',
        'end',
        'parallel third',
        '  A -three-> B',
        'end',
      ].join('\n')
    );
    expect(
      [...svg.querySelectorAll('[data-block-toggle]')].map((t) =>
        t.getAttribute('data-line-number')
      )
    ).toEqual(['2', '5', '8']);
  });
});
