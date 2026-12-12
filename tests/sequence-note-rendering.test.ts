import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseSequenceDgmo } from '../src/sequence/parser';
import {
  renderSequenceDiagram,
  buildNoteMessageMap,
  parseInlineMarkdown,
  truncateBareUrl,
} from '../src/sequence/renderer';
import { getPalette } from '../src/palettes';
import { mix, themeBaseBg } from '../src/palettes/color-utils';
import type { SequenceRenderOptions } from '../src/sequence/renderer';
import type { SequenceNote } from '../src/sequence/parser';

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

describe('Sequence diagram note rendering', () => {
  it('renders a basic note without error', () => {
    const svg = renderToSvg('A -hello-> B\nnote right of A annotation');
    expect(svg).not.toBeNull();
    const notes = svg!.querySelectorAll('.note');
    expect(notes.length).toBe(1);
  });

  it('trailing note is included in SVG viewport', () => {
    const svg = renderToSvg('A -hello-> B\nnote right of A trailing note');
    expect(svg).not.toBeNull();

    const noteBox = svg!.querySelector('.note-box');
    expect(noteBox).not.toBeNull();

    // Parse the note box path to find its bottom Y
    const d = noteBox!.getAttribute('d') || '';
    // Path format: M x y L ... L x bottomY L x bottomY Z
    // Extract all Y values from the path
    const coords = d.match(/[\d.]+/g)!.map(Number);
    // The folded-corner path has points: topLeft, topRight-fold, topRight+fold, bottomRight, bottomLeft
    // Y values at indices: 1, 3, 5, 7, 9
    const noteBottomY = Math.max(coords[7], coords[9]);

    // SVG height must be >= note bottom
    const viewBox = svg!.getAttribute('viewBox')!;
    const svgHeight = Number(viewBox.split(' ')[3]);
    expect(svgHeight).toBeGreaterThanOrEqual(noteBottomY);
  });

  it('consecutive notes get distinct Y positions', () => {
    const svg = renderToSvg(
      'A -hello-> B\nnote right of A first note\nnote right of A second note'
    );
    expect(svg).not.toBeNull();

    const notes = svg!.querySelectorAll('.note');
    expect(notes.length).toBe(2);

    // Extract Y positions from note-box paths
    const yPositions: number[] = [];
    notes.forEach((note) => {
      const path = note.querySelector('.note-box');
      const d = path!.getAttribute('d') || '';
      const firstY = Number(d.match(/M\s+[\d.]+\s+([\d.]+)/)![1]);
      yPositions.push(firstY);
    });

    // Second note must be below the first
    expect(yPositions[1]).toBeGreaterThan(yPositions[0]);
  });

  it('note before a section gets proper spacing', () => {
    const svg = renderToSvg(
      [
        'A -hello-> B',
        'note right of A my note',
        '== Phase 2 ==',
        'A -world-> B',
      ].join('\n')
    );
    expect(svg).not.toBeNull();

    // Both the note and the section should render
    const notes = svg!.querySelectorAll('.note');
    expect(notes.length).toBe(1);

    const sectionLabels = svg!.querySelectorAll('.section-label');
    expect(sectionLabels.length).toBe(1);

    // The note should not overlap with the message arrows
    // (we verify by checking note Y > first message Y)
    const noteBox = svg!.querySelector('.note-box');
    const d = noteBox!.getAttribute('d') || '';
    const noteTopY = Number(d.match(/M\s+[\d.]+\s+([\d.]+)/)![1]);

    const arrows = svg!.querySelectorAll('.message-arrow');
    expect(arrows.length).toBeGreaterThan(0);
    const firstArrowY = Number(
      arrows[0].getAttribute('y1') || arrows[0].getAttribute('y') || '0'
    );
    expect(noteTopY).toBeGreaterThan(firstArrowY);
  });

  it('note inside a block renders correctly', () => {
    const svg = renderToSvg(
      [
        'A -setup-> B',
        'if condition',
        '  A -action-> B',
        '  note right of A inside block',
        'A -done-> B',
      ].join('\n')
    );
    expect(svg).not.toBeNull();

    const notes = svg!.querySelectorAll('.note');
    expect(notes.length).toBe(1);
  });

  it('three consecutive notes all get distinct Y positions', () => {
    const svg = renderToSvg(
      [
        'A -hello-> B',
        'note right of A first',
        'note right of A second',
        'note right of A third',
      ].join('\n')
    );
    expect(svg).not.toBeNull();

    const notes = svg!.querySelectorAll('.note');
    expect(notes.length).toBe(3);

    const yPositions: number[] = [];
    notes.forEach((note) => {
      const path = note.querySelector('.note-box');
      const d = path!.getAttribute('d') || '';
      const firstY = Number(d.match(/M\s+[\d.]+\s+([\d.]+)/)![1]);
      yPositions.push(firstY);
    });

    // Each subsequent note should be further down
    expect(yPositions[1]).toBeGreaterThan(yPositions[0]);
    expect(yPositions[2]).toBeGreaterThan(yPositions[1]);
  });

  it('trailing note after section is included in viewport', () => {
    const svg = renderToSvg(
      [
        'A -hello-> B',
        '== Section ==',
        'A -world-> B',
        'note right of A trailing after section',
      ].join('\n')
    );
    expect(svg).not.toBeNull();

    const noteBox = svg!.querySelector('.note-box');
    expect(noteBox).not.toBeNull();

    const d = noteBox!.getAttribute('d') || '';
    const coords = d.match(/[\d.]+/g)!.map(Number);
    const noteBottomY = Math.max(coords[7], coords[9]);

    const viewBox = svg!.getAttribute('viewBox')!;
    const svgHeight = Number(viewBox.split(' ')[3]);
    expect(svgHeight).toBeGreaterThanOrEqual(noteBottomY);
  });
});

