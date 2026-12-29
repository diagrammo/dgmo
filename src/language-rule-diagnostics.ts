// cspell:ignore frobnicate nfrobnicate descripton uncoded -- the probe lines and typos the examples show
// ============================================================
// The one rule for an unknown or malformed line (#3418)
// ============================================================
//
// DGMO 1.0 gives the same mistake the same outcome on every chart type: the
// same severity, the same code, the same wording. Spec §26.9 states the rule;
// decision #67 in the decisions log records why each severity was chosen.
//
// `LANGUAGE_RULE` is the table `tests/language-conformance.test.ts` drives
// over every registered chart type. A parser conforms when the construct's
// probe gives exactly this code at this severity and nothing else new.
// Parsers that do not conform yet are listed in that test's
// KNOWN_NONCONFORMING table; rows #3419–#3425 convert them.
//
// The codes below are NEW. Each replaces an older code the follow-up row
// retires:
//   E_UNRECOGNIZED_LINE   ← W_UNRECOGNIZED_LINE and the uncoded
//                           "Unexpected line" / "Unrecognized line" texts (#3420)
//   W_UNKNOWN_METADATA_KEY ← the uncoded "Unknown metadata key" texts,
//                           W_FAMILY_UNKNOWN_KEY, W_WHITEBOARD_UNKNOWN_KEY (#3421)
//   W_INVALID_COLOR       ← E_INVALID_COLOR, the "Unknown color" and "not a
//                           valid DGMO color" texts and the bracketed-colour
//                           warning (#3422)
//   E_UNSUPPORTED_ARROW   ← the per-parser bidirectional texts (#3423)
//   E_UNCLOSED_BRACKET    ← W_UNCLOSED_BRACKET, block's uncoded text and
//                           wireframe's auto-close warning (#3424)
//   E_UNDECLARED_TARGET   ← c4's and gantt's "not found" warnings, the
//                           sitemap, cycle and pert error texts,
//                           E_SWIMLANE_UNKNOWN_NODE, E_OWNERSHIP_UNKNOWN_ENTITY
//                           (#3428)
//   E_INVALID_DEPENDENCY  ← PERT's uncoded "Invalid edge label" text, and
//                           gantt's silent drop of the same label (#3447)
// W_UNKNOWN_DIRECTIVE (#3419) and W_DIRECTIVE_AFTER_CONTENT (#3425) keep
// their codes and live in diagnostics.ts.
// E_TAG_DECLARED_AFTER_CONTENT (#3427) is older than the rule and lives in
// diagnostics-registry.ts.

import type { DiagnosticSpec, DgmoError, DgmoSeverity } from './diagnostics';
import { closestCandidate, emit } from './diagnostics';
import { RECOGNIZED_COLOR_NAMES } from './color-names';

const text = (v: unknown, fallback: string): string =>
  typeof v === 'string' && v.length > 0 ? v : fallback;

/** `Did you mean 'x'?` when a near keyword exists, else nothing. */
const didYouMean = (v: unknown): string =>
  typeof v === 'string' && v.length > 0 ? ` Did you mean '${v}'?` : '';

/** A `#` line is content, not a comment (§1.2): say what a comment is. */
const hashComment = (v: unknown): string =>
  typeof v === 'string' && v.startsWith('#')
    ? ' DGMO comments start with `//`.'
    : '';

export const UNRECOGNIZED_LINE_ERROR_DX: DiagnosticSpec = {
  code: 'E_UNRECOGNIZED_LINE',
  severity: 'error',
  chartType: null,
  title: 'Line not understood',
  message: (p) =>
    `Line not understood: "${text(p.text, 'frobnicate')}".` +
    (typeof p.expected === 'string' && p.expected ? ` ${p.expected}` : '') +
    didYouMean(p.suggestion) +
    hashComment(p.text),
  hint: "Correct the line or delete it. The chart type's guide shows the lines it reads.",
  example: 'gantt Plan\nstart-date 2026-01-05\nfrobnicate\nBuild 5d',
};

export const UNKNOWN_METADATA_KEY_DX: DiagnosticSpec = {
  code: 'W_UNKNOWN_METADATA_KEY',
  severity: 'warning',
  chartType: null,
  title: 'Unknown metadata key',
  message: (p) =>
    `Unknown metadata key "${text(p.key, 'descripton')}"` +
    (typeof p.name === 'string' && p.name
      ? `, so it stays in the name "${p.name}".`
      : '.') +
    didYouMean(p.suggestion ?? (p.key === undefined ? 'description' : '')),
  hint: 'Correct the key, or declare a tag group for it. Section 1.4 of the language reference lists the reserved keys. To keep a colon in a name, quote the name.',
  example: 'org\nAlice\n  descripton: Founder',
};

