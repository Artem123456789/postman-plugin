import type {
  CollectionNode,
  EnvironmentDetails,
  EnvironmentNode,
  ErrorCode,
  FolderNode,
  HttpResult,
  KeyValue,
  Methods,
  OutgoingRequest,
  PostmanNode,
  RequestAuth,
  RequestBody,
  RequestDetails,
  RequestNode,
  TreeItem,
  User,
  WorkspaceNode,
} from './types';
import type { Transport } from './bridge';

/**
 * In-memory stand-in for the Kotlin backend, used by `npm run dev` in a normal browser.
 * It speaks the same JSON protocol, so the UI code paths are the real ones.
 * API key "invalid" is rejected; anything else logs in.
 */
export function createMockBackend(deliver: (raw: string) => void): Transport {
  let seq = 100;
  const newId = () => `mock-${seq++}`;
  let loggedIn = false;
  const user: User = { name: 'Dev User', username: 'dev', email: 'dev@example.com' };

  const workspaces: WorkspaceNode[] = [
    ws('w1', 'My Workspace', 'personal'),
    ws('w2', 'Team APIs', 'team'),
  ];
  const collections: Record<string, CollectionNode[]> = {
    w1: [col('c1', 'Orders API', 'w1'), col('c2', 'Users API', 'w1')],
    w2: [],
  };
  const trees: Record<string, TreeItem[]> = {
    c1: [
      item(folder('f1', 'Admin', 'c1'), [
        item(req('r1', 'List orders', 'GET', '{{baseUrl}}/orders', 'c1')),
        item(req('r2', 'Create order', 'POST', '{{baseUrl}}/orders', 'c1')),
        item(folder('f2', 'Reports', 'c1'), [item(req('r3', 'Daily report', 'POST', '{{baseUrl}}/reports/daily', 'c1'))]),
      ]),
      item(req('r4', 'Health check', 'GET', 'https://example.com/health', 'c1')),
    ],
    c2: [item(req('r5', 'Delete user', 'DELETE', '{{baseUrl}}/users/:id', 'c2'))],
  };
  const details: Record<string, RequestDetails> = {
    r1: {
      name: 'List orders',
      method: 'GET',
      url: '{{baseUrl}}/orders?page=1',
      params: [kv('page', '1'), kv('status', 'open', false)],
      headers: [kv('Accept', 'application/json'), kv('X-Debug', '1', false)],
      body: body('none'),
      auth: INHERIT,
    },
    r2: {
      name: 'Create order',
      method: 'POST',
      url: '{{baseUrl}}/orders',
      params: [],
      headers: [kv('Content-Type', 'application/json')],
      auth: { type: 'bearer', params: [kv('token', '{{token}}')] },
      body: body('raw', { raw: '{\n  "item": "book",\n  "quantity": 1,\n  "requestId": "{{$guid}}"\n}', language: 'json' }),
    },
    r3: {
      name: 'Daily report',
      method: 'POST',
      url: '{{baseUrl}}/reports/daily',
      params: [],
      headers: [],
      auth: { type: 'oauth2', params: [kv('accessToken', 'abc')] },
      body: body('formdata', {
        formdata: [
          { ...kv('date', '2026-12-01'), type: 'text' },
          { ...kv('attachment', ''), type: 'file', src: '/Users/dev/report.csv' },
        ],
      }),
    },
  };
  /** Authorization set on folders and collections, for `requests.inheritedAuth`. */
  const containerAuth: Record<string, { auth: RequestAuth; name: string }> = {
    f1: { auth: { type: 'basic', params: [kv('username', 'admin'), kv('password', '{{token}}')] }, name: 'Admin' },
    c1: { auth: { type: 'apikey', params: [kv('key', 'X-Api-Key'), kv('value', '{{token}}'), kv('in', 'header')] }, name: 'Orders API' },
  };
  const environments: Record<string, EnvironmentNode[]> = {
    w1: [env('e1', 'Local', 'w1'), env('e2', 'Production', 'w1')],
    w2: [],
  };
  const environmentValues: Record<string, EnvironmentDetails> = {
    e1: { name: 'Local', values: [variable('baseUrl', 'http://localhost:8080'), variable('token', 'dev-token', false)] },
    e2: { name: 'Production', values: [variable('baseUrl', 'https://api.example.com'), variable('token', 's3cr3t', true, true)] },
  };
  const collectionVariables: Record<string, KeyValue[]> = {
    c1: [kv('baseUrl', 'https://orders.example.com'), kv('apiVersion', 'v2')],
  };
  /** Pending mock sends, by sendId. */
  const sends = new Map<string, (cancelled: boolean) => void>();

  class MockError extends Error {
    constructor(readonly code: ErrorCode, message: string) {
      super(message);
    }
  }

  const requireLogin = () => {
    if (!loggedIn) throw new MockError('unauthorized', 'Postman rejected the API key. Please log in again.');
  };

  const findItem = (key: string): { list: TreeItem[]; index: number } | null => {
    const search = (list: TreeItem[]): { list: TreeItem[]; index: number } | null => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].node.key === key) return { list, index: i };
        const found = search(list[i].children);
        if (found) return found;
      }
      return null;
    };
    for (const tree of Object.values(trees)) {
      const found = search(tree);
      if (found) return found;
    }
    return null;
  };

  const containerList = (collectionId: string, folderId: string | null): TreeItem[] => {
    if (!folderId) return (trees[collectionId] ??= []);
    const found = findItem(`folder:${folderId}`);
    if (!found) throw new MockError('notFound', 'Not found in Postman. It may have been deleted; try Refresh.');
    return found.list[found.index].children;
  };

  const handlers: {
    [M in keyof Methods]: (params: Methods[M]['params']) => Methods[M]['result'] | Promise<Methods[M]['result']>;
  } = {
    'auth.restore': () => (loggedIn ? { status: 'restored', user } : { status: 'noSavedKey' }),
    'auth.connect': ({ apiKey }) => {
      if (apiKey === 'invalid') throw new MockError('unauthorized', 'Postman rejected the API key. Please log in again.');
      loggedIn = true;
      push('auth', { loggedIn: true, user });
      return user;
    },
    'auth.logout': () => {
      loggedIn = false;
      push('auth', { loggedIn: false, reason: null });
      return null;
    },
    'workspaces.list': () => (requireLogin(), [...workspaces]),
    'workspaces.create': ({ name }) => {
      const w = ws(newId(), name, 'personal');
      workspaces.push(w);
      collections[w.id] = [];
      return w;
    },
    'collections.list': ({ workspace }) => (requireLogin(), [...(collections[workspace.id] ?? [])]),
    'collections.tree': ({ collection }) => structuredClone(trees[collection.id] ?? []),
    'collections.create': ({ workspace, name }) => {
      const c = col(newId(), name, workspace.id);
      (collections[workspace.id] ??= []).push(c);
      trees[c.id] = [];
      return c;
    },
    'folders.create': ({ collectionId, parentFolderId, name }) => {
      const f = folder(newId(), name, collectionId);
      containerList(collectionId, parentFolderId).push(item(f));
      return f;
    },
    'requests.get': ({ request }) =>
      structuredClone(details[request.id]) ??
      { name: request.name, method: request.method, url: request.url, params: [], headers: [], body: body('none'), auth: INHERIT },
    'requests.create': ({ collectionId, folderId, name, method, url }) => {
      const r = req(newId(), name, method, url, collectionId);
      containerList(collectionId, folderId).push(item(r));
      return r;
    },
    'requests.update': ({ request, details: d, includeBody, includeAuth }) => {
      const previous = details[request.id];
      details[request.id] = structuredClone({
        ...d,
        body: includeBody ? d.body : previous?.body ?? body('none'),
        auth: includeAuth ? d.auth : previous?.auth ?? INHERIT,
      });
      const updated = { ...request, name: d.name, method: d.method, url: d.url };
      const found = findItem(request.key);
      if (found) found.list[found.index] = { ...found.list[found.index], node: updated };
      return updated;
    },
    'requests.inheritedAuth': ({ request }) => {
      // The folders above the request, nearest first, then its collection.
      const chain: string[] = [];
      const walk = (list: TreeItem[], parents: string[]): boolean =>
        list.some((it) => {
          if (it.node.key === request.key) return chain.push(...[...parents].reverse()), true;
          return it.node.kind === 'folder' && walk(it.children, [...parents, it.node.id]);
        });
      walk(trees[request.collectionId] ?? [], []);
      for (const id of [...chain, request.collectionId]) {
        const found = containerAuth[id];
        if (found) return structuredClone({ auth: found.auth, source: found.name });
      }
      return { auth: null, source: null };
    },
    'collections.variables': ({ collectionId }) => structuredClone(collectionVariables[collectionId] ?? []),
    'environments.list': ({ workspace }) => (requireLogin(), [...(environments[workspace.id] ?? [])]),
    'environments.get': ({ environment }) => {
      const found = environmentValues[environment.id];
      if (!found) throw new MockError('notFound', 'Not found in Postman. It may have been deleted; try Refresh.');
      return structuredClone(found);
    },
    'environments.create': ({ workspace, name }) => {
      const e = env(newId(), name, workspace.id);
      (environments[workspace.id] ??= []).push(e);
      environmentValues[e.id] = { name, values: [] };
      return e;
    },
    'environments.update': ({ environment, details: d }) => {
      environmentValues[environment.id] = structuredClone(d);
      rename(environment, d.name);
      return { ...environment, name: d.name };
    },
    'http.send': ({ sendId, request }) =>
      new Promise<HttpResult>((resolve, reject) => {
        const slow = request.url.includes('/slow');
        const timer = setTimeout(() => {
          sends.delete(sendId);
          resolve(echo(request, slow ? 5000 : 300));
        }, slow ? 5000 : 300);
        sends.set(sendId, (cancelled) => {
          clearTimeout(timer);
          if (cancelled) reject(new MockError('cancelled', 'The request was cancelled.'));
        });
      }),
    'http.cancel': ({ sendId }) => {
      sends.get(sendId)?.(true);
      sends.delete(sendId);
      return null;
    },
    'nodes.rename': ({ node, name }) => {
      rename(node, name);
      return null;
    },
    'nodes.delete': ({ node }) => {
      remove(node);
      return null;
    },
    'ui.openUrl': ({ url }) => {
      window.open(url, '_blank', 'noopener');
      return null;
    },
  };

  function rename(node: PostmanNode, name: string) {
    if (node.kind === 'workspace') {
      const w = workspaces.find((x) => x.id === node.id);
      if (w) w.name = name;
    } else if (node.kind === 'collection') {
      const c = collections[node.workspaceId]?.find((x) => x.id === node.id);
      if (c) c.name = name;
    } else if (node.kind === 'environment') {
      const e = environments[node.workspaceId]?.find((x) => x.id === node.id);
      if (e) e.name = name;
      const values = environmentValues[node.id];
      if (values) values.name = name;
    } else {
      const found = findItem(node.key);
      if (found) found.list[found.index] = { ...found.list[found.index], node: { ...node, name } };
    }
  }

  function remove(node: PostmanNode) {
    if (node.kind === 'workspace') {
      workspaces.splice(workspaces.findIndex((x) => x.id === node.id), 1);
    } else if (node.kind === 'collection') {
      const list = collections[node.workspaceId] ?? [];
      list.splice(list.findIndex((x) => x.id === node.id), 1);
    } else if (node.kind === 'environment') {
      const list = environments[node.workspaceId] ?? [];
      list.splice(list.findIndex((x) => x.id === node.id), 1);
      delete environmentValues[node.id];
    } else {
      const found = findItem(node.key);
      found?.list.splice(found.index, 1);
    }
  }

  function push(event: string, payload: unknown) {
    setTimeout(() => deliver(JSON.stringify({ event, payload })), 0);
  }

  return {
    post(message: string) {
      const { id, method, params } = JSON.parse(message) as { id: number; method: keyof Methods; params: never };
      setTimeout(async () => {
        try {
          const handler = handlers[method] as (p: unknown) => unknown;
          if (!handler) throw new MockError('badRequest', `Unknown method: ${method}`);
          deliver(JSON.stringify({ id, ok: true, result: (await handler(params)) ?? null }));
        } catch (e) {
          const code = e instanceof MockError ? e.code : 'internal';
          deliver(JSON.stringify({ id, ok: false, error: { code, message: (e as Error).message } }));
        }
      }, 150 + Math.random() * 250);
    },
  };
}

