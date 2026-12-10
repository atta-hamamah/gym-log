/**
 * Point clouds for the particle orb, the same shapes as the hero on repai.shop:
 * a sphere (the coach), a dumbbell (logging), a bar chart (plans) and a loose cloud
 * the points gather from. Every shape has the same number of points, fitting a radius of ~1.
 */

export type OrbShape = 'sphere' | 'dumbbell' | 'bars' | 'scatter';

/** Deterministic 0..1 noise per index, so the shapes are stable between renders. */
export const hash = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function sphere(n: number, r: number): number[] {
  const out: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / Math.max(1, n - 1)) * 2;
    const radius = Math.sqrt(1 - y * y);
    const theta = golden * i;
    out.push(Math.cos(theta) * radius * r, y * r, Math.sin(theta) * radius * r);
  }
  return out;
}

/** Cloud far around the sphere, so points fly in from every side. */
function scatter(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const u = hash(i * 3 + 1) * 2 - 1;
    const a = hash(i * 3 + 2) * Math.PI * 2;
    const d = 2.2 + hash(i * 3 + 3) * 1.6;
    const s = Math.sqrt(1 - u * u);
    out.push(Math.cos(a) * s * d, u * d, Math.sin(a) * s * d);
  }
  return out;
}

interface Solid {
  area: number;
  sample: (u: number, v: number, w: number) => [number, number, number];
}

/** A cylinder along x, with both caps. */
function cylinderX(radius: number, length: number, x: number): Solid {
  const side = 2 * Math.PI * radius * length;
  const cap = Math.PI * radius * radius;
  const area = side + 2 * cap;
  return {
    area,
    sample: (u, v, w) => {
      const a = v * Math.PI * 2;
      const pick = u * area;
      if (pick < side) {
        return [x + (w - 0.5) * length, Math.cos(a) * radius, Math.sin(a) * radius];
      }
      const rr = Math.sqrt(w) * radius;
      const end = pick < side + cap ? -0.5 : 0.5;
      return [x + end * length, Math.cos(a) * rr, Math.sin(a) * rr];
    },
  };
}

/** An axis-aligned box: centre and size. */
function box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): Solid {
  const faces = [sy * sz, sy * sz, sx * sz, sx * sz, sx * sy, sx * sy];
  const area = faces.reduce((a, b) => a + b, 0);
  return {
    area,
    sample: (u, v, w) => {
      let pick = u * area;
      let f = 0;
      while (f < 5 && pick > faces[f]) pick -= faces[f++];
      const a = v - 0.5;
      const b = w - 0.5;
      switch (f) {
        case 0:
          return [cx - sx / 2, cy + a * sy, cz + b * sz];
        case 1:
          return [cx + sx / 2, cy + a * sy, cz + b * sz];
        case 2:
          return [cx + a * sx, cy - sy / 2, cz + b * sz];
        case 3:
          return [cx + a * sx, cy + sy / 2, cz + b * sz];
        case 4:
          return [cx + a * sx, cy + b * sy, cz - sz / 2];
        default:
          return [cx + a * sx, cy + b * sy, cz + sz / 2];
      }
    },
  };
}

/** Points spread over the solids' surfaces in proportion to their area. */
function sampleSolids(solids: Solid[], n: number, seed: number): number[] {
  const total = solids.reduce((a, s) => a + s.area, 0);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let pick = hash(i * 7 + seed) * total;
    let k = 0;
    while (k < solids.length - 1 && pick > solids[k].area) pick -= solids[k++].area;
    const p = solids[k].sample(hash(i * 7 + seed + 1), hash(i * 7 + seed + 2), hash(i * 7 + seed + 3));
    out.push(p[0], p[1], p[2]);
  }
  return out;
}

function dumbbell(n: number): number[] {
  const parts = [cylinderX(0.08, 1.3, 0)];
  for (const side of [-1, 1]) {
    parts.push(cylinderX(0.15, 0.07, side * 0.6));
    parts.push(cylinderX(0.62, 0.15, side * 0.74));
    parts.push(cylinderX(0.5, 0.12, side * 0.88));
    parts.push(cylinderX(0.13, 0.12, side * 1.0));
  }
  return sampleSolids(parts, n, 11);
}

function bars(n: number): number[] {
  const heights = [0.55, 0.85, 1.15, 1.5, 1.95];
  const w = 0.3;
  const gap = 0.13;
  const total = heights.length * w + (heights.length - 1) * gap;
  const parts = heights.map((h, i) => box(-total / 2 + w / 2 + i * (w + gap), -1 + h / 2, 0, w, h, w));
  parts.push(box(0, -1.03, 0, total + 0.3, 0.05, 0.7));
  return sampleSolids(parts, n, 23);
}

const cache = new Map<string, number[]>();

/** x, y, z for each of `n` points, flattened. */
export function orbShape(shape: OrbShape, n: number): number[] {
  const key = `${shape}:${n}`;
  let pts = cache.get(key);
  if (!pts) {
    pts =
      shape === 'sphere' ? sphere(n, 1.05) : shape === 'dumbbell' ? dumbbell(n) : shape === 'bars' ? bars(n) : scatter(n);
    cache.set(key, pts);
  }
  return pts;
}
