// Renderer, sizing, optional bloom and the adaptive-quality governor.
import { ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer, type PerspectiveCamera, type Scene } from 'three';
import { OVERLAY_LAYER, type Quality } from '../contract';
import type { Bloom } from './bloom';

const DPR_CAP: Record<Quality, number> = { high: 2, medium: 1.5, low: 1 };
const SLOW_MS = 20;
const SLOW_FOR = 2;
const DPR_FLOOR = 0.75;

export class View {
  readonly renderer: WebGLRenderer;
  readonly maxDpr: number;
  dpr: number;
  width = 1;
  height = 1;
  /** True once bloom is rendering. */
  bloomOn = false;
  /** Number of times the governor stepped quality down. */
  drops = 0;
  /** Rolling average frame time in ms. */
  frameMs = 16.7;

  private bloom: Bloom | null = null;
  private bloomAllowed: boolean;
  private bloomLoading = false;
  private ro: ResizeObserver;
  private slowFor = 0;
  private grace = 2;
  private disposed = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private quality: Quality,
    private scene: Scene,
    private camera: PerspectiveCamera,
    private onResize: (w: number, h: number) => void,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: false,
      antialias: quality !== 'low',
      powerPreference: 'high-performance',
      stencil: false,
    });
    const r = this.renderer;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = SRGBColorSpace;
    r.setClearColor(0x05070d, 1);
    this.maxDpr = Math.min(window.devicePixelRatio || 1, DPR_CAP[quality]);
    this.dpr = this.maxDpr;
    this.bloomAllowed = quality !== 'low' && !new URLSearchParams(location.search).has('nobloom');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    if (this.bloomAllowed) void this.loadBloom();
  }

  /** Bloom code is a separate chunk that the low tier never downloads. */
  private async loadBloom() {
    if (this.bloomLoading || this.bloom) return;
    this.bloomLoading = true;
    try {
      const { createBloom } = await import('./bloom');
      if (this.disposed || !this.bloomAllowed) return;
      this.bloom = createBloom(this.renderer, this.scene, this.camera, this.width, this.height, this.quality);
      this.bloom.setStrength(this.bloomLevel * this.bloomBoost);
      this.bloomOn = true;
      this.grace = 2;
    } catch (err) {
      console.warn('[overdrive] bloom unavailable', err);
    } finally {
      this.bloomLoading = false;
    }
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.bloom?.setSize(w, h);
    this.onResize(w, h);
  }

  private bloomLevel = 1;
  private bloomBoost = 1;

  /** Bloom strength multiplier, for flashes. */
  setBloomBoost(k: number) {
    this.bloomBoost = k;
    this.bloom?.setStrength(this.bloomLevel * k);
  }

  /** The current world's bloom strength (its meta.bloom), cross-faded by the engine. */
  setBloomLevel(k: number) {
    if (Math.abs(k - this.bloomLevel) < 1e-4) return;
    this.bloomLevel = k;
    this.bloom?.setStrength(k * this.bloomBoost);
  }

  /** Skip governor sampling for a moment, e.g. while a stage builds its geometry. */
  hold(seconds: number) {
    this.grace = Math.max(this.grace, seconds);
  }

  /** Feed the governor one frame. Steps quality down after 2 s of slow frames. */
  sample(dt: number) {
    if (this.grace > 0) {
      this.grace -= dt;
      return;
    }
    this.frameMs += (dt * 1000 - this.frameMs) * 0.06;
    if (this.frameMs > SLOW_MS) this.slowFor += dt;
    else this.slowFor = Math.max(0, this.slowFor - dt * 0.5);
    if (this.slowFor < SLOW_FOR) return;
    this.slowFor = 0;
    this.grace = 1.5;
    this.frameMs = 16.7;
    if (this.bloom) {
      this.bloom.dispose();
      this.bloom = null;
      this.bloomOn = false;
      this.bloomAllowed = false;
      this.drops++;
    } else if (this.dpr > DPR_FLOOR + 0.01) {
      this.dpr = Math.max(DPR_FLOOR, Math.round((this.dpr - 0.25) * 100) / 100);
      this.drops++;
      this.resize();
    }
  }

  render() {
    const { renderer, scene, camera } = this;
    camera.layers.set(0);
    if (this.bloom) this.bloom.render();
    else renderer.render(scene, camera);
    // Labels go on top in a second pass, so bloom never washes over the text.
    const bg = scene.background;
    scene.background = null;
    renderer.autoClear = false;
    camera.layers.set(OVERLAY_LAYER);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.autoClear = true;
    scene.background = bg;
  }

  dispose() {
    this.disposed = true;
    this.ro.disconnect();
    this.bloom?.dispose();
    this.bloom = null;
    this.renderer.dispose();
  }
}