describe('buildNoteMessageMap', () => {
  it('maps notes to their preceding message lines', () => {
    const parsed = parseSequenceDgmo(
      [
        'A -hello-> B',
        'note right of A annotation',
        'A -world-> B',
        'note right of B second annotation',
      ].join('\n')
    );

    const map = buildNoteMessageMap(parsed.elements);
    const notes = parsed.elements.filter(
      (el): el is SequenceNote => el.kind === 'note'
    );

    expect(notes.length).toBe(2);
    // First note maps to first message
    expect(map.get(notes[0].lineNumber)).toBe(parsed.messages[0].lineNumber);
    // Second note maps to second message
    expect(map.get(notes[1].lineNumber)).toBe(parsed.messages[1].lineNumber);
  });

  it('handles notes inside blocks', () => {
    const parsed = parseSequenceDgmo(
      [
        'A -setup-> B',
        'if condition',
        '  A -action-> B',
        '  note right of A inside block',
        'A -done-> B',
      ].join('\n')
    );

    const map = buildNoteMessageMap(parsed.elements);
    expect(map.size).toBe(1);
  });
});

describe('parseInlineMarkdown — bare URL detection', () => {
  it('detects https:// URLs', () => {
    const spans = parseInlineMarkdown('visit https://example.com today');
    expect(spans).toEqual([
      { text: 'visit ' },
      { text: 'https://example.com', href: 'https://example.com' },
      { text: ' today' },
    ]);
  });

  it('detects http:// URLs', () => {
    const spans = parseInlineMarkdown('http://example.com/path?q=1');
    expect(spans).toEqual([
      {
        text: 'http://example.com/path?q=1',
        href: 'http://example.com/path?q=1',
      },
    ]);
  });

  it('detects www. URLs and prepends https://', () => {
    const spans = parseInlineMarkdown('go to www.example.com');
    expect(spans).toEqual([
      { text: 'go to ' },
      { text: 'www.example.com', href: 'https://www.example.com' },
    ]);
  });

  it('preserves existing markdown link syntax', () => {
    const spans = parseInlineMarkdown('[docs](https://docs.example.com)');
    expect(spans).toEqual([{ text: 'docs', href: 'https://docs.example.com' }]);
  });

  it('handles bare URL alongside markdown formatting', () => {
    const spans = parseInlineMarkdown('see **bold** and https://example.com');
    expect(spans).toEqual([
      { text: 'see ' },
      { text: 'bold', bold: true },
      { text: ' and ' },
      { text: 'https://example.com', href: 'https://example.com' },
    ]);
  });

  it('handles URL at the start of text', () => {
    const spans = parseInlineMarkdown('https://start.com is the link');
    expect(spans).toEqual([
      { text: 'https://start.com', href: 'https://start.com' },
      { text: ' is the link' },
    ]);
  });

  it('plain text without URLs returns single span', () => {
    const spans = parseInlineMarkdown('no links here');
    expect(spans).toEqual([{ text: 'no links here' }]);
  });
});

describe('Message label inline markdown rendering', () => {
  // TD-1: in-arrow message labels render as plain text. URLs and markdown
  // links are NOT auto-linked. If a user wants a clickable URL, they should
  // put it in a note. See docs/dgmo-language-spec.md §"In-Arrow Message Labels".
  it('TD-1: bare URL in a message label renders as plain text, no <a>', () => {
    const svg = renderToSvg('A -call https://api.example.com/endpoint-> B');
    expect(svg).not.toBeNull();
    const labels = svg!.querySelectorAll('.message-label');
    expect(labels.length).toBe(1);
    expect(labels[0].querySelector('a')).toBeNull();
    expect(labels[0].textContent).toBe('call https://api.example.com/endpoint');
  });

  it('TD-1: markdown link in a message label renders as literal characters', () => {
    const svg = renderToSvg('A -see [docs](https://docs.example.com)-> B');
    expect(svg).not.toBeNull();
    const label = svg!.querySelector('.message-label');
    expect(label!.querySelector('a')).toBeNull();
    expect(label!.textContent).toBe('see [docs](https://docs.example.com)');
  });

  it('renders two forward labels as message label elements', () => {
    const svg = renderToSvg('A -call-> B\nB -result data-> A');
    expect(svg).not.toBeNull();
    const labels = svg!.querySelectorAll('.message-label');
    expect(labels.length).toBeGreaterThanOrEqual(2);
    const secondLabel = labels[labels.length - 1];
    expect(secondLabel).not.toBeNull();
    expect(secondLabel.textContent).toContain('result data');
  });
});

