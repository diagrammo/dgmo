// ============================================================
// Borrowed arrows (diagrammo/diagrammo#2174)
// ============================================================
//
// Mermaid's arrow spellings — `-->`, `-.->`, `==>`, `---`, `-- label -->` —
// are what most authors (and most AI models) reach for first. No dgmo chart
// type accepts them, but none refused them either: each parser read the extra
// characters as part of a name or a label, so the diagram came out WRONG with
// no diagnostic. On boxes-and-lines `A --> B` drew a box named "A -";
// `A -.-> B` drew an edge labelled "."; `A -dashed-> B` an edge labelled
// "dashed". The MCP `validate_diagram` called all three valid.
//
// dgmo has no dashed-edge style, by decision (owner, 2026-11-19): a label or a
// tag colour carries "weaker / planned / inferred". So this does not accept
// the spellings; it names them and writes the line the author meant.
//
// It runs once at the router, over the raw lines, so every edge-bearing chart
// type is covered without teaching each parser. It is a WARNING: the diagram
// still renders, just not as drawn.

import type { DgmoError, DiagnosticSpec } from '../diagnostics';
import { emit } from '../diagnostics';
import { unsupportedArrow } from '../language-rule-diagnostics';

/** Chart types whose edges are written with `->`. Class and ER keep their own
 *  relationship grammars, where `--` and `..` are legitimate. */
const EDGE_CHART_TYPES: ReadonlySet<string> = new Set([
  'boxes-and-lines',
  'flowchart',
  'state',
  'sitemap',
  'infra',
  'c4',
  'sequence',
  'swimlane',
  'map',
]);

/** Where a dashed line does exist, say how to get it. */
const DASHED_ALTERNATIVE: Readonly<Record<string, string>> = {
  infra: ' On infra, `~>` draws a dashed async edge.',
  c4: ' On c4, `~>` draws a dashed async relationship.',
  swimlane: ' On swimlane, `~>` between two pools draws a dashed message flow.',
};

/** Lines that hold free text, not edges. */
const TEXT_LINE =
  /^(?:title|subtitle|footnote|source|byline|caption|description|note)\b/i;

interface Shape {
  /** Finds the borrowed spelling; group 0 is what is quoted back. */
  find: RegExp;
  /** Rewrites the line to the dgmo spelling. */
  fix: (line: string) => string;
}

// Order matters: the labelled forms must be tried before their bare forms.
const SHAPES: Shape[] = [
  // Mermaid labelled dotted: `A -. text .-> B`
  {
    find: /-\.\s*[^.\s][^>]*?(?<!\s)\s*\.-+>/,
    fix: (l) => l.replace(/-\.\s*([^.\s][^>]*?)(?<!\s)\s*\.-+>/, '-$1->'),
  },
  // Mermaid dotted: `-.->`, `-..->`, `-.>`
  { find: /-\.+-?>/, fix: (l) => l.replace(/-\.+-?>/, '->') },
  // Mermaid labelled thick: `A == text ==> B`
  {
    find: /==\s*[^=\s][^>]*?(?<!\s)\s*==+>/,
    fix: (l) => l.replace(/==\s*([^=\s][^>]*?)(?<!\s)\s*==+>/, '-$1->'),
  },
  // Mermaid thick: `==>`
  { find: /==+>/, fix: (l) => l.replace(/==+>/, '->') },
  // Mermaid labelled: `A -- text --> B`, `A --text--> B`
  {
    find: /(?<![-~<])--\s*[^-\s>][^>]*?(?<!\s)\s*--+>/,
    fix: (l) =>
      l.replace(/(?<![-~<])--\s*([^-\s>][^>]*?)(?<!\s)\s*--+>/, '-$1->'),
  },
  // Mermaid arrow: `-->`, `--->`
  { find: /(?<![~<])--+>/, fix: (l) => l.replace(/(?<![~<-])-{2,}>/, '->') },
  // UML dependency outside a class diagram: `..>`
  { find: /\.\.+>/, fix: (l) => l.replace(/\.\.+>/, '->') },
  // An edge "labelled" with its intended style: `-dashed->`, `-dotted->`
  {
    find: /-\s*(?:dashed|dotted)\s*->/i,
    fix: (l) => l.replace(/-\s*(?:dashed|dotted)\s*->/i, '->'),
  },
];

// Mermaid open link `A --- B` (not on map, where `--` is an undirected edge).
const OPEN_LINK: Shape = {
  find: /(?=-{3})(?<=\S\s+)-{3,}(?=\s+\S)/,
  fix: (l) => l.replace(/(?<!\s)\s+-{3,}\s+/, ' -> '),
};

