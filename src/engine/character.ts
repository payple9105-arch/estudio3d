// Diseño del personaje creado en la app: proporciones, cara, pelo, ropa y accesorios.
// Son datos puros (JSON) que se guardan dentro del objeto; el visor construye el modelo 3D a partir de ellos.
import { $t } from '../i18n';

export type CharStyle = 'anime' | 'chibi' | 'realista';
export type BodyType = 'masc' | 'fem' | 'neutro';
export type EyeStyle = 'grandes' | 'redondos' | 'afilados' | 'felices' | 'serios' | 'realistas';
export type BrowStyle = 'normal' | 'gruesas' | 'enojadas' | 'finas' | 'ninguna';
export type MouthStyle = 'normal' | 'sonrisa' | 'colmillo' | 'seria';
export type HairStyle = 'calvo' | 'corto' | 'puntiagudo' | 'flequillo' | 'bob' | 'largo' | 'coleta' | 'dos_coletas' | 'mono' | 'afro' | 'mohicano';
export type TopStyle = 'camiseta' | 'tirantes' | 'manga_larga' | 'sudadera' | 'chaqueta' | 'kimono' | 'uniforme' | 'armadura' | 'sin';
export type BottomStyle = 'pantalon' | 'short' | 'falda' | 'falda_larga' | 'hakama';
export type ShoeStyle = 'tenis' | 'botas' | 'sandalias' | 'descalzo';
export type Accessory = 'cuernos' | 'cuernos_curvos' | 'gafas' | 'gorra' | 'sombrero' | 'bufanda' | 'cadenas' | 'capa' | 'orejas_gato' | 'cola' | 'aureola' | 'mascara' | 'cinta' | 'guantes';

export interface CharDesign {
  v: 1;
  style: CharStyle;
  body: BodyType;
  /** Proporciones: 1 = normal. */
  height: number; build: number; shoulders: number; hips: number; legs: number; head: number;
  eyes: EyeStyle; eyeSize: number; eyeColor: string;
  brows: BrowStyle; mouth: MouthStyle; blush: boolean; elfEars: boolean; freckles: boolean; scar: boolean;
  hair: HairStyle; hairColor: string; hairLength: number; ahoge: boolean;
  top: TopStyle; topColor2: string;
  bottom: BottomStyle; bottomColor: string;
  shoes: ShoeStyle; shoesColor: string;
  acc: Accessory[]; accColor: string;
}

export const DEFAULT_DESIGN: CharDesign = {
  v: 1, style: 'anime', body: 'neutro',
  height: 1, build: 1, shoulders: 1, hips: 1, legs: 1, head: 1,
  eyes: 'grandes', eyeSize: 1, eyeColor: '#3a7bd5',
  brows: 'normal', mouth: 'normal', blush: false, elfEars: false, freckles: false, scar: false,
  hair: 'puntiagudo', hairColor: '#2b2420', hairLength: 1, ahoge: false,
  top: 'chaqueta', topColor2: '#f2f2f2',
  bottom: 'pantalon', bottomColor: '#23262e',
  shoes: 'tenis', shoesColor: '#f4f4f4',
  acc: [], accColor: '#c9ccd3',
};

/** Completa un diseño guardado (o ninguno) con los valores por defecto. */
export function normalizeDesign(d?: Partial<CharDesign> | null): CharDesign {
  const out = { ...DEFAULT_DESIGN, ...(d ?? {}) } as CharDesign;
  out.acc = Array.isArray(out.acc) ? out.acc.filter((a) => a in ACC_LABELS) : [];
  return out;
}

