import type { Material, Mesh, Object3D, Texture } from 'three';

/**
 * Disposes every geometry, material and texture under `root`. The engine runs
 * this after a stage's exit() as a safety net; disposing twice is harmless and
 * three.js re-uploads anything that is used again.
 */
export function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    const mats = m.material as Material | Material[] | undefined;
    if (!mats) return;
    for (const mat of Array.isArray(mats) ? mats : [mats]) {
      for (const v of Object.values(mat)) {
        if (v && (v as Texture).isTexture) (v as Texture).dispose();
      }
      const uniforms = (mat as Material & { uniforms?: Record<string, { value: unknown }> }).uniforms;
      if (uniforms) {
        for (const u of Object.values(uniforms)) {
          if (u?.value && (u.value as Texture).isTexture) (u.value as Texture).dispose();
        }
      }
      mat.dispose();
    }
  });
}
