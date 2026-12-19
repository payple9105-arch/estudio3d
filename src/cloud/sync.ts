// Sincronización con la nube: conectar con un código, guardar y abrir proyectos, versiones y archivos.
import { useSyncExternalStore } from 'react';
import type { Project } from '../engine/types';
import { getAsset, kindOf, listAssets, putAsset, type AssetMeta } from '../storage/idb';
import { store } from '../store/store';
import { api, CloudError, normalizeCode, type CloudAsset } from './api';
import { currentSession, onSession } from './auth';

interface CloudState {
  code: string | null;      // nube con código (null si se usa la cuenta)
  email: string | null;     // cuenta con sesión iniciada
  lastCode: string | null;  // último código usado, para ofrecer pasarlo a la cuenta
  projectId: string | null;
  projectName: string;
  base: string | null;      // updated_at de la última versión de la nube que conocemos
  autosave: boolean;
  status: string;           // texto para la interfaz
  busy: boolean;
  conflict: boolean;
  uploaded: string[];       // archivos que ya están en esta nube
}

const KEY = 'estudio3d.nube';
let state: CloudState = { code: null, email: null, lastCode: null, projectId: null, projectName: 'Mi animación', base: null, autosave: true, status: '', busy: false, conflict: false, uploaded: [] };
try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), status: '', busy: false }; } catch { /* sin guardado */ }

const ls = new Set<() => void>();
function set(p: Partial<CloudState>) {
  state = { ...state, ...p };
  try {
    const { code, email, lastCode, projectId, projectName, base, autosave, uploaded } = state;
    localStorage.setItem(KEY, JSON.stringify({ code, email, lastCode, projectId, projectName, base, autosave, uploaded }));
  } catch { /* sin guardado */ }
  ls.forEach((f) => f());
}
export const cloud = () => state;
/** ¿Hay una nube disponible (cuenta con sesión o código)? */
export const connected = () => !!state.code || !!state.email;

// Al entrar o salir de la cuenta cambia la nube que se usa.
onSession(() => {
  const email = currentSession()?.user.email ?? null;
  if (email === state.email) return;
  if (email) set({ email, lastCode: state.code ?? state.lastCode, code: null, projectId: null, base: null, conflict: false, uploaded: [], status: `Entraste como ${email}.` });
  else set({ email: null, projectId: null, base: null, uploaded: [] });
});
export function useCloud() {
  return useSyncExternalStore((f) => { ls.add(f); return () => { ls.delete(f); }; }, () => state);
}

const msg = (e: unknown) => (e instanceof CloudError ? e.message : 'Algo falló con la nube.');
async function task<T>(label: string, fn: () => Promise<T>): Promise<T> {
  set({ busy: true, status: label });
  try {
    const r = await fn();
    set({ busy: false });
    return r;
  } catch (e) {
    set({ busy: false, status: msg(e) });
    throw e;
  }
}

const projectAssets = (p: Project) => [...new Set([...p.objects.flatMap((o) => (o.asset ? [o.asset] : [])), ...(p.audio ? [p.audio.asset] : [])])];

// ---------- conexión ----------
export async function connect(rawCode: string, create: boolean) {
  const code = normalizeCode(rawCode);
  await task(create ? 'Creando tu nube…' : 'Conectando…', async () => {
    if (create) await api.create(code);
    else if (!(await api.check(code))) throw new CloudError('nube_no_encontrada');
  });
  set({ code, lastCode: code, projectId: null, base: null, conflict: false, uploaded: [], status: create ? 'Nube creada. Guarda el código en un lugar seguro.' : 'Conectado.' });
}
export function disconnect() {
  set({ code: null, projectId: null, base: null, conflict: false, uploaded: [], status: 'Este dispositivo ya no está conectado a la nube.' });
}

// ---------- archivos ----------
async function uploadMissing(code: string | null, ids: string[]) {
  const done = new Set(state.uploaded);
  const todo = ids.filter((id) => !done.has(id));
  for (let i = 0; i < todo.length; i++) {
    const id = todo[i], a = await getAsset(id);
    if (!a) continue;
    set({ status: `Subiendo archivos (${i + 1} de ${todo.length}): ${a.name}` });
    await api.uploadAsset(code, id, a.blob);
    await api.registerAsset(code, { id, kind: kindOf(a), name: a.name, size: a.blob.size, meta: (a.meta ?? {}) as Record<string, unknown> });
    done.add(id);
    set({ uploaded: [...done] });
  }
}

async function downloadMissing(code: string | null, ids: string[]) {
  const missing: string[] = [];
  for (const id of ids) if (!(await getAsset(id))) missing.push(id);
  if (!missing.length) return;
  const info = new Map((await api.listAssets(code)).map((a) => [a.id, a]));
  for (let i = 0; i < missing.length; i++) {
    const id = missing[i], a = info.get(id);
    set({ status: `Bajando archivos (${i + 1} de ${missing.length})${a ? ': ' + a.name : ''}` });
    const blob = await api.downloadAsset(code, id);
    await putAsset(id, { name: a?.name ?? id, blob, kind: a?.kind, meta: (a?.meta ?? {}) as AssetMeta });
  }
  set({ uploaded: [...new Set([...state.uploaded, ...missing])] });
}

