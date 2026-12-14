/**
 * Vector exercise animation rig.
 *
 * Every exercise animation is a short loop of keyframe poses for a simple
 * mannequin. Poses describe the pelvis position, trunk angles and each limb
 * either by joint angles (FK) or by where the hand/foot should be (IK), so a
 * planted foot stays planted while the hips move. Frames are interpolated and
 * turned into flat drawing primitives that any renderer can draw (react-native-svg
 * in the app, plain SVG strings for previews).
 *
 * Pure TypeScript: no React Native imports, so it also runs in Node.
 *
 * Coordinates: 200×200 box, y down, the figure faces right (+x) in side view.
 * Angles are in degrees: 0 = up, 90 = forward (+x), 180 = down, -90 = back.
 *
 * Poses are authored in the side view, but the skeleton is built in 3D: z is
 * the sideways axis (+z = the near side, towards the side camera). Limbs stay
 * in their own side plane unless a pose moves them sideways (`b` abduction for
 * FK limbs, `z` for IK targets, or the legacy k/j/q foreshortening scales), so
 * the same animation can be drawn from several cameras (see AnimSpec.cams).
 *
 * Specs with `view: 'front'` are the older front-view drawings: they stay 2D
 * and only have one camera.
 */

export type Vec = [number, number];
export type Vec3 = [number, number, number];

export type Hint = 'fwd' | 'back' | 'up' | 'down';

/** Limb by end position (wrist / ankle), solved with two-bone IK. */
export interface LimbIK {
  t: Vec;
  /** Which way the elbow / knee points. */
  h?: Hint;
  /** Target is an offset in the chest's frame ([forward, up]) from this body point. */
  rel?: 'neck' | 'hip' | 'head';
  /**
   * Sideways distance of the target from the body's midline, on the limb's own
   * side (negative = across the body). Mirrored for the far limb. Default: in
   * line with the shoulder / hip.
   */
  z?: number;
  /** Absolute sideways position of the target (world z, not mirrored); wins over `z`. */
  wz?: number;
  /** Turns the elbow / knee outwards (0 = in the side plane, 1 = 45°, larger = more). */
  flare?: number;
}

/** Limb by absolute angles of the upper and lower segment. */
export interface LimbFK {
  a: [number, number];
  /** Abduction of each segment out of the side plane, degrees (90 = straight out to the side). */
  b?: [number, number];
}

export type Limb = LimbIK | LimbFK;

export interface Pose {
  /** Pelvis position. */
  hip: Vec;
  /** Pelvis sideways offset (z). */
  hz?: number;
  /** Lower trunk angle (pelvis → mid back). */
  trunk: number;
  /** Upper trunk angle (mid back → neck). Defaults to `trunk`. */
  chest?: number;
  /** Head direction. Defaults to `chest`. */
  head?: number;
  /** Sideways lean of the whole trunk, degrees (+ = towards the near side). */
  roll?: number;
  /** Rotation of the shoulders around the spine, degrees (+ = near shoulder forward). */
  twist?: number;
  /** Near / far arm in side view; screen-left / screen-right in front view. */
  aN: Limb;
  aF: Limb;
  lN: Limb;
  lF: Limb;
  /** Foot angles (side view). Default 100 = flat on the floor. */
  fN?: number;
  fF?: number;
  /** Hand angle relative to the forearm. */
  wN?: number;
  wF?: number;
  /** Shoulder elevation 0..1 (shrugs). */
  sh?: number;
  /**
   * Segment length scales to fake foreshortening (1 = full length, negative
   * flips the segment, for limbs swinging through the camera axis).
   * k = upper arm, j = forearm (defaults to k), q = thigh.
   * In 3D the missing length is turned into sideways (side view) movement.
   */
  kN?: number;
  kF?: number;
  jN?: number;
  jF?: number;
  qN?: number;
  qF?: number;
  /** Phase in degrees for animated gear (jump rope). */
  phase?: number;
}

export type Role =
  | 'body' | 'far' | 'hl' | 'hlFar'
  | 'equip' | 'equipLight' | 'plate' | 'hub' | 'cable' | 'band' | 'ground' | 'floor'
  /** Background color: thin outline that separates overlapping body parts. */
  | 'gap';

export type Prim =
  | { t: 'l'; a: Vec; b: Vec; w: number; r: Role }
  | { t: 'c'; c: Vec; rad: number; r: Role; ring?: number }
  | { t: 'p'; pts: Vec[]; r: Role }
  | { t: 'pl'; pts: Vec[]; w: number; r: Role };

/** Scenery in 3D (x forward, y down, z sideways). */
export type Shape3 =
  /** Straight rod / post. */
  | { t: 'L3'; a: Vec3; b: Vec3; w: number; r: Role }
  /** Flat filled polygon. */
  | { t: 'P3'; pts: Vec3[]; r: Role }
  /** Side-view polygon (or a thick line when `w` is set) extruded sideways from z[0] to z[1]. */
  | { t: 'B3'; pts: Vec[]; z: [number, number]; w?: number; r: Role }
  /** Disc (plate, pulley, wheel) facing along `n`. */
  | { t: 'D3'; c: Vec3; rad: number; n: Vec3; r: Role; hub?: Role; th?: number };

/**
 * Static scenery shape (benches, bars, machines). Plain 2D prims are side-view
 * drawings: other cameras extrude them sideways (posts are doubled, bars become rods).
 */
export type Shape = Prim | Shape3;

export type AttachPoint =
  | 'hN' | 'hF' | 'hands' | 'wristN' | 'wristF' | 'eN' | 'eF'
  | 'kN' | 'kF' | 'aN' | 'aF' | 'toeN' | 'toeF' | 'feet'
  | 'hip' | 'mid' | 'neck' | 'nape' | 'clav' | 'head' | 'sN' | 'sF';

export interface Gear {
  kind:
    | 'barbell' | 'dumbbell' | 'kettlebell' | 'plate' | 'ball' | 'handle' | 'wheel'
    | 'cable' | 'band' | 'rope' | 'pad' | 'platform' | 'landmine' | 'stick'
    | 'lever' | 'span' | 'barbellFront' | 'jumprope' | 'trapbar';
  at: AttachPoint;
  /** Second attach point for 'span' (a band or bar between two body points). */
  to?: AttachPoint;
  /** Offset from the attach point, in world axes (optional third value = z). */
  off?: Vec | Vec3;
  /** Fixed anchor for cables, bands, ropes, levers and the landmine pivot (z defaults to the body point's side, 0 for 'hands'). */
  from?: Vec | Vec3;
  /** Size override (radius or length; landmine: plate distance past the hands, negative = towards the pivot; barbell: half bar length in 3D via `len`). */
  size?: number;
  /** Platform / pad / stick angle in degrees. */
  ang?: number;
  /** Direction of a stick, dumbbell or platform's long axis: 'z' = sideways (default for dumbbells), 'x', 'y'. */
  axis?: 'x' | 'y' | 'z' | 'side';
  /** Bar / platform length along its axis (3D). */
  len?: number;
  /** Draw above the figure (default: sorted by depth). */
  layer?: 'back' | 'front';
}

export type Seg = 'upperArm' | 'forearm' | 'thigh' | 'shin' | 'lowerTrunk' | 'upperTrunk' | 'glutes' | 'delts';

/** A camera looking at the scene. */
export interface Cam {
  /** Rotation around the vertical axis: 0 = side view, 90 = from the front, -90 = from behind. */
  yaw: number;
  /** Camera elevation in degrees (looking down). */
  pitch?: number;
  /** Explicit framing; otherwise camera 0 uses the spec's zoom/pan and others fit the scene. */
  zoom?: number;
  pan?: Vec;
  /** Fit the scene into the box automatically (default for every camera but the first). */
  fit?: boolean;
  /** Short name for the UI ('side', 'front', 'back', 'angle', 'top'). */
  label?: CamLabel;
}

export type CamLabel = 'side' | 'front' | 'back' | 'angle' | 'top';

export interface AnimSpec {
  view?: 'side' | 'front';
  frames: Pose[];
  /** Transition time(s) between keyframes in ms. */
  dur?: number | number[];
  /** Pause at each keyframe in ms. */
  hold?: number | number[];
  /** pingpong: 0→n→0, loop: 0→n then back to 0 in one transition. */
  mode?: 'pingpong' | 'loop';
  /** Linear timing instead of ease-in-out (continuous motions like cycling). */
  linear?: boolean;
  /** Scenery drawn behind the figure. */
  scene?: Shape[];
  /** Scenery drawn in front of the figure. */
  fg?: Shape[];
  gear?: Gear[];
  hl?: Seg[];
  /** Keyframe used for still thumbnails. */
  thumb?: number;
  /** Hide the floor line (e.g. hanging, swimming). */
  noGround?: boolean;
  /** Scale the whole scene around the floor center, for poses that need more room (camera 0). */
  zoom?: number;
  /** Shift the whole scene after zooming (e.g. move hanging poses up). */
  pan?: Vec;
  /** Cameras for side-view specs (default: side + front three-quarter). */
  cams?: Cam[];
}

