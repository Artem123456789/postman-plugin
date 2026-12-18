import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { api, errorMessage } from '../api/postman';
import { BridgeError } from '../bridge/bridge';
import {
  HTTP_METHODS,
  type FormField,
  type InheritedAuth,
  type KeyValue,
  type RequestBody,
  type RequestDetails as Details,
  type RequestNode,
  type WorkspaceNode,
} from '../bridge/types';
import { hasOwnAuth, INHERIT_AUTH } from '../state/auth';
import { useEnvironmentList, useEnvironments, useScopes } from '../state/environments';
import { syncParamsFromUrl, withQuery } from '../state/urlQuery';
import { buildOutgoing, unresolvedIn, variableTexts } from '../state/variables';
import { AuthEditor, type InheritedState } from './AuthEditor';
import { KeyValueTable } from './KeyValueTable';
import { methodClass } from './method';
import { ResponseView, type ResponseState } from './ResponseView';
import { useToasts } from './Toasts';

interface RequestDetailsProps {
  request: RequestNode;
  /** Collection and folder names above the request, for the breadcrumb. */
  path: string[];
  /** The request's workspace, for its environments; null if unknown. */
  workspace: WorkspaceNode | null;
  /** Bump to re-fetch the shown request (Refresh, Rename). */
  reloadToken: number;
  /** The share of the page height taken by the request (the response gets the rest). */
  split: number;
  onSplitChange: (split: number) => void;
  onSaved: (updated: RequestNode) => void;
  onDirtyChange: (key: string, dirty: boolean) => void;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; original: Details };

type Section = 'params' | 'auth' | 'headers' | 'body';

/** The body modes this editor can change and send. */
const EDITABLE_MODES = new Set(['none', 'raw', 'urlencoded', 'formdata']);

/** Postman's body modes, in the order its Body tab shows them. */
const BODY_MODES: { mode: string; label: string }[] = [
  { mode: 'none', label: 'none' },
  { mode: 'formdata', label: 'form-data' },
  { mode: 'urlencoded', label: 'x-www-form-urlencoded' },
  { mode: 'raw', label: 'raw' },
  { mode: 'binary', label: 'binary' },
  { mode: 'graphql', label: 'GraphQL' },
];

const RAW_LANGUAGES: { language: string; label: string }[] = [
  { language: 'text', label: 'Text' },
  { language: 'javascript', label: 'JavaScript' },
  { language: 'json', label: 'JSON' },
  { language: 'html', label: 'HTML' },
  { language: 'xml', label: 'XML' },
];

const BLANK_FIELD: FormField = { key: '', value: '', enabled: true, type: 'text' };

/** Postman's `file` body mode is called `binary` in the request model. */
const modeOf = (body: RequestBody) => (body.mode === 'file' ? 'binary' : body.mode);

const trimKeys = <T extends KeyValue>(rows: T[]) => rows.filter((r) => r.key.trim()).map((r) => ({ ...r, key: r.key.trim() }));

