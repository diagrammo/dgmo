// A collapsed group pill keeps a hide in view (#3045, slice 4 of #2962): hide
// values in one tag group, make another group active, and the first group's
// pill shows a closed eye and how many of its values are hidden, its width
// grown to fit them. A pill with nothing hidden is drawn as before.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { EYE_CLOSED_PATH } from '../src/utils/legend-constants';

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

const TWO_GROUPS = [
  'sequence Checkout',
  '',
  'tag Concern',
  '  Public green',
  '  Internal gray',
  '  PII red',
  '',
  'tag Team',
  '  Storefront blue',
  '  Money orange',
  '',
  'Shop -order-> Risk concern: Public, team: Storefront',
  'Risk -score(order)-> Model concern: Internal, team: Money',
  'Model -0.12-> Risk concern: Internal, team: Money',
  'Risk -charge-> Bank concern: PII, team: Money',
  'Risk -done-> Shop concern: Public, team: Storefront',
].join('\n');

const hide = (pairs: Record<string, string[]>): Map<string, Set<string>> =>
  new Map(Object.entries(pairs).map(([k, v]) => [k, new Set(v)]));

function preview(options: SequenceRenderOptions = {}): SVGSVGElement {
  const parsed = parseSequenceDgmo(TWO_GROUPS);
  expect(parsed.error).toBeNull();
  const host = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(host, 'clientWidth', { value: 900 });
  doc.body.appendChild(host);
  renderSequenceDiagram(host, parsed, palette, false, undefined, {
    activeTagGroup: 'Team',
    onVisibilityToggle: () => {},
    ...options,
  });
  return host.querySelector('svg')!;
}

/** A collapsed group's pill: its `<g>`, never the active capsule's. */
const pillOf = (svg: Element, group: string): SVGGElement | null => {
  for (const g of svg.querySelectorAll<SVGGElement>(
    `[data-legend-group="${group}"]`
  ))
    if (!g.querySelector('[data-legend-entry]')) return g;
  return null;
};
const pillWidth = (pill: Element): number =>
  Number(pill.querySelector('rect')!.getAttribute('width'));

describe('#3045 a collapsed pill with hidden values', () => {
  it('shows a closed eye and the hidden count, and grows to fit them', () => {
    const plain = preview({ activeTagGroup: null });
    const plainW = pillWidth(pillOf(plain, 'concern')!);

    const svg = preview({
      hiddenTagValues: hide({ concern: ['internal', 'pii'] }),
    });
    const pill = pillOf(svg, 'concern');
    expect(pill).not.toBeNull();
    const badge = svg.querySelector('[data-legend-pill-hidden="concern"]');
    expect(badge).not.toBeNull();
    expect(badge!.querySelector('path')!.getAttribute('d')).toBe(
      EYE_CLOSED_PATH
    );
    expect(badge!.querySelector('text')!.textContent).toBe('2');
    expect(badge!.getAttribute('data-export-ignore')).toBe('true');

    const w = pillWidth(pill!);
    expect(w).toBeGreaterThan(plainW);
    // The eye and the count sit inside the pill, after its name.
    const pillX = Number(
      /translate\(([-\d.]+)/.exec(pill!.getAttribute('transform')!)![1]
    );
    const name = pill!.querySelector('text')!;
    const eyeX = Number(
      /translate\(([-\d.]+)/.exec(
        badge!.querySelector('path')!.getAttribute('transform')!
      )![1]
    );
    const count = badge!.querySelector('text')!;
    expect(Number(name.getAttribute('x'))).toBeLessThan(plainW);
    expect(eyeX).toBeGreaterThan(pillX + Number(name.getAttribute('x')));
    expect(Number(count.getAttribute('x'))).toBeGreaterThan(eyeX);
    expect(Number(count.getAttribute('x'))).toBeLessThan(pillX + w);
  });

  it('a click on the eye or the count still reaches the pill', () => {
    const svg = preview({ hiddenTagValues: hide({ concern: ['pii'] }) });
    const badge = svg.querySelector('[data-legend-pill-hidden="concern"]')!;
    expect(badge.getAttribute('pointer-events')).toBe('none');
    expect(badge.querySelector('text')!.textContent).toBe('1');
  });

  it('a pill with nothing hidden is unchanged', () => {
    const base = preview({ activeTagGroup: null });
    const withHide = preview({
      activeTagGroup: null,
      hiddenTagValues: hide({ team: ['money'] }),
    });
    const a = pillOf(base, 'concern')!;
    const b = pillOf(withHide, 'concern')!;
    expect(pillWidth(b)).toBe(pillWidth(a));
    expect(b.querySelector('text')!.getAttribute('x')).toBe(
      a.querySelector('text')!.getAttribute('x')
    );
    expect(
      withHide.querySelector('[data-legend-pill-hidden="concern"]')
    ).toBeNull();
    // The other pill carries the hide.
    expect(
      withHide.querySelector('[data-legend-pill-hidden="team"]')
    ).not.toBeNull();
  });

  it('with no hide, an active group still hides the other pills', () => {
    const svg = preview();
    expect(pillOf(svg, 'concern')).toBeNull();
    expect(svg.querySelector('[data-legend-pill-hidden]')).toBeNull();
  });

  it('draws no eye on a pill when the caller cannot act on a click', () => {
    const svg = preview({
      activeTagGroup: null,
      onVisibilityToggle: undefined,
      hiddenTagValues: hide({ concern: ['pii'] }),
    });
    expect(svg.querySelector('[data-legend-pill-hidden]')).toBeNull();
  });

  it('an export draws no collapsed pill and no pill eye', () => {
    const svg = preview({
      exportWidth: 900,
      hiddenTagValues: hide({ concern: ['pii'] }),
    });
    expect(pillOf(svg, 'concern')).toBeNull();
    expect(svg.querySelector('[data-legend-pill-hidden]')).toBeNull();
  });
});