// ── Body dimensions ───────────────────────────────────────

export const GROUND = 184;
export const ANKLE_Y = GROUND - 3;

export const L = {
  thigh: 42,
  shin: 40,
  foot: 14,
  lumbar: 24,
  thoracic: 28,
  neck: 6,
  headR: 10,
  upperArm: 30,
  forearm: 27,
  hand: 7,
  shoulderDrop: 5,
  shoulderHalf: 15, // front view
  hipHalf: 9,       // front view
};

const W = {
  lowerTrunk: 13,
  upperTrunk: 14,
  neck: 6,
  thigh: 10.5,
  shin: 8.5,
  foot: 5.5,
  upperArm: 8,
  forearm: 7,
  hand: 5,
};

/** Default cameras: the authored side view and a front three-quarter view. */
export const SIDE_CAM: Cam = { yaw: -3, label: 'side' };
export const ANGLE_CAM: Cam = { yaw: 58, pitch: 12, label: 'angle' };
/** Raised three-quarter view for bodies lying along the floor or a bench. */
export const HIGH_CAM: Cam = { yaw: 38, pitch: 30, label: 'angle' };
export const FRONT_CAM: Cam = { yaw: 90, label: 'front' };
export const BACK_CAM: Cam = { yaw: -120, pitch: 10, label: 'back' };
export const DEFAULT_CAMS: Cam[] = [SIDE_CAM, ANGLE_CAM];

// ── Vector helpers ────────────────────────────────────────

const RAD = Math.PI / 180;
export const dir = (deg: number): Vec => [Math.sin(deg * RAD), -Math.cos(deg * RAD)];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
const len = (a: Vec) => Math.hypot(a[0], a[1]);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpV = (a: Vec, b: Vec, k: number): Vec => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
export const angleOf = (v: Vec) => Math.atan2(v[0], -v[1]) / RAD;
const along = (p: Vec, deg: number, d: number) => add(p, mul(dir(deg), d));

const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a: Vec3): Vec3 => { const l = len3(a); return l > 1e-9 ? mul3(a, 1 / l) : [0, 1, 0]; };
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const v3 = (v: Vec | Vec3, z = 0): Vec3 => [v[0], v[1], v.length > 2 ? (v as Vec3)[2] : z];
/** Direction in the side plane (2D angle) with optional abduction towards ±z. */
const dir3 = (deg: number, abd = 0, side = 1): Vec3 => {
  const c = Math.cos(abd * RAD);
  return [Math.sin(deg * RAD) * c, -Math.cos(deg * RAD) * c, side * Math.sin(abd * RAD)];
};

/** Angle interpolation along the shortest arc (so rotations can loop). */
function lerpAngle(a: number, b: number, k: number) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * k;
}

const HINTS: Record<Hint, Vec> = { fwd: [1, 0], back: [-1, 0], up: [0, -1], down: [0, 1] };

/** Two-bone IK. Returns the middle joint and the (reach-clamped) end. */
function solveIK(root: Vec, target: Vec, l1: number, l2: number, hint: Hint): [Vec, Vec] {
  const toT = sub(target, root);
  let d = len(toT);
  const u: Vec = d > 1e-6 ? mul(toT, 1 / d) : [0, 1];
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.001);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const p = add(root, mul(u, a));
  const perp: Vec = [-u[1], u[0]];
  const j1 = add(p, mul(perp, h));
  const j2 = add(p, mul(perp, -h));
  const hv = HINTS[hint];
  const s1 = (j1[0] - p[0]) * hv[0] + (j1[1] - p[1]) * hv[1];
  const s2 = (j2[0] - p[0]) * hv[0] + (j2[1] - p[1]) * hv[1];
  return [s1 >= s2 ? j1 : j2, add(root, mul(u, d))];
}

/** Two-bone IK in 3D; the middle joint bends towards `pole`. */
function solveIK3(root: Vec3, target: Vec3, l1: number, l2: number, pole: Vec3): [Vec3, Vec3] {
  const toT = sub3(target, root);
  let d = len3(toT);
  const u: Vec3 = d > 1e-6 ? mul3(toT, 1 / d) : [0, 1, 0];
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.001);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let perp = sub3(pole, mul3(u, dot3(pole, u)));
  if (len3(perp) < 1e-6) perp = cross3(u, [0, 0, 1]);
  if (len3(perp) < 1e-6) perp = [1, 0, 0];
  perp = norm3(perp);
  return [add3(add3(root, mul3(u, a)), mul3(perp, h)), add3(root, mul3(u, d))];
}

// ── Pose interpolation ───────────────────────────────────

const isIK = (l: Limb): l is LimbIK => (l as LimbIK).t !== undefined;

function lerpLimb(a: Limb, b: Limb, k: number): Limb {
  if (isIK(a) && isIK(b)) {
    const out: LimbIK = { t: lerpV(a.t, b.t, k), h: k < 0.5 ? a.h : b.h, rel: a.rel };
    if (a.z !== undefined || b.z !== undefined) {
      out.z = lerp(a.z ?? NaN, b.z ?? NaN, k);
      if (Number.isNaN(out.z)) out.z = k < 0.5 ? a.z : b.z;
    }
    if (a.flare !== undefined || b.flare !== undefined) out.flare = lerp(a.flare ?? 0, b.flare ?? 0, k);
    if (a.wz !== undefined || b.wz !== undefined) out.wz = lerp(a.wz ?? b.wz ?? 0, b.wz ?? a.wz ?? 0, k);
    return out;
  }
  if (!isIK(a) && !isIK(b)) {
    const out: LimbFK = { a: [lerpAngle(a.a[0], b.a[0], k), lerpAngle(a.a[1], b.a[1], k)] };
    if (a.b || b.b) {
      const ab = a.b ?? [0, 0];
      const bb = b.b ?? [0, 0];
      out.b = [lerp(ab[0], bb[0], k), lerp(ab[1], bb[1], k)];
    }
    return out;
  }
  // Mixed modes: snap at the midpoint (authoring should avoid this).
  return k < 0.5 ? a : b;
}

const opt = (a: number | undefined, b: number | undefined, dflt: number, k: number) =>
  lerp(a ?? dflt, b ?? dflt, k);

export function lerpPose(a: Pose, b: Pose, k: number): Pose {
  return {
    hip: lerpV(a.hip, b.hip, k),
    hz: opt(a.hz, b.hz, 0, k),
    trunk: lerp(a.trunk, b.trunk, k),
    chest: lerp(a.chest ?? a.trunk, b.chest ?? b.trunk, k),
    head: lerp(a.head ?? a.chest ?? a.trunk, b.head ?? b.chest ?? b.trunk, k),
    roll: opt(a.roll, b.roll, 0, k),
    twist: opt(a.twist, b.twist, 0, k),
    aN: lerpLimb(a.aN, b.aN, k),
    aF: lerpLimb(a.aF, b.aF, k),
    lN: lerpLimb(a.lN, b.lN, k),
    lF: lerpLimb(a.lF, b.lF, k),
    fN: opt(a.fN, b.fN, 100, k),
    fF: opt(a.fF, b.fF, 100, k),
    wN: opt(a.wN, b.wN, 0, k),
    wF: opt(a.wF, b.wF, 0, k),
    sh: opt(a.sh, b.sh, 0, k),
    kN: opt(a.kN, b.kN, 1, k),
    kF: opt(a.kF, b.kF, 1, k),
    jN: opt(a.jN ?? a.kN, b.jN ?? b.kN, 1, k),
    jF: opt(a.jF ?? a.kF, b.jF ?? b.kF, 1, k),
    qN: opt(a.qN, b.qN, 1, k),
    qF: opt(a.qF, b.qF, 1, k),
    phase: lerpAngle(a.phase ?? 0, b.phase ?? 0, k),
  };
}

// ── 2D skeleton (front-view specs) ───────────────────────

export interface Skeleton {
  hip: Vec; mid: Vec; neck: Vec; head: Vec;
  hipN: Vec; hipF: Vec;
  sN: Vec; sF: Vec;
  eN: Vec; eF: Vec; wristN: Vec; wristF: Vec; hN: Vec; hF: Vec; handEndN: Vec; handEndF: Vec;
  kN: Vec; kF: Vec; aN: Vec; aF: Vec; toeN: Vec; toeF: Vec;
  /** Forearm angles, used to orient held equipment. */
  foreN: number; foreF: number;
  trunk: number; chest: number;
  phase: number;
}

function limbPoints(
  root: Vec,
  limb: Limb,
  l1: number,
  l2: number,
  dfltHint: Hint,
  frame: { neck: Vec; hip: Vec; head: Vec; chest: number },
): [Vec, Vec] {
  if (isIK(limb)) {
    let target = limb.t;
    if (limb.rel) {
      const base = limb.rel === 'neck' ? frame.neck : limb.rel === 'hip' ? frame.hip : frame.head;
      // [forward, up] in the chest's frame
      target = add(add(base, mul(dir(frame.chest + 90), limb.t[0])), mul(dir(frame.chest), limb.t[1]));
    }
    return solveIK(root, target, Math.abs(l1), Math.abs(l2), limb.h ?? dfltHint);
  }
  const j = along(root, limb.a[0], l1);
  return [j, along(j, limb.a[1], l2)];
}

