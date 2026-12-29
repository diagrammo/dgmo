import { resolveColorWithDiagnostic } from '../colors';
import {
  chainedArrows,
  flatArrow,
  unrecognizedLine,
  unsupportedArrow,
} from '../language-rule-diagnostics';
import { withPaletteLifted } from '../palettes/directive';
import type { PaletteColors } from '../palettes';
import { AliasRegistry } from '../utils/alias-registry';
import {
  makeDgmoError,
  formatDgmoError,
  NAME_DIAGNOSTIC_CODES,
  nameMergedMessage,
  closestCandidate,
  emit,
  UNKNOWN_DIRECTIVE_DX,
} from '../diagnostics';
import { validateLabelCharacters } from '../utils/arrows';
import {
  measureIndent,
  parseFirstLine,
  OPTION_NOCOLON_RE,
  tryParseSharedOption,
  recognizeGlobalBoolean,
  BARE_NAME_START,
} from '../utils/parsing';
import { normalizeName, displayName } from '../utils/name-normalize';
import { tryCollectNote, resolveNotes, type DiagramNote } from '../utils/notes';
import { isTagBlockHeading } from '../utils/tag-groups';
import type { Writable } from '../utils/brand';
import {
  parseChartFrameLine,
  takeFootnoteBlock,
} from '../utils/chart-frame-parse';
import type {
  ParsedClassDiagram,
  ClassNode,
  ClassMember,
  ClassModifier,
  MemberVisibility,
  RelationshipType,
} from './types';

// ============================================================
// Helpers
// ============================================================

function classId(name: string): string {
  return normalizeName(name);
}

// ============================================================
// Regex patterns
// ============================================================

/**
 * A class diagram has no tag colouring — a class's colour is its trailing
 * colour word — so a `tag` block has nothing to apply to and `active-tag` has
 * nothing to select (#935, as wireframe and raci, #251). Left alone, `tag` is
 * stored as an option and its indented values become a class named after the
 * first one ("Content", with "Reference green" as a member).
 */
const INERT_OPTIONS: Record<string, string> = {
  'active-tag':
    '"active-tag" does nothing on a class diagram — it has no tag groups. Colour a class with a trailing colour word (`User blue`).',
};
const NO_TAG_GROUPS_MESSAGE =
  'A class diagram has no tag groups — this block is ignored. Colour a class with a trailing colour word (`User blue`).';

// Class declaration: [modifier] ClassName [extends Parent] [implements Interface] [color] [as alias]
// Color is the universal §1.5 trailing-token form (a bare lowercase palette
// color word after structural slots). Multi-word names allowed
// (`Customer Service`); quote with `"name"` if name contains reserved chars.
// A bare name starts with any non-reserved character (BARE_NAME_START, §2.2,
// decision #87): lowercase, a digit or `_` included. Captures (positional):
//   1: modifier (abstract|interface|enum) | undefined
//   2: quotedClassName | undefined
//   3: bareClassName | undefined
//   4: quotedExtends | undefined
//   5: bareExtends | undefined
//   6: quotedImplements | undefined
//   7: bareImplements | undefined
//   8: color (trailing token; recognized palette word) | undefined
//   9: alias literal (TD-18) | undefined
// The kind leads the name (`interface Ship`, §10.2, decision #86); a trailing
// `[interface]` is name text and draws W_UNKNOWN_DIRECTIVE.
const CLASS_DECL_RE = new RegExp(
  String.raw`^(?:(abstract|interface|enum)\s+)?(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?:(?<!\s)\s+extends\s+(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?)))?(?:(?<!\s)\s+implements\s+(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?)))?(?:(?<!\s)\s+(red|orange|yellow|green|blue|purple|teal|cyan|gray|black|white))?(?:(?<!\s)\s+as\s+([a-z][A-Za-z0-9_]{0,11}))?(?<!\s)\s*$`,
  'u'
);

