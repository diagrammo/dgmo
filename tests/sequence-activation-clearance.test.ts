// ============================================================
// Activation bars must not collide with message lines
// ============================================================
//
// A bar closed by an explicit return ends on that return, which is its own
// arrow leaving it. A bar with no return has nothing of its own to end on, so
// it runs to whatever happens next — and that next message is very often one
// between two OTHER participants crossing this column, which put its line
// exactly on the bar's bottom edge and made the bar read as though it
// terminated in an arrow.
//
// Reported 2026-08-10 against a diagram where three bars did this at once.
// Note what does NOT fix it: more vertical space. The edge is pinned to the
// next message's Y, so moving that message moves the edge with it.

import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { measureText } from '../src/utils/text-measure';

let doc: Document;
beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  doc = win.document;
  for (const [key, value] of [
    ['document', doc],
    ['window', win],
    ['navigator', win.navigator],
    ['HTMLElement', win.HTMLElement],
    ['SVGElement', win.SVGElement],
  ] as const) {
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
});

const palette = getPalette('nord').light;

function render(input: string): SVGSVGElement {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  doc.body.appendChild(container);
  renderSequenceDiagram(container, parsed, palette, false, undefined, {
    exportWidth: 1400,
  });
  const svg = container.querySelector('svg')!;
  doc.body.removeChild(container);
  return svg;
}

interface Bar {
  x: number;
  w: number;
  top: number;
  bottom: number;
}

/** The activation rectangles, deduplicated across the mask/fill pair. */
function activationBars(svg: SVGSVGElement): Bar[] {
  const seen = new Set<string>();
  const bars: Bar[] = [];
  for (const rect of svg.querySelectorAll('rect')) {
    const x = Number(rect.getAttribute('x'));
    const y = Number(rect.getAttribute('y'));
    const w = Number(rect.getAttribute('width'));
    const h = Number(rect.getAttribute('height'));
    // Activation bars are the only narrow, tall rects on the canvas
    if (!(w > 8 && w < 14 && h > 5)) continue;
    const key = `${x},${y},${h}`;
    if (seen.has(key)) continue;
    seen.add(key);
    bars.push({ x, w, top: y, bottom: y + h });
  }
  return bars;
}

/** Horizontal message lines, as (y, left, right). */
function messageLines(
  svg: SVGSVGElement
): Array<{ y: number; left: number; right: number }> {
  return [...svg.querySelectorAll('line')]
    .map((l) => ({
      y1: Number(l.getAttribute('y1')),
      y2: Number(l.getAttribute('y2')),
      x1: Number(l.getAttribute('x1')),
      x2: Number(l.getAttribute('x2')),
    }))
    .filter((l) => Math.abs(l.y1 - l.y2) < 0.6 && Math.abs(l.x2 - l.x1) > 20)
    .map((l) => ({
      y: l.y1,
      left: Math.min(l.x1, l.x2),
      right: Math.max(l.x1, l.x2),
    }));
}

/**
 * Every case of a message line sitting on the edge of a bar it does not
 * belong to. A line that STARTS or ENDS at the bar's column is that bar's own
 * arrow and is supposed to touch it.
 */
function edgeCollisions(svg: SVGSVGElement, tolerance = 3): string[] {
  const found: string[] = [];
  for (const bar of activationBars(svg)) {
    for (const line of messageLines(svg)) {
      if (line.left >= bar.x + bar.w || line.right <= bar.x) continue;
      const isOwnArrow =
        Math.abs(line.left - (bar.x + bar.w)) < 14 ||
        Math.abs(line.right - bar.x) < 14;
      if (isOwnArrow) continue;
      if (
        Math.abs(line.y - bar.top) <= tolerance ||
        Math.abs(line.y - bar.bottom) <= tolerance
      ) {
        found.push(
          `bar x=${bar.x} ${bar.top}..${bar.bottom} vs line y=${line.y}`
        );
      }
    }
  }
  return found;
}

