import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseKanban } from '../src/kanban/parser';
import { renderKanban } from '../src/kanban/renderer';
import { getPalette } from '../src/palettes';
import { Resvg } from '@resvg/resvg-js';
import { measureText } from '../src/utils/text-measure';

// Set up jsdom globals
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

const palette = getPalette('nord');

// ============================================================
// legend entry hover attributes
// ============================================================

describe('legend entry hover attributes', () => {
  const input = `kanban

tag Priority
  High red
  Medium yellow
  Low green

[To Do]
  Fix login bug priority: High
  Update docs priority: Low

[Done]
  Refactor API priority: Medium`;

  it('wraps legend entries in g[data-legend-entry]', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      activeTagGroup: 'priority',
    });

    const entries = container.querySelectorAll('[data-legend-entry]');
    expect(entries.length).toBeGreaterThanOrEqual(3);
    const values = Array.from(entries).map((e) =>
      e.getAttribute('data-legend-entry')
    );
    expect(values).toContain('high');
    expect(values).toContain('medium');
    expect(values).toContain('low');
  });

  it('legend entry contains circle and text children', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      activeTagGroup: 'priority',
    });

    const entry = container.querySelector('[data-legend-entry="high"]');
    expect(entry).toBeTruthy();
    expect(entry!.querySelector('circle')).toBeTruthy();
    expect(entry!.querySelector('text')).toBeTruthy();
  });

  it('legend entry has cursor pointer', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      activeTagGroup: 'priority',
    });

    const entry = container.querySelector('[data-legend-entry="high"]');
    expect(entry).toBeTruthy();
    expect((entry as HTMLElement).style.cursor).toBe('pointer');
  });

  it('adds data-tag-* on cards when activeTagGroup is set', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      activeTagGroup: 'priority',
    });

    const highCard = container.querySelector(
      '.kanban-card[data-tag-priority="high"]'
    );
    const lowCard = container.querySelector(
      '.kanban-card[data-tag-priority="low"]'
    );
    const medCard = container.querySelector(
      '.kanban-card[data-tag-priority="medium"]'
    );
    expect(highCard).toBeTruthy();
    expect(lowCard).toBeTruthy();
    expect(medCard).toBeTruthy();
  });

  it('does not add data-tag-* when no activeTagGroup', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false);

    const tagged = container.querySelector('[data-tag-priority]');
    expect(tagged).toBeNull();
  });
});

// ============================================================
// Tag swimlane rendering
// ============================================================

