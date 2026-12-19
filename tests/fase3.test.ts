import { describe, expect, it } from 'vitest';
import { guessMouthMorph, mouthCurve, writeMouthKeys } from '../src/engine/lipsync';
import { bakePhysics } from '../src/engine/physics';
import { keyLabel, makeObject } from '../src/engine/objects';
import { blankProject } from '../src/engine/sample';
import { valueAt } from '../src/engine/evaluate';

describe('labios', () => {
  // 1 s de silencio, 1 s de "voz" (tono con sílabas), 1 s de silencio
  const sr = 8000, s = new Float32Array(sr * 3);
  for (let i = sr; i < sr * 2; i++) s[i] = Math.sin(i * 0.3) * (0.5 + 0.5 * Math.sin((i / sr) * Math.PI * 8));
  const curve = mouthCurve(s, sr, { fps: 30, duration: 3, offset: 0 });
  it('la boca se cierra en silencio y se abre al hablar', () => {
    expect(Math.max(...curve.slice(0, 25))).toBe(0);
    expect(Math.max(...curve.slice(30, 60))).toBeGreaterThan(0.6);
    expect(curve[89]).toBeLessThan(0.05);
  });
  it('respeta el desfase del audio', () => {
    const c2 = mouthCurve(s, sr, { fps: 30, duration: 4, offset: 1 });
    expect(Math.max(...c2.slice(0, 55))).toBe(0);
    expect(Math.max(...c2.slice(60, 90))).toBeGreaterThan(0.6);
  });
  it('escribe pocas claves pero sigue la curva', () => {
    const p = blankProject(), o = makeObject('personaje');
    const n = writeMouthKeys(p, o, 'boca', curve, 0, 3);
    expect(n).toBeGreaterThan(4);
    expect(n).toBeLessThan(curve.length);
    expect(Number(valueAt(o, 'boca', 0.5))).toBe(0);
  });
  it('encuentra la expresión de boca de un VRM', () => {
    expect(guessMouthMorph(['Fcl_EYE_Close', 'Fcl_MTH_A', 'Fcl_MTH_I'])).toBe('Fcl_MTH_A');
    expect(guessMouthMorph(['blink', 'jawOpen'])).toBe('jawOpen');
    expect(keyLabel('m.Fcl_MTH_A')).toBe('Cara: Fcl_MTH_A');
  });
});

describe('física', () => {
  it('una caja que cae queda apoyada en el suelo', async () => {
    const p = blankProject();
    p.duration = 3;
    const box = makeObject('cubo', 'Caja', { py: 3, fisica: 1 });
    const wall = makeObject('cubo', 'Fija', { px: 5, py: 0.5, fisica: 2 });
    p.objects.push(box, wall);
    const r = await bakePhysics(p);
    expect(r.bodies).toBe(1);
    expect(box.tracks.py.length).toBe(91);
    expect(Number(valueAt(box, 'py', 0))).toBeCloseTo(3, 2);
    expect(Number(valueAt(box, 'py', 3))).toBeCloseTo(0.5, 1);
    expect(wall.tracks.py).toBeUndefined();
  });
});
