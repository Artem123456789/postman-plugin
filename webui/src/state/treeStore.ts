import type { NodeKind, PostmanNode, TreeItem } from '../bridge/types';

/**
 * The explorer tree as plain data, plus a pure reducer (unit-tested in treeStore.test.ts).
 *
 * Workspaces and collections are "lazy": their children are fetched when they are first shown
 * expanded. Folders and requests come with their collection. `expanded` and `selected` are keyed
 * by node key and survive reloads, so a reloaded subtree re-opens the way it was.
 */

/** Key of the invisible root, whose children are the workspaces. */
export const ROOT = 'root';

export type ChildrenState =
  | { status: 'loading' }
  | { status: 'loaded'; keys: string[] }
  | { status: 'error'; message: string };

export interface TreeState {
  nodes: Record<string, PostmanNode>;
  /** Child key → parent key (ROOT for workspaces). */
  parent: Record<string, string>;
  /** Parent key → children. Missing for a lazy node means "not loaded yet". */
  children: Record<string, ChildrenState>;
  expanded: Record<string, boolean>;
  selected: string | null;
}

export const initialTree: TreeState = { nodes: {}, parent: {}, children: {}, expanded: {}, selected: null };

export type TreeAction =
  | { type: 'loading'; key: string }
  | { type: 'loaded'; key: string; items: TreeItem[] }
  | { type: 'failed'; key: string; message: string }
  /** Forget a lazy node's children so they are fetched again the next time it is shown expanded. */
  | { type: 'invalidate'; key: string }
  | { type: 'expand'; key: string; expanded: boolean }
  | { type: 'toggle'; key: string }
  /** Select a node; `reveal` also expands its ancestors. */
  | { type: 'select'; key: string | null; reveal?: boolean };

export function treeReducer(state: TreeState, action: TreeAction): TreeState {
  switch (action.type) {
    case 'loading':
      return withChildren(state, action.key, { status: 'loading' });
    case 'failed':
      return withChildren(state, action.key, { status: 'error', message: action.message });
    case 'loaded': {
      const next = cloneMaps(removeSubtree(state, action.key));
      next.children[action.key] = { status: 'loaded', keys: insertItems(next, action.key, action.items) };
      return next;
    }
    case 'invalidate': {
      const next = cloneMaps(removeSubtree(state, action.key));
      delete next.children[action.key];
      return next;
    }
    case 'expand':
      if (!!state.expanded[action.key] === action.expanded) return state;
      return { ...state, expanded: { ...state.expanded, [action.key]: action.expanded } };
    case 'toggle':
      return { ...state, expanded: { ...state.expanded, [action.key]: !state.expanded[action.key] } };
    case 'select': {
      if (!action.reveal || action.key === null) return { ...state, selected: action.key };
      const expanded = { ...state.expanded };
      for (const ancestor of ancestorsOf(state, action.key)) expanded[ancestor] = true;
      return { ...state, selected: action.key, expanded };
    }
  }
}

function withChildren(state: TreeState, key: string, children: ChildrenState): TreeState {
  const next = cloneMaps(removeSubtree(state, key));
  next.children[key] = children;
  return next;
}

function cloneMaps(state: TreeState): TreeState {
  return { ...state, nodes: { ...state.nodes }, parent: { ...state.parent }, children: { ...state.children } };
}

/** Drops everything below `key` (not `key` itself). Expansion and selection keys are kept. */
function removeSubtree(state: TreeState, key: string): TreeState {
  const current = state.children[key];
  if (!current || current.status !== 'loaded' || current.keys.length === 0) return state;
  const next = cloneMaps(state);
  const stack = [...current.keys];
  while (stack.length > 0) {
    const child = stack.pop()!;
    const grandChildren = next.children[child];
    if (grandChildren?.status === 'loaded') stack.push(...grandChildren.keys);
    delete next.nodes[child];
    delete next.parent[child];
    delete next.children[child];
  }
  next.children[key] = { status: 'loaded', keys: [] };
  return next;
}

/** Adds items (recursively for folders) under `parentKey`; returns their keys. Mutates `state`. */
function insertItems(state: TreeState, parentKey: string, items: TreeItem[]): string[] {
  return items.map((item) => {
    const key = item.node.key;
    state.nodes[key] = item.node;
    state.parent[key] = parentKey;
    if (item.node.kind === 'folder') {
      state.children[key] = { status: 'loaded', keys: insertItems(state, key, item.children) };
    }
    return key;
  });
}

