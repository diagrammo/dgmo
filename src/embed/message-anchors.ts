/**
 * Message anchors for prose deep links (#2968): a page writes
 * `[step 9](#checkout-9)` and a click scrolls to message 9 of the block whose
 * `anchorId` is `checkout`, with no script.
 *
 * The anchor is the number `autonumber` draws (the owner's option 1), so a
 * diagram without `autonumber` gets none. A message's number is its place
 * among the SOURCE's messages — the renderer's own rule — so a message folded
 * out of the picture keeps its number and the ones after it do not move.
 *
 * Why the anchors are not ids on the messages themselves: a dual-colour block
 * draws the diagram twice and hides one copy with `display: none`, and a
 * browser does not scroll to an element that is not rendered. One id per
 * message would be a dead link in whichever theme hid its SVG; two would not be
 * valid HTML. So the anchors are one zero-height layer emitted BEFORE the
 * theme wrappers, each anchor placed at its message's height in the drawing.
 * The SVG is `width: 100%; height: auto`, so a point at `y` in the viewBox sits
 * at `y / viewBoxWidth` of the block's WIDTH below its top — exactly what a
 * percentage `margin-top` measures, in either theme, at any width. Styles are
 * inline so a page that never loaded the stylesheet still scrolls, and so an
 * export of the picture, which takes the SVG alone, carries none of it.
 */
import { parseSequenceDgmo } from '../sequence/parser';
import { escapeAttr } from './escape';

/** A usable HTML id stem: a letter, then letters, digits, `-` or `_`. */
const ANCHOR_ID = /^[A-Za-z][A-Za-z0-9_-]*$/;

export function isValidAnchorId(id: string): boolean {
  return ANCHOR_ID.test(id);
}

/** One `<rect class="message-hit-area" …>` tag of the drawn SVG. */
const HIT_AREA = /<rect\b[^>]*\bclass="message-hit-area"[^>]*>/g;

function attr(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

/**
 * The anchor layer for one block, or `''` when there is nothing to anchor: not
 * a sequence diagram, no `autonumber`, or no message drawn. `svg` is the block's
 * first drawn SVG (both themes share one layout).
 */
export function messageAnchorLayer(
  source: string,
  svg: string,
  anchorId: string
): string {
  const parsed = parseSequenceDgmo(source);
  if (parsed.options['autonumber']?.toLowerCase() !== 'on') return '';
  const numberByLine = new Map(
    parsed.messages.map((message, index) => [message.lineNumber, index + 1])
  );

  const viewBox = /<svg\b[^>]*\sviewBox="([^"]+)"/.exec(svg)?.[1];
  const box = viewBox
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box?.length !== 4 || !(box[2]! > 0)) return '';
  const [, minY, width] = box as [number, number, number, number];

  // The first drawn row of each numbered message: a self-call or a reply draws
  // a second hit area on the same line, and the link should land on the first.
  const topByNumber = new Map<number, number>();
  for (const match of svg.matchAll(HIT_AREA)) {
    const tag = match[0];
    const line = Number(attr(tag, 'data-line-number'));
    const y = Number(attr(tag, 'y'));
    const n = numberByLine.get(line);
    if (n === undefined || !Number.isFinite(y) || topByNumber.has(n)) continue;
    topByNumber.set(n, y);
  }
  if (topByNumber.size === 0) return '';

  const spans = [...topByNumber]
    .sort(([a], [b]) => a - b)
    .map(([n, y]) => {
      const pct = (((y - minY) / width) * 100).toFixed(3);
      return `<span id="${escapeAttr(`${anchorId}-${n}`)}" style="position:absolute;left:0;top:0;width:1px;height:1px;margin-top:${pct}%"></span>`;
    })
    .join('');
  return `<div class="dgmo-anchors" aria-hidden="true" style="position:relative;height:0">${spans}</div>`;
}
