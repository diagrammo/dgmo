import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseGantt } from '../src/gantt/parser';
import { calculateSchedule } from '../src/gantt/calculator';
import { renderGantt, buildTagLaneRowList } from '../src/gantt/renderer';
import { getPalette } from '../src/palettes';
import { renderForExport } from '../src/d3';
import type { GanttInteractiveOptions } from '../src/gantt/renderer';

const palette = getPalette('nord').light;

beforeAll(() => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  const win = dom.window;
  Object.defineProperty(globalThis, 'document', {
    value: win.document,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: win,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: win.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'HTMLElement', {
    value: win.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'SVGElement', {
    value: win.SVGElement,
    configurable: true,
  });
});

function makeContainer(): HTMLDivElement {
  const container = document.createElement('div');
  container.style.width = '800px';
  container.style.height = '500px';
  Object.defineProperty(container, 'clientWidth', {
    value: 800,
    configurable: true,
  });
  Object.defineProperty(container, 'clientHeight', {
    value: 500,
    configurable: true,
  });
  document.body.appendChild(container);
  return container;
}

function renderFromInput(input: string, options?: GanttInteractiveOptions) {
  const parsed = parseGantt(input, palette);
  const resolved = calculateSchedule(parsed);
  const container = makeContainer();
  renderGantt(container, resolved, palette, false, options, {
    width: 800,
    height: 500,
  });
  return container;
}

function resolveFromInput(input: string) {
  const parsed = parseGantt(input, palette);
  return calculateSchedule(parsed);
}

// ── Test fixture for tag swimlane tests ──────────────────────

const TAG_SWIMLANE_INPUT = `gantt
title Tag Swimlane Test
start-date 2024-01-15
critical-path

tag Team as t
  Engineering blue
  Design purple
  QA orange

tag Phase as p
  Design green
  Build orange
  Test red

era 2024-01 -> 2024-06 Phase 1
marker 2024-03-01 Kickoff

[Backend]
  Database Layer duration: 30bd, t: Engineering, p: Build, progress: 80
  Auth Module duration: 10bd, t: Engineering, p: Build, progress: 100
    -> API Integration
  Load Testing duration: 5bd, t: QA, p: Test
  Security Audit duration: 5bd, t: Design, p: Test

[Frontend]
  Component Library duration: 15bd, t: Design, p: Design
  API Integration duration: 10bd, t: Engineering, p: Build
  Polish duration: 5bd, t: Design, p: Build, progress: 30

[QA]
  E2E Testing 10bd
  Release Candidate 0d`;

describe('gantt renderer', () => {
  it('renders SVG element', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nTask A 10d\nTask B 5d'
    );
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
  });

  it('renders task bars with data-line-number', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nTask A 10d\nTask B 5d'
    );
    const tasks = container.querySelectorAll('.gantt-task');
    expect(tasks.length).toBeGreaterThanOrEqual(2);
    // Each task group should have a data-line-number
    tasks.forEach((t) => {
      expect(t.getAttribute('data-line-number')).toBeTruthy();
    });
  });

  it('renders milestone diamonds', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nWork 10d\nDone 0d'
    );
    const milestones = container.querySelectorAll('.gantt-milestone');
    expect(milestones.length).toBeGreaterThanOrEqual(1);
  });

  it('renders group labels', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\n[Backend]\n  Task 10d'
    );
    const labels = container.querySelectorAll('.gantt-group-label');
    expect(labels.length).toBeGreaterThanOrEqual(1);
    expect(labels[0].textContent).toContain('Backend');
  });

  it('renders title when present', () => {
    const container = renderFromInput(
      'gantt\ntitle My Plan\nstart-date 2024-01-15\nTask 10d'
    );
    const texts = Array.from(container.querySelectorAll('text'));
    expect(texts.some((t) => t.textContent === 'My Plan')).toBe(true);
  });

  it('draws now-marker as a line and a tab, labelled with the date', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nnow-marker 2024-01-20\nTask 10d'
    );
    const mark = container.querySelector('g.now-marker');
    expect(mark).not.toBeNull();
    expect(mark!.getAttribute('data-off-span')).toBeNull();
    expect(mark!.querySelector('.now-marker-rule')).not.toBeNull();
    expect(mark!.textContent).toContain('Jan 20');
    expect(mark!.textContent).not.toContain('Today');
  });

  it('stands an off-span now-marker past the edge, with the distance', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nnow-marker 2024-03-01\nTask 10d'
    );
    const mark = container.querySelector('g.now-marker');
    expect(mark!.getAttribute('data-off-span')).toBe('after');
    expect(mark!.textContent).toMatch(/\d+ (days?|weeks?|months?)/);
  });

  it('draws no today mark without now-marker', () => {
    const container = renderFromInput('gantt\nstart-date 2024-01-15\nTask 10d');
    expect(container.querySelector('g.now-marker')).toBeNull();
  });

  it('renders scale ticks', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nLong Task 30d'
    );
    const ticks = container.querySelectorAll('.gantt-scale-tick');
    expect(ticks.length).toBeGreaterThan(0);
  });

  it('does not render when there is an error', () => {
    const parsed = parseGantt('timeline\n10d Task', palette);
    const resolved = calculateSchedule(parsed);
    const container = makeContainer();
    renderGantt(container, resolved, palette, false);
    expect(container.querySelector('svg')).toBeNull();
  });

  it('sets data-tag attributes on task elements', () => {
    const input =
      'gantt\ntag Team as t\n  Engineering blue\nstart-date 2024-01-15\nTask duration: 10d, t: Engineering';
    const container = renderFromInput(input);
    const task = container.querySelector('.gantt-task');
    expect(task).not.toBeNull();
    expect(task?.getAttribute('data-tag-team')).toBe('engineering');
  });

  // ── Phase 2 tests ────────────────────────────────────────

  it('renders weekend bands', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nTwo Weeks 14d'
    );
    const weekendBands = container.querySelectorAll('.gantt-weekend-band');
    expect(weekendBands.length).toBeGreaterThanOrEqual(1);
  });

  it('renders holiday bands for named holidays', () => {
    const input =
      'gantt\nstart-date 2024-01-15\nholiday\n  2024-01-20 Special Day\nTask 14d';
    const container = renderFromInput(input);
    const holidayBands = container.querySelectorAll('.gantt-holiday-band');
    expect(holidayBands.length).toBeGreaterThanOrEqual(1);
  });

  it('renders progress fill on bar', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nTask duration: 10d, progress: 60'
    );
    const progressFill = container.querySelector('.gantt-progress');
    expect(progressFill).not.toBeNull();
  });

  it('renders critical path styling when enabled', () => {
    const input =
      'gantt\nstart-date 2024-01-15\ncritical-path\nTask A 10d\nTask B 5d';
    const container = renderFromInput(input);
    const tasks = container.querySelectorAll('.gantt-task');
    expect(tasks.length).toBeGreaterThanOrEqual(2);
  });

  it('renders uncertain gradient', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nUncertain Task 30d?'
    );
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    const gradients = container.querySelectorAll('linearGradient');
    expect(gradients.length).toBeGreaterThanOrEqual(1);
  });

  // #2386: `url(#id)` resolves against the whole page, so a light and a dark
  // copy inline on one page must not define the same ids — the light card
  // painted its uncertain bars with the dark card's gradients.
  it('light and dark renders on one page share no ids', () => {
    const input = `gantt
start-date 2024-01-15
[Hull]
  Uncertain Task 30d? | 40%
  Firm Task 10d`;
    const resolved = calculateSchedule(parseGantt(input, palette));
    const dark = getPalette('nord').dark;
    const ids = (isDark: boolean) => {
      const c = makeContainer();
      renderGantt(c, resolved, isDark ? dark : palette, isDark);
      return [...c.querySelectorAll('[id]')].map((el) => el.id);
    };
    const light = ids(false);
    const darkIds = ids(true);
    expect(light.some((id) => id.includes('uncertain'))).toBe(true);
    expect(light.some((id) => id.includes('band-clip'))).toBe(true);
    expect(darkIds.filter((id) => light.includes(id))).toEqual([]);
    // Deterministic: the same render twice yields the same ids.
    expect(ids(false)).toEqual(light);
  });

  it('renders dependency arrows when enabled', () => {
    const input = `gantt
start-date 2024-01-15
Task A 10d
  -> Task B
Task B 10d`;
    const container = renderFromInput(input);
    const arrows = container.querySelectorAll('.gantt-dep-arrow');
    expect(arrows.length).toBeGreaterThanOrEqual(1);
  });

  it('renders labeled dependency arrow with text element', () => {
    const input = `gantt
start-date 2024-01-15
Task A 10d
  -blocks-> Task B
Task B 10d`;
    const container = renderFromInput(input);
    const labels = container.querySelectorAll('.gantt-dep-label');
    expect(labels.length).toBeGreaterThanOrEqual(1);
    expect(labels[0].textContent).toBe('blocks');
  });

  it('puts a time-axis tick at the x of a bar starting on its date, after January (#1414)', () => {
    // Ticks once used the approximate month/12 + (day-1)/365 scale while bars
    // used the exact one, so in March "Mar 8" sat about two days left of Mar 8.
    // Ticks sit on Mondays since #1830, so the bar starts Monday Mar 9.
    const input = `gantt
start-date 2026-03-02
Setup 7d
  -> Build
Build 40d`;
    const container = renderFromInput(input);
    const build = container.querySelector(
      'g.gantt-task[data-task-name="Build"] rect'
    );
    const barX = Number(build?.getAttribute('x'));
    const mar8 = [...container.querySelectorAll('text.gantt-scale-tick')].find(
      (t) => t.textContent === 'Mar 9'
    );
    expect(mar8).toBeDefined();
    expect(Number(mar8?.getAttribute('x'))).toBeCloseTo(barX, 6);
  });

  // ── Phase 3 tests ────────────────────────────────────────

  it('renders era backgrounds', () => {
    const input =
      'gantt\nstart-date 2024-01-15\nera 2024-01 -> 2024-06 Phase 1\nTask 30d';
    const container = renderFromInput(input);
    const eras = container.querySelectorAll('.gantt-era');
    expect(eras.length).toBeGreaterThanOrEqual(1);
  });

  it('renders marker lines', () => {
    const input =
      'gantt\nstart-date 2024-01-15\nmarker 2024-02-01 Kickoff\nTask 30d';
    const container = renderFromInput(input);
    const markers = container.querySelectorAll('.gantt-marker');
    expect(markers.length).toBeGreaterThanOrEqual(1);
  });

  it('supports collapse/expand via collapsedGroups', () => {
    const input =
      'gantt\nstart-date 2024-01-15\n[Backend]\n  Task A 10d\n  Task B 5d';
    const container = renderFromInput(input, {
      collapsedGroups: new Set(['Backend']),
    });

    // Should have group summary but fewer task bars
    const summaries = container.querySelectorAll('.gantt-group-summary');
    expect(summaries.length).toBeGreaterThanOrEqual(1);
    const tasks = container.querySelectorAll('.gantt-task');
    expect(tasks.length).toBe(0); // tasks hidden when group collapsed
  });

  it('renders task-id data attribute for hover', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nTask A 10d'
    );
    const task = container.querySelector('.gantt-task');
    expect(task?.getAttribute('data-task-id')).toBeTruthy();
  });

  it('leaves marker labels intact when markers are far apart', () => {
    // Markers placed well inside the chart and far from each other —
    // both should keep their full labels.
    const input = `gantt
start-date 2024-01-01
marker 2024-03-01 Mid one
marker 2024-05-01 Mid two
Long Task 200d`;
    const container = renderFromInput(input);
    const labels = Array.from(
      container.querySelectorAll('.gantt-marker-label')
    );
    const texts = labels.map((l) => l.textContent ?? '');
    expect(texts).toContain('Mid one');
    expect(texts).toContain('Mid two');
    expect(texts.every((t) => !t.endsWith('…'))).toBe(true);
  });

  it('truncates crowded marker labels with an ellipsis', () => {
    // Markers ~10 days apart on a 60-day chart — gap is enough for the
    // ellipsis plus a few characters but not the full label.
    const input = `gantt
start-date 2024-01-01
marker 2024-01-20 Final tune-up time trial
marker 2024-01-30 Race Day Celebration
Long Task 60d`;
    const container = renderFromInput(input);
    const labels = Array.from(
      container.querySelectorAll('.gantt-marker-label')
    );
    const texts = labels.map((l) => l.textContent ?? '');
    expect(texts.length).toBe(2);
    expect(texts.every((t) => t.endsWith('…'))).toBe(true);
    // Truncated text should retain at least one real character, not be
    // just an ellipsis.
    expect(texts.every((t) => t.length > 1)).toBe(true);
  });

  it('truncates era labels that overflow their span', () => {
    // A 6-day era with a long label — should not fit within the span.
    const input = `gantt
start-date 2024-01-01
era 2024-06-15 -> 2024-06-21 Taper and Race Week
Long Task 200d`;
    const container = renderFromInput(input);
    const eraLabel = container.querySelector('.gantt-era-label');
    expect(eraLabel).not.toBeNull();
    expect(eraLabel?.textContent?.endsWith('…')).toBe(true);
  });

  it('keeps wide-era labels intact', () => {
    const input = `gantt
start-date 2024-01-01
era 2024-01-01 -> 2024-06-30 Phase One
Long Task 200d`;
    const container = renderFromInput(input);
    const eraLabel = container.querySelector('.gantt-era-label');
    expect(eraLabel?.textContent).toBe('Phase One');
  });

  // #1424: an era past the last task was labelled at its full centre,
  // off the canvas edge, where it never shows.
  it('draws no label for an era that starts after the last task', () => {
    const input = `gantt
start-date 2024-01-01
era 2024-01-01 -> 2024-01-10 Kickoff
era 2024-06-01 -> 2024-06-30 Storm Season
Short Task 20d`;
    const container = renderFromInput(input);
    const texts = Array.from(
      container.querySelectorAll('.gantt-era-label')
    ).map((l) => l.textContent);
    expect(texts).toEqual(['Kickoff']);
  });

  it('centres an era label on the visible part of an era that runs past the last task', () => {
    const input = `gantt
start-date 2024-01-01
era 2024-01-15 -> 2024-12-31 Long Tail
Short Task 30d`;
    const container = renderFromInput(input);
    const rect = container.querySelector('.gantt-era')!;
    const label = container.querySelector('.gantt-era-label')!;
    const rx = Number(rect.getAttribute('x'));
    const rw = Number(rect.getAttribute('width'));
    const lx = Number(label.getAttribute('x'));
    // The band reaches far past the plot; the label stays inside it,
    // well left of the band's full centre.
    expect(lx).toBeGreaterThan(rx);
    expect(lx).toBeLessThan(rx + rw / 4);
  });

  it('restores full marker label on hover and re-truncates on leave', () => {
    const input = `gantt
start-date 2024-01-01
marker 2024-01-20 Final tune-up time trial
marker 2024-01-30 Race Day Celebration
Long Task 60d`;
    const container = renderFromInput(input);
    const markerGroups = Array.from(
      container.querySelectorAll<SVGGElement>('.gantt-marker-group')
    );
    expect(markerGroups.length).toBe(2);

    const firstGroup = markerGroups[0];
    const firstLabel = firstGroup.querySelector('.gantt-marker-label');
    expect(firstLabel?.textContent?.endsWith('…')).toBe(true);
    const truncated = firstLabel?.textContent ?? '';

    firstGroup.dispatchEvent(new window.Event('mouseenter'));
    expect(firstLabel?.textContent).toBe('Final tune-up time trial');

    firstGroup.dispatchEvent(new window.Event('mouseleave'));
    expect(firstLabel?.textContent).toBe(truncated);
  });

  // #1415: the label column is capped at a third of the chart width.
  const LONG_TASK =
    'Reproduce the reported rendering defect on the gantt chart today';
  const LONG_GROUP =
    'A group whose name is far too long for any sensible label column';
  const longLabelInput = `gantt
start-date 2024-01-01
[${LONG_GROUP}]
  ${LONG_TASK} 3d
  Short 2d`;

  function chartLeftEdge(container: HTMLElement): number {
    const g = container.querySelector('svg > g[transform^="translate("]');
    const m = /translate\(([\d.]+)/.exec(g?.getAttribute('transform') ?? '');
    return Number(m?.[1]);
  }

  it('caps the label column at a third of the chart width', () => {
    const container = renderFromInput(longLabelInput);
    // renderFromInput exports at 800px wide.
    expect(chartLeftEdge(container)).toBeLessThanOrEqual(800 / 3);
  });

  it('truncates labels past the cap with an ellipsis and keeps the full text', () => {
    const container = renderFromInput(longLabelInput);
    const taskLabel = container.querySelector<SVGTextElement>(
      '.gantt-task-label[data-full-label]'
    );
    expect(taskLabel?.getAttribute('data-full-label')).toBe(LONG_TASK);
    expect(taskLabel?.textContent?.endsWith('…')).toBe(true);

    const groupText = container.querySelector('.gantt-group-label text');
    expect(groupText?.textContent?.endsWith('…')).toBe(true);
    expect(groupText?.getAttribute('data-full-label')).toContain(LONG_GROUP);

    // A label that fits is drawn whole even when its neighbours truncate.
    const shortLabel = Array.from(
      container.querySelectorAll('.gantt-task-label')
    ).find((el) => el.textContent?.includes('Short'));
    expect(shortLabel?.textContent).toBe('● Short');
    expect(shortLabel?.hasAttribute('data-full-label')).toBe(false);
  });

  it('shows a truncated label in full on hover and re-truncates on leave', () => {
    const container = renderFromInput(longLabelInput);
    const taskLabel = container.querySelector<SVGTextElement>(
      '.gantt-task-label[data-full-label]'
    )!;
    const truncated = taskLabel.textContent;

    taskLabel.dispatchEvent(new window.Event('mouseenter'));
    expect(taskLabel.textContent).toBe('● ' + LONG_TASK);
    taskLabel.dispatchEvent(new window.Event('mouseleave'));
    expect(taskLabel.textContent).toBe(truncated);

    const groupG = container.querySelector<SVGGElement>('.gantt-group-label')!;
    const groupText = groupG.querySelector('text')!;
    const groupTruncated = groupText.textContent;
    groupG.dispatchEvent(new window.Event('mouseenter'));
    expect(groupText.textContent).toBe(
      groupText.getAttribute('data-full-label')
    );
    groupG.dispatchEvent(new window.Event('mouseleave'));
    expect(groupText.textContent).toBe(groupTruncated);
  });

  it('leaves a chart whose labels fit untouched by the cap', () => {
    const container = renderFromInput(`gantt
start-date 2024-01-01
[Build]
  Design 3d
  Implement 5d`);
    expect(chartLeftEdge(container)).toBeLessThan(800 / 3);
    expect(container.querySelector('[data-full-label]')).toBeNull();
    expect(
      Array.from(container.querySelectorAll('.gantt-task-label')).map(
        (el) => el.textContent
      )
    ).toEqual(['● Design', '● Implement']);
  });
});

