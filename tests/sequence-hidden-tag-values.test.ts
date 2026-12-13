// Hiding messages by tag value (#2962, slice 1): the render option and the
// share link's `htv` hide every message carrying a hidden value; each run of
// them draws as one thin strip with the folded section's marks; the call,
// reply and activation-bar rules; two groups; the default value; blocks;
// autonumber; and the share-state round trip into a static export.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';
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

function hide(
  pairs: Record<string, string[]>
): Map<string, ReadonlySet<string>> {
  return new Map(Object.entries(pairs).map(([k, v]) => [k, new Set(v)]));
}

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

const num = (el: Element, attr: string): number =>
  Number(el.getAttribute(attr));

/** Every message label drawn, in document order. */
function drawnLabels(svg: Element): string[] {
  return [...svg.querySelectorAll('text')]
    .map((t) => t.textContent ?? '')
    .filter((t) => t.length > 0);
}

const strips = (svg: Element): Element[] => [
  ...svg.querySelectorAll('.hidden-strip'),
];
const stripLabel = (strip: Element): string =>
  strip.querySelector('.hidden-strip-label')?.textContent ?? '';

const ORDER = [
  'sequence',
  'autonumber on',
  '',
  'tag Concern',
  '  Public green',
  '  Internal gray',
  '  PII red',
  '',
  'A -order-> B concern: Public',
  'B -score(order)-> C concern: Internal',
  'C -0.12-> B concern: Internal',
  'B -charge-> D concern: PII',
  'B -done-> A concern: Public',
].join('\n');

describe('#2962 strips', () => {
  it('draws nothing new when nothing is hidden', () => {
    const svg = renderToSvg(ORDER);
    expect(strips(svg)).toHaveLength(0);
    expect(drawnLabels(svg).join('\n')).toContain('2. score(order)');
  });

  it('merges a run of consecutive hidden messages into ONE strip with the autonumber range', () => {
    const svg = renderToSvg(ORDER, {
      hiddenTagValues: hide({ concern: ['internal'] }),
    });
    const all = strips(svg);
    expect(all).toHaveLength(1);
    expect(stripLabel(all[0]!)).toBe('2–3 hidden');
    const labels = drawnLabels(svg).join('\n');
    expect(labels).not.toContain('score(order)');
    expect(labels).not.toContain('0.12');
    // Numbers do not change (spec §2.7): charge stays 4.
    expect(labels).toContain('4. charge');
    expect(labels).toContain('1. order');
  });

  it('the strip is a thin rounded row with sender and receiver marks, never a strike', () => {
    const svg = renderToSvg(ORDER, {
      hiddenTagValues: hide({ concern: ['pii'] }),
    });
    const [strip] = strips(svg);
    const row = strip!.querySelector('.hidden-strip-row')!;
    expect(num(row, 'height')).toBe(8);
    expect(num(row, 'rx')).toBe(4);
    expect(row.getAttribute('fill')).toBe(palette.overlay);
    expect(stripLabel(strip!)).toBe('4 hidden');
    // B sent, D received: one filled dot, one ring.
    const sends = [...strip!.querySelectorAll('.hidden-strip-mark-sends')];
    const receives = [
      ...strip!.querySelectorAll('.hidden-strip-mark-receives'),
    ];
    expect(sends.map((m) => m.getAttribute('data-participant-id'))).toEqual([
      'B',
    ]);
    expect(receives.map((m) => m.getAttribute('data-participant-id'))).toEqual([
      'D',
    ]);
    // It spans from B's lifeline to D's.
    const bX = num(sends[0]!, 'cx');
    const dX = num(receives[0]!, 'cx');
    expect(num(row, 'x')).toBeLessThan(bX);
    expect(num(row, 'x') + num(row, 'width')).toBeGreaterThan(dX);
    expect(svg.querySelector('[text-decoration*="line-through"]')).toBeNull();
    // Hover text names what it holds and the value; undo key on the group.
    expect(strip!.getAttribute('data-hidden-holds')).toBe('4 charge — PII');
    // Never an SVG <title>: that is a native tooltip.
    expect(strip!.querySelector('title')).toBeNull();
    expect(strip!.getAttribute('data-hidden-values')).toBe('concern:pii');
  });

  it('two runs split by a visible message are two strips; counts without autonumber', () => {
    const src = ORDER.replace('autonumber on', '');
    const svg = renderToSvg(src, {
      hiddenTagValues: hide({ concern: ['internal', 'pii'] }),
    });
    // score, 0.12 and charge are consecutive: one strip of three.
    expect(strips(svg).map(stripLabel)).toEqual(['3 hidden']);
    const split = renderToSvg(src, {
      hiddenTagValues: hide({ concern: ['public'] }),
    });
    expect(strips(split).map(stripLabel)).toEqual(['1 hidden', '1 hidden']);
  });

  it('matches group and value case-insensitively, by name or alias', () => {
    const src = ORDER.replace('tag Concern', 'tag Concern as c');
    for (const key of ['Concern', 'CONCERN', 'c']) {
      const svg = renderToSvg(src, {
        hiddenTagValues: hide({ [key]: ['INTERNAL'] }),
      });
      expect(strips(svg)).toHaveLength(1);
    }
  });

  it('everything hidden is allowed: strips only', () => {
    const svg = renderToSvg(ORDER, {
      hiddenTagValues: hide({ concern: ['public', 'internal', 'pii'] }),
    });
    expect(strips(svg).map(stripLabel)).toEqual(['1–5 hidden']);
  });
});

