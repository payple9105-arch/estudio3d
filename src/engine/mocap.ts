// Captura de movimiento: convierte los puntos del cuerpo (MediaPipe Pose, en metros) en rotaciones
// de los huesos del personaje incluido. Solo matemáticas: se puede probar sin navegador.
import * as THREE from 'three';
import { setKey } from './evaluate';
import { boneKey } from './objects';
import type { Key, Project, SceneObject } from './types';

export interface Landmark { x: number; y: number; z: number; visibility?: number }
export type BonePose = Record<string, [number, number, number]>; // grados XYZ

// Índices de MediaPipe Pose
const NOSE = 0, SH_L = 11, SH_R = 12, EL_L = 13, EL_R = 14, WR_L = 15, WR_R = 16;
const HIP_L = 23, HIP_R = 24, KN_L = 25, KN_R = 26, AN_L = 27, AN_R = 28;

/** MediaPipe (x a la derecha de la imagen, y hacia abajo, z hacia el fondo) → personaje (x su izquierda, y arriba, z adelante). */
const toChar = (l: Landmark) => new THREE.Vector3(l.x, -l.y, -l.z);

const DOWN = new THREE.Vector3(0, -1, 0);
const HEAD_REST = new THREE.Vector3(0, 0.93, 0.37).normalize();

function basis(xAxis: THREE.Vector3, up: THREE.Vector3) {
  const x = xAxis.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, up).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** Rotación local que apunta `rest` (en el espacio del hueso) hacia `dir` (en el mundo), dado el giro del padre. */
function aim(parent: THREE.Quaternion, dir: THREE.Vector3, rest = DOWN) {
  const local = dir.clone().applyQuaternion(parent.clone().invert()).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(rest, local);
  return { local: q, world: parent.clone().multiply(q) };
}

const deg = (q: THREE.Quaternion): [number, number, number] => {
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return [e.x, e.y, e.z].map((v) => Math.round((v * 180) / Math.PI * 10) / 10) as [number, number, number];
};

export function poseToBones(lm: Landmark[]): BonePose {
  const P = (i: number) => toChar(lm[i]);
  const hipL = P(HIP_L), hipR = P(HIP_R), shL = P(SH_L), shR = P(SH_R);
  const midHip = hipL.clone().add(hipR).multiplyScalar(0.5), midSh = shL.clone().add(shR).multiplyScalar(0.5);
  const up = midSh.clone().sub(midHip);
  const qHip = basis(hipL.clone().sub(hipR), up);
  const qChest = basis(shL.clone().sub(shR), up);
  const out: BonePose = { cadera: deg(qHip), columna: deg(qHip.clone().invert().multiply(qChest)), pecho: [0, 0, 0] };

  const limb = (parent: THREE.Quaternion, a: number, b: number, c: number, upper: string, lower: string) => {
    const u = aim(parent, P(b).sub(P(a)));
    const l = aim(u.world, P(c).sub(P(b)));
    out[upper] = deg(u.local);
    out[lower] = deg(l.local);
  };
  limb(qChest, SH_L, EL_L, WR_L, 'brazoI', 'antebrazoI');
  limb(qChest, SH_R, EL_R, WR_R, 'brazoD', 'antebrazoD');
  limb(qHip, HIP_L, KN_L, AN_L, 'musloI', 'piernaI');
  limb(qHip, HIP_R, KN_R, AN_R, 'musloD', 'piernaD');
  out.cuello = deg(aim(qChest, P(NOSE).sub(midSh), HEAD_REST).local);
  out.cabeza = [0, 0, 0];
  return out;
}

/** Promedia cada punto con sus vecinos en el tiempo para quitar temblor. */
export function smoothFrames(frames: (Landmark[] | null)[], radius = 1): (Landmark[] | null)[] {
  return frames.map((f, i) => {
    if (!f) return null;
    return f.map((_, j) => {
      let x = 0, y = 0, z = 0, n = 0;
      for (let k = i - radius; k <= i + radius; k++) {
        const g = frames[k];
        if (g && (g[j].visibility ?? 1) > 0.3) { x += g[j].x; y += g[j].y; z += g[j].z; n++; }
      }
      return n ? { x: x / n, y: y / n, z: z / n, visibility: f[j].visibility } : f[j];
    });
  });
}

/** Quita claves que se pueden recuperar interpolando entre sus vecinas (con tolerancia en grados). */
export function decimate(keys: Key[], tol = 1.5): Key[] {
  if (keys.length <= 2) return keys;
  const out = [keys[0]];
  for (let i = 1; i < keys.length - 1; i++) {
    const a = out[out.length - 1], b = keys[i], c = keys[i + 1];
    const u = (b.t - a.t) / (c.t - a.t), lin = Number(a.v) + (Number(c.v) - Number(a.v)) * u;
    if (Math.abs(lin - Number(b.v)) > tol) out.push(b);
  }
  out.push(keys[keys.length - 1]);
  return out;
}

/** Escribe la captura como claves del personaje desde `t0`. Devuelve cuántas claves quedaron. */
export function writeMocap(p: Pick<Project, 'fps'>, o: SceneObject, t0: number, frameTimes: number[], poses: (BonePose | null)[]) {
  const tEnd = frameTimes[frameTimes.length - 1] ?? t0;
  const bones = new Set(poses.flatMap((b) => (b ? Object.keys(b) : [])));
  let total = 0;
  for (const bone of bones) {
    (['x', 'y', 'z'] as const).forEach((axis, ai) => {
      const k = boneKey(bone, axis);
      const kept = (o.tracks[k] ?? []).filter((x) => x.t < t0 - 1e-6 || x.t > tEnd + 1e-6);
      const fresh: Key[] = [];
      let prev: number | undefined;
      poses.forEach((b, i) => {
        if (!b?.[bone]) return;
        let v = b[bone][ai];
        if (prev !== undefined) v += 360 * Math.round((prev - v) / 360); // sin saltos de 360°
        prev = v;
        fresh.push({ t: frameTimes[i], v, e: 'lin' });
      });
      o.tracks[k] = kept;
      for (const key of decimate(fresh)) { setKey(o, k, key.t, key.v, p.fps, 'lin'); total++; }
      if (!o.tracks[k].length) delete o.tracks[k];
    });
  }
  return total;
}
