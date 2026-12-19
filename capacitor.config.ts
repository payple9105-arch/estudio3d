import type { CapacitorConfig } from '@capacitor/cli';

// App nativa (Android y iOS) a partir de la versión web construida en dist/.
// appId es el identificador único en las tiendas: cámbialo antes de publicar si quieres otro.
const config: CapacitorConfig = {
  appId: 'io.github.payple9105arch.estudio3d',
  appName: 'Estudio 3D',
  webDir: 'dist',
  backgroundColor: '#111216',
  android: { allowMixedContent: false },
  ios: { contentInset: 'always' },
};

export default config;
