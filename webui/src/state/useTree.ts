import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { api, errorMessage } from '../api/postman';
import type { PostmanNode, TreeItem } from '../bridge/types';
import { initialTree, nearestLazy, ROOT, treeReducer, visibleRows, type TreeState } from './treeStore';

export interface ReloadOptions {
  /** Select this key once it shows up (e.g. a node that was just created). */
  select?: string;
  /** Expand the reloaded node (and `key` itself) so the result is visible. */
  expand?: boolean;
}

/** Fetches the children of a lazy node (null for the root); null when `node` has none to fetch. */
export type ChildrenLoader = (node: PostmanNode | null) => Promise<TreeItem[]> | null;

const leaves = (nodes: PostmanNode[]): TreeItem[] => nodes.map((node) => ({ node, children: [] }));

/** Workspaces → collections → folders and requests. */
export const loadCollectionsTree: ChildrenLoader = (node) => {
  if (node === null) return api.listWorkspaces().then(leaves);
  if (node.kind === 'workspace') return api.listCollections(node).then(leaves);
  if (node.kind === 'collection') return api.loadCollectionTree(node);
  return null;
};

/** Workspaces → environments. */
export const loadEnvironmentsTree: ChildrenLoader = (node) => {
  if (node === null) return api.listWorkspaces().then(leaves);
  if (node.kind === 'workspace') return api.listEnvironments(node).then(leaves);
  return null;
};

/**
 * Tree state plus loading. Expanded lazy nodes without children are fetched automatically.
 * Each lazy node has a generation counter, so a slow old response can't overwrite a newer one.
 */
export function useTree(loadChildren: ChildrenLoader, focus: string | null = null) {
  const [state, dispatch] = useReducer(treeReducer, initialTree);
  const stateRef = useRef<TreeState>(state);
  stateRef.current = state;
  const generations = useRef(new Map<string, number>());
  const pendingSelect = useRef<string | null>(null);

  const load = useCallback((key: string) => {
    const current = stateRef.current;
    const node = key === ROOT ? null : current.nodes[key];
    if (node === undefined) return;
    const request = loadChildren(node);
    if (!request) return;

    const generation = (generations.current.get(key) ?? 0) + 1;
    generations.current.set(key, generation);
    // Keep already-loaded children on screen while refreshing; show "Loading…" only the first time.
    if (current.children[key]?.status !== 'loaded') dispatch({ type: 'loading', key });

    request.then(
      (items) => {
        if (generations.current.get(key) === generation) dispatch({ type: 'loaded', key, items });
      },
      (error: unknown) => {
        if (generations.current.get(key) === generation) dispatch({ type: 'failed', key, message: errorMessage(error) });
      },
    );
  }, [loadChildren]);

  /**
   * Reloads the workspace/collection that contains `key` (folders and requests come with their
   * collection). A collapsed node is only marked stale, and is fetched when next expanded.
   */
  const reload = useCallback(
    (key: string, options: ReloadOptions = {}) => {
      const current = stateRef.current;
      const target = current.nodes[key] || key === ROOT ? nearestLazy(current, key) : ROOT;
      if (options.select) pendingSelect.current = options.select;
      if (options.expand) {
        if (key !== ROOT) dispatch({ type: 'expand', key, expanded: true });
        if (target !== ROOT) dispatch({ type: 'expand', key: target, expanded: true });
      }
      if (target === ROOT || current.expanded[target] || options.expand) {
        load(target);
      } else {
        dispatch({ type: 'invalidate', key: target });
      }
    },
    [load],
  );

  // Without a focused workspace, the tree is just the list of workspaces to pick from.
  const { rows, needsLoad } = useMemo(() => visibleRows(state, { focus, flatRoot: true }), [state, focus]);

  // Fetch lazy nodes that are visible and expanded but not loaded.
  const needsLoadSignature = needsLoad.join('|');
  useEffect(() => {
    for (const key of needsLoad) {
      if (!stateRef.current.children[key]) load(key);
    }
    // needsLoad is derived from state; the signature avoids re-running for equal lists.
  }, [needsLoadSignature, load]);

  // Select a node created or renamed elsewhere once it appears.
  useEffect(() => {
    const key = pendingSelect.current;
    if (key && state.nodes[key]) {
      pendingSelect.current = null;
      dispatch({ type: 'select', key, reveal: true });
    }
  }, [state.nodes]);

  return { state, rows, dispatch, reload };
}

export type TreeController = ReturnType<typeof useTree>;
