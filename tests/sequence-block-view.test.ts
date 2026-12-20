// The embed block's `view` (#2967): a fence's `view=Overview` draws the
// sequence diagram in that named view, as an export does (no chip), and a
// name the diagram does not carry draws it as written and warns.
import { describe, it, expect } from 'vitest';
import { renderDgmoBlock } from '../src/embed';

const SRC = `sequence Checkout

[Storefront]
  Web
  API
[Money]
  Payments
  Stripe

== Place order ==
Web -POST-> API
API -charge-> Payments
Payments -capture-> Stripe
Stripe -ok-> Payments
== Confirm ==
API -receipt-> Web

view Overview
  fold Place order
`;

function block(html: string): string {
  return /<div class="dgmo-svg"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '';
}

async function draw(view?: string) {
  const warnings: string[] = [];
  const { html } = await renderDgmoBlock(SRC, {
    colorMode: 'light',
    ...(view !== undefined && { view }),
    onWarn: (m) => warnings.push(m),
  });
  return { svg: block(html), warnings };
}

describe('#2967 renderDgmoBlock view', () => {
  it('draws the named view: its folded section is a band, its messages gone', async () => {
    const { svg, warnings } = await draw('Overview');
    expect(svg).toContain('Place order (4 messages)');
    expect(svg).not.toContain('>capture<');
    expect(warnings).toEqual([]);
  });

  it('without a view the diagram is drawn as written', async () => {
    const { svg } = await draw();
    expect(svg).toContain('>capture<');
    expect(svg).not.toContain('Place order (4 messages)');
  });

  it('matches the view name as the reader does, ignoring case', async () => {
    const { svg, warnings } = await draw('overview');
    expect(svg).toContain('Place order (4 messages)');
    expect(warnings).toEqual([]);
  });

  it('draws no view chip: the page carries the view, not a reader control', async () => {
    const { svg } = await draw('Overview');
    expect(svg).not.toContain('Show all');
    expect(svg).not.toContain('not found');
  });

  it('a name no view block carries draws the diagram as written and warns', async () => {
    const { svg, warnings } = await draw('On-call');
    expect(svg).toContain('>capture<');
    expect(warnings).toEqual([
      'view "On-call" not found in this diagram; drawn as written',
    ]);
  });

  it('a chart with no views draws as written and warns', async () => {
    const warnings: string[] = [];
    await renderDgmoBlock('pie Pets\nCats: 3\nDogs: 2', {
      colorMode: 'light',
      view: 'Overview',
      onWarn: (m) => warnings.push(m),
    });
    expect(warnings).toEqual([
      'view "Overview": only sequence diagrams have views; drawn as written',
    ]);
  });
});
