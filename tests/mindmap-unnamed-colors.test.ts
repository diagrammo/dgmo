// A mindmap's colour words draw, and the legend shows the ones no `tag`
// entry names, faint and unnamed, as the whiteboard's does
// (diagrammo/diagrammo#2579).
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { getPalette } from '../src/palettes';
import { parseMindmap } from '../src/mindmap/parser';
import { layoutMindmap } from '../src/mindmap/layout';
import { renderMindmap } from '../src/mindmap/renderer';

const palette = getPalette('bold').light;
let doc: Document;

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  doc = dom.window.document;
  // jsdom 31 makes the environment's document a getter, so define, not assign.
  Object.defineProperty(globalThis, 'document', {
    value: doc,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: dom.window,
    configurable: true,
    writable: true,
  });
});

function preview(
  src: string,
  activeTagGroup?: string | null,
  colorByDepth = false
): HTMLDivElement {
  const parsed = parseMindmap(src, palette);
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(container, 'clientWidth', { value: 1200 });
  Object.defineProperty(container, 'clientHeight', { value: 800 });
  doc.body.appendChild(container);
  renderMindmap(
    container,
    parsed,
    layoutMindmap(parsed, palette, {
      activeTagGroup: colorByDepth ? null : (activeTagGroup ?? null),
    }),
    palette,
    false,
    undefined,
    undefined,
    undefined,
    undefined,
    activeTagGroup,
    { colorByDepth }
  );
  return container;
}

/** Each legend entry's name and swatch-bearing element's opacity. */
function entries(c: HTMLDivElement): { value: string; faint: boolean }[] {
  return [...c.querySelectorAll('[data-legend-entry]')].map((el) => ({
    value: el.getAttribute('data-series-name') ?? '',
    faint: el.getAttribute('opacity') === '0.4',
  }));
}

function nodeColor(src: string, label: string, active: string | null) {
  const parsed = parseMindmap(src, palette);
  const layout = layoutMindmap(parsed, palette, { activeTagGroup: active });
  return layout.nodes.find((n) => n.label === label)?.color;
}

describe('mindmap colour words', () => {
  it("a node's trailing colour word draws in the palette's hue", () => {
    const src = 'mindmap\nPlan\n  Beta red\n  Gamma\n';
    expect(nodeColor(src, 'Beta', null)).toBe(palette.colors.red);
    expect(nodeColor(src, 'Gamma', null)).toBeUndefined();
  });

  it('a colour word wins over the active tag group colour', () => {
    const src = [
      'mindmap',
      'tag Status as s',
      '  Done green',
      '',
      'Plan',
      '  Beta red s: Done',
      '  Gamma s: Done',
    ].join('\n');
    expect(nodeColor(src, 'Beta', 'Status')).toBe(palette.colors.red);
    expect(nodeColor(src, 'Gamma', 'Status')).toBe(palette.colors.green);
  });
});

describe('mindmap legend — unnamed colours (#2579)', () => {
  it('no tag block, two colours: a faint Meaning legend of unnamed entries', () => {
    const c = preview('mindmap\nPlan\n  Alpha blue\n  Beta red\n  Gamma\n');
    expect(entries(c)).toEqual([
      { value: '', faint: false },
      { value: '', faint: false },
    ]);
    const legend = c.querySelector('.mindmap-legend-fixed');
    expect(legend?.getAttribute('opacity')).toBe('0.4');
    expect(legend?.textContent).toContain('Meaning');
    // red before blue: CATEGORICAL_COLOR_ORDER, not order of use
    const fills = [...c.querySelectorAll('[data-legend-entry] circle')].map(
      (el) => el.getAttribute('fill')
    );
    expect(fills).toEqual([palette.colors.red, palette.colors.blue]);
    c.remove();
  });

  it('no tag block, one colour: no legend, as on the whiteboard', () => {
    const c = preview('mindmap\nPlan\n  Alpha red\n  Beta red\n  Gamma\n');
    expect(c.querySelector('.mindmap-legend-fixed')).toBeNull();
    c.remove();
  });

  it('an active group shows a colour its values lack beside them, faint', () => {
    const src = [
      'mindmap',
      'tag Status as s',
      '  Done green',
      '  Open red',
      '',
      'Plan',
      '  Alpha s: Done',
      '  Beta blue',
      '  Gamma red',
    ].join('\n');
    const c = preview(src, 'Status');
    // red is Open's colour, so it adds no entry; blue has no name.
    expect(entries(c)).toEqual([
      { value: 'Done', faint: false },
      { value: '', faint: true },
    ]);
    expect(
      c.querySelector('.mindmap-legend-fixed')?.getAttribute('opacity')
    ).toBeNull();
    c.remove();
  });

  it('every colour named: the legend is unchanged', () => {
    const src = [
      'mindmap',
      'tag Status as s',
      '  Done green',
      '',
      'Plan',
      '  Alpha s: Done',
      '  Beta green',
    ].join('\n');
    const c = preview(src, 'Status');
    expect(entries(c)).toEqual([{ value: 'Done', faint: false }]);
    c.remove();
  });

  it('depth colours draw no colour word, so no unnamed entry', () => {
    const c = preview(
      'mindmap\nPlan\n  Alpha blue\n  Beta red\n',
      undefined,
      true
    );
    expect(c.querySelectorAll('[data-legend-entry=""]').length).toBe(0);
    c.remove();
  });
});
