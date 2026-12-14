// Step-through (#2970, slice 1 — dgmo): what a step is, the folds open at
// each one, the drawing cut at a step without moving anything, and the share
// link's `st`.
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import {
  renderSequenceDiagram,
  sequenceSteps,
  type SequenceRenderOptions,
} from '../src/sequence/renderer';
import { stepIndexAtLine, foldsAtStep } from '../src/sequence/steps';
import { getPalette } from '../src/palettes';
import { render } from '../src/render';
import { encodeDiagramUrl, decodeDiagramUrl } from '../src/sharing';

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

function renderToSvg(
  input: string,
  options?: SequenceRenderOptions
): SVGSVGElement {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  doc.body.appendChild(container);
  renderSequenceDiagram(container, parsed, palette, false, undefined, {
    exportWidth: 800,
    ...options,
  });
  const svg = container.querySelector('svg')!;
  doc.body.removeChild(container);
  expect(svg).not.toBeNull();
  return svg;
}

const labels = (svg: Element): string[] =>
  [...svg.querySelectorAll('.message-label')].map((t) => t.textContent ?? '');
/** Each drawn message label's position, by its text. */
const labelAt = (svg: Element): Map<string, string> =>
  new Map(
    [...svg.querySelectorAll('.message-label')].map((t) => [
      t.textContent ?? '',
      `${t.getAttribute('x')},${t.getAttribute('y')}`,
    ])
  );
const lineOf = (src: string, text: string): number =>
  src.split('\n').findIndex((l) => l.includes(text)) + 1;

// Lines:            1           2              3
const FLOW = [
  'sequence Checkout',
  'Orders -reserve-> Inventory',
  'note right of Inventory held for 10 minutes',
  '== Payment ==',
  'Orders -charge-> Payments',
  'if card declined',
  '  Payments -declined-> Orders',
  '  Orders -retry-> Payments',
  'else',
  '  Payments -paid-> Orders',
  'parallel notify',
  '  Orders -email-> Mailer',
  '  Orders -sms-> Texter',
  'Orders -done-> Inventory',
].join('\n');

describe('#2970 steps', () => {
  it('one step per message, notes and headings excepted, parallel messages each their own', () => {
    const steps = sequenceSteps(parseSequenceDgmo(FLOW));
    expect(steps.map((s) => s.label)).toEqual([
      'reserve',
      'charge',
      'declined',
      'retry',
      'paid',
      'email',
      'sms',
      'done',
    ]);
    expect(steps.every((s) => s.kind === 'message')).toBe(true);
    expect(steps[0]).toMatchObject({ from: 'Orders', to: 'Inventory' });
    expect(steps[0]!.section).toBeUndefined();
    expect(steps[1]!.section).toBe('Payment');
    expect(steps[1]!.line).toBe(lineOf(FLOW, '-charge->'));
  });

  it('a message hidden by tag is not a step, and autonumber keeps its numbers', () => {
    const src = [
      'sequence',
      'autonumber on',
      'tag Concern',
      '  Public green',
      '  Internal gray',
      'A -order-> B concern: Public',
      'B -score-> C concern: Internal',
      'B -charge-> D concern: Public',
    ].join('\n');
    const hiddenTagValues = new Map([['concern', new Set(['internal'])]]);
    const steps = sequenceSteps(parseSequenceDgmo(src), { hiddenTagValues });
    expect(steps.map((s) => s.label)).toEqual(['order', 'charge']);
    const svg = renderToSvg(src, {
      hiddenTagValues,
      step: lineOf(src, '-charge->'),
    });
    expect(svg.getAttribute('data-step')).toBe('2');
    expect(svg.getAttribute('data-step-count')).toBe('2');
    expect(labels(svg)).toContain('3. charge');
  });

  it('a folded section or block is one step more; a folded group is not', () => {
    const src = [
      'sequence',
      '[Backend] collapsed',
      '  B',
      '  C',
      'A -start-> B',
      '== Payment == collapsed',
      'B -charge-> C',
      'if declined collapsed',
      '  C -declined-> B',
      'A -done-> B',
    ].join('\n');
    const parsed = parseSequenceDgmo(src);
    expect(parsed.error).toBeNull();
    const steps = sequenceSteps(parsed, {
      collapsedSections: new Set([lineOf(src, '== Payment')]),
    });
    expect(steps.map((s) => [s.kind, s.label])).toEqual([
      ['message', 'start'],
      ['fold', 'Payment'],
      ['message', 'charge'],
      ['fold', 'if declined'],
      ['message', 'declined'],
      ['message', 'done'],
    ]);
  });

  it('a line that is no step falls back to the nearest step above it', () => {
    const steps = sequenceSteps(parseSequenceDgmo(FLOW));
    expect(stepIndexAtLine(steps, 0)).toBe(0);
    expect(stepIndexAtLine(steps, lineOf(FLOW, '-charge->'))).toBe(2);
    // The note's line, then the heading's: both fall back to `reserve`.
    expect(stepIndexAtLine(steps, lineOf(FLOW, 'note right'))).toBe(1);
    expect(stepIndexAtLine(steps, lineOf(FLOW, '== Payment'))).toBe(1);
    expect(stepIndexAtLine(steps, 999)).toBe(steps.length);
  });

  it('a fold opens on the step after its own and folds again on the way back', () => {
    const steps = sequenceSteps(parseSequenceDgmo(FLOW), {
      collapsedBlocks: new Set([lineOf(FLOW, 'if card')]),
    });
    const ifLine = lineOf(FLOW, 'if card');
    const at = steps.findIndex((s) => s.line === ifLine) + 1;
    expect(steps[at - 1]!.kind).toBe('fold');
    const folded = (k: number) =>
      foldsAtStep(steps, k, undefined, new Set([ifLine])).collapsedBlocks.has(
        ifLine
      );
    expect(folded(at - 1)).toBe(true);
    expect(folded(at)).toBe(true);
    expect(folded(at + 1)).toBe(false);
  });
});