// ---- Queries ----

export function isLazyKind(kind: NodeKind): boolean {
  return kind === 'workspace' || kind === 'collection';
}

export function isLazy(state: TreeState, key: string): boolean {
  if (key === ROOT) return true;
  const node = state.nodes[key];
  return node !== undefined && isLazyKind(node.kind);
}

/** Ancestors of `key`, nearest first, excluding ROOT. */
export function ancestorsOf(state: TreeState, key: string): string[] {
  const result: string[] = [];
  let current = state.parent[key];
  while (current !== undefined && current !== ROOT) {
    result.push(current);
    current = state.parent[current];
  }
  return result;
}

/** The workspace/collection that loads `key` (itself if lazy), or ROOT. */
export function nearestLazy(state: TreeState, key: string): string {
  if (isLazy(state, key)) return key;
  return ancestorsOf(state, key).find((k) => isLazy(state, k)) ?? ROOT;
}

/** The nearest node of `kind` at or above `key`. */
export function findSelfOrAncestor<K extends NodeKind>(
  state: TreeState,
  key: string | null,
  kind: K,
): Extract<PostmanNode, { kind: K }> | null {
  if (!key || !state.nodes[key]) return null;
  for (const k of [key, ...ancestorsOf(state, key)]) {
    const node = state.nodes[k];
    if (node?.kind === kind) return node as Extract<PostmanNode, { kind: K }>;
  }
  return null;
}

/** Where a new folder or request goes for the given selection. */
export interface Container {
  collectionId: string;
  folderId: string | null;
  key: string;
}

export function containerOf(state: TreeState, key: string | null): Container | null {
  if (!key || !state.nodes[key]) return null;
  for (const k of [key, ...ancestorsOf(state, key)]) {
    const node = state.nodes[k];
    if (node?.kind === 'folder') return { collectionId: node.collectionId, folderId: node.id, key: node.key };
    if (node?.kind === 'collection') return { collectionId: node.id, folderId: null, key: node.key };
  }
  return null;
}

export type Row =
  | { type: 'node'; key: string; node: PostmanNode; depth: number; expanded: boolean; expandable: boolean }
  | { type: 'placeholder'; key: string; depth: number; status: 'loading' | 'empty' | 'error'; message?: string };

export interface RowsOptions {
  /**
   * Show only this workspace's contents, at depth 0. Ignored while the workspace isn't loaded
   * (the root is shown instead).
   */
  focus?: string | null;
  /** Show the root's children (the workspaces) as leaves that can't be expanded. */
  flatRoot?: boolean;
}

/**
 * The visible rows, top to bottom, and the lazy nodes that are shown expanded but have no
 * children yet (the caller fetches those).
 */
export function visibleRows(state: TreeState, options: RowsOptions = {}): { rows: Row[]; needsLoad: string[] } {
  const focus = options.focus && state.nodes[options.focus] ? options.focus : null;
  const rows: Row[] = [];
  const needsLoad: string[] = [];

  const walk = (parentKey: string, depth: number) => {
    const children = state.children[parentKey];
    if (!children) {
      if (isLazy(state, parentKey)) needsLoad.push(parentKey);
      rows.push({ type: 'placeholder', key: `${parentKey}#loading`, depth, status: 'loading' });
      return;
    }
    if (children.status === 'loading') {
      rows.push({ type: 'placeholder', key: `${parentKey}#loading`, depth, status: 'loading' });
      return;
    }
    if (children.status === 'error') {
      rows.push({ type: 'placeholder', key: `${parentKey}#error`, depth, status: 'error', message: children.message });
      return;
    }
    if (children.keys.length === 0) {
      rows.push({ type: 'placeholder', key: `${parentKey}#empty`, depth, status: 'empty' });
      return;
    }
    for (const key of children.keys) {
      const node = state.nodes[key];
      if (!node) continue;
      const own = state.children[key];
      const leaf = options.flatRoot && parentKey === ROOT;
      const expandable = !leaf && (isLazyKind(node.kind) || (own?.status === 'loaded' && own.keys.length > 0));
      const expanded = expandable && !!state.expanded[key];
      rows.push({ type: 'node', key, node, depth, expanded, expandable });
      if (expanded) walk(key, depth + 1);
    }
  };

  walk(focus ?? ROOT, 0);
  return { rows, needsLoad };
}
