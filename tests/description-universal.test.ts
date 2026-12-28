// `description:` means one thing wherever it is reserved (spec §1.4.3, §1.12,
// decision #112, diagrammo/diagrammo#3483).
import { describe, it, expect } from 'vitest';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { parseCycle } from '../src/cycle/parser';
import { parseKanban } from '../src/kanban/parser';
import { parsePyramid } from '../src/pyramid/parser';
import { parseRing } from '../src/ring/parser';
import { parseTechRadar } from '../src/tech-radar/parser';
import { parseRaci } from '../src/raci/parser';
import { parseGantt } from '../src/gantt/parser';
import { parsePert } from '../src/pert/parser';
import { parseERDiagram } from '../src/er/parser';
import { parseSequenceDgmo } from '../src/sequence/parser';
import { parseVisualization } from '../src/visualizations/parse';
import { descriptionBodyLine } from '../src/utils/description-helpers';

const RADAR = (blip: string, body = '') =>
  [
    'tech-radar R',
    '',
    'rings',
    '  Full Sail',
    '',
    'top-right Tactics',
    `  ${blip}`,
    ...(body ? [`    ${body}`] : []),
    'top-left V',
    '  Brig ring: Full Sail',
    'bottom-left P',
    '  M ring: Full Sail',
    'bottom-right C',
    '  S ring: Full Sail',
  ].join('\n');

describe('descriptionBodyLine', () => {
  it('strips the lowercase key', () => {
    expect(descriptionBodyLine('description: Sail at dawn')).toBe(
      'Sail at dawn'
    );
  });
  it('keeps any other line whole', () => {
    expect(descriptionBodyLine('Description: kept')).toBe('Description: kept');
    expect(descriptionBodyLine('Sail at dawn')).toBe('Sail at dawn');
  });
});

describe('prose-led types: an indented `description:` line is a body line', () => {
  it('boxes-and-lines', () => {
    const p = parseBoxesAndLines(
      'boxes-and-lines B\n\nFlagship\n  description: Leads the fleet\n  more prose\n  -orders-> Tower\n'
    );
    expect(p.nodes[0]!.description).toEqual(['Leads the fleet', 'more prose']);
  });
  it('cycle', () => {
    const p = parseCycle(
      'cycle C\n\nScout\n  description: Find a sail\nPursue\nBoard\n'
    );
    expect(p.nodes[0]!.description).toEqual(['Find a sail']);
  });
  it('kanban', () => {
    const p = parseKanban(
      'kanban K\n\n[Backlog]\n  Reinforce\n    description: Patch the hull\n[Done]\n  Inv\n'
    );
    expect(p.columns[0]!.cards[0]!.details).toEqual(['Patch the hull']);
  });
  it('pyramid', () => {
    const p = parsePyramid(
      'pyramid P\n\nRabble\n  description: The crew\nArticles\nMates\n'
    );
    expect(p.layers[0]!.description).toEqual(['The crew']);
  });
  it('ring', () => {
    const p = parseRing(
      'ring R\n\nCaptain\n  description: Final say\nCrew\nSea\n'
    );
    expect(p.layers[0]!.description).toEqual(['Final say']);
  });
  it('tech-radar', () => {
    const p = parseTechRadar(
      RADAR('Ambush ring: Full Sail', 'description: Strike at night')
    );
    expect(p.quadrants[0]!.blips[0]!.description).toEqual(['Strike at night']);
  });
  it('raci, with role lines after it', () => {
    const p = parseRaci(
      'raci R\nroles\n  Cap red\n  Nav blue\n\nPlot\n  description: Chart the course\n  more prose\n  Cap: A\n  Nav: R\n'
    );
    const t = p.tasksWithoutPhase[0]!;
    expect(t.description).toBe('Chart the course\nmore prose');
    expect(t.displayName).toBe('Plot');
  });
});

describe('prose-led types: a same-line `description:` joins the body', () => {
  it('kanban', () => {
    const p = parseKanban(
      'kanban K\n\n[Backlog]\n  Reinforce description: Patch the hull\n[Done]\n  Inv\n'
    );
    const card = p.columns[0]!.cards[0]!;
    expect(card.details).toEqual(['Patch the hull']);
    expect(card.tags['description']).toBeUndefined();
  });
  it('tech-radar', () => {
    const p = parseTechRadar(
      RADAR('Ambush ring: Full Sail, trend: stable, description: At night')
    );
    expect(p.quadrants[0]!.blips[0]!.description).toEqual(['At night']);
  });
  it('raci cuts it off the task name, quotes and all', () => {
    const p = parseRaci(
      'raci R\nroles\n  Cap red\n  Nav blue\n\nPlot description: "Chart, then sail"\n  Cap: A\n  Nav: R\n'
    );
    const t = p.tasksWithoutPhase[0]!;
    expect(t.displayName).toBe('Plot');
    expect(t.description).toBe('Chart, then sail');
  });
});

describe('types that draw no description warn on the key', () => {
  const warns = (diags: { code?: string }[]) =>
    diags.some((d) => d.code === 'W_UNKNOWN_METADATA_KEY');

  it('gantt', () => {
    const p = parseGantt(
      'gantt G\nstart-date 1718-06-01\n\nHull 12bd description: Patch it\n'
    );
    expect(warns(p.diagnostics)).toBe(true);
  });
  it('timeline event', () => {
    const p = parseVisualization(
      'timeline T\n\n[Blackbeard]\n  1717-03 -> 1717-09 Blockade description: Charleston\n  1718-11 Last stand\n'
    );
    expect(warns(p.diagnostics)).toBe(true);
  });
  it('timeline group', () => {
    const p = parseVisualization(
      'timeline T\n\n[Blackbeard] description: Core\n  1717-03 Blockade\n'
    );
    expect(warns(p.diagnostics)).toBe(true);
    expect(p.timelineGroups[0]!.metadata).toEqual({});
  });
  it('pert', () => {
    const p = parsePert(
      'pert P\n\nsail 4 5 7 description: Cross\nrecruit 1 2 4\n  -> sail\n'
    );
    expect(warns(p.diagnostics)).toBe(true);
  });
  it('er', () => {
    const p = parseERDiagram('er E\n\nships description: Fleet\n  id int pk\n');
    expect(warns(p.diagnostics)).toBe(true);
  });
  it('sequence', () => {
    const p = parseSequenceDgmo(
      'sequence S\n\nUser description: Sailor\nUser -hi-> API\n'
    );
    expect(warns(p.diagnostics)).toBe(true);
  });
});
