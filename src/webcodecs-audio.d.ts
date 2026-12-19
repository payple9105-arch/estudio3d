// Tipos mínimos de WebCodecs para audio (TypeScript 5.6 aún no los incluye en lib.dom).
interface AudioDataInit {
  format: 'f32-planar' | 'f32' | 's16' | 's16-planar';
  sampleRate: number;
  numberOfFrames: number;
  numberOfChannels: number;
  timestamp: number;
  data: BufferSource;
}
declare class AudioData {
  constructor(init: AudioDataInit);
  close(): void;
}
interface EncodedAudioChunk { readonly byteLength: number; readonly timestamp: number }
interface AudioEncoderConfig { codec: string; sampleRate: number; numberOfChannels: number; bitrate?: number }
declare class AudioEncoder {
  constructor(init: { output: (chunk: EncodedAudioChunk, meta?: unknown) => void; error: (e: unknown) => void });
  static isConfigSupported(c: AudioEncoderConfig): Promise<{ supported?: boolean }>;
  configure(c: AudioEncoderConfig): void;
  encode(d: AudioData): void;
  flush(): Promise<void>;
  close(): void;
}

/** Versión de la app (package.json), la pone Vite al construir. */
declare const __APP_VERSION__: string;
