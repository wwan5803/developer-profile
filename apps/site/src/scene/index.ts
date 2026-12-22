import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  LineSegments,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
  type IUniform,
} from 'three';
import { addFrame, onNextFrame } from '@profile/shared/loop';
import { whenVisible } from '../perf/visibility';
import type { Quality } from '@profile/shared/quality';
import { buildGrid } from './graph';
import { hubFrag, hubVert, lineFrag, lineVert, nodeFrag, nodeVert } from './shaders';

export interface HeroOptions {
  quality: Quality;
  reducedMotion: boolean;
}

export interface Hero {
  /** Scroll progress through the hero, 0..1. The camera dollies forward and the scene dims. */
  setScroll(p: number): void;
  /** Sends a ripple out from a point given in client (viewport) pixels, like `event.clientX/Y`. */
  pulse(x: number, y: number): void;
}

/** Tunables, kept in one place. */
const KNOBS = {
  bg: 0x05070d,
  fov: 50,
  fovPortrait: 62,
  camera: { x: 0, y: 3.4, z: 9.5 },
  lookAt: { x: 0, y: -2.2, z: -6 },
  /** Landscape only: slides the camera left so the main hub sits right of the left-aligned copy. */
  shiftX: -5,
  parallax: { x: 0.9, y: 0.45, damping: 3 },
  scroll: { dolly: 5, drop: 1.2, tilt: 2.6, dim: 0.9, damping: 8 },
  pointerRadius: 2.6,
  nodeSize: 0.16,
  hubSize: 2.6,
  fog: { near: 6, far: 27 },
  introSeconds: 1.6,
  linesDelay: 0.7,
  linesSeconds: 1.3,
  /** Time the static (reduced-motion) frame is frozen at: pulses sit mid-edge. */
  staticTime: 7.3,
  pixelRatio: { high: 2, medium: 1.5, low: 1 } as Record<Quality, number>,
};

