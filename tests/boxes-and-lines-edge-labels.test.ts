import { describe, it, expect, beforeAll } from 'vitest';
import { parseBoxesAndLines } from '../src/boxes-and-lines/parser';
import { layoutBoxesAndLines } from '../src/boxes-and-lines/layout';
import { layoutBoxesAndLinesSearch } from '../src/boxes-and-lines/layout-search';
import { renderBoxesAndLines } from '../src/boxes-and-lines/renderer';
import { getPalette } from '../src/palettes';
import { line as d3line, curveBasis } from 'd3-shape';

const P = getPalette('nord').light;

// Four edges between Client Application and Authorization Server. They were
// fanned — the case where the label used to be placed on a curve nobody drew
// (#640) — until #932 left routed detours out of the fan; FAN below is the
// straight-line pair that still is.
const OAUTH = `boxes-and-lines OAuth 2.0 Authorization Code with PKCE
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

const FAN = `boxes-and-lines Fan
direction-lr

A
  -first-> B
  -second-> B
B
  -third-> A
`;

// 🔴 There is nothing to pin here any more, and that is the point. Every
// assertion in this file states WHICH labels the search placed, and until
// 2026-09-20 the search stopped generating candidates on a 5s wall clock — so
// each of these was really measuring how busy the machine was. The OAUTH
// fixture needs ~2.5s a pass on anchor and runs the search twice, so under the
// suite's own parallel load it crossed the wall, five labels came out unplaced,
// and a green sha turned red on the slower box while refusing a full ecosystem
// release (#868). The file answered that by passing `budgetMs: 0` to disable
// the wall — which fixed the tests and did nothing for a real user. The wall is
// now gone from the product (`SEARCH_WORK_CAP` in layout-search.ts caps the
// WORK instead, decided before the first candidate is placed), so these tests
// ask for no escape hatch: they get the same pool a user gets, on any machine.

async function renderSvg(src: string): Promise<SVGSVGElement> {
  const parsed = parseBoxesAndLines(src);
  const layout = await layoutBoxesAndLines(parsed);
  const el = document.createElement('div');
  renderBoxesAndLines(el, parsed, layout, P, false, {
    exportDims: { width: 800, height: 600 },
  });
  return el.querySelector('svg')!;
}

// One full OAUTH layout costs ~17 s, so it is laid out and drawn ONCE for the
// whole file (#3410). Tests only read the shared result; one that mutates
// builds its own copy (see 'draws a label the layout marks unresolved'). Each
// describe awaits it in beforeAll, whose timeout is the "must not hang" guard.
const OAUTH_TIMEOUT = 300_000;
let oauthShared: Promise<{
  parsed: ReturnType<typeof parseBoxesAndLines>;
  layout: Awaited<ReturnType<typeof layoutBoxesAndLines>>;
  svg: SVGSVGElement;
}> | null = null;
function oauth() {
  oauthShared ??= (async () => {
    const parsed = parseBoxesAndLines(OAUTH);
    const layout = await layoutBoxesAndLines(parsed);
    const el = document.createElement('div');
    renderBoxesAndLines(el, parsed, layout, P, false, {
      exportDims: { width: 800, height: 600 },
    });
    return { parsed, layout, svg: el.querySelector('svg')! };
  })();
  return oauthShared;
}

type Pt = { x: number; y: number };

function pathPoints(d: string): Pt[] {
  const nums = d.match(/-?\d+\.?\d*/g) ?? [];
  const pts: Pt[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2)
    pts.push({ x: parseFloat(nums[i]!), y: parseFloat(nums[i + 1]!) });
  return pts;
}

function distanceToPolyline(p: Pt, pts: Pt[]): number {
  if (pts.length < 2) return Infinity;
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t =
      len === 0
        ? 0
        : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    best = Math.min(
      best,
      Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
    );
  }
  return best;
}

/** Every edge label, paired with the distance to the path it names. */
function labelDistances(svg: SVGSVGElement): { line: string; d: number }[] {
  const edges = new Map<string, Pt[]>();
  for (const g of Array.from(svg.querySelectorAll('g.bl-edge-group'))) {
    const line = g.getAttribute('data-line-number');
    const d = g.querySelector('path')?.getAttribute('d');
    if (line && d) edges.set(line, pathPoints(d));
  }
  const out: { line: string; d: number }[] = [];
  for (const g of Array.from(svg.querySelectorAll('g.bl-edge-label'))) {
    const line = g.getAttribute('data-line-number');
    const rect = g.querySelector('rect');
    const pts = line ? edges.get(line) : undefined;
    if (!line || !rect || !pts) continue;
    const x = parseFloat(rect.getAttribute('x') ?? '0');
    const y = parseFloat(rect.getAttribute('y') ?? '0');
    const w = parseFloat(rect.getAttribute('width') ?? '0');
    const h = parseFloat(rect.getAttribute('height') ?? '0');
    out.push({
      line,
      d: distanceToPolyline({ x: x + w / 2, y: y + h / 2 }, pts),
    });
  }
  return out;
}

// ------------------------------------------------------------
// #640 — five of thirteen edge labels sat over blank canvas, the worst 216px
// from the line it named, with the four worst parked in a column touching
// nothing.
//
// Layout was never at fault: across 247 labels in 53 real diagrams, not one was
// more than 40px from its edge as placeEdgeLabels computed it. The renderer was
// the second source — applyParallelEdgeOffsets set `yOffset` and left `points`
// alone, so labels were placed against the ROUTED polyline while the renderer
// threw that away and drew a five-point fan. Where the router detoured and the
// fan cut straight across, the label stayed on the abandoned route.
//
// The fan is now built in layout, before placeEdgeLabels, so there is one
// geometry and the label is placed against the curve that gets drawn. 28% of
// real boxes-and-lines diagrams carry a fanned edge and no gallery fixture
// does, which is why the snapshot suite could not see any of this.
// ------------------------------------------------------------
describe('boxes-and-lines — an edge label stays with its edge', () => {
  beforeAll(async () => {
    await oauth();
  }, OAUTH_TIMEOUT);

  // The pathology was 216px. Legitimate displacement — dodging a node box,
  // separating from a neighbouring label — runs to ~56px on this diagram, so
  // the bound sits above that and far below a label on an abandoned route.
  const MAX_DETACHMENT = 80;

  it('keeps every label near the line it names, fanned edges included', async () => {
    const { svg } = await oauth();
    const ds = labelDistances(svg);
    expect(ds).toHaveLength(13);
    const far = ds.filter((r) => r.d > MAX_DETACHMENT);
    expect(far.map((r) => `line ${r.line}: ${r.d.toFixed(0)}px`)).toEqual([]);
  });

  it('places the label on the drawn curve for a fanned parallel edge', async () => {
    // Lines 27 and 30 are the two worst offenders — both in the four-edge
    // Client Application ↔ Authorization Server group. They measured 216px and
    // 214px before the geometry moved into layout.
    const { svg } = await oauth();
    const byLine = new Map(labelDistances(svg).map((r) => [r.line, r.d]));
    expect(byLine.get('27')).toBeLessThan(MAX_DETACHMENT);
    expect(byLine.get('30')).toBeLessThan(MAX_DETACHMENT);
  });

  it('gives a fanned edge its five-point geometry in the LAYOUT', async () => {
    // The structural half: if the fan is rebuilt at render time again, the
    // layout's points stay the routed polyline and this fails — catching the
    // regression without depending on any distance threshold. OAUTH has no
    // fanned edge since #932 (its parallel edges are routed apart), so this
    // uses a pair of boxes the router joins with straight lines.
    const layout = await layoutBoxesAndLines(parseBoxesAndLines(FAN));
    const fanned = layout.edges.filter(
      (e) => e.parallelCount > 1 && e.yOffset !== 0
    );
    expect(fanned.length).toBeGreaterThan(0);
    for (const e of fanned) expect(e.points).toHaveLength(5);
  });
});

// ------------------------------------------------------------
// #703 — a label whose edge is shorter than the label is wide sat ON the node
// boxes at either end, because the clear-spot search stopped 40px from the
// line. It now reaches 56px, the displacement the detachment test above
// already calls legitimate. Measured on this fixture: that clears line 29, and
// lines 22 and 26 still cannot be placed without leaving their line by more.
// ------------------------------------------------------------
describe('boxes-and-lines — an edge label clears the boxes it names', () => {
  beforeAll(async () => {
    await oauth();
  }, OAUTH_TIMEOUT);

  type Box = { x: number; y: number; width: number; height: number };

  /** Node boxes a label rect covers with non-zero area. */
  function covered(
    label: { x: number; y: number; w: number; h: number },
    nodes: readonly (Box & { label: string })[]
  ): string[] {
    return nodes
      .filter(
        (n) =>
          Math.min(label.x + label.w / 2, n.x + n.width / 2) -
            Math.max(label.x - label.w / 2, n.x - n.width / 2) >
            0 &&
          Math.min(label.y + label.h / 2, n.y + n.height / 2) -
            Math.max(label.y - label.h / 2, n.y - n.height / 2) >
            0
      )
      .map((n) => n.label);
  }

  async function labelsOnBoxes(): Promise<Map<number, string[]>> {
    const { layout } = await oauth();
    const out = new Map<number, string[]>();
    for (const e of layout.edges) {
      if (e.labelX === undefined || e.labelY === undefined) continue;
      const hit = covered(
        {
          x: e.labelX,
          y: e.labelY,
          w: e.labelWidth ?? 0,
          h: e.labelHeight ?? 0,
        },
        layout.nodes
      );
      const line = (e as { lineNumber?: number }).lineNumber ?? -1;
      if (hit.length > 0) out.set(line, hit);
    }
    return out;
  }

  it('moves "Signs tokens with" (line 29) off the two boxes it names', async () => {
    const onBoxes = await labelsOnBoxes();
    expect(onBoxes.get(29)).toBeUndefined();
  });

  it('leaves no more than two labels on boxes, down from three', async () => {
    const onBoxes = await labelsOnBoxes();
    expect(onBoxes.size).toBeLessThanOrEqual(2);
  });

  // Review finding, round 1: widening the FIRST search pre-empted the
  // label-reserving relayout, whose result puts labels back on their lines.
  // On this small LR diagram every label sat 0px from its line before the
  // search widened, and two were pushed 48px out with no overlap to fix.
  const CANVAS_SPIKE = `boxes-and-lines E-Commerce Platform

