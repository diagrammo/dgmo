// SVG serialization (story 8.11 — cloud security audit follow-up).
//
// Renderers build a live DOM tree and hand back `svgEl.outerHTML`. That is the
// HTML serializer, which escapes `&` and `"` inside attribute values but
// deliberately leaves `<` and `>` alone — correct for HTML, where a quoted
// attribute value ends at its closing quote and angle brackets inside it are
// just characters.
//
// "Escapes `&`" describes jsdom and every browser. It is not something the DOM
// gives you: measured on 2026-08-07, at least one other implementation returns
// a bare `&` in an attribute value, which produces exactly the malformed
// document this file exists to prevent. So the `&` is escaped here too rather
// than assumed, and the pass is written to be a no-op on already-escaped
// output — see BARE_AMPERSAND.
//
// It stops being correct the moment the same bytes are served as XML. A user
// label like `A</text><script>…` lands verbatim in `data-name` /
// `data-emph-key` / `data-participant-id`, and while an HTML parser treats it as
// inert text (the audit confirmed there is no XSS here — quotes ARE escaped, so
// nothing escapes the attribute), an XML parser rejects the document outright.
// Anywhere a `.svg` is served as `image/svg+xml` or loaded through `<img>` —
// the R2 render cache, wrapper embeds, the planned `/r/:id.svg` endpoints — an
// unlucky label silently breaks the whole diagram.
//
// So this is a well-formedness fix, not an injection fix. The distinction
// matters for how far it needs to go: escaping the two characters is enough,
// and rewriting or stripping the label would corrupt tooltips and break the
// hover-matching that pairs `data-emph-key` with its legend entry.

/**
 * A `&` that does not already open a character reference.
 *
 * This lookahead is the whole reason the ampersand pass is safe to run on
 * output that was already escaped. jsdom and the browser turn a literal `&`
 * into `&amp;` themselves, so on their output every `&` is followed by
 * `amp;`/`lt;`/`#39;` and is skipped — the pass is a no-op and nothing
 * double-escapes into `&amp;amp;`. Only a raw `&` left behind by an
 * implementation that does not escape gets rewritten.
 *
 * The one thing it cannot see: a label whose literal text IS `&amp;`. From the
 * serialized string alone that is indistinguishable from an already-escaped
 * `&`, so it stays as-is and renders as `&`. Escaping it correctly would mean
 * inspecting attribute values on the live DOM instead of the output, i.e.
 * writing a serializer, which is a much larger change than this corner
 * deserves.
 */
import { LEGEND_PILL_TOGGLE_CLASS } from './legend-constants';
import { rememberLiveSvg } from './live-svg';

