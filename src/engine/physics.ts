// Física de cuerpos rígidos con Rapier. Se simula una vez y el resultado se guarda como claves,
// así la animación se puede rebobinar, editar a mano y exportar igual que cualquier otra.
import * as THREE from 'three';
import { num } from './evaluate';
import { isMesh } from './objects';
import type { Project, SceneObject } from './types';

type RapierModule = typeof import('@dimforge/rapier3d-compat');
let rapier: Promise<RapierModule> | null = null;
function loadRapier() {
  rapier ??= import('@dimforge/rapier3d-compat').then(async (m) => {
    const R = (m as unknown as { default?: RapierModule }).default ?? m;
    await R.init();
    return R;
  });
  return rapier;
}

const R2D = 180 / Math.PI;
const POSE = ['px', 'py', 'pz', 'rx', 'ry', 'rz'] as const;

/** Ángulo más cercano a `prev` equivalente a `a` (evita saltos de 360°). */
const unwrap = (a: number, prev: number | undefined) => (prev === undefined ? a : a + 360 * Math.round((prev - a) / 360));

export interface BakeResult { bodies: number; frames: number }

export async function bakePhysics(p: Project): Promise<BakeResult> {
  const R = await loadRapier();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const sub = 4;
  world.timestep = 1 / (p.fps * sub);

  // Suelo
  world.createCollider(R.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0).setFriction(0.8).setRestitution(0.3));

  const dyn: { o: SceneObject; body: InstanceType<RapierModule['RigidBody']> }[] = [];
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  for (const o of p.objects) {
    if (!isMesh(o.type)) continue;
    const mode = num(o, 'fisica', 0);
    if (mode !== 1 && mode !== 2) continue;
    const n = (k: string) => num(o, k, 0);
    q.setFromEuler(e.set(n('rx') / R2D, n('ry') / R2D, n('rz') / R2D));
    const desc = (mode === 1 ? R.RigidBodyDesc.dynamic() : R.RigidBodyDesc.fixed())
      .setTranslation(n('px'), n('py'), n('pz'))
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    if (mode === 1) desc.setLinvel(n('vx'), n('vy'), n('vz')).setCcdEnabled(true);
    const body = world.createRigidBody(desc);
    const sx = Math.abs(n('sx')) || 1, sy = Math.abs(n('sy')) || 1, sz = Math.abs(n('sz')) || 1, rxz = 0.5 * Math.max(sx, sz);
    const col = {
      cubo: () => R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2),
      esfera: () => R.ColliderDesc.ball(0.5 * Math.max(sx, sy, sz)),
      cilindro: () => R.ColliderDesc.cylinder(sy / 2, rxz),
      cono: () => R.ColliderDesc.cone(sy / 2, rxz),
      toro: () => R.ColliderDesc.cuboid(0.61 * sx, 0.61 * sy, 0.16 * sz),
      plano: () => R.ColliderDesc.cuboid(sx, 0.01, sz),
    }[o.type as 'cubo']();
    col.setRestitution(n('rebote')).setFriction(n('friccion'));
    if (mode === 1) col.setMass(Math.max(0.01, n('masa')));
    world.createCollider(col, body);
    if (mode === 1) dyn.push({ o, body });
  }

  const frames = Math.round(p.duration * p.fps);
  const rec = dyn.map(() => POSE.map(() => [] as number[]));
  const sample = () => dyn.forEach(({ body }, i) => {
    const t = body.translation(), r = body.rotation();
    e.setFromQuaternion(q.set(r.x, r.y, r.z, r.w));
    const vals = [t.x, t.y, t.z, e.x * R2D, e.y * R2D, e.z * R2D];
    vals.forEach((v, j) => {
      const arr = rec[i][j];
      arr.push(Math.round((j >= 3 ? unwrap(v, arr[arr.length - 1]) : v) * 1000) / 1000);
    });
  });
  sample();
  for (let f = 1; f <= frames; f++) {
    for (let s = 0; s < sub; s++) world.step();
    sample();
  }
  world.free();

  // Reemplaza las pistas de pose de los cuerpos dinámicos por el resultado, fotograma a fotograma.
  dyn.forEach(({ o }, i) => {
    POSE.forEach((k, j) => {
      o.tracks[k] = rec[i][j].map((v, f) => ({ t: f / p.fps, v, e: 'lin' as const }));
    });
  });
  return { bodies: dyn.length, frames };
}
