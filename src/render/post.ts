// Acabado de imagen (posprocesado): brillo, profundidad de campo, color, viñeta, grano y estela de movimiento.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import type { PostSettings } from '../engine/types';
export { DEFAULT_POST, POST_PRESETS } from '../engine/look';

/** Dibuja la escena (con contorno anime si hace falta) dentro de la cadena de efectos. */
class ScenePass extends Pass {
  outline: OutlineEffect | null = null;
  constructor(public scene: THREE.Scene, public camera: THREE.Camera) { super(); this.needsSwap = false; }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    renderer.setRenderTarget(this.renderToScreen ? null : read);
    renderer.clear();
    if (this.outline) this.outline.render(this.scene, this.camera);
    else renderer.render(this.scene, this.camera);
  }
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    exposure: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, warmth: { value: 0 },
    vignette: { value: 0 }, grain: { value: 0 }, seed: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float exposure, contrast, saturation, warmth, vignette, grain, seed;
    varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p + seed, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * exposure;
      col += vec3(0.06, 0.02, -0.06) * warmth * (col.r + col.g + col.b) / 3.0;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation);
      col = (col - 0.18) * contrast + 0.18;
      float d = distance(vUv, vec2(0.5));
      col *= 1.0 - vignette * smoothstep(0.3, 0.85, d);
      col += (rnd(vUv * 1000.0) - 0.5) * grain * 0.12;
      gl_FragColor = vec4(max(col, 0.0), c.a);
    }`,
};

export class PostFX {
  readonly composer: EffectComposer;
  private scenePass: ScenePass;
  private bokeh: BokehPass;
  private bloom: UnrealBloomPass;
  private trail: AfterimagePass;
  private grade: ShaderPass;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.composer = new EffectComposer(renderer);
    this.scenePass = new ScenePass(scene, camera);
    this.bokeh = new BokehPass(scene, camera, { focus: 5, aperture: 0.002, maxblur: 0.012 });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.4, 0.8);
    this.trail = new AfterimagePass(0);
    this.grade = new ShaderPass(GradeShader);
    for (const p of [this.scenePass, this.bokeh, this.bloom, this.trail, this.grade, new OutputPass()]) this.composer.addPass(p);
  }

  setSize(w: number, h: number, ratio: number) {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
  }

  /** Borra la estela acumulada (al saltar en el tiempo o empezar a exportar). */
  resetTrail() {
    const t = this.trail as unknown as { textureOld?: THREE.WebGLRenderTarget };
    if (t.textureOld) { this.renderer.setRenderTarget(t.textureOld); this.renderer.clear(); this.renderer.setRenderTarget(null); }
  }

  render(camera: THREE.PerspectiveCamera, s: PostSettings, outline: OutlineEffect | null, focus: number, seed: number) {
    this.scenePass.camera = camera;
    this.scenePass.outline = outline;
    this.bokeh.enabled = s.dof && s.aperture > 0;
    if (this.bokeh.enabled) {
      const b = this.bokeh as unknown as { camera: THREE.Camera; uniforms: Record<string, { value: number }> };
      b.camera = camera;
      b.uniforms.focus.value = focus;
      b.uniforms.aperture.value = s.aperture * 0.01;
      b.uniforms.nearClip.value = camera.near;
      b.uniforms.farClip.value = camera.far;
      b.uniforms.aspect.value = camera.aspect;
    }
    this.bloom.enabled = s.bloom > 0;
    this.bloom.strength = s.bloom; this.bloom.threshold = s.bloomThreshold; this.bloom.radius = s.bloomRadius;
    this.trail.enabled = s.trail > 0;
    (this.trail.uniforms as Record<string, { value: number }>).damp.value = 0.55 + s.trail * 0.4;
    const u = this.grade.uniforms as Record<string, { value: number }>;
    u.exposure.value = s.exposure; u.contrast.value = s.contrast; u.saturation.value = s.saturation;
    u.warmth.value = s.warmth; u.vignette.value = s.vignette; u.grain.value = s.grain; u.seed.value = seed;
    this.composer.render();
  }
}
