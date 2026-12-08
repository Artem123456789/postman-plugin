import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/postman';
import type { User } from '../bridge/types';

const API_KEYS_URL = 'https://go.postman.co/settings/me/api-keys';

interface LoginPageProps {
  /** Why the login page is shown (key rejected, session ended…), if not the first start. */
  message: string | null;
  onConnected: (user: User) => void;
}

/**
 * The first page: asks for a Postman API key. Kotlin checks it with `GET /me`, saves it in the
 * IDE password safe and broadcasts the login.
 */
export function LoginPage({ message, onConnected }: LoginPageProps) {
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(message);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const key = apiKey.trim();
    if (!key) {
      setError('Please enter an API key.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onConnected(await api.connect(key));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login" onSubmit={submit}>
        <h1>Connect to Postman</h1>
        <p className="muted">
          Enter a Postman API key to browse and manage your workspaces, collections, folders and requests.
          The key is stored in the IDE password safe and never leaves the IDE except to call the Postman API.
        </p>
        <label className="field">
          <span>API key</span>
          <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} disabled={busy}
            placeholder="PMAK-…" autoFocus autoComplete="off" spellCheck={false} />
        </label>
        <a href={API_KEYS_URL}
          onClick={(e) => {
            e.preventDefault();
            api.openUrl(API_KEYS_URL).catch(() => undefined);
          }}>
          Generate an API key in Postman
        </a>
        <div className="login-buttons">
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Checking API key…' : 'Connect'}</button>
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </form>
    </div>
  );
}
