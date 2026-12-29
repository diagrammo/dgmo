// A treatment word on a chart that draws no treatment (#3507, spec §1.5.1).
// Before, mindmap, cycle, pert, sitemap and swimlane kept `struck` in the
// value's name with no diagnostic, yet `s: Old` still matched. Now every
// chart that reads tag groups peels the word and warns
// W_TAG_TREATMENT_NOT_DRAWN, the same code a chart's refused word warns
// (`dashed` in sequence). `language-conformance.test.ts` probes every type.
import { describe, it, expect } from 'vitest';
import { parseMindmap } from '../src/mindmap/parser';
import { parseCycle } from '../src/cycle/parser';
import { parsePert } from '../src/pert/parser';
import { parseSitemap } from '../src/sitemap/parser';
import { parseSwimlane } from '../src/swimlane/parser';
import { parseSequenceDgmo } from '../src/sequence/parser';
import type { DgmoError } from '../src/diagnostics';
import type { TagGroup } from '../src/utils/tag-groups';

const CODE = 'W_TAG_TREATMENT_NOT_DRAWN';

type Parsed = { tagGroups: readonly TagGroup[]; diagnostics: DgmoError[] };

/** Each chart's source with `{v}` where the tag value line goes. */
const CHARTS: Record<string, [(src: string) => Parsed, string]> = {
  mindmap: [
    (s) => parseMindmap(s) as unknown as Parsed,
    'mindmap Hold\n\ntag Status as s\n  {v}\n  New blue\n\nTreasure\n  Rubies s: Old\n',
  ],
  cycle: [
    (s) => parseCycle(s) as unknown as Parsed,
    'cycle Raid\n\ntag Status as s\n  {v}\n  New blue\n\nScout s: Old\nBoard\n',
  ],
  pert: [
    (s) => parsePert(s) as unknown as Parsed,
    'pert Voyage\n\ntag Status as s\n  {v}\n  New blue\n\nsail 4 5 7 s: Old\n',
  ],
  sitemap: [
    (s) => parseSitemap(s) as unknown as Parsed,
    'sitemap Bay\n\ntag Status as s\n  {v}\n  New blue\n\nHome s: Old\n  Shop\n',
  ],
  swimlane: [
    (s) => parseSwimlane(s) as unknown as Parsed,
    'swimlane Week\n\ntag Status as s\n  {v}\n  New blue\n\nlane Writer\n  Draft s: Old\n',
  ],
};

const codes = (p: Parsed) => p.diagnostics.map((d) => d.code ?? '?');

describe('a treatment word on a chart that draws none (#3507)', () => {
  describe.each(Object.entries(CHARTS))('%s', (chart, [parse, src]) => {
    const at = (v: string) => parse(src.replace('{v}', v));

    it('`Old red` is the baseline: no diagnostic', () => {
      const p = at('Old red');
      expect(codes(p)).toEqual([]);
      expect(p.tagGroups[0]!.entries[0]!.value).toBe('Old');
    });

    it.each(['bold', 'faded', 'struck', 'dashed'])(
      '`Old %s red` peels the word and warns once',
      (word) => {
        const p = at(`Old ${word} red`);
        expect(codes(p)).toEqual([CODE]);
        expect(p.diagnostics[0]!.severity).toBe('warning');
        expect(p.diagnostics[0]!.message).toContain(
          `'${word}' is not drawn in ${chart}`
        );
        const e = p.tagGroups[0]!.entries[0]!;
        expect(e.value).toBe('Old');
        expect(e.treatments).toBeUndefined();
      }
    );

    it('`Old struck faded` (no colour) warns once per word', () => {
      const p = at('Old struck faded');
      expect(codes(p)).toEqual([CODE, CODE]);
      expect(p.tagGroups[0]!.entries[0]!.value).toBe('Old');
    });

    it('a capitalised word stays in the name: `Old Struck red`', () => {
      const p = at('Old Struck red');
      expect(p.diagnostics.filter((d) => d.code === CODE)).toEqual([]);
      expect(p.tagGroups[0]!.entries[0]!.value).toBe('Old Struck');
    });

    it('a one-word value is the label: `struck`', () => {
      const p = at('struck');
      expect(codes(p)).not.toContain(CODE);
      expect(p.tagGroups[0]!.entries[0]!.value).toBe('struck');
    });
  });

  it('inline values peel too (swimlane: `tag Status as s Old struck red, New blue`)', () => {
    const p = parseSwimlane(
      'swimlane Week\n\ntag Status as s Old struck red, New blue\n\nlane Writer\n  Draft s: Old\n'
    ) as unknown as Parsed;
    expect(codes(p)).toEqual([CODE]);
    expect(p.tagGroups[0]!.entries.map((e) => e.value)).toEqual(['Old', 'New']);
  });

  it('a refused word on a chart that draws others carries the same code (sequence `dashed`)', () => {
    const p = parseSequenceDgmo(
      'sequence\ntag Change as ch\n  Old dashed red\n\nA -go-> B\n'
    );
    const w = p.diagnostics.filter((d) => d.code === CODE);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain(
      "'dashed' is not drawn in a sequence diagram"
    );
  });
});
