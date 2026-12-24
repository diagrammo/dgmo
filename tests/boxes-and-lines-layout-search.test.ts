import { describe, it, expect, vi, afterEach } from 'vitest';
import dagre from '@dagrejs/dagre';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { collapseBoxesAndLines } from '../src/boxes-and-lines/collapse';
import {
  layoutBoxesAndLines,
  type BLLayoutResult,
} from '../src/boxes-and-lines/layout';
import {
  layoutBoxesAndLinesSearch,
  countSplineCrossings,
  countEdgeOverlaps,
  countEdgeNodePierces,
  countGroupOverlaps,
  countForeignGroupCrossings,
  type BLSearchConfig,
} from '../src/boxes-and-lines/layout-search';

// A small dense fixture (K-ish connectivity + a back-edge) — enough edges that
// the seed search has real choices to rank, so determinism is meaningful.
const DENSE = [
  'boxes-and-lines',
  'A -> B',
  'A -> C',
  'B -> D',
  'C -> D',
  'A -> D',
  'B -> C',
  'D -> A',
].join('\n');

const LABELED = [
  'boxes-and-lines',
  'API -queries the primary replica for reads-> DB',
  'API -writes through the cache invalidation path-> Cache',
  'Cache -evicts stale entries back to-> DB',
  'Worker -drains the outbox table into-> DB',
  'API -enqueues background jobs onto-> Worker',
].join('\n');

/** Geometry fingerprint — node positions + edge waypoints only. */
function geom(layout: BLLayoutResult): string {
  return JSON.stringify({
    nodes: layout.nodes.map((n) => [n.label, n.x, n.y, n.width, n.height]),
    edges: layout.edges.map((e) => [e.source, e.target, e.points]),
  });
}

/** Minimal synthetic layout for exercising countSplineCrossings directly. */
function syntheticLayout(
  nodes: { label: string; x: number; y: number }[],
  edges: {
    source: string;
    target: string;
    points: { x: number; y: number }[];
  }[]
): BLLayoutResult {
  return {
    nodes: nodes.map((n) => ({ ...n, width: 40, height: 24 })),
    edges: edges.map((e, i) => ({
      source: e.source,
      target: e.target,
      bidirectional: false,
      lineNumber: i + 1,
      points: e.points,
      yOffset: 0,
      parallelCount: 1,
      metadata: {},
    })),
    groups: [],
    width: 400,
    height: 400,
  };
}

describe('boxes-and-lines layout search', () => {
  it('is deterministic — two searches over the same input produce identical geometry', async () => {
    const a = await layoutBoxesAndLinesSearch(parseBoxesAndLines(DENSE));
    const b = await layoutBoxesAndLinesSearch(parseBoxesAndLines(DENSE));
    expect(geom(a)).toBe(geom(b));
  });

  it('reports the top-ranked candidate configs via onTopConfigs', async () => {
    let top: BLSearchConfig[] = [];
    await layoutBoxesAndLinesSearch(parseBoxesAndLines(DENSE), undefined, {
      onTopConfigs: (cfgs) => {
        top = cfgs;
      },
    });
    expect(top.length).toBeGreaterThan(0);
    // Default refineK is 6; escalation may add up to ESCALATE_REFINE more.
    expect(top.length).toBeLessThanOrEqual(16);
    for (const cfg of top) {
      expect(typeof cfg.ranker).toBe('string');
      expect(cfg.nodesep).toBeGreaterThan(0);
      expect(cfg.ranksep).toBeGreaterThan(0);
    }
  });

  it('restricting the pool to reported configs yields a complete, deterministic layout', async () => {
    const parsed = parseBoxesAndLines(LABELED);
    let top: BLSearchConfig[] = [];
    await layoutBoxesAndLinesSearch(parsed, undefined, {
      onTopConfigs: (cfgs) => {
        top = cfgs;
      },
    });
    expect(top.length).toBeGreaterThan(0);

    // The label-reserving relayout path: same configs, reservation on.
    const relaidA = await layoutBoxesAndLinesSearch(parsed, undefined, {
      configs: top,
      reserveEdgeLabels: true,
    });
    const relaidB = await layoutBoxesAndLinesSearch(parsed, undefined, {
      configs: top,
      reserveEdgeLabels: true,
    });
    expect(geom(relaidA)).toBe(geom(relaidB));
    // Every node/edge survives the restricted-pool relayout.
    expect(relaidA.nodes.map((n) => n.label).sort()).toEqual(
      parsed.nodes.map((n) => n.label).sort()
    );
    expect(relaidA.edges).toHaveLength(parsed.edges.length);
  });

  it('full layout pipeline (with the edge-label relayout escalation) is deterministic', async () => {
    const a = await layoutBoxesAndLines(parseBoxesAndLines(LABELED));
    const b = await layoutBoxesAndLines(parseBoxesAndLines(LABELED));
    expect(geom(a)).toBe(geom(b));
  });
});

