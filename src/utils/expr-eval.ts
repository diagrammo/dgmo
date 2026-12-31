import { ownValue } from './own-key';
// ============================================================
// Math expression evaluator for `function` charts.
// Supports: +, -, *, /, ^, unary -, parens, sin, cos, tan,
// log (base 10), ln, exp, sqrt, abs, and constants pi, e.
//
// Hand-written recursive-descent parser — deliberately does NOT
// use `new Function`/`eval`, so the bundle stays statically
// analyzable (Obsidian scorecard, web-editor CSP, etc.).
//
// Returns NaN for invalid / non-finite results (callers break
// the path there).
// ============================================================

type Fn1 = (n: number) => number;

const FUNCS: Record<string, Fn1> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  sqrt: Math.sqrt,
  abs: Math.abs,
};

type Token =
  { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = expr.length;
  // charAt returns '' past the end, so indexing never yields undefined.
  while (i < n) {
    const c = expr.charAt(i);
    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }
    if ((c >= '0' && c <= '9') || c === '.') {
      let j = i + 1;
      while (/[0-9.]/.test(expr.charAt(j))) j++;
      // optional scientific exponent: 1e3, 2.5E-4
      const exp = expr.charAt(j);
      if (exp === 'e' || exp === 'E') {
        let k = j + 1;
        const sign = expr.charAt(k);
        if (sign === '+' || sign === '-') k++;
        if (/[0-9]/.test(expr.charAt(k))) {
          while (/[0-9]/.test(expr.charAt(k))) k++;
          j = k;
        }
      }
      const num = Number(expr.slice(i, j));
      if (!isFinite(num)) throw new Error('bad number');
      tokens.push({ t: 'num', v: num });
      i = j;
      continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      let j = i + 1;
      while (/[a-zA-Z0-9]/.test(expr.charAt(j))) j++;
      tokens.push({ t: 'id', v: expr.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if ('+-*/^()'.includes(c)) {
      tokens.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`unexpected char: ${c}`);
  }
  return tokens;
}

// A function chart evaluates each expression at every sample, twice (the
// overflow check, then the renderer), so an expression is lexed once and its
// tokens reused (#3525). `null` records an expression that does not lex. The
// cache is bounded: an editor re-renders on every keystroke, each a new string.
const TOKEN_CACHE_MAX = 64;
const TOKEN_CACHE = new Map<string, readonly Token[] | null>();

function tokensOf(expr: string): readonly Token[] | null {
  const hit = TOKEN_CACHE.get(expr);
  if (hit !== undefined) return hit;
  let tokens: readonly Token[] | null;
  try {
    tokens = tokenize(expr);
  } catch {
    tokens = null;
  }
  if (TOKEN_CACHE.size >= TOKEN_CACHE_MAX) {
    const oldest = TOKEN_CACHE.keys().next().value;
    if (oldest !== undefined) TOKEN_CACHE.delete(oldest);
  }
  TOKEN_CACHE.set(expr, tokens);
  return tokens;
}

// Recursive-descent parser/evaluator over the token stream.
class Parser {
  private pos = 0;
  constructor(
    private readonly tokens: readonly Token[],
    private x: number
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private eatOp(v: string): void {
    const tk = this.peek();
    if (tk?.t !== 'op' || tk.v !== v) throw new Error(`expected ${v}`);
    this.pos++;
  }

  evaluate(): number {
    const value = this.parseExpr();
    if (this.pos !== this.tokens.length) throw new Error('trailing input');
    return value;
  }

  // expr = term (('+' | '-') term)*
  private parseExpr(): number {
    let value = this.parseTerm();
    for (;;) {
      const tk = this.peek();
      if (tk?.t === 'op' && (tk.v === '+' || tk.v === '-')) {
        this.pos++;
        const rhs = this.parseTerm();
        value = tk.v === '+' ? value + rhs : value - rhs;
      } else break;
    }
    return value;
  }

  // term = factor (('*' | '/') factor)*
  private parseTerm(): number {
    let value = this.parseFactor();
    for (;;) {
      const tk = this.peek();
      if (tk?.t === 'op' && (tk.v === '*' || tk.v === '/')) {
        this.pos++;
        const rhs = this.parseFactor();
        value = tk.v === '*' ? value * rhs : value / rhs;
      } else break;
    }
    return value;
  }

  // factor = ('+' | '-') factor | power
  private parseFactor(): number {
    const tk = this.peek();
    if (tk?.t === 'op' && (tk.v === '+' || tk.v === '-')) {
      this.pos++;
      const operand = this.parseFactor();
      return tk.v === '-' ? -operand : operand;
    }
    return this.parsePower();
  }

  // power = primary ('^' factor)?  — right-associative
  private parsePower(): number {
    const base = this.parsePrimary();
    const tk = this.peek();
    if (tk?.t === 'op' && tk.v === '^') {
      this.pos++;
      const exponent = this.parseFactor();
      return base ** exponent;
    }
    return base;
  }

  // primary = number | const | 'x' | func '(' expr ')' | '(' expr ')'
  private parsePrimary(): number {
    const tk = this.peek();
    if (!tk) throw new Error('unexpected end');
    if (tk.t === 'num') {
      this.pos++;
      return tk.v;
    }
    if (tk.t === 'op' && tk.v === '(') {
      this.pos++;
      const value = this.parseExpr();
      this.eatOp(')');
      return value;
    }
    if (tk.t === 'id') {
      this.pos++;
      if (tk.v === 'x') return this.x;
      if (tk.v === 'pi') return Math.PI;
      if (tk.v === 'e') return Math.E;
      const fn = ownValue(FUNCS, tk.v);
      if (fn) {
        this.eatOp('(');
        const arg = this.parseExpr();
        this.eatOp(')');
        return fn(arg);
      }
      throw new Error(`unknown identifier: ${tk.v}`);
    }
    throw new Error('unexpected token');
  }
}

export function evaluateExpression(expr: string, x: number): number {
  const result = evaluateExpressionRaw(expr, x);
  return isFinite(result) ? result : NaN;
}

/**
 * Like `evaluateExpression`, but an overflow stays ±Infinity instead of
 * NaN, so the overflow check (#2437) can tell it from a domain gap.
 */
export function evaluateExpressionRaw(expr: string, x: number): number {
  const tokens = tokensOf(expr);
  if (!tokens) return NaN;
  try {
    const result = new Parser(tokens, x).evaluate();
    return typeof result === 'number' ? result : NaN;
  } catch {
    return NaN;
  }
}
