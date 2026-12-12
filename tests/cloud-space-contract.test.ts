import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as cloudSpace from '../src/cloud-space';

// `contract/cloud-space.json` is what a released dgmo was promised by the
// Cloud: the operations `src/cloud-space.ts` calls, the fields it sends and the
// fields it reads. The workspace's `scripts/api-compat.py` reads it at each
// release tag and diffs it against a new Cloud spec (diagrammo/diagrammo#2932),
// so a field read here and missing there is a break no gate sees.
//
// This test drives every export against a fake Cloud and RECORDS, through a
// Proxy over each parsed response body, every field the client touches. The
// recorded calls, sent fields and read fields must equal the manifest's — both
// ways, so a stale manifest entry fails as well as a new read.

const MANIFEST = JSON.parse(
  readFileSync(resolve(__dirname, '../contract/cloud-space.json'), 'utf8')
) as {
  paths: Record<string, Record<string, Op>>;
  components: { schemas: Record<string, Schema> };
};

interface Schema {
  $ref?: string;
  type?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
}
interface Op {
  requestBody?: { content: Record<string, { schema: Schema }> };
  responses: Record<string, { content?: Record<string, { schema: Schema }> }>;
}

const deref = (s: Schema): Schema =>
  s.$ref ? deref(MANIFEST.components.schemas[s.$ref.split('/').pop()!]) : s;

/** Every field path in a schema: `items`, `items[].id`, `folders[].name`. */
function fieldPaths(schema: Schema, prefix = ''): string[] {
  const s = deref(schema);
  if (s.type === 'array' && s.items) return fieldPaths(s.items, `${prefix}[]`);
  return Object.entries(s.properties ?? {}).flatMap(([name, sub]) => {
    const path = prefix ? `${prefix}.${name}` : name;
    return [path, ...fieldPaths(sub, path)];
  });
}

const jsonSchema = (holder: {
  content?: Record<string, { schema: Schema }>;
}): Schema | undefined => holder.content?.['application/json']?.schema;

/** What the manifest promises, keyed `METHOD /path`. */
function promised() {
  const ops: Record<string, { sent: string[]; read: string[] }> = {};
  for (const [path, methods] of Object.entries(MANIFEST.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      const body = op.requestBody && jsonSchema(op.requestBody);
      const read = new Set<string>();
      for (const [status, resp] of Object.entries(op.responses)) {
        const schema = status.startsWith('2') ? jsonSchema(resp) : undefined;
        if (schema) fieldPaths(schema).forEach((f) => read.add(f));
      }
      ops[`${method.toUpperCase()} ${path}`] = {
        sent: body ? fieldPaths(body).sort() : [],
        read: [...read].sort(),
      };
    }
  }
  return ops;
}

// ── the fake Cloud ─────────────────────────────────────────────────────────
// Bodies carry fields the client must NOT need (kind, visibility, role…), as
// the real Cloud sends them; only what is touched counts.

const SPACE = 'sp-1';
const folders = [
  { id: 'f-docs', name: 'Docs', parentId: null },
  { id: 'f-arch', name: 'Arch', parentId: 'f-docs' },
];
const summary = {
  id: 'd-1',
  title: 'System',
  kind: 'diagram',
  visibility: 'private',
  version: 'v-3',
  updatedBy: 'u-1',
  updatedAt: 1760000000000,
  chartType: 'flowchart',
  folderId: 'f-arch',
  contentHash: 'h',
};
const detail = { ...summary, source: 'flowchart\n\nA -> B\n' };

type Answer = { status: number; body: unknown };

