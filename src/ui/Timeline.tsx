import { useEffect, useRef } from 'react';
import { copyKeys, pasteKeys } from '../engine/clipboard';
import { DEFAULT_HANDLES, EASE_LABELS } from '../engine/easing';
import { animatedKeys, moveKeys, removeKey, setKey, snap, valueAt } from '../engine/evaluate';
import { allKeys, boneKey, boneLabel, keyLabel, parseBoneKey, uid } from '../engine/objects';
import type { EaseName, Key, SceneObject } from '../engine/types';
import { store, useStore, type SelKey } from '../store/store';
import { AudioRow } from './AudioRow';
import { CurveEditor } from './CurveEditor';
import { showDialog } from './dialogs';
import { $t } from '../i18n';

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

function visibleTracks(o: SceneObject, bone: string | null) {
  const ks = animatedKeys(o);
  return bone ? ks.filter((k) => parseBoneKey(k)?.bone === bone) : ks;
}

/** Claves reales que corresponden a la selección (k = '*' → todas las pistas visibles en ese tiempo). */
function resolve(o: SceneObject, sel: SelKey[], bone: string | null): [string, Key][] {
  const out: [string, Key][] = [];
  const seen = new Set<Key>();
  for (const { k, t } of sel) {
    for (const kk of k === '*' ? visibleTracks(o, bone) : [k]) {
      const key = o.tracks[kk]?.find((x) => same(x.t, t));
      if (key && !seen.has(key)) { seen.add(key); out.push([kk, key]); }
    }
  }
  return out;
}

/** Copia las claves seleccionadas (o toda la animación del objeto) al portapapeles de la app. */
export function copySelection() {
  const o = store.selected;
  if (!o) return;
  const filter = (k: string) => !store.bone || parseBoneKey(k)?.bone === store.bone;
  const refs = store.selKeys.length ? resolve(o, store.selKeys, store.bone).map(([k, key]) => ({ k, t: key.t })) : 'all';
  const clip = copyKeys(o, refs, filter);
  if (clip) store.set('clipboard', clip);
}
/** Pega el portapapeles en el objeto seleccionado, desde el tiempo actual. */
export function pasteClipboard() {
  const o = store.selected, clip = store.clipboard;
  if (!o || !clip) return;
  const ok = new Set(allKeys(o));
  store.commit((p) => pasteKeys(p, o, clip, snap(p, store.time), (k) => ok.has(k)));
}

/** Borra las claves seleccionadas. */
export function deleteSelection() {
  const o = store.selected;
  if (!o || !store.selKeys.length) return;
  const list = resolve(o, store.selKeys, store.bone);
  store.commit(() => list.forEach(([k, key]) => removeKey(o, k, key)));
  store.set('selKeys', []);
}

const isSel = (sel: SelKey[], k: string, t: number) => sel.some((x) => same(x.t, t) && (x.k === k || x.k === '*'));

