// Hiding messages by tag value from the legend (#2962, slice 2): the eye a
// value shows on hover, focus or a first tap; the hint line; the closed eye,
// hollow swatch and `Show all · N hidden` a hide leaves at rest; keyboard and
// `aria-pressed`; the strips' hover list and click; untagged messages drawn
// in the default value's colour; and nothing of it in an export.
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

const CHECKOUT = [
  'sequence Checkout',
  'autonumber on',
  '',
  'tag Concern',
  '  Public green',
  '  Internal gray',
  '  PII red',
  '',
  'Shop -order-> Risk concern: Public',
  'Risk -score(order)-> Model concern: Internal',
  'Model -0.12-> Risk concern: Internal',
  'Risk -charge-> Bank concern: PII',
  'Bank -ok-> Risk',
  'Risk -done-> Shop concern: Public',
].join('\n');

type Toggle = Map<string, Set<string>>;

/** A preview render (no export width) into a container left in the page. */
function preview(
  input: string,
  options: SequenceRenderOptions = {},
  container?: HTMLDivElement
): { svg: SVGSVGElement; container: HTMLDivElement; calls: Toggle[] } {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const host =
    container ?? (doc.createElement('div') as unknown as HTMLDivElement);
  if (!container) {
    // jsdom lays nothing out: give the preview a pane's width.
    Object.defineProperty(host, 'clientWidth', { value: 800 });
    doc.body.appendChild(host);
  }
  const calls: Toggle[] = [];
  renderSequenceDiagram(host, parsed, palette, false, undefined, {
    activeTagGroup: 'Concern',
    onVisibilityToggle: (next) => calls.push(next),
    ...options,
  });
  return { svg: host.querySelector('svg')!, container: host, calls };
}

const hide = (pairs: Record<string, string[]>): Toggle =>
  new Map(Object.entries(pairs).map(([k, v]) => [k, new Set(v)]));

const plain = (m: Toggle): Record<string, string[]> =>
  Object.fromEntries([...m].map(([k, v]) => [k, [...v].sort()]));

const entry = (svg: Element, value: string): SVGGElement =>
  svg.querySelector(`[data-legend-entry="${value}"]`)!;
const eye = (svg: Element, value: string): SVGGElement =>
  svg.querySelector(`[data-legend-eye="${value}"]`)!;
const shown = (el: Element | null): boolean =>
  !!el && (el as SVGElement).style.display !== 'none';
const hint = (svg: Element): SVGGElement =>
  svg.querySelector('.sequence-legend-hint')!;

function fire(el: Element, type: string, init: MouseEventInit = {}): void {
  el.dispatchEvent(new win.MouseEvent(type, { bubbles: false, ...init }));
}
function tap(el: Element): void {
  const ev = new win.MouseEvent('pointerdown', { bubbles: true });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  el.dispatchEvent(ev);
}
function key(el: Element, k: string, shiftKey = false): void {
  el.dispatchEvent(
    new win.KeyboardEvent('keydown', {
      key: k,
      shiftKey,
      bubbles: true,
      cancelable: true,
    })
  );
}

describe('#2962 the legend at rest', () => {
  it('draws no eye and no hint until a value is hovered', () => {
    const { svg } = preview(CHECKOUT);
    const eyes = [...svg.querySelectorAll('.sequence-legend-eye')];
    expect(eyes).toHaveLength(3);
    expect(eyes.filter(shown)).toHaveLength(0);
    expect(shown(hint(svg))).toBe(false);
    expect(svg.querySelector('.sequence-legend-show-all')).toBeNull();
  });

  it('every control is left out of an export', () => {
    for (const opts of [
      { exportWidth: 800 },
      { exportWidth: 800, hiddenTagValues: hide({ concern: ['internal'] }) },
    ]) {
      const { svg } = preview(CHECKOUT, opts);
      expect(svg.querySelector('.sequence-legend-hide')).toBeNull();
      expect(svg.querySelector('.sequence-legend-eye')).toBeNull();
      expect(svg.querySelector('.hidden-strip-tip')).toBeNull();
      expect(svg.querySelector('[role="button"].hidden-strip')).toBeNull();
    }
  });

  it('draws no control when the caller cannot act on a click', () => {
    const { svg } = preview(CHECKOUT, {
      onVisibilityToggle: undefined,
      hiddenTagValues: hide({ concern: ['internal'] }),
    });
    expect(svg.querySelector('.sequence-legend-eye')).toBeNull();
    expect(svg.querySelector('.sequence-legend-show-all')).toBeNull();
    // The strip still lists what it holds on hover, but takes no click.
    const strip = svg.querySelector('.hidden-strip')!;
    expect(strip.getAttribute('role')).toBeNull();
  });
});