export async function createHero(canvas: HTMLCanvasElement, opts: HeroOptions): Promise<Hero> {
  const { quality, reducedMotion } = opts;
  const parent = canvas.parentElement ?? document.body;

  // Throws when WebGL 2 is unavailable; main.ts then shows the static fallback.
  const renderer = new WebGLRenderer({
    canvas,
    antialias: quality !== 'low',
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    depth: false,
  });
  renderer.setClearColor(KNOBS.bg, 1);

  const scene = new Scene();
  const camera = new PerspectiveCamera(KNOBS.fov, 1, 0.1, 80);
  const look = new Vector3(KNOBS.lookAt.x, KNOBS.lookAt.y, KNOBS.lookAt.z);
  camera.position.set(KNOBS.camera.x, KNOBS.camera.y, KNOBS.camera.z);
  camera.lookAt(look);

  // Uniform objects are shared by reference across all materials.
  const U = {
    uTime: { value: reducedMotion ? KNOBS.staticTime : 0 },
    uIntro: { value: reducedMotion ? 1 : 0 },
    uLines: { value: reducedMotion ? 1 : 0 },
    uPointer: { value: new Vector3(0, 0, 0) },
    uPointerR: { value: KNOBS.pointerRadius },
    uRipples: { value: [new Vector3(0, 0, -1e3), new Vector3(0, 0, -1e3), new Vector3(0, 0, -1e3)] },
    uDim: { value: 1 },
    uFog: { value: [KNOBS.fog.near, KNOBS.fog.far] },
    uScale: { value: 1 },
  };
  const shared: Record<string, IUniform> = U;

  const grid = buildGrid(quality);
  const geometry = (attrs: Record<string, [Float32Array, number]>) => {
    const geo = new BufferGeometry();
    for (const [name, [data, size]] of Object.entries(attrs)) geo.setAttribute(name, new BufferAttribute(data, size));
    return geo;
  };
  const material = (vertexShader: string, fragmentShader: string, size?: number, defines?: Record<string, string>) =>
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      uniforms: size === undefined ? shared : { ...shared, uSize: { value: size } },
      vertexShader,
      fragmentShader,
      defines: defines ?? {},
    });

  const lineGeo = geometry({ position: [grid.linePos, 3], aProg: [grid.lineProg, 1], aEdge: [grid.lineEdge, 4] });
  const nodeGeo = geometry({ position: [grid.nodePos, 3], aData: [grid.nodeData, 4] });
  const hubGeo = geometry({ position: [grid.hubPos, 3], aData: [grid.hubData, 4] });
  // Drawn in this order: an optional wide, faint pass that fakes bloom, then
  // the power lines, the device nodes, and the hubs (the retailer and cloud
  // endpoints the pulses converge on).
  const layers = [
    quality === 'high' && new Points(nodeGeo, material(nodeVert, nodeFrag, KNOBS.nodeSize, { GLOW: '' })),
    new LineSegments(lineGeo, material(lineVert, lineFrag)),
    new Points(nodeGeo, material(nodeVert, nodeFrag, KNOBS.nodeSize)),
    new Points(hubGeo, material(hubVert, hubFrag, KNOBS.hubSize)),
  ];
  layers.forEach((o, i) => {
    if (!o) return;
    o.renderOrder = i;
    o.frustumCulled = false; // the shader displaces vertices, and each is one draw call anyway
    scene.add(o);
  });

  // ---- State (all preallocated; the frame loop allocates nothing) ----
  let width = 0;
  let rect = canvas.getBoundingClientRect();
  let visible = false,
    lost = false;
  let t0 = -1;
  let scrollTarget = 0,
    scroll = 0;
  // The pointer in client pixels and in normalised device coordinates, and how strongly it charges the field.
  let pointerX = 0,
    pointerY = 0,
    ndcX = 0,
    ndcY = 0,
    strength = 0;
  let pointerDirty = false,
    pointerActive = false;
  let camOffX = 0,
    camOffY = 0,
    shiftX = 0;
  let rippleSlot = 0;
  const hit = new Vector3();
  const ray = new Vector3();
  const tap = new Vector3();
  const smoothPointer = new Vector3();

  /** Projects client pixels onto the y = 0 plane. Returns false if the ray misses it. */
  const project = (cx: number, cy: number, out: Vector3): boolean => {
    if (!rect.width || !rect.height) return false;
    ray.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1, 0.5);
    ray.unproject(camera).sub(camera.position).normalize();
    if (ray.y > -1e-4) return false;
    const d = -camera.position.y / ray.y;
    out.copy(camera.position).addScaledVector(ray, d);
    return true;
  };

  const updateCamera = () => {
    const s = scroll * scroll * (3 - 2 * scroll);
    camera.position.set(
      KNOBS.camera.x + shiftX + camOffX,
      KNOBS.camera.y + camOffY - s * KNOBS.scroll.drop,
      KNOBS.camera.z - s * KNOBS.scroll.dolly,
    );
    look.set(KNOBS.lookAt.x + shiftX + camOffX * 0.3, KNOBS.lookAt.y - s * KNOBS.scroll.tilt, KNOBS.lookAt.z);
    camera.lookAt(look);
    U.uDim.value = 1 - s * KNOBS.scroll.dim;
  };

  const render = () => {
    if (lost || !width) return;
    renderer.render(scene, camera);
  };

  // ---- Frame loop (animated mode) ----
  const frame = (t: number, dt: number) => {
    if (lost) return;
    if (t0 < 0) t0 = t;
    const time = t - t0;
    U.uTime.value = time;
    U.uIntro.value = Math.min(time / KNOBS.introSeconds, 1);
    U.uLines.value = Math.min(Math.max((time - KNOBS.linesDelay) / KNOBS.linesSeconds, 0), 1);

    if (pointerDirty) {
      pointerDirty = false;
      rect = canvas.getBoundingClientRect();
      ndcX = Math.max(-1, Math.min(1, ((pointerX - rect.left) / rect.width) * 2 - 1));
      ndcY = Math.max(-1, Math.min(1, -((pointerY - rect.top) / rect.height) * 2 + 1));
      if (project(pointerX, pointerY, hit)) {
        if (strength < 0.01) smoothPointer.copy(hit);
      } else {
        pointerActive = false;
      }
    }

    const k = 1 - Math.exp(-dt * 10);
    strength += ((pointerActive ? 1 : 0) - strength) * k;
    smoothPointer.lerp(hit, k);
    U.uPointer.value.set(smoothPointer.x, smoothPointer.z, strength);

    const kp = 1 - Math.exp(-dt * KNOBS.parallax.damping);
    camOffX += ((pointerActive ? ndcX * KNOBS.parallax.x : 0) - camOffX) * kp;
    camOffY += ((pointerActive ? ndcY * KNOBS.parallax.y : 0) - camOffY) * kp;
    scroll += (scrollTarget - scroll) * (1 - Math.exp(-dt * KNOBS.scroll.damping));
    updateCamera();
    render();
  };

  let stopFrame: (() => void) | null = null;
  const startLoop = () => {
    stopFrame ??= addFrame(frame);
  };
  const stopLoop = () => {
    stopFrame?.();
    stopFrame = null;
  };

  // ---- On-demand rendering (reduced motion, resize) ----
  const requestRender = onNextFrame(() => {
    if (visible) {
      updateCamera();
      render();
    }
  });

  // ---- Sizing ----
  const resize = () => {
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (!w || !h) return;
    width = w;
    const pr = Math.min(window.devicePixelRatio || 1, KNOBS.pixelRatio[quality]);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? KNOBS.fovPortrait : KNOBS.fov;
    shiftX = w / h > 1.2 ? KNOBS.shiftX : 0;
    camera.updateProjectionMatrix();
    U.uScale.value = (h * pr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    rect = canvas.getBoundingClientRect();
    if (reducedMotion || !stopFrame) requestRender();
  };
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  resize();

  new ResizeObserver(onNextFrame(resize)).observe(parent);

  // ---- Visibility ----
  whenVisible(
    canvas,
    () => {
      visible = true;
      if (reducedMotion) requestRender();
      else startLoop();
    },
    () => {
      visible = false;
      stopLoop();
    },
  );

  // ---- Context loss ----
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    stopLoop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    if (!visible) return;
    if (reducedMotion) requestRender();
    else startLoop();
  });

  // ---- Pointer ----
  const inside = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const onLeave = () => {
    pointerActive = false;
  };
  if (!reducedMotion) {
    addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return; // no hover on touch
        pointerX = e.clientX;
        pointerY = e.clientY;
        pointerActive = pointerDirty = true;
      },
      { passive: true },
    );
    addEventListener(
      'click',
      (e) => {
        // Clicks on the hero's links and buttons must not also fire a ripple.
        if ((e.target as Element | null)?.closest?.('a,button,input,select,textarea,label,[tabindex]')) return;
        if (inside(e.clientX, e.clientY)) hero.pulse(e.clientX, e.clientY);
      },
      { passive: true },
    );
    addEventListener('blur', onLeave, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave, { passive: true });
  }

  const hero: Hero = {
    setScroll(p: number) {
      const next = Math.min(1, Math.max(0, p || 0));
      if (reducedMotion) {
        // No camera move under reduced motion: only the fade, rendered on demand.
        if (Math.abs(next - scroll) < 0.01) return;
        scroll = scrollTarget = next;
        requestRender();
        return;
      }
      scrollTarget = next;
    },
    pulse(x: number, y: number) {
      if (reducedMotion || lost) return;
      if (!project(x, y, tap)) return;
      U.uRipples.value[rippleSlot].set(tap.x, tap.z, U.uTime.value);
      rippleSlot = (rippleSlot + 1) % 3;
    },
  };

  // Compile the programs up front so the first visible frame does not stall.
  renderer.compile(scene, camera);

  return hero;
}
