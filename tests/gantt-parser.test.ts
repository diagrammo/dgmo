import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseGantt } from '../src/gantt/parser';
import { calculateSchedule } from '../src/gantt/calculator';
import { getPalette } from '../src/palettes';

const palette = getPalette('nord').light;

describe('gantt parser', () => {
  describe('chart type', () => {
    it('accepts gantt on first line', () => {
      const result = parseGantt('gantt\nTask A duration: 10d', palette);
      expect(result.error).toBeNull();
    });

    it('rejects timeline on first line', () => {
      const result = parseGantt('timeline\nTask A duration: 10d', palette);
      expect(result.error).toMatch(/Expected chart type "gantt"/);
    });
  });

  describe('options', () => {
    it('parses start date', () => {
      const result = parseGantt(
        'gantt\nstart-date 2024-01-15\nTask duration: 10d',
        palette
      );
      expect(result.options.start).toBe('2024-01-15');
    });

    it('parses canonical start-date (decision #48)', () => {
      const result = parseGantt(
        'gantt\nstart-date 2024-01-15\nTask duration: 10d',
        palette
      );
      expect(result.options.start).toBe('2024-01-15');
    });

    it('parses the title from line 1', () => {
      const result = parseGantt('gantt My Plan\nTask duration: 10d', palette);
      expect(result.options.title).toBe('My Plan');
    });

    it('rejects bare now-marker, naming now-marker now (#2816)', () => {
      const result = parseGantt(
        'gantt\nnow-marker\nTask duration: 10d',
        palette
      );
      expect(result.options.nowMarker).toBeNull();
      const d = result.diagnostics.find((x) =>
        /now-marker now/.test(x.message)
      );
      expect(d).toBeDefined();
    });

    it('parses now-marker with a date, caption and color', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nnow-marker 2024-03-15 Launch teal\nTask duration: 10d',
        palette
      );
      expect(result.options.nowMarker).toMatchObject({
        value: { kind: 'date', year: 2024, month: 3, day: 15 },
        caption: 'Launch',
        color: 'teal',
      });
    });

    it('parses now-marker now', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nnow-marker now\nTask duration: 10d',
        palette
      );
      expect(result.options.nowMarker?.value).toEqual({ kind: 'now' });
    });

    it('reads a # after the value as caption text, not a comment (§1.2, #3466)', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nnow-marker now # mark the present\nTask duration: 10d',
        palette
      );
      expect(result.options.nowMarker?.caption).toBe('# mark the present');
    });

    it('leaves the caption empty when the note is a // line above (#3466)', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\n// mark the present\nnow-marker now\nTask duration: 10d',
        palette
      );
      expect(result.options.nowMarker?.value).toEqual({ kind: 'now' });
      expect(result.options.nowMarker?.caption).toBeFalsy();
      expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual(
        []
      );
    });

    it('treats the deleted today-marker as an unknown line', () => {
      const result = parseGantt(
        'gantt\ntoday-marker\nno-today-marker\nTask duration: 10d',
        palette
      );
      expect(result.options.nowMarker).toBeNull();
      expect(result.diagnostics.length).toBeGreaterThan(0);
    });

    it('parses critical-path bare keyword', () => {
      const result = parseGantt(
        'gantt\ncritical-path\nTask duration: 10d',
        palette
      );
      expect(result.options.criticalPath).toBe(true);
    });

    it('parses no-dependencies to disable', () => {
      const result = parseGantt(
        'gantt\nno-dependencies\nTask duration: 10d',
        palette
      );
      expect(result.options.dependencies).toBe(false);
    });

    it('defaults dependencies to true', () => {
      const result = parseGantt('gantt\nTask duration: 10d', palette);
      expect(result.options.dependencies).toBe(true);
    });

    it('defaults start to null (relative timeline)', () => {
      const result = parseGantt('gantt\nTask duration: 10d', palette);
      expect(result.options.start).toBeNull();
    });
  });

  describe('duration tasks', () => {
    it('parses basic duration task', () => {
      const result = parseGantt('gantt\nTask A duration: 10d', palette);
      expect(result.error).toBeNull();
      expect(result.nodes).toHaveLength(1);
      const task = result.nodes[0];
      expect(task.kind).toBe('task');
      if (task.kind === 'task') {
        expect(task.label).toBe('Task A');
        expect(task.duration).toEqual({ amount: 10, unit: 'd' });
        expect(task.uncertain).toBe(false);
      }
    });

    it('parses all duration units', () => {
      const input = [
        'gantt',
        'Days duration: 10d',
        'Business duration: 5bd',
        'Weeks duration: 2w',
        'Months duration: 3m',
        'Quarter duration: 1q',
        'HalfYear duration: 0.5y',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.error).toBeNull();
      expect(result.nodes).toHaveLength(6);

      const units = result.nodes.map((n) =>
        n.kind === 'task' ? n.duration?.unit : null
      );
      expect(units).toEqual(['d', 'bd', 'w', 'm', 'q', 'y']);
    });

    it('parses decimal durations', () => {
      const result = parseGantt('gantt\nTask duration: 1.5w', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.duration).toEqual({ amount: 1.5, unit: 'w' });
      }
    });

    it('parses uncertain duration', () => {
      const result = parseGantt('gantt\nTask duration: 30d?', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.uncertain).toBe(true);
        expect(task.duration).toEqual({ amount: 30, unit: 'd' });
      }
    });

    it('parses milestone (duration: 0d)', () => {
      const result = parseGantt('gantt\nMilestone duration: 0d', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.duration).toEqual({ amount: 0, unit: 'd' });
      }
    });
  });

  describe('explicit dates', () => {
    it('parses explicit date task (start: only → milestone)', () => {
      const result = parseGantt(
        'gantt\nDesign Review start: 2024-02-15',
        palette
      );
      expect(result.error).toBeNull();
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Design Review');
        expect(task.explicitStart).toBe('2024-02-15');
        expect(task.duration).toBeNull();
      }
    });

    it('parses start + duration task', () => {
      const result = parseGantt(
        'gantt\nTask start: 2024-01-15, duration: 30d',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.explicitStart).toBe('2024-01-15');
        expect(task.duration).toEqual({ amount: 30, unit: 'd' });
      }
    });

    it('parses start with datetime', () => {
      const result = parseGantt(
        'gantt\nKeynote start: 2024-06-15 14:30',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.explicitStart).toBe('2024-06-15 14:30');
        expect(task.duration).toBeNull();
      }
    });

    it('parses start + duration with datetime + h unit', () => {
      const result = parseGantt(
        'gantt\nTalk start: 2024-06-15 14:30, duration: 2h',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.explicitStart).toBe('2024-06-15 14:30');
        expect(task.duration).toEqual({ amount: 2, unit: 'h' });
      }
    });
  });

  describe('groups', () => {
    it('parses basic group', () => {
      const result = parseGantt(
        'gantt\n[Backend]\n  Task duration: 10d',
        palette
      );
      expect(result.error).toBeNull();
      expect(result.nodes).toHaveLength(1);
      const group = result.nodes[0];
      expect(group.kind).toBe('group');
      if (group.kind === 'group') {
        expect(group.name).toBe('Backend');
        expect(group.children).toHaveLength(1);
      }
    });

    it('parses group with same-line metadata', () => {
      const input =
        'gantt\ntag Team as t\n  Engineering blue\n[Backend] t: Engineering\n  Task duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.error).toBeNull();
      const group = result.nodes[0];
      if (group.kind === 'group') {
        expect(group.metadata.team).toBe('Engineering');
      }
    });

    it('parses nested groups', () => {
      const input = 'gantt\n[Backend]\n  [API]\n    Task duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.error).toBeNull();
      const outer = result.nodes[0];
      if (outer.kind === 'group') {
        expect(outer.children).toHaveLength(1);
        const inner = outer.children[0];
        if (inner.kind === 'group') {
          expect(inner.name).toBe('API');
          expect(inner.children).toHaveLength(1);
        }
      }
    });
  });

  describe('dependencies', () => {
    it('parses -> dependency under task', () => {
      const input =
        'gantt\nTask A duration: 10d\n  -> Task B\nTask B duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.error).toBeNull();
      const taskA = result.nodes[0];
      if (taskA.kind === 'task') {
        expect(taskA.dependencies).toHaveLength(1);
        expect(taskA.dependencies[0].targetName).toBe('Task B');
      }
    });

    it('parses -> with a [Group].Task reference', () => {
      const input =
        'gantt\nTask A duration: 10d\n  -> [Backend].Deploy\nDeploy duration: 10d';
      const result = parseGantt(input, palette);
      const taskA = result.nodes[0];
      if (taskA.kind === 'task') {
        expect(taskA.dependencies[0].targetName).toBe('[Backend].Deploy');
      }
    });

    it('parses -> with positive offset', () => {
      const input =
        'gantt\nTask A duration: 10d\n  -> Task B offset: 3bd\nTask B duration: 10d';
      const result = parseGantt(input, palette);
      const taskA = result.nodes[0];
      if (taskA.kind === 'task') {
        expect(taskA.dependencies[0].offset).toEqual({
          duration: { amount: 3, unit: 'bd' },
          direction: 1,
        });
      }
    });

    it('parses -> with negative offset', () => {
      const input =
        'gantt\nTask A duration: 10d\n  -> Task B offset: -5d\nTask B duration: 10d';
      const result = parseGantt(input, palette);
      const taskA = result.nodes[0];
      if (taskA.kind === 'task') {
        expect(taskA.dependencies[0].offset).toEqual({
          duration: { amount: 5, unit: 'd' },
          direction: -1,
        });
      }
    });

    it('parses -> with zero offset', () => {
      const input =
        'gantt\nTask A duration: 10d\n  -> Task B offset: 0bd\nTask B duration: 10d';
      const result = parseGantt(input, palette);
      const taskA = result.nodes[0];
      if (taskA.kind === 'task') {
        expect(taskA.dependencies[0].offset).toEqual({
          duration: { amount: 0, unit: 'bd' },
          direction: 1,
        });
      }
    });

    it('warns on invalid dep offset', () => {
      const input =
        'gantt\nTask A duration: 10d\n  -> Task B offset: abc\nTask B duration: 10d';
      const result = parseGantt(input, palette);
      expect(
        result.diagnostics.some((d) => d.message.includes('Invalid offset'))
      ).toBe(true);
    });

    it('warns on explicit + prefix in dep offset', () => {
      const input =
        'gantt\nTask A duration: 10d\n  -> Task B offset: +5bd\nTask B duration: 10d';
      const result = parseGantt(input, palette);
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('Explicit "+" is not supported')
        )
      ).toBe(true);
    });

    it('rejects lag on task line with soft error', () => {
      const result = parseGantt(
        'gantt\nTask duration: 10bd, lag: 5bd',
        palette
      );
      expect(result.error).toBeNull();
      expect(
        result.diagnostics.some(
          (d) =>
            d.severity === 'error' &&
            d.message.includes('"lag" is no longer supported')
        )
      ).toBe(true);
    });

    // #3447 (§13.9, §26.9): the slot holds a lag or a lead and nothing else.
    // Other text is E_INVALID_DEPENDENCY and the line is not read.
    it.each([
      ['a PERT typed dependency', '  -SS+2d-> Design 5d', 'SS+2d'],
      ['a free-text label', '  -blocks-> Design', 'blocks'],
      ['a spaced lag', '  -3w -> Design', '3w'],
    ])('refuses %s in the arrow slot', (_what, arrow, label) => {
      const input = `gantt\nTask A 10d\n${arrow}\nDesign 10d`;
      const result = parseGantt(input, palette);
      const errs = result.diagnostics.filter((d) => d.severity === 'error');
      expect(errs.map((d) => d.code)).toEqual(['E_INVALID_DEPENDENCY']);
      expect(errs[0]!.line).toBe(3);
      expect(errs[0]!.message).toContain(`"-${label}->"`);
      const taskA = result.nodes[0];
      expect(taskA.kind === 'task' && taskA.dependencies).toEqual([]);
    });

    it('reads a lag, a lead and a plain arrow with no diagnostic', () => {
      const input =
        'gantt\nTask A 10d\n  -3w-> B\n  --2d-> C\n  -> D\nB 2d\nC 2d\nD 2d';
      const result = parseGantt(input, palette);
      expect(result.diagnostics).toEqual([]);
      const taskA = result.nodes[0];
      if (taskA.kind === 'task') {
        expect(taskA.dependencies.map((d) => d.offset?.direction)).toEqual([
          1,
          -1,
          undefined,
        ]);
      }
    });
  });

  describe('task-level offset', () => {
    it('parses positive task offset', () => {
      const result = parseGantt(
        'gantt\nTask duration: 10bd, offset: 8bd',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.offset).toEqual({
          duration: { amount: 8, unit: 'bd' },
          direction: 1,
        });
        expect(task.metadata.offset).toBeUndefined();
      }
    });

    it('parses negative task offset', () => {
      const result = parseGantt(
        'gantt\nTask duration: 10bd, offset: -3bd',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.offset).toEqual({
          duration: { amount: 3, unit: 'bd' },
          direction: -1,
        });
      }
    });

    it('warns on invalid task offset', () => {
      const result = parseGantt(
        'gantt\nTask duration: 10bd, offset: abc',
        palette
      );
      expect(
        result.diagnostics.some((d) => d.message.includes('Invalid offset'))
      ).toBe(true);
    });
  });

  describe('comments', () => {
    it('parses comment under task', () => {
      const input = 'gantt\nTask A duration: 10d\n  // This is a comment';
      const result = parseGantt(input, palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.comment).toBe('This is a comment');
      }
    });

    it('accumulates multi-line comments', () => {
      const input = 'gantt\nTask A duration: 10d\n  // Line 1\n  // Line 2';
      const result = parseGantt(input, palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.comment).toBe('Line 1\nLine 2');
      }
    });

    it('ignores top-level comments', () => {
      const input = 'gantt\n// Top comment\nTask A duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.error).toBeNull();
      expect(result.nodes).toHaveLength(1);
    });
  });

  describe('progress', () => {
    it('parses progress: key in metadata', () => {
      const result = parseGantt(
        'gantt\nTask duration: 10d, progress: 50',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.progress).toBe(50);
      }
    });
  });

  describe('tag groups', () => {
    it('parses tag block with entries', () => {
      const input =
        'gantt\ntag Team as t\n  Engineering blue\n  Design purple\nTask duration: 10d, t: Engineering';
      const result = parseGantt(input, palette);
      expect(result.tagGroups).toHaveLength(1);
      expect(result.tagGroups[0].name).toBe('Team');
      expect(result.tagGroups[0].alias).toBe('t');
      expect(result.tagGroups[0].entries).toHaveLength(2);
    });

    it('first entry is default', () => {
      const input =
        'gantt\ntag Team as t\n  Engineering blue\n  Design purple\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.tagGroups[0].defaultValue).toBe('Engineering');
    });

    it('tag inheritance from parent group', () => {
      const input =
        'gantt\ntag Team as t\n  Engineering blue\n[Backend] t: Engineering\n  Task duration: 10d';
      const result = parseGantt(input, palette);
      const group = result.nodes[0];
      if (group.kind === 'group') {
        const task = group.children[0];
        if (task.kind === 'task') {
          expect(task.metadata.team).toBe('Engineering');
        }
      }
    });

    it('child overrides inherited tag', () => {
      const input =
        'gantt\ntag Team as t\n  Engineering blue\n  QA orange\n[Backend] t: Engineering\n  Task duration: 10d, t: QA';
      const result = parseGantt(input, palette);
      const group = result.nodes[0];
      if (group.kind === 'group') {
        const task = group.children[0];
        if (task.kind === 'task') {
          expect(task.metadata.team).toBe('QA');
        }
      }
    });
  });

  describe('holiday block', () => {
    it('parses holiday dates', () => {
      const input =
        'gantt\nstart-date 2026-01-05\nholiday\n  2024-01-01 New Year\n  2024-12-25 Christmas\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.holidays.dates).toHaveLength(2);
      expect(result.holidays.dates[0].date).toBe('2024-01-01');
      expect(result.holidays.dates[0].label).toBe('New Year');
    });

    it('parses holiday ranges', () => {
      const input =
        'gantt\nstart-date 2026-01-05\nholiday\n  2024-12-24 -> 2024-12-31 Winter Break\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.holidays.ranges).toHaveLength(1);
      expect(result.holidays.ranges[0].startDate).toBe('2024-12-24');
      expect(result.holidays.ranges[0].endDate).toBe('2024-12-31');
    });

    it('parses workweek override', () => {
      const input = 'gantt\nholiday\n  workweek sun-thu\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.holidays.workweek).toEqual([
        'sun',
        'mon',
        'tue',
        'wed',
        'thu',
      ]);
    });

    it('default workweek is mon-fri', () => {
      const result = parseGantt('gantt\nTask duration: 10d', palette);
      expect(result.holidays.workweek).toEqual([
        'mon',
        'tue',
        'wed',
        'thu',
        'fri',
      ]);
    });

    it('parses single-line holiday', () => {
      const input =
        'gantt\nstart-date 2026-01-05\nholiday 2024-12-25 Christmas\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.holidays.dates).toHaveLength(1);
      expect(result.holidays.dates[0].date).toBe('2024-12-25');
      expect(result.holidays.dates[0].label).toBe('Christmas');
    });

    it('holiday entries do not trigger migration warnings (AC 14)', () => {
      const input =
        'gantt\nholiday\n  2024-02-19 Presidents Day\n  2024-12-25 Christmas\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('Gantt task syntax changed')
        )
      ).toBe(false);
    });
  });

  describe('eras and markers', () => {
    it('parses era', () => {
      const input =
        'gantt\nstart-date 2024-01-01\nera 2024-01 -> 2024-06 Phase 1\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.eras).toHaveLength(1);
      expect(result.eras[0].startDate).toBe('2024-01');
      expect(result.eras[0].endDate).toBe('2024-06');
      expect(result.eras[0].label).toBe('Phase 1');
    });

    it('parses marker', () => {
      const input =
        'gantt\nstart-date 2026-01-05\nmarker 2024-03-01 Kickoff\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.markers).toHaveLength(1);
      expect(result.markers[0].date).toBe('2024-03-01');
      expect(result.markers[0].label).toBe('Kickoff');
    });
  });

  describe('top-level workweek', () => {
    it('parses workweek at top level (outside holiday block)', () => {
      const input = 'gantt\nworkweek sun-thu\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.holidays.workweek).toEqual([
        'sun',
        'mon',
        'tue',
        'wed',
        'thu',
      ]);
    });

    it('workweek inside holiday block still works', () => {
      const input = 'gantt\nholiday\n  workweek sun-thu\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.holidays.workweek).toEqual([
        'sun',
        'mon',
        'tue',
        'wed',
        'thu',
      ]);
    });

    it('warns on invalid top-level workweek', () => {
      const input = 'gantt\nworkweek bogus\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(
        result.diagnostics.some((d) => d.message.includes('Invalid workweek'))
      ).toBe(true);
    });

    // #2192: an Object.prototype key must not resolve as a weekday. Before the
    // fix `mon-constructor` looped forever; a hang here hits the test timeout.
    it.each([
      'mon-constructor',
      'mon-__proto__',
      'constructor-fri',
      'mon, constructor',
      'mon, __proto__',
    ])('rejects prototype-key workweek %s', (spec) => {
      const input = `gantt\nworkweek ${spec}\nTask duration: 10d`;
      const result = parseGantt(input, palette);
      expect(
        result.diagnostics.some((d) => d.message.includes('Invalid workweek'))
      ).toBe(true);
      expect(result.holidays.workweek).toEqual([
        'mon',
        'tue',
        'wed',
        'thu',
        'fri',
      ]);
    });

    it('rejects a prototype-key workweek inside a holiday block', () => {
      const input =
        'gantt\nholiday\n  workweek mon-constructor\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(
        result.diagnostics.some((d) => d.message.includes('Invalid workweek'))
      ).toBe(true);
    });

    it('mon-fri still gives five days', () => {
      const result = parseGantt(
        'gantt\nworkweek mon-fri\nTask duration: 10d',
        palette
      );
      expect(result.holidays.workweek).toEqual([
        'mon',
        'tue',
        'wed',
        'thu',
        'fri',
      ]);
    });
  });

  describe('era block form', () => {
    it('parses bare era keyword with indented entries', () => {
      const input = [
        'gantt',
        'start-date 2024-01-01',
        'era',
        '  2024-01 -> 2024-06 Phase 1',
        '  2024-06 -> 2024-12 Phase 2',
        'Task duration: 10d',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.eras).toHaveLength(2);
      expect(result.eras[0].startDate).toBe('2024-01');
      expect(result.eras[0].endDate).toBe('2024-06');
      expect(result.eras[0].label).toBe('Phase 1');
      expect(result.eras[1].startDate).toBe('2024-06');
      expect(result.eras[1].endDate).toBe('2024-12');
      expect(result.eras[1].label).toBe('Phase 2');
    });

    it('parses era block entry with color', () => {
      const input =
        'gantt\nstart-date 2024-01-01\nera\n  2024-01 -> 2024-06 Sprint blue\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.eras).toHaveLength(1);
      expect(result.eras[0].label).toBe('Sprint');
      expect(result.eras[0].color).not.toBeNull();
    });

    it('inline era still works alongside block form', () => {
      const input = [
        'gantt',
        'start-date 2024-01-01',
        'era 2024-01 -> 2024-06 Phase 1',
        'era',
        '  2024-06 -> 2024-12 Phase 2',
        'Task duration: 10d',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.eras).toHaveLength(2);
    });
  });

  describe('marker block form', () => {
    it('parses bare marker keyword with indented entries', () => {
      const input = [
        'gantt',
        'start-date 2026-01-05',
        'marker',
        '  2024-03-01 Kickoff',
        '  2024-06-15 Release',
        'Task duration: 10d',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.markers).toHaveLength(2);
      expect(result.markers[0].date).toBe('2024-03-01');
      expect(result.markers[0].label).toBe('Kickoff');
      expect(result.markers[1].date).toBe('2024-06-15');
      expect(result.markers[1].label).toBe('Release');
    });

    it('parses marker block entry with color', () => {
      const input =
        'gantt\nstart-date 2026-01-05\nmarker\n  2024-03-01 Launch green\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.markers).toHaveLength(1);
      expect(result.markers[0].label).toBe('Launch');
      expect(result.markers[0].color).not.toBeNull();
    });

    it('inline marker still works alongside block form', () => {
      const input = [
        'gantt',
        'start-date 2026-01-05',
        'marker 2024-03-01 Kickoff',
        'marker',
        '  2024-06-15 Release',
        'Task duration: 10d',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.markers).toHaveLength(2);
    });
  });

  describe('validation errors', () => {
    it('reports bare labels as soft error and continues parsing', () => {
      const result = parseGantt(
        'gantt\nSome Text\nValid Task duration: 10d',
        palette
      );
      expect(result.error).toBeNull();
      expect(
        result.diagnostics.some(
          (d) => d.severity === 'error' && d.code === 'E_UNRECOGNIZED_LINE'
        )
      ).toBe(true);
      expect(result.nodes).toHaveLength(1);
    });

    it('reports parallel as reserved keyword and continues', () => {
      const result = parseGantt(
        'gantt\nparallel duration: 10d\nNext Task duration: 10d',
        palette
      );
      expect(result.error).toBeNull();
      expect(
        result.diagnostics.some(
          (d) =>
            d.severity === 'error' && d.message.includes('reserved keyword')
        )
      ).toBe(true);
      expect(result.nodes).toHaveLength(2);
    });
  });

  describe('flat task list (no groups)', () => {
    it('accepts flat sequential tasks', () => {
      const input = [
        'gantt',
        'Research duration: 14d',
        'Design duration: 7d',
        'Testing duration: 3d',
        'Ship duration: 0d',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.error).toBeNull();
      expect(result.nodes).toHaveLength(4);
      expect(result.nodes.every((n) => n.kind === 'task')).toBe(true);
    });
  });

  describe('datetime and sub-day durations', () => {
    it('parses h duration task', () => {
      const result = parseGantt('gantt\nMeeting duration: 2h', palette);
      expect(result.error).toBeNull();
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.duration).toEqual({ amount: 2, unit: 'h' });
      }
    });

    it('parses min duration task', () => {
      const result = parseGantt('gantt\nWorkshop duration: 90min', palette);
      expect(result.error).toBeNull();
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.duration).toEqual({ amount: 90, unit: 'min' });
      }
    });

    it('parses 1.5h fractional duration', () => {
      const result = parseGantt('gantt\nSession duration: 1.5h', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.duration).toEqual({ amount: 1.5, unit: 'h' });
      }
    });

    it('30min is minutes, 30m is months (disambiguation)', () => {
      const result = parseGantt(
        'gantt\nMeeting duration: 30min\nPhase duration: 30m',
        palette
      );
      expect(result.error).toBeNull();
      expect(result.nodes).toHaveLength(2);
      const task1 = result.nodes[0];
      const task2 = result.nodes[1];
      if (task1.kind === 'task') expect(task1.duration?.unit).toBe('min');
      if (task2.kind === 'task') expect(task2.duration?.unit).toBe('m');
    });

    it('parses start option with datetime', () => {
      const result = parseGantt(
        'gantt\nstart-date 2024-06-15 08:00\nTask duration: 2h',
        palette
      );
      expect(result.options.start).toBe('2024-06-15 08:00');
    });

    it('parses now-marker with a datetime', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nnow-marker 2024-06-15 14:00\nTask duration: 2h',
        palette
      );
      expect(result.options.nowMarker?.value).toEqual({
        kind: 'datetime',
        year: 2024,
        month: 6,
        day: 15,
        hour: 14,
        minute: 0,
      });
    });

    it('parses era with datetime', () => {
      const result = parseGantt(
        'gantt\nstart-date 2024-06-15\nera 2024-06-15 09:00 -> 2024-06-15 12:00 Morning\nTask duration: 2h',
        palette
      );
      expect(result.eras).toHaveLength(1);
      expect(result.eras[0].startDate).toBe('2024-06-15 09:00');
      expect(result.eras[0].endDate).toBe('2024-06-15 12:00');
    });

    it('parses marker with datetime', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nmarker 2024-06-15 10:30 Coffee Break\nTask duration: 2h',
        palette
      );
      expect(result.markers).toHaveLength(1);
      expect(result.markers[0].date).toBe('2024-06-15 10:30');
      expect(result.markers[0].label).toBe('Coffee Break');
    });
  });

  describe('sort tag directive', () => {
    it('removed `sort tag` warns W_UNKNOWN_DIRECTIVE and has no effect', () => {
      const input = [
        'gantt',
        'sort tag',
        'tag Team',
        '  Eng blue',
        'start-date 2024-01-15',
        'Task duration: 10d',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.error).toBeNull();
      expect(result.options.sort).toBe('default');
      expect(result.diagnostics.map((d) => d.code)).toContain(
        'W_UNKNOWN_DIRECTIVE'
      );
    });

    it('removed `sort tag:Team` warns W_UNKNOWN_DIRECTIVE; `lane-by Team` is canonical', () => {
      const body = [
        'tag Team',
        '  Eng blue',
        'start-date 2024-01-15',
        'Task duration: 10d',
      ];
      const removed = parseGantt(
        ['gantt', 'sort tag:Team', ...body].join('\n'),
        palette
      );
      expect(removed.options.sort).toBe('default');
      expect(removed.options.defaultSwimlaneGroup).toBeNull();
      expect(removed.diagnostics.map((d) => d.code)).toContain(
        'W_UNKNOWN_DIRECTIVE'
      );
      const result = parseGantt(
        ['gantt', 'lane-by Team', ...body].join('\n'),
        palette
      );
      expect(result.error).toBeNull();
      expect(result.options.sort).toBe('tag');
      expect(result.options.defaultSwimlaneGroup).toBe('Team');
    });

    it('warns and falls back when no tag groups defined', () => {
      const input =
        'gantt\nlane-by Team\nstart-date 2024-01-15\nTask duration: 10d';
      const result = parseGantt(input, palette);
      expect(result.options.sort).toBe('default');
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('lane-by has no effect')
        )
      ).toBe(true);
    });

    it('`sort date` is no directive: it reads as a task line', () => {
      const input = 'gantt\nstart-date 2024-01-15\nsort date 5d';
      const result = parseGantt(input, palette);
      const task = result.nodes.find((n) => n.kind === 'task');
      expect(task?.kind === 'task' && task.label).toBe('sort date');
      expect(result.options.sort).toBe('default');
    });
  });

  describe('sprints', () => {
    it('parses sprint-length 2w', () => {
      const result = parseGantt(
        'gantt\nsprint-length 2w\nTask duration: 10d',
        palette
      );
      expect(result.options.sprintLength).toEqual({ amount: 2, unit: 'w' });
    });

    it('parses sprint-number 5', () => {
      const result = parseGantt(
        'gantt\nsprint-number 5\nTask duration: 10d',
        palette
      );
      expect(result.options.sprintNumber).toBe(5);
    });

    it('parses sprint-start date', () => {
      const result = parseGantt(
        'gantt\nsprint-start 2026-04-06\nTask duration: 10d',
        palette
      );
      expect(result.options.sprintStart).toBe('2026-04-06');
    });

    it('rejects sprint-length 10bd', () => {
      const result = parseGantt(
        'gantt\nsprint-length 10bd\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('only accepts "d" or "w"')
        )
      ).toBe(true);
    });

    it('rejects sprint-length 2sprint (circular)', () => {
      const result = parseGantt(
        'gantt\nsprint-length 2sprint\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('only accepts "d" or "w"')
        )
      ).toBe(true);
    });

    it('rejects sprint-length 3m', () => {
      const result = parseGantt(
        'gantt\nsprint-length 3m\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('only accepts "d" or "w"')
        )
      ).toBe(true);
    });

    it('rejects sprint-length 0d', () => {
      const result = parseGantt(
        'gantt\nsprint-length 0d\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) => d.message.includes('greater than 0'))
      ).toBe(true);
    });

    it('rejects sprint-number 0', () => {
      const result = parseGantt(
        'gantt\nsprint-number 0\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) => d.message.includes('positive integer'))
      ).toBe(true);
    });

    it('rejects sprint-number 2.5 (non-integer)', () => {
      const result = parseGantt(
        'gantt\nsprint-number 2.5\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) => d.message.includes('positive integer'))
      ).toBe(true);
    });

    it('rejects sprint-start with partial date', () => {
      const result = parseGantt(
        'gantt\nsprint-start 2026-04\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) => d.message.includes('full date'))
      ).toBe(true);
    });

    it('rejects sprint-start with invalid date values', () => {
      const result = parseGantt(
        'gantt\nsprint-start 2026-13-45\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) => d.message.includes('not a valid date'))
      ).toBe(true);
    });

    it('rejects fractional sprint-length that does not resolve to whole days', () => {
      const result = parseGantt(
        'gantt\nsprint-length 1.5w\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('whole number of days')
        )
      ).toBe(true);
    });

    it('accepts sprint-length 0.5w (resolves to 3.5d → rejected)', () => {
      const result = parseGantt(
        'gantt\nsprint-length 0.5w\nTask duration: 10d',
        palette
      );
      expect(
        result.diagnostics.some((d) =>
          d.message.includes('whole number of days')
        )
      ).toBe(true);
    });

    it('sets sprintMode explicit when sprint option present', () => {
      const result = parseGantt(
        'gantt\nsprint-length 2w\nTask duration: 10d',
        palette
      );
      expect(result.options.sprintMode).toBe('explicit');
    });

    it('sets sprintMode explicit when sprint option present without s unit', () => {
      const result = parseGantt(
        'gantt\nsprint-number 3\nstart-date 2026-01-01\nTask duration: 10d',
        palette
      );
      expect(result.options.sprintMode).toBe('explicit');
      expect(result.options.sprintLength).toEqual({ amount: 2, unit: 'w' });
    });

    it('parses 2sprint as sprint duration', () => {
      const result = parseGantt('gantt\nTask A duration: 2sprint', palette);
      const task = result.nodes.find((n) => n.kind === 'task');
      expect(task).toBeDefined();
      if (task?.kind === 'task') {
        expect(task.duration).toEqual({ amount: 2, unit: 's' });
      }
    });

    it('parses 0.5sprint as fractional sprint duration', () => {
      const result = parseGantt('gantt\nTask A duration: 0.5sprint', palette);
      const task = result.nodes.find((n) => n.kind === 'task');
      if (task?.kind === 'task') {
        expect(task.duration).toEqual({ amount: 0.5, unit: 's' });
      }
    });

    it('auto-enables sprint mode when s unit used without options', () => {
      const result = parseGantt('gantt\nTask A duration: 2sprint', palette);
      expect(result.options.sprintMode).toBe('auto');
      expect(result.options.sprintLength).toEqual({ amount: 2, unit: 'w' });
      expect(result.options.sprintNumber).toBe(1);
    });

    it('parses canonical 3sprint as 3 sprints (decision #118)', () => {
      const result = parseGantt('gantt\nTask A duration: 3sprint', palette);
      const task = result.nodes.find((n) => n.kind === 'task');
      expect(task).toBeDefined();
      if (task?.kind === 'task') {
        expect(task.duration).toEqual({ amount: 3, unit: 's' });
      }
      expect(result.options.sprintMode).toBe('auto');
    });

    it.each(['3s', '3sp'])(
      'the removed positional %s names 3sprint (#3492)',
      (token) => {
        const result = parseGantt(
          `gantt\nstart-date 2024-01-15\nDesign ${token}`,
          palette
        );
        const w = result.diagnostics.find(
          (d) => d.code === 'W_UNKNOWN_DIRECTIVE'
        );
        expect(w?.message).toContain("Did you mean '3sprint'?");
        expect(result.options.sprintMode).toBeNull();
      }
    );

    it('parses positional sprint duration in new syntax', () => {
      const result = parseGantt(
        'gantt\nstart-date 2024-01-15\n\nDesign 2sprint',
        palette
      );
      expect(result.error).toBeNull();
      const task = result.nodes.find((n) => n.kind === 'task');
      expect(task).toBeDefined();
      if (task?.kind === 'task') {
        expect(task.duration).toEqual({ amount: 2, unit: 's' });
      }
      expect(result.options.sprintMode).toBe('auto');
    });

    it('parses start + duration with s unit', () => {
      const result = parseGantt(
        'gantt\nTask A start: 2026-01-15, duration: 2sprint',
        palette
      );
      const task = result.nodes.find((n) => n.kind === 'task');
      if (task?.kind === 'task') {
        expect(task.duration).toEqual({ amount: 2, unit: 's' });
        expect(task.explicitStart).toBe('2026-01-15');
      }
    });

    it('parses all sprint options together', () => {
      const input = [
        'gantt',
        'sprint-length 3w',
        'sprint-number 5',
        'sprint-start 2026-01-05',
        'start-date 2026-03-01',
        'Task A duration: 2sprint',
        'Task B duration: 1sprint',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.options.sprintLength).toEqual({ amount: 3, unit: 'w' });
      expect(result.options.sprintNumber).toBe(5);
      expect(result.options.sprintStart).toBe('2026-01-05');
      expect(result.options.sprintMode).toBe('explicit');
    });

    it('preserves s unit in AST as first-class unit', () => {
      const result = parseGantt(
        'gantt\nsprint-length 2w\nDesign duration: 2sprint\nBuild duration: 1sprint',
        palette
      );
      const tasks = result.nodes.filter((n) => n.kind === 'task');
      expect(tasks).toHaveLength(2);
      if (tasks[0].kind === 'task') {
        expect(tasks[0].duration?.unit).toBe('s');
      }
    });
  });

  // ── New syntax edge cases ────────────────────────────────

  describe('new syntax edge cases', () => {
    it('AC 1: duration-only task — no diagnostics', () => {
      const result = parseGantt('gantt\nTask Name duration: 30bd', palette);
      expect(result.nodes).toHaveLength(1);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Task Name');
        expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
      }
      expect(
        result.diagnostics.filter((d) => d.severity === 'warning')
      ).toHaveLength(0);
    });

    it('AC 2: start-only task → milestone', () => {
      const result = parseGantt('gantt\nTask Name start: 2024-01-15', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Task Name');
        expect(task.explicitStart).toBe('2024-01-15');
        expect(task.duration).toBeNull();
      }
    });

    it('AC 3: start + duration task', () => {
      const result = parseGantt(
        'gantt\nTask Name start: 2024-01-15, duration: 30d',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.explicitStart).toBe('2024-01-15');
        expect(task.duration).toEqual({ amount: 30, unit: 'd' });
      }
    });

    it('AC 4: duration + offset + progress extracted from metadata', () => {
      const result = parseGantt(
        'gantt\nTask Name duration: 30bd, offset: -5bd, progress: 80',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
        expect(task.offset).toEqual({
          duration: { amount: 5, unit: 'bd' },
          direction: -1,
        });
        expect(task.progress).toBe(80);
      }
    });

    it('AC 5: uncertain duration flag', () => {
      const result = parseGantt('gantt\nTask Name duration: 30bd?', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.uncertain).toBe(true);
        expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
      }
    });

    it('AC 9: multi-word name before duration key', () => {
      const result = parseGantt('gantt\nPhase 2 Rollout duration: 5d', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Phase 2 Rollout');
        expect(task.duration).toEqual({ amount: 5, unit: 'd' });
      }
    });

    it('AC 10: bare name with no duration or start → soft error', () => {
      const result = parseGantt('gantt\nTask Name', palette);
      expect(
        result.diagnostics.some(
          (d) => d.severity === 'error' && d.code === 'E_UNRECOGNIZED_LINE'
        )
      ).toBe(true);
      expect(result.nodes).toHaveLength(0);
    });

    it('AC 15: duration: 0d → milestone', () => {
      const result = parseGantt('gantt\nMilestone duration: 0d', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.duration).toEqual({ amount: 0, unit: 'd' });
      }
    });

    it('task with tag metadata via comma-separated keys', () => {
      const input = [
        'gantt',
        'tag Team as t',
        '  Engineering blue',
        'tag Phase as p',
        '  Foundation green',
        'Task Name duration: 30bd, t: Engineering, p: Foundation',
      ].join('\n');
      const result = parseGantt(input, palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Task Name');
        expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
        expect(task.metadata.team).toBe('Engineering');
        expect(task.metadata.phase).toBe('Foundation');
      }
    });

    it('start option not confused with task start: metadata', () => {
      const result = parseGantt(
        'gantt\nstart-date 2024-01-15\nTask duration: 5d',
        palette
      );
      expect(result.options.start).toBe('2024-01-15');
      expect(result.nodes).toHaveLength(1);
    });

    it('task name starting with Start parsed correctly', () => {
      const result = parseGantt('gantt\nStart Phase 2 duration: 5d', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Start Phase 2');
        expect(task.duration).toEqual({ amount: 5, unit: 'd' });
      }
    });

    it('empty task name emits error', () => {
      const result = parseGantt('gantt\nduration: 5d', palette);
      expect(
        result.diagnostics.some(
          (d) =>
            d.severity === 'error' &&
            d.message.includes('Task name cannot be empty')
        )
      ).toBe(true);
    });

    it('invalid duration value emits error', () => {
      const result = parseGantt('gantt\nTask Name duration: abc', palette);
      expect(
        result.diagnostics.some(
          (d) =>
            d.severity === 'error' && d.message.includes('Invalid duration')
        )
      ).toBe(true);
    });

    it('invalid start date emits error', () => {
      const result = parseGantt('gantt\nTask Name start: not-a-date', palette);
      expect(
        result.diagnostics.some(
          (d) =>
            d.severity === 'error' && d.message.includes('Invalid start date')
        )
      ).toBe(true);
    });

    it('trailing color name is preserved in metadata', () => {
      const result = parseGantt(
        'gantt\ntag Team as t\n  Engineering blue\nBuild Dashboard blue duration: 5d, t: Engineering',
        palette
      );
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Build Dashboard');
        expect(task.metadata.color).toBe('blue');
      }
    });

    it('as <alias> works on new-syntax task lines', () => {
      const input = [
        'gantt',
        'Deploy Backend as db duration: 5d',
        'Frontend duration: 3d',
        '  -> db',
      ].join('\n');
      const result = parseGantt(input, palette);
      expect(result.nodes).toHaveLength(2);
      const taskA = result.nodes[0];
      const taskB = result.nodes[1];
      if (taskA.kind === 'task') {
        expect(taskA.label).toBe('Deploy Backend');
      }
      if (taskB.kind === 'task') {
        expect(taskB.dependencies).toHaveLength(1);
        expect(taskB.dependencies[0].targetName).toBe('Deploy Backend');
      }
    });
  });

  // ── New syntax (v2): positional duration, arrow graph ────

  describe('new syntax', () => {
    describe('positional duration', () => {
      it('parses bare task with positional duration', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nResearch 2w',
          palette
        );
        expect(result.error).toBeNull();
        expect(result.syntaxMode).toBe('new');
        expect(result.nodes).toHaveLength(1);
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Research');
          expect(task.duration).toEqual({ amount: 2, unit: 'w' });
          expect(task.isDefinition).toBe(true);
        }
      });

      it('parses milestone as 0d duration', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nLaunch 0d',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Launch');
          expect(task.duration).toEqual({ amount: 0, unit: 'd' });
        }
      });

      it('parses uncertain duration with ? suffix', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nDesign 30bd?',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Design');
          expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
          expect(task.uncertain).toBe(true);
        }
      });

      it('handles multi-word names with duration-like tokens (AC 24)', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nPhase 2w Review 30bd',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Phase 2w Review');
          expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
        }
      });

      it('parses trailing metadata after duration', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\ntag Team as t\n  Platform blue\n\nAPI Redesign 30bd t: Platform, progress: 60',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes.find((n) => n.kind === 'task');
        if (task && task.kind === 'task') {
          expect(task.label).toBe('API Redesign');
          expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
          expect(task.progress).toBe(60);
        }
      });

      it('falls back to duration: key when positional is ambiguous', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nPhase 2w Review duration: 30bd',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Phase 2w Review');
          expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
        }
      });
    });

    describe('arrow syntax', () => {
      it('parses simple sequential chain', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nResearch 2w\n  -> Wireframes 1w\n  -> Design 3w',
          palette
        );
        expect(result.error).toBeNull();
        // All tasks are top-level (gantt tree is flat; deps are via arrows, not nesting)
        expect(result.nodes).toHaveLength(3);
        const research = result.nodes[0];
        if (research.kind === 'task') {
          expect(research.label).toBe('Research');
          expect(research.dependencies).toHaveLength(1);
          expect(research.dependencies[0].targetName).toBe('Wireframes');
        }
        // Wireframes has a dep on Design (sequential chain)
        const wireframes = result.nodes[1];
        if (wireframes.kind === 'task') {
          expect(wireframes.label).toBe('Wireframes');
          expect(wireframes.dependencies).toHaveLength(1);
          expect(wireframes.dependencies[0].targetName).toBe('Design');
        }
      });

      it('arrow definition creates task with isDefinition true', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nA 5d\n  -> B 3d',
          palette
        );
        expect(result.error).toBeNull();
        const tasks = result.nodes.filter((n) => n.kind === 'task');
        expect(tasks).toHaveLength(2);
        const b = tasks.find((t) => t.kind === 'task' && t.label === 'B');
        if (b && b.kind === 'task') {
          expect(b.isDefinition).toBe(true);
          expect(b.duration).toEqual({ amount: 3, unit: 'd' });
        }
      });

      it('arrow reference (no duration) creates dependency only', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nA 5d\n  -> B',
          palette
        );
        expect(result.error).toBeNull();
        const a = result.nodes[0];
        if (a.kind === 'task') {
          expect(a.dependencies).toHaveLength(1);
          expect(a.dependencies[0].targetName).toBe('B');
        }
        // B is not created as a task (reference only)
        expect(result.nodes).toHaveLength(1);
      });

      it('parses lag arrow -3w->', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nA 5d\n  -3w-> B 3d',
          palette
        );
        expect(result.error).toBeNull();
        const a = result.nodes[0];
        if (a.kind === 'task') {
          expect(a.dependencies).toHaveLength(1);
          expect(a.dependencies[0].offset).toEqual({
            duration: { amount: 3, unit: 'w' },
            direction: 1,
          });
        }
      });

      it('parses lead arrow --2w->', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nA 8w\n  --2w-> B 3d',
          palette
        );
        expect(result.error).toBeNull();
        const a = result.nodes[0];
        if (a.kind === 'task') {
          expect(a.dependencies).toHaveLength(1);
          expect(a.dependencies[0].offset).toEqual({
            duration: { amount: 2, unit: 'w' },
            direction: -1,
          });
        }
      });

      it('parses cross-group reference with brackets', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\n[Design]\n  Wireframes 2w\n    -> [Backend].API Design',
          palette
        );
        expect(result.error).toBeNull();
        const group = result.nodes[0];
        if (group.kind === 'group') {
          const wireframes = group.children[0];
          if (wireframes.kind === 'task') {
            expect(wireframes.dependencies).toHaveLength(1);
            expect(wireframes.dependencies[0].targetName).toBe(
              '[Backend].API Design'
            );
          }
        }
      });
    });

    describe('offset prefix', () => {
      it('parses task with offset prefix +4w', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\n+4w Task 30bd',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Task');
          expect(task.duration).toEqual({ amount: 30, unit: 'bd' });
          expect(task.offset).toEqual({
            duration: { amount: 4, unit: 'w' },
            direction: 1,
          });
        }
      });

      it('parses group with offset prefix +2w [Mobile]', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\n+2w [Mobile]\n  App Shell 2w',
          palette
        );
        expect(result.error).toBeNull();
        const group = result.nodes[0];
        if (group.kind === 'group') {
          expect(group.name).toBe('Mobile');
          expect(group.offset).toEqual({
            duration: { amount: 2, unit: 'w' },
            direction: 1,
          });
        }
      });
    });

    describe('scope-based metadata', () => {
      it('attaches indented key: value to parent task', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\ntag Team as t\n  Platform blue\n\nAPI Redesign 30bd\n  t: Platform\n  progress: 60',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes.find((n) => n.kind === 'task');
        if (task && task.kind === 'task') {
          expect(task.metadata['team']).toBe('Platform');
          expect(task.progress).toBe(60);
        }
      });
    });

    describe('era and marker offsets', () => {
      it('parses era with offset form', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-01\n\nera +4w -> +8w Build Phase green\n\nTask 1w',
          palette
        );
        expect(result.error).toBeNull();
        expect(result.eras).toHaveLength(1);
        expect(result.eras[0].offsetStart).toBeDefined();
        expect(result.eras[0].offsetEnd).toBeDefined();
        expect(result.eras[0].label).toBe('Build Phase');
      });

      it('parses marker with offset form', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-01\n\nmarker +10w Release red\n\nTask 1w',
          palette
        );
        expect(result.error).toBeNull();
        expect(result.markers).toHaveLength(1);
        expect(result.markers[0].offsetDate).toBeDefined();
        expect(result.markers[0].label).toBe('Release');
      });
    });

    describe('groups', () => {
      it('bare siblings in a group are parallel (no deps between them)', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\n[Backend]\n  API Design 2w\n  Auth Service 4w',
          palette
        );
        expect(result.error).toBeNull();
        const group = result.nodes[0];
        if (group.kind === 'group') {
          expect(group.children).toHaveLength(2);
          const api = group.children[0];
          const auth = group.children[1];
          if (api.kind === 'task' && auth.kind === 'task') {
            expect(api.dependencies).toHaveLength(0);
            expect(auth.dependencies).toHaveLength(0);
          }
        }
      });
    });

    describe('always new-mode (legacy detection removed at 1.0)', () => {
      it('positional duration parses with no legacy error', () => {
        const result = parseGantt(
          'gantt\nstart-date 2024-01-15\n\nTask A 10d',
          palette
        );
        expect(result.syntaxMode).toBe('new');
        expect(
          result.diagnostics.some((d) => d.code === 'E_GANTT_LEGACY_REMOVED')
        ).toBe(false);
      });

      // CRITICAL regression guard: `duration:` / `start:` are KEPT
      // fallback metadata keys (§13.8). New mode parses them with NO
      // error — they must never be flagged as legacy.
      it('`duration:` fallback key parses cleanly (no error)', () => {
        const result = parseGantt('gantt\nTask A duration: 10d', palette);
        expect(result.syntaxMode).toBe('new');
        expect(
          result.diagnostics.filter((d) => d.severity === 'error')
        ).toHaveLength(0);
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Task A');
          expect(task.duration).toEqual({ amount: 10, unit: 'd' });
        }
      });

      it('`start:` fallback key parses cleanly (no error)', () => {
        const result = parseGantt(
          'gantt\nTask A start: 2024-01-15, duration: 5d',
          palette
        );
        expect(result.syntaxMode).toBe('new');
        expect(
          result.diagnostics.filter((d) => d.severity === 'error')
        ).toHaveLength(0);
        const task = result.nodes[0];
        if (task.kind === 'task') {
          expect(task.label).toBe('Task A');
          expect(task.explicitStart).toBe('2024-01-15');
          expect(task.duration).toEqual({ amount: 5, unit: 'd' });
        }
      });
    });
  });

  // ── Universal date handling (BL-121) — liberal input + directives ──
  describe('liberal date input (BL-121)', () => {
    it('start accepts month-name form', () => {
      const result = parseGantt('gantt\nstart-date July 4, 2026', palette);
      expect(result.error).toBeNull();
      expect(result.options.start).toBe('2026-07-04');
    });

    it('start accepts US month-first slash form', () => {
      const result = parseGantt('gantt\nstart-date 7/4/2026', palette);
      expect(result.options.start).toBe('2026-07-04');
    });

    it('date-order dmy flips the slash reading', () => {
      const result = parseGantt(
        'gantt\ndate-order dmy\nstart-date 7/4/2026',
        palette
      );
      expect(result.options.start).toBe('2026-04-07');
    });

    it('year directive anchors a bare month-day start', () => {
      const result = parseGantt('gantt\nyear 2026\nstart-date 07-04', palette);
      expect(result.options.start).toBe('2026-07-04');
    });

    it('bare task start: derives its year from the full start option (prescan)', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-01\nDesign Review start: 3/15',
        palette
      );
      expect(result.error).toBeNull();
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.explicitStart).toBe('2026-03-15');
      }
    });

    describe('with the clock in another year', () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      it('bare task start: takes its year from start-date, not the calendar', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2027-06-01'));
        const result = parseGantt(
          'gantt\nstart-date 2026-01-01\nDesign Review start: 3/15',
          palette
        );
        expect(result.error).toBeNull();
        const task = result.nodes[0];
        expect(task.kind).toBe('task');
        if (task.kind === 'task') {
          expect(task.explicitStart).toBe('2026-03-15');
        }
      });
    });

    it('directives are position-independent (year may follow the date)', () => {
      const result = parseGantt('gantt\nstart-date 07-04\nyear 2026', palette);
      expect(result.options.start).toBe('2026-07-04');
    });

    it('now-marker accepts a liberal date', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nyear 2026\nnow-marker Jul 4\nTask 5d',
        palette
      );
      expect(result.options.nowMarker?.value).toEqual({
        kind: 'date',
        year: 2026,
        month: 7,
        day: 4,
      });
    });

    it('inline holiday accepts a month-name date', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nyear 2026\nholiday Dec 25 Christmas\nTask 5d',
        palette
      );
      expect(result.holidays.dates).toHaveLength(1);
      expect(result.holidays.dates[0]).toMatchObject({
        date: '2026-12-25',
        label: 'Christmas',
      });
    });

    it('holiday block accepts slash date and range', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nyear 2026\nholidays\n  12/25 Christmas\n  12/24 -> 12/26 Break\nTask 5d',
        palette
      );
      expect(result.holidays.dates).toContainEqual(
        expect.objectContaining({ date: '2026-12-25', label: 'Christmas' })
      );
      expect(result.holidays.ranges).toContainEqual(
        expect.objectContaining({
          startDate: '2026-12-24',
          endDate: '2026-12-26',
          label: 'Break',
        })
      );
    });

    it('inline marker accepts a slash date', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nyear 2026\nmarker 6/15 Release\nTask 5d',
        palette
      );
      expect(result.markers).toContainEqual(
        expect.objectContaining({ date: '2026-06-15', label: 'Release' })
      );
    });

    it('inline era accepts month-name range', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-04-01\nyear 2026\nera Apr 6 -> Apr 10 Conference\nTask 5d',
        palette
      );
      expect(result.eras).toContainEqual(
        expect.objectContaining({
          startDate: '2026-04-06',
          endDate: '2026-04-10',
          label: 'Conference',
        })
      );
    });

    it('no-current-year makes a fully-bare start an error', () => {
      const result = parseGantt(
        'gantt\nno-current-year\nDesign start: 3/15',
        palette
      );
      expect(result.diagnostics.some((d) => d.severity === 'error')).toBe(true);
    });

    it('ISO input is unchanged (regression)', () => {
      const result = parseGantt(
        'gantt\nstart-date 2024-01-15\nDesign start: 2024-02-15',
        palette
      );
      expect(result.options.start).toBe('2024-01-15');
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.explicitStart).toBe('2024-02-15');
      }
    });
  });

  describe('quoted names (§2.2)', () => {
    it('strips the quotes from a task name', () => {
      const result = parseGantt('gantt\n"Design Phase" 5d', palette);
      expect(result.error).toBeNull();
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Design Phase');
      }
    });

    it('keeps a reserved character inside a quoted task name', () => {
      const result = parseGantt('gantt\n"Order | Items" 12bd', palette);
      expect(result.error).toBeNull();
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Order | Items');
        expect(task.duration).toEqual({ amount: 12, unit: 'bd' });
      }
    });

    it('strips the quotes from a task name carrying an alias', () => {
      const result = parseGantt('gantt\n"Order | Items" 12bd as oi', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Order | Items');
      }
    });

    it('strips the quotes from a group name', () => {
      const result = parseGantt('gantt\n["Front | End"]\n  Design 5d', palette);
      const group = result.nodes[0];
      expect(group.kind).toBe('group');
      if (group.kind === 'group') {
        expect(group.name).toBe('Front | End');
        expect(group.children).toHaveLength(1);
      }
    });

    it('strips the quotes from a marker label', () => {
      const result = parseGantt(
        'gantt\nstart-date 2026-01-05\nmarker 2026-03-27 "Board | Review"\nDesign 5d',
        palette
      );
      expect(result.markers).toContainEqual(
        expect.objectContaining({
          date: '2026-03-27',
          label: 'Board | Review',
        })
      );
    });

    it('resolves a quoted reference to the quoted declaration', () => {
      const input =
        'gantt\nstart-date 2026-01-05\n"Order | Items" 12bd\nDesign 5d\n  -> "Order | Items"';
      const result = parseGantt(input, palette);
      const design = result.nodes[1];
      if (design.kind === 'task') {
        expect(design.dependencies[0].targetName).toBe('Order | Items');
      }
      const schedule = calculateSchedule(result);
      expect(schedule.diagnostics).toHaveLength(0);
      expect(schedule.tasks).toHaveLength(2);
    });

    it('resolves a bare reference to the quoted declaration — one task', () => {
      const input =
        'gantt\nstart-date 2026-01-05\n"Order | Items" 12bd\nDesign 5d\n  -> Order | Items';
      const schedule = calculateSchedule(parseGantt(input, palette));
      expect(schedule.diagnostics).toHaveLength(0);
      expect(schedule.tasks).toHaveLength(2);
      // `Order | Items` starts after `Design` finishes, so the reference
      // landed on the declared task rather than creating a second one.
      const target = schedule.tasks.find(
        (t) => t.task.label === 'Order | Items'
      );
      expect(target?.startDate.toISOString().slice(0, 10)).toBe('2026-01-10');
    });

    it('resolves a quoted group in a `[Group].Task` reference', () => {
      const input =
        'gantt\nstart-date 2026-01-05\n["Front | End"]\n  Design 5d\n[Back]\n  Build 3d\n    -> ["Front | End"].Design';
      const schedule = calculateSchedule(parseGantt(input, palette));
      expect(schedule.diagnostics).toHaveLength(0);
      expect(schedule.tasks).toHaveLength(2);
    });

    it('leaves an interior quote alone', () => {
      const result = parseGantt('gantt\nsay "hi" loudly 5d', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('say "hi" loudly');
      }
    });

    it('quotes still shield a duration-like token in the name', () => {
      const result = parseGantt('gantt\n"Rev 5d" 3d', palette);
      const task = result.nodes[0];
      if (task.kind === 'task') {
        expect(task.label).toBe('Rev 5d');
        expect(task.duration).toEqual({ amount: 3, unit: 'd' });
      }
    });
  });
});