tag Team as t Backend blue, Frontend green, Platform purple

active-tag Team

direction LR

// --- Services ---
API Gateway t: Backend
  Main entry point for all requests
  -routes-> UserService
  -routes-> ProductService

UserService t: Backend
  Handles auth and profiles
  -reads-> UserDB

ProductService t: Frontend, description: Product catalog and search
  -queries-> ProductDB

// --- Data Stores ---
UserDB t: Platform
ProductDB t: Platform`;

  function distanceToOwnLine(
    x: number,
    y: number,
    pts: readonly { x: number; y: number }[]
  ): number {
    let best = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t =
        len2 === 0
          ? 0
          : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
      best = Math.min(best, Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)));
    }
    return best;
  }

  it('does not pull labels off their lines on a diagram with nothing to fix', async () => {
    const layout = await layoutBoxesAndLines(parseBoxesAndLines(CANVAS_SPIKE));
    const far = layout.edges
      .filter((e) => e.labelX !== undefined && e.labelY !== undefined)
      .map((e) => ({
        label: e.label,
        d: distanceToOwnLine(e.labelX!, e.labelY!, e.points),
      }))
      .filter((r) => r.d > 1);
    expect(far).toEqual([]);
  });
});

// A label on an edge that CROSSES a group boundary used to be placed as if the
// group were not there: the obstacle list held node boxes and collapsed groups
// only, so the search reported a clean placement having never looked, and the
// renderer then cut the label's knockout halo through the group's fill, border
// and title (#777). The missing discrimination is containment — a group is valid
// label space for an edge that LIVES in it, an obstacle for one passing through.
describe('boxes-and-lines — an edge label clears groups it does not live in', () => {
  // The reported diagram, trimmed of copy and tags. Four front groups all feed
  // one node inside a fifth, so every inter-group edge ends just inside
  // [The market] and its label used to land astride that group's border.
  const FOUR_FRONTS = `boxes-and-lines Four Fronts, One Barrel Count