const PAY = [
  'sequence',
  '',
  'tag Outcome',
  '  Happy green',
  '  Failure red',
  '',
  'A -pay-> B outcome: Happy',
  'B -check-> C outcome: Happy',
  'C -declined (fraud)-> B outcome: Failure',
  'B -ok-> A',
].join('\n');

function bar(svg: Element, id: string): Element[] {
  return [...svg.querySelectorAll('.activation')].filter(
    (r) => r.getAttribute('data-participant-id') === id
  );
}

describe('#2962 calls, replies and activation bars', () => {
  it('a reply with no tag of its own follows its call', () => {
    // `B -ok-> A` answers `A -pay-> B` and has no tag: hiding Happy hides it.
    const svg = renderToSvg(PAY, {
      hiddenTagValues: hide({ outcome: ['happy'] }),
    });
    const labels = drawnLabels(svg).join('\n');
    expect(labels).not.toMatch(/^ok$/m);
    expect(labels).not.toMatch(/^pay$/m);
  });

  it('a reply with its own tag decides for itself; its bar starts at the strip holding the call', () => {
    const svg = renderToSvg(PAY, {
      hiddenTagValues: hide({ outcome: ['happy'] }),
    });
    expect(drawnLabels(svg)).toContain('declined (fraud)');
    // `check` is hidden; C's bar starts at the bottom edge of the strip that
    // holds it and runs to the visible reply.
    const strip = strips(svg).find((s) =>
      s.getAttribute('data-hidden-holds')?.includes('check')
    )!;
    const row = strip.querySelector('.hidden-strip-row')!;
    const [c] = bar(svg, 'C');
    expect(c).toBeDefined();
    expect(num(c!, 'y')).toBeCloseTo(num(row, 'y') + num(row, 'height'), 5);
  });

  it('a visible call with a hidden reply keeps its bar, ending at the strip', () => {
    const svg = renderToSvg(PAY, {
      hiddenTagValues: hide({ outcome: ['failure'] }),
    });
    expect(drawnLabels(svg)).toContain('check');
    expect(drawnLabels(svg)).not.toContain('declined (fraud)');
    const row = strips(svg)[0]!.querySelector('.hidden-strip-row')!;
    const [c] = bar(svg, 'C');
    expect(c).toBeDefined();
    expect(num(c!, 'y') + num(c!, 'height')).toBeCloseTo(num(row, 'y'), 5);
  });

  it('a bar with both ends hidden is not drawn', () => {
    const shown = renderToSvg(PAY);
    expect(bar(shown, 'C')).toHaveLength(1);
    const svg = renderToSvg(PAY, {
      hiddenTagValues: hide({ outcome: ['happy', 'failure'] }),
    });
    expect(bar(svg, 'C')).toHaveLength(0);
    expect(bar(svg, 'B')).toHaveLength(0);
  });
});

describe('#2962 default value and two groups', () => {
  it('hiding the default value hides untagged messages', () => {
    const src = [
      'sequence',
      '',
      'tag Outcome',
      '  Happy green',
      '  Failure red',
      '',
      'A -untagged-> B',
      'A -bad-> B outcome: Failure',
    ].join('\n');
    const svg = renderToSvg(src, {
      hiddenTagValues: hide({ outcome: ['happy'] }),
    });
    expect(drawnLabels(svg)).not.toContain('untagged');
    expect(drawnLabels(svg)).toContain('bad');
  });

  it('a message is hidden when ANY of its values is hidden', () => {
    const src = [
      'sequence',
      '',
      'tag Concern',
      '  Public green',
      '  Internal gray',
      'tag Speed',
      '  Fast blue',
      '  Slow orange',
      '',
      'A -one-> B concern: Public, speed: Slow',
      'A -two-> B concern: Public, speed: Fast',
    ].join('\n');
    const svg = renderToSvg(src, {
      activeTagGroup: 'concern',
      hiddenTagValues: hide({ speed: ['slow'] }),
    });
    expect(drawnLabels(svg)).not.toContain('one');
    expect(drawnLabels(svg)).toContain('two');
  });
});

