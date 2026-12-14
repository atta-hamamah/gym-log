/**
 * Building blocks for authoring exercise animations: scenery (benches, bars,
 * machines) and common limb settings. See rig.ts for the coordinate system.
 */
import { ANKLE_Y, GROUND, Limb, LimbIK, Pose, Shape, Vec, Vec3 } from './rig';

// ── Scenery ──────────────────────────────────────────────
// Scenery is built in 3D (x forward, y down, z sideways) so every camera can draw it.

type EquipRole = 'equip' | 'equipLight';

const line = (a: Vec, b: Vec, w: number, r: EquipRole = 'equip'): Shape =>
  ({ t: 'l', a, b, w, r });

/** Rod / post between two 3D points. */
export const rod = (a: Vec3, b: Vec3, w = 3, r: EquipRole = 'equipLight'): Shape => ({ t: 'L3', a, b, w, r });

/** Side-view thick line extruded sideways over ±half (bench pads, seats, bars). */
export const slab = (a: Vec, b: Vec, w: number, half: number, r: EquipRole = 'equip', z0 = 0): Shape =>
  ({ t: 'B3', pts: [a, b], w, z: [z0 - half, z0 + half], r });

/** Side-view polygon extruded sideways over ±half (boxes, pads). */
export const block = (pts: Vec[], half: number, r: EquipRole = 'equipLight', z0 = 0): Shape =>
  ({ t: 'B3', pts, z: [z0 - half, z0 + half], r });

/** Vertical post from y down to the floor at (x, z). */
export const post = (x: number, y: number, z = 0, w = 3, r: EquipRole = 'equipLight'): Shape =>
  rod([x, y, z], [x, GROUND, z], w, r);

/** A pair of floor posts at ±z. */
export const posts = (x: number, y: number, z: number, w = 3, r: EquipRole = 'equipLight'): Shape[] =>
  [post(x, y, -z, w, r), post(x, y, z, w, r)];

/** Polyline of rods at a fixed z. */
export function frame3(pts: Vec[], w = 4, z = 0, r: EquipRole = 'equipLight'): Shape[] {
  const out: Shape[] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push(rod([pts[i][0], pts[i][1], z], [pts[i + 1][0], pts[i + 1][1], z], w, r));
  return out;
}

/** The same polyline on both sides (machine frames). */
export const frame3Pair = (pts: Vec[], w: number, z: number, r: EquipRole = 'equipLight'): Shape[] =>
  [...frame3(pts, w, -z, r), ...frame3(pts, w, z, r)];

/** Flat bench with its top at y. */
export function bench(x1: number, x2: number, y = 150): Shape[] {
  return [
    ...posts(x1 + 8, y, 9),
    ...posts(x2 - 8, y, 9),
    slab([x1, y + 2], [x2, y + 2], 8, 12),
  ];
}

/** Bench with a seat from x1→x2 at seatY and a back rest rising from x1 at `angle` (deg from vertical). */
export function inclineBench(x1: number, x2: number, seatY: number, angle: number, backLen = 70): Shape[] {
  const rad = (angle * Math.PI) / 180;
  const top: Vec = [x1 - Math.sin(rad) * backLen, seatY - Math.cos(rad) * backLen];
  return [
    ...posts(x1 + 6, seatY, 9),
    ...posts(x2 - 6, seatY, 9),
    rod([x1 + 4, seatY, 0], [top[0], top[1], 0], 3),
    slab([x1, seatY + 2], [x2, seatY + 2], 8, 12),
    slab([x1 - 2, seatY], [top[0] - 2, top[1] + 2], 8, 12),
  ];
}

/** Plyo box / step. */
export function box(x: number, w: number, h: number, depth = 22): Shape[] {
  return [block([[x, GROUND], [x + w, GROUND], [x + w, GROUND - h], [x, GROUND - h]], depth)];
}

/** Pull-up bar running sideways at (x, y) with its posts behind. */
export function pullupBar(x: number, y: number, postX = x + 34): Shape[] {
  const half = 46;
  return [
    ...posts(postX, y - 6, half, 5),
    rod([x, y, -half], [postX, y - 6, -half], 3),
    rod([x, y, half], [postX, y - 6, half], 3),
    rod([x, y, -half - 4], [x, y, half + 4], 5, 'equip'),
  ];
}

/** Horizontal bar seen from the front (legacy front-view drawings). */
export function frontBar(y: number, x1 = 30, x2 = 170): Shape[] {
  return [
    line([x1, y], [x1, GROUND], 4, 'equipLight'),
    line([x2, y], [x2, GROUND], 4, 'equipLight'),
    line([x1 - 4, y], [x2 + 4, y], 4, 'equip'),
  ];
}

/** Cable column at x (and sideways position z) with a pulley at y. */
export function cableTower(x: number, pulleyY: number, topY = 22, z = 0): Shape[] {
  const dx = x > 100 ? -6 : 6;
  return [
    rod([x, topY, z], [x, GROUND, z], 7),
    rod([x + dx, pulleyY, z], [x, pulleyY, z], 3),
  ];
}

