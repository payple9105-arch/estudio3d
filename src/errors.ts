// Reporte automático de errores: anónimo (solo el mensaje técnico, el navegador y la versión),
// como mucho 5 por sesión y sin repetir. Se puede desactivar en Ayuda.
import { api } from './cloud/api';

const OFF = 'estudio3d.sinReportes';
const sent = new Set<string>();
export const reportsEnabled = () => { try { return localStorage.getItem(OFF) !== '1'; } catch { return true; } };
export const setReportsEnabled = (on: boolean) => { try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch { /* sin almacenamiento */ } };

export function reportError(err: unknown, place: string) {
  if (!reportsEnabled() || sent.size >= 5) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const key = e.message.slice(0, 200);
  if (!key || sent.has(key)) return;
  // Errores ajenos a la app (extensiones del navegador, recursos bloqueados) no se envían.
  if (/ResizeObserver loop|Script error|extension:\/\//i.test(key)) return;
  sent.add(key);
  api.reportError({ message: key, stack: e.stack?.slice(0, 4000), agent: navigator.userAgent, version: __APP_VERSION__, place }).catch(() => {});
}

export function startErrorReports() {
  addEventListener('error', (ev) => reportError(ev.error ?? ev.message, 'ventana'));
  addEventListener('unhandledrejection', (ev) => reportError(ev.reason, 'promesa'));
}
