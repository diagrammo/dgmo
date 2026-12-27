import { expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, validate } from '../src/index';
import { CHART_TYPE_REGISTRY } from '../src/chart-type-registry';

// diagrammo/diagrammo#3523 — a word that is an Object.prototype key reached a
// plain-object lookup and came back as a function (or as Object.prototype), so
// `bar T` + `constructor` threw `charts.includes is not a function` and a tag
// group named `constructor` threw `v.toLowerCase is not a function` in a dozen
// renderers. The third filing of the class after #1866 and #2192. Reads now go
// through src/utils/own-key.ts; this sweep keeps them there. It is split over
// prototype-key-names*.test.ts so its four shards run in parallel workers.

const KEYS = [
  'constructor',
  '__proto__',
  'toString',
  'hasOwnProperty',
  'valueOf',
] as const;

const FIXTURES = resolve(__dirname, '../gallery/fixtures');

function chartLine(src: string): string {
  for (const raw of src.split('\n')) {
    const l = raw.trim();
    if (l && !l.startsWith('//')) return l.toLowerCase();
  }
  return '';
}

const fixtures = readdirSync(FIXTURES)
  .filter((f) => f.endsWith('.dgmo'))
  .sort()
  .map((f) => ({ f, src: readFileSync(resolve(FIXTURES, f), 'utf8') }));

/** The smallest gallery fixture of each registered chart type. */
function fixtureFor(id: string): { f: string; src: string } | undefined {
  return fixtures
    .filter(({ src }) => {
      const l = chartLine(src);
      return l === id || l.startsWith(id + ' ');
    })
    .sort((a, b) => a.src.length - b.src.length || a.f.localeCompare(b.f))[0];
}

/** Every whole word of `src` but the chart type itself: names, tag groups,
 *  tag values, colours, keywords — the positions an author's word can take. */
function words(src: string, id: string): string[] {
  return [...new Set(src.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [])].filter(
    (w) => w !== id
  );
}

function renameWord(src: string, word: string, to: string): string {
  return src.replace(
    new RegExp(`(?<![A-Za-z0-9_])${word}(?![A-Za-z0-9_])`, 'g'),
    to
  );
}

export async function throwsOn(src: string): Promise<string | null> {
  try {
    validate(src);
    await render(src);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Registers one test per chart type in shard `shard` of `of`. Each word of
 *  the type's smallest fixture is renamed to a prototype key, one rename at a
 *  time. The key rotates word by word, so every key lands in every chart
 *  type; `constructor` and `__proto__` — the two that survive the lowercasing
 *  most lookups apply — are tried on every word. */
export function sweepShard(shard: number, of: number): void {
  CHART_TYPE_REGISTRY.forEach(({ id }, index) => {
    if (index % of !== shard) return;
    const fx = fixtureFor(id);
    if (!fx) return;
    it(`${id} (${fx.f}): no word renamed to a prototype key throws`, async () => {
      const failures: string[] = [];
      const ws = words(fx.src, id);
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i]!;
        const keys = new Set<string>(['constructor', '__proto__']);
        keys.add(KEYS[i % KEYS.length]!);
        for (const key of keys) {
          const msg = await throwsOn(renameWord(fx.src, w, key));
          if (msg !== null) failures.push(`${w} → ${key}: ${msg}`);
        }
      }
      expect(failures).toEqual([]);
    });
  });
}
