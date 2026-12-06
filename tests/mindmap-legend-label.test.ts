// The app's legend name fields hand the mindmap a label per entry, so the
// legend is laid out around what is being typed while the entry keeps its
// value as its identity (diagrammo/diagrammo#2629).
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

const SRC = `mindmap Loot
tag Worth
  Priceless red
  Trifling blue
Gold worth: Priceless
Rope worth: Trifling
Map green
Rum purple`;

function preview(
  legendLabel?: (e: { value: string; color: string }) => string | undefined,
  legendGroupLabel?: (name: string) => string | undefined
): HTMLDivElement {
  const parsed = parseMindmap(SRC, palette);
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  Object.defineProperty(container, 'clientWidth', { value: 1200 });
  Object.defineProperty(container, 'clientHeight', { value: 800 });
  doc.body.appendChild(container);
  renderMindmap(
    container,
    parsed,
    layoutMindmap(parsed, palette, { activeTagGroup: 'Worth' }),
    palette,
    false,
    undefined,
    undefined,
    undefined,
    undefined,
    'Worth',
    {
      ...(legendLabel && { legendLabel }),
      ...(legendGroupLabel && { legendGroupLabel }),
    }
  );
  return container;
}

const shown = (c: HTMLDivElement) =>
  [...c.querySelectorAll('[data-legend-entry]')].map((el) => ({
    id: el.getAttribute('data-series-name'),
    text: el.querySelector('text')?.textContent ?? '',
    x: Number(el.querySelector('circle')?.getAttribute('cx')),
  }));

describe('mindmap legend labels (#2629)', () => {
  it('shows each label in place of the value, keeping the value as identity', () => {
    const c = preview((e) => `[${e.value || 'unnamed'}]`);
    const got = shown(c);
    expect(got.map((e) => e.id)).toEqual(['Priceless', 'Trifling', '', '']);
    expect(got.map((e) => e.text)).toEqual([
      '[Priceless]',
      '[Trifling]',
      '[unnamed]',
      '[unnamed]',
    ]);
  });

  it('lays the legend out by the label, so a longer label moves the next dot', () => {
    const plain = shown(preview());
    const long = shown(
      preview((e) =>
        e.value === 'Priceless' ? 'Priceless and then some' : undefined
      )
    );
    expect(long[0]!.x).toBeLessThanOrEqual(plain[0]!.x);
    const gap = (s: typeof plain) => s[1]!.x - s[0]!.x;
    expect(gap(long)).toBeGreaterThan(gap(plain));
  });

  it('draws nothing different without labels', () => {
    expect(shown(preview()).map((e) => e.text)).toEqual([
      'Priceless',
      'Trifling',
      '',
      '',
    ]);
  });

  it('shows a group label in the active pill, keeping the group key', () => {
    const c = preview(undefined, (n) =>
      n === 'Worth' ? ' Street value ' : undefined
    );
    const g = c.querySelector('[data-legend-group="worth"]');
    expect(g).not.toBeNull();
    expect(g!.querySelector(':scope > text')!.textContent).toBe(
      ' Street value '
    );
  });
});