describe('countSplineCrossings', () => {
  it('counts an X-crossing between two unrelated edges', () => {
    const layout = syntheticLayout(
      [
        { label: 'A', x: 0, y: 50 },
        { label: 'B', x: 200, y: 150 },
        { label: 'C', x: 0, y: 150 },
        { label: 'D', x: 200, y: 50 },
      ],
      [
        {
          source: 'A',
          target: 'B',
          points: [
            { x: 30, y: 50 },
            { x: 170, y: 150 },
          ],
        },
        {
          source: 'C',
          target: 'D',
          points: [
            { x: 30, y: 150 },
            { x: 170, y: 50 },
          ],
        },
      ]
    );
    expect(countSplineCrossings(layout)).toBe(1);
  });

  it('returns 0 for bbox-disjoint edges (AABB pair reject cannot change counts)', () => {
    const layout = syntheticLayout(
      [
        { label: 'A', x: 0, y: 0 },
        { label: 'B', x: 200, y: 0 },
        { label: 'C', x: 0, y: 500 },
        { label: 'D', x: 200, y: 500 },
      ],
      [
        {
          source: 'A',
          target: 'B',
          points: [
            { x: 30, y: 0 },
            { x: 170, y: 0 },
          ],
        },
        {
          source: 'C',
          target: 'D',
          points: [
            { x: 30, y: 500 },
            { x: 170, y: 500 },
          ],
        },
      ]
    );
    expect(countSplineCrossings(layout)).toBe(0);
  });

  it('matches counts on real search output regardless of the floor early-out', async () => {
    const layout = await layoutBoxesAndLinesSearch(parseBoxesAndLines(DENSE));
    const exact = countSplineCrossings(layout);
    expect(countSplineCrossings(layout, Infinity)).toBe(exact);
    // A floor at/above the exact count must not alter the result.
    expect(countSplineCrossings(layout, exact)).toBe(exact);
  });
});

describe('boxes-and-lines collapse-all layout', () => {
  // Two groups plus a couple of bare nodes and cross-group edges. When BOTH
  // groups collapse, `parsed.groups` is empty — which used to make the flat
  // `layeredCandidates` generator kick in, drop the `__group_*` boxes and their
  // incident edges, then win on badness. Every collapsed group must still
  // materialise as a box and keep its cross-group edges.
  const GROUPED = [
    'boxes-and-lines',
    '[Frontend]',
    '  Web',
    '  Mobile',
    '[Backend]',
    '  API',
    '  DB',
    'Web -> API',
    'Mobile -> API',
    'API -> DB',
    'Gateway -> API',
    'Web -> Gateway',
    'Gateway',
  ].join('\n');

  it('materialises every collapsed group as a box and keeps cross-group edges', async () => {
    const parsed = parseBoxesAndLines(GROUPED);
    const all = new Set(parsed.groups.map((g) => g.label));
    const col = collapseBoxesAndLines(parsed, all);
    const layout = await layoutBoxesAndLines(col.parsed, {
      collapsedChildCounts: col.collapsedChildCounts,
      originalGroups: col.originalGroups,
    });

    const collapsed = layout.groups.filter((g) => g.collapsed);
    expect(collapsed.map((g) => g.label).sort()).toEqual([
      'Backend',
      'Frontend',
    ]);
    // Both collapsed boxes carry their direct child count.
    for (const g of collapsed) expect(g.childCount).toBe(2);

    // An edge from the bare Gateway node INTO a collapsed group survives,
    // rerouted to the group placeholder — nothing is silently dropped.
    const toBackend = layout.edges.some(
      (e) => e.target === '__group_Backend' || e.source === '__group_Backend'
    );
    expect(toBackend).toBe(true);
    // The bare node is still present.
    expect(layout.nodes.some((n) => n.label === 'Gateway')).toBe(true);
  });
});

