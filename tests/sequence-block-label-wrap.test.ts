// A block's label and the first message label inside it never share a band
// (diagrammo/diagrammo#3237). The block label wraps like a message label — to
// its frame's width, at most 3 lines, then `…` with the full text in a
// `<title>` — and the room above the block's first call grows by its extra
// lines. A wrapped first message label used to reach up over the block label.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';

let doc: Document;
beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  doc = win.document;
  for (const [k, v] of Object.entries({
    document: doc,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  })) {
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
  }
});

const LONG_IF =
  'the label on this if line is also very long and descriptive about the exact condition under which this branch happens in production';
const LONG_MSG =
  'inside the if a long long long long long long long long long long long long long long long long long label here';

const HEAD = ['sequence Block labels', 'User is an actor', 'Web', 'API', ''];

const SOURCES: Record<string, string> = {
  'a block at depth 1': [
    ...HEAD,
    'User -start-> Web',
    `if ${LONG_IF}`,
    `  API -${LONG_MSG}-> Web`,
    'Web -done-> User',
  ].join('\n'),
  'a nested leading block': [
    ...HEAD,
    'User -start-> Web',
    'loop retry with a very long loop label that goes past the edge of the frame and on',
    `  if ${LONG_IF}`,
    `    API -${LONG_MSG}-> Web`,
    'Web -done-> User',
  ].join('\n'),
  'an else if branch': [
    ...HEAD,
    'User -start-> Web',
    'if short',
    '  API -s-> Web',
    `else if ${LONG_IF}`,
    `  API -${LONG_MSG}-> Web`,
    'Web -done-> User',
  ].join('\n'),
  // The owner's pressure file, 2026-12-19 (Diagrammo → Pressure tests).
  'the pressure-11 source': [
    'sequence Long labels, newlines, self-calls',
    'autonumber',
    'User is an actor',
    'Web',
    'API',
    'PaySvc',
    'Db is a database',
    '',
    'User -a short one-- then a really long human sentence that keeps going and going to describe everything the user does while filling in the form including the address and the coupon code and the gift message and the delivery notes and more-> Web',
    'Web -POST /api/v2/checkout/sessions with idempotency header and the full cart payload including line items, discounts and shipping options for review-> API',
    'API -validate\\nthen normalise\\nthen enrich-> API',
    'API -Ünïcödé label with emoji 🚀 and CJK 支付成功后返回订单编号和收据链接并且通知用户-> Db',
    'Db -averyveryveryveryveryveryveryveryveryveryveryveryveryveryveryverylongunbrokenwordwithnospacesatalltoseeifitclips-> API',
    `if ${LONG_IF}`,
    `  API -${LONG_MSG}-> Web`,
    '  Web -self long long long long long long long long long long long long long long long long long long long long long long long long self-> Web',
    'else if short',
    '  API -s-> Web',
    'else collapsed',
    '  API -hidden long long long long long long long long long long long long long long long long long long long label-> Web',
    'loop retry with a very long loop label that goes past the edge of the frame collapsed',
    '  Web -r-> API',
    '  API -r-> API',
    'Web -final\\nline two is a bit longer than line one is-> User',
  ].join('\n'),
};

type Mode = { width: number; exportWidth?: number; fitToWidth?: boolean };
const MODES: [string, Mode][] = [
  ['an export at full size', { width: 1000, exportWidth: 1000 }],
  ['a preview at full size', { width: 1200 }],
  ['a narrow preview', { width: 600 }],
  ['a preview at the scale floor', { width: 300 }],
  ['a narrow preview fitted to width', { width: 500, fitToWidth: true }],
];

function render(source: string, mode: Mode): SVGSVGElement {
  const c = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(c, 'clientWidth', { value: mode.width });
  doc.body.appendChild(c);
  renderSequenceDiagram(
    c,
    parseSequenceDgmo(source),
    getPalette('nord').light,
    false,
    undefined,
    {
      ...(mode.exportWidth && { exportWidth: mode.exportWidth }),
      ...(mode.fitToWidth && { fitToWidth: true }),
    }
  );
  return c.querySelector('svg')!;
}

/** A `<text>`'s line baselines, top down. */
const baselines = (t: Element): number[] => {
  const spans = [...t.querySelectorAll('tspan')];
  return spans.length
    ? spans.map((s) => Number(s.getAttribute('y')))
    : [Number(t.getAttribute('y'))];
};

