import { useState } from 'react';
import { unlockAudio } from '../audio/audio';
import type { VideoRes } from '../engine/types';
import { videoSize, Viewport } from '../render/Viewport';
import { store } from '../store/store';
import { closeDialog, showDialog } from './dialogs';
import { canShareFile, downloadBlob, shareFile } from './files';
import { recProgress, viewport } from './ViewportView';
import { $t, fmt } from '../i18n';

type Kind = 'video' | 'png' | 'glb';
const choice = { kind: 'video' as Kind, transparent: true };

function Options() {
  const p = store.project, cam = store.obj(p.cam);
  const [kind, setKind] = useState<Kind>(choice.kind);
  const [res, setRes] = useState<VideoRes>(p.res);
  const [transparent, setTransparent] = useState(choice.transparent);
  const [w, h] = videoSize(p.fmt, res);
  const pick = (k: Kind) => { choice.kind = k; setKind(k); };
  return (
    <>
      <div className="seg" role="radiogroup" aria-label={$t('Qué exportar')}>
        {([['video', $t('Video MP4')], ['png', $t('Imágenes PNG')], ['glb', $t('Modelo 3D (.glb)')]] as [Kind, string][]).map(([k, l]) => (
          <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>
        ))}
      </div>
      {kind !== 'glb' && (
        <label className="f"><span>{$t('Calidad')}</span>
          <select value={res} onChange={(e) => { const r = e.target.value as VideoRes; setRes(r); store.commit((pp) => { pp.res = r; }); }}>
            <option value="hd">{$t('HD (720p)')}</option><option value="fullhd">{$t('Full HD (1080p)')}</option><option value="4k">{$t('4K (2160p)')}</option>
          </select><span />
        </label>
      )}
      {kind === 'video' && (
        <p className="note">{$t('{v0} s a {v1} fps, {v2}×{v3}, desde la cámara «{v4}»{v5}{v6}. {v7}', { v0: p.duration, v1: p.fps, v2: w, v3: h, v4: cam?.name ?? "", v5: p.cuts.length ? $t(' con {v0} corte{v1}', { v0: p.cuts.length, v1: p.cuts.length > 1 ? 's' : '' }) : '', v6: p.audio ? $t(', con el audio «{v0}»', { v0: p.audio.name }) : '', v7: res === '4k' ? $t(' En 4K la exportación tarda más y algunos celulares no pueden codificarla; si falla, usa Full HD.') : '' })}</p>
      )}
      {kind === 'png' && (
        <>
          <label className="check"><input type="checkbox" checked={transparent} onChange={(e) => { choice.transparent = e.target.checked; setTransparent(e.target.checked); }} />{$t('Fondo transparente (sin fondo ni suelo; sin acabado de imagen)')}</label>
          <p className="note">{$t('Un archivo .zip con {v0} imágenes de {v1}×{v2}, una por fotograma, para componer en editores como After Effects, DaVinci o CapCut.', { v0: Math.round(p.duration * p.fps), v1: w, v2: h })}</p>
        </>
      )}
      {kind === 'glb' && (
        <p className="note">{$t('La escena con su animación (objetos, personajes, cámaras y luces) en un archivo .glb para Blender, Unity o Godot. Las partículas y las líneas de velocidad no se incluyen.')}</p>
      )}
    </>
  );
}

export function startExportFlow() {
  const p = store.project, cam = store.obj(p.cam);
  if (!cam) {
    showDialog({ title: $t('Falta una cámara'), body: <p>{$t('Añade una cámara y márcala como activa para exportar.')}</p>, actions: [{ label: $t('Entendido'), primary: true }] });
    return;
  }
  showDialog({
    title: $t('Exportar'),
    body: <Options />,
    actions: [{ label: $t('Cancelar') }, {
      label: $t('Exportar'), primary: true, onClick: () => {
        if (choice.kind === 'video' && !Viewport.canExport()) {
          showDialog({ title: $t('No disponible'), body: <p>{$t('Este navegador no permite crear video. Prueba con Chrome, Edge o Safari actualizados, o exporta imágenes PNG.')}</p>, actions: [{ label: $t('Cerrar') }] });
          return false;
        }
        unlockAudio(); closeDialog(); run(choice.kind);
      },
    }],
  });
}

async function run(kind: Kind) {
  if (!viewport) return;
  recProgress(0);
  let blob: Blob, name: string;
  try {
    if (kind === 'video') { const r = await viewport.exportVideo((f) => recProgress(f)); blob = r.blob; name = `animacion.${r.ext}`; }
    else if (kind === 'png') { blob = await viewport.exportPNGs((f) => recProgress(f), choice.transparent); name = 'animacion-fotogramas.zip'; }
    else { blob = await viewport.exportGLB((f) => recProgress(f)); name = 'animacion.glb'; }
  } catch (e) {
    recProgress(null);
    showDialog({ title: $t('No se pudo exportar'), body: <p>{$t('{v0} Prueba con una calidad menor.', { v0: (e as Error).message || $t('Error desconocido.') })}</p>, actions: [{ label: $t('Cerrar') }] });
    return;
  }
  recProgress(null);
  const file = new File([blob], name, { type: blob.type }), share = canShareFile(file);
  const mb = fmt(blob.size / 1048576);
  showDialog({
    title: kind === 'video' ? $t('Tu video está listo') : $t('Tu archivo está listo'),
    body: kind === 'video'
      ? <><video src={URL.createObjectURL(blob)} controls playsInline loop /><p className="note">{$t('{v0} · {v1} MB{v2}.', { v0: name, v1: mb, v2: name.endsWith('webm') ? $t(' (si tu editor no lo abre, conviértelo a MP4)') : '' })}</p></>
      : <p>{$t('{v0} · {v1} MB', { v0: name, v1: mb })}</p>,
    actions: [
      { label: $t('Cerrar') },
      ...(share ? [{ label: $t('Compartir'), onClick: async () => { await shareFile(file, $t('Animación')); return false; } }] : []),
      { label: $t('Descargar'), primary: true, onClick: () => { downloadBlob(blob, name); return false; } },
    ],
  });
}