function ws(id: string, name: string, type: string): WorkspaceNode {
  return { kind: 'workspace', id, name, type, key: `workspace:${id}` };
}

function col(id: string, name: string, workspaceId: string): CollectionNode {
  return { kind: 'collection', id, uid: `0-${id}`, name, workspaceId, key: `collection:${id}` };
}

function folder(id: string, name: string, collectionId: string): FolderNode {
  return { kind: 'folder', id, name, collectionId, key: `folder:${id}` };
}

function req(id: string, name: string, method: string, url: string, collectionId: string): RequestNode {
  return { kind: 'request', id, name, method, url, collectionId, key: `request:${id}` };
}

function item(node: PostmanNode, children: TreeItem[] = []): TreeItem {
  return { node, children };
}

function env(id: string, name: string, workspaceId: string): EnvironmentNode {
  return { kind: 'environment', id, uid: `0-${id}`, name, workspaceId, key: `environment:${id}` };
}

function kv(key: string, value: string, enabled = true): KeyValue {
  return { key, value, enabled };
}

function variable(key: string, value: string, enabled = true, secret = false) {
  return { key, value, enabled, secret };
}

function body(mode: string, rest: Partial<RequestBody> = {}): RequestBody {
  return { mode, raw: '', language: 'text', urlencoded: [], formdata: [], ...rest };
}

