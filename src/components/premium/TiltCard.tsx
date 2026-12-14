import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useReducedMotion } from './useReducedMotion';

let gid = 0;

/**
 * Gives a card depth: it breathes with a slow 3D sway, tilts toward your finger with a
 * moving glare, and flips in whenever `revealKey` changes. The glare sits outside the
 * children, so a ViewShot inside still captures a clean, flat image.
 */
export const TiltCard: React.FC<{
  children: React.ReactNode;
  /** Strongest tilt in degrees. */
  max?: number;
  radius?: number;
  /** Change it to replay the flip-in. */
  revealKey?: string | number;
  style?: StyleProp<ViewStyle>;
}> = ({ children, max = 9, radius = 24, revealKey, style }) => {
  const reduced = useReducedMotion();
  const id = useRef(`tc${++gid}`).current;
  const touchX = useRef(new Animated.Value(0)).current; // rotateY from the finger, degrees
  const touchY = useRef(new Animated.Value(0)).current; // rotateX from the finger, degrees
  const sway = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(revealKey === undefined ? 1 : 0)).current;
  const size = useRef({ w: 1, h: 1 });
  const [dims, setDims] = useState({ w: 0, h: 0 });

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(sway, { toValue: 1, duration: 7000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, sway]);

  useEffect(() => {
    if (revealKey === undefined) return;
    if (reduced) {
      reveal.setValue(1);
      return;
    }
    reveal.setValue(0);
    Animated.spring(reveal, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 90, mass: 1 }).start();
  }, [revealKey, reduced, reveal]);

  const release = () => {
    Animated.parallel([
      Animated.spring(touchX, { toValue: 0, useNativeDriver: true, damping: 12, stiffness: 120 }),
      Animated.spring(touchY, { toValue: 0, useNativeDriver: true, damping: 12, stiffness: 120 }),
    ]).start();
  };

  const pan = useMemo(() => {
    const follow = (x: number, y: number) => {
      const nx = Math.max(0, Math.min(1, x / size.current.w));
      const ny = Math.max(0, Math.min(1, y / size.current.h));
      touchX.setValue((nx - 0.5) * 2 * max);
      touchY.setValue(-(ny - 0.5) * 2 * max);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => true,
      onPanResponderGrant: e => follow(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderMove: e => follow(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max]);

  const range = 100;
  const { ry, rx, rotX, rotY, fade } = useMemo(() => {
    const swayY = sway.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 3.2, 0, -3.2, 0] });
    const swayX = sway.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1.6, 0, -1.6, 0, 1.6] });
    const flip = reveal.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] });
    const y = Animated.add(Animated.add(touchX, swayY), flip);
    const x = Animated.add(touchY, swayX);
    return {
      ry: y,
      rx: x,
      rotY: y.interpolate({ inputRange: [-range, range], outputRange: [`${-range}deg`, `${range}deg`] }),
      rotX: x.interpolate({ inputRange: [-range, range], outputRange: [`${-range}deg`, `${range}deg`] }),
      fade: reveal.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
    };
  }, [sway, reveal, touchX, touchY]);

  // The glare drifts against the tilt, like light on glossy card stock.
  const glare = useMemo(
    () => [
      { translateX: ry.interpolate({ inputRange: [-max * 1.5, max * 1.5], outputRange: [-dims.w * 0.45, dims.w * 0.45], extrapolate: 'clamp' }) },
      { translateY: rx.interpolate({ inputRange: [-max * 1.5, max * 1.5], outputRange: [dims.h * 0.4, -dims.h * 0.4], extrapolate: 'clamp' }) },
    ],
    [ry, rx, max, dims.w, dims.h],
  );

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: fade,
          transform: [{ perspective: 1000 }, { rotateX: rotX }, { rotateY: rotY }],
        },
      ]}
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        size.current = { w: width || 1, h: height || 1 };
        setDims({ w: width, h: height });
      }}
      {...pan.panHandlers}
    >
      {children}
      {dims.w > 0 && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
          <Animated.View
            style={{
              width: dims.w * 1.6,
              height: dims.h * 1.6,
              marginLeft: -dims.w * 0.3,
              marginTop: -dims.h * 0.3,
              transform: glare,
            }}
          >
            <Svg width="100%" height="100%">
              <Defs>
                <RadialGradient id={id} cx="50%" cy="50%" r="35%">
                  <Stop offset="0" stopColor="#fff" stopOpacity={0.16} />
                  <Stop offset="1" stopColor="#fff" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${id})`} />
            </Svg>
          </Animated.View>
        </View>
      )}
    </Animated.View>
  );
};