describe('activation bars and message lines', () => {
  // The reported diagram, reduced: one caller fanning out to several callees,
  // none of them returning, with later messages crossing the columns of the
  // earlier ones. Camera→Store crosses Cache's column; Camera→Audit crosses
  // Screen's.
  const fanOut = [
    'Fan -show-> Camera',
    'Camera -getInventory-> Cache',
    'Camera -showCount-> Store',
    'Camera -hello-> Screen',
    'Camera -validate-> Audit',
  ].join('\n');

  it('keeps a message line off the edge of a bar it is only passing', () => {
    expect(edgeCollisions(render(fanOut))).toEqual([]);
  });

  it('stops an unreturned bar short of the next message', () => {
    const svg = render(fanOut);
    const bars = activationBars(svg).sort((a, b) => a.top - b.top);
    const lines = messageLines(svg).map((l) => l.y);
    // Every bar here is closed implicitly, so no bottom edge may land on a
    // message line — including its own column's later traffic
    for (const bar of bars) {
      for (const y of lines) {
        expect(Math.abs(bar.bottom - y)).toBeGreaterThan(2);
      }
    }
  });

  it('still gives every bar a visible height', () => {
    for (const bar of activationBars(render(fanOut))) {
      expect(bar.bottom - bar.top).toBeGreaterThan(10);
    }
  });

  it('leaves a bar closed by an explicit return ending on that return', () => {
    // The labeled return survives into the layout, so it is the bar's own
    // arrow and the bar is supposed to end exactly on it.
    const svg = render(
      ['Fan -show-> Camera', 'Camera -ok-> Fan', 'Fan -again-> Camera'].join(
        '\n'
      )
    );
    const bars = activationBars(svg).sort((a, b) => a.top - b.top);
    expect(bars.length).toBeGreaterThan(0);
    const lines = messageLines(svg).map((l) => l.y);
    const first = bars[0]!;
    expect(lines.some((y) => Math.abs(y - first.bottom) < 0.6)).toBe(true);
  });

  it('holds for nested calls and self-calls too', () => {
    const nested = [
      'Fan -show-> Camera',
      'Camera -query-> Store',
      'Store -check-> Store',
      'Camera -log-> Audit',
      'Camera -sweep-> Store',
    ].join('\n');
    expect(edgeCollisions(render(nested))).toEqual([]);
  });
});

/**
 * Every message label whose text box overlaps a bar it is only passing. The
 * box is the 12px label's glyphs plus the 2px of its 4px stroke halo that
 * reaches past them; a bar at either end of the label's own arrow is
 * excluded, since that arrow is supposed to touch it.
 */
function labelCollisions(svg: SVGSVGElement): string[] {
  const HALO = 2;
  const ASCENT = 12;
  const DESCENT = 3;
  const found: string[] = [];
  const arrows = new Map<string, { left: number; right: number }>();
  for (const l of svg.querySelectorAll('line[data-step-index]')) {
    const x1 = Number(l.getAttribute('x1'));
    const x2 = Number(l.getAttribute('x2'));
    arrows.set(l.getAttribute('data-step-index')!, {
      left: Math.min(x1, x2),
      right: Math.max(x1, x2),
    });
  }
  for (const label of svg.querySelectorAll('text.message-label')) {
    const arrow = arrows.get(label.getAttribute('data-step-index')!);
    if (!arrow) continue;
    const text = label.textContent ?? '';
    const size = Number(label.getAttribute('font-size'));
    const w = measureText(text, size);
    const cx = Number(label.getAttribute('x'));
    const base = Number(label.getAttribute('y'));
    const box = {
      left: cx - w / 2 - HALO,
      right: cx + w / 2 + HALO,
      top: base - ASCENT - HALO,
      bottom: base + DESCENT + HALO,
    };
    for (const bar of activationBars(svg)) {
      const isOwnArrow =
        Math.abs(arrow.left - (bar.x + bar.w)) < 14 ||
        Math.abs(arrow.right - bar.x) < 14;
      if (isOwnArrow) continue;
      if (box.right <= bar.x || box.left >= bar.x + bar.w) continue;
      if (box.bottom <= bar.top || box.top >= bar.bottom) continue;
      found.push(
        `"${text}" ${box.top.toFixed(1)}..${box.bottom.toFixed(1)} vs bar x=${bar.x} ${bar.top}..${bar.bottom}`
      );
    }
  }
  return found;
}