// Relationship — arrow syntax (indented under source class).
// Arrows: --|>  ..|>  *--  o--  ..>  ->
// Captures: [1]=arrow [2]=quotedTarget [3]=bareTarget [4]=label
// Bare target accepts both `[A-Z]…` (canonical class name) and
// `[a-z]…` (TD-18 alias literal) so alias references resolve here.
// The label follows a colon (§10.4, decision #91): the target runs to the
// colon or the end of the line, so `--|> Big Ship` targets "Big Ship".
const INDENT_REL_ARROW_RE = new RegExp(
  String.raw`^(--\|>|\.\.\|>|\*--|o--|\.\.>|->)\s*(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s*(?::\s*(.*))?$`,
  'u'
);

/** The arrows a class relationship is written with, as E_UNSUPPORTED_ARROW
 *  names them. */
const CLASS_ARROWS = ['->', '--|>', '..|>', '*--', 'o--', '..>'] as const;

/** An in-arrow label (`-uses-> Port`), which class does not read: its label
 *  follows a colon. Captures: [1]=label [2]=rest of the line. */
const CLASS_IN_ARROW_LABEL_RE = /^-(?![-\s>|])([^>]*?[^\s-])->\s*(\S.*)?$/u;

/** A quoted target with a bare label after it (`-> "Port" uses`): the label
 *  needs its colon. Captures: [1]=arrow [2]=target [3]=label. */
const QUOTED_TARGET_BARE_LABEL_RE =
  /^(--\|>|\.\.\|>|\*--|o--|\.\.>|->)\s*"([^"]+)"\s+([^\s:].*)$/u;

/** A relationship arrow standing alone in text: a chain's second leg. */
const CLASS_ARROW_IN_TEXT_RE =
  /(?:^|\s)(?:--\|>|\.\.\|>|\*--|o--|\.\.>|->)(?=\s|$)/;

// Legacy top-level relationship regex (used only for detection/rejection)
// Captures: [1]=qSrc [2]=bareSrc [3]=arrow [4]=qTarget [5]=bareTarget [6]=label
const REL_ARROW_RE = new RegExp(
  String.raw`^(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s*(--\|>|\.\.\|>|\*--|o--|\.\.>|->)\s*(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s*(?::\s*(.*))?$`,
  'u'
);

/** A flat relationship with an in-arrow label (`Ship -uses-> Port`).
 *  Captures: [1]=qSrc [2]=bareSrc [3]=label [4]=target. Only ever refused. */
const FLAT_IN_ARROW_LABEL_RE = new RegExp(
  String.raw`^(?:"([^"]+)"|(${BARE_NAME_START}[^":]*?))(?<!\s)\s+-(?![-\s>|])([^>]*?[^\s-])->\s*(\S.*)$`,
  'u'
);

// Member line patterns
// cspell:ignore interfce -- the typo the warning below exists to catch
const CLASS_MODIFIERS = ['abstract', 'interface', 'enum'] as const;
const CLASS_RELATION_WORDS = ['extends', 'implements'] as const;

/** The class kind a `[word]` suffix names, exact or misspelled (`[interfce]`). */
function classKind(word: string): string | null {
  return (CLASS_MODIFIERS as readonly string[]).includes(word)
    ? word
    : closestCandidate(word, CLASS_MODIFIERS);
}

/**
 * The misspelled relation keyword inside a bare class name, if any (#2503):
 * a lowercase word such as `extend` between two names. Capitalised words are
 * left alone — `Order Item` is a real name.
 */
