import { describe, expect, it } from 'vitest';
import { centreOnRoot } from '../src/mindmap/renderer';
import type {
  MindmapLayoutNode,
  MindmapLayoutResult,
} from '../src/mindmap/types';

// #2652: the root sits on the canvas middle, as far as the map allows.

const node = (
  id: string,
  x: number,
  width: number,
  depth: number
): MindmapLayoutNode => ({
  id,
  label: id,
  metadata: {},
  lineNumber: 1,
  x,
  y: 0,
  width,
  height: 20,
  depth,
  angle: 0,
  radius: 0,
});

const map = (
  width: number,
  nodes: MindmapLayoutNode[]
): MindmapLayoutResult => ({ nodes, edges: [], width, height: 100 });

describe('centreOnRoot', () => {
  // Root centre at 150 in a 500-wide map: the right side is wider.
  const lopsided = map(500, [
    node('root', 100, 100, 0),
    node('r', 300, 200, 1),
    node('l', 0, 80, 1),
  ]);

  it('puts a lopsided map’s root on the canvas middle when there is room', () => {
    const x = centreOnRoot(lopsided, 1, 1000);
    expect(x + 150).toBe(500);
  });

  it('slides back only as far as the canvas edge', () => {
    // Root centred would start at 350 and end at 850 > 700.
    const x = centreOnRoot(lopsided, 1, 700);
    expect(x).toBe(200);
    expect(x + 500).toBe(700);
  });

  it('counts the fit scale', () => {
    const x = centreOnRoot(lopsided, 0.5, 1000);
    expect(x + 150 * 0.5).toBe(500);
  });

  it('centres a map that fills the canvas as a box', () => {
    expect(centreOnRoot(lopsided, 1, 500)).toBe(0);
  });

  it('centres a map with several roots as a box', () => {
    const two = map(400, [node('a', 0, 50, 0), node('b', 300, 50, 0)]);
    expect(centreOnRoot(two, 1, 1000)).toBe(300);
  });
});