describe('kanban tag swimlane rendering', () => {
  const swimInput = `kanban

tag Team
  Frontend blue
  Backend green
  QA orange

tag Priority
  High red
  Low yellow

[Backlog]
  Redesign team: Frontend, priority: High
  Caching team: Backend, priority: Low
  Untagged card team: Mystery, priority: Low

[In Progress]
  Auth team: Backend, priority: High
  Polish team: Frontend, priority: Low

[Done]
  Notes team: QA, priority: Low`;

  const noGroupsInput = `kanban

[Backlog]
  Card A
  Card B`;

  it('renders swimlane icons on each tag-group pill when tag groups exist', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      onSwimlaneChange: () => {},
    });
    const icons = container.querySelectorAll('.kanban-swimlane-icon');
    expect(icons.length).toBeGreaterThanOrEqual(2);
  });

  it('does NOT render swimlane icons when tagGroups is empty', () => {
    const parsed = parseKanban(noGroupsInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      onSwimlaneChange: () => {},
    });
    const icons = container.querySelectorAll('.kanban-swimlane-icon');
    expect(icons.length).toBe(0);
  });

  it('renders lane headers with correct labels and counts when currentSwimlaneGroup is set', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
    });
    const laneHeaders = container.querySelectorAll('.kanban-lane-header');
    const labels = Array.from(laneHeaders).map((g) => {
      const txt = g.querySelector('text');
      return txt?.textContent ?? '';
    });
    expect(labels).toContain('Frontend');
    expect(labels).toContain('Backend');
    expect(labels).toContain('QA');
  });

  it('appends a "No {GroupName}" lane for cards missing the tag', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
    });
    const noLane = container.querySelector('[data-lane-name="No Team"]');
    expect(noLane).toBeTruthy();
  });

  it('places cards in the correct (column, lane) cell based on tag value', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
    });
    // Backend lane should contain "Caching", "Auth"
    const lanes = container.querySelectorAll('.kanban-lane');
    const backendLane = Array.from(lanes).find(
      (l) => l.getAttribute('data-lane-name') === 'Backend'
    );
    expect(backendLane).toBeTruthy();
    const cards = backendLane!.querySelectorAll('.kanban-card');
    expect(cards.length).toBe(2);
  });

  it('keeps card coloring driven by activeTagGroup independent of currentSwimlaneGroup', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
      activeTagGroup: 'Priority',
    });
    // Cards should have data-tag-priority attribute, not data-tag-team
    const highCard = container.querySelector('[data-tag-priority="high"]');
    const teamCard = container.querySelector('[data-tag-team]');
    expect(highCard).toBeTruthy();
    expect(teamCard).toBeNull();
  });

  it('falls back to normal column layout when currentSwimlaneGroup is null', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false);
    expect(container.querySelectorAll('.kanban-lane').length).toBe(0);
    expect(container.querySelectorAll('.kanban-column').length).toBeGreaterThan(
      0
    );
  });

  it('ignores currentSwimlaneGroup if it does not match any existing tag group', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Nonexistent',
    });
    expect(container.querySelectorAll('.kanban-lane').length).toBe(0);
    // Should not throw, falls back to normal layout
    expect(container.querySelectorAll('.kanban-column').length).toBeGreaterThan(
      0
    );
  });

  it("routes cards with the swimlane group's defaultValue to the matching lane (not the No lane)", () => {
    const inputWithDefault = `kanban

tag Team
  Frontend blue default
  Backend green

[Backlog]
  Untagged card`;
    const parsed = parseKanban(inputWithDefault, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
    });
    const noLane = container.querySelector('[data-lane-name="No Team"]');
    expect(noLane).toBeNull();
    const frontendLane = container.querySelector('[data-lane-name="Frontend"]');
    expect(frontendLane).toBeTruthy();
    expect(frontendLane!.querySelectorAll('.kanban-card').length).toBe(1);
  });

  it('omits the ≡ icon when exportDims is set', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      onSwimlaneChange: () => {},
      exportDims: { width: 800, height: 600 },
    });
    const icons = container.querySelectorAll('.kanban-swimlane-icon');
    expect(icons.length).toBe(0);
  });

  it('omits the ≡ icon when onSwimlaneChange is undefined', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false);
    const icons = container.querySelectorAll('.kanban-swimlane-icon');
    expect(icons.length).toBe(0);
  });
});

// ============================================================
// Export view state: collapsed columns
// ============================================================

describe('kanban collapsed columns', () => {
  const input = `kanban

tag Priority
  High red
  Low green

[Backlog]
  Fix login priority: High

[In Progress]
  Auth priority: High

[Done]
  Notes priority: Low`;

  it('renders collapsed column as narrow strip without cards', () => {
    const parsed = parseKanban(input, palette.light);
    // Find the Done column ID
    const doneColId = parsed.columns.find((c) => c.name === 'Done')!.id;
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      collapsedColumns: new Set([doneColId]),
    });

    // Collapsed column should still exist
    const cols = container.querySelectorAll('.kanban-column');
    expect(cols.length).toBe(3);

    // The Done column should have no cards rendered
    const doneCol = Array.from(cols).find(
      (c) => c.getAttribute('data-column-id') === doneColId
    );
    expect(doneCol).toBeTruthy();
    expect(doneCol!.querySelectorAll('.kanban-card').length).toBe(0);
  });

  it('renders non-collapsed columns normally with cards', () => {
    const parsed = parseKanban(input, palette.light);
    const doneColId = parsed.columns.find((c) => c.name === 'Done')!.id;
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      collapsedColumns: new Set([doneColId]),
    });

    const backlogCol = Array.from(
      container.querySelectorAll('.kanban-column')
    ).find(
      (c) =>
        c.getAttribute('data-column-id') ===
        parsed.columns.find((col) => col.name === 'Backlog')!.id
    );
    expect(backlogCol).toBeTruthy();
    expect(backlogCol!.querySelectorAll('.kanban-card').length).toBe(1);
  });

  it('no regression: renders all cards when no collapsedColumns', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false);

    const allCards = container.querySelectorAll('.kanban-card');
    expect(allCards.length).toBe(3);
  });
});

// ============================================================
// Export view state: collapsed lanes in swimlane mode
// ============================================================