describe('activation bars and message labels', () => {
  // Reported 2026-09-29 (tracker #972): Service's bar from `App -store->
  // Service` has no return, so it runs to the next row, and that row's label,
  // centred over Service's column, sat on the bar's bottom end. The decided
  // fix adds room under the bar, before the row whose label would cross it.
  const reported = [
    'sequence How TM Does Biometric Entry',
    'App',
    'Kiosk',
    'Service',
    'BiometricDB',
    'TicketInventory',
    '',
    '== Registration ==',
    'Fan -register face-> App',
    'App -store-> Service',
    'Service -store-> BiometricDB',
    '',
    '== Ingress ==',
    'Kiosk -scan face-> Fan',
    'Kiosk -check it-> Service',
    'Service -get id from face-> BiometricDB',
  ].join('\n');

  it('keeps a crossing label off the end of an unreturned bar', () => {
    expect(labelCollisions(render(reported))).toEqual([]);
  });

  it('keeps the bar ending where it did, and moves the row down instead', () => {
    // The same diagram with the crossing message unlabeled needs no room, so
    // it shows where the bar ended and where the row sat before the room.
    const unlabeled = reported.replace(
      'Kiosk -scan face-> Fan',
      'Kiosk -> Fan'
    );
    const crossing = (svg: SVGSVGElement) => {
      const line = svg.querySelector('line[data-from="Kiosk"][data-to="Fan"]')!;
      const mid =
        (Number(line.getAttribute('x1')) + Number(line.getAttribute('x2'))) / 2;
      const bar = activationBars(svg).find(
        (b) => b.x <= mid && mid <= b.x + b.w
      )!;
      return { y: Number(line.getAttribute('y1')), bar };
    };
    const before = crossing(render(unlabeled));
    const after = crossing(render(reported));
    expect(after.bar.bottom).toBeCloseTo(before.bar.bottom, 5);
    expect(after.y).toBeGreaterThan(before.y);
    expect(edgeCollisions(render(reported))).toEqual([]);
  });

  it('adds no room when no label crosses an unreturned bar', () => {
    // A label that does not reach the bar's column needs no extra space
    const plain = ['A -call-> B', 'B -next-> C', 'A -back-> B'].join('\n');
    const lines = messageLines(render(plain))
      .map((l) => l.y)
      .sort((a, b) => a - b);
    const gaps = lines.slice(1).map((y, i) => y - lines[i]!);
    for (const gap of gaps) expect(gap).toBe(35);
  });
});

// ============================================================
// The last unreturned call still gets a bar (#1436)
// ============================================================
//
// A bar with no return ends where the next step sits. The diagram's last call
// has no next step, so its end clamped back onto its own start and the bar drew
// 0 tall — inferred, and invisible. It now ends where a next step WOULD sit.