// ── buildTagLaneRowList unit tests ──────────────────────────

describe('buildTagLaneRowList', () => {
  it('buckets tasks by tag value correctly (case-insensitive)', () => {
    const resolved = resolveFromInput(TAG_SWIMLANE_INPUT);
    const rows = buildTagLaneRowList(resolved, 'Team');
    expect(rows).not.toBeNull();

    const laneHeaders = rows!.filter((r) => r.type === 'lane-header');
    expect(
      laneHeaders.map((h) => h.type === 'lane-header' && h.laneName)
    ).toEqual(expect.arrayContaining(['Engineering', 'Design', 'QA']));

    // Engineering lane should contain Database Layer, Auth Module, API Integration
    const engIdx = rows!.findIndex(
      (r) => r.type === 'lane-header' && r.laneName === 'Engineering'
    );
    const designIdx = rows!.findIndex(
      (r) => r.type === 'lane-header' && r.laneName === 'Design'
    );
    const engTasks = rows!
      .slice(engIdx + 1, designIdx)
      .filter((r) => r.type === 'task');
    expect(engTasks.length).toBeGreaterThanOrEqual(3);
  });

  it('lane ordering follows tag entry declaration order', () => {
    const resolved = resolveFromInput(TAG_SWIMLANE_INPUT);
    const rows = buildTagLaneRowList(resolved, 'Team')!;
    const laneNames = rows
      .filter((r) => r.type === 'lane-header')
      .map((r) => (r.type === 'lane-header' ? r.laneName : ''));
    // Entries: Engineering, Design, QA — plus possibly "No Team"
    expect(laneNames[0]).toBe('Engineering');
    expect(laneNames[1]).toBe('Design');
    expect(laneNames[2]).toBe('QA');
  });

  it('untagged tasks go to No {GroupName} lane (last position)', () => {
    const resolved = resolveFromInput(TAG_SWIMLANE_INPUT);
    const rows = buildTagLaneRowList(resolved, 'Team')!;
    const laneNames = rows
      .filter((r) => r.type === 'lane-header')
      .map((r) => (r.type === 'lane-header' ? r.laneName : ''));
    // E2E Testing and Release Candidate have no team tag
    if (laneNames.includes('No Team')) {
      expect(laneNames[laneNames.length - 1]).toBe('No Team');
    }
  });

  it('invalid swimlane group returns null', () => {
    const resolved = resolveFromInput(TAG_SWIMLANE_INPUT);
    const rows = buildTagLaneRowList(resolved, 'NonExistent');
    expect(rows).toBeNull();
  });

  it('empty lane (tag entry with no matching tasks) — skipped entirely', () => {
    // Tag entries with no tasks should not appear as swimlanes
    const input = `gantt
start-date 2024-01-15
tag Status
  Active green
  Deferred gray
Task A duration: 10d, Status: Active`;
    const resolved = resolveFromInput(input);
    const rows = buildTagLaneRowList(resolved, 'Status')!;
    const deferredHeader = rows.find(
      (r) => r.type === 'lane-header' && r.laneName === 'Deferred'
    );
    expect(deferredHeader).toBeUndefined();
    const activeHeader = rows.find(
      (r) => r.type === 'lane-header' && r.laneName === 'Active'
    );
    expect(activeHeader).toBeDefined();
  });

  it('all tasks untagged → default tag value applied (first entry)', () => {
    const input = `gantt
start-date 2024-01-15
tag Team
  Engineering blue
  Design purple
Task A 10d
Task B 5d`;
    const resolved = resolveFromInput(input);
    const rows = buildTagLaneRowList(resolved, 'Team')!;
    const laneHeaders = rows.filter((r) => r.type === 'lane-header');
    // First tag entry (Engineering) is the default — all untagged tasks go there
    expect(laneHeaders.length).toBe(1);
    expect(
      laneHeaders[0].type === 'lane-header' &&
        laneHeaders[0].laneName === 'Engineering'
    ).toBe(true);
    const taskRows = rows.filter((r) => r.type === 'task');
    expect(taskRows.length).toBe(2);
  });

  it('flat chart (no groups) + tag swimlanes works correctly', () => {
    const input = `gantt
start-date 2024-01-15
tag Team
  A blue
  B red
Task 1 duration: 10d, Team: A
Task 2 duration: 5d, Team: B`;
    const resolved = resolveFromInput(input);
    const rows = buildTagLaneRowList(resolved, 'Team')!;
    expect(rows).not.toBeNull();
    const laneHeaders = rows.filter((r) => r.type === 'lane-header');
    expect(laneHeaders.length).toBe(2); // A and B
  });

  it('aggregate progress is duration-weighted across all tasks (missing progress = 0%)', () => {
    const input = `gantt
start-date 2024-01-15
tag Team
  Eng blue
Task A duration: 10d, Team: Eng, progress: 80
Task B duration: 10d, Team: Eng, progress: 40
Task C duration: 10d, Team: Eng`;
    const resolved = resolveFromInput(input);
    const rows = buildTagLaneRowList(resolved, 'Team')!;
    const header = rows.find(
      (r) => r.type === 'lane-header' && r.laneName === 'Eng'
    );
    expect(header).toBeDefined();
    if (header?.type === 'lane-header') {
      // (80*10 + 40*10 + 0*10) / (10+10+10) = 40
      expect(header.aggregateProgress).toBe(40);
    }
  });

  it('default tag entry set → no No {GroupName} lane', () => {
    const resolved = resolveFromInput(TAG_SWIMLANE_INPUT);
    // Phase tag has "Test" as default
    const rows = buildTagLaneRowList(resolved, 'Phase')!;
    const laneNames = rows
      .filter((r) => r.type === 'lane-header')
      .map((r) => (r.type === 'lane-header' ? r.laneName : ''));
    expect(laneNames).not.toContain('No Phase');
  });
});