describe('truncateBareUrl', () => {
  it('strips https:// protocol', () => {
    expect(truncateBareUrl('https://example.com')).toBe('example.com');
  });

  it('strips http:// protocol', () => {
    expect(truncateBareUrl('http://example.com')).toBe('example.com');
  });

  it('strips www. prefix', () => {
    expect(truncateBareUrl('https://www.example.com')).toBe('example.com');
  });

  it('keeps short URLs intact after stripping', () => {
    expect(truncateBareUrl('https://api.example.com/v2/users')).toBe(
      'api.example.com/v2/users'
    );
  });

  it('truncates long URLs with ellipsis', () => {
    const long =
      'https://api.example.com/v2/users/authentication/oauth2/callback';
    const result = truncateBareUrl(long);
    expect(result.length).toBe(35);
    expect(result.endsWith('\u2026')).toBe(true);
    expect(result).toBe('api.example.com/v2/users/authentic\u2026');
  });
});

describe('AC-4 (TD-1): location[] bug fix', () => {
  // Originally reported: `TreasureAPI -location[]-> WebApp` rendered as
  // "location]" because inline-markdown.ts stripped `[`. After TD-1 the
  // sequence renderer bypasses the markdown pipeline for in-arrow labels.
  it('renders location[] verbatim, not location]', () => {
    const svg = renderToSvg('TreasureAPI -location[]-> WebApp');
    expect(svg).not.toBeNull();
    const label = svg!.querySelector('.message-label');
    expect(label).not.toBeNull();
    expect(label!.textContent).toBe('location[]');
  });

  it('renders a[b]c verbatim', () => {
    const svg = renderToSvg('A -a[b]c-> B');
    const label = svg!.querySelector('.message-label');
    expect(label!.textContent).toBe('a[b]c');
  });

  it('renders {json} literally', () => {
    const svg = renderToSvg('A -{json}-> B');
    const label = svg!.querySelector('.message-label');
    expect(label!.textContent).toBe('{json}');
  });

  it('call arrow labels have paint-order halo for legibility', () => {
    const svg = renderToSvg('A -call-> B');
    const label = svg!.querySelector('.message-label');
    expect(label).not.toBeNull();
    expect(label!.getAttribute('paint-order')).toBe('stroke fill');
    expect(label!.getAttribute('stroke')).toBe(palette.bg);
    expect(label!.getAttribute('stroke-width')).toBe('4');
    expect(label!.getAttribute('stroke-linejoin')).toBe('round');
  });

  it('self-call labels have paint-order halo for legibility', () => {
    const svg = renderToSvg('A -self call-> A');
    const label = svg!.querySelector('.message-label');
    expect(label).not.toBeNull();
    expect(label!.getAttribute('paint-order')).toBe('stroke fill');
    expect(label!.getAttribute('stroke')).toBe(palette.bg);
    expect(label!.getAttribute('stroke-linejoin')).toBe('round');
  });
});