/** Seat (and optional back rest) for machines. */
export function seat(x1: number, x2: number, y: number, back?: { x: number; top: number; lean?: number }): Shape[] {
  const out: Shape[] = [
    post((x1 + x2) / 2, y, 0, 4),
    slab([x1, y + 2], [x2, y + 2], 8, 13),
  ];
  if (back) {
    out.push(slab([back.x, y], [back.x - (back.lean ?? 0), back.top], 8, 12));
  }
  return out;
}

/** Generic machine frame line (side-view drawing; other cameras extrude it). */
export const frame = (pts: Vec[], w = 4): Shape => ({ t: 'pl', pts, w, r: 'equipLight' });

/** Floor mat. */
export const mat = (x1: number, x2: number): Shape => slab([x1, GROUND + 1], [x2, GROUND + 1], 3, 18, 'equipLight');

/** Wall at x. */
export const wall = (x: number): Shape => slab([x, 20], [x, GROUND], 6, 42, 'equipLight');

// ── Limbs ────────────────────────────────────────────────

/** Arm or leg by absolute angles. */
export const fk = (upper: number, lower: number = upper): Limb => ({ a: [upper, lower] });

/** Hand / foot target. */
export const ik = (x: number, y: number, h?: 'fwd' | 'back' | 'up' | 'down', o: Partial<LimbIK> = {}): Limb => ({ t: [x, y], h, ...o });

/** Arm or leg by side-plane angles plus abduction (degrees out to the side, 90 = straight out). */
export const fkb = (upper: number, lower: number, bu: number, bl: number = bu): Limb => ({ a: [upper, lower], b: [bu, bl] });

/** Hand target relative to the neck in the chest's frame ([forward, up]). */
export const atNeck = (fwd: number, up: number, h?: 'fwd' | 'back' | 'up' | 'down', o: Partial<LimbIK> = {}): Limb => ({ t: [fwd, up], rel: 'neck', h, ...o });
export const atHead = (fwd: number, up: number, h?: 'fwd' | 'back' | 'up' | 'down', o: Partial<LimbIK> = {}): Limb => ({ t: [fwd, up], rel: 'head', h, ...o });
export const atHip = (fwd: number, up: number, h?: 'fwd' | 'back' | 'up' | 'down', o: Partial<LimbIK> = {}): Limb => ({ t: [fwd, up], rel: 'hip', h, ...o });

/** Foot planted on the floor at x (z = sideways distance from the midline, flare = knees out). */
export const planted = (x: number, y = ANKLE_Y, z?: number, flare?: number): Limb =>
  ({ t: [x, y], ...(z !== undefined ? { z } : {}), ...(flare !== undefined ? { flare } : {}) });

/** Copy of an IK limb with sideways options (grip / stance width, elbow / knee flare). */
export function wide(l: Limb, z: number, flare?: number): Limb {
  if ('a' in l) return l;
  return { ...l, z, ...(flare !== undefined ? { flare } : {}) };
}

/** Arms hanging at the sides. */
export const hang: Limb = { a: [176, 178] };

/** Standing straight at x, arms down. */
export function standing(x = 100, over: Partial<Pose> = {}): Pose {
  return {
    hip: [x, 100],
    trunk: 0,
    aN: hang,
    aF: { a: [179, 181] },
    lN: planted(x + 1),
    lF: planted(x - 2),
    ...over,
  };
}

/** Same pose with the far limbs mirroring the near ones (both arms doing the same thing). */
export function both(p: Omit<Pose, 'aF' | 'lF'> & { aF?: Limb; lF?: Limb }): Pose {
  const shift = (l: Limb, dx: number): Limb =>
    'a' in l ? l : { ...l, t: l.rel ? l.t : [l.t[0] + dx, l.t[1]] };
  return {
    ...p,
    aF: p.aF ?? shift(p.aN, -1.5),
    lF: p.lF ?? shift(p.lN, -2),
  } as Pose;
}

/** Mirror a front-view limb (screen-left → screen-right) around x = cx. */
export function mirror(l: Limb, cx = 100): Limb {
  if ('a' in l) return { a: [-l.a[0], -l.a[1]] };
  if (l.rel) return { ...l, t: [-l.t[0], l.t[1]], h: l.h === 'fwd' ? 'back' : l.h === 'back' ? 'fwd' : l.h };
  const h = l.h === 'fwd' ? 'back' : l.h === 'back' ? 'fwd' : l.h;
  return { ...l, h, t: [2 * cx - l.t[0], l.t[1]] };
}

/** Front-view pose with symmetric limbs: give the screen-left side (segment scales are mirrored too). */
export function sym(p: Omit<Pose, 'aF' | 'lF'>, cx = 100): Pose {
  return {
    kF: p.kN,
    jF: p.jN,
    qF: p.qN,
    wF: p.wN === undefined ? undefined : -p.wN,
    ...p,
    aF: mirror(p.aN, cx),
    lF: mirror(p.lN, cx),
  } as Pose;
}
