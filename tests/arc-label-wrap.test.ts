// arc-label-wrap.test.ts — a long arc node label stays inside the canvas
// (#2417). It wraps onto lines first and is cut with `…` only when wrapping is
// not enough; the cut node carries its full name in data-full-text and shows
// it while hovered. Short labels draw exactly as before (one <text>, no tspan).
//
// jsdom has no layout, so the bounds are computed from the drawn attributes:
// each line's width is measured with the same text metrics the renderer uses,
// then placed through the label's anchor, line offsets and -45° rotation.

import { describe, it, expect } from 'vitest';
import { renderArcDiagram } from '../src/arc/renderer';
import { parseArc } from '../src/arc/parser';
import { getPalette } from '../src/palettes';
import { measureText } from '../src/utils/text-measure';
import { FULL_TEXT_ATTR } from '../src/utils/full-text';

const LONG_A =
  'The quarterly regional planning committee for infrastructure, logistics, ' +
  'procurement and vendor relations across the northern and western ' +
  'territories, including every satellite office that reports to it directly ' +
  'or through a delegated sub-committee of the board';
const LONG_B =
  'Customer experience and retention working group responsible for the ' +
  'onboarding journey, the support knowledge base, the escalation policy and ' +
  'the annual satisfaction survey with all of its regional follow-up sessions';

function source(orientation: 'horizontal' | 'vertical'): string {
  const directive = orientation === 'vertical' ? 'orientation-vertical\n' : '';
  return `arc Long labels
${directive}
${LONG_A} -> Short 5
${LONG_B} -> Short 3
${LONG_A} -> ${LONG_B} 2
`;
}

function render(
  src: string,
  dims: { width: number; height: number } | null,
  containerWidth = 600
): HTMLDivElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: containerWidth });
  Object.defineProperty(container, 'clientHeight', { value: 400 });
  document.body.appendChild(container);
  renderArcDiagram(
    container,
    parseArc(src),
    getPalette('slate').light,
    false,
    undefined,
    dims ?? undefined
  );
  return container;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The label's lines and the dy (px) of each, top to bottom. */
function labelLines(text: Element): { line: string; dy: number }[] {
  const tspans = [...text.querySelectorAll('tspan')];
  const font = Number(text.getAttribute('font-size'));
  if (tspans.length === 0) {
    const dy = text.getAttribute('dy') === '0.35em' ? 0.35 * font : 0;
    return [{ line: text.textContent ?? '', dy }];
  }
  let acc = 0;
  return tspans.map((t) => {
    acc += Number(t.getAttribute('dy') ?? 0);
    return { line: t.textContent ?? '', dy: acc };
  });
}

