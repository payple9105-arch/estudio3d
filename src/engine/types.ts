// Modelo de datos del proyecto. Es JSON puro: la interfaz y el render solo lo leen.

export type EaseName =
  | 'lin' | 'suave' | 'entrada' | 'salida' | 'anticip' | 'rebote' | 'elastico' | 'paso' | 'bezier';

/** Valor animable: número o color hexadecimal (#rrggbb). */
export type Value = number | string;

export interface Key {
  t: number;      // segundos
  v: Value;
  e: EaseName;    // curva que va desde esta clave hasta la siguiente
  /** Manijas de la curva personalizada (como cubic-bezier de CSS): x1, y1, x2, y2. */
  h?: [number, number, number, number];
}

/** Claves copiadas o guardadas como acción, con tiempos relativos al inicio. */
export interface KeyClip {
  length: number;
  keys: Record<string, { dt: number; v: Value; e: EaseName; h?: [number, number, number, number] }[]>;
}

/** Animación con nombre, reutilizable en cualquier objeto del mismo tipo. */
export interface SavedAction extends KeyClip { id: string; name: string; type: ObjectType }

export type ObjectType =
  | 'cubo' | 'esfera' | 'cilindro' | 'cono' | 'toro' | 'plano'
  | 'personaje' | 'modelo' | 'sol' | 'puntual' | 'foco' | 'camara' | 'particulas' | 'lineas';

export interface SceneObject {
  id: string;
  type: ObjectType;
  name: string;
  /** Valores base, usados cuando una propiedad no tiene claves. */
  props: Record<string, Value>;
  /** Pistas de animación por propiedad. Huesos: 'b.<hueso>.<x|y|z>' (rotación extra en grados). */
  tracks: Record<string, Key[]>;
  /** Solo modelos importados: id del archivo guardado, huesos y animaciones que trae. */
  asset?: string;
  bones?: string[];
  clips?: string[];
  /** Expresiones (blend shapes) del modelo; se animan con claves 'm.<nombre>' de 0 a 1. */
  morphs?: string[];
  /** Solo personajes creados en la app: su diseño (cuerpo, cara, pelo, ropa, accesorios). */
  design?: import('./character').CharDesign;
}

/** Pista de sonido del proyecto (diálogo o música). */
export interface AudioTrack {
  asset: string;
  name: string;
  offset: number;   // segundo de la animación en que empieza el audio
  volume: number;   // 0..1
}

/** Cambio de cámara en el tiempo t. */
export interface Cut { t: number; cam: string }

export type RenderStyle = 'real' | 'anime';

/** Acabado de imagen (posprocesado). */
export interface PostSettings {
  on: boolean;
  bloom: number; bloomThreshold: number; bloomRadius: number;  // brillo
  dof: boolean; aperture: number;                              // profundidad de campo (foco en cada cámara)
  exposure: number; contrast: number; saturation: number; warmth: number;
  vignette: number; grain: number;
  trail: number;                                               // estela de movimiento 0..1
  env: 'none' | 'estudio';                                     // luz de ambiente para materiales realistas
}

export type VideoFormat = '16:9' | '9:16' | '1:1';
export type VideoRes = 'hd' | 'fullhd' | '4k';

export interface Project {
  v: 1;
  duration: number;
  fps: number;
  bg: string;
  ground: string;
  amb: number;
  shadow: boolean;
  grid: boolean;
  fmt: VideoFormat;
  res: VideoRes;
  cam: string | null;   // cámara de render al inicio
  cuts: Cut[];          // cortes a otras cámaras, ordenados por tiempo
  style: RenderStyle;
  outline: number;      // grosor del contorno en estilo anime (0 = sin contorno)
  outlineColor: string;
  audio: AudioTrack | null;
  post: PostSettings;
  actions: SavedAction[];
  objects: SceneObject[];
}
