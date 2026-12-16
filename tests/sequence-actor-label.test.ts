import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';

let doc: Document;
beforeAll(() => {
  const win = new JSDOM('<!DOCTYPE html><html><body></body></html>').window;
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

function render(input: string, width?: number): SVGSVGElement {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  if (width !== undefined) {
    // The on-screen path: the layout shrinks to the pane, text does not.
    Object.defineProperty(container, 'clientWidth', { value: width });
    Object.defineProperty(container, 'clientHeight', { value: 600 });
  }
  doc.body.appendChild(container);
  renderSequenceDiagram(
    container,
    parsed,
    getPalette('slate').light,
    false,
    undefined,
    width === undefined ? { exportWidth: 1200 } : undefined
  );
  const svg = container.querySelector('svg')!;
  doc.body.removeChild(container);
  return svg as unknown as SVGSVGElement;
}

const num = (el: Element, name: string): number =>
  parseFloat(el.getAttribute(name)!);

/** The actor's drawn extents in the diagram's own coordinates. */
function actor(svg: SVGSVGElement, id: string) {
  const g = svg.querySelector(`g.participant[data-participant-id="${id}"]`)!;
  const top = parseFloat(
    /translate\([^,]+,\s*([^)]+)\)/.exec(g.getAttribute('transform')!)![1]
  );
  const text = g.querySelector('text')!;
  const tspans = Array.from(text.querySelectorAll('tspan'));
  let y = 0;
  const baselines = tspans.length
    ? tspans.map((t) => (y += parseFloat(t.getAttribute('dy')!)))
    : [num(text, 'y')];
  const feet = Math.max(
    ...Array.from(g.querySelectorAll('line')).map((l) => num(l, 'y2'))
  );
  const size = num(text, 'font-size');
  return {
    lines: baselines.length,
    feet: top + feet,
    // Cap height and descent of Inter, as shares of the font size.
    nameTop: top + baselines[0] - size * 0.73,
    nameFoot: top + baselines.at(-1)! + size * 0.2,
  };
}

function frameFeet(svg: SVGSVGElement): number[] {
  const rects = Array.from(svg.querySelectorAll('rect.group-box'));
  expect(rects.length).toBeGreaterThan(0);
  return rects.map((r) => num(r, 'y') + num(r, 'height'));
}

const GROUPED = `sequence Parley
Captain is an actor
[Revenge]
  Captain
  Quartermaster
Captain -Fetch the haul-> Quartermaster
`;

const TWO_LINES = `sequence Parley
Harbour Master General is an actor
[Port]
  Harbour Master General
  Clerk
Harbour Master General -Check the book-> Clerk
`;

const NESTED = `sequence Parley
Captain is an actor
[Port]
  Clerk
  [Office]
    Captain
    Ledger
Clerk -Ask-> Captain
Captain -Look up-> Ledger
`;

describe("an actor's name in a group (#3110)", () => {
  it.each([
    ['one line', GROUPED, 'Captain', undefined],
    ['two lines', TWO_LINES, 'Harbour Master General', undefined],
    ['nested groups', NESTED, 'Captain', undefined],
    ['a narrow pane', GROUPED, 'Captain', 200],
    ['two lines in a narrow pane', TWO_LINES, 'Harbour Master General', 200],
  ] as const)('ends above every frame foot: %s', (_, source, id, width) => {
    const svg = render(source, width);
    const a = actor(svg, id);
    for (const foot of frameFeet(svg)) expect(a.nameFoot).toBeLessThan(foot);
    expect(a.nameTop).toBeGreaterThan(a.feet);
  });

  it('wraps the long name, so the two-line cases test two lines', () => {
    expect(
      actor(render(TWO_LINES), 'Harbour Master General').lines
    ).toBeGreaterThan(1);
  });

  it('takes no more height than a diagram with no actor', () => {
    const plain = GROUPED.replace('Captain is an actor\n', '');
    expect(render(GROUPED).getAttribute('viewBox')).toBe(
      render(plain).getAttribute('viewBox')
    );
  });
});
