// Instanced text labels that ride the track. All labels share one canvas atlas
// and draw in a single call. Position is computed in the vertex shader from the
// stage's travelled distance, so update() only writes uniforms.
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
} from 'three';
import { FOG_GLSL, FogSpec, OUT_GLSL, fogUniforms } from './util';

export interface LabelItem {
  text: string;
  x: number;
  y: number;
  /** Track distance at which the label reaches z = 0. */
  s: number;
  /** World height of the text line. */
  height: number;
  /** Vertical bob amplitude (matches a bobbing pickup). */
  bob?: number;
}

const FONT = '600 44px "JetBrains Mono", ui-monospace, Menlo, monospace';
const ROW = 72;
const W = 1024;

export class LabelLayer {
  readonly mesh: Mesh;
  readonly uniforms: Record<string, { value: unknown }>;
  private readonly hideAttr: InstancedBufferAttribute;
  private readonly posAttr: InstancedBufferAttribute;
  private readonly texture: CanvasTexture;
  private readonly geometry: InstancedBufferGeometry;
  private readonly material: ShaderMaterial;

  constructor(items: LabelItem[], glow: number, fog: FogSpec) {
    const texts: string[] = [];
    for (const it of items) if (!texts.includes(it.text)) texts.push(it.text);
    let h = 64;
    while (h < texts.length * ROW) h *= 2;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = h;
    const g = canvas.getContext('2d')!;
    g.font = FONT;
    g.textBaseline = 'middle';
    const glowCss = '#' + new Color(glow).getHexString();
    const widths: number[] = [];
    texts.forEach((t, r) => {
      const w = Math.min(W - 24, g.measureText(t).width + 24);
      widths.push(w);
      const y = r * ROW + ROW / 2;
      g.shadowColor = glowCss;
      g.shadowBlur = 14;
      g.fillStyle = glowCss;
      g.fillText(t, 12, y, W - 24);
      g.shadowBlur = 0;
      g.fillStyle = '#ffffff';
      g.fillText(t, 12, y, W - 24);
    });
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;

    const n = items.length;
    const pos = new Float32Array(n * 4);
    const rect = new Float32Array(n * 4);
    const size = new Float32Array(n * 2);
    const hide = new Float32Array(n);
    items.forEach((it, i) => {
      const r = texts.indexOf(it.text);
      const w = widths[r];
      pos.set([it.x, it.y, it.s, it.bob ?? 0], i * 4);
      rect.set([0, 1 - ((r + 1) * ROW) / h, w / W, 1 - (r * ROW) / h], i * 4);
      size.set([(it.height * w) / ROW, it.height], i * 2);
      hide[i] = -1;
    });

    const base = new PlaneGeometry(1, 1);
    this.geometry = new InstancedBufferGeometry();
    this.geometry.index = base.index;
    this.geometry.setAttribute('position', base.getAttribute('position'));
    this.geometry.setAttribute('uv', base.getAttribute('uv'));
    this.posAttr = new InstancedBufferAttribute(pos, 4);
    this.geometry.setAttribute('aPos', this.posAttr);
    this.geometry.setAttribute('aRect', new InstancedBufferAttribute(rect, 4));
    this.geometry.setAttribute('aSize', new InstancedBufferAttribute(size, 2));
    this.hideAttr = new InstancedBufferAttribute(hide, 1);
    this.geometry.setAttribute('aHide', this.hideAttr);
    this.geometry.instanceCount = n;

    this.uniforms = {
      uMap: { value: this.texture },
      uDist: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      ...fogUniforms(fog),
    };
    this.material = new ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aPos;
        attribute vec4 aRect;
        attribute vec2 aSize;
        attribute float aHide;
        uniform float uDist;
        uniform float uTime;
        varying vec2 vUv;
        varying float vA;
        varying float vDepth;
        void main() {
          float z = uDist - aPos.z;
          float bob = aPos.w * sin(uTime * 2.2 + aPos.z * 0.37);
          float age = aHide < 0.0 ? 0.0 : uTime - aHide;
          vec3 p = vec3(aPos.x + position.x * aSize.x, aPos.y + bob + position.y * aSize.y + age * 2.0, z);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vUv = mix(aRect.xy, aRect.zw, uv);
          vDepth = -mv.z;
          float alive = aHide < 0.0 ? 1.0 : clamp(1.0 - age / 0.35, 0.0, 1.0);
          vA = alive * (1.0 - smoothstep(-1.0, 3.0, z));
          if (z < -95.0 || z > 9.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vA;
        varying float vDepth;
        ${FOG_GLSL}
        void main() {
          vec4 c = texture2D(uMap, vUv);
          float a = vA * uOpacity * (1.0 - fogF(vDepth));
          gl_FragColor = vec4(c.rgb * c.a * a, 1.0);
          ${OUT_GLSL}
        }
      `,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    base.dispose();
  }

  set(dist: number, time: number) {
    this.uniforms.uDist.value = dist;
    this.uniforms.uTime.value = time;
  }

  /** Move label i in the corridor plane. */
  move(i: number, x: number, y: number) {
    const a = this.posAttr.array as Float32Array;
    a[i * 4] = x;
    a[i * 4 + 1] = y;
    this.posAttr.needsUpdate = true;
  }

  hide(i: number, time: number) {
    (this.hideAttr.array as Float32Array)[i] = time;
    this.hideAttr.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
