import { useEffect, useState } from 'react';
import { listAssets, type AssetInfo } from '../storage/idb';
import { cloudLibrary, fetchCloudAsset, useCloud } from '../cloud/sync';
import type { CloudAsset } from '../cloud/api';
import { captureFromVideo } from '../mocap/runner';
import { presetFrames, writeTrack } from '../engine/motion';
import { writeMocap } from '../engine/mocap';
import { CloudPanel } from './CloudPanel';
import { findKey, num, removeKey, setKey, setProp, snap, valueAt } from '../engine/evaluate';
import { boneKey, boneLabel, bonesOf, isMesh, makeObject, morphKey, schema, TYPE_LABELS, uid, type Field } from '../engine/objects';
import { PRESETS, type PresetName } from '../engine/presets';
import { blankProject, sampleProject } from '../engine/sample';
import type { ObjectType, Project, RenderStyle, SceneObject, VideoFormat } from '../engine/types';
import { clipNames, collectBones, collectMorphs, MODEL_ACCEPT, parseModel, rememberParsed } from '../render/modelLoader';
import { applyParticlePreset, PARTICLE_PRESETS } from '../engine/effects';
import { POST_PRESETS } from '../engine/look';
import type { PostSettings } from '../engine/types';
import { guessMouthMorph, mouthCurve, writeMouthKeys } from '../engine/lipsync';
import { bakePhysics } from '../engine/physics';
import { decodeAsset, monoSamples } from '../audio/audio';
import { IK_LIMBS } from '../render/Viewport';
import { packAssets, putAsset, unpackAssets } from '../storage/idb';
import { store, useStore, useTime, type Tab } from '../store/store';
import { closeDialog, showDialog } from './dialogs';
import { downloadBlob, pickFile } from './files';
import { viewport } from './ViewportView';
import { $t, fmt } from '../i18n';
import { openCreator } from './CharacterCreator';

const r2 = (v: number) => Math.round(v * 100) / 100;

// ---------------- Objetos ----------------
function ObjectsPanel() {
  const s = useStore();
  const add = (type: ObjectType) => {
    const o = makeObject(type);
    const same = s.project.objects.filter((x) => x.type === type).length;
    if (same) o.name += ' ' + (same + 1);
    store.commit((p) => p.objects.push(o));
    store.select(o.id);
    store.set('tab', 'prop');
  };
  const importModel = async () => {
    const f = await pickFile(MODEL_ACCEPT);
    if (!f) return;
    showDialog({ title: $t('Importando personaje'), body: <p>{$t('Leyendo «{v0}»…', { v0: f.name })}</p>, actions: [] });
    try {
      const parsed = await parseModel(f, f.name);
      const id = uid(), clips = clipNames(parsed);
      const meta = { bones: [...collectBones(parsed.scene).keys()], clips, morphs: collectMorphs(parsed.scene) };
      await putAsset(id, { name: f.name, blob: f, kind: 'modelo', meta });
      rememberParsed(id, parsed);
      const o = makeObject('modelo', f.name.replace(/\.[^.]+$/, ''), { clip: clips[0] ?? '' });
      o.asset = id;
      o.bones = [...collectBones(parsed.scene).keys()];
      o.clips = clips;
      o.morphs = collectMorphs(parsed.scene);
      store.commit((p) => p.objects.push(o));
      store.select(o.id);
      store.set('tab', 'prop');
      closeDialog();
    } catch (e) {
      showDialog({ title: $t('No se pudo importar'), body: <p>{(e as Error).message || $t('El archivo no es un modelo válido.')}</p>, actions: [{ label: $t('Cerrar') }] });
    }
  };
  const del = (o: SceneObject) => {
    store.commit((p) => {
      p.objects = p.objects.filter((x) => x !== o);
      if (p.cam === o.id) p.cam = p.objects.find((x) => x.type === 'camara')?.id ?? null;
    });
    if (s.sel === o.id) store.select(null);
  };
  const dup = (o: SceneObject) => {
    const c: SceneObject = JSON.parse(JSON.stringify(o));
    c.id = uid(); c.name = o.name + ' copia';
    c.props.px = Number(c.props.px ?? 0) + 1;
    c.tracks.px?.forEach((k) => { k.v = Number(k.v) + 1; });
    store.commit((p) => p.objects.push(c));
    store.select(c.id);
  };
  return (
    <div className="pane">
      <h3>{$t('Añadir')}</h3>
      <div className="adds">
        {(Object.keys(TYPE_LABELS) as ObjectType[]).filter((t) => t !== 'modelo').map((t) => <button key={t} onClick={() => (t === 'personaje' ? openCreator() : add(t))}>{TYPE_LABELS[t]}</button>)}
      </div>
      <h3>{$t('Tus personajes')}</h3>
      <div className="btns" style={{ margin: '8px 0 4px' }}>
        <button className="pri" onClick={() => openCreator()}>{$t('Crear personaje')}</button>
        <button onClick={importModel}>{$t('Importar personaje (GLB, VRM, FBX)')}</button>
      </div>
      <p className="note">{$t('Sirven modelos con esqueleto de VRoid, Mixamo, Blender o Sketchfab. Si traen animaciones, podrás usarlas.')}</p>
      <LibrarySection />
      <h3 style={{ marginTop: 14 }}>{$t('En la escena')}</h3>
      <div className="olist">
        {s.project.objects.map((o) => (
          <div key={o.id} className={`oi${o.id === s.sel ? ' sel' : ''}`} onClick={() => { store.select(o.id); store.set('tab', 'prop'); }}>
            <b>{o.name}</b>
            <small>{TYPE_LABELS[o.type]}{Object.keys(o.tracks).length ? ' · animado' : ''}</small>
            <button onClick={(e) => { e.stopPropagation(); dup(o); }}>{$t('Duplicar')}</button>
            <button onClick={(e) => { e.stopPropagation(); del(o); }}>{$t('Eliminar')}</button>
          </div>
        ))}
        {!s.project.objects.length && <p className="note">{$t('No hay objetos.')}</p>}
      </div>
    </div>
  );
}

