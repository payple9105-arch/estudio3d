import { unlockAudio } from '../audio/audio';
import { Viewport } from '../render/Viewport';
import { store } from '../store/store';
import { closeDialog, showDialog } from './dialogs';
import { canShareFile, downloadBlob, shareFile } from './files';
import { recProgress, viewport } from './ViewportView';

export function startExportFlow() {
  const p = store.project, cam = store.obj(p.cam);
  if (!cam) {
    showDialog({ title: 'Falta una cámara', body: <p>Añade una cámara y márcala como activa para exportar.</p>, actions: [{ label: 'Entendido', primary: true }] });
    return;
  }
  if (!Viewport.canExport()) {
    showDialog({ title: 'No disponible', body: <p>Este navegador no permite grabar video. Prueba con Chrome o Edge.</p>, actions: [{ label: 'Cerrar' }] });
    return;
  }
  showDialog({
    title: 'Exportar video',
    body: <p>Se exportarán {p.duration} s a {p.fps} fps en formato {p.fmt}, empezando con la cámara «{cam.name}»{p.cuts.length ? ` y con ${p.cuts.length} corte${p.cuts.length > 1 ? 's' : ''} de cámara` : ''}{p.audio ? `, con el audio «${p.audio.name}»` : ''}. El formato se cambia en Escena.</p>,
    actions: [{ label: 'Cancelar' }, { label: 'Exportar', primary: true, onClick: () => { unlockAudio(); closeDialog(); record(); } }],
  });
}

async function record() {
  if (!viewport) return;
  recProgress(0);
  const { blob, ext } = await viewport.exportVideo((f) => recProgress(f));
  recProgress(null);
  const name = `animacion.${ext}`, file = new File([blob], name, { type: blob.type }), url = URL.createObjectURL(blob);
  const share = canShareFile(file);
  showDialog({
    title: 'Tu video está listo',
    body: (
      <>
        <video src={url} controls playsInline loop />
        <p className="note">Formato {ext.toUpperCase()}{ext === 'webm' ? ' (si tu editor no lo abre, conviértelo a MP4)' : ''}.</p>
      </>
    ),
    actions: [
      { label: 'Cerrar' },
      ...(share ? [{ label: 'Compartir', onClick: async () => { await shareFile(file, 'Animación'); return false; } }] : []),
      { label: 'Descargar', primary: true, onClick: () => { downloadBlob(blob, name); return false; } },
    ],
  });
}
