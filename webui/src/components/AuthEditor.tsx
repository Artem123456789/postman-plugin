import { useState } from 'react';
import type { InheritedAuth, RequestAuth } from '../bridge/types';
import { AUTH_TYPES, authLabel, authParam, isEditableAuth, withAuthParam } from '../state/auth';

/** The parent's authorization, for an `inherit` request. */
export type InheritedState =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: InheritedAuth };

interface AuthEditorProps {
  auth: RequestAuth;
  /** The saved type: offered in the list even when this editor can't edit it. */
  originalType: string;
  inherited: InheritedState;
  onTypeChange: (type: string) => void;
  onChange: (auth: RequestAuth) => void;
}

const HEADER_NOTE = 'The authorization header will be automatically generated when you send the request.';

/** The Authorization tab: Postman's Auth Type list on the left, the type's settings on the right. */
export function AuthEditor({ auth, originalType, inherited, onTypeChange, onChange }: AuthEditorProps) {
  const [showPassword, setShowPassword] = useState(false);
  const editable = isEditableAuth(auth.type);
  const set = (key: string) => (value: string) => onChange(withAuthParam(auth, key, value));
  const apiKeyIn = authParam(auth, 'in') === 'query' ? 'query' : 'header';

  const types = isEditableAuth(originalType) ? AUTH_TYPES : [...AUTH_TYPES, { type: originalType, label: authLabel(originalType) }];

  let note: string | null = null;
  if (auth.type === 'inherit') note = 'The request uses the authorization of its folder or collection.';
  else if (auth.type === 'basic' || auth.type === 'bearer') note = HEADER_NOTE;
  else if (auth.type === 'apikey') {
    note = apiKeyIn === 'query'
      ? 'The key and value will be added to the URL as a query parameter when you send the request.'
      : 'The key and value will be added as a header when you send the request.';
  }

  return (
    <div className="auth-panel">
      <div className="auth-side">
        <label className="auth-field">
          <span className="auth-label">Auth Type</span>
          <select className="auth-type-select" value={auth.type} onChange={(e) => onTypeChange(e.target.value)}>
            {types.map(({ type, label }) => (
              <option key={type} value={type} disabled={!isEditableAuth(type) && type !== originalType}>{label}</option>
            ))}
          </select>
        </label>
        {note && <div className="muted small">{note}</div>}
      </div>

      <div className="auth-main">
        {auth.type === 'inherit' && <InheritedNote state={inherited} />}
        {auth.type === 'noauth' && <div className="muted small">This request does not use any authorization.</div>}
        {auth.type === 'basic' && (
          <>
            <TextField label="Username" value={authParam(auth, 'username')} onChange={set('username')} />
            <label className="auth-field">
              <span className="auth-label">Password</span>
              <span className="auth-secret">
                <input type={showPassword ? 'text' : 'password'} value={authParam(auth, 'password')} spellCheck={false}
                  autoComplete="off" placeholder="Password" onChange={(e) => set('password')(e.target.value)} />
                <button type="button" className="link-button small" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
          </>
        )}
        {auth.type === 'bearer' && <TextField label="Token" value={authParam(auth, 'token')} onChange={set('token')} />}
        {auth.type === 'apikey' && (
          <>
            <TextField label="Key" value={authParam(auth, 'key')} onChange={set('key')} />
            <TextField label="Value" value={authParam(auth, 'value')} onChange={set('value')} />
            <label className="auth-field">
              <span className="auth-label">Add to</span>
              <select value={apiKeyIn} onChange={(e) => set('in')(e.target.value)}>
                <option value="header">Header</option>
                <option value="query">Query Params</option>
              </select>
            </label>
          </>
        )}
        {!editable && (
          <div className="muted small">
            This request uses {authLabel(auth.type)}, which can only be edited in Postman. It is kept when saving, but is
            not sent from the IDE.
          </div>
        )}
      </div>
    </div>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="auth-field">
      <span className="auth-label">{label}</span>
      <input value={value} spellCheck={false} autoComplete="off" placeholder={label} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function InheritedNote({ state }: { state: InheritedState }) {
  if (state.status === 'error') return <div className="error-text small">{state.message}</div>;
  if (state.status !== 'ready') return <div className="muted small">Loading the parent's authorization…</div>;
  const { auth, source } = state.value;
  if (!auth || auth.type === 'noauth') {
    return (
      <div className="muted small">
        This request is not inheriting any authorization{source ? `: "${source}" uses No Auth` : ''}. Set one on its
        folder or collection in Postman, or pick a type here.
      </div>
    );
  }
  return (
    <div className="small">
      This request is using <strong>{authLabel(auth.type)}</strong>
      {source ? <> from <strong>{source}</strong></> : null}.
      {!isEditableAuth(auth.type) && <span className="muted"> It is not sent from the IDE.</span>}
    </div>
  );
}
