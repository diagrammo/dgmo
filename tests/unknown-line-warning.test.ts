// Typos in a chart's own keywords warn with a line and a did-you-mean
// (diagrammo/diagrammo#2503). Each chart case has a guard: a valid file of
// the same type stays silent, because a false warning on a real name is
// worse than a missed typo.

import { describe, expect, it } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { unknownLineWarning } from '../src/utils/parsing';

const NEW_CODES = new Set([
  'W_UNKNOWN_DIRECTIVE',
  'W_DIRECTIVE_AFTER_CONTENT',
  'E_UNCLOSED_BRACKET',
  'E_UNRECOGNIZED_LINE',
]);

const lines = (src: string) =>
  parseDgmo(src).diagnostics.map((d) => ({
    line: d.line,
    code: d.code,
    message: d.message,
  }));

/** Diagnostics this issue added: the four codes, plus the uncoded wordcloud
 *  and tech-radar did-you-means. */
const typoWarnings = (src: string) =>
  lines(src).filter(
    (d) =>
      (d.code !== undefined && NEW_CODES.has(d.code)) ||
      /Did you mean|^max must|^Unknown rotate/.test(d.message)
  );

describe('unknownLineWarning', () => {
  const known = ['direction-lr', 'direction-tb', 'active-tag', 'hide'];

  it('suggests the nearest keyword in the settings region', () => {
    const w = unknownLineWarning('direction-xx', 4, known, {
      directiveRegion: true,
    });
    expect(w?.line).toBe(4);
    expect(w?.code).toBe('W_UNKNOWN_DIRECTIVE');
    expect(w?.message).toContain("Did you mean 'direction-lr'?");
  });

  it('is silent when nothing is near', () => {
    expect(
      unknownLineWarning('alice', 2, known, { directiveRegion: true })
    ).toBeNull();
  });

  it('is silent for a keyword spelled right', () => {
    expect(
      unknownLineWarning('hide x', 2, known, { directiveRegion: true })
    ).toBeNull();
  });

  it('is silent for a capitalised word, which is a name', () => {
    expect(
      unknownLineWarning('Direction Lead', 2, known, { directiveRegion: true })
    ).toBeNull();
  });

  it('past the settings region, needs a hyphenated word of 5+ letters', () => {
    expect(
      unknownLineWarning('hid', 9, known, { directiveRegion: false })
    ).toBeNull();
    expect(
      unknownLineWarning('active-tg Rank', 9, known, {
        directiveRegion: false,
      })?.message
    ).toContain("Did you mean 'active-tag'?");
  });
});

describe('org', () => {
  it('warns on a misspelled setting, a late setting and an unclosed [', () => {
    // The misspelt option is lifted (#3419), so it is not content: the
    // late setting comes after a real node.
    const src = 'org\ndirection-xx\nAlice\n  [Unclosed\nactive-tag Nope\nBob\n';
    const w = typoWarnings(src);
    expect(w).toEqual([
      expect.objectContaining({ line: 2, code: 'W_UNKNOWN_DIRECTIVE' }),
      expect.objectContaining({ line: 4, code: 'E_UNCLOSED_BRACKET' }),
      expect.objectContaining({ line: 5, code: 'W_DIRECTIVE_AFTER_CONTENT' }),
    ]);
    expect(w[0]!.message).toContain("Did you mean 'direction-");
  });

  it('is silent for people whose names sit near a keyword', () => {
    expect(typoWarnings('org\nRob\nBobby\nDirection Lead\n  Ann\n')).toEqual(
      []
    );
  });
});

describe('class', () => {
  it('warns on a misspelled modifier and a misspelled extends', () => {
    const w = typoWarnings('class\nAnimal [interfce]\nB extend A\n');
    expect(w.map((d) => [d.line, d.code])).toEqual([
      [2, 'W_UNKNOWN_DIRECTIVE'],
      [3, 'W_UNKNOWN_DIRECTIVE'],
    ]);
    expect(w[0]!.message).toContain("'interface Animal'");
    expect(w[1]!.message).toContain("'extends'");
  });

  it('is silent on a valid class file', () => {
    expect(
      typoWarnings(
        'class\ninterface Pet\nabstract Animal\nDog extends Animal implements Pet\nOrder Item\n'
      )
    ).toEqual([]);
  });
});