describe('activation bar on the last unreturned call', () => {
  // Exactly what the reporter had, from the app (#1436).
  const reported = [
    'sequence Guest Checkout',
    '// high level',
    '',
    '== Buy Tickets ==',
    'Fan -fill cart-> MPV',
    'Fan -guest checkout-> MPV',
    'note',
    '  - ReCaptcha',
    '  - Real-Time Fraud',
    'MPV -checkout-> PV',
    'PV -send email-> Mandril',
    'note Has to be branded for client',
    '',
    '== Access Tickets in MPV ==',
    'Fan -get email-> Mandril',
    'Fan -follow link-> MPV',
    'Fan -authenticate-> MPV',
    'note  Fan needs to auth or create an account',
    'Fan -ticket access-> MPV',
  ].join('\n');

  const height = (b: Bar): number => b.bottom - b.top;

  it('draws the last call its bar, as tall as an earlier unreturned one', () => {
    const bars = activationBars(render('A -one-> B\nA -last-> B'));
    expect(bars).toHaveLength(2);
    const [first, last] = [...bars].sort((a, b) => a.top - b.top);
    expect(height(first!)).toBeGreaterThan(0);
    expect(height(last!)).toBeCloseTo(height(first!), 5);
  });

  it("draws the reporter's 'ticket access' bar where that arrow lands", () => {
    const svg = render(reported);
    const lastLine = Math.max(...messageLines(svg).map((l) => l.y));
    const bar = activationBars(svg).find(
      (b) => Math.abs(b.top - lastLine) < 0.5
    );
    expect(bar).toBeDefined();
    const shortBar = activationBars(render('A -one-> B\nA -last-> B'))[0]!;
    expect(height(bar!)).toBeGreaterThan(0);
    expect(height(bar!)).toBeCloseTo(height(shortBar), 5);
  });

  it('covers its own outgoing last message on the sender', () => {
    // B is still busy when it calls C, so B's bar runs past that arrow.
    const svg = render('A -ask-> B\nB -fetch-> C');
    const lastLine = Math.max(...messageLines(svg).map((l) => l.y));
    const bars = activationBars(svg);
    expect(bars).toHaveLength(2);
    for (const bar of bars) expect(bar.bottom).toBeGreaterThan(lastLine);
  });

  it('still draws no bar when the last message is a return or async', () => {
    expect(activationBars(render('A -ask-> B\nB -ok-> A'))).toHaveLength(1);
    expect(activationBars(render('A -ping~> B'))).toHaveLength(0);
  });

  it('leaves a bar opened inside a collapsed section 0 tall, as before', () => {
    // C's call to D and D's to E are hidden; their bars clamp onto the last
    // visible step, which is not theirs, so they must not grow (review r1).
    const input = [
      'A -a-> B',
      '== S1 ==',
      'B -b-> C',
      '== S2 ==',
      'C -c-> D',
      'D -d-> E',
    ].join('\n');
    const parsed = parseSequenceDgmo(input);
    expect(parsed.error).toBeNull();
    const s2 = parsed.elements.find(
      (el) => el.kind === 'section' && el.label === 'S2'
    )!.lineNumber;
    const container = doc.createElement('div') as unknown as HTMLDivElement;
    doc.body.appendChild(container);
    renderSequenceDiagram(container, parsed, palette, false, undefined, {
      exportWidth: 1400,
      collapsedSections: new Set([s2]),
    });
    const drawn = new Set(
      [...container.querySelectorAll('rect.activation')]
        .filter((r) => Number(r.getAttribute('height')) > 0)
        .map((r) => r.getAttribute('data-participant-id'))
    );
    doc.body.removeChild(container);
    expect([...drawn].sort()).toEqual(['B', 'C']);
  });
});

// #2666: a bar with no return of its own ran to the next message wherever
// that was — into the next block's frame. And an async arrow pushed a bar
// that a later return popped, stealing an earlier sync call's bar.
describe('activation bars and block frames (#2666)', () => {
  const reported = [
    'MPV -apiCall-> CloudArmor',
    'CloudArmor -assess-> reCAPTCHAv3',
    'reCAPTCHAv3 ~score~> CloudArmor',
    'CloudArmor -thresholdCheck-> CloudArmor',
    '',
    'if pass',
    '  CloudArmor ~apiCall~> API',
    '  API -response-> MPV',
    '',
    'if fail',
    '  CloudArmor ~error~> MPV',
  ].join('\n');

  function frames(svg: SVGSVGElement): Array<{ top: number; bottom: number }> {
    return [...svg.querySelectorAll('rect.block-frame')].map((r) => {
      const y = Number(r.getAttribute('y'));
      return { top: y, bottom: y + Number(r.getAttribute('height')) };
    });
  }

  it('ends a bar with no return inside the block it started in', () => {
    const svg = render(reported);
    const [pass, fail] = frames(svg);
    expect(pass).toBeDefined();
    expect(fail).toBeDefined();
    const inPass = activationBars(svg).filter(
      (b) => b.top > pass!.top && b.top < pass!.bottom
    );
    expect(inPass.length).toBeGreaterThan(0);
    for (const bar of inPass) {
      expect(bar.bottom).toBeLessThanOrEqual(pass!.bottom);
    }
  });

  it('gives an async arrow no bar, and lets it take none', () => {
    const svg = render(
      [
        'A -call-> B',
        'B -ask-> C',
        'C ~answer~> B',
        'B -next-> D',
        'E -end-> A',
      ].join('\n')
    );
    const lines = messageLines(svg);
    const answerY = lines[2]!.y;
    const callY = lines[0]!.y;
    // B's bar starts at its own call, not at the async answer.
    const bars = activationBars(svg);
    expect(bars.some((b) => Math.abs(b.top - callY) < 2)).toBe(true);
    expect(bars.some((b) => Math.abs(b.top - answerY) < 2)).toBe(false);
  });
});