export function buildSkeleton(p: Pose, view: 'side' | 'front'): Skeleton {
  const chest = p.chest ?? p.trunk;
  const headDir = p.head ?? chest;
  const hip = p.hip;
  const mid = along(hip, p.trunk, L.lumbar);
  const neck = along(mid, chest, L.thoracic);
  const head = along(neck, headDir, L.neck + L.headR);
  const shoulderBase = along(neck, chest, -L.shoulderDrop + (p.sh ?? 0) * 6);

  let sN: Vec, sF: Vec, hipN: Vec, hipF: Vec;
  if (view === 'front') {
    const side = dir(chest + 90);
    const hipSide = dir(p.trunk + 90);
    sN = add(shoulderBase, mul(side, -L.shoulderHalf));
    sF = add(shoulderBase, mul(side, L.shoulderHalf));
    hipN = add(hip, mul(hipSide, -L.hipHalf));
    hipF = add(hip, mul(hipSide, L.hipHalf));
  } else {
    sN = shoulderBase;
    sF = add(shoulderBase, [-1.5, -0.5]);
    hipN = hip;
    hipF = add(hip, [-1, -0.5]);
  }

  const frame = { neck, hip, head, chest };
  const kN = p.kN ?? 1;
  const kF = p.kF ?? 1;
  const jN = p.jN ?? kN;
  const jF = p.jF ?? kF;
  const armHint: Hint = view === 'front' ? 'down' : 'back';
  const [eN, wristN] = limbPoints(sN, p.aN, L.upperArm * kN, L.forearm * jN, armHint, frame);
  const [eF, wristF] = limbPoints(sF, p.aF, L.upperArm * kF, L.forearm * jF, armHint, frame);
  // Knees point forward in side view and outward in front view.
  const [kneeN, ankleN] = limbPoints(hipN, p.lN, L.thigh * (p.qN ?? 1), L.shin, view === 'front' ? 'back' : 'fwd', frame);
  const [kneeF, ankleF] = limbPoints(hipF, p.lF, L.thigh * (p.qF ?? 1), L.shin, 'fwd', frame);

  const foreN = angleOf(sub(wristN, eN));
  const foreF = angleOf(sub(wristF, eF));
  const handEndN = along(wristN, foreN + (p.wN ?? 0), L.hand);
  const handEndF = along(wristF, foreF + (p.wF ?? 0), L.hand);

  let toeN: Vec, toeF: Vec;
  if (view === 'front') {
    toeN = add(ankleN, [-6, 2.5]);
    toeF = add(ankleF, [6, 2.5]);
  } else {
    toeN = along(ankleN, p.fN ?? 100, L.foot);
    toeF = along(ankleF, p.fF ?? 100, L.foot);
  }

  return {
    hip, mid, neck, head, hipN, hipF, sN, sF,
    eN, eF, wristN, wristF,
    hN: lerpV(wristN, handEndN, 0.55), hF: lerpV(wristF, handEndF, 0.55),
    handEndN, handEndF,
    kN: kneeN, kF: kneeF, aN: ankleN, aF: ankleF, toeN, toeF,
    foreN, foreF,
    trunk: p.trunk, chest,
    phase: p.phase ?? 0,
  };
}

// ── 3D skeleton (side-view specs) ────────────────────────

export interface Skeleton3 {
  hip: Vec3; mid: Vec3; neck: Vec3; head: Vec3;
  hipN: Vec3; hipF: Vec3; sN: Vec3; sF: Vec3;
  eN: Vec3; eF: Vec3; wristN: Vec3; wristF: Vec3; hN: Vec3; hF: Vec3; handEndN: Vec3; handEndF: Vec3;
  kN: Vec3; kF: Vec3; aN: Vec3; aF: Vec3; toeN: Vec3; toeF: Vec3;
  /** Forearm directions (unit), used to orient held equipment. */
  foreN: Vec3; foreF: Vec3;
  /** Chest frame: forward, up the spine, towards the near shoulder. */
  fwd: Vec3; up: Vec3; side: Vec3;
  /** Pelvis frame. */
  pFwd: Vec3; pSide: Vec3;
  phase: number;
}

interface TrunkFrame { s: Vec3; f: Vec3; n: Vec3 }

/** Spine direction, forward and sideways axes for a side-view angle plus a sideways lean. */
function trunkFrame(pitch: number, roll: number): TrunkFrame {
  const s0 = dir3(pitch);
  const f0 = dir3(pitch + 90);
  const n0: Vec3 = [0, 0, 1];
  const c = Math.cos(roll * RAD);
  const sn = Math.sin(roll * RAD);
  return { s: add3(mul3(s0, c), mul3(n0, sn)), f: f0, n: sub3(mul3(n0, c), mul3(s0, sn)) };
}

const FOOT_SPLAY = 10;
const HAND_SPLAY = 0;

export function buildSkeleton3(p: Pose): Skeleton3 {
  const chest = p.chest ?? p.trunk;
  const headDir = p.head ?? chest;
  const roll = p.roll ?? 0;
  const tw = (p.twist ?? 0) * RAD;
  const lower = trunkFrame(p.trunk, roll);
  const upper = trunkFrame(chest, roll);
  const headF = trunkFrame(headDir, roll);
  // Shoulder line turned around the spine by the twist.
  const side = add3(mul3(upper.n, Math.cos(tw)), mul3(upper.f, Math.sin(tw)));
  const fwd = sub3(mul3(upper.f, Math.cos(tw)), mul3(upper.n, Math.sin(tw)));

  const hip: Vec3 = [p.hip[0], p.hip[1], p.hz ?? 0];
  const mid = add3(hip, mul3(lower.s, L.lumbar));
  const neck = add3(mid, mul3(upper.s, L.thoracic));
  const head = add3(neck, mul3(headF.s, L.neck + L.headR));
  const shoulderBase = add3(neck, mul3(upper.s, -L.shoulderDrop + (p.sh ?? 0) * 6));
  const sN = add3(shoulderBase, mul3(side, L.shoulderHalf));
  const sF = add3(shoulderBase, mul3(side, -L.shoulderHalf));
  const hipN = add3(hip, mul3(lower.n, L.hipHalf));
  const hipF = add3(hip, mul3(lower.n, -L.hipHalf));

  const relBase = (rel: LimbIK['rel']) => (rel === 'neck' ? neck : rel === 'hip' ? hip : head);

  const limb = (
    root: Vec3, l: Limb, l1: number, l2: number, k1: number, k2: number,
    sgn: 1 | -1, dfltHint: Hint, lateral: number,
  ): [Vec3, Vec3] => {
    if (!isIK(l)) {
      let [a1, a2] = l.a;
      let b1 = l.b?.[0] ?? 0;
      let b2 = l.b?.[1] ?? 0;
      // Legacy foreshortening: the missing length goes sideways.
      if (!l.b) {
        if (k1 !== 1) { b1 = Math.acos(Math.min(1, Math.abs(k1))) / RAD; if (k1 < 0) a1 += 180; }
        if (k2 !== 1) { b2 = Math.acos(Math.min(1, Math.abs(k2))) / RAD; if (k2 < 0) a2 += 180; }
      }
      const j = add3(root, mul3(dir3(a1, b1, sgn), l1));
      return [j, add3(j, mul3(dir3(a2, b2, sgn), l2))];
    }
    const hint = HINTS[l.h ?? dfltHint];
    let target: Vec3;
    if (l.rel) {
      const base = relBase(l.rel);
      const zOff = l.z ?? lateral;
      target = add3(add3(add3(base, mul3(fwd, l.t[0])), mul3(upper.s, l.t[1])), mul3(side, sgn * zOff));
    } else {
      target = [l.t[0], l.t[1], l.wz !== undefined ? l.wz : l.z !== undefined ? sgn * l.z : root[2]];
    }
    if (l.rel && l.wz !== undefined) target[2] = l.wz;
    if ((k1 !== 1 || k2 !== 1) && l.z === undefined && l.wz === undefined) {
      // Legacy foreshortened IK: solve in the side plane with the shortened
      // lengths, then push the joints sideways by the missing length.
      const [j2, e2] = solveIK([root[0], root[1]], [target[0], target[1]], Math.abs(l1 * k1), Math.abs(l2 * k2), l.h ?? dfltHint);
      const d1 = len(sub(j2, [root[0], root[1]]));
      const d2 = len(sub(e2, j2));
      const jz = root[2] + sgn * Math.sqrt(Math.max(0, l1 * l1 - d1 * d1));
      const ez = jz + sgn * Math.sqrt(Math.max(0, l2 * l2 - d2 * d2));
      return [[j2[0], j2[1], jz], [e2[0], e2[1], ez]];
    }
    const fl = l.flare ?? 0;
    const pole: Vec3 = [hint[0], hint[1], sgn * fl];
    return solveIK3(root, target, l1, l2, pole);
  };

  const kN = p.kN ?? 1;
  const kF = p.kF ?? 1;
  const jN = p.jN ?? kN;
  const jF = p.jF ?? kF;
  const [eN, wristN] = limb(sN, p.aN, L.upperArm, L.forearm, kN, jN, 1, 'back', L.shoulderHalf);
  const [eF, wristF] = limb(sF, p.aF, L.upperArm, L.forearm, kF, jF, -1, 'back', L.shoulderHalf);
  const [kneeN, ankleN] = limb(hipN, p.lN, L.thigh, L.shin, p.qN ?? 1, 1, 1, 'fwd', L.hipHalf);
  const [kneeF, ankleF] = limb(hipF, p.lF, L.thigh, L.shin, p.qF ?? 1, 1, -1, 'fwd', L.hipHalf);

  const hand = (e: Vec3, w: Vec3, ang: number, sgn: number): [Vec3, Vec3] => {
    const f = norm3(sub3(w, e));
    const a = Math.atan2(f[0], -f[1]) / RAD + ang;
    const xy = Math.hypot(f[0], f[1]);
    const d = norm3([Math.sin(a * RAD) * xy, -Math.cos(a * RAD) * xy, f[2] + sgn * Math.sin(HAND_SPLAY * RAD)]);
    return [f, add3(w, mul3(d, L.hand))];
  };
  const [foreN, handEndN] = hand(eN, wristN, p.wN ?? 0, 1);
  const [foreF, handEndF] = hand(eF, wristF, p.wF ?? 0, -1);

  const toe = (a: Vec3, ang: number, sgn: number) => add3(a, mul3(dir3(ang, FOOT_SPLAY, sgn), L.foot));

  return {
    hip, mid, neck, head, hipN, hipF, sN, sF,
    eN, eF, wristN, wristF,
    hN: lerp3(wristN, handEndN, 0.55), hF: lerp3(wristF, handEndF, 0.55),
    handEndN, handEndF,
    kN: kneeN, kF: kneeF, aN: ankleN, aF: ankleF,
    toeN: toe(ankleN, p.fN ?? 100, 1), toeF: toe(ankleF, p.fF ?? 100, -1),
    foreN, foreF,
    fwd, up: upper.s, side,
    pFwd: lower.f, pSide: lower.n,
    phase: p.phase ?? 0,
  };
}

