import { describe, expect, it } from 'vitest';
import type { CollectionNode, FolderNode, PostmanNode, RequestNode, TreeItem, WorkspaceNode } from '../bridge/types';
import {
  containerOf,
  findSelfOrAncestor,
  initialTree,
  nearestLazy,
  ROOT,
  treeReducer,
  visibleRows,
  type TreeAction,
  type TreeState,
} from './treeStore';

const ws = (id: string): WorkspaceNode => ({ kind: 'workspace', id, name: `WS ${id}`, type: 'personal', key: `workspace:${id}` });
const col = (id: string, workspaceId: string): CollectionNode =>
  ({ kind: 'collection', id, uid: `1-${id}`, name: `Col ${id}`, workspaceId, key: `collection:${id}` });
const folder = (id: string): FolderNode => ({ kind: 'folder', id, name: `Folder ${id}`, collectionId: 'c1', key: `folder:${id}` });
const req = (id: string): RequestNode =>
  ({ kind: 'request', id, name: `Req ${id}`, method: 'GET', url: 'https://x', collectionId: 'c1', key: `request:${id}` });
const item = (node: PostmanNode, children: TreeItem[] = []): TreeItem => ({ node, children });

const apply = (state: TreeState, ...actions: TreeAction[]) => actions.reduce(treeReducer, state);

/** root → w1 → c1 → (f1 → (r1, f2 → r2), r3) */
function loadedTree(): TreeState {
  return apply(
    initialTree,
    { type: 'loaded', key: ROOT, items: [item(ws('w1')), item(ws('w2'))] },
    { type: 'loaded', key: 'workspace:w1', items: [item(col('c1', 'w1'))] },
    {
      type: 'loaded',
      key: 'collection:c1',
      items: [item(folder('f1'), [item(req('r1')), item(folder('f2'), [item(req('r2'))])]), item(req('r3'))],
    },
  );
}

const nodeKeys = (state: TreeState) =>
  visibleRows(state).rows.map((r) => (r.type === 'node' ? r.key : `(${r.status})`));

describe('treeReducer', () => {
  it('inserts collection contents recursively with parent links', () => {
    const state = loadedTree();

    expect(state.children['collection:c1']).toEqual({ status: 'loaded', keys: ['folder:f1', 'request:r3'] });
    expect(state.children['folder:f1']).toEqual({ status: 'loaded', keys: ['request:r1', 'folder:f2'] });
    expect(state.parent['request:r2']).toBe('folder:f2');
    expect(state.parent['workspace:w1']).toBe(ROOT);
  });

  it('replaces a subtree on reload, dropping removed nodes but keeping expansion', () => {
    let state = apply(loadedTree(), { type: 'expand', key: 'folder:f1', expanded: true });

    state = apply(state, { type: 'loaded', key: 'collection:c1', items: [item(folder('f1'), [item(req('r1'))])] });

    expect(state.nodes['request:r3']).toBeUndefined();
    expect(state.nodes['folder:f2']).toBeUndefined();
    expect(state.nodes['request:r2']).toBeUndefined();
    expect(state.children['folder:f2']).toBeUndefined();
    expect(state.expanded['folder:f1']).toBe(true);
  });

  it('invalidate forgets children so they are fetched again', () => {
    const state = apply(loadedTree(), { type: 'invalidate', key: 'collection:c1' });

    expect(state.children['collection:c1']).toBeUndefined();
    expect(state.nodes['folder:f1']).toBeUndefined();
    expect(state.nodes['collection:c1']).toBeDefined();
  });

  it('select with reveal expands all ancestors', () => {
    const state = apply(loadedTree(), { type: 'select', key: 'request:r2', reveal: true });

    expect(state.selected).toBe('request:r2');
    expect(state.expanded).toMatchObject({
      'folder:f2': true,
      'folder:f1': true,
      'collection:c1': true,
      'workspace:w1': true,
    });
  });

  it('failed keeps the error for the node', () => {
    const state = apply(initialTree, { type: 'loading', key: ROOT }, { type: 'failed', key: ROOT, message: 'offline' });

    expect(visibleRows(state).rows).toEqual([
      { type: 'placeholder', key: 'root#error', depth: 0, status: 'error', message: 'offline' },
    ]);
  });
});