// ---------- proyectos ----------
export async function saveToCloud(opts: { force?: boolean; asNew?: boolean; quiet?: boolean } = {}) {
  if (!connected()) return;
  const code = state.code;
  const p = store.project;
  await task(opts.quiet ? 'Guardando en la nube…' : 'Guardando en la nube…', async () => {
    await uploadMissing(code, projectAssets(p));
    try {
      const id = opts.asNew ? null : state.projectId;
      const r = await api.saveProject(code, id, state.projectName, p, opts.asNew ? null : state.base, opts.force);
      set({ projectId: r.id, base: r.updated_at, conflict: false, status: `Guardado en la nube a las ${new Date(r.updated_at).toLocaleTimeString()}.` });
    } catch (e) {
      if (e instanceof CloudError && e.code === 'conflicto') set({ conflict: true, autosave: false });
      if (e instanceof CloudError && e.code === 'proyecto_no_encontrado') set({ projectId: null, base: null });
      throw e;
    }
  });
}

export async function openFromCloud(id: string) {
  if (!connected()) return;
  const code = state.code;
  await task('Abriendo desde la nube…', async () => {
    const row = await api.getProject(code, id);
    const raw = row.data as Project;
    await downloadMissing(code, projectAssets(raw));
    if (!store.load(raw)) throw new CloudError('proyecto_invalido', 'El proyecto de la nube no se pudo leer.');
    set({ projectId: id, projectName: row.name, base: row.updated_at, conflict: false, status: `Abierto «${row.name}» desde la nube.` });
  });
}

export const listProjects = () => (connected() ? api.listProjects(state.code) : Promise.resolve([]));
export async function deleteFromCloud(id: string) {
  if (!connected()) return;
  await task('Borrando…', () => api.deleteProject(state.code, id));
  if (state.projectId === id) set({ projectId: null, base: null });
  set({ status: 'Proyecto borrado de la nube.' });
}
export const setProjectName = (name: string) => set({ projectName: name });
export const setAutosave = (v: boolean) => set({ autosave: v });

// ---------- versiones ----------
export async function saveVersion(label: string) {
  if (!connected()) return;
  if (!state.projectId) await saveToCloud();
  await task('Guardando versión…', () => api.saveVersion(state.code, state.projectId!, label, store.project));
  set({ status: `Versión «${label}» guardada.` });
}
export const listVersions = () => (connected() && state.projectId ? api.listVersions(state.code, state.projectId) : Promise.resolve([]));
export async function restoreVersion(id: string, label: string) {
  if (!connected()) return;
  await task('Recuperando versión…', async () => {
    const data = (await api.getVersion(state.code, id)) as Project;
    await downloadMissing(state.code, projectAssets(data));
    store.load(data);
  });
  set({ status: `Recuperada la versión «${label}». Puedes deshacer si no era la que querías.` });
}

// ---------- biblioteca de la nube ----------
export async function cloudLibrary(): Promise<CloudAsset[]> {
  if (!connected()) return [];
  const local = new Set((await listAssets()).map((a) => a.id));
  return (await api.listAssets(state.code)).filter((a) => !local.has(a.id));
}
export async function fetchCloudAsset(a: CloudAsset) {
  if (!connected()) return;
  await task(`Bajando ${a.name}…`, async () => {
    const blob = await api.downloadAsset(state.code, a.id);
    await putAsset(a.id, { name: a.name, blob, kind: a.kind, meta: a.meta as AssetMeta });
  });
  set({ status: `«${a.name}» está en tu biblioteca.` });
}

// ---------- guardado automático ----------
let timer = 0, lastVersion = -1;
export function startAutosave() {
  store.subscribe(() => {
    if (store.dataVersion === lastVersion) return;
    lastVersion = store.dataVersion;
    clearTimeout(timer);
    if (!connected() || !state.projectId || !state.autosave || state.conflict) return;
    timer = window.setTimeout(() => {
      if (state.busy || !navigator.onLine) return;
      saveToCloud({ quiet: true }).catch(() => { /* el estado ya muestra el error */ });
    }, 15000);
  });
}

// ---------- cuenta ----------
/** Pasa la nube con código (proyectos, versiones y archivos) a la cuenta con sesión iniciada. */
export async function claimCode(rawCode: string) {
  const code = normalizeCode(rawCode);
  const r = await task('Pasando tu nube a la cuenta…', () => api.claim(code));
  set({ lastCode: null, uploaded: [], status: `Listo: tus proyectos y ${r.files} archivo${r.files === 1 ? '' : 's'} ahora están en tu cuenta.` });
}
/** Espacio usado en la nube, en bytes. */
export const usage = () => (connected() ? api.usage(state.code) : Promise.resolve(0));
