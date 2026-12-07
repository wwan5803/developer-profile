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
import { addFrame } from '../perf/loop';
import { whenVisible } from '../perf/visibility';
import { buildGrid, type Quality } from './graph';
import { hubFrag, hubVert, lineFrag, lineVert, nodeFrag, nodeVert } from './shaders';

export interface HeroOptions {
  quality: Quality;
  reducedMotion: boolean;
}

export interface Hero {
  dispose(): void;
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
  renderer.autoClear = true;

  const scene = new Scene();
  const camera = new PerspectiveCamera(KNOBS.fov, 1, 0.1, 80);
  const look = new Vector3(KNOBS.lookAt.x, KNOBS.lookAt.y, KNOBS.lookAt.z);
  camera.position.set(KNOBS.camera.x, KNOBS.camera.y, KNOBS.camera.z);
  camera.lookAt(look);

  // Uniform objects are shared by reference across all materials.
  const shared: Record<string, IUniform> = {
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
  const U = shared as {
    uTime: { value: number };
    uIntro: { value: number };
    uLines: { value: number };
    uPointer: { value: Vector3 };
    uRipples: { value: Vector3[] };
    uDim: { value: number };
    uScale: { value: number };
  };

  const grid = buildGrid(quality);
  const common = { transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending };

  // Power lines.
  const lineGeo = new BufferGeometry();
  lineGeo.setAttribute('position', new BufferAttribute(grid.linePos, 3));
  lineGeo.setAttribute('aProg', new BufferAttribute(grid.lineProg, 1));
  lineGeo.setAttribute('aEdge', new BufferAttribute(grid.lineEdge, 4));
  const lineMat = new ShaderMaterial({ ...common, uniforms: shared, vertexShader: lineVert, fragmentShader: lineFrag });
  const lines = new LineSegments(lineGeo, lineMat);

  // Device nodes, plus an optional wide, faint second pass that fakes bloom.
  const nodeGeo = new BufferGeometry();
  nodeGeo.setAttribute('position', new BufferAttribute(grid.nodePos, 3));
  nodeGeo.setAttribute('aData', new BufferAttribute(grid.nodeData, 4));
  const nodeMat = new ShaderMaterial({
    ...common,
    uniforms: { ...shared, uSize: { value: KNOBS.nodeSize } },
    vertexShader: nodeVert,
    fragmentShader: nodeFrag,
  });
  const nodes = new Points(nodeGeo, nodeMat);

  let glowMat: ShaderMaterial | null = null;
  if (quality === 'high') {
    glowMat = new ShaderMaterial({
      ...common,
      uniforms: { ...shared, uSize: { value: KNOBS.nodeSize } },
      vertexShader: nodeVert,
      fragmentShader: nodeFrag,
      defines: { GLOW: '' },
    });
    const glow = new Points(nodeGeo, glowMat);
    glow.renderOrder = 0;
    glow.frustumCulled = false;
    scene.add(glow);
  }

  // Hubs: the retailer and cloud endpoints the pulses converge on.
  const hubGeo = new BufferGeometry();
  hubGeo.setAttribute('position', new BufferAttribute(grid.hubPos, 3));
  hubGeo.setAttribute('aData', new BufferAttribute(grid.hubData, 4));
  const hubMat = new ShaderMaterial({
    ...common,
    uniforms: { ...shared, uSize: { value: KNOBS.hubSize } },
    vertexShader: hubVert,
    fragmentShader: hubFrag,
  });
  const hubs = new Points(hubGeo, hubMat);

  lines.renderOrder = 1;
  nodes.renderOrder = 2;
  hubs.renderOrder = 3;
  for (const o of [lines, nodes, hubs]) {
    o.frustumCulled = false; // the shader displaces vertices, and each is one draw call anyway
    scene.add(o);
  }

  // ---- State (all preallocated; the frame loop allocates nothing) ----
  let width = 0;
  let rect = canvas.getBoundingClientRect();
  let visible = false;
  let lost = false;
  let disposed = false;
  let t0 = -1;
  let scrollTarget = 0;
  let scroll = 0;
  let pointerX = 0;
  let pointerY = 0;
  let pointerDirty = false;
  let pointerActive = false;
  let ndcX = 0;
  let ndcY = 0;
  let camOffX = 0;
  let camOffY = 0;
  let shiftX = 0;
  let strength = 0;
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
    if (lost || disposed || !width) return;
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
    if (!stopFrame && !disposed) stopFrame = addFrame(frame);
  };
  const stopLoop = () => {
    stopFrame?.();
    stopFrame = null;
  };

  // ---- On-demand rendering (reduced motion, resize) ----
  let renderQueued: (() => void) | null = null;
  const requestRender = () => {
    if (renderQueued || disposed) return;
    renderQueued = addFrame(() => {
      renderQueued?.();
      renderQueued = null;
      if (visible) {
        updateCamera();
        render();
      }
    });
  };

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

  let resizeQueued: (() => void) | null = null;
  const ro = new ResizeObserver(() => {
    if (resizeQueued || disposed) return;
    resizeQueued = addFrame(() => {
      resizeQueued?.();
      resizeQueued = null;
      resize();
    });
  });
  ro.observe(parent);

  // ---- Visibility ----
  const stopVisible = whenVisible(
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
  const onLost = () => {
    lost = true;
    stopLoop();
  };
  const onRestored = () => {
    lost = false;
    if (!visible) return;
    if (reducedMotion) requestRender();
    else startLoop();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  // ---- Pointer ----
  const inside = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return; // no hover on touch
    pointerX = e.clientX;
    pointerY = e.clientY;
    pointerActive = true;
    pointerDirty = true;
  };
  const onLeave = () => {
    pointerActive = false;
  };
  const onClick = (e: MouseEvent) => {
    // Clicks on the hero's links and buttons must not also fire a ripple.
    if ((e.target as Element | null)?.closest?.('a,button,input,select,textarea,label,[tabindex]')) return;
    if (inside(e.clientX, e.clientY)) hero.pulse(e.clientX, e.clientY);
  };
  if (!reducedMotion) {
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('click', onClick, { passive: true });
    window.addEventListener('blur', onLeave, { passive: true });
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
      if (reducedMotion || disposed || lost) return;
      if (!project(x, y, tap)) return;
      U.uRipples.value[rippleSlot].set(tap.x, tap.z, U.uTime.value);
      rippleSlot = (rippleSlot + 1) % 3;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      renderQueued?.();
      resizeQueued?.();
      stopVisible();
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onClick);
      window.removeEventListener('blur', onLeave);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      lineGeo.dispose();
      nodeGeo.dispose();
      hubGeo.dispose();
      lineMat.dispose();
      nodeMat.dispose();
      glowMat?.dispose();
      hubMat.dispose();
      renderer.dispose();
    },
  };

  // Compile the programs up front so the first visible frame does not stall.
  renderer.compile(scene, camera);

  return hero;
}
