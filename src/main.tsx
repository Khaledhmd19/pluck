import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

async function start() {
  if (import.meta.env.DEV && !window.api) {
    const { installMockApi } = await import('./dev/mock');
    installMockApi();
  }
  const { default: App } = await import('./App');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

start();
