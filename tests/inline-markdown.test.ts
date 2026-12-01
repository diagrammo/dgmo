import { describe, it, expect } from 'vitest';
import {
  parseInlineMarkdown,
  stripInlineMarkdown,
  truncateBareUrl,
} from '../src/utils/inline-markdown';
import { measureGrowth } from './perf-helpers';

describe('parseInlineMarkdown', () => {
  it('returns plain text as a single span', () => {
    expect(parseInlineMarkdown('hello world')).toEqual([
      { text: 'hello world' },
    ]);
  });

  it('returns empty array for empty string', () => {
    expect(parseInlineMarkdown('')).toEqual([]);
  });

  it('parses **bold** (asterisks)', () => {
    expect(parseInlineMarkdown('**bold**')).toEqual([
      { text: 'bold', bold: true },
    ]);
  });

  it('parses __bold__ (underscores)', () => {
    expect(parseInlineMarkdown('__bold__')).toEqual([
      { text: 'bold', bold: true },
    ]);
  });

  it('parses *italic* (single asterisk)', () => {
    expect(parseInlineMarkdown('*italic*')).toEqual([
      { text: 'italic', italic: true },
    ]);
  });

  it('parses _italic_ (single underscore)', () => {
    expect(parseInlineMarkdown('_italic_')).toEqual([
      { text: 'italic', italic: true },
    ]);
  });

  it('parses `code`', () => {
    expect(parseInlineMarkdown('`code`')).toEqual([
      { text: 'code', code: true },
    ]);
  });

  it('parses [link](url)', () => {
    expect(parseInlineMarkdown('[docs](https://example.com)')).toEqual([
      { text: 'docs', href: 'https://example.com' },
    ]);
  });

  it('parses bare https:// URL', () => {
    expect(parseInlineMarkdown('https://example.com')).toEqual([
      { text: 'https://example.com', href: 'https://example.com' },
    ]);
  });

  it('parses bare www. URL and prepends https://', () => {
    expect(parseInlineMarkdown('www.example.com')).toEqual([
      { text: 'www.example.com', href: 'https://www.example.com' },
    ]);
  });

  it('handles mixed formatting', () => {
    const spans = parseInlineMarkdown('Use **bold** and *italic* and `code`');
    expect(spans).toEqual([
      { text: 'Use ' },
      { text: 'bold', bold: true },
      { text: ' and ' },
      { text: 'italic', italic: true },
      { text: ' and ' },
      { text: 'code', code: true },
    ]);
  });

  it('handles text with inline URL', () => {
    const spans = parseInlineMarkdown('visit https://example.com today');
    expect(spans).toEqual([
      { text: 'visit ' },
      { text: 'https://example.com', href: 'https://example.com' },
      { text: ' today' },
    ]);
  });

  it('handles bold alongside a link', () => {
    const spans = parseInlineMarkdown('**important** [link](http://x.com)');
    expect(spans).toEqual([
      { text: 'important', bold: true },
      { text: ' ' },
      { text: 'link', href: 'http://x.com' },
    ]);
  });

  it('keeps a [ that opens no link as text (#1557)', () => {
    expect(parseInlineMarkdown('a [b c')).toEqual([
      { text: 'a ' },
      { text: '[' },
      { text: 'b c' },
    ]);
    expect(parseInlineMarkdown('[optional]')).toEqual([
      { text: '[' },
      { text: 'optional]' },
    ]);
  });

  it('starts a link at the bracket nearest its text (#1557)', () => {
    expect(parseInlineMarkdown('see [a [b](http://x.com)')).toEqual([
      { text: 'see ' },
      { text: '[' },
      { text: 'a ' },
      { text: 'b', href: 'http://x.com' },
    ]);
  });

  it('keeps an underscore inside a word as text (#2563)', () => {
    expect(parseInlineMarkdown('Join user_id to order_id')).toEqual([
      { text: 'Join user' },
      { text: '_' },
      { text: 'id to order' },
      { text: '_' },
      { text: 'id' },
    ]);
  });

  it('keeps every underscore of a snake_case name (#2563)', () => {
    for (const line of ['a_b', 'MAX_RETRY_COUNT is 3', 'x_1 and x_2']) {
      const spans = parseInlineMarkdown(line);
      expect(spans.map((s) => s.text).join('')).toBe(line);
      expect(spans.some((s) => s.italic)).toBe(false);
    }
  });

  it('still marks _italic_ beside punctuation', () => {
    expect(parseInlineMarkdown('(_soon_).')).toEqual([
      { text: '(' },
      { text: 'soon', italic: true },
      { text: ').' },
    ]);
  });

  it('keeps one balanced pair of parentheses in a link URL', () => {
    expect(
      parseInlineMarkdown('[Foo](https://en.wikipedia.org/wiki/Foo_(bar))')
    ).toEqual([
      { text: 'Foo', href: 'https://en.wikipedia.org/wiki/Foo_(bar)' },
    ]);
  });
});

// Lazy `.+?` in the link branch scanned the rest of the line again from every
// `[` and every `](`: quadratic for `[`, cubic for `[](` (#1557). Each case is
// sized so the old scan fails in seconds rather than hours.
describe('inline markdown on a line of unmatched link openers', () => {
  // [unit, small and large line length in characters]
  const lines: [string, number, number][] = [
    ['[', 2_000, 20_000],
    // An italic opener with no closer (#2563).
    ['_a ', 2_000, 20_000],
    ['[](', 375, 3_000],
    ['[a](', 375, 3_000],
    ['[a](x(', 375, 3_000],
  ];
  const run: Record<string, (line: string) => unknown> = {
    parseInlineMarkdown,
    stripInlineMarkdown,
  };

  for (const [unit, small, large] of lines) {
    const line = (chars: number) => unit.repeat(Math.ceil(chars / unit.length));
    for (const [name, fn] of Object.entries(run)) {
      it(`${name} grows linearly in a line of ${unit}`, () => {
        // Calibrated, interleaved sampling (diagrammo/diagrammo#1746, #1921).
        const exponent = measureGrowth({
          small,
          large,
          prepare: line,
          run: fn,
          limit: 1.5,
          rounds: 7,
        });
        expect(exponent).toBeLessThan(1.5);
      });
    }
  }

  it('keeps every character of a line of [ as text', () => {
    const spans = parseInlineMarkdown('['.repeat(50));
    expect(spans.map((s) => s.text).join('')).toBe('['.repeat(50));
  });
});

describe('truncateBareUrl', () => {
  it('strips https:// protocol', () => {
    expect(truncateBareUrl('https://example.com')).toBe('example.com');
  });

  it('strips http:// protocol', () => {
    expect(truncateBareUrl('http://example.com')).toBe('example.com');
  });

  it('strips www. prefix', () => {
    expect(truncateBareUrl('https://www.example.com')).toBe('example.com');
  });

  it('keeps short URLs intact', () => {
    expect(truncateBareUrl('https://api.example.com/v2')).toBe(
      'api.example.com/v2'
    );
  });

  it('truncates long URLs with ellipsis', () => {
    const long =
      'https://api.example.com/v2/users/authentication/oauth2/callback';
    const result = truncateBareUrl(long);
    expect(result.length).toBe(35);
    expect(result.endsWith('\u2026')).toBe(true);
  });
});
