import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseTechRadar } from '../src/tech-radar/parser';
import { computeRadarLayout } from '../src/tech-radar/layout';
import { renderTechRadar } from '../src/tech-radar/renderer';
import { getPalette } from '../src/palettes';
import * as fs from 'node:fs';
import * as path from 'node:path';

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
});

const nordLight = getPalette('nord').light;

const BASIC_RADAR = `tech-radar My Tech Radar

rings
  Adopt
  Trial
  Assess
  Hold

top-right Techniques
  CD ring: Adopt, trend: stable
    Fully adopted across all services.
  Micro Frontends ring: Trial, trend: up

top-left Tools
  Copilot ring: Trial, trend: new
  Webpack ring: Hold, trend: down

bottom-left Platforms
  Kubernetes ring: Adopt
  Serverless ring: Trial

bottom-right Languages
  TypeScript ring: Adopt, trend: stable
  Rust ring: Assess, trend: new
`;

// ============================================================
// Parser Tests
// ============================================================

describe('tech-radar parser — basic', () => {
  it('parses title, rings, quadrants, and blips', () => {
    const result = parseTechRadar(BASIC_RADAR);
    expect(result.type).toBe('tech-radar');
    expect(result.title).toBe('My Tech Radar');
    expect(result.rings).toHaveLength(4);
    expect(result.rings[0].name).toBe('Adopt');
    expect(result.rings[3].name).toBe('Hold');
    expect(result.quadrants).toHaveLength(4);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.error).toBeNull();
  });

  it('parses quadrant positions correctly', () => {
    const result = parseTechRadar(BASIC_RADAR);
    const positions = result.quadrants.map((q) => q.position).sort();
    expect(positions).toEqual([
      'bottom-left',
      'bottom-right',
      'top-left',
      'top-right',
    ]);
  });

  it('parses blips with ring and trend', () => {
    const result = parseTechRadar(BASIC_RADAR);
    const techniques = result.quadrants.find(
      (q) => q.position === 'top-right'
    )!;
    expect(techniques.blips).toHaveLength(2);
    expect(techniques.blips[0].name).toBe('CD');
    expect(techniques.blips[0].ring).toBe('Adopt');
    expect(techniques.blips[0].trend).toBe('stable');
    expect(techniques.blips[1].name).toBe('Micro Frontends');
    expect(techniques.blips[1].ring).toBe('Trial');
    expect(techniques.blips[1].trend).toBe('up');
  });

  it('collects multi-line descriptions', () => {
    const result = parseTechRadar(BASIC_RADAR);
    const techniques = result.quadrants.find(
      (q) => q.position === 'top-right'
    )!;
    expect(techniques.blips[0].description).toEqual([
      'Fully adopted across all services.',
    ]);
    expect(techniques.blips[1].description).toEqual([]);
  });

  it('handles optional trend (null when omitted)', () => {
    const result = parseTechRadar(BASIC_RADAR);
    const platforms = result.quadrants.find(
      (q) => q.position === 'bottom-left'
    )!;
    expect(platforms.blips[0].name).toBe('Kubernetes');
    expect(platforms.blips[0].trend).toBeNull();
  });
});

describe('tech-radar parser — directives', () => {
  it('removed show-blip-legend warns W_UNKNOWN_DIRECTIVE and has no effect', () => {
    const radar = `tech-radar With Legend
show-blip-legend

rings
  Adopt
  Trial

top-right Techniques
  CD ring: Adopt
top-left Tools
  Vite ring: Trial
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`;
    const result = parseTechRadar(radar);
    expect(result.options['show-blip-legend']).toBeUndefined();
    expect(result.diagnostics.map((d) => d.code)).toContain(
      'W_UNKNOWN_DIRECTIVE'
    );
    expect(result.error).toBeNull();
  });

  it('omits show-blip-legend when directive is absent', () => {
    const result = parseTechRadar(BASIC_RADAR);
    expect(result.options['show-blip-legend']).toBeUndefined();
  });

  it('parses no-blip-legend directive into options (decision #48)', () => {
    const radar = BASIC_RADAR.replace(
      'tech-radar My Tech Radar\n',
      'tech-radar My Tech Radar\nno-blip-legend\n'
    );
    const result = parseTechRadar(radar);
    expect(result.options['no-blip-legend']).toBe('on');
    expect(result.error).toBeNull();
  });
});

