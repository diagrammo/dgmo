import { describe, expect, it } from 'vitest';
import { COMPLETION_REGISTRY } from '../src/completion-registry';

// Shared directives are declared once (SHARED_DIRECTIVES, #2515). This
// snapshot pins the directive list every chart type offers — names, order,
// descriptions and values — so moving a description into or out of the shared
// table cannot change what completion shows.
describe('COMPLETION_REGISTRY output', () => {
  it('is unchanged for every chart type', async () => {
    // One line per directive: chart type, name, then the full spec as JSON.
    const out = [...COMPLETION_REGISTRY]
      .flatMap(([type, spec]) =>
        Object.entries(spec.directives).map(
          ([name, d]) => `${type}\t${name}\t${JSON.stringify(d)}`
        )
      )
      .join('\n');
    await expect(out).toMatchFileSnapshot(
      './__snapshots__/completion-registry-output.txt'
    );
  });
});
