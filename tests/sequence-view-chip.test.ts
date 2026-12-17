// Named views (#2966): the chip above the diagram, the view's state drawn,
// honest band counts, and the export without the chip.

import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import type { ParsedSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import {
  resolveSequenceView,
  sequenceStateAsWritten,
} from '../src/sequence/views';
import { getPalette } from '../src/palettes';

let doc: Document;
beforeAll(() => {
  const win = new JSDOM('<!DOCTYPE html><html><body></body></html>')
    .window as unknown as Window & typeof globalThis;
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

const SRC = `sequence Checkout

tag c
  Internal red
  Happy green

[Storefront]
  Web
  API
[Money]
  Payments
  Stripe

== Place order ==
Web -POST-> API | c: Happy
API -a-> Payments | c: Internal
API -b-> Payments | c: Internal
Payments -c-> Stripe | c: Internal
Stripe -d-> Payments | c: Happy
Payments -e-> API | c: Happy
API -f-> Web | c: Happy
== Confirm ==
API -g-> Web | c: Happy

view Overview
  collapse Storefront, Money
  fold Place order, Confirm
  hide c: Internal
`;

function parse(): ParsedSequenceDgmo {
  const p = parseSequenceDgmo(SRC);
  expect(p.error).toBeNull();
  return p;
}

function render(
  parsed: ParsedSequenceDgmo,
  options?: SequenceRenderOptions
): SVGSVGElement {
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(container, 'clientWidth', { value: 900 });
  doc.body.replaceChildren(container);
  renderSequenceDiagram(
    container,
    parsed,
    getPalette('nord').light,
    false,
    undefined,
    options
  );
  return container.querySelector('svg') as SVGSVGElement;
}

const chip = (svg: SVGSVGElement) =>
  svg.querySelector('.sequence-view-chip') as SVGGElement | null;
const chipText = (svg: SVGSVGElement) => chip(svg)?.textContent ?? null;

describe('the view chip', () => {
  it('opens on the view: name and Show all', () => {
    const svg = render(parse(), { view: 'Overview', onViewAction: () => {} });
    expect(chipText(svg)).toBe('Overview · Show all');
    expect(chip(svg)?.getAttribute('data-export-ignore')).toBe('true');
  });

  it('is a button first in the SVG, so it comes before the diagram in tab order', () => {
    const svg = render(parse(), { view: 'Overview', onViewAction: () => {} });
    const c = chip(svg)!;
    expect(c.getAttribute('role')).toBe('button');
    expect(c.getAttribute('tabindex')).toBe('0');
    expect(svg.firstElementChild).toBe(c);
  });

  it('Enter and a click run Show all', () => {
    const seen: string[] = [];
    const svg = render(parse(), {
      view: 'Overview',
      onViewAction: (a) => seen.push(a),
    });
    const c = chip(svg)!;
    c.dispatchEvent(
      new (
        doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent }
      ).KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    c.dispatchEvent(
      new (
        doc.defaultView as unknown as { MouseEvent: typeof MouseEvent }
      ).MouseEvent('click', { bubbles: true })
    );
    expect(seen).toEqual(['show-all', 'show-all']);
  });

  it('turns to "changed · Reset" once the reader changes a fold', () => {
    const parsed = parse();
    const state = resolveSequenceView(parsed, 'Overview').state;
    const svg = render(parsed, {
      view: 'Overview',
      onViewAction: () => {},
      collapsedSections: new Set(),
    });
    expect(state.collapsedSections.size).toBe(2);
    expect(chipText(svg)).toBe('Overview, changed · Reset');
  });

  it('Reset hands back the view; Show all hands back the diagram as written', () => {
    const parsed = parse();
    const svg = render(parsed, {
      view: 'Overview',
      onViewAction: () => {},
      collapsedSections: sequenceStateAsWritten(parsed).collapsedSections,
    });
    expect(chipText(svg)).toBe('Overview, changed · Reset');
    const again = render(parsed, {
      view: 'Overview',
      onViewAction: () => {},
      ...resolveSequenceView(parsed, 'Overview').state,
    });
    expect(chipText(again)).toBe('Overview · Show all');
  });

  it('says so when the view is gone, draws everything, and offers nothing to press', () => {
    const parsed = parse();
    const svg = render(parsed, { view: 'Gone', onViewAction: () => {} });
    expect(chipText(svg)).toBe('“Gone” not found · all shown');
    expect(chip(svg)?.getAttribute('role')).toBe('status');
    expect(
      svg.querySelectorAll('[data-section-label], .section-collapsed').length
    ).toBe(
      render(parsed).querySelectorAll(
        '[data-section-label], .section-collapsed'
      ).length
    );
  });

  it('no view option, no chip', () => {
    expect(chip(render(parse(), { onViewAction: () => {} }))).toBeNull();
  });

  it('an export draws the view and no chip', () => {
    const svg = render(parse(), {
      view: 'Overview',
      onViewAction: () => {},
      exportWidth: 900,
    });
    expect(chip(svg)).toBeNull();
    expect(svg.textContent).toContain('Place order');
  });
});

describe('what the view draws', () => {
  it('counts a folded band honestly: 4 of 7 messages', () => {
    const svg = render(parse(), { view: 'Overview', exportWidth: 900 });
    expect(svg.textContent).toContain('Place order (4 of 7 messages)');
    expect(svg.textContent).toContain('Confirm (1 message)');
  });

  it('without the view the band counts all seven', () => {
    const parsed = parse();
    const svg = render(parsed, {
      exportWidth: 900,
      collapsedSections: new Set(parsed.sections.map((s) => s.lineNumber)),
    });
    expect(svg.textContent).toContain('Place order (7 messages)');
  });

  it("a host part overrides the view: only what it leaves out is the view's", () => {
    const svg = render(parse(), {
      view: 'Overview',
      exportWidth: 900,
      collapsedSections: new Set(),
    });
    expect(svg.textContent).not.toContain('Place order (');
  });
});