/** Proporciones finales según estilo y ajustes. */
export function proportions(d: CharDesign) {
  const st = d.style === 'chibi' ? { head: 1.9, leg: 0.62, torso: 0.78, arm: 0.72, girth: 1.08 }
    : d.style === 'realista' ? { head: 0.86, leg: 1.04, torso: 1.02, arm: 1.02, girth: 1 }
    : { head: 1.25, leg: 1.0, torso: 0.96, arm: 1, girth: 0.96 };
  const fem = d.body === 'fem', masc = d.body === 'masc';
  return {
    head: st.head * d.head,
    leg: st.leg * d.legs,
    torso: st.torso,
    arm: st.arm,
    girth: st.girth * d.build,
    shoulders: d.shoulders * (masc ? 1.1 : fem ? 0.9 : 1),
    hips: d.hips * (fem ? 1.14 : masc ? 0.96 : 1),
    chest: fem ? 1 : 0,
    height: d.height,
  };
}

// ---------- nombres para la interfaz ----------
export const STYLE_LABELS: Record<CharStyle, string> = { anime: $t('Anime'), chibi: $t('Chibi'), realista: $t('Realista') };
export const BODY_LABELS: Record<BodyType, string> = { masc: $t('Masculino'), fem: $t('Femenino'), neutro: $t('Neutro') };
export const EYE_LABELS: Record<EyeStyle, string> = { grandes: $t('Grandes anime'), redondos: $t('Redondos'), afilados: $t('Afilados'), felices: $t('Felices (cerrados)'), serios: $t('Serios'), realistas: $t('Realistas') };
export const BROW_LABELS: Record<BrowStyle, string> = { normal: $t('Normales'), gruesas: $t('Gruesas'), enojadas: $t('Enojadas'), finas: $t('Finas'), ninguna: $t('Sin cejas') };
export const MOUTH_LABELS: Record<MouthStyle, string> = { normal: $t('Normal'), sonrisa: $t('Sonriente'), colmillo: $t('Con colmillo'), seria: $t('Seria') };
export const HAIR_LABELS: Record<HairStyle, string> = {
  calvo: $t('Calvo'), corto: $t('Corto'), puntiagudo: $t('Puntiagudo'), flequillo: $t('Con flequillo'), bob: $t('Melena corta'),
  largo: $t('Largo'), coleta: $t('Coleta'), dos_coletas: $t('Dos coletas'), mono: $t('Moño'), afro: $t('Afro'), mohicano: $t('Mohicano'),
};
export const TOP_LABELS: Record<TopStyle, string> = {
  camiseta: $t('Camiseta'), tirantes: $t('Sin mangas'), manga_larga: $t('Manga larga'), sudadera: $t('Sudadera con capucha'), chaqueta: $t('Chaqueta abierta'),
  kimono: $t('Kimono'), uniforme: $t('Uniforme escolar'), armadura: $t('Armadura'), sin: $t('Sin camisa'),
};
export const BOTTOM_LABELS: Record<BottomStyle, string> = { pantalon: $t('Pantalón'), short: $t('Short'), falda: $t('Falda'), falda_larga: $t('Falda larga'), hakama: $t('Hakama') };
export const SHOE_LABELS: Record<ShoeStyle, string> = { tenis: $t('Tenis'), botas: $t('Botas'), sandalias: $t('Sandalias'), descalzo: $t('Descalzo') };
export const ACC_LABELS: Record<Accessory, string> = {
  cuernos: $t('Cuernos'), cuernos_curvos: $t('Cuernos curvos'), gafas: $t('Gafas'), gorra: $t('Gorra'), sombrero: $t('Sombrero'),
  bufanda: $t('Bufanda'), cadenas: $t('Cadenas'), capa: $t('Capa'), orejas_gato: $t('Orejas de gato'), cola: $t('Cola'),
  aureola: $t('Aureola'), mascara: $t('Máscara'), cinta: $t('Cinta en la frente'), guantes: $t('Guantes'),
};

/** Paletas rápidas para elegir colores con un toque. */
export const SKIN_TONES = ['#ffe3cf', '#f6cfae', '#f0c5a0', '#e0a77e', '#c68a5d', '#9d6640', '#6f4428', '#4a2c19'];
export const HAIR_COLORS = ['#141210', '#2b2420', '#5a3a24', '#a0652f', '#e3c07a', '#f2ecdc', '#9aa1ad', '#d8392f', '#ff7eb6', '#7d5cff', '#2f8cff', '#2ec27e'];
export const EYE_COLORS = ['#3a2a1e', '#6b4226', '#3a7bd5', '#2ec27e', '#8a5cf6', '#e53935', '#f5b400', '#7b8794'];
export const CLOTH_COLORS = ['#f2f2f2', '#23262e', '#3f6fd1', '#d8392f', '#2ec27e', '#f5b400', '#8a5cf6', '#ff7eb6', '#6b4f3a', '#556b2f', '#1f3a5f', '#ff8a3d'];

