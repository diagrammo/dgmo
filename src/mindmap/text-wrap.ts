// ============================================================
// Mindmap Text Wrapping
// ============================================================
//
// Shared logic for wrapping node labels and descriptions into
// multiple lines. Used by both layout (for sizing) and renderer
// (for drawing). Ensures both agree on line breaks and font size.

import { preprocessDescriptionLine } from '../utils/description-helpers';
import {
  parseInlineMarkdown,
  truncateBareUrl,
  type InlineSpan,
} from '../utils/inline-markdown';
import {
  LABEL_BREAK_ESCAPE,
  measureText,
  splitLabelBreaks,
  truncateText,
} from '../utils/text-measure';

const H_PAD = 16; // 8px padding each side
const MAX_LABEL_LINES = 3;
/** Lines a mindmap label may grow to at the smallest type before it is cut:
 *  enough for 80 characters of the widest Latin glyph (W) in the narrowest
 *  node (#1843). Longer labels keep the ellipsis and the full-text tooltip. */
const MAX_WRAPPED_LABEL_LINES = 8;
const MAX_DESC_LINES = 2;

/** The token that ends a line where the author typed `\n`. */
const BREAK = '\n';

/** Split text into tokens, keeping hyphens attached to the left word. */
function tokenize(text: string): string[] {
  // An author's `\n` (#3504) becomes a BREAK token between its pieces.
  if (text.includes(LABEL_BREAK_ESCAPE)) {
    return splitLabelBreaks(text).flatMap((piece, i) =>
      i === 0 ? tokenize(piece) : [BREAK, ...tokenize(piece)]
    );
  }
  const tokens: string[] = [];
  // Split on spaces, and after hyphens (keep hyphen with left token)
  const parts = text.split(/(\s+)/);
  for (const part of parts) {
    if (/^\s+$/.test(part)) continue; // skip whitespace tokens
    // Further split on hyphens: "well-known" → ["well-", "known"]
    const hyphenParts = part.split(/(?<=-)(?=\S)/);
    tokens.push(...hyphenParts);
  }
  return tokens;
}

/**
 * Wrap text into lines that fit within maxWidth at the given fontSize.
 * Returns null if the text doesn't fit within maxLines.
 */
