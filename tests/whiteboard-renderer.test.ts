import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { render } from '../src/index';
import { getAvailablePalettes, getPalette } from '../src/palettes';
import { parseWhiteboard } from '../src/whiteboard/parser';
import {
  IMAGE_NOT_UPLOADED,
  renderWhiteboard,
  whiteboardBounds,
  whiteboardConnectorPaint,
  whiteboardHopStops,
} from '../src/whiteboard/renderer';
import {
  whiteboardLabelShift,
  wrapWhiteboardLabel,
} from '../src/whiteboard/label';
import { QUEUE_CAP } from '../src/shape-caps';
import type { WhiteboardShape } from '../src/whiteboard/types';

const FIXTURE = readFileSync(
  join(__dirname, '..', 'gallery', 'fixtures', 'whiteboard.dgmo'),
  'utf8'
);

function draw(
  src: string,
  isDark = false,
  opts?: Parameters<typeof renderWhiteboard>[4]
): SVGSVGElement {
  const pal = getPalette('nord')[isDark ? 'dark' : 'light'];
  const el = document.createElement('div');
  renderWhiteboard(el, parseWhiteboard(src, pal), pal, isDark, opts);
  return el.querySelector('svg')!;
}

describe('whiteboard renderer', () => {
  it('renders the fixture in light and dark through render()', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const { svg, diagnostics } = await render(FIXTURE, { theme });
      expect(diagnostics).toEqual([]);
      expect(svg).toContain('<svg');
      expect(svg).toContain('Login ideas');
      expect(svg).not.toMatch(/NaN|undefined/);
    }
  });

  it('draws ink as the palette text colour, flipping with the theme', () => {
    const src =
      'whiteboard\nink ink 3 AHysAxoGEgIUAyYJFAESAi4MEgIUAyYJFAESAjQOGgE';
    const light = draw(src, false).querySelector('.whiteboard-ink path')!;
    const dark = draw(src, true).querySelector('.whiteboard-ink path')!;
    expect(light.getAttribute('fill')).toBe(getPalette('nord').light.text);
    expect(dark.getAttribute('fill')).toBe(getPalette('nord').dark.text);
    expect(light.getAttribute('d')).toMatch(/^M[-\d.]+ [-\d.]+Q.*Z$/);
  });

  it('takes the palette shade of a named colour', () => {
    const svg = draw('whiteboard\nrectangle at: 0 0, size: 50 50, color: red');
    expect(
      svg.querySelector('.whiteboard-rectangle rect')!.getAttribute('stroke')
    ).toBe(getPalette('nord').light.colors.red);
  });

  it('fills a shape by its fill mode', () => {
    const pal = getPalette('nord').light;
    const fillOf = (line: string) =>
      draw(`whiteboard\n${line}`)
        .querySelector('.whiteboard-rectangle rect')!
        .getAttribute('fill');
    expect(
      fillOf('rectangle at: 0 0, size: 50 50, color: red, fill: solid')
    ).toBe(pal.colors.red);
    expect(
      fillOf('rectangle at: 0 0, size: 50 50, color: red, fill: outline')
    ).toBe('none');
    expect(fillOf('rectangle at: 0 0, size: 50 50, color: red')).not.toMatch(
      /^none$/
    );
  });

  it('outlines a solid shape apart from its fill, so its caps still read', () => {
    for (const isDark of [false, true]) {
      for (const shape of [
        'database',
        'queue',
        'document',
        'ellipse',
      ] as const) {
        const svg = draw(
          `whiteboard\n${shape} at: 0 0, size: 80 50, color: blue, fill: solid`,
          isDark
        );
        for (const part of svg.querySelectorAll(
          `.whiteboard-${shape} path, .whiteboard-${shape} ellipse`
        )) {
          expect(part.getAttribute('stroke')).not.toBe(
            part.getAttribute('fill')
          );
        }
      }
    }
  });

  it('draws a head at each end for heads: both, one by default', () => {
    const heads = (line: string) =>
      draw(`whiteboard\n${line}`).querySelectorAll('.whiteboard-arrow polygon')
        .length;
    expect(heads('arrow from: 0 0, to: 100 0')).toBe(1);
    expect(heads('arrow from: 0 0, to: 100 0, heads: both')).toBe(2);
    expect(heads('arrow from: 0 0, to: 100 0, heads: both, bend: 30')).toBe(2);
  });

  describe("a note's leader (#2982)", () => {
    const pal = getPalette('nord').light;
    const board = (...lines: string[]) =>
      draw(
        ['whiteboard', 'note Hi at: 0 0, size: 100 60', ...lines].join('\n')
      );

    it('draws an arrow from a note with no head, whatever heads: says', () => {
      for (const line of [
        'arrow from: 50 30, to: 300 30',
        'arrow from: 300 30, to: 50 30',
        'arrow from: 50 30, to: 300 30, heads: both, bend: 30',
      ]) {
        const svg = board('rectangle R at: 280 0, size: 80 60', line);
        expect(
          svg.querySelectorAll('.whiteboard-arrow polygon').length,
          line
        ).toBe(0);
      }
    });

    it('draws faint and thin, ignoring a written colour', () => {
      const svg = board('arrow from: 50 30, to: 300 30, color: red');
      const stroke = svg.querySelector('.whiteboard-arrow line')!;
      const faint = stroke.getAttribute('stroke');
      expect(faint).not.toBe(pal.colors.red);
      expect(faint).not.toBe(pal.text);
      expect(Number(stroke.getAttribute('stroke-width'))).toBeLessThan(2);
      // A line from a note is the same leader.
      const line = board('line from: 50 30, to: 300 30, color: blue');
      expect(
        line.querySelector('.whiteboard-line line')!.getAttribute('stroke')
      ).toBe(faint);
    });

    it('keeps a dashed leader dashed, at its own width', () => {
      const svg = board('arrow from: 50 30, to: 300 30, style: dashed');
      const dash = svg
        .querySelector('.whiteboard-arrow line')!
        .getAttribute('stroke-dasharray');
      expect(dash).toBe('4.5 6');
    });

    it('leaves an arrow between shapes alone', () => {
      const svg = draw(
        [
          'whiteboard',
          'note Hi at: 0 200, size: 100 60',
          'rectangle A at: 0 0, size: 80 60',
          'rectangle B at: 280 0, size: 80 60',
          'arrow from: 40 30, to: 320 30, color: red',
        ].join('\n')
      );
      expect(svg.querySelectorAll('.whiteboard-arrow polygon').length).toBe(1);
      expect(
        svg.querySelector('.whiteboard-arrow line')!.getAttribute('stroke')
      ).toBe(pal.colors.red);
    });

    it('puts no leader colour in the legend', () => {
      // Two colours on leaders only: no legend.
      const svg = board(
        'arrow from: 50 30, to: 300 30, color: red',
        'line from: 50 30, to: 300 100, color: blue'
      );
      expect(svg.querySelector('.whiteboard-legend')).toBeNull();
    });
  });

  it('draws a bent connector as one quadratic path', () => {
    const svg = draw('whiteboard\nline from: 0 0, to: 100 0, bend: 30');
    const d = svg.querySelector('.whiteboard-line path')!.getAttribute('d')!;
    expect(d).toMatch(/^M[-\d.]+ [-\d.]+Q[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/);
    expect(svg.querySelector('.whiteboard-line line')).toBeNull();
  });

  it('draws every element kind', () => {
    const svg = draw(FIXTURE);
    for (const cls of [
      'rectangle',
      'ellipse',
      'database',
      'queue',
      'document',
      'arrow',
      'text',
      'image',
      'ink',
    ]) {
      expect(svg.querySelector(`.whiteboard-${cls}`), cls).not.toBeNull();
    }
    // Every element keeps its source line for click-to-source.
    expect(
      svg.querySelectorAll('[data-line-number]').length
    ).toBeGreaterThanOrEqual(14);
  });

  it('draws a multi-line shape label as one line per body line, centred', () => {
    const svg = draw(
      'whiteboard\nrectangle at: 0 0, size: 200 100\n  Sign in\n  with email\n  now'
    );
    const spans = [
      ...svg.querySelectorAll('.whiteboard-rectangle .whiteboard-label tspan'),
    ];
    expect(spans.map((t) => t.textContent)).toEqual([
      'Sign in',
      'with email',
      'now',
    ]);
    const ys = spans.map((t) => Number(t.getAttribute('y')));
    expect(ys[1]! - ys[0]!).toBeCloseTo(17.5);
    expect(ys[2]! - ys[1]!).toBeCloseTo(17.5);
    // The block is centred: middle baseline sits at cy + 0.3 × line height.
    expect(ys[1]).toBeCloseTo(50 + 17.5 * 0.3);
    expect(spans.every((t) => t.getAttribute('x') === '100')).toBe(true);
  });

  it('wraps each written line of a shape label to the shape, keeping the breaks', () => {
    const src =
      'whiteboard\nrectangle at: 0 0, size: 100 100\n  a very long first line\n  b';
    const svg = draw(src);
    const drawn = [...svg.querySelectorAll('.whiteboard-label tspan')].map(
      (t) => t.textContent
    );
    const el = parseWhiteboard(src).elements[0]!;
    expect(drawn).toEqual(
      wrapWhiteboardLabel('a very long first line\nb', el as WhiteboardShape)
    );
    expect(drawn.length).toBeGreaterThan(2);
    expect(drawn[drawn.length - 1]).toBe('b');
    expect(drawn.slice(0, -1).join(' ')).toBe('a very long first line');
  });

  it('never wraps an arrow, line or text label', () => {
    const svg = draw(
      'whiteboard\narrow from: 0 0, to: 40 0\n  a very long first line\n  b\ntext at: 0 100\n  another very long line of text'
    );
    expect(
      [...svg.querySelectorAll('.whiteboard-arrow tspan')].map(
        (t) => t.textContent
      )
    ).toEqual(['a very long first line', 'b']);
    expect(
      [...svg.querySelectorAll('.whiteboard-text text')].map(
        (t) => t.textContent
      )
    ).toEqual(['another very long line of text']);
  });

  it('keeps the slot of an empty line without drawing it', () => {
    const svg = draw(
      'whiteboard\nrectangle at: 0 0, size: 200 100\n  a\n\n  b'
    );
    const ys = [...svg.querySelectorAll('.whiteboard-label tspan')].map((t) =>
      Number(t.getAttribute('y'))
    );
    expect(ys).toHaveLength(2);
    expect(ys[1]! - ys[0]!).toBeCloseTo(35);
  });

  it('centres a multi-line arrow label on the midpoint, haloed, and grows the bounds', () => {
    const one = 'whiteboard\narrow go from: 0 0, to: 100 0';
    const many =
      'whiteboard\narrow from: 0 0, to: 100 0\n  go\n  on\n  further';
    const svg = draw(many);
    const label = svg.querySelector('.whiteboard-arrow .whiteboard-label')!;
    expect(label.getAttribute('paint-order')).toBe('stroke');
    const ys = [...label.querySelectorAll('tspan')].map((t) =>
      Number(t.getAttribute('y'))
    );
    expect(ys).toHaveLength(3);
    // Middle line sits where a one-line label would.
    expect(ys[1]).toBeCloseTo(14 * 0.35);
    const b1 = whiteboardBounds(parseWhiteboard(one));
    const b3 = whiteboardBounds(parseWhiteboard(many));
    expect(b3.maxY - b3.minY).toBeCloseTo(b1.maxY - b1.minY + 2 * 17.5);
    // A one-line label is unchanged: text content, no tspans.
    const single = draw(one).querySelector(
      '.whiteboard-arrow .whiteboard-label'
    )!;
    expect(single.querySelector('tspan')).toBeNull();
    expect(single.textContent).toBe('go');
  });

  it('slides an arrow label off a text note along its own arrow (#1428)', () => {
    // Midpoint (0, 100) lands on the note, whose block spans y 92–112.
    const src =
      'whiteboard\narrow emails a code from: 0 0, to: 0 200\ntext keep it to ONE screen at: -60 92';
    const svg = draw(src);
    const label = svg.querySelector('.whiteboard-arrow .whiteboard-label')!;
    // Still on the arrow, now above the note with clearance; the nearest
    // clear point up the arrow wins over the one down it.
    expect(label.getAttribute('x')).toBe('0');
    const centre = Number(label.getAttribute('y')) - 14 * 0.35;
    expect(centre).toBeCloseTo(70);
    expect(centre + (14 * 1.25) / 2).toBeLessThan(92);
    // The author's note never moves.
    const note = svg.querySelector('.whiteboard-text text')!;
    expect(note.getAttribute('x')).toBe('-60');
    expect(Number(note.getAttribute('y'))).toBeCloseTo(92 + 16 * 0.8);
  });

  it('keeps an arrow label at the midpoint when no point along it clears', () => {
    const tall = Array.from({ length: 12 }, () => '  wall of text').join('\n');
    const src = `whiteboard\narrow go from: 0 0, to: 0 200\ntext at: -60 -10\n${tall}`;
    const label = draw(src).querySelector(
      '.whiteboard-arrow .whiteboard-label'
    )!;
    expect(Number(label.getAttribute('y'))).toBeCloseTo(100 + 14 * 0.35);
    expect(label.getAttribute('paint-order')).toBe('stroke');
  });

  it('moves both labels of two crossing arrows off the crossing (#1923)', () => {
    const src =
      'whiteboard\narrow first from: 0 0, to: 0 200\narrow second from: -100 100, to: 100 100';
    const labels = [
      ...draw(src).querySelectorAll('.whiteboard-arrow .whiteboard-label'),
    ];
    expect(labels).toHaveLength(2);
    const [first, second] = labels.map((l) => ({
      x: Number(l.getAttribute('x')),
      y: Number(l.getAttribute('y')) - 14 * 0.35,
    }));
    // Each stays on its own arrow, clear of the crossing at (0, 100).
    expect(first!.x).toBe(0);
    expect(Math.abs(first!.y - 100)).toBeGreaterThan(14);
    expect(second!.y).toBeCloseTo(100);
    expect(Math.abs(second!.x)).toBeGreaterThan(20);
  });

  it('anchors multi-line text top-left, 20px apart, and sizes the bounds', () => {
    const src = 'whiteboard\ntext at: 10 20\n  first\n  second';
    const t = draw(src).querySelector('.whiteboard-text text')!;
    const spans = [...t.querySelectorAll('tspan')];
    expect(spans.map((s) => s.textContent)).toEqual(['first', 'second']);
    expect(spans.map((s) => s.getAttribute('x'))).toEqual(['10', '10']);
    expect(spans.map((s) => Number(s.getAttribute('y')))).toEqual([
      20 + 16 * 0.8,
      20 + 16 * 0.8 + 20,
    ]);
    const b = whiteboardBounds(parseWhiteboard(src));
    expect(b.maxY - b.minY).toBe(40);
  });

  it('draws a line with no head, and an arrow with one', () => {
    const svg = draw(
      'whiteboard\nline from: 0 0, to: 100 0\narrow from: 0 50, to: 100 50'
    );
    const line = svg.querySelector('.whiteboard-line')!;
    expect(line.querySelector('line')).not.toBeNull();
    expect(line.querySelector('polygon, marker, path')).toBeNull();
    // The line runs to its end point; the arrow's shaft stops at the head.
    expect(line.querySelector('line')!.getAttribute('x2')).toBe('100');
    expect(svg.querySelector('.whiteboard-arrow polygon')).not.toBeNull();
    expect(svg.querySelector('marker')).toBeNull();
  });

  it('dashes a dashed arrow or line, scaled to the stroke width', () => {
    const svg = draw(
      [
        'whiteboard',
        'line from: 0 0, to: 100 0, style: dashed',
        'arrow from: 0 50, to: 100 50, style: dashed',
        'arrow from: 0 90, to: 100 90',
      ].join('\n')
    );
    const strokes = [...svg.querySelectorAll('g[class^="whiteboard-"] > line')];
    expect(strokes).toHaveLength(3);
    const [line, dashed, solid] = strokes;
    const width = Number(line!.getAttribute('stroke-width'));
    expect(line!.getAttribute('stroke-dasharray')).toBe(
      `${3 * width} ${4 * width}`
    );
    expect(dashed!.getAttribute('stroke-dasharray')).toBe(
      `${3 * width} ${4 * width}`
    );
    expect(solid!.hasAttribute('stroke-dasharray')).toBe(false);
  });

  it('dashes every outline of a dashed shape, the line dash, and leaves its label alone (#2191)', () => {
    const svg = draw(
      [
        'whiteboard',
        'rectangle Frame at: 0 0, size: 100 60, style: dashed',
        'ellipse at: 200 0, size: 100 60, style: dashed',
        'database at: 400 0, size: 100 60, style: dashed',
        'queue at: 600 0, size: 100 60, style: dashed',
        'document at: 800 0, size: 100 60, style: dashed',
        'rectangle Solid at: 0 200, size: 100 60',
      ].join('\n')
    );
    const line = draw('whiteboard\nline from: 0 0, to: 100 0, style: dashed')
      .querySelector('g[class^="whiteboard-"] > line')!
      .getAttribute('stroke-dasharray');
    for (const kind of [
      'rectangle',
      'ellipse',
      'database',
      'queue',
      'document',
    ]) {
      const g = svg.querySelector(`.whiteboard-${kind}`)!;
      const outlines = [...g.querySelectorAll('rect, ellipse, path')].filter(
        (n) => n.getAttribute('stroke') && n.getAttribute('stroke') !== 'none'
      );
      expect(outlines.length, kind).toBeGreaterThan(0);
      for (const o of outlines) {
        expect(o.getAttribute('stroke-dasharray'), kind).toBe(line);
      }
    }
    expect(
      svg
        .querySelector('.whiteboard-rectangle text')!
        .hasAttribute('stroke-dasharray')
    ).toBe(false);
    const solid = [...svg.querySelectorAll('.whiteboard-rectangle')][1]!;
    expect(solid.querySelector('[stroke-dasharray]')).toBeNull();
  });

  it('crops to the content plus a margin, wherever it sits', () => {
    const near = draw('whiteboard\nrectangle at: 0 0, size: 100 50');
    const far = draw('whiteboard\nrectangle at: -90000 40000, size: 100 50');
    expect(near.getAttribute('width')).toBe(far.getAttribute('width'));
    expect(near.getAttribute('height')).toBe(far.getAttribute('height'));
    expect(Number(near.getAttribute('width'))).toBeLessThan(200);
    expect(
      whiteboardBounds(parseWhiteboard('whiteboard\ntext a at: -10 -20'))
    ).toMatchObject({ minX: -10, minY: -20 });
  });

  it('draws an unresolved image as a labelled placeholder, never an error', () => {
    const src = 'whiteboard\nimage a.assets/x.webp at: 0 0, size: 120 80';
    const svg = draw(src);
    expect(svg.querySelector('image')).toBeNull();
    expect(svg.textContent).toContain(IMAGE_NOT_UPLOADED);
  });

  it('draws no linked image without a resolver: every image is a placeholder (#2720)', () => {
    const svg = draw(
      'whiteboard\nimage https://cdn.example.com/a.webp at: 0 0, size: 120 80\nimage a.png at: 0 100, size: 120 80'
    );
    expect(svg.querySelector('image')).toBeNull();
    expect(svg.outerHTML).not.toContain('cdn.example.com');
  });

  it('asks resolveImage, whose answer is final', () => {
    const data = 'data:image/png;base64,iVBORw0KGgo=';
    const svg = draw(
      'whiteboard\nimage a.assets/x.png at: 0 0, size: 10 10',
      false,
      {
        resolveImage: (ref) => (ref === 'a.assets/x.png' ? data : undefined),
      }
    );
    expect(svg.querySelector('image')!.getAttribute('href')).toBe(data);

    const refused = draw(
      'whiteboard\nimage a.assets/x.webp at: 0 0, size: 10 10',
      false,
      { resolveImage: () => undefined }
    );
    expect(refused.querySelector('image')).toBeNull();

    const unsafe = draw('whiteboard\nimage a.png at: 0 0, size: 10 10', false, {
      resolveImage: () => 'javascript:alert(1)',
    });
    expect(unsafe.querySelector('image')).toBeNull();
  });

  it('threads resolveImage through render()', async () => {
    const { svg } = await render(
      'whiteboard\nimage a.assets/x.png at: 0 0, size: 10 10',
      { resolveImage: () => 'data:image/png;base64,AAAA' }
    );
    expect(svg).toContain('data:image/png;base64,AAAA');
  });

  it('draws by kind band, file order inside a band (#1222, #1609)', () => {
    // File order puts the frame over its contents, the arrow and text under
    // the shapes, the image over everything and the ink at the bottom.
    const svg = draw(
      [
        'whiteboard',
        'ink red 3 ALwKUAEKBQoNCA8IKwwxBDMDKwkRBwsJBwkBCQgNCgkkDyQHHAE4ATQIFgYaDAwKCBABCgsO',
        'text caption at: 20 20',
        'arrow from: 0 0, to: 50 50',
        'rectangle A at: 10 10, size: 40 30',
        'note at: 100 100',
        'ellipse Frame at: 0 0, size: 300 200',
        'line from: 0 60, to: 90 60',
        'image a.assets/x.png at: 0 0, size: 10 10',
      ].join('\n')
    );
    const drawn = [...svg.querySelectorAll('g[data-line-number]')].map(
      (g) => `${g.getAttribute('class')}@${g.getAttribute('data-line-number')}`
    );
    expect(drawn).toEqual([
      'whiteboard-image@9',
      'whiteboard-rectangle@5',
      'whiteboard-note@6',
      'whiteboard-ellipse@7',
      // Its head ends inside the frame, so it draws just above the frame.
      'whiteboard-arrow@4',
      'whiteboard-line@8',
      'whiteboard-text@3',
      'whiteboard-ink@2',
    ]);
  });

  it('an arrow draws just above the latest box it is attached to (#1609)', () => {
    // The arrow comes first in the file but ends inside B, so it draws above
    // B; the note after B still draws over it.
    const svg = draw(
      [
        'whiteboard',
        'arrow from: 50 25, to: 250 25',
        'rectangle A at: 0 0, size: 100 50',
        'rectangle B at: 200 0, size: 100 50',
        'note N at: 120 0, size: 60 60',
      ].join('\n')
    );
    const drawn = [...svg.querySelectorAll('g[data-line-number]')].map(
      (g) => `${g.getAttribute('class')}@${g.getAttribute('data-line-number')}`
    );
    expect(drawn).toEqual([
      'whiteboard-rectangle@3',
      'whiteboard-rectangle@4',
      'whiteboard-arrow@2',
      'whiteboard-note@5',
    ]);
  });

  it('renders with every palette in both themes', async () => {
    for (const id of getAvailablePalettes().map((p) => p.id)) {
      for (const theme of ['light', 'dark'] as const) {
        const { svg } = await render(FIXTURE, { theme, palette: id });
        expect(svg, `${id}/${theme}`).toContain('whiteboard-ink');
        expect(svg, `${id}/${theme}`).not.toMatch(/NaN|undefined/);
      }
    }
  });
});

