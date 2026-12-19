// Editor de curvas: muestra cómo cambia un valor en el tiempo; se arrastran las claves y,
// en la curva «Personalizada», las dos manijas que dan forma al tramo.
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_HANDLES } from '../engine/easing';
import { animatedKeys, moveKeys, snap, valueAt } from '../engine/evaluate';
import { keyLabel, parseBoneKey } from '../engine/objects';
import type { Key, SceneObject } from '../engine/types';
import { store, useStore, useTime } from '../store/store';
import { $t } from '../i18n';

const H = 190, PAD = 14;
type Drag = { kind: 'key'; key: Key; moved: boolean } | { kind: 'h1' | 'h2'; key: Key; next: Key; moved: boolean };

export function CurveEditor({ o }: { o: SceneObject }) {
  const s = useStore();
  const t = useTime(2);
  const p = s.project, d = p.duration;
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const drag = useRef<Drag | null>(null);
  const frozen = useRef<{ lo: number; hi: number } | null>(null);

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let numeric = animatedKeys(o).filter((k) => typeof o.tracks[k][0].v === 'number');
  if (s.bone) numeric = numeric.filter((k) => parseBoneKey(k)?.bone === s.bone);
  const k = s.curveKey && numeric.includes(s.curveKey) ? s.curveKey : numeric[0];
  if (!k) return <div className="empty" ref={wrap}>{$t('Este objeto no tiene valores animados todavía. Crea claves y aquí verás sus curvas.')}</div>;

  const tr = o.tracks[k];
  const N = 200, samples = Array.from({ length: N + 1 }, (_, i) => Number(valueAt(o, k, (i / N) * d)));
  let lo = Math.min(...samples, ...tr.map((x) => Number(x.v))), hi = Math.max(...samples, ...tr.map((x) => Number(x.v)));
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  // Mientras se arrastra, la escala queda fija para que el punto no "huya" del dedo.
  if (frozen.current) ({ lo, hi } = frozen.current);
  const X = (tt: number) => PAD + (tt / d) * (w - 2 * PAD);
  const Y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD);
  const path = samples.map((v, i) => `${i ? 'L' : 'M'}${X((i / N) * d).toFixed(1)} ${Y(v).toFixed(1)}`).join('');

  const toData = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).closest('svg')!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * w, py = ((e.clientY - r.top) / r.height) * H;
    return { tt: ((px - PAD) / (w - 2 * PAD)) * d, v: lo + (1 - (py - PAD) / (H - 2 * PAD)) * (hi - lo) };
  };

  // Manijas del tramo que empieza en la clave seleccionada (si su curva es personalizada).
  const sel = s.selKeys.find((x) => x.k === k || x.k === '*');
  const ki = sel ? tr.findIndex((x) => Math.abs(x.t - sel.t) < 1e-6) : -1;
  const a = ki >= 0 ? tr[ki] : undefined, b = ki >= 0 ? tr[ki + 1] : undefined;
  const span = a && b ? { dt: b.t - a.t, dv: Number(b.v) - Number(a.v) || (hi - lo) * 0.25 } : null;
  const h = a?.h ?? DEFAULT_HANDLES;
  const hp = (hx: number, hy: number) => a && span ? { x: X(a.t + hx * span.dt), y: Y(Number(a.v) + hy * span.dv) } : null;
  const h1 = a?.e === 'bezier' && b ? hp(h[0], h[1]) : null, h2 = a?.e === 'bezier' && b ? hp(h[2], h[3]) : null;

  const start = (e: React.PointerEvent, g: Drag) => {
    (e.currentTarget.closest('svg') as SVGSVGElement).setPointerCapture(e.pointerId);
    frozen.current = { lo, hi };
    drag.current = g;
    e.stopPropagation();
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const { tt, v } = toData(e);
    if (!g.moved) { store.begin(); g.moved = true; }
    if (g.kind === 'key') {
      g.key.v = Math.round(v * 100) / 100;
      const nt = snap(p, tt);
      if (Math.abs(nt - g.key.t) > 1e-6) moveKeys(o, [[k, g.key]], nt, p.fps);
      store.selKeys = [{ k, t: g.key.t }];
      store.setTime(g.key.t);
    } else {
      const dt = g.next.t - g.key.t, dv = Number(g.next.v) - Number(g.key.v) || (frozen.current!.hi - frozen.current!.lo) * 0.25;
      const hx = Math.min(1, Math.max(0, (tt - g.key.t) / dt)), hy = Math.round(((v - Number(g.key.v)) / dv) * 100) / 100;
      const cur = g.key.h ?? [...DEFAULT_HANDLES] as [number, number, number, number];
      g.key.h = g.kind === 'h1' ? [hx, hy, cur[2], cur[3]] : [cur[0], cur[1], hx, hy];
    }
    store.emit();
  };
  const onUp = () => {
    if (drag.current?.moved) store.end();
    drag.current = null;
    frozen.current = null;
  };

  return (
    <div className="curves" ref={wrap}>
      <div className="curve-bar">
        <select aria-label={$t('Propiedad')} value={k} onChange={(e) => store.set('curveKey', e.target.value)}>
          {numeric.map((x) => <option key={x} value={x}>{keyLabel(x)}</option>)}
        </select>
        <span className="note">{$t('Arrastra un punto para cambiar su tiempo y valor. Con la curva «Personalizada» aparecen dos manijas que dan forma al tramo.')}</span>
      </div>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={$t('Curva de {v0}', { v0: keyLabel(k) })}
        onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <line x1={PAD} x2={w - PAD} y1={Y(0)} y2={Y(0)} className="c-zero" />
        <path d={path} className="c-line" />
        <line x1={X(t)} x2={X(t)} y1={0} y2={H} className="c-ph" />
        {a && b && h1 && h2 && (
          <g className="c-handles">
            <line x1={X(a.t)} y1={Y(Number(a.v))} x2={h1.x} y2={h1.y} />
            <line x1={X(b.t)} y1={Y(Number(b.v))} x2={h2.x} y2={h2.y} />
            <circle cx={h1.x} cy={h1.y} r={7} className="c-h" onPointerDown={(e) => start(e, { kind: 'h1', key: a, next: b, moved: false })}><title>{$t('Manija de salida')}</title></circle>
            <circle cx={h2.x} cy={h2.y} r={7} className="c-h" onPointerDown={(e) => start(e, { kind: 'h2', key: a, next: b, moved: false })}><title>{$t('Manija de llegada')}</title></circle>
          </g>
        )}
        {tr.map((key) => (
          <circle key={key.t} cx={X(key.t)} cy={Y(Number(key.v))} r={7} className={`c-key${key === a ? ' sel' : ''}`}
            onPointerDown={(e) => { store.set('selKeys', [{ k, t: key.t }]); start(e, { kind: 'key', key, moved: false }); }}>
            <title>{`${key.t.toFixed(2)} s · ${Number(key.v).toFixed(2)}`}</title>
          </circle>
        ))}
        <text x={PAD} y={PAD - 2} className="c-lbl">{hi.toFixed(1)}</text>
        <text x={PAD} y={H - 2} className="c-lbl">{lo.toFixed(1)}</text>
      </svg>
      {a && b && a.e !== 'bezier' && (
        <div className="btns" style={{ marginTop: 6 }}>
          <button onClick={() => store.commit(() => { a.e = 'bezier'; a.h ??= [...DEFAULT_HANDLES]; })}>{$t('Editar este tramo con manijas')}</button>
        </div>
      )}
    </div>
  );
}
