// @vitest-environment jsdom
// universal-flags-render.test.ts — `no-title` hides the drawn title and
// `no-legend` the legend on the types that read them late (#3508, spec §1.9).
// The parse side is language-conformance.test.ts ("universal flags"); this is
// the drawing: each fixture's title text is in the SVG without the flag and
// gone with it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderForExport } from '../src/d3';

const FIXTURE_DIR = join(__dirname, 'fixtures/conformance');
const fixture = (id: string): string =>
  readFileSync(join(FIXTURE_DIR, `${id}.dgmo`), 'utf8');

/** The fixture with `lines` inserted after the chart-type line. */
function withHeader(src: string, ...lines: string[]): string {
  const l = src.split('\n');
  l.splice(1, 0, ...lines);
  return l.join('\n');
}

const titleOf = (src: string): string =>
  src.split('\n')[0]!.replace(/^[a-z-]+\s*/, '');

const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Every type #3508 taught `no-title`, or whose renderer drew the title anyway.
const NO_TITLE_TYPES = [
  'block',
  'bracket',
  'countdown',
  'family',
  'swimlane',
  'timeline',
  'treemap',
  'version-control',
];

describe('no-title hides the drawn title (§1.9, #3508)', () => {
  it.each(NO_TITLE_TYPES)('%s', async (id) => {
    const src = fixture(id);
    const drawn = `>${escapeXml(titleOf(src))}<`;
    expect(await renderForExport(src, 'light')).toContain(drawn);
    expect(
      await renderForExport(withHeader(src, 'no-title'), 'light')
    ).not.toContain(drawn);
  });
});

describe('pestle no-legend drops the legend, keeps the numbered key (§1.9, #3508)', () => {
  it.each(['matrix', 'radar'])('view: %s', async (view) => {
    const src = withHeader(fixture('pestle'), `view: ${view}`);
    const plain = await renderForExport(src, 'light');
    const bare = await renderForExport(
      withHeader(fixture('pestle'), 'no-legend', `view: ${view}`),
      'light'
    );
    const count = (svg: string, s: string) => svg.split(s).length - 1;
    expect(count(plain, 'pestle-legend-section')).toBeGreaterThan(0);
    expect(count(bare, 'pestle-legend-section')).toBe(0);
    expect(bare).not.toContain('>Threat<');
    expect(count(bare, 'pestle-key-entry')).toBe(
      count(plain, 'pestle-key-entry')
    );
  });
});
