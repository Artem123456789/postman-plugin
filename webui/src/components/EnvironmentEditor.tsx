import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { api, errorMessage } from '../api/postman';
import type { EnvironmentDetails, EnvironmentNode, Variable } from '../bridge/types';
import { useEnvironments } from '../state/environments';
import { CheckIcon } from './icons';
import { KeyValueTable } from './KeyValueTable';
import { useToasts } from './Toasts';

interface EnvironmentEditorProps {
  environment: EnvironmentNode;
  /** The workspace's name, for the breadcrumb. */
  workspaceName: string | null;
  /** Bump to re-fetch the environment (Refresh, Rename). */
  reloadToken: number;
  onSaved: (updated: EnvironmentNode) => void;
  onDirtyChange: (key: string, dirty: boolean) => void;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; original: EnvironmentDetails };

const BLANK: Variable = { key: '', value: '', enabled: true, secret: false };

function toSaved(form: EnvironmentDetails, original: EnvironmentDetails): EnvironmentDetails {
  return {
    name: form.name.trim() || original.name,
    values: form.values.filter((v) => v.key.trim()).map((v) => ({ ...v, key: v.key.trim() })),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Edits an environment's name and variables, and makes it the active one of its workspace. */
export function EnvironmentEditor({ environment, workspaceName, reloadToken, onSaved, onDirtyChange }: EnvironmentEditorProps) {
  const toasts = useToasts();
  const envs = useEnvironments();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [form, setForm] = useState<EnvironmentDetails | null>(null);
  const [saving, setSaving] = useState(false);
  const environmentRef = useRef(environment);
  environmentRef.current = environment;
  const key = environment.key;

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    api.getEnvironment(environmentRef.current).then(
      (details) => {
        if (cancelled) return;
        setLoad({ status: 'ready', original: details });
        setForm(details);
      },
      (error: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, reloadToken]);

  const original = load.status === 'ready' ? load.original : null;
  const dirty = useMemo(
    () => !!(form && original && !same(toSaved(form, original), toSaved(original, original))),
    [form, original],
  );

  useEffect(() => {
    onDirtyChange(key, dirty);
  }, [key, dirty, onDirtyChange]);

  if (load.status === 'error') return <div className="empty-state error">{load.message}</div>;
  if (!form || !original) return <div className="empty-state">Loading environment…</div>;

  const isActive = envs.activeId(environment.workspaceId) === environment.id;

  const save = async () => {
    if (saving || !dirty) return;
    const edited = toSaved(form, original);
    setSaving(true);
    try {
      const updated = await api.updateEnvironment(environment, edited);
      if (environmentRef.current.key === environment.key) {
        setLoad({ status: 'ready', original: edited });
        setForm(edited);
      }
      envs.invalidate();
      toasts.info(`Saved "${edited.name}"`);
      onSaved(updated);
    } catch (error) {
      toasts.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void save();
    }
  };

  return (
    <form className="request environment" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="request-header">
        <div className="breadcrumb">
          {workspaceName && (
            <span className="crumb-part">
              <span className="crumb">{workspaceName}</span>
              <span className="crumb-sep">/</span>
            </span>
          )}
          <input className="name-input" aria-label="Environment name" value={form.name} spellCheck={false}
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        {dirty && <span className="dirty-note" title="Unsaved changes">Unsaved</span>}
      </div>

      <div className="request-bar environment-bar">
        <button type="button" className={`active-toggle${isActive ? ' on' : ''}`} aria-pressed={isActive}
          title={isActive ? 'Requests of this workspace use this environment. Click to stop using it' : 'Use this environment for the requests of this workspace'}
          onClick={() => envs.setActive(environment.workspaceId, isActive ? null : environment.id)}>
          {isActive && <CheckIcon />}
          {isActive ? 'Active' : 'Set Active'}
        </button>
        <div className="request-actions">
          <button type="submit" className="primary" disabled={!dirty || saving} title="Save (Ctrl+S)">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" disabled={!dirty || saving} onClick={() => setForm(original)}>Revert</button>
        </div>
      </div>

      <div className="section-body">
        <div className="section-caption">Variables</div>
        <KeyValueTable itemLabel="Variable" rows={form.values} blank={BLANK} toggleable secrets
          keyPlaceholder="Add variable" onChange={(values) => setForm({ ...form, values })} />
        <div className="muted small">
          Use a variable as <code>{'{{name}}'}</code> in the URL, params, headers or body of any request in this workspace.
          Values are shared with your Postman team; secret values are masked.
        </div>
      </div>
    </form>
  );
}