/**
 * The reported OAuth flow, reduced to what makes dagre choke: three groups,
 * long edge labels, `direction-lr`. Reserving a virtual label node per edge is
 * what turns it degenerate — laid out plain it is fine.
 */
const OAUTH_RESERVE_CHOKER = `boxes-and-lines OAuth 2.0 Authorization Code with PKCE
direction-lr

tag Role as r
  Client blue
  Service green
  Data purple

[Client Environment]
  User r: Client, description: Resource owner
  Client Application r: Client, description: Web, mobile, or desktop application

[Authorization System]
  Authorization Server r: Service, description: Authenticates users and issues tokens
  Login and Consent UI r: Service, description: Collects credentials and authorization consent
  User Directory r: Data, description: User identities, credentials, and grants
  Signing Keys r: Data, description: Private signing keys and published public keys

[Protected APIs]
  Resource Server r: Service, description: API that accepts access tokens

User -1. Starts sign-in-> Client Application
Client Application -2. Authorization request + PKCE challenge-> Authorization Server
Authorization Server -3. Login and consent-> Login and Consent UI
Login and Consent UI -4. Authenticates user-> User
Login and Consent UI -Checks identity and grants-> User Directory
Authorization Server -5. Authorization code via redirect-> Client Application
Client Application -6. Code + PKCE verifier-> Authorization Server
Authorization Server -Signs tokens with-> Signing Keys
Authorization Server -7. Access, ID, and refresh tokens-> Client Application
Client Application -8. API request + bearer token-> Resource Server
Resource Server -Fetches JWKS-> Authorization Server
Resource Server -9. Protected resource-> Client Application
Client Application -10. Displays result-> User
`;

describe('the search returns a layout rather than throwing', () => {
  /**
   * 🔴 Regression: dagre's `Not possible to find intersection inside of the
   * rectangle` used to escape the search, so a diagram rendered as an exception.
   *
   * The escape route was the last-resort placement taken when EVERY candidate
   * chokes — the one `place` call that was not wrapped. It is reachable only
   * through the label-reserving relayout, and in the wild only on a busy
   * machine: the first search's wall-clock budget truncates its pool, the
   * layout it settles for leaves a label unresolved, and that is what calls the
   * relayout at all. Loaded, it reproduced 3 of 3 runs on an 8-core Linux box;
   * idle, 0 of 5.
   *
   * `configs: []` is the deterministic form of the same state — an explicitly
   * empty candidate pool lands on the fallback directly, with no dependence on
   * how busy this machine is. That matters more than mimicking the original
   * route: a wall-clock reproduction would measure the machine.
   *
   * The choke itself is stubbed, for the same reason (#2871). Through dagre
   * 3.1.1 this fixture choked for real: dagre's ordering paired one
   * parallel-edge dummy with two others and dropped the first from the rank, so
   * it kept a stale order and an edge ended at a box's own centre. 3.1.2 pairs
   * each dummy once, and the fixture lays out reserved. So the reserved
   * placement is made to throw the error it used to, and the unreserved retry
   * runs dagre unchanged.
   */
  it('falls back when label reservation chokes every candidate', async () => {
    const parsed = parseBoxesAndLines(OAUTH_RESERVE_CHOKER);

    const realLayout = dagre.layout;
    const spy = vi.spyOn(dagre, 'layout').mockImplementation((g, opts) => {
      const reserved = g
        .edges()
        .some((e) => ((g.edge(e) as { width?: number }).width ?? 0) > 0);
      if (reserved)
        throw new Error(
          'Not possible to find intersection inside of the rectangle'
        );
      return realLayout(g, opts);
    });
    const layout = await layoutBoxesAndLinesSearch(parsed, undefined, {
      reserveEdgeLabels: true,
      configs: [],
    });
    spy.mockRestore();

    // A real layout, not an empty shell: every node placed, every edge routed.
    expect(layout.nodes).toHaveLength(parsed.nodes.length);
    expect(layout.edges).toHaveLength(parsed.edges.length);
    for (const n of layout.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }

    // Dropping the reservation is what saves it, so the fallback must land on
    // the unreserved geometry — if this ever diverges, the retry stopped being
    // the thing under test.
    const unreserved = await layoutBoxesAndLinesSearch(parsed, undefined, {
      configs: [],
    });
    expect(geom(layout)).toBe(geom(unreserved));
  });

  it('still reserves label space when the candidates can take it', async () => {
    // The guard must not have turned reservation into a no-op everywhere: on a
    // graph dagre lays out happily, reserving space still changes the geometry.
    const parsed = parseBoxesAndLines(LABELED);

    const reserved = await layoutBoxesAndLinesSearch(parsed, undefined, {
      reserveEdgeLabels: true,
    });
    const plain = await layoutBoxesAndLinesSearch(parsed, undefined, {});
    expect(geom(reserved)).not.toBe(geom(plain));
  });
});

