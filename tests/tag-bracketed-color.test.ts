import { describe, expect, it } from 'vitest';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';

// #2894: `Exists(green)` is not DGMO colour syntax. It parsed as one value,
// every node tagged `Exists` matched nothing, and the still-typing prefix
// rule hid the unknown-value warning — the chart drew grey with no diagnostic.
const messages = (src: string): string[] =>
  parseBoxesAndLines(src).diagnostics.map((d) => d.message);

const bracketed = `boxes-and-lines T

tag Status as s
  Exists(green)
  New(orange)

A s: Exists
B s: New
A -> B
`;

describe('tag entry written Value(colour) (#2894)', () => {
  it('names the bracketed colour on the entry line', () => {
    const diags = parseBoxesAndLines(bracketed).diagnostics;
    const hit = diags.find((d) => d.message.includes("'Exists(green)'"));
    expect(hit?.message).toContain("write 'Exists green'");
    expect(hit?.line).toBe(4);
  });

  it('reports the node value too — a bracket is not a word being typed', () => {
    expect(
      messages(bracketed).some((m) => m.startsWith("Unknown value 'Exists'"))
    ).toBe(true);
  });

  it('stays quiet for the correct syntax', () => {
    const ok = bracketed
      .replace('Exists(green)', 'Exists green')
      .replace('New(orange)', 'New orange');
    expect(messages(ok)).toEqual([]);
  });

  it('still excuses a half-typed word, including a second word', () => {
    const typing = `boxes-and-lines T

tag Status as s
  In progress green
  Done blue

A s: In pro
B s: Don
A -> B
`;
    expect(
      messages(typing).filter((m) => m.startsWith('Unknown value'))
    ).toEqual([]);
  });

  it('leaves a bracketed word that is not a colour alone', () => {
    const notColour = `boxes-and-lines T

tag Phase as p
  Beta(internal) green

A p: Beta(internal)
`;
    expect(messages(notColour).filter((m) => m.includes('brackets'))).toEqual(
      []
    );
  });
});
