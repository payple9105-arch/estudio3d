// Creador de personajes: vista previa 3D que gira y opciones de cuerpo, cara, pelo, ropa y accesorios.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ACC_LABELS, BODY_LABELS, BOTTOM_LABELS, BROW_LABELS, CLOTH_COLORS, DEFAULT_DESIGN, EYE_COLORS, EYE_LABELS, HAIR_COLORS, HAIR_LABELS,
  MOUTH_LABELS, SHOE_LABELS, SKIN_TONES, STYLE_LABELS, TEMPLATES, TOP_LABELS, charLayoutHeight, normalizeDesign, randomDesign,
  type Accessory, type CharDesign,
} from '../engine/character';
import { makeObject } from '../engine/objects';
import { buildCharacterModel, type CharRig } from '../render/character';
import { store } from '../store/store';
import { $t } from '../i18n';

// ---------- abrir y cerrar ----------
let target: { id: string | null } | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
/** Abre el creador. Con id edita ese personaje; sin id crea uno nuevo. */
export function openCreator(id: string | null = null) { target = { id }; emit(); }
function closeCreator() { target = null; emit(); }

// ---------- personajes guardados ----------
interface Saved { id: string; name: string; skin: string; color: string; design: CharDesign }
const SAVED_KEY = 'estudio3d.personajes';
function loadSaved(): Saved[] {
  try { return (JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as Saved[]).map((s) => ({ ...s, design: normalizeDesign(s.design) })); } catch { return []; }
}
function storeSaved(list: Saved[]) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch { /* sin espacio */ } }

interface Look { name: string; skin: string; color: string; design: CharDesign }

// ---------- vista previa 3D ----------
class Preview {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  holder = new THREE.Group();
  rig: CharRig | null = null;
  outline: OutlineEffect | null = null;
  yaw = 0.35; spin = true; zoom = 0; zoomTarget = 0; height = 1.8;
  raf = 0; t0 = performance.now(); nextBlink = 2;
  ramp: THREE.DataTexture;
  constructor(private canvas: HTMLCanvasElement, private anime: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.ramp = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
    this.ramp.needsUpdate = true;
    if (anime) this.outline = new OutlineEffect(this.renderer, { defaultThickness: 0.0035, defaultColor: [0.08, 0.07, 0.1] });
    else {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pm.fromScene(new RoomEnvironment(this.renderer), 0.04).texture;
      pm.dispose();
    }
    this.scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2438, anime ? 1.7 : 0.6));
    const key = new THREE.DirectionalLight(0xffffff, anime ? 2.4 : 2.2);
    key.position.set(1.6, 3, 2.4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera; sc.left = sc.bottom = -1.5; sc.right = sc.top = 1.5;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xff9ad0, 1.2); rim.position.set(-2, 2, -2.5); this.scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.receiveShadow = true; this.scene.add(floor);
    this.scene.add(this.holder);
    this.loop();
  }
  mat = (color: THREE.ColorRepresentation, o: { roughness?: number; metal?: number; side?: THREE.Side; basic?: boolean } = {}) =>
    o.basic ? new THREE.MeshBasicMaterial({ color })
      : this.anime ? new THREE.MeshToonMaterial({ color, gradientMap: this.ramp, side: o.side })
      : new THREE.MeshStandardMaterial({ color, roughness: o.roughness ?? 0.5, metalness: o.metal ?? 0, side: o.side });
  set(l: Look) {
    this.holder.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) { m.geometry.dispose(); const mm = m.material as THREE.MeshStandardMaterial; mm.map?.dispose(); mm.dispose(); }
    });
    this.holder.clear();
    this.rig = buildCharacterModel(this.holder, l.design, l.skin, l.color, this.mat);
    this.holder.traverse((c) => { (c as THREE.Mesh).castShadow = !!(c as THREE.Mesh).isMesh; });
    this.height = charLayoutHeight(l.design);
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.resize();
    const t = (performance.now() - this.t0) / 1000;
    if (this.spin) this.yaw += 0.004;
    this.holder.rotation.y = this.yaw;
    this.zoom += (this.zoomTarget - this.zoom) * 0.12;
    const b = this.rig?.bones;
    if (b) {
      const breathe = Math.sin(t * 1.6);
      b.get('pecho')!.rotation.x = -0.02 * breathe;
      b.get('brazoI')!.rotation.z = 0.12 + 0.015 * breathe;
      b.get('brazoD')!.rotation.z = -0.12 - 0.015 * breathe;
      b.get('cabeza')!.rotation.y = 0.12 * Math.sin(t * 0.5);
      if (t > this.nextBlink + 0.14) this.nextBlink = t + 2 + Math.random() * 3;
      this.rig?.face?.set(0, t > this.nextBlink ? 1 : 0, 0);
    }
    // Encuadre: cuerpo entero (zoom 0) o cara (zoom 1).
    const H = this.height, fullD = (H * 2.75) / Math.max(0.55, Math.min(1, this.cam.aspect)), faceY = H * 0.93, faceD = 1.15 + 0.25 * (H - 1.6);
    const y = H * 0.47 + (faceY - H * 0.47) * this.zoom, dist = fullD + (faceD - fullD) * this.zoom;
    this.cam.position.set(0, y + 0.08 * (1 - this.zoom), dist);
    this.cam.lookAt(0, y, 0);
    if (this.outline) this.outline.render(this.scene, this.cam);
    else this.renderer.render(this.scene, this.cam);
  };
  dispose() {
    cancelAnimationFrame(this.raf);
    this.set({ name: '', skin: '#fff', color: '#fff', design: DEFAULT_DESIGN });
    this.holder.clear();
    this.renderer.dispose();
  }
}

