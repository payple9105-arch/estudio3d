import type { EaseName } from './types';
import { $t } from '../i18n';

export const EASE_LABELS: Record<EaseName, string> = {
  lin: $t('Lineal'),
  suave: $t('Suave'),
  entrada: $t('Entrada lenta'),
  salida: $t('Salida lenta'),
  anticip: $t('Anticipación'),
  rebote: $t('Rebote'),
  elastico: $t('Elástico'),
  paso: $t('Paso (sin interpolar)'),
  bezier: $t('Personalizada (manijas)'),
};

export const DEFAULT_HANDLES: [number, number, number, number] = [0.42, 0, 0.58, 1];

/** Curva Bézier cúbica como cubic-bezier(x1, y1, x2, y2) de CSS: devuelve el avance para u en [0,1]. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s, Y = (s: number) => ((ay * s + by) * s + cy) * s;
  const dX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (u: number) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let s = u;
    for (let i = 0; i < 8; i++) { const e = X(s) - u, d = dX(s); if (Math.abs(e) < 1e-6) break; if (Math.abs(d) < 1e-6) break; s -= e / d; }
    let lo = 0, hi = 1;
    if (Math.abs(X(s) - u) > 1e-5) { s = u; for (let i = 0; i < 30; i++) { if (X(s) < u) lo = s; else hi = s; s = (lo + hi) / 2; } }
    return Y(s);
  };
}

/** Cada curva recibe u en [0,1] y devuelve el avance (puede pasarse de 0..1). */
export const EASES: Record<EaseName, (u: number) => number> = {
  lin: (u) => u,
  suave: (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2),
  entrada: (u) => u ** 3,
  salida: (u) => 1 - (1 - u) ** 3,
  anticip: (u) => {
    const c = 1.70158 * 1.525;
    return u < 0.5
      ? ((2 * u) ** 2 * ((c + 1) * 2 * u - c)) / 2
      : ((2 * u - 2) ** 2 * ((c + 1) * (u * 2 - 2) + c) + 2) / 2;
  },
  rebote: (u) => {
    const n = 7.5625, d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
    if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
    return n * (u -= 2.625 / d) * u + 0.984375;
  },
  elastico: (u) =>
    u <= 0 || u >= 1 ? u : 2 ** (-10 * u) * Math.sin((u * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
  paso: (u) => (u < 1 ? 0 : 1),
  bezier: cubicBezier(...DEFAULT_HANDLES),
};
