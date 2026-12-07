/**
 * Builds the "Live Grid" network once, on the CPU: a jittered grid of device
 * nodes, a few hub nodes, and a sparse k-nearest-neighbour edge list. Every
 * edge is oriented towards its nearest hub, so pulses flow into the hubs.
 */

export type Quality = 'high' | 'medium' | 'low';

export interface GridData {
  /** Node positions as x, 0, z (height comes from the vertex shader). */
  nodePos: Float32Array;
  /** Per node: twinkle phase, size scale, type (0 device, 1 volt, 2 flow), normalised distance from centre. */
  nodeData: Float32Array;
  hubPos: Float32Array;
  hubData: Float32Array;
  /** Two vertices per edge, x, 0, z. */
  linePos: Float32Array;
  /** 0 at the edge start, 1 at the end. */
  lineProg: Float32Array;
  /** Per vertex: pulse phase, speed, colour (0 volt, 1 flow, 2 heat), normalised distance of the edge start. */
  lineEdge: Float32Array;
  nodeCount: number;
  edgeCount: number;
  spacing: number;
}

/** Plane extents in world units. The camera sits near z = 9, looking towards -z. */
export const FIELD = { width: 58, zNear: 6, zFar: -24, centreX: 0, centreZ: -6 } as const;

const NODE_COUNT: Record<Quality, number> = { high: 2400, medium: 1400, low: 600 };

/** Hub sites (retailer and cloud), as x, z. The first one is the main retailer hub. */
const HUBS: ReadonlyArray<readonly [number, number]> = [
  [0.5, -9],
  [-13, -4],
  [12.5, -5.5],
  [-6.5, -18],
  [10, -17.5],
];