[Ukraine and Russia]
  Drone strikes on refineries
    -damaged 54 percent of them-> Russian refining capacity
  Russian refining capacity
    -product exports at a record low-> Barrels off the market

[United States and Iran]
  US strikes on Iranian tankers
    -three disabled or destroyed-> Kharg Island exports
  Kharg Island exports
    -90 percent of Iran's crude-> Barrels off the market

[Houthis and Saudi Arabia]
  Missiles on Aramco sites
    -Jazan, Abha, Najran halted-> Saudi Red Sea route
  Blockade of Saudi shipping
    -Yanbu and the Red Sea-> Saudi Red Sea route
  Saudi Red Sea route
    -Saudi output down 1.9 million barrels a day in August-> Barrels off the market

[Iran and the Gulf states]
  172 strikes on Gulf infrastructure
    -48 percent of them on energy-> Gulf refining and LNG
  Gulf refining and LNG
    -Ras Laffan, Mina al-Ahmadi, Abqaiq, Ruwais-> Barrels off the market

[The market]
  Barrels off the market
    -> Brent above 100 dollars
    -> Record tanker rates
`;

  const NESTED = `boxes-and-lines Nested groups

[Platform]
  [Services]
    Auth
      -verifies-> Sessions
    Sessions
  [Storage]
    Blobs