describe('visibleRows', () => {
  it('asks to load the root first', () => {
    expect(visibleRows(initialTree).needsLoad).toEqual([ROOT]);
  });

  it('shows only expanded branches, with placeholders for unloaded lazy nodes', () => {
    let state = loadedTree();
    expect(nodeKeys(state)).toEqual(['workspace:w1', 'workspace:w2']);

    state = apply(state, { type: 'expand', key: 'workspace:w1', expanded: true }, { type: 'expand', key: 'workspace:w2', expanded: true });
    const { rows, needsLoad } = visibleRows(state);

    expect(rows.map((r) => (r.type === 'node' ? r.key : `(${r.status})`))).toEqual([
      'workspace:w1',
      'collection:c1',
      'workspace:w2',
      '(loading)',
    ]);
    expect(needsLoad).toEqual(['workspace:w2']);
  });

  it('marks empty folders as not expandable and shows empty placeholders', () => {
    let state = apply(
      loadedTree(),
      { type: 'loaded', key: 'collection:c1', items: [item(folder('f9'))] },
      { type: 'loaded', key: 'workspace:w2', items: [] },
      { type: 'expand', key: 'workspace:w1', expanded: true },
      { type: 'expand', key: 'collection:c1', expanded: true },
      { type: 'expand', key: 'workspace:w2', expanded: true },
    );
    state = apply(state, { type: 'expand', key: 'folder:f9', expanded: true });

    const rows = visibleRows(state).rows;
    const f9 = rows.find((r) => r.key === 'folder:f9');
    expect(f9).toMatchObject({ type: 'node', expandable: false, expanded: false });
    expect(rows.at(-1)).toMatchObject({ type: 'placeholder', status: 'empty', depth: 1 });
  });
});

describe('queries', () => {
  it('nearestLazy resolves folders and requests to their collection', () => {
    const state = loadedTree();

    expect(nearestLazy(state, 'request:r2')).toBe('collection:c1');
    expect(nearestLazy(state, 'collection:c1')).toBe('collection:c1');
    expect(nearestLazy(state, 'workspace:w1')).toBe('workspace:w1');
    expect(nearestLazy(state, 'unknown')).toBe(ROOT);
  });

  it('containerOf picks the nearest folder, else the collection', () => {
    const state = loadedTree();

    expect(containerOf(state, 'request:r2')).toEqual({ collectionId: 'c1', folderId: 'f2', key: 'folder:f2' });
    expect(containerOf(state, 'request:r3')).toEqual({ collectionId: 'c1', folderId: null, key: 'collection:c1' });
    expect(containerOf(state, 'workspace:w1')).toBeNull();
    expect(containerOf(state, null)).toBeNull();
  });

  it('findSelfOrAncestor finds the enclosing workspace', () => {
    const state = loadedTree();

    expect(findSelfOrAncestor(state, 'request:r1', 'workspace')?.id).toBe('w1');
    expect(findSelfOrAncestor(state, 'workspace:w2', 'workspace')?.id).toBe('w2');
    expect(findSelfOrAncestor(state, 'request:r1', 'folder')?.id).toBe('f1');
  });
});

describe('visibleRows with a focused workspace', () => {
  it('shows only that workspace\'s contents, at depth 0', () => {
    const { rows, needsLoad } = visibleRows(loadedTree(), { focus: 'workspace:w1' });
    expect(rows).toEqual([expect.objectContaining({ key: 'collection:c1', depth: 0 })]);
    expect(needsLoad).toEqual([]);
  });

  it('asks to load the focused workspace when its children are missing', () => {
    const { rows, needsLoad } = visibleRows(loadedTree(), { focus: 'workspace:w2' });
    expect(rows).toEqual([expect.objectContaining({ type: 'placeholder', status: 'loading', depth: 0 })]);
    expect(needsLoad).toEqual(['workspace:w2']);
  });

  it('falls back to the root while the workspace is unknown', () => {
    expect(visibleRows(initialTree, { focus: 'workspace:w1' }).needsLoad).toEqual([ROOT]);
  });

  it('flatRoot shows workspaces as leaves', () => {
    const state = apply(loadedTree(), { type: 'expand', key: 'workspace:w1', expanded: true });
    const { rows } = visibleRows(state, { flatRoot: true });
    expect(rows.map((r) => r.key)).toEqual(['workspace:w1', 'workspace:w2']);
    expect(rows[0]).toMatchObject({ expandable: false, expanded: false });
  });
});
