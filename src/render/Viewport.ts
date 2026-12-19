// Visor 3D: traduce el proyecto (datos) a una escena de Three.js en cada fotograma.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { cameraAt, num, setProp, str } from '../engine/evaluate';
import { BONES, boneKey, isMesh, morphKey } from '../engine/objects';
import type { Project, SceneObject, VideoFormat, VideoRes } from '../engine/types';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { Zip, ZipPassThrough } from 'fflate';
import { store } from '../store/store';
import { solveIK } from './ik';
import { prepareRig, solveFrame, type Joints, type Rig } from '../engine/retarget';
import type { BonePose } from '../engine/mocap';
import { PostFX } from './post';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { instantiate, loadAsset, type ModelInstance } from './modelLoader';
import { renderMix, setExportingAudio, startExportSource } from '../audio/audio';
import { $t } from '../i18n';

const R = Math.PI / 180;
const r2 = (v: number) => Math.round(v * 100) / 100;
const MAXP = 800;
const hash = (i: number) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const NO_OUTLINE = { visible: false };

interface NodeData {
  root: THREE.Object3D;
  light?: THREE.DirectionalLight | THREE.PointLight | THREE.SpotLight;
  marker?: THREE.Mesh;
  points?: THREE.Points;
  camHelper?: THREE.CameraHelper;
  /** Huesos animables (personaje o modelo). userData.base = pose antes de la rotación extra. */
  bones?: Map<string, THREE.Object3D>;
  mBody?: THREE.Material;
  mSkin?: THREE.Material;
  model?: ModelInstance;
  loadError?: string;
  face?: { mouth: THREE.Mesh; eyes: THREE.Mesh[] };
  lines?: THREE.Mesh;
  /** Esqueleto humanoide reconocido (modelos importados) y hacia dónde mira la cabeza en su espacio. */
  rig?: Rig | null;
  headFwd?: THREE.Vector3;
  /** Copia transparente para el papel cebolla (no se puede seleccionar ni cambia colores). */
  ghost?: { color: number; opacity: number };
}

/** Cadenas de IK del personaje incluido: [hueso superior, hueso inferior, punta en el inferior]. */
export const IK_LIMBS: Record<string, { label: string; chain: [string, string]; tip: [number, number, number] }> = {
  manoI: { label: $t('Mano izq.'), chain: ['brazoI', 'antebrazoI'], tip: [0, -0.3, 0] },
  manoD: { label: $t('Mano der.'), chain: ['brazoD', 'antebrazoD'], tip: [0, -0.3, 0] },
  pieI: { label: $t('Pie izq.'), chain: ['musloI', 'piernaI'], tip: [0, -0.45, 0] },
  pieD: { label: $t('Pie der.'), chain: ['musloD', 'piernaD'], tip: [0, -0.45, 0] },
};

const SHORT_SIDE: Record<VideoRes, number> = { hd: 720, fullhd: 1080, '4k': 2160 };
/** Tamaño del video en píxeles según formato y resolución (siempre números pares). */
export function videoSize(fmt: VideoFormat, res: VideoRes): [number, number] {
  const s = SHORT_SIDE[res], long = Math.round((s * 16) / 9 / 2) * 2;
  return fmt === '16:9' ? [long, s] : fmt === '9:16' ? [s, long] : [s, s];
}

export interface ExportResult { blob: Blob; ext: 'mp4' | 'webm' }

type Exporting =
  | { kind: 'realtime'; rec: MediaRecorder; w: number; h: number; start: number; onProgress: (f: number) => void }
  | { kind: 'offline' };

