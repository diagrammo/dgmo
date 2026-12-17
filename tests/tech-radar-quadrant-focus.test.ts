import { describe, it, expect, beforeAll, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseTechRadar } from '../src/tech-radar/parser';
import {
  renderQuadrantFocus,
  renderQuadrantFocusForExport,
} from '../src/tech-radar/interactive';
import { getPalette } from '../src/palettes';
import type { QuadrantPosition } from '../src/tech-radar/types';

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  Object.defineProperty(globalThis, 'document', {
    value: win.document,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: win,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: win.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'HTMLElement', {
    value: win.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'SVGElement', {
    value: win.SVGElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    value: (cb: () => void) => {
      cb();
      return 0;
    },
    configurable: true,
  });
});

const SOURCE = `tech-radar Focus

rings
  Adopt
  Trial
  Assess
  Hold

Techniques quadrant: top-right
  CD ring: Adopt, trend: stable
  Micro Frontends ring: Trial, trend: up
  Contract Tests ring: Trial, trend: new
  Mob Review ring: Trial, trend: down
  Pair Rotation ring: Trial
  Inner Source ring: Hold

Tools quadrant: top-left
  Copilot ring: Trial, trend: new
  Webpack ring: Hold, trend: down

Platforms quadrant: bottom-left
  Kubernetes ring: Adopt
  Serverless ring: Trial

Languages quadrant: bottom-right
  TypeScript ring: Adopt, trend: stable
  Rust ring: Assess, trend: new
`;

const POSITIONS: QuadrantPosition[] = [
  'top-right',
  'top-left',
  'bottom-left',
  'bottom-right',
];
const palette = getPalette('nord').light;
const dims = { width: 900, height: 600 };

const round = (v: string | null) =>
  (v ?? '').replace(/-?\d+\.\d+/g, (n) => Number(n).toFixed(2));

/** Ring band outlines and blip marks of one drawn quadrant, numbers rounded. */
function summarise(svg: SVGSVGElement, interactive: boolean) {
  const bands = [...svg.querySelectorAll('path')]
    .filter((p) => !p.hasAttribute('data-ring-arc'))
    .map((p) => round(p.getAttribute('d')));
  const blipGroups = interactive
    ? [...svg.querySelectorAll('g[data-line-number]')]
    : [...svg.querySelectorAll(':scope > g')];
  const blips = blipGroups.map((g) => {
    const text = g.querySelector('text')!;
    return `${text.textContent}@${round(text.getAttribute('x'))},${round(text.getAttribute('y'))} marks=${g.children.length}`;
  });
  return { bands, blips };
}

function draw(pos: QuadrantPosition, interactive: boolean) {
  const parsed = parseTechRadar(SOURCE);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const onClick = vi.fn();
  if (interactive) {
    renderQuadrantFocus(container, parsed, pos, palette, false, onClick, dims);
  } else {
    renderQuadrantFocusForExport(container, parsed, pos, palette, false, dims);
  }
  const svg = container.querySelector('svg')!;
  return { svg, onClick, parsed };
}

