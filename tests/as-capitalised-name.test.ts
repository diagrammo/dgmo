import { describe, expect, it } from 'vitest';

import { render } from '../src/render';
import { peelAsAlias } from '../src/utils/parsing';

// ============================================================
// A capitalised word after `as` is part of the name (#3434, §2A.2)
// ============================================================
//
// `Infrastructure as Code` rendered as `Infrastructure` in org, mindmap and
// cycle: the shared peel took `Code` for an alias. An alias now starts with a
// lowercase letter (decision #83), so a capitalised word stays in the name,
// with no diagnostic. A lowercase alias still binds.

const NAME = 'Infrastructure as Code';

const FORMS: Record<string, string> = {
  org: `org\n${NAME}\n  Platform Team\n`,
  mindmap: `mindmap\n${NAME}\n  Terraform\n`,
  cycle: `cycle\n${NAME}\nReview\n`,
  flowchart: `flowchart\n[${NAME}] -> (Deploy)\n`,
  'boxes-and-lines': `boxes-and-lines\n${NAME}\nPipeline\n${NAME} -> Pipeline\n`,
  sequence: `sequence\n${NAME} is a service\nUser -plan-> ${NAME}\n`,
  venn: `venn\n${NAME} blue\nPolicy as Code red\n${NAME} + Policy as Code Shared\n`,
};

describe('a capitalised word after `as` stays in the name', () => {
  it.each(Object.entries(FORMS))('%s keeps the whole name', async (_, src) => {
    const { svg, diagnostics } = await render(src);
    expect(diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    expect(svg).toContain(NAME);
  });

  it('two such names do not collide on one alias', async () => {
    const { diagnostics } = await render(`org\n${NAME}\n  Policy as Code\n`);
    expect(diagnostics.map((d) => d.code)).not.toContain('E_ALIAS_COLLISION');
  });

  it('the peel leaves a capitalised word alone', () => {
    expect(peelAsAlias(NAME)).toEqual({ head: NAME });
    expect(peelAsAlias('Database as DB')).toEqual({ head: 'Database as DB' });
  });

  it('a lowercase alias after it still binds', () => {
    expect(peelAsAlias(`${NAME} as iac`)).toEqual({ head: NAME, alias: 'iac' });
  });

  it('a malformed lowercase alias is still an error', async () => {
    const { diagnostics } = await render('org\nAlice as pm-cluster\n');
    expect(diagnostics.map((d) => d.code)).toContain('E_ALIAS_INVALID_FORMAT');
  });

  it('a kanban column heading reports a capitalised alias', async () => {
    const { diagnostics } = await render(
      'kanban\n[Backlog] as Code\n  Card one\n'
    );
    expect(diagnostics.map((d) => d.code)).toContain('E_ALIAS_INVALID_FORMAT');
  });

  it('a tag heading takes a lowercase alias only', async () => {
    const { diagnostics } = await render(
      'org\ntag Priority as p\n  High red\n\nAlice\n  p: High\n'
    );
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });
});
