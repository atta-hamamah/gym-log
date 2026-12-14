import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PanResponder, StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Defs, Ellipse, G, LinearGradient, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { useReducedMotion } from './useReducedMotion';

/**
 * A real-time 3D dumbbell, drawn with plain SVG so it needs no native 3D library.
 *
 * Every part is a cylinder on the same axis, so each circle projects to an ellipse and
 * each side to a band between two ellipses. Shading is computed per frame from a key
 * light plus a sky-blue and an amber rim light, the same studio look as the dumbbell on
 * repai.shop. It floats, spins slowly, and can be flicked with a finger.
 */

type Vec = [number, number, number];
type RGB = [number, number, number];

const norm = (v: Vec): Vec => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pw = (x: number, e: number) => Math.pow(Math.max(0, x), e);
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (c: RGB) =>
  '#' +
  c
    .map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('');

const SKY: RGB = [79, 184, 255];
const AMBER: RGB = [255, 169, 77];
const KEY = norm([-0.45, 0.8, 0.6]);
const RIM_SKY = norm([-1, 0.25, 0.35]);
const RIM_AMBER = norm([1, -0.15, 0.35]);
const VIEW: Vec = [0, 0, 1];

function reflectView(n: Vec): Vec {
  const d = 2 * dot(n, VIEW);
  return [d * n[0], d * n[1], d * n[2] - 1];
}

function addLights(base: RGB, r: Vec, n: Vec, spec: number, rim: number, exp: number, rimExp = 5, fill = 0.1): RGB {
  const k = pw(dot(r, KEY), exp) * spec;
  const s = pw(dot(r, RIM_SKY), rimExp) * rim + Math.max(0, dot(n, RIM_SKY)) * fill;
  const a = pw(dot(r, RIM_AMBER), rimExp) * rim * 0.92 + Math.max(0, dot(n, RIM_AMBER)) * fill * 0.9;
  return [
    base[0] + 255 * k + SKY[0] * s + AMBER[0] * a,
    base[1] + 255 * k + SKY[1] * s + AMBER[1] * a,
    base[2] + 255 * k + SKY[2] * s + AMBER[2] * a,
  ];
}

/** Polished chrome: a studio reflection (bright above the horizon, dark below) plus the lights. */
function shadeChrome(n: Vec): RGB {
  const r = reflectView(n);
  const y = r[1];
  const base =
    y > 0.04
      ? mixRGB([206, 214, 230], [112, 122, 146], Math.min(1, (y - 0.04) / 0.9))
      : mixRGB([64, 72, 92], [16, 19, 28], Math.min(1, (0.04 - y) / 0.55));
  return addLights(base, r, n, 1.25, 1.05, 22);
}

/**
 * Dark clear-coated plate: soft diffuse with sharp, colored reflections. The rim lights
 * are tight so a flat face only catches color near grazing angles and never turns bronze.
 */
function shadePlate(n: Vec): RGB {
  const r = reflectView(n);
  const d = 0.35 + 0.8 * Math.max(0, dot(n, KEY));
  return addLights([30 * d, 36 * d, 52 * d], r, n, 0.7, 0.45, 30, 14, 0.05);
}

type Mat = 'chrome' | 'plate';
interface Part {
  s0: number;
  s1: number;
  r: number;
  mat: Mat;
  /** Glowing ring on the outer face of a plate. */
  ring?: { color: RGB; core: string; r: number; side: 1 | -1 };
}

// One side of the dumbbell along +x, mirrored to −x (sky rings on the left, amber on the right).
const HALF: { a: number; b: number; r: number; mat: Mat; ringR?: number }[] = [
  { a: 0.38, b: 0.5, r: 0.2, mat: 'chrome' },
  { a: 0.5, b: 0.74, r: 0.95, mat: 'plate', ringR: 0.9 },
  { a: 0.74, b: 0.92, r: 0.74, mat: 'plate', ringR: 0.69 },
  { a: 0.92, b: 1.04, r: 0.16, mat: 'chrome' },
];

