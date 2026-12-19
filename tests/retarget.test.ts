import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { builtinJoints, findHumanoid, prepareRig, solveFrame } from '../src/engine/retarget';

/** Esqueleto tipo Mixamo en pose T (brazos en cruz), en centímetros, como vienen de Mixamo. */
function mixamoT() {
  const root = new THREE.Group(), bones = new Map<string, THREE.Object3D>();
  const mk = (name: string, parent: THREE.Object3D, p: [number, number, number]) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(...p); parent.add(b); bones.set(name, b); return b;
  };
  const hips = mk('mixamorig:Hips', root, [0, 100, 0]);
  const spine = mk('mixamorig:Spine', hips, [0, 10, 0]);
  const chest = mk('mixamorig:Spine2', spine, [0, 25, 0]);
  const neck = mk('mixamorig:Neck', chest, [0, 15, 0]);
  mk('mixamorig:Head', neck, [0, 10, 0]);
  const la = mk('mixamorig:LeftArm', chest, [18, 10, 0]), lf = mk('mixamorig:LeftForeArm', la, [28, 0, 0]); mk('mixamorig:LeftHand', lf, [26, 0, 0]);
  const ra = mk('mixamorig:RightArm', chest, [-18, 10, 0]), rf = mk('mixamorig:RightForeArm', ra, [-28, 0, 0]); mk('mixamorig:RightHand', rf, [-26, 0, 0]);
  const ll = mk('mixamorig:LeftUpLeg', hips, [10, -5, 0]), lk = mk('mixamorig:LeftLeg', ll, [0, -45, 0]); mk('mixamorig:LeftFoot', lk, [0, -45, 0]);
  const rl = mk('mixamorig:RightUpLeg', hips, [-10, -5, 0]), rk = mk('mixamorig:RightLeg', rl, [0, -45, 0]); mk('mixamorig:RightFoot', rk, [0, -45, 0]);
  const rest = new Map([...bones].map(([n, b]) => [n, b.quaternion.clone()]));
  return { root, bones, rest };
}
const wp = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3());

describe('adaptar a otros esqueletos', () => {
  it('reconoce huesos de Mixamo, VRoid y Blender', () => {
    expect(findHumanoid([...mixamoT().bones.keys()])?.lLowerArm).toBe('mixamorig:LeftForeArm');
    const vroid = ['J_Bip_C_Hips', 'J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest', 'J_Bip_C_Neck', 'J_Bip_C_Head',
      'J_Bip_L_UpperArm', 'J_Bip_L_LowerArm', 'J_Bip_L_Hand', 'J_Bip_R_UpperArm', 'J_Bip_R_LowerArm', 'J_Bip_R_Hand',
      'J_Bip_L_UpperLeg', 'J_Bip_L_LowerLeg', 'J_Bip_L_Foot', 'J_Bip_R_UpperLeg', 'J_Bip_R_LowerLeg', 'J_Bip_R_Foot', 'J_Sec_Hair1_01'];
    const m = findHumanoid(vroid)!;
    expect(m.chest).toBe('J_Bip_C_UpperChest');
    expect(m.rUpperLeg).toBe('J_Bip_R_UpperLeg');
    const blender = ['hips', 'spine', 'chest', 'neck', 'head', 'upper_arm.L', 'forearm.L', 'hand.L', 'upper_arm.R', 'forearm.R', 'hand.R',
      'thigh.L', 'shin.L', 'foot.L', 'thigh.R', 'shin.R', 'foot.R'];
    expect(findHumanoid(blender)?.lLowerArm).toBe('forearm.L');
    expect(findHumanoid(['Bone', 'Bone.001'])).toBeNull();
  });

  it('baja los brazos de un modelo en pose T si el personaje los tiene abajo', () => {
    const { root, bones, rest } = mixamoT();
    const rig = prepareRig(root, bones, rest)!;
    const { pose } = solveFrame(rig, builtinJoints({}));
    root.updateMatrixWorld(true);
    const sh = wp(bones.get('mixamorig:LeftArm')!), el = wp(bones.get('mixamorig:LeftForeArm')!);
    const dir = el.sub(sh).normalize();
    expect(dir.y).toBeLessThan(-0.95);                   // el brazo apunta hacia abajo
    expect(Object.keys(pose)).toContain('mixamorig:LeftArm');
  });

  it('si el personaje está en pose T, el modelo en pose T casi no cambia', () => {
    const { root, bones, rest } = mixamoT();
    const rig = prepareRig(root, bones, rest)!;
    const { pose } = solveFrame(rig, builtinJoints({ brazoI: [0, 0, 90], brazoD: [0, 0, -90] }));
    for (const b of ['mixamorig:LeftArm', 'mixamorig:RightArm', 'mixamorig:LeftUpLeg', 'mixamorig:Hips']) {
      for (const v of pose[b]) expect(Math.abs(v)).toBeLessThan(2);
    }
  });

  it('sigue una pierna levantada', () => {
    const { root, bones, rest } = mixamoT();
    const rig = prepareRig(root, bones, rest)!;
    solveFrame(rig, builtinJoints({ musloI: [-80, 0, 0] })); // muslo izquierdo hacia adelante
    root.updateMatrixWorld(true);
    const knee = wp(bones.get('mixamorig:LeftLeg')!), hip = wp(bones.get('mixamorig:LeftUpLeg')!);
    expect(knee.z - hip.z).toBeGreaterThan(35);           // la rodilla queda delante de la cadera
  });
});
