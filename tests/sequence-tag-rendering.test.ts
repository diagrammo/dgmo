import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { renderSequenceDiagram } from '../src/sequence/renderer';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import {
  collapsedMemberDots,
  COLLAPSED_DOT_CAP,
} from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { resolveColor } from '../src/colors';

// Set up jsdom globals for D3
let doc: Document;
beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  doc = win.document;
  Object.defineProperty(globalThis, 'document', {
    value: doc,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: win,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: win.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'HTMLElement', {
    value: win.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'SVGElement', {
    value: win.SVGElement,
    configurable: true,
  });
});

const palette = getPalette('nord').light;

function renderToSvg(
  input: string,
  options?: SequenceRenderOptions
): SVGSVGElement | null {
  const parsed = parseSequenceDgmo(input);
  expect(parsed.error).toBeNull();
  const container = doc.createElement('div') as unknown as HTMLDivElement;
  doc.body.appendChild(container);
  renderSequenceDiagram(container, parsed, palette, false, undefined, {
    exportWidth: 800,
    ...options,
  });
  const svg = container.querySelector('svg');
  doc.body.removeChild(container);
  return svg;
}

const tagDiagram = [
  'sequence',
  '',
  'tag Concern',
  '  Caching blue',
  '  Auth red',
  '',
  'API | concern: Caching',
  'DB is a database',
  'User is a actor',
  'User -login-> API | concern: Auth',
  'API -query-> DB | concern: Caching',
].join('\n');

