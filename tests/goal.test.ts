import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseGoal } from '../src/goal/parser';
import { renderGoal, bandRamp, statusIndex } from '../src/goal/renderer';
import { render } from '../src/render';
import { getPalette } from '../src/palettes';
import { mix, themeBaseBg } from '../src/palettes/color-utils';
import { resolveColor } from '../src/colors';
import { getRenderCategory } from '../src/dgmo-router';
import { measureText } from '../src/utils/text-measure';
import { measureGrowth } from './perf-helpers';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  for (const [key, value] of Object.entries({
    document: win.document,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
});

const nordLight = getPalette('nord').light;

function makeContainer(): HTMLDivElement {
  const c = document.createElement('div');
  Object.defineProperty(c, 'clientWidth', { value: 800 });
  Object.defineProperty(c, 'clientHeight', { value: 600 });
  return c as HTMLDivElement;
}

function texts(svg: SVGSVGElement): string[] {
  return Array.from(svg.querySelectorAll('text')).map(
    (t) => t.textContent ?? ''
  );
}

function errors(diagnostics: readonly { severity: string }[]): unknown[] {
  return diagnostics.filter((d) => d.severity === 'error');
}

// The bar's parts, addressed by what they ARE. These were `querySelectorAll(
// 'rect')[2]` until 2026-08-17, and the clipPath the fill now lives behind
// carries a rect of its own — so an index that meant "the fill" quietly began
// meaning something else, and two tests failed for a reason unrelated to what
// they were checking.
function barTrack(container: HTMLDivElement): SVGRectElement {
  return container.querySelector('.goal-bar > rect') as SVGRectElement;
}

/** The fill region. Lives inside the clip group; the level marker follows it. */
function barFill(container: HTMLDivElement): SVGRectElement {
  const rects = container.querySelectorAll('.goal-bar g[clip-path] rect');
  expect(rects.length).toBeGreaterThanOrEqual(1);
  return rects[0] as SVGRectElement;
}

/** The level edge (the fill's rounded end, stroked), or null at 100%. */
function barLevel(container: HTMLDivElement): SVGPathElement | null {
  return container.querySelector(
    '.goal-bar g[clip-path] path'
  ) as SVGPathElement | null;
}

/** How far the fill reaches along the track, in px from the track's left. */
function fillReach(container: HTMLDivElement, fill?: Element): number {
  const f = fill ?? barFill(container);
  const trackX = Number(barTrack(container).getAttribute('x'));
  return Number(f.getAttribute('x')) + Number(f.getAttribute('width')) - trackX;
}

// ============================================================
// Parser
// ============================================================

describe('goal parser — basic', () => {
  it('parses title, now, target, default bar mode', () => {
    const r = parseGoal(`goal Books this month
actual 3
target 5`);
    expect(r.type).toBe('goal');
    expect(r.title).toBe('Books this month');
    expect(r.mode).toBe('bar');
    expect(r.measures[0]!.actual).toBe(3);
    expect(r.measures[0]!.target).toBe(5);
    expect(r.measures[0]!.hasTarget).toBe(true);
    expect(r.error).toBeNull();
    expect(errors(r.diagnostics)).toHaveLength(0);
  });

  it('selects thermometer mode via bare flag', () => {
    const r = parseGoal(`goal Marathon Fund ($)
thermometer
actual 6400
target 10000`);
    expect(r.mode).toBe('thermometer');
    expect(r.measures[0]!.actual).toBe(6400);
    expect(r.measures[0]!.target).toBe(10000);
  });

  it('selects gauge mode via bare flag', () => {
    const r = parseGoal(`goal Quarterly Quota
gauge
actual 64
target 100`);
    expect(r.mode).toBe('gauge');
  });

  it('honors underscore and comma grouping separators', () => {
    const ok = parseGoal(`goal Fund\nactual 6_400\ntarget 10_000`);
    expect(ok.measures[0]!.actual).toBe(6400);
    expect(ok.measures[0]!.target).toBe(10000);

    // Commas group thousands here just as they do on bar/pie/funnel/treemap.
    const commas = parseGoal(`goal Fund\nactual 6,400\ntarget 1,000,000`);
    expect(errors(commas.diagnostics).length).toBe(0);
    expect(commas.measures[0]!.actual).toBe(6400);
    expect(commas.measures[0]!.target).toBe(1000000);

    // Malformed grouping is still rejected rather than truncated to `6`.
    const bad = parseGoal(`goal Fund\nactual 6,40\ntarget 10000`);
    expect(errors(bad.diagnostics).length).toBeGreaterThan(0);
  });

  it('peels a trailing color token from the title (§1.5)', () => {
    const r = parseGoal(`goal Marathon Fund ($) green\nactual 1\ntarget 2`);
    expect(r.title).toBe('Marathon Fund ($)');
    expect(r.measures[0]!.color).toBeDefined();
  });

  it('rejects a non-goal first line', () => {
    const r = parseGoal(`pyramid Nope\nactual 1\ntarget 2`);
    expect(r.error).toMatch(/Expected "goal/);
  });
});

describe('goal parser — options', () => {
  it('parses no-percent / no-value / fill-solid / no-title flags', () => {
    const r = parseGoal(`goal T
no-percent
no-value
fill-solid
no-title
actual 1
target 4`);
    expect(r.options.noPercent).toBe(true);
    expect(r.options.noValue).toBe(true);
    expect(r.options.fillMode).toBe('solid');
    expect(r.options.noTitle).toBe(true);
  });

  it('removed `no-note` warns W_UNKNOWN_DIRECTIVE and has no effect', () => {
    expect(parseGoal(`goal T\nactual 1\ntarget 4`).options.noNote).toBe(false);
    const r = parseGoal(`goal T\nno-note\nactual 1\ntarget 4\nnote\n  hi crew`);
    expect(r.options.noNote).toBe(false);
    expect(r.diagnostics.map((d) => d.code)).toContain('W_UNKNOWN_DIRECTIVE');
  });

  it('parses canonical no-notes flag (decision #48)', () => {
    const r = parseGoal(
      `goal T\nno-notes\nactual 1\ntarget 4\nnote\n  hi crew`
    );
    expect(r.options.noNote).toBe(true);
    expect(r.description).toBe('hi crew');
    expect(r.diagnostics).toHaveLength(0);
  });

  it('parses no-auto-color flag (defaults false)', () => {
    expect(parseGoal(`goal T\nactual 1\ntarget 4`).options.noAutoColor).toBe(
      false
    );
    const r = parseGoal(`goal T\nno-auto-color\nactual 1\ntarget 4`);
    expect(r.options.noAutoColor).toBe(true);
  });

  it('parses a `note` free-text description', () => {
    const r = parseGoal(`goal T
thermometer
actual 34
target 50
note Great job crew, one more push to the goal`);
    expect(r.description).toBe('Great job crew, one more push to the goal');
    expect(r.diagnostics.some((d) => /Unrecognized/.test(d.message))).toBe(
      false
    );
  });

  it('description defaults to null', () => {
    const r = parseGoal(`goal T\nactual 1\ntarget 4`);
    expect(r.description).toBeNull();
  });

  it('parses a `note` block with indented multi-line markdown body', () => {
    const r = parseGoal(`goal T
actual 1
target 4
note
  Great Job! We just need reports from:
  - Seattle
  - Columbus *almost there!*`);
    expect(r.description).toBe(
      'Great Job! We just need reports from:\n- Seattle\n- Columbus *almost there!*'
    );
    expect(r.diagnostics.some((d) => /Indented content/.test(d.message))).toBe(
      false
    );
    expect(r.diagnostics.some((d) => /Unrecognized/.test(d.message))).toBe(
      false
    );
  });

  it('warns on indented content (single-value type)', () => {
    const r = parseGoal(`goal T\nactual 1\ntarget 4\n  child ignored`);
    expect(r.diagnostics.some((d) => /Indented content/.test(d.message))).toBe(
      true
    );
  });
});

describe('goal parser — edge cases', () => {
  it('missing target → error diagnostic but no fatal error (shell renders)', () => {
    const r = parseGoal(`goal T\nactual 3`);
    expect(r.measures[0]!.hasTarget).toBe(false);
    expect(r.error).toBeNull();
    expect(errors(r.diagnostics).length).toBeGreaterThan(0);
  });

  it('target ≤ 0 → error diagnostic, hasTarget false', () => {
    const r = parseGoal(`goal T\nactual 3\ntarget 0`);
    expect(r.measures[0]!.hasTarget).toBe(false);
    expect(errors(r.diagnostics).length).toBeGreaterThan(0);
  });

  it('missing actual → warning, treated as 0', () => {
    const r = parseGoal(`goal T\ntarget 5`);
    expect(r.measures[0]!.actual).toBe(0);
    expect(
      r.diagnostics.some(
        (d) => d.severity === 'warning' && /actual/.test(d.message)
      )
    ).toBe(true);
  });
});

// ============================================================
// Router
// ============================================================

describe('goal router', () => {
  it('goal is a visualization render category', () => {
    expect(getRenderCategory('goal')).toBe('visualization');
  });
});

// ============================================================
// Renderer
// ============================================================

describe('goal renderer — faces', () => {
  it('bar: renders track + fill rects and truthful labels', () => {
    const parsed = parseGoal(`goal Books\nactual 3\ntarget 5`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    expect(svg).not.toBeNull();
    expect(svg.querySelectorAll('rect').length).toBeGreaterThanOrEqual(3); // bg + track + fill
    const all = texts(svg).join(' ');
    // Bar shows the raw now value (inside the fill) + target (right of bar).
    expect(all).toContain('3');
    expect(all).toContain('5');
  });

  // ── The fill is clipped, and its right end rounded without a lens ─────
  //
  // A goal bar at 3 of 250 used to draw its fill as a vertical LENS floating at
  // the left of the track. The fill rect asked for the track's `rx 26` at
  // whatever width it had, and SVG clamps `rx` to half the width while `ry`,
  // unspecified and inheriting `rx`, clamps to half the HEIGHT — so a 7.44 × 52
  // rect came out `rx 3.72, ry 26`. Anything under `2r` did it, which is 8.4% of
  // target, so it was a band of ordinary values rather than an edge case.
  //
  // The fill now rounds its right end like the track, so it carries `rx` AND
  // `ry` explicitly and starts `2r` left of the track: never narrower than
  // `2r`, so the clamp that made the lens never engages. These assert that
  // shape at every width, including the 1-of-250 sliver.
  it('bar: the rounded fill is never narrower than 2r, at any value', () => {
    for (const now of [1, 3, 25, 125, 249, 250]) {
      const c = makeContainer();
      renderGoal(
        c,
        parseGoal(`goal R\nactual ${now}\ntarget 250`),
        nordLight,
        false
      );
      const fill = barFill(c);
      expect(fill.getAttribute('rx'), `now ${now}`).toBe('26');
      expect(fill.getAttribute('ry'), `now ${now}`).toBe('26');
      expect(Number(fill.getAttribute('width')), `now ${now}`).toBeGreaterThan(
        52
      );
      expect(fillReach(c, fill), `now ${now}`).toBeCloseTo(
        (620 * now) / 250,
        5
      );
    }
  });

  it('bar: the fill is clipped to the track, which is what rounds it', () => {
    const c = makeContainer();
    renderGoal(c, parseGoal(`goal R\nactual 3\ntarget 250`), nordLight, false);
    const clip = c.querySelector('.goal-bar clipPath rect')!;
    // The clip IS the track: same width and the track's radius.
    expect(clip.getAttribute('width')).toBe('620');
    expect(clip.getAttribute('rx')).toBe('26');
    const group = c.querySelector('.goal-bar g[clip-path]')!;
    expect(group.getAttribute('clip-path')).toContain(
      c.querySelector('.goal-bar clipPath')!.getAttribute('id')!
    );
  });

  // ── The value label knows which surface it is sitting on ──────────
  //
  // It rides inside the fill, right-aligned to the level — until the fill is
  // too narrow to hold the glyphs, when it moves outside and switches from the
  // fill's accent to the ordinary text colour. It used to be pinned at a fixed
  // 52px and stay accent-coloured, so at a low fill it was the bar's own accent
  // read against the bare grey track (#280).

  /** The value label — the only 24px text in the bar. */
  function barValue(container: HTMLDivElement): SVGTextElement {
    const t = Array.from(container.querySelectorAll('.goal-bar text')).find(
      (el) => el.getAttribute('font-size') === '24'
    );
    expect(t).toBeDefined();
    return t as SVGTextElement;
  }

  it('bar: the value rides inside the fill, in the accent, when there is room', () => {
    const c = makeContainer();
    renderGoal(
      c,
      parseGoal(`goal R\nactual 125\ntarget 250`),
      nordLight,
      false
    );
    const fill = barFill(c);
    const fillRight =
      Number(fill.getAttribute('x')) + Number(fill.getAttribute('width'));
    const value = barValue(c);
    expect(value.getAttribute('text-anchor')).toBe('end');
    expect(Number(value.getAttribute('x'))).toBeLessThan(fillRight);
    // Same paint as the level edge — the fill's own accent.
    expect(value.getAttribute('fill')).toBe(
      barLevel(c)!.getAttribute('stroke')
    );
  });

  it('bar: at a low fill the value moves outside and drops the accent', () => {
    const c = makeContainer();
    renderGoal(c, parseGoal(`goal R\nactual 3\ntarget 250`), nordLight, false);
    const fill = barFill(c);
    const fillRight =
      Number(fill.getAttribute('x')) + Number(fill.getAttribute('width'));
    const value = barValue(c);
    expect(value.getAttribute('text-anchor')).toBe('start');
    expect(Number(value.getAttribute('x'))).toBeGreaterThan(fillRight);
    // On the track now, so NOT the accent the fill was painted in.
    expect(value.getAttribute('fill')).not.toBe(
      barLevel(c)!.getAttribute('stroke')
    );
  });

  it('bar: the switch is measured — same fill, a wider number moves out', () => {
    const short = makeContainer();
    renderGoal(
      short,
      parseGoal(`goal R\nactual 12\ntarget 100`),
      nordLight,
      false
    );
    const long = makeContainer();
    renderGoal(
      long,
      parseGoal(`goal R\nactual 123456\ntarget 1000000`),
      nordLight,
      false
    );
    // ~12% of the track either way, within a couple of pixels.
    expect(
      Math.abs(
        Number(barFill(short).getAttribute('width')) -
          Number(barFill(long).getAttribute('width'))
      )
    ).toBeLessThan(5);
    // The short one still fits inside; the wider one does not.
    expect(barValue(short).getAttribute('text-anchor')).toBe('end');
    expect(barValue(long).getAttribute('text-anchor')).toBe('start');
  });

  it('bar: a level edge marks how far the fill has come, except when full', () => {
    const partial = makeContainer();
    renderGoal(
      partial,
      parseGoal(`goal R\nactual 125\ntarget 250`),
      nordLight,
      false
    );
    // The level traces the fill's rounded right end: its arc starts at the
    // cap's centre line, one radius left of how far the fill reaches.
    const level = barLevel(partial)!;
    expect(level).not.toBeNull();
    const fillRight =
      Number(barFill(partial).getAttribute('x')) +
      Number(barFill(partial).getAttribute('width'));
    const startX = Number(/^M\s*([-\d.]+)/.exec(level.getAttribute('d')!)![1]);
    expect(startX).toBeCloseTo(fillRight - 26, 5);

    // At 100% the level IS the track's own end; a line there would ride the
    // rounding, so there must not be one.
    const full = makeContainer();
    renderGoal(
      full,
      parseGoal(`goal R\nactual 250\ntarget 250`),
      nordLight,
      false
    );
    expect(barLevel(full)).toBeNull();
  });

  it('bar: outline mode keeps a hollow fill and still marks the level', () => {
    const c = makeContainer();
    renderGoal(
      c,
      parseGoal(`goal R\nactual 3\ntarget 250\nfill-outline`),
      nordLight,
      false
    );
    const level = barLevel(c);
    expect(level).not.toBeNull();
    // In outline mode advancement reads from the region's extent against the
    // gray track, so the level marker is the only colored thing — and it must
    // not be the same color as the hollow region behind it.
    expect(level!.getAttribute('stroke')).not.toBe(
      barFill(c).getAttribute('fill')
    );
  });

  it('thermometer: renders bulb + column silhouette and % label', () => {
    const parsed = parseGoal(
      `goal Fund\nthermometer\nactual 6400\ntarget 10000`
    );
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    expect(
      svg.querySelectorAll('.goal-thermometer path').length
    ).toBeGreaterThanOrEqual(2); // glass track + mercury
    expect(texts(svg).join(' ')).toContain('64%');
  });

  it('gauge: renders arc paths and no needle (#2096)', () => {
    const parsed = parseGoal(`goal Quota\ngauge\nactual 64\ntarget 100`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    expect(svg.querySelectorAll('path').length).toBeGreaterThanOrEqual(2); // track + value arc
    expect(svg.querySelector('circle')).toBeNull(); // no hub
    // The only lines are scale ticks and the target notch; none starts at the hub.
    const gaugeText = texts(svg).join(' ');
    expect(gaugeText).toContain('64');
    expect(gaugeText).not.toContain('%');
    expect(gaugeText).not.toContain('TARGET');
  });

  // Estimated box of a <text>, from the attributes the renderer wrote.
  // x follows text-anchor; y is the alphabetic baseline the renderer chose.
  function textBox(t: Element) {
    const size = parseFloat(t.getAttribute('font-size')!);
    const bold =
      t.getAttribute('font-weight') === 'bold' ||
      parseFloat(t.getAttribute('font-weight') ?? '400') >= 600;
    const w = measureText(t.textContent ?? '', size, { bold });
    const x = parseFloat(t.getAttribute('x')!);
    const y = parseFloat(t.getAttribute('y')!);
    const anchor = t.getAttribute('text-anchor');
    const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    const y0 = y - size * 0.73;
    return { x0, x1: x0 + w, y0, y1: y };
  }

  function overlaps(
    a: ReturnType<typeof textBox>,
    b: ReturnType<typeof textBox>
  ) {
    return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  }

  /** Pairs of text elements under `root` whose estimated boxes intersect. */
  function collisions(root: Element): string[] {
    const els = Array.from(root.querySelectorAll('text')).filter(
      (t) => t.getAttribute('font-size') && t.getAttribute('x')
    );
    const out: string[] = [];
    for (let i = 0; i < els.length; i++) {
      for (let j = i + 1; j < els.length; j++) {
        if (overlaps(textBox(els[i]!), textBox(els[j]!))) {
          out.push(`${els[i]!.textContent} x ${els[j]!.textContent}`);
        }
      }
    }
    return out;
  }

  function gaugeValueAndLabels(src: string) {
    const c = makeContainer();
    renderGoal(c, parseGoal(src), nordLight, false);
    const all = Array.from(c.querySelectorAll('.goal-gauge text'));
    const value = all.find((t) => t.getAttribute('font-weight') === 'bold')!;
    return { c, value, all };
  }

  it('gauge: a long centre value shrinks clear of every label (#690, #2096)', () => {
    for (const src of [
      `goal Q3 New Bookings (USD)\nactual 780000\ntarget 1000000\ngauge`,
      `goal Big\ngauge\nactual 7800000000\ntarget 12300000000`,
    ]) {
      const { c, value } = gaugeValueAndLabels(src);
      expect(value.textContent!.length).toBeGreaterThan(2);
      expect(collisions(c.querySelector('.goal-gauge')!)).toEqual([]);
    }
  });

  it('gauge: a short centre value keeps its full size', () => {
    // 1-2 character values never come near a label; r·0.62 binds there.
    const { value } = gaugeValueAndLabels(
      `goal Quota\ngauge\nactual 64\ntarget 100`
    );
    expect(parseFloat(value.getAttribute('font-size')!)).toBeCloseTo(
      210 * 0.62,
      5
    );
  });

  it('gauge: the centre value sits above the hub line, the target number outside the rim', () => {
    const { c } = gaugeValueAndLabels(
      `goal Quota\ngauge\nactual 64\ntarget 100\nbands\n  0 Low\n  50 Mid\n  80 High`
    );
    const all = Array.from(c.querySelectorAll('.goal-gauge text'));
    const value = textBox(all.find((t) => t.textContent === '64')!);
    const target = textBox(all.find((t) => t.textContent === '100')!);
    const arc = c.querySelector('.goal-gauge path')!.getAttribute('d')!;
    const [, cxs, cys] = /^M ([\d.-]+) ([\d.-]+) A/
      .exec(arc)!
      .map(Number) as number[];
    const cx = cxs! + 210; // the arc starts at the left foot
    const cy = cys!;
    expect(value.y1).toBeLessThanOrEqual(cy);
    const farthest = Math.max(
      ...[
        [target.x0, target.y0],
        [target.x1, target.y0],
        [target.x0, target.y1],
        [target.x1, target.y1],
      ].map(([x, y]) => Math.hypot(x! - cx, y! - cy))
    );
    const nearest = Math.min(
      ...[
        [target.x0, target.y0],
        [target.x1, target.y0],
        [target.x0, target.y1],
        [target.x1, target.y1],
      ].map(([x, y]) => Math.hypot(x! - cx, y! - cy))
    );
    expect(nearest).toBeGreaterThan(210 + 18); // beyond the arc's outer edge
    expect(farthest).toBeGreaterThan(nearest);
  });

  it('gauge: single labels 0, halfway, end; cells label 0, end and target only', () => {
    const single = gaugeValueAndLabels(
      `goal Quota\ngauge\nactual 64\ntarget 100\nbands\n  0 Low\n  130`
    );
    expect(single.all.map((t) => t.textContent)).toEqual(
      expect.arrayContaining(['0', '65', '130', '100'])
    );
    const c = makeContainer();
    renderGoal(
      c,
      parseGoal(
        `goal Fleet\ngauge\nshared-scale\n[A]\nactual 40\ntarget 100\n[B]\nactual 130\ntarget 130`
      ),
      nordLight,
      false
    );
    const cellLabels = Array.from(
      c.querySelectorAll('.goal-cell .goal-gauge text')
    ).map((t) => t.textContent);
    expect(cellLabels).not.toContain('25');
    expect(cellLabels).not.toContain('75');
    expect(cellLabels).not.toContain('TARGET');
  });

  it('gauge: no text boxes intersect on single and multi-measure gauges (#2096)', () => {
    const srcs = [
      `goal Quota\ngauge\nactual 64\ntarget 100`,
      `goal Quota\ngauge\nactual 98\ntarget 100\nbands\n  0 Low\n  50 Mid\n  80 High\n  130`,
      `goal Quota\ngauge\nactual 100\ntarget 100`,
      `goal Fleet\ngauge\nactual 130\ntarget 100\nbands\n  0 Adrift\n  50 Sailing\n  80 Battle-ready`,
      `goal Armada\ngauge\nshared-scale\nbands\n  0 Adrift\n  50 Sailing\n  80 Battle-ready\n[Black Pearl Crew]\nactual 88\ntarget 100\n[Sea Wren]\nactual 45\ntarget 100\n[Kraken]\nactual 100\ntarget 100\n[Barnacle]\nactual 12\ntarget 100\n[Duke]\nactual 71\ntarget 100\n[Sprite]\nactual 130\ntarget 100`,
    ];
    for (const src of srcs) {
      const c = makeContainer();
      renderGoal(c, parseGoal(src), nordLight, false);
      for (const gauge of Array.from(c.querySelectorAll('.goal-gauge'))) {
        expect(collisions(gauge), src).toEqual([]);
      }
    }
  });

  it('gauge: cell labels stay at or above the minimum type size at their rendered scale', () => {
    const c = makeContainer();
    renderGoal(
      c,
      parseGoal(
        `goal Fleet\ngauge\nshared-scale\n[A]\nactual 40\ntarget 100\n[B]\nactual 130\ntarget 100\n[C]\nactual 20\ntarget 100\n[D]\nactual 70\ntarget 100`
      ),
      nordLight,
      false
    );
    const svg = c.querySelector('svg')!;
    const vbW = parseFloat(svg.getAttribute('viewBox')!.split(' ')[2]!);
    const scale = Math.min(1, 800 / vbW);
    for (const t of Array.from(
      c.querySelectorAll('.goal-cell .goal-gauge text')
    )) {
      if (
        t.textContent === '40' ||
        t.textContent === '130' ||
        t.textContent === '20' ||
        t.textContent === '70'
      ) {
        // the centre value is sized by fit, not by the floor
        if (parseFloat(t.getAttribute('font-size')!) > 60) continue;
      }
      expect(
        parseFloat(t.getAttribute('font-size')!) * scale
      ).toBeGreaterThanOrEqual(10);
    }
  });

  it('gauge fill above 50% uses the minor arc, not the reflex circle', () => {
    // Regression: the semicircle sweep never exceeds 180°, so the SVG arc
    // large-arc flag must always be 0. A >0.5 test drew the reflex (major) arc
    // for any fill above 50%, ballooning it into a near-full circle.
    const parsed = parseGoal(`goal Quota\ngauge\nactual 64\ntarget 100`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    const arcs = Array.from(svg.querySelectorAll('.goal-gauge path'));
    expect(arcs.length).toBeGreaterThanOrEqual(2);
    for (const p of arcs) {
      // "M x y A rx ry x-rot large-arc sweep x y" — the 6th A-param is large-arc.
      const m = p.getAttribute('d')!.match(/A\s+\S+\s+\S+\s+\S+\s+(\d)\s+\d/);
      expect(m?.[1]).toBe('0');
    }
  });

  it('over-target: bar fill clamps to the track width', () => {
    const parsed = parseGoal(`goal Stretch\nactual 6\ntarget 5`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    expect(fillReach(c)).toBeLessThanOrEqual(
      parseFloat(barTrack(c).getAttribute('width')!) + 0.5
    );
    expect(texts(svg).join(' ')).toContain('6'); // raw now value, uncapped
  });

  it('no-percent / no-value suppress their labels', () => {
    const parsed = parseGoal(
      `goal T\nno-percent\nno-value\nactual 1\ntarget 4`
    );
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const all = texts(c.querySelector('svg')!).join(' ');
    expect(all).not.toContain('25%');
    expect(all).not.toContain('1 / 4');
  });

  it('missing target still renders a shell (track rect + now value)', () => {
    const parsed = parseGoal(`goal T\nactual 3`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    expect(svg).not.toBeNull();
    expect(svg.querySelectorAll('rect').length).toBeGreaterThanOrEqual(2); // bg + track
    expect(texts(svg).join(' ')).toContain('3');
  });

  it('bar fill-outline: meter renders hollow with the band color on the border', () => {
    // 3/5 = 60% → auto traffic-light band is orange; in outline mode that
    // color moves to the border and the meter interior is the theme base bg.
    const parsed = parseGoal(`goal Books\nfill-outline\nactual 3\ntarget 5`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const band = resolveColor('orange', nordLight);
    // Hollow interior, band color on the boundary. Since 2026-08-17 that
    // boundary is the LEVEL marker rather than a stroke on the fill: the fill
    // is clipped to the track, and a clipped stroke loses the left arc and
    // halves along the track edge.
    expect(barFill(c).getAttribute('fill')).toBe(themeBaseBg(nordLight, false));
    expect(barFill(c).getAttribute('stroke')).toBeNull();
    expect(barLevel(c)!.getAttribute('stroke')).toBe(band);
    expect(barLevel(c)!.getAttribute('stroke-width')).toBe('1.5');
  });

  it('bar default (no fill directive) keeps the 25%-tint meter unchanged', () => {
    const parsed = parseGoal(`goal Books\nactual 3\ntarget 5`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const band = resolveColor('orange', nordLight);
    expect(barFill(c).getAttribute('fill')).toBe(
      mix(band, themeBaseBg(nordLight, false), 25)
    );
    expect(barLevel(c)!.getAttribute('stroke')).toBe(band);
    expect(barLevel(c)!.getAttribute('stroke-width')).toBe('2');
  });

  it('thermometer fill-outline: mercury renders hollow, band color on the stroke', () => {
    // 6400/10000 = 64% → orange band.
    const parsed = parseGoal(
      `goal Fund\nthermometer\nfill-outline\nactual 6400\ntarget 10000`
    );
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    const paths = Array.from(svg.querySelectorAll('.goal-thermometer path'));
    const mercury = paths[1]!; // glass track, then mercury
    const band = resolveColor('orange', nordLight);
    expect(mercury.getAttribute('fill')).toBe(themeBaseBg(nordLight, false));
    expect(mercury.getAttribute('stroke')).toBe(band);
    expect(mercury.getAttribute('stroke-width')).toBe('1.5');
  });

  it('gauge fill-outline: value band renders hollow with a colored rim', () => {
    // 64/100 = 64% → orange band. Outline mode draws the value arc twice:
    // full-width band in the band color, then 3px narrower in the theme base
    // bg — a hollow band with a ~1.5px rim whose extent reads the progress.
    const parsed = parseGoal(
      `goal Quota\ngauge\nfill-outline\nactual 64\ntarget 100`
    );
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    const arcs = Array.from(svg.querySelectorAll('.goal-gauge path'));
    expect(arcs.length).toBeGreaterThanOrEqual(3); // track + rim + hollow
    const band = resolveColor('orange', nordLight);
    const rim = arcs.find((p) => p.getAttribute('stroke') === band)!;
    expect(rim).toBeTruthy();
    expect(rim.getAttribute('stroke-width')).toBe('36');
    const hollow = arcs.find(
      (p) => p.getAttribute('stroke') === themeBaseBg(nordLight, false)
    )!;
    expect(hollow).toBeTruthy();
    expect(hollow.getAttribute('stroke-width')).toBe('33');
    expect(hollow.getAttribute('d')).toBe(rim.getAttribute('d'));
  });

  it('gauge default keeps a single tinted value arc unchanged', () => {
    const parsed = parseGoal(`goal Quota\ngauge\nactual 64\ntarget 100`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    const svg = c.querySelector('svg')!;
    const arcs = Array.from(svg.querySelectorAll('.goal-gauge path'));
    expect(arcs.length).toBe(2); // track + value arc only
    const band = resolveColor('orange', nordLight);
    expect(arcs[1]!.getAttribute('stroke')).toBe(
      mix(band, themeBaseBg(nordLight, false), 25)
    );
    expect(arcs[1]!.getAttribute('stroke-width')).toBe('36');
  });

  it('sets an aria-label describing the goal', () => {
    const parsed = parseGoal(`goal Books\nactual 3\ntarget 5`);
    const c = makeContainer();
    renderGoal(c, parsed, nordLight, false);
    expect(c.querySelector('svg')!.getAttribute('aria-label')).toBe(
      'Books: 3 of 5 (60%)'
    );
  });
});

// ============================================================
// End-to-end via the real render() pipeline (routing → handler)
// ============================================================

describe('goal render() pipeline', () => {
  it('routes each face through renderForExport and emits a real SVG', async () => {
    for (const src of [
      `goal Books\nactual 3\ntarget 5`,
      `goal Fund ($)\nthermometer\nactual 6400\ntarget 10000`,
      `goal Quota\ngauge\nactual 64\ntarget 100`,
    ]) {
      const { svg } = await render(src, { theme: 'light', palette: 'slate' });
      expect(svg).toMatch(/<svg/);
      expect(svg).toContain('aria-label');
      expect(svg).not.toMatch(/Parse error/i);
    }
  });

  it('over-target renders (no error card) with a truthful 120% label', async () => {
    const { svg } = await render(`goal Stretch\nactual 6\ntarget 5`);
    expect(svg).toContain('120%');
    expect(svg).not.toMatch(/Parse error/i);
  });

  it('missing target surfaces an error-card via render() (error diagnostic)', async () => {
    const { svg, diagnostics } = await render(`goal Broken\nactual 3`);
    expect(diagnostics.some((d) => d.severity === 'error')).toBe(true);
    expect(svg).toMatch(/<svg/);
  });
});

// The note wrapper's display-length strip used lazy `.+?` for a link, so a
// whitespace-free note of `[](` was cubic in its length (#1557).
describe('goal renderer — a note of unmatched link openers', () => {
  it('renders in time linear in the note length', () => {
    const exponent = measureGrowth({
      small: 125,
      large: 1_000,
      prepare: (n) =>
        parseGoal(`goal T\nactual 1\ntarget 4\nnote ${'[]('.repeat(n)}`),
      run: (parsed) => renderGoal(makeContainer(), parsed, nordLight, false),
      limit: 1.5,
    });
    expect(exponent).toBeLessThan(1.5);
  });
});

// ── Bands (#1973) ───────────────────────────────────────────
describe('goal parser — now is renamed actual', () => {
  it('now is an error that names actual, and the value still draws', () => {
    const r = parseGoal(`goal T\nnow 3\ntarget 4`);
    const e = r.diagnostics.find((d) => /renamed "actual"/.test(d.message));
    expect(e?.severity).toBe('error');
    expect(r.measures[0]!.actual).toBe(3);
  });
});

describe('goal parser — bands', () => {
  const src = `goal Marathon Fund ($)
bands
  4000 Poor red
  6000 OK yellow
  7000 Good green
actual 6400
target 10000`;

  it('reads edges, labels and colours', () => {
    const m = parseGoal(src, nordLight).measures[0]!;
    expect(m.explicitBands).toBe(true);
    expect(m.bands.map((b) => [b.start, b.label])).toEqual([
      [4000, 'Poor'],
      [6000, 'OK'],
      [7000, 'Good'],
    ]);
    expect(m.bands[0]!.color).toBe(resolveColor('red', nordLight));
    expect(m.scaleEnd).toBe(10000);
  });

  it('label and colour are each optional; a lone colour word is a colour', () => {
    const m = parseGoal(
      `goal T\nbands\n  10\n  20 green\n  30 Fine\nactual 1\ntarget 40`,
      nordLight
    ).measures[0]!;
    expect(m.bands.map((b) => [b.label, b.color])).toEqual([
      [null, null],
      [null, resolveColor('green', nordLight)],
      ['Fine', null],
    ]);
  });

  it('percent edges are a share of target, beside plain numbers', () => {
    const m = parseGoal(
      `goal T\nbands\n  0% Poor\n  600 OK\n  80% Good\nactual 1\ntarget 1000`
    ).measures[0]!;
    expect(m.bands.map((b) => b.start)).toEqual([0, 600, 800]);
  });

  it('a percent edge with no target is an error', () => {
    const r = parseGoal(`goal T\nbands\n  80% Good\nactual 1`);
    expect(
      r.diagnostics.some((d) => /percent of the target/.test(d.message))
    ).toBe(true);
  });

  it('edges that do not ascend are an error, and the band is dropped', () => {
    const r = parseGoal(
      `goal T\nbands\n  50 A\n  40 B\n  60 C\nactual 1\ntarget 100`
    );
    expect(r.diagnostics.some((d) => /must ascend/.test(d.message))).toBe(true);
    expect(r.measures[0]!.bands.map((b) => b.label)).toEqual(['A', 'C']);
  });

  it('a last bare number closes the scale past the target', () => {
    const m = parseGoal(
      `goal T\nbands\n  4000 Poor\n  8000 Good\n  10000 Stretch\n  12000\nactual 6400\ntarget 8000`
    ).measures[0]!;
    expect(m.bands).toHaveLength(3);
    expect(m.scaleEnd).toBe(12000);
  });

  it('a closing edge below the last band start is an error', () => {
    const r = parseGoal(
      `goal T\nbands\n  40 A\n  60 B\n  50\nactual 1\ntarget 100`
    );
    expect(r.diagnostics.some((d) => /closing edge/.test(d.message))).toBe(
      true
    );
    expect(r.measures[0]!.scaleEnd).toBe(100);
  });

  it('an actual past target extends the scale only when bands are given', () => {
    const banded = parseGoal(`goal T\nbands\n  0 A\nactual 150\ntarget 100`);
    expect(banded.measures[0]!.scaleEnd).toBe(150);
    const plain = parseGoal(`goal T\nactual 150\ntarget 100`);
    expect(plain.measures[0]!.scaleEnd).toBe(100);
  });

  it('an unknown colour-like token is flagged', () => {
    const r = parseGoal(
      `goal T\nbands\n  10 Low #ff0000\nactual 1\ntarget 40`,
      nordLight
    );
    expect(r.diagnostics.length).toBeGreaterThan(0);
  });

  it('no bands block → the hidden default 0/50/80%, not explicit', () => {
    const m = parseGoal(`goal T\nactual 1\ntarget 10`).measures[0]!;
    expect(m.explicitBands).toBe(false);
    expect(m.bands.map((b) => b.start)).toEqual([0, 5, 8]);
  });
});

describe('goal bands — status lookup and ramp', () => {
  const bands = [{ start: 40 }, { start: 60 }, { start: 70 }];
  it('below the first edge has no status', () => {
    expect(statusIndex(bands, 39)).toBe(-1);
  });
  it('an edge belongs to the band it starts', () => {
    expect(statusIndex(bands, 60)).toBe(1);
  });
  it('past the last edge stays in the last band', () => {
    expect(statusIndex(bands, 1e9)).toBe(2);
  });
  it('ramps by position, worst first', () => {
    const c = (n: string): string => resolveColor(n, nordLight)!;
    expect(bandRamp(1, nordLight)).toEqual([c('green')]);
    expect(bandRamp(2, nordLight)).toEqual([c('red'), c('green')]);
    expect(bandRamp(3, nordLight)).toEqual([c('red'), c('yellow'), c('green')]);
    expect(bandRamp(4, nordLight)).toEqual([
      c('red'),
      c('orange'),
      c('yellow'),
      c('green'),
    ]);
    const five = bandRamp(5, nordLight);
    expect(five).toEqual([
      c('red'),
      c('orange'),
      c('yellow'),
      c('green'),
      c('blue'),
    ]);
    const seven = bandRamp(7, nordLight);
    expect(seven).toHaveLength(7);
    expect(seven[0]).toBe(c('red'));
    expect(seven[5]).toBe(c('green'));
    expect(seven[6]).toBe(c('blue'));
  });
});

describe('goal renderer — bands', () => {
  const draw = (src: string): SVGSVGElement => {
    const c = makeContainer();
    renderGoal(c, parseGoal(src, nordLight), nordLight, false);
    return c.querySelector('svg')!;
  };
  const banded = (extra = '', face = ''): string =>
    `goal Fund\n${face}\nbands\n  4000 Poor\n  6000 OK\n  7000 Good\nactual 6400\ntarget 10000\n${extra}`;

  for (const face of ['', 'thermometer', 'gauge']) {
    const name = face || 'bar';
    it(`${name}: draws a ribbon with one mark per zone and its labels`, () => {
      const svg = draw(banded('', face));
      const ribbon = svg.querySelector('.goal-ribbon')!;
      expect(ribbon).not.toBeNull();
      // Thermometer: a neutral unlabelled segment below the first edge
      // makes the strip continuous (#2095), so one more mark.
      expect(ribbon.querySelectorAll('rect, path')).toHaveLength(
        face === 'thermometer' ? 4 : 3
      );
      // Bar face (#2094): the bands are the track's ground and only the
      // bands wholly ahead of the actual are named; 6400 has reached Poor and
      // OK, so Good alone is named. Tube and arc still name every zone.
      expect(
        Array.from(ribbon.querySelectorAll('text')).map((t) => t.textContent)
      ).toEqual(face ? ['Poor', 'OK', 'Good'] : ['Good']);
    });
    it(`${name}: no-ribbon drops ribbon and labels`, () => {
      expect(
        draw(banded('no-ribbon', face)).querySelector('.goal-ribbon')
      ).toBeNull();
    });
    it(`${name}: no-ribbon-labels keeps the ribbon, hides its names`, () => {
      const ribbon = draw(banded('no-ribbon-labels', face)).querySelector(
        '.goal-ribbon'
      )!;
      expect(ribbon.querySelectorAll('rect, path')).toHaveLength(
        face === 'thermometer' ? 4 : 3
      );
      expect(ribbon.querySelectorAll('text')).toHaveLength(0);
    });
  }

  it('the fill takes the status band colour (6400 is in OK → yellow)', () => {
    const src = `goal Fund\nbands\n  4000 Poor red\n  6000 OK yellow\n  7000 Good green\nactual 6400\ntarget 10000\nfill-solid`;
    const svg = draw(src);
    const fill = svg.querySelector('.goal-fill rect')!;
    expect(fill.getAttribute('fill')).toBe(resolveColor('yellow', nordLight));
  });

  it('the readout appends the band name; no-percent hides both', () => {
    expect(texts(draw(banded()))).toContain('64% · OK');
    const hidden = texts(draw(banded('no-percent')));
    expect(hidden.some((t) => /64%|· OK/.test(t))).toBe(false);
  });

  it('no-ribbon keeps the readout band name', () => {
    expect(texts(draw(banded('no-ribbon')))).toContain('64% · OK');
  });

  it('below the first edge the fill is the neutral grey and there is no name', () => {
    const svg = draw(
      `goal Fund\nbands\n  4000 Poor\n  6000 OK\nactual 1000\ntarget 10000\nfill-solid`
    );
    const fill = svg.querySelector('.goal-fill rect')!;
    expect(fill.getAttribute('fill')).toBe(resolveColor('gray', nordLight));
    expect(texts(svg)).toContain('10%');
  });

  it('no bands block draws no ribbon', () => {
    expect(
      draw(`goal T\nactual 1\ntarget 4`).querySelector('.goal-ribbon')
    ).toBeNull();
  });

  for (const face of ['', 'thermometer', 'gauge']) {
    it(`${face || 'bar'}: a scale past target draws a dark target tick`, () => {
      const svg = draw(
        `goal T\n${face}\nbands\n  4000 Poor\n  8000 Good\n  10000 Stretch blue\n  12000\nactual 6400\ntarget 8000`
      );
      expect(svg.querySelector('.goal-target-tick')).not.toBeNull();
    });
  }

  it('no-auto-color with bands: palette fill, ribbon still draws', () => {
    const svg = draw(banded('no-auto-color\nfill-solid'));
    const fill = svg.querySelector('.goal-fill rect')!;
    expect(fill.getAttribute('fill')).not.toBe(
      resolveColor('yellow', nordLight)
    );
    expect(svg.querySelector('.goal-ribbon')).not.toBeNull();
  });
});

// ── Several measures: the bullet chart (#1851) ──────────────
describe('goal parser — measures', () => {
  const src = `goal Q3 targets
bands
  0% Poor
  60% OK
  90% Good

[Revenue ($k)]
actual 760
target 900

[NPS]
actual 41
target 45
bands
  0 Poor
  30 OK
  40 Good

[New customers] green
actual 1450
target 1300`;

  it('headers make rows, in source order', () => {
    const r = parseGoal(src, nordLight);
    expect(r.multi).toBe(true);
    expect(r.measures.map((m) => m.name)).toEqual([
      'Revenue ($k)',
      'NPS',
      'New customers',
    ]);
    expect(errors(r.diagnostics)).toEqual([]);
  });

  it('top-level percent bands resolve against each measure target', () => {
    const r = parseGoal(src);
    expect(r.measures[0]!.bands.map((b) => b.start)).toEqual([0, 540, 810]);
    expect(r.measures[0]!.ownBands).toBe(false);
    expect(r.measures[1]!.bands.map((b) => b.start)).toEqual([0, 30, 40]);
    expect(r.measures[1]!.ownBands).toBe(true);
  });

  it('a header colour sets that row', () => {
    expect(parseGoal(src, nordLight).measures[2]!.color).toBe(
      resolveColor('green', nordLight)
    );
  });

  it('a colour inside the brackets is part of the name (#3474)', () => {
    const r = parseGoal('goal T\n[New customers green]\nactual 1\ntarget 2');
    expect(r.measures[0]!.name).toBe('New customers green');
    expect(r.measures[0]!.color).toBeUndefined();
  });

  it('other text after the header warns and is ignored (#3474)', () => {
    const r = parseGoal('goal T\n[Sales] Green\nactual 1\ntarget 2');
    expect(r.measures[0]!.name).toBe('Sales');
    expect(r.diagnostics.map((d) => d.message)).toContainEqual(
      expect.stringContaining('"Green" after [Sales] ignored')
    );
  });

  it('a row past target runs its scale to the actual', () => {
    expect(parseGoal(src).measures[2]!.scaleEnd).toBe(1450);
  });

  it('a top-level target applies to rows without one', () => {
    const r = parseGoal(
      `goal T\ntarget 10\n[A]\nactual 3\n[B]\nactual 4\ntarget 20`
    );
    expect(r.measures.map((m) => m.target)).toEqual([10, 20]);
    expect(errors(r.diagnostics)).toEqual([]);
  });

  it('diagnoses a missing actual, a missing target, and a duplicate name', () => {
    const r = parseGoal(
      `goal T\n[A]\ntarget 5\n[B]\nactual 1\n[A]\nactual 1\ntarget 2`
    );
    const msgs = r.diagnostics.map((d) => d.message).join('\n');
    expect(msgs).toMatch(/"A" has no "actual"/);
    expect(msgs).toMatch(/"B" has no "target"/);
    expect(msgs).toMatch(/Duplicate measure "A"/);
  });

  it('a note followed by more lines of the same measure is a warning', () => {
    const r = parseGoal(`goal T\n[A]\nnote hi\nactual 1\ntarget 2`);
    expect(r.description).toBe('hi');
    expect(
      r.diagnostics.some((d) => /note" inside measure/.test(d.message))
    ).toBe(true);
  });

  it('a note at the end is the chart note, with no warning', () => {
    const r = parseGoal(`goal T\n[A]\nactual 1\ntarget 2\nnote hi`);
    expect(r.description).toBe('hi');
    expect(r.diagnostics).toEqual([]);
  });

  it('shared-scale on a single goal is a warning', () => {
    const r = parseGoal(`goal T\nshared-scale\nactual 1\ntarget 2`);
    expect(
      r.diagnostics.some(
        (d) => d.severity === 'warning' && /shared-scale/.test(d.message)
      )
    ).toBe(true);
  });
});

describe('goal renderer — measures', () => {
  const src = `goal Q3
bands
  0% Poor
  60% OK
  90% Good
[Revenue]
actual 760
target 900
[NPS]
actual 41
target 45
bands
  0 Poor
  30 OK
  40 Good
[Partners]
actual 7
target 12`;
  const draw = (s: string): SVGSVGElement => {
    const c = makeContainer();
    renderGoal(c, parseGoal(s, nordLight), nordLight, false);
    return c.querySelector('svg')!;
  };

  it('bar face: one row per measure with name, / target and readout', () => {
    const svg = draw(src);
    expect(svg.querySelectorAll('.goal-row')).toHaveLength(3);
    const t = texts(svg);
    expect(t).toEqual(
      expect.arrayContaining([
        'Revenue',
        'NPS',
        'Partners',
        '/ 900',
        '84% · OK',
      ])
    );
  });

  it('band names sit inside the bands still ahead of each row (#2094)', () => {
    const rows = draw(src).querySelectorAll('.goal-row');
    const names = Array.from(rows).map((r) =>
      Array.from(r.querySelectorAll('.goal-ribbon text')).map(
        (t) => t.textContent
      )
    );
    // Revenue 760 is in OK, Good ahead; NPS 41 has reached Good; Partners 7
    // sits below the first edge, so OK and Good are both ahead.
    expect(names).toEqual([['Good'], [], ['OK', 'Good']]);
  });

  it('bar face: bands are drawn inside the track, adding no row height', () => {
    const plain = draw(src.replace(/bands\n( {2}.*\n)+/g, ''));
    const banded = draw(src);
    const height = (svg: SVGSVGElement): string =>
      svg.getAttribute('viewBox')!.split(' ')[3]!;
    expect(height(banded)).toBe(height(plain));
  });

  it('each row gets its own clip', () => {
    const ids = Array.from(draw(src).querySelectorAll('clipPath')).map(
      (c) => c.id
    );
    expect(new Set(ids).size).toBe(3);
  });

  for (const face of ['thermometer', 'gauge']) {
    it(`${face}: one cell per measure, wrapping after four`, () => {
      const six =
        `goal T\n${face}\n` +
        [1, 2, 3, 4, 5, 6]
          .map((i) => `[M${i}]\nactual ${i}\ntarget 10`)
          .join('\n');
      const svg = draw(six);
      const cells = Array.from(svg.querySelectorAll('.goal-cell'));
      expect(cells).toHaveLength(6);
      const ty = (g: Element): number =>
        Number(
          /translate\([^,]+,([^)]+)\)/.exec(g.getAttribute('transform')!)![1]
        );
      expect(ty(cells[4]!)).toBeGreaterThan(ty(cells[3]!));
      expect(ty(cells[1]!)).toBe(ty(cells[0]!));
    });
  }

  it('shared-scale puts every row on the largest scale', () => {
    const s = `goal T\nshared-scale\n[A]\nactual 50\ntarget 100\n[B]\nactual 100\ntarget 200`;
    const svg = draw(s);
    const fills = Array.from(
      svg.querySelectorAll('g[clip-path] rect:first-child')
    );
    // The rounded fill starts `2r` left of the track; the reach is what scales.
    const w = fills.map(
      (f) => Number(f.getAttribute('x')) + Number(f.getAttribute('width'))
    );
    const trackX = Number(
      svg
        .querySelector('g[clip-path]')!
        .parentElement!.querySelector('rect')!
        .getAttribute('x')
    );
    w.forEach((_, i) => (w[i] = w[i]! - trackX));
    // 50 of a 200 scale is a quarter of 100 of 200.
    expect(w[0]! * 2).toBeCloseTo(w[1]!, 5);
  });
});

// ============================================================
// Thermometer labels (#2095)
// ============================================================

describe('goal renderer — thermometer labels', () => {
  function boxOf(t: Element) {
    const size = parseFloat(t.getAttribute('font-size')!);
    const bold =
      t.getAttribute('font-weight') === 'bold' ||
      parseFloat(t.getAttribute('font-weight') ?? '400') >= 600;
    const w = measureText(t.textContent ?? '', size, { bold });
    const x = parseFloat(t.getAttribute('x')!);
    const y = parseFloat(t.getAttribute('y')!);
    const anchor = t.getAttribute('text-anchor');
    const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    return { x0, x1: x0 + w, y0: y - size * 0.73, y1: y };
  }

  function clashes(src: string): string[] {
    const c = makeContainer();
    renderGoal(c, parseGoal(src), nordLight, false);
    const els = Array.from(c.querySelectorAll('text')).filter(
      (t) => t.getAttribute('font-size') && t.getAttribute('x')
    );
    const out: string[] = [];
    for (let i = 0; i < els.length; i++) {
      for (let j = i + 1; j < els.length; j++) {
        const a = boxOf(els[i]!);
        const b = boxOf(els[j]!);
        if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) {
          out.push(`${els[i]!.textContent} x ${els[j]!.textContent}`);
        }
      }
    }
    return out;
  }

  const bands = `bands\n  40% Lean\n  80% Good\n  100% Target met blue\n  140\n`;

  it('no label overprints another when the actual is within 5% of the target', () => {
    for (const actual of [95, 98, 100, 102, 105, 112]) {
      expect(
        clashes(
          `goal Haul\nthermometer\n${bands}actual ${actual}\ntarget 100\nnote\n  Record haul`
        ),
        `actual ${actual}`
      ).toEqual([]);
    }
    expect(clashes(`goal Fund\nthermometer\nactual 99\ntarget 100`)).toEqual(
      []
    );
  });

  it('a readout longer than the text column wraps the band name under the percent', () => {
    const src = `goal Haul\nthermometer\nbands\n  40% Lean\n  80% Good\n  100% Target met on every single count\n  140\nactual 112\ntarget 100`;
    expect(clashes(src)).toEqual([]);
    const c = makeContainer();
    renderGoal(c, parseGoal(src), nordLight, false);
    const readout = c.querySelector('.goal-readout')!;
    expect(readout.textContent).toBe('Target met on every single count');
    const w = boxOf(readout);
    expect(w.x1 - w.x0).toBeLessThanOrEqual(440 + 0.5);
    // A short band name stays on the percent's line.
    const c2 = makeContainer();
    renderGoal(
      c2,
      parseGoal(`goal F\nthermometer\nactual 64\ntarget 100`),
      nordLight,
      false
    );
    expect(c2.querySelector('.goal-readout')).toBeNull();
  });

  it('with bands, ticks sit at 0, each band edge, the target and the scale end', () => {
    const c = makeContainer();
    renderGoal(
      c,
      parseGoal(`goal Haul\nthermometer\n${bands}actual 112\ntarget 100`),
      nordLight,
      false
    );
    const labels = Array.from(c.querySelectorAll('.goal-thermometer text'))
      .map((t) => t.textContent)
      .filter((t) => /^\d+$/.test(t ?? ''));
    expect(labels.sort()).toEqual(
      ['0', '100', '112', '140', '40', '80'].sort()
    );
  });

  it('the mercury is the solid band colour and the strip has a neutral segment below the first edge', () => {
    const c = makeContainer();
    renderGoal(
      c,
      parseGoal(`goal Haul\nthermometer\n${bands}actual 112\ntarget 100`),
      nordLight,
      false
    );
    const paths = Array.from(c.querySelectorAll('.goal-thermometer > path'));
    const mercury = paths[paths.length - 1]!;
    expect(mercury.getAttribute('fill')).toBe(mercury.getAttribute('stroke'));
    const rects = Array.from(c.querySelectorAll('.goal-ribbon rect'));
    expect(rects).toHaveLength(4); // neutral + three bands
    const track = paths[0]!.getAttribute('fill');
    expect(rects[0]!.getAttribute('fill')).toBe(track);
  });
});