describe('kanban collapsed lanes', () => {
  const swimInput = `kanban

tag Team
  Frontend blue
  Backend green
  QA orange

[Backlog]
  Redesign team: Frontend
  Caching team: Backend

[In Progress]
  Auth team: Backend
  Polish team: Frontend

[Done]
  Notes team: QA`;

  it('renders collapsed lane without full card rendering', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
      collapsedLanes: new Set(['Backend']),
    });

    // Backend lane should exist
    const backendLane = container.querySelector('[data-lane-name="Backend"]');
    expect(backendLane).toBeTruthy();

    // But its cards should NOT be rendered as full card elements
    expect(backendLane!.querySelectorAll('.kanban-card').length).toBe(0);
  });

  it('renders non-collapsed lanes with full cards', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
      collapsedLanes: new Set(['Backend']),
    });

    const frontendLane = container.querySelector('[data-lane-name="Frontend"]');
    expect(frontendLane).toBeTruthy();
    expect(frontendLane!.querySelectorAll('.kanban-card').length).toBe(2);
  });

  it('silently ignores non-existent lane names in collapsedLanes', () => {
    const parsed = parseKanban(swimInput, palette.light);
    const container = document.createElement('div');
    // Should not throw
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Team',
      collapsedLanes: new Set(['NonExistentCrew']),
    });

    // All lanes should render with full cards (nothing actually collapsed)
    const cards = container.querySelectorAll('.kanban-card');
    expect(cards.length).toBe(5);
  });
});

// ============================================================
// Export view state: compact meta
// ============================================================

describe('kanban compact meta', () => {
  const input = `kanban

tag Team
  Frontend blue
  Backend green

tag Priority
  High red
  Low yellow

[Backlog]
  Fix login team: Frontend, priority: High
  Caching team: Backend, priority: Low`;

  const chipTexts = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('.kanban-card text')).map(
      (t) => t.textContent ?? ''
    );

  it('draws every chip when no group is active or a swimlane', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {});
    const texts = chipTexts(container).join('|');
    expect(texts).toContain('Frontend');
    expect(texts).toContain('High');
  });

  it('hides the active tag group chip on every card (#2311)', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      activeTagGroup: 'Team',
    });
    expect(container.querySelectorAll('.kanban-card').length).toBe(2);
    const texts = chipTexts(container).join('|');
    expect(texts).not.toContain('Frontend');
    expect(texts).not.toContain('Backend');
    expect(texts).toContain('High');
  });

  it('hides the swimlane group chip on every card (#2311)', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Priority',
    });
    const cardTexts = chipTexts(container).join('|');
    expect(cardTexts).not.toContain('High');
    expect(cardTexts).not.toContain('Low');
    expect(cardTexts).toContain('Frontend');
  });
});

// ============================================================
// Export view state: partial state (no crash)
// ============================================================

describe('kanban partial view state', () => {
  const input = `kanban

tag Crew
  Blackbeard red
  Anne Bonny blue

[Backlog]
  Swab deck crew: Blackbeard
  Mend sails crew: Anne Bonny

[Done]
  Navigate crew: Blackbeard`;

  it('renders swimlanes when only currentSwimlaneGroup is set (no crash from missing cl/cc/cm)', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    // Only swim set, no cl/cc/cm
    renderKanban(container, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Crew',
    });

    expect(container.querySelectorAll('.kanban-lane').length).toBeGreaterThan(
      0
    );
    expect(container.querySelectorAll('.kanban-card').length).toBe(3);
  });

  it('handles empty sets for collapsedLanes/collapsedColumns identically to undefined', () => {
    const parsed = parseKanban(input, palette.light);

    const containerUndef = document.createElement('div');
    renderKanban(containerUndef, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Crew',
    });

    const containerEmpty = document.createElement('div');
    renderKanban(containerEmpty, parsed, palette.light, false, {
      currentSwimlaneGroup: 'Crew',
      collapsedLanes: new Set(),
      collapsedColumns: new Set(),
    });

    // Both should produce identical card counts
    expect(containerEmpty.querySelectorAll('.kanban-card').length).toBe(
      containerUndef.querySelectorAll('.kanban-card').length
    );
  });

  it('handles stale view state referencing non-existent column without crash', () => {
    const parsed = parseKanban(input, palette.light);
    const container = document.createElement('div');
    // Reference a column that doesn't exist
    renderKanban(container, parsed, palette.light, false, {
      collapsedColumns: new Set(['nonexistent-column']),
    });

    // Should render normally, no crash
    expect(container.querySelectorAll('.kanban-card').length).toBe(3);
  });
});

