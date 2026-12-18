import { memo } from 'react';
import type { Row } from '../../state/treeStore';
import { CheckIcon, ChevronIcon, CollectionIcon, EnvironmentIcon, ErrorIcon, FolderIcon, MoreIcon, WorkspaceIcon } from '../icons';
import { methodClass, methodLabel } from '../method';

const INDENT = 14;

interface TreeRowProps {
  row: Row;
  selected: boolean;
  /** Shows a check mark (the active environment). */
  marked?: boolean;
  onSelect: (key: string) => void;
  onToggle: (key: string) => void;
  /**
   * Opens a request or environment in a tab (a preview tab, or a pinned one for a double-click),
   * or enters a workspace from the workspace list.
   */
  onOpen: (key: string, pin: boolean) => void;
  onContextMenu: (key: string, x: number, y: number) => void;
}

export const TreeRow = memo(function TreeRow({ row, selected, marked, onSelect, onToggle, onOpen, onContextMenu }: TreeRowProps) {
  const indent = { paddingLeft: 6 + row.depth * INDENT };

  if (row.type === 'placeholder') {
    return (
      <div className={`tree-row placeholder ${row.status}`} style={indent} role="none">
        <span className="twisty" />
        {row.status === 'error' && <ErrorIcon />}
        <span className="label">
          {row.status === 'loading' ? 'Loading…' : row.status === 'empty' ? 'Nothing here yet' : row.message}
        </span>
      </div>
    );
  }

  const { node, key, expanded, expandable } = row;
  const isRequest = node.kind === 'request';
  // A workspace in the workspace list opens (is entered) instead of expanding.
  const openable = isRequest || node.kind === 'environment' || (node.kind === 'workspace' && !expandable);
  return (
    <div
      id={`tree-${key}`}
      className={`tree-row${selected ? ' selected' : ''}`}
      style={indent}
      role="treeitem"
      aria-selected={selected}
      aria-expanded={expandable ? expanded : undefined}
      title={isRequest ? node.url || undefined : undefined}
      onClick={() => {
        onSelect(key);
        if (openable) onOpen(key, false);
      }}
      onDoubleClick={() => {
        if (expandable) onToggle(key);
        else if (openable) onOpen(key, true);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onSelect(key);
        onContextMenu(key, e.clientX, e.clientY);
      }}
    >
      <span
        className="twisty"
        onClick={(e) => {
          e.stopPropagation();
          if (expandable) onToggle(key);
        }}
      >
        {expandable && <ChevronIcon open={expanded} />}
      </span>
      {node.kind === 'workspace' && <WorkspaceIcon />}
      {node.kind === 'collection' && <CollectionIcon />}
      {node.kind === 'folder' && <FolderIcon />}
      {node.kind === 'request' && <span className={`method ${methodClass(node.method)}`}>{methodLabel(node.method)}</span>}
      {node.kind === 'environment' && <EnvironmentIcon />}
      <span className="label">{node.name}</span>
      {marked && <span className="row-mark" title="Active environment"><CheckIcon /></span>}
      {node.kind === 'workspace' && node.type && <span className="hint">{node.type}</span>}
      <button
        type="button"
        className="icon-button row-more"
        title="More actions"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(key);
          const rect = e.currentTarget.getBoundingClientRect();
          onContextMenu(key, rect.left, rect.bottom + 2);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <MoreIcon />
      </button>
    </div>
  );
});
