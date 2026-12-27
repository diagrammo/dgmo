// Six inputs that drew a wrong diagram with an empty diagnostics array
// (diagrammo/diagrammo#3210). Each now names itself with a line number.
import { describe, it, expect } from 'vitest';
import { validate } from '../src/index';
import { parseVisualization } from '../src/d3';
import { getPalette } from '../src/palettes';
import {
  DEFAULT_CLOUD_OPTIONS,
  type ParsedWordcloud,
} from '../src/visualizations/types';
import { COMPLETION_REGISTRY } from '../src/completion-registry';

const diags = (src: string) => validate(src).diagnostics;

describe('radar under three axes', () => {
  it('errors with the count on the last axis line', () => {
    const d = diags('radar Crew\n\nSpeed 80\nStrength 60');
    const hit = d.find((x) => x.code === 'E_RADAR_TOO_FEW_AXES');
    expect(hit).toMatchObject({ severity: 'error', line: 4 });
    expect(hit!.message).toContain('found 2');
  });

  it('stays quiet at three axes', () => {
    const d = diags('radar Crew\n\nSpeed 80\nStrength 60\nWits 70');
    expect(d.filter((x) => x.severity === 'error')).toEqual([]);
  });
});

describe('funnel with a rising stage', () => {
  it('warns once, on the first stage larger than the one above', () => {
    const d = diags('funnel Signups\n\nVisit 100\nSignup 300\nBuy 50\nPaid 60');
    const hits = d.filter((x) => x.code === 'W_FUNNEL_RISING_STAGE');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ severity: 'warning', line: 4 });
    expect(hits[0]!.message).toContain('Signup');
  });

  it('stays quiet for a narrowing funnel, equal stages included', () => {
    const d = diags(
      'funnel Signups\n\nVisit 300\nSignup 100\nTrial 100\nBuy 50'
    );
    expect(d.find((x) => x.code === 'W_FUNNEL_RISING_STAGE')).toBeUndefined();
  });
});

describe('wordcloud word-size', () => {
  const palette = getPalette('nord').light;
  const parse = (src: string) =>
    parseVisualization(src, palette) as ParsedWordcloud;

  it('reads the space-separated form the spec documents', () => {
    const r = parse('wordcloud T\nword-size 20 60\n\nrum 10\nsails 5');
    expect(r.cloudOptions).toMatchObject({ minSize: 20, maxSize: 60 });
    expect(r.diagnostics.filter((x) => x.severity === 'error')).toEqual([]);
  });

  it.each([
    ['word-size 20, 60'],
    ['word-size 60 20'],
    ['word-size 20'],
    ['word-size big small'],
  ])('errors on %s and keeps the default range', (line) => {
    const r = parse(`wordcloud T\n${line}\n\nrum 10\nsails 5`);
    const hit = r.diagnostics.find((x) =>
      x.message.startsWith('word-size takes')
    );
    expect(hit).toMatchObject({ severity: 'error', line: 2 });
    expect(r.cloudOptions.minSize).toBe(DEFAULT_CLOUD_OPTIONS.minSize);
    expect(r.cloudOptions.maxSize).toBe(DEFAULT_CLOUD_OPTIONS.maxSize);
  });
});

describe('boxes-and-lines layout word', () => {
  it.each([['mode lr'], ['layout TB'], ['direction RL']])(
    'errors on %s instead of drawing a box',
    (line) => {
      const src = `boxes-and-lines\n${line}\n\nA -> B`;
      const d = diags(src);
      expect(
        d.find((x) => x.message.startsWith('Unknown option'))
      ).toMatchObject({ severity: 'error', line: 2 });
    }
  );

  it('still reads a two-word box name as a box', () => {
    const d = diags('boxes-and-lines\nWeb Server -> Order Queue');
    expect(d.filter((x) => x.severity === 'error')).toEqual([]);
  });
});

describe('er notation', () => {
  it.each([['chen'], ['crow']])('warns on notation %s', (v) => {
    const d = diags(`er Schema\nnotation ${v}\n\nusers\n  id int pk`);
    expect(
      d.find((x) => x.message.startsWith('Unknown notation'))
    ).toMatchObject({ severity: 'warning', line: 2 });
  });

  it('accepts notation labels', () => {
    const d = diags('er Schema\nnotation labels\n\nusers\n  id int pk');
    expect(
      d.find((x) => x.message.startsWith('Unknown notation'))
    ).toBeUndefined();
  });

  it('completion offers only the notation the renderer reads', () => {
    const spec = COMPLETION_REGISTRY.get('er')!;
    expect(spec.directives['notation']!.values).toEqual(['labels']);
  });
});
