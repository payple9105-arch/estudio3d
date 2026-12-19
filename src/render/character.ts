// Construye el modelo 3D del personaje creado en la app a partir de su diseño.
// Todo se genera con figuras (sin archivos): cuerpo, cara dibujada, pelo, ropa y accesorios.
// Usa el mismo esqueleto de 13 huesos que el resto de la app, así funcionan animaciones, captura e IK.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BONES } from '../engine/objects';
import { charLayout, type CharDesign, type EyeStyle } from '../engine/character';

export type MatFn = (color: THREE.ColorRepresentation, o?: { roughness?: number; metal?: number; side?: THREE.Side; basic?: boolean }) => THREE.Material;

export interface FaceRig { set(boca: number, parpadeo: number, sonrisa: number): void; texture: THREE.CanvasTexture }
export interface CharRig {
  bones: Map<string, THREE.Object3D>;
  /** Material de la ropa de arriba (color animable "color") y de la piel (color animable "skin"). */
  mTop: THREE.Material; mSkin: THREE.Material;
  face: FaceRig | null;
  /** Largo de brazo y pierna (para la punta del IK). */
  armTip: number; legTip: number;
}

const NO_OUTLINE = { visible: false };

// ---------- utilidades de geometría ----------
/** Tubo que se afina de r0 a r1 a lo largo de una curva (pelo, cuernos, colas). */
function taperTube(pts: THREE.Vector3[], r0: number, r1: number, flat = 1, radial = 7, segs = 18): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, c = curve.getPointAt(u), r = r0 + (r1 - r0) * Math.pow(u, 0.9);
    const N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2, cx = Math.cos(a) * r, cy = Math.sin(a) * r * flat;
      pos.push(c.x + N.x * cx + B.x * cy, c.y + N.y * cx + B.y * cy, c.z + N.z * cx + B.z * cy);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + ((j + 1) % radial), c2 = a + radial, d2 = b + radial;
    idx.push(a, c2, b, b, c2, d2);
  }
  // punta cerrada
  const tip = curve.getPointAt(1), ti = pos.length / 3;
  pos.push(tip.x, tip.y, tip.z);
  for (let j = 0; j < radial; j++) idx.push(segs * radial + j, ti, segs * radial + ((j + 1) % radial));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Deforma una esfera para que parezca cabeza: barbilla más fina y cráneo un poco más ancho. */
