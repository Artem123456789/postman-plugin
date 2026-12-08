import { describe, expect, it } from 'vitest';
import type { EnvironmentNode, RequestNode, WorkspaceNode } from '../bridge/types';
import { initialTabs, tabsReducer, type TabsAction, type TabsState } from './tabsStore';

const req = (id: string, name = `Req ${id}`): RequestNode =>
  ({ kind: 'request', id, name, method: 'GET', url: 'https://x', collectionId: 'c1', key: `request:${id}` });

const apply = (state: TabsState, ...actions: TabsAction[]) => actions.reduce(tabsReducer, state);
const keys = (state: TabsState) => state.tabs.map((t) => t.key);

describe('tabsReducer', () => {
  it('opens a preview tab and replaces it with the next preview', () => {
    const state = apply(initialTabs, { type: 'open', node: req('1') }, { type: 'open', node: req('2') });
    expect(keys(state)).toEqual(['request:2']);
    expect(state.active).toBe('request:2');
    expect(state.tabs[0]!.pinned).toBe(false);
  });

  it('keeps pinned tabs and appends new ones', () => {
    const state = apply(
      initialTabs,
      { type: 'open', node: req('1'), pin: true },
      { type: 'open', node: req('2') },
      { type: 'open', node: req('3') },
    );
    expect(keys(state)).toEqual(['request:1', 'request:3']);
    expect(state.active).toBe('request:3');
  });

  it('re-activates an open tab, and pins it when asked', () => {
    let state = apply(initialTabs, { type: 'open', node: req('1'), pin: true }, { type: 'open', node: req('2') });
    state = apply(state, { type: 'open', node: req('1') });
    expect(state.active).toBe('request:1');
    expect(keys(state)).toEqual(['request:1', 'request:2']);
    state = apply(state, { type: 'open', node: req('2'), pin: true });
    expect(state.tabs[1]!.pinned).toBe(true);
  });

  it('pins a preview tab once it is edited, so it is not replaced', () => {
    const state = apply(
      initialTabs,
      { type: 'open', node: req('1') },
      { type: 'setDirty', key: 'request:1', dirty: true },
      { type: 'open', node: req('2') },
    );
    expect(keys(state)).toEqual(['request:1', 'request:2']);
    expect(state.tabs[0]).toMatchObject({ dirty: true, pinned: true });
  });

  it('activates the right-hand neighbour, else the left, when the active tab closes', () => {
    const three = apply(
      initialTabs,
      { type: 'open', node: req('1'), pin: true },
      { type: 'open', node: req('2'), pin: true },
      { type: 'open', node: req('3'), pin: true },
      { type: 'activate', key: 'request:2' },
    );
    expect(apply(three, { type: 'close', keys: ['request:2'] }).active).toBe('request:3');
    expect(apply(three, { type: 'close', keys: ['request:2', 'request:3'] }).active).toBe('request:1');
    expect(apply(three, { type: 'close', keys: ['request:1'] }).active).toBe('request:2');
    expect(apply(three, { type: 'close', keys: keys(three) })).toEqual(initialTabs);
  });

  it('ignores unknown keys', () => {
    const state = apply(initialTabs, { type: 'open', node: req('1') });
    expect(apply(state, { type: 'close', keys: ['request:9'] })).toBe(state);
    expect(apply(state, { type: 'activate', key: 'request:9' })).toBe(state);
    expect(apply(state, { type: 'setDirty', key: 'request:9', dirty: true })).toBe(state);
  });

  it('updates the node shown by a tab', () => {
    const state = apply(initialTabs, { type: 'open', node: req('1') }, { type: 'updateNode', node: req('1', 'Renamed') });
    expect(state.tabs[0]!.node.name).toBe('Renamed');
  });

  it('opens environments next to requests and remembers the workspace', () => {
    const workspace: WorkspaceNode = { kind: 'workspace', id: 'w1', name: 'Main', type: null, key: 'workspace:w1' };
    const env: EnvironmentNode = { kind: 'environment', id: 'e1', uid: '7-e1', name: 'Local', workspaceId: 'w1', key: 'environment:e1' };
    let state = apply(initialTabs, { type: 'open', node: req('1'), pin: true, workspace }, { type: 'open', node: env, pin: true });
    expect(keys(state)).toEqual(['request:1', 'environment:e1']);
    expect(state.tabs[0]!.workspace).toBe(workspace);
    state = apply(state, { type: 'updateNode', node: { ...env, name: 'Renamed' } });
    expect(state.tabs[1]!.node.name).toBe('Renamed');
  });
});
