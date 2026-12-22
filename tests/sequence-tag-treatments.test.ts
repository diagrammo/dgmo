// Tag treatments on tag values — bold, faded, struck (#2964).
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { resolveColor } from '../src/colors';
import { peelTagTreatments } from '../src/utils/tag-groups';
import type { TagTreatment } from '../src/utils/tag-groups';
import {
  STRUCK_LINE_ATTR,
  STRUCK_LINE_MIN_WIDTH,
} from '../src/utils/tag-treatments';

let doc: Document;
beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  doc = win.document;
  for (const [k, v] of Object.entries({
    document: doc,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  }))
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
});

const palette = getPalette('nord').light;

function tagGroup(src: string) {
  const parsed = parseSequenceDgmo(src);
  expect(parsed.error).toBeNull();
  return parsed;
}

function renderToSvg(
  input: string,
  options?: SequenceRenderOptions
): SVGSVGElement {
  const parsed = tagGroup(input);
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  doc.body.appendChild(container);
  renderSequenceDiagram(container, parsed, palette, false, undefined, {
    exportWidth: 800,
    ...options,
  });
  const svg = container.querySelector('svg')!;
  doc.body.removeChild(container);
  return svg;
}

const head = (entries: string[]) => [
  'sequence',
  '',
  'tag Change as ch',
  ...entries.map((e) => `  ${e}`),
  '',
];