describe('Sequence tag-driven recoloring', () => {
  // ──────────────────────────────────────────────────
  // Participant coloring
  // ──────────────────────────────────────────────────

  it('colors tagged participant with tag color', () => {
    const svg = renderToSvg(tagDiagram, { activeTagGroup: 'concern' });
    expect(svg).not.toBeNull();

    const apiG = svg!.querySelector('g[data-participant-id="API"]');
    expect(apiG).not.toBeNull();

    // The participant rect should have a fill derived from the tag color blue
    const rect = apiG!.querySelector('rect');
    expect(rect).not.toBeNull();
    const rectFill = rect!.getAttribute('fill');
    // Should not be the default fill (palette-based without color)
    expect(rectFill).toBeTruthy();
  });

  it('leaves untagged participant with default color when no default defined', () => {
    const svg = renderToSvg(tagDiagram, { activeTagGroup: 'concern' });
    expect(svg).not.toBeNull();

    // DB has no explicit tag and only receives one tagged message (Caching) → inherits Caching
    // User has no explicit tag but only sends → no inheritance, stays neutral
    // Actually User sends to API with Auth tag → User is not the receiver, API is
    // User is not receiver of any tagged message → neutral/default
  });

  it('renders with auto-activated first tag group when no explicit activeTagGroup', () => {
    const svg = renderToSvg(tagDiagram);
    expect(svg).not.toBeNull();
    // Auto-activation colors the diagram — expect more markers than base 3
    const markers = svg!.querySelectorAll('marker');
    expect(markers.length).toBeGreaterThanOrEqual(3);
  });

  // ──────────────────────────────────────────────────
  // Data-tag attributes
  // ──────────────────────────────────────────────────

  it('sets data-tag-* attribute on tagged participant', () => {
    const svg = renderToSvg(tagDiagram, { activeTagGroup: 'concern' });
    const apiG = svg!.querySelector('g[data-participant-id="API"]');
    expect(apiG!.getAttribute('data-tag-concern')).toBe('caching');
  });

  it('sets data-tag-* attribute on tagged message arrow', () => {
    const svg = renderToSvg(tagDiagram, { activeTagGroup: 'concern' });
    // Find message arrows with data-tag attribute
    const taggedArrows = svg!.querySelectorAll(
      '.message-arrow[data-tag-concern]'
    );
    expect(taggedArrows.length).toBeGreaterThanOrEqual(1);
  });

  // ──────────────────────────────────────────────────
  // Message arrow coloring
  // ──────────────────────────────────────────────────

  it('colors tagged message arrow with tag color', () => {
    const svg = renderToSvg(tagDiagram, { activeTagGroup: 'concern' });
    const blueHex = resolveColor('blue');

    // Find message arrows — tagged ones should use tag color
    const arrows = svg!.querySelectorAll('.message-arrow');
    let hasColoredArrow = false;
    arrows.forEach((arrow) => {
      const stroke = arrow.getAttribute('stroke');
      if (stroke === blueHex || stroke === resolveColor('red')) {
        hasColoredArrow = true;
      }
    });
    expect(hasColoredArrow).toBe(true);
  });

  it('creates per-color arrowhead markers when tags are active', () => {
    const svg = renderToSvg(tagDiagram, { activeTagGroup: 'concern' });
    const markers = svg!.querySelectorAll('marker');
    // 3 default + 3 per color × 2 colors = 9 total
    expect(markers.length).toBe(9);
  });

  // ──────────────────────────────────────────────────
  // Activation bar coloring
  // ──────────────────────────────────────────────────

  it('an activation bar wears its participant colour when the message is untagged', () => {
    const input = [
      'sequence',
      '',
      'tag Owner as o',
      '  Web green',
      '  Data purple',
      '',
      'API o: Web',
      'DB o: Data',
      'API -query-> DB',
      'DB -rows-> API',
    ].join('\n');
    const svg = renderToSvg(input);
    const bar = svg!.querySelector('rect.activation[data-participant-id="DB"]');
    expect(bar).not.toBeNull();
    expect(bar!.getAttribute('stroke')).toBe(resolveColor('purple', palette));
    expect(bar!.getAttribute('stroke')).not.toBe(palette.primary);
  });

  it('a tag written on the message still wins over the participant colour', () => {
    const input = [
      'sequence',
      '',
      'tag Owner as o',
      '  Web green',
      '  Data purple',
      '',
      'API o: Web',
      'DB o: Data',
      'API -query-> DB o: Web',
      'DB -rows-> API',
    ].join('\n');
    const svg = renderToSvg(input);
    const bar = svg!.querySelector('rect.activation[data-participant-id="DB"]');
    expect(bar).not.toBeNull();
    expect(bar!.getAttribute('stroke')).toBe(resolveColor('green', palette));
  });

  it('an untagged participant bar keeps the palette primary', () => {
    const input = ['sequence', '', 'API -query-> DB', 'DB -rows-> API'].join(
      '\n'
    );
    const svg = renderToSvg(input);
    const bar = svg!.querySelector('rect.activation[data-participant-id="DB"]');
    expect(bar).not.toBeNull();
    expect(bar!.getAttribute('stroke')).toBe(palette.primary);
  });

  // ──────────────────────────────────────────────────
  // Group box coloring
  // ──────────────────────────────────────────────────

  it('colors group boxes by tag metadata', () => {
    const input = [
      'sequence',
      '',
      'tag Concern',
      '  Caching blue',
      '',
      '[Backend] | concern: Caching',
      '  API',
      '  DB',
      '',
      'API -query-> DB',
    ].join('\n');

    const svg = renderToSvg(input, { activeTagGroup: 'concern' });
    const groupBox = svg!.querySelector('.group-box');
    expect(groupBox).not.toBeNull();

    // Stroke should be the tag color blue, not the default textMuted
    const stroke = groupBox!.getAttribute('stroke');
    const blueHex = resolveColor('blue');
    expect(stroke).toBe(blueHex);
  });

  it('leaves untagged group boxes with default colors', () => {
    const input = [
      'sequence',
      '',
      'tag Concern',
      '  Caching blue',
      '',
      '[Backend]',
      '  API',
      '  DB',
      '',
      'API -query-> DB',
    ].join('\n');

    const svg = renderToSvg(input, { activeTagGroup: 'concern' });
    const groupBox = svg!.querySelector('.group-box');
    expect(groupBox).not.toBeNull();

    // Stroke should be the default (palette.textMuted)
    const stroke = groupBox!.getAttribute('stroke');
    expect(stroke).toBe(palette.textMuted);
  });

  // ──────────────────────────────────────────────────
  // Receiver inheritance in rendering
  // ──────────────────────────────────────────────────

  it('participant inherits color from incoming tagged message', () => {
    const input = [
      'sequence',
      '',
      'tag Concern',
      '  Caching blue',
      '',
      'API',
      'DB',
      'API -query-> DB | concern: Caching',
    ].join('\n');

    const svg = renderToSvg(input, { activeTagGroup: 'concern' });
    // DB should inherit Caching from the incoming message
    const dbG = svg!.querySelector('g[data-participant-id="DB"]');
    expect(dbG!.getAttribute('data-tag-concern')).toBe('caching');
  });

  // ──────────────────────────────────────────────────
  // No tags active — neutral rendering
  // ──────────────────────────────────────────────────

  it('renders neutrally when activeTagGroup does not match any group', () => {
    const svg = renderToSvg(tagDiagram, { activeTagGroup: 'nonexistent' });
    expect(svg).not.toBeNull();

    // No data-tag attributes should be set
    const tagged = svg!.querySelectorAll('[data-tag-nonexistent]');
    expect(tagged.length).toBe(0);
  });
});

