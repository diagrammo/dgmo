import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { parseCycle } from '../src/cycle/parser';
import { computeCycleLayout } from '../src/cycle/layout';
import { renderCycle } from '../src/cycle/renderer';
import { getPalette } from '../src/palettes';
import { getRenderCategory } from '../src/dgmo-router';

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

const nordLight = getPalette('nord').light;

// ============================================================
// Parser tests
// ============================================================

describe('cycle parser — basic', () => {
  it('parses title and nodes', () => {
    const result = parseCycle(`cycle OODA Loop

Observe
Orient
Decide
Act`);
    expect(result.type).toBe('cycle');
    expect(result.title).toBe('OODA Loop');
    expect(result.nodes).toHaveLength(4);
    expect(result.edges).toHaveLength(4);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.error).toBeNull();
  });

  it('parses 2-node cycle', () => {
    const result = parseCycle(`cycle Ping Pong

Ping
Pong`);
    expect(result.nodes).toHaveLength(2);
    expect(result.edges).toHaveLength(2);
    expect(result.error).toBeNull();
  });

  it('parses 3-node cycle', () => {
    const result = parseCycle(`cycle Triangle

A
B
C`);
    expect(result.nodes).toHaveLength(3);
    expect(result.edges).toHaveLength(3);
  });

  it('extracts title correctly', () => {
    const result = parseCycle(`cycle My Complex Title Here

Node1
Node2`);
    expect(result.title).toBe('My Complex Title Here');
  });

  it('handles no title', () => {
    const result = parseCycle(`cycle

A
B`);
    expect(result.title).toBe('');
    expect(result.nodes).toHaveLength(2);
  });
});

describe('cycle parser — node pipe metadata', () => {
  it('parses color metadata', () => {
    const result = parseCycle(`cycle Colors

Red Node color: red
Blue Node color: blue`);
    expect(result.nodes[0].color).toBe('red');
    expect(result.nodes[1].color).toBe('blue');
  });

  it('parses span metadata', () => {
    const result = parseCycle(`cycle Span Test

Short span: 1
Long span: 3`);
    expect(result.nodes[0].span).toBe(1);
    expect(result.nodes[1].span).toBe(3);
  });

  it('parses description from pipe metadata', () => {
    const result = parseCycle(`cycle Desc Test

Node A description: inline description
Node B`);
    expect(result.nodes[0].description).toEqual(['inline description']);
  });

  it('parses combined metadata', () => {
    const result = parseCycle(`cycle Combined

Node A color: blue, span: 2
Node B`);
    expect(result.nodes[0].color).toBe('blue');
    expect(result.nodes[0].span).toBe(2);
  });

  it('defaults span to 1', () => {
    const result = parseCycle(`cycle Default

Node A
Node B`);
    expect(result.nodes[0].span).toBe(1);
    expect(result.nodes[1].span).toBe(1);
  });
});

describe('cycle parser — descriptions', () => {
  it('accumulates indented descriptions', () => {
    const result = parseCycle(`cycle Desc

Node A
  Line one
  Line two
  Line three
Node B`);
    expect(result.nodes[0].description).toEqual([
      'Line one',
      'Line two',
      'Line three',
    ]);
  });

  it('handles bullet descriptions', () => {
    const result = parseCycle(`cycle Bullets

Node A
  - First item
  - Second item
Node B`);
    expect(result.nodes[0].description).toEqual([
      '• First item',
      '• Second item',
    ]);
  });

  it('concatenates pipe description with indented lines', () => {
    const result = parseCycle(`cycle Concat

Node A description: inline text
  More details here
Node B`);
    expect(result.nodes[0].description).toEqual([
      'inline text',
      'More details here',
    ]);
  });
});

describe('cycle parser — edges', () => {
  it('parses edge labels', () => {
    const result = parseCycle(`cycle Edge Labels

Node A
  -Process->
Node B`);
    const explicitEdge = result.edges.find(
      (e) => e.sourceIndex === 0 && e.label
    );
    expect(explicitEdge).toBeDefined();
    expect(explicitEdge!.label).toBe('Process');
  });

  it('parses bare -> edge', () => {
    const result = parseCycle(`cycle Bare Edge

Node A
  ->
Node B`);
    expect(result.edges[0].sourceIndex).toBe(0);
    expect(result.edges[0].targetIndex).toBe(1);
    expect(result.edges[0].label).toBeUndefined();
  });

  it('parses edge pipe metadata', () => {
    const result = parseCycle(`cycle Edge Meta

Node A
  -Go-> color: red, width: 6
Node B`);
    const edge = result.edges[0];
    expect(edge.color).toBe('red');
    expect(edge.width).toBe(6);
  });

  it('accumulates edge descriptions', () => {
    const result = parseCycle(`cycle Edge Desc

Node A
  -Process->
    Step one of the process
    Step two follows
Node B`);
    const edge = result.edges[0];
    expect(edge.description).toEqual([
      'Step one of the process',
      'Step two follows',
    ]);
  });

  it('handles mixed: some nodes with edges, some without', () => {
    const result = parseCycle(`cycle Mixed

Node A
  -Go->
Node B
Node C`);
    expect(result.edges).toHaveLength(3);
    // First edge is explicit
    expect(result.edges[0].label).toBe('Go');
    // Other edges are implicit
    expect(result.edges[1].label).toBeUndefined();
    expect(result.edges[2].label).toBeUndefined();
  });

  it('generates implicit edges wrapping last to first', () => {
    const result = parseCycle(`cycle Wrap

A
B
C`);
    expect(result.edges).toHaveLength(3);
    expect(result.edges[2].sourceIndex).toBe(2);
    expect(result.edges[2].targetIndex).toBe(0); // wraps to first
  });
});

