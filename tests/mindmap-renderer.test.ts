import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parseMindmap } from '../src/mindmap/parser';
import { layoutMindmap } from '../src/mindmap/layout';
import { renderMindmapForExport, renderMindmap } from '../src/mindmap/renderer';
import { getPalette } from '../src/palettes';

const palette = getPalette('bold').light;
const FIXTURE_DIR = resolve(__dirname, 'fixtures/mindmap');

const FIXTURE_FILES = [
  'basic.dgmo',
  'multi-root.dgmo',
  'single-node.dgmo',
  'one-child.dgmo',
  'deep-unbalanced.dgmo',
];

describe('mindmap renderer', () => {
  for (const file of FIXTURE_FILES) {
    it(`${file} renders to non-empty SVG`, () => {
      const content = readFileSync(resolve(FIXTURE_DIR, file), 'utf-8');
      const svg = renderMindmapForExport(content, 'light', palette);
      expect(svg).toBeTruthy();
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
    });
  }

  it('draws an 80-character leaf label in full, with no ellipsis (#1843)', () => {
    const label =
      'Quarterly planning review with every regional lead and the finance partners now';
    const content = `mindmap\nPlan\n  Team\n    ${label}\n`;
    const svg = renderMindmapForExport(content, 'light', palette);
    // Every drawn line, whether a <text> or a <tspan>; tooltips (<title>) excluded.
    const drawn = [...svg.matchAll(/<(text|tspan)\b[^>]*>([^<]*)(?=<)/g)]
      .map((m) => m[2])
      .join(' ');
    expect(drawn).not.toContain('\u2026');
    for (const word of label.split(' ')) expect(drawn).toContain(word);
  });

  it('root node has heavier stroke', () => {
    const content = readFileSync(resolve(FIXTURE_DIR, 'basic.dgmo'), 'utf-8');
    const svg = renderMindmapForExport(content, 'light', palette);
    // Root node (first rendered) should have stroke-width 2.5
    expect(svg).toContain('stroke-width="2.5"');
  });

  it('nodes have data-line-number attributes', () => {
    const content = readFileSync(
      resolve(FIXTURE_DIR, 'one-child.dgmo'),
      'utf-8'
    );
    const svg = renderMindmapForExport(content, 'light', palette);
    expect(svg).toContain('data-line-number=');
  });

  it('nodes with children have data-node-toggle attributes', () => {
    // No title, so `Root` is a real node line and keeps its toggle.
    const svg = renderMindmapForExport(
      'mindmap\nRoot\n  Only Child',
      'light',
      palette
    );
    expect(svg).toContain('data-node-toggle=');
  });

  // #1571: collapsing the title root wrote `collapsed: true` into the title.
  it('the title-derived root draws no collapse toggle', () => {
    const content = readFileSync(
      resolve(FIXTURE_DIR, 'one-child.dgmo'),
      'utf-8'
    );
    expect(renderMindmapForExport(content, 'light', palette)).not.toContain(
      'data-node-toggle='
    );
    const nested = renderMindmapForExport(
      'mindmap Root\n  Branch\n    Leaf',
      'light',
      palette
    );
    expect(nested.match(/data-node-toggle=/g)).toHaveLength(1);
    expect(nested).toMatch(/data-node-toggle="[^"]+"[^>]*aria-label="Branch"/);
  });

  it('renders S-curve edges (#2100)', () => {
    const content = readFileSync(
      resolve(FIXTURE_DIR, 'one-child.dgmo'),
      'utf-8'
    );
    const svg = renderMindmapForExport(content, 'light', palette);
    expect(svg).toMatch(/class="mindmap-edge" d="M [^"]* C [^"]*"/);
  });

  it('keys each edge by its endpoints’ line numbers (#2604)', () => {
    const content = readFileSync(resolve(FIXTURE_DIR, 'basic.dgmo'), 'utf-8');
    const svg = renderMindmapForExport(content, 'light', palette);
    const nodeLines = new Set(
      [...svg.matchAll(/class="mindmap-node" data-line-number="(\d+)"/g)].map(
        (m) => m[1]
      )
    );
    const edges = [
      ...svg.matchAll(
        /<path data-from="(\d+)" data-to="(\d+)" class="mindmap-edge"/g
      ),
    ];
    expect(edges.length).toBe(svg.match(/class="mindmap-edge"/g)!.length);
    for (const [, from, to] of edges) {
      expect(nodeLines.has(from)).toBe(true);
      expect(nodeLines.has(to)).toBe(true);
    }
  });

  it('renders with dark theme', () => {
    const darkPalette = getPalette('bold').dark;
    const content = readFileSync(resolve(FIXTURE_DIR, 'basic.dgmo'), 'utf-8');
    const svg = renderMindmapForExport(content, 'dark', darkPalette);
    expect(svg).toBeTruthy();
    expect(svg).toContain('<svg');
  });

  // ── Fit-to-canvas (interactive) ─────────────────────────────

  const renderInteractive = (content: string, w: number, h: number) => {
    const parsed = parseMindmap(content, palette);
    const layout = layoutMindmap(parsed, palette, { interactive: true });
    const container = document.createElement('div');
    container.getBoundingClientRect = () =>
      ({
        width: w,
        height: h,
        top: 0,
        left: 0,
        right: w,
        bottom: h,
      }) as DOMRect;
    renderMindmap(container, parsed, layout, palette, false);
    const g = container.querySelector('svg > g');
    return g?.getAttribute('transform') ?? '';
  };

  const tallTree = `mindmap Tree\n${Array.from(
    { length: 24 },
    (_, i) => `  Node ${i + 1}`
  ).join('\n')}`;

  it('shrinks a tall tree to fit a short canvas (scale < 1)', () => {
    const transform = renderInteractive(tallTree, 1300, 360);
    const m = transform.match(/scale\(([\d.]+)\)/);
    expect(m).toBeTruthy();
    expect(parseFloat(m![1])).toBeLessThan(1);
  });

  it('does not scale up when the canvas is roomy', () => {
    const transform = renderInteractive(tallTree, 2000, 2000);
    // No scale() segment (or scale 1) → content rendered at natural size.
    expect(transform).not.toMatch(/scale\((?!1\))/);
  });

  // #2687: a map shorter than the pane sits on the band under a title or a
  // legend, instead of centring in the height left over.
  const wideMap = `mindmap Wide map
tag Meaning
  this red
${Array.from(
  { length: 6 },
  (_, i) =>
    `  Branch ${i + 1} with a longer label\n    Leaf ${i + 1} with a long label of its own`
).join('\n')}`;
  const translateY = (transform: string): number =>
    parseFloat(transform.match(/translate\([^,]+,\s*([-\d.]+)\)/)![1]);

  it('keeps a map under its title whatever the pane height (#2687)', () => {
    const short = renderInteractive(wideMap, 500, 500);
    const tall = renderInteractive(wideMap, 500, 1200);
    expect(translateY(tall)).toBe(translateY(short));
  });

  it('keeps a map under its legend with no-title (#2687)', () => {
    const noTitle = wideMap.replace(
      /^mindmap Wide map\n/,
      'mindmap Wide map\nno-title\n'
    );
    const short = renderInteractive(noTitle, 500, 500);
    const tall = renderInteractive(noTitle, 500, 1200);
    expect(translateY(tall)).toBe(translateY(short));
  });

  it('still centres a map with nothing above it', () => {
    const bare = wideMap
      .replace(/^mindmap Wide map\n/, 'mindmap Wide map\nno-title\nno-legend\n')
      .replace(/tag Meaning\n {2}this red\n/, '');
    const short = renderInteractive(bare, 500, 500);
    const tall = renderInteractive(bare, 500, 1200);
    expect(translateY(tall)).toBeGreaterThan(translateY(short));
  });

  it('node (color) suffix is literal — no color resolved', () => {
    const content = `mindmap Root
  Important red
  Normal`;
    const parsed = parseMindmap(content, palette);
    const layout = layoutMindmap(parsed, palette);
    const importantNode = layout.nodes.find((n) => n.label === 'Important red');
    const normalNode = layout.nodes.find((n) => n.label === 'Normal');
    // Neither should have an explicit color
    expect(importantNode?.color).toBeUndefined();
    expect(normalNode?.color).toBeUndefined();
  });

  describe('inline markdown in a node label (#2563)', () => {
    const content =
      'mindmap\nCharts\n  Foo _bar_ **baz** [link](http://example.com)\n  user_id to order_id\n  `depth` in fathoms\n    Leaf\n';
    const svg = renderMindmapForExport(content, 'light', palette);

    it('draws italic, bold, code and a link, with no markers', () => {
      expect(svg).toMatch(/<tspan font-style="italic">bar<\/tspan>/);
      expect(svg).toMatch(/<tspan font-weight="bold">baz<\/tspan>/);
      expect(svg).toMatch(
        /<a href="http:\/\/example\.com"><tspan[^>]*>link<\/tspan><\/a>/
      );
      expect(svg).toMatch(/<tspan font-family="[^"]*"[^>]*>depth<\/tspan>/);
      expect(svg).not.toContain('**baz**');
      expect(svg).not.toContain('_bar_');
      expect(svg).not.toContain('](http');
    });

    it('draws a name with underscores inside words as typed', () => {
      expect(svg).toContain('>user_id to order_id<');
    });

    it('names a folding node by its drawn text', () => {
      expect(svg).toContain('aria-label="depth in fathoms"');
    });
  });
});