// ── Tag swimlane rendering tests ────────────────────────────

describe('tag swimlane rendering', () => {
  it('renders lane headers with data-lane attributes', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const laneHeaders = container.querySelectorAll('.gantt-lane-header');
    expect(laneHeaders.length).toBeGreaterThanOrEqual(3);
    const laneNames = Array.from(laneHeaders).map((h) =>
      h.getAttribute('data-lane')
    );
    expect(laneNames).toContain('Engineering');
    expect(laneNames).toContain('Design');
    expect(laneNames).toContain('QA');
  });

  it('hides group labels when swimlane active', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const groupLabels = container.querySelectorAll('.gantt-group-label');
    expect(groupLabels.length).toBe(0);
  });

  it('renders dependency arrows when swimlane active', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const arrows = container.querySelectorAll('.gantt-dep-arrow');
    expect(arrows.length).toBeGreaterThanOrEqual(1);
  });

  it('renders task elements with data-tag attributes in tag mode', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const tasks = container.querySelectorAll('.gantt-task');
    expect(tasks.length).toBeGreaterThanOrEqual(1);
    // Tasks should still have tag attributes
    const taskWithTag = Array.from(tasks).find((t) =>
      t.getAttribute('data-tag-team')
    );
    expect(taskWithTag).toBeDefined();
  });

  it('renders critical path attributes in tag mode', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const criticalTasks = container.querySelectorAll('[data-critical-path]');
    expect(criticalTasks.length).toBeGreaterThanOrEqual(1);
  });

  it('renders progress fill in tag mode', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const progressBars = container.querySelectorAll('.gantt-progress');
    expect(progressBars.length).toBeGreaterThanOrEqual(1);
  });

  it('renders swimlane icon when a tag group is active', () => {
    // Per spec §1.3, tag groups are collapsed-by-default. The swimlane
    // icon lives inside the active capsule, so coloring/expansion
    // requires an explicit `currentActiveGroup` (mirroring an
    // `active-tag` directive or user click).
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentActiveGroup: 'Team',
      currentSwimlaneGroup: 'Team',
    });
    const icons = container.querySelectorAll('.gantt-swimlane-icon');
    expect(icons.length).toBeGreaterThanOrEqual(1);
  });

  it('hides swimlane icon when viewMode is true', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, { viewMode: true });
    const icons = container.querySelectorAll('.gantt-swimlane-icon');
    expect(icons.length).toBe(0);
  });

  it('no tag groups → identical output, no icons', () => {
    const input = 'gantt\nstart-date 2024-01-15\nTask A 10d\nTask B 5d';
    const container = renderFromInput(input);
    const icons = container.querySelectorAll('.gantt-swimlane-icon');
    expect(icons.length).toBe(0);
    const laneHeaders = container.querySelectorAll('.gantt-lane-header');
    expect(laneHeaders.length).toBe(0);
  });

  it('structural fallback — invalid currentSwimlaneGroup renders group headers', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'NonExistent',
    });
    const groupLabels = container.querySelectorAll('.gantt-group-label');
    expect(groupLabels.length).toBeGreaterThanOrEqual(1);
    const laneHeaders = container.querySelectorAll('.gantt-lane-header');
    expect(laneHeaders.length).toBe(0);
  });

  it('renders eras and markers in tag mode', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const eras = container.querySelectorAll('.gantt-era');
    expect(eras.length).toBeGreaterThanOrEqual(1);
    const markers = container.querySelectorAll('.gantt-marker');
    expect(markers.length).toBeGreaterThanOrEqual(1);
  });

  it('collapsed lane hides task rows but keeps header', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
      collapsedLanes: new Set(['Engineering']),
    });
    const laneHeaders = container.querySelectorAll('.gantt-lane-header');
    expect(laneHeaders.length).toBeGreaterThanOrEqual(3);
    // Engineering header should still be present
    const engHeader = Array.from(laneHeaders).find(
      (h) => h.getAttribute('data-lane') === 'Engineering'
    );
    expect(engHeader).toBeDefined();
    // But Engineering tasks should be hidden — only non-Engineering tasks rendered
    const tasks = container.querySelectorAll('.gantt-task');
    const engTasks = Array.from(tasks).filter(
      (t) => t.getAttribute('data-tag-team') === 'engineering'
    );
    expect(engTasks.length).toBe(0);
  });

  it('a collapsed lane carries the collapse bar, not an arrow', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
      collapsedLanes: new Set(['Engineering']),
    });
    const engHeader = Array.from(
      container.querySelectorAll('.gantt-lane-header')
    ).find((h) => h.getAttribute('data-lane') === 'Engineering');
    expect(engHeader?.textContent).not.toMatch(/[▶▼]/);
    expect(container.querySelectorAll('.dgmo-collapse-bar').length).toBe(1);
  });

  it('an expanded lane draws no arrow and no bar', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const engHeader = Array.from(
      container.querySelectorAll('.gantt-lane-header')
    ).find((h) => h.getAttribute('data-lane') === 'Engineering');
    expect(engHeader?.textContent).not.toMatch(/[▶▼]/);
    expect(container.querySelectorAll('.dgmo-collapse-bar').length).toBe(0);
  });
});