export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private edCam = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
  private orbit: OrbitControls;
  private gizmo: TransformControls;
  private hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 0.5);
  private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private grid = new THREE.GridHelper(40, 40, 0x556070, 0x3a404c);
  private nodes = new Map<string, NodeData>();
  private helpers: THREE.Object3D[] = [];
  private dot: THREE.Texture;
  private toonRamp: THREE.DataTexture;
  private outline: OutlineEffect | null = null;
  private outlineKey = '';
  private ikTarget: THREE.Mesh;
  private sig = '';
  private raf = 0;
  private last = performance.now();
  private ro: ResizeObserver;
  private exporting: Exporting | null = null;
  private attachedTo = '';
  private gizmoDragging = false;
  private curT = 0;
  private post: PostFX | null = null;
  private envTex: THREE.Texture | null = null;
  private lastDrawT = 0;
  /** Calidad: 1 = completa; baja sola si el dispositivo va lento (solo en el editor, nunca al exportar). */
  quality = 1;
  private slowFrames = 0;

  constructor(private host: HTMLElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }));
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    host.prepend(r.domElement);

    this.edCam.position.set(7, 5, 9);
    this.orbit = new OrbitControls(this.edCam, r.domElement);
    this.orbit.target.set(0, 1, 0);
    this.orbit.enableDamping = true;
    this.orbit.update();

    this.scene.add(this.hemi);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95 }));
    this.ground.receiveShadow = true;
    this.ground.material.userData.outlineParameters = NO_OUTLINE;
    this.scene.add(this.ground);
    this.grid.position.y = 0.002;
    (this.grid.material as THREE.Material).transparent = true;
    (this.grid.material as THREE.Material).opacity = 0.5;
    this.scene.add(this.grid);

    this.gizmo = new TransformControls(this.edCam, r.domElement);
    this.gizmo.setSize(matchMedia('(pointer:coarse)').matches ? 1.25 : 0.9);
    this.gizmo.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const mm of Array.isArray(m) ? m : m ? [m] : []) mm.userData.outlineParameters = NO_OUTLINE;
    });
    this.gizmo.addEventListener('dragging-changed', (e) => {
      const dragging = Boolean((e as unknown as { value: boolean }).value);
      this.gizmoDragging = dragging;
      this.orbit.enabled = !dragging;
      if (dragging) store.begin(); else store.end();
    });
    this.gizmo.addEventListener('objectChange', () => this.onGizmo());
    this.scene.add(this.gizmo);

    this.ikTarget = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), new THREE.MeshBasicMaterial({ color: 0x4fd1c5, depthTest: false }));
    this.ikTarget.renderOrder = 999;
    this.ikTarget.visible = false;
    (this.ikTarget.material as THREE.Material).userData.outlineParameters = NO_OUTLINE;
    this.scene.add(this.ikTarget);

    this.dot = this.makeDot();
    this.toonRamp = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat);
    this.toonRamp.minFilter = this.toonRamp.magFilter = THREE.NearestFilter;
    this.toonRamp.needsUpdate = true;

    this.bindPicking();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.gizmo.dispose();
    this.orbit.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------- materiales ----------
  private get anime() { return store.project.style === 'anime'; }

  /** Material según el estilo: realista (PBR) o anime (toon por bandas). */
  private mat(opts: { color?: THREE.ColorRepresentation; roughness?: number; side?: THREE.Side } = {}): THREE.Material {
    const base = { color: opts.color ?? 0xffffff, side: opts.side ?? THREE.FrontSide };
    if (this.anime) return new THREE.MeshToonMaterial({ ...base, gradientMap: this.toonRamp });
    return new THREE.MeshStandardMaterial({ ...base, roughness: opts.roughness ?? 0.5 });
  }

  /** Pasa los materiales de un modelo importado al estilo anime, conservando color y textura. */
  private toonify(root: THREE.Object3D) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const conv = (m: THREE.Material) => {
        const src = m as THREE.MeshStandardMaterial;
        return new THREE.MeshToonMaterial({
          color: src.color ?? 0xffffff, map: src.map ?? null, transparent: src.transparent, opacity: src.opacity ?? 1,
          alphaTest: src.alphaTest, side: src.side, gradientMap: this.toonRamp,
        });
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material);
    });
  }

  // ---------- construcción de la escena ----------
  private makeDot() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.4, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  private marker(geo: THREE.BufferGeometry, color: number) {
    const mat = new THREE.MeshBasicMaterial({ color });
    mat.userData.outlineParameters = NO_OUTLINE;
    const m = new THREE.Mesh(geo, mat);
    this.helpers.push(m);
    return m;
  }
  private tag(n: THREE.Object3D, id: string) { n.traverse((c) => { c.userData.oid = id; }); }

  private build(o: SceneObject) {
    const d = this.makeNode(o);
    this.nodes.set(o.id, d);
  }

  /** Crea los objetos 3D de un elemento del proyecto y los añade a la escena. */
  private makeNode(o: SceneObject, ghost?: NodeData['ghost']): NodeData {
    const t = o.type;
    const d: NodeData = { root: new THREE.Group(), ghost };
    if (isMesh(t)) {
      const geo = {
        cubo: () => new THREE.BoxGeometry(1, 1, 1),
        esfera: () => new THREE.SphereGeometry(0.5, 40, 24),
        cilindro: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 40),
        cono: () => new THREE.ConeGeometry(0.5, 1, 40),
        toro: () => new THREE.TorusGeometry(0.45, 0.16, 24, 64),
        plano: () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      }[t as 'cubo']();
      const m = new THREE.Mesh(geo, this.mat({ side: t === 'plano' ? THREE.DoubleSide : THREE.FrontSide }));
      m.castShadow = m.receiveShadow = true;
      d.root = m;
    } else if (t === 'personaje') {
      this.buildCharacter(d);
    } else if (t === 'modelo') {
      this.buildModel(o, d);
    } else if (t === 'sol') {
      const l = new THREE.DirectionalLight();
      l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0005;
      const sc = l.shadow.camera; sc.left = sc.bottom = -10; sc.right = sc.top = 10; sc.far = 60;
      d.root.add(l); d.light = l; d.root.add(this.marker(new THREE.OctahedronGeometry(0.25), 0xffd84a));
    } else if (t === 'puntual') {
      const l = new THREE.PointLight();
      d.root.add(l); d.light = l; d.marker = this.marker(new THREE.SphereGeometry(0.12, 16, 10), 0xffb36b); d.root.add(d.marker);
    } else if (t === 'foco') {
      const l = new THREE.SpotLight();
      l.castShadow = true; l.penumbra = 0.4; l.shadow.mapSize.set(1024, 1024);
      d.root.add(l); this.scene.add(l.target); d.light = l; d.root.add(this.marker(new THREE.ConeGeometry(0.15, 0.3, 12), 0xffffff));
    } else if (t === 'camara') {
      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.05, 300);
      const body = this.marker(new THREE.BoxGeometry(0.3, 0.22, 0.4), 0xff4b3e); body.position.z = 0.2; cam.add(body);
      const h = new THREE.CameraHelper(cam); this.helpers.push(h); this.scene.add(h);
      d.root = cam; d.camHelper = h;
    } else if (t === 'lineas') {
      d.root.add(this.marker(new THREE.TorusGeometry(0.2, 0.03, 8, 24), 0xffffff));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(200 * 9), 3));
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
      mat.userData.outlineParameters = NO_OUTLINE;
      const lines = new THREE.Mesh(g, mat);
      lines.frustumCulled = false; lines.renderOrder = 1000; lines.visible = false;
      this.scene.add(lines); d.lines = lines;
    } else if (t === 'particulas') {
      d.root.add(this.marker(new THREE.OctahedronGeometry(0.12), 0xffcf6b));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAXP * 4), 4));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, map: this.dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      pts.frustumCulled = false; this.scene.add(pts); d.points = pts;
    }
    if (ghost) this.ghostify(d);
    else this.tag(d.root, o.id);
    this.scene.add(d.root);
    return d;
  }

  /** Convierte una copia en "fantasma": color plano transparente, sin sombras, sin poder seleccionarse. */
  private ghostify(d: NodeData) {
    const g = d.ghost!;
    const mat = new THREE.MeshBasicMaterial({ color: g.color, transparent: true, opacity: g.opacity, depthWrite: false });
    mat.userData.outlineParameters = NO_OUTLINE;
    d.root.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) { m.material = mat; m.castShadow = m.receiveShadow = false; }
      c.userData.oid = undefined;
      c.userData.ghost = true;
    });
  }

  private buildModel(o: SceneObject, d: NodeData) {
    // Mientras carga se muestra una caja de alambre del tamaño de una persona.
    const ph = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.7, 0.3).translate(0, 0.85, 0), new THREE.MeshBasicMaterial({ color: 0x9299a6, wireframe: true }));
    (ph.material as THREE.Material).userData.outlineParameters = NO_OUTLINE;
    d.root.add(ph);
    const sig = this.sig;
    loadAsset(o.asset ?? '').then((parsed) => {
      const alive = d.ghost ? this.ghosts.some((g) => g.d === d) : this.nodes.get(o.id) === d;
      if (!alive || this.sig !== sig) return; // la escena cambió mientras cargaba
      const inst = instantiate(parsed);
      if (this.anime && !d.ghost) this.toonify(inst.root);
      d.root.remove(ph);
      d.root.add(inst.root);
      d.model = inst;
      d.bones = inst.bones;
      for (const [n, b] of inst.bones) b.userData.bone = n;
      if (!d.ghost) {
        d.rig = prepareRig(inst.root, inst.bones, inst.rest);
        const hq = d.rig?.restRot.get('head');
        if (hq) d.headFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(hq.clone().invert());
      }
      if (d.ghost) this.ghostify(d);
      else inst.root.traverse((c) => { c.userData.oid = o.id; });
      this.attachedTo = '';
      if (!d.ghost) store.emit(); // el panel muestra ahora las opciones que dependen del esqueleto
    }).catch((e: Error) => {
      d.loadError = e.message;
      store.emit();
      (ph.material as THREE.MeshBasicMaterial).color.set(0xff4b3e);
    });
  }

  private buildCharacter(d: NodeData) {
    const mB = this.mat({ roughness: 0.6 }), mS = this.mat({ roughness: 0.7 }), mD = this.mat({ color: 0x1c1f26, roughness: 0.8 });
    d.mBody = mB; d.mSkin = mS; d.bones = new Map();
    const cyl = (r: number, h: number) => new THREE.CylinderGeometry(r, r * 0.9, h, 16);
    const sph = (r: number) => new THREE.SphereGeometry(r, 20, 14);
    for (const [b, parent, p] of BONES) {
      const g = new THREE.Group();
      g.position.set(...p);
      (parent ? d.bones.get(parent)! : d.root).add(g);
      d.bones.set(b, g);
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
        const s = new THREE.Mesh(geo, m); s.position.set(x, y, z); s.castShadow = true; s.userData.bone = b; g.add(s);
        return s;
      };
      if (b === 'cadera') add(new THREE.BoxGeometry(0.34, 0.16, 0.2), mD, 0, 0, 0);
      if (b === 'columna') add(cyl(0.13, 0.24), mB, 0, 0.11, 0);
      if (b === 'pecho') { add(new THREE.BoxGeometry(0.44, 0.32, 0.24), mB, 0, 0.12, 0); add(sph(0.075), mB, 0.25, 0.22, 0); add(sph(0.075), mB, -0.25, 0.22, 0); }
      if (b === 'cuello') add(cyl(0.05, 0.1), mS, 0, 0.03, 0);
      if (b === 'cabeza') {
        add(sph(0.15), mS, 0, 0.14, 0);
        const eyes = [add(sph(0.022), mD, 0.05, 0.16, 0.135), add(sph(0.022), mD, -0.05, 0.16, 0.135)];
        const mouth = add(sph(0.05), this.mat({ color: 0x5a1f24 }), 0, 0.08, 0.128);
        d.face = { mouth, eyes };
        add(new THREE.SphereGeometry(0.16, 20, 14, 0, Math.PI * 2, 0, 1.2), mD, 0, 0.16, -0.01);
      }
      if (b.startsWith('brazo')) add(cyl(0.055, 0.3), mB, 0, -0.15, 0);
      if (b.startsWith('antebrazo')) { add(sph(0.05), mB, 0, 0, 0); add(cyl(0.045, 0.27), mS, 0, -0.14, 0); add(sph(0.055), mS, 0, -0.3, 0); }
      if (b.startsWith('muslo')) add(cyl(0.075, 0.44), mD, 0, -0.22, 0);
      if (b.startsWith('pierna')) { add(sph(0.065), mD, 0, 0, 0); add(cyl(0.06, 0.42), mD, 0, -0.21, 0); add(new THREE.BoxGeometry(0.11, 0.07, 0.22), mB, 0, -0.45, 0.05); }
    }
  }

  /** Reconstruye la escena si cambiaron los objetos o el estilo (añadir, borrar, deshacer, cargar). */
  private syncStructure(p: Project) {
    const sig = p.style + '#' + p.objects.map((o) => o.id + ':' + o.type + ':' + (o.asset ?? '')).join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    for (const d of this.nodes.values()) {
      this.scene.remove(d.root);
      if (d.points) this.scene.remove(d.points);
      if (d.lines) this.scene.remove(d.lines);
      if (d.camHelper) this.scene.remove(d.camHelper);
      if (d.light instanceof THREE.SpotLight) this.scene.remove(d.light.target);
    }
    this.nodes.clear();
    this.helpers = [];
    this.gizmo.detach();
    this.attachedTo = '';
    p.objects.forEach((o) => this.build(o));
  }

  /** Error de carga de un modelo importado, si lo hubo. */
  modelError(id: string) { return this.nodes.get(id)?.loadError; }

  // ---------- aplicar la animación ----------
  private apply(p: Project, t: number, hideHelpers: boolean) {
    this.curT = t;
    this.scene.background = new THREE.Color(p.bg);
    const wantEnv = p.post?.env === 'estudio' && p.style !== 'anime';
    if (wantEnv && !this.envTex) {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pm.fromScene(new RoomEnvironment(this.renderer), 0.04).texture;
      pm.dispose();
    }
    this.scene.environment = wantEnv ? this.envTex : null;
    this.ground.material.color.set(p.ground);
    this.hemi.intensity = p.amb * Math.PI;
    this.grid.visible = p.grid && !hideHelpers;
    if (this.renderer.shadowMap.enabled !== p.shadow) {
      this.renderer.shadowMap.enabled = p.shadow;
      this.scene.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) m.needsUpdate = true; });
    }
    for (const o of p.objects) {
      const d = this.nodes.get(o.id);
      if (d) this.applyObject(o, d, t);
    }
    for (const h of this.helpers) h.visible = !hideHelpers;
  }

  /** Pone un objeto en su estado del tiempo t (posición, pose, materiales, luces…). */
  private applyObject(o: SceneObject, d: NodeData, t: number) {
    {
      const n = (k: string) => num(o, k, t), s = (k: string) => str(o, k, t), root = d.root, ty = o.type, ghost = !!d.ghost;
      if (ty !== 'camara') root.position.set(n('px'), n('py'), n('pz'));
      if (isMesh(ty) || ty === 'personaje' || ty === 'modelo') {
        root.rotation.set(n('rx') * R, n('ry') * R, n('rz') * R);
        root.scale.set(n('sx'), n('sy'), n('sz'));
      }
      if (isMesh(ty) && !ghost) {
        const m = (root as THREE.Mesh).material as THREE.MeshStandardMaterial;
        m.color.set(s('color')); m.opacity = n('opacity'); m.transparent = m.opacity < 1;
        if ('metalness' in m) { m.metalness = n('metal'); m.roughness = n('rough'); }
      }
      if (ty === 'personaje') {
        if (!ghost) {
          (d.mBody as THREE.MeshStandardMaterial).color.set(s('color'));
          (d.mSkin as THREE.MeshStandardMaterial).color.set(s('skin'));
        }
        if (d.face) {
          const open = n('boca'), smile = n('sonrisa'), blink = Math.min(1, Math.max(0, n('parpadeo')));
          d.face.mouth.scale.set(0.9 + 0.45 * smile, 0.14 + open * 0.85, 0.3);
          d.face.mouth.position.y = 0.08 + 0.01 * smile - 0.012 * open;
          for (const e of d.face.eyes) e.scale.y = Math.max(0.08, 1 - blink);
        }
      }
      if (ty === 'modelo' && d.model) this.poseModel(o, d.model, t);
      if (ty === 'modelo' && d.model) this.applyMorphs(o, d.model, t);
      if (d.bones) this.applyBoneDeltas(o, d.bones, t);
      if (d.bones && !ghost) this.applyLookAt(o, d, t);
      if (d.light) {
        d.light.color.set(s('color')); d.light.intensity = n('intensity') * Math.PI;
        if (d.light instanceof THREE.PointLight) { d.light.distance = n('distance'); d.light.decay = 1.2; (d.marker?.material as THREE.MeshBasicMaterial | undefined)?.color.set(s('color')); }
        if (d.light instanceof THREE.SpotLight) { d.light.target.position.set(n('tx'), n('ty'), n('tz')); d.light.angle = n('angle') * R; d.light.decay = 1.2; }
      }
      if (ty === 'camara') {
        const cam = root as THREE.PerspectiveCamera, sh = n('shake');
        cam.position.set(n('px') + sh * 0.15 * Math.sin(t * 37.1), n('py') + sh * 0.15 * Math.sin(t * 29.3 + 1), n('pz') + sh * 0.1 * Math.sin(t * 23.7 + 2));
        cam.lookAt(n('tx'), n('ty'), n('tz'));
        cam.rotateZ(n('roll') * R);
        cam.fov = n('fov'); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        d.camHelper?.update();
      }
      if (ty === 'particulas' && d.points) this.particles(o, d.points, t);
    }
  }

  // ---------- mirar a un objeto ----------
  private applyLookAt(o: SceneObject, d: NodeData, t: number) {
    const targetId = String(o.props.mirar ?? '');
    if (!targetId) return;
    const w = Math.min(1, Math.max(0, num(o, 'mirarPeso', t)));
    const target = this.nodes.get(targetId), tObj = store.obj(targetId);
    if (!target || !tObj || w <= 0) return;
    const head = o.type === 'personaje' ? d.bones?.get('cabeza') : d.rig?.map.head ? d.bones?.get(d.rig.map.head) : undefined;
    const fwdLocal = o.type === 'personaje' ? new THREE.Vector3(0, 0, 1) : d.headFwd;
    if (!head || !fwdLocal || !head.parent) return;
    d.root.updateMatrixWorld(true);
    const hq = head.getWorldQuaternion(new THREE.Quaternion()), hp = head.getWorldPosition(new THREE.Vector3());
    const tp = target.root.getWorldPosition(new THREE.Vector3());
    if (tObj.type === 'personaje' || tObj.type === 'modelo') tp.y += 1.5 * num(tObj, 'sy', t);
    const f = fwdLocal.clone().applyQuaternion(hq).normalize(), dir = tp.sub(hp).normalize();
    const rot = new THREE.Quaternion().setFromUnitVectors(f, dir);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(rot.w))), max = THREE.MathUtils.degToRad(75);
    const k = w * (angle > max ? max / angle : 1);
    const turn = new THREE.Quaternion().slerp(rot, k);
    const parentQ = head.parent.getWorldQuaternion(new THREE.Quaternion());
    head.quaternion.copy(parentQ.invert().multiply(turn.multiply(hq)));
  }

  // ---------- adaptar poses y simular pelo y ropa (modelos importados) ----------
  /** ¿El modelo tiene un esqueleto humanoide reconocido? */
  hasHumanoid(id: string) { return !!this.nodes.get(id)?.rig; }

  /** Convierte articulaciones (por fotograma) en giros de los huesos del objeto y corrección de altura de pies. */
  retargetFrames(o: SceneObject, frames: (Joints | null)[]): { poses: (BonePose | null)[]; lift: (number | null)[] } {
    const d = this.nodes.get(o.id);
    if (o.type === 'personaje') {
      return { poses: [], lift: frames.map(() => null) };
    }
    const rig = d?.rig;
    if (!rig) throw new Error($t('No se reconoció el esqueleto de este modelo como humanoide.'));
    const poses: (BonePose | null)[] = [], lift: (number | null)[] = [];
    for (const j of frames) {
      if (!j) { poses.push(null); lift.push(null); continue; }
      const r = solveFrame(rig, j);
      poses.push(r.pose);
      lift.push(rig.restFootY - r.footY);
    }
    return { poses, lift };
  }

  /** Huesos de pelo, ropa y accesorios que se pueden simular. */
  secondaryBones(id: string): string[] {
    const d = this.nodes.get(id);
    if (!d?.bones) return [];
    const mapped = new Set(Object.values(d.rig?.map ?? {}));
    const re = /(hair|kami|skirt|ribbon|tail|cape|bust|breast|J_Sec|cloth|coat|sode|scarf|ahoge|ponytail|twin|sleeve|cloak|hood|tie)/i;
    return [...d.bones].filter(([n, b]) => re.test(n) && !mapped.has(n) && b.children.some((c) => (c as THREE.Bone).isBone)).map(([n]) => n);
  }

  /** Simula pelo y ropa con resortes y devuelve, por hueso, su giro extra en cada fotograma. */
  bakeSprings(o: SceneObject, names: string[], stiffness: number, weight: number): { times: number[]; poses: BonePose[] } {
    const d = this.nodes.get(o.id);
    if (!d?.bones) return { times: [], poses: [] };
    const p = store.project, frames = Math.round(p.duration * p.fps);
    const list = names.map((n) => d.bones!.get(n)!).filter(Boolean);
    const child = new Map(list.map((b) => [b, (b.children.find((c) => (c as THREE.Bone).isBone) as THREE.Object3D).position.clone()]));
    const state = new Map<THREE.Object3D, { cur: THREE.Vector3; prev: THREE.Vector3 }>();
    const times: number[] = [], poses: BonePose[] = [];
    const drag = 0.35, R2D = 180 / Math.PI;
    for (let f = 0; f <= frames; f++) {
      const t = f / p.fps;
      this.applyObject(o, d, t);
      d.root.updateMatrixWorld(true);
      const pose: BonePose = {};
      list.forEach((b, i) => {
        const head = b.getWorldPosition(new THREE.Vector3());
        const restTail = b.localToWorld(child.get(b)!.clone());
        const len = restTail.distanceTo(head) || 0.01;
        let st = state.get(b);
        if (!st) { st = { cur: restTail.clone(), prev: restTail.clone() }; state.set(b, st); }
        const vel = st.cur.clone().sub(st.prev).multiplyScalar(1 - drag);
        const next = st.cur.clone().add(vel).add(restTail.clone().sub(st.cur).multiplyScalar(stiffness)).add(new THREE.Vector3(0, -weight * len * 0.25, 0));
        next.sub(head).setLength(len).add(head);
        st.prev.copy(st.cur); st.cur.copy(next);
        const rot = new THREE.Quaternion().setFromUnitVectors(restTail.sub(head).normalize(), next.clone().sub(head).normalize());
        const wq = b.getWorldQuaternion(new THREE.Quaternion()), pq = b.parent!.getWorldQuaternion(new THREE.Quaternion());
        b.quaternion.copy(pq.invert().multiply(rot.multiply(wq)));
        b.updateMatrixWorld(true);
        const base = (b.userData.base as THREE.Quaternion | undefined) ?? new THREE.Quaternion();
        const e = new THREE.Euler().setFromQuaternion(base.clone().invert().multiply(b.quaternion), 'XYZ');
        pose[names[i]] = [e.x * R2D, e.y * R2D, e.z * R2D].map((v) => Math.round(v * 10) / 10) as [number, number, number];
      });
      times.push(t);
      poses.push(pose);
    }
    return { times, poses };
  }

  // ---------- papel cebolla ----------
  private ghosts: { d: NodeData; off: number }[] = [];
  private ghostKey = '';
  private static ONION: [number, number, number][] = [[-0.4, 0x4f8cff, 0.12], [-0.2, 0x4f8cff, 0.24], [0.2, 0x4fd18c, 0.24], [0.4, 0x4fd18c, 0.12]];

  private updateGhosts(show: boolean) {
    const o = store.selected;
    const ok = show && o && (isMesh(o.type) || o.type === 'personaje' || o.type === 'modelo');
    const key = ok ? `${o!.id}|${this.sig}` : '';
    if (key !== this.ghostKey) {
      for (const g of this.ghosts) this.scene.remove(g.d.root);
      this.ghosts = ok ? Viewport.ONION.map(([off, color, opacity]) => ({ off, d: this.makeNode(o!, { color, opacity }) })) : [];
      this.ghostKey = key;
    }
    if (!ok) return;
    for (const g of this.ghosts) {
      const tt = store.time + g.off;
      g.d.root.visible = tt >= 0 && tt <= store.project.duration;
      if (g.d.root.visible) this.applyObject(o!, g.d, tt);
    }
  }

  /** Pose base de un modelo: reposo + su animación incluida (si se eligió una). */
  private poseModel(o: SceneObject, m: ModelInstance, t: number) {
    for (const [n, b] of m.bones) b.quaternion.copy(m.rest.get(n)!);
    const clip = String(o.props.clip ?? '');
    const a = m.actions.get(clip);
    if (m.root.userData.clip !== clip) {
      m.mixer.stopAllAction();
      a?.play();
      m.root.userData.clip = clip;
    }
    if (a) {
      const len = a.getClip().duration || 1;
      const tt = Math.max(0, t * num(o, 'clipSpeed', t) + num(o, 'clipOffset', t));
      m.mixer.setTime(tt % len);
    }
  }

  /** Expresiones (blend shapes) animadas de un modelo importado. */
  private applyMorphs(o: SceneObject, m: ModelInstance, t: number) {
    for (const name of o.morphs ?? []) {
      const k = morphKey(name);
      if (!o.tracks[k]?.length && o.props[k] === undefined) continue; // sin tocar: lo maneja su animación incluida
      const v = Math.min(1, Math.max(0, num(o, k, t)));
      for (const mesh of m.morphMeshes) {
        const i = mesh.morphTargetDictionary![name];
        if (i !== undefined) mesh.morphTargetInfluences![i] = v;
      }
    }
  }

  /** Suma la rotación animada de cada hueso a su pose base. */
  private applyBoneDeltas(o: SceneObject, bones: Map<string, THREE.Object3D>, t: number) {
    const e = new THREE.Euler(), q = new THREE.Quaternion(), builtin = o.type === 'personaje';
    for (const [b, node] of bones) {
      if (builtin) node.quaternion.identity();
      (node.userData.base ??= new THREE.Quaternion()).copy(node.quaternion);
      const x = num(o, boneKey(b, 'x'), t), y = num(o, boneKey(b, 'y'), t), z = num(o, boneKey(b, 'z'), t);
      if (x || y || z) node.quaternion.multiply(q.setFromEuler(e.set(x * R, y * R, z * R)));
    }
  }

  /** Partículas deterministas: dependen solo del tiempo, así se puede rebobinar. */
  private particles(o: SceneObject, pts: THREE.Points, t: number) {
    const pa = pts.geometry.attributes.position as THREE.BufferAttribute, ca = pts.geometry.attributes.color as THREE.BufferAttribute;
    const pos = pa.array as Float32Array, col = ca.array as Float32Array, c0 = new THREE.Color(), c1 = new THREE.Color();
    const mat = pts.material as THREE.PointsMaterial, additive = num(o, 'blend', t) !== 1;
    const blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (mat.blending !== blending) { mat.blending = blending; mat.needsUpdate = true; }
    let c = 0;
    const i1 = Math.floor(t * 60), i0 = Math.max(0, Math.ceil((t - 8) * 60));
    for (let i = Math.max(i0, i1 - 6000); i <= i1 && c < MAXP; i++) {
      const b = i / 60, a = t - b, rate = Math.max(0, num(o, 'rate', b)), life = Math.max(0.1, num(o, 'life', b));
      if (a > life) continue;
      const per = rate / 60, cnt = Math.floor(per) + (hash(i * 7.1) < per - Math.floor(per) ? 1 : 0);
      for (let j = 0; j < cnt && c < MAXP; j++) {
        const sd = i * 13 + j, th = hash(sd + 1) * Math.PI * 2, ph = hash(sd + 2) * num(o, 'spread', b) * R;
        const sp = num(o, 'speed', b) * (0.6 + 0.8 * hash(sd + 3)), g = num(o, 'gravity', b), area = num(o, 'area', b);
        const ax = (hash(sd + 4) * 2 - 1) * area, az = (hash(sd + 5) * 2 - 1) * area;
        let y = num(o, 'py', b) + Math.cos(ph) * sp * a + 0.5 * g * a * a;
        if (y < 0.01) y = 0.01;
        pos[c * 3] = num(o, 'px', b) + ax + Math.sin(ph) * Math.cos(th) * sp * a;
        pos[c * 3 + 1] = y;
        pos[c * 3 + 2] = num(o, 'pz', b) + az + Math.sin(ph) * Math.sin(th) * sp * a;
        const u = a / life, f = 1 - u;
        c0.set(str(o, 'color', b)).lerp(c1.set(str(o, 'color2', b)), u);
        const k = additive ? f : 1;
        col[c * 4] = c0.r * k; col[c * 4 + 1] = c0.g * k; col[c * 4 + 2] = c0.b * k; col[c * 4 + 3] = additive ? f : Math.min(1, f * 1.5) * 0.85;
        c++;
      }
    }
    pts.geometry.setDrawRange(0, c);
    pa.needsUpdate = ca.needsUpdate = true;
    mat.size = num(o, 'size', t);
  }

  /** Líneas de velocidad estilo anime: se dibujan pegadas a la cámara que está grabando. */
  private updateLines(cam: THREE.Camera | null) {
    const p = store.project, t = this.curT;
    for (const o of p.objects) {
      if (o.type !== 'lineas') continue;
      const mesh = this.nodes.get(o.id)?.lines;
      if (!mesh) continue;
      const pc = cam as THREE.PerspectiveCamera | null;
      const inten = num(o, 'intensity', t);
      if (!pc || !pc.isPerspectiveCamera || inten <= 0) { mesh.visible = false; continue; }
      mesh.visible = true;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(str(o, 'color', t)); mat.opacity = Math.min(1, inten);
      const h = 2 * Math.tan((pc.fov * R) / 2), w = h * pc.aspect, half = Math.hypot(w, h) / 2;
      const count = Math.min(200, Math.max(1, Math.round(num(o, 'count', t)))), inner = num(o, 'inner', t);
      const seed = Math.floor(t * Math.max(1, num(o, 'speed', t)));
      const arr = (mesh.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < count; i++) {
        const sd = seed * 977 + i * 13, ang = hash(sd) * Math.PI * 2, wid = half * (0.004 + 0.012 * hash(sd + 1));
        const r0 = half * inner * (1 + 0.35 * hash(sd + 2)), r1 = half * 1.2;
        const cx = Math.cos(ang), cy = Math.sin(ang), nx = -cy, ny = cx;
        arr.set([cx * r0, cy * r0, -1, cx * r1 + nx * wid, cy * r1 + ny * wid, -1, cx * r1 - nx * wid, cy * r1 - ny * wid, -1], i * 9);
      }
      mesh.geometry.setDrawRange(0, count * 3);
      mesh.geometry.attributes.position.needsUpdate = true;
      pc.updateMatrixWorld();
      mesh.position.setFromMatrixPosition(pc.matrixWorld);
      mesh.quaternion.setFromRotationMatrix(pc.matrixWorld);
    }
  }

  // ---------- cinemática inversa ----------
  /** Cadena de dos huesos y su punta, para el IK activo. */
  private ikChain(): null | { o: SceneObject; names: [string, string]; nodes: [THREE.Object3D, THREE.Object3D]; tip: () => THREE.Vector3 } {
    const o = store.selected, ik = store.ik;
    const d = o ? this.nodes.get(o.id) : undefined;
    if (!o || !ik || !d?.bones) return null;
    if (o.type === 'personaje') {
      const limb = IK_LIMBS[ik];
      if (!limb) return null;
      const a = d.bones.get(limb.chain[0])!, b = d.bones.get(limb.chain[1])!;
      return { o, names: limb.chain, nodes: [a, b], tip: () => b.localToWorld(new THREE.Vector3(...limb.tip)) };
    }
    const eff = d.bones.get(ik);
    const bName = eff?.parent?.userData.bone as string | undefined, aName = eff?.parent?.parent?.userData.bone as string | undefined;
    if (!eff || !bName || !aName) return null;
    return { o, names: [aName, bName], nodes: [d.bones.get(aName)!, d.bones.get(bName)!], tip: () => eff.getWorldPosition(new THREE.Vector3()) };
  }

  /** ¿Se puede usar IK en este hueso de un modelo? (necesita dos huesos encima). */
  canIK(id: string, bone: string) {
    const b = this.nodes.get(id)?.bones?.get(bone);
    return !!(b?.parent?.userData.bone && b.parent.parent?.userData.bone);
  }

  // ---------- gizmo y selección ----------
  private updateGizmo() {
    const chain = this.ikChain();
    this.ikTarget.visible = !!chain && !store.viewCam;
    if (chain && !this.gizmoDragging) this.ikTarget.position.copy(chain.tip());
    if (this.gizmoDragging) return;
    const o = store.selected;
    const key = o && !store.viewCam ? `${o.id}|${store.bone}|${store.mode}|${store.ik}|${this.nodes.get(o.id)?.model ? 1 : 0}` : '';
    if (key === this.attachedTo) return;
    this.attachedTo = key;
    this.gizmo.detach();
    if (!key || !o) return;
    const d = this.nodes.get(o.id);
    if (!d) return;
    if (chain) { this.gizmo.attach(this.ikTarget); this.gizmo.setMode('translate'); return; }
    const bone = store.bone ? d.bones?.get(store.bone) : undefined;
    if (bone) { this.gizmo.attach(bone); this.gizmo.setMode('rotate'); return; }
    if (o.type === 'modelo' && store.bone) return; // el modelo aún carga
    this.gizmo.attach(d.root);
    this.gizmo.setMode(isMesh(o.type) || o.type === 'personaje' || o.type === 'modelo' ? store.mode : 'translate');
  }

  /** Rotación extra de un hueso respecto a su pose base, en grados. */
  private boneDelta(node: THREE.Object3D) {
    const base = (node.userData.base as THREE.Quaternion | undefined) ?? new THREE.Quaternion();
    const e = new THREE.Euler().setFromQuaternion(base.clone().invert().multiply(node.quaternion));
    return [r2(e.x / R), r2(e.y / R), r2(e.z / R)] as const;
  }

  private onGizmo() {
    const o = store.selected, n = this.gizmo.object;
    if (!o || !n) return;
    const p = store.project, t = store.time, ak = store.autoKey, deg = (x: number) => r2(x / R);
    const set = (k: string, v: number) => setProp(p, o, k, v, t, ak);
    const writeBone = (name: string, node: THREE.Object3D) => {
      const [x, y, z] = this.boneDelta(node);
      set(boneKey(name, 'x'), x); set(boneKey(name, 'y'), y); set(boneKey(name, 'z'), z);
    };
    const chain = this.ikChain();
    if (chain && n === this.ikTarget) {
      solveIK(chain.nodes, chain.tip, this.ikTarget.position.clone());
      writeBone(chain.names[0], chain.nodes[0]);
      writeBone(chain.names[1], chain.nodes[1]);
    } else if (store.bone && n.userData.bone === store.bone) {
      writeBone(store.bone, n);
    } else if (this.gizmo.getMode() === 'rotate') {
      set('rx', deg(n.rotation.x)); set('ry', deg(n.rotation.y)); set('rz', deg(n.rotation.z));
    } else if (this.gizmo.getMode() === 'scale') {
      set('sx', r2(n.scale.x)); set('sy', r2(n.scale.y)); set('sz', r2(n.scale.z));
    } else {
      set('px', r2(n.position.x)); set('py', r2(n.position.y)); set('pz', r2(n.position.z));
    }
    store.emit();
  }

  private bindPicking() {
    const el = this.renderer.domElement, ray = new THREE.Raycaster();
    let down: [number, number] | null = null;
    el.addEventListener('pointerdown', (e) => { down = this.gizmo.axis ? null : [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', (e) => {
      if (!down || store.viewCam || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.edCam);
      const hit = ray.intersectObjects(this.scene.children, true)
        .find((h) => (h.object as THREE.Mesh).isMesh && h.object.userData.oid && h.object.visible && h.object !== this.ground);
      if (hit) {
        const id = hit.object.userData.oid as string;
        const builtinBone = store.obj(id)?.type === 'personaje' ? (hit.object.userData.bone as string | undefined) ?? null : null;
        store.select(id, builtinBone);
        if (store.tab === 'obj') store.set('tab', 'prop');
      } else store.select(null);
    });
  }

  focusSelected() {
    const d = store.sel ? this.nodes.get(store.sel) : undefined;
    if (!d) return;
    const p = new THREE.Vector3();
    d.root.getWorldPosition(p);
    if (d.model || d.bones) p.y += 0.9;
    const off = this.edCam.position.clone().sub(this.orbit.target);
    this.orbit.target.copy(p);
    this.edCam.position.copy(p).add(off.setLength(Math.min(off.length(), 6)));
  }

  /** Datos de la vista del editor, para copiarla a una cámara. */
  editorView() {
    const p = this.edCam.position, t = this.orbit.target;
    return { px: r2(p.x), py: r2(p.y), pz: r2(p.z), tx: r2(t.x), ty: r2(t.y), tz: r2(t.z), fov: this.edCam.fov };
  }

  // ---------- render ----------
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h || this.exporting) return;
    const ratio = Math.min(2, devicePixelRatio) * this.quality;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, ratio);
    this.edCam.aspect = w / h;
    this.edCam.updateProjectionMatrix();
  }

  private renderCam(p: Project, t: number) {
    return this.nodes.get(cameraAt(p, t) ?? '')?.root as THREE.PerspectiveCamera | undefined;
  }

  /** Dibuja con contorno anime o normal. */
  private outlineFor(p: Project): OutlineEffect | null {
    if (p.style !== 'anime' || p.outline <= 0) return null;
    const key = `${p.outline}|${p.outlineColor}`;
    if (!this.outline || key !== this.outlineKey) {
      const c = new THREE.Color(p.outlineColor);
      this.outline = new OutlineEffect(this.renderer, { defaultThickness: p.outline, defaultColor: [c.r, c.g, c.b], defaultAlpha: 1 });
      this.outlineKey = key;
    }
    return this.outline;
  }

  /** Distancia de enfoque: la del campo «Foco» de la cámara o, si es 0, la distancia a su objetivo. */
  private focusFor(cam: THREE.PerspectiveCamera, t: number) {
    if (cam === this.edCam) return this.edCam.position.distanceTo(this.orbit.target);
    const o = store.obj(cam.userData.oid as string);
    const f = o ? num(o, 'focus', t) : 0;
    if (f > 0) return f;
    return o ? cam.position.distanceTo(new THREE.Vector3(num(o, 'tx', t), num(o, 'ty', t), num(o, 'tz', t))) : 5;
  }

  /** Dibuja con el acabado (posprocesado), con contorno anime o normal. */
  private draw(cam: THREE.Camera, t = this.curT, noPost = false) {
    const p = store.project;
    this.updateLines(cam === this.edCam ? null : cam);
    const outline = this.outlineFor(p);
    if (p.post?.on && !noPost && (cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
      if (!this.post) {
        this.post = new PostFX(this.renderer, this.scene, cam as THREE.PerspectiveCamera);
        const size = this.renderer.getSize(new THREE.Vector2());
        this.post.setSize(size.x, size.y, this.renderer.getPixelRatio());
      }
      if (Math.abs(t - this.lastDrawT) > 0.25) this.post.resetTrail();
      this.lastDrawT = t;
      this.post.render(cam as THREE.PerspectiveCamera, p.post, outline, this.focusFor(cam as THREE.PerspectiveCamera, t), Math.floor(t * 24) / 24);
      return;
    }
    this.lastDrawT = t;
    if (outline) outline.render(this.scene, cam);
    else this.renderer.render(this.scene, cam);
  }

  private frame = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const p = store.project;
    this.raf = requestAnimationFrame(this.frame);
    if (this.exporting?.kind === 'offline') return; // la exportación dibuja por su cuenta
    this.syncStructure(p);

    if (this.exporting) {
      const e = this.exporting, t = Math.min((now - e.start) / 1000, p.duration);
      store.setTime(t, false);
      this.apply(p, t, true);
      const cam = this.renderCam(p, t);
      if (cam) { cam.aspect = e.w / e.h; cam.updateProjectionMatrix(); this.draw(cam); }
      e.onProgress(t / p.duration);
      if (now - e.start > p.duration * 1000 + 150 && e.rec.state === 'recording') e.rec.stop();
      return;
    }

    // Calidad automática: si el dispositivo no llega a ~30 fps varias veces seguidas, baja la resolución del editor.
    if (dt > 1 / 28) this.slowFrames++; else this.slowFrames = Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 45 && this.quality > 0.5) { this.quality = Math.max(0.5, this.quality - 0.25); this.slowFrames = 0; this.resize(); }
    store.tick(dt);
    this.apply(p, store.time, store.viewCam);
    this.updateGhosts(store.onion && !store.viewCam && !store.playing);
    this.updateGizmo();
    this.orbit.update();
    const cam = store.viewCam ? this.renderCam(p, store.time) : undefined;
    if (cam) {
      cam.aspect = this.host.clientWidth / Math.max(1, this.host.clientHeight);
      cam.updateProjectionMatrix();
      this.draw(cam);
    } else this.draw(this.edCam);
  };

  // ---------- exportar video ----------
  static canExport() {
    return typeof VideoEncoder !== 'undefined' ||
      (typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function');
  }

  private beginExport(w: number, h: number) {
    this.updateGhosts(false);
    store.playing = false;
    store.emit();
    this.gizmo.detach(); this.attachedTo = ''; this.ikTarget.visible = false;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, 1);
    this.post?.resetTrail();
  }
  private endExport() {
    this.exporting = null;
    this.resize();
  }

  /** Exporta el video: fotograma a fotograma con WebCodecs (MP4 exacto) o, si no hay, grabando en tiempo real. */
  async exportVideo(onProgress: (f: number) => void): Promise<ExportResult> {
    const [w, h] = videoSize(store.project.fmt, store.project.res);
    const codec = await this.pickCodec(w, h);
    if (codec) {
      try { return await this.exportOffline(codec, w, h, onProgress); } catch (e) { console.warn('WebCodecs falló, se usa grabación en tiempo real', e); this.endExport(); }
    }
    return this.exportRealtime(w, h, onProgress);
  }

  private async pickCodec(w: number, h: number): Promise<string | null> {
    if (typeof VideoEncoder === 'undefined') return null;
    for (const codec of ['avc1.640034', 'avc1.4d0034', 'avc1.42003e', 'avc1.640028', 'avc1.42001f']) {
      try {
        const r = await VideoEncoder.isConfigSupported({ codec, width: w, height: h, bitrate: 8e6, framerate: store.project.fps });
        if (r.supported) return codec;
      } catch { /* siguiente */ }
    }
    return null;
  }

  private async exportOffline(codec: string, w: number, h: number, onProgress: (f: number) => void): Promise<ExportResult> {
    const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
    const p = store.project, fps = p.fps, frames = Math.max(1, Math.round(p.duration * fps)), prevT = store.time;
    // Audio: se mezcla aparte y se codifica en AAC (u Opus si el navegador no tiene AAC).
    const mix = p.audio ? await renderMix(p, 48000).catch(() => null) : null;
    let aCodec: null | { enc: string; mux: 'aac' | 'opus' } = null;
    if (mix && typeof AudioEncoder !== 'undefined') {
      for (const c of [{ enc: 'mp4a.40.2', mux: 'aac' as const }, { enc: 'opus', mux: 'opus' as const }]) {
        try {
          const r = await AudioEncoder.isConfigSupported({ codec: c.enc, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
          if (r.supported) { aCodec = c; break; }
        } catch { /* siguiente */ }
      }
    }
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target, fastStart: 'in-memory',
      video: { codec: 'avc', width: w, height: h, frameRate: fps },
      ...(aCodec ? { audio: { codec: aCodec.mux, numberOfChannels: 2, sampleRate: 48000 } } : {}),
    });
    let failure: unknown = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e; } });
    enc.configure({ codec, width: w, height: h, bitrate: 8e6, framerate: fps });
    this.exporting = { kind: 'offline' };
    this.beginExport(w, h);
    // Los modelos que aún cargan se esperan un momento antes de empezar.
    for (let i = 0; i < 50 && [...this.nodes.values()].some((d) => d.root.children.some((c) => (c as THREE.Mesh).isMesh && ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).wireframe && !d.loadError)); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    for (let i = 0; i < frames; i++) {
      if (failure) throw failure;
      const t = i / fps;
      store.setTime(t, false);
      this.apply(p, t, true);
      const cam = this.renderCam(p, t);
      if (cam) { cam.aspect = w / h; cam.updateProjectionMatrix(); this.draw(cam); }
      const vf = new VideoFrame(this.renderer.domElement, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: i % (fps * 2) === 0 });
      vf.close();
      while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 5));
      if (i % 2 === 0) { onProgress(i / frames); await new Promise((r) => setTimeout(r, 0)); }
    }
    await enc.flush();
    enc.close();
    if (failure) throw failure;
    if (mix && aCodec) {
      const aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failure = e; } });
      aenc.configure({ codec: aCodec.enc, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
      const L = mix.getChannelData(0), Rr = mix.numberOfChannels > 1 ? mix.getChannelData(1) : L, step = 4800;
      for (let i = 0; i < mix.length; i += step) {
        const n = Math.min(step, mix.length - i), data = new Float32Array(n * 2);
        data.set(L.subarray(i, i + n), 0); data.set(Rr.subarray(i, i + n), n);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / 48000) * 1e6), data });
        aenc.encode(ad);
        ad.close();
      }
      await aenc.flush();
      aenc.close();
      if (failure) throw failure;
    }
    muxer.finalize();
    this.endExport();
    store.setTime(prevT);
    onProgress(1);
    return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
  }

  /** Secuencia de imágenes PNG (opcionalmente con fondo transparente) dentro de un .zip. */
  async exportPNGs(onProgress: (f: number) => void, transparent: boolean): Promise<Blob> {
    const p = store.project, [w, h] = videoSize(p.fmt, p.res), fps = p.fps, frames = Math.max(1, Math.round(p.duration * fps)), prevT = store.time;
    this.exporting = { kind: 'offline' };
    this.beginExport(w, h);
    const chunks: Uint8Array[] = [];
    let finished: () => void = () => {};
    const done = new Promise<void>((r) => { finished = r; });
    const zip = new Zip((err, data, final) => { if (err) throw err; chunks.push(data); if (final) finished(); });
    try {
      for (let i = 0; i < frames; i++) {
        const t = i / fps;
        store.setTime(t, false);
        this.apply(p, t, true);
        const cam = this.renderCam(p, t);
        if (!cam) break;
        cam.aspect = w / h; cam.updateProjectionMatrix();
        if (transparent) { this.scene.background = null; this.ground.visible = false; this.grid.visible = false; this.renderer.setClearColor(0x000000, 0); }
        this.draw(cam, t, transparent);
        const png = await new Promise<Blob | null>((r) => this.renderer.domElement.toBlob(r, 'image/png'));
        if (png) {
          const f = new ZipPassThrough(`fotograma_${String(i + 1).padStart(4, '0')}.png`);
          zip.add(f);
          f.push(new Uint8Array(await png.arrayBuffer()), true);
        }
        onProgress((i + 1) / frames);
      }
    } finally {
      this.ground.visible = true;
      this.renderer.setClearColor(0x000000, 1);
      zip.end();
      this.endExport();
      store.setTime(prevT);
    }
    await done;
    return new Blob(chunks as BlobPart[], { type: 'application/zip' });
  }

  /** Escena animada en un archivo .glb (para Blender, Unity, Godot…). */
  async exportGLB(onProgress: (f: number) => void): Promise<Blob> {
    const p = store.project, fps = p.fps, frames = Math.max(1, Math.round(p.duration * fps)), prevT = store.time;
    const items = p.objects
      .filter((o) => o.type !== 'particulas' && o.type !== 'lineas')
      .map((o) => ({ o, d: this.nodes.get(o.id)! }))
      .filter((x) => x.d);
    type Track = { node: THREE.Object3D; prop: 'position' | 'quaternion' | 'scale'; values: number[] };
    const tracks: Track[] = [];
    for (const { d } of items) {
      for (const prop of ['position', 'quaternion', 'scale'] as const) tracks.push({ node: d.root, prop, values: [] });
      for (const b of d.bones?.values() ?? []) tracks.push({ node: b, prop: 'quaternion', values: [] });
    }
    const times: number[] = [];
    this.updateGhosts(false);
    for (let i = 0; i <= frames; i++) {
      const t = Math.min(p.duration, i / fps);
      this.apply(p, t, true);
      times.push(t);
      for (const tr of tracks) tr.values.push(...(tr.node[tr.prop] as THREE.Vector3 | THREE.Quaternion).toArray());
      if (i % 10 === 0) { onProgress(i / frames * 0.6); await new Promise((r) => setTimeout(r, 0)); }
    }
    const kf = tracks.map((tr) => tr.prop === 'quaternion'
      ? new THREE.QuaternionKeyframeTrack(`${tr.node.uuid}.quaternion`, times, tr.values)
      : new THREE.VectorKeyframeTrack(`${tr.node.uuid}.${tr.prop}`, times, tr.values));
    const clip = new THREE.AnimationClip('Animacion', p.duration, kf);
    // Se juntan los objetos bajo un grupo (sin ayudas visuales) solo mientras se exporta.
    const group = new THREE.Group();
    group.name = 'Escena';
    for (const h of this.helpers) h.visible = false;
    for (const { o, d } of items) { d.root.name = o.name; group.add(d.root); }
    try {
      const out = await new GLTFExporter().parseAsync(group, { binary: true, animations: [clip], onlyVisible: true });
      onProgress(1);
      return new Blob([out as ArrayBuffer], { type: 'model/gltf-binary' });
    } finally {
      for (const { d } of items) this.scene.add(d.root);
      store.setTime(prevT);
    }
  }

  private async exportRealtime(w: number, h: number, onProgress: (f: number) => void): Promise<ExportResult> {
    const p = store.project;
    setExportingAudio(true);
    const sound = p.audio ? await startExportSource(p.audio).catch(() => null) : null;
    const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    const stream = this.renderer.domElement.captureStream(p.fps);
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8e6 } : {});
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    this.beginExport(w, h);
    return new Promise((resolve) => {
      rec.onstop = () => {
        sound?.stop();
        setExportingAudio(false);
        this.endExport();
        const type = (mime || 'video/webm').split(';')[0];
        resolve({ blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' });
      };
      this.exporting = { kind: 'realtime', rec, w, h, start: performance.now(), onProgress };
      rec.start(250);
      if (sound) sound.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    });
  }
}
