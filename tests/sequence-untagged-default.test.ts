// Untagged messages are drawn in the default value's colour, and a reply the
// author wrote with no tag of its own wears its call's (#2962). Hiding by tag
// value was removed from sequence (#3234); the colouring stays.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';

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

function preview(
  input: string,
  options: SequenceRenderOptions = {}
): { svg: SVGSVGElement } {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const host = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(host, 'clientWidth', { value: 800 });
  doc.body.appendChild(host);
  renderSequenceDiagram(host, parsed, palette, false, undefined, options);
  return { svg: host.querySelector('svg')! };
}

describe('#2962 untagged messages wear the default value', () => {
  const stroke = (svg: Element, line: number): string | null =>
    svg
      .querySelector(`.message-arrow[data-line-number="${line}"]`)
      ?.getAttribute('stroke') ?? null;

  it('an untagged call is drawn in the first value colour, and carries it', () => {
    const src = [
      'sequence',
      'tag Outcome',
      '  Happy green',
      '  Failure red',
      'A -pay-> B',
      'B -fail-> C outcome: Failure',
    ].join('\n');
    const { svg } = preview(src, { activeTagGroup: 'Outcome' });
    const happy = svg.querySelector('[data-legend-entry="happy"] circle')!;
    expect(stroke(svg, 5)).toBe(happy.getAttribute('fill'));
    expect(
      svg
        .querySelector('.message-arrow[data-line-number="5"]')!
        .getAttribute('data-tag-outcome')
        ?.toLowerCase()
    ).toBe('happy');
  });

  it('a reply with no tag of its own wears its call colour', () => {
    const src = [
      'sequence',
      'tag Outcome',
      '  Happy green',
      '  Failure red',
      'A -check-> B outcome: Failure',
      'B -no-> A',
    ].join('\n');
    const { svg } = preview(src, { activeTagGroup: 'Outcome' });
    const failure = svg.querySelector('[data-legend-entry="failure"] circle')!;
    const reply = svg.querySelector('.return-arrow[data-line-number="6"]');
    expect(reply?.getAttribute('stroke')).toBe(failure.getAttribute('fill'));
  });
});

describe('#3234 sequence never hides by tag value', () => {
  it('a Snapshot link carrying htv draws every message and no strip', async () => {
    const src = [
      'sequence',
      'tag Concern',
      '  Public green',
      '  Internal gray',
      'A -order-> B concern: Public',
      'B -score-> C concern: Internal',
    ].join('\n');
    const { svg } = await render(src, {
      theme: 'light',
      palette: 'nord',
      viewState: { htv: { concern: ['internal'] }, tag: 'Concern' } as never,
    });
    const d = new win.DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(d.querySelectorAll('.hidden-strip')).toHaveLength(0);
    expect(d.querySelector('[data-legend-hidden="true"]')).toBeNull();
    expect(d.querySelectorAll('.message-arrow')).toHaveLength(2);
  });
});
