import { describe, expect, it } from 'vitest';
import { cubicBezier } from '../src/engine/easing';
import { copyKeys, pasteKeys } from '../src/engine/clipboard';
import { setKey, valueAt } from '../src/engine/evaluate';
import { makeObject } from '../src/engine/objects';
import { blankProject, normalizeProject } from '../src/engine/sample';

describe('curvas personalizadas', () => {
  it('cubic-bezier lineal y extremos', () => {
    const lin = cubicBezier(0, 0, 1, 1);
    for (const u of [0, 0.25, 0.5, 0.9, 1]) expect(lin(u)).toBeCloseTo(u, 4);
    const ease = cubicBezier(0.42, 0, 0.58, 1);
    expect(ease(0.5)).toBeCloseTo(0.5, 3);
    expect(ease(0.1)).toBeLessThan(0.05);
  });
  it('las manijas cambian la interpolación de la clave', () => {
    const p = blankProject(), o = makeObject('cubo');
    setKey(o, 'px', 0, 0, p.fps, 'bezier', [0.9, 0, 1, 0.1]); // arranca muy lento
    setKey(o, 'px', 1, 10, p.fps);
    expect(Number(valueAt(o, 'px', 0.5))).toBeLessThan(1.5);
    o.tracks.px[0].h = [0, 0.9, 0.1, 1];                         // arranca muy rápido
    expect(Number(valueAt(o, 'px', 0.5))).toBeGreaterThan(8.5);
  });
});

describe('copiar, pegar y acciones', () => {
  it('copia claves con tiempos relativos y las pega en otro objeto', () => {
    const p = blankProject(), a = makeObject('cubo'), b = makeObject('cubo');
    setKey(a, 'px', 1, 0, p.fps, 'lin'); setKey(a, 'px', 2, 5, p.fps); setKey(a, 'py', 1.5, 2, p.fps, 'bezier', [0.1, 0.2, 0.3, 0.4]);
    const clip = copyKeys(a, 'all')!;
    expect(clip.length).toBeCloseTo(1);
    expect(clip.keys.px.map((k) => k.dt)).toEqual([0, 1]);
    const n = pasteKeys(p, b, clip, 3);
    expect(n).toBe(3);
    expect(b.tracks.px.map((k) => k.t)).toEqual([3, 4]);
    expect(b.tracks.py[0].h).toEqual([0.1, 0.2, 0.3, 0.4]);
  });
  it('copia solo la selección y descarta lo que no cabe en la duración', () => {
    const p = blankProject(), a = makeObject('cubo');
    setKey(a, 'px', 0, 0, p.fps); setKey(a, 'px', 2, 5, p.fps); setKey(a, 'py', 2, 1, p.fps);
    const clip = copyKeys(a, [{ k: 'px', t: 2 }])!;
    expect(Object.keys(clip.keys)).toEqual(['px']);
    expect(pasteKeys(p, a, copyKeys(a, 'all')!, 5)).toBe(1); // solo cabe la de dt=0; las de dt=2 caerían en 7 s > 6 s
  });
  it('los proyectos viejos reciben acabado y acciones', () => {
    const old = JSON.parse(JSON.stringify(blankProject()));
    delete old.post; delete old.actions;
    const n = normalizeProject(old)!;
    expect(n.actions).toEqual([]);
    expect(n.post.on).toBe(false);
    expect(n.post.env).toBe('estudio');
  });
});
