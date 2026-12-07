// #2293: the HTML serializer writes U+00A0 as `&nbsp;`, which is not an XML
// entity, so the SVG→PNG parser rejected any diagram with a nbsp in a label
// (de-DE `format percent` emits one).
import { describe, expect, it } from 'vitest';

import { render } from '../src/index';
import {
  escapeAttributeMarkupChars,
  serializeSvg,
} from '../src/utils/svg-serialize';

function xmlError(svg: string): string | null {
  const doc = new DOMParser().parseFromString(svg, 'application/xml');
  const err = doc.querySelector('parsererror');
  return err ? (err.textContent ?? 'parse error') : null;
}

describe('serializeSvg U+00A0', () => {
  it('emits no &nbsp; for text nodes and attributes', () => {
    const doc = new DOMParser().parseFromString(
      '<svg xmlns="http://www.w3.org/2000/svg"><text data-x="a\u00a0b">5\u00a0%</text></svg>',
      'image/svg+xml'
    );
    const out = serializeSvg(doc.documentElement);
    expect(out).not.toContain('&nbsp;');
    expect(xmlError(out)).toBeNull();
  });

  const CASES: Record<string, string> = {
    'bar de-DE percent':
      'bar\nlocale de-DE\nformat percent\n  A 0.5\n  B 0.25\n',
    'pie de-DE percent':
      'pie\nlocale de-DE\nformat percent\n  A 0.5\n  B 0.25\n',
    'label with U+00A0': 'bar\n  A B 10\n  C 20\n',
  };
  for (const [name, src] of Object.entries(CASES)) {
    it(`${name} renders well-formed XML`, async () => {
      const { svg } = await render(src);
      expect(svg).not.toContain('&nbsp;');
      expect(xmlError(svg)).toBeNull();
    });
  }
});

// #2790: a raw `"` in text content was read as the start of an attribute, so
// the escaper ran on past the end of the text into the next real tag. The tags
// in between became text, and an attribute value an older serializer leaves
// raw became live markup.
describe('escapeAttributeMarkupChars stays inside start tags', () => {
  const PAYLOAD = '<img src=x onerror=alert(1)>';

  function liveImgs(svg: string): number {
    const doc = new DOMParser().parseFromString(
      `<!doctype html><body>${svg}</body>`,
      'text/html'
    );
    return doc.querySelectorAll('img').length;
  }

  it('a quote in text does not turn the next attribute into live markup', () => {
    // What jsdom 29 (bundled by dgmo-mcp) serializes: raw `<` in the value.
    const raw = `<svg><text>x a="</text><g data-legend-entry="${PAYLOAD}"><text>${PAYLOAD.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</text></g></svg>`;
    const out = escapeAttributeMarkupChars(raw);
    expect(out).toBe(
      '<svg><text>x a="</text><g data-legend-entry="&lt;img src=x onerror=alert(1)&gt;"><text>&lt;img src=x onerror=alert(1)&gt;</text></g></svg>'
    );
    expect(liveImgs(out)).toBe(0);
    expect(xmlError(out)).toBeNull();
  });

  it('a pie whose labels carry the payload renders well-formed, inert SVG', async () => {
    const { svg } = await render(`pie\n  x a=" 10\n  ${PAYLOAD} 20\n`);
    expect(svg.length).toBeGreaterThan(0);
    expect(xmlError(svg)).toBeNull();
    expect(liveImgs(svg)).toBe(0);
    expect(svg).toContain('<text');
    expect(svg).not.toContain('&lt;/text&gt;');
  });

  it('still escapes markup characters inside attribute values', () => {
    expect(
      escapeAttributeMarkupChars('<g data-name="A</text><script>">t</g>')
    ).toBe('<g data-name="A&lt;/text&gt;&lt;script&gt;">t</g>');
  });
});
