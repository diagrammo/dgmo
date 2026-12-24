import { describe, it, expect } from 'vitest';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { layoutBoxesAndLines } from '../src/boxes-and-lines/layout';
import { parseClassDiagram } from '../src/class/parser';
import { layoutClassDiagram } from '../src/class/layout';

// Box and class names that are Object.prototype members (diagrammo/diagrammo
// #3287, #3372). dagre 3.1.4 kept node ids in plain objects: boxes-and-lines
// failed to lay out `toString`, `constructor`, `hasOwnProperty` and
// `valueOf`, drew `__proto__` at NaN while writing keys onto
// Object.prototype, and the class layout threw on a class named
// `constructor`. dagre 3.1.5 stores them in Maps.
const KEYS = [
  'toString',
  'constructor',
  'hasOwnProperty',
  'valueOf',
  '__proto__',
];

const finite = (n: { x: number; y: number; width: number; height: number }) =>
  [n.x, n.y, n.width, n.height].every(Number.isFinite);

describe('boxes-and-lines box named like an Object.prototype member', () => {
  for (const key of KEYS) {
    it(`lays out a box named ${key} at finite coordinates`, async () => {
      const before = Object.keys(Object.prototype);
      const parsed = parseBoxesAndLines(
        `boxes-and-lines\n\nA\n  -> ${key}\n${key}\n  -> B\n`
      );
      const layout = await layoutBoxesAndLines(parsed);
      const box = layout.nodes.find((n) => n.label === key);
      expect(box).toBeDefined();
      expect(layout.nodes.every(finite)).toBe(true);
      expect(Object.keys(Object.prototype)).toEqual(before);
    });
  }
});

describe('class diagram class named like an Object.prototype member', () => {
  it('lays out a class named constructor', () => {
    const parsed = parseClassDiagram(
      'class\n\nconstructor\n  + build(): void\n\nShape\n  --|> constructor\n'
    );
    expect(parsed.classes.map((c) => c.id).sort()).toEqual([
      'constructor',
      'shape',
    ]);
    expect(parsed.relationships).toHaveLength(1);
    const layout = layoutClassDiagram(parsed);
    expect(layout.nodes.map((n) => n.id)).toContain('constructor');
    expect(layout.nodes.every(finite)).toBe(true);
  });
});