export const BORROWED_ARROW_DX: DiagnosticSpec = {
  code: 'W_BORROWED_ARROW',
  severity: 'warning',
  chartType: null,
  title: 'Arrow spelling from another diagram language',
  message: (p: {
    token?: string;
    fixed?: string;
    chartType?: string;
    alternative?: string;
  }) =>
    `\`${p.token ?? '-->'}\` is not a dgmo arrow, so this line does not draw what it looks like: dgmo reads the extra characters as part of a name or a label. Write \`${p.fixed ?? 'A -> B'}\`. dgmo has no dashed edges on ${p.chartType ?? 'boxes-and-lines'}.${p.alternative ?? ''}`,
  hint: 'Every dgmo edge is `->`, and a label goes between the dashes: `A -calls-> B`. To mark an edge as weaker, planned or inferred, say so in its label or give it a tag colour.',
  example: 'boxes-and-lines T\nA\nB\nA --> B',
};

function stripQuoted(line: string): string {
  return line.replace(/"[^"]*"/g, (m) => ' '.repeat(m.length));
}

/**
 * One warning per line that uses a borrowed arrow spelling, on the chart types
 * whose edges are written with `->`. `content` is the document as parsed.
 */
export function detectBorrowedArrows(
  content: string,
  chartType: string
): DgmoError[] {
  if (!EDGE_CHART_TYPES.has(chartType)) return [];
  const shapes = chartType === 'map' ? SHAPES : [...SHAPES, OPEN_LINK];
  const out: DgmoError[] = [];
  const lines = content.split('\n');
  let sawDeclaration = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    // The declaration line is a title, which may say anything.
    if (!sawDeclaration) {
      sawDeclaration = true;
      continue;
    }
    if (TEXT_LINE.test(trimmed)) continue;
    const scan = stripQuoted(trimmed);
    for (const shape of shapes) {
      const m = scan.match(shape.find);
      if (!m) continue;
      out.push(
        emit(BORROWED_ARROW_DX, i + 1, {
          token: m[0].trim(),
          fixed: shape.fix(trimmed),
          chartType,
          alternative: DASHED_ALTERNATIVE[chartType] ?? '',
        })
      );
      break;
    }
  }
  return out;
}

// ============================================================
// Unsupported arrows (diagrammo/diagrammo#3423, spec §26.9)
// ============================================================
//
// DGMO arrows are few: `->` everywhere but er, `~>` where a type gives it a
// meaning (async on sequence, infra and c4; a message flow between pools on
// swimlane; an arc on map), `<->` on boxes-and-lines only, and the undirected
// `--` on map and sankey (§1.10.1, decision #90). Most parsers read any other token
// (`=>`, `<->`, `~>`, `--`, `..`, `<-`) as part of a name, or drop the line,
// with no diagnostic. Sequence and c4 refused `<->` in their own words.
//
// This lifts them at the router, like the borrowed arrows above: one error,
// E_UNSUPPORTED_ARROW, naming the type's own arrows. The parser is handed the
// line with the token rewritten to `->`, so it reports nothing more about it:
// the error card shows, and the line's other diagnostics stay true.

interface ArrowSet {
  /** The arrows the message offers, in this order. */
  readonly shown: readonly string[];
  /** `~>` and `~label~>` are this type's arrows. */
  readonly tilde?: true;
  /** `<->` and `<-label->` are this type's arrows. */
  readonly bidi?: true;
  /** A graph type: `--`, `..` and `<-` between two names are edge attempts. */
  readonly graph?: true;
  /** On an indented line only a token that starts it is an edge (class
   *  members are type expressions, where `=>` is text). An unindented line
   *  is a declaration, where any arrow is a flat-edge attempt. */
  readonly leading?: true;
  /** `->` and `-label->` are not this type's arrows (er draws cardinalities). */
  readonly noArrow?: true;
}

const ARROWS_BY_TYPE: Readonly<Record<string, ArrowSet>> = {
  'boxes-and-lines': { shown: ['->', '<->'], bidi: true, graph: true },
  flowchart: { shown: ['->'], graph: true },
  state: { shown: ['->'], graph: true },
  sitemap: { shown: ['->'], graph: true },
  cycle: { shown: ['->'], graph: true },
  swimlane: { shown: ['->', '~>'], tilde: true, graph: true },
  infra: { shown: ['->', '~>'], tilde: true, graph: true },
  c4: { shown: ['->', '~>'], tilde: true, graph: true },
  sequence: { shown: ['->', '~>'], tilde: true, graph: true },
  // Map has undirected `--` and `-label-` edges, so only the arrow tokens.
  map: { shown: ['->', '~>', '--', '~~'], tilde: true },
  gantt: { shown: ['->'] },
  pert: { shown: ['->'] },
  ownership: { shown: ['->'] },
  arc: { shown: ['->'] },
  // Sankey's `--` is an undirected link, so it is not a graph type here.
  sankey: { shown: ['->', '--'] },
  timeline: { shown: ['->'] },
  // Class keeps its own relationship arrows; `--|>` and `..|>` hold `--` and
  // `..`, but a bare `--` or `..` between two names is none of them.
  class: {
    shown: ['->', '--|>', '..|>', '*--', 'o--', '..>'],
    graph: true,
    leading: true,
  },
  // ER draws a relationship as a cardinality pair, never an arrow.
  er: {
    shown: ['1-*', '?-1', '1-label-*'],
    graph: true,
    leading: true,
    noArrow: true,
  },
};

