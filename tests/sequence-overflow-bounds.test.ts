import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import { measureText } from '../src/utils/text-measure';
import { getPalette } from '../src/palettes';

// Set up jsdom globals for D3
let doc: Document;
beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  doc = win.document;
  for (const [k, v] of Object.entries({
    document: doc,
    window: win,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
  })) {
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
  }
});

// Many participants + long message labels force a tight scale factor (the app's
// live-preview path, which — unlike CLI export — does NOT pass exportWidth).
// A long first-message label overhangs left of the first lifeline and a long
// self-message label overhangs right of the last activation. Both must stay
// inside the viewBox.
const WIDE_SEQ = `sequence Availability Call
tag Layer as l
  Client blue
  API green
  Service yellow
  Inventory orange
  Domain purple

[Client]
  Caller l: Client

[API]
  AvailabilityV2Resource l: API
  AvailabilityRequestFactory l: API
  AvailabilityV2DataBeanFactory l: API
  BindingBeanFactory l: API

[Domain]
  ApiContextHolder l: Domain
  EventCache l: Domain
  SalesGroupCache l: Domain
  AppContextHolder l: Domain

[Service]
  EventService l: Service

[Inventory]
  InventoryService l: Inventory
  EventInventoryManager l: Inventory
  AvailabilityCache l: Inventory

Caller -GET /availability/events/{eventId}-> AvailabilityV2Resource
AvailabilityV2Resource -normalized query map-> ApiContextHolder
AvailabilityV2Resource -create request-> AvailabilityRequestFactory
AvailabilityV2Resource -getEvent(eventId)-> EventCache
AvailabilityV2Resource -getAvailabilityMap(request)-> EventService
EventService -getEventInventoryManager(eventId)-> InventoryService
InventoryService -getAvailability(criteria)-> EventInventoryManager
EventInventoryManager -lookup-> AvailabilityCache
EventInventoryManager -build summaries by availability type-> EventInventoryManager
EventInventoryManager -store wrapper-> AvailabilityCache`;

function renderAtWidth(input: string, width: number): SVGSVGElement {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  (
    container as unknown as { getBoundingClientRect: () => DOMRect }
  ).getBoundingClientRect = () =>
    ({
      width,
      height: 700,
      top: 0,
      left: 0,
      right: width,
      bottom: 700,
      x: 0,
      y: 0,
      toJSON() {},
    }) as DOMRect;
  doc.body.appendChild(container);
  // No exportWidth → the scale-to-fit path the app uses.
  renderSequenceDiagram(container, parsed, getPalette('slate').light, false);
  const svg = container.querySelector('svg')!;
  doc.body.removeChild(container);
  return svg as unknown as SVGSVGElement;
}

/**
 * Every line a message label draws: its `<tspan>`s once it wraps (#2977),
 * else the `<text>` itself. Each line is measured on its own, since a wrapped
 * label is only as wide as its widest line.
 */
function drawnLabelLines(
  svg: SVGSVGElement
): { el: Element; x: number; text: string }[] {
  const out: { el: Element; x: number; text: string }[] = [];
  for (const el of svg.querySelectorAll('text.message-label')) {
    const spans = [...el.querySelectorAll('tspan')];
    if (spans.length === 0) {
      out.push({
        el,
        x: parseFloat(el.getAttribute('x')!),
        text: el.textContent ?? '',
      });
    }
    for (const span of spans) {
      out.push({
        el,
        x: parseFloat(span.getAttribute('x')!),
        text: span.textContent ?? '',
      });
    }
  }
  return out;
}

describe('sequence message-label overflow bounds', () => {
  // Sweep container widths: below-, at-, and above-fit all exercise the
  // scale-clamp + pad-convergence paths.
  for (const width of [600, 800, 1100, 1500]) {
    it(`keeps every message label inside the viewBox at width ${width}`, () => {
      const svg = renderAtWidth(WIDE_SEQ, width);
      const [, , vbW] = svg.getAttribute('viewBox')!.split(' ').map(Number);
      expect(vbW).toBeGreaterThan(0);

      for (const { el, x, text } of drawnLabelLines(svg)) {
        const fontSize = parseFloat(el.getAttribute('font-size')!);
        const anchor = el.getAttribute('text-anchor');
        const w = measureText(text, fontSize);
        const left =
          anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
        const right =
          anchor === 'middle' ? x + w / 2 : anchor === 'end' ? x : x + w;
        expect(left, `left edge of "${text}"`).toBeGreaterThanOrEqual(0);
        expect(right, `right edge of "${text}"`).toBeLessThanOrEqual(vbW!);
      }
    });
  }
});