describe('whiteboard connector hops (diagrammo/diagrammo#1892)', () => {
  const heads = { start: false, end: false };
  const across = { x1: 50, y1: -50, x2: 50, y2: 50 };

  it('hops a crossing with a semicircle arc', () => {
    const p = whiteboardConnectorPaint(
      { x1: 0, y1: 0, x2: 100, y2: 0 },
      heads,
      [across]
    );
    expect(p.line).toBeUndefined();
    expect(p.path).toBe('M0 0L45 0A5 5 0 0 1 55 0L100 0');
  });

  it('leaves a non-crossing connector as a plain line', () => {
    const p = whiteboardConnectorPaint(
      { x1: 0, y1: 0, x2: 100, y2: 0 },
      heads,
      [{ x1: 50, y1: 10, x2: 50, y2: 90 }]
    );
    expect(p.path).toBeUndefined();
    expect(p.line).toEqual({ x1: 0, y1: 0, x2: 100, y2: 0 });
    expect(
      whiteboardConnectorPaint({ x1: 0, y1: 0, x2: 100, y2: 0 }, heads)
    ).toEqual(p);
  });

  it('ignores parallel connectors and crossings at the ends', () => {
    const line = { x1: 0, y1: 0, x2: 100, y2: 0 };
    expect(
      whiteboardHopStops(line, [
        { x1: 0, y1: 5, x2: 100, y2: 5 },
        { x1: 2, y1: -50, x2: 2, y2: 50 },
      ])
    ).toEqual([]);
  });

  it('does not hop a near-parallel stroke (an overlapping pair mid-drag, #1928)', () => {
    const line = { x1: 0, y1: 0, x2: 300, y2: 0 };
    // 1° off parallel: the lines "meet" mid-stroke, but nothing crosses there.
    const t = Math.tan(Math.PI / 180);
    expect(
      whiteboardHopStops(line, [{ x1: 0, y1: -150 * t, x2: 300, y2: 150 * t }])
    ).toEqual([]);
    // 10° still hops.
    const u = Math.tan(Math.PI / 18);
    expect(
      whiteboardHopStops(line, [{ x1: 0, y1: -150 * u, x2: 300, y2: 150 * u }])
    ).toEqual([150]);
  });

  it('merges hops closer than a hop diameter', () => {
    const stops = whiteboardHopStops({ x1: 0, y1: 0, x2: 100, y2: 0 }, [
      { x1: 40, y1: -9, x2: 40, y2: 9 },
      { x1: 45, y1: -9, x2: 45, y2: 9 },
      { x1: 80, y1: -9, x2: 80, y2: 9 },
    ]);
    expect(stops).toEqual([40, 80]);
  });

  it('draws the later connector hopping and the earlier one straight', () => {
    const svg = draw(
      'whiteboard\n\nline from: 0 50, to: 100 50\nline from: 50 0, to: 50 100\n'
    );
    const g = [...svg.querySelectorAll('.whiteboard-line')];
    expect(g).toHaveLength(2);
    expect(g[0]!.querySelector('line')).not.toBeNull();
    expect(g[0]!.querySelector('path')).toBeNull();
    expect(g[1]!.querySelector('path')!.getAttribute('d')).toContain('A5 5');
  });
});

