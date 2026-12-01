// ============================================================
// Inline Markdown — shared parsing + SVG rendering for text fields
// ============================================================

import type * as d3Selection from 'd3-selection';
import type { PaletteColors } from '../palettes';
import { safeHref } from './safe-href';
import { MONO_FAMILY } from '../fonts';

export interface InlineSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  href?: string;
}

export function parseInlineMarkdown(text: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  // The link branch must fail fast: link text stops at the next bracket and
  // the URL at the next unbalanced paren, so a line of `[` or `[](` costs one
  // pass. With lazy `.+?` in both parts it scanned the rest of the line again from
  // every `[` and every `](` — quadratic for `[`, cubic for `[](` (#1557). A
  // `[` that opens no link is kept as text (the last alternative of group 9).
  // An underscore between two letters or digits is never a marker: it is
  // kept as text (the last alternative of group 9), so `user_id to order_id`
  // draws as typed (#2563). Italic text between underscores stops at the next
  // underscore, so a line of openers with no closer still costs one pass. Any
  // other marker that opens no span is dropped, as before: a renderer that
  // wraps a bold phrase onto two lines relies on that to hide the two halves.
  const regex =
    /\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|(?<![\p{L}\p{N}])_([^_]+?)_(?![\p{L}\p{N}])|`(.+?)`|\[([^[\]\n\r]+)\]\(((?:[^()\n\r]|\([^()\n\r]*\))+)\)|(https?:\/\/[^\s)>\]]+|www\.[^\s)>\]]+)|([^*_`[]+?(?=https?:\/\/|www\.|$)|[^*_`[]+|\[|(?<=[\p{L}\p{N}])_(?=[\p{L}\p{N}]))/gu;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match[1])
      spans.push({ text: match[1], bold: true }); // **bold**
    else if (match[2])
      spans.push({ text: match[2], bold: true }); // __bold__
    else if (match[3])
      spans.push({ text: match[3], italic: true }); // *italic*
    else if (match[4])
      spans.push({ text: match[4], italic: true }); // _italic_
    else if (match[5])
      spans.push({ text: match[5], code: true }); // `code`
    else if (match[6])
      spans.push({
        text: match[6],
        ...(match[7] !== undefined && { href: match[7] }),
      });
    // [text](url)
    else if (match[8]) {
      // bare URL
      const url = match[8];
      const href = url.startsWith('www.') ? `https://${url}` : url;
      spans.push({ text: url, href });
    } else if (match[9]) spans.push({ text: match[9] }); // plain text
  }
  return spans;
}

const BARE_URL_MAX_DISPLAY = 35;

export function truncateBareUrl(url: string): string {
  const stripped = url.replace(/^https?:\/\//, '').replace(/^www\./, '');
  if (stripped.length <= BARE_URL_MAX_DISPLAY) return stripped;
  return stripped.slice(0, BARE_URL_MAX_DISPLAY - 1) + '\u2026';
}

/**
 * Display text for an inline-markdown string: link targets dropped, bare URLs
 * shortened the way {@link renderInlineText} draws them, and emphasis/code
 * markers removed.
 *
 * Measure with this before wrapping — the raw source is wider than what the
 * reader sees (`**bold**` carries four characters that never render), so
 * measuring it breaks lines early. Marker removal is deliberately
 * unbalanced-tolerant: a wrapper measures partial strings, and the closing
 * `**` of a phrase routinely sits in a word that has not been added yet.
 */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^[\]\n\r]+)\]\((?:[^()\n\r]|\([^()\n\r]*\))+\)/g, '$1')
    .replace(/https?:\/\/[^\s)>\]]+|www\.[^\s)>\]]+/g, (u) =>
      truncateBareUrl(u)
    )
    .replace(/\*\*|__|[*_`]/g, '');
}

type InlineTextHost = d3Selection.Selection<
  SVGTextElement | SVGTSpanElement,
  unknown,
  null,
  undefined
>;

export function renderInlineText(
  textEl: InlineTextHost,
  text: string,
  palette: PaletteColors,
  fontSize?: number
): void {
  renderInlineSpans(textEl, parseInlineMarkdown(text), palette, fontSize);
}

/** Draw already-parsed spans into a `<text>` or a line's `<tspan>`. */
export function renderInlineSpans(
  textEl: InlineTextHost,
  spans: readonly InlineSpan[],
  palette: PaletteColors,
  fontSize?: number
): void {
  for (const span of spans) {
    if (span.href) {
      // Bare URLs (text === href or href with https:// prepended) get truncated display;
      // markdown links [text](url) keep their user-chosen text as-is.
      const isBareUrl =
        span.text === span.href || `https://${span.text}` === span.href;
      const display = isBareUrl ? truncateBareUrl(span.text) : span.text;
      const safe = safeHref(span.href);
      if (safe !== null) {
        const a = textEl.append('a').attr('href', safe);
        a.append('tspan')
          .text(display)
          .attr('fill', palette.primary)
          .style('text-decoration', 'underline');
      } else {
        // Disallowed protocol — render as inert text, no anchor.
        textEl
          .append('tspan')
          .text(display)
          .attr('fill', palette.primary)
          .style('text-decoration', 'underline');
      }
    } else {
      const tspan = textEl.append('tspan').text(span.text);
      if (span.bold) tspan.attr('font-weight', 'bold');
      if (span.italic) tspan.attr('font-style', 'italic');
      if (span.code) {
        tspan.attr('font-family', MONO_FAMILY);
        if (fontSize) tspan.attr('font-size', fontSize - 1);
      }
    }
  }
}