// ── buildTagLaneRowList collapse tests ──────────────────────

describe('buildTagLaneRowList with collapsedLanes', () => {
  it('collapsed lane emits header but no task rows', () => {
    const resolved = resolveFromInput(TAG_SWIMLANE_INPUT);
    const rows = buildTagLaneRowList(
      resolved,
      'Team',
      new Set(['Engineering'])
    )!;
    const engIdx = rows.findIndex(
      (r) => r.type === 'lane-header' && r.laneName === 'Engineering'
    );
    expect(engIdx).toBeGreaterThanOrEqual(0);
    // Next row should NOT be a task — should be another lane-header or end
    const nextRow = rows[engIdx + 1];
    expect(nextRow?.type).not.toBe('task');
  });

  it('isCollapsed flag set correctly', () => {
    const resolved = resolveFromInput(TAG_SWIMLANE_INPUT);
    const rows = buildTagLaneRowList(
      resolved,
      'Team',
      new Set(['Engineering'])
    )!;
    const engHeader = rows.find(
      (r) => r.type === 'lane-header' && r.laneName === 'Engineering'
    );
    const designHeader = rows.find(
      (r) => r.type === 'lane-header' && r.laneName === 'Design'
    );
    expect(engHeader?.type === 'lane-header' && engHeader.isCollapsed).toBe(
      true
    );
    expect(
      designHeader?.type === 'lane-header' && designHeader.isCollapsed
    ).toBe(false);
  });
});

