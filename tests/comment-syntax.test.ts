// Comments are `//` at the start of a line, on every chart type but PERT
// (spec §1.2, decision #128, diagrammo/diagrammo#3503). One case per form the
// 2026-12-24 audit found: bracket and clock skipped `#` lines; clock, family,
// swimlane, map and the header-option scan cut a trailing `//` (swimlane even
// inside a URL).
import { describe, expect, it } from 'vitest';
import { validate } from '../src/index';
import { parseClock } from '../src/clock/parser';
import { parseSwimlane } from '../src/swimlane/parser';
import { parseFamily } from '../src/family/parser';
import { parseMap } from '../src/map/parser';
import { prescanOptions } from '../src/utils/parsing';

const codes = (src: string) =>
  validate(src).diagnostics.map((d) => `${d.code}:${d.line}`);

describe('# is content outside PERT', () => {
  it('bracket: a # line is an unrecognized line that names // comments', () => {
    const d = validate('bracket Cup\n# note\nA beats B 2-1').diagnostics;
    const hit = d.find((x) => x.code === 'E_UNRECOGNIZED_LINE');
    expect(hit?.line).toBe(2);
    expect(hit?.message).toContain('DGMO comments start with `//`');
  });

  it('clock: a # line is a row, not a skipped comment', () => {
    const r = parseClock('clock Ops\n# note\nLondon as UK');
    expect(r.diagnostics.some((x) => x.line === 2)).toBe(true);
  });

  it('clock: a trailing # stays in the label', () => {
    const r = parseClock('clock Ops\nLondon as UK # note');
    expect(r.entries[0]?.label).toBe('UK # note');
  });

  it('bar: a # line is an unrecognized line', () => {
    expect(codes('bar B\n# note\nA 1')).toContain('E_UNRECOGNIZED_LINE:2');
  });

  it('pert: # and // lines and a trailing # are still comments', () => {
    const src = 'pert P\n# note\n// note\nvoyage 0 # note\nsail 2\n  -> voyage';
    expect(
      validate(src).diagnostics.filter((d) => d.severity === 'error')
    ).toEqual([]);
    expect(codes(src).filter((c) => c.startsWith('W_INLINE_COMMENT'))).toEqual(
      []
    );
  });
});

describe('a trailing // is part of the line', () => {
  it('swimlane keeps a URL whole', () => {
    const r = parseSwimlane(
      'swimlane S\npool Ops\n  lane Crew\n    Docs at x.com//doc'
    );
    expect(r.nodes.map((n) => n.label)).toContain('Docs at x.com//doc');
  });

  it('swimlane keeps a trailing // in the name, and warns', () => {
    const src = 'swimlane S\npool Ops\n  lane Crew\n    Deploy // note';
    expect(parseSwimlane(src).nodes.map((n) => n.label)).toContain(
      'Deploy // note'
    );
    expect(codes(src)).toContain('W_INLINE_COMMENT:4');
  });

  it('family keeps a trailing // in the name, and warns', () => {
    const src = 'family F\nAlice // note';
    const labels = [...parseFamily(src).persons.values()].map((p) => p.label);
    expect(labels).toContain('Alice // note');
    expect(codes(src)).toContain('W_INLINE_COMMENT:2');
  });

  it('clock keeps a trailing // in the label', () => {
    const r = parseClock('clock Ops\nLondon as UK // note');
    expect(r.entries[0]?.label).toBe('UK // note');
  });

  it('map reads a trailing // as part of the value', () => {
    const r = parseMap('map\nCalifornia heat: 92 // top market');
    expect(r.diagnostics.some((d) => /must be a number/.test(d.message))).toBe(
      true
    );
  });

  it('an option line keeps a trailing //', () => {
    const r = prescanOptions(
      ['direction LR // note'],
      new Set(['direction']),
      new Set()
    );
    expect(r.options.direction).toBe('LR // note');
  });

  it('a URL never warns, and neither does a // line', () => {
    expect(
      codes(
        'boxes-and-lines T\n// a note\nDocs url: https://example.com/a//b'
      ).filter((c) => c.startsWith('W_INLINE_COMMENT'))
    ).toEqual([]);
  });

  it('a // inside quotes does not warn', () => {
    expect(
      codes('boxes-and-lines T\n"A // B"').filter((c) =>
        c.startsWith('W_INLINE_COMMENT')
      )
    ).toEqual([]);
  });
});
