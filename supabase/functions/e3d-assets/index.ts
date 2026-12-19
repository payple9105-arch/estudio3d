// Archivos (modelos y audios) de las nubes del Estudio 3D: enlaces firmados para subir y bajar,
// cuota de espacio, y paso de una nube con código a una cuenta.
// Identidad: el código secreto de la nube (se comprueba su hash) o la sesión de la cuenta (token).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const BUCKET = "e3d-assets";
const QUOTA = 500 * 1024 * 1024; // 500 MB por nube

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "metodo_invalido" }, 405);
  try {
    const { code, action, id, size } = await req.json();
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    // Usuario con sesión (si mandó su token).
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    let uid: string | null = null;
    if (token && token.split(".").length === 3) {
      const { data } = await sb.auth.getUser(token);
      uid = data.user?.id ?? null;
    }

    const ensureUserSpace = async () => {
      const space = `u_${uid}`;
      await sb.from("e3d_spaces").upsert({ id: space, last_seen: new Date().toISOString() });
      return space;
    };
    const codeSpace = async () => {
      if (typeof code !== "string" || code.length < 24 || code.length > 128) return null;
      const hash = await sha(code);
      const { data } = await sb.from("e3d_spaces").select("id").eq("id", hash).maybeSingle();
      return data ? hash : null;
    };

    // Pasar una nube con código a la cuenta con sesión.
    if (action === "claim") {
      if (!uid) return json({ error: "sin_sesion" }, 401);
      const from = await codeSpace();
      if (!from) return json({ error: "nube_no_encontrada" }, 404);
      const to = await ensureUserSpace();
      const { data: files } = await sb.storage.from(BUCKET).list(from, { limit: 1000 });
      for (const f of files ?? []) await sb.storage.from(BUCKET).move(`${from}/${f.name}`, `${to}/${f.name}`);
      const { data: mine } = await sb.from("e3d_assets").select("id").eq("space", to);
      const have = new Set((mine ?? []).map((a: { id: string }) => a.id));
      if (have.size) await sb.from("e3d_assets").delete().eq("space", from).in("id", [...have]);
      await sb.from("e3d_assets").update({ space: to }).eq("space", from);
      await sb.from("e3d_projects").update({ space: to }).eq("space", from);
      await sb.from("e3d_versions").update({ space: to }).eq("space", from);
      await sb.from("e3d_spaces").delete().eq("id", from);
      return json({ ok: true, files: (files ?? []).length });
    }

    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{4,80}$/.test(id)) return json({ error: "id_invalido" }, 400);
    let space: string | null = null;
    if (code) {
      space = await codeSpace();
      if (!space) return json({ error: "nube_no_encontrada" }, 404);
    } else if (uid) space = await ensureUserSpace();
    else return json({ error: "sin_sesion" }, 401);
    const path = `${space}/${id}`;

    if (action === "upload") {
      const { data: used } = await sb.from("e3d_assets").select("size").eq("space", space).neq("id", id);
      const total = (used ?? []).reduce((s: number, a: { size: number }) => s + Number(a.size || 0), 0) + Number(size || 0);
      if (total > QUOTA) return json({ error: "sin_espacio" }, 413);
      const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: true });
      if (error) throw error;
      return json({ url: data.signedUrl });
    }
    if (action === "download") {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
      if (error) return json({ error: "archivo_no_encontrado" }, 404);
      return json({ url: data.signedUrl });
    }
    return json({ error: "accion_invalida" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