[Edge]
  CDN
    -asks the platform for a token-> Auth
`;

  type R = { minX: number; minY: number; maxX: number; maxY: number };
  const box = (x: number, y: number, w: number, h: number): R => ({
    minX: x - w / 2,
    minY: y - h / 2,
    maxX: x + w / 2,
    maxY: y + h / 2,
  });
  const hits = (a: R, b: R): boolean =>
    a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
  const within = (inner: R, outer: R): boolean =>
    inner.minX >= outer.minX &&
    inner.maxX <= outer.maxX &&
    inner.minY >= outer.minY &&
    inner.maxY <= outer.maxY;

  /** Every (label, group) pair whose boxes intersect. Membership is deliberately
   *  NOT applied here — each test states what it expects, so the assertions do
   *  not re-implement (and so cannot mirror a bug in) the containment rule. */
  async function labelGroupOverlaps(
    src: string
  ): Promise<{ label: string; group: string; inside: boolean }[]> {
    const layout = await layoutBoxesAndLines(parseBoxesAndLines(src));
    const out: { label: string; group: string; inside: boolean }[] = [];
    for (const e of layout.edges) {
      if (!e.label || e.labelX === undefined || e.labelY === undefined)
        continue;
      const lr = box(e.labelX, e.labelY, e.labelWidth ?? 0, e.labelHeight ?? 0);
      for (const g of layout.groups) {
        const gr = box(g.x, g.y, g.width, g.height);
        if (hits(lr, gr))
          out.push({ label: e.label, group: g.label, inside: within(lr, gr) });
      }
    }
    return out;
  }

  it('keeps every cross-group label off the group it crosses into', async () => {
    // FOUR_FRONTS has no nesting, so the only group a label may sit in is the
    // one holding BOTH endpoints of its own edge.
    const parsed = parseBoxesAndLines(FOUR_FRONTS);
    const owner = new Map<string, string>();
    for (const g of parsed.groups)
      for (const c of g.children) owner.set(c, g.label);
    const layout = await layoutBoxesAndLines(parsed);

    const straddles: string[] = [];
    for (const e of layout.edges) {
      if (!e.label || e.labelX === undefined || e.labelY === undefined)
        continue;
      const lr = box(e.labelX, e.labelY, e.labelWidth ?? 0, e.labelHeight ?? 0);
      for (const g of layout.groups) {
        if (owner.get(e.source) === g.label && owner.get(e.target) === g.label)
          continue;
        if (hits(lr, box(g.x, g.y, g.width, g.height)))
          straddles.push(`"${e.label}" over [${g.label}]`);
      }
    }
    expect(straddles).toEqual([]);
  });

  it('still lets a label sit inside the group its own edge lives in', async () => {
    // The other half of the rule: five of this diagram's labels belong to edges
    // wholly inside a front group. Evicting those would be the same defect
    // wearing the opposite sign, and a search told to clear every group would.
    const inside = (await labelGroupOverlaps(FOUR_FRONTS))
      .filter((h) => h.inside)
      .map((h) => h.label);
    expect(inside).toContain('damaged 54 percent of them');
    expect(inside).toContain('three disabled or destroyed');
    expect(inside).toContain('Jazan, Abha, Najran halted');
    expect(inside).toContain('Yanbu and the Red Sea');
    expect(inside).toContain('48 percent of them on energy');
  });

  it('does not evict a label from the ANCESTOR of the group it lives in', async () => {
    // Containment is transitive: `verifies` runs between two boxes in [Services],
    // which sits in [Platform], so both are valid space for it. A containment
    // test looking only at the immediate group would push it out of [Platform],
    // and no other fixture in the corpus has a nested group to catch that.
    const groups = (await labelGroupOverlaps(NESTED))
      .filter((h) => h.label === 'verifies')
      .map((h) => h.group)
      .sort();
    expect(groups).toEqual(['Platform', 'Services']);
  });

  it('clears a label crossing INTO a nested group, its parent included', async () => {
    const groups = (await labelGroupOverlaps(NESTED))
      .filter((h) => h.label === 'asks the platform for a token')
      .map((h) => h.group);
    expect(groups).toEqual([]);
  });
});

// ------------------------------------------------------------
// #703 — a label placement genuinely cannot clear used to be drawn anyway, on
// the same 0.9 knockout as every other label, so the node title underneath
// showed through it and neither could be read. Such a label now draws on an
// opaque knockout. Labels placement did clear keep 0.9 (see
// EDGE_LABEL_UNRESOLVED_KNOCKOUT_OPACITY for the trade-off).
// ------------------------------------------------------------
describe('boxes-and-lines — a label with no clear spot gets an opaque knockout', () => {
  beforeAll(async () => {
    await oauth();
  }, OAUTH_TIMEOUT);

  function knockouts(svg: SVGSVGElement): Map<string, string | null> {
    const out = new Map<string, string | null>();
    for (const g of Array.from(svg.querySelectorAll('g.bl-edge-label'))) {
      out.set(
        g.getAttribute('data-line-number') ?? '',
        g.querySelector('rect')?.getAttribute('opacity') ?? null
      );
    }
    return out;
  }

  // No OAUTH label is unresolved. It was six until #778 taught the tier
  // generator to open a corridor between two group walls wide enough for the
  // label crossing it, and one — 31, the widest, over `Protected APIs` — until
  // #932 stopped the parallel-edge fan straightening routed detours. 31 was
  // stranded on a straight line cut through that group; on its own route it
  // has somewhere to go.
  const UNRESOLVED: string[] = [];

  it('draws every OAUTH label at 0.9 now none is unresolved', async () => {
    const ops = knockouts((await oauth()).svg);
    expect(ops.size).toBe(13);
    for (const [, o] of ops) expect(o).toBe('0.9');
  });

  it('draws a label the layout marks unresolved on an opaque knockout', async () => {
    // No fixture here strands a label any more, so the renderer's half of the
    // contract is checked on a layout with one flag flipped by hand.
    const { parsed, layout } = await oauth();
    const forced = {
      ...layout,
      edges: layout.edges.map((e) =>
        e.lineNumber === 31 ? { ...e, labelResolved: false } : e
      ),
    };
    const el = document.createElement('div');
    renderBoxesAndLines(el, parsed, forced, P, false, {
      exportDims: { width: 800, height: 600 },
    });
    const ops = knockouts(el.querySelector('svg')!);
    const opaque = [...ops].filter(([, o]) => o === '1').map(([l]) => l);
    expect(opaque).toEqual(['31']);
  });

  it('keeps "Signs tokens with" (line 29), which the wide search clears, at 0.9', async () => {
    expect(knockouts((await oauth()).svg).get('29')).toBe('0.9');
  });

  it('marks the same label unresolved in the layout the renderer reads', async () => {
    const { layout } = await oauth();
    const unresolved = layout.edges
      .filter((e) => e.labelResolved === false)
      .map((e) => String(e.lineNumber))
      .sort();
    expect(unresolved).toEqual(UNRESOLVED);
    for (const e of layout.edges)
      expect(typeof e.labelResolved).toBe('boolean');
  });

  it('leaves every label at 0.9 on a diagram where every label is placed', async () => {
    const src = `boxes-and-lines Spaced out
