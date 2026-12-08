/**
 * `now-marker` and the `now` date value (§2B, diagrammo/diagrammo#2816).
 * Every test pins the clock through `setPinnedNow`; none reads the wall clock.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { DgmoError } from '../src/diagnostics';
import { renderForExport, parseVisualization } from '../src/d3';
import { parseCountdown } from '../src/countdown/parser';
import { setPinnedNow } from '../src/utils/now';
import {
  describeNowDistance,
  formatNowMarkerLabel,
  parseNowMarker,
  resolveNowMarker,
} from '../src/utils/now-marker';

const PIN = new Date(2026, 11, 8, 14, 30).getTime();

afterEach(() => setPinnedNow(null));

function parse(rest: string) {
  const diagnostics: DgmoError[] = [];
  const marker = parseNowMarker(rest, 1, diagnostics, { year: 2026 });
  return { marker, diagnostics };
}

describe('parseNowMarker', () => {
  it('reads now, a date, a time and a date with a time', () => {
    expect(parse('now').marker!.value).toEqual({ kind: 'now' });
    expect(parse('2026-12-08').marker!.value).toEqual({
      kind: 'date',
      year: 2026,
      month: 12,
      day: 8,
    });
    expect(parse('14:30').marker!.value).toEqual({
      kind: 'time',
      hour: 14,
      minute: 30,
    });
    expect(parse('2026-12-08 09:15').marker!.value).toMatchObject({
      kind: 'datetime',
      hour: 9,
      minute: 15,
    });
    expect(parse('Dec 8').marker!.value).toMatchObject({ month: 12, day: 8 });
  });

  it('peels a caption and a trailing lowercase color', () => {
    const { marker } = parse('now Standup blue');
    expect(marker!.caption).toBe('Standup');
    expect(marker!.color).toBe('blue');
  });

  it('errors on no value, naming now-marker now', () => {
    for (const rest of ['', 'teal']) {
      const { marker, diagnostics } = parse(rest);
      expect(marker).toBeNull();
      expect(diagnostics[0]!.severity).toBe('error');
      expect(diagnostics[0]!.message).toContain('now-marker now');
    }
  });

  it('gives one warning for a value that is not a date or a time', () => {
    for (const bad of ['someday', '25:00', '2026-02-30', '2026-12-08x']) {
      const { marker, diagnostics } = parse(bad);
      expect(marker, bad).toBeNull();
      expect(diagnostics[0]!.severity).toBe('warning');
      expect(diagnostics[0]!.message).toMatch(
        /^'.+' is not a date or a time\. Write now-marker now to mark the present\.$/
      );
    }
  });
});

describe('resolving and labelling', () => {
  it('resolves now at day grain, or to the minute when the chart has times', () => {
    const m = parse('now').marker!;
    const day = resolveNowMarker(m, { nowMs: PIN });
    expect(day.hasTime).toBe(false);
    expect(formatNowMarkerLabel(day)).toBe('Dec 8');
    const minute = resolveNowMarker(m, { nowMs: PIN, withTime: true });
    expect(formatNowMarkerLabel(minute, { oneDay: true })).toBe('14:30');
    expect(formatNowMarkerLabel(minute)).toBe('Dec 8 14:30');
  });

  it('gives a bare time today’s date', () => {
    const r = resolveNowMarker(parse('09:05').marker!, { nowMs: PIN });
    expect(r.at.getDate()).toBe(8);
    expect(r.at.getHours()).toBe(9);
  });

  it('never labels the mark "Today"', () => {
    const r = resolveNowMarker(parse('now').marker!, { nowMs: PIN });
    expect(formatNowMarkerLabel(r, { showYear: true })).toBe('Dec 8, 2026');
  });

  it('describes a distance in days, hours or coarser units', () => {
    const d = (n: number) => new Date(2026, 0, 1 + n).getTime();
    expect(describeNowDistance(d(0), d(9), false)).toBe('9 days');
    expect(describeNowDistance(d(0), d(1), false)).toBe('1 day');
    expect(describeNowDistance(d(0), d(120), false)).toBe('4 months');
    expect(describeNowDistance(PIN, PIN + 3 * 3_600_000, true)).toBe('3 hours');
  });
});

describe('timeline now-marker', () => {
  const SRC = `timeline T
now-marker 2024-06-01

2024-01-01 -> 2024-03-01 A
2024-09-01 B`;

  it('draws a full-height rule and a tab labelled with the date', async () => {
    const svg = await renderForExport(SRC, 'light');
    expect(svg).toContain('data-now-marker="2024-06-01"');
    expect(svg).toContain('now-marker-rule');
    expect(svg).toMatch(/now-marker-label[^>]*>Jun 1</);
    expect(svg).not.toContain('data-off-span');
  });

  it('stands an off-span mark past the edge with a break and the distance', async () => {
    const svg = await renderForExport(
      SRC.replace('2024-06-01', '2024-12-01'),
      'light'
    );
    expect(svg).toContain('data-off-span="after"');
    expect(svg).toContain('now-marker-break');
    expect(svg).toMatch(/now-marker-distance[^>]*>3 months</);
  });

  it('draws nothing without now-marker', async () => {
    const svg = await renderForExport(
      SRC.replace(/^now-marker.*\n/m, ''),
      'light'
    );
    expect(svg).not.toContain('now-marker');
  });

  it('errors on a bare now-marker line', () => {
    const p = parseVisualization(
      SRC.replace('now-marker 2024-06-01', 'now-marker')
    );
    expect(p.timelineNowMarker).toBeNull();
    expect(p.diagnostics.some((d) => /now-marker now/.test(d.message))).toBe(
      true
    );
  });
});

describe('`now` as a date value', () => {
  it('opens a timeline range to today', () => {
    setPinnedNow(new Date(2026, 0, 15, 9).getTime());
    const p = parseVisualization(`timeline T\n2020 -> now Still running\n`);
    expect(p.error).toBeNull();
    expect(p.timelineEvents[0]!.endDate).toBe('2026-01-15');
  });

  it('anchors a recurring countdown at today', () => {
    setPinnedNow(new Date(2026, 0, 15, 9).getTime());
    const p = parseCountdown(`countdown C\nsince now\nevery year\n`);
    expect(p.error).toBeNull();
  });
});