/**
 * The terminal case: the fallback itself cannot be placed, so there is no
 * layout to return either way. #644 is about what happens THEN — the search
 * used to let the placement engine's own geometry error out unchanged, and an
 * uncaught throw is attributed by vitest to whichever test was running, which
 * is why a red full suite indicted a different, passing test on every run.
 *
 * Every placement is forced to throw, which is the deterministic form of the
 * same state and the same device as the `configs: []` test above: a wall-clock
 * reproduction would measure the machine rather than the code. `configs: []`
 * empties the candidate pool, so the fallback is the only placement attempted
 * and the stub stands in for nothing else.
 */
describe('when no arrangement can be laid out at all', () => {
  const GEOMETRY_THROW =
    'Not possible to find intersection inside of the rectangle';

  const everyPlacementThrows = (): void => {
    vi.spyOn(dagre, 'layout').mockImplementation(() => {
      throw new Error(GEOMETRY_THROW);
    });
  };

  const failureOf = async (
    opts: Parameters<typeof layoutBoxesAndLinesSearch>[2]
  ): Promise<Error> => {
    const parsed = parseBoxesAndLines(OAUTH_RESERVE_CHOKER);
    const caught = await layoutBoxesAndLinesSearch(
      parsed,
      undefined,
      opts
    ).then(
      () => null,
      (e: unknown) => e
    );
    expect(caught).toBeInstanceOf(Error);
    return caught as Error;
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names the diagram and the configuration it gave up on', async () => {
    everyPlacementThrows();
    // No reservation — the common path, and the one that was never wrapped.
    const err = await failureOf({ configs: [] });

    expect(err.message).toContain('OAuth 2.0 Authorization Code with PKCE');
    expect(err.message).toContain('7 boxes, 13 lines, 3 groups');
    expect(err.message).toContain('ranker network-simplex');
    // 🔴 The defect itself: the engine's bare geometry wording escaping as the
    // error a user reads. It says nothing about which diagram, and reads as if
    // the diagram were malformed when it is not.
    expect(err.message).not.toContain(GEOMETRY_THROW);
    // Dropped from the message, kept for whoever is debugging.
    expect((err.cause as Error).message).toBe(GEOMETRY_THROW);
  });

  it('says so when dropping the reserved label space did not help either', async () => {
    everyPlacementThrows();
    const err = await failureOf({ configs: [], reserveEdgeLabels: true });

    expect(err.message).toContain('OAuth 2.0 Authorization Code with PKCE');
    // The retry ran and is reported, so the message distinguishes "could not be
    // placed" from "could not be placed even after giving up label space".
    expect(err.message).toContain('retried without reserved label space');
    expect(err.message).not.toContain(GEOMETRY_THROW);
    expect((err.cause as Error).message).toBe(GEOMETRY_THROW);
  });

  it('describes an untitled diagram by its shape', async () => {
    everyPlacementThrows();
    const parsed = parseBoxesAndLines(DENSE);
    const caught = await layoutBoxesAndLinesSearch(parsed, undefined, {
      configs: [],
    }).then(
      () => null,
      (e: unknown) => e
    );

    expect((caught as Error).message).toContain(
      'untitled boxes-and-lines diagram'
    );
    expect((caught as Error).message).toContain('4 boxes, 7 lines');
  });
});

