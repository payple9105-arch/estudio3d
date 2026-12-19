# Estudio de animación 3D

App de animación 3D para celular y computadora, hecha con React, TypeScript y Three.js.
Se instala como app (PWA) y funciona sin conexión.

## Novedades de la versión 0.5 (Fases 5 y 6)

- **Acabado de imagen:** brillo, profundidad de campo (foco animable por cámara), color, viñeta, grano, estela
  de movimiento y luz de ambiente, con estilos listos (Anime, Cine, Suave, Acción).
- **Animación precisa:** curvas con manijas, selección múltiple, copiar/pegar (Ctrl+C/V), acciones reutilizables
  y papel cebolla.
- **Tus personajes:** la captura de movimiento y las animaciones listas funcionan en modelos de VRoid, Mixamo,
  Blender o Unity (aunque estén en pose T); pies al suelo; mirar a otro objeto; simulación de pelo y ropa.
- **Exportación:** video HD, Full HD o 4K; secuencia PNG con fondo transparente; escena animada en .glb.
- **Cuentas con correo** (sin contraseña), cuota de 500 MB por nube, reportes de errores anónimos,
  recorrido de bienvenida y ayuda con créditos y licencias.
- **App Android** construida en GitHub Actions (APK de prueba). Ver `LANZAMIENTO.md` para lo que falta.

## Novedades de la versión 0.4 (Fase 4)

- **Nube (pestaña Nube):** «Crear mi nube» genera un código secreto; con ese código conectas el celular,
  la computadora o cualquier otro dispositivo. Guarda proyectos con sus personajes y audios,
  con **guardado automático** y aviso si el mismo proyecto cambió en otro dispositivo.
- **Versiones:** guarda versiones con nombre de cada proyecto y recupera cualquiera (las 30 más recientes).
- **Biblioteca:** los personajes y audios que importas quedan disponibles para cualquier proyecto;
  los que están en tu nube se bajan con un toque.
- **Captura de movimiento desde video:** en el personaje incluido, «Elegir video» detecta el cuerpo
  (MediaPipe Pose, dentro del navegador, sin subir el video) y lo convierte en claves de sus huesos.

La nube funciona en la app publicada con su propia dirección (por ejemplo, en Netlify). En la vista previa
dentro de Claude no hay conexión a otros servidores. Detalles del servidor en `supabase/README.md`.

Límites: la captura de movimiento anima el personaje incluido (no los modelos importados todavía) y
usa un video de una persona; no detecta manos ni dedos.

## Novedades de la versión 0.3 (Fase 3)

- **Expresiones faciales:** el personaje incluido tiene boca, parpadeo y sonrisa animables.
  En los modelos importados se animan todas sus expresiones (blend shapes), por ejemplo las de VRoid.
- **Audio:** añade un diálogo o música (MP3, WAV, M4A); se ve la onda en la línea de tiempo,
  suena sincronizado al reproducir y sale dentro del video.
- **Labios automáticos:** «Generar labios» convierte el volumen de la voz en claves de boca
  (para modelos importados elige la expresión de boca abierta, por ejemplo `Fcl_MTH_A` o `jawOpen`).
- **Física:** marca objetos como dinámicos o estáticos y pulsa «Simular física» (motor Rapier).
  La caída y los choques se guardan como claves que puedes editar o deshacer.
- **Efectos:** partículas listas (fuego, humo, chispas, magia, nieve, lluvia) con color inicial y final,
  y **líneas de velocidad** estilo anime que aparecen en la vista de cámara y en el video.

Notas: el audio del MP4 sale en AAC donde el navegador lo permite (Chrome en Windows, Mac y Android)
y en Opus en los demás. Telas y pelo con física quedan para una fase futura.

## Novedades de la versión 0.2 (Fase 2)

- **Importar personajes** GLB, VRM (VRoid) y FBX (Mixamo): se ajustan solos a tamaño humano y se guardan en el dispositivo.
  Sus huesos se pueden animar y, si traen animaciones, se eligen en una lista (con velocidad y desfase).
- **Cinemática inversa (IK):** posa arrastrando manos y pies (personaje incluido) o cualquier hueso de punta de un modelo.
- **Estilo anime:** sombreado toon por bandas y contorno, con grosor y color ajustables.
- **Cortes de cámara:** cambia de cámara en cualquier segundo; los cortes se ven en la línea de tiempo y salen en el video.
- **Editor de curvas:** ve cómo cambia cada valor y arrastra las claves en tiempo y valor.
- **Exportación MP4 fotograma a fotograma** con WebCodecs: sin fotogramas perdidos y más rápida que antes.
  Si el navegador no tiene WebCodecs, graba en tiempo real como en la versión 0.1.
- «Guardar archivo» incluye los personajes importados dentro del `.json`.

Límites conocidos: los `.gltf` con archivos aparte y los modelos con compresión Draco no se pueden abrir
(expórtalos como `.glb` normal). Las texturas de un FBX que vienen en archivos separados no se cargan.

