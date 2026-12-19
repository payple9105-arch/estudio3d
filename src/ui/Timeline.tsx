import { useEffect, useRef } from 'react';
import { EASE_LABELS } from '../engine/easing';
import { animatedKeys, moveKeys, removeKey, setKey, snap, valueAt } from '../engine/evaluate';
import { allKeys, boneKey, boneLabel, keyLabel, parseBoneKey } from '../engine/objects';
import type { EaseName, Key, SceneObject } from '../engine/types';
import { store, useStore } from '../store/store';
import { AudioRow } from './AudioRow';
import { CurveEditor } from './CurveEditor';

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

function visibleTracks(o: SceneObject, bone: string | null) {
  const ks = animatedKeys(o);
  return bone ? ks.filter((k) => parseBoneKey(k)?.bone === bone) : ks;
}

/** Claves que coinciden con la selección (k = '*' → todas las pistas visibles). */
function keysAt(o: SceneObject, k: string, t: number, bone: string | null): [string, Key][] {
  const ks = k === '*' ? visibleTracks(o, bone) : [k];
  return ks.flatMap((kk) => {
    const key = o.tracks[kk]?.find((x) => same(x.t, t));
    return key ? [[kk, key] as [string, Key]] : [];
  });
}

export function Timeline() {
  const s = useStore();
  const p = s.project, o = s.selected, d = p.duration;
  const ph = useRef<HTMLElement>(null);
  const drag = useRef<null | { kind: 'scrub' | 'key'; rect: DOMRect; moves?: [string, Key][]; moved?: boolean }>(null);

  // El cabezal se mueve sin volver a dibujar toda la línea de tiempo.
  useEffect(() => {
    const move = () => { if (ph.current) ph.current.style.left = `${(store.time / store.project.duration) * 100}%`; };
    move();
    return store.subscribeTime(move);
  }, [d, s.tlView, o]);

  const step = d > 30 ? 5 : d > 12 ? 2 : 1;
  const ticks: number[] = [];
  for (let x = 0; x <= d + 1e-6; x += step) ticks.push(x);

  const tracks = o ? visibleTracks(o, s.bone) : [];
  const times = o ? [...new Set(tracks.flatMap((k) => o.tracks[k].map((x) => x.t)))].sort((a, b) => a - b) : [];
  const sk = s.selKey;
  const selKeys = o && sk ? keysAt(o, sk.k, sk.t, s.bone) : [];

  const tAt = (x: number, r: DOMRect) => snap(p, ((x - r.left) / r.width) * d);

  const onDown = (e: React.PointerEvent) => {
    const lane = (e.target as HTMLElement).closest('.lane') as HTMLElement | null;
    if (!lane) return;
    lane.setPointerCapture(e.pointerId);
    const rect = lane.getBoundingClientRect();
    const kf = (e.target as HTMLElement).closest('.kf') as HTMLElement | null;
    if (kf && o) {
      const sel = { k: kf.dataset.k!, t: Number(kf.dataset.t) };
      store.set('selKey', sel);
      store.setTime(sel.t);
      drag.current = { kind: 'key', rect, moves: keysAt(o, sel.k, sel.t, s.bone), moved: false };
      return;
    }
    if (store.playing) store.togglePlay();
    drag.current = { kind: 'scrub', rect };
    store.setTime(tAt(e.clientX, rect));
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const t = tAt(e.clientX, g.rect);
    if (g.kind === 'scrub') { store.setTime(t); return; }
    if (!o || !store.selKey || same(t, store.selKey.t)) return;
    if (!g.moved) { store.begin(); g.moved = true; }
    moveKeys(o, g.moves!, t, p.fps);
    store.selKey = { k: store.selKey.k, t };
    store.setTime(t);
    store.emit();
  };
  const onUp = () => {
    if (drag.current?.moved) store.end();
    drag.current = null;
  };

  const keyAll = () => {
    if (!o) return;
    const t = snap(p, store.time);
    const ks = s.bone ? (['x', 'y', 'z'] as const).map((a) => boneKey(s.bone!, a)) : allKeys(o);
    store.commit(() => ks.forEach((k) => setKey(o, k, t, valueAt(o, k, store.time), p.fps)));
  };
  const setEase = (e: EaseName) => store.commit(() => selKeys.forEach(([, k]) => { k.e = e; }));
  const delKeys = () => {
    if (!o) return;
    store.commit(() => selKeys.forEach(([k, key]) => removeKey(o, k, key)));
    store.set('selKey', null);
  };

  const diamond = (k: string, t: number) => (
    <i key={k + t} className={`kf${sk && sk.k === k && same(sk.t, t) ? ' sel' : ''}`} data-k={k} data-t={t} style={{ left: `${(t / d) * 100}%` }} />
  );

  return (
    <section className="tl">
      <div className="tl-bar">
        <button onClick={keyAll} disabled={!o} title="Clave a todas las propiedades en este fotograma (tecla K)">◆ Clave a todo</button>
        <button className={s.autoKey ? 'on' : ''} onClick={() => store.set('autoKey', !s.autoKey)} title="Cada cambio crea una clave en el tiempo actual">Auto-clave</button>
        <button className={s.loop ? 'on' : ''} onClick={() => store.set('loop', !s.loop)}>Bucle</button>
        <button className={s.tlView === 'curves' ? 'on' : ''} onClick={() => store.set('tlView', s.tlView === 'curves' ? 'keys' : 'curves')}
          title="Ver y editar las curvas de los valores animados">Curvas</button>
        {selKeys.length > 0 && sk && (
          <span className="key-ed">
            Clave <b>{sk.t.toFixed(2)} s · {sk.k === '*' ? 'todas' : keyLabel(sk.k)}</b>
            <select aria-label="Curva de suavizado" value={selKeys[0][1].e} onChange={(e) => setEase(e.target.value as EaseName)}>
              {Object.entries(EASE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button onClick={delKeys}>Borrar</button>
          </span>
        )}
      </div>
      {s.tlView === 'curves' && o ? <div className="tl-scroll"><CurveEditor o={o} /></div> : (
      <div className="tl-scroll">
        <div className="tl-in" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="row ruler">
            <span>Tiempo</span>
            <div className="lane">
              {ticks.map((x) => <span key={x} className="tick" style={{ left: `${(x / d) * 100}%` }}>{x}s</span>)}
              {p.cuts.map((c) => <i key={c.t + c.cam} className="cut" style={{ left: `${(c.t / d) * 100}%` }} title={`Corte a ${store.obj(c.cam)?.name ?? 'cámara'}`} />)}
            </div>
          </div>
          <AudioRow />
          {!o && <div className="empty">Selecciona un objeto para ver sus claves.</div>}
          {o && (
            <>
              <div className="row all">
                <span>{o.name}{s.bone ? ` · ${boneLabel(s.bone)}` : ''}</span>
                <div className="lane">{times.map((t) => diamond('*', t))}</div>
              </div>
              {tracks.map((k) => (
                <div className="row" key={k}>
                  <span title={keyLabel(k)}>{keyLabel(k)}</span>
                  <div className="lane">{o.tracks[k].map((x) => diamond(k, x.t))}</div>
                </div>
              ))}
              {!tracks.length && <div className="empty">Sin animación todavía. Mueve el cabezal, cambia una propiedad y se creará una clave.</div>}
            </>
          )}
          <div className="ph"><i ref={ph} /></div>
        </div>
      </div>
      )}
    </section>
  );
}
