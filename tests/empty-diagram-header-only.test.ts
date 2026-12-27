import { describe, expect, it } from 'vitest';
import { render, validate } from '../src/index';
import { parseDgmo } from '../src/dgmo-router';
import {
  COMPLETION_REGISTRY,
  STRUCTURAL_KEYWORDS,
} from '../src/completion-registry';

// diagrammo/diagrammo#3524, item 3 — a file with header lines and no data rows
// (`bar T` then `stack A, B`) passed validate and rendered an SVG of length 0,
// while a bare `pie T` drew the E_EMPTY_DIAGRAM card. 221 of 8,639 fuzz cases
// across the eleven types below. Every one now follows the pie behaviour.

// Header lines only, one realistic set per type the row names.
const HEADER_ONLY: Record<string, string> = {
  bar: 'bar T\nstack A, B',
  line: 'line T\nseries A, B\nsubtitle S',
  pie: 'pie T\nhole 50\nno-percent',
  radar: 'radar T\nunit pts',
  quadrant: 'quadrant T\nx-labels Low, High\ny-labels Low, High',
  timeline: 'timeline T\nsubtitle S\nnow-marker',
  infra: 'infra T\ndirection-lr\ndefault-rps 100',
  swimlane: 'swimlane T\ndirection-lr',
  arc: 'arc T\norder name',
  'polar-area': 'polar-area T\nno-percent\nfill-solid',
};

// A bare `whiteboard` is a blank canvas, the state every new board starts in
// (#1248), so it stays in EMPTY_CONTENT_EXEMPT and its header lines do too.
const EXEMPT = 'whiteboard T\nsubtitle S';

const errorCodes = (src: string) =>
  validate(src)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.code);

describe('header lines and no data rows (#3524)', () => {
  it.each(Object.entries(HEADER_ONLY))(
    '%s: validate reports one E_EMPTY_DIAGRAM and render draws the card',
    async (_type, src) => {
      expect(errorCodes(src)).toEqual(['E_EMPTY_DIAGRAM']);
      const { svg, diagnostics } = await render(src);
      expect(svg.length).toBeGreaterThan(0);
      expect(svg).toContain('<svg');
      expect(diagnostics.map((d) => d.code)).toContain('E_EMPTY_DIAGRAM');
    }
  );

  it.each(Object.keys(HEADER_ONLY))(
    '%s: every one of its options, alone under the title, is empty',
    (type) => {
      const options = Object.keys(
        COMPLETION_REGISTRY.get(type)?.directives ?? {}
      )
        // A swimlane `lane` or `pool` opens content; `palette` needs a value.
        .filter((o) => o !== 'palette')
        .filter((o) => !(STRUCTURAL_KEYWORDS.get(type) ?? []).includes(o));
      expect(options.length).toBeGreaterThan(0);
      for (const o of options) {
        expect({ o, codes: errorCodes(`${type} T\n${o}`) }).toEqual({
          o,
          codes: ['E_EMPTY_DIAGRAM'],
        });
      }
    }
  );

  it('whiteboard is exempt: a blank canvas with header lines is not empty', () => {
    expect(errorCodes(EXEMPT)).not.toContain('E_EMPTY_DIAGRAM');
  });

  it('a data row after the header is content', () => {
    expect(errorCodes('bar T\nstack A, B\nQ1 1, 2')).toEqual([]);
    expect(errorCodes('pie T\nhole 50\na: 1\nb: 2')).toEqual([]);
  });

  it('a bracket with seeds and no matches is the day-0 skeleton, not empty (#3543)', () => {
    expect(errorCodes('bracket T\nseed 1 A\nseed 2 B')).toEqual([]);
    expect(
      errorCodes('bracket T\nrounds Semi, Final\nseed 1 A\nseed 2 B')
    ).toEqual([]);
    // Its header lines alone are still empty.
    expect(errorCodes('bracket T\nrounds Semi, Final')).toEqual([
      'E_EMPTY_DIAGRAM',
    ]);
  });

  it("a mindmap's indented children under its root are content", () => {
    const codes = parseDgmo('mindmap Root\n  Only Child').diagnostics.map(
      (d) => d.code
    );
    expect(codes).not.toContain('E_EMPTY_DIAGRAM');
  });

  // diagrammo/diagrammo#3557 — the content guide's fences sit inside a list
  // item (2 spaces) or an indented code block (4 spaces), so the whole block
  // arrives indented. Indentation counts from the chart-type line's indent.
  const indent = (src: string, by: string) =>
    src
      .split('\n')
      .map((l) => by + l)
      .join('\n');
  const CLOCK = [
    'clock Crew availability',
    'hours 9-17',
    'workweek mon-fri',
    'color-by work',
    'London        as Quartermaster',
    'New York      as Dani (NY)',
    'Tokyo         as Deckhand',
  ].join('\n');
  const SEQUENCE = [
    'sequence Claim path',
    'User -Claim chest #42-> WebApp',
    'WebApp -POST /claim-> TreasureAPI',
  ].join('\n');

  it.each([
    ['clock at 2 spaces', indent(CLOCK, '  ')],
    ['sequence at 4 spaces', indent(SEQUENCE, '    ')],
    ['clock at a tab', indent(CLOCK, '\t')],
  ])('a block indented as a whole is not empty: %s (#3557)', (_n, src) => {
    expect(errorCodes(src)).not.toContain('E_EMPTY_DIAGRAM');
  });

  it.each(['  ', '    '])(
    'header lines alone are still empty at a uniform indent of %j (#3557)',
    (by) => {
      expect(errorCodes(indent('bar T\nstack A, B', by))).toEqual([
        'E_EMPTY_DIAGRAM',
      ]);
      expect(errorCodes(indent('pie T\nhole 50\nno-percent', by))).toEqual([
        'E_EMPTY_DIAGRAM',
      ]);
    }
  );

  it("an indented mindmap's children under its root are still content (#3557)", () => {
    const codes = parseDgmo(
      indent('mindmap Root\n  Only Child', '  ')
    ).diagnostics.map((d) => d.code);
    expect(codes).not.toContain('E_EMPTY_DIAGRAM');
  });

  it.each([
    ['countdown', 'countdown Launch\ndate 2027-01-01'],
    ['goal', 'goal Raised\nactual 6400\ntarget 10000'],
    ['qr', 'qr Site\nhttps://diagrammo.app'],
  ])('%s is drawn from its header alone, so it is not empty', (_t, src) => {
    const codes = parseDgmo(src).diagnostics.map((d) => d.code);
    expect(codes).not.toContain('E_EMPTY_DIAGRAM');
  });
});
