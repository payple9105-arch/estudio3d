import * as THREE from 'three';

/** CCD: gira los huesos de la cadena, de la punta a la raíz, para llevar la punta al objetivo. */
export function solveIK(nodes: THREE.Object3D[], tip: () => THREE.Vector3, target: THREE.Vector3, iterations = 16) {
  const pw = new THREE.Vector3(), qw = new THREE.Quaternion(), qp = new THREE.Quaternion(), rot = new THREE.Quaternion();
  for (let it = 0; it < iterations; it++) {
    for (let j = nodes.length - 1; j >= 0; j--) {
      const bone = nodes[j];
      bone.updateMatrixWorld(true);
      bone.getWorldPosition(pw);
      const toTip = tip().sub(pw), toTgt = target.clone().sub(pw);
      if (toTip.lengthSq() < 1e-10 || toTgt.lengthSq() < 1e-10) continue;
      rot.setFromUnitVectors(toTip.normalize(), toTgt.normalize());
      bone.getWorldQuaternion(qw);
      if (bone.parent) bone.parent.getWorldQuaternion(qp); else qp.identity();
      bone.quaternion.copy(qp.invert().multiply(rot.multiply(qw)));
      bone.updateMatrixWorld(true);
    }
    if (tip().distanceTo(target) < 0.002) break;
  }
  return tip().distanceTo(target);
}