describe('cycle parser — directives', () => {
  it('parses counterclockwise', () => {
    const result = parseCycle(`cycle CCW

counterclockwise

A
B
C`);
    expect(result.direction).toBe('counterclockwise');
  });

  // #3458: `direction-*` names layout flow only; the old spelling is not read.
  it('direction-counterclockwise warns, names counterclockwise and draws no step', () => {
    const result = parseCycle(
      'cycle CCW\n\ndirection-counterclockwise\ncircle-nodes\n\nA\nB\nC'
    );
    expect(result.direction).toBe('clockwise');
    expect(result.nodes.map((n) => n.label)).toEqual(['A', 'B', 'C']);
    expect(result.diagnostics.map((d) => d.code)).toEqual([
      'W_UNKNOWN_DIRECTIVE',
    ]);
    expect(result.diagnostics[0]!.message).toContain("'counterclockwise'");
  });

  it('defaults to clockwise', () => {
    const result = parseCycle(`cycle CW

A
B
C`);
    expect(result.direction).toBe('clockwise');
  });
});

describe('cycle parser — explicit target (#2219)', () => {
  const userSource = `cycle a process

T1
  fisrt stage

T2
  second stage

T3
  another state

T4
  now i want to return to T2
  -> T2`;

  it('obeys an explicit target and drops the implicit edge', () => {
    const result = parseCycle(userSource);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.edges).toHaveLength(4);
    expect(result.edges[3]).toMatchObject({ sourceIndex: 3, targetIndex: 1 });
    expect(
      result.edges.some((e) => e.sourceIndex === 3 && e.targetIndex === 0)
    ).toBe(false);
  });

  it('matches the target ignoring case', () => {
    const result = parseCycle(userSource.replace('-> T2', '-> t2'));
    expect(result.edges[3]!.targetIndex).toBe(1);
  });

  it('accepts a target naming the next step with no diagnostic', () => {
    const result = parseCycle(`cycle Target

Observe
  -> Orient
Orient
Decide`);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.edges[0]!.targetIndex).toBe(1);
  });

  it('errors on an unknown target, with its line, and draws no arrow for it', () => {
    const result = parseCycle(`cycle Unknown

A
B
C
  -> T9`);
    // C keeps its ring arrow to A; the bad line adds nothing.
    expect(result.edges).toHaveLength(3);
    expect(result.edges[2]).toMatchObject({ sourceIndex: 2, targetIndex: 0 });
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      line: 6,
      severity: 'error',
      code: 'E_UNDECLARED_TARGET',
      message: 'No step named "T9" is declared, so the arrow is not drawn.',
    });
  });

  it('suggests the nearest step name for a misspelt target', () => {
    const result = parseCycle(`cycle Typo

Plan
Build
Review
  ->
  -Rework-> Plann`);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]!.line).toBe(7);
    expect(result.diagnostics[0]!.message).toContain("Did you mean 'Plan'?");
    expect(result.edges.some((e) => e.back)).toBe(false);
  });

  it('errors on a self target and keeps the ring arrow', () => {
    const result = parseCycle(`cycle Self

A
B
  -> B
C`);
    expect(result.edges[1]).toMatchObject({ sourceIndex: 1, targetIndex: 2 });
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]!.severity).toBe('error');
    expect(result.diagnostics[0]!.line).toBe(5);
    expect(result.diagnostics[0]!.message).toContain('cannot point to itself');
  });

  it('keeps label and same-line metadata with a target', () => {
    const result = parseCycle(`cycle Labelled

Scout
Build
Ship
  -Back to scouting-> Scout color: red, width: 5
Measure`);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.edges[2]).toMatchObject({
      sourceIndex: 2,
      targetIndex: 0,
      label: 'Back to scouting',
      color: 'red',
      width: 5,
    });
  });

  it('a lone line to a non-next step stays a redirect, not a back edge', () => {
    const result = parseCycle(`cycle Redirect

A
B
C
D
  -> B`);
    const fromD = result.edges.filter((e) => e.sourceIndex === 3);
    expect(fromD).toHaveLength(1);
    expect(fromD[0]).toMatchObject({ targetIndex: 1 });
    expect(fromD[0]!.back).toBeUndefined();
  });
});

