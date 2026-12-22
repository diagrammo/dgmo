import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '../src/render';

// #3309: on a phone-width canvas the sankey squeezed its columns until a bold
// value (the "4,000" beside a first-column bar) ran under the next column's
// bars. The canvas now grows to the pitch the values need.

const src = readFileSync(
  resolve(__dirname, '../../dgmo-content/examples/sankey/sankey.dgmo'),
  'utf8'
);

async function draw(width: number): Promise<string> {
  const { svg } = await render(src, {
    theme: 'light',
    palette: 'nord',
    width,
    height: 800,
  });
  return svg;
}

const viewW = (svg: string): number =>
  Number(/viewBox="0 0 ([\d.]+) /.exec(svg)![1]);

describe('sankey on a narrow canvas (#3309)', () => {
  it('grows past a phone width so inner values clear the next column', async () => {
    const svg = await draw(330);
    expect(viewW(svg)).toBeGreaterThan(330);
    expect(/<svg[^>]* width="([\d.]+)"/.exec(svg)![1]).toBe(String(viewW(svg)));
    // Node bars sit at distinct x; each inner value label must end before the
    // next column starts. Label x + bold "4,000" (~42px) < next bar x.
    const bars = [
      ...new Set(
        [...svg.matchAll(/<rect[^>]*x="([\d.]+)"[^>]*width="20"/g)].map((m) =>
          Number(m[1])
        )
      ),
    ].sort((a, b) => a - b);
    expect(bars.length).toBeGreaterThan(2);
    for (let i = 0; i + 1 < bars.length; i++) {
      expect(bars[i + 1]! - bars[i]!).toBeGreaterThanOrEqual(20 + 6 + 36);
    }
  });

  it('leaves a canvas that is already wide enough alone', async () => {
    expect(viewW(await draw(800))).toBe(800);
  });
});
