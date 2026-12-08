// A band drawn as a column — `band x` on scatter, a band on horizontal
// bars — names itself in a lane above the plot, clear of the data's labels
// (#2759).
import { describe, it, expect } from 'vitest';
import { renderDataChartD3 } from '../src/charts-d3';
import { getPalette } from '../src/palettes';
import { labelBox } from '../src/utils/place-labels';
import type { LabelRect } from '../src/label-layout';

const num = (n: Element, a: string) => Number(n.getAttribute(a) ?? 0);

function textBox(n: Element): LabelRect {
  return labelBox(
    n.textContent ?? '',
    {
      x: num(n, 'x'),
      y: num(n, 'y'),
      anchor: (n.getAttribute('text-anchor') ?? 'start') as
        'start' | 'middle' | 'end',
    },
    num(n, 'font-size') || 12
  );
}

const overlaps = (a: LabelRect, b: LabelRect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function labels(svgText: string) {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const plot = doc.querySelector('.dgmo-plot-rect');
  const plotTop = plot ? num(plot, 'y') : undefined;
  const bands = Array.from(doc.querySelectorAll('.dgmo-annotation-band rect'));
  const others = Array.from(doc.querySelectorAll('text')).filter(
    (t) => !t.classList.contains('dgmo-annotation-band-label') && t.textContent
  );
  const all = Array.from(doc.querySelectorAll('.dgmo-annotation-band-label'));
  return {
    plotTop,
    bands,
    list: all.map((el) => {
      const box = textBox(el);
      const line = el.getAttribute('data-line-number');
      const band = bands.find(
        (b) => b.parentElement?.getAttribute('data-line-number') === line
      )!;
      return {
        text: el.textContent,
        box,
        band: {
          x: num(band, 'x'),
          y: num(band, 'y'),
          w: num(band, 'width'),
          h: num(band, 'height'),
        },
        onText: others
          .filter((t) => overlaps(box, textBox(t)))
          .map((t) => t.textContent),
        onLabel: all
          .filter((o) => o !== el && overlaps(box, textBox(o)))
          .map((o) => o.textContent),
      };
    }),
  };
}

// The reporter's chart, verbatim in what matters: a `60m` band whose
// column holds the chart's tallest point and its value label.
const ANTENNAS = `scatter HF Antenna Lengths
subtitle Dipole and inverted-V: length of each leg (ft). EFHW: total single-wire length (ft)
x-axis Frequency (MHz) 5..30 log
y-axis Length (ft) 0..90
connect

band x 5.3305..5.4065 60m
band x 7.0..7.3 40m
band x 10.1..10.15 30m
band x 14.0..14.35 20m
band x 18.068..18.168 17m
band x 21.0..21.45 15m
band x 24.89..24.99 12m
band x 28.0..29.7 10m

[EFHW (total wire)] orange
  87.2 ft   5.37 87.2
  65.5 ft   7.15 65.5
  46.2 ft 10.125 46.2
  33.0 ft 14.175 33.0
  25.8 ft 18.118 25.8
  22.0 ft 21.225 22.0
  18.8 ft  24.94 18.8
  16.2 ft  28.85 16.2

[Dipole (each leg)] green
  43.6 ft   5.37 43.6
  32.7 ft   7.15 32.7
  23.1 ft 10.125 23.1
  16.5 ft 14.175 16.5
  12.9 ft 18.118 12.9
  11.0 ft 21.225 11.0
  9.4 ft   24.94  9.4
  8.1 ft   28.85  8.1
`;

describe('band label lane (#2759)', () => {
  it('scatter: every `band x` label sits above the plot, over its band, touching no text', async () => {
    const svg = await renderDataChartD3(
      ANTENNAS,
      'dark',
      getPalette('nord').dark
    );
    const { plotTop, list } = labels(svg);
    expect(plotTop).toBeDefined();
    expect(list.map((l) => l.text)).toEqual([
      '60m',
      '40m',
      '30m',
      '20m',
      '17m',
      '15m',
      '12m',
      '10m',
    ]);
    for (const l of list) {
      expect(l.box.y + l.box.h).toBeLessThanOrEqual(plotTop!);
      expect(l.onText).toEqual([]);
      expect(l.onLabel).toEqual([]);
      // Centred over its band: the band's middle is under the label.
      const mid = l.band.x + l.band.w / 2;
      expect(mid).toBeGreaterThanOrEqual(l.box.x);
      expect(mid).toBeLessThanOrEqual(l.box.x + l.box.w);
    }
  });

  it('scatter: the lane pushes the plot down by its height', async () => {
    const without = ANTENNAS.replace(/^band x .*\n/gm, '');
    const a = labels(
      await renderDataChartD3(ANTENNAS, 'dark', getPalette('nord').dark)
    );
    const b = labels(
      await renderDataChartD3(without, 'dark', getPalette('nord').dark)
    );
    expect(a.plotTop! - b.plotTop!).toBe(19);
  });

  it('scatter: a label that would touch one already in the lane stays inside its band', async () => {
    const svg = await renderDataChartD3(
      'scatter S\nx-axis X 0..100\nband x 40..41 Left one\nband x 42..43 Right one\nA 10 10\nB 90 90',
      'light',
      getPalette('nord').light
    );
    const { plotTop, list } = labels(svg);
    const [first, second] = list;
    expect(first!.box.y + first!.box.h).toBeLessThanOrEqual(plotTop!);
    expect(second!.box.y).toBeGreaterThanOrEqual(plotTop!);
    expect(first!.onLabel).toEqual([]);
  });

  it('horizontal bar: a band label sits above the plot, clear of the value labels', async () => {
    const svg = await renderDataChartD3(
      'bar S\norientation-horizontal\nband 80..100 Target\nA 95\nB 60\nC 99',
      'light',
      getPalette('nord').light
    );
    const { plotTop, list } = labels(svg);
    expect(list.map((l) => l.text)).toEqual(['Target']);
    expect(list[0]!.box.y + list[0]!.box.h).toBeLessThanOrEqual(plotTop!);
    expect(list[0]!.onText).toEqual([]);
  });

  it('a row band (`band` on y) keeps its label inside the plot', async () => {
    const svg = await renderDataChartD3(
      'scatter S\ny-axis 0..10\nband 6..9 High\nA 1 2\nB 4 3',
      'light',
      getPalette('nord').light
    );
    const { plotTop, list } = labels(svg);
    expect(list[0]!.box.y).toBeGreaterThanOrEqual(plotTop!);
    expect(list[0]!.box.y).toBeGreaterThanOrEqual(list[0]!.band.y);
  });
});