describe('cycle parser — back edges (#2342)', () => {
  const src = `cycle Release

Plan
Build
Review
  -Approved->
  -Rework-> Plan color: red
Ship`;

  it('keeps the ring arrow and adds a back edge beside it', () => {
    const result = parseCycle(src);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.edges).toHaveLength(5);
    // Ring arrows first, one per step, in step order.
    expect(result.edges.slice(0, 4).map((e) => e.targetIndex)).toEqual([
      1, 2, 3, 0,
    ]);
    expect(result.edges[2]).toMatchObject({ label: 'Approved' });
    expect(result.edges[2]!.back).toBeUndefined();
    expect(result.edges[4]).toMatchObject({
      sourceIndex: 2,
      targetIndex: 0,
      label: 'Rework',
      color: 'red',
      lineNumber: 7,
      back: true,
    });
  });

  it('a bare `->` keeps the ring arrow unlabelled', () => {
    const result = parseCycle(src.replace('-Approved->', '->'));
    expect(result.edges[2]!.label).toBeUndefined();
    expect(result.edges.filter((e) => e.back)).toHaveLength(1);
  });

  it('a line naming the next step styles the ring arrow, not a back edge', () => {
    const result = parseCycle(src.replace('-Approved->', '-Approved-> Ship'));
    expect(result.edges).toHaveLength(5);
    expect(result.edges[2]).toMatchObject({
      targetIndex: 3,
      label: 'Approved',
    });
    expect(result.edges.filter((e) => e.back)).toHaveLength(1);
  });

  it('allows several back edges from one step; the last line per target wins', () => {
    const result = parseCycle(`cycle Several

A
B
C
D
  ->
  -First-> B
  -Again-> A
  -Second-> B`);
    // A is D's next step: "Again" labels the ring arrow.
    expect(result.edges[3]).toMatchObject({ targetIndex: 0, label: 'Again' });
    const back = result.edges.filter((e) => e.back);
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({
      sourceIndex: 3,
      targetIndex: 1,
      label: 'Second',
    });
  });

  it('works on a counterclockwise ring', () => {
    const result = parseCycle(
      src.replace('cycle Release', 'cycle Release\n\ncounterclockwise')
    );
    expect(result.direction).toBe('counterclockwise');
    expect(result.edges.filter((e) => e.back)).toHaveLength(1);
  });
});

describe('cycle parser — errors', () => {
  it('errors on fewer than 2 nodes', () => {
    const result = parseCycle(`cycle Solo

OnlyOne`);
    expect(result.error).toBeTruthy();
    expect(result.error).toContain('at least 2 nodes');
  });

  it('errors on span: 0', () => {
    const result = parseCycle(`cycle Zero Span

Node A span: 0
Node B`);
    const diag = result.diagnostics.find((d) =>
      d.message.includes('span must be a positive number')
    );
    expect(diag).toBeDefined();
  });

  it('errors on span: -1', () => {
    const result = parseCycle(`cycle Neg Span

Node A span: -1
Node B`);
    const diag = result.diagnostics.find((d) =>
      d.message.includes('span must be a positive number')
    );
    expect(diag).toBeDefined();
  });

  it('a flat A -> B is E_FLAT_ARROW, not a step (§1.7)', () => {
    const result = parseCycle(`cycle Arrow Label

A -> B
Node C`);
    expect(result.diagnostics.map((d) => d.code)).toContain('E_FLAT_ARROW');
    expect(result.nodes.map((n) => n.label)).toEqual(['Node C']);
  });
});

describe('cycle parser — comments and blanks', () => {
  it('skips comments and blank lines', () => {
    const result = parseCycle(`cycle Comments

// This is a comment
Node A

// Another comment
Node B`);
    expect(result.nodes).toHaveLength(2);
    expect(result.diagnostics).toHaveLength(0);
  });
});

// ============================================================
// Layout tests
// ============================================================

describe('cycle layout — equidistant', () => {
  it('positions 4 nodes at 90° intervals', () => {
    const parsed = parseCycle(`cycle Four

A
B
C
D`);
    const layout = computeCycleLayout(parsed, { width: 400, height: 400 });
    expect(layout.nodes).toHaveLength(4);

    // All nodes should be equidistant from center
    const distances = layout.nodes.map((n) => {
      const dx = n.x - layout.cx;
      const dy = n.y - layout.cy;
      return Math.sqrt(dx * dx + dy * dy);
    });
    const avgDist = distances.reduce((a, b) => a + b, 0) / distances.length;
    distances.forEach((d) => {
      expect(d).toBeCloseTo(avgDist, 0);
    });

    // First node should be at top (y < cy)
    expect(layout.nodes[0].y).toBeLessThan(layout.cy);
  });

  it('first node is at the top', () => {
    const parsed = parseCycle(`cycle Top

A
B
C`);
    const layout = computeCycleLayout(parsed, { width: 400, height: 400 });
    // First node angle is -π/2 (top)
    expect(layout.nodes[0].angle).toBeCloseTo(-Math.PI / 2);
  });
});