const PARTS: Part[] = [
  ...[...HALF].reverse().map(p => ({
    s0: -p.b,
    s1: -p.a,
    r: p.r,
    mat: p.mat,
    ring: p.ringR ? { color: SKY, core: '#D9F0FF', r: p.ringR, side: -1 as const } : undefined,
  })),
  { s0: -0.38, s1: 0.38, r: 0.085, mat: 'chrome' as const },
  ...HALF.map(p => ({
    s0: p.a,
    s1: p.b,
    r: p.r,
    mat: p.mat,
    ring: p.ringR ? { color: AMBER, core: '#FFE9CC', r: p.ringR, side: 1 as const } : undefined,
  })),
];

const SIDE_STOPS = [-90, -60, -30, 0, 30, 60, 90].map(deg => (deg * Math.PI) / 180);
const CAMERA = 6;

interface Pose {
  yaw: number;
  pitch: number;
  roll: number;
  bob: number;
  appear: number;
}

function renderScene(pose: Pose, W: number, H: number, uid: string) {
  const S = Math.min(W / 2.75, H / 2.55) * (0.78 + 0.22 * pose.appear);
  const cx = W / 2;
  const cy = H * 0.46;

  // Axis direction after roll → yaw → pitch.
  const cr = Math.cos(pose.roll);
  const sr = Math.sin(pose.roll);
  const cyw = Math.cos(pose.yaw);
  const syw = Math.sin(pose.yaw);
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  const x1 = cr * cyw;
  const y1 = sr;
  const z1 = -cr * syw;
  const d: Vec = norm([x1, y1 * cp - z1 * sp, y1 * sp + z1 * cp]);

  // w: the side of the bar that faces the camera. q: across the bar, in the screen plane.
  let w = norm([VIEW[0] - d[2] * d[0], VIEW[1] - d[2] * d[1], VIEW[2] - d[2] * d[2]]);
  if (Math.abs(d[2]) > 0.999) w = [0, 1, 0];
  const q = norm(cross(d, w));
  let px = q[0];
  let py = -q[1];
  const pl = Math.hypot(px, py) || 1;
  px /= pl;
  py /= pl;
  const angle = (Math.atan2(py, px) * 180) / Math.PI;
  const flat = Math.abs(d[2]);

  const project = (s: number) => {
    const X = s * d[0];
    const Y = s * d[1] + pose.bob;
    const Z = s * d[2];
    const k = CAMERA / (CAMERA - Z);
    return { x: cx + X * S * k, y: cy - Y * S * k, k };
  };

  const ascending = d[2] >= 0;
  const order = ascending ? PARTS : [...PARTS].reverse();
  const faceN: Vec = ascending ? d : [-d[0], -d[1], -d[2]];

  const defs: React.ReactElement[] = [];
  const shapes: React.ReactElement[] = [];

  const ellipse = (key: string, x: number, y: number, rx: number, props: Record<string, unknown>) => (
    <Ellipse
      key={key}
      cx={x}
      cy={y}
      rx={rx}
      ry={Math.max(0.01, rx * flat)}
      transform={`rotate(${angle.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})`}
      {...props}
    />
  );

  order.forEach((part, i) => {
    const shade = part.mat === 'chrome' ? shadeChrome : shadePlate;
    const a = project(part.s0);
    const b = project(part.s1);
    const near = ascending ? b : a;
    const far = ascending ? a : b;
    const Ra = part.r * a.k * S;
    const Rb = part.r * b.k * S;
    const Rn = part.r * near.k * S;
    const Rf = part.r * far.k * S;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const Rm = (Ra + Rb) / 2;

    // Side band: lit across its width.
    const sideId = `${uid}s${i}`;
    defs.push(
      <LinearGradient
        key={sideId}
        id={sideId}
        gradientUnits="userSpaceOnUse"
        x1={mx - px * Rm}
        y1={my - py * Rm}
        x2={mx + px * Rm}
        y2={my + py * Rm}
      >
        {SIDE_STOPS.map((phi, j) => {
          const s = Math.sin(phi);
          const c = Math.cos(phi);
          const n = norm([s * q[0] + c * w[0], s * q[1] + c * w[1], s * q[2] + c * w[2]]);
          return <Stop key={j} offset={(s + 1) / 2} stopColor={hex(shade(n))} />;
        })}
      </LinearGradient>,
    );

    // Flat face toward the camera, with a soft sheen across it.
    const capId = `${uid}c${i}`;
    defs.push(
      <LinearGradient
        key={capId}
        id={capId}
        gradientUnits="userSpaceOnUse"
        x1={near.x - px * Rn}
        y1={near.y - py * Rn}
        x2={near.x + px * Rn}
        y2={near.y + py * Rn}
      >
        {[-1, 0, 1].map(j => {
          const n = norm([faceN[0] + j * 0.38 * q[0], faceN[1] + j * 0.38 * q[1], faceN[2] + j * 0.38 * q[2]]);
          return <Stop key={j} offset={(j + 1) / 2} stopColor={hex(shade(n))} />;
        })}
      </LinearGradient>,
    );

    shapes.push(ellipse(`f${i}`, far.x, far.y, Rf, { fill: `url(#${sideId})` }));
    shapes.push(
      <Polygon
        key={`b${i}`}
        points={[
          `${a.x + px * Ra},${a.y + py * Ra}`,
          `${b.x + px * Rb},${b.y + py * Rb}`,
          `${b.x - px * Rb},${b.y - py * Rb}`,
          `${a.x - px * Ra},${a.y - py * Ra}`,
        ].join(' ')}
        fill={`url(#${sideId})`}
      />,
    );
    shapes.push(ellipse(`n${i}`, near.x, near.y, Rn, { fill: `url(#${capId})` }));

    if (part.mat === 'plate') {
      const k = near.k * S;
      // Recessed face and a chrome hub.
      shapes.push(
        ellipse(`r${i}`, near.x, near.y, part.r * 0.8 * k, {
          fill: '#000',
          fillOpacity: 0.26,
          stroke: '#fff',
          strokeOpacity: 0.07,
          strokeWidth: 1,
        }),
      );
      shapes.push(ellipse(`h${i}`, near.x, near.y, 0.19 * k, { fill: hex(shadeChrome(faceN)) }));

      // The glowing ring sits on the outer face only.
      const outer = part.ring && part.ring.side === (ascending ? 1 : -1);
      if (part.ring && outer) {
        const rr = part.ring.r * k;
        const col = hex(part.ring.color);
        const sw = Math.max(1, k / 40);
        shapes.push(ellipse(`g1${i}`, near.x, near.y, rr, { fill: 'none', stroke: col, strokeOpacity: 0.14, strokeWidth: sw * 9 }));
        shapes.push(ellipse(`g2${i}`, near.x, near.y, rr, { fill: 'none', stroke: col, strokeOpacity: 0.4, strokeWidth: sw * 4 }));
        shapes.push(ellipse(`g3${i}`, near.x, near.y, rr, { fill: 'none', stroke: part.ring.core, strokeWidth: sw * 1.6 }));
      }
    }
  });

  const spread = Math.hypot(d[0], d[1]);
  const shadow = {
    x: cx,
    y: cy + S * 1.3,
    rx: S * (0.62 + 0.6 * spread) * (1 - pose.bob * 0.6),
    ry: S * 0.12,
    opacity: Math.max(0.2, 0.7 - pose.bob * 2.2),
  };

  return { defs, shapes, shadow, S };
}