describe('seed search stops once a base config is already perfect (#981)', () => {
  const placements = async (src: string): Promise<number> => {
    let n = 0;
    await layoutBoxesAndLinesSearch(parseBoxesAndLines(src), undefined, {
      onProgress: (_d, _t, phase) => {
        if (phase === 'Optimizing layout') n++;
      },
    });
    return n;
  };

  it('a chain with nothing to untangle places only the 9 ranker × spacing configs', async () => {
    const chain = ['boxes-and-lines', 'A -> B', 'B -> C', 'C -> D'].join('\n');
    expect(await placements(chain)).toBe(9);
  });

  it('a graph no base config lays out cleanly still gets its seed-shuffles', async () => {
    const k5 = [
      'boxes-and-lines',
      ...['A', 'B', 'C', 'D', 'E'].flatMap((a, i, all) =>
        all.slice(i + 1).map((b) => `${a} -> ${b}`)
      ),
    ].join('\n');
    expect(await placements(k5)).toBeGreaterThan(9);
  });
});

// Sifting (#1135): a local pass after the search. This graph is one the seed
// search leaves at 7 badness and sifting a box or a line's bend takes to 5
// (dagre 3.1.5). The graph before it was left at 5 by the search on 3.1.5,
// with no single move lower, so it no longer reached the pass (#3372); the one
// before that went the same way on 3.1.4 (#2871).
const SIFTABLE = [
  'boxes-and-lines',
  'A -> H',
  'B -> H',
  'G -> I',
  'D -> H',
  'D -> E',
  'B -> E',
  'A -> G',
  'D -> F',
  'B -> G',
  'B -> F',
  'B -> C',
  'F -> G',
  'D -> G',
  'E -> H',
].join('\n');

/** The search's own total: true crossings + overlap runs + pierces + group overlaps. */
const totalBadness = (lay: BLLayoutResult): number =>
  countSplineCrossings(lay) +
  countEdgeOverlaps(lay) +
  countEdgeNodePierces(lay) +
  countGroupOverlaps(lay);

describe('layoutBoxesAndLinesSearch — sifting pass (#1135)', () => {
  it('lowers total badness below what the search alone finds', async () => {
    const parsed = parseBoxesAndLines(SIFTABLE);
    const off = await layoutBoxesAndLinesSearch(parsed, undefined, {
      sift: false,
    });
    const on = await layoutBoxesAndLinesSearch(parsed);
    expect(totalBadness(off)).toBeGreaterThan(0);
    expect(totalBadness(on)).toBeLessThan(totalBadness(off));
  });

  // A hang guard, not a speed check: two full sifts take ~2s on the Mac but
  // ran past the 30s file default under a loaded release gate on anchor
  // (2026-10-08, the gate-load failures issue diagrammo/diagrammo#1163).
  const SIFT_HANG_GUARD_MS = 120_000;
  it(
    'is deterministic — the same diagram sifts to the same geometry',
    async () => {
      const a = await layoutBoxesAndLinesSearch(parseBoxesAndLines(SIFTABLE));
      const b = await layoutBoxesAndLinesSearch(parseBoxesAndLines(SIFTABLE));
      expect(geom(a)).toBe(geom(b));
    },
    SIFT_HANG_GUARD_MS
  );

  it('never reports progress past its total while sifting', async () => {
    let over = 0;
    let sifted = false;
    await layoutBoxesAndLinesSearch(parseBoxesAndLines(SIFTABLE), undefined, {
      onProgress: (done, total, phase) => {
        if (done > total) over++;
        if (phase === 'Sifting layout') sifted = true;
      },
    });
    expect(sifted).toBe(true);
    expect(over).toBe(0);
  });

  it('never raises badness on the dense fixture', async () => {
    const parsed = parseBoxesAndLines(DENSE);
    const off = await layoutBoxesAndLinesSearch(parsed, undefined, {
      sift: false,
    });
    const on = await layoutBoxesAndLinesSearch(parsed);
    expect(totalBadness(on)).toBeLessThanOrEqual(totalBadness(off));
  });
});

