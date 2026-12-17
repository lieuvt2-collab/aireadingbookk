import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('/sw.js', {scope: '/', updateViaCache: 'none'})
      .then((registration) => {
        registration.update().catch(() => {});

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration.update().catch(() => {});
          }
        });

        window.setInterval(() => {
          registration.update().catch(() => {});
        }, 5 * 60 * 1000);

        if (registration.waiting) {
          registration.waiting.postMessage({type: 'SKIP_WAITING'});
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage({type: 'SKIP_WAITING'});
            }
          });
        });
      })
      .catch(() => {
        // Service Worker registration is best-effort and never blocks app startup
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
