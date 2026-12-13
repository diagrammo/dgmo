// Fit to width (#2969): when a sequence cannot fit its column at a readable
// text size, fold participant groups — cheapest first, the fewest messages
// hidden per column saved — until it does. The checkout is the design page's
// (docs.diagrammo.app/mockups/2026-12-11-sequence-views-and-embeds/#8-fit-to-width).

import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import type { ParsedSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { groupFoldCosts, planSequenceFit } from '../src/sequence/fit-width';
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

function namesOf(parsed: ParsedSequenceDgmo, lines: number[]): string[] {
  return lines.map(
    (line) => parsed.groups.find((g) => g.lineNumber === line)!.name
  );
}

/** Render into a container `width` px wide; the SVG's fit attribute as names. */
function render(
  parsed: ParsedSequenceDgmo,
  width: number,
  options?: SequenceRenderOptions
): { folded: string[]; svg: SVGSVGElement } {
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(container, 'clientWidth', { value: width });
  doc.body.appendChild(container);
  renderSequenceDiagram(
    container,
    parsed,
    getPalette('nord').light,
    false,
    undefined,
    options
  );
  const svg = container.querySelector('svg') as SVGSVGElement;
  doc.body.removeChild(container);
  const attr = svg.getAttribute('data-fit-folded');
  const lines = attr ? attr.split(',').map(Number) : [];
  return { folded: namesOf(parsed, lines), svg };
}

/** The participant columns drawn: one `data-participant-id` box each. */
function columns(svg: SVGSVGElement): number {
  return new Set(
    [...svg.querySelectorAll('[data-participant-id]')].map((el) =>
      el.getAttribute('data-participant-id')
    )
  ).size;
}

describe('fit to width — the price of each fold', () => {
  it('prices the checkout as the design table does', () => {
    const parsed = parse(CHECKOUT);
    const costs = groupFoldCosts(parsed, new Set());
    const byName = Object.fromEntries(
      costs.map((c) => [
        c.name,
        [c.columnsSaved, c.messagesHidden, c.cost] as const,
      ])
    );
    expect(byName).toEqual({
      Money: [2, 4, 2],
      Storefront: [1, 2, 2],
      'Order Platform': [2, 5, 2.5],
    });
  });

  it('folds Money, then Storefront, then Order Platform', () => {
    const parsed = parse(CHECKOUT);
    const plan = planSequenceFit(parsed, () => false, new Set());
    expect(namesOf(parsed, plan.folded)).toEqual([
      'Money',
      'Storefront',
      'Order Platform',
    ]);
  });

  it('stops folding as soon as the diagram fits', () => {
    const parsed = parse(CHECKOUT);
    const plan = planSequenceFit(parsed, (set) => set.size >= 2, new Set());
    expect(namesOf(parsed, plan.folded)).toEqual(['Money', 'Storefront']);
    expect(plan.collapsedGroups).toEqual(
      new Set([lineOf(parsed, 'Money'), lineOf(parsed, 'Storefront')])
    );
  });

  it('breaks a tie in cost by the bigger saving, then by source order', () => {
    // A and B both hide one message per column saved; B saves two.
    const parsed = parse(`sequence Tie

[A]
  A1
  A2

[B]
  B1
  B2
  B3

[C]
  C1
  C2

A1 -a-> A2
B1 -b1-> B2
B2 -b2-> B3
C1 -c-> C2
A1 -go-> B1
B1 -go-> C1
`);
    const plan = planSequenceFit(parsed, () => false, new Set());
    expect(namesOf(parsed, plan.folded)).toEqual(['B', 'A', 'C']);
  });

  it('never folds a group of one', () => {
    const parsed = parse(`sequence Solo

[Lonely]
  Only

[Pair]
  P1
  P2

Only -x-> P1
P1 -y-> P2
`);
    const plan = planSequenceFit(parsed, () => false, new Set());
    expect(namesOf(parsed, plan.folded)).toEqual(['Pair']);
  });

  it('never folds a group the reader opened', () => {
    const parsed = parse(CHECKOUT);
    const plan = planSequenceFit(
      parsed,
      () => false,
      new Set(),
      new Set([lineOf(parsed, 'Money')])
    );
    expect(namesOf(parsed, plan.folded)).toEqual([
      'Storefront',
      'Order Platform',
    ]);
  });

  it('starts from the folds already made and never counts them', () => {
    const parsed = parse(CHECKOUT);
    const money = lineOf(parsed, 'Money');
    const plan = planSequenceFit(parsed, () => false, new Set([money]));
    expect(namesOf(parsed, plan.folded)).toEqual([
      'Storefront',
      'Order Platform',
    ]);
    expect(plan.collapsedGroups.has(money)).toBe(true);
  });

  it('prices an outer group on the columns still drawn', () => {
    // Inner is folded already: Outer's three members are two columns.
    const parsed = parse(`sequence Nested

[Outer]
  O1
  [Inner]
    I1
    I2

O1 -a-> I1
I1 -b-> I2
O1 -c-> I2
`);
    const inner = lineOf(parsed, 'Inner');
    const outer = groupFoldCosts(parsed, new Set([inner])).find(
      (c) => c.name === 'Outer'
    );
    // I1 -b-> I2 is already a self-call; a and c still cross.
    expect(outer).toMatchObject({ columnsSaved: 1, messagesHidden: 2 });
    // A group inside a folded one is never offered.
    const folded = groupFoldCosts(parsed, new Set([lineOf(parsed, 'Outer')]));
    expect(folded).toEqual([]);
  });
});

describe('fit to width — the render', () => {
  it('folds nothing in a wide column', () => {
    const parsed = parse(CHECKOUT);
    const { folded, svg } = render(parsed, 3000, { fitToWidth: true });
    expect(folded).toEqual([]);
    expect(svg.hasAttribute('data-fit-folded')).toBe(false);
    expect(columns(svg)).toBe(9);
  });

  it('folds cheapest first as the column narrows', () => {
    const parsed = parse(CHECKOUT);
    const seen: string[][] = [];
    for (let width = 1600; width >= 200; width -= 25) {
      const { folded } = render(parsed, width, { fitToWidth: true });
      if (JSON.stringify(seen.at(-1)) !== JSON.stringify(folded))
        seen.push(folded);
    }
    expect(seen).toEqual([
      [],
      ['Money'],
      ['Money', 'Storefront'],
      ['Money', 'Storefront', 'Order Platform'],
    ]);
  });

  it('draws one box per folded group and fits above the text floor', () => {
    const parsed = parse(CHECKOUT);
    let width = 1600;
    while (render(parsed, width, { fitToWidth: true }).folded.length < 2)
      width -= 25;
    const { folded, svg } = render(parsed, width, { fitToWidth: true });
    expect(folded).toEqual(['Money', 'Storefront']);
    // Shopper, Store, Orders, Inventory, DB, Money.
    expect(columns(svg)).toBe(6);
    expect(Number(svg.getAttribute('width'))).toBeLessThanOrEqual(width);
  });

  it('never folds without fitToWidth — the editor preview', () => {
    const parsed = parse(CHECKOUT);
    const { folded, svg } = render(parsed, 400);
    expect(folded).toEqual([]);
    expect(columns(svg)).toBe(9);
  });

  it('never folds in an export', () => {
    const parsed = parse(CHECKOUT);
    const { folded, svg } = render(parsed, 400, {
      fitToWidth: true,
      exportWidth: 400,
    });
    expect(folded).toEqual([]);
    expect(columns(svg)).toBe(9);
  });

  it('keeps a group the reader opened open', () => {
    const parsed = parse(CHECKOUT);
    const { folded } = render(parsed, 300, {
      fitToWidth: { keepOpen: new Set([lineOf(parsed, 'Money')]) },
    });
    expect(folded).not.toContain('Money');
    expect(folded).toEqual(['Storefront', 'Order Platform']);
  });

  it('with no groups, shrinks to the floor and folds nothing', () => {
    const parsed = parse(`sequence Flat

A -1-> B
B -2-> C
C -3-> D
D -4-> E
E -5-> F
F -6-> G
G -7-> H
H -8-> I
`);
    const { folded, svg } = render(parsed, 300, { fitToWidth: true });
    expect(folded).toEqual([]);
    expect(svg.hasAttribute('data-fit-folded')).toBe(false);
    // Below the floor the root goes fluid, as it does without fit.
    expect(svg.getAttribute('width')).toBe('100%');
  });
});
