// Fit to width in the embed block (#3263): `renderDgmoBlock`'s `fit` folds
// participant groups for a narrow column and draws the chip as markup, with
// no listeners. The checkout is the design page's
// (docs.diagrammo.app/mockups/2026-12-11-sequence-views-and-embeds/#8-fit-to-width).
import { describe, it, expect } from 'vitest';
import { renderDgmoBlock, BLOCK_CSS } from '../src/embed';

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

type Fit = { width: number; keepOpen?: number[]; showAll?: boolean };

async function draw(fit?: Fit) {
  const { html } = await renderDgmoBlock(CHECKOUT, {
    colorMode: 'light',
    ...(fit && { fit }),
  });
  return html;
}

const foldedOf = (html: string): number[] => {
  const m = /data-fit-folded="([^"]*)"/.exec(html);
  return m ? m[1]!.split(',').map(Number) : [];
};

const lineOf = (name: string): number =>
  CHECKOUT.split('\n').findIndex((l) => l.trim() === `[${name}]`) + 1;

/** The widest width, from 1600 down, where fit folds exactly `count`. */
async function widthFolding(count: number): Promise<number> {
  for (let width = 1600; width >= 200; width -= 25) {
    if (foldedOf(await draw({ width })).length === count) return width;
  }
  throw new Error(`fit never folds exactly ${count}`);
}

describe('renderDgmoBlock fit (#3263)', () => {
  it('folds Money, then Storefront, and the chip reads "2 folded to fit · Show all"', async () => {
    const html = await draw({ width: await widthFolding(2) });
    expect(foldedOf(html)).toEqual([lineOf('Money'), lineOf('Storefront')]);
    expect(html).toContain('data-fit-chip="folded"');
    expect(html).toContain('data-fit-action="show-all"');
    const chip = /<g class="sequence-fit-chip"[\s\S]*?<\/g>/.exec(html)![0];
    expect(chip.replace(/<[^>]+>/g, '')).toBe('2 folded to fit · Show all');
    // Markup, not a picture-only extra: it must survive the export strip.
    expect(chip).not.toContain('data-export-ignore');
  });

  it('folds Money alone first', async () => {
    const html = await draw({ width: await widthFolding(1) });
    expect(foldedOf(html)).toEqual([lineOf('Money')]);
  });

  it('draws no chip and folds nothing when the diagram fits', async () => {
    const html = await draw({ width: 4000 });
    expect(html).not.toContain('data-fit-chip');
    expect(foldedOf(html)).toEqual([]);
  });

  it('keeps open a group the reader opened', async () => {
    const width = await widthFolding(2);
    const html = await draw({ width, keepOpen: [lineOf('Money')] });
    expect(foldedOf(html)).not.toContain(lineOf('Money'));
  });

  it('Show all draws full size in the frame, and the chip reads "Full width · Fit again"', async () => {
    const html = await draw({ width: await widthFolding(2), showAll: true });
    expect(foldedOf(html)).toEqual([]);
    expect(html).toContain('data-fit-chip="full-width"');
    expect(html).toContain('data-fit-action="fit-again"');
    expect(html).toContain('data-fit-show-all');
    expect(html).toMatch(/<svg[^>]*style="[^"]*min-width:\d+/);
    expect(html).toContain('dgmo-fit-frame');
  });

  it('without fit the output is unchanged: no fit markup, no frame class', async () => {
    const html = await draw();
    expect(html).not.toMatch(/data-fit|dgmo-fit-frame/);
  });

  it('BLOCK_CSS scrolls the frame sideways', () => {
    expect(BLOCK_CSS).toMatch(/\.dgmo-fit-frame\s*\{\s*overflow-x:\s*auto/);
  });
});
