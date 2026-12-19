// Instalación como app (PWA): service worker para uso sin conexión y botón "Instalar".
import { useSyncExternalStore } from 'react';

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: InstallEvent | null = null;
const ls = new Set<() => void>();

export function setupPWA() {
  try {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !import.meta.env.DEV) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch { /* en marcos sin permisos no hay service worker: la app funciona igual */ }
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    ls.forEach((f) => f());
  });
  addEventListener('appinstalled', () => { deferred = null; ls.forEach((f) => f()); });
}

export function useCanInstall() {
  return useSyncExternalStore((f) => { ls.add(f); return () => { ls.delete(f); }; }, () => deferred !== null);
}

export async function install() {
  if (!deferred) return;
  await deferred.prompt();
  await deferred.userChoice;
  deferred = null;
  ls.forEach((f) => f());
}
