// Guardado local con IndexedDB (aguanta proyectos grandes). Si no está disponible, usa localStorage.
import type { Project } from '../engine/types';

const DB = 'estudio3d', STORE = 'proyectos', ASSETS = 'archivos', KEY = 'actual', LS = 'estudio3d.v1';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      for (const name of [STORE, ASSETS]) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function saveProject(p: Project): Promise<void> {
  const json = JSON.stringify(p);
  try {
    const db = await open();
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(json, KEY);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch {
    try { localStorage.setItem(LS, json); } catch { /* sin almacenamiento: se trabaja solo en memoria */ }
  }
}

export async function loadProject(): Promise<unknown | null> {
  try {
    const db = await open();
    const json = await new Promise<string | undefined>((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).get(KEY);
      r.onsuccess = () => res(r.result as string | undefined);
      r.onerror = () => rej(r.error);
    });
    db.close();
    if (json) return JSON.parse(json);
  } catch { /* sigue con localStorage */ }
  try {
    const s = localStorage.getItem(LS);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

// ---------- Archivos de modelos (GLB, VRM, FBX) ----------
export type AssetKind = 'modelo' | 'audio';
export interface AssetMeta { bones?: string[]; clips?: string[]; morphs?: string[] }
export interface StoredAsset { name: string; blob: Blob; kind?: AssetKind; meta?: AssetMeta }
export interface AssetInfo { id: string; name: string; kind: AssetKind; size: number; meta: AssetMeta }

export const kindOf = (a: Pick<StoredAsset, 'name' | 'kind'>): AssetKind =>
  a.kind ?? (/\.(glb|gltf|vrm|fbx)$/i.test(a.name) ? 'modelo' : 'audio');
const memAssets = new Map<string, StoredAsset>(); // respaldo si no hay IndexedDB

export async function putAsset(id: string, a: StoredAsset): Promise<void> {
  memAssets.set(id, a);
  try {
    const db = await open();
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(ASSETS, 'readwrite');
      tx.objectStore(ASSETS).put(a, id);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch { /* queda en memoria durante esta sesión */ }
}

export async function getAsset(id: string): Promise<StoredAsset | null> {
  const m = memAssets.get(id);
  if (m) return m;
  try {
    const db = await open();
    const a = await new Promise<StoredAsset | undefined>((res, rej) => {
      const r = db.transaction(ASSETS).objectStore(ASSETS).get(id);
      r.onsuccess = () => res(r.result as StoredAsset | undefined);
      r.onerror = () => rej(r.error);
    });
    db.close();
    if (a) memAssets.set(id, a);
    return a ?? null;
  } catch {
    return null;
  }
}

const toDataURL = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});

/** Archivos que usa un proyecto, en texto, para guardarlos dentro del archivo .json. */
export async function packAssets(ids: string[]): Promise<Record<string, { name: string; data: string; kind?: AssetKind; meta?: AssetMeta }>> {
  const out: Record<string, { name: string; data: string; kind?: AssetKind; meta?: AssetMeta }> = {};
  for (const id of ids) {
    const a = await getAsset(id);
    if (a) out[id] = { name: a.name, data: await toDataURL(a.blob), kind: a.kind, meta: a.meta };
  }
  return out;
}

/** Restaura los archivos que venían dentro de un .json. */
export async function unpackAssets(packed: unknown): Promise<void> {
  if (!packed || typeof packed !== 'object') return;
  for (const [id, v] of Object.entries(packed as Record<string, { name?: string; data?: string; kind?: AssetKind; meta?: AssetMeta }>)) {
    if (!v?.data?.startsWith('data:')) continue;
    const [head, b64] = v.data.split(',');
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: head.slice(5).split(';')[0] || 'application/octet-stream' });
    await putAsset(id, { name: v.name ?? 'modelo', blob, kind: v.kind, meta: v.meta });
  }
}

/** Personajes y audios guardados en este dispositivo (la biblioteca local). */
export async function listAssets(): Promise<AssetInfo[]> {
  const out = new Map<string, AssetInfo>();
  const add = (id: string, a: StoredAsset) => out.set(id, { id, name: a.name, kind: kindOf(a), size: a.blob?.size ?? 0, meta: a.meta ?? {} });
  try {
    const db = await open();
    await new Promise<void>((res, rej) => {
      const r = db.transaction(ASSETS).objectStore(ASSETS).openCursor();
      r.onsuccess = () => { const c = r.result; if (c) { add(String(c.key), c.value as StoredAsset); c.continue(); } else res(); };
      r.onerror = () => rej(r.error);
    });
    db.close();
  } catch { /* solo memoria */ }
  for (const [id, a] of memAssets) if (!out.has(id)) add(id, a);
  return [...out.values()];
}

export async function hasAsset(id: string) { return (await getAsset(id)) !== null; }
