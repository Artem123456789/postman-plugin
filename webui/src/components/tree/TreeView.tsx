import { useCallback, useEffect, type KeyboardEvent } from 'react';
import { ROOT } from '../../state/treeStore';
import type { TreeController } from '../../state/useTree';
import { TreeRow } from './TreeRow';

interface TreeViewProps {
  tree: TreeController;
  label: string;
  /** Keys of rows to show with a check mark. */
  markedKeys?: ReadonlySet<string>;
  onContextMenu: (x: number, y: number) => void;
  onOpen: (key: string, pin: boolean) => void;
  onRename: () => void;
  onDelete: () => void;
}

/** The explorer tree, with keyboard navigation like IntelliJ trees (arrows, Enter, F2, Delete). */
export function TreeView({ tree, label, markedKeys, onContextMenu, onOpen, onRename, onDelete }: TreeViewProps) {
  const { state, rows, dispatch } = tree;
  const selected = state.selected;

  const select = useCallback((key: string) => dispatch({ type: 'select', key }), [dispatch]);
  const toggle = useCallback((key: string) => dispatch({ type: 'toggle', key }), [dispatch]);
  const contextMenu = useCallback((_key: string, x: number, y: number) => onContextMenu(x, y), [onContextMenu]);

  // Keep the selected row in view (e.g. after keyboard navigation or creating a node).
  useEffect(() => {
    if (selected) document.getElementById(`tree-${selected}`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const nodeRows = rows.filter((r) => r.type === 'node');
    const index = nodeRows.findIndex((r) => r.key === selected);
    const current = index >= 0 ? nodeRows[index] : undefined;
    const move = (i: number) => {
      const target = nodeRows[Math.max(0, Math.min(nodeRows.length - 1, i))];
      if (target) select(target.key);
    };

    switch (e.key) {
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index < 0 ? 0 : index - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(nodeRows.length - 1);
        break;
      case 'ArrowRight':
        if (current?.type !== 'node') return;
        if (current.expandable && !current.expanded) toggle(current.key);
        else if (current.expanded) move(index + 1);
        break;
      case 'ArrowLeft': {
        if (current?.type !== 'node') return;
        const parent = state.parent[current.key];
        if (current.expanded) toggle(current.key);
        // The parent can be hidden: a focused workspace isn't shown itself.
        else if (parent && parent !== ROOT && nodeRows.some((r) => r.key === parent)) select(parent);
        break;
      }
      case 'Enter':
        if (current?.type === 'node' && current.expandable) toggle(current.key);
        else if (current?.type === 'node') onOpen(current.key, true);
        break;
      case 'F2':
        if (current) onRename();
        break;
      case 'Delete':
      case 'Backspace':
        if (current) onDelete();
        break;
      case 'ContextMenu': {
        const el = selected ? document.getElementById(`tree-${selected}`) : null;
        if (el) {
          const rect = el.getBoundingClientRect();
          onContextMenu(rect.left + 24, rect.bottom);
        }
        break;
      }
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <div className="tree" role="tree" aria-label={label} tabIndex={0} onKeyDown={onKeyDown}>
      {rows.map((row) => (
        <TreeRow
          key={row.key}
          row={row}
          selected={row.type === 'node' && row.key === selected}
          marked={row.type === 'node' && !!markedKeys?.has(row.key)}
          onSelect={select}
          onToggle={toggle}
          onOpen={onOpen}
          onContextMenu={contextMenu}
        />
      ))}
    </div>
  );
}