// ---------- plantillas ----------
export interface CharTemplate { id: string; name: string; skin: string; color: string; design: Partial<CharDesign> }
export const TEMPLATES: CharTemplate[] = [
  { id: 'heroe', name: $t('Héroe anime'), skin: '#f6cfae', color: '#ff8a3d', design: { style: 'anime', body: 'masc', hair: 'puntiagudo', hairColor: '#f5b400', eyes: 'grandes', eyeColor: '#3a7bd5', top: 'chaqueta', topColor2: '#23262e', bottom: 'pantalon', bottomColor: '#1f3a5f', shoes: 'tenis', acc: ['cinta'] } },
  { id: 'chica', name: $t('Chica anime'), skin: '#ffe3cf', color: '#1f3a5f', design: { style: 'anime', body: 'fem', hair: 'dos_coletas', hairColor: '#ff7eb6', eyes: 'grandes', eyeColor: '#8a5cf6', blush: true, top: 'uniforme', topColor2: '#d8392f', bottom: 'falda', bottomColor: '#1f3a5f', shoes: 'botas', shoesColor: '#23262e' } },
  { id: 'demonio', name: $t('Guerrero con cuernos'), skin: '#e0a77e', color: '#23262e', design: { style: 'anime', body: 'masc', hair: 'largo', hairColor: '#f2ecdc', eyes: 'afilados', eyeColor: '#e53935', brows: 'enojadas', mouth: 'colmillo', scar: true, top: 'kimono', topColor2: '#d8392f', bottom: 'hakama', bottomColor: '#141210', shoes: 'sandalias', acc: ['cuernos', 'cadenas'], accColor: '#2b2420' } },
  { id: 'ninja', name: $t('Ninja'), skin: '#f0c5a0', color: '#141210', design: { style: 'anime', body: 'neutro', hair: 'flequillo', hairColor: '#141210', eyes: 'serios', eyeColor: '#6b4226', top: 'manga_larga', topColor2: '#556b2f', bottom: 'pantalon', bottomColor: '#141210', shoes: 'botas', shoesColor: '#141210', acc: ['mascara', 'bufanda'], accColor: '#d8392f' } },
  { id: 'chibi', name: $t('Chibi'), skin: '#ffe3cf', color: '#ff7eb6', design: { style: 'chibi', body: 'fem', hair: 'bob', hairColor: '#a0652f', eyes: 'redondos', eyeColor: '#2ec27e', blush: true, top: 'sudadera', topColor2: '#f2f2f2', bottom: 'short', bottomColor: '#3f6fd1', acc: ['orejas_gato', 'cola'], accColor: '#a0652f' } },
  { id: 'persona', name: $t('Persona realista'), skin: '#c68a5d', color: '#556b2f', design: { style: 'realista', body: 'masc', hair: 'corto', hairColor: '#141210', eyes: 'realistas', eyeColor: '#3a2a1e', brows: 'gruesas', top: 'camiseta', bottom: 'pantalon', bottomColor: '#1f3a5f', shoes: 'tenis', shoesColor: '#23262e' } },
  { id: 'mujer', name: $t('Mujer realista'), skin: '#f0c5a0', color: '#d8392f', design: { style: 'realista', body: 'fem', hair: 'largo', hairColor: '#5a3a24', eyes: 'realistas', eyeColor: '#6b4226', brows: 'finas', top: 'tirantes', bottom: 'falda_larga', bottomColor: '#23262e', shoes: 'sandalias', acc: [] } },
  { id: 'mago', name: $t('Mago'), skin: '#f6cfae', color: '#7d5cff', design: { style: 'anime', body: 'neutro', hair: 'largo', hairColor: '#9aa1ad', eyes: 'felices', top: 'kimono', topColor2: '#f5b400', bottom: 'falda_larga', bottomColor: '#7d5cff', shoes: 'botas', acc: ['sombrero', 'capa'], accColor: '#1f3a5f' } },
];

