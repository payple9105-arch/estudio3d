// Enlaces firmados para subir y bajar los archivos (modelos y audios) de una nube del Estudio 3D.
// La identidad es el código secreto de la nube: se comprueba su hash antes de firmar nada.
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
const BUCKET = "e3d-assets";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "metodo_invalido" }, 405);
  try {
    const { code, action, id } = await req.json();
    if (typeof code !== "string" || code.length < 24 || code.length > 128) return json({ error: "codigo_invalido" }, 400);
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{4,80}$/.test(id)) return json({ error: "id_invalido" }, 400);
    const hash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)));
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { data: space, error: e1 } = await sb.from("e3d_spaces").select("id").eq("id", hash).maybeSingle();
    if (e1) throw e1;
    if (!space) return json({ error: "nube_no_encontrada" }, 404);
    const path = `${hash}/${id}`;
    if (action === "upload") {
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
