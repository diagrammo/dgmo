// Prose deep links (#2968, slice 1): the embed block's `anchorId` gives each
// numbered message of a sequence diagram an HTML anchor `<anchorId>-<n>`, from
// the number `autonumber` draws, placed so a link scrolls to it with no script
// in either colour mode.
import { describe, it, expect } from 'vitest';
import { renderDgmoBlock } from '../src/embed';

const CHECKOUT = `sequence Checkout
autonumber
Orders -charge-> Payments
Payments -score-> Fraud
if score below 0.8
  Fraud -flag-> Orders
Payments -receipt-> Orders`;

/** `id` → margin-top percentage, in document order. */
function anchors(html: string): Array<[string, number]> {
  return [
    ...html.matchAll(
      /<span id="([^"]+)" style="position:absolute;left:0;top:0;width:1px;height:1px;margin-top:([0-9.-]+)%"><\/span>/g
    ),
  ].map((m) => [m[1]!, Number(m[2])]);
}

/** The first hit area's top for a source line, over the viewBox width, in %. */
function expectedPct(svg: string, line: number): number {
  const [, minY, width] = /viewBox="([^"]+)"/
    .exec(svg)![1]!
    .split(/[\s,]+/)
    .map(Number) as [number, number, number];
  const tag = new RegExp(
    `<rect[^>]*class="message-hit-area"[^>]*data-line-number="${line}"[^>]*>`
  ).exec(svg)![0];
  const y = Number(/\sy="([^"]+)"/.exec(tag)![1]);
  return Number((((y - minY) / width) * 100).toFixed(3));
}

describe('#2968 renderDgmoBlock anchorId: message anchors', () => {
  it('gives every numbered message an anchor <id>-<n>, in a layer before the theme wrappers', async () => {
    const { html } = await renderDgmoBlock(CHECKOUT, { anchorId: 'checkout' });
    expect(anchors(html).map(([id]) => id)).toEqual([
      'checkout-1',
      'checkout-2',
      'checkout-3',
      'checkout-4',
    ]);
    const layer = html.indexOf('<div class="dgmo-anchors"');
    expect(layer).toBeGreaterThan(-1);
    expect(layer).toBeLessThan(html.indexOf('class="dgmo-light"'));
    expect(html).toContain(
      '<div class="dgmo-anchors" aria-hidden="true" style="position:relative;height:0">'
    );
    // One id per message in the whole block, though the diagram is drawn twice.
    expect(html.match(/id="checkout-1"/g)).toHaveLength(1);
  });

  it('puts each anchor at its message, as a share of the drawing width (both themes share one layout)', async () => {
    const { html } = await renderDgmoBlock(CHECKOUT, { anchorId: 'checkout' });
    const light =
      /<div class="dgmo-light"[^>]*>(<svg[\s\S]*?<\/svg>)<\/div>/.exec(
        html
      )![1]!;
    const dark =
      /<div class="dgmo-dark"[^>]*>(<svg[\s\S]*?<\/svg>)<\/div>/.exec(
        html
      )![1]!;
    const lines = [3, 4, 6, 7];
    const got = anchors(html).map(([, pct]) => pct);
    expect(got).toEqual(lines.map((l) => expectedPct(light, l)));
    expect(got).toEqual(lines.map((l) => expectedPct(dark, l)));
    // Later messages sit lower.
    expect([...got].sort((a, b) => a - b)).toEqual(got);
  });

  it('keeps the drawn SVGs free of the ids, so an exported picture is unchanged', async () => {
    const plain = await renderDgmoBlock(CHECKOUT);
    const anchored = await renderDgmoBlock(CHECKOUT, { anchorId: 'checkout' });
    const layer = /<div class="dgmo-anchors"[^>]*>.*?<\/div>/.exec(
      anchored.html
    )![0];
    expect(anchored.html.replace(layer, '')).toBe(plain.html);
  });

  it('numbers by the source, so a message folded out of the picture keeps its number and gets no anchor', async () => {
    const folded = CHECKOUT.replace(
      'if score below 0.8',
      'if score below 0.8 collapsed'
    );
    const { html, diagnostics } = await renderDgmoBlock(folded, {
      anchorId: 'checkout',
    });
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(anchors(html).map(([id]) => id)).toEqual([
      'checkout-1',
      'checkout-2',
      'checkout-4',
    ]);
  });

  it('anchors a single-colour block too', async () => {
    const { html } = await renderDgmoBlock(CHECKOUT, {
      anchorId: 'checkout',
      colorMode: 'light',
    });
    expect(anchors(html)).toHaveLength(4);
    expect(html.indexOf('<div class="dgmo-anchors"')).toBeLessThan(
      html.indexOf('class="dgmo-svg"')
    );
  });

  it('draws no anchors without autonumber, for another chart, or on an error card', async () => {
    const noNumbers = CHECKOUT.replace('autonumber\n', '');
    for (const source of [
      noNumbers,
      'pie Crew\nSailors 45\nGunners 20',
      'sequence Broken\nautonumber\nOrders -> Payments: charge',
    ]) {
      const { html } = await renderDgmoBlock(source, { anchorId: 'checkout' });
      expect(html).not.toContain('dgmo-anchors');
      expect(html).not.toContain('id="checkout-');
    }
  });

  it('warns and draws none for an id that is not a usable HTML id', async () => {
    const warnings: string[] = [];
    const { html } = await renderDgmoBlock(CHECKOUT, {
      anchorId: '9 lives"',
      onWarn: (m) => warnings.push(m),
    });
    expect(html).not.toContain('dgmo-anchors');
    expect(warnings).toEqual([
      'anchor id "9 lives"" is not a usable HTML id (a letter, then letters, digits, - or _); no message anchors',
    ]);
  });
});
