// cspell:ignore Pandoc cdot infty rightarrow leftarrow leftrightarrow Rightarrow Leftrightarrow uparrow downarrow lnot oplus otimes emptyset ldots varepsilon vartheta varphi qquad
/**
 * `$…$` math in any text, rewritten to plain Unicode before anything parses
 * the source (diagrammo/diagrammo#2527).
 *
 * `$O(10^4)$` becomes `O(10⁴)`, `$x_2 \times y$` becomes `x₂ × y`. The result
 * is ordinary text, so every chart type — labels, notes, descriptions, titles —
 * measures, wraps, exports and rasterises it with no renderer change.
 *
 * It is NOT LaTeX. A span holding anything with no plain-text form (`\frac`,
 * a `q` superscript, a glyph the bundled Inter lacks) is left exactly as typed
 * and warned about, never half-converted.
 *
 * A span is recognised by the Pandoc rule, so money is not math:
 * - the opening `$` is not followed by a space, and the closing `$` is not
 *   preceded by one;
 * - the closing `$` is not followed by a digit (`$5 to $10` is not a span);
 * - `$$`, and a `$` escaped as `\$`, never delimit;
 * - one line only;
 * - the span holds a math token — `^`, `_` or a `\command` — or is a bare
 *   one- or two-character variable (`$v$`). `$PATH:$` is left alone.
 * `//` comment lines are not touched.
 *
 * Line numbers are preserved: no newline is ever added or removed. Columns
 * after a rewritten span on the same line move left.
 *
 * 🔴 Every character in the tables below must be in the bundled font, or a PNG
 * on a machine without a fallback font draws nothing. `tests/math-text.test.ts`
 * checks each against `fonts/coverage.json`.
 */
import { makeDgmoError, type DgmoError } from './diagnostics';

export const MATH_UNSUPPORTED = 'W_MATH_UNSUPPORTED';

/** `^x` → superscript. Inter lacks capital and most Greek superscripts. */
export const SUPERSCRIPT: Readonly<Record<string, string>> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  a: 'ᵃ',
  b: 'ᵇ',
  c: 'ᶜ',
  d: 'ᵈ',
  e: 'ᵉ',
  f: 'ᶠ',
  g: 'ᵍ',
  h: 'ʰ',
  i: 'ⁱ',
  j: 'ʲ',
  k: 'ᵏ',
  l: 'ˡ',
  m: 'ᵐ',
  n: 'ⁿ',
  o: 'ᵒ',
  p: 'ᵖ',
  r: 'ʳ',
  s: 'ˢ',
  t: 'ᵗ',
  u: 'ᵘ',
  v: 'ᵛ',
  w: 'ʷ',
  x: 'ˣ',
  y: 'ʸ',
  z: 'ᶻ',
  θ: 'ᶿ',
  ' ': ' ',
};

/** `_x` → subscript. */
export const SUBSCRIPT: Readonly<Record<string, string>> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
  ' ': ' ',
};

/** `\name` → text. Names are LaTeX's own. */
export const COMMANDS: Readonly<Record<string, string>> = {
  // operators and relations
  times: '×',
  cdot: '·',
  div: '÷',
  pm: '±',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  approx: '≈',
  sim: '~',
  infty: '∞',
  sum: '∑',
  prod: '∏',
  int: '∫',
  partial: '∂',
  sqrt: '√',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  gets: '←',
  leftrightarrow: '↔',
  Rightarrow: '⇒',
  implies: '⇒',
  Leftrightarrow: '⇔',
  iff: '⇔',
  uparrow: '↑',
  downarrow: '↓',
  neg: '¬',
  lnot: '¬',
  oplus: '⊕',
  otimes: '⊗',
  emptyset: '∅',
  circ: '°',
  degree: '°',
  prime: '′',
  ldots: '…',
  dots: '…',
  // lowercase Greek
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ϵ',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  vartheta: 'ϑ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'ϕ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  // uppercase Greek that differs from Latin
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  // upright function names
  log: 'log',
  ln: 'ln',
  exp: 'exp',
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  min: 'min',
  max: 'max',
  lim: 'lim',
  // spacing
  quad: '  ',
  qquad: '    ',
};

/** Commands set with a space each side, whatever was typed around them. */
const SPACED = new Set([
  '×',
  '·',
  '÷',
  '±',
  '≤',
  '≥',
  '≠',
  '≈',
  '~',
  '→',
  '←',
  '↔',
  '⇒',
  '⇔',
]);

/** One-character escapes: `\,` `\{` and the like. */
const SYMBOL_ESCAPES: Readonly<Record<string, string>> = {
  ',': ' ',
  ';': ' ',
  ':': ' ',
  ' ': ' ',
  '!': '',
  '{': '{',
  '}': '}',
  '%': '%',
  '&': '&',
  '#': '#',
  _: '_',
  $: '$',
};

/** Why a span could not be rewritten, phrased for the warning. */
class Unsupported extends Error {}

/** A `$` at `i` that is real, not `\$`. */
function isDelimiter(line: string, i: number): boolean {
  if (line[i] !== '$') return false;
  let backslashes = 0;
  for (let k = i - 1; k >= 0 && line[k] === '\\'; k--) backslashes++;
  return backslashes % 2 === 0;
}

