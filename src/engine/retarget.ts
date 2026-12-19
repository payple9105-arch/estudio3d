// Adaptar poses a cualquier esqueleto humanoide (VRoid/VRM, Mixamo, Blender, Unity).
// Las poses llegan como posiciones de articulaciones en el espacio del personaje
// (x = su izquierda, y = arriba, z = adelante) y se convierten en giros de sus huesos.
import * as THREE from 'three';
import { BONES } from './objects';
import type { BonePose } from './mocap';

export type JointName = 'hipL' | 'hipR' | 'shL' | 'shR' | 'elL' | 'elR' | 'wrL' | 'wrR' | 'knL' | 'knR' | 'anL' | 'anR' | 'nose';
export type Joints = Record<JointName, THREE.Vector3>;

export type Role =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'lUpperArm' | 'lLowerArm' | 'lHand' | 'rUpperArm' | 'rLowerArm' | 'rHand'
  | 'lUpperLeg' | 'lLowerLeg' | 'lFoot' | 'rUpperLeg' | 'rLowerLeg' | 'rFoot';

const P = (s: string) => new RegExp(s, 'i');
const side = (L: boolean) => (L ? { w: 'left', s: 'l', b: 'L' } : { w: 'right', s: 'r', b: 'R' });
function limb(L: boolean) {
  const { w, s, b } = side(L);
  return {
    upperArm: [P(`${w}arm$`), P(`J_Bip_${b}_UpperArm$`), P(`upper_?arm[._]${s}$`), P(`${w}_?upper_?arm$`), P(`^${s}_?upperarm$`), P(`arm[._]${s}$`)],
    lowerArm: [P(`${w}fore_?arm$`), P(`J_Bip_${b}_LowerArm$`), P(`fore_?arm[._]${s}$`), P(`${w}_?lower_?arm$`), P(`^${s}_?(fore|lower)arm$`)],
    hand: [P(`${w}_?hand$`), P(`J_Bip_${b}_Hand$`), P(`hand[._]${s}$`), P(`^${s}_?hand$`)],
    upperLeg: [P(`${w}_?up_?leg$`), P(`J_Bip_${b}_UpperLeg$`), P(`thigh[._]${s}$`), P(`${w}_?(upper_?leg|thigh)$`), P(`^${s}_?(thigh|upperleg)$`)],
    lowerLeg: [P(`${w}_?leg$`), P(`J_Bip_${b}_LowerLeg$`), P(`(shin|calf)[._]${s}$`), P(`${w}_?(lower_?leg|knee|calf|shin)$`), P(`^${s}_?(calf|lowerleg|shin)$`)],
    foot: [P(`${w}_?foot$`), P(`J_Bip_${b}_Foot$`), P(`foot[._]${s}$`), P(`^${s}_?foot$`)],
  };
}
const Lm = limb(true), Rm = limb(false);
export const ROLE_PATTERNS: Record<Role, RegExp[]> = {
  hips: [P('hips$'), P('J_Bip_C_Hips$'), P('pelvis$'), P('^hip$')],
  spine: [P('(mixamorig\\d*[:_])?spine$'), P('J_Bip_C_Spine$'), P('^spine(\\.001)?$')],
  chest: [P('spine2$'), P('J_Bip_C_UpperChest$'), P('J_Bip_C_Chest$'), P('spine1$'), P('upper_?chest$'), P('^chest$'), P('spine\\.00[23]$')],
  neck: [P('neck$'), P('J_Bip_C_Neck$')],
  head: [P('(^|[:_])head$'), P('J_Bip_C_Head$')],
  lUpperArm: Lm.upperArm, lLowerArm: Lm.lowerArm, lHand: Lm.hand, lUpperLeg: Lm.upperLeg, lLowerLeg: Lm.lowerLeg, lFoot: Lm.foot,
  rUpperArm: Rm.upperArm, rLowerArm: Rm.lowerArm, rHand: Rm.hand, rUpperLeg: Rm.upperLeg, rLowerLeg: Rm.lowerLeg, rFoot: Rm.foot,
};
const REQUIRED: Role[] = ['hips', 'lUpperArm', 'lLowerArm', 'rUpperArm', 'rLowerArm', 'lUpperLeg', 'lLowerLeg', 'rUpperLeg', 'rLowerLeg'];

