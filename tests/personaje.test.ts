import { describe, it, expect } from 'vitest';
import { charLayout, normalizeDesign, randomDesign, TEMPLATES, charLayoutHeight } from '../src/engine/character';

describe('creador de personajes', () => {
  it('completa diseños viejos o incompletos', () => {
    const d = normalizeDesign({ hair: 'largo', acc: ['cuernos', 'nada' as never] });
    expect(d.hair).toBe('largo');
    expect(d.acc).toEqual(['cuernos']);
    expect(d.eyes).toBe('grandes');
  });
  it('los pies quedan en el suelo con cualquier proporción', () => {
    for (const t of TEMPLATES) {
      const L = charLayout(normalizeDesign(t.design));
      const foot = L.hipY + L.pos.musloI[1] - L.thigh - L.shin - 0.075;
      expect(Math.abs(foot)).toBeLessThan(0.05);
    }
  });
  it('el chibi tiene la cabeza más grande y es más bajo', () => {
    const chibi = normalizeDesign({ style: 'chibi' }), real = normalizeDesign({ style: 'realista' });
    expect(charLayout(chibi).headR).toBeGreaterThan(charLayout(real).headR * 1.8);
    expect(charLayoutHeight(chibi)).toBeLessThan(charLayoutHeight(real));
  });
  it('el azar siempre da un diseño válido', () => {
    let s = 1;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 30; i++) {
      const r = randomDesign(rnd);
      expect(normalizeDesign(r.design)).toEqual(r.design);
      expect(r.skin).toMatch(/^#/);
    }
  });
});
