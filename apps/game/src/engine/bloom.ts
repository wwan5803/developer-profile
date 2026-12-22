// Bloom post-processing. Dynamically imported by view.ts, so it ships as its
// own chunk and the 'low' tier never downloads it.
import {
  HalfFloatType,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Quality } from '../contract';

export interface Bloom {
  render(): void;
  setSize(w: number, h: number): void;
  /** Multiplier on the base strength. */
  setStrength(k: number): void;
  dispose(): void;
}

/**
 * Base strength. Each world scales it by its meta.bloom (the engine
 * cross-fades the level between worlds), so every world is authored for the
 * no-bloom look and bloom only adds glow.
 */
const STRENGTH = 0.62;
const THRESHOLD = 0.5;

export function createBloom(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  w: number,
  h: number,
  quality: Quality,
): Bloom {
  const size = renderer.getDrawingBufferSize(new Vector2());
  const target = new WebGLRenderTarget(size.x, size.y, {
    type: HalfFloatType,
    samples: quality === 'high' ? 4 : 0,
  });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(w, h), STRENGTH, 0.45, THRESHOLD);
  // A single NaN or Inf pixel would spread over the whole frame through the
  // blur and black it out, so the high pass drops any non-finite texel.
  const hp = bloom.materialHighPassFilter;
  hp.fragmentShader = hp.fragmentShader.replace(
    'vec4 texel = texture2D( tDiffuse, vUv );',
    'vec4 texel = texture2D( tDiffuse, vUv );\n' +
      'if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.0);\n' +
      'texel = clamp(texel, 0.0, 64.0);',
  );
  composer.addPass(bloom);
  const output = new OutputPass();
  composer.addPass(output);

  return {
    render: () => composer.render(),
    setSize(nw, nh) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(nw, nh);
    },
    setStrength(k) {
      bloom.strength = STRENGTH * k;
    },
    dispose() {
      bloom.dispose();
      output.dispose();
      composer.dispose();
      target.dispose();
    },
  };
}