## Qué hace la base (Fase 1)

- Objetos: cubo, esfera, cilindro, cono, toro y plano, con material animable.
- Personaje con esqueleto de 13 huesos y animaciones listas: caminar, saludar, saltar y pose neutra.
- Luces (sol, puntual y foco) con sombras; cámaras con objetivo, lente, giro y temblor; partículas.
- Keyframes por propiedad, auto-clave y 8 curvas (lineal, suave, entrada, salida, anticipación, rebote, elástico, paso).
- Línea de tiempo: arrastrar el cabezal, mover claves, cambiar curva, borrar.
- Deshacer y rehacer (Ctrl+Z / Ctrl+Y), con guardado automático en el dispositivo (IndexedDB).
- Exportar video 16:9, 9:16 o 1:1 (MP4 en Chrome y Edge; WebM en algunos navegadores).
- Guardar y abrir proyectos como archivo `.json`.

## Cómo usarla en tu computadora

Necesitas [Node.js](https://nodejs.org) 18 o más nuevo.

```bash
npm install      # una sola vez
npm run dev      # abre la app en http://localhost:5173 mientras programas
npm test         # pruebas del motor de animación
npm run build    # genera la versión final en la carpeta dist/
```

## Cómo publicarla gratis e instalarla en el celular

**GitHub Pages (automático):** este repositorio trae `.github/workflows/pages.yml`. En GitHub, entra a
*Settings → Pages* y en *Source* elige **GitHub Actions**. Desde entonces, cada cambio que subas a `main`
se prueba, se construye y se publica solo en `https://<tu-usuario>.github.io/<repositorio>/`.

**Netlify Drop (manual):** ejecuta `npm run build`, entra a https://app.netlify.com/drop y arrastra la
carpeta `dist/`.

Luego abre el enlace en el celular:
- **Android (Chrome):** aparece el botón **Instalar** en la barra de la app, o usa el menú ⋮ → *Instalar app*.
- **iPhone (Safari):** botón Compartir → *Agregar a inicio*.

La instalación y el uso sin conexión necesitan que la app esté publicada con `https://`.

## Atajos de teclado

| Tecla | Acción |
| --- | --- |
| Espacio | Reproducir / pausar |
| ← → | Fotograma anterior / siguiente |
| G · R · S | Mover · rotar · escalar |
| C | Ver por la cámara activa |
| Ctrl+Z · Ctrl+Y | Deshacer · rehacer |

## Estructura del código

```
src/
  engine/     Motor de animación (sin interfaz): datos, curvas, claves, presets, historial,
              labios (lipsync.ts), física (physics.ts) y efectos (effects.ts)
  render/     Viewport.ts: dibuja el proyecto con Three.js, gizmo, selección, estilo anime y exportación de video
              modelLoader.ts: importación GLB/VRM/FBX · ik.ts: cinemática inversa (CCD)
  audio/      Pista de audio: reproducción sincronizada y mezcla para exportar
  cloud/      Nube: cliente de Supabase (api.ts) y sincronización (sync.ts)
  mocap/      Captura de movimiento desde video (MediaPipe Pose); la matemática está en engine/mocap.ts
  store/      Estado de la app y transacciones de edición (deshacer/rehacer)
  storage/    Guardado en IndexedDB
  ui/         Componentes React: barra superior, visor, línea de tiempo, paneles, diálogos
  pwa.ts      Instalación como app
public/       Manifest, service worker, iconos y el detector de poses (mediapipe/, licencia Apache-2.0)
supabase/     Base de datos y función del servidor de la nube
legal/        Borradores de términos de uso y política de privacidad
capacitor.config.ts  App nativa (Android/iOS) con Capacitor
tests/        Pruebas del motor (Vitest)
```

El motor (`src/engine`) solo trabaja con datos JSON. La interfaz y el render lo leen, así que
se pueden cambiar o ampliar por separado. Las siguientes fases del plan (
publicación en tiendas de apps) se agregan sobre esta base.

### Versión 0.7 — creador de personajes y nuevo diseño
- Creador de personajes dentro de la app: estilo anime, chibi o realista; cuerpo, cara dibujada (ojos, cejas, boca, rubor, cicatriz), 11 peinados, ropa, calzado y 14 accesorios (cuernos, cadenas, capa, máscara…). 8 plantillas, botón «Sorpréndeme» y «Mis personajes».
- Los personajes creados usan el mismo esqueleto: funcionan animaciones listas, captura de video, IK, labios y exportación.
- Nuevo diseño visual: tema oscuro de estudio, barra superior en dos filas en el celular y controles más claros.
- Código: `src/engine/character.ts` (datos del diseño) y `src/render/character.ts` (modelo 3D).

### Versión 0.6 — inglés
- La app está en español e inglés. Se abre en el idioma del dispositivo y se cambia en Ayuda (?) → Idioma · Language.
- Los textos se escriben en español en el código con `$t('…')`; la traducción está en `src/i18n/en.ts`. Una prueba avisa si falta alguna.
