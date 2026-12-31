import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, validate } from '../src/index';
import { computeQuadrantPointLabels } from '../src/label-layout';

// diagrammo/diagrammo#3522, slice 1 — two inputs found by property fuzzing
// made render() never return. Each must now give a diagnostic or a drawing.
// The guard is each test's own timeout; nothing asserts on elapsed time.

describe('gantt: an unparseable start-date (#3522)', () => {
  const src = 'gantt T\nstart-date abc\nA 3d\n';

  it('is an error on the start-date line', async () => {
    const r = await validate(src);
    const errs = r.diagnostics.filter((d) => d.severity === 'error');
    expect(errs.map((d) => d.line)).toEqual([2]);
    expect(errs[0]!.message).toContain('Invalid start-date: "abc"');
  }, 20_000);

  it('renders instead of hanging', async () => {
    const out = await render(src);
    expect(out.svg).toContain('<svg');
  }, 20_000);

  it('other unparseable values are the same error', async () => {
    for (const v of ['2024-01-01x', 'next week', 'soon']) {
      const r = await validate(`gantt T\nstart-date ${v}\nA 3d\n`);
      expect(
        r.diagnostics.some(
          (d) =>
            d.severity === 'error' &&
            d.message.includes(`Invalid start-date: "${v}"`)
        ),
        v
      ).toBe(true);
    }
  }, 20_000);

  it('a date it reads stays clean', async () => {
    for (const v of ['2024-01-01', '2024-03', 'Jul 4', '2024-01-01 09:00']) {
      const r = await validate(`gantt T\nstart-date ${v}\nA 3d\n`);
      expect(
        r.diagnostics.filter((d) => d.severity === 'error'),
        v
      ).toEqual([]);
    }
  }, 20_000);
});

describe('quadrant: a 25-digit plain number (#3522)', () => {
  it('renders instead of hanging', async () => {
    const out = await render(
      'quadrant T\nx-labels L, H\ny-labels L, H\nA 0.5 1000000000000000000000000\n'
    );
    expect(out.svg).toContain('<svg');
  }, 20_000);

  it('a value too large to be finite renders too', async () => {
    const out = await render(
      `quadrant T\nx-labels L, H\ny-labels L, H\nA 0.5 ${'9'.repeat(400)}\n`
    );
    expect(out.svg).toContain('<svg');
  }, 20_000);

  it('label placement returns for a point far outside the bounds', () => {
    const bounds = { left: 0, top: 0, right: 800, bottom: 600 };
    for (const fit of [
      undefined,
      { maxWidth: 200, maxLines: 2, lineHeight: 14 },
    ]) {
      const placed = computeQuadrantPointLabels(
        [
          { label: 'Far', cx: 400, cy: -1e24 },
          { label: 'Near', cx: 400, cy: 300 },
        ],
        bounds,
        [],
        6,
        12,
        true,
        fit
      );
      expect(placed).toHaveLength(2);
      // The in-bounds point is placed exactly as it would be alone.
      const alone = computeQuadrantPointLabels(
        [{ label: 'Near', cx: 400, cy: 300 }],
        bounds,
        [],
        6,
        12,
        true,
        fit
      );
      expect(placed[1]!.x).toBe(alone[0]!.x);
      expect(placed[1]!.y).toBe(alone[0]!.y);
    }
  }, 20_000);
});

// Slice 2: the bpmn example's body copied with its names renamed and some
// lane headers lost, so nodes sit outside any lane. Every rerouted edge ran
// up to 26 full grid searches; this input took 96 s before the router's
// search budget, the filed one past 250 s.
describe('swimlane: nodes outside a lane (#3522)', () => {
  const src = readFileSync(
    join(__dirname, 'fixtures/swimlane-unknown-lanes-3522.dgmo'),
    'utf8'
  );

  it('is an error on each node outside a lane', async () => {
    const r = await validate(src);
    const lines = r.diagnostics
      .filter((d) => d.code === 'E_SWIMLANE_UNKNOWN_LANE')
      .map((d) => d.line);
    expect(lines).toEqual([44, 46, 48, 51, 117, 119, 121, 124]);
  }, 30_000);

  it('renders instead of hanging', async () => {
    const out = await render(src);
    expect(out.svg).toContain('<svg');
  }, 30_000);

  it('draws the partial diagram instead of hanging', async () => {
    const out = await render(src, { onError: 'silent' });
    expect(out.svg).toContain('<svg');
  }, 30_000);
});
