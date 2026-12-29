// `\n` breaks a label on every chart type (diagrammo/diagrammo#3504, spec
// §1.18, decision #129).
//
// For each type with a label slot, one probe edits its conformance fixture
// (tests/fixtures/conformance) so a label carries `\n`, renders it, and
// asserts the two halves draw as separate lines and the two characters `\n`
// draw nowhere. NOT_APPLICABLE names the types with no label slot to probe,
// each with its reason.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { renderForExport } from '../src/d3';
import { CHART_TYPE_REGISTRY } from '../src/chart-type-registry';
import { PROBES, NOT_APPLICABLE } from './helpers/label-probes';

const FIXTURES = join(__dirname, 'fixtures/conformance');

const leafTexts = (svg: string): string[] => {
  const doc = new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document;
  return Array.from(doc.querySelectorAll('text, tspan'))
    .filter((e) => !e.querySelector('tspan'))
    .map((e) => (e.textContent ?? '').trim())
    .filter(Boolean);
};

const IDS = [...new Set([...CHART_TYPE_REGISTRY.map((d) => d.id), 'sequence'])];

describe('`\\n` breaks a label on every chart type (#3504)', () => {
  it('every registered type has a probe or a reason', () => {
    const missing = IDS.filter(
      (id) => !(id in PROBES) && !(id in NOT_APPLICABLE)
    );
    expect(missing).toEqual([]);
  });

  for (const [type, probe] of Object.entries(PROBES)) {
    it(`${type}: the label draws on two lines`, async () => {
      const src = readFileSync(join(FIXTURES, `${type}.dgmo`), 'utf8');
      expect(src).toContain(probe.from);
      const svg = await renderForExport(
        src.split(probe.from).join(probe.to),
        'light'
      );
      const texts = leafTexts(svg);
      expect(texts.filter((t) => t.includes('\\n'))).toEqual([]);
      const [a, b] = probe.to
        .replace(/^\[|\]$/g, '')
        .replace(/ [+-]?\d+$/, '')
        .replace(/ at$/, '')
        .replace(/^1-|-\*$/g, '')
        .split('\\n') as [string, string];
      if (probe.oneLine) {
        expect(texts).toContain(`${a} ${b}`);
        return;
      }
      expect(texts.some((t) => t === a || t.endsWith(` ${a}`))).toBe(true);
      expect(texts.some((t) => t === b || t.startsWith(`${b} `))).toBe(true);
    });
  }
});
