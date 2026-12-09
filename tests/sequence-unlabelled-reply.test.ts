import { beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { getPalette } from '../src/palettes';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';

let doc: Document;

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  doc = win.document;
  Object.defineProperty(globalThis, 'document', {
    value: doc,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: win,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: win.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'HTMLElement', {
    value: win.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'SVGElement', {
    value: win.SVGElement,
    configurable: true,
  });
});

function returnArrows(input: string): Element[] {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  renderSequenceDiagram(
    container,
    parsed,
    getPalette('nord').light,
    false,
    undefined,
    { exportWidth: 800 }
  );
  return Array.from(container.querySelectorAll('line.return-arrow'));
}

// #2843: a reply the author writes draws even with no label.
describe('sequence unlabelled reply', () => {
  it('draws an unlabelled reply as a dashed return arrow', () => {
    const arrows = returnArrows('sequence\nA -> B\nB -> A');
    expect(arrows).toHaveLength(1);
    expect(arrows[0]!.getAttribute('data-from')).toBe('B');
    expect(arrows[0]!.getAttribute('data-to')).toBe('A');
    expect(arrows[0]!.getAttribute('stroke-dasharray')).toBeTruthy();
  });

  it('draws unlabelled replies inside if and loop blocks', () => {
    const src = [
      'sequence T',
      'A',
      'B',
      'C',
      'A -> B',
      'if x',
      '  B -> C',
      '  C -> B',
      'loop y',
      '  B -call-> C',
      '  C -> B',
    ].join('\n');
    const lines = returnArrows(src).map((a) =>
      a.getAttribute('data-msg-index')
    );
    expect(lines).toEqual(['2', '4']);
  });

  it('still draws no arrow for an inferred return', () => {
    expect(returnArrows('sequence\nA -> B\nB -> C')).toHaveLength(0);
  });

  it('still hides an unlabelled reply inside a collapsed group', () => {
    const src = [
      'sequence',
      '[Back] collapsed',
      '  B',
      '  C',
      'A -> B',
      'B -> C',
      'C -> B',
    ].join('\n');
    expect(returnArrows(src)).toHaveLength(0);
  });
});
