import { describe, expect, it } from 'vitest';
import { decimate, poseToBones, smoothFrames, writeMocap, type Landmark } from '../src/engine/mocap';
import { makeObject } from '../src/engine/objects';
import { blankProject } from '../src/engine/sample';
import { newCode, normalizeCode } from '../src/cloud/api';

/** Pose sintética en coordenadas de MediaPipe (y hacia abajo), persona de frente a la cámara. */
function pose(over: Record<number, [number, number, number]> = {}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 1 }));
  const set = (i: number, x: number, y: number, z = 0) => { lm[i] = { x, y, z, visibility: 1 }; };
  set(0, 0, -0.62, -0.08);                      // nariz
  set(11, 0.18, -0.5); set(12, -0.18, -0.5);    // hombros (izq. a la derecha de la imagen)
  set(13, 0.18, -0.22); set(14, -0.18, -0.22);  // codos (brazos abajo)
  set(15, 0.18, 0.05); set(16, -0.18, 0.05);    // muñecas
  set(23, 0.1, 0); set(24, -0.1, 0);            // caderas
  set(25, 0.1, 0.44); set(26, -0.1, 0.44);      // rodillas
  set(27, 0.1, 0.88); set(28, -0.1, 0.88);      // tobillos
  for (const [i, v] of Object.entries(over)) set(Number(i), ...v);
  return lm;
}
const near = (a: number[], b: number[], tol = 3) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(tol));

describe('captura de movimiento', () => {
  it('de pie con los brazos abajo da la pose neutra', () => {
    const b = poseToBones(pose());
    near(b.cadera, [0, 0, 0]); near(b.brazoI, [0, 0, 0]); near(b.antebrazoD, [0, 0, 0]); near(b.musloI, [0, 0, 0]);
  });
  it('brazos en cruz giran 90° hacia afuera', () => {
    const b = poseToBones(pose({ 13: [0.46, -0.5, 0], 15: [0.74, -0.5, 0], 14: [-0.46, -0.5, 0], 16: [-0.74, -0.5, 0] }));
    near(b.brazoI, [0, 0, 90]);
    near(b.brazoD, [0, 0, -90]);
    near(b.antebrazoI, [0, 0, 0]);
  });
  it('rodilla adelante dobla el muslo hacia adelante', () => {
    const b = poseToBones(pose({ 25: [0.1, 0.2, -0.38], 27: [0.1, 0.64, -0.38] })); // z negativo = hacia la cámara
    expect(b.musloI[0]).toBeLessThan(-45); // rotación X negativa = pierna adelante
  });
  it('suaviza y reduce claves sin perder la forma', () => {
    const f = [pose(), pose({ 15: [0.3, 0, 0] }), pose()];
    expect(smoothFrames(f)[1]![15].x).toBeCloseTo((0.18 + 0.3 + 0.18) / 3, 5);
    const keys = Array.from({ length: 30 }, (_, i) => ({ t: i / 30, v: i * 2, e: 'lin' as const }));
    expect(decimate(keys)).toHaveLength(2);
  });
  it('escribe las claves en el personaje', () => {
    const p = blankProject(), o = makeObject('personaje');
    const poses = [poseToBones(pose()), poseToBones(pose({ 13: [0.46, -0.5, 0], 15: [0.74, -0.5, 0] }))];
    const n = writeMocap(p, o, 1, [1, 1.5], poses);
    expect(n).toBeGreaterThan(0);
    expect(o.tracks['b.brazoI.z'].map((k) => Math.round(Number(k.v)) + 0)).toEqual([0, 90]);
  });
});

describe('nube', () => {
  it('los códigos son largos, legibles y únicos', () => {
    const a = newCode(), b = newCode();
    expect(a).toMatch(/^e3d-([a-z2-9]{4}-){4}[a-z2-9]{4}$/);
    expect(a.length).toBeGreaterThanOrEqual(24);
    expect(a).not.toBe(b);
    expect(normalizeCode('  E3D-ABCD-efgh  ')).toBe('e3d-abcd-efgh');
  });
});
