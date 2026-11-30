// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDgmo } from '../src/dgmo-router';
import { HINTS } from '../src/diagnostic-hints';

// diagrammo/diagrammo#2506 — empty-body hints quoted syntax the parsers had
// dropped (`Name: x, y`, `columns: A, B`). Every hint's example must parse
// clean under its chart type's header.

const HEADERS: Record<keyof typeof HINTS, string> = {
  bar: 'bar',
  funnel: 'funnel',
  scatter: 'scatter',
  heatmapRows: 'heatmap\ncolumns A, B, C',
  heatmapColumns: 'heatmap',
  function: 'function',
  sankey: 'sankey',
  histogram: 'histogram',
  wordcloud: 'wordcloud',
  arc: 'arc',
  quadrant: 'quadrant',
};

describe('empty-body hints', () => {
  it.each(Object.keys(HINTS) as (keyof typeof HINTS)[])(
    '%s example parses clean',
    (key) => {
      let text = `${HEADERS[key]}\n${HINTS[key].example}\n`;
      // The columns hint is a line, not a row: pair it with a row.
      if (key === 'heatmapColumns') text += 'Row A 1 2 3\n';
      const { diagnostics } = parseDgmo(text);
      expect(diagnostics.map((d) => d.message)).toEqual([]);
    }
  );

  it('the message ends with its example', () => {
    for (const h of Object.values(HINTS))
      expect(h.message).toContain(h.example.split('\n')[0]!.split(' ')[0]!);
  });

  it('no diagnostic string in src quotes the removed colon syntax', () => {
    const SRC = resolve(__dirname, '..', 'src');
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    walk(SRC);
    const bad = /Name: x, y|RowLabel:|columns: Col1|Label: value\b/;
    const hits = files.filter((f) => bad.test(readFileSync(f, 'utf-8')));
    expect(hits).toEqual([]);
  });
});
