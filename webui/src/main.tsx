import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initApi } from './api/postman';
import { App } from './App';
import { connectBridge } from './bridge/bridge';
import { ToastProvider } from './components/Toasts';
import { applyTheme } from './state/theme';
import './styles/app.css';

const container = document.getElementById('root')!;

connectBridge().then(
  (bridge) => {
    initApi(bridge);
    bridge.on('theme', applyTheme);
    // Drop the "Connecting…" placeholder's centering class: React keeps the container's attributes.
    container.className = '';
    createRoot(container).render(
      <StrictMode>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StrictMode>,
    );
  },
  (error: unknown) => {
    container.textContent = error instanceof Error ? error.message : String(error);
    container.className = 'empty-state error';
  },
);
