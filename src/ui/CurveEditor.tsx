// Editor de curvas: muestra cómo cambia un valor en el tiempo y permite arrastrar las claves.
import { useEffect, useRef, useState } from 'react';
import { animatedKeys, moveKeys, snap, valueAt } from '../engine/evaluate';
import { keyLabel, parseBoneKey } from '../engine/objects';
import type { Key, SceneObject } from '../engine/types';
import { store, useStore, useTime } from '../store/store';

const H = 170, PAD = 14;

export function CurveEditor({ o }: { o: SceneObject }) {
  const s = useStore();
  const t = useTime(2);
  const p = s.project, d = p.duration;
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const drag = useRef<null | { key: Key; k: string; moved: boolean }>(null);

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let numeric = animatedKeys(o).filter((k) => typeof o.tracks[k][0].v === 'number');
  if (s.bone) numeric = numeric.filter((k) => parseBoneKey(k)?.bone === s.bone);
  const k = s.curveKey && numeric.includes(s.curveKey) ? s.curveKey : numeric[0];
  if (!k) return <div className="empty">Este objeto no tiene valores animados todavía. Crea claves y aquí verás sus curvas.</div>;

  const tr = o.tracks[k];
  const N = 160, samples = Array.from({ length: N + 1 }, (_, i) => Number(valueAt(o, k, (i / N) * d)));
  let lo = Math.min(...samples, ...tr.map((x) => Number(x.v))), hi = Math.max(...samples, ...tr.map((x) => Number(x.v)));
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const X = (tt: number) => PAD + (tt / d) * (w - 2 * PAD);
  const Y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD);
  const path = samples.map((v, i) => `${i ? 'L' : 'M'}${X((i / N) * d).toFixed(1)} ${Y(v).toFixed(1)}`).join('');

  const toData = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).closest('svg')!.getBoundingClientRect();
    const tt = snap(p, (((e.clientX - r.left) / r.width) * w - PAD) / (w - 2 * PAD) * d);
    const v = lo + (1 - ((((e.clientY - r.top) / r.height) * H - PAD) / (H - 2 * PAD))) * (hi - lo);
    return { tt, v: Math.round(v * 100) / 100 };
  };

  return (
    <div className="curves" ref={wrap}>
      <div className="curve-bar">
        <select aria-label="Propiedad" value={k} onChange={(e) => store.set('curveKey', e.target.value)}>
          {numeric.map((x) => <option key={x} value={x}>{keyLabel(x)}</option>)}
        </select>
        <span className="note">Arrastra un punto: hacia los lados cambia el tiempo, arriba y abajo cambia el valor.</span>
      </div>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`Curva de ${keyLabel(k)}`}
        onPointerMove={(e) => {
          const g = drag.current;
          if (!g) return;
          const { tt, v } = toData(e);
          if (!g.moved) { store.begin(); g.moved = true; }
          g.key.v = v;
          if (Math.abs(tt - g.key.t) > 1e-6) moveKeys(o, [[g.k, g.key]], tt, p.fps);
          store.setTime(g.key.t);
          store.emit();
        }}
        onPointerUp={() => { if (drag.current?.moved) store.end(); drag.current = null; }}
        onPointerCancel={() => { if (drag.current?.moved) store.end(); drag.current = null; }}>
        <line x1={PAD} x2={w - PAD} y1={Y(0)} y2={Y(0)} className="c-zero" />
        <path d={path} className="c-line" />
        <line x1={X(t)} x2={X(t)} y1={0} y2={H} className="c-ph" />
        {tr.map((key) => (
          <circle key={key.t} cx={X(key.t)} cy={Y(Number(key.v))} r={7} className="c-key"
            onPointerDown={(e) => {
              (e.currentTarget.closest('svg') as SVGSVGElement).setPointerCapture(e.pointerId);
              drag.current = { key, k, moved: false };
              store.set('selKey', { k, t: key.t });
            }}>
            <title>{`${key.t.toFixed(2)} s · ${Number(key.v).toFixed(2)}`}</title>
          </circle>
        ))}
        <text x={PAD} y={PAD - 2} className="c-lbl">{hi.toFixed(1)}</text>
        <text x={PAD} y={H - 2} className="c-lbl">{lo.toFixed(1)}</text>
      </svg>
    </div>
  );
}