// Captured from the code as it was before the ring geometry and blip
// placement were shared between the interactive and the export drawing.
const EXPECTED: Record<string, { bands: string[]; blips: string[] }> = {
  'interactive top-right': {
    bands: [
      'M427.90,450 A419.90,419.90 0 0,0 8.00,30.10 L8.00,135.08 A314.92,314.92 0 0,1 322.92,450 Z',
      'M322.92,450 A314.92,314.92 0 0,0 8.00,135.08 L8.00,240.05 A209.95,209.95 0 0,1 217.95,450 Z',
      'M217.95,450 A209.95,209.95 0 0,0 8.00,240.05 L8.00,345.02 A104.97,104.97 0 0,1 112.97,450 Z',
      'M112.97,450 A104.97,104.97 0 0,0 8.00,345.02 L8,450 A0,0 0 0,1 8,450 Z',
      'M135.37,429.85 A13,13 0 0,1 128.88,405.08',
      'M104.26,289.62 A13,13 0 0,1 125.26,304.27',
    ],
    blips: [
      '3@45.11,415.89 marks=2',
      '4@134.31,419.89 marks=3',
      '5@137.15,362.92 marks=3',
      '6@113.47,301.80 marks=3',
      '7@41.11,326.69 marks=2',
      '8@267.80,193.20 marks=2',
    ],
  },
  'interactive top-left': {
    bands: [
      'M442,30.10 A419.90,419.90 0 0,0 22.10,450.00 L127.08,450.00 A314.92,314.92 0 0,1 442,135.08 Z',
      'M442,135.08 A314.92,314.92 0 0,0 127.08,450.00 L232.05,450 A209.95,209.95 0 0,1 442,240.05 Z',
      'M442,240.05 A209.95,209.95 0 0,0 232.05,450 L337.02,450 A104.97,104.97 0 0,1 442,345.02 Z',
      'M442,345.02 A104.97,104.97 0 0,0 337.02,450 L442,450 A0,0 0 0,1 442,450 Z',
      'M171.55,197.66 A13,13 0 0,1 189.66,179.55',
    ],
    blips: ['1@330.66,341.66 marks=3', '2@182.20,193.20 marks=3'],
  },
  'interactive bottom-left': {
    bands: [
      'M22.10,8.00 A419.90,419.90 0 0,0 442.00,427.90 L442.00,322.92 A314.92,314.92 0 0,1 127.08,8.00 Z',
      'M127.08,8.00 A314.92,314.92 0 0,0 442.00,322.92 L442.00,217.95 A209.95,209.95 0 0,1 232.05,8.00 Z',
      'M232.05,8.00 A209.95,209.95 0 0,0 442.00,217.95 L442,112.97 A104.97,104.97 0 0,1 337.02,8.00 Z',
      'M337.02,8.00 A104.97,104.97 0 0,0 442,112.97 L442,8 A0,0 0 0,1 442,8 Z',
    ],
    blips: ['11@404.89,48.11 marks=2', '12@330.66,122.34 marks=2'],
  },
  'interactive bottom-right': {
    bands: [
      'M8.00,427.90 A419.90,419.90 0 0,0 427.90,8.00 L322.92,8.00 A314.92,314.92 0 0,1 8.00,322.92 Z',
      'M8.00,322.92 A314.92,314.92 0 0,0 322.92,8.00 L217.95,8.00 A209.95,209.95 0 0,1 8.00,217.95 Z',
      'M8.00,217.95 A209.95,209.95 0 0,0 217.95,8.00 L112.97,8.00 A104.97,104.97 0 0,1 8.00,112.97 Z',
      'M8.00,112.97 A104.97,104.97 0 0,0 112.97,8.00 L8,8 A0,0 0 0,1 8,8 Z',
    ],
    blips: ['9@45.11,48.11 marks=2', '10@193.57,196.57 marks=3'],
  },
  'export top-right': {
    bands: [
      'M385.15,405 A377.15,377.15 0 0,0 8.00,27.85 L8.00,122.14 A282.86,282.86 0 0,1 290.86,405 Z',
      'M290.86,405 A282.86,282.86 0 0,0 8.00,122.14 L8.00,216.43 A188.57,188.57 0 0,1 196.57,405 Z',
      'M196.57,405 A188.57,188.57 0 0,0 8.00,216.43 L8.00,310.71 A94.29,94.29 0 0,1 102.29,405 Z',
      'M102.29,405 A94.29,94.29 0 0,0 8.00,310.71 L8,405 A0,0 0 0,1 8,405 Z',
      'M123.79,387.88 A13,13 0 0,1 117.30,363.12',
      'M92.76,261.10 A13,13 0 0,1 113.76,275.75',
    ],
    blips: [
      '3@41.34,374.66 marks=2',
      '4@122.73,377.93 marks=3',
      '5@124.00,327.09 marks=3',
      '6@101.97,273.27 marks=3',
      '7@38.07,293.27 marks=2',
      '8@241.35,174.65 marks=2',
    ],
  },
  'export top-left': {
    bands: [
      'M397,27.85 A377.15,377.15 0 0,0 19.85,405.00 L114.14,405.00 A282.86,282.86 0 0,1 397,122.14 Z',
      'M397,122.14 A282.86,282.86 0 0,0 114.14,405.00 L208.43,405 A188.57,188.57 0 0,1 397,216.43 Z',
      'M397,216.43 A188.57,188.57 0 0,0 208.43,405 L302.71,405 A94.29,94.29 0 0,1 397,310.71 Z',
      'M397,310.71 A94.29,94.29 0 0,0 302.71,405 L397,405 A0,0 0 0,1 397,405 Z',
      'M153.00,179.11 A13,13 0 0,1 171.11,161.00',
    ],
    blips: ['1@296.99,307.99 marks=3', '2@163.65,174.65 marks=3'],
  },
  'export bottom-left': {
    bands: [
      'M19.85,8.00 A377.15,377.15 0 0,0 397.00,385.15 L397.00,290.86 A282.86,282.86 0 0,1 114.14,8.00 Z',
      'M114.14,8.00 A282.86,282.86 0 0,0 397.00,290.86 L397.00,196.57 A188.57,188.57 0 0,1 208.43,8.00 Z',
      'M208.43,8.00 A188.57,188.57 0 0,0 397.00,196.57 L397,102.29 A94.29,94.29 0 0,1 302.71,8.00 Z',
      'M302.71,8.00 A94.29,94.29 0 0,0 397,102.29 L397,8 A0,0 0 0,1 397,8 Z',
    ],
    blips: ['11@363.66,44.34 marks=2', '12@296.99,111.01 marks=2'],
  },
  'export bottom-right': {
    bands: [
      'M8.00,385.15 A377.15,377.15 0 0,0 385.15,8.00 L290.86,8.00 A282.86,282.86 0 0,1 8.00,290.86 Z',
      'M8.00,290.86 A282.86,282.86 0 0,0 290.86,8.00 L196.57,8.00 A188.57,188.57 0 0,1 8.00,196.57 Z',
      'M8.00,196.57 A188.57,188.57 0 0,0 196.57,8.00 L102.29,8.00 A94.29,94.29 0 0,1 8.00,102.29 Z',
      'M8.00,102.29 A94.29,94.29 0 0,0 102.29,8.00 L8,8 A0,0 0 0,1 8,8 Z',
    ],
    blips: ['9@41.34,44.34 marks=2', '10@174.68,177.68 marks=3'],
  },
};

