import { useState } from 'react';
import { unlockAudio } from '../audio/audio';
import type { VideoRes } from '../engine/types';
import { videoSize, Viewport } from '../render/Viewport';
import { store } from '../store/store';
import { closeDialog, showDialog } from './dialogs';
import { canShareFile, downloadBlob, shareFile } from './files';
import { recProgress, viewport } from './ViewportView';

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
      <div className="seg" role="radiogroup" aria-label="Qué exportar">
        {([['video', 'Video MP4'], ['png', 'Imágenes PNG'], ['glb', 'Modelo 3D (.glb)']] as [Kind, string][]).map(([k, l]) => (
          <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>
        ))}
      </div>
      {kind !== 'glb' && (
        <label className="f"><span>Calidad</span>
          <select value={res} onChange={(e) => { const r = e.target.value as VideoRes; setRes(r); store.commit((pp) => { pp.res = r; }); }}>
            <option value="hd">HD (720p)</option><option value="fullhd">Full HD (1080p)</option><option value="4k">4K (2160p)</option>
          </select><span />
        </label>
      )}
      {kind === 'video' && (
        <p className="note">{p.duration} s a {p.fps} fps, {w}×{h}, desde la cámara «{cam?.name}»{p.cuts.length ? ` con ${p.cuts.length} corte${p.cuts.length > 1 ? 's' : ''}` : ''}{p.audio ? `, con el audio «${p.audio.name}»` : ''}.
          {res === '4k' ? ' En 4K la exportación tarda más y algunos celulares no pueden codificarla; si falla, usa Full HD.' : ''}</p>
      )}
      {kind === 'png' && (
        <>
          <label className="check"><input type="checkbox" checked={transparent} onChange={(e) => { choice.transparent = e.target.checked; setTransparent(e.target.checked); }} />Fondo transparente (sin fondo ni suelo; sin acabado de imagen)</label>
          <p className="note">Un archivo .zip con {Math.round(p.duration * p.fps)} imágenes de {w}×{h}, una por fotograma, para componer en editores como After Effects, DaVinci o CapCut.</p>
        </>
      )}
      {kind === 'glb' && (
        <p className="note">La escena con su animación (objetos, personajes, cámaras y luces) en un archivo .glb para Blender, Unity o Godot. Las partículas y las líneas de velocidad no se incluyen.</p>
      )}
    </>
  );
}

export function startExportFlow() {
  const p = store.project, cam = store.obj(p.cam);
  if (!cam) {
    showDialog({ title: 'Falta una cámara', body: <p>Añade una cámara y márcala como activa para exportar.</p>, actions: [{ label: 'Entendido', primary: true }] });
    return;
  }
  showDialog({
    title: 'Exportar',
    body: <Options />,
    actions: [{ label: 'Cancelar' }, {
      label: 'Exportar', primary: true, onClick: () => {
        if (choice.kind === 'video' && !Viewport.canExport()) {
          showDialog({ title: 'No disponible', body: <p>Este navegador no permite crear video. Prueba con Chrome, Edge o Safari actualizados, o exporta imágenes PNG.</p>, actions: [{ label: 'Cerrar' }] });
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
    showDialog({ title: 'No se pudo exportar', body: <p>{(e as Error).message || 'Error desconocido.'} Prueba con una calidad menor.</p>, actions: [{ label: 'Cerrar' }] });
    return;
  }
  recProgress(null);
  const file = new File([blob], name, { type: blob.type }), share = canShareFile(file);
  const mb = (blob.size / 1048576).toFixed(1).replace('.', ',');
  showDialog({
    title: kind === 'video' ? 'Tu video está listo' : 'Tu archivo está listo',
    body: kind === 'video'
      ? <><video src={URL.createObjectURL(blob)} controls playsInline loop /><p className="note">{name} · {mb} MB{name.endsWith('webm') ? ' (si tu editor no lo abre, conviértelo a MP4)' : ''}.</p></>
      : <p>{name} · {mb} MB</p>,
    actions: [
      { label: 'Cerrar' },
      ...(share ? [{ label: 'Compartir', onClick: async () => { await shareFile(file, 'Animación'); return false; } }] : []),
      { label: 'Descargar', primary: true, onClick: () => { downloadBlob(blob, name); return false; } },
    ],
  });
}
