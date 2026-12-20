import React, { useEffect, useMemo } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import {
  Atlas,
  Canvas,
  Circle,
  Group,
  RadialGradient,
  Skia,
  useRectBuffer,
  useRSXformBuffer,
  useTexture,
  vec,
} from '@shopify/react-native-skia';
import { Easing, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated';
import { hash, orbShape, OrbShape } from './orbShapes';
import { useReducedMotion } from './useReducedMotion';

/**
 * The AI Coach's particle orb, the same one as on repai.shop: glowing points on a sphere
 * that turn slowly, breathe, swirl while the coach is thinking, and morph into other shapes
 * (a dumbbell, a bar chart) with a burst.
 *
 * Drawn with one Skia atlas: every point is a soft dot sprite, its color picked by where it
 * sits on the shape (sky → violet → amber) and its brightness by how near the camera it is.
 * All the per-frame math runs on the UI thread.
 */

export interface ParticleOrbProps {
  size: number;
  shape?: OrbShape;
  /** Shape the points start in, morphing into `shape` when the orb mounts (e.g. 'scatter'). */
  from?: OrbShape;
  /** Faster turn and a stronger ripple, while the coach is answering. */
  thinking?: boolean;
  /** False pauses all animation (screen hidden, scrolled away). */
  active?: boolean;
  /** Turning speed multiplier; 1 is a full turn in about 26 s. */
  spin?: number;
  /** Points count multiplier. */
  density?: number;
  /** Soft colored glow behind the orb. */
  halo?: boolean;
  /** On a light background: normal blending instead of additive light (which vanishes on white). */
  onLight?: boolean;
  /** One color for every dot instead of the gradient, for icons on a filled button. */
  tint?: string;
  /** Extra drawing room (px) on each side, so dots flying in are not cut off; layout size stays `size`. */
  bleed?: number;
  style?: StyleProp<ViewStyle>;
}

// Sprite sheet: COLS colors along the gradient × ROWS brightness levels.
// The texture is rendered in physical pixels, so a cell must be at least as large as the
// biggest dot on a 3x screen (~37 px on the intro orb), or the dots get upscaled and blurry.
const CELL = 48;
const COLS = 9;
const ROWS = 6;
const A_MIN = 0.24;
const A_MAX = 0.95;
const SKY: [number, number, number] = [79, 184, 255];
const VIOLET: [number, number, number] = [155, 140, 255];
const AMBER: [number, number, number] = [255, 169, 77];
// Deeper versions of the same three colors, for light backgrounds.
const SKY_DEEP: [number, number, number] = [24, 128, 214];
const VIOLET_DEEP: [number, number, number] = [104, 84, 230];
const AMBER_DEEP: [number, number, number] = [232, 128, 28];
const CAM = 4.4;
const TILT = 0.22;
const MORPH_MS = 1700;

const lerp3 = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const colorAt = (t: number, deep: boolean) => {
  const [a, b, c] = deep ? [SKY_DEEP, VIOLET_DEEP, AMBER_DEEP] : [SKY, VIOLET, AMBER];
  return t < 0.5 ? lerp3(a, b, t * 2) : lerp3(b, c, (t - 0.5) * 2);
};
const rgba = (c: number[], a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

/** The dot sprites, drawn once into a small texture. */
const SpriteSheet = ({ deep, tint }: { deep: boolean; tint: number[] | null }) => (
  <Group>
    {Array.from({ length: COLS * ROWS }, (_, k) => {
      const col = k % COLS;
      const row = Math.floor(k / COLS);
      const c = tint ?? colorAt(col / (COLS - 1), deep);
      // On white, far dots stay a little stronger so the shape still reads.
      const min = deep || tint ? 0.34 : A_MIN;
      const a = min + ((A_MAX - min) * row) / (ROWS - 1);
      const cx = col * CELL + CELL / 2;
      const cy = row * CELL + CELL / 2;
      return (
        <Circle key={k} cx={cx} cy={cy} r={CELL / 2}>
          <RadialGradient
            c={vec(cx, cy)}
            r={CELL / 2}
            colors={[rgba(c, a), rgba(c, a * 0.75), rgba(c, a * 0.25), rgba(c, 0)]}
            positions={[0, 0.3, 0.62, 1]}
          />
        </Circle>
      );
    })}
  </Group>
);

export const ParticleOrb: React.FC<ParticleOrbProps> = ({
  size,
  shape = 'sphere',
  from,
  thinking = false,
  active = true,
  spin = 1,
  density = 1,
  halo = true,
  onLight = false,
  tint,
  bleed = 0,
  style,
}) => {
  const reduced = useReducedMotion();
  // Roughly the web's density for the same on-screen size, kept light on small orbs.
  // Icon-sized orbs get fewer dots, or the sphere fills in.
  const n = Math.round(Math.min(1700, Math.max(size < 26 ? 120 : 220, size * size * 0.028 * density)));

  const rand = useMemo(() => Array.from({ length: n }, (_, i) => hash(i)), [n]);
  const fromPts = useSharedValue<number[]>(orbShape(from ?? shape, n));
  const toPts = useSharedValue<number[]>(orbShape(shape, n));
  const morph = useSharedValue(from && from !== shape ? 0 : 1);
  const time = useSharedValue(0);
  const rot = useSharedValue(0);
  const energy = useSharedValue(0);

  // Morph into a new shape (and into `shape` from `from` on mount).
  const lastShape = React.useRef<OrbShape>(from ?? shape);
  useEffect(() => {
    if (lastShape.current === shape && morph.value >= 1) return;
    const prev = lastShape.current;
    lastShape.current = shape;
    fromPts.value = orbShape(prev, n);
    toPts.value = orbShape(shape, n);
    if (reduced) {
      morph.value = 1;
      return;
    }
    morph.value = 0;
    morph.value = withTiming(1, { duration: MORPH_MS, easing: Easing.linear });
  }, [shape, n, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    energy.value = withTiming(thinking ? 1 : 0, { duration: 700, easing: Easing.inOut(Easing.quad) });
  }, [thinking, energy]);

  const frame = useFrameCallback(info => {
    'worklet';
    const d = Math.min((info.timeSincePreviousFrame ?? 16) / 1000, 0.05);
    time.value += d;
    rot.value += d * (reduced ? 0.04 : 0.24 * spin + energy.value * 0.9);
  }, false);

  useEffect(() => {
    frame.setActive(active);
    return () => frame.setActive(false);
  }, [active, frame]);

  const half = size / 2;
  const center = half + bleed;
  const reach = half + bleed;
  const scale = size * 0.4;
  // On white, tiny dots wash out, so small orbs get slightly bigger ones.
  const dot = Math.max(onLight ? 2.2 : 1.6, size * 0.022);

  /** Where point i is on screen: [x, y, depth 0..1, color 0..1, scale]. */
  const pose = (i: number): [number, number, number, number, number] => {
    'worklet';
    const r = rand[i];
    const f = fromPts.value;
    const to = toPts.value;
    let t = Math.min(1, Math.max(0, (morph.value - r * 0.35) / 0.65));
    t = t * t * (3 - 2 * t);
    let x = f[i * 3] + (to[i * 3] - f[i * 3]) * t;
    let y = f[i * 3 + 1] + (to[i * 3 + 1] - f[i * 3 + 1]) * t;
    let z = f[i * 3 + 2] + (to[i * 3 + 2] - f[i * 3 + 2]) * t;
    const len = Math.sqrt(x * x + y * y + z * z) + 0.0001;
    // Burst outwards mid-morph, plus a slow breathing ripple (stronger while thinking).
    const k =
      Math.sin(t * Math.PI) * (0.25 + r * 0.55) +
      Math.sin(time.value * (1.5 + energy.value * 2.5) + y * 3.2 + r * 6.2831) * (0.018 + energy.value * 0.06);
    x += (x / len) * k;
    y += (y / len) * k;
    z += (z / len) * k;
    const mix = Math.min(1, Math.max(0, x * 0.32 - y * 0.28 + 0.5));

    const c = Math.cos(rot.value);
    const s = Math.sin(rot.value);
    const x1 = x * c + z * s;
    const z1 = -x * s + z * c;
    const ct = Math.cos(TILT);
    const st = Math.sin(TILT);
    const y2 = y * ct - z1 * st;
    const z2 = y * st + z1 * ct;

    const persp = CAM / (CAM - z2);
    const u = Math.min(1, Math.max(0, (z2 + 1.3) / 2.4));
    const px = center + x1 * scale * persp;
    const py = center - y2 * scale * persp;
    // Dots shrink and dim as they near the canvas edge, so nothing is cut off sharply.
    const dx = px - center;
    const dy = py - center;
    const edge = Math.min(1, Math.max(0, (1 - Math.sqrt(dx * dx + dy * dy) / reach) / 0.22));
    const depth = u * u * (3 - 2 * u) * edge;
    return [px, py, depth, mix, (dot * (0.55 + r * 0.9) * persp * edge) / CELL];
  };

  const transforms = useRSXformBuffer(n, (val, i) => {
    'worklet';
    // Read here so the buffer updates when any of them changes.
    if (time.value < 0 || rot.value < -1e9 || morph.value < 0 || energy.value < 0 || !fromPts.value || !toPts.value) return;
    const p = pose(i);
    const sc = p[4];
    val.set(sc, 0, p[0] - sc * (CELL / 2), p[1] - sc * (CELL / 2));
  });

  const sprites = useRectBuffer(n, (val, i) => {
    'worklet';
    if (time.value < 0 || rot.value < -1e9 || morph.value < 0 || energy.value < 0 || !fromPts.value || !toPts.value) return;
    const p = pose(i);
    const col = Math.round(p[3] * (COLS - 1));
    const row = Math.round(p[2] * (ROWS - 1));
    val.setXYWH(col * CELL, row * CELL, CELL, CELL);
  });

  const tintRgb = useMemo(() => (tint ? Array.from(Skia.Color(tint)).slice(0, 3).map(v => Math.round(v * 255)) : null), [tint]);
  const texture = useTexture(<SpriteSheet deep={onLight} tint={tintRgb} />, { width: COLS * CELL, height: ROWS * CELL }, [onLight, tint]);

  return (
    <View style={[{ width: size, height: size }, style]} pointerEvents="none" accessible={false}>
      <Canvas style={{ position: 'absolute', left: -bleed, top: -bleed, width: size + bleed * 2, height: size + bleed * 2 }}>
        {halo && (
          <Circle cx={center} cy={center} r={half}>
            <RadialGradient
              c={vec(center, center)}
              r={half}
              colors={['rgba(155, 140, 255, 0.16)', 'rgba(79, 184, 255, 0.07)', 'rgba(79, 184, 255, 0)']}
              positions={[0, 0.5, 1]}
            />
          </Circle>
        )}
        <Atlas image={texture} sprites={sprites} transforms={transforms} blendMode={onLight || tint ? undefined : 'plus'} />
      </Canvas>
    </View>
  );
};