// The in-app report (#1510), verbatim: trailing spaces and all, since any
// change to a label's length moves the fit. Three groups and wide margins,
// but well above the scale floor — the first-pass factor fit only
// `participants × gap`, so the margins pushed the canvas ~12px past the
// container and the preview scrolled sideways.
const REPORTED_SEQ = `sequence GAEv2

tag Owner as o
  MLB
  NEC blue

ProVenue position: -1
ACP/NIDP position: -2
ACPL position: -3
GalleryDB is a cache position: -4
FacialMatch position: -5

[Edge]
  Camera
  GAESW
  FanScreen
  [NEC] o: NEC
    ZMQ
    FacialCapture

[IT Closet] o: NEC
  ACPL
  FacialMatch
  GalleryDB

[Cloud]
  [NEC] o: NEC
    ACP/NIDP
  ProVenue

== Event Setup ==
ProVenue -Create Galleries -> ACP/NIDP
note left
  - All Galleries
  - All Parks
ACP/NIDP -ingest -> ACPL
note left
  - Active Galleries
  - Specific Park

ACPL -save -> GalleryDB
GalleryDB -sync -> FacialMatch

== Ingress == 
Fan -> Camera
Camera -liveStream -> FanScreen
Camera -liveStream -> FacialCapture

FacialCapture -findMatch (template) -> FacialMatch

FacialMatch -personId -> FacialCapture
FacialCapture -faceImage + personId -> ZMQ

ZMQ -faceImage + personId -> GAESW
GAESW -validate personId -> ProVenue
GAESW -showGreen -> FanScreen
FanScreen -> Fan`;

describe('sequence canvas width fits the container', () => {
  for (const width of [1046, 1400]) {
    it(`is no wider than a ${width}px container`, () => {
      const svg = renderAtWidth(REPORTED_SEQ, width);
      const [, , vbW] = svg.getAttribute('viewBox')!.split(' ').map(Number);
      expect(svg.getAttribute('width')).not.toBe('100%');
      expect(Number(svg.getAttribute('width'))).toBeLessThanOrEqual(width);
      expect(vbW).toBeLessThanOrEqual(width);
    });
  }
});

// Sentence-length labels at fixed 12px do not shrink with the factor, so a
// proportional refit crawled and stopped short (a fixed 476px canvas in a
// 450px container), and a canvas fitted to its container clipped a label 3px
// past its edge (#1510 review). From stress/sequence/long-labels--participants-and-messages.dgmo.
const LONG_LABEL_SEQ = `sequence Order Fulfilment
Customer Mobile Application
Order Management Service (EU region)
Warehouse Robotics Controller
Customer Mobile Application -submit order with saved card and default shipping address-> Order Management Service (EU region)
Order Management Service (EU region) -reserve stock across both fulfilment centres, preferring the nearest-> Warehouse Robotics Controller
Warehouse Robotics Controller -reservation confirmed-> Order Management Service (EU region)
Order Management Service (EU region) -push notification: your order is confirmed and will ship tomorrow-> Customer Mobile Application`;

describe('sequence canvas fit with sentence-length labels', () => {
  for (const width of [430, 443, 450, 456, 469, 482, 495, 520]) {
    it(`never scrolls sideways or clips a label at ${width}px`, () => {
      const svg = renderAtWidth(LONG_LABEL_SEQ, width);
      const [, , vbW] = svg.getAttribute('viewBox')!.split(' ').map(Number);
      // Either fixed and no wider than the container, or fluid at the floor.
      const attrW = svg.getAttribute('width');
      if (attrW !== '100%') expect(Number(attrW)).toBeLessThanOrEqual(width);
      for (const { el, x, text } of drawnLabelLines(svg)) {
        const fontSize = parseFloat(el.getAttribute('font-size')!);
        const w = measureText(text, fontSize);
        const anchor = el.getAttribute('text-anchor');
        const left =
          anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
        const right =
          anchor === 'middle' ? x + w / 2 : anchor === 'end' ? x : x + w;
        expect(left, `left of "${text}"`).toBeGreaterThanOrEqual(0);
        expect(right, `right of "${text}"`).toBeLessThanOrEqual(vbW!);
      }
    });
  }
});