/** A 1×1 PNG, for trying image responses (`/image` in the URL). */
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** The mock "server": echoes the request back as JSON, like postman-echo.com. */
function echo(request: OutgoingRequest, timeMs: number): HttpResult {
  const headers = [kv('Content-Type', 'application/json; charset=utf-8'), kv('X-Mock', 'true')];
  if (request.url.includes('/image')) {
    return {
      status: 200, headers: [kv('Content-Type', 'image/png')], body: null, bodyBase64: PIXEL, contentType: 'image/png',
      size: 68, timeMs, truncated: false, url: request.url, notes: [],
    };
  }
  const { body: b } = request;
  const text = JSON.stringify({
    method: request.method,
    url: request.url,
    headers: Object.fromEntries(request.headers.map((h) => [h.key, h.value])),
    body: b.mode === 'raw' ? b.raw : b.mode === 'none' ? null : Object.fromEntries(b.fields.map((f) => [f.key, f.type === 'file' ? '(file)' : f.value])),
  });
  const notFound = request.url.includes('/404');
  return {
    status: notFound ? 404 : 200,
    headers,
    body: notFound ? JSON.stringify({ error: 'Not found' }) : text,
    bodyBase64: null,
    contentType: 'application/json; charset=utf-8',
    size: text.length,
    timeMs,
    truncated: false,
    url: request.url,
    notes: b.fields.some((f) => f.type === 'file') ? ['File fields were not sent: files are not supported yet.'] : [],
  };
}

const INHERIT: RequestAuth = { type: 'inherit', params: [] };
