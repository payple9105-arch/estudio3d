import { useEffect, useRef, useState } from 'react';
import { Viewport } from '../render/Viewport';
import { store, useStore, type GizmoMode } from '../store/store';

/** Instancia única del visor, para que otros componentes (exportar, copiar vista) la usen. */
export let viewport: Viewport | null = null;

/** Progreso de exportación compartido con la capa del visor. */
let setRecProgress: ((f: number | null) => void) | null = null;
export const recProgress = (f: number | null) => setRecProgress?.(f);

const MODES: [GizmoMode, string][] = [['translate', 'Mover'], ['rotate', 'Rotar'], ['scale', 'Escalar']];

export function ViewportView() {
  const host = useRef<HTMLDivElement>(null);
  const s = useStore();
  const [rec, setRec] = useState<number | null>(null);

  useEffect(() => {
    viewport = new Viewport(host.current!);
    setRecProgress = setRec;
    return () => { viewport?.dispose(); viewport = null; setRecProgress = null; };
  }, []);

  return (
    <section className="view" ref={host}>
      <div className="vt">
        {MODES.map(([m, label]) => (
          <button key={m} className={s.mode === m ? 'on' : ''} onClick={() => store.set('mode', m)}>{label}</button>
        ))}
        <button onClick={() => viewport?.focusSelected()}>Centrar</button>
      </div>
      <div className="hint">
        {s.viewCam
          ? 'Viendo a través de la cámara activa'
          : 'Toca un objeto para seleccionarlo · arrastra para girar la vista · pellizca o usa la rueda para acercar'}
      </div>
      {rec !== null && (
        <div className="rec" role="status">
          <span>Exportando video… {Math.round(rec * 100)}%</span>
          <div className="bar"><b style={{ width: `${rec * 100}%` }} /></div>
        </div>
      )}
    </section>
  );
}