function fakeCloud(route: (key: string) => Answer) {
  const calls: { key: string; sent: string[] }[] = [];
  const reads: Record<string, Set<string>> = {};
  const errorReads = new Set<string>();
  const bodies = new Map<string, { key: string; ok: boolean }>();
  let serial = 0;

  const record = (
    into: Set<string>,
    value: unknown,
    prefix: string
  ): unknown => {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value))
      return new Proxy(value, {
        get(target, prop, receiver) {
          const v = Reflect.get(target, prop, receiver);
          return typeof prop === 'string' && /^\d+$/.test(prop)
            ? record(into, v, `${prefix}[]`)
            : v;
        },
      });
    return new Proxy(value as object, {
      get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        // `then`: resolving a promise with the body probes it for a thenable.
        if (typeof prop !== 'string' || prop === 'then') return v;
        const path = prefix ? `${prefix}.${prop}` : prop;
        into.add(path);
        return record(into, v, path);
      },
    });
  };

  const realParse = JSON.parse.bind(JSON);
  vi.spyOn(JSON, 'parse').mockImplementation(((text: string, reviver) => {
    const which = bodies.get(text);
    const value = realParse(text, reviver);
    if (!which) return value;
    const into = which.ok
      ? (reads[which.key] ??= new Set<string>())
      : errorReads;
    return record(into, value, '');
  }) as typeof JSON.parse);

  const fetch = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
      .replace(`/spaces/${SPACE}`, '/spaces/{spaceId}')
      .replace(/\/diagrams\/[^/]+$/, '/diagrams/{diagramId}');
    const key = `${init.method} ${path}`;
    const sent = init.body
      ? Object.keys(realParse(init.body as string)).sort()
      : [];
    calls.push({ key, sent });
    const answer = route(key);
    // A unique text per response (trailing spaces are valid JSON), so the
    // parse spy knows whose body it is.
    const text = JSON.stringify(answer.body) + ' '.repeat(++serial);
    bodies.set(text, { key, ok: answer.status < 300 });
    return {
      ok: answer.status < 300,
      status: answer.status,
      text: async () => text,
    } as Response;
  }) as typeof globalThis.fetch;

  return {
    target: { apiKey: 'dgmo_sk_x_y', spaceId: SPACE, fetch },
    calls,
    reads,
    errorReads,
  };
}

const ok = (body: unknown, status = 200): Answer => ({ status, body });

function happyRoutes(key: string): Answer {
  switch (key) {
    case 'PUT /spaces/{spaceId}/diagrams':
      return ok(detail, 201);
    case 'GET /spaces/{spaceId}/contents':
      return ok({ items: [summary], folders, role: 'editor' });
    case 'GET /spaces/{spaceId}/folders':
      return ok({ items: folders });
    case 'GET /spaces/{spaceId}/diagrams/{diagramId}':
      return ok(detail);
    default:
      throw new Error(`the fake Cloud has no route ${key}`);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('contract/cloud-space.json matches what src/cloud-space.ts uses', () => {
  it('names exactly the exports this test drives', () => {
    // A new export may make a new call this test never sees. Drive it below,
    // then add its name here.
    expect(Object.keys(cloudSpace).sort()).toEqual([
      'CLOUD_API',
      'CloudSpaceError',
      'getSpaceDiagram',
      'listSpaceDiagrams',
      'putSpaceDiagram',
    ]);
  });

  it('calls, sends and reads exactly what the manifest lists', async () => {
    const cloud = fakeCloud(happyRoutes);
    const { target } = cloud;

    await cloudSpace.putSpaceDiagram(target, {
      source: detail.source,
      title: 'System',
      folder: 'Docs/Arch',
    });
    await cloudSpace.getSpaceDiagram(target, { id: 'd-1' });
    await cloudSpace.getSpaceDiagram(target, {
      title: 'System',
      folder: 'Docs/Arch',
    });
    await cloudSpace.listSpaceDiagrams(target);

    const used: Record<string, { sent: string[]; read: string[] }> = {};
    for (const { key, sent } of cloud.calls) {
      const entry = (used[key] ??= { sent: [], read: [] });
      entry.sent = [...new Set([...entry.sent, ...sent])].sort();
    }
    for (const [key, fields] of Object.entries(cloud.reads))
      used[key].read = [...fields].sort();

    expect(used).toEqual(promised());
  });

  it('reads only the manifest Problem fields from a refusal', async () => {
    const cloud = fakeCloud(() => ({
      status: 404,
      body: {
        type: 'about:blank',
        title: 'Not found',
        status: 404,
        code: 'not_found',
      },
    }));
    await expect(
      cloudSpace.getSpaceDiagram(cloud.target, { id: 'd-1' })
    ).rejects.toThrow(/Not found \(404\): Not found/);

    expect([...cloud.errorReads].sort()).toEqual(
      fieldPaths(MANIFEST.components.schemas.Problem).sort()
    );
  });
});
