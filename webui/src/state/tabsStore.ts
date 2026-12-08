import type { EnvironmentNode, RequestNode, WorkspaceNode } from '../bridge/types';

/** What a tab can show. */
export type EditorNode = RequestNode | EnvironmentNode;

/**
 * Open request and environment tabs as plain data, plus a pure reducer (unit-tested in tabsStore.test.ts).
 *
 * Like Postman, a request opened with a single click goes into a "preview" tab (not pinned), which
 * the next single-click open replaces. Double-clicking, or editing the request, pins it.
 */

export interface Tab {
  key: string;
  node: EditorNode;
  /** Names of the collection and folders above the request, as they were when it was opened. */
  path: string[];
  /** The workspace the request or environment belongs to, when known (for its environments). */
  workspace: WorkspaceNode | null;
  pinned: boolean;
  dirty: boolean;
}

export interface TabsState {
  tabs: Tab[];
  active: string | null;
}

export const initialTabs: TabsState = { tabs: [], active: null };

export type TabsAction =
  | { type: 'open'; node: EditorNode; path?: string[]; workspace?: WorkspaceNode | null; pin?: boolean }
  | { type: 'activate'; key: string }
  | { type: 'close'; keys: string[] }
  | { type: 'pin'; key: string }
  | { type: 'setDirty'; key: string; dirty: boolean }
  /** The request or environment was saved or renamed: refresh what the tab shows. */
  | { type: 'updateNode'; node: EditorNode };

export function tabsReducer(state: TabsState, action: TabsAction): TabsState {
  switch (action.type) {
    case 'open': {
      const { node } = action;
      const existing = state.tabs.find((t) => t.key === node.key);
      if (existing) {
        const tabs = action.pin && !existing.pinned ? replace(state.tabs, node.key, { pinned: true }) : state.tabs;
        return { tabs, active: node.key };
      }
      const tab: Tab = {
        key: node.key, node, path: action.path ?? [], workspace: action.workspace ?? null, pinned: !!action.pin, dirty: false,
      };
      const previewIndex = state.tabs.findIndex((t) => !t.pinned && !t.dirty);
      const tabs = previewIndex >= 0
        ? state.tabs.map((t, i) => (i === previewIndex ? tab : t))
        : [...state.tabs, tab];
      return { tabs, active: node.key };
    }
    case 'activate':
      if (state.active === action.key || !state.tabs.some((t) => t.key === action.key)) return state;
      return { ...state, active: action.key };
    case 'close': {
      const closing = new Set(action.keys);
      const tabs = state.tabs.filter((t) => !closing.has(t.key));
      if (tabs.length === state.tabs.length) return state;
      let active = state.active;
      if (active !== null && closing.has(active)) {
        // Activate the nearest remaining tab, preferring the right-hand side like Postman.
        const index = state.tabs.findIndex((t) => t.key === active);
        const right = state.tabs.slice(index + 1).find((t) => !closing.has(t.key));
        const left = state.tabs.slice(0, index).reverse().find((t) => !closing.has(t.key));
        active = (right ?? left)?.key ?? null;
      }
      return { tabs, active };
    }
    case 'pin': {
      const tab = state.tabs.find((t) => t.key === action.key);
      if (!tab || tab.pinned) return state;
      return { ...state, tabs: replace(state.tabs, action.key, { pinned: true }) };
    }
    case 'setDirty': {
      const tab = state.tabs.find((t) => t.key === action.key);
      if (!tab || tab.dirty === action.dirty) return state;
      // An edited preview tab becomes a normal tab, so a later click can't replace it.
      const changes = action.dirty ? { dirty: true, pinned: true } : { dirty: false };
      return { ...state, tabs: replace(state.tabs, action.key, changes) };
    }
    case 'updateNode': {
      if (!state.tabs.some((t) => t.key === action.node.key)) return state;
      return { ...state, tabs: replace(state.tabs, action.node.key, { node: action.node }) };
    }
  }
}

function replace(tabs: Tab[], key: string, changes: Partial<Tab>): Tab[] {
  return tabs.map((t) => (t.key === key ? { ...t, ...changes } : t));
}