describe('cycle layout — non-equidistant (span)', () => {
  it('span: 3 produces 3x gap between node edges', () => {
    const parsed = parseCycle(`cycle Span

Short span: 1
Long span: 3
Medium span: 1`);
    const layout = computeCycleLayout(parsed, { width: 400, height: 400 });

    // Total span = 5, gaps are distributed proportionally to span.
    // Gap after Short (span 1) : Gap after Long (span 3) = 1 : 3
    // Center-to-center arcs differ from pure span ratio because
    // footprint-based spacing accounts for node sizes at each position.
    // Verify: gap ratio ≈ 1:3 by checking that the span-3 gap is ~3x the span-1 gap.
    const angle0 = layout.nodes[0].angle;
    const angle1 = layout.nodes[1].angle;
    const angle2 = layout.nodes[2].angle;
    // Arc 0→1 (span 1 gap), Arc 1→2 (span 3 gap)
    const arc01 = Math.abs(angle1 - angle0);
    const arc12 = Math.abs(angle2 - angle1);
    // The ratio of gaps is 1:3, but center-to-center arcs include footprints.
    // Still, the span-3 arc should be significantly larger than the span-1 arc.
    expect(arc12).toBeGreaterThan(arc01 * 2);
  });
});

describe('cycle layout — counterclockwise', () => {
  it('reverses angle direction', () => {
    const parsed = parseCycle(`cycle CCW

counterclockwise

A
B
C`);
    const layout = computeCycleLayout(parsed, { width: 400, height: 400 });

    // In counterclockwise, second node should be to the left of first
    // (negative angular progression from top)
    // First node is at top (-π/2). Second should be at -π/2 - 2π/3
    const expectedAngle = -Math.PI / 2 - (2 * Math.PI) / 3;
    expect(layout.nodes[1].angle).toBeCloseTo(expectedAngle, 1);
  });
});

describe('cycle layout — edges', () => {
  it('produces N edge paths for N nodes', () => {
    const parsed = parseCycle(`cycle Edges

A
B
C
D`);
    const layout = computeCycleLayout(parsed);
    expect(layout.edges).toHaveLength(4);
    layout.edges.forEach((e) => {
      expect(e.path).toBeTruthy();
      expect(e.path).toContain('M');
      expect(e.path).toContain('A');
    });
  });
});

// ============================================================
// Router tests
// ============================================================

describe('cycle router', () => {
  it('getRenderCategory returns visualization for cycle', () => {
    expect(getRenderCategory('cycle')).toBe('visualization');
  });
});

// ============================================================
// Renderer tests (jsdom)
// ============================================================

describe('cycle renderer', () => {
  function createContainer(w = 800, h = 600): HTMLDivElement {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: w });
    Object.defineProperty(container, 'clientHeight', { value: h });
    document.body.appendChild(container);
    return container;
  }

  it('creates SVG with correct dimensions', () => {
    const parsed = parseCycle(`cycle Test

A
B
C`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });

    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg!.getAttribute('width')).toBe('800');
    expect(svg!.getAttribute('height')).toBe('600');
  });

  it('renders N nodes as rect elements', () => {
    const parsed = parseCycle(`cycle Nodes

A
B
C
D`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });

    const rects = container.querySelectorAll('.cycle-node rect');
    expect(rects).toHaveLength(4);
  });

  it('renders N edges as path elements', () => {
    const parsed = parseCycle(`cycle Edges

A
B
C`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });

    const paths = container.querySelectorAll('.cycle-edge path');
    expect(paths).toHaveLength(3);
  });

  it('renders arrowhead markers in defs', () => {
    const parsed = parseCycle(`cycle Arrows

A
B`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });

    const markers = container.querySelectorAll('defs marker');
    expect(markers.length).toBeGreaterThan(0);
  });

  it('renders edge labels as text', () => {
    const parsed = parseCycle(`cycle Labels

A
  -Process->
B`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });

    const texts = container.querySelectorAll('.cycle-edge text');
    expect(texts.length).toBeGreaterThan(0);
  });

  it('adds data-line-number attributes to nodes', () => {
    const parsed = parseCycle(`cycle Data

A
B
C`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });

    const nodes = container.querySelectorAll('[data-line-number]');
    expect(nodes.length).toBeGreaterThanOrEqual(3); // at least 3 nodes
  });

  it('renders edge with custom width', () => {
    const parsed = parseCycle(`cycle Width

A
  -> width: 6
B`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });

    const paths = container.querySelectorAll('.cycle-edge path');
    // The explicitly annotated edge should have width 6
    const widths = Array.from(paths).map((p) => p.getAttribute('stroke-width'));
    expect(widths).toContain('6');
  });
});

