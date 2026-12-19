import type { ObjectType, SceneObject, Value } from './types';
import { $t } from '../i18n';

export const MESH_TYPES: ObjectType[] = ['cubo', 'esfera', 'cilindro', 'cono', 'toro', 'plano'];
export const isMesh = (t: ObjectType) => MESH_TYPES.includes(t);

export const TYPE_LABELS: Record<ObjectType, string> = {
  cubo: $t('Cubo'), esfera: $t('Esfera'), cilindro: $t('Cilindro'), cono: $t('Cono'), toro: $t('Toro'), plano: $t('Plano'),
  personaje: $t('Personaje'), modelo: $t('Modelo importado'), sol: $t('Luz sol'), puntual: $t('Luz puntual'), foco: $t('Foco'),
  camara: $t('Cámara'), particulas: $t('Partículas'), lineas: $t('Líneas de velocidad'),
};

/** Huesos del personaje: [nombre, padre, posición relativa al padre]. */
export const BONES: [string, string | null, [number, number, number]][] = [
  ['cadera', null, [0, 0.95, 0]],
  ['columna', 'cadera', [0, 0.08, 0]],
  ['pecho', 'columna', [0, 0.22, 0]],
  ['cuello', 'pecho', [0, 0.3, 0]],
  ['cabeza', 'cuello', [0, 0.08, 0]],
  ['brazoI', 'pecho', [0.25, 0.24, 0]],
  ['antebrazoI', 'brazoI', [0, -0.3, 0]],
  ['brazoD', 'pecho', [-0.25, 0.24, 0]],
  ['antebrazoD', 'brazoD', [0, -0.3, 0]],
  ['musloI', 'cadera', [0.11, -0.03, 0]],
  ['piernaI', 'musloI', [0, -0.44, 0]],
  ['musloD', 'cadera', [-0.11, -0.03, 0]],
  ['piernaD', 'musloD', [0, -0.44, 0]],
];

export const BONE_LABELS: Record<string, string> = {
  cadera: $t('Cadera'), columna: $t('Columna'), pecho: $t('Pecho'), cuello: $t('Cuello'), cabeza: $t('Cabeza'),
  brazoI: $t('Brazo izq.'), antebrazoI: $t('Antebrazo izq.'), brazoD: $t('Brazo der.'), antebrazoD: $t('Antebrazo der.'),
  musloI: $t('Muslo izq.'), piernaI: $t('Pierna izq.'), musloD: $t('Muslo der.'), piernaD: $t('Pierna der.'),
};

/** n: número libre · r: rotación en grados · s: deslizador · c: color · o: lista de opciones */
export type FieldKind = 'n' | 'r' | 's' | 'c' | 'o';
export interface Field {
  key: string; label: string; kind: FieldKind; min?: number; max?: number; step?: number;
  options?: [number, string][];
  /** Ajuste fijo (no se anima con claves). */
  fixed?: boolean;
}
export type FieldGroup = { title: string; fields: Field[] };

const f = (key: string, label: string, kind: FieldKind, min?: number, max?: number, step?: number): Field =>
  ({ key, label, kind, min, max, step });

const POS = [f('px', $t('Pos X'), 'n'), f('py', $t('Pos Y'), 'n'), f('pz', $t('Pos Z'), 'n')];
const ROT = [f('rx', $t('Rot X'), 'r'), f('ry', $t('Rot Y'), 'r'), f('rz', $t('Rot Z'), 'r')];
const SCA = [f('sx', $t('Esc X'), 's', 0.05, 4, 0.01), f('sy', $t('Esc Y'), 's', 0.05, 4, 0.01), f('sz', $t('Esc Z'), 's', 0.05, 4, 0.01)];
const TGT = [f('tx', $t('Obj X'), 'n'), f('ty', $t('Obj Y'), 'n'), f('tz', $t('Obj Z'), 'n')];
const fixed = (x: Field, options?: [number, string][]): Field => ({ ...x, fixed: true, options });
export const PHYSICS_FIELDS: Field[] = [
  fixed(f('fisica', $t('Cuerpo'), 'o'), [[0, $t('Sin física')], [1, $t('Dinámico (cae y choca)')], [2, $t('Estático (obstáculo)')]]),
  fixed(f('masa', $t('Masa (kg)'), 's', 0.1, 20, 0.1)),
  fixed(f('rebote', $t('Rebote'), 's', 0, 1, 0.01)),
  fixed(f('friccion', $t('Fricción'), 's', 0, 1, 0.01)),
  fixed(f('vx', $t('Impulso X'), 'n')), fixed(f('vy', $t('Impulso Y'), 'n')), fixed(f('vz', $t('Impulso Z'), 'n')),
];
export const FACE_FIELDS: Field[] = [f('boca', $t('Boca'), 's', 0, 1, 0.01), f('parpadeo', $t('Parpadeo'), 's', 0, 1, 0.01), f('sonrisa', $t('Sonrisa'), 's', -1, 1, 0.01)];

