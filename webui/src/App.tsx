import { useEffect, useState } from 'react';
import { api, errorMessage, getBridge } from './api/postman';
import type { User } from './bridge/types';
import { Explorer } from './components/Explorer';
import { LoginPage } from './components/LoginPage';

type Phase =
  | { name: 'connecting' }
  | { name: 'login'; message: string | null }
  | { name: 'explorer'; user: User };

/** Switches between the login page and the explorer, following the IDE's auth state. */
export function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'connecting' });

  useEffect(() => {
    // Login/logout from any project window (or a revoked key) arrives as an "auth" event.
    const off = getBridge().on('auth', (event) =>
      setPhase(event.loggedIn ? { name: 'explorer', user: event.user } : { name: 'login', message: event.reason }),
    );

    let cancelled = false;
    api.restore().then(
      (result) => {
        if (cancelled) return;
        switch (result.status) {
          case 'restored':
            setPhase({ name: 'explorer', user: result.user });
            break;
          case 'noSavedKey':
            setPhase({ name: 'login', message: null });
            break;
          case 'savedKeyRejected':
            setPhase({ name: 'login', message: 'Postman rejected the saved API key. Please enter a new one.' });
            break;
          case 'failed':
            setPhase({ name: 'login', message: `${result.error.message} Your saved key was kept; enter it again to retry.` });
            break;
        }
      },
      (error: unknown) => {
        if (!cancelled) setPhase({ name: 'login', message: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  switch (phase.name) {
    case 'connecting':
      return <div className="empty-state">Connecting to Postman…</div>;
    case 'login':
      return <LoginPage message={phase.message} onConnected={(user) => setPhase({ name: 'explorer', user })} />;
    case 'explorer':
      return <Explorer user={phase.user} />;
  }
}
