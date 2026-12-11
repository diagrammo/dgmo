import { describe, expect, it } from 'vitest';
import { parseSequenceDgmo } from '../src/sequence/parser';

// Malformed block structure used to parse with no diagnostic (#2956).
const codesOf = (src: string) =>
  parseSequenceDgmo(src).diagnostics.map((d) => [d.line, d.code]);

describe('sequence block diagnostics (#2956)', () => {
  it.each([
    [
      'bare parallel',
      'sequence T\nA -> B\nparallel\n  A -> B',
      [3, 'W_SEQ_PARALLEL_NO_LABEL'],
    ],
    [
      'else aligned with a loop',
      'sequence T\nA -> B\nloop l\n  A -> B\nelse\n  B -> A',
      [5, 'E_SEQ_ELSE_WITHOUT_IF'],
    ],
    [
      'else if aligned with a loop',
      'sequence T\nA -> B\nloop l\n  A -> B\nelse if y\n  B -> A',
      [5, 'E_SEQ_ELSE_WITHOUT_IF'],
    ],
    [
      'else aligned with a parallel',
      'sequence T\nparallel p\n  A -> B\nelse\n  B -> A',
      [4, 'E_SEQ_ELSE_WITHOUT_IF'],
    ],
    [
      'else inside a parallel body',
      'sequence T\nA -> B\nparallel p\n  A -> B\n  else\n  B -> A',
      [5, 'E_SEQ_ELSE_WITHOUT_IF'],
    ],
    [
      'else if after else',
      'sequence T\nif x\n  A -> B\nelse\n  B -> A\nelse if y\n  A -> A',
      [6, 'E_SEQ_ELSE_IF_AFTER_ELSE'],
    ],
    [
      'empty if',
      'sequence T\nA -> B\nif empty\nB -> A',
      [3, 'W_SEQ_EMPTY_BLOCK'],
    ],
    [
      'tabs after spaces',
      'sequence T\nloop l\n  A -> B\n\tB -> A',
      [4, 'W_SEQ_MIXED_INDENT'],
    ],
    [
      'tabs and spaces on one line',
      'sequence T\nloop l\n\t  A -> B',
      [3, 'W_SEQ_MIXED_INDENT'],
    ],
    [
      'position past the right end',
      'sequence T\nA position: 99\nA -> B',
      [2, 'W_SEQ_POSITION_OUT_OF_RANGE'],
    ],
    [
      'position past the left end',
      'sequence T\nB position: -50\nA -> B',
      [2, 'W_SEQ_POSITION_OUT_OF_RANGE'],
    ],
  ])('%s', (_name, src, expected) => {
    expect(codesOf(src)).toContainEqual(expected);
  });

  it('names the loop and says where a clamped position lands', () => {
    const msgs = (src: string) =>
      parseSequenceDgmo(src).diagnostics.map((d) => d.message);
    expect(msgs('sequence T\nloop l\n  A -> B\nelse\n  B -> A')[0]).toMatch(
      /^loop blocks don't support else/
    );
    expect(msgs('sequence T\nB position: -50\nA -> B')[0]).toMatch(
      /placed first/
    );
  });

  it('stays quiet on well-formed blocks', () => {
    const src = [
      'sequence T',
      'B position: -1',
      'loop retry',
      '  if ok',
      '    A -> B',
      '  else if slow',
      '    A -> C',
      '  else',
      '    B -> A',
      'parallel fan-out',
      '  A -> B',
      '  A -> C',
    ].join('\n');
    expect(parseSequenceDgmo(src).diagnostics).toEqual([]);
  });
});