// ── Dependency arrows in tag mode ────────────────────────────

describe('dependency arrows in tag mode', () => {
  it('arrows present in tag mode with dependencies on', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const arrows = container.querySelectorAll('.gantt-dep-arrow');
    expect(arrows.length).toBeGreaterThanOrEqual(1);
  });

  it('arrowheads count matches arrow count', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const arrows = container.querySelectorAll('.gantt-dep-arrow');
    const arrowheads = container.querySelectorAll('.gantt-dep-arrowhead');
    expect(arrowheads.length).toBe(arrows.length);
  });

  it('no arrows when dependencies off', () => {
    const input = TAG_SWIMLANE_INPUT.replace(
      'critical-path',
      'critical-path\nno-dependencies'
    );
    const container = renderFromInput(input, { currentSwimlaneGroup: 'Team' });
    const arrows = container.querySelectorAll('.gantt-dep-arrow');
    expect(arrows.length).toBe(0);
  });

  it('collapsed lane redirects arrows to lane header position', () => {
    // Cross-lane dep: Task A (Alpha) -> Task B (Beta) — collapsing Beta redirects target
    const input = `gantt
start-date 2024-01-15
tag Lane
  Alpha blue
  Beta red
Task A duration: 10d, Lane: Alpha
  -> Task B
Task B duration: 10d, Lane: Beta`;
    const container = renderFromInput(input, {
      currentSwimlaneGroup: 'Lane',
      collapsedLanes: new Set(['Beta']),
    });
    const arrows = container.querySelectorAll('.gantt-dep-arrow');
    expect(arrows.length).toBeGreaterThanOrEqual(1);
  });

  it('structural mode regression — arrows still render', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT);
    const arrows = container.querySelectorAll('.gantt-dep-arrow');
    expect(arrows.length).toBeGreaterThanOrEqual(1);
  });
});