describe('a card title that outruns its card (#1687)', () => {
  const palette = getPalette('nord');
  const FONT = 12;
  const PADDING = 10;
  const LONG =
    'Reconcile the quarterly ledger exports against every regional warehouse before the auditors arrive on site';

  const draw = (source: string, currentSwimlaneGroup?: string) => {
    const container = document.createElement('div');
    renderKanban(
      container,
      parseKanban(source, palette.light),
      palette.light,
      false,
      {
        exportDims: { width: 1600, height: 600 },
        currentSwimlaneGroup,
      }
    );
    return container;
  };
  const cardOf = (container: Element, index = 0) => {
    const card = container.querySelectorAll('.kanban-card')[index]!;
    return {
      rectWidth: Number(card.querySelector('rect')!.getAttribute('width')),
      text: card.querySelector('text')!,
    };
  };
  const drawnText = (el: Element) => {
    const clone = el.cloneNode(true) as Element;
    clone.querySelector('title')?.remove();
    return clone.textContent ?? '';
  };

  it('truncates with an ellipsis, inside the card, and keeps the whole title as its tooltip', () => {
    const { rectWidth, text } = cardOf(draw(`kanban B\n[Todo]\n  ${LONG}\n`));
    const shown = drawnText(text);
    expect(shown.endsWith('…')).toBe(true);
    expect(LONG.startsWith(shown.slice(0, -1))).toBe(true);
    expect(measureText(shown, FONT)).toBeLessThanOrEqual(
      rectWidth - PADDING * 2
    );
    expect(text.querySelector('title')?.textContent).toBe(LONG);
  });

  it('stops the longest title setting the width of its column', () => {
    const capped = cardOf(draw(`kanban B\n[Todo]\n  ${LONG}\n`));
    const longer = cardOf(draw(`kanban B\n[Todo]\n  ${LONG} ${LONG}\n`));
    expect(capped.rectWidth).toBe(longer.rectWidth);
    expect(capped.rectWidth).toBeLessThan(measureText(LONG, FONT));
  });

  it('leaves a title that fits exactly as it was, with no tooltip', () => {
    const title = 'Repair hull damage';
    const { rectWidth, text } = cardOf(draw(`kanban B\n[Todo]\n  ${title}\n`));
    expect(drawnText(text)).toBe(title);
    expect(text.querySelector('title')).toBeNull();
    expect(rectWidth).toBe(200 - 12 * 2);
  });

  it('draws a title as plain text: `**` is drawn as typed (#3505)', () => {
    const { text } = cardOf(draw('kanban B\n[Todo]\n  Fix **the** hull\n'));
    expect(drawnText(text)).toBe('Fix **the** hull');
    expect(text.querySelector('tspan[font-weight="bold"]')).toBeNull();
  });

  it('truncates a title with markers as typed and tips it in full', () => {
    const { text } = cardOf(draw(`kanban B\n[Todo]\n  **${LONG}**\n`));
    expect(drawnText(text).startsWith('**')).toBe(true);
    expect(drawnText(text).endsWith('…')).toBe(true);
    expect(text.querySelector('title')?.textContent).toBe(`**${LONG}**`);
  });

  it('truncates the same way on a swimlane board', () => {
    const source = `kanban B\ntag Team\n  Core blue\n[Todo]\n  ${LONG} team: Core\n`;
    const { rectWidth, text } = cardOf(draw(source, 'Team'));
    expect(drawnText(text).endsWith('…')).toBe(true);
    expect(measureText(drawnText(text), FONT)).toBeLessThanOrEqual(
      rectWidth - PADDING * 2
    );
  });

  describe('a truncated right-to-left title', () => {
    const ARABIC = 'إصلاح اتجاه النص في صفحة الملف الشخصي '.repeat(3).trim();

    it('takes its ellipsis as a separate element on its left, where it reads last', () => {
      const container = draw(`kanban B\n[Todo]\n  ${ARABIC}\n`);
      const texts = container.querySelectorAll('.kanban-card text');
      expect(texts).toHaveLength(2);
      const [title, ellipsis] = [texts[0]!, texts[1]!];
      expect(ellipsis.textContent).toBe('…');
      expect(drawnText(title)).not.toContain('…');
      expect(ARABIC.startsWith(drawnText(title))).toBe(true);
      expect(Number(ellipsis.getAttribute('x'))).toBeLessThan(
        Number(title.getAttribute('x'))
      );
      expect(title.querySelector('title')?.textContent).toBe(ARABIC);
    });

    it('still draws its letters when rasterised, not just the ellipsis', ({
      skip,
    }) => {
      const svg = draw(`kanban B\n[Todo]\n  ${ARABIC}\n`)
        .querySelector('.kanban-card text')!
        .cloneNode(true) as Element;
      svg.querySelector('title')?.remove();
      const box = new Resvg(
        `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="60">${svg.outerHTML}</svg>`,
        { font: { loadSystemFonts: true } }
      ).getBBox();
      if (!box) {
        skip('no font for Arabic on this machine — nothing drew');
        return;
      }
      expect(box.width).toBeGreaterThan(100);
    });

    it('leaves a truncated left-to-right title in one element', () => {
      const container = draw(`kanban B\n[Todo]\n  ${LONG}\n`);
      expect(container.querySelectorAll('.kanban-card text')).toHaveLength(1);
    });
  });

  it('gives an Arabic title a card that holds it, with no truncation', () => {
    const title = 'إصلاح اتجاه النص في صفحة الملف الشخصي';
    const { rectWidth, text } = cardOf(draw(`kanban B\n[Todo]\n  ${title}\n`));
    expect(drawnText(text)).toBe(title);
    // DejaVu Sans, the widest face measured, draws this at 22.11 em.
    expect(rectWidth - PADDING).toBeGreaterThanOrEqual(22.11 * FONT);
  });
});

