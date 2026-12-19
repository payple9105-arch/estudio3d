// Lee un video fotograma a fotograma y detecta la pose con MediaPipe Pose (funciona sin internet:
// el modelo va incluido en la app, en public/mediapipe).
import { num } from '../engine/evaluate';
import { poseToBones, smoothFrames, writeMocap, type BonePose, type Landmark } from '../engine/mocap';
import { builtinLift, landmarksToJoints, writeTrack } from '../engine/motion';
import { viewport } from '../ui/ViewportView';
import type { SceneObject } from '../engine/types';
import { store } from '../store/store';
import { $t } from '../i18n';

interface PoseResults { poseWorldLandmarks?: Landmark[] }
interface PoseInstance {
  setOptions(o: Record<string, unknown>): void;
  onResults(cb: (r: PoseResults) => void): void;
  initialize(): Promise<void>;
  send(i: { image: HTMLVideoElement }): Promise<void>;
  close(): Promise<void>;
}
declare global { interface Window { Pose?: new (c: { locateFile: (f: string) => string }) => PoseInstance } }

const BASE = new URL('mediapipe/', document.baseURI).href;

function loadScript(): Promise<void> {
  if (window.Pose) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = BASE + 'pose.js';
    s.onload = () => res();
    s.onerror = () => rej(new Error($t('No se pudo cargar el detector de poses.')));
    document.head.append(s);
  });
}

const once = (el: HTMLElement, ev: string) => new Promise<void>((res, rej) => {
  const ok = () => { el.removeEventListener('error', bad); res(); };
  const bad = () => { el.removeEventListener(ev, ok); rej(new Error($t('El navegador no puede leer este video. Prueba con un MP4.'))); };
  el.addEventListener(ev, ok, { once: true });
  el.addEventListener('error', bad, { once: true });
});

export interface MocapResult { frames: number; detected: number; keys: number }

/** Captura el movimiento del video y lo escribe en el personaje desde el tiempo actual. */
export async function captureFromVideo(file: File, o: SceneObject, onProgress: (f: number, text: string) => void, opts: { ground: boolean } = { ground: true }): Promise<MocapResult> {
  if (o.type === 'modelo' && !viewport?.hasHumanoid(o.id)) throw new Error($t('No se reconoció el esqueleto de este modelo. Funciona con modelos humanoides de VRoid, Mixamo o Blender.'));
  onProgress(0, $t('Cargando el detector de poses…'));
  await loadScript();
  const pose = new window.Pose!({ locateFile: (f) => BASE + f });
  pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, enableSegmentation: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
  let last: Landmark[] | null = null;
  pose.onResults((r) => { last = r.poseWorldLandmarks?.length ? r.poseWorldLandmarks.map((l) => ({ ...l })) : null; });
  await pose.initialize();

  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  const url = URL.createObjectURL(file);
  video.src = url;
  try {
    await once(video, 'loadeddata');
    const p = store.project, t0 = store.time;
    const span = Math.min(video.duration || 0, p.duration - t0);
    if (span <= 0) throw new Error($t('No queda tiempo en la animación después del cabezal. Mueve el cabezal más atrás.'));
    const step = 2 / p.fps; // una muestra cada 2 fotogramas
    const count = Math.max(1, Math.floor(span / step) + 1);
    const raw: (Landmark[] | null)[] = [], times: number[] = [];
    for (let i = 0; i < count; i++) {
      const vt = Math.min(video.duration - 0.001, i * step);
      if (Math.abs(video.currentTime - vt) > 1e-4) { video.currentTime = vt; await once(video, 'seeked'); }
      last = null;
      await pose.send({ image: video });
      raw.push(last);
      times.push(t0 + i * step);
      onProgress((i + 1) / count, $t('Analizando el video… {v0} de {v1}', { v0: i + 1, v1: count }));
    }
    const smooth = smoothFrames(raw);
    let poses: (BonePose | null)[], lift: (number | null)[];
    if (o.type === 'personaje') {
      poses = smooth.map((lm) => (lm ? poseToBones(lm) : null));
      lift = poses.map((b) => (b ? builtinLift(b) : null));
    } else {
      onProgress(1, $t('Adaptando el movimiento a tu personaje…'));
      const r = viewport!.retargetFrames(o, smooth.map((lm) => (lm ? landmarksToJoints(lm) : null)));
      poses = r.poses; lift = r.lift;
    }
    const detected = poses.filter(Boolean).length;
    let keys = 0;
    if (detected) store.commit(() => {
      const basePy = num(o, 'py', t0), sy = num(o, 'sy', t0);
      if (o.type === 'modelo') o.props.clip = ''; // la captura reemplaza la animación incluida
      keys = writeMocap(p, o, t0, times, poses);
      if (opts.ground) writeTrack(p, o, 'py', times, lift.map((l) => (l === null ? null : basePy + l * sy)));
    });
    return { frames: count, detected, keys };
  } finally {
    URL.revokeObjectURL(url);
    pose.close().catch(() => {});
  }
}
