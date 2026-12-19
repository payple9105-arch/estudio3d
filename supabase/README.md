# Servidor de la nube (Supabase)

La app usa el proyecto de Supabase **estudio3d** (`rourpitjmheslnjvhagt`, región us-east-1, plan gratuito).
Su dirección y su clave publicable están en `src/cloud/api.ts`. La clave publicable es pública por diseño.

- `migrations/20261219_estudio3d_nube.sql`: tablas y funciones. Las tablas no tienen políticas de acceso:
  solo se usan a través de funciones que exigen el código secreto de cada nube (se guarda su hash SHA-256).
- `functions/e3d-assets/index.ts`: entrega enlaces firmados para subir y bajar archivos de la carpeta
  privada `e3d-assets` (modelos y audios, hasta 50 MB cada uno).

Para usar otro proyecto de Supabase: ejecuta la migración, despliega la función con `verify_jwt = false`
(la función valida el código por su cuenta) y cambia `CLOUD_URL` y `CLOUD_KEY` en `src/cloud/api.ts`.

Nota del plan gratuito: si nadie usa el proyecto durante 7 días, Supabase lo pausa. Se reactiva desde el
panel de Supabase; los datos no se pierden.