// ── Camera ───────────────────────────────────────────────

interface Projector {
  p: (v: Vec3) => Vec;
  d: (v: Vec3) => number;
  yaw: number;
  pitch: number;
}

const PIVOT_X = 100;

function projector(cam: Cam): Projector {
  const cy = Math.cos(cam.yaw * RAD);
  const sy = Math.sin(cam.yaw * RAD);
  const pitch = cam.pitch ?? 0;
  const cp = Math.cos(pitch * RAD);
  const sp = Math.sin(pitch * RAD);
  return {
    yaw: cam.yaw,
    pitch,
    p: v => {
      const dx = v[0] - PIVOT_X;
      const dy = v[1] - GROUND;
      const u = dx * cy - v[2] * sy;
      const d = dx * sy + v[2] * cy;
      return [PIVOT_X + u, GROUND + dy * cp + d * sp];
    },
    d: v => {
      const dx = v[0] - PIVOT_X;
      const dy = v[1] - GROUND;
      return (dx * sy + v[2] * cy) * cp - dy * sp;
    },
  };
}

// ── Gear drawing (2D, front-view specs) ──────────────────

function attachPoint(s: Skeleton, at: AttachPoint): Vec {
  switch (at) {
    case 'hands': return lerpV(s.hN, s.hF, 0.5);
    case 'feet': return lerpV(s.aN, s.aF, 0.5);
    case 'nape': return add(along(s.neck, s.chest, -3), mul(dir(s.chest + 90), -6));
    case 'clav': return add(along(s.neck, s.chest, -5), mul(dir(s.chest + 90), 9));
    default: return s[at];
  }
}

function drawGear(g: Gear, s: Skeleton, time: number, out: Prim[]) {
  const p = add(attachPoint(s, g.at), g.off ? [g.off[0], g.off[1]] : [0, 0]);
  const fore = g.at === 'hF' || g.at === 'wristF' ? s.foreF : s.foreN;
  const from: Vec | undefined = g.from ? [g.from[0], g.from[1]] : undefined;
  switch (g.kind) {
    case 'barbell': {
      const r = g.size ?? 13;
      out.push({ t: 'c', c: p, rad: r, r: 'plate' });
      out.push({ t: 'c', c: p, rad: r * 0.62, r: 'hub', ring: 1.4 });
      out.push({ t: 'c', c: p, rad: 2.6, r: 'hub' });
      break;
    }
    case 'barbellFront': {
      // Barbell seen from the front: bar with plates seen edge-on.
      const half = g.size ?? 66;
      const a: Vec = [p[0] - half, p[1]];
      const b: Vec = [p[0] + half, p[1]];
      out.push({ t: 'l', a, b, w: 3, r: 'equip' });
      for (const end of [a, b]) {
        const inward = end === a ? 5 : -5;
        out.push({ t: 'l', a: [end[0] + inward, p[1] - 13], b: [end[0] + inward, p[1] + 13], w: 6, r: 'plate' });
      }
      break;
    }
    case 'plate': {
      const r = g.size ?? 9;
      out.push({ t: 'c', c: p, rad: r, r: 'plate' });
      out.push({ t: 'c', c: p, rad: 2.2, r: 'hub' });
      break;
    }
    case 'dumbbell': {
      const r = g.size ?? 6.5;
      out.push({ t: 'c', c: p, rad: r, r: 'plate' });
      out.push({ t: 'c', c: p, rad: 2, r: 'hub' });
      break;
    }
    case 'kettlebell': {
      const r = g.size ?? 7.5;
      const c = along(p, fore, r + 2);
      out.push({ t: 'l', a: p, b: c, w: 3, r: 'plate' });
      out.push({ t: 'c', c, rad: r, r: 'plate' });
      break;
    }
    case 'ball': {
      out.push({ t: 'c', c: p, rad: g.size ?? 10, r: 'plate' });
      out.push({ t: 'c', c: p, rad: (g.size ?? 10) * 0.55, r: 'hub', ring: 1.2 });
      break;
    }
    case 'wheel': {
      const r = g.size ?? 8;
      out.push({ t: 'c', c: p, rad: r, r: 'plate' });
      out.push({ t: 'c', c: p, rad: 2.2, r: 'hub' });
      break;
    }
    case 'handle': {
      out.push({ t: 'c', c: p, rad: g.size ?? 3, r: 'hub' });
      break;
    }
    case 'cable':
    case 'band': {
      const f = from ?? p;
      out.push({ t: 'l', a: f, b: p, w: g.kind === 'cable' ? 1.6 : 3, r: g.kind === 'cable' ? 'cable' : 'band' });
      if (g.kind === 'cable') {
        out.push({ t: 'c', c: f, rad: 3.5, r: 'equip' });
        out.push({ t: 'c', c: p, rad: 2.6, r: 'hub' });
      }
      break;
    }
    case 'span': {
      const q = attachPoint(s, g.to ?? 'hF');
      out.push({ t: 'l', a: p, b: q, w: g.size ?? 3, r: 'band' });
      break;
    }
    case 'lever': {
      const f = from ?? p;
      out.push({ t: 'l', a: f, b: p, w: 4, r: 'equip' });
      out.push({ t: 'c', c: f, rad: 4, r: 'equip' });
      out.push({ t: 'c', c: p, rad: g.size ?? 3.5, r: 'hub' });
      break;
    }
    case 'rope': {
      out.push({ t: 'pl', pts: ropeWave(from ?? p, p, time), w: 2.6, r: 'band' });
      break;
    }
    case 'jumprope': {
      // Front view: rope loop from hand to hand, swinging over the head and under the feet.
      const a = s.hN;
      const b = s.hF;
      const midHands = lerpV(a, b, 0.5);
      const top = s.head[1] - 22;
      const bottom = GROUND + 1;
      const c = Math.cos(s.phase * RAD);
      const ctrlY = c >= 0 ? lerp(midHands[1], top, c) : lerp(midHands[1], bottom, -c);
      const pts: Vec[] = [];
      for (let i = 0; i <= 16; i++) {
        const k = i / 16;
        const x = lerp(a[0], b[0], k);
        const yLine = lerp(a[1], b[1], k);
        const bulge = 4 * k * (1 - k);
        pts.push([x + (k - 0.5) * 18 * bulge * Math.abs(c), yLine + (ctrlY - midHands[1]) * bulge * 1.3]);
      }
      out.push({ t: 'pl', pts, w: 2, r: 'band' });
      break;
    }
    case 'pad': {
      out.push({ t: 'c', c: p, rad: g.size ?? 5, r: 'equip' });
      break;
    }
    case 'platform': {
      const half = (g.size ?? 30) / 2;
      const a = g.ang ?? 0;
      out.push({ t: 'l', a: along(p, a, -half), b: along(p, a, half), w: 5, r: 'equip' });
      break;
    }
    case 'stick': {
      const half = (g.size ?? 70) / 2;
      const a = g.ang ?? 90;
      out.push({ t: 'l', a: along(p, a, -half), b: along(p, a, half), w: 3.5, r: 'equip' });
      break;
    }
    case 'landmine': {
      const f = from ?? [20, GROUND];
      const u = sub(p, f);
      const tip = add(p, mul(u, Math.max(g.size ?? 12, 6) / (len(u) || 1)));
      const end = add(p, mul(u, (g.size ?? 12) / (len(u) || 1)));
      out.push({ t: 'l', a: f, b: tip, w: 3.5, r: 'equip' });
      out.push({ t: 'c', c: end, rad: 10, r: 'plate' });
      out.push({ t: 'c', c: end, rad: 2.2, r: 'hub' });
      break;
    }
  }
}