export function schema(type: ObjectType): FieldGroup[] {
  const g = (title: string, fields: Field[]) => ({ title, fields });
  if (isMesh(type)) return [g($t('Posición'), POS), g($t('Rotación'), ROT), g($t('Escala (estirar y aplastar)'), SCA),
    g($t('Material'), [f('color', $t('Color'), 'c'), f('opacity', $t('Opacidad'), 's', 0, 1, 0.01), f('metal', $t('Metal'), 's', 0, 1, 0.01), f('rough', $t('Rugosidad'), 's', 0, 1, 0.01)]),
    g($t('Física (se aplica con «Simular física» en Escena)'), PHYSICS_FIELDS)];
  switch (type) {
    case 'personaje': return [g($t('Posición'), POS), g($t('Rotación'), ROT), g($t('Escala'), SCA), g($t('Cara'), FACE_FIELDS), g($t('Colores'), [f('color', $t('Ropa'), 'c'), f('skin', $t('Piel'), 'c')])];
    case 'modelo': return [g($t('Posición'), POS), g($t('Rotación'), ROT), g($t('Escala'), SCA), g($t('Animación incluida'), [f('clipSpeed', $t('Velocidad'), 's', 0, 3, 0.05), f('clipOffset', $t('Desfase (s)'), 'n')])];
    case 'sol': return [g($t('Posición'), POS), g($t('Luz'), [f('color', $t('Color'), 'c'), f('intensity', $t('Intensidad'), 's', 0, 5, 0.05)])];
    case 'puntual': return [g($t('Posición'), POS), g($t('Luz'), [f('color', $t('Color'), 'c'), f('intensity', $t('Intensidad'), 's', 0, 10, 0.1), f('distance', $t('Alcance'), 's', 0, 40, 0.5)])];
    case 'foco': return [g($t('Posición'), POS), g($t('Apunta a'), TGT), g($t('Luz'), [f('color', $t('Color'), 'c'), f('intensity', $t('Intensidad'), 's', 0, 10, 0.1), f('angle', $t('Apertura'), 's', 5, 80, 1)])];
    case 'camara': return [g($t('Posición'), POS), g($t('Mira a'), TGT), g($t('Lente y movimiento'), [f('fov', $t('Lente (FOV)'), 's', 10, 120, 1), f('roll', $t('Giro'), 'r'), f('shake', $t('Temblor'), 's', 0, 1, 0.01), f('focus', $t('Foco (m, 0 = objetivo)'), 's', 0, 30, 0.1)])];
    case 'particulas': return [g($t('Posición del emisor'), POS), g($t('Emisión'), [f('rate', 'Cantidad/s', 's', 0, 200, 1), f('speed', $t('Velocidad'), 's', 0, 10, 0.1), f('life', $t('Vida (s)'), 's', 0.2, 5, 0.1), f('gravity', $t('Gravedad'), 's', -10, 10, 0.1), f('spread', $t('Dispersión'), 's', 0, 180, 1), f('area', $t('Área'), 's', 0, 10, 0.1), f('size', $t('Tamaño'), 's', 0.02, 1.5, 0.01), f('color', $t('Color inicial'), 'c'), f('color2', $t('Color final'), 'c')]),
      g($t('Mezcla'), [fixed(f('blend', $t('Tipo'), 'o'), [[0, $t('Brillo (fuego, magia)')], [1, $t('Normal (humo, nieve)')]])])];
    case 'lineas': return [g($t('Líneas de velocidad (se ven por la cámara)'), [f('intensity', $t('Intensidad'), 's', 0, 1, 0.01), f('count', $t('Cantidad'), 's', 10, 200, 1), f('inner', $t('Centro libre'), 's', 0, 0.9, 0.01), f('speed', 'Parpadeo/s', 's', 1, 30, 1), f('color', $t('Color'), 'c')])];
    default: return [];
  }
}