// Foreign-group pass-throughs (#1241): an arrow drawn through a group that holds
// neither of its endpoints.
describe('countForeignGroupCrossings', () => {
  // Groups A (x 0..200) and B (x 300..500), both y 0..200; a1 is in A.
  const groupBox = (label: string, x: number) => ({
    label,
    lineNumber: 0,
    x,
    y: 100,
    width: 200,
    height: 200,
    collapsed: false,
  });
  const group = (label: string, children: string[], parentGroup?: string) => ({
    label,
    children,
    lineNumber: 0,
    metadata: {},
    ...(parentGroup !== undefined && { parentGroup }),
  });
  const twoGroups = (
    edges: Parameters<typeof syntheticLayout>[1]
  ): BLLayoutResult => ({
    ...syntheticLayout(
      [
        { label: 'a1', x: 100, y: 100 },
        { label: 'c', x: 700, y: 100 },
        { label: 'p', x: 400, y: -300 },
        { label: 'q', x: 400, y: 400 },
      ],
      edges
    ),
    groups: [groupBox('A', 100), groupBox('B', 400)],
  });
  const GROUPS = [group('A', ['a1']), group('B', [])];

  // a1 -> c leaves its own group A downward and goes round B: legitimate.
  const exitOwnGroup = {
    source: 'a1',
    target: 'c',
    points: [
      { x: 100, y: 112 },
      { x: 100, y: 250 },
      { x: 700, y: 250 },
      { x: 700, y: 112 },
    ],
  };
  // p -> q runs straight down through B, which holds neither: foreign.
  const throughB = {
    source: 'p',
    target: 'q',
    points: [
      { x: 400, y: -288 },
      { x: 400, y: 388 },
    ],
  };

  it('counts the pass through a foreign group and not the exit from its own', () => {
    expect(
      countForeignGroupCrossings(twoGroups([exitOwnGroup, throughB]), GROUPS)
    ).toBe(1);
    expect(countForeignGroupCrossings(twoGroups([exitOwnGroup]), GROUPS)).toBe(
      0
    );
  });

  it('ignores a path that only skims a group within the minimum depth', () => {
    const skim = {
      source: 'p',
      target: 'q',
      points: [
        { x: 306, y: -288 },
        { x: 306, y: 388 },
      ],
    };
    expect(countForeignGroupCrossings(twoGroups([skim]), GROUPS)).toBe(0);
    expect(
      countForeignGroupCrossings(twoGroups([skim]), GROUPS, { minDepth: 2 })
    ).toBe(1);
  });

  it('treats an enclosing group and a group endpoint as held', () => {
    // A and B sit inside P. a1 -> [B] ends on B's own box and never leaves P,
    // so neither P (holds both ends) nor B (is the endpoint) is foreign.
    const nested = [
      group('P', ['A', 'B']),
      group('A', ['a1'], 'P'),
      group('B', [], 'P'),
    ];
    const lay: BLLayoutResult = {
      ...twoGroups([
        {
          source: 'a1',
          target: '__group_B',
          points: [
            { x: 140, y: 100 },
            { x: 300, y: 100 },
          ],
        },
      ]),
      groups: [
        { ...groupBox('P', 250), width: 560, height: 260 },
        groupBox('A', 100),
        groupBox('B', 400),
      ],
    };
    expect(countForeignGroupCrossings(lay, nested)).toBe(0);
  });

  it('leaves a collapsed group box to the pierce counter', () => {
    const lay: BLLayoutResult = {
      ...twoGroups([throughB]),
      groups: [groupBox('A', 100), { ...groupBox('B', 400), collapsed: true }],
    };
    expect(countForeignGroupCrossings(lay, GROUPS)).toBe(0);
  });

  // The tie-break in the search's pick (#1241). Real candidate pools almost
  // never tie on badness with different foreign passes, so dagre is stubbed to
  // build the tie: both candidates route the one arrow A -> B with no crossing,
  // pierce or overlap, one through the gap between P and Q inside group G, which
  // holds neither end, the other far round it. The pass-through is shorter, so
  // edge length alone would keep it.
  describe('the search breaks a badness tie on foreign passes', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const parsed = parseBoxesAndLines(
      [
        'boxes-and-lines t',
        '',
        'A',
        'B',
        'P',
        'Q',
        '[G]',
        '  P',
        '  Q',
        'A -> B',
      ].join('\n')
    );
    const THROUGH = 50;
    const AROUND = 51;
    const cfg = (nodesep: number): BLSearchConfig => ({
      ranker: 'network-simplex',
      nodesep,
      ranksep: 60,
    });
    const realLayout = dagre.layout;
    // The THROUGH route exactly as the mock hands it to the search, before
    // the search bends it around G.
    let throughRaw: { x: number; y: number }[] = [];
    const routeAB = (): void => {
      vi.spyOn(dagre, 'layout').mockImplementation((g, o) => {
        realLayout(g, o);
        const box = (v: string) =>
          g.node(v) as unknown as {
            x: number;
            y: number;
            width: number;
            height: number;
          };
        const [a, b] = [box('A'), box('B')];
        // Left to right: P and Q share a rank, stacked, with a gap between.
        const [top, bot] = [box('P'), box('Q')].sort((m, n) => m.y - n.y);
        const gapY = (top!.y + top!.height / 2 + bot!.y - bot!.height / 2) / 2;
        const right = Math.max(
          top!.x + top!.width / 2,
          bot!.x + bot!.width / 2
        );
        const start = { x: a.x + a.width / 2, y: a.y };
        const end = { x: b.x - b.width / 2, y: b.y };
        const points =
          (g.graph() as { nodesep?: number }).nodesep === THROUGH
            ? [
                start,
                { x: right + 40, y: a.y },
                { x: right + 40, y: gapY - 5 },
                { x: top!.x, y: gapY - 5 },
                { x: top!.x, y: gapY + 5 },
                { x: right + 50, y: gapY + 5 },
                { x: right + 50, y: b.y },
                end,
              ]
            : [
                start,
                { x: start.x + 10, y: a.y + 3000 },
                { x: end.x - 10, y: b.y + 3000 },
                end,
              ];
        if ((g.graph() as { nodesep?: number }).nodesep === THROUGH)
          throughRaw = points.map((p) => ({ ...p }));
        for (const e of g.edges()) Object.assign(g.edge(e), { points });
      });
    };
    const badness = (l: BLLayoutResult) =>
      countSplineCrossings(l, Infinity) +
      countEdgeOverlaps(l) +
      countEdgeNodePierces(l) +
      countGroupOverlaps(l);
    const length = (l: BLLayoutResult) =>
      l.edges[0]!.points.reduce(
        (sum, p, k, pts) =>
          k ? sum + Math.hypot(p.x - pts[k - 1]!.x, p.y - pts[k - 1]!.y) : 0,
        0
      );
    const search = (configs: BLSearchConfig[]) =>
      layoutBoxesAndLinesSearch(parsed, undefined, { configs, sift: false });

    const withRoute = (l: BLLayoutResult, points: { x: number; y: number }[]) =>
      ({
        ...l,
        edges: [{ ...l.edges[0]!, points }],
      }) as BLLayoutResult;

    it('builds the tie it means to: equal badness, the pass-through shorter', async () => {
      routeAB();
      const through = withRoute(await search([cfg(THROUGH)]), throughRaw);
      const around = await search([cfg(AROUND)]);
      expect([badness(through), badness(around)]).toEqual([0, 0]);
      expect(countForeignGroupCrossings(through, parsed.groups)).toBe(1);
      expect(countForeignGroupCrossings(around, parsed.groups)).toBe(0);
      expect(length(through)).toBeLessThan(length(around));
    });

    // The winner still bends a pass the tie could not avoid (#1975, rule 2):
    // with the pass-through as the only candidate, the arrow comes back routed
    // round G, ends where it started and ended, at no badness.
    it('bends the winner around a group it does not belong to', async () => {
      routeAB();
      const lay = await search([cfg(THROUGH)]);
      const pts = lay.edges[0]!.points;
      expect(countForeignGroupCrossings(lay, parsed.groups)).toBe(0);
      expect(badness(lay)).toBe(0);
      expect([pts[0], pts[pts.length - 1]]).toEqual([
        throughRaw[0],
        throughRaw[throughRaw.length - 1],
      ]);
    });

    it('keeps the candidate with fewer foreign passes, in either order', async () => {
      routeAB();
      for (const order of [
        [THROUGH, AROUND],
        [AROUND, THROUGH],
      ]) {
        const lay = await search(order.map(cfg));
        expect(badness(lay)).toBe(0);
        expect(countForeignGroupCrossings(lay, parsed.groups)).toBe(0);
        // The around route itself, not the pass-through bent after it won.
        expect(length(lay)).toBeCloseTo(length(await search([cfg(AROUND)])));
      }
    });
  });
});