// ============================================================
// tag values draw as chips (#1862)
// ============================================================

describe('card tag values draw as chips', () => {
  const groups = [1, 2, 3, 4, 5, 6]
    .map((i) => `tag Group${i}\n  Value number ${i} blue\n  Other ${i} red`)
    .join('\n\n');
  const tags = [1, 2, 3, 4, 5, 6]
    .map((i) => `group${i}: Value number ${i}`)
    .join(', ');
  const board = (cardTags: string): string =>
    `kanban\n\n${groups}\n\n[To Do]\n  Fix it ${cardTags}`;

  const draw = (src: string): HTMLElement => {
    const container = document.createElement('div');
    renderKanban(
      container,
      parseKanban(src, palette.light),
      palette.light,
      false
    );
    return container;
  };

  it('one chip per value, titled with its group, no "Label: value" text', () => {
    const c = draw(
      'kanban\n\ntag Group1\n  Value number 1 blue\n\n[To Do]\n  Fix it group1: Value number 1'
    );
    const chips = c.querySelectorAll('.kanban-card .kanban-chip');
    expect(chips.length).toBe(1);
    expect(chips[0]!.querySelector('text')!.textContent).toBe('Value number 1');
    expect(chips[0]!.querySelector('title')!.textContent).toBe(
      'Group1: Value number 1'
    );
    const texts = [...c.querySelectorAll('.kanban-card text')].map(
      (t) => t.textContent
    );
    expect(texts.some((t) => t?.includes('Group1: '))).toBe(false);
  });

  it('chips wrap inside the card, and the card grows to hold them', () => {
    const one = draw(
      'kanban\n\ntag Group1\n  Value number 1 blue\n\n[To Do]\n  Fix it group1: Value number 1'
    );
    const six = draw(board(tags));
    const card = six.querySelector('.kanban-card > rect')!;
    const left = Number(card.getAttribute('x'));
    const right = left + Number(card.getAttribute('width'));
    const rects = [...six.querySelectorAll('.kanban-chip rect')];
    expect(rects.length).toBe(6);
    const rows = new Set(rects.map((r) => r.getAttribute('y')));
    expect(rows.size).toBeGreaterThan(1);
    for (const r of rects) {
      const x = Number(r.getAttribute('x'));
      expect(x).toBeGreaterThanOrEqual(left);
      expect(x + Number(r.getAttribute('width'))).toBeLessThanOrEqual(right);
    }
    const h = (el: HTMLElement): number =>
      Number(el.querySelector('.kanban-card > rect')!.getAttribute('height'));
    expect(h(six)).toBeGreaterThan(h(one));
  });
});

describe('kanban detail wrapping (#2488)', () => {
  const render = (src: string) => {
    const container = document.createElement('div');
    renderKanban(
      container,
      parseKanban(src, palette.light),
      palette.light,
      false
    );
    return container;
  };
  const longDetail =
    'This is a very long description that must wrap across several lines inside the card instead of running into the next column';
  const cardInfo = (c: HTMLElement) => {
    const g = c.querySelector('g.kanban-card') as Element | null;
    return g;
  };

  it('wraps a long detail into several text lines and grows the card', () => {
    const long = render(`kanban\n\n[Todo]\n  Card\n    ${longDetail}\n`);
    const short = render(`kanban\n\n[Todo]\n  Card\n    Short\n`);
    const texts = (c: HTMLElement) =>
      Array.from(c.querySelectorAll('text')).filter((t) =>
        /description|Short|instead|column|lines/.test(t.textContent ?? '')
      );
    expect(texts(long).length).toBeGreaterThan(1);
    expect(texts(short).length).toBe(1);
    const h = (c: HTMLElement) =>
      Number(cardInfo(c)?.querySelector('rect')?.getAttribute('height'));
    expect(h(long)).toBeGreaterThan(h(short));
  });
});
