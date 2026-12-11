// A long message label wraps to its arrow's span, ends in `…` after three
// lines, and keeps its full text in a `<title>` (diagrammo/diagrammo#2977).
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import {
  layoutSequence,
  renderSequenceDiagram,
} from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { measureText } from '../src/utils/text-measure';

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

const LONG =
  'Lorem ipsum is banned so here is a label of real words that goes on for a very long time indeed, much longer than any lifeline gap could ever hold, because people paste log lines into labels and then wonder';

const HOSTILE = [
  'sequence Hostile labels',
  'Client -places order-> Order Service',
  `Order Service -${LONG}-> API Gateway`,
  'API Gateway -ok-> Order Service',
  'Order Service -> Client',
].join('\n');

/** The widest a label may draw: the arrow's span, or 300px if wider. */
const MIN_WRAP = 300;

function render(source: string, exportWidth = 800): SVGSVGElement {
  const c = doc.createElement('div') as unknown as HTMLDivElement;
  doc.body.appendChild(c);
  renderSequenceDiagram(
    c,
    parseSequenceDgmo(source),
    getPalette('nord').light,
    false,
    undefined,
    { exportWidth }
  );
  return c.querySelector('svg')!;
}

/** The drawn lines of the label on source line `ln`. */
function labelLines(svg: SVGSVGElement, ln: number): string[] {
  const t = svg.querySelector(`.message-label[data-line-number="${ln}"]`)!;
  const spans = [...t.querySelectorAll('tspan')];
  return spans.length > 0
    ? spans.map((s) => s.textContent ?? '')
    : [t.textContent ?? ''];
}

describe('a long message label (#2977)', () => {
  it('wraps to three lines, the last ending in …', () => {
    const lines = labelLines(render(HOSTILE), 3);
    expect(lines).toHaveLength(3);
    expect(lines[2]!.endsWith('…')).toBe(true);
    expect(lines[0]!.startsWith('Lorem ipsum')).toBe(true);
  });

  it('keeps every line within its bound', () => {
    const laid = layoutSequence(parseSequenceDgmo(HOSTILE), 800)!;
    let checked = 0;
    laid.renderSteps.forEach((step, i) => {
      if (step.from === step.to) return;
      const span = Math.abs(
        laid.participantX.get(step.to)! - laid.participantX.get(step.from)!
      );
      const bound = Math.max(MIN_WRAP, span);
      const fontSize = step.type === 'call' ? 12 : 11;
      for (const line of laid.stepLabelLines[i]!.lines) {
        expect(measureText(line, fontSize)).toBeLessThanOrEqual(bound);
        checked++;
      }
    });
    expect(checked).toBeGreaterThanOrEqual(5);
  });

  it('no longer widens the canvas past the export width', () => {
    const svg = render(HOSTILE, 800);
    expect(svg.getAttribute('viewBox')).toBe(
      `0 0 800 ${svg.getAttribute('viewBox')!.split(' ')[3]}`
    );
  });

  it('carries the full text in a <title>', () => {
    const svg = render(HOSTILE);
    const t = svg.querySelector('.message-label[data-line-number="3"]')!;
    expect(t.querySelector('title')?.textContent).toBe(LONG);
  });

  it('stacks the lines upward so the last sits on the arrow', () => {
    const svg = render(HOSTILE);
    const t = svg.querySelector('.message-label[data-line-number="3"]')!;
    const ys = [...t.querySelectorAll('tspan')].map((s) =>
      Number(s.getAttribute('y'))
    );
    expect(ys[2]).toBe(Number(t.getAttribute('y')));
    expect(ys[1]! - ys[0]!).toBe(15);
    expect(ys[2]! - ys[1]!).toBe(15);
  });

  it('moves the row down by the extra lines, so the label clears the row above', () => {
    const short = layoutSequence(
      parseSequenceDgmo(HOSTILE.replace(LONG, 'short')),
      800
    )!;
    const long = layoutSequence(parseSequenceDgmo(HOSTILE), 800)!;
    const gap = (l: typeof long) => l.stepYPositions[1]! - l.stepYPositions[0]!;
    expect(gap(long) - gap(short)).toBe(2 * 15);
  });

  it('breaks a line at an author-typed \\n', () => {
    const svg = render(
      ['sequence', 'A -first line\\nsecond line-> B'].join('\n')
    );
    expect(labelLines(svg, 2)).toEqual(['first line', 'second line']);
    const t = svg.querySelector('.message-label[data-line-number="2"]')!;
    expect(t.querySelector('title')).toBeNull();
  });

  it('breaks one unbroken token (a pasted ID) inside its bound', () => {
    const id = 'x'.repeat(120);
    const laid = layoutSequence(
      parseSequenceDgmo(['sequence', `A -${id}-> B`].join('\n')),
      800
    )!;
    const { lines } = laid.stepLabelLines[0]!;
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(measureText(line, 12)).toBeLessThanOrEqual(MIN_WRAP);
    }
  });

  it('wraps a self-call label downward beside its loop', () => {
    const svg = render(
      ['sequence', `A -${LONG}-> A`, 'A -next-> B'].join('\n')
    );
    const t = svg.querySelector('.message-label[data-line-number="2"]')!;
    const ys = [...t.querySelectorAll('tspan')].map((s) =>
      Number(s.getAttribute('y'))
    );
    expect(ys).toHaveLength(3);
    expect(ys[0]).toBe(Number(t.getAttribute('y')));
    // The next row starts below the last line.
    const next = svg.querySelector('.message-label[data-line-number="3"]')!;
    expect(Number(next.getAttribute('y')) - 12).toBeGreaterThan(ys[2]!);
  });

  it('leaves a label that fits as one plain line', () => {
    const svg = render(['sequence', 'A -login-> B'].join('\n'));
    const t = svg.querySelector('.message-label[data-line-number="2"]')!;
    expect(t.querySelectorAll('tspan, title')).toHaveLength(0);
    expect(t.textContent).toBe('login');
  });
});