/** Busca cada parte del cuerpo por el nombre de sus huesos. Devuelve null si no es un humanoide. */
export function findHumanoid(boneNames: string[]): Partial<Record<Role, string>> | null {
  const map: Partial<Record<Role, string>> = {};
  const used = new Set<string>();
  for (const role of Object.keys(ROLE_PATTERNS) as Role[]) {
    for (const re of ROLE_PATTERNS[role]) {
      const hit = boneNames.find((n) => !used.has(n) && re.test(n));
      if (hit) { map[role] = hit; used.add(hit); break; }
    }
  }
  return REQUIRED.every((r) => map[r]) ? map : null;
}

// ---------- utilidades ----------
function basis(xAxis: THREE.Vector3, up: THREE.Vector3) {
  const x = xAxis.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, up).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const mid = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().add(b).multiplyScalar(0.5);

/** Esqueleto preparado: sabe cómo está cada hueso en reposo, en el espacio del personaje. */
export interface Rig {
  root: THREE.Object3D;
  bones: Map<string, THREE.Object3D>;
  map: Partial<Record<Role, string>>;
  restLocal: Map<string, THREE.Quaternion>;
  restPos: Map<Role, THREE.Vector3>;
  restRot: Map<Role, THREE.Quaternion>;
  restHipBasis: THREE.Quaternion;
  restChestBasis: THREE.Quaternion;
  restFootY: number;
}

const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3();
/** Giro de un nodo relativo a la raíz del personaje. */
function relQ(root: THREE.Object3D, n: THREE.Object3D) {
  return root.getWorldQuaternion(tmpQ).clone().invert().multiply(n.getWorldQuaternion(new THREE.Quaternion()));
}
/** Posición de un nodo en el espacio de la raíz del personaje. */
function relP(root: THREE.Object3D, n: THREE.Object3D) { return root.worldToLocal(n.getWorldPosition(tmpV.set(0, 0, 0)).clone()); }

export function prepareRig(root: THREE.Object3D, bones: Map<string, THREE.Object3D>, restLocal: Map<string, THREE.Quaternion>): Rig | null {
  const map = findHumanoid([...bones.keys()]);
  if (!map) return null;
  for (const [n, b] of bones) b.quaternion.copy(restLocal.get(n) ?? b.quaternion);
  root.updateMatrixWorld(true);
  const restPos = new Map<Role, THREE.Vector3>(), restRot = new Map<Role, THREE.Quaternion>();
  for (const [role, name] of Object.entries(map) as [Role, string][]) {
    const b = bones.get(name)!;
    restPos.set(role, relP(root, b));
    restRot.set(role, relQ(root, b));
  }
  const g = (r: Role) => restPos.get(r)!;
  const top = restPos.get('neck') ?? restPos.get('head') ?? mid(g('lUpperArm'), g('rUpperArm'));
  const restHipBasis = basis(g('lUpperLeg').clone().sub(g('rUpperLeg')), top.clone().sub(g('hips')));
  const restChestBasis = basis(g('lUpperArm').clone().sub(g('rUpperArm')), top.clone().sub(g('hips')));
  const feet = (['lFoot', 'rFoot', 'lLowerLeg', 'rLowerLeg'] as Role[]).filter((r) => restPos.has(r)).map((r) => restPos.get(r)!.y);
  return { root, bones, map, restLocal, restPos, restRot, restHipBasis, restChestBasis, restFootY: Math.min(...feet) };
}

