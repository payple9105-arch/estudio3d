import { cubicBezier, EASES } from './easing';
import type { EaseName, Key, Project, SceneObject, Value } from './types';

/** Ajusta un tiempo al fotograma más cercano, dentro de la duración. */
export function snap(p: Pick<Project, 'fps' | 'duration'>, t: number): number {
  return Math.min(p.duration, Math.max(0, Math.round(t * p.fps) / p.fps));
}

const hex = (c: string) => {
  const n = parseInt(c.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (rgb: number[]) =>
  '#' + rgb.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('');

export function lerpColor(a: string, b: string, u: number): string {
  const A = hex(a), B = hex(b), k = Math.min(1, Math.max(0, u));
  return toHex(A.map((x, i) => x + (B[i] - x) * k));
}

/** Valor de una propiedad en el tiempo t. */
export function valueAt(o: SceneObject, k: string, t: number): Value {
  const tr = o.tracks[k];
  if (!tr || !tr.length) return o.props[k] ?? 0;
  if (t <= tr[0].t) return tr[0].v;
  const last = tr[tr.length - 1];
  if (t >= last.t) return last.v;
  let i = 0;
  while (tr[i + 1].t < t) i++;
  const a = tr[i], b = tr[i + 1];
  const f = a.e === 'bezier' && a.h ? cubicBezier(...a.h) : (EASES[a.e] ?? EASES.lin);
  const u = f((t - a.t) / (b.t - a.t));
  if (typeof a.v === 'string' || typeof b.v === 'string') return lerpColor(String(a.v), String(b.v), u);
  return a.v + (b.v - a.v) * u;
}

export const num = (o: SceneObject, k: string, t: number) => Number(valueAt(o, k, t)) || 0;
export const str = (o: SceneObject, k: string, t: number) => String(valueAt(o, k, t));

const sameFrame = (a: number, b: number, fps: number) => Math.abs(a - b) < 0.5 / fps;

export function findKey(o: SceneObject, k: string, t: number, fps: number): Key | undefined {
  return o.tracks[k]?.find((x) => sameFrame(x.t, t, fps));
}

/** Crea o actualiza una clave. Devuelve la clave. */
export function setKey(o: SceneObject, k: string, t: number, v: Value, fps: number, e?: EaseName, h?: Key['h']): Key {
  const tr = (o.tracks[k] ??= []);
  const ex = tr.find((x) => sameFrame(x.t, t, fps));
  if (ex) {
    ex.v = v;
    if (e) ex.e = e;
    if (h) ex.h = [...h];
    return ex;
  }
  const key: Key = { t, v, e: e ?? 'suave', ...(h ? { h: [...h] as Key['h'] } : {}) };
  tr.push(key);
  tr.sort((a, b) => a.t - b.t);
  return key;
}

/** Quita una clave; si la pista queda vacía, su último valor pasa a ser el valor base. */
export function removeKey(o: SceneObject, k: string, key: Key) {
  const tr = o.tracks[k];
  if (!tr) return;
  const i = tr.indexOf(key);
  if (i >= 0) tr.splice(i, 1);
  if (!tr.length) {
    o.props[k] = key.v;
    delete o.tracks[k];
  }
}

/** Cambia una propiedad: con auto-clave (o si ya está animada) crea una clave; si no, cambia el valor base. */
export function setProp(p: Project, o: SceneObject, k: string, v: Value, t: number, autoKey: boolean) {
  if (autoKey || o.tracks[k]?.length) setKey(o, k, snap(p, t), v, p.fps);
  else o.props[k] = v;
}

/** Mueve claves a un tiempo nuevo; si caen sobre otra clave de la misma pista, la reemplazan. */
export function moveKeys(o: SceneObject, moves: [string, Key][], t: number, fps: number) {
  for (const [k, key] of moves) {
    const tr = o.tracks[k];
    if (!tr) continue;
    for (let i = tr.length - 1; i >= 0; i--) if (tr[i] !== key && sameFrame(tr[i].t, t, fps)) tr.splice(i, 1);
    key.t = t;
    tr.sort((a, b) => a.t - b.t);
  }
}

/** Cámara activa en el tiempo t, según los cortes. */
export function cameraAt(p: Pick<Project, 'cam' | 'cuts'>, t: number): string | null {
  let cam = p.cam;
  for (const c of p.cuts ?? []) if (c.t <= t + 1e-6) cam = c.cam; else break;
  return cam;
}

export function animatedKeys(o: SceneObject): string[] {
  return Object.keys(o.tracks).filter((k) => o.tracks[k].length);
}
