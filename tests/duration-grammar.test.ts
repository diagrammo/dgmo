// One duration grammar (§2B.7, diagrammo/diagrammo#3493): a number then a
// unit, no space. One unit table; timeline has seconds in place of sprints.
// A duration in words is E_DURATION_WORDS with its fix, and the value
// applies. Countdown's cadence is the one duration written in words.
import { describe, it, expect } from 'vitest';
import { parseVisualization } from '../src/d3';
import { getPalette } from '../src/palettes';
import { parseGantt } from '../src/gantt/parser';
import { parsePert } from '../src/pert/parser';
import { parseDgmo } from '../src/dgmo-router';
import {
  durationWordsFix,
  SCHEDULE_DURATION_UNITS,
  TIMELINE_DURATION_UNITS,
} from '../src/utils/duration';

const palette = getPalette('nord').light;
const timeline = (src: string) => parseVisualization(src, palette);
const msgs = (ds: readonly { message: string }[]) => ds.map((d) => d.message);
const codes = (src: string) =>
  parseDgmo(src)
    .diagnostics.map((d) => `${d.severity}:${d.code ?? ''}`)
    .filter((c) => c !== 'warning:' && c !== 'error:');

describe('durationWordsFix', () => {
  it.each([
    ['3', 'days', SCHEDULE_DURATION_UNITS, '3d'],
    ['2', 'Weeks', SCHEDULE_DURATION_UNITS, '2w'],
    ['1.5', 'hours', SCHEDULE_DURATION_UNITS, '1.5h'],
    ['1', 'quarter', SCHEDULE_DURATION_UNITS, '1q'],
    ['2', 'sprints', SCHEDULE_DURATION_UNITS, '2sprint'],
    ['30', 'seconds', TIMELINE_DURATION_UNITS, '30s'],
    ['30', 'seconds', SCHEDULE_DURATION_UNITS, null],
    ['2', 'sprints', TIMELINE_DURATION_UNITS, null],
    ['two', 'days', SCHEDULE_DURATION_UNITS, null],
    ['3', 'crews', SCHEDULE_DURATION_UNITS, null],
  ])('%s %s → %s', (amount, word, units, fix) => {
    expect(durationWordsFix(amount, word, units)).toBe(fix);
  });
});

describe('gantt — positional token, `duration:` beside `start:`', () => {
  it('`Design 3 days` is E_DURATION_WORDS naming 3d, and schedules 3d', () => {
    const src = 'gantt\nstart-date 2026-01-05\nDesign 3 days\n';
    expect(codes(src)).toEqual(['error:E_DURATION_WORDS']);
    const g = parseGantt(src);
    expect(msgs(g.diagnostics)[0]).toContain(
      "Write it as a number and a unit: '3d'"
    );
    const task = g.nodes.find((n) => n.kind === 'task');
    expect(task).toMatchObject({
      label: 'Design',
      duration: { amount: 3, unit: 'd' },
    });
  });

  it('`duration: 2 weeks` is E_DURATION_WORDS naming 2w', () => {
    const src = 'gantt\nSetup start: 2026-03-15, duration: 2 weeks\n';
    expect(codes(src)).toEqual(['error:E_DURATION_WORDS']);
  });

  it('a name ending in a number word keeps its duration token', () => {
    expect(codes('gantt\nWait 3 days 3d\n')).toEqual([]);
  });

  it('an arrow target in words is declared with its fix', () => {
    const src = 'gantt\nKickoff 1w\n  -> Build 2 weeks\n';
    expect(codes(src)).toEqual(['error:E_DURATION_WORDS']);
  });
});

describe('pert — positional estimate', () => {
  it('`scrape hull 3 days` is E_DURATION_WORDS naming 3d', () => {
    const p = parsePert('pert\nscrape hull 3 days\n');
    expect(p.diagnostics.map((d) => d.code)).toEqual(['E_DURATION_WORDS']);
    expect(p.activities[0]!.duration!.m).toEqual({ amount: 3, unit: 'd' });
  });

  it('two numbers still error, and the hint never prints NaN', () => {
    const p = parsePert('pert\nscrape hull 3 x\n');
    expect(msgs(p.diagnostics).join(' ')).not.toContain('NaN');
  });
});