/** Pone el esqueleto en la pose de las articulaciones y devuelve los giros extra de cada hueso (grados). */
export function solveFrame(rig: Rig, J: Joints): { pose: BonePose; footY: number } {
  const { root, bones, map, restLocal } = rig;
  for (const [n, b] of bones) b.quaternion.copy(restLocal.get(n) ?? b.quaternion);
  root.updateMatrixWorld(true);
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  const pose: BonePose = {};

  /** Fija el giro de un hueso a partir del giro deseado relativo a la raíz. */
  const setRel = (role: Role, desiredRel: THREE.Quaternion) => {
    const name = map[role];
    if (!name) return;
    const b = bones.get(name)!;
    const parentRel = b.parent ? relQ(root, b.parent) : new THREE.Quaternion();
    const local = parentRel.invert().multiply(desiredRel);
    b.quaternion.copy(local);
    b.updateMatrixWorld(true);
    const delta = restLocal.get(name)!.clone().invert().multiply(local);
    const e = new THREE.Euler().setFromQuaternion(delta, 'XYZ');
    pose[name] = [e.x, e.y, e.z].map((v) => Math.round(THREE.MathUtils.radToDeg(v) * 10) / 10) as [number, number, number];
  };
  /** Gira un hueso lo mínimo para que apunte de su posición de reposo a la nueva dirección. */
  const aimRole = (role: Role, childRole: Role, dir: THREE.Vector3) => {
    if (!map[role] || !rig.restPos.has(childRole)) return;
    const restDir = rig.restPos.get(childRole)!.clone().sub(rig.restPos.get(role)!).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(restDir, dir.clone().normalize());
    setRel(role, turn.multiply(rig.restRot.get(role)!));
  };

  const midHip = mid(J.hipL, J.hipR), midSh = mid(J.shL, J.shR), up = midSh.clone().sub(midHip);
  const hipB = basis(J.hipL.clone().sub(J.hipR), up), chestB = basis(J.shL.clone().sub(J.shR), up);
  setRel('hips', hipB.clone().multiply(rig.restHipBasis.clone().invert()).multiply(rig.restRot.get('hips')!));
  const chestRole: Role | null = map.chest ? 'chest' : map.spine ? 'spine' : null;
  if (chestRole) setRel(chestRole, chestB.clone().multiply(rig.restChestBasis.clone().invert()).multiply(rig.restRot.get(chestRole)!));

  aimRole('lUpperArm', 'lLowerArm', J.elL.clone().sub(J.shL));
  aimRole('lLowerArm', 'lHand', J.wrL.clone().sub(J.elL));
  aimRole('rUpperArm', 'rLowerArm', J.elR.clone().sub(J.shR));
  aimRole('rLowerArm', 'rHand', J.wrR.clone().sub(J.elR));
  aimRole('lUpperLeg', 'lLowerLeg', J.knL.clone().sub(J.hipL));
  aimRole('lLowerLeg', 'lFoot', J.anL.clone().sub(J.knL));
  aimRole('rUpperLeg', 'rLowerLeg', J.knR.clone().sub(J.hipR));
  aimRole('rLowerLeg', 'rFoot', J.anR.clone().sub(J.knR));
  if (map.neck && map.head) {
    // La cabeza en reposo mira al frente: se compara contra un vector "arriba y un poco adelante".
    const fwd = new THREE.Vector3(0, 0, 1);
    const restUp = rig.restPos.get('head')!.clone().sub(rig.restPos.get('neck')!).normalize();
    const restDir = restUp.multiplyScalar(0.93).add(fwd.multiplyScalar(0.37)).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(restDir, J.nose.clone().sub(midSh).normalize());
    setRel('neck', turn.multiply(rig.restRot.get('neck')!));
  }
  void rootQ;
  const footY = Math.min(...(['lFoot', 'rFoot'] as Role[]).filter((r) => map[r]).map((r) => relP(root, bones.get(map[r]!)!).y));
  return { pose, footY: Number.isFinite(footY) ? footY : rig.restFootY };
}

// ---------- articulaciones del personaje incluido (para llevar sus animaciones a otros modelos) ----------
let builtin: { root: THREE.Group; g: Map<string, THREE.Group> } | null = null;
function builtinRig() {
  if (builtin) return builtin;
  const root = new THREE.Group(), g = new Map<string, THREE.Group>();
  for (const [b, parent, p] of BONES) {
    const n = new THREE.Group();
    n.position.set(...p);
    (parent ? g.get(parent)! : root).add(n);
    g.set(b, n);
  }
  return (builtin = { root, g });
}

/** Posiciones de las articulaciones del personaje incluido con una pose dada (grados por hueso). */
export function builtinJoints(pose: Record<string, [number, number, number]>): Joints {
  const { root, g } = builtinRig();
  const R = Math.PI / 180;
  for (const [b, n] of g) {
    const v = pose[b] ?? [0, 0, 0];
    n.rotation.set(v[0] * R, v[1] * R, v[2] * R);
  }
  root.updateMatrixWorld(true);
  const at = (b: string, x = 0, y = 0, z = 0) => g.get(b)!.localToWorld(new THREE.Vector3(x, y, z));
  return {
    hipL: at('musloI'), hipR: at('musloD'), shL: at('brazoI'), shR: at('brazoD'),
    elL: at('antebrazoI'), elR: at('antebrazoD'), wrL: at('antebrazoI', 0, -0.3), wrR: at('antebrazoD', 0, -0.3),
    knL: at('piernaI'), knR: at('piernaD'), anL: at('piernaI', 0, -0.45), anR: at('piernaD', 0, -0.45),
    nose: at('cabeza', 0, 0.14, 0.15),
  };
}
/** Altura del pie más bajo del personaje incluido en reposo (para corregir la altura). */
export const BUILTIN_REST_FOOT_Y = (() => { const j = builtinJoints({}); return Math.min(j.anL.y, j.anR.y); })();