// ---------------- Biblioteca ----------------
const mb = (n: number) => (n / 1048576 < 0.1 ? `<${fmt(0.1)} MB` : `${fmt(n / 1048576)} MB`);

function LibrarySection() {
  const s = useStore(), c = useCloud();
  const [local, setLocal] = useState<AssetInfo[]>([]);
  const [remote, setRemote] = useState<CloudAsset[]>([]);
  useEffect(() => { listAssets().then(setLocal).catch(() => {}); }, [s.dataVersion]);
  useEffect(() => { cloudLibrary().then(setRemote).catch(() => setRemote([])); }, [c.code, local.length]);
  const use = (a: AssetInfo) => {
    if (a.kind === 'audio') { store.commit((p) => { p.audio = { asset: a.id, name: a.name.replace(/\.[^.]+$/, ''), offset: 0, volume: 1 }; }); return; }
    const o = makeObject('modelo', a.name.replace(/\.[^.]+$/, ''), { clip: a.meta.clips?.[0] ?? '' });
    o.asset = a.id; o.bones = a.meta.bones ?? []; o.clips = a.meta.clips ?? []; o.morphs = a.meta.morphs ?? [];
    store.commit((p) => p.objects.push(o));
    store.select(o.id);
  };
  if (!local.length && !remote.length) return null;
  return (
    <>
      <h3 style={{ marginTop: 14 }}>{$t('Biblioteca')}</h3>
      <p className="note">{$t('Personajes y audios que ya importaste. Úsalos en cualquier proyecto.')}</p>
      <div className="olist">
        {local.map((a) => (
          <div key={a.id} className="oi" onClick={() => use(a)}>
            <b>{a.name}</b><small>{a.kind === 'audio' ? $t('Audio') : $t('Personaje')} · {mb(a.size)}</small>
            <button onClick={(e) => { e.stopPropagation(); use(a); }}>{$t('Usar')}</button>
          </div>
        ))}
        {remote.map((a) => (
          <div key={a.id} className="oi">
            <b>{a.name}</b><small>{$t('En la nube · {v0}', { v0: mb(a.size) })}</small>
            <button disabled={c.busy} onClick={() => fetchCloudAsset(a).then(() => listAssets().then(setLocal)).catch(() => {})}>{$t('Bajar')}</button>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------------- Mirar a ----------------
function LookAtSection({ o, t }: { o: SceneObject; t: number }) {
  const s = useStore();
  const others = s.project.objects.filter((x) => x.id !== o.id && x.type !== 'sol');
  const target = String(o.props.mirar ?? '');
  return (
    <>
      <div className="sec">{$t('Mirar a')}</div>
      <label className="f"><span>{$t('Objeto')}</span>
        <select value={target} aria-label={$t('Objeto al que mira')} onChange={(e) => store.commit(() => { o.props.mirar = e.target.value; if (o.props.mirarPeso === undefined) o.props.mirarPeso = 1; })}>
          <option value="">{$t('Nadie (cabeza libre)')}</option>
          {others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select><span />
      </label>
      {target && <FieldRow o={o} t={t} f={{ key: 'mirarPeso', label: $t('Fuerza'), kind: 's', min: 0, max: 1, step: 0.01 }} />}
      {target && <p className="note">{$t('La cabeza sigue al objeto (hasta 75°). Anima la fuerza para que deje de mirar.')}</p>}
    </>
  );
}

// ---------------- Pelo y ropa ----------------
function SpringSection({ o }: { o: SceneObject }) {
  const [stiff, setStiff] = useState(0.2);
  const [weight, setWeight] = useState(0.4);
  const [msg, setMsg] = useState('');
  const names = viewport?.secondaryBones(o.id) ?? [];
  if (!names.length) return null;
  const run = () => {
    const p = store.project;
    store.begin();
    // Se borra la simulación anterior para partir de la pose sin pelo ni ropa.
    for (const n of names) for (const a of ['x', 'y', 'z'] as const) delete o.tracks[boneKey(n, a)];
    const r = viewport!.bakeSprings(o, names, stiff, weight);
    const keys = writeMocap(p, o, 0, r.times, r.poses);
    store.end();
    setMsg($t('Listo: {v0} huesos de pelo y ropa simulados ({v1} claves).', { v0: names.length, v1: keys }));
  };
  return (
    <>
      <div className="sec">{$t('Pelo y ropa')}</div>
      <p className="note" style={{ marginTop: 0 }}>{$t('Este modelo tiene {v0} huesos de pelo, falda o accesorios. Simúlalos después de animar el cuerpo: se mueven con inercia.', { v0: names.length })}</p>
      <label className="f w"><span>{$t('Rigidez')}</span><input type="range" min={0.03} max={0.6} step={0.01} value={stiff} onChange={(e) => setStiff(Number(e.target.value))} /><output>{stiff.toFixed(2)}</output><span /></label>
      <label className="f w"><span>{$t('Peso')}</span><input type="range" min={0} max={1} step={0.01} value={weight} onChange={(e) => setWeight(Number(e.target.value))} /><output>{weight.toFixed(2)}</output><span /></label>
      <div className="btns"><button className="pri" onClick={run}>{$t('Simular pelo y ropa')}</button></div>
      {msg && <p className="note">{msg}</p>}
    </>
  );
}

// ---------------- Captura de movimiento ----------------
function MocapSection({ o }: { o: SceneObject }) {
  const [prog, setProg] = useState<{ f: number; text: string } | null>(null);
  const [msg, setMsg] = useState('');
  const [ground, setGround] = useState(true);
  const run = async () => {
    const f = await pickFile('video/*,.mp4,.mov,.webm');
    if (!f) return;
    setMsg('');
    try {
      const r = await captureFromVideo(f, o, (fr, text) => setProg({ f: fr, text }), { ground });
      setMsg(r.detected
        ? $t('Listo: se detectó el cuerpo en {v0} de {v1} momentos del video y se crearon {v2} claves.', { v0: r.detected, v1: r.frames, v2: r.keys })
        : $t('No se detectó ninguna persona en el video. Graba de cuerpo entero, de frente y con buena luz.'));
    } catch (e) { setMsg((e as Error).message); }
    setProg(null);
  };
  return (
    <>
      <div className="sec">{$t('Captura de movimiento desde video')}</div>
      <p className="note" style={{ marginTop: 0 }}>{$t('Graba a una persona de cuerpo entero, de frente y con buena luz. El movimiento se copia al personaje desde el tiempo actual. El video no sale de tu dispositivo.')}</p>
      <label className="check"><input type="checkbox" checked={ground} onChange={(e) => setGround(e.target.checked)} />{$t('Pies al suelo (sube o baja al personaje para que no flote ni se hunda)')}</label>
      <div className="btns"><button className="pri" onClick={run} disabled={!!prog}>{$t('Elegir video')}</button></div>
      {prog && <div className="prog"><span>{prog.text}</span><div className="bar"><b style={{ width: `${prog.f * 100}%` }} /></div></div>}
      {msg && <p className="note">{msg}</p>}
    </>
  );
}

// ---------------- Propiedades ----------------
function NumberInput({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input type="number" step="0.1" value={draft ?? String(r2(value))}
      onFocus={() => setDraft(String(r2(value)))}
      onChange={(e) => { setDraft(e.target.value); const v = parseFloat(e.target.value); if (!Number.isNaN(v)) onCommit(v); }}
      onBlur={() => { setDraft(null); store.end(); }} />
  );
}

function FieldRow({ o, f, t }: { o: SceneObject; f: Field; t: number }) {
  const p = store.project, v = valueAt(o, f.key, t), tr = o.tracks[f.key];
  if (f.fixed) {
    const setFixed = (val: number) => { store.begin(); o.props[f.key] = val; store.emit(); };
    if (f.kind === 'o') return (
      <label className="f"><span>{f.label}</span>
        <select value={Number(o.props[f.key] ?? 0)} onChange={(e) => { setFixed(Number(e.target.value)); store.end(); }}>
          {f.options!.map(([val, l]) => <option key={val} value={val}>{l}</option>)}
        </select><span />
      </label>
    );
    if (f.kind === 'n') return <label className="f"><span>{f.label}</span><NumberInput value={Number(o.props[f.key] ?? 0)} onCommit={setFixed} /><span /></label>;
    return (
      <label className="f w"><span>{f.label}</span>
        <input type="range" min={f.min} max={f.max} step={f.step} value={Number(o.props[f.key] ?? 0)}
          onChange={(e) => setFixed(parseFloat(e.target.value))} onPointerUp={() => store.end()} onBlur={() => store.end()} />
        <output>{r2(Number(o.props[f.key] ?? 0))}</output><span />
      </label>
    );
  }
  const here = !!findKey(o, f.key, t, p.fps);
  const change = (val: number | string) => {
    store.begin();
    setProp(p, o, f.key, val, store.time, store.autoKey);
    store.emit();
  };
  const toggleKey = () => store.commit(() => {
    const ex = findKey(o, f.key, store.time, p.fps);
    if (ex) removeKey(o, f.key, ex);
    else setKey(o, f.key, snap(p, store.time), valueAt(o, f.key, store.time), p.fps);
  });
  const kb = (
    <button className={`kb${tr?.length ? ' anim' : ''}${here ? ' here' : ''}`} onClick={toggleKey}
      aria-label={here ? $t('Quitar clave en {v0}', { v0: f.label }) : $t('Poner clave en {v0}', { v0: f.label })} title={here ? $t('Quitar clave') : $t('Poner clave')}>◆</button>
  );
  if (f.kind === 'c') return (
    <label className="f"><span>{f.label}</span>
      <input type="color" value={String(v)} onChange={(e) => change(e.target.value)} onBlur={() => store.end()} />{kb}
    </label>
  );
  if (f.kind === 'n') return (
    <label className="f"><span>{f.label}</span><NumberInput value={Number(v)} onCommit={change} />{kb}</label>
  );
  const [min, max, step] = f.kind === 'r' ? [-180, 180, 1] : [f.min!, f.max!, f.step!];
  return (
    <label className="f w"><span>{f.label}</span>
      <input type="range" min={min} max={max} step={step} value={Number(v)} style={{ ['--p' as string]: `${((Number(v) - min) / (max - min || 1)) * 100}%` }}
        onChange={(e) => change(parseFloat(e.target.value))} onPointerUp={() => store.end()} onKeyUp={() => store.end()} onBlur={() => store.end()} />
      <output>{r2(Number(v))}</output>{kb}
    </label>
  );
}

function PropsPanel() {
  const s = useStore();
  const t = useTime(4);
  const o = s.selected;
  if (!o) return <div className="pane"><p className="note">{$t('Selecciona un objeto en el visor o en la lista de Objetos.')}</p></div>;
  const p = s.project, bones = bonesOf(o);
  const runPreset = (name: PresetName) => {
    if (o.type === 'personaje') { store.commit(() => PRESETS[name].run(p, o, snap(p, store.time))); return; }
    // En un modelo importado: se corre en el personaje incluido y se adapta a su esqueleto.
    const t0 = snap(p, store.time), fr = presetFrames(p, name, t0);
    try {
      const r = viewport!.retargetFrames(o, fr.joints);
      store.commit(() => {
        const basePy = num(o, 'py', t0), sy = num(o, 'sy', t0);
        o.props.clip = '';
        writeMocap(p, o, t0, fr.times, r.poses);
        writeTrack(p, o, 'py', fr.times, fr.height.map((h) => basePy + h * sy));
      });
    } catch (e) { showDialog({ title: $t('No se pudo aplicar'), body: <p>{(e as Error).message}</p>, actions: [{ label: $t('Cerrar') }] }); }
  };
  const clearAnim = () => store.commit(() => {
    for (const k of Object.keys(o.tracks)) o.props[k] = valueAt(o, k, store.time);
    o.tracks = {};
  });
  const fromView = () => {
    const v = viewport?.editorView();
    if (v) store.commit(() => Object.entries(v).forEach(([k, val]) => setProp(p, o, k, val, store.time, store.autoKey)));
  };
  return (
    <div className="pane">
      <label className="f"><span>{$t('Nombre')}</span>
        <input type="text" value={o.name} onChange={(e) => { store.begin(); o.name = e.target.value; store.emit(); }} onBlur={() => store.end()} /><span />
      </label>
      {o.type === 'personaje' && (
        <div className="btns" style={{ margin: '6px 0' }}>
          <button className="pri" onClick={() => openCreator(o.id)}>{$t('Editar diseño del personaje')}</button>
        </div>
      )}
      {o.type === 'camara' && (
        <div className="btns" style={{ margin: '6px 0' }}>
          <button className={p.cam === o.id ? 'on' : ''} onClick={() => store.commit((pp) => { pp.cam = o.id; })}>
            {p.cam === o.id ? $t('Cámara activa') : $t('Usar como cámara activa')}
          </button>
          <button onClick={fromView}>{$t('Copiar vista actual')}</button>
        </div>
      )}
      {o.type === 'modelo' && viewport?.modelError(o.id) && <p className="warn">{viewport.modelError(o.id)}</p>}
      {o.type === 'modelo' && (o.clips?.length ?? 0) > 0 && (
        <>
          <div className="sec">{$t('Animación incluida en el modelo')}</div>
          <select aria-label={$t('Animación del modelo')} value={String(o.props.clip ?? '')} onChange={(e) => store.commit(() => { o.props.clip = e.target.value; })}>
            <option value="">{$t('Ninguna (pose de reposo)')}</option>
            {o.clips!.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </>
      )}
      {bones.length > 0 && (
        <>
          <div className="sec">{$t('Esqueleto · hueso a animar')}</div>
          <select value={s.bone ?? ''} onChange={(e) => { store.set('bone', e.target.value || null); store.set('ik', null); }} aria-label={$t('Hueso')}>
            <option value="">{$t('Todo el personaje')}</option>
            {bones.map((b) => <option key={b} value={b}>{boneLabel(b)}</option>)}
          </select>
          {s.bone && (
            <>
              <div className="sec">{$t('Rotación de {v0}{v1}', { v0: boneLabel(s.bone), v1: o.type === 'modelo' ? $t(' (sobre su pose)') : '' })}</div>
              {(['x', 'y', 'z'] as const).map((a) => <FieldRow key={a} o={o} t={t} f={{ key: boneKey(s.bone!, a), label: $t('Rot ') + a.toUpperCase(), kind: 'r' }} />)}
            </>
          )}
          <div className="sec">{$t('Cinemática inversa (IK)')}</div>
          {o.type === 'personaje' ? (
            <div className="btns">
              {Object.entries(IK_LIMBS).map(([k, l]) => (
                <button key={k} className={s.ik === k ? 'on' : ''} onClick={() => { store.set('bone', null); store.set('ik', s.ik === k ? null : k); }}>{l.label}</button>
              ))}
            </div>
          ) : s.bone && viewport?.canIK(o.id, s.bone) ? (
            <div className="btns">
              <button className={s.ik === s.bone ? 'on' : ''} onClick={() => store.set('ik', s.ik === s.bone ? null : s.bone)}>
                {s.ik === s.bone ? $t('Terminar IK') : $t('Mover este hueso con IK')}
              </button>
            </div>
          ) : (
            <p className="note">{$t('Elige un hueso de la punta (mano, pie, cabeza) para moverlo con IK.')}</p>
          )}
          <p className="note">{s.ik ? $t('Arrastra la esfera turquesa en el visor: los dos huesos de arriba se doblan solos y se guardan como claves.') : $t('Con IK posas arrastrando la mano o el pie, en vez de girar cada hueso.')}</p>
        </>
      )}
      {(o.type === 'personaje' || (o.type === 'modelo' && viewport?.hasHumanoid(o.id))) && !s.bone && <MocapSection o={o} />}
      {(o.type === 'personaje' || (o.type === 'modelo' && viewport?.hasHumanoid(o.id))) && (
        <>
          <div className="sec">{$t('Animaciones listas (desde el tiempo actual)')}</div>
          <div className="btns">
            {(Object.keys(PRESETS) as PresetName[]).map((k) => <button key={k} onClick={() => runPreset(k)}>{PRESETS[k].label}</button>)}
          </div>
          {o.type === 'modelo' && <p className="note">{$t('En tu personaje, las animaciones listas y la captura reemplazan su animación incluida mientras duran.')}</p>}
        </>
      )}
      {o.type === 'modelo' && !viewport?.hasHumanoid(o.id) && !viewport?.modelError(o.id) && (
        <p className="note">{$t('Este modelo no tiene un esqueleto humanoide reconocible: puedes animar sus huesos a mano, pero no usar captura ni animaciones listas.')}</p>
      )}
      {(o.type === 'personaje' || o.type === 'modelo') && !s.bone && <LookAtSection o={o} t={t} />}
      {o.type === 'modelo' && !s.bone && <SpringSection o={o} />}
      {o.type === 'particulas' && (
        <>
          <div className="sec">{$t('Efectos listos')}</div>
          <div className="btns">
            {Object.entries(PARTICLE_PRESETS).map(([k, pr]) => (
              <button key={k} onClick={() => store.commit(() => applyParticlePreset(o, k))}>{pr.label}</button>
            ))}
          </div>
        </>
      )}
      {o.type === 'modelo' && !s.bone && (o.morphs?.length ?? 0) > 0 && <MorphSection o={o} t={t} />}
      {(o.type === 'personaje' || (o.type === 'modelo' && (o.morphs?.length ?? 0) > 0)) && !s.bone && <LipSyncSection o={o} />}
      {!s.bone && schema(o.type).map((g) => (
        <div key={g.title}>
          <div className="sec">{g.title}</div>
          {g.fields.map((f) => <FieldRow key={f.key} o={o} f={f} t={t} />)}
        </div>
      ))}
      <div className="sec">{$t('Animación')}</div>
      <div className="btns"><button onClick={clearAnim}>{$t('Borrar animación del objeto')}</button></div>
      <p className="note">{$t('◆ pone o quita una clave en el fotograma actual. Con Auto-clave activado, cualquier cambio crea la clave solo.{v0}', { v0: isMesh(o.type) || o.type === 'personaje' || o.type === 'modelo' ? $t(' También puedes mover, rotar y escalar con las flechas del visor.') : '' })}</p>
    </div>
  );
}

// ---------------- Expresiones y labios ----------------
function MorphSection({ o, t }: { o: SceneObject; t: number }) {
  const [q, setQ] = useState('');
  const list = (o.morphs ?? []).filter((m) => m.toLowerCase().includes(q.toLowerCase()));
  return (
    <details className="morphs">
      <summary>{$t('Expresiones de la cara ({v0})', { v0: o.morphs!.length })}</summary>
      <input type="text" placeholder={$t('Buscar expresión')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={$t('Buscar expresión')} />
      {list.slice(0, 80).map((m) => <FieldRow key={m} o={o} t={t} f={{ key: morphKey(m), label: m.replace(/^.*[:|]/, ''), kind: 's', min: 0, max: 1, step: 0.01 }} />)}
      {list.length > 80 && <p className="note">{$t('Hay {v0} más: escribe para buscarlas.', { v0: list.length - 80 })}</p>}
    </details>
  );
}

function LipSyncSection({ o }: { o: SceneObject }) {
  const s = useStore();
  const a = s.project.audio;
  const [target, setTarget] = useState(() => (o.type === 'personaje' ? 'boca' : morphKey(guessMouthMorph(o.morphs ?? []) ?? o.morphs?.[0] ?? '')));
  const [sens, setSens] = useState(1);
  const [msg, setMsg] = useState('');
  const run = async () => {
    if (!a) return;
    setMsg($t('Analizando el audio…'));
    try {
      const buf = await decodeAsset(a.asset), p = store.project;
      const curve = mouthCurve(monoSamples(buf), buf.sampleRate, { fps: p.fps, duration: p.duration, offset: a.offset, sensitivity: sens });
      const from = Math.max(0, a.offset), to = Math.min(p.duration, a.offset + buf.duration);
      let n = 0;
      store.commit(() => { n = writeMouthKeys(p, o, target, curve, from, to); });
      setMsg($t('Listo: {v0} claves de boca entre {v1} s y {v2} s.', { v0: n, v1: from.toFixed(1), v2: to.toFixed(1) }));
    } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <>
      <div className="sec">{$t('Labios desde el audio')}</div>
      {!a ? <p className="note">{$t('Añade un audio de diálogo en la pestaña Escena para mover la boca automáticamente.')}</p> : (
        <>
          {o.type === 'modelo' && (
            <label className="f"><span>{$t('Boca')}</span>
              <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label={$t('Expresión de boca abierta')}>
                {(o.morphs ?? []).map((m) => <option key={m} value={morphKey(m)}>{m}</option>)}
              </select><span />
            </label>
          )}
          <label className="f w"><span>{$t('Sensibilidad')}</span>
            <input type="range" min={0.5} max={2} step={0.05} value={sens} onChange={(e) => setSens(Number(e.target.value))} />
            <output>{sens.toFixed(2)}</output><span />
          </label>
          <div className="btns"><button className="pri" onClick={run}>{$t('Generar labios con «{v0}»', { v0: a.name })}</button></div>
          {msg && <p className="note">{msg}</p>}
        </>
      )}
    </>
  );
}

// ---------------- Acabado de imagen ----------------
const POST_SLIDERS: [keyof PostSettings, string, number, number, number][] = [
  ['bloom', $t('Brillo'), 0, 2, 0.05], ['bloomThreshold', $t('Umbral brillo'), 0, 1, 0.01], ['bloomRadius', $t('Halo'), 0, 1, 0.01],
  ['exposure', $t('Exposición'), 0.3, 2, 0.01], ['contrast', $t('Contraste'), 0.5, 1.8, 0.01], ['saturation', $t('Saturación'), 0, 2, 0.01],
  ['warmth', $t('Calidez'), -1, 1, 0.01], ['vignette', $t('Viñeta'), 0, 1, 0.01], ['grain', $t('Grano'), 0, 1, 0.01], ['trail', $t('Estela'), 0, 1, 0.01],
];

function PostSection() {
  const s = useStore();
  const p = s.project, ps = p.post;
  const live = (fn: () => void) => { store.begin(); fn(); store.emit(); };
  const set = <K extends keyof PostSettings>(k: K, v: PostSettings[K]) => store.commit((pp) => { pp.post = { ...pp.post, [k]: v }; });
  return (
    <>
      <div className="sec">{$t('Acabado de imagen')}</div>
      <label className="check"><input type="checkbox" checked={ps.on} onChange={(e) => set('on', e.target.checked)} />{$t('Activar acabado (brillo, color, foco y más)')}</label>
      <div className="btns">
        {Object.entries(POST_PRESETS).map(([k, pr]) => (
          <button key={k} onClick={() => store.commit((pp) => { pp.post = { ...pp.post, ...pr.p }; })}>{pr.label}</button>
        ))}
      </div>
      {ps.on && (
        <>
          {POST_SLIDERS.map(([k, l, mn, mx, st]) => (
            <label className="f w" key={k}><span>{l}</span>
              <input type="range" min={mn} max={mx} step={st} value={Number(ps[k])}
                onChange={(e) => live(() => { (p.post as unknown as Record<string, number>)[k] = Number(e.target.value); })}
                onPointerUp={() => store.end()} onBlur={() => store.end()} />
              <output>{Number(ps[k]).toFixed(2)}</output><span />
            </label>
          ))}
          <label className="check"><input type="checkbox" checked={ps.dof} onChange={(e) => set('dof', e.target.checked)} />{$t('Profundidad de campo (fondo desenfocado)')}</label>
          {ps.dof && (
            <label className="f w"><span>{$t('Desenfoque')}</span>
              <input type="range" min={0} max={2} step={0.01} value={ps.aperture}
                onChange={(e) => live(() => { p.post.aperture = Number(e.target.value); })} onPointerUp={() => store.end()} onBlur={() => store.end()} />
              <output>{ps.aperture.toFixed(2)}</output><span />
            </label>
          )}
          <p className="note">{$t('El punto de foco se ajusta en cada cámara (campo «Foco») y se puede animar.')}</p>
        </>
      )}
      <label className="f"><span>{$t('Ambiente')}</span>
        <select value={ps.env} onChange={(e) => set('env', e.target.value as PostSettings['env'])}>
          <option value="estudio">{$t('Luz de estudio (reflejos realistas)')}</option><option value="none">{$t('Sin luz de ambiente')}</option>
        </select><span />
      </label>
    </>
  );
}

// ---------------- Escena ----------------
function ScenePanel() {
  const s = useStore();
  const p = s.project;
  const set = <K extends keyof Project>(k: K, v: Project[K]) => store.commit((pp) => { pp[k] = v; });
  const cams = p.objects.filter((o) => o.type === 'camara');
  const [cutCam, setCutCam] = useState('');
  const live = (fn: () => void) => { store.begin(); fn(); store.emit(); };
  const addCut = () => {
    const cam = cutCam || cams.find((c) => c.id !== p.cam)?.id || cams[0]?.id;
    if (!cam) return;
    const t = snap(p, store.time);
    store.commit((pp) => { pp.cuts = [...pp.cuts.filter((c) => Math.abs(c.t - t) > 1e-6), { t, cam }].sort((a, b) => a.t - b.t); });
  };
  const [physMsg, setPhysMsg] = useState('');
  const physCount = p.objects.filter((o) => isMesh(o.type) && Number(o.props.fisica) === 1).length;
  const simulate = async () => {
    setPhysMsg('Simulando…');
    try {
      store.begin();
      const r = await bakePhysics(store.project);
      store.end();
      store.setTime(store.time);
      setPhysMsg($t('Listo: {v0} objeto{v1}, {v2} fotogramas convertidos en claves.', { v0: r.bodies, v1: r.bodies === 1 ? '' : 's', v2: r.frames }));
    } catch (e) { store.end(); setPhysMsg($t('No se pudo simular: ') + (e as Error).message); }
  };
  const importAudio = async () => {
    const f = await pickFile('audio/*,.mp3,.wav,.m4a,.ogg,.aac');
    if (!f) return;
    const id = uid();
    await putAsset(id, { name: f.name, blob: f, kind: 'audio' });
    try { await decodeAsset(id); } catch {
      showDialog({ title: $t('No se pudo abrir el audio'), body: <p>{$t('Prueba con un archivo MP3 o WAV.')}</p>, actions: [{ label: $t('Cerrar') }] });
      return;
    }
    store.commit((pp) => { pp.audio = { asset: id, name: f.name.replace(/\.[^.]+$/, ''), offset: 0, volume: 1 }; });
  };
  const withAssets = async () => {
    const ids = [...new Set([...p.objects.flatMap((o) => (o.asset ? [o.asset] : [])), ...(p.audio ? [p.audio.asset] : [])])];
    return ids.length ? { ...p, assets: await packAssets(ids) } : p;
  };
  const loadRaw = async (raw: unknown) => {
    await unpackAssets((raw as { assets?: unknown })?.assets);
    return store.load(raw);
  };

  const copy = async () => {
    const json = JSON.stringify(await withAssets());
    try { await navigator.clipboard.writeText(json); showDialog({ title: $t('Proyecto copiado'), body: <p>{$t('Pégalo en otro dispositivo con «Pegar proyecto».')}</p>, actions: [{ label: $t('Listo'), primary: true }] }); }
    catch { showDialog({ title: $t('Copia el proyecto'), body: <textarea readOnly defaultValue={json} />, actions: [{ label: $t('Cerrar') }] }); }
  };
  const paste = () => {
    let text = '', err: HTMLParagraphElement | null = null;
    showDialog({
      title: $t('Pegar proyecto'),
      body: <><textarea placeholder={$t('Pega aquí el texto del proyecto')} onChange={(e) => { text = e.target.value; }} /><p className="note err" ref={(el) => { err = el; }} /></>,
      actions: [{ label: $t('Cancelar') }, {
        label: $t('Cargar'), primary: true, onClick: async () => {
          try { if (await loadRaw(JSON.parse(text))) return; } catch { /* abajo */ }
          if (err) err.textContent = $t('Ese texto no es un proyecto válido.');
          return false;
        },
      }],
    });
  };
  const openFile = async () => {
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try { if (await loadRaw(JSON.parse(await f.text()))) return; } catch { /* abajo */ }
    showDialog({ title: $t('No se pudo abrir'), body: <p>{$t('El archivo no es un proyecto válido.')}</p>, actions: [{ label: $t('Cerrar') }] });
  };

  return (
    <div className="pane">
      <div className="sec">{$t('Tiempo')}</div>
      <label className="f"><span>{$t('Duración')}</span>
        <input type="number" min={1} max={120} step={0.5} defaultValue={p.duration} key={'d' + p.duration}
          onBlur={(e) => set('duration', Math.max(1, Math.min(120, Number(e.target.value) || 6)))} /><span>{$t('s')}</span>
      </label>
      <label className="f"><span>{$t('FPS')}</span>
        <select value={p.fps} onChange={(e) => set('fps', Number(e.target.value))}>{[12, 24, 25, 30, 60].map((x) => <option key={x}>{x}</option>)}</select><span />
      </label>
      <div className="sec">{$t('Ambiente')}</div>
      <label className="f"><span>{$t('Fondo')}</span><input type="color" value={p.bg} onChange={(e) => { store.begin(); p.bg = e.target.value; store.emit(); }} onBlur={() => store.end()} /><span /></label>
      <label className="f"><span>{$t('Suelo')}</span><input type="color" value={p.ground} onChange={(e) => { store.begin(); p.ground = e.target.value; store.emit(); }} onBlur={() => store.end()} /><span /></label>
      <label className="f w"><span>{$t('Ambiente')}</span>
        <input type="range" min={0} max={2} step={0.05} value={p.amb} onChange={(e) => { store.begin(); p.amb = Number(e.target.value); store.emit(); }} onPointerUp={() => store.end()} />
        <output>{p.amb}</output><span />
      </label>
      <label className="f"><span>{$t('Sombras')}</span>
        <select value={p.shadow ? '1' : '0'} onChange={(e) => set('shadow', e.target.value === '1')}><option value="1">{$t('Activadas')}</option><option value="0">{$t('Desactivadas')}</option></select><span />
      </label>
      <label className="f"><span>{$t('Rejilla')}</span>
        <select value={p.grid ? '1' : '0'} onChange={(e) => set('grid', e.target.value === '1')}><option value="1">{$t('Visible')}</option><option value="0">{$t('Oculta')}</option></select><span />
      </label>
      <div className="sec">{$t('Estilo visual')}</div>
      <label className="f"><span>{$t('Estilo')}</span>
        <select value={p.style} onChange={(e) => set('style', e.target.value as RenderStyle)}>
          <option value="real">{$t('Realista')}</option><option value="anime">{$t('Anime (toon con contorno)')}</option>
        </select><span />
      </label>
      {p.style === 'anime' && (
        <>
          <label className="f w"><span>{$t('Contorno')}</span>
            <input type="range" min={0} max={0.012} step={0.0005} value={p.outline}
              onChange={(e) => live(() => { p.outline = Number(e.target.value); })} onPointerUp={() => store.end()} onBlur={() => store.end()} />
            <output>{(p.outline * 1000).toFixed(1)}</output><span />
          </label>
          <label className="f"><span>{$t('Color línea')}</span>
            <input type="color" value={p.outlineColor} onChange={(e) => live(() => { p.outlineColor = e.target.value; })} onBlur={() => store.end()} /><span />
          </label>
        </>
      )}
      <PostSection />
      <div className="sec">{$t('Cámara inicial')}</div>
      <label className="f"><span>{$t('Activa')}</span>
        <select value={p.cam ?? ''} onChange={(e) => set('cam', e.target.value || null)}>
          {cams.length ? cams.map((c) => <option key={c.id} value={c.id}>{c.name}</option>) : <option value="">{$t('Añade una cámara')}</option>}
        </select><span />
      </label>
      <div className="sec">{$t('Cortes de cámara')}</div>
      {p.cuts.map((c, i) => (
        <div className="cutrow" key={i}>
          <button onClick={() => store.setTime(c.t)} title={$t('Ir a este corte')}>{c.t.toFixed(2)} s</button>
          <select aria-label={$t('Cámara del corte')} value={c.cam} onChange={(e) => store.commit(() => { c.cam = e.target.value; })}>
            {cams.map((cc) => <option key={cc.id} value={cc.id}>{cc.name}</option>)}
          </select>
          <button onClick={() => store.commit((pp) => { pp.cuts = pp.cuts.filter((x) => x !== c); })}>{$t('Quitar')}</button>
        </div>
      ))}
      {cams.length > 1 ? (
        <div className="cutrow">
          <span className="note" style={{ margin: 0 }}>{$t('En el tiempo actual')}</span>
          <select aria-label={$t('Cámara para el nuevo corte')} value={cutCam} onChange={(e) => setCutCam(e.target.value)}>
            <option value="">{$t('Elegir cámara…')}</option>
            {cams.map((cc) => <option key={cc.id} value={cc.id}>{cc.name}</option>)}
          </select>
          <button onClick={addCut}>{$t('Cortar')}</button>
        </div>
      ) : <p className="note">{$t('Añade otra cámara para hacer cortes entre planos.')}</p>}
      <div className="sec">{$t('Audio (diálogo o música)')}</div>
      {p.audio ? (
        <>
          <p className="note" style={{ marginTop: 0 }}>{$t('«{v0}» · se escucha al reproducir y sale en el video.', { v0: p.audio.name })}</p>
          <label className="f"><span>{$t('Empieza en')}</span>
            <NumberInput value={p.audio.offset} onCommit={(v) => { store.begin(); p.audio!.offset = v; store.emit(); }} /><span>{$t('s')}</span>
          </label>
          <label className="f w"><span>{$t('Volumen')}</span>
            <input type="range" min={0} max={1} step={0.01} value={p.audio.volume}
              onChange={(e) => live(() => { p.audio!.volume = Number(e.target.value); })} onPointerUp={() => store.end()} onBlur={() => store.end()} />
            <output>{Math.round(p.audio.volume * 100)}%</output><span />
          </label>
          <div className="btns"><button onClick={importAudio}>{$t('Cambiar audio')}</button><button onClick={() => store.commit((pp) => { pp.audio = null; })}>{$t('Quitar audio')}</button></div>
        </>
      ) : (
        <div className="btns"><button onClick={importAudio}>{$t('Añadir audio (MP3, WAV, M4A)')}</button></div>
      )}
      <div className="sec">{$t('Física')}</div>
      <p className="note" style={{ marginTop: 0 }}>
        {$t('Marca objetos como «Dinámico» o «Estático» en sus Propiedades. Al simular, la caída y los choques se guardan como claves que puedes editar. {v0}', { v0: physCount ? $t(' Hay {v0} objeto{v1} dinámico{v2}.', { v0: physCount, v1: physCount === 1 ? '' : 's', v2: physCount === 1 ? '' : 's' }) : '' })}
      </p>
      <div className="btns"><button className="pri" onClick={simulate} disabled={!physCount}>{$t('Simular física')}</button></div>
      {physMsg && <p className="note">{physMsg}</p>}
      <div className="sec">{$t('Video')}</div>
      <label className="f"><span>{$t('Formato')}</span>
        <select value={p.fmt} onChange={(e) => set('fmt', e.target.value as VideoFormat)}>
          <option value="16:9">{$t('Horizontal 16:9')}</option><option value="9:16">{$t('Vertical 9:16')}</option><option value="1:1">{$t('Cuadrado 1:1')}</option>
        </select><span />
      </label>
      <div className="sec">{$t('Proyecto')}</div>
      <div className="btns">
        <button onClick={async () => downloadBlob(new Blob([JSON.stringify(await withAssets())], { type: 'application/json' }), 'proyecto-animacion.json')}>{$t('Guardar archivo')}</button>
        <button onClick={openFile}>{$t('Abrir archivo')}</button>
        <button onClick={copy}>{$t('Copiar proyecto')}</button>
        <button onClick={paste}>{$t('Pegar proyecto')}</button>
        <button onClick={() => showDialog({ title: $t('¿Empezar un proyecto vacío?'), body: <p>{$t('Puedes deshacerlo con el botón Deshacer.')}</p>, actions: [{ label: $t('Cancelar') }, { label: $t('Vaciar'), primary: true, onClick: () => store.replace(blankProject()) }] })}>{$t('Proyecto vacío')}</button>
        <button onClick={() => store.replace(sampleProject())}>{$t('Escena de ejemplo')}</button>
      </div>
      <p className="note">{$t('El proyecto se guarda solo en este dispositivo. Usa «Guardar archivo» para tener una copia o pasarlo a otro dispositivo; incluye tus personajes y el audio.')}</p>
    </div>
  );
}

// ---------------- Panel lateral ----------------
const TABS: [Tab, string][] = [['obj', $t('Objetos')], ['prop', $t('Propiedades')], ['esc', $t('Escena')], ['nube', $t('Nube')]];

export function SidePanel() {
  const s = useStore();
  return (
    <aside className="side">
      <nav className="tabs">
        {TABS.map(([k, l]) => <button key={k} className={s.tab === k ? 'on' : ''} onClick={() => store.set('tab', k)}>{l}</button>)}
      </nav>
      {s.tab === 'obj' && <ObjectsPanel />}
      {s.tab === 'prop' && <PropsPanel />}
      {s.tab === 'esc' && <ScenePanel />}
      {s.tab === 'nube' && <CloudPanel />}
    </aside>
  );
}
