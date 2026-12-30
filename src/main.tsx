import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { isInitialAdminRoute } from './lib/adminRoute';
import { ensureAdminServiceWorkerRegistered } from './lib/adminSw';

// Register the PWA service worker exclusively for the admin dashboard app
if (isInitialAdminRoute()) {
  ensureAdminServiceWorkerRegistered();
}

createRoot(document.getElementById('root')!).render(<App />);
