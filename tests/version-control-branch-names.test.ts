// A branch name is clipped to the room left on the canvas (#3584). The release
// train fixture names branches of 40-76 characters; the hotfix branch starts
// well right of the commit labels and its name used to run 78 px past the edge.
import { describe, it, expect } from 'vitest';
import { loadCorpus, renderFixture } from './stress/corpus';
import { lintSvg } from './stress/lint';

const ID = 'version-control/long-labels--release-branches.dgmo';
const HOTFIX =
  'hotfix/PAY-4502-invoice-pdf-renders-blank-for-accounts-without-a-vat-number';

async function fixtureSvg(): Promise<string> {
  const f = loadCorpus().find((x) => x.id === ID);
  if (!f) throw new Error(`no stress fixture ${ID}`);
  return (await renderFixture(f)).svg;
}

describe('version-control branch names on the release train fixture', () => {
  it('no text runs past the canvas edge', async () => {
    const svg = await fixtureSvg();
    const outside = lintSvg(svg).filter((x) => x.rule === 'text-outside');
    expect(outside).toEqual([]);
  });

  it('clips the hotfix branch name with … and keeps the full name on the element', async () => {
    const svg = await fixtureSvg();
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const el = doc.querySelector(`text[data-branch="${HOTFIX}"]`);
    expect(el).not.toBeNull();
    const drawn = el!.firstChild!.textContent!;
    expect(drawn.endsWith('…')).toBe(true);
    expect(drawn.length).toBeLessThan(HOTFIX.length);
    expect(HOTFIX.startsWith(drawn.slice(0, -1))).toBe(true);
    expect(el!.querySelector('title')?.textContent).toBe(HOTFIX);
  });

  it('draws a branch name that fits byte for byte as before', async () => {
    const svg = await fixtureSvg();
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const el = doc.querySelector('text[data-branch="main"]');
    expect(el).not.toBeNull();
    expect(el!.textContent).toBe('main');
    expect(el!.querySelector('title')).toBeNull();
  });
});