function headShape(g: THREE.BufferGeometry, r: number, style: CharDesign['style']) {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const taper = style === 'realista' ? 0.2 : style === 'chibi' ? 0.2 : 0.27;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ny = y / r;
    if (ny < 0) {
      const k = Math.pow(-ny, 1.6);
      x *= 1 - taper * k;
      z = z * (1 - 0.12 * k) + (z > 0 ? 0.05 * r * k : 0);
      if (style !== 'chibi') y *= 1 + 0.04 * k;
    } else {
      x *= style === 'realista' ? 0.97 : 1.03;
    }
    if (style === 'realista') { y *= 1.08; x *= 0.95; }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

/** Punto en la superficie de la cabeza: a = ángulo desde el frente (positivo = lado izquierdo del personaje), th = ángulo desde arriba. */
function onHead(a: number, th: number, rad: number, cy: number) {
  return new THREE.Vector3(Math.sin(th) * Math.sin(a) * rad, cy + Math.cos(th) * rad, Math.sin(th) * Math.cos(a) * rad);
}

// ---------- cara dibujada ----------
const FACE_PHI = 2.2, FACE_TH0 = 0.3 * Math.PI, FACE_TH = 0.52 * Math.PI;
const FW = 512, FH = Math.round((FW * FACE_TH) / FACE_PHI);

function makeFace(d: CharDesign): FaceRig {
  const cv = document.createElement('canvas');
  cv.width = FW; cv.height = FH;
  const ctx = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // a: ángulo horizontal (rad, + = izquierda del personaje = derecha de quien mira); th en grados desde arriba.
  const X = (a: number) => ((a + FACE_PHI / 2) / FACE_PHI) * FW;
  const Y = (thDeg: number) => (((thDeg * Math.PI) / 180 - FACE_TH0) / FACE_TH) * FH;
  const pxr = FW / FACE_PHI; // píxeles por radián
  const real = d.style === 'realista', chibi = d.style === 'chibi';
  const eyeTh = real ? 91 : chibi ? 98 : 96, eyeA = real ? 0.3 : chibi ? 0.37 : 0.36;
  const browTh = eyeTh - (real ? 13 : 17), mouthTh = real ? 122 : chibi ? 122 : 126;
  const dark = '#1d1716';
  let last = '';

  const eye = (side: number, blink: number) => {
    const cx = X(side * eyeA), cy = Y(eyeTh), s = d.eyeSize * (real ? 0.62 : chibi ? 1.15 : 1);
    let w = 0.27 * pxr * s, h = 0.33 * pxr * s;
    const style: EyeStyle = d.eyes;
    if (style === 'redondos') { w *= 1.05; h *= 0.95; }
    if (style === 'afilados') { h *= 0.62; w *= 1.1; }
    if (style === 'serios') { h *= 0.7; }
    if (style === 'realistas') { h *= 0.55; w *= 1.15; }
    const closed = style === 'felices' || blink > 0.82;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (closed) {
      ctx.strokeStyle = dark; ctx.lineWidth = Math.max(3, w * 0.16);
      ctx.beginPath();
      if (style === 'felices' && blink <= 0.82) { ctx.moveTo(cx - w * 0.6, cy + h * 0.1); ctx.quadraticCurveTo(cx, cy - h * 0.55, cx + w * 0.6, cy + h * 0.1); }
      else { ctx.moveTo(cx - w * 0.6, cy); ctx.quadraticCurveTo(cx, cy + h * 0.22, cx + w * 0.6, cy); }
      ctx.stroke();
      return;
    }
    const open = Math.max(0.12, 1 - blink);
    const hh = h * open;
    const tilt = style === 'afilados' ? side * -0.18 : 0;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(tilt);
    // blanco del ojo
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.55, hh * 0.52, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.55, hh * 0.52, 0, 0, Math.PI * 2); ctx.clip();
    // iris con degradado
    const ir = real ? w * 0.3 : w * 0.42, iy = real ? 0 : h * 0.04;
    const g = ctx.createLinearGradient(0, iy - h * 0.45, 0, iy + h * 0.45);
    const base = new THREE.Color(d.eyeColor);
    g.addColorStop(0, '#' + base.clone().multiplyScalar(0.35).getHexString());
    g.addColorStop(0.55, d.eyeColor);
    g.addColorStop(1, '#' + base.clone().lerp(new THREE.Color('#ffffff'), 0.35).getHexString());
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, iy, ir, real ? ir : h * 0.44, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0d0b0b';
    ctx.beginPath(); ctx.ellipse(0, iy, ir * 0.45, (real ? ir : h * 0.44) * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    // brillos
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.ellipse(-ir * 0.35, iy - h * 0.16, ir * 0.28, ir * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    if (!real) { ctx.beginPath(); ctx.arc(ir * 0.35, iy + h * 0.18, ir * 0.13, 0, Math.PI * 2); ctx.fill(); }
    // párpado superior (sombra)
    if (style === 'serios') { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-w, -hh, w * 2, hh * 0.45); }
    ctx.restore();
    // línea de pestañas
    ctx.strokeStyle = dark; ctx.lineWidth = real ? 3 : Math.max(4, w * 0.13);
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.58, hh * 0.56, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    if (!real) {
      // rabito exterior de las pestañas
      ctx.beginPath(); ctx.moveTo(side * w * 0.55, -hh * 0.12); ctx.lineTo(side * w * 0.72, -hh * 0.34); ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.5, hh * 0.52, 0, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    ctx.restore();
  };

  const brow = (side: number) => {
    if (d.brows === 'ninguna') return;
    const cx = X(side * eyeA), cy = Y(browTh) - (d.eyes === 'grandes' && !real ? 4 : 0);
    const w = 0.15 * pxr * d.eyeSize;
    ctx.strokeStyle = '#' + new THREE.Color(d.hairColor).multiplyScalar(0.7).getHexString();
    ctx.lineCap = 'round';
    ctx.lineWidth = d.brows === 'gruesas' ? 9 : d.brows === 'finas' ? 3 : 5;
    const inner = side * -w * 0.5, outer = side * w * 0.55;
    const dy = d.brows === 'enojadas' ? 10 : 0;
    ctx.beginPath();
    ctx.moveTo(cx + inner, cy + dy);
    ctx.quadraticCurveTo(cx, cy - (d.brows === 'enojadas' ? 0 : 6), cx + outer, cy + (d.brows === 'enojadas' ? -4 : 2));
    ctx.stroke();
  };

  const draw = (boca: number, blink: number, smile: number) => {
    ctx.clearRect(0, 0, FW, FH);
    if (d.blush) {
      ctx.fillStyle = 'rgba(255,110,120,0.32)';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(X(s * (eyeA + 0.06)), Y(eyeTh + 13), 24, 11, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    if (d.freckles) {
      ctx.fillStyle = 'rgba(140,80,50,0.55)';
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(X(s * (0.18 + (i % 3) * 0.07)), Y(eyeTh + 10 + Math.floor(i / 3) * 4), 2.2, 0, Math.PI * 2); ctx.fill(); }
    }
    eye(-1, blink); eye(1, blink);
    brow(-1); brow(1);
    // nariz
    ctx.strokeStyle = 'rgba(120,60,50,0.45)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    if (real) { ctx.moveTo(X(0.02), Y(eyeTh + 10)); ctx.lineTo(X(0.04), Y(eyeTh + 20)); ctx.lineTo(X(-0.02), Y(eyeTh + 21)); }
    else { ctx.moveTo(X(0.0), Y(eyeTh + 13)); ctx.lineTo(X(-0.012), Y(eyeTh + 15)); }
    ctx.stroke();
    // boca
    const mx = X(0), my = Y(mouthTh), mw = (real ? 0.17 : 0.13) * pxr * (1 + 0.25 * smile);
    const curve = (d.mouth === 'sonrisa' ? 0.5 : d.mouth === 'seria' ? -0.05 : 0.18) + smile * 0.6;
    if (boca > 0.08) {
      const oh = mw * (0.25 + boca * 0.9);
      ctx.fillStyle = '#6b1f24';
      ctx.beginPath();
      ctx.moveTo(mx - mw * 0.55, my);
      ctx.quadraticCurveTo(mx, my + curve * mw * 0.35 - 2, mx + mw * 0.55, my);
      ctx.quadraticCurveTo(mx, my + oh, mx - mw * 0.55, my);
      ctx.fill();
      ctx.fillStyle = '#d9606a';
      ctx.beginPath(); ctx.ellipse(mx, my + oh * 0.62, mw * 0.22, oh * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = dark; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(mx - mw * 0.55, my); ctx.quadraticCurveTo(mx, my + oh, mx + mw * 0.55, my); ctx.stroke();
    } else {
      ctx.strokeStyle = dark; ctx.lineWidth = real ? 3 : 3.5;
      ctx.beginPath(); ctx.moveTo(mx - mw * 0.5, my - curve * 6); ctx.quadraticCurveTo(mx, my + curve * 14, mx + mw * 0.5, my - curve * 6); ctx.stroke();
    }
    if (d.mouth === 'colmillo') {
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = dark; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(mx + mw * 0.18, my + 1); ctx.lineTo(mx + mw * 0.3, my + 1); ctx.lineTo(mx + mw * 0.24, my + 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (d.scar) {
      ctx.strokeStyle = 'rgba(150,55,55,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(X(-eyeA - 0.02), Y(browTh - 6)); ctx.lineTo(X(-eyeA + 0.06), Y(eyeTh + 14)); ctx.stroke();
    }
    tex.needsUpdate = true;
  };

  return {
    texture: tex,
    set(boca, parpadeo, sonrisa) {
      const key = [boca, parpadeo, sonrisa].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 20)).join(',');
      if (key === last) return;
      last = key;
      draw(Math.min(1, Math.max(0, boca)), Math.min(1, Math.max(0, parpadeo)), Math.min(1, Math.max(-1, sonrisa)));
    },
  };
}

// ---------- modelo completo ----------
export function buildCharacterModel(root: THREE.Object3D, d: CharDesign, skin: string, top: string, mat: MatFn, withFace = true): CharRig {
  const L = charLayout(d), { P, T, headR: r } = L;
  const G = P.girth;
  const mSkin = mat(skin, { roughness: 0.7 }), mTop = mat(top, { roughness: 0.65 });
  const mTop2 = mat(d.topColor2, { roughness: 0.65 }), mBot = mat(d.bottomColor, { roughness: 0.75 });
  const mShoe = mat(d.shoesColor, { roughness: 0.5 }), mHair = mat(d.hairColor, { roughness: 0.45 });
  const mAcc = mat(d.accColor, { roughness: 0.4 }), mDark = mat('#1d1f25', { roughness: 0.6 });
  const mMetal = mat('#a9afb9', { roughness: 0.3, metal: 0.8 }), mWhite = mat('#f4f4f4', { roughness: 0.6 });
  const mArmor = mat(top, { roughness: 0.3, metal: 0.7 });

  const body = new THREE.Group();
  body.scale.setScalar(P.height);
  root.add(body);
  const bones = new Map<string, THREE.Object3D>();
  for (const [b, parent] of BONES) {
    const g = new THREE.Group();
    g.position.set(...L.pos[b]);
    g.userData.bone = b;
    (parent ? bones.get(parent)! : body).add(g);
    bones.set(b, g);
  }
  const add = (b: string, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const s = new THREE.Mesh(geo, m);
    s.position.set(x, y, z);
    s.castShadow = shadow; s.receiveShadow = true;
    s.userData.bone = b;
    bones.get(b)!.add(s);
    return s;
  };
  const capsule = (rad: number, len: number) => new THREE.CapsuleGeometry(rad, Math.max(0.001, len), 5, 14).translate(0, -len / 2, 0);
  const lathe = (pts: [number, number][], depth = 0.66) => {
    const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(0.001, x), y)), 24);
    g.scale(1, 1, depth);
    return g;
  };
  const tube = (rTop: number, rBot: number, h: number, y: number) => new THREE.CylinderGeometry(rTop, rBot, h, 18, 1, true).translate(0, y, 0);

  // ---- tronco ----
  const top_ = d.top, bare = top_ === 'sin';
  const torsoMat = bare ? mSkin : top_ === 'armadura' ? mArmor : mTop;
  const waist = 0.105 * G * (d.body === 'fem' ? 0.92 : 1), chest = 0.15 * G * P.shoulders, hip = 0.135 * G * P.hips;
  add('cadera', lathe([[0.02, -0.11], [hip * 0.8, -0.1], [hip, -0.03], [hip * 0.97, 0.03], [waist * 1.02, 0.08]]), mBot);
  add('columna', lathe([[waist * 1.02, -0.02], [waist, 0.05 * T], [waist * 1.03, 0.12 * T], [chest * 0.85, 0.21 * T]]), torsoMat);
  add('pecho', lathe([[chest * 0.85, 0.005], [chest, 0.09 * T], [chest * 1.02, 0.17 * T], [chest * 0.82, 0.24 * T], [0.06, 0.285 * T], [0.02, 0.29 * T]], 0.64), torsoMat);
  if (d.body === 'fem') for (const s of [-1, 1]) add('pecho', new THREE.SphereGeometry(0.048 * G * T, 16, 12).scale(1, 0.85, 0.7), torsoMat, s * 0.052 * P.shoulders * T, 0.135 * T, chest * 0.42);
  add('cuello', new THREE.CylinderGeometry(0.038 * G, 0.042 * G, 0.11, 14), mSkin, 0, 0.03, 0);

  // ---- ropa de arriba: detalles ----
  const front = (rr: number) => rr * 0.64;
  if (top_ === 'chaqueta') {
    add('pecho', new THREE.BoxGeometry(0.075, 0.25 * T, 0.02), mTop2, 0, 0.12 * T, front(chest) + 0.002);
    add('columna', new THREE.BoxGeometry(0.07, 0.2 * T, 0.02), mTop2, 0, 0.1 * T, front(waist * 1.03) + 0.006);
    for (const s of [-1, 1]) add('pecho', new THREE.BoxGeometry(0.035, 0.13 * T, 0.018).rotateZ(s * 0.35), mTop, s * 0.05, 0.2 * T, front(chest * 0.9) + 0.012);
  }
  if (top_ === 'sudadera') {
    add('pecho', new THREE.SphereGeometry(0.12 * G, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6).scale(1.15, 0.8, 0.9).rotateX(-0.9), mTop, 0, 0.26 * T, -0.07);
    add('columna', new THREE.BoxGeometry(0.1 * G, 0.045, 0.012), mTop2, 0, 0.05 * T, front(waist) + 0.004);
    for (const s of [-1, 1]) add('pecho', new THREE.CylinderGeometry(0.005, 0.005, 0.11), mWhite, s * 0.03, 0.18 * T, front(chest) + 0.01);
  }
  if (top_ === 'kimono') {
    for (const s of [-1, 1]) add('pecho', new THREE.BoxGeometry(0.04, 0.27 * T, 0.008).rotateZ(s * -0.42), mTop2, s * 0.045, 0.13 * T, front(chest) - 0.002);
    add('columna', new THREE.CylinderGeometry(waist * 1.08, waist * 1.08, 0.08, 24).scale(1, 1, 0.7), mTop2, 0, 0.04 * T, 0);
  }
  if (top_ === 'uniforme') {
    add('pecho', new THREE.BoxGeometry(chest * 1.5, 0.01, 0.13).rotateX(0.35), mTop2, 0, 0.245 * T, -0.05);
    for (const s of [-1, 1]) add('pecho', new THREE.BoxGeometry(0.03, 0.16 * T, 0.012).rotateZ(s * -0.5), mTop2, s * 0.05, 0.19 * T, front(chest) + 0.006);
    add('pecho', new THREE.OctahedronGeometry(0.022).scale(1.6, 0.8, 0.5), mTop2, 0, 0.15 * T, front(chest) + 0.012);
  }
  if (top_ === 'armadura') {
    for (const s of [-1, 1]) add('pecho', new THREE.SphereGeometry(0.085 * G, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mArmor, s * 0.19 * P.shoulders, 0.22 * T, 0);
    add('columna', new THREE.CylinderGeometry(waist * 1.1, waist * 1.1, 0.05, 24).scale(1, 1, 0.7), mDark, 0, 0, 0);
  }

  // ---- brazos ----
  const sleeve = ({ camiseta: 'corta', tirantes: 'no', manga_larga: 'larga', sudadera: 'larga', chaqueta: 'larga', kimono: 'ancha', uniforme: 'larga', armadura: 'larga', sin: 'no' } as const)[top_];
  for (const s of ['I', 'D']) {
    const ua = 'brazo' + s, fa = 'antebrazo' + s;
    const rU = 0.049 * G, rF = 0.042 * G;
    add(ua, new THREE.SphereGeometry(rU * 1.22, 16, 12), sleeve === 'no' ? mSkin : top_ === 'armadura' ? mArmor : mTop, 0, -0.01, 0);
    add(ua, capsule(rU, L.upper), sleeve === 'larga' || sleeve === 'ancha' ? (top_ === 'armadura' ? mArmor : mTop) : mSkin);
    if (sleeve === 'corta') add(ua, tube(rU * 1.25, rU * 1.3, L.upper * 0.55, -L.upper * 0.22), mTop).material.side = THREE.DoubleSide;
    add(fa, capsule(rF, L.fore), sleeve === 'larga' ? mTop : mSkin);
    if (sleeve === 'ancha') add(fa, tube(rF * 1.4, rF * 3.4, L.fore * 0.9, -L.fore * 0.45), mTop).material.side = THREE.DoubleSide;
    const gloves = d.acc.includes('guantes');
    add(fa, new THREE.SphereGeometry(0.04 * G, 14, 10).scale(0.85, 1.15, 0.6), gloves ? mAcc : mSkin, 0, -L.fore - 0.035, 0);
    if (gloves) add(fa, tube(rF * 1.25, rF * 1.25, 0.05, -L.fore + 0.01), mAcc);
  }

  // ---- piernas y parte de abajo ----
  const bot = d.bottom;
  for (const s of ['I', 'D']) {
    const th = 'muslo' + s, sh = 'pierna' + s;
    const rT = 0.074 * G * (d.body === 'fem' ? 1.04 : 1), rS = 0.054 * G;
    const pants = bot === 'pantalon' || bot === 'hakama';
    add(th, capsule(rT, L.thigh), pants ? mBot : mSkin);
    add(sh, capsule(rS, L.shin), bot === 'pantalon' ? mBot : mSkin);
    if (bot === 'short') add(th, tube(rT * 1.18, rT * 1.22, L.thigh * 0.45, -L.thigh * 0.18), mBot);
    if (bot === 'hakama') {
      const m = (mBot as THREE.MeshStandardMaterial).clone(); m.side = THREE.DoubleSide;
      add(th, tube(rT * 1.5, rT * 2.1, L.thigh * 1.02, -L.thigh * 0.5), m);
      add(sh, tube(rT * 2.1, rT * 2.6, L.shin * 0.95, -L.shin * 0.47), m);
    }
    // calzado
    const footY = -L.shin - 0.04;
    if (d.shoes === 'descalzo' || d.shoes === 'sandalias') {
      add(sh, new THREE.CapsuleGeometry(0.036, 0.1, 4, 10).rotateX(Math.PI / 2).scale(1, 0.75, 1), mSkin, 0, footY + 0.008, 0.045);
      if (d.shoes === 'sandalias') add(sh, new THREE.BoxGeometry(0.085, 0.015, 0.2), mShoe, 0, footY - 0.022, 0.045);
    } else {
      add(sh, new THREE.CapsuleGeometry(0.043, 0.11, 4, 12).rotateX(Math.PI / 2).scale(1, 0.78, 1), mShoe, 0, footY + 0.005, 0.045);
      if (d.shoes === 'tenis') add(sh, new THREE.BoxGeometry(0.09, 0.018, 0.2), mWhite, 0, footY - 0.026, 0.045);
      if (d.shoes === 'botas') add(sh, capsule(rS * 1.2, L.shin * 0.45), mShoe, 0, -L.shin * 0.55, 0);
    }
  }
  if (bot === 'falda' || bot === 'falda_larga') {
    const len = bot === 'falda' ? L.thigh * 0.62 : L.thigh + L.shin * 0.7;
    const m = (mBot as THREE.MeshStandardMaterial).clone(); m.side = THREE.DoubleSide;
    add('cadera', new THREE.CylinderGeometry(hip * 1.05, hip * 1.05 + len * (bot === 'falda' ? 0.42 : 0.26), len, 24, 1, true).scale(1, 1, 0.8), m, 0, -0.02 - len / 2, 0);
  }

  // ---- cabeza ----
  const cy = r * 0.92;
  const headG = headShape(new THREE.SphereGeometry(r, 40, 28), r, d.style);
  add('cabeza', headG, mSkin, 0, cy, 0);
  let face: FaceRig | null = null;
  if (withFace) {
    face = makeFace(d);
    const fg = headShape(new THREE.SphereGeometry(r * 1.012, 40, 24, Math.PI / 2 - FACE_PHI / 2, FACE_PHI, FACE_TH0, FACE_TH), r * 1.012, d.style);
    const fm = mat('#ffffff', { roughness: 0.8 }) as THREE.MeshStandardMaterial;
    fm.map = face.texture; fm.transparent = true; fm.alphaTest = 0.05; fm.depthWrite = false; fm.needsUpdate = true;
    fm.userData.outlineParameters = NO_OUTLINE;
    const fmesh = add('cabeza', fg, fm, 0, cy, 0, false);
    fmesh.renderOrder = 1;
    face.set(0, 0, 0);
  }
  // orejas
  for (const s of [-1, 1]) {
    if (d.elfEars) add('cabeza', new THREE.ConeGeometry(0.22 * r, 0.75 * r, 8).scale(1, 1, 0.4).rotateZ(-s * 1.15), mSkin, s * 1.05 * r, cy + 0.05 * r, -0.05 * r);
    else add('cabeza', new THREE.SphereGeometry(0.2 * r, 12, 10).scale(0.45, 1, 0.75), mSkin, s * 0.97 * r, cy - 0.08 * r, -0.04 * r);
  }
  if (d.style === 'realista') add('cabeza', new THREE.ConeGeometry(0.1 * r, 0.25 * r, 8).rotateX(Math.PI / 2 + 0.3), mSkin, 0, cy - 0.18 * r, 0.98 * r);

  // ---- pelo ----
  const H = d.hairLength;
  const hair = (geo: THREE.BufferGeometry) => add('cabeza', geo, mHair, 0, 0, 0);
  const strand = (a: number, th0: number, th1: number, rad0: number, rad1: number, thick: number) =>
    hair(taperTube([onHead(a, th0, r * rad0, cy), onHead(a * 1.04, (th0 + th1) / 2, r * (rad0 + 0.1), cy), onHead(a * 1.08, th1, r * rad1, cy)], thick * r, 0.015 * r, 0.6));
  const cap = (thMax = 0.45) => hair(headShape(new THREE.SphereGeometry(r * 1.06, 32, 16, 0, Math.PI * 2, 0, Math.PI * thMax), r * 1.06, d.style).translate(0, cy, 0));
  const back = (thMax = 0.78) => hair(headShape(new THREE.SphereGeometry(r * 1.055, 32, 18, Math.PI * 0.88, Math.PI * 1.24, 0.3 * Math.PI, (thMax - 0.3) * Math.PI), r * 1.055, d.style).translate(0, cy, 0));
  const bangs = (len: number, count = 7, spread = 1.1) => {
    for (let i = 0; i < count; i++) {
      const a = -spread / 2 + (spread * i) / (count - 1);
      strand(a, 0.12 * Math.PI, (0.38 + len * (i % 2 ? 0.85 : 1) * 0.1) * Math.PI, 1.04, 1.08, 0.16);
    }
  };
  const sideLocks = (len: number) => { for (const s of [-1, 1]) for (const k of [0, 0.18]) hair(taperTube([onHead(s * (1.05 + k), 0.25 * Math.PI, r * 1.05, cy), onHead(s * (1.15 + k), 0.55 * Math.PI, r * 1.12, cy), onHead(s * (1.2 + k), (0.62 + 0.2 * len) * Math.PI, r * 1.1, cy)], 0.17 * r, 0.02 * r, 0.6)); };
  const spikes = (list: [number, number][], len: number, rad = 0.22) => {
    for (const [a, th] of list) {
      const p = onHead(a, th, r * 0.95, cy), dir = p.clone().sub(new THREE.Vector3(0, cy, 0)).normalize().add(new THREE.Vector3(0, 0.25, -0.15)).normalize();
      const g = new THREE.ConeGeometry(rad * r, len * r, 5).translate(0, (len * r) / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      g.translate(p.x, p.y, p.z);
      hair(g);
    }
  };
  const hs = d.hair;
  if (hs !== 'calvo' && hs !== 'afro' && hs !== 'mohicano') { cap(); back(hs === 'corto' || hs === 'puntiagudo' ? 0.7 : 0.8); }
  if (hs === 'corto') { bangs(0.5, 6, 1.0); spikes([[2.6, 0.55 * Math.PI], [-2.6, 0.55 * Math.PI], [Math.PI, 0.5 * Math.PI]], 0.35 * H, 0.2); }
  if (hs === 'puntiagudo') {
    bangs(0.9, 7, 1.2);
    const list: [number, number][] = [];
    for (const [th, n, a0, a1] of [[0.12, 5, -Math.PI, Math.PI], [0.3, 7, 0.9, 2 * Math.PI - 0.9], [0.48, 6, 1.4, 2 * Math.PI - 1.4], [0.62, 4, 2.0, 2 * Math.PI - 2.0]] as [number, number, number, number][])
      for (let i = 0; i < n; i++) list.push([a0 + ((a1 - a0) * (i + 0.5)) / n, th * Math.PI]);
    spikes(list, 0.75 * H, 0.24);
  }
  if (hs === 'flequillo') { bangs(1.6, 9, 1.4); sideLocks(0.6 * H); }
  if (hs === 'bob') {
    bangs(1.3, 8, 1.3);
    const m = (mHair as THREE.MeshStandardMaterial).clone(); m.side = THREE.DoubleSide;
    add('cabeza', new THREE.CylinderGeometry(r * 1.07, r * 1.2, r * 0.95 * H, 28, 1, true, Math.PI * 0.4, Math.PI * 1.2), m, 0, cy - r * 0.35 * H, -0.02 * r);
  }
  if (hs === 'largo' || hs === 'coleta' || hs === 'dos_coletas' || hs === 'mono') bangs(1.1, 7, 1.25);
  if (hs === 'largo') {
    sideLocks(1.2 * H);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const x = (-0.8 + (1.6 * i) / (n - 1)) * r;
      hair(taperTube([new THREE.Vector3(x * 0.9, cy + 0.3 * r, -0.92 * r), new THREE.Vector3(x * 1.15, cy - 0.6 * r, -1.12 * r), new THREE.Vector3(x * 1.1, cy - (1.4 + 1.3 * H) * r, -1.08 * r), new THREE.Vector3(x * 0.95, cy - (1.9 + 2.2 * H) * r, -0.95 * r)], 0.24 * r, 0.03 * r, 0.55));
    }
  }
  if (hs === 'coleta') {
    hair(new THREE.SphereGeometry(0.2 * r, 12, 10).translate(0, cy + 0.45 * r, -0.95 * r));
    hair(taperTube([new THREE.Vector3(0, cy + 0.45 * r, -1.0 * r), new THREE.Vector3(0, cy + 0.3 * r, -1.5 * r), new THREE.Vector3(0, cy - 1.0 * H * r, -1.5 * r), new THREE.Vector3(0.05 * r, cy - 2.2 * H * r, -1.2 * r)], 0.3 * r, 0.04 * r, 0.8));
  }
  if (hs === 'dos_coletas') {
    for (const s of [-1, 1]) {
      hair(new THREE.SphereGeometry(0.18 * r, 12, 10).translate(s * 0.98 * r, cy + 0.4 * r, -0.2 * r));
      hair(taperTube([new THREE.Vector3(s * 1.0 * r, cy + 0.4 * r, -0.22 * r), new THREE.Vector3(s * 1.45 * r, cy + 0.25 * r, -0.35 * r), new THREE.Vector3(s * 1.6 * r, cy - 1.0 * H * r, -0.35 * r), new THREE.Vector3(s * 1.45 * r, cy - 2.1 * H * r, -0.2 * r)], 0.27 * r, 0.04 * r, 0.8));
    }
  }
  if (hs === 'mono') hair(new THREE.SphereGeometry(0.45 * r, 16, 12).translate(0, cy + 0.82 * r, -0.55 * r));
  if (hs === 'afro') {
    const g = new THREE.IcosahedronGeometry(1.42 * r, 3);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + 0.05 * Math.sin(v.x * 60) * Math.sin(v.y * 55) * Math.sin(v.z * 50)); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
    hair(g.translate(0, cy + 0.28 * r, -0.22 * r));
  }
  if (hs === 'mohicano') {
    const list: [number, number][] = [];
    for (let i = 0; i < 9; i++) { const th = -0.12 + i * 0.1; list.push(th < 0 ? [Math.PI, -th * Math.PI] : [0, th * Math.PI]); }
    spikes(list.map(([a, th]) => [a, Math.abs(th)] as [number, number]), 0.7 * H, 0.2);
  }
  if (d.ahoge && hs !== 'calvo') hair(taperTube([new THREE.Vector3(0, cy + 1.02 * r, 0.05 * r), new THREE.Vector3(0.05 * r, cy + 1.45 * r, 0.15 * r), new THREE.Vector3(0.28 * r, cy + 1.6 * r, 0.45 * r)], 0.07 * r, 0.01 * r, 0.6));

  // ---- accesorios ----
  const acc = new Set(d.acc);
  const horn = (pts: THREE.Vector3[], r0: number) => add('cabeza', taperTube(pts, r0 * r, 0.012 * r, 1, 9, 22), mAcc);
  if (acc.has('cuernos')) for (const s of [-1, 1]) horn([new THREE.Vector3(s * 0.42 * r, cy + 0.72 * r, 0.42 * r), new THREE.Vector3(s * 0.68 * r, cy + 1.3 * r, 0.38 * r), new THREE.Vector3(s * 0.8 * r, cy + 1.85 * r, 0.12 * r)], 0.15);
  if (acc.has('cuernos_curvos')) for (const s of [-1, 1]) horn([new THREE.Vector3(s * 0.62 * r, cy + 0.65 * r, 0.15 * r), new THREE.Vector3(s * 1.25 * r, cy + 0.95 * r, -0.15 * r), new THREE.Vector3(s * 1.4 * r, cy + 0.4 * r, -0.45 * r), new THREE.Vector3(s * 1.18 * r, cy + 0.02 * r, -0.12 * r)], 0.17);
  if (acc.has('gafas')) {
    const eyeTh = (d.style === 'realista' ? 91 : 95) * Math.PI / 180, ea = d.style === 'realista' ? 0.27 : 0.33;
    for (const s of [-1, 1]) {
      const p = onHead(s * ea, eyeTh, r * 1.1, cy);
      add('cabeza', new THREE.TorusGeometry(0.2 * r, 0.022 * r, 8, 24).rotateY(s * ea), mDark, p.x, p.y, p.z);
    }
    const c = onHead(0, eyeTh, r * 1.12, cy);
    add('cabeza', new THREE.CylinderGeometry(0.015 * r, 0.015 * r, 0.22 * r).rotateZ(Math.PI / 2), mDark, c.x, c.y, c.z);
  }
  if (acc.has('gorra')) {
    add('cabeza', new THREE.SphereGeometry(r * 1.12, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.42), mAcc, 0, cy + 0.04 * r, 0);
    add('cabeza', new THREE.CylinderGeometry(r * 1.6, r * 1.6, 0.04 * r, 28, 1, false, -0.85, 1.7), mAcc, 0, cy + 0.45 * r, 0.05 * r);
  }
  if (acc.has('sombrero')) {
    add('cabeza', new THREE.CylinderGeometry(r * 0.88, r * 1.05, r * 0.9, 28), mAcc, 0, cy + 0.85 * r, -0.03 * r);
    add('cabeza', new THREE.CylinderGeometry(r * 1.9, r * 1.9, 0.05 * r, 32), mAcc, 0, cy + 0.42 * r, -0.03 * r);
    add('cabeza', new THREE.CylinderGeometry(r * 1.06, r * 1.06, 0.16 * r, 28), mDark, 0, cy + 0.5 * r, -0.03 * r);
  }
  if (acc.has('cinta')) {
    add('cabeza', new THREE.TorusGeometry(r * 1.0, 0.07 * r, 8, 32).rotateX(Math.PI / 2 - 0.12), mAcc, 0, cy + 0.38 * r, 0);
    for (const s of [-1, 1]) add('cabeza', taperTube([new THREE.Vector3(s * 0.1 * r, cy + 0.28 * r, -1.0 * r), new THREE.Vector3(s * 0.25 * r, cy, -1.35 * r), new THREE.Vector3(s * 0.35 * r, cy - 0.6 * r, -1.5 * r)], 0.07 * r, 0.05 * r, 0.25), mAcc);
  }
  if (acc.has('aureola')) {
    const m = mat(d.accColor === DEFAULT_ACC ? '#ffd84a' : d.accColor, { basic: true });
    m.userData.outlineParameters = NO_OUTLINE;
    add('cabeza', new THREE.TorusGeometry(r * 0.7, 0.05 * r, 8, 36).rotateX(Math.PI / 2), m, 0, cy + 1.5 * r, -0.1 * r, false);
  }
  if (acc.has('orejas_gato')) for (const s of [-1, 1]) {
    add('cabeza', new THREE.ConeGeometry(0.3 * r, 0.55 * r, 4).scale(1, 1, 0.5).rotateZ(-s * 0.35), mHair, s * 0.58 * r, cy + 0.92 * r, -0.05 * r);
    add('cabeza', new THREE.ConeGeometry(0.17 * r, 0.33 * r, 4).scale(1, 1, 0.3).rotateZ(-s * 0.35), mat('#ff9fb3'), s * 0.57 * r, cy + 0.9 * r, 0.04 * r);
  }
  if (acc.has('mascara')) {
    add('cabeza', headShape(new THREE.SphereGeometry(r * 1.035, 32, 14, Math.PI / 2 - 1.3, 2.6, 0.56 * Math.PI, 0.3 * Math.PI), r * 1.035, d.style), mAcc, 0, cy, 0);
  }
  if (acc.has('bufanda')) {
    add('cuello', new THREE.TorusGeometry(0.06 * G, 0.035, 10, 24).rotateX(Math.PI / 2), mAcc, 0, 0.0, 0);
    add('pecho', new THREE.BoxGeometry(0.07, 0.22, 0.03).rotateZ(0.15), mAcc, 0.06, 0.15 * T, front(chest) + 0.02);
  }
  if (acc.has('capa')) {
    const m = (mAcc as THREE.MeshStandardMaterial).clone(); m.side = THREE.DoubleSide;
    const len = L.hipY * 0.85 + 0.2 * T;
    add('pecho', new THREE.CylinderGeometry(chest * 1.05, chest * 2.3, len, 24, 1, true, Math.PI * 0.55, Math.PI * 0.9).scale(1, 1, 0.75), m, 0, 0.24 * T - len / 2, -0.02);
  }
  if (acc.has('cola')) add('cadera', taperTube([new THREE.Vector3(0, -0.04, -hip * 0.62), new THREE.Vector3(0, -0.22, -0.3), new THREE.Vector3(0.08, -0.12, -0.5), new THREE.Vector3(0.12, 0.12, -0.56)], 0.032 * G, 0.014, 1, 8, 24), mHair);
  if (acc.has('cadenas')) {
    const links: THREE.BufferGeometry[] = [];
    const chain = (curve: THREE.Curve<THREE.Vector3>, n: number) => {
      for (let i = 0; i < n; i++) {
        const u = i / n, p = curve.getPointAt(u), tg = curve.getTangentAt(u);
        const g = new THREE.TorusGeometry(0.014, 0.0045, 6, 10).scale(1.4, 1, 1);
        g.rotateY(i % 2 ? Math.PI / 2 : 0);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), tg));
        g.translate(p.x, p.y, p.z);
        links.push(g);
      }
    };
    const fz = front(chest) + 0.012;
    chain(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.15 * P.shoulders, 0.22 * T, fz * 0.6), new THREE.Vector3(-0.02, 0.13 * T, fz), new THREE.Vector3(0.12, 0.02 * T, fz * 0.9)]), 16);
    add('pecho', mergeGeometries(links), mMetal);
    for (const s of ['I', 'D']) {
      links.length = 0;
      const R = 0.046 * G;
      chain(new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.cos((i / 12) * Math.PI * 2) * R, 0, Math.sin((i / 12) * Math.PI * 2) * R)), true), 12);
      add('antebrazo' + s, mergeGeometries(links), mMetal, 0, -L.fore + 0.03, 0);
    }
  }

  return { bones, mTop, mSkin, face, armTip: L.fore + 0.05, legTip: L.shin + 0.04 };
}

const DEFAULT_ACC = '#c9ccd3';
