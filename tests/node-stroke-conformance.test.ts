// One node outline across every chart type (diagrammo/diagrammo#2845, decided
// 2026-12-09): every node shape is outlined at NODE_STROKE_WIDTH
// (utils/visual-conventions.ts). A renderer that declares its own node stroke
// width as a number drifts from the others — at 1.5 against the whiteboard's 2,
// sequence participants read muted beside whiteboard shapes.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { JSDOM } from 'jsdom';
import { render } from '../src/render';
import { NODE_STROKE_WIDTH } from '../src/utils/visual-conventions';
import { participantShape } from '../src/sequence/participant-shapes';

const SRC = join(__dirname, '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return p.endsWith('.ts') ? [p] : [];
  });
}

// A constant that names a node outline: NODE_STROKE, SHAPE_STROKE,
// CARD_STROKE_WIDTH, ARC_NODE_STROKE_WIDTH, a bare STROKE_WIDTH …
const NODE_STROKE_CONST =
  /const\s+([A-Z_]*(?:NODE|SHAPE|CARD|PARTICIPANT)[A-Z_]*STROKE(?:_WIDTH)?|STROKE_WIDTH)\s*=\s*[\d.]+\s*;/g;

describe('node outline width', () => {
  it('no renderer declares its own numeric node stroke width', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      if (file.endsWith(join('utils', 'visual-conventions.ts'))) continue;
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(NODE_STROKE_CONST))
        offenders.push(`${relative(SRC, file)}: ${m[1]}`);
    }
    expect(offenders).toEqual([]);
  });

  // The actor is a stick figure — lines, not a filled shape — and keeps its
  // own size-scaled weight.
  it('sequence participant shapes use NODE_STROKE_WIDTH', () => {
    for (const type of ['default', 'database', 'queue', 'cache'] as const) {
      expect(participantShape(type, 120, 40).strokeWidth, type).toBe(
        NODE_STROKE_WIDTH
      );
    }
  });

  describe('rendered node shapes', () => {
    let win: JSDOM['window'];
    beforeAll(() => {
      win = new JSDOM('<!DOCTYPE html><html><body></body></html>').window;
      for (const key of [
        'document',
        'window',
        'navigator',
        'HTMLElement',
        'SVGElement',
      ] as const) {
        Object.defineProperty(globalThis, key, {
          value: key === 'window' ? win : win[key],
          configurable: true,
        });
      }
    });

    async function nodeRectWidths(source: string): Promise<string[]> {
      const { svg } = await render(source, { theme: 'light', palette: 'nord' });
      expect(svg, source).not.toBe('');
      const doc = new win.DOMParser().parseFromString(svg, 'image/svg+xml');
      // Node shapes are the rects with a fill colour and a visible outline.
      return [...doc.querySelectorAll('rect[stroke-width]')]
        .filter(
          (r) =>
            r.getAttribute('stroke') !== 'none' &&
            r.getAttribute('fill') !== 'none'
        )
        .map((r) => r.getAttribute('stroke-width') ?? '');
    }

    it.each([
      ['whiteboard', 'whiteboard\nrectangle Box at: 0 0, size: 140 60'],
      ['swimlane', 'swimlane\nlane L\n  Task A\n  Task B'],
      ['kanban', 'kanban\n[Todo]\n  Card one'],
    ])('%s', async (_type, source) => {
      const widths = await nodeRectWidths(source);
      expect(widths.length, source).toBeGreaterThan(0);
      expect(widths).toContain(String(NODE_STROKE_WIDTH));
    });
  });
});
