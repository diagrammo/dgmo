// A data row's colour goes before its values (#3497, decision #123, spec §1.5
// and §16). The colour after them is E_UNRECOGNIZED_LINE with the fix.
import { describe, it, expect } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';

const unread = (src: string) =>
  parseDgmo(src).diagnostics.filter((d) => d.code === 'E_UNRECOGNIZED_LINE');

describe('data row colour order', () => {
  it.each([
    ['bar', 'North red 1500'],
    ['pie', 'North red 1500'],
    ['line', 'North red 1500'],
    ['radar', 'North red 1500'],
    ['polar-area', 'North red 1500'],
    ['funnel', 'North red 1500'],
  ])('%s: the colour before the value colours the row', (type, row) => {
    const src = `${type} T\n\n${row}\nSouth 900\nWest 300\n`;
    expect(
      parseDgmo(src).diagnostics.filter((d) => d.severity === 'error')
    ).toEqual([]);
  });

  it.each([
    ['bar', 'North 1500 red', 'North red 1500'],
    ['pie', 'North 1500 red', 'North red 1500'],
    ['line', 'North 1500 red', 'North red 1500'],
    ['radar', 'North 1500 red', 'North red 1500'],
    ['polar-area', 'North 1500 red', 'North red 1500'],
    ['funnel', 'North America 1500 blue', 'North America blue 1500'],
    ['scatter', 'North 3 4 red', 'North red 3 4'],
  ])('%s: %s is the error, with the fix', (type, row, fix) => {
    const errs = unread(`${type} T\n\n${row}\nSouth 900\n`);
    expect(errs).toHaveLength(1);
    expect(errs[0]!.line).toBe(3);
    expect(errs[0]!.message).toContain(
      "A row's colour goes before its values."
    );
    expect(errs[0]!.message).toContain(`Did you mean '${fix}'?`);
  });

  it('a multi-series row moves the colour ahead of every value', () => {
    const errs = unread('bar T\nstack\n  A\n  B\n\nQ1 3 4 green\n');
    expect(errs[0]?.message).toContain("Did you mean 'Q1 green 3 4'?");
  });

  it('slope: the colour after the values is the error, with the fix', () => {
    const errs = unread('slope T\n\nperiod 2020 2024\nSouth 3 4 red\n');
    expect(errs[0]?.message).toContain("Did you mean 'South red 3 4'?");
  });

  it.each(['North 1500 pink', 'North 1500 Red'])(
    '%s: a word that is not a lowercase colour name gets no colour fix',
    (row) => {
      const errs = unread(`bar T\n\n${row}\n`);
      expect(errs).toHaveLength(1);
      expect(errs[0]!.message).not.toContain('Did you mean');
    }
  );

  it('heatmap rows take no colour, so they get no colour fix', () => {
    const errs = unread('heatmap T\ncolumns A B\n\nNorth 1 2 red\n');
    expect(errs[0]?.message ?? '').not.toContain('colour goes before');
  });
});