const BARE_AMPERSAND = /&(?![a-zA-Z][a-zA-Z0-9]*;|#\d+;|#[xX][0-9a-fA-F]+;)/g;

/**
 * Escape raw `<`, `>` and unescaped `&` inside attribute values of an
 * already-serialized SVG string, leaving element markup and text content
 * untouched.
 *
 * Safe to scan with a regex precisely because the HTML serializer has already
 * run: every attribute value is double-quoted and every `"` inside one is
 * already `&quot;`, so `"[^"]*"` cannot run past the end of a value.
 *
 * That holds only inside a start tag. Text content keeps a raw `"`, so a
 * label like `x a="` read as the start of an attribute and the value ran on
 * into the next real tag (#2790): the tags in between were escaped into text,
 * and a following attribute value, left raw by an older serializer, came out
 * as live markup such as `<img onerror=…>`. So the attribute pass runs only on
 * whole start tags, found first by START_TAG.
 *
 * The `&` case does not arise under jsdom or in a browser — both escape it, as
 * the note at the top of this file says. It arises under a DOM implementation
 * that follows HTML serialization rules less completely, where a label like
 * `Sailing & Rigging` reaches `data-node-path` as a bare `&` and an XML parser
 * rejects the whole document with `malformed entity reference`. Same class of
 * bug as the angle brackets, same fix, and it costs nothing to be defensive
 * about it here rather than to depend on the serializer's good behaviour.
 */
export function escapeAttributeMarkupChars(svg: string): string {
  return svg.replace(START_TAG, (tag) => tag.replace(ATTRIBUTE, escapeValue));
}

/**
 * A whole start tag in serializer output: `<name`, then ` attr="value"` pairs,
 * then `>` or `/>`. A value may hold a raw `<` or `>` but never a raw `"`, so
 * the match ends at the tag's own `>`. Text holds no raw `<` (the serializer
 * writes `&lt;`), so a match can only begin at a real tag.
 */
const START_TAG = /<[A-Za-z][^\s/>]*(?:\s+[^\s"'=/>]+="[^"]*")*\s*\/?>/g;

/**
 * ` name="value"` / ` xlink:href="value"` — attribute names in SVG may carry
 * a namespace prefix, a dot, or a dash.
 */
const ATTRIBUTE = /(\s[\w:.-]+=")([^"]*)"/g;

function escapeValue(match: string, prefix: string, value: string): string {
  // fast path
  if (!value.includes('<') && !value.includes('>') && !value.includes('&')) {
    return match;
  }
  // Ampersands first, so the `&` in a `&lt;` this pass just produced is
  // never a candidate for escaping.
  return `${prefix}${value
    .replace(BARE_AMPERSAND, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')}"`;
}

/**
 * Attributes whose value is a plain number that nobody reads at more than a
 * couple of decimal places. Deliberately NOT `d`, `points`, `transform`, `x`,
 * `y`, `width` or `height` — geometry is left exactly as the renderer computed
 * it, so this pass cannot move anything.
 */
const ROUNDED_ATTRS = /(\s(?:font-size|stroke-width|rx|ry)=")(-?\d+\.\d{3,})"/g;

/**
 * Opacities keep four decimals. Two is enough for the eye but not for the
 * arithmetic: `emphasis` dims a ribbon to `0.6 * EMPHASIS_DIM_OPACITY`, and
 * rounding that to `0.17` breaks the relationship the value encodes.
 */
const ROUNDED_OPACITY_ATTRS =
  /(\s(?:opacity|fill-opacity|stroke-opacity)=")(-?\d+\.\d{5,})"/g;

/**
 * Trim float noise out of the attributes that carry a plain magnitude.
 *
 * Computed sizes reached the output as `font-size="15.986159169550175"`,
 * `opacity="0.09999999999999998"` and `rx="11.760000000000002"` — seventeen
 * digits of a number whose first two mattered. It bloats every snapshot diff
 * and makes a real change hard to see among the noise.
 */
function roundMagnitudeAttrs(svg: string): string {
  const round =
    (re: RegExp, digits: number) =>
    (s: string): string =>
      s.replace(re, (_m, prefix: string, value: string) => {
        const n = Number(value);
        if (!Number.isFinite(n)) return `${prefix}${value}"`;
        return `${prefix}${String(Number(n.toFixed(digits)))}"`;
      });
  return round(ROUNDED_OPACITY_ATTRS, 4)(round(ROUNDED_ATTRS, 2)(svg));
}

/** Attributes that make a legend pill a keyboard button (`legend-d3.ts`). */
const LEGEND_PILL_BUTTON_ATTRS = [
  'role',
  'tabindex',
  'aria-label',
  'aria-pressed',
] as const;

/**
 * Serialize an SVG element to the string every renderer returns.
 *
 * The single place `outerHTML` is turned into shipped bytes, so the
 * well-formedness guarantee holds for every chart type rather than the ones
 * somebody remembered.
 *
 * It is also where a legend pill stops being a button (#1060). Shipped bytes
 * are static — a CLI file, a docs embed, an export — and their key handler is
 * gone, so a focusable pill would announce a control that does nothing. The
 * app's live preview renders into its own container and never comes through
 * here, so it keeps them.
 */
export function serializeSvg(svgEl: Element): string {
  for (const el of svgEl.querySelectorAll(`.${LEGEND_PILL_TOGGLE_CLASS}`)) {
    el.classList.remove(LEGEND_PILL_TOGGLE_CLASS);
    if (el.getAttribute('class') === '') el.removeAttribute('class');
    for (const attr of LEGEND_PILL_BUTTON_ATTRS) el.removeAttribute(attr);
  }
  // HTML serialization writes U+00A0 as &nbsp;, which is not an XML entity (#2293).
  const svg = roundMagnitudeAttrs(
    escapeAttributeMarkupChars(svgEl.outerHTML.replaceAll('&nbsp;', '&#160;'))
  );
  // The hover pass reads this tree rather than parsing the string back (#3525).
  rememberLiveSvg(svg, svgEl);
  return svg;
}
