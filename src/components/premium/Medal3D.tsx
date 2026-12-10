import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { Trophy } from 'lucide-react-native';
import { useReducedMotion } from './useReducedMotion';

let gid = 0;
const EDGE_LAYERS = 9;
// sin() sampled every 15°, so the coin's thickness tracks the spin on the native thread.
const ANGLES = Array.from({ length: 25 }, (_, i) => i * 15);
const SIN = ANGLES.map(a => Math.sin((a * Math.PI) / 180));

/**
 * A gold medal with real thickness that spins in like a flipped coin, then sways gently.
 * Built from stacked native views (two faces + a stack of edge rings), so it is smooth
 * on any phone and needs no 3D library.
 */
export const Medal3D: React.FC<{ size?: number; playKey?: string | number }> = ({ size = 104, playKey }) => {
  const reduced = useReducedMotion();
  const id = useRef(`md${++gid}`).current;
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    spin.stopAnimation();
    if (reduced) {
      spin.setValue(0);
      return;
    }
    spin.setValue(0);
    const anim = Animated.sequence([
      Animated.timing(spin, { toValue: 1080, duration: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.loop(
        Animated.sequence([
          Animated.timing(spin, { toValue: 1102, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(spin, { toValue: 1058, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(spin, { toValue: 1080, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
    ]);
    anim.start();
    return () => anim.stop();
  }, [playKey, reduced, spin]);

  const angle = Animated.modulo(spin, 360);
  const rotate = angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });
  const half = size * 0.055;
  const shift = (k: number) => angle.interpolate({ inputRange: ANGLES, outputRange: SIN.map(s => s * k) });
  const back = Animated.add(angle, 180).interpolate({ inputRange: [0, 540], outputRange: ['0deg', '540deg'] });

  const disc = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View style={{ width: size * 1.5, height: size * 1.3, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View style={[styles.glow, { width: size * 0.86, height: size * 0.86, borderRadius: size }]} />
      {/* Edge: gold rings between the two faces. */}
      {Array.from({ length: EDGE_LAYERS }, (_, i) => {
        const k = -half + (2 * half * (i + 0.5)) / EDGE_LAYERS;
        return (
          <Animated.View
            key={i}
            style={[
              styles.layer,
              disc,
              {
                backgroundColor: i % 2 ? '#B9741A' : '#C98522',
                transform: [{ perspective: 700 }, { translateX: shift(k) }, { rotateY: rotate }],
              },
            ]}
          />
        );
      })}
      {/* Back face */}
      <Animated.View
        style={[
          styles.layer,
          disc,
          { backfaceVisibility: 'hidden', transform: [{ perspective: 700 }, { translateX: shift(-half) }, { rotateY: back }] },
        ]}
      >
        <Face id={`${id}b`} size={size}>
          <SvgText
            x={size / 2}
            y={size / 2 + size * 0.11}
            fontSize={size * 0.3}
            fontWeight="800"
            fill="#6B3A06"
            textAnchor="middle"
          >
            PR
          </SvgText>
        </Face>
      </Animated.View>
      {/* Front face */}
      <Animated.View
        style={[
          styles.layer,
          disc,
          { backfaceVisibility: 'hidden', transform: [{ perspective: 700 }, { translateX: shift(half) }, { rotateY: rotate }] },
        ]}
      >
        <Face id={`${id}f`} size={size} />
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Trophy color="#6B3A06" size={size * 0.4} strokeWidth={2.2} />
        </View>
      </Animated.View>
    </View>
  );
};

const Face: React.FC<{ id: string; size: number; children?: React.ReactNode }> = ({ id, size, children }) => {
  const r = size / 2;
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={`${id}g`} cx="35%" cy="30%" r="80%">
          <Stop offset="0" stopColor="#FFF1C4" />
          <Stop offset="0.35" stopColor="#FFD36B" />
          <Stop offset="0.75" stopColor="#F2A93B" />
          <Stop offset="1" stopColor="#C98522" />
        </RadialGradient>
        <LinearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFF6DA" />
          <Stop offset="0.5" stopColor="#E9A23A" />
          <Stop offset="1" stopColor="#FFE3A0" />
        </LinearGradient>
      </Defs>
      <Circle cx={r} cy={r} r={r} fill={`url(#${id}g)`} />
      <Circle cx={r} cy={r} r={r * 0.82} fill="none" stroke={`url(#${id}r)`} strokeWidth={size * 0.035} />
      <Circle cx={r} cy={r} r={r * 0.96} fill="none" stroke="#FFF3D0" strokeOpacity={0.5} strokeWidth={1} />
      {children}
    </Svg>
  );
};

const styles = StyleSheet.create({
  layer: { position: 'absolute', overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  glow: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 194, 74, 0.10)',
    boxShadow: '0px 0px 40px 6px rgba(255, 169, 77, 0.45)',
  },
});
