// Sticky note text reads simple markdown: bold, italic, list items (#2483).
import { describe, expect, it } from 'vitest';

import * as advanced from '../src/advanced';
import { getPalette } from '../src/palettes';
import {
  fitWhiteboardLabel,
  fitWhiteboardNote,
  whiteboardLabelWidth,
  WHITEBOARD_NOTE_PAD,
} from '../src/whiteboard/label';
import { parseWhiteboard } from '../src/whiteboard/parser';
import { renderWhiteboard } from '../src/whiteboard/renderer';
import { measureText } from '../src/utils/text-measure';
import type { WhiteboardNoteLine } from '../src/whiteboard/label';

const wb = (...lines: string[]): string => ['whiteboard', ...lines].join('\n');

function draw(src: string): SVGSVGElement {
  const pal = getPalette('nord').light;
  const el = document.createElement('div');
  renderWhiteboard(el, parseWhiteboard(src, pal), pal, false);
  return el.querySelector('svg')!;
}

const plain = (ln: WhiteboardNoteLine): string =>
  ln.runs.map((r) => r.text).join('');

const box = { width: 200, height: 160 };

describe('fitWhiteboardNote (#2483)', () => {
  it('is exported from advanced', () => {
    expect(advanced.fitWhiteboardNote).toBe(fitWhiteboardNote);
  });

  it('draws bold and italic styled, with the markers hidden', () => {
    const { lines } = fitWhiteboardNote(
      '**Bold** then _Inside_ and *this*',
      box
    );
    expect(lines).toEqual([
      {
        indent: 0,
        runs: [
          { text: 'Bold', bold: true },
          { text: ' then ' },
          { text: 'Inside', italic: true },
          { text: ' and ' },
          { text: 'this', italic: true },
        ],
      },
    ]);
  });

  it('leaves a lone star, spaced stars and an in-word underscore as text', () => {
    for (const t of ['5 * 3 * 2', 'snake_case_name', 'a*'])
      expect(fitWhiteboardNote(t, box).lines.map(plain)).toEqual(
        fitWhiteboardLabel(t, { kind: 'note', ...box }).lines
      );
  });

  it('hangs a wrapped list item under its text, not its marker', () => {
    const text =
      '1. _Inside_ the SignaLink\n- Open the case and set the jumpers for the radio';
    const { lines, font } = fitWhiteboardNote(text, box);
    expect(lines[0]).toMatchObject({ marker: '1.' });
    expect(lines[0]!.runs[0]).toEqual({ text: 'Inside', italic: true });
    const item = lines.findIndex((l) => l.marker === '•');
    expect(item).toBe(1);
    const cont = lines.slice(item + 1);
    expect(cont.length).toBeGreaterThan(0);
    const indent = measureText('• ', font);
    for (const l of [lines[item]!, ...cont]) expect(l.indent).toBe(indent);
    expect(cont.every((l) => l.marker === undefined)).toBe(true);
    expect([lines[item]!, ...cont].map(plain).join(' ')).toBe(
      'Open the case and set the jumpers for the radio'
    );
  });

  it('keeps every drawn line inside the note, markers and indent counted', () => {
    const note = { width: 140, height: 90 };
    const text = Array.from(
      { length: 8 },
      (_, i) => `- **Step ${i}** _check_ the long wrapped bullet text`
    ).join('\n');
    const { lines, font, top } = fitWhiteboardNote(text, note);
    const width = whiteboardLabelWidth({ kind: 'note', width: note.width });
    for (const l of lines) {
      const w =
        l.indent +
        l.runs.reduce(
          (s, r) => s + measureText(r.text, font, { bold: r.bold === true }),
          0
        );
      expect(w).toBeLessThanOrEqual(width);
    }
    expect(plain(lines.at(-1)!).endsWith('…')).toBe(true);
    expect(top + lines.length * font * 1.25).toBeLessThanOrEqual(
      note.height + font
    );
  });

  it('gives the plain fit for a note with no markdown', () => {
    const texts = [
      'ask legal about the licence before we ship anything',
      'a\n\nb',
      'Authentication-Authorization-Service-Endpoint '.repeat(6),
    ];
    for (const t of texts)
      for (const size of [
        { width: 160, height: 99 },
        { width: 80, height: 40 },
      ]) {
        const n = fitWhiteboardNote(t, size);
        const l = fitWhiteboardLabel(t, { kind: 'note', ...size });
        expect(n.font).toBe(l.font);
        expect(n.top).toBe(l.top);
        expect(n.lines.map(plain)).toEqual(l.lines);
        expect(n.lines.every((x) => x.runs.length <= 1)).toBe(true);
      }
  });
});

describe('whiteboard note render — markdown (#2483)', () => {
  it('draws italic and bold tspans and a hanging bullet', () => {
    const svg = draw(
      wb(
        'note at: 0 0, size: 200 160',
        '  1. _Inside_ the **SignaLink**',
        '  - Open the case and set the jumpers for the radio'
      )
    );
    const spans = [...svg.querySelectorAll('.whiteboard-note tspan')];
    const text = spans.map((t) => t.textContent).join('|');
    expect(text).not.toMatch(/[_*]/);
    const italic = spans.find((t) => t.textContent === 'Inside')!;
    expect(italic.getAttribute('font-style')).toBe('italic');
    const bold = spans.find((t) => t.textContent === 'SignaLink')!;
    expect(bold.getAttribute('font-weight')).toBe('bold');
    const bullet = spans.find((t) => t.textContent === '•')!;
    expect(bullet.getAttribute('x')).toBe(String(WHITEBOARD_NOTE_PAD));
    const body = spans[spans.indexOf(bullet) + 1]!;
    const x = Number(body.getAttribute('x'));
    expect(x).toBeGreaterThan(WHITEBOARD_NOTE_PAD);
    // The wrapped line under the item starts at the item's text, not its dash.
    const next = spans[spans.indexOf(body) + 1]!;
    expect(next.getAttribute('x')).toBe(body.getAttribute('x'));
    expect(Number(next.getAttribute('y'))).toBeGreaterThan(
      Number(body.getAttribute('y'))
    );
  });

  it('draws a plain note as one bare tspan per line', () => {
    const svg = draw(wb('note at: 0 0', '  ask legal', '  then ship'));
    const spans = [...svg.querySelectorAll('.whiteboard-note tspan')];
    expect(spans.map((t) => t.textContent)).toEqual(['ask legal', 'then ship']);
    for (const t of spans)
      expect(t.getAttributeNames().sort()).toEqual(['x', 'y']);
  });
});
