// Carga de personajes y modelos: GLB/GLTF, VRM (es un glTF) y FBX (por ejemplo, de Mixamo).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getAsset } from '../storage/idb';
import { $t } from '../i18n';

export const MODEL_ACCEPT = '.glb,.gltf,.vrm,.fbx';

export interface ParsedModel { scene: THREE.Object3D; clips: THREE.AnimationClip[] }

/** Una copia lista para la escena: envoltorio con el modelo de pie sobre el suelo. */
export interface ModelInstance {
  root: THREE.Group;
  morphMeshes: THREE.Mesh[];
  bones: Map<string, THREE.Object3D>;
  rest: Map<string, THREE.Quaternion>;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
}

export async function parseModel(blob: Blob, name: string): Promise<ParsedModel> {
  const buf = await blob.arrayBuffer();
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'fbx') {
    const g = new FBXLoader().parse(buf, '');
    return { scene: g, clips: g.animations ?? [] };
  }
  if (ext === 'gltf') {
    const text = new TextDecoder().decode(buf);
    if (/"uri"\s*:\s*"(?!data:)/.test(text)) throw new Error($t('Este .gltf usa archivos externos. Expórtalo como .glb (un solo archivo).'));
  }
  const gltf = await new GLTFLoader().parseAsync(buf, '');
  // VRM 0.x mira hacia -Z: lo giramos para que mire a la cámara como los demás.
  const ext0 = (gltf.parser.json as { extensions?: Record<string, unknown> }).extensions;
  if (ext0 && 'VRM' in ext0) gltf.scene.rotation.y = Math.PI;
  return { scene: gltf.scene, clips: gltf.animations ?? [] };
}

/** Recorre los huesos en un orden estable y les da nombres únicos. */
export function collectBones(root: THREE.Object3D): Map<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>();
  let i = 0;
  root.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return;
    let n = o.name || `hueso${i}`;
    while (map.has(n)) n = `${n}_${++i}`;
    map.set(n, o);
    i++;
  });
  return map;
}

/** Nombres de expresiones (blend shapes) que trae el modelo. */
export function collectMorphs(root: THREE.Object3D): string[] {
  const set = new Set<string>();
  root.traverse((o) => {
    const dict = (o as THREE.Mesh).morphTargetDictionary;
    if (dict) Object.keys(dict).forEach((k) => set.add(k));
  });
  return [...set];
}

const cache = new Map<string, Promise<ParsedModel>>();

/** Lee el archivo guardado y lo convierte (una sola vez por archivo). */
export function loadAsset(assetId: string): Promise<ParsedModel> {
  let p = cache.get(assetId);
  if (!p) {
    p = getAsset(assetId).then((a) => {
      if (!a) throw new Error($t('No se encontró el archivo del modelo en este dispositivo.'));
      return parseModel(a.blob, a.name);
    });
    cache.set(assetId, p);
    p.catch(() => cache.delete(assetId));
  }
  return p;
}

export function rememberParsed(assetId: string, m: ParsedModel) { cache.set(assetId, Promise.resolve(m)); }

export function instantiate(m: ParsedModel): ModelInstance {
  const model = cloneSkinned(m.scene);
  const root = new THREE.Group();
  root.add(model);

  // Escala a una altura humana si viene en centímetros o muy pequeño, y lo apoya en el suelo.
  model.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(model);
  const h = box.max.y - box.min.y;
  if (h > 0 && (h > 5 || h < 0.2)) model.scale.multiplyScalar(1.7 / h);
  model.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  model.position.x -= c.x;
  model.position.z -= c.z;
  model.position.y -= box.min.y;

  const morphMeshes: THREE.Mesh[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) morphMeshes.push(mesh);
    if (mesh.isMesh) {
      mesh.castShadow = mesh.receiveShadow = true;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;
    }
  });

  const bones = collectBones(model);
  const rest = new Map<string, THREE.Quaternion>();
  for (const [n, b] of bones) rest.set(n, b.quaternion.clone());
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  m.clips.forEach((clip, i) => actions.set(clip.name || $t('Animación {v0}', { v0: i + 1 }), mixer.clipAction(clip)));
  return { root, morphMeshes, bones, rest, mixer, actions };
}

export const clipNames = (m: ParsedModel) => m.clips.map((c, i) => c.name || $t('Animación {v0}', { v0: i + 1 }));
