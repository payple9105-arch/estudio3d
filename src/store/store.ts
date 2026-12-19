// Estado de la app. El proyecto se modifica dentro de transacciones (begin/end o commit),
// que guardan una instantánea para deshacer y avisan a la interfaz.
import { useSyncExternalStore } from 'react';
import { History } from '../engine/history';
import { snap } from '../engine/evaluate';
import { blankProject, normalizeProject } from '../engine/sample';
import type { Project, SceneObject } from '../engine/types';
import { saveProject } from '../storage/idb';

export type GizmoMode = 'translate' | 'rotate' | 'scale';
export type Tab = 'obj' | 'prop' | 'esc' | 'nube';
export interface SelKey { k: string; t: number } // k = '*' para todas las pistas

type Listener = () => void;

class Store {
  project: Project = blankProject();
  time = 0;
  playing = false;
  sel: string | null = null;
  bone: string | null = null;
  /** Claves seleccionadas en la línea de tiempo (k = '*' = todas las pistas en ese tiempo). */
  selKeys: SelKey[] = [];
  /** Selección múltiple activa (para pantallas táctiles sin tecla Mayúsculas). */
  multi = false;
  onion = false;
  clipboard: import('../engine/types').KeyClip | null = null;
  autoKey = true;
  loop = true;
  viewCam = false;
  mode: GizmoMode = 'translate';
  tab: Tab = 'obj';
  /** IK activo: miembro del personaje ('manoI', 'pieD'…) o hueso de un modelo. */
  ik: string | null = null;
  tlView: 'keys' | 'curves' = 'keys';
  curveKey: string | null = null;
  version = 0;
  /** Sube solo cuando cambian los datos del proyecto (no la selección ni la interfaz). */
  dataVersion = 0;

  readonly history = new History<Project>();
  private editing = false;
  private dataL = new Set<Listener>();
  private timeL = new Set<Listener>();
  private saveTimer = 0;

  subscribe = (f: Listener) => { this.dataL.add(f); return () => { this.dataL.delete(f); }; };
  subscribeTime = (f: Listener) => { this.timeL.add(f); return () => { this.timeL.delete(f); }; };

  /** Avisa a la interfaz de un cambio (de datos o de estado de la interfaz). */
  emit(save = false) {
    this.version++;
    if (save) this.dataVersion++;
    this.dataL.forEach((f) => f());
    if (save) this.scheduleSave();
  }
  private scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => saveProject(this.project), 400);
  }

  get selected(): SceneObject | undefined { return this.project.objects.find((o) => o.id === this.sel); }
  obj(id: string | null) { return this.project.objects.find((o) => o.id === id); }

  // ---- transacciones ----
  begin() {
    if (this.editing) return;
    this.history.push(this.project);
    this.editing = true;
  }
  end() {
    if (!this.editing) return;
    this.editing = false;
    this.emit(true);
  }
  commit(fn: (p: Project) => void) {
    this.begin();
    fn(this.project);
    this.end();
  }
  undo() { this.editing = false; const p = this.history.undo(this.project); if (p) this.replace(p, false); }
  redo() { this.editing = false; const p = this.history.redo(this.project); if (p) this.replace(p, false); }

  /** Cambia el proyecto entero (cargar, pegar, nuevo). */
  replace(p: Project, recordHistory = true) {
    if (recordHistory) this.history.push(this.project);
    this.project = p;
    if (!this.obj(this.sel)) { this.sel = null; this.bone = null; this.ik = null; }
    this.selKeys = [];
    if (this.time > p.duration) this.time = p.duration;
    this.emit(true);
    this.timeL.forEach((f) => f());
  }
  load(raw: unknown): boolean {
    const p = normalizeProject(raw);
    if (!p) return false;
    this.replace(p);
    return true;
  }

  // ---- tiempo ----
  setTime(t: number, snapToFrame = true) {
    const p = this.project;
    this.time = snapToFrame ? snap(p, t) : Math.min(p.duration, Math.max(0, t));
    this.timeL.forEach((f) => f());
  }
  /** Avanza la reproducción (lo llama el bucle de render). */
  tick(dt: number) {
    if (!this.playing) return;
    let t = this.time + dt;
    if (t >= this.project.duration) {
      if (this.loop) t = 0;
      else { t = this.project.duration; this.playing = false; this.emit(); }
    }
    this.time = t;
    this.timeL.forEach((f) => f());
  }
  togglePlay() {
    this.playing = !this.playing;
    if (this.playing && this.time >= this.project.duration) this.time = 0;
    this.emit();
  }

  // ---- interfaz ----
  select(id: string | null, bone: string | null = null) {
    this.sel = id; this.bone = bone; this.selKeys = []; this.ik = null; this.curveKey = null; this.emit();
  }
  set<K extends 'autoKey' | 'loop' | 'viewCam' | 'mode' | 'tab' | 'bone' | 'selKeys' | 'ik' | 'tlView' | 'curveKey' | 'multi' | 'onion' | 'clipboard'>(k: K, v: Store[K]) {
    (this as Store)[k] = v;
    this.emit();
  }
}

export const store = new Store();

/** Vuelve a dibujar el componente cuando cambian los datos. */
export function useStore(): Store {
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
}

/** Tiempo actual; con `everyFrames` se limita la frecuencia durante la reproducción. */
export function useTime(everyFrames = 1): number {
  return useSyncExternalStore(
    (f) => {
      let n = 0;
      return store.subscribeTime(() => { if (!store.playing || ++n % everyFrames === 0) f(); });
    },
    () => (store.playing && everyFrames > 1 ? Math.round(store.time * 15) / 15 : store.time),
  );
}
