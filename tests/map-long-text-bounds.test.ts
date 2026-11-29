// map-long-text-bounds.test.ts — no text on a map runs off the canvas,
// whatever its input (#2453). The title and subtitle wrap to two lines and
// then end in `…`; legend entries, POI labels and route labels are cut to a
// cap; anything cut keeps the author's whole text in `data-full-text`.
import { describe, it, expect } from 'vitest';
import { render } from '../src/render';
import { loadMapData } from '../src/map/load-data';
import { measureText } from '../src/utils/text-measure';
import { FULL_TEXT_ATTR } from '../src/utils/full-text';

const LONG =
  'An extremely long label that keeps going well past any sensible width for a banner or ribbon or readout An extremely long label that keeps going well past any sensible width for a banner or ribbon or readout';

/** `map-pressure-16-break-long-names` from the chart pressure sweep (#2409),
 *  as the owner saw it in My Diagrams on 2026-11-26. */
const PRESSURE_16 = [
  `map ${LONG} `,
  '// break: very long labels, tag values, title, footnote',
  `tag ${LONG}  as t`,
  `  ${LONG}  red`,
  `poi Tokyo label: ${LONG} , t: ${LONG} `,
  `Japan t: ${LONG} `,
  `footnote ${LONG} `,
].join('\n');

/** The same pressure on the subtitle and a route leg's label. */
const ROUTE = [
  `map ${LONG}`,
  `subtitle ${LONG}`,
  'poi 25.73 -79.30 as bimini label: Bimini',
  'poi 25.05 -77.35 as nassau label: Nassau',
  'route bimini',
  `  ~${LONG}~> nassau`,
].join('\n');

/** Sum of every `translate(x …)` from the element up to the root. */
function offsetX(el: Element): number {
  let x = 0;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const t = e.getAttribute('transform');
    for (const m of t?.matchAll(/translate\(\s*([-\d.e]+)/g) ?? [])
      x += Number(m[1]);
  }
  return x;
}

/** Each drawn line of every `<text>`, as a horizontal extent. */
function textBoxes(svg: string) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const vb = doc.documentElement
    .getAttribute('viewBox')!
    .split(' ')
    .map(Number);
  const boxes: { text: string; left: number; right: number }[] = [];
  for (const t of Array.from(doc.querySelectorAll('text'))) {
    const fs = Number(
      t.getAttribute('font-size') ??
        t.parentElement?.getAttribute('font-size') ??
        11
    );
    const bold = /bold|[6-9]00/.test(t.getAttribute('font-weight') ?? '');
    const anchor = t.getAttribute('text-anchor') ?? 'start';
    const ox = offsetX(t);
    const spans = Array.from(t.querySelectorAll('tspan'));
    const lines: [number, string][] = spans.length
      ? spans.map((s) => [
          Number(s.getAttribute('x') ?? t.getAttribute('x') ?? 0),
          s.textContent ?? '',
        ])
      : [[Number(t.getAttribute('x') ?? 0), t.textContent ?? '']];
    for (const [x, text] of lines) {
      if (!text.trim()) continue;
      const w = measureText(text, fs, { bold });
      const left =
        ox + x - (anchor === 'middle' ? w / 2 : anchor === 'end' ? w : 0);
      boxes.push({ text, left, right: left + w });
    }
  }
  return { boxes, x0: vb[0]!, x1: vb[0]! + vb[2]! };
}

const CANVASES = [
  [1200, 800],
  [520, 900],
] as const;

describe('map long text stays on the canvas (#2453)', () => {
  for (const [name, src] of [
    ['pressure-16', PRESSURE_16],
    ['subtitle and route label', ROUTE],
  ] as const)
    for (const [width, height] of CANVASES)
      it(`${name} at ${width}x${height}: every text box lies inside`, async () => {
        const { svg } = await render(src, {
          mapData: loadMapData,
          theme: 'light',
          width,
          height,
        });
        const { boxes, x0, x1 } = textBoxes(svg);
        const out = boxes
          .filter((b) => b.left < x0 - 0.5 || b.right > x1 + 0.5)
          .map((b) => `${b.text.slice(0, 40)} [${b.left}, ${b.right}]`);
        expect(out).toEqual([]);
      });

  it('wraps the title to two lines, then cuts it with … and keeps its full text', async () => {
    const titleAt = async (width: number) => {
      const { svg } = await render(PRESSURE_16, {
        mapData: loadMapData,
        width,
        height: 800,
      });
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const title = doc.querySelector('text.dgmo-map-title')!;
      return {
        lines: Array.from(title.querySelectorAll('tspan')).map(
          (t) => t.textContent!
        ),
        full: title.getAttribute(FULL_TEXT_ATTR),
      };
    };
    // Wide enough for two lines: wrapped, nothing cut.
    const wide = await titleAt(1200);
    expect(wide.lines).toHaveLength(2);
    expect(wide.lines.join(' ')).toBe(LONG);
    expect(wide.full).toBeNull();
    // Too narrow for two: the second line ends in … and the whole rides along.
    const narrow = await titleAt(520);
    expect(narrow.lines).toHaveLength(2);
    expect(narrow.lines[1]!.endsWith('…')).toBe(true);
    expect(narrow.full).toBe(LONG);
  });

  it('cuts the POI and route labels and keeps their full text', async () => {
    for (const src of [PRESSURE_16, ROUTE]) {
      const { svg } = await render(src, {
        mapData: loadMapData,
        width: 1200,
        height: 800,
      });
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const cut = Array.from(
        doc.querySelectorAll(`text[${FULL_TEXT_ATTR}]`)
      ).filter((t) => !t.classList.contains('dgmo-map-title'));
      const label = cut.find((t) =>
        src === ROUTE
          ? !t.classList.contains('dgmo-map-subtitle')
          : t.hasAttribute('data-poi')
      );
      expect(label, 'a cut label').toBeDefined();
      expect(label!.textContent!.endsWith('…')).toBe(true);
      expect(label!.getAttribute(FULL_TEXT_ATTR)).toBe(LONG);
    }
  });

  it('draws a label that fits exactly as before, with no full-text mark', async () => {
    const { svg } = await render('map Short\npoi Tokyo label: Head office', {
      mapData: loadMapData,
      width: 1200,
      height: 800,
    });
    expect(svg).toContain('>Head office</text>');
    expect(svg).not.toContain(FULL_TEXT_ATTR);
  });
});