const LABELS: Record<string, string> = {};
for (const t of Object.keys(TYPE_LABELS) as ObjectType[]) for (const gr of schema(t)) for (const fl of gr.fields) LABELS[fl.key] = fl.label;

export const boneKey = (bone: string, axis: 'x' | 'y' | 'z') => `b.${bone}.${axis}`;

/** Separa 'b.<hueso>.<eje>'; el nombre del hueso puede tener puntos o dos puntos. */
export function parseBoneKey(k: string): { bone: string; axis: 'x' | 'y' | 'z' } | null {
  if (!k.startsWith('b.')) return null;
  const i = k.lastIndexOf('.');
  const axis = k.slice(i + 1);
  if (i <= 2 || !['x', 'y', 'z'].includes(axis)) return null;
  return { bone: k.slice(2, i), axis: axis as 'x' | 'y' | 'z' };
}

/** Nombre legible de un hueso (quita prefijos como 'mixamorig:'). */
export const boneLabel = (b: string) => BONE_LABELS[b] ?? b.replace(/^.*[:|]/, '');

export const morphKey = (name: string) => `m.${name}`;
export const isMorphKey = (k: string) => k.startsWith('m.');

export function keyLabel(k: string): string {
  if (isMorphKey(k)) return `Cara: ${k.slice(2).replace(/^.*[:|]/, '')}`;
  const pb = parseBoneKey(k);
  if (pb) return `${boneLabel(pb.bone)} ${pb.axis.toUpperCase()}`;
  return LABELS[k] ?? k;
}

/** Huesos animables de un objeto. */
export function bonesOf(o: SceneObject): string[] {
  if (o.type === 'personaje') return BONES.map(([b]) => b);
  if (o.type === 'modelo') return o.bones ?? [];
  return [];
}

/** Todas las propiedades animables de un objeto. */
export function allKeys(o: SceneObject): string[] {
  const ks = schema(o.type).flatMap((g) => g.fields.filter((x) => !x.fixed).map((x) => x.key));
  for (const b of bonesOf(o)) for (const a of ['x', 'y', 'z'] as const) ks.push(boneKey(b, a));
  for (const m of o.morphs ?? []) ks.push(morphKey(m));
  return ks;
}

export function defaults(type: ObjectType): Record<string, Value> {
  const base = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  if (isMesh(type)) return { ...base, py: type === 'plano' ? 0.01 : type === 'toro' ? 0.6 : 0.5, color: '#e8573f', opacity: 1, metal: 0.1, rough: 0.5, fisica: 0, masa: 1, rebote: 0.4, friccion: 0.5, vx: 0, vy: 0, vz: 0 };
  switch (type) {
    case 'personaje': return { ...base, color: '#3f6fd1', skin: '#f0c5a0', boca: 0, parpadeo: 0, sonrisa: 0 };
    case 'modelo': return { ...base, clip: '', clipSpeed: 1, clipOffset: 0 };
    case 'sol': return { px: 4, py: 8, pz: 5, color: '#ffffff', intensity: 1.3 };
    case 'puntual': return { px: 0, py: 2, pz: 1, color: '#ffb36b', intensity: 2, distance: 10 };
    case 'foco': return { px: 3, py: 5, pz: 2, tx: 0, ty: 0, tz: 0, color: '#ffffff', intensity: 3, angle: 30 };
    case 'camara': return { px: 6, py: 3, pz: 8, tx: 0, ty: 1, tz: 0, fov: 45, roll: 0, shake: 0, focus: 0 };
    case 'particulas': return { px: 0, py: 0.1, pz: 0, rate: 40, speed: 2.5, life: 1.6, gravity: -3, spread: 30, area: 0, size: 0.12, color: '#ffd27a', color2: '#ffd27a', blend: 0 };
    case 'lineas': return { px: 0, py: 2.5, pz: 0, intensity: 0.8, count: 80, inner: 0.45, speed: 12, color: '#ffffff' };
    default: return base;
  }
}

let counter = 0;
export const uid = () => 'o' + Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 5);

export function makeObject(type: ObjectType, name?: string, props: Record<string, Value> = {}): SceneObject {
  return { id: uid(), type, name: name ?? TYPE_LABELS[type], props: { ...defaults(type), ...props }, tracks: {} };
}
