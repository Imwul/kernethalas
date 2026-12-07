import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Every stylesheet, in source order, ahead of the app: pages load their scripts lazily but not their styles (vite.config.ts).
import 'virtual:ordered-styles';
import { App } from './App';
import './styles/app.css';
import './styles/reading.css';
import './styles/reading-preferences.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline support (production only): see offlineWorker() in vite.config.ts
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* offline support is optional; the site works without it */
    });
  });
}
