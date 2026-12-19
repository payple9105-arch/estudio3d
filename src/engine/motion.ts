// Fuentes de movimiento para cualquier personaje: captura de video y animaciones listas,
// convertidas a "articulaciones" y escritas como claves.
import * as THREE from 'three';
import { decimate, type BonePose, type Landmark } from './mocap';
import { num, setKey, snap } from './evaluate';
import { BONES, boneKey, makeObject } from './objects';
import { PRESETS, type PresetName } from './presets';
import { BUILTIN_REST_FOOT_Y, builtinJoints, type Joints } from './retarget';
import type { Key, Project, SceneObject } from './types';

const toChar = (l: Landmark) => new THREE.Vector3(l.x, -l.y, -l.z);

/** Puntos de MediaPipe → articulaciones en el espacio del personaje. */
export function landmarksToJoints(lm: Landmark[]): Joints {
  const v = (i: number) => toChar(lm[i]);
  return {
    nose: v(0), shL: v(11), shR: v(12), elL: v(13), elR: v(14), wrL: v(15), wrR: v(16),
    hipL: v(23), hipR: v(24), knL: v(25), knR: v(26), anL: v(27), anR: v(28),
  };
}

/** Pose (grados por hueso) del personaje incluido en el tiempo t. */
export function builtinPoseAt(o: SceneObject, t: number): BonePose {
  const pose: BonePose = {};
  for (const [b] of BONES) pose[b] = [num(o, boneKey(b, 'x'), t), num(o, boneKey(b, 'y'), t), num(o, boneKey(b, 'z'), t)];
  return pose;
}

/** Cuánto hay que subir o bajar al personaje incluido para que su pie más bajo toque el suelo. */
export const builtinLift = (pose: BonePose) => {
  const j = builtinJoints(pose);
  return BUILTIN_REST_FOOT_Y - Math.min(j.anL.y, j.anR.y);
};

/** Corre una animación lista en un personaje de prueba y la devuelve como articulaciones por fotograma. */
export function presetFrames(p: Pick<Project, 'fps' | 'duration'>, name: PresetName, t0: number) {
  const tmp = makeObject('personaje');
  PRESETS[name].run(p, tmp, t0);
  const end = Math.max(t0, ...Object.values(tmp.tracks).flatMap((tr) => tr.map((k) => k.t)));
  const times: number[] = [], joints: Joints[] = [], height: number[] = [];
  for (let t = t0; t <= end + 1e-6; t += 1 / p.fps) {
    const tt = snap(p, t);
    times.push(tt);
    joints.push(builtinJoints(builtinPoseAt(tmp, tt)));
    height.push(num(tmp, 'py', tt) - num(tmp, 'py', t0));
  }
  return { times, joints, height };
}

/** Escribe una pista de números simplificada (quita claves que se recuperan interpolando). */
export function writeTrack(p: Pick<Project, 'fps'>, o: SceneObject, k: string, times: number[], values: (number | null)[], tol = 0.005) {
  const from = times[0], to = times[times.length - 1];
  const kept = (o.tracks[k] ?? []).filter((x) => x.t < from - 1e-6 || x.t > to + 1e-6);
  const fresh: Key[] = [];
  values.forEach((v, i) => { if (v !== null && Number.isFinite(v)) fresh.push({ t: times[i], v: Math.round(v * 1000) / 1000, e: 'lin' }); });
  o.tracks[k] = kept;
  for (const key of decimate(fresh, tol)) setKey(o, k, key.t, key.v, p.fps, 'lin');
  if (!o.tracks[k].length) delete o.tracks[k];
}
