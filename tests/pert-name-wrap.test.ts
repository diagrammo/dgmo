import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { renderPertForExport } from '../src/pert/renderer';
import { getPalette } from '../src/palettes';

const FIXTURE = join(
  __dirname,
  '..',
  'stress',
  'pert',
  'long-labels--hospital-wing-fitout.dgmo'
);

beforeAll(() => {
  if (typeof document === 'undefined') {
    const dom = new JSDOM('<!doctype html><html><body></body></html>');
    Object.defineProperty(globalThis, 'document', {
      value: dom.window.document,
    });
    Object.defineProperty(globalThis, 'window', { value: dom.window });
  }
});

function renderDoc(src: string): Document {
  const svg = renderPertForExport(src, 'light', getPalette('nord').light);
  return new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document;
}

/** The bold name text of each activity node: its lines, in order. */
function nameLines(doc: Document): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const node of doc.querySelectorAll('g.pert-node')) {
    const id = node.getAttribute('data-activity-id') ?? '';
    const name = [...node.querySelectorAll('text')].find(
      (t) =>
        t.getAttribute('font-weight') === 'bold' && t.textContent.length > 8
    );
    if (!name) continue;
    const spans = [...name.querySelectorAll('tspan')];
    out.set(
      id,
      spans.length > 0
        ? spans.map((s) => s.textContent ?? '')
        : [name.textContent ?? '']
    );
  }
  return out;
}

describe('pert activity name wraps to the lines its band has (#3619)', () => {
  const src = readFileSync(FIXTURE, 'utf8');

  it('draws each long activity name over two lines, cut only past the second', () => {
    const lines = nameLines(renderDoc(src));
    expect(lines.size).toBe(6);
    for (const [id, ls] of lines) {
      expect(ls.length, id).toBeLessThanOrEqual(2);
      // Only the last visible line may carry the ellipsis.
      for (const l of ls.slice(0, -1)) expect(l, id).not.toContain('…');
    }
    const all = [...lines.values()].map((ls) => ls.join(' '));
    const whole = all.filter((t) => !t.includes('…'));
    // 55-80 character names: those that fit in two lines are drawn whole.
    expect(whole.length).toBeGreaterThanOrEqual(4);
    expect(all.find((t) => t.startsWith('Commission the building'))).toBe(
      'Commission the building management system and witness the integrated test'
    );
  });

  it('a name that is over two lines still ends in … on its second line', () => {
    const long = 'pert\n\nA ' + 'word '.repeat(60).trim() + ' 1 2 3\n';
    const lines = [...nameLines(renderDoc(long)).values()][0]!;
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith('…')).toBe(true);
    expect(lines[0]!).not.toContain('…');
  });

  it('a short name is one line, as before', () => {
    const lines = [
      ...nameLines(
        renderDoc(
          'pert\n\nBuild the deck 3 4 6\nPaint the deck 1 2 3\nBuild the deck\n  -> Paint the deck\n'
        )
      ).values(),
    ];
    expect(lines.length).toBeGreaterThan(0);
    for (const ls of lines) expect(ls).toHaveLength(1);
  });

  it('an author-broken name keeps one line per piece', () => {
    const lines = [
      ...nameLines(renderDoc('pert\n\nBuild\\nthe deck 3 4 6\n')).values(),
    ][0]!;
    expect(lines).toEqual(['Build', 'the deck']);
  });

  it('every node keeps the default height and stays within the maximum width', () => {
    const doc = renderDoc(src);
    for (const node of doc.querySelectorAll('g.pert-node')) {
      const r = node.querySelector('rect')!;
      expect(Number(r.getAttribute('height'))).toBe(90);
      expect(Number(r.getAttribute('width'))).toBeLessThanOrEqual(280);
    }
  });
});
