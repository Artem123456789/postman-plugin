// Mirrors the JSON produced by the Kotlin side (bridge/BridgeProtocol.kt, bridge/BridgeJson.kt,
// model/PostmanNode.kt). Keep the two in sync.

export type NodeKind = 'workspace' | 'collection' | 'folder' | 'request' | 'environment';

interface NodeBase {
  id: string;
  name: string;
  /** Unique across kinds, e.g. "collection:<id>". */
  key: string;
}

export interface WorkspaceNode extends NodeBase {
  kind: 'workspace';
  type: string | null;
}

export interface CollectionNode extends NodeBase {
  kind: 'collection';
  uid: string;
  workspaceId: string;
}

export interface FolderNode extends NodeBase {
  kind: 'folder';
  collectionId: string;
}

export interface RequestNode extends NodeBase {
  kind: 'request';
  method: string;
  url: string;
  collectionId: string;
}

export interface EnvironmentNode extends NodeBase {
  kind: 'environment';
  uid: string;
  workspaceId: string;
}

export type PostmanNode = WorkspaceNode | CollectionNode | FolderNode | RequestNode | EnvironmentNode;

/** A node with the children that came with it (a collection's folders and requests). */
export interface TreeItem {
  node: PostmanNode;
  children: TreeItem[];
}

/** A key/value row: query parameter, header, urlencoded field or collection variable. */
export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
}

/** A form-data field. A `file` field keeps Postman's opaque `src` so it is saved back unchanged. */
export interface FormField extends KeyValue {
  type: 'text' | 'file' | string;
  src?: unknown;
}

/** Postman's body modes (`dataMode`), with `none` for no body. */
export type BodyMode = 'none' | 'raw' | 'urlencoded' | 'formdata' | 'binary' | 'graphql' | (string & {});

export type RawLanguage = 'text' | 'json' | 'xml' | 'html' | 'javascript' | (string & {});

export interface RequestBody {
  mode: BodyMode;
  raw: string;
  language: RawLanguage;
  urlencoded: KeyValue[];
  formdata: FormField[];
}

export interface RequestDetails {
  name: string;
  method: string;
  url: string;
  /** Every query parameter, disabled ones included; the enabled ones are also in `url`. */
  params: KeyValue[];
  headers: KeyValue[];
  body: RequestBody;
  auth: RequestAuth;
}

/** Postman's auth types, with `inherit` for a request that uses its folder's or collection's. */
export type AuthType = 'inherit' | 'noauth' | 'basic' | 'bearer' | 'apikey' | (string & {});

/** A request's authorization; `params` are the type's settings (`token`, `username`/`password`, `key`/`value`/`in`). */
export interface RequestAuth {
  type: AuthType;
  params: KeyValue[];
}

/** What an `inherit` request gets: the nearest folder's or the collection's (`source`); null `auth` for none. */
export interface InheritedAuth {
  auth: RequestAuth | null;
  source: string | null;
}

/** An environment variable; a secret one is masked in the editor. */
export interface Variable extends KeyValue {
  secret: boolean;
}

export interface EnvironmentDetails {
  name: string;
  values: Variable[];
}

/** A request to send, with variables resolved (http/HttpModel.kt). */
export interface OutgoingRequest {
  method: string;
  url: string;
  headers: KeyValue[];
  body: { mode: string; raw: string; language: string; fields: FormField[] };
  timeoutSeconds?: number | null;
}

/** The response to a sent request. A non-2xx status is a normal result. */
export interface HttpResult {
  status: number;
  headers: KeyValue[];
  /** The body when it is text. */
  body: string | null;
  /** The body of a (small enough) image. */
  bodyBase64: string | null;
  contentType: string | null;
  size: number;
  timeMs: number;
  truncated: boolean;
  /** The final URL, after redirects. */
  url: string;
  notes: string[];
}

export interface User {
  name: string;
  username: string | null;
  email: string | null;
}

export type ErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'rateLimited'
  | 'http'
  | 'network'
  | 'badRequest'
  | 'internal'
  /** A request the user sent failed (bad URL, connection refused, timeout). */
  | 'requestFailed'
  | 'cancelled';

export interface ErrorInfo {
  code: ErrorCode;
  message: string;
}

export type RestoreResult =
  | { status: 'restored'; user: User }
  | { status: 'noSavedKey' }
  | { status: 'savedKeyRejected' }
  | { status: 'failed'; error: ErrorInfo };

export interface Theme {
  dark: boolean;
  vars: Record<string, string>;
}

export type AuthEvent = { loggedIn: true; user: User } | { loggedIn: false; reason: string | null };

/** Events pushed by Kotlin. */
export interface Events {
  auth: AuthEvent;
  theme: Theme;
}

type Empty = Record<string, never>;

/** Every bridge method with its parameters and result (see BridgeRouter.handle). */
export interface Methods {
  'auth.restore': { params: Empty; result: RestoreResult };
  'auth.connect': { params: { apiKey: string }; result: User };
  'auth.logout': { params: Empty; result: null };

  'workspaces.list': { params: Empty; result: WorkspaceNode[] };
  'workspaces.create': { params: { name: string }; result: WorkspaceNode };

  'collections.list': { params: { workspace: WorkspaceNode }; result: CollectionNode[] };
  'collections.tree': { params: { collection: CollectionNode }; result: TreeItem[] };
  'collections.create': { params: { workspace: WorkspaceNode; name: string }; result: CollectionNode };

  'folders.create': {
    params: { collectionId: string; parentFolderId: string | null; name: string };
    result: FolderNode;
  };

  'requests.get': { params: { request: RequestNode }; result: RequestDetails };
  'requests.create': {
    params: { collectionId: string; folderId: string | null; name: string; method: string; url: string };
    result: RequestNode;
  };
  'requests.update': {
    params: { request: RequestNode; details: RequestDetails; includeBody: boolean; includeAuth: boolean };
    result: RequestNode;
  };
  'requests.inheritedAuth': { params: { request: RequestNode }; result: InheritedAuth };

  'collections.variables': { params: { collectionId: string }; result: KeyValue[] };

  'environments.list': { params: { workspace: WorkspaceNode }; result: EnvironmentNode[] };
  'environments.get': { params: { environment: EnvironmentNode }; result: EnvironmentDetails };
  'environments.create': { params: { workspace: WorkspaceNode; name: string }; result: EnvironmentNode };
  'environments.update': {
    params: { environment: EnvironmentNode; details: EnvironmentDetails };
    result: EnvironmentNode;
  };

  'http.send': { params: { sendId: string; request: OutgoingRequest }; result: HttpResult };
  'http.cancel': { params: { sendId: string }; result: null };

  'nodes.rename': { params: { node: PostmanNode; name: string }; result: null };
  'nodes.delete': { params: { node: PostmanNode }; result: null };

  'ui.openUrl': { params: { url: string }; result: null };
}

export type MethodName = keyof Methods;

/** Messages from Kotlin. */
export type IncomingMessage =
  | { id: number; ok: true; result: unknown }
  | { id?: number; ok: false; error: ErrorInfo }
  | { event: keyof Events; payload: unknown };

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
