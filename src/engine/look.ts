// Ajustes del acabado de imagen (sin dependencias de 3D, para poder usarlos en cualquier parte).
import type { PostSettings } from './types';
import { $t } from '../i18n';

export const DEFAULT_POST: PostSettings = {
  on: false, bloom: 0.35, bloomThreshold: 0.88, bloomRadius: 0.4, dof: false, aperture: 0.4,
  exposure: 1, contrast: 1.05, saturation: 1.1, warmth: 0, vignette: 0.35, grain: 0.15, trail: 0, env: 'estudio',
};

export const POST_PRESETS: Record<string, { label: string; p: Partial<PostSettings> }> = {
  anime: { label: $t('Anime brillante'), p: { on: true, bloom: 0.45, bloomThreshold: 0.88, bloomRadius: 0.35, contrast: 1.1, saturation: 1.25, warmth: 0.1, vignette: 0.2, grain: 0, dof: false } },
  cine: { label: $t('Cine'), p: { on: true, bloom: 0.25, bloomThreshold: 0.92, contrast: 1.15, saturation: 0.9, warmth: 0.25, vignette: 0.5, grain: 0.18, dof: true, aperture: 0.5 } },
  suave: { label: $t('Suave'), p: { on: true, bloom: 0.3, bloomThreshold: 0.88, contrast: 0.95, saturation: 1, warmth: 0.05, vignette: 0.25, grain: 0.05, dof: true, aperture: 0.25 } },
  accion: { label: $t('Acción'), p: { on: true, bloom: 0.6, bloomThreshold: 0.82, contrast: 1.2, saturation: 1.3, vignette: 0.45, grain: 0.2, trail: 0.6, dof: false } },
};