describe('#2970 the drawing at a step', () => {
  it('step 0 draws the participants and empty lifelines, no message', () => {
    const svg = renderToSvg(FLOW, { step: 0 });
    expect(svg.getAttribute('data-step')).toBe('0');
    expect(svg.getAttribute('data-step-count')).toBe('8');
    expect(labels(svg)).toEqual([]);
    expect(svg.querySelectorAll('.lifeline').length).toBeGreaterThanOrEqual(5);
    expect(svg.querySelectorAll('.section-label')).toHaveLength(0);
    expect(svg.querySelectorAll('.block-frame')).toHaveLength(0);
  });

  it('step N shows everything above message N+1 and nothing moves', () => {
    const full = labelAt(renderToSvg(FLOW));
    for (let k = 1; k <= 8; k++) {
      const steps = sequenceSteps(parseSequenceDgmo(FLOW));
      const svg = renderToSvg(FLOW, { step: steps[k - 1]!.line });
      const drawn = labelAt(svg);
      expect([...drawn.keys()]).toEqual(steps.slice(0, k).map((s) => s.label));
      for (const [text, at] of drawn) expect(at).toBe(full.get(text));
      // Lifelines run to the foot of the frame at every step.
      const foot = (s: Element) =>
        Math.max(
          ...[...s.querySelectorAll('.lifeline')].map((l) =>
            Number(l.getAttribute('y2'))
          )
        );
      expect(foot(svg)).toBe(foot(renderToSvg(FLOW)));
    }
  });

  it('a note arrives with the message above it; a heading waits for the first message under it', () => {
    const atReserve = renderToSvg(FLOW, { step: lineOf(FLOW, '-reserve->') });
    expect(atReserve.textContent).toContain('held for 10 minutes');
    expect(atReserve.querySelectorAll('.section-label')).toHaveLength(0);
    const atCharge = renderToSvg(FLOW, { step: lineOf(FLOW, '-charge->') });
    expect(atCharge.querySelectorAll('.section-label')).toHaveLength(1);
  });

  it('a block frame draws top and sides to the cut; its bottom comes with its last message', () => {
    const atCharge = renderToSvg(FLOW, { step: lineOf(FLOW, '-charge->') });
    expect(atCharge.querySelectorAll('.block-frame')).toHaveLength(0);
    const atDeclined = renderToSvg(FLOW, {
      step: lineOf(FLOW, '-declined->'),
    });
    const ifLine = String(lineOf(FLOW, 'if card'));
    const open = atDeclined.querySelector(
      `.block-frame[data-block-line="${ifLine}"]`
    );
    expect(open?.tagName.toLowerCase()).toBe('path');
    // The else divider waits for the first message under it.
    expect(atDeclined.querySelectorAll('.block-divider')).toHaveLength(0);
    const atPaid = renderToSvg(FLOW, { step: lineOf(FLOW, '-paid->') });
    const closed = atPaid.querySelector(
      `.block-frame[data-block-line="${ifLine}"]`
    );
    expect(closed?.tagName.toLowerCase()).toBe('rect');
    expect(atPaid.querySelectorAll('.block-divider')).toHaveLength(1);
  });

  it('an activation bar still open at the cut stops there and fades out', () => {
    const src = [
      'sequence',
      'A -call-> B',
      'B -ask-> C',
      'C -answer-> B',
      'B -result-> A',
    ].join('\n');
    const svg = renderToSvg(src, { step: lineOf(src, '-ask->') });
    const faded = [...svg.querySelectorAll('rect.activation')].filter((r) =>
      r.getAttribute('mask')
    );
    expect(faded.length).toBeGreaterThan(0);
    const id = faded[0]!.getAttribute('mask')!.slice(5, -1);
    expect(svg.querySelector(`mask#${id}`)).not.toBeNull();
    // The whole diagram has none.
    expect(renderToSvg(src).querySelector('[mask]')).toBeNull();
  });

  it('a folded block shows folded at its step and opens on the next', () => {
    const src = FLOW.replace('if card declined', 'if card declined collapsed');
    const steps = sequenceSteps(parseSequenceDgmo(src));
    const ifLine = lineOf(src, 'if card');
    expect(steps.map((s) => s.kind)).toContain('fold');
    const atFold = renderToSvg(src, { step: ifLine });
    expect(labels(atFold)).toEqual(['reserve', 'charge']);
    expect(
      atFold.querySelectorAll('.fold-band, [class*="fold-band"]').length
    ).toBeGreaterThan(0);
    const after = renderToSvg(src, { step: lineOf(src, '-declined->') });
    expect(labels(after)).toEqual(['reserve', 'charge', 'declined']);
    expect(after.querySelectorAll('[class*="fold-band"]')).toHaveLength(0);
  });

  it('the last step draws the whole diagram', () => {
    const lastLine = lineOf(FLOW, '-done->');
    const svg = renderToSvg(FLOW, { step: lastLine });
    expect(svg.getAttribute('data-step')).toBe('8');
    svg.removeAttribute('data-step');
    svg.removeAttribute('data-step-count');
    expect(svg.outerHTML).toBe(renderToSvg(FLOW).outerHTML);
  });
});

