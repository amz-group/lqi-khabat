import { registerSW } from 'virtual:pwa-register';

let swRegistered = false;

export function ensureAdminServiceWorkerRegistered(): void {
  if (swRegistered || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swRegistered = true;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
  });
}
