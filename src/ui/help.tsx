// Ayuda, créditos, privacidad y el recorrido guiado de la primera vez.
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { reportsEnabled, setReportsEnabled } from '../errors';
import { closeDialog, showDialog } from './dialogs';

// ---------- recorrido guiado ----------
const TOUR_KEY = 'estudio3d.tutorial';
const STEPS: { sel: string; title: string; text: string }[] = [
  { sel: '.view', title: 'El visor 3D', text: 'Toca un objeto para elegirlo. Arrastra con un dedo para girar la vista y pellizca para acercar.' },
  { sel: '[data-tour="play"]', title: 'Reproducir', text: 'Mira tu animación. La escena de ejemplo ya trae un personaje que camina y saluda.' },
  { sel: '.tl', title: 'La línea de tiempo', text: 'Mueve la línea roja para ir a otro momento. Cada rombo es una clave: un instante en que fijaste un valor.' },
  { sel: '.tabs', title: 'Objetos, propiedades y escena', text: 'Añade objetos y personajes, cambia sus propiedades (con Auto-clave se anima solo) y ajusta luces, estilo y audio. En Nube guardas tus proyectos.' },
  { sel: '[data-tour="exportar"]', title: 'Exportar', text: 'Cuando esté lista, expórtala como video para Shorts o Reels, como imágenes o como modelo 3D.' },
];

let tourStep = -1;
const tl = new Set<() => void>();
const setStep = (n: number) => { tourStep = n; tl.forEach((f) => f()); };
export const startTour = () => setStep(0);
export function maybeStartTour() {
  try { if (!localStorage.getItem(TOUR_KEY)) setTimeout(startTour, 900); } catch { /* sin almacenamiento */ }
}
const finish = () => { setStep(-1); try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* sin almacenamiento */ } };

export function Tour() {
  const step = useSyncExternalStore((f) => { tl.add(f); return () => { tl.delete(f); }; }, () => tourStep);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const s = STEPS[step];
  useLayoutEffect(() => {
    if (!s) return;
    const el = document.querySelector(s.sel) as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
    const upd = () => setRect(el?.getBoundingClientRect() ?? null);
    upd();
    addEventListener('resize', upd);
    return () => removeEventListener('resize', upd);
  }, [step]);
  useEffect(() => {
    if (!s) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [step]);
  if (!s) return null;
  const below = rect ? rect.top + rect.height / 2 < innerHeight / 2 : true;
  const last = step === STEPS.length - 1;
  return (
    <div className="tour" role="dialog" aria-label={`Recorrido: ${s.title}`}>
      {rect && <div className="tour-hole" style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} />}
      <div className="tour-card" style={below ? { top: Math.min(innerHeight - 220, (rect?.bottom ?? 80) + 12) } : { bottom: Math.min(innerHeight - 220, innerHeight - (rect?.top ?? 0) + 12) }}>
        <small>{step + 1} de {STEPS.length}</small>
        <h3>{s.title}</h3>
        <p>{s.text}</p>
        <div className="btns">
          <button onClick={finish}>Saltar</button>
          {step > 0 && <button onClick={() => setStep(step - 1)}>Atrás</button>}
          <button className="pri" onClick={() => (last ? finish() : setStep(step + 1))}>{last ? 'Empezar' : 'Siguiente'}</button>
        </div>
      </div>
    </div>
  );
}

// ---------- ayuda ----------
const SHORTCUTS: [string, string][] = [
  ['Espacio', 'Reproducir o pausar'], ['← →', 'Fotograma anterior o siguiente'], ['G · R · S', 'Mover · rotar · escalar'],
  ['C', 'Ver por la cámara'], ['K', 'Clave a todo'], ['Ctrl+Z · Ctrl+Y', 'Deshacer · rehacer'],
  ['Ctrl+C · Ctrl+V', 'Copiar · pegar claves'], ['Supr', 'Borrar claves seleccionadas'], ['Mayúsculas + toque', 'Seleccionar varias claves'],
];
const CREDITS: [string, string, string][] = [
  ['Three.js', 'MIT', 'https://github.com/mrdoob/three.js'], ['React', 'MIT', 'https://github.com/facebook/react'],
  ['Rapier (física)', 'Apache-2.0', 'https://github.com/dimforge/rapier.js'], ['MediaPipe Pose (captura)', 'Apache-2.0', 'https://github.com/google/mediapipe'],
  ['Supabase JS (nube)', 'MIT', 'https://github.com/supabase/supabase-js'], ['mp4-muxer (video)', 'MIT', 'https://github.com/Vanilagy/mp4-muxer'],
  ['fflate (zip)', 'MIT', 'https://github.com/101arrowz/fflate'], ['Fuente Sora', 'SIL OFL 1.1', 'https://fonts.google.com/specimen/Sora'],
];

function Reports() {
  const [on, setOn] = useState(reportsEnabled());
  return <label className="check"><input type="checkbox" checked={on} onChange={(e) => { setReportsEnabled(e.target.checked); setOn(e.target.checked); }} />Enviar reportes de errores anónimos para mejorar la app</label>;
}

export function openHelp() {
  showDialog({
    title: 'Ayuda',
    body: (
      <div className="help">
        <h3>Primeros pasos</h3>
        <ol>
          <li>Elige un objeto en el visor o en Objetos.</li>
          <li>Mueve la línea roja del tiempo y cambia algo en Propiedades: con Auto-clave se crea la clave sola.</li>
          <li>Reproduce para ver el movimiento y ajusta las curvas si hace falta.</li>
          <li>Exporta el video cuando esté listo.</li>
        </ol>
        <div className="btns" style={{ justifyContent: 'flex-start' }}><button onClick={() => { closeDialog(); startTour(); }}>Ver el recorrido otra vez</button></div>
        <h3>Atajos de teclado</h3>
        <table><tbody>{SHORTCUTS.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
        <h3>Privacidad</h3>
        <p>Tus proyectos se guardan en este dispositivo. Si usas la nube, se guardan en servidores de Supabase en Estados Unidos, asociados a tu correo o a tu código. Los videos que usas para la captura de movimiento se analizan en tu dispositivo y no se suben. Los reportes de errores solo incluyen el mensaje técnico, el navegador y la versión de la app.</p>
        <Reports />
        <h3>Créditos y licencias</h3>
        <ul className="credits">{CREDITS.map(([n, l, u]) => <li key={n}><a href={u} target="_blank" rel="noreferrer">{n}</a> · {l}</li>)}</ul>
        <p className="note">Estudio 3D, versión {__APP_VERSION__}. Los personajes y audios que importas son tuyos o de sus autores: revisa su licencia antes de publicar.</p>
      </div>
    ),
    actions: [{ label: 'Cerrar', primary: true }],
  });
}
