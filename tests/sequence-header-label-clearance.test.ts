// The first message's label clears the participant row at every scale
// (diagrammo/diagrammo#3240). Labels draw at a fixed font size, but the room
// under the row used to shrink with a narrow preview's scale, so a wrapped CJK
// first label reached the bottom of the participant boxes.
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

const CJK =
  'Ünïcödé label with emoji 🚀 and CJK 支付成功后返回订单编号和收据链接并且通知用户支付成功后返回订单编号和收据链接并且通知用户';

const SOURCE = [
  'sequence CJK first',
  'User is an actor',
  'Web',
  'API',
  'PaySvc',
  'Db is a database',
  '',
  `API -${CJK}-> Db`,
  'Db -averyveryveryveryveryveryveryveryveryveryveryveryveryveryveryverylongunbrokenwordwithnospacesatall-> API',
  'User -go-> Web',
].join('\n');

/** Space kept between the row's bottom and the label's em top plus halo. */
const MIN_GAP = 8;

type Mode = { width: number; exportWidth?: number; fitToWidth?: boolean };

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

/** The bottom of the participant row: where every lifeline starts. */
const rowBottom = (svg: SVGSVGElement): number =>
  Math.max(
    ...[...svg.querySelectorAll('line.lifeline')].map((l) =>
      Number(l.getAttribute('y1'))
    )
  );

/** The first label's top: its first line's baseline less a full em and the 2px halo. */
function firstLabelTop(svg: SVGSVGElement): {
  top: number;
  lines: number;
} {
  const t = svg.querySelector('.message-label[data-step-index="0"]')!;
  const fontSize = Number(t.getAttribute('font-size'));
  const spans = [...t.querySelectorAll('tspan')];
  const ys = spans.length
    ? spans.map((s) => Number(s.getAttribute('y')))
    : [Number(t.getAttribute('y'))];
  return { top: Math.min(...ys) - fontSize - 2, lines: ys.length };
}

const MODES: [string, Mode][] = [
  ['an export at full size', { width: 1000, exportWidth: 1000 }],
  ['a preview at full size', { width: 1200 }],
  ['a narrow preview', { width: 600 }],
  ['a preview at the scale floor', { width: 300 }],
  ['a narrow preview fitted to width', { width: 500, fitToWidth: true }],
];

describe('a wrapped CJK label on the first message (#3240)', () => {
  it.each(MODES)('clears the participant row in %s', (_, mode) => {
    const svg = render(SOURCE, mode);
    const { top, lines } = firstLabelTop(svg);
    expect(lines).toBeGreaterThan(1);
    expect(top - rowBottom(svg)).toBeGreaterThanOrEqual(MIN_GAP);
  });

  it('keeps the full-size room it always had', () => {
    const svg = render(SOURCE, { width: 1000, exportWidth: 1000 });
    const t = svg.querySelector('.message-label[data-step-index="0"]')!;
    const arrowY = Number(t.getAttribute('y')) + 8;
    const { lines } = firstLabelTop(svg);
    // 50 under the row, plus 15 per extra wrapped line.
    expect(arrowY - rowBottom(svg)).toBe(50 + (lines - 1) * 15);
  });

  it('keeps the unbroken label below clear of the CJK arrow', () => {
    for (const [, mode] of MODES) {
      const svg = render(SOURCE, mode);
      const cjk = svg.querySelector('.message-label[data-step-index="0"]')!;
      const arrowY = Number(cjk.getAttribute('y')) + 8;
      const next = svg.querySelector('.message-label[data-step-index="1"]')!;
      const fontSize = Number(next.getAttribute('font-size'));
      const ys = [...next.querySelectorAll('tspan')].map((s) =>
        Number(s.getAttribute('y'))
      );
      expect(ys.length).toBeGreaterThan(1);
      expect(Math.min(...ys) - fontSize - 2 - arrowY).toBeGreaterThanOrEqual(
        MIN_GAP
      );
    }
  });
});
