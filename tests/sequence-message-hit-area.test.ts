// appendMessageHitArea — the clickable rect behind every message arrow.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import * as d3Selection from 'd3-selection';
import { appendMessageHitArea } from '../src/sequence/renderer';

let svg: d3Selection.Selection<SVGSVGElement, unknown, null, undefined>;
beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  Object.defineProperty(globalThis, 'document', {
    value: dom.window.document,
    configurable: true,
  });
});

function fresh() {
  svg = d3Selection
    .select(document.body)
    .append('svg') as unknown as typeof svg;
  return svg;
}

const box = { x: 10, y: 20, width: 30, height: 40 };

describe('appendMessageHitArea', () => {
  it('writes geometry, line, message and step attributes', () => {
    const s = fresh();
    appendMessageHitArea(s, box, 7, 2, 5, undefined, undefined);
    const r = s.select('rect').node() as unknown as Element;
    expect(r.getAttribute('class')).toBe('message-hit-area');
    expect(r.getAttribute('fill')).toBe('transparent');
    expect(['x', 'y', 'width', 'height'].map((a) => r.getAttribute(a))).toEqual(
      ['10', '20', '30', '40']
    );
    expect(r.getAttribute('data-line-number')).toBe('7');
    expect(r.getAttribute('data-msg-index')).toBe('2');
    expect(r.getAttribute('data-step-index')).toBe('5');
    expect(r.getAttributeNames().some((n) => n.startsWith('data-tag-'))).toBe(
      false
    );
  });

  it('adds a lowercased data-tag attribute when key and value are set', () => {
    const s = fresh();
    appendMessageHitArea(s, box, 1, 0, 0, 'change', 'Added');
    const r = s.select('rect').node() as unknown as Element;
    expect(r.getAttribute('data-tag-change')).toBe('added');
  });

  it('omits the tag attribute when the value is missing', () => {
    const s = fresh();
    appendMessageHitArea(s, box, 1, 0, 0, 'change', undefined);
    const r = s.select('rect').node() as unknown as Element;
    expect(r.hasAttribute('data-tag-change')).toBe(false);
  });
});