const INVALID_COLOR_WARNING_DX: DiagnosticSpec = {
  code: 'W_INVALID_COLOR',
  severity: 'warning',
  chartType: null,
  title: 'Not a DGMO colour',
  message: (p) =>
    typeof p.bare === 'string' && p.bare
      ? `"${text(p.token, 'Done(green)')}" puts its colour in brackets. Parentheses never mean colour in DGMO, so the brackets stay in the name. Write "${p.bare}".`
      : `"${text(p.token, 'crimson')}" is not a DGMO colour, so ` +
        (p.inName ? 'it stays in the name and ' : '') +
        `the element keeps its default colour. Use one of: ${RECOGNIZED_COLOR_NAMES.join(', ')}.` +
        (typeof p.nearest === 'string' && p.nearest
          ? ` Nearest: ${p.nearest}.`
          : ''),
  hint: 'Use one of the 11 named colours, after the name with a space (`Scout red`). Hex, rgb(), hsl(), CSS colour names and brackets are not colour syntax.',
  example: 'cycle\nScout crimson\nBoard',
};

const UNSUPPORTED_ARROW_DX: DiagnosticSpec = {
  code: 'E_UNSUPPORTED_ARROW',
  severity: 'error',
  chartType: null,
  title: 'Arrow not supported here',
  message: (p) =>
    `"${text(p.token, '=>')}" is not an arrow in ${text(p.chart, 'this chart type')}. Use ${text(p.allowed, "'->'")}.` +
    (typeof p.fix === 'string' && p.fix ? ` ${p.fix}` : ''),
  hint: 'Write the edge with an arrow this chart type reads; the language reference lists them per chart type under "Arrows each chart type reads". To keep the characters in a name, quote the name.',
  example: 'boxes-and-lines\nA\nB\nA => B',
};

const UNCLOSED_BRACKET_ERROR_DX: DiagnosticSpec = {
  code: 'E_UNCLOSED_BRACKET',
  severity: 'error',
  chartType: null,
  title: 'Unclosed bracket',
  message: (p) => `The "[" in "${text(p.text, '[Outer')}" is never closed.`,
  hint: 'Add the closing "]".',
  example: 'kanban\n[Backlog\n  Task',
};

const UNDECLARED_TARGET_ERROR_DX: DiagnosticSpec = {
  code: 'E_UNDECLARED_TARGET',
  severity: 'error',
  chartType: null,
  title: 'Arrow to a name that is not declared',
  message: (p) =>
    `No ${text(p.kind, 'page')} named "${text(p.name, 'Checkout')}" is declared, so the arrow is not drawn.` +
    didYouMean(p.suggestion) +
    (typeof p.fix === 'string' && p.fix ? ` ${p.fix}` : ''),
  hint: 'On this chart type an arrow points at something declared elsewhere in the file. Check the spelling, or declare it. Section 1.7 of the language reference lists the chart types where an arrow creates its target instead.',
  example: 'sitemap\nHome\n  -buy-> Checkout',
};

const DUPLICATE_NAME_ERROR_DX: DiagnosticSpec = {
  code: 'E_DUPLICATE_NAME',
  severity: 'error',
  chartType: null,
  title: 'Name declared twice',
  message: (p) =>
    `The ${text(p.kind, 'page')} "${text(p.name, 'checkout')}" is declared twice (first on line ${text(p.firstLine, '3')}).` +
    (typeof p.fix === 'string' && p.fix ? ` ${p.fix}` : ''),
  hint: 'On this chart type a name is declared once, because arrows find it by name. Rename one, or delete the second declaration and put its metadata and arrows under the first. Names match ignoring case and spacing.',
  example: 'sitemap\nHome\n  Checkout\n  checkout',
};

const FLAT_ARROW_ERROR_DX: DiagnosticSpec = {
  code: 'E_FLAT_ARROW',
  severity: 'error',
  chartType: null,
  title: 'Arrow must be indented under its source',
  message: (p) =>
    `"${text(p.text, 'Home -> Checkout')}" must be indented under its source ${text(p.kind, 'page')}, so the arrow is not drawn.` +
    (typeof p.source === 'string' && p.source && typeof p.arrow === 'string'
      ? ` Write "${p.source}" on its own line and "${p.arrow}" indented below it.`
      : ''),
  hint: 'On this chart type an arrow is written on its own line, indented under the node it leaves. Section 1.7 of the language reference lists the chart types that also read the flat `A -> B` form.',
  example: 'sitemap\nHome\nCheckout\nHome -> Checkout',
};

const CHAINED_ARROWS_ERROR_DX: DiagnosticSpec = {
  code: 'E_CHAINED_ARROWS',
  severity: 'error',
  chartType: null,
  title: 'Several arrows on one line',
  message: (p) =>
    `"${text(p.text, 'A -> B -> C')}" has more than one arrow. ${text(p.chart, 'This chart type')} draws one arrow per line, so the line is not drawn. Put each arrow on its own line.`,
  hint: 'Only flowchart, state, swimlane and boxes-and-lines read a chain (`A -> B -> C`). Section 1.7 of the language reference lists them.',
  example: 'sequence\nA -> B -> C',
};