describe('Rendered in-arrow label plain-text (TD-1)', () => {
  // These tests used to assert URL truncation and markdown-link rendering
  // for in-arrow labels. After TD-1, in-arrow labels are plain text — the
  // entire label string renders verbatim as a single text node, no <a>,
  // no truncation, no markdown interpretation. Clickable URLs belong in notes.
  it('long bare URL renders verbatim as plain text', () => {
    const longUrl =
      'https://api.example.com/v2/users/authentication/oauth2/callback';
    const svg = renderToSvg(`A -${longUrl}-> B`);
    expect(svg).not.toBeNull();
    const label = svg!.querySelector('.message-label');
    expect(label!.querySelector('a')).toBeNull();
    expect(label!.textContent).toBe(longUrl);
  });

  it('markdown-link syntax renders as literal bracket/paren characters', () => {
    const svg = renderToSvg(
      'A -[my custom label](https://api.example.com/v2/users/authentication/oauth2/callback)-> B'
    );
    expect(svg).not.toBeNull();
    const label = svg!.querySelector('.message-label');
    expect(label!.querySelector('a')).toBeNull();
    // The label is long enough to wrap (#2977): its lines, read in order,
    // are the literal characters, with only the line breaks' spaces gone.
    expect(label!.textContent!.replace(/\s/g, '')).toBe(
      '[my custom label](https://api.example.com/v2/users/authentication/oauth2/callback)'.replace(
        /\s/g,
        ''
      )
    );
  });

  describe('edge-participant note flipping', () => {
    const lifelineX = (svg: SVGSVGElement, id: string): number => {
      const ll = svg.querySelector(`.lifeline[data-participant-id="${id}"]`);
      return Number(ll!.getAttribute('x1'));
    };
    const noteLeftX = (svg: SVGSVGElement): number => {
      const d = svg.querySelector('.note-box')!.getAttribute('d') || '';
      return Number(d.match(/M\s+([\d.]+)/)![1]);
    };

    it('right note on rightmost participant flips to the left of the lifeline', () => {
      const svg = renderToSvg('A -hello-> B\nnote right of B trailing');
      expect(svg).not.toBeNull();
      // After flipping, the note's left edge should sit to the LEFT of B's
      // lifeline (it now occupies the lane between A and B).
      expect(noteLeftX(svg!)).toBeLessThan(lifelineX(svg!, 'B'));
    });

    it('left note on leftmost participant flips to the right of the lifeline', () => {
      const svg = renderToSvg('A -hello-> B\nnote left of A leading');
      expect(svg).not.toBeNull();
      // After flipping, the note's left edge should sit to the RIGHT of A's
      // lifeline (it now occupies the lane between A and B).
      expect(noteLeftX(svg!)).toBeGreaterThan(lifelineX(svg!, 'A'));
    });

    it('single-participant diagram leaves note position alone', () => {
      // No neighbor to flip toward — the existing direction is preserved.
      const svg = renderToSvg('A -ping-> A\nnote right of A solo');
      expect(svg).not.toBeNull();
      expect(noteLeftX(svg!)).toBeGreaterThan(lifelineX(svg!, 'A'));
    });

    it('right note stays in the lane on rightmost (no SVG overflow)', () => {
      const svg = renderToSvg(
        'A -hello-> B\nnote right of B this is a longer note'
      );
      expect(svg).not.toBeNull();
      const d = svg!.querySelector('.note-box')!.getAttribute('d') || '';
      // Right edge of the note = max x-coord in the path.
      const xs: number[] = [];
      const re = /[ML]\s+([\d.]+)\s+[\d.]+/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(d)) !== null) xs.push(Number(m[1]));
      const noteRight = Math.max(...xs);
      const svgWidth = Number(svg!.getAttribute('viewBox')!.split(' ')[2]);
      expect(noteRight).toBeLessThanOrEqual(svgWidth);
    });
  });

  describe('sticky-note column, leader and chip (#2978, #2981)', () => {
    const lifelineX = (svg: SVGSVGElement, id: string): number =>
      Number(
        svg
          .querySelector(`.lifeline[data-participant-id="${id}"]`)!
          .getAttribute('x1')
      );
    const boxXs = (box: Element): number[] =>
      [...(box.getAttribute('d') ?? '').matchAll(/[ML]\s+([\d.-]+)/g)].map(
        (m) => Number(m[1])
      );
    const THREE = 'no-activations\nA -go-> B\nB -on-> C\n';

    it('a note fills its lane, 14px clear of each lifeline', () => {
      const svg = renderToSvg(
        `${THREE}note right of A short\nnote left of B also in the A–B lane`
      )!;
      const [first, second] = [...svg.querySelectorAll('.note-box')];
      const a = lifelineX(svg, 'A');
      const b = lifelineX(svg, 'B');
      expect(Math.min(...boxXs(first!))).toBeCloseTo(a + 14, 6);
      expect(Math.max(...boxXs(first!))).toBeCloseTo(b - 14, 6);
      // Both notes in the lane share one column, whatever their text.
      expect(Math.min(...boxXs(second!))).toBe(Math.min(...boxXs(first!)));
      expect(Math.max(...boxXs(second!))).toBeCloseTo(b - 14, 6);
    });

    it('a lane never widens for a note; its text wraps', () => {
      const plain = renderToSvg(THREE)!;
      const long = renderToSvg(
        `${THREE}note right of A ${'a long note that has to wrap '.repeat(6)}`
      )!;
      for (const id of ['A', 'B', 'C'])
        expect(lifelineX(long, id)).toBe(lifelineX(plain, id));
      expect(long.querySelectorAll('.note-text').length).toBeGreaterThan(1);
    });

    it('a leader runs from the lifeline to the near edge, level with line one', () => {
      const svg = renderToSvg(`${THREE}note right of A hello`)!;
      const g = svg.querySelector('.note')!;
      const leader = g.querySelector('.note-leader')!;
      const dot = g.querySelector('.note-leader-dot')!;
      const box = g.querySelector('.note-box')!;
      expect(Number(leader.getAttribute('x1'))).toBe(lifelineX(svg, 'A'));
      expect(Number(leader.getAttribute('x2'))).toBeCloseTo(
        Math.min(...boxXs(box)),
        6
      );
      expect(leader.getAttribute('y1')).toBe(leader.getAttribute('y2'));
      expect(leader.getAttribute('stroke-width')).toBe('0.75');
      expect(leader.getAttribute('stroke')).toBe(box.getAttribute('stroke'));
      expect(dot.getAttribute('r')).toBe('2');
      expect(dot.getAttribute('cx')).toBe(leader.getAttribute('x1'));
      // Level with the first text line: inside its line box.
      const textY = Number(g.querySelector('.note-text')!.getAttribute('y'));
      const y = Number(leader.getAttribute('y1'));
      expect(y).toBeLessThan(textY);
      expect(y).toBeGreaterThan(textY - 14);
    });

    it('a leader leaves from the edge of a live activation bar', () => {
      const svg = renderToSvg(
        'A -go-> B\nnote right of B inside\nB -done-> C'
      )!;
      const leader = svg.querySelector('.note-leader')!;
      expect(Number(leader.getAttribute('x1'))).toBeGreaterThan(
        lifelineX(svg, 'B')
      );
    });

    it('is a yellow sticky by default, mixed from the palette', () => {
      const svg = renderToSvg(`${THREE}note right of A hello`)!;
      const base = themeBaseBg(palette, false);
      const yellow = palette.colors.yellow;
      expect(svg.querySelector('.note-box')!.getAttribute('fill')).toBe(
        mix(yellow, base, 25)
      );
      expect(svg.querySelector('.note-box')!.getAttribute('stroke')).toBe(
        mix(yellow, base, 65)
      );
      expect(svg.querySelector('.note-fold')!.getAttribute('fill')).toBe(
        mix(yellow, base, 38)
      );
      expect(svg.querySelector('.note-text')!.getAttribute('fill')).toBe(
        palette.text
      );
    });

    it('`no-note-tint` restores the neutral card', () => {
      const svg = renderToSvg(`no-note-tint\n${THREE}note right of A hello`)!;
      const box = svg.querySelector('.note-box')!;
      expect(box.getAttribute('fill')).toBe(
        mix(palette.bg, palette.surface, 15)
      );
      expect(box.getAttribute('stroke')).toBe(palette.textMuted);
      expect(svg.querySelector('.note-fold')!.getAttribute('fill')).toBe(
        'none'
      );
    });

    it('a collapsed note is a grey `...` chip at the near edge, in one short row', () => {
      // Line 4 is the note: the directive and two messages come first.
      const src = `${THREE}note right of A one\n  two\n  three\nA -back-> C`;
      const open = renderToSvg(src)!;
      const shut = renderToSvg(src, { collapsedNotes: new Set([4]) })!;
      const g = shut.querySelector('.note')!;
      expect(g.getAttribute('class')).toBe('note note-collapsed');
      expect(g.getAttribute('data-note-toggle')).toBe('4');
      expect(g.getAttribute('data-note-state')).toBe('collapsed');
      expect(g.getAttribute('data-note-participant')).toBe('A');
      expect(g.getAttribute('aria-expanded')).toBe('false');
      expect(g.querySelector('.note-box')).toBeNull();
      expect(g.querySelector('.note-text')).toBeNull();
      // A mini sticky (#2986): 20 by 12, the note's fold and fill, and a
      // leader fainter than its outline.
      const chip = g.querySelector('.note-chip')!;
      const box = pathBox(chip);
      expect(box.right - box.x).toBe(20);
      expect(box.bottom - box.y).toBe(12);
      expect(g.querySelector('.note-chip-fold')).not.toBeNull();
      const openBox = open.querySelector('.note-box')!;
      expect(chip.getAttribute('fill')).toBe(openBox.getAttribute('fill'));
      expect(chip.getAttribute('stroke')).toBe(openBox.getAttribute('stroke'));
      const leader = g.querySelector('.note-leader')!.getAttribute('stroke');
      expect(leader).not.toBe(chip.getAttribute('stroke'));
      expect(g.querySelector('.note-leader-dot')!.getAttribute('fill')).toBe(
        leader
      );
      expect(box.x).toBeCloseTo(lifelineX(shut, 'A') + 14, 6);
      const dots = [...g.querySelectorAll('.note-chip-dot')];
      expect(dots).toHaveLength(3);
      expect(dots.map((d) => d.getAttribute('r'))).toEqual(['1', '1', '1']);
      expect(
        Number(dots[1]!.getAttribute('cx')) -
          Number(dots[0]!.getAttribute('cx'))
      ).toBe(4);
      expect(g.querySelector('.note-leader-dot')!.getAttribute('r')).toBe(
        '1.5'
      );
      // The chip's row is shorter than the open card's room.
      const h = (svg: SVGSVGElement): number =>
        Number(svg.getAttribute('viewBox')!.split(' ')[3]);
      expect(h(shut)).toBeLessThan(h(open));
      // Open, the same note carries the same toggle.
      const og = open.querySelector('.note')!;
      expect(og.getAttribute('data-note-toggle')).toBe('4');
      expect(og.getAttribute('data-note-state')).toBe('open');
    });

    it('`collapse-notes` starts every note as a chip', () => {
      const svg = renderToSvg(
        `collapse-notes\n${THREE}note right of A one\nnote left of C two`
      )!;
      expect(svg.querySelectorAll('.note-chip')).toHaveLength(2);
      expect(svg.querySelectorAll('.note-box')).toHaveLength(0);
    });

    it('`no-notes` removes notes, leaders and their room', () => {
      const plain = renderToSvg(`${THREE}A -back-> C`)!;
      const hidden = renderToSvg(
        `no-notes\n${THREE}note right of A one\n  two\n  three\nA -back-> C`
      )!;
      expect(hidden.querySelectorAll('.note, .note-leader')).toHaveLength(0);
      expect(hidden.getAttribute('viewBox')).toBe(
        plain.getAttribute('viewBox')
      );
    });
  });
});

