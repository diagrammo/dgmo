// Fit to width, slice 2 (#2969): the fit part of the one chip above the
// diagram ("N folded to fit · Show all" / "Full width · Fit again"), a tap on
// a group fit folded that opens it and keeps it open, and a long label that
// wraps onto two lines before any group folds. The checkout is the design
// page's (docs.diagrammo.app/mockups/2026-12-11-sequence-views-and-embeds/#8-fit-to-width).

import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import type { ParsedSequenceDgmo } from '../src/sequence/parser';
import {
  layoutSequence,
  renderSequenceDiagram,
} from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { planSequenceFit } from '../src/sequence/fit-width';
import { getPalette } from '../src/palettes';

let doc: Document;
let win: Window & typeof globalThis;
beforeAll(() => {
  win = new JSDOM('<!DOCTYPE html><html><body></body></html>')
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

const CHECKOUT = `sequence Checkout

Shopper is an actor

[Storefront]
  Web
  API

[Order Platform]
  Orders
  Inventory
  DB is a database

[Money]
  Payments
  Fraud
  Stripe

== Place order ==
Shopper -Checkout (card details)-> Web
Web -POST /orders-> API
API -createOrder(cart)-> Orders
Orders -reserve(skus)-> Inventory
Inventory -SELECT FOR UPDATE-> DB
DB -rows-> Inventory
Inventory -reserved-> Orders

== Take payment ==
Orders -charge(amount, token)-> Payments
Payments -score(order)-> Fraud
Fraud -0.12-> Payments
if score below 0.8
  Payments -PaymentIntent.create-> Stripe
  Stripe -succeeded-> Payments
  Payments -charge_id-> Orders
else
  Payments -declined (fraud)-> Orders
  Orders -release(skus)-> Inventory

== Confirm ==
Orders ~OrderPlaced~> API
API -201 Created-> Web
Web -Thank-you page-> Shopper
`;

/** Two groups and one long self-call on the last column: its label hangs
 *  right of the loop and is what makes the diagram too wide. */
const LONG_LABEL = `sequence Long

[Front]
  Web
  API

[Back]
  Orders
  DB

Web -order-> API
API -create-> Orders
Orders -insert-> DB
DB -re-index every order row after the insert-> DB
DB -ok-> Orders
`;

type FitChange = { keepOpen: Set<number>; showAll: boolean };

function parse(source: string): ParsedSequenceDgmo {
  const parsed = parseSequenceDgmo(source);
  expect(parsed.error).toBeNull();
  return parsed;
}

function lineOf(parsed: ParsedSequenceDgmo, name: string): number {
  const group = parsed.groups.find((g) => g.name === name);
  if (!group) throw new Error(`no group ${name}`);
  return group.lineNumber;
}

/** Render into a container `width` px wide, still attached, so clicks run. */
function render(
  parsed: ParsedSequenceDgmo,
  width: number,
  options?: SequenceRenderOptions
): SVGSVGElement {
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(container, 'clientWidth', { value: width });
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

/** The chip's words, or null when there is none. */
function chipText(svg: SVGSVGElement): string | null {
  return svg.querySelector('.sequence-fit-chip text')?.textContent ?? null;
}

function folded(svg: SVGSVGElement): number[] {
  const attr = svg.getAttribute('data-fit-folded');
  return attr ? attr.split(',').map(Number) : [];
}

function click(el: Element): void {
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
}

/** The narrowest width, from 1600 down, where fit folds `count` groups. */
function widthFolding(parsed: ParsedSequenceDgmo, count: number): number {
  for (let width = 1600; width >= 200; width -= 25) {
    if (folded(render(parsed, width, { fitToWidth: true })).length >= count)
      return width;
  }
  throw new Error(`fit never folds ${count}`);
}

describe('fit to width — the chip', () => {
  it('reads "2 folded to fit · Show all" when Money and Storefront fold', () => {
    const parsed = parse(CHECKOUT);
    const width = widthFolding(parsed, 2);
    const svg = render(parsed, width, {
      fitToWidth: true,
      onFitChange: () => {},
    });
    expect(folded(svg)).toEqual([
      lineOf(parsed, 'Money'),
      lineOf(parsed, 'Storefront'),
    ]);
    expect(chipText(svg)).toBe('2 folded to fit · Show all');
    const chip = svg.querySelector('.sequence-fit-chip')!;
    expect(chip.getAttribute('data-export-ignore')).toBe('true');
    expect(chip.getAttribute('role')).toBe('button');
    expect(chip.getAttribute('aria-label')).toBe('2 folded to fit. Show all');
  });

  it('counts one fold as "1 folded to fit"', () => {
    const parsed = parse(CHECKOUT);
    const svg = render(parsed, widthFolding(parsed, 1), {
      fitToWidth: true,
      onFitChange: () => {},
    });
    expect(folded(svg)).toEqual([lineOf(parsed, 'Money')]);
    expect(chipText(svg)).toBe('1 folded to fit · Show all');
  });

  it('draws no chip in a wide column, where nothing folds', () => {
    const parsed = parse(CHECKOUT);
    const svg = render(parsed, 3000, {
      fitToWidth: true,
      onFitChange: () => {},
    });
    expect(folded(svg)).toEqual([]);
    expect(chipText(svg)).toBeNull();
    expect(svg.getAttribute('viewBox')!.split(' ')[1]).toBe('0');
  });

  it('draws no chip for a host that cannot redraw, nor in an export', () => {
    const parsed = parse(CHECKOUT);
    const width = widthFolding(parsed, 2);
    expect(chipText(render(parsed, width, { fitToWidth: true }))).toBeNull();
    const exported = render(parsed, width, {
      fitToWidth: true,
      onFitChange: () => {},
      exportWidth: 1200,
    });
    expect(chipText(exported)).toBeNull();
    expect(exported.querySelector('[data-fit-folded-group]')).toBeNull();
  });

  it('sits in a row above the drawing and moves nothing drawn', () => {
    const parsed = parse(CHECKOUT);
    const width = widthFolding(parsed, 2);
    const bare = render(parsed, width, { fitToWidth: true });
    const bareBox = bare.getAttribute('viewBox')!.split(' ').map(Number);
    const bareParticipants = [...bare.querySelectorAll('.participant')].map(
      (p) => p.getAttribute('transform')
    );
    const withChip = render(parsed, width, {
      fitToWidth: true,
      onFitChange: () => {},
    });
    const box = withChip.getAttribute('viewBox')!.split(' ').map(Number);
    expect(box[1]).toBeLessThan(0);
    expect(box[3]! - bareBox[3]!).toBe(-box[1]!);
    expect(box[2]).toBe(bareBox[2]);
    expect(
      [...withChip.querySelectorAll('.participant')].map((p) =>
        p.getAttribute('transform')
      )
    ).toEqual(bareParticipants);
    const pill = withChip.querySelector('.sequence-fit-chip rect')!;
    const pillBottom =
      Number(pill.getAttribute('y')) + Number(pill.getAttribute('height'));
    expect(pillBottom).toBeLessThanOrEqual(0);
    expect(Number(pill.getAttribute('y'))).toBeGreaterThanOrEqual(box[1]!);
  });

  it('Show all asks for full width, keeping the groups the reader opened', () => {
    const parsed = parse(CHECKOUT);
    const width = widthFolding(parsed, 2);
    const opened = new Set([lineOf(parsed, 'Order Platform')]);
    const calls: FitChange[] = [];
    const svg = render(parsed, width, {
      fitToWidth: { keepOpen: opened },
      onFitChange: (fit) => calls.push(fit),
    });
    click(svg.querySelector('.sequence-fit-chip')!);
    expect(calls).toEqual([{ keepOpen: opened, showAll: true }]);
  });

  it('Enter on the chip acts as a click', () => {
    const parsed = parse(CHECKOUT);
    const calls: FitChange[] = [];
    const svg = render(parsed, widthFolding(parsed, 2), {
      fitToWidth: true,
      onFitChange: (fit) => calls.push(fit),
    });
    const chip = svg.querySelector('.sequence-fit-chip')!;
    expect(chip.getAttribute('tabindex')).toBe('0');
    chip.dispatchEvent(
      new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    expect(calls).toEqual([{ keepOpen: new Set(), showAll: true }]);
  });

  it('under Show all draws everything at full size, and the chip reads "Full width · Fit again"', () => {
    const parsed = parse(CHECKOUT);
    const width = widthFolding(parsed, 2);
    const calls: FitChange[] = [];
    const svg = render(parsed, width, {
      fitToWidth: { showAll: true },
      onFitChange: (fit) => calls.push(fit),
    });
    expect(folded(svg)).toEqual([]);
    expect(svg.querySelectorAll('.collapsed-group-box')).toHaveLength(0);
    // Full size: as wide as an export, wider than the column, never fluid.
    const full = render(parsed, width, { exportWidth: 1 });
    expect(Number(svg.getAttribute('width'))).toBe(
      Number(full.getAttribute('width'))
    );
    expect(Number(svg.getAttribute('width'))).toBeGreaterThan(width);
    expect(chipText(svg)).toBe('Full width · Fit again');
    expect(
      svg.querySelector('.sequence-fit-chip')!.getAttribute('data-fit-chip')
    ).toBe('full-width');
    click(svg.querySelector('.sequence-fit-chip')!);
    expect(calls).toEqual([{ keepOpen: new Set(), showAll: false }]);
  });
});

describe('fit to width — a tap on a group fit folded', () => {
  it('opens it: its line joins keepOpen', () => {
    const parsed = parse(CHECKOUT);
    const money = lineOf(parsed, 'Money');
    const calls: FitChange[] = [];
    const svg = render(parsed, widthFolding(parsed, 2), {
      fitToWidth: true,
      onFitChange: (fit) => calls.push(fit),
    });
    const box = svg.querySelector(`.participant[data-group-line="${money}"]`)!;
    expect(box.hasAttribute('data-fit-folded-group')).toBe(true);
    // The tap stops here: the host's own group toggle would fold it again.
    let reachedHost = false;
    svg.addEventListener('click', () => (reachedHost = true));
    click(box);
    expect(calls).toEqual([{ keepOpen: new Set([money]), showAll: false }]);
    expect(reachedHost).toBe(false);
  });

  it('then stays open, and the chip counts what is still folded', () => {
    const parsed = parse(CHECKOUT);
    const money = lineOf(parsed, 'Money');
    const width = widthFolding(parsed, 2);
    const svg = render(parsed, width, {
      fitToWidth: { keepOpen: new Set([money]) },
      onFitChange: () => {},
    });
    expect(folded(svg)).not.toContain(money);
    expect(
      svg.querySelector(`.participant[data-group-line="${money}"]`)
    ).toBeNull();
    expect(chipText(svg)).toBe(
      `${folded(svg).length} folded to fit · Show all`
    );
  });

  it('leaves a group the author folded to the host', () => {
    const parsed = parse(CHECKOUT.replace('[Money]', '[Money] collapsed'));
    const money = lineOf(parsed, 'Money');
    const svg = render(parsed, 3000, {
      fitToWidth: true,
      onFitChange: () => {},
    });
    const box = svg.querySelector(`.participant[data-group-line="${money}"]`);
    expect(box).not.toBeNull();
    expect(box!.hasAttribute('data-fit-folded-group')).toBe(false);
  });

  it('never folds a group that holds one the reader opened', () => {
    const parsed = parse(`sequence Nested

[Outer]
  O1
  [Inner]
    I1
    I2
  O2

O1 -a-> I1
I1 -b-> I2
I2 -c-> O2
`);
    const outer = lineOf(parsed, 'Outer');
    const inner = lineOf(parsed, 'Inner');
    const plan = planSequenceFit(
      parsed,
      () => false,
      new Set(),
      new Set([inner])
    );
    expect(plan.folded).not.toContain(outer);
    expect(plan.folded).not.toContain(inner);
  });
});

describe('fit to width — a long label wraps before a group folds', () => {
  const idx = (parsed: ParsedSequenceDgmo, width: number) => {
    const layout = layoutSequence(parsed, width, { fitToWidth: true })!;
    const i = layout.stepLabels.findIndex((l) => l.startsWith('re-index'));
    return { layout, lines: layout.stepLabelLines[i]!.lines };
  };

  it('wraps the label onto two lines and folds nothing', () => {
    const parsed = parse(LONG_LABEL);
    const width = 560;
    // Too wide as it is: the plain layout shrinks below the text floor.
    expect(layoutSequence(parsed, width, {})!.ctx.isBelowFloor).toBe(true);
    const { layout, lines } = idx(parsed, width);
    expect(layout.fitFolded).toEqual([]);
    expect(lines).toHaveLength(2);
    expect(lines.join(' ')).toBe('re-index every order row after the insert');
    expect(layout.ctx.isBelowFloor).toBe(false);
    expect(layout.svgWidth).toBeLessThanOrEqual(width);
  });

  it('keeps the label on one line where the diagram fits as it is', () => {
    const parsed = parse(LONG_LABEL);
    const { layout, lines } = idx(parsed, 1200);
    expect(layout.fitFolded).toEqual([]);
    expect(lines).toEqual(['re-index every order row after the insert']);
  });

  it('folds a group only once the wrap is not enough, and keeps the wrap', () => {
    const parsed = parse(LONG_LABEL);
    const { layout, lines } = idx(parsed, 450);
    expect(layout.fitFolded).toEqual([lineOf(parsed, 'Front')]);
    expect(lines).toHaveLength(2);
  });

  it('never wraps without fitToWidth — the editor preview', () => {
    const parsed = parse(LONG_LABEL);
    const layout = layoutSequence(parsed, 560, {})!;
    const i = layout.stepLabels.findIndex((l) => l.startsWith('re-index'));
    expect(layout.stepLabelLines[i]!.lines).toHaveLength(1);
  });

  it('never breaks a one-word label mid-word', () => {
    const parsed = parse(
      LONG_LABEL.replace(
        're-index every order row after the insert',
        'reindexEveryOrderRowAfterTheInsertNow'
      )
    );
    const layout = layoutSequence(parsed, 560, { fitToWidth: true })!;
    const i = layout.stepLabels.findIndex((l) => l.startsWith('reindex'));
    expect(layout.stepLabelLines[i]!.lines).toEqual([
      'reindexEveryOrderRowAfterTheInsertNow',
    ]);
  });
});
