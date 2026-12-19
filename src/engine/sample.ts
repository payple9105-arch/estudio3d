import { makeObject } from './objects';
import { DEFAULT_POST } from './look';
import { rest, walk, wave } from './presets';
import { setKey } from './evaluate';
import type { EaseName, Project, RenderStyle } from './types';
import { $t } from '../i18n';

export function blankProject(): Project {
  const cam = makeObject('camara', $t('Cámara'));
  return {
    v: 1, duration: 6, fps: 30, bg: '#1d2330', ground: '#2b313d', amb: 0.55,
    shadow: true, grid: true, fmt: '16:9', res: 'hd', cam: cam.id, cuts: [],
    style: 'real', outline: 0.004, outlineColor: '#141414', audio: null, post: { ...DEFAULT_POST }, actions: [],
    objects: [makeObject('sol', $t('Sol')), cam],
  };
}

/** Escena de ejemplo: personaje que camina y saluda, caja que rebota, partículas y cámara que se acerca. */
export function sampleProject(): Project {
  const p = blankProject();
  const fps = p.fps;
  Object.assign(p.objects[0].props, { px: 5, py: 9, pz: 4 });
  const cam = p.objects[1];

  const kai = makeObject('personaje', 'Kai', { pz: -2.5 });
  walk(p, kai, 0, 3);
  setKey(kai, 'pz', 0, -2.5, fps, 'lin'); setKey(kai, 'pz', 3, 0.6, fps, 'suave');
  setKey(kai, 'ry', 3, 0, fps); setKey(kai, 'ry', 3.4, -20, fps);
  rest(p, kai, 3.25); wave(p, kai, 3.5);

  const box = makeObject('cubo', $t('Caja'), { px: 2.2, pz: -1 });
  const bounce: [number, number, number, number, EaseName][] = [
    [0, 0.5, 1, 1, 'salida'], [0.55, 2.3, 0.85, 1.2, 'entrada'], [1.1, 0.42, 1.35, 0.65, 'salida'],
    [1.3, 0.5, 1, 1, 'salida'], [1.85, 1.6, 0.9, 1.12, 'entrada'], [2.4, 0.42, 1.3, 0.7, 'salida'], [2.65, 0.5, 1, 1, 'suave'],
  ];
  for (const [t, y, sx, sy, e] of bounce) {
    setKey(box, 'py', t, y, fps, e); setKey(box, 'sx', t, sx, fps, e);
    setKey(box, 'sz', t, sx, fps, e); setKey(box, 'sy', t, sy, fps, e);
  }
  setKey(box, 'ry', 0, 0, fps, 'lin'); setKey(box, 'ry', 6, 360, fps, 'lin');
  setKey(box, 'color', 0, '#e8573f', fps); setKey(box, 'color', 3, '#ffb000', fps); setKey(box, 'color', 6, '#e8573f', fps);

  const ball = makeObject('esfera', $t('Bola'), { px: -2.3, py: 0.45, pz: -0.5, sx: 0.9, sy: 0.9, sz: 0.9, color: '#2bb3a3', metal: 0.6, rough: 0.25 });
  const ring = makeObject('toro', $t('Anillo'), { px: -2.3, py: 1.6, pz: -0.5, rx: 90, sx: 0.6, sy: 0.6, sz: 0.6, color: '#f2f2f2', metal: 0.8, rough: 0.2 });
  setKey(ring, 'rx', 0, 90, fps, 'lin'); setKey(ring, 'rx', 6, 450, fps, 'lin');
  setKey(ring, 'py', 0, 1.4, fps); setKey(ring, 'py', 3, 1.9, fps); setKey(ring, 'py', 6, 1.4, fps);

  const fx = makeObject('particulas', $t('Chispas'), { px: -2.3, py: 0.9, pz: -0.5, color: '#ffcf6b', rate: 60, speed: 2.2, spread: 40, gravity: -4 });
  setKey(fx, 'rate', 0, 0, fps, 'paso'); setKey(fx, 'rate', 2, 60, fps, 'suave');
  setKey(fx, 'color', 2, '#ffcf6b', fps); setKey(fx, 'color', 6, '#ff5a8a', fps);

  const lamp = makeObject('puntual', $t('Lámpara'), { px: -2.3, py: 2.4, pz: 0.6, color: '#ff9a4d' });
  for (const [t, v] of [[0, 0], [1.8, 0], [2.1, 4], [2.3, 1.5], [2.5, 5], [6, 3]]) setKey(lamp, 'intensity', t, v, fps);

  const camKeys: [string, number, number][] = [
    ['px', 0, 7.5], ['pz', 0, 8], ['py', 0, 3.2], ['px', 3, 3.5], ['pz', 3, 6], ['py', 3, 2],
    ['px', 6, 1.5], ['pz', 6, 4], ['py', 6, 1.7], ['tz', 0, -2.2], ['tz', 3, 0.4], ['ty', 0, 1], ['ty', 6, 1.35], ['fov', 0, 45], ['fov', 6, 34],
  ];
  for (const [k, t, v] of camKeys) setKey(cam, k, t, v, fps);

  p.objects.push(kai, box, ball, ring, fx, lamp);
  return p;
}

/** Valida y completa un proyecto que viene de fuera (pegado o guardado). */
export function normalizeProject(x: unknown): Project | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Partial<Project> & { shadow?: unknown; grid?: unknown; assets?: unknown };
  if (!Array.isArray(o.objects)) return null;
  const b = blankProject();
  const r = {
    ...b, ...o, v: 1,
    shadow: o.shadow === undefined ? true : Boolean(o.shadow),
    grid: o.grid === undefined ? true : Boolean(o.grid),
    cuts: Array.isArray(o.cuts) ? o.cuts.filter((c) => c && typeof c.t === 'number' && typeof c.cam === 'string').sort((a, b) => a.t - b.t) : [],
    style: (o.style === 'anime' ? 'anime' : 'real') as RenderStyle,
    res: (['hd', 'fullhd', '4k'] as const).includes(o.res as 'hd') ? o.res : 'hd',
    post: { ...DEFAULT_POST, ...(o.post && typeof o.post === 'object' ? o.post : {}) },
    actions: Array.isArray(o.actions) ? o.actions.filter((a) => a && a.keys && a.name) : [],
    audio: o.audio && typeof o.audio.asset === 'string'
      ? { asset: o.audio.asset, name: String(o.audio.name ?? 'audio'), offset: Number(o.audio.offset) || 0, volume: o.audio.volume === undefined ? 1 : Number(o.audio.volume) }
      : null,
    objects: o.objects.filter((ob) => ob && typeof ob.id === 'string' && ob.type).map((ob) => ({ ...ob, props: ob.props ?? {}, tracks: ob.tracks ?? {} })),
  } as Project & { assets?: unknown };
  delete r.assets; // los archivos de modelos se guardan aparte
  return r;
}
