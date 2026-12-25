// A marker or era more than one chart span outside the tasks' dates is dropped
// with a warning (#2493). Drawn, it landed far off the canvas and resvg panicked
// in PNG export. Nearer ones are kept: the gallery fixtures draw one.
import { describe, it, expect } from 'vitest';
import { parseGantt } from '../src/gantt/parser';
import { calculateSchedule } from '../src/gantt/calculator';
import { parseDgmo } from '../src/dgmo-router';
import { render } from '../src/render';
import { getPalette } from '../src/palettes';

const palette = getPalette('nord').light;

const src = (extra: string) => `gantt
start-date 2026-01-05

Build 5d

${extra}
`;

const schedule = (extra: string) =>
  calculateSchedule(parseGantt(src(extra), palette));

const warnings = (r: {
  diagnostics: readonly { severity: string; message: string }[];
}) =>
  r.diagnostics.filter((d) => d.severity === 'warning').map((d) => d.message);

describe('gantt marker or era outside the task range (#2493)', () => {
  // Build runs 2026-01-05 to 2026-01-10: a 5-day span, so the kept range is
  // 2025-12-31 to 2026-01-15.
  it('keeps a marker up to one span past either end', () => {
    const r = schedule('marker 2026-01-15 After\nmarker 2025-12-31 Before');
    expect(r.markers.map((m) => m.label)).toEqual(['After', 'Before']);
    expect(warnings(r)).toEqual([]);
  });

  it('drops a marker just over one span past the end', () => {
    const r = schedule('marker 2026-01-16 After');
    expect(r.markers).toEqual([]);
    expect(warnings(r)[0]).toMatch(/marker "After" on 2026-01-16/);
  });

  it('keeps an era past the tasks but within one span', () => {
    const r = schedule('era 2026-01-12 -> 2026-01-20 Soon');
    expect(r.eras.map((e) => e.label)).toEqual(['Soon']);
    expect(warnings(r)).toEqual([]);
  });

  it('drops a marker after the range, with a warning naming it', () => {
    const r = schedule('marker 2026-07-01 Review');
    expect(r.markers).toEqual([]);
    expect(warnings(r)).toEqual([
      expect.stringMatching(/marker "Review" on 2026-07-01 is further outside/),
    ]);
  });

  it('drops a marker before the range', () => {
    const r = schedule('marker 2025-06-01 Kickoff');
    expect(r.markers).toEqual([]);
    expect(warnings(r)[0]).toMatch(/marker "Kickoff" on 2025-06-01/);
  });

  it('drops an era after the range, with a warning naming it', () => {
    const r = schedule('era 2026-08-01 -> 2026-09-01 Later');
    expect(r.eras).toEqual([]);
    expect(warnings(r)).toEqual([
      expect.stringMatching(/era "Later" \(2026-08-01 -> 2026-09-01\)/),
    ]);
  });

  it('keeps a marker inside the range and an era that overlaps it', () => {
    const r = schedule(
      'marker 2026-01-07 Midway\nera 2025-12-01 -> 2026-06-01 Wide'
    );
    expect(r.markers.map((m) => m.label)).toEqual(['Midway']);
    expect(r.eras.map((e) => e.label)).toEqual(['Wide']);
    expect(warnings(r)).toEqual([]);
  });

  it('keeps a marker on the last day of the range', () => {
    const r = schedule('marker 2026-01-10 End');
    expect(r.markers.map((m) => m.label)).toEqual(['End']);
  });

  it('bad dates: errors, and nothing reaches the renderer off the canvas', () => {
    const r = schedule(
      'marker 2026-13-45 Bad\nera 2026-02-30 -> 2027-99-99 BadEra\nmarker 2026-07-01 Review'
    );
    expect(
      r.diagnostics.filter((d) => d.severity === 'error').length
    ).toBeGreaterThan(0);
    expect(r.markers).toEqual([]);
    expect(r.eras).toEqual([]);
  });

  it('validation (CLI, MCP, editor) reports the dropped marker', () => {
    const { diagnostics } = parseDgmo(src('marker 2026-07-01 Review'));
    expect(
      diagnostics.some(
        (d) => d.severity === 'warning' && /marker "Review"/.test(d.message)
      )
    ).toBe(true);
  });

  it('the rendered SVG draws no marker far off the canvas', async () => {
    const { svg } = await render(src('marker 2026-07-01 Review'), {
      theme: 'light',
      palette: 'slate',
    });
    expect(svg).toContain('gantt-task');
    expect(svg).not.toContain('gantt-marker');
  });
});
