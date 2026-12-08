import type { CSSProperties } from 'react';
import { DeleteIcon, LockIcon, UnlockIcon } from './icons';

/** What a row needs; `secret` is used with the `secrets` option. */
export interface KvRow {
  key: string;
  value: string;
  enabled: boolean;
  secret?: boolean;
}

interface KeyValueTableProps<T extends KvRow> {
  /** Used in the accessible labels, e.g. "Header" or "Query parameter". */
  itemLabel: string;
  rows: T[];
  onChange?: (rows: T[]) => void;
  /** The row that typing into the empty last row creates. */
  blank?: T;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  /** Adds a checkbox per row to switch it off without deleting it. */
  toggleable?: boolean;
  /** Adds a lock per row; a secret value is masked. */
  secrets?: boolean;
  /** For a row whose value cannot be edited here (a form-data file): the text to show instead. */
  lockedValue?: (row: T) => string | null;
  /** Shows the rows only: no empty row, no delete buttons. */
  readOnly?: boolean;
}

/**
 * A Postman-style key/value grid. The last row is always empty: typing into it adds an entry.
 * Rows are keyed by index, so the empty row's inputs become the new entry's inputs and keep focus.
 */
export function KeyValueTable<T extends KvRow>({
  itemLabel,
  rows,
  onChange = () => undefined,
  blank = { key: '', value: '', enabled: true } as T,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  toggleable = false,
  secrets = false,
  lockedValue,
  readOnly = false,
}: KeyValueTableProps<T>) {
  const update = (index: number, changes: Partial<KvRow>) =>
    onChange(
      index === rows.length
        ? [...rows, { ...blank, ...changes }]
        : rows.map((row, i) => (i === index ? { ...row, ...changes } : row)),
    );

  // The columns depend on the options; app.css places the cells by grid area.
  const columns = [toggleable && '28px', 'minmax(0, 2fr)', 'minmax(0, 3fr)', secrets && '30px', !readOnly && '30px'];
  const areas = [toggleable && 'toggle', 'key', 'value', secrets && 'secret', !readOnly && 'delete'];
  const side = [secrets && 'secret', !readOnly && 'delete'].filter(Boolean);
  const compactColumns = [toggleable && '28px', 'minmax(0, 1fr)', ...side.map(() => '30px')];
  const compactArea = (field: 'key' | 'value') => [toggleable && 'toggle', field, ...side].filter(Boolean).join(' ');
  const style = {
    '--kv-columns': columns.filter(Boolean).join(' '),
    '--kv-areas': `'${areas.filter(Boolean).join(' ')}'`,
    '--kv-compact-columns': compactColumns.filter(Boolean).join(' '),
    '--kv-compact-areas': `'${compactArea('key')}' '${compactArea('value')}'`,
  } as CSSProperties;

  const shown = readOnly ? rows : [...rows, blank];

  return (
    <div className={`kv${readOnly ? ' read-only' : ''}`} role="table" aria-label={`${itemLabel}s`} style={style}>
      <div className="kv-row kv-head" role="row">
        {toggleable && <span className="kv-toggle" />}
        <span role="columnheader" className="kv-key">Key</span>
        <span role="columnheader" className="kv-value">Value</span>
        {secrets && <span className="kv-secret" />}
        {!readOnly && <span className="kv-delete" />}
      </div>
      {shown.map((row, i) => {
        const ghost = !readOnly && i === rows.length;
        const locked = ghost ? null : lockedValue?.(row) ?? null;
        const masked = secrets && !!row.secret;
        return (
          <div className={`kv-row${ghost ? ' ghost' : ''}${row.enabled || ghost ? '' : ' disabled'}`} role="row" key={i}>
            {toggleable && (
              <span className="kv-toggle">
                {!ghost && (
                  <input type="checkbox" checked={row.enabled} disabled={readOnly}
                    aria-label={`Use ${itemLabel.toLowerCase()} ${row.key}`}
                    title={row.enabled ? 'Enabled. Clear to switch it off' : 'Disabled. Check to use it'}
                    onChange={(e) => update(i, { enabled: e.target.checked })} />
                )}
              </span>
            )}
            <input className="kv-key" aria-label={`${itemLabel} name`} placeholder={ghost ? keyPlaceholder : ''}
              value={row.key} readOnly={readOnly} onChange={(e) => update(i, { key: e.target.value })} spellCheck={false} />
            {locked !== null ? (
              <input className="kv-value locked" aria-label={`${itemLabel} value`} value={locked} readOnly
                title="Edit this value in Postman" />
            ) : (
              <input className="kv-value" aria-label={`${itemLabel} value`} placeholder={ghost ? valuePlaceholder : ''}
                type={masked ? 'password' : 'text'} autoComplete="off"
                value={row.value} readOnly={readOnly} onChange={(e) => update(i, { value: e.target.value })} spellCheck={false} />
            )}
            {secrets && (
              <span className="kv-secret">
                {!ghost && (
                  <button type="button" className={`icon-button${masked ? ' on' : ''}`} disabled={readOnly}
                    title={masked ? 'Secret: the value is masked. Click to show it' : 'Mark as secret'}
                    aria-pressed={masked} onClick={() => update(i, { secret: !masked })}>
                    {masked ? <LockIcon /> : <UnlockIcon />}
                  </button>
                )}
              </span>
            )}
            {!readOnly && (ghost ? (
              <span className="kv-delete" />
            ) : (
              <button type="button" className="icon-button kv-delete" title={`Remove ${itemLabel.toLowerCase()}`}
                onClick={() => onChange(rows.filter((_, j) => j !== i))}>
                <DeleteIcon />
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
