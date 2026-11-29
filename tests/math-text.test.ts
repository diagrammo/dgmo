import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMMANDS,
  MATH_UNSUPPORTED,
  SUBSCRIPT,
  SUPERSCRIPT,
  convertMath,
  rewriteMathText,
} from '../src/math-text';
import { parseDgmo } from '../src/dgmo-router';
import { render } from '../src/render';

const rewrite = (s: string) => rewriteMathText(s).content;

describe('rewriteMathText (#2527)', () => {
  it('draws the report as math', () => {
    const report = [
      'mindmap an idea tree',
      '',
      'idea 1 ',
      '  with some math $O(10^4)$',
      '',
      'idea 3',
      '  order $2^2$',
    ].join('\n');
    expect(rewrite(report)).toBe(
      [
        'mindmap an idea tree',
        '',
        'idea 1 ',
        '  with some math O(10⁴)',
        '',
        'idea 3',
        '  order 2²',
      ].join('\n')
    );
  });

  it('converts groups, subscripts and commands, keeping spaces as typed', () => {
    expect(rewrite('$O(10^6) \\times O(10^9)$')).toBe('O(10⁶) × O(10⁹)');
    expect(rewrite('$x^{n+1}$')).toBe('xⁿ⁺¹');
    expect(rewrite('$\\log_2 n$')).toBe('log₂ n');
    expect(rewrite('$\\alpha \\le \\beta$')).toBe('α ≤ β');
    expect(rewrite('$90^\\circ$')).toBe('90°');
    expect(rewrite('$H_2O$')).toBe('H₂O');
  });

  it('spaces like LaTeX: operators spaced, a space after a symbol dropped', () => {
    expect(rewrite('$a\\times b$')).toBe('a × b');
    expect(rewrite('$\\Delta x$')).toBe('Δx');
    expect(rewrite('$\\sigma \\sqrt n$')).toBe('σ√n');
    expect(rewrite('$\\log n$')).toBe('log n');
    expect(rewrite('$(\\to x)$')).toBe('(→ x)');
  });

  it('takes a bare one- or two-character variable', () => {
    expect(rewrite('speed $v$ and $x1$')).toBe('speed v and x1');
    expect(rewrite('$abc$')).toBe('$abc$');
  });

  it('leaves money alone', () => {
    for (const s of [
      'Budget $5 to $10',
      'cost $5^2 each$3',
      '$ x^2 $',
      'Revenue $2M vs $3M',
    ]) {
      expect(rewrite(s)).toBe(s);
    }
  });

  it('leaves a span with no math token alone', () => {
    expect(rewrite('echo $PATH:$HOME')).toBe('echo $PATH:$HOME');
  });

  it('never treats $$ or \\$ as a delimiter', () => {
    expect(rewrite('$$x^2$$')).toBe('$$x^2$$');
    expect(rewrite('\\$x^2$')).toBe('\\$x^2$');
  });

  it('skips comment lines', () => {
    expect(rewrite('// $x^2$')).toBe('// $x^2$');
  });

  it('leaves an unsupported span as typed and warns on its line', () => {
    const { content, diagnostics } = rewriteMathText(
      'mindmap A\n\nHalf $\\frac{1}{2}$ and $x^q$'
    );
    expect(content).toBe('mindmap A\n\nHalf $\\frac{1}{2}$ and $x^q$');
    expect(diagnostics).toHaveLength(2);
    expect(diagnostics.every((d) => d.code === MATH_UNSUPPORTED)).toBe(true);
    expect(diagnostics.map((d) => d.line)).toEqual([3, 3]);
    expect(diagnostics[0]!.message).toContain('\\frac');
    expect(diagnostics[1]!.message).toContain('`q` has no superscript form');
  });

  it('is idempotent and returns the same string when there is no $', () => {
    const s = 'flowchart\n[A] -> [B]';
    expect(rewriteMathText(s).content).toBe(s);
    const once = rewrite('$x^2$ and $\\pi r^2$');
    expect(rewrite(once)).toBe(once);
  });

  it('keeps every line number', () => {
    const s = 'a $x^2$\nb\n$y_1$ c\n';
    expect(rewrite(s).split('\n')).toHaveLength(s.split('\n').length);
  });

  it('convertMath throws on an unclosed group', () => {
    expect(() => convertMath('x^{2')).toThrow();
  });
});

describe('every output character is in the bundled font', () => {
  // `pretest` runs `pnpm fonts`, which writes this file.
  const path = join(__dirname, '..', 'fonts', 'coverage.json');
  it('coverage.json exists', () => {
    expect(existsSync(path)).toBe(true);
  });
  const ranges = existsSync(path)
    ? (
        JSON.parse(readFileSync(path, 'utf-8')) as {
          ranges: [number, number][];
        }
      ).ranges
    : [];
  const covered = (cp: number) => ranges.some(([a, b]) => cp >= a && cp <= b);
  for (const [name, table] of Object.entries({
    SUPERSCRIPT,
    SUBSCRIPT,
    COMMANDS,
  })) {
    it(name, () => {
      const missing = Object.values(table)
        .join('')
        .split('')
        .filter((c) => c.trim() !== '' && !covered(c.codePointAt(0)!));
      expect(missing).toEqual([]);
    });
  }
});

describe('reaches every surface', () => {
  it('parseDgmo carries the warning', () => {
    const { diagnostics } = parseDgmo('mindmap A\n\nHalf $\\frac{1}{2}$');
    expect(diagnostics.some((d) => d.code === MATH_UNSUPPORTED)).toBe(true);
  });

  it('render() draws the converted text in labels and notes', async () => {
    const { svg } = await render('mindmap A\n\nIdea\n  order $O(10^4)$');
    expect(svg).toContain('O(10⁴)');
    expect(svg).not.toContain('10^4');
  });
});