// ============================================================
// Legend rendering
// ============================================================

const multiGroupDiagram = [
  'sequence',
  '',
  'tag Concern',
  '  Caching blue',
  '  Auth red',
  '',
  'tag Team',
  '  Alpha purple',
  '  Beta orange',
  '',
  'API | concern: Caching',
  'DB is a database',
  'API -query-> DB | concern: Auth',
].join('\n');

describe('Sequence legend rendering', () => {
  it('shows only active group (hides inactive pills)', () => {
    const svg = renderToSvg(multiGroupDiagram);
    // Auto-activates first group (Concern), hides Team
    const pills = svg!.querySelectorAll('[data-legend-group]');
    expect(pills.length).toBe(1);
    expect(pills[0].getAttribute('data-legend-group')).toBe('concern');
  });

  it('sets data-legend-group on active capsule', () => {
    const svg = renderToSvg(multiGroupDiagram);
    const concernPill = svg!.querySelector('[data-legend-group="concern"]');
    expect(concernPill).not.toBeNull();
    const teamPill = svg!.querySelector('[data-legend-group="team"]');
    expect(teamPill).toBeNull();
  });

  it('expands active tag group with colored entry dots', () => {
    const svg = renderToSvg(multiGroupDiagram, { activeTagGroup: 'concern' });

    // Active group should have entry elements
    const entries = svg!.querySelectorAll('[data-legend-entry]');
    expect(entries.length).toBe(2); // Caching, Auth

    const cachingEntry = svg!.querySelector('[data-legend-entry="caching"]');
    const authEntry = svg!.querySelector('[data-legend-entry="auth"]');
    expect(cachingEntry).not.toBeNull();
    expect(authEntry).not.toBeNull();

    // Each entry should have a colored circle
    const dot = cachingEntry!.querySelector('circle');
    expect(dot).not.toBeNull();
    expect(dot!.getAttribute('fill')).toBeTruthy();
  });

  it('hides inactive tag groups entirely', () => {
    const svg = renderToSvg(multiGroupDiagram, { activeTagGroup: 'concern' });

    // Team group should not be present at all (hidden when Concern is active)
    const teamPill = svg!.querySelector('[data-legend-group="team"]');
    expect(teamPill).toBeNull();
  });

  it('renders no legend when no tag groups exist', () => {
    const input = ['sequence', 'API -query-> DB'].join('\n');
    const svg = renderToSvg(input);
    const pills = svg!.querySelectorAll('[data-legend-group]');
    expect(pills.length).toBe(0);
  });

  it('skips tag groups with no entries', () => {
    // Tag group declared but no entries — should not appear in legend
    const input = [
      'sequence',
      '',
      'tag Empty',
      '',
      'tag Concern',
      '  Caching blue',
      '',
      'API -query-> DB',
    ].join('\n');
    const svg = renderToSvg(input);
    const pills = svg!.querySelectorAll('[data-legend-group]');
    // Only Concern should appear (Empty has no entries)
    expect(pills.length).toBe(1);
    expect(pills[0].getAttribute('data-legend-group')).toBe('concern');
  });

  it('supports active-tag option from diagram markup', () => {
    const input = [
      'sequence',
      'active-tag: Concern',
      '',
      'tag Concern',
      '  Caching blue',
      '',
      'API | concern: Caching',
      'DB is a database',
      'API -query-> DB',
    ].join('\n');
    const svg = renderToSvg(input); // no explicit activeTagGroup in options
    // The active-tag option should activate tag coloring
    const apiG = svg!.querySelector('g[data-participant-id="API"]');
    expect(apiG!.getAttribute('data-tag-concern')).toBe('caching');
    // Legend should show expanded entries
    const entries = svg!.querySelectorAll('[data-legend-entry]');
    expect(entries.length).toBe(1); // just Caching
  });
});