/** Small deterministic PRNG, so the network looks the same on every visit. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildGrid(quality: Quality): GridData {
  const rnd = mulberry32(0x5eed + 7);
  const depth = FIELD.zNear - FIELD.zFar;
  const spacing = Math.sqrt((FIELD.width * depth) / NODE_COUNT[quality]);
  const cols = Math.round(FIELD.width / spacing);
  const rows = Math.round(depth / spacing);
  const x0 = -((cols - 1) * spacing) / 2;

  // Distances are normalised by the farthest corner from the intro centre.
  const maxDist = Math.hypot(FIELD.width / 2 + 1, Math.max(FIELD.zNear - FIELD.centreZ, FIELD.centreZ - FIELD.zFar) + 1);
  const norm = (x: number, z: number) => Math.hypot(x - FIELD.centreX, z - FIELD.centreZ) / maxDist;

  // Grid nodes, skipping the spots taken by hubs.
  const xs: number[] = [];
  const zs: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * spacing + (rnd() - 0.5) * spacing * 0.8;
      const z = FIELD.zNear - r * spacing + (rnd() - 0.5) * spacing * 0.8;
      let nearHub = false;
      for (const [hx, hz] of HUBS) if (Math.hypot(x - hx, z - hz) < spacing * 0.9) nearHub = true;
      if (nearHub) continue;
      xs.push(x);
      zs.push(z);
    }
  }
  const n = xs.length;

  const nodePos = new Float32Array(n * 3);
  const nodeData = new Float32Array(n * 4);
  const sizeBoost = Math.sqrt(spacing / 0.85);
  for (let i = 0; i < n; i++) {
    nodePos[i * 3] = xs[i];
    nodePos[i * 3 + 2] = zs[i];
    const roll = rnd();
    nodeData[i * 4] = rnd();
    nodeData[i * 4 + 1] = (0.6 + rnd() * 0.8) * sizeBoost * (roll > 0.8 ? 1.35 : 1);
    nodeData[i * 4 + 2] = roll > 0.92 ? 2 : roll > 0.8 ? 1 : 0;
    nodeData[i * 4 + 3] = norm(xs[i], zs[i]);
  }

  const hubPos = new Float32Array(HUBS.length * 3);
  const hubData = new Float32Array(HUBS.length * 4);
  HUBS.forEach(([x, z], i) => {
    hubPos[i * 3] = x;
    hubPos[i * 3 + 2] = z;
    hubData[i * 4] = rnd();
    hubData[i * 4 + 1] = i === 0 ? 1.4 : 1;
    hubData[i * 4 + 2] = i === 0 ? 0 : 1;
    hubData[i * 4 + 3] = norm(x, z);
  });

  // Spatial hash for the k-nearest-neighbour search.
  const cell = spacing;
  const buckets = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 512) * 4096 + (cz + 512);
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor(xs[i] / cell), Math.floor(zs[i] / cell));
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = []));
    b.push(i);
  }

  // Edges as pairs of point indices. Hubs use indices n + h.
  const px = (i: number) => (i < n ? xs[i] : HUBS[i - n][0]);
  const pz = (i: number) => (i < n ? zs[i] : HUBS[i - n][1]);
  const seen = new Set<number>();
  const edges: number[] = [];
  const addEdge = (a: number, b: number) => {
    const k = a < b ? a * 65536 + b : b * 65536 + a;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push(a, b);
  };

  const maxLen = spacing * 2.1;
  const best: number[] = [];
  const bestD: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = rnd() < 0.3 ? 3 : 2;
    best.length = 0;
    bestD.length = 0;
    const cx = Math.floor(xs[i] / cell);
    const cz = Math.floor(zs[i] / cell);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const b = buckets.get(key(cx + dx, cz + dz));
        if (!b) continue;
        for (const j of b) {
          if (j === i) continue;
          const d = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]);
          if (d > maxLen) continue;
          // Insertion into a tiny sorted list.
          let p = best.length;
          while (p > 0 && bestD[p - 1] > d) p--;
          if (p >= k) continue;
          best.splice(p, 0, j);
          bestD.splice(p, 0, d);
          if (best.length > k) { best.pop(); bestD.pop(); }
        }
      }
    }
    for (const j of best) addEdge(i, j);
  }

  // Each hub gathers its nearest nodes.
  const hubLinks = 7;
  for (let h = 0; h < HUBS.length; h++) {
    const order = Array.from({ length: n }, (_, i) => i)
      .map((i) => [i, Math.hypot(xs[i] - HUBS[h][0], zs[i] - HUBS[h][1])] as const)
      .sort((a, b) => a[1] - b[1]);
    for (let j = 0; j < hubLinks && j < order.length; j++) addEdge(order[j][0], n + h);
  }

  const hubDist = (i: number) => {
    let m = Infinity;
    for (const [hx, hz] of HUBS) m = Math.min(m, Math.hypot(px(i) - hx, pz(i) - hz));
    return m;
  };

  const edgeCount = edges.length / 2;
  const linePos = new Float32Array(edgeCount * 6);
  const lineProg = new Float32Array(edgeCount * 2);
  const lineEdge = new Float32Array(edgeCount * 8);
  for (let e = 0; e < edgeCount; e++) {
    let a = edges[e * 2];
    let b = edges[e * 2 + 1];
    // Orient each edge so its pulse runs towards the nearer hub.
    if (hubDist(a) < hubDist(b)) [a, b] = [b, a];
    const toHub = b >= n;
    const roll = rnd();
    const colour = toHub ? 0 : roll < 0.04 ? 2 : roll < 0.3 ? 1 : 0;
    const phase = rnd();
    const speed = toHub ? 0.55 + rnd() * 0.35 : 0.18 + rnd() * 0.4;
    const dist = norm(px(a), pz(a));
    for (let v = 0; v < 2; v++) {
      const p = v === 0 ? a : b;
      const o = e * 2 + v;
      linePos[o * 3] = px(p);
      linePos[o * 3 + 2] = pz(p);
      lineProg[o] = v;
      lineEdge[o * 4] = phase;
      lineEdge[o * 4 + 1] = speed;
      lineEdge[o * 4 + 2] = colour;
      lineEdge[o * 4 + 3] = dist;
    }
  }

  return { nodePos, nodeData, hubPos, hubData, linePos, lineProg, lineEdge, nodeCount: n, edgeCount, spacing };
}