describe('whiteboard hops on curved connectors (diagrammo/diagrammo#1898)', () => {
  const heads = { start: false, end: false };
  // Crosses y = 0 at t = 0.5, x = 65.
  const bow = { x1: 50, y1: -50, x2: 50, y2: 50, cx: 80, cy: 0 };
  const onBow = (x: number, y: number): number => {
    // Distance from (x, y) to the nearest sample of the bow.
    let best = Infinity;
    for (let k = 0; k <= 2000; k++) {
      const t = k / 2000;
      const u = 1 - t;
      const bx = u * u * 50 + 2 * u * t * 80 + t * t * 50;
      const by = u * u * -50 + 2 * u * t * 0 + t * t * 50;
      best = Math.min(best, Math.hypot(bx - x, by - y));
    }
    return best;
  };

  it('hops a straight connector over an earlier curve', () => {
    const p = whiteboardConnectorPaint(
      { x1: 0, y1: 0, x2: 100, y2: 0 },
      heads,
      [bow]
    );
    expect(p.path).toBe('M0 0L60 0A5 5 0 0 1 70 0L100 0');
  });

  it('hops a curve over an earlier straight connector, staying on the curve', () => {
    const p = whiteboardConnectorPaint(bow, heads, [
      { x1: 0, y1: 0, x2: 100, y2: 0 },
    ]);
    const m = p.path!.match(
      /^M50 -50Q(\S+) (\S+) (\S+) (\S+)A(\S+) \S+ 0 0 1 (\S+) (\S+)Q\S+ \S+ 50 50$/
    );
    expect(m, p.path).not.toBeNull();
    const [inX, inY, rr, outX, outY] = [3, 4, 5, 6, 7].map((k) => +m![k]!);
    expect(onBow(inX, inY)).toBeLessThan(0.1);
    expect(onBow(outX, outY)).toBeLessThan(0.1);
    // The hop straddles the crossing at (65, 0), a semicircle about 5 px.
    expect(Math.abs(rr - 5)).toBeLessThan(0.2);
    expect(Math.hypot((inX + outX) / 2 - 65, (inY + outY) / 2)).toBeLessThan(
      0.5
    );
  });

  it('hops a curve over an earlier curve', () => {
    const across = { x1: 0, y1: 0, x2: 100, y2: 0, cx: 50, cy: -20 };
    const stops = whiteboardHopStops(across, [bow]);
    expect(stops).toHaveLength(1);
    const p = whiteboardConnectorPaint(across, heads, [bow]);
    expect(p.path).toMatch(/^M0 0Q[^A]+A[^A]+Q[^A]+ 100 0$/);
  });

  it('hops a curve twice where it crosses one connector twice', () => {
    const arch = { x1: 0, y1: 20, x2: 100, y2: 20, cx: 50, cy: -60 };
    const stops = whiteboardHopStops(arch, [{ x1: 0, y1: 0, x2: 100, y2: 0 }]);
    expect(stops).toHaveLength(2);
  });

  it('leaves a non-crossing curve as one quadratic', () => {
    const p = whiteboardConnectorPaint(bow, heads, [
      { x1: 0, y1: 100, x2: 100, y2: 100 },
    ]);
    expect(p.path).toBe('M50 -50Q80 0 50 50');
  });

  it('draws the later connector hopping and the earlier one plain, in the SVG', () => {
    const svg = draw(
      [
        'whiteboard',
        'line from: 50 0, to: 50 100, bend: 30',
        'line from: 0 50, to: 100 50',
        'line from: 25 0, to: 25 100, bend: -20',
      ].join('\n')
    );
    const d = [...svg.querySelectorAll('.whiteboard-line')].map(
      (g) =>
        g.querySelector('path')?.getAttribute('d') ??
        (g.querySelector('line') ? 'line' : '')
    );
    expect(d).toHaveLength(3);
    expect(d[0]).toMatch(/^M[^A]*Q[^A]*$/);
    expect(d[1]).toMatch(/^M[^Q]*A5 5/);
    expect(d[2]).toMatch(/Q.*A.*Q/);
  });

  // #2149: the static queue drew its whole end ellipse on the LEFT (C4's
  // drawer) while the app drew it on the RIGHT, and the label shift assumes the
  // right — so in Obsidian and exports the text slid into the left cap.
  it('draws a queue the way the app does: whole end ellipse on the right', () => {
    const svg = draw(
      'whiteboard\nqueue this is a text i want to place in this cone at: -183 -154, size: 248 107\n'
    );
    const g = svg.querySelector('.whiteboard-queue')!;
    const caps = g.querySelectorAll('ellipse');
    expect(caps).toHaveLength(1);
    expect(Number(caps[0]!.getAttribute('cx'))).toBe(248 / 2 - QUEUE_CAP);
    expect(g.querySelector('[data-c4-shape]')).toBeNull();
    // ...so the label's left shift moves it away from that ellipse.
    expect(whiteboardLabelShift({ shape: 'queue', width: 248 })).toBeLessThan(
      0
    );
  });
});