function classKeywordTypo(
  name: string
): { word: string; suggestion: string } | null {
  const words = name.split(/\s+/);
  for (let i = 1; i < words.length - 1; i++) {
    const word = words[i]!;
    if (
      !/^[a-z]+$/.test(word) ||
      !/^[\p{Lu}\p{Lo}\p{Lt}"]/u.test(words[i + 1]!)
    )
      continue;
    const suggestion = closestCandidate(word, CLASS_RELATION_WORDS);
    if (suggestion) return { word, suggestion };
  }
  return null;
}

const VISIBILITY_RE = /^([+\-#])\s*/;
const STATIC_SUFFIX_RE = /\{static\}\s*$/;
const METHOD_RE = /^(.+?)\(([^)]*)\)(?:\s*:\s*(.+))?$/;
const FIELD_RE = /^(.+?)(?<!\s)\s*:\s*(.+)$/;

const ARROW_TO_TYPE: Record<string, RelationshipType> = {
  '--|>': 'extends',
  '..|>': 'implements',
  '*--': 'composes',
  'o--': 'aggregates',
  '..>': 'depends',
  '->': 'associates',
};

function parseVisibility(prefix: string): MemberVisibility {
  switch (prefix) {
    case '-':
      return 'private';
    case '#':
      return 'protected';
    default:
      return 'public';
  }
}

// ============================================================
// Member parser
// ============================================================

function parseMember(
  line: string,
  lineNumber: number,
  isEnum: boolean
): ClassMember | null {
  let text = line.trim();
  if (!text) return null;

  // Enum values: plain text, no colon, no parens needed
  if (isEnum) {
    return {
      name: text,
      visibility: 'public',
      isStatic: false,
      isMethod: false,
      lineNumber,
    };
  }

  // Extract visibility prefix
  let visibility: MemberVisibility = 'public';
  const visMatch = text.match(VISIBILITY_RE);
  if (visMatch) {
    // VISIBILITY_RE captures the prefix; group 1 always exists when matched.
    visibility = parseVisibility(visMatch[1]!);
    text = text.substring(visMatch[0].length);
  }

  // Check for {static} suffix
  let isStatic = false;
  if (STATIC_SUFFIX_RE.test(text)) {
    isStatic = true;
    text = text.replace(STATIC_SUFFIX_RE, '').trim();
  }

  // Method: name(params) : returnType
  const methodMatch = text.match(METHOD_RE);
  if (methodMatch) {
    // METHOD_RE: [1]=name, [2]=params, [3]=optional returnType.
    const methodType = methodMatch[3]?.trim();
    return {
      name: methodMatch[1]!.trim(),
      params: methodMatch[2]!.trim(),
      ...(methodType !== undefined && { type: methodType }),
      visibility,
      isStatic,
      isMethod: true,
      lineNumber,
    };
  }

  // Field: name : type
  const fieldMatch = text.match(FIELD_RE);
  if (fieldMatch) {
    // FIELD_RE: [1]=name, [2]=type.
    return {
      name: fieldMatch[1]!.trim(),
      type: fieldMatch[2]!.trim(),
      visibility,
      isStatic,
      isMethod: false,
      lineNumber,
    };
  }

  // Plain name (field with no type)
  return {
    name: text,
    visibility,
    isStatic,
    isMethod: false,
    lineNumber,
  };
}

// ============================================================
// Main parser
// ============================================================

export function parseClassDiagram(
  content: string,
  palette?: PaletteColors
): ParsedClassDiagram {
  return withPaletteLifted(content, (lifted) =>
    parseClassDiagramRaw(lifted, palette)
  );
}

function parseClassDiagramRaw(
  content: string,
  palette?: PaletteColors
): ParsedClassDiagram {
  const lines = content.split('\n');
  const options: Record<string, string> = {};
  const result: Writable<ParsedClassDiagram> = {
    type: 'class',
    classes: [],
    relationships: [],
    options,
    diagnostics: [],
    error: null,
  };

  const classMap = new Map<string, Writable<ClassNode>>();
  const notes: DiagramNote[] = [];

  // Per-parse alias literal → canonical class id (TD-18). Per C8.
  const nameAliasMap = new AliasRegistry();
  function resolveAliasName(token: string | undefined): string | undefined {
    if (!token) return token;
    const trimmed = token.trim();
    const hit = nameAliasMap.resolve(trimmed);
    if (hit !== undefined) {
      // The aliasMap stores canonical-id; need to invert to canonical-name
      // for callers like getOrCreateClass that hash the name. Walk classMap.
      for (const [, node] of classMap) {
        if (classId(node.name) === hit) return node.name;
      }
    }
    return token;
  }
  let currentClass: Writable<ClassNode> | null = null;
  let contentStarted = false;
  // A refused `tag` block is still SWALLOWED — its indented values must not
  // fall through and become a class and its members.
  let swallowingTagBlock = false;

  function getOrCreateClass(
    name: string,
    lineNumber: number
  ): Writable<ClassNode> {
    const key = classId(name);
    const existing = classMap.get(key);
    if (existing) {
      const incomingDisplay = displayName(name);
      const existingDisplay = displayName(existing.name);
      if (incomingDisplay !== existingDisplay) {
        result.diagnostics.push(
          makeDgmoError(
            lineNumber,
            nameMergedMessage({
              incomingDisplay,
              incomingLine: lineNumber,
              existingDisplay,
              existingLine: existing.lineNumber,
            }),
            'warning',
            NAME_DIAGNOSTIC_CODES.NAME_MERGED
          )
        );
      }
      return existing;
    }

    const node: Writable<ClassNode> = {
      id: key,
      name,
      members: [],
      lineNumber,
    };
    classMap.set(key, node);
    result.classes.push(node);
    return node;
  }

  // The footnote block and its markdown body (#2093), before any line is read.
  takeFootnoteBlock(result, lines, result.diagnostics);
  for (let i = 0; i < lines.length; i++) {
    // In-bounds by loop guard.
    const raw = lines[i]!;
    const trimmed = raw.trim();
    const lineNumber = i + 1;
    nameAliasMap.at(lineNumber);
    const indent = measureIndent(raw);

    // Skip empty lines
    if (!trimmed) {
      // Empty line ends current class context
      if (indent === 0) currentClass = null;
      continue;
    }

    // Skip comments
    if (trimmed.startsWith('//')) continue;

    // Refused tag block: the heading warned once; eat its indented values.
    if (swallowingTagBlock) {
      if (indent > 0) continue;
      swallowingTagBlock = false;
    }
    // Lowercase only: the heading test ignores case, and `Tag Manager` is a class.
    if (
      indent === 0 &&
      trimmed.startsWith('tag') &&
      isTagBlockHeading(trimmed)
    ) {
      result.diagnostics.push(
        makeDgmoError(lineNumber, NO_TAG_GROUPS_MESSAGE, 'warning')
      );
      currentClass = null;
      swallowingTagBlock = true;
      continue;
    }

    // Note annotation (§1.15): `note [text] [color]` indented under the
    // class it marks, + an optional indented body. Checked before options
    // and members, so a note is never swallowed as either. In column 1 it is
    // the removed `note <ClassName>` form, an error. `note -> X` is excluded.
    if (indent === 0 || currentClass) {
      const noteResult = tryCollectNote(
        lines,
        i,
        indent,
        indent > 0 && currentClass ? currentClass.name : null,
        palette,
        result.diagnostics,
        'class'
      );
      if (noteResult) {
        if (indent === 0) currentClass = null;
        contentStarted = true;
        if (noteResult.note) notes.push(noteResult.note);
        i = noteResult.lastIndex;
        continue;
      }
    }

    // First line: bare chart type + optional title (new syntax)
    if (!contentStarted && indent === 0 && i === 0) {
      const firstLine = parseFirstLine(trimmed);
      if (firstLine?.chartType === 'class') {
        if (firstLine.title) {
          result.title = firstLine.title;
          result.titleLineNumber = lineNumber;
        }
        continue;
      }
    }

    // Chart frame: subtitle, source, footnote, byline (#1827), column 1.
    if (parseChartFrameLine(result, raw, lineNumber, result.diagnostics)) {
      currentClass = null;
      continue;
    }

    // Options before content. Only a known option word is an option: a class
    // name may start lowercase (§2.2, decision #87), so `user account` is a class.
    if (!contentStarted && indent === 0 && /^[a-z]/.test(trimmed)) {
      if (trimmed.toLowerCase() === 'no-auto-color') {
        result.diagnostics.push(
          makeDgmoError(
            lineNumber,
            '"no-auto-color" was removed — colors are always auto-assigned from the palette; delete this line.',
            'warning'
          )
        );
        continue;
      }
      if (tryParseSharedOption(trimmed, options)) {
        continue;
      }
      const optMatch = trimmed.match(OPTION_NOCOLON_RE);
      if (optMatch) {
        // OPTION_NOCOLON_RE: [1]=key, [2]=value.
        const key = optMatch[1]!.toLowerCase();
        const inertMsg = ownValue(INERT_OPTIONS, key);
        if (inertMsg) {
          result.diagnostics.push(
            makeDgmoError(lineNumber, inertMsg, 'warning')
          );
          continue;
        }
      }
    }

    // Indented lines = relationships or members of current class
    if (indent > 0 && currentClass) {
      // Try indented relationship arrow: --|> TargetClass [label]
      // Captures: [1]=arrow [2]=quotedTarget [3]=bareTarget [4]=label
      const indentRel = trimmed.match(INDENT_REL_ARROW_RE);
      if (indentRel) {
        // INDENT_REL_ARROW_RE: [1]=arrow (always present on match).
        const arrow = indentRel[1]!;
        const rawTarget = (indentRel[2] ?? indentRel[3] ?? '').trim();
        // TD-18: resolve alias literal → canonical class name.
        const targetName = resolveAliasName(rawTarget) ?? rawTarget;
        const label = indentRel[4]?.trim();

        // One relationship per line (§1.7): `--|> A --|> B` would read
        // "A --|> B" as the target, or "--|> B" as the label.
        if (CLASS_ARROW_IN_TEXT_RE.test(`${rawTarget} ${label ?? ''}`)) {
          result.diagnostics.push(chainedArrows(lineNumber, trimmed, 'class'));
          continue;
        }

        getOrCreateClass(targetName, lineNumber);

        if (label) {
          result.diagnostics.push(
            ...validateLabelCharacters(label, lineNumber)
          );
        }
        result.relationships.push({
          source: currentClass.id,
          target: classId(targetName),
          // INDENT_REL_ARROW_RE only matches arrows present in ARROW_TO_TYPE.
          type: ARROW_TO_TYPE[arrow]!,
          ...(label && { label }),
          lineNumber,
        });
        continue;
      }

      // `-uses-> Port`: the label goes after a colon (§10.4, decision #91).
      const inArrow = trimmed.match(CLASS_IN_ARROW_LABEL_RE);
      if (inArrow) {
        const target = inArrow[2]?.trim() ?? 'Target';
        result.diagnostics.push(
          unsupportedArrow(
            lineNumber,
            `-${inArrow[1]!}->`,
            'class',
            CLASS_ARROWS,
            `A class relationship's label follows a colon: '-> ${target} : ${inArrow[1]!.trim()}'.`
          )
        );
        continue;
      }

      const bareLabel = trimmed.match(QUOTED_TARGET_BARE_LABEL_RE);
      if (bareLabel) {
        result.diagnostics.push(
          CLASS_ARROW_IN_TEXT_RE.test(` ${bareLabel[3]!}`)
            ? chainedArrows(lineNumber, trimmed, 'class')
            : unrecognizedLine(lineNumber, trimmed, {
                expected: `A class relationship's label follows a colon: '${bareLabel[1]!} "${bareLabel[2]!}" : ${bareLabel[3]!.trim()}'.`,
              })
        );
        continue;
      }

      const member = parseMember(
        trimmed,
        lineNumber,
        currentClass.modifier === 'enum'
      );
      if (member) {
        currentClass.members.push(member);
      }
      continue;
    }

    // At indent 0 — this ends any previous class context
    currentClass = null;
    contentStarted = true;

    // Reject top-level relationship arrows — must be indented under source class
    // Captures: [1]=qSrc [2]=bareSrc [3]=arrow [4]=qTarget [5]=bareTarget [6]=label
    // `Ship -uses-> Port`: indent it, and move the label after a colon.
    const flatInArrow = trimmed.match(FLAT_IN_ARROW_LABEL_RE);
    if (flatInArrow) {
      result.diagnostics.push(
        flatArrow(lineNumber, trimmed, 'class', 'class', {
          source: (flatInArrow[1] ?? flatInArrow[2] ?? '').trim(),
          rest: `-> ${flatInArrow[4]!.trim()} : ${flatInArrow[3]!.trim()}`,
        })!
      );
      continue;
    }
    const relArrow = trimmed.match(REL_ARROW_RE);
    if (relArrow) {
      const sourceName = (relArrow[1] ?? relArrow[2] ?? '').trim();
      const arrow = relArrow[3]!;
      result.diagnostics.push(
        flatArrow(lineNumber, trimmed, 'class', 'class', {
          source: sourceName,
          rest: trimmed.slice(trimmed.indexOf(arrow)),
        })!
      );
      continue;
    }

    // Try class declaration
    // Captures: [1]=modifier [2]=qName [3]=bareName [4]=qExt [5]=bareExt
    //   [6]=qImpl [7]=bareImpl [8]=color [9]=alias
    const classDecl = trimmed.match(CLASS_DECL_RE);
    if (classDecl) {
      const prefixModifier = classDecl[1] as ClassModifier | undefined;
      // The kind leads the name (§10.2, decision #86). A `[kind]` suffix —
      // after the name, or after the last `extends`/`implements` target —
      // sets no kind: it is dropped with a warning naming the leading form.
      // `(?<!\s)` keeps the lazy name from re-entering a long space run at
      // every position, which made the match O(n²) (#2281's growth sweep).
      const bare = [...classDecl] as (string | undefined)[];
      const tailAt = bare[7] !== undefined ? 7 : bare[6] ? 0 : 5;
      for (const at of [3, tailAt]) {
        const m = at ? bare[at]?.match(/^(.*?)(?<!\s)\s+\[([a-z]+)\]$/u) : null;
        const kind = m ? classKind(m[2]!) : null;
        if (!m || !kind) continue;
        bare[at] = m[1]!;
        const className = (bare[2] ?? bare[3] ?? '').trim();
        result.diagnostics.push(
          emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
            word: `[${m[2]!}]`,
            detail: `A class's kind goes before its name: '${kind} ${className}'. The suffix is dropped.`,
          })
        );
      }
      const name = (bare[2] ?? bare[3] ?? '').trim();
      // A misspelled `extends` matches the bare-name branch and becomes part
      // of the class name — say so (#2503).
      if (bare[3] !== undefined) {
        const typo = classKeywordTypo(name);
        if (typo) {
          result.diagnostics.push(
            emit(UNKNOWN_DIRECTIVE_DX, lineNumber, {
              ...typo,
              readAs: 'part of the class name',
            })
          );
        }
      }
      const extendsRaw = bare[4] ?? bare[5];
      const extendsParent = extendsRaw ? extendsRaw.trim() : undefined;
      // A bare `implements` target may be a comma-separated list — one
      // realization edge per interface (#2497). A quoted name is one name.
      const implementsList: string[] =
        bare[6] !== undefined
          ? [bare[6].trim()]
          : bare[7] !== undefined
            ? bare[7]
                .split(',')
                .map((s) => s.trim())
                .filter((s) => s.length > 0)
            : [];
      const modifier = prefixModifier;
      const colorName = classDecl[8]?.trim();
      const color = colorName
        ? resolveColorWithDiagnostic(
            colorName,
            lineNumber,
            result.diagnostics,
            palette
          )
        : undefined;

      const aliasLiteral = classDecl[9];

      // `extends` names a single parent; a list is an error, not a class
      // named "A, B" (#2497).
      const extendsIsList =
        classDecl[5] !== undefined && extendsParent?.includes(',') === true;
      if (extendsIsList) {
        result.diagnostics.push(
          makeDgmoError(
            lineNumber,
            `"${name}" extends more than one class ("${extendsParent}"). A class extends one parent; list interfaces after 'implements' instead.`,
            'error'
          )
        );
      }

      const node = getOrCreateClass(name, lineNumber);
      if (modifier) node.modifier = modifier;
      if (color) node.color = color;
      if (aliasLiteral)
        nameAliasMap.declare(aliasLiteral, classId(name), lineNumber);
      nameAliasMap.noteCanonical(classId(name), lineNumber);
      // Update line number to the declaration line (may have been created by relationship)
      node.lineNumber = lineNumber;

      // Inline extends creates an extends relationship — resolve alias.
      if (extendsParent && !extendsIsList) {
        const ext = resolveAliasName(extendsParent) ?? extendsParent;
        getOrCreateClass(ext, lineNumber);
        result.relationships.push({
          source: classId(name),
          target: classId(ext),
          type: 'extends',
          lineNumber,
        });
      }

      // Inline implements creates an implements relationship — resolve alias.
      for (const implementsInterface of implementsList) {
        const impl =
          resolveAliasName(implementsInterface) ?? implementsInterface;
        getOrCreateClass(impl, lineNumber);
        result.relationships.push({
          source: classId(name),
          target: classId(impl),
          type: 'implements',
          lineNumber,
        });
      }

      currentClass = node;
      continue;
    }

    // Catch-all: nothing matched this line
    {
      const diag = unrecognizedLine(lineNumber, trimmed, {
        expected: `Classes are names at indent 0 ('Ship'); members are indented and colon-typed ('+ name: string', '+ sail(): void'); relationships are indented arrows ('--|> Vessel'). (§10)`,
      });
      result.diagnostics.push(diag);
      result.error ??= formatDgmoError(diag);
    }
  }

  // Resolve note refs against class names (forward refs OK — runs after all
  // classes parsed). The id→note binding is recomputed in layout; this pass
  // only surfaces unknown/ambiguous/duplicate diagnostics.
  if (notes.length > 0) {
    result.notes = notes;
    resolveNotes(
      notes,
      result.classes.map((c) => ({ id: c.id, label: c.name })),
      result.diagnostics
    );
  }

  // Validation
  if (result.classes.length === 0 && !result.error) {
    const diag = makeDgmoError(
      1,
      'No classes found. Add class declarations like "ClassName" or "interface ClassName".'
    );
    result.diagnostics.push(diag);
    result.error = formatDgmoError(diag);
  }

  // Warn about isolated classes (not in any relationship)
  if (
    result.classes.length >= 2 &&
    result.relationships.length >= 1 &&
    !result.error
  ) {
    const connectedIds = new Set<string>();
    for (const rel of result.relationships) {
      // rel.source/target are class ids set via classId() at relationship parse
      // eslint-disable-next-line name-normalize/required-at-insertion
      connectedIds.add(rel.source);
      // eslint-disable-next-line name-normalize/required-at-insertion
      connectedIds.add(rel.target);
    }
    for (const cls of result.classes) {
      if (!connectedIds.has(cls.id)) {
        result.diagnostics.push(
          makeDgmoError(
            cls.lineNumber,
            `Class "${cls.name}" is not connected to any other class`,
            'warning'
          )
        );
      }
    }
  }

  // Alias namespace rules (§2A.2) — decidable only once the whole
  // source has been read.
  result.diagnostics.push(...nameAliasMap.finish());

  return result;
}

