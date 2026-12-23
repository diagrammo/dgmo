import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import {
  parseDgmoChartType,
  getRenderCategory,
  getAllChartTypes,
} from '../src/dgmo-router';
import { renderForExport } from '../src/d3';

// Set up jsdom globals for D3 rendering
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

describe('flowchart routing', () => {
  it('parseDgmoChartType returns flowchart for explicit header', () => {
    expect(parseDgmoChartType('flowchart\n(Start) -> (End)')).toBe('flowchart');
  });

  it('parseDgmoChartType prefers sequence for content with arrows', () => {
    // Both sequence and flowchart use `->` — sequence detection runs first
    // so content without explicit `chart:` header defaults to sequence
    expect(parseDgmoChartType('Alice -> Bob: hello')).toBe('sequence');
    // Flowchart syntax also triggers sequence first (both match ARROW_PATTERN)
    expect(parseDgmoChartType('[A] -> [B]')).toBe('sequence');
  });

  it('getRenderCategory returns diagram for flowchart', () => {
    expect(getRenderCategory('flowchart')).toBe('diagram');
  });

  it('flowchart is in getAllChartTypes', () => {
    expect(getAllChartTypes()).toContain('flowchart');
  });

  it('surfaced chart type count is 61', () => {
    // Consolidation #23-27 de-surfaced doughnut, area, multi-line, rasci, daci
    // and hard-removed bar-stacked: 50 → 44. #29 removed the `chord` keyword
    // (circular layout now lives under `arc` + `layout chord`): 44 → 43.
    // BL-115 added `sketch`: 43 → 44. Family chart type added: 44 → 45.
    // Body chart type added: 45 → 46. Goal chart type added: 46 → 47.
    // Bracket + countdown chart types added: 47 → 49. Clock added: 49 → 50.
    // live-link added: 50 → 51 (internal — routable, never offered).
    // whiteboard added: 51 → 52. sketch retired (#1669): 52 → 51.
    // swot added: 51 → 52. calendar added (#1855): 52 → 53.
    // ownership added (#1873): 53 → 54. boxplot added (#1848): 54 → 55.
    // histogram added (#1847): 55 → 56. waterfall added (#1850): 56 → 57.
    // dot added (#1849): 57 → 58. comparison added (#2819): 58 → 59.
    // qr added (#3056): 59 → 60. pestle added (#2839): 60 → 61.
    expect(getAllChartTypes().length).toBe(61);
  });
});

describe('flowchart renderForExport', () => {
  it('renders flowchart to non-empty SVG', async () => {
    const svg = await renderForExport(
      'flowchart\n(Start) -> [Process] -> (End)',
      'light'
    );
    expect(svg).toBeTruthy();
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
  });

  it('renders flowchart with dark theme', async () => {
    const svg = await renderForExport('flowchart\n(Start) -> (End)', 'dark');
    expect(svg).toBeTruthy();
    expect(svg).toContain('<svg');
  });

  it('renders flowchart with transparent theme', async () => {
    const svg = await renderForExport(
      'flowchart\n(Start) -> (End)',
      'transparent'
    );
    expect(svg).toBeTruthy();
    expect(svg).toContain('<svg');
    expect(svg).toContain('background: none');
  });

  it('returns empty string for malformed flowchart content', async () => {
    const svg = await renderForExport('flowchart\n// only comments\n', 'light');
    expect(svg).toBe('');
  });

  it('renders flowchart with all shape types', async () => {
    const content = [
      'flowchart',
      '(Start) -> [Process] -> <Decision?>',
      '  -yes-> /Input/ -> [[Subroutine]] -> [Report~]',
      '  -no-> (End)',
    ].join('\n');
    const svg = await renderForExport(content, 'light');
    expect(svg).toBeTruthy();
    expect(svg).toContain('<svg');
  });
});

describe('existing chart type regression', () => {
  it('existing chart types still route correctly', () => {
    expect(getRenderCategory('bar')).toBe('data-chart');
    expect(getRenderCategory('line')).toBe('data-chart');
    expect(getRenderCategory('pie')).toBe('data-chart');
    expect(getRenderCategory('scatter')).toBe('data-chart');
    expect(getRenderCategory('sankey')).toBe('data-chart');
    expect(getRenderCategory('sequence')).toBe('diagram');
    expect(getRenderCategory('slope')).toBe('visualization');
    expect(getRenderCategory('arc')).toBe('visualization');
    expect(getRenderCategory('venn')).toBe('visualization');
    expect(getRenderCategory('quadrant')).toBe('visualization');
  });

  it('unknown chart type returns null', () => {
    expect(getRenderCategory('nonexistent')).toBeNull();
  });
});
