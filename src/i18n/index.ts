// Idiomas de la app. Los textos se escriben en español dentro del código y t() los traduce.
// Para añadir un idioma: crea un diccionario como en.ts (texto en español → traducción).
import { EN } from './en';

export type Lang = 'es' | 'en';
const KEY = 'estudio3d.idioma';

function detect(): Lang {
  if (import.meta.env?.MODE === 'test') return 'es';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch { /* sin almacenamiento (pruebas) */ }
  const nav = typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language ?? 'es') : 'es';
  return /^es\b/i.test(nav) ? 'es' : typeof navigator === 'undefined' ? 'es' : 'en';
}

export const lang: Lang = detect();

/** Cambia el idioma y recarga la app para aplicarlo en todas partes. */
export function setLang(l: Lang) {
  try { localStorage.setItem(KEY, l); } catch { /* sin almacenamiento */ }
  location.reload();
}

const DICTS: Record<Lang, Record<string, string> | null> = { es: null, en: EN };
const missing = new Set<string>();

/** Traduce un texto escrito en español. Las variables van entre llaves: t('Hola, {nombre}', { nombre }). */
export function t(es: string, vars?: Record<string, string | number>): string {
  const d = DICTS[lang];
  let s = d ? d[es] : es;
  if (s === undefined) {
    s = es;
    if (import.meta.env?.DEV && !missing.has(es)) { missing.add(es); console.warn('[i18n] falta traducción:', es); }
  }
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Plural sencillo: elige singular o plural según n. */
export const tn = (n: number, one: string, many: string, vars: Record<string, string | number> = {}) => t(n === 1 ? one : many, { n, ...vars });

/** Formato de números con coma o punto según el idioma. */
export const fmt = (n: number, digits = 1) => n.toLocaleString(lang === 'es' ? 'es' : 'en', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Alias corto para usar en la interfaz sin chocar con variables llamadas t (el tiempo). */
export const $t = t;