describe('parsing treatments on a tag value', () => {
  const entries = (lines: string[]) => {
    const p = tagGroup([...head(lines), 'A -go-> B'].join('\n'));
    return { entries: p.tagGroups[0]!.entries, diagnostics: p.diagnostics };
  };

  it('one, two and three treatments, before the colour, in source order', () => {
    const { entries: e, diagnostics } = entries([
      'Same gray default',
      'Added bold green',
      'Removed struck faded red',
      'Moved bold faded struck blue',
    ]);
    expect(e.map((x) => x.value)).toEqual([
      'Same',
      'Added',
      'Removed',
      'Moved',
    ]);
    expect(e[0]!.treatments).toBeUndefined();
    expect(e[1]!.treatments).toEqual(['bold']);
    expect(e[2]!.treatments).toEqual(['struck', 'faded']);
    expect(e[3]!.treatments).toEqual(['bold', 'faded', 'struck']);
    expect(e[1]!.color).toBe(resolveColor('green', palette));
    expect(e[2]!.color).toBe(resolveColor('red', palette));
    expect(diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  });

  it('a capitalised word stays part of the label', () => {
    const { entries: e } = entries(['Bold green', 'Very Bold red']);
    expect(e.map((x) => x.value)).toEqual(['Bold', 'Very Bold']);
    expect(e.every((x) => x.treatments === undefined)).toBe(true);
  });

  it('a one-word line is always the label', () => {
    const { entries: e } = entries(['bold', 'struck red']);
    expect(e.map((x) => x.value)).toEqual(['bold', 'struck']);
    expect(e.every((x) => x.treatments === undefined)).toBe(true);
  });

  it('a treatment with no colour keeps the treatment; the colour is automatic', () => {
    const { entries: e } = entries(['Added bold', 'Removed struck faded']);
    expect(e.map((x) => x.value)).toEqual(['Added', 'Removed']);
    expect(e[0]!.treatments).toEqual(['bold']);
    expect(e[1]!.treatments).toEqual(['struck', 'faded']);
  });

  it('`dashed` warns in sequence, is peeled off the name, and is not kept', () => {
    const { entries: e, diagnostics } = entries(['Async dashed blue']);
    expect(e[0]!.value).toBe('Async');
    expect(e[0]!.treatments).toBeUndefined();
    const w = diagnostics.filter((d) => d.severity === 'warning');
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(
      /'dashed' is not drawn in a sequence diagram/
    );
  });

  it('the generic peel is per chart: another chart may accept `dashed`', () => {
    const all = new Set<TagTreatment>(['bold', 'faded', 'struck', 'dashed']);
    expect(peelTagTreatments('Link dashed bold', all, () => '')).toEqual({
      label: 'Link',
      treatments: ['dashed', 'bold'],
    });
  });
});

const diff = [
  ...head([
    'Same gray default',
    'Added bold green',
    'Removed struck faded red',
  ]),
  'A -add-> B ch: Added',
  'B -> A ch: Added',
  'A -drop-> C ch: Removed',
  'C -> A ch: Removed',
  'A -keep-> B ch: Same',
].join('\n');

const byLabel = (svg: SVGSVGElement, text: string) =>
  [...svg.querySelectorAll('text.message-label')].find(
    (t) => t.textContent === text
  )!;
const replyFrom = (svg: SVGSVGElement, from: string) =>
  svg.querySelector(`.return-arrow[data-from="${from}"][data-to="A"]`)!;
const arrowFor = (svg: SVGSVGElement, label: string, cls: string) => {
  const line = byLabel(svg, label).getAttribute('data-step-index');
  return svg.querySelector(`.${cls}[data-step-index="${line}"]`)!;
};

describe('drawing treatments in a sequence', () => {
  it('bold thickens a call and bolds its label', () => {
    const svg = renderToSvg(diff, { activeTagGroup: 'Change' });
    const arrow = arrowFor(svg, 'add', 'message-arrow');
    expect(arrow.getAttribute('stroke-width')).toBe('2.4');
    expect(byLabel(svg, 'add').getAttribute('font-weight')).toBe('bold');
    expect(arrow.getAttribute('opacity')).toBeNull();
  });

  it('bold thickens a reply and keeps its dashes', () => {
    const svg = renderToSvg(diff, { activeTagGroup: 'Change' });
    const ret = replyFrom(svg, 'B');
    expect(ret.getAttribute('stroke-width')).toBe('2');
    expect(ret.getAttribute('stroke-dasharray')).toBeTruthy();
  });

  it('struck draws a line through the label; faded dims arrow, label and bar', () => {
    const svg = renderToSvg(diff, { activeTagGroup: 'Change' });
    const label = byLabel(svg, 'drop');
    // The strike is its own line (#3346), outside the label's opacity, so a
    // struck faded message keeps it at full strength.
    expect(label.getAttribute('text-decoration')).toBeNull();
    const strike = label.nextElementSibling!;
    expect(strike.hasAttribute(STRUCK_LINE_ATTR)).toBe(true);
    expect(strike.getAttribute('opacity')).toBeNull();
    expect(Number(strike.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(
      STRUCK_LINE_MIN_WIDTH
    );
    expect(label.getAttribute('opacity')).toBe('0.45');
    expect(arrowFor(svg, 'drop', 'message-arrow').getAttribute('opacity')).toBe(
      '0.45'
    );
    expect(replyFrom(svg, 'C').getAttribute('opacity')).toBe('0.45');
    const bar = svg.querySelector('rect.activation[data-participant-id="C"]')!;
    expect(bar.getAttribute('opacity')).toBe('0.45');
    // Colour is still the hue: a red, struck, faded message.
    expect(arrowFor(svg, 'drop', 'message-arrow').getAttribute('stroke')).toBe(
      resolveColor('red', palette)
    );
  });

  it('an untreated value draws plainly', () => {
    const svg = renderToSvg(diff, { activeTagGroup: 'Change' });
    const label = byLabel(svg, 'keep');
    expect(label.getAttribute('font-weight')).toBeNull();
    expect(label.getAttribute('text-decoration')).toBeNull();
    expect(label.getAttribute('opacity')).toBeNull();
  });

  it('a treatment draws only while its group is active', () => {
    const svg = renderToSvg(diff, { activeTagGroup: null });
    expect(svg.querySelector('[font-weight="bold"].message-label')).toBeNull();
    expect(svg.querySelector('[text-decoration]')).toBeNull();
    expect(svg.querySelector(`[${STRUCK_LINE_ATTR}]`)).toBeNull();
    expect(svg.querySelector('.message-arrow[opacity]')).toBeNull();
    expect(svg.querySelector('rect.activation[opacity]')).toBeNull();
    expect(
      arrowFor(svg, 'add', 'message-arrow').getAttribute('stroke-width')
    ).toBe('1.2');
  });

  it('`active-tag` opens the diff as a diff', () => {
    const svg = renderToSvg(
      diff.replace('sequence', 'sequence\nactive-tag Change')
    );
    expect(
      byLabel(svg, 'drop').nextElementSibling!.hasAttribute(STRUCK_LINE_ATTR)
    ).toBe(true);
  });

  it('a wrapped struck label gets one strike per line (#3346)', () => {
    const long =
      'retire the legacy reporting service and every nightly export it feeds';
    const svg = renderToSvg(
      diff.replace('A -drop-> C ch: Removed', `A -${long}-> C ch: Removed`),
      { activeTagGroup: 'Change' }
    );
    const label = [...svg.querySelectorAll('text.message-label')].find((t) =>
      (t.textContent ?? '').startsWith('retire')
    )!;
    const rows = label.querySelectorAll('tspan');
    expect(rows.length).toBeGreaterThan(1);
    const strikes: Element[] = [];
    for (
      let n = label.nextElementSibling;
      n?.hasAttribute(STRUCK_LINE_ATTR);
      n = n.nextElementSibling
    )
      strikes.push(n);
    expect(strikes.length).toBe(rows.length);
    // Each strike sits on its own line, above that line's baseline.
    strikes.forEach((l, k) => {
      const y = Number(rows[k]!.getAttribute('y'));
      expect(Number(l.getAttribute('y1'))).toBeLessThan(y);
      expect(Number(l.getAttribute('y1'))).toBeGreaterThan(y - 12 * 0.5);
    });
  });

  it('the legend entry wears its value’s treatments', () => {
    const svg = renderToSvg(diff, { activeTagGroup: 'Change' });
    const entry = (v: string) =>
      svg.querySelector(`[data-legend-entry="${v}"]`)!;
    expect(
      entry('added').querySelector('text')!.getAttribute('font-weight')
    ).toBe('bold');
    expect(
      entry('removed').querySelector('text')!.getAttribute('text-decoration')
    ).toBe('line-through');
    expect(entry('removed').getAttribute('opacity')).toBe('0.5');
    expect(entry('same').getAttribute('opacity')).toBeNull();
  });
});