// ── #2957: a branch whose first drawn element is a note ──────────
/** The box's top and bottom, from its folded-corner path. */
function noteBoxSpan(box: Element): { top: number; bottom: number } {
  const ys = [
    ...(box.getAttribute('d') ?? '').matchAll(/[ML]\s+[\d.-]+\s+([\d.-]+)/g),
  ].map((m) => Number(m[1]));
  return { top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** Every frame, divider, block label and note box, top to bottom. */
function blockGeometry(svg: SVGSVGElement) {
  const num = (el: Element, a: string) => Number(el.getAttribute(a));
  return {
    frames: [...svg.querySelectorAll('.block-frame')].map((f) => ({
      x: num(f, 'x'),
      y: num(f, 'y'),
      width: num(f, 'width'),
      height: num(f, 'height'),
    })),
    dividers: [...svg.querySelectorAll('.block-divider')].map((d) =>
      num(d, 'y1')
    ),
    labels: [...svg.querySelectorAll('.block-label')]
      .map((l) => ({ text: l.textContent ?? '', y: num(l, 'y') }))
      .sort((a, b) => a.y - b.y),
    notes: [...svg.querySelectorAll('.note-box')].map(noteBoxSpan),
  };
}

describe('#2957 a branch holding only a note gets its own height', () => {
  const cases: Record<string, { source: string; labels: string[] }> = {
    'the if branch': {
      source:
        'A -call-> B\nif 5xx or timeout\n  note right of B retry later\nelse if card declined\n  B -declined-> A\n',
      labels: ['if 5xx or timeout', 'else if card declined'],
    },
    'a middle else if': {
      source:
        'A -call-> B\nif ok\n  B -ok-> A\nelse if slow\n  note right of B wait\nelse if card declined\n  B -declined-> A\n',
      labels: ['if ok', 'else if slow', 'else if card declined'],
    },
    'the else': {
      source:
        'A -call-> B\nif ok\n  B -ok-> A\nelse\n  note right of B nothing\nA -next-> B\n',
      labels: ['if ok', 'else'],
    },
    'every branch': {
      source:
        'A -call-> B\nif ok\n  note right of B one\nelse\n  note right of B two\nA -next-> B\n',
      labels: ['if ok', 'else'],
    },
    'a one-branch block': {
      source: 'A -call-> B\nif ok\n  note right of B one\nA -next-> B\n',
      labels: ['if ok'],
    },
    'a loop': {
      source:
        'A -call-> B\nloop forever\n  note right of B spin\nA -next-> B\n',
      labels: ['loop forever'],
    },
    'a parallel': {
      source:
        'A -call-> B\nparallel both\n  note right of B fan out\nA -next-> B\n',
      labels: ['parallel both'],
    },
  };

  for (const [name, { source, labels }] of Object.entries(cases)) {
    it(`${name}: each label drawn once, each note between its divider and the next`, () => {
      const svg = renderToSvg(source)!;
      const g = blockGeometry(svg);
      // One frame; every branch label once, in source order.
      expect(g.frames).toHaveLength(1);
      expect(g.labels.map((l) => l.text)).toEqual(labels);
      const frame = g.frames[0]!;
      const frameBottom = frame.y + frame.height;
      // Branch tops: the frame's top, then each divider, then its bottom.
      const edges = [
        frame.y,
        ...[...g.dividers].sort((a, b) => a - b),
        frameBottom,
      ];
      expect(edges).toHaveLength(labels.length + 1);
      // No two labels within a line of each other.
      for (let i = 1; i < g.labels.length; i++) {
        expect(g.labels[i]!.y - g.labels[i - 1]!.y).toBeGreaterThanOrEqual(30);
      }
      // Each note sits below its own label and above the next edge.
      const noteLines = source
        .split('\n')
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => /^\s*note /.test(line));
      expect(g.notes).toHaveLength(noteLines.length);
      for (const note of g.notes) {
        const branch = g.labels.findLastIndex((l) => l.y < note.top);
        expect(branch).toBeGreaterThanOrEqual(0);
        expect(note.bottom).toBeLessThan(edges[branch + 1]!);
      }
      // Each branch holds at most one of these notes: no two share a branch.
      const branchOf = g.notes.map((n) =>
        g.labels.findLastIndex((l) => l.y < n.top)
      );
      expect(new Set(branchOf).size).toBe(branchOf.length);
      // No two note boxes overlap.
      const byTop = [...g.notes].sort((a, b) => a.top - b.top);
      for (let i = 1; i < byTop.length; i++) {
        expect(byTop[i]!.top).toBeGreaterThan(byTop[i - 1]!.bottom);
      }
    });
  }

  it('a call after a note-only block is drawn below the frame', () => {
    const svg = renderToSvg(
      'A -call-> B\nif ok\n  note right of B one\nelse\n  note right of B two\nA -next-> B\n'
    )!;
    const frame = blockGeometry(svg).frames[0]!;
    const arrowYs = [
      ...svg.querySelectorAll('line.message-arrow[data-line-number="6"]'),
    ].map((l) => Number(l.getAttribute('y1')));
    expect(arrowYs.length).toBeGreaterThan(0);
    expect(Math.min(...arrowYs)).toBeGreaterThan(frame.y + frame.height);
  });

  it('a note-only block spans its notes', () => {
    const svg = renderToSvg(
      'A -call-> B\nloop forever\n  note left of B spin\nA -next-> B\n'
    )!;
    const frame = blockGeometry(svg).frames[0]!;
    const d = svg.querySelector('.note-box')!.getAttribute('d') ?? '';
    const xs = [...d.matchAll(/[ML]\s+([\d.-]+)/g)].map((m) => Number(m[1]));
    expect(frame.x).toBeLessThan(Math.min(...xs));
    expect(frame.x + frame.width).toBeGreaterThan(Math.max(...xs));
  });

  it('a nested note-only block sits inside a note-led branch', () => {
    const svg = renderToSvg(
      'A -call-> B\nif outer\n  loop inner\n    note right of B spin\nelse\n  B -back-> A\n'
    )!;
    const g = blockGeometry(svg);
    expect(g.labels.map((l) => l.text)).toEqual([
      'if outer',
      'loop inner',
      'else',
    ]);
    const [outer, inner] = g.frames;
    expect(inner!.y).toBeGreaterThan(outer!.y);
    const note = g.notes[0]!;
    expect(note.top).toBeGreaterThan(g.labels[1]!.y);
    expect(note.bottom).toBeLessThan(inner!.y + inner!.height);
    expect(inner!.y + inner!.height).toBeLessThan(g.dividers[0]!);
  });
});

/** The bounding box of a path from the coordinates in its `d`. */
function pathBox(el: Element): {
  x: number;
  y: number;
  right: number;
  bottom: number;
} {
  const n = (el.getAttribute('d') ?? '').match(/-?[\d.]+/g)!.map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

// ── #2976: every note reserves its own space ─────────────────────
/** Every drawn note: its source line and its box. */
function noteRects(svg: SVGSVGElement) {
  return [...svg.querySelectorAll('g.note')].map((g) => {
    // A collapsed note is a `...` chip (#2981).
    const chip = g.querySelector('.note-chip');
    if (chip) {
      return {
        line: Number(g.getAttribute('data-line-number')),
        ...pathBox(chip),
      };
    }
    const n = (g.querySelector('.note-box')!.getAttribute('d') ?? '')
      .match(/-?[\d.]+/g)!
      .map(Number);
    return {
      line: Number(g.getAttribute('data-line-number')),
      x: n[0]!,
      y: n[1]!,
      right: n[4]!,
      bottom: n[7]!,
    };
  });
}

/** Pairs of note boxes that intersect, as source line pairs. */
function overlappingNotes(svg: SVGSVGElement): [number, number][] {
  const rects = noteRects(svg);
  const pairs: [number, number][] = [];
  rects.forEach((a, i) => {
    for (const b of rects.slice(i + 1)) {
      if (a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom)
        pairs.push([a.line, b.line]);
    }
  });
  return pairs;
}

/** Note boxes lying on a message arrow or the label line above it. */
function notesOnMessages(svg: SVGSVGElement): number[] {
  const hits: number[] = [];
  for (const l of svg.querySelectorAll('line[data-msg-index]')) {
    const y = Number(l.getAttribute('y1'));
    const xs = [Number(l.getAttribute('x1')), Number(l.getAttribute('x2'))];
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    for (const r of noteRects(svg)) {
      if (r.x < hi && lo < r.right && y - 14 < r.bottom && r.y < y + 2)
        hits.push(r.line);
    }
  }
  return hits;
}

const lifelineXOf = (svg: SVGSVGElement, id: string): number =>
  Number(
    svg
      .querySelector(`.lifeline[data-participant-id="${id}"]`)!
      .getAttribute('x1')
  );

describe('#2976 every note reserves its own space', () => {
  // The owner's pressure file, verbatim (two parse errors in it are deliberate).
  const AVALANCHE = [
    'sequence Pressure: note avalanche',
    'note Note before any participant exists',
    'Client -start-> Server',
    'note left of Client left of the leftmost',
    'note right of Store right of a participant not yet seen',
    'note right of Ghost right of a participant that never appears',
    'note one',
    'note two',
    'note three',
    'note four',
    'note five',
    'note right of Server',
    '  - A bullet long enough to wrap several times inside the note box and test how wrapping interacts with the column next door',
    '  - **bold** *italic* `code` [link](https://example.com/a/very/long/path/that/should/truncate?with=query&and=more)',
    '  https://example.com/bare/url/that/is/also/very/long/and/should/be/truncated/somewhere',
    '  Line kept apart \\',
    '  Next line',
    '  ',
    '  Paragraph after a blank line',
    'note left of Server collapsed',
    '  First line shows when folded',
    '  - hidden bullet one',
    '  - hidden bullet two',
    'loop notes at every depth',
    '  note depth one',
    '  if',
    '    note depth two',
    '    parallel p',
    '      note depth three',
    '      Server -x-> Store',
    '      note right of Store depth three right',
    'note right of Store collapsed',
    'note left of Store',
    '  Single body line',
    'Server -done-> Client',
    'note Trailing note at the very end',
  ].join('\n');

  it('draws every note of the avalanche file, none on another or on a message', () => {
    const svg = renderToSvg(AVALANCHE)!;
    const noteLines = AVALANCHE.split('\n')
      .map((l, i) => (/^\s*note\b/.test(l) ? i + 1 : 0))
      .filter((n) => n > 0);
    expect(noteRects(svg).map((r) => r.line)).toEqual(noteLines);
    expect(overlappingNotes(svg)).toEqual([]);
    expect(notesOnMessages(svg)).toEqual([]);
  });

  it('a note after a block stacks below the note ending it, on the same call', () => {
    const svg = renderToSvg(
      [
        'A -go-> B',
        'loop retry',
        '  A -try-> B',
        '  note right of B inside the loop',
        'note right of B after the loop',
        'B -done-> A',
      ].join('\n')
    )!;
    const [inside, after] = noteRects(svg);
    expect(after!.y).toBeGreaterThan(inside!.bottom);
    expect(overlappingNotes(svg)).toEqual([]);
    expect(notesOnMessages(svg)).toEqual([]);
  });

  // #2997: the note after the loop sat on the loop frame's bottom edge.
  it.each([
    ['ends in a note', '  note right of B inside the loop\n'],
    ['ends in a call', ''],
    ['ends in a nested block', '  opt maybe\n    note right of B nested\n'],
  ])('a note after a block that %s clears the frame', (_, tail) => {
    const svg = renderToSvg(
      'A -go-> B\nloop retry\n  A -try-> B\n' +
        tail +
        'note right of B after the loop\nB -done-> A\n'
    )!;
    const after = noteRects(svg).at(-1)!;
    const outer = blockGeometry(svg).frames[0]!;
    expect(after.y).toBeGreaterThanOrEqual(outer.y + outer.height + 10);
    expect(overlappingNotes(svg)).toEqual([]);
    expect(notesOnMessages(svg)).toEqual([]);
  });

  it("the owner's sample: the note after the loop clears its frame", () => {
    const svg = renderToSvg(
      [
        'note Opening remark, before any message',
        'Client -order-> Server',
        'note right of Store waits for the write',
        'loop retry',
        '  Server -save-> Store',
        '  note right of Store inside the loop',
        'note right of Store after the loop',
        'Store -saved-> Server',
      ].join('\n')
    )!;
    const after = noteRects(svg).at(-1)!;
    const outer = blockGeometry(svg).frames[0]!;
    expect(after.y).toBeGreaterThanOrEqual(outer.y + outer.height + 10);
    expect(notesOnMessages(svg)).toEqual([]);
  });

  it('a note before the first message is drawn above it, on the first participant', () => {
    const svg = renderToSvg(
      ['sequence t', 'note opening remark', 'A -hello-> B'].join('\n')
    )!;
    const [note] = noteRects(svg);
    expect(note).toBeDefined();
    const arrowY = Number(
      svg.querySelector('line[data-msg-index]')!.getAttribute('y1')
    );
    expect(note!.bottom).toBeLessThan(arrowY - 14);
    expect(note!.x).toBeGreaterThan(lifelineXOf(svg, 'A'));
  });

  it('a note naming a participant a later message brings in goes on it', () => {
    const svg = renderToSvg(
      ['A -hello-> B', 'note right of C waiting', 'B -pass-> C'].join('\n')
    )!;
    const parsed = parseSequenceDgmo(
      ['A -hello-> B', 'note right of C waiting', 'B -pass-> C'].join('\n')
    );
    expect(parsed.participants.map((p) => p.id)).toEqual(['A', 'B', 'C']);
    expect(parsed.diagnostics).toEqual([]);
    const [note] = noteRects(svg);
    // C is the rightmost column, so its right note flips into the lane on its left.
    expect(note!.right).toBeGreaterThan(lifelineXOf(svg, 'B'));
    expect(notesOnMessages(svg)).toEqual([]);
  });

  it('a note after a collapsed note stacks below its chip, not below the full body', () => {
    const svg = renderToSvg(
      [
        'A -go-> B',
        'note right of B collapsed',
        '  first line',
        '  - one',
        '  - two',
        '  - three',
        'note right of B after the fold',
        'B -done-> A',
      ].join('\n')
    )!;
    const [folded, after] = noteRects(svg);
    expect(after!.y).toBeGreaterThan(folded!.bottom);
    // The chip's row margin plus the usual gap between stacked notes.
    expect(after!.y - folded!.bottom).toBeLessThan(25);
    expect(notesOnMessages(svg)).toEqual([]);
  });
});
