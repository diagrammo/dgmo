import { describe, it, expect } from 'vitest';
import { runCloudCommand, type CloudIo } from '../src/cli-cloud';

// `dgmo put` / `get` / `ls` against a mocked HTTP layer (#1093). Each test
// scripts the Cloud API's answers by `METHOD path` and records every request,
// so what the command SENT is asserted as well as what it printed.

const API = 'https://api.diagrammo.app';
const KEY = 'dgmo_sk_lookup_secret';
const SOURCE = 'flowchart\n\nStart -> End\n';

const folders = [
  { id: 'f-docs', name: 'Docs', parentId: null },
  { id: 'f-arch', name: 'Arch', parentId: 'f-docs' },
];
const summary = {
  id: 'd-1',
  title: 'System',
  visibility: 'private',
  version: 'v-3',
  updatedBy: 'u-1',
  updatedAt: 1760000000000,
  chartType: 'flowchart',
  folderId: 'f-arch',
  contentHash: 'h',
};
const contents = { items: [summary], folders, role: 'editor' };
const detail = { ...summary, contentHash: undefined, source: SOURCE };

type Answer = { status: number; body?: unknown };

function harness(
  routes: Record<string, Answer | (() => Answer)>,
  opts: {
    env?: Record<string, string | undefined>;
    files?: Record<string, string>;
  } = {}
) {
  const requests: {
    method: string;
    url: string;
    headers: Record<string, string>;
    body?: unknown;
  }[] = [];
  const out: string[] = [];
  const err: string[] = [];
  const io: CloudIo = {
    env: opts.env ?? { DGMO_API_KEY: KEY },
    fetch: (async (url: string, init: RequestInit) => {
      const method = init.method ?? 'GET';
      requests.push({
        method,
        url,
        headers: init.headers as Record<string, string>,
        body: init.body ? JSON.parse(init.body as string) : undefined,
      });
      const route = routes[`${method} ${url.slice(API.length)}`];
      if (!route) throw new Error(`unexpected ${method} ${url}`);
      const a = typeof route === 'function' ? route() : route;
      return new Response(
        a.body === undefined ? null : JSON.stringify(a.body),
        {
          status: a.status,
          headers: { 'content-type': 'application/json' },
        }
      );
    }) as typeof fetch,
    readFile: (p) => {
      const f = (opts.files ?? { 'system.dgmo': SOURCE })[p];
      if (f === undefined) throw new Error('ENOENT');
      return f;
    },
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
  };
  return { io, requests, out: () => out.join(''), err: () => err.join('') };
}

const CONTENTS = {
  'GET /spaces/s-1/contents': { status: 200, body: contents },
  'GET /spaces/s-1/folders': { status: 200, body: { items: folders } },
};

