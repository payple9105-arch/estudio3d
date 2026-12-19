// Fila de audio en la línea de tiempo: muestra la onda en su lugar.
import { useEffect, useRef, useState } from 'react';
import { decodeAsset, peaks } from '../audio/audio';
import { store, useStore } from '../store/store';
import { $t } from '../i18n';

export function AudioRow() {
  const s = useStore();
  const a = s.project.audio, d = s.project.duration;
  const [info, setInfo] = useState<{ id: string; dur: number; pk: number[] } | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!a) return;
    let alive = true;
    decodeAsset(a.asset).then((buf) => { if (alive) setInfo({ id: a.asset, dur: buf.duration, pk: peaks(buf, 600) }); }).catch(() => {});
    return () => { alive = false; };
  }, [a?.asset]);

  useEffect(() => {
    const c = cv.current;
    if (!c || !info) return;
    const w = (c.width = c.clientWidth * devicePixelRatio), h = (c.height = c.clientHeight * devicePixelRatio);
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    g.fillStyle = getComputedStyle(c).color;
    const n = info.pk.length;
    for (let i = 0; i < n; i++) { const bh = Math.max(1, info.pk[i] * h); g.fillRect((i / n) * w, (h - bh) / 2, Math.max(1, w / n - 0.5), bh); }
  }, [info, a?.offset, d]);

  if (!a) return null;
  const dur = info?.id === a.asset ? info.dur : 0;
  return (
    <div className="row audio">
      <span title={a.name}>{$t('Audio')}</span>
      <div className="lane">
        {dur > 0 && <canvas ref={cv} className="wave" style={{ left: `${(a.offset / d) * 100}%`, width: `${(dur / d) * 100}%` }}
          title={$t('{v0} · empieza en {v1} s', { v0: a.name, v1: a.offset.toFixed(2) })} onDoubleClick={() => store.setTime(a.offset)} />}
      </div>
    </div>
  );
}
