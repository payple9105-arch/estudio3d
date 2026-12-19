// Copiar, pegar y guardar claves como acciones reutilizables.
import { setKey } from './evaluate';
import type { KeyClip, Project, SceneObject } from './types';

export interface KeyRef { k: string; t: number }
const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Copia las claves indicadas (o todas las del objeto si no hay selección). */
export function copyKeys(o: SceneObject, refs: KeyRef[] | 'all', filter?: (k: string) => boolean): KeyClip | null {
  const picked: [string, { t: number; v: KeyClip['keys'][string][number]['v']; e: KeyClip['keys'][string][number]['e']; h?: [number, number, number, number] }][] = [];
  for (const [k, tr] of Object.entries(o.tracks)) {
    if (filter && !filter(k)) continue;
    for (const key of tr) if (refs === 'all' || refs.some((r) => r.k === k && same(r.t, key.t))) picked.push([k, key]);
  }
  if (!picked.length) return null;
  const t0 = Math.min(...picked.map(([, x]) => x.t)), t1 = Math.max(...picked.map(([, x]) => x.t));
  const keys: KeyClip['keys'] = {};
  for (const [k, x] of picked) (keys[k] ??= []).push({ dt: x.t - t0, v: x.v, e: x.e, ...(x.h ? { h: [...x.h] as [number, number, number, number] } : {}) });
  return { length: t1 - t0, keys };
}

/** Pega las claves desde el tiempo t0. Las que caen fuera de la duración se descartan. */
export function pasteKeys(p: Pick<Project, 'fps' | 'duration'>, o: SceneObject, clip: KeyClip, t0: number, accept?: (k: string) => boolean): number {
  let n = 0;
  for (const [k, list] of Object.entries(clip.keys)) {
    if (accept && !accept(k)) continue;
    for (const x of list) {
      const t = Math.round((t0 + x.dt) * p.fps) / p.fps;
      if (t > p.duration + 1e-6) continue;
      setKey(o, k, t, x.v, p.fps, x.e, x.h);
      n++;
    }
  }
  return n;
}