// #2824: the #2666 clamp stopped a bar at its block's edge even when the
// same participant sent a later call after the block, while the call stack
// still held the bar open — the later call left from a bare lifeline.
describe('a bar whose participant carries on after its block (#2824)', () => {
  /** The bar on the column a message's arrow leaves from, at that arrow. */
  function barUnder(svg: SVGSVGElement, msgIndex: number): Bar | undefined {
    const l = svg.querySelector(`line[data-msg-index="${msgIndex}"]`)!;
    const y = Number(l.getAttribute('y1'));
    const x = Number(l.getAttribute('x1'));
    return activationBars(svg).find(
      (b) =>
        y >= b.top - 0.5 &&
        y <= b.bottom + 0.5 &&
        x >= b.x - 1 &&
        x <= b.x + b.w + 1
    );
  }
  function frameBottoms(svg: SVGSVGElement): number[] {
    return [...svg.querySelectorAll('rect.block-frame')].map(
      (r) => Number(r.getAttribute('y')) + Number(r.getAttribute('height'))
    );
  }

  it('runs the bar on to a later call after the block, callers with it', () => {
    const svg = render(
      [
        'A -apiCall-> B',
        'if pass',
        '  B -forward-> C',
        '  C -> D',
        'D -> E',
        'D -> F',
      ].join('\n')
    );
    const [frameBottom] = frameBottoms(svg);
    // D's later calls leave from D's bar, which crosses the frame's edge.
    const dBar = barUnder(svg, 3);
    expect(dBar).toBeDefined();
    expect(dBar!.top).toBeLessThan(frameBottom!);
    expect(barUnder(svg, 4)).toEqual(dBar);
    // C called D and waits on it, so C's bar runs past the frame too.
    const lastY = Number(
      svg.querySelector('line[data-msg-index="4"]')!.getAttribute('y1')
    );
    const cBar = barUnder(svg, 2);
    expect(cBar).toBeDefined();
    expect(cBar!.bottom).toBeGreaterThanOrEqual(lastY);
  });

  it('runs into a later block to reach the call, and stops in it', () => {
    const svg = render(
      [
        'A -apiCall-> B',
        'if pass',
        '  B -> C',
        'if ok',
        '  C -> D',
        'E -> F',
      ].join('\n')
    );
    const [, okBottom] = frameBottoms(svg);
    const cBar = barUnder(svg, 2);
    expect(cBar).toBeDefined();
    // C's bar reaches its call inside `if ok`, then stays inside that frame.
    expect(cBar!.bottom).toBeLessThanOrEqual(okBottom!);
    const cToD = svg.querySelector('line[data-msg-index="2"]')!;
    expect(cBar!.bottom).toBeGreaterThan(Number(cToD.getAttribute('y1')));
  });
});