describe('dgmo put', () => {
  it('creates a diagram (201) in a nested folder, keyed by folder + title', async () => {
    const h = harness({
      ...CONTENTS,
      'PUT /spaces/s-1/diagrams': {
        status: 201,
        body: { ...detail, id: 'd-new', title: 'system', version: 'v-1' },
      },
    });
    const code = await runCloudCommand(
      'put',
      ['system.dgmo', '--space', 's-1', '--folder', 'docs/arch', '--json'],
      h.io
    );
    expect(code).toBe(0);
    const put = h.requests.find((r) => r.method === 'PUT')!;
    expect(put.url).toBe(`${API}/spaces/s-1/diagrams`);
    expect(put.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(put.headers['x-diagrammo-client']).toMatch(/^dgmo\/\d+\.\d+\.\d+/);
    // The server resolves the path: a write never lists the space (#2414).
    expect(h.requests.map((r) => r.method)).toEqual(['PUT']);
    expect(put.body).toEqual({
      title: 'system',
      source: SOURCE,
      chartType: 'flowchart',
      folder: 'docs/arch',
    });
    expect(JSON.parse(h.out())).toEqual({
      success: true,
      action: 'created',
      id: 'd-new',
      title: 'system',
      folder: 'docs/arch',
      version: 'v-1',
    });
  });

  it('updates the existing diagram (200) at the space root with --title', async () => {
    const h = harness({
      ...CONTENTS,
      'PUT /spaces/s-1/diagrams': {
        status: 200,
        body: { ...detail, folderId: null },
      },
    });
    const code = await runCloudCommand(
      'put',
      ['system.dgmo', '--space', 's-1', '--title', 'System'],
      h.io
    );
    expect(code).toBe(0);
    const put = h.requests.find((r) => r.method === 'PUT')!;
    expect(put.body).toMatchObject({ title: 'System', folder: '' });
    expect(h.out()).toBe('updated System (d-1)\n');
  });

  it('reports the 404 the server gives a folder the space does not have', async () => {
    const h = harness({
      'PUT /spaces/s-1/diagrams': {
        status: 404,
        body: {
          title: 'Not Found',
          detail: 'No folder "Docs/Nope" in this space',
        },
      },
    });
    const code = await runCloudCommand(
      'put',
      ['system.dgmo', '--space', 's-1', '--folder', 'Docs/Nope', '--json'],
      h.io
    );
    expect(code).toBe(1);
    expect(JSON.parse(h.out())).toMatchObject({ success: false, status: 404 });
  });

  it('exits non-zero on a 409 and says to run it again', async () => {
    const h = harness({
      ...CONTENTS,
      'PUT /spaces/s-1/diagrams': {
        status: 409,
        body: {
          title: 'Conflict',
          detail: 'Another write to this diagram landed first — retry.',
        },
      },
    });
    const code = await runCloudCommand(
      'put',
      ['system.dgmo', '--space', 's-1', '--json'],
      h.io
    );
    expect(code).toBe(1);
    const res = JSON.parse(h.out());
    expect(res).toMatchObject({ success: false, status: 409 });
    expect(res.error).toContain('Try again');
    expect(res.error).not.toContain('..');
  });
});

describe('dgmo get', () => {
  it('prints the source of the diagram found by folder + title', async () => {
    const h = harness({
      ...CONTENTS,
      'GET /spaces/s-1/diagrams/d-1': { status: 200, body: detail },
    });
    const code = await runCloudCommand(
      'get',
      ['--space', 's-1', '--folder', 'Docs/Arch', '--title', 'System'],
      h.io
    );
    expect(code).toBe(0);
    expect(h.out()).toBe(SOURCE);
  });

  it('reads by --id, and --json carries the source and its place', async () => {
    const h = harness({
      ...CONTENTS,
      'GET /spaces/s-1/diagrams/d-1': { status: 200, body: detail },
    });
    const code = await runCloudCommand(
      'get',
      ['--space', 's-1', '--id', 'd-1', '--json'],
      h.io
    );
    expect(code).toBe(0);
    expect(JSON.parse(h.out())).toEqual({
      success: true,
      id: 'd-1',
      title: 'System',
      folder: 'Docs/Arch',
      chartType: 'flowchart',
      version: 'v-3',
      updatedAt: 1760000000000,
      source: SOURCE,
    });
  });

  it('exits non-zero on a 404 for the diagram', async () => {
    const h = harness({
      ...CONTENTS,
      'GET /spaces/s-1/diagrams/gone': {
        status: 404,
        body: { title: 'Not Found' },
      },
    });
    const code = await runCloudCommand(
      'get',
      ['--space', 's-1', '--id', 'gone'],
      h.io
    );
    expect(code).toBe(1);
    expect(h.out()).toBe('');
    expect(h.err()).toContain('Not found (404)');
  });

  it('exits non-zero when no diagram has that title in that folder', async () => {
    const h = harness({ ...CONTENTS });
    const code = await runCloudCommand(
      'get',
      ['--space', 's-1', '--title', 'System', '--json'],
      h.io
    );
    expect(code).toBe(1);
    expect(JSON.parse(h.out())).toMatchObject({ success: false, status: 404 });
  });
});

describe('dgmo get matches folder + title the way the server does', () => {
  it('finds a title whose case differs from the stored one (COLLATE NOCASE)', async () => {
    const h = harness({
      ...CONTENTS,
      'GET /spaces/s-1/diagrams/d-1': { status: 200, body: detail },
    });
    // `put system.dgmo` defaults the title to `system`, and the server's
    // case-insensitive upsert updates `System`; reading it back must work.
    const code = await runCloudCommand(
      'get',
      ['--space', 's-1', '--folder', 'docs/arch', '--title', 'system'],
      h.io
    );
    expect(code).toBe(0);
    expect(h.out()).toBe(SOURCE);
  });

  it('folds ASCII only, as SQLite NOCASE does', async () => {
    const h = harness({
      'GET /spaces/s-1/contents': {
        status: 200,
        body: {
          ...contents,
          items: [{ ...summary, title: 'Ärger', folderId: null }],
        },
      },
    });
    const code = await runCloudCommand(
      'get',
      ['--space', 's-1', '--title', 'ärger'],
      h.io
    );
    expect(code).toBe(1);
    expect(h.err()).toContain('No diagram titled');
  });

  it("treats a root row stored with folderId '' as the space root", async () => {
    const h = harness({
      'GET /spaces/s-1/contents': {
        status: 200,
        body: {
          ...contents,
          items: [{ ...summary, folderId: '' }],
          folders: [{ id: 'f-top', name: 'Top', parentId: '' }],
        },
      },
      'GET /spaces/s-1/diagrams/d-1': {
        status: 200,
        body: { ...detail, folderId: '' },
      },
    });
    const code = await runCloudCommand(
      'get',
      ['--space', 's-1', '--title', 'System', '--json'],
      h.io
    );
    expect(code).toBe(0);
    expect(JSON.parse(h.out())).toMatchObject({ id: 'd-1', folder: '' });
    const ls = harness({
      'GET /spaces/s-1/contents': {
        status: 200,
        body: {
          ...contents,
          items: [{ ...summary, folderId: 'f-top' }],
          folders: [{ id: 'f-top', name: 'Top', parentId: '' }],
        },
      },
    });
    expect(await runCloudCommand('ls', ['--space', 's-1'], ls.io)).toBe(0);
    expect(ls.out()).toBe('Top/System\td-1\n');
  });
});

describe('dgmo ls', () => {
  it('lists every diagram with its folder path', async () => {
    const h = harness({ ...CONTENTS });
    const code = await runCloudCommand(
      'ls',
      ['--space', 's-1', '--json'],
      h.io
    );
    expect(code).toBe(0);
    expect(JSON.parse(h.out())).toEqual({
      success: true,
      diagrams: [
        {
          id: 'd-1',
          title: 'System',
          folder: 'Docs/Arch',
          chartType: 'flowchart',
          version: 'v-3',
          updatedAt: 1760000000000,
        },
      ],
    });
  });
});

describe('failures and the key', () => {
  it('exits non-zero on a 401 and names DGMO_API_KEY', async () => {
    const h = harness({
      'GET /spaces/s-1/contents': {
        status: 401,
        body: { title: 'Unauthorized' },
      },
    });
    const code = await runCloudCommand(
      'ls',
      ['--space', 's-1', '--json'],
      h.io
    );
    expect(code).toBe(1);
    const res = JSON.parse(h.out());
    expect(res).toMatchObject({ success: false, status: 401 });
    expect(res.error).toContain('DGMO_API_KEY');
  });

  it('refuses to run with no DGMO_API_KEY and sends nothing', async () => {
    const h = harness({}, { env: {} });
    const code = await runCloudCommand('ls', ['--space', 's-1'], h.io);
    expect(code).toBe(1);
    expect(h.requests).toEqual([]);
    expect(h.err()).toContain('DGMO_API_KEY is not set');
  });

  it('a missing --space is a usage error, sent nowhere', async () => {
    const h = harness({}, { env: {} });
    const code = await runCloudCommand('get', ['--title', 'System'], h.io);
    expect(code).toBe(1);
    expect(h.requests).toEqual([]);
    expect(h.err()).toContain('Usage: dgmo put');
  });

  it('writes nothing interactive: no escape codes, no prompt, the same output either way', async () => {
    const h = harness({
      ...CONTENTS,
      'PUT /spaces/s-1/diagrams': { status: 200, body: detail },
    });
    await runCloudCommand('put', ['system.dgmo', '--space', 's-1'], h.io);
    // The io carries no stdin and no TTY flag at all, so there is nothing a
    // prompt or a spinner could use; the output is one plain line.
    expect(h.out()).toBe('updated System (d-1)\n');
    expect(h.out() + h.err()).not.toContain(String.fromCharCode(27));
    expect(h.out() + h.err()).not.toContain('\r');
  });
});

describe('a dgmo below the Cloud floor (426)', () => {
  // The Worker's own text for the dgmo surface (diagrammo-cloud
  // middleware/client-version.ts).
  const TOO_OLD =
    'This dgmo (0.105.0) is older than the Cloud accepts (0.110.0 or newer). Update it: npm install -g @diagrammo/dgmo-cli';

  const put = async (body: unknown, args: string[] = []) => {
    const h = harness({ 'PUT /spaces/s-1/diagrams': { status: 426, body } });
    const code = await runCloudCommand(
      'put',
      ['system.dgmo', '--space', 's-1', ...args],
      h.io
    );
    expect(code).toBe(1);
    return h;
  };

  it("prints the Cloud's text as it was sent, with no prefix", async () => {
    const body = { title: 'Upgrade Required', status: 426, detail: TOO_OLD };
    expect((await put(body)).err()).toBe(`Error: ${TOO_OLD}\n`);
    expect(JSON.parse((await put(body, ['--json'])).out())).toEqual({
      success: false,
      error: TOO_OLD,
      status: 426,
    });
  });

  it.each([
    ['no body', undefined],
    ['a title only', { title: 'Upgrade Required', status: 426 }],
    ['an empty detail', { title: 'Upgrade Required', detail: '' }],
  ])(
    'names its own version and the update command given %s',
    async (_, body) => {
      const h = await put(body);
      const sent = h.requests[0]!.headers['x-diagrammo-client']!;
      expect(h.err()).toBe(
        `Error: This dgmo (${sent.replace('dgmo/', '')}) is too old for the Cloud. Update it: npm install -g @diagrammo/dgmo-cli\n`
      );
    }
  );
});