/** Diseño al azar (para inspirarse). rnd permite pruebas repetibles. */
export function randomDesign(rnd: () => number = Math.random): { design: CharDesign; skin: string; color: string } {
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const style = pick<CharStyle>(['anime', 'anime', 'chibi', 'realista']);
  const accs = (Object.keys(ACC_LABELS) as Accessory[]).filter(() => rnd() < 0.12).slice(0, 2);
  const design = normalizeDesign({
    style, body: pick<BodyType>(['masc', 'fem', 'neutro']),
    height: 0.92 + rnd() * 0.16, build: 0.85 + rnd() * 0.3, legs: 0.94 + rnd() * 0.12,
    eyes: style === 'realista' ? 'realistas' : pick<EyeStyle>(['grandes', 'redondos', 'afilados', 'felices', 'serios']),
    eyeColor: pick(EYE_COLORS), brows: pick<BrowStyle>(['normal', 'gruesas', 'enojadas', 'finas']),
    mouth: pick<MouthStyle>(['normal', 'sonrisa', 'colmillo', 'seria']), blush: rnd() < 0.3,
    hair: pick(Object.keys(HAIR_LABELS) as HairStyle[]), hairColor: pick(HAIR_COLORS), ahoge: rnd() < 0.2,
    top: pick(Object.keys(TOP_LABELS) as TopStyle[]), topColor2: pick(CLOTH_COLORS),
    bottom: pick(Object.keys(BOTTOM_LABELS) as BottomStyle[]), bottomColor: pick(CLOTH_COLORS),
    shoes: pick<ShoeStyle>(['tenis', 'botas', 'sandalias']), shoesColor: pick(CLOTH_COLORS),
    acc: accs, accColor: pick(CLOTH_COLORS),
  });
  return { design, skin: pick(SKIN_TONES), color: pick(CLOTH_COLORS) };
}

/** Huella corta del diseño, para saber si hay que reconstruir el modelo. */
export const designKey = (d?: CharDesign | null) => (d ? JSON.stringify(d) : '');

/** Medidas del esqueleto según el diseño. */
export function charLayout(d: CharDesign) {
  const P = proportions(d);
  const thigh = 0.42 * P.leg, shin = 0.43 * P.leg;
  const upper = 0.27 * P.arm, fore = 0.26 * P.arm;
  const T = P.torso;
  const headR = 0.125 * P.head;
  const hipY = 0.04 + thigh + shin + 0.075;
  const pos: Record<string, [number, number, number]> = {
    cadera: [0, hipY, 0],
    columna: [0, 0.07 * T, 0],
    pecho: [0, 0.2 * T, 0],
    cuello: [0, 0.27 * T, 0],
    cabeza: [0, 0.05 * T, 0],
    brazoI: [0.19 * P.shoulders * Math.max(0.85, P.girth), 0.23 * T, 0], antebrazoI: [0, -upper, 0],
    brazoD: [-0.19 * P.shoulders * Math.max(0.85, P.girth), 0.23 * T, 0], antebrazoD: [0, -upper, 0],
    musloI: [0.095 * P.hips, -0.04, 0], piernaI: [0, -thigh, 0],
    musloD: [-0.095 * P.hips, -0.04, 0], piernaD: [0, -thigh, 0],
  };
  return { P, thigh, shin, upper, fore, T, headR, hipY, pos };
}

/** Altura total aproximada del personaje (para encuadrarlo). */
export function charLayoutHeight(d: CharDesign) {
  const L = charLayout(d);
  return (L.hipY + (0.07 + 0.2 + 0.27 + 0.05) * L.T + L.headR * 1.95) * L.P.height;
}
