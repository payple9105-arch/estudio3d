// Efectos listos para las partículas.
import type { SceneObject, Value } from './types';
import { $t } from '../i18n';

export const PARTICLE_PRESETS: Record<string, { label: string; props: Record<string, Value> }> = {
  fuego: { label: $t('Fuego'), props: { rate: 90, speed: 1.2, life: 0.9, gravity: 2.5, spread: 18, area: 0.15, size: 0.35, color: '#ffcf4a', color2: '#ff2a00', blend: 0 } },
  humo: { label: $t('Humo'), props: { rate: 25, speed: 0.6, life: 3.5, gravity: 0.6, spread: 25, area: 0.2, size: 0.9, color: '#9a9a9a', color2: '#2a2a2a', blend: 1 } },
  chispas: { label: $t('Chispas'), props: { rate: 70, speed: 4, life: 1, gravity: -6, spread: 50, area: 0, size: 0.08, color: '#fff2b0', color2: '#ff7a00', blend: 0 } },
  magia: { label: $t('Magia'), props: { rate: 50, speed: 1, life: 2, gravity: 0.8, spread: 180, area: 0.4, size: 0.14, color: '#b6f3ff', color2: '#c45cff', blend: 0 } },
  nieve: { label: $t('Nieve'), props: { py: 6, rate: 60, speed: 0.3, life: 7, gravity: -0.6, spread: 180, area: 6, size: 0.12, color: '#ffffff', color2: '#dfe9ff', blend: 1 } },
  lluvia: { label: $t('Lluvia'), props: { py: 7, rate: 180, speed: 0, life: 1.3, gravity: -9.8, spread: 0, area: 6, size: 0.05, color: '#a9c7ff', color2: '#a9c7ff', blend: 1 } },
};

/** Aplica un efecto: cambia los valores base y quita la animación de esas propiedades. */
export function applyParticlePreset(o: SceneObject, name: string) {
  const pr = PARTICLE_PRESETS[name];
  if (!pr) return;
  for (const [k, v] of Object.entries(pr.props)) { o.props[k] = v; delete o.tracks[k]; }
}
