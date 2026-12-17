import jsQR from 'jsqr';

/** The quiet zone every card must draw round its code. */
const QUIET = 4;
/** Image px a square. */
const PX = 4;

const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const attr = (tag: string, name: string): string => {
  const value = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  if (value === undefined) throw new Error(`no ${name} on ${tag.slice(0, 80)}`);
  return value;
};

const tagOf = (svg: string, cls: string): string => {
  const tag = new RegExp(`<[a-z]+[^>]*class="${cls}"[^>]*>`).exec(svg)?.[0];
  if (!tag) throw new Error(`no .${cls} in the drawing`);
  return tag;
};

export interface DrawnCode {
  readonly text: string | null;
  readonly dark: string;
  readonly light: string;
  /** Width of one square, in card units. */
  readonly module: number;
}

/**
 * Reads the code back off the drawing, the way a phone does: the light
 * square and the dark path painted in their own colours, then decoded by a
 * reader that shares nothing with the encoder.
 */
export function decodeDrawnQr(svg: string): DrawnCode {
  const lightTag = tagOf(svg, 'qr-light');
  const darkTag = tagOf(svg, 'qr-dark');
  const light = attr(lightTag, 'fill');
  const dark = attr(darkTag, 'fill');
  const placed = /translate\(([\d.]+),([\d.]+)\) scale\(([\d.]+)\)/.exec(
    attr(darkTag, 'transform')
  )!;
  const module = Number(placed[3]);
  if (Number(placed[1]) !== QUIET * module)
    throw new Error('the quiet zone is not four squares');

  const squares = Math.round(Number(attr(lightTag, 'width')) / module);
  const side = squares * PX;
  const image = new Uint8ClampedArray(side * side * 4).fill(255);
  const paint = (x: number, y: number, w: number, h: number, hex: string) => {
    const color = rgb(hex);
    for (let py = y * PX; py < (y + h) * PX; py++)
      for (let px = x * PX; px < (x + w) * PX; px++)
        image.set(color, (py * side + px) * 4);
  };
  paint(0, 0, squares, squares, light);
  for (const m of attr(darkTag, 'd').matchAll(
    /M(\d+) (\d+)h(\d+)v1h-(\d+)z/g
  )) {
    if (m[3] !== m[4]) throw new Error(`open run ${m[0]}`);
    paint(Number(m[1]) + QUIET, Number(m[2]) + QUIET, Number(m[3]), 1, dark);
  }
  const code = jsQR(image, side, side, { inversionAttempts: 'dontInvert' });
  return { text: code ? code.data : null, dark, light, module };
}
