import { useCallback, useEffect, useReducer, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { api, errorMessage } from '../api/postman';
import type { EnvironmentNode, PostmanNode, RequestNode, User, WorkspaceNode } from '../bridge/types';
import { EnvironmentsProvider, useEnvironments } from '../state/environments';
import { initialTabs, tabsReducer, type EditorNode, type Tab } from '../state/tabsStore';
import { ancestorsOf, containerOf, findSelfOrAncestor, ROOT, type TreeState } from '../state/treeStore';
import { useElementSize } from '../state/useElementSize';
import { loadCollectionsTree, loadEnvironmentsTree, useTree, type TreeController } from '../state/useTree';
import { ConfirmDialog } from './dialogs/ConfirmDialog';
import { NameDialog } from './dialogs/NameDialog';
import { NewRequestDialog, type NewRequestInput } from './dialogs/NewRequestDialog';
import { EnvironmentEditor } from './EnvironmentEditor';
import {
  AddIcon, BackIcon, CheckIcon, ChevronIcon, CloseIcon, CollectionIcon, DeleteIcon, EditIcon, EnvironmentIcon, FolderIcon, LogoutIcon, MoreIcon,
  RefreshIcon, WorkspaceIcon,
} from './icons';
import { Menu, type MenuItem } from './Menu';
import { RequestDetails } from './RequestDetails';
import { RequestTabs } from './RequestTabs';
import { useToasts } from './Toasts';
import { TreeView } from './tree/TreeView';

type DialogState =
  | { kind: 'name'; title: string; initialName?: string; okText: string; onSubmit: (name: string) => void }
  | { kind: 'newRequest'; onSubmit: (input: NewRequestInput) => void }
  | { kind: 'confirm'; title: string; message: string; okText: string; danger?: boolean; onConfirm: () => void }
  | null;

type MenuState = { kind: 'context' | 'new' | 'sidebar' | 'workspaces'; x: number; y: number } | { kind: 'tab'; key: string; x: number; y: number } | null;

/** What the sidebar shows: the collections tree or the environments tree. */
type SidebarView = 'collections' | 'environments';

/** From this width on, the sidebar sits next to the editor instead of above it. */
const WIDE_LAYOUT = 640;
/** Below this width, rows and the request bar stack (see [data-compact] in app.css). */
const COMPACT_LAYOUT = 400;
const MIN_SIDEBAR = 200;

const KIND_LABEL: Record<PostmanNode['kind'], string> = {
  workspace: 'workspace',
  collection: 'collection',
  folder: 'folder',
  request: 'request',
  environment: 'environment',
};

function deleteMessage(node: PostmanNode): string {
  switch (node.kind) {
    case 'workspace':
      return `Delete workspace "${node.name}"? Collections and other elements that exist only in this workspace are deleted too. This cannot be undone.`;
    case 'collection':
      return `Delete collection "${node.name}" with all its folders and requests? This cannot be undone.`;
    case 'folder':
      return `Delete folder "${node.name}" with everything inside it? This cannot be undone.`;
    case 'request':
      return `Delete request "${node.name}"? This cannot be undone.`;
    case 'environment':
      return `Delete environment "${node.name}" with all its variables? This cannot be undone.`;
  }
}

/** Collection and folder names above `key`, or null when the tree doesn't have the node loaded. */
function pathOf(state: TreeState, key: string): string[] | null {
  if (!state.nodes[key]) return null;
  return ancestorsOf(state, key)
    .reverse()
    .map((k) => state.nodes[k])
    .filter((n): n is PostmanNode => !!n && n.kind !== 'workspace')
    .map((n) => n.name);
}

function readSetting(name: string, fallback: number): number {
  try {
    const value = Number(window.localStorage.getItem(`postmanagent.${name}`));
    return value > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function writeSetting(name: string, value: number | string): void {
  try {
    window.localStorage.setItem(`postmanagent.${name}`, String(value));
  } catch {
    // Storage may be unavailable; the setting just isn't remembered.
  }
}

function readView(): SidebarView {
  try {
    return window.localStorage.getItem('postmanagent.sidebarView') === 'environments' ? 'environments' : 'collections';
  } catch {
    return 'collections';
  }
}

/** The key of the workspace the sidebar is focused on, or null for the workspace list. */
function readFocus(): string | null {
  try {
    return window.localStorage.getItem('postmanagent.workspace') || null;
  } catch {
    return null;
  }
}

function writeFocus(key: string | null): void {
  try {
    if (key) window.localStorage.setItem('postmanagent.workspace', key);
    else window.localStorage.removeItem('postmanagent.workspace');
  } catch {
    // Storage may be unavailable; the workspace just isn't remembered.
  }
}

const clampSidebar = (width: number, total: number) => Math.round(Math.max(MIN_SIDEBAR, Math.min(width, total * 0.6)));

/** The main page once logged in: sidebar with the workspace trees, and tabs with an editor. */
export function Explorer({ user }: { user: User }) {
  return (
    <EnvironmentsProvider>
      <ExplorerContent user={user} />
    </EnvironmentsProvider>
  );
}

function ExplorerContent({ user }: { user: User }) {
  // One workspace at a time: both trees show only the focused workspace's contents.
  const [focus, setFocus] = useState<string | null>(readFocus);
  const collectionsTree = useTree(loadCollectionsTree, focus);
  const environmentsTree = useTree(loadEnvironmentsTree, focus);
  const [view, setView] = useState<SidebarView>(readView);
  const tree: TreeController = view === 'collections' ? collectionsTree : environmentsTree;
  const otherTree = view === 'collections' ? environmentsTree : collectionsTree;
  const { state, reload } = tree;
  const stateRef = useRef(state);
  stateRef.current = state;
  const collectionsRef = useRef(collectionsTree.state);
  collectionsRef.current = collectionsTree.state;
  const toasts = useToasts();
  const envs = useEnvironments();

  const [tabsState, dispatchTabs] = useReducer(tabsReducer, initialTabs);
  const { tabs, active } = tabsState;
  const [reloadTokens, setReloadTokens] = useState<Record<string, number>>({});

  const [dialog, setDialog] = useState<DialogState>(null);
  const [menu, setMenu] = useState<MenuState>(null);

  const [rootRef, size] = useElementSize<HTMLDivElement>();
  const mainRef = useRef<HTMLDivElement>(null);
  const wide = size.width >= WIDE_LAYOUT;
  const compact = size.width > 0 && size.width < COMPACT_LAYOUT;
  const [sidebarWidth, setSidebarWidth] = useState(() => readSetting('sidebarWidth', 280));
  const [split, setSplit] = useState(() => readSetting('split', 0.45));
  const [responseSplit, setResponseSplit] = useState(() => readSetting('responseSplit', 0.55));

  useEffect(() => writeSetting('sidebarWidth', sidebarWidth), [sidebarWidth]);
  useEffect(() => writeSetting('split', split), [split]);
  useEffect(() => writeSetting('responseSplit', responseSplit), [responseSplit]);
  useEffect(() => writeSetting('sidebarView', view), [view]);
  useEffect(() => writeFocus(focus), [focus]);

  const focusNode = focus ? state.nodes[focus] ?? collectionsTree.state.nodes[focus] ?? null : null;
  const focusedWorkspace = focusNode?.kind === 'workspace' ? focusNode : null;
  const rootChildren = collectionsTree.state.children[ROOT];
  const workspaces: WorkspaceNode[] = rootChildren?.status === 'loaded'
    ? rootChildren.keys.map((k) => collectionsTree.state.nodes[k]).filter((n): n is WorkspaceNode => n?.kind === 'workspace')
    : [];

  // Leave a workspace that no longer exists (deleted here or elsewhere).
  useEffect(() => {
    if (focus && rootChildren?.status === 'loaded' && !rootChildren.keys.includes(focus)) setFocus(null);
  }, [focus, rootChildren]);

  const selectedNode = state.selected ? state.nodes[state.selected] ?? null : null;
  const workspace = focusedWorkspace ?? findSelfOrAncestor(state, state.selected, 'workspace');
  // New folders and requests go into the selection of the collections tree, whatever the view.
  const container = containerOf(collectionsTree.state, collectionsTree.state.selected);

  const closeDialog = useCallback(() => setDialog(null), []);
  const closeMenu = useCallback(() => setMenu(null), []);

  /** Runs a backend call; errors become toasts. */
  const run = async <T,>(work: () => Promise<T>, then: (result: T) => void) => {
    try {
      then(await work());
    } catch (error) {
      toasts.error(errorMessage(error));
    }
  };

  const bumpReload = (key: string) => setReloadTokens((tokens) => ({ ...tokens, [key]: (tokens[key] ?? 0) + 1 }));

  const treeOf = (node: EditorNode | PostmanNode): TreeController =>
    node.kind === 'environment' ? environmentsTree : collectionsTree;

  /** The tree's current node for a tab (it may have been renamed or saved), else the one it opened with. */
  const nodeOf = (tab: Tab): EditorNode => {
    const live = treeOf(tab.node).state.nodes[tab.key];
    return live?.kind === tab.node.kind ? (live as EditorNode) : tab.node;
  };

  /** Workspace changes show in both trees. */
  const reloadWorkspaces = (options: { select?: string } = {}) => {
    reload(ROOT, options);
    otherTree.reload(ROOT);
  };

  // ---- Tabs ----

  const openNode = useCallback((key: string, pin: boolean) => {
    const current = stateRef.current;
    const node = current.nodes[key];
    if (node?.kind === 'workspace') {
      setFocus(key);
      return;
    }
    if (node?.kind !== 'request' && node?.kind !== 'environment') return;
    const workspaceNode = findSelfOrAncestor(current, key, 'workspace');
    dispatchTabs({ type: 'open', node, path: pathOf(current, key) ?? [], workspace: workspaceNode, pin });
  }, []);

  const activateTab = (key: string) => {
    dispatchTabs({ type: 'activate', key });
    const tab = tabs.find((t) => t.key === key);
    if (!tab) return;
    const owner = treeOf(tab.node);
    if (owner.state.nodes[key]) owner.dispatch({ type: 'select', key });
  };

  const pinTab = useCallback((key: string) => dispatchTabs({ type: 'pin', key }), []);
  const onDirtyChange = useCallback((key: string, dirty: boolean) => dispatchTabs({ type: 'setDirty', key, dirty }), []);

  const closeTabs = (keys: string[]) => {
    const dirty = tabs.filter((t) => t.dirty && keys.includes(t.key));
    if (dirty.length === 0) {
      dispatchTabs({ type: 'close', keys });
      return;
    }
    setDialog({
      kind: 'confirm',
      title: 'Unsaved Changes',
      message: dirty.length === 1
        ? `"${nodeOf(dirty[0]!).name}" has unsaved changes. Close it and discard them?`
        : `${dirty.length} tabs have unsaved changes. Close them and discard the changes?`,
      okText: 'Discard',
      danger: true,
      onConfirm: () => {
        setDialog(null);
        dispatchTabs({ type: 'close', keys });
      },
    });
  };

  // ---- Actions ----

  const refresh = () => {
    envs.invalidate();
    if (selectedNode) {
      reload(selectedNode.key);
      if (selectedNode.kind === 'request' || selectedNode.kind === 'environment') bumpReload(selectedNode.key);
    } else {
      reload(ROOT);
    }
  };

  const newWorkspace = () =>
    setDialog({
      kind: 'name', title: 'New Workspace', okText: 'Create',
      onSubmit: (name) => {
        setDialog(null);
        void run(() => api.createWorkspace(name), (created) => {
          reloadWorkspaces();
          setFocus(created.key);
        });
      },
    });

  const newCollection = () => {
    if (!workspace) return;
    setDialog({
      kind: 'name', title: `New Collection in ${workspace.name}`, okText: 'Create',
      onSubmit: (name) => {
        setDialog(null);
        void run(() => api.createCollection(workspace, name),
          (created) => {
            setFocus(workspace.key);
            reload(workspace.key, { select: created.key, expand: true });
          });
      },
    });
  };

  const newEnvironment = () => {
    if (!workspace) return;
    const target: WorkspaceNode = workspace;
    setDialog({
      kind: 'name', title: `New Environment in ${target.name}`, okText: 'Create',
      onSubmit: (name) => {
        setDialog(null);
        void run(() => api.createEnvironment(target, name), (created) => {
          envs.invalidate();
          setFocus(target.key);
          environmentsTree.reload(target.key, { select: created.key, expand: true });
          dispatchTabs({ type: 'open', node: created, workspace: target, pin: true });
        });
      },
    });
  };

  const newFolder = () => {
    if (!container) return;
    setDialog({
      kind: 'name', title: 'New Folder', okText: 'Create',
      onSubmit: (name) => {
        setDialog(null);
        void run(() => api.createFolder(container.collectionId, container.folderId, name),
          (created) => collectionsTree.reload(container.key, { select: created.key, expand: true }));
      },
    });
  };

  const newRequest = () => {
    if (!container) return;
    const current = collectionsRef.current;
    const path = [...(pathOf(current, container.key) ?? []), current.nodes[container.key]?.name ?? ''].filter(Boolean);
    const workspaceNode = findSelfOrAncestor(current, container.key, 'workspace');
    setDialog({
      kind: 'newRequest',
      onSubmit: (input) => {
        setDialog(null);
        void run(() => api.createRequest({ collectionId: container.collectionId, folderId: container.folderId, ...input }),
          (created) => {
            collectionsTree.reload(container.key, { select: created.key, expand: true });
            dispatchTabs({ type: 'open', node: created, path, workspace: workspaceNode, pin: true });
          });
      },
    });
  };

  const rename = () => {
    const node = selectedNode;
    if (!node) return;
    setDialog({
      kind: 'name', title: `Rename ${KIND_LABEL[node.kind]}`, initialName: node.name, okText: 'Rename',
      onSubmit: (name) => {
        setDialog(null);
        if (name === node.name) return;
        void run(() => api.rename(node, name), () => {
          if (node.kind === 'workspace') reloadWorkspaces({ select: node.key });
          else reload(state.parent[node.key] ?? ROOT, { select: node.key });
          if (node.kind === 'request' || node.kind === 'environment') {
            dispatchTabs({ type: 'updateNode', node: { ...node, name } });
            bumpReload(node.key);
          }
          if (node.kind === 'environment') envs.invalidate();
        });
      },
    });
  };

  const remove = () => {
    const node = selectedNode;
    if (!node) return;
    setDialog({
      kind: 'confirm', title: 'Delete from Postman', message: deleteMessage(node), okText: 'Delete', danger: true,
      onConfirm: () => {
        setDialog(null);
        void run(() => api.remove(node), () => {
          // Close the tabs of the deleted node and of everything inside it.
          const gone = tabs
            .filter((t) => t.key === node.key ||
              ancestorsOf(treeOf(t.node).state, t.key).includes(node.key) ||
              (node.kind === 'collection' && t.node.kind === 'request' && t.node.collectionId === node.id) ||
              (node.kind === 'workspace' && t.workspace?.id === node.id))
            .map((t) => t.key);
          if (gone.length > 0) dispatchTabs({ type: 'close', keys: gone });
          if (node.kind === 'environment') {
            if (envs.activeId(node.workspaceId) === node.id) envs.setActive(node.workspaceId, null);
            envs.invalidate();
          }
          if (node.kind === 'workspace') {
            envs.setActive(node.id, null);
            if (node.key === focus) setFocus(null);
            reloadWorkspaces();
            return;
          }
          const parent = state.parent[node.key] ?? ROOT;
          reload(parent, parent === ROOT || parent === focus ? {} : { select: parent });
        });
      },
    });
  };

  const toggleActive = (environment: EnvironmentNode) => {
    const isActive = envs.activeId(environment.workspaceId) === environment.id;
    envs.setActive(environment.workspaceId, isActive ? null : environment.id);
  };

  const logout = () =>
    setDialog({
      kind: 'confirm', title: 'Log Out', message: 'Log out of Postman and forget the saved API key?', okText: 'Log Out',
      onConfirm: () => {
        setDialog(null);
        // The IDE answers with an "auth" event, which switches back to the login page.
        void run(() => api.logout(), () => undefined);
      },
    });

  const onRequestSaved = useCallback(
    (updated: RequestNode) => {
      dispatchTabs({ type: 'updateNode', node: updated });
      collectionsTree.reload(updated.key, { select: updated.key });
    },
    [collectionsTree.reload],
  );

  const onEnvironmentSaved = useCallback(
    (updated: EnvironmentNode) => {
      dispatchTabs({ type: 'updateNode', node: updated });
      environmentsTree.reload(updated.key, { select: updated.key });
    },
    [environmentsTree.reload],
  );

  // ---- Menus ----

  const newItems: MenuItem[] = view === 'collections'
    ? [
      { label: 'Workspace', icon: <WorkspaceIcon />, onSelect: newWorkspace },
      { label: 'Collection', icon: <CollectionIcon />, disabled: !workspace, onSelect: newCollection },
      { label: 'Folder', icon: <FolderIcon />, disabled: !container, onSelect: newFolder },
      { label: 'Request', icon: <AddIcon />, disabled: !container, onSelect: newRequest },
    ]
    : [
      { label: 'Workspace', icon: <WorkspaceIcon />, onSelect: newWorkspace },
      { label: 'Environment', icon: <EnvironmentIcon />, disabled: !workspace, onSelect: newEnvironment },
    ];

  const nodeItems: MenuItem[] = [
    { label: 'Rename…', icon: <EditIcon />, shortcut: 'F2', disabled: !selectedNode, onSelect: rename },
    { label: 'Delete…', icon: <DeleteIcon />, danger: true, disabled: !selectedNode, onSelect: remove },
  ];

  const environmentItems: MenuItem[] = selectedNode?.kind === 'environment'
    ? [
      envs.activeId(selectedNode.workspaceId) === selectedNode.id
        ? { label: 'Deactivate', onSelect: () => toggleActive(selectedNode) }
        : { label: 'Set Active', icon: <CheckIcon />, onSelect: () => toggleActive(selectedNode) },
      'separator',
    ]
    : [];

  const contextItems: MenuItem[] = [
    ...newItems.map((item) => (item === 'separator' ? item : { ...item, label: `New ${item.label}` })),
    'separator',
    ...environmentItems,
    ...nodeItems,
    'separator',
    { label: 'Refresh', icon: <RefreshIcon />, onSelect: refresh },
  ];

  const sidebarItems: MenuItem[] = [
    ...nodeItems,
    'separator',
    { label: 'Log Out', icon: <LogoutIcon />, onSelect: logout },
  ];

  const workspaceItems: MenuItem[] = [
    ...workspaces.map((ws): MenuItem => ({
      label: ws.name,
      icon: ws.key === focus ? <CheckIcon /> : <WorkspaceIcon />,
      onSelect: () => setFocus(ws.key),
    })),
    ...(workspaces.length > 0 ? ['separator' as const] : []),
    { label: 'All Workspaces', icon: <BackIcon />, disabled: !focus, onSelect: () => setFocus(null) },
  ];

  const tabItems = (key: string): MenuItem[] => [
    { label: 'Close', icon: <CloseIcon />, onSelect: () => closeTabs([key]) },
    { label: 'Close Others', disabled: tabs.length < 2, onSelect: () => closeTabs(tabs.filter((t) => t.key !== key).map((t) => t.key)) },
    { label: 'Close All', onSelect: () => closeTabs(tabs.map((t) => t.key)) },
  ];

  const menuItems = menu === null ? [] : menu.kind === 'tab' ? tabItems(menu.key)
    : menu.kind === 'new' ? newItems : menu.kind === 'sidebar' ? sidebarItems
    : menu.kind === 'workspaces' ? workspaceItems : contextItems;

  const openMenuBelow = (kind: 'new' | 'sidebar' | 'workspaces') => (e: ReactMouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMenu({ kind, x: rect.left, y: rect.bottom + 2 });
  };

  // ---- Split between sidebar and editor ----

  const startResize = (e: ReactMouseEvent) => {
    e.preventDefault();
    const cursorClass = wide ? 'resizing-col' : 'resizing-row';
    const onMove = (ev: MouseEvent) => {
      const rect = mainRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (wide) {
        setSidebarWidth(clampSidebar(ev.clientX - rect.left, rect.width));
      } else if (rect.height > 0) {
        setSplit(Math.min(0.85, Math.max(0.15, (ev.clientY - rect.top) / rect.height)));
      }
    };
    const onUp = () => {
      document.body.classList.remove(cursorClass);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    document.body.classList.add(cursorClass);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const sidebarStyle = wide ? { width: clampSidebar(sidebarWidth, size.width) } : { flexBasis: `${split * 100}%` };

  const activeTab = tabs.find((t) => t.key === active) ?? null;
  const statusWorkspace = activeTab?.workspace ?? null;
  const statusEnvironment = statusWorkspace ? envs.activeId(statusWorkspace.id) : null;

  return (
    <div className="explorer" ref={rootRef} data-layout={wide ? 'wide' : 'narrow'} data-compact={compact || undefined}>
      <div className="explorer-main" ref={mainRef}>
        <aside className="sidebar" style={sidebarStyle}>
          <div className="sidebar-header" role="toolbar">
            {focus ? (
              <>
                <button type="button" className="icon-button" title="All workspaces" onClick={() => setFocus(null)}>
                  <BackIcon />
                </button>
                <button type="button" className="workspace-switcher" title="Switch workspace" onClick={openMenuBelow('workspaces')}>
                  <span className="sidebar-title">{focusedWorkspace?.name ?? 'Loading…'}</span>
                  <ChevronIcon open />
                </button>
              </>
            ) : (
              <span className="sidebar-title">Workspaces</span>
            )}
            <button type="button" className="new-button" title="New…" onClick={openMenuBelow('new')}>
              <AddIcon /> New
            </button>
            <button type="button" className="icon-button" title="Refresh" onClick={refresh}><RefreshIcon /></button>
            <button type="button" className="icon-button" title="More actions" onClick={openMenuBelow('sidebar')}><MoreIcon /></button>
            <button type="button" className="icon-button" title="Log Out" aria-label="Log Out" onClick={logout}><LogoutIcon /></button>
          </div>
          <div className="sidebar-views" role="tablist" aria-label="Sidebar view">
            <button type="button" role="tab" aria-selected={view === 'collections'}
              className={`sidebar-view${view === 'collections' ? ' active' : ''}`} onClick={() => setView('collections')}>
              Collections
            </button>
            <button type="button" role="tab" aria-selected={view === 'environments'}
              className={`sidebar-view${view === 'environments' ? ' active' : ''}`} onClick={() => setView('environments')}>
              Environments
            </button>
          </div>
          <div className="pane tree-pane">
            <TreeView key={view} tree={tree} label={!focus ? 'Postman workspaces' : view === 'collections' ? 'Postman collections' : 'Postman environments'}
              markedKeys={view === 'environments' ? envs.activeKeys : undefined}
              onOpen={openNode} onRename={rename} onDelete={remove}
              onContextMenu={(x, y) => setMenu({ kind: 'context', x, y })} />
          </div>
        </aside>

        <div className="divider" role="separator" aria-orientation={wide ? 'vertical' : 'horizontal'} onMouseDown={startResize} />

        <main className="editor">
          <RequestTabs
            tabs={tabs}
            active={active}
            nodeOf={nodeOf}
            onActivate={activateTab}
            onClose={closeTabs}
            onPin={pinTab}
            onContextMenu={(key, x, y) => setMenu({ kind: 'tab', key, x, y })}
            onNew={container ? newRequest : undefined}
          />
          {tabs.length === 0 ? (
            <div className="empty-state editor-empty">
              <div>
                <div className="empty-title">Nothing open</div>
                <div>Select a request or an environment in the sidebar to open it here.</div>
              </div>
            </div>
          ) : (
            tabs.map((tab) => {
              const node = nodeOf(tab);
              return (
                <div className="editor-page" key={tab.key} hidden={tab.key !== active}>
                  {node.kind === 'request' ? (
                    <RequestDetails
                      request={node}
                      path={pathOf(collectionsTree.state, tab.key) ?? tab.path}
                      workspace={tab.workspace}
                      reloadToken={reloadTokens[tab.key] ?? 0}
                      split={responseSplit}
                      onSplitChange={setResponseSplit}
                      onSaved={onRequestSaved}
                      onDirtyChange={onDirtyChange}
                    />
                  ) : (
                    <EnvironmentEditor
                      environment={node}
                      workspaceName={tab.workspace?.name ?? null}
                      reloadToken={reloadTokens[tab.key] ?? 0}
                      onSaved={onEnvironmentSaved}
                      onDirtyChange={onDirtyChange}
                    />
                  )}
                </div>
              );
            })
          )}
        </main>
      </div>

      <div className="status-bar">
        Signed in as {user.name}
        {statusWorkspace && (
          <StatusEnvironment workspace={statusWorkspace} environmentId={statusEnvironment} />
        )}
      </div>

      {menu && <Menu x={menu.x} y={menu.y} items={menuItems} onClose={closeMenu} />}

      {dialog?.kind === 'name' && (
        <NameDialog title={dialog.title} initialName={dialog.initialName} okText={dialog.okText}
          onSubmit={dialog.onSubmit} onCancel={closeDialog} />
      )}
      {dialog?.kind === 'newRequest' && <NewRequestDialog onSubmit={dialog.onSubmit} onCancel={closeDialog} />}
      {dialog?.kind === 'confirm' && (
        <ConfirmDialog title={dialog.title} message={dialog.message} okText={dialog.okText} danger={dialog.danger}
          onConfirm={dialog.onConfirm} onCancel={closeDialog} />
      )}
    </div>
  );
}

/** "· Environment: Local" in the status bar, for the workspace of the open tab. */
function StatusEnvironment({ workspace, environmentId }: { workspace: WorkspaceNode; environmentId: string | null }) {
  const envs = useEnvironments();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (!environmentId) {
      setName(null);
      return;
    }
    let cancelled = false;
    envs.list(workspace).then(
      (list) => !cancelled && setName(list.find((e) => e.id === environmentId)?.name ?? null),
      () => !cancelled && setName(null),
    );
    return () => {
      cancelled = true;
    };
    // Refetch when the data can have changed, not on every provider update.
  }, [workspace.id, environmentId, envs.version]);

  return <span className="status-env"> · Environment: {name ?? 'none'}</span>;
}
