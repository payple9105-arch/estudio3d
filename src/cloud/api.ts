import { $t } from '../i18n';
// Cliente de la nube (Supabase): funciones RPC de la base de datos y enlaces firmados para archivos.
// La clave publicable es pública por diseño; los datos se protegen con el código secreto de cada nube.

export const CLOUD_URL = 'https://rourpitjmheslnjvhagt.supabase.co';
export const CLOUD_KEY = 'sb_publishable_4GU3RzTVhjk5mCUkM8FfTg_SoWfS5j8';

const MESSAGES: Record<string, string> = {
  codigo_invalido: $t('El código no es válido. Revisa que esté completo.'),
  nube_no_encontrada: $t('No existe una nube con ese código.'),
  proyecto_no_encontrado: $t('Ese proyecto ya no está en la nube.'),
  version_no_encontrada: $t('Esa versión ya no está en la nube.'),
  proyecto_demasiado_grande: $t('El proyecto es demasiado grande para la nube (más de 8 MB de datos).'),
  archivo_no_encontrado: $t('Falta un archivo en la nube. Vuelve a guardar desde el dispositivo que lo tiene.'),
  conflicto: $t('Este proyecto cambió en otro dispositivo.'),
  sin_sesion: $t('Tu sesión terminó. Vuelve a entrar con tu correo.'),
  sin_espacio: $t('Tu nube llegó al límite de 500 MB. Borra personajes o audios que no uses.'),
};

export class CloudError extends Error {
  constructor(public code: string, message?: string) { super(message ?? MESSAGES[code] ?? code); }
}

/** Token de la cuenta con sesión iniciada (lo pone auth.ts al cargar, sin importarlo aquí para no crear un ciclo). */
let tokenFn: () => string | null = () => null;
export const setTokenSource = (f: () => string | null) => { tokenFn = f; };

async function call<T>(path: string, body: unknown): Promise<T> {
  let r: Response;
  const token = tokenFn();
  try {
    r = await fetch(`${CLOUD_URL}${path}`, {
      method: 'POST',
      headers: { apikey: CLOUD_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new CloudError('sin_conexion', $t('Sin conexión con la nube. Revisa tu internet.'));
  }
  const text = await r.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* texto plano */ }
  if (!r.ok) {
    const d = (data ?? {}) as { message?: string; error?: string };
    const code = Object.keys(MESSAGES).find((k) => (d.message ?? d.error ?? text).includes(k)) ?? 'error';
    throw new CloudError(code, MESSAGES[code] ?? $t('La nube respondió con un error ({v0}).', { v0: r.status }));
  }
  return data as T;
}

const rpc = <T>(fn: string, args: Record<string, unknown>) => call<T>(`/rest/v1/rpc/${fn}`, args);

/** Código secreto nuevo, fácil de copiar: e3d-xxxx-xxxx-… (100 bits de azar). */
export function newCode(): string {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const chars = [...bytes].map((b) => abc[b % abc.length]).join('');
  return 'e3d-' + chars.match(/.{4}/g)!.join('-');
}
export const normalizeCode = (c: string) => c.trim().toLowerCase().replace(/\s+/g, '');

export interface CloudProject { id: string; name: string; updated_at: string; created_at: string }
export interface CloudVersion { id: string; label: string; created_at: string }
export interface CloudAsset { id: string; kind: 'modelo' | 'audio'; name: string; size: number; meta: Record<string, unknown>; created_at: string }

/** Código de la nube, o null para usar la cuenta con sesión iniciada. */
export type Cred = string | null;

export const api = {
  create: (code: Cred) => rpc<boolean>('e3d_create', { p_code: code }),
  check: (code: Cred) => rpc<boolean>('e3d_check', { p_code: code }),
  listProjects: (code: Cred) => rpc<CloudProject[]>('e3d_list_projects', { p_code: code }),
  getProject: async (code: Cred, id: string) => {
    const rows = await rpc<{ name: string; data: unknown; updated_at: string }[]>('e3d_get_project', { p_code: code, p_id: id });
    if (!rows?.length) throw new CloudError('proyecto_no_encontrado');
    return rows[0];
  },
  saveProject: async (code: Cred, id: string | null, name: string, data: unknown, base: string | null, force = false) => {
    const rows = await rpc<{ id: string; updated_at: string }[]>('e3d_save_project', {
      p_code: code, p_id: id, p_name: name, p_data: data, p_base: base, p_force: force,
    });
    return rows[0];
  },
  deleteProject: (code: Cred, id: string) => rpc<boolean>('e3d_delete_project', { p_code: code, p_id: id }),
  saveVersion: (code: Cred, project: string, label: string, data: unknown) =>
    rpc<string>('e3d_save_version', { p_code: code, p_project: project, p_label: label, p_data: data }),
  listVersions: (code: Cred, project: string) => rpc<CloudVersion[]>('e3d_list_versions', { p_code: code, p_project: project }),
  getVersion: (code: Cred, id: string) => rpc<unknown>('e3d_get_version', { p_code: code, p_id: id }),
  registerAsset: (code: Cred, a: Omit<CloudAsset, 'created_at'>) =>
    rpc<boolean>('e3d_register_asset', { p_code: code, p_id: a.id, p_kind: a.kind, p_name: a.name, p_size: a.size, p_meta: a.meta }),
  listAssets: (code: Cred) => rpc<CloudAsset[]>('e3d_list_assets', { p_code: code }),
  usage: (code: Cred) => rpc<number>('e3d_usage', { p_code: code }),
  claim: (code: string) => call<{ ok: boolean; files: number }>('/functions/v1/e3d-assets', { code, action: 'claim' }),
  reportError: (e: { message: string; stack?: string; agent?: string; version?: string; place?: string }) =>
    rpc<boolean>('e3d_report_error', { p_message: e.message, p_stack: e.stack ?? null, p_agent: e.agent ?? null, p_version: e.version ?? null, p_place: e.place ?? null }),

  async uploadAsset(code: Cred, id: string, blob: Blob) {
    const { url } = await call<{ url: string }>('/functions/v1/e3d-assets', { code, action: 'upload', id, size: blob.size });
    const r = await fetch(url, { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream', 'x-upsert': 'true' } })
      .catch(() => { throw new CloudError('sin_conexion', $t('Se cortó la conexión al subir un archivo.')); });
    if (!r.ok) throw new CloudError('subida', $t('No se pudo subir un archivo ({v0}).', { v0: r.status }));
  },
  async downloadAsset(code: Cred, id: string): Promise<Blob> {
    const { url } = await call<{ url: string }>('/functions/v1/e3d-assets', { code, action: 'download', id });
    const r = await fetch(url).catch(() => { throw new CloudError('sin_conexion', $t('Se cortó la conexión al bajar un archivo.')); });
    if (!r.ok) throw new CloudError('archivo_no_encontrado');
    return r.blob();
  },
};