/** Normalizes the form into what gets saved; also used to detect unsaved changes. */
function toSaved(form: Details, original: Details): Details {
  return {
    name: form.name.trim() || original.name,
    method: form.method.trim().toUpperCase() || original.method,
    url: form.url.trim(),
    // Keys are not trimmed: they must match the URL's query text.
    params: form.params.filter((p) => p.key !== '' || p.value !== ''),
    headers: trimKeys(form.headers),
    body: {
      mode: form.body.mode,
      raw: form.body.raw,
      language: form.body.language,
      urlencoded: trimKeys(form.body.urlencoded),
      formdata: trimKeys(form.body.formdata),
    },
    auth: form.auth,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The details as loaded, with the params merged from the URL (the source of truth for enabled ones). */
function normalize(details: Details): Details {
  return { ...details, params: syncParamsFromUrl(details.url, details.params) };
}

/** Text for a form-data file field, which is shown but not editable. */
function fileLabel(src: unknown): string {
  const files = (Array.isArray(src) ? src : [src]).filter((s): s is string => typeof s === 'string' && s !== '');
  if (files.length === 0) return 'File (none selected)';
  return `File: ${files.map((f) => f.split(/[\\/]/).pop()).join(', ')}`;
}

/**
 * A request editor in the style of Postman's: breadcrumb, name and environment; request bar with
 * Send; Params/Headers/Body; and the response underneath.
 */
export function RequestDetails({
  request, path, workspace, reloadToken, split, onSplitChange, onSaved, onDirtyChange,
}: RequestDetailsProps) {
  const toasts = useToasts();
  const envs = useEnvironments();
  const environments = useEnvironmentList(workspace);
  const scopes = useScopes(workspace, request.collectionId);
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [form, setForm] = useState<Details | null>(null);
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState<Section>('params');
  const [response, setResponse] = useState<ResponseState>({ status: 'idle' });
  const sendIdRef = useRef<string | null>(null);
  const requestRef = useRef(request);
  requestRef.current = request;
  const pageRef = useRef<HTMLDivElement>(null);
  const key = request.key;
  const [inherited, setInherited] = useState<InheritedState>({ status: 'idle' });
  /** The parent's authorization, loaded once per request and reload. */
  const inheritedRef = useRef<{ token: string; promise: Promise<InheritedAuth> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    api.getRequest(requestRef.current).then(
      (details) => {
        if (cancelled) return;
        const normalized = normalize(details);
        setLoad({ status: 'ready', original: normalized });
        setForm(normalized);
      },
      (error: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, reloadToken]);

  // A request still running when the tab closes is cancelled.
  useEffect(() => () => {
    if (sendIdRef.current) void api.cancelHttp(sendIdRef.current).catch(() => undefined);
  }, []);

  const loadInherited = useCallback((): Promise<InheritedAuth> => {
    const token = `${key}#${reloadToken}`;
    if (inheritedRef.current?.token === token) return inheritedRef.current.promise;
    const promise = api.inheritedAuth(requestRef.current);
    inheritedRef.current = { token, promise };
    setInherited({ status: 'loading' });
    promise.then(
      (value) => {
        if (inheritedRef.current?.promise === promise) setInherited({ status: 'ready', value });
      },
      (error: unknown) => {
        if (inheritedRef.current?.promise !== promise) return;
        inheritedRef.current = null; // the next send tries again
        setInherited({ status: 'error', message: errorMessage(error) });
      },
    );
    return promise;
  }, [key, reloadToken]);

  const inherits = form?.auth.type === 'inherit';
  useEffect(() => {
    if (inherits) loadInherited().catch(() => undefined);
  }, [inherits, loadInherited]);

  const inheritedAuth = inherited.status === 'ready' ? inherited.value.auth : null;

  const original = load.status === 'ready' ? load.original : null;
  const dirty = useMemo(
    () => !!(form && original && !same(toSaved(form, original), toSaved(original, original))),
    [form, original],
  );

  useEffect(() => {
    onDirtyChange(key, dirty);
  }, [key, dirty, onDirtyChange]);

  const unresolved = useMemo(
    () => (form && scopes ? unresolvedIn(variableTexts(form, inheritedAuth), scopes) : []),
    [form, scopes, inheritedAuth],
  );

  if (load.status === 'error') return <div className="empty-state error">{load.message}</div>;
  if (!form || !original) return <div className="empty-state">Loading request…</div>;

  const update = (changes: Partial<Details>) => setForm({ ...form, ...changes });
  const updateBody = (changes: Partial<RequestBody>) => update({ body: { ...form.body, ...changes } });
  const mode = modeOf(form.body);
  const bodyEditable = EDITABLE_MODES.has(mode);
  const headerCount = form.headers.filter((h) => h.enabled && h.key.trim()).length;
  const paramCount = form.params.filter((p) => p.enabled && p.key.trim()).length;
  const sending = response.status === 'sending';
  // Until something is sent, the response is a thin bar and the request gets the whole page.
  const idle = response.status === 'idle';

  const save = async () => {
    if (saving || !dirty) return;
    const edited = toSaved(form, original);
    const saved = toSaved(original, original);
    const includeBody = !same(edited.body, saved.body);
    const includeAuth = !same(edited.auth, saved.auth);
    setSaving(true);
    try {
      const updated = await api.updateRequest(request, edited, includeBody, includeAuth);
      if (requestRef.current.key === request.key) {
        setLoad({ status: 'ready', original: edited });
        setForm(edited);
      }
      toasts.info(`Saved "${edited.name}"`);
      onSaved(updated);
    } catch (error) {
      toasts.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const send = async () => {
    if (sending) return;
    const sendId = `${key}@${Date.now()}`;
    sendIdRef.current = sendId;
    setResponse({ status: 'sending' });
    try {
      const [resolved, parentAuth] = await Promise.all([
        envs.scopesFor(workspace, request.collectionId),
        form.auth.type === 'inherit' ? loadInherited().then((i) => i.auth) : null,
      ]);
      const { request: outgoing, unresolved: missing } = buildOutgoing(form, resolved, parentAuth);
      if (sendIdRef.current !== sendId) return;
      const result = await api.sendHttp(sendId, outgoing);
      if (sendIdRef.current === sendId) setResponse({ status: 'done', result, unresolved: missing });
    } catch (error) {
      if (sendIdRef.current !== sendId) return;
      if (error instanceof BridgeError && error.code === 'cancelled') setResponse({ status: 'cancelled' });
      else setResponse({ status: 'error', message: errorMessage(error) });
    } finally {
      if (sendIdRef.current === sendId) sendIdRef.current = null;
    }
  };

  const cancel = () => {
    const sendId = sendIdRef.current;
    if (!sendId) return;
    sendIdRef.current = null;
    setResponse({ status: 'cancelled' });
    void api.cancelHttp(sendId).catch(() => undefined);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key.toLowerCase() === 's') {
      e.preventDefault();
      void save();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (sending) cancel();
      else void send();
    }
  };

  const changeUrl = (url: string) => update({ url, params: syncParamsFromUrl(url, form.params) });
  const changeParams = (params: KeyValue[]) => update({ params, url: withQuery(form.url, params) });

  const methods: string[] = HTTP_METHODS.includes(form.method as (typeof HTTP_METHODS)[number])
    ? [...HTTP_METHODS]
    : [form.method, ...HTTP_METHODS];

  const sections: { id: Section; label: string; count?: number }[] = [
    { id: 'params', label: 'Params', count: paramCount },
    { id: 'auth', label: 'Authorization' },
    { id: 'headers', label: 'Headers', count: headerCount },
    { id: 'body', label: 'Body' },
  ];

  const activeEnvironmentId = workspace ? envs.activeId(workspace.id) : null;
  const activeKnown = !activeEnvironmentId || !environments || environments.some((e) => e.id === activeEnvironmentId);

  // ---- Split between request and response ----

  const startResize = (e: ReactMouseEvent) => {
    e.preventDefault();
    const onMove = (ev: MouseEvent) => {
      const rect = pageRef.current?.getBoundingClientRect();
      if (rect && rect.height > 0) onSplitChange(Math.min(0.85, Math.max(0.15, (ev.clientY - rect.top) / rect.height)));
    };
    const onUp = () => {
      document.body.classList.remove('resizing-row');
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    document.body.classList.add('resizing-row');
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="request-page" ref={pageRef} onKeyDown={onKeyDown}>
      <form className={`request${idle ? ' alone' : ''}`} style={idle ? undefined : { flexBasis: `${split * 100}%` }}
        onSubmit={(e) => e.preventDefault()}>
        <div className="request-header">
          <div className="breadcrumb">
            {path.map((name, i) => (
              <span className="crumb-part" key={i}>
                <span className="crumb">{name}</span>
                <span className="crumb-sep">/</span>
              </span>
            ))}
            <input className="name-input" aria-label="Request name" value={form.name} spellCheck={false}
              onChange={(e) => update({ name: e.target.value })} />
          </div>
          {dirty && <span className="dirty-note" title="Unsaved changes">Unsaved</span>}
          {workspace && (
            <select className="env-select" aria-label="Environment" title="Environment for {{variables}}"
              value={activeKnown ? activeEnvironmentId ?? '' : ''}
              onChange={(e) => envs.setActive(workspace.id, e.target.value || null)}>
              <option value="">No Environment</option>
              {(environments ?? []).map((env) => <option key={env.id} value={env.id}>{env.name}</option>)}
            </select>
          )}
        </div>

        <div className="request-bar">
          <div className="url-group">
            <select aria-label="Method" className={`method-select ${methodClass(form.method)}`}
              value={form.method} onChange={(e) => update({ method: e.target.value })}>
              {methods.map((m) => <option key={m} className={methodClass(m)}>{m}</option>)}
            </select>
            <input aria-label="URL" className="url-input" value={form.url} onChange={(e) => changeUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
                  e.preventDefault();
                  if (!sending) void send();
                }
              }}
              placeholder="Enter URL or paste text" spellCheck={false} />
          </div>
          <div className="request-actions">
            {sending ? (
              <button type="button" className="primary" onClick={cancel} title="Cancel (Ctrl+Enter)">Cancel</button>
            ) : (
              <button type="button" className="primary" disabled={!form.url.trim()} onClick={() => void send()}
                title="Send (Ctrl+Enter)">Send</button>
            )}
            <button type="button" disabled={!dirty || saving} onClick={() => void save()} title="Save (Ctrl+S)">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" disabled={!dirty || saving} onClick={() => setForm(original)}>Revert</button>
          </div>
        </div>

        {unresolved.length > 0 && (
          <div className="unresolved-note" role="status">
            Unresolved {unresolved.length === 1 ? 'variable' : 'variables'}:{' '}
            {unresolved.map((name) => <code key={name}>{`{{${name}}}`}</code>)}
            <span className="muted">
              {activeEnvironmentId ? ' Not in the active environment or the collection.' : ' Select an environment that defines them.'}
            </span>
          </div>
        )}

        <div className="section-tabs" role="tablist">
          {sections.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={section === s.id}
              className={`section-tab${section === s.id ? ' active' : ''}`} onClick={() => setSection(s.id)}>
              {s.label}
              {s.count ? <span className="section-count">({s.count})</span> : null}
              {s.id === 'body' && mode !== 'none' && <span className="section-dot" />}
              {s.id === 'auth' && hasOwnAuth(form.auth) && <span className="section-dot" />}
            </button>
          ))}
        </div>

        <div className="section-body" role="tabpanel">
          {section === 'params' && (
            <>
              <div className="section-caption">Query Params</div>
              <KeyValueTable itemLabel="Query parameter" rows={form.params} toggleable onChange={changeParams} />
            </>
          )}
          {section === 'auth' && (
            <AuthEditor auth={form.auth} originalType={original.auth.type} inherited={inherited}
              onTypeChange={(type) =>
                // Back to the saved type: its saved settings; otherwise start empty.
                update({ auth: type === original.auth.type ? original.auth : { ...INHERIT_AUTH, type } })}
              onChange={(auth) => update({ auth })} />
          )}
          {section === 'headers' && (
            <KeyValueTable itemLabel="Header" rows={form.headers} toggleable onChange={(headers) => update({ headers })} />
          )}
          {section === 'body' && (
            <>
              <div className="body-options">
                <div className="body-modes" role="radiogroup" aria-label="Body mode">
                  {BODY_MODES.map(({ mode: m, label }) => {
                    const selectable = EDITABLE_MODES.has(m) || m === modeOf(original.body);
                    return (
                      <button key={m} type="button" role="radio" aria-checked={m === mode} disabled={!selectable}
                        className={`body-mode${m === mode ? ' current' : ''}`}
                        title={selectable ? undefined : 'Edit this body mode in Postman'}
                        onClick={() => updateBody({ mode: m })}>
                        <span className="radio" />
                        {label}
                      </button>
                    );
                  })}
                </div>
                {mode === 'raw' && (
                  <select className="language-select" aria-label="Raw body language" value={form.body.language}
                    onChange={(e) => updateBody({ language: e.target.value })}>
                    {RAW_LANGUAGES.some((l) => l.language === form.body.language) ? null : (
                      <option value={form.body.language}>{form.body.language}</option>
                    )}
                    {RAW_LANGUAGES.map((l) => <option key={l.language} value={l.language}>{l.label}</option>)}
                  </select>
                )}
              </div>
              {mode === 'none' && <div className="muted small body-note">This request does not have a body.</div>}
              {mode === 'raw' && (
                <textarea className="body-editor" aria-label="Raw body" value={form.body.raw} spellCheck={false}
                  onChange={(e) => updateBody({ raw: e.target.value })} />
              )}
              {mode === 'urlencoded' && (
                <KeyValueTable itemLabel="Form field" rows={form.body.urlencoded} toggleable
                  onChange={(urlencoded) => updateBody({ urlencoded })} />
              )}
              {mode === 'formdata' && (
                <>
                  <KeyValueTable itemLabel="Form field" rows={form.body.formdata} toggleable blank={BLANK_FIELD}
                    lockedValue={(row) => (row.type === 'file' ? fileLabel(row.src) : null)}
                    onChange={(formdata) => updateBody({ formdata })} />
                  {form.body.formdata.some((f) => f.type === 'file') && (
                    <div className="muted small">File fields are kept when saving, but are not sent from the IDE.</div>
                  )}
                </>
              )}
              {!bodyEditable && (
                <div className="muted small body-note">
                  This request's body uses the "{mode}" mode, which can only be edited in Postman, and is not sent from the IDE.
                </div>
              )}
            </>
          )}
        </div>
      </form>

      {!idle && <div className="response-divider" role="separator" aria-orientation="horizontal" onMouseDown={startResize} />}

      <ResponseView state={response} onCancel={cancel} />
    </div>
  );
}
