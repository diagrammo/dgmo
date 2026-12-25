// The language reference documents tag treatments (#2964): §1.5.1 for the
// syntax, §2.8 for what sequence draws. Every parse claim the reference makes
// is checked against the sequence parser here, so the text cannot drift from
// what dgmo does.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSequenceDgmo } from '../src/sequence/parser';

const REF = readFileSync(
  join(import.meta.dirname, '../docs/language-reference.md'),
  'utf8'
);

/** The body of the section whose heading line matches `heading`. */
function section(heading: RegExp): string {
  const lines = REF.split('\n');
  const start = lines.findIndex((l) => heading.test(l));
  expect(start, `no heading matching ${heading}`).toBeGreaterThanOrEqual(0);
  const level = lines[start]!.match(/^#+/)![0].length;
  const end = lines.findIndex(
    (l, i) =>
      i > start &&
      (/^---\s*$/.test(l) ||
        (/^#+ /.test(l) && l.match(/^#+/)![0].length <= level))
  );
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n');
}

const syntax = () => section(/^#### 1\.5\.1 Treatments on tag values/);
const sequence = () => section(/^### 3\.8 Tag Treatments$/);

/** Parse one tag value line in a sequence and return its entry. */
function entry(line: string) {
  const p = parseSequenceDgmo(
    ['sequence', 'tag Change as ch', `  ${line}`, '', 'A -go-> B'].join('\n')
  );
  expect(p.error).toBeNull();
  return { e: p.tagGroups[0]!.entries[0]!, diagnostics: p.diagnostics };
}

describe('language reference: tag treatments', () => {
  it('§1.3 points at the treatments', () => {
    expect(section(/^### 1\.3 Tag Declarations$/)).toMatch(
      /\*\*Treatments\*\*.*§1\.5\.1/
    );
  });

  it('§1.5.1 names every word and the charts that draw them', () => {
    const s = syntax();
    for (const w of ['bold', 'faded', 'struck', 'dashed'])
      expect(s).toMatch(new RegExp('^\\| `' + w + '`', 'm'));
    for (const chart of [
      'sequence',
      'boxes-and-lines',
      'infra',
      'C4',
      'kanban',
      'gantt',
      'timeline',
      'org',
      'ER',
      'state',
    ])
      expect(s).toMatch(new RegExp('^\\| ' + chart + '[ |]', 'm'));
    expect(s).toMatch(/Only the active group draws/);
  });

  it('§1.5.1 example lines parse as their comments say', () => {
    expect(entry('Added bold green').e).toMatchObject({
      value: 'Added',
      treatments: ['bold'],
    });
    expect(entry('Removed struck faded red').e).toMatchObject({
      value: 'Removed',
      treatments: ['struck', 'faded'],
    });
    expect(entry('Pending faded').e).toMatchObject({
      value: 'Pending',
      treatments: ['faded'],
    });
    const bold = entry('Bold').e;
    expect(bold.value).toBe('Bold');
    expect(bold.treatments).toBeUndefined();
  });

  it('§1.5.1 escape and order rules match the parser', () => {
    const s = syntax();
    expect(s).toMatch(/`Bold green` is the value `Bold`/);
    expect(entry('Bold green').e.value).toBe('Bold');
    expect(s).toMatch(/`Not bold` is the value `Not` with `bold`/);
    expect(entry('Not bold').e).toMatchObject({
      value: 'Not',
      treatments: ['bold'],
    });
    expect(s).toMatch(
      /`Late red struck` is the value `Late red` with `struck`/
    );
    expect(entry('Late red struck').e).toMatchObject({
      value: 'Late red',
      treatments: ['struck'],
    });
  });

  it('§2.8 says dashed warns in sequence, and it does', () => {
    expect(sequence()).toMatch(/`dashed` — \*\*not drawn in sequence\*\*/);
    const { e, diagnostics } = entry('Async dashed blue');
    expect(e.value).toBe('Async');
    expect(e.treatments).toBeUndefined();
    expect(diagnostics.some((d) => d.severity === 'warning')).toBe(true);
  });

  it('§2.8 diff example parses clean with the treatments it shows', () => {
    const fence = sequence().match(/```dgmo\n([\s\S]*?)```/);
    expect(fence, '§2.8 has no dgmo fence').not.toBeNull();
    const p = parseSequenceDgmo(fence![1]!);
    expect(p.error).toBeNull();
    expect(p.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    const byValue = Object.fromEntries(
      p.tagGroups[0]!.entries.map((x) => [x.value, x.treatments])
    );
    expect(byValue).toEqual({
      Same: undefined,
      Added: ['bold'],
      Removed: ['struck', 'faded'],
    });
  });
});