direction-lr

Browser
  -sends a request to-> Web Server
Web Server
  -reads rows from-> Database
Database
  -> Backup
`;
    const layout = await layoutBoxesAndLines(parseBoxesAndLines(src));
    expect(
      layout.edges.filter((e) => e.label).map((e) => e.labelResolved)
    ).toEqual([true, true]);
    // The unlabelled edge carries no flag at all.
    expect(
      layout.edges.filter((e) => !e.label).map((e) => e.labelResolved)
    ).toEqual([undefined]);
    expect([...knockouts(await renderSvg(src)).values()]).toEqual([
      '0.9',
      '0.9',
    ]);
  });
});

// ------------------------------------------------------------
// #868 — the search stopped generating candidates on a 5s wall clock, so the
// diagram a user got recorded how busy their machine was and nothing said so.
// On this very fixture an idle run left ONE label unresolved (31) and a run
// under the suite's own parallel load left SIX (22 26 27 30 31 32) — the same
// set as starving the clock to 1ms, and the same set as before the corridor
// work of #777/#778 landed. Five labels that place on an idle machine came out
// sitting on node boxes, drawn on the opaque knockout #703 added for labels
// with genuinely nowhere to go.
//
// The clock is gone. `SEARCH_WORK_CAP` in layout-search.ts caps the WORK
// instead — candidate placements weighted by graph size, fixed before the
// first candidate is placed — so the pool is a function of the diagram alone.
//
// 🔴 Neither test below times anything. A duration measures the laptop, which
// is the defect rather than a test for it; what is asserted is the property a
// wall clock cannot have — the same input gives the same candidate count and
// the same labels, run after run.
// ------------------------------------------------------------
describe('boxes-and-lines — the search stops on work, not on the clock', () => {
  type Layout = Awaited<ReturnType<typeof layoutBoxesAndLines>>;

  const unresolved = (layout: Layout): string[] =>
    layout.edges
      .filter((e) => e.labelResolved === false)
      .map((e) => String(e.lineNumber))
      .sort();

  const labelSpots = (layout: Layout): string[] =>
    layout.edges
      .filter((e) => e.labelX !== undefined)
      .map(
        (e) => `${e.lineNumber}@${e.labelX!.toFixed(2)},${e.labelY!.toFixed(2)}`
      )
      .sort();

  // A cut of OAUTH, not all of it: the full diagram costs about 17 s a layout,
  // and this test lays it out twice, so under load it outran its own timeout.
  // Same shape — grouped boxes, a pair of edges between the same two boxes,
  // a back edge, numbered labels long enough to need corridors.
  const OAUTH_SMALL = `boxes-and-lines OAuth cut