// ============================================================
// Circle Nodes
// ============================================================

describe('circle-nodes option', () => {
  function createContainer(w = 800, h = 600): HTMLDivElement {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: w });
    Object.defineProperty(container, 'clientHeight', { value: h });
    document.body.appendChild(container);
    return container;
  }

  it('parser recognizes circle-nodes keyword', () => {
    const parsed = parseCycle(`cycle Test
circle-nodes
A
B`);
    expect(parsed.options['circle-nodes']).toBe('true');
  });

  it('layout produces isCircle: true on all nodes', () => {
    const parsed = parseCycle(`cycle Test
circle-nodes
A
B
C`);
    const layout = computeCycleLayout(parsed, { width: 800, height: 600 });
    for (const node of layout.nodes) {
      expect(node.isCircle).toBe(true);
    }
  });

  it('circle nodes have width === height (square bounding box)', () => {
    const parsed = parseCycle(`cycle Test
circle-nodes
Alpha
Beta
Gamma`);
    const layout = computeCycleLayout(parsed, { width: 800, height: 600 });
    for (const node of layout.nodes) {
      expect(node.width).toBe(node.height);
    }
  });

  it('without circle-nodes, nodes have isCircle: false', () => {
    const parsed = parseCycle(`cycle Test
A
B`);
    const layout = computeCycleLayout(parsed, { width: 800, height: 600 });
    for (const node of layout.nodes) {
      expect(node.isCircle).toBe(false);
    }
  });

  it('renders <circle> elements for circle nodes', () => {
    const parsed = parseCycle(`cycle Test
circle-nodes
A color: blue
B color: red`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });
    const circles = container.querySelectorAll('circle');
    // Background rect doesn't count — only node circles
    expect(circles.length).toBe(2);
  });

  it('renders <rect> elements for non-circle nodes', () => {
    const parsed = parseCycle(`cycle Test
A
B`);
    const container = createContainer();
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });
    const circles = container.querySelectorAll('.cycle-node circle');
    expect(circles.length).toBe(0);
    const rects = container.querySelectorAll('.cycle-node rect');
    expect(rects.length).toBe(2);
  });

  it('circle nodes with descriptions have width === height', () => {
    const parsed = parseCycle(`cycle Test
circle-nodes
A
  Some description text
B
  Another description`);
    const layout = computeCycleLayout(parsed, { width: 800, height: 600 });
    for (const node of layout.nodes) {
      expect(node.width).toBe(node.height);
      expect(node.wrappedDesc.length).toBeGreaterThan(0);
    }
  });

  it('edge paths connect properly with circle nodes', () => {
    const parsed = parseCycle(`cycle Test
circle-nodes
A
  -Go->
B
C`);
    const layout = computeCycleLayout(parsed, { width: 800, height: 600 });
    // All edges should produce valid SVG paths
    for (const edge of layout.edges) {
      expect(edge.path).toMatch(/^M .+ A .+$/);
    }
  });
});

// ============================================================
// Centre text, step numbers, arrows meeting node outlines
// ============================================================

describe('cycle — center text and autonumber', () => {
  it('parses `center` with and without quotes', () => {
    expect(parseCycle('cycle T\ncenter PDCA\nA\nB').options['center']).toBe(
      'PDCA'
    );
    expect(
      parseCycle('cycle T\ncenter "Deming wheel"\nA\nB').options.center
    ).toBe('Deming wheel');
  });

  it('keeps a step called "Center" as a step', () => {
    const parsed = parseCycle('cycle T\nCenter\nA');
    expect(parsed.nodes.map((n) => n.label)).toEqual(['Center', 'A']);
    expect(parsed.options['center']).toBeUndefined();
  });

  it('parses autonumber', () => {
    expect(parseCycle('cycle T\nautonumber\nA\nB').options.autonumber).toBe(
      'on'
    );
  });

  function render(src: string): HTMLDivElement {
    const container = document.createElement('div');
    document.body.appendChild(container);
    renderCycle(container, parseCycle(src), nordLight, false, undefined, {
      width: 800,
      height: 600,
    });
    return container;
  }

  it('draws centre text only when given', () => {
    expect(render('cycle T\nA\nB').querySelector('.cycle-center')).toBeNull();
    const c = render('cycle T\ncenter PDCA\nA\nB');
    expect(c.querySelector('.cycle-center')!.textContent).toBe('PDCA');
  });

  it('draws one numbered badge per step when autonumber is on', () => {
    expect(
      render('cycle T\nA\nB').querySelector('.cycle-step-numbers')
    ).toBeNull();
    const c = render('cycle T\nautonumber\nA\nB\nC');
    const nums = [...c.querySelectorAll('.cycle-step-numbers text')].map(
      (t) => t.textContent
    );
    expect(nums).toEqual(['1', '2', '3']);
  });
});