describe('#2962 blocks', () => {
  const BLOCK = [
    'sequence',
    '',
    'tag Outcome',
    '  Happy green',
    '  Failure red',
    '',
    'A -start-> B outcome: Happy',
    'if fraud',
    '  B -flag-> C outcome: Failure',
    'else',
    '  B -fine-> C outcome: Happy',
    '  C -logged-> D outcome: Happy',
    'B -end-> A outcome: Failure',
  ].join('\n');

  it('an else branch with every message hidden keeps its label row and draws one strip', () => {
    const svg = renderToSvg(BLOCK, {
      hiddenTagValues: hide({ outcome: ['happy'] }),
    });
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(1);
    expect(svg.querySelectorAll('.block-divider')).toHaveLength(1);
    // `start` is its own strip outside the block; the else branch is one.
    expect(strips(svg).map(stripLabel)).toEqual(['1 hidden', '2 hidden']);
    const frame = svg.querySelector('.block-frame')!;
    const elseStrip = strips(svg)[1]!.querySelector('.hidden-strip-row')!;
    const fy = num(frame, 'y');
    expect(num(elseStrip, 'y')).toBeGreaterThan(fy);
    expect(num(elseStrip, 'y')).toBeLessThan(fy + num(frame, 'height'));
  });

  it('a whole hidden if block keeps its frame and label around its strips', () => {
    const svg = renderToSvg(BLOCK, {
      hiddenTagValues: hide({ outcome: ['happy', 'failure'] }),
    });
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(1);
    expect(drawnLabels(svg).join('\n')).toContain('fraud');
    // A run never crosses a block or branch edge.
    expect(strips(svg)).toHaveLength(4);
  });

  it('a hidden message inside a folded block leaves no mark on the band', () => {
    const src = [
      'sequence',
      '',
      'tag Outcome',
      '  Happy green',
      '  Failure red',
      '',
      'A -start-> B',
      'loop retry collapsed',
      '  B -try-> C outcome: Happy',
      '  B -alert-> D outcome: Failure',
    ].join('\n');
    const open = renderToSvg(src);
    const sentBy = (svg: Element): string[] =>
      [...svg.querySelectorAll('.block-fold-mark-receives')].map(
        (m) => m.getAttribute('data-participant-id') ?? ''
      );
    expect(sentBy(open)).toEqual(['C', 'D']);
    const svg = renderToSvg(src, {
      hiddenTagValues: hide({ outcome: ['failure'] }),
    });
    expect(sentBy(svg)).toEqual(['C']);
    // The fold keeps its own band: no strip inside it.
    expect(strips(svg)).toHaveLength(0);
  });

  it('notes stay', () => {
    const src = [
      'sequence',
      '',
      'tag Outcome',
      '  Happy green',
      '  Failure red',
      '',
      'A -start-> B outcome: Failure',
      'note right of B: kept',
      'A -next-> B',
    ].join('\n');
    const svg = renderToSvg(src, {
      hiddenTagValues: hide({ outcome: ['failure'] }),
    });
    expect(drawnLabels(svg).join('\n')).toMatch(/^kept$/m);
    expect(strips(svg)).toHaveLength(1);
  });
});

describe('#2962 share state', () => {
  it('htv round-trips through the share link and the export draws the strips', async () => {
    const url = encodeDiagramUrl(ORDER, {
      viewState: { htv: { concern: ['internal'] } },
    });
    expect(url.error).toBeUndefined();
    const hash = url.url!.slice(url.url!.indexOf('#'));
    const decoded = decodeDiagramUrl(hash);
    expect(decoded.viewState.htv).toEqual({ concern: ['internal'] });
    const { svg } = await render(decoded.dsl, {
      theme: 'light',
      palette: 'nord',
      viewState: decoded.viewState,
    });
    const out = new win.DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(out.querySelectorAll('.hidden-strip')).toHaveLength(1);
    expect(out.querySelector('.hidden-strip-label')?.textContent).toBe(
      '2–3 hidden'
    );
    const messageLabels = [...out.querySelectorAll('.message-label')].map(
      (t) => t.textContent ?? ''
    );
    expect(messageLabels).toEqual(['1. order', '4. charge', '5. done']);
  });

  it('a malformed htv from a hand-edited link hides nothing it cannot read and never throws', async () => {
    for (const htv of [
      { concern: 5 },
      { concern: null },
      { concern: 'internal' },
      { concern: ['internal', 3] },
    ]) {
      const { svg } = await render(ORDER, {
        theme: 'light',
        palette: 'nord',
        viewState: { htv } as never,
      });
      const out = new win.DOMParser().parseFromString(svg, 'image/svg+xml');
      const strips = out.querySelectorAll('.hidden-strip').length;
      // Only the string in the mixed list is read.
      expect(strips).toBe(Array.isArray(htv.concern) ? 1 : 0);
    }
  });
});
