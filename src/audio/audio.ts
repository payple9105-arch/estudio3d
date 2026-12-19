// Pista de audio: decodificación, reproducción sincronizada con la línea de tiempo y mezcla para exportar.
import type { AudioTrack, Project } from '../engine/types';
import { getAsset } from '../storage/idb';
import { store } from '../store/store';
import { $t } from '../i18n';

let ctx: AudioContext | null = null;
export function audioCtx(): AudioContext {
  ctx ??= new AudioContext();
  return ctx;
}

/** Desbloquea el audio (los navegadores exigen un toque o clic del usuario). */
export function unlockAudio() {
  try { void audioCtx().resume(); } catch { /* sin audio */ }
}

const decoded = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<AudioBuffer>>();

export function decodeAsset(id: string): Promise<AudioBuffer> {
  const ready = decoded.get(id);
  if (ready) return Promise.resolve(ready);
  let p = pending.get(id);
  if (!p) {
    p = getAsset(id).then(async (a) => {
      if (!a) throw new Error($t('No se encontró el audio en este dispositivo.'));
      const buf = await audioCtx().decodeAudioData(await a.blob.arrayBuffer());
      decoded.set(id, buf);
      return buf;
    });
    pending.set(id, p);
    p.catch(() => pending.delete(id));
  }
  return p;
}
export const decodedNow = (id: string) => decoded.get(id);

/** Mezcla a mono (para la onda y los labios). */
export function monoSamples(buf: AudioBuffer): Float32Array {
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
}

/** Picos para dibujar la onda: `n` valores de 0 a 1. */
export function peaks(buf: AudioBuffer, n: number): number[] {
  const d = buf.getChannelData(0), step = Math.max(1, Math.floor(d.length / n)), out: number[] = [];
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 4) m = Math.max(m, Math.abs(d[j]));
    out.push(m);
  }
  return out;
}

/** Audio final de la animación (desde 0 hasta la duración), con desfase y volumen aplicados. */
export async function renderMix(p: Project, sampleRate = 48000): Promise<AudioBuffer | null> {
  if (!p.audio) return null;
  const buf = await decodeAsset(p.audio.asset);
  const off = new OfflineAudioContext(2, Math.max(1, Math.ceil(p.duration * sampleRate)), sampleRate);
  const src = off.createBufferSource(), g = off.createGain();
  src.buffer = buf; g.gain.value = p.audio.volume;
  src.connect(g).connect(off.destination);
  const o = p.audio.offset;
  src.start(Math.max(0, o), Math.max(0, -o));
  return off.startRendering();
}

/** Fuente que suena desde el inicio de la animación (para grabar en tiempo real). */
export async function startExportSource(a: AudioTrack): Promise<{ stream: MediaStream; stop: () => void } | null> {
  const c = audioCtx();
  const buf = await decodeAsset(a.asset);
  const dest = c.createMediaStreamDestination(), src = c.createBufferSource(), g = c.createGain();
  src.buffer = buf; g.gain.value = a.volume;
  src.connect(g).connect(dest);
  src.start(c.currentTime + Math.max(0, a.offset), Math.max(0, -a.offset));
  return { stream: dest.stream, stop: () => { try { src.stop(); } catch { /* ya paró */ } } };
}

// ---------- reproducción sincronizada ----------
let src: AudioBufferSourceNode | null = null;
let active: null | { key: string; at: number; t: number } = null;
export let exportingAudio = false;
export const setExportingAudio = (v: boolean) => { exportingAudio = v; };

function stop() {
  if (src) { try { src.stop(); } catch { /* ya paró */ } src.disconnect(); src = null; }
  active = null;
}

function tick() {
  requestAnimationFrame(tick);
  const a = store.project.audio;
  if (!store.playing || !a || exportingAudio) { if (active) stop(); return; }
  const buf = decoded.get(a.asset);
  if (!buf) { decodeAsset(a.asset).catch(() => {}); return; }
  const c = audioCtx(), key = `${a.asset}|${a.offset}|${a.volume}`;
  const expected = active ? active.t + (c.currentTime - active.at) : NaN;
  if (active && active.key === key && Math.abs(expected - store.time) < 0.15) return;
  stop();
  active = { key, at: c.currentTime, t: store.time };
  const pos = store.time - a.offset;
  if (pos >= buf.duration) return;
  src = c.createBufferSource();
  const g = c.createGain();
  src.buffer = buf; g.gain.value = a.volume;
  src.connect(g).connect(c.destination);
  if (pos < 0) src.start(c.currentTime - pos, 0); else src.start(0, pos);
}

let started = false;
export function startAudioSync() {
  if (started) return;
  started = true;
  requestAnimationFrame(tick);
}
