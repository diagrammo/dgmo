// `\n` breaks a label on every chart type (diagrammo/diagrammo#3504, spec
// §1.18, decision #129).
//
// For each type with a label slot, one probe edits its conformance fixture
// (tests/fixtures/conformance) so a label carries `\n`, renders it, and
// asserts the two halves draw as separate lines and the two characters `\n`
// draw nowhere. NOT_APPLICABLE names the types with no label slot to probe,
// each with its reason.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { renderForExport } from '../src/d3';
import { CHART_TYPE_REGISTRY } from '../src/chart-type-registry';

const FIXTURES = join(__dirname, 'fixtures/conformance');

interface Probe {
  /** Every occurrence of `from` in the fixture becomes `to`. */
  readonly from: string;
  /** The replacement, holding one `\n`. */
  readonly to: string;
  /**
   * The label's only slot is a one-line legend entry, which reads the break
   * as a space (spec §1.18).
   */
  readonly oneLine?: true;
}

const PROBES: Record<string, Probe> = {
  arc: { from: 'Blackbeard', to: 'Black\\nbeard' },
  bar: { from: 'Port Royal', to: 'Port\\nRoyal' },
  block: { from: 'Browser', to: 'Web\\nBrowser' },
  body: { from: 'Overhead press — 3×10', to: 'Overhead press\\n3×10' },
  'boxes-and-lines': { from: 'Signal Flags', to: 'Signal\\nFlags' },
  boxplot: { from: '[Platform]', to: '[Core\\nPlatform]' },
  bracket: { from: 'Blue Jays', to: 'Blue\\nJays' },
  c4: { from: 'Plots the next raid', to: 'Plots\\nthe next raid' },
  comparison: { from: 'Alpha', to: 'Option\\nAlpha' },
  cycle: { from: 'Scout', to: 'Scout\\nAhead' },
  dot: { from: 'Alpha', to: 'Alpha\\nTeam' },
  er: { from: '1-aboard-*', to: '1-sails\\naboard-*' },
  'event-line': { from: 'Private beta', to: 'Private\\nbeta' },
  family: { from: 'Blackheart Bess', to: 'Blackheart\\nBess' },
  flowchart: { from: 'Set Sail', to: 'Set\\nSail' },
  function: { from: '45 degrees', to: 'Steep\\ndegrees', oneLine: true },
  funnel: { from: 'Site visitors', to: 'Site\\nvisitors' },
  gantt: { from: 'Hull Repairs', to: 'Hull\\nRepairs' },
  goal: { from: '[Chests]', to: '[Gold\\nChests]' },
  heatmap: { from: 'Caribbean', to: 'West\\nCaribbean' },
  'journey-map': { from: 'Caught in a squall', to: 'Caught\\nin a squall' },
  kanban: { from: 'Reinforce the gunwales', to: 'Reinforce\\nthe gunwales' },
  line: { from: 'Jan 320', to: 'Jan\\nQ1 320' },
  mindmap: { from: 'Doubloons', to: 'Gold\\nDoubloons' },
  org: { from: 'Anne Bonny', to: 'Anne\\nBonny' },
  ownership: { from: 'Sub Ltd', to: 'Sub\\nLtd' },
  pert: { from: 'recruit crew', to: 'recruit\\ncrew' },
  pestle: { from: 'Rates rise', to: 'Rates\\nrise' },
  pie: { from: 'Sailors', to: 'Able\\nSailors' },
  'polar-area': { from: 'Navigation', to: 'Sea\\nNavigation' },
  pyramid: { from: 'Dockside Rabble', to: 'Dockside\\nRabble' },
  quadrant: { from: 'New recruit', to: 'New\\nrecruit' },
  raci: { from: 'Plot the course', to: 'Plot\\nthe course' },
  radar: { from: 'Firepower', to: 'Fire\\npower' },
  ring: { from: 'The Open Sea', to: 'The Open\\nSea' },
  sankey: { from: 'Tortuga Distillery', to: 'Tortuga\\nDistillery' },
  scatter: { from: 'Calico Jack', to: 'Calico\\nJack' },
  sequence: { from: 'Claim the sunken chest', to: 'Claim\\nthe sunken chest' },
  sitemap: { from: 'Shop', to: 'Gift\\nShop' },
  slope: { from: 'Bartholomew Roberts', to: 'Bartholomew\\nRoberts' },
  state: { from: 'enemy spotted', to: 'enemy\\nspotted' },
  swimlane: { from: 'Draft Post', to: 'Draft\\nPost' },
  swot: { from: 'Loyal crew', to: 'Loyal\\ncrew' },
  'tech-radar': { from: 'Ambush at dawn', to: 'Ambush\\nat dawn' },
  timeline: { from: 'Last stand at Ocracoke', to: 'Last stand\\nat Ocracoke' },
  treemap: { from: 'Helm', to: 'Helm\\nWheel' },
  venn: { from: 'Sea Raiders', to: 'Sea\\nRaiders' },
  'version-control': { from: 'Initial commit', to: 'Initial\\ncommit' },
  waterfall: { from: 'Up +40', to: 'Up\\nfront +40' },
  whiteboard: { from: 'Sign in at', to: 'Sign\\nin at' },
  wireframe: { from: 'Set Sail!', to: 'Set\\nSail!' },
};

const NOT_APPLICABLE: Record<string, string> = {
  calendar: 'its only text is dates and counts',
  class: 'class names and members are identifiers and signatures',
  clock: 'a clock names a place, resolved from the gazetteer',
  countdown: 'its only label is the title',
  histogram: 'its only text is the axis title and ticks',
  infra: 'a node name is an identifier other lines refer to',
  'live-link': 'a link card, not a chart',
  map: 'a map label names a place it resolves',
  qr: 'its text is the encoded payload',
  wordcloud: 'a word is one token',
};

const leafTexts = (svg: string): string[] => {
  const doc = new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document;
  return Array.from(doc.querySelectorAll('text, tspan'))
    .filter((e) => !e.querySelector('tspan'))
    .map((e) => (e.textContent ?? '').trim())
    .filter(Boolean);
};

const IDS = [...new Set([...CHART_TYPE_REGISTRY.map((d) => d.id), 'sequence'])];

describe('`\\n` breaks a label on every chart type (#3504)', () => {
  it('every registered type has a probe or a reason', () => {
    const missing = IDS.filter(
      (id) => !(id in PROBES) && !(id in NOT_APPLICABLE)
    );
    expect(missing).toEqual([]);
  });

  for (const [type, probe] of Object.entries(PROBES)) {
    it(`${type}: the label draws on two lines`, async () => {
      const src = readFileSync(join(FIXTURES, `${type}.dgmo`), 'utf8');
      expect(src).toContain(probe.from);
      const svg = await renderForExport(
        src.split(probe.from).join(probe.to),
        'light'
      );
      const texts = leafTexts(svg);
      expect(texts.filter((t) => t.includes('\\n'))).toEqual([]);
      const [a, b] = probe.to
        .replace(/^\[|\]$/g, '')
        .replace(/ [+-]?\d+$/, '')
        .replace(/ at$/, '')
        .replace(/^1-|-\*$/g, '')
        .split('\\n') as [string, string];
      if (probe.oneLine) {
        expect(texts).toContain(`${a} ${b}`);
        return;
      }
      expect(texts.some((t) => t === a || t.endsWith(` ${a}`))).toBe(true);
      expect(texts.some((t) => t === b || t.startsWith(`${b} `))).toBe(true);
    });
  }
});
