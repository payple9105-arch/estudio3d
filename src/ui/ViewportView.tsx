import { useEffect, useRef, useState } from 'react';
import { Viewport } from '../render/Viewport';
import { store, useStore, type GizmoMode } from '../store/store';
import { $t } from '../i18n';

/** Instancia única del visor, para que otros componentes (exportar, copiar vista) la usen. */
export let viewport: Viewport | null = null;

/** Progreso de exportación compartido con la capa del visor. */
let setRecProgress: ((f: number | null) => void) | null = null;
export const recProgress = (f: number | null) => setRecProgress?.(f);

const MODES: [GizmoMode, string][] = [['translate', $t('Mover')], ['rotate', $t('Rotar')], ['scale', $t('Escalar')]];

export function ViewportView() {
  const host = useRef<HTMLDivElement>(null);
  const s = useStore();
  const [rec, setRec] = useState<number | null>(null);
  const [noGL, setNoGL] = useState(false);

  useEffect(() => {
    try {
      viewport = new Viewport(host.current!);
    } catch {
      // Sin WebGL (navegador viejo, aceleración desactivada o modo de bajo consumo): el resto de la app sigue funcionando.
      setNoGL(true);
      return;
    }
    setRecProgress = setRec;
    return () => { viewport?.dispose(); viewport = null; setRecProgress = null; };
  }, []);

  return (
    <section className="view" ref={host}>
      <div className="vt">
        {MODES.map(([m, label]) => (
          <button key={m} className={s.mode === m ? 'on' : ''} onClick={() => store.set('mode', m)}>{label}</button>
        ))}
        <button onClick={() => viewport?.focusSelected()}>{$t('Centrar')}</button>
      </div>
      {noGL && (
        <div className="nogl" role="alert">
          <b>{$t('Este navegador no puede mostrar 3D.')}</b>
          <span>{$t('Activa la aceleración por hardware, desactiva el modo de bajo consumo o prueba con otro navegador (Safari, Chrome o Edge actualizados). Puedes seguir editando y guardando tu proyecto.')}</span>
        </div>
      )}
      <div className="hint">
        {s.viewCam
          ? $t('Viendo a través de la cámara activa')
          : $t('Toca un objeto para seleccionarlo · arrastra para girar la vista · pellizca o usa la rueda para acercar')}
      </div>
      {rec !== null && (
        <div className="rec" role="status">
          <span>{$t('Exportando… {v0}%', { v0: Math.round(rec * 100) })}</span>
          <div className="bar"><b style={{ width: `${rec * 100}%` }} /></div>
        </div>
      )}
    </section>
  );
}
