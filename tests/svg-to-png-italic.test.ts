import { describe, expect, it } from 'vitest';
import { rasterize } from '../src/svg-to-png';

// resvg ignores `font-style: italic` when no italic face is loaded and draws
// the text upright, so a PNG lost every italic label the screen showed
// (diagrammo/diagrammo#2679). The bundled Inter now carries italic faces.
const label = (style: string, weight = 400) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40">` +
  `<text x="10" y="28" font-family="Inter" font-size="20" ` +
  `font-weight="${weight}" font-style="${style}">Estimated</text></svg>`;

const pixels = (svg: string) =>
  Buffer.from(rasterize(svg, '#ffffff', 1).pixels);

describe('PNG italic', () => {
  it('draws italic text in an italic face, not upright', () => {
    expect(pixels(label('italic')).equals(pixels(label('normal')))).toBe(false);
  });

  it('draws bold italic in a bold italic face', () => {
    const boldItalic = pixels(label('italic', 700));
    expect(boldItalic.equals(pixels(label('normal', 700)))).toBe(false);
    expect(boldItalic.equals(pixels(label('italic')))).toBe(false);
  });
});
