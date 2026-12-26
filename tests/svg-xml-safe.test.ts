// `render()` output is well-formed XML whatever the source holds (#3524).
//
// A title holding a C0 control character, U+FFFE or a lone surrogate used to
// pass straight into the SVG's text and `aria-label`, and a node named
// `<![CDATA[x]]>` wrote `]]>` literally inside the baked hover `<style>`. An
// XML parser — resvg for PNG export, any `image/svg+xml` consumer — rejects
// both. Each chart type in the registry is rendered from its conformance
// fixture with a hostile title, and the output must parse as XML.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { render } from '../src/render';
import { render as publicRender } from '../src/index';
import { renderErrorCard } from '../src/error-card';
import { palettes } from '../src/palettes';
import { CHART_TYPE_REGISTRY } from '../src/chart-type-registry';
import { escCssString } from '../src/utils/hover-styles';

const FIXTURES = join(__dirname, 'fixtures/conformance');

/** U+0001, U+FFFE and a lone high surrogate: none is a legal XML character. */
const HOSTILE = 'T\u0001x\uFFFEy\uD800z';

/**
 * `live-link` is a link card whose first-line argument is an id, not a title;
 * `map` draws nothing without basemap assets, which `render()` never loads.
 */
const NO_TITLE = new Set(['live-link', 'map']);

function fixtureFor(type: string): string | null {
  const file = join(FIXTURES, `${type}.dgmo`);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

/** Throws when `svg` is not well-formed XML (jsdom parses it with saxes). */
function parseXml(svg: string): Document {
  return new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document;
}

/** True when `s` holds a character XML 1.0 forbids. */
function hasXmlIllegal(s: string): boolean {
  // eslint-disable-next-line no-control-regex -- matching them is the point
  return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF\uD800-\uDFFF]/u.test(
    s
  );
}

const TYPES = CHART_TYPE_REGISTRY.map((d) => d.id).filter(
  (t) => !NO_TITLE.has(t)
);

describe('render() output is well-formed XML (#3524)', () => {
  it('covers every chart type in the registry but the two named', () => {
    const missing = TYPES.filter((t) => fixtureFor(t) === null);
    expect(missing).toEqual([]);
    expect(TYPES.length).toBeGreaterThan(50);
  });

  for (const type of TYPES) {
    const base = fixtureFor(type);
    it.skipIf(base === null)(
      `${type}: a title holding XML-illegal characters`,
      async () => {
        const lines = base!.split('\n');
        lines[0] = `${type} ${HOSTILE}`;
        const { svg } = await render(lines.join('\n'));
        expect(svg.length).toBeGreaterThan(0);
        expect(hasXmlIllegal(svg)).toBe(false);
        expect(() => parseXml(svg)).not.toThrow();
      }
    );
  }

  it('boxes-and-lines: a node named <![CDATA[x]]> keeps the <style> legal', async () => {
    const { svg } = await render('boxes-and-lines T\n\n<![CDATA[x]]> -> b\n');
    expect(svg).toContain('<style');
    for (const m of svg.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
      expect(m[1]).not.toContain(']]>');
    }
    expect(() => parseXml(svg)).not.toThrow();
  });
});

// The error card quotes the offending source line, so it is a second way out
// of the public `render()` (and the CLI and embed) that never passes through
// src/render.ts's strip (#3524).
describe('the error card is well-formed XML (#3524)', () => {
  const BAD = `bar ${HOSTILE}\nnot-a-valid-line \u0001 ::: \uFFFE\n`;

  it('public render(): an erroring source holding XML-illegal characters', async () => {
    const { svg, diagnostics } = await publicRender(BAD);
    expect(diagnostics.some((d) => d.severity === 'error')).toBe(true);
    expect(svg.length).toBeGreaterThan(0);
    expect(hasXmlIllegal(svg)).toBe(false);
    expect(() => parseXml(svg)).not.toThrow();
  });

  it('renderErrorCard() strips them from the quoted source line', () => {
    const svg = renderErrorCard(
      [
        {
          line: 1,
          column: 1,
          message: `bad \u0001 \uDC00`,
          severity: 'error',
        } as never,
      ],
      `pie T\u0001x\uFFFE`,
      palettes.slate
    );
    expect(hasXmlIllegal(svg)).toBe(false);
    expect(() => parseXml(svg)).not.toThrow();
  });
});

describe('escCssString (#3524)', () => {
  it('escapes > so ]]> never lands literally in a <style>', () => {
    const out = escCssString('a]]>b');
    expect(out).not.toContain('>');
    expect(out).toBe('a]]\\3e b');
  });
});