// ---------- controles ----------
function Chips<K extends string>({ value, labels, onPick, multi }: { value: K | K[]; labels: Record<K, string>; onPick: (k: K) => void; multi?: boolean }) {
  const on = (k: K) => (multi ? (value as K[]).includes(k) : value === k);
  return (
    <div className="chips" role={multi ? 'group' : 'radiogroup'}>
      {(Object.keys(labels) as K[]).map((k) => (
        <button key={k} className={on(k) ? 'on' : ''} role={multi ? undefined : 'radio'} aria-checked={multi ? undefined : on(k)} aria-pressed={multi ? on(k) : undefined} onClick={() => onPick(k)}>{labels[k]}</button>
      ))}
    </div>
  );
}
function Swatches({ value, colors, onPick, label }: { value: string; colors: string[]; onPick: (c: string) => void; label: string }) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {colors.map((c) => <button key={c} className={c.toLowerCase() === value.toLowerCase() ? 'on' : ''} style={{ background: c }} onClick={() => onPick(c)} aria-label={c} />)}
      <label className="sw-own" title={$t('Otro color')}><input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label={$t('Otro color')} /><span>+</span></label>
    </div>
  );
}
function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="cslider"><span>{label}</span>
      <input type="range" min={min} max={max} step={0.01} value={value} onChange={(e) => onChange(Number(e.target.value))}
        style={{ ['--p' as string]: `${((value - min) / (max - min)) * 100}%` }} />
    </label>
  );
}
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <button className={`toggle${value ? ' on' : ''}`} aria-pressed={value} onClick={() => onChange(!value)}><i />{label}</button>;
}
const Group = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="cgroup"><h4>{title}</h4>{children}</section>;

type Tab = 'base' | 'cuerpo' | 'cara' | 'pelo' | 'ropa' | 'extras';
const TABS: [Tab, string][] = [['base', $t('Plantillas')], ['cuerpo', $t('Cuerpo')], ['cara', $t('Cara')], ['pelo', $t('Pelo')], ['ropa', $t('Ropa')], ['extras', $t('Accesorios')]];

