// What an edge carries, per chart type (#3444, spec §1.10.2, decision #92).
// One test per form in the issue's findings table: the keys a type reads
// add nothing, every other key warns W_EDGE_METADATA once, and the edge is
// still drawn to its real target.

import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { EDGE_METADATA } from '../src/language-rule-diagnostics';

const codes = (src: string): string[] =>
  parseDgmo(src).diagnostics.map((d) => `${d.severity}:${d.code ?? '?'}`);

const WARN = 'warning:W_EDGE_METADATA';

describe('edge metadata (§1.10.2)', () => {
  it('lists only the types whose edges read something', () => {
    expect(Object.keys(EDGE_METADATA).sort()).toEqual(
      [
        'boxes-and-lines',
        'c4',
        'cycle',
        'infra',
        'map',
        'sequence',
        'state',
      ].sort()
    );
  });

  describe('cycle: color, width and description', () => {
    const base = 'cycle T\n\nScout\n  -go-> {m}\nBoard\n';
    it('reads color and width', () => {
      expect(codes(base.replace('{m}', 'color: red, width: 4'))).toEqual([]);
    });
    it('warns on any other key, target or no target', () => {
      expect(codes(base.replace('{m}', 'k: Hot'))).toEqual([WARN]);
      expect(codes(base.replace('{m}', 'Board weight: 3'))).toEqual([WARN]);
    });
  });

  describe('boxes-and-lines: color and tag values', () => {
    const base =
      'boxes-and-lines\n\ntag Team as t\n  Ops red\n\nA\nB\nA -> B {m}\n';
    it('reads color and a tag value', () => {
      expect(codes(base.replace('{m}', 'color: red'))).toEqual([]);
      expect(codes(base.replace('{m}', 't: Ops'))).toEqual([]);
    });
    it('warns on width, and keeps the colour beside it', () => {
      expect(codes(base.replace('{m}', 'width: 3'))).toEqual([WARN]);
      expect(codes(base.replace('{m}', 'color: red, width: 3'))).toEqual([
        WARN,
      ]);
    });
  });

  describe('sequence: tag values only', () => {
    const base = 'sequence\n\ntag Team as t\n  Ops red\n\nA -go-> B {m}\n';
    it('reads a tag value', () => {
      expect(codes(base.replace('{m}', 't: Ops'))).toEqual([]);
    });
    it('warns on color and width, and the message still reaches B', () => {
      expect(codes(base.replace('{m}', 'color: red'))).toEqual([WARN]);
      expect(codes(base.replace('{m}', 'width: 3'))).toEqual([WARN]);
    });
  });

  describe('map: width and tag values', () => {
    const base = 'map\n\ntag Kind as k\n  Sea blue\n\nTokyo -> Osaka {m}\n';
    it('reads width and a tag value', () => {
      expect(codes(base.replace('{m}', 'width: 4'))).toEqual([]);
      expect(codes(base.replace('{m}', 'k: Sea'))).toEqual([]);
    });
    it('warns on color and finds the place', () => {
      expect(codes(base.replace('{m}', 'color: red'))).toEqual([WARN]);
    });
  });

  it('infra: reads its traffic keys, warns on color', () => {
    const base = 'infra\n\nedge\n  rps: 100\n  -> API {m}\n\nAPI\n';
    expect(codes(base.replace('{m}', 'retries: 2'))).toEqual([]);
    expect(codes(base.replace('{m}', 'color: red'))).toEqual([WARN]);
  });

  it('flowchart: an edge takes no metadata, and the edge is drawn', () => {
    const r = parseDgmo('flowchart\n\n[Start] -> [Done] color: red\n');
    expect(r.diagnostics.map((d) => d.code)).toEqual(['W_EDGE_METADATA']);
    expect(r.diagnostics[0]!.message).toMatch(/an edge takes no metadata/);
  });

  it('state: warns on a key, and the transition reaches the real state', () => {
    const src = 'state\n\n[*] -> Idle\nIdle -> Busy color: red\nBusy -> [*]\n';
    expect(codes(src)).toEqual([WARN]);
  });

  it('state: a tag value still tags the target', () => {
    const src =
      'state\n\ntag Phase as p\n  Hot red\n\n[*] -> Idle\nIdle -> Busy p: Hot\nBusy -> [*]\n';
    expect(codes(src)).toEqual([]);
  });

  it('sitemap: warns, and the arrow reaches the declared page', () => {
    const src = 'sitemap\n\nHome\n  -buy-> Checkout color: red\nCheckout\n';
    expect(codes(src)).toEqual([WARN]);
  });

  it('c4: reads tech, warns on color', () => {
    const base = 'c4\n\nUser is a person\n  -Uses-> App {m}\nApp is a system\n';
    expect(codes(base.replace('{m}', 'tech: HTTPS'))).toEqual([]);
    expect(codes(base.replace('{m}', 'color: red'))).toEqual([WARN]);
  });
});