/** Below a baseline: descenders, and slack for the halo of the label below. */
const DESCENT = 4;

/** The block label that starts with `head`, and the message label after it. */
function pair(svg: SVGSVGElement, head: string, msg: string) {
  const block = [...svg.querySelectorAll('text.block-label')].find((t) =>
    (t.textContent ?? '').startsWith(head)
  )!;
  const label = [...svg.querySelectorAll('.message-label')].find((t) =>
    (t.textContent ?? '').includes(msg.slice(0, 20))
  )!;
  expect(block).toBeTruthy();
  expect(label).toBeTruthy();
  const blockYs = baselines(block);
  const msgYs = baselines(label);
  const msgFont = Number(label.getAttribute('font-size'));
  return {
    block,
    blockLines: blockYs.length,
    blockBottom: Math.max(...blockYs) + DESCENT,
    // A full em above the first baseline, and the 2px halo.
    msgTop: Math.min(...msgYs) - msgFont - 2,
    msgLines: msgYs.length,
  };
}

const HEADS: Record<string, string> = {
  'a block at depth 1': 'if the label',
  'a nested leading block': 'if the label',
  'an else if branch': 'else if the label',
  'the pressure-11 source': 'if the label',
};

describe('a long block label above a long wrapped message label (#3237)', () => {
  for (const [name, source] of Object.entries(SOURCES)) {
    it.each(MODES)(`${name}: no overlap in %s`, (_, mode) => {
      const svg = render(source, mode);
      const p = pair(svg, HEADS[name]!, LONG_MSG);
      expect(p.blockLines).toBeGreaterThan(1);
      expect(p.msgLines).toBeGreaterThan(1);
      expect(p.msgTop).toBeGreaterThanOrEqual(p.blockBottom);
    });
  }

  it.each(MODES)(
    'the outer label of a nested leading block clears the inner frame in %s',
    (_, mode) => {
      const svg = render(SOURCES['a nested leading block']!, mode);
      const outer = [...svg.querySelectorAll('text.block-label')].find((t) =>
        (t.textContent ?? '').startsWith('loop')
      )!;
      const frames = [...svg.querySelectorAll('rect.block-frame')].map((r) =>
        Number(r.getAttribute('y'))
      );
      expect(frames).toHaveLength(2);
      const [outerTop, innerTop] = frames as [number, number];
      const ys = baselines(outer);
      expect(Math.min(...ys) - 11).toBeGreaterThanOrEqual(outerTop);
      expect(Math.max(...ys) + DESCENT).toBeLessThanOrEqual(innerTop);
    }
  );

  it('keeps a block label within its frame, cut at 3 lines with a title', () => {
    const svg = render(SOURCES['a block at depth 1']!, {
      width: 1000,
      exportWidth: 1000,
    });
    const label = [...svg.querySelectorAll('text.block-label')].find((t) =>
      (t.textContent ?? '').startsWith('if')
    )!;
    const frame = svg.querySelector('rect.block-frame')!;
    const top = Number(frame.getAttribute('y'));
    const ys = baselines(label);
    expect(ys.length).toBeLessThanOrEqual(3);
    expect(Math.min(...ys) - 11).toBeGreaterThanOrEqual(top);
    // Wrapped, so the frame's text is the full label only via the title.
    const title = label.querySelector('title');
    if (title) {
      expect(title.textContent).toBe(`if ${LONG_IF}`);
      expect(ys).toHaveLength(3);
      expect(label.querySelector('tspan:last-of-type')!.textContent).toMatch(
        /…$/
      );
    }
  });

  it('keeps a short block label on one line, where it always was', () => {
    const svg = render([...HEAD, 'if short', '  API -s-> Web'].join('\n'), {
      width: 1000,
      exportWidth: 1000,
    });
    const label = svg.querySelector('text.block-label')!;
    expect(label.querySelectorAll('tspan')).toHaveLength(0);
    const frame = svg.querySelector('rect.block-frame')!;
    const msg = svg.querySelector('.message-label')!;
    const arrowY = Number(msg.getAttribute('y')) + 8;
    // Frame 42 above the arrow, label baseline 14 below the frame's top.
    expect(arrowY - Number(frame.getAttribute('y'))).toBe(42);
    expect(
      Number(label.getAttribute('y')) - Number(frame.getAttribute('y'))
    ).toBe(14);
  });
});