const EDGE_METADATA_WARNING_DX: DiagnosticSpec = {
  code: 'W_EDGE_METADATA',
  severity: 'warning',
  chartType: null,
  title: 'Edge metadata this chart type does not read',
  message: (p) =>
    `On ${text(p.chart, 'flowchart')}, an edge takes ${text(p.takes, 'no metadata')}, so "${text(p.meta, 'color: red')}" is not read.` +
    didYouMean(p.suggestion),
  hint: 'The edge is drawn without it. Section 1.10.2 of the language reference lists what an edge carries on each chart type. To colour a node, give the node a tag value on its own line (section 1.3).',
  example: 'flowchart\n[Start] -> [Done] color: red',
};

/**
 * What an edge reads besides its label, per chart type (#3444, spec §1.10.2,
 * decision #92). A type not listed reads no edge metadata. `keys` are the
 * reserved keys; `tags` is true when a tag value (`<alias>: <value>`) is
 * read on the edge too. On state a tag value tags the target state (§6).
 */
export const EDGE_METADATA: Readonly<
  Record<string, { readonly keys: readonly string[]; readonly tags: boolean }>
> = {
  cycle: { keys: ['color', 'width', 'description'], tags: false },
  'boxes-and-lines': { keys: ['color'], tags: true },
  map: { keys: ['width'], tags: true },
  infra: { keys: ['split', 'fanout', 'timeout-ms', 'retries'], tags: false },
  c4: { keys: ['tech'], tags: false },
  sequence: { keys: [], tags: true },
  state: { keys: [], tags: true },
};