/** The spans of one line, as `[open, close]` indexes of their `$`. */
function findSpans(line: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let i = 0;
  while (i < line.length) {
    if (!isDelimiter(line, i) || line[i + 1] === '$' || line[i - 1] === '$') {
      i++;
      continue;
    }
    const first = line[i + 1];
    if (first === undefined || /\s/.test(first)) {
      i++;
      continue;
    }
    let close = -1;
    for (let j = i + 2; j < line.length; j++) {
      if (!isDelimiter(line, j)) continue;
      if (line[j + 1] === '$') break; // `$$` ends any hope of a span
      if (/\s/.test(line[j - 1]!)) continue;
      if (/\d/.test(line[j + 1] ?? '')) continue;
      close = j;
      break;
    }
    if (close === -1) {
      i++;
      continue;
    }
    const body = line.slice(i + 1, close);
    // A math token, or a bare one- or two-character variable: `$v$`, `$x1$`.
    if (
      /[\^_]|\\[A-Za-z,;:! {}]/.test(body) ||
      /^[A-Za-z][A-Za-z0-9]?$/.test(body)
    ) {
      spans.push([i, close]);
    }
    i = close + 1;
  }
  return spans;
}

/** Reads `{…}` (nesting allowed) or one unit starting at `i`. */
function readArgument(body: string, i: number): { text: string; end: number } {
  if (body[i] === '{') {
    let depth = 0;
    for (let j = i; j < body.length; j++) {
      if (body[j] === '{') depth++;
      else if (body[j] === '}' && --depth === 0) {
        return { text: body.slice(i + 1, j), end: j + 1 };
      }
    }
    throw new Unsupported('an unclosed `{`');
  }
  if (body[i] === '\\') {
    const name = /^\\([A-Za-z]+)/.exec(body.slice(i));
    if (name) return { text: name[0], end: i + name[0].length };
    return { text: body.slice(i, i + 2), end: i + 2 };
  }
  const ch = body[i];
  if (ch === undefined)
    throw new Unsupported('a `^` or `_` with nothing after it');
  return { text: ch, end: i + 1 };
}

/** Rewrites a span body; throws `Unsupported` on the first thing it cannot. */
export function convertMath(body: string): string {
  let out = '';
  let i = 0;
  while (i < body.length) {
    const ch = body[i]!;
    if (ch === '^' || ch === '_') {
      const arg = readArgument(body, i + 1);
      const table = ch === '^' ? SUPERSCRIPT : SUBSCRIPT;
      const inner = convertMath(arg.text);
      if (ch === '^' && (inner === '°' || inner === '′' || inner === '′′')) {
        out += inner; // `^\circ`, `^\prime` are already raised
      } else {
        for (const c of inner) {
          const mapped = table[c];
          if (mapped === undefined) {
            throw new Unsupported(
              `\`${c}\` has no ${ch === '^' ? 'superscript' : 'subscript'} form`
            );
          }
          out += mapped;
        }
      }
      i = arg.end;
    } else if (ch === '\\') {
      const name = /^\\([A-Za-z]+)/.exec(body.slice(i));
      if (name) {
        const mapped = COMMANDS[name[1]!];
        if (mapped === undefined) {
          throw new Unsupported(`\`\\${name[1]}\` has no plain-text form`);
        }
        i += name[0].length;
        if (SPACED.has(mapped)) {
          // An operator, relation or arrow: one space each side, as LaTeX sets it.
          out = out.replace(/ +$/, '');
          if (out !== '' && !out.endsWith('(')) out += ' ';
          out += mapped;
          while (body[i] === ' ') i++;
          if (i < body.length && body[i] !== ')') out += ' ';
        } else {
          out += mapped;
          // A space after a symbol ends the command name and is not text:
          // `\Delta x` is `Δx`, `\sqrt n` is `√n`. A word keeps it: `\log n`.
          if (body[i] === ' ' && !/^[a-z ]+$/.test(mapped) && mapped !== '…') {
            i++;
          }
        }
      } else {
        const sym = body[i + 1] ?? '';
        const mapped = SYMBOL_ESCAPES[sym];
        if (mapped === undefined) {
          throw new Unsupported(`\`\\${sym}\` has no plain-text form`);
        }
        out += mapped;
        i += 2;
      }
    } else if (ch === '{' || ch === '}') {
      i++; // grouping only
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

export interface MathRewrite {
  content: string;
  diagnostics: DgmoError[];
}

/** The first line that is not blank or a comment declares a `qr` chart. */
const QR_SOURCE_RE = /^(?:[^\S\n]*(?:\/\/[^\n]*)?\n)*[^\S\n]*qr(?:\s|$)/i;

/**
 * Rewrites every `$…$` span in `content`. A file with no `$` comes back the
 * same string with no diagnostics. Running it twice is the same as once.
 *
 * A `qr` chart comes back untouched: a scanner reads its text exactly, so a
 * rewritten Wi-Fi password would draw a code that looks right and fails.
 */
export function rewriteMathText(content: string): MathRewrite {
  if (!content.includes('$') || QR_SOURCE_RE.test(content))
    return { content, diagnostics: [] };
  const diagnostics: DgmoError[] = [];
  const lines = content.split('\n');
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]!;
    if (!line.includes('$') || /^\s*\/\//.test(line)) continue;
    const spans = findSpans(line);
    if (spans.length === 0) continue;
    let out = '';
    let last = 0;
    for (const [open, close] of spans) {
      out += line.slice(last, open);
      const body = line.slice(open + 1, close);
      try {
        out += convertMath(body);
      } catch (err) {
        if (!(err instanceof Unsupported)) throw err;
        out += line.slice(open, close + 1);
        const warning = makeDgmoError(
          n + 1,
          `"$${body}$" is drawn as typed — ${err.message}. Math here is plain text: superscripts, subscripts and symbols only.`,
          'warning',
          MATH_UNSUPPORTED
        );
        warning.column = open + 1;
        diagnostics.push(warning);
      }
      last = close + 1;
    }
    lines[n] = out + line.slice(last);
  }
  return { content: lines.join('\n'), diagnostics };
}