/** Bounds of a node label in its group's coordinates. */
function labelBox(text: Element): Box {
  const x = Number(text.getAttribute('x'));
  const y = Number(text.getAttribute('y'));
  const font = Number(text.getAttribute('font-size'));
  const anchor = text.getAttribute('text-anchor');
  const rotated = /rotate\(-45/.test(text.getAttribute('transform') ?? '');
  const corners: [number, number][] = [];
  for (const { line, dy } of labelLines(text)) {
    const w = measureText(line, font);
    const left = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    // Baseline at y + dy; glyphs from ~0.8em above it to ~0.2em below.
    const top = y + dy - font * 0.8;
    const bottom = y + dy + font * 0.2;
    corners.push(
      [left, top],
      [left + w, top],
      [left, bottom],
      [left + w, bottom]
    );
  }
  const placed = rotated
    ? corners.map(([cx, cy]) => {
        const dx = cx - x;
        const dyy = cy - y;
        const c = Math.SQRT1_2;
        return [x + dx * c + dyy * c, y - dx * c + dyy * c] as [number, number];
      })
    : corners;
  return {
    x0: Math.min(...placed.map((p) => p[0])),
    y0: Math.min(...placed.map((p) => p[1])),
    x1: Math.max(...placed.map((p) => p[0])),
    y1: Math.max(...placed.map((p) => p[1])),
  };
}

/** Plot group offset (translate on the root <g>) and the SVG's viewBox. */
function frame(container: HTMLDivElement) {
  const svg = container.querySelector('svg')!;
  const [, , vw, vh] = svg.getAttribute('viewBox')!.split(' ').map(Number);
  const g = svg.querySelector(':scope > g')!;
  const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(
    g.getAttribute('transform') ?? ''
  )!;
  return { vw: vw!, vh: vh!, tx: Number(m[1]), ty: Number(m[2]) };
}

function expectInside(
  b: Box,
  f: { vw: number; vh: number; tx: number; ty: number }
): void {
  expect(b.x0 + f.tx).toBeGreaterThanOrEqual(0);
  expect(b.y0 + f.ty).toBeGreaterThanOrEqual(0);
  expect(b.x1 + f.tx).toBeLessThanOrEqual(f.vw);
  expect(b.y1 + f.ty).toBeLessThanOrEqual(f.vh);
}

/** Three groups of short nodes, one node carrying the 250-character name. */
function groupedSource(orientation: 'horizontal' | 'vertical'): string {
  const directive = orientation === 'vertical' ? 'orientation-vertical\n' : '';
  return `arc Grouped long labels
${directive}
[Frontend]
  Web App
  ${LONG_A}
  Mobile App
[Core Services]
  API Gateway
  Auth Service
  Billing
[External]
  Payments
  Email Provider
  Analytics

Web App -> API Gateway 4
${LONG_A} -> Auth Service 3
Mobile App -> Billing 2
API Gateway -> Payments 2
Auth Service -> Email Provider 1
Billing -> Analytics 1
`;
}

const LAYOUTS = ['horizontal', 'vertical'] as const;
const MODES = [
  ['preview', null],
  ['export', { width: 600, height: 400 }],
] as const;

describe('arc long node labels (#2417)', () => {
  for (const orientation of LAYOUTS) {
    for (const [mode, dims] of MODES) {
      it(`keeps a 250-character label inside the SVG — ${orientation}, ${mode}`, () => {
        expect(LONG_A.length).toBeGreaterThanOrEqual(250);
        const container = render(source(orientation), dims);
        const { vw, vh, tx, ty } = frame(container);
        const labels = [...container.querySelectorAll('.arc-node text')];
        expect(labels).toHaveLength(3);
        for (const label of labels)
          expectInside(labelBox(label), { vw, vh, tx, ty });
        container.remove();
      });
    }

    it(`wraps first and cuts only the last line — ${orientation}`, () => {
      const container = render(source(orientation), null);
      const node = container.querySelector(`.arc-node[data-node="${LONG_A}"]`)!;
      const lines = [...node.querySelectorAll('text tspan')].map(
        (t) => t.textContent ?? ''
      );
      expect(lines.length).toBeGreaterThan(1);
      for (const line of lines.slice(0, -1)) expect(line).not.toMatch(/…$/);
      expect(lines.at(-1)).toMatch(/…$/);
      expect(node.getAttribute(FULL_TEXT_ATTR)).toBe(LONG_A);
      container.remove();
    });

    for (const [mode, dims] of MODES) {
      it(`shows the full name, inside the SVG, while hovered — ${orientation}, ${mode}`, () => {
        const container = render(source(orientation), dims);
        const { vw, vh, tx, ty } = frame(container);
        const node = container.querySelector(
          `.arc-node[data-node="${LONG_A}"]`
        )!;
        const text = node.querySelector('text')!;
        const cut = text.textContent;
        const before = ['x', 'y', 'text-anchor', 'transform'].map((k) =>
          text.getAttribute(k)
        );
        node.dispatchEvent(new MouseEvent('mouseenter'));
        const shown = labelLines(text).map((l) => l.line);
        // Lines break at spaces, and after a hyphen (`sub-` / `committee`).
        expect(shown.join(' ').replace(/- /g, '-')).toBe(LONG_A);
        for (const line of shown) expect(line).not.toMatch(/…$/);
        expect(shown.length).toBeGreaterThan(1);
        expectInside(labelBox(text), { vw, vh, tx, ty });
        node.dispatchEvent(new MouseEvent('mouseleave'));
        expect(text.textContent).toBe(cut);
        expect(
          ['x', 'y', 'text-anchor', 'transform'].map((k) =>
            text.getAttribute(k)
          )
        ).toEqual(before);
        container.remove();
      });
    }

    it(`draws a short label whole, with no tspan or full-text mark — ${orientation}`, () => {
      const container = render(source(orientation), null);
      const node = container.querySelector('.arc-node[data-node="Short"]')!;
      expect(node.querySelector('text')!.textContent).toBe('Short');
      expect(node.querySelectorAll('tspan')).toHaveLength(0);
      expect(node.hasAttribute(FULL_TEXT_ATTR)).toBe(false);
      container.remove();
    });

    for (const [mode, dims] of MODES) {
      for (const width of [600, 1200]) {
        it(`keeps labels and dots inside the SVG with three groups — ${orientation}, ${mode}, ${width}px`, () => {
          const container = render(
            groupedSource(orientation),
            dims && { ...dims, width },
            width
          );
          const f = frame(container);
          const nodes = [...container.querySelectorAll('.arc-node')];
          expect(nodes).toHaveLength(9);
          for (const node of nodes) {
            const label = node.querySelector('text')!;
            expectInside(labelBox(label), f);
            const dot = node.querySelector('circle')!;
            const cx = Number(dot.getAttribute('cx')) + f.tx;
            const cy = Number(dot.getAttribute('cy')) + f.ty;
            const r = Number(dot.getAttribute('r'));
            expect(cx - r).toBeGreaterThanOrEqual(0);
            expect(cx + r).toBeLessThanOrEqual(f.vw);
            expect(cy - r).toBeGreaterThanOrEqual(0);
            expect(cy + r).toBeLessThanOrEqual(f.vh);
          }
          container.remove();
        });
      }
    }
  }
});