// ============================================================
// Detection helper
// ============================================================

/**
 * Detect if content looks like a class diagram without explicit `chart: class`.
 * Requires class-like patterns (capitalized names with modifiers or UML relationships).
 * Must not false-positive on flowcharts.
 */
export function looksLikeClassDiagram(content: string): boolean {
  const lines = content.split('\n');

  let hasModifier = false;
  let hasRelationship = false;
  let hasIndentedMember = false;
  let hasClassDecl = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    // Skip metadata
    if (/^(chart|title)\s*:/i.test(trimmed)) continue;
    // Skip new-style first line (bare chart type)
    if (/^class(\s|$)/i.test(trimmed)) continue;

    const indent = measureIndent(line);

    if (indent === 0) {
      // Check for bare modifier keyword: `abstract ClassName`, `interface ClassName`, `enum ClassName`
      if (
        /^(abstract|interface|enum)\s+[\p{Lu}\p{Lo}\p{Lt}][\p{L}\p{N}\p{M}_]*/iu.test(
          trimmed
        )
      ) {
        hasModifier = true;
        hasClassDecl = true;
      }
      // Check for inline extends/implements in class declaration
      if (
        /^[\p{Lu}\p{Lo}\p{Lt}][\p{L}\p{N}\p{M}_]*\s+(extends|implements)\s+[\p{Lu}\p{Lo}\p{Lt}]/u.test(
          trimmed
        )
      ) {
        hasRelationship = true;
        hasClassDecl = true;
      }
      // Check for relationship arrows
      if (REL_ARROW_RE.test(trimmed)) {
        hasRelationship = true;
      }
      // Check for plain class declaration (capitalized name only)
      if (CLASS_DECL_RE.test(trimmed)) {
        hasClassDecl = true;
      }
    } else {
      // Indented lines that look like members
      if (/^[+\-#]?\s*\w+.*[:(]/.test(trimmed)) {
        hasIndentedMember = true;
      }
      // Indented relationship arrows
      if (INDENT_REL_ARROW_RE.test(trimmed)) {
        hasRelationship = true;
      }
    }
  }

  // Require modifier OR (relationship + class-like declarations)
  // Modifier alone is strong enough signal
  if (hasModifier) return true;

  // Relationship keywords/arrows + at least one class declaration + member
  if (hasRelationship && hasClassDecl && hasIndentedMember) return true;

  return false;
}