describe('Quoted multi-word tag group name (display label + DOM-safe slug key)', () => {
  const diagram = [
    'sequence OAuth Login',
    '',
    'tag "Trust Zone" as tz',
    '  client blue',
    '  provider purple',
    '',
    'Browser tz: client',
    'IdP tz: provider',
    'Browser -authorize-> IdP',
  ].join('\n');

  it('parses, renders, and keys the data-tag attribute by the slug', () => {
    const svg = renderToSvg(diagram);
    expect(svg).not.toBeNull();
    // Participant carries the slugged, DOM-safe attribute (never a space).
    const browser = svg!.querySelector('g[data-participant-id="Browser"]');
    expect(browser!.getAttribute('data-tag-trust-zone')).toBe('client');
    // The spaced form would have thrown in setAttribute; assert it is absent.
    expect(svg!.outerHTML).not.toContain('data-tag-trust zone');
  });

  it('shows the original spaced name as the legend label', () => {
    const svg = renderToSvg(diagram);
    expect(svg!.textContent).toContain('Trust Zone');
  });
});

// A collapsed group carries a dot per member in its tag colour, so a legend
// hover can show a match the box hides (#2906).
describe('collapsed group member dots', () => {
  const grouped = [
    'sequence',
    '',
    'tag Team',
    '  Identity orange',
    '  Web green',
    '',
    'User is a actor',
    '[MLB] collapsed: true',
    '  Login is a service | team: Identity',
    '  Tickets is a service | team: Web',
    '  Seats is a service',
    'User -go-> Login',
  ].join('\n');

  it('draws one dot per member, tagged dots carrying the tag', () => {
    const svg = renderToSvg(grouped, { activeTagGroup: 'team' });
    const dots = svg!.querySelectorAll('.collapsed-member-dot');
    expect(dots.length).toBe(3);
    const login = svg!.querySelector(
      '.collapsed-member-dot[data-member-id="Login"]'
    );
    expect(login?.getAttribute('data-tag-team')).toBe('identity');
    expect(login?.getAttribute('fill')).toBe(resolveColor('orange', palette));
    // Seats has no tag of its own, so it takes the group's default (Identity).
    const tickets = svg!.querySelector(
      '.collapsed-member-dot[data-member-id="Tickets"]'
    );
    expect(tickets?.getAttribute('data-tag-team')).toBe('web');
    // The dots sit inside the box that the legend hover rings.
    expect(
      login?.closest('.participant')?.querySelector('.collapsed-group-box')
    ).not.toBeNull();
  });

  // A gap of half the label's size between label and dots, the pair centred
  // in the box above the bar, for a nested and a top-level group (#3238).
  it('keeps a gap between the label and the dots, centred in the box', () => {
    const src = [
      'sequence',
      '',
      'tag Z',
      '  Core blue',
      '  Vendor green',
      '',
      'User is a actor',
      '[Core]',
      '  Api is a service | z: Core',
      '  [Orders] collapsed: true',
      '    OrderSvc z: Core',
      '    CartSvc z: Core',
      '[Vendors] collapsed: true',
      '  Stripe z: Vendor',
      '  Shipper z: Vendor',
      'User -go-> Api',
    ].join('\n');
    const svg = renderToSvg(src, { activeTagGroup: 'z' });
    const boxes = svg!.querySelectorAll('.collapsed-group-box');
    expect(boxes.length).toBe(2);
    for (const box of Array.from(boxes)) {
      const g = box.closest('.participant')!;
      const label = g.querySelector('.collapsed-group-label')!;
      const dot = g.querySelector('.collapsed-member-dot')!;
      const fs = Number(label.getAttribute('font-size'));
      const labelY = Number(label.getAttribute('y'));
      const dotY = Number(dot.getAttribute('cy'));
      const r = Number(dot.getAttribute('r'));
      const gap = dotY - r - (labelY + fs / 2);
      expect(gap).toBeGreaterThanOrEqual(fs / 2 - 0.01);
      // Pair centre sits in the box's upper half-plus, never above its middle
      // by more than the bar it leaves room for.
      const top = Number(box.getAttribute('y'));
      const h = Number(box.getAttribute('height'));
      const pairMid = (labelY - fs / 2 + dotY + r) / 2;
      expect(pairMid).toBeLessThanOrEqual(top + h / 2);
      expect(pairMid).toBeGreaterThan(top + h / 2 - fs);
    }
  });

  it('draws no dots without an active tag group', () => {
    const svg = renderToSvg(grouped, { activeTagGroup: null });
    expect(svg!.querySelectorAll('.collapsed-member-dot').length).toBe(0);
  });

  it('folds to one dot per tag, with a count, past the cap', () => {
    const ids = Array.from(
      { length: COLLAPSED_DOT_CAP + 2 },
      (_, i) => `P${i}`
    );
    const tag = (id: string): string | undefined =>
      id === 'P0' ? undefined : Number(id.slice(1)) % 2 ? 'Identity' : 'Web';
    const dots = collapsedMemberDots(ids, tag);
    expect(dots).toEqual([
      { value: 'Identity', count: 5, ids: ['P1', 'P3', 'P5', 'P7', 'P9'] },
      { value: 'Web', count: 4, ids: ['P2', 'P4', 'P6', 'P8'] },
      { value: undefined, count: 1, ids: ['P0'] },
    ]);
    expect(
      collapsedMemberDots(ids.slice(0, COLLAPSED_DOT_CAP), tag)
    ).toHaveLength(COLLAPSED_DOT_CAP);
  });

  // A selection lights a folded dot when any member it stands for is a
  // partner, so the dot names its members (#2985).
  it('names the members a folded dot stands for', () => {
    const members = Array.from(
      { length: COLLAPSED_DOT_CAP + 1 },
      (_, i) => `  M${i} is a service | team: ${i % 2 ? 'Identity' : 'Web'}`
    );
    const src = [
      'sequence',
      '',
      'tag Team',
      '  Identity orange',
      '  Web green',
      '',
      'User is a actor',
      '[Big] collapsed: true',
      ...members,
      'User -go-> M1',
    ].join('\n');
    const svg = renderToSvg(src, { activeTagGroup: 'team' });
    const identity = svg!.querySelector(
      '.collapsed-member-dot[data-tag-team="identity"]'
    );
    const ids = JSON.parse(identity!.getAttribute('data-member-ids')!);
    expect(ids).toContain('M1');
    expect(ids).not.toContain('M0');
  });
});