// ---------- pantalla ----------
function Creator({ id }: { id: string | null }) {
  const editing = id ? store.obj(id) : undefined;
  const [look, setLook] = useState<Look>(() => editing
    ? { name: editing.name, skin: String(editing.props.skin ?? '#f0c5a0'), color: String(editing.props.color ?? '#3f6fd1'), design: normalizeDesign(editing.design) }
    : { name: $t('Personaje'), skin: TEMPLATES[0].skin, color: TEMPLATES[0].color, design: normalizeDesign(TEMPLATES[0].design) });
  const [tab, setTab] = useState<Tab>(editing ? 'cuerpo' : 'base');
  const [saved, setSaved] = useState<Saved[]>(loadSaved);
  const [faceView, setFaceView] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const prev = useRef<Preview | null>(null);

  useEffect(() => {
    let p: Preview | null = null;
    try { p = new Preview(canvas.current!, store.project.style === 'anime'); } catch { /* sin WebGL: sin vista previa */ }
    prev.current = p;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCreator(); };
    addEventListener('keydown', esc);
    return () => { removeEventListener('keydown', esc); p?.dispose(); prev.current = null; };
  }, []);
  useEffect(() => { prev.current?.set(look); }, [look.design, look.skin, look.color]);
  useEffect(() => { if (prev.current) prev.current.zoomTarget = faceView ? 1 : 0; }, [faceView]);

  const d = look.design;
  const setD = (patch: Partial<CharDesign>) => setLook((l) => ({ ...l, design: { ...l.design, ...patch } }));
  const toggleAcc = (a: Accessory) => setD({ acc: d.acc.includes(a) ? d.acc.filter((x) => x !== a) : [...d.acc, a] });

  // girar con el dedo o el ratón
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const onDown = (e: React.PointerEvent) => { const p = prev.current; if (!p) return; p.spin = false; drag.current = { x: e.clientX, yaw: p.yaw }; (e.target as Element).setPointerCapture(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { const p = prev.current; if (p && drag.current) p.yaw = drag.current.yaw + (e.clientX - drag.current.x) * 0.012; };
  const onUp = () => { drag.current = null; };

  const apply = () => {
    if (editing) {
      store.commit(() => {
        const o = store.obj(editing.id);
        if (!o) return;
        o.design = look.design; o.name = look.name.trim() || o.name;
        o.props.skin = look.skin; o.props.color = look.color;
      });
    } else {
      const o = makeObject('personaje', look.name.trim() || $t('Personaje'), { skin: look.skin, color: look.color });
      o.design = look.design;
      const n = store.project.objects.filter((x) => x.type === 'personaje').length;
      o.props.px = n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1.1 : 0;
      store.commit((p) => p.objects.push(o));
      store.select(o.id);
      store.set('tab', 'prop');
    }
    closeCreator();
  };
  const saveToLibrary = () => {
    const list = [{ id: Math.random().toString(36).slice(2, 10), name: look.name.trim() || $t('Personaje'), skin: look.skin, color: look.color, design: look.design }, ...saved].slice(0, 40);
    setSaved(list); storeSaved(list);
  };
  const removeSaved = (sid: string) => { const list = saved.filter((s) => s.id !== sid); setSaved(list); storeSaved(list); };
  const surprise = () => { const r = randomDesign(); setLook((l) => ({ ...l, ...r })); };

  return (
    <div className="creator" role="dialog" aria-modal="true" aria-label={$t('Creador de personajes')}>
      <header className="cr-top">
        <button className="ghost" onClick={closeCreator}>{$t('Cancelar')}</button>
        <h2>{editing ? $t('Editar personaje') : $t('Nuevo personaje')}</h2>
        <button className="pri" onClick={apply}>{editing ? $t('Aplicar cambios') : $t('Crear personaje')}</button>
      </header>
      <div className="cr-body">
        <div className="cr-stage">
          <canvas ref={canvas} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} aria-label={$t('Vista previa del personaje. Arrastra para girarlo.')} />
          <div className="cr-stage-tools">
            <div className="seg-mini">
              <button className={!faceView ? 'on' : ''} onClick={() => setFaceView(false)}>{$t('Cuerpo')}</button>
              <button className={faceView ? 'on' : ''} onClick={() => setFaceView(true)}>{$t('Cara')}</button>
            </div>
            <button className="ghost" onClick={surprise}>{$t('Sorpréndeme')}</button>
          </div>
          <input className="cr-name" value={look.name} onChange={(e) => setLook((l) => ({ ...l, name: e.target.value }))} aria-label={$t('Nombre del personaje')} maxLength={40} />
        </div>
        <div className="cr-panel">
          <nav className="cr-tabs" role="tablist">
            {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
          </nav>
          <div className="cr-opts">
            {tab === 'base' && (
              <>
                <Group title={$t('Empieza desde una plantilla')}>
                  <div className="tpl-grid">
                    {TEMPLATES.map((tp) => {
                      const dd = normalizeDesign(tp.design);
                      return (
                        <button key={tp.id} className="tpl" onClick={() => setLook((l) => ({ ...l, name: tp.name, skin: tp.skin, color: tp.color, design: dd }))}>
                          <span className="tpl-dots"><i style={{ background: dd.hairColor }} /><i style={{ background: tp.skin }} /><i style={{ background: tp.color }} /><i style={{ background: dd.bottomColor }} /></span>
                          <b>{tp.name}</b><small>{STYLE_LABELS[dd.style]} · {HAIR_LABELS[dd.hair]}</small>
                        </button>
                      );
                    })}
                  </div>
                </Group>
                <Group title={$t('Mis personajes')}>
                  {saved.length ? (
                    <div className="tpl-grid">
                      {saved.map((sv) => (
                        <div key={sv.id} className="tpl saved">
                          <button onClick={() => setLook({ name: sv.name, skin: sv.skin, color: sv.color, design: sv.design })}>
                            <span className="tpl-dots"><i style={{ background: sv.design.hairColor }} /><i style={{ background: sv.skin }} /><i style={{ background: sv.color }} /><i style={{ background: sv.design.bottomColor }} /></span>
                            <b>{sv.name}</b><small>{STYLE_LABELS[sv.design.style]}</small>
                          </button>
                          <button className="x" onClick={() => removeSaved(sv.id)} aria-label={$t('Quitar «{v0}» de mis personajes', { v0: sv.name })}>×</button>
                        </div>
                      ))}
                    </div>
                  ) : <p className="note">{$t('Guarda un diseño para reutilizarlo en cualquier proyecto.')}</p>}
                  <button onClick={saveToLibrary}>{$t('Guardar este diseño en mis personajes')}</button>
                </Group>
              </>
            )}
            {tab === 'cuerpo' && (
              <>
                <Group title={$t('Estilo')}><Chips value={d.style} labels={STYLE_LABELS} onPick={(style) => setD({ style, eyes: style === 'realista' ? 'realistas' : d.eyes === 'realistas' ? 'grandes' : d.eyes })} /></Group>
                <Group title={$t('Tipo de cuerpo')}><Chips value={d.body} labels={BODY_LABELS} onPick={(body) => setD({ body })} /></Group>
                <Group title={$t('Piel')}><Swatches value={look.skin} colors={SKIN_TONES} onPick={(skin) => setLook((l) => ({ ...l, skin }))} label={$t('Piel')} /></Group>
                <Group title={$t('Proporciones')}>
                  <Slider label={$t('Altura')} value={d.height} min={0.75} max={1.2} onChange={(height) => setD({ height })} />
                  <Slider label={$t('Complexión')} value={d.build} min={0.75} max={1.45} onChange={(build) => setD({ build })} />
                  <Slider label={$t('Hombros')} value={d.shoulders} min={0.8} max={1.3} onChange={(shoulders) => setD({ shoulders })} />
                  <Slider label={$t('Caderas')} value={d.hips} min={0.8} max={1.3} onChange={(hips) => setD({ hips })} />
                  <Slider label={$t('Piernas')} value={d.legs} min={0.8} max={1.25} onChange={(legs) => setD({ legs })} />
                  <Slider label={$t('Cabeza')} value={d.head} min={0.8} max={1.35} onChange={(head) => setD({ head })} />
                </Group>
              </>
            )}
            {tab === 'cara' && (
              <>
                <Group title={$t('Ojos')}><Chips value={d.eyes} labels={EYE_LABELS} onPick={(eyes) => setD({ eyes })} /></Group>
                <Group title={$t('Color de ojos')}><Swatches value={d.eyeColor} colors={EYE_COLORS} onPick={(eyeColor) => setD({ eyeColor })} label={$t('Color de ojos')} /></Group>
                <Slider label={$t('Tamaño de ojos')} value={d.eyeSize} min={0.7} max={1.35} onChange={(eyeSize) => setD({ eyeSize })} />
                <Group title={$t('Cejas')}><Chips value={d.brows} labels={BROW_LABELS} onPick={(brows) => setD({ brows })} /></Group>
                <Group title={$t('Boca')}><Chips value={d.mouth} labels={MOUTH_LABELS} onPick={(mouth) => setD({ mouth })} /></Group>
                <Group title={$t('Detalles')}>
                  <div className="chips">
                    <Toggle label={$t('Rubor')} value={d.blush} onChange={(blush) => setD({ blush })} />
                    <Toggle label={$t('Pecas')} value={d.freckles} onChange={(freckles) => setD({ freckles })} />
                    <Toggle label={$t('Cicatriz')} value={d.scar} onChange={(scar) => setD({ scar })} />
                    <Toggle label={$t('Orejas de elfo')} value={d.elfEars} onChange={(elfEars) => setD({ elfEars })} />
                  </div>
                </Group>
              </>
            )}
            {tab === 'pelo' && (
              <>
                <Group title={$t('Peinado')}><Chips value={d.hair} labels={HAIR_LABELS} onPick={(hair) => setD({ hair })} /></Group>
                <Group title={$t('Color de pelo')}><Swatches value={d.hairColor} colors={HAIR_COLORS} onPick={(hairColor) => setD({ hairColor })} label={$t('Color de pelo')} /></Group>
                <Slider label={$t('Largo del pelo')} value={d.hairLength} min={0.6} max={1.6} onChange={(hairLength) => setD({ hairLength })} />
                <div className="chips"><Toggle label={$t('Mechón rebelde')} value={d.ahoge} onChange={(ahoge) => setD({ ahoge })} /></div>
              </>
            )}
            {tab === 'ropa' && (
              <>
                <Group title={$t('Parte de arriba')}><Chips value={d.top} labels={TOP_LABELS} onPick={(top) => setD({ top })} /></Group>
                <Group title={$t('Color principal')}><Swatches value={look.color} colors={CLOTH_COLORS} onPick={(color) => setLook((l) => ({ ...l, color }))} label={$t('Color principal')} /></Group>
                <Group title={$t('Color de detalles')}><Swatches value={d.topColor2} colors={CLOTH_COLORS} onPick={(topColor2) => setD({ topColor2 })} label={$t('Color de detalles')} /></Group>
                <Group title={$t('Parte de abajo')}><Chips value={d.bottom} labels={BOTTOM_LABELS} onPick={(bottom) => setD({ bottom })} /></Group>
                <Swatches value={d.bottomColor} colors={CLOTH_COLORS} onPick={(bottomColor) => setD({ bottomColor })} label={$t('Color de la parte de abajo')} />
                <Group title={$t('Calzado')}><Chips value={d.shoes} labels={SHOE_LABELS} onPick={(shoes) => setD({ shoes })} /></Group>
                <Swatches value={d.shoesColor} colors={CLOTH_COLORS} onPick={(shoesColor) => setD({ shoesColor })} label={$t('Color del calzado')} />
              </>
            )}
            {tab === 'extras' && (
              <>
                <Group title={$t('Accesorios (puedes elegir varios)')}><Chips value={d.acc} labels={ACC_LABELS} onPick={toggleAcc} multi /></Group>
                <Group title={$t('Color de accesorios')}><Swatches value={d.accColor} colors={[...CLOTH_COLORS, '#2b2420', '#c9ccd3']} onPick={(accColor) => setD({ accColor })} label={$t('Color de accesorios')} /></Group>
                <p className="note">{$t('Los cuernos, las cadenas y la capa se mueven con el personaje cuando lo animas.')}</p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CreatorHost() {
  const t = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => target);
  return t ? <Creator key={String(t.id)} id={t.id} /> : null;
}
