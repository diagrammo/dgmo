import { describe, it, expect } from 'vitest';
import { parseSequenceDgmo } from '../src/sequence/parser';

// #2955: a label reading "it is a big deal" was taken as an
// `X is a TYPE` declaration once any message came before it.
const parse = (body: string) => {
  const r = parseSequenceDgmo(`sequence T\n${body}\n`);
  return {
    r,
    m: r.messages.map((x) => [x.from, x.to, x.label, x.async ?? false]),
    ids: r.participants.map((p) => p.id),
  };
};

describe('sequence label containing "is a"', () => {
  it.each([
    ['sync, after a message', 'A -> B\nA -it is a big deal-> B', false],
    ['sync, first line', 'A -it is a big deal-> B', false],
    ['async', 'A -> B\nA ~it is a big deal~> B', true],
    ['"is an"', 'A -> B\nA -this is an odd one out-> B', false],
  ])('keeps the message: %s', (_name, body, isAsync) => {
    const { r, m, ids } = parse(body);
    expect(r.error).toBeFalsy();
    const last = m[m.length - 1]!;
    expect(last[0]).toBe('A');
    expect(last[1]).toBe('B');
    expect(String(last[2])).toMatch(/is an? /);
    expect(last[3]).toBe(isAsync);
    expect(ids.sort()).toEqual(['A', 'B']);
  });

  it('still reads a real declaration', () => {
    const { r, ids } = parse('A -> B\nVault is a database\nA -> Vault');
    expect(r.error).toBeFalsy();
    expect(ids).toContain('Vault');
    expect(r.participants.find((p) => p.id === 'Vault')?.type).toBe('database');
  });
});