/** The words for what an edge takes on `chart`, for the message. */
function edgeTakes(chart: string): string {
  const spec = EDGE_METADATA[chart];
  if (!spec) return 'no metadata';
  const parts = spec.keys.map((k) => `'${k}:'`);
  if (spec.tags)
    parts.push(
      chart === 'state' ? 'a tag value for its target' : 'a tag value'
    );
  if (parts.length === 0) return 'no metadata';
  const list =
    parts.length === 1
      ? parts[0]!
      : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]!}`;
  return `only ${list}`;
}

/**
 * The first `key:` of an edge's metadata (a lowercase word, a colon, then
 * whitespace or the end), outside quotes: `Checkout color: red` splits into
 * `Checkout` and `color: red`. `-go-> color: red` on cycle has no target, so
 * `name` is empty. Null when the text holds no key.
 */
export function splitEdgeMetadata(
  target: string
): { readonly name: string; readonly meta: string } | null {
  const masked = target.replace(
    /"[^"]*"/g,
    (q) => `"${' '.repeat(q.length - 2)}"`
  );
  const m = /(?:^|\s)([a-z][\w-]*):(?=\s|$)/.exec(masked);
  if (!m) return null;
  const at = m.index + (m[0].length - m[1]!.length - 1);
  return { name: target.slice(0, at).trim(), meta: target.slice(at).trim() };
}

/**
 * Split an edge's metadata text into its `key: value` pairs. A pair ends at
 * a comma followed by the next `key:`, so a value may hold a comma.
 */
export function edgeMetadataPairs(
  meta: string
): { readonly key: string; readonly value: string; readonly text: string }[] {
  return meta
    .split(/,\s*(?=[a-z][\w-]*:(?:\s|$))/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((t) => {
      const i = t.indexOf(':');
      return {
        key: i < 0 ? t : t.slice(0, i).trim(),
        value: i < 0 ? '' : t.slice(i + 1).trim(),
        text: t,
      };
    });
}

/**
 * The one diagnostic for edge metadata a chart type does not read (#3444,
 * spec §1.10.2, decision #92). The edge is still drawn to its target; only
 * the metadata is dropped. `meta` is the dropped `key: value` text.
 * `candidates` are the keys and tag aliases the edge does read, for "Did you
 * mean …?".
 */
export function edgeMetadata(
  lineNumber: number,
  chart: string,
  meta: string,
  candidates: readonly string[] = []
): DgmoError {
  const key = meta.split(':')[0]!.trim();
  const suggestion = candidates.length
    ? (closestCandidate(key, candidates) ?? '')
    : '';
  return emit(EDGE_METADATA_WARNING_DX, lineNumber, {
    chart,
    takes: edgeTakes(chart),
    meta,
    suggestion,
  });
}

/**
 * `edgeMetadata` for each key of `meta` that `isRead` rejects, so the caller
 * can drop them (#3444). `candidates` feed "Did you mean …?".
 */
export function edgeMetadataWarnings(
  lineNumber: number,
  chart: string,
  meta: Readonly<Record<string, string>>,
  isRead: (key: string) => boolean,
  candidates: readonly string[] = []
): { readonly dropped: string[]; readonly diagnostics: DgmoError[] } {
  const dropped: string[] = [];
  const diagnostics: DgmoError[] = [];
  for (const [key, value] of Object.entries(meta)) {
    if (isRead(key)) continue;
    dropped.push(key);
    diagnostics.push(
      edgeMetadata(lineNumber, chart, `${key}: ${value}`.trim(), candidates)
    );
  }
  return { dropped, diagnostics };
}

/**
 * An edge target's name and the metadata the edge reads (#3444, §1.10.2).
 * `name` and `meta` are what the type's own §1.4 cut gave. A key-shaped
 * token left in the name (`Checkout color: red`, where nothing cut the line)
 * is edge metadata too, so it is cut off and the edge reaches `Checkout`.
 * Every key `isRead` rejects is warned once and dropped.
 */
export function readEdgeMetadata(
  lineNumber: number,
  chart: string,
  name: string,
  meta: Readonly<Record<string, string>>,
  isRead: (key: string) => boolean,
  candidates: readonly string[] = [],
  /** Cycle: `-go-> k: v` has no target, so the whole text may be metadata. */
  targetOptional = false
): {
  readonly name: string;
  readonly metadata: Record<string, string>;
  readonly diagnostics: DgmoError[];
} {
  let target = name;
  const metadata: Record<string, string> = {};
  const tail = splitEdgeMetadata(name);
  if (tail && (tail.name || targetOptional)) {
    target = tail.name;
    for (const pair of edgeMetadataPairs(tail.meta))
      metadata[pair.key] = pair.value;
  }
  Object.assign(metadata, meta);
  const { dropped, diagnostics } = edgeMetadataWarnings(
    lineNumber,
    chart,
    metadata,
    isRead,
    candidates
  );
  for (const k of dropped) delete metadata[k];
  return { name: target, metadata, diagnostics };
}

/**
 * `Source -label-> Target` split at its first arrow (`->`, `-label->`, `~>`,
 * `~label~>`), with whitespace before the arrow, or null. Quoted text is
 * never an arrow.
 */
const FLAT_ARROW_RE =
  /^(.*?\S)\s+((?:-[^\s>-][^>]*?)?->|~(?:[^\s>~][^>]*?~)?>)\s*(\S.*)$/;

/**
 * The one diagnostic for a flat `Source -> Target` line on a chart type
 * whose arrows are indented under their source (#3441, spec §1.7, decision
 * #89): sitemap, pert, er, class, cycle, infra, c4 and gantt. Returns null
 * when the line is not `name arrow name`. `kind` is the type's word for a
 * node. A flat chain (`A -> B -> C`) gets `chainedArrows` instead, so the
 * fix it names is one arrow per line. `split` gives the source and the
 * arrow-and-target for class and er, whose arrows are not `->`.
 */
export function flatArrow(
  lineNumber: number,
  line: string,
  kind: string,
  chart: string,
  split?: { readonly source: string; readonly rest: string }
): DgmoError | null {
  const trimmed = line.trim();
  if (!split && isChainedArrowLine(trimmed) && FLAT_ARROW_RE.test(trimmed))
    return chainedArrows(lineNumber, trimmed, chart);
  let source = split?.source;
  let rest = split?.rest;
  if (!split) {
    // Quoted text keeps its length but cannot hold an arrow.
    const masked = trimmed.replace(
      /"[^"]*"/g,
      (q) => `"${' '.repeat(q.length - 2)}"`
    );
    const m = FLAT_ARROW_RE.exec(masked);
    if (!m) return null;
    source = trimmed.slice(0, m[1]!.length);
    rest = trimmed.slice(masked.indexOf(m[2]!, m[1]!.length));
  }
  return emit(FLAT_ARROW_ERROR_DX, lineNumber, {
    text: trimmed,
    kind,
    source: source ?? '',
    arrow: rest ?? '',
  });
}

/**
 * True when the text after a line's first `->` or `~>` holds another arrow
 * token, outside quotes: `A -> B -> C`, `-> B -> C`, `-x-> B -y-> C` (§1.7).
 */
export function isChainedArrowLine(line: string): boolean {
  const s = line.replace(/"[^"]*"/g, '""');
  const m = /->|~>/.exec(s);
  // The second arrow starts a token: `A -bad->val-> B` is an arrow inside a
  // label, which the type reports itself.
  return (
    m !== null &&
    /(?:^|\s)(?:-[^\s>-][^>]*?)?->|(?:^|\s)~(?:[^\s>~][^>]*?~)?>/.test(
      s.slice(m.index + 2)
    )
  );
}

/**
 * The one diagnostic for several arrows on one line (`A -> B -> C`), on a
 * chart type that draws one arrow per line (#3441, spec §1.7, decision #89):
 * sequence, infra, c4, sitemap, cycle, gantt and pert. Flowchart, state,
 * swimlane and boxes-and-lines draw each leg instead and never call this.
 */
export function chainedArrows(
  lineNumber: number,
  line: string,
  chart: string
): DgmoError {
  return emit(CHAINED_ARROWS_ERROR_DX, lineNumber, {
    text: line.trim(),
    chart:
      chart === 'er' || chart === 'pert'
        ? chart.toUpperCase()
        : chart.charAt(0).toUpperCase() + chart.slice(1),
  });
}

/**
 * The one diagnostic for a second declaration of a name, on a chart type
 * whose node set is curated (#3429, spec §26.2, §26.9, decision #80):
 * sitemap, cycle, c4, gantt, timeline, pert, swimlane and ownership. A name is
 * declared once in its scope (a swimlane lane, a gantt group, else the file);
 * the first declaration stands. Free-form graph types merge the two instead
 * and never call this. `kind` is the type's word for a node.
 */
export function duplicateName(
  lineNumber: number,
  name: string,
  kind: string,
  firstLine: number,
  opts: { readonly fix?: string } = {}
): DgmoError {
  return emit(DUPLICATE_NAME_ERROR_DX, lineNumber, {
    name,
    kind,
    firstLine: String(firstLine),
    fix: opts.fix,
  });
}

/**
 * The one diagnostic for an arrow to a name that was never declared, on a
 * chart type whose node set is curated (#3428, spec §1.7, §26.9): sitemap,
 * cycle, c4, gantt, pert, swimlane (a bare task) and ownership. Free-form
 * graph types create the target instead and never call this. `kind` is the
 * type's word for a node ("page", "step", "task"). `candidates` are the
 * declared names; the nearest becomes "Did you mean …?". `fix` is one more
 * sentence on how to declare it.
 */
export function undeclaredTarget(
  lineNumber: number,
  name: string,
  kind: string,
  opts: {
    readonly candidates?: readonly string[];
    readonly fix?: string;
  } = {}
): DgmoError {
  const suggestion = opts.candidates?.length
    ? (closestCandidate(name, opts.candidates) ?? '')
    : '';
  return emit(UNDECLARED_TARGET_ERROR_DX, lineNumber, {
    name,
    kind,
    suggestion,
    fix: opts.fix,
  });
}

/**
 * The one diagnostic for a line this chart type cannot read (#3420, §26.9).
 * Every parser's catch-all emits through this, so the code, severity and
 * wording are the same on every type. `expected` is one sentence naming what
 * the type reads there ("Expected a data row ('Label value')."). `keywords`
 * are this type's own line keywords: when the line's first word is lowercase
 * and near one, the message adds "Did you mean …?". `suggestion` gives the
 * did-you-mean directly.
 */
export function unrecognizedLine(
  lineNumber: number,
  line: string,
  opts: {
    readonly expected?: string | undefined;
    readonly keywords?: readonly string[];
    readonly suggestion?: string | undefined;
  } = {}
): DgmoError {
  const trimmed = line.trim();
  let suggestion = opts.suggestion;
  if (suggestion === undefined && opts.keywords?.length) {
    const word = trimmed.split(/\s+/)[0] ?? '';
    if (/^[a-z][a-z0-9-]*$/.test(word) && !opts.keywords.includes(word))
      suggestion = closestCandidate(word, opts.keywords) ?? undefined;
  }
  return emit(UNRECOGNIZED_LINE_ERROR_DX, lineNumber, {
    text: trimmed,
    expected: opts.expected,
    suggestion,
  });
}

/**
 * The one diagnostic for a metadata key this chart type does not reserve
 * (#3421, §26.9). `candidates` are the type's reserved keys and declared tag
 * aliases; the nearest one becomes "Did you mean …?". `name` is set when the
 * key sat in the name region (no reserved key before it), where the grammar
 * keeps the text in the name (§1.4.1).
 */
export function unknownMetadataKey(
  lineNumber: number,
  key: string,
  opts: {
    readonly candidates?: readonly string[];
    readonly name?: string | undefined;
  } = {}
): DgmoError {
  const suggestion = opts.candidates?.length
    ? (closestCandidate(key, opts.candidates) ?? '')
    : '';
  return emit(UNKNOWN_METADATA_KEY_DX, lineNumber, {
    key,
    suggestion,
    name: opts.name,
  });
}

/**
 * The key-shaped token in a name: a lowercase word right before a colon,
 * with whitespace or the end after it (`descripton: x`). Not `12:30`, not
 * `Note: x`, not `a:b`.
 */
const NAME_KEY_RE = /(?:^|\s)([a-z][\w-]*):(?=\s|$)/;

/**
 * The key-shaped token of an unquoted name that `isKnown` rejects, or null.
 * §1.4.1 cuts metadata only at a reserved key or a declared tag alias, so
 * such a token stays in the name; the caller warns with `unknownMetadataKey`
 * and passes the name.
 */
export function unknownKeyInName(
  name: string,
  isKnown: (key: string) => boolean
): string | null {
  const trimmed = name.trim();
  if (trimmed.startsWith('"')) return null;
  const m = NAME_KEY_RE.exec(trimmed);
  if (!m) return null;
  const key = m[1]!;
  return isKnown(key) ? null : key;
}

/**
 * The one diagnostic for a bad colour (#3422, §1.5, §26.9). Every colour
 * slot emits through this: a hex, `rgb()` or `hsl()` value, a CSS colour
 * name, a misspelt name, and a recognized name in brackets (`Done(green)`).
 * `nearest` names the closest of the 11 colours. `inName` is set when the
 * token sat in the trailing-colour position, where it stays name text.
 * `bare` is the bracket form rewritten (`Done green`).
 */
export function invalidColor(
  lineNumber: number,
  token: string,
  opts: {
    readonly nearest?: string | null | undefined;
    readonly inName?: boolean;
    readonly bare?: string;
  } = {}
): DgmoError {
  return emit(INVALID_COLOR_WARNING_DX, lineNumber, {
    token,
    nearest: opts.nearest ?? undefined,
    inName: opts.inName === true,
    bare: opts.bare,
  });
}

/**
 * The one diagnostic for an arrow this chart type does not draw (#3423,
 * §26.9). `allowed` are the type's own arrows, quoted in the message. `fix`
 * is one more sentence, for a bidirectional or left-pointing arrow.
 */
export function unsupportedArrow(
  lineNumber: number,
  token: string,
  chart: string,
  allowed: readonly string[],
  fix?: string
): DgmoError {
  return emit(UNSUPPORTED_ARROW_DX, lineNumber, {
    token,
    chart,
    allowed: allowed
      .map((a) => `'${a}'`)
      .join(', ')
      .replace(/, ([^,]*)$/, ' or $1'),
    fix,
  });
}

/**
 * The one diagnostic for a `[` that is never closed (#3424, §26.9). The
 * router lifts a line that opens with `[` and has no `]` on every chart type
 * (`liftUnclosedBrackets`); a parser that reads several `[…]` cells on one
 * line (block rows) emits this for the one left open.
 */
export function unclosedBracket(lineNumber: number, line: string): DgmoError {
  return emit(UNCLOSED_BRACKET_ERROR_DX, lineNumber, { text: line.trim() });
}

const INVALID_DEPENDENCY_ERROR_DX: DiagnosticSpec = {
  code: 'E_INVALID_DEPENDENCY',
  severity: 'error',
  chartType: null,
  title: 'Not a dependency this chart type reads',
  message: (p) =>
    `"-${text(p.label, 'SS+2d')}->" is not a dependency ${text(p.chart, 'gantt')} reads, so the line is not drawn. ${text(p.expected, "Write a lag '-3d->', a lead '--2d->' or a plain '->'.")}`,
  hint: 'The slot between "-" and "->" holds a dependency, not text. Gantt and timeline read a lag or a lead; PERT also reads a type (FS, SS, FF, SF). Section 1.10 of the language reference lists the label form of each chart type.',
  example: 'gantt Plan\nstart-date 2026-01-05\nDesign 5d\n  -SS+2d-> Build 3d',
};

/**
 * What a dependency arrow's slot reads (#3447, §1.10, §13.9, §13A.4). Gantt
 * and timeline (which schedules with gantt's parser) read a lag or a lead;
 * PERT also reads a dependency type.
 */
const DEPENDENCY_SLOT: Readonly<Record<string, string>> = {
  gantt: "Write a lag '-3d->', a lead '--2d->' or a plain '->'.",
  pert: "Write a dependency type (FS, SS, FF, SF) and/or a lag, e.g. '-SS->', '-2d->', '-SS+2d->'.",
};

/**
 * The one diagnostic for text in a dependency arrow's slot that is not a
 * dependency (#3447, spec §26.9): gantt, timeline and PERT. The line is not
 * read, so neither the arrow nor a task it declares is drawn.
 */
export function invalidDependency(
  lineNumber: number,
  label: string,
  chart: 'gantt' | 'pert'
): DgmoError {
  return emit(INVALID_DEPENDENCY_ERROR_DX, lineNumber, {
    label,
    chart: chart === 'pert' ? 'PERT' : 'gantt',
    expected: DEPENDENCY_SLOT[chart],
  });
}

/**
 * How deep a `[Group]` nests on the chart types whose groups nest (#3468,
 * spec §1.8, decision #105): a top-level group is depth 1, so four levels of
 * bracket draw and a fifth is refused.
 */
export const MAX_GROUP_DEPTH = 4;

/**
 * The chart types whose `[Group]` holds another `[Group]` (§1.8). Every other
 * type that reads `[Group]` refuses a nested one with
 * W_GROUP_NESTING_UNSUPPORTED.
 */
export const GROUPS_NEST: readonly string[] = [
  'boxes-and-lines',
  'gantt',
  'org',
  'sequence',
  'sitemap',
];

const GROUP_TOO_DEEP_WARNING_DX: DiagnosticSpec = {
  code: 'W_GROUP_TOO_DEEP',
  severity: 'warning',
  chartType: null,
  title: 'Group nested too deep',
  message: (p) =>
    `"[${text(p.name, 'G5')}]" is nested ${text(p.depth, '5')} groups deep. Groups nest at most ${String(MAX_GROUP_DEPTH)} deep, so it is not drawn and its contents join "[${text(p.parent, 'G4')}]".`,
  hint: `Move the inner group up a level. Groups nest at most ${String(MAX_GROUP_DEPTH)} deep on every chart type whose groups nest (section 1.8 of the language reference).`,
  example:
    'boxes-and-lines\n[G1]\n  [G2]\n    [G3]\n      [G4]\n        [G5]\n          Api',
};

const GROUP_NESTING_UNSUPPORTED_WARNING_DX: DiagnosticSpec = {
  code: 'W_GROUP_NESTING_UNSUPPORTED',
  severity: 'warning',
  chartType: null,
  title: 'Groups do not nest on this chart type',
  message: (p) =>
    `"[${text(p.name, 'Inner')}]" is inside "[${text(p.parent, 'Outer')}]", but ${text(p.what, 'state groups')} do not nest, so it is not drawn and its contents join "[${text(p.parent, 'Outer')}]".`,
  hint: 'Move the inner group to indent 0, or delete its line. Section 1.8 of the language reference lists the chart types whose groups nest.',
  example: 'state\n[Outer]\n  [Inner]\n    Sailing',
};

/**
 * The one diagnostic for a `[Group]` past MAX_GROUP_DEPTH, on every chart
 * type whose groups nest (#3468, §1.8). The group is not opened; its contents
 * join `parent`, the deepest group still open. `depth` counts the refused
 * group itself (5 for a fifth level).
 */
export function groupTooDeep(
  lineNumber: number,
  name: string,
  depth: number,
  parent: string
): DgmoError {
  return emit(GROUP_TOO_DEEP_WARNING_DX, lineNumber, {
    name,
    depth: String(depth),
    parent,
  });
}

/**
 * The one diagnostic for a `[Group]` inside another, on a chart type whose
 * groups do not nest (#3468, §1.8): state, pert, event-line, kanban and
 * infra. The inner group is not opened; its contents join `parent`. `what`
 * is the type's word for its groups ("kanban columns", "event-line eras").
 */
export function groupNestingUnsupported(
  lineNumber: number,
  name: string,
  parent: string,
  what: string
): DgmoError {
  return emit(GROUP_NESTING_UNSUPPORTED_WARNING_DX, lineNumber, {
    name,
    parent,
    what,
  });
}

/** The specs above, for the diagnostic registry. */
export const LANGUAGE_RULE_DIAGNOSTICS: DiagnosticSpec[] = [
  UNRECOGNIZED_LINE_ERROR_DX,
  UNKNOWN_METADATA_KEY_DX,
  INVALID_COLOR_WARNING_DX,
  UNSUPPORTED_ARROW_DX,
  UNCLOSED_BRACKET_ERROR_DX,
  UNDECLARED_TARGET_ERROR_DX,
  DUPLICATE_NAME_ERROR_DX,
  FLAT_ARROW_ERROR_DX,
  CHAINED_ARROWS_ERROR_DX,
  EDGE_METADATA_WARNING_DX,
  INVALID_DEPENDENCY_ERROR_DX,
  GROUP_TOO_DEEP_WARNING_DX,
  GROUP_NESTING_UNSUPPORTED_WARNING_DX,
];

/** The constructs the rule covers. */
export type RuleConstruct =
  | 'unrecognized-line'
  | 'unknown-option'
  | 'unknown-metadata-key'
  | 'invalid-color'
  | 'unsupported-arrow'
  | 'unclosed-bracket'
  | 'option-after-content'
  | 'tag-after-content'
  | 'undeclared-target'
  | 'duplicate-name'
  | 'collapsed-colon'
  | 'alias-collision'
  | 'flat-arrow'
  | 'chained-arrows'
  | 'edge-metadata'
  | 'dependency-label'
  | 'title-directive'
  | 'nested-group'
  | 'group-too-deep'
  | 'date-range-word'
  | 'duration-words'
  | 'inline-comment'
  | 'top-level-note'
  | 'unsupported-dim';

/** The rule: one outcome per construct, on every chart type (spec §26.9). */
export const LANGUAGE_RULE: Readonly<
  Record<RuleConstruct, { code: string; severity: DgmoSeverity }>
> = {
  'unrecognized-line': { code: 'E_UNRECOGNIZED_LINE', severity: 'error' },
  'unknown-option': { code: 'W_UNKNOWN_DIRECTIVE', severity: 'warning' },
  'unknown-metadata-key': {
    code: 'W_UNKNOWN_METADATA_KEY',
    severity: 'warning',
  },
  'invalid-color': { code: 'W_INVALID_COLOR', severity: 'warning' },
  'unsupported-arrow': { code: 'E_UNSUPPORTED_ARROW', severity: 'error' },
  'unclosed-bracket': { code: 'E_UNCLOSED_BRACKET', severity: 'error' },
  'option-after-content': {
    code: 'W_DIRECTIVE_AFTER_CONTENT',
    severity: 'warning',
  },
  // §1.3; decision #67 keeps it an error. Every parser that reads tag groups
  // sends one wording since #3427.
  'tag-after-content': {
    code: 'E_TAG_DECLARED_AFTER_CONTENT',
    severity: 'error',
  },
  // §1.7 (#3428): on the curated types only. The free-form graph types
  // create the target; the conformance test checks they add nothing.
  'undeclared-target': { code: 'E_UNDECLARED_TARGET', severity: 'error' },
  // §26.2 (#3429): a second declaration of a name, on the curated types only.
  // The free-form graph types merge it; the conformance test checks they add
  // nothing.
  'duplicate-name': { code: 'E_DUPLICATE_NAME', severity: 'error' },
  // §1.8 (#3431): the fold is the bare trailing `collapsed` flag on every type
  // that folds; the removed `collapsed: true` is the #3430 removed-spelling
  // warning and folds nothing.
  'collapsed-colon': { code: 'W_UNKNOWN_DIRECTIVE', severity: 'warning' },
  // §2A.6–§2A.7 (#3433): one alias on two names, on every type that binds
  // aliases. A type that takes no `as` keeps the words in the name.
  'alias-collision': { code: 'E_ALIAS_COLLISION', severity: 'error' },
  // §1.7 (#3441): a flat `A -> B` on a type whose arrows are indented under
  // their source. The types that read the flat form are checked to add
  // nothing.
  'flat-arrow': { code: 'E_FLAT_ARROW', severity: 'error' },
  // §1.7 (#3441): `A -> B -> C` on a type that draws one arrow per line. The
  // types that draw each leg are checked to add nothing.
  'chained-arrows': { code: 'E_CHAINED_ARROWS', severity: 'error' },
  // §1.10.2 (#3444): edge metadata the type does not read. The edge draws;
  // the metadata is dropped. The keys an edge reads are checked to add
  // nothing.
  'edge-metadata': { code: 'W_EDGE_METADATA', severity: 'warning' },
  // §1.10, §13.9 (#3447): text in a dependency arrow's slot that is not a
  // dependency, on gantt, timeline and PERT. The lag, lead and PERT typed
  // forms are checked to add nothing.
  'dependency-label': { code: 'E_INVALID_DEPENDENCY', severity: 'error' },
  // §1.1 (#3450): the chart title is line 1. A `title` line in the header is
  // lifted out with one error on every chart type (liftUnknownOptions).
  'title-directive': { code: 'E_TITLE_DIRECTIVE', severity: 'error' },
  // §1.8 (#3468): a `[Group]` inside another on a type whose groups do not
  // nest. The types in GROUPS_NEST are checked to add nothing.
  'nested-group': { code: 'W_GROUP_NESTING_UNSUPPORTED', severity: 'warning' },
  // §1.8 (#3468): a fifth level of `[Group]` on a type whose groups nest.
  'group-too-deep': { code: 'W_GROUP_TOO_DEEP', severity: 'warning' },
  // §2B.1 (#3491): `to` or `..` where a date range's `->` goes, on every
  // type that reads a date range. The second date would land in the name.
  'date-range-word': { code: 'W_DATE_RANGE_WORD', severity: 'warning' },
  // §2B.7 (#3493): a duration written in words (`3 days`) where a duration
  // token goes, on every type that reads one. Countdown's cadence is words.
  'duration-words': { code: 'E_DURATION_WORDS', severity: 'error' },
  // #3503: a ` // note` after content (§1.2, decision #128).
  'inline-comment': { code: 'W_INLINE_COMMENT', severity: 'warning' },
  // §1.15 (#3506): a `note` in column 1, on every type whose notes sit
  // indented under the element they mark.
  'top-level-note': { code: 'E_NOTE_NOT_INDENTED', severity: 'error' },
  // §1.11 (#3510): a lowercase `dim` line on every type but sankey. It is
  // lifted out before the parser runs (liftUnsupportedEmphasis), so it never
  // becomes a node, a leaf or an unexpected line.
  'unsupported-dim': { code: 'W_DIM_UNSUPPORTED', severity: 'warning' },
};
