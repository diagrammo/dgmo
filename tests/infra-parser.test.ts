import { describe, it, expect } from 'vitest';
import { parseInfra } from '../src/infra/parser';

describe('infra parser', () => {
  describe('chart declaration (FR1)', () => {
    it('parses infra with title', () => {
      const result = parseInfra(`
infra Production Traffic Flow
`);
      expect(result.type).toBe('infra');
      expect(result.title).toBe('Production Traffic Flow');
      expect(result.direction).toBe('LR');
      expect(result.error).toBeNull();
    });

    it('defaults direction to LR', () => {
      const result = parseInfra('infra');
      expect(result.direction).toBe('LR');
    });

    it('supports direction-tb', () => {
      const result = parseInfra('infra\ndirection-tb');
      expect(result.direction).toBe('TB');
    });

    it('errors on wrong chart type', () => {
      const result = parseInfra('sequence');
      expect(result.error).toContain("Expected chart type 'infra'");
    });
  });

  describe('component blocks (FR2)', () => {
    it('parses a simple component', () => {
      const result = parseInfra(`
infra

CloudFront
  cache-hit: 80%
`);
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].id).toBe('cloudfront');
      expect(result.nodes[0].label).toBe('CloudFront');
      expect(result.nodes[0].properties).toHaveLength(1);
      expect(result.nodes[0].properties[0].key).toBe('cache-hit');
      expect(result.nodes[0].properties[0].value).toBe(80);
    });

    it('parses multiple components', () => {
      const result = parseInfra(`
infra

CloudFront
  cache-hit: 80%

WAF
  firewall-block: 5%
`);
      expect(result.nodes).toHaveLength(2);
      expect(result.nodes[0].id).toBe('cloudfront');
      expect(result.nodes[1].id).toBe('waf');
    });
  });

  describe('edge component (FR6)', () => {
    it('parses edge with rps', () => {
      const result = parseInfra(`
infra

edge
  rps: 10000
  -> CloudFront
`);
      const edgeNode = result.nodes.find((n) => n.isEdge);
      expect(edgeNode).toBeDefined();
      expect(edgeNode!.properties[0].key).toBe('rps');
      expect(edgeNode!.properties[0].value).toBe(10000);
    });

    it('warns when rps is used on non-edge component', () => {
      const result = parseInfra(`
infra

CloudFront
  rps: 5000
`);
      const warn = result.diagnostics.find((d) =>
        d.message.includes('belongs on the entry point')
      );
      expect(warn).toBeDefined();
    });
  });

  describe('connections (FR4)', () => {
    it('parses simple connection', () => {
      const result = parseInfra(`
infra

edge
  rps: 10000
  -> CloudFront

CloudFront
  cache-hit: 80%
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].sourceId).toBe('edge');
      expect(result.edges[0].targetId).toBe('cloudfront');
      expect(result.edges[0].label).toBe('');
    });

    it('parses labeled connection', () => {
      const result = parseInfra(`
infra

ALB
  -/api-> APIServer | split: 60%
  -/static-> StaticServer | split: 40%
`);
      expect(result.edges).toHaveLength(2);
      expect(result.edges[0].label).toBe('/api');
      expect(result.edges[0].targetId).toBe('apiserver');
      expect(result.edges[0].split).toBe(60);
      expect(result.edges[1].label).toBe('/static');
      expect(result.edges[1].split).toBe(40);
    });

    it('parses connection to group target', () => {
      const result = parseInfra(`
infra

ALB
  -/api-> [API Pods] | split: 100%

[API Pods]
  APIServer
    instances: 3
`);
      expect(result.edges[0].targetId).toBe('[api pods]');
    });
  });

  describe('behavior properties (FR3)', () => {
    it('parses percentage values', () => {
      const result = parseInfra(`
infra

CDN
  cache-hit: 80%
  uptime: 99.99%
`);
      const cdn = result.nodes[0];
      expect(cdn.properties[0].value).toBe(80);
      expect(cdn.properties[1].value).toBe(99.99);
    });

    it('parses numeric values', () => {
      const result = parseInfra(`
infra

API
  latency-ms: 45
  max-rps: 500
  instances: 3
  ratelimit-rps: 1000
`);
      const api = result.nodes[0];
      expect(api.properties.find((p) => p.key === 'latency-ms')!.value).toBe(
        45
      );
      expect(api.properties.find((p) => p.key === 'max-rps')!.value).toBe(500);
      expect(api.properties.find((p) => p.key === 'instances')!.value).toBe(3);
    });

    it('parses range values as string', () => {
      const result = parseInfra(`
infra

API
  instances: 1-8
`);
      // Range is stored as string since it contains a dash
      expect(result.nodes[0].properties[0].value).toBe('1-8');
    });

    it('warns on unknown property key', () => {
      const result = parseInfra(`
infra

internet
  -> API

API
  unknown-prop: 42
`);
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0].message).toContain(
        "Unknown infra property 'unknown-prop'"
      );
    });

    it('suggests close matches for typos', () => {
      const result = parseInfra(`
infra

CDN
  cache-hti: 80%
`);
      const diag = result.diagnostics[0];
      expect(diag.message).toContain("Did you mean 'cache-hit'");
    });
  });

  describe('[Group] containers (FR5)', () => {
    it('parses groups with child components', () => {
      const result = parseInfra(`
infra

[API Pods]
  APIServer
    instances: 3
    max-rps: 500
`);
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].label).toBe('API Pods');
      expect(result.groups[0].id).toBe('[api pods]');

      const apiServer = result.nodes.find((n) => n.label === 'APIServer');
      expect(apiServer).toBeDefined();
      expect(apiServer!.groupId).toBe('[api pods]');
    });

    it('parses multiple components in a group', () => {
      const result = parseInfra(`
infra

[Backend Services]
  APIServer
    max-rps: 500
  WorkerService
    max-rps: 200
`);
      expect(result.groups).toHaveLength(1);
      expect(result.nodes).toHaveLength(2);
      expect(result.nodes[0].groupId).toBe('[backend services]');
      expect(result.nodes[1].groupId).toBe('[backend services]');
    });
  });

  describe('[Group] properties (Epic 76)', () => {
    it('parses group instances as number', () => {
      const result = parseInfra(`
infra

[PVO]
  instances: 5

  PVONginx
    -> PVO
  PVO
`);
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].instances).toBe(5);
      expect(result.nodes).toHaveLength(2);
      expect(result.nodes[0].groupId).toBe('[pvo]');
    });

    it('parses group instances as range', () => {
      const result = parseInfra(`
infra

[Backend]
  instances: 2-8

  APIServer
`);
      expect(result.groups[0].instances).toBe('2-8');
    });

    it('parses group collapsed property', () => {
      const result = parseInfra(`
infra

[PVO] collapsed
  instances: 3

  PVONginx
  PVO
`);
      expect(result.groups[0].collapsed).toBe(true);
      expect(result.groups[0].instances).toBe(3);
      expect(result.nodes).toHaveLength(2);
    });

    it('groups without properties work as before', () => {
      const result = parseInfra(`
infra

[MPV]
  MPVNginx
  MPVCore
`);
      expect(result.groups[0].instances).toBeUndefined();
      expect(result.groups[0].collapsed).toBeUndefined();
      expect(result.nodes).toHaveLength(2);
    });
  });

  describe('tag groups (FR7)', () => {
    it('parses tag group with and values', () => {
      const result = parseInfra(`
infra

tag Team as t
  Backend blue
  Platform teal
  Commerce orange
`);
      expect(result.tagGroups).toHaveLength(1);
      expect(result.tagGroups[0].name).toBe('Team');
      expect(result.tagGroups[0].alias).toBe('t');
      expect(result.tagGroups[0].values).toHaveLength(3);
      expect(result.tagGroups[0].values[0].name).toBe('Backend');
      expect(result.tagGroups[0].values[0].color).toBe('blue');
    });

    it('parses tag group without alias', () => {
      const result = parseInfra(`
infra

tag Environment
  Production
  Staging
`);
      expect(result.tagGroups[0].alias).toBeNull();
      expect(result.tagGroups[0].values).toHaveLength(2);
      // A bare value auto-assigns from the canonical categorical rotation —
      // this used to assert `undefined`, which is what made the legend drop
      // every colorless entry and then drop the whole group.
      expect(result.tagGroups[0].values[0].color).toBe('red');
      expect(result.tagGroups[0].values[1].color).toBe('blue');
    });
  });

  describe('pipe metadata on components', () => {
    it('parses tag assignments via pipe metadata', () => {
      const result = parseInfra(`
infra

tag Team as t
  Backend blue

CloudFront | t: Backend
  cache-hit: 80%
`);
      const node = result.nodes.find((n) => n.label === 'CloudFront');
      // Keyed by the GROUP, not the alias it was applied through (#249).
      expect(node!.tags).toEqual({ team: 'Backend' });
    });
  });

  describe('canonical example', () => {
    it('parses the full brainstorming example', () => {
      const result = parseInfra(`
infra Production Traffic Flow

tag Team as t
  Backend blue
  Platform teal
  Commerce orange

edge
  rps: 10000
  -> CloudFront

CloudFront | t: Platform
  cache-hit: 80%
  -> CloudArmor

CloudArmor | t: Platform
  firewall-block: 5%
  -> ALB

ALB | t: Platform
  -/api-> [API Pods] | split: 60%
  -/purchase-> [Commerce Pods] | split: 30%
  -/static-> StaticServer | split: 10%

[API Pods]
  APIServer | t: Backend
    instances: 3
    max-rps: 500

[Commerce Pods]
  PurchaseMS | t: Commerce
    instances: 1-8
    max-rps: 300

StaticServer | t: Platform
`);
      expect(result.error).toBeNull();
      expect(result.title).toBe('Production Traffic Flow');
      expect(result.direction).toBe('LR');

      // Tag groups
      expect(result.tagGroups).toHaveLength(1);
      expect(result.tagGroups[0].name).toBe('Team');
      expect(result.tagGroups[0].values).toHaveLength(3);

      // Nodes: edge, CloudFront, CloudArmor, ALB, APIServer, PurchaseMS, StaticServer
      expect(result.nodes).toHaveLength(7);

      const edgeNode = result.nodes.find((n) => n.isEdge);
      expect(edgeNode).toBeDefined();
      expect(edgeNode!.properties.find((p) => p.key === 'rps')!.value).toBe(
        10000
      );

      const cf = result.nodes.find((n) => n.label === 'CloudFront');
      expect(cf!.tags).toEqual({ team: 'Platform' });
      expect(cf!.properties.find((p) => p.key === 'cache-hit')!.value).toBe(80);

      const api = result.nodes.find((n) => n.label === 'APIServer');
      expect(api!.groupId).toBe('[api pods]');
      expect(api!.properties.find((p) => p.key === 'instances')!.value).toBe(3);

      const purchase = result.nodes.find((n) => n.label === 'PurchaseMS');
      expect(purchase!.groupId).toBe('[commerce pods]');

      // Groups
      expect(result.groups).toHaveLength(2);
      expect(result.groups[0].label).toBe('API Pods');
      expect(result.groups[1].label).toBe('Commerce Pods');

      // Edges: edge->CF, CF->CA, CA->ALB, ALB->/api->[API Pods], ALB->/purchase->[Commerce Pods], ALB->/static->Static
      expect(result.edges).toHaveLength(6);

      const albEdges = result.edges.filter((e) => e.sourceId === 'alb');
      expect(albEdges).toHaveLength(3);
      expect(albEdges[0].label).toBe('/api');
      expect(albEdges[0].split).toBe(60);
      expect(albEdges[1].label).toBe('/purchase');
      expect(albEdges[1].split).toBe(30);
      expect(albEdges[2].label).toBe('/static');
      expect(albEdges[2].split).toBe(10);
    });
  });

  describe('serverless properties (Epic 77)', () => {
    it('parses concurrency, duration-ms, cold-start-ms as numeric values', () => {
      const result = parseInfra(`
infra

ProcessOrder
  concurrency: 1000
  duration-ms: 200
  cold-start-ms: 250
  -> DB
`);
      expect(result.error).toBeNull();
      const node = result.nodes.find((n) => n.label === 'ProcessOrder');
      expect(node).toBeDefined();
      expect(node!.properties.find((p) => p.key === 'concurrency')!.value).toBe(
        1000
      );
      expect(node!.properties.find((p) => p.key === 'duration-ms')!.value).toBe(
        200
      );
      expect(
        node!.properties.find((p) => p.key === 'cold-start-ms')!.value
      ).toBe(250);
      // No unknown property warnings
      const unknownWarnings = result.diagnostics.filter((d) =>
        d.message.includes('Unknown property')
      );
      expect(unknownWarnings).toHaveLength(0);
    });

    it('emits diagnostic when concurrency used with instances', () => {
      const result = parseInfra(`
infra

Lambda
  concurrency: 1000
  instances: 3
`);
      const warnings = result.diagnostics.filter((d) =>
        d.message.includes('mutually exclusive')
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toContain('instances');
      // Still parses — warning, not error
      expect(result.nodes).toHaveLength(1);
    });

    it('emits diagnostic when concurrency used with max-rps', () => {
      const result = parseInfra(`
infra

Lambda
  concurrency: 500
  max-rps: 2000
`);
      const warnings = result.diagnostics.filter((d) =>
        d.message.includes('mutually exclusive')
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toContain('max-rps');
    });

    it('emits diagnostic mentioning both when concurrency used with instances and max-rps', () => {
      const result = parseInfra(`
infra

Lambda
  concurrency: 500
  instances: 2
  max-rps: 1000
`);
      const warnings = result.diagnostics.filter((d) =>
        d.message.includes('mutually exclusive')
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toContain('instances');
      expect(warnings[0].message).toContain('max-rps');
    });

    it('no diagnostic when concurrency used alone', () => {
      const result = parseInfra(`
infra

Lambda
  concurrency: 1000
  duration-ms: 200
`);
      const warnings = result.diagnostics.filter((d) =>
        d.message.includes('mutually exclusive')
      );
      expect(warnings).toHaveLength(0);
    });
  });

  describe('queue properties (Epic 78)', () => {
    it('parses buffer, drain-rate, retention-hours, partitions as numeric values', () => {
      const result = parseInfra(`
infra

OrderQueue
  buffer: 100000
  drain-rate: 500
  retention-hours: 72
  partitions: 6
  -> OrderProcessor
`);
      expect(result.error).toBeNull();
      const node = result.nodes.find((n) => n.label === 'OrderQueue');
      expect(node).toBeDefined();
      expect(node!.properties.find((p) => p.key === 'buffer')!.value).toBe(
        100000
      );
      expect(node!.properties.find((p) => p.key === 'drain-rate')!.value).toBe(
        500
      );
      expect(
        node!.properties.find((p) => p.key === 'retention-hours')!.value
      ).toBe(72);
      expect(node!.properties.find((p) => p.key === 'partitions')!.value).toBe(
        6
      );
      const unknownWarnings = result.diagnostics.filter((d) =>
        d.message.includes('Unknown property')
      );
      expect(unknownWarnings).toHaveLength(0);
    });

    it('emits diagnostic when buffer used with max-rps', () => {
      const result = parseInfra(`
infra

Queue
  buffer: 100000
  max-rps: 5000
`);
      const warnings = result.diagnostics.filter((d) =>
        d.message.includes('capacity models')
      );
      expect(warnings).toHaveLength(1);
      expect(result.nodes).toHaveLength(1);
    });

    it('no diagnostic when buffer used alone', () => {
      const result = parseInfra(`
infra

Queue
  buffer: 50000
  drain-rate: 1000
`);
      const warnings = result.diagnostics.filter((d) =>
        d.message.includes('capacity models')
      );
      expect(warnings).toHaveLength(0);
    });
  });

  describe('comments and blank lines', () => {
    it('skips comments', () => {
      const result = parseInfra(`
infra Test
`);
      expect(result.title).toBe('Test');
    });

    it('handles blank lines between components', () => {
      const result = parseInfra(`
infra

edge
  rps: 1000

CDN
  cache-hit: 80%
`);
      expect(result.nodes).toHaveLength(2);
    });
  });

  describe('fanout multiplier (pipe metadata)', () => {
    it('parses simple connection with fanout via pipe metadata', () => {
      const result = parseInfra(`
infra

edge
  rps: 100
  -> API | fanout: 5
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].fanout).toBe(5);
      expect(result.edges[0].split).toBeNull();
      expect(result.edges[0].targetId).toBe('api');
    });

    it('parses connection with both split and fanout in pipe metadata', () => {
      const result = parseInfra(`
infra

edge
  rps: 100
  -> B | split: 50%, fanout: 3
  -> C | split: 50%
`);
      const edgeB = result.edges.find((e) => e.targetId === 'b')!;
      const edgeC = result.edges.find((e) => e.targetId === 'c')!;
      expect(edgeB.split).toBe(50);
      expect(edgeB.fanout).toBe(3);
      expect(edgeC.split).toBe(50);
      expect(edgeC.fanout).toBeNull();
    });

    it('parses labeled connection with fanout via pipe metadata', () => {
      const result = parseInfra(`
infra

edge
  rps: 100
  -query-> Shards | fanout: 10
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].label).toBe('query');
      expect(result.edges[0].fanout).toBe(10);
      expect(result.edges[0].targetId).toBe('shards');
    });

    it('parses connection without fanout — fanout is null (regression)', () => {
      const result = parseInfra(`
infra

edge
  rps: 100
  -> API
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].fanout).toBeNull();
    });

    it('emits error for deprecated x5 fanout syntax on simple connection', () => {
      const result = parseInfra(`
infra

edge
  rps: 100
  -> Database x5
`);
      expect(result.error).toContain(
        "'x5' fanout syntax is no longer supported"
      );
      expect(result.error).toContain('fanout: 5');
    });

    it('emits error for deprecated xN fanout syntax on labeled connection', () => {
      const result = parseInfra(`
infra

edge
  rps: 100
  -query-> Shards x10
`);
      expect(result.error).toContain(
        "'x10' fanout syntax is no longer supported"
      );
      expect(result.error).toContain('fanout: 10');
    });
  });

  describe('line numbers', () => {
    it('tracks line numbers on nodes and edges', () => {
      const result = parseInfra(`infra

edge
  rps: 1000
  -> CDN

CDN
  cache-hit: 80%`);
      const edgeNode = result.nodes.find((n) => n.isEdge);
      expect(edgeNode!.lineNumber).toBe(3);
      expect(edgeNode!.properties[0].lineNumber).toBe(4);
      expect(result.edges[0].lineNumber).toBe(5);

      const cdn = result.nodes.find((n) => n.label === 'CDN');
      expect(cdn!.lineNumber).toBe(7);
    });
  });

  describe('hyphenated node names', () => {
    it('parses node declarations with hyphens', () => {
      const result = parseInfra(`
infra

api-gateway
  max-rps: 1000

my-service-v2
  latency-ms: 10
`);
      expect(result.error).toBeNull();
      const gw = result.nodes.find((n) => n.id === 'api-gateway');
      const svc = result.nodes.find((n) => n.id === 'my-service-v2');
      expect(gw).toBeDefined();
      expect(gw!.label).toBe('api-gateway');
      expect(svc).toBeDefined();
      expect(svc!.label).toBe('my-service-v2');
    });

    it('resolves connections to hyphenated node names', () => {
      const result = parseInfra(`
infra

edge
  rps: 1000
  -> api-gateway

api-gateway
  max-rps: 5000
  -> auth-service

auth-service
  max-rps: 2000
`);
      expect(result.error).toBeNull();
      expect(result.edges).toHaveLength(2);
      expect(result.edges[0].targetId).toBe('api-gateway');
      expect(result.edges[1].sourceId).toBe('api-gateway');
      expect(result.edges[1].targetId).toBe('auth-service');
    });

    it('parses labeled connections to hyphenated node names', () => {
      const result = parseInfra(`
infra

edge
  rps: 100
  -query-> search-service

search-service
  max-rps: 5000
`);
      expect(result.error).toBeNull();
      expect(result.edges[0].label).toBe('query');
      expect(result.edges[0].targetId).toBe('search-service');
    });

    it('parses hyphenated node names inside a group', () => {
      const result = parseInfra(`
infra

[Shards]
  instances: 3

  shard-primary
    max-rps: 5000

  shard-replica
    max-rps: 5000
`);
      expect(result.error).toBeNull();
      const primary = result.nodes.find((n) => n.id === 'shard-primary');
      const replica = result.nodes.find((n) => n.id === 'shard-replica');
      expect(primary).toBeDefined();
      expect(primary!.groupId).toBe('[shards]');
      expect(replica).toBeDefined();
      expect(replica!.groupId).toBe('[shards]');
    });
  });

  describe('description field', () => {
    it('parses description on a node', () => {
      const result = parseInfra(`
infra
APIServer
  description: Handles all REST API calls
`);
      expect(result.nodes[0].description).toEqual([
        'Handles all REST API calls',
      ]);
      expect(result.nodes[0].properties).toHaveLength(0);
    });

    it('description with colon in value', () => {
      const result = parseInfra(`
infra
AuthService
  description: Handles auth: JWT and sessions
`);
      expect(result.nodes[0].description).toEqual([
        'Handles auth: JWT and sessions',
      ]);
    });

    it('description does not go into properties array', () => {
      const result = parseInfra(`
infra
APIServer
  description: My service
  max-rps: 500
`);
      expect(result.nodes[0].description).toEqual(['My service']);
      expect(result.nodes[0].properties).toHaveLength(1);
      expect(result.nodes[0].properties[0].key).toBe('max-rps');
    });

    it('description on edge node is silently ignored', () => {
      const result = parseInfra(`
infra
edge
  rps: 1000
  description: This is the edge
  -> APIServer
`);
      const edgeNode = result.nodes.find((n) => n.isEdge);
      expect(edgeNode?.description).toBeUndefined();
      expect(result.diagnostics).toHaveLength(0);
    });

    it('no unknown-property warning for description', () => {
      const result = parseInfra(`
infra
internet
  -> MyService
MyService
  description: Does things
`);
      expect(result.diagnostics).toHaveLength(0);
    });

    it('keywordless prose inside a component is NOT promoted to a description (DD-2)', () => {
      const result = parseInfra(`
infra
APIServer
  Handles all REST API calls
`);
      expect(result.nodes[0].description).toBeUndefined();
      expect(
        result.diagnostics.some((d) => d.code === 'E_UNRECOGNIZED_LINE')
      ).toBe(true);
    });
  });

  describe('SLO chart-level options', () => {
    it('parses slo-availability as chart option', () => {
      const result = parseInfra(`
infra
slo-availability 99.9%
`);
      expect(result.options['slo-availability']).toBe('99.9%');
      expect(result.error).toBeNull();
    });

    it('parses slo-p90-latency-ms as chart option', () => {
      const result = parseInfra(`
infra
slo-p90-latency-ms 200
`);
      expect(result.options['slo-p90-latency-ms']).toBe('200');
      expect(result.error).toBeNull();
    });

    it('parses slo-warning-margin as chart option', () => {
      const result = parseInfra(`
infra
slo-warning-margin 10%
`);
      expect(result.options['slo-warning-margin']).toBe('10%');
      expect(result.error).toBeNull();
    });

    it('parses per-node slo-availability into node properties', () => {
      const result = parseInfra(`
infra
API
  slo-availability: 99%
`);
      const apiNode = result.nodes.find((n) => n.label === 'API');
      const sloProp = apiNode?.properties.find(
        (p) => p.key === 'slo-availability'
      );
      // PROPERTY_RE already captures per-node SLO keys; % is stripped to number by parsePropertyValue
      expect(sloProp).toBeDefined();
      expect(Number(sloProp!.value)).toBe(99);
    });

    it('no unknown-property warning for per-node slo-availability', () => {
      const result = parseInfra(`
infra
internet
  -> API
API
  slo-availability: 99%
`);
      expect(result.diagnostics).toHaveLength(0);
    });

    it('no unknown-property warning for per-node slo-p90-latency-ms', () => {
      const result = parseInfra(`
infra
internet
  -> API
API
  slo-p90-latency-ms: 200
`);
      expect(result.diagnostics).toHaveLength(0);
    });

    it('no unknown-property warning for per-node slo-warning-margin', () => {
      const result = parseInfra(`
infra
internet
  -> API
API
  slo-warning-margin: 10%
`);
      expect(result.diagnostics).toHaveLength(0);
    });

    it('all three SLO keys coexist without warnings', () => {
      const result = parseInfra(`
infra
slo-availability 99%
slo-p90-latency-ms 200
slo-warning-margin 5%

internet
  -> API

API
  max-rps: 1000
  slo-availability: 95%
`);
      expect(result.options['slo-availability']).toBe('99%');
      expect(result.options['slo-p90-latency-ms']).toBe('200');
      expect(result.options['slo-warning-margin']).toBe('5%');
      expect(result.diagnostics).toHaveLength(0);
    });
  });

  describe('async arrows (Task 3.1)', () => {
    it('parses ~> as async edge', () => {
      const result = parseInfra(`
infra

API
  ~> Database
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].async).toBe(true);
      expect(result.edges[0].label).toBe('');
      expect(result.edges[0].targetId).toBe('database');
    });

    it('parses ~label~> as async labeled edge', () => {
      const result = parseInfra(`
infra

OrderService
  ~emit order~> EventBus
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].async).toBe(true);
      expect(result.edges[0].label).toBe('emit order');
      expect(result.edges[0].targetId).toBe('eventbus');
    });

    it('parses -> as sync edge (regression)', () => {
      const result = parseInfra(`
infra

API
  -> Database
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].async).toBe(false);
      expect(result.edges[0].label).toBe('');
    });

    it('parses -label-> as sync labeled edge (regression)', () => {
      const result = parseInfra(`
infra

ALB
  -/api-> API
`);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].async).toBe(false);
      expect(result.edges[0].label).toBe('/api');
    });

    it('async edge with split metadata', () => {
      const result = parseInfra(`
infra

API
  ~> QueueA | split: 60%
  ~> QueueB | split: 40%
`);
      expect(result.edges).toHaveLength(2);
      expect(result.edges[0].async).toBe(true);
      expect(result.edges[0].split).toBe(60);
      expect(result.edges[1].async).toBe(true);
      expect(result.edges[1].split).toBe(40);
    });
  });

  describe('group metadata cascading (Task 3.5a)', () => {
    it('cascades group metadata to children', () => {
      const result = parseInfra(`
infra

[Backend] | t: Engineering
  OrderAPI
`);
      const node = result.nodes.find((n) => n.label === 'OrderAPI');
      expect(node).toBeDefined();
      expect(node!.tags.t).toBe('Engineering');
    });

    it('node-level metadata overrides group metadata', () => {
      const result = parseInfra(`
infra

[Backend] | t: Engineering
  OrderAPI | t: Platform
`);
      const node = result.nodes.find((n) => n.label === 'OrderAPI');
      expect(node).toBeDefined();
      expect(node!.tags.t).toBe('Platform');
    });

    it('group without metadata does not add tags to children (regression)', () => {
      const result = parseInfra(`
infra

[Backend]
  OrderAPI
`);
      const node = result.nodes.find((n) => n.label === 'OrderAPI');
      expect(node).toBeDefined();
      expect(Object.keys(node!.tags)).toHaveLength(0);
    });

    it('group metadata with multiple keys', () => {
      const result = parseInfra(`
infra

[Backend] | t: Engineering, env: Prod
  OrderAPI
`);
      const node = result.nodes.find((n) => n.label === 'OrderAPI');
      expect(node).toBeDefined();
      expect(node!.tags.t).toBe('Engineering');
      expect(node!.tags.env).toBe('Prod');
    });

    it('group metadata stored on group object', () => {
      const result = parseInfra(`
infra

[Backend] | t: Engineering
  OrderAPI
`);
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].metadata).toEqual({ t: 'Engineering' });
    });
  });

  describe('universal alias syntax (TD-18)', () => {
    it('extracts alias from component declaration', () => {
      const result = parseInfra(`
infra
GatewayService as gw
  -routes-> OrderService
OrderService as os
`);
      expect(
        result.diagnostics.filter((d) => d.severity === 'error')
      ).toHaveLength(0);
      expect(result.nodes.map((n) => n.label)).toEqual([
        'GatewayService',
        'OrderService',
      ]);
    });

    it('resolves alias in connection target', () => {
      const result = parseInfra(`
infra
PaymentService as ps
OrderAPI as oa
  -routes-> ps
`);
      expect(result.edges).toHaveLength(1);
      const ps = result.nodes.find((n) => n.label === 'PaymentService');
      expect(ps).toBeDefined();
      expect(result.edges[0].targetId).toBe(ps!.id);
    });

    it('extracts alias from group declaration', () => {
      const result = parseInfra(`
infra
[API Pods] as pods
  Worker
`);
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0].label).toBe('API Pods');
    });

    it('aliases do not leak across separate parse calls', () => {
      const a = parseInfra(`
infra
GatewayService as gw
`);
      expect(a.nodes.find((n) => n.label === 'GatewayService')).toBeDefined();
      const b = parseInfra(`
infra
gw
  -routes-> Foo
`);
      // `gw` was never declared — treated as a literal node name.
      expect(b.nodes.find((n) => n.label === 'gw')).toBeDefined();
      expect(b.nodes.find((n) => n.label === 'GatewayService')).toBeUndefined();
    });

    it('quoted display name + as-alias declares one node (not "Unexpected line")', () => {
      const result = parseInfra(`
infra
"Web App" as web
  latency-ms: 10
internet
  -> web
`);
      expect(
        result.diagnostics.filter((d) => d.severity === 'error')
      ).toHaveLength(0);
      // Exactly one node carries the display label + its property — the quoted
      // declaration is no longer rejected and re-created as a bare stub.
      const web = result.nodes.filter((n) => n.label === 'Web App');
      expect(web).toHaveLength(1);
      expect(web[0].properties.map((p) => p.key)).toContain('latency-ms');
      expect(result.nodes.find((n) => n.label === 'web')).toBeUndefined();
    });

    it('resolves a quoted-node alias whose slug differs from the alias', () => {
      // "Post DB" slugs to `post db`; the edge references the alias `pdb`. The
      // bare reference must merge into the declared node, not spawn a stub.
      const result = parseInfra(`
infra
"Post DB" as pdb
  uptime: 99.99%
internet
  -> pdb
`);
      const dbs = result.nodes.filter((n) => n.label === 'Post DB');
      expect(dbs).toHaveLength(1);
      expect(result.nodes.find((n) => n.label === 'pdb')).toBeUndefined();
      expect(result.edges[0].targetId).toBe(dbs[0].id);
    });

    it('does not warn "names differ only in case" for an alias reference', () => {
      const result = parseInfra(`
infra
"Web App" as web
internet
  -> web
web
  -> internet
`);
      expect(
        result.diagnostics.filter(
          (d) => d.code === 'E_NAME_MERGED' || /differ only/.test(d.message)
        )
      ).toHaveLength(0);
    });
  });

  describe('chart-type keyword as a node name (reserved-word collision)', () => {
    it('accepts a bare node line named like a chart type after line 1', () => {
      // `timeline`, `gantt`, etc. are chart-type keywords; used as an alias /
      // edge-block header they must parse as nodes, not a nested declaration.
      const result = parseInfra(`
infra
"Timeline Service" as timeline
internet
  -> timeline
timeline
  -> internet
`);
      expect(
        result.diagnostics.filter((d) => d.severity === 'error')
      ).toHaveLength(0);
      expect(result.error).toBeNull();
    });

    it('still errors when the FIRST line is the wrong chart type', () => {
      const result = parseInfra('sequence\ntimeline');
      expect(result.error).toContain("Expected chart type 'infra'");
    });
  });

  describe('indented tag assignment', () => {
    it('attaches an indented `t: Tier` line as a tag, not description', () => {
      const result = parseInfra(`
infra
tag Tier as t
  Edge blue
  Data teal
"Redis Cache" as redis
  t: Data
  latency-ms: 2
internet
  -> redis
`);
      const redis = result.nodes.find((n) => n.label === 'Redis Cache');
      expect(redis).toBeDefined();
      expect(redis!.tags).toEqual({ tier: 'Data' });
      // The tag line must not leak into the description.
      expect(JSON.stringify(redis!.description ?? [])).not.toContain('t: Data');
    });

    it('indented and same-line tag forms produce identical tags', () => {
      const indented = parseInfra(`
infra
tag Tier as t
  Edge blue
CDN as cdn
  t: Edge
`).nodes.find((n) => n.label === 'CDN');
      const sameline = parseInfra(`
infra
tag Tier as t
  Edge blue
CDN as cdn t: Edge
`).nodes.find((n) => n.label === 'CDN');
      expect(indented!.tags).toEqual(sameline!.tags);
    });
  });

  describe('reachability lint', () => {
    const reach = (diags: { code?: string }[]) =>
      diags.filter(
        (d) => d.code === 'W_INFRA_UNREACHABLE' || d.code === 'W_INFRA_NO_ENTRY'
      );

    it('no warnings when every node traces back to an entry', () => {
      const result = parseInfra(`
infra
internet
  -> gw
gw
  -> svc
svc
  -> db
db
`);
      expect(reach(result.diagnostics)).toHaveLength(0);
    });

    it('warns on a node with no path from an entry', () => {
      const result = parseInfra(`
infra
internet
  -> gw
gw
  -> svc
svc
orphan
`);
      const w = reach(result.diagnostics);
      expect(w).toHaveLength(1);
      expect(w[0].code).toBe('W_INFRA_UNREACHABLE');
      expect(w[0].message).toContain('orphan');
      expect(w[0].severity).toBe('warning');
    });

    it('flags a node that only feeds others but receives nothing', () => {
      // worker emits to sink but nothing routes to worker → both dead
      const result = parseInfra(`
infra
internet
  -> gw
gw
worker
  -> sink
sink
`);
      const labels = reach(result.diagnostics).map((d) => d.message);
      expect(labels.some((m) => m.includes('worker'))).toBe(true);
      expect(labels.some((m) => m.includes('sink'))).toBe(true);
    });

    it('an edge to a [Group] makes every child reachable', () => {
      const result = parseInfra(`
infra
internet
  -> [API]
[API]
  gw
  svc
`);
      expect(reach(result.diagnostics)).toHaveLength(0);
    });

    it('emits a single no-entry warning when there is no internet/edge node', () => {
      const result = parseInfra(`
infra
gw
  -> svc
svc
`);
      const w = reach(result.diagnostics);
      expect(w).toHaveLength(1);
      expect(w[0].code).toBe('W_INFRA_NO_ENTRY');
    });

    it('does not warn for the entry node itself', () => {
      const result = parseInfra(`
infra
internet
  -> gw
gw
`);
      expect(reach(result.diagnostics)).toHaveLength(0);
    });
  });

  describe('split-sum warning', () => {
    const splits = (diags: { code?: string }[]) =>
      diags.filter((d) => d.code === 'W_INFRA_SPLIT_SUM');

    it('warns when fully declared sync splits do not sum to 100%', () => {
      const result = parseInfra(`
infra

edge
  rps: 1000
  -> LB

LB
  -> A split: 50%
  -> B split: 30%

A
B
`);
      const w = splits(result.diagnostics);
      expect(w).toHaveLength(1);
      expect((w[0] as { message: string }).message).toContain('80%');
    });

    it('warns when partially declared sync splits exceed 100%', () => {
      const result = parseInfra(`
infra

edge
  rps: 1000
  -> LB

LB
  -> A split: 80%
  -> B split: 40%
  -> C

A
B
C
`);
      expect(splits(result.diagnostics)).toHaveLength(1);
    });

    it('does not warn when sync splits sum to 100%', () => {
      const result = parseInfra(`
infra

edge
  rps: 1000
  -> LB

LB
  -> A split: 70%
  -> B split: 30%

A
B
`);
      expect(splits(result.diagnostics)).toHaveLength(0);
    });

    it('does not warn on a partial declaration under 100%', () => {
      const result = parseInfra(`
infra

edge
  rps: 1000
  -> LB

LB
  -> A split: 70%
  -> B

A
B
`);
      expect(splits(result.diagnostics)).toHaveLength(0);
    });

    it('excludes async edges from the sum', () => {
      const result = parseInfra(`
infra

edge
  rps: 1000
  -> Checkout

Checkout
  -> OrderDB split: 100%
  ~OrderPlaced~> EventBus split: 100%

OrderDB
EventBus
`);
      expect(splits(result.diagnostics)).toHaveLength(0);
    });
  });
  describe('declaration-line names — hyphenated keys and wrong-language suffixes', () => {
    const codes = (r: ReturnType<typeof parseInfra>) =>
      r.diagnostics.map((d) => d.code);
    const msgs = (r: ReturnType<typeof parseInfra>) =>
      r.diagnostics.map((d) => d.message);

    it('keeps the name whole when a property is written on the same line', () => {
      const result = parseInfra(`
infra T

Api Gateway latency-ms: 50
Cache
`);
      expect(result.nodes.map((n) => n.label)).toContain('Api Gateway');
      expect(result.nodes.map((n) => n.label)).not.toContain(
        'Api Gateway latency-'
      );
      expect(msgs(result).join(' ')).toContain(
        "'latency-ms' is a node property"
      );
    });

    it('names the key the author actually wrote, not its tail', () => {
      const result = parseInfra(`
infra T

Api Gateway latency-ms: 50
Cache
`);
      expect(msgs(result).join(' ')).not.toContain("'ms'");
    });

    it('does not store a misplaced property as a tag', () => {
      const result = parseInfra(`
infra T

Api Gateway latency-ms: 50
Cache
`);
      const node = result.nodes.find((n) => n.label === 'Api Gateway')!;
      expect(Object.keys(node.tags ?? {})).not.toContain('latency-ms');
    });

    it('accepts the same line on a quoted reserved-char name', () => {
      const result = parseInfra(`
infra T

"Order | Items" latency-ms: 50
Cache
`);
      expect(result.nodes.map((n) => n.label)).toContain('Order | Items');
      expect(msgs(result).join(' ')).not.toContain('Unexpected line');
    });

    it('gives a quoted name the same is-a warning a bare name gets', () => {
      const bare = parseInfra(`
infra T

Api Gateway is a server
Cache
`);
      const quoted = parseInfra(`
infra T

"Order | Items" is a server
Cache
`);
      for (const r of [bare, quoted]) {
        expect(codes(r)).toContain('W_IS_A_UNSUPPORTED');
        expect(msgs(r).join(' ')).toContain("infra doesn't use 'is a");
        expect(msgs(r).join(' ')).not.toContain('Unexpected line');
      }
      expect(quoted.nodes.map((n) => n.label)).toContain('Order | Items');
      expect(bare.nodes.map((n) => n.label)).toContain('Api Gateway');
    });

    it('strips is-a and alias together on a quoted name', () => {
      const result = parseInfra(`
infra T

"Order | Items" is a server as oi
Cache
oi
  -> Cache
`);
      expect(result.nodes.map((n) => n.label)).toContain('Order | Items');
      expect(result.edges).toHaveLength(1);
    });

    it('leaves ordinary same-line metadata alone', () => {
      const result = parseInfra(`
infra T

Api Gateway color: blue
Cache
`);
      const node = result.nodes.find((n) => n.label === 'Api Gateway')!;
      expect(node.tags?.['color']).toBe('blue');
      expect(msgs(result).join(' ')).not.toContain('node property');
    });
  });
  describe('tag values — quoting and auto-color (§2.2, §1.3)', () => {
    it('peels quotes so a declared value matches its own assignment', () => {
      const result = parseInfra(`
infra T

tag Zone as z
  "High | Risk" red
  Low blue

edge
  -> Api
Api z: "High | Risk"
`);
      expect(result.tagGroups[0]!.values.map((v) => v.name)).toEqual([
        'High | Risk',
        'Low',
      ]);
      expect(
        result.diagnostics.filter((d) =>
          /Invalid tag value|Unknown value/.test(d.message)
        )
      ).toEqual([]);
    });

    it('auto-assigns a color to every bare value, so the group survives', () => {
      const result = parseInfra(`
infra T

tag Zone as z
  High
  Low

edge
  -> Api
Api z: High
`);
      // The legend drops any value with no color, and a group whose entries
      // all drop disappears entirely — silently, before this pass existed.
      expect(result.tagGroups[0]!.values.every((v) => v.color)).toBe(true);
    });

    it('skips a color already claimed explicitly in the same group', () => {
      const result = parseInfra(`
infra T

tag Zone as z
  High
  Low red

edge
  -> Api
Api z: High
`);
      expect(result.tagGroups[0]!.values[0]!.color).not.toBe('red');
      expect(result.tagGroups[0]!.values[1]!.color).toBe('red');
    });
  });
});