describe('gantt tag values — quoting (§2.2)', () => {
  it('peels quotes so a declared value matches its own assignment', () => {
    const result = parseGantt(
      'gantt T\n\ntag Zone as z\n  "High | Risk" red\n  Low blue\n\nHull 12bd z: "High | Risk"\n'
    );
    expect(result.tagGroups[0]!.entries.map((e) => e.value)).toEqual([
      'High | Risk',
      'Low',
    ]);
    expect(
      result.diagnostics.filter((d) => /Unknown value/.test(d.message))
    ).toEqual([]);
  });

  it('leaves an interior quote alone', () => {
    const result = parseGantt(
      'gantt T\n\ntag Zone as z\n  say "hi" loudly red\n\nHull 12bd\n'
    );
    expect(result.tagGroups[0]!.entries[0]!.value).toBe('say "hi" loudly');
  });
});

describe('gantt aliases on positional-duration lines (TD-18)', () => {
  const depTargets = (src: string): string[] =>
    parseGantt(src)
      .nodes.flatMap((n) => (n.kind === 'task' ? (n.dependencies ?? []) : []))
      .map((d) => d.targetName);

  it('registers an alias declared alongside a positional duration', () => {
    const src = 'gantt T\n\nHull Repairs 12bd as hr\nRigging 8bd\n  -> hr\n';
    // The alias used to be peeled and dropped, so `-> hr` resolved to nothing
    // and the dependency vanished with no diagnostic.
    expect(depTargets(src)).toContain('Hull Repairs');
    expect(parseGantt(src).diagnostics).toEqual([]);
  });

  it('binds the alias to the peeled label for a quoted name', () => {
    const src = 'gantt T\n\n"Order | Items" 12bd as oi\nRigging 8bd\n  -> oi\n';
    expect(depTargets(src)).toContain('Order | Items');
  });

  it('still registers the alias on the metadata-duration form', () => {
    const src =
      'gantt T\n\nHull Repairs as hr duration: 12d\nRigging duration: 8d\n  -> hr\n';
    expect(depTargets(src)).toContain('Hull Repairs');
  });
});