describe('cycle layout — arrows touch the target outline', () => {
  // Distance from (px,py) to the outline of an axis-aligned rect (rounding
  // ignored: at most a couple of pixels at the corners).
  function outlineDistance(
    n: { x: number; y: number; width: number; height: number },
    px: number,
    py: number
  ): number {
    const dx = Math.abs(px - n.x) - n.width / 2;
    const dy = Math.abs(py - n.y) - n.height / 2;
    return Math.abs(Math.max(dx, dy));
  }

  for (const dirLine of ['', 'counterclockwise\n']) {
    it(`arrow tip lands on the node edge (${dirLine ? 'ccw' : 'cw'})`, () => {
      const parsed = parseCycle(`cycle T
${dirLine}Plan
  -Define scope-> width: 6
Do
  Execute the plan with a lot of detail that wraps over several lines
Check
Act
  Standardise
Observe
Orient
Decide`);
      const layout = computeCycleLayout(parsed, { width: 900, height: 700 });
      const dir = parsed.direction === 'clockwise' ? 1 : -1;
      parsed.edges.forEach((edge, i) => {
        const m = layout.edges[i]!.path.match(
          /A [\d.]+ [\d.]+ 0 \d \d ([-\d.e]+) ([-\d.e]+)$/
        )!;
        const ex = Number(m[1]);
        const ey = Number(m[2]);
        const stroke = Math.max(edge.width ?? 3, 2);
        const arrowLen = (8 + 6 * Math.sqrt(stroke)) * 0.9;
        const a =
          Math.atan2(ey - layout.cy, ex - layout.cx) +
          (dir * arrowLen) / layout.radius;
        const tipX = layout.cx + layout.radius * Math.cos(a);
        const tipY = layout.cy + layout.radius * Math.sin(a);
        const tgt = layout.nodes[edge.targetIndex]!;
        expect(outlineDistance(tgt, tipX, tipY)).toBeLessThan(2.5);
      });
    });
  }
});

describe('cycle layout — explicit targets (#2219)', () => {
  const src = `cycle a process

T1
  fisrt stage

T2
  second stage

T3
  another state

T4
  now i want to return to T2
  -> T2`;

  // Endpoint of a path's last command ("... x y").
  function pathEnd(path: string): [number, number] {
    const nums = path.trim().split(/[\s,]+/);
    return [Number(nums[nums.length - 2]), Number(nums[nums.length - 1])];
  }
  function nearOutline(
    n: { x: number; y: number; width: number; height: number },
    px: number,
    py: number,
    slack: number
  ): boolean {
    return (
      Math.abs(px - n.x) <= n.width / 2 + slack &&
      Math.abs(py - n.y) <= n.height / 2 + slack
    );
  }

  for (const dirLine of ['', 'counterclockwise\n']) {
    const label = dirLine ? 'ccw' : 'cw';
    it(`draws a chord from T4 ending at T2 and no T4→T1 path (${label})`, () => {
      const parsed = parseCycle(src.replace('\n\nT1', `\n${dirLine}\nT1`));
      expect(parsed.direction).toBe(dirLine ? 'counterclockwise' : 'clockwise');
      const layout = computeCycleLayout(parsed, { width: 900, height: 700 });
      expect(
        layout.edges.some((e) => e.sourceIndex === 3 && e.targetIndex === 0)
      ).toBe(false);
      const chord = layout.edges.find(
        (e) => e.sourceIndex === 3 && e.targetIndex === 1
      )!;
      expect(chord.path).toMatch(/^M [-\d.e]+ [-\d.e]+ Q /);
      // Starts at T4's centre, ends one arrowhead short of T2's outline.
      const t4 = layout.nodes[3]!;
      const t2 = layout.nodes[1]!;
      expect(chord.path.startsWith(`M ${t4.x} ${t4.y}`)).toBe(true);
      const [ex, ey] = pathEnd(chord.path);
      const arrowLen = (8 + 6 * Math.sqrt(3)) * 0.9;
      expect(nearOutline(t2, ex, ey, arrowLen + 1)).toBe(true);
      expect(nearOutline(t2, ex, ey, 0)).toBe(false);
      // The chord clears the steps it passes (T1 and T3): sample the curve.
      const [x0, y0, qx, qy, x2, y2] = chord.path
        .replace(/[MQ]/g, ' ')
        .trim()
        .split(/\s+/)
        .map(Number) as [number, number, number, number, number, number];
      for (let k = 0; k <= 40; k++) {
        const t = k / 40;
        const u = 1 - t;
        const px = u * u * x0 + 2 * u * t * qx + t * t * x2;
        const py = u * u * y0 + 2 * u * t * qy + t * t * y2;
        for (const i of [0, 2])
          expect(nearOutline(layout.nodes[i]!, px, py, 5)).toBe(false);
      }
    });
  }

  it('draws an edge to the previous step as an inner arc', () => {
    const parsed = parseCycle(`cycle Back

Draft
Edit
Review
  -Rework-> Edit
Publish`);
    const layout = computeCycleLayout(parsed, { width: 800, height: 600 });
    const back = layout.edges.find(
      (e) => e.sourceIndex === 2 && e.targetIndex === 1
    )!;
    const fwd = layout.edges.find(
      (e) => e.sourceIndex === 1 && e.targetIndex === 2
    )!;
    const arcRadius = (p: string) => Number(p.match(/ A ([\d.]+) /)![1]);
    expect(arcRadius(fwd.path)).toBeCloseTo(layout.radius, 5);
    expect(arcRadius(back.path)).toBeLessThan(layout.radius - 5);
    // The label sits inside the ring.
    const d = Math.hypot(back.labelX - layout.cx, back.labelY - layout.cy);
    expect(d).toBeLessThan(layout.radius);
    expect(
      layout.edges.some((e) => e.sourceIndex === 2 && e.targetIndex === 3)
    ).toBe(false);
  });

  it('renders the chord with the edge data attributes and its label', () => {
    const parsed = parseCycle(`cycle Labelled

Scout
Build
Ship
  -Back to scouting-> Scout
Measure`);
    const container = document.createElement('div');
    document.body.appendChild(container);
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });
    const edges = [
      ...container.querySelectorAll('g.cycle-edge[data-from="2"]'),
    ];
    const pathG = edges.find((g) => g.querySelector('path'))!;
    expect(pathG.getAttribute('data-to')).toBe('0');
    expect(pathG.getAttribute('data-line-number')).toBe('6');
    expect(pathG.querySelector('path')!.getAttribute('d')).toContain(' Q ');
    expect(
      container.querySelector('g.cycle-edge[data-from="2"][data-to="3"]')
    ).toBeNull();
    const labelG = container.querySelector(
      'g.cycle-edge-labels g.cycle-edge[data-line-number="6"]'
    )!;
    expect(labelG.textContent).toContain('Back to scouting');
  });
});