describe('#2970 share link `st`', () => {
  const linkFor = (src: string, st: number) => {
    const url = encodeDiagramUrl(src, { viewState: { st } });
    expect(url.error).toBeUndefined();
    return decodeDiagramUrl(url.url!.slice(url.url!.indexOf('#')));
  };
  const drawn = async (dsl: string, viewState: object) => {
    const { svg } = await render(dsl, {
      theme: 'light',
      palette: 'nord',
      viewState,
    });
    return new win.DOMParser().parseFromString(svg, 'image/svg+xml')
      .documentElement;
  };

  it('stores a source line and lands at that message', async () => {
    const decoded = linkFor(FLOW, lineOf(FLOW, '-retry->'));
    expect(decoded.viewState.st).toBe(lineOf(FLOW, '-retry->'));
    const svg = await drawn(decoded.dsl, decoded.viewState);
    expect(svg.getAttribute('data-step')).toBe('4');
    expect(labels(svg)).toEqual(['reserve', 'charge', 'declined', 'retry']);
  });

  it('survives a hidden tag: the same message, one step fewer before it', async () => {
    const src = [
      'sequence',
      'tag Concern',
      '  Public green',
      '  Internal gray',
      'A -order-> B concern: Public',
      'B -score-> C concern: Internal',
      'B -charge-> D concern: Public',
    ].join('\n');
    const st = lineOf(src, '-charge->');
    const svg = await drawn(src, {
      st,
      htv: { concern: ['internal'] },
    });
    expect(svg.getAttribute('data-step')).toBe('2');
    expect(labels(svg)).toEqual(['order', 'charge']);
  });

  it('falls back to the nearest message above when the line is gone', async () => {
    const st = lineOf(FLOW, '-retry->');
    const edited = FLOW.split('\n')
      .filter((l) => !l.includes('-retry->'))
      .join('\n');
    const svg = await drawn(edited, { st });
    expect(labels(svg)).toEqual(['reserve', 'charge', 'declined']);
  });
});