// ── Hover Date Indicators ─────────────────────────────────────

describe('hover date indicators', () => {
  it('shows dashed lines and date labels on task bar hover', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nTask A 10d'
    );
    const task = container.querySelector('.gantt-task');
    expect(task).toBeTruthy();

    // Dispatch mouseenter
    task!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    // Should have gantt-hover-date elements (lines + text labels)
    const hoverDates = container.querySelectorAll('.gantt-hover-date');
    expect(hoverDates.length).toBeGreaterThanOrEqual(3); // 1 line + 2 labels for start, same for end

    // Scale ticks should be faded
    const scaleTick = container.querySelector('.gantt-scale-tick');
    if (scaleTick) {
      expect(Number(scaleTick.getAttribute('opacity'))).toBeLessThan(0.1);
    }

    // Dispatch mouseleave — should clean up
    task!.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    const hoverDatesAfter = container.querySelectorAll('.gantt-hover-date');
    expect(hoverDatesAfter.length).toBe(0);
  });

  it('shows single indicator line on milestone hover', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\nMilestone A 0d'
    );
    const milestone = container.querySelector('.gantt-milestone');
    expect(milestone).toBeTruthy();

    milestone!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    const hoverDates = container.querySelectorAll('.gantt-hover-date');
    // Wrapper <g> + 1 line + 2 labels = 4
    expect(hoverDates.length).toBe(4);
  });

  it('shows indicators on group bar hover', () => {
    const container = renderFromInput(
      'gantt\nstart-date 2024-01-15\n\n[Backend]\n  Task A 5d\n  Task B 5d'
    );
    const groupBar = container.querySelector('.gantt-group-bar');
    expect(groupBar).toBeTruthy();

    groupBar!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    const hoverDates = container.querySelectorAll('.gantt-hover-date');
    expect(hoverDates.length).toBeGreaterThanOrEqual(3);
  });
});

describe('left panel visual enhancements', () => {
  const groupedInput = `gantt
start-date 2024-01-15
tag Team as t
  Engineering blue
  Design purple

[Backend]
  Database Layer duration: 10d, t: Engineering
  Auth Module duration: 5d, t: Engineering

[Frontend]
  Component Library duration: 10d, t: Design
  Release Milestone 0d`;

  it('renders group band background and accent rects', () => {
    const container = renderFromInput(groupedInput);
    const bgBands = container.querySelectorAll('.gantt-group-band-bg');
    const accentBands = container.querySelectorAll('.gantt-group-band-accent');
    expect(bgBands.length).toBe(2); // Backend + Frontend
    expect(accentBands.length).toBe(2);
  });

  it('group band rects have pointer-events none', () => {
    const container = renderFromInput(groupedInput);
    const bg = container.querySelector('.gantt-group-band-bg') as SVGElement;
    expect(bg).toBeTruthy();
    expect(bg.style.pointerEvents).toBe('none');
  });

  it('group band rects have data-group attribute', () => {
    const container = renderFromInput(groupedInput);
    const bgs = container.querySelectorAll('.gantt-group-band-bg');
    const groups = Array.from(bgs).map((el) => el.getAttribute('data-group'));
    expect(groups).toContain('Backend');
    expect(groups).toContain('Frontend');
  });

  it('renders task labels with icon tspan', () => {
    const container = renderFromInput(groupedInput);
    const label = container.querySelector('.gantt-task-label');
    expect(label).toBeTruthy();
    const tspans = label!.querySelectorAll('tspan');
    expect(tspans.length).toBe(2);
    expect(tspans[0].textContent).toBe('●');
  });

  it('renders milestone labels with diamond icon', () => {
    const container = renderFromInput(groupedInput);
    const labels = container.querySelectorAll('.gantt-task-label');
    const milestoneTspans = Array.from(labels).find(
      (l) => l.querySelector('tspan')?.textContent === '◆'
    );
    expect(milestoneTspans).toBeTruthy();
  });

  it('renders lane band in swimlane mode', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const bgBands = container.querySelectorAll('.gantt-lane-band-bg');
    const accentBands = container.querySelectorAll('.gantt-lane-band-accent');
    expect(bgBands.length).toBeGreaterThan(0);
    expect(accentBands.length).toBeGreaterThan(0);
  });

  it('lane band rects have data-lane attribute', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const bgs = container.querySelectorAll('.gantt-lane-band-bg');
    const lanes = Array.from(bgs).map((el) => el.getAttribute('data-lane'));
    expect(lanes).toContain('Engineering');
    expect(lanes).toContain('Design');
  });

  it('task icons use tspan in swimlane mode too', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const label = container.querySelector('.gantt-task-label');
    expect(label).toBeTruthy();
    const tspans = label!.querySelectorAll('tspan');
    expect(tspans.length).toBe(2);
    expect(['●', '◆']).toContain(tspans[0].textContent);
  });

  it('ungrouped flat tasks get dot icon with no bands', () => {
    const flatInput = `gantt
start-date 2024-01-15

Task A 5d
Task B 5d`;
    const container = renderFromInput(flatInput);
    expect(container.querySelectorAll('.gantt-group-band-bg').length).toBe(0);
    const label = container.querySelector('.gantt-task-label');
    const tspans = label!.querySelectorAll('tspan');
    expect(tspans.length).toBe(2);
    expect(tspans[0].textContent).toBe('●');
  });

  it('deep nesting reduces indent step at depth 3+', () => {
    // Depth 0→2 uses 14px per level; depth 3+ uses 8px per level
    // At depth 2: 6 + 2*14 = 34
    // At depth 3: 6 + 2*14 + 1*8 = 42 (not 6 + 3*14 = 48)
    const deepInput = `gantt
start-date 2024-01-15

[Level0]
  [Level1]
    [Level2]
      Deep Task 5d`;
    const container = renderFromInput(deepInput);
    const taskLabel = container.querySelector('.gantt-task-label');
    expect(taskLabel).toBeTruthy();
    const x = Number(taskLabel!.getAttribute('x'));
    // depth=3 → 6 + 2*14 + 1*8 = 42
    expect(x).toBe(42);
  });
});