// #2682: an arrow sent after a self-call left from the ended self-call bar's
// offset, not from the bar beneath it. And an `else` branch was laid out as
// if it followed the `if` branch, so the `if` branch's returns had closed the
// bars the `else` branch still holds.
describe('activation bars across a self-call and an else branch (#2682)', () => {
  const source = (fail: string): string =>
    [
      'User -Clicks-> MPV',
      'MPV -apiCall-> CloudArmor',
      'CloudArmor -assess-> reCAPTCHAv3',
      'reCAPTCHAv3 -score-> CloudArmor',
      'CloudArmor -thresholdCheck-> CloudArmor',
      '',
      'if pass',
      '  CloudArmor ~forward~> API',
      '  API -response-> MPV',
      fail,
      '  CloudArmor ~error~> MPV',
    ].join('\n');

  /** True when (x, y) lies on a vertical edge of some bar. */
  function onBar(bars: Bar[], x: number, y: number): boolean {
    return bars.some(
      (b) =>
        y >= b.top - 0.5 &&
        y <= b.bottom + 0.5 &&
        (Math.abs(x - b.x) < 1 || Math.abs(x - (b.x + b.w)) < 1)
    );
  }

  /** A message's arrow: its Y and the X it leaves from and arrives at. */
  function arrow(svg: SVGSVGElement, msgIndex: number) {
    const l = svg.querySelector(`line[data-msg-index="${msgIndex}"]`)!;
    return {
      y: Number(l.getAttribute('y1')),
      from: Number(l.getAttribute('x1')),
      to: Number(l.getAttribute('x2')),
    };
  }

  it('starts an arrow after a self-call on the bar beneath it', () => {
    const svg = render(source('else'));
    const bars = activationBars(svg);
    const forward = arrow(svg, 5);
    expect(onBar(bars, forward.from, forward.y)).toBe(true);
  });

  it('gives both ends of an else-branch arrow a bar', () => {
    const svg = render(source('else'));
    const bars = activationBars(svg);
    const error = arrow(svg, 7);
    expect(onBar(bars, error.from, error.y)).toBe(true);
    expect(onBar(bars, error.to, error.y)).toBe(true);
  });

  it('leaves two separate if blocks sequential', () => {
    const svg = render(source('if fail'));
    const bars = activationBars(svg);
    const error = arrow(svg, 7);
    expect(onBar(bars, error.from, error.y)).toBe(false);
  });
});

// #2828: a bar with no reply ran on through the section heading below it to
// the first call of the next section, though nothing it was part of happened
// there. It now stops in its own section; a bar whose participant still
// calls under the heading carries on across it, as #2824 wants for frames.
describe('a bar with no reply and a section heading (#2828)', () => {
  function sectionBandTop(svg: SVGSVGElement): number {
    const band = svg.querySelector('rect.section-divider')!;
    return Number(band.getAttribute('y'));
  }

  it('stops in its own section when nothing it waits on happens under the next heading', () => {
    const svg = render(
      ['A -first-> B', 'A -pick-> C', '== Next ==', 'D -> E'].join('\n')
    );
    const top = sectionBandTop(svg);
    // The bars that start above the heading: B's and C's.
    const bars = activationBars(svg).filter((b) => b.top < top);
    expect(bars).toHaveLength(2);
    for (const b of bars) expect(b.bottom).toBeLessThan(top);
    // As tall as the bar of the plain call above it.
    const heights = bars.map((b) => b.bottom - b.top);
    expect(new Set(heights).size).toBe(1);
  });

  it('runs across the heading when its participant still calls under it', () => {
    const svg = render(
      ['A -apiCall-> B', '== Next ==', 'B -> C', 'D -> E'].join('\n')
    );
    const top = sectionBandTop(svg);
    const l = svg.querySelector('line[data-msg-index="1"]')!;
    const y = Number(l.getAttribute('y1'));
    const x = Number(l.getAttribute('x1'));
    const bBar = activationBars(svg).find(
      (b) => x >= b.x - 1 && x <= b.x + b.w + 1 && b.top < top
    );
    expect(bBar).toBeDefined();
    expect(bBar!.bottom).toBeGreaterThanOrEqual(y);
  });
});
