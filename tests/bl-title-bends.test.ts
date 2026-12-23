// #3371 — on @dagrejs/dagre 3.1.5 box-office's winning layout leaves lines
// that `clearTitleCrossings`' vertical jog cannot move off a group title (a
// crossing over two segments, or an end just under the title on a side face),
// and lines that cut a box's corner by less than the placement search's 6px
// pierce inset. The fixture is that layout as the title pass receives it, so
// the test holds on any dagre.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  clearBoxGrazes,
  clearTitleCrossings,
  type TitleStrip,
} from '../src/boxes-and-lines/title-crossings';
import { sampleDrawnCurve } from '../src/boxes-and-lines/label-placement';
import type { BLLayoutResult } from '../src/boxes-and-lines/layout';

type P = { x: number; y: number };

const { layout, strips } = JSON.parse(
  readFileSync(
    join(
      __dirname,
      'fixtures',
      'boxes-and-lines',
      'box-office-dagre-3.1.5-title-pass.json'
    ),
    'utf8'
  )
) as { layout: BLLayoutResult; strips: TitleStrip[] };

const groupLabel = (i: number): string =>
  layout.groups.filter((g) => !g.collapsed)[i]!.label;

function titleHits(l: BLLayoutResult): string[] {
  const out: string[] = [];
  for (const e of l.edges) {
    const c = sampleDrawnCurve(e.points);
    strips.forEach((s, i) => {
      if (c.some((p) => p.x > s.x0 && p.x < s.x1 && p.y > s.y0 && p.y < s.y1))
        out.push(`${e.source} -> ${e.target} through [${groupLabel(i)}]`);
    });
  }
  return out;
}

function boxHits(l: BLLayoutResult): string[] {
  const out: string[] = [];
  for (const e of l.edges) {
    const c = sampleDrawnCurve(e.points);
    for (const n of l.nodes)
      if (
        c.some(
          (p) =>
            Math.abs(p.x - n.x) < n.width / 2 - 1 &&
            Math.abs(p.y - n.y) < n.height / 2 - 1
        )
      )
        out.push(`${e.source} -> ${e.target} through ${n.label}`);
  }
  return out;
}

/** Expanded group frames the control polygon of `pts` passes inside of. */
function framesEntered(l: BLLayoutResult, pts: readonly P[]): string[] {
  const out: string[] = [];
  for (const g of l.groups) {
    if (g.collapsed) continue;
    const x0 = g.x - g.width / 2 + 2;
    const x1 = g.x + g.width / 2 - 2;
    const y0 = g.y - g.height / 2 + 2;
    const y1 = g.y + g.height / 2 - 2;
    let hit = false;
    for (let i = 1; i < pts.length && !hit; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
      for (let k = 0; k <= n && !hit; k++) {
        const x = a.x + ((b.x - a.x) * k) / n;
        const y = a.y + ((b.y - a.y) * k) / n;
        hit = x > x0 && x < x1 && y > y0 && y < y1;
      }
    }
    if (hit) out.push(g.label);
  }
  return out;
}

describe('title bends and box grazes on dagre 3.1.5 box-office (#3371)', () => {
  it('the fixture still shows the defect', () => {
    expect(titleHits(layout).length).toBeGreaterThan(0);
    expect(boxHits(layout).length).toBeGreaterThan(0);
  });

  it('bends every line around the group titles the jog could not clear', () => {
    expect(titleHits(clearTitleCrossings(layout, strips))).toEqual([]);
  });

  it('then moves every line out of the boxes it grazes', () => {
    const out = clearBoxGrazes(clearTitleCrossings(layout, strips), strips);
    expect(titleHits(out)).toEqual([]);
    expect(boxHits(out)).toEqual([]);
  });

  it('a graze move enters no group frame and keeps each end on its box', () => {
    const bent = clearTitleCrossings(layout, strips);
    const out = clearBoxGrazes(bent, strips);
    out.edges.forEach((e, i) => {
      const before = bent.edges[i]!;
      if (e === before) return;
      for (const g of framesEntered(out, e.points))
        expect(framesEntered(bent, before.points)).toContain(g);
      const box = (label: string) =>
        out.nodes.find((n) => n.label === label) ??
        out.groups.find((g) => g.label === label.replace(/^__group_/, ''))!;
      for (const [p, label] of [
        [e.points[0]!, e.source],
        [e.points[e.points.length - 1]!, e.target],
      ] as const) {
        const b = box(label);
        const onX = Math.abs(Math.abs(p.x - b.x) - b.width / 2) < 1;
        const onY = Math.abs(Math.abs(p.y - b.y) - b.height / 2) < 1;
        expect(onX || onY, `${e.source} -> ${e.target} end off ${label}`).toBe(
          true
        );
      }
    });
  });

  it('leaves a layout with nothing to clear as the same object', () => {
    const out = clearBoxGrazes(clearTitleCrossings(layout, strips), strips);
    expect(clearBoxGrazes(out, strips)).toBe(out);
  });
});