describe('tech-radar parser — global numbering', () => {
  it('assigns globalNumber in correct order (quadrant→ring→declaration)', () => {
    const result = parseTechRadar(BASIC_RADAR);
    // Order: top-left(Copilot=Trial#1, Webpack=Hold#2),
    //        top-right(CD=Adopt#3, MF=Trial#4),
    //        bottom-right(TS=Adopt#5, Rust=Assess#6),
    //        bottom-left(K8s=Adopt#7, Serverless=Trial#8)
    const allBlips = result.quadrants.flatMap((q) => q.blips);
    const numbered = allBlips
      .filter((b) => b.globalNumber > 0)
      .sort((a, b) => a.globalNumber - b.globalNumber);

    expect(numbered).toHaveLength(8);
    expect(numbered[0].name).toBe('Copilot'); // TL, Trial (ring 1)
    expect(numbered[0].globalNumber).toBe(1);
    expect(numbered[1].name).toBe('Webpack'); // TL, Hold (ring 3)
    expect(numbered[1].globalNumber).toBe(2);
  });
});

describe('tech-radar parser — diagnostics', () => {
  it('emits error when rings block is missing', () => {
    const result = parseTechRadar(`tech-radar No Rings

top-right Techniques
  CD ring: Adopt
top-left Tools
  Vite ring: Trial
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);
    expect(result.diagnostics.some((d) => d.message.includes('rings'))).toBe(
      true
    );
  });

  it('emits error when fewer than 4 quadrants', () => {
    const result = parseTechRadar(`tech-radar Missing Quadrants

rings
  Adopt
  Trial

top-right Techniques
  CD ring: Adopt
top-left Tools
  Vite ring: Trial
`);
    expect(
      result.diagnostics.some((d) => d.message.includes('4 quadrants'))
    ).toBe(true);
  });

  it('emits error for duplicate quadrant positions', () => {
    const result = parseTechRadar(`tech-radar Dup

rings
  Adopt

top-right Techniques
  CD ring: Adopt
top-right Tools
  Vite ring: Adopt
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);
    expect(
      result.diagnostics.some((d) => d.message.includes('Duplicate quadrant'))
    ).toBe(true);
  });

  it('emits error for missing ring on blip', () => {
    const result = parseTechRadar(`tech-radar Missing Ring

rings
  Adopt

top-right Techniques
  CD trend: new
top-left Tools
  Vite ring: Adopt
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);
    expect(
      result.diagnostics.some((d) => d.message.includes('no ring assignment'))
    ).toBe(true);
  });

  it('emits error for unknown ring name on blip', () => {
    const result = parseTechRadar(`tech-radar Unknown Ring

rings
  Adopt
  Trial

top-right Techniques
  CD ring: Invented
top-left Tools
  Vite ring: Adopt
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);
    expect(
      result.diagnostics.some((d) => d.message.includes('Unknown ring'))
    ).toBe(true);
  });

  it('emits warning for unknown trend value', () => {
    const result = parseTechRadar(`tech-radar Bad Trend

rings
  Adopt

top-right Techniques
  CD ring: Adopt, trend: sideways
top-left Tools
  Vite ring: Adopt
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);
    expect(
      result.diagnostics.some(
        (d) => d.message.includes('Unknown trend') && d.severity === 'warning'
      )
    ).toBe(true);
  });
});

// ============================================================
// Layout Tests
// ============================================================

describe('tech-radar layout', () => {
  const parsed = parseTechRadar(BASIC_RADAR);

  it('produces deterministic layout', () => {
    const layout1 = computeRadarLayout(parsed, 800, 600);
    const layout2 = computeRadarLayout(parsed, 800, 600);
    expect(layout1).toEqual(layout2);
  });

  it('produces correct number of layout points', () => {
    const layout = computeRadarLayout(parsed, 800, 600);
    const totalBlips = parsed.quadrants.reduce(
      (sum, q) => sum + q.blips.length,
      0
    );
    expect(layout).toHaveLength(totalBlips);
  });

  it('all blips are within their ring band and quadrant arc', () => {
    const layout = computeRadarLayout(parsed, 800, 600);
    const cx = 400;
    const cy = 300;
    const maxRadius = Math.min(cx, cy) * 0.88;

    for (const point of layout) {
      const dx = point.x - cx;
      const dy = point.y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      expect(dist).toBeLessThanOrEqual(maxRadius + 1);
    }
  });

  it('no overlapping blip circles', () => {
    const layout = computeRadarLayout(parsed, 800, 600);
    const minDist = 8; // reasonable minimum distance

    for (let i = 0; i < layout.length; i++) {
      for (let j = i + 1; j < layout.length; j++) {
        const dx = layout[i].x - layout[j].x;
        const dy = layout[i].y - layout[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        expect(dist).toBeGreaterThanOrEqual(minDist);
      }
    }
  });

  it("is stable — adding a blip to one quadrant doesn't affect others", () => {
    const layout1 = computeRadarLayout(parsed, 800, 600);

    // Add a blip to top-right quadrant
    const modified = parseTechRadar(
      BASIC_RADAR + '\n  Extra ring: Adopt, trend: new'
    );
    // That extra blip goes into bottom-right (last quadrant being parsed)
    const layout2 = computeRadarLayout(modified, 800, 600);

    // Check that top-left points haven't changed
    const tlPoints1 = layout1.filter((p) => p.quadrantIndex === 0);
    const tlPoints2 = layout2.filter((p) => p.quadrantIndex === 0);
    expect(tlPoints1).toHaveLength(tlPoints2.length);
    for (let i = 0; i < tlPoints1.length; i++) {
      expect(tlPoints1[i].x).toBeCloseTo(tlPoints2[i].x, 5);
      expect(tlPoints1[i].y).toBeCloseTo(tlPoints2[i].y, 5);
    }
  });
});

describe('tech-radar layout — dense', () => {
  it('handles 50+ blips without overlaps', () => {
    const densePath = path.join(
      __dirname,
      '../gallery/fixtures/tech-radar-dense.dgmo'
    );
    const content = fs.readFileSync(densePath, 'utf-8');
    const parsed = parseTechRadar(content);
    expect(parsed.diagnostics).toHaveLength(0);

    const layout = computeRadarLayout(parsed, 1000, 800);
    const totalBlips = parsed.quadrants.reduce(
      (sum, q) => sum + q.blips.length,
      0
    );
    expect(totalBlips).toBeGreaterThan(50);
    expect(layout).toHaveLength(totalBlips);

    // Check no overlaps (with smaller threshold for dense layouts)
    const minDist = 5;
    let overlaps = 0;
    for (let i = 0; i < layout.length; i++) {
      for (let j = i + 1; j < layout.length; j++) {
        const dx = layout[i].x - layout[j].x;
        const dy = layout[i].y - layout[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < minDist) overlaps++;
      }
    }
    // Allow a small number of near-overlaps in very dense layouts
    expect(overlaps).toBeLessThan(5);
  });
});

// ============================================================
// Renderer Tests (jsdom)
// ============================================================

describe('tech-radar renderer', () => {
  it('renders SVG with correct ring boundaries', () => {
    const parsed = parseTechRadar(BASIC_RADAR);
    const container = document.createElement(
      'div'
    ) as unknown as HTMLDivElement;
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 700 });

    renderTechRadar(container, parsed, nordLight, false);

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();

    // Should have ring boundary circles (4 rings)
    const circles = svg!.querySelectorAll('circle');
    // At least 4 ring boundaries + blip circles
    expect(circles.length).toBeGreaterThanOrEqual(4);
  });

  it('renders correct number of blip groups with data-line-number', () => {
    const parsed = parseTechRadar(BASIC_RADAR);
    const container = document.createElement(
      'div'
    ) as unknown as HTMLDivElement;
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 700 });

    renderTechRadar(container, parsed, nordLight, false);

    const blipGroups = container.querySelectorAll('[data-line-number]');
    const totalBlips = parsed.quadrants.reduce(
      (sum, q) => sum + q.blips.length,
      0
    );
    // Each blip gets a data-line-number on its group, plus listing items
    expect(blipGroups.length).toBeGreaterThanOrEqual(totalBlips);
  });

  it('renders quadrant divider lines', () => {
    const parsed = parseTechRadar(BASIC_RADAR);
    const container = document.createElement(
      'div'
    ) as unknown as HTMLDivElement;
    Object.defineProperty(container, 'clientWidth', { value: 800 });
    Object.defineProperty(container, 'clientHeight', { value: 700 });

    renderTechRadar(container, parsed, nordLight, false);

    const lines = container.querySelectorAll('line');
    expect(lines.length).toBeGreaterThanOrEqual(2); // horizontal + vertical
  });

  it('renders with export dimensions', () => {
    const parsed = parseTechRadar(BASIC_RADAR);
    const container = document.createElement(
      'div'
    ) as unknown as HTMLDivElement;

    renderTechRadar(container, parsed, nordLight, false, undefined, {
      width: 1200,
      height: 900,
    });

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('width')).toBe('1200');
    expect(svg!.getAttribute('height')).toBe('900');
  });

  it('blip listing renders by default; no-blip-legend removes it (decision #48)', () => {
    const radarSuppressed = BASIC_RADAR.replace(
      'tech-radar My Tech Radar\n',
      'tech-radar My Tech Radar\nno-blip-legend\n'
    );
    const parsedDefault = parseTechRadar(BASIC_RADAR);
    const parsedSuppressed = parseTechRadar(radarSuppressed);

    const makeContainer = () => {
      const c = document.createElement('div') as unknown as HTMLDivElement;
      Object.defineProperty(c, 'clientWidth', { value: 800 });
      Object.defineProperty(c, 'clientHeight', { value: 700 });
      return c;
    };

    const cDefault = makeContainer();
    const cSuppressed = makeContainer();
    renderTechRadar(cDefault, parsedDefault, nordLight, false);
    renderTechRadar(cSuppressed, parsedSuppressed, nordLight, false);

    // The listing renders one extra data-line-number group per blip.
    const totalBlips = parsedDefault.quadrants.reduce(
      (sum, q) => sum + q.blips.length,
      0
    );
    const defaultCount = cDefault.querySelectorAll('[data-line-number]').length;
    const suppressedCount =
      cSuppressed.querySelectorAll('[data-line-number]').length;
    expect(defaultCount - suppressedCount).toBe(totalBlips);
  });

  it('no-blip-legend suppresses the listing on export too', () => {
    const radarSuppressed = BASIC_RADAR.replace(
      'tech-radar My Tech Radar\n',
      'tech-radar My Tech Radar\nno-blip-legend\n'
    );
    const parsedDefault = parseTechRadar(BASIC_RADAR);
    const parsedSuppressed = parseTechRadar(radarSuppressed);
    const dims = { width: 1200, height: 900 };

    const cDefault = document.createElement('div') as unknown as HTMLDivElement;
    const cSuppressed = document.createElement(
      'div'
    ) as unknown as HTMLDivElement;
    renderTechRadar(cDefault, parsedDefault, nordLight, false, undefined, dims);
    renderTechRadar(
      cSuppressed,
      parsedSuppressed,
      nordLight,
      false,
      undefined,
      dims
    );

    const totalBlips = parsedDefault.quadrants.reduce(
      (sum, q) => sum + q.blips.length,
      0
    );
    const defaultCount = cDefault.querySelectorAll('[data-line-number]').length;
    const suppressedCount =
      cSuppressed.querySelectorAll('[data-line-number]').length;
    expect(defaultCount - suppressedCount).toBe(totalBlips);
  });
});

// ============================================================
// Fixture Tests
// ============================================================

describe('tech-radar fixture tests', () => {
  it('gallery fixture parses without errors', () => {
    const fixturePath = path.join(
      __dirname,
      '../gallery/fixtures/tech-radar.dgmo'
    );
    const content = fs.readFileSync(fixturePath, 'utf-8');
    const parsed = parseTechRadar(content);
    expect(parsed.diagnostics).toHaveLength(0);
    expect(parsed.quadrants).toHaveLength(4);
    expect(parsed.rings).toHaveLength(4);
  });

  it('dense fixture parses without errors', () => {
    const fixturePath = path.join(
      __dirname,
      '../gallery/fixtures/tech-radar-dense.dgmo'
    );
    const content = fs.readFileSync(fixturePath, 'utf-8');
    const parsed = parseTechRadar(content);
    expect(parsed.diagnostics).toHaveLength(0);
    expect(parsed.quadrants).toHaveLength(4);
    const totalBlips = parsed.quadrants.reduce(
      (sum, q) => sum + q.blips.length,
      0
    );
    expect(totalBlips).toBeGreaterThan(50);
  });
});

// ============================================================
// Edge Cases
// ============================================================

describe('tech-radar parser — edge cases', () => {
  it('handles empty content', () => {
    const result = parseTechRadar('');
    expect(result.error).not.toBeNull();
  });

  it('handles comments', () => {
    const result = parseTechRadar(`tech-radar Commented
// This is a comment

rings
  Adopt
  Trial
  Assess
  Hold

// Quadrants below
top-right Techniques
  // Some technique
  CD ring: Adopt
top-left Tools
  Vite ring: Adopt
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);
    expect(result.title).toBe('Commented');
    expect(result.quadrants).toHaveLength(4);
    const techniques = result.quadrants.find(
      (q) => q.position === 'top-right'
    )!;
    expect(techniques.blips).toHaveLength(1);
  });

  it('handles case-insensitive ring matching', () => {
    const result = parseTechRadar(`tech-radar Case Test

rings
  Adopt
  Trial

top-right Techniques
  CD ring: adopt
top-left Tools
  Vite ring: TRIAL
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Trial
`);
    expect(result.diagnostics).toHaveLength(0);
    // Should use canonical ring names
    const techniques = result.quadrants.find(
      (q) => q.position === 'top-right'
    )!;
    expect(techniques.blips[0].ring).toBe('Adopt');
  });

  it('handles custom quadrant colors', () => {
    const result = parseTechRadar(`tech-radar Colors

rings
  Adopt

top-right Techniques purple
  CD ring: Adopt
top-left Tools
  Vite ring: Adopt
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);
    expect(result.diagnostics).toHaveLength(0);
    const techniques = result.quadrants.find(
      (q) => q.position === 'top-right'
    )!;
    expect(techniques.color).toBe('purple');
  });

  it('tech-radar with no title', () => {
    const result = parseTechRadar(`tech-radar

rings
  Adopt

top-right A
  X ring: Adopt
top-left B
  Y ring: Adopt
bottom-left C
  Z ring: Adopt
bottom-right D
  W ring: Adopt
`);
    expect(result.title).toBe('');
    expect(result.quadrants).toHaveLength(4);
    expect(result.diagnostics).toHaveLength(0);
  });
});

// ============================================================
// Ring Section Syntax (new)
// ============================================================

describe('tech-radar parser — ring section syntax', () => {
  it('parses blips under ring section headers', () => {
    const result = parseTechRadar(`tech-radar Ring Sections

rings
  Adopt
  Trial
  Hold

top-right A
  Adopt
    X
    Y
  Trial
    Z trend: up
top-left B
  Adopt
    W
bottom-left C
  Hold
    V
bottom-right D
  Trial
    U
`);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.quadrants).toHaveLength(4);

    const a = result.quadrants.find((q) => q.position === 'top-right')!;
    expect(a.blips).toHaveLength(3);
    expect(a.blips[0].name).toBe('X');
    expect(a.blips[0].ring).toBe('Adopt');
    expect(a.blips[0].trend).toBeNull();
    expect(a.blips[2].name).toBe('Z');
    expect(a.blips[2].ring).toBe('Trial');
    expect(a.blips[2].trend).toBe('up');
  });

  it('supports descriptions under ring-section blips', () => {
    const result = parseTechRadar(`tech-radar Desc Test

rings
  Adopt
  Trial

top-right A
  Adopt
    Tool X
      First line of description.
      Second line.
top-left B
  Trial
    Tool Y
bottom-left C
  Adopt
    Tool Z
bottom-right D
  Trial
    Tool W
`);
    expect(result.diagnostics).toHaveLength(0);
    const a = result.quadrants.find((q) => q.position === 'top-right')!;
    expect(a.blips[0].description).toEqual([
      'First line of description.',
      'Second line.',
    ]);
  });

  it('mixes old and new syntax in the same file', () => {
    const result = parseTechRadar(`tech-radar Mixed

rings
  Adopt
  Trial

top-right A
  Adopt
    NewSyntax
  OldSyntax ring: Trial, trend: new
top-left B
  Adopt
    B1
bottom-left C
  Trial
    C1
bottom-right D
  Adopt
    D1
`);
    expect(result.diagnostics).toHaveLength(0);
    const a = result.quadrants.find((q) => q.position === 'top-right')!;
    expect(a.blips).toHaveLength(2);
    expect(a.blips[0].name).toBe('NewSyntax');
    expect(a.blips[0].ring).toBe('Adopt');
    expect(a.blips[1].name).toBe('OldSyntax');
    expect(a.blips[1].ring).toBe('Trial');
    expect(a.blips[1].trend).toBe('new');
  });

  it('explicit ring: metadata overrides section ring', () => {
    const result = parseTechRadar(`tech-radar Override

rings
  Adopt
  Trial

top-right A
  Adopt
    Blip ring: Trial
top-left B
  Adopt
    B1
bottom-left C
  Adopt
    C1
bottom-right D
  Adopt
    D1
`);
    expect(result.diagnostics).toHaveLength(0);
    const a = result.quadrants.find((q) => q.position === 'top-right')!;
    expect(a.blips[0].ring).toBe('Trial');
  });

  it('supports ring aliases in declarations and references', () => {
    const result = parseTechRadar(`tech-radar Aliases

rings
  Adopt alias a
  Trial aka t
  Hold

top-right A
  a
    X
  t
    Y trend: up
top-left B
  a
    B1
bottom-left C
  Hold
    C1
bottom-right D
  a
    D1
`);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.rings[0].name).toBe('Adopt');
    expect(result.rings[0].alias).toBe('a');
    expect(result.rings[1].name).toBe('Trial');
    expect(result.rings[1].alias).toBe('t');
    expect(result.rings[2].alias).toBeNull();

    const a = result.quadrants.find((q) => q.position === 'top-right')!;
    expect(a.blips[0].name).toBe('X');
    expect(a.blips[0].ring).toBe('Adopt'); // resolved from alias
    expect(a.blips[1].name).toBe('Y');
    expect(a.blips[1].ring).toBe('Trial'); // resolved from alias
  });

  it('resolves an `as` ring alias in ring: metadata (#2384)', () => {
    const result = parseTechRadar(`tech-radar As Alias

rings
  Full Sail as f
  Half Mast alias h
  Anchored aka x

top-right A
  X ring: f
  Y ring: h
  Z ring: x
top-left B
  f
    B1
bottom-left C
  Half Mast
    C1
bottom-right D
  x
    D1
`);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.rings.map((r) => [r.name, r.alias])).toEqual([
      ['Full Sail', 'f'],
      ['Half Mast', 'h'],
      ['Anchored', 'x'],
    ]);
    const a = result.quadrants.find((q) => q.position === 'top-right')!;
    expect(a.blips.map((b) => b.ring)).toEqual([
      'Full Sail',
      'Half Mast',
      'Anchored',
    ]);
    const b = result.quadrants.find((q) => q.position === 'top-left')!;
    expect(b.blips[0].ring).toBe('Full Sail');
  });

  it('supports ring alias in pipe metadata', () => {
    const result = parseTechRadar(`tech-radar Alias Pipe

rings
  Adopt alias a
  Trial

top-right A
  X ring: a, trend: new
top-left B
  Trial
    B1
bottom-left C
  Trial
    C1
bottom-right D
  Trial
    D1
`);
    expect(result.diagnostics).toHaveLength(0);
    const a = result.quadrants.find((q) => q.position === 'top-right')!;
    expect(a.blips[0].ring).toBe('Adopt');
    expect(a.blips[0].trend).toBe('new');
  });
});

// A quadrant header leads with its position, as on a quadrant chart (#3474).
describe('tech-radar parser — quadrant header form (#3474)', () => {
  const radar = (header: string) =>
    parseTechRadar(`tech-radar R

rings
  Adopt

${header}
  CD ring: Adopt
top-left Tools
  Vite ring: Adopt
bottom-left Platforms
  K8s ring: Adopt
bottom-right Languages
  TS ring: Adopt
`);

  it('reads `top-right Techniques` as the named quadrant', () => {
    const r = radar('top-right Techniques');
    expect(r.diagnostics).toEqual([]);
    const q = r.quadrants.find((x) => x.position === 'top-right')!;
    expect(q.name).toBe('Techniques');
    expect(q.color).toBeNull();
  });

  it('peels a trailing colour word, and keeps a many-word name', () => {
    const r = radar('top-right Languages & Frameworks teal');
    expect(r.diagnostics).toEqual([]);
    const q = r.quadrants.find((x) => x.position === 'top-right')!;
    expect(q.name).toBe('Languages & Frameworks');
    expect(q.color).toBe('teal');
  });

  it('warns on a colour written wrong and keeps it in the name', () => {
    const r = radar('top-right Techniques crimson');
    expect(r.diagnostics.map((d) => d.code)).toContain('W_INVALID_COLOR');
  });

  it('errors on the removed `Name quadrant: position` form, naming the rewrite', () => {
    const r = radar('Techniques quadrant: top-right, color: purple');
    const msgs = r.diagnostics.map((d) => d.message);
    expect(msgs).toContainEqual(
      expect.stringContaining("write 'top-right Techniques purple'")
    );
    expect(r.quadrants).toHaveLength(3);
  });

  it('suggests the position for a misspelled one', () => {
    const r = radar('top-rihgt Techniques');
    const d = r.diagnostics.find((x) => x.line === 6);
    expect(d?.message).toMatch(/top-right/);
  });
});
