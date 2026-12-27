import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { throwsOn } from './prototype-key-sweep';

// diagrammo/diagrammo#3523 — the word sweep renames words of one fixture per
// chart type, so a tag group's lookups are reached only where that fixture
// declares a group and makes it active. This sweep takes every gallery
// fixture that declares a tag group, names the group after a prototype key
// and makes it the active tag, so each renderer's tag-value lookups (an
// entity with no value of its own included) read `constructor` and
// `__proto__` as group names.

const FIXTURES = resolve(__dirname, '../gallery/fixtures');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((d) =>
      d.isDirectory()
        ? walk(resolve(dir, d.name))
        : d.name.endsWith('.dgmo')
          ? [resolve(dir, d.name)]
          : []
    )
    .sort();
}

const TAG_LINE = /^\s*tag\s+([A-Za-z_][A-Za-z0-9_]*)/m;

const tagged = walk(FIXTURES)
  .map((path) => ({
    f: relative(FIXTURES, path),
    src: readFileSync(path, 'utf8'),
  }))
  .filter(({ src }) => TAG_LINE.test(src));

/** The fixture with its first tag group named `key` and made active. */
function withActiveGroup(src: string, key: string): string {
  const group = TAG_LINE.exec(src)![1]!;
  const renamed = src.replace(
    new RegExp(`(?<![A-Za-z0-9_])${group}(?![A-Za-z0-9_])`, 'g'),
    key
  );
  if (/^\s*active-tag\b.*$/m.test(renamed))
    return renamed.replace(/^(\s*)active-tag\b.*$/m, `$1active-tag ${key}`);
  const lines = renamed.split('\n');
  const first = lines.findIndex((l) => l.trim() && !l.trim().startsWith('//'));
  lines.splice(first + 1, 0, `active-tag ${key}`);
  return lines.join('\n');
}

describe('a tag group named after an Object.prototype key (#3523)', () => {
  it('the gallery holds tagged fixtures to sweep', () => {
    expect(tagged.length).toBeGreaterThan(20);
  });

  for (const { f, src } of tagged) {
    it(`${f}: active tag group named constructor / __proto__ neither throws`, async () => {
      const failures: string[] = [];
      for (const key of ['constructor', '__proto__']) {
        const msg = await throwsOn(withActiveGroup(src, key));
        if (msg !== null) failures.push(`${key}: ${msg}`);
      }
      expect(failures).toEqual([]);
    });
  }
});
