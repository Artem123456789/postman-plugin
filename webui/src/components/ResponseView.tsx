import { useMemo, useState } from 'react';
import type { HttpResult } from '../bridge/types';
import { formatSize, formatTime, statusClass, statusText } from '../state/statusText';
import { KeyValueTable } from './KeyValueTable';

export type ResponseState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string }
  | { status: 'done'; result: HttpResult; unresolved: string[] };

type View = 'body' | 'headers';

/** JSON bodies above this size are shown as they came, so formatting can't freeze the page. */
const MAX_PRETTY = 2 * 1024 * 1024;

function isJson(contentType: string | null, body: string): boolean {
  const mime = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime.endsWith('json')) return true;
  const start = body.trimStart()[0];
  return !mime && (start === '{' || start === '[');
}

/** The body, formatted when it is JSON (and valid); null when it is not JSON. */
function prettyJson(result: HttpResult): string | null {
  const body = result.body;
  if (!body || body.length > MAX_PRETTY || !isJson(result.contentType, body)) return null;
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return null;
  }
}

interface ResponseViewProps {
  state: ResponseState;
  onCancel: () => void;
}

/** The response pane under the request: status line, then the body or the headers. */
export function ResponseView({ state, onCancel }: ResponseViewProps) {
  const [view, setView] = useState<View>('body');
  const [raw, setRaw] = useState(false);
  const result = state.status === 'done' ? state.result : null;
  const pretty = useMemo(() => (result ? prettyJson(result) : null), [result]);

  if (state.status === 'idle') {
    return (
      <section className="response idle" aria-label="Response">
        <div className="response-header">
          <span className="response-title">Response</span>
          <span className="muted small">Send the request (Ctrl+Enter) to see the response here.</span>
        </div>
      </section>
    );
  }

  if (state.status !== 'done') {
    return (
      <section className="response" aria-label="Response">
        <div className="response-header"><span className="response-title">Response</span></div>
        <div className="empty-state response-empty">
          {state.status === 'sending' && (
            <div className="response-sending">
              <div>Sending request…</div>
              <button type="button" onClick={onCancel}>Cancel</button>
            </div>
          )}
          {state.status === 'cancelled' && <div>The request was cancelled.</div>}
          {state.status === 'error' && <div className="error-text">{state.message}</div>}
        </div>
      </section>
    );
  }

  const { result: r, unresolved } = state;
  const reason = statusText(r.status);
  const notes = [
    ...(r.truncated ? [`The body is larger than 10 MB; only the first 10 MB is shown.`] : []),
    ...(unresolved.length > 0 ? [`Sent with unresolved variables: ${unresolved.map((n) => `{{${n}}}`).join(', ')}`] : []),
    ...r.notes,
  ];

  let body;
  if (r.bodyBase64 !== null) {
    body = (
      <div className="response-image">
        <img src={`data:${r.contentType?.split(';')[0] ?? 'image/png'};base64,${r.bodyBase64}`} alt="Response body" />
      </div>
    );
  } else if (r.body === null) {
    body = <div className="empty-state">Binary response ({formatSize(r.size)}{r.contentType ? `, ${r.contentType}` : ''}) — not shown.</div>;
  } else if (r.body === '') {
    body = <div className="empty-state">This response has no body.</div>;
  } else {
    body = <pre className="response-body" tabIndex={0}>{!raw && pretty !== null ? pretty : r.body}</pre>;
  }

  return (
    <section className="response" aria-label="Response">
      <div className="response-header">
        <div className="section-tabs response-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={view === 'body'}
            className={`section-tab${view === 'body' ? ' active' : ''}`} onClick={() => setView('body')}>Body</button>
          <button type="button" role="tab" aria-selected={view === 'headers'}
            className={`section-tab${view === 'headers' ? ' active' : ''}`} onClick={() => setView('headers')}>
            Headers <span className="section-count">({r.headers.length})</span>
          </button>
        </div>
        <div className="response-meta" title={r.url}>
          <span className={`response-status ${statusClass(r.status)}`}>{r.status}{reason ? ` ${reason}` : ''}</span>
          <span className="muted">{formatTime(r.timeMs)}</span>
          <span className="muted">{formatSize(r.size)}</span>
        </div>
      </div>
      {notes.length > 0 && (
        <ul className="response-notes">
          {notes.map((note, i) => <li key={i}>{note}</li>)}
        </ul>
      )}
      {view === 'body' ? (
        <>
          {pretty !== null && r.bodyBase64 === null && (
            <div className="response-toolbar">
              <div className="segmented" role="radiogroup" aria-label="Body format">
                <button type="button" role="radio" aria-checked={!raw} className={!raw ? 'active' : ''} onClick={() => setRaw(false)}>Pretty</button>
                <button type="button" role="radio" aria-checked={raw} className={raw ? 'active' : ''} onClick={() => setRaw(true)}>Raw</button>
              </div>
            </div>
          )}
          {body}
        </>
      ) : (
        <div className="response-headers">
          <KeyValueTable itemLabel="Response header" rows={r.headers} readOnly />
        </div>
      )}
    </section>
  );
}
