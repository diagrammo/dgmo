// The label slot of every chart type, as an edit to its conformance fixture
// (tests/fixtures/conformance). Shared by the label probes: `\n` breaks a
// label (#3504, spec §1.18) and a label is plain text (#3505, spec §1.12).

export interface Probe {
  /** Every occurrence of `from` in the fixture becomes `to`. */
  readonly from: string;
  /** The replacement, holding one `\n`. */
  readonly to: string;
  /**
   * The label's only slot is a one-line legend entry, which reads the break
   * as a space (spec §1.18).
   */
  readonly oneLine?: true;
  /**
   * The word the plain-text probe wraps in `**` (default: the first word of
   * `from`).
   */
  readonly mark?: string;
}

export const PROBES: Record<string, Probe> = {
  arc: { from: 'Blackbeard', to: 'Black\\nbeard' },
  bar: { from: 'Port Royal', to: 'Port\\nRoyal' },
  block: { from: 'Browser', to: 'Web\\nBrowser' },
  body: {
    from: 'Overhead press — 3×10',
    to: 'Overhead press\\n3×10',
    mark: 'press',
  },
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

export const NOT_APPLICABLE: Record<string, string> = {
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