describe('tech-radar quadrant focus', () => {
  for (const interactive of [true, false]) {
    for (const pos of POSITIONS) {
      const key = `${interactive ? 'interactive' : 'export'} ${pos}`;
      it(`${key}: bands and blips`, () => {
        const { svg } = draw(pos, interactive);
        expect(summarise(svg, interactive)).toEqual(EXPECTED[key]);
      });
    }
  }

  it('hovering a ring tints it; leaving restores', () => {
    const { svg } = draw('top-right', true);
    const trial = svg.querySelector('path[data-ring-arc="Trial"]')!;
    trial.dispatchEvent(new window.Event('mouseenter'));
    const arcs = [...svg.querySelectorAll('path[data-ring-arc]')];
    expect(arcs.map((a) => a.getAttribute('data-ring-arc'))).toEqual([
      'Hold',
      'Assess',
      'Trial',
      'Adopt',
    ]);
    expect(arcs.map((a) => a.getAttribute('opacity'))).toEqual([
      '1',
      '1',
      '0.15',
      '1',
    ]);
    trial.dispatchEvent(new window.Event('mouseleave'));
    expect(
      [...svg.querySelectorAll('path[data-ring-arc]')].every(
        (a) =>
          a.getAttribute('opacity') === '1' &&
          a.getAttribute('fill') === 'transparent'
      )
    ).toBe(true);
  });

  it('clicking a blip reports its source line', () => {
    const { svg, onClick } = draw('top-right', true);
    const blip = svg.querySelector('g[data-line-number]')!;
    blip.dispatchEvent(new window.Event('click'));
    expect(onClick).toHaveBeenCalledWith(
      Number(blip.getAttribute('data-line-number'))
    );
  });
});
