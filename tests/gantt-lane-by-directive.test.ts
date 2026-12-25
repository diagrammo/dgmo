import { describe, expect, it } from 'vitest';

import { parseGantt } from '../src/gantt/parser';
import { getPalette } from '../src/palettes';

const palette = getPalette('slate').light;

describe('gantt `lane-by <group>` directive', () => {
  it('sets tag-sort + the swimlane group', () => {
    const parsed = parseGantt(
      'gantt\nlane-by Team\ntag Team\n  A blue\n  B green\nTask 1 team: A 3d',
      palette
    );
    expect(parsed.options.sort).toBe('tag');
    expect(parsed.options.defaultSwimlaneGroup).toBe('Team');
  });

  it('the removed `sort tag:<group>` spelling warns and has no effect', () => {
    const base = 'tag Team\n  A blue\n  B green\nTask 1 team: A 3d';
    const viaSort = parseGantt(`gantt\nsort tag:Team\n${base}`, palette);
    expect(viaSort.options.sort).toBe('default');
    expect(viaSort.options.defaultSwimlaneGroup).toBeNull();
    expect(viaSort.diagnostics.map((d) => d.code)).toContain(
      'W_UNKNOWN_DIRECTIVE'
    );
  });
});
