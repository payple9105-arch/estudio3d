import type { EaseName } from './types';

export const EASE_LABELS: Record<EaseName, string> = {
  lin: 'Lineal',
  suave: 'Suave',
  entrada: 'Entrada lenta',
  salida: 'Salida lenta',
  anticip: 'Anticipación',
  rebote: 'Rebote',
  elastico: 'Elástico',
  paso: 'Paso (sin interpolar)',
};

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
};
