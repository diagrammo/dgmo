import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { layoutBoxesAndLines } from '../src/boxes-and-lines/layout';
import {
  fitGroupTitle,
  groupTitleExtraHeight,
  groupTitleWidth,
  GROUP_TITLE_LINE_H,
} from '../src/boxes-and-lines/group-title';

// #2582 — #2299 moved only an edge's trailing vertical drop off a group title.
// An edge could still cross a title on a diagonal last segment, or anywhere
// earlier in its path: leaving its own group upward through the title, or
// entering a lower group from above. The check samples the curve the renderer
// draws (d3 curveBasis: a uniform cubic B-spline with both ends tripled)
// against the box of each expanded group's drawn title text.

const GROUP_LABEL_ZONE = 32; // renderer.ts — a parent group's frame grows up by it

type P = { x: number; y: number };

function sampleBasis(pts: readonly P[]): P[] {
  const c = [
    pts[0]!,
    pts[0]!,
    ...pts,
    pts[pts.length - 1]!,
    pts[pts.length - 1]!,
  ];
  const out: P[] = [];
  for (let i = 0; i + 3 < c.length; i++) {
    const [a, b, d, e] = [c[i]!, c[i + 1]!, c[i + 2]!, c[i + 3]!];
    for (let s = 0; s <= 20; s++) {
      const t = s / 20;
      const w0 = (1 - t) ** 3 / 6;
      const w1 = (3 * t ** 3 - 6 * t ** 2 + 4) / 6;
      const w2 = (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6;
      const w3 = t ** 3 / 6;
      out.push({
        x: w0 * a.x + w1 * b.x + w2 * d.x + w3 * e.x,
        y: w0 * a.y + w1 * b.y + w2 * d.y + w3 * e.y,
      });
    }
  }
  return out;
}

async function crossings(
  src: string
): Promise<{ titles: string[]; boxes: string[] }> {
  const parsed = parseBoxesAndLines(src);
  const l = await layoutBoxesAndLines(parsed);
  const groupLabels = new Set(parsed.groups.map((g) => g.label));
  const hasSub = new Set(
    parsed.groups
      .filter((g) => g.children.some((c) => groupLabels.has(c)))
      .map((g) => g.label)
  );
  const titles: string[] = [];
  const boxes: string[] = [];
  for (const e of l.edges) {
    const curve = sampleBasis(e.points);
    for (const g of l.groups) {
      if (g.collapsed) continue;
      const title = fitGroupTitle(g.label, g.width);
      const tw = groupTitleWidth(title);
      const top =
        g.y - g.height / 2 - (hasSub.has(g.label) ? GROUP_LABEL_ZONE : 0);
      // The drawn text: first baseline GROUP_TITLE_LINE_H below the frame top.
      const x0 = g.x - tw / 2;
      const x1 = g.x + tw / 2;
      const y0 = top + 4;
      const y1 = top + GROUP_TITLE_LINE_H + 4 + groupTitleExtraHeight(title);
      if (curve.some((p) => p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1))
        titles.push(`${e.source} -> ${e.target} through [${g.label}]`);
    }
    for (const n of l.nodes)
      if (
        curve.some(
          (p) =>
            Math.abs(p.x - n.x) < n.width / 2 - 1 &&
            Math.abs(p.y - n.y) < n.height / 2 - 1
        )
      )
        boxes.push(`${e.source} -> ${e.target} through ${n.label}`);
  }
  return { titles, boxes };
}

const fixture = (id: string): string =>
  readFileSync(
    join(__dirname, '..', 'stress', 'boxes-and-lines', `${id}.dgmo`),
    'utf8'
  );

describe('boxes-and-lines edges clear group titles along the whole path (#2582)', () => {
  it('box-office-platform: early, mid-path and diagonal-tail crossings', async () => {
    const { titles, boxes } = await crossings(
      fixture('grouped-flow--box-office-platform')
    );
    expect(titles).toEqual([]);
    expect(boxes).toEqual([]);
  });

  it('storefront-rebuild: a diagonal final segment into a box under the title', async () => {
    const { titles, boxes } = await crossings(
      fixture('grouped-flow--storefront-rebuild')
    );
    expect(titles).toEqual([]);
    expect(boxes).toEqual([]);
  });
});