const BOTH_WAYS = 'To draw both directions, write two edges.';
const LEFT = 'Arrows point left to right: swap the two names.';

interface Unsupported {
  readonly find: RegExp;
  /** Group 1, when present, is a label kept in the rewritten `-label->`. */
  readonly applies: (set: ArrowSet) => boolean;
  readonly fix?: string;
}

// Longest first: `<~>` before `~>`, `<-label->` before `<-`.
const UNSUPPORTED: Unsupported[] = [
  {
    find: /<~(?:([^~>\s][^>]*?)~)?>/,
    applies: () => true,
    fix: BOTH_WAYS,
  },
  { find: /<-(?:([^->\s][^>]*?)-)?>/, applies: (s) => !s.bidi, fix: BOTH_WAYS },
  // `=>`, and the labelled `-label=>`; never `==>` (a borrowed arrow).
  {
    find: /(?:(?<=^|\s)-(?![->=\s])([^>]*?[^=\s-]))?(?<![=<>!])=>(?![=>])/,
    applies: () => true,
  },
  {
    find: /(?:(?<=^|\s)~(?![~>\s])([^>]*?[^~\s]))?(?<![<~-])~>/,
    applies: (s) => !s.tilde,
  },
  // `A <-label- B`, then the bare `A <- B`.
  {
    find: /(?<=^|\s)<[-~](?![-~>\s])([^<>]*?[^\s<>~-])[-~](?=\s+\S)/,
    applies: (s) => !!s.graph,
    fix: LEFT,
  },
  {
    find: /(?<=^|\s)<[-~](?=\s+\S)/,
    applies: (s) => !!s.graph,
    fix: LEFT,
  },
  {
    find: /(?<=^\s*|\S\s+)(?:--|\.\.)(?=\s+\S)/,
    applies: (s) => !!s.graph,
  },
  // `->` and `-label->` where no arrow is an edge (er).
  {
    find: /(?<=^|\s)(?:-(?![-\s>])([^>]*?[^\s-]))?->(?=\s)/,
    applies: (s) => !!s.noArrow,
  },
];

/** A metadata line (`description: …`) holds free text. */
const METADATA_LINE = /^[a-z][\w-]*:(?:\s|$)/;
/** Where same-line metadata starts, when no `->` or `~>` follows it. */
const METADATA_START = /\s[a-z][\w-]*:\s(?!.*[-~]>)/;

/**
 * Lifts every arrow token the chart type does not draw. Returns the content
 * with each one rewritten to `->` (a label kept), and one E_UNSUPPORTED_ARROW
 * per line, and the numbers of those lines: the router drops the parser's
 * own diagnostics on them, which are about the rewrite, not the source. A
 * line that already has a borrowed arrow (`-->`) is left to
 * `detectBorrowedArrows`, so it gets one diagnostic, not two.
 */
export function liftUnsupportedArrows(
  content: string,
  chartType: string
): { content: string; diagnostics: DgmoError[]; lines: ReadonlySet<number> } {
  const set = ARROWS_BY_TYPE[chartType];
  if (!set) return { content, diagnostics: [], lines: new Set() };
  const rules = UNSUPPORTED.filter((u) => u.applies(set));
  const borrowed = EDGE_CHART_TYPES.has(chartType)
    ? chartType === 'map'
      ? SHAPES
      : [...SHAPES, OPEN_LINK]
    : [];
  const diagnostics: DgmoError[] = [];
  const lines = content.split('\n');
  let sawDeclaration = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    // PERT alone reads `#` as a comment (§1.2).
    if (chartType === 'pert' && trimmed.startsWith('#')) continue;
    if (!sawDeclaration) {
      sawDeclaration = true;
      continue;
    }
    if (TEXT_LINE.test(trimmed) || METADATA_LINE.test(trimmed)) continue;
    let scan = stripQuoted(line);
    const meta = METADATA_START.exec(scan);
    if (meta) scan = scan.slice(0, meta.index);
    if (borrowed.some((b) => b.find.test(scan))) continue;
    let hit: {
      at: number;
      len: number;
      label: string | undefined;
      u: Unsupported;
    } | null = null;
    for (const u of rules) {
      const m = u.find.exec(scan);
      if (m && (hit === null || m.index < hit.at))
        hit = { at: m.index, len: m[0].length, label: m[1], u };
    }
    if (!hit) continue;
    if (set.leading && /^\s/.test(line) && scan.slice(0, hit.at).trim())
      continue;
    const matched = line.slice(hit.at, hit.at + hit.len);
    // `-label=>` quotes back as `=>`; the two-way forms quote whole.
    const token = matched.startsWith('<') ? matched : matched.slice(-2);
    diagnostics.push(
      unsupportedArrow(i + 1, token, chartType, set.shown, hit.u.fix)
    );
    const arrow = hit.label ? `-${hit.label}->` : '->';
    lines[i] = line.slice(0, hit.at) + arrow + line.slice(hit.at + hit.len);
  }
  return {
    content: diagnostics.length ? lines.join('\n') : content,
    diagnostics,
    lines: new Set(diagnostics.map((d) => d.line)),
  };
}