// ── Controls Group (Gantt integration) ───────────────────────

describe('gantt controls group', () => {
  it('renders controls group gear pill when critical path is present', () => {
    const input =
      'gantt\nstart-date 2024-01-15\ncritical-path\nTask A 10d\nTask B 5d';
    const container = renderFromInput(input);
    const controls = container.querySelector('[data-legend-controls]');
    expect(controls).not.toBeNull();
  });

  it('does not render controls group when no critical path or dependencies', () => {
    const input =
      'gantt\nstart-date 2024-01-15\nno-critical-path\nno-dependencies\nTask A 10d\nTask B 5d';
    const container = renderFromInput(input);
    const controls = container.querySelector('[data-legend-controls]');
    expect(controls).toBeNull();
  });

  it('standalone critical path pill class is removed', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT);
    const oldPill = container.querySelector('.gantt-legend-critical-path');
    expect(oldPill).toBeNull();
  });

  it('renders controls group in tag mode with critical path', () => {
    const container = renderFromInput(TAG_SWIMLANE_INPUT, {
      currentSwimlaneGroup: 'Team',
    });
    const controls = container.querySelector('[data-legend-controls]');
    expect(controls).not.toBeNull();
  });

  it('suppresses the inline gear when controlsHost is "app"', () => {
    const input =
      'gantt\nstart-date 2024-01-15\ncritical-path\nTask A 10d\nTask B 5d';
    const inline = renderFromInput(input);
    expect(inline.querySelector('[data-legend-controls]')).not.toBeNull();

    const appHosted = renderFromInput(input, { controlsHost: 'app' });
    expect(appHosted.querySelector('[data-legend-controls]')).toBeNull();
    expect(appHosted.querySelector('.controls-gear-pill')).toBeNull();
  });

  it('applies seeded critical-path highlight on first draw under app host', () => {
    const input =
      'gantt\nstart-date 2024-01-15\ncritical-path\nTask A 10d\nTask B 5d';
    const container = renderFromInput(input, {
      controlsHost: 'app',
      criticalPathActive: true,
    });
    // No inline gear, but the highlight effect is applied at render time.
    expect(container.querySelector('[data-legend-controls]')).toBeNull();
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('data-critical-path-active')).not.toBeNull();
  });
});

describe('gantt time domain', () => {
  // #994: an hours-long chart drew every bar as a sliver because the domain
  // was padded by a fixed floor of ~3.65 days a side.
  it('scales an hours-long chart to the plot width, not to days', () => {
    const container = renderFromInput(`gantt
start-date 2024-01-15

A 2h
-> B 2h
`);
    const rects = [
      ...container.querySelectorAll('.gantt-task rect'),
    ] as SVGRectElement[];
    const lefts = rects.map((r) => Number(r.getAttribute('x')));
    const rights = rects.map(
      (r) => Number(r.getAttribute('x')) + Number(r.getAttribute('width'))
    );
    const extent = Math.max(...rights) - Math.min(...lefts);
    expect(rects.length).toBeGreaterThanOrEqual(2);
    expect(extent).toBeGreaterThan(300);
  });
});

describe('gantt preview layout (tall chart, scaled context)', () => {
  // #997: a tall chart shrinks its layout in preview; the legend and axis
  // labels are drawn at full size, so their reserved bands must not shrink.
  const TALL = [
    'gantt Tall',
    'start-date 2024-01-15',
    'tag Role as r',
    '  Command red',
    '  Crew blue',
    '',
    ...Array.from({ length: 8 }, (_, g) => [
      `[Group ${g}]`,
      ...Array.from({ length: 6 }, (_, t) => `  Task ${g}-${t} 1h | r: Crew`),
    ]).flat(),
  ].join('\n');

  function renderPreview(height: number, fitToContainer: boolean) {
    const container = makeContainer();
    Object.defineProperty(container, 'clientHeight', {
      value: height,
      configurable: true,
    });
    renderGantt(container, resolveFromInput(TALL), palette, false, {
      fitToContainer,
    });
    return container.querySelector('svg')!;
  }

  function plotTop(svg: SVGSVGElement): number {
    const g = [...svg.children].find((el) =>
      /^translate\([\d.]+, [\d.]+\)$/.test(el.getAttribute('transform') ?? '')
    )!;
    return Number(/, ([\d.]+)\)/.exec(g.getAttribute('transform')!)![1]);
  }

  it('keeps the top time labels below the tag legend', () => {
    const svg = renderPreview(500, false);
    const legend = svg.querySelector('.gantt-tag-legend-container')!;
    const legendY = Number(
      /, ?([\d.]+)\)/.exec(legend.getAttribute('transform')!)![1]
    );
    // Top tick label: baseline 10px above the plot, 10px font.
    const labelTop = plotTop(svg) - 10 - 10;
    expect(labelTop).toBeGreaterThanOrEqual(legendY + 28);
  });

  it('leaves room under the bottom time labels', () => {
    const svg = renderPreview(500, false);
    const [, , , vbH] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    const bottomLabels = [...svg.querySelectorAll('text.gantt-scale-tick')].map(
      (t) => Number(t.getAttribute('y'))
    );
    const baseline = plotTop(svg) + Math.max(...bottomLabels);
    expect(vbH - baseline).toBeGreaterThanOrEqual(10);
  });

  it('reserves no height below the last row', () => {
    const svg = renderPreview(500, false);
    const rowBottoms = [...svg.querySelectorAll('.gantt-task rect')].map(
      (r) => Number(r.getAttribute('y')) + Number(r.getAttribute('height'))
    );
    const axisY = Math.max(
      ...[...svg.querySelectorAll('line.gantt-scale-tick')].map((l) =>
        Number(l.getAttribute('y1'))
      )
    );
    expect(axisY - Math.max(...rowBottoms)).toBeLessThan(40);
  });

  it('widens to the container aspect ratio with fitToContainer', () => {
    const plain = renderPreview(300, false).getAttribute('viewBox')!;
    const fitted = renderPreview(300, true).getAttribute('viewBox')!;
    const [, , w0, h0] = plain.split(' ').map(Number);
    const [, , w1, h1] = fitted.split(' ').map(Number);
    expect(w0).toBe(800);
    expect(h1).toBeCloseTo(h0);
    expect(w1 / h1).toBeCloseTo(800 / 300);
  });

  it('leaves a chart shorter than its container at container width', () => {
    const [, , w] = renderPreview(100000, true)
      .getAttribute('viewBox')!
      .split(' ')
      .map(Number);
    expect(w).toBe(800);
  });
});