function tryWrap(
  tokens: string[],
  maxWidth: number,
  fontSize: number,
  maxLines: number,
  bold: boolean
): string[] | null {
  const availWidth = maxWidth - H_PAD;

  const lines: string[] = [];
  let currentLine = '';

  for (const token of tokens) {
    if (token === BREAK) {
      lines.push(currentLine);
      if (lines.length >= maxLines) return null;
      currentLine = '';
      continue;
    }
    // After a hyphen-ending token, don't add a space
    const sep = currentLine && !currentLine.endsWith('-') ? ' ' : '';
    const candidate = currentLine + sep + token;

    if (measureText(candidate, fontSize, { bold }) <= availWidth) {
      currentLine = candidate;
    } else if (!currentLine) {
      // Single token exceeds line — force it onto this line (will be truncated later if needed)
      currentLine = token;
    } else {
      // Push current line, start new one
      lines.push(currentLine);
      if (lines.length >= maxLines) {
        // Can't fit — return null to signal overflow
        return null;
      }
      currentLine = token;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }

  if (lines.length > maxLines) return null;
  return lines;
}

/** Break a token wider than availWidth into pieces that each fit it. A piece
 *  is at least one character, so a node narrower than one glyph still ends. */
function splitWideToken(
  token: string,
  availWidth: number,
  fontSize: number,
  bold: boolean
): string[] {
  if (measureText(token, fontSize, { bold }) <= availWidth) return [token];
  const pieces: string[] = [];
  let piece = '';
  for (const ch of Array.from(token)) {
    if (piece && measureText(piece + ch, fontSize, { bold }) > availWidth) {
      pieces.push(piece);
      piece = ch;
    } else {
      piece += ch;
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/** Truncate the last line of a lines array with ellipsis to fit maxWidth. */
function truncateLastLine(
  lines: string[],
  maxWidth: number,
  fontSize: number,
  bold: boolean
): string[] {
  const availWidth = maxWidth - H_PAD;

  const result = [...lines];
  // In-bounds: caller passes non-empty lines; tryWrap returns at least one line.
  const last = result[result.length - 1]!;
  if (measureText(last, fontSize, { bold }) > availWidth) {
    result[result.length - 1] = truncateText(last, fontSize, availWidth, {
      bold,
    });
  }
  return result;
}

interface WrapResult {
  lines: string[];
  fontSize: number;
}

/**
 * Wrap text to fit within a node of the given maxWidth.
 * Tries wrapping at baseFontSize first. If text doesn't fit within
 * maxLines, reduces font size by 1px at a time down to minFontSize.
 * As a last resort, truncates the final line with an ellipsis. With
 * `overflow: 'wrap'` it first breaks a token wider than the node between
 * characters and lets the text grow to MAX_WRAPPED_LABEL_LINES lines, so only
 * text longer than that is cut.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  baseFontSize: number,
  minFontSize: number,
  maxLines: number = MAX_LABEL_LINES,
  /** True where the renderer draws this text at 700 — only the root node's
   *  label is; every other label and every description line is regular. */
  bold = false,
  overflow: 'ellipsis' | 'wrap' = 'ellipsis'
): WrapResult {
  if (!text) return { lines: [''], fontSize: baseFontSize };

  const tokens = tokenize(text);

  // Try at each font size from base down to min
  for (let fs = baseFontSize; fs >= minFontSize; fs--) {
    const lines = tryWrap(tokens, maxWidth, fs, maxLines, bold);
    // In 'wrap' mode a line still wider than the node (one long token) does
    // not fit either: shrink, and at the last resort break the token.
    const fits =
      lines !== null &&
      (overflow === 'ellipsis' ||
        lines.every((l) => measureText(l, fs, { bold }) <= maxWidth - H_PAD));
    if (lines && fits) {
      // Ensure each line fits (truncate overly long single tokens)
      return {
        lines: truncateLastLine(lines, maxWidth, fs, bold),
        fontSize: fs,
      };
    }
  }

  // In 'wrap' mode the last resort breaks over-wide tokens and allows up to
  // MAX_WRAPPED_LABEL_LINES lines; only text longer than that is cut.
  const lastTokens =
    overflow === 'wrap'
      ? tokens.flatMap((t) =>
          t === BREAK
            ? [t]
            : splitWideToken(t, maxWidth - H_PAD, minFontSize, bold)
        )
      : tokens;
  const lastMaxLines =
    overflow === 'wrap'
      ? Math.max(maxLines, MAX_WRAPPED_LABEL_LINES)
      : maxLines;

  // Last resort: wrap at minFontSize with unlimited lines, then take first lastMaxLines
  const allLines = tryWrap(lastTokens, maxWidth, minFontSize, 999, bold) ?? [
    text,
  ];
  const capped = allLines.slice(0, lastMaxLines);
  const truncated = truncateLastLine(capped, maxWidth, minFontSize, bold);
  // If we dropped lines, append ellipsis to indicate overflow
  if (allLines.length > lastMaxLines) {
    // In-bounds: truncated is derived from allLines which has at least one entry (allLines.length > maxLines >= 0).
    const last = truncated[truncated.length - 1]!;
    if (!last.endsWith('\u2026')) {
      const availWidth = maxWidth - H_PAD;
      // If appending an ellipsis would overflow, truncate to fit; otherwise
      // just append it to signal that lines were dropped.
      if (measureText(last + '\u2026', minFontSize, { bold }) > availWidth) {
        truncated[truncated.length - 1] = truncateText(
          last,
          minFontSize,
          availWidth,
          { bold }
        );
      } else {
        truncated[truncated.length - 1] = last + '\u2026';
      }
    }
  }
  return {
    lines: truncated,
    fontSize: minFontSize,
  };
}

// ============================================================
// Compute full node text layout (shared between layout + renderer)
// ============================================================

const ROOT_FONT_SIZE = 17;
const MIN_FONT_SIZE = 9;
const FONT_STEP = 3;
const DESC_FONT_SIZE = 10;

function labelFontSize(depth: number): number {
  return Math.max(MIN_FONT_SIZE, ROOT_FONT_SIZE - depth * FONT_STEP);
}

/**
 * The width a node needs to draw its label and description on one line each:
 * the widest of them plus the node's side padding. Layout lets a node grow
 * toward this, up to a cap, when the canvas has width to spare (#2565).
 */
export function naturalNodeWidth(
  label: string,
  description: readonly string[] | undefined,
  depth: number,
  hideDescriptions: boolean
): number {
  let widest = measureText(label, labelFontSize(depth), { bold: depth === 0 });
  if (!hideDescriptions && description) {
    for (const raw of description) {
      widest = Math.max(
        widest,
        measureText(preprocessDescriptionLine(raw), DESC_FONT_SIZE)
      );
    }
  }
  // One spare pixel: a label that measures exactly the box must not wrap.
  return Math.ceil(widest) + H_PAD + 1;
}

interface NodeTextLayout {
  /** The label as drawn, one string a line, with no markdown markers. */
  labelLines: string[];
  /** The label's whole drawn text: the source with its markdown markers and
   *  link targets removed. Equal to the source for a label without markdown. */
  labelText: string;
  /** Per line, the styled runs to draw. Absent for a label without markdown. */
  labelRuns?: InlineSpan[][];
  labelFontSize: number;
  descLines: string[];
  descFontSize: number;
}

const isStyled = (s: InlineSpan): boolean =>
  s.bold === true ||
  s.italic === true ||
  s.code === true ||
  s.href !== undefined;

/**
 * The spans a label draws, or null when it carries no inline markdown. A bare
 * URL takes its shortened display text here, so wrapping measures what is
 * drawn.
 */
function labelSpans(label: string): InlineSpan[] | null {
  const spans = parseInlineMarkdown(label);
  if (!spans.some(isStyled)) return null;
  return spans.map((s) => {
    const bareUrl =
      s.href !== undefined &&
      (s.text === s.href || `https://${s.text}` === s.href);
    return bareUrl ? { ...s, text: truncateBareUrl(s.text) } : s;
  });
}

/** The text a label draws: its source with markdown markers and link targets removed. */
export function labelPlainText(label: string): string {
  const spans = labelSpans(label);
  return spans ? spans.map((s) => s.text).join('') : label;
}

/**
 * Give each wrapped line back the styles of the spans its characters came
 * from. Wrapping only moves characters between lines and collapses spaces, so
 * the lines are walked against the span text in order; an ellipsis added by a
 * cut takes the style of the character before it.
 */
function runsForLines(
  lines: readonly string[],
  spans: readonly InlineSpan[]
): InlineSpan[][] {
  const stream: { ch: string; span: number }[] = [];
  spans.forEach((s, span) => {
    for (const ch of Array.from(s.text)) stream.push({ ch, span });
  });
  const isSpace = (ch: string): boolean => /\s/.test(ch);
  let pos = 0;
  let last = 0;
  return lines.map((line) => {
    const runs: InlineSpan[] = [];
    let runSpan = -1;
    const push = (ch: string, span: number): void => {
      const open = runs[runs.length - 1];
      if (open && runSpan === span) {
        open.text += ch;
        return;
      }
      // In-bounds: span indexes come from `stream`, built from `spans`.
      runs.push({ ...spans[span]!, text: ch });
      runSpan = span;
    };
    for (const ch of Array.from(line)) {
      const at = stream[pos];
      if (isSpace(ch)) {
        push(ch, at && isSpace(at.ch) ? at.span : last);
        continue;
      }
      while (pos < stream.length && isSpace(stream[pos]!.ch)) pos++;
      const next = stream[pos];
      if (next?.ch === ch) {
        last = next.span;
        pos++;
      }
      push(ch, last);
    }
    return runs;
  });
}

/**
 * Compute wrapped text layout for a mindmap node.
 * Called by both layout (for height) and renderer (for drawing).
 */
export function computeNodeText(
  label: string,
  description: readonly string[] | undefined,
  depth: number,
  nodeWidth: number,
  hideDescriptions: boolean
): NodeTextLayout {
  const baseFontSize = labelFontSize(depth);
  // A label takes the same inline markdown as a description (#2563). It is
  // wrapped as the text it draws, so markers and link targets take no width.
  const spans = labelSpans(label);
  const labelText = spans ? spans.map((s) => s.text).join('') : label;
  const labelResult = wrapText(
    labelText,
    nodeWidth,
    baseFontSize,
    MIN_FONT_SIZE,
    MAX_LABEL_LINES,
    // The renderer draws the root node's label bold and every other label
    // normal, and a mindmap has exactly one node at depth 0. A label with a
    // bold span is measured bold throughout, so the bold words cannot overrun.
    depth === 0 || !!spans?.some((s) => s.bold),
    // Past MAX_LABEL_LINES at the smallest type a label grows taller rather
    // than being cut, up to MAX_WRAPPED_LABEL_LINES (#1843). Descriptions
    // keep their cap.
    'wrap'
  );

  const descLines: string[] = [];
  let descFontSize = DESC_FONT_SIZE;
  if (!hideDescriptions && description && description.length > 0) {
    // Wrap each description line independently so bullets and line breaks are preserved.
    // Cap total output lines at MAX_DESC_LINES across all input lines.
    let remaining = MAX_DESC_LINES;
    for (const rawLine of description) {
      if (remaining <= 0) break;
      const line = preprocessDescriptionLine(rawLine);
      const lineResult = wrapText(
        line,
        nodeWidth,
        DESC_FONT_SIZE,
        DESC_FONT_SIZE,
        remaining
      );
      descLines.push(...lineResult.lines);
      remaining -= lineResult.lines.length;
      descFontSize = lineResult.fontSize;
    }
  }

  return {
    labelLines: labelResult.lines,
    labelText,
    ...(spans && { labelRuns: runsForLines(labelResult.lines, spans) }),
    labelFontSize: labelResult.fontSize,
    descLines,
    descFontSize,
  };
}