export interface Dumbbell3DProps {
  width: number;
  height: number;
  /** Pause the animation (screen not focused, or scrolled away). */
  active?: boolean;
  /** Let the user flick it with a finger. */
  interactive?: boolean;
  /** Spin in and grow on first show. */
  entrance?: boolean;
  /** Soft brand-colored light behind it. */
  halo?: boolean;
  style?: StyleProp<ViewStyle>;
}

let instance = 0;

export const Dumbbell3D: React.FC<Dumbbell3DProps> = ({
  width,
  height,
  active = true,
  interactive = true,
  entrance = true,
  halo = true,
  style,
}) => {
  const reduced = useReducedMotion();
  const uid = useMemo(() => `db${++instance}_`, []);
  const [, setFrame] = useState(0);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const phys = useRef({
    t: 0,
    yaw: -0.9,
    vel: entrance ? 7.5 : 0.4,
    dragPitch: 0,
    dragging: false,
    lastDx: 0,
    appear: entrance ? 0 : 1,
  });

  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const running = active && appActive;
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last: number | null = null;
    const idle = reduced ? 0 : 0.42;
    const step = (now: number) => {
      const p = phys.current;
      const dt = last === null ? 1 / 60 : Math.min(0.05, (now - last) / 1000);
      last = now;
      p.t += dt;
      if (!p.dragging) {
        p.vel += (idle - p.vel) * Math.min(1, dt * (Math.abs(p.vel) > 2 ? 1.6 : 1.1));
        p.yaw += p.vel * dt;
        p.dragPitch *= Math.max(0, 1 - dt * 3);
      }
      if (p.appear < 1) p.appear = Math.min(1, p.appear + dt / 0.9);
      setFrame(f => (f + 1) % 1000000);
      if (!reduced || p.dragging || Math.abs(p.vel) > 0.01 || p.appear < 1 || Math.abs(p.dragPitch) > 0.001) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [running, reduced]);

  // Reduced motion: no spin-in.
  useEffect(() => {
    if (reduced) {
      phys.current.vel = 0;
      phys.current.appear = 1;
      setFrame(f => f + 1);
    }
  }, [reduced]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => interactive && Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          phys.current.dragging = true;
          phys.current.lastDx = 0;
          phys.current.vel = 0;
        },
        onPanResponderMove: (_, g) => {
          const p = phys.current;
          p.yaw += (g.dx - p.lastDx) * 0.012;
          p.lastDx = g.dx;
          p.dragPitch = Math.max(-0.35, Math.min(0.35, g.dy * 0.004));
          p.vel = g.vx * 1000 * 0.012;
          if (reduced) setFrame(f => f + 1);
        },
        onPanResponderRelease: () => {
          const p = phys.current;
          p.dragging = false;
          // Reduced motion: stop where the finger left it, no coasting.
          p.vel = reduced ? 0 : Math.max(-14, Math.min(14, p.vel));
          if (reduced) setFrame(f => f + 1);
        },
        onPanResponderTerminate: () => {
          phys.current.dragging = false;
        },
      }),
    [interactive, reduced],
  );

  const p = phys.current;
  const still = reduced;
  const ease = 1 - Math.pow(1 - p.appear, 3);
  const pose: Pose = {
    yaw: p.yaw,
    pitch: 0.34 + (still ? 0 : Math.sin(p.t * 0.55) * 0.08) + p.dragPitch,
    roll: still ? 0 : Math.sin(p.t * 0.8) * 0.06,
    bob: still ? 0 : Math.sin(p.t * 1.6) * 0.06,
    appear: ease,
  };
  const scene = renderScene(pose, width, height, uid);

  return (
    <View style={[{ width, height }, style]} {...(interactive ? pan.panHandlers : null)} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={`${uid}shadow`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#000" stopOpacity={0.65} />
            <Stop offset="1" stopColor="#000" stopOpacity={0} />
          </RadialGradient>
          {halo && (
            <RadialGradient id={`${uid}haloV`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#9B8CFF" stopOpacity={0.22} />
              <Stop offset="1" stopColor="#9B8CFF" stopOpacity={0} />
            </RadialGradient>
          )}
          {halo && (
            <RadialGradient id={`${uid}haloS`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#4FB8FF" stopOpacity={0.2} />
              <Stop offset="1" stopColor="#4FB8FF" stopOpacity={0} />
            </RadialGradient>
          )}
          {halo && (
            <RadialGradient id={`${uid}haloA`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFA94D" stopOpacity={0.16} />
              <Stop offset="1" stopColor="#FFA94D" stopOpacity={0} />
            </RadialGradient>
          )}
          {scene.defs}
        </Defs>
        {halo && (
          <G opacity={ease}>
            <Ellipse cx={width / 2} cy={height * 0.46} rx={width * 0.42} ry={height * 0.46} fill={`url(#${uid}haloV)`} />
            <Ellipse cx={width * 0.3} cy={height * 0.42} rx={width * 0.3} ry={height * 0.36} fill={`url(#${uid}haloS)`} />
            <Ellipse cx={width * 0.72} cy={height * 0.52} rx={width * 0.28} ry={height * 0.34} fill={`url(#${uid}haloA)`} />
          </G>
        )}
        <Ellipse
          cx={scene.shadow.x}
          cy={scene.shadow.y}
          rx={scene.shadow.rx}
          ry={scene.shadow.ry}
          fill={`url(#${uid}shadow)`}
          opacity={scene.shadow.opacity * ease}
        />
        <G opacity={Math.min(1, ease * 1.4)}>{scene.shapes}</G>
      </Svg>
    </View>
  );
};
