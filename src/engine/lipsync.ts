// Sincronización de labios: convierte el volumen de la voz en apertura de boca (0 a 1) por fotograma.
import { setKey } from './evaluate';
import type { Project, SceneObject } from './types';

export interface LipOptions {
  fps: number;
  duration: number;   // segundos de la animación
  offset: number;     // segundo de la animación en que empieza el audio
  sensitivity?: number; // 0.5 a 2 (1 = normal)
}

/** Apertura de la boca en cada fotograma de la animación. */
export function mouthCurve(samples: Float32Array, sampleRate: number, o: LipOptions): number[] {
  const frames = Math.round(o.duration * o.fps) + 1;
  const win = Math.max(1, Math.floor(sampleRate / o.fps));
  const rms: number[] = [];
  for (let f = 0; f < frames; f++) {
    const start = Math.floor((f / o.fps - o.offset) * sampleRate);
    let sum = 0, n = 0;
    for (let i = Math.max(0, start); i < Math.min(samples.length, start + win); i++) { sum += samples[i] * samples[i]; n++; }
    rms.push(n ? Math.sqrt(sum / n) : 0);
  }
  // Normaliza con el percentil 95 para que gritos sueltos no aplasten el resto.
  const sorted = rms.filter((x) => x > 0).sort((a, b) => a - b);
  const ref = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] || sorted[sorted.length - 1] : 1;
  const gate = ref * 0.12, sens = o.sensitivity ?? 1;
  const raw = rms.map((x) => (x < gate ? 0 : Math.min(1, ((x - gate) / (ref - gate || 1)) * sens)));
  // Suavizado: la boca abre rápido y cierra un poco más lento, como al hablar.
  const out: number[] = [];
  let prev = 0;
  for (const x of raw) { prev = x > prev ? prev + (x - prev) * 0.75 : prev + (x - prev) * 0.5; out.push(Math.round(prev * 100) / 100); }
  return out;
}

/** Escribe la curva como claves, quitando las que no aportan (solo picos, valles y cambios claros). */
export function writeMouthKeys(p: Pick<Project, 'fps'>, o: SceneObject, key: string, curve: number[], from: number, to: number) {
  const tr = o.tracks[key];
  if (tr) o.tracks[key] = tr.filter((k) => k.t < from - 1e-6 || k.t > to + 1e-6);
  let lastV = -1, count = 0;
  for (let f = 0; f < curve.length; f++) {
    const t = f / p.fps;
    if (t < from - 1e-6 || t > to + 1e-6) continue;
    const v = curve[f], a = curve[f - 1] ?? v, b = curve[f + 1] ?? v;
    const extreme = (v >= a && v >= b) || (v <= a && v <= b);
    const corner = (a === v) !== (b === v); // empieza o termina un tramo quieto (p. ej., boca cerrada)
    if (corner || (extreme && Math.abs(v - lastV) > 0.05) || Math.abs(v - lastV) > 0.25) {
      setKey(o, key, t, v, p.fps, 'suave');
      lastV = v; count++;
    }
  }
  if (o.tracks[key] && !o.tracks[key].length) delete o.tracks[key];
  return count;
}

/** Nombres de expresión típicos de boca abierta (VRM, VRoid, ARKit, Mixamo…). */
export function guessMouthMorph(morphs: string[]): string | undefined {
  const pats = [/^(aa|a)$/i, /fcl_mth_a$/i, /vrc\.v_aa/i, /jawopen/i, /mouthopen/i, /mth_a/i, /(^|[._ ])a$/i, /mouth/i];
  for (const re of pats) { const m = morphs.find((x) => re.test(x)); if (m) return m; }
  return undefined;
}
