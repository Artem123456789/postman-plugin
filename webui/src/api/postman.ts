import { Bridge, BridgeError } from '../bridge/bridge';
import type {
  CollectionNode,
  EnvironmentDetails,
  EnvironmentNode,
  OutgoingRequest,
  PostmanNode,
  RequestDetails,
  RequestNode,
  TreeItem,
  WorkspaceNode,
} from '../bridge/types';

let bridge: Bridge | null = null;

/** Called once by main.tsx after the bridge connects. */
export function initApi(connected: Bridge): void {
  bridge = connected;
}

export function getBridge(): Bridge {
  if (!bridge) throw new Error('Bridge not connected');
  return bridge;
}

/** Typed calls to the Kotlin backend. All Postman API traffic happens in Kotlin. */
export const api = {
  restore: () => getBridge().call('auth.restore', {}),
  connect: (apiKey: string) => getBridge().call('auth.connect', { apiKey }),
  logout: () => getBridge().call('auth.logout', {}),

  listWorkspaces: () => getBridge().call('workspaces.list', {}),
  createWorkspace: (name: string) => getBridge().call('workspaces.create', { name }),

  listCollections: (workspace: WorkspaceNode) => getBridge().call('collections.list', { workspace }),
  loadCollectionTree: (collection: CollectionNode): Promise<TreeItem[]> =>
    getBridge().call('collections.tree', { collection }),
  createCollection: (workspace: WorkspaceNode, name: string) =>
    getBridge().call('collections.create', { workspace, name }),

  createFolder: (collectionId: string, parentFolderId: string | null, name: string) =>
    getBridge().call('folders.create', { collectionId, parentFolderId, name }),

  getRequest: (request: RequestNode) => getBridge().call('requests.get', { request }),
  createRequest: (params: { collectionId: string; folderId: string | null; name: string; method: string; url: string }) =>
    getBridge().call('requests.create', params),
  updateRequest: (request: RequestNode, details: RequestDetails, includeBody: boolean, includeAuth: boolean) =>
    getBridge().call('requests.update', { request, details, includeBody, includeAuth }),
  inheritedAuth: (request: RequestNode) => getBridge().call('requests.inheritedAuth', { request }),

  collectionVariables: (collectionId: string) => getBridge().call('collections.variables', { collectionId }),

  listEnvironments: (workspace: WorkspaceNode) => getBridge().call('environments.list', { workspace }),
  getEnvironment: (environment: EnvironmentNode) => getBridge().call('environments.get', { environment }),
  createEnvironment: (workspace: WorkspaceNode, name: string) =>
    getBridge().call('environments.create', { workspace, name }),
  updateEnvironment: (environment: EnvironmentNode, details: EnvironmentDetails) =>
    getBridge().call('environments.update', { environment, details }),

  /** Kotlin times the request out after `timeoutSeconds` (default 300 s); the bridge waits a bit longer. */
  sendHttp: (sendId: string, request: OutgoingRequest) =>
    getBridge().call('http.send', { sendId, request }, { timeoutMs: ((request.timeoutSeconds ?? 300) + 15) * 1000 }),
  cancelHttp: (sendId: string) => getBridge().call('http.cancel', { sendId }),

  rename: (node: PostmanNode, name: string) => getBridge().call('nodes.rename', { node, name }),
  remove: (node: PostmanNode) => getBridge().call('nodes.delete', { node }),

  openUrl: (url: string) => getBridge().call('ui.openUrl', { url }),
};

/** Text to show for a failed call. Bridge errors carry a user-facing message from Kotlin. */
export function errorMessage(error: unknown): string {
  if (error instanceof BridgeError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}