direction-lr

[Client Environment]
  User
  Client Application

[Authorization System]
  Authorization Server
  Login and Consent UI

User -1. Starts sign-in-> Client Application
Client Application -2. Authorization request + PKCE challenge-> Authorization Server
Authorization Server -3. Login and consent-> Login and Consent UI
Login and Consent UI -4. Authenticates user-> User
Authorization Server -5. Authorization code via redirect-> Client Application
Client Application -6. Code + PKCE verifier-> Authorization Server
`;

  it('places the same OAUTH labels twice over, every one of them', async () => {
    const first = await layoutBoxesAndLines(parseBoxesAndLines(OAUTH_SMALL));
    const second = await layoutBoxesAndLines(parseBoxesAndLines(OAUTH_SMALL));
    expect(first.edges.filter((e) => e.label).length).toBe(6);
    // None unresolved (see UNRESOLVED above).
    expect(unresolved(first)).toEqual([]);
    expect(unresolved(second)).toEqual(unresolved(first));
    expect(labelSpots(second)).toEqual(labelSpots(first));
    expect(labelSpots(first).length).toBe(6);
  });

  // 56 boxes in 8 layers of 7, each feeding three of the next layer: 147 lines,
  // so size (boxes + lines) is 203. Bigger than anything in the corpus on
  // purpose — the cap has to actually CUT somewhere or it is decoration.
  const LAYERED = ((): string => {
    const lines = ['boxes-and-lines Layered', ''];
    for (let l = 0; l < 8; l++)
      for (let w = 0; w < 7; w++) lines.push(`L${l}N${w}`);
    for (let l = 0; l < 7; l++)
      for (let w = 0; w < 7; w++)
        for (let k = 0; k < 3; k++)
          lines.push(`L${l}N${w} -> L${l + 1}N${(w + k) % 7}`);
    return lines.join('\n');
  })();

  it('cuts a large graph to a candidate count fixed by its size', async () => {
    const parsed = parseBoxesAndLines(LAYERED);
    expect(parsed.nodes.length).toBe(56);
    expect(parsed.edges.length).toBe(147);

    const run = async (): Promise<{ tried: number; pool: number }> => {
      let tried = 0;
      let pool = 0;
      await layoutBoxesAndLinesSearch(parsed, undefined, {
        onProgress: (_done, total, phase) => {
          // `total` is configs.length + refineK, and refineK defaults to 6, so
          // the pool this graph WOULD have generated unbounded is total - 6.
          pool = total - 6;
          if (phase === 'Optimizing layout') tried++;
        },
      });
      return { tried, pool };
    };

    const first = await run();
    const second = await run();
    // Arithmetic, not a measurement: floor(36000 / 203^1.5) = 12.
    expect(first.tried).toBe(12);
    expect(first.pool).toBe(19);
    expect(first.tried).toBeLessThan(first.pool);
    // The whole point — twice through, same number, whatever else is running.
    expect(second).toEqual(first);
  });
});

// ------------------------------------------------------------
// #932 — the owner's screenshot of OAUTH showed five kinds of collision that
// nothing guarded: lines through other edges' labels, lines through a group
// holding neither end, lines through a group title, arrowheads piled on one
// side of a box, and labels sitting on a group border. Measured on the drawn
// curve, OAUTH had 3, 4, 1, 5 and 2 of them; each is now zero.
// ------------------------------------------------------------
describe('boxes-and-lines — OAUTH draws without collisions (#932)', () => {
  beforeAll(async () => {
    await oauth();
  }, OAUTH_TIMEOUT);

  type R = { l: number; t: number; r: number; b: number };
  const rc = (x: number, y: number, w: number, h: number): R => ({
    l: x - w / 2,
    t: y - h / 2,
    r: x + w / 2,
    b: y + h / 2,
  });
  const inside = (p: Pt, r: R, inset = 1) =>
    p.x > r.l + inset &&
    p.x < r.r - inset &&
    p.y > r.t + inset &&
    p.y < r.b - inset;

  /** The curve the renderer draws, sampled. */
  const drawn = (points: readonly Pt[]): Pt[] => {
    const out: Pt[] = [];
    let cx = 0;
    let cy = 0;
    const ctx = {
      moveTo: (x: number, y: number) => {
        out.push({ x, y });
        cx = x;
        cy = y;
      },
      lineTo: (x: number, y: number) => {
        for (let k = 1; k <= 24; k++)
          out.push({
            x: cx + ((x - cx) * k) / 24,
            y: cy + ((y - cy) * k) / 24,
          });
        cx = x;
        cy = y;
      },
      bezierCurveTo: (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        x: number,
        y: number
      ) => {
        for (let k = 1; k <= 24; k++) {
          const t = k / 24;
          const u = 1 - t;
          const f = (a: number, b: number, c: number, d: number) =>
            u * u * u * a +
            3 * u * u * t * b +
            3 * u * t * t * c +
            t * t * t * d;
          out.push({ x: f(cx, x1, x2, x), y: f(cy, y1, y2, y) });
        }
        cx = x;
        cy = y;
      },
      closePath: () => {},
    };
    d3line<Pt>()
      .x((d) => d.x)
      .y((d) => d.y)
      .curve(curveBasis)
      .context(ctx as unknown as CanvasRenderingContext2D)(points as Pt[]);
    return out;
  };

  const setup = async () => {
    const { parsed, layout } = await oauth();
    const member = new Map<string, Set<string>>();
    for (const g of parsed.groups)
      for (const c of g.children)
        (member.get(c) ?? member.set(c, new Set()).get(c)!).add(g.label);
    const curves = layout.edges.map((e) => drawn(e.points));
    const label = (e: (typeof layout.edges)[number]) =>
      e.labelX === undefined
        ? null
        : rc(e.labelX, e.labelY!, e.labelWidth!, e.labelHeight!);
    return { layout, member, curves, label };
  };

  it("runs no line through another edge's label", async () => {
    const { layout, curves, label } = await setup();
    const hits: string[] = [];
    layout.edges.forEach((e, i) =>
      layout.edges.forEach((f, j) => {
        const r = label(f);
        if (i !== j && r && curves[i]!.some((p) => inside(p, r)))
          hits.push(`${e.lineNumber} through label ${f.lineNumber}`);
      })
    );
    expect(hits).toEqual([]);
  });

  it('runs no line through a box or group that is not its own', async () => {
    const { layout, member, curves } = await setup();
    const hits: string[] = [];
    layout.edges.forEach((e, i) => {
      for (const n of layout.nodes)
        if (
          n.label !== e.source &&
          n.label !== e.target &&
          curves[i]!.some((p) => inside(p, rc(n.x, n.y, n.width, n.height)))
        )
          hits.push(`${e.lineNumber} through ${n.label}`);
      for (const g of layout.groups)
        if (
          !member.get(e.source)?.has(g.label) &&
          !member.get(e.target)?.has(g.label) &&
          curves[i]!.some((p) => inside(p, rc(g.x, g.y, g.width, g.height)))
        )
          hits.push(`${e.lineNumber} through [${g.label}]`);
    });
    expect(hits).toEqual([]);
  });

  it('runs no line through a group title', async () => {
    const { layout, curves } = await setup();
    const hits: string[] = [];
    layout.edges.forEach((e, i) => {
      for (const g of layout.groups) {
        const top = g.y - g.height / 2;
        const title = { l: g.x - 70, r: g.x + 70, t: top + 4, b: top + 24 };
        if (curves[i]!.some((p) => inside(p, title, 0)))
          hits.push(`${e.lineNumber} through [${g.label}]`);
      }
    });
    expect(hits).toEqual([]);
  });

  it('keeps line ends on one side of a box at least 16px apart', async () => {
    const { layout } = await setup();
    const ends: { key: string; p: Pt; line: number }[] = [];
    for (const e of layout.edges) {
      const pts = e.points;
      for (const [id, p] of [
        [e.source, pts[0]!],
        [e.target, pts[pts.length - 1]!],
      ] as const) {
        const n = layout.nodes.find((x) => x.label === id);
        if (!n) continue;
        const r = rc(n.x, n.y, n.width, n.height);
        const d = {
          left: Math.abs(p.x - r.l),
          right: Math.abs(p.x - r.r),
          top: Math.abs(p.y - r.t),
          bottom: Math.abs(p.y - r.b),
        };
        const side = Object.entries(d).sort((a, b) => a[1] - b[1])[0]![0];
        ends.push({ key: `${id} ${side}`, p, line: e.lineNumber });
      }
    }
    const close: string[] = [];
    for (let a = 0; a < ends.length; a++)
      for (let b = a + 1; b < ends.length; b++) {
        const A = ends[a]!;
        const B = ends[b]!;
        if (A.key === B.key && Math.hypot(A.p.x - B.p.x, A.p.y - B.p.y) < 16)
          close.push(`${A.key}: ${A.line} & ${B.line}`);
      }
    expect(close).toEqual([]);
  });

  it('sits no label astride a group border', async () => {
    const { layout, label } = await setup();
    const hits: string[] = [];
    for (const e of layout.edges) {
      const r = label(e);
      if (!r) continue;
      for (const g of layout.groups) {
        const G = rc(g.x, g.y, g.width, g.height);
        const overlaps = r.l < G.r && r.r > G.l && r.t < G.b && r.b > G.t;
        const within = r.l >= G.l && r.r <= G.r && r.t >= G.t && r.b <= G.b;
        if (overlaps && !within) hits.push(`${e.lineNumber} on [${g.label}]`);
      }
    }
    expect(hits).toEqual([]);
  });
});