describe('sankey', () => {
  it('errors on a wrong arrow instead of dropping the link', () => {
    // #3423: E_UNSUPPORTED_ARROW at the router.
    const w = lines('sankey\nA -> B 10\nB => C 10\n');
    expect(w).toEqual([
      expect.objectContaining({ line: 3, code: 'E_UNSUPPORTED_ARROW' }),
    ]);
    expect(w[0]!.message).toContain("Use '->' or '--'.");
  });

  it('is silent on a valid sankey', () => {
    expect(typoWarnings('sankey\nA -> B 10\nB -- C 5\nC -> D 3 red\n')).toEqual(
      []
    );
  });
});

describe('family', () => {
  it('warns on a misspelled directive', () => {
    const w = typoWarnings('family\ngeneratons 3\nBob\n');
    expect(w).toEqual([
      expect.objectContaining({ line: 2, code: 'W_UNKNOWN_DIRECTIVE' }),
    ]);
    expect(w[0]!.message).toContain("'generations'");
  });

  it('is silent on a valid family file', () => {
    expect(typoWarnings('family\ngenerations\nBob\nAlice\n')).toEqual([]);
  });
});

describe('wordcloud', () => {
  it('warns on an out-of-range max and an unknown rotate', () => {
    const w = typoWarnings(
      'wordcloud\nmax 0\nrotate sideways\nhello 5\nworld 3\n'
    );
    expect(w.map((d) => d.line)).toEqual([2, 3]);
    expect(w[0]!.message).toContain('max must be a whole number above 0');
    expect(w[1]!.message).toContain("'none', 'mixed' or 'angled'");
  });

  it('is silent on valid values', () => {
    expect(typoWarnings('wordcloud\nmax 20\nrotate angled\nhello 5\n')).toEqual(
      []
    );
  });
});

describe('state', () => {
  it('reads an arrow-shaped orphan as a typo', () => {
    // `=>` is E_UNSUPPORTED_ARROW since #3423.
    const w = lines('state\nIdle -> Active\n=>\n-x-\n');
    expect(w.map((d) => [d.line, d.code])).toEqual([
      [3, 'E_UNSUPPORTED_ARROW'],
      [4, 'E_UNRECOGNIZED_LINE'],
    ]);
    expect(w[1]!.message).toContain("'A -> B'");
  });

  it('keeps the not-connected warning for a real orphan state', () => {
    const all = lines('state\nIdle -> Active\nOrphan\n');
    expect(all.map((d) => d.message)).toEqual([
      'State "Orphan" is not connected to any other state',
    ]);
  });
});

describe('tech-radar', () => {
  it('adds a did-you-mean to an unrecognized keyword line', () => {
    const w = typoWarnings(
      'tech-radar\nrings\n  Adopt\nring Adopt\nquadrent Tools\n'
    );
    expect(w.map((d) => d.line)).toEqual([4, 5]);
    expect(w[0]!.message).toContain("Did you mean 'rings'?");
    expect(w[1]!.message).toContain("Did you mean 'quadrant'?");
  });

  it('warns at a misspelled rings line, not only with the global error', () => {
    const w = typoWarnings('tech-radar\nrigns\n  Adopt\n');
    expect(w).toEqual([expect.objectContaining({ line: 2 })]);
    expect(w[0]!.message).toContain("Did you mean 'rings'?");
  });
});

describe('version-control', () => {
  const base =
    'version-control\n\nmain\n  Initial commit\n\nfeature from main\n  Work\n\nmain\n';

  it('warns on a misspelled verb whose target is a branch', () => {
    const w = typoWarnings(`${base}  mrege feature\n  chery-pick Work\n`);
    expect(w.map((d) => [d.line, d.code])).toEqual([
      [10, 'W_UNKNOWN_DIRECTIVE'],
      [11, 'W_UNKNOWN_DIRECTIVE'],
    ]);
    expect(w[0]!.message).toContain("'merge'");
    expect(w[1]!.message).toContain("'cherry-pick'");
  });

  it('is silent on free-text commit messages', () => {
    expect(
      typoWarnings(`${base}  merge feature\n  more tests\n  fix main\n`)
    ).toEqual([]);
  });
});
