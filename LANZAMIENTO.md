# Lanzamiento: lo que falta y quién lo hace

La app ya está publicada en https://payple9105-arch.github.io/estudio3d/ y GitHub construye un APK de Android
en cada cambio (pestaña **Actions → App Android → Artifacts**). Estos pasos necesitan tu cuenta, tu dinero o tu decisión.

## 1. Activar las cuentas con correo (5 minutos, gratis)

En el panel de Supabase, proyecto **estudio3d**:

1. **Authentication → URL Configuration**
   - *Site URL*: `https://payple9105-arch.github.io/estudio3d/`
   - *Redirect URLs*: agrega `https://payple9105-arch.github.io/estudio3d/` y `http://localhost:5173/`
2. **Authentication → Emails → Magic Link**: agrega esta línea al mensaje para que el correo traiga también el código
   (sirve para entrar desde la app instalada en el iPhone sin salir de ella):
   ```html
   <p>O escribe este código en la app: <strong>{{ .Token }}</strong></p>
   ```
   Haz lo mismo en **Confirm signup** (es el correo que reciben las personas nuevas).
3. El correo gratuito de Supabase tiene un límite bajo de envíos por hora y es para pruebas. Para el público,
   configura un servicio de correo propio en **Authentication → SMTP Settings** (por ejemplo Resend, Brevo o Amazon SES).

## 2. Revisar los textos legales

Completa los datos entre corchetes en `legal/terminos.md` y `legal/privacidad.md` (nombre, correo, país) y haz que
los revise alguien con conocimientos legales de tu país. Las tiendas de apps piden un enlace público a la política
de privacidad.

## 3. Beta cerrada (recomendado antes del lanzamiento)

- Invita a 20–50 personas con el enlace de la app.
- Pide que prueben en celulares distintos (Android de gama media, iPhone) y con sus propios personajes.
- Los errores llegan solos a la tabla `e3d_errors` de Supabase.

## 4. Servidor para el público

El plan gratuito de Supabase pausa el proyecto tras 1 semana sin uso y tiene poco espacio (1 GB de archivos).
Con usuarios reales conviene el plan Pro (25 USD al mes; verifica el precio actual en supabase.com/pricing).

## 5. Tiendas de apps

- **Google Play:** cuenta de desarrollador (pago único). Para publicar hace falta firmar la app: crea una clave de
  firma y guárdala como *secret* del repositorio; luego el workflow de Android puede generar el `.aab` firmado.
- **App Store (iPhone):** Apple Developer Program (pago anual) y una Mac o un servicio de compilación en la nube
  para firmar y subir la app. El proyecto ya incluye Capacitor para iOS (`npx cap add ios`, requiere Node 24 y Xcode).

## Hecho ya (no necesitas hacer nada)

- Editor: acabado de imagen, curvas con manijas, copiar/pegar, acciones, papel cebolla.
- Personajes importados: captura de movimiento, animaciones listas, mirar a, pelo y ropa.
- Exportación: Full HD y 4K, PNG transparente, GLB animado.
- Nube: cuentas con correo, nube con código, versiones, cuota de 500 MB, reportes de errores.
- Recorrido de bienvenida, ayuda, créditos y licencias.
