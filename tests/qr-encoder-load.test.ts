import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CHART_TYPE_REGISTRY } from '../src/chart-type-registry';
import { render } from '../src/render';

const loads = vi.hoisted(() => ({ uqr: 0 }));
vi.mock('uqr', async (original) => {
  loads.uqr++;
  return original();
});

const ROOT = join(__dirname, '..');

describe('the QR encoder stays out of every other chart', () => {
  it('is named once in the source, behind a dynamic import', () => {
    const files = (
      readdirSync(join(ROOT, 'src'), { recursive: true }) as string[]
    )
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => [f, readFileSync(join(ROOT, 'src', f), 'utf8')] as const);
    const naming = files.filter(([, text]) => /['"]uqr['"]/.test(text));
    expect(naming.map(([f]) => f)).toEqual([join('qr', 'matrix.ts')]);
    expect(naming[0]![1].match(/['"]uqr['"]/g)).toHaveLength(1);
    expect(naming[0]![1]).toContain("await import('uqr')");
  });

  it('loads for a qr chart and for no other type', async () => {
    const types = CHART_TYPE_REGISTRY.map((d) => d.id).filter(
      (id) => id !== 'qr'
    );
    for (const type of types)
      await render(
        readFileSync(
          join(ROOT, 'tests', 'fixtures', 'conformance', `${type}.dgmo`),
          'utf8'
        )
      );
    expect(loads.uqr).toBe(0);

    await render('qr A\nlink https://a.co');
    expect(loads.uqr).toBe(1);
  }, 120_000);
});