// ============================================================
// Symbol extraction (for completion API)
// ============================================================

import type { DiagramSymbols } from '../completion-types';
import { ownValue } from '../utils/own-key';

/**
 * Extract class names (entities) from class diagram document text.
 * Used by the dgmo completion API for ghost hints and popup completions.
 */
export function extractSymbols(docText: string): DiagramSymbols {
  const entities: string[] = [];
  const seen = new Set<string>();
  let inMetadata = true;
  for (const rawLine of docText.split('\n')) {
    const line = rawLine.trim();
    // Skip old-style colon metadata and new-style first line / space-separated options
    if (
      inMetadata &&
      (/^[a-z-]+\s*:/i.test(line) || /^class(\s|$)/i.test(line))
    )
      continue;
    if (inMetadata && line.toLowerCase() === 'no-auto-color') continue;
    if (inMetadata && /^[a-z]/.test(line) && OPTION_NOCOLON_RE.test(line)) {
      const key = line.match(OPTION_NOCOLON_RE)![1]!.toLowerCase();
      if (ownValue(INERT_OPTIONS, key) !== undefined) continue;
    }
    if (inMetadata && recognizeGlobalBoolean(line)) continue;
    inMetadata = false;
    if (line.length === 0 || /^\s/.test(rawLine)) continue;
    const m = CLASS_DECL_RE.exec(line);
    if (m) {
      const name = (m[2] ?? m[3] ?? '').trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        entities.push(name);
      }
    }
  }
  return {
    kind: 'class',
    entities,
  };
}
