import { describe, expect, it } from 'vitest';
import { EASES } from '../src/engine/easing';
import { findKey, lerpColor, moveKeys, removeKey, setKey, setProp, snap, valueAt } from '../src/engine/evaluate';
import { History } from '../src/engine/history';
import { makeObject } from '../src/engine/objects';
import { PRESETS } from '../src/engine/presets';
import { blankProject, normalizeProject, sampleProject } from '../src/engine/sample';

describe('curvas', () => {
  it('empiezan en 0 y terminan en 1', () => {
    for (const [name, f] of Object.entries(EASES)) {
      expect(f(0), name).toBeCloseTo(0, 5);
      expect(f(1), name).toBeCloseTo(1, 5);
    }
  });
  it('paso se queda en 0 hasta el final', () => expect(EASES.paso(0.99)).toBe(0));
});

describe('evaluación', () => {
  const p = blankProject();
  it('sin claves usa el valor base', () => {
    const o = makeObject('cubo');
    expect(valueAt(o, 'py', 3)).toBe(0.5);
  });
  it('interpola números entre claves', () => {
    const o = makeObject('cubo');
    setKey(o, 'px', 0, 0, p.fps, 'lin'); setKey(o, 'px', 2, 10, p.fps);
    expect(valueAt(o, 'px', 1)).toBeCloseTo(5);
    expect(valueAt(o, 'px', -1)).toBe(0);
    expect(valueAt(o, 'px', 9)).toBe(10);
  });
  it('interpola colores', () => {
    expect(lerpColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    const o = makeObject('cubo');
    setKey(o, 'color', 0, '#ff0000', p.fps, 'lin'); setKey(o, 'color', 1, '#0000ff', p.fps);
    expect(valueAt(o, 'color', 0.5)).toBe('#800080');
  });
  it('una clave en el mismo fotograma se reemplaza', () => {
    const o = makeObject('cubo');
    setKey(o, 'px', 1, 1, p.fps); setKey(o, 'px', 1.01, 2, p.fps);
    expect(o.tracks.px).toHaveLength(1);
    expect(o.tracks.px[0].v).toBe(2);
  });
  it('setProp sin auto-clave cambia el valor base', () => {
    const o = makeObject('cubo');
    setProp(p, o, 'px', 4, 1, false);
    expect(o.props.px).toBe(4);
    expect(o.tracks.px).toBeUndefined();
  });
  it('borrar la última clave deja su valor como base', () => {
    const o = makeObject('cubo');
    const k = setKey(o, 'px', 1, 7, p.fps);
    removeKey(o, 'px', k);
    expect(o.tracks.px).toBeUndefined();
    expect(o.props.px).toBe(7);
  });
  it('mover una clave sobre otra la reemplaza', () => {
    const o = makeObject('cubo');
    const a = setKey(o, 'px', 1, 1, p.fps); setKey(o, 'px', 2, 2, p.fps);
    moveKeys(o, [['px', a]], 2, p.fps);
    expect(o.tracks.px).toHaveLength(1);
    expect(o.tracks.px[0].v).toBe(1);
  });
  it('snap ajusta al fotograma y a la duración', () => {
    expect(snap(p, 0.51)).toBeCloseTo(0.5, 5);
    expect(snap(p, 99)).toBe(p.duration);
    expect(snap(p, -1)).toBe(0);
  });
});

describe('presets y proyectos', () => {
  it('caminar crea claves en las piernas', () => {
    const p = blankProject(), o = makeObject('personaje');
    PRESETS.walk.run(p, o, 0);
    expect(findKey(o, 'b.musloI.x', 0, p.fps)).toBeTruthy();
    expect(o.tracks['b.musloI.x'].length).toBeGreaterThan(4);
  });
  it('la escena de ejemplo es válida y sobrevive a JSON', () => {
    const s = sampleProject();
    const back = normalizeProject(JSON.parse(JSON.stringify(s)));
    expect(back?.objects.length).toBe(s.objects.length);
    expect(normalizeProject({ hola: 1 })).toBeNull();
  });
});

describe('historial', () => {
  it('deshace y rehace', () => {
    const h = new History<{ n: number }>();
    h.push({ n: 1 });
    const prev = h.undo({ n: 2 });
    expect(prev).toEqual({ n: 1 });
    expect(h.redo({ n: 1 })).toEqual({ n: 2 });
    expect(h.canRedo).toBe(false);
  });
});

import { cameraAt } from '../src/engine/evaluate';
import { keyLabel, parseBoneKey } from '../src/engine/objects';

describe('fase 2', () => {
  it('lee claves de huesos con nombres raros', () => {
    expect(parseBoneKey('b.mixamorig:LeftArm.x')).toEqual({ bone: 'mixamorig:LeftArm', axis: 'x' });
    expect(parseBoneKey('b.Arm.L.z')).toEqual({ bone: 'Arm.L', axis: 'z' });
    expect(parseBoneKey('px')).toBeNull();
    expect(keyLabel('b.mixamorig:LeftArm.y')).toBe('LeftArm Y');
    expect(keyLabel('b.brazoI.x')).toBe('Brazo izq. X');
  });
  it('elige la cámara según los cortes', () => {
    const p = { cam: 'a', cuts: [{ t: 1, cam: 'b' }, { t: 3, cam: 'c' }] };
    expect(cameraAt(p, 0)).toBe('a');
    expect(cameraAt(p, 1)).toBe('b');
    expect(cameraAt(p, 2.9)).toBe('b');
    expect(cameraAt(p, 5)).toBe('c');
  });
  it('los proyectos viejos reciben estilo y cortes', () => {
    const old = JSON.parse(JSON.stringify(blankProject()));
    delete old.cuts; delete old.style;
    const n = normalizeProject({ ...old, assets: { x: 1 } })!;
    expect(n.cuts).toEqual([]);
    expect(n.style).toBe('real');
    expect('assets' in n).toBe(false);
  });
});
