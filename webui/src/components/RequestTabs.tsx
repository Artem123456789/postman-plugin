import type { EditorNode, Tab } from '../state/tabsStore';
import { AddIcon, CloseIcon, EnvironmentIcon } from './icons';
import { methodClass, methodLabel } from './method';

interface RequestTabsProps {
  tabs: Tab[];
  active: string | null;
  /** The live tree node for a tab, when the tree has it (it may have been renamed). */
  nodeOf: (tab: Tab) => EditorNode;
  onActivate: (key: string) => void;
  onClose: (keys: string[]) => void;
  onPin: (key: string) => void;
  onContextMenu: (key: string, x: number, y: number) => void;
  /** Creates a request in the selected collection or folder; undefined when there is none. */
  onNew?: () => void;
}

/** The strip of open requests and environments above the editor, like Postman's tabs. */
export function RequestTabs({ tabs, active, nodeOf, onActivate, onClose, onPin, onContextMenu, onNew }: RequestTabsProps) {
  return (
    <div className="tabs">
      <div className="tab-list" role="tablist" aria-label="Open tabs">
        {tabs.map((tab) => {
          const node = nodeOf(tab);
          const isActive = tab.key === active;
          return (
            <div
              key={tab.key}
              id={`tab-${tab.key}`}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              className={`tab${isActive ? ' active' : ''}${tab.pinned ? '' : ' preview'}${tab.dirty ? ' dirty' : ''}`}
              title={node.kind === 'request' && node.url ? `${node.name}\n${node.method} ${node.url}` : node.name}
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              onMouseUp={(e) => {
                if (e.button === 1) onClose([tab.key]);
              }}
              onClick={() => onActivate(tab.key)}
              onDoubleClick={() => onPin(tab.key)}
              onContextMenu={(e) => {
                e.preventDefault();
                onActivate(tab.key);
                onContextMenu(tab.key, e.clientX, e.clientY);
              }}
            >
              {node.kind === 'request' ? (
                <span className={`tab-method ${methodClass(node.method)}`}>{methodLabel(node.method)}</span>
              ) : (
                <span className="tab-icon"><EnvironmentIcon /></span>
              )}
              <span className="tab-title">{node.name}</span>
              <button
                type="button"
                className="tab-close"
                title={tab.dirty ? 'Unsaved changes. Close' : 'Close'}
                aria-label={`Close ${node.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose([tab.key]);
                }}
              >
                <span className="tab-dirty-dot" />
                <CloseIcon />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className="icon-button tab-add" title="New Request" disabled={!onNew} onClick={onNew}>
        <AddIcon />
      </button>
    </div>
  );
}