function ropeWave(from: Vec, p: Vec, time: number): Vec[] {
  const pts: Vec[] = [];
  const n = 18;
  const span = sub(p, from);
  const L0 = len(span) || 1;
  const nrm: Vec = [-span[1] / L0, span[0] / L0];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const amp = 6 * Math.sin(k * Math.PI) * (0.4 + 0.6 * k);
    const wave = Math.sin(k * 3 * Math.PI * 2 - time / 90);
    pts.push(add(lerpV(from, p, k), mul(nrm, amp * wave)));
  }
  return pts;
}

// ── Scene building (2D, front-view specs) ────────────────

const seg = (a: Vec, b: Vec, w: number, r: Role): Prim => ({ t: 'l', a, b, w, r });

function bodyRole(hl: Set<Seg>, part: Seg, far: boolean): Role {
  if (hl.has(part)) return far ? 'hlFar' : 'hl';
  return far ? 'far' : 'body';
}

function pushArm(out: Prim[], s: Skeleton, near: boolean, hl: Set<Seg>, far: boolean) {
  const sh = near ? s.sN : s.sF;
  const el = near ? s.eN : s.eF;
  const wr = near ? s.wristN : s.wristF;
  const he = near ? s.handEndN : s.handEndF;
  out.push(seg(sh, el, W.upperArm, bodyRole(hl, 'upperArm', far)));
  out.push(seg(el, wr, W.forearm, bodyRole(hl, 'forearm', far)));
  out.push(seg(wr, he, W.hand, far ? 'far' : 'body'));
  if (hl.has('delts')) out.push({ t: 'c', c: sh, rad: 5.5, r: far ? 'hlFar' : 'hl' });
}

function pushLeg(out: Prim[], s: Skeleton, near: boolean, hl: Set<Seg>, far: boolean) {
  const hp = near ? s.hipN : s.hipF;
  const kn = near ? s.kN : s.kF;
  const an = near ? s.aN : s.aF;
  const toe = near ? s.toeN : s.toeF;
  out.push(seg(hp, kn, W.thigh, bodyRole(hl, 'thigh', far)));
  out.push(seg(kn, an, W.shin, bodyRole(hl, 'shin', far)));
  out.push(seg(an, toe, W.foot, far ? 'far' : 'body'));
}

function pushTrunk(out: Prim[], s: Skeleton, hl: Set<Seg>, view: 'side' | 'front') {
  if (view === 'front') {
    out.push({ t: 'p', pts: [s.sN, s.sF, s.hipF, s.hipN], r: 'body' });
    out.push({ t: 'pl', pts: [s.sN, s.sF, s.hipF, s.hipN, s.sN], w: 6, r: 'body' });
    if (hl.has('upperTrunk')) {
      out.push({ t: 'p', pts: [s.sN, s.sF, lerpV(s.sF, s.hipF, 0.45), lerpV(s.sN, s.hipN, 0.45)], r: 'hl' });
    }
    if (hl.has('lowerTrunk')) {
      out.push({ t: 'p', pts: [lerpV(s.sN, s.hipN, 0.5), lerpV(s.sF, s.hipF, 0.5), s.hipF, s.hipN], r: 'hl' });
    }
  } else {
    out.push(seg(s.hip, s.mid, W.lowerTrunk, bodyRole(hl, 'lowerTrunk', false)));
    out.push(seg(s.mid, s.neck, W.upperTrunk, bodyRole(hl, 'upperTrunk', false)));
  }
  if (hl.has('glutes')) {
    const c = view === 'front' ? s.hip : add(s.hip, mul(dir(s.trunk - 90), 3));
    out.push({ t: 'c', c, rad: 7, r: 'hl' });
  }
  out.push(seg(s.neck, along(s.neck, angleOf(sub(s.head, s.neck)), L.neck), W.neck, 'body'));
  out.push({ t: 'c', c: s.head, rad: L.headR, r: 'body' });
}

const FAR_GEAR = new Set<AttachPoint>(['hF', 'wristF', 'eF', 'kF', 'aF', 'toeF', 'sF']);

function renderFront(spec: AnimSpec, time: number, p: Pose): Prim[] {
  const s = buildSkeleton(p, 'front');
  const hl = new Set(spec.hl ?? []);
  const out: Prim[] = [];
  for (const sh of spec.scene ?? []) if (isPrim(sh)) out.push(sh);
  const gears = spec.gear ?? [];
  const backGear = gears.filter(g => g.layer === 'back' || (!g.layer && FAR_GEAR.has(g.at)));
  const frontGear = gears.filter(g => !backGear.includes(g));
  pushLeg(out, s, true, hl, false);
  pushLeg(out, s, false, hl, false);
  backGear.forEach(g => drawGear(g, s, time, out));
  pushTrunk(out, s, hl, 'front');
  pushArm(out, s, true, hl, false);
  pushArm(out, s, false, hl, false);
  frontGear.forEach(g => drawGear(g, s, time, out));
  for (const sh of spec.fg ?? []) if (isPrim(sh)) out.push(sh);
  return out;
}

// ── Scene building (3D) ──────────────────────────────────

const isPrim = (s: Shape): s is Prim => s.t === 'l' || s.t === 'c' || s.t === 'p' || s.t === 'pl';

/** Depth-sorted group of primitives. */
interface Group { d: number; prims: Prim[] }

/** Default sideways half-width used to extrude plain 2D scenery. */
const EXTRUDE = 13;