describe('cycle layout and render — back edges (#2342)', () => {
  // Sample a quadratic "M x0 y0 Q qx qy x2 y2" path.
  function sampleQuad(path: string, n = 40): Array<[number, number]> {
    const [x0, y0, qx, qy, x2, y2] = path
      .replace(/[MQ]/g, ' ')
      .trim()
      .split(/\s+/)
      .map(Number) as [number, number, number, number, number, number];
    const pts: Array<[number, number]> = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      pts.push([
        u * u * x0 + 2 * u * t * qx + t * t * x2,
        u * u * y0 + 2 * u * t * qy + t * t * y2,
      ]);
    }
    return pts;
  }
  const inBox = (
    n: { x: number; y: number; width: number; height: number },
    px: number,
    py: number,
    slack: number
  ) =>
    Math.abs(px - n.x) <= n.width / 2 + slack &&
    Math.abs(py - n.y) <= n.height / 2 + slack;

  const variants: Array<[string, string]> = [
    ['plain', ''],
    ['ccw', 'counterclockwise\n'],
    ['circle-nodes', 'circle-nodes\n'],
    ['all', 'counterclockwise\ncircle-nodes\nautonumber\n'],
  ];
  for (const [name, directives] of variants) {
    it(`draws a chord that clears the other steps and the centre text (${name})`, () => {
      const parsed = parseCycle(`cycle Six

center Continuous delivery
${directives}
Intake
Design
Build
Test
Release
  ->
  -Rollback-> Design color: red
Learn`);
      expect(parsed.diagnostics).toHaveLength(0);
      const layout = computeCycleLayout(parsed, { width: 900, height: 700 });
      // Six ring arrows plus the back edge.
      expect(layout.edges).toHaveLength(7);
      const ring = layout.edges.find(
        (e) => e.sourceIndex === 4 && e.targetIndex === 5
      );
      expect(ring).toBeDefined();
      const back = layout.edges[6]!;
      expect(back).toMatchObject({ sourceIndex: 4, targetIndex: 1 });
      expect(back.path).toMatch(/^M [-\d.e]+ [-\d.e]+ Q /);
      for (const [px, py] of sampleQuad(back.path))
        for (const i of [0, 2, 3, 5])
          expect(inBox(layout.nodes[i]!, px, py, 2)).toBe(false);
      // The label clears every step that is not an endpoint.
      for (const i of [0, 2, 3, 5]) {
        const n = layout.nodes[i]!;
        expect(inBox(n, back.labelX, back.labelY, 0)).toBe(false);
      }
      // The label's centre is clear of the centre text's middle.
      const dCentre = Math.hypot(
        back.labelX - layout.cx,
        back.labelY - layout.cy
      );
      expect(dCentre).toBeGreaterThan(20);
    });
  }

  it('renders a back edge dashed and the ring arrow solid', () => {
    const parsed = parseCycle(`cycle Release

center SHIP
Plan
Build
Review
  -Approved->
  -Rework-> Plan
Ship`);
    const container = document.createElement('div');
    document.body.appendChild(container);
    renderCycle(container, parsed, nordLight, false, undefined, {
      width: 800,
      height: 600,
    });
    const back = container.querySelector(
      'g.cycle-edge.cycle-back-edge[data-from="2"][data-to="0"]'
    )!;
    expect(back).not.toBeNull();
    expect(back.getAttribute('data-line-number')).toBe('8');
    expect(
      back.querySelector('path')!.getAttribute('stroke-dasharray')
    ).toBeTruthy();
    const ring = container.querySelector(
      'g.cycle-edge[data-from="2"][data-to="3"]'
    )!;
    expect(ring).not.toBeNull();
    expect(ring.classList.contains('cycle-back-edge')).toBe(false);
    expect(
      ring.querySelector('path')!.getAttribute('stroke-dasharray')
    ).toBeNull();
    const labels = container.querySelector('g.cycle-edge-labels')!.textContent;
    expect(labels).toContain('Rework');
    expect(labels).toContain('Approved');
  });

  it('draws a back edge to the previous step as an inner arc beside the ring arc', () => {
    const parsed = parseCycle(`cycle Prev

Draft
Edit
  ->
Review
  ->
  -Rework-> Edit
Publish`);
    const layout = computeCycleLayout(parsed, { width: 800, height: 600 });
    const arcRadius = (p: string) => Number(p.match(/ A ([\d.]+) /)![1]);
    const fwd = layout.edges.find(
      (e) => e.sourceIndex === 1 && e.targetIndex === 2
    )!;
    const next = layout.edges.find(
      (e) => e.sourceIndex === 2 && e.targetIndex === 3
    )!;
    const back = layout.edges.find(
      (e) => e.sourceIndex === 2 && e.targetIndex === 1
    )!;
    expect(arcRadius(fwd.path)).toBeCloseTo(layout.radius, 5);
    expect(arcRadius(next.path)).toBeCloseTo(layout.radius, 5);
    expect(arcRadius(back.path)).toBeLessThan(layout.radius - 5);
  });
});

