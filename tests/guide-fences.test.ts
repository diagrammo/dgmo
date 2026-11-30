// Runs every fenced example in the dgmo-content guides for the charts whose
// guides once described behaviour the parsers lack (#2507). Bare fences that
// open with a chart header count: they must be written ```dgmo. Deliberate
// counter-examples use ```dgmo-bad. Zero errors and zero warnings are required.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  extractDgmoFences,
  validateDgmoSource,
  formatDiagnostic,
} from '../scripts/lib/fence-validate.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CONTENT_DIR =
  process.env['DGMO_CONTENT_DIR'] ?? join(here, '..', '..', 'dgmo-content');
const GUIDE_DIR = join(CONTENT_DIR, 'guide');

const GUIDES = [
  'chart-boxes-and-lines.md',
  'chart-line.md',
  'chart-waterfall.md',
  'chart-sitemap.md',
  'chart-pyramid.md',
];

describe('dgmo-content guide fences (#2507)', () => {
  it('finds the guide directory', () => {
    expect(
      existsSync(GUIDE_DIR),
      `${GUIDE_DIR} is missing: clone dgmo-content beside dgmo`
    ).toBe(true);
  });

  for (const file of GUIDES) {
    describe(file, () => {
      const markdown = readFileSync(join(GUIDE_DIR, file), 'utf8');
      const fences = extractDgmoFences(markdown, file);

      it('has fences', () => {
        expect(fences.length).toBeGreaterThan(0);
      });

      it('has no bare fence that opens with a chart header', () => {
        const bare = [...markdown.matchAll(/^```\n([^\n]+)/gm)]
          .map((m) => m[1]!)
          .filter((l) =>
            /^(line|waterfall|sitemap|pyramid|boxes-and-lines)\b/.test(l)
          );
        expect(bare).toEqual([]);
      });

      for (const fence of fences.filter((f) => !f.counterExample)) {
        it(`line ${fence.line} parses clean`, () => {
          const { errors, warnings } = validateDgmoSource(fence.source);
          expect([...errors, ...warnings].map(formatDiagnostic)).toEqual([]);
        });
      }
    });
  }
});