function hull(points: Vec[]): Vec[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const crossZ = (o: Vec, a: Vec, b: Vec) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && crossZ(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Vec[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && crossZ(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** A thick 2D line as a 4-corner polygon. */
function thickLine(a: Vec, b: Vec, w: number): Vec[] {
  const d = sub(b, a);
  const l = len(d) || 1;
  const n: Vec = [(-d[1] / l) * (w / 2), (d[0] / l) * (w / 2)];
  return [add(a, n), add(b, n), sub(b, n), sub(a, n)];
}

/** Disc outline points. */
function discPoints(c: Vec3, rad: number, n: Vec3, steps = 18): Vec3[] {
  const nn = norm3(n);
  let u = cross3(nn, [0, 1, 0]);
  if (len3(u) < 1e-6) u = cross3(nn, [1, 0, 0]);
  u = norm3(u);
  const v = cross3(nn, u);
  const out: Vec3[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    out.push(add3(c, add3(mul3(u, Math.cos(a) * rad), mul3(v, Math.sin(a) * rad))));
  }
  return out;
}

function discPrims(cam: Projector, c: Vec3, rad: number, n: Vec3, r: Role, th = 3, hub?: Role): Prim[] {
  const pts = discPoints(c, rad, n).map(cam.p);
  const out: Prim[] = [
    { t: 'p', pts, r },
    { t: 'pl', pts: [...pts, pts[0]], w: th, r },
  ];
  if (hub) {
    const facing = Math.abs(dot3(norm3(n), camAxis(cam)));
    if (facing > 0.35) {
      const inner = discPoints(c, rad * 0.62, n).map(cam.p);
      out.push({ t: 'pl', pts: [...inner, inner[0]], w: 1.4, r: hub });
      out.push({ t: 'c', c: cam.p(c), rad: Math.min(2.6, rad * 0.3), r: hub });
    }
  }
  return out;
}

/** Unit vector pointing from the scene towards the camera. */
function camAxis(cam: Projector): Vec3 {
  const cy = Math.cos(cam.yaw * RAD);
  const sy = Math.sin(cam.yaw * RAD);
  const cp = Math.cos(cam.pitch * RAD);
  const sp = Math.sin(cam.pitch * RAD);
  return [sy * cp, -sp, cy * cp];
}

function shapeGroups(sh: Shape, cam: Projector): Group[] {
  switch (sh.t) {
    case 'l': {
      const a = sh.a, b = sh.b;
      const vertical = Math.abs(b[0] - a[0]) < 0.6 * Math.abs(b[1] - a[1]);
      if (vertical) {
        return [-1, 1].map(s => {
          const z = s * (EXTRUDE - 3);
          return { d: cam.d([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z]), prims: [{ t: 'l', a: cam.p([a[0], a[1], z]), b: cam.p([b[0], b[1], z]), w: sh.w, r: sh.r }] };
        });
      }
      return shapeGroups({ t: 'B3', pts: [a, b], w: sh.w, z: [-EXTRUDE, EXTRUDE], r: sh.r }, cam);
    }
    case 'pl': {
      const out: Group[] = [];
      for (let i = 0; i + 1 < sh.pts.length; i++) out.push(...shapeGroups({ t: 'l', a: sh.pts[i], b: sh.pts[i + 1], w: sh.w, r: sh.r }, cam));
      return out;
    }
    case 'p':
      return shapeGroups({ t: 'B3', pts: sh.pts, z: [-EXTRUDE, EXTRUDE], r: sh.r }, cam);
    case 'c': {
      const a: Vec3 = [sh.c[0], sh.c[1], -EXTRUDE];
      const b: Vec3 = [sh.c[0], sh.c[1], EXTRUDE];
      return [{ d: cam.d([sh.c[0], sh.c[1], 0]), prims: [{ t: 'l', a: cam.p(a), b: cam.p(b), w: sh.rad * 2, r: sh.r }] }];
    }
    case 'L3':
      return [{ d: cam.d(lerp3(sh.a, sh.b, 0.5)), prims: [{ t: 'l', a: cam.p(sh.a), b: cam.p(sh.b), w: sh.w, r: sh.r }] }];
    case 'P3': {
      const c = sh.pts.reduce((acc, p) => add3(acc, mul3(p, 1 / sh.pts.length)), [0, 0, 0] as Vec3);
      return [{ d: cam.d(c), prims: [{ t: 'p', pts: sh.pts.map(cam.p), r: sh.r }] }];
    }
    case 'B3': {
      const base = sh.w !== undefined && sh.pts.length === 2 ? thickLine(sh.pts[0], sh.pts[1], sh.w) : sh.pts;
      const pts3: Vec3[] = [];
      for (const z of sh.z) for (const p of base) pts3.push([p[0], p[1], z]);
      const c = pts3.reduce((acc, p) => add3(acc, mul3(p, 1 / pts3.length)), [0, 0, 0] as Vec3);
      const outline = hull(pts3.map(cam.p));
      const prims: Prim[] = [{ t: 'p', pts: outline, r: sh.r }];
      // Rounded edges like the stroked 2D shapes.
      prims.push({ t: 'pl', pts: [...outline, outline[0]], w: 1.5, r: sh.r });
      return [{ d: cam.d(c), prims }];
    }
    case 'D3':
      return [{ d: cam.d(sh.c), prims: discPrims(cam, sh.c, sh.rad, sh.n, sh.r, sh.th ?? 3, sh.hub) }];
  }
}

function attach3(s: Skeleton3, at: AttachPoint): Vec3 {
  switch (at) {
    case 'hands': return lerp3(s.hN, s.hF, 0.5);
    case 'feet': return lerp3(s.aN, s.aF, 0.5);
    case 'nape': return add3(add3(s.neck, mul3(s.up, -3)), mul3(s.fwd, -6));
    case 'clav': return add3(add3(s.neck, mul3(s.up, -5)), mul3(s.fwd, 9));
    default: return s[at];
  }
}

/** Unit vector for a gear axis. */
function gearAxis(g: Gear, s: Skeleton3, dflt: 'x' | 'y' | 'z' | 'side'): Vec3 {
  const a = g.axis ?? dflt;
  if (a === 'x') return [1, 0, 0];
  if (a === 'y') return [0, 1, 0];
  if (a === 'side') return s.side;
  return [0, 0, 1];
}

function gearGroups(g: Gear, s: Skeleton3, cam: Projector, time: number): Group[] {
  const off = g.off ? v3(g.off) : [0, 0, 0] as Vec3;
  const p = add3(attach3(s, g.at), off);
  const fore = g.at === 'hF' || g.at === 'wristF' ? s.foreF : s.foreN;
  const P = cam.p;
  const out: Group[] = [];
  const one = (d: number, prims: Prim[]) => out.push({ d, prims });
  const fromPt = (dz: number): Vec3 => (g.from ? v3(g.from, dz) : p);
  const anchorZ = g.at === 'hands' || g.at === 'feet' || g.at === 'hip' || g.at === 'mid' || g.at === 'neck' || g.at === 'head' ? 0 : p[2];

  switch (g.kind) {
    case 'barbell': {
      const r = g.size ?? 13;
      const half = g.len ?? 58;
      const ax = gearAxis(g, s, 'z');
      const a = add3(p, mul3(ax, -half));
      const b = add3(p, mul3(ax, half));
      one(cam.d(p), [{ t: 'l', a: P(add3(p, mul3(ax, -half - 6))), b: P(add3(p, mul3(ax, half + 6))), w: 3, r: 'equip' }]);
      for (const end of [a, b]) {
        one(cam.d(end), discPrims(cam, end, r, ax, 'plate', 4, 'hub'));
      }
      break;
    }
    case 'barbellFront':
      break;
    case 'trapbar': {
      // Hexagonal frame around the lifter with the handles at the hands and plates on the ends.
      const r = g.size ?? 12;
      const c: Vec3 = [p[0], p[1], 0];
      const hex: Vec3[] = [[-30, 0, 0], [-14, 0, 24], [14, 0, 24], [30, 0, 0], [14, 0, -24], [-14, 0, -24]].map(v => add3(c, v as Vec3));
      one(cam.d(c) - 2, [{ t: 'pl', pts: [...hex, hex[0]].map(P), w: 3, r: 'equip' }]);
      for (const zz of [-1, 1]) {
        const a = add3(c, [0, 0, zz * 24]);
        const b = add3(c, [0, 0, zz * 52]);
        one(cam.d(b), [{ t: 'l', a: P(a), b: P(b), w: 3, r: 'equip' }, ...discPrims(cam, add3(c, [0, 0, zz * 44]), r, [0, 0, 1], 'plate', 4, 'hub')]);
      }
      break;
    }
    case 'dumbbell': {
      const r = g.size ?? 6.5;
      const ax = gearAxis(g, s, 'z');
      const half = g.len ?? 7;
      one(cam.d(p), [{ t: 'l', a: P(add3(p, mul3(ax, -half))), b: P(add3(p, mul3(ax, half))), w: 3, r: 'plate' }]);
      for (const e of [-half, half]) {
        const c = add3(p, mul3(ax, e));
        one(cam.d(c), discPrims(cam, c, r, ax, 'plate', 3.5, 'hub'));
      }
      break;
    }
    case 'plate': {
      const r = g.size ?? 9;
      one(cam.d(p), discPrims(cam, p, r, gearAxis(g, s, 'z'), 'plate', 3, 'hub'));
      break;
    }
    case 'kettlebell': {
      const r = g.size ?? 7.5;
      const c = add3(p, mul3(fore, r + 2));
      one(cam.d(c), [{ t: 'l', a: P(p), b: P(c), w: 3, r: 'plate' }, { t: 'c', c: P(c), rad: r, r: 'plate' }]);
      break;
    }
    case 'ball': {
      const r = g.size ?? 10;
      one(cam.d(p), [{ t: 'c', c: P(p), rad: r, r: 'plate' }, { t: 'c', c: P(p), rad: r * 0.55, r: 'hub', ring: 1.2 }]);
      break;
    }
    case 'wheel': {
      const r = g.size ?? 8;
      const ax = gearAxis(g, s, 'z');
      one(cam.d(p), [{ t: 'l', a: P(add3(p, mul3(ax, -12))), b: P(add3(p, mul3(ax, 12))), w: 3, r: 'equip' }, ...discPrims(cam, p, r, ax, 'plate', 4, 'hub')]);
      break;
    }
    case 'handle':
      one(cam.d(p), [{ t: 'c', c: P(p), rad: g.size ?? 3, r: 'hub' }]);
      break;
    case 'pad':
      one(cam.d(p), [{ t: 'c', c: P(p), rad: g.size ?? 5, r: 'equip' }]);
      break;
    case 'cable':
    case 'band': {
      const f = fromPt(anchorZ);
      const prims: Prim[] = [{ t: 'l', a: P(f), b: P(p), w: g.kind === 'cable' ? 1.6 : 3, r: g.kind === 'cable' ? 'cable' : 'band' }];
      if (g.kind === 'cable') {
        prims.push({ t: 'c', c: P(f), rad: 3.5, r: 'equip' });
        prims.push({ t: 'c', c: P(p), rad: 2.6, r: 'hub' });
      }
      one(cam.d(p) - 0.5, prims);
      break;
    }
    case 'span': {
      const q = attach3(s, g.to ?? 'hF');
      one(cam.d(lerp3(p, q, 0.5)) + 0.5, [{ t: 'l', a: P(p), b: P(q), w: g.size ?? 3, r: 'band' }]);
      break;
    }
    case 'lever': {
      const f = fromPt(p[2]);
      one(cam.d(lerp3(f, p, 0.5)), [
        { t: 'l', a: P(f), b: P(p), w: 4, r: 'equip' },
        { t: 'c', c: P(f), rad: 4, r: 'equip' },
        { t: 'c', c: P(p), rad: g.size ?? 3.5, r: 'hub' },
      ]);
      break;
    }
    case 'rope': {
      const f = fromPt(anchorZ);
      one(cam.d(lerp3(f, p, 0.5)), [{ t: 'pl', pts: ropeWave(P(f), P(p), time), w: 2.6, r: 'band' }]);
      break;
    }
    case 'jumprope': {
      const a = s.hN;
      const b = s.hF;
      const midHands = lerp3(a, b, 0.5);
      const up = midHands[1] - (s.head[1] - 20);
      const down = GROUND + 1 - midHands[1];
      const c = Math.cos(s.phase * RAD);
      const sn = Math.sin(s.phase * RAD);
      const reach: Vec3 = [sn * 38, c >= 0 ? -c * up : -c * down, 0];
      const pts: Vec3[] = [];
      for (let i = 0; i <= 16; i++) {
        const k = i / 16;
        const bulge = Math.pow(Math.sin(Math.PI * k), 0.6);
        const spread = 1 + 0.5 * Math.sin(Math.PI * k);
        const base = lerp3(a, b, k);
        pts.push(add3([base[0], base[1], midHands[2] + (base[2] - midHands[2]) * spread], mul3(reach, bulge)));
      }
      one(cam.d(add3(midHands, mul3(reach, 0.8))), [{ t: 'pl', pts: pts.map(P), w: 2, r: 'band' }]);
      break;
    }
    case 'platform': {
      const half = (g.size ?? 30) / 2;
      const a2 = g.ang ?? 0;
      const w = (g.len ?? 30) / 2;
      const c2: Vec = [p[0], p[1]];
      const pts = [along(c2, a2, -half), along(c2, a2, half)];
      const groups = shapeGroups({ t: 'B3', pts, w: 5, z: [p[2] - w, p[2] + w], r: 'equip' }, cam);
      out.push(...groups);
      break;
    }
    case 'stick': {
      const half = (g.size ?? 70) / 2;
      if (g.axis === 'z' || g.axis === 'side') {
        const ax = gearAxis(g, s, 'z');
        one(cam.d(p), [{ t: 'l', a: P(add3(p, mul3(ax, -half))), b: P(add3(p, mul3(ax, half))), w: 3.5, r: 'equip' }]);
      } else {
        const d = dir3(g.ang ?? 90);
        one(cam.d(p), [{ t: 'l', a: P(add3(p, mul3(d, -half))), b: P(add3(p, mul3(d, half))), w: 3.5, r: 'equip' }]);
      }
      break;
    }
    case 'landmine': {
      const f = fromPt(0);
      const u = norm3(sub3(p, f));
      const tip = add3(p, mul3(u, Math.max(g.size ?? 12, 6)));
      const end = add3(p, mul3(u, g.size ?? 12));
      one(cam.d(lerp3(f, p, 0.5)), [{ t: 'l', a: P(f), b: P(tip), w: 3.5, r: 'equip' }]);
      one(cam.d(end), discPrims(cam, end, 10, u, 'plate', 3, 'hub'));
      break;
    }
  }
  if (g.layer === 'back') out.forEach(o => { o.d -= 1000; });
  if (g.layer === 'front') out.forEach(o => { o.d += 1000; });
  return out;
}

/** Background-colored outline drawn under a body part so it separates from parts behind it. */
const OUTLINE = 2.6;
function outlined(prims: Prim[]): Prim[] {
  const under: Prim[] = [];
  for (const p of prims) {
    if (p.t === 'l') under.push({ ...p, w: p.w + OUTLINE, r: 'gap' });
    else if (p.t === 'c' && !p.ring) under.push({ ...p, rad: p.rad + OUTLINE / 2, r: 'gap' });
    else if (p.t === 'pl') under.push({ ...p, w: p.w + OUTLINE, r: 'gap' });
    else if (p.t === 'p') under.push({ t: 'pl', pts: [...p.pts, p.pts[0]], w: OUTLINE, r: 'gap' });
  }
  return [...under, ...prims];
}

function bodyGroups(s: Skeleton3, cam: Projector, hl: Set<Seg>): Group[] {
  const P = cam.p;
  const D = cam.d;
  const groups: Group[] = [];
  const torsoD = (D(s.hip) + D(s.mid) + D(s.neck)) / 3;

  const limbGroup = (root: Vec3, j: Vec3, e: Vec3, end: Vec3, kind: 'arm' | 'leg') => {
    // Far side: the limb's root is behind the matching point of the spine.
    const far = D(root) < D(kind === 'arm' ? s.neck : s.hip) - 3;
    const prims: Prim[] = kind === 'arm'
      ? [
        seg(P(root), P(j), W.upperArm, bodyRole(hl, 'upperArm', far)),
        seg(P(j), P(e), W.forearm, bodyRole(hl, 'forearm', far)),
        seg(P(e), P(end), W.hand, far ? 'far' : 'body'),
      ]
      : [
        seg(P(root), P(j), W.thigh, bodyRole(hl, 'thigh', far)),
        seg(P(j), P(e), W.shin, bodyRole(hl, 'shin', far)),
        seg(P(e), P(end), W.foot, far ? 'far' : 'body'),
      ];
    if (kind === 'arm' && hl.has('delts')) prims.push({ t: 'c', c: P(root), rad: 5.5, r: far ? 'hlFar' : 'hl' });
    const d = (D(root) + D(j) + D(e)) / 3 + (kind === 'leg' ? -1.5 : 0);
    groups.push({ d, prims: outlined(prims) });
  };

  limbGroup(s.sF, s.eF, s.wristF, s.handEndF, 'arm');
  limbGroup(s.hipF, s.kF, s.aF, s.toeF, 'leg');

  // Torso: the spine, covered by the shoulder–hip outline where the camera sees the chest's width.
  const torso: Prim[] = [];
  torso.push(seg(P(s.hip), P(s.mid), W.lowerTrunk, bodyRole(hl, 'lowerTrunk', false)));
  torso.push(seg(P(s.mid), P(s.neck), W.upperTrunk, bodyRole(hl, 'upperTrunk', false)));
  const quad = [s.sN, s.sF, s.hipF, s.hipN].map(P);
  if (len(sub(quad[0], quad[1])) > 8) {
    torso.push({ t: 'p', pts: quad, r: 'body' });
    torso.push({ t: 'pl', pts: [...quad, quad[0]], w: 6, r: 'body' });
    if (hl.has('upperTrunk')) {
      torso.push({ t: 'p', pts: [quad[0], quad[1], lerpV(quad[1], quad[2], 0.45), lerpV(quad[0], quad[3], 0.45)], r: 'hl' });
    }
    if (hl.has('lowerTrunk')) {
      torso.push({ t: 'p', pts: [lerpV(quad[0], quad[3], 0.5), lerpV(quad[1], quad[2], 0.5), quad[2], quad[3]], r: 'hl' });
    }
  }
  if (hl.has('glutes')) torso.push({ t: 'c', c: P(add3(s.hip, mul3(s.pFwd, -3))), rad: 7, r: 'hl' });
  const neckDir = norm3(sub3(s.head, s.neck));
  torso.push(seg(P(s.neck), P(add3(s.neck, mul3(neckDir, L.neck))), W.neck, 'body'));
  torso.push({ t: 'c', c: P(s.head), rad: L.headR, r: 'body' });
  groups.push({ d: torsoD, prims: outlined(torso) });

  limbGroup(s.hipN, s.kN, s.aN, s.toeN, 'leg');
  limbGroup(s.sN, s.eN, s.wristN, s.handEndN, 'arm');
  return groups;
}

const transformPrim = (p: Prim, f: (v: Vec) => Vec, z: number): Prim => {
  switch (p.t) {
    case 'l': return { ...p, a: f(p.a), b: f(p.b), w: p.w * z };
    case 'c': return { ...p, c: f(p.c), rad: p.rad * z, ring: p.ring && p.ring * z };
    case 'p': return { ...p, pts: p.pts.map(f) };
    case 'pl': return { ...p, pts: p.pts.map(f), w: p.w * z };
  }
};

/** Primitives of the figure, gear and scenery for one camera, before framing. */
function rawScene3(spec: AnimSpec, time: number, p: Pose, cam: Projector, camIndex: number): Prim[] {
  const s = buildSkeleton3(p);
  const hl = new Set(spec.hl ?? []);
  const out: Prim[] = [];
  const side = Math.abs(cam.yaw) < 10 && cam.pitch === 0;
  void camIndex;

  // Scenery behind the figure (sorted among itself). In the authored side view
  // plain 2D shapes are drawn as they are.
  const sceneGroups = (shapes: Shape[] | undefined): Group[] => {
    const gs: Group[] = [];
    for (const sh of shapes ?? []) {
      if (side && isPrim(sh)) gs.push({ d: -Infinity, prims: [sh] });
      else gs.push(...shapeGroups(sh, cam));
    }
    return gs;
  };
  const byDepth = (a: Group, b: Group) => a.d - b.d;
  const back = sceneGroups(spec.scene);
  if (!side) back.sort(byDepth);
  back.forEach(g => out.push(...g.prims));

  const groups = bodyGroups(s, cam, hl);
  for (const g of spec.gear ?? []) groups.push(...gearGroups(g, s, cam, time));
  // Stable sort keeps the authored order for ties.
  groups.map((g, i) => ({ g, i })).sort((a, b) => a.g.d - b.g.d || a.i - b.i).forEach(({ g }) => out.push(...g.prims));

  const front = sceneGroups(spec.fg);
  if (!side) front.sort(byDepth);
  front.forEach(g => out.push(...g.prims));
  return out;
}

// ── Timing ───────────────────────────────────────────────

function transitionOrder(spec: AnimSpec): number[] {
  const order: number[] = spec.frames.map((_, i) => i);
  if ((spec.mode ?? 'pingpong') === 'pingpong') {
    for (let i = spec.frames.length - 2; i >= 1; i--) order.push(i);
  }
  return order;
}

const durOf = (spec: AnimSpec, i: number) =>
  Array.isArray(spec.dur) ? spec.dur[i % spec.dur.length] : spec.dur ?? 850;
const holdOf = (spec: AnimSpec, frame: number) =>
  Array.isArray(spec.hold) ? spec.hold[frame] ?? 150 : spec.hold ?? 150;

/** Total loop length in ms. */
export function cycleLength(spec: AnimSpec): number {
  if (spec.frames.length <= 1) return 1000;
  const order = transitionOrder(spec);
  return order.reduce((sum, frame, i) => sum + holdOf(spec, frame) + durOf(spec, i), 0);
}

/** Pose at time t (ms) for an animation. */
export function poseAt(spec: AnimSpec, time: number): Pose {
  const frames = spec.frames;
  if (frames.length === 1) return frames[0];
  const order = transitionOrder(spec);
  const total = cycleLength(spec);
  let t = ((time % total) + total) % total;
  for (let i = 0; i < order.length; i++) {
    const from = order[i];
    const to = order[(i + 1) % order.length];
    const hold = holdOf(spec, from);
    if (t < hold) return frames[from];
    t -= hold;
    const d = durOf(spec, i);
    if (t < d) {
      const k = t / d;
      return lerpPose(frames[from], frames[to], spec.linear ? k : 0.5 - 0.5 * Math.cos(Math.PI * k));
    }
    t -= d;
  }
  return frames[0];
}

// ── Framing ──────────────────────────────────────────────

function zoomPrim(p: Prim, z: number, pan: Vec = [0, 0]): Prim {
  const f = (v: Vec): Vec => [100 + (v[0] - 100) * z + pan[0], GROUND + (v[1] - GROUND) * z + pan[1]];
  return transformPrim(p, f, z);
}

function primBounds(prims: Prim[], box: [number, number, number, number]) {
  const grow = (v: Vec, r: number) => {
    box[0] = Math.min(box[0], v[0] - r); box[1] = Math.min(box[1], v[1] - r);
    box[2] = Math.max(box[2], v[0] + r); box[3] = Math.max(box[3], v[1] + r);
  };
  for (const p of prims) {
    if (p.r === 'ground' || p.r === 'floor') continue;
    switch (p.t) {
      case 'l': grow(p.a, p.w / 2); grow(p.b, p.w / 2); break;
      case 'c': grow(p.c, p.rad); break;
      case 'p': p.pts.forEach(v => grow(v, 0)); break;
      case 'pl': p.pts.forEach(v => grow(v, p.w / 2)); break;
    }
  }
}

interface Fit { z: number; f: (v: Vec) => Vec; floorY: number }

const fitCache = new WeakMap<AnimSpec, Map<number, Fit>>();

const autoCams = new WeakMap<AnimSpec, Cam[]>();

/**
 * Cameras for a spec (front-view specs only have their own view). By default
 * the side view plus a front three-quarter view, raised higher for poses where
 * the body lies along the floor or a bench so its length stays readable.
 */
export function cameras(spec: AnimSpec): Cam[] {
  if (spec.view === 'front') return [{ yaw: 90, label: 'front' }];
  if (spec.cams) return spec.cams;
  let cams = autoCams.get(spec);
  if (!cams) {
    const lying = spec.frames.some(f => Math.abs(Math.sin(f.trunk * RAD)) > 0.8);
    cams = lying ? [SIDE_CAM, HIGH_CAM] : DEFAULT_CAMS;
    autoCams.set(spec, cams);
  }
  return cams;
}

/** Fixed framing for a camera: the whole loop fits in the 200×200 box. */
function fitFor(spec: AnimSpec, camIndex: number, cam: Cam, proj: Projector): Fit {
  let byCam = fitCache.get(spec);
  if (!byCam) { byCam = new Map(); fitCache.set(spec, byCam); }
  const hit = byCam.get(camIndex);
  if (hit) return hit;

  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const total = cycleLength(spec);
  const samples = Math.max(8, spec.frames.length * 4);
  for (let i = 0; i < samples; i++) {
    const t = (total * i) / samples;
    primBounds(rawScene3(spec, t, poseAt(spec, t), proj, camIndex), box);
  }
  for (const f of spec.frames) primBounds(rawScene3(spec, 0, f, proj, camIndex), box);
  const w = box[2] - box[0];
  const h = box[3] - box[1];
  const z = Math.min(1.08, 172 / Math.max(w, 1), 168 / Math.max(h, 1));
  const cx = (box[0] + box[2]) / 2;
  // Feet (or the lowest point) stand on the floor line; hanging scenes are centered.
  const floorY = spec.noGround ? 100 + (h * z) / 2 : 186;
  const bottom = box[3];
  const f = (v: Vec): Vec => [100 + (v[0] - cx) * z, floorY + (v[1] - bottom) * z];
  const fit: Fit = { z, f, floorY };
  byCam.set(camIndex, fit);
  void cam;
  return fit;
}

/** Drawing primitives for an animation at time t (ms), back to front. */
export function renderScene(spec: AnimSpec, time: number, pose?: Pose, camIndex = 0): Prim[] {
  const p = pose ?? poseAt(spec, time);

  if (spec.view === 'front') {
    const out = renderFront(spec, time, p);
    const z = spec.zoom ?? 1;
    const pan = spec.pan ?? [0, 0];
    const scaled = z !== 1 || spec.pan ? out.map(prim => zoomPrim(prim, z, pan)) : out;
    if (spec.noGround) return scaled;
    return [seg([8, GROUND + 3 + pan[1]], [192, GROUND + 3 + pan[1]], 2, 'ground'), ...scaled];
  }

  const cams = cameras(spec);
  const cam = cams[Math.min(camIndex, cams.length - 1)];
  const proj = projector(cam);
  const raw = rawScene3(spec, time, p, proj, camIndex);
  const pitched = (cam.pitch ?? 0) > 0;

  // Authored framing for the side camera (camera 0 by default).
  const plainSide = Math.abs(cam.yaw) < 10 && !pitched;
  if (!cam.fit && (cam.zoom !== undefined || cam.pan !== undefined || (camIndex === 0 && plainSide))) {
    const z = cam.zoom ?? spec.zoom ?? 1;
    const pan = cam.pan ?? spec.pan ?? [0, 0];
    const scaled = z !== 1 || pan[0] || pan[1] ? raw.map(prim => zoomPrim(prim, z, pan)) : raw;
    if (spec.noGround) return scaled;
    const ground: Prim[] = pitched
      ? [floorPrim(proj, (v: Vec) => [100 + (v[0] - 100) * z + pan[0], GROUND + (v[1] - GROUND) * z + pan[1]])]
      : [seg([8, GROUND + 3 + pan[1]], [192, GROUND + 3 + pan[1]], 2, 'ground')];
    return [...ground, ...scaled];
  }

  const fit = fitFor(spec, camIndex, cam, proj);
  const framed = raw.map(prim => transformPrim(prim, fit.f, fit.z));
  if (spec.noGround) return framed;
  const ground: Prim[] = pitched
    ? [floorPrim(proj, fit.f)]
    : [seg([8, fit.floorY + 1.5], [192, fit.floorY + 1.5], 2, 'ground')];
  return [...ground, ...framed];
}

/** Soft floor patch under the figure for elevated cameras. */
function floorPrim(proj: Projector, f: (v: Vec) => Vec): Prim {
  const y = GROUND + 2;
  const corners: Vec3[] = [[-20, y, -60], [220, y, -60], [220, y, 60], [-20, y, 60]];
  return { t: 'p', pts: corners.map(c => f(proj.p(c))), r: 'floor' };
}