describe('timeline — `duration:` on a dated event', () => {
  it('reads q and bd, the units gantt has', () => {
    const t = timeline(
      'timeline\n2026-01-05 Refit duration: 1q\n2026-01-09 Caulk duration: 3bd\n'
    );
    expect(t.diagnostics).toEqual([]);
    expect(t.timelineEvents[0]!.endDate).toBe('2026-04-05');
    // Friday + 3 business days → Wednesday.
    expect(t.timelineEvents[1]!.endDate).toBe('2026-01-14');
  });

  it('takes any number of decimals, as gantt does', () => {
    const t = timeline('timeline\n2026-01-05 Refit duration: 1.125w\n');
    expect(t.diagnostics).toEqual([]);
    expect(t.timelineEvents[0]!.endDate).toBe('2026-01-13');
  });

  it('keeps `s` as seconds', () => {
    const t = timeline('timeline\n2026-01-05 10:00 Gun duration: 45s\n');
    expect(t.diagnostics).toEqual([]);
    expect(t.timelineEvents[0]!.endDate).toBe('2026-01-05 10:00:45');
  });

  it('`duration: 3 days` is E_DURATION_WORDS naming 3d, and applies', () => {
    const t = timeline('timeline\n2026-01-05 Refit duration: 3 days\n');
    expect(t.diagnostics.map((d) => d.code)).toEqual(['E_DURATION_WORDS']);
    expect(t.timelineEvents[0]!.endDate).toBe('2026-01-08');
  });

  it('`2sprint` warns that a timeline has no sprints', () => {
    const t = timeline('timeline\n2026-01-05 Refit duration: 2sprint\n');
    expect(msgs(t.diagnostics)).toEqual([
      expect.stringContaining('A timeline has no sprints'),
    ]);
  });

  it('a trailing `30d` on a dated event stays in the name', () => {
    const t = timeline('timeline\n1918 42d Street\n');
    expect(t.timelineEvents[0]!.label).toBe('42d Street');
  });
});

describe('timeline — positional token on an arrow line', () => {
  it('`5s` warns about seconds, never suggesting a sprint (#3492 slip)', () => {
    const t = timeline('timeline\nKickoff 1w\n  -> Build 5s\n');
    const m = msgs(t.diagnostics);
    expect(m).toEqual([expect.stringContaining("'5s' is seconds")]);
    expect(m.join(' ')).not.toContain('sprint');
    expect(t.timelineEvents.map((e) => e.label)).toContain('Build');
  });

  it('a `-5s->` lag warns and drops', () => {
    const t = timeline('timeline\nKickoff 1w\n  -5s-> Build 1w\n');
    expect(msgs(t.diagnostics)).toEqual([
      expect.stringContaining("'5s' is seconds"),
    ]);
  });

  it('`2sprint` warns that a timeline has no sprints', () => {
    const t = timeline('timeline\nKickoff 1w\n  -> Plan 2sprint\n');
    expect(msgs(t.diagnostics)).toEqual([
      expect.stringContaining('a timeline has no sprints'),
    ]);
  });

  it('reads q and bd as gantt does', () => {
    const t = timeline(
      'timeline\nKickoff 1w\n  -> Build 1q\n    -> Ship 3bd\n'
    );
    expect(t.diagnostics).toEqual([]);
  });
});

describe('countdown — the cadence is words', () => {
  it('`every 2 weeks` is the cadence', () => {
    expect(
      parseDgmo('countdown Release\nsince 2026-01-05\nevery 2 weeks\n')
        .diagnostics
    ).toEqual([]);
  });

  it('`every 2w` errors naming `every 2 weeks`', () => {
    const m = msgs(
      parseDgmo('countdown Release\nsince 2026-01-05\nevery 2w\n').diagnostics
    );
    expect(m.join(' ')).toContain('`every 2 weeks`');
  });
});