describe('cycle — the drawn body stays on the canvas (#2429)', () => {
  // Stand-ins for the pressure files cycle-pressure-04-normal-span-weights and
  // the span-extremes file: uneven spans, a title, a tag legend and step
  // numbers, the mix that ran the ring off the bottom.
  const SPAN_WEIGHTS = `cycle Sprint
subtitle Two weeks
autonumber

tag Kind as k
  plan blue
  work green

Plan span: 1, k: plan
Build span: 3, k: work
Review span: 1
Retro span: 1.5`;
  const SPAN_EXTREMES = `cycle Extremes
autonumber

tag Kind as k
  a red

A span: 0.1
  -Go->
B span: 10
  -Go on->
C span: 0.1
D span: 5`;
  const variants: Record<string, string> = {
    'span weights': SPAN_WEIGHTS,
    'span weights, counterclockwise': SPAN_WEIGHTS.replace(
      'autonumber',
      'autonumber\ncounterclockwise'
    ),
    'span weights, circle nodes': SPAN_WEIGHTS.replace(
      'autonumber',
      'autonumber\ncircle-nodes'
    ),
    'span extremes': SPAN_EXTREMES,
    'span extremes, untitled': SPAN_EXTREMES.replace('cycle Extremes', 'cycle'),
    'two steps, uneven': `cycle Two\nautonumber\n\nA span: 5\nB`,
  };
  const sizes: Array<[number, number]> = [
    [800, 600],
    [1200, 500],
    [600, 450],
    [500, 700],
  ];

  for (const [name, src] of Object.entries(variants)) {
    for (const [w, h] of sizes) {
      for (const exported of [true, false]) {
        it(`${name} at ${w}x${h}${exported ? ' (export)' : ''}`, async () => {
          const { overflowingElements } =
            await import('./helpers/cycle-extent');
          const parsed = parseCycle(src);
          const container = document.createElement('div');
          Object.defineProperty(container, 'clientWidth', { value: w });
          Object.defineProperty(container, 'clientHeight', { value: h });
          document.body.appendChild(container);
          renderCycle(
            container,
            parsed,
            nordLight,
            false,
            undefined,
            exported ? { width: w, height: h } : undefined
          );
          const svg = container.querySelector('svg')!;
          const [, , vw, vh] = (svg.getAttribute('viewBox') ?? '')
            .split(/\s+/)
            .map(Number);
          expect(overflowingElements(svg, vw!, vh!)).toEqual([]);
          container.remove();
        });
      }
    }
  }
});