describe('#2962 hover, click and undo', () => {
  it('hover shows the value eye and the hint with the real count', () => {
    const { svg } = preview(CHECKOUT);
    fire(entry(svg, 'internal'), 'mouseenter');
    expect(shown(eye(svg, 'internal'))).toBe(true);
    expect(shown(eye(svg, 'pii'))).toBe(false);
    expect(shown(hint(svg))).toBe(true);
    expect(hint(svg).textContent).toBe(
      'Internal · 2 messages. Click to keep them lit, click the eye to put them away.'
    );
    // Moving onto the eye keeps it; leaving both takes it away.
    fire(entry(svg, 'internal'), 'mouseleave', {
      relatedTarget: eye(svg, 'internal'),
    });
    expect(shown(eye(svg, 'internal'))).toBe(true);
    fire(eye(svg, 'internal'), 'mouseleave', { relatedTarget: svg });
    expect(shown(eye(svg, 'internal'))).toBe(false);
    expect(shown(hint(svg))).toBe(false);
  });

  it('the eye sits after its label, over the gap, above the next value', () => {
    const { svg } = preview(CHECKOUT);
    const label = entry(svg, 'internal').querySelector('text')!;
    const path = eye(svg, 'internal').querySelector('path')!;
    const tx = /translate\(([-\d.]+)/.exec(path.getAttribute('transform')!)!;
    const capsule = entry(svg, 'internal').closest('[data-legend-group]')!;
    const cx = Number(
      /translate\(([-\d.]+)/.exec(capsule.getAttribute('transform')!)![1]
    );
    expect(Number(tx[1])).toBeGreaterThan(cx + Number(label.getAttribute('x')));
    // Drawn after the capsule, so no dot paints over it.
    const order = [...svg.querySelectorAll('*')];
    expect(order.indexOf(eye(svg, 'internal'))).toBeGreaterThan(
      order.indexOf(entry(svg, 'pii'))
    );
  });

  it('clicking the eye hides the value; the hidden set comes back whole', () => {
    const { svg, calls } = preview(CHECKOUT, {
      hiddenTagValues: hide({ Concern: ['PII'] }),
    });
    eye(svg, 'internal').dispatchEvent(
      new win.MouseEvent('click', { bubbles: true })
    );
    expect(calls).toHaveLength(1);
    expect(plain(calls[0]!)).toEqual({ concern: ['internal', 'pii'] });
  });

  it('Alt-click on an eye hides every other value, and again shows them (#2963)', () => {
    const { svg, calls } = preview(CHECKOUT);
    eye(svg, 'pii').dispatchEvent(
      new win.MouseEvent('click', { bubbles: true, altKey: true })
    );
    expect(plain(calls[0]!)).toEqual({ concern: ['internal', 'public'] });
    const again = preview(CHECKOUT, { hiddenTagValues: calls[0]! });
    eye(again.svg, 'pii').dispatchEvent(
      new win.MouseEvent('click', { bubbles: true, altKey: true })
    );
    expect(plain(again.calls[0]!)).toEqual({});
  });

  it('Alt+Enter on an eye hides every other value (#2963)', () => {
    const { svg, calls } = preview(CHECKOUT);
    eye(svg, 'internal').dispatchEvent(
      new win.KeyboardEvent('keydown', {
        key: 'Enter',
        altKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(plain(calls[0]!)).toEqual({ concern: ['pii', 'public'] });
  });

  it('a hidden value keeps a closed eye, a hollow swatch and a muted label', () => {
    const { svg, calls } = preview(CHECKOUT, {
      hiddenTagValues: hide({ concern: ['internal'] }),
    });
    const closed = eye(svg, 'internal');
    expect(shown(closed)).toBe(true);
    expect(closed.getAttribute('aria-pressed')).toBe('true');
    expect(closed.getAttribute('aria-label')).toBe('Show Internal');
    expect(eye(svg, 'pii').getAttribute('aria-pressed')).toBe('false');
    const dot = entry(svg, 'internal').querySelector('circle')!;
    expect(dot.getAttribute('fill')).toBe(palette.bg);
    expect(dot.getAttribute('stroke')).not.toBe(palette.bg);
    expect(
      entry(svg, 'internal').querySelector('text')!.getAttribute('opacity')
    ).not.toBeNull();
    // No strike-through: that is the `struck` treatment's.
    expect(svg.querySelector('[text-decoration*="line-through"]')).toBeNull();
    // Clicking the closed eye shows the value again.
    closed.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    expect(plain(calls[0]!)).toEqual({});
  });

  it('a closed eye has its own room, clear of the next value and the capsule end', () => {
    const translateX = (el: Element): number =>
      Number(/translate\(([-\d.]+)/.exec(el.getAttribute('transform')!)![1]);
    const { svg } = preview(CHECKOUT, {
      hiddenTagValues: hide({ concern: ['internal', 'pii'] }),
    });
    const capsule = entry(svg, 'internal').closest('[data-legend-group]')!;
    const eyeEnd = (value: string): number =>
      translateX(eye(svg, value).querySelector('path')!) + 10;
    const dot = entry(svg, 'pii').querySelector('circle')!;
    const dotLeft = translateX(capsule) + Number(dot.getAttribute('cx')) - 4;
    expect(eyeEnd('internal')).toBeLessThan(dotLeft);
    const capsuleEnd =
      translateX(capsule) +
      Number(capsule.querySelector('rect')!.getAttribute('width'));
    expect(eyeEnd('pii')).toBeLessThan(capsuleEnd);
  });

  it("in a wrapped legend, each eye is on its own value's row", () => {
    const names = ['Public', 'Confidential', 'Restricted', 'Regulated'];
    const input = [
      'sequence Wrapped',
      '',
      'tag Concern',
      ...names.map((n, i) => `  ${n} ${['green', 'red', 'blue', 'gray'][i]}`),
      '',
      ...names.map((n) => `A -go-> B concern: ${n}`),
    ].join('\n');
    const host = doc.createElement('div') as unknown as HTMLDivElement;
    Object.defineProperty(host, 'clientWidth', { value: 300 });
    doc.body.appendChild(host);
    const { svg } = preview(
      input,
      { hiddenTagValues: hide({ concern: ['regulated'] }) },
      host
    );
    const rows = new Set<number>();
    for (const n of names.map((v) => v.toLowerCase())) {
      const capsule = entry(svg, n).closest('[data-legend-group]')!;
      const capsuleY = Number(
        /translate\([-\d.]+,\s*([-\d.]+)/.exec(
          capsule.getAttribute('transform')!
        )![1]
      );
      const rowY =
        capsuleY +
        Number(entry(svg, n).querySelector('text')!.getAttribute('y'));
      const hit = eye(svg, n).querySelector('.sequence-legend-eye-hit')!;
      const eyeY =
        Number(hit.getAttribute('y')) + Number(hit.getAttribute('height')) / 2;
      expect(eyeY).toBeCloseTo(rowY);
      rows.add(rowY);
    }
    expect(rows.size).toBeGreaterThan(1);
  });

  it('hiding leaves the legend of a static render and an export as it was', () => {
    const hiddenTagValues = hide({ concern: ['internal'] });
    const textX = (options: SequenceRenderOptions): string | null =>
      entry(preview(CHECKOUT, options).svg, 'pii')
        .querySelector('text')!
        .getAttribute('x');
    for (const base of [
      { onVisibilityToggle: undefined },
      { exportWidth: 800 },
    ])
      expect(textX({ ...base, hiddenTagValues } as SequenceRenderOptions)).toBe(
        textX(base as SequenceRenderOptions)
      );
  });

  it('Show all names the hidden count and shows everything again', () => {
    const { svg, calls } = preview(CHECKOUT, {
      hiddenTagValues: hide({ concern: ['internal', 'pii'] }),
    });
    const link = svg.querySelector('.sequence-legend-show-all')!;
    // order·score·0.12 → Internal 2, charge + its untagged reply ok → PII 2.
    expect(link.textContent).toBe('Show all · 4 hidden');
    expect(link.getAttribute('data-export-ignore')).toBe('true');
    link.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    expect(plain(calls[0]!)).toEqual({});
  });

  describe('Show all, against the width the legend has', () => {
    const draw = (width: number, input: string, hidden: string[]) => {
      const host = doc.createElement('div') as unknown as HTMLDivElement;
      Object.defineProperty(host, 'clientWidth', { value: width });
      doc.body.appendChild(host);
      const { svg } = preview(
        input,
        { hiddenTagValues: hide({ concern: hidden }) },
        host
      );
      const num = (el: Element, a: string): number =>
        Number(el.getAttribute(a));
      const hit = svg.querySelector('.sequence-legend-show-all rect');
      const capsule = svg.querySelector('[data-legend-group="concern"]')!;
      const [, cx, cy] = /translate\(([-\d.]+),\s*([-\d.]+)/.exec(
        capsule.getAttribute('transform')!
      )!;
      const box = capsule.querySelector('rect')!;
      const legendY = Number(
        /translate\([-\d.]+,\s*([-\d.]+)/.exec(
          svg.querySelector('.sequence-legend')!.getAttribute('transform')!
        )![1]
      );
      return {
        svgWidth: Number(svg.getAttribute('viewBox')!.split(' ')[2]),
        hit: hit && {
          left: num(hit, 'x'),
          right: num(hit, 'x') + num(hit, 'width'),
          top: num(hit, 'y'),
          bottom: num(hit, 'y') + num(hit, 'height') + legendY,
        },
        capsuleRight: Number(cx) + num(box, 'width'),
        capsuleBottom: Number(cy) + num(box, 'height'),
        legendX: Number(
          /translate\(([-\d.]+)/.exec(
            svg.querySelector('.sequence-legend')!.getAttribute('transform')!
          )![1]
        ),
        lifelineTop: Math.min(
          ...[...svg.querySelectorAll('line.lifeline')].map((l) => num(l, 'y1'))
        ),
      };
    };
    const FULL = [
      'sequence Full',
      '',
      'tag Concern',
      '  Public green',
      '  Confidential red',
      '  Restricted blue',
      '',
      'A -go-> B concern: Public',
      'A -go-> B concern: Confidential',
    ].join('\n');

    it('sits beside the legend when it fits', () => {
      const d = draw(800, FULL, ['confidential']);
      expect(d.hit!.left).toBeGreaterThan(d.capsuleRight);
      expect(d.hit!.top).toBeLessThan(d.capsuleBottom);
    });

    it('goes under a legend that fills the width, and the drawing moves down for it', () => {
      const d = draw(300, FULL, ['confidential']);
      expect(d.hit!.top).toBeGreaterThanOrEqual(d.capsuleBottom);
      expect(d.hit!.right).toBeLessThanOrEqual(d.svgWidth);
      expect(d.hit!.bottom).toBeLessThan(d.lifelineTop);
    });

    it.each([
      ['legend-align right', 800],
      ['legend-align center', 300],
      ['legend-inline', 800],
      ['legend-inline', 420],
    ])('%s at %i px keeps it inside the drawing', (directive, width) => {
      const d = draw(width, FULL.replace('\n', `\n${directive}\n`), [
        'confidential',
      ]);
      expect(d.legendX + d.hit!.left).toBeGreaterThanOrEqual(-4);
      expect(d.legendX + d.hit!.right).toBeLessThanOrEqual(d.svgWidth + 4);
    });
  });

  it('a click on an eye does not reach the group pill', () => {
    const { svg } = preview(CHECKOUT);
    let reached = 0;
    entry(svg, 'pii')
      .closest('[data-legend-group]')!
      .addEventListener('click', () => reached++);
    svg.addEventListener('click', () => reached++);
    eye(svg, 'pii').dispatchEvent(
      new win.MouseEvent('click', { bubbles: true })
    );
    expect(reached).toBe(0);
  });
});

describe('#2962 keyboard', () => {
  it('Tab reaches a value, its eye, then the next value; Enter hides', () => {
    const { svg, container, calls } = preview(CHECKOUT);
    const internal = entry(svg, 'internal');
    expect(internal.getAttribute('tabindex')).toBe('0');
    internal.focus();
    expect(shown(eye(svg, 'internal'))).toBe(true);
    expect(shown(hint(svg))).toBe(true);
    key(internal, 'Tab');
    expect(doc.activeElement).toBe(eye(svg, 'internal'));
    expect(eye(svg, 'internal').getAttribute('role')).toBe('button');
    key(eye(svg, 'internal'), 'Tab');
    expect(doc.activeElement).toBe(entry(svg, 'pii'));
    expect(shown(eye(svg, 'internal'))).toBe(false);
    key(entry(svg, 'pii'), 'Tab');
    key(eye(svg, 'pii'), 'Enter');
    expect(plain(calls[0]!)).toEqual({ concern: ['pii'] });
    // The caller redraws; focus comes back to the same eye, now pressed.
    preview(
      CHECKOUT,
      { hiddenTagValues: calls[0]! },
      container as HTMLDivElement
    );
    const again = container.querySelector('[data-legend-eye="pii"]')!;
    expect(doc.activeElement).toBe(again);
    expect(again.getAttribute('aria-pressed')).toBe('true');
    doc.body.removeChild(container);
  });
});

describe('#2962 touch', () => {
  it('a first tap shows the eye with a 28 px target; a tap elsewhere takes it away', () => {
    const { svg, calls } = preview(CHECKOUT);
    tap(entry(svg, 'public'));
    const e = eye(svg, 'public');
    expect(shown(e)).toBe(true);
    expect(shown(hint(svg))).toBe(true);
    const hit = e.querySelector('.sequence-legend-eye-hit')!;
    expect(Number(hit.getAttribute('width'))).toBe(28);
    // The emulated mouseleave a finger never sends keeps it.
    fire(entry(svg, 'public'), 'mouseleave', { relatedTarget: svg });
    expect(shown(e)).toBe(true);
    // The second tap, on the eye, hides.
    e.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    expect(plain(calls[0]!)).toEqual({ concern: ['public'] });
    tap(svg.querySelector('.message-arrow')!);
    expect(shown(e)).toBe(false);
    expect(shown(hint(svg))).toBe(false);
  });
});

describe('#2962 strips', () => {
  it('hovering a strip lists what it holds; a click shows its values again', () => {
    const { svg, calls } = preview(CHECKOUT, {
      hiddenTagValues: hide({ concern: ['internal', 'pii'] }),
    });
    const strips = [...svg.querySelectorAll('.hidden-strip')];
    expect(strips).toHaveLength(1);
    const strip = strips[0]!;
    expect(strip.querySelector('title')).toBeNull();
    fire(strip, 'mouseenter');
    const tip = svg.querySelector('.hidden-strip-tip')!;
    expect(shown(tip)).toBe(true);
    expect(tip.getAttribute('data-export-ignore')).toBe('true');
    expect(tip.textContent).toBe(
      '2 score(order) · 3 0.12 · 4 charge · 5 ok — Internal, PII'
    );
    fire(strip, 'mouseleave');
    expect(shown(tip)).toBe(false);
    expect(strip.getAttribute('role')).toBe('button');
    key(strip, 'Enter');
    expect(plain(calls[0]!)).toEqual({});
  });

  it('a strip gives back only the values it holds', () => {
    const { svg, calls } = preview(
      [
        'sequence',
        'tag Concern',
        '  Public green',
        '  Internal gray',
        '  PII red',
        'tag Team',
        '  Core blue',
        '  Edge orange',
        'A -one-> B concern: Internal',
        'B -two-> C concern: Public',
        'C -three-> A concern: Public, team: Edge',
      ].join('\n'),
      {
        hiddenTagValues: hide({ concern: ['internal', 'pii'], team: ['edge'] }),
      }
    );
    const strips = [...svg.querySelectorAll('.hidden-strip')];
    expect(strips).toHaveLength(2);
    strips[1]!.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    expect(plain(calls[0]!)).toEqual({ concern: ['internal', 'pii'] });
  });
});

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
    // Hover on Happy counts it.
    fire(svg.querySelector('[data-legend-entry="happy"]')!, 'mouseenter');
    expect(hint(svg).textContent).toMatch(/^Happy · 1 message\./);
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

  it('the export of a hidden value draws it hollow, with no eye', async () => {
    const { svg } = await render(CHECKOUT, {
      theme: 'light',
      palette: 'nord',
      viewState: { htv: { concern: ['internal'] }, tag: 'Concern' } as never,
    });
    const d = new win.DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(d.querySelectorAll('.hidden-strip')).toHaveLength(1);
    const hidden = d.querySelector('[data-legend-hidden="true"]');
    expect(hidden?.getAttribute('data-legend-entry')).toBe('internal');
    expect(d.querySelector('.sequence-legend-eye')).toBeNull();
    expect(d.querySelector('[data-export-ignore]')).toBeNull();
  });
});
