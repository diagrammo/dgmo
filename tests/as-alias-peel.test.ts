import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { peelAsAlias } from '../src/utils/parsing';

// ============================================================
// One `as <alias>` peel for every parser (#3432)
// ============================================================
//
// The `as <alias>` postfix (§2A.2) was peeled by a shared regex in
// utils/parsing.ts plus local copies of it in eleven parsers. A rule change
// (say, the alias length) then had to be made in twelve places, and a copy
// left behind would quietly disagree. These tests pin the shared peel's
// behaviour and keep the copies from coming back.

describe('peelAsAlias', () => {
  it('peels a one-word alias after whitespace', () => {
    expect(peelAsAlias('Payment Gateway as pg')).toEqual({
      head: 'Payment Gateway',
      alias: 'pg',
    });
  });

  it('takes the alias at the end, not an earlier `as`', () => {
    expect(peelAsAlias('Stay as you are as st')).toEqual({
      head: 'Stay as you are',
      alias: 'st',
    });
  });

  it('drops the whitespace before the postfix from the head', () => {
    expect(peelAsAlias('Auth\t  as  a1')).toEqual({
      head: 'Auth',
      alias: 'a1',
    });
  });

  it('allows a letter then up to 11 letters, digits or _', () => {
    expect(peelAsAlias('Node as abcdefghijkl')).toEqual({
      head: 'Node',
      alias: 'abcdefghijkl',
    });
    expect(peelAsAlias('Node as a_1')).toEqual({ head: 'Node', alias: 'a_1' });
  });

  it.each([
    ['too long', 'Node as abcdefghijklm'],
    ['starts with a digit', 'Node as 1st'],
    ['hyphenated', 'Node as my-node'],
    ['two words', 'Node as First Mate'],
    ['no name before it', 'as pg'],
    ['no whitespace before as', 'Nodeas pg'],
    ['a name that only contains as', 'Canvas'],
    ['trailing whitespace after the alias', 'Node as pg '],
  ])('peels nothing when the alias is %s', (_why, text) => {
    expect(peelAsAlias(text)).toEqual({ head: text });
  });
});

/** The alias regex's body, as the copies spelled it. */
const COPY = String.raw`\s+as\s+([A-Za-z][A-Za-z0-9_]{0,11})`;

describe('the alias peel lives in one place', () => {
  const src = join(__dirname, '..', 'src');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .map((f) => f.split('\\').join('/'))
    .filter((f) => f.endsWith('.ts'));

  it.each([
    'boxes-and-lines/parser.ts',
    'calendar/parser.ts',
    'c4/parser.ts',
    'data-chart-parser.ts',
    'er/parser.ts',
    'gantt/parser.ts',
    'graph/flowchart-parser.ts',
    'graph/state-parser.ts',
    'infra/parser.ts',
    'org/parser.ts',
    'pert/parser.ts',
    'sitemap/parser.ts',
  ])('%s peels through peelAsAlias', (file) => {
    expect(readFileSync(join(src, file), 'utf8')).toMatch(/\bpeelAsAlias\(/);
  });

  it('no parser spells the exact peel regex itself', () => {
    const exact = [
      String.raw`/^(.*?)(?<!\s)` + COPY + String.raw`\s*$/`,
      String.raw`/(?<!\s)` + COPY + String.raw`\s*$/`,
      String.raw`/(?<!\s)` + COPY + '$/',
    ];
    const holders = files.filter((f) => {
      if (f === 'utils/parsing.ts') return false;
      const text = readFileSync(join(src, f), 'utf8');
      return exact.some((e) => text.includes(e));
    });
    expect(holders).toEqual([]);
  });
});
