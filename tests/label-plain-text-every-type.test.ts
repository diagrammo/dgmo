// A label is plain text on every chart type (diagrammo/diagrammo#3505, spec
// §1.12, decision #130). `**`, `*`, backticks and `[..](..)` in a label draw
// as typed; only description bodies, notes and the footnote read inline
// markdown.
//
// Each probe wraps one word (the first, or `mark`) of a label slot (the #3504 probes in
// helpers/label-probes) in `**` and asserts the markers draw as typed.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { renderForExport } from '../src/d3';
import { PROBES } from './helpers/label-probes';

const FIXTURES = join(__dirname, 'fixtures/conformance');

// Every <text>, whole: a renderer that parsed the markdown dropped the markers.
const textOf = (svg: string): string => {
  const doc = new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document;
  return Array.from(doc.querySelectorAll('text'))
    .map((e) => e.textContent ?? '')
    .join('\n');
};

describe('a label is plain text on every chart type (#3505)', () => {
  for (const [type, probe] of Object.entries(PROBES)) {
    it(`${type}: \`**\` in a label draws as typed`, async () => {
      const src = readFileSync(join(FIXTURES, `${type}.dgmo`), 'utf8');
      const word = probe.mark ?? /[A-Za-z]+/.exec(probe.from)![0];
      const marked = probe.from.replace(word, `**${word}**`);
      const text = textOf(
        await renderForExport(src.split(probe.from).join(marked), 'light')
      );
      expect(text).toContain(`**${word}**`);
    });
  }
});
