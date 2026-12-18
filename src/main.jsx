import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';

// Registro automático del Service Worker solo en producción;
// en desarrollo local (localhost) desregistra cualquier SW previo para evitar bundles cacheados.
import { registerSW } from 'virtual:pwa-register';

if (typeof window !== 'undefined') {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onOfflineReady() {
        console.info('GR Estudio Digital lista para abrir rápido desde el celular.');
      }
    });
  } else if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {});
    }
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary
      nombreModulo="Portal GR Estudio"
      onVolverInicio={() => {
        if (typeof window !== 'undefined') window.location.assign('/');
      }}
    >
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
