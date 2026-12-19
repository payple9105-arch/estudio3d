import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { EN } from '../src/i18n/en';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? (f === 'i18n' ? [] : files(p)) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe('idiomas', () => {
  const keys = new Set<string>();
  for (const f of files('src')) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\$t\('((?:[^'\\]|\\.)*)'/g)) keys.add(m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\'));
  }
  it('cada texto de la app tiene traducción al inglés', () => {
    const missing = [...keys].filter((k) => !(k in EN));
    expect(missing).toEqual([]);
  });
  it('las traducciones no inventan variables', () => {
    const bad = Object.entries(EN).filter(([es, en]) => (en.match(/\{v\d\}/g) ?? []).some((v) => !es.includes(v)));
    expect(bad).toEqual([]);
  });
});