export function Timeline() {
  const s = useStore();
  const p = s.project, o = s.selected, d = p.duration;
  const ph = useRef<HTMLElement>(null);
  const drag = useRef<null | { kind: 'scrub' | 'key'; rect: DOMRect; moves: [string, Key][]; start: number[]; t0: number; moved: boolean }>(null);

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
  const sel = s.selKeys;
  const selected = o ? resolve(o, sel, s.bone) : [];
  const tAt = (x: number, r: DOMRect) => snap(p, ((x - r.left) / r.width) * d);

  const onDown = (e: React.PointerEvent) => {
    const lane = (e.target as HTMLElement).closest('.lane') as HTMLElement | null;
    if (!lane) return;
    lane.setPointerCapture(e.pointerId);
    const rect = lane.getBoundingClientRect();
    const kf = (e.target as HTMLElement).closest('.kf') as HTMLElement | null;
    if (kf && o) {
      const ref = { k: kf.dataset.k!, t: Number(kf.dataset.t) };
      const adding = e.shiftKey || e.ctrlKey || e.metaKey || s.multi;
      let next: SelKey[];
      if (adding) next = isSel(sel, ref.k, ref.t) ? sel.filter((x) => !(x.k === ref.k && same(x.t, ref.t))) : [...sel, ref];
      else next = isSel(sel, ref.k, ref.t) ? sel : [ref];
      store.set('selKeys', next);
      store.setTime(ref.t);
      const moves = resolve(o, next, s.bone);
      drag.current = { kind: 'key', rect, moves, start: moves.map(([, k]) => k.t), t0: ref.t, moved: false };
      return;
    }
    if (store.playing) store.togglePlay();
    if (!s.multi) store.set('selKeys', []);
    drag.current = { kind: 'scrub', rect, moves: [], start: [], t0: 0, moved: false };
    store.setTime(tAt(e.clientX, rect));
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const t = tAt(e.clientX, g.rect);
    if (g.kind === 'scrub') { store.setTime(t); return; }
    if (!o) return;
    let dt = t - g.t0;
    const minStart = Math.min(...g.start), maxStart = Math.max(...g.start);
    dt = Math.max(-minStart, Math.min(d - maxStart, dt));
    const cur = g.moves[0] ? g.moves[0][1].t - g.start[0] : 0;
    if (same(dt, cur)) return;
    if (!g.moved) { store.begin(); g.moved = true; }
    // Se mueven en orden para no pisar una clave seleccionada con otra.
    const order = g.moves.map((_, i) => i).sort((a, b) => (dt > 0 ? g.start[b] - g.start[a] : g.start[a] - g.start[b]));
    for (const i of order) moveKeys(o, [g.moves[i]], snap(p, g.start[i] + dt), p.fps);
    store.selKeys = g.moves.map(([k, key]) => ({ k, t: key.t }));
    store.setTime(snap(p, g.t0 + dt));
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
  const setEase = (e: EaseName) => store.commit(() => selected.forEach(([, k]) => { k.e = e; if (e === 'bezier' && !k.h) k.h = [...DEFAULT_HANDLES]; }));
  const delKeys = deleteSelection;
  const boneFilter = (k: string) => !s.bone || parseBoneKey(k)?.bone === s.bone;
  const copy = copySelection, paste = pasteClipboard;
  const saveAction = () => {
    if (!o) return;
    const clip = copyKeys(o, sel.length ? resolve(o, sel, s.bone).map(([k, key]) => ({ k, t: key.t })) : 'all', boneFilter);
    if (!clip) return;
    let name = '';
    showDialog({
      title: $t('Guardar como acción'),
      body: (
        <>
          <p className="note">{$t('Guarda {v0} con un nombre, para ponerla en otros objetos del mismo tipo.', { v0: sel.length ? $t('las claves seleccionadas') : $t('toda la animación de este objeto') })}</p>
          <input type="text" placeholder={$t('Nombre, p. ej. «correr»')} onChange={(e) => { name = e.target.value; }} aria-label={$t('Nombre de la acción')} />
        </>
      ),
      actions: [{ label: $t('Cancelar') }, {
        label: $t('Guardar'), primary: true,
        onClick: () => store.commit((pp) => { pp.actions = [...pp.actions, { ...clip, id: uid(), name: name.trim() || $t('Acción {v0}', { v0: pp.actions.length + 1 }), type: o.type }]; }),
      }],
    });
  };
  // Una acción sirve en cualquier objeto que tenga alguna de sus propiedades (p. ej., de una caja a una esfera).
  const accepts = o ? new Set(allKeys(o)) : new Set<string>();
  const actions = o ? p.actions.filter((a) => Object.keys(a.keys).some((k) => accepts.has(k))) : [];

  const diamond = (k: string, t: number) => (
    <i key={k + t} className={`kf${isSel(sel, k, t) ? ' sel' : ''}`} data-k={k} data-t={t} style={{ left: `${(t / d) * 100}%` }} />
  );
  const first = selected[0];

  return (
    <section className="tl">
      <div className="tl-bar">
        <button onClick={keyAll} disabled={!o} title={$t('Clave a todas las propiedades en este fotograma (tecla K)')}>{$t('◆ Clave a todo')}</button>
        <button className={s.autoKey ? 'on' : ''} onClick={() => store.set('autoKey', !s.autoKey)} title={$t('Cada cambio crea una clave en el tiempo actual')}>{$t('Auto-clave')}</button>
        <button className={s.loop ? 'on' : ''} onClick={() => store.set('loop', !s.loop)}>{$t('Bucle')}</button>
        <button className={s.tlView === 'curves' ? 'on' : ''} onClick={() => store.set('tlView', s.tlView === 'curves' ? 'keys' : 'curves')}
          title={$t('Ver y editar las curvas de los valores animados')}>{$t('Curvas')}</button>
        <button className={s.onion ? 'on' : ''} onClick={() => store.set('onion', !s.onion)} title={$t('Muestra en transparencia las poses de antes y después')}>{$t('Papel cebolla')}</button>
        <button className={s.multi ? 'on' : ''} onClick={() => store.set('multi', !s.multi)} title={$t('Tocar varias claves para seleccionarlas (o mantén Mayúsculas)')}>{$t('Selección múltiple')}</button>
        <button onClick={copy} disabled={!o} title={$t('Copia las claves seleccionadas o, si no hay, toda la animación (Ctrl+C)')}>{$t('Copiar')}</button>
        <button onClick={paste} disabled={!o || !s.clipboard} title={$t('Pega en el tiempo actual (Ctrl+V)')}>{$t('Pegar')}</button>
        <button onClick={saveAction} disabled={!o || !Object.keys(o.tracks).length}>{$t('Guardar acción')}</button>
        {actions.length > 0 && (
          <select aria-label={$t('Insertar acción')} value="" onChange={(e) => {
            const a = actions.find((x) => x.id === e.target.value);
            if (a && o) store.commit(() => pasteKeys(p, o, a, snap(p, store.time), (k) => accepts.has(k)));
          }}>
            <option value="">{$t('Insertar acción…')}</option>
            {actions.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.length.toFixed(1)} s)</option>)}
          </select>
        )}
        {first && (
          <span className="key-ed">
            {selected.length > 1 ? <b>{$t('{v0} claves', { v0: selected.length })}</b> : <b>{first[1].t.toFixed(2)} s · {keyLabel(first[0])}</b>}
            <select aria-label={$t('Curva de suavizado')} value={first[1].e} onChange={(e) => setEase(e.target.value as EaseName)}>
              {Object.entries(EASE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button onClick={delKeys}>{$t('Borrar')}</button>
          </span>
        )}
      </div>
      {s.tlView === 'curves' && o ? <div className="tl-scroll"><CurveEditor o={o} /></div> : (
      <div className="tl-scroll">
        <div className="tl-in" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="row ruler">
            <span>{$t('Tiempo')}</span>
            <div className="lane">
              {ticks.map((x) => <span key={x} className="tick" style={{ left: `${(x / d) * 100}%` }}>{x}s</span>)}
              {p.cuts.map((c) => <i key={c.t + c.cam} className="cut" style={{ left: `${(c.t / d) * 100}%` }} title={$t('Corte a {v0}', { v0: store.obj(c.cam)?.name ?? $t('cámara') })} />)}
            </div>
          </div>
          <AudioRow />
          {!o && <div className="empty">{$t('Selecciona un objeto para ver sus claves.')}</div>}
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
              {!tracks.length && <div className="empty">{$t('Sin animación todavía. Mueve el cabezal, cambia una propiedad y se creará una clave.')}</div>}
            </>
          )}
          <div className="ph"><i ref={ph} /></div>
        </div>
      </div>
      )}
    </section>
  );
}
