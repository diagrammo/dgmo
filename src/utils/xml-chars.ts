/**
 * Characters XML 1.0 forbids anywhere in a document (§2.2 `Char`): the C0
 * controls other than tab, LF and CR, U+FFFE, U+FFFF, and a lone surrogate
 * (with the `u` flag a paired surrogate is one astral code point, so only an
 * unpaired half matches `\uD800-\uDFFF`). No escape makes them legal — even
 * `&#1;` is rejected — so the only safe output is to drop them.
 */
const XML_ILLEGAL =
  // eslint-disable-next-line no-control-regex -- matching them is the point
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF\uD800-\uDFFF]/gu;

/**
 * Drop every XML-illegal character from a finished SVG string (#3524). A
 * control character typed into a title or a label otherwise lands in text and
 * `aria-label`, and an XML parser (resvg for PNG export, any `image/svg+xml`
 * consumer) rejects the whole document.
 */
export function stripXmlIllegalChars(svg: string): string {
  return svg.replace(XML_ILLEGAL, '');
}