// ── Cross-group arrows and exported arrows (#1961, #1958) ────

const CROSS_GROUP_INPUT = `gantt
start-date 2024-01-15

[Build]
  Hull 5d
    -> [Sail].Launch

[Sail]
  Launch 3d`;

describe('cross-group dependency arrows', () => {
  it('draws an arrow for a [Group].Task reference the schedule obeys', () => {
    const container = renderFromInput(CROSS_GROUP_INPUT);
    const arrows = [...container.querySelectorAll('.gantt-dep-arrow')];
    const hull = container.querySelector('[data-task-name="Hull"]');
    const launch = container.querySelector('[data-task-name="Launch"]');
    expect(
      arrows.filter(
        (a) =>
          a.getAttribute('data-dep-from') ===
            hull?.getAttribute('data-task-id') &&
          a.getAttribute('data-dep-to') === launch?.getAttribute('data-task-id')
      )
    ).toHaveLength(1);
  });

  it('puts arrows in a layer beneath the task bars and their labels', () => {
    const container = renderFromInput(CROSS_GROUP_INPUT);
    const layer = container.querySelector('.gantt-dep-layer');
    const firstTask = container.querySelector('.gantt-task');
    expect(layer).not.toBeNull();
    expect(
      layer!.compareDocumentPosition(firstTask!) &
        layer!.ownerDocument.defaultView!.Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  // #1961: hover keeps a task, its predecessors and its successors lit, and
  // resolves a [Group].Task link the same way the arrows do (highlightDeps).
  const HOVER_INPUT = `gantt
start-date 2024-01-15

[Build]
  Hull 5d
    -> [Sail].Launch
  Paint 2d

[Sail]
  Launch 3d`;

  const taskEl = (c: HTMLElement, name: string) =>
    c.querySelector(`.gantt-task[data-task-name="${name}"]`)!;
  const opacity = (c: HTMLElement, name: string) =>
    Number(taskEl(c, name).getAttribute('opacity') ?? 1);

  it('hovering a task keeps it and its cross-group successor lit', () => {
    const c = renderFromInput(HOVER_INPUT);
    taskEl(c, 'Hull').dispatchEvent(new MouseEvent('mouseenter'));
    expect(opacity(c, 'Hull')).toBe(1);
    expect(opacity(c, 'Launch')).toBe(1);
    expect(opacity(c, 'Paint')).toBeLessThan(1);
  });

  it('hovering a task keeps its cross-group predecessor lit', () => {
    const c = renderFromInput(HOVER_INPUT);
    taskEl(c, 'Launch').dispatchEvent(new MouseEvent('mouseenter'));
    expect(opacity(c, 'Launch')).toBe(1);
    expect(opacity(c, 'Hull')).toBe(1);
    expect(opacity(c, 'Paint')).toBeLessThan(1);
  });

  it('leaving the task restores every task', () => {
    const c = renderFromInput(HOVER_INPUT);
    taskEl(c, 'Hull').dispatchEvent(new MouseEvent('mouseenter'));
    taskEl(c, 'Hull').dispatchEvent(new MouseEvent('mouseleave'));
    for (const name of ['Hull', 'Paint', 'Launch']) {
      expect(opacity(c, name)).toBe(1);
    }
  });
});

describe('exported gantt arrows', () => {
  it('shows dependency arrows in an export', async () => {
    const svg = await renderForExport(CROSS_GROUP_INPUT, 'light');
    expect(svg).toMatch(/class="gantt-dep-arrow"/);
    expect(svg).not.toMatch(/class="gantt-dep-arrow"[^>]*display="none"/);
  });

  it('leaves them out under no-dependencies', async () => {
    const svg = await renderForExport(
      CROSS_GROUP_INPUT.replace(
        'start-date 2024-01-15',
        'start-date 2024-01-15\nno-dependencies'
      ),
      'light'
    );
    expect(svg).not.toMatch(/class="gantt-dep-arrow"/);
  });
});

describe('task names printed beside their bar', () => {
  const LONG =
    'A Very Long Task Name That Cannot Fit In A Third Of The Chart Width At All';
  it('get a halo so an arrow running through them stays legible', () => {
    const container = renderFromInput(`gantt
start-date 2024-01-15
${LONG} 1d
Long Enough Task 60d`);
    const beside = container.querySelectorAll('.gantt-bar-label-beside');
    expect(beside.length).toBe(1);
    expect(beside[0]!.getAttribute('paint-order')).toBe('stroke');
  });
});

describe('bar labels repeat a name only when the column cuts it (#1957)', () => {
  const LONG =
    'A Very Long Task Name That Cannot Fit In A Third Of The Chart Width At All';
  const barTexts = (c: HTMLElement) =>
    Array.from(c.querySelectorAll('.gantt-task text')).map(
      (t) => t.textContent
    );

  it('draws no bar text for a name the column shows in full', () => {
    const container = renderFromInput(`gantt
start-date 2024-01-15
Short Task 60d`);
    expect(container.querySelectorAll('.gantt-task-label').length).toBe(1);
    expect(barTexts(container)).toEqual([]);
  });

  it('draws the full name on the bar when the column truncates it', () => {
    const container = renderFromInput(`gantt
start-date 2024-01-15
${LONG} 60d`);
    const col = container.querySelector('.gantt-task-label')!;
    expect(col.getAttribute('data-full-label')).toBe(LONG);
    expect(barTexts(container).some((t) => t === LONG)).toBe(true);
  });
});
