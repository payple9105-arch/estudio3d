// Animaciones listas para el personaje. Todas escriben claves desde el tiempo t0.
import { BONES, boneKey } from './objects';
import { num, setKey, snap } from './evaluate';
import type { EaseName, Project, SceneObject } from './types';
import { $t } from '../i18n';

type P = Pick<Project, 'fps' | 'duration'>;

export function walk(p: P, o: SceneObject, t0: number, t1: number) {
  const base = num(o, 'py', t0);
  const phases = [
    { mI: -28, mD: 22, pI: 6, pD: 28, bI: 22, bD: -22, aI: -10, aD: -25, y: 0, sp: 6 },
    { mI: -4, mD: -6, pI: 8, pD: 55, bI: 4, bD: -4, aI: -10, aD: -10, y: 0.05, sp: 0 },
    { mI: 22, mD: -28, pI: 28, pD: 6, bI: -22, bD: 22, aI: -25, aD: -10, y: 0, sp: -6 },
    { mI: -6, mD: -4, pI: 55, pD: 8, bI: -4, bD: 4, aI: -10, aD: -10, y: 0.05, sp: 0 },
  ];
  let i = 0;
  for (let t = t0; t <= t1 + 1e-6; t += 0.25, i++) {
    const ph = phases[i % 4], tt = snap(p, t), k = (key: string, v: number) => setKey(o, key, tt, v, p.fps);
    k('b.musloI.x', ph.mI); k('b.musloD.x', ph.mD); k('b.piernaI.x', ph.pI); k('b.piernaD.x', ph.pD);
    k('b.brazoI.x', ph.bI); k('b.brazoD.x', ph.bD); k('b.antebrazoI.x', ph.aI); k('b.antebrazoD.x', ph.aD);
    k('b.columna.y', ph.sp); k('py', base + ph.y);
  }
}

export function rest(p: P, o: SceneObject, t: number) {
  for (const [b] of BONES) for (const a of ['x', 'y', 'z'] as const) setKey(o, boneKey(b, a), snap(p, t), 0, p.fps);
}

export function wave(p: P, o: SceneObject, t0: number) {
  const k = (dt: number, arm: number, fore: number, head: number) => {
    const t = snap(p, t0 + dt);
    setKey(o, 'b.brazoD.z', t, arm, p.fps); setKey(o, 'b.antebrazoD.z', t, fore, p.fps);
    setKey(o, 'b.cabeza.z', t, head, p.fps); setKey(o, 'b.brazoD.x', t, 0, p.fps);
  };
  k(0, 0, 0, 0); k(0.4, -150, 0, -6); k(0.7, -150, -30, -6); k(1, -150, 25, -6);
  k(1.3, -150, -30, -6); k(1.6, -150, 25, -6); k(1.9, -150, 0, 0); k(2.3, 0, 0, 0);
}

export function jump(p: P, o: SceneObject, t0: number) {
  const y = num(o, 'py', t0);
  const k = (dt: number, py: number, thigh: number, shin: number, arm: number, e: EaseName) => {
    const t = snap(p, t0 + dt);
    setKey(o, 'py', t, py, p.fps, e);
    for (const s of ['I', 'D']) {
      setKey(o, `b.muslo${s}.x`, t, thigh, p.fps, e);
      setKey(o, `b.pierna${s}.x`, t, shin, p.fps, e);
      setKey(o, `b.brazo${s}.x`, t, arm, p.fps, e);
    }
  };
  k(0, y, 0, 0, 0, 'suave'); k(0.3, y - 0.18, -55, 95, 35, 'salida'); k(0.55, y + 1.1, -10, 20, -160, 'suave');
  k(0.75, y + 1.25, -40, 70, -150, 'entrada'); k(1, y, -10, 15, -40, 'salida'); k(1.15, y - 0.15, -50, 90, 25, 'suave');
  k(1.5, y, 0, 0, 0, 'suave');
}

export const PRESETS = {
  walk: { label: $t('Caminar 2 s'), run: (p: P, o: SceneObject, t: number) => walk(p, o, t, Math.min(p.duration, t + 2)) },
  wave: { label: $t('Saludar'), run: wave },
  jump: { label: $t('Saltar'), run: jump },
  rest: { label: $t('Pose neutra'), run: rest },
} as const;
export type PresetName = keyof typeof PRESETS;
